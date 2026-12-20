"use client";

/** Payment screenshot check: the merchant uploads what a customer showed her; the officer reviews the unsure ones. */
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { BadgeCheck, CheckCircle2, CircleHelp, ClipboardCheck, Clock3, ImagePlus, ImageUp, Link2, Loader2, MessageSquareText, ScanLine, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import type { SaathiCard } from "@/lib/types";
import { api, apiBase, type ScreenCheck, type ScreenSample, type ScreenView } from "@/lib/api";
import { cn } from "@/lib/format";

const BAND = {
  genuine: { label: "Payment is real", tone: "#059669", bg: "from-emerald-50", Icon: ShieldCheck },
  // Never "fake" to a merchant: anything not yet in her account is simply sent for a person to verify.
  review: { label: "Not in your account yet: we can verify it", tone: "#0A7FC0", bg: "from-sky-50", Icon: CircleHelp },
  fake: { label: "Not in your account yet: we can verify it", tone: "#0A7FC0", bg: "from-sky-50", Icon: CircleHelp },
} as const;

function Ring({ value, tone, size = 96, pending = false }: { value: number; tone: string; size?: number; pending?: boolean }) {
  const r = size / 2 - 8, c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E5ECF4" strokeWidth={8} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone} strokeWidth={8} strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - (pending ? 0.35 : value / 100)) }} transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center leading-none">
        {pending
          ? <div><Clock3 className="mx-auto size-6" style={{ color: tone }} /><div className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-slate-400">to verify</div></div>
          : <div><div className="text-[24px] font-black" style={{ color: tone }}>{value}%</div><div className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-slate-400">match</div></div>}
      </div>
    </div>
  );
}

/** Draws a plain UPI receipt (no brand artwork) so the three paths can be tried with this account's own data. */
function drawSample(s: ScreenSample): string {
  const W = 360, H = 560, cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#F4F7FB"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#FFFFFF"; g.beginPath(); g.roundRect(18, 40, W - 36, H - 80, 18); g.fill();
  g.fillStyle = "#16A34A"; g.beginPath(); g.arc(W / 2, 110, 30, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#fff"; g.lineWidth = 6; g.beginPath(); g.moveTo(W / 2 - 13, 110); g.lineTo(W / 2 - 3, 121); g.lineTo(W / 2 + 15, 99); g.stroke();
  g.textAlign = "center"; g.fillStyle = "#0F172A";
  g.font = "600 18px Arial"; g.fillText(s.status, W / 2, 170);
  if (s.edited) { g.font = "bold 40px 'Times New Roman'"; g.fillText(`₹${s.amount.toLocaleString("en-IN")}`, W / 2 + 7, 228); }
  else { g.font = "bold 38px Arial"; g.fillText(`₹${s.amount.toLocaleString("en-IN")}`, W / 2, 226); }
  g.font = "14px Arial"; g.fillStyle = "#64748B"; g.fillText(s.when, W / 2, 256);
  const rows: [string, string][] = [["Paid by", s.payer], ["Paid to", "Rekha Tiffin Centre"], ["UPI Ref No (UTR)", s.utr], ["Bank", "XXXX Bank ••4821"]];
  g.textAlign = "left";
  rows.forEach(([k, v], i) => {
    const y = 310 + i * 52;
    g.fillStyle = "#94A3B8"; g.font = "12px Arial"; g.fillText(k, 40, y);
    g.fillStyle = "#0F172A"; g.font = s.edited && k.startsWith("UPI") ? "15px Courier New" : "600 15px Arial"; g.fillText(v, s.edited && k.startsWith("UPI") ? 43 : 40, y + 20);
    g.fillStyle = "#EEF2F7"; g.fillRect(40, y + 32, W - 80, 1);
  });
  g.textAlign = "center"; g.fillStyle = "#94A3B8"; g.font = "11px Arial"; g.fillText("UPI payment receipt", W / 2, H - 56);
  return cv.toDataURL("image/png");
}

const readRaw = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(f); });
/** Phone screenshots can be several MB: keep the longest side at 1800 px (JPEG) so the upload and the reading stay fast. */
const readFile = async (f: File) => {
  const raw = await readRaw(f);
  if (f.size < 900_000) return raw;
  const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = raw; });
  const k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const cv = document.createElement("canvas"); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", 0.88);
};

export function ScreenCheckSheet({ open, onClose, onDone, onAsk }: { open: boolean; onClose: () => void; onDone?: (r: ScreenCheck) => void; onAsk?: (t: string) => void }) {
  const [appealing, setAppealing] = React.useState(false);
  const [img, setImg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [res, setRes] = React.useState<ScreenCheck | null>(null);
  const [samples, setSamples] = React.useState<ScreenSample[]>([]);
  const [typed, setTyped] = React.useState({ utr: "", amount: "" });
  const [err, setErr] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => { if (open) { api.screenSamples().then(setSamples).catch(() => {}); } else { setImg(null); setRes(null); setErr(null); setTyped({ utr: "", amount: "" }); } }, [open]);

  const run = React.useCallback(async (image: string | null, t?: { utr?: string; amount?: number }) => {
    setBusy(true); setErr(null); setRes(null);
    try {
      const r = await api.screenCheck({ image: image || undefined, ...(t || {}) });
      setRes(r); if (!r.need_typed) onDone?.(r);
    } catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong. Try again."); }
    finally { setBusy(false); }
  }, [onDone]);

  const pick = async (f?: File | null) => {
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) { setErr("Upload a PNG, JPG or WebP screenshot."); return; }
    const d = await readFile(f); setImg(d); run(d);
  };
  React.useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) pick(f); };
    window.addEventListener("paste", onPaste); return () => window.removeEventListener("paste", onPaste);
  });

  const band = res && !res.need_typed ? BAND[res.band] : null;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[66] flex items-start justify-center overflow-y-auto bg-[#0B1B33]/30 p-4 pt-[5vh] backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div initial={{ y: 18, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, opacity: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()} className="w-full max-w-[920px] overflow-hidden rounded-[26px] border border-white/70 bg-white shadow-[0_40px_90px_-30px_rgba(2,32,80,.55)]">
            <div className="flex items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-[#EAF6FD] to-white px-6 py-4">
              <span className="grid size-10 place-items-center rounded-2xl bg-[#012B72] text-white"><ScanLine className="size-5" /></span>
              <div className="flex-1">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#0A7FC0]">Scam X-Ray · payment screenshot</div>
                <h3 className="text-[18px] font-extrabold text-[#002E6E]">Did this money really reach you?</h3>
              </div>
              <button onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full hover:bg-slate-100"><X className="size-4" /></button>
            </div>

            <div className="grid gap-5 p-6 md:grid-cols-[300px_1fr]">
              {/* left: the screenshot */}
              <div>
                <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }} onClick={() => !img && fileRef.current?.click()}
                  className={cn("relative grid h-[400px] place-items-center overflow-hidden rounded-2xl border-2 border-dashed", img ? "border-slate-200 bg-slate-50" : "cursor-pointer border-[#9CD8F3] bg-[#F3FAFE] hover:bg-[#EAF6FD]")}>
                  {img ? <img src={img} alt="Uploaded screenshot" className="max-h-full max-w-full object-contain" /> : (
                    <div className="px-6 text-center">
                      <ImageUp className="mx-auto size-10 text-[#0A7FC0]" />
                      <div className="mt-3 text-[14px] font-bold text-[#002E6E]">Drop the customer’s screenshot</div>
                      <div className="mt-1 text-[12px] text-slate-500">or click to choose, or paste it (Ctrl+V)</div>
                    </div>
                  )}
                  {busy && img && (
                    <motion.div className="absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-[#00BAF2]/35 to-transparent" initial={{ top: "-15%" }} animate={{ top: ["-15%", "100%"] }} transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }} />
                  )}
                </div>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
                <div className="mt-3 flex gap-2">
                  <button onClick={() => fileRef.current?.click()} className="flex-1 rounded-full bg-[#012B72] px-3 py-2 text-[12.5px] font-semibold text-white hover:bg-[#0A3E95]">Upload screenshot</button>
                  {img && <button onClick={() => { setImg(null); setRes(null); }} className="rounded-full border border-slate-200 px-3 py-2 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-50">Clear</button>}
                </div>
                {!!samples.length && (
                  <div className="mt-3">
                    <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Or try one</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {samples.map((s) => (
                        <button key={s.key} onClick={() => { const d = drawSample(s); setImg(d); run(d); }}
                          className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:border-[#9CD8F3] hover:bg-[#F3FAFE]">{s.label}</button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* right: the answer */}
              <div className="min-w-0">
                {!res && !busy && !err && (
                  <div className="space-y-3">
                    <p className="text-[14px] leading-relaxed text-slate-600">A customer says they paid, but the money is not in your account? Upload their screenshot. Meera reads the <b>amount, UTR and time</b>, then checks them against the payments <b>you actually received</b>.</p>
                    {[["Confirmed", "The money is in your account (the only real proof). Hand over the goods.", "#059669"], ["Not in your account yet", "This does not mean anything is wrong. Raise a ticket and our Fraud Prevention Officer verifies it with the bank, within 2 working days.", "#0A7FC0"]].map(([k, v, c]) => (
                      <div key={k} className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-3">
                        <span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ background: c }} />
                        <div><div className="text-[12.5px] font-bold" style={{ color: c }}>{k}</div><div className="text-[13px] text-slate-600">{v}</div></div>
                      </div>
                    ))}
                    <div className="text-[11.5px] text-slate-400">The screenshot’s age is never counted against it. Under RBI’s T+1 rule, money taken but not credited goes back to the customer, with ₹100 a day for any delay.</div>
                  </div>
                )}
                {busy && (
                  <div className="space-y-3 pt-6">
                    {["Reading the amount, UTR and time", "Matching against payments you received", "Checking for signs of editing"].map((t, i) => (
                      <motion.div key={t} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.45 }} className="flex items-center gap-2.5 text-[14px] text-slate-600">
                        <Loader2 className="size-4 animate-spin text-[#0A7FC0]" />{t}…
                      </motion.div>
                    ))}
                  </div>
                )}
                {err && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-700">{err}</div>}
                {res?.need_typed && (
                  <div className="space-y-3">
                    <p className="text-[14px] text-slate-600">{res.say}</p>
                    <div className="flex gap-2">
                      <input value={typed.utr} onChange={(e) => setTyped({ ...typed, utr: e.target.value })} placeholder="UTR / UPI Ref No" className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
                      <input value={typed.amount} onChange={(e) => setTyped({ ...typed, amount: e.target.value })} placeholder="Amount ₹" inputMode="decimal" className="w-28 rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
                      <button onClick={() => run(null, { utr: typed.utr || undefined, amount: typed.amount ? Number(typed.amount.replace(/[^\d.]/g, "")) : undefined })}
                        className="rounded-xl bg-[#012B72] px-4 text-[13px] font-semibold text-white">Check</button>
                    </div>
                  </div>
                )}
                {res && band && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                    <div className={cn("flex items-center gap-4 rounded-2xl border bg-gradient-to-r to-white p-4", band.bg)} style={{ borderColor: band.tone + "40" }}>
                      <Ring value={res.score} tone={band.tone} pending={res.band !== "genuine"} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[15px] font-extrabold" style={{ color: band.tone }}><band.Icon className="size-5" />{band.label}</div>
                        <p className="mt-1 text-[13.5px] leading-relaxed text-slate-700">{res.say}</p>
                      </div>
                    </div>
                    {res.fields && (
                      <div className="grid grid-cols-2 gap-2 text-[12.5px] sm:grid-cols-4">
                        {[["Amount", res.fields.amount != null ? `₹${Number(String(res.fields.amount).replace(/[^\d.]/g, "")).toLocaleString("en-IN")}` : "not read"], ["UTR", res.fields.utr || "not read"], ["Time", res.fields.when || "not read"], ["Paid by", res.fields.payer || "not read"]].map(([k, v]) => (
                          <div key={k} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"><div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-slate-400">{k}</div><div className="truncate font-semibold text-slate-800">{v}</div></div>
                        ))}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      {res.good.map((g) => <div key={g} className="flex items-start gap-2 text-[13px] text-slate-700"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />{g}</div>)}
                      {res.bad.map((b) => <div key={b} className="flex items-start gap-2 text-[13px] text-slate-700"><CircleHelp className="mt-0.5 size-4 shrink-0 text-[#0A7FC0]" />{b}</div>)}
                      {(res.notes || []).map((n) => <div key={n} className="flex items-start gap-2 rounded-xl bg-[#EEF7FD] px-2.5 py-1.5 text-[12.5px] text-[#0B4A7A]"><CircleHelp className="mt-0.5 size-4 shrink-0 text-[#0A7FC0]" />{n}</div>)}
                    </div>
                    {!res.case_id && res.band !== "genuine" && res.id && (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                        <div className="text-[12.5px] text-slate-600">Think this is wrong, or want a person to confirm it? Raise a ticket: our Fraud Prevention Officer checks the reference with the customer’s bank and replies within 2 working days.</div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button disabled={appealing} onClick={async () => { setAppealing(true); try { const a = await api.screenAppeal(res.id!); setRes({ ...res, case_id: a.case_id, status: "in_review" }); toast.success(a.say); onDone?.(res); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not raise the ticket."); } finally { setAppealing(false); } }}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#012B72] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#0A3E95] disabled:opacity-60">
                            {appealing ? <Loader2 className="size-3.5 animate-spin" /> : <ClipboardCheck className="size-3.5" />}Raise a ticket and appeal</button>
                          {onAsk && <button onClick={() => { onClose(); onAsk(`Raise a ticket for screenshot ${res.id}`); }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#9CD8F3] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#0A5BB0] hover:bg-[#F3FAFE]"><MessageSquareText className="size-3.5" />Ask Meera to raise it (voice or chat)</button>}
                        </div>
                      </div>
                    )}
                    {res.case_id && (
                      <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
                        <ClipboardCheck className="size-5 shrink-0 text-amber-600" />
                        <div className="text-[13px] text-slate-700"><b>Complaint {res.case_id}</b> is with the Fraud Prevention Officer’s scrutiny desk. They check the UTR with the payer’s bank and reply on this complaint within 2 working days. If it is fraud, the payer is reported on 1930 and their account is flagged for freeze.</div>
                      </div>
                    )}
                  </motion.div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Fraud Prevention Officer: screenshots Meera was not sure about, newest first, with one-tap verdicts. */
export function ScrutinyQueue({ items, onChanged }: { items: ScreenView[]; onChanged: () => void }) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState<string | null>(null);
  const act = async (id: string, v: "genuine" | "fake") => { setBusy(id + v); try { await api.screenReview(id, v); onChanged(); } finally { setBusy(null); } };
  const tone = (b: string) => (b === "genuine" ? "#059669" : b === "review" ? "#D97706" : "#DC2626");
  return (
    <div id="scrutiny" className="flex min-h-[250px] flex-[1.5] flex-col rounded-[22px] border border-white/70 bg-white/90 p-3 shadow-[0_10px_30px_-18px_rgba(2,32,80,.35)]">
      <div className="flex items-center justify-between px-1 pb-2">
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Screenshot scrutiny</div>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-700">{items.filter((i) => i.status === "in_review").length} waiting</span>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {!items.length && <div className="px-1 py-6 text-center text-[12.5px] text-slate-400">No screenshots yet. Merchants’ unsure checks land here.</div>}
        {items.map((s) => (
          <div key={s.id} className={cn("flex gap-3 rounded-2xl border p-2.5", s.status === "in_review" ? "border-amber-200 bg-amber-50/40" : "border-slate-100 bg-white")}>
            {s.image ? <button onClick={() => setZoom(apiBase() + s.image)} className="h-[68px] w-[48px] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"><img src={apiBase() + s.image} alt={`Screenshot ${s.id}`} className="size-full object-cover" /></button>
              : <div className="grid h-[68px] w-[48px] shrink-0 place-items-center rounded-lg bg-slate-100 text-[9px] text-slate-400">typed</div>}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[12.5px]">
                <b className="text-slate-800">{s.id}</b><span className="font-black" style={{ color: tone(s.band) }}>{s.score}%</span>
                {s.case_id && <span className="text-slate-400">· {s.case_id}</span>}
              </div>
              <div className="truncate text-[12px] text-slate-600">{s.amount ? `₹${s.amount.toLocaleString("en-IN")}` : "?"} from {s.payer || "customer"} → {s.merchant || "merchant"}{s.utr ? ` · UTR ${s.utr}` : ""}</div>
              <div className="truncate text-[11.5px] text-slate-500">{(s.reasons.bad || [])[0] || (s.reasons.good || [])[0]}</div>
              {s.status === "in_review" ? (
                <div className="mt-1.5 flex gap-1.5">
                  <button disabled={!!busy} onClick={() => act(s.id, "genuine")} className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">{busy === s.id + "genuine" ? <Loader2 className="size-3 animate-spin" /> : <BadgeCheck className="size-3.5" />}Genuine</button>
                  <button disabled={!!busy} onClick={() => act(s.id, "fake")} className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60">{busy === s.id + "fake" ? <Loader2 className="size-3 animate-spin" /> : <ShieldAlert className="size-3.5" />}Fake: report and freeze</button>
                </div>
              ) : (
                <div className="mt-1 text-[11.5px] font-semibold" style={{ color: s.verdict ? tone(s.verdict) : tone(s.band) }}>
                  {s.verdict ? `Reviewed: ${s.verdict} · ${s.reviewer}` : s.band === "genuine" ? "Answered: real" : "Answered: likely fake"}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <AnimatePresence>
        {zoom && (
          <motion.div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setZoom(null)}>
            <img src={zoom} alt="Screenshot" className="max-h-[88vh] max-w-[90vw] rounded-2xl bg-white shadow-2xl" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


type XrayCard = Extract<SaathiCard, { type: "xray" }>;
const PART_ICON = { screenshot: ImageUp, message: MessageSquareText, link: Link2 } as const;
const PART_TONE = { ok: "#059669", warn: "#0A7FC0", bad: "#0A7FC0", unknown: "#64748B" } as const;

/** Meera's one-go Scam X-Ray answer: overall match confidence, then the screenshot, message and link verdicts. */
export function XrayView({ card, onAnswer }: { card: XrayCard; onAnswer?: (t: string) => void }) {
  const band = BAND[card.band];
  return (
    <div className="overflow-hidden rounded-2xl border bg-white" style={{ borderColor: band.tone + "40" }}>
      <div className={cn("flex items-center gap-3 bg-gradient-to-r to-white p-3", band.bg)}>
        <Ring value={card.score} tone={band.tone} size={72} pending={card.band !== "genuine"} />
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#0A7FC0]">Scam X-Ray · screenshot, message and link</div>
          <div className="flex items-center gap-1.5 text-[15px] font-extrabold" style={{ color: band.tone }}><band.Icon className="size-[18px]" />{card.title}</div>
          {card.case_id && <div className="mt-0.5 text-[12px] text-slate-600">Complaint <b>{card.case_id}</b> · Fraud Prevention Officer’s scrutiny desk</div>}
        </div>
        {card.image && <img src={apiBase() + card.image} alt="Checked screenshot" className="h-16 w-11 shrink-0 rounded-md border border-slate-200 object-cover" />}
      </div>
      <div className="grid gap-2 p-3 md:grid-cols-3">
        {card.band !== "genuine" && !card.case_id && card.screen_id && onAnswer && (
          <div className="flex flex-wrap items-center gap-2 md:col-span-3">
            <button onClick={() => onAnswer(`Raise a ticket for screenshot ${card.screen_id}`)} className="inline-flex items-center gap-1.5 rounded-full bg-[#012B72] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#0A3E95]"><ClipboardCheck className="size-3.5" />Raise a ticket and appeal</button>
            <span className="text-[11.5px] text-slate-500">Arjun Mehta, Fraud Prevention Officer · answer within 2 working days</span>
          </div>
        )}
        {card.parts.map((p, i) => {
          const Icon = PART_ICON[p.kind]; const tone = PART_TONE[p.verdict];
          return (
            <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 * i }}
              className="rounded-xl border border-slate-100 bg-slate-50/60 p-2.5">
              <div className="flex items-center gap-1.5 text-[12.5px] font-bold" style={{ color: tone }}>
                <Icon className="size-4 shrink-0" /><span className="truncate">{p.title}</span>
                {p.verdict === "unknown" && <CircleHelp className="size-3.5" />}
              </div>
              <ul className="mt-1 space-y-0.5">
                {p.lines.slice(0, 3).map((l) => <li key={l} className="text-[11.5px] leading-snug text-slate-600">• {l}</li>)}
              </ul>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/** The upload button next to the mic and the chat box: holds the screenshot for Meera, then tells her it is there. */
export function UploadShotButton({ onAsk, nudge, size = 44, label }: { onAsk: (t: string) => void; nudge?: boolean; size?: number; label?: boolean }) {
  const ref = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const pick = async (f?: File | null) => {
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) { toast.error("Upload a PNG, JPG or WebP screenshot."); return; }
    setBusy(true);
    try { const d = await readFile(f); await api.screenStage(d); toast.success("Screenshot sent to Meera"); onAsk("I've uploaded the screenshot."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not upload that image."); }
    finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  };
  return (
    <div className="flex shrink-0 flex-col items-center">
      <button onClick={() => ref.current?.click()} title="Upload a payment screenshot for Scam X-Ray" aria-label="Upload a screenshot"
        className={cn("relative grid place-items-center rounded-full border border-[#E2EAF3] bg-white/90 text-[#002E6E] transition hover:bg-[#F2F7FC]", nudge && "border-[#00BAF2] text-[#0A7FC0]")}
        style={{ width: size, height: size }}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-[18px]" />}
        {nudge && <span className="absolute inset-0 animate-ping rounded-full border-2 border-[#00BAF2]/60" />}
      </button>
      {label && <span className="mt-1 text-[10.5px] font-semibold text-[#6B7F99]">Screenshot</span>}
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
