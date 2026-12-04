export class AlpineAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private underwaterFilter: BiquadFilterNode | null = null;

  private muted = false;
  private ambientVol = 0.65;
  private sfxVol = 0.75;
  private initialized = false;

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
      this.ctx = new AudioCtx();

      this.underwaterFilter = this.ctx.createBiquadFilter();
      this.underwaterFilter.type = 'lowpass';
      this.underwaterFilter.frequency.value = 18000;
      this.underwaterFilter.Q.value = 0.7;
      this.underwaterFilter.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.underwaterFilter);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = this.ambientVol;
      this.ambientGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVol;
      this.sfxGain.connect(this.masterGain);

      const bufferSize = this.ctx.sampleRate * 3;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let b0 = 0,
        b1 = 0,
        b2 = 0,
        b3 = 0,
        b4 = 0,
        b5 = 0,
        b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
        b6 = white * 0.115926;
      }

      const windSource = this.ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 340;
      this.windFilter.Q.value = 0.9;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.25;

      windSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.ambientGain);
      windSource.start();

      // Continuous rain ambient hiss layer
      const rainSource = this.ctx.createBufferSource();
      rainSource.buffer = noiseBuffer;
      rainSource.loop = true;

      this.rainFilter = this.ctx.createBiquadFilter();
      this.rainFilter.type = 'highpass';
      this.rainFilter.frequency.value = 1400;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0;

      rainSource.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.ambientGain);
      rainSource.start();

      this.initialized = true;
    } catch {
      // Ignore if audio context blocked
    }
  }

  public setVolumes(muted: boolean, ambient: number, sfx: number): void {
    this.muted = muted;
    this.ambientVol = ambient;
    this.sfxVol = sfx;
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.04);
    this.ambientGain.gain.setTargetAtTime(ambient, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(sfx, now, 0.05);
  }

  public updateWindAndRain(
    altitude: number,
    speed: number,
    elapsed: number,
    rainIntensity: number,
    biomeWindMult = 1.0,
    underwaterMix = 0,
  ): void {
    if (!this.ctx || !this.windFilter || !this.windGain) return;
    const altNorm = Math.max(0, Math.min(1, (altitude + 5) / 55));
    const gust = 0.5 + 0.5 * Math.sin(elapsed * 0.37) * Math.cos(elapsed * 0.19);
    const targetFreq = (260 + altNorm * 480 + gust * 180 + speed * 8) * (0.7 + 0.3 * biomeWindMult);
    const targetGain = (0.16 + altNorm * 0.24 + gust * 0.12 + rainIntensity * 0.1) * Math.min(1.5, biomeWindMult);
    this.windFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.15);
    this.windGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.15);

    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(rainIntensity * 0.45, this.ctx.currentTime, 0.25);
    }
    if (this.underwaterFilter) {
      const cutoff = 18000 - underwaterMix * 17580;
      this.underwaterFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.08);
    }
  }

  public playThunder(distanceNorm: number): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dur = 1.9;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      const crack = t < 0.08 ? Math.sin(t * 210) * 0.9 : 0;
      const rumbleEnv = Math.pow(1 - t, 1.35);
      data[i] = ((Math.random() * 2 - 1) * rumbleEnv + crack) * 0.9;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100 - distanceNorm * 650, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + dur);

    const gain = this.ctx.createGain();
    const vol = Math.max(0.18, 0.65 - distanceNorm * 0.4);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public playFootstep(surface: 'grass' | 'stone' | 'water' | 'snow', sprinting: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const dur = surface === 'water' ? 0.16 : 0.085;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.pow(1 - i / data.length, surface === 'water' ? 1.4 : 2.6);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = surface === 'stone' ? 'lowpass' : 'bandpass';
    filter.frequency.value =
      surface === 'stone'
        ? 420
        : surface === 'water'
          ? 1250
          : surface === 'snow'
            ? 1900
            : 880;
    filter.Q.value = surface === 'stone' ? 1.2 : 1.8;

    const gain = this.ctx.createGain();
    gain.gain.value = (sprinting ? 0.24 : 0.15) * (0.85 + Math.random() * 0.3);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public playJump(): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.12);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playBeaconChime(): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freqs = [392.0, 493.88, 587.33, 783.99];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.45);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 1.5);
    });
  }

  public playUiClick(): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
