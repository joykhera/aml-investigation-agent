// Records real agent runs against the mock bank.
// Usage: pnpm record [scenarioId ...] [--models a,b,c] [--runs N] [--concurrency N] [--budget USD] [--skip-existing]
import { existsSync, writeFileSync, readdirSync, readFileSync, mkdirSync } from "node:fs";
import { scenarios } from "../src/bank/world";
import { configFromEnv } from "../src/agent/llm";
import { investigate } from "../src/agent/run";
import { evaluate } from "../src/eval/expectations";

const argv = process.argv.slice(2);
const flag = (n: string) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const runs = Number(flag("--runs") ?? 3);
const conc = Number(flag("--concurrency") ?? 2); // small on purpose: shared gateways have quotas
const budget = Number(flag("--budget") ?? 30); // hard stop in USD, from the gateway's reported cost
const models = (flag("--models") ?? process.env.LLM_MODEL ?? "anthropic/claude-sonnet-5.5").split(",");
const flagValues = new Set(["--runs", "--concurrency", "--budget", "--models"].map((f) => flag(f)));
const ids = argv.filter((a) => !a.startsWith("--") && !flagValues.has(a));
const todo = scenarios.filter((s) => !ids.length || ids.includes(s.id));

export const slug = (m: string) => m.replace(/[^a-z0-9.]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
const file = (m: string, s: string, i: number) => `public/runs/${slug(m)}__${s}-${i}.json`;

let spent = 0;
async function one(model: string, s: (typeof scenarios)[number], i: number) {
  const tag = `[${model} ${s.id}#${i}]`;
  const rec = await investigate(configFromEnv(model), s, i, (m) => console.log(`${tag} ${m}`));
  spent += rec.cost_usd ?? 0;
  const ev = evaluate(rec);
  writeFileSync(file(model, s.id, i), JSON.stringify(rec));
  console.log(`${tag} DONE ${rec.case_file?.disposition ?? rec.error} in ${(rec.duration_ms / 1000).toFixed(0)}s, $${(rec.cost_usd ?? 0).toFixed(3)} ` +
    `(total $${spent.toFixed(2)}), ${ev.filter((e) => e.pass).length}/${ev.length}: ${ev.filter((e) => !e.pass).map((e) => e.id).join(",") || "all pass"}`);
}

mkdirSync("public/runs", { recursive: true });
// Interleave models so a budget stop leaves every model with comparable coverage.
const jobs = todo.flatMap((s) => Array.from({ length: runs }, (_, i) => models.map((model) => ({ model, s, i }))).flat())
  .sort((a, b) => a.i - b.i)
  .filter(({ model, s, i }) => !(argv.includes("--skip-existing") && existsSync(file(model, s.id, i))));
console.log(`${jobs.length} runs queued, budget $${budget}`);
async function worker() {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    if (spent >= budget) { console.log(`Budget reached ($${spent.toFixed(2)}). Stopping.`); return; }
    await one(j.model, j.s, j.i).catch((e) => console.error(`[${j.model} ${j.s.id}#${j.i}] FAILED`, String(e).slice(0, 300)));
  }
}
await Promise.all(Array.from({ length: conc }, worker));

const index = readdirSync("public/runs").filter((f) => f.endsWith(".json") && f !== "index.json").sort()
  .map((f) => {
    const r = JSON.parse(readFileSync(`public/runs/${f}`, "utf8"));
    return { file: f, scenario_id: r.scenario_id, run_index: r.run_index, model: r.model_requested ?? r.model };
  });
writeFileSync("public/runs/index.json", JSON.stringify(index, null, 1));
console.log(`Spent $${spent.toFixed(2)}. Index has ${index.length} runs.`);
