// Procedural Web Audio API soundscape — zero external audio files.

export class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private waterfallGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;
  private birdTimer = 3.5;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Shared 2-second pink-ish noise buffer for wind, water, rain & footsteps
      const sr = this.ctx.sampleRate;
      const len = sr * 2;
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.18) * 0.75;
      }
      this.noiseBuffer = buf;

      // Continuous wind loop
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 1.6;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.06;
      windSrc.connect(this.windFilter).connect(this.windGain).connect(this.masterGain);
      windSrc.start();

      // Continuous waterfall roar loop
      const wfSrc = this.ctx.createBufferSource();
      wfSrc.buffer = buf;
      wfSrc.loop = true;
      const wfFilter = this.ctx.createBiquadFilter();
      wfFilter.type = 'lowpass';
      wfFilter.frequency.value = 780;
      this.waterfallGain = this.ctx.createGain();
      this.waterfallGain.gain.value = 0.02;
      wfSrc.connect(wfFilter).connect(this.waterfallGain).connect(this.masterGain);
      wfSrc.start();

      // Continuous rain patter loop
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 1450;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.masterGain);
      rainSrc.start();

      this.unlocked = true;
    } catch {
      // Ignore if audio context unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
    }
  }

  public update(
    dt: number,
    windSpeed: number,
    playerSpeed: number,
    gliding: boolean,
    waterfallProximity: number,
    rainIntensity: number,
  ): void {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const now = this.ctx.currentTime;

    const targetWind = Math.min(0.45, 0.03 + windSpeed * 0.015 + playerSpeed * 0.008 + (gliding ? 0.14 : 0));
    this.windGain?.gain.setTargetAtTime(targetWind, now, 0.18);
    this.windFilter?.frequency.setTargetAtTime(
      240 + windSpeed * 28 + (gliding ? 280 : 0),
      now,
      0.2,
    );

    this.waterfallGain?.gain.setTargetAtTime(waterfallProximity * 0.36, now, 0.25);
    this.rainGain?.gain.setTargetAtTime(rainIntensity * 0.28, now, 0.25);

    // Occasional distant bird chirps in calm weather
    if (rainIntensity < 0.35) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = 4.5 + Math.random() * 8.5;
        this.playBirdChirp();
      }
    }
  }

  public playFootstep(surface: 'grass' | 'rock' | 'sand' | 'snow' | 'water'): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const gain = this.ctx.createGain();
    const vol = surface === 'water' ? 0.18 : 0.09;
    filter.frequency.value =
      surface === 'rock'
        ? 900
        : surface === 'snow'
          ? 2400
          : surface === 'water'
            ? 1200
            : surface === 'sand'
              ? 1600
              : 650;
    filter.Q.value = surface === 'rock' ? 2.8 : 1.1;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'water' ? 0.18 : 0.09));

    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now, Math.random() * 1.4, 0.22);
  }

  public playSplash(strength = 1.0): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.45);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(Math.min(0.45, 0.22 * strength), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now, Math.random() * 0.8, 0.6);
  }

  public playGliderDeploy(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.35);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.28, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now, 0, 0.45);
  }

  public playThunder(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 2.8);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.55, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 3.2);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now, 0, 3.3);
  }

  private playBirdChirp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = 2100 + Math.random() * 1100;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.38, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.19);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.032, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public dispose(): void {
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
