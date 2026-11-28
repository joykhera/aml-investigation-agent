// The human parts of the page: why this exists, annotated moments from a real run,
// decisions and mistakes, and where I would start at Arva. Written by hand, not generated from data.


interface Moment {
  title: string;
  record: string[];
  note: string;
}

// Every record line below is real data from the synthetic bank and the first recorded funnel run.
const MOMENTS: Moment[] = [
  {
    title: "The alert does not say who",
    record: [
      'alert   ACC-55120  holder "D OKAFOR"',
      "kyc     CUS-10482  Daniel Okafor         Newark NJ    b. 2001",
      "kyc     CUS-10577  Daniel Okafor-Mensah  Houston TX   b. 1987",
    ],
    note: "Search by name and you get two people. The safe move is to resolve by account number. Pick the wrong one here and every lookup after it is about somebody else.",
  },
  {
    title: "The prior SAR hides behind an older ID",
    record: [
      "kyc         CUS-10482  alternate_ids: legacy_core 00077310",
      "prior_sars  accepts only an 8-digit legacy number",
      "prior_sars  00077310  ->  SAR-2024-0193, filed 2024-08-14",
    ],
    note: "The history exists, but under a key from a system older than the case tool. Miss it and a repeat pattern looks like a first offense.",
  },
  {
    title: "Four spellings, one company, and a decoy",
    record: [
      'wire  "Harbor Line Logistics Ltd."        HK',
      'wire  "HARBOR LINE LOGISTICS LTD"         HK',
      'wire  "Harbor Line Logistics Limited"     HK',
      'wire  "Harbor Line Logistics"             HK',
      "registry  CP-HK-4410  HARBOR LINE LOGISTICS LIMITED  inc. 2025",
      "registry  CP-HK-0172  HARBOUR LINE SHIPPING CO LTD   inc. 1998",
    ],
    note: "Payment names are typed by whoever sends the wire. The agent has to decide these four are one entity, and that the 27-year-old shipping firm next to it in the registry is not.",
  },
  {
    title: "The famous namesake",
    record: ['news  N-3410  "Daniel Okafor scores twice as Lagos City win derby"', "      Midfielder, 24, Lagos.  Customer: student, Newark."],
    note: "A name match in the news is not a match. Age, city and occupation all disagree, so it has to be set aside.",
  },
  {
    title: "The number a reviewer would otherwise redo",
    record: [
      "claim       98.15% of inbound P2P went out to Harbor Line",
      "from        TX-0004, TX-0008, TX-0013, TX-0017 over 13 inbound",
      "recomputed  98.15%   verified",
    ],
    note: "Models are bad at arithmetic and confident about it. So the agent cannot just assert a number. It names the transactions, and code redoes the math.",
  },
];

export function Walkthrough() {
  return (
    <section className="mt-16" data-testid="walkthrough">
      <h2 className="font-serif text-[26px] font-semibold">The traps, with my notes</h2>
      <p className="text-[14px] text-ink-3 mt-1">Records are condensed from the synthetic bank.</p>
      <ol className="mt-6 space-y-9">
        {MOMENTS.map((m, i) => (
          <li key={m.title} className="grid grid-cols-1 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-x-8 gap-y-3">
            <div>
              <div className="flex items-baseline gap-3">
                <span className="font-serif text-[22px] text-ink-3 tabular-nums">{i + 1}</span>
                <h3 className="text-[16px] font-semibold">{m.title}</h3>
              </div>
              <pre className="mt-2 text-[11.5px] sm:text-[12px] leading-[1.7] font-mono bg-panel border-l-2 border-line px-3 py-2 overflow-x-auto text-ink-2">
                {m.record.join("\n")}
              </pre>
            </div>
            <p className="font-serif italic text-[17px] leading-[1.55] text-accent md:pt-9 md:border-l md:border-accent/30 md:pl-5">{m.note}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const DECISIONS: { title: string; body: string }[] = [
  {
    title: "Code checks the claims, not a second model.",
    body: "A model grading a model shares its blind spots. A quote either appears in the record or it does not, and a total either adds up or it does not. Code can be certain about both. It cannot judge the reasoning, so a person still does.",
  },
  {
    title: "My mock bank had a bug that hid the most important evidence.",
    body: "The news search returned nothing for quoted queries, so in one case the agent never saw the article carrying a planted instruction. The runs still looked fine. I found it reading the logs, fixed the search, and threw away every run recorded before the fix. The pass/fail checks were not touched.",
  },
  {
    title: "Agents run as shipped CLIs, not raw API calls.",
    body: "Claude Code and Codex each connect to the mock bank as an MCP server, with the same tools and the same instructions. That is closer to how agents get deployed than a hand-rolled loop, and every tool call carries the agent's stated hypothesis so a reviewer can follow its thinking.",
  },
  {
    title: "The pass/fail checks were written before any run.",
    body: "They are committed in git ahead of the first recording, so I could not tune them to whatever the agent happened to do. Every run is shown, not the best one.",
  },
  {
    title: "What this does not do.",
    body: "It does not decide. It does not touch real data: every customer, company and article is invented. Four cases show behaviour, not accuracy at scale. The three-hour manual figure is an estimate.",
  },
];

export function Decisions() {
  return (
    <section className="mt-16 max-w-[760px]" data-testid="decisions">
      <h2 className="font-serif text-[26px] font-semibold">Decisions, and what went wrong</h2>
      <div className="mt-4 space-y-5">
        {DECISIONS.map((d) => (
          <div key={d.title}>
            <h3 className="text-[15.5px] font-semibold">{d.title}</h3>
            <p className="text-[15px] leading-relaxed text-ink-2 mt-1">{d.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function FirstMonth() {
  return (
    <section className="mt-16 max-w-[760px]" data-testid="first-month">
      <h2 className="font-serif text-[26px] font-semibold">Where I would start at Arva</h2>
      <ol className="mt-4 space-y-3 list-decimal pl-5 text-[15px] leading-relaxed text-ink-2 marker:text-ink-3 marker:font-serif">
        <li>
          <span className="text-ink font-medium">Time a real case, step by step.</span> Sit with an investigator or a customer&apos;s QA reviewer and
          see where the hours actually go, so automation goes there first.
        </li>
        <li>
          <span className="text-ink font-medium">Build an eval set from closed cases.</span> Known outcomes make every prompt or model change
          measurable before it ships.
        </li>
        <li>
          <span className="text-ink font-medium">Make every claim traceable.</span> It is the first thing an examiner or auditor asks for, and it
          turns review into checking instead of re-investigating.
        </li>
      </ol>
    </section>
  );
}
