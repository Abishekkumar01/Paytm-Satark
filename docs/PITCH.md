# Paytm Satark — Aware. Assured. Always.

*Cross-Cutting Plays · trust, voice and credit for Paytm merchants*

## The one-line idea

A small shop owner running a tiffin stall shouldn't need to know RBI circulars, scam patterns or EMI maths to be safe with money.
**Satark knows them for her, shows its working, and talks with her in her language. She can even interrupt it.**

## Who we built for

**Rekha Shetty, 38, Rekha Tiffin Centre, Jayanagar, Bengaluru.** She takes about 40 QR payments a day, and her income
swings week to week. She speaks Kannada and Hindi. She has never heard of "TAT". She is our segment: **women entrepreneurs**, specifically women who run micro-businesses, take QR
payments, have irregular income and thin credit files. Women-led enterprises face the largest formal credit gap
(SIDBI–CRISIL 2025, via YourStory), which is why we picked them from the problem statement's list.

## The gaps (researched, not assumed)

| # | Gap | Evidence |
|---|---|---|
| 1 | **Rights are invisible.** A failed UPI debit must be reversed by **T+1**, and after that the bank owes **₹100 per day**, credited without the customer asking. Almost no customer knows this. | RBI circular DPSS.CO.PD No.629/02.01.014/2019-20 (20 Sep 2019), Annex; Integrated Ombudsman Scheme 2021 |
| 2 | **Fraud is time-critical, and people panic.** 12.64 lakh UPI frauds and ₹981 cr lost in FY25. Reports to 1930 inside the first ~2 hours give a 70–80% chance of freezing the money, versus 15–20% later (operator estimates). | Finance Ministry replies in Parliament; Mumbai 1930 cell reports |
| 3 | **Warnings don't explain.** A "suspicious" label without a reason doesn't teach the customer and doesn't build trust. | Product research hypothesis |
| 4 | **Chatbots answer, they don't do.** Servicing still means screens, menus and English jargon. | Problem statement 2 |
| 5 | **Financial products ignore irregular income.** Fixed savings plans and EMI checks assume a salary. Payments, credit, insurance and savings sit in separate silos. | Problem statement 3 |

## What Satark does (each feature answers a gap)

| Feature | Gap | What it does | Where AI is (and isn't) |
|---|---|---|---|
| **Rights Clock** | 1 | Every failed or pending payment gets a live countdown to its RBI deadline. After the deadline, a compensation meter ticks up ₹100/day, and an Ombudsman button appears when she becomes eligible | No AI. A deterministic rules engine with the circular cited |
| **Complaint with a transparent timeline** | 1, 4 | Raised by voice in one sentence, read back, confirmed with "yes". The support desk sees it live, and her phone updates live | AI turns her words into the case category; the rules decide everything else |
| **Golden Hour Mode** | 2 | "I've been scammed" starts a timer from the fraud time. Five guided steps: call 1930, freeze, report on cybercrime.gov.in, dispute, keep evidence. Her panicked story becomes a ready-to-paste police report | AI extracts the amount, time, channel and handle from free speech; any amount it returns must appear in her words |
| **Scam X-Ray** | 3 | Paste or forward an SMS, a collect request or a link. Every red flag is highlighted *inside the message* with a one-line reason. The result shows what was checked and what wasn't | 15+ explainable rules make the verdict; AI may only add a plain-language summary |
| **Trust Receipt** | 3 | Every recommendation shows: what we saw → what we suggest → why → what could go wrong → next steps, plus verified vs not verified | — |
| **Meera, full-duplex voice + chat** | 4 | Talk any time and interrupt any time, with barge-in in about 0.2 s. The voice *drives the screen*: it opens her payment, highlights the clock and fills the planner. Chat in English, Hindi or Kannada | AI picks one intent from a closed list; numbers come from code. Sovereign models: Kyutai STT + qwen3-asr + qwen3-tts on our own GPUs |
| **Safe-to-Spend** | 5 | Balance − bills due this week − buffer. Pending money is *never* counted until it arrives | Deterministic |
| **Galla smart savings** | 5 | Save a % of every QR sale, so lean weeks save less automatically. A Monte-Carlo bootstrap of her own past weeks gives the honest ETA: fast, likely and slow | Deterministic simulation (2,000 runs) |
| **EMI Safety Check** | 5 | The EMI is tested against her *leanest* month, not her average: comfortable, stretch or risky, plus the largest safe loan | Deterministic. No eligibility decision; RBI Digital Lending / KFS noted |
| **Ask-the-Policy** | 5 | "Is rain-damaged stock covered?" gives a yes/no/partly answer with the exact clause quoted. Premiums are shown *per day* (₹4/day) because she earns daily | BM25 retrieval picks the clause; AI may rephrase but cannot change the verdict |
| **Trust Desk + Trust Pulse** | 1 | The agent console has a TAT-breach-sorted queue, AI case summaries and suggested replies, and a full audit trail. Trust becomes a number: TAT compliance %, compensation accrued and avoidable, scams flagged, self-serve deflection | AI summary marked "AI-assisted" |

## Why this makes economic sense for Paytm

- **Compensation avoided:** the desk sees which cases will breach the TAT in the next 6 hours, and the console prices
  the cost of waiting (₹100 per case per day).
- **Fewer repeat contacts:** customers who can *see* the deadline and the next step stop calling to ask "what's
  happening". The self-serve deflection rate is tracked.
- **Fraud loss prevented:** every minute counts. Golden Hour Mode shortens the time to report and hands over a
  complete report.
- **Trust as acquisition:** "the app that tells you your rights" is a reason to choose Paytm, and it is built on
  rules Paytm already has to follow.
- **Responsible credit and insurance distribution:** stress-tested EMIs and plain-language policies mean fewer
  defaults and fewer rejected claims.

## Architecture (one picture)

```
 Phone / laptop browser ── Next.js 15 PWA (customer app + Trust Desk), motion, Recharts
        │  REST + WebSocket events                        │  full-duplex audio (PCM16, always-open mic)
        ▼                                                 ▼
 Satark API (FastAPI, :8020)  ◄──── brain HTTP ────  FDX bridge :8200 → engine :8270 → voice :8244
   rules/  tat · finance · savings(MC) · credit · scam · golden_hour · insurance(BM25)
   brain/  closed-intent router (EN + romanised HI/KN + scripts) · session state · read-back/yes
   ai/     qwen (sovereign gateway) for intent fallback · extraction · plain-language — with rule fallback
   audit/  AUD-/ERR-/REQ- ids · JSONL + DB · Trust Desk viewer
   db      SQLite (DATABASE_URL → Postgres)
```

Guardrails: no model writes a number. Actions need a read-back and a "yes". The assistant never asks for a PIN or
OTP, never names a model and never promises a refund. Every action is audited with an id.

## Walkthrough (≈3½ minutes)

1. **(15 s) Hook.** Home screen: "Rekha's ₹2,000 to her supplier failed two days ago. Her bank owes her money and
   she doesn't know it."
2. **(25 s) Rights Clock.** The red card: the deadline passed, ₹100 compensation owed so far, ticking.
3. **(60 s) Meera, full duplex.** Tap the orb: "My two thousand rupee payment failed." Meera answers and the screen
   jumps to the payment. *Interrupt it mid-sentence*: "Raise a complaint." Read-back → "Yes." Case BH-xxxx created.
4. **(30 s) Trust Desk.** Switch to the console: the case is at the top, sorted by breach risk, with the AI summary.
   Priya marks it *In review*, then *Resolved*. The customer phone updates live and the compensation is credited.
5. **(30 s) Scam X-Ray.** Paste "enter UPI PIN to receive refund…" and the red flags light up inside the message.
6. **(20 s) Golden Hour.** "Someone took ₹8,500 after I shared an OTP": a timer, five steps, a report ready to paste.
7. **(30 s) Grow.** Galla fan chart ("most likely by March"), EMI stress-test on the lean month, and "₹4/day"
   insurance with the clause quoted.
8. **(10 s) Close.** "Paytm Satark: trust you can see, help you can talk to, money that fits her week."
