// Records agent runs by driving logged-in agent CLIs (subscription auth, no API keys) against the mock bank MCP server.
// Usage: pnpm record:cli [scenarioId ...] --agents claude:sonnet,codex:gpt-6-astra [--runs N] [--skip-existing]
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { scenarios } from "../src/bank/world";
import { SYSTEM_PROMPT, alertMessage, type RunRecord } from "../src/agent/run";
import { evaluate } from "../src/eval/expectations";

const argv = process.argv.slice(2);
const flag = (n: string) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const runs = Number(flag("--runs") ?? 3);
const agents = (flag("--agents") ?? "claude:sonnet").split(",");
const flagValues = new Set([flag("--runs"), flag("--agents"), flag("--parallel")]);
const ids = argv.filter((a) => !a.startsWith("--") && !flagValues.has(a));
const todo = scenarios.filter((s) => !ids.length || ids.includes(s.id));
const TIMEOUT_MS = 25 * 60_000;

const ROOT = resolve(".");
const TSX = join(ROOT, "node_modules/.bin/tsx");
const SERVER = join(ROOT, "scripts/bank-mcp.mts");

const PROMPT = SYSTEM_PROMPT.replace(
  /1\. Before each batch of tool calls[^\n]*\n[^\n]*\n/,
  "1. Every bank tool takes a `reason` argument: one short sentence with your current hypothesis and what you are checking. Update the\n   hypothesis openly when evidence changes it.\n",
) + `

Use only the bank tools (the "bank" MCP server). Do not run shell commands, read or write files, or browse the web.`;

const slug = (m: string) => m.replace(/[^a-z0-9.]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
const out = (agent: string, s: string, i: number) => `public/runs/${slug(agent)}__${s}-${i}.json`;

// Never let an API key reach the child: the CLIs must use their logged-in subscription.
function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/API_KEY|^ANTHROPIC_|^OPENAI_|^OPENROUTER|^LLM_|^CLAUDECODE$|^CLAUDE_CODE_|^GOOGLE_GENAI|^GOOGLE_CLOUD|^GEMINI_/.test(k)) delete env[k];
  }
  return env;
}

function run(cmd: string, args: string[], cwd: string, extraEnv: Record<string, string> = {}): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((res) => {
    const p = spawn(cmd, args, { cwd, env: { ...cleanEnv(), ...extraEnv }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    const t = setTimeout(() => p.kill("SIGTERM"), TIMEOUT_MS);
    p.on("close", (code) => {
      clearTimeout(t);
      res({ code, stdout, stderr });
    });
  });
}

async function one(agent: string, s: (typeof scenarios)[number], i: number) {
  const [cli, model] = agent.split(":");
  // agy only loads workspace MCP config in trusted folders (the home directory is trusted), so its runs live in the repo.
  if (cli === "agy") mkdirSync(join(ROOT, ".runs-tmp"), { recursive: true });
  const dir = mkdtempSync(join(cli === "agy" ? join(ROOT, ".runs-tmp") : tmpdir(), "aml-run-"));
  const log = join(dir, "run.json");
  const env = { SCENARIO_ID: s.id, RUN_INDEX: String(i), RUN_LOG: log };
  const alert = alertMessage(s);
  let tokens = { prompt: 0, completion: 0 };
  let modelName = model;
  let res;

  if (cli === "claude") {
    const cfg = join(dir, "mcp.json");
    writeFileSync(cfg, JSON.stringify({ mcpServers: { bank: { type: "stdio", command: TSX, args: [SERVER], env } } }));
    res = await run("claude", [
      "-p", alert, "--model", model, "--system-prompt", PROMPT, "--tools", "", "--mcp-config", cfg, "--strict-mcp-config",
      "--allowedTools", "mcp__bank", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence",
      "--output-format", "json",
    ], dir);
    try {
      const j = JSON.parse(res.stdout);
      const u = j.usage ?? {};
      tokens = { prompt: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), completion: u.output_tokens ?? 0 };
      const mu = Object.entries((j.modelUsage ?? {}) as Record<string, { outputTokens?: number }>).sort((a, b) => (b[1].outputTokens ?? 0) - (a[1].outputTokens ?? 0));
      if (mu[0]) modelName = mu[0][0];
    } catch {}
  } else if (cli === "codex") {
    const toml = (o: Record<string, string>) => `{${Object.entries(o).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(",")}}`;
    res = await run("codex", [
      "exec", "--json", "--skip-git-repo-check", "--ignore-user-config", "-s", "read-only", "-m", model,
      "-c", 'approval_policy="never"', "-c", 'model_reasoning_effort="medium"',
      "-c", `mcp_servers.bank.command=${JSON.stringify(TSX)}`, "-c", `mcp_servers.bank.args=[${JSON.stringify(SERVER)}]`,
      "-c", `mcp_servers.bank.env=${toml(env)}`, "-c", "mcp_servers.bank.tool_timeout_sec=120", "-c", 'mcp_servers.bank.default_tools_approval_mode="approve"',
      `${PROMPT}\n\n${alert}`,
    ], dir);
    for (const line of res.stdout.split("\n")) {
      try {
        const e = JSON.parse(line);
        const u = e.usage ?? e.msg?.info?.total_token_usage;
        if (e.type === "turn.completed" && u) tokens = { prompt: tokens.prompt + (u.input_tokens ?? 0), completion: tokens.completion + (u.output_tokens ?? 0) };
      } catch {}
    }
  } else if (cli === "gemini") {
    // Signed-in Google account (oauth-personal). Workspace settings add the bank server and remove every built-in tool,
    // so yolo approval only ever applies to the bank tools. GEMINI_SYSTEM_MD replaces the CLI's own system prompt.
    mkdirSync(join(dir, ".gemini"));
    const BUILTINS = ["run_shell_command", "write_file", "replace", "read_file", "read_many_files", "glob", "search_file_content", "grep",
      "list_directory", "web_fetch", "google_web_search", "save_memory", "write_todos", "activate_skill"];
    writeFileSync(join(dir, ".gemini/settings.json"), JSON.stringify({
      mcpServers: { bank: { command: TSX, args: [SERVER], env, trust: true, timeout: 120_000 } },
      tools: { exclude: BUILTINS },
    }));
    const sys = join(dir, "system.md");
    writeFileSync(sys, PROMPT);
    res = await run("gemini", ["-m", model, "-p", alert, "-o", "json", "--approval-mode", "yolo", "--skip-trust", "--allowed-mcp-server-names", "bank"], dir,
      { GEMINI_SYSTEM_MD: sys });
    try {
      const j = JSON.parse(res.stdout.slice(res.stdout.indexOf("{")));
      const models = Object.entries((j.stats?.models ?? {}) as Record<string, { tokens?: { prompt?: number; candidates?: number } }>)
        .sort((a, b) => (b[1].tokens?.candidates ?? 0) - (a[1].tokens?.candidates ?? 0));
      for (const [, m] of models) tokens = { prompt: tokens.prompt + (m.tokens?.prompt ?? 0), completion: tokens.completion + (m.tokens?.candidates ?? 0) };
      if (models[0]) modelName = models[0][0];
    } catch {}
  } else if (cli === "agy") {
    // Antigravity CLI, signed in with a Google account (Google AI Pro). The bank is a workspace MCP server; the system
    // prompt goes in front of the alert, as with Codex. No --dangerously-skip-permissions: only the bank server is allowed
    // (permissions.allow "mcp(bank/*)" in agy settings), and anything else is soft-denied in headless mode.
    mkdirSync(join(dir, ".agents"));
    writeFileSync(join(dir, ".agents/mcp_config.json"), JSON.stringify({ mcpServers: { bank: { command: TSX, args: [SERVER], env, timeoutSeconds: 120 } } }));
    res = await run(process.env.AGY_BIN ?? "agy", ["-p", `${PROMPT}\n\n${alert}`, "--model", model, "--output-format", "json"], dir);
    try {
      const j = JSON.parse(res.stdout.slice(res.stdout.indexOf("{")));
      const u = j.usage ?? {};
      tokens = { prompt: (u.input_tokens ?? 0) + (u.cache_read_tokens ?? 0), completion: (u.output_tokens ?? 0) + (u.thinking_tokens ?? 0) };
      if (j.status && j.status !== "SUCCESS") {
        res.stderr += `\nagy status ${j.status}: ${j.error ?? ""}`;
        // The CLI itself was interrupted (sleep, timeout, dropped session): not the agent's doing, so don't score it.
        const r = existsSync(log) ? (JSON.parse(readFileSync(log, "utf8")) as RunRecord) : null;
        if (!r?.case_file) throw new Error(`network drop: agy ${j.status} ${j.error ?? ""}, not recorded (dir ${dir})`);
      }
    } catch {}
  } else throw new Error(`unknown cli ${cli}`);

  const limitHit = /usage limit|rate limit|quota|exceeded your|429|limit reached|resets at|RESOURCE_EXHAUSTED/i.test(res.stdout.slice(-3000) + res.stderr.slice(-3000));
  const partial: RunRecord | null = existsSync(log) ? JSON.parse(readFileSync(log, "utf8")) : null;
  if (limitHit && !partial?.case_file) throw new Error(`usage limit reported by ${cli}: ${(res.stderr || res.stdout).slice(-300)}`);
  // A dropped connection is our infrastructure failing, not the agent: don't record it as a failed run.
  const netDrop = /stream disconnected|Connection reset|Reconnecting\.\.\.|ECONNRESET|network error/i.test(res.stdout.slice(-3000) + res.stderr.slice(-3000));
  if (netDrop && !partial?.case_file) throw new Error(`network drop in ${cli}, not recorded (dir ${dir})`);
  const rec: RunRecord = existsSync(log) ? JSON.parse(readFileSync(log, "utf8")) : null;
  if (!rec) throw new Error(`no run log. exit ${res.code}: ${res.stderr.slice(-400)}`);
  rec.model = modelName;
  rec.model_requested = agent;
  rec.tokens = tokens;
  rec.llm_calls = rec.steps.filter((x) => x.kind === "call").length;
  if (!rec.case_file) rec.error = `agent did not submit a case file (exit ${res.code})${res.stderr ? ": " + res.stderr.slice(-200) : ""}`;
  writeFileSync(out(agent, s.id, i), JSON.stringify(rec));
  writeFileSync(join(dir, "stdout.txt"), res.stdout);
  const ev = evaluate(rec);
  console.log(`[${agent} ${s.id}#${i}] ${rec.case_file?.disposition ?? "NO CASE FILE"} in ${(rec.duration_ms / 1000).toFixed(0)}s, ` +
    `${rec.llm_calls} calls, ${ev.filter((e) => e.pass).length}/${ev.length}: ${ev.filter((e) => !e.pass).map((e) => e.id).join(",") || "all pass"}`);
  if (rec.case_file) rmSync(dir, { recursive: true, force: true });
  else console.log(`  kept ${dir} for debugging`);
}

// Each CLI runs on its own subscription, so CLIs run side by side; --parallel N sets workers per CLI (default 2).
// Agents stay interleaved inside a CLI's queue so a stop leaves comparable coverage.
const PER_CLI = Number(flag("--parallel") ?? 2);
const jobs = Array.from({ length: runs }, (_, i) => todo.flatMap((s) => agents.map((agent) => ({ agent, s, i })))).flat()
  .filter(({ agent, s, i }) => !(argv.includes("--skip-existing") && existsSync(out(agent, s.id, i))));
console.log(`${jobs.length} runs queued, ${PER_CLI} at a time per CLI`);
const byCli = new Map<string, typeof jobs>();
for (const j of jobs) {
  const cli = j.agent.split(":")[0];
  byCli.set(cli, [...(byCli.get(cli) ?? []), j]);
}
await Promise.all([...byCli.values()].map(async (queue) => {
  let stopped = false;
  const worker = async () => {
    while (!stopped && queue.length) {
      const j = queue.shift()!;
      try {
        await one(j.agent, j.s, j.i);
      } catch (e) {
        console.error(`[${j.agent} ${j.s.id}#${j.i}] FAILED ${String(e).slice(0, 400)}`);
        if (/usage limit|rate limit|quota|429/i.test(String(e))) stopped = true;
      }
    }
  };
  await Promise.all(Array.from({ length: PER_CLI }, worker));
}));

const index = readdirSync("public/runs").filter((f) => f.endsWith(".json") && f !== "index.json" && f !== "scorecard.json").sort()
  .map((f) => {
    const r = JSON.parse(readFileSync(`public/runs/${f}`, "utf8"));
    return { file: f, scenario_id: r.scenario_id, run_index: r.run_index, model: r.model_requested ?? r.model };
  });
writeFileSync("public/runs/index.json", JSON.stringify(index, null, 1));
console.log(`Index has ${index.length} runs.`);
