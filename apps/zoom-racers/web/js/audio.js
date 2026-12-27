// All sounds are made in code, so there are no audio files to download.

export class GameAudio {
  constructor() { this.muted = false; }

  /** Phones only allow sound that starts from a tap, so call this from one. */
  unlock() {
    if (!this.ctx) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      try { this.build(new Context()); } catch { return; }
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  build(ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(ctx.destination);

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engine = [['sawtooth', 1], ['square', 0.5], ['sawtooth', 1.01]].map(([type, ratio]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.connect(this.engineFilter);
      o.start();
      return { o, ratio };
    });

    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = ctx.createBufferSource();
    this.noise.buffer = buffer;
    this.noise.loop = true;
    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0;
    this.noise.connect(this.noiseFilter).connect(this.noiseGain).connect(this.master);
    this.noise.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.6, this.ctx.currentTime, 0.02);
  }

  /** speed is in m/s. on is false in menus. */
  drive({ on, speed, gas, boosting, drifting, offRoad }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = Math.abs(speed), gear = Math.min(4, Math.floor(v / 12));
    const frequency = 52 + (v - gear * 12) * 5.5 + gear * 14 + (boosting ? 26 : 0);
    for (const { o, ratio } of this.engine) o.frequency.setTargetAtTime(frequency * ratio, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(380 + v * 16 + (gas ? 350 : 0), t, 0.06);
    this.engineGain.gain.setTargetAtTime(on ? (gas ? 0.13 : 0.08) : 0, t, 0.08);
    const skid = on && drifting, rumble = on && offRoad && v > 5, wind = on && boosting;
    this.noiseFilter.frequency.setTargetAtTime(skid ? 1500 : rumble ? 170 : 900, t, 0.03);
    this.noiseFilter.Q.value = skid ? 5 : 0.8;
    this.noiseGain.gain.setTargetAtTime(skid ? 0.3 : rumble ? 0.45 : wind ? 0.14 : 0, t, 0.05);
  }

  tone(from, to, length, { type = 'triangle', volume = 0.3, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + length + 0.02);
  }

  play(event) {
    const tune = (notes, gap) => notes.forEach((f, i) => this.tone(f, f, gap * 2.2, { delay: i * gap, volume: 0.28 }));
    switch (event.type) {
      case 'countdown': this.tone(440, 440, 0.25, { type: 'square', volume: 0.16 }); break;
      case 'go': this.tone(880, 880, 0.6, { type: 'square', volume: 0.18 }); break;
      case 'star': this.tone(990, 990, 0.09); this.tone(1480, 1480, 0.2, { delay: 0.07 }); break;
      case 'pad': this.tone(200, 1100, 0.45, { type: 'sawtooth', volume: 0.16 }); break;
      case 'bump': this.tone(170, 60, 0.18, { type: 'square', volume: 0.3 }); break;
      case 'wall': this.tone(120, 38, 0.3, { type: 'square', volume: 0.38 }); break;
      case 'lap': tune([660, 880], 0.12); break;
      case 'finish': tune(event.place <= 3 ? [523, 659, 784, 1047, 784, 1047] : [523, 587, 659], 0.14); break;
      case 'tap': this.tone(620, 760, 0.07, { volume: 0.18 }); break;
    }
  }
}
