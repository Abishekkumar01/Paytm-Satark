"""Domain services shared by the REST routers and the conversational brain.

WHY one layer: /api/cases and Meera's "raise a complaint" must behave identically
(dedupe, events, audit, WebSocket push). Routers stay thin; the brain calls the same functions.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Optional, Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import audit
from .ai.llm import get_llm
from .events import hub
from .models import CaseEventRow, CaseRow, CommitmentRow, GoalRow, TxnRow, UserRow, aware
from .rules import finance as fin_rules
from .rules import tat
from .schemas import Case, CaseEvent, FinanceSummary, Goal, RightsClock, TrustedContact, Txn, TxnRisk, User
from .util import inr, iso, make_id, now_ist, receipt


class AppError(Exception):
    """An expected error rendered as the standard error envelope."""

    def __init__(self, status: int, code: str, message: str, headers: Optional[dict[str, str]] = None):
        super().__init__(message)
        self.status, self.code, self.message, self.headers = status, code, message, headers


OPEN_STATUSES = {"submitted", "verified", "in_review", "action_required", "escalated"}
TRANSITIONS: dict[str, set[str]] = {
    "submitted": {"verified", "in_review", "rejected"},
    "verified": {"in_review", "rejected"},
    "in_review": {"action_required", "resolved", "rejected"},
    "action_required": {"in_review", "resolved", "rejected"},
    "escalated": {"in_review", "resolved", "rejected"},
    "resolved": set(),
    "rejected": set(),
}
CATEGORY_LABEL = {"failed_debit": "Failed payment", "pending_receipt": "Pending payment", "fraud": "Fraud",
                  "wrong_transfer": "Wrong transfer", "duplicate": "Paid twice", "screenshot": "Screenshot check", "refund": "Refund", "other": "Other"}


# ------------------------------------------------------------------ users
def user_schema(u: UserRow) -> User:
    return User(id=u.id, role=u.role, name=u.name, business=u.business, city=u.city, lang=u.lang,
                avatar_initials=u.avatar_initials,
                trusted_contact=TrustedContact(**u.trusted_contact) if u.trusted_contact else None)


# ------------------------------------------------------------------ transactions
def _rights_for_txn(t: TxnRow, case: Optional[CaseRow], now: datetime) -> Optional[RightsClock]:
    rule = tat.select_rule(direction=t.direction, status=t.status, debited=t.debited, rail=t.rail,
                           had_failure=(t.status == "reversed" and t.debited))
    if not rule:
        return None
    resolved = aware(t.resolved_at) if t.status in {"reversed", "success"} else None
    if t.direction == "in" and t.status == "success":
        resolved = aware(t.resolved_at) or aware(t.created_at)
    return tat.compute(rule, txn_at=aware(t.created_at), now=now, resolved_at=resolved,
                       case_created_at=aware(case.created_at) if case else None,
                       case_status=case.status if case else None)


def cases_by_txn(db: Session, txn_ids: Sequence[str]) -> dict[str, CaseRow]:
    if not txn_ids:
        return {}
    rows = db.scalars(select(CaseRow).where(CaseRow.txn_id.in_(list(txn_ids))).order_by(CaseRow.created_at)).all()
    out: dict[str, CaseRow] = {}
    for c in rows:  # prefer an open case, else the latest
        if c.txn_id not in out or c.status in OPEN_STATUSES or out[c.txn_id].status not in OPEN_STATUSES:
            out[c.txn_id] = c
    return out


def txn_schema(t: TxnRow, case: Optional[CaseRow], now: Optional[datetime] = None) -> Txn:
    now = now or now_ist()
    return Txn(id=t.id, direction=t.direction, amount=t.amount, counterparty=t.counterparty,
               counterparty_vpa_masked=t.counterparty_vpa_masked, status=t.status, debited=t.debited, rail=t.rail,
               category=t.category, created_at=iso(aware(t.created_at)), utr=t.utr, note=t.note,
               rights=_rights_for_txn(t, case, now),
               risk=TxnRisk(**t.risk) if t.risk else None, case_id=case.id if case else None)


def txns_schema(db: Session, rows: Sequence[TxnRow]) -> list[Txn]:
    now = now_ist()
    cmap = cases_by_txn(db, [r.id for r in rows])
    return [txn_schema(r, cmap.get(r.id), now) for r in rows]


def get_txn(db: Session, user_id: str, txn_id: str) -> TxnRow:
    t = db.get(TxnRow, txn_id)
    if not t or t.user_id != user_id:
        raise AppError(404, "not_found", f"Transaction {txn_id} was not found.")
    return t


def user_txns(db: Session, user_id: str) -> list[TxnRow]:
    return list(db.scalars(select(TxnRow).where(TxnRow.user_id == user_id).order_by(TxnRow.created_at)).all())


# ------------------------------------------------------------------ finance
def finance_summary(db: Session, user: UserRow) -> FinanceSummary:
    txns = user_txns(db, user.id)
    comms = db.scalars(select(CommitmentRow).where(CommitmentRow.user_id == user.id)).all()
    return fin_rules.summary(txns=txns, opening=user.opening_balance, buffer=user.buffer, commitments=comms,
                             now=now_ist())


def goal_schema(g: GoalRow) -> Goal:
    return Goal(id=g.id, name=g.name, target=g.target, saved=g.saved, mode=g.mode, value=g.value,
                created_at=iso(aware(g.created_at)), emoji=g.emoji)


# ------------------------------------------------------------------ cases
def _breach_risk(c: CaseRow, rights: Optional[RightsClock], now: datetime) -> str:
    if c.status not in OPEN_STATUSES:
        return "low"
    if c.category == "fraud" and c.priority == "p1":
        return "high"
    if rights and not rights.informational:
        if rights.state == "breached":
            return "high"
        if rights.state == "within_tat" and rights.hours_left < 12:
            return "medium"
    age_days = (now - aware(c.created_at)).total_seconds() / 86400
    if age_days >= 25:
        return "high"  # nearing / past the 30-day Ombudsman threshold
    if age_days >= 7:
        return "medium"
    return "low"


def _case_receipt(c: CaseRow, txn: Optional[TxnRow], rights: Optional[RightsClock]):
    observed = [f"{CATEGORY_LABEL[c.category]} complaint, raised by {c.channel}"]
    why, verified, not_verified = [], [], ["The other bank's records", "Anything said outside this app"]
    rec = "We are working on your complaint and will update you here."
    if txn:
        observed.append(f"{txn.id}: {inr(txn.amount)} {'to' if txn.direction == 'out' else 'from'} "
                        f"{txn.counterparty}, status {txn.status}, debited {'yes' if txn.debited else 'no'}")
        verified.append(f"Transaction {txn.id} exists in your account")
    if rights and not rights.informational:
        deadline = datetime.fromisoformat(rights.deadline_at)
        observed.append(f"RBI deadline (T+{rights.tat_days}): {deadline:%d %b %Y, %I:%M %p}")
        if rights.state == "breached":
            rec = (f"The bank missed the deadline. You are owed {inr(rights.compensation_accrued)} so far, "
                   f"and {inr(rights.compensation_per_day)} more each day until it is fixed.")
        elif rights.state == "within_tat":
            rec = f"The money must be reversed by {deadline:%d %b, %I:%M %p}. If not, you get ₹100 a day."
        else:
            rec = "This was resolved."
        why = [f"{rights.rule_title} — {rights.source}", rights.auto_credit_note]
    return receipt(
        title=f"Complaint {c.id}", observed=observed, recommendation=rec,
        why=why or ["Every complaint gets a timeline you can see and an owner."],
        risks=["Never share your PIN or OTP with anyone who calls about this complaint."],
        next_steps=["We update this timeline at every step.",
                    "If unresolved in 30 days, you can go to the RBI Ombudsman (cms.rbi.org.in)."],
        verified=verified or ["Your complaint details"], not_verified=not_verified,
        sources=[("RBI TAT circular (20 Sep 2019)", "DPSS.CO.PD No.629/02.01.014/2019-20"),
                 ("RBI Integrated Ombudsman Scheme 2021", "https://cms.rbi.org.in")])


def ai_summary_template(c: CaseRow, txn: Optional[TxnRow], rights: Optional[RightsClock]) -> str:
    parts = [f"{CATEGORY_LABEL[c.category]}"]
    if c.amount:
        parts[0] += f" of {inr(c.amount)}"
    if txn:
        parts.append(f"{txn.id} {'to' if txn.direction == 'out' else 'from'} {txn.counterparty} "
                     f"({txn.status}{', debited' if txn.debited and txn.direction == 'out' else ''})")
    if rights and not rights.informational:
        if rights.state == "breached":
            parts.append(f"T+{rights.tat_days} breached {rights.days_beyond} day(s) ago; "
                         f"{inr(rights.compensation_accrued)} compensation accrued, credit suo moto")
        elif rights.state == "within_tat":
            parts.append(f"within T+{rights.tat_days}, {rights.hours_left:g}h left")
        else:
            parts.append("reversal done")
    elif rights:
        parts.append(f"incoming pending, beneficiary-bank T+{rights.tat_days} clock {rights.state.replace('_', ' ')}")
    words = " ".join(c.description.split()[:25])
    parts.append(f"customer says: \u201c{words}\u201d")
    return ". ".join(parts) + "."


def case_schema(db: Session, c: CaseRow, now: Optional[datetime] = None) -> Case:
    now = now or now_ist()
    txn = db.get(TxnRow, c.txn_id) if c.txn_id else None
    rights = _rights_for_txn(txn, c, now) if txn else None
    ok, note = tat.escalation_eligibility(case_status=c.status, case_created_at=aware(c.created_at), now=now)
    return Case(
        id=c.id, user_id=c.user_id, txn_id=c.txn_id, category=c.category, title=c.title, description=c.description,
        channel=c.channel, status=c.status, priority=c.priority, created_at=iso(aware(c.created_at)),
        updated_at=iso(aware(c.updated_at)), assigned_to=c.assigned_to, amount=c.amount, rights=rights,
        events=[CaseEvent(id=e.id, at=iso(aware(e.at)), actor=e.actor, status=e.status, title=e.title,
                          detail=e.detail) for e in c.events],
        ai_summary=c.ai_summary_polished or ai_summary_template(c, txn, rights), resolution=c.resolution,
        breach_risk=_breach_risk(c, rights, now), receipt=_case_receipt(c, txn, rights),
        escalation_eligible=ok, escalation_note=note, allowed_transitions=sorted(TRANSITIONS.get(c.status, set())),
    )


def get_case(db: Session, user: UserRow, case_id: str) -> CaseRow:
    c = db.get(CaseRow, case_id)
    if not c or (user.role != "agent" and c.user_id != user.id):
        raise AppError(404, "not_found", f"Case {case_id} was not found.")
    return c


def next_case_id(db: Session) -> str:
    ids = db.scalars(select(CaseRow.id)).all()
    n = max((int(i.split("-")[1]) for i in ids if i.startswith("BH-")), default=1041)
    return f"BH-{n + 1}"


def add_event(db: Session, c: CaseRow, *, actor: str, title: str, status: Optional[str] = None,
              detail: Optional[str] = None) -> None:
    at = now_ist()
    count = db.scalar(select(func.count()).select_from(CaseEventRow).where(CaseEventRow.case_id == c.id)) or 0
    ev = CaseEventRow(id=f"EV-{c.id}-{count + 1}-{make_id('E')[-4:]}", case_id=c.id, at=at, actor=actor,
                      status=status, title=title, detail=detail)
    c.events.append(ev)
    c.updated_at = at


# ------------------------------------------------------------------ paid twice
DUP_WINDOW_MIN = 15  # same amount to/from the same person within this many minutes, both went through


def find_duplicates(db: Session, user_id: str, days: int = 7) -> list[dict[str, Any]]:
    """Payments made (or received) twice by mistake: same person, same amount, minutes apart, both successful.
    Already-handled pairs (a return request raised, or the extra money already sent back) are left out."""
    since = now_ist() - timedelta(days=days)
    rows = [t for t in user_txns(db, user_id) if aware(t.created_at) >= since and t.status == "success"
            and t.category not in ("Refund", "Compensation")]
    rows.sort(key=lambda t: aware(t.created_at))
    handled_cases = {c.txn_id for c in db.scalars(select(CaseRow).where(CaseRow.user_id == user_id,
                                                                       CaseRow.category == "duplicate"))}
    returned = {(t.note or "").split("duplicate of ")[-1].strip() for t in rows if (t.note or "").startswith("Returned: duplicate of")}
    out, used = [], set()
    for i, a in enumerate(rows):
        if a.id in used:
            continue
        for b in rows[i + 1:]:
            gap = (aware(b.created_at) - aware(a.created_at)).total_seconds() / 60
            if gap > DUP_WINDOW_MIN:
                break
            if b.id not in used and b.direction == a.direction and b.counterparty == a.counterparty \
                    and abs(b.amount - a.amount) < 0.5:
                used |= {a.id, b.id}
                if b.id in handled_cases or b.id in returned:
                    break
                out.append({"first": a, "second": b, "amount": b.amount, "counterparty": b.counterparty,
                            "direction": b.direction, "gap_min": max(1, round(gap))})
                break
    out.sort(key=lambda d: aware(d["second"].created_at), reverse=True)
    return out


def duplicate_schema(d: dict[str, Any]) -> dict[str, Any]:
    a, b = d["first"], d["second"]
    return {"direction": d["direction"], "amount": d["amount"], "counterparty": d["counterparty"], "gap_min": d["gap_min"],
            "first_id": a.id, "second_id": b.id, "first_at": iso(aware(a.created_at)), "second_at": iso(aware(b.created_at)),
            "first_utr": a.utr, "second_utr": b.utr}


def return_duplicate(db: Session, user: UserRow, txn: TxnRow, request_id: Optional[str]) -> TxnRow:
    """The merchant sends back the extra payment a customer made by mistake, to the same UPI id."""
    now = now_ist()
    n = db.scalar(select(func.count()).select_from(TxnRow)) or 0
    back = TxnRow(id=f"TXN-{60001 + n}", user_id=user.id, direction="out", amount=txn.amount, counterparty=txn.counterparty,
                  counterparty_vpa_masked=txn.counterparty_vpa_masked, status="success", debited=True, rail="UPI",
                  category="Refund", created_at=now, utr=str(400000000000 + n), note=f"Returned: duplicate of {txn.id}")
    db.add(back)
    audit.record(db, actor=user.id, action="payment.duplicate_returned", entity="txn", entity_id=txn.id,
                 details={"amount": txn.amount, "to": txn.counterparty, "return_txn": back.id}, request_id=request_id)
    db.commit()
    hub.publish("metrics.changed", {"reason": "duplicate.returned"})
    return back


def find_open_case_for_txn(db: Session, user_id: str, txn_id: str) -> Optional[CaseRow]:
    return db.scalars(select(CaseRow).where(CaseRow.user_id == user_id, CaseRow.txn_id == txn_id,
                                            CaseRow.status.in_(OPEN_STATUSES))).first()


# Who looks after a complaint: fraud and screenshot checks go to the Fraud Prevention Officer, everything else
# starts with Customer Care; auto-escalation moves it up the ladder (escalation.py).
OFFICERS = {"s_rohit": ("Rohit Sharma", "Customer Care Officer"), "a_priya": ("Priya Nair", "Grievance Redressal Officer"),
            "s_neha": ("Neha Kulkarni", "Nodal Officer"), "s_arjun": ("Arjun Mehta", "Fraud Prevention Officer")}


def first_owner(category: str) -> str:
    return "s_arjun" if category in {"fraud", "screenshot"} else "s_rohit"


def owner_of(c: CaseRow) -> dict[str, str]:
    uid = c.assigned_to if c.assigned_to in OFFICERS else first_owner(c.category)
    name, title = OFFICERS[uid]
    return {"user_id": uid, "name": name, "title": title}


def create_case(db: Session, user: UserRow, *, txn_id: Optional[str], category: str, description: str,
                channel: str, request_id: Optional[str], actor_kind: str = "customer",
                golden_hour_id: Optional[str] = None, amount: Optional[float] = None) -> tuple[CaseRow, bool]:
    """Create a complaint, or return the open one for the same txn (dedupe). Returns (case, deduplicated)."""
    from .util import mask_secrets

    description = mask_secrets(description)  # a PIN/OTP, card or Aadhaar number typed by mistake is never stored
    txn = get_txn(db, user.id, txn_id) if txn_id else None
    if txn:
        existing = find_open_case_for_txn(db, user.id, txn.id)
        if existing:
            return existing, True
    now = now_ist()
    cid = next_case_id(db)
    amount = txn.amount if txn else amount
    if txn:
        title = (f"{CATEGORY_LABEL[category]} {inr(txn.amount)} "
                 f"{'to' if txn.direction == 'out' else 'from'} {txn.counterparty}")
    else:
        title = f"{CATEGORY_LABEL[category]}" + (f" {inr(amount)}" if amount else "") + \
                f": {' '.join(description.split()[:8])}"
    rights = _rights_for_txn(txn, None, now) if txn else None
    priority = "p1" if category in {"fraud", "screenshot"} or (rights and rights.state == "breached") else \
        "p2" if category in {"failed_debit", "pending_receipt", "wrong_transfer", "duplicate"} else "p3"
    c = CaseRow(id=cid, user_id=user.id, txn_id=txn.id if txn else None, category=category, title=title[:200],
                description=description, channel=channel, status="submitted", priority=priority, created_at=now,
                updated_at=now, amount=amount, golden_hour_id=golden_hour_id, assigned_to=first_owner(category))
    db.add(c)
    db.flush()
    who = {"voice": "by voice with Meera", "chat": "in chat with Meera", "app": "in the app"}[channel]
    add_event(db, c, actor="saathi" if channel in {"voice", "chat"} else actor_kind, status="submitted",
              title=f"Complaint raised {who}", detail="Details read back and confirmed." if channel != "app" else None)
    if rights and not rights.informational:
        deadline = datetime.fromisoformat(rights.deadline_at)
        add_event(db, c, actor="system", title=f"Rights clock: T+{rights.tat_days} deadline {deadline:%d %b, %I:%M %p}",
                  detail=(f"Deadline passed — {inr(rights.compensation_accrued)} compensation accrued so far."
                          if rights.state == "breached" else rights.auto_credit_note))
    llm = get_llm()
    if llm.status() == "up":
        base = ai_summary_template(c, txn, rights)
        polished = llm.sentence("Rewrite this support-case note as two short plain sentences for a support "
                                "agent. Keep every number, id and name exactly. No new facts.", base, max_words=60)
        if polished:
            c.ai_summary_polished = polished
    audit.record(db, actor=user.id, action="case.created", entity="case", entity_id=cid,
                 details={"category": category, "txn_id": c.txn_id, "channel": channel, "priority": priority},
                 request_id=request_id)
    db.commit()
    payload = case_schema(db, c).model_dump(mode="json")
    hub.publish("case.created", {**payload, "owner": owner_of(c)}, user_id=user.id)
    hub.publish("metrics.changed", {"reason": "case.created", "case_id": cid})
    from .events import feed
    feed(f"New complaint {cid} · {CATEGORY_LABEL.get(category, 'Other')} · {user.name} via {channel}", "new", cid, user.name)
    return c, False


def escalate_case(db: Session, user: UserRow, c: CaseRow, reason: Optional[str], request_id: Optional[str]) -> CaseRow:
    ok, note = tat.escalation_eligibility(case_status=c.status, case_created_at=aware(c.created_at), now=now_ist())
    if not ok:
        raise AppError(409, "not_eligible", note)
    c.status = "escalated"
    add_event(db, c, actor="customer" if user.role == "customer" else "agent", status="escalated",
              title="Escalated to the RBI Ombudsman route", detail=(reason or note) + " File at https://cms.rbi.org.in.")
    audit.record(db, actor=user.id, action="case.escalated", entity="case", entity_id=c.id,
                 details={"reason": reason or ""}, request_id=request_id)
    db.commit()
    _publish_case(db, c)
    return c


def _publish_case(db: Session, c: CaseRow) -> None:
    hub.publish("case.updated", case_schema(db, c).model_dump(mode="json"), user_id=c.user_id)
    from .events import feed
    tone = "bad" if c.status in {"escalated", "rejected"} else "ok" if c.status == "resolved" else "info"
    feed(f"{c.id} · {c.status.replace('_', ' ')}" + (f" · with {c.assigned_to}" if c.assigned_to else ""), tone, c.id)
    hub.publish("metrics.changed", {"reason": "case.updated", "case_id": c.id})


def agent_update_case(db: Session, agent: UserRow, c: CaseRow, *, status: Optional[str], note: Optional[str],
                      resolution: Optional[str], assigned_to: Optional[str], request_id: Optional[str]) -> CaseRow:
    changes: dict[str, Any] = {}
    if status and status != c.status:
        if status == "escalated":
            raise AppError(409, "invalid_transition", "Escalation is done through the escalate action, only when "
                                                      "eligible (30 days open, or rejected).")
        if status not in TRANSITIONS.get(c.status, set()):
            allowed = ", ".join(sorted(TRANSITIONS.get(c.status, set()))) or "none (terminal)"
            raise AppError(409, "invalid_transition", f"Cannot move {c.id} from {c.status} to {status}. "
                                                      f"Allowed: {allowed}.")
        changes["status"] = [c.status, status]
        c.status = status
        titles = {"verified": "Verified against the transaction record", "in_review": "Under review",
                  "action_required": "Action needed from you", "resolved": "Resolved", "rejected": "Rejected"}
        add_event(db, c, actor="agent", status=status, title=titles[status], detail=note or resolution)
        if status in {"resolved", "rejected"}:
            c.resolved_at = now_ist()
        if status == "resolved":
            c.resolution = resolution or c.resolution or "Resolved by the Trust & Safety desk."
            _resolution_side_effects(db, c, request_id)
        if status == "rejected" and resolution:
            c.resolution = resolution
    elif note:
        add_event(db, c, actor="agent", title="Note from the support team", detail=note)
        changes["note"] = True
    if assigned_to is not None and assigned_to != c.assigned_to:
        changes["assigned_to"] = [c.assigned_to, assigned_to]
        c.assigned_to = assigned_to or None
        add_event(db, c, actor="agent", title=f"Assigned to {assigned_to or 'nobody'}")
    if resolution and status != "resolved" and status != "rejected":
        c.resolution = resolution
        changes["resolution"] = True
    if not changes:
        return c
    c.updated_at = now_ist()
    audit.record(db, actor=agent.id, action="case.updated", entity="case", entity_id=c.id, details=changes,
                 request_id=request_id)
    db.commit()
    _publish_case(db, c)
    return c


def _resolution_side_effects(db: Session, c: CaseRow, request_id: Optional[str]) -> None:
    """Resolving a failed debit: reverse the txn and credit any accrued RBI TAT compensation."""
    if c.category not in {"failed_debit", "refund"} or not c.txn_id:
        return
    t = db.get(TxnRow, c.txn_id)
    if not t or t.direction != "out" or not t.debited or t.status not in {"failed", "pending"}:
        return
    now = now_ist()
    rights = _rights_for_txn(t, c, now)
    t.status = "reversed"
    t.resolved_at = now
    detail = f"{inr(t.amount)} reversed to your account."
    if rights and rights.compensation_accrued > 0:
        n = db.scalar(select(func.count()).select_from(TxnRow).where(TxnRow.id.like("TXN-9%"))) or 0
        comp = TxnRow(id=f"TXN-9{n + 1:04d}", user_id=c.user_id, direction="in", amount=rights.compensation_accrued,
                      counterparty="RBI TAT compensation", counterparty_vpa_masked="co••••••••@paytm",
                      status="success", debited=False, rail="UPI", category="Compensation", created_at=now,
                      utr=str(int(now.timestamp() * 1000))[-12:],
                      note=f"Compensation for {rights.days_beyond} day(s) beyond T+{rights.tat_days} on {t.id}")
        db.add(comp)
        detail += f" {inr(rights.compensation_accrued)} RBI TAT compensation credited automatically."
        c.resolution = (c.resolution or "") + f" Compensation {inr(rights.compensation_accrued)} credited."
        hub.publish("txn.updated", {"id": comp.id, "status": "success", "kind": "compensation",
                                    "amount": comp.amount}, user_id=c.user_id)
    add_event(db, c, actor="system", title="Money reversed", detail=detail)
    hub.publish("txn.updated", {"id": t.id, "status": "reversed"}, user_id=c.user_id)


def list_cases(db: Session, user_id: Optional[str] = None, status: Optional[str] = None,
               priority: Optional[str] = None) -> list[CaseRow]:
    q = select(CaseRow)
    if user_id:
        q = q.where(CaseRow.user_id == user_id)
    if status:
        q = q.where(CaseRow.status.in_(status.split(",")))
    if priority:
        q = q.where(CaseRow.priority.in_(priority.split(",")))
    return list(db.scalars(q.order_by(CaseRow.created_at.desc())).all())


def users_by_id(db: Session) -> dict[str, UserRow]:
    return {u.id: u for u in db.scalars(select(UserRow)).all()}


def resolve_horizon(rights: RightsClock, days: int) -> float:
    """What compensation would be accrued if the case is left `days` more days."""
    now = datetime.fromisoformat(rights.now) + timedelta(days=days)
    rule = tat.RULES[rights.rule_id]
    future = tat.compute(rule, txn_at=datetime.fromisoformat(rights.txn_at), now=now)
    return future.compensation_accrued
