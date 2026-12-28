import { getPowerUpById, getTuningPreset } from "@dbr/shared";
import {
  DEFAULT_PHYSICS_PARAMS,
  DEMO_CAR_SPECS,
  DEMO_POWERUP_IDS,
  type DemoPowerUpId,
  type DemoTuningId,
  type PhysicsParams,
  type SimCarState,
  type SimEvent,
} from "../sim/types";
import type { RaceSimulation } from "../sim/raceSim";
import type { RetroAudioManager } from "../audio/retroAudio";
import { MinimapRenderer } from "./minimap";

export interface PressedKeysState {
  w: boolean;
  a: boolean;
  s: boolean;
  d: boolean;
  space: boolean;
  enter: boolean;
}

export interface HudCallbacks {
  onSelectCar: (tuningId: DemoTuningId) => void;
  onToggleShadows: (enabled: boolean) => void;
  onRespawn: () => void;
  onResetRace: () => void;
  /** When true, show clean tuning preset names instead of sandbox placeholder car names. */
  usePresetLabels?: boolean;
}

const YELLOW_LEMONADE_CAN_SVG = `<svg viewBox="0 0 32 32" width="1.15em" height="1.15em" style="vertical-align:-0.2em;display:inline-block" aria-hidden="true">
  <rect x="8" y="5" width="16" height="22" rx="3" fill="#FACC15" stroke="#854D0E" stroke-width="1.5"/>
  <path d="M8.5 11.5 L23.5 16.5 L23.5 21.5 L8.5 16.5 Z" fill="#166534"/>
  <rect x="9" y="4" width="14" height="3" rx="1.2" fill="#E2E8F0" stroke="#64748B" stroke-width="1"/>
  <rect x="13" y="2.2" width="6" height="2" rx="0.8" fill="#CBD5E1" stroke="#475569" stroke-width="0.8"/>
  <rect x="9" y="25.5" width="14" height="2.4" rx="1" fill="#CBD5E1"/>
  <circle cx="25.5" cy="6.5" r="1.6" fill="#FEF08A"/>
  <circle cx="27.5" cy="10" r="1.1" fill="#FFFFFF"/>
</svg>`;

const WISPY_GUM_STICK_SVG = `<svg viewBox="0 0 32 32" width="1.18em" height="1.18em" style="vertical-align:-0.2em;display:inline-block" aria-hidden="true">
  <path d="M5 26 Q11 21 15 16 T27 6" fill="none" stroke="#8B5A2B" stroke-width="2.3" stroke-linecap="round"/>
  <path d="M13 18 Q10 13 8 9" fill="none" stroke="#A67244" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M19 13 Q23 13 26 15" fill="none" stroke="#8B5A2B" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M22 10 Q21 6 22 3.5" fill="none" stroke="#A67244" stroke-width="1.15" stroke-linecap="round"/>
  <ellipse cx="7.4" cy="7.5" rx="2.6" ry="1.15" transform="rotate(-48 7.4 7.5)" fill="#84CC16"/>
  <ellipse cx="27.2" cy="5.5" rx="2.7" ry="1.15" transform="rotate(-28 27.2 5.5)" fill="#65A30D"/>
  <ellipse cx="26.8" cy="15.3" rx="2.3" ry="1.0" transform="rotate(18 26.8 15.3)" fill="#84CC16"/>
</svg>`;

const POWERUP_META: Record<
  DemoPowerUpId,
  { iconHtml: string; tierLabel: string; accent: string }
> = {
  safety_cone: { iconHtml: "🌭", tierLabel: "1ST • TRAP", accent: "#EA580C" },
  poly_shield: { iconHtml: "🧴", tierLabel: "FRONT • DEF", accent: "#7DD3FC" },
  lipo_turbo: { iconHtml: YELLOW_LEMONADE_CAN_SVG, tierLabel: "MID • BOOST", accent: "#FACC15" },
  aussie_thong: { iconHtml: "🩴", tierLabel: "MID/BACK • MELEE", accent: "#0EA5E9" },
  homing_duck: { iconHtml: WISPY_GUM_STICK_SVG, tierLabel: "BACK • 30M THROW", accent: "#A16207" },
  swooping_magpie: { iconHtml: "🦅", tierLabel: "LAST • LEADER HUNT", accent: "#EF4444" },
};

function ordinal(place: number): { num: string; suffix: string } {
  if (place === 1) return { num: "1", suffix: "ST" };
  if (place === 2) return { num: "2", suffix: "ND" };
  if (place === 3) return { num: "3", suffix: "RD" };
  return { num: String(place), suffix: "TH" };
}

interface SliderSpec {
  key: keyof PhysicsParams;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}

const TUNER_SLIDERS: SliderSpec[] = [
  { key: "baseTopSpeed", label: "Top Speed", min: 18, max: 48, step: 1, unit: "m/s" },
  { key: "baseAcceleration", label: "Acceleration", min: 10, max: 44, step: 1, unit: "m/s²" },
  { key: "baseSteerRate", label: "Steering Rate", min: 1.4, max: 3.6, step: 0.05, unit: "rad/s" },
  { key: "lateralGrip", label: "Road Grip Stiffness", min: 4.0, max: 16.0, step: 0.2, unit: "" },
  { key: "driftGripFactor", label: "Drift Slide Grip", min: 0.15, max: 0.75, step: 0.02, unit: "×" },
  { key: "hopImpulse", label: "Drift Hop Height", min: 2.0, max: 11.0, step: 0.2, unit: "m/s" },
  { key: "driftTier1Sec", label: "Drift T1 Charge", min: 0.3, max: 1.5, step: 0.05, unit: "s" },
  { key: "driftTier2Sec", label: "Drift T2 Charge", min: 0.8, max: 2.6, step: 0.05, unit: "s" },
  { key: "lipoBoostMult", label: "Fizz Turbo Power", min: 1.15, max: 1.8, step: 0.02, unit: "×" },
];

export class HudController {
  private sim: RaceSimulation;
  private audio: RetroAudioManager;
  private callbacks: HudCallbacks;
  private minimap: MinimapRenderer;

  // Cached DOM nodes
  private speedValueEl: HTMLElement;
  private speedFillEl: HTMLElement;
  private driftBadgeEl: HTMLElement;

  private gripValueEl: HTMLElement;
  private gripSurfaceEl: HTMLElement;
  private gripFillEl: HTMLElement;
  private gripStateEl: HTMLElement;

  private placeNumEl: HTMLElement;
  private placeSuffixEl: HTMLElement;
  private placeTotalEl: HTMLElement;
  private lapTextEl: HTMLElement;
  private lapTimeEl: HTMLElement | null;
  private bestLapEl: HTMLElement | null;
  private standingsListEl: HTMLElement;

  private countdownEl: HTMLElement | null;
  private countdownGoTimerSec = 0;
  private rearWarningEl: HTMLElement | null;

  private powerupBoxEl: HTMLElement;
  private powerupIconEl: HTMLElement;
  private powerupNameEl: HTMLElement;
  private powerupTierEl: HTMLElement;
  private powerupPromptEl: HTMLElement;
  private buffBarContainerEl: HTMLElement;

  private bannerEl: HTMLElement;
  private bannerTimerSec = 0;

  private keyEls: Record<keyof PressedKeysState, HTMLElement>;
  private carButtons = new Map<DemoTuningId, HTMLButtonElement>();
  private sliderInputs = new Map<keyof PhysicsParams, { input: HTMLInputElement; valEl: HTMLElement }>();

  private tunerDrawerEl: HTMLElement;
  private tunerToggleBtn: HTMLButtonElement;
  private audioMuteBtn: HTMLButtonElement;
  private musicToggleBtn: HTMLButtonElement;
  private shadowsToggleBtn: HTMLButtonElement;
  private aiToggleBtn: HTMLButtonElement;
  private perfStatsEl: HTMLElement | null;

  private shadowsOn = true;

  // DOM diff caches to eliminate per-frame innerHTML teardown & layout thrashing!
  private lastKeys: PressedKeysState = {
    w: false,
    a: false,
    s: false,
    d: false,
    space: false,
    enter: false,
  };
  private lastSpeedKmh = -1;
  private lastSpeedBoosting: boolean | null = null;
  private lastDriftBadgeKey = "";
  private lastGripKey = "";
  private lastPlaceKey = "";
  private lastLapTimeKey = "";
  private lastBestLapKey = "";
  private lastRearWarningKey = "";
  private lastStandingsKey = "";
  private lastPowerUpKey = "";
  private lastBuffKey = "";

  constructor(sim: RaceSimulation, audio: RetroAudioManager, callbacks: HudCallbacks) {
    this.sim = sim;
    this.audio = audio;
    this.callbacks = callbacks;

    const canvas = document.getElementById("minimap-canvas") as HTMLCanvasElement;
    this.minimap = new MinimapRenderer(canvas, sim.world);

    this.speedValueEl = document.getElementById("hud-speed-val")!;
    this.speedFillEl = document.getElementById("hud-speed-fill")!;
    this.driftBadgeEl = document.getElementById("hud-drift-badge")!;

    this.gripValueEl = document.getElementById("hud-grip-val")!;
    this.gripSurfaceEl = document.getElementById("hud-grip-surface")!;
    this.gripFillEl = document.getElementById("hud-grip-fill")!;
    this.gripStateEl = document.getElementById("hud-grip-state")!;

    this.placeNumEl = document.getElementById("hud-place-num")!;
    this.placeSuffixEl = document.getElementById("hud-place-suffix")!;
    this.placeTotalEl = document.getElementById("hud-place-total")!;
    this.lapTextEl = document.getElementById("hud-lap-text")!;
    this.lapTimeEl = document.getElementById("hud-lap-time");
    this.bestLapEl = document.getElementById("hud-best-lap");
    this.standingsListEl = document.getElementById("hud-standings-list")!;

    this.countdownEl = document.getElementById("hud-countdown");
    this.rearWarningEl = document.getElementById("hud-rear-warning");

    this.powerupBoxEl = document.getElementById("hud-powerup-box")!;
    this.powerupIconEl = document.getElementById("hud-powerup-icon")!;
    this.powerupNameEl = document.getElementById("hud-powerup-name")!;
    this.powerupTierEl = document.getElementById("hud-powerup-tier")!;
    this.powerupPromptEl = document.getElementById("hud-powerup-prompt")!;
    this.buffBarContainerEl = document.getElementById("hud-buff-bars")!;

    this.bannerEl = document.getElementById("hud-banner")!;

    this.keyEls = {
      w: document.getElementById("key-w")!,
      a: document.getElementById("key-a")!,
      s: document.getElementById("key-s")!,
      d: document.getElementById("key-d")!,
      space: document.getElementById("key-space")!,
      enter: document.getElementById("key-enter")!,
    };

    this.tunerDrawerEl = document.getElementById("tuner-drawer")!;
    this.tunerToggleBtn = document.getElementById("btn-toggle-tuner") as HTMLButtonElement;
    this.audioMuteBtn = document.getElementById("btn-audio-mute") as HTMLButtonElement;
    this.musicToggleBtn = document.getElementById("btn-music-toggle") as HTMLButtonElement;
    this.shadowsToggleBtn = document.getElementById("btn-shadows-toggle") as HTMLButtonElement;
    this.aiToggleBtn = document.getElementById("btn-toggle-ai") as HTMLButtonElement;
    this.perfStatsEl = document.getElementById("hud-perf-stats");

    this.buildCarSwitcher();
    this.buildTunerPanel();
    this.bindHeaderControls();
    this.syncCarButtons(sim.player.tuningId);
  }

  private buildCarSwitcher(): void {
    const container = document.getElementById("car-switcher-list")!;
    container.innerHTML = "";

    DEMO_CAR_SPECS.forEach((spec, idx) => {
      const preset = getTuningPreset(spec.tuningId);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "car-pill";
      btn.dataset.tuning = spec.tuningId;
      const titleText = this.callbacks.usePresetLabels ? preset.label : spec.codeName;
      const roleText = this.callbacks.usePresetLabels
        ? spec.tuningId === "speed"
          ? "HIGH VMAX"
          : spec.tuningId === "acceleration"
          ? "FAST LAUNCH"
          : "TIGHT GRIP"
        : preset.label;
      btn.innerHTML = `
        <div class="car-pill-head">
          <span class="car-swatch" style="background:${spec.bodyHex}; border-color:${spec.stripeHex}"></span>
          <span class="car-name">[${idx + 1}] ${titleText}</span>
          <span class="car-role">${roleText}</span>
        </div>
        <div class="car-bars">
          ${this.renderMiniStat("SPD", preset.bars.speed)}
          ${this.renderMiniStat("ACC", preset.bars.acceleration)}
          ${this.renderMiniStat("HND", preset.bars.handling)}
        </div>
      `;
      btn.addEventListener("click", () => {
        this.audio.unlock();
        this.audio.playUiClick();
        this.callbacks.onSelectCar(spec.tuningId);
        this.syncCarButtons(spec.tuningId);
        this.showBanner(
          this.callbacks.usePresetLabels
            ? `TUNING: ${preset.label.toUpperCase()}`
            : `${spec.codeName.toUpperCase()} — ${preset.label.toUpperCase()}`,
          spec.bodyHex,
          1.5
        );
        btn.blur();
      });
      container.appendChild(btn);
      this.carButtons.set(spec.tuningId, btn);
    });
  }

  private renderMiniStat(label: string, score: number): string {
    let segs = "";
    for (let i = 1; i <= 5; i++) {
      segs += `<span class="seg ${i <= score ? "on" : ""}"></span>`;
    }
    return `<div class="stat-row"><span class="stat-lbl">${label}</span><span class="stat-segs">${segs}</span></div>`;
  }

  syncCarButtons(activeTuning: DemoTuningId): void {
    for (const [id, btn] of this.carButtons.entries()) {
      btn.classList.toggle("active", id === activeTuning);
    }
  }

  private buildTunerPanel(): void {
    // 1. Physics sliders
    const sliderList = document.getElementById("tuner-sliders")!;
    sliderList.innerHTML = "";

    for (const spec of TUNER_SLIDERS) {
      const row = document.createElement("div");
      row.className = "tuner-row";
      const val = this.sim.params[spec.key];

      const labelEl = document.createElement("label");
      labelEl.className = "tuner-label";
      labelEl.innerHTML = `<span>${spec.label}</span><span class="tuner-val">${this.formatSliderVal(val, spec)}</span>`;
      const valSpan = labelEl.querySelector(".tuner-val") as HTMLElement;

      const input = document.createElement("input");
      input.type = "range";
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);
      input.value = String(val);

      input.addEventListener("input", () => {
        const parsed = parseFloat(input.value);
        (this.sim.params as unknown as Record<string, number>)[spec.key] = parsed;
        valSpan.textContent = this.formatSliderVal(parsed, spec);
      });
      input.addEventListener("change", () => input.blur());

      row.append(labelEl, input);
      sliderList.appendChild(row);
      this.sliderInputs.set(spec.key, { input, valEl: valSpan });
    }

    // 2. Instant Power-Up Grant Buttons
    const puGrid = document.getElementById("tuner-powerups")!;
    puGrid.innerHTML = "";
    for (const id of DEMO_POWERUP_IDS) {
      const def = getPowerUpById(id);
      const meta = POWERUP_META[id];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dev-btn";
      btn.style.borderLeftColor = meta.accent;
      btn.innerHTML = `<span>${meta.iconHtml} ${def.name}</span><small>${meta.tierLabel}</small>`;
      btn.addEventListener("click", () => {
        this.audio.unlock();
        this.audio.playUiClick();
        this.sim.grantPlayerPowerUp(id);
        this.showBanner(`EQUIPPED: ${def.name.toUpperCase()}`, meta.accent, 1.3);
        btn.blur();
      });
      puGrid.appendChild(btn);
    }

    // 3. Comeback odds & pack position testers
    const bindBtn = (id: string, fn: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("click", () => {
        this.audio.unlock();
        this.audio.playUiClick();
        fn();
        (el as HTMLElement).blur();
      });
    };

    bindBtn("btn-roll-1st", () => {
      const rolled = this.sim.rollPlayerPowerUpAsPlace(1);
      this.showBanner(`1ST-PLACE ROLL → ${getPowerUpById(rolled).name.toUpperCase()}`, POWERUP_META[rolled].accent, 1.6);
    });
    bindBtn("btn-roll-mid", () => {
      const rolled = this.sim.rollPlayerPowerUpAsPlace(2);
      this.showBanner(`MID-PACK ROLL → ${getPowerUpById(rolled).name.toUpperCase()}`, POWERUP_META[rolled].accent, 1.6);
    });
    bindBtn("btn-roll-last", () => {
      const rolled = this.sim.rollPlayerPowerUpAsPlace(4);
      this.showBanner(`LAST-PLACE ROLL → ${getPowerUpById(rolled).name.toUpperCase()}`, POWERUP_META[rolled].accent, 1.6);
    });

    bindBtn("btn-warp-first", () => {
      this.sim.warpPlayerToPackPosition("first");
      this.showBanner("WARPED TO 1ST PLACE", "#22C55E", 1.2);
    });
    bindBtn("btn-warp-last", () => {
      this.sim.warpPlayerToPackPosition("last");
      this.showBanner("WARPED TO 4TH (LAST) — HIT AN ESKY!", "#EF4444", 1.5);
    });
    bindBtn("btn-respawn", () => this.callbacks.onRespawn());
    bindBtn("btn-reset-race", () => {
      this.callbacks.onResetRace();
      this.showBanner("GRID RESET", "#F59E0B", 1.2);
    });

    bindBtn("btn-toggle-ai", () => {
      this.sim.aiEnabled = !this.sim.aiEnabled;
      this.aiToggleBtn.textContent = this.sim.aiEnabled ? "AI Pacers: ON" : "AI Pacers: PAUSED";
    });

    bindBtn("btn-reset-physics", () => {
      this.sim.params = { ...DEFAULT_PHYSICS_PARAMS };
      for (const spec of TUNER_SLIDERS) {
        const entry = this.sliderInputs.get(spec.key);
        if (entry) {
          const v = this.sim.params[spec.key];
          entry.input.value = String(v);
          entry.valEl.textContent = this.formatSliderVal(v, spec);
        }
      }
      this.showBanner("PHYSICS RESET TO DEFAULTS", "#60A5FA", 1.3);
    });

    bindBtn("btn-copy-json", () => {
      const json = JSON.stringify(this.sim.params, null, 2);
      void navigator.clipboard?.writeText(json);
      this.showBanner("COPIED PHYSICS JSON TO CLIPBOARD", "#22D3EE", 1.6);
    });
  }

  private formatSliderVal(val: number, spec: SliderSpec): string {
    const decimals = spec.step < 0.1 ? 2 : spec.step < 1 ? 1 : 0;
    return `${val.toFixed(decimals)}${spec.unit ? " " + spec.unit : ""}`;
  }

  private bindHeaderControls(): void {
    this.tunerToggleBtn.addEventListener("click", () => {
      this.audio.unlock();
      this.audio.playUiClick();
      const open = this.tunerDrawerEl.classList.toggle("open");
      this.tunerToggleBtn.classList.toggle("active", open);
      this.tunerToggleBtn.blur();
    });

    this.audioMuteBtn.addEventListener("click", () => {
      this.audio.unlock();
      this.audio.setMuted(!this.audio.isMuted);
      this.audioMuteBtn.textContent = this.audio.isMuted ? "🔇 Muted" : "🔊 SFX";
      this.audioMuteBtn.classList.toggle("off", this.audio.isMuted);
      this.audioMuteBtn.blur();
    });

    this.musicToggleBtn.addEventListener("click", () => {
      this.audio.unlock();
      this.audio.setMusicEnabled(!this.audio.isMusicEnabled);
      this.musicToggleBtn.textContent = this.audio.isMusicEnabled ? "🎵 Music: ON" : "🎵 Music: OFF";
      this.musicToggleBtn.classList.toggle("off", !this.audio.isMusicEnabled);
      this.musicToggleBtn.blur();
    });

    const volSlider = document.getElementById("audio-vol-slider") as HTMLInputElement;
    if (volSlider) {
      volSlider.addEventListener("input", () => {
        this.audio.unlock();
        this.audio.setVolume(parseFloat(volSlider.value));
      });
      volSlider.addEventListener("change", () => volSlider.blur());
    }

    this.shadowsToggleBtn.addEventListener("click", () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.shadowsOn = !this.shadowsOn;
      this.shadowsToggleBtn.textContent = this.shadowsOn ? "☀ Shadows: ON" : "☀ Shadows: OFF";
      this.shadowsToggleBtn.classList.toggle("off", !this.shadowsOn);
      this.callbacks.onToggleShadows(this.shadowsOn);
      this.shadowsToggleBtn.blur();
    });
  }

  showBanner(text: string, accentHex = "#F59E0B", durationSec = 1.6): void {
    this.bannerEl.textContent = text;
    this.bannerEl.style.borderColor = accentHex;
    this.bannerEl.style.color = "#FFFFFF";
    this.bannerEl.classList.add("visible");
    this.bannerTimerSec = durationSec;
  }

  private formatLapTime(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec - mins * 60;
    const whole = Math.floor(rem);
    const tenths = Math.floor((rem - whole) * 10);
    return `${mins}:${String(whole).padStart(2, "0")}.${tenths}`;
  }

  handleEvents(events: SimEvent[], playerId: string): void {
    for (const ev of events) {
      if (ev.type === "countdown_tick") {
        if (this.countdownEl) {
          if (ev.value > 0) {
            this.countdownEl.textContent = String(ev.value);
            this.countdownEl.classList.remove("go");
            this.countdownEl.classList.add("show");
            this.countdownGoTimerSec = 0;
          } else {
            this.countdownEl.textContent = "GO!";
            this.countdownEl.classList.add("go", "show");
            this.countdownGoTimerSec = 0.75;
          }
        }
      } else if (ev.type === "rocket_start" && ev.carId === playerId) {
        this.showBanner("🚀 ROCKET START BOOST!!", "#4ADE80", 1.5);
      } else if (ev.type === "mini_turbo" && ev.carId === playerId) {
        this.showBanner(
          ev.tier === 2 ? "SUPER MINI-TURBO!!" : "MINI-TURBO!",
          ev.tier === 2 ? "#22D3EE" : "#F59E0B",
          1.1
        );
      } else if (ev.type === "shield_ready" && ev.carId === playerId) {
        this.showBanner("🧴 SUNBLOCK SHIELD ACTIVE!", "#7DD3FC", 1.2);
      } else if (ev.type === "fizz_boost_start" && ev.carId === playerId) {
        this.showBanner("🥫 FIZZ TURBO!!", "#FACC15", 1.1);
      } else if (ev.type === "thong_hit" && ev.attackerId === playerId) {
        this.showBanner("🩴 THWACK!! FLUNG RIVAL BEHIND YOU!", "#0EA5E9", 1.5);
      } else if (ev.type === "magpie_warning" && ev.targetId === playerId) {
        this.showBanner("⚠ SWOOPING MAGPIE INCOMING! ⚠", "#EF4444", 2.4);
      } else if (ev.type === "shield_block" && ev.carId === playerId) {
        this.showBanner("🧴 SUNBLOCK SHIELD BLOCKED HIT!", "#7DD3FC", 1.5);
      } else if (ev.type === "spinout" && ev.carId === playerId) {
        const name = getPowerUpById(ev.source).name.toUpperCase();
        const msg =
          ev.source === "safety_cone"
            ? "SLIPPED ON BUNNINGS ONIONS!"
            : ev.source === "aussie_thong"
            ? "🩴 SLAPPED BY AUSSIE THONG!"
            : `HIT BY ${name}!`;
        this.showBanner(msg, ev.source === "aussie_thong" ? "#0EA5E9" : "#EA580C", 1.5);
      } else if (ev.type === "lap_complete" && ev.carId === playerId) {
        this.showBanner(`LAP ${ev.lap}!`, "#84CC16", 1.4);
      }
    }
  }

  updatePerfStats(fps: number, p95Ms: number, maxMs: number): void {
    if (!this.perfStatsEl) return;
    this.perfStatsEl.textContent = `${Math.round(fps)} FPS • p95 ${p95Ms.toFixed(1)}ms • max ${maxMs.toFixed(1)}ms`;
  }

  update(keys: PressedKeysState, dt: number, timeSec: number): void {
    const player = this.sim.player;

    // 1. Live on-screen pressed keys display (dirty-checked!)
    (Object.keys(this.keyEls) as Array<keyof PressedKeysState>).forEach((k) => {
      if (this.lastKeys[k] !== keys[k]) {
        this.lastKeys[k] = keys[k];
        this.keyEls[k].classList.toggle("pressed", keys[k]);
      }
    });

    // 2. Speedometer (dirty-checked!)
    const kmh = Math.round(player.speed * this.sim.params.hudKmhScale);
    const isBoost = player.boostSec > 0;
    if (kmh !== this.lastSpeedKmh) {
      this.lastSpeedKmh = kmh;
      this.speedValueEl.textContent = String(kmh).padStart(3, " ");
      const maxDisplayKmh = this.sim.params.baseTopSpeed * 1.45 * this.sim.params.hudKmhScale;
      const speedPct = Math.min(100, (kmh / maxDisplayKmh) * 100);
      this.speedFillEl.style.width = `${speedPct.toFixed(1)}%`;
    }
    if (isBoost !== this.lastSpeedBoosting) {
      this.lastSpeedBoosting = isBoost;
      this.speedFillEl.style.background = isBoost
        ? "linear-gradient(90deg, #F59E0B, #22D3EE)"
        : "linear-gradient(90deg, #84CC16, #F59E0B)";
    }

    // Drift charge / Boost / Wind-up / Thong badge (dirty-checked!)
    let driftKey = "none";
    if (player.fizzTurboPending && player.sodaPourAnimSec > 0) {
      driftKey = "pour";
    } else if (player.sunblockPending && player.sunblockSprayAnimSec > 0) {
      driftKey = "spray";
    } else if (player.boostSec > 0) {
      driftKey = player.boostSource === "lipo_turbo" ? "fizz_boost" : "mini_boost";
    } else if (player.thongActiveSec > 0) {
      driftKey = player.thongScoopedVictimId
        ? "thong_caught"
        : player.thongSwingPos > 0.4
        ? "thong_down"
        : "thong_up";
    } else if (player.drifting) {
      driftKey = `drift_${player.driftTier}`;
    } else if (player.spinoutSec > 0) {
      driftKey = "spinout";
    }

    if (driftKey !== this.lastDriftBadgeKey) {
      this.lastDriftBadgeKey = driftKey;
      if (driftKey === "pour") {
        this.driftBadgeEl.innerHTML = `${YELLOW_LEMONADE_CAN_SVG} POURING FIZZ...`;
        this.driftBadgeEl.style.background = "#A16207";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "spray") {
        this.driftBadgeEl.textContent = "🧴 SPRAYING SPF...";
        this.driftBadgeEl.style.background = "#0284C7";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "fizz_boost") {
        this.driftBadgeEl.innerHTML = `${YELLOW_LEMONADE_CAN_SVG} FIZZ OVERDRIVE`;
        this.driftBadgeEl.style.background = "#CA8A04";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "mini_boost") {
        this.driftBadgeEl.textContent = "🔥 MINI-TURBO";
        this.driftBadgeEl.style.background = "#EA580C";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "thong_caught") {
        this.driftBadgeEl.textContent = "🩴 RELEASE [ENTER] TO FLING!";
        this.driftBadgeEl.style.background = "#EA580C";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "thong_down") {
        this.driftBadgeEl.textContent = "🩴 SLAMMED! RELEASE TO LIFT";
        this.driftBadgeEl.style.background = "#0369A1";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "thong_up") {
        this.driftBadgeEl.textContent = "🩴 HOLD [ENTER] TO SLAM!";
        this.driftBadgeEl.style.background = "#0284C7";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey.startsWith("drift_")) {
        const label =
          player.driftTier === 2
            ? "DRIFT TIER 2 ★ RELEASE!"
            : player.driftTier === 1
            ? "DRIFT TIER 1 • READY"
            : "DRIFTING...";
        this.driftBadgeEl.textContent = label;
        this.driftBadgeEl.style.background =
          player.driftTier === 2 ? "#06B6D4" : player.driftTier === 1 ? "#D97706" : "#475569";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "spinout") {
        this.driftBadgeEl.textContent = "💫 SPIN-OUT!";
        this.driftBadgeEl.style.background = "#DC2626";
        this.driftBadgeEl.classList.add("show");
      } else {
        this.driftBadgeEl.classList.remove("show");
      }
    }

    // 3. Road Grip Level Meter (dirty-checked!)
    const gripPct = Math.round(player.effectiveGrip * 100);
    const baseRoadPct = Math.round(player.roadGrip * 100);
    let gripColor = "#22C55E";
    let gripState = "LOCKED IN";
    if (player.spinoutSec > 0) {
      gripColor = "#EF4444";
      gripState = "NO TRACTION";
    } else if (player.drifting) {
      gripColor = "#F59E0B";
      gripState = "CONTROLLED SLIDE";
    } else if (gripPct < 55) {
      gripColor = "#EF4444";
      gripState = "LOW GRIP";
    } else if (gripPct < 82) {
      gripColor = "#F59E0B";
      gripState = "LOOSE SURFACE";
    }
    const gripKey = `${gripPct}|${player.surfaceLabel}|${baseRoadPct}|${gripState}`;
    if (gripKey !== this.lastGripKey) {
      this.lastGripKey = gripKey;
      this.gripValueEl.textContent = `${gripPct}%`;
      this.gripSurfaceEl.textContent = `${player.surfaceLabel} (${baseRoadPct}%)`;
      this.gripFillEl.style.width = `${gripPct}%`;
      this.gripFillEl.style.background = gripColor;
      this.gripStateEl.textContent = gripState;
      this.gripStateEl.style.color = gripColor;
    }

    // 4. Race Position & Lap (dirty-checked!)
    const placeKey = `${player.place}|${this.sim.cars.length}|${player.lap}`;
    if (placeKey !== this.lastPlaceKey) {
      this.lastPlaceKey = placeKey;
      const ord = ordinal(player.place);
      this.placeNumEl.textContent = ord.num;
      this.placeSuffixEl.textContent = ord.suffix;
      this.placeTotalEl.textContent = `/ ${this.sim.cars.length}`;
      this.placeNumEl.style.color =
        player.place === 1
          ? "#FACC15"
          : player.place === 2
          ? "#E2E8F0"
          : player.place === 3
          ? "#FB923C"
          : "#F87171";
      this.lapTextEl.textContent = `LAP ${player.lap}`;
    }

    // Compact live standings list under minimap (ONLY rebuild DOM when order or car color changes!)
    const sorted = [...this.sim.cars].sort((a, b) => a.place - b.place);
    const standingsKey = sorted.map((c) => `${c.place}:${c.id}:${c.bodyHex}`).join("|");
    if (standingsKey !== this.lastStandingsKey) {
      this.lastStandingsKey = standingsKey;
      this.standingsListEl.innerHTML = sorted
        .map(
          (c) =>
            `<div class="standing-row ${c.isPlayer ? "me" : ""}">
              <span class="st-pos">${c.place}.</span>
              <span class="st-dot" style="background:${c.bodyHex}"></span>
              <span class="st-name">${c.name}</span>
            </div>`
        )
        .join("");
    }

    // 5. Held Power-Up Slot & Active Buffs (dirty-checked!)
    this.updatePowerUpSlot(player);

    // 5b. Lap Timer & Best Lap (dirty-checked at 0.1s)
    const lapTimeStr = this.formatLapTime(this.sim.currentLapTimeSec);
    if (lapTimeStr !== this.lastLapTimeKey && this.lapTimeEl) {
      this.lastLapTimeKey = lapTimeStr;
      this.lapTimeEl.textContent = lapTimeStr;
    }
    const bestLapStr =
      this.sim.bestLapTimeSec !== null ? this.formatLapTime(this.sim.bestLapTimeSec) : "--:--.-";
    if (bestLapStr !== this.lastBestLapKey && this.bestLapEl) {
      this.lastBestLapKey = bestLapStr;
      this.bestLapEl.textContent = bestLapStr;
    }

    // 5c. Countdown "GO!" fade-out
    if (this.countdownEl) {
      if (this.sim.countdownSec > 0) {
        const expected = String(this.sim.countdownStage);
        if (this.countdownEl.textContent !== expected) {
          this.countdownEl.textContent = expected;
        }
        this.countdownEl.classList.remove("go");
        this.countdownEl.classList.add("show");
      } else if (this.countdownGoTimerSec > 0) {
        this.countdownGoTimerSec = Math.max(0, this.countdownGoTimerSec - dt);
        if (this.countdownGoTimerSec === 0) {
          this.countdownEl.classList.remove("show", "go");
        }
      }
    }

    // 5d. Rear Incoming Threat Warning (trailing rival / Thong / incoming Gum Stick behind!)
    this.updateRearWarning(player);

    // 6. Banner timeout
    if (this.bannerTimerSec > 0) {
      this.bannerTimerSec -= dt;
      if (this.bannerTimerSec <= 0) {
        this.bannerEl.classList.remove("visible");
      }
    }

    // 7. Circuit Minimap (pre-baked static track blit + 4 car dots)
    this.minimap.render(this.sim.cars, this.sim.hazards, timeSec);
  }

  private updateRearWarning(player: SimCarState): void {
    if (!this.rearWarningEl) return;
    if (this.sim.countdownSec > 0) {
      if (this.lastRearWarningKey !== "") {
        this.lastRearWarningKey = "";
        this.rearWarningEl.classList.remove("show");
      }
      return;
    }

    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    const rx = Math.cos(player.yaw);
    const rz = -Math.sin(player.yaw);

    let msg = "";
    let bestPriority = 0;

    // 1. Check incoming thrown Gum Sticks heading toward player from behind
    for (const h of this.sim.hazards) {
      if (h.powerUpId !== "homing_duck" || h.ownerId === player.id) continue;
      const dx = h.x - player.x;
      const dz = h.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.5 && dist < 24) {
        const backDot = -(dx * fx + dz * fz) / dist;
        if (backDot > 0.55) {
          const side = (dx * rx + dz * rz) / dist;
          const arrow = side < -0.22 ? "◀ " : side > 0.22 ? " ▶" : "";
          msg = `${arrow}⚠ GUM STICK INCOMING!${arrow ? "" : ""}`;
          if (side > 0.22) msg = "⚠ GUM STICK INCOMING! ▶";
          bestPriority = 3;
          break;
        }
      }
    }

    // 2. Check rival cars closing right behind our bumper (extra urgent if holding Aussie Thong!)
    if (bestPriority < 3) {
      for (const c of this.sim.cars) {
        if (c.id === player.id || c.spinoutSec > 0) continue;
        const dx = c.x - player.x;
        const dz = c.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.5 && dist < 14.5) {
          const backDot = -(dx * fx + dz * fz) / dist;
          if (backDot > 0.58) {
            const side = (dx * rx + dz * rz) / dist;
            const prio = c.thongActiveSec > 0 ? 2 : 1;
            if (prio > bestPriority) {
              bestPriority = prio;
              const base = c.thongActiveSec > 0 ? "⚠ 🩴 THONG RIGHT BEHIND!" : "⚠ RIVAL ON YOUR TAIL!";
              msg = side < -0.22 ? `◀ ${base}` : side > 0.22 ? `${base} ▶` : base;
            }
          }
        }
      }
    }

    if (msg !== this.lastRearWarningKey) {
      this.lastRearWarningKey = msg;
      if (msg) {
        this.rearWarningEl.textContent = msg;
        this.rearWarningEl.classList.add("show");
      } else {
        this.rearWarningEl.classList.remove("show");
      }
    }
  }

  private updatePowerUpSlot(player: SimCarState): void {
    const activeId = player.rouletteSec > 0 ? player.rouletteDisplay : player.heldPowerUp;
    const puKey =
      player.thongActiveSec > 0
        ? `thong|${player.thongActiveSec.toFixed(1)}|${player.thongScoopedVictimId ? 1 : 0}`
        : activeId
        ? `item|${activeId}|${player.rouletteSec > 0 ? 1 : 0}`
        : "empty";

    if (puKey !== this.lastPowerUpKey) {
      this.lastPowerUpKey = puKey;
      if (player.thongActiveSec > 0) {
        const meta = POWERUP_META.aussie_thong;
        this.powerupBoxEl.style.borderColor = meta.accent;
        this.powerupBoxEl.classList.remove("spinning");
        this.powerupBoxEl.classList.add("ready");
        this.powerupIconEl.innerHTML = meta.iconHtml;
        this.powerupNameEl.textContent = `Aussie Thong (${player.thongActiveSec.toFixed(1)}s)`;
        this.powerupTierEl.textContent = player.thongScoopedVictimId
          ? "CAUGHT RIVAL!"
          : "MANUAL CONTROL";
        this.powerupTierEl.style.color = player.thongScoopedVictimId ? "#FACC15" : meta.accent;
        this.powerupPromptEl.textContent = player.thongScoopedVictimId
          ? "RELEASE [ENTER] TO FLING!"
          : "HOLD [ENTER] TO SLAM";
      } else if (activeId) {
        const def = getPowerUpById(activeId);
        const meta = POWERUP_META[activeId];
        this.powerupBoxEl.style.borderColor = meta.accent;
        this.powerupBoxEl.classList.toggle("spinning", player.rouletteSec > 0);
        this.powerupBoxEl.classList.toggle("ready", player.rouletteSec <= 0);
        this.powerupIconEl.innerHTML = meta.iconHtml;
        this.powerupNameEl.textContent = def.name;
        this.powerupTierEl.textContent = player.rouletteSec > 0 ? "ROLLING..." : meta.tierLabel;
        this.powerupTierEl.style.color = meta.accent;
        this.powerupPromptEl.textContent = player.rouletteSec > 0 ? "WAIT..." : "PRESS [ENTER]";
      } else {
        this.powerupBoxEl.style.borderColor = "rgba(255,255,255,0.2)";
        this.powerupBoxEl.classList.remove("spinning", "ready");
        this.powerupIconEl.textContent = "?";
        this.powerupNameEl.textContent = "No Power-Up";
        this.powerupTierEl.textContent = "HIT ESKY ON TRACK";
        this.powerupTierEl.style.color = "#94A3B8";
        this.powerupPromptEl.textContent = "EMPTY";
      }
    }

    // Active buffs + delayed wind-up indicators (dirty-checked at 0.1s resolution!)
    const buffKeyParts: string[] = [];
    if (player.sunblockPending && player.sunblockSprayAnimSec > 0) {
      buffKeyParts.push(`spf:${player.sunblockSprayAnimSec.toFixed(1)}`);
    }
    if (player.fizzTurboPending && player.sodaPourAnimSec > 0) {
      buffKeyParts.push(`fizz:${player.sodaPourAnimSec.toFixed(1)}`);
    }
    for (const b of player.activeBuffs) {
      buffKeyParts.push(`${b.id}:${b.remainingSec.toFixed(1)}`);
    }
    const buffKey = buffKeyParts.join("|");
    if (buffKey !== this.lastBuffKey) {
      this.lastBuffKey = buffKey;
      const pills: string[] = [];
      if (player.sunblockPending && player.sunblockSprayAnimSec > 0) {
        const pct = Math.max(0, Math.min(100, ((0.85 - player.sunblockSprayAnimSec) / 0.85) * 100));
        pills.push(`
          <div class="buff-pill" style="border-color:#7DD3FC">
            <div class="buff-head">
              <span>🧴 Spraying SPF...</span>
              <span>${player.sunblockSprayAnimSec.toFixed(1)}s</span>
            </div>
            <div class="buff-track"><div class="buff-fill" style="width:${pct}%; background:#7DD3FC"></div></div>
          </div>
        `);
      }
      if (player.fizzTurboPending && player.sodaPourAnimSec > 0) {
        const pct = Math.max(0, Math.min(100, ((0.55 - player.sodaPourAnimSec) / 0.55) * 100));
        pills.push(`
          <div class="buff-pill" style="border-color:#FACC15">
            <div class="buff-head">
              <span>${YELLOW_LEMONADE_CAN_SVG} Pouring Fizz...</span>
              <span>${player.sodaPourAnimSec.toFixed(1)}s</span>
            </div>
            <div class="buff-track"><div class="buff-fill" style="width:${pct}%; background:#FACC15"></div></div>
          </div>
        `);
      }
      for (const b of player.activeBuffs) {
        const def = getPowerUpById(b.id);
        const maxDur = def.durationSec || 5;
        const pct = Math.max(0, Math.min(100, (b.remainingSec / maxDur) * 100));
        pills.push(`
          <div class="buff-pill" style="border-color:${def.accentHex}">
            <div class="buff-head">
              <span>${def.name}</span>
              <span>${b.remainingSec.toFixed(1)}s</span>
            </div>
            <div class="buff-track"><div class="buff-fill" style="width:${pct}%; background:${def.accentHex}"></div></div>
          </div>
        `);
      }
      this.buffBarContainerEl.innerHTML = pills.join("");
    }
  }
}
