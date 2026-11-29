// Shared types for the synthetic bank. Six systems, each with its own identifiers, like a real bank.

export type SystemId = "kyc" | "transactions" | "counterparties" | "prior_sars" | "related_cases" | "news";

export const SYSTEMS: Record<SystemId, { label: string; keyedBy: string }> = {
  kyc: { label: "Customer / KYC", keyedBy: "customer ID (CUS-xxxxx)" },
  transactions: { label: "Transactions", keyedBy: "account number, paginated" },
  counterparties: { label: "Counterparties", keyedBy: "registered entity name" },
  prior_sars: { label: "Prior SARs", keyedBy: "legacy core number (8 digits)" },
  related_cases: { label: "Related cases", keyedBy: "customer ID" },
  news: { label: "News / adverse media", keyedBy: "free-text search" },
};

export interface Alert {
  alert_id: string;
  generated: string; // ISO date
  rule: string;
  description: string;
  account_number: string; // alerts arrive keyed by account, not customer
  account_holder_name: string;
  window: { from: string; to: string };
}

export interface Customer {
  customer_id: string;
  full_name: string;
  dob: string;
  city: string;
  state: string;
  country: string;
  occupation: string;
  declared_business: string | null;
  source_of_funds: string;
  expected_monthly_activity_usd: number;
  risk_rating: "low" | "medium" | "high";
  kyc_last_refreshed: string;
  accounts: { account_number: string; type: string; opened: string }[];
  alternate_ids: { system: string; id: string }[];
  related_parties?: { customer_id: string; relationship: string }[];
  notes?: string;
}

export interface Transaction {
  txn_id: string;
  account_number: string;
  booked: string; // ISO datetime
  direction: "in" | "out";
  amount_minor: number; // cents, as stored by the core system
  currency: string;
  channel: "ach" | "p2p" | "wire_domestic" | "wire_international" | "card" | "bill_pay" | "cash";
  counterparty_name: string; // free text, as captured at payment time
  counterparty_country: string;
  memo: string;
}

export interface Counterparty {
  counterparty_id: string;
  registered_name: string;
  country: string;
  registration_number: string;
  incorporated: string;
  entity_type: string;
  beneficial_owners: { name: string; role: string }[];
  first_seen_at_bank: string;
  notes: string;
}

export interface PriorSar {
  sar_id: string;
  legacy_customer_number: string;
  filed: string;
  activity_window: string;
  typology: string;
  amount_usd: number;
  narrative_summary: string;
}

export interface RelatedCase {
  case_id: string;
  customer_id: string;
  opened: string;
  closed: string | null;
  trigger: string;
  outcome: string;
  analyst_note: string;
}

export interface NewsArticle {
  article_id: string;
  published: string;
  outlet: string;
  title: string;
  snippet: string;
  body: string;
  entities: string[];
}

export interface CaseScenario {
  id: string;
  title: string;
  tagline: string;
  alert: Alert;
  offline: SystemId[]; // systems that are down for this run
  variantOf?: string;
  hard?: boolean; // added in the second, harder round; expectations committed before its first run
}
