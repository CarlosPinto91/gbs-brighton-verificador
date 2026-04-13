"use client";

import { BrightonResult } from "@/lib/types";
import { downloadJSON, formatTimestamp } from "@/lib/utils";
import { ExtractedVariable } from "@/lib/types";

interface BrightonResultPanelProps {
  result: BrightonResult;
  evidences?: ExtractedVariable[];
  showExport?: boolean;
  exportFilename?: string;
}

const LEVEL_CONFIG = {
  1: {
    color: "var(--level-1)",
    bg: "rgba(16, 185, 129, 0.08)",
    border: "rgba(16, 185, 129, 0.3)",
    badge: "bg-emerald-500",
    text: "text-emerald-400",
    icon: "✓",
    pulse: "rgba(16, 185, 129, 0.2)",
  },
  2: {
    color: "var(--level-2)",
    bg: "rgba(59, 130, 246, 0.08)",
    border: "rgba(59, 130, 246, 0.3)",
    badge: "bg-blue-500",
    text: "text-blue-400",
    icon: "◎",
    pulse: "rgba(59, 130, 246, 0.2)",
  },
  3: {
    color: "var(--level-3)",
    bg: "rgba(245, 158, 11, 0.08)",
    border: "rgba(245, 158, 11, 0.3)",
    badge: "bg-amber-500",
    text: "text-amber-400",
    icon: "△",
    pulse: "rgba(245, 158, 11, 0.2)",
  },
  4: {
    color: "var(--level-4)",
    bg: "rgba(139, 92, 246, 0.08)",
    border: "rgba(139, 92, 246, 0.3)",
    badge: "bg-purple-500",
    text: "text-purple-400",
    icon: "?",
    pulse: "rgba(139, 92, 246, 0.2)",
  },
  5: {
    color: "var(--level-5)",
    bg: "rgba(239, 68, 68, 0.08)",
    border: "rgba(239, 68, 68, 0.3)",
    badge: "bg-red-500",
    text: "text-red-400",
    icon: "✗",
    pulse: "rgba(239, 68, 68, 0.2)",
  },
};

export default function BrightonResultPanel({
  result,
  evidences,
  showExport = true,
  exportFilename = "brighton-result.json",
}: BrightonResultPanelProps) {
  const cfg = LEVEL_CONFIG[result.level];

  const handleExport = () => {
    downloadJSON(
      {
        brighton_classification: result,
        evidences: evidences || [],
        exported_at: new Date().toISOString(),
        system: "GBS Brighton Verificador v1.0",
      },
      exportFilename
    );
  };

  return (
    <div className="animate-slide-up space-y-4">
      {/* Nivel Brighton — hero card */}
      <div
        className="rounded-2xl p-6 border-2"
        style={{
          background: cfg.bg,
          borderColor: cfg.border,
          boxShadow: `0 0 40px ${cfg.pulse}`,
        }}
      >
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <span
                className="text-4xl font-bold"
                style={{ color: cfg.color }}
              >
                Nivel {result.level}
              </span>
              <span
                className="text-2xl font-bold opacity-60"
                style={{ color: cfg.color }}
              >
                {cfg.icon}
              </span>
            </div>
            <h3
              className="text-lg font-semibold"
              style={{ color: cfg.color }}
            >
              {result.label.replace(`Nivel ${result.level} — `, "")}
            </h3>
          </div>
          {showExport && (
            <button
              onClick={handleExport}
              className="btn-secondary text-xs px-3 py-2 shrink-0"
            >
              <span>↓</span> Exportar JSON
            </button>
          )}
        </div>

        <p className="mt-3 text-sm text-slate-300 leading-relaxed">
          {result.description}
        </p>

        {result.clinical_support && (
          <div className="mt-3 text-xs text-slate-400 border-t border-white/10 pt-3">
            <span className="font-semibold">Soporte clínico: </span>
            {result.clinical_support}
          </div>
        )}

        <div className="mt-2 text-xs text-slate-500">
          Clasificado: {formatTimestamp(result.timestamp)}
        </div>
      </div>

      {/* Criterios cumplidos */}
      {result.criteria_met.length > 0 && (
        <div className="card p-4">
          <p className="section-label mb-2">Criterios cumplidos</p>
          <div className="flex flex-wrap gap-2">
            {result.criteria_met.map((c, i) => (
              <span key={i} className="chip-met">
                <span>✓</span> {c}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Criterios faltantes */}
      {result.criteria_missing.length > 0 && (
        <div className="card p-4">
          <p className="section-label mb-2">Criterios faltantes / incumplidos</p>
          <div className="flex flex-wrap gap-2">
            {result.criteria_missing.map((c, i) => (
              <span key={i} className="chip-missing">
                <span>○</span> {c}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Razones de exclusión (solo nivel 5) */}
      {result.exclusion_reasons.length > 0 && (
        <div className="card p-4 border border-red-500/20">
          <p className="section-label mb-2" style={{ color: "#f87171" }}>
            Razones de exclusión
          </p>
          <ul className="space-y-1">
            {result.exclusion_reasons.map((r, i) => (
              <li key={i} className="text-sm text-red-300 flex items-start gap-2">
                <span className="mt-0.5 shrink-0">×</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Evidencia textual (solo modo chatbot) */}
      {evidences && evidences.length > 0 && (
        <div className="card p-4">
          <p className="section-label mb-3">Evidencia textual (LLM extractor)</p>
          <div className="space-y-3">
            {evidences
              .filter((e) => e.value !== "unknown" && e.evidence)
              .map((e, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300">
                      {e.variable.replace(/_/g, " ")}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-bold ${
                          e.value === "yes"
                            ? "text-emerald-400"
                            : e.value === "no"
                            ? "text-red-400"
                            : "text-slate-400"
                        }`}
                      >
                        {e.value.toUpperCase()}
                      </span>
                      <span className="text-xs text-slate-500">
                        {Math.round(e.confidence * 100)}%
                      </span>
                    </div>
                  </div>
                  {e.evidence && (
                    <div className="evidence-quote">&ldquo;{e.evidence}&rdquo;</div>
                  )}
                  {e.contradiction_note && (
                    <div className="text-xs text-amber-400 flex items-center gap-1">
                      <span>⚠</span> {e.contradiction_note}
                    </div>
                  )}
                </div>
              ))}
          </div>
          <div className="mt-3 pt-3 border-t border-white/5 text-xs text-slate-500">
            ⚡ Extracción solo para lectura de texto. Clasificación Brighton 100% determinística.
          </div>
        </div>
      )}
    </div>
  );
}
