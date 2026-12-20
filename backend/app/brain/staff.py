"""Meera for the operations desks, plus loose role switching for everyone.

Order per turn (playbook: rules first, the model only picks from a closed list):
  1. role switch  - rules (roles.switch_target) then the model picks a desk from the closed list
  2. pending read-back - yes runs the stored action, no cancels, anything else drops it
  3. staff intent - rules, then the model picks one intent from STAFF_INTENTS (or "chat")
  4. role gate    - an action outside this desk's rights is never run; Meera offers the right desk
  5. writes       - always read back first and wait for "yes"
"""
from __future__ import annotations

import re
from typing import Any, Callable, Optional

from .. import audit, guard
from ..ai.llm import get_llm
from ..events import hub
from ..models import CaseRow, UserRow
from ..roles import ACTION_DESKS, ROLES, mentioned_role, mentions_role_word, role_for_user, switch_target
from ..schemas import BrainData, BrainReply, ConfirmOp, RoleOp, ToastOp, UiOps, ViewOp, VizOp
from ..services import AppError, agent_update_case
from ..staff_data import STATE, alerts, all_case_views, beat, overview, region
from ..util import inr, make_id, mask_text

YES = re.compile(r"^\s*(yes|yeah|yep|yup|sure|ok|okay|go ahead|do it|confirm|proceed|haan|ha|han|ji haan|theek hai|"
                 r"correct|right|please do|go on|done|approve|approved)\b", re.I)
NO = re.compile(r"^\s*(no|nope|don'?t|do not|cancel|wait|stop|never ?mind|not now|hold on|nahi|mat)\b", re.I)
CASE_ID = re.compile(r"\b(?:bh|b\s*h)[\s-]*(\d{4})\b", re.I)
ALERT_ID = re.compile(r"\b(?:al|alert)[\s-]*(\d{1,2})\b", re.I)


# ------------------------------------------------------------------ reply helper
def _r(st, lang: str, intent: str, say: str, *, ops: Optional[list] = None, chips: Optional[list[str]] = None,
       kind: str = "data", ai: bool = False, display: Optional[str] = None) -> BrainReply:
    return BrainReply(say=say, display=display or say, kind=kind, options=[], ui=UiOps(ops=ops) if ops else None,
                      data=BrainData(intent=intent, lang=lang if lang in ("en", "hi", "kn") else "en",
                                     session_id=st.session_id, ai_used=ai, turn_id=make_id("TRN"),
                                     suggestions=chips or [], display=display or say,
                                     focus_txn_id=None, focus_case_id=st.focus_case))


def _spoken(cid: str) -> str:
    """BH-1041 -> "B H 1041" so the voice spells the letters instead of reading a word."""
    head, _, tail = cid.partition("-")
    return " ".join(head) + (f" {tail}" if tail else "")


def _money(v: float) -> str:
    return inr(v) if v else "₹0"


# ------------------------------------------------------------------ role switching
def detect_switch(text: str, current: str) -> Optional[str]:
    key = switch_target(text)
    if key:
        return key
    if not mentions_role_word(text):
        return None
    if not re.search(r"\b(switch|log ?in|login|sign ?in|become|take me|go to|change (to|over)|move (me|to)|jump to|be the)\b",
                     text, re.I):
        return None
    menu = "; ".join(f"{r.key}={r.title} ({r.person})" for r in ROLES.values())
    out = get_llm().json(
        "Decide if the user wants to switch the app to another desk/role/login/page. Desks: " + menu +
        ". 'chief', 'boss', 'manager', 'management', 'leadership' mean ops. Reply only JSON {\"role\": key or null}."
        + guard.DATA_RULE, "<user>" + guard.for_llm(text) + "</user>", max_tokens=30)
    k = (out or {}).get("role")
    return k if k in ROLES else None


def greet_reply(turn, key: str) -> BrainReply:
    """'Hi Meera' on any desk: Meera opens with what this desk can ask and do."""
    r = ROLES[key]
    return _r(turn.st, turn.lang, "greet", r.greeting, chips=list(r.asks))


def switch_reply(turn, key: str) -> BrainReply:
    r = ROLES[key]
    st = turn.st
    st.pending_action = None
    st.followup = None
    from .core import sessions  # late import: core imports this module
    sessions.bind(turn.db, st.session_id, r.user_id, st.lang or "en")
    st.user_id = r.user_id
    audit.record(turn.db, actor=turn.user.id, action="role.switch", entity="session", entity_id=st.session_id,
                 details={"from": role_for_user(turn.user.id), "to": key, "q": mask_text(turn.text)[:200]},
                 request_id=turn.request_id)
    ops = [RoleOp(role=key, user_id=r.user_id, person=r.person, title=r.title, level=r.level, color=r.color)]
    chips = list(r.asks) if r.asks else ["How much did I earn today?", "Check a message for scam", "Show my complaints"]
    if role_for_user(turn.user.id) == key:
        say = r.greeting  # already on this desk ("which login am I in?"): say what it can do
    else:
        # the page plays the switch and loads the new desk first; then it asks for the desk's greeting ("Hi Meera")
        name = "Merchant" if key == "merchant" else r.title.split(",")[0]
        say = f"Opening the {name} desk."
    return _r(st, turn.lang, "role.switch", say, ops=ops, chips=chips)


# ------------------------------------------------------------------ staff intents
STAFF_INTENTS = {
    "home": "go back to the main screen / dashboard / home, close the chart",
    "queue": "show my queue / inbox / tickets / cases list",
    "case_open": "open or read a specific case (BH-1040) or the next/first/oldest one",
    "breached": "tickets past the promise / breached / overdue / due soon / will breach",
    "summary": "how are we doing, today's numbers, at a glance, KPIs",
    "chart": "show a chart/graph/trend/breakdown (by category, by desk, TAT trend, scam types, activations)",
    "map": "show on the map / across Karnataka or Bengaluru / by district / where are complaints or fraud",
    "district": "explain one district in depth (e.g. tell me more about Belagavi)",
    "compare": "compare two districts or cities (e.g. Bengaluru vs Mysuru)",
    "ladder": "RBI clock, day 20 / day 30, internal ombudsman, RBI CMS, aging",
    "screens": "payment screenshots from merchants waiting on the scrutiny desk for a person to verify",
    "auto_esc": "auto-escalated cases: how many complaints moved up by themselves because a deadline was missed",
    "alerts": "fraud / risk alerts, high-risk, suspicious VPAs",
    "beat": "field visits, merchants on my beat, soundbox offline, loan eligible, overdue EMI",
    "assign": "assign a case to a person or desk",
    "escalate": "escalate a case to L2 / nodal officer",
    "resolve": "resolve / close a case",
    "reject": "reject a complaint (goes to internal ombudsman review)",
    "compensate": "approve compensation for a case",
    "freeze": "freeze / block a VPA, merchant or alert target",
    "unfreeze": "unfreeze / release",
    "swap": "schedule a Soundbox / device swap or repair",
    "visit": "mark a merchant visit done / plan a visit",
    "broadcast": "send an alert or announcement to all teams / merchants",
}
WRITE_INTENTS = {"assign", "escalate", "resolve", "reject", "compensate", "freeze", "unfreeze", "swap", "visit", "broadcast"}
_ACTION_FOR = {"assign": "assign", "escalate": "escalate", "resolve": "resolve", "reject": "reject",
               "compensate": "compensate", "freeze": "freeze", "unfreeze": "unfreeze", "swap": "swap",
               "visit": "visit", "broadcast": "broadcast"}

_RULES: list[tuple[str, re.Pattern]] = [
    ("unfreeze", re.compile(r"\b(unfreeze|un-?block|release|lift the (freeze|hold))\b", re.I)),
    ("freeze", re.compile(r"\b(freeze|block|hold the (vpa|account|merchant)|stop (the )?(vpa|account)|blacklist)\b", re.I)),
    ("compensate", re.compile(r"\b(approve|pay|credit|grant)\b.*\bcompensation\b|\bcompensation\b.*\b(approve|for)\b", re.I)),
    ("reject", re.compile(r"\breject\b", re.I)),
    ("resolve", re.compile(r"\b(resolve|close|mark (it )?(as )?(resolved|done|closed)|settle)\b", re.I)),
    ("escalate", re.compile(r"\b(escalate|push (it )?up|send (it )?(up|to (l2|nodal|level)))\b", re.I)),
    ("assign", re.compile(r"\b(assign|give (it|this|bh)|hand (it )?over|allocate|route)\b", re.I)),
    ("swap", re.compile(r"\b(swap|replace|repair|new)\b.*\b(soundbox|device|qr)\b|\b(soundbox|device)\b.*\b(swap|replace|repair)\b", re.I)),
    ("broadcast", re.compile(r"\b(broadcast|announce|alert (all|every)|send (an )?alert to (all|every))\b", re.I)),
    ("visit", re.compile(r"\b(mark|log|record)\b.*\bvisit\b|\bvisit(ed)?\b.*\b(done|completed)\b", re.I)),
    ("compare", re.compile(r"\b(compare|comparison|versus|vs\.?|against)\b", re.I)),
    ("map", re.compile(r"\b(map|district ?wise|by district|which districts?|across (bengaluru|bangalore|karnataka|the state)|whole (of )?(karnataka|state)|where (are|is))\b", re.I)),
    ("chart", re.compile(r"\b(which team|teams?\b|chart|graph|trends?|breakdown|split|by category|by desk|top (\d+ )?(\w+ )?(reasons|categories)|(complaint|scam|fraud) (reasons|types|categories)|scam types?|rising|donut|bars?)\b", re.I)),
    ("ladder", re.compile(r"\b(day ?20|day ?30|ombudsman|rbi cms|cms|aging|ageing|rbi clock|past day)\b"
                          r"|\bcompensation\b.{0,40}\b(do we owe|we owe|owed|paid)\b", re.I)),
    ("map", re.compile(r"\bfreez(es|ing)\b.{0,25}\bsav(e|ed)\b|\bmoney did (our |the )?freez", re.I)),
    ("alerts", re.compile(r"\b(alerts?|high.?risk|suspicious|mule|fraud (cases|alerts)|risky)\b", re.I)),
    ("beat", re.compile(r"\b(visits?|beat|soundbox(es)?|offline|loan.?eligible|emi|merchants? (near|on))\b", re.I)),
    ("breached", re.compile(r"\b(breach(ed|ing)?|overdue|past (the )?(promise|deadline|sla)|due (soon|today)|will (breach|miss)|miss(ing|es)? the (two.day )?(promise|deadline)|late)\b", re.I)),
    ("queue", re.compile(r"\b(my|the|our) (queue|inbox)\b", re.I)),  # "read my queue, most urgent first" is the queue, not one case
    ("case_open", re.compile(r"\b(open|read|show|pull up|what about|tell me about|details of)\b.*\b(bh[\s-]*\d{4}|case|ticket|next|first|oldest|top)\b|\bnext (one|ticket|case)\b|\bbh[\s-]*\d{4}\b", re.I)),
    ("queue", re.compile(r"\b(queue|inbox|my (cases|tickets|complaints|work)|pending (cases|tickets)|escalations?|tickets?)\b", re.I)),
    ("summary", re.compile(r"\b(how are we doing|summary|at a glance|overview|kpis?|numbers|status of the (team|region)|today'?s (numbers|status)|dashboard|tat|csat|fcr|reopen)\b", re.I)),
]


_KN_RULES: list[tuple[str, re.Pattern]] = [  # Kannada (script and common romanised words)
    ("freeze", re.compile(r"ಫ್ರೀಜ್|ತಡೆ ಹಿಡಿ|block maadi|freeze maadi", re.I)),
    ("resolve", re.compile(r"ಪರಿಹರಿಸ|ಮುಚ್ಚಿ|close maadi|resolve maadi", re.I)),
    ("escalate", re.compile(r"ಮೇಲ(ಕ್ಕೆ|ಧಿಕಾರಿ)|escalate maadi", re.I)),
    ("compare", re.compile(r"ಹೋಲಿಸ|ಹೋಲಿಕೆ|compare maadi", re.I)),
    ("map", re.compile(r"ನಕ್ಷೆ|ಮ್ಯಾಪ್|ಜಿಲ್ಲೆ|ಕರ್ನಾಟಕ|ರಾಜ್ಯ(ದ)? ?(ಎಲ್ಲ|ಪೂರ್ತಿ)|naksha", re.I)),
    ("alerts", re.compile(r"ಅಲರ್ಟ್|ವಂಚನೆ|ಮೋಸ|ಸ್ಕ್ಯಾಮ್", re.I)),
    ("breached", re.compile(r"ತಡವಾ|ಗಡುವು|ಮೀರಿ", re.I)),
    ("ladder", re.compile(r"ಆರ್‌?ಬಿಐ|ombudsman|ಒಂಬುಡ್ಸ್", re.I)),
    ("beat", re.compile(r"ಸೌಂಡ್‌?ಬಾಕ್ಸ್|ಭೇಟಿ|soundbox", re.I)),
    ("case_open", re.compile(r"(ಮುಂದಿನ|ಮೊದಲ|ಹಳೆಯ).*(ಕೇಸ್|ದೂರು|ಟಿಕೆಟ್)|ಕೇಸ್ ತೆರೆ|ತೆರೆಯಿರಿ", re.I)),
    ("queue", re.compile(r"ಕ್ಯೂ|ಇನ್‌?ಬಾಕ್ಸ್|ನನ್ನ (ಕೇಸ್|ದೂರು|ಟಿಕೆಟ್)|ದೂರುಗಳು", re.I)),
    ("summary", re.compile(r"ಸಾರಾಂಶ|ಹೇಗಿದೆ|ಇವತ್ತಿನ|ಡ್ಯಾಶ್‌?ಬೋರ್ಡ್", re.I)),
    ("chart", re.compile(r"ಚಾರ್ಟ್|ಗ್ರಾಫ್|ತಂಡ", re.I)),
]


_DRILL = re.compile(r"\b(tell me|more|deep ?dive|drill|zoom|details?|explain|open|show|break ?down|split|how is|how are|"
                    r"what'?s|status|numbers|figures|data|report|about|for|in)\b", re.I)


_HOME = re.compile(r"\b(main (screen|page|dashboard|view)|home( screen| page)?|go back|take me back|back to (the )?(dashboard|main|home|desk|login|start|my desk)"
                   r"|close (the |this )?(chart|map|graph)|hide (the |this )?(chart|map|graph)|exit (the )?(chart|map)|clear the screen)\b", re.I)


_SCREENS = re.compile(r"\bscreen ?shots?\b|\bscrutiny\b", re.I)
_AUTO_ESC = re.compile(r"\bauto[\s-]*escalat\w*|escalated (automatically|by itself|on (its|their) own)|automatic(ally)? escalat", re.I)


def _rule_intent(text: str) -> Optional[str]:
    if _HOME.search(text):
        return "home"
    if _AUTO_ESC.search(text):
        return "auto_esc"
    if _SCREENS.search(text):
        return "screens"
    # one district named with "tell me more / explain / zoom": its own deep-dive (a tap on the map says exactly this)
    if _DRILL.search(text) and not re.search(r"\b(compare|versus|vs|across|whole|all districts|map)\b|bh-?\d", text, re.I) \
            and len(_district(text, region())) == 1:
        return "district"
    # an action said in English ("schedule a Soundbox swap ...") wins over the Kannada word list, which also
    # carries the English word "soundbox" for the beat
    for name, rx in _RULES:
        if name in WRITE_INTENTS and rx.search(text):
            return name
    for name, rx in _KN_RULES:
        if rx.search(text):
            return name
    for name, rx in _RULES:
        if rx.search(text):
            return name
    return None


def _llm_staff_intent(text: str, role: str, last_say: str = "") -> Optional[str]:
    menu = "; ".join(f"{k}={v}" for k, v in STAFF_INTENTS.items())
    ctx = guard.data_block(f"Meera just said: {last_say}") + "\n" if last_say else ""
    out = get_llm().json(
        f"You route a message from a {ROLES[role].title} at a payments company to exactly one intent. "
        "Understand meaning, not exact words; loose, broken or Hinglish speech is normal. Intents: " + menu +
        "; chat=anything else (questions, advice, explanations). Reply only JSON {\"intent\": name}." + guard.DATA_RULE,
        ctx + "<user>" + guard.for_llm(text) + "</user>", max_tokens=30)
    k = (out or {}).get("intent")
    return k if k in STAFF_INTENTS or k == "chat" else None


# ------------------------------------------------------------------ entity resolution
def _find_case(text: str, views: list[dict], st, pool: Optional[list[dict]] = None) -> Optional[dict]:
    m = CASE_ID.search(text)
    if m:
        cid = f"BH-{m.group(1)}"
        return next((v for v in views if v["id"] == cid), None)
    t = text.lower()
    open_ = [v for v in (pool or views) if v["open"]]
    if re.search(r"\b(next|first|top|oldest|most urgent)\b", t) and open_:
        if "oldest" in t:
            return max(open_, key=lambda v: v["age_days"])
        if "next" in t and st.focus_case:
            ids = [v["id"] for v in open_]
            if st.focus_case in ids and ids.index(st.focus_case) + 1 < len(ids):
                return open_[ids.index(st.focus_case) + 1]
        return open_[0]
    for v in open_:  # by customer or shop name
        for name in (v["customer"], v["business"] or ""):
            first = (name or "").split()[0].lower() if name else ""
            if first and len(first) > 3 and re.search(rf"\b{re.escape(first)}\b", t):
                return v
    if st.focus_case and re.search(r"\b(it|this|that|the case|this case|same)\b", t):
        return next((v for v in views if v["id"] == st.focus_case), None)
    return None


def _find_alert(text: str, st) -> Optional[dict]:
    al = alerts()
    m = ALERT_ID.search(text)
    if m:
        return next((a for a in al if a["id"] == f"AL-{int(m.group(1))}"), None)
    t = text.lower()
    for a in al:
        if a["target"].split("@")[0].lower() in t or a["kind"].lower() in t:
            return a
    if re.search(r"\b(top|first|highest|worst|riskiest)\b", t):
        return next((a for a in al if not a["frozen"]), None)
    if st.followup and st.followup.get("alert"):
        return next((a for a in al if a["id"] == st.followup["alert"]), None)
    return None


def _target_person(text: str) -> Optional[str]:
    key = mentioned_role(text)
    if key and key != "merchant":
        return key
    return None


# ------------------------------------------------------------------ read handlers
def _case_say(v: dict) -> str:
    amt = f" for {_money(v['amount'])}" if v.get("amount") else ""
    clock = {"breached": "It is past the promised time", "due": "It is due within a day",
             "ok": f"{int(max(0, v['sla_hours_left']))} hours left on the promise"}[v["clock"]]
    comp = f" Compensation already owed is {_money(v['comp_accrued'])}." if v["comp_accrued"] else ""
    return (f"{_spoken(v['id'])}: {v['category_label'].lower()}{amt}, from {v['customer']} of {v['business']}, "
            f"open {v['age_days']:.0f} days. {clock}.{comp}")


def h_queue(turn, role: str) -> BrainReply:
    ov = overview(turn.db, role)
    cases = ov.get("cases") or []
    if not cases:
        return _r(turn.st, turn.lang, "queue", "Your queue is clear. Nothing is waiting right now. Shall I show the team's numbers?",
                  ops=[ViewOp(view="queue")], chips=["How are we doing today?"])
    top = cases[:3]
    br = sum(1 for c in cases if c["clock"] == "breached")
    say = (f"You have {len(cases)} open {'case' if len(cases) == 1 else 'cases'}"
           f"{f', {br} past the promise' if br else ''}. Most urgent: " +
           "; ".join(f"{_spoken(c['id'])}, {c['category_label'].lower()} from {c['customer'].split()[0]}" for c in top) +
           ". Shall I open the first one?")
    turn.st.followup = {"yes": "open the first case"}
    return _r(turn.st, turn.lang, "queue", say, ops=[ViewOp(view="queue")],
              chips=["Yes, open the first one", "Show breached tickets", "Show a chart by category"])


def h_case_open(turn, role: str) -> BrainReply:
    views = all_case_views(turn.db)
    v = _find_case(turn.text, views, turn.st, overview(turn.db, role).get("cases"))
    if not v:
        return _r(turn.st, turn.lang, "case_open", "Which case should I open? You can say the number, like B H 1040, or just say the next one.",
                  chips=["Open the next one", "Show my queue"], kind="clarification")
    turn.st.focus_case = v["id"]
    acts = {"l1": "you can assign it, escalate it to L2 or resolve it",
            "l2": "you can resolve it, reject it with a reason, or reassign it",
            "nodal": "you can approve compensation, resolve it or give the final decision",
            "ops": "you can assign it to a desk", "risk": "you can freeze the account involved",
            "field": "you can plan a visit"}.get(role, "")
    say = _case_say(v) + (f" {acts[0].upper()}{acts[1:]}." if acts else "") + " What would you like to do?"
    chips = {"l1": [f"Escalate {v['id']} to L2", f"Resolve {v['id']}", "Open the next one"],
             "l2": [f"Resolve {v['id']}", f"Assign {v['id']} to Rohit", "Open the next one"],
             "nodal": [f"Approve compensation for {v['id']}", f"Resolve {v['id']}", "Open the next one"]}.get(
        role, ["Open the next one", "Show my queue"])
    return _r(turn.st, turn.lang, "case_open", say, ops=[ViewOp(view="case", id=v["id"])], chips=chips)


def h_breached(turn, role: str) -> BrainReply:
    views = [v for v in all_case_views(turn.db) if v["open"]]
    late = [v for v in views if v["clock"] == "breached"]
    due = [v for v in views if v["clock"] == "due"]
    if not late and not due:
        say = "Good news: nothing is past the promise and nothing is due in the next day."
    else:
        say = (f"{len(late)} past the promise and {len(due)} due within a day. " +
               ("Worst first: " + "; ".join(f"{_spoken(v['id'])}, open {v['age_days']:.0f} days" for v in (late + due)[:3]) + ". ")
               + "Shall I open the worst one?")
        turn.st.followup = {"yes": f"open {(late + due)[0]['id']}"}
    cards = [{"type": "tiles", "title": "Promise clock", "items": [
        {"label": "Past promise", "value": len(late), "tone": "bad"}, {"label": "Due in 24 h", "value": len(due), "tone": "warn"},
        {"label": "On track", "value": len(views) - len(late) - len(due), "tone": "ok"}]}]
    return _r(turn.st, turn.lang, "breached", say, ops=[ViewOp(view="queue"), VizOp(title="Promise clock", cards=cards)],
              chips=["Yes, open the worst one", "Show my queue"])


def _kpi_say(ov: dict) -> str:
    parts = []
    for k in ov["kpis"]:
        val = f"{k['unit']}{k['value']:,}" if k["unit"] == "₹" else f"{k['value']}{k['unit'] if k['unit'] in ('%', '/5', ' bps') else ''}"
        parts.append(f"{k['label'].lower()} {val}")
    return ", ".join(parts[:-1]) + f", and {parts[-1]}"


def h_home(turn, role: str) -> BrainReply:
    """'Take me back to the main screen': close any chart and return to this desk's main view."""
    return _r(turn.st, turn.lang, "home", "Sure, back to your main screen.", ops=[ViewOp(view="home")],
              chips=list(ROLES[role].asks[:3]) if role in ROLES else [])


def h_summary(turn, role: str) -> BrainReply:
    ov = overview(turn.db, role)
    say = f"Here is your desk at a glance: {_kpi_say(ov)}."
    cards = [{"type": "tiles", "title": "At a glance", "items": [
        {"label": k["label"], "value": k["value"], "unit": k["unit"], "tone": k["tone"]} for k in ov["kpis"]]}]
    if role == "ops":
        reg = ov["region"]
        worst = reg["teams"][0]
        say += f" The team losing most time is {worst['team']} at {worst['tat']} percent. Shall I show the trend?"
        turn.st.followup = {"yes": "show the TAT trend"}
        cards.append({"type": "bars", "title": "Open by desk", "items": [{"label": k, "value": v} for k, v in reg["by_desk"].items()]})
    else:
        say += " Shall I show the chart?"
        turn.st.followup = {"yes": "show a chart by category"}
    return _r(turn.st, turn.lang, "summary", say, ops=[VizOp(title="At a glance", cards=cards)],
              chips=["Yes, show the chart", "Show on the map", "Top complaint reasons"])


def h_chart(turn, role: str) -> BrainReply:
    t = turn.text.lower()
    reg = region()
    kind = "donut" if re.search(r"donut|pie|share|split", t) else ("line" if re.search(r"line|trend|over time|daily", t) else "bars")
    if re.search(r"tat|trend|adherence|over time|daily", t):
        items = [{"label": p["label"], "value": p["tat"]} for p in reg["trend"]]
        lo = min(reg["trend"], key=lambda p: p["tat"])
        say = (f"Turnaround adherence over two weeks: today {reg['tat_today']} percent. The low point was "
               f"{lo['label']} at {lo['tat']} percent. Shall I show which team is slowest?")
        turn.st.followup = {"yes": "which team is breaching"}
        card = {"type": "line", "title": "TAT adherence · 14 days", "unit": "%", "items": items}
        title = "TAT adherence"
    elif re.search(r"team|breaching|slowest", t):
        items = [{"label": x["team"], "value": x["tat"], "tone": "bad" if x["tat"] < 90 else "ok"} for x in reg["teams"]]
        say = (f"Slowest team is {reg['teams'][0]['team']} at {reg['teams'][0]['tat']} percent, then "
               f"{reg['teams'][1]['team']} at {reg['teams'][1]['tat']}. Best is {reg['teams'][-1]['team']}. "
               "Shall I send them a broadcast?")
        card = {"type": "race", "title": "TAT by team", "unit": "%", "items": items}
        title = "Teams"
    elif re.search(r"scam|fraud type|rising", t) or role == "risk":
        ov = overview(turn.db, "risk")
        items = ov["scam_types"]
        say = (f"Scams stopped this week by type: {items[0]['label']} {items[0]['value']}, "
               f"{items[1]['label']} {items[1]['value']}, and {items[2]['label']} {items[2]['value']}. "
               "Shall I show the open alerts?")
        turn.st.followup = {"yes": "show high risk alerts"}
        card = {"type": kind if kind != "line" else "bars", "title": "Scams stopped · by type", "items": items}
        title = "Scam trends"
    elif re.search(r"desk|level|l1|l2|l3", t):
        items = [{"label": k, "value": v} for k, v in reg["by_desk"].items()]
        say = f"Open by desk: L1 {items[0]['value']}, L2 {items[1]['value']}, and L3 {items[2]['value']}."
        card = {"type": kind, "title": "Open by desk", "items": items}
        title = "By desk"
    elif role == "field" or re.search(r"activation", t):
        items = overview(turn.db, "field")["activations"]
        say = f"Activations this week: best day {max(items, key=lambda x: x['value'])['label']} with {max(x['value'] for x in items)}."
        card = {"type": kind, "title": "Activations · this week", "items": items}
        title = "Activations"
    else:
        items = reg["by_category"]
        say = (f"Top complaint reasons: {items[0]['label']} {items[0]['value']:,}, {items[1]['label']} "
               f"{items[1]['value']:,}, and {items[2]['label']} {items[2]['value']:,}. Shall I put it on the map?")
        turn.st.followup = {"yes": "show on the map"}
        card = {"type": kind, "title": "Open complaints · by reason", "items": items}
        title = "By reason"
    return _r(turn.st, turn.lang, "chart", say, ops=[VizOp(title=title, cards=[card])],
              chips=["Show it as a donut", "Show on the map", "Back to dashboard"])


def _district(text: str, reg: dict) -> list[dict]:
    t = " " + re.sub(r"[^a-z ]+", " ", text.lower()) + " "
    t = t.replace(" bangalore ", " bengaluru ").replace(" mysore ", " mysuru ").replace(" belgaum ", " belagavi ") \
        .replace(" hubli ", " dharwad ").replace(" mangalore ", " dakshina kannada ").replace(" shimoga ", " shivamogga ")
    found = []
    for d in sorted(reg["states"], key=lambda d: -len(d["name"])):
        n = d["name"].lower()
        if f" {n} " in t or (n.startswith("bengaluru") is False and f" {n.split()[0]} " in t and len(n.split()[0]) > 4):
            if d not in found:
                found.append(d)
    if not found:
        # speech often mishears a district ("Balagavi", "Mysore", "Dharvad"): match each word loosely to a district name
        import difflib
        firsts = {d["name"].split()[0].lower(): d for d in reg["states"] if len(d["name"].split()[0]) > 4}
        for w in t.split():
            if len(w) < 5 or w in ("karnataka", "district", "complaints", "grievances", "breakdown"):
                continue
            hit = difflib.get_close_matches(w, list(firsts), n=1, cutoff=0.78)
            if hit and firsts[hit[0]] not in found:
                found.append(firsts[hit[0]])
    if " bengaluru " in t and not any(d["name"].startswith("Bengaluru") for d in found):
        found.insert(0, next(d for d in reg["states"] if d["name"] == "Bengaluru Urban"))
    return found


def h_map(turn, role: str) -> BrainReply:
    reg = region()
    t = turn.text.lower()
    fraud = bool(re.search(r"fraud|scam|freez|saved", t))
    metric = "fraud" if fraud and not re.search(r"grievance|complaint", t) else "open"
    ranked = sorted(reg["states"], key=lambda d: -d[metric])
    top = ranked[:3]
    blr = next(d for d in reg["states"] if d["name"] == "Bengaluru Urban")
    tot_fraud = sum(d["fraud"] for d in reg["states"])
    saved = sum(d["saved"] for d in reg["states"])
    if fraud and metric == "open":
        say = (f"Across Karnataka there are {reg['open']:,} open grievances and {tot_fraud:,} fraud reports. Bengaluru Urban "
               f"alone has {blr['open']:,} of them, about {round(100 * blr['open'] / max(1, reg['open']))} percent, with {blr['fraud']} fraud reports. Next come {ranked[1]['name']} with "
               f"{ranked[1]['open']} and {ranked[2]['name']} with {ranked[2]['open']}. Freezing saved {inr(saved)} for merchants. "
               "Shall I compare Bengaluru Urban with Mysuru?")
    elif metric == "fraud":
        say = (f"{tot_fraud:,} fraud reports across Karnataka. The most are in {top[0]['name']} with {top[0]['fraud']}, "
               f"{top[1]['name']} with {top[1]['fraud']}, and {top[2]['name']} with {top[2]['fraud']}. "
               f"Freezing in time saved {inr(saved)}. Shall I show which scam types are rising?")
    else:
        say = (f"Here are {reg['open']:,} open grievances across Karnataka on the map. The most are in {top[0]['name']} with "
               f"{top[0]['open']}, {top[1]['name']} with {top[1]['open']}, and {top[2]['name']} with {top[2]['open']}. "
               "Shall I compare Bengaluru Urban with Mysuru?")
    turn.st.followup = {"yes": "show scam trends by type" if metric == "fraud" else "compare bengaluru urban with mysuru"}
    label = "Fraud reports" if metric == "fraud" else "Open grievances"
    cards = [{"type": "map", "title": f"{label} · Karnataka", "subtitle": "31 districts · live", "items": [
        {"label": d["name"], "code": d["code"], "col": d["col"], "row": d["row"], "value": d[metric],
         "grievances": d["open"], "fraud": d["fraud"], "breached": d["breached"], "tat": d["tat"]} for d in ranked]},
        {"type": "tiles", "title": "At a glance", "items": [
            {"label": "Open", "value": reg["open"], "tone": "ok"},
            {"label": "Fraud reports", "value": tot_fraud, "tone": "bad"},
            {"label": "TAT today", "value": reg["tat_today"], "unit": "%", "tone": "vio"},
            {"label": "RBI CMS", "value": reg["rbi_cms"], "tone": "warn"}]},
        {"type": "bars", "title": "By level", "items": [{"label": k, "value": v} for k, v in reg["by_desk"].items()]}]
    return _r(turn.st, turn.lang, "map", say, ops=[VizOp(title="Karnataka · on the map", cards=cards)],
              chips=["Compare Bengaluru Urban with Mysuru", "Which scam types are rising this week?",
                     "Which team is breaching the RBI turnaround?", "Back to dashboard"])


def h_district(turn, role: str) -> BrainReply:
    """One district, explained: its share of the state, fraud, the promise clock, what the complaints are about, 14 days."""
    import random
    reg = region()
    d = _district(turn.text, reg)[0]
    share = round(100 * d["open"] / max(1, reg["open"]))
    rng = random.Random(f"{d['code']}{reg['trend'][-1]['date']}")
    weights = [x["value"] * rng.uniform(0.75, 1.25) for x in reg["by_category"]]
    tw = sum(weights) or 1
    cats = sorted(({"label": c["label"], "value": max(1, round(d["open"] * w / tw))} for c, w in zip(reg["by_category"], weights)),
                  key=lambda x: -x["value"])
    k = d["open"] / max(1, reg["open"])
    trend = [{"label": t["label"], "value": max(1, round(t["opened"] * k * rng.uniform(0.85, 1.15)))} for t in reg["trend"]]
    other = "Mysuru" if d["name"] == "Bengaluru Urban" else "Bengaluru Urban"
    say = (f"{d['name']} has {d['open']:,} open grievances, {share} percent of Karnataka, with {d['fraud']} fraud reports "
           f"and {d['breached']} past the promise. Turnaround is {d['tat']} percent, and freezing saved {inr(d['saved'])} there. "
           f"The biggest reason is {cats[0]['label'].lower()}, with {cats[0]['value']}. Shall I compare it with {other}?")
    turn.st.followup = {"yes": f"compare {d['name'].lower()} with {other.lower()}"}
    cards = [{"type": "tiles", "title": f"{d['name']} · at a glance", "items": [
                {"label": "Open grievances", "value": d["open"], "tone": "ok"},
                {"label": "Fraud reports", "value": d["fraud"], "tone": "bad"},
                {"label": "Past the promise", "value": d["breached"], "tone": "warn"},
                {"label": "Turnaround", "value": d["tat"], "unit": "%", "tone": "vio"}]},
             {"type": "donut", "title": "What the complaints are about", "items": cats},
             {"type": "line", "title": "New complaints · last 14 days", "items": trend}]
    return _r(turn.st, turn.lang, "district", say, ops=[VizOp(title=f"{d['name']} · district view", cards=cards)],
              chips=[f"Compare {d['name']} with {other}", "Show fraud across Karnataka on the map", "Which team is breaching the RBI turnaround?",
                     "Back to dashboard"])


def h_compare(turn, role: str) -> BrainReply:
    reg = region()
    ds = _district(turn.text, reg)[:3]
    if len(ds) < 2:
        ds = [next(d for d in reg["states"] if d["name"] == n) for n in ("Bengaluru Urban", "Mysuru")]
    a, b = ds[0], ds[1]
    share = round(100 * a["open"] / max(1, a["open"] + b["open"]))
    say = (f"{a['name']} has {a['open']} open grievances and {a['fraud']} fraud reports, turnaround {a['tat']} percent. "
           f"{b['name']} has {b['open']} grievances and {b['fraud']} fraud reports, turnaround {b['tat']} percent. "
           f"{a['name']} holds {share} percent of the grievances between the two. Shall I show which team is breaching?")
    turn.st.followup = {"yes": "which team is breaching"}
    cards = [{"type": "bars", "title": "Open grievances", "items": [{"label": d["name"], "value": d["open"]} for d in ds]},
             {"type": "bars", "title": "Fraud reports", "items": [{"label": d["name"], "value": d["fraud"], "tone": "bad"} for d in ds]},
             {"type": "tiles", "title": "Turnaround adherence", "items": [
                 {"label": d["name"], "value": d["tat"], "unit": "%", "tone": "ok" if d["tat"] >= 92 else "warn"} for d in ds]}]
    return _r(turn.st, turn.lang, "compare", say, ops=[VizOp(title=f"{a['name']} vs {b['name']}", cards=cards)],
              chips=["Yes, which team is breaching?", "Show fraud across Karnataka on the map", "Back to dashboard"])


def h_ladder(turn, role: str) -> BrainReply:
    ov = overview(turn.db, "nodal")
    lad = ov["ladder"]
    past20 = next(k for k in ov["kpis"] if k["key"] == "past20")["value"]
    owed = next(k for k in ov["kpis"] if k["key"] == "owed")["value"]
    say = (f"On the RBI clock: {lad[0]['value']} under ten days, {lad[1]['value']} between ten and twenty, "
           f"{lad[2]['value']} between twenty and thirty, and {lad[3]['value']} past thirty days, where the customer can go to RBI. "
           f"{past20} {'is' if past20 == 1 else 'are'} past day twenty and compensation owed is {_money(owed)}. Shall I open the oldest?")
    if re.search(r"compensation", turn.text, re.I):
        say = (f"Under the RBI turnaround rule we have paid {_money(ov.get('comp_paid_month', 0))} in compensation this month, "
               f"and {_money(owed)} is owed now on cases past their deadline, at 100 rupees a day each. "
               f"{past20} {'case is' if past20 == 1 else 'cases are'} past day twenty. Shall I open the oldest?")
    turn.st.followup = {"yes": "open the oldest case"}
    cards = [{"type": "bars", "title": "RBI clock · open cases by age", "items": [
        {"label": x["label"], "value": x["value"], "tone": t} for x, t in zip(lad, ("ok", "info", "warn", "bad"))]}]
    return _r(turn.st, turn.lang, "ladder", say, ops=[ViewOp(view="ladder"), VizOp(title="RBI clock", cards=cards)],
              chips=["Yes, open the oldest", "Compensation owed this month", "Show on the map"])


def h_screens(turn, role: str) -> BrainReply:
    from .. import screens
    waiting = [v for v in screens.queue(turn.db) if v["status"] == "in_review"]
    if not waiting:
        say = "No screenshots are waiting. The scrutiny desk is clear."
    else:
        w = waiting[-1]  # oldest first
        amt = (f"{w['amount']:,.0f} rupee" + ("" if w["amount"] == 1 else "s")) if w["amount"] else "an amount we could not read"
        say = (f"{len(waiting)} screenshot{'s are' if len(waiting) != 1 else ' is'} waiting for review. Oldest: "
               f"{w['id']} from {w['merchant']}, {amt}" + (f" paid by {w['payer']}" if w.get("payer") else "") +
               (f", ticket {_spoken(w['case_id'])}" if w.get("case_id") else "") +
               ". Open the scrutiny panel, check the reference with the bank, and mark it genuine, or fake to report "
               "it on 1930 and freeze the payer. The merchant hears the result right away.")
    return _r(turn.st, turn.lang, "screens", say, chips=["Show high-risk alerts", "Which scam types are rising this week?"])


def h_auto_esc(turn, role: str) -> BrainReply:
    from ..escalation import live, state_view
    v = state_view(turn.db)
    lv = {x["label"]: x["value"] for x in v["by_level"]}
    mine = live(turn.db, 3)
    say = (f"In the last 14 days, {v['total']} complaints were auto-escalated because a deadline was missed: "
           f"{lv['To Grievance Redressal Officer']} to the Grievance Redressal Officer, {lv['To Nodal Officer']} to the "
           f"Nodal Officer, and {lv['To RBI Ombudsman']} reached the RBI Ombudsman stage. "
           f"The most come from {v['by_desk'][0]['label']}.")
    if mine:
        say += f" On our desks right now, {_spoken(mine[0]['case_id'])} moved to the {mine[0]['to']}."
    say += " Shall I show the teams breaching the turnaround?"
    turn.st.followup = {"yes": "Which team is breaching the RBI turnaround, and by how much?"}
    cards = [{"type": "tiles", "title": "Auto-escalation · last 14 days", "items": [
                 {"label": "Auto-escalated", "value": v["total"], "tone": "bad"},
                 {"label": "To Nodal Officer", "value": lv["To Nodal Officer"], "tone": "warn"},
                 {"label": "Reached RBI Ombudsman", "value": lv["To RBI Ombudsman"], "tone": "bad"}]},
             {"type": "bars", "title": "Auto-escalated · by level", "items": [
                 {"label": x["label"], "value": x["value"], "tone": t} for x, t in zip(v["by_level"], ("info", "warn", "bad"))]},
             {"type": "line", "title": "Auto-escalations per day · 14 days", "items": v["trend"]},
             {"type": "bars", "title": "Where deadlines are missed · by desk", "items": [
                 {"label": x["label"], "value": x["value"], "tone": "warn"} for x in v["by_desk"]]}]
    return _r(turn.st, turn.lang, "auto_esc", say, ops=[VizOp(title="Auto-escalation", cards=cards)],
              chips=["Yes, show the teams", "Show the RBI clock", "Top complaint reasons"])


def h_alerts(turn, role: str) -> BrainReply:
    al = [a for a in alerts() if not a["frozen"]]
    if not al:
        return _r(turn.st, turn.lang, "alerts", "All alerts are handled. Nothing open right now.", ops=[ViewOp(view="alerts")])
    a = al[0]
    say = (f"{len(al)} open alerts. Highest is {_spoken(a['id'])}, {a['kind'].lower()} in {a['city']}, risk score {a['score']}: "
           f"{a['detail']}. Shall I freeze it?")
    turn.st.followup = {"yes": f"freeze alert {a['id']}", "alert": a["id"]}
    cards = [{"type": "race", "title": "Open alerts · risk score", "items": [
        {"label": f"{x['id']} {x['kind']}", "value": x["score"], "tone": x["tone"]} for x in al[:6]]}]
    return _r(turn.st, turn.lang, "alerts", say, ops=[ViewOp(view="alerts"), VizOp(title="Fraud alerts", cards=cards)],
              chips=[f"Yes, freeze {a['id']}", "Scam trends by type", "Fraud loss this week"])


def h_beat(turn, role: str) -> BrainReply:
    b = beat()
    t = turn.text.lower()
    if re.search(r"offline|soundbox|device", t):
        off = [m for m in b if m["soundbox"] in ("offline", "low_battery")]
        say = (f"{len(off)} Soundboxes need attention: " + "; ".join(
            f"{m['shop']} in {m['area']}, {'offline' if m['soundbox'] == 'offline' else 'low battery'}" for m in off[:3]) +
               f". Shall I schedule a swap for {off[0]['shop']}?") if off else "All Soundboxes on your beat are online."
        if off:
            turn.st.followup = {"yes": f"schedule a soundbox swap for {off[0]['shop']}"}
    elif re.search(r"loan|eligible", t):
        el = [m for m in b if m["loan_eligible"]]
        say = f"{len(el)} merchants are loan eligible: " + ", ".join(m["shop"] for m in el[:4]) + ". Want to plan visits?"
    elif re.search(r"emi|overdue|collection", t):
        od = [m for m in b if m["emi_overdue"]]
        say = ("Overdue EMIs: " + "; ".join(f"{m['shop']}, {m['emi_overdue']} instalment{'s' if m['emi_overdue'] > 1 else ''}" for m in od) +
               ". Go gently; I can share a simple repayment plan script.") if od else "No overdue EMIs on your beat."
    else:
        due = sorted(b, key=lambda m: -m["days_since_visit"])[:3]
        say = "Today's visits, longest gap first: " + "; ".join(f"{m['shop']} in {m['area']}, last visit {m['days_since_visit']} days ago" for m in due) + "."
    return _r(turn.st, turn.lang, "beat", say, ops=[ViewOp(view="beat")],
              chips=["Which Soundboxes are offline?", "Which merchants are loan eligible?", "Overdue EMI list"])


# ------------------------------------------------------------------ writes: read back first
def _gate(turn, role: str, action: str) -> Optional[BrainReply]:
    desks = ACTION_DESKS.get(action, ())
    if role in desks:
        return None
    prefer = {"resolve": "l2", "reject": "l2", "assign": "l2", "escalate": "l1", "compensate": "nodal",
              "freeze": "risk", "unfreeze": "risk", "swap": "field", "visit": "field", "broadcast": "ops"}
    best = prefer.get(action) if prefer.get(action) in desks else (desks[0] if desks else "l2")
    r = ROLES[best]
    say = (f"Your desk cannot {action} that. It belongs to the {r.title.split(',')[0]} desk. "
           f"Shall I switch you to the {r.title.split(',')[0]} desk?")
    turn.st.followup = {"switch": best}
    audit.record(turn.db, actor=turn.user.id, action="role.denied", entity="action", entity_id=action,
                 details={"role": role, "needs": list(desks)}, request_id=turn.request_id)
    return _r(turn.st, turn.lang, "role.denied", say, chips=[f"Yes, switch to {r.title.split(',')[0]}", "No, stay here"],
              kind="refusal")


def _ask(turn, intent: str, question: str, pa: dict[str, Any]) -> BrainReply:
    pa.update({"type": "staff", "action": intent, "question": question})
    turn.st.pending_action = pa
    turn.st.followup = None
    return _r(turn.st, turn.lang, intent, question, ops=[ConfirmOp(question=question)],
              chips=["Yes, do it", "No, cancel"])


def h_write(turn, role: str, intent: str) -> BrainReply:
    denied = _gate(turn, role, _ACTION_FOR[intent])
    if denied:
        return denied
    t = turn.text
    if intent in {"freeze", "unfreeze"}:
        a = _find_alert(t, turn.st)
        if not a:
            return _r(turn.st, turn.lang, intent, "Which alert? Say the alert number, like A L 1, or say the top one.",
                      chips=["Freeze the top one", "Show high-risk alerts"], kind="clarification")
        if intent == "freeze" and a["frozen"]:
            return _r(turn.st, turn.lang, intent, f"{_spoken(a['id'])} is already frozen.")
        verb = "Freeze" if intent == "freeze" else "Release"
        q = (f"{verb} {a['target']} from alert {_spoken(a['id'])}, {a['kind'].lower()} in {a['city']}? "
             f"{'Payments to it will be held and a cyber-crime report filed.' if intent == 'freeze' else 'Payments will flow again.'} Shall I go ahead?")
        return _ask(turn, intent, q, {"alert": a["id"]})
    if intent == "swap":
        b = beat()
        m = next((x for x in b if x["shop"].split()[0].lower() in t.lower()), None) or next(
            (x for x in b if x["soundbox"] == "offline"), None)
        if not m:
            return _r(turn.st, turn.lang, intent, "All devices look fine. Which shop needs a swap?", kind="clarification")
        q = f"Schedule a Soundbox swap for {m['shop']} in {m['area']}, for tomorrow morning? Shall I?"
        return _ask(turn, intent, q, {"merchant": m["id"], "shop": m["shop"]})
    if intent == "visit":
        b = beat()
        m = next((x for x in b if x["shop"].split()[0].lower() in t.lower()), None)
        if not m:
            return _r(turn.st, turn.lang, intent, "Which shop did you visit?", kind="clarification",
                      chips=[f"Mark visit done for {x['shop']}" for x in b[:2]])
        return _ask(turn, intent, f"Mark today's visit done at {m['shop']}? Shall I?", {"merchant": m["id"], "shop": m["shop"]})
    if intent == "broadcast":
        about = re.search(r"\babout (the )?(.{4,120})$", t, re.I)
        if re.search(r"\b(saying|that|:)", t):
            msg = re.sub(r"^.*?\b(saying|that|:)\s*", "", t, count=1, flags=re.I)
        elif about:
            msg = f"Alert: {about.group(2).rstrip('.?!')}. Warn merchants and do not share any OTP or PIN."
        else:  # never invent the message: ask what to send
            return _r(turn.st, turn.lang, intent, "What should the message say? For example: send a broadcast saying "
                      "fake KYC calls are rising in Belagavi, do not share any OTP.", kind="clarification",
                      chips=["Send a broadcast to all teams about the KYC scam"])
        return _ask(turn, intent, f"Send this to all teams: \"{msg}\"? Shall I?", {"message": msg[:200]})
    # case actions
    views = all_case_views(turn.db)
    v = _find_case(t, views, turn.st)
    if not v:
        return _r(turn.st, turn.lang, intent, "Which case? Say the number, like B H 1040.", kind="clarification",
                  chips=["Show my queue"])
    if not v["open"]:
        return _r(turn.st, turn.lang, intent, f"{_spoken(v['id'])} is already {v['status']}. Nothing to change.")
    turn.st.focus_case = v["id"]
    if intent == "assign":
        who = _target_person(t) or ("l2" if role == "l1" else "l1")
        r = ROLES[who]
        return _ask(turn, intent, f"Assign {_spoken(v['id'])} to {r.person}, {r.title}? Shall I?",
                    {"case": v["id"], "to": r.user_id, "to_name": r.person})
    if intent == "escalate":
        who = _target_person(t) or ("l2" if role == "l1" else "nodal")
        if who not in ("l2", "nodal"):
            who = "nodal"
        r = ROLES[who]
        return _ask(turn, intent, f"Escalate {_spoken(v['id'])} to {r.person}, {r.title}, with a note of what was tried? Shall I?",
                    {"case": v["id"], "to": r.user_id, "to_name": r.person})
    if intent == "resolve":
        note = "Money reversed to the customer's account." if v["category"] in ("failed_debit", "refund", "pending_receipt") \
            else "Issue fixed and explained to the customer."
        comp = f" plus {_money(v['comp_accrued'])} compensation" if v["comp_accrued"] else ""
        return _ask(turn, intent, f"Resolve {_spoken(v['id'])} for {v['customer']}: {note[:-1]}{comp}. "
                                  f"She will be told in her language. Shall I go ahead?",
                    {"case": v["id"], "resolution": note + (f" Compensation {_money(v['comp_accrued'])} credited." if comp else "")})
    if intent == "reject":
        reason = re.sub(r"^.*?\b(because|reason|as|since)\b\s*", "", t, count=1, flags=re.I) if re.search(
            r"\b(because|reason|since)\b", t, re.I) else "the transaction was completed successfully"
        return _ask(turn, intent, f"Reject {_spoken(v['id'])} because {reason}? It goes to the internal ombudsman "
                                  "for review, and the customer is told about RBI. Shall I?",
                    {"case": v["id"], "reason": reason[:200]})
    if intent == "compensate":
        amt = v["comp_accrued"] or 100.0
        return _ask(turn, intent, f"Approve {_money(amt)} compensation on {_spoken(v['id'])} under the RBI turnaround rule, "
                                  f"credited to {v['customer']}? Shall I?", {"case": v["id"], "amount": amt})
    return _r(turn.st, turn.lang, intent, "Okay.")


def _agent(turn) -> UserRow:
    return turn.user if turn.user.role == "agent" else turn.db.get(UserRow, "a_priya")


def execute(turn, pa: dict[str, Any]) -> BrainReply:
    act = pa["action"]
    db = turn.db
    ops: list = [ConfirmOp(clear=True)]
    try:
        if act in {"freeze", "unfreeze"}:
            (STATE["frozen"].add if act == "freeze" else STATE["frozen"].discard)(pa["alert"])
            say = (f"Done. {_spoken(pa['alert'])} is frozen and the cyber-crime report is filed. Shall I show the next alert?"
                   if act == "freeze" else f"Done. {_spoken(pa['alert'])} is released.")
            if act == "freeze":
                turn.st.followup = {"yes": "show high risk alerts"}
            ops.append(ToastOp(title=f"{pa['alert']} {'frozen' if act == 'freeze' else 'released'}", tone="ok"))
            ops.append(ViewOp(view="alerts"))
            entity, eid = "alert", pa["alert"]
        elif act == "swap":
            STATE["swaps"].append({"merchant_id": pa["merchant"], "when": "tomorrow 10 am"})
            say = f"Done. Soundbox swap booked for {pa['shop']}, tomorrow at ten. The merchant gets a voice message."
            ops.append(ToastOp(title="Swap scheduled", message=pa["shop"], tone="ok"))
            ops.append(ViewOp(view="beat"))
            entity, eid = "merchant", pa["merchant"]
        elif act == "visit":
            STATE["visits_done"].add(pa["merchant"])
            say = f"Visit at {pa['shop']} marked done."
            ops.append(ToastOp(title="Visit logged", message=pa["shop"], tone="ok"))
            entity, eid = "merchant", pa["merchant"]
        elif act == "broadcast":
            STATE["broadcasts"].append(pa["message"])
            hub.publish("broadcast", {"message": pa["message"], "from": turn.user.name})
            say = "Sent to all teams."
            ops.append(ToastOp(title="Broadcast sent", message=pa["message"], tone="ok"))
            entity, eid = "broadcast", None
        else:
            c = db.get(CaseRow, pa["case"])
            if not c:
                raise AppError(404, "not_found", "That case is no longer there.")
            ag = _agent(turn)
            if act in {"assign", "escalate"}:
                agent_update_case(db, ag, c, status=None, note=("Escalated" if act == "escalate" else "Assigned") +
                                  f" by {turn.user.name} to {pa['to_name']}", resolution=None, assigned_to=pa["to"],
                                  request_id=turn.request_id)
                say = f"Done. {_spoken(c.id)} is now with {pa['to_name']}. They can see it on their desk right now."
            elif act == "resolve":
                if c.status in {"submitted", "verified"}:
                    agent_update_case(db, ag, c, status="in_review", note=None, resolution=None, assigned_to=None,
                                      request_id=turn.request_id)
                agent_update_case(db, ag, c, status="resolved", note=None, resolution=pa["resolution"], assigned_to=None,
                                  request_id=turn.request_id)
                say = f"Done. {_spoken(c.id)} is resolved, and the customer has been told. Shall I open the next one?"
                turn.st.followup = {"yes": "open the next case"}
            elif act == "reject":
                agent_update_case(db, ag, c, status="rejected", note=None,
                                  resolution=f"Rejected: {pa['reason']}. Sent to the internal ombudsman for review.",
                                  assigned_to=None, request_id=turn.request_id)
                say = f"Done. {_spoken(c.id)} is rejected and sent to the internal ombudsman for review."
            else:  # compensate
                agent_update_case(db, ag, c, status=None, note=f"Compensation {_money(pa['amount'])} approved by "
                                  f"{turn.user.name} under the RBI turnaround rule.", resolution=None, assigned_to=None,
                                  request_id=turn.request_id)
                say = f"Done. {_money(pa['amount'])} compensation approved on {_spoken(c.id)}."
            ops.append(ToastOp(title=f"{c.id} updated", message=say.replace("Done. ", ""), tone="ok"))
            ops.append(ViewOp(view="case", id=c.id))
            entity, eid = "case", c.id
        audit.record(db, actor=turn.user.id, action=f"staff.{act}", entity=entity, entity_id=eid,
                     details={k: v for k, v in pa.items() if k not in ("question",)}, request_id=turn.request_id)
        hub.publish("metrics.changed", {"reason": f"staff.{act}"})
        from ..events import feed
        feed(f"{turn.user.name.split()[0]}: " + say.replace("Done. ", "").split(". Shall")[0], "ok" if act != "reject" else "bad",
             pa.get("case"), turn.user.name)
    except AppError as e:
        say = f"I could not do that: {e.message}"
        ops = [ConfirmOp(clear=True), ToastOp(title="Not changed", message=e.message, tone="warn")]
    turn.st.pending_action = None
    asks = list(ROLES[role_for_user(turn.user.id)].asks)
    return _r(turn.st, turn.lang, f"done.{act}", say, ops=ops, chips=(["Open the next one"] if "case" in pa else []) + asks[:2])


# ------------------------------------------------------------------ open conversation
_STAFF_SYS = (
    "You are Meera, the voice assistant inside Paytm Satark's operations console. You are talking to {person} desk "
    "({title}); address them by their role, never by a personal name. Staff desks work in English: if asked to speak Kannada or another language (speech may mishear Kannada as Kerala), say in one friendly line that staff desks work in English and Kannada is available on the Merchant desk, then offer to continue. "
    "Write for the ear, because every word is spoken aloud: short complete sentences, each ending with a full stop or a question mark; a comma wherever a person would naturally take a breath; amounts as '2,000 rupees'; no brackets, slashes, colons, semicolons, bullet points, abbreviations or emojis. Speak like a sharp, warm Indian colleague: 1-3 short spoken sentences (max 50 words), no lists, no markdown. "
    "Answer any question, including how grievance rules work (L1 2 business days, L2, nodal officer, internal ombudsman by day 20, "
    "final reply by day 30, then RBI CMS; failed UPI credit reversal T+1 then Rs 100 per day). Use only the facts given "
    "for numbers. End with one specific, useful follow-up question that this desk can act on. Never name any AI model "
    "or vendor; you are an AI assistant, not a person. Answer ONLY what was asked; never recite figures that were not asked "
    "for. If the words sound like people talking to each other near the microphone (fragments, not addressed to you), "
    "reply with exactly: 'Sorry, were you talking to me?'" + guard.DATA_RULE.replace("{", "{{").replace("}", "}}"))


def h_chat(turn, role: str, context: str = "") -> BrainReply:
    r = ROLES[role]
    ov = overview(turn.db, role)
    facts = "; ".join(f"{k['label']}: {k['value']}{k['unit']}" for k in ov["kpis"])
    out = get_llm().chat([{"role": "system", "content": _STAFF_SYS.format(person=f"the {r.title.split(',')[0]}", title=r.title)},
                          {"role": "user", "content": guard.data_block(f"Desk facts: {facts} {context}".strip())
                           + "\n<user>" + guard.for_llm(turn.text) + "</user>"}],
                         max_tokens=160, timeout=12.0)
    if out:  # guardrail: no vendor names, no PIN/OTP asks, no Hindi script, no figures the facts do not hold
        out, codes = guard.check_reply(out, allowed=f"{facts} {context} {turn.text} {_STAFF_SYS}")
        for code in codes:
            guard.log(turn.db, actor=turn.user.id, code=code, text=turn.text, request_id=turn.request_id)
    if not out:
        say = f"I am with you. I can read your queue, open a case, show a chart or the map. What should we do first?"
        return _r(turn.st, turn.lang, "chat", say, chips=list(r.asks), kind="smalltalk")
    return _r(turn.st, turn.lang, "chat", out, chips=list(r.asks), kind="smalltalk", ai=True)


READ: dict[str, Callable] = {"home": h_home, "district": h_district, "compare": h_compare, "queue": h_queue, "case_open": h_case_open, "breached": h_breached, "summary": h_summary,
                             "chart": h_chart, "map": h_map, "ladder": h_ladder, "auto_esc": h_auto_esc, "screens": h_screens, "alerts": h_alerts, "beat": h_beat}


def _kannada(reply: BrainReply) -> BrainReply:
    out = get_llm().chat([{"role": "system", "content": "Translate to natural spoken Kannada (Kannada script). Keep case ids, "
                           "numbers, rupee amounts and names as they are. Reply with the translation only."},
                          {"role": "user", "content": reply.say}], max_tokens=300, timeout=10.0)
    if out:
        reply.display = out.strip()
        if reply.data:
            reply.data.display = reply.display
    return reply


def handle_staff(turn, role: str) -> BrainReply:
    reply = _handle_staff(turn, role)
    # Staff desks answer in English: the model's Kannada flipped meanings in tests (19 Dec 2026), and the
    # Paytm team works in English. Kannada role words and commands are still understood.
    return reply


def _handle_staff(turn, role: str) -> BrainReply:
    st = turn.st
    text = turn.text
    pa = st.pending_action
    if pa and pa.get("type") == "staff":
        if YES.search(text) and not NO.search(text):
            return execute(turn, pa)
        if NO.search(text):
            st.pending_action = None
            return _r(st, turn.lang, "confirm.no", "Okay, I have not done it. Nothing was changed.",
                      ops=[ConfirmOp(clear=True)], chips=["Show my queue", "How are we doing today?"])
        st.pending_action = None  # moved on: never act on a stale confirmation
    fu = st.followup
    if fu and re.match(r"^\s*(yes|yeah|yep|sure|ok|okay|haan|ha|please|go ahead|do it)\b", text, re.I):
        st.followup = None
        if fu.get("switch"):
            return switch_reply(turn, fu["switch"])
        if fu.get("yes"):
            turn.text = text = fu["yes"]
    elif fu and re.match(r"^\s*(no|nope|nahi|not now|stay)\b", text, re.I):
        st.followup = None
        return _r(st, turn.lang, "followup", "Sure. What would you like instead?", chips=list(ROLES[role].asks))
    intent = _rule_intent(text)
    ai = False
    if not intent or (intent in ("queue", "summary") and len(text.split()) > 6):
        got = _llm_staff_intent(text, role, st.last_say)
        if got:
            intent, ai = got, True
    if intent in READ:
        reply = READ[intent](turn, role)
    elif intent in WRITE_INTENTS:
        reply = h_write(turn, role, intent)
    else:
        reply = h_chat(turn, role)
    if ai and reply.data:
        reply.data.ai_used = True
    return reply
