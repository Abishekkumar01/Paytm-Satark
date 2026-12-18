import type { Dict } from "@/lib/i18n";

type K =
  | "title" | "sub" | "search" | "all" | "in" | "out" | "pending" | "failed" | "loadMore" | "noneTitle" | "noneSub" | "today" | "yesterday"
  | "st_success" | "st_pending" | "st_failed" | "st_reversed" | "received" | "paid" | "risk_danger" | "risk_caution" | "showing"
  | "back" | "detailTitle" | "from" | "to" | "utr" | "vpa" | "rail" | "category" | "txnId" | "when" | "timeline"
  | "tl_initiated" | "tl_debited" | "tl_notDebited" | "tl_bankFailed" | "tl_pending" | "tl_credited" | "tl_reversed" | "tl_received" | "tl_awaiting"
  | "riskTitle" | "riskDanger" | "riskCaution" | "raise" | "ask" | "fraud" | "viewCase" | "caseRaised" | "caseExisting" | "copy" | "copied"
  | "rightsTitle" | "noDebit" | "notFound" | "askText" | "descFailed" | "descPending" | "note" | "actions";

export const payDict: Dict<K> = {
  en: {
    title: "Payments", sub: "Every rupee in and out, with your rights attached", search: "Search name, amount, UTR…",
    all: "All", in: "In", out: "Out", pending: "Pending", failed: "Failed", loadMore: "Load more", noneTitle: "No payments here",
    noneSub: "Try another filter or search term.", today: "Today", yesterday: "Yesterday",
    st_success: "Success", st_pending: "Pending", st_failed: "Failed", st_reversed: "Reversed", received: "Received", paid: "Paid",
    risk_danger: "Scam risk", risk_caution: "Be careful", showing: "Showing {n} of {total}",
    back: "Payments", detailTitle: "Payment details", from: "From", to: "To", utr: "UTR", vpa: "UPI ID", rail: "Paid via", category: "Category",
    txnId: "Transaction ID", when: "Date & time", timeline: "What happened",
    tl_initiated: "Payment started", tl_debited: "Money left your account", tl_notDebited: "Your account was not debited",
    tl_bankFailed: "The bank marked it failed", tl_pending: "Waiting for the bank to confirm", tl_credited: "Received by {name}",
    tl_reversed: "Money returned to your account", tl_received: "Money arrived in your account", tl_awaiting: "Not in your account yet",
    riskTitle: "Why this looks risky", riskDanger: "Do not pay. Receiving money never needs your UPI PIN.", riskCaution: "Check carefully before you pay.",
    raise: "Raise complaint", ask: "Ask Meera about this", fraud: "Report fraud", viewCase: "View case {id}",
    caseRaised: "Complaint {id} raised", caseExisting: "Opened your complaint {id}", copy: "Copy", copied: "Copied",
    rightsTitle: "Your rights on this payment", noDebit: "Money never left your account, so nothing is owed. You can try paying again.",
    notFound: "We could not find this payment.", askText: "Tell me about my {amount} payment {dir} {name}",
    descFailed: "Payment of {amount} to {name} failed but my account was debited. Please reverse it.",
    descPending: "Payment of {amount} from {name} is still pending and has not reached my account.", note: "Note", actions: "What you can do",
  },
  hi: {
    title: "भुगतान", sub: "हर आने-जाने वाला रुपया, आपके अधिकारों के साथ", search: "नाम, रकम, UTR खोजें…",
    all: "सभी", in: "आए", out: "गए", pending: "रुके हुए", failed: "फेल", loadMore: "और दिखाएँ", noneTitle: "यहाँ कोई भुगतान नहीं",
    noneSub: "कोई दूसरा फ़िल्टर या शब्द आज़माएँ।", today: "आज", yesterday: "कल",
    st_success: "सफल", st_pending: "रुका हुआ", st_failed: "फेल", st_reversed: "वापस आया", received: "मिला", paid: "भेजा",
    risk_danger: "धोखे का खतरा", risk_caution: "सावधान रहें", showing: "{total} में से {n} दिखा रहे हैं",
    back: "भुगतान", detailTitle: "भुगतान का विवरण", from: "किससे", to: "किसको", utr: "UTR", vpa: "UPI आईडी", rail: "माध्यम", category: "श्रेणी",
    txnId: "लेन-देन आईडी", when: "तारीख और समय", timeline: "क्या हुआ",
    tl_initiated: "भुगतान शुरू हुआ", tl_debited: "पैसा आपके खाते से कटा", tl_notDebited: "आपके खाते से पैसा नहीं कटा",
    tl_bankFailed: "बैंक ने इसे फेल बताया", tl_pending: "बैंक की पुष्टि का इंतज़ार", tl_credited: "{name} को मिल गया",
    tl_reversed: "पैसा आपके खाते में वापस आया", tl_received: "पैसा आपके खाते में आ गया", tl_awaiting: "अभी आपके खाते में नहीं आया",
    riskTitle: "यह खतरनाक क्यों लगता है", riskDanger: "भुगतान न करें। पैसा पाने के लिए कभी UPI PIN नहीं लगता।", riskCaution: "भुगतान से पहले ध्यान से जाँचें।",
    raise: "शिकायत दर्ज करें", ask: "मीरा से इसके बारे में पूछें", fraud: "धोखे की रिपोर्ट करें", viewCase: "केस {id} देखें",
    caseRaised: "शिकायत {id} दर्ज हो गई", caseExisting: "आपकी शिकायत {id} खोली गई", copy: "कॉपी", copied: "कॉपी हो गया",
    rightsTitle: "इस भुगतान पर आपके अधिकार", noDebit: "पैसा आपके खाते से गया ही नहीं, इसलिए कुछ बकाया नहीं। आप फिर से भुगतान कर सकती हैं।",
    notFound: "यह भुगतान नहीं मिला।",
    descFailed: "{name} को {amount} का भुगतान फेल हुआ पर मेरे खाते से पैसा कट गया। कृपया वापस करें।",
    descPending: "{name} से {amount} का भुगतान अभी रुका है और मेरे खाते में नहीं आया।", note: "नोट", actions: "आप क्या कर सकती हैं",
  },
  kn: {
    title: "ಪಾವತಿಗಳು", sub: "ಬಂದ ಮತ್ತು ಹೋದ ಪ್ರತಿ ರೂಪಾಯಿ, ನಿಮ್ಮ ಹಕ್ಕುಗಳೊಂದಿಗೆ", search: "ಹೆಸರು, ಮೊತ್ತ, UTR ಹುಡುಕಿ…",
    all: "ಎಲ್ಲಾ", in: "ಬಂದದ್ದು", out: "ಹೋದದ್ದು", pending: "ಬಾಕಿ", failed: "ವಿಫಲ", loadMore: "ಇನ್ನಷ್ಟು ತೋರಿಸಿ", noneTitle: "ಇಲ್ಲಿ ಯಾವುದೇ ಪಾವತಿ ಇಲ್ಲ",
    noneSub: "ಬೇರೆ ಫಿಲ್ಟರ್ ಅಥವಾ ಪದ ಪ್ರಯತ್ನಿಸಿ.", today: "ಇಂದು", yesterday: "ನಿನ್ನೆ",
    st_success: "ಯಶಸ್ವಿ", st_pending: "ಬಾಕಿ", st_failed: "ವಿಫಲ", st_reversed: "ಹಿಂತಿರುಗಿದೆ", received: "ಬಂದಿದೆ", paid: "ಕಳುಹಿಸಲಾಗಿದೆ",
    risk_danger: "ಮೋಸದ ಅಪಾಯ", risk_caution: "ಎಚ್ಚರಿಕೆ", showing: "{total} ರಲ್ಲಿ {n} ತೋರಿಸಲಾಗುತ್ತಿದೆ",
    back: "ಪಾವತಿಗಳು", detailTitle: "ಪಾವತಿ ವಿವರ", from: "ಯಾರಿಂದ", to: "ಯಾರಿಗೆ", utr: "UTR", vpa: "UPI ಐಡಿ", rail: "ಮೂಲಕ", category: "ವರ್ಗ",
    txnId: "ವಹಿವಾಟು ಐಡಿ", when: "ದಿನಾಂಕ ಮತ್ತು ಸಮಯ", timeline: "ಏನಾಯಿತು",
    tl_initiated: "ಪಾವತಿ ಆರಂಭವಾಯಿತು", tl_debited: "ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹಣ ಕಡಿತವಾಯಿತು", tl_notDebited: "ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹಣ ಕಡಿತವಾಗಿಲ್ಲ",
    tl_bankFailed: "ಬ್ಯಾಂಕ್ ಇದನ್ನು ವಿಫಲ ಎಂದು ಗುರುತಿಸಿದೆ", tl_pending: "ಬ್ಯಾಂಕ್ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ", tl_credited: "{name} ಅವರಿಗೆ ತಲುಪಿದೆ",
    tl_reversed: "ಹಣ ನಿಮ್ಮ ಖಾತೆಗೆ ಹಿಂತಿರುಗಿದೆ", tl_received: "ಹಣ ನಿಮ್ಮ ಖಾತೆಗೆ ಬಂದಿದೆ", tl_awaiting: "ಇನ್ನೂ ನಿಮ್ಮ ಖಾತೆಗೆ ಬಂದಿಲ್ಲ",
    riskTitle: "ಇದು ಏಕೆ ಅಪಾಯಕಾರಿ", riskDanger: "ಪಾವತಿಸಬೇಡಿ. ಹಣ ಪಡೆಯಲು ಎಂದಿಗೂ UPI PIN ಬೇಕಾಗುವುದಿಲ್ಲ.", riskCaution: "ಪಾವತಿಸುವ ಮೊದಲು ಎಚ್ಚರಿಕೆಯಿಂದ ಪರಿಶೀಲಿಸಿ.",
    raise: "ದೂರು ದಾಖಲಿಸಿ", ask: "ಇದರ ಬಗ್ಗೆ ಮೀರಾಯನ್ನು ಕೇಳಿ", fraud: "ಮೋಸ ವರದಿ ಮಾಡಿ", viewCase: "ಕೇಸ್ {id} ನೋಡಿ",
    caseRaised: "ದೂರು {id} ದಾಖಲಾಗಿದೆ", caseExisting: "ನಿಮ್ಮ ದೂರು {id} ತೆರೆಯಲಾಗಿದೆ", copy: "ನಕಲಿಸಿ", copied: "ನಕಲಿಸಲಾಗಿದೆ",
    rightsTitle: "ಈ ಪಾವತಿಯಲ್ಲಿ ನಿಮ್ಮ ಹಕ್ಕುಗಳು", noDebit: "ಹಣ ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹೋಗಿಲ್ಲ, ಆದ್ದರಿಂದ ಏನೂ ಬಾಕಿ ಇಲ್ಲ. ಮತ್ತೆ ಪಾವತಿಸಬಹುದು.",
    notFound: "ಈ ಪಾವತಿ ಸಿಗಲಿಲ್ಲ.",
    descFailed: "{name} ಅವರಿಗೆ {amount} ಪಾವತಿ ವಿಫಲವಾಯಿತು ಆದರೆ ನನ್ನ ಖಾತೆಯಿಂದ ಹಣ ಕಡಿತವಾಗಿದೆ. ದಯವಿಟ್ಟು ಹಿಂತಿರುಗಿಸಿ.",
    descPending: "{name} ಅವರಿಂದ {amount} ಪಾವತಿ ಇನ್ನೂ ಬಾಕಿ ಇದೆ, ನನ್ನ ಖಾತೆಗೆ ಬಂದಿಲ್ಲ.", note: "ಟಿಪ್ಪಣಿ", actions: "ನೀವು ಏನು ಮಾಡಬಹುದು",
  },
};
