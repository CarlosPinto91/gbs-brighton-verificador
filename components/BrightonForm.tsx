"use client";

import { useState, useCallback } from "react";
import { GBSBrightonForm, Ternary, VARIABLE_LABELS } from "@/lib/types";
import { classifyBrighton } from "@/lib/brighton";
import { BrightonResult } from "@/lib/types";
import BrightonResultPanel from "./BrightonResultPanel";

// ── Tooltips clínicos por criterio ────────────────────────────────────────────
const FIELD_TOOLTIPS: Partial<Record<keyof GBSBrightonForm, string>> = {
  limb_weakness_present:
    "Debilidad muscular en uno o más miembros (superiores o inferiores). Debe ser de origen neurológico periférico, no central. Marque 'Sí' si el paciente presenta pérdida de fuerza en brazos o piernas.",
  weakness_bilateral:
    "La debilidad debe afectar ambos lados del cuerpo, aunque puede ser asimétrica. Si solo hay debilidad unilateral (ej. hemiparesia), no cumple este criterio.",
  weakness_flaccid:
    "La debilidad es flácida cuando el tono muscular está disminuido ('blando'), a diferencia de la espasticidad. En SGB la debilidad es característica flácida, no espástica.",
  reflexes_decreased_absent_in_weak_limbs:
    "Los reflejos osteotendinosos (ROT) deben estar disminuidos o ausentes en los miembros con debilidad. La arreflexia o hiporreflexia es un hallazgo cardinal del SGB.",
  monophasic_course:
    "El curso monofásico implica un único episodio de empeoramiento seguido de meseta y recuperación, sin fluctuaciones ni recaídas. Si hay fluctuaciones o recaídas, puede corresponder a CIDP.",
  nadir_12h_to_28d:
    "El nadir es el punto de mayor debilidad. En SGB, este punto debe alcanzarse entre 12 horas y 28 días desde el inicio de los síntomas. Si ocurre antes o después, cuestiona el diagnóstico.",
  alternative_diagnosis_present:
    "¿Existe un diagnóstico alternativo confirmado que explique mejor el cuadro clínico? Por ejemplo: mielitis transversa, botulismo, miopatía inflamatoria, enfermedad de Lyme, etc. Si es 'Sí', el caso se excluye (Nivel 5).",
  csf_done:
    "¿Se realizó punción lumbar con análisis de líquido cefalorraquídeo (LCR)? Si no se realizó, los resultados del LCR no pueden evaluarse.",
  csf_protein_elevated:
    "Proteínas en LCR >45 mg/dL (o por encima del límite superior normal del laboratorio). La disociación albuminocitológica (proteínas elevadas con células normales) es el hallazgo clásico del SGB en LCR.",
  csf_wbc_lt_50:
    "Leucocitos en LCR <50 células/mm³. En SGB la celularidad suele ser normal (<10). Si hay pleocitosis marcada (≥50), considere diagnósticos alternativos como encefalomielitis o infección.",
  ncs_emg_done:
    "¿Se realizaron estudios de neuroconducción (NCS) y/o electromiografía (EMG)? Si no se realizaron, este criterio no puede evaluarse.",
  ncs_emg_compatible_gbs:
    "Los hallazgos electrofisiológicos son compatibles con SGB si muestran patrón de polineuropatía desmielinizante aguda (AIDP), neuropatía axonal motora aguda (AMAN), o axonal sensitivo-motora (AMSAN).",
};

// ── Agrupación visual de variables ────────────────────────────────────────────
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
    warning: "Si hay diagnóstico alternativo confirmado, el caso es excluido (Nivel 5).",
  },
  {
    label: "Líquido Cefalorraquídeo (LCR)",
    icon: "🧪",
    fields: ["csf_done", "csf_protein_elevated", "csf_wbc_lt_50"] as (keyof GBSBrightonForm)[],
  },
  {
    label: "Neuroconducción / EMG",
    icon: "⚡",
    fields: ["ncs_emg_done", "ncs_emg_compatible_gbs"] as (keyof GBSBrightonForm)[],
  },
];

// ── Campos dependientes (se deshabilitan si el padre = "no") ──────────────────
const CONDITIONAL_FIELDS: Partial<Record<keyof GBSBrightonForm, keyof GBSBrightonForm>> = {
  csf_protein_elevated: "csf_done",
  csf_wbc_lt_50: "csf_done",
  ncs_emg_compatible_gbs: "ncs_emg_done",
};

// ── Tooltip component ─────────────────────────────────────────────────────────
function FieldTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex items-center ml-1">
      <button
        type="button"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((o) => !o)}
        className="w-4 h-4 rounded-full text-xs font-bold flex items-center justify-center shrink-0 transition-colors"
        style={{
          background: "color-mix(in oklab, var(--brand-primary) 10%, var(--surface-card))",
          border: "1px solid color-mix(in oklab, var(--brand-primary) 30%, transparent)",
          color: "var(--brand-primary)",
          cursor: "help",
          lineHeight: 1,
        }}
        aria-label="Información sobre este criterio"
      >
        ?
      </button>
      {open && (
        <span
          className="absolute left-6 top-0 z-50 text-xs leading-relaxed rounded-xl shadow-lg"
          style={{
            background: "#1e293b",
            color: "#e2e8f0",
            border: "1px solid rgba(255,255,255,0.1)",
            padding: "0.6rem 0.85rem",
            width: "260px",
            boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

// ── TernaryToggle ─────────────────────────────────────────────────────────────
interface TernaryToggleProps {
  value: Ternary | null;
  onChange: (v: Ternary) => void;
  disabled?: boolean;
  invalid?: boolean;
}

function TernaryToggle({ value, onChange, disabled = false, invalid = false }: TernaryToggleProps) {
  return (
    <div
      className="flex"
      role="group"
      style={{
        opacity: disabled ? 0.38 : 1,
        pointerEvents: disabled ? "none" : "auto",
        borderRadius: 8,
        boxShadow: invalid ? "0 0 0 2px var(--level-5)" : "none",
      }}
    >
      {(["yes", "no", "unknown"] as Ternary[]).map((opt) => (
        <button
          key={opt}
          type="button"
          className={`ternary-btn ${value === opt ? `active-${opt}` : ""}`}
          onClick={() => onChange(opt)}
          disabled={disabled}
          aria-disabled={disabled}
        >
          {opt === "yes" ? "Sí" : opt === "no" ? "No" : "Desconocido"}
        </button>
      ))}
    </div>
  );
}

// ── Form principal ────────────────────────────────────────────────────────────
// Borrador: cada campo puede estar SIN seleccionar (null) para evitar el sesgo
// de un valor por defecto. La conversión a Ternary solo ocurre al clasificar.
type DraftForm = Record<keyof GBSBrightonForm, Ternary | null>;

function getEmptyDraft(): DraftForm {
  return {
    limb_weakness_present: null,
    weakness_bilateral: null,
    weakness_flaccid: null,
    reflexes_decreased_absent_in_weak_limbs: null,
    monophasic_course: null,
    nadir_12h_to_28d: null,
    alternative_diagnosis_present: null,
    csf_done: null,
    csf_protein_elevated: null,
    csf_wbc_lt_50: null,
    ncs_emg_done: null,
    ncs_emg_compatible_gbs: null,
  };
}

const ALL_FIELDS = Object.keys(getEmptyDraft()) as (keyof GBSBrightonForm)[];

export default function BrightonForm() {
  const [form, setForm] = useState<DraftForm>(getEmptyDraft());
  const [result, setResult] = useState<BrightonResult | null>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [missingFields, setMissingFields] = useState<(keyof GBSBrightonForm)[]>([]);

  // Campos que NO aplican según el campo padre (= "no") → no se exigen.
  const isFieldDisabled = useCallback((field: keyof GBSBrightonForm, draft: DraftForm) => {
    const parentField = CONDITIONAL_FIELDS[field];
    return parentField !== undefined && draft[parentField] === "no";
  }, []);

  const setField = useCallback((key: keyof GBSBrightonForm, value: Ternary) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };

      // Lógica condicional: si LCR = "no", los hijos quedan N/A (null)
      if (key === "csf_done" && value === "no") {
        next.csf_protein_elevated = null;
        next.csf_wbc_lt_50 = null;
      }
      // Si NCS = "no", el hijo queda N/A (null)
      if (key === "ncs_emg_done" && value === "no") {
        next.ncs_emg_compatible_gbs = null;
      }

      return next;
    });
    setHasChanges(true);
    setResult(null);
    // Al responder un campo, sale de la lista de faltantes
    setMissingFields((prev) => prev.filter((f) => f !== key));
  }, []);

  const handleClassify = () => {
    // Validación: todo campo aplicable debe estar respondido (no null)
    const missing = ALL_FIELDS.filter((f) => !isFieldDisabled(f, form) && form[f] === null);
    if (missing.length > 0) {
      setMissingFields(missing);
      setResult(null);
      // Llevar al usuario al primer campo sin responder
      setTimeout(() => {
        document
          .getElementById(`field-${missing[0]}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 50);
      return;
    }

    // Todo respondido → convertir borrador a Ternary (los N/A van a "unknown")
    setMissingFields([]);
    const finalForm = ALL_FIELDS.reduce((acc, f) => {
      acc[f] = (form[f] ?? "unknown") as Ternary;
      return acc;
    }, {} as GBSBrightonForm);

    const r = classifyBrighton(finalForm);
    setResult(r);
    setHasChanges(false);
    setTimeout(() => {
      document.getElementById("form-result")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
  };

  const handleReset = () => {
    setForm(getEmptyDraft());
    setResult(null);
    setHasChanges(false);
    setMissingFields([]);
  };

  // Completitud: cuenta campos aplicables que ya fueron respondidos.
  const applicableFields = ALL_FIELDS.filter((f) => !isFieldDisabled(f, form));
  const answeredCount = applicableFields.filter((f) => form[f] !== null).length;
  const totalCount = applicableFields.length;
  const progressPct = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;
  const filledCount = answeredCount;

  return (
    <div className="space-y-6">
      {/* Completitud */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-2">
          <span
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            Completitud del formulario
          </span>
          <span className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
            {filledCount}/{totalCount} respondidas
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
        <div className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
          {progressPct}% completado
        </div>
      </div>

      {/* Grupos de campos */}
      {FIELD_GROUPS.map((group) => (
        <div key={group.label} className="card p-5">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-lg">{group.icon}</span>
            <h3 className="font-semibold" style={{ color: "var(--text-primary)" }}>
              {group.label}
            </h3>
          </div>

          {group.warning && (
            <div className="clinical-warning mb-4">
              <span className="shrink-0">⚠</span>
              <span>{group.warning}</span>
            </div>
          )}

          <div className="space-y-5">
            {group.fields.map((field) => {
              // Determinar si este campo está deshabilitado (padre = "no")
              const isDisabled = isFieldDisabled(field, form);
              const isMissing = missingFields.includes(field);

              return (
                <div key={field} id={`field-${field}`} style={{ scrollMarginTop: "6rem" }}>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <label
                      className="text-sm leading-snug flex-1 flex items-start gap-1"
                      style={{ color: isDisabled ? "var(--text-muted)" : "var(--text-secondary)" }}
                    >
                      <span>{VARIABLE_LABELS[field]}</span>
                      {FIELD_TOOLTIPS[field] && <FieldTooltip text={FIELD_TOOLTIPS[field]!} />}
                    </label>
                    {isDisabled ? (
                      <span
                        className="text-xs font-medium px-2 py-0.5 rounded-full shrink-0"
                        style={{ background: "rgba(148,163,184,0.1)", color: "var(--text-muted)" }}
                      >
                        N/A
                      </span>
                    ) : isMissing ? (
                      <span
                        className="text-xs font-semibold px-2 py-0.5 rounded-full shrink-0"
                        style={{
                          background: "color-mix(in oklab, var(--level-5) 12%, white)",
                          color: "var(--level-5)",
                          border: "1px solid color-mix(in oklab, var(--level-5) 30%, transparent)",
                        }}
                      >
                        Sin responder
                      </span>
                    ) : null}
                  </div>

                  {isDisabled ? (
                    <div
                      className="text-xs rounded-lg px-3 py-2"
                      style={{
                        background: "rgba(148,163,184,0.06)",
                        border: "1px solid rgba(148,163,184,0.15)",
                        color: "var(--text-muted)",
                      }}
                    >
                      No aplica — estudio no realizado
                    </div>
                  ) : (
                    <TernaryToggle
                      value={form[field]}
                      onChange={(v) => setField(field, v)}
                      disabled={isDisabled}
                      invalid={isMissing}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* Acciones */}
      <div className="flex gap-3 flex-wrap">
        <button className="btn-primary flex-1" onClick={handleClassify} id="classify-btn">
          <span>🔬</span>
          Clasificar Brighton
        </button>
        <button className="btn-secondary" onClick={handleReset}>
          <span>↺</span>
          Reiniciar
        </button>
      </div>

      {/* Alerta de campos sin responder */}
      {missingFields.length > 0 && (
        <div className="clinical-warning" style={{ ["--level-3" as string]: "var(--level-5)" }}>
          <span className="shrink-0">⚠</span>
          <div>
            <strong>
              Faltan {missingFields.length}{" "}
              {missingFields.length === 1 ? "variable por responder" : "variables por responder"}.
            </strong>{" "}
            Selecciona Sí, No o Desconocido en{" "}
            {missingFields.length === 1 ? "el campo resaltado" : "los campos resaltados"} antes de clasificar:
            <ul className="mt-1.5 space-y-0.5">
              {missingFields.map((f) => (
                <li key={f} className="flex items-start gap-1.5">
                  <span style={{ color: "var(--level-5)" }}>•</span>
                  <span>{VARIABLE_LABELS[f]}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Advertencia de cambios */}
      {hasChanges && result && (
        <div className="clinical-warning">
          <span className="shrink-0">⚠</span>
          <span>Has modificado el formulario. Vuelve a clasificar para actualizar el resultado.</span>
        </div>
      )}

      {/* Resultado */}
      {result && (
        <div id="form-result">
          <div className="section-label mb-3">━ Resultado Brighton</div>
          <BrightonResultPanel result={result} showExport={false} />
        </div>
      )}
    </div>
  );
}
