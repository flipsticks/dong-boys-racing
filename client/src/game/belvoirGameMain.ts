import "../ui/menu.css";
import * as THREE from "three";
import {
  CAR_CATALOG,
  GAME_CONFIG,
  RC_CAR_SCALE,
  RC_PHYSICS_PARAMS,
  getCarById,
  getCarColor,
  type CarColorId,
  type CarId,
  type PlayableTrackId,
  type RacePhase,
} from "@dbr/shared";
import { MenuController } from "../ui";
import {
  NetworkSession,
  SoloSession,
  getDesktopBridge,
  normalizeLanWsUrl,
  type GameSession,
  type SessionMode,
} from "../net";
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
import { EskyPickup, createEskyCoolerMesh } from "../models/esky";
import { createSunscreen } from "../models/sunscreen";
import { RetroAudioManager } from "../gameplay/audio";
import { HudController, type PressedKeysState } from "../gameplay/hud";
import {
  RaceSimulation,
  type DemoTuningId,
  type DriverInput,
  type SimCarState,
} from "../gameplay/sim";
import {
  ChaseCameraController,
  HazardVisualManager,
  ParticlePool,
  SkidmarkPool,
  disposeCarRig,
  updateCarRigVisuals,
  wrapModelAsGameplayCarRig,
  type GameplayCarRig,
} from "../gameplay/view";
import { createBelvoirPlayableWorld, type BelvoirPlayableWorld } from "./belvoirWorld";
import { createWodongaCbdPlayableWorld } from "./wodongaCbdWorld";
import { createWodongaCbdHdPlayableWorld } from "./wodongaCbdHdWorld";

function buildModelById(carId: CarId, colorId?: CarColorId): CarRig {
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
    default:
      return createMx5(colorId);
  }
}

interface ExplorerSpot {
  label: string;
  x: number;
  z: number;
  aimX: number;
  aimZ: number;
}

const BELVOIR_SPOTS: readonly ExplorerSpot[] = [
  { label: "STAGE 1 MAIN BOARDWALK & SLIDES", x: -11.9, z: -15.7, aimX: -19.74, aimZ: -12.21 },
  { label: "STAGE 1 LOG TOWER STAIRS & SLIDE", x: -10.5, z: -3.7, aimX: -15.2, aimZ: -5.6 },
  { label: "STAGE 1 TODDLER RAMP & YELLOW SLIDE", x: -6.1, z: 6.2, aimX: -6.1, aimZ: 10.0 },
  { label: "WOODEN CREEK BRIDGE → STAGE 2", x: -33.2, z: 14.2, aimX: -43.0, aimZ: 11.8 },
  { label: "SOUTH CLIMBER RAMP & LIBERTY SWING", x: -29.0, z: 39.2, aimX: -29.0, aimZ: 35.3 },
];

const WODONGA_CBD_SPOTS: readonly ExplorerSpot[] = [
  { label: "HIGH ST START & WATER TOWER", x: -83.2, z: 162.0, aimX: -83.8, aimZ: 70.0 },
  { label: "ELGIN BLVD & MANN CENTRAL", x: -58.0, z: -206.0, aimX: 42.0, aimZ: -151.0 },
  { label: "ELGIN / HOVELL PALM ROUNDABOUT", x: 97.0, z: -121.0, aimX: 127.0, aimZ: -109.0 },
  { label: "HOVELL ST • THE CUBE & HYPHEN", x: 31.8, z: 43.2, aimX: 8.5, aimZ: 84.0 },
  { label: "LAWRENCE STREET ROUNDABOUT", x: -42.0, z: 214.0, aimX: -42.0, aimZ: 260.0 },
];

const WODONGA_CBD_HD_SPOTS: readonly ExplorerSpot[] = [
  { label: "HIGH ST SHOPS & ZAMBRERO", x: 50.5, z: 113.2, aimX: 15.0, aimZ: 55.0 },
  { label: "ELGIN BLVD & HENRI'S BAKERY", x: 95.0, z: -2.0, aimX: 185.0, aimZ: -4.0 },
  { label: "CHURCH ST ROUNDABOUT & SOUTH ST", x: -161.7, z: -215.3, aimX: -250.0, aimZ: -180.0 },
  { label: "SMYTHE ST & BORDERWELLN ROUNDABOUT", x: -415.0, z: 85.0, aimX: -393.5, aimZ: 135.0 },
  { label: "ALDI ROUNDABOUT & WATSON ST", x: -573.4, z: 339.1, aimX: -520.0, aimZ: 460.0 },
  { label: "LAWRENCE ST OVAL ROUNDABOUT", x: 255.0, z: 418.0, aimX: 255.0, aimZ: 360.0 },
];

function parseTrackParam(raw: string | null): PlayableTrackId {
  const lowered = (raw ?? "belvoir").toLowerCase();
  if (lowered === "wodonga-cbd-hd" || lowered === "cbd-hd" || lowered === "cbd3d") {
    return "wodonga-cbd-hd";
  }
  return lowered === "wodonga-cbd" || lowered === "cbd" ? "wodonga-cbd" : "belvoir";
}

/**
 * Full Game Entry Point (`client/index.html`):
 *  - Sunlit VicRoads Toy-Box Main Menu / Map Picker / Pre-Race Paddock / Podium UI
 *  - Unified Solo Grand Prix, Park Explorer, Host LAN, and Join LAN Multiplayer Sessions
 *  - Dynamic hot-swappable Belvoir Park Playground & Wodonga CBD Street Circuit worlds
 *  - Up-to-8-car dynamic low-poly RC rigs, instanced Eskies, cached sunscreen glow & retro audio
 */
function bootBelvoirGame(): void {
  const mountEl = document.getElementById("viewport")!;
  const menuRoot = document.getElementById("menu-root")!;
  const hudRoot = document.getElementById("hud-root")!;
  const carSwitcherPanel = document.getElementById("car-switcher-panel");
  const tunerDrawer = document.getElementById("tuner-drawer");
  const tunerToggleBtn = document.getElementById("btn-toggle-tuner") as HTMLButtonElement | null;
  const pgBtn = document.getElementById("btn-playground-mode") as HTMLButtonElement | null;
  const backMenuBtn = document.getElementById("btn-back-menu") as HTMLButtonElement | null;
  const trackSelect = document.getElementById("belvoir-track-select") as HTMLSelectElement | null;
  const modelSelect = document.getElementById("belvoir-car-model") as HTMLSelectElement | null;

  // 1. WebGL Renderer & Sunlit Australian Midday Lighting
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
  renderer.toneMappingExposure = 1.1;
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#87C7F4");
  scene.fog = new THREE.Fog("#B8DDF6", 120, 340);

  // Tight near plane (0.05m) so low RC chase camera never clips kerbs or road surface
  const camera = new THREE.PerspectiveCamera(
    62,
    window.innerWidth / window.innerHeight,
    0.05,
    450
  );

  const hemiLight = new THREE.HemisphereLight("#F4F9FF", "#D2C39A", 1.22);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight("#FFF8E6", 1.42);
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

  // 2. Shared Visual Subsystems & Audio
  const audio = new RetroAudioManager();
  const chaseCam = new ChaseCameraController(0.3);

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
    box: THREE.Group;
    carId: string;
    padId: string;
    ageSec: number;
    durationSec: number;
  }
  const activeEskyAnims: ActiveEskyAnim[] = [];
  const eskyAnimPadIds = new Set<string>();
  const targetVec = new THREE.Vector3();

  interface CarRigEntry {
    rig: GameplayCarRig;
    carId: CarId;
    colorId: CarColorId;
  }
  const carRigs = new Map<string, CarRigEntry>();
  const seenCarIds = new Set<string>();

  function clearEskyAnims(): void {
    for (let i = 0; i < activeEskyAnims.length; i++) {
      const anim = activeEskyAnims[i];
      anim.pickup.dispose();
      anim.box.removeFromParent();
    }
    activeEskyAnims.length = 0;
    eskyAnimPadIds.clear();
  }

  function clearCarRigs(): void {
    for (const entry of carRigs.values()) {
      scene.remove(entry.rig.root);
      disposeCarRig(entry.rig);
    }
    carRigs.clear();
  }

  function resetRaceVisuals(): void {
    clearEskyAnims();
    skidmarks.clear();
    hazardVisuals.sync([], totalTimeSec, 1);
    if (activeWorld) {
      const pads = activeWorld.worldData.track.itemPads;
      for (let i = 0; i < pads.length; i++) {
        activeWorld.setPadAvailable(pads[i].id, true);
      }
    }
  }

  function syncCarRigs(cars: readonly SimCarState[]): void {
    seenCarIds.clear();
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      seenCarIds.add(car.id);
      const existing = carRigs.get(car.id);
      if (existing && existing.carId === car.carId && existing.colorId === car.colorId) {
        continue;
      }
      if (existing) {
        scene.remove(existing.rig.root);
        disposeCarRig(existing.rig);
        carRigs.delete(car.id);
      }
      const def = getCarById(car.carId);
      const color = getCarColor(def, car.colorId);
      const realModel = buildModelById(def.id, color.id);
      const baseModelScale = realModel.root.scale.x || 1;
      const rig = wrapModelAsGameplayCarRig(
        car.archetype,
        realModel,
        def.canonicalLength,
        color.bodyHex
      );
      rig.shieldStyle = "startrek";
      rig.root.scale.setScalar(RC_CAR_SCALE * baseModelScale);
      scene.add(rig.root);
      carRigs.set(car.id, { rig, carId: car.carId, colorId: car.colorId });
    }

    for (const [id, entry] of carRigs.entries()) {
      if (!seenCarIds.has(id)) {
        scene.remove(entry.rig.root);
        disposeCarRig(entry.rig);
        carRigs.delete(id);
      }
    }
  }

  // 3. Dynamic Playable World Loader (Belvoir Park <-> Wodonga CBD)
  const searchParams = new URLSearchParams(window.location.search);
  let activeTrackId: PlayableTrackId = parseTrackParam(searchParams.get("map"));
  let activeWorld!: BelvoirPlayableWorld;
  let activeSession: GameSession | null = null;
  let sessionUnsubs: Array<() => void> = [];
  let suppressTrackSync = false;
  let hud: HudController | null = null;
  let fallbackSim!: RaceSimulation;
  let playgroundSpotIdx = -1;
  let needsChaseCamReset = true;
  let totalTimeSec = 0;

  // Last known local car finish pose for celebratory Podium orbit
  const podiumOrbitTarget = new THREE.Vector3(-12, 1.2, 0);
  let hasPodiumOrbitTarget = false;

  function applyTrackLighting(trackId: PlayableTrackId): void {
    const isCbdHd = trackId === "wodonga-cbd-hd";
    const isCbd = trackId === "wodonga-cbd";
    if (isCbdHd) {
      scene.background = new THREE.Color("#BFDDF5");
      scene.fog = new THREE.Fog("#D2E5F3", 220, 620);
      hemiLight.color.set("#F7FBFF");
      hemiLight.groundColor.set("#94A3B4");
      hemiLight.intensity = 1.28;
      keyLight.color.set("#FFF7E4");
      keyLight.intensity = 1.48;
      camera.far = 780;
    } else if (isCbd) {
      scene.background = new THREE.Color("#CBE4F6");
      scene.fog = new THREE.Fog("#D8E7F2", 180, 520);
      hemiLight.color.set("#F4F9FF");
      hemiLight.groundColor.set("#A6B2BE");
      hemiLight.intensity = 1.22;
      keyLight.color.set("#FFF8E6");
      keyLight.intensity = 1.42;
      camera.far = 650;
    } else {
      scene.background = new THREE.Color("#87C7F4");
      scene.fog = new THREE.Fog("#B8DDF6", 120, 340);
      hemiLight.color.set("#F4F9FF");
      hemiLight.groundColor.set("#D2C39A");
      hemiLight.intensity = 1.22;
      keyLight.color.set("#FFF8E6");
      keyLight.intensity = 1.42;
      camera.far = 450;
    }
    camera.updateProjectionMatrix();
  }

  function getExplorerSpots(): readonly ExplorerSpot[] {
    if (activeTrackId === "wodonga-cbd-hd") return WODONGA_CBD_HD_SPOTS;
    return activeTrackId === "wodonga-cbd" ? WODONGA_CBD_SPOTS : BELVOIR_SPOTS;
  }

  function getExplorerIdleLabel(): string {
    if (activeTrackId === "wodonga-cbd-hd") return "🏙️ CBD 3D Spots";
    return activeTrackId === "wodonga-cbd" ? "🏛️ CBD Spots" : "🛝 Playground";
  }

  function getExplorerSpotPrefix(): string {
    if (activeTrackId === "wodonga-cbd-hd") return "🏙️ 3D";
    return activeTrackId === "wodonga-cbd" ? "🏛️ CBD" : "🛝 Spot";
  }

  function loadWorld(trackId: PlayableTrackId, force = false): void {
    if (!force && activeWorld && activeTrackId === trackId) return;

    clearEskyAnims();
    clearCarRigs();
    skidmarks.clear();
    hazardVisuals.sync([], totalTimeSec, 1);

    if (activeWorld) {
      scene.remove(activeWorld.builtMap.root);
      scene.remove(activeWorld.overlayGroup);
      activeWorld.dispose();
    }

    activeTrackId = trackId;
    activeWorld =
      trackId === "wodonga-cbd-hd"
        ? createWodongaCbdHdPlayableWorld()
        : trackId === "wodonga-cbd"
        ? createWodongaCbdPlayableWorld()
        : createBelvoirPlayableWorld();
    scene.add(activeWorld.builtMap.root);
    scene.add(activeWorld.overlayGroup);

    applyTrackLighting(trackId);
    playgroundSpotIdx = -1;
    if (pgBtn) pgBtn.textContent = getExplorerIdleLabel();
    if (trackSelect) trackSelect.value = trackId;

    if (activeSession instanceof SoloSession) {
      activeSession.setWorld(activeWorld.worldData);
      hud?.setSim(activeSession.simulation);
    } else if (activeSession instanceof NetworkSession) {
      activeSession.setWorld(activeWorld.worldData);
      hud?.setWorld(activeWorld.worldData);
    } else {
      fallbackSim = new RaceSimulation("speed", activeWorld.worldData, RC_PHYSICS_PARAMS);
      hud?.setSim(fallbackSim);
    }

    needsChaseCamReset = true;
  }

  loadWorld(activeTrackId, true);

  // 4. Shadow Toggle Fix (recompiles material shadow state cleanly on toggle!)
  function setShadowsEnabled(enabled: boolean): void {
    renderer.shadowMap.enabled = enabled;
    keyLight.castShadow = enabled;
    renderer.shadowMap.needsUpdate = true;
    const touched = new Set<THREE.Material>();
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (mat && !touched.has(mat)) {
          mat.needsUpdate = true;
          touched.add(mat);
        }
      }
    });
  }

  // 5. Gameplay HUD Controller
  hud = new HudController(fallbackSim, audio, {
    usePresetLabels: true,
    onSelectCar: (tuningId: DemoTuningId) => {
      if (activeSession instanceof SoloSession) {
        activeSession.updateLobby({ tuningId });
        activeSession.simulation.setPlayerTuning(tuningId);
      } else {
        fallbackSim.setPlayerTuning(tuningId);
      }
    },
    onToggleShadows: (enabled: boolean) => {
      setShadowsEnabled(enabled);
    },
    onRespawn: () => {
      if (activeSession instanceof SoloSession) {
        activeSession.respawnLocalCar();
        chaseCam.reset(activeSession.simulation.player);
      }
    },
    onResetRace: () => {
      if (activeSession instanceof SoloSession) {
        resetRaceVisuals();
        activeSession.startRace();
        syncCarRigs(activeSession.simulation.cars);
        chaseCam.reset(activeSession.simulation.player);
      }
    },
  });

  // Populate in-HUD 7-car model switcher (for Solo / Explorer quick swaps)
  if (modelSelect) {
    modelSelect.innerHTML = "";
    for (const carDef of CAR_CATALOG) {
      const opt = document.createElement("option");
      opt.value = carDef.id;
      opt.textContent = carDef.displayName;
      modelSelect.appendChild(opt);
    }
    modelSelect.addEventListener("change", () => {
      const nextCarId = modelSelect.value as CarId;
      const def = getCarById(nextCarId);
      const color = getCarColor(def, def.defaultColorId);
      if (activeSession instanceof SoloSession) {
        activeSession.updateLobby({ carId: def.id, colorId: color.id });
        const p = activeSession.simulation.player;
        p.carId = def.id;
        p.colorId = color.id;
        p.bodyHex = color.bodyHex;
        syncCarRigs(activeSession.simulation.cars);
      }
      modelSelect.blur();
      hud?.showBanner(`CAR: ${def.displayName.toUpperCase()}`, "#38BDF8", 1.4);
    });
  }

  // Hot-swap circuit from in-HUD map dropdown during Solo / Explorer runs
  if (trackSelect) {
    trackSelect.value = activeTrackId;
    trackSelect.addEventListener("change", () => {
      const nextTrack: PlayableTrackId = parseTrackParam(trackSelect.value);
      if (activeSession instanceof SoloSession) {
        activeSession.updateHostSettings({ trackId: nextTrack });
        loadWorld(nextTrack);
        activeSession.startRace();
        syncCarRigs(activeSession.simulation.cars);
        chaseCam.reset(activeSession.simulation.player);
        hud?.showBanner(
          nextTrack === "wodonga-cbd-hd"
            ? "WODONGA CBD FULL 3D GRAND TOUR • 3.47 KM · 8 STREETS!"
            : nextTrack === "wodonga-cbd"
            ? "WODONGA CBD STREET CIRCUIT • HIGH ST → ELGIN → HOVELL"
            : "BELVOIR PARK RC • STAY INSIDE THE WITCH'S HATS!",
          "#F59E0B",
          2.2
        );
      } else {
        loadWorld(nextTrack);
      }
      trackSelect.blur();
    });
  }

  // 6. Session Management & Sunlit VicRoads Menu Controller
  function setHudVisibility(visible: boolean, isMultiplayer: boolean): void {
    hudRoot.classList.toggle("hidden", !visible);
    if (!visible) {
      tunerDrawer?.classList.remove("open");
      tunerToggleBtn?.classList.remove("active");
    }
    if (carSwitcherPanel) {
      carSwitcherPanel.style.display = isMultiplayer ? "none" : "";
    }
    if (pgBtn) {
      pgBtn.style.display = isMultiplayer ? "none" : "";
    }
    if (tunerToggleBtn) {
      tunerToggleBtn.style.display = isMultiplayer ? "none" : "";
    }
    if (isMultiplayer) {
      tunerDrawer?.classList.remove("open");
      tunerToggleBtn?.classList.remove("active");
    }
  }

  function applySessionPhase(session: GameSession, phase: RacePhase): void {
    const isMultiplayer = session.mode === "host" || session.mode === "join";

    if (phase === "countdown" || phase === "racing") {
      const targetTrack: PlayableTrackId = parseTrackParam(session.lobby.trackId);
      if (activeTrackId !== targetTrack) {
        loadWorld(targetTrack);
      }

      if (phase === "countdown" || menu.getScreen() !== "hidden") {
        resetRaceVisuals();
        needsChaseCamReset = true;
      }

      if (session instanceof SoloSession) {
        hud?.setSim(session.simulation);
        if (modelSelect) modelSelect.value = session.simulation.player.carId;
      } else {
        hud?.setWorld(activeWorld.worldData);
      }

      menu.showScreen("hidden");
      setHudVisibility(true, isMultiplayer);

      if (phase === "countdown" || session.mode === "explorer") {
        hud?.showBanner(
          session.mode === "explorer"
            ? activeTrackId === "wodonga-cbd-hd"
              ? "WODONGA CBD 3D FREE-ROAM • EXPLORE ALL ROADS & SHOPS!"
              : activeTrackId === "wodonga-cbd"
              ? "WODONGA CBD FREE-ROAM • EXPLORE & TEST SHORTCUTS!"
              : "BELVOIR PARK EXPLORER • TEST RAMPS, SLIDES & LINES!"
            : activeTrackId === "wodonga-cbd-hd"
            ? "WODONGA CBD FULL 3D GRAND TOUR • 8 STREETS · 5 ROUNDABOUTS!"
            : activeTrackId === "wodonga-cbd"
            ? "WODONGA CBD STREET CIRCUIT • HIGH ST → ELGIN → HOVELL"
            : "BELVOIR PARK RC • STAY INSIDE THE WITCH'S HATS!",
          "#F59E0B",
          2.6
        );
      }
    } else if (phase === "finished") {
      setHudVisibility(false, isMultiplayer);
      if (session.results) {
        menu.showResults(session.results);
      } else {
        menu.showScreen("podium");
      }
    } else {
      // "lobby" -> return to Paddock with clean background park flyover
      setHudVisibility(false, isMultiplayer);
      resetRaceVisuals();
      clearCarRigs();
      hasPodiumOrbitTarget = false;
      menu.showScreen("paddock");
    }
  }

  function detachSession(): void {
    for (let i = 0; i < sessionUnsubs.length; i++) {
      try {
        sessionUnsubs[i]();
      } catch {
        // Ignore teardown errors
      }
    }
    sessionUnsubs = [];
    if (activeSession) {
      activeSession.dispose();
      activeSession = null;
    }
    resetRaceVisuals();
    clearCarRigs();
    hasPodiumOrbitTarget = false;
    setHudVisibility(false, false);
  }

  function attachSession(session: GameSession, bindToMenu = true): void {
    detachSession();
    activeSession = session;

    if (session instanceof SoloSession) {
      hud?.setSim(session.simulation);
    } else {
      hud?.setWorld(activeWorld.worldData);
    }

    sessionUnsubs.push(
      session.onLobbyChange((lobby) => {
        if (suppressTrackSync) return;
        const lobbyTrack: PlayableTrackId = parseTrackParam(lobby.trackId);
        if (activeTrackId !== lobbyTrack) {
          loadWorld(lobbyTrack);
        }
      }),
      session.onPhaseChange((phase) => {
        if (suppressTrackSync) return;
        applySessionPhase(session, phase);
      })
    );

    if (bindToMenu) {
      menu.bindSession(session);
    }
    applySessionPhase(session, session.phase);
  }

  async function startSessionMode(
    mode: SessionMode,
    options?: {
      joinUrl?: string;
      playerName?: string;
      trackId?: PlayableTrackId;
    }
  ): Promise<void> {
    audio.unlock();
    const playerName = options?.playerName ?? menu.getPlayerName();

    if (mode === "solo" || mode === "explorer") {
      const targetTrack: PlayableTrackId = options?.trackId ?? menu.getSelectedTrackId();
      if (activeTrackId !== targetTrack) {
        loadWorld(targetTrack);
      }
      const session = new SoloSession({
        mode,
        world: activeWorld.worldData,
        trackId: targetTrack,
        playerName,
      });
      attachSession(session, true);
      return;
    }

    if (mode === "host") {
      const targetTrack: PlayableTrackId = options?.trackId ?? menu.getSelectedTrackId();
      if (activeTrackId !== targetTrack) {
        loadWorld(targetTrack);
      }

      let wsUrl: string;
      if (options?.joinUrl) {
        wsUrl = normalizeLanWsUrl(options.joinUrl);
      } else {
        const bridge = getDesktopBridge();
        if (bridge?.startHostServer) {
          const hostInfo = await bridge.startHostServer({
            port: GAME_CONFIG.DEFAULT_SERVER_PORT,
          });
          wsUrl = hostInfo.lanUrl
            ? normalizeLanWsUrl(hostInfo.lanUrl)
            : `ws://127.0.0.1:${hostInfo.port || GAME_CONFIG.DEFAULT_SERVER_PORT}/ws`;
        } else {
          wsUrl = normalizeLanWsUrl("");
        }
      }

      const session = new NetworkSession({
        mode: "host",
        serverUrl: wsUrl,
        playerName,
        world: activeWorld.worldData,
      });
      attachSession(session, true);
      return;
    }

    // "join"
    const wsUrl = normalizeLanWsUrl(options?.joinUrl ?? "");
    const session = new NetworkSession({
      mode: "join",
      serverUrl: wsUrl,
      playerName,
      world: activeWorld.worldData,
    });
    attachSession(session, true);
  }

  const menu = new MenuController(menuRoot, {
    onSelectMode: (mode, options) => startSessionMode(mode, options),
    onPreviewTrack: (trackId) => {
      if (suppressTrackSync) return;
      loadWorld(trackId);
    },
    onPlayClick: () => {
      audio.unlock();
      audio.playUiClick();
    },
    onPlayHorn: (carId) => {
      audio.unlock();
      audio.playCarHorn(carId);
    },
    onLeaveSession: () => {
      detachSession();
    },
  });

  // Top-right HUD "← Menu" button: returns cleanly to Paddock (Solo/Explorer/Host) or Main Menu (LAN guest)
  backMenuBtn?.addEventListener("click", () => {
    audio.unlock();
    audio.playUiClick();
    if (activeSession) {
      if (
        activeSession.mode === "solo" ||
        activeSession.mode === "explorer" ||
        activeSession.isHost
      ) {
        activeSession.returnToLobby();
      } else {
        detachSession();
        menu.bindSession(null);
        menu.showScreen("title");
      }
    } else {
      setHudVisibility(false, false);
      menu.showScreen("title");
    }
    backMenuBtn.blur();
  });

  // 7. Playground / CBD Free-Roam Spot Jumper (Solo / Explorer)
  function jumpToPlaygroundSpot(idx: number): void {
    if (!(activeSession instanceof SoloSession)) return;
    const spots = getExplorerSpots();
    const spot = spots[idx];
    if (!spot) return;

    const sim = activeSession.simulation;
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
    hud?.showBanner(
      `${
        activeTrackId === "wodonga-cbd-hd"
          ? "CBD 3D FREE-ROAM"
          : activeTrackId === "wodonga-cbd"
          ? "CBD FREE-ROAM"
          : "PLAYGROUND FREE-ROAM"
      }: ${spot.label}`,
      "#34D399",
      2.4
    );
  }

  function cyclePlaygroundExplorer(): void {
    if (!(activeSession instanceof SoloSession)) return;
    audio.unlock();
    audio.playUiClick();
    const spots = getExplorerSpots();
    playgroundSpotIdx++;
    if (playgroundSpotIdx >= spots.length) {
      playgroundSpotIdx = -1;
      resetRaceVisuals();
      activeSession.startRace();
      syncCarRigs(activeSession.simulation.cars);
      chaseCam.reset(activeSession.simulation.player);
      if (pgBtn) pgBtn.textContent = getExplorerIdleLabel();
      hud?.showBanner(
        activeTrackId === "wodonga-cbd-hd"
          ? "BACK TO WODONGA CBD 3D GRAND TOUR GRID"
          : activeTrackId === "wodonga-cbd"
          ? "BACK TO WODONGA CBD RACE GRID"
          : "BACK TO BELVOIR PARK RACE GRID",
        "#F59E0B",
        1.8
      );
    } else {
      jumpToPlaygroundSpot(playgroundSpotIdx);
      if (pgBtn) pgBtn.textContent = `${getExplorerSpotPrefix()} ${playgroundSpotIdx + 1}/${spots.length}`;
    }
    pgBtn?.blur();
  }
  pgBtn?.addEventListener("click", cyclePlaygroundExplorer);

  // QA helper: jump directly to any track waypoint
  function jumpToWaypoint(wpIdx: number): void {
    if (!(activeSession instanceof SoloSession)) {
      const quick = new SoloSession({
        mode: "solo",
        world: activeWorld.worldData,
        trackId: activeTrackId,
        playerName: menu.getPlayerName(),
        autoStart: true,
      });
      attachSession(quick, true);
    }
    if (!(activeSession instanceof SoloSession)) return;
    const sim = activeSession.simulation;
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
    syncCarRigs(sim.cars);
    chaseCam.reset(p);
  }

  // Expose QA & automation inspection hook
  (window as unknown as Record<string, unknown>).__dbrInspect = {
    get session() {
      return activeSession;
    },
    get sim() {
      return activeSession instanceof SoloSession ? activeSession.simulation : fallbackSim;
    },
    menu,
    loadWorld,
    jumpToWaypoint,
    renderer,
  };

  // 8. Boot Mode Dispatch (Quick-Play QA Bypass, Auto-Join LAN, or Sunlit Main Menu)
  const modeParam = (searchParams.get("mode") ?? "").toLowerCase();
  const demoMode = searchParams.get("demo");
  const wpParam = searchParams.get("wp");
  const joinParam = searchParams.get("join");
  const carParam = searchParams.get("car");
  const isQuickPlay =
    searchParams.get("quickplay") === "1" ||
    wpParam !== null ||
    Boolean(demoMode) ||
    modeParam === "playground";
  const isLanHostedPort =
    window.location.port === String(GAME_CONFIG.DEFAULT_SERVER_PORT);

  if (isQuickPlay) {
    const requestedTrackId = activeTrackId;
    const requestedCarDef =
      carParam && CAR_CATALOG.some((c) => c.id === carParam)
        ? getCarById(carParam)
        : getCarById("mx5_nd");
    const quickSession = new SoloSession({
      mode: modeParam === "playground" ? "explorer" : "solo",
      world: activeWorld.worldData,
      trackId: requestedTrackId,
      carId: requestedCarDef.id,
      colorId: requestedCarDef.defaultColorId,
      tuningId: "speed",
      playerName: menu.getPlayerName(),
      autoStart: false,
    });
    // Bind to MenuController without clobbering URL-requested ?map= / ?car= overrides
    suppressTrackSync = true;
    attachSession(quickSession, true);
    quickSession.updateHostSettings({ trackId: requestedTrackId });
    quickSession.updateLobby({
      carId: requestedCarDef.id,
      colorId: requestedCarDef.defaultColorId,
      tuningId: "speed",
    });
    suppressTrackSync = false;
    quickSession.startRace();
    syncCarRigs(quickSession.simulation.cars);
    chaseCam.reset(quickSession.simulation.player);

    if (wpParam !== null && Number.isFinite(Number(wpParam))) {
      jumpToWaypoint(Math.floor(Number(wpParam)));
    }
    if (modeParam === "playground") {
      const spots = getExplorerSpots();
      const spotArg = Number(searchParams.get("spot") ?? "0");
      playgroundSpotIdx = Number.isFinite(spotArg)
        ? Math.max(0, Math.min(spots.length - 1, Math.floor(spotArg)))
        : 0;
      jumpToPlaygroundSpot(playgroundSpotIdx);
      if (pgBtn) pgBtn.textContent = `${getExplorerSpotPrefix()} ${playgroundSpotIdx + 1}/${spots.length}`;
    }
    if (demoMode) {
      const sim = quickSession.simulation;
      sim.countdownSec = 0;
      sim.countdownStage = 0;
      sim.aiEnabled = false;
      if (demoMode === "snag") {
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
  } else if (modeParam === "host") {
    void startSessionMode("host", {
      trackId: activeTrackId,
      playerName: menu.getPlayerName(),
    });
  } else if (joinParam !== null || isLanHostedPort) {
    // Friends opening the host's QR/LAN URL (port 3000 or ?join=) drop straight into the Paddock!
    void startSessionMode("join", {
      joinUrl: joinParam ?? "",
      playerName: menu.getPlayerName(),
    });
  } else {
    setHudVisibility(false, false);
    menu.showScreen("title");
  }

  // 9. Keyboard & Viewport Listeners (Zero-GC Scratch Input State)
  const keysDown = new Set<string>();
  let lookBackHeld = false;

  const pressedKeys: PressedKeysState = {
    w: false,
    a: false,
    s: false,
    d: false,
    space: false,
    enter: false,
  };
  const playerInput: DriverInput = {
    steer: 0,
    throttle: 0,
    reverse: 0,
    brakeDrift: false,
    usePowerUp: false,
  };

  function updateScratchInputs(): void {
    pressedKeys.w = keysDown.has("KeyW") || keysDown.has("ArrowUp");
    pressedKeys.a = keysDown.has("KeyA") || keysDown.has("ArrowLeft");
    pressedKeys.s = keysDown.has("KeyS") || keysDown.has("ArrowDown");
    pressedKeys.d = keysDown.has("KeyD") || keysDown.has("ArrowRight");
    pressedKeys.space = keysDown.has("Space");
    pressedKeys.enter = keysDown.has("Enter");

    playerInput.steer = (pressedKeys.d ? 1 : 0) - (pressedKeys.a ? 1 : 0);
    playerInput.throttle = pressedKeys.w ? 1 : 0;
    playerInput.reverse = pressedKeys.s ? 1 : 0;
    playerInput.brakeDrift = pressedKeys.space;
    playerInput.usePowerUp = pressedKeys.enter;
  }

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

    // Never intercept typing/keys while Menu UI is visible
    if (menu.getScreen() !== "hidden") return;

    if (isDriveKey(e.code)) {
      if (
        document.activeElement &&
        (document.activeElement.tagName === "BUTTON" ||
          document.activeElement.tagName === "SELECT")
      ) {
        (document.activeElement as HTMLElement).blur();
      }
      e.preventDefault();
    }
    keysDown.add(e.code);
    if (e.code === "KeyC") lookBackHeld = true;

    if (!e.repeat && activeSession instanceof SoloSession) {
      if (e.code === "Digit1") {
        audio.playUiClick();
        activeSession.updateLobby({ tuningId: "speed" });
        activeSession.simulation.setPlayerTuning("speed");
        hud?.syncCarButtons("speed");
        hud?.showBanner("TUNING: TOP SPEED", "#C92A2A", 1.2);
      } else if (e.code === "Digit2") {
        audio.playUiClick();
        activeSession.updateLobby({ tuningId: "acceleration" });
        activeSession.simulation.setPlayerTuning("acceleration");
        hud?.syncCarButtons("acceleration");
        hud?.showBanner("TUNING: ACCELERATION", "#EA580C", 1.2);
      } else if (e.code === "Digit3") {
        audio.playUiClick();
        activeSession.updateLobby({ tuningId: "handling" });
        activeSession.simulation.setPlayerTuning("handling");
        hud?.syncCarButtons("handling");
        hud?.showBanner("TUNING: HANDLING", "#2563EB", 1.2);
      } else if (e.code === "KeyR") {
        audio.playUiClick();
        activeSession.respawnLocalCar();
        chaseCam.reset(activeSession.simulation.player);
        hud?.showBanner("RESPAWNED ON TRACK", "#60A5FA", 1.0);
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
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, GAME_CONFIG.PERF_BUDGET.MAX_PIXEL_RATIO)
    );
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 10. Flyover Camera Helper (Menu / Paddock / Podium)
  const flyoverLookAt = new THREE.Vector3();
  function updateFlyoverCamera(elapsedSec: number, dt: number): void {
    const smoothFov = 1 - Math.exp(-6 * dt);
    if (Math.abs(camera.fov - 62) > 0.05) {
      camera.fov += (62 - camera.fov) * smoothFov;
      camera.updateProjectionMatrix();
    }

    if (menu.getScreen() === "podium" && hasPodiumOrbitTarget) {
      const angle = elapsedSec * 0.32;
      const radius = 6.8;
      const camX = podiumOrbitTarget.x + Math.cos(angle) * radius;
      const camZ = podiumOrbitTarget.z + Math.sin(angle) * radius;
      const camY = podiumOrbitTarget.y + 3.1 + Math.sin(elapsedSec * 0.7) * 0.35;
      camera.position.set(camX, camY, camZ);
      flyoverLookAt.set(podiumOrbitTarget.x, podiumOrbitTarget.y + 0.65, podiumOrbitTarget.z);
      camera.lookAt(flyoverLookAt);
      return;
    }

    if (activeTrackId === "wodonga-cbd-hd") {
      // Sweeping aerial showcase over High St, Elgin Blvd, Zambrero & Junction Place
      const angle = elapsedSec * 0.08 + 0.4;
      const cx = 30;
      const cz = 75;
      const radius = 125;
      camera.position.set(
        cx + Math.cos(angle) * radius,
        52 + Math.sin(elapsedSec * 0.2) * 6.0,
        cz + Math.sin(angle) * radius
      );
      flyoverLookAt.set(20, 5.0, 55);
      camera.lookAt(flyoverLookAt);
    } else if (activeTrackId === "wodonga-cbd") {
      // Gentle aerial sweep over High St, Water Tower, The Cube & Hyphen
      const angle = elapsedSec * 0.09 + 0.6;
      const cx = -30;
      const cz = 88;
      const radius = 74;
      camera.position.set(
        cx + Math.cos(angle) * radius,
        32 + Math.sin(elapsedSec * 0.22) * 4.5,
        cz + Math.sin(angle) * radius
      );
      flyoverLookAt.set(-32, 4.5, 86);
      camera.lookAt(flyoverLookAt);
    } else {
      // Sunlit aerial orbit over Belvoir Park Stage 1 playground, lagoon & start straight
      const angle = elapsedSec * 0.11 + 0.9;
      const cx = -13;
      const cz = 1;
      const radius = 34;
      camera.position.set(
        cx + Math.cos(angle) * radius,
        16.5 + Math.sin(elapsedSec * 0.28) * 2.4,
        cz + Math.sin(angle) * radius
      );
      flyoverLookAt.set(-14, 1.8, -2);
      camera.lookAt(flyoverLookAt);
    }
  }

  // Idle car state to softly calm engine audio while Menu / Podium is open
  const idleAudioCar: SimCarState = {
    ...fallbackSim.player,
    speed: 0,
    boostSec: 0,
    drifting: false,
    cornerScrub: 0,
    roadGrip: 1,
    rouletteSec: 0,
  };

  // 11. Main 60/120 Hz Render Loop
  const FIXED_DT = 1 / GAME_CONFIG.PHYSICS_HZ;
  const SHADOW_TEXEL_SIZE = (shadowHalf * 2) / GAME_CONFIG.PERF_BUDGET.SHADOW_MAP_SIZE;
  let fxAccum = 0;
  let lastTimeMs = performance.now();

  const frameDeltasMs = new Float32Array(60);
  const perfSortScratch = new Float32Array(60);
  let frameDeltaCursor = 0;
  let frameDeltaCount = 0;
  let perfPublishAccum = 0;

  function frame(nowMs: number): void {
    requestAnimationFrame(frame);

    const rawDtMs = Math.max(1, nowMs - lastTimeMs);
    const frameDt = Math.min(0.05, rawDtMs / 1000);
    lastTimeMs = nowMs;
    totalTimeSec += frameDt;

    // Frame pacing telemetry (zero-GC scratch sort)
    frameDeltasMs[frameDeltaCursor] = rawDtMs;
    frameDeltaCursor = (frameDeltaCursor + 1) % frameDeltasMs.length;
    if (frameDeltaCount < frameDeltasMs.length) frameDeltaCount++;
    perfPublishAccum += frameDt;
    if (perfPublishAccum >= 0.25 && frameDeltaCount > 4) {
      perfPublishAccum = 0;
      let sum = 0;
      for (let i = 0; i < frameDeltaCount; i++) {
        const v = frameDeltasMs[i];
        perfSortScratch[i] = v;
        sum += v;
      }
      const slice = perfSortScratch.subarray(0, frameDeltaCount);
      slice.sort();
      const avgMs = sum / frameDeltaCount;
      const p95Ms = slice[Math.min(frameDeltaCount - 1, Math.floor(frameDeltaCount * 0.95))];
      const maxMs = slice[frameDeltaCount - 1];
      hud?.updatePerfStats(1000 / Math.max(1, avgMs), p95Ms, maxMs);
    }

    const menuVisible = menu.getScreen() !== "hidden";
    let anyShieldActive = false;
    let nearestShieldDist = Infinity;

    if (!menuVisible && activeSession && (activeSession.phase === "countdown" || activeSession.phase === "racing")) {
      updateScratchInputs();
      activeSession.sendInput(playerInput, lookBackHeld);

      const frameState = activeSession.stepRender(frameDt);
      const { cars, localCar, hazards, itemPads, events, renderAlpha } = frameState;
      const targetLaps = activeSession.mode === "explorer" ? 0 : activeSession.lobby.laps;

      syncCarRigs(cars);

      if (needsChaseCamReset) {
        chaseCam.reset(localCar);
        needsChaseCamReset = false;
      }

      // Emit tire sparks, dust & skidmarks at fixed 60 Hz cadence regardless of display refresh rate
      fxAccum += frameDt;
      let fxSteps = 0;
      while (fxAccum >= FIXED_DT && fxSteps < 4) {
        for (let i = 0; i < cars.length; i++) {
          particles.emitForCar(cars[i]);
          skidmarks.emitForCar(cars[i]);
        }
        fxAccum -= FIXED_DT;
        fxSteps++;
      }
      if (fxSteps === 4 && fxAccum > FIXED_DT) fxAccum = 0;

      // Process gameplay events (audio, HUD banners, Esky lid-flip spawns, FOV kick)
      if (events.length > 0) {
        audio.handleEvents(events, localCar.id);
        hud?.handleEvents(events, localCar.id, targetLaps);

        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          if (ev.type === "item_pickup") {
            const pad = itemPads.find((p) => p.id === ev.padId);
            const padY = pad ? pad.y : activeWorld.worldData.getHeightAt(ev.x, ev.z);
            particles.emitEskySmashBurst(ev.x, ev.z, padY);

            const picker = cars.find((c) => c.id === ev.carId);
            const paintHex = picker
              ? getCarColor(getCarById(picker.carId), picker.colorId).bodyHex
              : "#C92A2A";

            const animBox = createEskyCoolerMesh();
            animBox.position.set(ev.x, padY + 0.42, ev.z);
            animBox.rotation.set(
              Math.sin(totalTimeSec * 2.6 + ev.z) * 0.18,
              totalTimeSec * 2.0 + ev.x * 0.1,
              0
            );
            animBox.scale.setScalar(0.34);
            scene.add(animBox);

            const pickup = new EskyPickup(scene, animBox, ev.powerUpId, paintHex);
            activeEskyAnims.push({
              pickup,
              box: animBox,
              carId: ev.carId,
              padId: ev.padId,
              ageSec: 0,
              durationSec: 0.9,
            });
            eskyAnimPadIds.add(ev.padId);
            activeWorld.setPadAvailable(ev.padId, false);
          } else if (ev.type === "thong_slap") {
            const car = cars.find((c) => c.id === ev.carId);
            if (car) particles.emitThongSlapBurst(car, false);
          } else if (ev.type === "thong_hit") {
            const car = cars.find((c) => c.id === ev.attackerId);
            if (car) particles.emitThongSlapBurst(car, true);
          } else if (
            (ev.type === "boost_pad" || ev.type === "ramp_land_boost") &&
            ev.carId === localCar.id
          ) {
            // Crisp FOV punch on zip pad / clean landing boost (ChaseCameraController eases back)
            camera.fov = Math.min(78, camera.fov + 3.2);
            camera.updateProjectionMatrix();
          }
        }
      }

      // Optional QA visual preview mode (?demo=brake | reverse | thong | shield | fizz)
      if (demoMode) {
        if (demoMode === "brake") {
          for (let i = 0; i < cars.length; i++) {
            cars[i].braking = true;
            cars[i].reversing = false;
          }
        } else if (demoMode === "reverse") {
          for (let i = 0; i < cars.length; i++) {
            cars[i].braking = false;
            cars[i].reversing = true;
          }
        } else if (demoMode === "thong" || demoMode === "thong_slam") {
          localCar.thongActiveSec = 3.5;
          localCar.thongSwingPos = demoMode === "thong_slam" ? 1.0 : 0.25;
        } else if (demoMode === "shield") {
          if (!localCar.activeBuffs.some((b) => b.id === "poly_shield")) {
            localCar.activeBuffs.push({ id: "poly_shield", remainingSec: 4 });
          }
        } else if (demoMode === "fizz") {
          localCar.sodaPourAnimSec = 0.22;
        }
      }

      // Update chase camera FIRST so distance-to-shielded-car is exact for this frame!
      chaseCam.update(camera, localCar, lookBackHeld, frameDt, renderAlpha);

      // Update car rigs & cached sunscreen silhouette layer (ZERO per-frame traverse!)
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i];
        const entry = carRigs.get(car.id);
        if (!entry) continue;
        updateCarRigVisuals(entry.rig, car, frameDt, totalTimeSec, renderAlpha);

        const hasShield = car.activeBuffs.some((b) => b.id === "poly_shield");
        if (hasShield !== entry.rig.lastShieldLayerOn) {
          entry.rig.lastShieldLayerOn = hasShield;
          const meshes = entry.rig.shieldLayerMeshes;
          for (let m = 0; m < meshes.length; m++) {
            if (hasShield) meshes[m].layers.enable(SUNSCREEN_LAYER);
            else meshes[m].layers.disable(SUNSCREEN_LAYER);
          }
        }
        if (hasShield) {
          anyShieldActive = true;
          const dist = camera.position.distanceTo(entry.rig.root.position);
          if (dist < nearestShieldDist) {
            nearestShieldDist = dist;
          }
        }
      }

      // Step active Esky lid-flip & flying reward animations
      for (let i = activeEskyAnims.length - 1; i >= 0; i--) {
        const anim = activeEskyAnims[i];
        anim.ageSec += frameDt;
        const car = cars.find((c) => c.id === anim.carId);
        if (car) {
          const cx = car.prevX + (car.x - car.prevX) * renderAlpha;
          const cy = car.prevY + (car.y - car.prevY) * renderAlpha;
          const cz = car.prevZ + (car.z - car.prevZ) * renderAlpha;
          targetVec.set(cx, cy + 0.35, cz);
        } else {
          targetVec.copy(anim.pickup.origin);
        }
        const progress = anim.ageSec / anim.durationSec;
        anim.pickup.update(progress, targetVec);
        if (progress >= 1) {
          anim.pickup.dispose();
          anim.box.removeFromParent();
          eskyAnimPadIds.delete(anim.padId);
          activeEskyAnims.splice(i, 1);
        }
      }

      // Sync instanced Esky visibility with pad availability
      for (let i = 0; i < itemPads.length; i++) {
        const pad = itemPads[i];
        activeWorld.setPadAvailable(pad.id, pad.available && !eskyAnimPadIds.has(pad.id));
      }

      hazardVisuals.sync(hazards, totalTimeSec, renderAlpha);

      // Track last local car position for smooth post-race Podium orbit
      const interpX = localCar.prevX + (localCar.x - localCar.prevX) * renderAlpha;
      const interpY = localCar.prevY + (localCar.y - localCar.prevY) * renderAlpha;
      const interpZ = localCar.prevZ + (localCar.z - localCar.prevZ) * renderAlpha;
      podiumOrbitTarget.set(interpX, interpY, interpZ);
      hasPodiumOrbitTarget = true;

      // Texel-snapped directional shadow frustum tracking local car
      const snapX = Math.round(interpX / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
      const snapZ = Math.round(interpZ / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
      keyLight.position.set(snapX + 20, 34, snapZ + 18);
      keyLight.target.position.set(snapX, 0, snapZ);
      keyLight.target.updateMatrixWorld();

      // Update RC audio telemetry & unified HUD
      audio.updateTelemetry(localCar, pressedKeys.w, frameDt, RC_PHYSICS_PARAMS.baseTopSpeed);
      hud?.updateFromFrame(
        cars,
        localCar,
        frameState.countdownStage,
        targetLaps,
        pressedKeys,
        frameDt,
        frameState.finishGraceRemainingSec,
        hazards,
        totalTimeSec
      );
    } else {
      // Live 60 FPS sunlit flyover while Main Menu / Map Picker / Paddock / Podium is open
      fxAccum = 0;
      updateFlyoverCamera(totalTimeSec, frameDt);
      audio.updateTelemetry(idleAudioCar, false, frameDt, RC_PHYSICS_PARAMS.baseTopSpeed);

      // Keep shadow frustum anchored over flyover focal area
      const snapX = Math.round(flyoverLookAt.x / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
      const snapZ = Math.round(flyoverLookAt.z / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
      keyLight.position.set(snapX + 24, 40, snapZ + 20);
      keyLight.target.position.set(snapX, 0, snapZ);
      keyLight.target.updateMatrixWorld();
    }

    particles.update(frameDt);
    activeWorld.update(totalTimeSec, frameDt);

    renderer.render(scene, camera);
    if (anyShieldActive) {
      sunscreenGlow.draw(scene, camera, totalTimeSec, nearestShieldDist);
    }
  }

  requestAnimationFrame(frame);
}

bootBelvoirGame();
