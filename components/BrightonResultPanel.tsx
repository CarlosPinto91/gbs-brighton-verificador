"use client";

import { BrightonResult } from "@/lib/types";
import { ExtractedVariable } from "@/lib/types";

interface BrightonResultPanelProps {
  result: BrightonResult;
  evidences?: ExtractedVariable[];
  showExport?: boolean;
  exportFilename?: string;
}

const LEVEL_CONFIG = {
  1: {
    color: "#059669",
    bg: "rgba(5,150,105,0.07)",
    border: "rgba(5,150,105,0.25)",
    icon: "✓",
    pulse: "rgba(5,150,105,0.12)",
    descColor: "#064e3b",
  },
  2: {
    color: "#1d6fce",
    bg: "rgba(29,111,206,0.07)",
    border: "rgba(29,111,206,0.25)",
    icon: "◎",
    pulse: "rgba(29,111,206,0.12)",
    descColor: "#1e3a5f",
  },
  3: {
    color: "#d97706",
    bg: "rgba(217,119,6,0.07)",
    border: "rgba(217,119,6,0.25)",
    icon: "△",
    pulse: "rgba(217,119,6,0.12)",
    descColor: "#78350f",
  },
  4: {
    color: "#7c3aed",
    bg: "rgba(124,58,237,0.07)",
    border: "rgba(124,58,237,0.25)",
    icon: "?",
    pulse: "rgba(124,58,237,0.12)",
    descColor: "#4c1d95",
  },
  5: {
    color: "#dc2626",
    bg: "rgba(220,38,38,0.07)",
    border: "rgba(220,38,38,0.25)",
    icon: "✗",
    pulse: "rgba(220,38,38,0.12)",
    descColor: "#7f1d1d",
  },
};

export default function BrightonResultPanel({
  result,
  showExport = true,
}: BrightonResultPanelProps) {
  void showExport;

  // ── Estado bloqueado por inconsistencias ────────────────────────────────────
  if (result.blocked && result.blocking_inconsistencies?.length) {
    return (
      <div className="animate-slide-up space-y-3">
        {/* Cabecera de error */}
        <div
          className="rounded-2xl p-5 border-2"
          style={{
            background: "rgba(220,38,38,0.05)",
            borderColor: "rgba(220,38,38,0.3)",
            boxShadow: "0 4px 20px rgba(220,38,38,0.08)",
          }}
        >
          <div className="flex items-start gap-3">
            <span className="text-2xl shrink-0">⛔</span>
            <div className="flex-1">
              <h3 className="font-bold text-base mb-1" style={{ color: "#dc2626" }}>
                Error de consistencia de datos
              </h3>
              <p className="text-sm leading-relaxed" style={{ color: "#7f1d1d" }}>
                No es posible clasificar el caso hasta corregir las inconsistencias
                detectadas en los datos registrados.
              </p>
            </div>
          </div>

          {/* Lista de conflictos */}
          <div className="mt-4 space-y-2">
            {result.blocking_inconsistencies.map((v, i) => (
              <div
                key={i}
                className="flex items-start gap-2 text-sm rounded-xl px-4 py-3"
                style={{
                  background: "rgba(220,38,38,0.06)",
                  border: "1px solid rgba(220,38,38,0.18)",
                  color: "#991b1b",
                }}
              >
                <span className="shrink-0 mt-0.5">⚠</span>
                <span>{v}</span>
              </div>
            ))}
          </div>

          {/* Instrucción accionable */}
          <p
            className="mt-4 text-xs leading-relaxed rounded-lg px-3 py-2"
            style={{
              background: "rgba(220,38,38,0.04)",
              border: "1px solid rgba(220,38,38,0.12)",
              color: "#9f1239",
            }}
          >
            💡 <strong>Cómo corregir:</strong> revise los campos en conflicto e indique un valor
            coherente. Por ejemplo, si el estudio no se realizó, los subcampos deben quedar
            en «Desconocido».
          </p>
        </div>
      </div>
    );
  }

  const cfg = LEVEL_CONFIG[result.level];

  // Distingue los dos sub-casos de Nivel 5:
  //  5a) diagnóstico alternativo confirmado → el desglose de criterios SGB es irrelevante.
  //  5b) criterio clínico esencial incompatible → SÍ conviene mostrar el desglose completo
  //      (incluye estado de LCR y NCS/EMG) para transparencia clínica.
  const isAlternativeDx = result.form?.alternative_diagnosis_present === "yes";
  const hideCriteriaBreakdown = result.level === 5 && isAlternativeDx;

  return (
    <div className="animate-slide-up space-y-4">
      {/* ── Nivel Brighton — hero card ── */}
      <div
        className="rounded-2xl p-6 border-2"
        style={{
          background: cfg.bg,
          borderColor: cfg.border,
          boxShadow: `0 4px 24px ${cfg.pulse}`,
        }}
      >
        <div className="flex items-start gap-4 flex-wrap">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-1">
              <span className="text-4xl font-bold" style={{ color: cfg.color }}>
                Nivel {result.level}
              </span>
              <span className="text-2xl font-bold opacity-50" style={{ color: cfg.color }}>
                {cfg.icon}
              </span>
            </div>
            <h3 className="text-lg font-semibold" style={{ color: cfg.color }}>
              {result.label.replace(`Nivel ${result.level} — `, "")}
            </h3>
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed" style={{ color: cfg.descColor, opacity: 0.85 }}>
          {result.description}
        </p>

        {result.clinical_support && (
          <div
            className="mt-3 text-xs border-t pt-3"
            style={{ borderColor: `${cfg.color}20`, color: cfg.descColor, opacity: 0.7 }}
          >
            <span className="font-semibold">Soporte clínico: </span>
            {result.clinical_support}
          </div>
        )}
      </div>

      {/* ── Criterios cumplidos — ocultos solo en Nivel 5a (dx alternativo) ── */}
      {!hideCriteriaBreakdown && result.criteria_met.length > 0 && (
        <div className="card p-4">
          <p className="section-label mb-3">Criterios cumplidos</p>
          <div className="flex flex-wrap gap-2">
            {result.criteria_met.map((c, i) => (
              <span key={i} className="chip-met">
                <span>✓</span> {c}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Criterios faltantes / incumplidos — ocultos solo en Nivel 5a ── */}
      {!hideCriteriaBreakdown && result.criteria_missing.length > 0 && (
        <div className="card p-4">
          <p className="section-label mb-3">Criterios faltantes / incumplidos</p>
          <div className="flex flex-wrap gap-2">
            {result.criteria_missing.map((c, i) => (
              <span key={i} className="chip-missing">
                <span>○</span> {c}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Razones de exclusión (nivel 5) ── */}
      {result.exclusion_reasons.length > 0 && (
        <div
          className="card p-4"
          style={{ borderColor: "rgba(220,38,38,0.2)" }}
        >
          <p className="section-label mb-3" style={{ color: "#dc2626" }}>
            Razones de exclusión
          </p>
          <ul className="space-y-1">
            {result.exclusion_reasons.map((r, i) => (
              <li key={i} className="text-sm flex items-start gap-2" style={{ color: "#991b1b" }}>
                <span className="mt-0.5 shrink-0">×</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
