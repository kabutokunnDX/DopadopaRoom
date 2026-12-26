class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('arena_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('arena_muted', this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gain = 0.08
  ): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  public click(): void {
    this.tone(540, 720, 0.05, 'triangle', 0.04);
  }

  public cancel(): void {
    this.tone(280, 150, 0.09, 'sine', 0.05);
  }

  public punch(): void {
    this.tone(210, 75, 0.08, 'triangle', 0.07);
  }

  public hit(dmg = 5): void {
    const heavy = dmg >= 10;
    this.tone(heavy ? 140 : 180, 48, heavy ? 0.14 : 0.09, 'sawtooth', heavy ? 0.11 : 0.07);
  }

  public shot(dot = 0, big = 0): void {
    if (big) {
      this.tone(310, 120, 0.2, 'triangle', 0.09);
      this.tone(480, 180, 0.16, 'sine', 0.06);
    } else if (dot) {
      this.tone(420, 190, 0.14, 'sine', 0.07);
    } else {
      this.tone(680, 240, 0.11, 'square', 0.05);
    }
  }

  public wind(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const duration = 0.28;
    const sampleCount = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.8, now);
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + duration);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.01, now);
    amp.gain.linearRampToValueAtTime(0.16, now + 0.04);
    amp.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(amp);
    amp.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + duration);
  }

  public dodge(): void {
    this.tone(260, 520, 0.09, 'sine', 0.05);
  }

  public crate(): void {
    this.tone(160, 90, 0.07, 'square', 0.05);
  }

  public crateBreak(): void {
    this.tone(180, 55, 0.15, 'sawtooth', 0.09);
  }

  public wave(): void {
    this.tone(220, 55, 0.22, 'sawtooth', 0.11);
  }

  public stamp(): void {
    this.tone(150, 42, 0.24, 'triangle', 0.14);
    this.tone(95, 34, 0.2, 'sawtooth', 0.08);
  }

  public burrow(): void {
    this.tone(240, 110, 0.16, 'triangle', 0.08);
  }

  public satellite(mode: 'summon' | 'launch'): void {
    if (mode === 'summon') {
      this.tone(420, 840, 0.16, 'sine', 0.07);
      this.tone(630, 960, 0.14, 'triangle', 0.05);
    } else {
      this.tone(760, 290, 0.13, 'triangle', 0.08);
      this.tone(520, 940, 0.08, 'sine', 0.05);
    }
  }

  public swing(): void {
    this.tone(240, 740, 0.18, 'triangle', 0.08);
    this.tone(360, 1080, 0.14, 'sine', 0.06);
  }

  public blackhole(): void {
    this.tone(125, 38, 0.34, 'sawtooth', 0.11);
    this.tone(220, 52, 0.28, 'sine', 0.09);
  }

  public electricChain(ov = false): void {
    this.tone(ov ? 1180 : 940, 220, ov ? 0.2 : 0.15, 'sawtooth', ov ? 0.09 : 0.07);
    this.tone(ov ? 1560 : 1320, 420, ov ? 0.14 : 0.1, 'square', ov ? 0.05 : 0.04);
  }

  public overVoltage(): void {
    this.tone(360, 1280, 0.22, 'sawtooth', 0.09);
    this.tone(540, 1680, 0.26, 'triangle', 0.07);
  }

  public ricochet(): void {
    this.tone(620, 1180, 0.09, 'triangle', 0.07);
    this.tone(920, 540, 0.07, 'sine', 0.04);
  }

  public mine(mode: 'place' | 'boom'): void {
    if (mode === 'place') {
      this.tone(420, 260, 0.09, 'square', 0.05);
    } else {
      this.tone(165, 42, 0.24, 'sawtooth', 0.13);
      this.tone(95, 36, 0.18, 'triangle', 0.09);
    }
  }

  public turret(mode: 'deploy' | 'destroy'): void {
    if (mode === 'deploy') {
      this.tone(300, 620, 0.12, 'triangle', 0.08);
      setTimeout(() => this.tone(620, 920, 0.14, 'sine', 0.07), 80);
    } else {
      this.tone(240, 65, 0.2, 'sawtooth', 0.09);
    }
  }

  public ult(): void {
    this.tone(330, 880, 0.24, 'triangle', 0.1);
  }

  public item(): void {
    this.tone(523, 784, 0.12, 'sine', 0.07);
    setTimeout(() => this.tone(784, 1046, 0.14, 'sine', 0.07), 70);
  }

  public fightStart(): void {
    this.tone(440, 440, 0.08, 'triangle', 0.08);
    setTimeout(() => this.tone(660, 880, 0.18, 'triangle', 0.09), 90);
  }

  public roundResult(won: boolean): void {
    if (won) {
      this.tone(523, 523, 0.1, 'triangle', 0.08);
      setTimeout(() => this.tone(659, 659, 0.1, 'triangle', 0.08), 100);
      setTimeout(() => this.tone(784, 1046, 0.22, 'triangle', 0.09), 200);
    } else {
      this.tone(330, 262, 0.14, 'sawtooth', 0.06);
      setTimeout(() => this.tone(262, 196, 0.22, 'sawtooth', 0.06), 140);
    }
  }
}

export const audio = new SoundEngine();
