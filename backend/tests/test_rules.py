"""Pure rule engines: TAT, EMI, savings Monte Carlo, golden-hour extraction, number parsing."""
from __future__ import annotations

from datetime import datetime, timedelta

import pytest

from app.config import IST
from app.rules import credit, golden_hour, savings, tat
from app.textnum import parse_amount, parse_tenure_months


def dt(*a):
    return datetime(*a, tzinfo=IST)


# ---------------------------------------------------------------- TAT
def test_tat_deadline_is_end_of_day_t_plus_1():
    rc = tat.compute(tat.B1, txn_at=dt(2026, 12, 17, 10, 12), now=dt(2026, 12, 18, 9, 0))
    assert rc.deadline_at == "2026-12-18T23:59:59+05:30"
    assert rc.state == "within_tat" and rc.compensation_accrued == 0 and rc.hours_left > 0


def test_tat_late_night_txn_still_gets_full_next_day():
    rc = tat.compute(tat.B1, txn_at=dt(2026, 12, 17, 23, 58), now=dt(2026, 12, 18, 23, 59))
    assert rc.state == "within_tat"


def test_tat_breach_accrues_100_per_started_day():
    t = dt(2026, 12, 17, 10, 12)
    assert tat.compute(tat.B1, txn_at=t, now=dt(2026, 12, 19, 0, 1)).compensation_accrued == 100
    assert tat.compute(tat.B1, txn_at=t, now=dt(2026, 12, 20, 0, 1)).compensation_accrued == 200
    rc = tat.compute(tat.B1, txn_at=t, now=dt(2026, 12, 19, 12, 0))
    assert rc.state == "breached" and rc.hours_left < 0 and rc.days_beyond == 1


def test_tat_resolved_freezes_compensation():
    t = dt(2026, 12, 1, 10, 0)
    rc = tat.compute(tat.B1, txn_at=t, now=dt(2026, 12, 19), resolved_at=dt(2026, 12, 3, 11, 0))
    assert rc.state == "resolved" and rc.compensation_accrued == 100


def test_tat_merchant_rule_is_t_plus_5_and_rule_selection():
    rc = tat.compute(tat.B2, txn_at=dt(2026, 12, 10, 9, 0), now=dt(2026, 12, 15, 22, 0))
    assert rc.tat_days == 5 and rc.state == "within_tat"
    assert tat.select_rule(direction="out", status="failed", debited=True, rail="UPI") is tat.B1
    assert tat.select_rule(direction="out", status="failed", debited=True, rail="UPI-QR") is tat.B2
    assert tat.select_rule(direction="out", status="failed", debited=False, rail="UPI") is None
    assert tat.select_rule(direction="in", status="pending", debited=False, rail="UPI-Collect") is None
    incoming = tat.select_rule(direction="in", status="pending", debited=False, rail="UPI")
    assert incoming.informational
    assert tat.compute(incoming, txn_at=dt(2026, 12, 1), now=dt(2026, 12, 19)).compensation_accrued == 0


def test_ombudsman_and_escalation_windows():
    created = dt(2026, 11, 1, 10, 0)
    assert not tat.ombudsman_status(case_created_at=created, case_status="in_review", now=dt(2026, 11, 20)).eligible
    assert tat.ombudsman_status(case_created_at=created, case_status="in_review", now=dt(2026, 12, 2)).eligible
    assert tat.ombudsman_status(case_created_at=created, case_status="rejected", now=dt(2026, 11, 2)).eligible
    assert tat.escalation_eligibility(case_status="rejected", case_created_at=created, now=dt(2026, 11, 2))[0]
    assert not tat.escalation_eligibility(case_status="resolved", case_created_at=created, now=dt(2027, 1, 1))[0]


# ---------------------------------------------------------------- EMI
def test_emi_known_value():
    assert credit.emi(50000, 24, 12) == pytest.approx(4727.98, abs=0.01)


def test_schedule_closes_to_zero_and_sums_principal():
    rows = credit.schedule(50000, 24, 12)
    assert rows[-1].balance == 0
    assert sum(r.principal for r in rows) == pytest.approx(50000, abs=0.05)


def test_credit_verdicts_and_suggestion():
    offer = credit.OFFERS_BY_ID["cr_nbfc_a"]
    ok = credit.check(offer, 50000, 12, lean_month=40000, typical_month=50000)
    assert ok.verdict == "comfortable" and ok.suggested_amount is None and ok.max_safe_emi == 8000
    risky = credit.check(offer, 100000, 6, lean_month=20000, typical_month=30000)
    assert risky.verdict == "risky"
    assert credit.emi(risky.suggested_amount, offer.apr_pct, 6) <= risky.max_safe_emi + 1
    assert any("Key Fact" in s.label for s in risky.receipt.sources)


# ---------------------------------------------------------------- savings
HIST = [(25000 + 1500 * (i % 5) - 4000 * (i == 3), 9000 + 800 * (i % 4)) for i in range(12)]


def test_savings_percentiles_ordered_and_deterministic():
    now = dt(2026, 12, 19)
    a = savings.simulate(history=HIST, target=12000, saved=3400, mode="percent", value=5, now=now)
    b = savings.simulate(history=HIST, target=12000, saved=3400, mode="percent", value=5, now=now)
    assert a.weeks_p10 <= a.weeks_p50 <= a.weeks_p90
    assert a == b or a.model_dump(exclude={"eta_p50"}) == b.model_dump(exclude={"eta_p50"})
    assert len(a.fan) == 52
    assert all(p.p10 <= p.p50 <= p.p90 for p in a.fan)
    assert all(a.fan[i].p50 <= a.fan[i + 1].p50 for i in range(51))


def test_savings_monotonic_in_rate():
    now = dt(2026, 12, 19)
    weeks = [savings.simulate(history=HIST, target=20000, saved=0, mode="percent", value=v, now=now).weeks_p50
             for v in (2, 5, 10, 20)]
    assert weeks == sorted(weeks, reverse=True) and weeks[0] > weeks[-1]


def test_fixed_mode_skips_bad_weeks():
    now = dt(2026, 12, 19)
    hist = [(20000, 1000), (20000, 10000)]  # one week below 3 × 1000
    sim = savings.simulate(history=hist, target=5000, saved=0, mode="fixed", value=1000, now=now)
    assert "skips" in sim.note and "3 ×" in sim.note
    assert sim.lean_week_saving == 0
    assert sim.weeks_p50 > 5


# ---------------------------------------------------------------- number parsing + golden hour
@pytest.mark.parametrize("text,val", [
    ("my 2000 payment failed", 2000), ("two thousand rupees", 2000), ("2k", 2000), ("₹2,000 to Balaji", 2000),
    ("do hazaar kat gaye", 2000), ("eradu saavira hana", 2000), ("paanch sau rupaye", 500),
    ("two thousand five hundred", 2500), ("lost 15,000 at 3:30 pm", 15000), ("do you know", None),
])
def test_parse_amount(text, val):
    assert parse_amount(text) == val


def test_parse_tenure():
    assert parse_tenure_months("50000 for 18 months") == 18
    assert parse_tenure_months("loan for 2 years") == 24


def test_golden_hour_extraction():
    now = dt(2026, 12, 19, 12, 0)
    ex, ai = golden_hour.extract("A man called on WhatsApp saying KYC, I sent 5,000 rupees to helpdesk.kyc@ybl "
                                 "20 minutes ago, UTR 412345678901", now, use_llm=False)
    assert ex.amount == 5000 and ex.scammer_handle == "helpdesk.kyc@ybl" and ex.channel == "WhatsApp"
    assert ex.txn_id == "412345678901" and not ai
    assert datetime.fromisoformat(ex.when) == now - timedelta(minutes=20)
    ex2, _ = golden_hour.extract("do hazaar gaye abhi abhi, phone pe call aaya tha 9876543210", now, use_llm=False)
    assert ex2.amount == 2000 and ex2.scammer_handle == "9876543210"


def test_golden_hour_windows():
    assert golden_hour.window_for(30) == "golden"
    assert golden_hour.window_for(121) == "urgent"
    assert golden_hour.window_for(1441) == "late"
    assert "no guarantee" in golden_hour.recovery_hint("golden")
