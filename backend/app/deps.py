"""Request-scoped dependencies: identity (X-User-Id) and request id."""
from __future__ import annotations

from typing import Optional

from fastapi import Depends, Header, Request
from sqlalchemy.orm import Session

from .config import DEFAULT_USER
from .db import get_db
from .models import UserRow
from .services import AppError


def request_id(request: Request) -> Optional[str]:
    return getattr(request.state, "request_id", None)


def current_user(x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
                 db: Session = Depends(get_db)) -> UserRow:
    """Sign-in is handled upstream: the header names the user; missing → Anjali."""
    uid = (x_user_id or DEFAULT_USER).strip() or DEFAULT_USER
    u = db.get(UserRow, uid)
    if not u:
        raise AppError(401, "unknown_user", f"Unknown user id '{uid[:40]}'.")
    return u


def agent_user(user: UserRow = Depends(current_user)) -> UserRow:
    if user.role != "agent":
        raise AppError(403, "forbidden", "This console is for support agents only.")
    return user
