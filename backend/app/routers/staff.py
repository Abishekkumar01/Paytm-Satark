"""Operations console API: desks, per-desk overview, one case, region and alerts (all read-only).

Writes happen only through Meera (read-back + yes) or the existing /agent/cases PATCH route.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import agent_user, current_user
from ..models import UserRow
from ..roles import ROLES, public, role_for_user
from ..services import AppError
from ..staff_data import alerts, all_case_views, beat, merchant_board, overview, region

router = APIRouter(prefix="/api/staff")


@router.get("/roles")
def roles():
    return [public(r) for r in ROLES.values()]


@router.get("/overview")
def staff_overview(role: str | None = Query(None), user: UserRow = Depends(agent_user), db: Session = Depends(get_db)):
    key = role or role_for_user(user.id)
    if key not in ROLES or key == "merchant":
        raise AppError(404, "not_found", f"Unknown desk '{key[:20]}'.")
    return overview(db, key)


@router.get("/cases")
def staff_cases(user: UserRow = Depends(agent_user), db: Session = Depends(get_db)):
    return all_case_views(db)


@router.get("/cases/{case_id}")
def staff_case(case_id: str, user: UserRow = Depends(agent_user), db: Session = Depends(get_db)):
    v = next((c for c in all_case_views(db) if c["id"] == case_id), None)
    if not v:
        raise AppError(404, "not_found", f"Case {case_id[:20]} was not found.")
    return v


@router.get("/region")
def staff_region(user: UserRow = Depends(agent_user)):
    return region()


@router.get("/alerts")
def staff_alerts(user: UserRow = Depends(agent_user)):
    return alerts()


@router.get("/beat")
def staff_beat(user: UserRow = Depends(agent_user)):
    return beat()


@router.get("/me")
def my_board(user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    """The merchant's own home board (money today, her complaints with their promise clocks, this week's sales)."""
    return merchant_board(db, user)
