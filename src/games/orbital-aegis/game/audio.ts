/**
 * Clean, headroom-managed cinematic sci-fi Web Audio engine.
 * - Zero per-voice waveshaper/asymmetric clipping (prevents DC bias & mid-battle crackle)
 * - RMS-normalized stereo dark hall reverb IR (prevents ConvolverNode +15dB gain explosion)
 * - Clean voice budget + automatic disconnect on finished nodes
 * - Dedicated barrel-roll whoosh & wingman laser mix
 */
export class SpaceAudio {
  private ctx: AudioContext | null = null;
  private whiteNoise: AudioBuffer | null = null;
  private pinkNoise: AudioBuffer | null = null;
  private brownNoise: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;

  // Living fusion thruster cockpit bed
  private engineGain: GainNode | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineNoiseA: AudioBufferSourceNode | null = null;
  private engineNoiseB: AudioBufferSourceNode | null = null;
  private engineNoiseFilterA: BiquadFilterNode | null = null;
  private engineNoiseFilterB: BiquadFilterNode | null = null;
  private engineAirGain: GainNode | null = null;
  private engineLfo: OscillatorNode | null = null;

  private muted = false;
  private volume = 0.75;
  private initialized = false;
  private activeVoices = 0;
  private readonly maxVoices = 12;
  private cannonPanSide = 1;
  private cannonVariant = 0;
  private lastLaserTime = 0;
  private lastAllyLaserTime = 0;
  private lastHitTime = 0;
  private lastKillTime = 0;
  private lastLockTime = 0;
  private lastExplosionTime = 0;
  private lastTelegraphTime = 0;
  private lastBoostState = false;
  private lastDamageTime = 0;
  private lastRollTime = 0;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Clean master chain with generous headroom:
      // HPF (kills sub-30Hz DC drift) -> gentle low-shelf -> smooth glue compressor -> brickwall limiter -> masterGain
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 32;
      highpass.Q.value = 0.7;

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 95;
      lowShelf.gain.value = 1.4;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.18;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3.5;
      limiter.knee.value = 2;
      limiter.ratio.value = 16;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.64 * this.volume;

      this.dryBus = ctx.createGain();
      this.dryBus.gain.value = 1.0;

      // Properly normalized dark stereo reverb (never overloads ConvolverNode!)
      const reverb = ctx.createConvolver();
      reverb.normalize = true;
      reverb.buffer = this.buildImpulseResponse(ctx, 1.55, 3.4);
      const reverbHP = ctx.createBiquadFilter();
      reverbHP.type = 'highpass';
      reverbHP.frequency.value = 180;
      const reverbLP = ctx.createBiquadFilter();
      reverbLP.type = 'lowpass';
      reverbLP.frequency.value = 2400;
      const reverbWet = ctx.createGain();
      reverbWet.gain.value = 0.18;

      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = 0.85;

      this.dryBus.connect(highpass);
      this.reverbSend.connect(reverb);
      reverb.connect(reverbHP);
      reverbHP.connect(reverbLP);
      reverbLP.connect(reverbWet);
      reverbWet.connect(highpass);

      highpass.connect(lowShelf);
      lowShelf.connect(compressor);
      compressor.connect(limiter);
      limiter.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      // Generate smooth noise banks once
      this.buildNoiseBuffers(ctx);

      // Warm subtle fusion reactor / afterburner cockpit bed
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 100;
      this.engineFilter.Q.value = 0.7;

      this.engineSubOsc = ctx.createOscillator();
      this.engineSubOsc.type = 'sine';
      this.engineSubOsc.frequency.value = 38;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.18;

      this.engineOscA = ctx.createOscillator();
      this.engineOscA.type = 'sawtooth';
      this.engineOscA.frequency.value = 54.5;
      this.engineOscB = ctx.createOscillator();
      this.engineOscB.type = 'sawtooth';
      this.engineOscB.frequency.value = 55.2;
      const oscGain = ctx.createGain();
      oscGain.gain.value = 0.08;

      this.engineLfo = ctx.createOscillator();
      this.engineLfo.type = 'sine';
      this.engineLfo.frequency.value = 0.65;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 10;
      this.engineLfo.connect(lfoGain);
      lfoGain.connect(this.engineFilter.frequency);

      this.engineSubOsc.connect(subGain);
      subGain.connect(this.engineFilter);
      this.engineOscA.connect(oscGain);
      this.engineOscB.connect(oscGain);
      oscGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);

      this.engineAirGain = ctx.createGain();
      this.engineAirGain.gain.value = 0.34;

      if (this.brownNoise) {
        this.engineNoiseA = ctx.createBufferSource();
        this.engineNoiseA.buffer = this.brownNoise;
        this.engineNoiseA.loop = true;
        this.engineNoiseFilterA = ctx.createBiquadFilter();
        this.engineNoiseFilterA.type = 'lowpass';
        this.engineNoiseFilterA.frequency.value = 165;
        this.engineNoiseFilterA.Q.value = 0.65;
        this.engineNoiseA.connect(this.engineNoiseFilterA);
        this.engineNoiseFilterA.connect(this.engineAirGain);
        this.engineNoiseA.start();
      }

      if (this.pinkNoise) {
        this.engineNoiseB = ctx.createBufferSource();
        this.engineNoiseB.buffer = this.pinkNoise;
        this.engineNoiseB.loop = true;
        this.engineNoiseFilterB = ctx.createBiquadFilter();
        this.engineNoiseFilterB.type = 'bandpass';
        this.engineNoiseFilterB.frequency.value = 340;
        this.engineNoiseFilterB.Q.value = 1.2;
        const turbineAirG = ctx.createGain();
        turbineAirG.gain.value = 0.16;
        this.engineNoiseB.connect(this.engineNoiseFilterB);
        this.engineNoiseFilterB.connect(turbineAirG);
        turbineAirG.connect(this.engineAirGain);
        this.engineNoiseB.start();
      }

      this.engineAirGain.connect(this.engineGain);
      this.engineGain.connect(this.dryBus);

      this.engineSubOsc.start();
      this.engineOscA.start();
      this.engineOscB.start();
      this.engineLfo.start();

      this.initialized = true;
    } catch {
      // AudioContext unavailable in restricted environments
    }
  }

  private buildNoiseBuffers(ctx: AudioContext): void {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 2.5);

    const wBuf = ctx.createBuffer(1, len, sr);
    const wData = wBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wData[i] = (Math.random() * 2 - 1) * 0.72;
    }
    this.whiteNoise = wBuf;

    const pBuf = ctx.createBuffer(1, len, sr);
    const pData = pBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.1;
      b6 = white * 0.115926;
    }
    this.pinkNoise = pBuf;

    const bBuf = ctx.createBuffer(1, len, sr);
    const bData = bBuf.getChannelData(0);
    let lastOut = 0;
    let maxAbs = 0.001;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.022 * white) / 1.022;
      bData[i] = lastOut;
      if (Math.abs(lastOut) > maxAbs) maxAbs = Math.abs(lastOut);
    }
    // Normalize brown noise peak cleanly to 0.72 so it never clips
    const norm = 0.72 / maxAbs;
    for (let i = 0; i < len; i++) {
      bData[i] *= norm;
    }
    this.brownNoise = bBuf;
  }

  private buildImpulseResponse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * seconds);
    const impulse = ctx.createBuffer(2, length, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      const preDelay = Math.floor(sr * (ch === 0 ? 0.01 : 0.015));
      let energy = 0;
      for (let i = 0; i < length; i++) {
        if (i < preDelay) {
          data[i] = 0;
          continue;
        }
        const t = (i - preDelay) / Math.max(1, length - preDelay);
        const env = Math.pow(1 - t, decay) * Math.min(1, (i - preDelay) / (sr * 0.016));
        const white = Math.random() * 2 - 1;
        lp = lp * 0.72 + white * 0.28;
        const sample = lp * env;
        data[i] = sample;
        energy += sample * sample;
      }
      // Manual RMS safety scaling in addition to ConvolverNode.normalize
      const rms = Math.sqrt(energy / Math.max(1, length));
      const scale = rms > 1e-6 ? 0.2 / rms : 1;
      for (let i = 0; i < length; i++) {
        data[i] *= scale;
      }
    }
    return impulse;
  }

  /**
   * Reserves a transient voice slot and auto-disconnects the bus after durationSec
   * so nodes never accumulate or crackle on mobile browsers.
   */
  private createVoiceBus(
    gainValue: number,
    pan: number,
    wet: number,
    durationSec: number,
    priority: 'low' | 'high' = 'low'
  ): GainNode | null {
    if (!this.ctx || !this.dryBus || !this.reverbSend) return null;
    if (priority === 'low' && this.activeVoices >= this.maxVoices) return null;
    if (priority === 'high' && this.activeVoices >= this.maxVoices + 4) return null;

    this.activeVoices += 1;
    const bus = this.ctx.createGain();
    bus.gain.value = gainValue;

    let panner: StereoPannerNode | null = null;
    let send: GainNode | null = null;
    let out: AudioNode = bus;

    if (this.ctx.createStereoPanner && Math.abs(pan) > 0.01) {
      panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      bus.connect(panner);
      out = panner;
    }
    out.connect(this.dryBus);

    if (wet > 0) {
      send = this.ctx.createGain();
      send.gain.value = wet;
      out.connect(send);
      send.connect(this.reverbSend);
    }

    const cleanupMs = Math.max(80, Math.ceil((durationSec + 0.12) * 1000));
    window.setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        bus.disconnect();
        panner?.disconnect();
        send?.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }, cleanupMs);

    return bus;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.64 * this.volume, this.ctx.currentTime, 0.035);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(0.64 * this.volume, this.ctx.currentTime, 0.035);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setEngineIntensity(active: boolean, boosting: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineSubOsc || !this.engineOscA || !this.engineOscB || !this.engineFilter) {
      return;
    }
    if (active && boosting && !this.lastBoostState) {
      this.playBoostIgnition();
    }
    this.lastBoostState = active && boosting;

    const now = this.ctx.currentTime;
    const targetGain = active && !this.muted ? (boosting ? 0.13 : 0.06) : 0;
    this.engineGain.gain.setTargetAtTime(targetGain, now, boosting ? 0.08 : 0.16);
    this.engineSubOsc.frequency.setTargetAtTime(boosting ? 56 : 38, now, 0.14);
    this.engineOscA.frequency.setTargetAtTime(boosting ? 82 : 54.5, now, 0.16);
    this.engineOscB.frequency.setTargetAtTime(boosting ? 83.2 : 55.2, now, 0.16);
    this.engineFilter.frequency.setTargetAtTime(boosting ? 235 : 100, now, 0.12);
    if (this.engineNoiseFilterA) {
      this.engineNoiseFilterA.frequency.setTargetAtTime(boosting ? 420 : 165, now, 0.12);
    }
    if (this.engineNoiseFilterB) {
      this.engineNoiseFilterB.frequency.setTargetAtTime(boosting ? 1050 : 340, now, 0.16);
    }
    if (this.engineAirGain) {
      this.engineAirGain.gain.setTargetAtTime(boosting ? 0.68 : 0.34, now, 0.1);
    }
  }

  /**
   * Afterburner ignition punch when engaging boost
   */
  public playBoostIgnition(): void {
    if (!this.ctx || !this.pinkNoise || this.muted) return;
    const bus = this.createVoiceBus(0.32, 0, 0.24, 0.65, 'low');
    if (!bus) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(112, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.22);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.32, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(subG);
    subG.connect(bus);
    sub.start(now);
    sub.stop(now + 0.28);

    const wash = this.ctx.createBufferSource();
    wash.buffer = this.pinkNoise;
    const wf = this.ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(240, now);
    wf.frequency.exponentialRampToValueAtTime(1350, now + 0.14);
    wf.frequency.exponentialRampToValueAtTime(380, now + 0.5);
    wf.Q.value = 0.85;
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.001, now);
    wg.gain.linearRampToValueAtTime(0.32, now + 0.04);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
    wash.connect(wf);
    wf.connect(wg);
    wg.connect(bus);
    wash.start(now, Math.random() * 0.6, 0.56);
  }

  /**
   * Snappy barrel-roll evasion whoosh + turbine Doppler sweep
   */
  public playBarrelRoll(dir = 1): void {
    if (!this.ctx || !this.pinkNoise || !this.brownNoise || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRollTime < 0.25) return;
    this.lastRollTime = now;

    const bus = this.createVoiceBus(0.42, dir * 0.3, 0.28, 0.58, 'high');
    if (!bus) return;

    // Sweeping air-cut Doppler whoosh
    const air = this.ctx.createBufferSource();
    air.buffer = this.pinkNoise;
    const af = this.ctx.createBiquadFilter();
    af.type = 'bandpass';
    af.frequency.setValueAtTime(260, now);
    af.frequency.exponentialRampToValueAtTime(1850, now + 0.18);
    af.frequency.exponentialRampToValueAtTime(340, now + 0.48);
    af.Q.value = 1.4;
    const ag = this.ctx.createGain();
    ag.gain.setValueAtTime(0.001, now);
    ag.gain.linearRampToValueAtTime(0.44, now + 0.07);
    ag.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    air.connect(af);
    af.connect(ag);
    ag.connect(bus);
    air.start(now, Math.random() * 0.6, 0.52);

    // Thruster lateral snap
    const punch = this.ctx.createOscillator();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(140, now);
    punch.frequency.exponentialRampToValueAtTime(48, now + 0.15);
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(0.28, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    punch.connect(pg);
    pg.connect(bus);
    punch.start(now);
    punch.stop(now + 0.19);
  }

  /**
   * Clean heavy kinetic rail-autocannon shot (punchy, warm, zero clipping!)
   */
  public playLaser(): void {
    if (!this.ctx || !this.whiteNoise || !this.pinkNoise || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastLaserTime < 0.068) return;
    this.lastLaserTime = now;

    this.cannonPanSide *= -1;
    this.cannonVariant = (this.cannonVariant + 1) % 3;
    const pan = this.cannonPanSide * 0.24;
    const jit = 0.94 + Math.random() * 0.12;

    const bus = this.createVoiceBus(0.28, pan, 0.14, 0.14, 'low');
    if (!bus) return;

    // 1. Tight bandpassed muzzle blast (clean, no distortion waveshaper!)
    const blast = this.ctx.createBufferSource();
    blast.buffer = this.pinkNoise;
    const blastF = this.ctx.createBiquadFilter();
    blastF.type = 'bandpass';
    blastF.frequency.setValueAtTime((760 + this.cannonVariant * 70) * jit, now);
    blastF.frequency.exponentialRampToValueAtTime(195 * jit, now + 0.068);
    blastF.Q.value = 1.05;
    const blastG = this.ctx.createGain();
    blastG.gain.setValueAtTime(0.55, now);
    blastG.gain.exponentialRampToValueAtTime(0.001, now + 0.082);
    blast.connect(blastF);
    blastF.connect(blastG);
    blastG.connect(bus);
    blast.start(now, Math.random() * 0.9, 0.09);

    // 2. Crisp mechanical bolt snap
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.whiteNoise;
    const snapF = this.ctx.createBiquadFilter();
    snapF.type = 'bandpass';
    snapF.frequency.setValueAtTime(3200 * jit, now);
    snapF.Q.value = 1.5;
    const snapG = this.ctx.createGain();
    snapG.gain.setValueAtTime(0.2, now);
    snapG.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
    snap.connect(snapF);
    snapF.connect(snapG);
    snapG.connect(bus);
    snap.start(now, Math.random() * 1.1, 0.024);

    // 3. Punchy low kick
    const kick = this.ctx.createOscillator();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(138 * jit, now);
    kick.frequency.exponentialRampToValueAtTime(46 * jit, now + 0.052);
    const kickG = this.ctx.createGain();
    kickG.gain.setValueAtTime(0.32, now);
    kickG.gain.exponentialRampToValueAtTime(0.001, now + 0.064);
    kick.connect(kickG);
    kickG.connect(bus);
    kick.start(now);
    kick.stop(now + 0.068);
  }

  /**
   * Distant muffled wingman cannon fire so allied jets feel alive without muddying the mix
   */
  public playAllyLaser(pan = 0): void {
    if (!this.ctx || !this.pinkNoise || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastAllyLaserTime < 0.24) return;
    this.lastAllyLaserTime = now;

    const bus = this.createVoiceBus(0.085, Math.max(-0.8, Math.min(0.8, pan)), 0.16, 0.1, 'low');
    if (!bus) return;

    const shot = this.ctx.createBufferSource();
    shot.buffer = this.pinkNoise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(920 + Math.random() * 220, now);
    f.frequency.exponentialRampToValueAtTime(320, now + 0.055);
    f.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    shot.connect(f);
    f.connect(g);
    g.connect(bus);
    shot.start(now, Math.random() * 1.1, 0.068);
  }

  /**
   * Heavy VLS missile salvo launch (clean, smooth roar)
   */
  public playMissile(): void {
    if (!this.ctx || !this.pinkNoise || !this.brownNoise || this.muted) return;
    const bus = this.createVoiceBus(0.4, (Math.random() - 0.5) * 0.26, 0.28, 0.85, 'high');
    if (!bus) return;
    const now = this.ctx.currentTime;

    const eject = this.ctx.createOscillator();
    eject.type = 'sine';
    eject.frequency.setValueAtTime(150, now);
    eject.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    const ejectG = this.ctx.createGain();
    ejectG.gain.setValueAtTime(0.36, now);
    ejectG.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    eject.connect(ejectG);
    ejectG.connect(bus);
    eject.start(now);
    eject.stop(now + 0.2);

    const roar = this.ctx.createBufferSource();
    roar.buffer = this.pinkNoise;
    const rf = this.ctx.createBiquadFilter();
    rf.type = 'bandpass';
    rf.frequency.setValueAtTime(240, now);
    rf.frequency.exponentialRampToValueAtTime(1650, now + 0.12);
    rf.frequency.exponentialRampToValueAtTime(380, now + 0.72);
    rf.Q.value = 0.8;
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.001, now);
    rg.gain.linearRampToValueAtTime(0.42, now + 0.04);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    roar.connect(rf);
    rf.connect(rg);
    rg.connect(bus);
    roar.start(now, Math.random() * 0.7, 0.78);
  }

  /**
   * Subtle clean fighter-jet avionics lock click
   */
  public playLockChime(): void {
    if (!this.ctx || !this.whiteNoise || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastLockTime < 0.24) return;
    this.lastLockTime = now;

    const bus = this.createVoiceBus(0.28, 0, 0.14, 0.16, 'low');
    if (!bus) return;

    const freqs = [1174.66, 1567.98];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.036;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(t);
      osc.stop(t + 0.052);
    });
  }

  public playUiTick(): void {
    if (!this.ctx || this.muted) return;
    const bus = this.createVoiceBus(0.28, 0, 0.1, 0.08, 'low');
    if (!bus) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.028);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /**
   * Clean tactile armor impact tick (light) or heavy bulkhead crunch (heavy)
   */
  public playHit(heavy = false): void {
    if (!this.ctx || !this.pinkNoise || !this.whiteNoise || this.muted) return;
    const now = this.ctx.currentTime;
    const minGap = heavy ? 0.075 : 0.068;
    if (now - this.lastHitTime < minGap) return;
    this.lastHitTime = now;

    const bus = this.createVoiceBus(heavy ? 0.36 : 0.24, (Math.random() - 0.5) * 0.36, heavy ? 0.22 : 0.1, heavy ? 0.32 : 0.08, heavy ? 'high' : 'low');
    if (!bus) return;

    if (heavy) {
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(112, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.2);
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.38, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      sub.connect(sGain);
      sGain.connect(bus);
      sub.start(now);
      sub.stop(now + 0.25);

      const crunch = this.ctx.createBufferSource();
      crunch.buffer = this.pinkNoise;
      const cf = this.ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.setValueAtTime(680, now);
      cf.frequency.exponentialRampToValueAtTime(150, now + 0.22);
      cf.Q.value = 1.0;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.34, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      crunch.connect(cf);
      cf.connect(cg);
      cg.connect(bus);
      crunch.start(now, Math.random() * 0.6, 0.26);
    } else {
      const tick = this.ctx.createBufferSource();
      tick.buffer = this.whiteNoise;
      const tf = this.ctx.createBiquadFilter();
      tf.type = 'bandpass';
      tf.frequency.setValueAtTime(2400 + Math.random() * 800, now);
      tf.Q.value = 2.6;
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.24, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.026);
      tick.connect(tf);
      tf.connect(tg);
      tg.connect(bus);
      tick.start(now, Math.random() * 0.7, 0.03);

      const thump = this.ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(210 + Math.random() * 40, now);
      thump.frequency.exponentialRampToValueAtTime(92, now + 0.032);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.14, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
      thump.connect(pg);
      pg.connect(bus);
      thump.start(now);
      thump.stop(now + 0.042);
    }
  }

  public playKillConfirm(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastKillTime < 0.09) return;
    this.lastKillTime = now;

    const bus = this.createVoiceBus(0.32, 0, 0.2, 0.16, 'high');
    if (!bus) return;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.055);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(lp);
    lp.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playPlayerDamage(): void {
    if (!this.ctx || !this.brownNoise || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastDamageTime < 0.14) return;
    this.lastDamageTime = now;

    const bus = this.createVoiceBus(0.46, 0, 0.24, 0.34, 'high');
    if (!bus) return;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(96, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.22);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.42, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    sub.connect(sg);
    sg.connect(bus);
    sub.start(now);
    sub.stop(now + 0.27);

    const scrape = this.ctx.createBufferSource();
    scrape.buffer = this.brownNoise;
    const sf = this.ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(480, now);
    sf.frequency.exponentialRampToValueAtTime(160, now + 0.24);
    sf.Q.value = 1.4;
    const scg = this.ctx.createGain();
    scg.gain.setValueAtTime(0.36, now);
    scg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    scrape.connect(sf);
    sf.connect(scg);
    scg.connect(bus);
    scrape.start(now, Math.random() * 0.6, 0.28);
  }

  /**
   * Deep, warm, distortion-free cinematic orbital detonation
   */
  public playExplosion(scale = 1): void {
    if (!this.ctx || !this.pinkNoise || !this.brownNoise || !this.whiteNoise || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastExplosionTime < 0.11) return;
    this.lastExplosionTime = now;

    const s = Math.max(0.55, Math.min(2.2, scale));
    const dur = Math.min(1.8, 0.65 + s * 0.36);

    const bus = this.createVoiceBus(
      Math.min(0.48, 0.34 + s * 0.06),
      (Math.random() - 0.5) * 0.42,
      Math.min(0.36, 0.2 + s * 0.07),
      dur + 0.08,
      'high'
    );
    if (!bus) return;

    // 1. Clean initial blast transient
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.whiteNoise;
    const snapF = this.ctx.createBiquadFilter();
    snapF.type = 'bandpass';
    snapF.frequency.setValueAtTime(1600, now);
    snapF.frequency.exponentialRampToValueAtTime(220, now + 0.14);
    snapF.Q.value = 0.7;
    const snapG = this.ctx.createGain();
    snapG.gain.setValueAtTime(Math.min(0.32, 0.18 * s), now);
    snapG.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    snap.connect(snapF);
    snapF.connect(snapG);
    snapG.connect(bus);
    snap.start(now, Math.random() * 0.5, 0.17);

    // 2. Clean sub-bass shockwave boom (never exceeds headroom!)
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + dur * 0.62);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(Math.min(0.44, 0.26 * s), now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.7);
    sub.connect(subG);
    subG.connect(bus);
    sub.start(now);
    sub.stop(now + dur * 0.74);

    // 3. Smooth deep rolling rumble (normalized brown noise)
    const boom = this.ctx.createBufferSource();
    boom.buffer = this.brownNoise;
    const bf = this.ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.setValueAtTime(860 + s * 200, now);
    bf.frequency.exponentialRampToValueAtTime(75, now + dur);
    bf.Q.value = 0.75;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(Math.min(0.46, 0.28 * s), now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + dur);
    boom.connect(bf);
    bf.connect(bg);
    bg.connect(bus);
    boom.start(now, Math.random() * 0.4, dur + 0.04);

    // 4. Mid fiery body (filtered pink noise)
    const fire = this.ctx.createBufferSource();
    fire.buffer = this.pinkNoise;
    const ff = this.ctx.createBiquadFilter();
    ff.type = 'bandpass';
    ff.frequency.setValueAtTime(480 + s * 100, now + 0.02);
    ff.frequency.exponentialRampToValueAtTime(115, now + dur * 0.8);
    ff.Q.value = 0.7;
    const fg = this.ctx.createGain();
    fg.gain.setValueAtTime(0.001, now);
    fg.gain.linearRampToValueAtTime(Math.min(0.32, 0.18 * s), now + 0.045);
    fg.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);
    fire.connect(ff);
    ff.connect(fg);
    fg.connect(bus);
    fire.start(now, Math.random() * 0.4, dur * 0.9);
  }

  public playTelegraph(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTelegraphTime < 0.5) return;
    this.lastTelegraphTime = now;

    const bus = this.createVoiceBus(0.32, 0, 0.3, 0.65, 'low');
    if (!bus) return;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(52, now);
    sub.frequency.exponentialRampToValueAtTime(132, now + 0.5);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.28, now + 0.28);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    sub.connect(subG);
    subG.connect(bus);
    sub.start(now);
    sub.stop(now + 0.58);

    for (const detune of [-7, 7]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(98, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.5);
      osc.detune.value = detune;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(180, now);
      lp.frequency.exponentialRampToValueAtTime(860, now + 0.5);
      lp.Q.value = 1.8;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.1, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(bus);
      osc.start(now);
      osc.stop(now + 0.58);
    }
  }

  public playVictory(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const rootBus = this.createVoiceBus(0.38, 0, 0.42, 2.8, 'high');
    if (!rootBus) return;

    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(98, now);
    boom.frequency.exponentialRampToValueAtTime(49, now + 0.9);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.28, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    boom.connect(bg);
    bg.connect(rootBus);
    boom.start(now);
    boom.stop(now + 1.5);

    const notes: { freq: number; delay: number }[] = [
      { freq: 98.0, delay: 0 },
      { freq: 146.83, delay: 0.05 },
      { freq: 196.0, delay: 0.1 },
      { freq: 246.94, delay: 0.16 },
      { freq: 293.66, delay: 0.22 },
      { freq: 369.99, delay: 0.28 },
    ];
    notes.forEach(({ freq, delay }) => {
      if (!this.ctx) return;
      const t = now + delay;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(220, t);
      lp.frequency.exponentialRampToValueAtTime(1100, t + 0.55);
      lp.frequency.exponentialRampToValueAtTime(380, t + 2.2);
      lp.Q.value = 0.7;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.3);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
      lp.connect(g);
      g.connect(rootBus);

      for (const detune of [-6, 6]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.detune.value = detune;
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + 2.5);
      }
    });
  }

  public playDefeat(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const rootBus = this.createVoiceBus(0.42, 0, 0.44, 2.5, 'high');
    if (!rootBus) return;

    const notes: { freq: number; delay: number }[] = [
      { freq: 55.0, delay: 0 },
      { freq: 82.41, delay: 0.08 },
      { freq: 110.0, delay: 0.16 },
      { freq: 130.81, delay: 0.24 },
      { freq: 164.81, delay: 0.32 },
    ];
    notes.forEach(({ freq, delay }) => {
      if (!this.ctx) return;
      const t = now + delay;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, t);
      lp.frequency.exponentialRampToValueAtTime(140, t + 2.0);
      lp.Q.value = 0.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.072, t + 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
      lp.connect(g);
      g.connect(rootBus);

      for (const detune of [-5, 5]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t + 2.1);
        osc.detune.value = detune;
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + 2.3);
      }
    });
  }

  public dispose(): void {
    try {
      this.engineSubOsc?.stop();
      this.engineOscA?.stop();
      this.engineOscB?.stop();
      this.engineLfo?.stop();
      this.engineNoiseA?.stop();
      this.engineNoiseB?.stop();
      void this.ctx?.close();
    } catch {
      // ignore close errors
    }
    this.ctx = null;
    this.initialized = false;
    this.activeVoices = 0;
  }
}
