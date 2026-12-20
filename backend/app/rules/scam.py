"""Scam X-Ray: explainable, rules-first scam detection for SMS, UPI collect requests, links and call scripts.

WHY rules first (and an LLM only as an optional one-line rewording):
- Explainable: every flag names the rule that fired and says, in plain words, why it matters. A
  micro-merchant can see *exactly* which words made us worried instead of trusting a black box.
- Highlightable: each flag carries exact [start, end) character spans into the ORIGINAL text, so the
  UI can underline "Enter UPI PIN to receive" right inside the message.
- Works offline: no network, no model, deterministic and testable. The verdict and the flags are
  never changed by the LLM; at most it adds `ai_summary`.
- Negation-aware: bank SMS that warn "Never share your OTP" are not mistaken for OTP requests.

Rules cover English, romanised Hindi/Kannada, Devanagari and Kannada script where it is easy.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Callable, Iterable, Optional

from ..config import APP_NAME  # noqa: F401  (product name; advice deliberately says "Paytm")
from ..schemas import ScanFlag, ScanResult
from ..util import make_id, receipt

Span = tuple[int, int]

# ------------------------------------------------------------------ samples
SAMPLES: list[dict] = [
    {
        "id": "s_pin_receive",
        "label": "Refund collect request asking for PIN",
        "kind": "upi_request",
        "text": ("PAYTM-KYC-HELPDESK has sent you a collect request of Rs 4,999. "
                 "Enter UPI PIN to receive refund of Rs 4,999 for your cancelled order. "
                 "Approve within 10 minutes or the refund will lapse."),
    },
    {
        "id": "s_kyc_sms",
        "label": "KYC expiry SMS with a link",
        "kind": "sms",
        "text": ("Dear customer your Paytm KYC will expire today, account will be blocked within 24 hours. "
                 "Update KYC at http://paytm-kyc.xyz/upd or call 9876543210 immediately."),
    },
    {
        "id": "s_wrong_transfer",
        "label": "\"Sent by mistake, please return\" call",
        "kind": "call_script",
        "text": ("Hello madam, maine galti se aapko Rs 2000 bhej diye, by mistake ho gaya. "
                 "Please return kar do. Maine collect request bheja hai, bas approve karke UPI PIN daal do. "
                 "Jaldi karo, mera beta hospital mein hai."),
    },
    {
        "id": "s_safe",
        "label": "Normal bank credit SMS",
        "kind": "sms",
        "text": ("Rs 450.00 credited to your a/c XX1234 by UPI ref 412345678901 from RAVI K. "
                 "Avl bal Rs 12,340.50 -Bank"),
    },
]

# ------------------------------------------------------------------ helpers
_F = re.IGNORECASE | re.UNICODE


def _rx(*patterns: str) -> list[re.Pattern]:
    return [re.compile(p, _F) for p in patterns]


# Negation cues: English, romanised Hindi/Kannada, Devanagari, Kannada script.
_NEG = re.compile(
    r"\b(?:never|not|don'?t|do\s+not|dont|won'?t|no\s+one|nobody|kabhi|mat|nahi|nahin|na\s+karein|"
    r"beda|bedi|helabedi|madbedi)\b"
    r"|(?:^|\s)(?:न|ना|मत)(?=\s|$)|नहीं|कभी|ಬೇಡ|ಎಂದಿಗೂ|ಬೇಡಿ",
    _F,
)
_SENT_BREAK = re.compile(r"[.!?।\n]")


def _negated(text: str, start: int, end: int, window: int = 40) -> bool:
    """True when a negation cue sits in the match itself or a few words before it (same sentence)."""
    before = text[max(0, start - window):start]
    parts = _SENT_BREAK.split(before)
    before = parts[-1] if parts else before
    return bool(_NEG.search(before) or _NEG.search(text[start:end]))


def _merge(spans: Iterable[Span]) -> list[Span]:
    out: list[list[int]] = []
    for s, e in sorted(spans):
        if e <= s:
            continue
        if out and s <= out[-1][1]:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return [(s, e) for s, e in out]


# ------------------------------------------------------------------ links
_URL_RE = re.compile(
    r"(?:https?://|www\.)[^\s<>\"']+"
    r"|\b[a-z0-9][a-z0-9\-]*(?:\.[a-z0-9\-]+)*\.(?:com|in|net|org|xyz|top|click|info|link|co|io|me|ly|"
    r"site|online|live|app|buzz|icu|gq|tk|ml|cf|ga|cyou|sbs|rest|shop|store|cc|at|gd)\b(?:/[^\s<>\"']*)?",
    _F,
)
_SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "goo.gl", "cutt.ly", "is.gd", "rb.gy", "shorturl.at",
               "tiny.cc", "ow.ly", "t.ly", "s.id", "rebrand.ly", "v.gd", "shorte.st"}
_BAD_TLDS = {"xyz", "top", "click", "info", "link", "site", "online", "live", "buzz", "icu", "gq", "tk",
             "ml", "cf", "ga", "cyou", "sbs", "rest"}
_BRANDS = ["paytm", "sbi", "hdfc", "icici", "axis", "phonepe", "gpay", "googlepay", "npci", "rbi",
           "bhim", "kotak", "upi", "canara", "aadhaar", "uidai"]
_OFFICIAL = {"paytm.com", "paytm.me", "paytm.in", "paytmbank.com", "paytmmoney.com", "sbi.co.in", "onlinesbi.sbi", "sbi",
             "hdfcbank.com", "icicibank.com", "axisbank.com", "phonepe.com", "npci.org.in", "rbi.org.in",
             "bhimupi.org.in", "kotak.com", "canarabank.com", "uidai.gov.in", "gov.in", "google.com"}
_HOMOGLYPH = str.maketrans({"0": "o", "1": "l", "3": "e", "5": "s", "@": "a"})


def _host(url: str) -> str:
    h = re.sub(r"^(?:https?://)", "", url.strip(), flags=re.I)
    h = re.split(r"[/?#:]", h, 1)[0].lower().rstrip(".,;)!")
    return h[4:] if h.startswith("www.") else h


def _lev(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def _is_official(host: str) -> bool:
    return any(host == d or host.endswith("." + d) for d in _OFFICIAL)


def link_risk(host: str) -> Optional[str]:
    """Reason a host looks risky (shortener / bad TLD / brand lookalike), or None."""
    if not host:
        return None
    if host in _SHORTENERS:
        return "link shortener hides the real address"
    tld = host.rsplit(".", 1)[-1]
    if tld in _BAD_TLDS:
        return f"unusual .{tld} web address"
    if _is_official(host):
        return None
    labels = host.split(".")
    body = labels[:-1] if len(labels) > 1 else labels
    for tok in re.split(r"[.\-_]", ".".join(body)):
        if not tok:
            continue
        norm = tok.replace("rn", "m").replace("vv", "w").translate(_HOMOGLYPH)
        for brand in _BRANDS:
            if brand in tok or brand in norm:
                return f"pretends to be {brand}"
            if len(brand) >= 5 and len(tok) >= 4:
                d = min(_lev(tok, brand), _lev(norm, brand))
                if 0 < d <= (2 if len(brand) >= 7 else 1):
                    return f"lookalike of {brand}"
    return None


def _find_links(text: str) -> list[Span]:
    return [m.span() for m in _URL_RE.finditer(text)]


def _find_bad_links(text: str) -> list[Span]:
    return [m.span() for m in _URL_RE.finditer(text) if link_risk(_host(m.group(0)))]


# ------------------------------------------------------------------ rule set
@dataclass(frozen=True)
class Pattern:
    id: str
    label: str
    explanation: str
    severity: str  # low | medium | high
    weight: int
    regexes: list[re.Pattern] = field(default_factory=list)
    negatable: bool = False
    finder: Optional[Callable[[str], list[Span]]] = None
    kinds: Optional[frozenset[str]] = None  # only applies to these input kinds

    def find(self, text: str, kind: Optional[str] = None) -> list[Span]:
        if self.kinds is not None and kind not in self.kinds:
            return []
        spans: list[Span] = []
        for rx in self.regexes:
            for m in rx.finditer(text):
                s, e = m.span()
                if e <= s:
                    continue
                if self.negatable and _negated(text, s, e):
                    continue
                spans.append((s, e))
        if self.finder:
            spans.extend(self.finder(text))
        return _merge(spans)


_PHONE = r"(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}\b"
_W = r"(?:[\w']+\W+)"  # one word + separator

PATTERNS: list[Pattern] = [
    Pattern(
        "pin_to_receive", "PIN asked to RECEIVE money",
        "Receiving money never needs your PIN. Entering your PIN always sends money out of your account.",
        "high", 45,
        _rx(rf"\b(?:enter|type|put|use|daal\w*|dalo|daalo|dalein|haaki|hako)\W+{_W}{{0,3}}?(?:upi\s*)?m?-?pin\b"
            rf"[^.\n]{{0,40}}?\b(?:to\s+)?(?:receive|get|claim|accept|credit\w*)\b",
            r"\b(?:upi\s*)?m?pin\b[^.\n]{0,30}?\b(?:to\s+receive|paisa\s+(?:milega|aayega|aa\s+jayega)|"
            r"receive\s+(?:the\s+)?(?:money|refund|payment|cashback|amount)|hana\s+bar\w*)",
            r"\bto\s+(?:receive|get|claim)\b[^.\n]{0,40}?\b(?:enter|type|put)\b[^.\n]{0,15}?\bpin\b",
            r"(?:पैसे|रुपये|राशि)?\s*(?:पाने|प्राप्त\s*करने)[^\n।]{0,20}?पिन",
            r"ಹಣ[^\n]{0,20}?(?:ಪಡೆಯಲು|ಸ್ವೀಕರಿಸಲು)[^\n]{0,20}?ಪಿನ್"),
        negatable=True,
    ),
    Pattern(
        "pin_otp_request", "Asks for your PIN or OTP",
        "No bank, Paytm or officer will ever ask for your PIN or OTP. Anyone who asks is trying to take your money.",
        "high", 35,
        _rx(rf"\b(?:share|tell|send|give|provide|forward|read\s+out|say|bolo)\W+{_W}{{0,3}}?"
            r"(?:upi\s*)?(?:m-?pin|pin|otp|cvv|one[\s\-]time\s+password)\b",
            rf"\b(?:upi\s*)?(?:m-?pin|pin|otp|cvv)\b\W+{_W}{{0,3}}?(?:batao|bataiye|bata\s*do|bata\s*dijiye|"
            r"bhejo|bhej\s*do|bhejiye|share\s*karo|share\s*kar\s*do|daal\s*do|daalo|dalo|heli|helu|kodi|kalsi|"
            r"kalisi|haaki|send\s*karo)\b",
            r"(?:पिन|ओटीपी|ओ\.टी\.पी\.?)[^।\n]{0,25}?(?:बताएं|बताइए|बताओ|बता\s*दें|बता\s*दो|भेजें|भेजो|शेयर\s*करें|दर्ज\s*करें|डालें)",
            r"(?:ಪಿನ್|ಒಟಿಪಿ)[^\n]{0,20}?(?:ಹೇಳಿ|ಕಳುಹಿಸಿ|ನೀಡಿ|ಹಾಕಿ|ಕೊಡಿ)"),
        negatable=True,
    ),
    Pattern(
        "collect_receive", "Collect request that talks about receiving",
        "A collect request TAKES money from you. If it says refund, prize or cashback, it is a trick.",
        "high", 40,
        _rx(r"\b(?:receive|refund\w*|cashback|reward|prize|won|lottery|bonus|credit)\b"),
        kinds=frozenset({"upi_request"}),
    ),
    Pattern(
        "pay_to_receive", "Asks you to pay or approve to get money",
        "You never have to pay or approve a request to receive money. Real refunds and prizes come on their own.",
        "high", 40,
        _rx(r"\bpay\s+(?:rs\.?|₹|inr)?\s?[\d,]+(?:\.\d+)?\s+(?:to|and|for)\s+(?:receive|get|claim|unlock|release)",
            r"\b(?:processing|registration|delivery|clearance|release|gst|tax)\s+(?:fee|charge|charges|amount)\b"
            r"[^.\n]{0,40}?\b(?:receive|claim|release|prize|refund|reward|loan)",
            r"\b(?:approve|accept)\s+(?:the\s+|this\s+|my\s+)?(?:collect\s+|payment\s+|upi\s+)?request\s+"
            r"(?:to|and)\s+(?:receive|get|claim)",
            r"\b(?:paisa|paise|refund)\s+(?:paane|lene)\s+ke\s+liye\s+(?:pay|approve|pin)",
            r"\bhana\s+(?:padeyalu|barabekadare)\s+(?:pay|approve)"),
        negatable=True,
    ),
    Pattern(
        "qr_to_receive", "Scan QR to receive money",
        "Scanning a QR code is only for paying. Nobody sends you money by asking you to scan their QR.",
        "high", 40,
        _rx(r"\bscan\b[^.\n]{0,30}?\b(?:qr|code)\b[^.\n]{0,30}?\b(?:receive|get|claim|credit|refund|cashback|prize)",
            r"\bqr\b[^.\n]{0,30}?\bscan\s*kar\w*\b[^.\n]{0,30}?\b(?:paisa|paise|refund|milega|aayega)",
            r"क्यूआर[^\n।]{0,30}?(?:पैसे|राशि)\s*(?:पाएं|मिलेंगे)"),
        negatable=True,
    ),
    Pattern(
        "screen_share", "Asks you to install a screen-sharing app",
        "Apps like AnyDesk or TeamViewer let a stranger see and control your phone, including your bank app.",
        "high", 40,
        _rx(r"\b(?:any\s?desk|team\s?viewer|quick\s?support|rust\s?desk|air\s?droid|ammyy|ultraviewer|"
            r"screen\s*shar\w*|share\s+(?:your\s+)?screen)\b"),
        negatable=True,
    ),
    Pattern(
        "digital_arrest", "Police / CBI / customs threat",
        "Police, CBI or customs never arrest anyone over a phone or video call, and never ask for money to close a case.",
        "high", 45,
        _rx(r"\bdigital(?:ly)?\s+arrest\w*",
            r"\barrest\s+warrant\b",
            r"\b(?:cbi|ncb|narcotics|customs|crime\s+branch|cyber\s+cell|mumbai\s+police|ed\s+officer)\b"
            r"[^.\n]{0,60}?\b(?:parcel|drugs?|case|arrest\w*|fir|seized|illegal|warrant|investigation)",
            r"\bparcel\b[^.\n]{0,50}?\b(?:drugs?|illegal|seized|passports?|contraband|mdma)",
            r"\bmoney\s+laundering\b",
            r"डिजिटल\s*अरेस्ट|गिरफ्तार"),
    ),
    Pattern(
        "electricity", "Electricity cut threat",
        "Power companies do not cut your line tonight over SMS. Pay bills only in the official app or office.",
        "high", 35,
        _rx(r"\b(?:bijli|electricity|power|light|eb|bescom|msedcl)\b[^.\n]{0,60}?"
            r"\b(?:disconnect\w*|cut|kat|kaat|katega|kategi|band|off)\b",
            r"\b(?:disconnected|disconnection)\b[^.\n]{0,40}?\b(?:tonight|today|9[:.]?30|electricity|bijli)",
            r"\belectricity\s+(?:officer|department|office)\b",
            r"\b(?:previous|last)\s+month\s+bill\s+(?:was\s+)?not\s+update\w*",
            r"बिजली[^\n।]{0,40}?(?:कट|काट|बंद)",
            r"ವಿದ್ಯುತ್[^\n]{0,40}?(?:ಕಡಿತ|ಸ್ಥಗಿತ)"),
    ),
    Pattern(
        "wrong_transfer", "\"Sent by mistake, please return\"",
        "Someone says they sent money by mistake. Check your real balance first — often no money came, "
        "and the 'return' request takes your money.",
        "medium", 30,
        _rx(r"\bgal(?:a)?ti\s+se\b", r"\bby\s+mistake\b", r"\bwrongly\s+(?:sent|transferred|credited)\b",
            r"\bsent\s+(?:to\s+you\s+)?(?:by\s+)?(?:mistake|wrongly|accidentally)\b",
            r"\bwapa?s\s+(?:bhej|kar|de)\w*(?:\s+do)?\b", r"\bplease\s+return\b",
            r"\breturn\s+(?:the|my)\s+(?:money|amount|payment)\b", r"\bpaisa\s+wapa?s\b",
            r"गलती\s*से|वापस\s*(?:भेज|कर)", r"ತಪ್ಪಾಗಿ|ಹಿಂದಿರುಗಿಸಿ|\btappagi\b"),
    ),
    Pattern(
        "refund_collect", "Refund or cashback through a request",
        "Real refunds come straight to your account. They never need you to approve a request or enter a PIN.",
        "high", 35,
        # Lookaheads keep the highlight on the keywords, not the whole sentence between them.
        _rx(r"\b(?:refund|cashback|reversal|reimbursement)\b(?=[^\n]{0,80}?\b(?:collect\s+request|payment\s+request|"
            r"approve|accept\s+(?:the\s+)?request)\b)",
            r"\b(?:collect\s+request|payment\s+request|approve)\b(?=[^\n]{0,80}?\b(?:refund|cashback|reversal)\b)"),
    ),
    Pattern(
        "lottery", "Prize, lottery or too-good offer",
        "You cannot win a lottery or prize you never entered. These messages end with asking you to pay a 'fee'.",
        "medium", 25,
        _rx(r"\b(?:lottery|jackpot|kbc|kaun\s+banega|inaam|lucky\s+(?:draw|winner|customer)|bumper\s+(?:prize|offer)|"
            r"prize\s+money)\b",
            r"\byou(?:'ve|\s+have)?\s+won\b", r"\bcongratulations?\b[^.\n]{0,40}?\b(?:won|winner|selected|prize)",
            r"इनाम|लॉटरी|ಬಹುಮಾನ|ಲಾಟರಿ"),
    ),
    Pattern(
        "job_task", "Easy-money job or task offer",
        "'Like videos and earn' or 'part-time task' offers take small deposits and then disappear with bigger ones.",
        "medium", 30,
        _rx(r"\blike\s+(?:and|&)\s+earn\b", r"\bpart[\s\-]?time\s+(?:job|work)\b", r"\bwork\s+from\s+home\b",
            r"\b(?:earn|kamao|kamaye)\b[^.\n]{0,30}?(?:rs\.?|₹)?\s?\d{3,}[^.\n]{0,20}?\b(?:daily|per\s+day|a\s+day|roz|daily)\b",
            r"\bdaily\s+(?:rs\.?|₹)?\s?\d{3,}",
            r"\b(?:prepaid|simple|online)\s+tasks?\b", r"\bcomplete\s+(?:simple\s+)?tasks?\b",
            r"\b(?:youtube|hotel|review)\s+(?:like|rating)s?\s+(?:job|task)"),
    ),
    Pattern(
        "kyc_update", "KYC update demand",
        "KYC is never updated through an SMS link or a call. Do it only inside the official app or at the branch.",
        "medium", 20,
        _rx(r"\b(?:e-?kyc|re-?kyc|kyc|pan|aadhaa?r)\b[^.\n]{0,40}?\b(?:update\w*|verify|verification|complete|"
            r"expir\w*|suspend\w*|pending|link\s+now)\b",
            r"\b(?:update|verify|complete)\s+(?:your\s+)?(?:e-?kyc|kyc)\b",
            r"केवाईसी|ಕೆವೈಸಿ"),
    ),
    Pattern(
        "urgency", "Rush or threat",
        "Scammers rush you so you do not stop to think. Real banks give you time.",
        "medium", 20,
        _rx(r"\b(?:account|a/c|khata|wallet|card|sim|number)\b[^.\n]{0,30}?\b(?:will\s+be\s+|is\s+|has\s+been\s+)?"
            r"(?:blocked|block\s+ho\w*|suspended|deactivated|frozen|closed|band\s+ho\w*|block\s+aag\w*)",
            r"\bwithin\s+\d+\s*(?:hours?|hrs?|minutes?|mins?)\b", r"\b(?:expire|expires|expiring)\s+today\b",
            r"\b(?:immediately|urgent(?:ly)?|right\s+now|last\s+chance|final\s+warning|turant|fauran|jaldi\s+karo)\b",
            r"\babhi\s+(?:karo|kare|karein|update|call|bhejo|pay)\b", r"\bkhata\s+band\b",
            r"\bkhate\s+block\b", r"\bblock\s+aagutte\b", r"\bbega\s+(?:maadi|madi)\b",
            r"खाता\s*बंद|तुरंत|ब्लॉक\s*हो\s*जाएगा|ಖಾತೆ\s*ಬ್ಲಾಕ್|ತಕ್ಷಣ"),
    ),
    Pattern(
        "impersonation", "Pretends to be Paytm, a bank or officials",
        "The sender name or words copy Paytm, a bank, RBI or police. Anyone can type these names.",
        "medium", 20,
        _rx(r"\b(?:paytm|phonepe|gpay|google\s*pay|sbi|hdfc|icici|axis|kotak|bank|npci)[\s_\-]*(?:kyc|help\s*desk|"
            r"helpdesk|support|care|customer\s*care|official|team|security|verification|department|manager)\b",
            r"\b(?:rbi|reserve\s+bank|cbi|police|customs|trai|income\s+tax|cyber\s*cell|uidai)\s+"
            r"(?:officer|official|department|dept|team|inspector|notice|governor|head\s*office)\b",
            r"\b(?:calling|speaking)\s+from\s+(?:paytm|rbi|the\s+bank|sbi|hdfc|icici|trai|customs|police)\b",
            r"\bdear\s+(?:paytm|sbi|hdfc|icici|bank)\s+(?:customer|user)\b",
            r"\b(?:i\s+am|main)\s+(?:rbi|bank|paytm|police|cbi)\s+(?:se|officer|manager)\b"),
    ),
    Pattern(
        "call_unknown", "Asks you to call or WhatsApp a number",
        "Calling the number in a message reaches the scammer. Use only numbers printed on your card or in the app.",
        "medium", 15,
        _rx(rf"\b(?:call|contact|ring|phone|dial|whats\s?app|msg|message)\b[^.\n]{{0,25}}?{_PHONE}",
            rf"{_PHONE}[^.\n]{{0,15}}?\b(?:par\s+call|pe\s+call|call\s+kar\w*|ge\s+call|whats\s?app)",
            r"\b(?:whats\s?app|telegram)\s+(?:me|us|karo|karein|on|at)\b"),
    ),
    Pattern(
        "bad_link", "Fake-looking or shortened link",
        "This link hides or copies a real website name. Fake sites steal your login, PIN and card details.",
        "high", 35, finder=_find_bad_links,
    ),
    Pattern(
        "link", "Contains a link",
        "Open links only if you were expecting them. Banks and Paytm do not send links to update KYC or claim money.",
        "low", 10, finder=_find_links,
    ),
]
_BY_ID = {p.id: p for p in PATTERNS}

CHECKED = [
    "Requests for PIN/OTP (with 'never share' warnings excluded)",
    "PIN or approval asked to receive money",
    "Collect requests disguised as refunds or prizes",
    "Link domains against known lookalike patterns, shorteners and risky endings",
    "Urgency or threat language",
    "Impersonation of Paytm, banks, RBI or police",
    "Screen-sharing app requests (AnyDesk, TeamViewer…)",
    "Lottery, prize and job/task offers",
    "Wrong-transfer 'please return' trick",
    "Electricity cut and digital arrest threats",
    "Requests to call or WhatsApp an unknown number",
    "English, Hindi and Kannada words (Roman and native script)",
]
NOT_CHECKED = [
    "We did not open the link",
    "We cannot verify the sender's identity",
    "We did not check the phone number against a fraud registry",
    "A message can be dangerous even if no rule matched",
]
SOURCES = [
    ("RBI: Beware of fraudsters (BE(A)WARE booklet)", "https://www.rbi.org.in/"),
    ("National Cyber Crime Reporting Portal", "https://cybercrime.gov.in"),
    ("Sanchar Saathi – Chakshu", "https://sancharsaathi.gov.in"),
]

# Ordered: first matching named combination wins.
_COMBOS: list[tuple[str, set[str]]] = [
    ("Digital arrest scam", {"digital_arrest"}),
    ("Remote screen-share takeover", {"screen_share"}),
    ("Electricity disconnection scam", {"electricity"}),
    ("Wrong-transfer return trick", {"wrong_transfer"}),
    ("Pay-to-receive collect request", {"pin_to_receive", "pay_to_receive", "qr_to_receive", "collect_receive"}),
    ("Refund/KYC impersonation", {"kyc_update", "refund_collect"}),
    ("Lottery/prize bait", {"lottery"}),
    ("Task/job scam", {"job_task"}),
]

_PATTERN_ADVICE = {
    "Digital arrest scam": "Hang up. There is no such thing as a 'digital arrest'. Tell a family member and call 1930.",
    "Remote screen-share takeover": "Do not install AnyDesk, TeamViewer or similar apps. If installed, uninstall now and change your UPI PIN.",
    "Electricity disconnection scam": "Check your bill only in the official electricity board app or office — never via a number in an SMS.",
    "Wrong-transfer return trick": "Open your Paytm passbook and check if money really came. If it did, ask the sender to raise it with their bank — do not send it back yourself.",
    "Pay-to-receive collect request": "Decline the request. To receive money you only share your UPI ID or QR — no PIN, no approval.",
    "Refund/KYC impersonation": "Update KYC only inside the Paytm app or at a branch. Refunds arrive on their own.",
    "Lottery/prize bait": "Ignore it. Never pay a 'fee' or 'tax' to claim a prize.",
    "Task/job scam": "Do not deposit money to unlock tasks or earnings. Block the sender.",
}

_HEADLINES = {
    "danger": "Danger — this looks like a scam. Do not pay, approve or share your PIN/OTP.",
    "caution": "This message has warning signs. Check before you act.",
    "safe": "No scam signs found. Still, never share your PIN or OTP.",
}


def _pattern_name(ids: list[str]) -> Optional[str]:
    present = set(ids)
    for name, need in _COMBOS:
        if present & need:
            return name
    return None


def _advice(verdict: str, pattern: Optional[str], ids: set[str]) -> list[str]:
    out = ["Never share your UPI PIN or OTP with anyone.",
           "Paytm never asks for your PIN to receive money."]
    if verdict in ("caution", "danger"):
        if pattern and pattern in _PATTERN_ADVICE:
            out.append(_PATTERN_ADVICE[pattern])
        out.append("Do not click links or call numbers given in the message.")
        out.append("If you lost money, call 1930 right away or report at cybercrime.gov.in.")
        out.append("Report suspicious calls/SMS on Sanchar Saathi (Chakshu) at sancharsaathi.gov.in.")
    else:
        if "link" in ids:
            out.append("Open the link only if you were expecting it.")
        out.append("If something feels off, call your bank using the number on your card or in the app.")
    return out


def _llm_summary(text: str, verdict: str, labels: list[str]) -> Optional[str]:
    try:
        from ..ai.llm import get_llm

        system = ("You help a small shop owner in India judge a message. In ONE short plain sentence, "
                  "explain why the message is " + verdict + ". Do not add numbers. Do not change the verdict.")
        user = f"Message: {text[:1500]}\nVerdict: {verdict}\nWarning signs: {', '.join(labels) or 'none'}"
        return get_llm().sentence(system, user)
    except Exception:
        return None


def scan_text(text: str, kind: Optional[str] = None, use_llm: bool = True) -> ScanResult:
    """Scan a message with the explainable rule set; optionally add an AI one-liner (never changes the verdict)."""
    text = text or ""
    flags: list[ScanFlag] = []
    hit_ids: list[str] = []
    for p in PATTERNS:
        spans = p.find(text, kind)
        if not spans:
            continue
        hit_ids.append(p.id)
        flags.append(ScanFlag(id=p.id, label=p.label, explanation=p.explanation, severity=p.severity, spans=spans))

    # A risky link already covers the generic "contains a link" note.
    if "bad_link" in hit_ids and "link" in hit_ids:
        flags = [f for f in flags if f.id != "link"]
        hit_ids.remove("link")

    score = min(100, sum(_BY_ID[i].weight for i in hit_ids))
    sev = {f.severity for f in flags}
    if "high" in sev or score >= 60:
        verdict = "danger"
    elif score >= 25 or "medium" in sev:
        verdict = "caution"
    else:
        verdict = "safe"

    if len(flags) >= 3 or "high" in sev:
        confidence = "high"
    else:
        confidence = "medium"  # 1–2 flags, or no flags (we can't prove a message is safe)

    pattern: Optional[str] = None
    if verdict != "safe":
        pattern = _pattern_name(hit_ids)
        if pattern is None and flags:
            pattern = max(flags, key=lambda f: _BY_ID[f.id].weight).label

    headline = _HEADLINES[verdict]
    if verdict == "safe" and flags:
        headline = "Looks mostly safe — but it has a link. Open it only if you expected it."
    advice = _advice(verdict, pattern, set(hit_ids))

    observed: list[str] = []
    for f in flags:
        snippets = []
        for s, e in f.spans[:2]:
            snip = " ".join(text[s:e].split())
            snippets.append(f"\u201c{snip[:60]}{'…' if len(snip) > 60 else ''}\u201d")
        observed.append(f"{f.label}: {', '.join(snippets)}")
    if not observed:
        observed = ["No known scam pattern matched"]

    ai_summary = _llm_summary(text, verdict, [f.label for f in flags]) if use_llm else None
    ai_used = bool(ai_summary)

    rec = {
        "danger": "Do not respond, pay, approve or share anything. Block the sender.",
        "caution": "Pause. Verify through the official Paytm app or your bank before acting.",
        "safe": "No action needed, but stay alert.",
    }[verdict]
    risks = [f.explanation for f in flags if f.severity in ("high", "medium")] or \
        ["New scam styles appear every week; rules may miss them."]

    rcpt = receipt(
        title="Scam X-Ray", observed=observed, recommendation=rec,
        why=[f"{f.label} ({f.severity}): {f.explanation}" for f in flags]
        or ["None of our scam rules matched this message."] + ([f"Score {score}/100"] if score else []),
        risks=risks, next_steps=advice, verified=list(CHECKED), not_verified=list(NOT_CHECKED),
        sources=SOURCES, ai_used=ai_used,
    )
    return ScanResult(
        id=make_id("SCN"), verdict=verdict, confidence=confidence, headline=headline, flags=flags,
        advice=advice, checked=list(CHECKED), not_checked=list(NOT_CHECKED), pattern=pattern,
        receipt=rcpt, ai_used=ai_used, score=score, text=text, ai_summary=ai_summary,
    )


__all__ = ["SAMPLES", "PATTERNS", "Pattern", "scan_text", "link_risk"]
