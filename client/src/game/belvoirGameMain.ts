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
import { EskyPickup, resetEsky } from "../models/esky";
import { createSunscreen } from "../models/sunscreen";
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
import { createWodongaCbdPlayableWorld } from "./wodongaCbdWorld";

type PlayableMapId = "belvoir" | "wodonga-cbd";

const RC_CAR_SCALE = 0.25;

/** High-energy brushless RC physics (+25% speed: 17.5 m/s ≈ 63 km/h real RC, ~24-28s laps). */
const RC_PHYSICS_PARAMS: Partial<PhysicsParams> = {
  entityScale: RC_CAR_SCALE,
  carRadius: 0.38,
  baseTopSpeed: 17.5,
  baseAcceleration: 14.8,
  brakeDeceleration: 26.0,
  maxReverseSpeed: 7.2,
  coastDeceleration: 6.0,
  baseSteerRate: 2.65,
  lateralGrip: 10.8,
  hopImpulse: 1.9,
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

  const searchParams = new URLSearchParams(window.location.search);
  const rawMapParam = (searchParams.get("map") ?? "belvoir").toLowerCase();
  const activeMapId: PlayableMapId =
    rawMapParam === "wodonga-cbd" || rawMapParam === "cbd" ? "wodonga-cbd" : "belvoir";
  const isWodongaCbd = activeMapId === "wodonga-cbd";

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#CBE4F6");
  scene.fog = isWodongaCbd
    ? new THREE.Fog("#D8E7F2", 180, 520)
    : new THREE.Fog("#D8E7C8", 120, 320);

  // Tight near plane (0.05m) so low RC chase camera never clips kerbs or road surface
  const camera = new THREE.PerspectiveCamera(
    62,
    window.innerWidth / window.innerHeight,
    0.05,
    isWodongaCbd ? 650 : 450
  );

  const hemiLight = new THREE.HemisphereLight("#EBF5FF", isWodongaCbd ? "#8895A3" : "#8FA85A", 0.95);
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

  // 1. Active Playable Circuit World (Belvoir Park Playground or Wodonga CBD Street Circuit)
  const belvoir = isWodongaCbd ? createWodongaCbdPlayableWorld() : createBelvoirPlayableWorld();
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

  const sunscreenGlow = createSunscreen(renderer);
  const SUNSCREEN_LAYER = 29;

  interface ActiveEskyAnim {
    pickup: EskyPickup;
    carId: string;
    padId: string;
    ageSec: number;
    durationSec: number;
  }
  const activeEskyAnims: ActiveEskyAnim[] = [];
  const eskyAnimPadIds = new Set<string>();
  const targetVec = new THREE.Vector3();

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
      const color = def.colors.find((c) => c.id === def.defaultColorId) ?? def.colors[0];
      const realModel = buildModelById(targetModelId, def.defaultColorId);
      const baseModelScale = realModel.root.scale.x || 1;
      const rig = wrapModelAsGameplayCarRig(car.archetype, realModel, def.canonicalLength, color.bodyHex);
      rig.root.scale.setScalar(RC_CAR_SCALE * baseModelScale);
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

  const carParam = searchParams.get("car");
  if (carParam && CAR_CATALOG.some((c) => c.id === carParam)) {
    playerCarId = carParam as BuiltInCarId;
    syncCarRigs();
  }
  const wpParam = searchParams.get("wp");
  if (wpParam !== null && Number.isFinite(Number(wpParam))) {
    jumpToWaypoint(Math.floor(Number(wpParam)));
  }

  // Explorer quick-jump spots (Belvoir Park Playground ramps/slides OR Wodonga CBD landmarks)
  const PLAYGROUND_SPOTS: ReadonlyArray<{ label: string; x: number; z: number; aimX: number; aimZ: number }> = isWodongaCbd
    ? [
        { label: "HIGH ST START & WATER TOWER", x: -83.2, z: 162.0, aimX: -83.8, aimZ: 70.0 },
        { label: "ELGIN BLVD & MANN CENTRAL", x: -58.0, z: -206.0, aimX: 42.0, aimZ: -151.0 },
        { label: "ELGIN / HOVELL PALM ROUNDABOUT", x: 97.0, z: -121.0, aimX: 127.0, aimZ: -109.0 },
        { label: "HOVELL ST • THE CUBE & HYPHEN", x: 31.8, z: 43.2, aimX: 8.5, aimZ: 84.0 },
        { label: "LAWRENCE STREET ROUNDABOUT", x: -42.0, z: 214.0, aimX: -42.0, aimZ: 260.0 },
      ]
    : [
        { label: "STAGE 1 MAIN BOARDWALK & SLIDES", x: -11.9, z: -15.7, aimX: -19.74, aimZ: -12.21 },
        { label: "STAGE 1 LOG TOWER STAIRS & SLIDE", x: -10.5, z: -3.7, aimX: -15.2, aimZ: -5.6 },
        { label: "STAGE 1 TODDLER RAMP & YELLOW SLIDE", x: -6.1, z: 6.2, aimX: -6.1, aimZ: 10.0 },
        { label: "WOODEN CREEK BRIDGE → STAGE 2", x: -33.2, z: 14.2, aimX: -43.0, aimZ: 11.8 },
        { label: "SOUTH CLIMBER RAMP & LIBERTY SWING", x: -29.0, z: 39.2, aimX: -29.0, aimZ: 35.3 },
      ];
  const explorerIdleLabel = isWodongaCbd ? "🏛️ CBD Spots" : "🛝 Playground";
  const explorerSpotPrefix = isWodongaCbd ? "🏛️ CBD" : "🛝 Spot";
  let playgroundSpotIdx = -1;

  function jumpToPlaygroundSpot(idx: number): void {
    const spot = PLAYGROUND_SPOTS[idx];
    const yaw = Math.atan2(-(spot.aimX - spot.x), -(spot.aimZ - spot.z));
    const p = sim.player;
    p.x = spot.x;
    p.z = spot.z;
    p.y = sim.world.getHeightAt(spot.x, spot.z, 0);
    p.yaw = yaw;
    p.prevX = p.x;
    p.prevY = p.y;
    p.prevZ = p.z;
    p.prevYaw = yaw;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.drifting = false;
    p.driftTier = 0;
    p.offTrackSec = 0;
    sim.countdownSec = 0;
    sim.countdownStage = 0;
    sim.events.length = 0;
    const cdEl = document.getElementById("hud-countdown");
    if (cdEl) cdEl.classList.remove("show");
    sim.aiEnabled = false;
    chaseCam.reset(p);
    hud.showBanner(
      `${isWodongaCbd ? "CBD FREE-ROAM" : "PLAYGROUND FREE-ROAM"}: ${spot.label}`,
      "#34D399",
      2.4
    );
  }

  const pgBtn = document.getElementById("btn-playground-mode") as HTMLButtonElement | null;
  if (pgBtn) pgBtn.textContent = explorerIdleLabel;
  function cyclePlaygroundExplorer(): void {
    audio.unlock();
    audio.playUiClick();
    playgroundSpotIdx++;
    if (playgroundSpotIdx >= PLAYGROUND_SPOTS.length) {
      playgroundSpotIdx = -1;
      sim.aiEnabled = true;
      sim.reset(sim.player.tuningId);
      skidmarks.clear();
      syncCarRigs();
      chaseCam.reset(sim.player);
      if (pgBtn) pgBtn.textContent = explorerIdleLabel;
      hud.showBanner(
        isWodongaCbd ? "BACK TO WODONGA CBD RACE GRID" : "BACK TO BELVOIR PARK RACE GRID",
        "#F59E0B",
        1.8
      );
    } else {
      jumpToPlaygroundSpot(playgroundSpotIdx);
      if (pgBtn) pgBtn.textContent = `${explorerSpotPrefix} ${playgroundSpotIdx + 1}/${PLAYGROUND_SPOTS.length}`;
    }
    pgBtn?.blur();
  }
  pgBtn?.addEventListener("click", cyclePlaygroundExplorer);

  const demoMode = searchParams.get("demo"); // optional QA preview: "brake" | "reverse" | "thong_slam" | "shield" | "snag"
  for (const { rig } of carRigs.values()) {
    rig.shieldStyle = "startrek";
  }
  if (demoMode) {
    sim.countdownSec = 0;
    sim.countdownStage = 0;
    sim.aiEnabled = false;
    if (demoMode === "snag") {
      // Spawn a Bunnings Snag cleanly on open asphalt to the front-left of the player car
      const p = sim.player;
      const fx = -Math.sin(p.yaw);
      const fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw);
      const rz = -Math.sin(p.yaw);
      const sx = p.x + fx * 1.15 - rx * 0.95;
      const sz = p.z + fz * 1.15 - rz * 0.95;
      sim.hazards.push({
        id: "demo_snag_bread",
        powerUpId: "safety_cone",
        variant: "snag_bread",
        ownerId: "demo",
        targetId: null,
        x: sx,
        y: sim.world.getHeightAt(sx, sz),
        z: sz,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: p.yaw + 0.4,
        ageSec: 0.5,
        radius: 0.95 * RC_CAR_SCALE,
        ttlSec: 99,
        armDelaySec: 0,
        phase: "travel",
        lockTimerSec: 0,
        warnedTarget: false,
        waypointIndex: p.waypointIndex,
      });
    }
  }

  // 4. Circuit Map & 7-Car Model Selector dropdowns
  const trackSelect = document.getElementById("belvoir-track-select") as HTMLSelectElement | null;
  if (trackSelect) {
    trackSelect.value = activeMapId;
    trackSelect.addEventListener("change", () => {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("map", trackSelect.value);
      nextUrl.searchParams.set("car", playerCarId);
      nextUrl.searchParams.delete("mode");
      nextUrl.searchParams.delete("spot");
      nextUrl.searchParams.delete("wp");
      window.location.href = nextUrl.toString();
    });
  }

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
      for (const anim of activeEskyAnims) anim.pickup.dispose();
      activeEskyAnims.length = 0;
      eskyAnimPadIds.clear();
      for (const crate of belvoir.itemCrateMeshes.values()) resetEsky(crate);
      sim.reset(sim.player.tuningId);
      skidmarks.clear();
      syncCarRigs();
      chaseCam.reset(sim.player);
    },
  });

  if (searchParams.get("mode") === "playground") {
    const spotArg = Number(searchParams.get("spot") ?? "0");
    playgroundSpotIdx = Number.isFinite(spotArg) ? Math.max(0, Math.min(PLAYGROUND_SPOTS.length - 1, Math.floor(spotArg))) : 0;
    jumpToPlaygroundSpot(playgroundSpotIdx);
    if (pgBtn) pgBtn.textContent = `${explorerSpotPrefix} ${playgroundSpotIdx + 1}/${PLAYGROUND_SPOTS.length}`;
  }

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
      } else if (e.code === "KeyP") {
        cyclePlaygroundExplorer();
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
          const crate = belvoir.itemCrateMeshes.get(ev.padId);
          const picker = sim.cars.find((c) => c.id === ev.carId);
          if (crate && picker) {
            const def = getCarById(
              picker.isPlayer
                ? playerCarId
                : AI_CAR_MODELS[(sim.cars.indexOf(picker) - 1) % AI_CAR_MODELS.length]
            );
            const paintHex = (def.colors.find((c) => c.id === def.defaultColorId) ?? def.colors[0]).bodyHex;
            const pickup = new EskyPickup(scene, crate, ev.powerUpId, paintHex);
            activeEskyAnims.push({
              pickup,
              carId: ev.carId,
              padId: ev.padId,
              ageSec: 0,
              durationSec: 0.9,
            });
            eskyAnimPadIds.add(ev.padId);
          }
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

    // Optional QA visual preview mode (?demo=brake | reverse | thong | shield)
    if (demoMode === "brake") {
      for (const car of sim.cars) {
        car.braking = true;
        car.reversing = false;
      }
    } else if (demoMode === "reverse") {
      for (const car of sim.cars) {
        car.braking = false;
        car.reversing = true;
      }
    } else if (demoMode === "thong" || demoMode === "thong_slam") {
      sim.player.thongActiveSec = 3.5;
      sim.player.thongSwingPos = demoMode === "thong_slam" ? 1.0 : 0.25;
    } else if (demoMode === "shield") {
      if (!sim.player.activeBuffs.some((b) => b.id === "poly_shield")) {
        sim.player.activeBuffs.push({ id: "poly_shield", remainingSec: 4 });
      }
    } else if (demoMode === "fizz") {
      sim.player.sodaPourAnimSec = 0.22;
    }

    let anyShieldActive = false;
    for (const car of sim.cars) {
      const entry = carRigs.get(car.id);
      if (entry) {
        entry.rig.shieldStyle = "startrek";
        updateCarRigVisuals(entry.rig, car, frameDt, totalTimeSec, alpha);
        const hasShield = car.activeBuffs.some((b) => b.id === "poly_shield");
        if (hasShield) anyShieldActive = true;
        entry.rig.root.traverse((o) => {
          if (o instanceof THREE.Mesh && o !== entry.rig.blobShadow && o.parent !== entry.rig.starTrekShieldGroup) {
            if (hasShield) o.layers.enable(SUNSCREEN_LAYER);
            else o.layers.disable(SUNSCREEN_LAYER);
          }
        });
      }
    }
    particles.update(frameDt);
    belvoir.builtMap.update(totalTimeSec);

    // Step hinged Esky lid-flip & flying reward animations
    for (let i = activeEskyAnims.length - 1; i >= 0; i--) {
      const anim = activeEskyAnims[i];
      anim.ageSec += frameDt;
      const car = sim.cars.find((c) => c.id === anim.carId);
      if (car) {
        const cx = car.prevX + (car.x - car.prevX) * alpha;
        const cy = car.prevY + (car.y - car.prevY) * alpha;
        const cz = car.prevZ + (car.z - car.prevZ) * alpha;
        targetVec.set(cx, cy + 0.35, cz);
      } else {
        targetVec.copy(anim.pickup.origin);
      }
      const progress = anim.ageSec / anim.durationSec;
      anim.pickup.update(progress, targetVec);
      if (progress >= 1) {
        anim.pickup.dispose();
        eskyAnimPadIds.delete(anim.padId);
        activeEskyAnims.splice(i, 1);
      }
    }

    for (const pad of sim.itemPads) {
      const crate = belvoir.itemCrateMeshes.get(pad.id);
      if (!crate) continue;
      if (eskyAnimPadIds.has(pad.id)) continue; // Driven by active EskyPickup lid-flip animation
      if (pad.available) {
        if (!crate.visible) resetEsky(crate);
        crate.rotation.y = totalTimeSec * 2.0 + pad.x * 0.1;
        crate.rotation.x = Math.sin(totalTimeSec * 2.6 + pad.z) * 0.18;
        crate.position.y = pad.y + 0.42 + Math.sin(totalTimeSec * 3.4 + pad.x) * 0.08;
      } else {
        crate.visible = false;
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
    if (anyShieldActive) {
      sunscreenGlow.draw(scene, camera, totalTimeSec);
    }
  }

  if (searchParams.get("mode") !== "playground") {
    hud.showBanner(
      isWodongaCbd
        ? "WODONGA CBD STREET CIRCUIT • HIGH ST → ELGIN → HOVELL"
        : "BELVOIR PARK RC • STAY INSIDE THE WITCH'S HATS!",
      "#F59E0B",
      2.8
    );
  }
  requestAnimationFrame(frame);
}

bootBelvoirGame();
