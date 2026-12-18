"""Amount parsing from free speech/text in English, romanised Hindi and romanised Kannada.

WHY hand-written: speech-to-text gives "two thousand rupees", "2k", "₹2,000", "do hazaar" or
"eradu saavira". A small deterministic parser is predictable and testable, and it means a model
never has to produce a figure.
"""
from __future__ import annotations

import re
from typing import Optional

UNITS = {
    # English
    "zero": 0, "one": 1, "a": 1, "an": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20,
    "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
    # Hindi (romanised)
    "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6, "che": 6, "chah": 6,
    "saat": 7, "aath": 8, "nau": 9, "das": 10, "bees": 20, "pachas": 50, "pachaas": 50, "dedh": 1.5, "dhai": 2.5,
    "sawa": 1.25, "dhaai": 2.5,
    # Kannada (romanised)
    "ondu": 1, "eradu": 2, "mooru": 3, "nalku": 4, "naalku": 4, "aidu": 5, "aaru": 6, "elu": 7, "entu": 8,
    "ombattu": 9, "hattu": 10, "ippattu": 20, "aivattu": 50, "ayvattu": 50,
}
MULTIPLIERS = {
    "hundred": 100, "sau": 100, "nooru": 100, "noor": 100, "nuru": 100,
    "thousand": 1000, "k": 1000, "hazaar": 1000, "hazar": 1000, "hajar": 1000, "hajaar": 1000,
    "saavira": 1000, "savira": 1000, "saavra": 1000,
    "lakh": 100000, "lac": 100000, "lakhs": 100000, "laksha": 100000, "lakha": 100000,
}
# Kannada compound forms: "eradu saavirada", "aidu nooru" are covered; also "nalku saavirada".
_SUFFIXES = ("ada", "a", "u")

_NUM_RE = re.compile(
    r"(?:₹|rs\.?|inr|rupees?|rupaye|rupaiye)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|hazaar|hazar|lakh|lac|saavira)?\b",
    re.I)
_TXN_RE = re.compile(r"\b(?:TXN-\d{4,6}|\d{12})\b", re.I)


def _word_value(tok: str) -> Optional[float]:
    return float(UNITS[tok]) if tok in UNITS else None


def _mult_value(tok: str) -> Optional[int]:
    if tok in MULTIPLIERS:
        return MULTIPLIERS[tok]
    for suf in _SUFFIXES:  # Kannada inflections: saavirada, nooru
        if tok.endswith(suf) and tok[: -len(suf)] in MULTIPLIERS:
            return MULTIPLIERS[tok[: -len(suf)]]
    return None


_CURRENCY_WORDS = {"rupees", "rupee", "rs", "rupaye", "rupaiye", "rupay", "rupayi"}


def words_to_numbers(text: str) -> list[float]:
    """Parse runs of number words: 'two thousand five hundred' → 2500, 'do hazaar' → 2000,
    'eradu saavira' → 2000. A run counts as an amount only if it contains a multiplier
    (hundred/hazaar/...) or is followed by a currency word, so 'do you' or 'one more' never parse."""
    toks = re.findall(r"[a-z]+|\d+(?:\.\d+)?", text.lower())
    out: list[float] = []
    total = current = 0.0
    active = saw_mult = False

    def flush(currency: bool) -> None:
        nonlocal total, current, active, saw_mult
        if active and (saw_mult or currency) and (total + current) > 0:
            out.append(total + current)
        total = current = 0.0
        active = saw_mult = False

    for tok in toks:
        mult = _mult_value(tok) if tok != "k" or active else None
        unit = float(tok) if tok[0].isdigit() else _word_value(tok)
        if mult is not None:
            current = (current or 1.0) * mult
            if mult >= 1000:
                total += current
                current = 0.0
            active = saw_mult = True
        elif unit is not None:
            if active and current and current % 10 == 0 and current < 100 and unit < 10:
                current += unit          # "twenty five"
            elif active and current:
                flush(False)             # two separate numbers: "2 3"
                current, active = unit, True
            else:
                current, active = unit, True
        elif tok == "and" and active:
            continue
        else:
            flush(tok in _CURRENCY_WORDS)
    flush(False)
    return out


def parse_amounts(text: str) -> list[float]:
    """All amounts in the text: digit forms first (most reliable), then number words."""
    vals: list[float] = []
    for m in _NUM_RE.finditer(text):
        raw = m.group(1).replace(",", "")
        if len(raw) >= 10 and "." not in raw:
            continue  # phone numbers / UTRs are not amounts
        v = float(raw) * MULTIPLIERS.get((m.group(2) or "").lower(), 1)
        vals.append(v)
    word_text = re.sub(r"\d+(?:\.\d+)?\s*(?:k|thousand|hazaar|hazar|lakh|lac|saavira)\b", " ", text, flags=re.I)
    for v in words_to_numbers(re.sub(r"\d", " ", word_text)):
        if v not in vals:
            vals.append(v)
    return vals


def parse_amount(text: str) -> Optional[float]:
    """Best single money amount in an utterance, ignoring txn ids, times, durations and percentages."""
    t = _TXN_RE.sub(" ", text)
    t = re.sub(r"\b\d{1,2}[:.]\d{2}\s*(?:am|pm)?\b", " ", t, flags=re.I)  # clock times
    t = re.sub(r"\b\d{1,2}\s*(?:am|pm|baje)\b", " ", t, flags=re.I)
    t = re.sub(r"\b\d+(?:\.\d+)?\s*(?:%|percent|per cent|pratishat|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|"
               r"years?|ghante|ghanta|din|mahine|tingalu|dina|varsha|saal|ganTe|gante)\b", " ", t, flags=re.I)
    t = re.sub(r"\b(?:\w+\s+)?(?:minutes?|hours?|days?|weeks?|months?|years?|ghante|din|mahine)\b",
               lambda m: " " if re.match(r"^(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|"
                                         r"eighteen|twenty|thirty|ek|do|teen|char|ondu|eradu|mooru)\s", m.group(0), re.I)
               else m.group(0), t, flags=re.I)
    vals = [v for v in parse_amounts(t) if v > 0]
    if not vals:
        return None
    # prefer amounts explicitly tagged as money
    tagged = re.search(r"(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:rupees?|rs\b|rupaye)", t, re.I)
    if tagged:
        return float((tagged.group(1) or tagged.group(2)).replace(",", ""))
    return max(vals) if len(vals) > 1 and max(vals) >= 100 else vals[0]


def parse_tenure_months(text: str) -> Optional[int]:
    t = text.lower()
    m = re.search(r"(\d+)\s*(?:months?|mahine|maheene|tingalu|mo\b)", t)
    if m:
        return int(m.group(1))
    m = re.search(r"(\d+)\s*(?:years?|saal|varsha|yrs?)", t)
    if m:
        return int(m.group(1)) * 12
    for word, n in (("six", 6), ("nine", 9), ("twelve", 12), ("eighteen", 18), ("twenty four", 24),
                    ("thirty six", 36), ("one year", 12), ("two years", 24), ("ek saal", 12), ("do saal", 24),
                    ("che mahine", 6), ("chhe mahine", 6), ("aaru tingalu", 6), ("ondu varsha", 12)):
        if word in t:
            return n
    return None


def parse_percent(text: str) -> Optional[float]:
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|pratishat|pratishata)", text, re.I)
    if m:
        return float(m.group(1))
    m = re.search(r"\b(one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|paanch|das|ondu|eradu|aidu|hattu)"
                  r"\s+(?:percent|per cent|pratishat)", text, re.I)
    if m:
        return float(UNITS[m.group(1).lower()])
    return None
