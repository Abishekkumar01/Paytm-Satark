"""Golden Hour orchestration: extract → timer → p1 fraud case → stored session → events.

Shared by POST /api/trust/golden-hour and Meera's trust.golden_hour intent.
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy.orm import Session

from . import audit
from .events import hub
from .models import GoldenHourRow, UserRow, aware
from .rules import golden_hour as gh
from .schemas import GoldenHour
from .services import AppError, create_case, get_txn
from .util import iso, make_id, now_ist, parse_dt


def _materialise(row: GoldenHourRow) -> GoldenHour:
    """Recompute the live parts (elapsed, window, hint) on every read."""
    d = row.data
    now = now_ist()
    fraud_at = parse_dt(d["fraud_at"])
    elapsed = max(0, int((now - fraud_at).total_seconds() // 60))
    window = gh.window_for(elapsed)
    steps = gh.build_steps(row.case_id, d.get("done", {}))
    return GoldenHour(id=row.id, started_at=iso(aware(row.created_at)), fraud_at=iso(fraud_at),
                      elapsed_minutes=elapsed, window=window, recovery_hint=gh.recovery_hint(window),
                      extracted=d["extracted"], steps=steps, report_text=d["report_text"], case_id=row.case_id,
                      ai_used=d.get("ai_used", False), golden_minutes_left=max(0, gh.GOLDEN_MIN - elapsed))


def start(db: Session, user: UserRow, *, narrative: str, txn_id: Optional[str], fraud_at: Optional[str],
          channel: str, request_id: Optional[str]) -> GoldenHour:
    from .util import mask_secrets

    narrative = mask_secrets(narrative)  # the scammer's number/UPI id stay (needed for the report); her PIN/OTP never
    now = now_ist()
    ex, ai_used = gh.extract(narrative, now)
    txn = get_txn(db, user.id, txn_id) if txn_id else None
    if txn:
        ex.txn_id = txn.id
        ex.amount = ex.amount or txn.amount
        ex.scammer_handle = ex.scammer_handle or txn.counterparty_vpa_masked
    when = parse_dt(fraud_at) if fraud_at else (parse_dt(ex.when) if ex.when else
                                                 (aware(txn.created_at) if txn else now))
    if when is None:
        raise AppError(422, "validation_error", "fraud_at is not a valid date-time.")
    when = min(when, now)
    gid = make_id("GH", now)
    case, _ = create_case(db, user, txn_id=txn.id if txn else None, category="fraud", description=narrative,
                          channel=channel, request_id=request_id, golden_hour_id=gid, amount=ex.amount)
    report = gh.report_text(ex=ex, fraud_at=when, narrative=narrative, victim=user.name, business=user.business,
                            city=user.city, case_id=case.id)
    row = GoldenHourRow(id=gid, user_id=user.id, case_id=case.id, created_at=now,
                        data={"fraud_at": iso(when), "extracted": ex.model_dump(mode="json"), "report_text": report,
                              "ai_used": ai_used, "done": {"raise_dispute": True}, "narrative": narrative})
    db.add(row)
    case.golden_hour_id = gid
    audit.record(db, actor=user.id, action="goldenhour.started", entity="golden_hour", entity_id=gid,
                 details={"case_id": case.id, "amount": ex.amount, "window": gh.window_for(
                     int((now - when).total_seconds() // 60)), "ai_used": ai_used}, request_id=request_id)
    db.commit()
    hub.publish("metrics.changed", {"reason": "goldenhour.started", "case_id": case.id})
    from .events import feed
    feed(f"Golden Hour fraud report {case.id} · {user.name} · 1930 prompted", "bad", case.id, user.name)
    return _materialise(row)


def get(db: Session, user: UserRow, gid: str) -> GoldenHourRow:
    row = db.get(GoldenHourRow, gid)
    if not row or (row.user_id != user.id and user.role != "agent"):
        raise AppError(404, "not_found", f"Golden Hour session {gid} was not found.")
    return row


def set_step(db: Session, user: UserRow, gid: str, step_id: str, done: bool) -> GoldenHour:
    if step_id not in {"call_1930", "block", "report_portal", "raise_dispute", "preserve_evidence"}:
        raise AppError(404, "not_found", f"Unknown step {step_id}.")
    row = get(db, user, gid)
    data = dict(row.data)
    marks = dict(data.get("done", {}))
    marks[step_id] = done
    data["done"] = marks
    row.data = data
    db.commit()
    return _materialise(row)


def materialise(row: GoldenHourRow) -> GoldenHour:
    return _materialise(row)
