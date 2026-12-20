"""Scam X-Ray in one go: screenshot + the customer's message + any link, judged together by Meera.

Flow (voice or chat, same session):
  "A payment looks suspicious, can you check it? I'm uploading the screenshot."
      -> Meera: upload it with the button next to the mic, then paste any link or message (or say no).
  [upload] -> "I've uploaded the screenshot."
      -> Meera: got it. Did the customer send a link or a message? Paste it, or say no.
  [pastes text / link, or "no"]
      -> one answer: match confidence %, what the screenshot, message and link each showed, and what to do.
         Not sure -> complaint to the Fraud Prevention Officer's scrutiny desk (2 working days).
         Likely fake -> she can say yes to report the customer (read-back + yes); the officer confirms and freezes.
"""
from __future__ import annotations

import ipaddress
import re
import socket
from typing import Any, Optional
from urllib.parse import urljoin, urlparse

import httpx

from .. import audit, screens
from ..rules.scam import scan_text
from ..schemas import CardOp, XrayCard, XrayPart
from ..services import add_event, create_case
from ..util import inr

START = re.compile(
    r"(suspicious|suspect|doubt|not sure|fraud|fake|scam)\b.{0,60}\b(payment|screenshot|transaction)"
    r"|\b(payment|screenshot|transaction)\b.{0,60}\b(suspicious|fake|fraud|scam|genuine|real or)"
    r"|\b(check|verify|look at|x-?ray)\b.{0,30}\bscreenshot\b|\buploading\b.{0,30}\bscreenshot\b"
    # "he says he has paid, the money has not come, he sent a screenshot, can you verify it?"
    , re.I)
# "he says he has paid, the money has not come, he sent a screenshot, can you verify it?" (any order)
_SHOT = re.compile(r"\bscreen ?shot\b", re.I)
_PAID = re.compile(r"\b(paid|payment|money)\b", re.I)
_DOUBT = re.compile(r"\b(verify|check|real|fake|genuine|proceed)\b|\bnot (come|reflect\w*|credited|received|arrived)\b"
                    r"|\bhas ?n.t (come|reflect\w*|arrived)\b", re.I)


# "a customer has done the payment, but it is not reflected in my account, can you check?" (no amount or name given:
# with an amount, the payments check looks it up directly)
_CLAIM = re.compile(r"\b(customer|he|she|they|someone|somebody|buyer|client|party)\b.{0,40}"
                    r"\b(paid|pay|payment|sent|transferred|done the payment|made the payment)\b", re.I | re.S)
_MISSING = re.compile(r"(\bnot\b|n'?t\b|\bnever\b|\bnahi\b|\bno\b).{0,30}\b(reflect\w*|come|came|credit\w*|receiv\w*|show\w*|arriv\w*|"
                      r"got|get|reach\w*|see)\b|\bnot (in|into) my (account|bank)\b", re.I | re.S)


def _starts(text: str) -> bool:
    if START.search(text) or (_SHOT.search(text) and _PAID.search(text) and _DOUBT.search(text)):
        return True
    return bool(_CLAIM.search(text) and _MISSING.search(text) and not re.search(r"\d{2,}", text))
UPLOADED = re.compile(r"\b(i('ve| have)? )?(uploaded|attached|sent|shared) (the |a |my )?(screenshot|image|photo|picture)\b", re.I)
NO = re.compile(r"^\s*(no|nope|nothing|none|nahi|illa|no link|no message|that'?s all|just the screenshot|only the screenshot)\b", re.I)
YES = re.compile(r"^\s*(yes|yeah|yep|haan|ha|houdu|haudu|ok|okay|sure|do it|report)\b", re.I)
URL = re.compile(r"(https?://[^\s<>\"']+|\b(?:[a-z0-9-]+\.)+(?:ly|gl|gd|at|co|in|com|top|xyz|cc|me|link|info|online|site|live|club|io)/[^\s<>\"']*)", re.I)


# Waiting state per merchant (not per session): she may speak on the voice screen and paste in chat.
_WAIT: dict[str, dict[str, Any]] = {}


def _get(uid: str) -> dict[str, Any]:
    from ..util import now_ist
    w = _WAIT.get(uid)
    if w and (now_ist() - w["at"]).total_seconds() <= 20 * 60:
        return w
    _WAIT.pop(uid, None)
    return {}


def _set(uid: str, state: Optional[dict[str, Any]]) -> None:
    from ..util import now_ist
    if state is None:
        _WAIT.pop(uid, None)
    else:
        _WAIT[uid] = {**state, "at": now_ist()}


APPEAL = re.compile(r"\b(raise|file|open|create|log|register)\b.{0,25}\b(ticket|complaint|appeal|grievance)\b"
                    r"|\bappeal\b|\bsend (it|this) (to|for) (scrutiny|review|a person|checking)\b|\bsc-?\d{4}\b", re.I)
_SC = re.compile(r"\bsc-?(\d{4})\b", re.I)


def _private(host: str) -> bool:
    try:
        for fam, *_rest, addr in socket.getaddrinfo(host, None)[:4]:
            ip = ipaddress.ip_address(addr[0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return True
        return False
    except (socket.gaierror, ValueError, UnicodeError):
        return False  # does not resolve: nothing to fetch, the rules still judge the name


def expand(url: str) -> dict[str, Any]:
    """Follow redirects (HEAD only, never opens the page) to show where a short link really goes."""
    cur = url if url.lower().startswith("http") else "http://" + url
    hops = 0
    for _ in range(5):
        host = urlparse(cur).hostname
        if not host or _private(host):
            return {"url": url, "final": cur, "hops": hops, "blocked": True}
        try:
            r = httpx.head(cur, follow_redirects=False, timeout=3.0, headers={"User-Agent": "Mozilla/5.0 (link check)"})
        except Exception:
            break
        loc = r.headers.get("location")
        if r.status_code in (301, 302, 303, 307, 308) and loc:
            cur = urljoin(cur, loc)
            hops += 1
            continue
        break
    return {"url": url, "final": cur, "hops": hops, "blocked": False}


def _host(u: str) -> str:
    try:
        return urlparse(u if "://" in u else "http://" + u).hostname or u
    except ValueError:
        return u


def _reply(turn, intent: str, say: str, chips: list[str], options: Optional[list[str]] = None):
    from .core import _plain
    return _plain(turn, intent, say, chips, kind="clarification" if options else "data", options=options)


def _ask(turn, have_image: bool):
    _set(turn.user.id, {"type": "xray.wait"})
    if have_image:
        say = ("Got the screenshot. Did the customer also send you a link or a message? Paste it here, "
               "or say no if there isn't one.")
        return _reply(turn, "xray.ask_text", say, ["No, just the screenshot"])
    say = ("Sure, let us check it before you lose anything. Please do not send more food or goods until we are sure. "
           "If the customer showed you a screenshot, upload it with the upload button next to the mic, and I will match "
           "it against the payments that really reached your account. Then paste any link or message the customer sent "
           "you, or say no if there is none. No screenshot? Just tell me the amount and the customer's name.")
    return _reply(turn, "xray.ask_image", say, ["No link or message"])


def hook(turn) -> Optional[Any]:
    """Runs before normal intent handling. Returns a reply when this turn belongs to the X-Ray flow."""
    st, text, uid = turn.st, (turn.text or "").strip(), turn.user.id
    pa = _get(uid)
    img = screens.staged(uid)
    if pa.get("type") == "xray.report":
        if YES.match(text):
            return _report(turn, pa)
        if NO.match(text):
            _set(uid, None)
            return _reply(turn, "xray.report", "Okay, I have not reported it. Do not hand over the goods until the "
                                               "money shows in your account.", ["Any failed payments?"])
        _set(uid, None)
        return None
    if pa.get("type") == "xray.appeal":
        if YES.match(text):
            _set(uid, None)
            return _appeal(turn, pa["sc"])
        if NO.match(text):
            _set(uid, None)
            return _reply(turn, "xray.appeal", "Okay, no ticket raised. Please do not hand over the goods until the money "
                                               "shows in your account.", ["Any failed payments?"])
        _set(uid, None)
    m = _SC.search(text)
    if APPEAL.search(text) and (m or re.search(r"screen ?shot|this payment|this one|it\b", text, re.I)):
        row = turn.db.get(screens.ScreenCheckRow, f"SC-{m.group(1)}") if m else screens.latest(turn.db, uid)
        if row and row.user_id == uid:
            if row.case_id:
                return _reply(turn, "xray.appeal", f"Complaint {row.case_id} already tracks screenshot {row.id}. You will "
                                                   f"hear back within {screens.REVIEW_PROMISE}.", [f"What is the status of {row.case_id}?"])
            amt = screens._num((row.fields or {}).get("amount"))
            _set(uid, {"type": "xray.appeal", "sc": row.id})
            say = (f"Shall I raise a ticket for screenshot {row.id}" + (f", {_r(amt)}" if amt else "") +
                   f", match confidence {row.score} percent, and send it to the Fraud Prevention Officer's scrutiny desk? "
                   f"They check it with the customer's bank and reply within {screens.REVIEW_PROMISE}. Say yes or no.")
            return _reply(turn, "xray.appeal", say, ["Yes, raise the ticket", "No"], options=["yes", "no"])
    if UPLOADED.search(text) and not URL.search(text):
        return _ask(turn, bool(img))
    if pa.get("type") == "xray.wait":
        if NO.match(text):
            if not img:
                return _reply(turn, "xray.ask_image", "Please upload the screenshot first, with the upload button "
                                                      "next to the mic.", ["No link or message"])
            return run(turn, img, "")
        if _starts(text) and not URL.search(text) and len(text) < 600:
            return _ask(turn, bool(img))
        if not img and not URL.search(text):
            from .intents import classify
            if classify(text, has_pending=False) not in ("unknown", "trust.scan", "smalltalk", "chat", "confirm.yes", "confirm.no"):
                _set(uid, None)  # she moved on to another question: answer that normally
                return None
        if URL.search(text) or len(text) >= 18:
            return run(turn, img, text)
        _set(uid, None)
        return None
    if _starts(text) and not URL.search(text) and len(text) < 600:
        return _ask(turn, bool(img))
    return None


def run(turn, image: Optional[str], text: str):
    db, user, st = turn.db, turn.user, turn.st
    _set(user.id, None)
    parts: list[XrayPart] = []
    shot: Optional[dict[str, Any]] = None
    if image:
        screens.unstage(user.id)
        try:
            shot = screens.check(db, user, image=image, request_id=turn.request_id)
        except ValueError:
            shot = None
    # --- link(s): where they really go
    urls = [u.rstrip(").,;") for u in URL.findall(text or "")][:3]
    links = [expand(u) for u in urls]
    finals = " ".join(l["final"] for l in links if l["final"] != l["url"])
    scan = scan_text(((text or "") + ("\n" + finals if finals else "")).strip(), kind=None) if text else None

    # --- screenshot part
    s_score: Optional[int] = None
    if shot and not shot.get("need_typed"):
        s_score = shot["score"]
        v = {"genuine": "ok", "review": "warn", "fake": "bad"}[shot["band"]]
        title = {"genuine": "Screenshot: the money reached you", "review": "Screenshot: not in your account yet",
                 "fake": "Screenshot: does not add up"}[shot["band"]]
        parts.append(XrayPart(kind="screenshot", verdict=v, title=title, score=s_score,
                              lines=(shot["bad"] + shot["good"] + shot.get("notes", []))[:4]))
    elif image:
        parts.append(XrayPart(kind="screenshot", verdict="unknown", title="Screenshot: could not be read right now",
                              lines=["Type the UTR and amount in Scam X-Ray to check it against your account."]))
    # --- message part
    risk = scan.score if scan else 0
    if scan:
        v = {"safe": "ok", "caution": "warn", "danger": "bad"}[scan.verdict]
        parts.append(XrayPart(kind="message", verdict=v, title=f"Message: {scan.headline}", score=100 - risk,
                              lines=[f.label if hasattr(f, "label") else str(f) for f in scan.flags][:4] or ["No warning signs found."]))
    # --- link part
    for l in links:
        h0, h1 = _host(l["url"]), _host(l["final"])
        lines = [f"Opens: {l['final'][:90]}" if l["hops"] else f"Address: {l['url'][:90]}"]
        if l.get("blocked"):
            lines.append("Points inside a private network. Blocked.")
        bad_link = scan is not None and any(getattr(f, "id", "") == "bad_link" or "link" in (getattr(f, "label", "") or "").lower()
                                            for f in scan.flags)
        if l["hops"]:
            lines.insert(0, f"Short link {h0} hides the real address: it goes to {h1}.")
        parts.append(XrayPart(kind="link", verdict="bad" if (bad_link or l.get("blocked")) else "warn" if l["hops"] else "ok",
                              title=f"Link: {'goes to ' + h1 if l['hops'] else h0}", lines=lines[:3]))

    # --- one answer
    if s_score is not None:
        score = s_score
        if scan and scan.verdict == "danger":
            score = min(score, 30) if shot["band"] != "genuine" else score
        elif scan and scan.verdict == "caution":
            score = max(3, score - 12) if shot["band"] != "genuine" else score
    else:
        score = max(3, min(97, 100 - risk)) if scan else 50
    band = "genuine" if score >= screens.GENUINE_AT else "review" if score >= screens.REVIEW_AT else "fake"
    case_id = shot.get("case_id") if shot else None
    msg_bad = bool(scan and scan.verdict == "danger")

    if band == "review" and not case_id:
        c, _ = create_case(db, user, txn_id=None, category="screenshot", channel="chat" if turn.channel != "voice" else "voice",
                           description=f"Scam X-Ray: match confidence {score}%. " + (text or "")[:200],
                           request_id=turn.request_id)
        add_event(db, c, actor="system", status="in_review", title="Sent to the scrutiny desk",
                  detail=f"Fraud Prevention Officer checks it and replies within {screens.REVIEW_PROMISE}.")
        c.status = "in_review"
        case_id = c.id
    audit.record(db, actor=user.id, action="xray.checked", entity="xray", entity_id=(shot or {}).get("id") or "text",
                 details={"score": score, "band": band, "parts": [p.kind for p in parts], "case_id": case_id},
                 request_id=turn.request_id)
    db.commit()

    bits = [f"Match confidence {score} percent."]
    if s_score is not None:
        bits.append({"genuine": f"The screenshot matches your account: {shot['good'][0] if shot['good'] else 'the money reached you.'}",
                     "review": "The payment in the screenshot is not in your account yet.",
                     "fake": f"The screenshot does not add up. {shot['bad'][0] if shot['bad'] else ''}"}[shot["band"]].strip())
    if scan:
        bits.append("The message looks normal." if scan.verdict == "safe" else
                    (f"The message has the signs of a scam ({scan.pattern.lower()}): never send goods or share a PIN or OTP on its word."
                     if scan.pattern else "The message has the signs of a scam: never send goods or share a PIN or OTP on its word.") if msg_bad else
                    f"The message has warning signs: {scan.headline.rstrip('.')}.")
    for l in links:
        if l["hops"]:
            bits.append(f"The short link really goes to {_host(l['final'])}.")
    if band == "genuine":
        bits.append("You can hand over the goods." + (" But do not send any money back or share any code, "
                                                      "whatever the message says." if msg_bad else ""))
    elif band == "review":
        bits.append(f"I am not sure, so please do not hand over more goods yet. I raised complaint {case_id} and sent it "
                    f"to our Fraud Prevention Officer, who checks the reference with the customer's bank. You will hear back "
                    f"within {screens.REVIEW_PROMISE}. If the customer's money was taken but never reached you, RBI rules make "
                    f"their bank return it to them within one day, and pay them 100 rupees for every day of delay, so ask "
                    f"them to check their account and pay you again. If it turns out to be fraud, we report it on 1930 "
                    f"inside the golden hour and freeze their account.")
    elif case_id:
        bits.append(f"Do not hand over the goods. If you already gave the food and lost money, call 1930 now: the first "
                    f"hours are the golden hour, when money can still be stopped. Complaint {case_id} is already with our "
                    f"Fraud Prevention Officer, who confirms it with the customer's bank and freezes their account if it "
                    f"is fraud. You will hear back within {screens.REVIEW_PROMISE}.")
    else:
        bits.append("Do not hand over the goods. If you already gave the food and lost money, call 1930 now: the "
                    "first hours are the golden hour, when money can still be stopped. Shall I report this customer to "
                    "our Fraud Prevention Officer, so their account can be frozen?")
        _set(user.id, {"type": "xray.report", "shot_id": (shot or {}).get("id"), "score": score,
                             "amount": (shot or {}).get("fields", {}).get("amount") if shot else None, "text": (text or "")[:300]})
    title = {"genuine": "Looks genuine", "review": "Not sure: sent for a human check", "fake": "Likely fake"}[band]
    turn.ops.append(CardOp(card=XrayCard(score=score, band=band, title=title, parts=parts, case_id=case_id,
                                         image=(shot or {}).get("image"), screen_id=(shot or {}).get("id"))))
    if band != "genuine" or msg_bad:
        from ..events import feed
        feed(f"Scam X-Ray: {title.lower()} ({score}%) · {user.name}", "warn" if band == "review" else "bad", case_id)
    say = " ".join(b for b in bits if b)
    if band == "fake" and not case_id:
        return _reply(turn, "xray.result", say, ["Yes, report it", "No"], options=["yes", "no"])
    return _reply(turn, "xray.result", say, ["What is the status of my complaint?", "Any failed payments?"])


def _r(v: Optional[float]) -> str:
    return f"{v:,.0f} rupees" if v else ""


def _appeal(turn, sc_id: str):
    row, c, again = screens.appeal(turn.db, turn.user, sc_id, channel="voice" if turn.channel == "voice" else "chat",
                                   request_id=turn.request_id)
    if again:
        say = (f"Complaint {c.id} already tracks screenshot {row.id} at the Fraud Prevention Officer's scrutiny desk. "
               f"You will hear back within {screens.REVIEW_PROMISE}.")
    else:
        say = (f"Done. I raised complaint {c.id} for screenshot {row.id} and sent it to the Fraud Prevention Officer's "
               f"scrutiny desk. They check the reference with the customer's bank and reply on this complaint within "
               f"{screens.REVIEW_PROMISE}. If it is fraud, the customer is reported on 1930 and their account is flagged "
               f"for freeze.")
    from ..schemas import CaseCard
    from ..services import case_schema
    turn.ops.append(CardOp(card=CaseCard(case=case_schema(turn.db, c))))
    return _reply(turn, "xray.appeal", say, [f"What is the status of {c.id}?"])


def _report(turn, pa: dict[str, Any]):
    db, user = turn.db, turn.user
    _set(user.id, None)
    if pa.get("shot_id"):
        return _appeal(turn, pa["shot_id"])
    amt = screens._num(pa.get("amount"))
    c, _ = create_case(db, user, txn_id=None, category="screenshot", channel="voice" if turn.channel == "voice" else "chat",
                       description=f"Likely fake payment screenshot ({pa.get('score')}% match)"
                                   + (f" for {inr(amt)}" if amt else "") + ". " + (pa.get("text") or ""),
                       request_id=turn.request_id, amount=amt)
    add_event(db, c, actor="system", status="in_review", title="Reported to the Fraud Prevention Officer",
              detail="They confirm with the payer's bank, report it on 1930 and request a freeze on the payer's account.")
    c.status = "in_review"
    if pa.get("shot_id"):
        row = db.get(screens.ScreenCheckRow, pa["shot_id"])
        if row:
            row.case_id, row.status = c.id, "in_review"
    db.commit()
    say = (f"Done. Complaint {c.id} is with our Fraud Prevention Officer. Once they confirm it, the customer is "
           f"reported on 1930 and their account is flagged for freeze. You will see the update on the complaint.")
    return _reply(turn, "xray.report", say, [f"What is the status of {c.id}?"])
