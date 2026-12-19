/* Copied from the Full Duplex framework (web/fdx-voice.js). Only change: the `ready` message stores this.session and calls opts.onReady(m). */
/* FDXVoice: the drop-in browser client of the Full Duplex voice framework. No dependencies.

   const voice = new FDXVoice({
     url: '/ws/voice',                // the bridge (host/app.py); a full ws:// or wss:// URL also works
     voice: 'f',                      // a key of core/voices/voices.json ('' = the default voice)
     onState:   (s) => {},            // 'off' | 'connecting' | 'listening' | 'hearing' | 'thinking' | 'speaking' | 'muted' | 'error'
     onHeard:   (text) => {},         // the person's words
     onCaption: (text, full) => {},   // the assistant's words as they are spoken (the new piece, the whole line so far)
     onReply:   (reply) => {},        // {question, say, kind, options, ui, data}: draw your charts / cards from reply.ui
     onLevel:   (mic, out) => {},     // 0..1 levels for an orb or a meter
     onError:   (message) => {},
   });
   await voice.start();               // call from a click (browsers need a gesture for the microphone and for sound)
   voice.sendText('a typed question'); voice.say('read this aloud'); voice.mute(true); voice.stop(); voice.close();

   Full duplex: the microphone stays open while the assistant speaks, so the person can talk over it at any time;
   the engine cuts the answer and this client drops whatever audio is still queued. */
class FDXVoice {
  constructor(opts = {}) {
    this.o = Object.assign({ url: '/ws/voice', voice: '' }, opts);
    this.state = 'off';
    this.ws = null; this.ctx = null; this.mic = null; this.node = null; this.stream = null;
    this.sources = []; this.nextAt = 0; this.muted = false; this.caption = ''; this.outLevel = 0;
    this._pendingThinking = false;
  }

  _set(s) { if (this.state !== s) { this.state = s; this.o.onState && this.o.onState(s); } }
  _url() {
    let u = this.o.url;
    if (u.startsWith('/')) u = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + u;
    return u + (this.o.voice ? (u.includes('?') ? '&' : '?') + 'voice=' + encodeURIComponent(this.o.voice) : '');
  }

  async start() {
    if (this.ws) return;
    this._set('connecting');
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      await this.ctx.resume();
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      await this.ctx.audioWorklet.addModule(this.o.workletUrl || new URL('fdx-worklet.js', FDXVoice.base || location.href).href);
      this.mic = this.ctx.createMediaStreamSource(this.stream);
      this.node = new AudioWorkletNode(this.ctx, 'fdx-mic');
      this.node.port.onmessage = (e) => this._onMic(e.data);
      this.mic.connect(this.node);                       // not connected to the speakers: the mic is never played back
      this.gain = this.ctx.createGain(); this.gain.connect(this.ctx.destination); if (this.speakerOn === false) this.gain.gain.value = 0;
    } catch (err) {
      this._fail(err && err.name === 'NotAllowedError' ? 'The microphone was not allowed.' : 'The microphone could not be opened.');
      return;
    }
    const ws = new WebSocket(this._url());
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (e) => (typeof e.data === 'string' ? this._onJson(JSON.parse(e.data)) : this._play(e.data));
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this._teardown(); this._set(this.state === 'error' ? 'error' : 'off'); } };
    ws.onerror = () => this._fail('The voice server is not reachable.');
    this.ws = ws;
  }

  _fail(message) { this._set('error'); this.o.onError && this.o.onError(message); this.close(true); }

  _onMic({ pcm, level }) {
    this.o.onLevel && this.o.onLevel(this.muted ? 0 : Math.min(1, level * 6), this.outLevel);
    this.outLevel *= 0.85;
    if (this.ws && this.ws.readyState === 1 && this.ready) this.ws.send(pcm);
  }

  _onJson(m) {
    switch (m.type) {
      case 'ready': this.ready = true; this.assistant = m.assistant; this.session = m.session; this.o.onReady && this.o.onReady(m); this._set(this.muted ? 'muted' : 'listening'); break;
      case 'vad': if (m.on) this._set('hearing'); else if (this.state === 'hearing') this._set('thinking'); break;
      case 'heard': this.caption = ''; this.o.onHeard && this.o.onHeard(m.text); break;
      case 'thinking': this._set('thinking'); break;
      case 'reply': this.o.onReply && this.o.onReply(m); break;
      case 'caption':
        this.caption += m.text; this._set('speaking');
        this.o.onCaption && this.o.onCaption(m.text, this.caption); break;
      case 'interrupted': this._flush(); this.caption = ''; break;
      case 'turn_complete': this._afterAudio(() => { if (this.state === 'speaking' || this.state === 'thinking') this._set(this.muted ? 'muted' : 'listening'); }); this.caption = ''; break;
      case 'muted': this.muted = !!m.on; if (this.state === 'listening' || this.state === 'muted') this._set(this.muted ? 'muted' : 'listening'); break;
      case 'error': this._fail(m.message || 'Voice error.'); break;
    }
  }

  // --- playback: 24 kHz PCM16 queued back to back; a barge-in drops the queue at once -------------------------------
  _play(buf) {
    if (!this.ctx) return;
    const pcm = new Int16Array(buf);
    if (!pcm.length) return;
    const ab = this.ctx.createBuffer(1, pcm.length, 24000);
    const ch = ab.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < pcm.length; i++) { ch[i] = pcm[i] / 32768; sum += ch[i] * ch[i]; }
    this.outLevel = Math.max(this.outLevel, Math.min(1, Math.sqrt(sum / pcm.length) * 5));
    const src = this.ctx.createBufferSource();
    src.buffer = ab; src.connect(this.gain);
    const now = this.ctx.currentTime;
    if (this.nextAt < now + 0.02) this.nextAt = now + 0.06;      // a small cushion at the start of a line
    src.start(this.nextAt);
    this.nextAt += ab.duration;
    this.sources.push(src);
    src.onended = () => { const i = this.sources.indexOf(src); if (i >= 0) this.sources.splice(i, 1); };
    this._set('speaking');
  }
  _flush() {
    for (const s of this.sources) { try { s.onended = null; s.stop(); } catch (e) { /* already ended */ } }
    this.sources = []; this.nextAt = 0;
    if (this.state === 'speaking') this._set(this.muted ? 'muted' : 'listening');
  }
  _afterAudio(fn) {
    const wait = this.ctx ? Math.max(0, this.nextAt - this.ctx.currentTime) : 0;
    setTimeout(fn, wait * 1000 + 40);
  }

  // --- what the page can do ------------------------------------------------------------------------------------------
  _send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  sendText(text) { if (text && text.trim()) this._send({ type: 'text', text: text.trim() }); }
  say(text) { if (text && text.trim()) this._send({ type: 'say', text: text.trim() }); }
  speaker(on) { this.speakerOn = !!on; if (this.gain) this.gain.gain.value = this.speakerOn ? 1 : 0; }
  mute(on) { this.muted = !!on; this._send({ type: 'mute', on: this.muted }); if (this.state === 'listening' || this.state === 'muted') this._set(this.muted ? 'muted' : 'listening'); }
  stop() { this._flush(); this._send({ type: 'stop' }); }

  _teardown() {
    this.ready = false; this._flush();
    try { this.node && this.node.disconnect(); this.mic && this.mic.disconnect(); } catch (e) { /* nothing */ }
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.ctx) { try { this.ctx.close(); } catch (e) { /* nothing */ } }
    this.ctx = this.node = this.mic = this.stream = null;
  }
  close(keepState) {
    const ws = this.ws; this.ws = null;
    if (ws) { try { ws.close(); } catch (e) { /* nothing */ } }
    this._teardown();
    if (!keepState) this._set('off');
  }
}
FDXVoice.base = (document.currentScript && document.currentScript.src) || location.href;
window.FDXVoice = FDXVoice;
