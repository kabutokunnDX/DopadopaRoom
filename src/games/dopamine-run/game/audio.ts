export class ParkourAudio {
  private ctx: AudioContext | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private muted = false;
  private initialized = false;

  public start(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.initialized = true;

      // Hollow desolate wind bed (filtered noise)
      const bufSize = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.025 * white) / 1.025;
        lastOut = data[i];
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 280;
      filter.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : 0.045;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.windFilter = filter;
      this.windGain = gain;
    } catch {
      // Ignore WebAudio restrictions
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(muted ? 0 : 0.045, this.ctx.currentTime, 0.08);
    }
  }

  public updateWind(speed: number, active: boolean): void {
    if (!this.ctx || !this.windFilter || !this.windGain) return;
    const now = this.ctx.currentTime;
    const targetFreq = 220 + Math.min(620, speed * 28);
    const targetGain = this.muted || !active ? (this.muted ? 0 : 0.025) : 0.035 + Math.min(0.06, speed * 0.0028);
    this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.12);
    this.windGain.gain.setTargetAtTime(targetGain, now, 0.12);
  }

  public playJump(isWallKick = false): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isWallKick ? 195 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(isWallKick ? 92 : 68, now + 0.11);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playLand(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playCheckpoint(gateIndex = 1): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. Chest-thumping sub-bass threshold punch
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(112, now);
    subOsc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    subGain.gain.setValueAtTime(0.16, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    subOsc.connect(subGain);
    subGain.connect(this.ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + 0.27);

    // 2. Pentatonic ascending ruin-beacon harmonic resonance
    const roots = [523.25, 587.33, 659.25, 783.99, 880.0]; // C5, D5, E5, G5, A5
    const root = roots[(Math.max(1, gateIndex) - 1) % roots.length];

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(850, now + 0.85);
    filter.connect(this.ctx.destination);

    const voices: Array<{ freq: number; delay: number; type: OscillatorType; gain: number; dur: number }> = [
      { freq: root, delay: 0, type: 'triangle', gain: 0.08, dur: 0.55 },
      { freq: root * 1.5, delay: 0.045, type: 'sine', gain: 0.07, dur: 0.72 },
      { freq: root * 2.0, delay: 0.09, type: 'sine', gain: 0.055, dur: 0.85 },
      { freq: root * 2.25, delay: 0.13, type: 'sine', gain: 0.035, dur: 0.9 },
    ];

    for (const v of voices) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = v.type;
      osc.frequency.setValueAtTime(v.freq, now + v.delay);
      gain.gain.setValueAtTime(0.001, now + v.delay);
      gain.gain.linearRampToValueAtTime(v.gain, now + v.delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + v.delay + v.dur);
      osc.connect(gain);
      gain.connect(filter);
      osc.start(now + v.delay);
      osc.stop(now + v.delay + v.dur + 0.02);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
