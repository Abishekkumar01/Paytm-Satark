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
    "trust.scan", "trust.golden_hour", "money.today", "money.week", "money.safe_to_spend", "money.afford", "money.plan", "trust.account_safety",
    "payments.verify", "payments.duplicate", "payments.pay_again", "repeat", "savings.status", "savings.change", "credit.check", "insurance.ask", "lang.switch", "nav.open",
    "confirm.yes", "confirm.no", "smalltalk", "unknown",
]

_DEVANAGARI = re.compile(r"[\u0900-\u097F]")
_KANNADA = re.compile(r"[\u0C80-\u0CFF]")
_HI_WORDS = re.compile(r"\b(mera|meri|mere|mujhe|kya|hai|hain|nahi|nahin|paisa|paise|kitna|kitne|kat|gaya|gaye|"
                       r"aaj|kal|kaise|karo|kijiye|bhai|haan|shikayat|dhokha|kamai|kharch|bachat|batao|hua|"
                       r"raha|rahi|abhi|wapas|kab|aaya|bhejo|hafte|mahine|loan chahiye)\b", re.I)
_KN_WORDS = re.compile(r"\b(nanna|nange|hana|duddu|eshtu|yaavaga|illa|ide|aagide|aaytu|hoytu|beku|beda|maadi|"
                       r"helu|heli|ivattu|indu|ninne|dooru|mosa|kodi|banthu|bandilla|houdu|howdu|sari|"
                       r"gottilla|uLitaaya|ulitaaya|saala|vaara|tingalu|kaLuhisi|aaytu|aaythu|aaitu|bandide|bandideya|barlilla|baralilla|"
                       r"haaki|haakbeku|kodbeku|enaaytu|yaavaaga|vaapas|nimma|naale|kalsidru|kalisidru|maadbeku|maadi|nodi|"
                       r"torsi|thorsi|innondsala|beku|swalpa|hegide|vyaapaara|kharchu|eshtu|bantu|banta|baddi|aaspatre|"
                       r"dudu|aitu|aithu|lilla|estu|esthu|ivathu|banthu|moosa|yaro|yaaro|tagondru|thagondru|nanage|nange|nan|"
                       r"bagge|neevu|yaaru|kodbeku|kod|beku|kalsidru|madi|maadla|heltira|bandila)\b", re.I)


def detect_lang(text: str) -> Optional[str]:
    """Return 'hi'/'kn' when the text is clearly Hindi/Kannada, 'en' when clearly English, else None."""
    if _KANNADA.search(text):
        return "kn"
    if _DEVANAGARI.search(text):
        return "hi"
    kn = len(_KN_WORDS.findall(text))
    hi = len(_HI_WORDS.findall(text))
    if kn > hi and kn >= 2:   # two Kannada words, so one stray "illa" or "sari" in English does not flip the language
        return "kn"
    if hi >= 1 and hi >= kn:
        return "hi"
    return None


def _rx(*parts: str) -> re.Pattern:
    return re.compile("|".join(parts), re.I)


YES = _rx(r"^\s*(yes|yeah|yep|yup|ya|haan|han|haa|ha|ji|ji haan|sure|ok|okay|confirm|do it|go ahead|please do|"
          r"theek hai|thik hai|sahi|houdu|howdu|hawdu|hoon|sari|aagli|maadi|haudu|aaytu|aytu|aithu|aaythu|haaki|haki|beku)\b", r"हाँ|हां|जी|ठीक", r"ಹೌದು|ಸರಿ|ಮಾಡಿ")
NO = _rx(r"^\s*(no|nope|nah|nahi|nahin|na|cancel|stop|don'?t|mat|illa|ila|beda|bedа|bedi|beda bidi|hogli bidi|nillisi|saaku|wait|not now|leave it|rehne do)\b",
         r"नहीं|मत|रहने", r"ಬೇಡ|ಇಲ್ಲ")

# Spoken Bengaluru Kannada, as the recogniser spells it in Roman letters or as typed in Kannada script.
# Order matters: a fraud that already happened beats a scam check; "cut / account inda hoytu" means a failed payment.
_A = r"(?:aa|a)"
KN_RULES: list[tuple[str, re.Pattern]] = [
    ("identity", _rx(r"\bneevu yaa?ru\b", r"\bnivu yaru\b", r"ನೀವು ಯಾರು")),
    ("repeat", _rx(r"\binn?ond ?sa?la\b.{0,10}\b(heli|helti|helthira|heltira)\b", r"\bmat(t)?h?e heli\b", r"\ben(u)? ?andri\b",
                   r"\bartha aag?(a)?lilla\b", r"\bswalpa nidh?aana\b", r"\b(say (that|it) again|repeat (that|it)|once more|come again|pardon)\b",
                   r"ಇನ್ನೊಂದ್ಸಲ ಹೇಳಿ|ಮತ್ತೆ ಹೇಳಿ|ಏನಂದ್ರಿ|ಅರ್ಥ ಆಗ್ಲಿಲ್ಲ")),
    ("trust.golden_hour", _rx(r"\bmo+s(a|aa) ?(aa?y?i?th?u|aagide|hode|hogide|hoythu|hoytu|maadidru|aayitu)\b",
                              r"\b(hana|dudd?u)\b.{0,15}\b(tagondru|thagondru|tegedru|kaddru|kadidru)\b",
                              r"\b(otp|pin)\b.{0,12}\b(helbitte|helbittu|heLbitte|haakbitte|hakbitte|kottbitte|kottidini|helidini|haakidini)\b",
                              r"\byaa?ro\b.{0,15}\b(tagondru|thagondru|tegedru|kaddru)\b", r"\baccount\b.{0,10}\bkh?aali\b",
                              r"\bdudd?u\b.{0,10}\b(hoy?i?th?u|hogide)\b(?!.{0,20}\b(cut|kat|fail|debit))",
                              r"ಮೋಸ ಆಯ್ತು|ಮೋಸ ಹೋದೆ|ಮೋಸ ಹೋಗಿದೆ|ದುಡ್ಡು ಹೋಯ್ತು|ಹೇಳ್ಬಿಟ್ಟೆ|ಹಾಕ್ಬಿಟ್ಟೆ|ನನಗೆ ಮೋಸ")),
    ("payments.failed_rights", _rx(r"\b(cut|kat|katt?)\s?(aa?y?i?th?u|agide|aagide)\b", r"\bbar ?l+i+l+a\b", r"\baccount ?inda\b.{0,10}\bho(y|i)th?u\b",
                                   r"\bfail(u)? ?(aa?y?i?th?u|aagide)\b", r"\b(vaapas|vapas|waapas|refund)\b.{0,15}\b(yaa?vaa?ga|yavaga)\b",
                                   r"\bdudd?u\b.{0,10}\bbar(a)?lill?a\b", r"\bpending anta\b",
                                   r"ಕಟ್ ಆಯ್ತು|ಕಟ್ ಆಗಿದೆ|fail ಆದ|fail ಆಯ್ತು|ವಾಪಸ್ ಯಾವಾಗ|ದುಡ್ಡು ಬರ್ಲಿಲ್ಲ")),
    ("case.create", _rx(r"\bcomplain(t)?\b\s*\b(kod|haak|hak|kodi|haaki|haki)\w*", r"ದೂರು ಕೊಡ|complaint ಹಾಕ|complaint ಕೊಡ")),
    ("case.status", _rx(r"\bcomplain(t)?\b.{0,15}\b(en ?a{0,2}a?y?i?th?u|enaaytu|status|elli)\b", r"\bstatus enu\b",
                        r"complaint ಏನಾಯ್ತು|ದೂರು ಏನಾಯ್ತು")),
    ("payments.verify", _rx(r"\bbandi(de|d)?(y)?aa?\b", r"\bband?i?ll?a\b.{0,15}\b(screenshot|soundbox)\b", r"\bbanth?aa?\b",
                            r"\b(kalsidru|kalisidru|kalsidrante|haakidrante|hakidranthe)\b", r"\b(screenshot|screen shot)\b.{0,15}\b(torsidru|thorsidru|torisidru|kalsidru)\b",
                            r"ಬಂದಿದೆಯಾ|ಬಂತಾ|ಕಳ್ಸಿದ್ರು|ಸ್ಕ್ರೀನ್‌?ಶಾಟ್")),
    ("trust.scan", _rx(r"\bmos(a|aa) ?(na|naa|enaadru|enadru|aa)\b", r"\b(scam|skam|fraud) ?(aa|na|naa)\b", r"\bnija ?n?aa?\b",
                       r"\bdo?u?bt aag", r"\byaa?ro\b.{0,10}\b(call|kal) maadidru\b", r"\b(otp|pin)\b.{0,10}\b(keltidaare|kelthidare|kelidru|haaku andru)\b",
                       r"\b(link|qr)\b.{0,15}\b(kalsidru|kalisidru|maadi andru|scan maadi)\b", r"ಮೋಸನಾ|ಮೋಸ ಏನಾದ್ರು|ನಿಜಾನಾ|ಡೌಟ್")),
    ("money.safe_to_spend", _rx(r"\beshtu kharchu\b", r"ಎಷ್ಟು ಖರ್ಚು")),
    ("money.week", _rx(r"\bee vaara\b", r"ಈ ವಾರ")),
    ("money.today", _rx(r"\biva(t|tt|th|tth)(u|ina)\b", r"\be?sh?th?u\b.{0,6}\bba(n|nd)th?u\b", r"\bvyaa?paa?ra\b.{0,8}\bhegide\b", r"\beshtu\b.{0,10}\b(bantu|banthu|aaytu|aaythu|bandide)\b",
                        r"ಇವತ್ತು|ವ್ಯಾಪಾರ ಹೇಗಿದೆ|ಎಷ್ಟು ಬಂತು")),
    ("savings.status", _rx(r"\b(ulis|ulsbeku|ulitaa?ya|ulithaya|koodid|kudidab|save maad)\w*", r"ಉಳಿತಾಯ|ಉಳಿಸ")),
    ("credit.check", _rx(r"\b(saa?la|baddi|badi)\b", r"\bloan beku\b", r"\bemi eshtu\b", r"ಸಾಲ|ಬಡ್ಡಿ")),
    ("insurance.ask", _rx(r"\b(aaspatre|aspatre|kallatana|suttu ho)\w*", r"ಆಸ್ಪತ್ರೆ|ಕಳ್ಳತನ|ಸುಟ್ಟು")),
    ("smalltalk", _rx(r"^\s*(saaku|saku|bere enu beda|aaytu saaku|thanks|thank you|dhanyavaada)\b", r"ಸಾಕು|ಥ್ಯಾಂಕ್ಸ್")),
]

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
                        r"\bBH-\d{3,5}\b", r"\bmy (complaints|cases)\b",
                        r"\b(what happens|what'?s|what is) next\b.{0,20}\b(complaint|case)\b|\bwhen will (my|the) (complaint|case)\b", r"शिकायत का क्या|ದೂರಿನ ಸ್ಥಿತಿ")),
    ("case.create", _rx(r"\b(raise|file|lodge|register|make|open|submit|log|create|start)\b.{0,15}\b(a |my |the )?(complaint|case|dispute|ticket)\b",
                        r"\b(complaint|dispute)\b.{0,15}\b(raise|file|karo|kar do|darj|maadi|haaki)\b", r"\bshikayat\b", r"\bdooru\b",
                        r"\b(i want to )?complain\b", r"शिकायत|ದೂರು", r"\breport (it|this)\b")),
    ("payments.failed_rights", _rx(r"\bfail(ed|ure)?\b", r"\b(deducted|debited|cut)\b", r"\bkat (gaya|gaye|gayi|liya)\b", r"\bkaT\b",
                                   r"\b(hana|duddu)\b.{0,15}\b(hoytu|hoyitu|kaDita|katt|cut)\b", r"\bmoney (gone|stuck|not (received|reached))\b",
                                   r"\b(not|nahi|nahin) (received|reached|pahuncha|mila)\b.{0,20}\b(supplier|shop|dukaan|seller|balaji)",
                                   r"\b(my )?rights\b", r"\bcompensation\b", r"\brefund (kab|when)\b", r"\bwhen will i get (it|my money) back\b",
                                   r"\bstuck\b", r"कट गया|कट गए|फ़ेल|फेल|ಕಡಿತ|ವಿಫಲ")),
    ("money.afford", _rx(r"\bcan i (afford|buy|spend|purchase|get)\b", r"\b(can|should) i (pay|give|send|clear)\b.{0,40}\b\d", r"\bafford\b", r"\b(kharid|khareed|le)\s*(sakti|sakta|sakte)\b",
                         r"\b(kollabahuda|kollabahudu|tagobahuda|togobahuda|kharchu maadabahuda)\b", r"खरीद सकती|ಕೊಳ್ಳಬಹುದೇ")),
    ("money.safe_to_spend", _rx(r"\bsafe to spend\b", r"\bsafely spend\b", r"\bhow much can i (safely )?(spend|use)\b", r"\bkitna kharch\b", r"\beshtu kharchu\b",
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


DUPLICATE = re.compile(
    r"\b(paid|pay|sent|send|deducted|debited|charged|cut|went)\b.{0,40}\b(twice|two times|2 times|double)\b"
    r"|\b(twice|two times|double)\b.{0,25}\b(paid|payment|deducted|debited|charged)\b"
    r"|\b(double|duplicate)\s+(payment|debit|deduction|charge|transaction)s?\b"
    r"|\bpaid (it |him |her |them )?again by mistake\b|\bpaid .{0,30}\bagain by mistake\b"
    r"|\banyone twice\b|\bpaid me twice\b", re.I)
PAY_AGAIN = re.compile(
    r"\b(should|can|shall|do|must) i (pay|send|try|make)( (it|the payment|that|money))? again\b"
    r"|\b(didn'?t|did not|does not|doesn'?t|not) (get |see |show |showing )?(me )?(any |the |a )?(payment )?(confirmation|screenshot|success( screen| message)?)\b"
    r"|\bno (payment )?(confirmation|screenshot|success message)\b", re.I)


MONEY_PLAN = re.compile(r"\b(how (can|do|should) i (save|split|divide|bifurcate|budget|manage)|save (more )?money|saving(s)? (plan|tips?)"
                        r"|split (my )?(earnings|income|money)|bifurcat\w*|budget (plan|my)|plan my (money|savings)|manage my money)\b", re.I)
ACCOUNT_SAFE = re.compile(r"\b(risk\w*|danger|unsafe|hack\w*|compromis\w*|safe)\b.{0,30}\b(my )?(account|money|upi)\b"
                          r"|\b(account|upi)\b.{0,20}\b(risk\w*|hack\w*|unsafe|compromis\w*)\b", re.I)


def classify(text: str, has_pending: bool) -> str:
    t = text.strip()
    if has_pending:
        if YES.search(t) and len(t.split()) <= 6:
            return "confirm.yes"
        if NO.search(t) and len(t.split()) <= 6:
            return "confirm.no"
    if _NAV_FIRST.search(t) and screen_for(t) and len(t.split()) <= 6:
        return "nav.open"
    # "How can I save money / split my earnings / budget?" is advice on her own numbers
    if MONEY_PLAN.search(t):
        return "money.plan"
    # "The risk is high on my account" / "is my account safe?": safety advice, not a message scan
    if ACCOUNT_SAFE.search(t) and not re.search(r"https?://|www\.|\b(message|sms|link)\b", t, re.I):
        return "trust.account_safety"
    # Paid twice by mistake (before the "money back" shortcut below: "I paid twice, get my money back")
    if DUPLICATE.search(t):
        return "payments.duplicate"
    # "It didn't show a confirmation, should I pay again?": check the first payment before she pays twice
    if PAY_AGAIN.search(t):
        return "payments.pay_again"
    # She says up front that this is a message to check: always a scan, even with amounts or "refund" inside it.
    if re.match(r"^\s*(please\s+)?(check (this|the|my) (message|sms|msg|link|request|whatsapp)|is (this|that|it|the) "
                r"((link|message|sms|msg|website|site|number|request|call|offer) )?(a )?(scam|fraud|safe|real|fake|genuine))\b", t, re.I) \
            and (len(t.split()) > 5 or re.search(r"https?://|www\.|\b[\w-]+\.(com|in|xyz|top|click|info|link|site|online|live|co)\b", t, re.I)):
        return "trust.scan"
    # A message read out for checking ("is this a scam? ... share your OTP") is a scan, not her sharing her PIN.
    _scan = dict(RULES)["trust.scan"]
    _kn_scan = dict(KN_RULES)["trust.scan"]
    if (_scan.search(t) or _kn_scan.search(t) or re.search(r"\b(message|sms|msg|whatsapp)\b|ಮೆಸೇಜ್", t, re.I)) and len(t.split()) > 5 \
            and not re.search(r"\bmy (upi )?(pin|otp)\b.{0,12}\b(is|hai)\b|\b\d{4,6}\b", t, re.I):
        return "trust.scan"
    if re.search(r"\b(come|came|comes|got|get|be)\s+back\b|\bmoney back\b|\brefund", t, re.I) and not re.search(r"\bscreenshot\b", t, re.I):
        return "payments.failed_rights"
    if RULES[0][1].search(t):           # "my PIN is ..." is refused before anything else
        return "refuse.pin"
    for intent, rx in KN_RULES:
        if rx.search(t):
            return intent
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
