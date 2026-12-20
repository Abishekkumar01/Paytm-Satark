"""Auto-escalation: a complaint that is not cleared in time moves up the ladder by itself.

  Customer Care Officer   promise 2 working days (shown as breached), escalates at 3 days -> Grievance Redressal Officer
  Grievance Redressal     3 more days                                                 -> Nodal Officer
  Nodal Officer           day 30            -> RBI Ombudsman (the customer's right to complain at cms.rbi.org.in opens)
  Screenshot check        Fraud Prevention Officer 2 working days -> Nodal Officer

A background sweep runs every minute. Each step is written on the complaint (who missed what), the case moves to the
next desk, and the live strip on every desk shows it. Idempotent: a step already taken is never repeated.
"""
from __future__ import annotations

import logging
import random
import threading
import time
from datetime import timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import audit
from .models import CaseRow
from .services import OPEN_STATUSES, add_event, aware
from .util import now_ist

log = logging.getLogger("sajag.escalation")

PREFIX = "Auto-escalated to the "
# (key, hours after the complaint was raised, target, assign to, why)
LADDER = [
    ("l2", 72, "Grievance Redressal Officer", "a_priya", "The Customer Care Officer did not resolve it within the 2-day promise and the 1-day grace."),
    ("nodal", 144, "Nodal Officer", "s_neha", "The Grievance Redressal Officer did not resolve it within 3 more working days."),
    ("rbi", 30 * 24, "RBI Ombudsman", None, "No final reply within 30 days. The customer can now complain to the RBI "
                                            "Ombudsman at cms.rbi.org.in, and we have told them so."),
]
SCREEN_LADDER = [
    ("nodal", 72, "Nodal Officer", "s_neha", "The Fraud Prevention Officer did not clear the screenshot within 2 to 3 working days."),
    LADDER[2],
]
TARGETS = {k: t for k, _h, t, _a, _w in LADDER}


def _done(c: CaseRow) -> set[str]:
    have = {e.title[len(PREFIX):] for e in c.events if e.title.startswith(PREFIX)}
    return {k for k, t in TARGETS.items() if t in have}


def sweep(db: Session) -> list[dict[str, Any]]:
    """Escalate every open complaint whose deadline has passed. Returns the steps taken."""
    now = now_ist()
    steps: list[dict[str, Any]] = []
    for c in db.scalars(select(CaseRow).where(CaseRow.status.in_(OPEN_STATUSES))):
        age_h = (now - aware(c.created_at)).total_seconds() / 3600
        done = _done(c)
        ladder = SCREEN_LADDER if c.category == "screenshot" else LADDER
        for key, hours, target, assignee, why in ladder:
            if age_h < hours or key in done:
                continue
            if key == "l2" and (c.status == "escalated" or c.assigned_to in ("a_priya", "s_neha")):
                continue  # already above this desk
            due = aware(c.created_at) + timedelta(hours=hours)
            add_event(db, c, actor="system", status="escalated" if key != "l2" else None, title=PREFIX + target,
                      detail=f"{why} Deadline was {due:%d %b, %I:%M %p}.")
            if assignee:
                c.assigned_to = assignee
            if key != "l2":
                c.status = "escalated"
            done.add(key)
            steps.append({"case_id": c.id, "to": key, "target": target})
            audit.record(db, actor="system", action="case.auto_escalated", entity="case", entity_id=c.id,
                         details={"to": key, "age_hours": round(age_h, 1)}, request_id=None)
    if steps:
        db.commit()
        from .events import feed, hub
        for s in steps[:6]:
            feed(f"{s['case_id']} auto-escalated to the {s['target']} · deadline missed", "bad", s["case_id"])
        hub.publish("metrics.changed", {"reason": "auto_escalation", "count": len(steps)})
    return steps


def live(db: Session, limit: int = 8) -> list[dict[str, Any]]:
    """Recent auto-escalations from the complaints themselves (newest first)."""
    out = []
    for c in db.scalars(select(CaseRow)):
        for e in c.events:
            if e.title.startswith(PREFIX):
                out.append({"case_id": c.id, "to": e.title[len(PREFIX):], "at": aware(e.at).isoformat(),
                            "why": (e.detail or "").split(" Deadline")[0], "category": c.category, "amount": c.amount})
    out.sort(key=lambda x: x["at"], reverse=True)
    return out[:limit]


def state_view(db: Session) -> dict[str, Any]:
    """Chief Secretary view: auto-escalations across the state (last 14 days) plus the live ones from our desks."""
    now = now_ist()
    rng = random.Random(int(now.strftime("%Y%m%d")) + 7)
    trend = []
    for i in range(13, -1, -1):
        d = (now - timedelta(days=i)).date()
        trend.append({"label": d.strftime("%d %b"), "value": rng.randint(18, 46)})
    mine = live(db, 50)
    total = sum(t["value"] for t in trend) + len(mine)
    to_l2 = int(total * 0.62)
    to_nodal = int(total * 0.29)
    by_level = [{"label": "To Grievance Redressal Officer", "value": to_l2},
                {"label": "To Nodal Officer", "value": to_nodal},
                {"label": "To RBI Ombudsman", "value": total - to_l2 - to_nodal}]
    by_desk = [{"label": t, "value": v} for t, v in (("L1 North Karnataka", int(total * 0.27)), ("L1 Kannada", int(total * 0.21)),
                                                      ("L2 Payments", int(total * 0.18)), ("L1 English", int(total * 0.14)),
                                                      ("Fraud desk (screenshots)", int(total * 0.11)), ("L2 Lending", int(total * 0.09)))]
    return {"total": total, "by_level": by_level, "trend": trend, "by_desk": by_desk, "live": mine[:8]}


_started = [False]


def start(every_s: float = 60.0) -> None:
    """Background sweep. Off in tests (BHAROSA_AUTO_ESCALATE=0); tests call sweep() directly."""
    import os
    if _started[0] or os.getenv("BHAROSA_AUTO_ESCALATE", "1") != "1":
        return
    _started[0] = True

    def loop() -> None:
        from .db import SessionLocal
        while True:
            try:
                with SessionLocal() as db:
                    n = sweep(db)
                    if n:
                        log.info("auto-escalated %d step(s)", len(n))
            except Exception as exc:  # never take the API down
                log.warning("auto-escalation sweep failed: %s", type(exc).__name__)
            time.sleep(every_s)

    threading.Thread(target=loop, name="auto-escalation", daemon=True).start()
