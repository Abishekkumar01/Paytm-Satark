"""Payment screenshot check.

A merchant uploads the screenshot a customer showed her ("I have paid, see"). We read it, then decide from
her own account, not from the picture alone:

  1. Read: the gateway model reads amount, UTR, time, names and status from the image (no cloud service).
     No gateway (no VPN): the merchant types the UTR and amount instead.
  2. Match: look for that UTR / amount among the payments she actually received in the last 7 days.
  3. Score: a match confidence 0-100.  >= 80 genuine;  40-79 not sure -> ticket + human scrutiny;  < 40 likely fake.
  4. Not sure: a "Screenshot check" complaint goes to the Fraud Prevention Officer's scrutiny desk. The officer
     marks it genuine or fake; the merchant sees the answer on her complaint. Fake -> payer reported (1930 / bank
     fraud report) and a freeze requested on the payer's account.

We never say "AI detected fraud". The answer is a match confidence with plain reasons.
"""
from __future__ import annotations

import base64
import re
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import audit
from .ai.llm import get_llm
from .events import hub
from .models import CaseRow, ScreenCheckRow, TxnRow, UserRow
from .services import add_event, create_case
from .util import inr, now_ist

UPLOADS = Path(__file__).resolve().parent.parent / "uploads"
MAX_BYTES = 6 * 1024 * 1024
GENUINE_AT, REVIEW_AT = 80, 40
REVIEW_PROMISE = "2 working days"

_READ_SYSTEM = ("You read payment screenshots for a shop owner in India. Report only what is visibly written. "
                "Answer with one JSON object and nothing else.")
_READ_PROMPT = (
    "Read this payment screenshot. Return JSON with keys: "
    "amount (number, rupees, null if not shown), utr (the UPI reference / UTR / transaction id digits, null if none), "
    "when (date and time exactly as written, null if none), payer (who paid, null), payee (who was paid, null), "
    "status (the status words shown, e.g. 'Payment successful', null), app (which app it looks like, null), "
    "is_payment_screenshot (true/false), "
    "oddities (list of short strings: visible signs of editing such as mismatched fonts, misaligned or blurred "
    "numbers, overlapping text, wrong spacing; empty list if none; do not guess).")


def _num(v: Any) -> Optional[float]:
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = re.sub(r"[^\d.]", "", str(v).replace(",", ""))
    try:
        return float(s) if s else None
    except ValueError:
        return None


def _digits(v: Any) -> str:
    return re.sub(r"\D", "", str(v or ""))


_MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def _parse_when(s: Any, now: datetime) -> Optional[datetime]:
    """Best effort: '20 Dec 2026, 10:01 AM', '20/12/2026 10:01', '10:01 am, 20 Dec'."""
    if not s:
        return None
    t = str(s).lower()
    day = mon = None
    year = now.year
    m = re.search(r"\b(\d{1,2})\s*(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s*(\d{4})?", t)
    if m and m.group(2)[:3] in _MONTHS:
        day, mon = int(m.group(1)), _MONTHS[m.group(2)[:3]]
        year = int(m.group(3)) if m.group(3) else year
    else:
        m = re.search(r"\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b", t)
        if m:
            day, mon, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
            year += 2000 if year < 100 else 0
    if day is None:
        if "today" in t:
            day, mon = now.day, now.month
        else:
            return None
    hh = mm = 0
    m = re.search(r"\b(\d{1,2})[:.](\d{2})\s*(am|pm)?", t)
    if m:
        hh, mm = int(m.group(1)), int(m.group(2))
        if m.group(3) == "pm" and hh < 12:
            hh += 12
        if m.group(3) == "am" and hh == 12:
            hh = 0
    try:
        return datetime(year, mon, day, hh, mm, tzinfo=now.tzinfo)
    except ValueError:
        return None


_STAGED: dict[str, dict[str, Any]] = {}
STAGE_MIN = 20


def _valid_image(image: str) -> None:
    m = re.match(r"data:image/(png|jpe?g|webp);base64,(.+)$", image or "", flags=re.S)
    if not m:
        raise ValueError("Upload a PNG, JPG or WebP image.")
    if len(m.group(2)) * 3 // 4 > MAX_BYTES:
        raise ValueError("That image is too large. Upload one under 6 MB.")


def stage(user_id: str, image: str) -> None:
    """Hold an uploaded screenshot for Meera's next turn (voice or chat), until she has asked for the link/message."""
    _valid_image(image)
    _STAGED[user_id] = {"image": image, "at": now_ist()}


def staged(user_id: str) -> Optional[str]:
    s = _STAGED.get(user_id)
    if s and now_ist() - s["at"] <= timedelta(minutes=STAGE_MIN):
        return s["image"]
    _STAGED.pop(user_id, None)
    return None


def unstage(user_id: str) -> None:
    _STAGED.pop(user_id, None)


def read_image(data_url: str) -> Optional[dict[str, Any]]:
    return get_llm().vision_json(_READ_SYSTEM, _READ_PROMPT, data_url)


def score(db: Session, user: UserRow, f: dict[str, Any], now: Optional[datetime] = None) -> dict[str, Any]:
    """Match what the screenshot claims against the merchant's received payments. Returns score, band, reasons."""
    now = now or now_ist()
    amount, utr = _num(f.get("amount")), _digits(f.get("utr"))
    when = _parse_when(f.get("when"), now)
    oddities = [str(o)[:80] for o in (f.get("oddities") or []) if str(o).strip()][:4]
    since = now - timedelta(days=7)
    recv = list(db.scalars(select(TxnRow).where(TxnRow.user_id == user.id, TxnRow.direction == "in",
                                                TxnRow.created_at >= since)))
    good: list[str] = []
    bad: list[str] = []
    txn: Optional[TxnRow] = None

    if f.get("is_payment_screenshot") is False:
        return {"score": 5, "band": "fake", "txn": None, "good": [], "bad": ["This does not look like a payment screenshot."]}

    by_utr = next((t for t in recv if utr and len(utr) >= 6 and t.utr.endswith(utr[-6:])), None) if utr else None
    if by_utr:
        txn = by_utr
        if amount is not None and abs(by_utr.amount - amount) > 0.5:
            s = 12
            bad.append(f"The reference matches a payment of {inr(by_utr.amount)}, but the screenshot shows "
                       f"{inr(amount)}. The amount looks edited.")
        elif by_utr.status == "success":
            s = 96
            good.append(f"{inr(by_utr.amount)} from {by_utr.counterparty} reached your account at "
                        f"{by_utr.created_at:%I:%M %p, %d %b}, UTR ending {by_utr.utr[-4:]}.")
        else:
            s = 58
            bad.append(f"Your bank shows this payment as {by_utr.status}. It has not reached you yet.")
    else:
        s = 50
        bad.append("No payment with this reference has reached your account" +
                   (f" (we checked {len(recv)} payments from the last 7 days)." if recv else "."))
        if not utr:
            s -= 22
            bad.append("No UTR / reference number is visible. Every real UPI receipt has one.")
        elif len(utr) != 12:
            s -= 20
            bad.append(f"The reference has {len(utr)} digits. A UPI UTR has 12.")
        else:
            good.append("The reference number has the right 12-digit shape.")
        if amount is None:
            s -= 10
            bad.append("No amount could be read.")
        same = [t for t in recv if amount is not None and abs(t.amount - amount) <= 0.5 and t.status == "success"]
        if same and when:
            near = [t for t in same if abs((t.created_at.replace(tzinfo=None) - when.replace(tzinfo=None)).total_seconds()) <= 1800]
            if near:
                s += 8
                good.append(f"A payment of {inr(amount)} did arrive near that time, with a different reference. "
                            "This needs a person to look.")
        if when:
            if when > now + timedelta(minutes=5):
                s -= 25
                bad.append(f"The time on it ({when:%d %b, %I:%M %p}) is in the future.")
            elif now - when > timedelta(hours=2):
                s -= 12
                bad.append("It is more than 2 hours old. A real UPI payment would have reached you by now.")
            else:
                good.append("It is recent: a bank delay of a few minutes is still possible.")
        else:
            s -= 6
            bad.append("No date or time could be read.")
        st = str(f.get("status") or "").lower()
        if st and not re.search(r"success|paid|completed|sent", st):
            s -= 15
            bad.append(f"The status shown is '{f.get('status')}', not a successful payment.")
    if oddities:
        s -= min(20, 8 * len(oddities))
        bad.extend(f"Looks edited: {o}" for o in oddities)
    s = max(3, min(97, s))
    band = "genuine" if s >= GENUINE_AT else "review" if s >= REVIEW_AT else "fake"
    return {"score": s, "band": band, "txn": txn, "good": good, "bad": bad}


def _next_id(db: Session) -> str:
    n = db.scalar(select(func.count()).select_from(ScreenCheckRow)) or 0
    return f"SC-{3101 + n}"


def check(db: Session, user: UserRow, *, image: Optional[str], typed: Optional[dict[str, Any]] = None,
          request_id: Optional[str] = None) -> dict[str, Any]:
    """Run one check end to end. image is a data: URL (png/jpeg/webp). typed = {utr, amount} when no image read."""
    now = now_ist()
    cid = _next_id(db)
    UPLOADS.mkdir(exist_ok=True)
    path = ""
    fields: Optional[dict[str, Any]] = None
    read_by = "typed"
    if image:
        m = re.match(r"data:image/(png|jpe?g|webp);base64,(.+)$", image, flags=re.S)
        if not m:
            raise ValueError("Upload a PNG, JPG or WebP image.")
        raw = base64.b64decode(m.group(2), validate=False)
        if len(raw) > MAX_BYTES:
            raise ValueError("That image is too large. Upload one under 6 MB.")
        ext = "jpg" if m.group(1).startswith("jp") else m.group(1)
        path = f"{cid}.{ext}"
        (UPLOADS / path).write_bytes(raw)
        fields = read_image(image)
        read_by = "model" if fields else "none"
    if typed and (typed.get("utr") or typed.get("amount")):
        fields = {**(fields or {}), **{k: v for k, v in typed.items() if v not in (None, "")}}
        read_by = "typed" if read_by != "model" else "model+typed"
    if not fields:
        return {"id": None, "need_typed": True,
                "say": "I could not read the screenshot right now. Type the UTR number and the amount shown on it, "
                       "and I will check them against your account."}

    r = score(db, user, fields, now)
    txn: Optional[TxnRow] = r["txn"]
    row = ScreenCheckRow(id=cid, user_id=user.id, created_at=now, image_path=path, fields={**fields, "read_by": read_by},
                         score=r["score"], band=r["band"], reasons={"good": r["good"], "bad": r["bad"]},
                         txn_id=txn.id if txn else None, status="answered")
    db.add(row)
    amt = _num(fields.get("amount"))
    payer = fields.get("payer") or "the customer"
    case: Optional[CaseRow] = None
    if r["band"] == "review":
        desc = (f"Screenshot {cid} from {payer}" + (f" for {inr(amt)}" if amt else "") +
                f": match confidence {r['score']}%. " + " ".join(r["bad"][:2]))
        case, _ = create_case(db, user, txn_id=None, category="screenshot", description=desc, channel="app",
                              request_id=request_id, actor_kind="customer", amount=amt)
        add_event(db, case, actor="system", status="in_review", title="Sent to the scrutiny desk",
                  detail=f"Fraud Prevention Officer checks the screenshot and UTR with the payer's bank. "
                         f"Answer within {REVIEW_PROMISE}; if it is fraud, we act inside the golden hour.")
        case.status = "in_review"
        row.case_id, row.status = case.id, "in_review"
    audit.record(db, actor=user.id, action="screenshot.checked", entity="screenshot", entity_id=cid,
                 details={"score": r["score"], "band": r["band"], "case_id": row.case_id, "read_by": read_by},
                 request_id=request_id)
    db.commit()
    hub.publish("metrics.changed", {"reason": "screenshot.checked", "id": cid})
    if case:
        from .services import case_schema
        hub.publish("case.updated", case_schema(db, case).model_dump(mode="json"), user_id=user.id)

    if r["band"] == "genuine":
        say = (f"Match confidence {r['score']}%. This payment is real: {r['good'][0]} You can hand over the goods.")
    elif r["band"] == "review":
        say = (f"Match confidence {r['score']}%. I am not sure about this one, so please do not hand over the goods yet. "
               f"I raised complaint {case.id} and sent the screenshot to our Fraud Prevention Officer. "
               f"You will hear back within {REVIEW_PROMISE}.")
    else:
        say = (f"Match confidence {r['score']}%. This payment has not reached you and the screenshot does not add up. "
               f"Please do not hand over the goods. Ask the customer to pay again in front of you, and wait for the "
               f"sound box or the credit message.")
    return {"id": cid, "score": r["score"], "band": r["band"], "say": say, "fields": fields, "read_by": read_by,
            "good": r["good"], "bad": r["bad"], "case_id": row.case_id, "txn_id": row.txn_id,
            "status": row.status, "image": f"/api/screens/{cid}/image" if path else None}


def view(row: ScreenCheckRow, users: Optional[dict[str, str]] = None) -> dict[str, Any]:
    f = row.fields or {}
    return {"id": row.id, "user_id": row.user_id, "merchant": (users or {}).get(row.user_id), "at": row.created_at.isoformat(),
            "score": row.score, "band": row.band, "status": row.status, "verdict": row.verdict, "case_id": row.case_id,
            "amount": _num(f.get("amount")), "utr": _digits(f.get("utr")) or None, "payer": f.get("payer"),
            "when": f.get("when"), "reasons": row.reasons or {}, "reviewer": row.reviewer, "note": row.note,
            "image": f"/api/screens/{row.id}/image" if row.image_path else None}


def queue(db: Session) -> list[dict[str, Any]]:
    from .models import UserRow as U
    names = {u.id: (u.business or u.name) for u in db.scalars(select(U))}
    rows = db.scalars(select(ScreenCheckRow).order_by(ScreenCheckRow.created_at.desc()).limit(30))
    out = [view(r, names) for r in rows]
    out.sort(key=lambda v: (v["status"] != "in_review", v["at"]), reverse=False)
    return out


def review(db: Session, reviewer: UserRow, sc_id: str, verdict: str, note: Optional[str],
           request_id: Optional[str] = None) -> dict[str, Any]:
    row = db.get(ScreenCheckRow, sc_id)
    if not row:
        raise LookupError(sc_id)
    if verdict not in {"genuine", "fake"}:
        raise ValueError("verdict must be genuine or fake")
    now = now_ist()
    row.verdict, row.reviewer, row.reviewed_at, row.status, row.note = verdict, reviewer.name, now, "reviewed", (note or None)
    f = row.fields or {}
    amt = _num(f.get("amount"))
    utr = _digits(f.get("utr"))
    case = db.get(CaseRow, row.case_id) if row.case_id else None
    if case:
        if verdict == "genuine":
            add_event(db, case, actor="agent", status="resolved",
                      title=f"Checked by {reviewer.name}: the payment is genuine",
                      detail=(f"UTR {('ending ' + utr[-4:]) if utr else ''} confirmed with the payer's bank. "
                              f"{inr(amt) if amt else 'The money'} is on its way to your account; if it is not credited "
                              f"by tomorrow, the bank owes you compensation under the RBI rules.").replace("  ", " "))
            case.resolution = "Genuine payment confirmed with the payer's bank."
        else:
            add_event(db, case, actor="agent", title=f"Checked by {reviewer.name}: the screenshot is fake",
                      detail="No such payment exists at the payer's bank. Do not hand over goods against it.")
            add_event(db, case, actor="system", status="resolved",
                      title="Fraud reported and payer account flagged for freeze",
                      detail="Reported on the national cybercrime line (1930) and to the payer's bank under the RBI "
                             "fraud rules; their UPI ID is blocked from paying you.")
            case.resolution = "Fake screenshot. Fraud reported; payer flagged for freeze."
        case.status, case.resolved_at = "resolved", now
    audit.record(db, actor=reviewer.id, action="screenshot.reviewed", entity="screenshot", entity_id=sc_id,
                 details={"verdict": verdict, "case_id": row.case_id}, request_id=request_id)
    db.commit()
    if case:
        from .services import case_schema
        hub.publish("case.updated", case_schema(db, case).model_dump(mode="json"), user_id=row.user_id)
    hub.publish("metrics.changed", {"reason": "screenshot.reviewed", "id": sc_id})
    from .events import feed
    feed(f"Screenshot {sc_id} marked {verdict} by {reviewer.name}", "ok" if verdict == "genuine" else "bad",
         case_id=row.case_id, who=reviewer.name)
    return view(row)


def samples(db: Session, user: UserRow) -> list[dict[str, Any]]:
    """Three receipts to try, built from this merchant's own account (drawn in the browser)."""
    now = now_ist()
    recv = list(db.scalars(select(TxnRow).where(TxnRow.user_id == user.id, TxnRow.direction == "in",
                                                TxnRow.status == "success").order_by(TxnRow.created_at.desc()).limit(20)))
    named = next((t for t in recv if t.counterparty != "Walk-in customer"), recv[0] if recv else None)
    out = []
    if named:
        out.append({"key": "real", "label": "A real one", "amount": named.amount, "payer": named.counterparty,
                    "utr": named.utr, "when": named.created_at.strftime("%d %b %Y, %I:%M %p"), "status": "Payment successful"})
    out.append({"key": "unsure", "label": "Not in your account yet", "amount": 1250, "payer": "Suresh Kumar",
                "utr": "4182" + now.strftime("%H%M") + "7731", "when": (now - timedelta(minutes=6)).strftime("%d %b %Y, %I:%M %p"),
                "status": "Payment successful"})
    out.append({"key": "fake", "label": "An edited one", "amount": 4500, "payer": "Rahul",
                "utr": "41823" + "6612", "when": (now + timedelta(hours=5)).strftime("%d %b %Y, %I:%M %p"),
                "status": "Payment successful", "edited": True})
    return out
