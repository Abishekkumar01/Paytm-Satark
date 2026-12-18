"""Voice integration test: the full-duplex stack with OUR brain (the Satark API), no VPN needed.

It starts, on test ports, a fresh Satark API (its own temporary database) and the framework's voice service, engine and
bridge against the framework's stand-in gateway (tests/fake_gateway.py), with FDX_BRAIN=http pointing at
/api/voice_turn and our domain pack. Then it talks to the bridge exactly like the browser does (typed turns through
the same socket the microphone uses) and checks the whole journey:

  greeting from our pack → "my 2000 payment failed" → rights card + navigate op + spoken answer
  → "raise a complaint" → read-back with yes/no → "yes" → case created (case card) → spoken confirmation
  → a scam question → scan card.

Every process it starts is stopped at the end. Run with the FRAMEWORK's python (it has websockets):
  "<framework>\\.venv\\Scripts\\python.exe" scripts\\voice_integration_test.py
"""
from __future__ import annotations

import asyncio
import json
import re
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import websockets

ROOT = Path(__file__).resolve().parents[1]
FDX = ROOT.parent / "Full Duplex Architecture Framework Plug and Play"
FPY = str(FDX / ".venv" / "Scripts" / "python.exe")
BPY = str(ROOT / "backend" / ".venv" / "Scripts" / "python.exe")
P = {"api": 8021, "fake": 8298, "voice": 8246, "engine": 8272, "bridge": 8202}
RESULTS: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, note: str = "") -> bool:
    RESULTS.append((name, ok, note))
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"   [{note[:110]}]" if note else ""), flush=True)
    return ok


def up(url: str, seconds: float = 45) -> bool:
    end = time.time() + seconds
    while time.time() < end:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status < 500:
                    return True
        except Exception:  # noqa: BLE001
            time.sleep(0.4)
    return False


def start() -> list[subprocess.Popen]:
    logs = Path(tempfile.mkdtemp(prefix="sajag_vit_"))
    db = logs / "test.db"
    procs: list[subprocess.Popen] = []

    def run(name, py, args, cwd, env):
        out = open(logs / f"{name}.log", "w", encoding="utf-8")
        procs.append(subprocess.Popen([py, *args], cwd=str(cwd), env=env, stdout=out, stderr=subprocess.STDOUT,
                                      creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)))

    api_env = {**os.environ, "DATABASE_URL": f"sqlite:///{db.as_posix()}", "BHAROSA_LLM": "off", "PYTHONIOENCODING": "utf-8"}
    run("api", BPY, ["-m", "uvicorn", "app.main:app", "--port", str(P["api"]), "--log-level", "warning"], ROOT / "backend", api_env)
    fenv = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONPATH": str(FDX / "core"),
            "FDX_ENV_FILE": str(FDX / "tests" / "offline.env"), "FDX_BRAIN": "http",
            "FDX_BRAIN_URL": f"http://127.0.0.1:{P['api']}/api/voice_turn",
            "FDX_DOMAIN_PACK": str(ROOT / "voice" / "pack.json"), "FDX_PRONOUNCE": str(ROOT / "voice" / "pronounce.json"),
            "FDX_VOICE_PORT": str(P["voice"]), "FDX_ENGINE_PORT": str(P["engine"]), "FDX_HOST_PORT": str(P["bridge"]),
            "FDX_VOICE_URL": f"ws://127.0.0.1:{P['voice']}/api/chat", "FDX_ENGINE_URL": f"ws://127.0.0.1:{P['engine']}",
            "FDX_VOICE_HEALTH": f"http://127.0.0.1:{P['voice']}/health", "FDX_LOG": "full"}
    for k in [k for k in fenv if k.startswith("FDX_") and k not in (
            "FDX_ENV_FILE", "FDX_BRAIN", "FDX_BRAIN_URL", "FDX_DOMAIN_PACK", "FDX_PRONOUNCE", "FDX_VOICE_PORT", "FDX_ENGINE_PORT",
            "FDX_HOST_PORT", "FDX_VOICE_URL", "FDX_ENGINE_URL", "FDX_VOICE_HEALTH", "FDX_LOG")]:
        fenv.pop(k)                                         # never let a live key leak into the offline run
    run("fake", FPY, ["-m", "uvicorn", "tests.fake_gateway:app", "--port", str(P["fake"]), "--log-level", "warning"], FDX,
        {**fenv})
    # the stand-in gateway listens on 8298 here; point the stack at it
    for k, v in (("FDX_GATEWAY_URL", f"http://127.0.0.1:{P['fake']}/openai/v1"), ("FDX_LLM_URL", f"http://127.0.0.1:{P['fake']}/openai/v1"),
                 ("FDX_ASR_KEY", "offline-test"), ("FDX_TTS_KEY", "offline-test"), ("FDX_LLM_KEY", "offline-test"),
                 ("FDX_ASR_MODEL", "qwen3-asr"), ("FDX_TTS_MODEL", "qwen3-tts"), ("FDX_TTS_CLONE", "full")):
        fenv[k] = v
    ok = check("sajag api up (fresh db)", up(f"http://127.0.0.1:{P['api']}/api/health"))
    ok &= check("stand-in gateway up", up(f"http://127.0.0.1:{P['fake']}/health"))
    run("voice", FPY, ["core/sidevoice/server.py", str(P["voice"])], FDX, fenv)
    ok &= check("voice service up", up(f"http://127.0.0.1:{P['voice']}/health"))
    run("engine", FPY, ["core/engine/engine.py", str(P["engine"])], FDX, fenv)
    ok &= check("engine up", up(f"http://127.0.0.1:{P['engine']}/health"))
    run("bridge", FPY, ["-m", "uvicorn", "host.app:app", "--port", str(P["bridge"]), "--log-level", "warning"], FDX, fenv)
    ok &= check("bridge up", up(f"http://127.0.0.1:{P['bridge']}/api/config"))
    print(f"  logs: {logs}")
    if not ok:
        raise SystemExit(stop(procs) or 1)
    return procs


def stop(procs):
    for p in procs:
        try:
            p.terminate()
            p.wait(5)
        except Exception:  # noqa: BLE001
            p.kill()


async def turn(ws, text: str, timeout: float = 25) -> dict:
    """Send a typed turn; collect the reply, captions, audio bytes until turn_complete."""
    await ws.send(json.dumps({"type": "text", "text": text}))
    got = {"reply": None, "caption": "", "audio": 0, "heard": None}
    end = time.time() + timeout
    while time.time() < end:
        try:
            m = await asyncio.wait_for(ws.recv(), max(0.1, end - time.time()))
        except asyncio.TimeoutError:
            break
        if isinstance(m, bytes):
            got["audio"] += len(m)
            continue
        j = json.loads(m)
        t = j.get("type")
        if t == "reply":
            got["reply"] = j
        elif t == "caption":
            got["caption"] += j.get("text", "")
        elif t == "heard":
            got["heard"] = j.get("text")
        elif t == "turn_complete" and got["reply"] is not None:
            break
    return got


def ops(reply: dict | None) -> list[dict]:
    return ((reply or {}).get("ui") or {}).get("ops") or []


def cards(reply: dict | None) -> list[str]:
    return [o["card"]["type"] for o in ops(reply) if o.get("op") == "card"]


async def journey():
    async with websockets.connect(f"ws://127.0.0.1:{P['bridge']}/ws/voice", max_size=None) as ws:
        ready = json.loads(await asyncio.wait_for(ws.recv(), 15))
        check("bridge ready with Meera + http brain", ready.get("assistant") == "Meera" and ready.get("brain") == "http", str(ready))
        r = await turn(ws, "My 2000 rupees payment to Sri Balaji failed")
        rep = r["reply"] or {}
        check("failed payment: brain answered", bool(rep.get("say")), rep.get("say", ""))
        check("failed payment: rights card on screen", "rights" in cards(rep) or "txn" in cards(rep), str(cards(rep)))
        check("failed payment: voice drives screen (navigate op)", any(o.get("op") == "navigate" for o in ops(rep)), str([o.get("op") for o in ops(rep)]))
        check("failed payment: answer is spoken", r["audio"] > 10000, f"{r['audio']} bytes")
        check("failed payment: captions follow the voice", len(r["caption"]) > 20, r["caption"])
        r = await turn(ws, "Raise a complaint for it")
        rep = r["reply"] or {}
        check("complaint: read-back before acting (clarification yes/no)", rep.get("kind") == "clarification" and "yes" in [o.lower() for o in rep.get("options", [])], rep.get("say", ""))
        r = await turn(ws, "yes")
        rep = r["reply"] or {}
        check("complaint: created on yes (case card)", "case" in cards(rep), rep.get("say", ""))
        r = await turn(ws, "Is this a scam: Dear customer your KYC expired, enter UPI PIN to receive refund of 4999 at paytm-kyc.xyz")
        rep = r["reply"] or {}
        check("scam check: scan card", "scan" in cards(rep), rep.get("say", ""))
        check("assistant never asks for a PIN/OTP", not re.search(r"\b(tell|give|send|share with) me (your )?(upi )?(pin|otp)|what is your (upi )?(pin|otp)", (rep.get("say") or "").lower()), rep.get("say", ""))
    with urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{P['api']}/api/cases", headers={"X-User-Id": "u_lakshmi"}), timeout=5) as resp:
        cases = json.loads(resp.read())
    check("the voice-created case is in the customer's case list", any(c.get("channel") == "voice" and c.get("id") != "BH-1038" for c in cases), str([c.get("id") for c in cases]))


def main():
    print("VOICE INTEGRATION (stand-in gateway + Satark brain)\n")
    procs = start()
    try:
        asyncio.run(journey())
    finally:
        stop(procs)
    n = sum(1 for _, ok, _ in RESULTS if ok)
    print(f"\n{n}/{len(RESULTS)} passed")
    sys.exit(0 if n == len(RESULTS) else 1)


if __name__ == "__main__":
    main()
