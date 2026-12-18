"""EMI Safety Check: standard reducing-balance EMI, stress-tested on her leanest month.

WHY the lean month: a lender looks at average income; a woman with irregular income defaults in
the bad month, not the average one. We test the EMI against P10 of her rolling 30-day net
income (lean) and P50 (typical).

    EMI = P · r · (1+r)^n / ((1+r)^n − 1),   r = APR / 12 / 100
    verdict: EMI ≤ 20% of lean → comfortable; ≤ 35% → stretch; else risky
    max_safe_emi = 20% of lean; suggested_amount = the principal whose EMI equals max_safe_emi

This is illustrative and NOT an eligibility decision. A regulated lender must show a Key Fact
Statement with the all-in APR before disbursal (RBI (Digital Lending) Directions, 2025).
"""
from __future__ import annotations

import math

from ..schemas import CreditCheck, CreditOffer, ScheduleRow
from ..util import inr, r2, receipt

COMFORT = 0.20
STRETCH = 0.35

DISCLOSURE = ("Illustrative only — not a loan offer or an eligibility decision. A real lender must give you a "
              "Key Fact Statement (KFS) showing the all-in APR and every fee before you sign (RBI Digital "
              "Lending Directions). Never pay anyone an upfront fee to 'unlock' a loan.")

OFFERS: list[CreditOffer] = [
    CreditOffer(id="cr_nbfc_a", lender="Partner NBFC A", product="Working capital loan", apr_pct=24.0,
                processing_fee_pct=2.0, min_amount=10000, max_amount=100000, tenures=[6, 9, 12, 18],
                disclosure=DISCLOSURE),
    CreditOffer(id="cr_bank_b", lender="Partner Bank B", product="Small business term loan", apr_pct=18.0,
                processing_fee_pct=1.0, min_amount=25000, max_amount=200000, tenures=[12, 18, 24, 36],
                disclosure=DISCLOSURE),
    CreditOffer(id="cr_sfb_c", lender="Partner SFB C", product="Daily-repay merchant loan", apr_pct=30.0,
                processing_fee_pct=2.5, min_amount=5000, max_amount=50000, tenures=[3, 6, 9, 12],
                disclosure=DISCLOSURE),
]
OFFERS_BY_ID = {o.id: o for o in OFFERS}


def emi(principal: float, apr_pct: float, months: int) -> float:
    r = apr_pct / 12 / 100
    if r == 0:
        return principal / months
    f = (1 + r) ** months
    return principal * r * f / (f - 1)


def principal_for_emi(target_emi: float, apr_pct: float, months: int) -> float:
    r = apr_pct / 12 / 100
    if r == 0:
        return target_emi * months
    f = (1 + r) ** months
    return target_emi * (f - 1) / (r * f)


def schedule(principal: float, apr_pct: float, months: int) -> list[ScheduleRow]:
    r = apr_pct / 12 / 100
    e = emi(principal, apr_pct, months)
    bal = principal
    rows = []
    for m in range(1, months + 1):
        interest = bal * r
        princ = e - interest
        if m == months:  # absorb rounding so the loan closes at exactly zero
            princ = bal
        bal = max(0.0, bal - princ)
        rows.append(ScheduleRow(month=m, emi=r2(princ + interest), principal=r2(princ), interest=r2(interest),
                                balance=r2(bal)))
    return rows


def pick_offer(amount: float, tenure: int) -> CreditOffer:
    """The cheapest offer whose limits fit; else the first that fits the amount; else the first."""
    fits = [o for o in OFFERS if o.min_amount <= amount <= o.max_amount and tenure in o.tenures]
    if fits:
        return min(fits, key=lambda o: o.apr_pct)
    fits = [o for o in OFFERS if o.min_amount <= amount <= o.max_amount]
    return min(fits, key=lambda o: o.apr_pct) if fits else OFFERS[0]


def check(offer: CreditOffer, amount: float, tenure: int, lean_month: float, typical_month: float) -> CreditCheck:
    e = emi(amount, offer.apr_pct, tenure)
    sched = schedule(amount, offer.apr_pct, tenure)
    total_interest = r2(sum(r.interest for r in sched))
    fee = r2(amount * offer.processing_fee_pct / 100)
    lean = max(1.0, lean_month)
    typical = max(1.0, typical_month)
    ratio_lean = round(e / lean, 4)
    ratio_typ = round(e / typical, 4)
    verdict = "comfortable" if ratio_lean <= COMFORT else "stretch" if ratio_lean <= STRETCH else "risky"
    max_safe = r2(COMFORT * max(0.0, lean_month))
    suggested = None
    if verdict != "comfortable":
        p = principal_for_emi(max_safe, offer.apr_pct, tenure)
        suggested = float(math.floor(p / 500) * 500) if p >= 500 else 0.0

    rec = {
        "comfortable": f"The EMI of {inr(round(e))} is comfortable even in a slow month.",
        "stretch": f"The EMI of {inr(round(e))} is a stretch in a slow month. Consider {inr(suggested or 0)} instead.",
        "risky": f"The EMI of {inr(round(e))} is risky: it takes {ratio_lean:.0%} of a slow month. "
                 f"A safer loan is about {inr(suggested or 0)}.",
    }[verdict]
    rc = receipt(
        title=f"EMI Safety Check · {inr(amount)} for {tenure} months",
        observed=[f"Slow month net income (10th percentile): {inr(lean_month)}",
                  f"Typical month net income (median): {inr(typical_month)}",
                  f"{offer.lender}, {offer.apr_pct:g}% APR, fee {offer.processing_fee_pct:g}%"],
        recommendation=rec,
        why=[f"EMI is {ratio_lean:.0%} of a slow month and {ratio_typ:.0%} of a typical month.",
             "Up to 20% of a slow month is comfortable; above 35% is risky.",
             "We test on the slow month because that is when repayments get missed."],
        risks=["Missing EMIs adds penalties and hurts your credit score.",
               "Your income may be lower than in the past months."],
        next_steps=["Compare the Key Fact Statement from any lender before you sign.",
                    "Ask for the total cost including all fees.",
                    *([f"Consider borrowing {inr(suggested)} instead."] if suggested else [])],
        verified=["Your past income from your account records", "The EMI maths (reducing balance)"],
        not_verified=["Your actual eligibility or credit score", "The lender's final rate and fees"],
        sources=[("RBI Digital Lending Directions – Key Fact Statement", "https://www.rbi.org.in/"),
                 ("Reducing-balance EMI formula", "EMI = P·r·(1+r)^n / ((1+r)^n − 1)")],
    )
    return CreditCheck(
        offer_id=offer.id, amount=r2(amount), tenure_months=tenure, emi=r2(e), total_interest=total_interest,
        processing_fee=fee, total_payable=r2(amount + total_interest + fee), apr_pct=offer.apr_pct,
        emi_to_income_lean=ratio_lean, emi_to_income_typical=ratio_typ, verdict=verdict, max_safe_emi=max_safe,
        suggested_amount=suggested, schedule=sched, receipt=rc,
    )
