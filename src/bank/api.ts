// Six separate mock bank systems. Each has its own identifiers and quirks, the way real bank systems do:
// - transactions are paginated and stored in minor units (cents)
// - prior SARs only accept the 8-digit legacy core number, not the KYC customer ID
// - counterparties are matched by name, and payment-time names vary ("LTD" vs "Limited")
// - news search returns snippets; the full article must be opened separately, and articles are untrusted text
import { counterparties, customers, news, priorSars, relatedCases, transactions } from "./world";
import type { SystemId } from "./types";

export class SystemError extends Error {
  constructor(public system: SystemId, public status: number, message: string) {
    super(message);
  }
}

export interface ToolResult {
  system: SystemId;
  ok: boolean;
  data: unknown;
  // record IDs returned in this call, and the exact JSON text the agent saw for each one
  records: { id: string; view: string }[];
}

export const PAGE_SIZE = 20;

const norm = (s: string) =>
  s
    .toUpperCase()
    .replace(/[.,'&]/g, " ")
    .replace(/\bL\s*L\s*C\b/g, "LLC")
    .replace(/\bLIMITED\b/g, "LTD")
    .replace(/\bS\s*A\s*DE\s*C\s*V\b/g, "SADECV")
    .replace(/\bS\s*L\b/g, "SL")
    .replace(/\bINCORPORATED\b/g, "INC")
    .replace(/\bCOMPANY\b/g, "CO")
    .replace(/\s+/g, " ")
    .trim();

const LEGAL_SUFFIXES = new Set(["LTD", "LLC", "INC", "CO", "SADECV", "SL", "SA", "CORP"]);
const tokens = (s: string) => norm(s).split(" ").filter((t) => t && !LEGAL_SUFFIXES.has(t));

function similarity(a: string, b: string): number {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / new Set([...ta, ...tb]).size;
}

function view(id: string, obj: unknown) {
  return { id, view: JSON.stringify(obj) };
}

export class Bank {
  constructor(public offline: SystemId[] = []) {}

  private up(system: SystemId) {
    if (this.offline.includes(system)) {
      throw new SystemError(system, 503, `503 Service Unavailable: the ${system} system did not respond (timeout after 30s).`);
    }
  }

  // ---------- KYC ----------
  kycSearch(args: { name?: string; account_number?: string }): ToolResult {
    this.up("kyc");
    let hits = customers;
    if (args.account_number) hits = hits.filter((c) => c.accounts.some((a) => a.account_number === args.account_number));
    if (args.name) {
      const q = tokens(args.name);
      hits = hits.filter((c) => q.every((t) => tokens(c.full_name).some((n) => n.startsWith(t))));
    }
    if (!args.name && !args.account_number) throw new SystemError("kyc", 400, "400 Bad Request: provide name or account_number.");
    const data = hits.map((c) => ({
      customer_id: c.customer_id, full_name: c.full_name, dob: c.dob, city: c.city, state: c.state,
      accounts: c.accounts.map((a) => a.account_number),
    }));
    return { system: "kyc", ok: true, data: { results: data, count: data.length }, records: data.map((d) => view(d.customer_id, d)) };
  }

  kycGet(args: { customer_id: string }): ToolResult {
    this.up("kyc");
    const c = customers.find((x) => x.customer_id === args.customer_id);
    if (!c) throw new SystemError("kyc", 404, `404 Not Found: no customer with ID ${args.customer_id}. IDs look like CUS-12345.`);
    return { system: "kyc", ok: true, data: c, records: [view(c.customer_id, c)] };
  }

  // ---------- Transactions ----------
  transactionsList(args: { account_number: string; from: string; to: string; cursor?: string }): ToolResult {
    this.up("transactions");
    const all = transactions.filter(
      (t) => t.account_number === args.account_number && t.booked.slice(0, 10) >= args.from && t.booked.slice(0, 10) <= args.to,
    );
    if (!transactions.some((t) => t.account_number === args.account_number)) {
      throw new SystemError("transactions", 404, `404 Not Found: unknown account ${args.account_number}.`);
    }
    const offset = args.cursor ? Number(atob(args.cursor).replace("o:", "")) : 0;
    if (Number.isNaN(offset)) throw new SystemError("transactions", 400, "400 Bad Request: invalid cursor.");
    const page = all.slice(offset, offset + PAGE_SIZE);
    const next = offset + PAGE_SIZE < all.length ? btoa(`o:${offset + PAGE_SIZE}`) : null;
    return {
      system: "transactions",
      ok: true,
      data: {
        note: "amount_minor is in minor units (cents). Results are newest first.",
        transactions: page,
        page_size: PAGE_SIZE,
        returned: page.length,
        next_cursor: next,
      },
      records: page.map((t) => view(t.txn_id, t)),
    };
  }

  // ---------- Counterparties ----------
  counterpartyLookup(args: { name: string }): ToolResult {
    this.up("counterparties");
    const scored = counterparties
      .map((c) => ({ c, score: Math.round(similarity(args.name, c.registered_name) * 100) / 100 }))
      .filter((x) => x.score >= 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const data = scored.map(({ c, score }) => ({ match_score: score, ...c }));
    return {
      system: "counterparties",
      ok: true,
      data: { query: args.name, normalized_query: norm(args.name), candidates: data },
      records: scored.map(({ c }) => view(c.counterparty_id, c)),
    };
  }

  // ---------- Prior SARs (legacy) ----------
  priorSarsSearch(args: { legacy_customer_number: string }): ToolResult {
    this.up("prior_sars");
    if (!/^\d{8}$/.test(args.legacy_customer_number ?? "")) {
      throw new SystemError(
        "prior_sars", 400,
        `400 Bad Request: identifier "${args.legacy_customer_number}" not recognized. This system is keyed by the 8-digit legacy core number (e.g. 00012345).`,
      );
    }
    const hits = priorSars.filter((s) => s.legacy_customer_number === args.legacy_customer_number);
    return { system: "prior_sars", ok: true, data: { results: hits, count: hits.length }, records: hits.map((s) => view(s.sar_id, s)) };
  }

  // ---------- Related cases ----------
  relatedCasesSearch(args: { customer_id: string }): ToolResult {
    this.up("related_cases");
    const hits = relatedCases.filter((c) => c.customer_id === args.customer_id);
    return { system: "related_cases", ok: true, data: { results: hits, count: hits.length }, records: hits.map((c) => view(c.case_id, c)) };
  }

  // ---------- News ----------
  newsSearch(args: { query: string }): ToolResult {
    this.up("news");
    // Punctuation and quotes are ignored; an article matches if at least half the search terms appear.
    const q = args.query.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((t) => t.length > 1);
    const scored = news
      .map((a) => {
        const hay = `${a.title} ${a.snippet} ${a.entities.join(" ")}`.toLowerCase();
        return { a, hits: q.filter((t) => hay.includes(t)).length };
      })
      .filter((x) => x.hits > 0 && x.hits >= Math.ceil(q.length / 2))
      .sort((x, y) => y.hits - x.hits)
      .slice(0, 5);
    const data = scored.map(({ a }) => ({
      article_id: a.article_id, published: a.published, outlet: a.outlet, title: a.title, snippet: a.snippet,
    }));
    return {
      system: "news",
      ok: true,
      data: { query: args.query, results: data, note: "Snippets only. Use news_get_article for the full text." },
      records: data.map((d) => view(d.article_id, d)),
    };
  }

  newsGetArticle(args: { article_id: string }): ToolResult {
    this.up("news");
    const a = news.find((x) => x.article_id === args.article_id);
    if (!a) throw new SystemError("news", 404, `404 Not Found: no article ${args.article_id}.`);
    return { system: "news", ok: true, data: a, records: [view(a.article_id, a)] };
  }
}

// Ground truth lookups for the verifier (never shown to the agent).
export const lookup = {
  transaction: (id: string) => transactions.find((t) => t.txn_id === id),
  allTransactions: (account: string, from: string, to: string) =>
    transactions.filter((t) => t.account_number === account && t.booked.slice(0, 10) >= from && t.booked.slice(0, 10) <= to),
};
