"""Kannada for Meera: what she shows (colloquial Bengaluru Kannada in Kannada script) and what she says aloud
(the same sentence in Roman letters, because the voice model reads Roman letters well and Kannada script not at all:
measured 19 Dec 2026, a Kannada-script line ran the voice model to its token limit with no audio).

Style: the way a Bengaluru shopkeeper talks, not the way a textbook writes. Everyday English loanwords stay English
(payment, account, complaint, refund, UPI, OTP, PIN, Soundbox, screenshot, loan, EMI, insurance). Amounts, case numbers
and names stay as they are. Short sentences. Warm and respectful ("neevu", "-ri", "avre").
"""
from __future__ import annotations

import re
from collections import OrderedDict
from typing import Optional

from ..ai.llm import get_llm

_KN = re.compile(r"[\u0C80-\u0CFF]")

STYLE = """You turn an assistant's English reply into everyday spoken Bengaluru Kannada, the way a friendly shop-owner
talks to another, never bookish or formal written Kannada.

Rules:
- Colloquial verb endings: barutte (not baruttade), maadtini (not maaduttene), maadbedi, kodbedi, aytu, ide, illa, beku, beda.
- Warm, respectful: neevu / nimma, "-ri" softeners (heli-ri, nodi-ri) now and then, "avre" after a name (Anjali avre).
- Keep these English words in English: payment, account, complaint, refund, bank, UPI, QR, OTP, PIN, Soundbox, screenshot,
  loan, EMI, insurance, KYC, balance, transaction, cashback, app, link, message, number, status, desk, case, team, report.
- Money is "duddu". Fraud/cheating is "mosa". Today ivattu, tomorrow naale, yesterday ninne, two days eradu dina.
- Never use: hindirugu (say vaapas barutte), aatanka (say chinte), neevugala, kshamisi (say sorry), dhanyavaadagalu at
  the start (say thanks or dhanyavaada only at the end).
- Keep amounts (₹680), case ids (BH-1043), names, phone numbers like 1930 exactly as written.
- Same meaning, same length or shorter. Keep the question at the end if there is one.

Reply with JSON only: {"kn": "<Kannada script>", "roman": "<the same Kannada in simple Roman letters for an English voice to read aloud>"}
In "roman": write Kannada words phonetically (nimma duddu naale-olage vaapas barutte), keep English loanwords in normal
English spelling, write amounts as words in English ("six hundred and eighty rupees"), spell case ids as letters and
digits ("B H ten forty three"), and use commas for natural pauses."""

SHOTS = [
    ("Your money will be back by tomorrow, don't worry.",
     {"kn": "ನಿಮ್ಮ ದುಡ್ಡು ನಾಳೆಯೊಳಗೆ ವಾಪಸ್ ಬರುತ್ತೆ, ಚಿಂತೆ ಮಾಡ್ಬೇಡಿ.",
      "roman": "Nimma duddu naale-olage vaapas barutte, chinte maadbedi."}),
    ("Done. Your complaint number is BH-1043. The bank must reply within two days. Shall I show you your rights?",
     {"kn": "ಆಯ್ತು. ನಿಮ್ಮ complaint number BH-1043. ಬ್ಯಾಂಕ್ ಎರಡು ದಿನದೊಳಗೆ ಉತ್ತರ ಕೊಡ್ಬೇಕು. ನಿಮ್ಮ ಹಕ್ಕುಗಳನ್ನ ತೋರಿಸ್ಲಾ?",
      "roman": "Aaytu. Nimma complaint number, B H ten forty three. Bank eradu dina-dolage uttara kodbeku. Nimma hakkugalanna torisla?"}),
    ("No Anjali ji, ₹500 from Ramesh has not reached your account. A screenshot is not proof. Do not hand over the goods.",
     {"kn": "ಇಲ್ಲ ಅಂಜಲಿ ಅವ್ರೆ, ರಮೇಶ್ ಕಡೆಯಿಂದ ₹500 ನಿಮ್ಮ account ಗೆ ಇನ್ನೂ ಬಂದಿಲ್ಲ. Screenshot ನಂಬ್ಬೇಡಿ. ಸಾಮಾನು ಕೊಡ್ಬೇಡಿ.",
      "roman": "Illa Anjali avre, Ramesh kadeyinda five hundred rupees nimma account ge innu bandilla. Screenshot nambbedi. Saamaanu kodbedi."}),
]

_CACHE: "OrderedDict[str, tuple[str, str]]" = OrderedDict()

# Instant lines (no model call) for the phrases Meera says most.
FIXED = {
    "Okay.": ("ಸರಿ.", "Sari."),
    "No problem, Anjali ji.": ("ಪರವಾಗಿಲ್ಲ ಅಂಜಲಿ ಅವ್ರೆ.", "Paravaagilla Anjali avre."),
}


def has_kannada(text: str) -> bool:
    return bool(_KN.search(text or ""))


def localize(say: str, draft_kn: Optional[str] = None) -> Optional[tuple[str, str]]:
    """English reply -> (Kannada script for the screen, Roman Kannada for the voice). None when the model is unavailable."""
    say = (say or "").strip()
    if not say:
        return None
    if say in FIXED:
        return FIXED[say]
    key = say + "\x00" + (draft_kn or "")
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]
    msgs = [{"role": "system", "content": STYLE}]
    import json as _json
    for en, out in SHOTS:
        msgs += [{"role": "user", "content": en}, {"role": "assistant", "content": _json.dumps(out, ensure_ascii=False)}]
    user = say if not draft_kn else f"{say}\n(A rough Kannada draft you may improve: {draft_kn})"
    msgs.append({"role": "user", "content": user})
    out = get_llm().chat(msgs, max_tokens=500, timeout=8.0)
    if not out:
        return None
    m = re.search(r"\{.*\}", out, re.S)
    try:
        val = _json.loads(m.group(0)) if m else None
    except ValueError:
        val = None
    if not isinstance(val, dict):
        return None
    kn, roman = str(val.get("kn") or "").strip(), str(val.get("roman") or "").strip()
    if not has_kannada(kn) or not roman or has_kannada(roman):
        return None
    _CACHE[key] = (kn, roman)
    while len(_CACHE) > 400:
        _CACHE.popitem(last=False)
    return kn, roman


def to_kannada(reply):
    """Rewrite a BrainReply for Kannada: Kannada script on screen, Roman Kannada spoken. Falls back to the hand-written
    Kannada display (or English) when the model is not reachable, so a reply is never lost."""
    if not reply or not reply.say:
        return reply
    draft = reply.display if has_kannada(reply.display or "") else None
    got = localize(reply.say, draft)
    if not got:
        return reply
    kn, roman = got
    reply.display = kn
    reply.say = roman
    if reply.data:
        reply.data.display = kn
    return reply
