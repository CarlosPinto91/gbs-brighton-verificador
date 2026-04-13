/**
 * lib/brighton.ts
 * Motor Brighton DETERMINÍSTICO para SGB.
 *
 * REGLA CRÍTICA: Este módulo NO usa LLM. Toda lógica de clasificación
 * es código determinístico auditable. Reutilizado por formulario y chatbot.
 *
 * Referencia: Brighton Collaboration Case Definition for GBS
 * https://brightoncollaboration.us/guillain-barre-syndrome/
 */

import {
  GBSBrightonForm,
  BrightonLevel,
  BrightonResult,
  Ternary,
  VARIABLE_LABELS,
} from "./types";

/**
 * Evalúa si una variable cumple un criterio afirmativo.
 */
function isYes(val: Ternary): boolean {
  return val === "yes";
}

function isNo(val: Ternary): boolean {
  return val === "no";
}

function isUnknown(val: Ternary): boolean {
  return val === "unknown";
}

/**
 * Verifica si los criterios clínicos obligatorios están todos presentes.
 * C1-C6 deben ser "yes" y D1 debe ser "no".
 */
function hasClinicalCriteria(form: GBSBrightonForm): {
  met: boolean;
  missing: string[];
} {
  const required: { key: keyof GBSBrightonForm; mustBe: "yes" | "no" }[] = [
    { key: "limb_weakness_present", mustBe: "yes" },
    { key: "weakness_bilateral", mustBe: "yes" },
    { key: "weakness_flaccid", mustBe: "yes" },
    { key: "reflexes_decreased_absent_in_weak_limbs", mustBe: "yes" },
    { key: "monophasic_course", mustBe: "yes" },
    { key: "nadir_12h_to_28d", mustBe: "yes" },
    { key: "alternative_diagnosis_present", mustBe: "no" },
  ];

  const missing: string[] = [];

  for (const { key, mustBe } of required) {
    const val = form[key];
    if (mustBe === "yes" && !isYes(val)) {
      missing.push(VARIABLE_LABELS[key]);
    }
    if (mustBe === "no" && !isNo(val)) {
      missing.push(`${VARIABLE_LABELS[key]} (debe ser ausente/no)`);
    }
  }

  return { met: missing.length === 0, missing };
}

/**
 * Verifica soporte de LCR (ambos criterios deben cumplirse).
 */
function hasCSFSupport(form: GBSBrightonForm): boolean {
  return (
    isYes(form.csf_done) &&
    isYes(form.csf_protein_elevated) &&
    isYes(form.csf_wbc_lt_50)
  );
}

/**
 * Verifica soporte de NCS/EMG.
 */
function hasEMGSupport(form: GBSBrightonForm): boolean {
  return isYes(form.ncs_emg_done) && isYes(form.ncs_emg_compatible_gbs);
}

/**
 * Detecta si hay evidencia de NO-caso (criterios que excluyen SGB).
 */
function detectExclusions(form: GBSBrightonForm): string[] {
  const reasons: string[] = [];

  if (isNo(form.limb_weakness_present))
    reasons.push("No hay debilidad en miembros");
  if (isNo(form.weakness_bilateral))
    reasons.push("La debilidad no es bilateral");
  if (isNo(form.weakness_flaccid))
    reasons.push("La debilidad no es flácida (es espástica u otro tipo)");
  if (isNo(form.reflexes_decreased_absent_in_weak_limbs))
    reasons.push("Reflejos normales o aumentados en miembros afectados");
  if (isNo(form.monophasic_course))
    reasons.push("Curso no monofásico (recurrente o progresivo crónico)");
  if (isNo(form.nadir_12h_to_28d))
    reasons.push("Nadir fuera del rango 12h–28 días");
  if (isYes(form.alternative_diagnosis_present))
    reasons.push("Diagnóstico alternativo confirmado presente");

  return reasons;
}

/**
 * Verifica si hay información insuficiente (demasiados "unknown" en criterios críticos).
 */
function hasInsufficientInfo(form: GBSBrightonForm): boolean {
  const criticalKeys: (keyof GBSBrightonForm)[] = [
    "limb_weakness_present",
    "weakness_bilateral",
    "weakness_flaccid",
    "reflexes_decreased_absent_in_weak_limbs",
    "monophasic_course",
    "nadir_12h_to_28d",
    "alternative_diagnosis_present",
  ];

  const unknownCount = criticalKeys.filter((k) => isUnknown(form[k])).length;
  // Si 2 o más criterios clínicos son desconocidos → insuficiente
  return unknownCount >= 2;
}

/**
 * Identifica variables con "unknown" en criterios clínicos.
 */
function getMissingCritical(form: GBSBrightonForm): string[] {
  const criticalKeys: (keyof GBSBrightonForm)[] = [
    "limb_weakness_present",
    "weakness_bilateral",
    "weakness_flaccid",
    "reflexes_decreased_absent_in_weak_limbs",
    "monophasic_course",
    "nadir_12h_to_28d",
    "alternative_diagnosis_present",
  ];

  return criticalKeys
    .filter((k) => isUnknown(form[k]))
    .map((k) => VARIABLE_LABELS[k]);
}

/**
 * MOTOR BRIGHTON PRINCIPAL
 * Clasificación determinística — NO usa LLM.
 *
 * Niveles:
 * - Nivel 1: Criterios clínicos + EMG compatible + LCR compatible
 * - Nivel 2: Criterios clínicos + soporte parcial (EMG O LCR)
 * - Nivel 3: Criterios clínicos completos SIN soporte paraclínico
 * - Nivel 4: Información insuficiente
 * - Nivel 5: NO caso (criterio de exclusión presente)
 */
export function classifyBrighton(
  form: GBSBrightonForm
): BrightonResult {
  const timestamp = new Date().toISOString();
  const exclusions = detectExclusions(form);
  const { met: clinicalMet, missing: clinicalMissing } =
    hasClinicalCriteria(form);
  const csfSupport = hasCSFSupport(form);
  const emgSupport = hasEMGSupport(form);
  const insufficientInfo = hasInsufficientInfo(form);

  const criteria_met: string[] = [];
  const criteria_missing: string[] = [...clinicalMissing];

  // Construir criterios cumplidos para display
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
  if (csfSupport) criteria_met.push("LCR compatible con SGB");
  if (emgSupport) criteria_met.push("NCS/EMG compatible con SGB");

  // Paraclínicos faltantes
  if (!csfSupport && isYes(form.csf_done)) {
    if (!isYes(form.csf_protein_elevated))
      criteria_missing.push(VARIABLE_LABELS.csf_protein_elevated);
    if (!isYes(form.csf_wbc_lt_50))
      criteria_missing.push(VARIABLE_LABELS.csf_wbc_lt_50);
  }
  if (!emgSupport && isYes(form.ncs_emg_done)) {
    if (!isYes(form.ncs_emg_compatible_gbs))
      criteria_missing.push(VARIABLE_LABELS.ncs_emg_compatible_gbs);
  }

  // === NIVEL 5: NO caso ===
  if (exclusions.length > 0) {
    return {
      level: 5,
      label: "Nivel 5 — No caso",
      description:
        "El caso NO cumple los criterios mínimos de SGB Brighton. Existen criterios de exclusión activos.",
      criteria_met,
      criteria_missing,
      exclusion_reasons: exclusions,
      clinical_support:
        "Caso excluido. Revisar los criterios de exclusión identificados.",
      timestamp,
      form,
    };
  }

  // === NIVEL 4: Información insuficiente ===
  if (insufficientInfo || (!clinicalMet && exclusions.length === 0)) {
    const missingItems = getMissingCritical(form);
    return {
      level: 4,
      label: "Nivel 4 — Información insuficiente",
      description:
        "No hay suficiente información para clasificar el caso. Faltan datos clínicos críticos.",
      criteria_met,
      criteria_missing: [
        ...criteria_missing,
        ...missingItems.filter((m) => !criteria_missing.includes(m)),
      ],
      exclusion_reasons: [],
      clinical_support:
        "Requiere información adicional sobre los criterios faltantes para clasificar.",
      timestamp,
      form,
    };
  }

  // === NIVEL 1: Criterios clínicos + EMG + LCR ===
  if (clinicalMet && emgSupport && csfSupport) {
    return {
      level: 1,
      label: "Nivel 1 — Caso confirmado (máxima certeza)",
      description:
        "Cumple todos los criterios clínicos Brighton + NCS/EMG compatible + LCR compatible. Nivel de certeza más alto.",
      criteria_met,
      criteria_missing: [],
      exclusion_reasons: [],
      clinical_support:
        "Soporte clínico completo: criterios neurológicos + paraclínicos eléctrofisiológicos + LCR.",
      timestamp,
      form,
    };
  }

  // === NIVEL 2: Criterios clínicos + soporte parcial ===
  if (clinicalMet && (emgSupport || csfSupport)) {
    const missingSupport: string[] = [];
    if (!emgSupport) {
      if (!isYes(form.ncs_emg_done))
        missingSupport.push("NCS/EMG no realizado o resultado desconocido");
      else missingSupport.push("NCS/EMG no compatible con SGB");
    }
    if (!csfSupport) {
      if (!isYes(form.csf_done))
        missingSupport.push("LCR no realizado o resultado desconocido");
      else missingSupport.push("LCR no cumple criterios (proteína/leucocitos)");
    }

    return {
      level: 2,
      label: "Nivel 2 — Caso probable (certeza alta)",
      description:
        "Cumple criterios clínicos Brighton + soporte paraclínico parcial (EMG o LCR, no ambos).",
      criteria_met,
      criteria_missing: missingSupport,
      exclusion_reasons: [],
      clinical_support: `Soporte parcial. ${emgSupport ? "NCS/EMG compatible." : "LCR compatible."} Falta: ${missingSupport.join("; ")}.`,
      timestamp,
      form,
    };
  }

  // === NIVEL 3: Criterios clínicos SIN soporte paraclínico ===
  if (clinicalMet) {
    const missingParaclinical: string[] = [];
    if (!isYes(form.ncs_emg_done))
      missingParaclinical.push("NCS/EMG no realizado");
    else if (!emgSupport) missingParaclinical.push("NCS/EMG no compatible");
    if (!isYes(form.csf_done)) missingParaclinical.push("LCR no realizado");
    else if (!csfSupport) missingParaclinical.push("LCR no compatible");

    return {
      level: 3,
      label: "Nivel 3 — Caso posible (certeza moderada)",
      description:
        "Cumple criterios clínicos Brighton completos, pero sin soporte paraclínico (EMG ni LCR compatibles).",
      criteria_met,
      criteria_missing: missingParaclinical,
      exclusion_reasons: [],
      clinical_support:
        "Solo soporte clínico. Se recomienda completar NCS/EMG y análisis de LCR para elevar el nivel Brighton.",
      timestamp,
      form,
    };
  }

  // Fallback a nivel 4 (no debería llegar aquí, pero por seguridad)
  return {
    level: 4,
    label: "Nivel 4 — Información insuficiente",
    description:
      "No hay suficiente información para clasificar definitivamente el caso.",
    criteria_met,
    criteria_missing: getMissingCritical(form),
    exclusion_reasons: [],
    clinical_support: "Requiere evaluación clínica adicional.",
    timestamp,
    form,
  };
}

/**
 * Valor inicial del formulario con todos los campos en "unknown"
 */
export function getEmptyForm(): GBSBrightonForm {
  return {
    limb_weakness_present: "unknown",
    weakness_bilateral: "unknown",
    weakness_flaccid: "unknown",
    reflexes_decreased_absent_in_weak_limbs: "unknown",
    monophasic_course: "unknown",
    nadir_12h_to_28d: "unknown",
    alternative_diagnosis_present: "unknown",
    csf_done: "unknown",
    csf_protein_elevated: "unknown",
    csf_wbc_lt_50: "unknown",
    ncs_emg_done: "unknown",
    ncs_emg_compatible_gbs: "unknown",
  };
}
