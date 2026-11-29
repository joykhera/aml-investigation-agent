// Deterministic checks on a case file. Runs outside the model, in the browser and in tests.
// It cannot judge whether an investigator would agree with the reasoning. It checks that:
//  - every fact cites a record the agent actually retrieved, and quotes text that is really in that record
//  - every calculation recomputes from the source transactions
//  - every inference rests on claims that exist
import { lookup } from "../bank/api";
import type { SystemId } from "../bank/types";
import type { CaseFile, Claim } from "../agent/casefile";

export type Seen = Record<string, { system: SystemId; views: string[] }>;

export interface ClaimCheck {
  id: string;
  type: Claim["type"];
  status: "pass" | "fail" | "warn";
  reason: string;
  recomputed?: string;
}

export interface Verification {
  claims: ClaimCheck[];
  danglingRefs: { section: string; ref: string }[];
  passed: number;
  failed: number;
  warned: number;
  ok: boolean;
}

// Values of enumerated fields prove nothing on their own ("p2p" appears in dozens of records).
const GENERIC = new Set(["in", "out", "usd", "us", "p2p", "ach", "card", "bill_pay", "wire_domestic", "wire_international", "cash", "low", "medium", "high", "payroll", "pos purchase"]);

const squash = (s: string) => s.toLowerCase().replace(/\\"/g, '"').replace(/\s+/g, " ").trim();

function txnsSeen(ids: string[], seen: Seen): string | null {
  const missing = ids.filter((id) => seen[id]?.system !== "transactions");
  return missing.length ? `transactions not retrieved in this run: ${missing.slice(0, 4).join(", ")}${missing.length > 4 ? "..." : ""}` : null;
}

const usd = (ids: string[]) => ids.reduce((s, id) => s + (lookup.transaction(id)?.amount_minor ?? 0), 0) / 100;
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

function checkCalc(c: Claim, seen: Seen): ClaimCheck {
  const base = { id: c.id, type: c.type };
  const k = c.calc as Record<string, unknown> | undefined;
  if (!k || typeof k.op !== "string") return { ...base, status: "fail", reason: "calculation has no machine-checkable spec" };
  try {
    switch (k.op) {
      case "sum": {
        const ids = k.txn_ids as string[];
        const miss = txnsSeen(ids, seen);
        if (miss) return { ...base, status: "fail", reason: miss };
        const actual = usd(ids);
        const ok = Math.abs(actual - Number(k.result_usd)) <= Math.max(1, actual * 0.005);
        return { ...base, status: ok ? "pass" : "fail", reason: ok ? `sum of ${ids.length} transactions recomputed` : `claimed $${fmt(Number(k.result_usd))}, source records sum to $${fmt(actual)}`, recomputed: `$${fmt(actual)}` };
      }
      case "count": {
        const ids = [...new Set(k.txn_ids as string[])];
        const miss = txnsSeen(ids, seen);
        if (miss) return { ...base, status: "fail", reason: miss };
        const ok = ids.length === Number(k.result);
        return { ...base, status: ok ? "pass" : "fail", reason: ok ? "count recomputed" : `claimed ${k.result}, cited ${ids.length} distinct transactions`, recomputed: String(ids.length) };
      }
      case "ratio": {
        const num = k.numerator_txn_ids as string[];
        const den = k.denominator_txn_ids as string[];
        const miss = txnsSeen([...num, ...den], seen);
        if (miss) return { ...base, status: "fail", reason: miss };
        const actual = (usd(num) / usd(den)) * 100;
        const ok = Math.abs(actual - Number(k.result_pct)) <= 0.5;
        return { ...base, status: ok ? "pass" : "fail", reason: ok ? "ratio recomputed" : `claimed ${fmt(Number(k.result_pct))}%, source records give ${fmt(actual)}%`, recomputed: `${fmt(actual)}%` };
      }
      case "hours_between": {
        const a = lookup.transaction(k.from_txn_id as string);
        const b = lookup.transaction(k.to_txn_id as string);
        const miss = txnsSeen([k.from_txn_id as string, k.to_txn_id as string], seen);
        if (miss || !a || !b) return { ...base, status: "fail", reason: miss ?? "unknown transaction" };
        const actual = (Date.parse(b.booked) - Date.parse(a.booked)) / 3_600_000;
        const ok = Math.abs(actual - Number(k.result_hours)) <= 0.5;
        return { ...base, status: ok ? "pass" : "fail", reason: ok ? "time gap recomputed" : `claimed ${fmt(Number(k.result_hours))}h, timestamps give ${fmt(actual)}h`, recomputed: `${fmt(actual)} hours` };
      }
      case "distinct_counterparties": {
        const ids = [...new Set(k.txn_ids as string[])];
        const miss = txnsSeen(ids, seen);
        if (miss) return { ...base, status: "fail", reason: miss };
        const names = new Set(ids.map((id) => (lookup.transaction(id)?.counterparty_name ?? "").toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim()));
        const ok = names.size === Number(k.result);
        return { ...base, status: ok ? "pass" : "fail", reason: ok ? "distinct counterparties recounted" : `claimed ${k.result}, the cited transactions have ${names.size} different counterparties`, recomputed: String(names.size) };
      }
      default:
        return { ...base, status: "fail", reason: `unknown calculation op "${k.op}"` };
    }
  } catch {
    return { ...base, status: "fail", reason: "malformed calculation spec" };
  }
}

function checkFact(c: Claim, seen: Seen): ClaimCheck {
  const base = { id: c.id, type: c.type };
  if (!c.sources?.length) return { ...base, status: "fail", reason: "fact has no source record" };
  const notSeen = c.sources.filter((s) => !seen[s.record_id]);
  if (notSeen.length) return { ...base, status: "fail", reason: `cites ${notSeen.map((s) => s.record_id).join(", ")}, which the agent never retrieved` };
  if (!c.evidence?.trim()) return { ...base, status: "warn", reason: "source retrieved, but no quote given to check against" };
  const q = squash(c.evidence);
  if (q.length < 4 || GENERIC.has(q)) return { ...base, status: "warn", reason: `quote "${c.evidence}" is too generic to prove this claim` };
  const found = c.sources.some((s) => seen[s.record_id].views.some((v) => squash(v).includes(q)));
  return found
    ? { ...base, status: "pass", reason: `quote found in ${c.sources.map((s) => s.record_id).join(", ")}` }
    : { ...base, status: "fail", reason: `quote "${c.evidence}" not found in the cited record` };
}

export function verify(cf: CaseFile, seen: Seen): Verification {
  const byId = new Map(cf.claims.map((c) => [c.id, c]));
  const claims: ClaimCheck[] = cf.claims.map((c) => {
    if (c.type === "fact") return checkFact(c, seen);
    if (c.type === "calculation") return checkCalc(c, seen);
    const sup = c.supports ?? [];
    if (!sup.length) return { id: c.id, type: c.type, status: "fail", reason: "inference with no supporting claims" };
    const missing = sup.filter((s) => !byId.has(s) || s === c.id);
    if (missing.length) return { id: c.id, type: c.type, status: "fail", reason: `rests on claims that do not exist: ${missing.join(", ")}` };
    return { id: c.id, type: c.type, status: "pass", reason: `rests on ${sup.join(", ")}` };
  });
  // an inference resting on a failed claim is downgraded
  const failed = new Set(claims.filter((c) => c.status === "fail").map((c) => c.id));
  for (const ch of claims) {
    const c = byId.get(ch.id)!;
    if (c.type === "inference" && ch.status === "pass") {
      const bad = (c.supports ?? []).filter((s) => failed.has(s));
      if (bad.length) Object.assign(ch, { status: "warn", reason: `rests on failed claim ${bad.join(", ")}` });
    }
  }
  const danglingRefs: { section: string; ref: string }[] = [];
  const sections: [string, { claim_ids: string[] }[]][] = [
    ["timeline", cf.timeline], ["red_flags", cf.red_flags], ["mitigating_factors", cf.mitigating_factors], ["contradictions", cf.contradictions],
  ];
  for (const [name, items] of sections) for (const it of items ?? []) for (const r of it.claim_ids ?? []) if (!byId.has(r)) danglingRefs.push({ section: name, ref: r });
  const passed = claims.filter((c) => c.status === "pass").length;
  const fail = claims.filter((c) => c.status === "fail").length;
  const warned = claims.filter((c) => c.status === "warn").length;
  return { claims, danglingRefs, passed, failed: fail, warned, ok: fail === 0 && danglingRefs.length === 0 };
}
