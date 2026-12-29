/**
 * app/api/extract/route.ts
 * API Route — Extracción LLM de texto clínico libre.
 * La API key permanece en el servidor. Nunca se expone al cliente.
 *
 * Pipeline de validación:
 *  Capa 1 → Validación de input (texto mínimo)
 *  Capa 2 → Extracción LLM (rawForm)
 *  Capa 3 → DETECCIÓN de inconsistencias sobre rawForm (PRIMERO, antes de sanear)
 *             → Si hay violations: retornar brighton { blocked:true } inmediatamente
 *  Capa 4 → Solo si consistente: autoFixConsistency (edge-cases LLM menores)
 *  Capa 5 → Completitud
 *  Capa 6 → Motor Brighton determinístico (incluye compuerta interna como respaldo)
 *  Capa 7 → Respuesta estructurada
 *
 * REGLA CRÍTICA:
 *   validateConsistency() debe ejecutarse ANTES de autoFixConsistency().
 *   autoFix elimina evidencia de inconsistencias. Si se invierte el orden,
 *   el motor nunca detecta el conflicto y clasifica incorrectamente.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  ExtractionUnavailableError,
  extractFromClinicalText,
  generateCompletenessReport,
} from "@/lib/openrouter";
import { classifyBrighton, autoFixConsistency, validateConsistency } from "@/lib/brighton";
import { BrightonResult, GBSBrightonForm } from "@/lib/types";
import { checkRateLimit, getClientIp, cleanupExpired } from "@/lib/rate-limit";

// ── Configuración de runtime (Vercel) ─────────────────────────────────────────
// Runtime Node.js OBLIGATORIO: el cliente LLM usa node:dns (no compatible con Edge).
export const runtime = "nodejs";
// Sin cacheo: cada análisis es único y llama a proveedores externos.
export const dynamic = "force-dynamic";
// Incluye 42 s compartidos entre los proveedores y margen para responder.
export const maxDuration = 45;

// ── Protección de cuota de los proveedores LLM ────────────────────────────────
// Límite de longitud del texto: el costo en tokens es proporcional al largo.
// Una historia clínica extensa cabe holgadamente en 6000 caracteres.
const MAX_TEXT_LENGTH = 6000;
// Rate-limit por IP: frena bots/abuso sin estorbar al uso legítimo.
// 12 análisis por minuto por IP es muy holgado para una persona real.
const RATE_LIMIT = { limit: 12, windowMs: 60_000 };

export async function POST(req: NextRequest) {
  try {
    // ── Capa 0: Rate-limit por IP ─────────────────────────────────────────────
    cleanupExpired();
    const ip = getClientIp(req.headers);
    const rl = checkRateLimit(ip, RATE_LIMIT);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: "Has alcanzado el límite de análisis por minuto. Espera unos segundos e intenta de nuevo.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rl.retryAfterSec),
            "X-RateLimit-Remaining": "0",
          },
        },
      );
    }

    const body = await req.json().catch(() => null);
    const text = body?.text;

    if (!text || typeof text !== "string" || text.trim().length < 20) {
      return NextResponse.json(
        { error: "Texto clínico insuficiente (mínimo 20 caracteres)." },
        { status: 400 },
      );
    }

    // ── Capa 1b: Límite de longitud (controla el costo por petición) ──────────
    if (text.length > MAX_TEXT_LENGTH) {
      return NextResponse.json(
        {
          error:
            `El texto excede el máximo de ${MAX_TEXT_LENGTH} caracteres. ` +
            `Resume la historia clínica a la información relevante para la clasificación Brighton.`,
        },
        { status: 413 },
      );
    }

    // ── Capa 2: Extracción LLM ────────────────────────────────────────────────
    const { extraction, form: rawForm } = await extractFromClinicalText(text, req.signal);

    // ── Capa 2b: ¿Es una descripción clínica válida? ──────────────────────────
    // Si el LLM no pudo determinar NINGUNA de las 12 variables (todas "unknown"),
    // el texto no contiene información clínica interpretable para Brighton.
    // Se avisa al usuario en lugar de devolver un Nivel 4 engañoso.
    const FORM_KEYS = Object.keys(rawForm) as (keyof GBSBrightonForm)[];
    const determinedCount = FORM_KEYS.filter((k) => rawForm[k] !== "unknown").length;

    if (determinedCount === 0) {
      return NextResponse.json(
        {
          error:
            "El texto no parece una descripción clínica válida. No se pudo identificar " +
            "ninguna variable de la definición de caso de Brighton para SGB. " +
            "Incluye datos como: debilidad en miembros (bilateralidad y carácter flácido), " +
            "reflejos osteotendinosos, curso clínico (monofásico), tiempo hasta el nadir, " +
            "resultados de LCR y de neuroconducción/EMG, y diagnósticos alternativos.",
          notClinical: true,
        },
        { status: 422 },
      );
    }

    // ── Capa 2c: Salvaguarda contra sobre-inferencia de "diagnóstico alternativo" ──
    // Los modelos LLM tienden a marcar alternative_diagnosis_present="yes" cuando
    // ven un cuadro atípico (p. ej. mielopatía: espasticidad, hiperreflexia, nivel
    // sensitivo), AUNQUE el texto no NOMBRE ninguna enfermedad alternativa concreta.
    // El "yes" solo es válido si el texto menciona explícitamente una entidad
    // diagnóstica. Si no, se baja a "unknown" y el motor decide por los criterios
    // clínicos reales (que sí están bien extraídos). NO altera la lógica del motor.
    if (rawForm.alternative_diagnosis_present === "yes") {
      // Lista no exhaustiva de diagnósticos alternativos al SGB en este dominio.
      const ALT_DX_TERMS = [
        "mielitis",
        "mielopat",
        "transvers",
        "compresi",
        "compresiv",
        "botulismo",
        "miastenia",
        "miastenica",
        "polimiositis",
        "miopat",
        "dermatomiositis",
        "rabdomi",
        "lyme",
        "borreli",
        "porfiria",
        "vasculitis",
        "acv",
        "ictus",
        "infarto medular",
        "isquemia medular",
        "isquemic",
        "tumor",
        "neoplas",
        "metasta",
        "absceso",
        "hernia discal",
        "esclerosis",
        "cidp",
        "desmieliniz",
        "neuropatia diab",
        "hipopotasemia",
        "hipocalemia",
        "hipocalcemia",
        "intoxicaci",
        "difteria",
        "hipertiroid",
        "cauda equina",
        "neuroborreliosis",
        "vih",
        "sifilis",
        "lupus",
        "sarcoidosis",
        "encefalomielitis",
        "polio",
        "poliomielitis",
      ];
      const lowerText = text.toLowerCase();
      const namesAltDx = ALT_DX_TERMS.some((t) => lowerText.includes(t));
      if (!namesAltDx) {
        console.warn(
          "[Guardrail] LLM marcó alternative_diagnosis_present=yes sin nombrar un diagnóstico " +
            "alternativo concreto en el texto. Corregido a 'unknown'.",
        );
        rawForm.alternative_diagnosis_present = "unknown";
      }
    }

    // ── Capa 3: Detección de inconsistencias (rawForm sin alterar) ────────────
    // ⚠ ORDEN OBLIGATORIO: validar ANTES de sanear.
    // autoFixConsistency() borraría la evidencia del conflicto.
    const violations = validateConsistency(rawForm);

    if (violations.length > 0) {
      // Inconsistencia estructural detectada: bloquear clasificación completamente.
      // Se conserva rawForm para que el usuario vea exactamente qué extrajo el sistema.
      console.warn("[Consistency] Inconsistencias bloqueando clasificación:", violations);

      const completeness = generateCompletenessReport(rawForm);

      const blockedResult: BrightonResult = {
        level: 4, // nivel técnico neutro; el campo blocked=true controla la UI
        blocked: true,
        blocking_inconsistencies: violations,
        label: "Error de consistencia de datos",
        description:
          "No es posible clasificar el caso. El texto contiene información contradictoria " +
          "entre campos principales y sus dependientes.",
        criteria_met: [],
        criteria_missing: violations,
        exclusion_reasons: [],
        clinical_support: "Corrija las inconsistencias indicadas en el texto y vuelva a analizar.",
        timestamp: new Date().toISOString(),
        form: rawForm,
      };

      return NextResponse.json({
        extraction,
        form: rawForm,
        brighton: blockedResult,
        completeness,
      });
    }

    // ── Capa 4: Auto-corrección defensive (solo si no hubo violations) ────────
    // Aplica únicamente para corregir ambigüedades menores del LLM
    // en campos que no fueron marcados como padre = "no" (ya validado arriba).
    const { fixed: form, corrections } = autoFixConsistency(rawForm);
    if (corrections.length > 0) {
      console.log("[Consistency] Auto-correcciones menores aplicadas:", corrections);
    }

    // ── Capa 5: Completitud ───────────────────────────────────────────────────
    const completeness = generateCompletenessReport(form);

    // ── Capa 6: Motor Brighton determinístico ─────────────────────────────────
    // Incluye compuerta interna de consistencia como respaldo final.
    const brighton = classifyBrighton(form);

    // ── Capa 7: Respuesta ─────────────────────────────────────────────────────
    return NextResponse.json({
      extraction,
      form,
      brighton,
      completeness,
    });
  } catch (err: unknown) {
    if (err instanceof ExtractionUnavailableError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("[API /extract] Error interno");
    return NextResponse.json({ error: "No se pudo completar el análisis." }, { status: 500 });
  }
}
