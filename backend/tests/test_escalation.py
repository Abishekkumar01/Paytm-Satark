"""Auto-escalation: a complaint not cleared in time moves up the ladder by itself, once per step."""
from __future__ import annotations

from datetime import timedelta

from app import escalation, guard
from app.db import SessionLocal
from app.models import CaseRow
from app.util import now_ist

OPS = {"X-User-Id": "s_vikram"}


def test_overdue_complaints_move_up_once(fresh):
    with SessionLocal() as db:
        c = db.query(CaseRow).filter(CaseRow.status.in_(["submitted"])).first()
        cid = c.id
        c.created_at = now_ist() - timedelta(days=6)
        c.assigned_to, c.status = None, "submitted"
        db.commit()
        steps = escalation.sweep(db)
        mine = [s["to"] for s in steps if s["case_id"] == cid]
        assert mine == ["l2", "nodal"]
        db.refresh(c)
        assert c.status == "escalated" and c.assigned_to == "s_neha"
        assert any(e.title == "Auto-escalated to the Nodal Officer" for e in c.events)
        again = [s for s in escalation.sweep(db) if s["case_id"] == cid]
        assert again == []  # idempotent


def test_screenshot_not_cleared_in_two_days_goes_to_nodal(fresh):
    import uuid
    from app.models import UserRow
    from app.services import create_case
    with SessionLocal() as db:
        u = db.get(UserRow, "u_lakshmi")
        c, _ = create_case(db, u, txn_id=None, category="screenshot", description="Screenshot " + uuid.uuid4().hex[:6],
                           channel="app", request_id=None)
        c.status = "in_review"
        c.created_at = now_ist() - timedelta(hours=75)
        db.commit()
        steps = [s for s in escalation.sweep(db) if s["case_id"] == c.id]
        assert [s["to"] for s in steps] == ["nodal"]


def test_chief_secretary_can_ask_how_many_were_auto_escalated(fresh):
    with SessionLocal() as db:
        escalation.sweep(db)
    guard.limiter.reset()
    r = fresh.post("/api/chat", json={"message": "How many cases have been auto-escalated?", "session_id": "esc-1"},
                   headers=OPS).json()
    assert r["data"]["intent"] == "auto_esc"
    assert "auto-escalated" in r["say"] and "RBI Ombudsman" in r["say"]
    viz = [o for o in r["ui"]["ops"] if o["op"] == "viz"][0]
    assert {c["type"] for c in viz["cards"]} >= {"tiles", "bars", "line"}
    ov = fresh.get("/api/staff/overview?role=ops", headers=OPS).json()
    assert ov["auto_esc"]["total"] > 0 and len(ov["auto_esc"]["by_level"]) == 3
