import type { Dict } from "@/lib/i18n";

type K =
  | "title" | "sub" | "week" | "month" | "earned" | "spent" | "net" | "plan" | "planSub"
  | "weeklyTitle" | "weeklySub" | "dailyTitle" | "dailySub7" | "dailySub30"
  | "heatTitle" | "heatSub" | "heatLess" | "heatMore" | "heatAvg" | "heatPeak"
  | "volTitle" | "volSteady" | "volVariable" | "volVery" | "volLine" | "volLean" | "volGood" | "volExplain" | "volTip"
  | "topTitle" | "topSub" | "payments" | "catTitle" | "catSub" | "total"
  | "wfTitle" | "wfSub" | "wfBalance" | "wfSafe" | "wfPending" | "wfPendingNote"
  | "upTitle" | "noData"
  | "afTitle" | "afSub" | "afAmount" | "afPurpose" | "afPurposePh" | "afBy" | "afCheck" | "afAgain"
  | "afFriday" | "afTomorrow" | "afWeek"
  | "vYes" | "vTight" | "vShort" | "vYesSub" | "vTightSub" | "vShortSub"
  | "afSafeNow" | "afExpected" | "afExpectedNote" | "afShortfall" | "afOptions" | "afFor"
  | "errLoad" | "afEnter" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export const moneyDict: Dict<K> = {
  en: {
    title: "Money", sub: "Where your money comes from, and where it goes", week: "Week", month: "Month",
    earned: "Earned", spent: "Spent", net: "Net", plan: "Can I afford it?", planSub: "Check a purchase against your real cash flow",
    weeklyTitle: "Earned vs spent", weeklySub: "Last 12 weeks", dailyTitle: "Daily earnings",
    dailySub7: "Last 7 days", dailySub30: "Last 30 days",
    heatTitle: "Your busiest hours", heatSub: "Average earned per hour, by weekday", heatLess: "Less", heatMore: "More",
    heatAvg: "avg", heatPeak: "Your peak: {day} around {hour}",
    volTitle: "How steady is your income?", volSteady: "Steady", volVariable: "Variable", volVery: "Very variable",
    volLine: "Your income is {label}: a lean week brings about {lean}, a good week about {good}.",
    volLean: "Lean week", volGood: "Good week",
    volExplain: "In plain words: your weekly income usually moves up or down by about {pct}% from normal. That is why Satark plans with a lean week, not an average one.",
    volTip: "Plan big buys after good weeks.",
    topTitle: "Top customers", topSub: "This month", payments: "{n} payments", catTitle: "Where money went", catSub: "Spending by category, this month", total: "Total",
    wfTitle: "How safe-to-spend is worked out", wfSub: "Only money you already have is counted", wfBalance: "Balance", wfSafe: "Safe to spend",
    wfPending: "Pending incoming", wfPendingNote: "Not counted until it arrives",
    upTitle: "Coming up", noData: "No data yet",
    afTitle: "Can I afford it?", afSub: "We check your balance, upcoming bills and a careful forecast", afAmount: "Amount",
    afPurpose: "What for?", afPurposePh: "e.g. Stock for the weekend", afBy: "Needed by", afCheck: "Check now", afAgain: "Check another",
    afFriday: "This Friday", afTomorrow: "Tomorrow", afWeek: "In a week",
    vYes: "Yes, you can", vTight: "Possible, but tight", vShort: "Not yet",
    vYesSub: "This fits comfortably in your money.", vTightSub: "It fits, but leaves very little room.", vShortSub: "You would fall short. See the options below.",
    afSafeNow: "Safe to spend now", afExpected: "Expected in by {date}", afExpectedNote: "Careful estimate (a slow-week forecast)",
    afShortfall: "Shortfall", afOptions: "Options", afFor: "{amount} for {purpose} by {date}",
    errLoad: "Could not load your money insights.", afEnter: "Enter an amount",
    mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
  },
  hi: {
    title: "पैसा", sub: "आपका पैसा कहाँ से आता है और कहाँ जाता है", week: "हफ़्ता", month: "महीना",
    earned: "कमाई", spent: "ख़र्च", net: "बचत", plan: "क्या मैं ख़र्च कर सकती हूँ?", planSub: "किसी ख़रीद को अपने असली पैसों से जाँचें",
    weeklyTitle: "कमाई बनाम ख़र्च", weeklySub: "पिछले 12 हफ़्ते", dailyTitle: "रोज़ की कमाई",
    dailySub7: "पिछले 7 दिन", dailySub30: "पिछले 30 दिन",
    heatTitle: "आपके सबसे व्यस्त घंटे", heatSub: "हर घंटे की औसत कमाई, दिन के हिसाब से", heatLess: "कम", heatMore: "ज़्यादा",
    heatAvg: "औसत", heatPeak: "आपका सबसे अच्छा समय: {day}, लगभग {hour}",
    volTitle: "आपकी कमाई कितनी स्थिर है?", volSteady: "स्थिर", volVariable: "बदलती रहती है", volVery: "बहुत बदलती है",
    volLine: "आपकी कमाई {label}: कमज़ोर हफ़्ते में लगभग {lean}, अच्छे हफ़्ते में लगभग {good}।",
    volLean: "कमज़ोर हफ़्ता", volGood: "अच्छा हफ़्ता",
    volExplain: "आसान शब्दों में: आपकी हफ़्ते की कमाई आम तौर पर लगभग {pct}% ऊपर-नीचे होती है। इसलिए सतर्क औसत नहीं, कमज़ोर हफ़्ते के हिसाब से योजना बनाता है।",
    volTip: "बड़ी ख़रीद अच्छे हफ़्ते के बाद करें।",
    topTitle: "मुख्य ग्राहक", topSub: "इस महीने", payments: "{n} भुगतान", catTitle: "पैसा कहाँ गया", catSub: "इस महीने श्रेणी के हिसाब से ख़र्च", total: "कुल",
    wfTitle: "सुरक्षित ख़र्च कैसे निकाला गया", wfSub: "सिर्फ़ वही पैसा गिना जाता है जो आपके पास है", wfBalance: "बैलेंस", wfSafe: "सुरक्षित ख़र्च",
    wfPending: "आने वाला (रुका हुआ) पैसा", wfPendingNote: "आने तक नहीं गिना जाता",
    upTitle: "आगे के भुगतान", noData: "अभी कोई डेटा नहीं",
    afTitle: "क्या मैं ख़र्च कर सकती हूँ?", afSub: "हम बैलेंस, आने वाले बिल और सावधान अनुमान जाँचते हैं", afAmount: "रक़म",
    afPurpose: "किसलिए?", afPurposePh: "जैसे, वीकेंड के लिए सामान", afBy: "कब तक चाहिए", afCheck: "अभी जाँचें", afAgain: "दूसरी जाँच",
    afFriday: "इस शुक्रवार", afTomorrow: "कल", afWeek: "एक हफ़्ते में",
    vYes: "हाँ, कर सकती हैं", vTight: "हो सकता है, पर तंगी रहेगी", vShort: "अभी नहीं",
    vYesSub: "यह आपके पैसों में आराम से हो जाएगा।", vTightSub: "हो जाएगा, पर बहुत कम पैसा बचेगा।", vShortSub: "पैसा कम पड़ेगा। नीचे विकल्प देखें।",
    afSafeNow: "अभी सुरक्षित ख़र्च", afExpected: "{date} तक अनुमानित आमदनी", afExpectedNote: "सावधान अनुमान (धीमे हफ़्ते जैसा)",
    afShortfall: "कमी", afOptions: "विकल्प", afFor: "{date} तक {purpose} के लिए {amount}",
    errLoad: "आपकी पैसों की जानकारी लोड नहीं हो सकी।", afEnter: "रक़म डालें",
    mon: "सोम", tue: "मंगल", wed: "बुध", thu: "गुरु", fri: "शुक्र", sat: "शनि", sun: "रवि",
  },
  kn: {
    title: "ಹಣ", sub: "ನಿಮ್ಮ ಹಣ ಎಲ್ಲಿಂದ ಬರುತ್ತದೆ, ಎಲ್ಲಿಗೆ ಹೋಗುತ್ತದೆ", week: "ವಾರ", month: "ತಿಂಗಳು",
    earned: "ಗಳಿಕೆ", spent: "ಖರ್ಚು", net: "ಉಳಿತಾಯ", plan: "ನಾನು ಇದನ್ನು ಖರೀದಿಸಬಹುದೇ?", planSub: "ಖರೀದಿಯನ್ನು ನಿಮ್ಮ ನಿಜವಾದ ಹಣದ ಹರಿವಿನೊಂದಿಗೆ ಪರಿಶೀಲಿಸಿ",
    weeklyTitle: "ಗಳಿಕೆ ಮತ್ತು ಖರ್ಚು", weeklySub: "ಕಳೆದ 12 ವಾರಗಳು", dailyTitle: "ದಿನದ ಗಳಿಕೆ",
    dailySub7: "ಕಳೆದ 7 ದಿನಗಳು", dailySub30: "ಕಳೆದ 30 ದಿನಗಳು",
    heatTitle: "ನಿಮ್ಮ ಅತ್ಯಂತ ಬ್ಯುಸಿ ಸಮಯ", heatSub: "ವಾರದ ದಿನದಂತೆ ಪ್ರತಿ ಗಂಟೆಯ ಸರಾಸರಿ ಗಳಿಕೆ", heatLess: "ಕಡಿಮೆ", heatMore: "ಹೆಚ್ಚು",
    heatAvg: "ಸರಾಸರಿ", heatPeak: "ನಿಮ್ಮ ಉತ್ತಮ ಸಮಯ: {day}, ಸುಮಾರು {hour}",
    volTitle: "ನಿಮ್ಮ ಆದಾಯ ಎಷ್ಟು ಸ್ಥಿರ?", volSteady: "ಸ್ಥಿರ", volVariable: "ಬದಲಾಗುತ್ತದೆ", volVery: "ತುಂಬಾ ಬದಲಾಗುತ್ತದೆ",
    volLine: "ನಿಮ್ಮ ಆದಾಯ {label}: ಕಡಿಮೆ ವಾರದಲ್ಲಿ ಸುಮಾರು {lean}, ಒಳ್ಳೆಯ ವಾರದಲ್ಲಿ ಸುಮಾರು {good}.",
    volLean: "ಕಡಿಮೆ ವಾರ", volGood: "ಒಳ್ಳೆಯ ವಾರ",
    volExplain: "ಸರಳವಾಗಿ ಹೇಳಬೇಕೆಂದರೆ: ನಿಮ್ಮ ವಾರದ ಆದಾಯ ಸಾಮಾನ್ಯಕ್ಕಿಂತ ಸುಮಾರು {pct}% ಏರಿಳಿಯುತ್ತದೆ. ಅದಕ್ಕೇ ಸತರ್ಕ್ ಸರಾಸರಿ ವಾರವಲ್ಲ, ಕಡಿಮೆ ವಾರವನ್ನು ಆಧರಿಸಿ ಯೋಜಿಸುತ್ತದೆ.",
    volTip: "ದೊಡ್ಡ ಖರೀದಿಗಳನ್ನು ಒಳ್ಳೆಯ ವಾರದ ನಂತರ ಮಾಡಿ.",
    topTitle: "ಮುಖ್ಯ ಗ್ರಾಹಕರು", topSub: "ಈ ತಿಂಗಳು", payments: "{n} ಪಾವತಿಗಳು", catTitle: "ಹಣ ಎಲ್ಲಿಗೆ ಹೋಯಿತು", catSub: "ಈ ತಿಂಗಳು ವರ್ಗವಾರು ಖರ್ಚು", total: "ಒಟ್ಟು",
    wfTitle: "ಸುರಕ್ಷಿತ ಖರ್ಚು ಹೇಗೆ ಲೆಕ್ಕ ಹಾಕಲಾಗಿದೆ", wfSub: "ನಿಮ್ಮ ಬಳಿ ಈಗಾಗಲೇ ಇರುವ ಹಣ ಮಾತ್ರ ಎಣಿಸಲಾಗುತ್ತದೆ", wfBalance: "ಬ್ಯಾಲೆನ್ಸ್", wfSafe: "ಸುರಕ್ಷಿತ ಖರ್ಚು",
    wfPending: "ಬರಬೇಕಿರುವ ಹಣ", wfPendingNote: "ಬರುವವರೆಗೆ ಎಣಿಸುವುದಿಲ್ಲ",
    upTitle: "ಮುಂದಿನ ಪಾವತಿಗಳು", noData: "ಇನ್ನೂ ಡೇಟಾ ಇಲ್ಲ",
    afTitle: "ನಾನು ಇದನ್ನು ಖರೀದಿಸಬಹುದೇ?", afSub: "ಬ್ಯಾಲೆನ್ಸ್, ಮುಂದಿನ ಬಿಲ್‌ಗಳು ಮತ್ತು ಎಚ್ಚರಿಕೆಯ ಅಂದಾಜನ್ನು ಪರಿಶೀಲಿಸುತ್ತೇವೆ", afAmount: "ಮೊತ್ತ",
    afPurpose: "ಯಾವುದಕ್ಕೆ?", afPurposePh: "ಉದಾ: ವಾರಾಂತ್ಯದ ಸಾಮಾನು", afBy: "ಯಾವಾಗ ಬೇಕು", afCheck: "ಈಗ ಪರಿಶೀಲಿಸಿ", afAgain: "ಇನ್ನೊಂದು ಪರಿಶೀಲಿಸಿ",
    afFriday: "ಈ ಶುಕ್ರವಾರ", afTomorrow: "ನಾಳೆ", afWeek: "ಒಂದು ವಾರದಲ್ಲಿ",
    vYes: "ಹೌದು, ಸಾಧ್ಯ", vTight: "ಸಾಧ್ಯ, ಆದರೆ ಕಷ್ಟ", vShort: "ಈಗಲೇ ಇಲ್ಲ",
    vYesSub: "ಇದು ನಿಮ್ಮ ಹಣದಲ್ಲಿ ಆರಾಮವಾಗಿ ಆಗುತ್ತದೆ.", vTightSub: "ಆಗುತ್ತದೆ, ಆದರೆ ತುಂಬಾ ಕಡಿಮೆ ಉಳಿಯುತ್ತದೆ.", vShortSub: "ಹಣ ಕಡಿಮೆಯಾಗುತ್ತದೆ. ಕೆಳಗಿನ ಆಯ್ಕೆಗಳನ್ನು ನೋಡಿ.",
    afSafeNow: "ಈಗ ಸುರಕ್ಷಿತ ಖರ್ಚು", afExpected: "{date} ರೊಳಗೆ ನಿರೀಕ್ಷಿತ ಆದಾಯ", afExpectedNote: "ಎಚ್ಚರಿಕೆಯ ಅಂದಾಜು (ನಿಧಾನ ವಾರದಂತೆ)",
    afShortfall: "ಕೊರತೆ", afOptions: "ಆಯ್ಕೆಗಳು", afFor: "{date} ರೊಳಗೆ {purpose}ಗಾಗಿ {amount}",
    errLoad: "ನಿಮ್ಮ ಹಣದ ಮಾಹಿತಿಯನ್ನು ಲೋಡ್ ಮಾಡಲಾಗಲಿಲ್ಲ.", afEnter: "ಮೊತ್ತ ನಮೂದಿಸಿ",
    mon: "ಸೋಮ", tue: "ಮಂಗಳ", wed: "ಬುಧ", thu: "ಗುರು", fri: "ಶುಕ್ರ", sat: "ಶನಿ", sun: "ಭಾನು",
  },
};
