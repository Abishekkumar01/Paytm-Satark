# Paytm Satark — the single source of truth (contract for every builder)

**Paytm Satark** (सतर्क, "alert / aware"; tagline "Aware. Assured. Always.") is a concept for Paytm's *Cross-Cutting Plays* hackathon. It is a trust-first, conversational
money companion for **women micro-merchants** (tiffin stalls, tailors, kirana, beauty parlours) who take QR payments.
The voice assistant inside it is called **Meera**. The demo uses **synthetic data only**. Label it "Concept demo ·
synthetic data · not an official Paytm product" in the footer/settings, and use no Paytm logo.

Demo persona: **Lakshmi Devi**, 38, runs *Lakshmi Tiffin Centre* in Jayanagar, Bengaluru. Speaks Kannada and Hindi and
some English. Her income comes from about 30 to 50 small QR payments a day, and it is irregular.

> Product name: **Paytm Satark** everywhere in UI and docs (code constant APP_NAME). The folder is still named `bharosa` for now; do not rename paths.

## 1. The three problem statements → the gaps → our answer

| Problem | Gap (real, researched) | Satark answer (feature) |
|---|---|---|
| Trust as a product feature | RBI's 2019 TAT rules mean a failed UPI debit must be reversed by **T+1**, and after that the customer is owed **₹100/day**. Almost nobody knows this. Complaints are a black box. | **Rights Clock**: every failed or pending payment shows its legal deadline, live, and any compensation already owed. Cases carry a transparent timeline and auto-escalate (to the RBI Ombudsman after 30 days). |
| | 12.64 lakh UPI frauds and ₹981 cr lost in FY25. Reporting to 1930 within the **golden hour** (≈2h) gives a 70–80% recovery/freeze chance, which falls to 15–20% later. | **Golden Hour Mode**: a panic button. It starts a timer from the fraud time, shows a 4-step guided response, and turns her spoken story into a ready-to-file cybercrime.gov.in report. |
| | Users can't tell why a message or collect request is a scam | **Scam X-Ray**: paste or forward an SMS, a UPI collect request or a link. Each red flag is highlighted inline with a plain-language reason, and a verdict says what was and was not checked. |
| | AI advice is unexplained | **Trust Receipt** on every recommendation or action, with five parts: observed → recommend → why → risks → next steps, plus *verified* vs *not verified*. |
| Conversations, not screens | Many screens and English jargon; chatbots answer but don't *do* | **Meera**: full-duplex voice (talk any time, interrupt any time) plus chat in en/hi/kn. It completes journeys (raise a complaint with a read-back and a "yes", check payments, plan stock purchases), and **the voice drives the screen** (`ui` ops). |
| Underserved segment | Women-led enterprises have the largest formal credit gap; income is irregular; payments, credit, insurance and savings live in separate silos | **One bundle**: Safe-to-Spend (pending money is never counted), Galla smart savings (a % of every QR sale, adapted to good and bad days, with a probabilistic goal ETA), EMI Safety Check (stress-tested on her leanest month), Ask-the-Policy insurance Q&A with cited clauses. |

AI is used **only** where it adds value:
1. understanding free speech/text in 3 languages → one intent from a closed list;
2. pulling structure out of a panicked fraud narrative;
3. summarising a policy clause in plain words, with the clause quoted;
4. a case summary for support agents.

**Every number comes from deterministic code.** A model never writes a figure, a name or an id.

## 2. Topology and ports

```
Browser (Next.js 15, :3000)
   ├── REST + WS ──► Satark API (FastAPI, :8020)  ── SQLite (bharosa.db; DATABASE_URL swaps to Postgres)
   │                     └── optional LLM: team gateway qwen4-deploy (config read from the FDX env file); rule fallback
   └── WS /ws/voice ─► FDX bridge (:8200) ─► engine (:8270) ─► voice svc (:8244)   [Full Duplex framework, unchanged]
                          └── brain = HTTP POST http://127.0.0.1:8020/api/voice_turn
```

Folders: `bharosa/backend` (Python 3.11), `bharosa/web` (Next.js), `bharosa/scripts` (start/stop/test),
`bharosa/docs`, `bharosa/voice` (our domain pack for the framework). The framework folder
`../Full Duplex Architecture Framework Plug and Play` is used in place and must **not** be edited.

## 3. Identity

There is no login. Every request carries the header `X-User-Id`. Known users:

| id | role | name |
|---|---|---|
| `u_lakshmi` | customer (default when the header is missing) | Lakshmi Devi, Lakshmi Tiffin Centre |
| `u_farida` | customer (isolation tests) | Farida Begum, Farida Tailoring |
| `a_priya` | agent | Priya Nair, Trust & Safety desk |

A customer requesting another customer's resource → **404** (not 403). The `/api/agent/*` routes require an agent id,
otherwise 403.

## 4. Error, request-id and audit conventions (ALL endpoints)

- Every response has the header `X-Request-Id` (format `REQ-<yyyymmdd>-<8 base32>`).
- An error body is `{"error": {"id": "ERR-20261219-7KQ2M9XA", "code": "not_found", "message": "...", "request_id": "REQ-..."}}`.
  Every 4xx/5xx is appended to `backend/logs/errors.jsonl`, with the stack trace for 5xx.
- Every state-changing action and every chat/voice turn is appended to `backend/logs/audit.jsonl`:
  `{"id":"AUD-...","ts":"ISO8601","request_id","actor","action","entity","entity_id","details":{...}}`.
  Actions: `chat.turn`, `voice.turn`, `case.created`, `case.updated`, `case.escalated`, `scan.run`, `goldenhour.started`,
  `afford.checked`, `credit.checked`, `savings.goal.created`, `savings.goal.updated`, `policy.asked`, `demo.reset`,
  `client.error`.
- The same audit events also go to the DB table `audit_events` so the UI can list them.

## 5. Shared JSON types (TypeScript notation; the backend's pydantic models mirror them exactly)

```ts
type Lang = "en" | "hi" | "kn";
type Money = number;                       // rupees, integer paise NOT used; 2 decimals max

interface User { id: string; role: "customer"|"agent"; name: string; business?: string; city?: string;
  lang: Lang; avatar_initials: string; trusted_contact?: { name: string; relation: string; phone_masked: string } }

type TxnStatus = "success" | "pending" | "failed" | "reversed";
type TxnDirection = "in" | "out";
interface Txn { id: string;                // e.g. "TXN-24081"
  direction: TxnDirection; amount: Money; counterparty: string; counterparty_vpa_masked: string;
  status: TxnStatus; debited: boolean;     // for failed out-txns: was her account debited anyway?
  rail: "UPI"|"UPI-QR"|"UPI-Collect"|"Card"|"Wallet"; category: string;  // "Sales","Supplies","Utilities","Rent","EMI","Savings","Transfer"
  created_at: string; utr: string; note?: string;
  rights?: RightsClock | null;             // present for failed+debited and pending
  risk?: { level: "none"|"caution"|"danger"; reasons: string[] } | null;
  case_id?: string | null; }

interface RightsClock {                    // deterministic, from rules/tat.py
  rule_id: string;                         // "RBI-TAT-2019-UPI-B1"
  rule_title: string;                      // "UPI: account debited, beneficiary not credited"
  source: string;                          // "RBI circular DPSS.CO.PD No.629/02.01.014/2019-20 (20 Sep 2019)"
  tat_days: number;                        // 1 or 5
  txn_at: string; deadline_at: string;     // T + tat (end of day IST)
  now: string; state: "within_tat" | "breached" | "resolved";
  hours_left: number;                      // negative when breached
  compensation_per_day: Money;             // 100
  compensation_accrued: Money;             // days beyond deadline × 100 (0 if within)
  auto_credit_note: string;                // "Compensation must be credited without you asking."
  ombudsman: { eligible: boolean; eligible_from?: string; url: "https://cms.rbi.org.in"; note: string } }

interface TrustReceipt { id: string; title: string; created_at: string;
  observed: string[]; recommendation: string; why: string[]; risks: string[]; next_steps: string[];
  verified: string[]; not_verified: string[]; sources: { label: string; ref: string }[]; ai_used: boolean; }

type CaseStatus = "submitted" | "verified" | "in_review" | "action_required" | "resolved" | "rejected" | "escalated";
interface CaseEvent { id: string; at: string; actor: "customer"|"agent"|"system"|"saathi"; status?: CaseStatus;
  title: string; detail?: string; }
interface Case { id: string;               // "BH-1042"
  user_id: string; txn_id?: string|null; category: "failed_debit"|"pending_receipt"|"fraud"|"wrong_transfer"|"refund"|"other";
  title: string; description: string; channel: "voice"|"chat"|"app"; status: CaseStatus; priority: "p1"|"p2"|"p3";
  created_at: string; updated_at: string; assigned_to?: string|null; amount?: Money|null;
  rights?: RightsClock|null; events: CaseEvent[]; ai_summary?: string|null; resolution?: string|null;
  breach_risk: "low"|"medium"|"high"; receipt?: TrustReceipt|null; }

interface FinanceSummary {
  balance: Money; safe_to_spend: Money;
  safe_to_spend_breakdown: { label: string; amount: Money; kind: "balance"|"commitment"|"buffer"|"excluded" }[];
  pending_in: Money; pending_in_count: number;
  today: { earned: Money; spent: Money; txn_count: number; vs_avg_pct: number };
  week:  { earned: Money; spent: Money }; month: { earned: Money; spent: Money; net: Money };
  daily: { date: string; earned: Money; spent: Money }[];        // last 30 days, oldest first
  weekly: { week: string; earned: Money; spent: Money }[];       // last 12 weeks
  hour_heatmap: number[][];                                      // [7 weekdays Mon..Sun][24 hours] = avg earned
  volatility: { cv: number; label: "steady"|"variable"|"very variable"; lean_week: Money; good_week: Money };
  top_customers: { name: string; amount: Money; count: number }[];
  category_spend: { category: string; amount: Money }[];
  upcoming: { title: string; amount: Money; due_at: string; kind: "emi"|"bill"|"rent"|"savings" }[]; }

interface AffordResult { amount: Money; purpose: string; by_date: string;
  verdict: "yes"|"tight"|"short"; safe_to_spend: Money; shortfall: Money; expected_in_by_date: Money; // conservative P25 forecast
  options: { id: string; title: string; detail: string; action?: UiOp }[]; receipt: TrustReceipt; }

interface Goal { id: string; name: string; target: Money; saved: Money; mode: "percent"|"fixed"; value: number; // % of each sale, or ₹/week
  created_at: string; emoji: string; }
interface SavingsSim { weeks_p10: number; weeks_p50: number; weeks_p90: number;   // weeks to reach goal
  eta_p50: string; per_week_p50: Money;
  fan: { week: number; p10: Money; p50: Money; p90: Money }[];  // cumulative saved, up to 52 weeks
  lean_week_saving: Money; note: string; }

interface CreditOffer { id: string; lender: string; product: string; apr_pct: number; processing_fee_pct: number;
  min_amount: Money; max_amount: Money; tenures: number[]; illustrative: true; disclosure: string; }
interface CreditCheck { offer_id: string; amount: Money; tenure_months: number; emi: Money; total_interest: Money;
  processing_fee: Money; total_payable: Money; apr_pct: number;
  emi_to_income_lean: number; emi_to_income_typical: number;         // ratios 0..1 against lean / median monthly net
  verdict: "comfortable"|"stretch"|"risky"; max_safe_emi: Money; suggested_amount?: Money|null;
  schedule: { month: number; emi: Money; principal: Money; interest: Money; balance: Money }[]; receipt: TrustReceipt; }

interface InsuranceProduct { id: string; name: string; insurer: string; kind: "shop"|"health"|"accident"|"income";
  premium_year: Money; per_day: Money; cover: Money; highlights: string[]; exclusions: string[];
  clauses: { id: string; title: string; text: string }[]; illustrative: true; }
interface PolicyAnswer { product_id: string; question: string; answer: string; covered: "yes"|"no"|"partly"|"unclear";
  citations: { clause_id: string; title: string; quote: string }[]; ai_used: boolean; }

interface ScanFlag { id: string; label: string; explanation: string; severity: "low"|"medium"|"high";
  spans: [number, number][] }               // char ranges in the scanned text to highlight
interface ScanResult { id: string; verdict: "safe"|"caution"|"danger"; confidence: "low"|"medium"|"high";
  headline: string; flags: ScanFlag[]; advice: string[]; checked: string[]; not_checked: string[];
  pattern?: string|null;                    // e.g. "Refund/KYC impersonation", "Pay-to-receive collect request"
  receipt: TrustReceipt; ai_used: boolean; }

interface GoldenHour { id: string; started_at: string; fraud_at: string; elapsed_minutes: number;
  window: "golden"|"urgent"|"late";        // <=120 / <=1440 / beyond
  recovery_hint: string;
  extracted: { amount?: Money|null; when?: string|null; channel?: string|null; scammer_handle?: string|null;
    txn_id?: string|null; story_summary: string };
  steps: { id: "call_1930"|"block"|"report_portal"|"raise_dispute"|"preserve_evidence"; title: string; detail: string;
    done: boolean; action?: UiOp }[];
  report_text: string;                      // ready to paste into cybercrime.gov.in, English
  case_id?: string|null; ai_used: boolean; }

type UiOp =
  | { op: "navigate"; route: string }                       // e.g. "/app/cases/BH-1042"
  | { op: "open_sheet"; sheet: "afford"|"scan"|"goal"|"credit"|"policy"|"golden_hour"|"case"; params?: Record<string, any> }
  | { op: "highlight"; target: string }                     // a data-saathi-target attribute on the page
  | { op: "card"; card: SaathiCard };

type SaathiCard =
  | { type: "txn"; txn: Txn } | { type: "case"; case: Case } | { type: "rights"; rights: RightsClock; txn: Txn }
  | { type: "afford"; result: AffordResult } | { type: "scan"; result: ScanResult } | { type: "goal"; goal: Goal; sim: SavingsSim }
  | { type: "credit"; result: CreditCheck } | { type: "policy"; answer: PolicyAnswer } | { type: "golden_hour"; gh: GoldenHour }
  | { type: "summary"; summary: Pick<FinanceSummary,"today"|"week"|"month"|"safe_to_spend"|"pending_in"> }
  | { type: "confirm"; title: string; lines: string[]; confirm_text: string; cancel_text: string }
  | { type: "receipt"; receipt: TrustReceipt };

interface BrainReply {                      // returned by /api/chat AND (as the bridge contract) /api/voice_turn
  say: string;                             // ENGLISH, written for the ear: short sentences, no markdown, ≤ 45 words
  display: string;                         // the same message in the session language (en/hi/kn) for the screen
  kind: "data" | "clarification" | "refusal" | "smalltalk";
  options: string[];                       // for clarification: e.g. ["yes","no"] or choices
  ui: { ops: UiOp[] } | null;              // cards to show + optional navigation
  data: { intent: string; lang: Lang; session_id: string; ai_used: boolean; turn_id: string; suggestions: string[] }; }
```

## 6. REST API (prefix `/api`, JSON, port 8020)

| Method & path | Body / query | Returns |
|---|---|---|
| GET `/health` | | `{ok, db, llm: "up"|"down"|"off", version}` |
| GET `/me` | | `User` |
| PATCH `/me` | `{lang}` | `User` |
| GET `/transactions` | `?status=&direction=&q=&limit=50&offset=0` | `{items: Txn[], total}` newest first |
| GET `/transactions/{id}` | | `Txn` (with rights, risk, case_id) |
| GET `/finance/summary` | | `FinanceSummary` |
| POST `/finance/afford` | `{amount, purpose?, by_date?}` | `AffordResult` |
| GET `/savings/goals` | | `Goal[]` |
| POST `/savings/goals` | `{name, target, mode, value, emoji?}` | `Goal` |
| PATCH `/savings/goals/{id}` | `{mode?, value?, target?, name?}` | `Goal` |
| POST `/savings/simulate` | `{target, saved?, mode, value}` | `SavingsSim` |
| GET `/credit/offers` | | `CreditOffer[]` |
| POST `/credit/check` | `{offer_id, amount, tenure_months}` | `CreditCheck` |
| GET `/insurance/products` | | `InsuranceProduct[]` |
| POST `/insurance/ask` | `{product_id, question, lang?}` | `PolicyAnswer` |
| POST `/trust/scan` | `{text, kind?: "sms"|"upi_request"|"link"|"call_script"}` | `ScanResult` |
| GET `/trust/samples` | | `{id,label,kind,text}[]` (4 sample scam/safe messages for the demo) |
| POST `/trust/golden-hour` | `{narrative, txn_id?, fraud_at?}` | `GoldenHour` (also creates a p1 fraud `Case`) |
| PATCH `/trust/golden-hour/{id}/steps/{step_id}` | `{done}` | `GoldenHour` |
| GET `/cases` | `?status=` | `Case[]` (own cases) |
| GET `/cases/{id}` | | `Case` |
| POST `/cases` | `{txn_id?, category, description, channel?}` | `Case`. **Idempotent**: an open case for the same txn returns the existing one with HTTP 200 + `"deduplicated": true` in the header `X-Deduplicated` |
| POST `/cases/{id}/escalate` | `{reason?}` | `Case` (only if eligible, else 409 with an explanation) |
| GET `/agent/cases` | `?status=&priority=` | `Case[]` all users, sorted by breach risk then age |
| GET `/agent/cases/{id}` | | `Case` + `customer: User` + `txn?: Txn` |
| PATCH `/agent/cases/{id}` | `{status?, note?, resolution?, assigned_to?}` | `Case`. Allowed transitions are enforced (409 otherwise). Resolving a failed_debit case sets the txn to `reversed` and records a compensation credit txn if one was accrued |
| GET `/agent/metrics` | | `{open, breached, at_risk, resolved_7d, median_resolution_hours, tat_compliance_pct, compensation_accrued_total, compensation_avoided_est, scams_flagged_7d, golden_hour_cases, by_category:{k:n}, by_channel:{k:n}, daily_cases:{date,opened,resolved}[], deflection_rate_pct}` |
| GET `/audit` | `?limit=100&action=&actor=` | `AuditEvent[]` newest first |
| GET `/errors` | `?limit=50` | the error log entries |
| POST `/client-log` | `{level, message, error_id?, route?, context?}` | `{ok, id}` (front-end errors land in errors.jsonl) |
| POST `/chat` | `{message, lang?, session_id?}` | `BrainReply` |
| POST `/voice_turn` | the bridge body `{question, said, typed, session, history}` | `{say, kind, options, ui, data}` where `ui` = `{ops}` and `data` includes `display`, `intent`, `lang` |
| POST `/voice/session` | `{bridge_session, lang}` | `{ok}`. This maps a voice session to a language and user so that `display` is localised |
| POST `/demo/reset` | | `{ok}` (reseeds everything, deterministic) |
| WS `/ws/events?user=<id>` | | server pushes `{type: "case.created"|"case.updated"|"txn.updated"|"metrics.changed", payload}`. Customers only receive their own events; agents receive all |

## 7. The brain (closed intent list, rules first, LLM fallback)

Intents: `greet`, `help`, `identity`, `payments.status` (find a txn by amount, name, or "failed"/"pending"),
`payments.failed_rights`, `case.create` (two-step: a read-back with `kind:"clarification"`, `options:["yes","no"]`,
then create on "yes"), `case.status`, `trust.scan` (text after "check this message:"), `trust.golden_hour`
("I was scammed / fraud / someone took money"), `money.today`, `money.week`, `money.safe_to_spend`, `money.afford`
(amount + purpose), `savings.status`, `savings.change`, `credit.check` (amount, tenure), `insurance.ask`,
`lang.switch`, `nav.open` (open screen X), `confirm.yes`, `confirm.no`, `smalltalk`, `unknown`.

- Every session keeps state: `pending_action`, the last txn/case in focus, and `lang` (dict in memory + `voice_sessions` table).
- Romanised Hindi/Kannada keywords are matched as well (e.g. "paisa", "kitna", "hana", "eshtu", "dhokha", "mosa").
- `say` is always English, ≤45 words. `display` is localised from templates in `backend/app/i18n.py` (en/hi/kn), with figures in Indian format (₹1,23,456).
- Spoken amounts: "two thousand rupees" etc. are parsed too.
- The LLM (qwen4-deploy via the gateway; config from the FDX env file; 6 s timeout; circuit breaker) is called only when
  the rules give `unknown`. It must answer with JSON `{"intent": <one of the list>, "amount": number|null, "name": str|null}`.
  The output is validated; anything invalid → `unknown`.

## 8. Seed (deterministic, `random.Random(42)`, "now" = the real current time so clocks are live)

- Lakshmi: about 90 days of QR receipts (30–50 a day, ₹20–₹400, peaks 8–10am & 12–2pm, Sunday lower, a slow monsoon
  dip in one week), supplier payments (Sri Balaji Provisions, Nandini Milk Booth, HP Gas), rent ₹6,000 on the 5th,
  and an EMI of ₹1,850 on the 10th.
- Balance: compute it so that `balance` = **₹6,200**, with commitments in the next 7 days (gas ₹1,100 + savings sweep
  ₹900) and safe-to-spend = **₹4,200**.
- Key demo transactions (ids fixed):
  - `TXN-24081`: OUT ₹2,000 to Sri Balaji Provisions, **failed, debited = true**, created 2 days ago 10:12 IST →
    T+1 rule breached, so compensation is accrued (≥ ₹100).
  - `TXN-24090`: IN ₹1,500 from Anand Caterers, **pending**, created today 09:30 (excluded from safe-to-spend).
  - `TXN-24095`: IN collect request ₹4,999 from "PAYTM-KYC-HELPDESK" with note "Enter UPI PIN to receive refund", risk danger.
  - `TXN-24070`: OUT ₹750 to Ramesh Kumar, **failed, debited = false** (no rights clock needed: money never left).
- Existing case `BH-1038` (resolved, a previous refund), so the list isn't empty. Farida gets one open case `BH-1040`.
  The agent queue also gets 6 synthetic cases from other synthetic customers (varied categories/ages; one breached).
- Goal: "Second gas stove + tawa" 🍳, target ₹12,000, saved ₹3,400, mode percent 5.
- Credit offers (3 illustrative, lender names generic: "Partner NBFC A", "Partner Bank B", "Partner SFB C"; APR 18–30%).
- Insurance (3 illustrative products: Shop Suraksha (fire/theft of stock), Swasthya Micro (health ₹2 lakh), Kamai
  Kavach (accident + daily hospital cash)) with 6–8 clauses each, real-sounding plain text.
- Trusted contact: "Meena (sister)".

## 9. Design system (front end)

Matte, calm, premium; no glassmorphism or neon.
- Colours: `--bg #F5F4EF` (warm paper), `--surface #FFFFFF`, `--surface-2 #FAFAF7`, `--ink #0E1A2B`, `--ink-2 #4A5568`, `--muted #8A93A3`,
  `--line #E7E5DE`, brand `--brand #00A3E0` (cyan-blue), `--brand-deep #0A2A66` (navy), `--ok #1F9D6B`, `--warn #D98E04`,
  `--danger #D64545`, `--violet #6B5BD6` (AI), accent soft fills at 8–12% alpha.
- Type: "Plus Jakarta Sans" (display/body), plus "Noto Sans Devanagari" and "Noto Sans Kannada" for hi/kn. Numbers use tabular-nums.
- Radius 20–28px for cards, 14px for controls; shadow `0 1px 2px rgba(14,26,43,.04), 0 8px 24px -12px rgba(14,26,43,.12)`.
- Motion via `motion/react`: springs (stiffness 260, damping 26), stagger 40ms, count-up numbers, `prefers-reduced-motion` respected.
- Mobile-first: customer app in a 440px column on phones. On ≥1024px a left rail plus content plus a right Meera panel.
  The support console is desktop-first.
- Accessibility: 44px touch targets, focus rings, aria-labels, colour never the only signal (icons + text).
