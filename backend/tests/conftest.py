"""Test setup: an isolated SQLite DB and log dir, LLM off, before the app is imported."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="sajag_test_"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["BHAROSA_LOG_DIR"] = str(_TMP / "logs")
os.environ["BHAROSA_LLM"] = "off"
os.environ["BHAROSA_AUTO_ESCALATE"] = "0"  # tests call escalation.sweep() themselves

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app, reseed  # noqa: E402

AGENT = {"X-User-Id": "a_priya"}
FARIDA = {"X-User-Id": "u_farida"}


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def fresh(client):
    """A freshly seeded database for tests that change state."""
    reseed()
    return client
