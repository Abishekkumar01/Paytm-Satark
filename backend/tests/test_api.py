"""API-level tests: seed invariants, isolation, cases, agent console, WebSocket, errors, brain flows."""
from __future__ import annotations

import json
import re

from app import config
from tests.conftest import AGENT, FARIDA

REQ_RE = re.compile(r"^REQ-\d{8}-[A-Z2-7]{8}$")
ERR_RE = re.compile(r"^ERR-\d{8}-[A-Z2-7]{8}$")


# ---------------------------------------------------------------- seed invariants
def test_seed_invariants(fresh):
    s = fresh.get("/api/finance/summary").json()
    assert s["balance"] == 6200 and s["safe_to_spend"] == 4200
    kinds = {b["kind"] for b in s["safe_to_spend_breakdown"]}
    assert {"balance", "commitment", "excluded"} <= kinds
    assert sum(-b["amount"] for b in s["safe_to_spend_breakdown"] if b["kind"] == "commitment") == 2000
    assert s["pending_in"] == 1500 and s["pending_in_count"] == 1
    assert len(s["daily"]) == 30 and len(s["weekly"]) == 12
    assert len(s["hour_heatmap"]) == 7 and all(len(r) == 24 for r in s["hour_heatmap"])
    assert s["volatility"]["lean_week"] <= s["volatility"]["good_week"]

    t = fresh.get("/api/transactions/TXN-24081").json()
    assert t["status"] == "failed" and t["debited"] and t["amount"] == 2000
    assert t["rights"]["rule_id"] == "RBI-TAT-2019-UPI-B1"
    assert t["rights"]["state"] == "breached" and t["rights"]["compensation_accrued"] >= 100
    assert fresh.get("/api/transactions/TXN-24070").json()["rights"] is None
    assert fresh.get("/api/transactions/TXN-24095").json()["risk"]["level"] == "danger"
    assert fresh.get("/api/transactions/TXN-24090").json()["status"] == "pending"
    goals = fresh.get("/api/savings/goals").json()
    assert goals[0]["target"] == 12000 and goals[0]["saved"] == 3400 and goals[0]["emoji"] == "🍳"
    assert {c["id"] for c in fresh.get("/api/cases").json()} == {"BH-1038"}
    q = fresh.get("/api/agent/cases", headers=AGENT).json()
    assert len(q) == 8 and sum(1 for c in q if c["rights"] and c["rights"]["state"] == "breached") == 1
    assert all("customer" in c for c in q)
    assert len(fresh.get("/api/trust/samples").json()) == 4
    assert fresh.get("/api/me").json()["trusted_contact"]["name"] == "Meena"


def test_transactions_list_and_filters(client):
    r = client.get("/api/transactions?status=failed&limit=5").json()
    assert r["total"] >= 2 and all(t["status"] == "failed" for t in r["items"])
    r = client.get("/api/transactions?q=Balaji&limit=3").json()
    assert all("Balaji" in t["counterparty"] for t in r["items"])
    times = [t["created_at"] for t in client.get("/api/transactions?limit=20").json()["items"]]
    assert times == sorted(times, reverse=True)


# ---------------------------------------------------------------- isolation + errors
def test_user_isolation(fresh):
    r = fresh.post("/api/cases", json={"txn_id": "TXN-24081", "category": "failed_debit",
                                       "description": "Payment failed but money cut"})
    cid = r.json()["id"]
    assert cid == "BH-1042"
    r = fresh.get(f"/api/cases/{cid}", headers=FARIDA)
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
    assert fresh.get("/api/transactions/TXN-24081", headers=FARIDA).status_code == 404
    assert fresh.get("/api/cases/BH-1040").status_code == 404
    assert [c["id"] for c in fresh.get("/api/cases", headers=FARIDA).json()] == ["BH-1040"]
    assert fresh.get("/api/agent/cases").status_code == 403


def test_error_envelope_and_request_id(client):
    r = client.get("/api/transactions/TXN-NOPE")
    body = r.json()["error"]
    assert r.status_code == 404 and ERR_RE.match(body["id"]) and REQ_RE.match(body["request_id"])
    assert REQ_RE.match(r.headers["X-Request-Id"]) and r.headers["X-Request-Id"] == body["request_id"]
    assert REQ_RE.match(client.get("/api/health").headers["X-Request-Id"])
    r = client.post("/api/finance/afford", json={"amount": -5})
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"
    lines = (config.LOG_DIR / "errors.jsonl").read_text(encoding="utf-8").splitlines()
    assert any(json.loads(l)["id"] == body["id"] for l in lines)
    errs = client.get("/api/errors?limit=5").json()
    assert {"id", "ts", "code", "message", "path", "request_id", "status", "trace"} <= set(errs[0])
    r = client.post("/api/client-log", json={"level": "error", "message": "boom", "route": "/app"}).json()
    assert r["ok"] and ERR_RE.match(r["id"])


def test_health(client):
    h = client.get("/api/health").json()
    assert h["ok"] and h["db"] == "up" and h["llm"] == "off"


# ---------------------------------------------------------------- cases
def test_case_dedupe_and_escalation_rules(fresh):
    body = {"txn_id": "TXN-24081", "category": "failed_debit", "description": "money cut"}
    a = fresh.post("/api/cases", json=body)
    b = fresh.post("/api/cases", json=body)
    assert a.status_code == 201 and b.status_code == 200
    assert b.headers["X-Deduplicated"] == "true" and a.json()["id"] == b.json()["id"]
    assert a.json()["rights"]["state"] == "breached" and a.json()["priority"] == "p1"
    r = fresh.post(f"/api/cases/{a.json()['id']}/escalate", json={})
    assert r.status_code == 409 and "30 days" in r.json()["error"]["message"]
    r = fresh.post("/api/cases/BH-1041/escalate", json={"reason": "no reply"}, headers={"X-User-Id": "u_meera"})
    assert r.status_code == 200 and r.json()["status"] == "escalated"


def test_agent_transitions_resolution_and_ws(fresh):
    cid = fresh.post("/api/cases", json={"txn_id": "TXN-24081", "category": "failed_debit",
                                         "description": "money cut"}).json()["id"]
    with fresh.websocket_connect("/ws/events?user=u_lakshmi") as ws_l, \
            fresh.websocket_connect("/ws/events?user=u_farida") as ws_f, \
            fresh.websocket_connect("/ws/events?user=a_priya") as ws_a:
        for ws in (ws_l, ws_f, ws_a):
            assert ws.receive_json()["type"] == "hello"
        bad = fresh.patch(f"/api/agent/cases/{cid}", json={"status": "resolved"}, headers=AGENT)
        assert bad.status_code == 409 and bad.json()["error"]["code"] == "invalid_transition"
        for st in ("verified", "in_review"):
            assert fresh.patch(f"/api/agent/cases/{cid}", json={"status": st}, headers=AGENT).status_code == 200
        r = fresh.patch(f"/api/agent/cases/{cid}", json={"status": "resolved", "resolution": "Reversed"},
                        headers=AGENT)
        assert r.status_code == 200 and r.json()["status"] == "resolved" and r.json()["customer"]["id"] == "u_lakshmi"

        seen = []
        while not any(m["type"] == "case.updated" and m["payload"]["status"] == "resolved" for m in seen):
            seen.append(ws_l.receive_json())
        upd = next(m for m in seen if m["type"] == "case.updated" and m["payload"]["status"] == "resolved")
        assert upd["payload"]["id"] == cid and "events" in upd["payload"]
        assert any(m["type"] == "txn.updated" for m in seen)
        agent_msg = ws_a.receive_json()
        assert agent_msg["type"] in {"case.updated", "metrics.changed", "txn.updated"}
        ws_f.send_text("ping")
        assert ws_f.receive_json()["type"] == "pong"  # Farida got none of Rekha's events before the pong

    assert fresh.patch(f"/api/agent/cases/{cid}", json={"status": "in_review"}, headers=AGENT).status_code == 409
    assert fresh.get("/api/transactions/TXN-24081").json()["status"] == "reversed"
    comp = fresh.get("/api/transactions?q=RBI TAT compensation&limit=5").json()["items"]
    assert any(t["amount"] >= 100 and t["created_at"] > "2026" for t in comp)
    assert fresh.get("/api/finance/summary").json()["balance"] > 6200


def test_agent_metrics(fresh):
    m = fresh.get("/api/agent/metrics", headers=AGENT).json()
    assert m["open"] == 7 and m["breached"] == 1
    assert m["compensation_avoided_est"] >= 700 and 0 <= m["deflection_rate_pct"] <= 100
    assert len(m["daily_cases"]) == 14 and m["golden_hour_cases"] >= 1
    assert m["scams_flagged_7d"] >= 1


def test_golden_hour_api(fresh):
    g = fresh.post("/api/trust/golden-hour", json={"narrative": "Someone on WhatsApp took 3000 rupees 10 minutes "
                                                                 "ago, upi id kyc.help@ybl"}).json()
    assert g["window"] == "golden" and g["extracted"]["amount"] == 3000 and g["case_id"]
    assert "cybercrime" in g["recovery_hint"] or "2 hours" in g["recovery_hint"]
    assert "kyc.help@ybl" in g["report_text"] and len(g["steps"]) == 5
    c = fresh.get(f"/api/cases/{g['case_id']}").json()
    assert c["category"] == "fraud" and c["priority"] == "p1"
    g2 = fresh.patch(f"/api/trust/golden-hour/{g['id']}/steps/call_1930", json={"done": True}).json()
    assert next(s for s in g2["steps"] if s["id"] == "call_1930")["done"]
    assert fresh.patch(f"/api/trust/golden-hour/{g['id']}/steps/call_1930", json={"done": True},
                       headers=FARIDA).status_code == 404


def test_scan_and_audit(client):
    r = client.post("/api/trust/scan", json={"text": "Enter UPI PIN to receive refund of Rs 4999", "kind": "upi_request"})
    assert r.json()["verdict"] == "danger"
    audit = client.get("/api/audit?action=scan.run&limit=1").json()
    assert audit[0]["action"] == "scan.run" and audit[0]["id"].startswith("AUD-")
    lines = (config.LOG_DIR / "audit.jsonl").read_text(encoding="utf-8").splitlines()
    assert json.loads(lines[-1])["action"] == "scan.run"


def test_other_endpoints(client):
    assert client.post("/api/finance/afford", json={"amount": 3000}).json()["verdict"] == "yes"
    assert client.post("/api/finance/afford", json={"amount": 60000}).json()["verdict"] == "short"
    sim = client.post("/api/savings/simulate", json={"target": 12000, "saved": 3400, "mode": "percent", "value": 5}).json()
    assert sim["weeks_p10"] <= sim["weeks_p50"] <= sim["weeks_p90"]
    cc = client.post("/api/credit/check", json={"offer_id": "cr_nbfc_a", "amount": 50000, "tenure_months": 12}).json()
    assert abs(cc["emi"] - 4727.98) < 0.01
    ans = client.post("/api/insurance/ask", json={"product_id": "ins_shop", "question": "Is fire covered?",
                                                  "lang": "hi"}).json()
    assert ans["covered"] == "yes" and ans["citations"]
    assert client.patch("/api/me", json={"lang": "kn"}).json()["lang"] == "kn"
    client.patch("/api/me", json={"lang": "en"})


# ---------------------------------------------------------------- brain
def chat(c, msg, sid=None, lang=None, headers=None):
    body = {"message": msg}
    if sid:
        body["session_id"] = sid
    if lang:
        body["lang"] = lang
    r = c.post("/api/chat", json=body, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


def _ops(reply):
    return (reply["ui"] or {}).get("ops", [])


def test_brain_failed_rights_then_case_flow_and_dedupe(fresh):
    r = chat(fresh, "my 2000 payment failed")
    assert r["data"]["intent"] == "payments.failed_rights"
    cards = [o["card"]["type"] for o in _ops(r) if o["op"] == "card"]
    assert "rights" in cards
    assert {"op": "navigate", "route": "/app/payments/TXN-24081"} in _ops(r)
    assert "₹" not in r["say"] and len(r["say"].split()) <= 45 and "rupees" in r["say"]
    sid = r["data"]["session_id"]

    r = chat(fresh, "raise a complaint", sid)  # no details: Meera asks which payment, never picks one
    assert r["kind"] == "clarification" and r["data"]["intent"] == "case.create"
    assert r["data"]["suggestions"][0].startswith("₹2,000 to Sri Balaji")
    assert not any(o["op"] == "card" and o["card"]["type"] == "confirm" for o in _ops(r))

    r = chat(fresh, "the 2000 to Sri Balaji", sid)
    assert r["kind"] == "clarification" and r["options"] == ["yes", "no"]
    assert any(o["op"] == "card" and o["card"]["type"] == "confirm" for o in _ops(r))
    assert fresh.get("/api/cases").json()[0]["id"] == "BH-1038"  # nothing created before the yes

    r = chat(fresh, "yes", sid)
    case_ops = [o for o in _ops(r) if o["op"] == "card" and o["card"]["type"] == "case"]
    assert case_ops and case_ops[0]["card"]["case"]["id"] == "BH-1042"
    assert {"op": "navigate", "route": "/app/cases/BH-1042"} in _ops(r)

    r = chat(fresh, "raise a complaint for the 2000 payment", sid)
    assert "already" in r["display"] and "BH-1042" in r["display"]
    assert len([c for c in fresh.get("/api/cases").json() if c["txn_id"] == "TXN-24081"]) == 1


def test_brain_no_cancels(fresh):
    sid = chat(fresh, "raise a complaint")["data"]["session_id"]
    r = chat(fresh, "no", sid)
    assert r["data"]["intent"] == "confirm.no"
    assert len(fresh.get("/api/cases").json()) == 1


def test_brain_hindi(client):
    r = chat(client, "mera paisa kat gaya")
    assert r["data"]["intent"] == "payments.failed_rights" and r["data"]["lang"] == "hi"
    assert re.search(r"[\u0900-\u097F]", r["display"]) and "₹2,000" in r["display"]
    assert re.fullmatch(r"[\x00-\x7F]+", r["say"])  # say stays English for the ear


def test_brain_kannada_and_misc(client):
    r = chat(client, "ಇಂದು ಎಷ್ಟು ಗಳಿಸಿದೆ?")
    assert r["data"]["lang"] == "kn" and r["data"]["intent"] == "money.today"
    assert len(r["data"]["suggestions"]) == 3
    assert chat(client, "what is safe to spend")["data"]["intent"] == "money.safe_to_spend"
    r = chat(client, "my upi pin is 4321")
    assert r["kind"] == "refusal" and "4321" not in json.dumps(client.get("/api/audit?limit=3").json())
    r = chat(client, "who are you")
    assert "Meera" in r["say"] and not re.search(r"qwen|gpt|llama|openai|model", r["say"], re.I)
    r = chat(client, "check this message: Your KYC expires today, enter UPI PIN to receive refund bit.ly/x1")
    assert r["data"]["intent"] == "trust.scan"
    assert next(o for o in _ops(r) if o["op"] == "card")["card"]["result"]["verdict"] == "danger"
    assert chat(client, "open insurance")["ui"]["ops"][0] == {"op": "navigate", "route": "/app/insurance"}
    assert chat(client, "can I afford 3000 for a mixer")["data"]["intent"] == "money.afford"
    assert chat(client, "loan of 25000 for 12 months")["data"]["intent"] == "credit.check"
    assert chat(client, "is theft covered in shop insurance")["data"]["intent"] == "insurance.ask"
    assert chat(client, "blah blah qwerty")["data"]["intent"] == "unknown"


def test_voice_turn_contract(fresh):
    assert fresh.post("/api/voice/session", json={"bridge_session": "br-1", "lang": "hi"}).json()["ok"]
    r = fresh.post("/api/voice_turn", json={"question": "", "said": "what is safe to spend", "typed": "",
                                            "session": "br-1", "history": []})
    d = r.json()
    assert set(d) == {"say", "kind", "options", "ui", "data"}
    assert "ops" in d["ui"] and d["data"]["lang"] == "hi" and d["data"]["intent"] == "money.safe_to_spend"
    assert re.search(r"[\u0900-\u097F]", d["data"]["display"]) and "4,200 rupees" in d["say"]
    a = fresh.get("/api/audit?action=voice.turn&limit=1").json()[0]
    assert a["details"]["intent"] == "money.safe_to_spend"


def test_voice_turn_exact_bridge_body(fresh):
    """The FDX bridge sends `typed` as a boolean and history as [{q, a}] — must not 422."""
    body = {"question": "my 2000 payment failed", "said": "my 2000 payment failed", "typed": True,
            "session": "br-2", "history": [{"q": "hello", "a": "Namaste"}]}
    r = fresh.post("/api/voice_turn", json=body)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["data"]["intent"] == "payments.failed_rights" and d["kind"] == "clarification"
    assert any(o["op"] == "navigate" for o in d["ui"]["ops"])
    body["typed"] = False
    body["question"] = body["said"] = "what is safe to spend"
    assert fresh.post("/api/voice_turn", json=body).json()["data"]["intent"] == "money.safe_to_spend"


def test_golden_hour_by_chat_reads_back_before_filing(fresh):
    before = len(fresh.get("/api/cases").json())
    r = chat(fresh, "I was cheated, someone took 3000 rupees from my account 10 minutes ago")
    assert r["kind"] == "clarification" and r["options"] == ["yes", "no"] and "1930" in r["say"]
    assert len(fresh.get("/api/cases").json()) == before  # nothing filed before the yes
    r = chat(fresh, "yes", r["data"]["session_id"])
    assert len(fresh.get("/api/cases").json()) == before + 1


def test_bare_complaint_asks_which_payment(fresh):
    r = chat(fresh, "I want to file a complaint")
    assert r["kind"] == "clarification" and "Which payment" in r["display"]
    assert not any(o["op"] == "card" and o["card"]["type"] == "confirm" for o in _ops(r))
    r = chat(fresh, "Something else", r["data"]["session_id"])
    assert r["kind"] == "clarification"
