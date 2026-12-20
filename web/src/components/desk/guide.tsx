"use client";
/* "How this helps you" guides: what a dashboard shows, why it matters, three steps, and questions that work
   (each one was checked against Meera's answers). Tap a question, type it, or say it. */
import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowUpRight, BadgeCheck, Copy, BookOpen, Building2, Headset, IndianRupee, Landmark, MapPin, PiggyBank, ShieldAlert, ShieldCheck, Scale, ClipboardList, X } from "lucide-react";

export type Guide = { key: string; title: string; icon: typeof BookOpen; what: string; helps: string; steps: string[]; asks: string[] };

export const MERCHANT_GUIDES: Guide[] = [
  { key: "money", title: "Today's money", icon: IndianRupee,
    what: "Your shop's money for today in one look: what came in by QR and Soundbox, what went out, what is still pending, and how much you can safely spend.",
    helps: "Know before you pay a supplier whether the money is really there. Pending money is not counted until it arrives, so you never spend money you do not have.",
    steps: ["Read today's earnings and how they compare with your usual day.", "Check Safe to spend. Bills that are due are already kept aside.", "Before a big payment, ask Meera if you can afford it."],
    asks: ["Can I pay my supplier 8000 rupees this week?", "How much can I safely spend today?", "How much did I earn this week?", "Which payments are still pending?", "Did my 1,500 from Anand Caterers come?"] },
  { key: "failed", title: "Failed payments", icon: Scale,
    what: "Every payment that failed or got stuck, whether the money left your account, and the RBI deadline for getting it back.",
    helps: "By RBI rules the bank must return failed money within a fixed time, or pay you ₹100 for every day it is late. Meera tracks that clock and raises the complaint for you.",
    steps: ["See which payment failed and whether money was debited.", "Check the RBI deadline and the compensation already owed.", "Say \"raise a complaint\". Meera reads it back and files it only after your yes."],
    asks: ["How much compensation am I owed?", "Raise a complaint for the 2,000 to Sri Balaji", "When will my money come back?", "Explain my RBI rights in simple words"] },
  { key: "twice", title: "Paid twice", icon: Copy,
    what: "Catches the same amount paid to the same person minutes apart, when the first payment showed no confirmation and you paid again. It also catches a customer who paid you twice.",
    helps: "Get the extra money back even if the shop is in another state and you have no phone number: they get a one-tap return request in their Paytm app. No reply in 48 hours, and it becomes a complaint with both payments as proof.",
    steps: ["No confirmation on screen? Ask Meera before you pay again.", "Paid twice already? Meera shows both payments and their UTRs.", "Say yes: the return request goes out and a complaint tracks it."],
    asks: ["My payment to Kaveri Gas Agency didn't show any confirmation. Should I pay again?", "I paid Kaveri Gas Agency twice by mistake. Get one back.", "Did I pay anyone twice by mistake?", "Priya Hegde paid me twice, return the extra"] },
  { key: "case", title: "My complaints", icon: ClipboardList,
    what: "Each complaint you raised, its stage, the last update and the deadline the bank must meet.",
    helps: "No calling customer care to chase it. You see the progress and the deadline, and if the bank is late you see the compensation you are owed.",
    steps: ["See the stage: raised, with the team, resolved.", "Check the deadline and the last update.", "Ask Meera any time, by voice or by typing."],
    asks: ["What is the status of my complaint?", "What happens next with my complaint?", "How much compensation am I owed?", "Raise a complaint for the 2,000 to Sri Balaji"] },
  { key: "scam", title: "Scam check", icon: ShieldAlert,
    what: "Paste or read out any SMS, link, UPI collect request or what a caller said. Meera checks it against known scam patterns and shows the exact words that are risky.",
    helps: "Stop the fraud before you pay. If you have already paid, the first two hours matter most: Meera starts the Golden Hour steps, with the 1930 helpline first.",
    steps: ["Say \"check this message\" and read it out, or paste it.", "See the verdict and the warning signs.", "Already paid? Say \"I was cheated\" and follow the Golden Hour steps."],
    asks: ["Check this message: Enter UPI PIN to receive refund of Rs 4999 for your cancelled order", "Is this link safe? paytm-kyc-update.xyz", "Check this message: Your electricity will be disconnected tonight. Call 9876543210 now", "I was cheated, I paid 8500 to a fake caller"] },
  { key: "save", title: "Savings goal", icon: PiggyBank,
    what: "Your goal, how much you have saved, your weekly pace and the date you will likely reach it.",
    helps: "Small amounts from daily sales add up. Change how you save and see the new finish date at once, or compare it with a small loan before you decide.",
    steps: ["See saved against target and the likely finish date.", "Change the plan: a fixed amount each week, or a share of every sale.", "Compare with a loan EMI before you borrow."],
    asks: ["How is my savings goal?", "Save 500 rupees every week for my goal", "Save 5 percent of every sale", "Can I take a loan of 20000 for 6 months?"] },
];

export const STAFF_GUIDES: Record<string, Guide> = {
  l1: { key: "l1", title: "Customer Care Officer desk", icon: Headset,
    what: "Your queue of merchant complaints, most urgent first, with the two-day promise clock on each case.",
    helps: "Fix what you can on first contact and hand over the rest before the promise breaks, with the history attached so the merchant never repeats her story.",
    steps: ["Read the queue, most urgent first.", "Open a case to see the payment, the merchant and the clock.", "Resolve or escalate it. Meera reads it back and acts only after your yes."],
    asks: ["Read my queue, most urgent first", "Which tickets will miss the two-day promise today?", "Open BH-1040", "Escalate BH-1040 to the Grievance desk"] },
  l2: { key: "l2", title: "Grievance Redressal Officer desk", icon: BadgeCheck,
    what: "Complaints escalated from customer care, the ones past the promise, and what each delay is costing in compensation.",
    helps: "Clear the costly cases first, and know when a case must go up to the Nodal Officer before it reaches the RBI.",
    steps: ["Open your escalations.", "Check which are past the promise and what they cost.", "Open the oldest case and resolve, reject or reassign it."],
    asks: ["Show my escalations", "Show tickets past the promise and how much compensation they are costing", "Open the oldest case"] },
  nodal: { key: "nodal", title: "Nodal Officer desk", icon: Landmark,
    what: "Every open case on the RBI clock, sorted by age: under 10 days, 10 to 20, 20 to 30, and past 30 days.",
    helps: "A case past 30 days can go to the RBI Ombudsman. You see those cases before that happens and can approve the compensation owed.",
    steps: ["Check the RBI clock.", "Open the oldest case.", "Approve the compensation. Meera reads it back first."],
    asks: ["How many cases are past day 20 and at risk of going to the RBI Ombudsman?", "Open BH-1041", "Approve compensation for BH-1041", "Show my queue"] },
  risk: { key: "risk", title: "Fraud Prevention Officer desk", icon: ShieldCheck,
    what: "Live fraud alerts with a risk score, the scam types rising this week, and where they are hitting on the map.",
    helps: "Freeze a fraudster's UPI ID while the money can still be saved, and warn merchants in the districts being hit.",
    steps: ["Read the highest-risk alerts.", "See which scam types are rising, and where.", "Freeze the UPI ID. Meera reads it back first."],
    asks: ["Show high-risk alerts", "Which scam types are rising this week, and where?", "Show fraud across Karnataka on the map", "Freeze the VPA in alert AL-1"] },
  field: { key: "field", title: "Field Officer desk", icon: MapPin,
    what: "Your beat: which merchants to visit first, which Soundboxes are offline, and who is eligible for a loan.",
    helps: "An offline Soundbox means a merchant misses payment alerts and can be cheated with a fake screenshot. Visit those shops first.",
    steps: ["Plan today's visits, longest gap first.", "Check which Soundboxes are offline.", "Tell eligible merchants about a loan on your visit."],
    asks: ["Plan today's visits, longest gap first", "Which Soundboxes on my beat are offline?", "Which merchants on my beat are eligible for a loan?"] },
  ops: { key: "ops", title: "Chief Secretary desk", icon: Building2,
    what: "The whole state: open complaints, turnaround against the RBI rule, satisfaction, fraud by district, and which team is slipping.",
    helps: "See a problem before it becomes an RBI complaint, and send one alert to every team in seconds.",
    steps: ["Ask how we are doing today.", "Open the map, or compare two districts.", "Find the slow team, then send a broadcast if needed."],
    asks: ["How are we doing today?", "Show me fraud and grievances across Bengaluru and the whole of Karnataka", "Which team is breaching the RBI turnaround, and by how much?", "How many cases have been auto-escalated?", "Send a broadcast to all teams about the KYC scam"] },
};

/** which merchant guide fits Meera's last answer */
export function merchantGuideFor(intent?: string): Guide | null {
  if (!intent) return null;
  const k = intent.startsWith("money.") ? "money"
    : intent === "payments.duplicate" || intent === "payments.pay_again" ? "twice"
    : intent === "payments.failed_rights" || intent === "payments.status" || intent === "payments.verify" ? "failed"
    : intent.startsWith("case.") ? "case"
    : intent.startsWith("trust.") ? "scam"
    : intent.startsWith("savings.") || intent.startsWith("credit.") ? "save" : "";
  return MERCHANT_GUIDES.find((g) => g.key === k) || null;
}

const NAVY = "#002E6E", SKY = "#00BAF2";

export function GuidePanel({ guide, onAsk, compact = false }: { guide: Guide; onAsk: (q: string) => void; compact?: boolean }) {
  const Icon = guide.icon;
  return (
    <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
      className="overflow-hidden rounded-[22px] border border-[#DCE8F3] bg-white/95 shadow-[0_18px_44px_-24px_rgba(0,46,110,.35)]">
      <div className="flex items-start gap-3 border-b border-[#EDF3F9] bg-gradient-to-r from-[#F2F9FE] to-white px-5 py-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: `linear-gradient(135deg, ${NAVY}, #0A5BB0)` }}><Icon className="size-5" /></span>
        <div className="min-w-0">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#0A7FC0]">How this helps you</div>
          <h3 className="text-[16px] font-extrabold text-[#002E6E]">{guide.title}</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{guide.what}</p>
        </div>
      </div>
      <div className="space-y-4 px-5 py-4">
        <div className="flex gap-2.5 rounded-xl bg-[#ECFBF4] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#0B5D3B]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" /><span><b>Why it matters: </b>{guide.helps}</span>
        </div>
        {!compact && (
          <ol className="grid gap-2 sm:grid-cols-3">
            {guide.steps.map((s, i) => (
              <li key={i} className="relative flex gap-2.5 rounded-xl border border-[#EDF3F9] bg-[#FAFCFE] px-3 py-2.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-bold text-white" style={{ background: i === 2 ? SKY : NAVY }}>{i + 1}</span>
                <span className="text-[12.5px] leading-snug text-slate-700">{s}</span>
              </li>
            ))}
          </ol>
        )}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-500">Try asking Meera</span>
            <span className="text-[11px] text-slate-400">tap, type or just say it</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {guide.asks.map((q) => (
              <button key={q} onClick={() => onAsk(q)}
                className="group flex items-start gap-2 rounded-xl border border-[#DCE8F3] bg-white px-3 py-2 text-left text-[12.5px] font-medium leading-snug text-[#123A6B] transition hover:-translate-y-0.5 hover:border-[#00BAF2]/60 hover:shadow-[0_8px_20px_-12px_rgba(0,186,242,.6)]">
                <span className="flex-1">&ldquo;{q}&rdquo;</span>
                <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-slate-400 transition group-hover:text-[#00BAF2]" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </motion.section>
  );
}

/** the "How to use" sheet from the header: every guide for this desk */
export function GuideSheet({ open, role, start, onClose, onAsk }: { open: boolean; role: string; start?: string; onClose: () => void; onAsk: (q: string) => void }) {
  const guides = role === "merchant" ? MERCHANT_GUIDES : STAFF_GUIDES[role] ? [STAFF_GUIDES[role]] : [];
  const [tab, setTab] = React.useState(0);
  React.useEffect(() => { setTab(Math.max(0, guides.findIndex((g) => g.key === start))); }, [role, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const g = guides[Math.min(tab, guides.length - 1)];
  return (
    <AnimatePresence>
      {open && g && (
        <motion.div className="fixed inset-0 z-[65] flex items-start justify-center bg-[#0B1B33]/25 p-4 pt-[8vh] backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div initial={{ y: 18, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, opacity: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="w-[min(780px,96vw)] max-h-[84vh] overflow-y-auto rounded-[26px] bg-[#F6FAFD] p-4 shadow-[0_30px_80px_-20px_rgba(0,46,110,.5)]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center gap-2 px-1">
              <BookOpen className="size-4 text-[#00BAF2]" />
              <span className="text-[14px] font-extrabold text-[#002E6E]">How to use this desk</span>
              <button onClick={onClose} aria-label="Close guide" className="ml-auto grid size-8 place-items-center rounded-full text-slate-500 hover:bg-white"><X className="size-4" /></button>
            </div>
            {guides.length > 1 && (
              <div className="mb-3 flex flex-wrap gap-1.5 px-1">
                {guides.map((x, i) => {
                  const I = x.icon;
                  return (
                    <button key={x.key} onClick={() => setTab(i)} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition ${i === tab ? "bg-[#002E6E] text-white shadow" : "bg-white text-slate-600 hover:text-[#002E6E]"}`}>
                      <I className="size-3.5" />{x.title}
                    </button>
                  );
                })}
              </div>
            )}
            <GuidePanel key={g.key} guide={g} onAsk={(q) => { onClose(); onAsk(q); }} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
