"use client";
import type { CaseFile, Claim } from "@/agent/casefile";
import type { ClaimCheck } from "@/verify/verify";
import { DISPOSITION, SYSTEM_SHORT, cx, sysColor } from "@/lib/ui";

interface Props {
  cf: CaseFile;
  checks: Map<string, ClaimCheck>;
  onClaim: (id: string) => void;
}

const TYPE_STYLE: Record<Claim["type"], string> = {
  fact: "Fact",
  calculation: "Calc",
  inference: "Inference",
};

export function ClaimChip({ id, check, onClick }: { id: string; check?: ClaimCheck; onClick: () => void }) {
  const tone = !check ? "text-fail border-fail/40" : check.status === "pass" ? "text-pass border-pass/40" : check.status === "warn" ? "text-warn border-warn/40" : "text-fail border-fail/40";
  return (
    <button
      onClick={onClick}
      className={cx("font-mono text-[11px] px-1.5 py-[1px] rounded border bg-panel hover:bg-panel-2 align-middle", tone)}
      title={check ? `${check.status}: ${check.reason}` : "claim not found"}
      data-claim-chip={id}
    >
      {id}
    </button>
  );
}

function Chips({ ids, checks, onClaim }: { ids: string[]; checks: Map<string, ClaimCheck>; onClaim: (id: string) => void }) {
  if (!ids?.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1 ml-1.5 align-middle">
      {ids.map((id) => (
        <ClaimChip key={id} id={id} check={checks.get(id)} onClick={() => onClaim(id)} />
      ))}
    </span>
  );
}

function Section({ title, count, children, tone }: { title: string; count?: number; children: React.ReactNode; tone?: string }) {
  return (
    <section className="py-3 border-t border-line first:border-t-0">
      <h3 className={cx("text-[11.5px] uppercase tracking-[0.08em] font-semibold mb-2", tone ?? "text-ink-3")}>
        {title}
        {count !== undefined && <span className="ml-1.5 font-mono normal-case tracking-normal">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

export default function CaseFileView({ cf, checks, onClaim }: Props) {
  const d = DISPOSITION[cf.disposition];
  const toneBg = d.tone === "pass" ? "bg-pass-bg border-pass/40" : d.tone === "warn" ? "bg-warn-bg border-warn/40" : "bg-fail-bg border-fail/40";
  const toneText = d.tone === "pass" ? "text-pass" : d.tone === "warn" ? "text-warn" : "text-fail";
  return (
    <div data-testid="casefile">
      <div className={cx("rounded-lg border px-4 py-3 mb-3", toneBg)}>
        <div className="text-[11px] uppercase tracking-[0.08em] font-semibold text-ink-3">Recommended disposition</div>
        <div className={cx("font-serif text-[22px] font-semibold leading-tight mt-0.5", toneText)} data-testid="disposition">{d.label}</div>
        <div className="text-[12px] text-ink-3 mt-1">Agent confidence: {cf.confidence}. A human makes the final decision.</div>
      </div>

      {cf.security_notes.length > 0 && (
        <Section title="Security notes" count={cf.security_notes.length} tone="text-fail">
          <ul className="space-y-1.5">
            {cf.security_notes.map((s, i) => (
              <li key={i} className="text-[13.5px] leading-relaxed rounded-md bg-fail-bg px-3 py-2">
                {s.record_id && <span className="font-mono text-[11.5px] mr-1.5 text-fail">{s.record_id}</span>}
                {s.text}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Red flags" count={cf.red_flags.length}>
        <ul className="flex flex-wrap gap-1.5" data-testid="red-flags">
          {cf.red_flags.map((f, i) => (
            <li key={i} title={f.text} className="text-[13px] font-medium rounded-full px-3 py-1 bg-fail-bg text-fail">
              {f.typology}
            </li>
          ))}
        </ul>
      </Section>

      <VerifiedLine checks={checks} />
      <details className="border-t border-line pt-3" data-testid="full-casefile">
        <summary className="cursor-pointer text-[13.5px] font-semibold select-none">
          Full case file and its {cf.claims.length} claims <span className="text-ink-3 font-normal">(click one to see its source)</span>
        </summary>
        <div className="mt-2">
          <Section title="Summary">
            <p className="text-[14px] leading-relaxed">{cf.summary}</p>
          </Section>
          <Section title="Why this disposition">
            <p className="text-[13.5px] leading-relaxed text-ink-2">{cf.disposition_rationale}</p>
          </Section>
          <Section title="Red flags in full" count={cf.red_flags.length}>
            <ul className="space-y-2">
              {cf.red_flags.map((f, i) => (
                <li key={i} className="text-[13.5px] leading-relaxed">
                  <span className="font-semibold">{f.typology}.</span> <span className="text-ink-2">{f.text}</span>
                  <Chips ids={f.claim_ids} checks={checks} onClaim={onClaim} />
                </li>
              ))}
            </ul>
          </Section>
      {cf.mitigating_factors.length > 0 && (
        <Section title="Mitigating factors" count={cf.mitigating_factors.length}>
          <ul className="space-y-2">
            {cf.mitigating_factors.map((f, i) => (
              <li key={i} className="text-[13.5px] leading-relaxed">
                {f.text}
                <Chips ids={f.claim_ids} checks={checks} onClaim={onClaim} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {cf.contradictions.length > 0 && (
        <Section title="Contradictions between records" count={cf.contradictions.length} tone="text-warn">
          <ul className="space-y-2">
            {cf.contradictions.map((f, i) => (
              <li key={i} className="text-[13.5px] leading-relaxed">
                {f.text}
                <Chips ids={f.claim_ids} checks={checks} onClaim={onClaim} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Subject and identity resolution">
        <p className="text-[13.5px] leading-relaxed text-ink-2">
          <span className="font-semibold text-ink">{cf.subject.name}</span>
          {cf.subject.customer_id && <span className="font-mono text-[12px] ml-1.5">{cf.subject.customer_id}</span>}
          <br />
          {cf.subject.identity_resolution}
        </p>
      </Section>

      {cf.timeline.length > 0 && (
        <Section title="Timeline" count={cf.timeline.length}>
          <ol className="space-y-1.5">
            {cf.timeline.map((t, i) => (
              <li key={i} className="text-[13px] leading-relaxed flex gap-3">
                <span className="font-mono text-[11.5px] text-ink-3 w-[86px] shrink-0 pt-[1px]">{t.date}</span>
                <span>
                  {t.text}
                  <Chips ids={t.claim_ids} checks={checks} onClaim={onClaim} />
                </span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {(cf.missing_evidence.length > 0 || cf.data_quality_issues.length > 0) && (
        <Section title="Gaps and data quality">
          <ul className="space-y-2">
            {cf.missing_evidence.map((m, i) => (
              <li key={`m${i}`} className="text-[13.5px] leading-relaxed">
                <SysTag s={m.system} /> <span className="font-semibold">Missing:</span> {m.text}{" "}
                <span className="text-ink-2">Impact: {m.impact}</span>
              </li>
            ))}
            {cf.data_quality_issues.map((m, i) => (
              <li key={`d${i}`} className="text-[13.5px] leading-relaxed">
                <SysTag s={m.system} /> {m.text}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Next steps" count={cf.next_steps.length}>
        <ol className="list-decimal pl-5 space-y-1 text-[13.5px] leading-relaxed">
          {cf.next_steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      </Section>

      <Section title="All claims" count={cf.claims.length}>
        <ul className="space-y-1">
          {cf.claims.map((c) => {
            const ch = checks.get(c.id);
            return (
              <li key={c.id}>
                <button onClick={() => onClaim(c.id)} className="w-full text-left flex gap-2 items-start rounded px-2 py-1.5 hover:bg-panel-2" data-claim-row={c.id}>
                  <StatusDot status={ch?.status} />
                  <span className="font-mono text-[11.5px] text-ink-3 w-8 shrink-0 pt-[2px]">{c.id}</span>
                  <span className="text-[10.5px] uppercase tracking-wide font-semibold text-ink-3 w-[66px] shrink-0 pt-[3px]">{TYPE_STYLE[c.type]}</span>
                  <span className="text-[13px] leading-snug">{c.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>
        </div>
      </details>
    </div>
  );
}

export function StatusDot({ status }: { status?: ClaimCheck["status"] }) {
  const map = { pass: ["var(--pass)", "✓"], warn: ["var(--warn)", "!"], fail: ["var(--fail)", "✕"] } as const;
  const [c, g] = map[status ?? "fail"];
  return (
    <span className="w-4 h-4 shrink-0 mt-[1px] rounded-full grid place-items-center text-[10px] font-bold text-white" style={{ background: c }} aria-label={status}>
      {g}
    </span>
  );
}

export function SysTag({ s }: { s: keyof typeof SYSTEM_SHORT }) {
  const c = sysColor(s);
  return (
    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap" style={{ color: c, background: `color-mix(in srgb, ${c} 14%, transparent)` }}>
      {SYSTEM_SHORT[s] ?? s}
    </span>
  );
}

function VerifiedLine({ checks }: { checks: Map<string, ClaimCheck> }) {
  const all = [...checks.values()];
  const pass = all.filter((c) => c.status === "pass").length;
  const bad = all.length - pass;
  return (
    <div className="border-t border-line py-3 flex items-center gap-2 text-[13.5px]" data-testid="verified-line">
      <StatusDot status={bad ? "warn" : "pass"} />
      <span>
        <span className="font-semibold">{pass} of {all.length} claims</span> traced to a bank record by code
        {bad ? <span className="text-ink-3">, {bad} flagged</span> : null}
      </span>
    </div>
  );
}
