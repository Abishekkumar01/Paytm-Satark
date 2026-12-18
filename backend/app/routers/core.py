"""Health, identity, transactions, finance, savings, credit and insurance routes."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import audit, config
from ..ai.llm import get_llm
from ..db import get_db
from ..deps import current_user, request_id
from ..models import GoalRow, TxnRow, UserRow
from ..rules import credit as credit_rules
from ..rules import finance as fin_rules
from ..rules import savings as sav_rules
from ..rules.insurance import PRODUCTS, ask as policy_ask
from ..schemas import (AffordReq, AffordResult, AskReq, CreditCheck, CreditCheckReq, CreditOffer, FinanceSummary,
                       Goal, GoalCreate, GoalPatch, InsuranceProduct, PatchMe, PolicyAnswer, SavingsSim, SimulateReq,
                       Txn, User)
from ..services import AppError, finance_summary, get_txn, goal_schema, txns_schema, user_schema, user_txns
from ..util import now_ist, parse_dt

router = APIRouter(prefix="/api")


@router.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(select(func.count()).select_from(UserRow)).scalar()
        db_ok = "up"
    except Exception:  # pragma: no cover - reported, not raised
        db_ok = "down"
    return {"ok": db_ok == "up", "db": db_ok, "llm": get_llm().probe(), "version": config.VERSION,
            "app": config.APP_NAME}


@router.get("/me", response_model=User)
def me(user: UserRow = Depends(current_user)):
    return user_schema(user)


@router.patch("/me", response_model=User)
def patch_me(body: PatchMe, user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    user.lang = body.lang
    db.commit()
    return user_schema(user)


@router.get("/transactions")
def list_transactions(status: Optional[str] = None, direction: Optional[str] = None, q: Optional[str] = None,
                      limit: int = Query(50, ge=1, le=500), offset: int = Query(0, ge=0),
                      user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    query = select(TxnRow).where(TxnRow.user_id == user.id)
    if status:
        query = query.where(TxnRow.status.in_(status.split(",")))
    if direction:
        query = query.where(TxnRow.direction == direction)
    if q:
        like = f"%{q.strip()}%"
        query = query.where(or_(TxnRow.counterparty.ilike(like), TxnRow.id.ilike(like), TxnRow.note.ilike(like),
                                TxnRow.utr.ilike(like)))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.order_by(TxnRow.created_at.desc()).limit(limit).offset(offset)).all()
    return {"items": [t.model_dump(mode="json") for t in txns_schema(db, rows)], "total": total}


@router.get("/transactions/{txn_id}", response_model=Txn)
def get_transaction(txn_id: str, user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    return txns_schema(db, [get_txn(db, user.id, txn_id)])[0]


@router.get("/finance/summary", response_model=FinanceSummary)
def summary(user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    return finance_summary(db, user)


@router.post("/finance/afford", response_model=AffordResult)
def afford(body: AffordReq, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
           rid: Optional[str] = Depends(request_id)):
    by = parse_dt(body.by_date) if body.by_date else None
    fs = finance_summary(db, user)
    txns = user_txns(db, user.id)
    res = fin_rules.afford(amount=body.amount, purpose=body.purpose, by_date=by, fin=fs, txns=txns,
                           pending=fin_rules.pending_incoming(txns), now=now_ist())
    audit.record(db, actor=user.id, action="afford.checked", entity="afford", entity_id=res.receipt.id,
                 details={"amount": body.amount, "verdict": res.verdict}, request_id=rid)
    db.commit()
    return res


def _history(db: Session, user: UserRow):
    return fin_rules.weekly_sales_and_net(user_txns(db, user.id), now_ist())


@router.get("/savings/goals", response_model=list[Goal])
def goals(user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(GoalRow).where(GoalRow.user_id == user.id).order_by(GoalRow.created_at)).all()
    return [goal_schema(g) for g in rows]


def _check_goal_value(mode: str, value: float) -> None:
    if mode == "percent" and not (0 < value <= 50):
        raise AppError(422, "validation_error", "A percent sweep must be between 0 and 50.")
    if mode == "fixed" and value > 1_000_000:
        raise AppError(422, "validation_error", "The weekly amount is too large.")


@router.post("/savings/goals", response_model=Goal)
def create_goal(body: GoalCreate, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
                rid: Optional[str] = Depends(request_id)):
    _check_goal_value(body.mode, body.value)
    n = db.scalar(select(func.count()).select_from(GoalRow)) or 0
    g = GoalRow(id=f"G-{n + 1}", user_id=user.id, name=body.name.strip(), target=body.target, saved=0.0,
                mode=body.mode, value=body.value, created_at=now_ist(), emoji=body.emoji or "🎯")
    while db.get(GoalRow, g.id):
        n += 1
        g.id = f"G-{n + 1}"
    db.add(g)
    audit.record(db, actor=user.id, action="savings.goal.created", entity="goal", entity_id=g.id,
                 details={"target": body.target, "mode": body.mode, "value": body.value}, request_id=rid)
    db.commit()
    return goal_schema(g)


@router.patch("/savings/goals/{goal_id}", response_model=Goal)
def patch_goal(goal_id: str, body: GoalPatch, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
               rid: Optional[str] = Depends(request_id)):
    g = db.get(GoalRow, goal_id)
    if not g or g.user_id != user.id:
        raise AppError(404, "not_found", f"Goal {goal_id} was not found.")
    changes = body.model_dump(exclude_none=True)
    _check_goal_value(changes.get("mode", g.mode), changes.get("value", g.value))
    for k, v in changes.items():
        setattr(g, k, v)
    audit.record(db, actor=user.id, action="savings.goal.updated", entity="goal", entity_id=g.id, details=changes,
                 request_id=rid)
    db.commit()
    return goal_schema(g)


@router.post("/savings/simulate", response_model=SavingsSim)
def simulate(body: SimulateReq, user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    _check_goal_value(body.mode, body.value)
    return sav_rules.simulate(history=_history(db, user), target=body.target, saved=body.saved, mode=body.mode,
                              value=body.value, now=now_ist())


@router.get("/credit/offers", response_model=list[CreditOffer])
def offers():
    return credit_rules.OFFERS


@router.post("/credit/check", response_model=CreditCheck)
def credit_check(body: CreditCheckReq, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
                 rid: Optional[str] = Depends(request_id)):
    offer = credit_rules.OFFERS_BY_ID.get(body.offer_id)
    if not offer:
        raise AppError(404, "not_found", f"Offer {body.offer_id} was not found.")
    if not (offer.min_amount <= body.amount <= offer.max_amount):
        raise AppError(422, "out_of_range", f"{offer.lender} lends between ₹{offer.min_amount:,.0f} and "
                                            f"₹{offer.max_amount:,.0f}.")
    lean, typical = fin_rules.lean_and_typical_month(user_txns(db, user.id), now_ist())
    res = credit_rules.check(offer, body.amount, body.tenure_months, lean, typical)
    audit.record(db, actor=user.id, action="credit.checked", entity="credit", entity_id=res.receipt.id,
                 details={"offer_id": offer.id, "amount": body.amount, "tenure": body.tenure_months,
                          "verdict": res.verdict}, request_id=rid)
    db.commit()
    return res


@router.get("/insurance/products", response_model=list[InsuranceProduct])
def products():
    return PRODUCTS


@router.post("/insurance/ask", response_model=PolicyAnswer)
def insurance_ask(body: AskReq, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
                  rid: Optional[str] = Depends(request_id)):
    try:
        ans = policy_ask(body.product_id, body.question, lang=body.lang)
    except KeyError:
        raise AppError(404, "not_found", f"Product {body.product_id} was not found.")
    audit.record(db, actor=user.id, action="policy.asked", entity="product", entity_id=body.product_id,
                 details={"covered": ans.covered, "ai_used": ans.ai_used}, request_id=rid)
    db.commit()
    return ans
