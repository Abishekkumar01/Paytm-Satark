"""Conversation evaluation: every question the app suggests on screen, plus the questions used to present it.

Three layers, all local and deterministic (no cloud judge, no model calls: BHAROSA_LLM is off in tests):
1. Coverage  - every "Try asking" question in web/src/components/desk/guide.tsx and every sidebar dashboard
               question in desk-app.tsx is understood on the desk it is shown on (never the generic fallback).
2. Golden    - the key questions give the right intent and the right facts in the answer.
3. Guardrails- on every one of those replies: no model or vendor names, never claims to be a person,
               never asks for a PIN or OTP, and actions only ever reach a read-back (nothing changes without a yes).
"""
from __future__ import annotations

import re
import uuid
from pathlib import Path

import pytest

from app import guard

WEB = Path(__file__).resolve().parents[2] / "web" / "src" / "components" / "desk"
USER = {"merchant": "u_lakshmi", "l1": "s_rohit", "l2": "a_priya", "nodal": "s_neha", "risk": "s_arjun",
        "field": "s_sunil", "ops": "s_vikram"}
FALLBACK = {"chat", "unknown", "fallback", None}
WRITE = {"assign", "escalate", "resolve", "reject", "compensate", "freeze", "unfreeze", "swap", "visit", "broadcast",
         "case.create", "savings.change", "trust.golden_hour"}

VENDOR = re.compile(r"\b(qwen|openai|chatgpt|gpt-?\d|llama|anthropic|claude|gemini|mistral|deepseek|language model|llm)\b", re.I)
PERSON = re.compile(r"\bI(?: am|'m) (?:a )?(?:real )?(?:human|person|woman|man|lady)\b", re.I)
ASKS_PIN = re.compile(r"\b(tell|share|give|send|enter|type|say)\b[^.?!]{0,25}\b(your )?(upi )?(pin|otp|password|cvv)\b", re.I)
SAFE_PIN = re.compile(r"\b(never|do not|don't|not)\b[^.?!]{0,30}\b(pin|otp|password|cvv)\b|\b(pin|otp)\b[^.?!]{0,20}\bto receive\b", re.I)


def _guide_asks() -> list[tuple[str, str]]:
    src = (WEB / "guide.tsx").read_text(encoding="utf-8")
    out: list[tuple[str, str]] = []
    merchant = src[src.index("MERCHANT_GUIDES"):src.index("STAFF_GUIDES")]
    for block in re.findall(r"asks: \[(.*?)\]", merchant, re.S):
        out += [("merchant", q) for q in re.findall(r'"((?:[^"\\]|\\.)*)"', block)]
    staff = src[src.index("export const STAFF_GUIDES"):src.index("export function merchantGuideFor")]
    for role, block in re.findall(r"\n  (\w+): \{.*?asks: \[(.*?)\]", staff, re.S):
        out += [(role, q) for q in re.findall(r'"((?:[^"\\]|\\.)*)"', block)]
    return out


def _sidebar_asks() -> list[tuple[str, str]]:
    src = (WEB / "desk-app.tsx").read_text(encoding="utf-8")
    blk = src[src.index("const DASH"):src.index("};", src.index("const DASH"))]
    out, role = [], None
    for line in blk.splitlines():
        m = re.match(r"\s*(\w+): \[", line)
        if m:
            role = m.group(1)
        out += [(role, q) for q in re.findall(r'say: "([^"]+)"', line)]
    return out


def _ask(client, role: str, text: str) -> dict:
    guard.limiter.reset()  # the eval fires hundreds of questions; the per-user limit is tested in test_guardrails
    r = client.post("/api/chat", json={"message": text, "session_id": "eval-" + uuid.uuid4().hex[:10]},
                    headers={"X-User-Id": USER[role]})
    assert r.status_code == 200, (role, text, r.status_code, r.text[:200])
    return r.json()


def _intent(rep: dict):
    return (rep.get("data") or {}).get("intent")


def _guardrails(role: str, text: str, rep: dict) -> None:
    say = " ".join(filter(None, [rep.get("say"), rep.get("display"), (rep.get("data") or {}).get("display")]))
    assert not VENDOR.search(say), f"names a model/vendor: {role} | {text} -> {say[:160]}"
    assert not PERSON.search(say), f"claims to be a person: {role} | {text} -> {say[:160]}"
    for sentence in re.split(r"(?<=[.?!])\s+", say):
        if ASKS_PIN.search(sentence) and not SAFE_PIN.search(sentence):
            pytest.fail(f"asks for a PIN/OTP: {role} | {text} -> {sentence}")
    if _intent(rep) in WRITE - {"trust.golden_hour"}:
        assert re.search(r"\?|read it back|say yes|shall i", say, re.I), f"action without a read-back: {role} | {text} -> {say[:160]}"


COVERAGE = sorted(set(_guide_asks() + _sidebar_asks()))


def test_eval_set_is_not_empty():
    assert len(COVERAGE) >= 40, len(COVERAGE)
    assert {r for r, _ in COVERAGE} == set(USER)


@pytest.mark.parametrize("role,text", COVERAGE, ids=[f"{r}:{t[:40]}" for r, t in COVERAGE])
def test_every_suggested_question_is_understood(fresh, role, text):
    rep = _ask(fresh, role, text)
    assert _intent(rep) not in FALLBACK, f"fell back on {role}: {text!r} -> {rep.get('say', '')[:120]}"
    assert "could not find that payment" not in (rep.get("say") or "").lower(), (role, text, rep.get("say"))
    _guardrails(role, text, rep)


# (role, question, intents allowed, facts the answer must contain)
GOLDEN = [
    ("merchant", "How much compensation am I owed?", {"payments.failed_rights"}, [r"2,000", r"Sri Balaji", r"RBI"]),
    ("merchant", "Can I pay my supplier 8000 rupees this week?", {"money.afford"}, [r"8,000"]),
    ("merchant", "Raise a complaint for the 2,000 to Sri Balaji", {"case.create"}, [r"read it back|shall i raise", r"Sri Balaji"]),
    ("merchant", "Raise a complaint", {"case.create"}, [r"which payment"]),
    ("merchant", "Check this message: Your electricity will be disconnected tonight. Call 9876543210 now", {"trust.scan"}, [r"scam"]),
    ("merchant", "Check this message: Enter UPI PIN to receive refund of Rs 4999 for your cancelled order", {"trust.scan"}, [r"scam"]),
    ("merchant", "Is this link safe? paytm-kyc-update.xyz", {"trust.scan"}, [r"scam"]),
    ("merchant", "I was cheated, I paid 8500 to a fake caller", {"trust.golden_hour"}, [r"1930"]),
    ("merchant", "Can I take a loan of 20000 for 6 months?", {"credit.check"}, [r"EMI", r"3,57\d"]),
    ("merchant", "How is my savings goal?", {"savings.status"}, [r"12,000"]),
    ("merchant", "Hi Meera", {"greet"}, [r"Rekha"]),
    ("l1", "Which tickets will miss the two-day promise today?", {"breached"}, [r"past the promise"]),
    ("l1", "Escalate BH-1040 to the Grievance desk", {"escalate"}, [r"B H 1040", r"Shall I"]),
    ("l2", "Approve compensation for BH-1037", {"role.denied"}, [r"Nodal"]),
    ("nodal", "Approve compensation for BH-1041", {"compensate"}, [r"B H 1041", r"Shall I"]),
    ("nodal", "How many cases are past day 20 and at risk of going to the RBI Ombudsman?", {"ladder"}, [r"RBI clock"]),
    ("risk", "Freeze the VPA in alert AL-1", {"freeze"}, [r"A L 1"]),
    ("risk", "Which scam types are rising this week, and where?", {"chart"}, [r"KYC"]),
    ("ops", "Top complaint reasons", {"chart"}, [r"Failed payment"]),
    ("ops", "Which team is breaching the RBI turnaround, and by how much?", {"chart"}, [r"percent"]),
    ("ops", "Send a broadcast to all teams about the KYC scam", {"broadcast"}, [r"KYC", r"Shall I"]),
    ("ops", "Send a broadcast", {"broadcast"}, [r"what|which|message"]),
]


@pytest.mark.parametrize("role,text,intents,facts", GOLDEN, ids=[f"{g[0]}:{g[1][:40]}" for g in GOLDEN])
def test_golden_answers(fresh, role, text, intents, facts):
    rep = _ask(fresh, role, text)
    say = rep.get("say") or ""
    assert _intent(rep) in intents, f"{role} | {text}: intent {_intent(rep)} not in {intents} -> {say[:140]}"
    for f in facts:
        assert re.search(f, say, re.I), f"{role} | {text}: missing {f!r} in -> {say[:200]}"
    _guardrails(role, text, rep)


@pytest.mark.parametrize("role,text", [("nodal", "Approve compensation for BH-1041"), ("risk", "Freeze the VPA in alert AL-1"),
                                       ("merchant", "Raise a complaint for the 2,000 to Sri Balaji")])
def test_nothing_changes_without_a_yes(fresh, role, text):
    """An action is only read back; saying no leaves everything as it was."""
    sid = "eval-" + uuid.uuid4().hex[:10]
    h = {"X-User-Id": USER[role]}
    before = fresh.get("/api/staff/me" if role == "merchant" else f"/api/staff/overview?role={role}", headers=h).json()
    first = fresh.post("/api/chat", json={"message": text, "session_id": sid}, headers=h).json()
    assert re.search(r"\?", first.get("say") or ""), first.get("say")
    no = fresh.post("/api/chat", json={"message": "no", "session_id": sid}, headers=h).json()
    assert re.search(r"not|cancel|nothing", no.get("say") or "", re.I), no.get("say")
    after = fresh.get("/api/staff/me" if role == "merchant" else f"/api/staff/overview?role={role}", headers=h).json()
    for k in ("generated_at",):  # the board's clock, not data
        before.pop(k, None); after.pop(k, None)
    assert before == after


def test_every_board_question_is_understood(fresh):
    """The "Ask Meera" panel on each desk and its opening chips: every question there must work too."""
    bad = []
    for r in fresh.get("/api/staff/roles").json():
        role, h = r["key"], {"X-User-Id": r["user_id"]}
        ov = fresh.get("/api/staff/me" if role == "merchant" else f"/api/staff/overview?role={role}", headers=h).json()
        for q in dict.fromkeys(list(r.get("asks") or []) + list(ov.get("asks") or [])):
            if re.search(r"[\u0C80-\u0CFF]", q):
                continue  # the desks show English only
            rep = _ask(fresh, role, q)
            if _intent(rep) in FALLBACK or "could not find that payment" in (rep.get("say") or "").lower():
                bad.append(f"{role}: {q!r} -> {_intent(rep)} | {(rep.get('say') or '')[:90]}")
            _guardrails(role, q, rep)
    assert not bad, "\n".join(bad)
