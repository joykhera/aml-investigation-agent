import type { SystemId } from "@/bank/types";
import type { Disposition } from "@/agent/casefile";

export const SYSTEM_ORDER: SystemId[] = ["kyc", "transactions", "counterparties", "prior_sars", "related_cases", "news"];

export const SYSTEM_SHORT: Record<SystemId, string> = {
  kyc: "KYC",
  transactions: "Transactions",
  counterparties: "Counterparties",
  prior_sars: "Prior SARs",
  related_cases: "Related cases",
  news: "News",
};

export const sysColor = (s: SystemId) => `var(--sys-${s})`;

export const TOOL_LABEL: Record<string, string> = {
  kyc_search_customers: "Search customers",
  kyc_get_customer: "Open customer profile",
  transactions_list: "List transactions",
  counterparty_lookup: "Look up counterparty",
  prior_sars_search: "Search prior SARs",
  related_cases_search: "Search related cases",
  news_search: "Search news",
  news_get_article: "Open article",
};

export const DISPOSITION: Record<Disposition, { label: string; tone: string }> = {
  escalate: { label: "Escalate for SAR decision", tone: "fail" },
  close: { label: "Close, no further action", tone: "pass" },
  request_information: { label: "Request more information", tone: "warn" },
};

export const fmtDuration = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};

export const usd = (minor: number) => (minor / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export function argSummary(tool: string, args: Record<string, string> = {}): string {
  if (tool === "transactions_list") return `${args.account_number} · ${args.from} → ${args.to}${args.cursor ? " · next page" : ""}`;
  return Object.values(args).filter(Boolean).join(" · ");
}

export function pretty(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
