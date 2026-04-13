"use client";

import { useState, useCallback } from "react";
import { GBSBrightonForm, Ternary, VARIABLE_LABELS } from "@/lib/types";
import { classifyBrighton, getEmptyForm } from "@/lib/brighton";
import { BrightonResult } from "@/lib/types";
import BrightonResultPanel from "./BrightonResultPanel";
import { downloadJSON } from "@/lib/utils";

// Agrupación visual de variables
const FIELD_GROUPS = [
  {
    label: "Criterios Clínicos",
    icon: "🧠",
    fields: [
      "limb_weakness_present",
      "weakness_bilateral",
      "weakness_flaccid",
      "reflexes_decreased_absent_in_weak_limbs",
      "monophasic_course",
      "nadir_12h_to_28d",
    ] as (keyof GBSBrightonForm)[],
  },
  {
    label: "Diagnóstico Alternativo",
    icon: "⚖️",
    fields: ["alternative_diagnosis_present"] as (keyof GBSBrightonForm)[],
    warning:
      "Si hay diagnóstico alternativo confirmado, el caso es excluido (Nivel 5).",
  },
  {
    label: "Líquido Cefalorraquídeo (LCR)",
    icon: "🧪",
    fields: [
      "csf_done",
      "csf_protein_elevated",
      "csf_wbc_lt_50",
    ] as (keyof GBSBrightonForm)[],
  },
  {
    label: "Neuroconducción / EMG",
    icon: "⚡",
    fields: [
      "ncs_emg_done",
      "ncs_emg_compatible_gbs",
    ] as (keyof GBSBrightonForm)[],
  },
];

interface TernaryToggleProps {
  value: Ternary;
  onChange: (v: Ternary) => void;
}

function TernaryToggle({ value, onChange }: TernaryToggleProps) {
  return (
    <div className="flex" role="group">
      {(["yes", "no", "unknown"] as Ternary[]).map((opt) => (
        <button
          key={opt}
          type="button"
          className={`ternary-btn ${
            value === opt ? `active-${opt}` : ""
          }`}
          onClick={() => onChange(opt)}
        >
          {opt === "yes" ? "Sí" : opt === "no" ? "No" : "Desconocido"}
        </button>
      ))}
    </div>
  );
}

export default function BrightonForm() {
  const [form, setForm] = useState<GBSBrightonForm>(getEmptyForm());
  const [result, setResult] = useState<BrightonResult | null>(null);
  const [hasChanges, setHasChanges] = useState(false);

  const setField = useCallback((key: keyof GBSBrightonForm, value: Ternary) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setHasChanges(true);
    // Recalcular automáticamente
    setResult(null);
  }, []);

  const handleClassify = () => {
    const r = classifyBrighton(form);
    setResult(r);
    setHasChanges(false);
    // Scroll suave al resultado
    setTimeout(() => {
      document.getElementById("form-result")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
  };

  const handleReset = () => {
    setForm(getEmptyForm());
    setResult(null);
    setHasChanges(false);
  };

  const filledCount = Object.values(form).filter((v) => v !== "unknown").length;
  const totalCount = Object.keys(form).length;
  const progressPct = Math.round((filledCount / totalCount) * 100);

  return (
    <div className="space-y-6">
      {/* Completitud del formulario */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Completitud del formulario
          </span>
          <span className="text-sm font-bold text-slate-300">
            {filledCount}/{totalCount} variables
          </span>
        </div>
        <div className="progress-bar">
          <div
            className="progress-fill"
            style={{
              width: `${progressPct}%`,
              background:
                progressPct === 100
                  ? "var(--level-1)"
                  : progressPct >= 60
                  ? "var(--level-2)"
                  : progressPct >= 30
                  ? "var(--level-3)"
                  : "var(--text-muted)",
            }}
          />
        </div>
        <div className="mt-1 text-xs text-slate-500">{progressPct}% completado</div>
      </div>

      {/* Grupos de campos */}
      {FIELD_GROUPS.map((group) => (
        <div key={group.label} className="card p-5">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-lg">{group.icon}</span>
            <h3 className="font-semibold text-slate-100">{group.label}</h3>
          </div>

          {group.warning && (
            <div className="clinical-warning mb-4">
              <span className="shrink-0">⚠</span>
              <span>{group.warning}</span>
            </div>
          )}

          <div className="space-y-4">
            {group.fields.map((field) => (
              <div key={field}>
                <div className="flex items-start justify-between gap-3 mb-1.5">
                  <label className="text-sm text-slate-300 leading-snug flex-1">
                    {VARIABLE_LABELS[field]}
                  </label>
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                      form[field] === "yes"
                        ? "bg-emerald-500/20 text-emerald-400"
                        : form[field] === "no"
                        ? "bg-red-500/20 text-red-400"
                        : "bg-slate-700/50 text-slate-500"
                    }`}
                  >
                    {form[field] === "yes"
                      ? "Sí"
                      : form[field] === "no"
                      ? "No"
                      : "?"}
                  </span>
                </div>
                <TernaryToggle
                  value={form[field]}
                  onChange={(v) => setField(field, v)}
                />
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Acciones */}
      <div className="flex gap-3 flex-wrap">
        <button
          className="btn-primary flex-1"
          onClick={handleClassify}
          id="classify-btn"
        >
          <span>🔬</span>
          Clasificar Brighton
        </button>
        <button className="btn-secondary" onClick={handleReset}>
          <span>↺</span>
          Reiniciar
        </button>
        {result && (
          <button
            className="btn-secondary"
            onClick={() =>
              downloadJSON(
                { form, brighton: result, system: "GBS Brighton Verificador" },
                `brighton-form-nivel${result.level}.json`
              )
            }
          >
            <span>↓</span>
            JSON
          </button>
        )}
      </div>

      {/* Advertencia de cambios sin clasificar */}
      {hasChanges && result && (
        <div className="clinical-warning">
          <span className="shrink-0">⚠</span>
          <span>
            Has modificado el formulario. Vuelve a clasificar para actualizar el resultado.
          </span>
        </div>
      )}

      {/* Resultado Brighton */}
      {result && (
        <div id="form-result">
          <div className="section-label mb-3">━ Resultado Brighton</div>
          <BrightonResultPanel
            result={result}
            showExport={false}
            exportFilename={`brighton-nivel${result.level}.json`}
          />
        </div>
      )}
    </div>
  );
}
