// The mock bank as a stdio MCP server, so any agent CLI (Claude Code, Codex, ...) can investigate through the same tools.
// Env: SCENARIO_ID, RUN_INDEX, RUN_LOG (path; the RunRecord is rewritten there after every call).
// Hand-rolled JSON-RPC over newline-delimited stdio: initialize, tools/list, tools/call, ping.
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Bank } from "../src/bank/api";
import { scenarios } from "../src/bank/world";
import { TOOL_DEFS, callTool } from "../src/agent/tools";
import type { CaseFile } from "../src/agent/casefile";
import type { RunRecord } from "../src/agent/run";
import { verify } from "../src/verify/verify";

const scenario = scenarios.find((s) => s.id === process.env.SCENARIO_ID);
if (!scenario) throw new Error(`unknown SCENARIO_ID ${process.env.SCENARIO_ID}`);
const LOG = process.env.RUN_LOG!;
const bank = new Bank(scenario.offline);
const t0 = Date.now();
const rec: RunRecord = {
  scenario_id: scenario.id, run_index: Number(process.env.RUN_INDEX ?? 0), model: "", started_at: new Date().toISOString(), duration_ms: 0,
  llm_calls: 0, tokens: { prompt: 0, completion: 0 }, offline: scenario.offline, steps: [], seen: {}, case_file: null,
};
let revisions = 0;
const save = () => {
  rec.duration_ms = Date.now() - t0;
  writeFileSync(LOG, JSON.stringify(rec));
};
save();

const REASON = {
  type: "string",
  description: "One short sentence: your current hypothesis and what you expect this call to show. Shown to the human reviewer.",
};
const TOOLS = TOOL_DEFS.map((t) => {
  const p = t.function.parameters as { type: string; properties: Record<string, unknown>; required?: string[] };
  if (t.function.name === "submit_case_file") return { name: t.function.name, description: t.function.description, inputSchema: p };
  return {
    name: t.function.name,
    description: t.function.description,
    inputSchema: { ...p, properties: { reason: REASON, ...p.properties }, required: ["reason", ...(p.required ?? [])] },
  };
});

const ARRAYS = ["timeline", "red_flags", "mitigating_factors", "contradictions", "data_quality_issues", "missing_evidence", "security_notes", "next_steps"] as const;
const REQUIRED: (keyof CaseFile)[] = ["summary", "subject", "claims", "disposition", "disposition_rationale"];

function submit(raw: Record<string, unknown>): string {
  // Some CLIs pass nested objects as JSON strings; accept both.
  const cf = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => {
      if (typeof v === "string" && /^[[{]/.test(v.trim())) {
        try {
          return [k, JSON.parse(v)];
        } catch {}
      }
      return [k, v];
    }),
  ) as unknown as CaseFile;
  const missing = REQUIRED.filter((k) => cf[k] === undefined);
  if (missing.length) return JSON.stringify({ error: `case file missing fields: ${missing.join(", ")}` });
  for (const k of ARRAYS) (cf as unknown as Record<string, unknown>)[k] ??= [];
  const v = verify(cf, rec.seen);
  const failures = [
    ...v.claims.filter((c) => c.status === "fail").map((c) => `${c.id}: ${c.reason}`),
    ...v.danglingRefs.map((d) => `${d.section} references ${d.ref}, which is not a claim`),
  ];
  rec.steps.push({ t_ms: Date.now() - t0, kind: "verify", verification: { passed: v.passed, failed: v.failed, warned: v.warned, failures } });
  if (!v.ok && revisions === 0 && !rec.case_file) {
    revisions++;
    rec.first_submission = cf;
    rec.first_verification = v;
    save();
    return JSON.stringify({
      status: "rejected by automated verifier",
      failures,
      instruction: "Fix or remove these claims (you may retrieve records again), keep everything else, and call submit_case_file once more.",
    });
  }
  rec.case_file = cf;
  save();
  return JSON.stringify({ status: "accepted", message: "Case file recorded. The investigation is complete. Stop now." });
}

function call(name: string, args: Record<string, unknown>): string {
  if (rec.case_file) return JSON.stringify({ error: "The case file was already accepted. Stop now." });
  if (name === "submit_case_file") return submit(args);
  const { reason, ...rest } = args as Record<string, string>;
  if (reason) rec.steps.push({ t_ms: Date.now() - t0, kind: "note", note: String(reason) });
  const out = callTool(bank, name, rest);
  for (const r of out.records) {
    const s = (rec.seen[r.id] ??= { system: out.system, views: [] });
    if (!s.views.includes(r.view)) s.views.push(r.view);
  }
  rec.steps.push({
    t_ms: Date.now() - t0, kind: "call", tool: name, args: rest, system: out.system, ok: out.ok, status: out.status,
    record_ids: out.records.map((x) => x.id), content: out.content,
  });
  save();
  return out.content;
}

const send = (m: unknown) => process.stdout.write(JSON.stringify(m) + "\n");
createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let msg: { id?: number | string; method?: string; params?: Record<string, unknown> };
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = msg;
  if (id === undefined) return; // notification
  if (method === "initialize") {
    send({
      jsonrpc: "2.0", id,
      result: { protocolVersion: (params?.protocolVersion as string) ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "bank", version: "1.0.0" } },
    });
  } else if (method === "tools/list") {
    send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  } else if (method === "tools/call") {
    const name = params?.name as string;
    let text: string;
    try {
      text = call(name, (params?.arguments as Record<string, unknown>) ?? {});
    } catch (e) {
      text = JSON.stringify({ error: String(e) });
    }
    send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError: /^\{"error"/.test(text) } });
  } else if (method === "ping") {
    send({ jsonrpc: "2.0", id, result: {} });
  } else {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } });
  }
});
