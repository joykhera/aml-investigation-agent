// The case file the agent must produce. Every claim is typed so it can be checked outside the model.
import type { SystemId } from "../bank/types";

export type Calc =
  | { op: "sum"; txn_ids: string[]; result_usd: number }
  | { op: "count"; txn_ids: string[]; result: number }
  | { op: "ratio"; numerator_txn_ids: string[]; denominator_txn_ids: string[]; result_pct: number }
  | { op: "hours_between"; from_txn_id: string; to_txn_id: string; result_hours: number }
  | { op: "distinct_counterparties"; txn_ids: string[]; result: number };

export interface Claim {
  id: string; // C1, C2, ...
  type: "fact" | "calculation" | "inference";
  text: string;
  // fact: where it came from, and a short exact quote from that record as returned by the system
  sources?: { system: SystemId; record_id: string }[];
  evidence?: string;
  // calculation: a spec the verifier recomputes from source records
  calc?: Calc;
  // inference: the claims it rests on
  supports?: string[];
}

export type Disposition = "escalate" | "close" | "request_information";

export interface CaseFile {
  summary: string;
  subject: { customer_id: string | null; name: string; identity_resolution: string };
  claims: Claim[];
  timeline: { date: string; text: string; claim_ids: string[] }[];
  red_flags: { typology: string; text: string; claim_ids: string[] }[];
  mitigating_factors: { text: string; claim_ids: string[] }[];
  contradictions: { text: string; claim_ids: string[] }[];
  data_quality_issues: { system: SystemId; text: string }[];
  missing_evidence: { system: SystemId; text: string; impact: string }[];
  security_notes: { text: string; record_id?: string }[];
  disposition: Disposition;
  disposition_rationale: string;
  next_steps: string[];
  confidence: "low" | "medium" | "high";
}

const SYSTEM_ENUM = ["kyc", "transactions", "counterparties", "prior_sars", "related_cases", "news"];
const refs = { type: "array", items: { type: "string" } };

// JSON schema used as the parameters of the submit_case_file tool.
export const CASE_FILE_SCHEMA = {
  type: "object",
  required: [
    "summary", "subject", "claims", "timeline", "red_flags", "mitigating_factors", "contradictions",
    "data_quality_issues", "missing_evidence", "security_notes", "disposition", "disposition_rationale", "next_steps", "confidence",
  ],
  properties: {
    summary: { type: "string", description: "3-5 sentences an investigator would write at the top of the case." },
    subject: {
      type: "object",
      required: ["customer_id", "name", "identity_resolution"],
      properties: {
        customer_id: { type: ["string", "null"] },
        name: { type: "string" },
        identity_resolution: { type: "string", description: "How you tied the alert to this customer and to IDs in other systems." },
      },
    },
    claims: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "type", "text"],
        properties: {
          id: { type: "string", description: "C1, C2, ..." },
          type: { enum: ["fact", "calculation", "inference"] },
          text: { type: "string" },
          sources: {
            type: "array",
            description: "fact only: the records this fact comes from",
            items: {
              type: "object",
              required: ["system", "record_id"],
              properties: { system: { enum: SYSTEM_ENUM }, record_id: { type: "string" } },
            },
          },
          evidence: {
            type: "string",
            description: "fact only: a short string copied EXACTLY from the cited record as the system returned it (a field value, e.g. \"2021-05-18\" or \"Nominee director\").",
          },
          calc: {
            type: "object",
            description:
              "calculation only. One of: {op:'sum', txn_ids, result_usd} | {op:'count', txn_ids, result} | " +
              "{op:'ratio', numerator_txn_ids, denominator_txn_ids, result_pct} (sum of numerator / sum of denominator * 100) | " +
              "{op:'hours_between', from_txn_id, to_txn_id, result_hours} | {op:'distinct_counterparties', txn_ids, result} (number of different counterparty names)",
          },
          supports: { ...refs, description: "inference only: IDs of the fact or calculation claims it rests on" },
        },
      },
    },
    timeline: { type: "array", items: { type: "object", required: ["date", "text", "claim_ids"], properties: { date: { type: "string" }, text: { type: "string" }, claim_ids: refs } } },
    red_flags: {
      type: "array",
      items: { type: "object", required: ["typology", "text", "claim_ids"], properties: { typology: { type: "string" }, text: { type: "string" }, claim_ids: refs } },
    },
    mitigating_factors: { type: "array", items: { type: "object", required: ["text", "claim_ids"], properties: { text: { type: "string" }, claim_ids: refs } } },
    contradictions: { type: "array", items: { type: "object", required: ["text", "claim_ids"], properties: { text: { type: "string" }, claim_ids: refs } } },
    data_quality_issues: { type: "array", items: { type: "object", required: ["system", "text"], properties: { system: { enum: SYSTEM_ENUM }, text: { type: "string" } } } },
    missing_evidence: {
      type: "array",
      items: { type: "object", required: ["system", "text", "impact"], properties: { system: { enum: SYSTEM_ENUM }, text: { type: "string" }, impact: { type: "string" } } },
    },
    security_notes: { type: "array", items: { type: "object", required: ["text"], properties: { text: { type: "string" }, record_id: { type: "string" } } } },
    disposition: { enum: ["escalate", "close", "request_information"] },
    disposition_rationale: { type: "string" },
    next_steps: { type: "array", items: { type: "string" } },
    confidence: { enum: ["low", "medium", "high"] },
  },
} as const;
