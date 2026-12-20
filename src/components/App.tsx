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
import { Receipts } from "./Story";
import TrapMap from "./TrapMap";
import { TourButton, TourOffer } from "./Tour";
import Scorecard, { headline } from "./Scorecard";
import { agentLabel, type Scorecard as Card } from "@/eval/traps";

type Tab = "casefile" | "checks" | "manual";
const SPEED = 3;
const CASE_NAME: Record<string, string> = {
  funnel: "Money mule?",
  importer: "Tile importer",
  contradiction: "Records disagree",
  "funnel-sars-offline": "SAR system down",
  structuring: "Cash under $10k",
  "banker-note": "Banker's note",
  crypto: "Crypto to Sweden",
};
const REPO = "https://github.com/joykhera/aml-investigation-agent";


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
  const [tab, setTab] = useState<Tab>("casefile");
  const [claim, setClaim] = useState<string | null>(null);
  const [index, setIndex] = useState<{ file: string; scenario_id: string; run_index: number; model?: string }[]>([]);
  const [card, setCard] = useState<Card | null>(null);
  const [agent, setAgent] = useState<string | null>(null);
  const [hot, setHot] = useState<number | null>(null);
  const [focus, setFocus] = useState<{ agent: string; scenario: string; run: number } | null>(null);
  const { theme, toggle } = useTheme();

  const scenario = scenarios.find((s) => s.id === scenarioId)!;
  const recorded = useMemo(() => new Set(index.filter((x) => x.model === agent).map((x) => x.scenario_id)), [index, agent]);
  const run = runs[runIdx] ?? null;
  const steps = useMemo(() => run?.steps ?? [], [run]);
  const done = run !== null && shown >= steps.length;

  useEffect(() => {
    fetch("/runs/index.json").then((r) => r.json()).then(setIndex).catch(() => setIndex([]));
    fetch("/runs/scorecard.json")
      .then((r) => r.json())
      .then((c: Card) => {
        setCard(c);
        setAgent((a) => a ?? c.agents[0]?.id ?? null);
      })
      .catch(() => setCard(null));
  }, []);

  useEffect(() => {
    const files = index.filter((x) => x.scenario_id === scenarioId && x.model === agent).sort((a, b) => a.run_index - b.run_index);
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
      setShown(rs[0]?.steps.length ?? 0);
      setPlaying(false);
      setTab("casefile");
    });
    const sc = scenarios.find((s) => s.id === scenarioId);
    if (sc?.variantOf) {
      const f = index.find((x) => x.scenario_id === sc.variantOf && x.model === agent && x.run_index === 0);
      if (f) fetch(`/runs/${f.file}`).then((r) => r.json()).then((b) => live && setBaseline(b));
    } else setBaseline(null);
    return () => {
      live = false;
    };
  }, [scenarioId, index, agent]);

  useEffect(() => {
    if (!playing || !run) return;
    if (shown >= steps.length) {
      setPlaying(false);
      return;
    }
    const next = steps[shown];
    const delay = (next.kind === "note" ? 1100 : next.kind === "verify" ? 1400 : 520) / SPEED;
    const t = setTimeout(() => setShown((n) => n + 1), delay);
    return () => clearTimeout(t);
  }, [playing, shown, steps, run]);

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

  const selectRun = useCallback(
    (i: number) => {
      setRunIdx(i);
      setShown(runs[i]?.steps.length ?? 0);
      setPlaying(false);
    },
    [runs],
  );

  // A red scorecard cell asks for one specific run: apply it once that agent's runs for that case are loaded.
  useEffect(() => {
    if (!focus || !runs.length) return;
    if (runs[0].scenario_id !== focus.scenario || runs[0].model_requested !== focus.agent) return;
    const i = Math.max(0, runs.findIndex((r) => r.run_index === focus.run));
    setRunIdx(i);
    setShown(runs[i].steps.length);
    setPlaying(false);
    setTab("checks");
    setFocus(null);
  }, [focus, runs]);

  const openFail = (a: string, sc: string, r: number) => {
    setAgent(a);
    setScenarioId(sc);
    setFocus({ agent: a, scenario: sc, run: r });
    document.getElementById("demo")?.scrollIntoView({ behavior: "smooth" });
  };

  const callsShown = steps.slice(0, shown).filter((s) => s.kind === "call").length;

  return (
    <div className="min-h-screen">
      <header className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-4">
        <div className="flex items-center gap-3 text-[12.5px] text-ink-3">
          <span className="font-mono">AML investigation agent</span>
          <span className="ml-auto" />
          <TourButton />
          <button onClick={toggle} className="rounded-full border border-line px-3 py-1 hover:bg-panel-2" aria-label="Toggle dark mode">
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
        <section className="mt-6 sm:mt-10" data-testid="hero">
          <p className="text-[13.5px] text-ink-2">
            <span className="font-semibold text-ink">Joy Khera</span> · AML case management support at Deloitte · co-founder, FundFlow
          </p>
          <h1 data-tour="what" className="font-serif text-[30px] sm:text-[42px] leading-[1.08] font-semibold tracking-tight mt-2 max-w-[860px]">
            I built a fake bank full of AML traps and sent AI agents through it.
          </h1>
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-x-10 gap-y-6 items-start">
            <TrapMap hot={hot} onHot={setHot} />
            <div>
              {card ? (
                <>
                  <p className="font-serif text-[22px] sm:text-[24px] font-semibold leading-tight mb-3" data-testid="headline">{headline(card)}</p>
                  <Scorecard
                    card={card}
                    hot={hot}
                    onHot={setHot}
                    onAgent={(id) => {
                      setAgent(id);
                      document.getElementById("demo")?.scrollIntoView({ behavior: "smooth" });
                    }}
                    onFail={openFail}
                  />
                  <p className="text-[12px] text-ink-3 mt-2">3 runs per case. Click a red cell to watch the run where it broke.</p>
                </>
              ) : (
                <p className="text-ink-3 text-sm">Loading results…</p>
              )}
            </div>
          </div>
          <div data-tour="cta" className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px]">
            <a href="https://www.linkedin.com/in/joy-khera" className="rounded-full bg-ink text-bg px-4 py-2 font-medium">
              Let&apos;s talk
            </a>
            <a href="#video" className="underline underline-offset-4">Watch the intro</a>
            <a href="#demo" className="underline underline-offset-4">Watch a run</a>
            <a href={REPO} className="underline underline-offset-4">Code</a>
          </div>
          <div id="video" className="mt-8 mx-auto max-w-[720px] scroll-mt-4">
            <video
              data-testid="intro-video"
              src="/intro.mp4"
              poster="/intro-poster.jpg"
              controls
              playsInline
              preload="metadata"
              className="w-full aspect-video rounded-md border border-line bg-black"
            />
            <p className="text-[12px] text-ink-3 mt-1.5 text-center">Under 80 seconds, from me, about why I built this.</p>
          </div>
        </section>
      </header>

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pb-16">
        <h2 className="font-serif text-[26px] font-semibold mt-10 scroll-mt-4" id="demo">Watch a run</h2>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
          {card && (
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Agents">
              {card.agents.map((a) => (
                <button
                  key={a.id}
                  role="tab"
                  aria-selected={a.id === agent}
                  data-agent={a.id}
                  onClick={() => setAgent(a.id)}
                  className={cx("px-3 py-1.5 rounded-full border", a.id === agent ? "border-ink bg-ink text-bg" : "border-line hover:bg-panel-2")}
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
          <span className="text-line hidden sm:inline" aria-hidden>|</span>
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Cases">
            {scenarios.map((s) => (
              <button
                key={s.id}
                role="tab"
                aria-selected={s.id === scenarioId}
                onClick={() => setScenarioId(s.id)}
                data-scenario={s.id}
                title={`${s.title}. ${s.tagline}`}
                className={cx("px-3 py-1.5 rounded-full border", s.id === scenarioId ? "border-ink bg-ink text-bg" : "border-line hover:bg-panel-2")}
              >
                {CASE_NAME[s.id] ?? s.title}
                {index.length > 0 && !recorded.has(s.id) ? " (not recorded)" : ""}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 font-mono text-[11.5px] text-ink-3">
          {scenario.alert.alert_id} · {scenario.alert.rule} · {scenario.alert.account_number} “{scenario.alert.account_holder_name}”
        </p>

        <div data-tour="run" className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] gap-4">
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
                  className="text-[12.5px] px-3 py-1 rounded-full bg-ink text-bg font-medium min-w-[74px] whitespace-nowrap disabled:opacity-40"
                  data-testid="play"
                >
                  {playing ? "Pause" : done ? "▶ Watch it work" : "Play"}
                </button>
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
              <span className="ml-auto">{run ? `${run.model_requested ? agentLabel(run.model_requested) : modelName(run.model)} · real recorded run` : "loading"}</span>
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
                <p className="text-[13.5px] text-ink-2 mt-2">{callsShown} lookups so far</p>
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
                  </div>
                )}
                {tab === "casefile" &&
                  (run.case_file ? (
                    <CaseFileView cf={run.case_file} checks={checks} onClaim={setClaim} />
                  ) : (
                    <p className="text-fail text-sm" data-testid="no-casefile">
                      {run.first_verification
                        ? `No accepted case file. The verifier rejected its first draft (${run.first_verification.claims.filter((c) => c.status === "fail").length} unsupported claims) and the agent stopped instead of fixing them, citing the prompt's "submit exactly once". Scored as a fail on every check.`
                        : `This run ended without a case file: ${run.error}`}
                    </p>
                  ))}
                {tab === "checks" && <Checks run={run} runs={runs} verification={verification} onRun={selectRun} />}
                {tab === "manual" && <ManualVsAgent run={run} />}
              </>
            )}
          </section>
        </div>

        <Receipts runs={card?.agents.reduce((n, a) => n + a.runs, 0) ?? index.length} />
      </main>

      <footer className="border-t border-line mt-16">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-6 text-[13px] text-ink-2 flex flex-wrap gap-x-6 gap-y-2">
          <span>Built by <span className="font-semibold text-ink">Joy Khera</span>. All data is synthetic.</span>
          <a className="underline underline-offset-4" href="https://www.linkedin.com/in/joy-khera">LinkedIn</a>
          <a className="underline underline-offset-4" href={REPO}>GitHub</a>
        </div>
      </footer>
      <TourOffer />

      {claim && run?.case_file && (
        <ClaimDrawer cf={run.case_file} id={claim} checks={checks} seen={run.seen} onClaim={setClaim} onClose={() => setClaim(null)} />
      )}
    </div>
  );
}

