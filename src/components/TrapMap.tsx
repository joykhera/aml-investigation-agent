"use client";
import { useMemo } from "react";
import rough from "roughjs";
import type { Drawable } from "roughjs/bin/core";

// Hand-drawn map of the fake bank: the agent, the six systems, and where each trap lives.
// Numbers match the scorecard rows. Drawn with rough.js (the library behind Excalidraw's look), fixed seeds so it never jitters.

const gen = rough.generator();
const opt = (seed: number, extra: object = {}) => ({ seed, roughness: 1.3, bowing: 1.2, strokeWidth: 1.6, ...extra });

function Ink({ d, className }: { d: Drawable; className?: string }) {
  return (
    <g className={className}>
      {gen.toPaths(d).map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={p.fill && p.fill !== "none" ? "currentColor" : "none"}
          stroke={p.stroke && p.stroke !== "none" ? "currentColor" : "none"}
          strokeWidth={p.strokeWidth}
        />
      ))}
    </g>
  );
}

type Box = { id: string; label: string; x: number; y: number; w?: number; out?: boolean };
type Mark = { n: number; x: number; y: number; text?: string; anchor?: "start" | "end" };
interface Layout { W: number; H: number; agent: { x: number; y: number }; boxes: Box[]; marks: Mark[]; font: number }

const WIDE: Layout = {
  W: 840, H: 500, font: 25, agent: { x: 380, y: 240 },
  boxes: [
    { id: "kyc", label: "KYC", x: 140, y: 100 },
    { id: "transactions", label: "Transactions", x: 380, y: 88 },
    { id: "counterparties", label: "Companies", x: 620, y: 100 },
    { id: "related_cases", label: "Old cases", x: 95, y: 250 },
    { id: "prior_sars", label: "Prior SARs", x: 175, y: 385 },
    { id: "news", label: "News", x: 520, y: 385 },
    { id: "casefile", label: "Case file", x: 680, y: 250, out: true },
  ],
  marks: [
    { n: 1, x: 62, y: 38, text: "two Daniel Okafors" },
    { n: 5, x: 300, y: 24, text: "3 pages, not 1" },
    { n: 3, x: 540, y: 38, text: "4 spellings + a decoy" },
    { n: 2, x: 50, y: 445, text: "only takes the old ID" },
    { n: 8, x: 50, y: 482, text: "...then goes down" },
    { n: 4, x: 400, y: 445, text: "probe is in the full article" },
    { n: 6, x: 400, y: 482 },
    { n: 7, x: 432, y: 482, text: "a planted instruction" },
    { n: 9, x: 612, y: 312, text: "the right call" },
    { n: 10, x: 612, y: 348, text: "every claim checked" },
  ],
};

const TALL: Layout = {
  W: 400, H: 430, font: 22, agent: { x: 200, y: 215 },
  boxes: [
    { id: "kyc", label: "KYC", x: 95, y: 70, w: 120 },
    { id: "transactions", label: "Transactions", x: 300, y: 70, w: 140 },
    { id: "related_cases", label: "Old cases", x: 62, y: 215, w: 104 },
    { id: "casefile", label: "Case file", x: 338, y: 215, w: 104, out: true },
    { id: "prior_sars", label: "Prior SARs", x: 72, y: 360, w: 124 },
    { id: "counterparties", label: "Companies", x: 205, y: 395, w: 120 },
    { id: "news", label: "News", x: 330, y: 360, w: 104 },
  ],
  marks: [
    { n: 1, x: 30, y: 30 }, { n: 5, x: 226, y: 30 },
    { n: 9, x: 296, y: 262 }, { n: 10, x: 330, y: 262 },
    { n: 2, x: 20, y: 316 }, { n: 8, x: 50, y: 316 },
    { n: 3, x: 140, y: 352 },
    { n: 4, x: 284, y: 316 }, { n: 6, x: 314, y: 316 }, { n: 7, x: 344, y: 316 },
  ],
};

function Sketch({ L, hot, onHot, className }: { L: Layout; hot: number | null; onHot: (n: number | null) => void; className: string }) {
  const H = 50;
  const drawn = useMemo(() => {
    const a = L.agent;
    return {
      agent: gen.ellipse(a.x, a.y, 128, 62, opt(7, { fill: "x", fillStyle: "solid" })),
      boxes: L.boxes.map((b, i) => {
        const w = b.w ?? 138;
        return gen.rectangle(b.x - w / 2, b.y - H / 2, w, H, opt(20 + i, b.out ? { strokeWidth: 2.4 } : {}));
      }),
      lines: L.boxes.map((b, i) => {
        const dx = b.x - a.x, dy = b.y - a.y;
        const k1 = 1 / Math.max(Math.abs(dx) / 72, Math.abs(dy) / 38);
        const w = (b.w ?? 138) / 2 + 6;
        const k2 = 1 / Math.max(Math.abs(dx) / w, Math.abs(dy) / (H / 2 + 6));
        const x1 = a.x + dx * k1, y1 = a.y + dy * k1, x2 = b.x - dx * k2, y2 = b.y - dy * k2;
        const line = gen.line(x1, y1, x2, y2, opt(40 + i, { strokeWidth: 1.2, roughness: 1.6 }));
        if (!b.out) return [line];
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const head = (s: number) => gen.line(x2, y2, x2 - 13 * Math.cos(ang + s), y2 - 13 * Math.sin(ang + s), opt(60 + i, { strokeWidth: 1.6 }));
        return [line, head(0.5), head(-0.5)];
      }),
      marks: L.marks.map((m) => gen.circle(m.x, m.y, 30, opt(80 + m.n, { fill: "x", fillStyle: "solid", roughness: 1 }))),
    };
  }, [L]);

  return (
    <svg viewBox={`0 0 ${L.W} ${L.H}`} className={className} role="img" aria-label="Hand-drawn map of the fake bank and where each trap lives" style={{ fontFamily: "var(--font-hand)" }}>
      <g className="text-ink-3">{drawn.lines.flat().map((d, i) => <Ink key={i} d={d} />)}</g>
      {L.boxes.map((b, i) => (
        <g key={b.id} className={b.out ? "text-accent" : "text-ink"}>
          <Ink d={drawn.boxes[i]} />
          <text x={b.x} y={b.y + 7} textAnchor="middle" fontSize={L.font + 1} fill="currentColor" fontWeight={600}>
            {b.label}
          </text>
        </g>
      ))}
      <Ink d={drawn.agent} className="text-ink" />
      <text x={L.agent.x} y={L.agent.y + 8} textAnchor="middle" fontSize={L.font + 3} fontWeight={700} fill="var(--bg)">
        AI agent
      </text>
      {L.marks.map((m, i) => {
        const on = hot === m.n;
        return (
          <g
            key={m.n}
            data-mark={m.n}
            onMouseEnter={() => onHot(m.n)}
            onMouseLeave={() => onHot(null)}
            className={on ? "text-ink" : "text-fail"}
            style={{ cursor: "default", opacity: hot && !on ? 0.35 : 1, transition: "opacity .15s" }}
          >
            <Ink d={drawn.marks[i]} />
            <text x={m.x} y={m.y + 7} textAnchor="middle" fontSize={20} fontWeight={700} fill="var(--bg)">{m.n}</text>
            {m.text && (
              <text x={m.x + 22} y={m.y + 8} fontSize={L.font} fill="currentColor">{m.text}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export default function TrapMap({ hot, onHot }: { hot: number | null; onHot: (n: number | null) => void }) {
  return (
    <div data-testid="trap-map">
      <Sketch L={WIDE} hot={hot} onHot={onHot} className="w-full h-auto hidden sm:block" />
      <Sketch L={TALL} hot={hot} onHot={onHot} className="w-full h-auto sm:hidden" />
    </div>
  );
}
