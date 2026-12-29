import { getPowerUpById, getTuningPreset } from "@dbr/shared";
import type { ProvingGroundData } from "../sim/provingGround";
import {
  DEFAULT_PHYSICS_PARAMS,
  DEMO_CAR_SPECS,
  DEMO_POWERUP_IDS,
  type DemoPowerUpId,
  type DemoTuningId,
  type PhysicsParams,
  type SimCarState,
  type SimEvent,
  type SimHazard,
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
  { key: "baseTopSpeed", label: "Top Speed", min: 10, max: 48, step: 0.5, unit: "m/s" },
  { key: "baseAcceleration", label: "Acceleration", min: 10, max: 44, step: 0.2, unit: "m/s²" },
  { key: "baseSteerRate", label: "Steering Rate", min: 1.4, max: 3.6, step: 0.05, unit: "rad/s" },
  { key: "lateralGrip", label: "Road Grip Stiffness", min: 4.0, max: 16.0, step: 0.2, unit: "" },
  { key: "driftGripFactor", label: "Drift Slide Grip", min: 0.15, max: 0.75, step: 0.02, unit: "×" },
  { key: "hopImpulse", label: "Drift Hop Height", min: 1.0, max: 11.0, step: 0.1, unit: "m/s" },
  { key: "driftTier1Sec", label: "Drift T1 Charge", min: 0.3, max: 1.5, step: 0.05, unit: "s" },
  { key: "driftTier2Sec", label: "Drift T2 Charge", min: 0.8, max: 2.6, step: 0.05, unit: "s" },
  { key: "lipoBoostMult", label: "Fizz Turbo Power", min: 1.15, max: 1.8, step: 0.02, unit: "×" },
];

interface BuffPillNodes {
  root: HTMLDivElement;
  labelEl: HTMLSpanElement;
  timeEl: HTMLSpanElement;
  fillEl: HTMLDivElement;
}

interface StandingRowNodes {
  row: HTMLDivElement;
  posEl: HTMLSpanElement;
  dotEl: HTMLSpanElement;
  nameEl: HTMLSpanElement;
}

export class HudController {
  private sim: RaceSimulation;
  private audio: RetroAudioManager;
  private callbacks: HudCallbacks;
  private minimapCanvas: HTMLCanvasElement;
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
  private prevCountdownStage: 3 | 2 | 1 | 0 = 0;
  private lastCountdownText = "";
  private rearWarningEl: HTMLElement | null;

  private powerupBoxEl: HTMLElement;
  private powerupIconEl: HTMLElement;
  private powerupNameEl: HTMLElement;
  private powerupTierEl: HTMLElement;
  private powerupPromptEl: HTMLElement;
  private buffBarContainerEl: HTMLElement;

  private bannerEl: HTMLElement;
  private bannerTimerSec = 0;
  private lastFinishGraceDisplayedSec = -1;

  private keyEls: Record<keyof PressedKeysState, HTMLElement>;
  private keyEntries: Array<[keyof PressedKeysState, HTMLElement]>;
  private carButtons = new Map<DemoTuningId, HTMLButtonElement>();
  private sliderInputs = new Map<keyof PhysicsParams, { input: HTMLInputElement; valEl: HTMLElement }>();

  // Reusable scratch collections & cached DOM node pools (zero per-frame allocations / innerHTML churn)
  private sortedCarsScratch: SimCarState[] = [];
  private standingRows: StandingRowNodes[] = [];
  private buffPills = new Map<string, BuffPillNodes>();
  private activeBuffIds = new Set<string>();

  private tunerDrawerEl: HTMLElement;
  private tunerToggleBtn: HTMLButtonElement;
  private audioMuteBtn: HTMLButtonElement;
  private musicToggleBtn: HTMLButtonElement;
  private shadowsToggleBtn: HTMLButtonElement;
  private aiToggleBtn: HTMLButtonElement;
  private perfStatsEl: HTMLElement | null;

  private shadowsOn = true;
  private hudClockSec = 0;
  private lastTargetLaps = 3;
  private lastLocalCar: SimCarState | null = null;
  private trackedLap = 1;
  private trackedLapTimeSec = 0;
  private trackedBestLapSec: number | null = null;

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
  private lastPowerUpIconKey = "";
  private lastBuffKey = "";

  constructor(sim: RaceSimulation, audio: RetroAudioManager, callbacks: HudCallbacks) {
    this.sim = sim;
    this.audio = audio;
    this.callbacks = callbacks;
    this.lastTargetLaps = sim.targetLaps;
    this.prevCountdownStage = sim.countdownStage;

    this.minimapCanvas = document.getElementById("minimap-canvas") as HTMLCanvasElement;
    this.minimap = new MinimapRenderer(this.minimapCanvas, sim.world);

    this.speedValueEl = document.getElementById("hud-speed-val")!;
    this.speedFillEl = document.getElementById("hud-speed-fill")!;
    this.driftBadgeEl = document.getElementById("hud-drift-badge")!;

    this.gripValueEl = document.getElementById("hud-grip-val")!;
    this.gripSurfaceEl = document.getElementById("hud-grip-surface")!;
    this.gripFillEl = document.getElementById("hud-grip-fill")!;
    this.gripStateEl = document.getElementById("hud-grip-state")!;

    this.initMeterBar(this.speedFillEl, 0);
    this.initMeterBar(this.gripFillEl, 1);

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
    this.keyEntries = [
      ["w", this.keyEls.w],
      ["a", this.keyEls.a],
      ["s", this.keyEls.s],
      ["d", this.keyEls.d],
      ["space", this.keyEls.space],
      ["enter", this.keyEls.enter],
    ];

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

  private initMeterBar(el: HTMLElement, initialScale: number): void {
    el.style.width = "100%";
    el.style.transformOrigin = "left center";
    el.style.willChange = "transform";
    el.style.transition = "transform 0.06s linear, background 0.12s ease";
    el.style.transform = `scaleX(${initialScale})`;
  }

  /** Re-bake the circuit minimap for a new track/world without rebuilding HudController. */
  setWorld(world: ProvingGroundData): void {
    this.minimap = new MinimapRenderer(this.minimapCanvas, world);
  }

  /** Swap the active RaceSimulation (e.g. when switching maps between races) without rebuilding DOM/listeners. */
  setSim(sim: RaceSimulation): void {
    const worldChanged = sim.world !== this.sim.world;
    this.sim = sim;
    if (worldChanged) {
      this.setWorld(sim.world);
    }
    this.syncSlidersFromSim();
    this.syncCarButtons(sim.player.tuningId);
    this.aiToggleBtn.textContent = this.sim.aiEnabled ? "AI Pacers: ON" : "AI Pacers: PAUSED";
    this.resetHudState();
  }

  private syncSlidersFromSim(): void {
    for (const spec of TUNER_SLIDERS) {
      const entry = this.sliderInputs.get(spec.key);
      if (entry) {
        const v = this.sim.params[spec.key];
        entry.input.value = String(v);
        entry.valEl.textContent = this.formatSliderVal(v, spec);
      }
    }
  }

  private resetHudState(): void {
    this.lastSpeedKmh = -1;
    this.lastSpeedBoosting = null;
    this.lastDriftBadgeKey = "";
    this.lastGripKey = "";
    this.lastPlaceKey = "";
    this.lastLapTimeKey = "";
    this.lastBestLapKey = "";
    this.lastRearWarningKey = "";
    this.lastStandingsKey = "";
    this.lastPowerUpKey = "";
    this.lastPowerUpIconKey = "";
    this.lastBuffKey = "";
    this.lastCountdownText = "";
    this.prevCountdownStage = this.sim.countdownStage;
    this.countdownGoTimerSec = 0;
    this.lastFinishGraceDisplayedSec = -1;
    this.lastTargetLaps = this.sim.targetLaps;
    this.lastLocalCar = this.sim.player ?? null;
    this.trackedLap = 1;
    this.trackedLapTimeSec = 0;
    this.trackedBestLapSec = null;

    for (const pill of this.buffPills.values()) {
      pill.root.remove();
    }
    this.buffPills.clear();
    if (this.rearWarningEl) {
      this.rearWarningEl.classList.remove("show");
    }
    if (this.countdownEl && this.sim.countdownStage === 0) {
      this.countdownEl.classList.remove("show", "go");
    }
    this.bannerTimerSec = 0;
    this.bannerEl.classList.remove("visible");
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
      const defaults = this.sim.initialParams ?? DEFAULT_PHYSICS_PARAMS;
      this.sim.params = { ...defaults };
      this.syncSlidersFromSim();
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
    this.lastFinishGraceDisplayedSec = -1;
  }

  private formatLapTime(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec - mins * 60;
    const whole = Math.floor(rem);
    const tenths = Math.floor((rem - whole) * 10);
    return `${mins}:${String(whole).padStart(2, "0")}.${tenths}`;
  }

  handleEvents(events: SimEvent[], playerId: string, targetLaps?: number): void {
    const totalLaps = targetLaps ?? this.lastTargetLaps ?? this.sim.targetLaps;
    for (const ev of events) {
      if (ev.type === "countdown_tick") {
        if (this.countdownEl) {
          if (ev.value > 0) {
            const text = String(ev.value);
            if (this.lastCountdownText !== text) {
              this.lastCountdownText = text;
              this.countdownEl.textContent = text;
            }
            this.countdownEl.classList.remove("go");
            this.countdownEl.classList.add("show");
            this.countdownGoTimerSec = 0;
          } else {
            this.lastCountdownText = "GO!";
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
      } else if (ev.type === "powerup_use" && ev.carId === playerId) {
        if (ev.powerUpId === "safety_cone") {
          this.showBanner("🌭 SNAG ON THE TRACK!", "#EA580C", 1.2);
        } else if (ev.powerUpId === "swooping_magpie") {
          this.showBanner("🦅 SPRING HAS SPRUNG!", "#EF4444", 1.5);
        }
      } else if (ev.type === "shield_ready" && ev.carId === playerId) {
        this.showBanner("🧴 SUNBLOCK SHIELD ACTIVE!", "#7DD3FC", 1.2);
      } else if (ev.type === "fizz_boost_start" && ev.carId === playerId) {
        this.showBanner("🥫 CRACKED A COLD ONE!", "#FACC15", 1.2);
      } else if (ev.type === "thong_hit" && ev.attackerId === playerId) {
        this.showBanner("🩴 THWACK!! FLUNG RIVAL BEHIND YOU!", "#0EA5E9", 1.5);
      } else if (ev.type === "magpie_warning" && ev.targetId === playerId) {
        this.showBanner("⚠ SPRING HAS SPRUNG! MAGPIE INCOMING! ⚠", "#EF4444", 2.4);
      } else if (ev.type === "shield_block" && ev.carId === playerId) {
        this.showBanner("🧴 SLIP, SLOP, BLOCKED!", "#7DD3FC", 1.5);
      } else if (ev.type === "spinout" && ev.carId === playerId) {
        const name = getPowerUpById(ev.source).name.toUpperCase();
        const msg =
          ev.source === "safety_cone"
            ? "🌭 SNAG ON THE TRACK! SLIPPED ON ONIONS!"
            : ev.source === "aussie_thong"
            ? "🩴 COPPED THE DOUBLE-PLUGGER!"
            : ev.source === "swooping_magpie"
            ? "🦅 SPRING HAS SPRUNG! SWOOPED!"
            : ev.source === "homing_duck"
            ? "🪵 CLIPPED BY A GUM STICK!"
            : `HIT BY ${name}!`;
        this.showBanner(msg, ev.source === "aussie_thong" ? "#0EA5E9" : "#EA580C", 1.5);
      } else if (ev.type === "ramp_launch" && ev.carId === playerId) {
        this.showBanner("AIRBORNE! PRESS SPACE FOR TRICK!", "#38BDF8", 1.2);
      } else if (ev.type === "air_trick" && ev.carId === playerId) {
        this.showBanner("SICK TRICK! LANDING BOOST ARMED!", "#FACC15", 1.2);
      } else if (ev.type === "ramp_land_boost" && ev.carId === playerId) {
        this.showBanner("CLEAN LANDING BOOST!", "#22D3EE", 1.3);
      } else if (ev.type === "boost_pad" && ev.carId === playerId) {
        this.showBanner("ZIP PAD BOOST!", "#22D3EE", 1.1);
      } else if (ev.type === "env_hazard_hit" && ev.carId === playerId) {
        const localCar =
          this.lastLocalCar?.id === playerId
            ? this.lastLocalCar
            : this.sim.cars.find((c) => c.id === playerId);
        const shielded = localCar?.activeBuffs.some((b) => b.id === "poly_shield") ?? false;
        if (shielded) {
          this.showBanner("🧴 SLIP, SLOP, BLOCKED!", "#7DD3FC", 1.4);
        } else {
          const hazardMsg =
            ev.kind === "duck_crossing"
              ? "🦆 DUCKS / HAZARD HIT!"
              : ev.kind === "sprinkler_sweep"
              ? "💦 SPRINKLER SOAKING! HYDROPLANE!"
              : ev.kind === "park_magpie"
              ? "🦅 SPRING HAS SPRUNG! MAGPIE SWOOP!"
              : ev.kind === "bouncing_ball"
              ? "⚽ ROGUE FOOTY! HAZARD HIT!"
              : ev.kind === "espresso_cart"
              ? "☕ CLIPPED THE ESPRESSO CART!"
              : ev.kind === "street_sweeper"
              ? "🧹 STREET SWEEPER! HAZARD HIT!"
              : "DUCKS / HAZARD HIT!";
          this.showBanner(
            hazardMsg,
            ev.kind === "park_magpie" ? "#EF4444" : ev.kind === "sprinkler_sweep" ? "#38BDF8" : "#F59E0B",
            1.35
          );
        }
      } else if (ev.type === "lap_complete" && ev.carId === playerId) {
        if (totalLaps > 0 && ev.lap === totalLaps) {
          this.showBanner("FINAL LAP · BRING IT HOME!", "#FACC15", 2.2);
        } else if (totalLaps > 0 && ev.lap < totalLaps) {
          this.showBanner(`LAP ${ev.lap} / ${totalLaps}!`, "#84CC16", 1.4);
        } else if (totalLaps <= 0) {
          this.showBanner(`LAP ${ev.lap}!`, "#84CC16", 1.4);
        }
      } else if (ev.type === "car_finished" && ev.carId === playerId) {
        const ord = ordinal(ev.place);
        this.showBanner(
          `🏁 FINISHED ${ord.num}${ord.suffix}!`,
          ev.place === 1 ? "#4ADE80" : ev.place <= 3 ? "#FACC15" : "#60A5FA",
          2.5
        );
      }
    }
  }

  updatePerfStats(fps: number, p95Ms: number, maxMs: number): void {
    if (!this.perfStatsEl) return;
    this.perfStatsEl.textContent = `${Math.round(fps)} FPS • p95 ${p95Ms.toFixed(1)}ms • max ${maxMs.toFixed(1)}ms`;
  }

  /** Legacy sandbox / solo entry point (reads directly from `this.sim`). */
  update(keys: PressedKeysState, dt: number, timeSec: number): void {
    this.renderFrame(
      this.sim.cars,
      this.sim.player,
      this.sim.countdownStage,
      this.sim.targetLaps,
      keys,
      dt,
      null,
      this.sim.hazards,
      timeSec,
      this.sim.currentLapTimeSec,
      this.sim.bestLapTimeSec
    );
  }

  /** Unified Solo + Multiplayer frame updater (compatible with `SessionFrameState`). */
  updateFromFrame(
    cars: readonly SimCarState[],
    localCar: SimCarState,
    countdownStage: 3 | 2 | 1 | 0,
    targetLaps: number,
    pressed: PressedKeysState,
    dt: number,
    finishGraceSec?: number | null,
    hazards?: readonly SimHazard[],
    timeSec?: number
  ): void {
    this.hudClockSec += dt;
    const effectiveTimeSec = timeSec ?? this.hudClockSec;

    // Maintain local lap / best-lap timers when driven from SessionFrameState
    if (countdownStage > 0) {
      this.trackedLap = localCar.lap;
      this.trackedLapTimeSec = 0;
    } else if (localCar.finishedAtMs === null) {
      if (localCar.lap !== this.trackedLap) {
        if (localCar.lap > this.trackedLap && this.trackedLapTimeSec > 1) {
          if (this.trackedBestLapSec === null || this.trackedLapTimeSec < this.trackedBestLapSec) {
            this.trackedBestLapSec = this.trackedLapTimeSec;
          }
        }
        this.trackedLap = localCar.lap;
        this.trackedLapTimeSec = 0;
      } else {
        this.trackedLapTimeSec += dt;
      }
    }

    this.renderFrame(
      cars,
      localCar,
      countdownStage,
      targetLaps,
      pressed,
      dt,
      finishGraceSec ?? null,
      hazards ?? this.sim.hazards,
      effectiveTimeSec,
      this.trackedLapTimeSec,
      this.trackedBestLapSec
    );
  }

  private renderFrame(
    cars: readonly SimCarState[],
    player: SimCarState,
    countdownStage: 3 | 2 | 1 | 0,
    targetLaps: number,
    keys: PressedKeysState,
    dt: number,
    finishGraceSec: number | null,
    hazards: readonly SimHazard[],
    timeSec: number,
    currentLapTimeSec: number,
    bestLapTimeSec: number | null
  ): void {
    this.lastTargetLaps = targetLaps;
    this.lastLocalCar = player;

    // 1. Live on-screen pressed keys display (dirty-checked, zero Object.keys allocation!)
    for (let i = 0; i < this.keyEntries.length; i++) {
      const [k, el] = this.keyEntries[i];
      const pressed = keys[k];
      if (this.lastKeys[k] !== pressed) {
        this.lastKeys[k] = pressed;
        el.classList.toggle("pressed", pressed);
      }
    }

    // 2. Speedometer (dirty-checked + GPU-composited scaleX transform!)
    const kmh = Math.round(player.speed * this.sim.params.hudKmhScale);
    const isBoost = player.boostSec > 0;
    if (kmh !== this.lastSpeedKmh) {
      this.lastSpeedKmh = kmh;
      this.speedValueEl.textContent = String(kmh).padStart(3, " ");
      const maxDisplayKmh = Math.max(
        1,
        this.sim.params.baseTopSpeed * 1.45 * this.sim.params.hudKmhScale
      );
      const speedFrac = Math.max(0, Math.min(1, kmh / maxDisplayKmh));
      this.speedFillEl.style.transform = `scaleX(${speedFrac.toFixed(3)})`;
    }
    if (isBoost !== this.lastSpeedBoosting) {
      this.lastSpeedBoosting = isBoost;
      this.speedFillEl.style.background = isBoost
        ? "linear-gradient(90deg, #F59E0B, #22D3EE)"
        : "linear-gradient(90deg, #84CC16, #F59E0B)";
    }

    // Drift charge / Boost / Airborne / Wind-up / Thong badge (dirty-checked!)
    let driftKey = "none";
    if (player.fizzTurboPending && player.sodaPourAnimSec > 0) {
      driftKey = "pour";
    } else if (player.sunblockPending && player.sunblockSprayAnimSec > 0) {
      driftKey = "spray";
    } else if (player.boostSec > 0) {
      driftKey =
        player.boostSource === "lipo_turbo"
          ? "fizz_boost"
          : player.boostSource === "boost_pad"
          ? "pad_boost"
          : player.boostSource === "ramp_trick"
          ? "ramp_boost"
          : "mini_boost";
    } else if (player.thongActiveSec > 0) {
      driftKey = player.thongScoopedVictimId
        ? "thong_caught"
        : player.thongSwingPos > 0.4
        ? "thong_down"
        : "thong_up";
    } else if (player.airtimeSec > 0.12) {
      driftKey = player.airTrickDone ? "air_tricked" : "airborne";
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
      } else if (driftKey === "pad_boost") {
        this.driftBadgeEl.textContent = "⚡ ZIP PAD BOOST";
        this.driftBadgeEl.style.background = "#0891B2";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "ramp_boost") {
        this.driftBadgeEl.textContent = "★ LANDING BOOST";
        this.driftBadgeEl.style.background = "#D97706";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "mini_boost") {
        this.driftBadgeEl.textContent = "🔥 MINI-TURBO";
        this.driftBadgeEl.style.background = "#EA580C";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "air_tricked") {
        this.driftBadgeEl.textContent = "★ TRICK ARMED!";
        this.driftBadgeEl.style.background = "#CA8A04";
        this.driftBadgeEl.classList.add("show");
      } else if (driftKey === "airborne") {
        this.driftBadgeEl.textContent = "✈ AIRBORNE · [SPACE] TRICK";
        this.driftBadgeEl.style.background = "#0284C7";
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

    // 3. Road Grip Level Meter (dirty-checked + GPU-composited scaleX transform!)
    const gripPct = Math.round(player.effectiveGrip * 100);
    const baseRoadPct = Math.round(player.roadGrip * 100);
    let gripColor = "#22C55E";
    let gripState = "LOCKED IN";
    if (player.spinoutSec > 0) {
      gripColor = "#EF4444";
      gripState = "NO TRACTION";
    } else if (player.hydroplaneSec > 0) {
      gripColor = "#38BDF8";
      gripState = "HYDROPLANING";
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
      const gripFrac = Math.max(0, Math.min(1, gripPct / 100));
      this.gripValueEl.textContent = `${gripPct}%`;
      this.gripSurfaceEl.textContent = `${player.surfaceLabel} (${baseRoadPct}%)`;
      this.gripFillEl.style.transform = `scaleX(${gripFrac.toFixed(3)})`;
      this.gripFillEl.style.background = gripColor;
      this.gripStateEl.textContent = gripState;
      this.gripStateEl.style.color = gripColor;
    }

    // 4. Race Position & Lap (dirty-checked!)
    const displayLap =
      targetLaps > 0 && player.finishedAtMs !== null
        ? Math.min(player.lap, targetLaps)
        : player.lap;
    const placeKey = `${player.place}|${cars.length}|${displayLap}|${targetLaps}`;
    if (placeKey !== this.lastPlaceKey) {
      this.lastPlaceKey = placeKey;
      const ord = ordinal(player.place);
      this.placeNumEl.textContent = ord.num;
      this.placeSuffixEl.textContent = ord.suffix;
      this.placeTotalEl.textContent = `/ ${cars.length}`;
      this.placeNumEl.style.color =
        player.place === 1
          ? "#FACC15"
          : player.place === 2
          ? "#E2E8F0"
          : player.place === 3
          ? "#FB923C"
          : "#F87171";
      this.lapTextEl.textContent =
        targetLaps > 0 && displayLap <= targetLaps
          ? `LAP ${displayLap} / ${targetLaps}`
          : `LAP ${displayLap}`;
    }

    // Compact live standings list under minimap (pre-allocated scratch sort + pooled DOM nodes!)
    this.sortedCarsScratch.length = cars.length;
    for (let i = 0; i < cars.length; i++) {
      this.sortedCarsScratch[i] = cars[i];
    }
    this.sortedCarsScratch.sort((a, b) => a.place - b.place);

    let standingsKey = "";
    for (let i = 0; i < this.sortedCarsScratch.length; i++) {
      const c = this.sortedCarsScratch[i];
      if (i > 0) standingsKey += "|";
      standingsKey += `${c.place}:${c.id}:${c.name}:${c.bodyHex}:${c.id === player.id ? 1 : 0}`;
    }
    if (standingsKey !== this.lastStandingsKey) {
      this.lastStandingsKey = standingsKey;
      this.syncStandingRows(this.sortedCarsScratch, player.id);
    }

    // 5. Held Power-Up Slot & Active Buffs (dirty-checked!)
    this.updatePowerUpSlot(player);
    this.updateBuffBars(player);

    // 5b. Lap Timer & Best Lap (dirty-checked at 0.1s)
    const lapTimeStr = this.formatLapTime(currentLapTimeSec);
    if (lapTimeStr !== this.lastLapTimeKey && this.lapTimeEl) {
      this.lastLapTimeKey = lapTimeStr;
      this.lapTimeEl.textContent = lapTimeStr;
    }
    const bestLapStr = bestLapTimeSec !== null ? this.formatLapTime(bestLapTimeSec) : "--:--.-";
    if (bestLapStr !== this.lastBestLapKey && this.bestLapEl) {
      this.lastBestLapKey = bestLapStr;
      this.bestLapEl.textContent = bestLapStr;
    }

    // 5c. Countdown "3-2-1-GO!" display & fade-out
    if (this.countdownEl) {
      if (countdownStage > 0) {
        const expected = String(countdownStage);
        if (this.lastCountdownText !== expected) {
          this.lastCountdownText = expected;
          this.countdownEl.textContent = expected;
        }
        this.countdownEl.classList.remove("go");
        this.countdownEl.classList.add("show");
      } else {
        if (this.prevCountdownStage > 0 && this.countdownGoTimerSec <= 0) {
          this.lastCountdownText = "GO!";
          this.countdownEl.textContent = "GO!";
          this.countdownEl.classList.add("go", "show");
          this.countdownGoTimerSec = 0.75;
        }
        if (this.countdownGoTimerSec > 0) {
          this.countdownGoTimerSec = Math.max(0, this.countdownGoTimerSec - dt);
          if (this.countdownGoTimerSec === 0) {
            this.lastCountdownText = "";
            this.countdownEl.classList.remove("show", "go");
          }
        }
      }
    }
    this.prevCountdownStage = countdownStage;

    // 5d. Rear Incoming Threat Warning (trailing rival / Thong / incoming Gum Stick behind!)
    this.updateRearWarning(player, cars, hazards, countdownStage > 0);

    // 6. Banner timeout & multiplayer finish-grace countdown banner
    if (this.bannerTimerSec > 0) {
      this.bannerTimerSec -= dt;
      if (this.bannerTimerSec <= 0) {
        this.bannerTimerSec = 0;
        if (finishGraceSec === null || finishGraceSec <= 0) {
          this.bannerEl.classList.remove("visible");
        }
      }
    }
    if (this.bannerTimerSec <= 0) {
      if (finishGraceSec !== null && finishGraceSec > 0) {
        const secs = Math.max(1, Math.ceil(finishGraceSec));
        if (secs !== this.lastFinishGraceDisplayedSec) {
          this.lastFinishGraceDisplayedSec = secs;
          this.bannerEl.textContent = `FINISH COUNTDOWN: ${secs}s`;
          this.bannerEl.style.borderColor = "#F59E0B";
          this.bannerEl.style.color = "#FEF08A";
          this.bannerEl.classList.add("visible");
        }
      } else if (this.lastFinishGraceDisplayedSec !== -1) {
        this.lastFinishGraceDisplayedSec = -1;
        this.bannerEl.classList.remove("visible");
      }
    }

    // 7. Circuit Minimap (pre-baked static track blit + car dots)
    this.minimap.render(this.sortedCarsScratch, hazards as SimHazard[], timeSec);
  }

  private syncStandingRows(sorted: readonly SimCarState[], localCarId: string): void {
    while (this.standingRows.length < sorted.length) {
      const row = document.createElement("div");
      row.className = "standing-row";
      const posEl = document.createElement("span");
      posEl.className = "st-pos";
      const dotEl = document.createElement("span");
      dotEl.className = "st-dot";
      const nameEl = document.createElement("span");
      nameEl.className = "st-name";
      row.append(posEl, dotEl, nameEl);
      this.standingsListEl.appendChild(row);
      this.standingRows.push({ row, posEl, dotEl, nameEl });
    }
    while (this.standingRows.length > sorted.length) {
      const removed = this.standingRows.pop()!;
      removed.row.remove();
    }
    for (let i = 0; i < sorted.length; i++) {
      const c = sorted[i];
      const nodes = this.standingRows[i];
      nodes.row.className = c.id === localCarId ? "standing-row me" : "standing-row";
      nodes.posEl.textContent = `${c.place}.`;
      nodes.dotEl.style.background = c.bodyHex;
      nodes.nameEl.textContent = c.name;
    }
  }

  private updateRearWarning(
    player: SimCarState,
    cars: readonly SimCarState[],
    hazards: readonly SimHazard[],
    countdownActive: boolean
  ): void {
    if (!this.rearWarningEl) return;
    if (countdownActive) {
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
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      if (h.powerUpId !== "homing_duck" || h.ownerId === player.id) continue;
      const dx = h.x - player.x;
      const dz = h.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.5 && dist < 24) {
        const backDot = -(dx * fx + dz * fz) / dist;
        if (backDot > 0.55) {
          const side = (dx * rx + dz * rz) / dist;
          const base = "⚠ GUM STICK INCOMING!";
          msg = side < -0.22 ? `◀ ${base}` : side > 0.22 ? `${base} ▶` : base;
          bestPriority = 3;
          break;
        }
      }
    }

    // 2. Check rival cars closing right behind our bumper (extra urgent if holding Aussie Thong!)
    if (bestPriority < 3) {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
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
        if (this.lastPowerUpIconKey !== "aussie_thong") {
          this.lastPowerUpIconKey = "aussie_thong";
          this.powerupIconEl.innerHTML = meta.iconHtml;
        }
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
        if (this.lastPowerUpIconKey !== activeId) {
          this.lastPowerUpIconKey = activeId;
          this.powerupIconEl.innerHTML = meta.iconHtml;
        }
        this.powerupNameEl.textContent = def.name;
        this.powerupTierEl.textContent = player.rouletteSec > 0 ? "ROLLING..." : meta.tierLabel;
        this.powerupTierEl.style.color = meta.accent;
        this.powerupPromptEl.textContent = player.rouletteSec > 0 ? "WAIT..." : "PRESS [ENTER]";
      } else {
        this.powerupBoxEl.style.borderColor = "rgba(255,255,255,0.2)";
        this.powerupBoxEl.classList.remove("spinning", "ready");
        if (this.lastPowerUpIconKey !== "empty") {
          this.lastPowerUpIconKey = "empty";
          this.powerupIconEl.textContent = "?";
        }
        this.powerupNameEl.textContent = "No Power-Up";
        this.powerupTierEl.textContent = "HIT ESKY ON TRACK";
        this.powerupTierEl.style.color = "#94A3B8";
        this.powerupPromptEl.textContent = "EMPTY";
      }
    }
  }

  private upsertBuffPill(
    id: string,
    labelHtml: string,
    isHtmlLabel: boolean,
    accentHex: string,
    timeText: string,
    fillFrac: number
  ): void {
    this.activeBuffIds.add(id);
    let nodes = this.buffPills.get(id);
    if (!nodes) {
      const root = document.createElement("div");
      root.className = "buff-pill";
      root.style.borderColor = accentHex;

      const head = document.createElement("div");
      head.className = "buff-head";

      const labelEl = document.createElement("span");
      if (isHtmlLabel) {
        labelEl.innerHTML = labelHtml;
      } else {
        labelEl.textContent = labelHtml;
      }

      const timeEl = document.createElement("span");
      head.append(labelEl, timeEl);

      const track = document.createElement("div");
      track.className = "buff-track";

      const fillEl = document.createElement("div");
      fillEl.className = "buff-fill";
      fillEl.style.width = "100%";
      fillEl.style.transformOrigin = "left center";
      fillEl.style.willChange = "transform";
      fillEl.style.background = accentHex;
      track.appendChild(fillEl);

      root.append(head, track);
      this.buffBarContainerEl.appendChild(root);

      nodes = { root, labelEl, timeEl, fillEl };
      this.buffPills.set(id, nodes);
    }

    nodes.timeEl.textContent = timeText;
    const clamped = Math.max(0, Math.min(1, fillFrac));
    nodes.fillEl.style.transform = `scaleX(${clamped.toFixed(3)})`;
  }

  private updateBuffBars(player: SimCarState): void {
    // Active buffs + delayed wind-up indicators (dirty-checked at 0.1s resolution + cached DOM pills!)
    let buffKey = "";
    const hasSpfWindup = player.sunblockPending && player.sunblockSprayAnimSec > 0;
    const hasFizzWindup = player.fizzTurboPending && player.sodaPourAnimSec > 0;

    if (hasSpfWindup) {
      buffKey += `spf:${player.sunblockSprayAnimSec.toFixed(1)}|`;
    }
    if (hasFizzWindup) {
      buffKey += `fizz:${player.sodaPourAnimSec.toFixed(1)}|`;
    }
    for (let i = 0; i < player.activeBuffs.length; i++) {
      const b = player.activeBuffs[i];
      buffKey += `${b.id}:${b.remainingSec.toFixed(1)}|`;
    }

    if (buffKey === this.lastBuffKey) return;
    this.lastBuffKey = buffKey;

    this.activeBuffIds.clear();

    if (hasSpfWindup) {
      const frac = (0.85 - player.sunblockSprayAnimSec) / 0.85;
      this.upsertBuffPill(
        "__windup_spf",
        "🧴 Spraying SPF...",
        false,
        "#7DD3FC",
        `${player.sunblockSprayAnimSec.toFixed(1)}s`,
        frac
      );
    }
    if (hasFizzWindup) {
      const frac = (0.55 - player.sodaPourAnimSec) / 0.55;
      this.upsertBuffPill(
        "__windup_fizz",
        `${YELLOW_LEMONADE_CAN_SVG} Pouring Fizz...`,
        true,
        "#FACC15",
        `${player.sodaPourAnimSec.toFixed(1)}s`,
        frac
      );
    }
    for (let i = 0; i < player.activeBuffs.length; i++) {
      const b = player.activeBuffs[i];
      const def = getPowerUpById(b.id);
      const maxDur = def.durationSec || 5;
      const frac = b.remainingSec / maxDur;
      this.upsertBuffPill(
        b.id,
        def.name,
        false,
        def.accentHex,
        `${b.remainingSec.toFixed(1)}s`,
        frac
      );
    }

    // Remove expired buff pills
    for (const [id, nodes] of this.buffPills.entries()) {
      if (!this.activeBuffIds.has(id)) {
        nodes.root.remove();
        this.buffPills.delete(id);
      }
    }
  }
}
