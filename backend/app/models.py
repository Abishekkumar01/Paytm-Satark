"""ORM tables. Serialization to the SPEC shapes lives in app/services/serialize.py.

WHY timezone-aware DateTimes everywhere: every legal deadline is "end of day IST", so we must
never lose the offset. SQLite drops tzinfo, so `aware()` re-attaches IST on read.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .config import IST
from .db import Base


def aware(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=IST) if dt.tzinfo is None else dt.astimezone(IST)


class UserRow(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    role: Mapped[str] = mapped_column(String(16))
    name: Mapped[str] = mapped_column(String(120))
    business: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    city: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    lang: Mapped[str] = mapped_column(String(4), default="en")
    avatar_initials: Mapped[str] = mapped_column(String(4))
    trusted_contact: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    opening_balance: Mapped[float] = mapped_column(Float, default=0.0)
    buffer: Mapped[float] = mapped_column(Float, default=0.0)


class TxnRow(Base):
    __tablename__ = "transactions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    direction: Mapped[str] = mapped_column(String(4))
    amount: Mapped[float] = mapped_column(Float)
    counterparty: Mapped[str] = mapped_column(String(120))
    counterparty_vpa_masked: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(12))
    debited: Mapped[bool] = mapped_column(Boolean, default=False)
    rail: Mapped[str] = mapped_column(String(16))
    category: Mapped[str] = mapped_column(String(24))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    utr: Mapped[str] = mapped_column(String(24))
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    risk: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)

    __table_args__ = (Index("ix_txn_user_time", "user_id", "created_at"),)


class CommitmentRow(Base):
    __tablename__ = "commitments"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    amount: Mapped[float] = mapped_column(Float)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    kind: Mapped[str] = mapped_column(String(12))


class CaseRow(Base):
    __tablename__ = "cases"
    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    txn_id: Mapped[Optional[str]] = mapped_column(ForeignKey("transactions.id"), nullable=True, index=True)
    category: Mapped[str] = mapped_column(String(20))
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    channel: Mapped[str] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(String(20), index=True)
    priority: Mapped[str] = mapped_column(String(4))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    assigned_to: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    ai_summary_polished: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    resolution: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    golden_hour_id: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)

    events: Mapped[list["CaseEventRow"]] = relationship(
        back_populates="case", order_by="CaseEventRow.seq", cascade="all, delete-orphan", lazy="selectin")


class CaseEventRow(Base):
    __tablename__ = "case_events"
    seq: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    id: Mapped[str] = mapped_column(String(32), unique=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), index=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    actor: Mapped[str] = mapped_column(String(10))
    status: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    detail: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    case: Mapped[CaseRow] = relationship(back_populates="events")


class ScreenCheckRow(Base):
    """A payment screenshot a merchant asked us to check: what we read, the match score and the review."""
    __tablename__ = "screen_checks"
    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    image_path: Mapped[str] = mapped_column(String(200))
    fields: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    score: Mapped[int] = mapped_column(Integer)
    band: Mapped[str] = mapped_column(String(12))          # genuine | review | fake
    reasons: Mapped[Optional[list[Any]]] = mapped_column(JSON, nullable=True)
    txn_id: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    case_id: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    status: Mapped[str] = mapped_column(String(16), index=True)  # answered | in_review | reviewed
    verdict: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)  # genuine | fake (after review)
    reviewer: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class GoalRow(Base):
    __tablename__ = "goals"
    id: Mapped[str] = mapped_column(String(24), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    target: Mapped[float] = mapped_column(Float)
    saved: Mapped[float] = mapped_column(Float, default=0.0)
    mode: Mapped[str] = mapped_column(String(8))
    value: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    emoji: Mapped[str] = mapped_column(String(16), default="🎯")


class GoldenHourRow(Base):
    __tablename__ = "golden_hours"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    case_id: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    data: Mapped[dict[str, Any]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AuditRow(Base):
    __tablename__ = "audit_events"
    seq: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    id: Mapped[str] = mapped_column(String(40), unique=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    request_id: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    actor: Mapped[str] = mapped_column(String(40), index=True)
    action: Mapped[str] = mapped_column(String(40), index=True)
    entity: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    entity_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class VoiceSessionRow(Base):
    __tablename__ = "voice_sessions"
    bridge_session: Mapped[str] = mapped_column(String(120), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(40))
    lang: Mapped[str] = mapped_column(String(4), default="en")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
