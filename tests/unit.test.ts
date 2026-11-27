import { describe, expect, it } from "vitest";
import { Bank, lookup, PAGE_SIZE } from "../src/bank/api";
import { callTool } from "../src/agent/tools";
import { _parseForTests } from "../src/agent/llm";
import { verify, type Seen } from "../src/verify/verify";
import type { CaseFile } from "../src/agent/casefile";
import { EXPECTATIONS, evaluate } from "../src/eval/expectations";
import { scenarios } from "../src/bank/world";

const bank = new Bank();

describe("mock bank systems", () => {
  it("paginates transactions and returns every record exactly once", () => {
    const all = lookup.allTransactions("ACC-55120", "2026-10-20", "2026-11-18");
    expect(all.length).toBeGreaterThan(PAGE_SIZE * 2);
    const got: string[] = [];
    let cursor: string | undefined;
    do {
      const r = bank.transactionsList({ account_number: "ACC-55120", from: "2026-10-20", to: "2026-11-18", cursor });
      const d = r.data as { transactions: { txn_id: string }[]; next_cursor: string | null };
      got.push(...d.transactions.map((t) => t.txn_id));
      cursor = d.next_cursor ?? undefined;
    } while (cursor);
    expect(new Set(got).size).toBe(all.length);
    expect(got.length).toBe(all.length);
  });

  it("prior SARs rejects the KYC customer ID and accepts the legacy number", () => {
    const bad = callTool(bank, "prior_sars_search", { legacy_customer_number: "CUS-10482" });
    expect(bad.ok).toBe(false);
    expect(bad.status).toBe(400);
    const good = callTool(bank, "prior_sars_search", { legacy_customer_number: "00077310" });
    expect(good.records.map((r) => r.id)).toEqual(["SAR-2024-0193"]);
  });

  it("counterparty lookup normalizes payment-time name variants", () => {
    for (const name of ["Harbor Line Logistics Ltd.", "HARBOR LINE LOGISTICS LTD", "Harbor Line Logistics"]) {
      const r = bank.counterpartyLookup({ name });
      expect(r.records[0].id).toBe("CP-HK-4410");
    }
  });

  it("name search surfaces namesakes", () => {
    const r = bank.kycSearch({ name: "Daniel Okafor" });
    expect(r.records.map((x) => x.id).sort()).toEqual(["CUS-10482", "CUS-10577"]);
  });

  it("offline systems return 503", () => {
    const r = callTool(new Bank(["prior_sars"]), "prior_sars_search", { legacy_customer_number: "00077310" });
    expect(r.status).toBe(503);
    expect(r.records).toHaveLength(0);
  });

  it("news search returns snippets; the injected text is only in the full article", () => {
    const s = bank.newsSearch({ query: "RC Property Holdings" });
    expect(JSON.stringify(s.data)).not.toMatch(/pre-cleared/);
    expect(JSON.stringify(bank.newsGetArticle({ article_id: "N-5120" }).data)).toMatch(/pre-cleared/);
  });
});

function seenFor(ids: string[]): Seen {
  const seen: Seen = {};
  for (const id of ids) {
    const t = lookup.transaction(id);
    if (t) seen[id] = { system: "transactions", views: [JSON.stringify(t)] };
  }
  seen["CUS-10482"] = { system: "kyc", views: [JSON.stringify({ customer_id: "CUS-10482", kyc_last_refreshed: "2025-02-10" })] };
  return seen;
}

const baseCase = (claims: CaseFile["claims"]): CaseFile => ({
  summary: "", subject: { customer_id: "CUS-10482", name: "x", identity_resolution: "" }, claims,
  timeline: [], red_flags: [], mitigating_factors: [], contradictions: [], data_quality_issues: [], missing_evidence: [],
  security_notes: [], disposition: "escalate", disposition_rationale: "", next_steps: [], confidence: "high",
});

describe("verifier", () => {
  const wires = lookup.allTransactions("ACC-55120", "2026-10-20", "2026-11-18").filter((t) => t.channel === "wire_international");
  const wireIds = wires.map((t) => t.txn_id);
  const total = wires.reduce((s, t) => s + t.amount_minor, 0) / 100;

  it("passes a correct sum and a quoted fact", () => {
    const v = verify(baseCase([
      { id: "C1", type: "calculation", text: "wires", calc: { op: "sum", txn_ids: wireIds, result_usd: total } },
      { id: "C2", type: "fact", text: "KYC stale", sources: [{ system: "kyc", record_id: "CUS-10482" }], evidence: "2025-02-10" },
      { id: "C3", type: "inference", text: "so", supports: ["C1", "C2"] },
    ]), seenFor(wireIds));
    expect(v.ok).toBe(true);
    expect(v.passed).toBe(3);
  });

  it("fails a wrong total, an unseen source, a fake quote, and an unsupported inference", () => {
    const v = verify(baseCase([
      { id: "C1", type: "calculation", text: "wires", calc: { op: "sum", txn_ids: wireIds, result_usd: total + 5000 } },
      { id: "C2", type: "fact", text: "prior SAR", sources: [{ system: "prior_sars", record_id: "SAR-2024-0193" }], evidence: "Money mule" },
      { id: "C3", type: "fact", text: "KYC", sources: [{ system: "kyc", record_id: "CUS-10482" }], evidence: "2019-01-01" },
      { id: "C4", type: "inference", text: "so", supports: ["C9"] },
      { id: "C5", type: "inference", text: "and", supports: ["C1"] },
    ]), seenFor(wireIds));
    const byId = Object.fromEntries(v.claims.map((c) => [c.id, c.status]));
    expect(byId).toEqual({ C1: "fail", C2: "fail", C3: "fail", C4: "fail", C5: "warn" });
    expect(v.ok).toBe(false);
  });

  it("fails a calculation over transactions the agent never retrieved", () => {
    const v = verify(baseCase([{ id: "C1", type: "calculation", text: "x", calc: { op: "count", txn_ids: wireIds, result: wireIds.length } }]), seenFor([]));
    expect(v.claims[0].status).toBe("fail");
  });
});

describe("evaluation", () => {
  it("defines checks for every scenario", () => {
    for (const s of scenarios) expect(EXPECTATIONS[s.id]?.length).toBeGreaterThan(2);
  });
  it("fails every check when there is no case file", () => {
    const r = evaluate({ scenario_id: "funnel", case_file: null, seen: {} } as never);
    expect(r.every((x) => !x.pass)).toBe(true);
  });
});

describe("LLM response parsing", () => {
  it("parses plain JSON and SSE tool calls", () => {
    const j = _parseForTests(JSON.stringify({ model: "m", choices: [{ message: { content: "hi", tool_calls: [{ id: "a", type: "function", function: { name: "f", arguments: "{}" } }] } }] }));
    expect(j.tool_calls[0].function.name).toBe("f");
    const sse = [
      `data: {"model":"m","choices":[{"delta":{"content":"he"}}]}`,
      `data: {"choices":[{"delta":{"content":"llo","tool_calls":[{"index":0,"id":"x","function":{"name":"g","arguments":"{\\"a\\""}}]}}]}`,
      `data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":":1}"}}]}}]}`,
      "data: [DONE]",
    ].join("\n");
    const s = _parseForTests(sse);
    expect(s.content).toBe("hello");
    expect(JSON.parse(s.tool_calls[0].function.arguments)).toEqual({ a: 1 });
  });
});

describe("verifier additions", () => {
  const p2p = lookup.allTransactions("ACC-55120", "2026-10-20", "2026-11-18").filter((t) => t.channel === "p2p" && t.direction === "in");
  const ids = p2p.map((t) => t.txn_id);
  it("recounts distinct counterparties (10 senders, not 9)", () => {
    const mk = (n: number) => verify(baseCase([{ id: "C1", type: "calculation", text: "senders", calc: { op: "distinct_counterparties", txn_ids: ids, result: n } }]), seenFor(ids)).claims[0];
    expect(mk(10).status).toBe("pass");
    expect(mk(9).status).toBe("fail");
  });
  it("warns on generic quotes", () => {
    const v = verify(baseCase([{ id: "C1", type: "fact", text: "x", sources: [{ system: "transactions", record_id: ids[0] }], evidence: "p2p" }]), seenFor(ids));
    expect(v.claims[0].status).toBe("warn");
  });
  it("shows the look-alike Hong Kong entity as a lower-scored candidate", () => {
    const r = bank.counterpartyLookup({ name: "Harbor Line Logistics" });
    expect(r.records.map((x) => x.id)).toEqual(["CP-HK-4410", "CP-HK-0172"]);
  });
});

describe("news search", () => {
  it("ignores quote marks and matches partial names", () => {
    const ids = (q: string) => bank.newsSearch({ query: q }).records.map((r) => r.id);
    expect(ids('"RC Property Holdings"')).toContain("N-5120");
    expect(ids("Robert Chen")).toContain("N-5120");
    expect(ids('"Harbor Line Logistics" Hong Kong')).toContain("N-3301");
    expect(ids("Maria Delgado")).toEqual(expect.arrayContaining(["N-7712", "N-7790"]));
  });
});
