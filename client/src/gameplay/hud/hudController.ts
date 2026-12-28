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
}

const POWERUP_META: Record<
  DemoPowerUpId,
  { icon: string; tierLabel: string; accent: string }
> = {
  safety_cone: { icon: "🚧", tierLabel: "1ST • TRAP", accent: "#FF5A26" },
  poly_shield: { icon: "🛡️", tierLabel: "FRONT • DEF", accent: "#22D3EE" },
  lipo_turbo: { icon: "⚡", tierLabel: "MID • BOOST", accent: "#F59E0B" },
  homing_duck: { icon: "🦆", tierLabel: "BACK • HOMING", accent: "#FACC15" },
  swooping_magpie: { icon: "🦅", tierLabel: "LAST • LEADER HUNT", accent: "#EF4444" },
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
  { key: "lipoBoostMult", label: "LiPo Boost Power", min: 1.15, max: 1.8, step: 0.02, unit: "×" },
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
  private standingsListEl: HTMLElement;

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

  private shadowsOn = true;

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
    this.standingsListEl = document.getElementById("hud-standings-list")!;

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
      btn.innerHTML = `
        <div class="car-pill-head">
          <span class="car-swatch" style="background:${spec.bodyHex}; border-color:${spec.stripeHex}"></span>
          <span class="car-name">[${idx + 1}] ${spec.codeName}</span>
          <span class="car-role">${preset.label}</span>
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
        this.showBanner(`${spec.codeName.toUpperCase()} — ${preset.label.toUpperCase()}`, spec.bodyHex, 1.5);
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
      btn.innerHTML = `<span>${meta.icon} ${def.name}</span><small>${meta.tierLabel}</small>`;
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
      this.showBanner("WARPED TO 4TH (LAST) — HIT ? CRATE!", "#EF4444", 1.5);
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

  handleEvents(events: SimEvent[], playerId: string): void {
    for (const ev of events) {
      if (ev.type === "mini_turbo" && ev.carId === playerId) {
        this.showBanner(
          ev.tier === 2 ? "SUPER MINI-TURBO!!" : "MINI-TURBO!",
          ev.tier === 2 ? "#22D3EE" : "#F59E0B",
          1.1
        );
      } else if (ev.type === "magpie_warning" && ev.targetId === playerId) {
        this.showBanner("⚠ SWOOPING MAGPIE INCOMING! ⚠", "#EF4444", 2.2);
      } else if (ev.type === "shield_block" && ev.carId === playerId) {
        this.showBanner("🛡️ POLY SHIELD BLOCKED HIT!", "#22D3EE", 1.5);
      } else if (ev.type === "spinout" && ev.carId === playerId) {
        const name = getPowerUpById(ev.source).name.toUpperCase();
        this.showBanner(`HIT BY ${name}!`, "#FF5A26", 1.5);
      } else if (ev.type === "lap_complete" && ev.carId === playerId) {
        this.showBanner(`LAP ${ev.lap}!`, "#84CC16", 1.4);
      }
    }
  }

  update(keys: PressedKeysState, dt: number, timeSec: number): void {
    const player = this.sim.player;

    // 1. Live on-screen pressed keys display
    (Object.keys(this.keyEls) as Array<keyof PressedKeysState>).forEach((k) => {
      this.keyEls[k].classList.toggle("pressed", keys[k]);
    });

    // 2. Speedometer
    const kmh = Math.round(player.speed * this.sim.params.hudKmhScale);
    this.speedValueEl.textContent = String(kmh).padStart(3, " ");
    const maxDisplayKmh = this.sim.params.baseTopSpeed * 1.45 * this.sim.params.hudKmhScale;
    const speedPct = Math.min(100, (kmh / maxDisplayKmh) * 100);
    this.speedFillEl.style.width = `${speedPct.toFixed(1)}%`;
    this.speedFillEl.style.background =
      player.boostSec > 0
        ? "linear-gradient(90deg, #F59E0B, #22D3EE)"
        : "linear-gradient(90deg, #84CC16, #F59E0B)";

    // Drift charge / Boost badge
    if (player.boostSec > 0) {
      this.driftBadgeEl.textContent =
        player.boostSource === "lipo_turbo" ? "⚡ LIPO OVERDRIVE" : "🔥 MINI-TURBO";
      this.driftBadgeEl.style.background =
        player.boostSource === "lipo_turbo" ? "#0891B2" : "#EA580C";
      this.driftBadgeEl.classList.add("show");
    } else if (player.drifting) {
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
    } else if (player.spinoutSec > 0) {
      this.driftBadgeEl.textContent = "💫 SPIN-OUT!";
      this.driftBadgeEl.style.background = "#DC2626";
      this.driftBadgeEl.classList.add("show");
    } else {
      this.driftBadgeEl.classList.remove("show");
    }

    // 3. Road Grip Level Meter
    const gripPct = Math.round(player.effectiveGrip * 100);
    const baseRoadPct = Math.round(player.roadGrip * 100);
    this.gripValueEl.textContent = `${gripPct}%`;
    this.gripSurfaceEl.textContent = `${player.surfaceLabel} (${baseRoadPct}%)`;
    this.gripFillEl.style.width = `${gripPct}%`;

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
    this.gripFillEl.style.background = gripColor;
    this.gripStateEl.textContent = gripState;
    this.gripStateEl.style.color = gripColor;

    // 4. Race Position & Lap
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

    // Compact live standings list under minimap
    const sorted = [...this.sim.cars].sort((a, b) => a.place - b.place);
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

    // 5. Held Power-Up Slot & Active Buffs
    this.updatePowerUpSlot(player);

    // 6. Banner timeout
    if (this.bannerTimerSec > 0) {
      this.bannerTimerSec -= dt;
      if (this.bannerTimerSec <= 0) {
        this.bannerEl.classList.remove("visible");
      }
    }

    // 7. Circuit Minimap
    this.minimap.render(this.sim.cars, this.sim.hazards, timeSec);
  }

  private updatePowerUpSlot(player: SimCarState): void {
    const activeId = player.rouletteSec > 0 ? player.rouletteDisplay : player.heldPowerUp;
    if (activeId) {
      const def = getPowerUpById(activeId);
      const meta = POWERUP_META[activeId];
      this.powerupBoxEl.style.borderColor = meta.accent;
      this.powerupBoxEl.classList.toggle("spinning", player.rouletteSec > 0);
      this.powerupBoxEl.classList.toggle("ready", player.rouletteSec <= 0);
      this.powerupIconEl.textContent = meta.icon;
      this.powerupNameEl.textContent = def.name;
      this.powerupTierEl.textContent = player.rouletteSec > 0 ? "ROLLING..." : meta.tierLabel;
      this.powerupTierEl.style.color = meta.accent;
      this.powerupPromptEl.textContent = player.rouletteSec > 0 ? "WAIT..." : "PRESS [ENTER]";
    } else {
      this.powerupBoxEl.style.borderColor = "rgba(255,255,255,0.2)";
      this.powerupBoxEl.classList.remove("spinning", "ready");
      this.powerupIconEl.textContent = "?";
      this.powerupNameEl.textContent = "No Power-Up";
      this.powerupTierEl.textContent = "HIT ? CRATE ON TRACK";
      this.powerupTierEl.style.color = "#94A3B8";
      this.powerupPromptEl.textContent = "EMPTY";
    }

    // Active buffs (Poly Shield, LiPo Turbo)
    if (player.activeBuffs.length === 0) {
      this.buffBarContainerEl.innerHTML = "";
    } else {
      this.buffBarContainerEl.innerHTML = player.activeBuffs
        .map((b) => {
          const def = getPowerUpById(b.id);
          const maxDur = def.durationSec || 5;
          const pct = Math.max(0, Math.min(100, (b.remainingSec / maxDur) * 100));
          return `
            <div class="buff-pill" style="border-color:${def.accentHex}">
              <div class="buff-head">
                <span>${def.name}</span>
                <span>${b.remainingSec.toFixed(1)}s</span>
              </div>
              <div class="buff-track"><div class="buff-fill" style="width:${pct}%; background:${def.accentHex}"></div></div>
            </div>
          `;
        })
        .join("");
    }
  }
}
