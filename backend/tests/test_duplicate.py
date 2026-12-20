"""Paid twice by mistake: detect it, stop it before it happens, and get the money back without calling anyone."""
from __future__ import annotations

import uuid

from app import guard

M = {"X-User-Id": "u_lakshmi"}


def _chat(c, text, sid):
    guard.limiter.reset()
    r = c.post("/api/chat", json={"message": text, "session_id": sid}, headers=M)
    assert r.status_code == 200, r.text
    return r.json()


def _sid():
    return "dup-" + uuid.uuid4().hex[:8]


def test_paid_twice_is_found_and_a_return_request_is_raised_only_after_yes(fresh):
    sid = _sid()
    r = _chat(fresh, "I paid Kaveri Gas Agency twice by mistake, how do I get my money back?", sid)
    assert r["data"]["intent"] == "payments.duplicate"
    assert "Kaveri Gas Agency" in r["say"] and "3,200" in r["say"] and "twice" in r["say"]
    assert "phone number" in r["say"]  # no need to call or visit them
    before = fresh.get("/api/cases", headers=M).json()
    r = _chat(fresh, "yes", sid)
    assert "Complaint" in r["say"] and "48 hours" in r["say"]
    after = fresh.get("/api/cases", headers=M).json()
    new = [c for c in (after if isinstance(after, list) else after.get("items", [])) if c["category"] == "duplicate"]
    assert len(new) == 1 and new[0]["txn_id"] == "TXN-24111"
    assert any("Return request sent to Kaveri Gas Agency" in e["title"] for e in new[0]["events"])
    assert before != after
    # asked again: the same pair is not offered twice
    r = _chat(fresh, "Did I pay anyone twice by mistake?", _sid())
    assert "Kaveri" not in r["say"]


def test_no_means_nothing_is_raised(fresh):
    sid = _sid()
    _chat(fresh, "My money got deducted twice for the gas payment", sid)
    r = _chat(fresh, "no", sid)
    cases = fresh.get("/api/cases", headers=M).json()
    items = cases if isinstance(cases, list) else cases.get("items", [])
    assert not [c for c in items if c["category"] == "duplicate"], r["say"]


def test_customer_paid_twice_is_returned_with_one_yes(fresh):
    sid = _sid()
    r = _chat(fresh, "A customer paid me twice, can you check?", sid)
    assert "Priya Hegde" in r["say"] and "180" in r["say"]
    bal0 = fresh.get("/api/staff/me", headers=M).json()
    r = _chat(fresh, "yes", sid)
    assert "sent 180 rupees back to Priya Hegde" in r["say"]
    txns = fresh.get("/api/transactions?limit=200", headers=M).json()
    items = txns if isinstance(txns, list) else txns.get("items", [])
    assert any(t["counterparty"] == "Priya Hegde" and t["direction"] == "out" and t["amount"] == 180 for t in items)
    assert bal0 is not None


def test_should_i_pay_again_checks_the_first_payment(fresh):
    r = _chat(fresh, "My payment to Kaveri Gas Agency didn't show any confirmation. Should I pay again?", _sid())
    assert r["data"]["intent"] == "payments.pay_again"
    assert r["say"].startswith("Do not pay again")
    assert "went through" in r["say"] and "twice" in r["say"]  # and it notices she already paid twice
    r = _chat(fresh, "The 2,000 payment to Sri Balaji didn't show a confirmation, should I pay again?", _sid())
    assert r["say"].startswith("Do not pay again") and "taken from your account" in r["say"]


def test_duplicate_category_reaches_the_staff_desks(fresh):
    sid = _sid()
    _chat(fresh, "I paid Kaveri Gas Agency twice", sid)
    _chat(fresh, "yes", sid)
    guard.limiter.reset()
    ov = fresh.get("/api/staff/overview?role=l1", headers={"X-User-Id": "s_rohit"}).json()
    assert any("Paid twice" in (c.get("title") or "") or c.get("category") == "duplicate" for c in ov["cases"]), ov["cases"][:3]
