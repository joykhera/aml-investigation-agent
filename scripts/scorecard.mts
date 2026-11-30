// Builds public/runs/scorecard.json from every recorded run. Usage: pnpm scorecard
import { readFileSync, writeFileSync } from "node:fs";
import type { RunRecord } from "../src/agent/run";
import { evaluate } from "../src/eval/expectations";
import { TRAPS, agentLabel, agentVia, type Scorecard } from "../src/eval/traps";

const index: { file: string; model?: string }[] = JSON.parse(readFileSync("public/runs/index.json", "utf8"));
const runs = index.filter((x) => x.model?.includes(":")).map((x) => JSON.parse(readFileSync(`public/runs/${x.file}`, "utf8")) as RunRecord);
const ORDER = ["claude:opus", "claude:sonnet", "claude:haiku", "agy:gemini-4-neon-medium", "agy:gemini-3.8-flash-medium", "codex:gpt-6-astra", "codex:gpt-6-luna"];
const agentIds = [...new Set(runs.map((r) => r.model_requested!))].sort((a, b) => {
  const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
});
const results = runs.map((r) => ({ agent: r.model_requested!, scenario: r.scenario_id, run: r.run_index, checks: evaluate(r) }));

const card: Scorecard = {
  agents: agentIds.map((id) => ({
    id, label: agentLabel(id), via: agentVia(id), model: runs.find((r) => r.model_requested === id)!.model,
    runs: runs.filter((r) => r.model_requested === id).length,
  })),
  traps: TRAPS.map((t) => ({
    id: t.id, label: t.label, why: t.why,
    cells: Object.fromEntries(agentIds.map((a) => {
      let pass = 0, total = 0;
      const fails: { scenario: string; run: number }[] = [];
      for (const r of results.filter((x) => x.agent === a)) {
        for (const [sc, ck] of t.checks) {
          if (sc !== "*" && sc !== r.scenario) continue;
          const c = r.checks.find((x) => x.id === ck);
          if (!c) continue;
          total++;
          if (c.pass) pass++;
          else fails.push({ scenario: r.scenario, run: r.run });
        }
      }
      fails.sort((x, y) => x.run - y.run);
      return [a, { pass, total, fails }];
    })),
  })),
  generated: new Date().toISOString(),
};
writeFileSync("public/runs/scorecard.json", JSON.stringify(card, null, 1));
for (const t of card.traps) console.log(t.label.padEnd(48), agentIds.map((a) => `${t.cells[a].pass}/${t.cells[a].total}`.padStart(6)).join(" "));
