"use client";
import type { SystemId } from "@/bank/types";
import { SYSTEMS } from "@/bank/types";
import { SYSTEM_ORDER, SYSTEM_SHORT } from "@/lib/ui";

// Neutral on purpose: color only means something. Accent = the system being queried right now, red = offline or errors.
const tone = (active: boolean) => (active ? "var(--accent)" : "var(--ink)");

interface Props {
  counts: Record<SystemId, number>;
  errors: Record<SystemId, number>;
  active: SystemId | null;
  offline: SystemId[];
}

// Six systems around the agent. A system lights up when the agent queries it.
export default function SystemMap({ counts, errors, active, offline }: Props) {
  const W = 560;
  const H = 340;
  const cx = W / 2;
  const cy = H / 2 + 4;
  const pos = SYSTEM_ORDER.map((_, i) => {
    const a = (Math.PI * 2 * i) / 6 - Math.PI / 2 + Math.PI / 6;
    return { x: cx + Math.cos(a) * 205, y: cy + Math.sin(a) * 108 };
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="The agent and the six bank systems it queries">
      {SYSTEM_ORDER.map((s, i) => {
        const p = pos[i];
        const down = offline.includes(s);
        const used = counts[s] > 0;
        return (
          <line
            key={`l-${s}`}
            x1={cx} y1={cy} x2={p.x} y2={p.y}
            stroke={down ? "var(--fail)" : active === s ? "var(--accent)" : used ? "var(--ink-3)" : "var(--line)"}
            strokeWidth={active === s ? 3 : used ? 1.6 : 1}
            strokeDasharray={down ? "4 5" : used ? undefined : "2 4"}
            opacity={used || down ? 0.9 : 0.7}
          />
        );
      })}
      <g>
        <rect x={cx - 52} y={cy - 22} width={104} height={44} rx={22} fill="var(--ink)" />
        <text x={cx} y={cy + 5} textAnchor="middle" fill="var(--bg)" fontSize={14} fontWeight={600}>Agent</text>
      </g>
      {SYSTEM_ORDER.map((s, i) => {
        const p = pos[i];
        const down = offline.includes(s);
        const isActive = active === s;
        return (
          <g key={s} data-system={s} data-calls={counts[s]}>
            {isActive && <circle cx={p.x} cy={p.y} r={26} fill="none" stroke="var(--accent)" strokeWidth={2} className="pulse-ring" />}
            <circle
              cx={p.x} cy={p.y} r={24}
              fill={counts[s] ? tone(isActive) : "var(--panel)"}
              stroke={down ? "var(--fail)" : counts[s] ? tone(isActive) : "var(--line)"}
              strokeWidth={2}
              strokeDasharray={down ? "4 3" : undefined}
            />
            <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize={14} fontWeight={600} fill={counts[s] ? "var(--bg)" : down ? "var(--fail)" : "var(--ink-3)"}>
              {down ? "×" : counts[s]}
            </text>
            <text x={p.x} y={p.y + (p.y < cy ? -48 : 44)} textAnchor="middle" fontSize={13} fontWeight={600} fill="var(--ink)">
              {SYSTEM_SHORT[s]}
            </text>
            <text x={p.x} y={p.y + (p.y < cy ? -33 : 58)} textAnchor="middle" fontSize={10.5} fill={down || errors[s] ? "var(--fail)" : "var(--ink-3)"}>
              {down ? "offline" : errors[s] ? `${errors[s]} error${errors[s] > 1 ? "s" : ""}` : SYSTEMS[s].keyedBy.split(",")[0]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
