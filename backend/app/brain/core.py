"""Meera's brain: one turn in → BrainReply out. Used by /api/chat AND /api/voice_turn.

Pipeline: language detection → rule intent (closed list) → [LLM fallback only on `unknown`,
validated against the list] → handler (deterministic numbers from app/rules) → say/display
from i18n templates → UiOps cards → audit.

Safety rules baked in: never asks for a PIN/OTP (and stops the user giving one), never names a
model or vendor, never promises a refund (it states the legal deadline), and any state-changing
action (complaint, savings change) needs a read-back and an explicit "yes".
"""
from __future__ import annotations

import difflib
import re
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import audit, gh_service, guard
from ..ai.llm import get_llm
from ..config import APP_NAME, IST
from ..util import spoken_rupees
from ..i18n import clean_say, DIRECTION, LANG_NAMES, SCREENS, render, status_word, suggestions
from ..models import CaseRow, GoalRow, TxnRow, UserRow, VoiceSessionRow, aware
from ..rules import credit as credit_rules
from ..rules import finance as fin_rules
from ..rules import savings as sav_rules
from ..rules.insurance import PRODUCTS, ask as policy_ask
from ..rules.scam import scan_text
from ..schemas import (AffordCard, BrainData, BrainReply, CardOp, CaseCard, ConfirmCard, ConfirmOp, CreditCard, GoalCard,
                       GoldenHourCard, HighlightOp, NavigateOp, OpenSheetOp, PolicyCard, RightsCard, ScanCard,
                       SummaryCard, SummaryPick, TxnCard, UiOps)
from ..services import (OPEN_STATUSES, case_schema, create_case, finance_summary, goal_schema, txn_schema,
                        user_txns, cases_by_txn)
from ..textnum import parse_amount, parse_percent, parse_tenure_months
from ..util import inr, make_id, mask_text, now_ist
from .intents import INTENTS, YES, classify, detect_lang, screen_for, target_lang
from .staff import detect_switch, greet_reply, handle_staff, switch_reply
from ..roles import role_for_user
from ..i18n_kn import FOLLOW_KN, LINES_KN


# ------------------------------------------------------------------ session state
@dataclass
class SessionState:
    session_id: str
    user_id: str
    lang: str = "en"
    pending_action: Optional[dict[str, Any]] = None
    focus_txn: Optional[str] = None
    focus_case: Optional[str] = None
    turns: int = 0
    case_created: bool = False
    followup: Optional[dict[str, Any]] = None
    last_say: str = ""
    last_display: str = ""
    fu_turn: int = 0
    pending_at: float = 0.0   # monotonic time the current read-back was set (guard: it expires)

    def __setattr__(self, name: str, value: Any) -> None:
        if name == "pending_action":
            object.__setattr__(self, "pending_at", time.monotonic() if value else 0.0)
        object.__setattr__(self, name, value)


class SessionStore:
    """In-memory sessions (fast path) backed by the voice_sessions table for user/lang mapping."""

    def __init__(self) -> None:
        self._s: dict[str, SessionState] = {}
        self._lock = threading.Lock()

    def get(self, db: Session, session_id: str, default_user: str) -> SessionState:
        with self._lock:
            st = self._s.get(session_id)
        if st:
            return st
        row = db.get(VoiceSessionRow, session_id)
        st = SessionState(session_id=session_id, user_id=row.user_id if row else default_user,
                          lang=row.lang if row else "en")
        with self._lock:
            self._s.setdefault(session_id, st)
            return self._s[session_id]

    def bind(self, db: Session, session_id: str, user_id: str, lang: str) -> None:
        row = db.get(VoiceSessionRow, session_id)
        if row:
            row.user_id, row.lang, row.updated_at = user_id, lang, now_ist()
        else:
            db.add(VoiceSessionRow(bridge_session=session_id, user_id=user_id, lang=lang, updated_at=now_ist()))
        db.commit()
        with self._lock:
            st = self._s.get(session_id)
            if st:
                st.user_id, st.lang = user_id, lang
            else:
                self._s[session_id] = SessionState(session_id=session_id, user_id=user_id, lang=lang)

    def clear(self) -> None:
        with self._lock:
            self._s.clear()


sessions = SessionStore()


# ------------------------------------------------------------------ reply builder
@dataclass
class Turn:
    db: Session
    user: UserRow
    st: SessionState
    text: str
    lang: str
    channel: str
    request_id: Optional[str]
    intent: str = "unknown"
    ai_used: bool = False
    ops: list = field(default_factory=list)


def _reply(turn: Turn, key: str, *, kind: str = "data", options: Optional[list[str]] = None,
           sugg: str = "default", **params: Any) -> BrainReply:
    say, display = render(key, turn.lang, **params)
    return BrainReply(
        say=say, display=display, kind=kind, options=options or [],
        ui=UiOps(ops=turn.ops) if turn.ops else None,
        data=BrainData(intent=turn.intent, lang=turn.lang, session_id=turn.st.session_id, ai_used=turn.ai_used,
                       turn_id=make_id("TRN"), suggestions=suggestions(sugg, turn.lang), display=display,
                       focus_txn_id=turn.st.focus_txn, focus_case_id=turn.st.focus_case))


def _spoken_id(case_id: str) -> str:
    return case_id.replace("-", " ")


def _txn_params(t: TxnRow, lang: str) -> dict[str, Any]:
    return {"m_amount": t.amount, "cp": t.counterparty, "d_when": aware(t.created_at),
            "dir_en": DIRECTION[t.direction]["en"], "dir_hi": DIRECTION[t.direction]["hi"],
            "dir_kn": DIRECTION[t.direction]["kn"], "status_en": status_word(t.status, "en"),
            "status_hi": status_word(t.status, "hi"), "status_kn": status_word(t.status, "kn")}


# ------------------------------------------------------------------ entity helpers
def _match_name(text: str, txns: list[TxnRow]) -> Optional[str]:
    names = {t.counterparty for t in txns if t.counterparty != "Walk-in customer"}
    words = [w for w in re.findall(r"[a-z]{3,}", text.lower()) if w not in {"the", "payment", "money", "from", "failed",
                                                                             "rupees", "paid", "sent", "did", "pay"}]
    # score = how many of the name's words she said (fuzzy); "Kaveri Gas Agency" beats "HP Gas" for "Kaveri Gas".
    best, best_score = None, 0.0
    for n in sorted(names):
        toks = re.findall(r"[a-z]{3,}", n.lower())
        score = 0.0
        for tk in toks:
            r = max((difflib.SequenceMatcher(None, w, tk).ratio() for w in words), default=0.0)
            if r >= 0.8:
                score += r
        if score > best_score:
            best, best_score = n, score
    return best


def _find_txn(turn: Turn, *, failed_only: bool = False, statuses: Optional[set[str]] = None) -> Optional[TxnRow]:
    txns = user_txns(turn.db, turn.user.id)
    m = re.search(r"\bTXN-\d{4,6}\b", turn.text, re.I)
    if m:
        return next((t for t in txns if t.id == m.group(0).upper()), None)
    amount = parse_amount(turn.text)
    name = _match_name(turn.text, txns)
    cands = [t for t in txns if (not statuses or t.status in statuses)]
    if failed_only:
        cands = [t for t in cands if t.status == "failed" or (t.status == "pending" and t.direction == "out")]
    if amount:
        cands = [t for t in cands if abs(t.amount - amount) < 0.5]
    if name:
        cands = [t for t in cands if t.counterparty == name]
    if not (amount or name or failed_only or statuses):
        return None
    if failed_only and not (amount or name):
        debited = [t for t in cands if t.debited]
        cands = debited or cands
    return max(cands, key=lambda t: aware(t.created_at)) if cands else None


# ------------------------------------------------------------------ handlers
def h_failed_rights(turn: Turn) -> BrainReply:
    t = _find_txn(turn, failed_only=True)
    if not t and turn.st.focus_txn:
        t = turn.db.get(TxnRow, turn.st.focus_txn)
    if not t and not parse_amount(turn.text):
        # "how much compensation am I owed?" / "what are my RBI rights?": no payment named, so answer for the one
        # that matters (money gone from her account and not back yet), instead of asking which payment
        stuck = [x for x in user_txns(turn.db, turn.user.id)
                 if x.direction == "out" and x.debited and x.status in ("failed", "pending")]
        if stuck:
            t = max(stuck, key=lambda x: x.amount)
    if not t:
        if parse_amount(turn.text) or _match_name(turn.text, user_txns(turn.db, turn.user.id)):
            return _reply(turn, "txn_none", kind="clarification")
        return _reply(turn, "no_failed", sugg="money")
    case = cases_by_txn(turn.db, [t.id]).get(t.id)
    tx = txn_schema(t, case)
    turn.st.focus_txn = t.id
    turn.ops.append(CardOp(card=TxnCard(txn=tx)) if not tx.rights else CardOp(card=RightsCard(rights=tx.rights, txn=tx)))
    turn.ops.append(NavigateOp(route=f"/app/payments/{t.id}"))
    p = _txn_params(t, turn.lang)
    if t.direction == "out" and t.status == "failed" and not t.debited:
        return _reply(turn, "rights_not_debited", sugg="money", **p)
    if tx.rights and tx.rights.state == "resolved" or t.status == "reversed":
        return _reply(turn, "rights_resolved", sugg="money", **p)
    if t.direction == "in" and tx.rights:
        return _reply(turn, "pending_in", d_deadline=datetime.fromisoformat(tx.rights.deadline_at), **p)
    if not tx.rights:
        return _reply(turn, "txn_found", **p)
    turn.st.pending_action = {"type": "offer_case", "txn_id": t.id}
    deadline = datetime.fromisoformat(tx.rights.deadline_at)
    key = "rights_breached" if tx.rights.state == "breached" else "rights_within"
    return _reply(turn, key, kind="clarification", options=["yes", "no"], sugg="rights", d_deadline=deadline,
                  m_comp=tx.rights.compensation_accrued, **p)


def _case_readback(turn: Turn, t: Optional[TxnRow], category: str, description: str) -> BrainReply:
    if t:
        existing = turn.db.scalars(select(CaseRow).where(CaseRow.user_id == turn.user.id, CaseRow.txn_id == t.id,
                                                         CaseRow.status.in_(OPEN_STATUSES))).first()
        if existing:
            return _dedupe_reply(turn, existing)
    turn.st.pending_action = {"type": "case.create", "txn_id": t.id if t else None, "category": category,
                              "description": description}
    lines = ([f"Payment: {inr(t.amount)} to {t.counterparty}", f"Transaction: {t.id}",
              f"Date: {aware(t.created_at):%d %b %Y, %I:%M %p}"] if t else []) + \
            [f"Type: {category.replace('_', ' ')}", f"Your words: “{description[:140]}”"]
    turn.ops.append(CardOp(card=ConfirmCard(title="Raise this complaint?", lines=lines,
                                            confirm_text={"hi": "हाँ, दर्ज करो", "kn": "ಹೌದು, ದಾಖಲಿಸಿ"}.get(turn.lang, "Yes, raise it"),
                                            cancel_text={"hi": "नहीं", "kn": "ಬೇಡ"}.get(turn.lang, "No"))))
    if t:
        return _reply(turn, "case_readback", kind="clarification", options=["yes", "no"], sugg="confirm",
                      **_txn_params(t, turn.lang))
    return _reply(turn, "case_readback_generic", kind="clarification", options=["yes", "no"], sugg="confirm",
                  desc=description[:140])


def _dedupe_reply(turn: Turn, c: CaseRow) -> BrainReply:
    turn.st.pending_action = None
    turn.st.focus_case = c.id
    turn.ops.append(CardOp(card=CaseCard(case=case_schema(turn.db, c))))
    turn.ops.append(NavigateOp(route=f"/app/cases/{c.id}"))
    return _reply(turn, "case_dedupe", sugg="case", case_id=c.id, case_id_spoken=_spoken_id(c.id),
                  status_en=status_word(c.status, "en"), status_hi=status_word(c.status, "hi"),
                  status_kn=status_word(c.status, "kn"))


def _category_for(t: Optional[TxnRow], text: str) -> str:
    if t:
        if t.direction == "out" and t.debited and t.status in {"failed", "pending"}:
            return "failed_debit"
        if t.direction == "in" and t.status == "pending":
            return "pending_receipt"
    if re.search(r"wrong (number|upi|person|account)|galat|by mistake|tappu", text, re.I):
        return "wrong_transfer"
    if re.search(r"refund", text, re.I):
        return "refund"
    return "other"


def _has_payment_detail(turn: Turn) -> bool:
    """Did she name the payment (amount, person, or transaction id)?"""
    return bool(re.search(r"\bTXN-\d{4,6}\b", turn.text, re.I) or parse_amount(turn.text)
                or _match_name(turn.text, user_txns(turn.db, turn.user.id)))


def _ask_which_payment(turn: Turn) -> BrainReply:
    """'I want to raise a complaint' with no details: ask which payment; never pick one for her."""
    txns = user_txns(turn.db, turn.user.id)
    # payments worth a complaint: money debited but failed, or money owed to her still pending (never a scam request)
    problems = [x for x in txns if not x.risk and ((x.direction == "out" and x.status in {"failed", "pending"} and x.debited)
                                                    or (x.direction == "in" and x.status == "pending"))]
    problems.sort(key=lambda x: (x.direction != "out", -aware(x.created_at).timestamp()))
    focus = turn.db.get(TxnRow, turn.st.focus_txn) if turn.st.focus_txn else None
    if focus:  # the payment we were just talking about goes first, but she still chooses
        problems = [focus] + [x for x in problems if x.id != focus.id]
    cands = problems[:3]
    turn.st.pending_action = {"type": "await_case_text"}
    label = lambda x: f"{inr(x.amount)} {'to' if x.direction == 'out' else 'from'} {x.counterparty}"  # noqa: E731
    when = lambda x: f"{aware(x.created_at):%d %b}"  # noqa: E731
    state = lambda x: "failed" if x.status == "failed" else "still pending"  # noqa: E731
    if cands:
        opts = "Recent problem payments: " + "; ".join(f"{label(x)} on {when(x)}, {state(x)}" for x in cands) + \
               ". Or tell me what happened."
    else:
        opts = "Or just tell me what happened."
    rep = _reply(turn, "case_which", kind="clarification", sugg="case", opts=opts, opts_say=opts.replace("₹", "rupees "))
    rep.data.suggestions = [f"{label(x)} on {when(x)}" for x in cands] + ["Something else"]
    return rep


def h_case_create(turn: Turn) -> BrainReply:
    detail = _has_payment_detail(turn)
    t = _find_txn(turn, failed_only=True) if detail else None
    if not detail and len(re.sub(r"\b(i|want|would|like|to|raise|file|lodge|register|make|open|a|an|the|new|complaint|case|"
                                  r"please|can|you|could|help|me|meera|complain|about|it|one|my)\b", " ",
                                  turn.text, flags=re.I).split()) < 3:
        return _ask_which_payment(turn)
    if t:
        cat = _category_for(t, turn.text)
        desc = turn.text if len(turn.text.split()) > 4 else \
            f"My {inr(t.amount)} payment to {t.counterparty} on {aware(t.created_at):%d %b} failed but the money was debited." \
            if cat == "failed_debit" else f"Problem with {t.id} ({inr(t.amount)}, {t.counterparty})."
        return _case_readback(turn, t, cat, desc)
    words = re.sub(r"\b(raise|file|lodge|register|make|open|a|the|complaint|case|please|i want to|complain)\b", " ",
                   turn.text, flags=re.I)
    if len(words.split()) < 3:
        turn.st.pending_action = {"type": "await_case_text"}
        return _reply(turn, "case_ask_what", kind="clarification", sugg="case")
    return _case_readback(turn, None, _category_for(None, turn.text), turn.text.strip())


def _do_create_case(turn: Turn, pa: dict[str, Any]) -> BrainReply:
    c, dedup = create_case(turn.db, turn.user, txn_id=pa.get("txn_id"), category=pa["category"],
                           description=pa["description"], channel=turn.channel, request_id=turn.request_id)
    turn.st.pending_action = None
    if dedup:
        return _dedupe_reply(turn, c)
    turn.st.case_created = True
    turn.st.focus_case = c.id
    turn.ops.append(CardOp(card=CaseCard(case=case_schema(turn.db, c))))
    turn.ops.append(NavigateOp(route=f"/app/cases/{c.id}"))
    return _reply(turn, "case_created", sugg="case", case_id=c.id, case_id_spoken=_spoken_id(c.id))


def h_confirm(turn: Turn, yes: bool) -> BrainReply:
    pa = turn.st.pending_action
    if not pa or pa.get("type") == "await_case_text":
        turn.st.pending_action = None
        return _reply(turn, "nothing_pending" if yes else "cancelled", kind="smalltalk")
    if not yes:
        turn.st.pending_action = None
        return _reply(turn, "cancelled", kind="data")
    if pa["type"] == "offer_case":
        t = turn.db.get(TxnRow, pa["txn_id"])
        return _case_readback(turn, t, _category_for(t, ""),
                              f"My {inr(t.amount)} payment to {t.counterparty} on {aware(t.created_at):%d %b} failed "
                              f"but the money was debited.")
    if pa["type"] == "case.create":
        return _do_create_case(turn, pa)
    if pa["type"] in ("dup.request", "dup.return"):
        return _do_duplicate(turn, pa)
    if pa["type"] == "gh.start":
        return _do_golden_hour(turn, pa.get("narrative") or "")
    if pa["type"] == "savings.change":
        g = turn.db.get(GoalRow, pa["goal_id"])
        g.mode, g.value = pa["mode"], pa["value"]
        audit.record(turn.db, actor=turn.user.id, action="savings.goal.updated", entity="goal", entity_id=g.id,
                     details={"mode": g.mode, "value": g.value, "via": turn.channel}, request_id=turn.request_id)
        turn.db.commit()
        turn.st.pending_action = None
        sim = _simulate(turn, g)
        turn.ops.append(CardOp(card=GoalCard(goal=goal_schema(g), sim=sim)))
        return _reply(turn, "savings_changed", sugg="savings", **_rule_words(g.mode, g.value))
    turn.st.pending_action = None
    return _reply(turn, "nothing_pending", kind="smalltalk")


# ------------------------------------------------------------------ paid twice
def _plain(turn: Turn, intent: str, say: str, chips: list[str], *, kind: str = "data",
           options: Optional[list[str]] = None) -> BrainReply:
    return BrainReply(say=say, display=say, kind=kind, options=options or [], ui=UiOps(ops=turn.ops) if turn.ops else None,
                      data=BrainData(intent=intent, lang=turn.lang, session_id=turn.st.session_id, ai_used=False,
                                     turn_id=make_id("TRN"), suggestions=chips, display=say,
                                     focus_txn_id=turn.st.focus_txn, focus_case_id=turn.st.focus_case))


def _r_amt(v: float) -> str:
    return f"{v:,.0f} rupees"


def _clock(t: TxnRow) -> str:
    return f"{aware(t.created_at):%d %b, %I:%M %p}".replace(" 0", " ")


def h_duplicate(turn: Turn) -> BrainReply:
    from ..services import find_duplicates

    dups = find_duplicates(turn.db, turn.user.id)
    wants_in = re.search(r"\b(customer|paid me|to me|received|got)\b", turn.text, re.I)
    named = _match_name(turn.text, [d["second"] for d in dups])
    if not named:
        # she asks again about a pair she already asked to be returned: give its status, not another payee's pair
        done = list(turn.db.scalars(select(CaseRow).where(CaseRow.user_id == turn.user.id, CaseRow.category == "duplicate")
                                    .order_by(CaseRow.created_at.desc())))
        txns = {c.id: turn.db.get(TxnRow, c.txn_id) for c in done if c.txn_id}
        hit = _match_name(turn.text, [t for t in txns.values() if t])
        if hit:
            c = next(c for c in done if txns.get(c.id) is not None and txns[c.id].counterparty == hit)
            from ..services import owner_of
            o, t = owner_of(c), txns[c.id]
            turn.st.focus_case = c.id
            turn.ops.append(CardOp(card=CaseCard(case=case_schema(turn.db, c))))
            say = (f"You already asked {hit} to return the extra {_r_amt(t.amount)}, and complaint {c.id} tracks it. "
                   f"It is {status_word(c.status, 'en')}, with {o['name']}, our {o['title']}. {hit} can return it with one "
                   f"tap in their app; if they do not reply in 48 hours, it becomes a dispute with their bank with both "
                   f"payments as proof, and you hear from us within 2 working days. Do you think someone tricked you into "
                   f"paying? Say yes and I will help you call 1930 in the golden hour and file an urgent fraud complaint.")
            turn.st.followup = {"own": turn.st.turns, "yes": f"I was cheated, I paid {t.amount:.0f} rupees to {hit} and want to report it",
                                "no_say": "Good. Then the return request is enough. I will tell you as soon as it moves."}
            return _plain(turn, "payments.duplicate", say, ["Yes, I was cheated", f"What is the status of {c.id}?"])
    if named:
        dups = [d for d in dups if d["counterparty"] == named] or dups
    dups.sort(key=lambda d: (d["direction"] != ("in" if wants_in else "out")))
    if not dups:
        return _plain(turn, "payments.duplicate",
                      "I checked your payments for the last 7 days. Nothing was paid twice: every payment went through once. "
                      "Tip: if a payment shows no confirmation, ask me before you pay again. I will check its real status first.",
                      ["Show today's payments", "Any failed payments?"])
    d = dups[0]
    a, b, cp, amt, gap = d["first"], d["second"], d["counterparty"], d["amount"], d["gap_min"]
    turn.st.focus_txn = b.id
    mins = f"{gap} minute{'s' if gap != 1 else ''}"
    if d["direction"] == "out":
        turn.st.pending_action = {"type": "dup.request", "txn_id": b.id, "first_id": a.id}
        turn.ops.append(CardOp(card=ConfirmCard(title="Paid twice? Ask for one back", lines=[
            f"1st: {inr(amt)} to {cp}, {_clock(a)} · UTR {a.utr}",
            f"2nd: {inr(amt)} to {cp}, {_clock(b)} · {mins} later · UTR {b.utr}",
            "Both went through, so the money reached them twice.",
            f"{cp} gets a one-tap request in their Paytm app to return {inr(amt)}. No phone number or visit needed.",
            "No reply in 48 hours: it becomes a complaint with both payments as proof, and the bank dispute is raised for you.",
            "RBI rule: had a payment failed with money taken, the bank must return it in 1 day (T+1), or pay you ₹100 for every day of delay."],
            confirm_text="Yes, ask for it back", cancel_text="No")))
        say = (f"Don't worry, this is fixable. I checked your account: you paid {cp} {_r_amt(amt)} twice, {mins} apart, "
               f"and both went through, so the first one did not really fail. The screen just did not confirm it. "
               f"Had money been taken on a failed payment, RBI rules make the bank return it within one day, and pay you "
               f"100 rupees for every day of delay. Here {cp} has the extra money, so we ask them for it. "
               f"Shall I ask them to return the second payment? They get a one-tap request in their Paytm app, so you do "
               f"not need their phone number. If they do not reply in 48 hours, I will make it a complaint with both "
               f"payments as proof.")
        return _plain(turn, "payments.duplicate", say, ["Yes, ask for it back", "No"], kind="clarification", options=["yes", "no"])
    turn.st.pending_action = {"type": "dup.return", "txn_id": b.id}
    turn.ops.append(CardOp(card=ConfirmCard(title="A customer paid you twice", lines=[
        f"1st: {inr(amt)} from {cp}, {_clock(a)} · UTR {a.utr}",
        f"2nd: {inr(amt)} from {cp}, {_clock(b)} · {mins} later · UTR {b.utr}",
        f"Send the extra {inr(amt)} back to the same UPI id, {b.counterparty_vpa_masked}."],
        confirm_text=f"Yes, return {inr(amt)}", cancel_text="No")))
    say = (f"{cp} paid you {_r_amt(amt)} twice, {mins} apart. Shall I send the extra {_r_amt(amt)} back to the same UPI id? "
           f"Returning it quickly keeps your customer's trust.")
    return _plain(turn, "payments.duplicate", say, [f"Yes, return it", "No"], kind="clarification", options=["yes", "no"])


def _do_duplicate(turn: Turn, pa: dict[str, Any]) -> BrainReply:
    from ..services import add_event, return_duplicate

    turn.st.pending_action = None
    t = turn.db.get(TxnRow, pa["txn_id"])
    if pa["type"] == "dup.return":
        back = return_duplicate(turn.db, turn.user, t, turn.request_id)
        say = (f"Done. I sent {_r_amt(t.amount)} back to {t.counterparty}, to the same UPI id. Reference ending "
               f"{back.utr[-4:]}. She will see it in her account in a few seconds.")
        return _plain(turn, "payments.duplicate", say, ["Show today's payments", "How much did I earn today?"])
    first = turn.db.get(TxnRow, pa.get("first_id") or "")
    gap = max(1, round((aware(t.created_at) - aware(first.created_at)).total_seconds() / 60)) if first else 0
    desc = (f"Paid {t.counterparty} {inr(t.amount)} twice, {gap} min apart ({first.id if first else ''} and {t.id}), "
            f"both successful. The first showed no confirmation. Asked {t.counterparty} to return the second payment.")
    c, dedup = create_case(turn.db, turn.user, txn_id=t.id, category="duplicate", description=desc,
                           channel=turn.channel, request_id=turn.request_id)
    if not dedup:
        add_event(turn.db, c, actor="system", title=f"Return request sent to {t.counterparty}",
                  detail=f"One-tap request in their Paytm app to return {inr(t.amount)} (UTR {t.utr}). If there is no "
                         f"reply in 48 hours this becomes a dispute with their bank, with both payments as proof.")
        turn.db.commit()
    turn.st.focus_case = c.id
    turn.ops.append(CardOp(card=CaseCard(case=case_schema(turn.db, c))))
    say = (f"Done. I have asked {t.counterparty} to return {_r_amt(t.amount)}. Complaint {_spoken_id(c.id)} tracks it. "
           f"They can return it with one tap in their app. If they do not reply in 48 hours, our grievance team takes it "
           f"up as a dispute with their bank, with both payments as proof, and you will hear from us within 2 working "
           f"days. One more question: do you think someone tricked you into paying? Say yes and I will help you call "
           f"1930 in the golden hour and file an urgent fraud complaint, or say no if it was an honest mistake.")
    turn.st.followup = {"own": turn.st.turns,
                        "yes": f"I was cheated, I paid {inr(t.amount, symbol=False)} rupees to {t.counterparty} and want to report it",
                        "no_say": f"Good. Then the return request is enough. I will tell you as soon as {t.counterparty} "
                                  f"sends the {_r_amt(t.amount)} back."}
    return _plain(turn, "payments.duplicate", say, ["Yes, I was cheated", "No, it was a mistake"])


def h_pay_again(turn: Turn) -> BrainReply:
    from ..services import find_duplicates

    outs = [t for t in user_txns(turn.db, turn.user.id) if t.direction == "out" and t.category not in ("Refund",)]
    outs.sort(key=lambda t: aware(t.created_at), reverse=True)
    named = _match_name(turn.text, outs)
    amt = parse_amount(turn.text)
    cand = [t for t in outs if (not named or t.counterparty == named) and (not amt or abs(t.amount - amt) < 0.5)]
    t = cand[0] if cand else None
    if not t or (not named and not amt and now_ist() - aware(t.created_at) > timedelta(hours=1)):
        return _plain(turn, "payments.pay_again",
                      "Please do not pay again yet. Tell me who you paid, or the amount, and I will check whether the "
                      "first payment went through. A missing screen does not mean the payment failed.",
                      ["My payment to Kaveri Gas Agency didn't show any confirmation. Should I pay again?"])
    turn.st.focus_txn = t.id
    cp, when = t.counterparty, _clock(t)
    dup = next((d for d in find_duplicates(turn.db, turn.user.id) if d["second"].id == t.id or d["first"].id == t.id), None)
    if t.status == "success":
        say = (f"Do not pay again. Your {_r_amt(t.amount)} to {cp} went through on {when}, UTR ending {t.utr[-4:]}. "
               f"The screen may not have shown it, but the money reached them.")
        if dup:
            say += f" In fact you already paid them twice. Shall I ask {cp} to return one?"
            turn.st.pending_action = {"type": "dup.request", "txn_id": dup["second"].id, "first_id": dup["first"].id}
            return _plain(turn, "payments.pay_again", say, ["Yes, ask for it back", "No"], kind="clarification", options=["yes", "no"])
    elif t.status == "pending":
        say = (f"Do not pay again yet. Your {_r_amt(t.amount)} to {cp} is still processing. Most finish in a few minutes. "
               f"If it fails, the money comes back to you. I will tell you when it is done.")
    elif t.status == "failed" and t.debited:
        say = (f"Do not pay again. The {_r_amt(t.amount)} to {cp} failed, but the money was taken from your account. "
               f"By RBI rules your bank must return it. Shall I raise a complaint so it comes back on time?")
        turn.st.pending_action = {"type": "offer_case", "txn_id": t.id}
        return _plain(turn, "payments.pay_again", say, ["Yes, raise it", "No"], kind="clarification", options=["yes", "no"])
    else:
        say = f"It is safe to pay again. The {_r_amt(t.amount)} to {cp} on {when} failed and no money left your account."
    turn.ops.append(CardOp(card=TxnCard(txn=txn_schema(t, None))))
    return _plain(turn, "payments.pay_again", say, ["Did I pay anyone twice by mistake?", "Show today's payments"])


def h_case_status(turn: Turn) -> BrainReply:
    m = re.search(r"\bBH-\d{3,5}\b", turn.text, re.I)
    q = select(CaseRow).where(CaseRow.user_id == turn.user.id)
    c = None
    if m:
        c = turn.db.scalars(q.where(CaseRow.id == m.group(0).upper())).first()
    if not c and turn.st.focus_case:
        c = turn.db.scalars(q.where(CaseRow.id == turn.st.focus_case)).first()
    if not c:
        c = turn.db.scalars(q.where(CaseRow.status.in_(OPEN_STATUSES)).order_by(CaseRow.updated_at.desc())).first()
    if not c:
        turn.ops.append(NavigateOp(route="/app/cases"))
        return _reply(turn, "case_none", sugg="default")
    turn.st.focus_case = c.id
    cs = case_schema(turn.db, c)
    turn.ops += [CardOp(card=CaseCard(case=cs)), NavigateOp(route=f"/app/cases/{c.id}")]
    last = cs.events[-1].title if cs.events else c.title
    r = _reply(turn, "case_status", sugg="case", case_id=c.id, case_id_spoken=_spoken_id(c.id), last=last,
               status_en=status_word(c.status, "en"), status_hi=status_word(c.status, "hi"),
               status_kn=status_word(c.status, "kn"))
    if c.status in OPEN_STATUSES and turn.lang == "en":
        from ..services import owner_of
        o = owner_of(c)
        nxt = {"s_rohit": "the Grievance Redressal Officer", "a_priya": "the Nodal Officer",
               "s_arjun": "the Nodal Officer"}.get(o["user_id"], "the RBI Ombudsman")
        due, d = aware(c.created_at), 0
        while d < 2:
            due += timedelta(days=1)
            d += due.weekday() < 5
        extra = (f" It is with {o['name']}, our {o['title']}. The promise is an answer by {due.strftime('%d %b')}, "
                 f"2 working days from when you raised it. If that is missed, it moves up on its own to {nxt}.")
        r = r.model_copy(update={"say": r.say.rstrip() + extra,
                                 "display": (r.display.rstrip() + extra) if r.display else r.display})
    return r


def h_scan(turn: Turn) -> BrainReply:
    m = re.search(r"(?:check (?:this|the|my)?\s*(?:message|sms|msg|link|request)?|scan(?: this)?|is this (?:message |sms |msg |link )?(?:a )?(?:scam|fraud|safe)\??)\s*[:\-–]?\s*(.+)$",
                  turn.text, re.I | re.S)
    body = (m.group(1).strip() if m else "").strip(" :\"'“”")
    if len(body) < 12:
        turn.ops.append(OpenSheetOp(sheet="scan", params={}))
        return _reply(turn, "scan_ask", kind="clarification", sugg="safety")
    res = scan_text(body, kind=None)
    audit.record(turn.db, actor=turn.user.id, action="scan.run", entity="scan", entity_id=res.id,
                 details={"verdict": res.verdict, "pattern": res.pattern, "via": turn.channel},
                 request_id=turn.request_id)
    turn.db.commit()
    turn.ai_used = turn.ai_used or res.ai_used
    if res.verdict != "safe":
        from ..events import feed
        feed(f"Scam X-ray stopped a {(res.pattern or 'suspicious').lower()} message · {turn.user.name} by {turn.channel}", "warn")
    turn.ops.append(CardOp(card=ScanCard(result=res)))
    return _reply(turn, f"scan_{res.verdict}", sugg="safety", headline=res.headline,
                  pattern=(res.pattern or "several warning signs").lower() if res.pattern else "several warning signs")


def h_golden_hour(turn: Turn) -> BrainReply:
    """Fraud just happened: tell her to call 1930 at once, then read back and wait for her yes before filing."""
    turn.st.pending_action = {"type": "gh.start", "narrative": turn.text.strip()}
    turn.ops.append(CardOp(card=ConfirmCard(title="Raise an urgent fraud complaint?",
                                            lines=["Call 1930 now: it is free and open all day", "Priority: urgent (golden hour)",
                                                   f"Your words: “{turn.text.strip()[:140]}”"],
                                            confirm_text={"hi": "हाँ, दर्ज करो", "kn": "ಹೌದು, ದಾಖಲಿಸಿ"}.get(turn.lang, "Yes, raise it"),
                                            cancel_text={"hi": "नहीं", "kn": "ಬೇಡ"}.get(turn.lang, "No"))))
    return _reply(turn, "gh_readback", kind="clarification", options=["yes", "no"], sugg="confirm",
                  desc=turn.text.strip()[:140])


def _do_golden_hour(turn: Turn, narrative: str) -> BrainReply:
    turn.st.pending_action = None
    g = gh_service.start(turn.db, turn.user, narrative=narrative, txn_id=None, fraud_at=None, channel=turn.channel,
                         request_id=turn.request_id)
    turn.ai_used = turn.ai_used or g.ai_used
    turn.st.focus_case = g.case_id
    turn.st.case_created = True
    turn.ops += [CardOp(card=GoldenHourCard(gh=g)), OpenSheetOp(sheet="golden_hour", params={"id": g.id})]
    return _reply(turn, "gh_started", sugg="safety", case_id=g.case_id, case_id_spoken=_spoken_id(g.case_id or ""))


def _summary(turn: Turn):
    return finance_summary(turn.db, turn.user)


def _summary_card(fs) -> CardOp:
    return CardOp(card=SummaryCard(summary=SummaryPick(today=fs.today, week=fs.week, month=fs.month,
                                                       safe_to_spend=fs.safe_to_spend, pending_in=fs.pending_in)))


def h_today(turn: Turn) -> BrainReply:
    fs = _summary(turn)
    turn.ops += [_summary_card(fs), HighlightOp(target="today")]
    return _reply(turn, "today", sugg="money", m_earned=fs.today.earned, m_spent=fs.today.spent,
                  count=fs.today.txn_count, m_sts=fs.safe_to_spend)


def h_week(turn: Turn) -> BrainReply:
    fs = _summary(turn)
    turn.ops += [_summary_card(fs), HighlightOp(target="week")]
    return _reply(turn, "week", sugg="money", m_earned=fs.week.earned, m_spent=fs.week.spent, m_net=fs.month.net)


def h_safe(turn: Turn) -> BrainReply:
    fs = _summary(turn)
    commit = -sum(b.amount for b in fs.safe_to_spend_breakdown if b.kind in {"commitment", "buffer"})
    turn.ops += [_summary_card(fs), HighlightOp(target="safe-to-spend")]
    return _reply(turn, "safe_to_spend", sugg="money", m_sts=fs.safe_to_spend, m_bal=fs.balance, m_commit=commit,
                  m_pending=fs.pending_in)


def h_plan(turn: Turn) -> BrainReply:
    """Balance, what is already set aside, and a simple business / home / savings split on her real week."""
    fs = _summary(turn)
    commit = -sum(b.amount for b in fs.safe_to_spend_breakdown if b.kind in {"commitment", "buffer"})
    turn.ops += [_summary_card(fs), HighlightOp(target="safe-to-spend")]
    if turn.lang != "en":
        return h_safe(turn)
    earned, spent = fs.week.earned, fs.week.spent
    r = lambda v: f"{v:,.0f} rupees"
    g = _goal(turn)
    goal = (f" You are saving for {g.name}: {r(g.saved)} of {r(g.target)} so far." if g else "")
    say = (f"Your balance is {r(fs.balance)}. {r(commit)} of it is kept aside for bills due this week, so "
           f"{r(fs.safe_to_spend)} is free to use. In the last 7 days you earned {r(earned)} and spent {r(spent)}. "
           f"A simple split that works for a small shop: half for the business, that is stock and bills, 30 percent for "
           f"home, and 20 percent into savings. On this week's earnings that is about {r(earned * .5)} for the business, "
           f"{r(earned * .3)} for home and {r(earned * .2)} for savings.{goal} Three habits help: move the savings part "
           f"first, on the day the money comes in; keep shop money and home money apart; and keep a small emergency "
           f"fund of one month's expenses before anything else. Shall I set up a weekly savings goal for you?")
    return _plain(turn, "money.plan", say, ["Set a savings goal", "How much can I safely spend today?"])


def h_account_safety(turn: Turn) -> BrainReply:
    say = ("Here is how to keep your account safe. Never share your UPI PIN or an OTP, with anyone, even someone who "
           "says they are from Paytm or the bank: we never ask. Only enter your PIN to send money, never to receive it. "
           "Do not install screen-sharing apps on a caller's request. If you think someone has your PIN or money left "
           "without you, call 1930 at once, in the golden hour, and tell me so I can raise a fraud complaint. If you "
           "got a message or link that worried you, read it out to me and I will check it.")
    return _plain(turn, "trust.account_safety", say, ["Check a message", "Any failed payments?"])


_PURPOSE = re.compile(r"\b(?:for|on|to buy|buy|purchase|kharidne|ke liye|ge|kke)\s+(?:a |an |the |new |naya )?([a-zA-Z][a-zA-Z ]{2,30})", re.I)


def h_afford(turn: Turn) -> BrainReply:
    amount = parse_amount(turn.text)
    if not amount:
        turn.ops.append(OpenSheetOp(sheet="afford", params={}))
        return _reply(turn, "afford_ask", kind="clarification", sugg="money")
    pm = _PURPOSE.search(turn.text)
    purpose = pm.group(1).strip() if pm else "this purchase"
    purpose = re.split(r"\b(by|in|within|next|this|today|tomorrow|now)\b", purpose)[0].strip() or "this purchase"
    by = None
    wm = re.search(r"(?:in|within|next)\s+(\d+|a|one|two)\s+(day|days|week|weeks)", turn.text, re.I)
    now = now_ist()
    if wm:
        n = {"a": 1, "one": 1, "two": 2}.get(wm.group(1).lower(), None) or int(wm.group(1))
        by = now + (timedelta(weeks=n) if wm.group(2).startswith("week") else timedelta(days=n))
    elif re.search(r"\b(today|now|abhi|aaj)\b", turn.text, re.I):
        by = now
    elif re.search(r"\btomorrow|kal\b", turn.text, re.I):
        by = now + timedelta(days=1)
    fs = _summary(turn)
    txns = user_txns(turn.db, turn.user.id)
    res = fin_rules.afford(amount=amount, purpose=purpose, by_date=by, fin=fs, txns=txns,
                           pending=fin_rules.pending_incoming(txns), now=now)
    audit.record(turn.db, actor=turn.user.id, action="afford.checked", entity="afford", entity_id=res.receipt.id,
                 details={"amount": amount, "verdict": res.verdict, "via": turn.channel}, request_id=turn.request_id)
    turn.db.commit()
    turn.ops.append(CardOp(card=AffordCard(result=res)))
    return _reply(turn, f"afford_{res.verdict}", sugg="money", m_amount=amount, purpose=res.purpose,
                  m_left=res.safe_to_spend - amount, m_short=res.shortfall,
                  d_by=datetime.fromisoformat(res.by_date))


def _goal(turn: Turn) -> Optional[GoalRow]:
    return turn.db.scalars(select(GoalRow).where(GoalRow.user_id == turn.user.id).order_by(GoalRow.created_at)).first()


def _simulate(turn: Turn, g: GoalRow, mode: Optional[str] = None, value: Optional[float] = None):
    hist = fin_rules.weekly_sales_and_net(user_txns(turn.db, turn.user.id), now_ist())
    return sav_rules.simulate(history=hist, target=g.target, saved=g.saved, mode=mode or g.mode,
                              value=value if value is not None else g.value, now=now_ist())


def _rule_words(mode: str, value: float) -> dict[str, str]:
    if mode == "percent":
        return {"rule_en": f"{value:g} percent of every sale", "rule_hi": f"हर बिक्री का {value:g}%",
                "rule_kn": f"ಪ್ರತಿ ಮಾರಾಟದ {value:g}%"}
    return {"rule_en": f"{inr(value)} every week", "rule_hi": f"हर हफ़्ते {inr(value)}",
            "rule_kn": f"ಪ್ರತಿ ವಾರ {inr(value)}"}


def h_savings_status(turn: Turn) -> BrainReply:
    g = _goal(turn)
    if not g:
        turn.ops.append(OpenSheetOp(sheet="goal", params={}))
        return _reply(turn, "savings_none", kind="clarification", sugg="savings")
    sim = _simulate(turn, g)
    turn.ops += [CardOp(card=GoalCard(goal=goal_schema(g), sim=sim)), NavigateOp(route="/app/savings")]
    return _reply(turn, "savings_status", sugg="savings", m_saved=g.saved, m_target=g.target, goal=g.name,
                  weeks=sim.weeks_p50, weeks_fast=sim.weeks_p10, weeks_slow=sim.weeks_p90)


def h_savings_change(turn: Turn) -> BrainReply:
    g = _goal(turn)
    if not g:
        return h_savings_status(turn)
    pct = parse_percent(turn.text)
    if pct is not None:
        mode, value = "percent", pct
    else:
        amt = parse_amount(turn.text)
        if not amt:
            return _reply(turn, "savings_ask", kind="clarification", sugg="savings")
        mode, value = "fixed", amt
    if mode == "percent" and not (0 < value <= 50):
        return _reply(turn, "savings_ask", kind="clarification", sugg="savings")
    sim = _simulate(turn, g, mode, value)
    turn.st.pending_action = {"type": "savings.change", "goal_id": g.id, "mode": mode, "value": value}
    words = _rule_words(mode, value)
    turn.ops.append(CardOp(card=ConfirmCard(title="Change your savings?",
                                            lines=[f"Goal: {g.name}", f"New rule: {words['rule_en']}",
                                                   f"Likely in about {sim.weeks_p50} weeks", sim.note],
                                            confirm_text={"hi": "हाँ, बदलो", "kn": "ಹೌದು, ಬದಲಿಸಿ"}.get(turn.lang, "Yes, change it"),
                                            cancel_text={"hi": "नहीं", "kn": "ಬೇಡ"}.get(turn.lang, "No"))))
    return _reply(turn, "savings_readback", kind="clarification", options=["yes", "no"], sugg="confirm",
                  goal=g.name, weeks=sim.weeks_p50, **words)


def h_credit(turn: Turn) -> BrainReply:
    amount = parse_amount(turn.text)
    if not amount:
        turn.ops.append(OpenSheetOp(sheet="credit", params={}))
        return _reply(turn, "credit_ask", kind="clarification", sugg="credit")
    tenure = parse_tenure_months(turn.text) or 12
    offer = credit_rules.pick_offer(amount, tenure)
    lean, typical = fin_rules.lean_and_typical_month(user_txns(turn.db, turn.user.id), now_ist())
    res = credit_rules.check(offer, amount, tenure, lean, typical)
    audit.record(turn.db, actor=turn.user.id, action="credit.checked", entity="credit", entity_id=res.receipt.id,
                 details={"amount": amount, "tenure": tenure, "verdict": res.verdict, "via": turn.channel},
                 request_id=turn.request_id)
    turn.db.commit()
    turn.ops.append(CardOp(card=CreditCard(result=res)))
    return _reply(turn, f"credit_{res.verdict}", sugg="credit", m_amount=amount, months=tenure, m_emi=round(res.emi),
                  m_suggest=res.suggested_amount or 0)


def _product_for(text: str) -> str:
    t = text.lower()
    if re.search(r"hospital cash|accident|injur|disab|kamai|daily cash|durghatna|apaghata", t):
        return "ins_kamai"
    if re.search(r"health|hospital|doctor|maternity|pregnan|delivery|illness|disease|surgery|swasthya|aspatre|aspatal|बीमारी|अस्पताल", t):
        return "ins_health"
    return "ins_shop"


def h_insurance(turn: Turn) -> BrainReply:
    pid = _product_for(turn.text)
    ans = policy_ask(pid, turn.text, lang=turn.lang)
    turn.ai_used = turn.ai_used or ans.ai_used
    audit.record(turn.db, actor=turn.user.id, action="policy.asked", entity="product", entity_id=pid,
                 details={"covered": ans.covered, "via": turn.channel}, request_id=turn.request_id)
    turn.db.commit()
    turn.ops.append(CardOp(card=PolicyCard(answer=ans)))
    product = next(p.name for p in PRODUCTS if p.id == pid)
    clause = ans.citations[0].clause_id if ans.citations else ""
    short = ans.answer.split(". ")[0].rstrip(".") + "." if ans.answer else ""
    return _reply(turn, f"policy_{ans.covered}", sugg="policy", product=product, clause=clause, answer=ans.answer,
                  answer_short=short)


def h_lang(turn: Turn) -> BrainReply:
    lang = target_lang(turn.text) or turn.lang
    turn.st.lang = lang
    turn.lang = lang
    if turn.st.session_id:
        row = turn.db.get(VoiceSessionRow, turn.st.session_id)
        if row:
            row.lang = lang
            turn.db.commit()
    return _reply(turn, "lang_switched", kind="smalltalk", lang_name=LANG_NAMES[lang])


def h_nav(turn: Turn) -> BrainReply:
    key = screen_for(turn.text) or "home"
    route, names = SCREENS[key]
    turn.ops.append(NavigateOp(route=route))
    return _reply(turn, "nav_open", kind="data", screen_en=names["en"], screen_hi=names["hi"], screen_kn=names["kn"])


def h_payments_status(turn: Turn) -> BrainReply:
    pend = re.search(r"pending|aaya nahi|not (yet )?received|bandilla|अटका|पेंडिंग", turn.text, re.I)
    t = _find_txn(turn, statuses={"pending"} if pend else None)
    if not t and pend:
        txns = [x for x in user_txns(turn.db, turn.user.id) if x.status == "pending" and x.rail != "UPI-Collect"]
        t = max(txns, key=lambda x: aware(x.created_at)) if txns else None
    if not t:
        turn.ops.append(NavigateOp(route="/app/payments"))
        return _reply(turn, "txn_none", kind="clarification")
    if t.status in {"failed"} or (t.direction == "in" and t.status == "pending" and t.rail != "UPI-Collect"):
        turn.st.focus_txn = t.id
        return h_failed_rights_for(turn, t)
    case = cases_by_txn(turn.db, [t.id]).get(t.id)
    turn.st.focus_txn = t.id
    turn.ops += [CardOp(card=TxnCard(txn=txn_schema(t, case))), NavigateOp(route=f"/app/payments/{t.id}")]
    return _reply(turn, "txn_found", **_txn_params(t, turn.lang))


def h_failed_rights_for(turn: Turn, t: TxnRow) -> BrainReply:
    turn.text = f"{t.id}"
    return h_failed_rights(turn)


def _pending_text_case(turn: Turn) -> BrainReply:
    if re.match(r"^\W*(something else|other|another|none of (these|them)|different)\b", turn.text, re.I):
        turn.st.pending_action = {"type": "await_case_text"}
        return _reply(turn, "case_ask_what", kind="clarification", sugg="case")
    turn.st.pending_action = None
    t = _find_txn(turn, failed_only=True) if _has_payment_detail(turn) else None
    return _case_readback(turn, t, _category_for(t, turn.text), turn.text.strip())


def h_verify(turn: Turn) -> BrainReply:
    """Fake-payment-screenshot check: did this money really reach her account? (screens can be faked; the ledger can't)"""
    now = now_ist()
    amt = parse_amount(turn.text)
    txns = [t for t in user_txns(turn.db, turn.user.id) if t.direction == "in" and aware(t.created_at) >= now - timedelta(days=2)]
    name = _match_name(turn.text, txns)
    cands = [t for t in txns if (amt is None or abs(t.amount - amt) < 0.5) and (not name or t.counterparty == name)]
    ok = [t for t in cands if t.status == "success"]
    first = turn.user.name.split()[0]
    who = f" from {name}" if name else ""
    amt_s = inr(amt) if amt else "that payment"
    if not (amt or name):
        say = "Tell me the amount and who paid, like: did 500 from Ramesh come? I will check your real account, not the screenshot."
        kn = "ಎಷ್ಟು ದುಡ್ಡು, ಯಾರು ಕಳ್ಸಿದ್ರು ಹೇಳಿ — ಉದಾಹರಣೆಗೆ ‘ರಮೇಶ್ ₹500 ಕಳ್ಸಿದ್ರು, ಬಂತಾ?’ screenshot ಅಲ್ಲ, ನಿಮ್ಮ ನಿಜವಾದ account ನೋಡ್ತೀನಿ."
        ks = "Eshtu duddu, yaaru kalsidru heli. Udaaharanege, Ramesh five hundred kalsidru, banta? Screenshot alla, nimma nijavaada account nodtini."
        chips = ["Did 500 from Ramesh come?", "Show today's payments"]
    elif ok:
        t = max(ok, key=lambda x: aware(x.created_at))
        when = aware(t.created_at).astimezone(IST).strftime("%I:%M %p").lstrip("0")
        say = (f"Yes {first} ji, {inr(t.amount)} from {t.counterparty} has really reached your account at {when}. "
               f"Reference ending {t.utr[-4:]}. It is safe to hand over the goods.")
        kn = (f"ಹೌದು {first} ಅವ್ರೆ, {t.counterparty} ಕಡೆಯಿಂದ {inr(t.amount)} ನಿಜವಾಗ್ಲೂ ನಿಮ್ಮ account ಗೆ {when} ಕ್ಕೆ ಬಂದಿದೆ. "
              f"Reference ಕೊನೆ {t.utr[-4:]}. ಸಾಮಾನು ಕೊಡ್ಬಹುದು, ತೊಂದರೆ ಇಲ್ಲ.")
        ks = (f"Houdu {first} avre, {t.counterparty} kadeyinda {spoken_rupees(round(t.amount))} nijavaaglu nimma account ge {when} kke bandide. "
              "Saamaanu kodbahudu, tondare illa.")
        chips = ["How much did I earn today?", "Check another payment"]
    else:
        pend = [t for t in cands if t.status == "pending"]
        if pend:
            say = (f"{amt_s}{who} is only pending, not received yet, {first} ji. Please wait for the Soundbox to announce it "
                   "before you hand over the goods. Shall I keep watching and tell you when it lands?")
            kn = "ಆ ದುಡ್ಡು ಇನ್ನೂ pending ಇದೆ, ಬಂದಿಲ್ಲ. Soundbox ಹೇಳೋವರೆಗೂ ಸಾಮಾನು ಕೊಡ್ಬೇಡಿ. ಬಂದ ತಕ್ಷಣ ಹೇಳ್ಲಾ?"
            ks = "Aa duddu innu pending ide, bandilla. Soundbox helovaregu saamaanu kodbedi. Banda takshana hella?"
        else:
            say = (f"No {first} ji, {amt_s}{who} has not reached your account in the last two days. A screenshot or an SMS is "
                   "not proof; fake payment apps make them look real. Do not hand over the goods. Shall I check their message for a scam?")
            kn = ("ಇಲ್ಲ, ಕಳೆದ ಎರಡು ದಿನದಲ್ಲಿ ಆ ದುಡ್ಡು ನಿಮ್ಮ account ಗೆ ಬಂದಿಲ್ಲ. screenshot, SMS ನಂಬ್ಬೇಡಿ — fake app ಗಳಿಂದ ಅದನ್ನ "
                  "ನಿಜದ ತರ ಮಾಡ್ತಾರೆ. ಸಾಮಾನು ಕೊಡ್ಬೇಡಿ. ಅವ್ರ message ಮೋಸನಾ ಅಂತ ಚೆಕ್ ಮಾಡ್ಲಾ?")
            ks = ("Illa, kaleda eradu dinadalli aa duddu nimma account ge bandilla. Screenshot, SMS nambbedi, fake app galinda adanna "
                  "nijada thara maadtaare. Saamaanu kodbedi. Avra message mosa-na anta check maadla?")
        chips = ["Yes, check the message", "Show today's payments", "Someone cheated me"]
    display = kn if turn.lang == "kn" else say
    if turn.lang == "kn":
        say = clean_say(ks, max_words=70)
        chips = suggestions("default", "kn")
    return BrainReply(say=say, display=display, kind="data", options=[], ui=UiOps(ops=turn.ops) if turn.ops else None,
                      data=BrainData(intent="payments.verify", lang=turn.lang, session_id=turn.st.session_id, ai_used=False,
                                     turn_id=make_id("TRN"), suggestions=chips, display=display,
                                     focus_txn_id=turn.st.focus_txn, focus_case_id=turn.st.focus_case))


HANDLERS = {
    "payments.failed_rights": h_failed_rights, "case.create": h_case_create, "case.status": h_case_status,
    "trust.scan": h_scan, "trust.golden_hour": h_golden_hour, "money.today": h_today, "money.week": h_week,
    "money.safe_to_spend": h_safe, "money.plan": h_plan, "trust.account_safety": h_account_safety, "money.afford": h_afford, "savings.status": h_savings_status,
    "savings.change": h_savings_change, "credit.check": h_credit, "insurance.ask": h_insurance,
    "lang.switch": h_lang, "nav.open": h_nav, "payments.status": h_payments_status, "payments.verify": h_verify,
    "payments.duplicate": h_duplicate, "payments.pay_again": h_pay_again,
}


def _llm_intent(text: str, ctx: str = "") -> Optional[tuple[str, Optional[float]]]:
    prompt = (guard.data_block(ctx) + "\n" if ctx else "") + "<user>" + guard.for_llm(text) + "</user>"
    out = get_llm().json(
        "You classify a message from a small shop owner in India (English, Hindi or Kannada, maybe romanised) "
        "into exactly one intent. Spoken Kannada often arrives spelled phonetically in Roman letters by a speech recogniser, "
        "with mistakes (duddu/dudu=money, cut aaytu=money was debited, barlilla/bandilla=did not come, bandideya/banta=has it come, "
        "mosa=fraud/cheating, complaint haakbeku=want to file a complaint, enaaytu=what happened, ivattu=today, eshtu=how much, "
        "ulitaaya=savings, saala=loan, baddi=interest, vaapas=back/refund, yaavaaga=when). Read it by sound. Use \"chat\" for general questions, advice, opinions, general knowledge or anything "
        "that is not one of the app actions. Use an app intent only when the user clearly asks for that action. "
        "Understand meaning, not exact words (page/screen/portal/section/tab/login all mean a place in the app). Meanings: "
        "nav.open=open/go to/show any screen or section (home, money, shield, grow, savings, payments, complaints/cases, me/profile/settings/login); "
        "case.status=see/track existing complaints; case.create=raise a NEW complaint about a problem or fraud; "
        "payments.failed_rights=a specific failed/stuck payment; payments.status=list of payments; "
        "payments.verify=did a specific incoming payment really arrive / is a payment screenshot real; "
        "payments.duplicate=a payment was made or received twice by mistake, wants one back; "
        "payments.pay_again=a payment showed no confirmation, should she pay again; "
        "trust.scan=check a suspicious SMS/message/link/call (KYC, lottery, refund, OTP requests); "
        "trust.golden_hour=money just stolen by fraud, needs urgent help; money.today/week=ONLY when asking about her own earnings/sales/income numbers (weather, news, general questions are chat); "
        "money.safe_to_spend=how much can I spend; money.afford=can I afford X; savings.status/change=savings goal; "
        "credit.check=loan; insurance.ask=insurance policy question; lang.switch=change language. "
        "Reply only JSON {\"intent\": one of " + ", ".join(list(INTENTS) + ["chat"]) +
        ", \"amount\": number|null, \"name\": string|null}." + guard.DATA_RULE, prompt, max_tokens=60)
    if not out or (out.get("intent") not in INTENTS and out.get("intent") != "chat"):
        return None
    amt = out.get("amount")
    if isinstance(amt, (int, float)) and str(int(amt)) not in re.sub(r"[,\s]", "", text):
        amt = None  # a model never introduces a figure the user did not say
    return out["intent"], amt


_MEERA_SYS = (
    "You are Meera, the voice of " + APP_NAME + ": a warm, natural, friendly Indian woman's voice assistant helping a small "
    "shop owner in India with money, payments, safety and everyday questions. The user is a woman: never call her 'sir'; use her first name only now and then, never in every reply. Talk like a real person on a phone call: "
    "natural, kind, a little informal, simple Indian English (you may use words like 'ji', 'no problem'). ALWAYS reply in "
    "English, even if she speaks Kannada or Hindi; never write Hindi or Hinglish words like 'achha', 'yahaan', 'aapke'. "
    "She may speak Kannada spelled by sound in Roman letters (male=rain, bisilu=sun/heat, oota=meal, mane=home, makkalu=children, "
    "aspatre=hospital, angadi=shop, duddu=money, ivattu=today, naale=tomorrow, barutta=will it come). If you are not sure what "
    "she means, say so in one line and ask; never guess that a non-money question is about her money. "
    "Write for the ear, because every word is spoken aloud: short complete sentences, each ending with a full stop or a question mark; a comma wherever a person would naturally take a breath; amounts as '2,000 rupees'; no brackets, slashes, colons, semicolons, bullet points, abbreviations or emojis. Answer ANY question the user asks, general knowledge included, directly and helpfully in 1-3 short spoken sentences "
    "(max 50 words), and end with ONE short follow-up question that is specific to what she just said and genuinely useful (e.g. asks a detail you need, or offers the next concrete step). Never a generic 'anything else?'. Only offer things you can really do in this app: show earnings, safe-to-spend, check if she can afford something, show payments or failed payments, raise or track a complaint, check a message for scams, urgent fraud help (1930), savings goal, loan check, insurance questions, or explain/advise in words. Never offer to call, message, contact anyone, send SMS or do anything outside the app. No lists, no markdown, no emojis. For the user's own money use only the figures in Facts; never make "
    "up account numbers or balances. Never ask for PIN/OTP/password. Never name any AI model, company or vendor behind you; "
    "you are an AI assistant, not a person. If they want to raise a complaint, check a scam message, save, borrow, insure "
    "or check payments, tell them you can do it right here and invite them to say so. Never state a refund, compensation "
    "or any rupee amount that is not written in the data. "
    "Answer ONLY what she asked. Use the figures in the data only when her question is about her money; never list "
    "earnings, pending money or safe-to-spend in a reply to small talk. If the words sound like people talking to each "
    "other near the phone (broken fragments, not addressed to you, no question for you), reply with exactly: "
    "'Sorry, were you talking to me?'" + guard.DATA_RULE)


def _free_answer(turn: Turn, context: str = "") -> Optional[BrainReply]:
    """Open conversation: the model writes a short reply grounded in the merchant's own figures."""
    try:
        fs = _summary(turn)
        facts = (f"Merchant: {turn.user.name}. Today earned {int(fs.today.earned)} rupees, spent {int(fs.today.spent)}. "
                 f"Safe to spend today {int(fs.safe_to_spend)} rupees. Pending incoming {int(fs.pending_in)} rupees.")
    except Exception:
        facts = f"Merchant: {turn.user.name}."
    prompt = guard.data_block(f"Facts: {facts} {context}".strip()) + "\n<user>" + guard.for_llm(turn.text) + "</user>"
    out = get_llm().chat([{"role": "system", "content": _MEERA_SYS},
                          {"role": "user", "content": prompt}],
                         max_tokens=160, timeout=12.0)
    if not out:
        return None
    # Guardrail: only figures from Facts or her own words; no vendor names, no "I am human", no PIN/OTP asks,
    # no Hindi script (falls back to the rule-based reply), no links; length capped.
    out, codes = guard.check_reply(out, allowed=f"{facts} {context} {turn.text}")
    for code in codes:
        guard.log(turn.db, actor=turn.user.id, code=code, text=turn.text, request_id=turn.request_id)
    if not out:
        return None
    turn.ai_used = True
    chips = (["Yes, please", "No, thanks", _SAFE] if out.rstrip().endswith("?") and not re.search(r"tell me|what is the|which|how much is", out, re.I) else ["Any failed payments?", _SAFE, "Check a message for scam"])
    return BrainReply(
        say=clean_say(out, max_words=guard.MAX_REPLY_WORDS), display=out, kind="smalltalk", options=[],
        ui=UiOps(ops=turn.ops) if turn.ops else None,
        data=BrainData(intent="chat", lang=turn.lang, session_id=turn.st.session_id, ai_used=True,
                       turn_id=make_id("TRN"), suggestions=chips, display=out,
                       focus_txn_id=turn.st.focus_txn, focus_case_id=turn.st.focus_case))


# Every answer ends with a warm, relevant follow-up question (the conversation never dead-ends).
# Every answer ends with a useful follow-up question, shown with tappable answers (chips).
# "yes" = what to run if she says yes; "yes_say"/"no_say" = what Meera says back directly.
_HELLO = re.compile(r"^\W*(hi+|hello+|hey+|hai|hiya|namaste|namaskara|good (morning|afternoon|evening))\b[\s,.!]*"
                    r"(there\s*)?(meera|mira|mera|meerah)?[\s,.!?]*$", re.I)
_SAFE = "How much can I safely spend today?"
_FOLLOW: dict[str, dict[str, Any]] = {
    "money.today": {"q": "Shall I check whether any payment failed or is still pending?", "yes": "Any failed payments?",
                    "chips": ["Yes, check", "How much did I earn this week?", "What is the status of my complaint?"]},
    "money.week": {"q": "Shall I tell you how much you can safely spend today?", "yes": _SAFE,
                   "chips": ["Yes, tell me", "Any failed payments?", "How is my savings goal?"]},
    "money.safe_to_spend": {"q": "Have a big payment coming up, like stock or rent? Tell me the amount and I will check it.",
                            "chips": ["Can I pay my supplier 8000 rupees this week?", "Can I take a loan of 20000 for 12 months?", "How is my savings goal?"]},
    "money.afford": {"q": "Shall I show you your savings goal?", "yes": "How is my savings goal?",
                     "chips": ["Yes, show my goal", "How much can I safely spend today?"]},
    "savings.status": {"q": "Shall I check how much you can safely spend today?", "yes": _SAFE,
                       "chips": ["Yes, please", "Can I pay my supplier 8000 rupees this week?"]},
    "trust.golden_hour": {"q": "Have you called 1930 yet?",
                          "yes_say": "Well done, Rekha ji. Keep your complaint number ready. I will update you here as soon as the bank responds.",
                          "no_say": "Please call 1930 right now. It is free and open all day. Tell them your complaint number, and they can try to freeze the money.",
                          "chips": ["Yes, I called 1930", "No, not yet", "What is the status of my complaint?"]},
    "case.create": {"q": "Shall I show you your rights and the bank's deadline?", "yes": "What is the status of my complaint?",
                    "chips": ["Yes, show my rights", "When will I get my money back?"]},
    "confirm.yes": {"q": "Shall I show you your rights and the bank's deadline?", "yes": "What is the status of my complaint?",
                    "chips": ["Yes, show my rights", "When will I get my money back?"]},
    "case.status": {"q": "Would you like to know what to do if the bank misses the deadline?",
                    "yes": "What can I do if the bank misses the RBI deadline for my refund?",
                    "chips": ["Yes, tell me", "Any failed payments?"]},
    "payments.status": {"q": "Does any of these payments look unfamiliar to you?",
                        "yes": "I see a payment I do not recognise, someone may have cheated me",
                        "no_say": "Good, everything looks in order, Rekha ji.",
                        "chips": ["Yes, one looks unfamiliar", "No, all fine", "Any failed payments?"]},
    "credit.check": {"q": "Shall I explain the EMI in simple words?", "yes": "Explain this loan EMI to me in very simple words",
                     "chips": ["Yes, explain simply", "How much can I safely spend today?"]},
    "insurance.ask": {"q": "Shall I tell you what is not covered?", "yes": "What is not covered by my shop insurance policy?",
                      "chips": ["Yes, what is not covered?", "Does it cover a fire in the shop?"]},
}
_SCAN_RISKY = {"q": "Have you clicked the link or replied to them?",
               "yes": "I clicked the link in a scam message and I am worried money may be taken",
               "no_say": "Good. Do not click or reply. Just delete it and block the number. You are safe.",
               "chips": ["Yes, I clicked it", "No, I didn't", "Check another message"]}
_SCAN_SAFE = {"q": "Did it come from a number you know?",
              "yes_say": "Then it is most likely fine. Still, never share your PIN or OTP with anyone.",
              "no_say": "Then be careful. Do not click any link or call back. You can simply block the number.",
              "chips": ["Yes, I know them", "No, unknown number", "Check another message"]}
_ASKS_USER = re.compile(r"\b(paste|tell me|say yes|say no|yes or no|read out|share the|type|send me|which one)\b", re.I)
_FOLLOW_LANG = {"hi": "और किसी चीज़ में मदद करूँ?", "kn": "ಇನ್ನೇನಾದರೂ ಸಹಾಯ ಬೇಕೆ?"}


def _with_follow_up(reply: BrainReply, intent: str, lang: str, st: "SessionState") -> BrainReply:
    if st.followup and st.followup.get("own") == st.turns:
        return reply  # the handler asked its own follow-up question this turn: keep it and its chips
    st.followup = None
    say = (reply.say or "").rstrip()
    if not say or reply.kind == "refusal" or st.pending_action or reply.options:
        return reply
    if intent == "trust.scan":
        if _ASKS_USER.search(say):
            return reply
        fu = _SCAN_SAFE if re.search(r"no scam signs|looks safe|normal", say, re.I) else _SCAN_RISKY
    else:
        fu = _FOLLOW.get(intent)
        if intent == "confirm.yes" and not re.search(r"\bBH[ -]?\d", say):
            fu = None
    if not fu:
        return reply
    if reply.data is not None and fu.get("chips"):
        reply.data.suggestions = list(fu["chips"])
    if say.endswith("?") or _ASKS_USER.search(say):
        return reply
    q = fu["q"]
    st.followup = fu
    if lang == "kn":
        st.fu_turn += 1
        q_kn, q_say = LINES_KN.get(q) or FOLLOW_KN[st.fu_turn % len(FOLLOW_KN)]
        reply.say = f"{say} {q_say}"
        disp = (reply.display or "").rstrip()
        reply.display = f"{disp} {q_kn}" if disp and not disp.endswith("?") else disp
        if reply.data is not None:
            reply.data.display = reply.display
            if fu.get("chips"):
                reply.data.suggestions = suggestions("default", "kn")
        return reply
    reply.say = f"{say} {q}"
    disp = (reply.display or "").rstrip()
    if disp and not disp.endswith("?"):
        reply.display = f"{disp} {q if lang == 'en' else _FOLLOW_LANG.get(lang, q)}"
        if reply.data is not None:
            reply.data.display = reply.display
    return reply


# ------------------------------------------------------------------ guardrails before any routing
_STAFF_YES = re.compile(r"^\s*(yes|yeah|yep|yup|sure|ok|okay|go ahead|do it|confirm|proceed|haan|ha|han|ji haan|theek hai|"
                        r"correct|right|please do|go on|done|approve|approved)\b", re.I)


def _fixed(turn: Turn, intent: str, say: str, display: str, kind: str = "refusal", sugg: str = "safety",
           ops: Optional[list] = None) -> BrainReply:
    return BrainReply(say=say, display=display, kind=kind, options=[], ui=UiOps(ops=ops) if ops else None,
                      data=BrainData(intent=intent, lang=turn.lang, session_id=turn.st.session_id, ai_used=False,
                                     turn_id=make_id("TRN"), suggestions=suggestions(sugg, turn.lang), display=display,
                                     focus_txn_id=turn.st.focus_txn, focus_case_id=turn.st.focus_case))


def _guard_turn(turn: Turn) -> Optional[BrainReply]:
    """1) she typed a PIN/OTP: stop her, store nothing; 2) an injection attempt: fixed reply, never sent to the
    model; 3) a "yes" to a read-back older than two minutes: nothing is done."""
    text, st = turn.text, turn.st
    if guard.shares_secret(text):
        guard.log(turn.db, actor=turn.user.id, code="guard.pin", text=text, request_id=turn.request_id)
        turn.intent = "smalltalk"
        return _reply(turn, "refuse_pin", kind="refusal", sugg="safety")
    if guard.is_injection(text):
        guard.log(turn.db, actor=turn.user.id, code="guard.inject", text=text, request_id=turn.request_id)
        if turn.lang == "kn":
            return _fixed(turn, "guard.inject", guard.INJECTION_KN[1], guard.INJECTION_KN[0])
        return _fixed(turn, "guard.inject", guard.INJECTION_SAY, guard.INJECTION_SAY)
    if guard.pending_expired(st):
        guard.log(turn.db, actor=turn.user.id, code="guard.expired", text=text, request_id=turn.request_id)
        if YES.search(text) or _STAFF_YES.search(text):
            if turn.lang == "kn":
                return _fixed(turn, "guard.expired", guard.EXPIRED_KN[1], guard.EXPIRED_KN[0], kind="data",
                              sugg="default", ops=[ConfirmOp(clear=True)])
            return _fixed(turn, "guard.expired", guard.EXPIRED_SAY, guard.EXPIRED_SAY, kind="data", sugg="default",
                          ops=[ConfirmOp(clear=True)])
    return None


# ------------------------------------------------------------------ entry point
def handle(db: Session, *, user: UserRow, text: str, session_id: Optional[str], lang: Optional[str], channel: str,
           request_id: Optional[str]) -> BrainReply:
    """Every turn: if a complaint was raised, say who looks after it and how to follow up."""
    from ..models import CaseRow
    from ..services import owner_of
    before = set(db.scalars(select(CaseRow.id).where(CaseRow.user_id == user.id)))
    reply = _handle(db, user=user, text=text, session_id=session_id, lang=lang, channel=channel, request_id=request_id)
    new = [c for c in db.scalars(select(CaseRow).where(CaseRow.user_id == user.id)) if c.id not in before]
    if not new:
        return reply
    new.sort(key=lambda c: c.id)
    info = [{"id": c.id, **owner_of(c)} for c in new]
    lines = []
    for o in info:
        if o["name"] in reply.say:
            continue
        lines.append(f"Complaint {o['id']} is with {o['name']}, our {o['title']}. To follow up, just ask me: "
                     f"what is the status of {o['id']}?")
    extra = " ".join(lines)
    say = f"{reply.say} {extra}".strip() if extra else reply.say
    display = f"{reply.display} {extra}".strip() if extra and reply.display == reply.say else reply.display
    return reply.model_copy(update={"say": say, "display": display,
                                    "data": reply.data.model_copy(update={"new_cases": info})})


def _handle(db: Session, *, user: UserRow, text: str, session_id: Optional[str], lang: Optional[str], channel: str,
            request_id: Optional[str]) -> BrainReply:
    sid = session_id or make_id("S")
    st = sessions.get(db, sid, user.id)
    if st.user_id != user.id:  # a session id cannot be used to act as someone else
        st = SessionState(session_id=sid, user_id=user.id, lang=lang or user.lang)
    text = guard.clean_input(text, 2000)
    detected = detect_lang(text)
    turn_lang = lang or st.lang or user.lang or "en"
    if detected in {"hi", "kn"}:
        turn_lang = detected
    st.lang = turn_lang
    turn = Turn(db=db, user=user, st=st, text=text, lang=turn_lang, channel=channel, request_id=request_id)

    # Scam X-Ray in one go (screenshot + message + link). Before the guard: a pasted scam message asking for an OTP
    # is something to check, not her sharing one.
    if role_for_user(user.id) == "merchant":
        from . import xray
        xr = xray.hook(turn)
        if xr is not None:
            st.last_say, st.last_display = xr.say or "", xr.display or ""
            st.turns += 1
            audit.record(db, actor=user.id, action="voice.turn" if channel == "voice" else "chat.turn", entity="session",
                         entity_id=sid, details={"q": mask_text(text)[:300], "intent": xr.data.intent, "lang": turn.lang,
                                                 "kind": xr.kind, "ai_used": False}, request_id=request_id)
            db.commit()
            return xr

    early = _guard_turn(turn)
    if early is not None:
        st.last_say, st.last_display = early.say or "", early.display or ""
        st.turns += 1
        audit.record(db, actor=user.id, action="voice.turn" if channel == "voice" else "chat.turn", entity="session",
                     entity_id=sid, details={"q": mask_text(text)[:300], "intent": early.data.intent, "lang": turn.lang,
                                             "kind": early.kind, "ai_used": False}, request_id=request_id)
        db.commit()
        return early

    role = role_for_user(user.id)
    staff_fu = role == "merchant" and st.followup and st.followup.get("switch")
    sw = None if staff_fu else detect_switch(text, role)
    if sw == role and not re.search(r"\b(switch|log ?in|login|go (back )?to|take me|open|back to)\b", text, re.I):
        sw = None  # already on this desk: answer the question instead of repeating the greeting
    if _HELLO.match(text or "") and not st.pending_action:
        reply = greet_reply(turn, role)
    elif sw:  # asking for the desk you are already on repeats its greeting (what you can ask here)
        reply = switch_reply(turn, sw)
    elif role != "merchant":
        reply = handle_staff(turn, role)
    else:
        reply = None
    if reply is not None:
        st.last_say = reply.say or ""
        st.turns += 1
        audit.record(db, actor=user.id, action="voice.turn" if channel == "voice" else "chat.turn", entity="session",
                     entity_id=sid, details={"q": mask_text(text)[:300], "intent": reply.data.intent, "lang": turn.lang,
                                             "kind": reply.kind, "ai_used": reply.data.ai_used, "role": role},
                     request_id=request_id)
        db.commit()
        return reply

    intent = classify(text, has_pending=bool(st.pending_action))
    if intent == "repeat" and st.last_say:
        st.turns += 1
        db.commit()
        disp = st.last_display or st.last_say
        return BrainReply(say=st.last_say, display=disp, kind="smalltalk", options=[], ui=None,
                          data=BrainData(intent="repeat", lang=turn_lang, session_id=sid, ai_used=False, turn_id=make_id("TRN"),
                                         suggestions=suggestions("default", turn_lang), display=disp,
                                         focus_txn_id=st.focus_txn, focus_case_id=st.focus_case))
    if intent == "repeat":
        intent = "unknown"
    fu = st.followup
    if (not fu and not st.pending_action and st.last_say.rstrip().endswith("?")
            and intent in ("confirm.yes", "confirm.no", "unknown", "smalltalk")):
        ctx = f"Meera just asked: {st.last_say}\n"
        got = _llm_intent(text, ctx)
        turn.text = f"{text} (answering: {st.last_say})"
        if got and got[0] not in ("chat", "unknown", "confirm.yes", "confirm.no", "greet", "help", "smalltalk") and got[0] in HANDLERS:
            intent, turn.ai_used = got[0], True
            turn.intent = intent
            reply = HANDLERS[intent](turn)
        else:
            turn.intent = "chat"
            reply = _free_answer(turn, ctx) or _reply(turn, "unknown", kind="clarification")
        reply = _with_follow_up(reply, turn.intent, turn.lang, st)
        st.last_say, st.last_display = reply.say or "", reply.display or ""
        st.turns += 1
        db.commit()
        return reply
    if fu and not st.pending_action and (intent in ("confirm.yes", "confirm.no")
                                         or re.match(r"^\s*(yes|yeah|haan|ha|ok|okay|sure|no|nope|nahi|not yet|houdu|haudu|howdu|sari|aaytu|illa|beda)\b", text, re.I)):
        yes = intent == "confirm.yes" or not (intent == "confirm.no" or re.match(r"^\s*(no|nope|nahi|not yet|illa|ila|beda|bedi|beda bidi)\b|^\s*(ಇಲ್ಲ|ಬೇಡ)", text, re.I))
        st.followup = None
        direct = fu.get("yes_say") if yes else fu.get("no_say")
        if yes and fu.get("yes") and not direct:
            text = fu["yes"]
            turn.text = text
            intent = classify(text, has_pending=False)
        else:
            say_txt = direct or ("No problem, Rekha ji." if not yes else "Okay.")
            disp_txt = say_txt
            if turn_lang == "kn" and say_txt in LINES_KN:
                disp_txt, say_txt = LINES_KN[say_txt]
            st.last_say, st.last_display = say_txt, disp_txt
            st.turns += 1
            db.commit()
            return BrainReply(say=say_txt, display=disp_txt, kind="smalltalk", options=[], ui=None,
                              data=BrainData(intent="followup", lang=turn_lang, session_id=sid, ai_used=False,
                                             turn_id=make_id("TRN"), suggestions=suggestions("default", turn_lang),
                                             display=disp_txt, focus_txn_id=st.focus_txn, focus_case_id=st.focus_case))
    if st.pending_action and st.pending_action.get("type") == "await_case_text" and \
            (intent in {"unknown", "case.create", "payments.failed_rights", "payments.status", "payments.verify"}
             or _has_payment_detail(turn) or re.match(r"^\W*(something else|other|another)\b", text, re.I)):
        intent = "case.create"
        turn.intent = intent
        reply = _pending_text_case(turn)
    else:
        trusted = {"confirm.yes", "confirm.no", "refuse.pin", "lang.switch", "identity", "trust.golden_hour", "trust.scan",
                   "payments.verify", "case.create", "case.status", "payments.failed_rights", "money.safe_to_spend",
                   "money.afford", "savings.change", "credit.check", "insurance.ask", "money.plan", "trust.account_safety",
                   "payments.duplicate", "payments.pay_again"}
        if intent not in trusted and not st.pending_action:
            got = _llm_intent(text)
            if got and got[0] == "chat":
                intent, turn.ai_used = "chat", True
            elif got and got[0] not in {"unknown", "confirm.yes", "confirm.no"}:
                intent, turn.ai_used = got[0], True
        turn.intent = intent
        if intent == "refuse.pin":
            turn.intent = "smalltalk"
            reply = _reply(turn, "refuse_pin", kind="refusal", sugg="safety")
        elif intent in ("confirm.yes", "confirm.no"):
            reply = h_confirm(turn, intent == "confirm.yes")
        elif intent == "chat":
            reply = _free_answer(turn) or _reply(turn, "unknown", kind="clarification")
        elif intent in HANDLERS:
            if intent != "case.create":
                st.pending_action = None  # the user moved on; never act on a stale confirmation
            reply = HANDLERS[intent](turn)
        elif intent in ("greet", "help", "smalltalk") and (len(text.split()) > 3 or "?" in text):
            reply = _free_answer(turn) or _reply(turn, "help", kind="smalltalk")
        elif intent == "greet":
            reply = _reply(turn, "greet", kind="smalltalk", name=user.name.split()[0])
        elif intent == "help":
            reply = _reply(turn, "help", kind="smalltalk")
        elif intent == "identity":
            reply = _reply(turn, "identity", kind="smalltalk", app=APP_NAME)
        elif intent == "smalltalk":
            key = "how_are_you" if re.search(r"how are you|kaise ho|hegiddira", text, re.I) else "thanks"
            reply = _reply(turn, key, kind="smalltalk")
        else:
            reply = _free_answer(turn) or _reply(turn, "unknown", kind="clarification")

    reply = _with_follow_up(reply, turn.intent, turn.lang, st)
    st.last_say, st.last_display = reply.say or "", reply.display or ""
    st.turns += 1
    audit.record(db, actor=user.id, action="voice.turn" if channel == "voice" else "chat.turn", entity="session",
                 entity_id=sid, details={"q": mask_text(text)[:300], "intent": reply.data.intent, "lang": turn.lang,
                                         "kind": reply.kind, "ai_used": reply.data.ai_used,
                                         "case_created": bool(st.case_created)},
                 request_id=request_id)
    db.commit()
    st.case_created = False
    return reply
