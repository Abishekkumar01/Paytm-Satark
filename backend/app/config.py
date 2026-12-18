"""Runtime configuration (env-driven, no secrets stored here).

WHY: one place for paths and switches so tests can point the app at a temp DB and logs
without monkeypatching modules all over the code base.
"""
from __future__ import annotations

import os
from pathlib import Path
from zoneinfo import ZoneInfo

APP_NAME = "Paytm Satark"
APP_TAGLINE = "Aware. Assured. Always."
ASSISTANT_NAME = "Meera"
VERSION = "1.0.0"
DISCLAIMER = "Concept demo · synthetic data · not an official Paytm product"

IST = ZoneInfo("Asia/Kolkata")

BACKEND_DIR = Path(__file__).resolve().parent.parent
LOG_DIR = Path(os.environ.get("BHAROSA_LOG_DIR", BACKEND_DIR / "logs"))
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{(BACKEND_DIR / 'bharosa.db').as_posix()}")

FDX_ENV_PATH = Path(os.environ.get(
    "BHAROSA_FDX_ENV",
    r"c:\Users\iamab\Desktop\Paytm\Full Duplex Architecture Framework Plug and Play\env\fdx.env",
))
LLM_MODE = os.environ.get("BHAROSA_LLM", "auto").lower()  # "off" disables every model call
LLM_TIMEOUT_S = 6.0

DEFAULT_USER = "u_lakshmi"
SEED = 42


def audit_log_path() -> Path:
    return LOG_DIR / "audit.jsonl"


def error_log_path() -> Path:
    return LOG_DIR / "errors.jsonl"
