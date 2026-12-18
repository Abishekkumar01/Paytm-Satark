# Paytm Satark — backend API

*Aware. Assured. Always.* This is the FastAPI backend for **Paytm Satark**, a trust-first, conversational money companion for women micro-merchants. Its voice/chat assistant is called **Vani**.

> Concept demo · synthetic data · not an official Paytm product.

The contract is `../docs/SPEC.md`. Every route and JSON shape there is implemented, and `app/schemas.py` mirrors it. New fields may be added there, but existing ones are never renamed or removed.

## Run

```powershell
cd bharosa\backend
uv venv --python 3.11 .venv
uv pip install --python .venv/Scripts/python.exe -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --port 8020
```

- On the first start, the app creates `bharosa.db` (SQLite) and seeds it deterministically.
- `POST /api/demo/reset` reseeds everything.
- OpenAPI docs are at http://127.0.0.1:8020/docs.

| Env var | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | `sqlite:///backend/bharosa.db` | Any SQLAlchemy URL, e.g. Postgres |
| `BHAROSA_LLM` | `auto` | Set to `off` to disable every model call |
| `BHAROSA_FDX_ENV` | the framework's `env/fdx.env` | Where `FDX_LLM_URL/KEY/MODEL/INSECURE` are read from. Key values are never logged or returned |
| `BHAROSA_LOG_DIR` | `backend/logs` | Where `audit.jsonl` and `errors.jsonl` are written |

## Test

```powershell
.venv\Scripts\python -m pytest -q
```

Tests run against a temporary database and log folder, with the LLM off. They cover:

- the seed invariants;
- the TAT, EMI, savings, golden-hour and number-parsing rules;
- the scam and insurance engines;
- user isolation;
- the case and agent status transitions, including the WebSocket pushes;
- the error envelope and request ids;
- the brain's conversation flows, in en, hi and kn;
- the exact body the voice bridge sends.

## Architecture

```
app/
  main.py         app, CORS (localhost and 127.0.0.1 on any port), X-Request-Id middleware, error envelope, WS /ws/events, seeding
  config.py       APP_NAME = "Paytm Satark", paths, switches
  db.py models.py SQLAlchemy 2 (timezone-aware datetimes; IST re-attached on read)
  schemas.py      pydantic mirror of SPEC §5 (+ request bodies)
  services.py     shared domain layer: txn/case serialisation, case create/dedupe, transitions, resolution side effects
  gh_service.py   Golden Hour orchestration (extract → timer → p1 fraud case → report)
  audit.py        AUD- events → logs/audit.jsonl + audit_events table (thread-safe)
  events.py       in-process pub/sub hub for WebSockets (customers get their own events, agents get all)
  i18n.py         en/hi/kn display templates, Indian money format, TTS-safe `say`
  textnum.py      amounts from "₹2,000", "2k", "two thousand", "do hazaar", "eradu saavira"
  seed.py         Random(42), "now" = real IST time
  rules/
    tat.py          RBI TAT rules (T+1 / T+5, ₹100/day, Ombudsman after 30 days)
    finance.py      balance, Safe-to-Spend, summary (heatmap, CV volatility, P10 lean week), afford check
    savings.py      bootstrap Monte Carlo (2000 runs, fixed seed) → p10/p50/p90 weeks + 52-week fan
    credit.py       reducing-balance EMI, schedule, lean-month stress test
    scam.py         Scam X-Ray: 18 named regex patterns with character spans, weighted verdict
    golden_hour.py  narrative extraction, window, steps, cybercrime report text
    insurance.py    hand-written BM25 + synonyms over clauses → cited, tag-based verdict
  ai/llm.py       OpenAI-compatible gateway client: 6 s timeout, circuit breaker (2 fails → 60 s off)
  brain/
    intents.py      closed intent list, keyword rules (English, romanised and script Hindi/Kannada), language detection
    core.py         session state, handlers → BrainReply (say/display/kind/options/ui ops/suggestions)
  routers/        core (health/me/txns/finance/savings/credit/insurance), trust, cases (+agent), ops (chat/voice/audit/errors/reset)
```

### AI only where it is needed

**Every number, name and id comes from deterministic code.** The model is optional, and the app behaves the same without it; health then reports `llm: "down"` or `"off"`. It is called in only four places, and each has a check:

1. **Intent.** Only when every rule returns `unknown`. The answer must be one intent from the closed list, and any amount must appear in the user's text.
2. **Golden Hour extraction.** A value the model returns is kept only if it can be found in the narrative.
3. **Wording.** A plain-language rewrite of a policy answer, or a one-line scam summary. `covered`, the flags and the verdict never change, and a rewrite that introduces a new number is dropped.
4. **Case summary for agents.** The model may polish the deterministic summary, under the same rule against new numbers.

`ai_used` on each response says whether the model contributed.

### Vani's safety rules

- Vani never asks for a PIN or OTP. If someone tries to give one, it stops them (`kind: "refusal"`), and audit logs mask PIN-like digits.
- It never names a model or vendor.
- It never promises a refund. It states the legal deadline and any compensation already owed.
- A complaint or a savings change always needs a read-back (`kind: "clarification"`, `options: ["yes","no"]`, a confirm card) and an explicit "yes". A duplicate request returns the existing open case.

## Logs and finding an error by its id

- Every response carries `X-Request-Id: REQ-yyyymmdd-XXXXXXXX`.
- Every 4xx/5xx returns `{"error": {"id": "ERR-…", "code", "message", "request_id"}}`. The same entry, with the stack trace for a 5xx, is appended to `logs/errors.jsonl`. Front-end errors sent to `POST /api/client-log` land in the same file.
- Every state change and every chat/voice turn goes to `logs/audit.jsonl` and to the `audit_events` table.

To find an error from the id a user saw:

```powershell
Select-String -Path logs\errors.jsonl -Pattern "ERR-20261219-7KQ2M9XA"
```

Or open `GET /api/errors?limit=50`. To see everything that happened in that request, search `audit.jsonl` for its `request_id`.

## Sources (validate before any production use)

- RBI circular DPSS.CO.PD No.629/02.01.014/2019-20 (20 Sep 2019): TAT harmonisation and compensation for failed transactions.
- Reserve Bank – Integrated Ombudsman Scheme, 2021 (https://cms.rbi.org.in).
- RBI Digital Lending Directions: Key Fact Statement.
- 1930 helpline and https://cybercrime.gov.in; Sanchar Vani – Chakshu.
