"""Scam X-Ray, samples and Golden Hour routes."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import audit, gh_service
from ..db import get_db
from ..deps import current_user, request_id
from ..events import hub
from ..models import UserRow
from ..rules.scam import SAMPLES, scan_text
from ..schemas import GoldenHour, GoldenHourReq, ScanReq, ScanResult, StepPatch

router = APIRouter(prefix="/api/trust")


@router.post("/scan", response_model=ScanResult)
def scan(body: ScanReq, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
         rid: Optional[str] = Depends(request_id)):
    res = scan_text(body.text, kind=body.kind)
    audit.record(db, actor=user.id, action="scan.run", entity="scan", entity_id=res.id,
                 details={"verdict": res.verdict, "pattern": res.pattern, "flags": len(res.flags), "kind": body.kind,
                          "ai_used": res.ai_used}, request_id=rid)
    db.commit()
    if res.verdict != "safe":
        hub.publish("metrics.changed", {"reason": "scan.run", "verdict": res.verdict})
        from ..events import feed
        feed(f"Scam X-ray stopped a {res.pattern or 'suspicious'} message · {user.name}", "warn")
    return res


@router.get("/samples")
def samples():
    return SAMPLES


@router.post("/golden-hour", response_model=GoldenHour)
def golden_hour(body: GoldenHourReq, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
                rid: Optional[str] = Depends(request_id)):
    return gh_service.start(db, user, narrative=body.narrative, txn_id=body.txn_id, fraud_at=body.fraud_at,
                            channel="app", request_id=rid)


@router.get("/golden-hour/{gid}", response_model=GoldenHour)
def golden_hour_get(gid: str, user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    return gh_service.materialise(gh_service.get(db, user, gid))


@router.patch("/golden-hour/{gid}/steps/{step_id}", response_model=GoldenHour)
def golden_hour_step(gid: str, step_id: str, body: StepPatch, user: UserRow = Depends(current_user),
                     db: Session = Depends(get_db)):
    return gh_service.set_step(db, user, gid, step_id, body.done)
