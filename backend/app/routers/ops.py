"""Chat/voice brain routes, audit/error logs, client logging and data reset."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import audit
from ..brain.core import handle, sessions
from ..config import DEFAULT_USER
from ..db import get_db
from ..deps import current_user, request_id
from ..events import hub
from ..models import AuditRow, UserRow
from ..schemas import BrainReply, ChatReq, ClientLog, VoiceSessionReq, VoiceTurnReq
from ..services import AppError
from ..util import iso, make_id, mask_text, now_ist

router = APIRouter(prefix="/api")


@router.post("/chat", response_model=BrainReply)
def chat(body: ChatReq, user: UserRow = Depends(current_user), db: Session = Depends(get_db),
         rid: Optional[str] = Depends(request_id)):
    return handle(db, user=user, text=body.message, session_id=body.session_id, lang=body.lang, channel="chat",
                  request_id=rid)


@router.post("/voice/session")
def voice_session(body: VoiceSessionReq, request: Request, db: Session = Depends(get_db)):
    uid = body.user_id or request.headers.get("X-User-Id") or DEFAULT_USER
    if not db.get(UserRow, uid):
        raise AppError(404, "not_found", f"Unknown user {uid[:40]}.")
    sessions.bind(db, body.bridge_session, uid, body.lang)
    return {"ok": True, "bridge_session": body.bridge_session, "user_id": uid, "lang": body.lang}


@router.post("/voice_turn")
def voice_turn(body: VoiceTurnReq, db: Session = Depends(get_db), rid: Optional[str] = Depends(request_id)):
    """Bridge contract: {question, said, typed, session, history} → {say, kind, options, ui:{ops}, data}."""
    # `typed` is a boolean flag from the FDX bridge (was the turn typed rather than spoken?);
    # only an older client would send the text itself there.
    typed_text = body.typed if isinstance(body.typed, str) else ""
    text = str(body.question or body.said or typed_text or "").strip()
    sid = body.session or make_id("VS")
    st = sessions.get(db, sid, DEFAULT_USER)
    user = db.get(UserRow, st.user_id) or db.get(UserRow, DEFAULT_USER)
    if not text:
        text = "hello"
    reply = handle(db, user=user, text=text, session_id=sid, lang=st.lang,
                   channel="voice", request_id=rid)
    data = reply.data.model_dump(mode="json")
    data["display"] = reply.display
    return {"say": reply.say, "kind": reply.kind, "options": reply.options,
            "ui": {"ops": [o.model_dump(mode="json") for o in (reply.ui.ops if reply.ui else [])]}, "data": data}


@router.get("/audit")
def audit_list(limit: int = Query(100, ge=1, le=1000), action: Optional[str] = None, actor: Optional[str] = None,
               user: UserRow = Depends(current_user), db: Session = Depends(get_db)):
    q = select(AuditRow)
    if user.role != "agent":
        q = q.where(AuditRow.actor == user.id)
    elif actor:
        q = q.where(AuditRow.actor == actor)
    if action:
        q = q.where(AuditRow.action.in_(action.split(",")))
    rows = db.scalars(q.order_by(AuditRow.ts.desc(), AuditRow.seq.desc()).limit(limit)).all()
    return [audit.row_to_dict(r) for r in rows]


@router.get("/errors")
def errors(limit: int = Query(50, ge=1, le=1000)):
    return audit.read_errors(limit)


@router.post("/client-log")
def client_log(body: ClientLog, request: Request, db: Session = Depends(get_db),
               rid: Optional[str] = Depends(request_id)):
    now = now_ist()
    eid = body.error_id if body.error_id and body.error_id.startswith("ERR-") else make_id("ERR", now)
    uid = request.headers.get("X-User-Id") or DEFAULT_USER
    audit.write_error({"id": eid, "ts": iso(now), "source": "client", "level": body.level, "code": "client_error",
                       "message": mask_text(body.message)[:2000], "path": body.route, "request_id": rid, "status": None,
                       "user": uid, "context": body.context or {}, "trace": None})
    audit.record(db, actor=uid[:40], action="client.error", entity="error", entity_id=eid,
                 details={"level": body.level, "route": body.route}, request_id=rid)
    db.commit()
    return {"ok": True, "id": eid}


@router.post("/data/reset")
def data_reset(rid: Optional[str] = Depends(request_id)):
    from ..main import reseed

    reseed()
    from ..db import SessionLocal

    with SessionLocal() as db:
        audit.record(db, actor="system", action="data.reset", entity="data", entity_id=None, details={}, request_id=rid)
        db.commit()
    hub.publish("metrics.changed", {"reason": "data.reset"})
    return {"ok": True}
