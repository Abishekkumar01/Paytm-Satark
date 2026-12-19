"""Golden Hour Mode: turn a panicked fraud story into facts, a timer, steps and a report.

WHY rules first: the facts (amount, time, scammer handle) go into a police report. Regex and a
number-word parser are predictable; an optional LLM extraction is accepted only when each value
can be found in the victim's own words (an amount the model returns must appear in the text).

Recovery hint wording is deliberately hedged: operators of the 1930 helpline/CFCFRMS cite much
better chances of freezing money when fraud is reported within about 2 hours (figures of 70–80%
vs 15–20% later are quoted in public reporting), but there is no guarantee.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta
from typing import Any, Optional

from ..ai.llm import get_llm
from ..config import IST
from ..schemas import GHExtracted, GHStep, NavigateOp
from ..textnum import parse_amount, parse_amounts
from ..util import inr, iso

GOLDEN_MIN = 120
URGENT_MIN = 1440

_VPA = re.compile(r"\b[\w.\-]{2,}@[a-zA-Z]{2,}\b")
_PHONE = re.compile(r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)")
_TXN = re.compile(r"\b(TXN-\d{4,6})\b|\b(\d{12})\b", re.I)
_CHANNELS = [
    ("WhatsApp", r"whats\s?app|वॉट्सऐप|व्हाट्सएप"), ("Telegram", r"telegram"), ("Instagram", r"instagram|insta\b"),
    ("Facebook", r"facebook|\bfb\b"), ("UPI collect request", r"collect\s*request|request\s*money|approve"),
    ("QR code", r"\bqr\b|scan"), ("Link", r"https?://|\blink\b|लिंक"),
    ("Phone call", r"\bcall(?:ed)?\b|phone|फोन|कॉल|kare\s*maadi|call\s*maadi"), ("SMS", r"\bsms\b|message|मैसेज"),
    ("Screen-share app", r"anydesk|teamviewer|quicksupport|screen\s*share"),
]
_REL_TIME = [
    (re.compile(r"(\d+)\s*(?:min(?:ute)?s?|मिनट)\s*(?:ago|pehle|pahle|hinde|पहले)?", re.I), "minutes"),
    (re.compile(r"(\d+)\s*(?:hours?|hrs?|ghante|ghanta|gante|घंटे)\s*(?:ago|pehle|pahle|hinde|पहले)?", re.I), "hours"),
    (re.compile(r"half an hour|aadha ghanta|adha ghanta|ardha gante", re.I), "half"),
    (re.compile(r"an hour ago|one hour ago|ek ghanta|ondu gante", re.I), "hour"),
    (re.compile(r"just now|abhi abhi|right now|ippa|eega|ಈಗ", re.I), "now"),
    (re.compile(r"yesterday|kal\b|ninne|कल", re.I), "yesterday"),
]
_CLOCK = re.compile(r"\b(\d{1,2})(?::|\.)?(\d{2})?\s*(am|pm|baje)\b", re.I)


def extract_when(text: str, now: datetime) -> Optional[datetime]:
    now = now.astimezone(IST)
    for rx, kind in _REL_TIME:
        m = rx.search(text)
        if not m:
            continue
        if kind == "minutes":
            return now - timedelta(minutes=int(m.group(1)))
        if kind == "hours":
            return now - timedelta(hours=int(m.group(1)))
        if kind == "half":
            return now - timedelta(minutes=30)
        if kind == "hour":
            return now - timedelta(hours=1)
        if kind == "now":
            return now - timedelta(minutes=5)
        if kind == "yesterday":
            base = now - timedelta(days=1)
            cm = _CLOCK.search(text)
            if cm:
                return _at_clock(base, cm)
            return base.replace(hour=12, minute=0, second=0, microsecond=0)
    cm = _CLOCK.search(text)
    if cm:
        t = _at_clock(now, cm)
        return t if t <= now else t - timedelta(days=1)
    return None


def _at_clock(base: datetime, m: re.Match) -> datetime:
    h = int(m.group(1)) % 12
    mi = int(m.group(2) or 0)
    if (m.group(3) or "").lower() == "pm":
        h += 12
    return base.replace(hour=min(h, 23), minute=min(mi, 59), second=0, microsecond=0)


def extract_rules(text: str, now: datetime) -> dict[str, Any]:
    t = text or ""
    amount = parse_amount(t)
    vpa = _VPA.search(t)
    phone = _PHONE.search(t)
    txn = _TXN.search(t)
    channel = next((name for name, rx in _CHANNELS if re.search(rx, t, re.I)), None)
    when = extract_when(t, now)
    return {
        "amount": amount, "when": iso(when) if when else None, "channel": channel,
        "scammer_handle": (vpa.group(0) if vpa else (re.sub(r"[\s-]", "", phone.group(0)) if phone else None)),
        "txn_id": (txn.group(1) or txn.group(2)).upper() if txn else None,
    }


def _validated_llm(text: str, rule: dict[str, Any]) -> tuple[dict[str, Any], bool]:
    """Ask the LLM for JSON fields; keep only values grounded in the narrative."""
    llm = get_llm()
    out = llm.json(
        "Extract facts from a fraud victim's story. Reply ONLY with JSON: "
        '{"amount": number|null, "channel": string|null, "scammer_handle": string|null, "summary": string}. '
        "Never guess. summary is one neutral sentence in English without numbers.",
        text, max_tokens=160)
    if not out:
        return rule, False
    merged = dict(rule)
    used = False
    allowed_amounts = set(parse_amounts(text))
    digits_text = re.sub(r"[,\s]", "", text)
    amt = out.get("amount")
    if rule["amount"] is None and isinstance(amt, (int, float)) and amt > 0:
        if float(amt) in allowed_amounts or str(int(amt)) in digits_text:
            merged["amount"] = float(amt)
            used = True
    h = out.get("scammer_handle")
    if rule["scammer_handle"] is None and isinstance(h, str) and h and h in text:
        merged["scammer_handle"] = h
        used = True
    ch = out.get("channel")
    if rule["channel"] is None and isinstance(ch, str) and ch.lower() in text.lower():
        merged["channel"] = ch
        used = True
    s = out.get("summary")
    if isinstance(s, str) and s and not re.search(r"\d", s) and len(s) < 300:
        from ..guard import check_reply

        safe, codes = check_reply(s)
        s = safe if safe and not codes else None
    else:
        s = None
    if s:
        merged["_summary"] = s
        used = True
    return merged, used


def story_summary(fields: dict[str, Any], narrative: str) -> str:
    parts = ["Reported fraud"]
    if fields.get("amount"):
        parts.append(f"of {inr(fields['amount'])}")
    if fields.get("channel"):
        parts.append(f"via {fields['channel']}")
    if fields.get("scammer_handle"):
        parts.append(f"involving {fields['scammer_handle']}")
    s = " ".join(parts) + "."
    words = narrative.strip().split()
    quote = " ".join(words[:30]) + ("…" if len(words) > 30 else "")
    return f"{s} In her words: \u201c{quote}\u201d"


def extract(narrative: str, now: datetime, use_llm: bool = True) -> tuple[GHExtracted, bool]:
    fields = extract_rules(narrative, now)
    ai_used = False
    if use_llm:
        fields, ai_used = _validated_llm(narrative, fields)
    summary = story_summary(fields, narrative)
    if fields.get("_summary"):
        summary = fields["_summary"] + " " + summary.split(". ", 1)[-1]
    return GHExtracted(amount=fields["amount"], when=fields["when"], channel=fields["channel"],
                       scammer_handle=fields["scammer_handle"], txn_id=fields["txn_id"],
                       story_summary=summary), ai_used


def window_for(elapsed_min: int) -> str:
    return "golden" if elapsed_min <= GOLDEN_MIN else "urgent" if elapsed_min <= URGENT_MIN else "late"


def recovery_hint(window: str) -> str:
    if window == "golden":
        return ("You are inside the golden hour. Reporting within about 2 hours gives the best chance that the "
                "money can be frozen before it moves on — helpline operators cite roughly 70–80% success in this "
                "window, against 15–20% later. There is no guarantee, so act now.")
    if window == "urgent":
        return ("The first 2 hours have passed, but reporting today still matters: money can sometimes be "
                "frozen in later accounts. Report now.")
    return ("It is later than a day, so recovery is harder, but a report is still needed for any chance of "
            "recovery and to stop the scammer hurting others.")


def build_steps(case_id: Optional[str], done: dict[str, bool]) -> list[GHStep]:
    return [
        GHStep(id="call_1930", title="Call 1930 now",
               detail="The national cyber-fraud helpline. Tell them the amount, the time and the UPI id or number "
                      "the money went to. Ask for the acknowledgement number.", done=done.get("call_1930", False)),
        GHStep(id="block", title="Lock your UPI",
               detail="Change your UPI PIN and remove unknown devices. If you shared your PIN or OTP, ask your bank "
                      "to block UPI for now.", done=done.get("block", False)),
        GHStep(id="report_portal", title="File on cybercrime.gov.in",
               detail="Use 'Report financial fraud'. Paste the report we wrote below and attach screenshots.",
               done=done.get("report_portal", False)),
        GHStep(id="raise_dispute", title="Dispute raised with us",
               detail=f"Your fraud complaint {case_id} is open at the highest priority." if case_id else
               "Raise a fraud complaint so we can trace the transaction.",
               done=done.get("raise_dispute", bool(case_id)),
               action=NavigateOp(route=f"/app/cases/{case_id}") if case_id else None),
        GHStep(id="preserve_evidence", title="Keep the evidence",
               detail="Do not delete chats, SMS or call logs. Take screenshots of the payment and the scammer's "
                      "profile or number.", done=done.get("preserve_evidence", False)),
    ]


def report_text(*, ex: GHExtracted, fraud_at: datetime, narrative: str, victim: str, business: Optional[str],
                city: Optional[str], case_id: Optional[str]) -> str:
    lines = [
        "Category: Online Financial Fraud — UPI related fraud",
        f"Date and time of incident (IST): {fraud_at.astimezone(IST):%d-%m-%Y %I:%M %p}",
        f"Amount lost: {inr(ex.amount) if ex.amount else 'Not known yet'}",
        f"Mode / platform used by the suspect: {ex.channel or 'Not known'}",
        f"Suspect UPI ID / phone number: {ex.scammer_handle or 'Not known'}",
        f"Transaction ID / UTR: {ex.txn_id or 'To be added from the payment screen'}",
        f"Victim: {victim}" + (f", {business}" if business else "") + (f", {city}" if city else ""),
        "Incident description: " + " ".join(narrative.split()),
    ]
    if case_id:
        lines.append(f"Payment-app dispute reference: {case_id}")
    lines.append("Evidence available: payment screenshot, chat/SMS/call log screenshots.")
    return "\n".join(lines)
