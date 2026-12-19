"""In-process pub/sub hub behind WS /ws/events.

WHY in-process: one API process serves the demo, so a dict of asyncio queues is enough and
has zero moving parts. Publishing is thread-safe (sync route handlers run on worker threads):
we hop onto each subscriber's event loop with call_soon_threadsafe.
Isolation rule: customers receive only events whose `user_id` is theirs; agents receive all.
"""
from __future__ import annotations

import asyncio
import threading
from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass(eq=False)
class Subscriber:
    user_id: str
    is_agent: bool
    loop: asyncio.AbstractEventLoop
    queue: asyncio.Queue = field(default_factory=lambda: asyncio.Queue(maxsize=500))


class EventHub:
    def __init__(self) -> None:
        self._subs: set[Subscriber] = set()
        self._lock = threading.Lock()

    def subscribe(self, user_id: str, is_agent: bool) -> Subscriber:
        sub = Subscriber(user_id=user_id, is_agent=is_agent, loop=asyncio.get_running_loop())
        with self._lock:
            self._subs.add(sub)
        return sub

    def unsubscribe(self, sub: Subscriber) -> None:
        with self._lock:
            self._subs.discard(sub)

    @property
    def count(self) -> int:
        with self._lock:
            return len(self._subs)

    def publish(self, type_: str, payload: Any, user_id: Optional[str] = None) -> int:
        """Deliver {type, payload}. user_id=None means a broadcast-to-agents-only event
        unless the event is a metrics ping, which everyone may see. Returns deliveries."""
        msg = {"type": type_, "payload": payload}
        with self._lock:
            subs = list(self._subs)
        n = 0
        for s in subs:
            if not (s.is_agent or (user_id is not None and s.user_id == user_id)):
                continue
            try:
                s.loop.call_soon_threadsafe(_put, s.queue, msg)
                n += 1
            except RuntimeError:  # loop closed; the socket is going away
                self.unsubscribe(s)
        return n


def _put(q: asyncio.Queue, msg: dict) -> None:
    if q.full():  # slow consumer: drop the oldest rather than block publishers
        try:
            q.get_nowait()
        except asyncio.QueueEmpty:
            pass
    q.put_nowait(msg)


hub = EventHub()


def feed(text: str, tone: str = "new", case_id: str | None = None, who: str | None = None) -> None:
    """One line for the desks' live strip ("Live across all desks"): new complaints, freezes, escalations..."""
    from .util import now_ist

    hub.publish("feed", {"text": text[:180], "tone": tone, "case_id": case_id, "who": who, "at": now_ist().isoformat()})
