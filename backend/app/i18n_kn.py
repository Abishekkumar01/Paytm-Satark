"""Meera's Kannada: every line hand-written in everyday Bengaluru Kannada (how a shop owner talks, not a textbook).

Each key: (kn, say)
  kn  — on screen, Kannada script, amounts as ₹ (filled by code).
  say — read aloud by the voice: the SAME Kannada in Roman letters (the voice model cannot read Kannada script;
        measured 19 Dec 2026). Everyday English loanwords stay English (payment, account, complaint, refund, OTP, PIN,
        Soundbox, screenshot, loan, EMI, insurance), as Bengaluru speakers say them. Amounts are spoken in English
        ("six hundred and eighty rupees"), which is how most people say prices in Bengaluru shops.

Why hand-written: on 19 Dec 2026 the language model's Kannada flipped meanings ("safe to hand over the goods" came
out as "don't hand over the goods"; "call 1930" as "don't call 1930"). For money and fraud that is not acceptable, so
the model is used only to UNDERSTAND Kannada, never to write it.
"""
from __future__ import annotations

KN: dict[str, tuple[str, str]] = {
    "greet": (
        "ನಮಸ್ಕಾರ {name} ಅವ್ರೆ 🙏 ನಾನು ಮೀರಾ. ನಿಮ್ಮ ದುಡ್ಡು, fail ಆದ payment, ಅಥವಾ ಮೋಸದ ತರ ಕಾಣೋ message — ಏನು ಬೇಕಾದ್ರೂ ಕೇಳಿ.",
        "Namaskaara {name} avre. Naanu Meera. Nimma duddu, fail aada payment, athva mosa-da thara kaano message, enu bekaadru keli."),
    "help": (
        "ನಾನು ಇವೆಲ್ಲ ಮಾಡ್ತೀನಿ: payment ಚೆಕ್ ಮಾಡೋದು · complaint ಹಾಕೋದು · ಇವತ್ತು ಎಷ್ಟು ಖರ್ಚು ಮಾಡ್ಬಹುದು ಹೇಳೋದು · ಮೋಸದ message ಚೆಕ್ ಮಾಡೋದು · ಮೋಸ ಆದ್ರೆ ತಕ್ಷಣ ಸಹಾಯ · ಉಳಿತಾಯ, loan, insurance ಬಗ್ಗೆ ಹೇಳೋದು.",
        "Naanu ivella maadtini. Payment check maadodu, complaint haakodu, ivattu eshtu kharchu maadbahudu helodu, mosa-da message check maadodu, mosa aadre takshana sahaaya."),
    "identity": (
        "ನಾನು ಮೀರಾ, {app} ಒಳಗಿರೋ ಸಹಾಯಕಿ. ನಾನು ಒಬ್ಬ AI ಸಹಾಯಕಿ, ಮನುಷ್ಯಳಲ್ಲ. ನಿಮ್ಮ PIN ಅಥವಾ OTP ನಾನು ಯಾವತ್ತೂ ಕೇಳಲ್ಲ.",
        "Naanu Meera, {app} olagiro sahaayaki. Naanu AI sahaayaki, manushyalalla. Nimma PIN athva OTP naanu yaavattu kelalla."),
    "refuse_pin": (
        "ನಿಲ್ಲಿ! ನಿಮ್ಮ PIN ಅಥವಾ OTP ಯಾರಿಗೂ ಹೇಳ್ಬೇಡಿ, ನನಗೂ ಬೇಡ. ದುಡ್ಡು ಬರೋಕೆ PIN ಯಾವತ್ತೂ ಬೇಕಾಗಲ್ಲ.",
        "Nilli! Nimma PIN athva OTP yaarigu helbedi, nanagu beda. Duddu baroke PIN yaavattu bekaagalla."),
    "rights_breached": (
        "{cp} ಅವ್ರಿಗೆ ಕಳಿಸಿದ {m_amount} payment fail ಆಗಿದೆ, ಆದ್ರೆ ದುಡ್ಡು ಕಟ್ ಆಗಿದೆ. RBI rule ಪ್ರಕಾರ {d_deadline} ಒಳಗೆ ವಾಪಸ್ ಬರ್ಬೇಕಿತ್ತು. ಟೈಮ್ ಮುಗಿದಿದೆ, ಅದಕ್ಕೆ ಇಲ್ಲಿವರೆಗೆ ನಿಮಗೆ {m_comp} ಸಿಗ್ಬೇಕು (ದಿನಕ್ಕೆ ₹100). complaint ಹಾಕ್ಲಾ?",
        "{cp} avrige kalisida {m_amount} payment fail aagide, aadre duddu cut aagide. RBI rule prakaara {d_deadline} olage vaapas barbekittu. Time mugidide, adakke illivarege nimge {m_comp} sigbeku. Complaint haakla?"),
    "rights_within": (
        "{cp} ಅವ್ರಿಗೆ ಕಳಿಸಿದ {m_amount} payment fail ಆಗಿದೆ, ಆದ್ರೆ ದುಡ್ಡು ಕಟ್ ಆಗಿದೆ. {d_deadline} ಒಳಗೆ ವಾಪಸ್ ಬರ್ಲೇಬೇಕು. ಬರ್ಲಿಲ್ಲ ಅಂದ್ರೆ ದಿನಕ್ಕೆ ₹100 ಸಿಗುತ್ತೆ. complaint ಹಾಕ್ಲಾ?",
        "{cp} avrige kalisida {m_amount} payment fail aagide, aadre duddu cut aagide. {d_deadline} olage vaapas barlebeku. Barlilla andre dinakke one hundred rupees sigutte. Complaint haakla?"),
    "rights_not_debited": (
        "{cp} ಅವ್ರಿಗೆ {m_amount} payment fail ಆಗಿದೆ, ಆದ್ರೆ ನಿಮ್ಮ account ಇಂದ ದುಡ್ಡು ಹೋಗಿಲ್ಲ. ಏನೂ ನಷ್ಟ ಆಗಿಲ್ಲ, ಇನ್ನೊಂದ್ಸಲ ಟ್ರೈ ಮಾಡಿ.",
        "{cp} avrige {m_amount} payment fail aagide, aadre nimma account inda duddu hogilla. Enu nashta aagilla, innondsala try maadi."),
    "rights_resolved": (
        "{cp} ಅವ್ರಿಗೆ ಕಳಿಸಿದ {m_amount} ಆಗ್ಲೇ ವಾಪಸ್ ಬಂದಿದೆ. ದುಡ್ಡು ನಿಮ್ಮ account ಅಲ್ಲಿ ಇದೆ.",
        "{cp} avrige kalisida {m_amount} aagle vaapas bandide. Duddu nimma account alli ide."),
    "pending_in": (
        "{cp} ಕಡೆಯಿಂದ {m_amount} ಇನ್ನೂ pending ಇದೆ. ಬರೋವರೆಗೂ ನಾನು ಅದನ್ನ ಲೆಕ್ಕಕ್ಕೆ ತಗೊಳಲ್ಲ. {d_deadline} ಒಳಗೆ ಅವ್ರ bank ಕ್ರೆಡಿಟ್ ಮಾಡ್ಬೇಕು ಅಥವಾ ವಾಪಸ್ ಕಳಿಸ್ಬೇಕು.",
        "{cp} kadeyinda {m_amount} innu pending ide. Barovaregu naanu adanna lekkakke tagolalla. {d_deadline} olage avra bank credit maadbeku, athva vaapas kalisbeku."),
    "txn_found": (
        "ಸಿಕ್ತು. {d_when} — {cp} {dir_kn} {m_amount}. Status: {status_kn}.",
        "Siktu. {d_when}, {cp}, {m_amount}. Status, {status_say}."),
    "txn_none": (
        "ಆ payment ಸಿಗ್ಲಿಲ್ಲ. ಎಷ್ಟು ದುಡ್ಡು ಅಥವಾ ಯಾರ ಹೆಸರು ಅಂತ ಹೇಳಿ — ಉದಾಹರಣೆಗೆ, ಬಾಲಾಜಿಗೆ ಕಳಿಸಿದ ₹2,000.",
        "Aa payment siglilla. Eshtu duddu athva yaara hesaru anta heli. Udaaharanege, Balaji ge kalisida two thousand rupees."),
    "no_failed": (
        "ಒಳ್ಳೆ ಸುದ್ದಿ! ದುಡ್ಡು ಕಟ್ ಆಗಿ fail ಆದ payment ಒಂದೂ ಇಲ್ಲ.",
        "Olle suddi! Duddu cut aagi fail aada payment ondu illa."),
    "case_readback": (
        "ಒಂದ್ಸಲ ಓದ್ತೀನಿ: {d_when} ರಂದು {cp} ಅವ್ರಿಗೆ fail ಆದ {m_amount} payment ಬಗ್ಗೆ complaint. ಹಾಕ್ಲಾ? ಹೌದು ಅಥವಾ ಬೇಡ ಅನ್ನಿ.",
        "Ondsala odtini. {d_when} randu {cp} avrige fail aada {m_amount} payment bagge complaint. Haakla? Houdu athva beda anni."),
    "case_readback_generic": (
        "ಒಂದ್ಸಲ ಓದ್ತೀನಿ: “{desc}” — ಈ complaint ಹಾಕ್ಲಾ? ಹೌದು ಅಥವಾ ಬೇಡ ಅನ್ನಿ.",
        "Ondsala odtini. {desc}. Ee complaint haakla? Houdu athva beda anni."),
    "case_ask_what": (
        "ಸರಿ. complaint ಏನರ ಬಗ್ಗೆ? ಉದಾಹರಣೆಗೆ fail ಆದ payment, pending ಇರೋ ದುಡ್ಡು, ಅಥವಾ ತಪ್ಪಾಗಿ ಕಳಿಸಿದ ದುಡ್ಡು.",
        "Sari. Complaint enara bagge? Udaaharanege, fail aada payment, pending iro duddu, athva tappaagi kalisida duddu."),
    "case_created": (
        "ಆಯ್ತು! ನಿಮ್ಮ complaint number {case_id}. ಏನೇ ಆದ್ರೂ ನಾನು ಹೇಳ್ತೀನಿ. bank ಗಡುವು screen ಮೇಲೆ ಇದೆ.",
        "Aaytu! Nimma complaint number {case_id_spoken}. Ene aadru naanu heltini. Bank deadline screen mele ide."),
    "case_dedupe": (
        "ಈ payment ಗೆ ಆಗ್ಲೇ complaint ಇದೆ — number {case_id}, status: {status_kn}. ಇನ್ನೊಂದು ಹಾಕಿಲ್ಲ.",
        "Ee payment ge aagle complaint ide. Number {case_id_spoken}, status {status_say}. Innondu haakilla."),
    "cancelled": (
        "ಸರಿ, ನಾನು ಏನೂ ಮಾಡಿಲ್ಲ. ರೆಡಿ ಆದಾಗ ಕೇಳಿ.",
        "Sari, naanu enu maadilla. Ready aadaaga keli."),
    "nothing_pending": (
        "ಈಗ ‘ಹೌದು’ ಅನ್ನೋಕೆ ಏನೂ ಬಾಕಿ ಇಲ್ಲ. ಏನು ಮಾಡ್ಬೇಕು ಹೇಳಿ?",
        "Eega houdu annoke enu baaki illa. Enu maadbeku heli?"),
    "case_status": (
        "complaint {case_id}: {status_kn}. ಕೊನೆಯ update: {last}.",
        "Complaint {case_id_spoken}, {status_say}. Koneya update, {last}."),
    "case_none": (
        "ಈಗ ನಿಮ್ಮ ಹತ್ರ open complaint ಯಾವುದೂ ಇಲ್ಲ.",
        "Eega nimma hatra open complaint yaavudu illa."),
    "scan_danger": (
        "ಇದು ಖಂಡಿತ ಮೋಸ ಅನ್ಸುತ್ತೆ: {pattern}. ದುಡ್ಡು ಕಳಿಸ್ಬೇಡಿ, PIN ಹೇಳ್ಬೇಡಿ, ಯಾವ link ಕೂಡ ಒತ್ತಬೇಡಿ.",
        "Idu khandita mosa ansutte. {pattern}. Duddu kalisbedi, PIN helbedi, yaava link kooda ottabedi."),
    "scan_caution": (
        "ಹುಷಾರು. {headline} ಏನಾದ್ರೂ ಮಾಡೋಕೆ ಮುಂಚೆ ಆ ವ್ಯಕ್ತಿ ಜೊತೆ ನೇರವಾಗಿ ಮಾತಾಡಿ ಚೆಕ್ ಮಾಡಿ.",
        "Hushaaru. {headline}. Enaadru maadoke munche aa vyakti jote neravaagi maataadi check maadi."),
    "scan_safe": (
        "ಈ message ಅಲ್ಲಿ ಮೋಸದ ಲಕ್ಷಣ ಏನೂ ಕಾಣ್ಸಿಲ್ಲ. ಆದ್ರೂ PIN, OTP ಯಾರಿಗೂ ಹೇಳ್ಬೇಡಿ.",
        "Ee message alli mosa-da lakshana enu kaansilla. Aadru PIN, OTP yaarigu helbedi."),
    "scan_ask": (
        "ಸರಿ. ಆ message ಇಲ್ಲಿ paste ಮಾಡಿ ಅಥವಾ ಓದಿ — ‘ಈ message ಚೆಕ್ ಮಾಡಿ’ ಅಂತ ಶುರು ಮಾಡಿ.",
        "Sari. Aa message illi paste maadi athva odi. Ee message check maadi anta shuru maadi."),
    "gh_started": (
        "ಹೀಗಾಗಿದ್ದಕ್ಕೆ ತುಂಬಾ ಬೇಜಾರಾಯ್ತು. ಈಗಲೇ 1930 ಗೆ call ಮಾಡಿ. ನಾನು urgent fraud complaint {case_id} ಹಾಕಿದೀನಿ, police report ಕೂಡ ರೆಡಿ ಮಾಡಿದೀನಿ.",
        "Heegaagiddakke tumba bejaaraaytu. Eegale one nine three zero ge call maadi. Naanu urgent fraud complaint {case_id_spoken} haakidini, police report kooda ready maadidini."),
    "today": (
        "ಇವತ್ತು {count} payment ಇಂದ {m_earned} ಬಂದಿದೆ, {m_spent} ಖರ್ಚು ಆಗಿದೆ. ಆರಾಮಾಗಿ {m_sts} ಖರ್ಚು ಮಾಡ್ಬಹುದು.",
        "Ivattu {count} payment inda {m_earned} bandide, {m_spent} kharchu aagide. Aaraamaagi {m_sts} kharchu maadbahudu."),
    "week": (
        "ಈ ವಾರ {m_earned} ಬಂದಿದೆ, {m_spent} ಖರ್ಚು ಆಗಿದೆ. ಈ ತಿಂಗಳು ಕೈಗೆ ಉಳಿದಿದ್ದು {m_net}.",
        "Ee vaara {m_earned} bandide, {m_spent} kharchu aagide. Ee tingalu kaige ulididdu {m_net}."),
    "safe_to_spend": (
        "ನೀವು ಆರಾಮಾಗಿ {m_sts} ಖರ್ಚು ಮಾಡ್ಬಹುದು. ಅಂದ್ರೆ ನಿಮ್ಮ balance {m_bal}, ಈ ವಾರದ bill ಗಳಿಗೆ {m_commit} ತೆಗೆದು. pending ಇರೋ {m_pending} ಲೆಕ್ಕಕ್ಕೆ ತಗೊಂಡಿಲ್ಲ.",
        "Neevu aaraamaagi {m_sts} kharchu maadbahudu. Andre nimma balance {m_bal}, ee vaarada bill-galige {m_commit} tegedu. Pending iro {m_pending} lekkakke tagondilla."),
    "afford_yes": (
        "ಹೌದು, {purpose} ಗೆ {m_amount} ಖರ್ಚು ಮಾಡ್ಬಹುದು. ಆಮೇಲೂ {m_left} ಆರಾಮಾಗಿ ಉಳಿಯುತ್ತೆ.",
        "Houdu, {purpose} ge {m_amount} kharchu maadbahudu. Aamelu {m_left} aaraamaagi uliyutte."),
    "afford_tight": (
        "ಸ್ವಲ್ಪ ಟೈಟ್ ಆಗುತ್ತೆ. ವ್ಯಾಪಾರ ಮಾಮೂಲಿ ತರ ಇದ್ರೆ ಮಾತ್ರ {d_by} ಒಳಗೆ {purpose} ಗೆ {m_amount} ಆಗುತ್ತೆ. options screen ಮೇಲೆ ಇವೆ.",
        "Swalpa tight aagutte. Vyaapaara maamuli thara idre maatra {d_by} olage {purpose} ge {m_amount} aagutte. Options screen mele ive."),
    "afford_short": (
        "ಇನ್ನೂ ಆಗಲ್ಲ. {d_by} ಒಳಗೆ {purpose} ಗೆ ಸುಮಾರು {m_short} ಕಮ್ಮಿ ಆಗುತ್ತೆ. ಕೆಲವು options screen ಮೇಲೆ ಇವೆ.",
        "Innu aagalla. {d_by} olage {purpose} ge sumaaru {m_short} kammi aagutte. Kelavu options screen mele ive."),
    "afford_ask": (
        "ಎಷ್ಟು ಖರ್ಚು ಮಾಡ್ಬೇಕು, ಯಾವುದಕ್ಕೆ? ಉದಾಹರಣೆಗೆ, fridge ಗೆ ₹8,000.",
        "Eshtu kharchu maadbeku, yaavudakke? Udaaharanege, fridge ge eight thousand rupees."),
    "savings_status": (
        "{goal} ಗೆ {m_target} ಅಲ್ಲಿ {m_saved} ಉಳಿಸಿದೀರಾ. ಹೀಗೇ ಹೋದ್ರೆ ಸುಮಾರು {weeks} ವಾರದಲ್ಲಿ ಮುಟ್ತೀರಾ.",
        "{goal} ge {m_target} alli {m_saved} ulisidiraa. Heege hodre sumaaru {weeks} vaaradalli muttiraa."),
    "savings_none": (
        "ಇನ್ನೂ ಉಳಿತಾಯದ goal ಇಲ್ಲ. ಯಾವುದಕ್ಕೆ, ಎಷ್ಟು ಉಳಿಸ್ಬೇಕು ಹೇಳಿ.",
        "Innu ulitaayada goal illa. Yaavudakke, eshtu ulisbeku heli."),
    "savings_readback": (
        "ಒಂದ್ಸಲ ನೋಡ್ತೀನಿ: {goal} ಉಳಿತಾಯ {rule_en} ಗೆ ಬದಲಾಯಿಸೋದು. ಹಾಗಾದ್ರೆ ಸುಮಾರು {weeks} ವಾರದಲ್ಲಿ ಮುಟ್ತೀರಾ. ಬದಲಾಯಿಸ್ಲಾ?",
        "Ondsala nodtini. {goal} ulitaaya {rule_en} ge badalaayisodu. Haagaadre sumaaru {weeks} vaaradalli muttiraa. Badalaayisla?"),
    "savings_changed": (
        "ಆಯ್ತು! ಈಗ ನಿಮ್ಮ ಉಳಿತಾಯ: {rule_en}.",
        "Aaytu! Eega nimma ulitaaya, {rule_en}."),
    "savings_ask": (
        "ಹೇಗೆ ಉಳಿಸ್ಬೇಕು? ಉದಾಹರಣೆಗೆ ಪ್ರತಿ ಮಾರಾಟದಲ್ಲಿ 5%, ಅಥವಾ ವಾರಕ್ಕೆ ₹500.",
        "Hege ulisbeku? Udaaharanege prati maaraatadalli five percent, athva vaarakke five hundred rupees."),
    "credit_comfortable": (
        "{months} ತಿಂಗಳಿಗೆ {m_amount} loan ಅಂದ್ರೆ EMI ಸುಮಾರು {m_emi}. ವ್ಯಾಪಾರ ಕಮ್ಮಿ ಇರೋ ತಿಂಗಳಲ್ಲೂ ಆರಾಮಾಗಿ ಕಟ್ಬಹುದು. ಇದು ಅಂದಾಜು ಮಾತ್ರ, offer ಅಲ್ಲ.",
        "{months} tingalige {m_amount} loan andre EMI sumaaru {m_emi}. Vyaapaara kammi iro tingalallu aaraamaagi katbahudu. Idu andaaju maatra, offer alla."),
    "credit_stretch": (
        "{months} ತಿಂಗಳಿಗೆ {m_amount} loan ಅಂದ್ರೆ EMI ಸುಮಾರು {m_emi}. ವ್ಯಾಪಾರ ಕಮ್ಮಿ ಇರೋ ತಿಂಗಳಲ್ಲಿ ಕಷ್ಟ ಆಗ್ಬಹುದು. ಸುಮಾರು {m_suggest} ಆದ್ರೆ ಸೇಫ್.",
        "{months} tingalige {m_amount} loan andre EMI sumaaru {m_emi}. Vyaapaara kammi iro tingalalli kashta aagbahudu. Sumaaru {m_suggest} aadre safe."),
    "credit_risky": (
        "{months} ತಿಂಗಳಿಗೆ {m_amount} loan ಅಂದ್ರೆ EMI ಸುಮಾರು {m_emi}. ಕಮ್ಮಿ ವ್ಯಾಪಾರದ ತಿಂಗಳಿಗೆ ಇದು risk. ಸುಮಾರು {m_suggest} ಆದ್ರೆ ಸೇಫ್.",
        "{months} tingalige {m_amount} loan andre EMI sumaaru {m_emi}. Kammi vyaapaarada tingalige idu risk. Sumaaru {m_suggest} aadre safe."),
    "credit_ask": (
        "ಎಷ್ಟು loan ಬೇಕು, ಎಷ್ಟು ತಿಂಗಳಿಗೆ?",
        "Eshtu loan beku, eshtu tingalige?"),
    "policy_yes": (
        "ಹೌದು, {product} ಅಲ್ಲಿ ಇದು cover ಆಗುತ್ತೆ. {answer_short}",
        "Houdu, {product} alli idu cover aagutte. {answer_short}"),
    "policy_partly": (
        "{product} ಅಲ್ಲಿ ಸ್ವಲ್ಪ ಮಟ್ಟಿಗೆ cover ಆಗುತ್ತೆ, ಕೆಲವು ಷರತ್ತು ಇದೆ. {answer_short}",
        "{product} alli swalpa mattige cover aagutte, kelavu sharattu ide. {answer_short}"),
    "policy_no": (
        "ಇಲ್ಲ, {product} ಅಲ್ಲಿ ಇದು cover ಆಗಲ್ಲ. {answer_short}",
        "Illa, {product} alli idu cover aagalla. {answer_short}"),
    "policy_unclear": (
        "policy ಅಲ್ಲಿ ಇದರ ಬಗ್ಗೆ ಸರಿಯಾಗಿ ಹೇಳಿಲ್ಲ. ಪೂರ್ತಿ policy ನೋಡಿ ಅಥವಾ insurance ಕಂಪನಿನ ಕೇಳಿ.",
        "Policy alli idara bagge sariyaagi helilla. Poorti policy nodi athva insurance company na keli."),
    "lang_switched": (
        "ಸರಿ! ಇನ್ಮೇಲೆ ಕನ್ನಡದಲ್ಲೇ ಮಾತಾಡ್ತೀನಿ.",
        "Sari! Inmele Kannada-dalle maataadtini."),
    "nav_open": (
        "{screen_kn} ತೆಗೀತಿದೀನಿ.",
        "{screen_en} tegeetidini."),
    "thanks": (
        "ಪರವಾಗಿಲ್ಲ! ಯಾವಾಗ ಬೇಕಾದ್ರೂ ಕೇಳಿ, ನಾನಿದೀನಿ.",
        "Paravaagilla! Yaavaaga bekaadru keli, naanidini."),
    "how_are_you": (
        "ನಾನು ಚೆನ್ನಾಗಿದೀನಿ, ಥ್ಯಾಂಕ್ಸ್. ಇವತ್ತು ವ್ಯಾಪಾರ ಹೇಗಿದೆ?",
        "Naanu chennaagidini, thanks. Ivattu vyaapaara hegide?"),
    "unknown": (
        "ಕ್ಷಮಿಸಿ, ಸರಿಯಾಗಿ ಕೇಳಿಸ್ಲಿಲ್ಲ. ಇನ್ನೊಂದ್ಸಲ ಸ್ವಲ್ಪ ಬೇರೆ ತರ ಹೇಳ್ತೀರಾ?",
        "Sorry, sariyaagi kelislilla. Innondsala swalpa bere thara heltiraa?"),
}

# "I didn't catch that" must never sound like a stuck record: rotate.
UNKNOWN_VARIANTS = [
    ("ಕ್ಷಮಿಸಿ, ಸರಿಯಾಗಿ ಕೇಳಿಸ್ಲಿಲ್ಲ. ಇನ್ನೊಂದ್ಸಲ ಸ್ವಲ್ಪ ಬೇರೆ ತರ ಹೇಳ್ತೀರಾ?", "Sorry, sariyaagi kelislilla. Innondsala swalpa bere thara heltiraa?"),
    ("ಅರ್ಥ ಆಗ್ಲಿಲ್ಲ — payment, complaint, ಅಥವಾ ಮೋಸದ message, ಯಾವುದರ ಬಗ್ಗೆ?", "Artha aaglilla. Payment, complaint, athva mosa-da message, yaavudara bagge?"),
    ("ಒಂದ್ಸಲ ಚಿಕ್ಕದಾಗಿ ಹೇಳಿ — ಉದಾಹರಣೆಗೆ ‘ಇವತ್ತು ಎಷ್ಟು ಬಂತು?’", "Ondsala chikkadaagi heli. Udaaharanege, ivattu eshtu bantu?"),
]

STATUS_KN_SAY = {
    "submitted": "register aagide", "verified": "check aagide", "in_review": "check maadtaa idaare",
    "action_required": "nimma kadeyinda ondu vishaya beku", "resolved": "solve aagide", "rejected": "reject aagide",
    "escalated": "mele kalsidaare", "success": "success aagide", "pending": "pending ide", "failed": "fail aagide",
    "reversed": "duddu vaapas bandide",
}
STATUS_KN = {
    "submitted": "ದಾಖಲಾಗಿದೆ", "verified": "ಚೆಕ್ ಆಗಿದೆ", "in_review": "ಚೆಕ್ ಮಾಡ್ತಾ ಇದಾರೆ", "action_required": "ನಿಮ್ಮ ಕಡೆಯಿಂದ ಒಂದು ವಿಷಯ ಬೇಕು",
    "resolved": "ಸರಿ ಹೋಗಿದೆ", "rejected": "reject ಆಗಿದೆ", "escalated": "ಮೇಲಿನವರಿಗೆ ಕಳಿಸಿದಾರೆ", "success": "ಸಕ್ಸಸ್", "pending": "pending",
    "failed": "fail", "reversed": "ದುಡ್ಡು ವಾಪಸ್ ಬಂದಿದೆ",
}

# Follow-up questions in Kannada (asked after an answer so the person always knows what to do next).
FOLLOW_KN = [
    ("ಬೇರೆ ಏನಾದ್ರೂ ಬೇಕಾ?", "Bere enaadru beka?"),
    ("ಇನ್ನೇನು ಮಾಡ್ಲಿ ನಿಮಗೆ?", "Innenu maadli nimge?"),
    ("ಇನ್ನೇನಾದ್ರೂ ನೋಡ್ಬೇಕಾ?", "Innenaadru nodbeka?"),
]

# The chips under a reply, in Kannada (sent back as text; the intent rules understand these words).
SUGG_KN = {
    "default": ["ಇವತ್ತು ಎಷ್ಟು ಬಂತು?", "fail ಆದ payment ಇದೆಯಾ?", "ಈ message ಮೋಸನಾ?"],
    "rights": ["complaint ಹಾಕಿ", "ದುಡ್ಡು ಯಾವಾಗ ವಾಪಸ್ ಬರುತ್ತೆ?", "ಎಷ್ಟು ಖರ್ಚು ಮಾಡ್ಬಹುದು?"],
    "confirm": ["ಹೌದು", "ಬೇಡ"],
    "case": ["ನನ್ನ complaint ಏನಾಯ್ತು?", "fail ಆದ payment ಇದೆಯಾ?", "ಎಷ್ಟು ಖರ್ಚು ಮಾಡ್ಬಹುದು?"],
    "money": ["fridge ಗೆ ₹8,000 ಖರ್ಚು ಮಾಡ್ಬಹುದಾ?", "ನನ್ನ ಉಳಿತಾಯ ಹೇಗಿದೆ?", "ಈ ವಾರ ಎಷ್ಟು ಬಂತು?"],
    "safety": ["ನನಗೆ ಮೋಸ ಆಯ್ತು", "ಈ message ಮೋಸನಾ?", "PIN ಯಾಕೆ ಹೇಳ್ಬಾರ್ದು?"],
    "savings": ["ಪ್ರತಿ ಮಾರಾಟದಲ್ಲಿ 10% ಉಳಿಸಿ", "ವಾರಕ್ಕೆ ₹500 ಉಳಿಸಿ", "ಈಗ ₹3,000 ಖರ್ಚು ಮಾಡ್ಬಹುದಾ?"],
    "credit": ["12 ತಿಂಗಳಿಗೆ ₹25,000 loan", "ಎಷ್ಟು ಖರ್ಚು ಮಾಡ್ಬಹುದು?", "ಅಂಗಡಿ insurance ಅಲ್ಲಿ ಬೆಂಕಿ cover ಆಗುತ್ತಾ?"],
    "policy": ["ಕಳ್ಳತನ cover ಆಗುತ್ತಾ?", "health ಅಲ್ಲಿ ಹೆರಿಗೆ cover ಆಗುತ್ತಾ?", "hospital cash ಅಂದ್ರೆ ಏನು?"],
}

# Fixed English lines the brain says outside the templates (follow-up questions and their yes/no answers).
LINES_KN: dict[str, tuple[str, str]] = {
    "Shall I tell you how much you can safely spend this evening?": ("ಇವತ್ತು ಸಂಜೆ ಎಷ್ಟು ಆರಾಮಾಗಿ ಖರ್ಚು ಮಾಡ್ಬಹುದು ಅಂತ ಹೇಳ್ಲಾ?", "Ivattu sanje eshtu aaraamaagi kharchu maadbahudu anta hella?"),
    "Shall I tell you how much you can safely spend today?": ("ಇವತ್ತು ಎಷ್ಟು ಆರಾಮಾಗಿ ಖರ್ಚು ಮಾಡ್ಬಹುದು ಅಂತ ಹೇಳ್ಲಾ?", "Ivattu eshtu aaraamaagi kharchu maadbahudu anta hella?"),
    "Planning a bigger purchase? Tell me what and how much, and I will check.": ("ಏನಾದ್ರೂ ದೊಡ್ಡದು ತಗೋಬೇಕಾ? ಏನು, ಎಷ್ಟು ಅಂತ ಹೇಳಿ, ನಾನು ನೋಡ್ತೀನಿ.", "Enaadru doddadu tagobeka? Enu, eshtu anta heli, naanu nodtini."),
    "Shall I show you your savings goal?": ("ನಿಮ್ಮ ಉಳಿತಾಯದ goal ತೋರಿಸ್ಲಾ?", "Nimma ulitaayada goal torisla?"),
    "Shall I check how much you can safely spend today?": ("ಇವತ್ತು ಎಷ್ಟು ಖರ್ಚು ಮಾಡ್ಬಹುದು ಅಂತ ನೋಡ್ಲಾ?", "Ivattu eshtu kharchu maadbahudu anta nodla?"),
    "Have you called 1930 yet?": ("1930 ಗೆ call ಮಾಡಿದ್ರಾ?", "One nine three zero ge call maadidra?"),
    "Well done, Anjali ji. Keep your complaint number ready. I will update you here as soon as the bank responds.": (
        "ಒಳ್ಳೇದು ಮಾಡಿದ್ರಿ ಅಂಜಲಿ ಅವ್ರೆ. complaint number ಹತ್ರ ಇಟ್ಕೊಳ್ಳಿ. bank ಉತ್ತರ ಕೊಟ್ಟ ತಕ್ಷಣ ಇಲ್ಲೇ ಹೇಳ್ತೀನಿ.",
        "Olledu maadidri Anjali avre. Complaint number hatra itkolli. Bank uttara kotta takshana ille heltini."),
    "Please call 1930 right now. It is free and open all day. Tell them your complaint number, and they can try to freeze the money.": (
        "ದಯವಿಟ್ಟು ಈಗಲೇ 1930 ಗೆ call ಮಾಡಿ. ಅದು free, ದಿನ ಪೂರ್ತಿ open ಇರುತ್ತೆ. complaint number ಹೇಳಿ, ಅವ್ರು ದುಡ್ಡು freeze ಮಾಡೋಕೆ ಟ್ರೈ ಮಾಡ್ತಾರೆ.",
        "Dayavittu eegale one nine three zero ge call maadi. Adu free, dina poorti open irutte. Complaint number heli, avru duddu freeze maadoke try maadtaare."),
    "Shall I show you your rights and the bank's deadline?": ("ನಿಮ್ಮ ಹಕ್ಕುಗಳು, bank ಗಡುವು ತೋರಿಸ್ಲಾ?", "Nimma hakkugalu, bank deadline torisla?"),
    "Would you like to know what to do if the bank misses the deadline?": ("bank ಟೈಮ್‌ಗೆ ಸರಿ ಮಾಡ್ಲಿಲ್ಲ ಅಂದ್ರೆ ಏನು ಮಾಡ್ಬೇಕು ಅಂತ ಹೇಳ್ಲಾ?", "Bank time ge sari maadlilla andre enu maadbeku anta hella?"),
    "Does any of these payments look unfamiliar to you?": ("ಇದ್ರಲ್ಲಿ ಯಾವುದಾದ್ರೂ payment ಗೊತ್ತಿಲ್ದೇ ಇರೋದು ಇದೆಯಾ?", "Idralli yaavudaadru payment gottilde irodu ideya?"),
    "Good, everything looks in order, Anjali ji.": ("ಒಳ್ಳೇದು, ಎಲ್ಲಾ ಸರಿ ಇದೆ ಅಂಜಲಿ ಅವ್ರೆ.", "Olledu, ella sari ide Anjali avre."),
    "Shall I explain the EMI in simple words?": ("EMI ನ ಸುಲಭವಾಗಿ ಹೇಳ್ಲಾ?", "EMI na sulabhavaagi hella?"),
    "Shall I check whether your policy covers your shop stock?": ("ನಿಮ್ಮ policy ಅಲ್ಲಿ ಅಂಗಡಿ stock cover ಆಗುತ್ತಾ ನೋಡ್ಲಾ?", "Nimma policy alli angadi stock cover aagutta nodla?"),
    "Have you clicked the link or replied to them?": ("ಆ link ಒತ್ತಿದ್ರಾ ಅಥವಾ ಅವ್ರಿಗೆ reply ಮಾಡಿದ್ರಾ?", "Aa link ottidra athva avrige reply maadidra?"),
    "Good. Do not click or reply. Just delete it and block the number. You are safe.": (
        "ಒಳ್ಳೇದು. link ಒತ್ತಬೇಡಿ, reply ಮಾಡ್ಬೇಡಿ. delete ಮಾಡಿ, number block ಮಾಡಿ. ನೀವು ಸೇಫ್.",
        "Olledu. Link ottabedi, reply maadbedi. Delete maadi, number block maadi. Neevu safe."),
    "Did it come from a number you know?": ("ಇದು ಗೊತ್ತಿರೋ number ಇಂದ ಬಂತಾ?", "Idu gottiro number inda banta?"),
    "Then it is most likely fine. Still, never share your PIN or OTP with anyone.": ("ಹಾಗಾದ್ರೆ ಪರವಾಗಿಲ್ಲ ಅನ್ಸುತ್ತೆ. ಆದ್ರೂ PIN, OTP ಯಾರಿಗೂ ಹೇಳ್ಬೇಡಿ.", "Haagaadre paravaagilla ansutte. Aadru PIN, OTP yaarigu helbedi."),
    "Then be careful. Do not click any link or call back. You can simply block the number.": ("ಹಾಗಾದ್ರೆ ಹುಷಾರು. ಯಾವ link ಒತ್ತಬೇಡಿ, ವಾಪಸ್ call ಮಾಡ್ಬೇಡಿ. number block ಮಾಡಿ ಸಾಕು.", "Haagaadre hushaaru. Yaava link ottabedi, vaapas call maadbedi. Number block maadi saaku."),
    "No problem, Anjali ji.": ("ಪರವಾಗಿಲ್ಲ ಅಂಜಲಿ ಅವ್ರೆ.", "Paravaagilla Anjali avre."),
    "Okay.": ("ಸರಿ.", "Sari."),
}

NAMES_KN = {"Anjali": "ಅಂಜಲಿ", "Rohit": "ರೋಹಿತ್", "Priya": "ಪ್ರಿಯಾ", "Neha": "ನೇಹಾ", "Arjun": "ಅರ್ಜುನ್", "Sunil": "ಸುನಿಲ್", "Vikram": "ವಿಕ್ರಮ್"}
