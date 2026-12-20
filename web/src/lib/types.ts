// Mirrors docs/SPEC.md section 5 exactly. The backend's pydantic schemas are the same shapes.
export type Lang = "en" | "hi" | "kn";
export type Money = number;

export interface User {
  id: string; role: "customer" | "agent"; name: string; business?: string; city?: string; lang: Lang;
  avatar_initials: string; trusted_contact?: { name: string; relation: string; phone_masked: string };
}

export type TxnStatus = "success" | "pending" | "failed" | "reversed";
export interface RightsClock {
  rule_id: string; rule_title: string; source: string; tat_days: number; txn_at: string; deadline_at: string; now: string;
  state: "within_tat" | "breached" | "resolved"; hours_left: number; compensation_per_day: Money; compensation_accrued: Money;
  auto_credit_note: string; ombudsman: { eligible: boolean; eligible_from?: string; url: string; note: string };
}
export interface Txn {
  id: string; direction: "in" | "out"; amount: Money; counterparty: string; counterparty_vpa_masked: string; status: TxnStatus;
  debited: boolean; rail: "UPI" | "UPI-QR" | "UPI-Collect" | "Card" | "Wallet"; category: string; created_at: string; utr: string;
  note?: string; rights?: RightsClock | null; risk?: { level: "none" | "caution" | "danger"; reasons: string[] } | null; case_id?: string | null;
}
export interface TrustReceipt {
  id: string; title: string; created_at: string; observed: string[]; recommendation: string; why: string[]; risks: string[];
  next_steps: string[]; verified: string[]; not_verified: string[]; sources: { label: string; ref: string }[]; ai_used: boolean;
}
export type CaseStatus = "submitted" | "verified" | "in_review" | "action_required" | "resolved" | "rejected" | "escalated";
export interface CaseEvent { id: string; at: string; actor: "customer" | "agent" | "system" | "saathi"; status?: CaseStatus; title: string; detail?: string }
export interface Case {
  id: string; user_id: string; txn_id?: string | null;
  category: "failed_debit" | "pending_receipt" | "fraud" | "wrong_transfer" | "duplicate" | "screenshot" | "refund" | "other";
  title: string; description: string; channel: "voice" | "chat" | "app"; status: CaseStatus; priority: "p1" | "p2" | "p3";
  created_at: string; updated_at: string; assigned_to?: string | null; amount?: Money | null; rights?: RightsClock | null;
  events: CaseEvent[]; ai_summary?: string | null; resolution?: string | null; breach_risk: "low" | "medium" | "high"; receipt?: TrustReceipt | null;
}
export interface AgentCase extends Case { customer?: User; txn?: Txn | null }

export interface FinanceSummary {
  balance: Money; safe_to_spend: Money;
  safe_to_spend_breakdown: { label: string; amount: Money; kind: "balance" | "commitment" | "buffer" | "excluded" }[];
  pending_in: Money; pending_in_count: number;
  today: { earned: Money; spent: Money; txn_count: number; vs_avg_pct: number };
  week: { earned: Money; spent: Money }; month: { earned: Money; spent: Money; net: Money };
  daily: { date: string; earned: Money; spent: Money }[]; weekly: { week: string; earned: Money; spent: Money }[];
  hour_heatmap: number[][];
  volatility: { cv: number; label: "steady" | "variable" | "very variable"; lean_week: Money; good_week: Money };
  top_customers: { name: string; amount: Money; count: number }[]; category_spend: { category: string; amount: Money }[];
  upcoming: { title: string; amount: Money; due_at: string; kind: "emi" | "bill" | "rent" | "savings" }[];
}

export type UiOp =
  | { op: "navigate"; route: string }
  | { op: "open_sheet"; sheet: "afford" | "scan" | "goal" | "credit" | "policy" | "golden_hour" | "case"; params?: Record<string, unknown> }
  | { op: "highlight"; target: string }
  | { op: "card"; card: SaathiCard }
  | { op: "role"; role: string; user_id: string; person: string; title: string; level: string; color: string }
  | { op: "view"; view: string; id?: string | null }
  | { op: "viz"; title: string; insight?: string | null; cards: { type: string; title: string; unit?: string; subtitle?: string; items: Record<string, unknown>[] }[] }
  | { op: "confirm"; question?: string | null; clear?: boolean }
  | { op: "toast"; title: string; message?: string | null; tone?: "ok" | "info" | "warn" | "bad" };

export interface AffordResult {
  amount: Money; purpose: string; by_date: string; verdict: "yes" | "tight" | "short"; safe_to_spend: Money; shortfall: Money;
  expected_in_by_date: Money; options: { id: string; title: string; detail: string; action?: UiOp }[]; receipt: TrustReceipt;
}
export interface Goal { id: string; name: string; target: Money; saved: Money; mode: "percent" | "fixed"; value: number; created_at: string; emoji: string }
export interface SavingsSim {
  weeks_p10: number; weeks_p50: number; weeks_p90: number; eta_p50: string; per_week_p50: Money;
  fan: { week: number; p10: Money; p50: Money; p90: Money }[]; lean_week_saving: Money; note: string;
}
export interface CreditOffer {
  id: string; lender: string; product: string; apr_pct: number; processing_fee_pct: number; min_amount: Money; max_amount: Money;
  tenures: number[]; illustrative: true; disclosure: string;
}
export interface CreditCheck {
  offer_id: string; amount: Money; tenure_months: number; emi: Money; total_interest: Money; processing_fee: Money; total_payable: Money;
  apr_pct: number; emi_to_income_lean: number; emi_to_income_typical: number; verdict: "comfortable" | "stretch" | "risky";
  max_safe_emi: Money; suggested_amount?: Money | null;
  schedule: { month: number; emi: Money; principal: Money; interest: Money; balance: Money }[]; receipt: TrustReceipt;
}
export interface InsuranceProduct {
  id: string; name: string; insurer: string; kind: "shop" | "health" | "accident" | "income"; premium_year: Money; per_day: Money;
  cover: Money; highlights: string[]; exclusions: string[]; clauses: { id: string; title: string; text: string }[]; illustrative: true;
}
export interface PolicyAnswer {
  product_id: string; question: string; answer: string; covered: "yes" | "no" | "partly" | "unclear";
  citations: { clause_id: string; title: string; quote: string }[]; ai_used: boolean;
}
export interface ScanFlag { id: string; label: string; explanation: string; severity: "low" | "medium" | "high"; spans: [number, number][] }
export interface ScanResult {
  id: string; verdict: "safe" | "caution" | "danger"; confidence: "low" | "medium" | "high"; headline: string; flags: ScanFlag[];
  advice: string[]; checked: string[]; not_checked: string[]; pattern?: string | null; receipt: TrustReceipt; ai_used: boolean;
}
export type GoldenStepId = "call_1930" | "block" | "report_portal" | "raise_dispute" | "preserve_evidence";
export interface GoldenHour {
  id: string; started_at: string; fraud_at: string; elapsed_minutes: number; window: "golden" | "urgent" | "late"; recovery_hint: string;
  extracted: { amount?: Money | null; when?: string | null; channel?: string | null; scammer_handle?: string | null; txn_id?: string | null; story_summary: string };
  steps: { id: GoldenStepId; title: string; detail: string; done: boolean; action?: UiOp }[];
  report_text: string; case_id?: string | null; ai_used: boolean;
}

export type SaathiCard =
  | { type: "txn"; txn: Txn } | { type: "case"; case: Case } | { type: "rights"; rights: RightsClock; txn: Txn }
  | { type: "afford"; result: AffordResult } | { type: "scan"; result: ScanResult } | { type: "goal"; goal: Goal; sim: SavingsSim }
  | { type: "credit"; result: CreditCheck } | { type: "policy"; answer: PolicyAnswer } | { type: "golden_hour"; gh: GoldenHour }
  | { type: "summary"; summary: Pick<FinanceSummary, "today" | "week" | "month" | "safe_to_spend" | "pending_in"> }
  | { type: "confirm"; title: string; lines: string[]; confirm_text: string; cancel_text: string }
  | { type: "receipt"; receipt: TrustReceipt }
  | { type: "xray"; score: number; band: "genuine" | "review" | "fake"; title: string; case_id?: string | null; image?: string | null; screen_id?: string | null;
      parts: { kind: "screenshot" | "message" | "link"; verdict: "ok" | "warn" | "bad" | "unknown"; title: string; lines: string[]; score?: number | null }[] };

export interface BrainReply {
  say: string; display: string; kind: "data" | "clarification" | "refusal" | "smalltalk"; options: string[];
  ui: { ops: UiOp[] } | null;
  data: { intent: string; lang: Lang; session_id: string; ai_used: boolean; turn_id: string; suggestions: string[]; display?: string };
}
export interface AuditEvent { id: string; ts: string; request_id?: string; actor: string; action: string; entity?: string; entity_id?: string; details?: Record<string, unknown> }
export interface AgentMetrics {
  open: number; breached: number; at_risk: number; resolved_7d: number; median_resolution_hours: number; tat_compliance_pct: number;
  compensation_accrued_total: Money; compensation_avoided_est: Money; scams_flagged_7d: number; golden_hour_cases: number;
  by_category: Record<string, number>; by_channel: Record<string, number>; daily_cases: { date: string; opened: number; resolved: number }[];
  deflection_rate_pct: number;
}
