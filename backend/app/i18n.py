"""Localised display templates (en / hi / kn) for Meera's replies.

WHY templates instead of machine translation: the figures, ids and legal deadlines must be
exactly the computed values, and the wording must be warm and simple for a first-time user.
Each key has:
  say  — English for the ear (TTS): short sentences, no symbols, amounts as "2,000 rupees";
  en / hi / kn — the on-screen text, amounts as ₹2,000 (Indian grouping).
Placeholders starting with m_ are money; d_ are dates (localised month names).
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from .util import inr, spoken_rupees
from .i18n_kn import NAMES_KN, KN, STATUS_KN, STATUS_KN_SAY, SUGG_KN, UNKNOWN_VARIANTS

MONTHS = {
    "en": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    "hi": ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"],
    "kn": ["ಜನವರಿ", "ಫೆಬ್ರವರಿ", "ಮಾರ್ಚ್", "ಏಪ್ರಿಲ್", "ಮೇ", "ಜೂನ್", "ಜುಲೈ", "ಆಗಸ್ಟ್", "ಸೆಪ್ಟೆಂಬರ್", "ಅಕ್ಟೋಬರ್", "ನವೆಂಬರ್", "ಡಿಸೆಂಬರ್"],
}

T: dict[str, dict[str, str]] = {
    "greet": {
        "say": "Hi {name}! How can I help you today?",
        "en": "Hi {name}! How can I help you today?",
        "hi": "नमस्ते {name}, मैं मीरा हूँ। अपने पैसे, किसी अटके पेमेंट या किसी शक वाले मैसेज के बारे में पूछिए।",
        "kn": "ನಮಸ್ಕಾರ {name}, ನಾನು ಮೀರಾ. ನಿಮ್ಮ ಹಣ, ವಿಫಲವಾದ ಪೇಮೆಂಟ್ ಅಥವಾ ಅನುಮಾನದ ಮೆಸೇಜ್ ಬಗ್ಗೆ ಕೇಳಿ.",
    },
    "help": {
        "say": "I can check a payment, raise a complaint, tell you what is safe to spend, check if you can afford something, scan a scam message, and help if you were cheated.",
        "en": "I can: check a payment · raise a complaint · tell you what's safe to spend · check if you can afford something · scan a suspicious message · help fast if you were cheated · explain your savings, loans and insurance.",
        "hi": "मैं ये कर सकती हूँ: पेमेंट देखना · शिकायत दर्ज करना · आज कितना खर्च कर सकती हैं बताना · कुछ खरीद सकती हैं या नहीं · शक वाला मैसेज जाँचना · धोखा होने पर तुरंत मदद · बचत, लोन और बीमा समझाना।",
        "kn": "ನಾನು ಮಾಡಬಹುದು: ಪೇಮೆಂಟ್ ನೋಡುವುದು · ದೂರು ದಾಖಲಿಸುವುದು · ಎಷ್ಟು ಖರ್ಚು ಮಾಡಬಹುದು ಹೇಳುವುದು · ಏನಾದರೂ ಕೊಳ್ಳಬಹುದೇ ನೋಡುವುದು · ಅನುಮಾನದ ಮೆಸೇಜ್ ಪರೀಕ್ಷೆ · ಮೋಸ ಆದರೆ ತಕ್ಷಣ ಸಹಾಯ · ಉಳಿತಾಯ, ಸಾಲ, ವಿಮೆ ವಿವರಿಸುವುದು.",
    },
    "identity": {
        "say": "I am Meera, the helper inside {app}. I explain your money and do tasks for you. I will never ask for your PIN or OTP.",
        "en": "I'm Meera, the helper inside {app}. I explain your money and get things done for you. I will never ask for your PIN or OTP.",
        "hi": "मैं मीरा हूँ, {app} की सहायक। मैं आपके पैसों का हिसाब समझाती हूँ और काम पूरे करती हूँ। मैं कभी आपका PIN या OTP नहीं माँगूँगी।",
        "kn": "ನಾನು ಮೀರಾ, {app} ಒಳಗಿನ ಸಹಾಯಕಿ. ನಿಮ್ಮ ಹಣದ ಲೆಕ್ಕ ವಿವರಿಸುತ್ತೇನೆ, ಕೆಲಸ ಮಾಡಿಕೊಡುತ್ತೇನೆ. ನಾನು ಎಂದಿಗೂ ನಿಮ್ಮ PIN ಅಥವಾ OTP ಕೇಳುವುದಿಲ್ಲ.",
    },
    "refuse_pin": {
        "say": "Please stop. Never tell your PIN or OTP to anyone, not even me. Nobody needs it to send you money.",
        "en": "Please stop — never tell your PIN or OTP to anyone, not even me. Nobody needs it to send you money.",
        "hi": "रुकिए — अपना PIN या OTP किसी को मत बताइए, मुझे भी नहीं। पैसे पाने के लिए PIN की कभी ज़रूरत नहीं होती।",
        "kn": "ನಿಲ್ಲಿ — ನಿಮ್ಮ PIN ಅಥವಾ OTP ಯಾರಿಗೂ ಹೇಳಬೇಡಿ, ನನಗೂ ಬೇಡ. ಹಣ ಪಡೆಯಲು PIN ಎಂದಿಗೂ ಬೇಕಾಗುವುದಿಲ್ಲ.",
    },
    "rights_breached": {
        "say": "Your {m_amount} payment to {cp} failed but the money was debited. By RBI rules it had to come back by {d_deadline}. That is missed, so you are owed {m_comp} so far. Shall I raise a complaint?",
        "en": "Your {m_amount} payment to {cp} failed, but the money was debited. RBI rules say it had to come back by {d_deadline}. That deadline is missed, so you're owed {m_comp} so far (₹100 for every extra day). Shall I raise a complaint?",
        "hi": "{cp} को भेजा {m_amount} का पेमेंट फ़ेल हुआ, पर पैसा कट गया। RBI नियम के अनुसार इसे {d_deadline} तक वापस आना था। समय निकल गया है, इसलिए अब तक आपको {m_comp} मुआवज़ा मिलना चाहिए (हर दिन ₹100)। क्या मैं शिकायत दर्ज करूँ?",
        "kn": "{cp} ಗೆ ಕಳುಹಿಸಿದ {m_amount} ಪೇಮೆಂಟ್ ವಿಫಲವಾಗಿದೆ, ಆದರೆ ಹಣ ಕಡಿತವಾಗಿದೆ. RBI ನಿಯಮದಂತೆ ಇದು {d_deadline} ಒಳಗೆ ವಾಪಸ್ ಬರಬೇಕಿತ್ತು. ಗಡುವು ಮೀರಿದೆ, ಆದ್ದರಿಂದ ಇಲ್ಲಿಯವರೆಗೆ ನಿಮಗೆ {m_comp} ಪರಿಹಾರ ಸಿಗಬೇಕು (ಪ್ರತಿ ದಿನ ₹100). ದೂರು ದಾಖಲಿಸಲೇ?",
    },
    "rights_within": {
        "say": "Your {m_amount} payment to {cp} failed but the money was debited. It must come back by {d_deadline}. If it does not, you get 100 rupees a day. Shall I raise a complaint?",
        "en": "Your {m_amount} payment to {cp} failed, but the money was debited. It must come back to you by {d_deadline}. If it doesn't, you get ₹100 for every day of delay. Shall I raise a complaint?",
        "hi": "{cp} को भेजा {m_amount} का पेमेंट फ़ेल हुआ, पर पैसा कट गया। यह {d_deadline} तक वापस आना ज़रूरी है। नहीं आया तो हर दिन ₹100 मुआवज़ा मिलेगा। क्या मैं शिकायत दर्ज करूँ?",
        "kn": "{cp} ಗೆ ಕಳುಹಿಸಿದ {m_amount} ಪೇಮೆಂಟ್ ವಿಫಲವಾಗಿದೆ, ಆದರೆ ಹಣ ಕಡಿತವಾಗಿದೆ. ಇದು {d_deadline} ಒಳಗೆ ವಾಪಸ್ ಬರಲೇಬೇಕು. ಬರದಿದ್ದರೆ ಪ್ರತಿ ದಿನ ₹100 ಪರಿಹಾರ ಸಿಗುತ್ತದೆ. ದೂರು ದಾಖಲಿಸಲೇ?",
    },
    "rights_not_debited": {
        "say": "Your {m_amount} payment to {cp} failed, but your money never left your account. Nothing is lost. You can simply try again.",
        "en": "Your {m_amount} payment to {cp} failed, but the money never left your account. Nothing is lost — you can simply try again.",
        "hi": "{cp} को भेजा {m_amount} का पेमेंट फ़ेल हुआ, पर पैसा आपके खाते से कटा ही नहीं। कुछ नहीं गया — आप फिर से भेज सकती हैं।",
        "kn": "{cp} ಗೆ ಕಳುಹಿಸಿದ {m_amount} ಪೇಮೆಂಟ್ ವಿಫಲವಾಗಿದೆ, ಆದರೆ ಹಣ ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹೋಗಿಲ್ಲ. ಏನೂ ನಷ್ಟವಿಲ್ಲ — ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಬಹುದು.",
    },
    "rights_resolved": {
        "say": "Your {m_amount} payment to {cp} was already reversed. The money is back in your account.",
        "en": "Your {m_amount} payment to {cp} was already reversed — the money is back in your account.",
        "hi": "{cp} को भेजा {m_amount} पहले ही वापस आ चुका है — पैसा आपके खाते में है।",
        "kn": "{cp} ಗೆ ಕಳುಹಿಸಿದ {m_amount} ಈಗಾಗಲೇ ವಾಪಸ್ ಬಂದಿದೆ — ಹಣ ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿದೆ.",
    },
    "pending_in": {
        "say": "The {m_amount} from {cp} is still pending. I am not counting it until it arrives. Their bank must credit it or send it back by {d_deadline}.",
        "en": "The {m_amount} from {cp} is still pending. I'm not counting it in your money until it arrives. Their bank must credit it or return it by {d_deadline}.",
        "hi": "{cp} से आने वाले {m_amount} अभी पेंडिंग हैं। जब तक पैसा आ न जाए, मैं इसे नहीं गिन रही। बैंक को {d_deadline} तक इसे जमा करना या लौटाना होगा।",
        "kn": "{cp} ಇಂದ ಬರಬೇಕಾದ {m_amount} ಇನ್ನೂ ಬಾಕಿ ಇದೆ. ಹಣ ಬರುವವರೆಗೆ ನಾನು ಇದನ್ನು ಲೆಕ್ಕಕ್ಕೆ ತೆಗೆದುಕೊಳ್ಳುವುದಿಲ್ಲ. ಬ್ಯಾಂಕ್ {d_deadline} ಒಳಗೆ ಜಮೆ ಮಾಡಬೇಕು ಅಥವಾ ಹಿಂತಿರುಗಿಸಬೇಕು.",
    },
    "txn_found": {
        "say": "I found it. {m_amount} {dir_en} {cp} on {d_when}. Status: {status_en}.",
        "en": "Found it: {m_amount} {dir_en} {cp} on {d_when}. Status: {status_en}.",
        "hi": "मिल गया: {d_when} को {cp} {dir_hi} {m_amount}। स्थिति: {status_hi}।",
        "kn": "ಸಿಕ್ಕಿತು: {d_when} ರಂದು {cp} {dir_kn} {m_amount}. ಸ್ಥಿತಿ: {status_kn}.",
    },
    "txn_none": {
        "say": "I could not find that payment. Tell me the amount or the name, for example, the 2,000 to Balaji.",
        "en": "I couldn't find that payment. Tell me the amount or the name — for example, “the ₹2,000 to Balaji”.",
        "hi": "वह पेमेंट नहीं मिला। रकम या नाम बताइए — जैसे “बालाजी को ₹2,000”।",
        "kn": "ಆ ಪೇಮೆಂಟ್ ಸಿಗಲಿಲ್ಲ. ಮೊತ್ತ ಅಥವಾ ಹೆಸರು ಹೇಳಿ — ಉದಾ. “ಬಾಲಾಜಿಗೆ ₹2,000”.",
    },
    "no_failed": {
        "say": "Good news. I see no failed payment where money was taken from your account.",
        "en": "Good news — I see no failed payment where money was taken from your account.",
        "hi": "अच्छी खबर — ऐसा कोई फ़ेल पेमेंट नहीं दिखा जिसमें आपका पैसा कटा हो।",
        "kn": "ಒಳ್ಳೆಯ ಸುದ್ದಿ — ಹಣ ಕಡಿತವಾದ ಯಾವುದೇ ವಿಫಲ ಪೇಮೆಂಟ್ ಕಾಣುತ್ತಿಲ್ಲ.",
    },
    "case_readback": {
        "say": "Let me read it back. A complaint for the {m_amount} payment to {cp} that failed on {d_when}. Shall I raise it? Say yes or no.",
        "en": "Let me read it back: a complaint for the {m_amount} payment to {cp} that failed on {d_when}. Shall I raise it? Yes or no?",
        "hi": "मैं दोहराती हूँ: {d_when} को {cp} को भेजे {m_amount} के फ़ेल पेमेंट की शिकायत। क्या मैं दर्ज करूँ? हाँ या नहीं?",
        "kn": "ಮತ್ತೊಮ್ಮೆ ಓದುತ್ತೇನೆ: {d_when} ರಂದು {cp} ಗೆ ಕಳುಹಿಸಿದ {m_amount} ವಿಫಲ ಪೇಮೆಂಟ್ ಬಗ್ಗೆ ದೂರು. ದಾಖಲಿಸಲೇ? ಹೌದು ಅಥವಾ ಬೇಡ?",
    },
    "case_which": {
        "say": "Sure, I will raise it. Which payment is it about? Tell me the amount, who it was to, and the date. {opts_say}",
        "en": "Sure, I will raise it. Which payment is it about? Tell me the amount, who it was to, and the date. {opts}",
        "hi": "ज़रूर। यह किस पेमेंट के बारे में है? रकम, किसको और कब, बताइए। {opts}",
        "kn": "ಖಂಡಿತ. ಯಾವ ಪೇಮೆಂಟ್ ಬಗ್ಗೆ? ಮೊತ್ತ, ಯಾರಿಗೆ ಮತ್ತು ದಿನಾಂಕ ಹೇಳಿ. {opts}",
    },
    "case_readback_generic": {
        "say": "Let me read it back. A complaint saying: {desc}. Shall I raise it? Say yes or no.",
        "en": "Let me read it back — a complaint saying: “{desc}”. Shall I raise it? Yes or no?",
        "hi": "मैं दोहराती हूँ — शिकायत: “{desc}”। क्या मैं दर्ज करूँ? हाँ या नहीं?",
        "kn": "ಮತ್ತೊಮ್ಮೆ ಓದುತ್ತೇನೆ — ದೂರು: “{desc}”. ದಾಖಲಿಸಲೇ? ಹೌದು ಅಥವಾ ಬೇಡ?",
    },
    "case_ask_what": {
        "say": "Sure. What is the complaint about? For example, a failed payment, money pending, or a wrong transfer.",
        "en": "Sure. What is the complaint about? For example: a failed payment, money pending, or a wrong transfer.",
        "hi": "ज़रूर। शिकायत किस बारे में है? जैसे: फ़ेल पेमेंट, अटका पैसा या गलत ट्रांसफ़र।",
        "kn": "ಖಂಡಿತ. ದೂರು ಯಾವುದರ ಬಗ್ಗೆ? ಉದಾ: ವಿಫಲ ಪೇಮೆಂಟ್, ಬಾಕಿ ಹಣ ಅಥವಾ ತಪ್ಪು ವರ್ಗಾವಣೆ.",
    },
    "case_created": {
        "say": "Done. Your complaint number is {case_id_spoken}. I will keep you updated. The bank's deadline is on screen.",
        "en": "Done. Your complaint {case_id} is raised. You can follow every step on screen — the RBI deadline clock is running.",
        "hi": "हो गया, आपकी शिकायत {case_id} दर्ज हो गई है। हर कदम स्क्रीन पर दिखेगा — RBI की समय-सीमा की घड़ी चल रही है।",
        "kn": "ಆಯಿತು, ನಿಮ್ಮ ದೂರು {case_id} ದಾಖಲಾಗಿದೆ. ಪ್ರತಿ ಹಂತ ಪರದೆಯ ಮೇಲೆ ಕಾಣುತ್ತದೆ — RBI ಗಡುವಿನ ಗಡಿಯಾರ ನಡೆಯುತ್ತಿದೆ.",
    },
    "case_dedupe": {
        "say": "You already have a complaint for this payment, number {case_id_spoken}. Its status is {status_en}. I did not open a second one.",
        "en": "You already have complaint {case_id} for this payment (status: {status_en}). I didn't open a duplicate.",
        "hi": "इस पेमेंट के लिए आपकी शिकायत {case_id} पहले से है (स्थिति: {status_hi})। मैंने दूसरी नहीं खोली।",
        "kn": "ಈ ಪೇಮೆಂಟ್‌ಗೆ ನಿಮ್ಮ ದೂರು {case_id} ಈಗಾಗಲೇ ಇದೆ (ಸ್ಥಿತಿ: {status_kn}). ನಾನು ಇನ್ನೊಂದು ತೆರೆಯಲಿಲ್ಲ.",
    },
    "cancelled": {
        "say": "Okay, I have not done anything. Ask me whenever you are ready.",
        "en": "Okay, I haven't done anything. Ask me whenever you're ready.",
        "hi": "ठीक है, मैंने कुछ नहीं किया। जब चाहें, फिर कहिए।",
        "kn": "ಸರಿ, ನಾನು ಏನೂ ಮಾಡಿಲ್ಲ. ಬೇಕಾದಾಗ ಮತ್ತೆ ಹೇಳಿ.",
    },
    "nothing_pending": {
        "say": "There is nothing waiting for a yes right now. What would you like to do?",
        "en": "There's nothing waiting for a yes right now. What would you like to do?",
        "hi": "अभी किसी बात की पुष्टि बाकी नहीं है। आप क्या करना चाहेंगी?",
        "kn": "ಈಗ ಖಚಿತಪಡಿಸಲು ಏನೂ ಬಾಕಿ ಇಲ್ಲ. ನೀವು ಏನು ಮಾಡಬೇಕು?",
    },
    "case_status": {
        "say": "Complaint {case_id_spoken} is {status_en}. Last update: {last}.",
        "en": "Complaint {case_id} is {status_en}. Last update: {last}.",
        "hi": "शिकायत {case_id} की स्थिति: {status_hi}। आख़िरी अपडेट: {last}।",
        "kn": "ದೂರು {case_id} ಸ್ಥಿತಿ: {status_kn}. ಕೊನೆಯ ಅಪ್‌ಡೇಟ್: {last}.",
    },
    "case_none": {
        "say": "You have no open complaints right now.",
        "en": "You have no open complaints right now.",
        "hi": "अभी आपकी कोई खुली शिकायत नहीं है।",
        "kn": "ಈಗ ನಿಮ್ಮ ಯಾವುದೇ ತೆರೆದ ದೂರು ಇಲ್ಲ.",
    },
    "scan_danger": {
        "say": "This is very likely a scam: {pattern}. Do not pay, do not share your PIN, and do not click any link.",
        "en": "Very likely a scam ({pattern}). Don't pay, don't share your PIN, don't click any link.",
        "hi": "यह लगभग पक्का धोखा है। पैसे मत भेजिए, PIN मत बताइए, कोई लिंक मत खोलिए।",
        "kn": "ಇದು ಬಹುತೇಕ ಮೋಸ. ಹಣ ಕಳುಹಿಸಬೇಡಿ, PIN ಹೇಳಬೇಡಿ, ಯಾವುದೇ ಲಿಂಕ್ ತೆರೆಯಬೇಡಿ.",
    },
    "scan_caution": {
        "say": "Be careful. {headline} Check with the person directly before you do anything.",
        "en": "Be careful. {headline} Check with the person directly before you do anything.",
        "hi": "सावधान रहिए। कुछ भी करने से पहले उस व्यक्ति से सीधे पक्का कर लीजिए।",
        "kn": "ಎಚ್ಚರಿಕೆ. ಏನಾದರೂ ಮಾಡುವ ಮೊದಲು ಆ ವ್ಯಕ್ತಿಯೊಂದಿಗೆ ನೇರವಾಗಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.",
    },
    "scan_safe": {
        "say": "I found no warning signs in this message. Still, never share your PIN or OTP.",
        "en": "I found no warning signs in this message. Still — never share your PIN or OTP.",
        "hi": "इस मैसेज में कोई ख़तरे का निशान नहीं मिला। फिर भी, PIN या OTP कभी मत बताइए।",
        "kn": "ಈ ಮೆಸೇಜ್‌ನಲ್ಲಿ ಅಪಾಯದ ಸೂಚನೆ ಕಾಣಲಿಲ್ಲ. ಆದರೂ PIN ಅಥವಾ OTP ಯಾರಿಗೂ ಹೇಳಬೇಡಿ.",
    },
    "scan_ask": {
        "say": "Sure. Paste or read out the message, starting with: check this message.",
        "en": "Sure — paste the message after “check this message:” or open Scam X-Ray.",
        "hi": "ज़रूर — “check this message:” के बाद मैसेज चिपकाइए, या Scam X-Ray खोलिए।",
        "kn": "ಖಂಡಿತ — “check this message:” ನಂತರ ಮೆಸೇಜ್ ಅಂಟಿಸಿ, ಅಥವಾ Scam X-Ray ತೆರೆಯಿರಿ.",
    },
    "gh_readback": {
        "say": "I am sorry this happened. First, call 1930 right now, it is free. Shall I also raise an urgent fraud complaint and write your cybercrime report, with what you just told me? Say yes or no.",
        "en": "I'm sorry this happened. First, call 1930 right now — it's free. Shall I also raise an urgent fraud complaint and write your cybercrime report, with what you told me: “{desc}”? Yes or no?",
        "hi": "बहुत अफ़सोस है। पहले अभी 1930 पर कॉल कीजिए, यह मुफ़्त है। क्या मैं आपकी बात के साथ ज़रूरी धोखाधड़ी शिकायत और साइबर-क्राइम रिपोर्ट दर्ज करूँ: “{desc}”? हाँ या नहीं?",
        "kn": "ಕ್ಷಮಿಸಿ. ಮೊದಲು ಈಗಲೇ 1930 ಗೆ ಕರೆ ಮಾಡಿ, ಉಚಿತ. ನೀವು ಹೇಳಿದ್ದನ್ನು ಸೇರಿಸಿ ತುರ್ತು ಮೋಸದ ದೂರು ಮತ್ತು ಸೈಬರ್ ಕ್ರೈಂ ವರದಿ ದಾಖಲಿಸಲೇ: “{desc}”? ಹೌದು ಅಥವಾ ಬೇಡ?",
    },
    "gh_started": {
        "say": "I am sorry this happened. Act now. Call 1930 immediately. I have opened an urgent fraud complaint, {case_id_spoken}, and written your police report.",
        "en": "I'm sorry this happened. Act now: call 1930 immediately. I've opened urgent fraud complaint {case_id} and written your cybercrime report — the steps are on screen.",
        "hi": "बहुत अफ़सोस है। अभी तुरंत 1930 पर कॉल कीजिए। मैंने ज़रूरी धोखाधड़ी शिकायत {case_id} दर्ज कर दी है और आपकी साइबर-क्राइम रिपोर्ट तैयार है — कदम स्क्रीन पर हैं।",
        "kn": "ಕ್ಷಮಿಸಿ, ಹೀಗಾಗಬಾರದಿತ್ತು. ತಕ್ಷಣ 1930 ಗೆ ಕರೆ ಮಾಡಿ. ನಾನು ತುರ್ತು ಮೋಸದ ದೂರು {case_id} ದಾಖಲಿಸಿದ್ದೇನೆ ಮತ್ತು ನಿಮ್ಮ ಸೈಬರ್ ಕ್ರೈಂ ವರದಿ ಸಿದ್ಧ — ಹಂತಗಳು ಪರದೆಯ ಮೇಲಿವೆ.",
    },
    "today": {
        "say": "Today you earned {m_earned} from {count} payments and spent {m_spent}. You can safely spend {m_sts}.",
        "en": "Today you earned {m_earned} from {count} payments and spent {m_spent}. Safe to spend: {m_sts}.",
        "hi": "आज आपने {count} पेमेंट से {m_earned} कमाए और {m_spent} खर्च किए। सुरक्षित खर्च: {m_sts}।",
        "kn": "ಇಂದು {count} ಪೇಮೆಂಟ್‌ಗಳಿಂದ {m_earned} ಗಳಿಸಿದ್ದೀರಿ, {m_spent} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ. ಸುರಕ್ಷಿತ ಖರ್ಚು: {m_sts}.",
    },
    "week": {
        "say": "This week you earned {m_earned} and spent {m_spent}. This month your net is {m_net}.",
        "en": "This week you earned {m_earned} and spent {m_spent}. This month's net: {m_net}.",
        "hi": "इस हफ़्ते आपने {m_earned} कमाए और {m_spent} खर्च किए। इस महीने की बचत: {m_net}।",
        "kn": "ಈ ವಾರ {m_earned} ಗಳಿಸಿ {m_spent} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ. ಈ ತಿಂಗಳ ನಿವ್ವಳ: {m_net}.",
    },
    "safe_to_spend": {
        "say": "You can safely spend {m_sts}. That is your balance of {m_bal} minus {m_commit} for bills due this week. I did not count {m_pending} that is still pending.",
        "en": "You can safely spend {m_sts}: balance {m_bal} minus {m_commit} for bills due in the next 7 days. Pending money ({m_pending}) isn't counted until it arrives.",
        "hi": "आप {m_sts} आराम से खर्च कर सकती हैं: बैलेंस {m_bal} में से अगले 7 दिन के बिल {m_commit} घटाकर। पेंडिंग पैसा ({m_pending}) आने तक नहीं गिना।",
        "kn": "ನೀವು {m_sts} ಸುರಕ್ಷಿತವಾಗಿ ಖರ್ಚು ಮಾಡಬಹುದು: ಬ್ಯಾಲೆನ್ಸ್ {m_bal} ರಿಂದ ಮುಂದಿನ 7 ದಿನಗಳ ಬಿಲ್ {m_commit} ಕಳೆದು. ಬಾಕಿ ಹಣ ({m_pending}) ಬರುವವರೆಗೆ ಲೆಕ್ಕಕ್ಕಿಲ್ಲ.",
    },
    "afford_yes": {
        "say": "Yes, you can spend {m_amount} on {purpose}. You will still have {m_left} safe to spend.",
        "en": "Yes, you can spend {m_amount} on {purpose}. You'll still have {m_left} safe to spend.",
        "hi": "हाँ, आप {purpose} पर {m_amount} खर्च कर सकती हैं। फिर भी {m_left} सुरक्षित बचेंगे।",
        "kn": "ಹೌದು ✅ {purpose} ಗೆ {m_amount} ಖರ್ಚು ಮಾಡಬಹುದು. ಆಗಲೂ {m_left} ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಯುತ್ತದೆ.",
    },
    "afford_tight": {
        "say": "It is tight. {m_amount} on {purpose} works by {d_by} only if sales stay normal. See the options on screen.",
        "en": "It's tight. {m_amount} on {purpose} works by {d_by} only if sales stay normal. See the options below.",
        "hi": "थोड़ा मुश्किल है। {purpose} पर {m_amount} {d_by} तक तभी हो पाएगा जब बिक्री सामान्य रहे। नीचे विकल्प देखिए।",
        "kn": "ಸ್ವಲ್ಪ ಕಷ್ಟ. {purpose} ಗೆ {m_amount} {d_by} ಒಳಗೆ ಸಾಧ್ಯ, ಮಾರಾಟ ಸಾಮಾನ್ಯವಾಗಿದ್ದರೆ ಮಾತ್ರ. ಕೆಳಗಿನ ಆಯ್ಕೆಗಳನ್ನು ನೋಡಿ.",
    },
    "afford_short": {
        "say": "Not yet. You are about {m_short} short for {purpose} by {d_by}. I have some options on screen.",
        "en": "Not yet — you're about {m_short} short for {purpose} by {d_by}. Here are some options.",
        "hi": "अभी नहीं — {d_by} तक {purpose} के लिए लगभग {m_short} कम पड़ रहे हैं। ये विकल्प देखिए।",
        "kn": "ಈಗಲೇ ಇಲ್ಲ — {d_by} ಒಳಗೆ {purpose} ಗೆ ಸುಮಾರು {m_short} ಕಡಿಮೆ ಇದೆ. ಈ ಆಯ್ಕೆಗಳನ್ನು ನೋಡಿ.",
    },
    "afford_ask": {
        "say": "How much is the payment, and what is it for? For example, 8,000 to your supplier.",
        "en": "How much is the payment, and what is it for? For example: “₹8,000 to my supplier”.",
        "hi": "कितना और किस चीज़ पर खर्च करना है? जैसे: “फ्रिज के लिए ₹8,000”।",
        "kn": "ಎಷ್ಟು ಮತ್ತು ಯಾವುದಕ್ಕೆ ಖರ್ಚು ಮಾಡಬೇಕು? ಉದಾ: “ಫ್ರಿಜ್‌ಗೆ ₹8,000”.",
    },
    "savings_status": {
        "say": "You have saved {m_saved} of {m_target} for {goal}. At this pace you will likely reach it in about {weeks} weeks.",
        "en": "You've saved {m_saved} of {m_target} for {goal}. At this pace you'll most likely get there in about {weeks} weeks (fast case {weeks_fast}, slow case {weeks_slow}).",
        "hi": "{goal} के लिए {m_target} में से {m_saved} जमा हो गए हैं। इसी रफ़्तार से लगभग {weeks} हफ़्ते में पहुँच जाएँगी (जल्दी हुआ तो {weeks_fast}, धीमे चला तो {weeks_slow})।",
        "kn": "{goal} ಗಾಗಿ {m_target} ರಲ್ಲಿ {m_saved} ಉಳಿಸಿದ್ದೀರಿ. ಇದೇ ವೇಗದಲ್ಲಿ ಸುಮಾರು {weeks} ವಾರಗಳಲ್ಲಿ ತಲುಪುತ್ತೀರಿ (ಬೇಗ ಆದರೆ {weeks_fast}, ನಿಧಾನವಾದರೆ {weeks_slow}).",
    },
    "savings_none": {
        "say": "You have no savings goal yet. Tell me what you are saving for and how much.",
        "en": "You don't have a savings goal yet. Tell me what you're saving for and how much.",
        "hi": "अभी कोई बचत लक्ष्य नहीं है। बताइए किस चीज़ के लिए और कितना बचाना है।",
        "kn": "ಇನ್ನೂ ಉಳಿತಾಯ ಗುರಿ ಇಲ್ಲ. ಯಾವುದಕ್ಕೆ ಮತ್ತು ಎಷ್ಟು ಉಳಿಸಬೇಕು ಹೇಳಿ.",
    },
    "savings_readback": {
        "say": "Let me check. Change your savings for {goal} to {rule_en}. You would likely reach it in about {weeks} weeks. Shall I change it?",
        "en": "Change your savings for {goal} to {rule_en}? You'd most likely reach it in about {weeks} weeks. Shall I change it?",
        "hi": "{goal} की बचत बदलकर {rule_hi} कर दूँ? इससे लगभग {weeks} हफ़्ते में लक्ष्य पूरा होगा। बदल दूँ?",
        "kn": "{goal} ಉಳಿತಾಯವನ್ನು {rule_kn} ಗೆ ಬದಲಿಸಲೇ? ಸುಮಾರು {weeks} ವಾರಗಳಲ್ಲಿ ಗುರಿ ತಲುಪುತ್ತೀರಿ. ಬದಲಿಸಲೇ?",
    },
    "savings_changed": {
        "say": "Done. Your savings are now {rule_en}.",
        "en": "Done. Your savings are now {rule_en}.",
        "hi": "हो गया, अब आपकी बचत: {rule_hi}।",
        "kn": "ಆಯಿತು, ಈಗ ನಿಮ್ಮ ಉಳಿತಾಯ: {rule_kn}.",
    },
    "savings_ask": {
        "say": "How would you like to save? For example, 5 percent of every sale, or 500 rupees a week.",
        "en": "How would you like to save? For example: “5% of every sale” or “₹500 a week”.",
        "hi": "कैसे बचाना चाहेंगी? जैसे: “हर बिक्री का 5%” या “हर हफ़्ते ₹500”।",
        "kn": "ಹೇಗೆ ಉಳಿಸಬೇಕು? ಉದಾ: “ಪ್ರತಿ ಮಾರಾಟದ 5%” ಅಥವಾ “ವಾರಕ್ಕೆ ₹500”.",
    },
    "credit_comfortable": {
        "say": "A loan of {m_amount} for {months} months means an EMI of about {m_emi}. That is comfortable even in a slow month. This is only an estimate, not an offer.",
        "en": "A {m_amount} loan for {months} months ≈ {m_emi}/month EMI. That's comfortable even in a slow month. Illustrative only — not a loan offer.",
        "hi": "{months} महीने के लिए {m_amount} के लोन की EMI लगभग {m_emi} होगी। धीमे महीने में भी यह आराम से भर पाएँगी। यह सिर्फ़ अनुमान है, ऑफ़र नहीं।",
        "kn": "{months} ತಿಂಗಳಿಗೆ {m_amount} ಸಾಲಕ್ಕೆ EMI ಸುಮಾರು {m_emi}. ನಿಧಾನದ ತಿಂಗಳಲ್ಲೂ ಇದು ಆರಾಮ. ಇದು ಕೇವಲ ಅಂದಾಜು, ಆಫರ್ ಅಲ್ಲ.",
    },
    "credit_stretch": {
        "say": "A loan of {m_amount} for {months} months means an EMI of about {m_emi}. That is a stretch in a slow month. About {m_suggest} would be safer.",
        "en": "A {m_amount} loan for {months} months ≈ {m_emi}/month EMI. That's a stretch in a slow month — about {m_suggest} would be safer. Illustrative only.",
        "hi": "{months} महीने के लिए {m_amount} के लोन की EMI लगभग {m_emi} होगी। धीमे महीने में यह भारी पड़ सकती है — लगभग {m_suggest} ज़्यादा सुरक्षित रहेगा।",
        "kn": "{months} ತಿಂಗಳಿಗೆ {m_amount} ಸಾಲಕ್ಕೆ EMI ಸುಮಾರು {m_emi}. ನಿಧಾನದ ತಿಂಗಳಲ್ಲಿ ಇದು ಭಾರ — ಸುಮಾರು {m_suggest} ಹೆಚ್ಚು ಸುರಕ್ಷಿತ.",
    },
    "credit_risky": {
        "say": "A loan of {m_amount} for {months} months means an EMI of about {m_emi}. That is risky for your slow months. About {m_suggest} would be safer.",
        "en": "A {m_amount} loan for {months} months ≈ {m_emi}/month EMI. That's risky in your slow months — about {m_suggest} would be safer. Illustrative only.",
        "hi": "{months} महीने के लिए {m_amount} के लोन की EMI लगभग {m_emi} होगी। धीमे महीनों में यह जोखिम भरा है — लगभग {m_suggest} सुरक्षित रहेगा।",
        "kn": "{months} ತಿಂಗಳಿಗೆ {m_amount} ಸಾಲಕ್ಕೆ EMI ಸುಮಾರು {m_emi}. ನಿಧಾನದ ತಿಂಗಳುಗಳಲ್ಲಿ ಇದು ಅಪಾಯಕಾರಿ — ಸುಮಾರು {m_suggest} ಸುರಕ್ಷಿತ.",
    },
    "credit_ask": {
        "say": "How much would you like to borrow, and for how many months?",
        "en": "How much would you like to borrow, and for how many months?",
        "hi": "कितना लोन चाहिए, और कितने महीनों के लिए?",
        "kn": "ಎಷ್ಟು ಸಾಲ ಬೇಕು, ಎಷ್ಟು ತಿಂಗಳಿಗೆ?",
    },
    "policy_yes": {
        "say": "Yes, it is covered under {product}. {answer_short}",
        "en": "Yes — covered under {product}. {answer}",
        "hi": "हाँ — {product} में यह कवर है (क्लॉज़ {clause})।",
        "kn": "ಹೌದು — {product} ನಲ್ಲಿ ಇದು ಕವರ್ ಆಗಿದೆ (ಕ್ಲಾಸ್ {clause}).",
    },
    "policy_partly": {
        "say": "Partly covered under {product}, with conditions. {answer_short}",
        "en": "Partly — covered under {product} with conditions. {answer}",
        "hi": "आंशिक रूप से — {product} में शर्तों के साथ कवर है (क्लॉज़ {clause})।",
        "kn": "ಭಾಗಶಃ — {product} ನಲ್ಲಿ ಷರತ್ತುಗಳೊಂದಿಗೆ ಕವರ್ (ಕ್ಲಾಸ್ {clause}).",
    },
    "policy_no": {
        "say": "No, that is not covered under {product}. {answer_short}",
        "en": "No — not covered under {product}. {answer}",
        "hi": "नहीं — {product} में यह कवर नहीं है (क्लॉज़ {clause})।",
        "kn": "ಇಲ್ಲ — {product} ನಲ್ಲಿ ಇದು ಕವರ್ ಆಗಿಲ್ಲ (ಕ್ಲಾಸ್ {clause}).",
    },
    "policy_unclear": {
        "say": "The policy does not clearly say. Please check the full policy or ask the insurer.",
        "en": "The policy doesn't clearly say. {answer}",
        "hi": "पॉलिसी में साफ़ नहीं लिखा है। पूरी पॉलिसी देखिए या बीमा कंपनी से पूछिए।",
        "kn": "ಪಾಲಿಸಿಯಲ್ಲಿ ಸ್ಪಷ್ಟವಾಗಿ ಇಲ್ಲ. ಪೂರ್ಣ ಪಾಲಿಸಿ ನೋಡಿ ಅಥವಾ ವಿಮಾ ಕಂಪನಿಯನ್ನು ಕೇಳಿ.",
    },
    "lang_switched": {
        "say": "Okay. I will show my replies in {lang_name}.",
        "en": "Okay — I'll reply in English.",
        "hi": "ठीक है — अब मैं हिंदी में जवाब दूँगी।",
        "kn": "ಸರಿ — ಇನ್ನು ಮುಂದೆ ಕನ್ನಡದಲ್ಲಿ ಉತ್ತರಿಸುತ್ತೇನೆ.",
    },
    "nav_open": {
        "say": "Opening {screen_en}.",
        "en": "Opening {screen_en}.",
        "hi": "{screen_hi} खोल रही हूँ।",
        "kn": "{screen_kn} ತೆರೆಯುತ್ತಿದ್ದೇನೆ.",
    },
    "thanks": {
        "say": "You are welcome. I am here whenever you need me.",
        "en": "You're welcome. I'm here whenever you need me.",
        "hi": "आपका स्वागत है. जब ज़रूरत हो, मैं यहीं हूँ।",
        "kn": "ಪರವಾಗಿಲ್ಲ. ಬೇಕಾದಾಗ ನಾನು ಇಲ್ಲೇ ಇದ್ದೇನೆ.",
    },
    "how_are_you": {
        "say": "I am well, thank you. How is business today?",
        "en": "I'm well, thank you! How's business today?",
        "hi": "मैं ठीक हूँ, धन्यवाद! आज धंधा कैसा चल रहा है?",
        "kn": "ನಾನು ಚೆನ್ನಾಗಿದ್ದೇನೆ, ಧನ್ಯವಾದ! ಇಂದು ವ್ಯಾಪಾರ ಹೇಗಿದೆ?",
    },
    "unknown": {
        "say": "Hmm, could you say that once more, a little differently?",
        "en": "Hmm, could you say that once more, a little differently?",
        "hi": "माफ़ कीजिए, मैं समझ नहीं पाई। आप आज की कमाई, फ़ेल पेमेंट, शिकायत या शक वाले मैसेज के बारे में पूछ सकती हैं।",
        "kn": "ಕ್ಷಮಿಸಿ, ಅರ್ಥವಾಗಲಿಲ್ಲ. ಇಂದಿನ ಗಳಿಕೆ, ವಿಫಲ ಪೇಮೆಂಟ್, ದೂರು ಅಥವಾ ಅನುಮಾನದ ಮೆಸೇಜ್ ಬಗ್ಗೆ ಕೇಳಬಹುದು.",
    },
}

STATUS = {
    "submitted": {"en": "submitted", "hi": "दर्ज", "kn": "ದಾಖಲಾಗಿದೆ"},
    "verified": {"en": "verified", "hi": "जाँची गई", "kn": "ಪರಿಶೀಲಿಸಲಾಗಿದೆ"},
    "in_review": {"en": "under review", "hi": "जाँच में", "kn": "ಪರಿಶೀಲನೆಯಲ್ಲಿ"},
    "action_required": {"en": "waiting for you", "hi": "आपकी ज़रूरत", "kn": "ನಿಮ್ಮ ಕ್ರಮ ಬೇಕು"},
    "resolved": {"en": "resolved", "hi": "सुलझ गई", "kn": "ಪರಿಹಾರವಾಗಿದೆ"},
    "rejected": {"en": "rejected", "hi": "अस्वीकार", "kn": "ತಿರಸ್ಕೃತ"},
    "escalated": {"en": "escalated", "hi": "आगे भेजी गई", "kn": "ಮೇಲ್ಮಟ್ಟಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ"},
    "success": {"en": "successful", "hi": "सफल", "kn": "ಯಶಸ್ವಿ"},
    "pending": {"en": "pending", "hi": "पेंडिंग", "kn": "ಬಾಕಿ"},
    "failed": {"en": "failed", "hi": "फ़ेल", "kn": "ವಿಫಲ"},
    "reversed": {"en": "reversed (money back)", "hi": "वापस आ गया", "kn": "ಹಣ ವಾಪಸ್"},
}

DIRECTION = {"out": {"en": "to", "hi": "को भेजे", "kn": "ಗೆ ಕಳುಹಿಸಿದ"},
             "in": {"en": "from", "hi": "से मिले", "kn": "ಇಂದ ಬಂದ"}}

SCREENS = {
    "home": ("/app", {"en": "Home", "hi": "होम", "kn": "ಮುಖಪುಟ"}),
    "payments": ("/app/payments", {"en": "Payments", "hi": "पेमेंट", "kn": "ಪೇಮೆಂಟ್‌ಗಳು"}),
    "cases": ("/app/cases", {"en": "Complaints", "hi": "शिकायतें", "kn": "ದೂರುಗಳು"}),
    "trust": ("/app/trust", {"en": "Safety (Scam X-Ray)", "hi": "सुरक्षा (स्कैम एक्स-रे)", "kn": "ಸುರಕ್ಷತೆ (ಸ್ಕ್ಯಾಮ್ ಎಕ್ಸ್-ರೇ)"}),
    "money": ("/app/money", {"en": "Money insights", "hi": "पैसों का हिसाब", "kn": "ಹಣದ ಲೆಕ್ಕ"}),
    "savings": ("/app/savings", {"en": "Savings", "hi": "बचत", "kn": "ಉಳಿತಾಯ"}),
    "credit": ("/app/credit", {"en": "Loans", "hi": "लोन", "kn": "ಸಾಲ"}),
    "insurance": ("/app/insurance", {"en": "Insurance", "hi": "बीमा", "kn": "ವಿಮೆ"}),
    "settings": ("/app/settings", {"en": "Settings", "hi": "सेटिंग्स", "kn": "ಸೆಟ್ಟಿಂಗ್ಸ್"}),
}

SUGGESTIONS: dict[str, dict[str, list[str]]] = {
    "default": {"en": ["How much did I earn today?", "Any failed payments?", "Check a message for scam"],
                "hi": ["आज कितना कमाया?", "कोई पेमेंट फ़ेल हुआ?", "मैसेज जाँचो"],
                "kn": ["ಇಂದು ಎಷ್ಟು ಗಳಿಸಿದೆ?", "ಯಾವುದಾದರೂ ಪೇಮೆಂಟ್ ವಿಫಲವಾಯಿತೇ?", "ಮೆಸೇಜ್ ಪರೀಕ್ಷಿಸಿ"]},
    "rights": {"en": ["Raise a complaint", "When will I get it back?", "What is safe to spend?"],
               "hi": ["शिकायत दर्ज करो", "पैसा कब वापस आएगा?", "कितना खर्च कर सकती हूँ?"],
               "kn": ["ದೂರು ದಾಖಲಿಸಿ", "ಹಣ ಯಾವಾಗ ವಾಪಸ್?", "ಎಷ್ಟು ಖರ್ಚು ಮಾಡಬಹುದು?"]},
    "confirm": {"en": ["Yes", "No"], "hi": ["हाँ", "नहीं"], "kn": ["ಹೌದು", "ಬೇಡ"]},
    "case": {"en": ["What's my complaint status?", "Any failed payments?", "What is safe to spend?"],
             "hi": ["मेरी शिकायत का क्या हुआ?", "कोई पेमेंट फ़ेल हुआ?", "कितना खर्च कर सकती हूँ?"],
             "kn": ["ನನ್ನ ದೂರಿನ ಸ್ಥಿತಿ?", "ಯಾವುದಾದರೂ ಪೇಮೆಂಟ್ ವಿಫಲವಾಯಿತೇ?", "ಎಷ್ಟು ಖರ್ಚು ಮಾಡಬಹುದು?"]},
    "money": {"en": ["Can I pay my supplier ₹8,000 this week?", "Any failed payments?", "How is my savings goal?"],
              "hi": ["क्या इस हफ़्ते सप्लायर को ₹8,000 दे सकती हूँ?", "मेरी बचत कैसी चल रही है?", "इस हफ़्ते की कमाई"],
              "kn": ["ಈ ವಾರ ಸಪ್ಲೈಯರ್‌ಗೆ ₹8,000 ಕೊಡಬಹುದೇ?", "ನನ್ನ ಉಳಿತಾಯ ಹೇಗಿದೆ?", "ಈ ವಾರದ ಗಳಿಕೆ"]},
    "safety": {"en": ["I was cheated", "Is this a scam?", "Never share PIN — why?"],
               "hi": ["मेरे साथ धोखा हुआ", "क्या ये धोखा है?", "PIN क्यों नहीं बताना?"],
               "kn": ["ನನಗೆ ಮೋಸ ಆಯಿತು", "ಇದು ಮೋಸವೇ?", "PIN ಯಾಕೆ ಹೇಳಬಾರದು?"]},
    "savings": {"en": ["Save 10% of every sale", "Save ₹500 a week", "How much can I safely spend today?"],
                "hi": ["हर बिक्री का 10% बचाओ", "हर हफ़्ते ₹500 बचाओ", "क्या अभी ₹3,000 खर्च कर सकती हूँ?"],
                "kn": ["ಪ್ರತಿ ಮಾರಾಟದ 10% ಉಳಿಸಿ", "ವಾರಕ್ಕೆ ₹500 ಉಳಿಸಿ", "ಈಗ ₹3,000 ಖರ್ಚು ಮಾಡಬಹುದೇ?"]},
    "credit": {"en": ["Loan of ₹25,000 for 12 months", "What is safe to spend?", "Is fire covered in shop insurance?"],
               "hi": ["₹25,000 का लोन 12 महीने के लिए", "कितना खर्च कर सकती हूँ?", "क्या दुकान बीमा में आग कवर है?"],
               "kn": ["12 ತಿಂಗಳಿಗೆ ₹25,000 ಸಾಲ", "ಎಷ್ಟು ಖರ್ಚು ಮಾಡಬಹುದು?", "ಅಂಗಡಿ ವಿಮೆಯಲ್ಲಿ ಬೆಂಕಿ ಕವರ್ ಆಗಿದೆಯೇ?"]},
    "policy": {"en": ["Is theft from my shop covered?", "Is a fire in the shop covered?", "What is not covered?"],
               "hi": ["क्या चोरी कवर है?", "क्या हेल्थ में डिलीवरी कवर है?", "हॉस्पिटल कैश क्या है?"],
               "kn": ["ಕಳ್ಳತನ ಕವರ್ ಆಗಿದೆಯೇ?", "ಆರೋಗ್ಯ ವಿಮೆಯಲ್ಲಿ ಹೆರಿಗೆ ಕವರ್ ಆಗಿದೆಯೇ?", "ಹಾಸ್ಪಿಟಲ್ ಕ್ಯಾಶ್ ಎಂದರೇನು?"]},
}

LANG_NAMES = {"en": "English", "hi": "Hindi", "kn": "Kannada"}


def fmt_date(dt: datetime, lang: str) -> str:
    m = MONTHS.get(lang, MONTHS["en"])[dt.month - 1]
    t = dt.strftime("%I:%M %p").lstrip("0")
    return f"{dt.day} {m}, {t}"


class _Default(dict):
    def __missing__(self, key: str) -> str:
        return ""


def _fmt(template: str, params: dict[str, Any], lang: str, for_ear: bool) -> str:
    vals: dict[str, Any] = {}
    for k, v in params.items():
        if k.startswith("m_") and isinstance(v, (int, float)):
            vals[k] = spoken_rupees(round(v)) if for_ear else inr(v)
        elif k.startswith("d_") and isinstance(v, datetime):
            vals[k] = fmt_date(v, "en" if for_ear else lang)
        else:
            vals[k] = v
    return template.format_map(_Default(vals))


_UNKNOWN_EN = [
    "Hmm, could you say that once more, a little differently?",
    "I did not quite get that. Is it about a payment, a complaint, or a message that looks like a scam?",
    "Say it in a few words for me, for example: how much did I earn today?",
]
_turn = {"unknown": 0}


def render(key: str, lang: str, **params: Any) -> tuple[str, str]:
    """Return (say_for_ear, display_in_lang). Kannada: hand-written colloquial lines, spoken as Roman Kannada."""
    if key == "unknown":                     # never the same "didn't catch that" twice in a row
        _turn["unknown"] += 1
    if lang == "kn" and key in KN:
        kn_tpl, say_tpl = KN[key]
        if key == "unknown":
            kn_tpl, say_tpl = UNKNOWN_VARIANTS[_turn["unknown"] % len(UNKNOWN_VARIANTS)]
        p = dict(params)
        st_en = p.get("status_en")
        code = next((c for c, v in STATUS.items() if v["en"] == st_en), None) if st_en else None
        if code:
            p["status_kn"] = STATUS_KN.get(code, p.get("status_kn", ""))
            p["status_say"] = STATUS_KN_SAY.get(code, st_en)
        if p.get("name") in NAMES_KN:
            p_disp = dict(p, name=NAMES_KN[p["name"]])
        else:
            p_disp = p
        display = _fmt(kn_tpl, p_disp, "kn", for_ear=False)
        say = _fmt(say_tpl, p, "en", for_ear=True)
        return clean_say(say, max_words=70), display
    entry = T[key]
    say = _fmt(entry["say"] if key != "unknown" else _UNKNOWN_EN[_turn["unknown"] % 3], params, "en", for_ear=True)
    display = _fmt(entry.get(lang) or entry["en"], params, lang, for_ear=False)
    return clean_say(say), display


_EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B50\u2705\u26A0\uFE0F]")


def clean_say(text: str, max_words: int = 45) -> str:
    """Make text safe for TTS: no markdown/symbols/emoji, ₹ → rupees, ≤ max_words words."""
    t = re.sub(r"₹\s?(\d[\d,]*(?:\.\d+)?)", r"\1 rupees", text)
    t = t.replace("₹", "")
    t = _EMOJI.sub("", t)
    t = re.sub(r"[*_#`>|~•·—–]", " ", t)
    t = re.sub(r"[“”\"]", "", t)
    t = " ".join(t.split())
    words = t.split()
    if len(words) > max_words:
        cut = " ".join(words[:max_words])
        last = max(cut.rfind(". "), cut.rfind("? "))
        t = cut[: last + 1] if last > 40 else cut.rstrip(",;:") + "."
    return t


def suggestions(group: str, lang: str) -> list[str]:
    if lang == "kn":
        return list(SUGG_KN.get(group, SUGG_KN["default"]))[:3]
    g = SUGGESTIONS.get(group, SUGGESTIONS["default"])
    return list(g.get(lang) or g["en"])[:3]


def status_word(status: str, lang: str) -> str:
    return STATUS.get(status, {}).get(lang, status)
