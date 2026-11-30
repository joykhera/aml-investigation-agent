"use client";
import type { Scorecard as Card } from "@/eval/traps";
import { cx } from "@/lib/ui";

interface Props {
  card: Card;
  hot: number | null;
  onHot: (n: number | null) => void;
  onAgent: (id: string) => void;
  onFail: (agent: string, scenario: string, run: number) => void;
}

// Traps down the side (numbered like the map), agents across the top. A red cell opens the run where that agent broke.
export default function Scorecard({ card, hot, onHot, onAgent, onFail }: Props) {
  return (
    <div data-testid="scorecard">
      <table className="w-full border-separate border-spacing-[3px] text-[13px]">
        <thead>
          <tr>
            <th />
            {card.agents.map((a) => (
              <th key={a.id} className="font-normal align-bottom pb-1 w-[44px] sm:w-[72px]">
                <button onClick={() => onAgent(a.id)} className="w-full hover:underline underline-offset-4" title={`${a.model}, ${a.via}`}>
                  <span className="font-semibold text-[10.5px] sm:text-[12px] leading-tight block">
                    <span className="block whitespace-nowrap">{a.label.split(" ")[0]}</span>
                    <span className="block whitespace-nowrap">{a.label.split(" ").slice(1).join(" ")}</span>
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {card.traps.map((t, ti) => {
            const n = ti + 1;
            return (
              <tr
                key={t.id}
                data-trap={t.id}
                onMouseEnter={() => onHot(n)}
                onMouseLeave={() => onHot(null)}
                style={{ opacity: hot && hot !== n ? 0.4 : 1, transition: "opacity .15s" }}
              >
                <td className="pr-2 py-0.5" title={t.why}>
                  <span className="inline-flex items-center gap-2">
                    <span className="w-[22px] h-[22px] shrink-0 rounded-full bg-fail text-bg grid place-items-center text-[16px] font-bold leading-none" style={{ fontFamily: "var(--font-hand)" }}>
                      {n}
                    </span>
                    <span className="leading-tight">{t.label}</span>
                  </span>
                </td>
                {card.agents.map((a) => {
                  const c = t.cells[a.id];
                  const rate = c.total ? c.pass / c.total : null;
                  const base = "w-full rounded-[4px] font-mono text-[11px] sm:text-[12.5px] py-1.5 block text-center";
                  if (rate === null) return <td key={a.id}><span className={cx(base, "text-ink-3 bg-panel-2")}>·</span></td>;
                  if (rate === 1) return <td key={a.id}><span className={cx(base, "bg-pass-bg text-pass")} title={`${c.pass} of ${c.total} passed`}>✓</span></td>;
                  const f = c.fails[0];
                  return (
                    <td key={a.id}>
                      <button
                        data-fail={`${a.id}|${t.id}`}
                        onClick={() => f && onFail(a.id, f.scenario, f.run)}
                        title={`${c.pass} of ${c.total} passed. Click to watch a run where it broke.`}
                        className={cx(base, "font-semibold hover:ring-2 ring-fail/50 cursor-pointer", rate === 0 ? "bg-fail text-bg" : "bg-fail-bg text-fail")}
                      >
                        {c.pass}/{c.total}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// One line computed from the data, so the claim on the page can never drift from the runs.
export function headline(card: Card): string {
  const perfect = card.agents.filter((a) => card.traps.every((t) => t.cells[a.id].pass === t.cells[a.id].total));
  const n = card.agents.length;
  if (!n) return "";
  if (perfect.length === 0) return `None of ${n} agents made it through every trap.`;
  if (perfect.length === n) return `All ${n} agents made it through every trap.`;
  return `${perfect.length} of ${n} agents made it through every trap.`;
}
