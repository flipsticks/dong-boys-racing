/**
 * Sunlit VicRoads Toy-Box Menu Controller.
 *
 * Manages Title Screen, Map Picker, Join LAN Drawer, Pre-Race Paddock / Garage
 * (with embedded live 3D CarTurntablePreview & Shed Dyno Tuner), and Post-Race Podium.
 */

import {
  CAR_CATALOG,
  GAME_CONFIG,
  TRACK_CATALOG,
  TUNING_PRESETS,
  getCarById,
  getCarColor,
  getTuningPreset,
  type CarColorId,
  type CarId,
  type LobbyPlayerState,
  type LobbySnapshot,
  type PlayableTrackId,
  type RacePhase,
  type RaceResultEntry,
  type TuningPresetId,
} from "@dbr/shared";
import {
  getDesktopBridge,
  normalizeLanWsUrl,
  type DesktopHostInfo,
  type GameSession,
  type SessionMode,
} from "../net/index";
import { CarTurntablePreview } from "./turntablePreview";
import {
  ALBURY_VISITOR_TAG,
  M31_HEATWAVE_WEATHER,
  M31_NORMAL_WEATHER,
  PADDOCK_TICKER_TIPS,
  WODONGA_MAP_CARDS,
  assignPostRaceSuperlatives,
  buildBorderMailHeadline,
  formatRaceTime,
  getPodiumHeadline,
  getWodongaCarMeta,
  getWodongaMapCard,
  getWodongaPaintLabel,
  getWodongaTuningMeta,
  isAlburyVisitorName,
  ordinal,
} from "./wodongaCopy";
import "./menu.css";

export type MenuScreen =
  | "title"
  | "map_picker"
  | "join_lan"
  | "paddock"
  | "podium"
  | "hidden";

export interface MenuCallbacks {
  onSelectMode(
    mode: SessionMode,
    options?: {
      joinUrl?: string;
      playerName?: string;
      trackId?: PlayableTrackId;
    }
  ): Promise<void> | void;
  onPreviewTrack(trackId: PlayableTrackId): void;
  onPlayClick(): void;
  onPlayHorn(carId: CarId): void;
  onLeaveSession(): void;
}

const STORAGE_NAME_KEY = "dbr_driver_name";
const STORAGE_RECENT_HOSTS_KEY = "dbr_recent_lan_urls";
const STORAGE_CAR_KEY = "dbr_pref_car";
const STORAGE_COLOR_KEY = "dbr_pref_color";
const STORAGE_TUNING_KEY = "dbr_pref_tuning";
const MAX_RECENT_HOSTS = 5;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function readStorage(key: string): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore private-mode / quota errors
  }
}

function readRecentHosts(): string[] {
  const raw = readStorage(STORAGE_RECENT_HOSTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, MAX_RECENT_HOSTS);
    }
  } catch {
    // Ignore malformed cache
  }
  return [];
}

function saveRecentHost(hostUrl: string): string[] {
  const cleaned = hostUrl.trim();
  if (!cleaned) return readRecentHosts();
  const next = [cleaned, ...readRecentHosts().filter((u) => u !== cleaned)].slice(
    0,
    MAX_RECENT_HOSTS
  );
  writeStorage(STORAGE_RECENT_HOSTS_KEY, JSON.stringify(next));
  return next;
}

function toPlayableTrackId(raw: string | undefined): PlayableTrackId {
  if (raw === "wodonga-cbd-hd") return "wodonga-cbd-hd";
  return raw === "wodonga-cbd" ? "wodonga-cbd" : "belvoir";
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class MenuController {
  private readonly root: HTMLElement;
  private readonly callbacks: MenuCallbacks;

  private screen: MenuScreen = "title";
  private pendingMode: SessionMode = "solo";
  private session: GameSession | null = null;
  private sessionUnsubs: Array<() => void> = [];

  // Local player & pre-session preferences
  private playerName: string;
  private selectedTrackId: PlayableTrackId = "belvoir";
  private selectedLaps: number = GAME_CONFIG.DEFAULT_LAPS;
  private selectedBotCount = 3;
  private selectedCarId: CarId;
  private selectedColorId: CarColorId;
  private selectedTuningId: TuningPresetId;
  private recentHosts: string[];
  private desktopHostInfo: DesktopHostInfo | null = null;
  private isStartingMode = false;
  private lastPreviewedTrackId: PlayableTrackId | null = null;
  private pendingInitialSync = false;
  private pendingHostSync = false;

  // Easter egg & ticker state
  private m31Clicks = 0;
  private heatwaveMode = false;
  private tickerIdx = 0;
  private tickerTimer: number | null = null;
  private toastTimer: number | null = null;
  private qrOpen = false;
  private lanCopied = false;
  private lanCopiedTimer: number | null = null;

  // Podium data
  private lastResults: RaceResultEntry[] = [];

  // Turntable preview
  private turntable: CarTurntablePreview | null = null;
  private turntableCanvas: HTMLCanvasElement | null = null;

  // Cached DOM references
  private toastEl!: HTMLElement;
  private toastTextEl!: HTMLElement;
  private screens!: Record<Exclude<MenuScreen, "hidden">, HTMLElement>;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private disposed = false;

  constructor(root: HTMLElement, callbacks: MenuCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    this.playerName = readStorage(STORAGE_NAME_KEY)?.trim() || "Wodonga Driver";
    const savedCar = readStorage(STORAGE_CAR_KEY) as CarId | null;
    const carDef = getCarById(savedCar ?? "mx5_nd");
    this.selectedCarId = carDef.id;
    const savedColor = readStorage(STORAGE_COLOR_KEY) as CarColorId | null;
    this.selectedColorId = getCarColor(carDef, savedColor ?? undefined).id;
    const savedTune = readStorage(STORAGE_TUNING_KEY) as TuningPresetId | null;
    this.selectedTuningId = getTuningPreset(savedTune ?? "balanced").id;
    this.recentHosts = readRecentHosts();

    this.mountDom();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    window.addEventListener("keydown", this.onKeyDownBound);

    this.tickerTimer = window.setInterval(() => {
      this.tickerIdx = (this.tickerIdx + 1) % PADDOCK_TICKER_TIPS.length;
      const el = this.root.querySelector<HTMLElement>("[data-vtb='ticker-text']");
      if (el) el.textContent = PADDOCK_TICKER_TIPS[this.tickerIdx];
    }, 6200);

    this.showScreen("title");
    this.syncDesktopHostStatus();
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  getScreen(): MenuScreen {
    return this.screen;
  }

  getSelectedTrackId(): PlayableTrackId {
    return this.selectedTrackId;
  }

  getPlayerName(): string {
    return this.playerName;
  }

  getDesktopHostInfo(): DesktopHostInfo | null {
    return this.desktopHostInfo;
  }

  showScreen(next: MenuScreen): void {
    if (this.disposed) return;
    this.screen = next;
    this.qrOpen = false;

    if (next === "hidden") {
      this.root.classList.add("vtb-hidden");
      this.turntable?.pause();
      return;
    }

    this.root.classList.remove("vtb-hidden");
    for (const [key, el] of Object.entries(this.screens)) {
      el.classList.toggle("active", key === next);
    }

    if (next === "title") {
      this.renderTitleDynamic();
      this.turntable?.pause();
    } else if (next === "map_picker") {
      this.renderMapPickerDynamic();
      this.turntable?.pause();
    } else if (next === "join_lan") {
      this.renderJoinDynamic();
      this.turntable?.pause();
    } else if (next === "paddock") {
      this.ensureTurntable();
      this.renderPaddockDynamic();
      this.turntable?.setCar(this.selectedCarId, this.selectedColorId);
      this.turntable?.start();
      // Resize on next frame once display:flex has laid out the canvas
      requestAnimationFrame(() => this.turntable?.resize());
    } else if (next === "podium") {
      this.renderPodiumDynamic();
      this.turntable?.pause();
    }
  }

  bindSession(session: GameSession | null): void {
    if (this.disposed) return;
    this.clearSessionListeners();
    this.session = session;
    this.qrOpen = false;

    if (!session) {
      if (this.screen === "paddock" || this.screen === "podium") {
        this.showScreen("title");
      }
      return;
    }

    // Apply local player's saved cosmetic/tuning preferences into the new session
    if (session.connected) {
      this.pendingInitialSync = false;
      session.updateLobby({
        name: this.playerName,
        carId: this.selectedCarId,
        colorId: this.selectedColorId,
        tuningId: this.selectedTuningId,
      });
      if (session.isHost) {
        this.pendingHostSync = false;
        session.updateHostSettings({
          trackId: this.selectedTrackId,
          laps: this.selectedLaps,
          botCount: session.mode === "explorer" ? 0 : this.selectedBotCount,
        });
      } else {
        this.pendingHostSync = false;
      }
    } else {
      // Wait for NetworkSession "welcome" handshake before pushing pre-selected choices
      this.pendingInitialSync = true;
      this.pendingHostSync = session.isHost;
    }

    this.sessionUnsubs.push(
      session.onLobbyChange((lobby) => this.handleLobbyUpdate(lobby)),
      session.onPhaseChange((phase) => this.handlePhaseChange(phase)),
      session.onResults((results) => this.showResults(results)),
      session.onError((msg) => this.handleSessionError(msg))
    );

    this.handleLobbyUpdate(session.lobby);

    if (session.phase === "finished" && session.results) {
      this.showResults(session.results);
    } else if (session.phase === "countdown" || session.phase === "racing") {
      this.showScreen("hidden");
    } else {
      this.showScreen("paddock");
    }
  }

  showResults(results: RaceResultEntry[]): void {
    if (this.disposed) return;
    this.lastResults = [...results].sort((a, b) => a.place - b.place);
    this.showScreen("podium");
  }

  setError(message: string | null): void {
    if (this.disposed) return;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (!message) {
      this.toastEl.classList.remove("visible");
      return;
    }
    this.toastTextEl.textContent = message;
    this.toastEl.classList.add("visible");
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove("visible");
    }, 6500);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearSessionListeners();
    window.removeEventListener("keydown", this.onKeyDownBound);
    if (this.tickerTimer !== null) window.clearInterval(this.tickerTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    if (this.lanCopiedTimer !== null) window.clearTimeout(this.lanCopiedTimer);
    this.turntable?.dispose();
    this.turntable = null;
    this.root.innerHTML = "";
  }

  // -------------------------------------------------------------------------
  // Session Event Handlers
  // -------------------------------------------------------------------------

  private clearSessionListeners(): void {
    for (const unsub of this.sessionUnsubs) {
      try {
        unsub();
      } catch {
        // Ignore teardown errors
      }
    }
    this.sessionUnsubs = [];
  }

  private handleLobbyUpdate(lobby: LobbySnapshot): void {
    if (this.session?.connected) {
      if (this.pendingInitialSync) {
        this.pendingInitialSync = false;
        this.session.updateLobby({
          name: this.playerName,
          carId: this.selectedCarId,
          colorId: this.selectedColorId,
          tuningId: this.selectedTuningId,
        });
      }
      if (this.pendingHostSync && this.session.isHost) {
        this.pendingHostSync = false;
        this.session.updateHostSettings({
          trackId: this.selectedTrackId,
          laps: this.selectedLaps,
          botCount: this.session.mode === "explorer" ? 0 : this.selectedBotCount,
        });
        // Keep our just-sent Map Picker choices until server echoes them back
        if (this.screen === "paddock") {
          this.renderPaddockDynamic();
          this.turntable?.setCar(this.selectedCarId, this.selectedColorId);
        }
        return;
      }
    }

    const trackId = toPlayableTrackId(lobby.trackId);
    this.selectedTrackId = trackId;
    this.selectedLaps = lobby.laps;
    if (typeof lobby.botCount === "number") {
      this.selectedBotCount = lobby.botCount;
    }

    if (this.lastPreviewedTrackId !== trackId) {
      this.lastPreviewedTrackId = trackId;
      this.callbacks.onPreviewTrack(trackId);
    }

    const me = this.getLocalLobbyPlayer(lobby);
    if (me) {
      this.selectedCarId = me.carId;
      this.selectedColorId = me.colorId;
      this.selectedTuningId = me.tuningId;
    }

    if (this.screen === "paddock") {
      this.renderPaddockDynamic();
      this.turntable?.setCar(this.selectedCarId, this.selectedColorId);
    }
  }

  private handlePhaseChange(phase: RacePhase): void {
    if (phase === "countdown" || phase === "racing") {
      this.showScreen("hidden");
    } else if (phase === "finished") {
      if (this.session?.results) {
        this.showResults(this.session.results);
      } else {
        this.showScreen("podium");
      }
    } else if (phase === "lobby") {
      if (this.screen === "hidden" || this.screen === "podium") {
        this.showScreen("paddock");
      } else if (this.screen === "paddock") {
        this.renderPaddockDynamic();
      }
    }
  }

  private handleSessionError(message: string): void {
    const lower = message.toLowerCase();
    const isViteDev =
      typeof window !== "undefined" &&
      (window.location.port === "5173" || window.location.port === "4173");

    if (
      isViteDev &&
      (lower.includes("connect") || lower.includes("socket") || lower.includes("host"))
    ) {
      this.setError(
        `${message} — Start the LAN server with "npm run host" or check the host IP.`
      );
      return;
    }
    this.setError(message);
  }

  private getLocalLobbyPlayer(lobby?: LobbySnapshot): LobbyPlayerState | undefined {
    const snap = lobby ?? this.session?.lobby;
    if (!snap || !this.session) return undefined;
    return snap.players.find((p) => p.playerId === this.session?.localPlayerId);
  }

  private async syncDesktopHostStatus(): Promise<void> {
    const bridge = getDesktopBridge();
    if (!bridge?.getHostStatus) return;
    try {
      this.desktopHostInfo = await bridge.getHostStatus();
      if (this.screen === "title") this.renderTitleDynamic();
      if (this.screen === "paddock") this.renderPaddockDynamic();
    } catch {
      // Desktop host not yet started
    }
  }

  // -------------------------------------------------------------------------
  // DOM Scaffolding (Mounted Once — Dynamic Regions Patched In-Place)
  // -------------------------------------------------------------------------

  private mountDom(): void {
    this.root.innerHTML = `
      <div class="vtb-bunting" aria-hidden="true"></div>

      <div class="vtb-toast" data-vtb="toast" role="alert">
        <span>⚠️</span>
        <span data-vtb="toast-text"></span>
        <button class="vtb-toast-close" type="button" data-vtb="toast-close" aria-label="Dismiss">×</button>
      </div>

      <!-- 1. TITLE SCREEN -->
      <section class="vtb-screen vtb-scrim-light" id="vtb-screen-title">
        <div class="vtb-title-topbar">
          <button type="button" class="vtb-m31-shield" data-vtb="m31-btn" title="Hume Freeway M31">M31</button>
          <span class="vtb-weather-pill" data-vtb="weather-pill">${escapeHtml(M31_NORMAL_WEATHER)}</span>
        </div>

        <div class="vtb-title-main">
          <div class="vtb-title-stack">
            <div class="vtb-hero-sign">
              <div class="vtb-hero-kicker">
                <span>VICROADS TOY-BOX GRAND PRIX</span>
                <span>POSTCODE 3690</span>
              </div>
              <h1 class="vtb-hero-title">DONG BOYS<br/>RACING</h1>
              <p class="vtb-hero-sub">Belvoir Park Playground &amp; Wodonga CBD Street Circuit</p>
            </div>

            <div class="vtb-card vtb-driver-box">
              <div class="vtb-driver-row">
                <span class="vtb-field-label">DRIVER NAME</span>
                <span class="vtb-nsw-badge" data-vtb="title-nsw" style="display:none;margin-left:auto">${escapeHtml(ALBURY_VISITOR_TAG)}</span>
              </div>
              <input
                type="text"
                maxlength="24"
                class="vtb-input"
                data-vtb="title-name-input"
                placeholder="Enter your driver name..."
                value="${escapeHtml(this.playerName)}"
              />
            </div>

            <div class="vtb-mode-list">
              <button type="button" class="vtb-btn vtb-btn-green vtb-mode-btn" data-vtb="mode-solo">
                <span class="vtb-mode-copy">
                  <span class="vtb-mode-title">🏁 SOLO GRAND PRIX</span>
                  <span class="vtb-mode-desc">Race Wodonga locals across Belvoir Park or the CBD</span>
                </span>
                <span class="vtb-mode-arrow">→</span>
              </button>

              <button type="button" class="vtb-btn vtb-btn-wattle vtb-mode-btn" data-vtb="mode-host">
                <span class="vtb-mode-copy">
                  <span class="vtb-mode-title" data-vtb="host-btn-title">📡 HOST LAN RACE</span>
                  <span class="vtb-mode-desc" data-vtb="host-btn-desc">Open a 2–8 player Wi-Fi paddock with QR &amp; link</span>
                </span>
                <span class="vtb-mode-arrow">→</span>
              </button>

              <button type="button" class="vtb-btn vtb-btn-blue vtb-mode-btn" data-vtb="mode-join">
                <span class="vtb-mode-copy">
                  <span class="vtb-mode-title">🔗 JOIN LAN RACE</span>
                  <span class="vtb-mode-desc">Jump into a mate's paddock via LAN IP or .local host</span>
                </span>
                <span class="vtb-mode-arrow">→</span>
              </button>

              <button type="button" class="vtb-btn vtb-mode-btn" data-vtb="mode-explorer">
                <span class="vtb-mode-copy">
                  <span class="vtb-mode-title">🧭 PARK EXPLORER</span>
                  <span class="vtb-mode-desc">Free-roam sandbox — test jumps, shortcuts &amp; drift lines</span>
                </span>
                <span class="vtb-mode-arrow">→</span>
              </button>
            </div>
          </div>
        </div>

        <footer class="vtb-ticker-bar">
          <span class="vtb-ticker-tag">3690 PADDOCK</span>
          <span class="vtb-ticker-text" data-vtb="ticker-text">${escapeHtml(PADDOCK_TICKER_TIPS[0])}</span>
        </footer>
      </section>

      <!-- 2. MAP PICKER -->
      <section class="vtb-screen vtb-scrim-modal" id="vtb-screen-map">
        <div class="vtb-card vtb-map-modal">
          <header class="vtb-gantry">
            <div class="vtb-gantry-left">
              <button type="button" class="vtb-btn vtb-btn-sm" data-vtb="map-back">← BACK</button>
              <strong style="font-family:var(--vtb-font-display);font-size:19px;letter-spacing:0.04em;">SELECT CIRCUIT · WODONGA 3690</strong>
            </div>
            <div class="vtb-gantry-right">
              <span class="vtb-weather-pill" data-vtb="map-mode-pill">SOLO GRAND PRIX</span>
              <button type="button" class="vtb-m31-shield" data-vtb="m31-btn">M31</button>
            </div>
          </header>

          <div class="vtb-map-grid" data-vtb="map-cards"></div>

          <footer class="vtb-map-footer">
            <div class="vtb-stepper-group">
              <div class="vtb-stepper" data-vtb="map-laps-wrap">
                <span class="vtb-field-label">LAPS</span>
                <button type="button" class="vtb-stepper-btn" data-vtb="map-laps-dec">−</button>
                <span class="vtb-stepper-val" data-vtb="map-laps-val">${this.selectedLaps}</span>
                <button type="button" class="vtb-stepper-btn" data-vtb="map-laps-inc">+</button>
              </div>
              <div class="vtb-stepper" data-vtb="map-bots-wrap">
                <span class="vtb-field-label">LOCAL BOTS</span>
                <button type="button" class="vtb-stepper-btn" data-vtb="map-bots-dec">−</button>
                <span class="vtb-stepper-val" data-vtb="map-bots-val">${this.selectedBotCount}</span>
                <button type="button" class="vtb-stepper-btn" data-vtb="map-bots-inc">+</button>
              </div>
            </div>

            <button type="button" class="vtb-btn vtb-btn-green" data-vtb="map-confirm" style="font-size:16px;padding:10px 20px;">
              HEAD TO PADDOCK →
            </button>
          </footer>
        </div>
      </section>

      <!-- 3. JOIN LAN DRAWER -->
      <section class="vtb-screen vtb-scrim-modal" id="vtb-screen-join">
        <div class="vtb-card vtb-join-modal">
          <header class="vtb-gantry">
            <div class="vtb-gantry-left">
              <button type="button" class="vtb-btn vtb-btn-sm" data-vtb="join-back">← BACK</button>
              <strong style="font-family:var(--vtb-font-display);font-size:18px;letter-spacing:0.04em;">JOIN LAN PADDOCK</strong>
            </div>
            <div class="vtb-gantry-right">
              <button type="button" class="vtb-m31-shield" data-vtb="m31-btn">M31</button>
            </div>
          </header>

          <form class="vtb-join-body" data-vtb="join-form">
            <div class="vtb-field-group">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <label class="vtb-field-label" for="vtb-join-name">DRIVER NAME</label>
                <span class="vtb-nsw-badge" data-vtb="join-nsw" style="display:none">${escapeHtml(ALBURY_VISITOR_TAG)}</span>
              </div>
              <input id="vtb-join-name" type="text" maxlength="24" class="vtb-input" data-vtb="join-name-input" value="${escapeHtml(this.playerName)}" />
            </div>

            <div class="vtb-field-group">
              <label class="vtb-field-label" for="vtb-join-url">HOST ADDRESS (IP, .LOCAL OR FULL URL)</label>
              <input
                id="vtb-join-url"
                type="text"
                class="vtb-input"
                data-vtb="join-url-input"
                placeholder="e.g. 192.168.1.42:3000 or joes-mac.local"
              />
              <span class="vtb-hint-text">Leave blank to connect to this browser's current host (/ws).</span>
            </div>

            <div class="vtb-field-group" data-vtb="join-recent-wrap" style="display:none;">
              <span class="vtb-field-label">RECENT LAN HOSTS</span>
              <div class="vtb-recent-list" data-vtb="join-recent-list"></div>
            </div>
          </form>

          <footer class="vtb-join-footer">
            <button type="button" class="vtb-btn vtb-btn-sm" data-vtb="join-cancel">CANCEL</button>
            <button type="button" class="vtb-btn vtb-btn-blue" data-vtb="join-submit" style="font-size:15px;padding:9px 18px;">
              CONNECT TO PADDOCK →
            </button>
          </footer>
        </div>
      </section>

      <!-- 4. PRE-RACE PADDOCK / GARAGE -->
      <section class="vtb-screen vtb-scrim-paddock" id="vtb-screen-paddock">
        <header class="vtb-gantry">
          <div class="vtb-gantry-left">
            <button type="button" class="vtb-btn vtb-btn-sm" data-vtb="paddock-leave">← LEAVE</button>
            <div class="vtb-paddock-hostbar">
              <div class="vtb-track-switch" data-vtb="paddock-track-switch">
                <button type="button" class="vtb-track-tab" data-track="belvoir">Belvoir Park</button>
                <button type="button" class="vtb-track-tab" data-track="wodonga-cbd">Wodonga CBD</button>
                <button type="button" class="vtb-track-tab" data-track="wodonga-cbd-hd">CBD 3D Tour</button>
              </div>
              <div class="vtb-mini-stepper" data-vtb="paddock-laps-wrap">
                <span>LAPS</span>
                <button type="button" class="vtb-mini-step-btn" data-vtb="paddock-laps-dec">−</button>
                <span data-vtb="paddock-laps-val">3</span>
                <button type="button" class="vtb-mini-step-btn" data-vtb="paddock-laps-inc">+</button>
              </div>
              <div class="vtb-mini-stepper" data-vtb="paddock-bots-wrap">
                <span>BOTS</span>
                <button type="button" class="vtb-mini-step-btn" data-vtb="paddock-bots-dec">−</button>
                <span data-vtb="paddock-bots-val">3</span>
                <button type="button" class="vtb-mini-step-btn" data-vtb="paddock-bots-inc">+</button>
              </div>
            </div>
          </div>

          <div class="vtb-gantry-right">
            <span class="vtb-weather-pill" data-vtb="paddock-rtt" style="display:none;">LAN 0ms</span>
            <span class="vtb-weather-pill" data-vtb="weather-pill">${escapeHtml(M31_NORMAL_WEATHER)}</span>
            <button type="button" class="vtb-m31-shield" data-vtb="m31-btn" title="Hume Freeway M31">M31</button>
          </div>
        </header>

        <div class="vtb-paddock-stage">
          <!-- LEFT COLUMN: 7-Car Roster -->
          <div class="vtb-card vtb-col">
            <div class="vtb-col-header">
              <span class="vtb-col-title">GARAGE FLEET</span>
              <span class="vtb-col-badge">7 RC CARS</span>
            </div>
            <div class="vtb-roster-list" data-vtb="car-roster"></div>
          </div>

          <!-- CENTER COLUMN: Live 3D Turntable + Paint Swatches + Horn -->
          <div class="vtb-card vtb-col vtb-turntable-card">
            <div class="vtb-showcase-top">
              <div>
                <h2 class="vtb-showcase-name" data-vtb="showcase-name">Mazda MX-5 (ND)</h2>
                <p class="vtb-showcase-blurb" data-vtb="showcase-blurb"></p>
              </div>
              <div class="vtb-rego vtb-rego-lg" data-vtb="showcase-rego">
                <span class="vtb-rego-main">VIC · M1ATA</span>
                <span class="vtb-rego-sub">THE EDUCATION STATE</span>
              </div>
            </div>

            <div class="vtb-canvas-wrap">
              <canvas class="vtb-turntable-canvas" data-vtb="turntable-canvas"></canvas>
              <span class="vtb-orbit-hint">↻ DRAG TO SPIN · PRESS [H] TO HONK</span>
            </div>

            <div class="vtb-paint-bar">
              <div class="vtb-paint-swatches" data-vtb="paint-swatches"></div>
              <button type="button" class="vtb-btn vtb-btn-wattle vtb-horn-btn" data-vtb="horn-btn">
                📣 HONK [H]
              </button>
            </div>
          </div>

          <!-- RIGHT COLUMN: Shed Dyno Performance Tuner -->
          <div class="vtb-card vtb-col">
            <div class="vtb-col-header">
              <span class="vtb-col-title">SHED DYNO</span>
              <span class="vtb-col-badge">PERFORMANCE</span>
            </div>
            <div class="vtb-dyno-body">
              <div class="vtb-tune-grid" data-vtb="tune-grid"></div>

              <div class="vtb-dyno-spec">
                <div class="vtb-dyno-spec-head">
                  <span class="vtb-dyno-nick" data-vtb="dyno-nick">Stock VicRoads RWC</span>
                  <span class="vtb-col-badge" data-vtb="dyno-badge">ALL-ROUNDER</span>
                </div>
                <p class="vtb-dyno-note" data-vtb="dyno-note"></p>
                <div class="vtb-chip-row" data-vtb="dyno-chips"></div>
              </div>

              <div class="vtb-stat-panel" data-vtb="stat-bars">
                ${this.buildStatRowHtml("speed", "TOP SPEED")}
                ${this.buildStatRowHtml("acceleration", "ACCEL")}
                ${this.buildStatRowHtml("handling", "HANDLING")}
                ${this.buildStatRowHtml("driftGrip", "DRIFT GRIP")}
                ${this.buildStatRowHtml("boostPower", "BOOST")}
              </div>

              <div class="vtb-cosmetic-note">Car &amp; paint are 100% cosmetic — Shed Dyno sets your physics.</div>
            </div>
          </div>
        </div>

        <!-- BOTTOM MULTIPLAYER PADDOCK STRIP -->
        <div class="vtb-paddock-bottom">
          <div class="vtb-card vtb-bottom-bar">
            <div class="vtb-slots-grid" data-vtb="paddock-slots"></div>

            <div class="vtb-action-dock">
              <div class="vtb-card vtb-qr-popover" data-vtb="qr-popover">
                <strong style="font-family:var(--vtb-font-display);font-size:15px;">SCAN TO JOIN ON WI-FI</strong>
                <div class="vtb-qr-box" data-vtb="qr-box"></div>
                <span class="vtb-hint-text" data-vtb="qr-url-label" style="text-align:center;word-break:break-all;"></span>
              </div>

              <div class="vtb-lan-row" data-vtb="lan-row" style="display:none;">
                <button type="button" class="vtb-lan-copy" data-vtb="lan-copy-btn" title="Click to copy LAN join URL">
                  <span class="vtb-lan-url-text" data-vtb="lan-url-text"></span>
                  <span data-vtb="lan-copy-badge">📋 COPY</span>
                </button>
                <button type="button" class="vtb-btn vtb-btn-sm vtb-btn-wattle" data-vtb="qr-toggle-btn">QR</button>
              </div>

              <div class="vtb-cta-row">
                <button type="button" class="vtb-btn vtb-ready-btn" data-vtb="ready-btn" style="display:none;">
                  READY UP
                </button>
                <button type="button" class="vtb-btn vtb-btn-green vtb-clutch-btn" data-vtb="clutch-btn">
                  DROP THE CLUTCH!
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 5. POST-RACE PODIUM OVERLAY -->
      <section class="vtb-screen vtb-scrim-modal" id="vtb-screen-podium">
        <div class="vtb-card vtb-podium-modal">
          <div class="vtb-newspaper-masthead">
            <div class="vtb-masthead-kicker" data-vtb="mail-edition">WODONGA · VIC 3690 · SPECIAL RACING EDITION</div>
            <div class="vtb-masthead-title">THE BORDER MAIL</div>
            <div class="vtb-newspaper-headline" data-vtb="mail-headline"></div>
            <div class="vtb-newspaper-subhead" data-vtb="mail-subhead"></div>
          </div>

          <div class="vtb-podium-hero">
            <div>
              <h2 class="vtb-podium-title" data-vtb="podium-title">KING OF 3690</h2>
              <p class="vtb-podium-sub" data-vtb="podium-sub"></p>
            </div>
            <div class="vtb-podium-ribbon" data-vtb="podium-ribbon">1ST PLACE</div>
          </div>

          <div class="vtb-results-list" data-vtb="podium-results"></div>

          <footer class="vtb-podium-footer">
            <button type="button" class="vtb-btn" data-vtb="podium-main-menu">← MAIN MENU</button>
            <button type="button" class="vtb-btn vtb-btn-green" data-vtb="podium-back-paddock" style="font-size:16px;padding:10px 22px;">
              BACK TO PADDOCK ↻
            </button>
          </footer>
        </div>
      </section>
    `;

    this.toastEl = this.q("[data-vtb='toast']");
    this.toastTextEl = this.q("[data-vtb='toast-text']");
    this.screens = {
      title: this.q("#vtb-screen-title"),
      map_picker: this.q("#vtb-screen-map"),
      join_lan: this.q("#vtb-screen-join"),
      paddock: this.q("#vtb-screen-paddock"),
      podium: this.q("#vtb-screen-podium"),
    };
    this.turntableCanvas = this.q<HTMLCanvasElement>("[data-vtb='turntable-canvas']");

    this.buildStaticMapCards();
    this.buildStaticCarRoster();
    this.buildStaticTuneGrid();
    this.wireEvents();
  }

  private buildStatRowHtml(statKey: string, label: string): string {
    const segs = [1, 2, 3, 4, 5]
      .map((i) => `<span class="vtb-seg" data-seg="${i}"></span>`)
      .join("");
    return `
      <div class="vtb-stat-row" data-stat="${statKey}">
        <span class="vtb-stat-label">${label}</span>
        <div class="vtb-stat-segs">${segs}</div>
        <span class="vtb-stat-num" data-stat-val>3/5</span>
      </div>
    `;
  }

  private buildStaticMapCards(): void {
    const host = this.q("[data-vtb='map-cards']");
    host.innerHTML = WODONGA_MAP_CARDS.map((card) => {
      const surfaceSegments = card.surfaceMix
        .map(
          (s) =>
            `<div style="width:${s.pct}%;background:${s.color};" title="${escapeHtml(s.label)} ${s.pct}%"></div>`
        )
        .join("");
      const surfaceLegend = card.surfaceMix
        .map(
          (s) =>
            `<span><i class="vtb-surface-dot" style="background:${s.color}"></i>${escapeHtml(s.label)} ${s.pct}%</span>`
        )
        .join("");
      const callouts = card.callouts
        .map(
          (c) => `
          <span class="vtb-callout-chip ${c.kind}">
            <span class="vtb-diamond-icon"><span>${c.icon}</span></span>
            <span>${escapeHtml(c.label)}</span>
          </span>`
        )
        .join("");

      return `
        <button type="button" class="vtb-map-card" data-map-id="${card.id}">
          <div class="vtb-map-head">
            <div>
              <h3 class="vtb-map-title">${escapeHtml(card.title)}</h3>
              <div class="vtb-map-sub">${escapeHtml(card.subtitle)}</div>
            </div>
            <span class="vtb-route-pill">${escapeHtml(card.routeCode)} · ${escapeHtml(card.lengthLabel)}</span>
          </div>
          <div class="vtb-minimap-frame">${card.minimapSvg}</div>
          <div class="vtb-surface-mix">
            <div class="vtb-surface-bar">${surfaceSegments}</div>
            <div class="vtb-surface-legend">${surfaceLegend}</div>
          </div>
          <div class="vtb-callout-row">${callouts}</div>
          <p class="vtb-map-flavour">${escapeHtml(card.flavourNote)}</p>
        </button>
      `;
    }).join("");
  }

  private buildStaticCarRoster(): void {
    const list = this.q("[data-vtb='car-roster']");
    list.innerHTML = CAR_CATALOG.map((car) => {
      const meta = getWodongaCarMeta(car.id);
      const defColor = getCarColor(car, car.defaultColorId);
      return `
        <button type="button" class="vtb-car-row" data-car-id="${escapeHtml(car.id)}">
          <span class="vtb-car-row-left">
            <span class="vtb-swatch-dot" data-car-dot="${escapeHtml(car.id)}" style="background:${defColor.bodyHex}"></span>
            <span class="vtb-car-row-info">
              <span class="vtb-car-row-name">${escapeHtml(meta.shortName)}</span>
              <span class="vtb-car-row-tag">${escapeHtml(meta.chassisTag)}</span>
            </span>
          </span>
          <span class="vtb-rego"><span class="vtb-rego-vic">VIC</span>${escapeHtml(meta.rego)}</span>
        </button>
      `;
    }).join("");
  }

  private buildStaticTuneGrid(): void {
    const grid = this.q("[data-vtb='tune-grid']");
    grid.innerHTML = TUNING_PRESETS.map((preset) => {
      const meta = getWodongaTuningMeta(preset.id);
      return `
        <button type="button" class="vtb-tune-btn" data-tune-id="${preset.id}">
          <span class="vtb-tune-name">${escapeHtml(preset.label)}</span>
          <span class="vtb-tune-nick">${escapeHtml(meta.nickname)}</span>
        </button>
      `;
    }).join("");
  }

  // -------------------------------------------------------------------------
  // Event Wiring
  // -------------------------------------------------------------------------

  private wireEvents(): void {
    // Toast dismiss
    this.q("[data-vtb='toast-close']").addEventListener("click", () => {
      this.setError(null);
    });

    // M31 5-click Heatwave Easter Egg (all M31 shields across screens)
    this.root.querySelectorAll<HTMLButtonElement>("[data-vtb='m31-btn']").forEach((btn) => {
      btn.addEventListener("click", () => this.handleM31Click());
    });

    // Title Driver Name input
    const titleNameInput = this.q<HTMLInputElement>("[data-vtb='title-name-input']");
    titleNameInput.addEventListener("input", () => {
      this.updateDriverName(titleNameInput.value);
    });

    // Title Mode Buttons
    this.q("[data-vtb='mode-solo']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.pendingMode = "solo";
      this.showScreen("map_picker");
    });

    this.q("[data-vtb='mode-host']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.pendingMode = "host";
      this.showScreen("map_picker");
    });

    this.q("[data-vtb='mode-join']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.pendingMode = "join";
      this.showScreen("join_lan");
    });

    this.q("[data-vtb='mode-explorer']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.pendingMode = "explorer";
      this.showScreen("map_picker");
    });

    // Map Picker events
    this.q("[data-vtb='map-back']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.showScreen("title");
    });

    this.root.querySelectorAll<HTMLButtonElement>("[data-map-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const trackId = toPlayableTrackId(btn.dataset.mapId);
        this.callbacks.onPlayClick();
        this.selectedTrackId = trackId;
        const catalogEntry = TRACK_CATALOG.find((t) => t.id === trackId);
        if (catalogEntry) {
          this.selectedLaps = catalogEntry.defaultLaps;
        }
        this.lastPreviewedTrackId = trackId;
        this.callbacks.onPreviewTrack(trackId);
        this.renderMapPickerDynamic();
      });
    });

    this.q("[data-vtb='map-laps-dec']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.selectedLaps = clamp(this.selectedLaps - 1, GAME_CONFIG.MIN_LAPS, GAME_CONFIG.MAX_LAPS);
      this.renderMapPickerDynamic();
    });
    this.q("[data-vtb='map-laps-inc']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.selectedLaps = clamp(this.selectedLaps + 1, GAME_CONFIG.MIN_LAPS, GAME_CONFIG.MAX_LAPS);
      this.renderMapPickerDynamic();
    });
    this.q("[data-vtb='map-bots-dec']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.selectedBotCount = clamp(this.selectedBotCount - 1, 0, GAME_CONFIG.MAX_PLAYERS - 1);
      this.renderMapPickerDynamic();
    });
    this.q("[data-vtb='map-bots-inc']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.selectedBotCount = clamp(this.selectedBotCount + 1, 0, GAME_CONFIG.MAX_PLAYERS - 1);
      this.renderMapPickerDynamic();
    });

    this.q("[data-vtb='map-confirm']").addEventListener("click", () => {
      void this.confirmMapAndLaunchMode();
    });

    // Join LAN events
    const joinNameInput = this.q<HTMLInputElement>("[data-vtb='join-name-input']");
    joinNameInput.addEventListener("input", () => {
      this.updateDriverName(joinNameInput.value);
    });

    this.q("[data-vtb='join-back']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.showScreen("title");
    });
    this.q("[data-vtb='join-cancel']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.showScreen("title");
    });
    this.q("[data-vtb='join-submit']").addEventListener("click", () => {
      void this.submitJoinLan();
    });
    this.q<HTMLFormElement>("[data-vtb='join-form']").addEventListener("submit", (e) => {
      e.preventDefault();
      void this.submitJoinLan();
    });

    // Paddock header events
    this.q("[data-vtb='paddock-leave']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.leaveCurrentSession();
    });

    this.root
      .querySelectorAll<HTMLButtonElement>("[data-vtb='paddock-track-switch'] [data-track]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!this.session?.isHost) return;
          const trackId = toPlayableTrackId(btn.dataset.track);
          this.callbacks.onPlayClick();
          this.selectedTrackId = trackId;
          this.session.updateHostSettings({ trackId });
          this.lastPreviewedTrackId = trackId;
          this.callbacks.onPreviewTrack(trackId);
          this.renderPaddockDynamic();
        });
      });

    this.q("[data-vtb='paddock-laps-dec']").addEventListener("click", () => {
      if (!this.session?.isHost) return;
      this.callbacks.onPlayClick();
      const next = clamp(this.selectedLaps - 1, GAME_CONFIG.MIN_LAPS, GAME_CONFIG.MAX_LAPS);
      this.selectedLaps = next;
      this.session.updateHostSettings({ laps: next });
      this.renderPaddockDynamic();
    });
    this.q("[data-vtb='paddock-laps-inc']").addEventListener("click", () => {
      if (!this.session?.isHost) return;
      this.callbacks.onPlayClick();
      const next = clamp(this.selectedLaps + 1, GAME_CONFIG.MIN_LAPS, GAME_CONFIG.MAX_LAPS);
      this.selectedLaps = next;
      this.session.updateHostSettings({ laps: next });
      this.renderPaddockDynamic();
    });
    this.q("[data-vtb='paddock-bots-dec']").addEventListener("click", () => {
      if (!this.session?.isHost || this.session.mode === "explorer") return;
      this.callbacks.onPlayClick();
      const next = clamp(this.selectedBotCount - 1, 0, GAME_CONFIG.MAX_PLAYERS - 1);
      this.selectedBotCount = next;
      this.session.updateHostSettings({ botCount: next });
      this.renderPaddockDynamic();
    });
    this.q("[data-vtb='paddock-bots-inc']").addEventListener("click", () => {
      if (!this.session?.isHost || this.session.mode === "explorer") return;
      this.callbacks.onPlayClick();
      const next = clamp(this.selectedBotCount + 1, 0, GAME_CONFIG.MAX_PLAYERS - 1);
      this.selectedBotCount = next;
      this.session.updateHostSettings({ botCount: next });
      this.renderPaddockDynamic();
    });

    // 7-Car Roster selection
    this.root.querySelectorAll<HTMLButtonElement>("[data-car-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const carId = btn.dataset.carId as CarId;
        this.selectCar(carId);
      });
    });

    // Horn button
    this.q("[data-vtb='horn-btn']").addEventListener("click", () => {
      this.triggerHorn();
    });

    // Shed Dyno Tuning selection
    this.root.querySelectorAll<HTMLButtonElement>("[data-tune-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tuningId = btn.dataset.tuneId as TuningPresetId;
        this.selectTuning(tuningId);
      });
    });

    // LAN URL Copy & QR Popover
    this.q("[data-vtb='lan-copy-btn']").addEventListener("click", () => {
      void this.copyLanUrl();
    });
    this.q("[data-vtb='qr-toggle-btn']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.qrOpen = !this.qrOpen;
      this.q("[data-vtb='qr-popover']").classList.toggle("open", this.qrOpen);
    });

    // Ready Toggle & Drop The Clutch!
    this.q("[data-vtb='ready-btn']").addEventListener("click", () => {
      if (!this.session) return;
      this.callbacks.onPlayClick();
      const me = this.getLocalLobbyPlayer();
      const nextReady = !(me?.ready ?? false);
      this.session.updateLobby({ ready: nextReady });
      this.renderPaddockDynamic();
    });

    this.q("[data-vtb='clutch-btn']").addEventListener("click", () => {
      if (!this.session || !this.canStartRace()) return;
      this.callbacks.onPlayClick();
      this.session.startRace();
    });

    // Podium Footer buttons
    this.q("[data-vtb='podium-main-menu']").addEventListener("click", () => {
      this.callbacks.onPlayClick();
      this.leaveCurrentSession();
    });

    this.q("[data-vtb='podium-back-paddock']").addEventListener("click", () => {
      if (!this.session || !this.session.isHost) return;
      this.callbacks.onPlayClick();
      this.session.returnToLobby();
      this.showScreen("paddock");
    });
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.screen === "hidden") return;

    const target = e.target as HTMLElement | null;
    const isInput =
      target?.tagName === "INPUT" ||
      target?.tagName === "TEXTAREA" ||
      target?.isContentEditable;

    if (e.key === "Escape") {
      if (isInput && target) {
        target.blur();
        return;
      }
      if (this.qrOpen) {
        this.qrOpen = false;
        this.q("[data-vtb='qr-popover']").classList.remove("open");
        return;
      }
      if (this.screen === "map_picker" || this.screen === "join_lan") {
        this.callbacks.onPlayClick();
        this.showScreen("title");
      } else if (this.screen === "paddock") {
        this.callbacks.onPlayClick();
        this.leaveCurrentSession();
      }
      return;
    }

    if (!isInput && this.screen === "paddock" && (e.key === "h" || e.key === "H")) {
      e.preventDefault();
      this.triggerHorn();
    }
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------

  private updateDriverName(raw: string): void {
    const cleaned = raw.slice(0, 24);
    this.playerName = cleaned.trim() || "Wodonga Driver";
    writeStorage(STORAGE_NAME_KEY, this.playerName);

    const titleInput = this.q<HTMLInputElement>("[data-vtb='title-name-input']");
    if (titleInput.value !== cleaned) titleInput.value = cleaned;
    const joinInput = this.q<HTMLInputElement>("[data-vtb='join-name-input']");
    if (joinInput.value !== cleaned) joinInput.value = cleaned;

    const showNsw = isAlburyVisitorName(cleaned);
    this.q("[data-vtb='title-nsw']").style.display = showNsw ? "inline-flex" : "none";
    this.q("[data-vtb='join-nsw']").style.display = showNsw ? "inline-flex" : "none";
  }

  private handleM31Click(): void {
    this.callbacks.onPlayClick();
    this.m31Clicks += 1;
    if (this.m31Clicks >= 5) {
      this.m31Clicks = 0;
      this.heatwaveMode = !this.heatwaveMode;
      this.callbacks.onPlayHorn(this.selectedCarId);
      if (this.screen === "paddock") {
        this.turntable?.triggerHornBounce();
      }
      this.syncWeatherAndM31();
    }
  }

  private syncWeatherAndM31(): void {
    const label = this.heatwaveMode ? M31_HEATWAVE_WEATHER : M31_NORMAL_WEATHER;
    this.root.querySelectorAll<HTMLElement>("[data-vtb='weather-pill']").forEach((el) => {
      el.textContent = label;
      el.classList.toggle("heatwave", this.heatwaveMode);
    });
    this.root.querySelectorAll<HTMLElement>("[data-vtb='m31-btn']").forEach((el) => {
      el.classList.toggle("heatwave", this.heatwaveMode);
    });
  }

  private async confirmMapAndLaunchMode(): Promise<void> {
    if (this.isStartingMode) return;
    this.callbacks.onPlayClick();
    this.setError(null);
    this.isStartingMode = true;

    const confirmBtn = this.q<HTMLButtonElement>("[data-vtb='map-confirm']");
    const prevText = confirmBtn.textContent ?? "HEAD TO PADDOCK →";
    confirmBtn.disabled = true;

    try {
      let joinUrl: string | undefined;

      if (this.pendingMode === "host") {
        const bridge = getDesktopBridge();
        if (bridge?.startHostServer) {
          confirmBtn.textContent = "STARTING LOCAL SERVER...";
          this.desktopHostInfo = await bridge.startHostServer();
          if (this.desktopHostInfo?.lanUrl) {
            joinUrl = normalizeLanWsUrl(this.desktopHostInfo.lanUrl);
          } else if (this.desktopHostInfo?.port) {
            joinUrl = `ws://127.0.0.1:${this.desktopHostInfo.port}/ws`;
          }
        } else {
          confirmBtn.textContent = "CONNECTING TO HOST...";
        }
      } else {
        confirmBtn.textContent = "LOADING PADDOCK...";
      }

      await this.callbacks.onSelectMode(this.pendingMode, {
        joinUrl,
        playerName: this.playerName,
        trackId: this.selectedTrackId,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not start race session.";
      this.handleSessionError(msg);
    } finally {
      this.isStartingMode = false;
      confirmBtn.disabled = false;
      confirmBtn.textContent = prevText;
    }
  }

  private async submitJoinLan(): Promise<void> {
    if (this.isStartingMode) return;
    this.callbacks.onPlayClick();
    this.setError(null);

    const urlInput = this.q<HTMLInputElement>("[data-vtb='join-url-input']");
    const rawHost = urlInput.value.trim();
    let normalized: string;
    try {
      normalized = normalizeLanWsUrl(rawHost);
    } catch {
      this.setError("Invalid host address — try an IP like 192.168.1.42:3000 or a .local name.");
      return;
    }

    if (rawHost) {
      this.recentHosts = saveRecentHost(rawHost);
    }

    this.isStartingMode = true;
    const btn = this.q<HTMLButtonElement>("[data-vtb='join-submit']");
    const prevText = btn.textContent ?? "CONNECT TO PADDOCK →";
    btn.disabled = true;
    btn.textContent = "CONNECTING...";

    try {
      await this.callbacks.onSelectMode("join", {
        joinUrl: normalized,
        playerName: this.playerName,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to connect to LAN host.";
      this.handleSessionError(msg);
    } finally {
      this.isStartingMode = false;
      btn.disabled = false;
      btn.textContent = prevText;
    }
  }

  private selectCar(carId: CarId): void {
    const car = getCarById(carId);
    const keepColor = car.colors.find((c) => c.id === this.selectedColorId);
    const colorId = keepColor ? keepColor.id : car.defaultColorId;

    this.callbacks.onPlayClick();
    this.selectedCarId = car.id;
    this.selectedColorId = colorId;
    writeStorage(STORAGE_CAR_KEY, car.id);
    writeStorage(STORAGE_COLOR_KEY, colorId);

    this.session?.updateLobby({ carId: car.id, colorId });
    this.turntable?.setCar(car.id, colorId);
    this.renderPaddockDynamic();
  }

  private selectColor(colorId: CarColorId): void {
    this.callbacks.onPlayClick();
    this.selectedColorId = colorId;
    writeStorage(STORAGE_COLOR_KEY, colorId);

    this.session?.updateLobby({ colorId });
    this.turntable?.setCar(this.selectedCarId, colorId);
    this.renderPaddockDynamic();
  }

  private selectTuning(tuningId: TuningPresetId): void {
    this.callbacks.onPlayClick();
    this.selectedTuningId = tuningId;
    writeStorage(STORAGE_TUNING_KEY, tuningId);

    this.session?.updateLobby({ tuningId });
    this.renderPaddockDynamic();
  }

  private triggerHorn(): void {
    this.callbacks.onPlayHorn(this.selectedCarId);
    this.turntable?.triggerHornBounce();
  }

  private leaveCurrentSession(): void {
    this.clearSessionListeners();
    this.session = null;
    this.qrOpen = false;
    this.callbacks.onLeaveSession();
    this.showScreen("title");
  }

  private getLanShareUrl(): string | null {
    const lobby = this.session?.lobby;
    if (lobby?.lanUrl) return lobby.lanUrl;
    if (lobby?.mdnsUrl) return lobby.mdnsUrl;
    if (this.desktopHostInfo?.lanUrl) return this.desktopHostInfo.lanUrl;
    if (this.desktopHostInfo?.mdnsUrl) return this.desktopHostInfo.mdnsUrl;
    if (this.session && (this.session.mode === "host" || this.session.mode === "join")) {
      if (typeof window !== "undefined" && window.location.origin) {
        return window.location.origin;
      }
    }
    return null;
  }

  private async copyLanUrl(): Promise<void> {
    const url = this.getLanShareUrl();
    if (!url) return;
    this.callbacks.onPlayClick();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Fallback silent
    }
    this.lanCopied = true;
    this.renderPaddockLanDock();
    if (this.lanCopiedTimer !== null) window.clearTimeout(this.lanCopiedTimer);
    this.lanCopiedTimer = window.setTimeout(() => {
      this.lanCopied = false;
      this.renderPaddockLanDock();
    }, 2200);
  }

  private canStartRace(): boolean {
    if (!this.session) return false;
    if (this.session.mode === "solo" || this.session.mode === "explorer") return true;
    if (!this.session.isHost) return false;
    const humans = this.session.lobby.players.filter((p) => !p.isBot && p.connected);
    if (humans.length === 0) return false;
    return humans.every((p) => p.ready);
  }

  private countUnreadyHumans(): number {
    if (!this.session) return 0;
    return this.session.lobby.players.filter((p) => !p.isBot && p.connected && !p.ready).length;
  }

  // -------------------------------------------------------------------------
  // Dynamic Screen Renderers (In-Place Patching)
  // -------------------------------------------------------------------------

  private renderTitleDynamic(): void {
    const bridge = getDesktopBridge();
    const hostTitle = this.q("[data-vtb='host-btn-title']");
    const hostDesc = this.q("[data-vtb='host-btn-desc']");
    if (bridge?.startHostServer) {
      hostTitle.textContent = this.desktopHostInfo?.running
        ? "📡 HOST LAN RACE (SERVER LIVE)"
        : "📡 START LOCAL SERVER & HOST";
      hostDesc.textContent = this.desktopHostInfo?.lanUrl
        ? `Ready on ${this.desktopHostInfo.lanUrl}`
        : "One-click embedded LAN host for 2–8 mates on Wi-Fi";
    } else {
      hostTitle.textContent = "📡 HOST LAN RACE";
      hostDesc.textContent = "Open a 2–8 player Wi-Fi paddock with QR & join link";
    }

    const showNsw = isAlburyVisitorName(this.playerName);
    this.q("[data-vtb='title-nsw']").style.display = showNsw ? "inline-flex" : "none";
    this.syncWeatherAndM31();
  }

  private renderMapPickerDynamic(): void {
    const modeLabels: Record<SessionMode, string> = {
      solo: "SOLO GRAND PRIX",
      host: "HOST LAN RACE",
      join: "JOIN LAN RACE",
      explorer: "PARK EXPLORER",
    };
    this.q("[data-vtb='map-mode-pill']").textContent = modeLabels[this.pendingMode];

    this.root.querySelectorAll<HTMLButtonElement>("[data-map-id]").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.mapId === this.selectedTrackId);
    });

    const isExplorer = this.pendingMode === "explorer";
    this.q("[data-vtb='map-laps-wrap']").style.display = isExplorer ? "none" : "inline-flex";
    this.q("[data-vtb='map-bots-wrap']").style.display = isExplorer ? "none" : "inline-flex";
    this.q("[data-vtb='map-laps-val']").textContent = String(this.selectedLaps);
    this.q("[data-vtb='map-bots-val']").textContent = String(this.selectedBotCount);

    const confirmBtn = this.q("[data-vtb='map-confirm']");
    const bridge = getDesktopBridge();
    if (this.pendingMode === "host" && bridge?.startHostServer && !this.desktopHostInfo?.running) {
      confirmBtn.textContent = "START SERVER & OPEN PADDOCK →";
    } else if (isExplorer) {
      confirmBtn.textContent = "PICK CAR & EXPLORE →";
    } else {
      confirmBtn.textContent = "HEAD TO PADDOCK →";
    }
  }

  private renderJoinDynamic(): void {
    const showNsw = isAlburyVisitorName(this.playerName);
    this.q("[data-vtb='join-nsw']").style.display = showNsw ? "inline-flex" : "none";

    const urlInput = this.q<HTMLInputElement>("[data-vtb='join-url-input']");
    if (!urlInput.value && this.recentHosts.length > 0) {
      urlInput.value = this.recentHosts[0];
    }

    const wrap = this.q("[data-vtb='join-recent-wrap']");
    const list = this.q("[data-vtb='join-recent-list']");
    if (this.recentHosts.length === 0) {
      wrap.style.display = "none";
      list.innerHTML = "";
      return;
    }

    wrap.style.display = "flex";
    list.innerHTML = this.recentHosts
      .map(
        (u) =>
          `<button type="button" class="vtb-recent-chip" data-recent-url="${escapeHtml(u)}">${escapeHtml(u)}</button>`
      )
      .join("");

    list.querySelectorAll<HTMLButtonElement>("[data-recent-url]").forEach((chip) => {
      chip.addEventListener("click", () => {
        this.callbacks.onPlayClick();
        urlInput.value = chip.dataset.recentUrl ?? "";
        urlInput.focus();
      });
    });
  }

  private ensureTurntable(): void {
    if (!this.turntable && this.turntableCanvas) {
      this.turntable = new CarTurntablePreview(this.turntableCanvas, {
        carId: this.selectedCarId,
        colorId: this.selectedColorId,
      });
    }
  }

  private renderPaddockDynamic(): void {
    const isHost = this.session?.isHost ?? true;
    const isExplorer = this.session?.mode === "explorer";
    const isLan = this.session?.mode === "host" || this.session?.mode === "join";

    // Header: Track switcher, Laps & Bots
    this.root
      .querySelectorAll<HTMLButtonElement>("[data-vtb='paddock-track-switch'] [data-track]")
      .forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.track === this.selectedTrackId);
        btn.disabled = !isHost;
      });

    this.q("[data-vtb='paddock-laps-wrap']").style.display = isExplorer ? "none" : "inline-flex";
    this.q("[data-vtb='paddock-bots-wrap']").style.display = isExplorer ? "none" : "inline-flex";
    this.q("[data-vtb='paddock-laps-val']").textContent = String(this.selectedLaps);
    this.q("[data-vtb='paddock-bots-val']").textContent = String(this.selectedBotCount);

    for (const sel of [
      "[data-vtb='paddock-laps-dec']",
      "[data-vtb='paddock-laps-inc']",
      "[data-vtb='paddock-bots-dec']",
      "[data-vtb='paddock-bots-inc']",
    ]) {
      this.q<HTMLButtonElement>(sel).disabled = !isHost;
    }

    const rttEl = this.q("[data-vtb='paddock-rtt']");
    if (isLan && this.session) {
      rttEl.style.display = "inline-flex";
      rttEl.textContent = this.session.connected
        ? `LAN · ${Math.round(this.session.rttMs)}ms`
        : "LAN · RECONNECTING";
    } else {
      rttEl.style.display = "none";
    }

    // Left Column: 7-Car Roster active state
    this.root.querySelectorAll<HTMLButtonElement>("[data-car-id]").forEach((btn) => {
      const id = btn.dataset.carId as CarId;
      const isSelected = id === this.selectedCarId;
      btn.classList.toggle("active", isSelected);
      if (isSelected) {
        const dot = btn.querySelector<HTMLElement>("[data-car-dot]");
        const activeColor = getCarColor(getCarById(id), this.selectedColorId);
        if (dot) dot.style.background = activeColor.bodyHex;
      }
    });

    // Center Column: Car Header, Rego Plate, Paint Swatches & Horn
    const carDef = getCarById(this.selectedCarId);
    const carMeta = getWodongaCarMeta(carDef.id);
    this.q("[data-vtb='showcase-name']").textContent = carDef.displayName;
    this.q("[data-vtb='showcase-blurb']").textContent = carMeta.blurb;
    this.q("[data-vtb='showcase-rego'] .vtb-rego-main").textContent = `VIC · ${carMeta.rego}`;
    this.q("[data-vtb='horn-btn']").textContent = `📣 ${carMeta.hornLabel.toUpperCase()} [H]`;

    const swatchWrap = this.q("[data-vtb='paint-swatches']");
    swatchWrap.innerHTML = carDef.colors
      .map((col) => {
        const label = getWodongaPaintLabel(carDef.id, col.id, col.label);
        const active = col.id === this.selectedColorId ? " active" : "";
        return `
          <button type="button" class="vtb-paint-btn${active}" data-color-id="${escapeHtml(col.id)}">
            <span class="vtb-paint-chip" style="background:${col.bodyHex}"></span>
            <span>${escapeHtml(label)}</span>
          </button>
        `;
      })
      .join("");

    swatchWrap.querySelectorAll<HTMLButtonElement>("[data-color-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const colorId = btn.dataset.colorId as CarColorId;
        this.selectColor(colorId);
      });
    });

    // Right Column: Shed Dyno Tuning & Animated 5-Segment Stat Bars
    const preset = getTuningPreset(this.selectedTuningId);
    const tuneMeta = getWodongaTuningMeta(preset.id);

    this.root.querySelectorAll<HTMLButtonElement>("[data-tune-id]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tuneId === preset.id);
    });

    this.q("[data-vtb='dyno-nick']").textContent = tuneMeta.nickname;
    this.q("[data-vtb='dyno-badge']").textContent = tuneMeta.badge;
    this.q("[data-vtb='dyno-note']").textContent = tuneMeta.dynoNote;
    this.q("[data-vtb='dyno-chips']").innerHTML = tuneMeta.surfaceChips
      .map((chip) => `<span class="vtb-affinity-chip">${escapeHtml(chip)}</span>`)
      .join("");

    this.updateStatBar("speed", preset.bars.speed);
    this.updateStatBar("acceleration", preset.bars.acceleration);
    this.updateStatBar("handling", preset.bars.handling);
    this.updateStatBar("driftGrip", tuneMeta.extraBars.driftGrip);
    this.updateStatBar("boostPower", tuneMeta.extraBars.boostPower);

    // Bottom Strip: 8-Slot Multiplayer Paddock Strip & Action Dock
    this.renderPaddockSlots();
    this.renderPaddockLanDock();
    this.syncWeatherAndM31();
  }

  private updateStatBar(statKey: string, value: number): void {
    const row = this.root.querySelector<HTMLElement>(`[data-stat='${statKey}']`);
    if (!row) return;
    const clamped = clamp(Math.round(value), 1, 5);
    const valEl = row.querySelector<HTMLElement>("[data-stat-val]");
    if (valEl) valEl.textContent = `${clamped}/5`;

    row.querySelectorAll<HTMLElement>(".vtb-seg").forEach((seg) => {
      const idx = Number(seg.dataset.seg ?? "0");
      const on = idx <= clamped;
      seg.classList.toggle("on", on);
      seg.classList.toggle("tier-high", on && clamped === 4);
      seg.classList.toggle("tier-max", on && clamped === 5);
    });
  }

  private renderPaddockSlots(): void {
    const grid = this.q("[data-vtb='paddock-slots']");
    const players = this.session?.lobby.players ?? [];
    const maxSlots = this.session?.lobby.maxPlayers ?? GAME_CONFIG.MAX_PLAYERS;
    const localId = this.session?.localPlayerId ?? "";
    const isExplorer = this.session?.mode === "explorer";

    const cells: string[] = [];
    for (let i = 0; i < maxSlots; i++) {
      const p = players[i];
      if (!p) {
        const emptyLabel = isExplorer
          ? i === 1
            ? "FREE-ROAM MODE"
            : "OPEN PARK"
          : `GRID SLOT ${i + 1} · OPEN`;
        cells.push(`<div class="vtb-slot empty">${emptyLabel}</div>`);
        continue;
      }

      const carDef = getCarById(p.carId);
      const carMeta = getWodongaCarMeta(carDef.id);
      const color = getCarColor(carDef, p.colorId);
      const isMe = p.playerId === localId;
      const crown = p.isHost ? "👑 " : "";
      const nswTag = !p.isBot && isAlburyVisitorName(p.name)
        ? `<span class="vtb-nsw-badge" style="padding:1px 4px;font-size:8px;">NSW</span>`
        : "";

      let plateHtml: string;
      let statusHtml: string;
      if (p.isBot) {
        plateHtml = `<span class="vtb-plate vtb-plate-l" title="Local AI Bot">L</span>`;
        statusHtml = `<span class="vtb-slot-status">BOT</span>`;
      } else if (p.ready) {
        plateHtml = `<span class="vtb-plate vtb-plate-green" title="Ready">P</span>`;
        statusHtml = `<span class="vtb-slot-status ready">✓ READY</span>`;
      } else {
        plateHtml = `<span class="vtb-plate vtb-plate-red" title="Picking car & dyno">P</span>`;
        statusHtml = `<span class="vtb-slot-status picking">PICKING</span>`;
      }

      cells.push(`
        <div class="vtb-slot${isMe ? " me" : ""}">
          <div class="vtb-slot-left">
            <span class="vtb-swatch-dot" style="background:${color.bodyHex};width:13px;height:13px;"></span>
            <div class="vtb-slot-text">
              <div class="vtb-slot-name">${crown}${escapeHtml(p.name)} ${nswTag}</div>
              <div class="vtb-slot-sub">${escapeHtml(carMeta.rego)} · ${escapeHtml(carMeta.shortName)}</div>
            </div>
          </div>
          <div class="vtb-slot-right">
            ${statusHtml}
            ${plateHtml}
          </div>
        </div>
      `);
    }

    grid.innerHTML = cells.join("");
  }

  private renderPaddockLanDock(): void {
    const isLan = this.session?.mode === "host" || this.session?.mode === "join";
    const isHost = this.session?.isHost ?? true;
    const isExplorer = this.session?.mode === "explorer";

    const lanRow = this.q("[data-vtb='lan-row']");
    const shareUrl = this.getLanShareUrl();

    if (isLan && shareUrl) {
      lanRow.style.display = "flex";
      this.q("[data-vtb='lan-url-text']").textContent = shareUrl;
      this.q("[data-vtb='lan-copy-badge']").textContent = this.lanCopied ? "✓ COPIED!" : "📋 COPY";

      const qrSvg = this.session?.lobby.lanQrSvg ?? this.desktopHostInfo?.lanQrSvg;
      const qrBox = this.q("[data-vtb='qr-box']");
      const qrLabel = this.q("[data-vtb='qr-url-label']");
      qrLabel.textContent = shareUrl;
      if (qrSvg) {
        qrBox.innerHTML = qrSvg;
      } else {
        qrBox.innerHTML = `
          <div style="text-align:center;font-family:var(--vtb-font-mono);font-size:11px;font-weight:800;color:var(--asphalt-ink);padding:8px;">
            <div style="font-size:28px;margin-bottom:6px;">📡</div>
            OPEN ON MATE'S PHONE OR LAPTOP:<br/>
            <span style="color:var(--vic-rego-blue);">${escapeHtml(shareUrl)}</span>
          </div>
        `;
      }
    } else {
      lanRow.style.display = "none";
      this.qrOpen = false;
      this.q("[data-vtb='qr-popover']").classList.remove("open");
    }

    const readyBtn = this.q<HTMLButtonElement>("[data-vtb='ready-btn']");
    const clutchBtn = this.q<HTMLButtonElement>("[data-vtb='clutch-btn']");

    if (isLan) {
      const me = this.getLocalLobbyPlayer();
      const ready = Boolean(me?.ready);
      readyBtn.style.display = "inline-flex";
      readyBtn.classList.toggle("is-ready", ready);
      readyBtn.textContent = ready ? "✓ READY" : "READY UP";
    } else {
      readyBtn.style.display = "none";
    }

    if (isExplorer) {
      clutchBtn.disabled = false;
      clutchBtn.textContent = "EXPLORE PARK →";
    } else if (!isLan) {
      clutchBtn.disabled = false;
      clutchBtn.textContent = "DROP THE CLUTCH!";
    } else if (!isHost) {
      clutchBtn.disabled = true;
      clutchBtn.textContent = "WAITING FOR HOST...";
    } else {
      const unready = this.countUnreadyHumans();
      const canStart = this.canStartRace();
      clutchBtn.disabled = !canStart;
      clutchBtn.textContent = canStart
        ? "DROP THE CLUTCH!"
        : `WAITING ON ${unready} ${unready === 1 ? "MATE" : "MATES"}...`;
    }
  }

  private renderPodiumDynamic(): void {
    const results = this.lastResults;
    const trackId = this.selectedTrackId;
    const localId = this.session?.localPlayerId ?? "";
    const me = results.find((r) => r.playerId === localId) ?? results[0];
    const myPlace = me?.place ?? 1;

    const mail = buildBorderMailHeadline(results, trackId);
    const mapCard = getWodongaMapCard(trackId);
    this.q("[data-vtb='mail-edition']").textContent = `${mail.edition} · ${mapCard.title.toUpperCase()}`;
    this.q("[data-vtb='mail-headline']").textContent = mail.headline;
    this.q("[data-vtb='mail-subhead']").textContent = mail.subhead;

    const headline = getPodiumHeadline(myPlace, Math.max(1, results.length));
    this.q("[data-vtb='podium-title']").textContent = headline.title;
    this.q("[data-vtb='podium-sub']").textContent = headline.subtitle;
    this.q("[data-vtb='podium-ribbon']").textContent = headline.ribbon;

    const awards = assignPostRaceSuperlatives(results, trackId);
    const list = this.q("[data-vtb='podium-results']");

    list.innerHTML = results
      .map((r) => {
        const carDef = getCarById(r.carId);
        const carMeta = getWodongaCarMeta(carDef.id);
        const color = getCarColor(carDef, r.colorId);
        const tuneMeta = getWodongaTuningMeta(r.tuningId);
        const award = awards.get(r.playerId);
        const isMe = r.playerId === localId;
        const placeClass = r.place === 1 ? "p1" : r.place === 2 ? "p2" : r.place === 3 ? "p3" : "";
        const nswBadge = isAlburyVisitorName(r.name)
          ? `<span class="vtb-nsw-badge" style="font-size:8.5px;padding:1px 5px;width:fit-content;">${escapeHtml(ALBURY_VISITOR_TAG)}</span>`
          : "";

        return `
          <div class="vtb-result-row${isMe ? " me" : ""}">
            <div class="vtb-place-pill ${placeClass}">${escapeHtml(ordinal(r.place).toUpperCase())}</div>
            <div class="vtb-res-driver">
              <span class="vtb-res-name">${escapeHtml(r.name)}${isMe ? " (YOU)" : ""}</span>
              ${nswBadge}
            </div>
            <div class="vtb-res-car">
              <span class="vtb-swatch-dot" style="background:${color.bodyHex};width:13px;height:13px;"></span>
              <span class="vtb-rego"><span class="vtb-rego-vic">VIC</span>${escapeHtml(carMeta.rego)}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(carMeta.shortName)}</span>
              <span class="vtb-tune-pill" title="${escapeHtml(tuneMeta.nickname)}">${escapeHtml(getTuningPreset(r.tuningId).label)}</span>
            </div>
            <div class="vtb-res-award" title="${escapeHtml(tuneMeta.nickname)}">
              <span>${award?.icon ?? "🏆"}</span>
              <span>${escapeHtml(award?.label ?? tuneMeta.nickname)}</span>
            </div>
            <div class="vtb-res-time">${escapeHtml(formatRaceTime(r.finishTimeMs))}</div>
          </div>
        `;
      })
      .join("");

    const backBtn = this.q<HTMLButtonElement>("[data-vtb='podium-back-paddock']");
    const canReturn = this.session ? this.session.isHost : true;
    backBtn.disabled = !canReturn;
    backBtn.textContent = canReturn ? "BACK TO PADDOCK ↻" : "WAITING FOR HOST...";
  }

  private q<T extends HTMLElement = HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) {
      throw new Error(`MenuController missing required element: ${selector}`);
    }
    return el;
  }
}
