"""Read models for the operations desks (deterministic).

Complaints come from the real `cases` table, so a complaint Rekha raises by voice shows up on the
L1 queue a second later. Regional scale, fraud alerts and the field beat are generated from a fixed
seed so the desks tell the same story every time.

Grievance ladder modelled (public sources, see docs/research):
  L1 support: first reply 2 h, resolve in 2 business days
  L2 customer resolution: 24 h first reply, 2 business days
  Principal nodal officer + internal ombudsman: rejected/partly rejected cases reviewed by day 20
  Final reply by day 30; after that the customer may go to RBI CMS (RB-IOS 2026)
  Failed UPI credit: reversal by T+1, then Rs 100/day compensation (RBI TAT circular)
"""
from __future__ import annotations

import random
from datetime import datetime, timedelta
from typing import Any, Optional

from sqlalchemy.orm import Session

from .models import CaseRow, UserRow, aware
from .roles import ROLES, ROLE_BY_USER
from .services import CATEGORY_LABEL, OPEN_STATUSES, case_schema, list_cases, users_by_id
from .util import now_ist

# ------------------------------------------------------------------ live state changed by staff actions
STATE: dict[str, Any] = {"frozen": set(), "swaps": [], "visits_done": set(), "broadcasts": []}


def reset_state() -> None:
    STATE["frozen"] = set()
    STATE["swaps"] = []
    STATE["visits_done"] = set()
    STATE["broadcasts"] = []


# ------------------------------------------------------------------ complaint helpers
def desk_for(c: CaseRow, age_days: float) -> str:
    if c.status == "escalated" or age_days >= 10:
        return "nodal"
    if c.status in {"in_review", "action_required"} or (c.assigned_to and c.assigned_to not in ("s_rohit", "s_arjun")):
        return "l2"
    return "l1"


def _staff_name(uid: Optional[str]) -> Optional[str]:
    if not uid:
        return None
    key = ROLE_BY_USER.get(uid)
    return ROLES[key].person if key else uid


def case_view(db: Session, c: CaseRow, users: dict[str, UserRow], now: datetime) -> dict[str, Any]:
    s = case_schema(db, c, now)
    age_h = (now - aware(c.created_at)).total_seconds() / 3600
    age_d = age_h / 24
    desk = desk_for(c, age_d)
    r = s.rights if (s.rights and not s.rights.informational) else None
    if desk == "l1":
        sla_h = 48 - age_h
    elif desk == "l2":
        sla_h = 72 - age_h
    else:
        sla_h = (30 - age_d) * 24
    if r and r.state == "breached":
        clock = "breached"
    elif sla_h < 0:
        clock = "breached"
    elif sla_h < 24 or (r and r.state == "within_tat" and r.hours_left < 24):
        clock = "due"
    else:
        clock = "ok"
    u = users.get(c.user_id)
    return {
        "id": c.id, "title": c.title, "category": c.category, "category_label": CATEGORY_LABEL.get(c.category, "Other"),
        "status": c.status, "priority": c.priority, "channel": c.channel, "amount": c.amount,
        "customer": u.name if u else c.user_id, "business": u.business if u else None, "city": u.city if u else None,
        "lang": u.lang if u else "en", "age_days": round(age_d, 1), "age_hours": round(age_h, 1), "desk": desk,
        "sla_hours_left": round(sla_h, 1), "clock": clock, "io_day": int(age_d),
        "rbi_cms_open": age_d >= 30, "assigned_to": c.assigned_to, "assigned_name": _staff_name(c.assigned_to),
        "comp_accrued": float(r.compensation_accrued) if r else 0.0,
        "rights_rule": r.rule_title if r else None, "rights_state": r.state if r else None,
        "deadline_at": r.deadline_at if r else None, "breach_risk": s.breach_risk,
        "open": c.status in OPEN_STATUSES, "description": c.description,
        "events": [{"at": e.at, "actor": e.actor, "title": e.title, "status": e.status} for e in s.events[-5:]],
        "allowed": s.allowed_transitions,
    }


def all_case_views(db: Session) -> list[dict[str, Any]]:
    now = now_ist()
    users = users_by_id(db)
    out = [case_view(db, c, users, now) for c in list_cases(db)]
    order = {"breached": 0, "due": 1, "ok": 2}
    out.sort(key=lambda v: (not v["open"], order[v["clock"]], v["sla_hours_left"]))
    return out


# ------------------------------------------------------------------ regional scale (fixed seed)
DISTRICTS = [  # (code, district, hex col, hex row, weight) - a hex cartogram of Karnataka, north at the top
    ("BDR", "Bidar", 3, 0, 4), ("VJP", "Vijayapura", 2, 1, 5), ("KLB", "Kalaburagi", 3, 1, 7), ("YDG", "Yadgir", 4, 1, 3),
    ("BGM", "Belagavi", 0, 2, 11), ("BGK", "Bagalkot", 1, 2, 5), ("KPL", "Koppal", 2, 2, 4), ("RCR", "Raichur", 3, 2, 5),
    ("DWD", "Dharwad", 0, 3, 11), ("GDG", "Gadag", 1, 3, 3), ("VNR", "Vijayanagara", 2, 3, 4), ("BLR", "Ballari", 3, 3, 6),
    ("UKN", "Uttara Kannada", 0, 4, 4), ("HVR", "Haveri", 1, 4, 4), ("DVG", "Davanagere", 2, 4, 6), ("CTA", "Chitradurga", 3, 4, 4),
    ("UDP", "Udupi", 0, 5, 5), ("SMG", "Shivamogga", 1, 5, 7), ("CKM", "Chikkamagaluru", 2, 5, 4), ("TMK", "Tumakuru", 3, 5, 7),
    ("BRR", "Bengaluru Rural", 4, 5, 5), ("CKB", "Chikkaballapura", 5, 5, 4),
    ("DKA", "Dakshina Kannada", 0, 6, 12), ("HSN", "Hassan", 1, 6, 5), ("MDY", "Mandya", 2, 6, 5), ("RMN", "Ramanagara", 3, 6, 4),
    ("BLU", "Bengaluru Urban", 4, 6, 125), ("KLR", "Kolar", 5, 6, 4),
    ("KDG", "Kodagu", 1, 7, 2), ("MYS", "Mysuru", 2, 7, 16), ("CMN", "Chamarajanagar", 3, 7, 3),
]
CATS = ["Failed payment", "Refund", "Fraud / scam", "Settlement delay", "Wrong transfer", "Soundbox / device", "KYC", "Loan EMI"]


def region(now: Optional[datetime] = None) -> dict[str, Any]:
    now = now or now_ist()
    rng = random.Random(int(now.strftime("%Y%m%d")))
    total_w = sum(s[4] for s in DISTRICTS)
    open_total = 3000 + rng.randint(0, 200)
    states = []
    for code, name, col, row, w in DISTRICTS:
        n = max(9, int(open_total * w / total_w * rng.uniform(0.85, 1.15)))
        # fraud is a larger share where digital payments are densest (Bengaluru ~16 %, smaller towns ~9-12 %)
        fraud = int(n * (rng.uniform(0.145, 0.17) if code == "BLU" else rng.uniform(0.085, 0.125)))
        states.append({"code": code, "name": name, "col": col, "row": row, "open": n,
                       "breached": int(n * rng.uniform(0.01, 0.06)), "fraud": fraud,
                       "saved": int(fraud * 0.38 * rng.randint(7800, 10400)), "tat": round(rng.uniform(86, 99), 1)})
    open_total = sum(s["open"] for s in states)
    cats = [int(open_total * p) for p in (0.31, 0.18, 0.14, 0.11, 0.08, 0.08, 0.06, 0.04)]
    trend = []
    tat = 93.0
    for i in range(13, -1, -1):
        d = (now - timedelta(days=i)).date()
        tat = max(86.0, min(98.5, tat + rng.uniform(-1.6, 1.6)))
        opened = rng.randint(880, 1120)
        trend.append({"date": d.isoformat(), "label": d.strftime("%d %b"), "opened": opened,
                      "resolved": opened + rng.randint(-60, 70), "tat": round(tat, 1)})
    l1, l2 = int(open_total * 0.71), int(open_total * 0.22)
    teams = [{"team": t, "tat": round(rng.uniform(84, 99), 1), "backlog": rng.randint(40, 260)} for t in
             ("L1 Kannada", "L1 English", "L1 North Karnataka", "L2 Payments", "L2 Lending", "Nodal desk")]
    teams.sort(key=lambda x: x["tat"])
    return {"open": open_total, "states": sorted(states, key=lambda s: -s["open"]),
            "by_desk": {"L1": l1, "L2": l2, "L3": open_total - l1 - l2},
            "by_category": [{"label": c, "value": v} for c, v in zip(CATS, cats)], "trend": trend,
            "tat_today": trend[-1]["tat"], "teams": teams,
            "csat": round(rng.uniform(4.3, 4.7), 2), "fcr": round(rng.uniform(72, 81), 1),
            "reopen": round(rng.uniform(2.1, 4.2), 1), "aht_min": round(rng.uniform(5.2, 7.4), 1),
            "rbi_cms": rng.randint(9, 17), "io_overturned": rng.randint(1, 4),
            "comp_paid_month": rng.randint(31, 58) * 100}


# ------------------------------------------------------------------ fraud alerts
_ALERT_SPECS = [
    ("AL-1", "Collect-request burst", "refundhelp.desk@ybl", "Fake refund collect requests to 23 merchants in 40 min",
     "Pune", 96, 48200, "collect_fraud"),
    ("AL-2", "Mule account", "quickcash77@okaxis", "Receives from 31 new payers, forwards within 3 min", "Lucknow", 93,
     126400, "mule"),
    ("AL-3", "KYC-update SMS link", "kyc-paytm-verify.in", "Phishing link in SMS sent to merchants in Bengaluru",
     "Bengaluru", 91, 0, "phishing"),
    ("AL-4", "Screen-share app pattern", "device:7F3A", "Remote access app open during 4 high-value payments", "Jaipur",
     88, 61500, "remote_access"),
    ("AL-5", "QR swap", "QR at Rukhsana Kirana", "Payments to the shop QR credited to an unknown VPA", "Pune", 84, 9300,
     "qr_swap"),
    ("AL-6", "Lottery call script", "+91 9•••••3321", "Call to merchants asking a Rs 1 'verification' payment", "Nashik",
     79, 2400, "vishing"),
    ("AL-7", "Velocity spike", "sunil.traders@ibl", "Turnover 14x the 30-day average", "Kochi", 72, 88000, "velocity"),
    ("AL-8", "Chargeback cluster", "merchant M-88213", "6 chargebacks in 2 days, same card BIN", "Delhi", 66, 15600,
     "chargeback"),
]


def alerts() -> list[dict[str, Any]]:
    out = []
    for aid, kind, target, detail, city, score, amount, typ in _ALERT_SPECS:
        out.append({"id": aid, "kind": kind, "target": target, "detail": detail, "city": city, "score": score,
                    "amount": amount, "type": typ, "frozen": aid in STATE["frozen"],
                    "tone": "bad" if score >= 90 else ("warn" if score >= 80 else "info")})
    return out


# ------------------------------------------------------------------ field beat
_BEAT = [
    ("M-1001", "Rekha Tiffin Centre", "Rekha Shetty", "Jayanagar", "online", 2, True, 0),
    ("M-1002", "Farida Tailoring", "Farida Begum", "Shivajinagar", "offline", 9, True, 0),
    ("M-1003", "Savitha Beauty Parlour", "Savitha R", "Mysuru Road", "online", 4, False, 0),
    ("M-1004", "Lakshmi Flower Stall", "Lakshmamma", "KR Market", "offline", 14, True, 1),
    ("M-1005", "Shanthi Dosa Corner", "Shanthi K", "BTM Layout", "low_battery", 6, True, 0),
    ("M-1006", "Noor Bangles", "Noor Jahan", "Russell Market", "online", 21, False, 2),
    ("M-1007", "Geetha Provision Store", "Geetha M", "Basavanagudi", "offline", 30, True, 0),
    ("M-1008", "Ammi Pickles", "Rehana", "Frazer Town", "online", 1, True, 0),
]


def beat() -> list[dict[str, Any]]:
    swapped = {s["merchant_id"] for s in STATE["swaps"]}
    out = []
    for mid, shop, owner, area, sb, last_visit, loan_ok, emi_overdue in _BEAT:
        status = "swap_scheduled" if mid in swapped else sb
        out.append({"id": mid, "shop": shop, "owner": owner, "area": area, "soundbox": status,
                    "days_since_visit": last_visit, "loan_eligible": loan_ok, "emi_overdue": emi_overdue,
                    "visited_today": mid in STATE["visits_done"]})
    return out


# ------------------------------------------------------------------ one overview per desk
def _kpi(key: str, label: str, value: Any, tone: str = "info", unit: str = "", say: str = "") -> dict[str, Any]:
    return {"key": key, "label": label, "value": value, "tone": tone, "unit": unit, "say": say or f"Tell me about {label.lower()}"}


def overview(db: Session, role: str) -> dict[str, Any]:
    now = now_ist()
    cases = all_case_views(db)
    open_ = [c for c in cases if c["open"]]
    reg = region(now)
    r = ROLES.get(role) or ROLES["l1"]
    out: dict[str, Any] = {"role": r.key, "person": r.person, "title": r.title, "level": r.level,
                           "generated_at": now.isoformat(), "asks": list(r.asks)}
    if role == "l1":
        q = [c for c in open_ if c["desk"] == "l1"] or open_
        out["kpis"] = [_kpi("queue", "My queue", len(q), "info", say="Show my queue"),
                       _kpi("due", "Due in 24 h", sum(1 for c in q if c["clock"] == "due"), "warn", say="Which tickets will breach today?"),
                       _kpi("breached", "Past promise", sum(1 for c in q if c["clock"] == "breached"), "bad", say="Show breached tickets"),
                       _kpi("fcr", "First-contact fix", reg["fcr"], "ok", "%", "What is our first contact resolution?")]
        out["cases"] = q
        out["all_cases"] = open_
    elif role == "l2":
        q = [c for c in open_ if c["desk"] in ("l2", "l1")]
        out["kpis"] = [_kpi("escalations", "Escalations", sum(1 for c in open_ if c["desk"] == "l2"), "info", say="Show my escalations"),
                       _kpi("breached", "Breached", sum(1 for c in open_ if c["clock"] == "breached"), "bad", say="Show breached tickets"),
                       _kpi("at_risk", "At risk", sum(1 for c in open_ if c["clock"] == "due"), "warn", say="Which tickets will breach today?"),
                       _kpi("reopen", "Reopen rate", reg["reopen"], "ok", "%", "Reopen rate this week")]
        out["cases"] = q
    elif role == "nodal":
        buckets = {"0-10 days": 0, "10-20 days": 0, "20-30 days": 0, "30+ (RBI CMS)": 0}
        for c in open_:
            d = c["age_days"]
            k = "0-10 days" if d < 10 else "10-20 days" if d < 20 else "20-30 days" if d < 30 else "30+ (RBI CMS)"
            buckets[k] += 1
        owed = sum(c["comp_accrued"] for c in open_)
        out["kpis"] = [_kpi("past20", "Past day 20", sum(1 for c in open_ if c["age_days"] >= 20), "bad", say="How many cases are past day 20?"),
                       _kpi("rbi", "RBI CMS complaints", reg["rbi_cms"], "warn", say="RBI CMS complaints this month"),
                       _kpi("owed", "Compensation owed", round(owed), "warn", "₹", "Compensation owed this month"),
                       _kpi("io", "IO overturned", reg["io_overturned"], "info", say="How many decisions did the internal ombudsman overturn?")]
        out["ladder"] = [{"label": k, "value": v} for k, v in buckets.items()]
        out["cases"] = sorted(open_, key=lambda c: -c["age_days"])
        out["comp_paid_month"] = reg["comp_paid_month"]
    elif role == "risk":
        al = alerts()
        out["kpis"] = [_kpi("alerts", "Open alerts", sum(1 for a in al if not a["frozen"]), "bad", say="Show high-risk alerts"),
                       _kpi("frozen", "Frozen today", sum(1 for a in al if a["frozen"]), "ok", say="What have we frozen today?"),
                       _kpi("loss", "Fraud loss", 2.4, "warn", " bps", "Fraud loss this week"),
                       _kpi("scams", "Scam messages stopped", 1284, "info", say="Scam trends by type")]
        out["alerts"] = al
        out["fraud_cases"] = [c for c in open_ if c["category"] == "fraud"]
        from .screens import queue as _sc_queue
        out["screens"] = _sc_queue(db)[:8]  # payment screenshots waiting for a person
        out["scam_types"] = [{"label": l, "value": v} for l, v in
                             (("Fake KYC update", 412), ("Refund collect request", 318), ("Lottery / prize", 207),
                              ("Screen-share app", 166), ("QR swap", 98), ("Job / task scam", 83))]
    elif role == "field":
        b = beat()
        out["kpis"] = [_kpi("visits", "Visits today", 6, "info", say="Today's visits"),
                       _kpi("offline", "Soundbox offline", sum(1 for m in b if m["soundbox"] == "offline"), "bad", say="Which Soundboxes are offline?"),
                       _kpi("loan", "Loan-eligible", sum(1 for m in b if m["loan_eligible"]), "ok", say="Which merchants are loan eligible?"),
                       _kpi("emi", "EMI overdue", sum(1 for m in b if m["emi_overdue"]), "warn", say="Overdue EMI list")]
        out["beat"] = b
        out["activations"] = [{"label": d, "value": v} for d, v in
                              (("Mon", 7), ("Tue", 9), ("Wed", 6), ("Thu", 11), ("Fri", 12), ("Sat", 14), ("Sun", 5))]
    else:  # ops head
        out["kpis"] = [_kpi("open", "Open complaints", reg["open"], "info", say="How many complaints are open?"),
                       _kpi("tat", "TAT adherence", reg["tat_today"], "ok" if reg["tat_today"] >= 92 else "warn", "%", "Show TAT trend"),
                       _kpi("csat", "CSAT", reg["csat"], "ok", "/5", "What is our CSAT?"),
                       _kpi("rbi", "RBI CMS", reg["rbi_cms"], "warn", say="RBI CMS complaints this month")]
        out["region"] = reg
        out["live_cases"] = open_[:6]
        from .escalation import state_view
        out["auto_esc"] = state_view(db)
    return out


# ------------------------------------------------------------------ the merchant's own board (Rekha's home)
MERCHANT_ASKS = [
    "Did my 2,000 to Balaji come back?",
    "Did I pay anyone twice by mistake?",
    "Did 500 from Ramesh really come? He showed a screenshot",
    "Is this message a scam? Your KYC expires today, click the link",
    "How much can I safely spend today?",
]
MERCHANT_ASKS_KN = ["ಬಾಲಾಜಿಗೆ ಕಳಿಸಿದ ₹2,000 ವಾಪಸ್ ಬಂತಾ?", "ರಮೇಶ್ ₹500 ಕಳ್ಸಿದ್ರು, ಬಂತಾ?", "ಈ message ಮೋಸನಾ?", "ಇವತ್ತು ಎಷ್ಟು ಖರ್ಚು ಮಾಡ್ಬಹುದು?"]


def merchant_board(db: Session, user: UserRow) -> dict[str, Any]:
    from .models import GoalRow
    from .services import duplicate_schema, find_duplicates, finance_summary, user_txns
    from sqlalchemy import select
    now = now_ist()
    fs = finance_summary(db, user)
    users = users_by_id(db)
    mine = [case_view(db, c, users, now) for c in list_cases(db) if c.user_id == user.id]
    order = {"breached": 0, "due": 1, "ok": 2}
    mine.sort(key=lambda v: (not v["open"], order[v["clock"]], v["sla_hours_left"]))
    open_ = [c for c in mine if c["open"]]
    owed = sum(c["comp_accrued"] for c in open_)
    failed = [t for t in user_txns(db, user.id) if t.status == "failed" and t.debited and t.direction == "out"]
    days = fs.daily[-7:]
    week = [{"label": datetime.fromisoformat(d.date).strftime("%a"), "value": round(d.earned)} for d in days]
    g = db.scalars(select(GoalRow).where(GoalRow.user_id == user.id)).first()
    lang = user.lang or "en"
    return {
        "role": "merchant", "person": user.name, "title": user.business or "Merchant", "level": "",
        "generated_at": now.isoformat(),
        "kpis": [
            _kpi("today", "Earned today", round(fs.today.earned), "ok", "₹", "How much did I earn today?"),
            _kpi("safe", "Safe to spend", round(fs.safe_to_spend), "info", "₹", "How much can I safely spend today?"),
            _kpi("pending", "Pending to you", round(fs.pending_in), "warn", "₹", "Which payments are still pending?"),
            _kpi("owed", "Owed to you (late refunds)", round(owed), "bad" if owed else "ok", "₹", "Any failed payments?"),
        ],
        "cases": open_ or mine[:6],
        "week": week,
        "failed_count": len(failed),
        "duplicates": [duplicate_schema(d) for d in find_duplicates(db, user.id)][:3],  # paid twice by mistake
        "goal": {"name": g.name, "saved": g.saved, "target": g.target} if g else None,
        "asks": MERCHANT_ASKS,  # desks are English only
    }
