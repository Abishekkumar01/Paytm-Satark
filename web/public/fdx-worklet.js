// The microphone, off the main thread: whatever rate the browser records at -> 16 kHz PCM16 mono, in 40 ms frames.
class FDXMic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;      // e.g. 48000 / 16000 = 3
    this.pos = 0;                         // where the next output sample falls in the input stream
    this.prev = 0;                        // the last input sample of the block before (for interpolation)
    this.out = new Int16Array(640);       // 40 ms at 16 kHz
    this.n = 0;
    this.sum = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    // a light low-pass (3-tap average) before picking samples, then linear interpolation
    for (; this.pos < ch.length; this.pos += this.ratio) {
      const i = Math.floor(this.pos), f = this.pos - i;
      const a = i === 0 ? this.prev : ch[i - 1], b = ch[i], c = i + 1 < ch.length ? ch[i + 1] : ch[i];
      const s0 = (a + 2 * b + c) / 4, s1 = (b + 2 * c + (i + 2 < ch.length ? ch[i + 2] : c)) / 4;
      const s = Math.max(-1, Math.min(1, s0 + (s1 - s0) * f));
      this.out[this.n++] = s < 0 ? s * 32768 : s * 32767;
      this.sum += s * s;
      if (this.n === this.out.length) {
        const level = Math.sqrt(this.sum / this.n);
        const buf = this.out.buffer.slice(0);
        this.port.postMessage({ pcm: buf, level }, [buf]);
        this.n = 0;
        this.sum = 0;
      }
    }
    this.pos -= ch.length;
    this.prev = ch[ch.length - 1];
    return true;
  }
}
registerProcessor('fdx-mic', FDXMic);
