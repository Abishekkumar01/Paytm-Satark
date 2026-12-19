"""Small shared helpers: ids, IST time, Indian money formatting, masking, receipts.

WHY: ids and timestamps appear in logs, the UI and test assertions; generating them in one
place guarantees the documented formats (REQ-/ERR-/AUD-<yyyymmdd>-<8 base32>).
"""
from __future__ import annotations

import re
import secrets
from datetime import datetime
from typing import Iterable, Optional

from .config import IST

_B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"


def now_ist() -> datetime:
    return datetime.now(IST)


def iso(dt: datetime) -> str:
    """ISO-8601 with the IST offset, second precision."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=IST)
    return dt.astimezone(IST).isoformat(timespec="seconds")


def parse_dt(value: str | datetime | None) -> Optional[datetime]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=IST)
    from dateutil import parser as dparser

    dt = dparser.isoparse(value) if re.match(r"^\d{4}-\d{2}-\d{2}", value) else dparser.parse(value)
    return dt if dt.tzinfo else dt.replace(tzinfo=IST)


def rand_b32(n: int = 8) -> str:
    return "".join(secrets.choice(_B32) for _ in range(n))


def make_id(prefix: str, when: Optional[datetime] = None) -> str:
    """PREFIX-yyyymmdd-XXXXXXXX (base32 random) — used for REQ/ERR/AUD/RCP/SCN/GH/TRN ids."""
    d = (when or now_ist()).astimezone(IST)
    return f"{prefix}-{d:%Y%m%d}-{rand_b32(8)}"


def inr(amount: float, symbol: bool = True) -> str:
    """Indian digit grouping: 123456.5 -> '₹1,23,456.50' (decimals only when non-zero)."""
    neg = amount < 0
    amount = abs(round(float(amount), 2))
    whole = int(amount)
    frac = round(amount - whole, 2)
    s = str(whole)
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        s = ",".join(groups + [tail])
    if frac:
        s += f"{frac:.2f}"[1:]
    return ("-" if neg else "") + ("₹" if symbol else "") + s


def spoken_rupees(amount: float) -> str:
    """For `say` (read aloud): '2,000 rupees' — no ₹ symbol, per the brain rules."""
    return f"{inr(amount, symbol=False)} rupees"


def mask_vpa(vpa: str) -> str:
    if "@" not in vpa:
        return vpa[:2] + "***"
    user, host = vpa.split("@", 1)
    return f"{user[:2]}{'*' * max(3, len(user) - 2)}@{host}"


_DIGITS = re.compile(r"\b\d{6,}\b")
_PINLIKE = re.compile(r"\b(?:pin|otp|cvv)\D{0,6}\d{3,6}\b", re.I)
# Secrets: PIN/OTP/CVV digits (either order), card numbers (13-19 digits, spaced or dashed), Aadhaar (12 digits).
_SECRET_FWD = re.compile(r"\b(?:upi\s*)?(?:pin(?!\s*code)|otp|cvv|mpin|m-pin|password|passcode)\b\D{0,12}\d(?:[\s-]?\d){2,7}\b", re.I)
_SECRET_REV = re.compile(r"\b\d(?:[\s-]?\d){2,7}\b(?=\W{0,3}(?:is\s+)?(?:my|mera|meri|nanna)?\s*(?:upi\s*)?(?:pin|otp|cvv|mpin)\b)", re.I)
_CARD = re.compile(r"\b\d(?:[ -]?\d){12,18}\b")
_AADHAAR = re.compile(r"(?<![+\d])\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b")
# Contact details: e-mail, UPI ids (name@handle, no dot), Indian mobile numbers.
_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")
_VPA = re.compile(r"\b[\w.-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}\b(?!\.)")
_PHONE = re.compile(r"(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b")


def _dots(m: re.Match) -> str:
    return re.sub(r"\d", "•", m.group(0))


def _keep_ends(m: re.Match) -> str:
    s = m.group(0)
    digits = [i for i, ch in enumerate(s) if ch.isdigit()]
    keep = set(digits[-4:]) if len(digits) > 4 else set()
    return "".join(ch if (not ch.isdigit() or i in keep) else "•" for i, ch in enumerate(s))


def mask_secrets(text: str) -> str:
    """Hide PIN/OTP/CVV digits, card and Aadhaar numbers. Used on anything we store (case text, narratives)."""
    t = _SECRET_FWD.sub(_dots, text or "")
    t = _SECRET_REV.sub(_dots, t)
    t = _CARD.sub(_keep_ends, t)
    return _AADHAAR.sub(_keep_ends, t)


def mask_pii(text: str) -> str:
    """mask_secrets plus e-mail, UPI ids and phone numbers. Used on text sent to the model."""
    t = mask_secrets(text)
    t = _EMAIL.sub(lambda m: m.group(0)[:2] + "***@" + m.group(0).split("@", 1)[1], t)
    t = _VPA.sub(lambda m: mask_vpa(m.group(0)), t)
    return _PHONE.sub(_keep_ends, t)


def mask_text(text: str) -> str:
    """Mask long digit runs, PIN/OTP-like tokens and contact details before anything is written to the audit log."""
    t = mask_pii(text or "")
    t = _PINLIKE.sub(lambda m: re.sub(r"\d", "•", m.group(0)), t)
    return _DIGITS.sub(lambda m: m.group(0)[:2] + "•" * (len(m.group(0)) - 4) + m.group(0)[-2:], t)


def r2(x: float) -> float:
    return round(float(x) + 0.0, 2)


def percentile(values: Iterable[float], p: float) -> float:
    """Linear-interpolated percentile (p in 0..100) without numpy."""
    vals = sorted(values)
    if not vals:
        return 0.0
    if len(vals) == 1:
        return float(vals[0])
    k = (len(vals) - 1) * p / 100.0
    lo = int(k)
    hi = min(lo + 1, len(vals) - 1)
    return float(vals[lo] + (vals[hi] - vals[lo]) * (k - lo))


def receipt(*, title: str, observed: list[str], recommendation: str, why: list[str], risks: list[str],
            next_steps: list[str], verified: list[str], not_verified: list[str],
            sources: list[tuple[str, str]], ai_used: bool = False):
    """Build a Trust Receipt (observed → recommend → why → risks → next steps)."""
    from .schemas import Source, TrustReceipt

    return TrustReceipt(
        id=make_id("RCP"), title=title, created_at=iso(now_ist()), observed=observed,
        recommendation=recommendation, why=why, risks=risks, next_steps=next_steps,
        verified=verified, not_verified=not_verified,
        sources=[Source(label=l, ref=r) for l, r in sources], ai_used=ai_used,
    )
