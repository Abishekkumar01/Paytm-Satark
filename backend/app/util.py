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


def mask_text(text: str) -> str:
    """Mask long digit runs and PIN/OTP-like tokens before anything is written to the audit log."""
    t = _PINLIKE.sub(lambda m: re.sub(r"\d", "•", m.group(0)), text or "")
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
