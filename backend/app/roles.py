"""Role registry for the Satark operations console.

WHY: one closed list of desks, modelled on the public grievance ladder of Indian payment apps
(Level 1 support -> Level 2 customer resolution -> grievance / principal nodal officer with the
internal-ombudsman clock -> RBI CMS), plus the risk, field and regional-ops teams that keep it running.
Every switch, permission check and greeting reads from here, so the brain, the API and the UI agree.
People and figures come from the seeded data set.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Optional


@dataclass(frozen=True)
class Role:
    key: str
    user_id: str
    person: str
    initials: str
    title: str
    level: str          # short badge shown in the UI
    scope: str          # what this desk sees
    color: str          # accent used by the portal transition
    greeting: str
    aliases: tuple[str, ...]
    can: tuple[str, ...] = field(default_factory=tuple)   # write actions this desk may perform
    asks: tuple[str, ...] = field(default_factory=tuple)  # example questions (chips + teaching)


ROLES: dict[str, Role] = {r.key: r for r in [
    Role("merchant", "u_lakshmi", "Rekha Shetty", "RS", "Merchant", "Merchant",
         "Her own shop: payments, complaints, safety", "#22d3ee",
         ("Hello Rekha! I look after your shop's money and your complaints. You can ask me how much you earned "
          "today, how much you can safely spend, whether a customer's payment really came in, or why a payment "
          "failed. Read me any message and I will tell you if it is a scam. I can raise a complaint for you, "
          "tell you its status and your rights under the RBI deadline, update your savings goal, and explain a "
          "loan EMI or your insurance in simple words. What would you like to check?"),
         ("merchant", "customer", "shop", "shopkeeper", "rekha", "citizen", "citizens", "citizen view", "citizens view", "public", "seller", "dukaan", "kirana",
          "my shop", "consumer")),
    Role("l1", "s_rohit", "Rohit Sharma", "CC", "Customer Care Officer", "L1",
         "Assigned queue, customer view with masked details", "#38bdf8",
         ("Hello, Customer Care Officer. You are the first desk a complaint reaches: reply in two hours, fix in "
          "two business days. You can ask me to read your queue, most urgent first, open the next ticket or any "
          "ticket by its number, or list tickets about to miss the two-day promise. You can also see today's "
          "numbers, a chart, or the Karnataka map. You can assign a ticket, escalate it to the Grievance "
          "Redressal Officer, resolve it, or add a note. I read every action back and wait for your yes. What "
          "would you like to start with?"),
         ("l1", "level 1", "level one", "first level", "support", "support agent", "associate", "agent", "call centre",
          "call center", "customer care", "customer care executive", "customer care officer", "care officer", "care executive", "help and support", "24x7", "helpdesk", "help desk", "frontline", "front line", "rohit", "support desk", "l1 desk"),
         can=("assign", "escalate", "resolve", "note"),
         asks=("Read my queue, most urgent first", "Which tickets will miss the two-day promise today?",
               "Open the next ticket and tell me what the customer needs", "Escalate BH-1040 to L2 with a note")),
    Role("l2", "a_priya", "Priya Nair", "GR", "Grievance Redressal Officer", "L2",
         "District escalations, refund and reversal approvals", "#34d399",
         ("Hello, Grievance Redressal Officer. Escalated complaints come to you, oldest first, with the RBI "
          "clock on each one. You can ask me for tickets past the promise and the compensation they are "
          "costing, failed payments that must be reversed by T plus one, any case by its number, or a chart or "
          "district map of complaints. You can approve a refund, resolve or reject a complaint, reassign it, "
          "escalate it to the Nodal Officer, or add a note. What would you like to start with?"),
         ("l2", "level 2", "level two", "second level", "escalation", "escalations", "resolution team",
          "customer resolution", "resolution officer", "grievance redressal officer", "gro", "redressal officer", "priya", "trust and safety", "trust & safety", "supervisor",
          "team lead support"),
         can=("assign", "escalate", "resolve", "reject", "note", "refund"),
         asks=("Show tickets past the promise and how much compensation they are costing",
               "Which escalations are failed payments that RBI says must be reversed by T plus one?",
               "Resolve BH-1039 and tell the customer in her language", "What is our reopen rate this week?")),
    Role("nodal", "s_neha", "Neha Kulkarni", "NO", "Nodal Officer", "L3",
         "All escalations, internal-ombudsman clock, RBI CMS complaints, compensation", "#f59e0b",
         ("Hello, Nodal Officer. You are the last stop before the RBI Ombudsman. You can ask me which cases are "
          "past day twenty and going to the internal ombudsman, which are near the day thirty final reply, how "
          "many RBI CMS complaints are open, and how much compensation we owe under the RBI turnaround rules. "
          "You can open the oldest case, see the RBI clock as a chart, or complaints by district on the map. "
          "You can approve compensation, resolve or reject a complaint, reassign it, or add a note. What would "
          "you like to start with?"),
         ("nodal", "nodal officer", "principal nodal", "pno", "l3", "level 3", "level three", "third level",
          "ombudsman", "internal ombudsman", "compliance", "regulator", "rbi desk",
          "neha", "principal nodal officer", "pno desk"),
         can=("resolve", "reject", "compensate", "note", "assign"),
         asks=("How many cases are past day 20 and at risk of going to the RBI Ombudsman?",
               "How much compensation do we owe under the RBI turnaround rule this month?",
               "Open the oldest case and tell me what the internal ombudsman will look at",
               "Approve compensation for BH-1034")),
    Role("risk", "s_arjun", "Arjun Mehta", "FP", "Fraud Prevention Officer", "Risk",
         "Fraud alerts, suspicious VPAs, settlement holds, cyber-crime reports", "#f43f5e",
         ("Hello, Fraud Prevention Officer. You watch fraud against merchants across Karnataka. You can ask me "
          "for today's high-risk alerts, suspicious UPI ids, which scam types are rising and where, how much "
          "money our freezes saved, or fraud by district on the map. You can freeze or unfreeze a UPI id, or "
          "add a note. I read back every freeze and wait for your yes. What would you like to start with?"),
         ("risk", "fraud", "fraud analyst", "risk analyst", "analyst", "fraud desk", "risk desk", "fraud team",
          "investigation", "fraud prevention", "fraud prevention officer", "fraud officer", "investigator", "arjun", "frm", "aml"),
         can=("freeze", "unfreeze", "hold", "note"),
         asks=("Show high-risk alerts targeting small merchants in Karnataka today",
               "Which scam types are rising this week, and where?", "Freeze the top alert and file the cyber-crime report",
               "How much money did our freezes save this week?")),
    Role("field", "s_sunil", "Sunil Yadav", "FO", "Field Officer", "Field",
         "Merchants on the beat, Soundbox health, visits, onboarding, collections", "#a78bfa",
         ("Hello, Field Officer. You look after the merchants on your beat. You can ask me to plan today's "
          "visits, longest gap first, list Soundboxes that are offline, or find merchants eligible for a loan "
          "and those with an overdue EMI. You can also see your area on the map. You can schedule a Soundbox "
          "swap, mark a visit done, or add a note. What would you like to start with?"),
         ("field", "field sales", "sales", "on ground", "ground team", "beat", "team lead", "team leader", "field sales team leader", "field officer", "tl", "soundbox team",
          "onboarding", "relationship", "relationship manager", "rm", "sunil", "field executive", "fse"),
         can=("visit", "swap", "note"),
         asks=("Plan today's visits, longest gap first", "Which Soundboxes on my beat are offline?",
               "Which merchants are eligible for a loan, and who has an overdue EMI?",
               "Schedule a Soundbox swap for Farida Tailoring")),
    Role("ops", "s_vikram", "Vikram Hegde", "CS", "Chief Secretary", "Head",
         "Whole state: complaints, fraud, money saved, TAT adherence, teams, districts", "#0f766e",
         ("Hello, Chief Secretary. You see the whole of Karnataka. You can ask how we are doing today, show "
          "complaints or fraud across the state on the map, break down any district, compare two districts, see "
          "which team is breaching the RBI turnaround, which scams are rising, and how much money we saved. You "
          "can open any desk's queue, assign a case, or send a broadcast to every team. What would you like to "
          "start with?"),
         ("ops", "state head", "state head karnataka", "zonal head", "general manager", "gm", "operations", "ops head", "operations head", "head", "regional head", "regional manager", "manager",
          "management", "leadership", "boss", "director", "chief", "chief secretary", "cxo", "ceo", "coo", "vp",
          "senior management", "command", "command centre", "command center", "vikram", "admin", "administrator"),
         can=("broadcast", "assign", "note"),
         asks=("Show me fraud and grievances across Bengaluru and the whole of Karnataka",
               "Compare Bengaluru Urban with Mysuru on complaints, fraud and turnaround",
               "Which district has the most scam reports, and how much money did freezing save?",
               "Which team is breaching the RBI turnaround, and by how much?")),
]}

# more example asks, so the chips cover everything the greeting says this desk can do
_MORE_ASKS: dict[str, tuple[str, ...]] = {
    "merchant": ("How much did I earn today?", "How much can I safely spend today?", "Any failed payments?",
                 "What is the status of my complaint?", "How is my savings goal?", "Explain this loan EMI to me in very simple words"),
    "l1": ("How are we doing today?", "Show complaints across Karnataka on the map", "Show complaints by category as a chart"),
    "l2": ("Show the RBI clock as a chart", "Show complaints by district on the map", "Open the oldest escalation"),
    "nodal": ("Show my queue", "Show the RBI clock as a chart", "Show complaints by district on the map", "Open the next case"),
    "risk": ("Show fraud across Karnataka on the map", "Show scam types as a chart", "Tell me more about Belagavi"),
    "field": ("Show merchants on my beat on the map", "How are we doing today?"),
    "ops": ("How are we doing today?", "Tell me more about Belagavi", "Show the RBI clock as a chart",
            "Send a broadcast to all teams about the KYC scam"),
}
from dataclasses import replace as _replace  # noqa: E402
ROLES = {k: _replace(r, asks=tuple(dict.fromkeys(r.asks + _MORE_ASKS.get(k, ())))) for k, r in ROLES.items()}

STAFF_IDS = {r.user_id: r.key for r in ROLES.values() if r.key != "merchant"}
ROLE_BY_USER = {r.user_id: r.key for r in ROLES.values()}

# Staff people, created on start-up if missing (never resets data).
STAFF_USERS = [dict(id=r.user_id, role="agent", name=r.person, business=r.title, city="Bengaluru", lang="en",
                    avatar_initials=r.initials) for r in ROLES.values() if r.key not in ("merchant", "l2")]

# Which write actions belong to which desks (the role gate).
ACTION_DESKS: dict[str, tuple[str, ...]] = {}
for _r in ROLES.values():
    for _a in _r.can:
        ACTION_DESKS.setdefault(_a, tuple())
        ACTION_DESKS[_a] = ACTION_DESKS[_a] + (_r.key,)


def role_for_user(user_id: str) -> str:
    return ROLE_BY_USER.get(user_id, "merchant")


# ------------------------------------------------------------------ loose role switching
_SWITCH_VERB = re.compile(
    r"\b(switch|change|log ?in|login|sign ?in|signin|become|act as|view as|take me|go to|goto|go back to|jump|"
    r"move to|move me|log me|put me|bring up|let me be|i am the|i'm the|as the|as a|as an)\b|ಬದಲಾಯಿಸಿ|ಗೆ ಹೋಗಿ|ಲಾಗಿನ್|ತೆರೆಯಿರಿ|ಹೋಗೋಣ", re.I)
_PLACE_WORD = re.compile(
    r"\b(page|portal|login|desk|view|dashboard|mode|console|profile|seat|role|workspace|panel|"
    r"perspective)\b|ಪುಟ|ಡ್ಯಾಶ್‌?ಬೋರ್ಡ್|ಡೆಸ್ಕ್", re.I)
_FILLER = re.compile(r"\b(the|a|an|please|now|ok|okay|meera|hey|to|me|my|of|go|open|show)\b", re.I)
_QUESTION_ABOUT = re.compile(r"^\s*(who|what|why|when|where|whose|is|are|does|do|tell me about|explain)\b", re.I)
KN_ALIASES = {"ವ್ಯಾಪಾರಿ": "merchant", "ಅಂಗಡಿ": "merchant", "ನೋಡಲ್": "nodal", "ಕುಂದುಕೊರತೆ ಅಧಿಕಾರಿ": "nodal",
              "ರಿಸ್ಕ್": "risk", "ವಂಚನೆ ತಂಡ": "risk", "ಫೀಲ್ಡ್": "field", "ಮಾರಾಟ ತಂಡ": "field", "ವಲಯ ಮುಖ್ಯಸ್ಥ": "ops",
              "ಮುಖ್ಯಸ್ಥ": "ops", "ಮ್ಯಾನೇಜರ್": "ops", "ಮುಖ್ಯ ಕಾರ್ಯದರ್ಶಿ": "ops", "ಸಪೋರ್ಟ್": "l1", "ಎಲ್ 1": "l1", "ಎಲ್ 2": "l2"}
_ALIAS_INDEX = sorted(((a, r.key) for r in ROLES.values() for a in r.aliases), key=lambda x: -len(x[0]))


# Everyday words a shopkeeper uses about her own business ("a customer paid me", "my shop", "my account"):
# they name a desk only when she clearly asks to switch ("switch to the customer view").
_EVERYDAY = {"customer", "shop", "my shop", "public", "consumer", "seller", "citizen", "citizens", "kirana", "dukaan",
             "shopkeeper", "head", "field", "risk", "chief"}


def _mentioned_alias(text: str) -> Optional[str]:
    t = " " + re.sub(r"[^a-z0-9&]+", " ", (text or "").lower()) + " "
    for alias, _key in _ALIAS_INDEX:
        if f" {alias} " in t:
            return alias
    return None


def mentioned_role(text: str) -> Optional[str]:
    """The desk a sentence names, longest alias first ("ops head" beats "head")."""
    for w, key in sorted(KN_ALIASES.items(), key=lambda x: -len(x[0])):
        if w in (text or ""):
            return key
    t = " " + re.sub(r"[^a-z0-9&]+", " ", (text or "").lower()) + " "
    for alias, key in _ALIAS_INDEX:
        if f" {alias} " in t:
            return key
    return None


def switch_target(text: str) -> Optional[str]:
    """Rule pass for "switch to the nodal officer", "open manager page", "login as risk", "take me to Neha's desk".

    A bare question about a role ("who is the nodal officer?") is not a switch.
    Returns a role key, or None when the rules are not sure (the model may still decide).
    """
    key = mentioned_role(text)
    if not key:
        return None
    if _QUESTION_ABOUT.search(text) and not re.search(r"\b(switch|log ?in|login|take me|open|go to)\b", text, re.I):
        return None
    if _mentioned_alias(text) in _EVERYDAY and not _SWITCH_VERB.search(text):
        return None  # "a customer has paid me", "the risk is high": not a request to change desks
    if _SWITCH_VERB.search(text) or _PLACE_WORD.search(text):
        return key
    bare = " ".join(_FILLER.sub(" ", re.sub(r"[^a-z0-9& ]+", " ", text.lower())).split())
    if bare and bare in {a for a in ROLES[key].aliases} and len(bare.split()) >= 2:
        return key  # "nodal officer", "risk desk", "ops head" said on their own
    return None
    return None


def mentions_role_word(text: str) -> bool:
    return bool(mentioned_role(text)) or bool(re.search(r"\b(desk|portal|role|login|log in|profile)\b", text, re.I))


def public(r: Role) -> dict:
    return {"key": r.key, "user_id": r.user_id, "person": r.person, "initials": r.initials, "title": r.title,
            "level": r.level, "scope": r.scope, "color": r.color, "greeting": r.greeting, "can": list(r.can),
            "asks": list(r.asks)}
