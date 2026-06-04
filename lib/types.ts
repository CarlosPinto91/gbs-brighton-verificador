/**
 * lib/types.ts
 * Tipos centrales para el sistema de verificación Brighton SGB.
 * NO modificar estructura de datos sin actualizar el motor Brighton.
 */

// Tipo ternario canónico para todas las variables Brighton
export type Ternary = "yes" | "no" | "unknown";

// Esquema de datos del formulario Brighton
export interface GBSBrightonForm {
  // === Criterios clínicos ===
  limb_weakness_present: Ternary;         // C1: Debilidad en miembros
  weakness_bilateral: Ternary;             // C2: Bilateralidad
  weakness_flaccid: Ternary;              // C3: Flacidez
  reflexes_decreased_absent_in_weak_limbs: Ternary; // C4: Reflejos disminuidos/ausentes
  monophasic_course: Ternary;             // C5: Curso monofásico
  nadir_12h_to_28d: Ternary;             // C6: Nadir entre 12h y 28 días

  // === Diagnóstico alternativo ===
  alternative_diagnosis_present: Ternary; // D1: Diagnóstico alternativo presente

  // === LCR (Líquido Cefalorraquídeo) ===
  csf_done: Ternary;                      // L1: LCR realizado
  csf_protein_elevated: Ternary;          // L2: Proteína elevada
  csf_wbc_lt_50: Ternary;               // L3: Leucocitos <50

  // === Neuroconducción / EMG ===
  ncs_emg_done: Ternary;                 // N1: NCS/EMG realizado
  ncs_emg_compatible_gbs: Ternary;       // N2: Compatible con SGB
}

// Nivel Brighton (1 = mayor certeza, 5 = NO caso)
export type BrightonLevel = 1 | 2 | 3 | 4 | 5;

// Resultado del motor Brighton
export interface BrightonResult {
  level: BrightonLevel;
  label: string;
  description: string;
  criteria_met: string[];
  criteria_missing: string[];
  exclusion_reasons: string[];
  clinical_support: string;
  timestamp: string;
  form: GBSBrightonForm;
  /** Si true, la clasificación fue bloqueada por inconsistencias de datos */
  blocked?: true;
  /** Lista de inconsistencias que impidieron la clasificación */
  blocking_inconsistencies?: string[];
}

// Variable Brighton con evidencia textual (output del LLM)
export interface ExtractedVariable {
  variable: keyof GBSBrightonForm;
  value: Ternary;
  evidence: string;
  confidence: number; // 0-1
  contradiction_note?: string;
}

// Resultado de extracción LLM completo
export interface LLMExtractionResult {
  variables: ExtractedVariable[];
  raw_text: string;
  model_used: string;
  extraction_timestamp: string;
}

// Resultado del chatbot (extracción + Brighton)
export interface ChatbotAnalysisResult {
  extraction: LLMExtractionResult;
  form: GBSBrightonForm;
  brighton: BrightonResult;
  completeness: CompletenessReport;
}

// Reporte de completitud
export interface CompletenessReport {
  missing_variables: string[];
  inconsistencies: string[];
  critical_missing: string[];
  completeness_score: number; // 0-100
}

// Labels legibles para las variables
export const VARIABLE_LABELS: Record<keyof GBSBrightonForm, string> = {
  limb_weakness_present: "Debilidad en miembros",
  weakness_bilateral: "Bilateralidad de la debilidad",
  weakness_flaccid: "Debilidad flácida",
  reflexes_decreased_absent_in_weak_limbs: "Reflejos disminuidos o ausentes en miembros débiles",
  monophasic_course: "Curso monofásico",
  nadir_12h_to_28d: "Nadir entre 12h y 28 días",
  alternative_diagnosis_present: "Diagnóstico alternativo presente",
  csf_done: "LCR realizado",
  csf_protein_elevated: "Proteína en LCR elevada",
  csf_wbc_lt_50: "Leucocitos en LCR <50/mm³",
  ncs_emg_done: "Neuroconducción/EMG realizado",
  ncs_emg_compatible_gbs: "NCS/EMG compatible con SGB",
};
