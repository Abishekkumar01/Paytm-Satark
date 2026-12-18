"""Audit trail: every state change and every chat/voice turn, to JSONL and the DB.

WHY both: the JSONL file is an append-only, grep-able record that survives a DB reset; the DB
table lets the UI list and filter events. Writes are serialised with a lock because FastAPI
runs sync handlers on a thread pool.
"""
from __future__ import annotations

import json
import threading
from typing import Any, Optional

from sqlalchemy.orm import Session

from . import config
from .models import AuditRow
from .util import iso, make_id, now_ist

_lock = threading.Lock()


def _append_jsonl(path, obj: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    line = json.dumps(obj, ensure_ascii=False, default=str)
    with _lock:
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")


def record(db: Session, *, actor: str, action: str, entity: Optional[str] = None,
           entity_id: Optional[str] = None, details: Optional[dict[str, Any]] = None,
           request_id: Optional[str] = None, to_file: bool = True) -> dict[str, Any]:
    """Add an audit row to the session (caller commits) and append it to audit.jsonl."""
    ts = now_ist()
    ev = {"id": make_id("AUD", ts), "ts": iso(ts), "request_id": request_id, "actor": actor,
          "action": action, "entity": entity, "entity_id": entity_id, "details": details or {}}
    db.add(AuditRow(id=ev["id"], ts=ts, request_id=request_id, actor=actor, action=action,
                    entity=entity, entity_id=entity_id, details=ev["details"]))
    if to_file:
        _append_jsonl(config.audit_log_path(), ev)
    return ev


def write_error(entry: dict[str, Any]) -> None:
    _append_jsonl(config.error_log_path(), entry)


def read_errors(limit: int = 50) -> list[dict[str, Any]]:
    path = config.error_log_path()
    if not path.exists():
        return []
    with _lock:
        lines = path.read_text(encoding="utf-8").splitlines()
    out: list[dict[str, Any]] = []
    for line in reversed(lines):
        if len(out) >= limit:
            break
        try:
            out.append(json.loads(line))
        except ValueError:
            continue
    return out


def row_to_dict(r: AuditRow) -> dict[str, Any]:
    from .models import aware

    return {"id": r.id, "ts": iso(aware(r.ts)), "request_id": r.request_id, "actor": r.actor,
            "action": r.action, "entity": r.entity, "entity_id": r.entity_id, "details": r.details or {}}
