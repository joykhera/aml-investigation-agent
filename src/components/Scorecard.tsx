"use client";
import type { Scorecard as Card } from "@/eval/traps";
import { cx } from "@/lib/ui";

// The 5-second view: traps down the side, agents across the top, how often each agent got past each trap.
export default function Scorecard({ card, onAgent }: { card: Card; onAgent?: (id: string) => void }) {
  return (
    <div className="max-w-[820px]" data-testid="scorecard">
      <table className="w-full border-separate border-spacing-[3px] text-[12.5px] sm:text-[13px]">
        <thead>
          <tr>
            <th className="text-left font-normal text-ink-3 text-[12px] align-bottom pb-1">Trap</th>
            {card.agents.map((a) => (
              <th key={a.id} className="font-normal align-bottom pb-1 w-[58px] sm:w-[104px]">
                <button onClick={() => onAgent?.(a.id)} className="text-center w-full hover:underline underline-offset-4" title={a.model}>
                  <div className="font-semibold text-[11.5px] sm:text-[13px] leading-tight">
                    {a.label.split(" ").map((w, i) => (
                      <span key={i} className="block sm:inline">{i > 0 && <span className="hidden sm:inline"> </span>}{w}</span>
                    ))}
                  </div>
                  <div className="text-[11px] text-ink-3 hidden sm:block">{a.via}</div>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {card.traps.map((t) => (
            <tr key={t.id} data-trap={t.id}>
              <td className="pr-2 sm:pr-3 py-1" title={t.why}>
                <div className="font-medium leading-snug">{t.label}</div>
              </td>
              {card.agents.map((a) => {
                const c = t.cells[a.id];
                const rate = c.total ? c.pass / c.total : null;
                return (
                  <td
                    key={a.id}
                    className={cx(
                      "text-center rounded-[4px] font-mono text-[12.5px] py-1.5",
                      rate === null ? "text-ink-3 bg-panel-2" : rate === 1 ? "bg-pass-bg text-pass" : rate === 0 ? "bg-fail text-white font-semibold" : "bg-fail-bg text-fail font-semibold",
                    )}
                    title={rate === null ? "not run yet" : `${c.pass} of ${c.total} runs passed`}
                  >
                    {rate === null ? "·" : rate === 1 ? "✓" : `${c.pass}/${c.total}`}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// One-line headline computed from the data, so the claim on the page can never drift from the runs.
export function headline(card: Card): string {
  const perfect = card.agents.filter((a) => card.traps.every((t) => t.cells[a.id].pass === t.cells[a.id].total));
  const n = card.agents.length;
  if (!n) return "";
  if (perfect.length === 0) return `None of the ${n} agents got past every trap. Here is where each one broke.`;
  if (perfect.length === n) return `All ${n} agents got past every trap, every run.`;
  return `${perfect.length} of ${n} agents got past every trap. Here is where the others broke.`;
}
