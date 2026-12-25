export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceLowpass: BiquadFilterNode | null = null;

  private windGain: GainNode | null = null;
  private cicadaGain: GainNode | null = null;
  private cicadaOscA: OscillatorNode | null = null;
  private cicadaOscB: OscillatorNode | null = null;
  private buzzGain: GainNode | null = null;
  private buzzPanner: StereoPannerNode | null = null;

  private muted = false;
  private bgmVolume = 0.7;
  private sfxVolume = 0.85;
  private initialized = false;
  private birdTimer = 1.5;
  private cricketTimer = 0.8;
  private baksoTimer = 14.0;
  private roosterTimer = 9.0;
  private pasarBellTimer = 19.0;
  private kuePutuTimer = 28.0;
  private melodyTimer = 1.2;
  private melodyStep = 0;
  private pasarMurmurGain: GainNode | null = null;
  private bedugPlayed = false;
  private rustleCooldown = 0;

  // Pentatonic warm gamelan-inspired frequencies (Hz)
  private readonly pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
  private readonly soreMelody = [392.0, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0, 329.63, 392.0, 523.25, 659.25, 587.33];

  public init(): void {
    try {
      if (this.initialized) {
        if (this.ctx?.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.52;
      this.masterGain.connect(this.ctx.destination);

      this.ambienceLowpass = this.ctx.createBiquadFilter();
      this.ambienceLowpass.type = 'lowpass';
      this.ambienceLowpass.frequency.value = 18000;
      this.ambienceLowpass.Q.value = 0.7;
      this.ambienceLowpass.connect(this.masterGain);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmVolume;
      this.bgmGain.connect(this.ambienceLowpass);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      this.setupAmbience();
      this.initialized = true;
    } catch (err) {
      console.warn('[AudioManager] Disabled safely due to init error:', err);
      this.initialized = false;
    }
  }

  private setupAmbience(): void {
    if (!this.ctx || !this.bgmGain) return;
    try {
      // Gentle filtered noise for kampung afternoon breeze
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.5;
      }

      const windSource = this.ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 420;
      windFilter.Q.value = 1.8;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.08;

      windSource.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.bgmGain);
      windSource.start();

      // Subtle warm 1990s distant Pasar Sore chatter murmur (soft bandpassed pink-like buzz)
      const pasarSource = this.ctx.createBufferSource();
      pasarSource.buffer = noiseBuffer;
      pasarSource.loop = true;
      const pasarFilter = this.ctx.createBiquadFilter();
      pasarFilter.type = 'bandpass';
      pasarFilter.frequency.value = 680;
      pasarFilter.Q.value = 1.1;
      this.pasarMurmurGain = this.ctx.createGain();
      this.pasarMurmurGain.gain.value = 0.022;
      pasarSource.connect(pasarFilter);
      pasarFilter.connect(this.pasarMurmurGain);
      this.pasarMurmurGain.connect(this.bgmGain);
      pasarSource.start();

      // Subtle tonggeret (cicada) shimmer that rises toward magrib
      this.cicadaGain = this.ctx.createGain();
      this.cicadaGain.gain.value = 0.0001;

      const cicadaFilter = this.ctx.createBiquadFilter();
      cicadaFilter.type = 'bandpass';
      cicadaFilter.frequency.value = 4600;
      cicadaFilter.Q.value = 6.0;

      this.cicadaOscA = this.ctx.createOscillator();
      this.cicadaOscA.type = 'sawtooth';
      this.cicadaOscA.frequency.value = 4550;

      this.cicadaOscB = this.ctx.createOscillator();
      this.cicadaOscB.type = 'triangle';
      this.cicadaOscB.frequency.value = 4612;

      this.cicadaOscA.connect(cicadaFilter);
      this.cicadaOscB.connect(cicadaFilter);
      cicadaFilter.connect(this.cicadaGain);
      this.cicadaGain.connect(this.bgmGain);
      this.cicadaOscA.start();
      this.cicadaOscB.start();

      // Spatial proximity dragonfly wing-buzz (stereo panned when sneaking close!)
      const buzzOsc = this.ctx.createOscillator();
      buzzOsc.type = 'sawtooth';
      buzzOsc.frequency.value = 148;
      const buzzFilter = this.ctx.createBiquadFilter();
      buzzFilter.type = 'bandpass';
      buzzFilter.frequency.value = 320;
      buzzFilter.Q.value = 3.2;

      this.buzzGain = this.ctx.createGain();
      this.buzzGain.gain.value = 0.0001;

      buzzOsc.connect(buzzFilter);
      buzzFilter.connect(this.buzzGain);
      if (typeof this.ctx.createStereoPanner === 'function') {
        this.buzzPanner = this.ctx.createStereoPanner();
        this.buzzGain.connect(this.buzzPanner);
        this.buzzPanner.connect(this.bgmGain);
      } else {
        this.buzzGain.connect(this.bgmGain);
      }
      buzzOsc.start();
    } catch (err) {
      console.warn('[AudioManager] Ambience setup skipped:', err);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.52, this.ctx.currentTime, 0.05);
    }
  }

  public setBgmVolume(vol: number): void {
    this.bgmVolume = Math.min(1, Math.max(0, vol));
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.05);
    }
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = Math.min(1, Math.max(0, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.05);
    }
  }

  public setFocusMuffle(active: boolean): void {
    if (!this.ambienceLowpass || !this.ctx) return;
    const targetHz = active ? 650 : 18000;
    this.ambienceLowpass.frequency.setTargetAtTime(targetHz, this.ctx.currentTime, active ? 0.14 : 0.18);
  }

  public silenceProximityBuzz(softenAmbience = false): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.buzzGain) {
      this.buzzGain.gain.setTargetAtTime(0.0001, now, 0.06);
    }
    if (softenAmbience && this.cicadaGain) {
      this.cicadaGain.gain.setTargetAtTime(0.003, now, 0.2);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getBgmVolume(): number {
    return this.bgmVolume;
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public updateAmbience(
    dt: number,
    dayProgress: number,
    closestBugDist = Infinity,
    closestBugPan = 0,
    feverActive = false,
  ): void {
    if (!this.initialized || !this.ctx || this.muted) return;
    if (this.rustleCooldown > 0) this.rustleCooldown -= dt;

    const now = this.ctx.currentTime;
    if (this.windGain) {
      const breezeLevel = 0.075 - dayProgress * 0.03;
      this.windGain.gain.setTargetAtTime(Math.max(0.03, breezeLevel), now, 0.3);
    }
    if (this.pasarMurmurGain) {
      // Pasar Sore bustles warmly in afternoon, gently softens right before Magrib
      const pasarLevel = 0.024 * (1 - dayProgress * 0.55);
      this.pasarMurmurGain.gain.setTargetAtTime(Math.max(0.008, pasarLevel), now, 0.4);
    }
    if (this.cicadaGain) {
      // Tonggeret gets louder past 45% toward sunset/magrib
      const duskFactor = Math.max(0, (dayProgress - 0.35) / 0.65);
      this.cicadaGain.gain.setTargetAtTime(0.001 + duskFactor * 0.045, now, 0.4);
    }
    if (this.buzzGain) {
      const prox = closestBugDist < 3.6 ? Math.pow(1 - closestBugDist / 3.6, 2) : 0;
      this.buzzGain.gain.setTargetAtTime(0.0001 + prox * 0.055, now, 0.08);
      if (this.buzzPanner) {
        this.buzzPanner.pan.setTargetAtTime(closestBugPan, now, 0.08);
      }
    }

    // Occasional afternoon birds (stronger earlier in afternoon)
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      if (dayProgress < 0.72) {
        this.playBirdChirp();
      }
      this.birdTimer = 3.2 + Math.random() * 4.5 + dayProgress * 4;
    }

    // Crickets rise noticeably past 17:45 (0.875)
    this.cricketTimer -= dt;
    if (this.cricketTimer <= 0) {
      if (dayProgress > 0.5) {
        this.playCricketPulse(dayProgress >= 0.875 ? 1.8 : 1.0);
      }
      this.cricketTimer = dayProgress >= 0.875 ? 0.85 + Math.random() * 1.1 : 1.4 + Math.random() * 2.2;
    }

    // 1990s Kampung Nostalgia: Tukang Bakso / Kentongan bambu "tok.. tok.. tok.."
    this.baksoTimer -= dt;
    if (this.baksoTimer <= 0) {
      this.playTukangBakso();
      this.baksoTimer = 26 + Math.random() * 18;
    }

    // Afternoon rooster crow far across the ridge
    this.roosterTimer -= dt;
    if (this.roosterTimer <= 0) {
      if (dayProgress < 0.72) this.playRooster();
      this.roosterTimer = 32 + Math.random() * 20;
    }

    // 1990s Pasar Sore nostalgia: Es Cendol / Es Krim bell ("tring-tring!")
    this.pasarBellTimer -= dt;
    if (this.pasarBellTimer <= 0) {
      if (dayProgress < 0.88) this.playPasarBell();
      this.pasarBellTimer = 24 + Math.random() * 18;
    }

    // 1990s Pasar Sore iconic steam whistle: Abang Kue Putu Bambu ("ngiiiing...")
    this.kuePutuTimer -= dt;
    if (this.kuePutuTimer <= 0) {
      if (dayProgress > 0.25 && dayProgress < 0.92) this.playKuePutuWhistle();
      this.kuePutuTimer = 34 + Math.random() * 22;
    }

    // Gentle warm nostalgic 90s afternoon plucked pentatonic motif (faster & livelier during Fever!)
    this.melodyTimer -= dt;
    if (this.melodyTimer <= 0) {
      this.playMelodyPluck(feverActive);
      this.melodyTimer = feverActive ? 0.34 : 0.78 + (this.melodyStep % 3 === 0 ? 0.28 : 0);
    }

    // Warm echoing Bedug Masjid as Magrib approaches (17:50!)
    if (!this.bedugPlayed && dayProgress >= 0.89) {
      this.bedugPlayed = true;
      this.playBedugMagrib();
    }
  }

  public resetDayAudio(): void {
    this.bedugPlayed = false;
    this.setFocusMuffle(false);
  }

  private playTukangBakso(): void {
    if (!this.ctx || !this.bgmGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const panner =
        typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.value = Math.random() > 0.5 ? 0.65 : -0.65;
        panner.connect(this.bgmGain);
      }
      const dest = panner ?? this.bgmGain;
      [0, 0.24, 0.48, 0.78, 1.02].forEach((offset) => {
        if (!this.ctx) return;
        const start = now + offset;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(980, start);
        osc.frequency.exponentialRampToValueAtTime(420, start + 0.045);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.05, start + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.06);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 0.07);
      });
    } catch {
      // Ignore
    }
  }

  private playRooster(): void {
    if (!this.ctx || !this.bgmGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const notes: [number, number, number][] = [
        [0, 0.14, 620],
        [0.16, 0.12, 740],
        [0.3, 0.16, 680],
        [0.48, 0.48, 860],
      ];
      for (const [off, dur, freq] of notes) {
        const start = now + off;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = freq * 1.6;
        filt.Q.value = 3.5;
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.88, start + dur);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.03, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(filt);
        filt.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      }
    } catch {
      // Ignore
    }
  }

  public playBedugMagrib(): void {
    if (!this.ctx || !this.bgmGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      [0, 0.85, 1.7, 2.3, 2.75, 3.12, 3.42].forEach((off, idx) => {
        if (!this.ctx || !this.bgmGain) return;
        const start = now + off;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx > 2 ? 102 : 92, start);
        osc.frequency.exponentialRampToValueAtTime(48, start + 0.42);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.24, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.65);
        osc.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(start);
        osc.stop(start + 0.68);
      });
    } catch {
      // Ignore
    }
  }

  public playPerfectChime(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      [784, 1046.5, 1568].forEach((f, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const start = now + i * 0.045;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.16, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.42);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.45);
      });
    } catch {
      // Ignore
    }
  }

  public playCameraShutter(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.055);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // Ignore
    }
  }

  private playBirdChirp(): void {
    if (!this.ctx || !this.bgmGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const base = 2100 + Math.random() * 700;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.38, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.19);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);

      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + 0.23);
    } catch {
      // Ignore
    }
  }

  private playCricketPulse(boost = 1.0): void {
    if (!this.ctx || !this.bgmGain) return;
    try {
      const now = this.ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const start = now + i * 0.085;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 3900 + Math.random() * 140;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.022 * boost, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.065);
        osc.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(start);
        osc.stop(start + 0.075);
      }
    } catch {
      // Ignore
    }
  }

  public playSwing(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch {
      // Ignore
    }
  }

  public playCatch(combo: number, isRainbow: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const idx = Math.min(this.pentatonic.length - 1, Math.max(0, combo - 1));
      const rootFreq = this.pentatonic[idx];

      const notes = isRainbow
        ? [rootFreq, rootFreq * 1.25, rootFreq * 1.5, rootFreq * 2.0]
        : [rootFreq, rootFreq * 1.5];

      notes.forEach((freq, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const start = now + i * 0.06;
        const osc = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.value = freq;
        overtone.type = 'triangle';
        overtone.frequency.value = freq * 2.01;

        const overtoneGain = this.ctx.createGain();
        overtoneGain.gain.value = 0.18;

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(isRainbow ? 0.2 : 0.16, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + (isRainbow ? 0.72 : 0.45));

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + 0.75);
        overtone.stop(start + 0.75);
      });
    } catch {
      // Ignore
    }
  }

  public playDipSap(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.34);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.38);
    } catch {
      // Ignore
    }
  }

  public playStartle(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.05, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.12);
    } catch {
      // Ignore
    }
  }

  public playBushSnag(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.16);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      // Ignore
    }
  }

  public playGrassRustle(): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.rustleCooldown > 0) return;
    try {
      this.rustleCooldown = 0.24;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135 + Math.random() * 50, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.08);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch {
      // Ignore
    }
  }

  public playPasarBell(): void {
    if (!this.ctx || !this.bgmGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const panner =
        typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.value = (Math.random() - 0.5) * 0.9;
        panner.connect(this.bgmGain);
      }
      const dest = panner ?? this.bgmGain;
      [0, 0.11, 0.22, 0.42, 0.53].forEach((off) => {
        if (!this.ctx) return;
        const start = now + off;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2480, start);
        osc.frequency.exponentialRampToValueAtTime(2390, start + 0.08);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.036, start + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.095);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 0.11);
      });
    } catch {
      // Ignore
    }
  }

  private playKuePutuWhistle(): void {
    if (!this.ctx || !this.bgmGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1680, now);
      osc.frequency.linearRampToValueAtTime(1820, now + 0.45);
      osc.frequency.linearRampToValueAtTime(1750, now + 1.35);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.022, now + 0.22);
      gain.gain.setValueAtTime(0.02, now + 1.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + 1.6);
    } catch {
      // Ignore
    }
  }

  private playMelodyPluck(feverActive: boolean): void {
    if (!this.ctx || !this.bgmGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const note = this.soreMelody[this.melodyStep % this.soreMelody.length];
      this.melodyStep++;
      const freq = feverActive ? note * 1.25 : note;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = feverActive ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(feverActive ? 0.048 : 0.024, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (feverActive ? 0.32 : 0.65));
      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + 0.68);
    } catch {
      // Ignore
    }
  }

  public playLungeDash(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      // Ignore
    }
  }

  public playFeverStart(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const start = now + i * 0.055;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.19, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.55);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.58);
      });
    } catch {
      // Ignore
    }
  }

  public playPowerUpPickup(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      [659.25, 880.0, 1174.66].forEach((f, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const start = now + i * 0.06;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.17, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.34);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.36);
      });
    } catch {
      // Ignore
    }
  }

  public playCoinUpgrade(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      [987.77, 1318.51].forEach((f, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const start = now + i * 0.07;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.16, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.28);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.3);
      });
    } catch {
      // Ignore
    }
  }

  public playLockOn(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      [880, 1318.5].forEach((f, i) => {
        if (!this.ctx || !this.sfxGain) return;
        const start = now + i * 0.032;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.09);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.1);
      });
    } catch {
      // Ignore
    }
  }

  public playLockBreak(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.10, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch {
      // Ignore
    }
  }
}
