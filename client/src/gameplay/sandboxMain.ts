import * as THREE from "three";
import { GAME_CONFIG } from "@dbr/shared";
import { RetroAudioManager } from "./audio";
import { HudController, type PressedKeysState } from "./hud";
import {
  RaceSimulation,
  type DemoTuningId,
  type DriverInput,
} from "./sim";
import {
  ChaseCameraController,
  createPlaceholderCarRig,
  createProvingGroundVisuals,
  HazardVisualManager,
  ParticlePool,
  SkidmarkPool,
  updateCarRigVisuals,
  type GameplayCarRig,
} from "./view";

/**
 * Standalone Gameplay Tech Demo entrypoint (`client/sandbox.html`).
 * Runs fixed 60 Hz simulation + Three.js flat-shaded low-poly renderer +
 * hybrid retro WebAudio + arcade HUD & live physics tuner.
 */
function bootSandbox(): void {
  const mountEl = document.getElementById("viewport")!;

  // 1. Three.js Renderer tuned for MacBook Neo budget (DPR <= 1.5, opaque canvas, no post-processing)
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, GAME_CONFIG.PERF_BUDGET.MAX_PIXEL_RATIO));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  mountEl.appendChild(renderer.domElement);

  // 2. Scene, Sky & Daylight Lighting (STYLE_GUIDE.md)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#D8E7B8");
  scene.fog = new THREE.Fog("#D8E5B8", 120, 340);

  const camera = new THREE.PerspectiveCamera(
    62,
    window.innerWidth / window.innerHeight,
    0.2,
    450
  );

  const hemiLight = new THREE.HemisphereLight("#EBF5FF", "#8FA85A", 0.95);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight("#FFF7E0", 1.35);
  keyLight.position.set(45, 72, 38);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = GAME_CONFIG.PERF_BUDGET.SHADOW_MAP_SIZE;
  keyLight.shadow.mapSize.height = GAME_CONFIG.PERF_BUDGET.SHADOW_MAP_SIZE;
  keyLight.shadow.camera.near = 10;
  keyLight.shadow.camera.far = 200;
  const shadowHalf = 48;
  keyLight.shadow.camera.left = -shadowHalf;
  keyLight.shadow.camera.right = shadowHalf;
  keyLight.shadow.camera.top = shadowHalf;
  keyLight.shadow.camera.bottom = -shadowHalf;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);
  scene.add(keyLight.target);

  // 3. Simulation, Audio & 3D World
  const sim = new RaceSimulation("speed");
  const audio = new RetroAudioManager();
  const chaseCam = new ChaseCameraController();

  const arena = createProvingGroundVisuals(sim.world);
  scene.add(arena.group);

  const hazardVisuals = new HazardVisualManager();
  scene.add(hazardVisuals.group);

  const particles = new ParticlePool();
  scene.add(particles.mesh);

  const skidmarks = new SkidmarkPool();
  scene.add(skidmarks.mesh);

  // Build car rigs for player + 3 AI pacers
  const carRigs = new Map<string, GameplayCarRig>();
  function syncCarRigs(): void {
    for (const car of sim.cars) {
      const existing = carRigs.get(car.id);
      if (existing && existing.archetype === car.archetype) continue;
      if (existing) {
        scene.remove(existing.root);
      }
      const rig = createPlaceholderCarRig(
        car.archetype,
        car.bodyHex,
        car.accentHex,
        car.stripeHex
      );
      scene.add(rig.root);
      carRigs.set(car.id, rig);
    }
  }
  syncCarRigs();
  chaseCam.reset(sim.player);

  // 4. HUD & Live Iteration Controls
  const hud = new HudController(sim, audio, {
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

  // 5. Keyboard Input State (WASD + Space + Enter + 1/2/3/R/C)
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
      // Prevent page scroll or accidental button re-click on Space/Enter while driving
      if (document.activeElement && document.activeElement.tagName === "BUTTON") {
        (document.activeElement as HTMLElement).blur();
      }
      e.preventDefault();
    }

    keysDown.add(e.code);

    if (e.code === "KeyC") lookBackHeld = true;

    // Quick-swap the 3 car tunings with 1 / 2 / 3
    if (!e.repeat) {
      if (e.code === "Digit1") {
        audio.playUiClick();
        sim.setPlayerTuning("speed");
        syncCarRigs();
        hud.syncCarButtons("speed");
        hud.showBanner("VELOCE WEDGE — TOP SPEED", "#C92A2A", 1.3);
      } else if (e.code === "Digit2") {
        audio.playUiClick();
        sim.setPlayerTuning("acceleration");
        syncCarRigs();
        hud.syncCarButtons("acceleration");
        hud.showBanner("TORQUE BOX — ACCELERATION", "#EA580C", 1.3);
      } else if (e.code === "Digit3") {
        audio.playUiClick();
        sim.setPlayerTuning("handling");
        syncCarRigs();
        hud.syncCarButtons("handling");
        hud.showBanner("APEX WING — HANDLING", "#2563EB", 1.3);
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
    const steer = (pressed.d ? 1 : 0) - (pressed.a ? 1 : 0);
    return {
      steer,
      throttle: pressed.w ? 1 : 0,
      reverse: pressed.s ? 1 : 0,
      brakeDrift: pressed.space,
      usePowerUp: pressed.enter,
    };
  }

  // 6. Fixed 60 Hz Simulation + Sub-Step Interpolated Native-Hz Render Loop
  const FIXED_DT = 1 / GAME_CONFIG.PHYSICS_HZ;
  const SHADOW_TEXEL_SIZE = (shadowHalf * 2) / GAME_CONFIG.PERF_BUDGET.SHADOW_MAP_SIZE;
  let accumulator = 0;
  let lastTimeMs = performance.now();
  let totalTimeSec = 0;

  // Rolling 60-frame timing ring for live FPS / p95 / max telemetry in Tuner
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
      // Emit particles & drift skidmarks at fixed 60 Hz so 120 Hz screens stay consistent!
      for (const car of sim.cars) {
        particles.emitForCar(car);
        skidmarks.emitForCar(car);
      }
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === 4 && accumulator > FIXED_DT) {
      accumulator = 0; // Prevent spiral-of-death after tab backgrounding
    }

    // Sub-step interpolation factor (0..1) eliminates 0-step/2-step judder on 60 Hz & 120 Hz screens!
    const alpha = Math.max(0, Math.min(1, accumulator / FIXED_DT));

    // Drain & dispatch simulation events to RetroAudio + HUD banners + Particle bursts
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

    // Update continuous retro engine / RC whine / drift screech / surface rumble
    audio.updateTelemetry(sim.player, pressed.w, frameDt);

    // Sync 3D car rigs using smooth sub-step interpolation
    for (const car of sim.cars) {
      const rig = carRigs.get(car.id);
      if (rig) {
        updateCarRigVisuals(rig, car, frameDt, totalTimeSec, alpha);
      }
    }
    particles.update(frameDt);

    // Animate floating Esky item pickups
    for (const pad of sim.itemPads) {
      const crate = arena.itemCrateMeshes.get(pad.id);
      if (!crate) continue;
      crate.visible = pad.available;
      if (pad.available) {
        crate.rotation.y = totalTimeSec * 2.0 + pad.x * 0.1;
        crate.rotation.x = Math.sin(totalTimeSec * 2.6 + pad.z) * 0.18;
        crate.position.y = 1.35 + Math.sin(totalTimeSec * 3.4 + pad.x) * 0.24;
      }
    }

    // Sync active hazards with smooth sub-step interpolation
    hazardVisuals.sync(sim.hazards, totalTimeSec, alpha);

    // Texel-snap directional shadow frustum to interpolated player pos so shadows never crawl/shimmer!
    const interpPlayerX = sim.player.prevX + (sim.player.x - sim.player.prevX) * alpha;
    const interpPlayerZ = sim.player.prevZ + (sim.player.z - sim.player.prevZ) * alpha;
    const snapX = Math.round(interpPlayerX / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
    const snapZ = Math.round(interpPlayerZ / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
    keyLight.position.set(snapX + 42, 68, snapZ + 36);
    keyLight.target.position.set(snapX, 0, snapZ);
    keyLight.target.updateMatrixWorld();

    // Update rubber-band-free interpolated chase camera & dirty-checked HUD
    chaseCam.update(camera, sim.player, lookBackHeld, frameDt, alpha);
    hud.update(pressed, frameDt, totalTimeSec);

    renderer.render(scene, camera);
  }

  hud.showBanner("DONG BOYS RC TECH DEMO • WASD + SPACE DRIFT + ENTER ITEM", "#F59E0B", 2.8);
  requestAnimationFrame(frame);
}

bootSandbox();
