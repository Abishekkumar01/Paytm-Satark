"""Policy explainer: illustrative micro-insurance products + a cited, offline Q&A retriever.

WHY lexical (BM25) retrieval instead of embeddings or a chatbot:
  * Transparent — every answer points to the exact clause and quotes its own words, so a
    shopkeeper (or a support agent) can check the claim against the policy text themselves.
  * Offline and deterministic — no model, no network, no GPU; the same question always gives
    the same clauses, which makes the behaviour testable and auditable.
  * Small vocabulary gap is closed by hand — a stemmer plus a synonym/translation map
    (Hinglish / Kannada-in-Latin words such as "chori", "aag", "kallatana", "aspatre") maps
    everyday words onto the policy's concepts, which is enough for short policy wordings.
The coverage verdict ("yes" / "no" / "partly" / "unclear") is decided from hand-written clause
tags, never by a model. An LLM may only reword the English answer; it can never change the
verdict or the citations.

All products below are ILLUSTRATIVE (illustrative=True, generic "Partner Insurer" names); they
are not real insurance products and not offers of any insurer.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from functools import lru_cache
from typing import Optional

from ..config import APP_NAME
from ..schemas import Citation, Clause, InsuranceProduct, PolicyAnswer
from ..util import inr

__all__ = ["PRODUCTS", "CLAUSE_TAGS", "ask", "get_product", "retrieve", "tokenize"]

# ======================================================================== products
_C = Clause

PRODUCTS: list[InsuranceProduct] = [
    InsuranceProduct(
        id="ins_shop", name="Shop Suraksha", insurer="Partner Insurer A", kind="shop",
        premium_year=1460, per_day=4, cover=200000,
        highlights=[
            "Fire, lightning and short-circuit damage to stock and fittings",
            "Burglary of stock with forced entry (police FIR needed)",
            "Flood, storm, heavy rain and riot damage",
            "About ₹4 a day for ₹2,00,000 of cover",
        ],
        exclusions=[
            "War, terrorism and nuclear risks",
            "Wear and tear or machine breakdown",
            "Theft without forced entry, or by staff",
            "Shortages found only at stock-taking",
        ],
        clauses=[
            _C(id="SS-1", title="What this policy protects",
               text="This policy protects the contents of your shop at the address in the schedule: "
                    "stock in trade, furniture, fixtures and fittings. Cover applies only while these items "
                    "are inside the shop premises. The most we pay in one policy year is the sum insured "
                    "of ₹2,00,000."),
            _C(id="SS-2", title="Fire and lightning",
               text="We pay for loss of or damage to your stock and fittings caused by fire, including fire "
                    "started by an electrical short circuit, and by lightning. Damage caused by smoke or by "
                    "firefighting efforts to put out the blaze is also covered. We pay the cost to repair or "
                    "replace the damaged items at their present market value."),
            _C(id="SS-3", title="Burglary and theft",
               text="We cover stock and fittings stolen in a burglary, that is, when someone breaks into the "
                    "shop by force. There must be visible signs of forced and violent entry or exit, and you "
                    "must file a police FIR within 24 hours of discovering the loss. Theft by your own "
                    "employees or family members, or shoplifting during business hours, is not covered."),
            _C(id="SS-4", title="Flood, storm and riot",
               text="Damage to your stock and fittings from flood, storm, cyclone, inundation or heavy rain "
                    "entering the shop is covered. Loss caused by riot, strike or malicious damage by "
                    "outsiders is also covered. Slow seepage, damp, or leaks caused by poor maintenance of "
                    "the building are not covered."),
            _C(id="SS-5", title="Limits and deductible",
               text="You bear the first ₹1,000 of every claim yourself (the deductible). The most we pay for "
                    "any single item is ₹25,000 unless it is listed separately in the schedule. Cash kept in "
                    "the shop is covered only up to ₹5,000, and only when it is taken from a locked safe "
                    "during a burglary."),
            _C(id="SS-6", title="How to make a claim",
               text="Tell the insurer through the app or the helpline within 7 days of the loss. Keep the "
                    "damaged items and bills until the surveyor has inspected them, and share photos, the "
                    "stock register and the FIR where needed. Claims are settled within 30 days of receiving "
                    "all documents."),
            _C(id="SS-7", title="What is not covered",
               text="We do not pay for loss caused by war, invasion, act of a foreign enemy, terrorism or "
                    "nuclear risks. Wear and tear, gradual deterioration and electrical or mechanical "
                    "breakdown of machines are not covered. Shortages found only during stock-taking, or "
                    "goods left outside the shop overnight, are also excluded."),
            _C(id="SS-8", title="Premium, renewal and cancellation",
               text="The policy runs for 12 months and the premium is ₹1,460 a year, which works out to "
                    "about ₹4 a day. You can cancel within 15 days of purchase for a full refund if no claim "
                    "has been made. Renew before the end date to keep continuous cover."),
        ],
    ),
    InsuranceProduct(
        id="ins_health", name="Swasthya Micro", insurer="Partner Insurer B", kind="health",
        premium_year=2190, per_day=6, cover=200000,
        highlights=[
            "₹2,00,000 hospitalisation cover per year",
            "Day-care procedures like dialysis and cataract surgery",
            "Cashless treatment at network hospitals",
            "Accidents covered from day one",
        ],
        exclusions=[
            "Illness in the first 30 days (except accidents)",
            "Pre-existing diseases for the first 2 years",
            "Maternity and delivery expenses",
            "OPD visits and medicines without admission",
        ],
        clauses=[
            _C(id="SM-1", title="Hospitalisation cover",
               text="We pay reasonable medical expenses when you are admitted to a hospital for treatment of "
                    "an illness or injury. This includes room rent, nursing, surgeon and specialist fees during "
                    "the stay, medicines, tests and operation theatre charges. The total paid in a policy year "
                    "will not exceed the sum insured of ₹2,00,000."),
            _C(id="SM-2", title="Day-care treatment",
               text="Procedures that need less than 24 hours in hospital because of modern technology, such as "
                    "cataract surgery, dialysis and chemotherapy, are covered. They are paid in the same way as "
                    "a regular hospital admission, up to the sum insured."),
            _C(id="SM-3", title="Cashless and reimbursement claims",
               text="At a network hospital, show your e-card at the insurance desk and the insurer pays the "
                    "hospital directly, so you pay only for items that are not covered. At a non-network "
                    "hospital you pay first and send the bills for reimbursement within 30 days of discharge."),
            _C(id="SM-4", title="Initial 30-day waiting period",
               text="No claim is paid for an illness that starts in the first 30 days after the policy begins. "
                    "This waiting period does not apply when you are admitted because of an accident. It also "
                    "does not apply again when you renew without a break."),
            _C(id="SM-5", title="Pre-existing diseases",
               text="Conditions you already had before buying the policy, such as diabetes or high blood "
                    "pressure, are called pre-existing diseases. Hospital treatment for them is covered only "
                    "after 2 years of continuous cover with us. You must declare them honestly when you buy."),
            _C(id="SM-6", title="Maternity and OPD are not covered",
               text="Maternity expenses, including normal or caesarean delivery and pregnancy-related tests, are "
                    "not covered. Outpatient (OPD) treatment such as consultations at a clinic, medicines bought "
                    "without admission and routine check-ups is not covered either."),
            _C(id="SM-7", title="Other exclusions",
               text="We do not pay for cosmetic or plastic surgery, dental treatment unless needed after an "
                    "accident, or spectacles and hearing aids. Self-inflicted injury and treatment for alcohol "
                    "or drug abuse are excluded. Injury caused by war or nuclear risks is not covered."),
            _C(id="SM-8", title="Before and after hospitalisation",
               text="Medical expenses in the 30 days before admission and the 60 days after discharge are paid, "
                    "if they relate to the same illness for which the hospital claim was accepted. These "
                    "expenses count towards the yearly sum insured."),
        ],
    ),
    InsuranceProduct(
        id="ins_kamai", name="Kamai Kavach", insurer="Partner Insurer C", kind="accident",
        premium_year=730, per_day=2, cover=500000,
        highlights=[
            "₹5,00,000 for accidental death or permanent disability",
            "₹500 hospital cash per day (after 24 hours, up to 30 days)",
            "Covers you 24x7 anywhere in India",
            "About ₹2 a day",
        ],
        exclusions=[
            "Self-inflicted injury or suicide attempt",
            "Accidents under the influence of alcohol or drugs",
            "War, invasion and nuclear risks",
            "Illness or disease not caused by an accident",
        ],
        clauses=[
            _C(id="KK-1", title="Accidental death",
               text="If you die because of an accident within 365 days of that accident, we pay the full sum "
                    "insured of ₹5,00,000 to your nominee. The accident must be sudden, unforeseen and caused "
                    "by external, violent and visible means."),
            _C(id="KK-2", title="Permanent disability",
               text="If an accident leaves you permanently and totally disabled, for example loss of both eyes "
                    "or both hands, we pay 100% of the sum insured. For permanent partial disability, such as "
                    "loss of one finger or one eye, we pay the percentage shown in the disability table."),
            _C(id="KK-3", title="Daily hospital cash",
               text="If an accident puts you in hospital for more than 24 hours, we pay ₹500 for each day of "
                    "admission. Hospital cash is paid for at most 30 days in a policy year. Admission for an "
                    "illness that was not caused by an accident does not qualify."),
            _C(id="KK-4", title="Where and when you are covered",
               text="You are covered 24 hours a day, anywhere in India: at work, on the road and at home. The "
                    "policy is open to earners aged 18 to 65 years."),
            _C(id="KK-5", title="What is not covered",
               text="We do not pay for self-inflicted injury, suicide or attempted suicide. Accidents while under "
                    "the influence of alcohol or drugs are excluded. Loss caused by war, invasion or nuclear "
                    "risks, and any illness or disease, is not covered."),
            _C(id="KK-6", title="How to claim",
               text="Inform the insurer within 30 days of the accident through the app or helpline. Send the "
                    "FIR or medical report, hospital discharge summary and bills; for a death claim the nominee "
                    "also sends the post-mortem report and death certificate. Late claims may be rejected "
                    "unless there was a genuine reason for the delay."),
            _C(id="KK-7", title="Premium and nominee",
               text="The premium is ₹730 a year, about ₹2 a day, and can be paid from your wallet or bank "
                    "account. Name a nominee when you buy and keep their details up to date. The policy "
                    "renews every year if you pay before the end date."),
        ],
    ),
]

_PRODUCT_BY_ID = {p.id: p for p in PRODUCTS}

CLAUSE_TAGS: dict[str, list[str]] = {
    # Shop Suraksha
    "SS-1": ["covers:stock", "covers:shop", "limit:sum_insured", "condition:premises"],
    "SS-2": ["covers:fire", "covers:lightning", "covers:smoke", "covers:stock", "covers:shop"],
    "SS-3": ["covers:theft", "covers:stock", "condition:forced_entry", "condition:fir_24h", "excludes:shoplifting"],
    "SS-4": ["covers:flood", "covers:storm", "covers:riot", "covers:stock", "excludes:seepage"],
    "SS-5": ["limit:deductible", "limit:single_item", "limit:cash", "covers:cash"],
    "SS-6": ["process:claim", "condition:notice_7d"],
    "SS-7": ["excludes:war", "excludes:terrorism", "excludes:nuclear", "excludes:wear", "excludes:breakdown",
             "excludes:shortage"],
    "SS-8": ["process:renewal", "process:cancel", "process:premium"],
    # Swasthya Micro
    "SM-1": ["covers:hospital", "covers:surgery", "covers:accident"],
    "SM-2": ["covers:daycare", "covers:surgery", "covers:dialysis"],
    "SM-3": ["process:claim", "process:cashless", "covers:cashless", "condition:reimburse_30d"],
    "SM-4": ["waiting:30d", "covers:accident"],
    "SM-5": ["covers:preexisting", "waiting:2y"],
    "SM-6": ["excludes:maternity", "excludes:opd"],
    "SM-7": ["excludes:cosmetic", "excludes:dental", "excludes:selfinjury", "excludes:intoxication",
             "excludes:war", "excludes:nuclear"],
    "SM-8": ["covers:hospital", "limit:pre_post"],
    # Kamai Kavach
    "KK-1": ["covers:death", "covers:accident"],
    "KK-2": ["covers:disability", "covers:accident", "limit:disability_table"],
    "KK-3": ["covers:hospital", "covers:cash", "covers:accident", "condition:admit_24h", "limit:30days",
             "excludes:illness"],
    "KK-4": ["covers:accident", "scope:india", "condition:age_18_65"],
    "KK-5": ["excludes:selfinjury", "excludes:intoxication", "excludes:war", "excludes:nuclear", "excludes:illness"],
    "KK-6": ["process:claim", "condition:notice_30d"],
    "KK-7": ["process:premium", "process:nominee", "process:renewal"],
}

# Human phrasing for the conditions/limits a tag implies (used in the deterministic answer).
_TAG_NOTES: dict[str, str] = {
    "limit:sum_insured": "the yearly payout is capped at the sum insured",
    "condition:premises": "items must be inside the shop premises",
    "condition:forced_entry": "there must be visible signs of forced entry",
    "condition:fir_24h": "a police FIR is needed within 24 hours",
    "limit:deductible": "you bear the first ₹1,000 of each claim",
    "limit:single_item": "any single item is capped at ₹25,000",
    "limit:cash": "cash is covered only up to ₹5,000 from a locked safe",
    "condition:notice_7d": "the insurer must be told within 7 days",
    "condition:reimburse_30d": "reimbursement bills must be sent within 30 days of discharge",
    "waiting:30d": "illness in the first 30 days is not covered (accidents are)",
    "waiting:2y": "it is covered only after 2 years of continuous cover",
    "limit:pre_post": "only expenses 30 days before and 60 days after admission count",
    "limit:disability_table": "partial disability is paid as a percentage from the table",
    "condition:admit_24h": "you must be in hospital for more than 24 hours",
    "limit:30days": "it is paid for at most 30 days a year",
    "condition:age_18_65": "the insured must be 18 to 65 years old",
    "condition:notice_30d": "the claim must be reported within 30 days",
}

_LABELS: dict[str, str] = {
    "fire": "fire damage", "theft": "theft or burglary", "flood": "flood or rain damage", "storm": "storm damage",
    "riot": "riot damage", "war": "war damage", "terrorism": "terrorism", "nuclear": "nuclear risk",
    "stock": "your stock", "shop": "your shop's contents", "cash": "cash", "lightning": "lightning damage",
    "smoke": "smoke damage", "wear": "wear and tear", "breakdown": "machine breakdown",
    "shortage": "a stock-taking shortage", "seepage": "seepage or damp", "shoplifting": "shoplifting",
    "hospital": "hospital treatment", "daycare": "day-care treatment", "surgery": "surgery",
    "dialysis": "dialysis", "accident": "accident injury", "preexisting": "pre-existing disease treatment",
    "maternity": "maternity or delivery expense", "opd": "OPD (outpatient) treatment", "cosmetic": "cosmetic surgery",
    "dental": "dental treatment", "selfinjury": "self-inflicted injury", "intoxication": "an accident under alcohol or drugs",
    "death": "accidental death", "disability": "disability", "illness": "illness not caused by an accident",
    "cashless": "cashless treatment",
}

# ======================================================================== text processing
_STOP = {
    "a", "an", "the", "is", "are", "am", "was", "were", "be", "been", "my", "me", "i", "we", "you", "your",
    "our", "it", "its", "this", "that", "of", "in", "on", "at", "to", "for", "from", "by", "with", "and", "or",
    "if", "do", "does", "did", "will", "would", "can", "could", "should", "what", "which", "who", "how", "when",
    "where", "why", "any", "all", "get", "got", "there", "they", "them", "so", "as", "about", "also", "than",
    "cover", "covered", "covers", "coverage", "insurance", "insured", "policy", "plan", "pay", "paid", "us",
    "under", "only", "not", "no", "yes", "such", "per", "each", "case", "happen", "happens", "happened",
    # Hinglish / Kannada-in-Latin fillers
    "kya", "hai", "hain", "ho", "hua", "gaya", "gayi", "toh", "to", "ka", "ki", "ke", "mera", "meri", "mere",
    "mein", "me", "agar", "milega", "milegi", "kaise", "nahi", "na", "aur", "bhi", "ide", "aadre", "nanna",
    "nanage", "sigutta", "beku", "enu", "aagide", "aaytu", "illa",
}

# Multi-word phrases rewritten to one token before tokenising.
_PHRASES: list[tuple[str, str]] = [
    (r"self[\s-]*inflicted\s+injur(?:y|ies)", "selfinjury"),
    (r"self[\s-]*inflicted", "selfinjury"),
    (r"self[\s-]*(?:harm|injury)", "selfinjury"),
    (r"attempted\s+suicide|suicide\s+attempt", "selfinjury"),
    (r"pre[\s-]*existing", "preexisting"),
    (r"purani\s+bimari", "preexisting"),
    (r"day[\s-]*care", "daycare"),
    (r"money\s+back", "claim"),
    (r"short[\s-]*circuit", "fire"),
    (r"wear\s+and\s+tear", "wear"),
    (r"out[\s-]*patient", "opd"),
    (r"stock[\s-]*taking", "shortage"),
]

# canonical concept -> variants (English, Hinglish, Kannada in Latin and native scripts).
_SYNONYMS: dict[str, list[str]] = {
    "fire": ["fire", "fires", "burn", "burnt", "burned", "burning", "blaze", "aag", "benki", "आग", "ಬೆಂಕಿ"],
    "theft": ["theft", "stolen", "steal", "stole", "burglary", "burglar", "robbery", "robbed", "chori", "chor",
              "kalla", "kallatana", "kalvu", "चोरी", "ಕಳ್ಳತನ", "ಕಳವು"],
    "flood": ["flood", "flooding", "water", "rain", "rains", "inundation", "baadh", "badh", "pravaha", "बाढ़",
              "ಪ್ರವಾಹ"],
    "hospital": ["hospital", "admitted", "admission", "admit", "aspatre", "aspatal", "hospitalised",
                 "hospitalized", "hospitalisation", "hospitalization", "अस्पताल", "ಆಸ್ಪತ್ರೆ"],
    "accident": ["accident", "accidental", "injury", "injuries", "injured", "hurt", "durghatna", "apaghata",
                 "दुर्घटना", "ಅಪಘಾತ"],
    "stock": ["stock", "goods", "maal", "saamaan", "saman", "inventory", "merchandise", "सामान", "माल"],
    "maternity": ["maternity", "pregnancy", "pregnant", "delivery", "caesarean", "childbirth", "prasav"],
    "opd": ["opd", "doctor", "consultation", "consultations", "clinic", "checkup"],
    "claim": ["claim", "reimburse", "reimbursement", "refund"],
    "shop": ["shop", "dukaan", "dukan", "angadi", "store", "दुकान", "ಅಂಗಡಿ"],
    "death": ["death", "died", "die", "dies", "dead", "maut", "marana", "मौत", "ಸಾವು"],
    "war": ["war", "invasion", "yuddh", "yudh", "yuddha", "युद्ध", "ಯುದ್ಧ"],
    "riot": ["riot", "riots", "dange", "danga", "strike"],
    "storm": ["storm", "cyclone", "toofan", "tufan", "andhi", "gaali"],
    "terrorism": ["terrorism", "terror", "terrorist", "blast"],
    "cash": ["cash", "money", "paisa", "paise", "rupees"],
    "disability": ["disability", "disabled", "handicap", "viklang", "angavikala"],
    "intoxication": ["alcohol", "drunk", "drugs", "drug", "sharab", "nasha", "intoxication"],
    "illness": ["illness", "disease", "sick", "sickness", "bimari", "bimar", "fever", "kayile"],
    "lightning": ["lightning", "bijli", "sidilu"],
    "surgery": ["surgery", "operation", "surgeon"],
    "cashless": ["cashless", "ecard"],
    "day": ["day", "days", "din", "dina"],
}


def _stem(tok: str) -> str:
    """Tiny suffix stripper (enough for short policy wordings; same function on docs and queries)."""
    if len(tok) <= 3 or not tok.isascii():
        return tok
    if tok.endswith("ies") and len(tok) > 4:
        return tok[:-3] + "y"
    if tok.endswith("ing") and len(tok) > 5:
        return tok[:-3]
    if tok.endswith("ed") and len(tok) > 4:
        return tok[:-2]
    if tok.endswith(("sses", "xes", "zes", "ches", "shes")):
        return tok[:-2]
    if tok.endswith("s") and not tok.endswith(("ss", "us", "is")):
        return tok[:-1]
    return tok


_CANON: dict[str, str] = {}
for _canon, _variants in _SYNONYMS.items():
    for _v in _variants + [_canon]:
        _CANON[_v] = _canon
        _CANON[_stem(_v)] = _canon

# Tag concepts map to themselves (e.g. "preexisting", "selfinjury" survive the stemmer).
for _tags_of in CLAUSE_TAGS.values():
    for _t in _tags_of:
        _c = _t.split(":", 1)[1]
        _CANON.setdefault(_c, _c)
        _CANON.setdefault(_stem(_c), _c)

_TOKEN_RE = re.compile(r"[a-z0-9\u0900-\u097F\u0C80-\u0CFF]+")


def tokenize(text: str) -> list[str]:
    """Lowercase → phrase rewrites → split → drop stopwords → map synonyms → stem."""
    t = (text or "").lower().replace("’", "'")
    for pat, rep in _PHRASES:
        t = re.sub(pat, f" {rep} ", t)
    out: list[str] = []
    for raw in _TOKEN_RE.findall(t):
        if raw in _STOP or raw.isdigit():
            continue
        canon = _CANON.get(raw) or _CANON.get(_stem(raw))
        out.append(canon or _stem(raw))
    return out


# ======================================================================== BM25
K1, B = 1.5, 0.75


class _Index:
    def __init__(self, product: InsuranceProduct) -> None:
        self.clauses = product.clauses
        self.docs: list[Counter] = []
        for c in product.clauses:
            toks = tokenize(f"{c.title}. {c.title}. {c.text}")  # title counted twice: it is the clause's topic
            toks += [t.split(":", 1)[1] for t in CLAUSE_TAGS.get(c.id, []) if ":" in t]
            self.docs.append(Counter(toks))
        self.lens = [sum(d.values()) for d in self.docs]
        self.avgdl = sum(self.lens) / max(1, len(self.lens))
        n = len(self.docs)
        df: Counter = Counter()
        for d in self.docs:
            df.update(d.keys())
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def score(self, q_tokens: list[str]) -> list[tuple[float, Clause]]:
        terms = set(q_tokens)
        scored = []
        for doc, dl, clause in zip(self.docs, self.lens, self.clauses):
            s = 0.0
            for t in terms:
                f = doc.get(t, 0)
                if f:
                    s += self.idf[t] * f * (K1 + 1) / (f + K1 * (1 - B + B * dl / self.avgdl))
            scored.append((s, clause))
        scored.sort(key=lambda x: -x[0])
        return scored


@lru_cache(maxsize=None)
def _index(product_id: str) -> _Index:
    return _Index(_PRODUCT_BY_ID[product_id])


def get_product(product_id: str) -> InsuranceProduct:
    """Raises KeyError for an unknown id."""
    return _PRODUCT_BY_ID[product_id]


def retrieve(product_id: str, question: str, k: int = 2) -> list[tuple[float, Clause]]:
    get_product(product_id)
    return [(s, c) for s, c in _index(product_id).score(tokenize(question)) if s > 0][:k]


# ======================================================================== verdict + answer
_GENERIC = {"shop", "day", "claim"}  # too broad to decide coverage on their own


def _split_sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]


def _quote(clause: Clause, q_tokens: set[str]) -> str:
    sents = _split_sentences(clause.text)
    best, best_score = sents[0] if sents else clause.text, -1
    for s in sents:
        sc = len(q_tokens & set(tokenize(s)))
        if sc > best_score:
            best, best_score = s, sc
    return best if len(best) <= 240 else best[:239].rstrip() + "…"


def _tags(clause_id: str, prefix: str) -> list[str]:
    return [t.split(":", 1)[1] for t in CLAUSE_TAGS.get(clause_id, []) if t.startswith(prefix + ":")]


def _verdict(top: list[Clause], concepts: set[str]) -> tuple[str, Optional[Clause], Optional[str], list[str]]:
    """Return (covered, deciding clause, concept, notes) from tags of the retrieved clauses."""
    specific = concepts - _GENERIC
    if not top:
        return "unclear", None, None, []
    best = top[0]
    hit = [x for x in _tags(best.id, "excludes") if x in specific]
    if hit:
        return "no", best, hit[0], []
    cov = [x for x in _tags(best.id, "covers") if x in concepts]
    if cov and (set(cov) & specific or not specific):
        concept = next((x for x in cov if x in specific), cov[0])
        notes = [_TAG_NOTES[t] for t in CLAUSE_TAGS.get(best.id, [])
                 if t.split(":", 1)[0] in {"limit", "waiting", "condition"} and t in _TAG_NOTES]
        related_excl = any(x in specific for c in top[1:] for x in _tags(c.id, "excludes"))
        if notes or related_excl:
            return "partly", best, concept, notes
        return "yes", best, concept, []
    # best clause did not decide: a lower-ranked clause that explicitly excludes the asked thing does.
    for c in top[1:]:
        hit = [x for x in _tags(c.id, "excludes") if x in specific]
        if hit:
            return "no", c, hit[0], []
    return "unclear", None, None, []


def _english(product: InsuranceProduct, covered: str, clause: Optional[Clause], concept: Optional[str],
             notes: list[str], top: list[Clause], quotes: dict[str, str]) -> str:
    tail = f" ({product.name} is an illustrative policy — always check the insurer's actual wording.)"
    if covered == "unclear" or clause is None:
        if top:
            c = top[0]
            if _tags(c.id, "process"):
                return (f"Here is what the policy says (clause {c.id}, {c.title}): “{quotes[c.id]}” "
                        f"For anything not written there, ask the insurer." + tail)
            return (f"This isn't something the policy clearly says yes or no to. The closest clause is "
                    f"{c.id} ({c.title}): “{quotes[c.id]}” Please read the full policy or ask the insurer "
                    f"before relying on it." + tail)
        return ("I couldn't find a clause in this policy that answers that. Please read the full policy "
                "wording or ask the insurer directly." + tail)
    label = _LABELS.get(concept or "", concept or "this")
    ref = f"clause {clause.id}, {clause.title}"
    if covered == "yes":
        body = (f"Yes — {label} is covered ({ref}). Total cover is {inr(product.cover)} a year; "
                f"the clause says: “{quotes.get(clause.id, '')}”")
    elif covered == "no":
        body = f"No — {label} is not covered ({ref}). The clause says: “{quotes.get(clause.id, '')}”"
    else:
        cond = "; ".join(notes) if notes else "some exclusions in the policy also apply"
        body = (f"Partly — {label} is covered ({ref}), but with conditions: {cond}. "
                f"Total cover is {inr(product.cover)} a year.")
    return body + tail


_DISPLAY = {
    "hi": {
        "yes": "हाँ, यह कवर है (क्लॉज़ {cid})।",
        "partly": "आंशिक रूप से कवर है — कुछ शर्तें लागू हैं (क्लॉज़ {cid})।",
        "no": "नहीं, यह कवर नहीं है (क्लॉज़ {cid})।",
        "unclear": "पॉलिसी में इसका साफ़ जवाब नहीं मिला। पूरी पॉलिसी पढ़ें या बीमा कंपनी से पूछें।",
        "tail": "यह एक उदाहरण पॉलिसी है — असली शर्तें बीमा कंपनी के दस्तावेज़ में ज़रूर देखें।",
    },
    "kn": {
        "yes": "ಹೌದು, ಇದು ಕವರ್ ಆಗುತ್ತದೆ (ಕ್ಲಾಸ್ {cid}).",
        "partly": "ಭಾಗಶಃ ಕವರ್ ಆಗುತ್ತದೆ — ಕೆಲವು ಷರತ್ತುಗಳು ಅನ್ವಯಿಸುತ್ತವೆ (ಕ್ಲಾಸ್ {cid}).",
        "no": "ಇಲ್ಲ, ಇದು ಕವರ್ ಆಗುವುದಿಲ್ಲ (ಕ್ಲಾಸ್ {cid}).",
        "unclear": "ಪಾಲಿಸಿಯಲ್ಲಿ ಇದಕ್ಕೆ ಸ್ಪಷ್ಟ ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ಪೂರ್ಣ ಪಾಲಿಸಿ ಓದಿ ಅಥವಾ ವಿಮಾ ಕಂಪನಿಯನ್ನು ಕೇಳಿ.",
        "tail": "ಇದು ಉದಾಹರಣೆ ಪಾಲಿಸಿ — ನಿಜವಾದ ಷರತ್ತುಗಳನ್ನು ವಿಮಾ ಕಂಪನಿಯ ದಾಖಲೆಯಲ್ಲಿ ನೋಡಿ.",
    },
}


def _detect_lang(text: str) -> str:
    if re.search(r"[\u0C80-\u0CFF]", text):
        return "kn"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    return "en"


def ask(product_id: str, question: str, lang: str | None = None, use_llm: bool = True) -> PolicyAnswer:
    """Answer a coverage question with clause citations. Raises KeyError for an unknown product."""
    product = get_product(product_id)
    lang = lang if lang in ("en", "hi", "kn") else _detect_lang(question or "")
    q_tokens = tokenize(question)
    q_set = set(q_tokens)
    hits = [(s, c) for s, c in _index(product_id).score(q_tokens) if s > 0][:2]
    top = [c for _, c in hits]
    quotes = {c.id: _quote(c, q_set) for c in top}
    covered, clause, concept, notes = _verdict(top, q_set)
    # Cite the deciding clause first so the UI's first citation is the one the verdict rests on.
    if clause is not None and top and top[0].id != clause.id:
        top = [clause] + [c for c in top if c.id != clause.id]
    citations = [Citation(clause_id=c.id, title=c.title, quote=quotes[c.id]) for c in top]

    answer = _english(product, covered, clause, concept, notes, top, quotes)
    ai_used = False
    if use_llm:
        try:
            from ..ai.llm import get_llm

            system = (f"You are {APP_NAME}'s policy explainer. Reword the given answer about an insurance "
                      f"policy into one or two short, friendly, plain-English sentences for a small shopkeeper. "
                      f"Keep the verdict ({covered}), the clause id and every amount exactly; add nothing new.")
            user = f"Question: {question}\nAnswer: {answer}\nClause text: " + " ".join(quotes.values())
            out = get_llm().sentence(system, user, max_words=60)
            if out and (clause is None or clause.id in out):
                answer, ai_used = out, True
        except Exception:  # the rewrite is cosmetic; never fail the answer because of it
            pass

    if lang in _DISPLAY:
        d = _DISPLAY[lang]
        display = d[covered].format(cid=clause.id if clause else "") + " " + d["tail"]
    else:
        display = answer
    return PolicyAnswer(product_id=product_id, question=question, answer=answer, covered=covered,
                        citations=citations, ai_used=ai_used, display=display, lang=lang)
