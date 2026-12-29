/**
 * lib/openrouter.ts
 * Cliente multi-proveedor para extracción estructurada de variables Brighton.
 *
 * REGLA CRÍTICA: Solo extrae variables. NO clasifica ni diagnostica.
 * La clasificación Brighton ocurre en lib/brighton.ts (código determinístico).
 *
 * Arquitectura de velocidad:
 * - fetchWithTimeout: aborta requests lentos en 12s
 * - raceProviders: lanza Groq + OpenRouter (multi-modelo) + Mistral + NVIDIA en
 *   paralelo y toma el primero que responda
 * - max_tokens acotado + response_format JSON + enrutamiento por throughput en OR
 */

import { z } from "zod";
import { ensurePublicDns } from "./dns-resolver";
import { GBSBrightonForm, ExtractedVariable, LLMExtractionResult, Ternary, VARIABLE_LABELS } from "./types";

// Asegura DNS público en el servidor (corrige hosts que el DNS local rechaza,
// p. ej. NVIDIA y Mistral). Idempotente y solo afecta al proceso Node.
ensurePublicDns();

// ── Zod schemas ───────────────────────────────────────────────────────────────
const ExtractedVariableSchema = z
  .object({
    variable: z.string(),
    value: z.enum(["yes", "no", "unknown"]),
    evidence: z.string().default("No especificado"),
    confidence: z.number().min(0).max(1).default(0.5),
    contradiction_note: z.string().optional(),
  })
  .passthrough();

const LLMResponseSchema = z
  .object({
    variables: z.array(ExtractedVariableSchema),
  })
  .passthrough();

// ── System prompt (compacto para minimizar tokens de output) ──────────────────
const VARIABLE_KEYS = Object.keys(VARIABLE_LABELS).join(", ");
const N_VARS = Object.keys(VARIABLE_LABELS).length;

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
  const validKeys = Object.keys(VARIABLE_LABELS) as (keyof GBSBrightonForm)[];
  const result: Partial<GBSBrightonForm> = {};
  for (const key of validKeys) {
    const found = extracted.find((v) => v.variable === key);
    result[key] =
      found && ["yes", "no", "unknown"].includes(found.value) ? (found.value as Ternary) : "unknown";
  }
  return result as GBSBrightonForm;
}

// ── Timeout helper ────────────────────────────────────────────────────────────
// Aborta si el proveedor no responde en TIMEOUT_MS — evita esperar 80s
const TIMEOUT_MS = 12_000;

// Techo de tokens de salida. El JSON de 12 variables con evidencia corta (<80
// chars) cabe holgadamente en ~1k tokens; 2048 deja margen sin permitir
// generación desbocada que alargue la respuesta.
const MAX_OUTPUT_TOKENS = 2048;

function fetchWithTimeout(url: string, options: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

// ── Modelos OpenRouter verificados (API real, abril 2026) ─────────────────────
// Alta capacidad: extracción de calidad equivalente. Se corren EN PARALELO.
const HIGH_CAPABILITY_MODELS = [
  "meta-llama/llama-3.3-70b-instruct:free",
  "nousresearch/hermes-3-llama-3.1-405b:free",
  "nvidia/nemotron-3-super-120b-a12b:free",
  "openai/gpt-oss-120b:free",
];

// Modelos pequeños: SOLO último recurso (no compiten por velocidad para no
// degradar la calidad de extracción salvo que todo lo demás falle).
const SMALL_FALLBACK_MODELS = ["openai/gpt-oss-20b:free", "meta-llama/llama-3.2-3b-instruct:free"];

// ── Providers ─────────────────────────────────────────────────────────────────

async function callOpenRouter(apiKey: string, model: string, text: string): Promise<string | null> {
  try {
    const response = await fetchWithTimeout("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://gbs-brighton-verificador.local",
        "X-Title": "GBS Brighton Verificador",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: `Extrae las variables Brighton:\n\n---\n${text}\n---` },
        ],
        temperature: 0.1,
        max_tokens: MAX_OUTPUT_TOKENS,
        response_format: { type: "json_object" },
        // Enrutamiento por throughput: sirve el modelo desde el host más
        // rápido disponible (reduce latencia sin cambiar el modelo/calidad).
        provider: { sort: "throughput" },
      }),
    });
    if ([400, 404, 429, 503].includes(response.status)) {
      console.warn(`[OR] ${model} → ${response.status}`);
      return null;
    }
    if (!response.ok) throw new Error(`OR ${response.status}: ${await response.text()}`);
    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? null;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      console.warn(`[OR] ${model} → timeout`);
      return null;
    }
    throw err;
  }
}

async function callGroq(text: string): Promise<string | null> {
  const apiKey = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
  if (!apiKey) return null;
  console.log(`[Groq] → ${model}`);
  try {
    const response = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: `Extrae las variables Brighton:\n\n---\n${text}\n---` },
        ],
        temperature: 0.1,
        max_tokens: MAX_OUTPUT_TOKENS,
        response_format: { type: "json_object" },
      }),
    });
    if (!response.ok) {
      console.warn(`[Groq] ${response.status}`);
      return null;
    }
    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? null;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      console.warn("[Groq] timeout");
      return null;
    }
    console.warn("[Groq] error:", err);
    return null;
  }
}

async function callMistral(text: string): Promise<string | null> {
  const apiKey = process.env.MISTRAL_API_KEY;
  const model = process.env.MISTRAL_MODEL || "mistral-small-latest";
  if (!apiKey) return null;
  console.log(`[Mistral] → ${model}`);
  try {
    const response = await fetchWithTimeout("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: `Extrae las variables Brighton:\n\n---\n${text}\n---` },
        ],
        temperature: 0.1,
        max_tokens: MAX_OUTPUT_TOKENS,
        response_format: { type: "json_object" },
      }),
    });
    if (!response.ok) {
      console.warn(`[Mistral] ${response.status}`);
      return null;
    }
    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? null;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      console.warn("[Mistral] timeout");
      return null;
    }
    console.warn("[Mistral] error:", err);
    return null;
  }
}

async function callNvidia(text: string): Promise<string | null> {
  const apiKey = process.env.NVIDIA_API_KEY;
  const model = process.env.NVIDIA_MODEL || "meta/llama-3.3-70b-instruct";
  if (!apiKey) return null;
  console.log(`[NVIDIA] → ${model}`);
  try {
    const response = await fetchWithTimeout("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: `Extrae las variables Brighton:\n\n---\n${text}\n---` },
        ],
        temperature: 0.1,
        max_tokens: MAX_OUTPUT_TOKENS,
        response_format: { type: "json_object" },
      }),
    });
    if (!response.ok) {
      console.warn(`[NVIDIA] ${response.status}`);
      return null;
    }
    const data = await response.json();
    return data.choices?.[0]?.message?.content ?? null;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      console.warn("[NVIDIA] timeout");
      return null;
    }
    console.warn("[NVIDIA] error:", err);
    return null;
  }
}

// ── Carrera paralela ──────────────────────────────────────────────────────────
// Lanza Groq + OpenRouter + Mistral + NVIDIA simultáneamente. Gana el primero
// en responder. OpenRouter compite con varios modelos de alta capacidad a la vez.
async function raceProviders(
  orApiKey: string | undefined,
  preferredModel: string,
  text: string,
): Promise<{ content: string; modelUsed: string } | null> {
  type Result = { content: string; modelUsed: string };
  const attempts: Promise<Result | null>[] = [];

  // Slot 0: Groq — LPU chips, el más rápido (1-3s típico)
  attempts.push(
    callGroq(text).then((content) =>
      content
        ? { content, modelUsed: `groq/${process.env.GROQ_MODEL || "llama-3.3-70b-versatile"} (direct)` }
        : null,
    ),
  );

  // Slot 1: OpenRouter — modelos de alta capacidad EN PARALELO (gana el más
  // rápido que responda). Los modelos pequeños quedan como respaldo retrasado
  // para no degradar la calidad salvo que todo lo demás falle.
  if (orApiKey) {
    const highCap = [preferredModel, ...HIGH_CAPABILITY_MODELS.filter((m) => m !== preferredModel)];

    // Cada modelo de alta capacidad compite por separado.
    for (const model of highCap) {
      attempts.push(
        callOpenRouter(orApiKey, model, text).then((content) =>
          content ? { content, modelUsed: model } : null,
        ),
      );
    }

    // Respaldo: modelos pequeños, iterados en serie y arrancados con un pequeño
    // retraso para que no "ganen" la carrera frente a los de alta capacidad.
    const smallModels = SMALL_FALLBACK_MODELS.filter((m) => m !== preferredModel);
    if (smallModels.length > 0) {
      attempts.push(
        (async (): Promise<Result | null> => {
          await new Promise((r) => setTimeout(r, 2500));
          for (const model of smallModels) {
            const content = await callOpenRouter(orApiKey, model, text);
            if (content) return { content, modelUsed: model };
          }
          return null;
        })(),
      );
    }
  }

  // Slot 2: Mistral directo
  attempts.push(
    callMistral(text).then((content) =>
      content
        ? { content, modelUsed: `mistral/${process.env.MISTRAL_MODEL || "mistral-small-latest"} (direct)` }
        : null,
    ),
  );

  // Slot 3: NVIDIA directo
  attempts.push(
    callNvidia(text).then((content) =>
      content
        ? {
            content,
            modelUsed: `nvidia/${process.env.NVIDIA_MODEL || "meta/llama-3.3-70b-instruct"} (direct)`,
          }
        : null,
    ),
  );

  try {
    const winner = await Promise.any(
      attempts.map((p) =>
        p.then((r) => {
          if (!r) throw new Error("null");
          return r;
        }),
      ),
    );
    console.log(`[Extractor] ✓ Ganador: ${winner.modelUsed}`);
    return winner;
  } catch {
    return null;
  }
}

// ── Función principal exportada ───────────────────────────────────────────────

/**
 * Extrae variables Brighton de texto clínico libre.
 * Usa carrera paralela entre proveedores para máxima velocidad.
 */
export async function extractFromClinicalText(
  text: string,
): Promise<{ extraction: LLMExtractionResult; form: GBSBrightonForm }> {
  const orApiKey = process.env.OPENROUTER_API_KEY;
  const preferredModel = process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free";

  if (!orApiKey && !process.env.MISTRAL_API_KEY && !process.env.NVIDIA_API_KEY) {
    throw new Error(
      "Ninguna API key configurada. Agrega OPENROUTER_API_KEY, MISTRAL_API_KEY o NVIDIA_API_KEY en .env.local",
    );
  }
  if (!text.trim()) throw new Error("El texto clínico está vacío.");

  console.log("[Extractor] Lanzando carrera de proveedores en paralelo...");
  const winner = await raceProviders(orApiKey, preferredModel, text);

  if (!winner) {
    throw new Error(
      "Todos los proveedores no están disponibles (OpenRouter, Mistral, NVIDIA). Intenta de nuevo en unos segundos.",
    );
  }

  const rawContent = winner.content;
  const modelUsed = winner.modelUsed;

  // ── Parsear respuesta ─────────────────────────────────────────────────────
  let cleanedContent = rawContent.trim();

  // Quitar bloques ```json ... ```
  const codeBlockMatch = cleanedContent.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (codeBlockMatch) cleanedContent = codeBlockMatch[1].trim();

  // Extraer primer objeto JSON (quita texto antes/después)
  const jsonObjMatch = cleanedContent.match(/\{[\s\S]*/);
  if (jsonObjMatch) cleanedContent = jsonObjMatch[0];

  let variables: ExtractedVariable[];

  // Intento 1: parse completo
  try {
    const parsed = LLMResponseSchema.parse(JSON.parse(cleanedContent));
    variables = parsed.variables as ExtractedVariable[];
  } catch {
    // Intento 2: recuperación parcial via regex (JSON truncado)
    const varMatches = cleanedContent.matchAll(
      /\{\s*"variable"\s*:\s*"([^"]+)"\s*,\s*"value"\s*:\s*"(yes|no|unknown)"(?:\s*,\s*"evidence"\s*:\s*"([^"]*?)")?(?:\s*,\s*"confidence"\s*:\s*([0-9.]+))?[^}]*?\}/g,
    );
    const recovered: ExtractedVariable[] = [];
    for (const m of varMatches) {
      recovered.push({
        variable: m[1] as keyof GBSBrightonForm,
        value: m[2] as "yes" | "no" | "unknown",
        evidence: m[3] || "Extraído de respuesta parcial",
        confidence: m[4] ? parseFloat(m[4]) : 0.5,
      });
    }
    if (recovered.length > 0) {
      console.warn(`[Extractor] JSON truncado — recuperadas ${recovered.length}/${N_VARS} variables.`);
      variables = recovered;
    } else {
      throw new Error(`Respuesta no parseable. Raw: ${rawContent.substring(0, 300)}`);
    }
  }

  const form = normalizeExtraction(variables);

  const extraction: LLMExtractionResult = {
    variables,
    raw_text: text,
    model_used: modelUsed,
    extraction_timestamp: new Date().toISOString(),
  };

  return { extraction, form };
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
