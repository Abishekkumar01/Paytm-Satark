"""Deterministic money maths: balance, Safe-to-Spend, summary aggregates and the afford check.

WHY: a micro-merchant's income is irregular, so averages lie. We use conservative statistics
(P10/P25 instead of means), never count money that has not arrived, and explain each figure.

Definitions
-----------
* balance        = opening balance + successful credits − (successful debits + failed-but-debited)
                   (a reversal puts the money back, so a reversed debit has no effect)
* safe_to_spend  = balance − commitments due in the next 7 days − buffer. Pending incoming
                   money is listed as "excluded" and never added.
* weekly income volatility: coefficient of variation (stdev/mean) of completed weeks' earnings;
  < 0.15 steady, < 0.35 variable, else very variable. lean week = P10, good week = P90.
* lean month (for credit) = P10 of rolling 30-day net, see monthly_nets().
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Iterable, Optional, Sequence

from ..config import IST
from ..models import CommitmentRow, TxnRow, aware
from ..schemas import (AffordOption, AffordResult, BreakdownItem, CategorySpend, DailyPoint, FinanceSummary,
                       MonthStats, NavigateOp, OpenSheetOp, TodayStats, TopCustomer, Upcoming, Volatility,
                       WeeklyPoint, WeekStats)
from ..util import inr, iso, percentile, r2, receipt

SAFE_WINDOW_DAYS = 7
NON_CONSUMPTION = {"Transfer", "Savings"}  # moving her own money, not spending it


def effect(t: TxnRow) -> float:
    """Signed effect of a transaction on the account balance."""
    if t.direction == "in":
        return t.amount if t.status == "success" else 0.0
    if t.status == "success" or (t.status in {"failed", "pending"} and t.debited):
        return -t.amount
    return 0.0


def is_earning(t: TxnRow) -> bool:
    return t.direction == "in" and t.status == "success" and t.category == "Sales"


def is_spend(t: TxnRow) -> bool:
    return t.direction == "out" and effect(t) < 0


def balance(opening: float, txns: Iterable[TxnRow]) -> float:
    return r2(opening + sum(effect(t) for t in txns))


@dataclass
class DayAgg:
    earned: float = 0.0
    spent: float = 0.0          # all money out
    biz_spent: float = 0.0      # spending excluding transfers to self / savings
    count: int = 0


def daily_aggs(txns: Sequence[TxnRow]) -> dict[date, DayAgg]:
    days: dict[date, DayAgg] = defaultdict(DayAgg)
    for t in txns:
        d = aware(t.created_at).date()
        agg = days[d]
        if is_earning(t):
            agg.earned += t.amount
            agg.count += 1
        elif is_spend(t):
            agg.spent += t.amount
            if t.category not in NON_CONSUMPTION:
                agg.biz_spent += t.amount
            agg.count += 1
    return days


def _date_range(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


def history_span(txns: Sequence[TxnRow], now: datetime) -> tuple[date, date]:
    first = min((aware(t.created_at).date() for t in txns), default=now.date())
    return first, now.astimezone(IST).date()


def weekly_series(days: dict[date, DayAgg], first: date, today: date) -> list[tuple[date, float, float, float]]:
    """(monday, earned, spent, biz_net) for every COMPLETE Monday-start week in the history."""
    monday = first + timedelta(days=(7 - first.weekday()) % 7)
    out = []
    while monday + timedelta(days=6) < today:
        ds = [monday + timedelta(days=i) for i in range(7)]
        e = sum(days[d].earned for d in ds if d in days)
        s = sum(days[d].spent for d in ds if d in days)
        b = sum(days[d].biz_spent for d in ds if d in days)
        out.append((monday, e, s, e - b))
        monday += timedelta(days=7)
    return out


def monthly_nets(days: dict[date, DayAgg], first: date, today: date) -> list[float]:
    """Rolling 30-day net (earned − business spend) over the history, completed days only."""
    span = _date_range(first, today - timedelta(days=1))
    nets = [days[d].earned - days[d].biz_spent if d in days else 0.0 for d in span]
    if len(nets) < 30:
        return [sum(nets) * 30 / max(1, len(nets))]
    window = sum(nets[:30])
    out = [window]
    for i in range(30, len(nets)):
        window += nets[i] - nets[i - 30]
        out.append(window)
    return out


def lean_and_typical_month(txns: Sequence[TxnRow], now: datetime) -> tuple[float, float]:
    days = daily_aggs(txns)
    first, today = history_span(txns, now)
    nets = monthly_nets(days, first, today)
    return r2(percentile(nets, 10)), r2(percentile(nets, 50))


def weekly_sales_and_net(txns: Sequence[TxnRow], now: datetime) -> list[tuple[float, float]]:
    days = daily_aggs(txns)
    first, today = history_span(txns, now)
    return [(e, n) for _, e, _, n in weekly_series(days, first, today)]


# ------------------------------------------------------------------ safe to spend
def safe_to_spend(*, bal: float, buffer: float, commitments: Sequence[CommitmentRow], pending_in: Sequence[TxnRow],
                  now: datetime) -> tuple[float, list[BreakdownItem]]:
    horizon = now + timedelta(days=SAFE_WINDOW_DAYS)
    items = [BreakdownItem(label="Balance in your account", amount=r2(bal), kind="balance")]
    total = bal
    for c in sorted(commitments, key=lambda c: aware(c.due_at)):
        due = aware(c.due_at)
        if now <= due <= horizon:
            items.append(BreakdownItem(label=f"{c.title} (due {due:%d %b})", amount=-r2(c.amount), kind="commitment"))
            total -= c.amount
    if buffer > 0:
        items.append(BreakdownItem(label="Safety buffer you chose", amount=-r2(buffer), kind="buffer"))
        total -= buffer
    for t in pending_in:
        items.append(BreakdownItem(label=f"Pending from {t.counterparty} — not counted until it arrives",
                                   amount=r2(t.amount), kind="excluded"))
    return r2(max(0.0, total)), items


def pending_incoming(txns: Sequence[TxnRow]) -> list[TxnRow]:
    return [t for t in txns if t.direction == "in" and t.status == "pending" and t.rail != "UPI-Collect"]


# ------------------------------------------------------------------ summary
def summary(*, txns: Sequence[TxnRow], opening: float, buffer: float, commitments: Sequence[CommitmentRow],
            now: datetime) -> FinanceSummary:
    now = now.astimezone(IST)
    today = now.date()
    bal = balance(opening, txns)
    pend = pending_incoming(txns)
    sts, breakdown = safe_to_spend(bal=bal, buffer=buffer, commitments=commitments, pending_in=pend, now=now)
    days = daily_aggs(txns)
    first, _ = history_span(txns, now)

    # today vs the average of previous days *up to the same time of day* (fair comparison mid-day)
    cutoff = now.time()
    td = days.get(today, DayAgg())
    prev_same_time: dict[date, float] = defaultdict(float)
    hm_sum = [[0.0] * 24 for _ in range(7)]
    for t in txns:
        if not is_earning(t):
            continue
        ca = aware(t.created_at)
        d = ca.date()
        if d < today:
            hm_sum[ca.weekday()][ca.hour] += t.amount
            if ca.time() <= cutoff and d >= today - timedelta(days=28):
                prev_same_time[d] += t.amount
    prev_days = [today - timedelta(days=i) for i in range(1, 29) if today - timedelta(days=i) >= first]
    avg_same = statistics.fmean([prev_same_time.get(d, 0.0) for d in prev_days]) if prev_days else 0.0
    vs_avg = round((td.earned - avg_same) / avg_same * 100, 1) if avg_same > 0 else 0.0

    weekday_counts = [0] * 7
    for d in _date_range(first, today - timedelta(days=1)):
        weekday_counts[d.weekday()] += 1
    heatmap = [[round(hm_sum[w][h] / weekday_counts[w], 1) if weekday_counts[w] else 0.0 for h in range(24)]
               for w in range(7)]

    week_start = today - timedelta(days=today.weekday())
    week_days = _date_range(week_start, today)
    month_days = _date_range(today.replace(day=1), today)

    def tot(ds, attr):
        return r2(sum(getattr(days[d], attr) for d in ds if d in days))

    daily = [DailyPoint(date=d.isoformat(), earned=tot([d], "earned"), spent=tot([d], "spent"))
             for d in _date_range(today - timedelta(days=29), today)]
    weekly = []
    for i in range(11, -1, -1):
        ws = week_start - timedelta(days=7 * i)
        ds = [x for x in _date_range(ws, ws + timedelta(days=6)) if x <= today]
        weekly.append(WeeklyPoint(week=ws.isoformat(), earned=tot(ds, "earned"), spent=tot(ds, "spent")))

    complete = weekly_series(days, first, today)
    earn_w = [e for _, e, _, _ in complete] or [td.earned]
    mean = statistics.fmean(earn_w)
    cv = round(statistics.pstdev(earn_w) / mean, 3) if mean > 0 and len(earn_w) > 1 else 0.0
    label = "steady" if cv < 0.15 else "variable" if cv < 0.35 else "very variable"

    since = now - timedelta(days=30)
    cust: dict[str, list[float]] = defaultdict(list)
    cats: dict[str, float] = defaultdict(float)
    for t in txns:
        ca = aware(t.created_at)
        if ca < since:
            continue
        if is_earning(t) and not t.counterparty.startswith("Walk-in"):
            cust[t.counterparty].append(t.amount)
        elif is_spend(t):
            cats[t.category] += t.amount
    top = sorted(((n, sum(v), len(v)) for n, v in cust.items()), key=lambda x: -x[1])[:5]
    upcoming = [Upcoming(title=c.title, amount=r2(c.amount), due_at=iso(aware(c.due_at)), kind=c.kind)
                for c in sorted(commitments, key=lambda c: aware(c.due_at))
                if now <= aware(c.due_at) <= now + timedelta(days=31)]

    m_e, m_s = tot(month_days, "earned"), tot(month_days, "spent")
    return FinanceSummary(
        balance=bal, safe_to_spend=sts, safe_to_spend_breakdown=breakdown,
        pending_in=r2(sum(t.amount for t in pend)), pending_in_count=len(pend),
        today=TodayStats(earned=r2(td.earned), spent=r2(td.spent), txn_count=td.count, vs_avg_pct=vs_avg),
        week=WeekStats(earned=tot(week_days, "earned"), spent=tot(week_days, "spent")),
        month=MonthStats(earned=m_e, spent=m_s, net=r2(m_e - m_s)),
        daily=daily, weekly=weekly, hour_heatmap=heatmap,
        volatility=Volatility(cv=cv, label=label, lean_week=r2(percentile(earn_w, 10)),
                              good_week=r2(percentile(earn_w, 90))),
        top_customers=[TopCustomer(name=n, amount=r2(a), count=c) for n, a, c in top],
        category_spend=[CategorySpend(category=k, amount=r2(v)) for k, v in sorted(cats.items(), key=lambda x: -x[1])],
        upcoming=upcoming,
    )


# ------------------------------------------------------------------ afford check
def conservative_daily_net(txns: Sequence[TxnRow], now: datetime, lookback_days: int = 60) -> float:
    """P25 of historical daily net (earned − business spend) over completed days."""
    days = daily_aggs(txns)
    today = now.astimezone(IST).date()
    first, _ = history_span(txns, now)
    span = [d for d in _date_range(max(first, today - timedelta(days=lookback_days)), today - timedelta(days=1))]
    nets = [(days[d].earned - days[d].biz_spent) if d in days else 0.0 for d in span]
    return percentile(nets, 25) if nets else 0.0


CUSHION = 500.0  # below this much left over, a "yes" becomes "tight"


def afford(*, amount: float, purpose: Optional[str], by_date: Optional[datetime], fin: FinanceSummary,
           txns: Sequence[TxnRow], pending: Sequence[TxnRow], now: datetime) -> AffordResult:
    now = now.astimezone(IST)
    by = (by_date or now + timedelta(days=7)).astimezone(IST)
    if by < now:
        by = now
    days_until = max(0, (by.date() - now.date()).days)
    daily_p25 = conservative_daily_net(txns, now)
    expected = r2(max(0.0, daily_p25) * days_until)
    sts = fin.safe_to_spend
    purpose = (purpose or "this purchase").strip()[:80] or "this purchase"

    if amount <= sts - CUSHION:
        verdict = "yes"
    elif amount <= sts + expected:
        verdict = "tight"
    else:
        verdict = "short"
    shortfall = r2(max(0.0, amount - (sts + expected)))

    options: list[AffordOption] = []
    if pending:
        p = max(pending, key=lambda t: t.amount)
        options.append(AffordOption(
            id="follow_up_pending", title=f"Follow up the pending {inr(p.amount)} from {p.counterparty}",
            detail="It is not counted until it arrives. If it lands, you have that much more.",
            action=NavigateOp(route=f"/app/payments/{p.id}")))
    if verdict != "yes":
        smaller = r2(max(0.0, sts - CUSHION))
        options.append(AffordOption(
            id="smaller_purchase", title=f"Buy a smaller amount now ({inr(smaller)})",
            detail="This keeps your upcoming bills and a small cushion covered.",
            action=OpenSheetOp(sheet="afford", params={"amount": smaller, "purpose": purpose})))
    if verdict == "short" or (verdict == "tight" and amount > sts):
        options.append(AffordOption(
            id="explore_credit", title="See what a small loan would cost",
            detail="We stress-test the EMI on your leanest month before you decide.",
            action=OpenSheetOp(sheet="credit", params={"amount": max(shortfall, r2(amount - sts)) or amount})))
    if verdict == "yes":
        options.append(AffordOption(id="go_ahead", title="Go ahead",
                                    detail=f"You will still have {inr(sts - amount)} safe to spend."))

    commitments = [b for b in fin.safe_to_spend_breakdown if b.kind == "commitment"]
    rec = {
        "yes": f"Yes, you can spend {inr(amount)} on {purpose} now.",
        "tight": f"It is tight. {inr(amount)} on {purpose} is possible by {by:%d %b} only if sales stay normal.",
        "short": f"Not yet. You are about {inr(shortfall)} short for {purpose} by {by:%d %b}.",
    }[verdict]
    rc = receipt(
        title=f"Can I afford {inr(amount)}?",
        observed=[f"Balance {inr(fin.balance)}", *[f"{c.label}: {inr(-c.amount)}" for c in commitments],
                  f"Safe to spend now {inr(sts)}",
                  f"Pending incoming {inr(fin.pending_in)} (not counted)"],
        recommendation=rec,
        why=[f"Bills due in the next {SAFE_WINDOW_DAYS} days are kept aside first.",
             f"For the {days_until} day(s) until {by:%d %b} we assume a slow day each day "
             f"(25th percentile of your last 60 days: {inr(max(0, daily_p25))}/day).",
             "Money that is still pending is never counted."],
        risks=["A very slow week or an unexpected bill can make this tighter.",
               "Forecasts are based on your past sales, not a guarantee."],
        next_steps=[o.title for o in options],
        verified=["Your balance and bills from your account records"],
        not_verified=["Future sales", "Whether pending payments will arrive"],
        sources=[("Your last 60 days of transactions", "transactions"),
                 ("Safe-to-Spend method", "balance − bills due in 7 days − buffer; pending excluded")],
    )
    return AffordResult(amount=r2(amount), purpose=purpose, by_date=iso(by), verdict=verdict, safe_to_spend=sts,
                        shortfall=shortfall, expected_in_by_date=expected, options=options, receipt=rc)
