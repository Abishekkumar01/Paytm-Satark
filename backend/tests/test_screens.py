"""Payment screenshot check: genuine / not sure (ticket + scrutiny desk) / likely fake, and the officer's review."""
from __future__ import annotations

import base64

from app import screens

M = {"X-User-Id": "u_lakshmi"}
RISK = {"X-User-Id": "s_arjun"}
PNG = "data:image/png;base64," + base64.b64encode(
    bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                  "1f15c4890000000d49444154789c6300010000050001a5f645400000000049454e44ae426082")).decode()


def _samples(c):
    return {s["key"]: s for s in c.get("/api/screens/samples", headers=M).json()}


def test_a_payment_in_her_account_is_genuine(fresh):
    s = _samples(fresh)["real"]
    r = fresh.post("/api/screens/check", json={"utr": s["utr"], "amount": s["amount"]}, headers=M).json()
    assert r["band"] == "genuine" and r["score"] >= 80 and r["txn_id"]
    assert "hand over" in r["say"] and r["case_id"] is None


def test_edited_amount_on_a_real_reference_is_fake(fresh):
    s = _samples(fresh)["real"]
    r = fresh.post("/api/screens/check", json={"utr": s["utr"], "amount": s["amount"] + 900}, headers=M).json()
    assert r["band"] == "fake" and any("edited" in b for b in r["bad"])


def test_not_sure_raises_a_ticket_for_the_scrutiny_desk_and_the_officer_answers(fresh):
    s = _samples(fresh)["unsure"]
    r = fresh.post("/api/screens/check", json={"utr": s["utr"], "amount": s["amount"]}, headers=M).json()
    # typed only: no time read, so it lands in the middle
    assert r["band"] == "review", r
    assert r["case_id"] and "2 working days" in r["say"] and "do not hand over" in r["say"]
    case = fresh.get(f"/api/cases/{r['case_id']}", headers=M).json()
    assert case["category"] == "screenshot" and case["status"] == "in_review"
    assert any("scrutiny desk" in e["title"] for e in case["events"])
    q = fresh.get("/api/screens/queue", headers=RISK).json()
    assert q[0]["id"] == r["id"] and q[0]["status"] == "in_review"
    ov = fresh.get("/api/staff/overview?role=risk", headers=RISK).json()
    assert any(x["id"] == r["id"] for x in ov["screens"])
    v = fresh.post(f"/api/screens/{r['id']}/review", json={"verdict": "fake"}, headers=RISK).json()
    assert v["verdict"] == "fake" and v["status"] == "reviewed"
    case = fresh.get(f"/api/cases/{r['case_id']}", headers=M).json()
    assert case["status"] == "resolved"
    assert any("freeze" in e["title"] for e in case["events"])


def test_scoring_rules_future_time_short_utr_and_edits(fresh):
    from app.db import SessionLocal
    from app.models import UserRow
    with SessionLocal() as db:
        u = db.get(UserRow, "u_lakshmi")
        fake = screens.score(db, u, {"amount": 4500, "utr": "4182366612", "when": "31 Dec 2099, 10:00 AM",
                                     "status": "Payment successful", "oddities": ["amount in a different font"]})
        assert fake["band"] == "fake" and fake["score"] < 40
        assert any("future" in b for b in fake["bad"]) and any("12" in b for b in fake["bad"])
        notpay = screens.score(db, u, {"is_payment_screenshot": False})
        assert notpay["band"] == "fake"


def test_image_upload_without_the_reader_asks_for_the_utr(fresh):
    r = fresh.post("/api/screens/check", json={"image": PNG}, headers=M).json()
    assert r.get("need_typed") is True and "UTR" in r["say"]
    bad = fresh.post("/api/screens/check", json={"image": "data:text/html;base64,PGI+"}, headers=M)
    assert bad.status_code == 422


def _chat(c, text, sid):
    from app import guard
    guard.limiter.reset()
    r = c.post("/api/chat", json={"message": text, "session_id": sid}, headers=M)
    assert r.status_code == 200, r.text
    return r.json()


def _cards(r):
    return [o["card"] for o in ((r.get("ui") or {}).get("ops") or []) if o.get("op") == "card"]


def test_xray_in_one_go_asks_for_screenshot_then_link_then_answers(fresh, monkeypatch):
    from app.brain import xray
    monkeypatch.setattr(xray, "expand", lambda u: {"url": u, "final": "http://paytm-kyc-verify.top/login", "hops": 2, "blocked": False})
    s = _samples(fresh)["unsure"]
    # no image reader offline: pretend the reader read the "unsure" receipt
    monkeypatch.setattr(screens, "read_image", lambda d: {"amount": s["amount"], "utr": s["utr"], "when": s["when"],
                                                          "payer": s["payer"], "status": s["status"], "oddities": []})
    sid = "xr-1"
    r = _chat(fresh, "A payment looks suspicious, it could be a fraud. Can you check it? I'm uploading the screenshot", sid)
    assert r["data"]["intent"] == "xray.ask_image" and "upload" in r["say"].lower()
    assert fresh.post("/api/screens/stage", json={"image": PNG}, headers=M).json()["ok"]
    r = _chat(fresh, "I've uploaded the screenshot.", sid)
    assert r["data"]["intent"] == "xray.ask_text" and "link or a message" in r["say"]
    r = _chat(fresh, "He sent: You received extra Rs 4000 by mistake, refund now or account blocked. Share OTP "
                     "and pay at https://bit.ly/rf-pay", sid)
    assert r["data"]["intent"] == "xray.result"
    card = _cards(r)[0]
    assert card["type"] == "xray" and {p["kind"] for p in card["parts"]} == {"screenshot", "message", "link"}
    assert "paytm-kyc-verify.top" in r["say"] and "percent" in r["say"]
    assert card["band"] == "fake"  # unsure screenshot + a scam message
    assert "Fraud Prevention Officer" in r["say"] and "1930" in r["say"] and card["case_id"]


def test_xray_no_link_runs_on_the_screenshot_alone(fresh, monkeypatch):
    s = _samples(fresh)["real"]
    monkeypatch.setattr(screens, "read_image", lambda d: {"amount": s["amount"], "utr": s["utr"], "when": s["when"],
                                                          "payer": s["payer"], "status": s["status"], "oddities": []})
    sid = "xr-2"
    fresh.post("/api/screens/stage", json={"image": PNG}, headers=M)
    r = _chat(fresh, "I have uploaded the screenshot", sid)
    assert r["data"]["intent"] == "xray.ask_text"
    r = _chat(fresh, "no", sid)
    card = _cards(r)[0]
    assert card["band"] == "genuine" and "hand over the goods" in r["say"]


def test_age_is_not_a_fraud_signal_only_advice(fresh):
    """A real-looking receipt from 1 hour ago and from 3 days ago score the same; only the advice changes (T+1)."""
    from datetime import timedelta
    from app.db import SessionLocal
    from app.models import UserRow
    from app.util import now_ist
    n = now_ist()
    base = {"amount": 640, "utr": "512345678901", "payee": "Rekha Tiffin Centre", "status": "Payment successful", "oddities": []}
    with SessionLocal() as db:
        u = db.get(UserRow, "u_lakshmi")
        fresh_r = screens.score(db, u, {**base, "when": (n - timedelta(hours=1)).strftime("%d %b %Y, %I:%M %p")})
        old_r = screens.score(db, u, {**base, "when": (n - timedelta(days=3)).strftime("%d %b %Y, %I:%M %p")})
        assert fresh_r["score"] == old_r["score"] and fresh_r["band"] == old_r["band"] == "review"
        assert "T+1" in fresh_r["notes"][0] and "back with the customer" in old_r["notes"][0]
        assert not any("hours old" in b for b in old_r["bad"])
        other = screens.score(db, u, {**base, "payee": "Mahalakshmi Sweets", "when": (n - timedelta(hours=1)).strftime("%d %b %Y, %I:%M %p")})
        assert other["band"] == "fake" and any("not to your shop" in b for b in other["bad"])
        # never "genuine" without the money in her account, however clean the screenshot
        assert fresh_r["score"] < 80


def test_low_score_goes_to_scrutiny_on_its_own_and_raise_requests_are_understood(fresh):
    s = _samples(fresh)["real"]
    r = fresh.post("/api/screens/check", json={"utr": s["utr"], "amount": s["amount"] + 900}, headers=M).json()
    assert r["band"] == "fake" and r["case_id"]            # every unproven screenshot is sent for a human check
    for w in ("I have seen the screenshot", "scrutiny desk", "Nodal Officer", "2 working days", "1930", "golden hour",
              "100 rupees"):
        assert w in r["say"], w
    q = fresh.get("/api/screens/queue", headers=RISK).json()
    assert any(x["id"] == r["id"] and x["status"] == "in_review" for x in q)
    again = fresh.post(f"/api/screens/{r['id']}/appeal", headers=M).json()
    assert again["already"] and again["case_id"] == r["case_id"]
    c = _chat(fresh, "Can you please raise a complaint for this?", "ap-0")
    assert c["data"]["intent"] == "xray.appeal" and r["case_id"] in c["say"] and "already raised" in c["say"]
    # an older check without a complaint: read-back, then "raise a complaint for this" counts as yes
    from app import screens as S
    from app.db import SessionLocal
    db = SessionLocal(); row = db.get(S.ScreenCheckRow, r["id"]); row.case_id = None; row.status = "answered"; db.commit(); db.close()
    c1 = _chat(fresh, "Raise a ticket for this screenshot, I want a person to check it", "ap-1")
    assert c1["data"]["intent"] == "xray.appeal" and r["id"] in c1["say"] and "Say yes" in c1["say"]
    c2 = _chat(fresh, "Can you please raise a complaint for this?", "ap-1")
    assert "Done. I raised complaint" in c2["say"] and "scrutiny desk" in c2["say"]
    assert fresh.post(f"/api/screens/{r['id']}/appeal", headers={"X-User-Id": "u_farida"}).status_code == 404
