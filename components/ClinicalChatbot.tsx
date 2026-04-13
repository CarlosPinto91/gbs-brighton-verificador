"use client";

import { useState, useRef } from "react";
import { ChatbotAnalysisResult } from "@/lib/types";
import BrightonResultPanel from "./BrightonResultPanel";
import { VARIABLE_LABELS } from "@/lib/types";

const EXAMPLE_TEXTS = [
  {
    label: "Historia clínica típica SGB",
    text: `Paciente masculino de 42 años con antecedente de SARS-CoV-2 hace 3 semanas. Consulta por debilidad progresiva en los cuatro miembros de inicio 5 días atrás. La debilidad es simétrica y bilateral, predominantemente en miembros inferiores, con carácter flácido. Al examen neurológico: hiporreflexia generalizada, sin alteración de esfínteres. El paciente refiere que los síntomas han progresado rápidamente en los últimos días sin estabilización. Se realizó punción lumbar: proteínas en LCR 145 mg/dL (elevadas), leucocitos 3 por mm3. Electromiografía compatible con polineuropatía desmielinizante aguda. No hay diagnóstico alternativo identificado.`,
  },
  {
    label: "Caso con información parcial",
    text: `Paciente de 67 años con debilidad en miembros inferiores de 10 días de evolución. Bilateral, reflejos osteotendinosos abolidos. No se ha realizado LCR ni electromiografía aún. Curso monofásico aparente. No hay diagnóstico alternativo claro en este momento.`,
  },
  {
    label: "Caso atípico / probable exclusión",
    text: `Mujer de 55 años con antecedente de Lupus eritematoso sistémico. Presenta debilidad en miembros inferiores de 3 semanas de evolución, espástica, con hiperreflexia. El cuadro es fluctuante. LCR con pleocitosis (68 leucocitos), proteínas normales. Sospecha de mielitis por LES.`,
  },
];

export default function ClinicalChatbot() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ChatbotAnalysisResult | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const handleAnalyze = async () => {
    if (!text.trim() || text.trim().length < 20) {
      setError("Ingresa al menos 20 caracteres de texto clínico.");
      return;
    }

    setError(null);
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `Error ${res.status}`);
      }

      setResult(data as ChatbotAnalysisResult);

      setTimeout(() => {
        resultRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 150);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error desconocido";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setText("");
    setResult(null);
    setError(null);
  };

  const completenessColor =
    result && result.completeness.completeness_score >= 80
      ? "text-emerald-400"
      : result && result.completeness.completeness_score >= 50
      ? "text-amber-400"
      : "text-red-400";

  return (
    <div className="space-y-5">
      {/* Advertencia clínica */}
      <div className="clinical-warning">
        <span className="text-lg shrink-0">🤖</span>
        <div>
          <strong>El LLM solo extrae variables. No diagnostica.</strong> La
          clasificación Brighton es 100% determinística en código. Siempre
          verificar con criterio clínico profesional.
        </div>
      </div>

      {/* Ejemplos rápidos */}
      <div className="card p-4">
        <p className="section-label mb-2">Cargar ejemplo</p>
        <div className="flex gap-2 flex-wrap">
          {EXAMPLE_TEXTS.map((ex, i) => (
            <button
              key={i}
              className="btn-secondary text-xs py-1.5 px-3"
              onClick={() => {
                setText(ex.text);
                setResult(null);
                setError(null);
              }}
            >
              {ex.label}
            </button>
          ))}
        </div>
      </div>

      {/* Área de texto */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="section-label">Texto clínico libre</p>
          <span className="text-xs text-slate-500">{text.length} caracteres</span>
        </div>
        <textarea
          className="clinical-textarea"
          rows={10}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (result) setResult(null);
          }}
          placeholder="Pega aquí la historia clínica, evolución, examen neurológico, resultados de LCR, EMG, diagnósticos, etc.&#10;&#10;El sistema extraerá automáticamente las variables Brighton y clasificará el nivel de certeza..."
          id="clinical-text-input"
        />

        {error && (
          <div className="flex items-start gap-2 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">
            <span className="shrink-0">⚠</span>
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-3 flex-wrap">
          <button
            className="btn-primary flex-1"
            onClick={handleAnalyze}
            disabled={loading || text.trim().length < 20}
            id="analyze-btn"
          >
            {loading ? (
              <>
                <div className="spinner" />
                <span>Extrayendo variables...</span>
              </>
            ) : (
              <>
                <span>🔍</span>
                <span>Analizar texto clínico</span>
              </>
            )}
          </button>
          {(text || result) && (
            <button
              className="btn-secondary"
              onClick={handleClear}
              disabled={loading}
            >
              ↺ Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Loading state */}
      {loading && (
        <div className="card p-8 flex flex-col items-center gap-4 animate-fade-in">
          <div
            className="w-12 h-12 rounded-full border-2 border-t-transparent animate-spin"
            style={{ borderColor: "var(--brand-primary)", borderTopColor: "transparent" }}
          />
          <div className="text-center">
            <p className="font-medium text-slate-300">Procesando texto clínico</p>
            <p className="text-sm text-slate-500 mt-1">
              Capa 2: Extracción LLM → Capa 3: Normalización → Capa 5: Motor Brighton
            </p>
          </div>
        </div>
      )}

      {/* Resultado */}
      {result && !loading && (
        <div ref={resultRef} className="space-y-4 animate-slide-up">
          {/* Completitud */}
          <div className="card p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="section-label">Completitud de extracción</p>
              <span className={`text-lg font-bold ${completenessColor}`}>
                {result.completeness.completeness_score}%
              </span>
            </div>
            <div className="progress-bar mb-3">
              <div
                className="progress-fill"
                style={{
                  width: `${result.completeness.completeness_score}%`,
                  background:
                    result.completeness.completeness_score >= 80
                      ? "var(--level-1)"
                      : result.completeness.completeness_score >= 50
                      ? "var(--level-3)"
                      : "var(--level-5)",
                }}
              />
            </div>

            {/* Variables extraídas */}
            <div className="grid grid-cols-2 gap-2 mb-3">
              {result.extraction.variables.map((v, i) => (
                <div
                  key={i}
                  className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs ${
                    v.value === "yes"
                      ? "bg-emerald-500/10 border border-emerald-500/20"
                      : v.value === "no"
                      ? "bg-red-500/10 border border-red-500/20"
                      : "bg-slate-800/50 border border-slate-700/50"
                  }`}
                >
                  <span
                    className={
                      v.value === "yes"
                        ? "text-emerald-300"
                        : v.value === "no"
                        ? "text-red-300"
                        : "text-slate-500"
                    }
                  >
                    {VARIABLE_LABELS[v.variable as keyof typeof VARIABLE_LABELS] ||
                      v.variable}
                  </span>
                  <span
                    className={`font-bold shrink-0 ${
                      v.value === "yes"
                        ? "text-emerald-400"
                        : v.value === "no"
                        ? "text-red-400"
                        : "text-slate-600"
                    }`}
                  >
                    {v.value === "yes" ? "Sí" : v.value === "no" ? "No" : "?"}
                  </span>
                </div>
              ))}
            </div>

            {/* Alertas de completitud */}
            {result.completeness.critical_missing.length > 0 && (
              <div className="clinical-warning">
                <span className="shrink-0">⚠</span>
                <div>
                  <strong>Información crítica faltante:</strong>{" "}
                  {result.completeness.critical_missing.join(", ")}
                </div>
              </div>
            )}

            {result.completeness.inconsistencies.length > 0 && (
              <div className="mt-2 text-xs text-amber-400 flex items-start gap-2 bg-amber-500/10 border border-amber-500/20 rounded p-2">
                <span className="shrink-0">⚠</span>
                <div>
                  <strong>Inconsistencias detectadas:</strong>{" "}
                  {result.completeness.inconsistencies.join("; ")}
                </div>
              </div>
            )}
          </div>

          {/* Modelo usado */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800/50 border border-slate-700/50">
            <span className="text-xs text-slate-500">Modelo LLM extractor:</span>
            <code className="text-xs font-mono text-slate-400">
              {result.extraction.model_used}
            </code>
            <span className="ml-auto text-xs text-slate-600">
              {new Date(result.extraction.extraction_timestamp).toLocaleTimeString("es-CO")}
            </span>
          </div>

          {/* Resultado Brighton completo */}
          <div>
            <div className="section-label mb-3">━ Clasificación Brighton</div>
            <BrightonResultPanel
              result={result.brighton}
              evidences={result.extraction.variables}
              showExport={true}
              exportFilename={`gbs-chatbot-nivel${result.brighton.level}.json`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
