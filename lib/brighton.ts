/**
 * lib/brighton.ts — Motor Brighton determinístico v2.5
 *
 * REGLA CRÍTICA: Este módulo NO usa LLM. Toda lógica es determinística y auditable.
 *
 * Referencia: Brighton Collaboration Case Definition for GBS (2011, actualizado)
 * https://brightoncollaboration.org/guillain-barre-and-miller-fisher-syndromes-2/
 *
 * ── Definición de niveles ────────────────────────────────────────────────────
 *
 * Nivel 1 (máxima certeza):
 *   Criterios C1-C6 completos + D1 ausente
 *   + LCR completo (proteína elevada Y leucocitos <50/mm³)
 *   + NCS/EMG compatible
 *
 * Nivel 2 (certeza alta):
 *   Criterios C1-C6 completos + D1 ausente
 *   + soporte paraclínico parcial:
 *     NCS/EMG compatible, OR LCR con ≥1 criterio positivo (proteína O leucocitos)
 *     → cubre: protein=yes+wbc=unknown, protein=unknown+wbc=yes, ambos=yes
 *
 * Nivel 3 (certeza moderada):
 *   Criterios C1-C6 completos + D1 ausente
 *   + SIN soporte paraclínico confirmado (ni EMG ni ningún criterio LCR positivo)
 *
 * Nivel 5 (no es un caso) — tiene prioridad sobre el Nivel 4:
 *   El caso NO cumple la definición Brighton porque hay evidencia confirmada
 *   en contra. Dos sub-casos:
 *     5a) Diagnóstico alternativo confirmado (D1 = "yes").
 *     5b) ≥1 criterio clínico esencial confirmado como ausente (C1-C6 = "no").
 *   Un criterio confirmado ausente descarta el caso aunque otros estén en
 *   "unknown": para ser SGB se requieren TODOS los criterios presentes.
 *
 * Nivel 4 (información insuficiente):
 *   NINGÚN criterio confirmado ausente, pero ≥1 criterio esencial en "unknown"
 *   → no se puede afirmar ni descartar el caso.
 *
 * ── Cambio v2.5 (corrección clínica) ──────────────────────────────────────────
 *   El Nivel 5b (criterio confirmado ausente) ahora tiene PRIORIDAD sobre el
 *   Nivel 4 (info insuficiente). Un hallazgo confirmado incompatible con SGB
 *   (p.ej. debilidad espástica, hiperreflexia) es evidencia positiva en contra
 *   y debe descartar el caso aunque otro criterio esté en "unknown".
 *
 * ── Cambio v2.4 ───────────────────────────────────────────────────────────────
 *   Se introdujo la distinción Nivel 4 (unknown) vs Nivel 5 (no es un caso:
 *   info suficiente que no cumple la definición, incl. criterio clínico ausente).
 */

import {
  GBSBrightonForm,
  BrightonResult,
  Ternary,
  VARIABLE_LABELS,
} from "./types";

// ── Helpers primitivos ────────────────────────────────────────────────────────
function isYes(val: Ternary): boolean     { return val === "yes"; }
function isNo(val: Ternary): boolean      { return val === "no"; }
function isUnknown(val: Ternary): boolean { return val === "unknown"; }

// ── Criterios clínicos (C1-C6 + D1) ──────────────────────────────────────────
function hasClinicalCriteria(form: GBSBrightonForm): {
  met: boolean;
  missing: string[];
} {
  const required: { key: keyof GBSBrightonForm; mustBe: "yes" | "no" }[] = [
    { key: "limb_weakness_present",                  mustBe: "yes" },
    { key: "weakness_bilateral",                      mustBe: "yes" },
    { key: "weakness_flaccid",                        mustBe: "yes" },
    { key: "reflexes_decreased_absent_in_weak_limbs", mustBe: "yes" },
    { key: "monophasic_course",                       mustBe: "yes" },
    { key: "nadir_12h_to_28d",                        mustBe: "yes" },
    { key: "alternative_diagnosis_present",           mustBe: "no"  },
  ];

  const missing: string[] = [];
  for (const { key, mustBe } of required) {
    const val = form[key];
    if (mustBe === "yes" && !isYes(val))
      missing.push(VARIABLE_LABELS[key]);
    if (mustBe === "no" && !isNo(val))
      missing.push(`${VARIABLE_LABELS[key]} (debe estar ausente)`);
  }
  return { met: missing.length === 0, missing };
}

// ── Soporte LCR ───────────────────────────────────────────────────────────────

/**
 * LCR COMPLETO — ambos criterios positivos.
 * Necesario para Nivel 1 (junto con EMG).
 */
function hasCSFFullSupport(form: GBSBrightonForm): boolean {
  return (
    isYes(form.csf_done) &&
    isYes(form.csf_protein_elevated) &&
    isYes(form.csf_wbc_lt_50)
  );
}

/**
 * LCR PARCIAL — al menos un criterio positivo (proteína O leucocitos),
 * sin que ambos sean explícitamente negativos.
 * Suficiente para Nivel 2.
 *
 * Casos cubiertos:
 *   protein=yes + wbc=unknown  → PARCIAL ✓  (ej. proteína elevada, células no analizadas)
 *   protein=unknown + wbc=yes  → PARCIAL ✓  (ej. leucocitos normales, proteína no disponible)
 *   protein=yes + wbc=yes      → COMPLETO ✓ (también es parcial, pero se usa hasCSFFullSupport para Nivel 1)
 *   protein=no + wbc=no        → NO (activamente no compatible)
 *   protein=unknown + wbc=unknown → NO (sin información positiva)
 */
function hasCSFPartialSupport(form: GBSBrightonForm): boolean {
  if (!isYes(form.csf_done)) return false;
  const proteinPos  = isYes(form.csf_protein_elevated);
  const wbcPos      = isYes(form.csf_wbc_lt_50);
  const bothNeg     = isNo(form.csf_protein_elevated) && isNo(form.csf_wbc_lt_50);
  const neitherPos  = !proteinPos && !wbcPos;
  return (proteinPos || wbcPos) && !bothNeg && !neitherPos;
}

/**
 * Descripción legible del estado del LCR para mensajes al usuario.
 */
function describeLCR(form: GBSBrightonForm): string {
  if (!isYes(form.csf_done)) return "LCR no realizado";
  const p = isYes(form.csf_protein_elevated) ? "Proteína elevada ✓"
           : isNo(form.csf_protein_elevated)  ? "Proteína normal ✗"
           : "Proteína no disponible";
  const w = isYes(form.csf_wbc_lt_50) ? "Leucocitos <50/mm³ ✓"
           : isNo(form.csf_wbc_lt_50)  ? "Leucocitos ≥50/mm³ ✗"
           : "Leucocitos no disponibles";
  return `${p} · ${w}`;
}

// ── Soporte NCS/EMG ───────────────────────────────────────────────────────────

function hasEMGSupport(form: GBSBrightonForm): boolean {
  return isYes(form.ncs_emg_done) && isYes(form.ncs_emg_compatible_gbs);
}

function describeEMG(form: GBSBrightonForm): string {
  if (!isYes(form.ncs_emg_done))          return "NCS/EMG no realizado";
  if (isYes(form.ncs_emg_compatible_gbs)) return "NCS/EMG compatible con SGB ✓";
  if (isNo(form.ncs_emg_compatible_gbs))  return "NCS/EMG no compatible ✗";
  return "NCS/EMG: resultado de compatibilidad no disponible";
}

// ── Exclusiones / "No es un caso" (Nivel 5) ───────────────────────────────────

/**
 * Etiquetas de criterio clínico confirmado como AUSENTE (valor = "no").
 * Se usan tanto para construir las razones de exclusión de Nivel 5b
 * como para los mensajes de la UI.
 */
const CRITERIA_ABSENT_LABELS: Partial<Record<keyof GBSBrightonForm, string>> = {
  limb_weakness_present:
    "Ausencia de debilidad en miembros (criterio de inclusión primario no cumplido)",
  weakness_bilateral:
    "Debilidad no bilateral — Brighton requiere compromiso bilateral de miembros",
  weakness_flaccid:
    "Debilidad no flácida (espástica, mixta o no compatible)",
  reflexes_decreased_absent_in_weak_limbs:
    "Reflejos normales o aumentados en miembros con debilidad — incompatible con SGB",
  monophasic_course:
    "Curso clínico no monofásico (fluctuante, con recaída o progresión secundaria)",
  nadir_12h_to_28d:
    "Tiempo hasta el nadir fuera del intervalo Brighton (12 h a 28 días)",
};

const CLINICAL_INCLUSION_KEYS: (keyof GBSBrightonForm)[] = [
  "limb_weakness_present",
  "weakness_bilateral",
  "weakness_flaccid",
  "reflexes_decreased_absent_in_weak_limbs",
  "monophasic_course",
  "nadir_12h_to_28d",
];

/**
 * Nivel 5 — "No es un caso". (v2.4)
 *
 * Se aplica cuando hay información SUFICIENTE (sin criterios esenciales en
 * "unknown") y, aun así, el caso NO cumple la definición Brighton:
 *   5a) Diagnóstico alternativo confirmado (alternative_diagnosis_present = "yes").
 *   5b) Un criterio clínico esencial confirmado como ausente (C1-C6 = "no").
 *
 * Nota: esta función asume que ya se descartó el Nivel 4 (información
 * insuficiente). La verificación de "unknown" se hace en el árbol principal.
 */
function detectExclusions(form: GBSBrightonForm): string[] {
  const reasons: string[] = [];

  // 5a — Diagnóstico alternativo confirmado
  if (isYes(form.alternative_diagnosis_present)) {
    reasons.push("Diagnóstico alternativo confirmado que explica el cuadro clínico");
  }

  // 5b — Criterio clínico esencial confirmado como ausente
  for (const key of CLINICAL_INCLUSION_KEYS) {
    if (isNo(form[key])) {
      reasons.push(CRITERIA_ABSENT_LABELS[key] ?? VARIABLE_LABELS[key]);
    }
  }

  return reasons;
}

// ── Información insuficiente (Nivel 4) ───────────────────────────────────────

const CRITICAL_KEYS: (keyof GBSBrightonForm)[] = [
  "limb_weakness_present",
  "weakness_bilateral",
  "weakness_flaccid",
  "reflexes_decreased_absent_in_weak_limbs",
  "monophasic_course",
  "nadir_12h_to_28d",
  "alternative_diagnosis_present",
];

function hasInsufficientInfo(form: GBSBrightonForm): boolean {
  // Nuevo umbral: CUALQUIER criterio clínico esencial desconocido = información insuficiente.
  // Cualquier unknown en criterios esenciales impide una clasificación confiable.
  // Clínicamente: un criterio de certeza Brighton no puede quedar ambiguo (Nivel 4).
  const unknownCount = CRITICAL_KEYS.filter((k) => isUnknown(form[k])).length;
  return unknownCount >= 1;
}

function getMissingCritical(form: GBSBrightonForm): string[] {
  return CRITICAL_KEYS
    .filter((k) => isUnknown(form[k]))
    .map((k) => VARIABLE_LABELS[k]);
}

// ═══════════════════════════════════════════════════════════════════════════════
// CAPA DE VALIDACIÓN DE CONSISTENCIA — debe ejecutarse ANTES del motor Brighton
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Define la relación entre un campo controlador y sus campos dependientes.
 * Si el controlador = "no", los dependientes deben ser "unknown".
 */
const DEPENDENCY_RULES: Array<{
  controller:  keyof GBSBrightonForm;
  dependents:  Array<keyof GBSBrightonForm>;
  label:       string;
}> = [
  {
    controller: "csf_done",
    dependents: ["csf_protein_elevated", "csf_wbc_lt_50"],
    label:      "LCR realizado",
  },
  {
    controller: "ncs_emg_done",
    dependents: ["ncs_emg_compatible_gbs"],
    label:      "Neuroconducción/EMG realizado",
  },
];

const DEPENDENT_LABELS: Partial<Record<keyof GBSBrightonForm, string>> = {
  csf_protein_elevated:  "Proteína en LCR elevada",
  csf_wbc_lt_50:         "Leucocitos en LCR <50/mm³",
  ncs_emg_compatible_gbs: "NCS/EMG compatible con SGB",
};

/**
 * Valida que no haya inconsistencias estructurales entre campos principales y dependientes.
 * Retorna la lista de descripciones de conflictos encontrados.
 * Si la lista está vacía, el formulario es consistente.
 */
export function validateConsistency(form: GBSBrightonForm): string[] {
  const violations: string[] = [];

  for (const rule of DEPENDENCY_RULES) {
    if (isNo(form[rule.controller])) {
      for (const dep of rule.dependents) {
        if (!isUnknown(form[dep])) {
          const depLabel  = DEPENDENT_LABELS[dep] ?? dep;
          const depValue  = form[dep] === "yes" ? "Sí" : "No";
          violations.push(
            `"${rule.label}" está marcado como No realizado, pero "${depLabel}" ` +
            `tiene un valor registrado (${depValue}). ` +
            `Corrija uno de los dos campos antes de clasificar.`
          );
        }
      }
    }
  }

  return violations;
}

/**
 * Corrige automáticamente inconsistencias estructurales:
 * si un campo controlador = "no", reinicia sus dependientes a "unknown".
 * Útil para sanitizar salidas del LLM antes de validation.
 * Retorna el formulario corregido y la lista de correcciones aplicadas.
 */
export function autoFixConsistency(form: GBSBrightonForm): {
  fixed: GBSBrightonForm;
  corrections: string[];
} {
  const fixed = { ...form };
  const corrections: string[] = [];

  for (const rule of DEPENDENCY_RULES) {
    if (isNo(fixed[rule.controller])) {
      for (const dep of rule.dependents) {
        if (!isUnknown(fixed[dep])) {
          const depLabel = DEPENDENT_LABELS[dep] ?? dep;
          corrections.push(
            `"${depLabel}" reiniciado a desconocido porque "${rule.label}" = No realizado.`
          );
          (fixed as Record<string, string>)[dep] = "unknown";
        }
      }
    }
  }

  return { fixed, corrections };
}

// ═══════════════════════════════════════════════════════════════════════════════
// MOTOR PRINCIPAL
// ═══════════════════════════════════════════════════════════════════════════════

export function classifyBrighton(form: GBSBrightonForm): BrightonResult {
  const timestamp = new Date().toISOString();

  // ── Compuerta de consistencia — OBLIGATORIA antes de cualquier clasificación ──
  const violations = validateConsistency(form);
  if (violations.length > 0) {
    return {
      level: 4, // nivel neutro requerido por el tipo; la UI muestra blocked=true
      blocked: true,
      blocking_inconsistencies: violations,
      label: "Error de consistencia de datos",
      description:
        "No es posible clasificar el caso hasta corregir las inconsistencias detectadas en los datos registrados.",
      criteria_met: [],
      criteria_missing: violations,
      exclusion_reasons: [],
      clinical_support: "Corrija los conflictos indicados y vuelva a clasificar.",
      timestamp,
      form,
    };
  }
  const exclusions       = detectExclusions(form);
  const { met: clinicalMet, missing: clinicalMissing } = hasClinicalCriteria(form);
  const csfFull          = hasCSFFullSupport(form);
  const csfPartial       = hasCSFPartialSupport(form);  // ⚠ true también cuando csfFull=true
  const emgSupport       = hasEMGSupport(form);
  const insufficientInfo = hasInsufficientInfo(form);

  // ── Criterios cumplidos ───────────────────────────────────────────────────
  const criteria_met: string[] = [];
  if (isYes(form.limb_weakness_present))
    criteria_met.push(VARIABLE_LABELS.limb_weakness_present);
  if (isYes(form.weakness_bilateral))
    criteria_met.push(VARIABLE_LABELS.weakness_bilateral);
  if (isYes(form.weakness_flaccid))
    criteria_met.push(VARIABLE_LABELS.weakness_flaccid);
  if (isYes(form.reflexes_decreased_absent_in_weak_limbs))
    criteria_met.push(VARIABLE_LABELS.reflexes_decreased_absent_in_weak_limbs);
  if (isYes(form.monophasic_course))
    criteria_met.push(VARIABLE_LABELS.monophasic_course);
  if (isYes(form.nadir_12h_to_28d))
    criteria_met.push(VARIABLE_LABELS.nadir_12h_to_28d);
  if (isNo(form.alternative_diagnosis_present))
    criteria_met.push("Diagnóstico alternativo ausente");
  if (csfFull)
    criteria_met.push("LCR completamente compatible (proteína elevada + leucocitos <50/mm³)");
  else if (csfPartial)
    criteria_met.push(`LCR con soporte parcial — ${describeLCR(form)}`);
  if (emgSupport)
    criteria_met.push("NCS/EMG compatible con SGB");

  // ── Criterios faltantes/incumplidos ───────────────────────────────────────────────────
  const criteria_missing: string[] = [...clinicalMissing];

  // Agregar detalles de LCR incompleto o incompatible
  if (isYes(form.csf_done)) {
    if (!isYes(form.csf_protein_elevated)) {
      criteria_missing.push(
        isNo(form.csf_protein_elevated)
          ? "Proteína en LCR no elevada"
          : "Proteína en LCR: resultado no disponible"
      );
    }
    if (!isYes(form.csf_wbc_lt_50)) {
      criteria_missing.push(
        isNo(form.csf_wbc_lt_50)
          ? "Leucocitos en LCR ≥50/mm³"
          : "Leucocitos en LCR: resultado no disponible"
      );
    }
  }
  if (!isYes(form.ncs_emg_done)) {
    criteria_missing.push("NCS/EMG no realizado");
  } else if (!isYes(form.ncs_emg_compatible_gbs)) {
    criteria_missing.push(
      isNo(form.ncs_emg_compatible_gbs)
        ? "NCS/EMG no compatible con SGB"
        : "NCS/EMG: compatibilidad no confirmada"
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Árbol de decisión
  // ═══════════════════════════════════════════════════════════════════════
  //
  // Orden (v2.5):
  //   1º Nivel 5a — diagnóstico alternativo confirmado. Exclusión "dura"
  //                (Brighton, nota 3): si hay una causa alternativa confirmada,
  //                el SGB queda excluido sin importar el resto.
  //   2º Nivel 5b — "no es un caso": ≥1 criterio clínico esencial CONFIRMADO
  //                ausente (= "no"). Para ser SGB se requieren TODOS los criterios
  //                presentes; uno confirmado ausente descarta el caso de forma
  //                definitiva, sin importar que otros criterios estén en "unknown".
  //                Por eso 5b tiene prioridad sobre el Nivel 4.
  //   3º Nivel 4  — información insuficiente: ningún criterio confirmado ausente,
  //                pero ≥1 criterio esencial en "unknown" → no se puede afirmar
  //                ni descartar el caso.
  //   4º Niveles 1-3 — clínica completa con distinto grado de soporte paraclínico.

  // ── Nivel 5a: Diagnóstico alternativo confirmado (exclusión dura) ────────────
  if (isYes(form.alternative_diagnosis_present)) {
    return {
      level: 5,
      label: "Nivel 5 — Diagnóstico alternativo confirmado",
      description:
        "Se ha identificado un diagnóstico alternativo confirmado que explica el cuadro clínico, " +
        "lo que descarta que el caso corresponda a Guillain-Barré según los criterios Brighton.",
      criteria_met,
      criteria_missing,
      exclusion_reasons: ["Diagnóstico alternativo confirmado que explica el cuadro clínico"],
      clinical_support: "Existe un diagnóstico alternativo que explica el cuadro clínico.",
      timestamp,
      form,
    };
  }

  // ── Nivel 5b: No es un caso (criterio clínico esencial confirmado ausente) ───
  // Tiene prioridad sobre el Nivel 4: un criterio confirmado en "no" es evidencia
  // positiva contra SGB, más concluyente que un criterio en "unknown".
  if (exclusions.length > 0) {
    return {
      level: 5,
      label: "Nivel 5 — No es un caso de SGB",
      description:
        "El caso no cumple la definición de Guillain-Barré: al menos un criterio clínico " +
        "esencial está confirmado como ausente, lo cual es incompatible con SGB según los " +
        "criterios Brighton, independientemente de otros datos faltantes.",
      criteria_met,
      criteria_missing,
      exclusion_reasons: exclusions,
      clinical_support:
        "Uno o más criterios clínicos esenciales de Brighton están confirmados como ausentes.",
      timestamp,
      form,
    };
  }

  // ── Nivel 4: Información insuficiente (criterio esencial en "unknown") ───────
  // Solo se llega aquí si NINGÚN criterio esencial está confirmado ausente.
  if (insufficientInfo) {
    const missingItems = getMissingCritical(form);
    const missingDesc =
      missingItems.length > 0
        ? `Criterios clínicos con información insuficiente o ambigua: ${missingItems.join("; ")}.`
        : "Los criterios clínicos no están completos para ningún nivel de certeza Brighton.";
    return {
      level: 4,
      label: "Nivel 4 — Información insuficiente",
      description:
        "No hay información suficiente para clasificar el caso en ningún nivel de certeza " +
        "Brighton (1–3) ni para descartarlo (Nivel 5). " + missingDesc,
      criteria_met,
      criteria_missing: [
        ...criteria_missing,
        ...missingItems.filter((m) => !criteria_missing.includes(m)),
      ],
      exclusion_reasons: [],
      clinical_support:
        "Complete la información sobre los criterios clínicos faltantes o ambiguos antes de clasificar.",
      timestamp,
      form,
    };
  }
  // A partir de aquí: clinicalMet === true y exclusions.length === 0

  // ── Nivel 1: Clínica + EMG + LCR completo ────────────────────────────────
  if (emgSupport && csfFull) {
    return {
      level: 1,
      label: "Nivel 1 — Caso confirmado (máxima certeza)",
      description:
        "Cumple todos los criterios clínicos Brighton, con NCS/EMG compatible " +
        "y LCR con proteína elevada y leucocitos <50/mm³. Nivel de certeza diagnóstica máximo.",
      criteria_met,
      criteria_missing: [],
      exclusion_reasons: [],
      clinical_support: `NCS/EMG compatible · LCR completo: ${describeLCR(form)}`,
      timestamp,
      form,
    };
  }

  // ── Nivel 2: Clínica + soporte paraclínico parcial ────────────────────────
  // Condición: EMG compatible, O LCR con ≥1 criterio positivo
  if (emgSupport || csfPartial) {
    const supportDesc: string[] = [];
    const missingForLevel1: string[] = [];

    if (emgSupport) {
      supportDesc.push("NCS/EMG compatible");
    } else {
      missingForLevel1.push(describeEMG(form));
    }

    if (csfFull) {
      supportDesc.push(`LCR completo: ${describeLCR(form)}`);
    } else if (csfPartial) {
      supportDesc.push(`LCR con soporte parcial: ${describeLCR(form)}`);
      missingForLevel1.push(
        "LCR incompleto — se requieren proteína elevada Y leucocitos <50/mm³ para Nivel 1"
      );
    } else {
      missingForLevel1.push(
        isYes(form.csf_done)
          ? `LCR realizado sin criterios positivos: ${describeLCR(form)}`
          : "LCR no realizado"
      );
    }

    return {
      level: 2,
      label: "Nivel 2 — Caso probable",
      description:
        "Cumple todos los criterios clínicos Brighton con soporte paraclínico confirmado. " +
        (emgSupport && csfFull
          ? "Confirmación electrofisiológica (NCS/EMG compatible) más LCR compatible (proteína elevada y leucocitos <50/mm³)."
          : emgSupport
            ? "Confirmación electrofisiológica: NCS/EMG compatible con SGB."
            : "Soporte paraclínico mediante LCR compatible: " + describeLCR(form) + "."),
      criteria_met,
      criteria_missing: missingForLevel1,
      exclusion_reasons: [],
      clinical_support: `Soporte paraclínico: ${supportDesc.join(" · ")}`,
      timestamp,
      form,
    };
  }

  // ── Nivel 3: Clínica completa, sin soporte paraclínico ───────────────────
  const missingParaclinical: string[] = [];

  if (!isYes(form.ncs_emg_done)) {
    missingParaclinical.push("NCS/EMG no realizado");
  } else {
    // ncs_emg_done=yes pero no compatible
    missingParaclinical.push(describeEMG(form));
  }

  if (!isYes(form.csf_done)) {
    missingParaclinical.push("LCR no realizado");
  } else {
    // csf_done=yes pero ningún criterio positivo (ambos unknown o ambos no/unknown sin positivo)
    missingParaclinical.push(
      `LCR realizado sin criterios positivos confirmados: ${describeLCR(form)}`
    );
  }

  return {
    level: 3,
    label: "Nivel 3 — Caso sospechoso",
    description:
      "Cumple todos los criterios clínicos Brighton, pero no existe soporte paraclínico confirmado: " +
      "ningún criterio de LCR es positivo y NCS/EMG no es compatible o no se realizó.",
    criteria_met,
    criteria_missing: missingParaclinical,
    exclusion_reasons: [],
    clinical_support:
      "Solo soporte clínico. Se recomienda completar NCS/EMG y análisis de LCR " +
      "para elevar el nivel de certeza Brighton.",
    timestamp,
    form,
  };
}

// ── Formulario vacío ──────────────────────────────────────────────────────────
export function getEmptyForm(): GBSBrightonForm {
  return {
    limb_weakness_present:                  "unknown",
    weakness_bilateral:                      "unknown",
    weakness_flaccid:                        "unknown",
    reflexes_decreased_absent_in_weak_limbs: "unknown",
    monophasic_course:                       "unknown",
    nadir_12h_to_28d:                        "unknown",
    alternative_diagnosis_present:           "unknown",
    csf_done:                                "unknown",
    csf_protein_elevated:                    "unknown",
    csf_wbc_lt_50:                           "unknown",
    ncs_emg_done:                            "unknown",
    ncs_emg_compatible_gbs:                  "unknown",
  };
}
