"use client";
// ---- Satark sound kit. Everything is synthesised (no files): pure sine tones with soft fades, a gentle low-pass and
// a little room echo, so every cue is round and calm rather than clicky. All cues are short (under ~1 s) and quiet,
// so they never talk over Meera.
let ctx: AudioContext | null = null;
let bus: GainNode | null = null;

function ac(): AudioContext {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = ctx || new AC();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** The shared output: low-pass (no harsh highs) + a soft echo for a sense of space. */
function out(c: AudioContext): GainNode {
  if (bus) return bus;
  const input = c.createGain(); input.gain.value = 1;
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 4200; lp.Q.value = 0.5;
  const master = c.createGain(); master.gain.value = 0.9;
  const delay = c.createDelay(1); delay.delayTime.value = 0.14;
  const fb = c.createGain(); fb.gain.value = 0.22;
  const wet = c.createGain(); wet.gain.value = 0.16;
  const damp = c.createBiquadFilter(); damp.type = "lowpass"; damp.frequency.value = 2400;
  input.connect(lp); lp.connect(master); master.connect(c.destination);
  lp.connect(delay); delay.connect(damp); damp.connect(fb); fb.connect(delay); damp.connect(wet); wet.connect(c.destination);
  bus = input;
  return bus;
}

/** One soft bell-like note: a sine with a quiet octave above, gentle attack, smooth tail. */
function note(c: AudioContext, hz: number, at: number, vol = 0.06, len = 0.6, glideTo?: number, glideT = 0.14) {
  const o = c.createOscillator(); const g = c.createGain();
  o.type = "sine"; o.frequency.setValueAtTime(hz, at);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + glideT);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.018); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out(c)); o.start(at); o.stop(at + len + 0.05);
  // a faint octave gives it a glassy, bell-like colour without any edge
  const o2 = c.createOscillator(); const g2 = c.createGain();
  o2.type = "sine"; o2.frequency.setValueAtTime(hz * 2, at);
  if (glideTo) o2.frequency.exponentialRampToValueAtTime(glideTo * 2, at + glideT);
  g2.gain.setValueAtTime(0, at); g2.gain.linearRampToValueAtTime(vol * 0.18, at + 0.012); g2.gain.exponentialRampToValueAtTime(0.0001, at + len * 0.55);
  o2.connect(g2).connect(out(c)); o2.start(at); o2.stop(at + len + 0.05);
}

/** Desk switch: a soft airy sweep that settles on one clear note. */
export function whoosh() {
  try {
    const c = ac(); const t = c.currentTime;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.7), c.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / d.length);
    const n = c.createBufferSource(); n.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(2200, t + 0.55);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 0.22); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
    n.connect(bp).connect(g).connect(out(c)); n.start(t); n.stop(t + 0.7);
    note(c, 783.99, t + 0.48, 0.045, 0.7);
  } catch { /* audio blocked */ }
}

/** Done / needs a look: two notes, rising for good news, gently falling for a warning. */
export function chime(tone: "ok" | "warn" = "ok") {
  try {
    const c = ac(); const t = c.currentTime;
    const notes = tone === "ok" ? [659.25, 987.77] : [698.46, 587.33];
    notes.forEach((hz, i) => note(c, hz, t + i * 0.11, 0.06, 0.55));
  } catch { /* audio blocked */ }
}

/** Mic on (a soft rising "bloop") / off (the same, falling): Meera is listening, or has stopped. */
export function micTick(up = true) {
  try {
    const c = ac(); const t = c.currentTime;
    if (up) { note(c, 523.25, t, 0.07, 0.38, 1046.5, 0.16); note(c, 1318.5, t + 0.12, 0.03, 0.45); }
    else note(c, 880, t, 0.06, 0.36, 440, 0.16);
  } catch { /* audio blocked */ }
}

/** Voice goes live: a gentle rising major chord, like a phone coming to life. */
export function goLive() {
  try {
    const c = ac(); const t = c.currentTime;
    [523.25, 659.25, 783.99].forEach((hz, i) => note(c, hz, t + i * 0.09, 0.05, 0.9));
    note(c, 1046.5, t + 0.3, 0.035, 1.0);
  } catch { /* audio blocked */ }
}

/** Something was filed or sent (a complaint raised, money frozen): a bright, satisfying three-note rise. */
export function sent() {
  try {
    const c = ac(); const t = c.currentTime;
    [587.33, 880, 1174.66].forEach((hz, i) => note(c, hz, t + i * 0.1, 0.055, 0.7));
  } catch { /* audio blocked */ }
}

/** A chart, map or card arrives on screen: one soft, rounded drop. */
export function pop() {
  try {
    const c = ac(); const t = c.currentTime;
    note(c, 520, t, 0.04, 0.22, 780, 0.07);
  } catch { /* audio blocked */ }
}

/** Fraud alert: two calm falling notes, twice. Serious, never shrill. */
export function alarm() { chime("warn"); window.setTimeout(() => chime("warn"), 320); }
