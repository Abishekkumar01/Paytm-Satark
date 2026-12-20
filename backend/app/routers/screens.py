"""Payment screenshot check: merchant uploads, Fraud Prevention Officer reviews the unsure ones."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import screens
from ..db import get_db
from ..deps import agent_user, current_user, request_id
from ..models import ScreenCheckRow, UserRow
from ..services import AppError

router = APIRouter(prefix="/api/screens")


class CheckReq(BaseModel):
    image: Optional[str] = Field(None, max_length=9_000_000)
    utr: Optional[str] = Field(None, max_length=40)
    amount: Optional[float] = None


class ReviewReq(BaseModel):
    verdict: str = Field(..., pattern="^(genuine|fake)$")
    note: Optional[str] = Field(None, max_length=300)


@router.post("/check")
def check(body: CheckReq, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
          rid: Optional[str] = Depends(request_id)) -> dict[str, Any]:
    if not body.image and not body.utr and body.amount is None:
        raise AppError(422, "empty", "Upload a screenshot, or type the UTR and amount.")
    try:
        return screens.check(db, user, image=body.image, typed={"utr": body.utr, "amount": body.amount}, request_id=rid)
    except ValueError as e:
        raise AppError(422, "bad_image", str(e)) from e


class StageReq(BaseModel):
    image: str = Field(..., max_length=9_000_000)


@router.post("/stage")
def stage(body: StageReq, user: UserRow = Depends(current_user)):
    try:
        screens.stage(user.id, body.image)
    except ValueError as e:
        raise AppError(422, "bad_image", str(e)) from e
    return {"ok": True}


@router.get("/samples")
def samples(user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    return screens.samples(db, user)


@router.get("/mine")
def mine(user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    return [v for v in screens.queue(db) if v["user_id"] == user.id]


@router.get("/queue")
def queue(user: UserRow = Depends(agent_user), db: Session = Depends(get_db)):
    return screens.queue(db)


@router.get("/{sc_id}/image")
def image(sc_id: str, db: Session = Depends(get_db)):
    row = db.get(ScreenCheckRow, sc_id[:16])
    if not row or not row.image_path:
        raise AppError(404, "not_found", "No image for that check.")
    p = (screens.UPLOADS / row.image_path).resolve()
    if p.parent != screens.UPLOADS.resolve() or not p.exists():
        raise AppError(404, "not_found", "No image for that check.")
    return FileResponse(p)


class AppealReq(BaseModel):
    note: Optional[str] = Field(None, max_length=300)


@router.post("/{sc_id}/appeal")
def appeal(sc_id: str, body: Optional[AppealReq] = None, user: UserRow = Depends(current_user),
           db: Session = Depends(get_db), rid: Optional[str] = Depends(request_id)):
    try:
        row, c, again = screens.appeal(db, user, sc_id[:16], channel="app", note=body.note if body else None, request_id=rid)
    except LookupError as e:
        raise AppError(404, "not_found", f"Screenshot check {sc_id[:16]} was not found.") from e
    return {"id": row.id, "case_id": c.id, "already": again,
            "say": (f"Complaint {c.id} already tracks this screenshot." if again else
                    f"Done. Complaint {c.id} is with the Fraud Prevention Officer's scrutiny desk. You will hear back "
                    f"within {screens.REVIEW_PROMISE}.")}


@router.post("/{sc_id}/review")
def review(sc_id: str, body: ReviewReq, user: UserRow = Depends(agent_user), db: Session = Depends(get_db),
           rid: Optional[str] = Depends(request_id)):
    try:
        return screens.review(db, user, sc_id[:16], body.verdict, body.note, request_id=rid)
    except LookupError as e:
        raise AppError(404, "not_found", f"Screenshot check {sc_id[:16]} was not found.") from e
