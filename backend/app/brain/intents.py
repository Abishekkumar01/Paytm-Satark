"""Rule-based intent classification and language detection (en + romanised/script hi & kn).

WHY rules first: a closed intent list, matched by transparent keyword rules, is fast, offline and
auditable. The LLM is only consulted when every rule misses, and its answer is validated
against this same closed list.
"""
from __future__ import annotations

import re
from typing import Optional

INTENTS = [
    "greet", "help", "identity", "payments.status", "payments.failed_rights", "case.create", "case.status",
    "trust.scan", "trust.golden_hour", "money.today", "money.week", "money.safe_to_spend", "money.afford",
    "payments.verify", "savings.status", "savings.change", "credit.check", "insurance.ask", "lang.switch", "nav.open",
    "confirm.yes", "confirm.no", "smalltalk", "unknown",
]

_DEVANAGARI = re.compile(r"[\u0900-\u097F]")
_KANNADA = re.compile(r"[\u0C80-\u0CFF]")
_HI_WORDS = re.compile(r"\b(mera|meri|mere|mujhe|kya|hai|hain|nahi|nahin|paisa|paise|kitna|kitne|kat|gaya|gaye|"
                       r"aaj|kal|kaise|karo|kijiye|bhai|haan|shikayat|dhokha|kamai|kharch|bachat|batao|hua|"
                       r"raha|rahi|abhi|wapas|kab|aaya|bhejo|hafte|mahine|loan chahiye)\b", re.I)
_KN_WORDS = re.compile(r"\b(nanna|nange|hana|duddu|eshtu|yaavaga|illa|ide|aagide|aaytu|hoytu|beku|beda|maadi|"
                       r"helu|heli|ivattu|indu|ninne|dooru|mosa|kodi|banthu|bandilla|houdu|howdu|sari|"
                       r"gottilla|uLitaaya|ulitaaya|saala|vaara|tingalu|kaLuhisi)\b", re.I)


def detect_lang(text: str) -> Optional[str]:
    """Return 'hi'/'kn' when the text is clearly Hindi/Kannada, 'en' when clearly English, else None."""
    if _KANNADA.search(text):
        return "kn"
    if _DEVANAGARI.search(text):
        return "hi"
    kn = len(_KN_WORDS.findall(text))
    hi = len(_HI_WORDS.findall(text))
    if kn > hi and kn >= 1:
        return "kn"
    if hi >= 1 and hi >= kn:
        return "hi"
    return None


def _rx(*parts: str) -> re.Pattern:
    return re.compile("|".join(parts), re.I)


YES = _rx(r"^\s*(yes|yeah|yep|yup|ya|haan|han|haa|ha|ji|ji haan|sure|ok|okay|confirm|do it|go ahead|please do|"
          r"theek hai|thik hai|sahi|houdu|howdu|hoon|sari|aagli|maadi|haudu)\b", r"हाँ|हां|जी|ठीक", r"ಹೌದು|ಸರಿ|ಮಾಡಿ")
NO = _rx(r"^\s*(no|nope|nah|nahi|nahin|na|cancel|stop|don'?t|mat|illa|beda|bedа|wait|not now|leave it|rehne do)\b",
         r"नहीं|मत|रहने", r"ಬೇಡ|ಇಲ್ಲ")

RULES: list[tuple[str, re.Pattern]] = [
    ("refuse.pin", _rx(r"\bmy (upi )?(pin|otp)\b.{0,12}\b(is|hai)\b", r"\b(pin|otp) (is|hai)\s*\d", r"\b\d{4,6}\b.{0,10}\b(is my|mera) (pin|otp)",
                       r"\b(share|tell|give|send|bata|batau|batana|heli|kodu)\w*\b.{0,15}\b(pin|otp)\b",
                       r"\b(pin|otp)\b.{0,15}\b(share|tell|give|bata|batau|batana|heli|kodu|dena|de doon)\w*",
                       r"पिन बता|ओटीपी बता", r"ಪಿನ್ ಹೇಳ|ಒಟಿಪಿ ಹೇಳ")),
    ("lang.switch", _rx(r"\b(speak|talk|reply|answer|switch|change|use|bolo|baat karo|maatadi)\b.{0,20}\b(hindi|kannada|english|angrezi)\b",
                        r"\b(hindi|kannada|english)\s*(me|mein|mai|alli|dalli|please|plz)\b", r"^\s*(hindi|kannada|english)\s*$",
                        r"हिंदी में|हिन्दी में|ಕನ್ನಡದಲ್ಲಿ|ಕನ್ನಡ")),
    ("payments.verify", _rx(r"\bscreenshot\b", r"\b(did|has|have)\b.{0,30}\b(really |actually )?(come|came|arrive|arrived|reach|reached|credit|credited|land|landed)\b",
                            r"\b(is|was) (the |this |that )?(payment|money|\d+).{0,25}\b(real|genuine|fake|received|credited)\b",
                            r"\b(check|verify|confirm)\b.{0,20}\b(payment|money|amount|\d+)\b.{0,20}\b(from|by|of)\b",
                            r"\b(aaya|aayi|aaye) kya\b", r"\bbandide(ya|a)\b", r"ಬಂದಿದೆಯಾ|ಸ್ಕ್ರೀನ್‌?ಶಾಟ್", r"आया क्या|स्क्रीनशॉट")),
    ("trust.scan", _rx(r"\bcheck (this|the|my)? ?(message|sms|msg|link|request|call|number)\b", r"\bis (this|it) (a )?(scam|fraud|safe|real|genuine|fake)\b",
                       r"\b(scam|fraud) (hai )?kya\b", r"\bscan (this|the|a)?\s*(message|sms|link)?", r"x-?ray",
                       r"\b(ye|yeh|ee|i) (message|sms|link)\b", r"ये मैसेज|क्या यह धोखा|ಈ ಮೆಸೇಜ್", r"\bsafe (hai|aa|ideya)\b.{0,10}\b(message|link)\b")),
    ("trust.golden_hour", _rx(r"\b(i|me|i've|i have|i got|maine|mujhe|mere saath|nanage|nanna)\b.{0,25}\b(scammed|cheated|defrauded|duped|fooled|conned|looted)\b",
                              r"\bfraud (ho gaya|hua|aaytu|aagide|happened)\b", r"\b(someone|somebody|a man|caller|he|she|they)\b.{0,30}\b(took|stole|took away|cheated|withdrew|debited)\b.{0,20}\b(money|rupees|amount|\d)",
                              r"\bdhokha\b", r"\bthag(a|i|e|ee)\b", r"\bmosa\b", r"\b(money|paisa|paise|hana)\b.{0,15}\b(stolen|chori|kalla)\b",
                              r"\b(account|khata)\b.{0,10}\b(hacked|hack)\b", r"\bgolden hour\b", r"\bpanic\b", r"धोखा|ठग|ಮೋಸ",
                              r"\b(scammed|cheated)\b")),
    ("case.status", _rx(r"\b(status|update|progress)\b.{0,20}\b(complaint|case|ticket|dooru|shikayat)\b",
                        r"\b(complaint|case|shikayat|dooru)\b.{0,25}\b(status|update|kya hua|enaaytu|ellide|where)\b",
                        r"\bBH-\d{3,5}\b", r"\bmy (complaints|cases)\b", r"शिकायत का क्या|ದೂರಿನ ಸ್ಥಿತಿ")),
    ("case.create", _rx(r"\b(raise|file|lodge|register|make|open|submit|log|create|start)\b.{0,15}\b(a |my |the )?(complaint|case|dispute|ticket)\b",
                        r"\b(complaint|dispute)\b.{0,15}\b(raise|file|karo|kar do|darj|maadi|haaki)\b", r"\bshikayat\b", r"\bdooru\b",
                        r"\b(i want to )?complain\b", r"शिकायत|ದೂರು", r"\breport (it|this)\b")),
    ("payments.failed_rights", _rx(r"\bfail(ed|ure)?\b", r"\b(deducted|debited|cut)\b", r"\bkat (gaya|gaye|gayi|liya)\b", r"\bkaT\b",
                                   r"\b(hana|duddu)\b.{0,15}\b(hoytu|hoyitu|kaDita|katt|cut)\b", r"\bmoney (gone|stuck|not (received|reached))\b",
                                   r"\b(not|nahi|nahin) (received|reached|pahuncha|mila)\b.{0,20}\b(supplier|shop|dukaan|seller|balaji)",
                                   r"\b(my )?rights\b", r"\bcompensation\b", r"\brefund (kab|when)\b", r"\bwhen will i get (it|my money) back\b",
                                   r"\bstuck\b", r"कट गया|कट गए|फ़ेल|फेल|ಕಡಿತ|ವಿಫಲ")),
    ("money.afford", _rx(r"\bcan i (afford|buy|spend|purchase|get)\b", r"\bafford\b", r"\b(kharid|khareed|le)\s*(sakti|sakta|sakte)\b",
                         r"\b(kollabahuda|kollabahudu|tagobahuda|togobahuda|kharchu maadabahuda)\b", r"खरीद सकती|ಕೊಳ್ಳಬಹುದೇ")),
    ("money.safe_to_spend", _rx(r"\bsafe to spend\b", r"\bhow much can i (spend|use)\b", r"\bkitna kharch\b", r"\beshtu kharchu\b",
                                r"\bspendable\b", r"कितना खर्च|ಎಷ್ಟು ಖರ್ಚು", r"\bbalance\b", r"\bkitne paise (hain|bache)\b")),
    ("savings.change", _rx(r"\b(save|savings|bachat|ulitaaya|uLitaaya)\b.{0,25}(\d+\s*(%|percent|per cent)|\b(a|per|every|each|har) (week|hafte|vaara)\b|\bweekly\b)",
                           r"\b(change|increase|decrease|reduce|set|update|badlo|badhao|kam karo)\b.{0,15}\b(savings?|bachat|sweep)\b",
                           r"\bsave\s+(\d|one|two|five|ten|fifty|hundred)")),
    ("savings.status", _rx(r"\b(savings?|goal|bachat|galla|ulitaaya|uLitaaya|stove)\b", r"बचत|ಉಳಿತಾಯ")),
    ("credit.check", _rx(r"\b(loan|emi|credit|borrow|karz|karza|udhaar|udhar|saala|saal kodi)\b", r"लोन|कर्ज़|कर्ज|ಸಾಲ")),
    ("insurance.ask", _rx(r"\b(insurance|insure|policy|covered|cover|bima|beema|vime|vima|claim|premium)\b", r"बीमा|ಬೀಮಾ|ವಿಮೆ")),
    ("money.week", _rx(r"\b(this|last) week\b", r"\bweekly\b", r"\b(is|iss) hafte\b", r"\bee vaara\b", r"इस हफ़्ते|इस हफ्ते|ಈ ವಾರ",
                       r"\bthis month\b", r"\bis mahine\b")),
    ("money.today", _rx(r"\btoday\b", r"\baaj\b", r"\b(ivattu|indu)\b", r"\b(earn|earned|earning|earnings|income|sales|sale|kamai|kamaya|business)\b",
                        r"\bkitna (kamaya|aaya|mila)\b", r"\beshtu (bantu|banthu|sikkitu)\b", r"आज|कमाई|ಇಂದು|ಗಳಿಕೆ")),
    ("payments.status", _rx(r"\b(payment|payments|transaction|txn|paid|pay|sent|received|pending|transfer|upi)\b",
                            r"\b(aaya|aayi|mila|bheja|bandide|bantu|kaLuhisi)\b", r"\bTXN-\d+", r"पेमेंट|भुगतान|ಪೇಮೆಂಟ್")),
    ("nav.open", _rx(r"\b(open|show|go to|take me to|kholo|dikhao|tegi|torisi)\b")),
    ("identity", _rx(r"\bwho are you\b", r"\byour name\b", r"\bare you (a )?(bot|robot|ai|human|real|person|machine)\b", r"\b(tum|aap) kaun\b",
                     r"\bneevu yaaru\b", r"\bwhat are you\b", r"\bwhich (model|ai)\b", r"कौन हो|ನೀವು ಯಾರು")),
    ("help", _rx(r"\bhelp\b", r"\bwhat can you do\b", r"\bmadad\b", r"\bsahayata\b", r"\bsahaya\b", r"मदद|ಸಹಾಯ")),
    ("greet", _rx(r"^\s*(hi|hello|hey|namaste|namaskar|namaskara|vanakkam|good (morning|afternoon|evening)|salaam)\b", r"नमस्ते|ನಮಸ್ಕಾರ")),
    ("smalltalk", _rx(r"\b(thanks|thank you|thank u|dhanyavaad|dhanyavad|shukriya|thx)\b", r"\bhow are you\b", r"\bkaise ho\b",
                      r"\bhegiddira\b", r"धन्यवाद|शुक्रिया|ಧನ್ಯವಾದ")),
]

SCREEN_WORDS = {
    "payments": r"payment|transaction|txn|history|पेमेंट",
    "cases": r"complaint|case|shikayat|dooru|शिकायत|ದೂರು",
    "trust": r"shield|safety|safe|scam|fraud|x-?ray|trust|protect|security|suraksha|सुरक्षा",
    "money": r"insight|money|report|hisaab|chart|earning|wallet|cash",
    "savings": r"saving|goal|bachat|galla|grow",
    "credit": r"loan|credit|emi",
    "insurance": r"insurance|policy|bima",
    "settings": r"setting|language|profile|account|login|my details",
    "home": r"home|main",
}


_NAV_FIRST = re.compile(r"^\s*(please\s+)?(open|go to|take me to|show me the|show the|kholo|tegi|torisi)\b", re.I)


def classify(text: str, has_pending: bool) -> str:
    t = text.strip()
    if has_pending:
        if YES.search(t) and len(t.split()) <= 6:
            return "confirm.yes"
        if NO.search(t) and len(t.split()) <= 6:
            return "confirm.no"
    if _NAV_FIRST.search(t) and screen_for(t) and len(t.split()) <= 6:
        return "nav.open"
    for intent, rx in RULES:
        if rx.search(t):
            return intent
    if YES.search(t) and len(t.split()) <= 3:
        return "confirm.yes"
    if NO.search(t) and len(t.split()) <= 3:
        return "confirm.no"
    return "unknown"


def screen_for(text: str) -> Optional[str]:
    for key, rx in SCREEN_WORDS.items():
        if re.search(rx, text, re.I):
            return key
    return None


def target_lang(text: str) -> Optional[str]:
    t = text.lower()
    if "kannada" in t or "ಕನ್ನಡ" in t:
        return "kn"
    if "hindi" in t or "हिंदी" in t or "हिन्दी" in t:
        return "hi"
    if "english" in t or "angrezi" in t:
        return "en"
    return None
