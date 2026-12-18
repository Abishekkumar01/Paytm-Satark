"""Customer case routes and the agent console routes (incl. metrics)."""
from __future__ import annotations

import statistics
from collections import Counter, defaultdict
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import agent_user, current_user, request_id
from ..models import AuditRow, CaseRow, TxnRow, UserRow, aware
from ..schemas import AgentCase, AgentCasePatch, Case, CaseCreate, EscalateReq
from ..services import (OPEN_STATUSES, AppError, agent_update_case, case_schema, create_case, escalate_case,
                        get_case, list_cases, resolve_horizon, txns_schema, user_schema, users_by_id)
from ..util import now_ist, r2

router = APIRouter(prefix="/api")

RISK_ORDER = {"high": 0, "medium": 1, "low": 2}


@router.get("/cases", response_model=list[Case])
def my_cases(status: Optional[str] = None, user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    now = now_ist()
    return [case_schema(db, c, now) for c in list_cases(db, user_id=user.id, status=status)]


@router.get("/cases/{case_id}", response_model=Case)
def one_case(case_id: str, user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    c = get_case(db, user, case_id)
    if c.user_id != user.id:  # agents use /agent/cases/{id}
        raise AppError(404, "not_found", f"Case {case_id} was not found.")
    return case_schema(db, c)


@router.post("/cases", response_model=Case)
def new_case(body: CaseCreate, response: Response, user: UserRow = Depends(current_user),
             db: Session = Depends(get_db), rid: Optional[str] = Depends(request_id)):
    if user.role != "customer":
        raise AppError(403, "forbidden", "Only customers can raise complaints.")
    c, dedup = create_case(db, user, txn_id=body.txn_id, category=body.category, description=body.description,
                           channel=body.channel or "app", request_id=rid)
    response.status_code = 200 if dedup else 201
    response.headers["X-Deduplicated"] = "true" if dedup else "false"
    return case_schema(db, c)


@router.post("/cases/{case_id}/escalate", response_model=Case)
def escalate(case_id: str, body: Optional[EscalateReq] = None, user: UserRow = Depends(current_user),
             db: Session = Depends(get_db), rid: Optional[str] = Depends(request_id)):
    c = get_case(db, user, case_id)
    escalate_case(db, user, c, body.reason if body else None, rid)
    return case_schema(db, c)


# ------------------------------------------------------------------ agent console
def _agent_case(db: Session, c: CaseRow, users: dict[str, UserRow], now) -> AgentCase:
    base = case_schema(db, c, now)
    txn = txns_schema(db, [db.get(TxnRow, c.txn_id)])[0] if c.txn_id else None
    return AgentCase(**base.model_dump(), customer=user_schema(users[c.user_id]), txn=txn)


@router.get("/agent/cases", response_model=list[AgentCase])
def agent_cases(status: Optional[str] = None, priority: Optional[str] = None, agent: UserRow = Depends(agent_user),
                db: Session = Depends(get_db)):
    now = now_ist()
    users = users_by_id(db)
    items = [_agent_case(db, c, users, now) for c in list_cases(db, status=status, priority=priority)]
    items.sort(key=lambda c: (c.status not in OPEN_STATUSES, RISK_ORDER[c.breach_risk], c.created_at))
    return items


@router.get("/agent/cases/{case_id}", response_model=AgentCase)
def agent_case(case_id: str, agent: UserRow = Depends(agent_user), db: Session = Depends(get_db)):
    return _agent_case(db, get_case(db, agent, case_id), users_by_id(db), now_ist())


@router.patch("/agent/cases/{case_id}", response_model=AgentCase)
def agent_patch(case_id: str, body: AgentCasePatch, agent: UserRow = Depends(agent_user),
                db: Session = Depends(get_db), rid: Optional[str] = Depends(request_id)):
    c = get_case(db, agent, case_id)
    agent_update_case(db, agent, c, status=body.status, note=body.note, resolution=body.resolution,
                      assigned_to=body.assigned_to, request_id=rid)
    return _agent_case(db, c, users_by_id(db), now_ist())


@router.get("/agent/metrics")
def metrics(agent: UserRow = Depends(agent_user), db: Session = Depends(get_db)):
    now = now_ist()
    cases = list_cases(db)
    schemas = {c.id: case_schema(db, c, now) for c in cases}
    open_ = [c for c in cases if c.status in OPEN_STATUSES]
    breached = [c for c in open_ if schemas[c.id].rights and schemas[c.id].rights.state == "breached"
                and not schemas[c.id].rights.informational]
    at_risk = [c for c in open_ if c not in breached and schemas[c.id].breach_risk in {"medium", "high"}]
    resolved = [c for c in cases if c.status == "resolved" and c.resolved_at]
    resolved_7d = [c for c in resolved if aware(c.resolved_at) >= now - timedelta(days=7)]
    hours = [(aware(c.resolved_at) - aware(c.created_at)).total_seconds() / 3600 for c in resolved]

    with_rights = [schemas[c.id] for c in cases if schemas[c.id].rights and not schemas[c.id].rights.informational]
    compliant = 0
    for s in with_rights:
        r = s.rights
        if r.state == "within_tat" or (r.state == "resolved" and r.days_beyond == 0):
            compliant += 1
    tat_pct = round(100 * compliant / len(with_rights), 1) if with_rights else 100.0
    accrued = sum(schemas[c.id].rights.compensation_accrued for c in open_
                  if schemas[c.id].rights and not schemas[c.id].rights.informational)
    avoided = 0.0
    for c in open_:
        s = schemas[c.id]
        if s.rights and not s.rights.informational and s.breach_risk in {"medium", "high"}:
            avoided += resolve_horizon(s.rights, 7) - s.rights.compensation_accrued

    since7 = now - timedelta(days=7)
    audit_rows = db.scalars(select(AuditRow).where(AuditRow.action.in_(["scan.run", "chat.turn", "voice.turn"]))).all()
    scams = sum(1 for a in audit_rows if a.action == "scan.run" and aware(a.ts) >= since7
                and (a.details or {}).get("verdict") in {"danger", "caution"})
    sessions: dict[str, bool] = defaultdict(bool)
    for a in audit_rows:
        if a.action in {"chat.turn", "voice.turn"}:
            key = a.entity_id or a.id
            sessions[key] = sessions[key] or bool((a.details or {}).get("case_created"))
    deflection = round(100 * sum(1 for v in sessions.values() if not v) / len(sessions), 1) if sessions else 100.0

    daily = []
    for i in range(13, -1, -1):
        d = (now - timedelta(days=i)).date()
        daily.append({"date": d.isoformat(),
                      "opened": sum(1 for c in cases if aware(c.created_at).date() == d),
                      "resolved": sum(1 for c in resolved if aware(c.resolved_at).date() == d)})
    return {
        "open": len(open_), "breached": len(breached), "at_risk": len(at_risk), "resolved_7d": len(resolved_7d),
        "median_resolution_hours": round(statistics.median(hours), 1) if hours else 0.0,
        "tat_compliance_pct": tat_pct, "compensation_accrued_total": r2(accrued),
        "compensation_avoided_est": r2(avoided), "scams_flagged_7d": scams,
        "golden_hour_cases": sum(1 for c in cases if c.category == "fraud"),
        "by_category": dict(Counter(c.category for c in cases)), "by_channel": dict(Counter(c.channel for c in cases)),
        "daily_cases": daily, "deflection_rate_pct": deflection,
    }
