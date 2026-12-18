"""RBI turn-around-time (TAT) engine — the "Rights Clock".

Sources
-------
* RBI circular DPSS.CO.PD No.629/02.01.014/2019-20 dated 20 September 2019, "Harmonisation of
  Turn Around Time (TAT) and customer compensation for failed transactions using authorised
  Payment Systems". For UPI it says:
    - B.1  Account debited but the beneficiary account is not credited →
           auto-reversal (R) by T+1; ₹100/day for delay beyond T+1.
    - B.2  Account debited but transaction confirmation not received at merchant location →
           auto-reversal by T+5; ₹100/day for delay beyond T+5.
  "T" is the day of the transaction (calendar date). Compensation is to be paid suo moto
  (without the customer having to complain).
* Reserve Bank – Integrated Ombudsman Scheme, 2021: a customer may approach the RBI Ombudsman
  (https://cms.rbi.org.in) if the regulated entity has not replied within 30 days of the
  complaint, or has rejected it / the reply is unsatisfactory.

WHY deterministic: these are legal entitlements shown to a customer; a model must never write
a deadline or an amount. Every number here is computed from the transaction timestamp.

NOTE: this is a concept demo. The rules must be re-validated against the current RBI master
directions before any production use.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from typing import Optional

from ..config import IST
from ..schemas import Ombudsman, RightsClock
from ..util import iso

SOURCE = "RBI circular DPSS.CO.PD No.629/02.01.014/2019-20 (20 Sep 2019)"
OMBUDSMAN_URL = "https://cms.rbi.org.in"
OMBUDSMAN_WAIT_DAYS = 30
COMP_PER_DAY = 100.0
AUTO_CREDIT_NOTE = "Compensation must be credited without you asking."


@dataclass(frozen=True)
class TatRule:
    rule_id: str
    title: str
    tat_days: int
    compensation_per_day: float
    informational: bool = False  # compensation, if any, is owed to the other party


B1 = TatRule("RBI-TAT-2019-UPI-B1", "UPI: account debited, beneficiary not credited", 1, COMP_PER_DAY)
B2 = TatRule("RBI-TAT-2019-UPI-B2", "UPI merchant payment: debited, merchant confirmation not received", 5, COMP_PER_DAY)
B1_IN = TatRule("RBI-TAT-2019-UPI-B1-BENE", "UPI: incoming payment pending — beneficiary bank must credit or return by T+1",
                1, COMP_PER_DAY, informational=True)

RULES = {r.rule_id: r for r in (B1, B2, B1_IN)}


def end_of_day(dt: datetime, plus_days: int = 0) -> datetime:
    """End of the IST calendar day of `dt` + n days (23:59:59)."""
    d = dt.astimezone(IST).date() + timedelta(days=plus_days)
    return datetime.combine(d, time(23, 59, 59), tzinfo=IST)


def select_rule(*, direction: str, status: str, debited: bool, rail: str,
                had_failure: bool = False) -> Optional[TatRule]:
    """Pick the TAT rule for a transaction, or None when no clock applies.

    `had_failure` marks a txn that was failed+debited and has since been reversed, so the
    clock can be shown in its 'resolved' state.
    """
    if rail == "UPI-Collect":
        return None  # a collect request is not a payment; nothing has moved
    if direction == "out" and (debited and status in {"failed", "pending"} or (status == "reversed" and had_failure)):
        return B2 if rail == "UPI-QR" else B1
    if direction == "in" and status == "pending":
        return B1_IN
    return None


def compute(rule: TatRule, *, txn_at: datetime, now: datetime, resolved_at: Optional[datetime] = None,
            case_created_at: Optional[datetime] = None, case_status: Optional[str] = None) -> RightsClock:
    """Compute the live rights clock.

    compensation_accrued = (number of days, or part days, beyond the deadline) × ₹100,
    measured up to resolution (if resolved) or now. Informational clocks accrue 0 for her.
    """
    txn_at = txn_at.astimezone(IST)
    now = now.astimezone(IST)
    deadline = end_of_day(txn_at, rule.tat_days)
    ref = resolved_at.astimezone(IST) if resolved_at else now
    late_s = (ref - deadline).total_seconds()
    days_beyond = max(0, math.ceil(late_s / 86400)) if late_s > 0 else 0
    accrued = 0.0 if rule.informational else days_beyond * rule.compensation_per_day
    if resolved_at:
        state = "resolved"
    elif now > deadline:
        state = "breached"
    else:
        state = "within_tat"
    hours_left = round((deadline - now).total_seconds() / 3600, 1) if not resolved_at else 0.0

    return RightsClock(
        rule_id=rule.rule_id, rule_title=rule.title, source=SOURCE, tat_days=rule.tat_days,
        txn_at=iso(txn_at), deadline_at=iso(deadline), now=iso(now), state=state, hours_left=hours_left,
        compensation_per_day=rule.compensation_per_day, compensation_accrued=accrued,
        auto_credit_note=(AUTO_CREDIT_NOTE if not rule.informational else
                          "This clock is for information: if the sender's bank misses it, the sender is owed compensation."),
        ombudsman=ombudsman_status(case_created_at=case_created_at, case_status=case_status, now=now),
        days_beyond=days_beyond, informational=rule.informational,
    )


def ombudsman_status(*, case_created_at: Optional[datetime], case_status: Optional[str], now: datetime) -> Ombudsman:
    """Integrated Ombudsman Scheme 2021 eligibility from the complaint's age/outcome."""
    if case_created_at is None:
        return Ombudsman(eligible=False, eligible_from=None,
                         note="First raise a complaint with us. If it is not resolved in 30 days, or it is "
                              "rejected, you can complain to the RBI Ombudsman for free.")
    eligible_from = case_created_at.astimezone(IST) + timedelta(days=OMBUDSMAN_WAIT_DAYS)
    if case_status == "rejected":
        return Ombudsman(eligible=True, eligible_from=iso(case_created_at),
                         note="Your complaint was rejected, so you can go to the RBI Ombudsman now.")
    if case_status == "resolved":
        return Ombudsman(eligible=False, eligible_from=None,
                         note="Your complaint is resolved. If you are not satisfied with the outcome you may still approach the RBI Ombudsman.")
    if now >= eligible_from:
        return Ombudsman(eligible=True, eligible_from=iso(eligible_from),
                         note="Your complaint has been open for 30 days, so you can go to the RBI Ombudsman.")
    return Ombudsman(eligible=False, eligible_from=iso(eligible_from),
                     note="If your complaint is not resolved by this date, you can go to the RBI Ombudsman.")


def escalation_eligibility(*, case_status: str, case_created_at: datetime, now: datetime) -> tuple[bool, str]:
    """Whether /cases/{id}/escalate is allowed, with a plain-language reason."""
    if case_status == "escalated":
        return False, "This complaint is already escalated to the RBI Ombudsman route."
    if case_status == "resolved":
        return False, "This complaint is resolved, so it cannot be escalated."
    if case_status == "rejected":
        return True, "The complaint was rejected, so you can escalate to the RBI Ombudsman."
    eligible_from = case_created_at.astimezone(IST) + timedelta(days=OMBUDSMAN_WAIT_DAYS)
    if now >= eligible_from:
        return True, "The complaint has been open for over 30 days, so you can escalate."
    return False, (f"You can escalate from {eligible_from:%d %b %Y} (30 days after the complaint), "
                   "or earlier if it is rejected.")
