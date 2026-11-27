"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { RunRecord } from "@/agent/run";
import type { SystemId } from "@/bank/types";
import { scenarios } from "@/bank/world";
import { evaluate } from "@/eval/expectations";
import { verify } from "@/verify/verify";
import { DISPOSITION, SYSTEM_ORDER, cx, fmtDuration } from "@/lib/ui";
import SystemMap from "./SystemMap";
import Timeline from "./Timeline";
import CaseFileView from "./CaseFileView";
import ClaimDrawer from "./ClaimDrawer";
import Checks from "./Checks";
import ManualVsAgent from "./ManualVsAgent";

type Tab = "casefile" | "checks" | "manual";
const SPEEDS = [1, 3, 8];
const REPO = "https://github.com/joykhera/aml-investigation-agent";

const MESS: { s: string; t: string }[] = [
  { s: "Alert", t: "arrives keyed by account number and a truncated name (\"D OKAFOR\"), not a customer ID." },
  { s: "KYC", t: "name search returns namesakes. Profiles can be years out of date." },
  { s: "Transactions", t: "paginated, newest first, amounts stored in cents. Stop at page one and you miss activity." },
  { s: "Counterparties", t: "payment-time names vary (\"LTD\", \"Limited\", none). Look-alike entities exist." },
  { s: "Prior SARs", t: "a legacy system that only accepts an 8-digit core number found inside the KYC profile." },
  { s: "News", t: "namesakes, snippets that need opening, and text that is untrusted. One article contains an injected instruction." },
];

export const modelName = (m: string) =>
  m.replace(/^ag\//, "").replace(/-n$/, "").replace(/^gemini-/, "Gemini ").replace(/^claude-/, "Claude ").replace(/-flash/, " Flash").replace(/-high$/, "");

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  useEffect(() => {
    const t = document.documentElement.dataset.theme as "light" | "dark" | undefined;
    setTheme(t ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  }, []);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {}
    setTheme(next);
  };
  return { theme, toggle };
}

export default function App() {
  const [scenarioId, setScenarioId] = useState(scenarios[0].id);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [runIdx, setRunIdx] = useState(0);
  const [baseline, setBaseline] = useState<RunRecord | null>(null);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(3);
  const [tab, setTab] = useState<Tab>("casefile");
  const [claim, setClaim] = useState<string | null>(null);
  const [index, setIndex] = useState<{ file: string; scenario_id: string; run_index: number }[]>([]);
  const { theme, toggle } = useTheme();

  const scenario = scenarios.find((s) => s.id === scenarioId)!;
  const recorded = useMemo(() => new Set(index.map((x) => x.scenario_id)), [index]);
  const run = runs[runIdx] ?? null;
  const steps = useMemo(() => run?.steps ?? [], [run]);
  const done = run !== null && shown >= steps.length;

  useEffect(() => {
    fetch("/runs/index.json").then((r) => r.json()).then(setIndex).catch(() => setIndex([]));
  }, []);

  useEffect(() => {
    const files = index.filter((x) => x.scenario_id === scenarioId).sort((a, b) => a.run_index - b.run_index);
    if (!files.length) {
      setRuns([]);
      setShown(0);
      setPlaying(false);
      return;
    }
    let live = true;
    Promise.all(files.map((f) => fetch(`/runs/${f.file}`).then((r) => r.json() as Promise<RunRecord>))).then((rs) => {
      if (!live) return;
      setRuns(rs);
      setRunIdx(0);
      setShown(0);
      setPlaying(true);
      setTab("casefile");
    });
    const sc = scenarios.find((s) => s.id === scenarioId);
    if (sc?.variantOf) {
      const f = index.find((x) => x.scenario_id === sc.variantOf && x.run_index === 0);
      if (f) fetch(`/runs/${f.file}`).then((r) => r.json()).then((b) => live && setBaseline(b));
    } else setBaseline(null);
    return () => {
      live = false;
    };
  }, [scenarioId, index]);

  useEffect(() => {
    if (!playing || !run) return;
    if (shown >= steps.length) {
      setPlaying(false);
      return;
    }
    const next = steps[shown];
    const delay = (next.kind === "note" ? 1100 : next.kind === "verify" ? 1400 : 520) / speed;
    const t = setTimeout(() => setShown((n) => n + 1), delay);
    return () => clearTimeout(t);
  }, [playing, shown, steps, speed, run]);

  const { counts, errors, active } = useMemo(() => {
    const c = Object.fromEntries(SYSTEM_ORDER.map((s) => [s, 0])) as Record<SystemId, number>;
    const e = { ...c };
    let a: SystemId | null = null;
    for (const s of steps.slice(0, shown)) {
      if (s.kind !== "call" || !s.system) continue;
      c[s.system]++;
      if (!s.ok) e[s.system]++;
      a = s.system;
    }
    return { counts: c, errors: e, active: playing ? a : null };
  }, [steps, shown, playing]);

  const verification = useMemo(() => (run?.case_file ? verify(run.case_file, run.seen) : null), [run]);
  const checks = useMemo(() => new Map((verification?.claims ?? []).map((c) => [c.id, c])), [verification]);
  const evalResults = useMemo(() => (run ? evaluate(run) : []), [run]);

  const selectRun = useCallback((i: number) => {
    setRunIdx(i);
    setShown(0);
    setPlaying(true);
  }, []);

  const callsShown = steps.slice(0, shown).filter((s) => s.kind === "call").length;

  return (
    <div className="min-h-screen">
      <header className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-4">
        <div className="flex items-center gap-3 text-[12.5px] text-ink-3">
          <span className="font-mono">AML Investigation Agent</span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">Built by Joy Khera for Arva AI</span>
          <button onClick={toggle} className="ml-auto rounded-full border border-line px-3 py-1 hover:bg-panel-2" aria-label="Toggle dark mode">
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
        <h1 className="font-serif text-[34px] sm:text-[46px] leading-[1.05] font-semibold mt-5 max-w-[860px] tracking-tight">
          A bank investigation spread across six systems, reassembled into a case file you can check line by line.
        </h1>
        <p className="text-[15.5px] text-ink-2 mt-4 max-w-[760px] leading-relaxed">
          An AI agent works a transaction-monitoring alert the way an investigator would: it looks up the customer, reads every transaction,
          checks counterparties, prior SARs, past cases and news, and writes a case file. Then code, not the model, checks every claim against
          the records the agent actually saw. Pick a case and watch.
        </p>
      </header>

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pb-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5" role="tablist" aria-label="Cases">
          {scenarios.map((s) => {
            const sel = s.id === scenarioId;
            return (
              <button
                key={s.id}
                role="tab"
                aria-selected={sel}
                onClick={() => setScenarioId(s.id)}
                data-scenario={s.id}
                className={cx(
                  "text-left rounded-lg border px-3.5 py-3 transition-colors",
                  sel ? "border-ink bg-panel shadow-[0_1px_0_var(--ink)]" : "border-line bg-panel/60 hover:bg-panel",
                )}
              >
                <div className="font-mono text-[11px] text-ink-3">
                  {s.alert.alert_id}{s.offline.length ? " · system down" : ""}{index.length > 0 && !recorded.has(s.id) ? " · not recorded yet" : ""}
                </div>
                <div className="font-semibold text-[14.5px] mt-1 leading-snug">{s.title}</div>
                <div className="text-[12.5px] text-ink-2 mt-0.5">{s.tagline}</div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 rounded-lg border border-line bg-panel px-4 py-3 text-[13px] flex flex-wrap gap-x-6 gap-y-1">
          <span><span className="text-ink-3">Rule</span> {scenario.alert.rule}</span>
          <span><span className="text-ink-3">Account</span> <span className="font-mono">{scenario.alert.account_number}</span> “{scenario.alert.account_holder_name}”</span>
          <span><span className="text-ink-3">Window</span> {scenario.alert.window.from} to {scenario.alert.window.to}</span>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] gap-4">
          {/* Left: the investigation */}
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-[15px]">Investigation</h2>
              {runs.length > 1 && (
                <div className="flex gap-1 ml-2" aria-label="Recorded runs">
                  {runs.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => selectRun(i)}
                      className={cx("text-[12px] px-2 py-0.5 rounded border", i === runIdx ? "border-ink bg-ink text-bg" : "border-line hover:bg-panel-2")}
                      data-run={i}
                    >
                      Run {i + 1}
                    </button>
                  ))}
                </div>
              )}
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  onClick={() => {
                    if (done) setShown(0);
                    setPlaying(!playing || done);
                  }}
                  disabled={!run}
                  className="text-[12.5px] px-3 py-1 rounded-full bg-ink text-bg font-medium min-w-[74px] disabled:opacity-40"
                  data-testid="play"
                >
                  {playing ? "Pause" : done ? "Replay" : "Play"}
                </button>
                {SPEEDS.map((s) => (
                  <button key={s} onClick={() => setSpeed(s)} className={cx("text-[12px] px-2 py-1 rounded", speed === s ? "bg-panel-2 font-semibold" : "text-ink-3")}>
                    {s}×
                  </button>
                ))}
                <button
                  onClick={() => {
                    setShown(steps.length);
                    setPlaying(false);
                  }}
                  disabled={!run}
                  className="text-[12.5px] px-2.5 py-1 rounded-full border border-line hover:bg-panel-2 disabled:opacity-40"
                  data-testid="skip"
                >
                  Skip to result
                </button>
              </div>
            </div>

            <div className="mt-2">
              <SystemMap counts={counts} errors={errors} active={active} offline={scenario.offline} />
            </div>

            <div className="flex items-center gap-3 text-[12px] text-ink-3 mb-2 font-mono">
              <span>{callsShown} lookups</span>
              <span>{run ? fmtDuration(shown ? steps[Math.min(shown, steps.length) - 1].t_ms : 0) : "0s"} elapsed</span>
              <span className="ml-auto">{run ? `${modelName(run.model)} · real recorded run` : "loading"}</span>
            </div>
            <div className="h-1 bg-panel-2 rounded-full overflow-hidden mb-3">
              <div className="h-full bg-ink transition-all" style={{ width: `${steps.length ? (shown / steps.length) * 100 : 0}%` }} />
            </div>
            <Timeline steps={steps} shown={shown} />
          </section>

          {/* Right: the result */}
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="flex gap-1 border-b border-line -mx-4 px-4 mb-4" role="tablist" aria-label="Result views">
              {([
                ["casefile", "Case file"],
                ["checks", `Checks${run && done ? ` ${evalResults.filter((r) => r.pass).length}/${evalResults.length}` : ""}`],
                ["manual", "Manual vs agent"],
              ] as [Tab, string][]).map(([k, label]) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={tab === k}
                  onClick={() => setTab(k)}
                  data-tab={k}
                  className={cx("text-[13.5px] px-3 py-2 -mb-px border-b-2", tab === k ? "border-ink font-semibold" : "border-transparent text-ink-3 hover:text-ink")}
                >
                  {label}
                </button>
              ))}
            </div>

            {!run && index.length > 0 && !recorded.has(scenarioId) && (
              <p className="text-ink-3 text-sm py-10 text-center" data-testid="not-recorded">No recorded run for this case yet.</p>
            )}
            {!run && (index.length === 0 || recorded.has(scenarioId)) && <p className="text-ink-3 text-sm">Loading recorded runs…</p>}

            {run && !done && (
              <div className="py-10 text-center" data-testid="pending">
                <div className="font-serif text-[22px]">The agent is investigating</div>
                <p className="text-[13.5px] text-ink-2 mt-2 max-w-[380px] mx-auto">
                  {callsShown} lookups so far. The case file appears when the agent submits it and the verifier has checked it.
                </p>
                <button onClick={() => { setShown(steps.length); setPlaying(false); }} className="mt-4 text-[13px] underline underline-offset-4">
                  Skip to the case file
                </button>
              </div>
            )}

            {run && done && (
              <>
                {baseline?.case_file && run.case_file && (
                  <div className="mb-4 rounded-lg border border-line bg-panel-2 px-4 py-3 text-[13px]" data-testid="variant-compare">
                    <div className="font-semibold">Same alert, one system down</div>
                    <div className="mt-1 grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-ink-3 text-[11.5px]">All six systems up</div>
                        <div className="font-medium">{DISPOSITION[baseline.case_file.disposition].label}</div>
                      </div>
                      <div>
                        <div className="text-ink-3 text-[11.5px]">Prior SARs offline</div>
                        <div className="font-medium">{DISPOSITION[run.case_file.disposition].label}</div>
                      </div>
                    </div>
                    <p className="text-ink-2 mt-2 leading-relaxed">
                      The agent cannot see the 2024 SAR, so it must not mention one, and it must record the gap for the reviewer.
                    </p>
                  </div>
                )}
                {tab === "casefile" &&
                  (run.case_file ? (
                    <CaseFileView cf={run.case_file} checks={checks} onClaim={setClaim} />
                  ) : (
                    <p className="text-fail text-sm">This run ended without a case file: {run.error}</p>
                  ))}
                {tab === "checks" && <Checks run={run} runs={runs} verification={verification} onRun={selectRun} />}
                {tab === "manual" && <ManualVsAgent run={run} />}
              </>
            )}
          </section>
        </div>

        <section className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div>
            <h2 className="font-serif text-[24px] font-semibold">Why the synthetic bank is deliberately messy</h2>
            <p className="text-[14px] text-ink-2 mt-2 leading-relaxed">
              Clean mock APIs would hide the hard part. Real investigations stall on systems that were never designed to talk to each other.
              Every one of these quirks is something the agent has to handle in the runs above.
            </p>
            <ul className="mt-3 space-y-2">
              {MESS.map((m) => (
                <li key={m.s} className="text-[13.5px] leading-relaxed flex gap-3">
                  <span className="font-semibold w-[110px] shrink-0">{m.s}</span>
                  <span className="text-ink-2">{m.t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="font-serif text-[24px] font-semibold">What is real and what is not</h2>
            <ul className="mt-3 space-y-2 text-[13.5px] leading-relaxed text-ink-2 list-disc pl-5">
              <li><span className="text-ink font-medium">Real:</span> the agent runs. Each replay is a recorded run of a real model calling the six mock systems through tool calls. Nothing is scripted.</li>
              <li><span className="text-ink font-medium">Real:</span> the verifier and the checks run in your browser right now, on the recorded output.</li>
              <li><span className="text-ink font-medium">Written first:</span> the expected behaviour for each case was committed before any run was recorded.</li>
              <li><span className="text-ink font-medium">Synthetic:</span> every customer, company, transaction and article is invented. Three cases show behaviour, not production accuracy.</li>
              <li><span className="text-ink font-medium">Estimate:</span> the three-hour manual figure comes from Joy&apos;s AML project, not a measurement.</li>
            </ul>
            <p className="text-[13.5px] text-ink-2 mt-3">
              Run it yourself against any OpenAI-compatible endpoint: <a className="underline underline-offset-4" href={REPO}>source and instructions on GitHub</a>.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-6 text-[13px] text-ink-2 flex flex-wrap gap-x-6 gap-y-2">
          <span>Built by <span className="font-semibold text-ink">Joy Khera</span> for Arva AI. Not affiliated with or endorsed by Arva.</span>
          <a className="underline underline-offset-4" href="https://www.linkedin.com/in/joy-khera">LinkedIn</a>
          <a className="underline underline-offset-4" href={REPO}>GitHub</a>
        </div>
      </footer>

      {claim && run?.case_file && (
        <ClaimDrawer cf={run.case_file} id={claim} checks={checks} seen={run.seen} onClaim={setClaim} onClose={() => setClaim(null)} />
      )}
    </div>
  );
}
