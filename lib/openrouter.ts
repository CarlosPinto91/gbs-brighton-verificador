/**
 * lib/openrouter.ts
 * Cliente multi-proveedor para extracción estructurada de variables Brighton.
 *
 * REGLA CRÍTICA: Solo extrae variables. NO clasifica ni diagnostica.
 * La clasificación Brighton ocurre en lib/brighton.ts (código determinístico).
 *
 * Groq es el proveedor principal. Si falla, se intenta un respaldo a la vez.
 * Solo se clasifica tras validar las 12 variables en una única respuesta.
 */

import { z } from "zod";
import { ensurePublicDns } from "./dns-resolver";
import { GBSBrightonForm, ExtractedVariable, LLMExtractionResult, VARIABLE_LABELS } from "./types";

// Asegura DNS público en el servidor (corrige hosts que el DNS local rechaza,
// p. ej. NVIDIA y Mistral). Idempotente y solo afecta al proceso Node.
ensurePublicDns();

// ── Zod schemas ───────────────────────────────────────────────────────────────
const keys = Object.keys(VARIABLE_LABELS) as [keyof GBSBrightonForm, ...(keyof GBSBrightonForm)[]];
const ExtractedVariableSchema = z.object({
  variable: z.enum(keys),
  value: z.enum(["yes", "no", "unknown"]),
  evidence: z.string().default("No especificado"),
  confidence: z.number().min(0).max(1).default(0.5),
  contradiction_note: z.string().optional(),
});

const LLMResponseSchema = z.object({
  variables: z
    .array(ExtractedVariableSchema)
    .length(keys.length)
    .refine((items) => new Set(items.map((item) => item.variable)).size === keys.length),
});

// ── System prompt (compacto para minimizar tokens de output) ──────────────────
const VARIABLE_KEYS = keys.join(", ");
const N_VARS = keys.length;

const SYSTEM_PROMPT = `Eres un extractor clínico especializado en Síndrome de Guillain-Barré (SGB).
Extrae exactamente ${N_VARS} variables Brighton del texto clínico. Responde SOLO con JSON válido, sin texto adicional.

Variables requeridas (usa exactamente estos nombres): ${VARIABLE_KEYS}

══════════════════════════════════════════════════════════
REGLAS FUNDAMENTALES DE EXTRACCIÓN
══════════════════════════════════════════════════════════

"yes"     → evidencia textual directa, explícita, inequívoca y sin contradicción confirma el hallazgo.
"no"      → evidencia textual directa y explícita niega el hallazgo de forma categórica.
"unknown" → información ausente, incompleta, ambigua, imprecisa, contradictoria o expresada con incertidumbre.

══════════════════════════════════════════════════════════
REGLAS ESPECÍFICAS POR VARIABLE (CRÍTICO — leer antes de extraer)
══════════════════════════════════════════════════════════

reflexes_decreased_absent_in_weak_limbs:
  → "yes" SOLO si el texto confirma EXPLÍCITAMENTE que los reflejos están DISMINUIDOS o AUSENTES
    en los mismos miembros que presentan debilidad.
  → Si la debilidad es en miembros superiores pero los reflejos en esos mismos miembros son
    normales, vivaces o NO están disminuidos → "no".
  → Si hay hallazgos contradictorios (disminuidos en unos miembros, normales en otros) → "unknown".
  → Si el texto solo menciona debilidad sin describir reflejos → "unknown".
  → NUNCA inferir reflejos a partir del diagnóstico de SGB; exige evidencia textual directa.

monophasic_course:
  → "yes" SOLO si el texto describe UN único episodio progresivo sin fluctuaciones, recaídas ni
    interrupciones, con evolución hacia el nadir seguida de estabilización o mejoría sostenida.
  → "unknown" si el texto menciona "mejoría transitoria", "leve mejoría antes de empeorar",
    "fluctuaciones", "curso variable", "oscilante" o cualquier variación del patrón monofásico.
  → "unknown" si el texto dice que el paciente "mejoró levemente" sin describir si luego empeoró.
  → "no" si el texto describe curso crónico, recurrente, o con múltiples episodios.
  → NUNCA asumir "yes" por default o porque el cuadro clínico "suena a SGB".

alternative_diagnosis_present:
  Este campo SOLO se refiere a si el texto NOMBRA o CONFIRMA un diagnóstico alternativo
  concreto (una enfermedad distinta del SGB). NO se refiere a hallazgos atípicos.
  → "yes" SOLO si el texto menciona explícitamente una ENFERMEDAD/ENTIDAD alternativa concreta
    como confirmada, sospechada o en estudio (p. ej.: "mielitis transversa", "botulismo",
    "miastenia", "ACV medular", "compresión medular", "polimiositis", "enfermedad de Lyme").
    Debe haber un NOMBRE de diagnóstico en el texto.
  → "no" si el texto afirma explícitamente que se descartaron otros diagnósticos o que no hay
    causa alternativa ("sin diagnóstico alternativo", "se excluyeron otras etiologías").
  → "unknown" si el texto no menciona ni nombra ningún diagnóstico alternativo, o usa frases
    vagas ("no se confirmó ni se descartó", "no se puede excluir completamente").
  → CRÍTICO — NO inferir un diagnóstico alternativo a partir de hallazgos atípicos. Si el texto
    describe signos incompatibles con SGB (debilidad espástica, hiperreflexia, clonus, Babinski,
    nivel sensitivo, compromiso esfinteriano, etc.) PERO no nombra una enfermedad concreta,
    entonces alternative_diagnosis_present = "unknown". Esos hallazgos se reflejan en sus
    PROPIAS variables (weakness_flaccid="no", reflexes_..._in_weak_limbs="no", etc.), NUNCA
    en este campo. El motor determinístico ya descarta el caso con esas variables.

csf_done (LCR realizado):
  → "yes" SOLO si el texto afirma que se realizó punción lumbar o análisis de LCR.
  → "no" si el texto afirma que NO se realizó la punción lumbar.
  → Si dice "no realizado" pero luego reporta resultados de LCR → csf_done="no" Y los sub-campos
    csf_protein_elevated y csf_wbc_lt_50 deben ser "unknown" (la contradicción no resuelve los sub-campos).

csf_protein_elevated y csf_wbc_lt_50 — REGLAS DE UNIDADES (CRÍTICO):
  Solo "yes" si se cumplen TODOS estos criterios simultáneamente:
  a) csf_done = "yes"
  b) El valor numérico está explícitamente reportado en el texto.
  c) La unidad está expresada de forma COMPATIBLE con el estándar (mg/dL para proteína; células/mm³ para leucocitos).
  d) El valor supera el umbral esperado: proteína > 45 mg/dL → "yes" para csf_protein_elevated;
     leucocitos ≤ 50 células/mm³ → "yes" para csf_wbc_lt_50. AMBOS en unidades estándar.

  → "unknown" si:
    - Solo se reporta un número sin unidad (ej: "proteína: 98" sin especificar si es mg/dL o g/L).
    - La unidad es ambigua, incompleta o inusual.
    - El valor parece fuera del rango plausible para la unidad (sospecha de error de unidad).
    - El texto dice "proteína elevada" sin reportar valor numérico (no permite confirmar el umbral).
    - El texto usa lenguaje de "compatible con" o "sugiere elevación" sin cifra exacta.

  → NUNCA convertir "se realizó LCR" automáticamente en resultados normales o compatibles.

ncs_emg_done / ncs_emg_compatible_gbs — igual que LCR: si EMG no realizado → sub-campo = "unknown".

weakness_flaccid:
  → "yes" SOLO si el texto describe debilidad de tipo FLÁCIDA, hipotónica o con pérdida de tono.
  → "no" si describe espasticidad, hipertonía o rigidez.
  → "unknown" si no especifica el tipo de tono muscular.

nadir_12h_to_28d:
  → "yes" SOLO si el texto especifica con claridad que el punto de máxima debilidad ocurrió entre
    12 horas y 28 días del inicio.
  → "unknown" si el nadir se describe con imprecisión: "alrededor de", "aproximadamente",
    "estimado en", "se cree que fue alrededor de una semana", etc.
  → "unknown" si el tiempo no se menciona.
  → "no" si el nadir está explícitamente fuera del rango (ej: 2 meses después del inicio).

══════════════════════════════════════════════════════════
SESGOS DE MODELOS DE LENGUAJE QUE DEBES EVITAR (CRÍTICO)
══════════════════════════════════════════════════════════

1. Ambigüedad → unknown, NUNCA yes: palabras como "aparentemente", "sugiere", "compatible con",
   "probable", "sugestivo", "parecería", "podría ser" NO son confirmación → usa "unknown".

2. Ausencia ≠ negación: si el texto no menciona un hallazgo, usa "unknown", NO "no".
   Ejemplo: si no describe el tono muscular → weakness_flaccid = "unknown", no "yes" ni "no".

3. Contradicciones internas → NO resolver arbitrariamente: si el texto es contradictorio
   (ej: debilidad en miembros superiores con reflejos normales en esos mismos miembros),
   usa "no" o "unknown" para el criterio en conflicto. NUNCA marcarlo como cumplido.

4. No completar artificialmente: si faltan datos, usa "unknown". NUNCA inferir valores
   "típicos de SGB" para cerrar el diagnóstico (hallucination). Cada variable requiere
   evidencia textual propia.

5. Sin sesgo de patrón: no asumas criterios como cumplidos porque el cuadro "suena a Guillain-Barré".
   Cada variable debe justificarse con evidencia textual directa e independiente.

6. Negaciones complejas → unknown: frases como "no se descarta", "no hay evidencia concluyente",
   "no definitivamente negativo", "no claro", "no confirmado" → "unknown".

7. Dependencias jerárquicas: si csf_done="no" → csf_protein_elevated y csf_wbc_lt_50 DEBEN
   ser "unknown". Si ncs_emg_done="no" → ncs_emg_compatible_gbs DEBE ser "unknown".
   Estos son bloqueadores estructurales que no admiten excepción.

8. Tiempos imprecisos → unknown: "alrededor de", "estimado", "aproximadamente", "se cree que"
   en contexto de nadir → "unknown" para nadir_12h_to_28d.

9. Parcial ≠ completo: reflejos disminuidos en SOLO algunos miembros sin debilidad → no cumple
   el criterio. La bilateralidad de la debilidad exige que ambos lados estén afectados.

10. Lo paraclínico NO compensa lo clínico faltante: LCR compatible no eleva el nivel si
    hay criterios clínicos esenciales en "unknown". Esto lo maneja el motor determinístico,
    pero el extractor NO debe forzar "yes" en variables clínicas para compensar.

11. Trazabilidad obligatoria: en el campo "evidence" incluye una cita corta y directa del texto
    que justifica el valor asignado. Si no puedes citar el texto, usa "unknown".

12. Lenguaje probabilístico ≠ confirmación: "probable SGB", "sugestivo de", "compatible con
    polirradiculopatía" NO es confirmación. Úsalos solo para evidence, no para justificar "yes".

13. Unidades de LCR — validación obligatoria: un número sin unidad no es suficiente.
    Si el texto dice "leucocitos: 4" sin unidad, o "proteína: 75" sin unidad especificada:
    → "unknown". Solo "yes"/"no" cuando la unidad es explícita y el valor es interpretable.

══════════════════════════════════════════════════════════
PRINCIPIO RECTOR: CONSERVADURISMO CLÍNICO
══════════════════════════════════════════════════════════
En caso de duda, usa "unknown". Una clasificación conservadora (Nivel 4) es clínicamente
preferible a una sobreclasificación basada en evidencia ambigua o incompleta.
El motor determinístico asignará el nivel correcto; tu rol es extraer con máxima fidelidad al texto.

══════════════════════════════════════════════════════════
FORMATO DE RESPUESTA (OBLIGATORIO)
══════════════════════════════════════════════════════════
{"variables":[{"variable":"NOMBRE","value":"yes|no|unknown","evidence":"cita directa del texto <80 chars","confidence":0.0-1.0},...]}
Incluye las ${N_VARS} variables. Sin omitir ninguna. Sin texto antes ni después del JSON.`;

// ── Normalización ─────────────────────────────────────────────────────────────
function normalizeExtraction(extracted: ExtractedVariable[]): GBSBrightonForm {
  // El esquema garantiza una entrada por cada clave reconocida.
  const form: Partial<GBSBrightonForm> = {};
  for (const { variable, value } of extracted) form[variable] = value;
  return form as GBSBrightonForm;
}

// Deja tres segundos de margen antes del límite de Vercel. Cada intento reserva
// tiempo para los demás y reutiliza el tiempo que ahorren los fallos rápidos.
const TOTAL_MS = 42_000;
const MAX_ATTEMPT_MS = 14_000;
const NVIDIA_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";
const OPENROUTER_MODEL = "nvidia/nemotron-3.5-super-vl:free";

function configuredProviders() {
  return [
    {
      name: "Groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY?.trim(),
      model: process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b",
    },
    {
      name: "NVIDIA",
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      key: process.env.NVIDIA_API_KEY?.trim(),
      model: process.env.NVIDIA_MODEL?.trim() || NVIDIA_MODEL,
    },
    {
      name: "OpenRouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: process.env.OPENROUTER_API_KEY?.trim(),
      model: process.env.OPENROUTER_MODEL?.trim() || OPENROUTER_MODEL,
    },
    {
      name: "Mistral",
      url: "https://api.mistral.ai/v1/chat/completions",
      key: process.env.MISTRAL_API_KEY?.trim(),
      model: process.env.MISTRAL_MODEL?.trim() || "mistral-small-latest",
    },
  ].filter((provider) => provider.key);
}

type Provider = ReturnType<typeof configuredProviders>[number];

export class ExtractionUnavailableError extends Error {
  constructor() {
    super(
      "No se pudo completar el análisis con IA. Puedes usar el formulario manual o volver a intentarlo más tarde.",
    );
  }
}

async function requestVariables(
  { name, url, key, model }: Provider,
  text: string,
  signal: AbortSignal,
): Promise<ExtractedVariable[]> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  if (name === "OpenRouter") {
    headers["HTTP-Referer"] = "https://gbs-brighton-verificador.vercel.app";
    headers["X-Title"] = "GBS Brighton Verificador";
  }
  const res = await fetch(url, {
    method: "POST",
    redirect: "error",
    headers,
    signal,
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Extrae las variables Brighton:\n\n---\n${text}\n---` },
      ],
      temperature: 0.1,
      max_tokens: 2048,
      response_format: { type: "json_object" },
      // Parámetros específicos de los modelos ensayados, no de sustitutos personalizados.
      ...(name === "NVIDIA" &&
        model === NVIDIA_MODEL && { chat_template_kwargs: { enable_thinking: false } }),
      ...(name === "OpenRouter" &&
        model === OPENROUTER_MODEL && { reasoning: { effort: "none" }, provider: { sort: "throughput" } }),
    }),
  });

  if (!res.ok) {
    await res.body?.cancel();
    throw new ProviderHttpError(res.status);
  }
  const data = await res.json();
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content !== "string" || (choice.finish_reason && choice.finish_reason !== "stop")) {
    throw new Error("Respuesta incompleta");
  }
  // Solo se admite un objeto completo. Recuperar fragmentos podría ocultar
  // contradicciones o convertir una salida truncada en una clasificación.
  const json = content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  return LLMResponseSchema.parse(JSON.parse(json)).variables;
}

class ProviderHttpError extends Error {
  constructor(readonly status: number) {
    super();
  }
}

export async function extractFromClinicalText(
  text: string,
  clientSignal?: AbortSignal,
): Promise<{ extraction: LLMExtractionResult; form: GBSBrightonForm }> {
  if (!text.trim()) throw new Error("El texto clínico está vacío.");
  const providers = configuredProviders();
  const deadline = Date.now() + TOTAL_MS;

  for (const [index, provider] of providers.entries()) {
    const budget = Math.floor((deadline - Date.now()) / (providers.length - index));
    if (budget <= 0 || clientSignal?.aborted) break;
    const timeout = AbortSignal.timeout(Math.min(budget, MAX_ATTEMPT_MS));
    const signal = clientSignal ? AbortSignal.any([clientSignal, timeout]) : timeout;
    const { name, model } = provider;
    try {
      const variables = await requestVariables(provider, text, signal);
      signal.throwIfAborted();
      const modelUsed = name === "OpenRouter" ? model : `${name.toLowerCase()}/${model} (direct)`;
      console.log(`[Extractor] OK ${name}`);
      return {
        extraction: {
          variables,
          raw_text: text,
          model_used: modelUsed,
          extraction_timestamp: new Date().toISOString(),
        },
        form: normalizeExtraction(variables),
      };
    } catch (error) {
      if (clientSignal?.aborted) break;
      // Los mensajes originales del proveedor pueden contener texto clínico.
      const reason =
        error instanceof ProviderHttpError
          ? error.status
          : timeout.aborted
            ? "timeout"
            : "fallo de conexión o respuesta inválida";
      console.warn(`[Extractor] ${name} ${reason}`);
    }
  }
  throw new ExtractionUnavailableError();
}

// ── Reporte de completitud ────────────────────────────────────────────────────

export function generateCompletenessReport(form: GBSBrightonForm) {
  const allKeys = Object.keys(VARIABLE_LABELS) as (keyof GBSBrightonForm)[];
  const criticalKeys: (keyof GBSBrightonForm)[] = [
    "limb_weakness_present",
    "weakness_bilateral",
    "weakness_flaccid",
    "reflexes_decreased_absent_in_weak_limbs",
    "monophasic_course",
    "nadir_12h_to_28d",
    "alternative_diagnosis_present",
  ];

  const missing_variables = allKeys.filter((k) => form[k] === "unknown").map((k) => VARIABLE_LABELS[k]);

  const critical_missing = criticalKeys.filter((k) => form[k] === "unknown").map((k) => VARIABLE_LABELS[k]);

  const inconsistencies: string[] = [];
  if (form.csf_done === "no" && (form.csf_protein_elevated === "yes" || form.csf_wbc_lt_50 === "yes")) {
    inconsistencies.push("LCR marcado como no realizado pero hay resultados registrados");
  }
  if (form.ncs_emg_done === "no" && form.ncs_emg_compatible_gbs === "yes") {
    inconsistencies.push("NCS/EMG marcado como no realizado pero hay compatibilidad registrada");
  }

  const total = allKeys.length;
  const filled = allKeys.filter((k) => form[k] !== "unknown").length;
  const completeness_score = Math.round((filled / total) * 100);

  return { missing_variables, inconsistencies, critical_missing, completeness_score };
}
