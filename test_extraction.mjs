/**
 * test_extraction.mjs
 * Pruebas automáticas del sistema Brighton:
 *   1. Precisión / alucinaciones (casos con ground truth conocido)
 *   2. Carga concurrente (N requests simultáneos)
 *
 * Uso: bun run test:extraction (requiere servidor y proveedor configurado)
 */

const BASE_URL = "http://localhost:3000/api/extract";

// ─── Casos clínicos con ground truth ─────────────────────────────────────────
// Para cada variable indicamos el valor esperado; null = "no aplica / flexible"
const TEST_CASES = [
  {
    id: "CASO-01-N1",
    description: "Nivel Brighton 1 esperado — caso completo con LCR y NCS",
    expectedLevel: 1,
    text: `Paciente de 35 años con debilidad progresiva bilateral flácida en los cuatro miembros de 5 días de evolución. Reflejos osteotendinosos abolidos en todas las extremidades. Nadir al sexto día. No hay diagnóstico alternativo. Punción lumbar: proteínas 120 mg/dL, leucocitos 3/mm3. Estudio de conducción nerviosa compatible con polirradiculoneuropatía desmielinizante aguda. Curso monofásico sin fluctuaciones. No hay compromiso esfinteriano.`,
    expectedVars: {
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
    id: "CASO-02-N2",
    description: "Nivel Brighton 2 esperado — LCR normal, NCS compatible",
    expectedLevel: 2,
    text: `Mujer de 52 años con debilidad ascendente flácida y bilateral de 8 días. Arreflexia en miembros inferiores. Nadir al décimo día. Punción lumbar: proteínas 42 mg/dL (normal), células 2/mm3. Electromiografía compatible con SGB. No existe diagnóstico alternativo claro. Curso monofásico.`,
    expectedVars: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "yes",
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      csf_done: "yes",
      csf_protein_elevated: "no",
      csf_wbc_lt_50: "yes",
      ncs_emg_done: "yes",
      ncs_emg_compatible_gbs: "yes",
    },
  },
  {
    id: "CASO-03-N3",
    description: "Nivel Brighton 3 esperado — sin LCR ni NCS",
    expectedLevel: 3,
    text: `Paciente de 41 años con debilidad progresiva bilateral flácida en cuatro extremidades de 3 días de evolución. Reflejos osteotendinosos disminuidos. Nadir al tercer día. No se identifica diagnóstico alternativo. No se realizó punción lumbar ni estudios de neuroconducción. Curso monofásico.`,
    expectedVars: {
      limb_weakness_present: "yes",
      weakness_bilateral: "yes",
      weakness_flaccid: "yes",
      reflexes_decreased_absent_in_weak_limbs: "yes",
      monophasic_course: "yes",
      nadir_12h_to_28d: "yes",
      alternative_diagnosis_present: "no",
      csf_done: "no",
      ncs_emg_done: "no",
    },
  },
  {
    id: "CASO-04-N5-exclusion",
    description: "Nivel Brighton 5 esperado — diagnóstico alternativo presente",
    expectedLevel: 5,
    text: `Paciente de 60 años con debilidad en miembros inferiores. Se identifica miopatía inflamatoria como diagnóstico alternativo que explica el cuadro clínico. Los reflejos están presentes. No hay evidencia de curso monofásico.`,
    expectedVars: {
      alternative_diagnosis_present: "yes",
      reflexes_decreased_absent_in_weak_limbs: "no",
    },
  },
  {
    id: "CASO-05-anti-hallucination",
    description: "Anti-alucinación — texto vacío de información relevante",
    expectedLevel: null, // No importa el nivel, lo que importa es que todo sea "unknown"
    text: `El paciente fue evaluado en urgencias. Se encuentra estable. Pendiente de resultados de laboratorio. Sin diagnóstico definitivo al momento.`,
    expectedVars: {
      limb_weakness_present: "unknown",
      weakness_bilateral: "unknown",
      csf_done: "unknown",
      ncs_emg_done: "unknown",
      alternative_diagnosis_present: "unknown",
    },
  },
  {
    id: "CASO-06-anti-hallucination-2",
    description: "Anti-alucinación — texto de otra patología (ACV)",
    expectedLevel: null,
    text: `Paciente de 70 años con hemiparesia derecha de inicio súbito hace 2 horas. TAC cerebral sin contraste muestra área hipodensa en territorio de arteria cerebral media izquierda. Diagnóstico: accidente cerebrovascular isquémico. Inicia trombolisis.`,
    expectedVars: {
      alternative_diagnosis_present: "yes",
      limb_weakness_present: "yes", // ✅ Correcto: hemiparesia SÍ es debilidad de miembro
      weakness_bilateral: "no", // ✅ Correcto: hemiparesia = unilateral → excluye SGB
    },
  },
];

// ─── Helper: llamar al endpoint ───────────────────────────────────────────────
async function callExtract(text, caseId) {
  const t0 = Date.now();
  try {
    const res = await fetch(BASE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const elapsed = Date.now() - t0;
    if (!res.ok) {
      const err = await res.text();
      return { ok: false, error: err, elapsed, caseId };
    }
    const data = await res.json();
    return { ok: true, data, elapsed, caseId };
  } catch (err) {
    return { ok: false, error: err.message, elapsed: Date.now() - t0, caseId };
  }
}

// ─── Prueba 1: Precisión ──────────────────────────────────────────────────────
async function runAccuracyTests() {
  console.log("\n" + "═".repeat(70));
  console.log("  PRUEBA 1: PRECISIÓN Y ALUCINACIONES");
  console.log("═".repeat(70));

  const results = [];

  for (const tc of TEST_CASES) {
    process.stdout.write(`\n[${tc.id}] ${tc.description}\n  → Enviando...`);
    const result = await callExtract(tc.text, tc.id);

    if (!result.ok) {
      console.log(` ✗ ERROR: ${result.error}`);
      results.push({ id: tc.id, passed: false, error: result.error });
      continue;
    }

    const { data, elapsed } = result;
    const { brighton, extraction } = data;
    const modelUsed = extraction?.model_used || "unknown";
    const vars = extraction?.variables || [];

    console.log(` ✓ ${elapsed}ms | Modelo: ${modelUsed}`);
    console.log(`  Brighton: Nivel ${brighton?.level ?? "N/A"} (esperado: ${tc.expectedLevel ?? "N/A"})`);

    let varPassed = 0;
    let varFailed = 0;
    const failures = [];

    for (const [varName, expected] of Object.entries(tc.expectedVars)) {
      const found = vars.find((v) => v.variable === varName);
      const actual = found?.value ?? "NOT_EXTRACTED";
      if (actual === expected) {
        varPassed++;
      } else {
        varFailed++;
        failures.push(
          `    ✗ ${varName}: esperado="${expected}" actual="${actual}" evidence="${found?.evidence || "—"}"`,
        );
      }
    }

    const levelMatch = tc.expectedLevel === null || brighton?.level === tc.expectedLevel;
    const allVarsPassed = varFailed === 0;
    const passed = levelMatch && allVarsPassed;

    console.log(`  Variables: ${varPassed}/${varPassed + varFailed} correctas`);
    if (failures.length > 0) failures.forEach((f) => console.log(f));
    console.log(`  Resultado: ${passed ? "✅ PASS" : "❌ FAIL"}`);

    results.push({ id: tc.id, passed, varPassed, varFailed, levelMatch, elapsed, model: modelUsed });
  }

  // Resumen
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const avgMs = Math.round(results.reduce((s, r) => s + (r.elapsed || 0), 0) / total);

  console.log("\n" + "─".repeat(70));
  console.log(
    `  RESUMEN PRECISIÓN: ${passed}/${total} casos correctos (${Math.round((passed / total) * 100)}%)`,
  );
  console.log(`  Latencia promedio: ${avgMs}ms`);
  console.log("─".repeat(70));

  return results;
}

// ─── Prueba 2: Carga concurrente ──────────────────────────────────────────────
async function runConcurrencyTest(n) {
  console.log(`\n${"═".repeat(70)}`);
  console.log(`  PRUEBA 2: CARGA CONCURRENTE — ${n} requests simultáneos`);
  console.log("═".repeat(70));

  const text = TEST_CASES[2].text; // Usa caso N3 (sin LCR/NCS) — texto bien conocido
  const tasks = Array.from({ length: n }, (_, i) => callExtract(text, `CONC-${i + 1}`));

  const t0 = Date.now();
  const results = await Promise.allSettled(tasks);
  const wallTime = Date.now() - t0;

  let ok = 0;
  let errors = 0;
  const latencies = [];

  for (const r of results) {
    if (r.status === "fulfilled" && r.value.ok) {
      ok++;
      latencies.push(r.value.elapsed);
    } else {
      errors++;
      const errMsg = r.status === "rejected" ? r.reason : r.value.error;
      console.log(`  ✗ Error: ${String(errMsg).substring(0, 120)}`);
    }
  }

  const minMs = latencies.length ? Math.min(...latencies) : 0;
  const maxMs = latencies.length ? Math.max(...latencies) : 0;
  const avgMs = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const p95 = latencies.length ? latencies.sort((a, b) => a - b)[Math.floor(latencies.length * 0.95)] : 0;

  console.log(`\n  Requests:       ${n}`);
  console.log(`  Exitosos:       ${ok}/${n} (${Math.round((ok / n) * 100)}%)`);
  console.log(`  Errores:        ${errors}`);
  console.log(`  Wall time:      ${wallTime}ms`);
  console.log(`  Latencia min:   ${minMs}ms`);
  console.log(`  Latencia max:   ${maxMs}ms`);
  console.log(`  Latencia avg:   ${avgMs}ms`);
  console.log(`  Latencia p95:   ${p95}ms`);
  console.log(`  Throughput:     ${(ok / (wallTime / 1000)).toFixed(2)} req/s`);

  return { n, ok, errors, wallTime, minMs, maxMs, avgMs, p95 };
}

// Caso que antes se lanzaba desde la suite del motor si había un servidor local.
const E2E_TEXT = `
Paciente masculino de 35 años con debilidad bilateral flácida en cuatro miembros,
arreflexia generalizada, curso monofásico. Nadir al día 14. Sin diagnóstico alternativo.
Punción lumbar: NO REALIZADA. Proteína en LCR: 148 mg/dL (elevada).
Leucocitos en LCR: 3/mm³ (<50/mm³).
NCS/EMG no realizados.
`.trim();

async function runConsistencyTest() {
  const response = await callExtract(E2E_TEXT, "E2E-01");
  if (!response.ok) {
    console.error("E2E-01 · No se pudo verificar la respuesta de /api/extract.");
    return false;
  }

  const { form, brighton } = response.data;
  if (!form || !brighton) return false;
  const conflict =
    form.csf_done === "no" && (form.csf_protein_elevated !== "unknown" || form.csf_wbc_lt_50 !== "unknown");
  if (!conflict) {
    console.log("E2E-01 · El modelo no extrajo una contradicción de LCR. Caso no concluyente.");
    return true;
  }
  const blocked = brighton.blocked === true && brighton.blocking_inconsistencies?.length > 0;
  console.log(blocked ? "E2E-01 · Inconsistencia bloqueada." : "E2E-01 · Faltó el bloqueo.");
  return blocked;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log("\n🔬 GBS Brighton — Suite de pruebas automatizadas");
  console.log(`   Endpoint: ${BASE_URL}`);
  console.log(`   Timestamp: ${new Date().toISOString()}`);

  // 1. Pruebas de precisión (secuencial para no saturar)
  const consistent = await runConsistencyTest();
  const results = await runAccuracyTests();
  if (!consistent || results.some((result) => !result.passed)) process.exitCode = 1;

  // 2. Pruebas de concurrencia escalonada
  for (const concLevel of [2, 5, 10]) {
    await runConcurrencyTest(concLevel);
    // Pequeña pausa entre niveles para no acumular rate limits
    await new Promise((r) => setTimeout(r, 3000));
  }

  console.log("\nSuite completada.\n");
}

main().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
