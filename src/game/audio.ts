const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];

export class SolsticioAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private surfFilter: BiquadFilterNode | null = null;
  private surfGain: GainNode | null = null;
  private humOscA: OscillatorNode | null = null;
  private humOscB: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private padGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;
  private disposed = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
    }
  }

  public unlock(): void {
    if (this.disposed) return;
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      const ctx = new AudioCtor();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Shared 2.5s pink-ish noise buffer
      const len = Math.floor(ctx.sampleRate * 2.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.08) * 1.9));
      }
      this.noiseBuffer = buf;

      // Ocean surf bed
      const surfSrc = ctx.createBufferSource();
      surfSrc.buffer = buf;
      surfSrc.loop = true;
      const surfFilter = ctx.createBiquadFilter();
      surfFilter.type = 'lowpass';
      surfFilter.frequency.value = 340;
      const surfGain = ctx.createGain();
      surfGain.gain.value = 0.14;
      surfSrc.connect(surfFilter).connect(surfGain).connect(master);
      surfSrc.start();
      this.surfFilter = surfFilter;
      this.surfGain = surfGain;

      // Wind rush bed (scales with speed & altitude)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windFilter.Q.value = 0.85;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.03;
      windSrc.connect(windFilter).connect(windGain).connect(master);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // Hover turbine subtle hum
      const humA = ctx.createOscillator();
      const humB = ctx.createOscillator();
      humA.type = 'triangle';
      humB.type = 'sine';
      humA.frequency.value = 82;
      humB.frequency.value = 164;
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 420;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.0;
      humA.connect(humFilter);
      humB.connect(humFilter);
      humFilter.connect(humGain).connect(master);
      humA.start();
      humB.start();
      this.humOscA = humA;
      this.humOscB = humB;
      this.humGain = humGain;

      // Warm harmonic sunlit drone chord
      const padA = ctx.createOscillator();
      const padB = ctx.createOscillator();
      padA.type = 'sine';
      padB.type = 'triangle';
      padA.frequency.value = 130.81; // C3
      padB.frequency.value = 196.0; // G3
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 320;
      const padGain = ctx.createGain();
      padGain.gain.value = 0.045;
      padA.connect(padFilter);
      padB.connect(padFilter);
      padFilter.connect(padGain).connect(master);
      padA.start();
      padB.start();
      this.padOscA = padA;
      this.padOscB = padB;
      this.padGain = padGain;

      this.unlocked = true;
    } catch {
      // Ignore Web Audio restriction errors safely
    }
  }

  public updateContinuous(
    speedRatio: number,
    altitudeM: number,
    boosting: boolean,
    isPlaying: boolean,
    beaconsLit: number
  ): void {
    if (!this.unlocked || !this.ctx || !this.windGain || !this.windFilter || !this.surfGain || !this.surfFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const altNorm = Math.min(1, Math.max(0, altitudeM / 45));
    const speedNorm = Math.min(1, Math.max(0, speedRatio));

    this.surfGain.gain.setTargetAtTime(0.18 * (1 - altNorm * 0.65) + (boosting ? 0.03 : 0), now, 0.12);
    this.surfFilter.frequency.setTargetAtTime(280 + (1 - altNorm) * 260, now, 0.12);

    const windVol = isPlaying ? 0.035 + speedNorm * 0.16 + altNorm * 0.07 + (boosting ? 0.1 : 0) : 0.05;
    this.windGain.gain.setTargetAtTime(windVol, now, 0.08);
    this.windFilter.frequency.setTargetAtTime(360 + speedNorm * 1100 + (boosting ? 520 : 0), now, 0.08);

    if (this.humOscA && this.humOscB && this.humGain) {
      const humVol = isPlaying ? 0.04 + speedNorm * 0.065 + (boosting ? 0.05 : 0) : 0.0;
      const baseHz = 72 + speedNorm * 95 + (boosting ? 48 : 0);
      this.humGain.gain.setTargetAtTime(humVol, now, 0.08);
      this.humOscA.frequency.setTargetAtTime(baseHz, now, 0.08);
      this.humOscB.frequency.setTargetAtTime(baseHz * 2.01, now, 0.08);
    }

    if (this.padOscA && this.padOscB && this.padGain) {
      // Shift ambient harmony brighter as beacons light up
      const root = beaconsLit === 0 ? 130.81 : beaconsLit === 1 ? 146.83 : beaconsLit === 2 ? 164.81 : 174.61;
      this.padOscA.frequency.setTargetAtTime(root, now, 0.8);
      this.padOscB.frequency.setTargetAtTime(root * 1.498, now, 0.8);
      this.padGain.gain.setTargetAtTime(isPlaying ? 0.05 : 0.038, now, 0.5);
    }
  }

  public playRingChime(combo: number): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const baseIdx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, combo - 1));
    const freqs = [PENTATONIC_HZ[baseIdx], PENTATONIC_HZ[Math.min(PENTATONIC_HZ.length - 1, baseIdx + 2)]];
    freqs.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.055);
      osc.frequency.exponentialRampToValueAtTime(f * 1.02, now + i * 0.055 + 0.45);
      g.gain.setValueAtTime(0.001, now + i * 0.055);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.22 : 0.13, now + i * 0.055 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.055 + 0.55);
      osc.connect(g).connect(this.masterGain);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.6);
    });
  }

  public playRelicPickup(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [659.25, 880, 1174.66, 1567.98].forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.045);
      g.gain.setValueAtTime(0.001, now + i * 0.045);
      g.gain.linearRampToValueAtTime(0.14, now + i * 0.045 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.045 + 0.5);
      osc.connect(g).connect(this.masterGain);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.55);
    });
  }

  public playWaterSplash(intensity: number): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(850, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.42);
    filter.Q.value = 0.7;
    const g = this.ctx.createGain();
    const peak = Math.min(0.32, 0.1 + intensity * 0.22);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.52);
  }

  public playBoostBurst(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.24);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(lp).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playJump(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.16);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playBeaconIgnite(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Deep majestic solar brass/bell chord
    [130.81, 196.0, 261.63, 329.63, 392.0, 523.25].forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(idx < 2 ? 520 : 1900, now);
      lp.frequency.exponentialRampToValueAtTime(idx < 2 ? 1200 : 800, now + 1.8);
      osc.frequency.setValueAtTime(f, now + idx * 0.04);
      g.gain.setValueAtTime(0.001, now + idx * 0.04);
      g.gain.linearRampToValueAtTime(idx < 2 ? 0.14 : 0.09, now + idx * 0.04 + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 2.2);
      osc.connect(lp).connect(g).connect(this.masterGain);
      osc.start(now + idx * 0.04);
      osc.stop(now + 2.3);
    });
  }

  public playVictoryFanfare(): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [261.63, 329.63, 392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.9);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 2.0);
    });
  }

  public dispose(): void {
    this.disposed = true;
    try {
      this.ctx?.close();
    } catch {
      // Ignore close errors
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
