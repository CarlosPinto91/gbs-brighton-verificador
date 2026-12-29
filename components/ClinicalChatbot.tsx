"use client";

import { useState, useRef } from "react";
import { ChatbotAnalysisResult, GBSBrightonForm, VARIABLE_LABELS } from "@/lib/types";
import BrightonResultPanel from "./BrightonResultPanel";
import { classifyBrighton } from "@/lib/brighton";

// ── Casos de ejemplo con datos estructurados hardcoded ────────────────────────
// No dependen de LLM. classifyBrighton() se llama directamente en cliente.
interface ExampleCase {
  label: string;
  text: string;
  preloadedForm: GBSBrightonForm;
}

const EXAMPLE_CASES: ExampleCase[] = [
  {
    label: "Historia clínica típica SGB — Nivel 1",
    text: `Paciente masculino de 42 años. Consulta por debilidad progresiva, simétrica y bilateral en los cuatro miembros de inicio 7 días atrás, con carácter flácido. Antecedente de infección respiratoria 3 semanas previas. Al examen neurológico: arreflexia osteotendinosa generalizada en miembros superiores e inferiores. Los síntomas progresaron hasta el nadir al décimo día desde el inicio (cumpliendo criterio de nadir entre 12 horas y 28 días). El curso clínico es monofásico sin fluctuaciones ni recaídas. No se identificó diagnóstico alternativo. Punción lumbar: proteínas en LCR 148 mg/dL (elevadas), leucocitos 4/mm³ (disociación albuminocitológica). Estudio de neuroconducción y electromiografía compatibles con polirradiculoneuropatía desmielinizante aguda (AIDP). Sin compromiso esfinteriano.`,
    preloadedForm: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "yes",
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      csf_done: "yes",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "yes",
      ncs_emg_done: "yes",
      ncs_emg_compatible_gbs: "yes",
    },
  },
  {
    label: "Caso con información parcial — Nivel 3",
    text: `Paciente de 67 años con debilidad bilateral en miembros inferiores de 10 días de evolución, carácter flácido. Reflejos osteotendinosos abolidos. Curso monofásico aparente, nadir alrededor del día 8. No hay diagnóstico alternativo claro. No se ha realizado punción lumbar ni estudios de neuroconducción aún.`,
    preloadedForm: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "yes",
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      csf_done: "no",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    label: "Caso atípico / probable exclusión — Nivel 5",
    text: `Mujer de 55 años con antecedente de Lupus eritematoso sistémico. Presenta debilidad en miembros inferiores de 3 semanas de evolución, espástica, con hiperreflexia y signo de Babinski positivo. El cuadro es fluctuante. LCR con pleocitosis (68 leucocitos/mm³), proteínas normales. Sospecha de mielitis transversa por LES como diagnóstico alternativo confirmado.`,
    preloadedForm: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "no",
      reflexes_decreased_absent_in_weak_limbs: "no",
      monophasic_course: "no",
      nadir_12h_to_28d: "unknown",
      alternative_diagnosis_present: "yes",
      csf_done: "yes",
      csf_protein_elevated: "no",
      csf_wbc_lt_50: "no",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
];

// ── Construye un ChatbotAnalysisResult desde datos hardcoded ──────────────────
function buildPreloadedResult(ex: ExampleCase): ChatbotAnalysisResult {
  const form = ex.preloadedForm;
  const brighton = classifyBrighton(form);

  // Construir variables simuladas (sin citas de evidencia reales)
  const variables = (Object.keys(form) as (keyof GBSBrightonForm)[]).map((key) => ({
    variable: key,
    value: form[key] as "yes" | "no" | "unknown",
    evidence: "Dato precargado (ejemplo estructurado)",
    confidence: 1.0,
  }));

  const allKeys = Object.keys(VARIABLE_LABELS) as (keyof GBSBrightonForm)[];
  const filled = allKeys.filter((k) => form[k] !== "unknown").length;
  const completeness_score = Math.round((filled / allKeys.length) * 100);

  const criticalKeys: (keyof GBSBrightonForm)[] = [
    "limb_weakness_present",
    "weakness_bilateral",
    "weakness_flaccid",
    "reflexes_decreased_absent_in_weak_limbs",
    "monophasic_course",
    "nadir_12h_to_28d",
    "alternative_diagnosis_present",
  ];

  return {
    extraction: {
      variables,
      raw_text: ex.text,
      model_used: "ejemplo-precargado",
      extraction_timestamp: new Date().toISOString(),
    },
    form,
    brighton,
    completeness: {
      missing_variables: allKeys.filter((k) => form[k] === "unknown").map((k) => VARIABLE_LABELS[k]),
      critical_missing: criticalKeys.filter((k) => form[k] === "unknown").map((k) => VARIABLE_LABELS[k]),
      inconsistencies: [],
      completeness_score,
    },
  };
}

// ── Componente principal ──────────────────────────────────────────────────────
// Límite de longitud del texto clínico (debe coincidir con el del API Route
// en app/api/extract/route.ts). Controla el costo en tokens por petición.
const MAX_TEXT_LENGTH = 6000;

export default function ClinicalChatbot() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ChatbotAnalysisResult | null>(null);
  const [isPreloaded, setIsPreloaded] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  const overLimit = text.length > MAX_TEXT_LENGTH;

  const handleAnalyze = async () => {
    if (!text.trim() || text.trim().length < 20) {
      setError("Ingresa al menos 20 caracteres de texto clínico.");
      return;
    }
    if (text.length > MAX_TEXT_LENGTH) {
      setError(
        `El texto excede el máximo de ${MAX_TEXT_LENGTH.toLocaleString("es")} caracteres. ` +
          "Resume la historia clínica a la información relevante.",
      );
      return;
    }

    setError(null);
    setLoading(true);
    setRetryCount(0);
    setResult(null);
    setIsPreloaded(false);

    const MAX_RETRIES = 3;
    const RETRY_DELAY_MS = 1500;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        setRetryCount(attempt);
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      }
      try {
        const res = await fetch("/api/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });

        const data = await res.json();

        if (!res.ok) {
          // Errores de validación del propio texto (no clínico, demasiado largo,
          // muy corto): mostrar el mensaje del servidor directamente, sin reintentar.
          const isValidationError =
            data.notClinical === true || res.status === 422 || res.status === 413 || res.status === 400;

          if (isValidationError) {
            setError(data.error || "El texto no es válido para el análisis.");
            setLoading(false);
            setRetryCount(0);
            return;
          }

          // Si es error de proveedor, reintentamos; si es otro error, salimos
          const isProviderError =
            data.error?.includes("proveedores") ||
            data.error?.includes("OpenRouter") ||
            data.error?.includes("timeout") ||
            res.status === 503 ||
            res.status === 429;

          if (!isProviderError || attempt === MAX_RETRIES - 1) {
            throw new Error("FRIENDLY");
          }
          // Reintenta
          continue;
        }

        // Éxito
        setResult(data as ChatbotAnalysisResult);
        setLoading(false);
        setRetryCount(0);
        setTimeout(() => {
          resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 150);
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.message === "FRIENDLY") {
          break; // Error no recuperable
        }
        // Error de red u otro — reintentamos si quedan intentos
        if (attempt === MAX_RETRIES - 1) break;
      }
    }

    // Todos los intentos fallaron
    setLoading(false);
    setRetryCount(0);
    setError("El servicio está temporalmente saturado. Por favor, intente de nuevo en unos segundos.");
  };

  const handleLoadExample = (ex: ExampleCase) => {
    setText(ex.text);
    setError(null);
    const preloaded = buildPreloadedResult(ex);
    setResult(preloaded);
    setIsPreloaded(true);
    setTimeout(() => {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
  };

  const handleClear = () => {
    setText("");
    setResult(null);
    setError(null);
    setIsPreloaded(false);
  };

  const completenessColor =
    result && result.completeness.completeness_score >= 80
      ? "#059669"
      : result && result.completeness.completeness_score >= 50
        ? "#d97706"
        : "#dc2626";

  return (
    <div className="space-y-5">
      {/* ── Instrucción clínica ── */}
      <div
        className="rounded-xl p-4 text-sm"
        style={{
          background: "color-mix(in oklab, var(--brand-primary) 5%, var(--surface-card))",
          border: "1px solid color-mix(in oklab, var(--brand-primary) 18%, transparent)",
        }}
      >
        <div className="flex items-start gap-3">
          <span className="text-lg shrink-0">📝</span>
          <div>
            <p className="font-semibold mb-1" style={{ color: "var(--brand-primary)" }}>
              ¿Qué información debe incluir el texto clínico?
            </p>
            <p className="leading-relaxed" style={{ color: "#475569" }}>
              Para clasificar el nivel de certeza Brighton, el texto debe describir:{" "}
              <strong>debilidad en miembros</strong> (presencia, bilateralidad y carácter flácido),{" "}
              <strong>reflejos osteotendinosos</strong>, <strong>curso clínico</strong> (monofásico o
              fluctuante), <strong>tiempo hasta el nadir</strong>, resultados del{" "}
              <strong>líquido cefalorraquídeo (LCR)</strong>, resultados de{" "}
              <strong>neuroconducción / EMG</strong> y, si los hay, <strong>diagnósticos alternativos</strong>
              . Si esta información no está presente, el sistema no podrá completar la clasificación.
            </p>
            {/* Aviso de privacidad */}
            <p
              className="mt-2 text-xs leading-relaxed rounded-lg px-3 py-2"
              style={{
                background: "rgba(245,158,11,0.06)",
                border: "1px solid rgba(245,158,11,0.2)",
                color: "#92400e",
              }}
            >
              🔒 <strong>Recomendación de privacidad:</strong> aunque esta herramienta no almacena información
              clínica ni personal, se recomienda omitir datos identificables del paciente (nombre, cédula,
              fecha de nacimiento, institución) que no sean necesarios para la evaluación diagnóstica.
            </p>
          </div>
        </div>
      </div>

      {/* ── Ejemplos rápidos (precargados, sin LLM) ── */}
      <div className="card p-4">
        <p className="section-label mb-1">Cargar caso de ejemplo</p>
        <p className="text-xs mb-3" style={{ color: "var(--text-muted)" }}>
          Casos de referencia con clasificación instantánea.
        </p>
        <div className="flex gap-2 flex-wrap">
          {EXAMPLE_CASES.map((ex, i) => (
            <button
              key={i}
              className="btn-secondary text-xs py-1.5 px-3"
              onClick={() => handleLoadExample(ex)}
            >
              {ex.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Área de texto ── */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="section-label">Texto clínico libre</p>
          <span
            className="text-xs font-mono"
            style={{ color: overLimit ? "var(--level-5)" : "var(--text-muted)" }}
          >
            {text.length.toLocaleString("es")} / {MAX_TEXT_LENGTH.toLocaleString("es")}
          </span>
        </div>
        <textarea
          className="clinical-textarea"
          rows={10}
          value={text}
          maxLength={MAX_TEXT_LENGTH}
          onChange={(e) => {
            setText(e.target.value);
            if (result && !isPreloaded) setResult(null);
          }}
          placeholder="Pegue aquí la historia clínica, notas de evolución, examen neurológico, resultados de LCR, EMG y cualquier información diagnóstica relevante.&#10;&#10;Incluya descripción de la debilidad, bilateralidad, reflejos, curso clínico y diagnósticos alternativos para una clasificación Brighton completa."
          id="clinical-text-input"
        />

        {error && (
          <div
            className="flex items-start gap-2 text-sm rounded-lg p-3"
            style={{
              background: "rgba(220,38,38,0.06)",
              border: "1px solid rgba(220,38,38,0.2)",
              color: "#dc2626",
            }}
          >
            <span className="shrink-0">⚠</span>
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-3 flex-wrap">
          <button
            className="btn-primary flex-1"
            onClick={handleAnalyze}
            disabled={loading || text.trim().length < 20 || overLimit || isPreloaded}
            id="analyze-btn"
          >
            {loading ? (
              <>
                <div className="spinner" />
                <span>Analizando...</span>
              </>
            ) : (
              <>
                <span>🔍</span>
                <span>Analizar con IA</span>
              </>
            )}
          </button>
          {(text || result) && (
            <button className="btn-secondary" onClick={handleClear} disabled={loading}>
              ↺ Limpiar
            </button>
          )}
        </div>
      </div>

      {/* ── Loading ── */}
      {loading && (
        <div className="card p-8 flex flex-col items-center gap-4 animate-fade-in">
          <div
            className="w-12 h-12 rounded-full border-2 animate-spin"
            style={{
              borderColor: "color-mix(in oklab, var(--brand-primary) 25%, transparent)",
              borderTopColor: "var(--brand-primary)",
            }}
          />
          <div className="text-center">
            <p className="font-medium" style={{ color: "var(--text-primary)" }}>
              {retryCount > 0 ? "Reintentando conexión..." : "Procesando texto clínico"}
            </p>
            <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
              {retryCount > 0
                ? `Intento ${retryCount + 1} de 3 — el servicio responderá en breve`
                : "Extrayendo variables · Clasificando nivel Brighton"}
            </p>
          </div>
        </div>
      )}

      {/* ── Resultado ── */}
      {result && !loading && (
        <div ref={resultRef} className="space-y-4 animate-slide-up">
          {/* Banner de ejemplo precargado */}
          {isPreloaded && !result.brighton.blocked && (
            <div
              className="flex items-center gap-2 text-xs rounded-lg px-3 py-2"
              style={{
                background: "rgba(5,150,105,0.06)",
                border: "1px solid rgba(5,150,105,0.2)",
                color: "#065f46",
              }}
            >
              <span>⚡</span>
              <span>
                <strong>Ejemplo precargado:</strong> clasificación instantánea sin IA. Los campos
                estructurados fueron definidos manualmente para este caso de referencia.
              </span>
            </div>
          )}

          {/* ── CASO BLOQUEADO: muestra solo el panel de error ── */}
          {result.brighton.blocked ? (
            <div>
              <div className="section-label mb-3">━ Clasificación Brighton</div>
              <BrightonResultPanel result={result.brighton} showExport={false} />
              {/* Contexto de extracción mínimo (opcional) */}
              <div
                className="mt-3 text-xs rounded-lg px-3 py-2"
                style={{
                  background: "rgba(148,163,184,0.06)",
                  border: "1px solid rgba(148,163,184,0.15)",
                  color: "#64748b",
                }}
              >
                📋 El sistema extrajo los siguientes valores del texto clínico, pero detectó un conflicto que
                impide clasificar. Corrija la inconsistencia en el texto y vuelva a analizar.
              </div>
            </div>
          ) : (
            <>
              {/* Completitud — oculta solo en Nivel 5a (diagnóstico alternativo confirmado).
                  En 5b (incompatibilidad clínica) se muestra para ver el desglose completo,
                  incluido el estado de LCR y NCS/EMG. */}
              {!(result.brighton.level === 5 && result.form?.alternative_diagnosis_present === "yes") && (
                <div className="card p-4">
                  <div className="flex items-center justify-between mb-3">
                    <p className="section-label">Completitud diagnóstica</p>
                    <span className="text-lg font-bold" style={{ color: completenessColor }}>
                      {result.completeness.completeness_score}%
                    </span>
                  </div>
                  <div className="progress-bar mb-3">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${result.completeness.completeness_score}%`,
                        background: completenessColor,
                      }}
                    />
                  </div>

                  {/* Variables como chips */}
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    {result.extraction.variables.map((v, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs"
                        style={{
                          background:
                            v.value === "yes"
                              ? "rgba(5,150,105,0.07)"
                              : v.value === "no"
                                ? "rgba(220,38,38,0.06)"
                                : "rgba(148,163,184,0.08)",
                          border: `1px solid ${
                            v.value === "yes"
                              ? "rgba(5,150,105,0.2)"
                              : v.value === "no"
                                ? "rgba(220,38,38,0.15)"
                                : "rgba(148,163,184,0.2)"
                          }`,
                        }}
                      >
                        <span
                          style={{
                            color: v.value === "yes" ? "#059669" : v.value === "no" ? "#dc2626" : "#94a3b8",
                          }}
                        >
                          {VARIABLE_LABELS[v.variable as keyof typeof VARIABLE_LABELS] || v.variable}
                        </span>
                        <span
                          className="font-bold shrink-0"
                          style={{
                            color: v.value === "yes" ? "#059669" : v.value === "no" ? "#dc2626" : "#cbd5e1",
                          }}
                        >
                          {v.value === "yes" ? "Sí" : v.value === "no" ? "No" : "?"}
                        </span>
                      </div>
                    ))}
                  </div>

                  {result.completeness.critical_missing.length > 0 &&
                    (() => {
                      // Genera mensajes espec\u00edficos por variable (solo capa UX)
                      const form = result.brighton.form;
                      const specificMessages: string[] = result.completeness.critical_missing.map((label) => {
                        const lc = label.toLowerCase();
                        if (lc.includes("reflejo")) {
                          if (form?.limb_weakness_present === "yes") {
                            return "\u26a0\ufe0f Reflejos en miembros d\u00e9biles sin confirmar: el texto describe debilidad pero no precisa si los reflejos est\u00e1n disminuidos o ausentes en esos mismos segmentos";
                          }
                          return "\u26a0\ufe0f Reflejos osteotendinosos no confirmados: especifique si est\u00e1n disminuidos o ausentes en miembros con debilidad";
                        }
                        if (lc.includes("nadir") || lc.includes("tiempo hasta")) {
                          return "\u26a0\ufe0f Nadir no confirmado: evite expresiones ambiguas como \u201caproximadamente\u201d o \u201calrededor de\u201d; especifique el d\u00eda exacto o el rango";
                        }
                        if (lc.includes("monof\u00e1sico") || lc.includes("curso cl\u00ednico")) {
                          return "\u26a0\ufe0f Curso cl\u00ednico no confirmado como monof\u00e1sico: especifique si hubo recidivas, fluctuaciones o progresi\u00f3n secundaria";
                        }
                        if (lc.includes("bilateral")) {
                          return "\u26a0\ufe0f Bilateralidad de la debilidad no confirmada: indique si el compromiso motor afecta ambos lados del cuerpo";
                        }
                        if (lc.includes("alternativo")) {
                          return "\u26a0\ufe0f Diagn\u00f3stico alternativo sin aclarar: indique expl\u00edcitamente si hay o no un diagn\u00f3stico alternativo confirmado";
                        }
                        return `\u26a0\ufe0f ${label}: informaci\u00f3n insuficiente o ambigua para clasificar`;
                      });
                      return (
                        <div className="space-y-1 mt-1">
                          {specificMessages.map((msg, i) => (
                            <div key={i} className="clinical-warning">
                              <div>{msg}</div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}

                  {result.completeness.inconsistencies.length > 0 && (
                    <div
                      className="mt-2 text-xs flex items-start gap-2 rounded p-2"
                      style={{
                        background: "rgba(217,119,6,0.06)",
                        border: "1px solid rgba(217,119,6,0.2)",
                        color: "#92400e",
                      }}
                    >
                      <span className="shrink-0">⚠</span>
                      <div>
                        <strong>Inconsistencias detectadas:</strong>{" "}
                        {result.completeness.inconsistencies.join("; ")}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Resultado Brighton completo */}
              <div>
                <div className="section-label mb-3">━ Clasificación Brighton</div>
                <BrightonResultPanel result={result.brighton} showExport={false} />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
