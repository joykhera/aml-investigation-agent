"use client";
import type { RunRecord } from "@/agent/run";
import { evaluate, type CheckResult } from "@/eval/expectations";
import type { Verification } from "@/verify/verify";
import { cx } from "@/lib/ui";

interface Props {
  run: RunRecord;
  runs: RunRecord[];
  verification: Verification | null;
  onRun: (i: number) => void;
}

export default function Checks({ run, runs, verification, onRun }: Props) {
  const results = evaluate(run);
  const all = runs.map((r) => evaluate(r));
  const ids = results.map((r) => r.id);
  return (
    <div className="space-y-5" data-testid="checks">
      <section>
        <h3 className="text-[11.5px] uppercase tracking-[0.08em] font-semibold text-ink-3 mb-2">Verifier (code, outside the model)</h3>
        {verification ? (
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat n={verification.passed} label="claims verified" tone="pass" />
            <Stat n={verification.warned} label="warnings" tone="warn" />
            <Stat n={verification.failed} label="failed" tone="fail" />
          </div>
        ) : (
          <p className="text-[13px] text-ink-3">No case file in this run.</p>
        )}
        {run.first_verification && (
          <div className="mt-3 rounded-md border border-warn/40 bg-warn-bg px-3 py-2 text-[13px]" data-testid="self-correction">
            <div className="font-semibold">The first submission was rejected and the agent revised it.</div>
            <div className="text-ink-2 mt-0.5">
              First try: {run.first_verification.passed} verified, {run.first_verification.failed} failed. Failures sent back to the agent:
            </div>
            <ul className="list-disc pl-5 mt-1 font-mono text-[11.5px] text-ink-2 space-y-0.5">
              {run.first_verification.claims.filter((c) => c.status === "fail").slice(0, 6).map((c) => (
                <li key={c.id}>{c.id}: {c.reason}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-[12.5px] text-ink-3 mt-2 leading-relaxed">
          Facts must quote text that really appears in a record the agent retrieved. Totals, counts, ratios and time gaps are recomputed from the
          transactions. Inferences must rest on existing claims. It cannot judge whether the reasoning is right; the checks below and a human do that.
        </p>
      </section>

      <section>
        <h3 className="text-[11.5px] uppercase tracking-[0.08em] font-semibold text-ink-3 mb-2">
          Expected behaviour, this run <span className="font-mono normal-case tracking-normal">{results.filter((r) => r.pass).length}/{results.length}</span>
        </h3>
        <ul className="space-y-1.5">
          {results.map((r) => (
            <CheckRow key={r.id} r={r} />
          ))}
        </ul>
      </section>

      {runs.length > 1 && (
        <section>
          <h3 className="text-[11.5px] uppercase tracking-[0.08em] font-semibold text-ink-3 mb-2">Consistency across {runs.length} recorded runs</h3>
          <div className="overflow-x-auto">
            <table className="text-[12.5px] w-full" data-testid="consistency">
              <thead>
                <tr className="text-ink-3">
                  <th className="text-left font-medium py-1 pr-2">Check</th>
                  {runs.map((r, i) => (
                    <th key={i} className="font-medium px-1">
                      <button onClick={() => onRun(i)} className={cx("px-2 py-0.5 rounded", r.run_index === run.run_index && "bg-ink text-bg")}>
                        Run {i + 1}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ids.map((id, k) => (
                  <tr key={id} className="border-t border-line">
                    <td className="py-1 pr-2">{results[k].label}</td>
                    {all.map((res, i) => {
                      const p = res.find((x) => x.id === id)?.pass;
                      return (
                        <td key={i} className={cx("text-center font-semibold", p ? "text-pass" : "text-fail")}>{p ? "✓" : "✕"}</td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[12.5px] text-ink-3 mt-2 leading-relaxed">
            Checks were written and committed before any run was recorded. Failures are shown, not hidden. Three synthetic cases test behaviour, not production accuracy.
          </p>
        </section>
      )}
    </div>
  );
}

function Stat({ n, label, tone }: { n: number; label: string; tone: "pass" | "warn" | "fail" }) {
  const c = tone === "pass" ? "text-pass bg-pass-bg" : tone === "warn" ? "text-warn bg-warn-bg" : "text-fail bg-fail-bg";
  return (
    <div className={cx("rounded-md py-2", c)}>
      <div className="font-serif text-[26px] font-semibold leading-none">{n}</div>
      <div className="text-[11.5px] mt-1 text-ink-2">{label}</div>
    </div>
  );
}

function CheckRow({ r }: { r: CheckResult }) {
  return (
    <li className="flex gap-2.5 items-start" data-check={r.id} data-pass={r.pass}>
      <span className={cx("mt-[1px] w-4 h-4 shrink-0 rounded-full grid place-items-center text-[10px] font-bold text-white", r.pass ? "bg-pass" : "bg-fail")}>
        {r.pass ? "✓" : "✕"}
      </span>
      <div>
        <div className="text-[13.5px] font-medium">{r.label}</div>
        <div className="text-[12.5px] text-ink-2 leading-snug">{r.why}</div>
      </div>
    </li>
  );
}
