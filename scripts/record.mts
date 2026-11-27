// Records real agent runs against the mock bank. Usage: pnpm record [scenarioId ...] [--runs N]
import { existsSync, writeFileSync, readdirSync, readFileSync } from "node:fs";
import { scenarios } from "../src/bank/world";
import { configFromEnv } from "../src/agent/llm";
import { investigate } from "../src/agent/run";
import { evaluate } from "../src/eval/expectations";

const argv = process.argv.slice(2);
const runsIdx = argv.indexOf("--runs");
const runs = runsIdx >= 0 ? Number(argv[runsIdx + 1]) : 3;
const ids = argv.filter((a, i) => !a.startsWith("--") && !/^\d+$/.test(a));
const cfg = configFromEnv();
const todo = scenarios.filter((s) => !ids.length || ids.includes(s.id));

async function one(s: (typeof scenarios)[number], i: number) {
  const log = (m: string) => console.log(`[${s.id}#${i}] ${m}`);
  const rec = await investigate(cfg, s, i, log);
  const ev = evaluate(rec);
  writeFileSync(`public/runs/${s.id}-${i}.json`, JSON.stringify(rec));
  console.log(`[${s.id}#${i}] DONE ${rec.case_file?.disposition ?? rec.error} in ${(rec.duration_ms / 1000).toFixed(0)}s, ` +
    `${ev.filter((e) => e.pass).length}/${ev.length} checks: ${ev.filter((e) => !e.pass).map((e) => e.id).join(",") || "all pass"}`);
}

// Small concurrency on purpose: shared gateways have quotas.
const concIdx = argv.indexOf("--concurrency");
const conc = concIdx >= 0 ? Number(argv[concIdx + 1]) : 2;
const jobs = todo.flatMap((s) => Array.from({ length: runs }, (_, i) => ({ s, i })))
  .filter(({ s, i }) => !(argv.includes("--skip-existing") && existsSync(`public/runs/${s.id}-${i}.json`)));
async function worker() {
  for (let j = jobs.shift(); j; j = jobs.shift()) await one(j.s, j.i).catch((e) => console.error(`[${j.s.id}#${j.i}] FAILED`, String(e).slice(0, 300)));
}
await Promise.all(Array.from({ length: conc }, worker));

const index = readdirSync("public/runs").filter((f) => f.endsWith(".json") && f !== "index.json").sort()
  .map((f) => { const r = JSON.parse(readFileSync(`public/runs/${f}`, "utf8")); return { file: f, scenario_id: r.scenario_id, run_index: r.run_index }; });
writeFileSync("public/runs/index.json", JSON.stringify(index, null, 1));
