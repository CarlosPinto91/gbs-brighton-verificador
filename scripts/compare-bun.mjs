// Ejecutar desde la raíz después de instalar ambas revisiones con npm ci.
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";

if (!process.argv[2]) throw new Error("Uso: node scripts/compare-bun.mjs ../anterior");
const before = resolve(process.argv[2]);
const after = process.cwd();
const rounds = 11;
const read = (dir, file) => readFileSync(join(dir, file), "utf8");
const count = (dir) => Object.keys(JSON.parse(read(dir, "package-lock.json")).packages).length - 1;

// El script antiguo contactaba localhost:3000 tras el resumen. Aislar la parte
// determinística evita llamadas al modelo e impide atribuir la espera de red a Node.
const original = read(before, "test_brighton.mjs");
const cut = original.indexOf("// ── Test E2E:");
if (cut < 0 || original.slice(0, cut).includes("await fetch(`${BASE_URL}/api/extract")) {
  throw new Error("Se requiere la versión de referencia e435228.");
}
const offline = join(before, `brighton-offline-${process.pid}.mjs`);
const node = process.execPath;
const oldResult = /50 pasados\s*·\s*0 fallidos/;
const commands = [
  ["Node · pruebas anteriores", before, [node, offline], oldResult],
  ["Bun · mismo JS anterior", before, ["bun", offline], oldResult],
  ["Bun · pruebas del motor real", after, ["bun", "test", "./tests/brighton.test.ts"], /50 pass\s+0 fail/],
  [
    "tsc · código anterior",
    before,
    [node, "node_modules/typescript/bin/tsc", "--noEmit", "--incremental", "false"],
  ],
  ["bun check · código anterior", before, ["bun", "check", "--incremental", "false"]],
  ["bun check · código migrado", after, ["bun", "check", "--incremental", "false"]],
  ["bun lint", after, ["bun", "lint", "--max-warnings", "0"]],
  ["bun fmt --check", after, ["bun", "fmt", "--check"]],
  ["bun run verify · incremental", after, ["bun", "run", "verify"]],
];

const samples = new Map(commands.map(([name]) => [name, []]));
writeFileSync(offline, original.slice(0, cut), { flag: "wx" });
try {
  // Calentar una vez y alternar el orden. El reloj incluye el arranque de cada proceso.
  for (let i = 0; i <= rounds; i++) {
    for (const [name, cwd, [bin, ...args], expected] of i % 2 ? commands : [...commands].reverse()) {
      const start = performance.now();
      const run = spawnSync(bin, args, { cwd, encoding: "utf8", timeout: 60_000 });
      const ms = performance.now() - start;
      if (run.error) throw run.error;
      const output = stripVTControlCharacters(run.stdout + run.stderr);
      if (run.status !== 0 || (expected && !expected.test(output))) throw new Error(name + "\n" + output);
      if (i > 0) samples.get(name).push(ms);
    }
  }
} finally {
  unlinkSync(offline);
}

const report = [
  "## Comparación de herramientas",
  "",
  `Node ${process.version} · Bun ${spawnSync("bun", ["--version"], { encoding: "utf8" }).stdout.trim()} · ${process.platform}/${process.arch}`,
  `\nPaquetes en el lockfile sin la raíz, de ${count(before)} a ${count(after)}.`,
  `\nMediana de ${rounds} ejecuciones tras un calentamiento, sin servidor ni proveedores de IA.`,
  "",
  "| Tarea | Mediana (ms) | Mínimo (ms) | Máximo (ms) |",
  "| --- | ---: | ---: | ---: |",
];
for (const [name, times] of samples) {
  times.sort((a, b) => a - b);
  report.push(
    `| ${name} | ${times[Math.floor(rounds / 2)].toFixed(1)} | ${times[0].toFixed(1)} | ${times.at(-1).toFixed(1)} |`,
  );
}
console.log(report.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.join("\n") + "\n");
