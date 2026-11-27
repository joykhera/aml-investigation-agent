"use client";
import { useEffect } from "react";
import type { CaseFile } from "@/agent/casefile";
import { lookup } from "@/bank/api";
import type { ClaimCheck, Seen } from "@/verify/verify";
import { pretty, usd } from "@/lib/ui";
import { StatusDot, SysTag } from "./CaseFileView";

interface Props {
  cf: CaseFile;
  id: string;
  checks: Map<string, ClaimCheck>;
  seen: Seen;
  onClaim: (id: string) => void;
  onClose: () => void;
}

function Highlighted({ text, quote }: { text: string; quote?: string }) {
  if (!quote) return <>{text}</>;
  const i = text.toLowerCase().indexOf(quote.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark data-testid="evidence-highlight">{text.slice(i, i + quote.length)}</mark>
      {text.slice(i + quote.length)}
    </>
  );
}

const STATUS_WORD = { pass: "Verified", warn: "Warning", fail: "Failed verification" } as const;

export default function ClaimDrawer({ cf, id, checks, seen, onClaim, onClose }: Props) {
  const c = cf.claims.find((x) => x.id === id);
  const ch = checks.get(id);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!c) return null;

  const calc = c.calc as Record<string, unknown> | undefined;
  const calcIds: string[] = calc
    ? [
        ...((calc.txn_ids as string[]) ?? []),
        ...((calc.numerator_txn_ids as string[]) ?? []),
        ...((calc.denominator_txn_ids as string[]) ?? []),
        ...([calc.from_txn_id, calc.to_txn_id].filter(Boolean) as string[]),
      ].filter((v, i, a) => a.indexOf(v) === i)
    : [];
  const claimed = calc ? Object.entries(calc).find(([k]) => k.startsWith("result")) : undefined;

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={`Claim ${id}`}>
      <button className="absolute inset-0 bg-black/30" onClick={onClose} aria-label="Close" />
      <aside className="relative w-full max-w-[560px] h-full overflow-y-auto bg-panel border-l border-line shadow-2xl p-5" data-testid="claim-drawer">
        <div className="flex items-start gap-3">
          <StatusDot status={ch?.status} />
          <div className="flex-1">
            <div className="text-[11.5px] uppercase tracking-[0.08em] font-semibold text-ink-3">
              {c.id} · {c.type} · {ch ? STATUS_WORD[ch.status] : "Unchecked"}
            </div>
            <p className="text-[15px] leading-relaxed mt-1">{c.text}</p>
          </div>
          <button onClick={onClose} className="text-ink-3 hover:text-ink text-xl leading-none px-1" aria-label="Close drawer">×</button>
        </div>

        {ch && (
          <div className={`mt-3 rounded-md px-3 py-2 text-[13px] ${ch.status === "pass" ? "bg-pass-bg" : ch.status === "warn" ? "bg-warn-bg" : "bg-fail-bg"}`} data-testid="verifier-reason">
            <span className="font-semibold">Verifier:</span> {ch.reason}
            {ch.recomputed && <span> · recomputed value <span className="font-mono">{ch.recomputed}</span></span>}
          </div>
        )}

        {c.type === "fact" && (
          <div className="mt-4 space-y-3">
            {c.evidence && (
              <div className="text-[13px]">
                <span className="text-ink-3">Quoted evidence:</span> <mark className="font-mono">{c.evidence}</mark>
              </div>
            )}
            {(c.sources ?? []).map((s) => {
              const views = seen[s.record_id]?.views ?? [];
              return (
                <div key={s.record_id} className="rounded-md border border-line">
                  <div className="px-3 py-1.5 border-b border-line flex items-center gap-2 text-[12.5px]">
                    <SysTag s={s.system} />
                    <span className="font-mono">{s.record_id}</span>
                    <span className="text-ink-3 ml-auto">{views.length ? "exactly as the system returned it" : "never retrieved in this run"}</span>
                  </div>
                  {views.map((v, i) => (
                    <pre key={i} className="px-3 py-2 text-[11.5px] font-mono whitespace-pre-wrap break-words text-ink-2 max-h-80 overflow-auto">
                      <Highlighted text={pretty(v)} quote={c.evidence} />
                    </pre>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {c.type === "calculation" && calc && (
          <div className="mt-4">
            <div className="text-[13px] mb-2">
              <span className="text-ink-3">Operation:</span> <span className="font-mono">{String(calc.op)}</span>
              {claimed && (
                <>
                  {" "}· <span className="text-ink-3">agent claimed</span> <span className="font-mono">{String(claimed[1])}</span>
                </>
              )}
            </div>
            <div className="rounded-md border border-line overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead className="text-ink-3 text-left">
                  <tr className="border-b border-line">
                    <th className="px-2 py-1.5 font-medium">Txn</th>
                    <th className="px-2 py-1.5 font-medium">Booked</th>
                    <th className="px-2 py-1.5 font-medium">Counterparty</th>
                    <th className="px-2 py-1.5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {calcIds.map((tid) => {
                    const t = lookup.transaction(tid);
                    return (
                      <tr key={tid} className="border-b border-line last:border-0">
                        <td className="px-2 py-1">{tid}</td>
                        <td className="px-2 py-1">{t ? t.booked.slice(0, 16).replace("T", " ") : "?"}</td>
                        <td className="px-2 py-1 font-sans">{t?.counterparty_name ?? "unknown"}</td>
                        <td className={`px-2 py-1 text-right ${t?.direction === "in" ? "text-pass" : ""}`}>
                          {t ? `${t.direction === "in" ? "+" : "−"}${usd(t.amount_minor)}` : "?"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[12px] text-ink-3 mt-2">Recomputed from the source transactions by code, not by the model.</p>
          </div>
        )}

        {c.type === "inference" && (
          <div className="mt-4">
            <div className="text-[12.5px] text-ink-3 mb-1.5">Rests on</div>
            <ul className="space-y-1">
              {(c.supports ?? []).map((sid) => {
                const s = cf.claims.find((x) => x.id === sid);
                return (
                  <li key={sid}>
                    <button onClick={() => onClaim(sid)} className="w-full text-left flex gap-2 rounded px-2 py-1.5 hover:bg-panel-2 border border-line">
                      <StatusDot status={checks.get(sid)?.status} />
                      <span className="font-mono text-[11.5px] text-ink-3 w-8 shrink-0">{sid}</span>
                      <span className="text-[13px]">{s?.text ?? "missing claim"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="text-[12px] text-ink-3 mt-2">
              The verifier checks that an inference rests on real, verified claims. Whether the reasoning is sound is for the human reviewer.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
