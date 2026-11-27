"use client";
import { useEffect, useRef, useState } from "react";
import type { Step } from "@/agent/run";
import { SYSTEM_SHORT, TOOL_LABEL, argSummary, cx, fmtDuration, pretty, sysColor } from "@/lib/ui";

// The agent's working log: its hypotheses, every system call, and the verifier's verdicts.
export default function Timeline({ steps, shown }: { steps: Step[]; shown: number }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    const box = el?.parentElement;
    if (box && el) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [shown]);
  return (
    <div className="max-h-[560px] overflow-y-auto pr-1 space-y-2" data-testid="timeline">
      {steps.slice(0, shown).map((s, i) => (
        <StepRow key={i} s={s} />
      ))}
      {shown === 0 && <p className="text-ink-3 text-sm py-6 text-center">Press play to watch the investigation.</p>}
      <div ref={end} />
    </div>
  );
}

function StepRow({ s }: { s: Step }) {
  const [open, setOpen] = useState(false);
  if (s.kind === "note") {
    return (
      <div className="step-in flex gap-3 text-[13.5px] leading-relaxed" data-kind="note">
        <span className="font-mono text-[11px] text-ink-3 w-11 shrink-0 pt-0.5 text-right">{fmtDuration(s.t_ms)}</span>
        <div className="border-l-2 border-ink pl-3 text-ink-2 italic">{s.note}</div>
      </div>
    );
  }
  if (s.kind === "verify") {
    const v = s.verification!;
    const ok = v.failed === 0 && v.failures.length === 0;
    return (
      <div className="step-in flex gap-3" data-kind="verify">
        <span className="font-mono text-[11px] text-ink-3 w-11 shrink-0 pt-2 text-right">{fmtDuration(s.t_ms)}</span>
        <div className={cx("flex-1 rounded-md px-3 py-2 text-[13px] border", ok ? "bg-pass-bg border-pass/30" : "bg-fail-bg border-fail/30")}>
          <div className="font-semibold">
            {ok ? "Verifier accepted the case file" : "Verifier rejected the case file, sent back to the agent"}
          </div>
          <div className="text-ink-2 mt-0.5">
            {v.passed} claims pass · {v.failed} fail · {v.warned} warnings
          </div>
          {!ok && (
            <ul className="mt-1.5 list-disc pl-5 text-ink-2 space-y-0.5">
              {v.failures.slice(0, 6).map((f, i) => (
                <li key={i} className="font-mono text-[11.5px]">{f}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }
  const color = sysColor(s.system!);
  return (
    <div className="step-in flex gap-3" data-kind="call" data-system={s.system} data-status={s.status}>
      <span className="font-mono text-[11px] text-ink-3 w-11 shrink-0 pt-2 text-right">{fmtDuration(s.t_ms)}</span>
      <div className="flex-1 min-w-0 rounded-md border border-line bg-panel">
        <button onClick={() => setOpen(!open)} className="w-full text-left px-3 py-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5" aria-expanded={open}>
          <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded" style={{ color, background: `color-mix(in srgb, ${color} 14%, transparent)` }}>
            {SYSTEM_SHORT[s.system!]}
          </span>
          <span className="text-[13px] font-medium">{TOOL_LABEL[s.tool!] ?? s.tool}</span>
          <span className="font-mono text-[11.5px] text-ink-3 truncate max-w-full">{argSummary(s.tool!, s.args)}</span>
          <span className="ml-auto flex items-center gap-2 text-[11.5px]">
            {s.ok ? (
              <span className="text-ink-3">{s.record_ids?.length ?? 0} record{s.record_ids?.length === 1 ? "" : "s"}</span>
            ) : (
              <span className="font-mono font-semibold text-fail">{s.status} error</span>
            )}
            <span className="text-ink-3">{open ? "▾" : "▸"}</span>
          </span>
        </button>
        {open && (
          <pre className="border-t border-line px-3 py-2 text-[11px] font-mono text-ink-2 max-h-64 overflow-auto whitespace-pre-wrap break-words">
            {pretty(s.content ?? "")}
          </pre>
        )}
      </div>
    </div>
  );
}
