"""FastAPI application: middleware, error envelope, routers, WebSocket events, seeding.

Conventions (SPEC §4): every response carries X-Request-Id (REQ-yyyymmdd-XXXXXXXX); every
4xx/5xx body is {"error": {id, code, message, request_id}} and is appended to logs/errors.jsonl
(with the stack trace for 5xx), so an ERR- id shown to a user can be grepped straight to its cause.
"""
from __future__ import annotations

import asyncio
import logging
import threading
import traceback
from contextlib import asynccontextmanager
from typing import Any, Optional

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from .ai.llm import get_llm
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import audit, config
from .guard import GuardMiddleware
from .db import SessionLocal, create_all, drop_all
from .events import hub
from .models import UserRow
from .services import AppError
from .util import iso, make_id, now_ist

log = logging.getLogger("sajag")
_seed_lock = threading.Lock()


def reseed() -> None:
    """Drop and recreate everything deterministically (used by /api/data/reset and tests)."""
    from .brain.core import sessions
    from .seed import seed

    with _seed_lock:
        drop_all()
        create_all()
        with SessionLocal() as db:
            seed(db)
        sessions.clear()
        from .staff_data import reset_state

        reset_state()


def ensure_seeded() -> None:
    create_all()
    with _seed_lock, SessionLocal() as db:
        empty = (db.scalar(select(func.count()).select_from(UserRow)) or 0) == 0
    if empty:
        reseed()
    ensure_staff()
    from .seed import ensure_duplicates
    with _seed_lock, SessionLocal() as db:
        ensure_duplicates(db)  # paid-twice examples, added once to an existing database


def ensure_staff() -> None:
    """Add the operations desks' people if missing (never deletes or resets anything)."""
    from .roles import STAFF_USERS

    with _seed_lock, SessionLocal() as db:
        added = 0
        for u in STAFF_USERS:
            if not db.get(UserRow, u["id"]):
                db.add(UserRow(**u))
                added += 1
        # the merchant persona's name was changed (easier for the voice to say); carry it into existing rows, idempotent
        from sqlalchemy import text as _t
        for tbl, col in (("users", "name"), ("users", "business"), ("users", "avatar_initials"), ("golden_hours", "data"), ("cases", "title"),
                         ("cases", "description"), ("cases", "ai_summary_polished"), ("case_events", "detail")):
            try:
                if col == "avatar_initials":
                    db.execute(_t("UPDATE users SET avatar_initials='RS' WHERE id='u_lakshmi' AND avatar_initials='AV'"))
                else:
                    db.execute(_t(f"UPDATE {tbl} SET {col}=REPLACE(REPLACE({col},'Anjali Verma','Rekha Shetty'),'Anjali','Rekha') "
                                  f"WHERE {col} LIKE '%Anjali%'"))
            except Exception:  # noqa: BLE001 - a missing table or column is fine
                db.rollback()
        pr = db.get(UserRow, "a_priya")
        if pr and pr.business != "Grievance Redressal Officer":
            pr.business = "Grievance Redressal Officer"
        db.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    config.LOG_DIR.mkdir(parents=True, exist_ok=True)
    ensure_seeded()
    _top_up(force=True)
    get_llm().watch()  # keeps the model's up/down state fresh off the request path
    from .escalation import start as _auto_escalate
    _auto_escalate()  # complaints that miss a deadline move up the ladder by themselves
    yield


_top_lock = threading.Lock()
_top_last = [0.0]


def _top_up(force: bool = False) -> None:
    """Keep the shop's sales current (see seed.top_up_sales); at most every five minutes."""
    import time as _time
    if not force and _time.monotonic() - _top_last[0] < 300:
        return
    if not _top_lock.acquire(blocking=False):
        return
    try:
        _top_last[0] = _time.monotonic()
        from .seed import top_up_sales
        with SessionLocal() as db:
            top_up_sales(db)
    except Exception:  # noqa: BLE001 - never block a request on this
        pass
    finally:
        _top_lock.release()


app = FastAPI(title=f"{config.APP_NAME} API", version=config.VERSION, lifespan=lifespan,
              description=f"{config.APP_NAME} — {config.APP_TAGLINE} {config.DISCLAIMER}.")

# Guardrails (rate limit, 1 MB body cap, security headers) sit inside CORS, so a 429/413 still carries the
# CORS headers and the browser can read the polite message.
app.add_middleware(GuardMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:3100", "http://127.0.0.1:3100"],
    allow_origin_regex=r"https?://((localhost|127\.0\.0\.1)(:\d+)?|[a-z0-9-]+\.trycloudflare\.com)",
    allow_credentials=False, allow_methods=["*"], allow_headers=["*"],
    expose_headers=["X-Request-Id", "X-Deduplicated"],
)


@app.middleware("http")
async def request_id_mw(request: Request, call_next):
    rid = make_id("REQ")
    request.state.request_id = rid
    await asyncio.to_thread(_top_up)  # returns at once unless five minutes have passed
    response = await call_next(request)
    response.headers["X-Request-Id"] = rid
    return response


def _error_response(request: Request, status: int, code: str, message: str, *, trace: Optional[str] = None,
                    headers: Optional[dict[str, str]] = None, extra: Optional[dict[str, Any]] = None) -> JSONResponse:
    rid = getattr(request.state, "request_id", None) or make_id("REQ")
    eid = make_id("ERR")
    entry = {"id": eid, "ts": iso(now_ist()), "source": "server", "status": status, "code": code, "message": message,
             "method": request.method, "path": request.url.path, "request_id": rid,
             "user": request.headers.get("X-User-Id"), "trace": trace}
    if extra:
        entry["details"] = extra
    try:
        audit.write_error(entry)
    except OSError:  # logging must never mask the real error
        log.exception("could not write errors.jsonl")
    body = {"error": {"id": eid, "code": code, "message": message, "request_id": rid}}
    if extra:
        body["error"]["details"] = extra
    h = {"X-Request-Id": rid, **(headers or {})}
    return JSONResponse(status_code=status, content=body, headers=h)


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError):
    return _error_response(request, exc.status, exc.code, exc.message, headers=exc.headers)


@app.exception_handler(StarletteHTTPException)
async def http_error_handler(request: Request, exc: StarletteHTTPException):
    code = {404: "not_found", 405: "method_not_allowed", 401: "unauthorized", 403: "forbidden"}.get(exc.status_code,
                                                                                                   "http_error")
    msg = exc.detail if isinstance(exc.detail, str) else "Request failed."
    if exc.status_code == 404 and msg == "Not Found":
        msg = f"No route {request.method} {request.url.path}."
    return _error_response(request, exc.status_code, code, msg)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    errs = [{"loc": [str(x) for x in e.get("loc", [])], "msg": e.get("msg", "")} for e in exc.errors()][:10]
    first = errs[0] if errs else {"loc": [], "msg": "invalid"}
    return _error_response(request, 422, "validation_error",
                           f"Invalid input at {'.'.join(first['loc'][1:]) or 'body'}: {first['msg']}",
                           extra={"fields": errs})


@app.exception_handler(Exception)
async def unhandled_handler(request: Request, exc: Exception):
    log.exception("unhandled error")
    return _error_response(request, 500, "internal",
                           "Something went wrong on our side. Share the error id with support.",
                           trace="".join(traceback.format_exception(type(exc), exc, exc.__traceback__))[-8000:])


from .routers import cases as cases_router  # noqa: E402
from .routers import core as core_router  # noqa: E402
from .routers import ops as ops_router  # noqa: E402
from .routers import staff as staff_router  # noqa: E402
from .routers import screens as screens_router  # noqa: E402
from .routers import trust as trust_router  # noqa: E402

app.include_router(core_router.router)
app.include_router(trust_router.router)
app.include_router(cases_router.router)
app.include_router(ops_router.router)
app.include_router(staff_router.router)
app.include_router(screens_router.router)


@app.get("/")
def root():
    return {"app": config.APP_NAME, "tagline": config.APP_TAGLINE, "docs": "/docs", "health": "/api/health",
            "note": config.DISCLAIMER}


@app.websocket("/ws/events")
async def ws_events(ws: WebSocket):
    """Push {type, payload}. Customers receive only their own events; agents receive all."""
    uid = ws.query_params.get("user") or config.DEFAULT_USER
    with SessionLocal() as db:
        u = db.get(UserRow, uid)
    if not u:
        await ws.close(code=4404)
        return
    await ws.accept()
    sub = hub.subscribe(u.id, u.role == "agent")
    await ws.send_json({"type": "hello", "payload": {"user": u.id, "role": u.role}})

    async def pump():
        while True:
            msg = await sub.queue.get()
            await ws.send_json(msg)

    sender = asyncio.create_task(pump())
    try:
        while True:  # we don't expect client messages, but reading detects disconnects; "ping" gets "pong"
            text = await ws.receive_text()
            if text.strip().lower() == "ping":
                await ws.send_json({"type": "pong", "payload": {}})
    except WebSocketDisconnect:
        pass
    finally:
        sender.cancel()
        hub.unsubscribe(sub)
