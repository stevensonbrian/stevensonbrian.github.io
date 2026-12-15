/**
 * Fully synthesised cabin ambience (no samples, nothing autoplays):
 * - engine drone: low tonal partials + brown noise through a low-pass
 * - air conditioning: pink-ish noise through a broad band-pass
 * - distant cabin bed: very low, slowly breathing noise
 * plus short mechanical clicks for interactions.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private focusFilter!: BiquadFilterNode;
  enabled = false;

  constructor() {
    // quiet while the tab is in the background or the phone is locked; back on return
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx || !this.enabled) return;
      if (document.hidden) void this.ctx.suspend(); else void this.ctx.resume();
    });
  }

  private ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    const ctx: AudioContext = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.focusFilter = ctx.createBiquadFilter();
    this.focusFilter.type = 'lowpass';
    this.focusFilter.frequency.value = 9000;
    this.master.connect(this.focusFilter).connect(ctx.destination);

    const noise = (kind: 'brown' | 'pink') => {
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let last = 0, b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
          else { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12; }
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      src.loopStart = Math.random(); // decorrelate loops
      return src;
    };
    // engine: brown noise rumble
    const rumble = noise('brown');
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 210; lp.Q.value = 0.4;
    const rg = ctx.createGain(); rg.gain.value = 0.55;
    rumble.connect(lp).connect(rg).connect(this.master);
    // engine: faint tonal partials with slow beating
    for (const [f, g] of [[61, 0.018], [61.7, 0.014], [122.5, 0.008], [183, 0.004]] as const) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = g;
      o.connect(og).connect(this.master); o.start();
    }
    // air: band-passed pink noise
    const air = noise('pink');
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.35;
    const ag = ctx.createGain(); ag.gain.value = 0.18;
    air.connect(bp).connect(ag).connect(this.master);
    // breathing modulation of the air layer
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.045;
    const lg = ctx.createGain(); lg.gain.value = 0.04;
    lfo.connect(lg).connect(ag.gain); lfo.start();
    rumble.start(); air.start();
    return ctx;
  }

  async setEnabled(on: boolean) {
    this.enabled = on;
    const ctx = this.ensure();
    if (ctx.state === 'suspended') await ctx.resume();
    const t = ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(on ? 0.5 : 0, t + (on ? 2.5 : 0.8));
  }

  /** Muffle slightly while focused on the laptop (headphones-on feeling). */
  setFocus(amount: number) {
    if (!this.ctx) return;
    this.focusFilter.frequency.setTargetAtTime(9000 - amount * 7200, this.ctx.currentTime, 0.4);
  }

  /** the cabin PA chime: two soft tones for "on", one for "off" */
  chime(kind: 'on' | 'off') {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const tones = kind === 'on' ? [[1175, 0], [932, 0.55]] : [[932, 0]];
    for (const [f, at] of tones) {
      const t = ctx.currentTime + at + 0.02;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.01;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.3, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.8);
      const g2 = ctx.createGain(); g2.gain.value = 0.18;
      o.connect(g); o2.connect(g2).connect(g); g.connect(this.master);
      o.start(t); o2.start(t); o.stop(t + 1.9); o2.stop(t + 1.9);
    }
  }

  click(kind: 'soft' | 'button' = 'button') {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.04), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * (kind === 'soft' ? 0.006 : 0.0025)));
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = kind === 'soft' ? 1800 : 3200; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = kind === 'soft' ? 0.25 : 0.35;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t);
  }
}
