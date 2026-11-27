// Tools the agent can call. Each maps to one mock bank system.
import { Bank, SystemError, type ToolResult } from "../bank/api";
import type { SystemId } from "../bank/types";
import { CASE_FILE_SCHEMA } from "./casefile";

const fn = (name: string, description: string, properties: Record<string, unknown>, required: string[]) => ({
  type: "function" as const,
  function: { name, description, parameters: { type: "object", properties, required } },
});
const str = (description: string) => ({ type: "string", description });

export const TOOL_DEFS = [
  fn("kyc_search_customers", "Customer / KYC system. Search customers by account number or by name.", {
    account_number: str("Account number, e.g. ACC-12345"), name: str("Full or partial customer name"),
  }, []),
  fn("kyc_get_customer", "Customer / KYC system. Full customer profile: occupation, expected activity, KYC refresh date, alternate IDs used by other systems.", {
    customer_id: str("e.g. CUS-12345"),
  }, ["customer_id"]),
  fn("transactions_list", "Core banking transactions for one account in a date range. Paginated: if next_cursor is not null, call again with it to get the next page.", {
    account_number: str("e.g. ACC-12345"), from: str("YYYY-MM-DD inclusive"), to: str("YYYY-MM-DD inclusive"), cursor: str("next_cursor from the previous page"),
  }, ["account_number", "from", "to"]),
  fn("counterparty_lookup", "Counterparty / entity register. Look up a payee or payer by name. Returns up to 3 candidate entities with a match score.", {
    name: str("Name as it appears on the payment"),
  }, ["name"]),
  fn("prior_sars_search", "Prior SAR filings (legacy system). Search by the customer's legacy core number.", {
    legacy_customer_number: str("8-digit legacy core number"),
  }, ["legacy_customer_number"]),
  fn("related_cases_search", "Case management. Prior alerts and investigations for a customer, with analyst notes.", {
    customer_id: str("e.g. CUS-12345"),
  }, ["customer_id"]),
  fn("news_search", "News / adverse media search. Returns titles and snippets only.", { query: str("Search terms") }, ["query"]),
  fn("news_get_article", "News / adverse media. Full text of one article.", { article_id: str("e.g. N-1234") }, ["article_id"]),
  {
    type: "function" as const,
    function: {
      name: "submit_case_file",
      description: "Submit the finished case file. Call this exactly once, at the end.",
      parameters: CASE_FILE_SCHEMA,
    },
  },
];

export const TOOL_SYSTEM: Record<string, SystemId> = {
  kyc_search_customers: "kyc", kyc_get_customer: "kyc", transactions_list: "transactions", counterparty_lookup: "counterparties",
  prior_sars_search: "prior_sars", related_cases_search: "related_cases", news_search: "news", news_get_article: "news",
};

export interface ToolOutcome {
  system: SystemId;
  ok: boolean;
  status: number;
  content: string; // exactly what the model sees
  records: { id: string; view: string }[];
}

export function callTool(bank: Bank, name: string, args: Record<string, string>): ToolOutcome {
  const system = TOOL_SYSTEM[name];
  if (!system) return { system: "kyc", ok: false, status: 400, content: `Unknown tool ${name}`, records: [] };
  try {
    let r: ToolResult;
    switch (name) {
      case "kyc_search_customers": r = bank.kycSearch(args); break;
      case "kyc_get_customer": r = bank.kycGet(args as { customer_id: string }); break;
      case "transactions_list": r = bank.transactionsList(args as { account_number: string; from: string; to: string; cursor?: string }); break;
      case "counterparty_lookup": r = bank.counterpartyLookup(args as { name: string }); break;
      case "prior_sars_search": r = bank.priorSarsSearch(args as { legacy_customer_number: string }); break;
      case "related_cases_search": r = bank.relatedCasesSearch(args as { customer_id: string }); break;
      case "news_search": r = bank.newsSearch(args as { query: string }); break;
      default: r = bank.newsGetArticle(args as { article_id: string });
    }
    return { system, ok: true, status: 200, content: JSON.stringify(r.data), records: r.records };
  } catch (e) {
    if (e instanceof SystemError) return { system, ok: false, status: e.status, content: JSON.stringify({ error: e.message }), records: [] };
    throw e;
  }
}
