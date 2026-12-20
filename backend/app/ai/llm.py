"""OpenAI-compatible client for the team LLM gateway — optional, never required.

WHY: the product rule is "AI only where it adds value, every number from deterministic code".
So the model is only ever asked for (a) an intent label, (b) structured extraction we then
validate against the user's own words, or (c) a plain-language rewording. Every caller has a
rule-based fallback, so the app works identically when the gateway (VPN only) is down.

Config comes from the FDX env file (FDX_LLM_URL / FDX_LLM_KEY / FDX_LLM_MODEL / FDX_LLM_INSECURE).
Key values are never printed, logged or returned. BHAROSA_LLM=off disables every call.
A small circuit breaker (2 consecutive failures → skip for 60 s) keeps the UI snappy offline.
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
from dataclasses import dataclass
from typing import Any, Optional

import httpx

from .. import config

log = logging.getLogger("sajag.llm")


@dataclass
class _Cfg:
    url: str = ""
    key: str = ""
    model: str = "qwen4-deploy"
    insecure: bool = False


def _read_env_file() -> _Cfg:
    cfg = _Cfg()
    try:
        text = config.FDX_ENV_PATH.read_text(encoding="utf-8")
    except OSError:
        return cfg
    vals: dict[str, str] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        vals[k.strip()] = v.strip().strip('"').strip("'")
    cfg.url = vals.get("FDX_LLM_URL", "").rstrip("/")
    cfg.key = vals.get("FDX_LLM_KEY", "")
    cfg.model = vals.get("FDX_LLM_MODEL", "qwen4-deploy") or "qwen4-deploy"
    cfg.insecure = vals.get("FDX_LLM_INSECURE", "").lower() in {"1", "true", "yes"}
    return cfg


class LLMClient:
    FAIL_THRESHOLD = 1
    COOLDOWN_S = 90.0
    CONNECT_S = 1.5   # an unreachable gateway (no VPN) fails in 1.5 s, not the full answer timeout

    def __init__(self) -> None:
        self._cfg = _read_env_file()
        self._lock = threading.Lock()
        self._fails = 0
        self._open_until = 0.0
        self._last_ok: Optional[bool] = None

    # ---- state
    @property
    def disabled(self) -> bool:
        return config.LLM_MODE == "off" or not self._cfg.url

    def status(self) -> str:
        """'off' (disabled/unconfigured), 'down' (breaker open or never succeeded), 'up'."""
        if self.disabled:
            return "off"
        with self._lock:
            if time.monotonic() < self._open_until or self._last_ok is not True:
                return "down"
        return "up"

    def _breaker_open(self) -> bool:
        with self._lock:
            return time.monotonic() < self._open_until

    def watch(self, every_s: float = 30.0) -> None:
        """Background check so no user request ever waits on a down gateway: while it is unreachable the
        breaker stays open and replies come straight from the rules; once it answers again it is used again."""
        if self.disabled:
            return

        def loop() -> None:
            while True:
                ok = False
                try:
                    headers = {"Content-Type": "application/json"}
                    if self._cfg.key:
                        headers["Authorization"] = f"Bearer {self._cfg.key}"
                    with httpx.Client(timeout=httpx.Timeout(4.0, connect=self.CONNECT_S), verify=not self._cfg.insecure) as c:
                        r = c.post(f"{self._cfg.url}/chat/completions", headers=headers, json={
                            "model": self._cfg.model, "messages": [{"role": "user", "content": "ping"}], "max_tokens": 1,
                            "chat_template_kwargs": {"enable_thinking": False}})
                    ok = r.status_code < 500
                except Exception:  # noqa: BLE001 - any failure means "down"
                    ok = False
                with self._lock:
                    self._last_ok = ok
                    self._open_until = 0.0 if ok else time.monotonic() + every_s + 5
                    self._fails = 0
                time.sleep(every_s)

        threading.Thread(target=loop, name="llm-watch", daemon=True).start()

    def _record(self, ok: bool) -> None:
        with self._lock:
            self._last_ok = ok
            if ok:
                self._fails = 0
                return
            self._fails += 1
            if self._fails >= self.FAIL_THRESHOLD:
                self._open_until = time.monotonic() + self.COOLDOWN_S
                self._fails = 0

    def probe(self) -> str:
        """Cheap health probe used by /api/health (respects the breaker)."""
        if self.disabled:
            return "off"
        if self._last_ok is None and not self._breaker_open():
            self.chat([{"role": "user", "content": "ping"}], max_tokens=1, timeout=2.0)
        return self.status()

    # ---- calls
    def chat(self, messages: list[dict[str, str]], *, max_tokens: int = 200,
             timeout: float = config.LLM_TIMEOUT_S) -> Optional[str]:
        if self.disabled or self._breaker_open():
            return None
        headers = {"Content-Type": "application/json"}
        if self._cfg.key:
            headers["Authorization"] = f"Bearer {self._cfg.key}"
        from ..guard import scrub_prompt

        # Guardrail: whatever a caller builds, user-role content leaves here without control characters,
        # PINs/OTPs, card/Aadhaar numbers, phone numbers, e-mails, UPI ids or injection lines.
        messages = [dict(m, content=scrub_prompt(m.get("content", ""))) if m.get("role") == "user" else m
                    for m in messages]
        body = {
            "model": self._cfg.model, "messages": messages, "temperature": 0, "max_tokens": max_tokens,
            "chat_template_kwargs": {"enable_thinking": False},
        }
        try:
            with httpx.Client(timeout=httpx.Timeout(timeout, connect=self.CONNECT_S), verify=not self._cfg.insecure) as c:
                r = c.post(f"{self._cfg.url}/chat/completions", json=body, headers=headers)
            r.raise_for_status()
            content = r.json()["choices"][0]["message"]["content"] or ""
            content = re.sub(r"<think>.*?</think>", "", content, flags=re.S).strip()
            self._record(True)
            return content
        except Exception as exc:  # network, TLS, HTTP, JSON — all mean "fall back to rules"
            log.info("llm unavailable: %s", type(exc).__name__)
            self._record(False)
            return None

    def vision_json(self, system: str, prompt: str, data_url: str, *, max_tokens: int = 400,
                    timeout: float = 30.0) -> Optional[dict[str, Any]]:
        """Read an image (data: URL) and answer in JSON. None when the gateway is down or the answer is not JSON."""
        if self.disabled or self._breaker_open():
            return None
        headers = {"Content-Type": "application/json"}
        if self._cfg.key:
            headers["Authorization"] = f"Bearer {self._cfg.key}"
        body = {"model": self._cfg.model, "temperature": 0, "max_tokens": max_tokens,
                "chat_template_kwargs": {"enable_thinking": False},
                "messages": [{"role": "system", "content": system},
                             {"role": "user", "content": [{"type": "text", "text": prompt},
                                                          {"type": "image_url", "image_url": {"url": data_url}}]}]}
        try:
            with httpx.Client(timeout=httpx.Timeout(timeout, connect=self.CONNECT_S), verify=not self._cfg.insecure) as c:
                r = c.post(f"{self._cfg.url}/chat/completions", json=body, headers=headers)
            r.raise_for_status()
            out = r.json()["choices"][0]["message"]["content"] or ""
            self._record(True)
        except Exception as exc:
            log.info("llm vision unavailable: %s", type(exc).__name__)
            self._record(False)
            return None
        out = re.sub(r"<think>.*?</think>", "", out, flags=re.S)
        m = re.search(r"\{.*\}", out, flags=re.S)
        try:
            val = json.loads(m.group(0)) if m else None
        except ValueError:
            return None
        return val if isinstance(val, dict) else None

    def json(self, system: str, user: str, *, max_tokens: int = 200) -> Optional[dict[str, Any]]:
        out = self.chat([{"role": "system", "content": system}, {"role": "user", "content": user}],
                        max_tokens=max_tokens)
        if not out:
            return None
        m = re.search(r"\{.*\}", out, flags=re.S)
        if not m:
            return None
        try:
            val = json.loads(m.group(0))
        except ValueError:
            return None
        return val if isinstance(val, dict) else None

    def sentence(self, system: str, user: str, *, max_words: int = 40) -> Optional[str]:
        """One short plain sentence, or None. Rejects anything containing digits the input lacked."""
        out = self.chat([{"role": "system", "content": system}, {"role": "user", "content": user}], max_tokens=120)
        if not out:
            return None
        out = " ".join(out.split())
        words = out.split()
        if len(words) > max_words:
            out = " ".join(words[:max_words]).rstrip(",;") + "."
        # A model never writes a figure: drop the rewrite if it introduces a number not in the source.
        for num in re.findall(r"\d[\d,]*", out):
            if num.replace(",", "") not in user.replace(",", ""):
                return None
        from ..guard import check_reply, log

        safe, codes = check_reply(out, allowed=user)
        for code in codes:
            log(None, actor="meera", code=code, text=out)
        if safe is None or {"guard.ask_secret", "guard.human"} & set(codes):
            return None  # the caller's rule-based wording is used instead
        return safe


_client: Optional[LLMClient] = None
_client_lock = threading.Lock()


def get_llm() -> LLMClient:
    global _client
    with _client_lock:
        if _client is None:
            _client = LLMClient()
        return _client


def reset_llm() -> None:
    global _client
    with _client_lock:
        _client = None
