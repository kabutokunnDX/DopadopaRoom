class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gain = 0.06,
    freqEnd?: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playPlace(kind: 'road' | 'bridge' | 'zone' | 'utility' | 'park') {
    if (kind === 'road') {
      this.tone(310, 0.055, 'triangle', 0.045, 240);
    } else if (kind === 'bridge') {
      this.tone(280, 0.08, 'triangle', 0.05, 420);
      this.tone(440, 0.09, 'sine', 0.04, 520, 0.04);
    } else if (kind === 'zone') {
      this.tone(420, 0.06, 'sine', 0.045, 520);
    } else if (kind === 'park') {
      this.tone(520, 0.08, 'sine', 0.045, 660);
    } else {
      this.tone(240, 0.12, 'triangle', 0.065, 360);
      this.tone(480, 0.14, 'sine', 0.04, 540, 0.04);
    }
  }

  playDemolish() {
    this.tone(150, 0.1, 'sawtooth', 0.05, 65);
  }

  playExpand() {
    this.tone(392, 0.12, 'triangle', 0.06);
    this.tone(523.25, 0.14, 'triangle', 0.06, undefined, 0.08);
    this.tone(659.25, 0.2, 'sine', 0.06, undefined, 0.16);
  }

  playCoin() {
    this.tone(880, 0.07, 'sine', 0.04);
    this.tone(1174.66, 0.11, 'sine', 0.045, undefined, 0.055);
  }

  playMilestone() {
    this.tone(523.25, 0.14, 'sine', 0.06);
    this.tone(659.25, 0.14, 'sine', 0.06, undefined, 0.09);
    this.tone(783.99, 0.16, 'sine', 0.06, undefined, 0.18);
    this.tone(1046.5, 0.26, 'sine', 0.07, undefined, 0.27);
  }

  playError() {
    this.tone(210, 0.11, 'square', 0.035, 160);
  }
}

export const soundFX = new SoundEngine();
