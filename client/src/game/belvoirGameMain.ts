import * as THREE from "three";
import { CAR_CATALOG, GAME_CONFIG, getCarById, type BuiltInCarId, type CarColorId } from "@dbr/shared";
import {
  createCommodore2006,
  createFalconUte,
  createFestiva,
  createHilux,
  createI30,
  createMx5,
  createSubaruXv,
  type CarRig,
} from "../models";
import { RetroAudioManager } from "../gameplay/audio";
import { HudController, type PressedKeysState } from "../gameplay/hud";
import { RaceSimulation, type DemoTuningId, type DriverInput, type PhysicsParams } from "../gameplay/sim";
import {
  ChaseCameraController,
  HazardVisualManager,
  ParticlePool,
  SkidmarkPool,
  updateCarRigVisuals,
  wrapModelAsGameplayCarRig,
  type GameplayCarRig,
} from "../gameplay/view";
import { createBelvoirPlayableWorld } from "./belvoirWorld";

const RC_CAR_SCALE = 0.25;

/** Fast brushless RC physics for 0.25x cars on 1:1 Belvoir Park (~50 km/h real RC, ~30-35s laps). */
const RC_PHYSICS_PARAMS: Partial<PhysicsParams> = {
  entityScale: RC_CAR_SCALE,
  carRadius: 0.38,
  baseTopSpeed: 14.0,
  baseAcceleration: 11.8,
  brakeDeceleration: 21.0,
  maxReverseSpeed: 5.8,
  coastDeceleration: 4.8,
  baseSteerRate: 2.55,
  lateralGrip: 10.5,
  hopImpulse: 1.85,
  gravity: 16.5,
  hudKmhScale: 3.6,
};

function buildModelById(carId: BuiltInCarId, colorId?: CarColorId): CarRig {
  switch (carId) {
    case "mx5_nd":
      return createMx5(colorId);
    case "subaru_xv":
      return createSubaruXv(colorId);
    case "commodore_2006":
      return createCommodore2006(colorId);
    case "hilux_2020":
      return createHilux(colorId);
    case "falcon_2012":
      return createFalconUte(colorId);
    case "festiva_1999":
      return createFestiva(colorId);
    case "i30_2015":
      return createI30(colorId);
  }
}

const AI_CAR_MODELS: readonly BuiltInCarId[] = ["subaru_xv", "commodore_2006", "hilux_2020"];

/**
 * Integrated Playable Example Run (`client/index.html`):
 * 0.25x RC-scaled real low-poly cars racing on 1:1 Belvoir Park Playground
 * with packed paved track strip, red-and-white kerbs, witch's hats, mild
 * delayed thick-grass slowdown, Aussie power-ups, HUD & retro audio!
 */
function bootBelvoirGame(): void {
  const mountEl = document.getElementById("viewport")!;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, GAME_CONFIG.PERF_BUDGET.MAX_PIXEL_RATIO)
  );
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#CBE4F6");
  scene.fog = new THREE.Fog("#D8E7C8", 120, 320);

  // Tight near plane (0.05m) so low RC chase camera never clips kerbs or road surface
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 450);

  const hemiLight = new THREE.HemisphereLight("#EBF5FF", "#8FA85A", 0.95);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight("#FFF7E0", 1.35);
  keyLight.position.set(22, 36, 18);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = GAME_CONFIG.PERF_BUDGET.SHADOW_MAP_SIZE;
  keyLight.shadow.mapSize.height = GAME_CONFIG.PERF_BUDGET.SHADOW_MAP_SIZE;
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 115;
  const shadowHalf = 20;
  keyLight.shadow.camera.left = -shadowHalf;
  keyLight.shadow.camera.right = shadowHalf;
  keyLight.shadow.camera.top = shadowHalf;
  keyLight.shadow.camera.bottom = -shadowHalf;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);
  scene.add(keyLight.target);

  // 1. Real Belvoir Park World + Packed RC Track Strip, Kerbs & Witch's Hats
  const belvoir = createBelvoirPlayableWorld();
  scene.add(belvoir.builtMap.root);
  scene.add(belvoir.overlayGroup);

  // 2. Gameplay Simulation wired directly to Belvoir Park at 0.25x RC scale
  const sim = new RaceSimulation("speed", belvoir.worldData, RC_PHYSICS_PARAMS);
  const audio = new RetroAudioManager();
  const chaseCam = new ChaseCameraController(0.30);

  const hazardVisuals = new HazardVisualManager(0.34);
  scene.add(hazardVisuals.group);

  const particles = new ParticlePool(0.28);
  scene.add(particles.mesh);

  const skidmarks = new SkidmarkPool(0.28);
  scene.add(skidmarks.mesh);

  // 3. Real Low-Poly Car Models scaled to 0.25x RC size
  let playerCarId: BuiltInCarId = "mx5_nd";
  const carRigs = new Map<string, { rig: GameplayCarRig; modelId: BuiltInCarId }>();

  function syncCarRigs(): void {
    sim.cars.forEach((car, idx) => {
      const targetModelId: BuiltInCarId = car.isPlayer
        ? playerCarId
        : AI_CAR_MODELS[(idx - 1) % AI_CAR_MODELS.length];
      const existing = carRigs.get(car.id);
      if (existing && existing.modelId === targetModelId) return;
      if (existing) {
        scene.remove(existing.rig.root);
      }
      const def = getCarById(targetModelId);
      const realModel = buildModelById(targetModelId, def.defaultColorId);
      const rig = wrapModelAsGameplayCarRig(car.archetype, realModel, def.canonicalLength);
      rig.root.scale.setScalar(RC_CAR_SCALE);
      scene.add(rig.root);
      carRigs.set(car.id, { rig, modelId: targetModelId });
    });
  }
  syncCarRigs();
  chaseCam.reset(sim.player);

  // Expose lightweight track inspection helper & optional ?wp=<idx> URL parameter for visual lap QA
  const jumpToWaypoint = (wpIdx: number) => {
    const wps = sim.world.track.waypoints;
    const n = wps.length;
    const i = ((wpIdx % n) + n) % n;
    const curr = wps[i];
    const next = wps[(i + 1) % n];
    const yaw = Math.atan2(-(next.x - curr.x), -(next.z - curr.z));
    const p = sim.player;
    p.x = curr.x;
    p.y = sim.world.getHeightAt(curr.x, curr.z);
    p.z = curr.z;
    p.yaw = yaw;
    p.prevX = p.x;
    p.prevY = p.y;
    p.prevZ = p.z;
    p.prevYaw = yaw;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    sim.countdownSec = 0;
    sim.countdownStage = 0;
    sim.aiEnabled = false;
    chaseCam.reset(p);
  };
  (window as unknown as Record<string, unknown>).__dbrInspect = { sim, jumpToWaypoint };

  const wpParam = new URLSearchParams(window.location.search).get("wp");
  if (wpParam !== null && Number.isFinite(Number(wpParam))) {
    jumpToWaypoint(Math.floor(Number(wpParam)));
  }

  // 4. 7-Car Model Selector dropdown
  const modelSelect = document.getElementById("belvoir-car-model") as HTMLSelectElement | null;
  if (modelSelect) {
    modelSelect.innerHTML = "";
    for (const carDef of CAR_CATALOG) {
      const opt = document.createElement("option");
      opt.value = carDef.id;
      opt.textContent = carDef.displayName;
      if (carDef.id === playerCarId) opt.selected = true;
      modelSelect.appendChild(opt);
    }
    modelSelect.addEventListener("change", () => {
      playerCarId = modelSelect.value as BuiltInCarId;
      syncCarRigs();
      modelSelect.blur();
      hud.showBanner(`CAR: ${getCarById(playerCarId).displayName.toUpperCase()}`, "#38BDF8", 1.4);
    });
  }

  // 5. Full Gameplay HUD & Live Tuner (with clean Top Speed / Acceleration / Handling labels)
  const hud = new HudController(sim, audio, {
    usePresetLabels: true,
    onSelectCar: (tuningId: DemoTuningId) => {
      sim.setPlayerTuning(tuningId);
      syncCarRigs();
    },
    onToggleShadows: (enabled: boolean) => {
      renderer.shadowMap.enabled = enabled;
      keyLight.castShadow = enabled;
    },
    onRespawn: () => {
      sim.respawnPlayer();
      chaseCam.reset(sim.player);
    },
    onResetRace: () => {
      sim.reset(sim.player.tuningId);
      skidmarks.clear();
      syncCarRigs();
      chaseCam.reset(sim.player);
    },
  });

  // 6. Keyboard Controls
  const keysDown = new Set<string>();
  let lookBackHeld = false;

  const isDriveKey = (code: string) =>
    code === "KeyW" ||
    code === "KeyA" ||
    code === "KeyS" ||
    code === "KeyD" ||
    code === "Space" ||
    code === "Enter" ||
    code === "ArrowUp" ||
    code === "ArrowDown" ||
    code === "ArrowLeft" ||
    code === "ArrowRight";

  window.addEventListener("keydown", (e) => {
    audio.unlock();
    if (isDriveKey(e.code)) {
      if (
        document.activeElement &&
        (document.activeElement.tagName === "BUTTON" || document.activeElement.tagName === "SELECT")
      ) {
        (document.activeElement as HTMLElement).blur();
      }
      e.preventDefault();
    }
    keysDown.add(e.code);
    if (e.code === "KeyC") lookBackHeld = true;

    if (!e.repeat) {
      if (e.code === "Digit1") {
        audio.playUiClick();
        sim.setPlayerTuning("speed");
        hud.syncCarButtons("speed");
        hud.showBanner("TUNING: TOP SPEED", "#C92A2A", 1.2);
      } else if (e.code === "Digit2") {
        audio.playUiClick();
        sim.setPlayerTuning("acceleration");
        hud.syncCarButtons("acceleration");
        hud.showBanner("TUNING: ACCELERATION", "#EA580C", 1.2);
      } else if (e.code === "Digit3") {
        audio.playUiClick();
        sim.setPlayerTuning("handling");
        hud.syncCarButtons("handling");
        hud.showBanner("TUNING: HANDLING", "#2563EB", 1.2);
      } else if (e.code === "KeyR") {
        audio.playUiClick();
        sim.respawnPlayer();
        chaseCam.reset(sim.player);
        hud.showBanner("RESPAWNED ON TRACK", "#60A5FA", 1.0);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    keysDown.delete(e.code);
    if (e.code === "KeyC") lookBackHeld = false;
  });

  window.addEventListener("blur", () => {
    keysDown.clear();
    lookBackHeld = false;
  });

  window.addEventListener("pointerdown", () => {
    audio.unlock();
  });

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function readPressedKeys(): PressedKeysState {
    return {
      w: keysDown.has("KeyW") || keysDown.has("ArrowUp"),
      a: keysDown.has("KeyA") || keysDown.has("ArrowLeft"),
      s: keysDown.has("KeyS") || keysDown.has("ArrowDown"),
      d: keysDown.has("KeyD") || keysDown.has("ArrowRight"),
      space: keysDown.has("Space"),
      enter: keysDown.has("Enter"),
    };
  }

  function buildPlayerInput(pressed: PressedKeysState): DriverInput {
    return {
      steer: (pressed.d ? 1 : 0) - (pressed.a ? 1 : 0),
      throttle: pressed.w ? 1 : 0,
      reverse: pressed.s ? 1 : 0,
      brakeDrift: pressed.space,
      usePowerUp: pressed.enter,
    };
  }

  // 7. Fixed 60 Hz Simulation + Sub-Step Interpolated Render Loop
  const FIXED_DT = 1 / GAME_CONFIG.PHYSICS_HZ;
  const SHADOW_TEXEL_SIZE = (shadowHalf * 2) / GAME_CONFIG.PERF_BUDGET.SHADOW_MAP_SIZE;
  let accumulator = 0;
  let lastTimeMs = performance.now();
  let totalTimeSec = 0;

  const frameDeltasMs = new Float32Array(60);
  let frameDeltaCursor = 0;
  let frameDeltaCount = 0;
  let perfPublishAccum = 0;

  function frame(nowMs: number): void {
    requestAnimationFrame(frame);

    const rawDtMs = Math.max(1, nowMs - lastTimeMs);
    const frameDt = Math.min(0.05, rawDtMs / 1000);
    lastTimeMs = nowMs;
    totalTimeSec += frameDt;

    frameDeltasMs[frameDeltaCursor] = rawDtMs;
    frameDeltaCursor = (frameDeltaCursor + 1) % frameDeltasMs.length;
    if (frameDeltaCount < frameDeltasMs.length) frameDeltaCount++;
    perfPublishAccum += frameDt;
    if (perfPublishAccum >= 0.25 && frameDeltaCount > 4) {
      perfPublishAccum = 0;
      const sample = Array.from(frameDeltasMs.subarray(0, frameDeltaCount)).sort((a, b) => a - b);
      const sum = sample.reduce((acc, v) => acc + v, 0);
      const avgMs = sum / sample.length;
      const p95Ms = sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.95))];
      const maxMs = sample[sample.length - 1];
      hud.updatePerfStats(1000 / Math.max(1, avgMs), p95Ms, maxMs);
    }

    const pressed = readPressedKeys();
    const playerInput = buildPlayerInput(pressed);

    accumulator += frameDt;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < 4) {
      sim.step(FIXED_DT, playerInput);
      for (const car of sim.cars) {
        particles.emitForCar(car);
        skidmarks.emitForCar(car);
      }
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === 4 && accumulator > FIXED_DT) {
      accumulator = 0;
    }

    const alpha = Math.max(0, Math.min(1, accumulator / FIXED_DT));

    const events = sim.drainEvents();
    if (events.length > 0) {
      audio.handleEvents(events, sim.player.id);
      hud.handleEvents(events, sim.player.id);
      for (const ev of events) {
        if (ev.type === "item_pickup") {
          particles.emitEskySmashBurst(ev.x, ev.z);
        } else if (ev.type === "thong_slap") {
          const car = sim.cars.find((c) => c.id === ev.carId);
          if (car) particles.emitThongSlapBurst(car, false);
        } else if (ev.type === "thong_hit") {
          const car = sim.cars.find((c) => c.id === ev.attackerId);
          if (car) particles.emitThongSlapBurst(car, true);
        }
      }
    }

    audio.updateTelemetry(sim.player, pressed.w, frameDt);

    for (const car of sim.cars) {
      const entry = carRigs.get(car.id);
      if (entry) {
        updateCarRigVisuals(entry.rig, car, frameDt, totalTimeSec, alpha);
      }
    }
    particles.update(frameDt);
    belvoir.builtMap.update(totalTimeSec);

    for (const pad of sim.itemPads) {
      const crate = belvoir.itemCrateMeshes.get(pad.id);
      if (!crate) continue;
      crate.visible = pad.available;
      if (pad.available) {
        crate.rotation.y = totalTimeSec * 2.0 + pad.x * 0.1;
        crate.rotation.x = Math.sin(totalTimeSec * 2.6 + pad.z) * 0.18;
        crate.position.y = pad.y + 0.42 + Math.sin(totalTimeSec * 3.4 + pad.x) * 0.08;
      }
    }

    hazardVisuals.sync(sim.hazards, totalTimeSec, alpha);

    const interpPlayerX = sim.player.prevX + (sim.player.x - sim.player.prevX) * alpha;
    const interpPlayerZ = sim.player.prevZ + (sim.player.z - sim.player.prevZ) * alpha;
    const snapX = Math.round(interpPlayerX / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
    const snapZ = Math.round(interpPlayerZ / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
    keyLight.position.set(snapX + 20, 34, snapZ + 18);
    keyLight.target.position.set(snapX, 0, snapZ);
    keyLight.target.updateMatrixWorld();

    chaseCam.update(camera, sim.player, lookBackHeld, frameDt, alpha);
    hud.update(pressed, frameDt, totalTimeSec);

    renderer.render(scene, camera);
  }

  hud.showBanner("BELVOIR PARK RC • STAY INSIDE THE WITCH'S HATS!", "#F59E0B", 2.8);
  requestAnimationFrame(frame);
}

bootBelvoirGame();
