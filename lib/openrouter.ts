/**
 * lib/openrouter.ts
 * Cliente OpenRouter para extracción estructurada de variables Brighton.
 *
 * REGLA CRÍTICA: Esta función SOLO extrae variables. NO clasifica ni diagnostica.
 * La clasificación Brighton ocurre en lib/brighton.ts (código determinístico).
 */

import { z } from "zod";
import {
  GBSBrightonForm,
  ExtractedVariable,
  LLMExtractionResult,
  Ternary,
  VARIABLE_LABELS,
} from "./types";

// Schema Zod para validar la respuesta del LLM
const ExtractedVariableSchema = z.object({
  variable: z.string(),
  value: z.enum(["yes", "no", "unknown"]),
  evidence: z.string(),
  confidence: z.number().min(0).max(1),
  contradiction_note: z.string().optional(),
});

const LLMResponseSchema = z.object({
  variables: z.array(ExtractedVariableSchema),
});

// Prompt interno del extractor — diseñado para mínima alucinación
const SYSTEM_PROMPT = `Eres un extractor clínico estructurado especializado en el Síndrome de Guillain-Barré (SGB).

TU ROL:
- Leer texto clínico y extraer información sobre variables específicas
- NO diagnosticar
- NO inferir datos no presentes en el texto  
- NO completar información que no está explícita
- Usar "unknown" cuando no hay evidencia clara en el texto

VARIABLES A EXTRAER:
${Object.entries(VARIABLE_LABELS)
  .map(([key, label]) => `- ${key}: ${label}`)
  .join("\n")}

REGLAS DE EXTRACCIÓN:
1. Solo marca "yes" si hay evidencia textual explícita que confirma la variable
2. Solo marca "no" si hay evidencia textual explícita que niega la variable
3. Si no hay información clara → "unknown"
4. El campo "evidence" debe citar el texto original (máx 150 caracteres)
5. confidence: 0.9+ solo si la evidencia es muy explícita y sin ambigüedad

FORMATO DE RESPUESTA:
Responde SOLO con JSON válido, sin texto adicional antes o después:

{
  "variables": [
    {
      "variable": "nombre_de_variable",
      "value": "yes|no|unknown",
      "evidence": "cita textual del documento clínico",
      "confidence": 0.85,
      "contradiction_note": "nota opcional si hay contradicción"
    }
  ]
}

IMPORTANTE: Incluye las 12 variables aunque sean "unknown". Nunca omitas variables.`;

/**
 * Normaliza el output LLM a GBSBrightonForm completo.
 * Variables no extraídas o inválidas → "unknown".
 */
function normalizeExtraction(
  extracted: ExtractedVariable[]
): GBSBrightonForm {
  const validKeys = Object.keys(VARIABLE_LABELS) as (keyof GBSBrightonForm)[];
  const result: Partial<GBSBrightonForm> = {};

  for (const key of validKeys) {
    const found = extracted.find((v) => v.variable === key);
    if (found && ["yes", "no", "unknown"].includes(found.value)) {
      result[key] = found.value as Ternary;
    } else {
      result[key] = "unknown";
    }
  }

  return result as GBSBrightonForm;
}

/**
 * Extrae variables Brighton de texto clínico libre usando OpenRouter.
 *
 * @param text - Texto clínico libre (historia, LCR, EMG, etc.)
 * @returns LLMExtractionResult con variables extraídas y formulario normalizado
 */
export async function extractFromClinicalText(
  text: string
): Promise<{ extraction: LLMExtractionResult; form: GBSBrightonForm }> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model =
    process.env.OPENROUTER_MODEL || "openai/gpt-oss-20b:free";

  if (!apiKey) {
    throw new Error(
      "OPENROUTER_API_KEY no configurada. Agrega la API key en .env.local"
    );
  }

  if (!text.trim()) {
    throw new Error("El texto clínico está vacío.");
  }

  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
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
          {
            role: "user",
            content: `Extrae las variables Brighton del siguiente texto clínico:\n\n---\n${text}\n---`,
          },
        ],
        temperature: 0.1, // Muy baja — extracción determinística
        max_tokens: 1500,
        response_format: { type: "json_object" },
      }),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Error OpenRouter ${response.status}: ${errorText}`
    );
  }

  const data = await response.json();
  const rawContent = data.choices?.[0]?.message?.content;

  if (!rawContent) {
    throw new Error("OpenRouter no devolvió contenido en la respuesta.");
  }

  // Parsear y validar con Zod
  let parsed: z.infer<typeof LLMResponseSchema>;
  try {
    const json = JSON.parse(rawContent);
    parsed = LLMResponseSchema.parse(json);
  } catch {
    throw new Error(
      `La respuesta del LLM no es JSON válido o no cumple el schema esperado. Raw: ${rawContent.substring(0, 200)}`
    );
  }

  const variables = parsed.variables as ExtractedVariable[];
  const form = normalizeExtraction(variables);

  const extraction: LLMExtractionResult = {
    variables,
    raw_text: text,
    model_used: model,
    extraction_timestamp: new Date().toISOString(),
  };

  return { extraction, form };
}

/**
 * Genera reporte de completitud a partir del formulario normalizado.
 */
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

  const missing_variables = allKeys
    .filter((k) => form[k] === "unknown")
    .map((k) => VARIABLE_LABELS[k]);

  const critical_missing = criticalKeys
    .filter((k) => form[k] === "unknown")
    .map((k) => VARIABLE_LABELS[k]);

  // Detectar inconsistencias
  const inconsistencies: string[] = [];
  if (
    form.csf_done === "no" &&
    (form.csf_protein_elevated === "yes" || form.csf_wbc_lt_50 === "yes")
  ) {
    inconsistencies.push(
      "LCR marcado como no realizado pero hay resultados registrados"
    );
  }
  if (
    form.ncs_emg_done === "no" &&
    form.ncs_emg_compatible_gbs === "yes"
  ) {
    inconsistencies.push(
      "NCS/EMG marcado como no realizado pero hay compatibilidad registrada"
    );
  }

  const total = allKeys.length;
  const filled = allKeys.filter((k) => form[k] !== "unknown").length;
  const completeness_score = Math.round((filled / total) * 100);

  return {
    missing_variables,
    inconsistencies,
    critical_missing,
    completeness_score,
  };
}
