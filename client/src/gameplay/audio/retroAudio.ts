import type { DemoPowerUpId, SimCarState, SimEvent } from "../sim/types";

/**
 * Hybrid Retro Audio Engine for Dong Boys Racing:
 *  - 100% procedural 8-bit / 16-bit WebAudio synth for engine, RC whine,
 *    drift tire screech, low-grip surface rumble, and every gameplay SFX.
 *  - DynamicsCompressorNode limiter on master bus for zero digital clipping.
 *  - Toggleable bundled CC0 chiptune race music from `/audio/music/race_theme_1.mp3`
 *    & `race_theme_2.mp3` (served from `assets/audio/music/`).
 */
export class RetroAudioManager {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Continuous procedural engine + RC motor whine + tire/surface noise
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private rcWhineOsc: OscillatorNode | null = null;
  private rcWhineGain: GainNode | null = null;

  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Toggleable CC0 chiptune music
  private musicEl: HTMLAudioElement | null = null;
  private musicTrackIndex: 1 | 2 = 1;

  private unlocked = false;
  private muted = false;
  private musicEnabled = true;
  private masterVolume = 0.65;
  private rouletteTickAccum = 0;

  get isMuted(): boolean {
    return this.muted;
  }

  get isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  get volume(): number {
    return this.masterVolume;
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  /** Call on first user interaction (keydown / pointerdown) to unlock WebAudio safely. */
  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.15;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.compressor);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.setupContinuousLoops(this.ctx);
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }

    this.unlocked = true;
    this.syncMusicPlayback();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.03);
    }
    this.syncMusicPlayback();
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.syncMusicPlayback();
  }

  setMusicTrack(track: 1 | 2): void {
    if (this.musicTrackIndex === track) return;
    this.musicTrackIndex = track;
    if (this.musicEl) {
      this.musicEl.pause();
      this.musicEl = null;
    }
    this.syncMusicPlayback();
  }

  setVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
    }
    if (this.musicEl) {
      this.musicEl.volume = this.muted ? 0 : this.masterVolume * 0.34;
    }
  }

  /** Cleanly stop continuous oscillators, pause music, and close the AudioContext. */
  dispose(): void {
    if (this.musicEl) {
      this.musicEl.pause();
      this.musicEl.src = "";
      this.musicEl = null;
    }
    try {
      this.engineOsc?.stop();
    } catch {
      // ignore if already stopped
    }
    try {
      this.rcWhineOsc?.stop();
    } catch {
      // ignore if already stopped
    }
    try {
      this.noiseSource?.stop();
    } catch {
      // ignore if already stopped
    }
    this.engineOsc?.disconnect();
    this.engineFilter?.disconnect();
    this.engineGain?.disconnect();
    this.rcWhineOsc?.disconnect();
    this.rcWhineGain?.disconnect();
    this.noiseSource?.disconnect();
    this.noiseFilter?.disconnect();
    this.noiseGain?.disconnect();
    this.sfxGain?.disconnect();
    this.masterGain?.disconnect();
    this.compressor?.disconnect();

    this.engineOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.rcWhineOsc = null;
    this.rcWhineGain = null;
    this.noiseSource = null;
    this.noiseFilter = null;
    this.noiseGain = null;
    this.noiseBuffer = null;
    this.sfxGain = null;
    this.masterGain = null;
    this.compressor = null;
    this.unlocked = false;

    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      if (ctxToClose.state !== "closed") {
        void ctxToClose.close().catch(() => {
          // ignore close rejection
        });
      }
    }
  }

  private syncMusicPlayback(): void {
    if (!this.unlocked) return;

    if (!this.musicEnabled || this.muted) {
      if (this.musicEl && !this.musicEl.paused) {
        this.musicEl.pause();
      }
      return;
    }

    if (!this.musicEl) {
      const src =
        this.musicTrackIndex === 1
          ? "/audio/music/race_theme_1.mp3"
          : "/audio/music/race_theme_2.mp3";
      const el = new Audio(src);
      el.loop = true;
      el.volume = this.masterVolume * 0.34;
      this.musicEl = el;
    }

    this.musicEl.volume = this.masterVolume * 0.34;
    if (this.musicEl.paused) {
      void this.musicEl.play().catch(() => {
        // Ignore autoplay rejection until next gesture
      });
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Slightly stepped lo-fi retro noise
    let hold = 0;
    for (let i = 0; i < length; i++) {
      if (i % 3 === 0) hold = Math.random() * 2 - 1;
      data[i] = hold;
    }
    return buffer;
  }

  private setupContinuousLoops(ctx: AudioContext): void {
    if (!this.sfxGain || !this.noiseBuffer) return;

    // 1. Gritty retro engine rumble (sawtooth -> lowpass)
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    this.engineOsc.frequency.value = 58;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 260;
    this.engineFilter.Q.value = 2.5;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);
    this.engineOsc.start();

    // 2. Subtle high-pitched RC electric motor whine (triangle)
    this.rcWhineOsc = ctx.createOscillator();
    this.rcWhineOsc.type = "triangle";
    this.rcWhineOsc.frequency.value = 320;

    this.rcWhineGain = ctx.createGain();
    this.rcWhineGain.gain.value = 0.0;

    this.rcWhineOsc.connect(this.rcWhineGain);
    this.rcWhineGain.connect(this.sfxGain);
    this.rcWhineOsc.start();

    // 3. Bandpass retro noise for tire drift screech + off-road surface rumble
    this.noiseSource = ctx.createBufferSource();
    this.noiseSource.buffer = this.noiseBuffer;
    this.noiseSource.loop = true;

    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = "bandpass";
    this.noiseFilter.frequency.value = 1400;
    this.noiseFilter.Q.value = 4.0;

    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.0;

    this.noiseSource.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(this.sfxGain);
    this.noiseSource.start();
  }

  /** Update continuous engine pitch, RC whine, tire screech, and roulette tick every frame. */
  updateTelemetry(player: SimCarState, throttleHeld: boolean, dt: number, maxSpeed = 32): void {
    if (!this.ctx || !this.unlocked || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;

    const speedRatio = Math.min(1.5, player.speed / Math.max(1, maxSpeed));
    const boostPitch = player.boostSec > 0 ? 1.24 : 1.0;

    // Engine pitch & timbre
    if (this.engineOsc && this.engineFilter && this.engineGain) {
      const targetFreq = (52 + speedRatio * 125 + (throttleHeld ? 16 : 0)) * boostPitch;
      const targetCut = 220 + speedRatio * 520 + (player.boostSec > 0 ? 320 : 0);
      const targetVol = 0.045 + speedRatio * 0.055 + (throttleHeld ? 0.025 : 0);
      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(targetCut, now, 0.05);
      this.engineGain.gain.setTargetAtTime(targetVol, now, 0.06);
    }

    // RC electric whine
    if (this.rcWhineOsc && this.rcWhineGain) {
      const whineFreq = (300 + speedRatio * 740) * boostPitch;
      const whineVol = player.speed > 1.5 ? Math.min(0.042, speedRatio * 0.032) : 0.0;
      this.rcWhineOsc.frequency.setTargetAtTime(whineFreq, now, 0.04);
      this.rcWhineGain.gain.setTargetAtTime(whineVol, now, 0.06);
    }

    // Drift tire screech vs. corner-scrub chirp vs. low-grip gravel/grass rumble
    if (this.noiseFilter && this.noiseGain) {
      const movingFast = player.speed > Math.max(1.8, maxSpeed * 0.11);
      if (movingFast && player.drifting) {
        // High-pitched arcade drift squeal
        const squealFreq = 1450 + player.driftTier * 360 + Math.min(400, Math.abs(player.lateralSpeed) * 45);
        this.noiseFilter.frequency.setTargetAtTime(squealFreq, now, 0.04);
        this.noiseFilter.Q.setTargetAtTime(5.2, now, 0.04);
        this.noiseGain.gain.setTargetAtTime(0.085, now, 0.04);
      } else if (movingFast && player.cornerScrub > 0.35) {
        // Subtle tire-scrub chirp when low-Handling builds scrub speed hard in corners
        const scrubFreq = 1150 + player.cornerScrub * 380;
        this.noiseFilter.frequency.setTargetAtTime(scrubFreq, now, 0.05);
        this.noiseFilter.Q.setTargetAtTime(3.6, now, 0.05);
        this.noiseGain.gain.setTargetAtTime(0.025 + player.cornerScrub * 0.03, now, 0.05);
      } else if (movingFast && player.roadGrip < 0.88) {
        // Lo-fi dirt/grass/sand surface rustle
        const rumbleFreq = 340 + player.roadGrip * 380;
        this.noiseFilter.frequency.setTargetAtTime(rumbleFreq, now, 0.05);
        this.noiseFilter.Q.setTargetAtTime(1.4, now, 0.05);
        this.noiseGain.gain.setTargetAtTime(0.055 * (1.15 - player.roadGrip), now, 0.05);
      } else {
        this.noiseGain.gain.setTargetAtTime(0.0, now, 0.05);
      }
    }

    // Rapid retro blip while player's power-up roulette is spinning
    if (player.rouletteSec > 0) {
      this.rouletteTickAccum += dt;
      if (this.rouletteTickAccum >= 0.075) {
        this.rouletteTickAccum = 0;
        this.playTone(540 + (1 - player.rouletteSec) * 320, 0.038, "square", 0.08);
      }
    } else {
      this.rouletteTickAccum = 0;
    }
  }

  handleEvents(events: SimEvent[], playerId: string): void {
    if (!this.ctx || !this.unlocked || this.muted || this.ctx.state !== "running") return;

    for (const ev of events) {
      switch (ev.type) {
        case "countdown_tick":
          this.playCountdownTick(ev.value);
          break;
        case "rocket_start":
          if (ev.carId === playerId) this.playRocketStart();
          break;
        case "hop":
          if (ev.carId === playerId) this.playHop();
          break;
        case "drift_tier":
          if (ev.carId === playerId) this.playDriftTier(ev.tier);
          break;
        case "mini_turbo":
          if (ev.carId === playerId) this.playMiniTurbo(ev.tier);
          break;
        case "item_pickup":
          if (ev.carId === playerId) this.playItemPickup();
          break;
        case "roulette_lock":
          if (ev.carId === playerId) this.playRouletteLock();
          break;
        case "powerup_use":
          this.playPowerUpUse(ev.powerUpId, ev.carId === playerId ? 1.0 : 0.42);
          break;
        case "shield_ready":
          this.playShieldReady(ev.carId === playerId ? 1.0 : 0.42);
          break;
        case "fizz_boost_start":
          this.playFizzBoostStart(ev.carId === playerId ? 1.0 : 0.42);
          break;
        case "thong_slap":
          this.playThongSlap(ev.carId === playerId ? 1.0 : 0.35);
          break;
        case "thong_hit":
          this.playThongHit(ev.attackerId === playerId || ev.targetId === playerId ? 1.0 : 0.5);
          break;
        case "shield_block":
          this.playShieldBlock(ev.carId === playerId ? 1.0 : 0.5);
          break;
        case "spinout":
          this.playSpinout(ev.carId === playerId ? 1.0 : 0.45);
          break;
        case "magpie_warning":
          if (ev.targetId === playerId || ev.attackerId === playerId) {
            this.playMagpieWarning();
          }
          break;
        case "magpie_strike":
          this.playMagpieStrike();
          break;
        case "wall_bump":
          if (ev.carId === playerId) this.playBump(ev.intensity);
          break;
        case "car_bump":
          if (ev.carA === playerId || ev.carB === playerId) this.playBump(ev.intensity);
          break;
        case "lap_complete":
          if (ev.carId === playerId) this.playLapFanfare();
          break;
        default: {
          // Track / stunt events (forward-compatible with expanded SimEvent union)
          const ext = ev as { type: string; carId?: string };
          const isPlayer = !ext.carId || ext.carId === playerId;
          if (ext.type === "ramp_launch") {
            if (isPlayer) this.playRampLaunch();
          } else if (ext.type === "air_trick") {
            if (isPlayer) this.playAirTrick();
          } else if (ext.type === "ramp_land_boost") {
            if (isPlayer) this.playRampLandBoost();
          } else if (ext.type === "boost_pad") {
            if (isPlayer) this.playBoostPad();
          } else if (ext.type === "env_hazard_hit") {
            this.playEnvHazardHit(isPlayer ? 1.0 : 0.45);
          }
          break;
        }
      }
    }
  }

  playUiClick(): void {
    if (!this.ctx || !this.unlocked || this.muted || this.ctx.state !== "running") return;
    this.playTone(680, 0.04, "square", 0.09);
    this.playTone(940, 0.05, "square", 0.08, 0.035);
  }

  /** Play a car-specific retro arcade horn for the Mario Kart garage selection screen. */
  playCarHorn(carId?: string): void {
    if (!this.ctx || !this.unlocked || this.muted || this.ctx.state !== "running") return;

    switch (carId) {
      case "mx5_nd":
        // Bright Japanese roadster sporty double-beep!
        this.playTone(622.25, 0.085, "square", 0.11, 0);
        this.playTone(783.99, 0.085, "triangle", 0.1, 0);
        this.playTone(622.25, 0.11, "square", 0.11, 0.12);
        this.playTone(783.99, 0.11, "triangle", 0.1, 0.12);
        break;
      case "commodore_2006":
        // Muscular Aussie V8 low dual-horn blast
        this.playTone(329.63, 0.24, "sawtooth", 0.12, 0);
        this.playTone(415.3, 0.24, "sawtooth", 0.1, 0);
        break;
      case "hilux_2020":
        // Rugged deep ute/truck horn honk
        this.playTone(220, 0.28, "sawtooth", 0.13, 0, 214);
        this.playTone(277.18, 0.28, "sawtooth", 0.11, 0, 270);
        break;
      case "falcon_2012":
        // Classic Aussie ute punchy twin-tone
        this.playTone(369.99, 0.22, "sawtooth", 0.12, 0);
        this.playTone(466.16, 0.22, "square", 0.09, 0);
        break;
      case "subaru_xv":
        // Crisp rally twin-tone chirp
        this.playTone(523.25, 0.1, "square", 0.11, 0);
        this.playTone(659.25, 0.14, "square", 0.11, 0.09);
        break;
      case "festiva_1999":
        // Cheeky econobox "meep-meep!"
        this.playTone(783.99, 0.075, "square", 0.11, 0, 820);
        this.playTone(987.77, 0.075, "square", 0.09, 0, 1020);
        this.playTone(783.99, 0.095, "square", 0.11, 0.11, 830);
        this.playTone(987.77, 0.095, "square", 0.09, 0.11, 1040);
        break;
      case "i30_2015":
        // Modern upbeat hatch double-honk
        this.playTone(554.37, 0.09, "triangle", 0.12, 0);
        this.playTone(698.46, 0.09, "square", 0.09, 0);
        this.playTone(554.37, 0.12, "triangle", 0.12, 0.12);
        this.playTone(698.46, 0.12, "square", 0.09, 0.12);
        break;
      default:
        // Friendly retro arcade horn
        this.playTone(440, 0.16, "square", 0.11, 0);
        this.playTone(554.37, 0.16, "triangle", 0.1, 0);
        break;
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
    endFreq?: number
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + durationSec);
    }
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + durationSec);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.02);
  }

  private playNoiseBurst(durationSec: number, filterFreq: number, volume: number, delaySec = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delaySec;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(t0);
    src.stop(t0 + durationSec + 0.02);
  }

  private playCountdownTick(value: 3 | 2 | 1 | 0): void {
    if (value > 0) {
      this.playTone(440, 0.14, "square", 0.14, 0);
    } else {
      this.playTone(880, 0.3, "square", 0.18, 0);
      this.playTone(1174.6, 0.28, "triangle", 0.12, 0.02);
    }
  }

  private playRocketStart(): void {
    this.playTone(523.25, 0.08, "square", 0.15, 0);
    this.playTone(783.99, 0.09, "square", 0.15, 0.06);
    this.playTone(1046.5, 0.22, "sawtooth", 0.16, 0.12, 1320);
    this.playNoiseBurst(0.28, 2200, 0.16, 0.04);
  }

  private playHop(): void {
    this.playTone(210, 0.11, "square", 0.12, 0, 520);
  }

  private playDriftTier(tier: 1 | 2): void {
    if (tier === 1) {
      this.playTone(659.25, 0.07, "square", 0.11, 0);
      this.playTone(830.6, 0.1, "square", 0.12, 0.06);
    } else {
      this.playTone(783.99, 0.06, "square", 0.12, 0);
      this.playTone(987.77, 0.06, "square", 0.12, 0.055);
      this.playTone(1318.5, 0.14, "square", 0.14, 0.11);
    }
  }

  private playMiniTurbo(tier: 1 | 2): void {
    const peak = tier === 2 ? 980 : 720;
    this.playTone(240, 0.24, "sawtooth", 0.13, 0, peak);
    this.playTone(360, 0.28, "square", 0.1, 0.03, peak * 1.25);
    this.playNoiseBurst(0.28, tier === 2 ? 1800 : 1200, 0.16);
  }

  private playRampLaunch(): void {
    // Springy arcade launch whoosh off a stunt ramp
    this.playTone(190, 0.2, "triangle", 0.15, 0, 660);
    this.playTone(330, 0.16, "square", 0.1, 0.03, 880);
    this.playNoiseBurst(0.18, 1750, 0.13, 0.02);
  }

  private playAirTrick(): void {
    // Sparkling Mario-Kart-style 3-note ascending arpeggio chime!
    this.playTone(659.25, 0.075, "square", 0.13, 0);
    this.playTone(880, 0.08, "square", 0.13, 0.055);
    this.playTone(1318.5, 0.16, "triangle", 0.15, 0.11, 1567.98);
  }

  private playRampLandBoost(): void {
    // Punchy touchdown thump + snappy turbo surge!
    this.playTone(150, 0.1, "triangle", 0.18, 0, 62);
    this.playTone(392, 0.22, "sawtooth", 0.14, 0.03, 988);
    this.playTone(784, 0.18, "square", 0.11, 0.06, 1174.6);
    this.playNoiseBurst(0.24, 1950, 0.16, 0.02);
  }

  private playBoostPad(): void {
    // Crisp arcade chevron speed-pad zip!
    this.playTone(440, 0.18, "sawtooth", 0.14, 0, 1240);
    this.playTone(659.25, 0.16, "square", 0.11, 0.03, 1480);
    this.playNoiseBurst(0.2, 2400, 0.13, 0);
  }

  private playEnvHazardHit(scale: number): void {
    // Crunchy environmental bump + descending retro bonk
    this.playNoiseBurst(0.18, 680, 0.2 * scale, 0);
    this.playTone(310, 0.14, "sawtooth", 0.16 * scale, 0, 95);
    this.playTone(220, 0.18, "square", 0.12 * scale, 0.06, 72);
  }

  private playItemPickup(): void {
    this.playTone(587.3, 0.06, "square", 0.12, 0);
    this.playTone(880, 0.08, "square", 0.13, 0.055);
    this.playTone(1174.6, 0.11, "triangle", 0.14, 0.11);
  }

  private playRouletteLock(): void {
    this.playTone(784, 0.07, "square", 0.13, 0);
    this.playTone(1046.5, 0.15, "square", 0.15, 0.065);
  }

  private playPowerUpUse(id: DemoPowerUpId, scale: number): void {
    switch (id) {
      case "safety_cone":
        // Bunnings snag plop + sizzle
        this.playTone(310, 0.1, "triangle", 0.15 * scale, 0, 125);
        this.playNoiseBurst(0.14, 1600, 0.1 * scale, 0.03);
        break;
      case "poly_shield":
        // Wind-up aerosol sunscreen "pssshhht!" spray (protection chimes once finished!)
        this.playNoiseBurst(0.42, 3400, 0.17 * scale, 0);
        this.playNoiseBurst(0.38, 2800, 0.14 * scale, 0.32);
        break;
      case "lipo_turbo":
        // Snappy 0.55s soda can crack-open ("ksssh-POP!") + fast fizzy lemonade pour right into boost
        this.playTone(1450, 0.04, "square", 0.16 * scale, 0, 620);
        this.playNoiseBurst(0.14, 3600, 0.2 * scale, 0.03);
        this.playNoiseBurst(0.36, 2300, 0.15 * scale, 0.14);
        break;
      case "aussie_thong":
        // Giant double-plugger pop-out boing!
        this.playTone(220, 0.12, "triangle", 0.15 * scale, 0, 520);
        this.playTone(330, 0.14, "square", 0.11 * scale, 0.06, 680);
        break;
      case "homing_duck":
        // Crisp spinning Gum Stick throw whoosh!
        this.playNoiseBurst(0.18, 1250, 0.16 * scale, 0);
        this.playTone(460, 0.12, "triangle", 0.13 * scale, 0, 210);
        this.playTone(340, 0.14, "sine", 0.1 * scale, 0.08, 170);
        break;
      case "swooping_magpie":
        // Single iconic Swooping Magpie warble + ominous swoop whistle
        this.playTone(920, 0.08, "square", 0.15 * scale, 0, 1240);
        this.playTone(1180, 0.09, "square", 0.15 * scale, 0.08, 760);
        this.playTone(1040, 0.16, "sawtooth", 0.15 * scale, 0.17, 1460);
        break;
    }
  }

  private playShieldReady(scale: number): void {
    this.playTone(523.25, 0.1, "triangle", 0.14 * scale, 0, 784);
    this.playTone(784, 0.18, "square", 0.12 * scale, 0.06, 1046.5);
  }

  private playFizzBoostStart(scale: number): void {
    this.playTone(320, 0.32, "sawtooth", 0.16 * scale, 0, 1220);
    this.playTone(587.3, 0.08, "square", 0.13 * scale, 0);
    this.playTone(880, 0.18, "square", 0.14 * scale, 0.07);
    this.playNoiseBurst(0.38, 2400, 0.17 * scale, 0);
  }

  private playThongSlap(scale: number): void {
    // Rubbery downward THWACK!
    this.playNoiseBurst(0.11, 1350, 0.22 * scale, 0);
    this.playTone(195, 0.09, "triangle", 0.18 * scale, 0, 68);
  }

  private playThongHit(scale: number): void {
    // Extra-juicy slapstick BOING-WHACK on impact!
    this.playNoiseBurst(0.18, 1650, 0.26 * scale, 0);
    this.playTone(260, 0.14, "sawtooth", 0.2 * scale, 0, 82);
    this.playTone(420, 0.18, "square", 0.15 * scale, 0.05, 880);
  }

  private playShieldBlock(scale: number): void {
    this.playTone(1100, 0.08, "square", 0.16 * scale, 0, 620);
    this.playTone(1480, 0.15, "triangle", 0.16 * scale, 0.05, 880);
    this.playNoiseBurst(0.14, 2600, 0.14 * scale);
  }

  private playSpinout(scale: number): void {
    this.playTone(760, 0.14, "square", 0.15 * scale, 0, 380);
    this.playTone(520, 0.16, "square", 0.15 * scale, 0.12, 220);
    this.playTone(340, 0.22, "sawtooth", 0.14 * scale, 0.25, 110);
  }

  private playMagpieWarning(): void {
    this.playTone(880, 0.09, "square", 0.14, 0);
    this.playTone(660, 0.09, "square", 0.14, 0.11);
    this.playTone(880, 0.09, "square", 0.14, 0.22);
    this.playTone(660, 0.11, "square", 0.14, 0.33);
  }

  private playMagpieStrike(): void {
    this.playNoiseBurst(0.36, 480, 0.28);
    this.playTone(220, 0.3, "sawtooth", 0.2, 0, 55);
    this.playTone(640, 0.18, "square", 0.14, 0.04, 150);
  }

  private playBump(intensity: number): void {
    const vol = 0.08 + intensity * 0.14;
    this.playTone(145, 0.1, "triangle", vol, 0, 52);
    this.playNoiseBurst(0.08, 360, vol * 0.8);
  }

  private playLapFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, i === 3 ? 0.24 : 0.09, "square", 0.13, i * 0.085);
    });
  }
}
