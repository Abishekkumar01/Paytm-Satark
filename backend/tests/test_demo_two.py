"""The two merchant demo questions, word for word, through every follow-up."""
from __future__ import annotations

import base64

from app import guard, screens

M = {"X-User-Id": "u_lakshmi"}
PNG = "data:image/png;base64," + base64.b64encode(
    bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                  "1f15c4890000000d49444154789c6300010000050001a5f645400000000049454e44ae426082")).decode()
Q1 = ("A customer ordered food from my tiffin centre. I sent the order and he says he has paid, but the money has not "
      "come into my account. He sent me a screenshot. Can you verify it and tell me how to proceed?")
Q1_MSG = ("He sent this: Sir payment done, bank server slow, money will come in 2 hours. Please send the order now. "
          "Check status here https://bit.ly/upi-status-check")
Q2 = ("I paid Kaveri Gas Agency twice by mistake. The first payment showed as failed and no confirmation came, so I paid "
      "again. Now both payments have gone and I cannot contact him. How do I get my money back?")


def _chat(c, text, sid):
    guard.limiter.reset()
    r = c.post("/api/chat", json={"message": text, "session_id": sid}, headers=M)
    assert r.status_code == 200, r.text
    return r.json()


def _cards(r):
    return [o["card"] for o in ((r.get("ui") or {}).get("ops") or []) if o.get("op") == "card"]


def test_q1_customer_says_paid_and_sends_a_screenshot(fresh, monkeypatch):
    from app.brain import xray
    s = {x["key"]: x for x in fresh.get("/api/screens/samples", headers=M).json()}["unsure"]
    monkeypatch.setattr(screens, "read_image", lambda d: {"amount": s["amount"], "utr": s["utr"], "when": s["when"],
                                                          "payer": s["payer"], "status": s["status"], "oddities": []})
    monkeypatch.setattr(xray, "expand", lambda u: {"url": u, "final": "http://upi-status-check.top/pay", "hops": 1, "blocked": False})
    r = _chat(fresh, Q1, "q1")
    assert r["data"]["intent"] == "xray.ask_image", r["say"]
    assert "upload" in r["say"].lower() and "screenshot" in r["say"]
    fresh.post("/api/screens/stage", json={"image": PNG}, headers=M)
    r = _chat(fresh, "I've uploaded the screenshot.", "q1")
    assert r["data"]["intent"] == "xray.ask_text"
    r = _chat(fresh, Q1_MSG, "q1")
    card = _cards(r)[0]
    assert card["type"] == "xray" and {p["kind"] for p in card["parts"]} == {"screenshot", "message", "link"}
    print("\nQ1 result:", card["band"], card["score"], "|", r["say"])
    assert "percent" not in r["say"] and "fake" not in r["say"].lower() and "Shall I raise a ticket" in r["say"]
    assert not card["case_id"] and len(r["say"]) < 420, r["say"]
    r = _chat(fresh, "Yes", "q1")
    assert "Done. Ticket" in r["say"] and "1930" in r["say"] and "golden hour" in r["say"] and "2 working days" in r["say"]
    assert r["data"]["new_cases"][0]["title"] == "Fraud Prevention Officer"


def test_q2_paid_twice_then_cheated_question(fresh):
    r = _chat(fresh, Q2, "q2")
    assert r["data"]["intent"] == "payments.duplicate"
    assert "both went through" in r["say"] and "100 rupees" in r["say"] and "phone number" in r["say"]
    r = _chat(fresh, "yes", "q2")
    assert "Complaint" in r["say"] and "48 hours" in r["say"] and "1930" in r["say"]
    assert r["data"]["suggestions"][:2] == ["Yes, I was cheated", "No, it was a mistake"]
    r = _chat(fresh, "yes", "q2")
    print("\nQ2 cheated:", r["data"]["intent"], "|", r["say"])
    assert r["data"]["intent"] == "trust.golden_hour" and "1930" in r["say"]
    r = _chat(fresh, "yes", "q2")
    print("Q2 filed:", r["say"])
    assert "BH" in r["say"].replace(" ", "") or "complaint" in r["say"].lower()


def test_q2_honest_mistake(fresh):
    _chat(fresh, Q2, "q2b")
    _chat(fresh, "yes", "q2b")
    r = _chat(fresh, "no", "q2b")
    assert "return request is enough" in r["say"]


def test_customer_paid_not_reflected_is_a_check_not_a_desk_switch(fresh):
    t = ("Meera, Meera, Meera. Actually, a customer has done the payment, but it doesn't has a reflected in my account. "
         "Can you please check it?")
    r = _chat(fresh, t, "q3")
    assert r["data"]["intent"] == "xray.ask_image", r["say"]
    assert "Hello Rekha" not in r["say"] and "upload" in r["say"].lower() and "amount" in r["say"]
    # with a name and amount it is looked up in her account directly
    r = _chat(fresh, "Did 500 from Ramesh really come? He showed a screenshot", "q4")
    assert r["data"]["intent"] != "role.switch" and "Hello Rekha" not in r["say"]


def test_new_complaint_names_the_officer_and_how_to_follow_up(fresh):
    _chat(fresh, Q2, "own-1")
    r = _chat(fresh, "Okay. Go ahead. Do it.", "own-1")
    nc = r["data"]["new_cases"]
    assert nc and nc[0]["title"] == "Customer Care Officer" and nc[0]["name"] == "Rohit Sharma"
    assert f"what is the status of {nc[0]['id']}" in r["say"]
    r = _chat(fresh, "Yes, they have tricked it.", "own-1")
    r = _chat(fresh, "Yes, do it. Let's do it.", "own-1")
    nc = r["data"]["new_cases"]
    assert nc and nc[0]["title"] == "Fraud Prevention Officer" and "Arjun Mehta" in r["say"], r["say"]
