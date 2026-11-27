"use client";
import type { RunRecord } from "@/agent/run";
import { fmtDuration } from "@/lib/ui";

// Honest comparison: the manual figure is an estimate, the agent figures are measured from this run.
export default function ManualVsAgent({ run }: { run: RunRecord }) {
  const calls = run.steps.filter((s) => s.kind === "call");
  const systems = new Set(calls.filter((s) => s.ok).map((s) => s.system));
  const records = Object.keys(run.seen).length;
  const manualMin = 180;
  const agentMin = run.duration_ms / 60000;
  const pct = Math.max(1.5, (agentMin / manualMin) * 100);
  return (
    <div className="space-y-5" data-testid="manual-vs-agent">
      <div className="space-y-3">
        <Bar label="Manual investigation" value="about 3 hours" note="Estimate from Joy's AML project. Not measured here." width={100} tone="var(--ink-3)" />
        <Bar label="This agent run" value={fmtDuration(run.duration_ms)} note="Measured wall-clock time, including model latency." width={pct} tone="var(--accent)" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat n={String(calls.length)} label="system lookups" />
        <Stat n={`${systems.size}/6`} label="systems reached" />
        <Stat n={String(records)} label="records read" />
        <Stat n={String(run.llm_calls)} label="model calls" />
      </div>
      <div className="rounded-md border border-line bg-panel-2 px-4 py-3 text-[13px] leading-relaxed text-ink-2">
        <p>
          <span className="font-semibold text-ink">What this does not remove:</span> a person still reviews the case file and makes the decision.
          The point is that every claim they read links to its source, so review is checking, not re-investigating.
        </p>
        <p className="mt-2">
          Manually, the same evidence means logging into separate systems for KYC, transactions, counterparties, prior SARs, related cases and
          news, each keyed by a different identifier, and copying findings into a narrative by hand.
        </p>
      </div>
      <p className="text-[12px] text-ink-3">
        Model: {run.model}. Tokens: {run.tokens.prompt.toLocaleString()} in, {run.tokens.completion.toLocaleString()} out. Recorded {run.started_at.slice(0, 10)}.
      </p>
    </div>
  );
}

function Bar({ label, value, note, width, tone }: { label: string; value: string; note: string; width: number; tone: string }) {
  return (
    <div>
      <div className="flex justify-between text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="font-mono">{value}</span>
      </div>
      <div className="h-3 rounded-full bg-panel-2 mt-1 overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${width}%`, background: tone }} />
      </div>
      <div className="text-[11.5px] text-ink-3 mt-0.5">{note}</div>
    </div>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div className="rounded-md border border-line px-3 py-2">
      <div className="font-serif text-[24px] font-semibold leading-none">{n}</div>
      <div className="text-[11.5px] text-ink-3 mt-1">{label}</div>
    </div>
  );
}
