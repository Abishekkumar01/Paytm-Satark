# Paytm Satark: research brief (Dec 2026)

Who we build for:
- **Client:** Paytm.
- **Primary users:** women entrepreneurs who run micro-businesses, e.g. Rekha, who runs a tiffin centre in Bengaluru.
- **Secondary users:** Paytm's grievance, risk, field and zonal teams who serve her.

Tags: [V] means I read it on the primary page; [R] means it is reported or secondary. Verify [R] items before putting them on a slide.

## 1. Paytm today
- **Consumer app (Nov 2025 redesign)** [V]
  - What it has: total balance across banks, AI spend tags, Hide Payments, UPI statements, personal UPI IDs, and Gold Coins.
  - What it lacks: no fraud alerts, no conversational assistant, no languages called out.
  - Source: paytm.com/blog/artificial-intelligence/paytm-all-new-app-experience-is-live-here-are-10-features-you-shouldnt-miss
- **Help and fraud reporting** [R]
  - Path: Profile → Help & Support → category → Report a Fraud. Roughly 4–6 taps.
  - Help is a chat that escalates to an agent.
  - Money lost means the customer is sent to cybercrime.gov.in.
- **Paytm for Business** [R]
  - Settlements are shown by date. A delayed settlement means calling the 24x7 helpline.
  - Soundbox announces payments in 11 languages, Kannada included.
  - AI Soundbox (Oct 2025) [R]. Q1 FY27 says it is used for onboarding, servicing and insights [V].
  - There is no voice in the merchant app itself.
- **Scale, Q1 FY27** [V]
  - 8.0 Cr monthly transacting users.
  - 5.0 Cr merchants, of which 1.57 Cr have devices.
  - ₹7.1 lakh Cr merchant GMV.
  - Source: paytm.com/document/ir/financial-results/fy2026-27/Paytm_Q1_FY27_Agent_Datapack.md
- **Regulation**
  - RBI cancelled Paytm Payments Bank's licence on 24 Apr 2026 [V].
  - The entities we model are One97 (the app) and PPSL (the payment aggregator, authorised Dec 2025) [R].

## 2. The grievance ladder we model
| Step | Promise | Source |
|---|---|---|
| L1 Help & Support | first reply within 2 h, resolved within 2 business days | paytm.com/company/grievance [V] |
| L2 Customer Resolution Team | first reply within 24 h, resolved within 2 business days | same [V] |
| Principal Nodal Officer + Internal Ombudsman | rejected cases auto-escalate by day 20; final reply by day 30 | RBI IO Directions 2023/2026 [V] |
| RBI Integrated Ombudsman (RB-IOS 2026, from 1 Jul 2026) | if there is no reply in 30 days or the customer is unhappy; up to ₹30 lakh + ₹3 lakh | rbi.org.in FAQ [V] |
| Failed UPI credit | reversal by T+1, then ₹100 per day, credited without a complaint | RBI TAT circular, 2019 [R] |

## 3. Pain
- **UPI fraud**: FY24 13.42 lakh cases, ₹1,087 Cr; FY25 12.64 lakh cases, ₹981 Cr [R].
- **Cyber fraud overall** [R]:
  - ₹22,845 Cr lost in 2024.
  - 1930 / CFCFRMS has saved more than ₹11,158 Cr; speed of reporting is what saves money.
- **RBI Ombudsman complaints** [R]:
  - 13.34 lakh in FY25.
  - Failed digital transactions and delayed refunds are among the top complaints.
- **Scams aimed at merchants**: fake payment screenshots, refund collect requests, QR swaps, fake KYC calls, screen-share apps.
- **Support pain**:
  - chatbots that close tickets;
  - customers bounced between the app, the bank and the merchant;
  - English-first support.

## 4. Segment: women entrepreneurs (micro-businesses)
We picked women entrepreneurs from the problem statement's list. These figures show why the gap is widest for them:
- 18% of women's bank accounts are inactive, against 11% for men (Global Findex 2025) [R].
- 25% of women micro-entrepreneurs borrow a phone for their business (GSMA) [R].
- NPCI "UPI for Her" puts the addressable market at about 200M women [R].
- 57% of women entrepreneurs were unaware of UPI-based offerings [R].
- Mudra loans [R]:
  - About 68% of accounts go to women.
  - Women get only about 37% of the amount.

## 5. Gap → our feature (all three problem statements)
| Problem | Gap | Paytm Satark feature |
|---|---|---|
| Trust | Trust is invisible; tickets close with no deadline; customers don't know their RBI rights | **Trust Receipt** (RBI clock + compensation owed + next escalation step)<br>**Golden Hour** fraud flow with 1930<br>**Scam X-ray**<br>**fake-screenshot check**<br>**live ops ladder**, so a complaint never goes quiet |
| Conversations, not screens | No voice servicing; English-first chatbots | **Meera** full-duplex voice plus ChatGPT-style chat in English and Kannada, interruptible:<br>- raise and track complaints<br>- settlement and refund status<br>- afford and safe-to-spend<br>- loans and insurance questions<br>- staff can work their whole queue by voice |
| Underserved: women entrepreneurs | No single bundle for small shops; shared phones; small loans | One bundle across **payments** (health, failed payments), **savings** (goal from daily sales), **credit** (cash-flow check, plain-words EMI), **insurance** (ask your policy); trusted contact |

Ranked by judge impact:
1. Trust Receipt
2. Golden Hour
3. Meera voice servicing
4. Fake-screenshot check
5. Cash-flow credit
6. Scam X-ray
7. Voice insurance claim
8. Sales round-up savings
9. Voice collections
10. Shared-phone private mode

## 6. Roles in the operations console
| Role | Who | Example questions |
|---|---|---|
| Merchant | Rekha Shetty | "Did ₹500 from Ramesh really come?", "Someone just took money from me", "Can I afford a ₹8,000 fridge?" |
| L1 Customer Care Officer | Rohit Sharma | "Read my queue, most urgent first", "Escalate BH-1040 to L2" |
| L2 Grievance Redressal Officer | Priya Nair | "Show tickets past the promise and the compensation they cost" |
| L3 Nodal Officer | Neha Kulkarni | "How many cases are past day 20 and at risk of going to the RBI Ombudsman?" |
| Fraud Prevention Officer | Arjun Mehta | "Show high-risk alerts targeting small merchants", "Freeze the top alert" |
| Field Officer | Sunil Yadav | "Which Soundboxes on my beat are offline?" |
| Chief Secretary | Vikram Hegde | "Show me fraud and grievances across Bengaluru and the whole of Karnataka" |

People and operating numbers come from the seeded data set.
