// The human parts of the page, kept short: how I built it so the results can be trusted, and where I'd start at Arva.
const REPO = "https://github.com/joykhera/aml-investigation-agent";

const receipts = (runs: number): { big: string; line: string; sub: string; href?: string }[] => [
  { big: "0", line: "models grading models", sub: "Code re-reads every quote and redoes every sum." },
  { big: "1st", line: "checks before runs", sub: "Pass/fail rules committed before any agent ran.", href: `${REPO}/blob/main/src/eval/expectations.ts` },
  { big: "1", line: "bug in my own bank", sub: "Found it in the logs. Threw out every run before the fix." },
  { big: String(runs), line: "runs, all shown", sub: "Same tools, same prompt, real CLIs. No cherry-picking." },
];

export function Receipts({ runs }: { runs: number }) {
  return (
    <section className="mt-16" data-testid="receipts">
      <h2 className="font-serif text-[24px] font-semibold">Why you can trust the scorecard</h2>
      <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
        {receipts(runs).map((r) => {
          const body = (
            <>
              <div className="text-[44px] leading-none text-accent" style={{ fontFamily: "var(--font-hand)", fontWeight: 700 }}>{r.big}</div>
              <div className="font-semibold text-[14.5px] mt-1">{r.line}</div>
              <div className="text-[13px] text-ink-2 mt-1 leading-snug">{r.sub}</div>
            </>
          );
          return r.href ? (
            <a key={r.line} href={r.href} className="rounded-lg border border-line bg-panel p-4 hover:bg-panel-2">{body}</a>
          ) : (
            <div key={r.line} className="rounded-lg border border-line bg-panel p-4">{body}</div>
          );
        })}
      </div>
      <p className="text-[12.5px] text-ink-3 mt-3">All data is invented. The agent recommends; a human decides.</p>
    </section>
  );
}

const STEPS = ["Time a real case, step by step", "Turn closed cases into an eval set", "Make every claim traceable"];

export function FirstMonth() {
  return (
    <section className="mt-14" data-testid="first-month">
      <h2 className="font-serif text-[24px] font-semibold">My first month at Arva</h2>
      <ol className="mt-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-0">
        {STEPS.map((s, i) => (
          <li key={s} className="flex sm:items-center">
            <span className="rounded-full border border-ink px-4 py-2 text-[14px] font-medium">
              <span className="mr-2 text-accent" style={{ fontFamily: "var(--font-hand)", fontWeight: 700, fontSize: 19 }}>{i + 1}</span>
              {s}
            </span>
            {i < STEPS.length - 1 && <span className="hidden sm:inline text-ink-3 text-[22px] px-3" aria-hidden>→</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
