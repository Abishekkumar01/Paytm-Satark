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
    r"|\b(check|verify|look at|x-?ray)\b.{0,30}\bscreenshot\b|\buploading\b.{0,30}\bscreenshot\b", re.I)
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
    say = ("Sure, let us check it together. Upload the customer's screenshot with the upload button next to the mic. "
           "Then paste any link or message they sent you, or say no.")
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
    if UPLOADED.search(text) and not URL.search(text):
        return _ask(turn, bool(img))
    if pa.get("type") == "xray.wait":
        if NO.match(text):
            if not img:
                return _reply(turn, "xray.ask_image", "Please upload the screenshot first, with the upload button "
                                                      "next to the mic.", ["No link or message"])
            return run(turn, img, "")
        if START.search(text) and not URL.search(text) and len(text) < 140:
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
    if START.search(text) and not URL.search(text) and len(text) < 160:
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
                              lines=(shot["good"] + shot["bad"])[:4]))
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
                    f"The message is a known scam pattern: {scan.headline.rstrip('.')}." if msg_bad else
                    f"The message has warning signs: {scan.headline.rstrip('.')}.")
    for l in links:
        if l["hops"]:
            bits.append(f"The short link really goes to {_host(l['final'])}.")
    if band == "genuine":
        bits.append("You can hand over the goods." + (" But do not send any money back or share any code, "
                                                      "whatever the message says." if msg_bad else ""))
    elif band == "review":
        bits.append(f"I am not sure, so please do not hand over the goods yet. I raised complaint {case_id} and sent it "
                    f"to our Fraud Prevention Officer. You will hear back within {screens.REVIEW_PROMISE}, and if it is "
                    f"fraud we act inside the golden hour.")
    else:
        bits.append("Do not hand over the goods. Shall I report this customer to our Fraud Prevention Officer, so "
                    "their account can be frozen?")
        _set(user.id, {"type": "xray.report", "shot_id": (shot or {}).get("id"), "score": score,
                             "amount": (shot or {}).get("fields", {}).get("amount") if shot else None, "text": (text or "")[:300]})
    title = {"genuine": "Looks genuine", "review": "Not sure: sent for a human check", "fake": "Likely fake"}[band]
    turn.ops.append(CardOp(card=XrayCard(score=score, band=band, title=title, parts=parts, case_id=case_id,
                                         image=(shot or {}).get("image"))))
    if band != "genuine" or msg_bad:
        from ..events import feed
        feed(f"Scam X-Ray: {title.lower()} ({score}%) · {user.name}", "warn" if band == "review" else "bad", case_id)
    say = " ".join(b for b in bits if b)
    if band == "fake":
        return _reply(turn, "xray.result", say, ["Yes, report it", "No"], options=["yes", "no"])
    return _reply(turn, "xray.result", say, ["What is the status of my complaint?", "Any failed payments?"])


def _report(turn, pa: dict[str, Any]):
    db, user = turn.db, turn.user
    _set(user.id, None)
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
