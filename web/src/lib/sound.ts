"use client";
// ---- Satark sound kit: all synthesised (no files), soft, and under 1.2 s so it never talks over Meera.
let ctx: AudioContext | null = null;
function ac(): AudioContext {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = ctx || new AC();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
/** A plucked note: quick attack, warm decay, a little second harmonic (marimba-ish). */
function pluck(c: AudioContext, hz: number, at: number, vol = 0.05, len = 0.5) {
  const o = c.createOscillator(); const o2 = c.createOscillator(); const g = c.createGain(); const g2 = c.createGain();
  o.type = "triangle"; o.frequency.value = hz; o2.type = "sine"; o2.frequency.value = hz * 4;
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  g2.gain.setValueAtTime(0.0001, at); g2.gain.exponentialRampToValueAtTime(vol * 0.25, at + 0.005); g2.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
  o.connect(g).connect(c.destination); o2.connect(g2).connect(c.destination);
  o.start(at); o2.start(at); o.stop(at + len + 0.05); o2.stop(at + 0.15);
}

/** Desk switch: a breath of filtered noise sweeping up, landing on a soft high pluck. */
export function whoosh() {
  try {
    const c = ac(); const t = c.currentTime;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.8), c.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const n = c.createBufferSource(); n.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(3200, t + 0.6);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    n.connect(bp).connect(g).connect(c.destination); n.start(t); n.stop(t + 0.8);
    pluck(c, 1046.5, t + 0.58, 0.045, 0.6);
  } catch { /* audio blocked */ }
}

/** Done / needs a look: two plucks, rising for good news, falling for a warning. */
export function chime(tone: "ok" | "warn" = "ok") {
  try {
    const c = ac(); const t = c.currentTime;
    const notes = tone === "ok" ? [659.25, 987.77] : [622.25, 466.16];
    notes.forEach((hz, i) => pluck(c, hz, t + i * 0.09, 0.055, 0.45));
  } catch { /* audio blocked */ }
}

/** Mic open (up) / closed (down): one short tick so you know Meera is listening or has stopped. */
export function micTick(up = true) {
  try {
    const c = ac(); const t = c.currentTime;
    pluck(c, up ? 880 : 587.33, t, 0.05, 0.22);
    pluck(c, up ? 1318.5 : 440, t + 0.06, 0.035, 0.25);
  } catch { /* audio blocked */ }
}

/** Voice goes live: a gentle rising A-major arpeggio with a soft pad underneath. */
export function goLive() {
  try {
    const c = ac(); const t = c.currentTime;
    [440, 554.37, 659.25, 880].forEach((hz, i) => pluck(c, hz, t + i * 0.075, 0.04, 0.9));
    const pad = c.createOscillator(); const lp = c.createBiquadFilter(); const pg = c.createGain();
    pad.type = "sawtooth"; pad.frequency.value = 220; lp.type = "lowpass"; lp.frequency.setValueAtTime(300, t); lp.frequency.exponentialRampToValueAtTime(1400, t + 0.8);
    pg.gain.setValueAtTime(0.0001, t); pg.gain.exponentialRampToValueAtTime(0.018, t + 0.3); pg.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    pad.connect(lp).connect(pg).connect(c.destination); pad.start(t); pad.stop(t + 1.25);
  } catch { /* audio blocked */ }
}

/** Something was filed / sent (a complaint raised, a report made): a bright three-note rise with an airy lift. */
export function sent() {
  try {
    const c = ac(); const t = c.currentTime;
    [523.25, 783.99, 1046.5].forEach((hz, i) => pluck(c, hz, t + i * 0.085, 0.05, 0.6));
    const o = c.createOscillator(); const g = c.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(1568, t + 0.26); o.frequency.exponentialRampToValueAtTime(2093, t + 0.5);
    g.gain.setValueAtTime(0.0001, t + 0.26); g.gain.exponentialRampToValueAtTime(0.015, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(c.destination); o.start(t + 0.26); o.stop(t + 0.95);
  } catch { /* audio blocked */ }
}

/** A chart, map or card pops onto the screen: one soft woody pop. */
export function pop() {
  try {
    const c = ac(); const t = c.currentTime;
    const o = c.createOscillator(); const g = c.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(760, t + 0.07);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.18);
  } catch { /* audio blocked */ }
}

/** Alarm for fraud: two falling notes, twice. */
export function alarm() { chime("warn"); window.setTimeout(() => chime("warn"), 280); }
