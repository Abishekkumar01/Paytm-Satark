"""Deterministic seed data (random.Random(42)); "now" is the real current IST time so clocks are live.

Invariants guaranteed by construction (and asserted in tests/test_seed.py):
* Rekha's balance = ₹6,200; commitments in the next 7 days = gas ₹1,100 + savings sweep ₹900;
  buffer 0 → safe-to-spend = ₹4,200. The opening balance is solved for, so the history can be
  realistic and the headline numbers still exact.
* TXN-24081 OUT ₹2,000 to Sri Balaji Provisions failed+debited 2 days ago 10:12 → T+1 breached.
* TXN-24090 IN ₹1,500 Anand Caterers pending today 09:30 (excluded from safe-to-spend).
* TXN-24095 collect request ₹4,999 from PAYTM-KYC-HELPDESK, risk danger.
* TXN-24070 OUT ₹750 to Ramesh Kumar failed, NOT debited.
* Rent (5th) / EMI (10th) never fall inside the 7-day window: if the next due date would, the
  rent/EMI is recorded as paid early, so the numbers hold on any calendar day.
"""
from __future__ import annotations

import random
from datetime import date, datetime, time, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from .config import IST, SEED
from .models import (AuditRow, CaseEventRow, CaseRow, CommitmentRow, GoalRow, TxnRow, UserRow)
from .rules.finance import effect
from .util import make_id, mask_vpa, now_ist

TARGET_BALANCE = 6200.0

USERS = [
    dict(id="u_lakshmi", role="customer", name="Rekha Shetty", business="Rekha Tiffin Centre",
         city="Jayanagar, Bengaluru", lang="en", avatar_initials="RS",
         trusted_contact={"name": "Meena", "relation": "sister", "phone_masked": "98•••••4310"}),
    dict(id="u_farida", role="customer", name="Farida Begum", business="Farida Tailoring",
         city="Shivajinagar, Bengaluru", lang="en", avatar_initials="FB",
         trusted_contact={"name": "Salma", "relation": "daughter", "phone_masked": "97•••••2251"}),
    dict(id="a_priya", role="agent", name="Priya Nair", business="Grievance Redressal Officer", city="Bengaluru",
         lang="en", avatar_initials="PN"),
    dict(id="u_savitha", role="customer", name="Savitha R", business="Savitha Beauty Parlour", city="Mysuru",
         lang="kn", avatar_initials="SR"),
    dict(id="u_rukhsana", role="customer", name="Rukhsana Shaikh", business="Rukhsana Kirana", city="Pune",
         lang="hi", avatar_initials="RS"),
    dict(id="u_kavita", role="customer", name="Kavita Patil", business="Kavita Fruits", city="Nashik",
         lang="hi", avatar_initials="KP"),
    dict(id="u_anitha", role="customer", name="Anitha Joseph", business="Anitha Tailors", city="Kochi",
         lang="en", avatar_initials="AJ"),
    dict(id="u_pooja", role="customer", name="Pooja Yadav", business="Pooja Chaat Corner", city="Lucknow",
         lang="hi", avatar_initials="PY"),
    dict(id="u_meera", role="customer", name="Meera Bai", business="Meera Flowers", city="Jaipur",
         lang="hi", avatar_initials="MB"),
]

REGULARS = ["Kavya PG Hostel", "Suresh Auto Stand", "Jayanagar Clinic Staff", "Ravi K", "Priya S", "Mohan R",
            "Fatima B", "Gopal N", "Deepa M", "Arjun T", "Shwetha P", "Naveen G", "Asha V", "Imran K",
            "Bhavya L", "Kiran D", "Lata J", "Manjunath H", "Nisha C", "Omkar B"]
HANDLES = ["okaxis", "ybl", "oksbi", "paytm", "okhdfcbank", "ibl"]


class _Gen:
    def __init__(self, rng: random.Random, now: datetime):
        self.rng = rng
        self.now = now
        self.rows: list[TxnRow] = []

    def utr(self) -> str:
        return str(self.rng.randint(10 ** 11, 10 ** 12 - 1))

    def vpa(self, name: str) -> str:
        slug = "".join(ch for ch in name.lower() if ch.isalnum())[:12] or "user"
        return mask_vpa(f"{slug}@{self.rng.choice(HANDLES)}")

    def add(self, *, id: Optional[str] = None, user: str, direction: str, amount: float, cp: str, status="success",
            debited: Optional[bool] = None, rail="UPI", category: str, at: datetime, note: Optional[str] = None,
            vpa: Optional[str] = None, risk=None, resolved_at=None) -> Optional[TxnRow]:
        if at > self.now - timedelta(minutes=1):
            return None
        row = TxnRow(id=id or "", user_id=user, direction=direction, amount=round(float(amount), 2), counterparty=cp,
                     counterparty_vpa_masked=vpa or self.vpa(cp), status=status,
                     debited=(direction == "out" and status in {"success"}) if debited is None else debited,
                     rail=rail, category=category, created_at=at, utr=self.utr(), note=note, risk=risk,
                     resolved_at=resolved_at)
        self.rows.append(row)
        return row


def _at(d: date, h: int, m: int = 0) -> datetime:
    return datetime.combine(d, time(h, m), tzinfo=IST)


def _hour(rng: random.Random) -> tuple[int, int]:
    # peaks 8–10am (breakfast tiffin) and 12–2pm (lunch); quieter evenings
    weights = {7: 4, 8: 12, 9: 13, 10: 7, 11: 5, 12: 11, 13: 12, 14: 6, 15: 3, 16: 3, 17: 4, 18: 5, 19: 4, 20: 2}
    h = rng.choices(list(weights), weights=list(weights.values()))[0]
    return h, rng.randint(0, 59)


def _sale_amount(rng: random.Random, mult: float) -> float:
    r = rng.random()
    base = rng.randint(20, 80) if r < 0.6 else rng.randint(80, 200) if r < 0.9 else rng.randint(200, 400)
    return max(20, min(400, round(base * mult / 5) * 5))


def _next_dom(now: datetime, day: int, hour: int = 10) -> datetime:
    d = now.date()
    cand = date(d.year, d.month, day)
    if _at(cand, hour) <= now:
        y, m = (d.year + (d.month // 12), d.month % 12 + 1)
        cand = date(y, m, day)
    return _at(cand, hour)


def _month_after(dt: datetime) -> datetime:
    y, m = (dt.year + (dt.month // 12), dt.month % 12 + 1)
    return dt.replace(year=y, month=m)


def seed(db: Session, now: Optional[datetime] = None) -> None:
    now = (now or now_ist()).astimezone(IST)
    rng = random.Random(SEED)
    for u in USERS:
        db.add(UserRow(**u))
    from .roles import STAFF_USERS

    for u in STAFF_USERS:
        db.add(UserRow(**u))
    db.flush()

    g = _Gen(rng, now)
    today = now.date()
    start = today - timedelta(days=89)
    monsoon = {today - timedelta(days=k) for k in range(44, 51)}  # one slow week of heavy rain
    festival = {today - timedelta(days=k) for k in range(23, 27)}  # a few busy festival days

    rent_due = _next_dom(now, 5)
    emi_due = _next_dom(now, 10)
    rent_early = rent_due - now <= timedelta(days=7)
    emi_early = emi_due - now <= timedelta(days=7)
    gas_due = _at(today + timedelta(days=3), 10)
    days_to_monday = (7 - today.weekday()) % 7 or 7
    sweep_due = _at(today + timedelta(days=days_to_monday), 9)
    if today.weekday() == 0 and now < _at(today, 9):
        sweep_due = _at(today, 9)

    lak = "u_lakshmi"
    for i in range((today - start).days + 1):
        d = start + timedelta(days=i)
        mult = max(0.5, rng.gauss(1.0, 0.18))
        n = rng.randint(30, 50)
        if d.weekday() == 6:
            n = int(n * 0.6)
        if d in monsoon:
            n, mult = int(n * 0.5), mult * 0.85
        if d in festival:
            n, mult = int(n * 1.35), mult * 1.15
        for _ in range(n):
            h, m = _hour(rng)
            cp = "Walk-in customer" if rng.random() < 0.4 else rng.choice(REGULARS)
            g.add(user=lak, direction="in", amount=_sale_amount(rng, mult), cp=cp, rail="UPI-QR",
                  category="Sales", at=_at(d, h, m))
        if d.weekday() == 5 and d != today:
            g.add(user=lak, direction="in", amount=rng.randint(16, 30) * 50, cp="Anand Caterers", rail="UPI",
                  category="Sales", at=_at(d, 11, rng.randint(0, 40)), note="Bulk tiffin order")
        # outflows
        g.add(user=lak, direction="out", amount=rng.randint(76, 104) * 5, cp="Nandini Milk Booth", rail="UPI-QR",
              category="Supplies", at=_at(d, 6, rng.randint(20, 50)))
        if i % 2 == 0:
            g.add(user=lak, direction="out", amount=rng.randint(30, 60) * 10, cp="KR Market Vegetables",
                  rail="UPI-QR", category="Supplies", at=_at(d, 6, rng.randint(0, 15)))
        if i % 3 == 1:
            g.add(user=lak, direction="out", amount=rng.randint(15, 28) * 100, cp="Sri Balaji Provisions",
                  category="Supplies", at=_at(d, 15, rng.randint(0, 50)))
        if (gas_due.date() - d).days % 10 == 0 and d < today:
            g.add(user=lak, direction="out", amount=1100, cp="HP Gas – Sai Agencies", category="Utilities",
                  at=_at(d, 10, 30))
        if d.day == 5:
            g.add(user=lak, direction="out", amount=6000, cp="Shop rent – Mr. Gowda", category="Rent", at=_at(d, 10))
        if d.day == 10:
            g.add(user=lak, direction="out", amount=1850, cp="Partner Bank B – loan EMI", category="EMI",
                  at=_at(d, 10, 5))
        if d.day == (today + timedelta(days=12)).day:
            g.add(user=lak, direction="out", amount=rng.randint(78, 92) * 10, cp="BESCOM electricity",
                  category="Utilities", at=_at(d, 18))
        if d.weekday() == 0:
            g.add(user=lak, direction="out", amount=900, cp="Galla savings (gold RD)", category="Savings",
                  at=_at(d, 9))
        if d.weekday() == 6:
            g.add(user=lak, direction="out", amount=rng.randint(60, 90) * 100, cp="Own SBI account (self)",
                  category="Transfer", at=_at(d, 20, 30))

    yesterday = today - timedelta(days=1)
    if rent_early:
        g.add(user=lak, direction="out", amount=6000, cp="Shop rent – Mr. Gowda", category="Rent",
              at=_at(yesterday, 10), note="Paid early")
        rent_due = _month_after(rent_due)
    if emi_early:
        g.add(user=lak, direction="out", amount=1850, cp="Partner Bank B – loan EMI", category="EMI",
              at=_at(yesterday, 10, 5), note="Paid early")
        emi_due = _month_after(emi_due)

    # bulk ids in time order
    g.rows.sort(key=lambda r: r.created_at)
    for k, r in enumerate(g.rows):
        r.id = f"TXN-{10001 + k}"

    # ---- fixed key transactions
    two_ago = today - timedelta(days=2)
    fixed = [
        g.add(id="TXN-24081", user=lak, direction="out", amount=2000, cp="Sri Balaji Provisions", status="failed",
              debited=True, category="Supplies", at=_at(two_ago, 10, 12), note="Monthly rice and dal stock",
              vpa="sr••••••@okaxis"),
        g.add(id="TXN-24090", user=lak, direction="in", amount=1500, cp="Anand Caterers", status="pending",
              debited=False, category="Sales", at=min(_at(today, 9, 30), now - timedelta(minutes=5)),
              note="Tiffin order for 30 people", vpa="an••••••@ybl"),
        g.add(id="TXN-24070", user=lak, direction="out", amount=750, cp="Ramesh Kumar", status="failed",
              debited=False, category="Transfer", at=_at(yesterday, 18, 40), vpa="ra••••••@oksbi"),
    ]
    from .rules.scam import scan_text

    collect_note = "Enter UPI PIN to receive refund"
    scan = scan_text(f"Collect request from PAYTM-KYC-HELPDESK: {collect_note}", kind="upi_request", use_llm=False)
    fixed.append(g.add(id="TXN-24095", user=lak, direction="in", amount=4999, cp="PAYTM-KYC-HELPDESK",
                       status="pending", debited=False, rail="UPI-Collect", category="Transfer",
                       at=now - timedelta(minutes=40), note=collect_note, vpa="pa••••••••@ybl",
                       risk={"level": scan.verdict if scan.verdict != "safe" else "danger",
                             "reasons": [f.label for f in scan.flags][:4] or ["Asks for your PIN to receive money"]}))

    # previous refund (BH-1038): failed+debited 20 days ago, reversed 2 days later, ₹100 compensation credited
    old = _at(today - timedelta(days=20), 10, 0)
    reversed_at = _at(today - timedelta(days=18), 11, 0)
    g.add(id="TXN-23990", user=lak, direction="out", amount=1200, cp="Fresh Mart Wholesale", status="reversed",
          debited=True, category="Supplies", at=old, resolved_at=reversed_at, vpa="fr••••••@okhdfcbank")
    g.add(id="TXN-23991", user=lak, direction="in", amount=100, cp="RBI TAT compensation", status="success",
          debited=False, category="Compensation", at=reversed_at + timedelta(minutes=5),
          note="Compensation for 1 day beyond T+1 on TXN-23990", vpa="co••••••••@paytm")

    lak_rows = [r for r in g.rows if r.user_id == lak]
    eff = sum(effect(r) for r in lak_rows)
    lakshmi = db.get(UserRow, lak)
    lakshmi.opening_balance = round(TARGET_BALANCE - eff, 2)

    # ---- Farida: a smaller tailoring history + her open case
    for i in range(30):
        d = today - timedelta(days=29 - i)
        for _ in range(rng.randint(4, 12)):
            g.add(id=None, user="u_farida", direction="in", amount=rng.randint(10, 80) * 10,
                  cp=rng.choice(["Walk-in customer", "Shabnam A", "Rekha S", "Nazia K", "Lalitha R"]),
                  rail="UPI-QR", category="Sales", at=_at(d, rng.randint(10, 20), rng.randint(0, 59)))
        if i % 7 == 2:
            g.add(user="u_farida", direction="out", amount=rng.randint(8, 20) * 100, cp="Rani Threads",
                  category="Supplies", at=_at(d, 17))
    farida_new = [r for r in g.rows if r.user_id == "u_farida" and not r.id]
    for k, r in enumerate(sorted(farida_new, key=lambda r: r.created_at)):
        r.id = f"TXN-{40001 + k}"
    f_at = now - timedelta(hours=10)
    g.add(id="TXN-31002", user="u_farida", direction="out", amount=680, cp="Rani Threads", status="failed",
          debited=True, category="Supplies", at=f_at)
    farida = db.get(UserRow, "u_farida")
    farida.opening_balance = round(3450 - sum(effect(r) for r in g.rows if r.user_id == "u_farida"), 2)

    # ---- other customers' txns for the agent queue
    syn = [
        ("TXN-31101", "u_savitha", "out", 3200, "Lakme Wholesale", "failed", True, "UPI", now - timedelta(days=4, hours=2)),
        ("TXN-31102", "u_rukhsana", "in", 5400, "Metro Cash & Carry", "pending", False, "UPI", now - timedelta(hours=6)),
        ("TXN-31103", "u_kavita", "out", 12000, "refund.desk.help", "success", True, "UPI-Collect", now - timedelta(days=1, hours=3)),
        ("TXN-31104", "u_anitha", "out", 1800, "Sunil Traders", "success", True, "UPI", now - timedelta(days=6)),
        ("TXN-31105", "u_pooja", "out", 640, "QuickMart Online", "success", True, "Card", now - timedelta(days=10)),
    ]
    for tid, uid, dirn, amt, cp, st, deb, rail, at in syn:
        g.add(id=tid, user=uid, direction=dirn, amount=amt, cp=cp, status=st, debited=deb, rail=rail,
              category="Supplies" if dirn == "out" else "Sales", at=at)

    for r in g.rows:
        db.add(r)
    db.flush()

    # ---- commitments (upcoming)
    for c in [
        (lak, "HP Gas cylinder refill", 1100, gas_due, "bill"),
        (lak, "Galla savings sweep", 900, sweep_due, "savings"),
        (lak, "BESCOM electricity bill", 860, _at(today + timedelta(days=12), 10), "bill"),
        (lak, "Shop rent", 6000, rent_due, "rent"),
        (lak, "Loan EMI – Partner Bank B", 1850, emi_due, "emi"),
        ("u_farida", "Shop rent", 4000, _at(today + timedelta(days=9), 10), "rent"),
    ]:
        db.add(CommitmentRow(user_id=c[0], title=c[1], amount=c[2], due_at=c[3], kind=c[4]))

    db.add(GoalRow(id="G-1", user_id=lak, name="Second gas stove + tawa", target=12000, saved=3400, mode="percent",
                   value=5, created_at=now - timedelta(days=24), emoji="🍳"))

    _seed_cases(db, now, rng)
    _seed_audit(db, now, rng)
    db.commit()
    ensure_duplicates(db, now)


def _case(db: Session, *, id, user, txn, category, title, description, channel, status, priority, created,
          amount, events, resolved_at=None, resolution=None, assigned=None) -> None:
    last = max((created + timedelta(minutes=e[0]) for e in events), default=created)
    db.add(CaseRow(id=id, user_id=user, txn_id=txn, category=category, title=title, description=description,
                   channel=channel, status=status, priority=priority, created_at=created, updated_at=last,
                   resolved_at=resolved_at, assigned_to=assigned, amount=amount, resolution=resolution))
    for k, (off, actor, st, t, det) in enumerate(events):
        db.add(CaseEventRow(id=f"EV-{id}-{k + 1}", case_id=id, at=created + timedelta(minutes=off), actor=actor,
                            status=st, title=t, detail=det))


def _seed_cases(db: Session, now: datetime, rng: random.Random) -> None:
    today = now.date()
    c38 = _at(today - timedelta(days=20), 12, 15)
    _case(db, id="BH-1038", user="u_lakshmi", txn="TXN-23990", category="refund",
          title="Refund for failed payment ₹1,200 to Fresh Mart Wholesale",
          description="My payment to Fresh Mart failed but the money was cut from my account.", channel="voice",
          status="resolved", priority="p2", created=c38, amount=1200, assigned="a_priya",
          resolved_at=_at(today - timedelta(days=18), 11, 0),
          resolution="₹1,200 reversed to your account, plus ₹100 RBI TAT compensation credited automatically.",
          events=[(0, "saathi", "submitted", "Complaint raised by voice", "Read back and confirmed by Rekha."),
                  (20, "system", "verified", "Matched to TXN-23990", "Debit confirmed; beneficiary not credited."),
                  (240, "agent", "in_review", "Picked up by Priya (Trust & Safety)", None),
                  (int((_at(today - timedelta(days=18), 11, 0) - c38).total_seconds() // 60), "agent", "resolved",
                   "Money reversed + ₹100 compensation", "Compensation for 1 day beyond the T+1 deadline.")])
    f = now - timedelta(hours=9)
    _case(db, id="BH-1040", user="u_farida", txn="TXN-31002", category="failed_debit",
          title="Failed payment ₹680 to Rani Threads", description="Thread payment failed but money got deducted.",
          channel="chat", status="submitted", priority="p2", created=f, amount=680,
          events=[(0, "customer", "submitted", "Complaint raised in chat", None)])
    specs = [
        ("BH-1034", "u_savitha", "TXN-31101", "failed_debit", "Failed payment ₹3,200 to Lakme Wholesale",
         "Paisa kat gaya but supplier says not received.", "voice", "verified", "p1",
         now - timedelta(days=3, hours=20), 3200,
         [(0, "saathi", "submitted", "Complaint raised by voice", None),
          (15, "system", "verified", "Matched to TXN-31101", "Debited; beneficiary not credited.")]),
        ("BH-1035", "u_rukhsana", "TXN-31102", "pending_receipt", "Pending ₹5,400 from Metro Cash & Carry",
         "Payment from Metro shows pending since morning.", "app", "submitted", "p2",
         now - timedelta(hours=5), 5400, [(0, "customer", "submitted", "Complaint raised in app", None)]),
        ("BH-1036", "u_kavita", "TXN-31103", "fraud", "Fraud: ₹12,000 via fake refund collect request",
         "Someone called saying refund, I approved a request and 12000 went.", "voice", "in_review", "p1",
         now - timedelta(days=1, hours=2), 12000,
         [(0, "saathi", "submitted", "Golden Hour report filed", "1930 called; acknowledgement noted."),
          (30, "system", "verified", "Matched to TXN-31103", None),
          (90, "agent", "in_review", "Beneficiary bank asked to freeze funds", None)]),
        ("BH-1037", "u_anitha", "TXN-31104", "wrong_transfer", "Sent ₹1,800 to the wrong UPI id",
         "I typed the wrong number and sent 1800 to Sunil Traders.", "chat", "action_required", "p2",
         now - timedelta(days=6), 1800,
         [(0, "customer", "submitted", "Complaint raised in chat", None),
          (60, "system", "verified", "Matched to TXN-31104", None),
          (1440, "agent", "in_review", "Contacted beneficiary bank", None),
          (4320, "agent", "action_required", "Need a signed request letter", "Please upload the signed letter.")]),
        ("BH-1039", "u_pooja", "TXN-31105", "refund", "Refund not received for cancelled order ₹640",
         "Order cancelled but refund not received.", "app", "in_review", "p3", now - timedelta(days=10), 640,
         [(0, "customer", "submitted", "Complaint raised in app", None),
          (120, "system", "verified", "Matched to TXN-31105", None),
          (2880, "agent", "in_review", "Merchant asked for refund status", None)]),
        ("BH-1041", "u_meera", None, "other", "Settlement delayed for a week",
         "My QR collections were not settled to my bank for a week.", "voice", "in_review", "p2",
         now - timedelta(days=33), None,
         [(0, "saathi", "submitted", "Complaint raised by voice", None),
          (180, "agent", "in_review", "Settlement team checking", None)]),
    ]
    for (cid, uid, txn, cat, title, desc, ch, st, pr, created, amt, evs) in specs:
        _case(db, id=cid, user=uid, txn=txn, category=cat, title=title, description=desc, channel=ch, status=st,
              priority=pr, created=created, amount=amt, events=evs,
              assigned="a_priya" if st in {"in_review", "action_required"} else None)


def _seed_audit(db: Session, now: datetime, rng: random.Random) -> None:
    """Historical turns/scans (DB only, marked seeded) so agent metrics are meaningful on day one."""
    actors = ["u_savitha", "u_rukhsana", "u_kavita", "u_anitha", "u_pooja", "u_meera", "u_farida"]
    intents = ["money.today", "payments.status", "money.safe_to_spend", "savings.status", "trust.scan",
               "insurance.ask", "payments.failed_rights", "case.status", "money.afford"]
    for s in range(40):
        actor = rng.choice(actors)
        sid = f"S-SEED{s:03d}"
        base = now - timedelta(days=rng.randint(1, 13), minutes=rng.randint(0, 600))
        made_case = s % 7 == 0
        for k in range(rng.randint(1, 4)):
            ts = base + timedelta(minutes=k)
            db.add(AuditRow(id=make_id("AUD", ts), ts=ts, request_id=None, actor=actor,
                            action=rng.choice(["chat.turn", "voice.turn"]), entity="session", entity_id=sid,
                            details={"intent": rng.choice(intents), "case_created": made_case and k == 0,
                                     "seeded": True}))
    for s in range(9):
        ts = now - timedelta(days=rng.randint(0, 6), hours=rng.randint(0, 20))
        verdict = rng.choice(["danger", "danger", "caution", "safe"])
        db.add(AuditRow(id=make_id("AUD", ts), ts=ts, request_id=None, actor=rng.choice(actors), action="scan.run",
                        entity="scan", entity_id=make_id("SCN", ts), details={"verdict": verdict, "seeded": True}))


# ------------------------------------------------------------------ keep the merchant's sales current
_TOP_HOURLY = {7: 4, 8: 12, 9: 13, 10: 7, 11: 5, 12: 11, 13: 12, 14: 6, 15: 3, 16: 3, 17: 4, 18: 5, 19: 4, 20: 2}


def top_up_sales(db: Session, now: Optional[datetime] = None, user: str = "u_lakshmi") -> int:
    """Fill the shop's QR sales from the last recorded sale up to now, so 'earned today' and the 7-day chart
    never sit at zero because the data was laid down on an earlier day. Same daily pattern as the seed;
    never edits or deletes anything; safe to call repeatedly. Returns the number of sales added."""
    from sqlalchemy import func as _f, select as _s

    now = now or now_ist()
    if not db.get(UserRow, user):
        return 0
    last = db.scalar(_s(_f.max(TxnRow.created_at)).where(TxnRow.user_id == user, TxnRow.direction == "in",
                                                         TxnRow.category == "Sales"))
    if last is None:
        return 0
    if last.tzinfo is None:
        last = last.replace(tzinfo=IST)
    last = last.astimezone(IST)
    rng = random.Random(int(now.timestamp()) // 60)
    end = now - timedelta(minutes=1)
    total_w = sum(_TOP_HOURLY.values())
    added = 0

    def _add(at: datetime) -> None:
        nonlocal added
        cp = "Walk-in customer" if rng.random() < 0.4 else rng.choice(REGULARS)
        tid = f"TXN-{rng.randint(300000, 999999)}"
        while db.get(TxnRow, tid):
            tid = f"TXN-{rng.randint(300000, 999999)}"
        db.add(TxnRow(id=tid, user_id=user, direction="in", amount=_sale_amount(rng, 1.0), counterparty=cp,
                      counterparty_vpa_masked=mask_vpa(f"{''.join(ch for ch in cp.lower() if ch.isalnum())[:12]}@{rng.choice(HANDLES)}"),
                      status="success", debited=False, rail="UPI-QR", category="Sales", created_at=at,
                      utr=str(rng.randint(10 ** 11, 10 ** 12 - 1))))
        added += 1

    d = last.date()
    while d <= now.date():
        per_day = rng.randint(30, 46) if d.weekday() != 6 else rng.randint(18, 28)
        for h, w in _TOP_HOURLY.items():
            for _ in range(round(per_day * w / total_w)):
                at = _at(d, h, rng.randint(0, 59))
                if last < at < end:
                    _add(at)
        d += timedelta(days=1)
    # just after midnight the day has no sales yet: a few late orders so today is never a bare zero
    today0 = _at(now.date(), 0)
    have_today = db.scalar(_s(_f.count()).select_from(TxnRow).where(
        TxnRow.user_id == user, TxnRow.direction == "in", TxnRow.category == "Sales", TxnRow.created_at >= today0)) or 0
    if have_today + added == 0 or (now.hour < 7 and have_today < 4):
        span = max(60, int((end - today0).total_seconds()))
        for _ in range(4 - min(have_today, 4)):
            _add(today0 + timedelta(seconds=rng.randint(30, span)))
    if added:
        db.commit()
    return added



def ensure_duplicates(db: Session, now: Optional[datetime] = None) -> bool:
    """Paid-twice examples for the merchant (idempotent, never resets anything):
    she paid Kaveri Gas Agency the same 3,200 twice two minutes apart (no confirmation showed the first time), and a
    customer, Priya Hegde, paid her 180 twice. Her balance is kept as it was by moving the opening balance."""
    if db.get(TxnRow, "TXN-24111"):
        return False
    now = (now or now_ist()).astimezone(IST)
    lak = "u_lakshmi"
    user = db.get(UserRow, lak)
    if not user:
        return False
    y = (now - timedelta(days=1)).date()
    first = _at(y, 16, 5)
    sale = now - timedelta(hours=2, minutes=40) if now.hour >= 9 else _at(y, 13, 10)
    rows = [
        TxnRow(id="TXN-24110", user_id=lak, direction="out", amount=3200, counterparty="Kaveri Gas Agency",
               counterparty_vpa_masked="ka••••••@okicici", status="success", debited=True, rail="UPI", category="Supplies",
               created_at=first, utr="418236551902", note="Commercial LPG cylinders. No confirmation showed on screen"),
        TxnRow(id="TXN-24111", user_id=lak, direction="out", amount=3200, counterparty="Kaveri Gas Agency",
               counterparty_vpa_masked="ka••••••@okicici", status="success", debited=True, rail="UPI", category="Supplies",
               created_at=first + timedelta(minutes=2), utr="418236574410", note="Paid again"),
        TxnRow(id="TXN-24112", user_id=lak, direction="in", amount=180, counterparty="Priya Hegde",
               counterparty_vpa_masked="pr••••••@ybl", status="success", debited=False, rail="UPI", category="Sales",
               created_at=sale, utr="418240019233", note="Lunch tiffin"),
        TxnRow(id="TXN-24113", user_id=lak, direction="in", amount=180, counterparty="Priya Hegde",
               counterparty_vpa_masked="pr••••••@ybl", status="success", debited=False, rail="UPI", category="Sales",
               created_at=sale + timedelta(minutes=1), utr="418240021870", note="Lunch tiffin"),
    ]
    for r in rows:
        db.add(r)
    user.opening_balance = round((user.opening_balance or 0) + 3200 * 2 - 180 * 2, 2)  # balance today unchanged
    db.commit()
    return True
