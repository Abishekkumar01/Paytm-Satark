"""Pydantic models mirroring SPEC section 5 exactly.

WHY: the Next.js front end is built in parallel against the TypeScript shapes in docs/SPEC.md.
These models are the single Python mirror of that contract; every router returns them so a
field can never silently drift. Fields may only be ADDED here, never renamed or removed.
"""
from __future__ import annotations

from typing import Annotated, Any, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field

Lang = Literal["en", "hi", "kn"]
Money = float


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


# ---------------------------------------------------------------- users
class TrustedContact(_Model):
    name: str
    relation: str
    phone_masked: str


class User(_Model):
    id: str
    role: Literal["customer", "agent"]
    name: str
    business: Optional[str] = None
    city: Optional[str] = None
    lang: Lang = "en"
    avatar_initials: str
    trusted_contact: Optional[TrustedContact] = None


# ---------------------------------------------------------------- rights / receipts
class Ombudsman(_Model):
    eligible: bool
    eligible_from: Optional[str] = None
    url: Literal["https://cms.rbi.org.in"] = "https://cms.rbi.org.in"
    note: str


class RightsClock(_Model):
    rule_id: str
    rule_title: str
    source: str
    tat_days: int
    txn_at: str
    deadline_at: str
    now: str
    state: Literal["within_tat", "breached", "resolved"]
    hours_left: float
    compensation_per_day: Money
    compensation_accrued: Money
    auto_credit_note: str
    ombudsman: Ombudsman
    # ADDED (non-breaking): days beyond the deadline, and whether the clock is informational only.
    days_beyond: int = 0
    informational: bool = False


class Source(_Model):
    label: str
    ref: str


class TrustReceipt(_Model):
    id: str
    title: str
    created_at: str
    observed: list[str]
    recommendation: str
    why: list[str]
    risks: list[str]
    next_steps: list[str]
    verified: list[str]
    not_verified: list[str]
    sources: list[Source]
    ai_used: bool = False


class TxnRisk(_Model):
    level: Literal["none", "caution", "danger"]
    reasons: list[str]


class Txn(_Model):
    id: str
    direction: Literal["in", "out"]
    amount: Money
    counterparty: str
    counterparty_vpa_masked: str
    status: Literal["success", "pending", "failed", "reversed"]
    debited: bool
    rail: Literal["UPI", "UPI-QR", "UPI-Collect", "Card", "Wallet"]
    category: str
    created_at: str
    utr: str
    note: Optional[str] = None
    rights: Optional[RightsClock] = None
    risk: Optional[TxnRisk] = None
    case_id: Optional[str] = None


# ---------------------------------------------------------------- cases
CaseStatus = Literal["submitted", "verified", "in_review", "action_required", "resolved", "rejected", "escalated"]
CaseCategory = Literal["failed_debit", "pending_receipt", "fraud", "wrong_transfer", "duplicate", "screenshot", "refund", "other"]


class CaseEvent(_Model):
    id: str
    at: str
    actor: Literal["customer", "agent", "system", "saathi"]
    status: Optional[CaseStatus] = None
    title: str
    detail: Optional[str] = None


class Case(_Model):
    id: str
    user_id: str
    txn_id: Optional[str] = None
    category: CaseCategory
    title: str
    description: str
    channel: Literal["voice", "chat", "app"]
    status: CaseStatus
    priority: Literal["p1", "p2", "p3"]
    created_at: str
    updated_at: str
    assigned_to: Optional[str] = None
    amount: Optional[Money] = None
    rights: Optional[RightsClock] = None
    events: list[CaseEvent]
    ai_summary: Optional[str] = None
    resolution: Optional[str] = None
    breach_risk: Literal["low", "medium", "high"]
    receipt: Optional[TrustReceipt] = None
    # ADDED: whether /escalate would currently be accepted, with the reason (drives the UI button).
    escalation_eligible: bool = False
    escalation_note: Optional[str] = None
    allowed_transitions: list[str] = []


class AgentCase(Case):
    customer: User
    txn: Optional[Txn] = None


# ---------------------------------------------------------------- finance
class BreakdownItem(_Model):
    label: str
    amount: Money
    kind: Literal["balance", "commitment", "buffer", "excluded"]


class TodayStats(_Model):
    earned: Money
    spent: Money
    txn_count: int
    vs_avg_pct: float


class WeekStats(_Model):
    earned: Money
    spent: Money


class MonthStats(_Model):
    earned: Money
    spent: Money
    net: Money


class DailyPoint(_Model):
    date: str
    earned: Money
    spent: Money


class WeeklyPoint(_Model):
    week: str
    earned: Money
    spent: Money


class Volatility(_Model):
    cv: float
    label: Literal["steady", "variable", "very variable"]
    lean_week: Money
    good_week: Money


class TopCustomer(_Model):
    name: str
    amount: Money
    count: int


class CategorySpend(_Model):
    category: str
    amount: Money


class Upcoming(_Model):
    title: str
    amount: Money
    due_at: str
    kind: Literal["emi", "bill", "rent", "savings"]


class FinanceSummary(_Model):
    balance: Money
    safe_to_spend: Money
    safe_to_spend_breakdown: list[BreakdownItem]
    pending_in: Money
    pending_in_count: int
    today: TodayStats
    week: WeekStats
    month: MonthStats
    daily: list[DailyPoint]
    weekly: list[WeeklyPoint]
    hour_heatmap: list[list[float]]
    volatility: Volatility
    top_customers: list[TopCustomer]
    category_spend: list[CategorySpend]
    upcoming: list[Upcoming]


# ---------------------------------------------------------------- ui ops
class NavigateOp(_Model):
    op: Literal["navigate"] = "navigate"
    route: str


class OpenSheetOp(_Model):
    op: Literal["open_sheet"] = "open_sheet"
    sheet: Literal["afford", "scan", "goal", "credit", "policy", "golden_hour", "case"]
    params: Optional[dict[str, Any]] = None


class HighlightOp(_Model):
    op: Literal["highlight"] = "highlight"
    target: str


class CardOp(_Model):
    op: Literal["card"] = "card"
    card: "SaathiCard"


class RoleOp(_Model):
    """Switch the whole app to another desk (portal transition on the client)."""
    op: Literal["role"] = "role"
    role: str
    user_id: str
    person: str
    title: str
    level: str
    color: str


class ViewOp(_Model):
    """Open a section of the current desk (queue, case, alerts, beat, map, ladder...)."""
    op: Literal["view"] = "view"
    view: str
    id: Optional[str] = None


class VizOp(_Model):
    """Charts that build while Meera names each item (bars/donut/line/kpi/tiles/map/race)."""
    op: Literal["viz"] = "viz"
    title: str
    insight: Optional[str] = None
    cards: list[dict[str, Any]]


class ConfirmOp(_Model):
    op: Literal["confirm"] = "confirm"
    question: Optional[str] = None
    clear: bool = False


class ToastOp(_Model):
    op: Literal["toast"] = "toast"
    title: str
    message: Optional[str] = None
    tone: Literal["ok", "info", "warn", "bad"] = "info"


UiOp = Annotated[Union[NavigateOp, OpenSheetOp, HighlightOp, CardOp, RoleOp, ViewOp, VizOp, ConfirmOp, ToastOp],
                 Field(discriminator="op")]


class AffordOption(_Model):
    id: str
    title: str
    detail: str
    action: Optional[UiOp] = None


class AffordResult(_Model):
    amount: Money
    purpose: str
    by_date: str
    verdict: Literal["yes", "tight", "short"]
    safe_to_spend: Money
    shortfall: Money
    expected_in_by_date: Money
    options: list[AffordOption]
    receipt: TrustReceipt


# ---------------------------------------------------------------- savings
class Goal(_Model):
    id: str
    name: str
    target: Money
    saved: Money
    mode: Literal["percent", "fixed"]
    value: float
    created_at: str
    emoji: str


class FanPoint(_Model):
    week: int
    p10: Money
    p50: Money
    p90: Money


class SavingsSim(_Model):
    weeks_p10: int
    weeks_p50: int
    weeks_p90: int
    eta_p50: str
    per_week_p50: Money
    fan: list[FanPoint]
    lean_week_saving: Money
    note: str
    # ADDED: share of simulated runs that reach the target within 52 weeks (0..1).
    reach_prob_52w: float = 1.0


# ---------------------------------------------------------------- credit
class CreditOffer(_Model):
    id: str
    lender: str
    product: str
    apr_pct: float
    processing_fee_pct: float
    min_amount: Money
    max_amount: Money
    tenures: list[int]
    illustrative: Literal[True] = True
    disclosure: str


class ScheduleRow(_Model):
    month: int
    emi: Money
    principal: Money
    interest: Money
    balance: Money


class CreditCheck(_Model):
    offer_id: str
    amount: Money
    tenure_months: int
    emi: Money
    total_interest: Money
    processing_fee: Money
    total_payable: Money
    apr_pct: float
    emi_to_income_lean: float
    emi_to_income_typical: float
    verdict: Literal["comfortable", "stretch", "risky"]
    max_safe_emi: Money
    suggested_amount: Optional[Money] = None
    schedule: list[ScheduleRow]
    receipt: TrustReceipt


# ---------------------------------------------------------------- insurance
class Clause(_Model):
    id: str
    title: str
    text: str


class InsuranceProduct(_Model):
    id: str
    name: str
    insurer: str
    kind: Literal["shop", "health", "accident", "income"]
    premium_year: Money
    per_day: Money
    cover: Money
    highlights: list[str]
    exclusions: list[str]
    clauses: list[Clause]
    illustrative: Literal[True] = True


class Citation(_Model):
    clause_id: str
    title: str
    quote: str


class PolicyAnswer(_Model):
    product_id: str
    question: str
    answer: str
    covered: Literal["yes", "no", "partly", "unclear"]
    citations: list[Citation]
    ai_used: bool = False
    # ADDED: the answer in the requested language (equals `answer` for en).
    display: Optional[str] = None
    lang: Lang = "en"


# ---------------------------------------------------------------- scam x-ray
class ScanFlag(_Model):
    id: str
    label: str
    explanation: str
    severity: Literal["low", "medium", "high"]
    spans: list[tuple[int, int]]


class ScanResult(_Model):
    id: str
    verdict: Literal["safe", "caution", "danger"]
    confidence: Literal["low", "medium", "high"]
    headline: str
    flags: list[ScanFlag]
    advice: list[str]
    checked: list[str]
    not_checked: list[str]
    pattern: Optional[str] = None
    receipt: TrustReceipt
    ai_used: bool = False
    # ADDED: weighted risk score behind the verdict (0..100), the scanned text, optional AI one-liner.
    score: int = 0
    text: str = ""
    ai_summary: Optional[str] = None


# ---------------------------------------------------------------- golden hour
class GHExtracted(_Model):
    amount: Optional[Money] = None
    when: Optional[str] = None
    channel: Optional[str] = None
    scammer_handle: Optional[str] = None
    txn_id: Optional[str] = None
    story_summary: str


class GHStep(_Model):
    id: Literal["call_1930", "block", "report_portal", "raise_dispute", "preserve_evidence"]
    title: str
    detail: str
    done: bool = False
    action: Optional[UiOp] = None


class GoldenHour(_Model):
    id: str
    started_at: str
    fraud_at: str
    elapsed_minutes: int
    window: Literal["golden", "urgent", "late"]
    recovery_hint: str
    extracted: GHExtracted
    steps: list[GHStep]
    report_text: str
    case_id: Optional[str] = None
    ai_used: bool = False
    # ADDED: minutes left in the 120-minute golden window (0 once past it).
    golden_minutes_left: int = 0


# ---------------------------------------------------------------- cards
class TxnCard(_Model):
    type: Literal["txn"] = "txn"
    txn: Txn


class CaseCard(_Model):
    type: Literal["case"] = "case"
    case: Case


class RightsCard(_Model):
    type: Literal["rights"] = "rights"
    rights: RightsClock
    txn: Txn


class AffordCard(_Model):
    type: Literal["afford"] = "afford"
    result: AffordResult


class ScanCard(_Model):
    type: Literal["scan"] = "scan"
    result: ScanResult


class GoalCard(_Model):
    type: Literal["goal"] = "goal"
    goal: Goal
    sim: SavingsSim


class CreditCard(_Model):
    type: Literal["credit"] = "credit"
    result: CreditCheck


class PolicyCard(_Model):
    type: Literal["policy"] = "policy"
    answer: PolicyAnswer


class GoldenHourCard(_Model):
    type: Literal["golden_hour"] = "golden_hour"
    gh: GoldenHour


class SummaryPick(_Model):
    today: TodayStats
    week: WeekStats
    month: MonthStats
    safe_to_spend: Money
    pending_in: Money


class SummaryCard(_Model):
    type: Literal["summary"] = "summary"
    summary: SummaryPick


class ConfirmCard(_Model):
    type: Literal["confirm"] = "confirm"
    title: str
    lines: list[str]
    confirm_text: str
    cancel_text: str


class XrayPart(_Model):
    kind: Literal["screenshot", "message", "link"]
    verdict: Literal["ok", "warn", "bad", "unknown"]
    title: str
    lines: list[str]
    score: Optional[int] = None


class XrayCard(_Model):
    """Scam X-Ray in one go: the screenshot, the customer's message and any link, judged together."""
    type: Literal["xray"] = "xray"
    score: int
    band: Literal["genuine", "review", "fake"]
    title: str
    parts: list[XrayPart]
    case_id: Optional[str] = None
    image: Optional[str] = None
    screen_id: Optional[str] = None


class ReceiptCard(_Model):
    type: Literal["receipt"] = "receipt"
    receipt: TrustReceipt


SaathiCard = Annotated[
    Union[TxnCard, CaseCard, RightsCard, AffordCard, ScanCard, GoalCard, CreditCard, PolicyCard,
          GoldenHourCard, SummaryCard, ConfirmCard, ReceiptCard, XrayCard],
    Field(discriminator="type"),
]
CardOp.model_rebuild()


class UiOps(_Model):
    ops: list[UiOp]


class BrainData(_Model):
    intent: str
    lang: Lang
    session_id: str
    ai_used: bool
    turn_id: str
    suggestions: list[str]
    # ADDED: localised text (mirrored for the voice bridge) and the ids in focus.
    display: Optional[str] = None
    focus_txn_id: Optional[str] = None
    focus_case_id: Optional[str] = None
    # complaints raised in this turn, with the officer who now looks after each
    new_cases: list[dict[str, str]] = []


class BrainReply(_Model):
    say: str
    display: str
    kind: Literal["data", "clarification", "refusal", "smalltalk"]
    options: list[str]
    ui: Optional[UiOps] = None
    data: BrainData


# ---------------------------------------------------------------- requests
class _Req(BaseModel):
    model_config = ConfigDict(extra="ignore")


class PatchMe(_Req):
    lang: Lang


class AffordReq(_Req):
    amount: float = Field(gt=0, le=10_000_000)
    purpose: Optional[str] = None
    by_date: Optional[str] = None


class GoalCreate(_Req):
    name: str = Field(min_length=1, max_length=80)
    target: float = Field(gt=0, le=10_000_000)
    mode: Literal["percent", "fixed"]
    value: float = Field(gt=0)
    emoji: Optional[str] = None


class GoalPatch(_Req):
    mode: Optional[Literal["percent", "fixed"]] = None
    value: Optional[float] = Field(default=None, gt=0)
    target: Optional[float] = Field(default=None, gt=0)
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)


class SimulateReq(_Req):
    target: float = Field(gt=0, le=10_000_000)
    saved: float = Field(default=0, ge=0)
    mode: Literal["percent", "fixed"]
    value: float = Field(gt=0)


class CreditCheckReq(_Req):
    offer_id: str
    amount: float = Field(gt=0)
    tenure_months: int = Field(gt=0, le=120)


class AskReq(_Req):
    product_id: str
    question: str = Field(min_length=1, max_length=1000)
    lang: Optional[Lang] = None


class ScanReq(_Req):
    text: str = Field(min_length=1, max_length=5000)
    kind: Optional[Literal["sms", "upi_request", "link", "call_script"]] = None


class GoldenHourReq(_Req):
    narrative: str = Field(min_length=1, max_length=5000)
    txn_id: Optional[str] = None
    fraud_at: Optional[str] = None


class StepPatch(_Req):
    done: bool


class CaseCreate(_Req):
    txn_id: Optional[str] = None
    category: CaseCategory
    description: str = Field(min_length=1, max_length=4000)
    channel: Optional[Literal["voice", "chat", "app"]] = "app"


class EscalateReq(_Req):
    reason: Optional[str] = None


class AgentCasePatch(_Req):
    status: Optional[CaseStatus] = None
    note: Optional[str] = None
    resolution: Optional[str] = None
    assigned_to: Optional[str] = None


class ClientLog(_Req):
    level: str = "error"
    message: str = Field(max_length=4000)
    error_id: Optional[str] = None
    route: Optional[str] = None
    context: Optional[dict[str, Any]] = None


class ChatReq(_Req):
    message: str = Field(min_length=1, max_length=2000)
    lang: Optional[Lang] = None
    session_id: Optional[str] = None


class VoiceTurnReq(_Req):
    question: Optional[str] = None
    said: Optional[str] = None
    typed: Optional[Any] = None          # the FDX bridge sends a boolean (docs/PROTOCOL.md); accept any form
    session: Optional[str] = None
    history: Optional[Any] = None


class VoiceSessionReq(_Req):
    bridge_session: str
    lang: Lang = "en"
    user_id: Optional[str] = None
