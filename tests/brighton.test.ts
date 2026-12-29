/// <reference types="bun" />

import { describe, expect, test } from "bun:test";
import { classifyBrighton, validateConsistency } from "../lib/brighton";
import type { BrightonLevel, GBSBrightonForm } from "../lib/types";

type Case = {
  id: string;
  description: string;
  form: GBSBrightonForm;
};

const CLINICAL_OK = {
  limb_weakness_present: "yes",
  weakness_bilateral: "yes",
  weakness_flaccid: "yes",
  reflexes_decreased_absent_in_weak_limbs: "yes",
  monophasic_course: "yes",
  nadir_12h_to_28d: "yes",
  alternative_diagnosis_present: "no",
} as const;

const NO_PARACLINICAL = {
  csf_done: "no",
  csf_protein_elevated: "unknown",
  csf_wbc_lt_50: "unknown",
  ncs_emg_done: "no",
  ncs_emg_compatible_gbs: "unknown",
} as const;

const CSF_FULL = {
  csf_done: "yes",
  csf_protein_elevated: "yes",
  csf_wbc_lt_50: "yes",
} as const;

const EMG_OK = {
  ncs_emg_done: "yes",
  ncs_emg_compatible_gbs: "yes",
} as const;

const TEST_CASES: (Case & { expectedLevel: BrightonLevel })[] = [
  // ═══════════════════════════════════════════════════════════════
  // NIVEL 1 — Soporte paraclínico completo: EMG + LCR full
  // ═══════════════════════════════════════════════════════════════
  {
    id: "N1-01",
    description: "Criterios clínicos + EMG + LCR full (protein=yes + wbc=yes)",
    expectedLevel: 1,
    form: {
      ...CLINICAL_OK,
      ...CSF_FULL,
      ...EMG_OK,
    },
  },

  // ═══════════════════════════════════════════════════════════════
  // NIVEL 2 — Soporte parcial
  // ═══════════════════════════════════════════════════════════════
  {
    id: "N2-01",
    description: "Clínica + EMG compatible, sin LCR",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      csf_done: "no",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ...EMG_OK,
    },
  },
  {
    id: "N2-02",
    description: "Clínica + LCR full (protein=yes + wbc=yes), sin EMG",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      ...CSF_FULL,
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    // ⭐ Bug reportado: este caso estaba siendo Nivel 3 en la versión anterior
    id: "N2-03",
    description: "BUG REPORTADO: Clínica + LCR done + wbc=yes + protein=unknown (J2 parcial)",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "yes",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "N2-04",
    description: "Clínica + LCR done + protein=yes + wbc=unknown",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "N2-05",
    description: "Clínica + EMG + LCR parcial (protein=yes, wbc=unknown)",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "unknown",
      ...EMG_OK,
    },
  },
  {
    id: "N2-06",
    description: "Clínica + EMG + LCR parcial (protein=unknown, wbc=yes)",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "yes",
      ...EMG_OK,
    },
  },
  {
    id: "N2-07",
    description: "Clínica + EMG + LCR realizado pero ambos unknown → solo EMG cuenta",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ...EMG_OK,
    },
  },

  // ═══════════════════════════════════════════════════════════════
  // NIVEL 3 — Criterios clínicos completos, sin soporte paraclínico
  // ═══════════════════════════════════════════════════════════════
  {
    id: "N3-01",
    description: "Clínica completa, sin LCR ni EMG",
    expectedLevel: 3,
    form: {
      ...CLINICAL_OK,
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N3-02",
    description: "Clínica completa, LCR realizado pero ambos unknown, EMG no realizado",
    expectedLevel: 3,
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "N3-03",
    description: "Clínica completa, LCR ambos negativos (protein=no + wbc=no) — no aporta soporte",
    expectedLevel: 3,
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "no",
      csf_wbc_lt_50: "no",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "N3-04",
    description: "Clínica completa, EMG realizado pero no compatible, sin LCR",
    expectedLevel: 3,
    form: {
      ...CLINICAL_OK,
      csf_done: "no",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "yes",
      ncs_emg_compatible_gbs: "no",
    },
  },

  // ═══════════════════════════════════════════════════════════════
  // NIVEL 4 — Información clínica insuficiente
  // ═══════════════════════════════════════════════════════════════
  {
    id: "N4-01",
    description: "Todos los criterios clínicos desconocidos",
    expectedLevel: 4,
    form: {
      limb_weakness_present: "unknown",
      weakness_bilateral: "unknown",
      weakness_flaccid: "unknown",
      reflexes_decreased_absent_in_weak_limbs: "unknown",
      monophasic_course: "unknown",
      nadir_12h_to_28d: "unknown",
      alternative_diagnosis_present: "unknown",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N4-02",
    description: "2 criterios clínicos desconocidos (limb_weakness y bilateral)",
    expectedLevel: 4,
    form: {
      limb_weakness_present: "unknown",
      weakness_bilateral: "unknown",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "yes",
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N4-03",
    description: "Un criterio clínico desconocido (nadir unknown) → debe ser Nivel 4 (umbral ≥1)",
    expectedLevel: 4, // CORREGIDO: cualquier unknown en criterio esencial = Nivel 4
    form: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "yes",
      monophasic_course: "yes",
      nadir_12h_to_28d: "unknown", // 1 desconocido → ahora Nivel 4
      alternative_diagnosis_present: "no",
      ...NO_PARACLINICAL,
    },
  },

  // ═══════════════════════════════════════════════════════════════
  // AMBIGÜEDAD CLÍNICA — Regresiones para sobreclasificación
  // ═══════════════════════════════════════════════════════════════
  {
    id: "AMB-01",
    description: "Curso monofásico unknown → Nivel 4 aunque haya LCR compatible",
    expectedLevel: 4,
    form: {
      ...CLINICAL_OK,
      monophasic_course: "unknown", // ambiguo — no puede clasificar
      ...CSF_FULL,
      ...EMG_OK,
    },
  },
  {
    id: "AMB-02",
    description: "Diagnóstico alternativo unknown → Nivel 4 (no se puede excluir)",
    expectedLevel: 4,
    form: {
      ...CLINICAL_OK,
      alternative_diagnosis_present: "unknown", // ambiguo
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "AMB-03",
    description: "Reflejos unknown + LCR parcial → Nivel 4 (criterio esencial ambiguo)",
    expectedLevel: 4,
    form: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "unknown", // no confirmados
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      csf_done: "yes",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "unknown", // LCR parcial
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "AMB-04",
    description: "Nadir unknown + EMG compatible → Nivel 4 (nadir es criterio esencial)",
    expectedLevel: 4,
    form: {
      ...CLINICAL_OK,
      nadir_12h_to_28d: "unknown",
      csf_done: "no",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ...EMG_OK,
    },
  },
  {
    id: "AMB-05",
    description: "CONTROL: todos los criterios clínicos confirmados + LCR parcial → Nivel 2 (no Level 4)",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK, // todos yes/no sin unknown
      csf_done: "yes",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },

  // ═══════════════════════════════════════════════════════════════
  // NIVEL 5 — Criterios de exclusión
  // ═══════════════════════════════════════════════════════════════
  {
    id: "N5-01",
    description: "Diagnóstico alternativo confirmado presente",
    expectedLevel: 5,
    form: {
      ...CLINICAL_OK,
      alternative_diagnosis_present: "yes",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-02",
    description: "Debilidad no bilateral (hemiparesia), resto confirmado → Nivel 5 (no es un caso)",
    expectedLevel: 5, // v2.4: info suficiente + criterio clínico ausente = N5
    form: {
      limb_weakness_present: "yes",
      weakness_bilateral: "no",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "yes",
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-03",
    description: "Debilidad no flácida (espástica), resto confirmado → Nivel 5 (no es un caso)",
    expectedLevel: 5,
    form: {
      ...CLINICAL_OK,
      weakness_flaccid: "no",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-04",
    description: "Reflejos normales o aumentados, resto confirmado → Nivel 5 (no es un caso)",
    expectedLevel: 5,
    form: {
      ...CLINICAL_OK,
      reflexes_decreased_absent_in_weak_limbs: "no",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-05",
    description: "Curso no monofásico (fluctuante), resto confirmado → Nivel 5 (no es un caso)",
    expectedLevel: 5,
    form: {
      ...CLINICAL_OK,
      monophasic_course: "no",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-06",
    description: "Nadir fuera del rango 12h-28d, resto confirmado → Nivel 5 (no es un caso)",
    expectedLevel: 5,
    form: {
      ...CLINICAL_OK,
      nadir_12h_to_28d: "no",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-07",
    description:
      "Sin debilidad en miembros (confirmado ausente) + dependientes en unknown → Nivel 5 (v2.5: criterio confirmado ausente prevalece)",
    expectedLevel: 5, // v2.5: limb_weakness=no es criterio confirmado ausente → no es un caso
    form: {
      limb_weakness_present: "no",
      weakness_bilateral: "unknown",
      weakness_flaccid: "unknown",
      reflexes_decreased_absent_in_weak_limbs: "unknown",
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-08",
    description: "Diagnóstico alternativo + criterios clínicos completos con soporte → sigue siendo N5",
    expectedLevel: 5,
    form: {
      ...CLINICAL_OK,
      alternative_diagnosis_present: "yes",
      ...CSF_FULL,
      ...EMG_OK,
    },
  },
  {
    id: "N5-09",
    description:
      "TODO NO: todos los criterios clínicos confirmados ausentes (sin unknowns) → Nivel 5 (no es un caso)",
    expectedLevel: 5, // caso reportado por el usuario: 'todo no' debe ser N5, no N4
    form: {
      limb_weakness_present: "no",
      weakness_bilateral: "no",
      weakness_flaccid: "no",
      reflexes_decreased_absent_in_weak_limbs: "no",
      monophasic_course: "no",
      nadir_12h_to_28d: "no",
      alternative_diagnosis_present: "no",
      csf_done: "no",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "N5-10",
    description:
      "Un solo criterio clínico ausente (bilateralidad=no), resto confirmado, con soporte paraclínico → Nivel 5",
    expectedLevel: 5, // info suficiente que no cumple definición prevalece sobre soporte paraclínico
    form: {
      ...CLINICAL_OK,
      weakness_bilateral: "no",
      ...CSF_FULL,
      ...EMG_OK,
    },
  },
  {
    id: "N5-11",
    description:
      "Criterio clínico ausente (flacidez=no) + nadir en unknown → Nivel 5 (v2.5: criterio confirmado ausente prevalece sobre unknown)",
    expectedLevel: 5, // v2.5: un criterio confirmado ausente descarta el caso aunque haya unknown
    form: {
      ...CLINICAL_OK,
      weakness_flaccid: "no",
      nadir_12h_to_28d: "unknown",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-12",
    description:
      "Dx alternativo confirmado + criterio clínico en unknown → Nivel 5 (exclusión dura prevalece sobre unknown)",
    expectedLevel: 5, // alternative=yes es exclusión dura aunque haya unknowns
    form: {
      ...CLINICAL_OK,
      monophasic_course: "unknown",
      alternative_diagnosis_present: "yes",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "N5-13",
    description:
      "Mielopatía (espástica, hiperreflexia) sin dx nombrado: flaccid=no, reflexes=no, monofásico unknown → Nivel 5 (no Nivel 4)",
    expectedLevel: 5, // caso reportado: criterios confirmados incompatibles con SGB, sin dx alternativo nombrado
    form: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "no", // tono aumentado / espástica
      reflexes_decreased_absent_in_weak_limbs: "no", // reflejos exaltados
      monophasic_course: "unknown", // no se aclara el patrón
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no", // NO se nombra diagnóstico alternativo
      csf_done: "yes",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "yes",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },

  // ═══════════════════════════════════════════════════════════════
  // UNIDADES LCR — Regresiones para mal manejo de valores sin unidad
  // ═══════════════════════════════════════════════════════════════
  {
    id: "LCR-01",
    description: "LCR con protein=unknown (valor sin unidad) + wbc=unknown → debe ser Nivel 3, no Nivel 2",
    expectedLevel: 3,
    // Simulación: LLM recibió "proteína: 98" sin unidad → extrae protein=unknown, wbc=unknown
    // Resultado: csf_done=yes pero ambos unknown → ningún soporte paraclínico confirmado → N3
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "LCR-02",
    description:
      "LCR protein=unknown (g/L sin conversión explícita) + wbc=yes → debe ser Nivel 2 (solo wbc aporta soporte)",
    expectedLevel: 2,
    // wbc=yes porque leucocitos < 50 células/mm³ con unidad clara; protein=unknown por ambigüedad de unidad
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "yes",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "LCR-03",
    description:
      "LCR done + ambos unknown (sin unidades) + monofásico unknown → Nivel 4 (criterio esencial unknown)",
    expectedLevel: 4,
    // Criterio esencial monophasic_course = unknown bloquea toda clasificación arriba de N4
    form: {
      ...CLINICAL_OK,
      monophasic_course: "unknown",
      csf_done: "yes",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },

  // ═══════════════════════════════════════════════════════════════
  // SESGOS LLM — Regresiones para patrones de mala extracción
  // ═══════════════════════════════════════════════════════════════
  {
    id: "BIAS-01",
    description: "Lenguaje 'aparentemente compatible' → extractor debe dar unknown → Nivel 4",
    expectedLevel: 4,
    // Si el LLM extrae correctamente: monophasic_course="unknown" (lenguaje probabilístico)
    form: {
      ...CLINICAL_OK,
      monophasic_course: "unknown", // "aparentemente monofásico" → unknown, no yes
      csf_done: "yes",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "yes",
      ...EMG_OK,
    },
  },
  {
    id: "BIAS-02",
    description: "Negación compleja: 'no se descarta diagnóstico alternativo' → unknown → Nivel 4",
    expectedLevel: 4,
    form: {
      ...CLINICAL_OK,
      alternative_diagnosis_present: "unknown", // "no se descarta" → unknown, no "no"
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "BIAS-03",
    description:
      "Reflejos normales en miembros con debilidad → reflexes='no', resto confirmado → Nivel 5 (no es un caso)",
    expectedLevel: 5,
    // Reflejos normales en los mismos miembros débiles = criterio confirmado ausente; info suficiente = N5
    form: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "no", // normales en los mismos miembros débiles
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "BIAS-04",
    description: "Mejoría transitoria → monofásico debe ser 'unknown' → Nivel 4",
    expectedLevel: 4,
    form: {
      ...CLINICAL_OK,
      monophasic_course: "unknown", // "leve mejoría transitoria" → ambiguo
      ...CSF_FULL,
      ...EMG_OK,
    },
  },
  {
    id: "REFLEX-01",
    description:
      "Reflejos normales en MMSS con debilidad en MMSS → reflexes=no, resto confirmado → Nivel 5 (no es un caso)",
    expectedLevel: 5,
    // El extractor asigna reflexes='no' ante esta contradicción; info suficiente → N5.
    form: {
      ...CLINICAL_OK,
      reflexes_decreased_absent_in_weak_limbs: "no", // normales en MMSS débiles
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "REFLEX-02",
    description: "Reflejos unknown (contradicción entre segmentos) + LCR compatible → Nivel 4 (no Nivel 2)",
    expectedLevel: 4,
    form: {
      ...CLINICAL_OK,
      reflexes_decreased_absent_in_weak_limbs: "unknown",
      ...CSF_FULL,
      ...EMG_OK,
    },
  },
  {
    id: "REFLEX-03",
    description: "CONTROL: reflejos=yes (confirmado en todos los miembros débiles) + EMG → Nivel 2",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      reflexes_decreased_absent_in_weak_limbs: "yes",
      csf_done: "no",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ...EMG_OK,
    },
  },
  {
    id: "BIAS-05",
    description: "CONTROL anti-regresión: todos clínicos yes/no + EMG compatible → sigue siendo Nivel 2",
    expectedLevel: 2,
    form: {
      ...CLINICAL_OK,
      csf_done: "no",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "unknown",
      ...EMG_OK,
    },
  },
  {
    id: "BIAS-06",
    description: "CONTROL anti-regresión: todos clínicos yes/no, sin paraclínico → sigue siendo Nivel 3",
    expectedLevel: 3,
    form: {
      ...CLINICAL_OK,
      ...NO_PARACLINICAL,
    },
  },
];

// ── Casos de consistencia (deben ser bloqueados antes de clasificar) ───────────
const CONSISTENCY_CASES: (Case & { expectedBlocked: boolean })[] = [
  {
    id: "C-01",
    description: "DEBE BLOQUEAR: csf_done=no pero csf_protein_elevated=yes",
    expectedBlocked: true,
    form: {
      ...CLINICAL_OK,
      csf_done: "no",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "unknown",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "C-02",
    description: "DEBE BLOQUEAR: csf_done=no pero csf_wbc_lt_50=no",
    expectedBlocked: true,
    form: {
      ...CLINICAL_OK,
      csf_done: "no",
      csf_protein_elevated: "unknown",
      csf_wbc_lt_50: "no",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
  {
    id: "C-03",
    description: "DEBE BLOQUEAR: ncs_emg_done=no pero ncs_emg_compatible_gbs=yes",
    expectedBlocked: true,
    form: {
      ...CLINICAL_OK,
      ...NO_PARACLINICAL,
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "yes",
    },
  },
  {
    id: "C-04",
    description: "CONTROL: csf_done=no + sub-campos unknown → consistente, no debe bloquear",
    expectedBlocked: false,
    form: {
      ...CLINICAL_OK,
      ...NO_PARACLINICAL,
    },
  },
  {
    id: "C-05",
    description: "CONTROL: csf_done=yes + protein=yes → consistente, no debe bloquear",
    expectedBlocked: false,
    form: {
      ...CLINICAL_OK,
      csf_done: "yes",
      csf_protein_elevated: "yes",
      csf_wbc_lt_50: "yes",
      ncs_emg_done: "no",
      ncs_emg_compatible_gbs: "unknown",
    },
  },
];

describe("Clasificación Brighton", () => {
  for (const { id, description, form, expectedLevel } of TEST_CASES) {
    test(id + " · " + description, () => {
      const result = classifyBrighton(form);
      // Una clasificación bloqueada también devuelve 4 como nivel técnico.
      expect(result.blocked).not.toBe(true);
      expect(result.level).toBe(expectedLevel);
    });
  }
});

describe("Consistencia antes de clasificar", () => {
  for (const { id, description, form, expectedBlocked } of CONSISTENCY_CASES) {
    test(id + " · " + description, () => {
      const violations = validateConsistency(form);
      const result = classifyBrighton(form);
      expect(violations.length > 0).toBe(expectedBlocked);
      expect(result.blocked === true).toBe(expectedBlocked);
      expect(result.blocking_inconsistencies ?? []).toEqual(violations);
    });
  }
});
