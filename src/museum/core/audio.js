// All sound is synthesised with WebAudio — no audio files ship with the museum.
// A low drone that shifts colour per room, footsteps on water, soft ticks on
// hover, and a struck-bowl tone when an exhibit opens.

const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

export class Audio {
  constructor() {
    this.ctx = null;
    this.on = true;
    this.started = false;
    this.room = null;
    this._stepFlip = false;
  }

  /** Must be called from a user gesture. */
  start() {
    if (this.started) { this.ctx?.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;

      this.master = ctx.createGain();
      this.master.gain.value = 0;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.02; comp.release.value = 0.4;
      this.master.connect(comp).connect(ctx.destination);
      this.master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 3.5);

      // a cheap convolution-free "hall": two feedback delays
      this.verbIn = ctx.createGain();
      const d1 = ctx.createDelay(1.0), d2 = ctx.createDelay(1.0);
      const fb1 = ctx.createGain(), fb2 = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      d1.delayTime.value = 0.137; d2.delayTime.value = 0.211;
      fb1.gain.value = 0.52; fb2.gain.value = 0.46;
      lp.type = 'lowpass'; lp.frequency.value = 1900;
      this.verbIn.connect(d1); this.verbIn.connect(d2);
      d1.connect(fb1).connect(d2); d2.connect(fb2).connect(d1);
      d1.connect(lp); d2.connect(lp);
      const wet = ctx.createGain(); wet.gain.value = 0.5;
      lp.connect(wet).connect(this.master);

      this._buildDrone();
      this._buildNoise();
      this.started = true;
      if (this.room) this.setRoom(this.room, true);
    } catch (e) {
      console.warn('[audio] unavailable', e);
    }
  }

  _buildDrone() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0.16;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.7;
    this.drone = { gain: g, lp, oscs: [] };

    // three detuned sines + a sub, slowly beating
    const freqs = [55, 55.35, 82.5, 110.4];
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 3 ? 'triangle' : 'sine';
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = i === 3 ? 0.22 : 0.5;
      // slow tremolo
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + i * 0.031;
      const lg = ctx.createGain(); lg.gain.value = 0.18;
      lfo.connect(lg).connect(og.gain);
      o.connect(og).connect(lp);
      o.start(); lfo.start();
      this.drone.oscs.push({ o, og });
    });
    lp.connect(g).connect(this.master);
    g.connect(this.verbIn);
  }

  _buildNoise() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.03 * w) / 1.03;      // brown-ish
      d[i] = last * 3.2;
    }
    this.noiseBuf = buf;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.value = 0.07;
    src.connect(bp).connect(g).connect(this.master);
    g.connect(this.verbIn);
    src.start();
    this.air = { bp, g };
  }

  /** @param {{root:number, bright:number, air:number}} p */
  setRoom(p, force = false) {
    this.room = p;
    if (!this.started || !this.ctx) return;
    const t = this.ctx.currentTime;
    const k = force ? 0.01 : 2.6;
    this.drone.oscs.forEach(({ o }, i) => {
      const base = [1, 1.006, 1.5, 2.007][i];
      o.frequency.setTargetAtTime(p.root * base, t, k);
    });
    this.drone.lp.frequency.setTargetAtTime(p.bright, t, k);
    this.air.bp.frequency.setTargetAtTime(p.air, t, k);
  }

  toggle() {
    this.on = !this.on;
    if (!this.started) { if (this.on) this.start(); return this.on; }
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this.on ? 0.9 : 0, t, 0.25);
    if (this.on) this.ctx.resume?.();
    return this.on;
  }

  /** Footstep in shallow water. */
  step(strength = 0.6) {
    if (!this.started || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this._stepFlip = !this._stepFlip;

    // splash: filtered noise burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900 + Math.random() * 700, t);
    bp.frequency.exponentialRampToValueAtTime(280, t + 0.22);
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    const peak = 0.2 * strength;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    src.connect(bp).connect(g);
    g.connect(this.master); g.connect(this.verbIn);
    src.start(t, Math.random() * 2); src.stop(t + 0.4);

    // a low thud for weight
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(this._stepFlip ? 96 : 84, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.14);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.11 * strength, t + 0.008);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(og).connect(this.master);
    o.start(t); o.stop(t + 0.24);
  }

  /** Soft tick when the pointer finds something. */
  hover() {
    if (!this.started || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 1480 + Math.random() * 60;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.028, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    o.connect(g); g.connect(this.master); g.connect(this.verbIn);
    o.start(t); o.stop(t + 0.14);
  }

  /** A struck bronze bowl: opening an exhibit, or arriving in a room. */
  chime(degree = 0, vol = 0.16) {
    if (!this.started || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const semi = PENTATONIC[((degree % PENTATONIC.length) + PENTATONIC.length) % PENTATONIC.length];
    const f = 220 * Math.pow(2, semi / 12);
    const partials = [[1, 1], [2.01, 0.42], [2.99, 0.22], [4.2, 0.11], [5.43, 0.06]];
    partials.forEach(([mult, amp], i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mult;
      const g = ctx.createGain();
      const dur = 3.4 / (1 + i * 0.7);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * amp, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master); g.connect(this.verbIn);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }

  /** A whoosh of ink when the frame transitions. */
  swell(dur = 1.6) {
    if (!this.started || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(160, t);
    bp.frequency.exponentialRampToValueAtTime(1500, t + dur * 0.5);
    bp.frequency.exponentialRampToValueAtTime(220, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g); g.connect(this.master); g.connect(this.verbIn);
    src.start(t); src.stop(t + dur + 0.1);
  }
}
