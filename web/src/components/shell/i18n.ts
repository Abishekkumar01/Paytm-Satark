import type { Dict } from "@/lib/i18n";

type K =
  | "home" | "money" | "shield" | "grow" | "cases" | "payments" | "me" | "saathi" | "talkSaathi" | "language"
  | "demo" | "demoLine" | "nav" | "caseNow" | "caseNew" | "st_submitted" | "st_verified" | "st_in_review"
  | "st_action_required" | "st_resolved" | "st_rejected" | "st_escalated" | "openCase" | "txnUpdated" | "skip";

export const shellDict: Dict<K> = {
  en: {
    home: "Home", money: "Money", shield: "Shield", grow: "Grow", cases: "Cases", payments: "Payments", me: "Me",
    saathi: "Meera", talkSaathi: "Talk to Meera", language: "Language", demo: "Concept demo",
    demoLine: "Synthetic data · not an official Paytm product", nav: "Main navigation",
    caseNow: "Case {id} is now {status}", caseNew: "Complaint {id} registered", st_submitted: "Submitted",
    st_verified: "Verified", st_in_review: "In review", st_action_required: "Action required", st_resolved: "Resolved",
    st_rejected: "Rejected", st_escalated: "Escalated", openCase: "Open", txnUpdated: "A payment was updated",
    skip: "Skip to content",
  },
  hi: {
    home: "होम", money: "पैसा", shield: "सुरक्षा", grow: "बढ़ें", cases: "शिकायतें", payments: "भुगतान", me: "मैं",
    saathi: "मीरा", talkSaathi: "मीरा से बात करें", language: "भाषा", demo: "कॉन्सेप्ट डेमो",
    demoLine: "नमूना डेटा · Paytm का आधिकारिक प्रोडक्ट नहीं", nav: "मुख्य नेविगेशन",
    caseNow: "केस {id} अब {status} है", caseNew: "शिकायत {id} दर्ज हुई", st_submitted: "जमा हुई",
    st_verified: "सत्यापित", st_in_review: "जाँच में", st_action_required: "आपका कदम ज़रूरी", st_resolved: "हल हो गई",
    st_rejected: "अस्वीकृत", st_escalated: "आगे भेजी गई", openCase: "खोलें", txnUpdated: "एक भुगतान अपडेट हुआ",
    skip: "सामग्री पर जाएँ",
  },
  kn: {
    home: "ಮುಖಪುಟ", money: "ಹಣ", shield: "ರಕ್ಷಣೆ", grow: "ಬೆಳೆಯಿರಿ", cases: "ದೂರುಗಳು", payments: "ಪಾವತಿಗಳು", me: "ನಾನು",
    saathi: "ಮೀರಾ", talkSaathi: "ಮೀರಾಯೊಂದಿಗೆ ಮಾತನಾಡಿ", language: "ಭಾಷೆ", demo: "ಕಾನ್ಸೆಪ್ಟ್ ಡೆಮೊ",
    demoLine: "ಮಾದರಿ ಡೇಟಾ · Paytm ನ ಅಧಿಕೃತ ಉತ್ಪನ್ನವಲ್ಲ", nav: "ಮುಖ್ಯ ನ್ಯಾವಿಗೇಶನ್",
    caseNow: "ಕೇಸ್ {id} ಈಗ {status}", caseNew: "ದೂರು {id} ದಾಖಲಾಗಿದೆ", st_submitted: "ಸಲ್ಲಿಸಲಾಗಿದೆ",
    st_verified: "ಪರಿಶೀಲಿಸಲಾಗಿದೆ", st_in_review: "ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ", st_action_required: "ನಿಮ್ಮ ಕ್ರಮ ಬೇಕು", st_resolved: "ಪರಿಹಾರವಾಗಿದೆ",
    st_rejected: "ತಿರಸ್ಕರಿಸಲಾಗಿದೆ", st_escalated: "ಮೇಲಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ", openCase: "ತೆರೆಯಿರಿ", txnUpdated: "ಒಂದು ಪಾವತಿ ಅಪ್‌ಡೇಟ್ ಆಗಿದೆ",
    skip: "ವಿಷಯಕ್ಕೆ ಹೋಗಿ",
  },
};
