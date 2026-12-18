import type { Dict } from "@/lib/i18n";

type K =
  | "namaste" | "sub" | "sts" | "stsSub" | "balance" | "commitments" | "buffer" | "pendingIn" | "notCounted" | "safe"
  | "plan" | "rightsTitle" | "rightsFailed" | "rightsPending" | "owedSoFar" | "owedAfter" | "raise" | "seeRights"
  | "viewCase" | "talkTitle" | "talkSub" | "chip1" | "chip2" | "chip3" | "chip4" | "tapToTalk" | "today" | "earned"
  | "vsAvg" | "payments" | "last30" | "shieldTitle" | "shieldDanger" | "shieldDont" | "checkIt" | "allClear"
  | "allClearSub" | "scanMsg" | "scammed" | "scammedSub" | "goal" | "saved" | "of" | "perSale" | "perWeek" | "upcoming"
  | "due" | "inDays" | "todayDue" | "tomorrow" | "seeAll" | "loadErr" | "footer" | "noRights" | "noUpcoming" | "moreAlerts"
  | "k_emi" | "k_bill" | "k_rent" | "k_savings";

export const homeDict: Dict<K> = {
  en: {
    namaste: "Namaste, {name}", sub: "Here is your money today",
    sts: "Safe to spend", stsSub: "after this week's commitments and a small buffer",
    balance: "Balance", commitments: "Due in 7 days", buffer: "Buffer", pendingIn: "Pending incoming",
    notCounted: "not counted until it arrives", safe: "Safe", plan: "Can I afford…?",
    rightsTitle: "Your rights alert",
    rightsFailed: "{amount} to {name} failed but was debited. RBI rules say it must come back by {deadline}.",
    rightsPending: "{amount} from {name} is still pending. It must settle by {deadline}.",
    owedSoFar: "You are owed {per}/day after that: {owed} so far.", owedAfter: "After that you are owed {per} for every day of delay.",
    raise: "Raise complaint with Vani", seeRights: "See my rights", viewCase: "View case {id}",
    talkTitle: "Talk to Vani", talkSub: "Ask in Kannada, Hindi or English. Interrupt any time.",
    chip1: "Can I spend ₹5,000 on stock this Friday?", chip2: "Is this message a scam?", chip3: "How much did I earn today?", chip4: "Where is my ₹1,500?",
    tapToTalk: "Tap to talk", today: "Today", earned: "earned", vsAvg: "vs your average", payments: "payments", last30: "Last 30 days",
    shieldTitle: "Shield", shieldDanger: "{name} asked you for {amount}.", shieldDont: "Don't pay: receiving money never needs a PIN.",
    checkIt: "Check it with Scam X-Ray", allClear: "All clear", allClearSub: "No risky requests are waiting for you.",
    scanMsg: "Scan a message", scammed: "I've been scammed", scammedSub: "Golden Hour: act in the first 2 hours",
    goal: "Savings goal", saved: "saved", of: "of", perSale: "{v}% of every sale", perWeek: "{v} every week",
    upcoming: "Coming up", due: "Due {date}", inDays: "in {n} days", todayDue: "today", tomorrow: "tomorrow", seeAll: "See all",
    loadErr: "We couldn't load your home screen.", footer: "Concept demo · synthetic data · not an official Paytm product",
    noRights: "No failed or stuck payments. Your money is where it should be.", noUpcoming: "Nothing due this week.",
    moreAlerts: "+{n} more payment with a rights clock", k_emi: "EMI", k_bill: "Bill", k_rent: "Rent", k_savings: "Savings",
  },
  hi: {
    namaste: "नमस्ते, {name}", sub: "आज आपका पैसा कैसा है",
    sts: "सुरक्षित खर्च", stsSub: "इस हफ़्ते के ज़रूरी भुगतान और थोड़ा बफ़र रखने के बाद",
    balance: "बैलेंस", commitments: "7 दिन में देय", buffer: "बफ़र", pendingIn: "आने वाला (पेंडिंग)",
    notCounted: "आने तक गिना नहीं जाता", safe: "सुरक्षित", plan: "क्या मैं खर्च कर सकती हूँ…?",
    rightsTitle: "आपके अधिकार की चेतावनी",
    rightsFailed: "{name} को {amount} का भुगतान फेल हुआ पर पैसा कट गया। RBI नियम के अनुसार यह {deadline} तक वापस आना चाहिए।",
    rightsPending: "{name} से {amount} अभी पेंडिंग है। यह {deadline} तक पूरा होना चाहिए।",
    owedSoFar: "उसके बाद आपको {per} रोज़ मिलना चाहिए: अब तक {owed}।", owedAfter: "उसके बाद हर दिन की देरी पर आपको {per} मिलना चाहिए।",
    raise: "वाणी से शिकायत दर्ज कराएँ", seeRights: "मेरे अधिकार देखें", viewCase: "केस {id} देखें",
    talkTitle: "वाणी से बात करें", talkSub: "कन्नड़, हिंदी या अंग्रेज़ी में पूछें। कभी भी बीच में बोलें।",
    chip1: "क्या मैं इस शुक्रवार ₹5,000 का सामान ले सकती हूँ?", chip2: "क्या यह मैसेज धोखा है?", chip3: "आज मैंने कितना कमाया?", chip4: "मेरे ₹1,500 कहाँ हैं?",
    tapToTalk: "बोलने के लिए टैप करें", today: "आज", earned: "कमाई", vsAvg: "आपके औसत से", payments: "भुगतान", last30: "पिछले 30 दिन",
    shieldTitle: "सुरक्षा", shieldDanger: "{name} ने आपसे {amount} माँगे हैं।", shieldDont: "भुगतान न करें: पैसा पाने के लिए कभी PIN नहीं लगता।",
    checkIt: "स्कैम एक्स-रे से जाँचें", allClear: "सब ठीक है", allClearSub: "कोई जोखिम वाली रिक्वेस्ट नहीं है।",
    scanMsg: "मैसेज जाँचें", scammed: "मेरे साथ धोखा हुआ", scammedSub: "गोल्डन आवर: पहले 2 घंटे में कदम उठाएँ",
    goal: "बचत लक्ष्य", saved: "बचाए", of: "में से", perSale: "हर बिक्री का {v}%", perWeek: "हर हफ़्ते {v}",
    upcoming: "आने वाले भुगतान", due: "{date} को देय", inDays: "{n} दिन में", todayDue: "आज", tomorrow: "कल", seeAll: "सब देखें",
    loadErr: "होम स्क्रीन लोड नहीं हो पाई।", footer: "कॉन्सेप्ट डेमो · नमूना डेटा · Paytm का आधिकारिक प्रोडक्ट नहीं",
    noRights: "कोई फेल या अटका भुगतान नहीं। आपका पैसा सही जगह है।", noUpcoming: "इस हफ़्ते कुछ देय नहीं।",
    moreAlerts: "+{n} और भुगतान पर अधिकार घड़ी चल रही है", k_emi: "EMI", k_bill: "बिल", k_rent: "किराया", k_savings: "बचत",
  },
  kn: {
    namaste: "ನಮಸ್ಕಾರ, {name}", sub: "ಇಂದು ನಿಮ್ಮ ಹಣದ ಸ್ಥಿತಿ",
    sts: "ಸುರಕ್ಷಿತ ಖರ್ಚು", stsSub: "ಈ ವಾರದ ಕಡ್ಡಾಯ ಪಾವತಿಗಳು ಮತ್ತು ಸ್ವಲ್ಪ ಮೀಸಲು ಹಣದ ನಂತರ",
    balance: "ಬ್ಯಾಲೆನ್ಸ್", commitments: "7 ದಿನಗಳಲ್ಲಿ ಬಾಕಿ", buffer: "ಮೀಸಲು", pendingIn: "ಬರಬೇಕಾದ ಹಣ (ಬಾಕಿ)",
    notCounted: "ಬರುವವರೆಗೆ ಎಣಿಸುವುದಿಲ್ಲ", safe: "ಸುರಕ್ಷಿತ", plan: "ನಾನು ಖರ್ಚು ಮಾಡಬಹುದೇ…?",
    rightsTitle: "ನಿಮ್ಮ ಹಕ್ಕುಗಳ ಎಚ್ಚರಿಕೆ",
    rightsFailed: "{name} ಗೆ {amount} ಪಾವತಿ ವಿಫಲವಾಯಿತು ಆದರೆ ಹಣ ಕಡಿತವಾಗಿದೆ. RBI ನಿಯಮದ ಪ್ರಕಾರ ಇದು {deadline} ರೊಳಗೆ ಹಿಂತಿರುಗಬೇಕು.",
    rightsPending: "{name} ಇಂದ {amount} ಇನ್ನೂ ಬಾಕಿ ಇದೆ. ಇದು {deadline} ರೊಳಗೆ ಬರಬೇಕು.",
    owedSoFar: "ಅದರ ನಂತರ ದಿನಕ್ಕೆ {per} ನಿಮಗೆ ಸಿಗಬೇಕು: ಇದುವರೆಗೆ {owed}.", owedAfter: "ಅದರ ನಂತರ ಪ್ರತಿ ದಿನದ ತಡಕ್ಕೆ {per} ನಿಮಗೆ ಸಿಗಬೇಕು.",
    raise: "ವಾಣಿ ಮೂಲಕ ದೂರು ನೀಡಿ", seeRights: "ನನ್ನ ಹಕ್ಕುಗಳನ್ನು ನೋಡಿ", viewCase: "ಕೇಸ್ {id} ನೋಡಿ",
    talkTitle: "ವಾಣಿಯೊಂದಿಗೆ ಮಾತನಾಡಿ", talkSub: "ಕನ್ನಡ, ಹಿಂದಿ ಅಥವಾ ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಕೇಳಿ. ಯಾವಾಗ ಬೇಕಾದರೂ ಮಧ್ಯೆ ಮಾತನಾಡಿ.",
    chip1: "ಈ ಶುಕ್ರವಾರ ₹5,000 ಸಾಮಾನು ಖರೀದಿಸಬಹುದೇ?", chip2: "ಈ ಮೆಸೇಜ್ ವಂಚನೆಯೇ?", chip3: "ಇಂದು ನಾನು ಎಷ್ಟು ಗಳಿಸಿದೆ?", chip4: "ನನ್ನ ₹1,500 ಎಲ್ಲಿದೆ?",
    tapToTalk: "ಮಾತನಾಡಲು ಟ್ಯಾಪ್ ಮಾಡಿ", today: "ಇಂದು", earned: "ಗಳಿಕೆ", vsAvg: "ನಿಮ್ಮ ಸರಾಸರಿಗಿಂತ", payments: "ಪಾವತಿಗಳು", last30: "ಕಳೆದ 30 ದಿನಗಳು",
    shieldTitle: "ರಕ್ಷಣೆ", shieldDanger: "{name} ನಿಮ್ಮಿಂದ {amount} ಕೇಳಿದೆ.", shieldDont: "ಪಾವತಿಸಬೇಡಿ: ಹಣ ಪಡೆಯಲು ಎಂದಿಗೂ PIN ಬೇಕಿಲ್ಲ.",
    checkIt: "ಸ್ಕ್ಯಾಮ್ ಎಕ್ಸ್-ರೇ ಮೂಲಕ ಪರಿಶೀಲಿಸಿ", allClear: "ಎಲ್ಲವೂ ಸರಿಯಾಗಿದೆ", allClearSub: "ಅಪಾಯಕಾರಿ ವಿನಂತಿಗಳು ಇಲ್ಲ.",
    scanMsg: "ಮೆಸೇಜ್ ಪರಿಶೀಲಿಸಿ", scammed: "ನನಗೆ ವಂಚನೆಯಾಗಿದೆ", scammedSub: "ಗೋಲ್ಡನ್ ಅವರ್: ಮೊದಲ 2 ಗಂಟೆಗಳಲ್ಲಿ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ",
    goal: "ಉಳಿತಾಯ ಗುರಿ", saved: "ಉಳಿಸಲಾಗಿದೆ", of: "ರಲ್ಲಿ", perSale: "ಪ್ರತಿ ಮಾರಾಟದ {v}%", perWeek: "ಪ್ರತಿ ವಾರ {v}",
    upcoming: "ಮುಂಬರುವ ಪಾವತಿಗಳು", due: "{date} ರಂದು ಬಾಕಿ", inDays: "{n} ದಿನಗಳಲ್ಲಿ", todayDue: "ಇಂದು", tomorrow: "ನಾಳೆ", seeAll: "ಎಲ್ಲಾ ನೋಡಿ",
    loadErr: "ಮುಖಪುಟ ಲೋಡ್ ಆಗಲಿಲ್ಲ.", footer: "ಕಾನ್ಸೆಪ್ಟ್ ಡೆಮೊ · ಮಾದರಿ ಡೇಟಾ · Paytm ನ ಅಧಿಕೃತ ಉತ್ಪನ್ನವಲ್ಲ",
    noRights: "ಯಾವುದೇ ವಿಫಲ ಅಥವಾ ಸಿಲುಕಿದ ಪಾವತಿ ಇಲ್ಲ. ನಿಮ್ಮ ಹಣ ಸರಿಯಾದ ಸ್ಥಳದಲ್ಲಿದೆ.", noUpcoming: "ಈ ವಾರ ಏನೂ ಬಾಕಿ ಇಲ್ಲ.",
    moreAlerts: "+{n} ಇನ್ನೊಂದು ಪಾವತಿಗೆ ಹಕ್ಕು ಗಡಿಯಾರ ನಡೆಯುತ್ತಿದೆ", k_emi: "EMI", k_bill: "ಬಿಲ್", k_rent: "ಬಾಡಿಗೆ", k_savings: "ಉಳಿತಾಯ",
  },
};

export const LOCALE = { en: "en-IN", hi: "hi-IN", kn: "kn-IN" } as const;
export const PERSONA_NAME: Record<string, { en: string; hi: string; kn: string }> = {
  u_lakshmi: { en: "Lakshmi", hi: "लक्ष्मी", kn: "ಲಕ್ಷ್ಮಿ" },
  u_farida: { en: "Farida", hi: "फ़रीदा", kn: "ಫರೀದಾ" },
};
