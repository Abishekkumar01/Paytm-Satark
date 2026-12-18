import type { Dict } from "@/lib/i18n";

type K =
  | "title" | "language" | "languageSub" | "trusted" | "trustedSub" | "demo" | "reset" | "resetSub" | "resetDone" | "resetConfirm"
  | "links" | "console" | "consoleSub" | "audit" | "auditSub" | "cases" | "casesSub" | "about" | "aboutBody" | "sources"
  | "src_tat" | "src_tat_d" | "src_ios" | "src_ios_d" | "src_1930" | "src_1930_d" | "disclaimer" | "customer" | "verified";

export const meDict: Dict<K> = {
  en: {
    title: "Me", language: "Language", languageSub: "Vani speaks and shows text in this language",
    trusted: "Trusted contact", trustedSub: "We alert them if a scam is suspected or you use Golden Hour",
    demo: "Demo controls", reset: "Reset demo data", resetSub: "Restore all payments, cases and goals to the starting story",
    resetDone: "Demo data reset", resetConfirm: "Resetting…",
    links: "More", console: "Support console", consoleSub: "See the agent side: queue, SLAs, metrics", audit: "Audit log",
    auditSub: "Every action and Vani turn, with ids", cases: "My complaints", casesSub: "Track every case and its timeline",
    about: "About Paytm Satark",
    aboutBody: "Satark (सतर्क) means alert. It shows your legal rights on every failed payment, spots scams before you pay, and plans money around your real week. Every number comes from deterministic rules; AI only understands your words.",
    sources: "Rules and sources",
    src_tat: "RBI TAT circular, 2019", src_tat_d: "Failed UPI debit reversed by T+1, then ₹100/day compensation",
    src_ios: "RBI Integrated Ombudsman Scheme, 2021", src_ios_d: "Escalate free of cost if the bank does not resolve in 30 days",
    src_1930: "1930 · cybercrime.gov.in", src_1930_d: "National helpline for cyber fraud; report within the golden hour",
    disclaimer: "Concept demo · synthetic data · not an official Paytm product", customer: "Merchant", verified: "Demo profile",
  },
  hi: {
    title: "मैं", language: "भाषा", languageSub: "वाणी इसी भाषा में बोलेगी और लिखेगी",
    trusted: "भरोसेमंद संपर्क", trustedSub: "धोखे का शक होने या गोल्डन आवर शुरू करने पर हम उन्हें बताएँगे",
    demo: "डेमो नियंत्रण", reset: "डेमो डेटा रीसेट करें", resetSub: "सभी भुगतान, केस और लक्ष्य शुरुआत की कहानी पर लौट आएँगे",
    resetDone: "डेमो डेटा रीसेट हो गया", resetConfirm: "रीसेट हो रहा है…",
    links: "और", console: "सपोर्ट कंसोल", consoleSub: "एजेंट की तरफ़ देखें: कतार, SLA, आँकड़े", audit: "ऑडिट लॉग",
    auditSub: "हर कार्रवाई और वाणी की हर बात, आईडी के साथ", cases: "मेरी शिकायतें", casesSub: "हर केस और उसकी टाइमलाइन देखें",
    about: "Paytm Satark के बारे में",
    aboutBody: "सतर्क यानी चौकन्ना। यह हर फेल भुगतान पर आपके कानूनी अधिकार दिखाता है, भुगतान से पहले धोखा पकड़ता है, और आपके असली हफ़्ते के हिसाब से पैसे की योजना बनाता है। हर आँकड़ा तय नियमों से आता है; AI सिर्फ़ आपकी बात समझता है।",
    sources: "नियम और स्रोत",
    src_tat: "RBI TAT सर्कुलर, 2019", src_tat_d: "फेल UPI डेबिट T+1 तक वापस, उसके बाद ₹100 रोज़ मुआवज़ा",
    src_ios: "RBI एकीकृत लोकपाल योजना, 2021", src_ios_d: "बैंक 30 दिन में हल न करे तो मुफ़्त में शिकायत आगे बढ़ाएँ",
    src_1930: "1930 · cybercrime.gov.in", src_1930_d: "साइबर धोखे की राष्ट्रीय हेल्पलाइन; गोल्डन आवर में रिपोर्ट करें",
    disclaimer: "कॉन्सेप्ट डेमो · नकली डेटा · Paytm का आधिकारिक उत्पाद नहीं", customer: "व्यापारी", verified: "डेमो प्रोफ़ाइल",
  },
  kn: {
    title: "ನಾನು", language: "ಭಾಷೆ", languageSub: "ವಾಣಿ ಇದೇ ಭಾಷೆಯಲ್ಲಿ ಮಾತನಾಡುತ್ತಾಳೆ ಮತ್ತು ತೋರಿಸುತ್ತಾಳೆ",
    trusted: "ನಂಬಿಕಸ್ಥ ಸಂಪರ್ಕ", trustedSub: "ಮೋಸದ ಅನುಮಾನವಿದ್ದರೆ ಅಥವಾ ಗೋಲ್ಡನ್ ಅವರ್ ಬಳಸಿದರೆ ಅವರಿಗೆ ತಿಳಿಸುತ್ತೇವೆ",
    demo: "ಡೆಮೊ ನಿಯಂತ್ರಣ", reset: "ಡೆಮೊ ಡೇಟಾ ಮರುಹೊಂದಿಸಿ", resetSub: "ಎಲ್ಲಾ ಪಾವತಿ, ಕೇಸ್ ಮತ್ತು ಗುರಿಗಳನ್ನು ಆರಂಭದ ಕಥೆಗೆ ಹಿಂತಿರುಗಿಸುತ್ತದೆ",
    resetDone: "ಡೆಮೊ ಡೇಟಾ ಮರುಹೊಂದಿಸಲಾಗಿದೆ", resetConfirm: "ಮರುಹೊಂದಿಸಲಾಗುತ್ತಿದೆ…",
    links: "ಇನ್ನಷ್ಟು", console: "ಸಹಾಯ ಕನ್ಸೋಲ್", consoleSub: "ಏಜೆಂಟ್ ಕಡೆ ನೋಡಿ: ಸರತಿ, SLA, ಅಂಕಿಅಂಶ", audit: "ಆಡಿಟ್ ಲಾಗ್",
    auditSub: "ಪ್ರತಿ ಕ್ರಿಯೆ ಮತ್ತು ವಾಣಿಯ ಪ್ರತಿ ಮಾತು, ಐಡಿಯೊಂದಿಗೆ", cases: "ನನ್ನ ದೂರುಗಳು", casesSub: "ಪ್ರತಿ ಕೇಸ್ ಮತ್ತು ಅದರ ಟೈಮ್‌ಲೈನ್ ನೋಡಿ",
    about: "Paytm Satark ಬಗ್ಗೆ",
    aboutBody: "ಸತರ್ಕ ಎಂದರೆ ಎಚ್ಚರ. ಪ್ರತಿ ವಿಫಲ ಪಾವತಿಯಲ್ಲಿ ನಿಮ್ಮ ಕಾನೂನು ಹಕ್ಕುಗಳನ್ನು ತೋರಿಸುತ್ತದೆ, ಪಾವತಿಸುವ ಮೊದಲು ಮೋಸ ಪತ್ತೆಹಚ್ಚುತ್ತದೆ, ಮತ್ತು ನಿಮ್ಮ ನಿಜವಾದ ವಾರಕ್ಕೆ ತಕ್ಕಂತೆ ಹಣದ ಯೋಜನೆ ಮಾಡುತ್ತದೆ. ಪ್ರತಿ ಸಂಖ್ಯೆ ನಿಗದಿತ ನಿಯಮಗಳಿಂದ ಬರುತ್ತದೆ; AI ನಿಮ್ಮ ಮಾತನ್ನು ಮಾತ್ರ ಅರ್ಥಮಾಡಿಕೊಳ್ಳುತ್ತದೆ.",
    sources: "ನಿಯಮಗಳು ಮತ್ತು ಮೂಲಗಳು",
    src_tat: "RBI TAT ಸುತ್ತೋಲೆ, 2019", src_tat_d: "ವಿಫಲ UPI ಡೆಬಿಟ್ T+1 ಒಳಗೆ ಹಿಂತಿರುಗಬೇಕು, ನಂತರ ದಿನಕ್ಕೆ ₹100 ಪರಿಹಾರ",
    src_ios: "RBI ಸಂಯೋಜಿತ ಒಂಬುಡ್ಸ್‌ಮನ್ ಯೋಜನೆ, 2021", src_ios_d: "ಬ್ಯಾಂಕ್ 30 ದಿನಗಳಲ್ಲಿ ಪರಿಹರಿಸದಿದ್ದರೆ ಉಚಿತವಾಗಿ ಮೇಲ್ಮನವಿ ಸಲ್ಲಿಸಿ",
    src_1930: "1930 · cybercrime.gov.in", src_1930_d: "ಸೈಬರ್ ಮೋಸಕ್ಕೆ ರಾಷ್ಟ್ರೀಯ ಸಹಾಯವಾಣಿ; ಗೋಲ್ಡನ್ ಅವರ್‌ನಲ್ಲಿ ವರದಿ ಮಾಡಿ",
    disclaimer: "ಕಾನ್ಸೆಪ್ಟ್ ಡೆಮೊ · ಕೃತಕ ಡೇಟಾ · Paytm ನ ಅಧಿಕೃತ ಉತ್ಪನ್ನವಲ್ಲ", customer: "ವ್ಯಾಪಾರಿ", verified: "ಡೆಮೊ ಪ್ರೊಫೈಲ್",
  },
};
