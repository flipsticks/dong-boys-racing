import { GAME_CONFIG, type ClientMessage, type ServerMessage } from "@dbr/shared";

const PLAYER_ID_STORAGE_KEY = "dbr_player_id";
const DEFAULT_PING_INTERVAL_MS = 2000;
const INITIAL_RECONNECT_DELAY_MS = 500;
const MAX_RECONNECT_DELAY_MS = 4000;
const MAX_RECONNECT_ATTEMPTS = 10;
const CLOCK_SAMPLE_WINDOW = 9;

export interface LanWsClientOptions {
  /** Ping interval in ms (default 2000). */
  pingIntervalMs?: number;
  /** Initial reconnect delay in ms (default 500). */
  initialReconnectDelayMs?: number;
  /** Maximum reconnect delay cap in ms (default 4000). */
  maxReconnectDelayMs?: number;
  /** Maximum consecutive reconnect attempts (default 10). */
  maxReconnectAttempts?: number;
}

export interface LanWsCloseInfo {
  code: number;
  reason: string;
  wasClean: boolean;
  willReconnect: boolean;
  attempt: number;
}

/**
 * Normalizes any user-entered LAN address or URL into a canonical `ws(s)://.../ws` endpoint.
 *
 * Supported inputs:
 *  - "" (empty)                -> current `window.location.host` (or localhost:3000 fallback)
 *  - "192.168.1.42"            -> "ws://192.168.1.42:3000/ws"
 *  - "192.168.1.42:3000"       -> "ws://192.168.1.42:3000/ws"
 *  - "joes-mac.local:3000"     -> "ws://joes-mac.local:3000/ws"
 *  - "joes-mac.local"          -> "ws://joes-mac.local:3000/ws"
 *  - "http://192.168.1.42:3000"-> "ws://192.168.1.42:3000/ws"
 *  - "https://host.example"    -> "wss://host.example/ws"
 *  - "ws://192.168.1.42:3000"  -> "ws://192.168.1.42:3000/ws"
 *  - "ws://192.168.1.42:3000/ws" -> "ws://192.168.1.42:3000/ws"
 */
export function normalizeLanWsUrl(input: string): string {
  const trimmed = input.trim();

  if (!trimmed) {
    if (typeof window !== "undefined" && window.location && window.location.host) {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      return `${proto}//${window.location.host}/ws`;
    }
    return `ws://127.0.0.1:${GAME_CONFIG.DEFAULT_SERVER_PORT}/ws`;
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  let url: URL;
  let wasHttpScheme = false;

  if (hasScheme) {
    url = new URL(trimmed);
    if (url.protocol === "http:") {
      url.protocol = "ws:";
      wasHttpScheme = true;
    } else if (url.protocol === "https:") {
      url.protocol = "wss:";
      wasHttpScheme = true;
    } else if (url.protocol !== "ws:" && url.protocol !== "wss:") {
      url.protocol = "ws:";
    }
  } else {
    url = new URL(`ws://${trimmed}`);
    if (!url.port) {
      url.port = String(GAME_CONFIG.DEFAULT_SERVER_PORT);
    }
  }

  if (wasHttpScheme) {
    url.pathname = "/ws";
    url.search = "";
    url.hash = "";
  } else if (!url.pathname || url.pathname === "/") {
    url.pathname = "/ws";
  }

  return url.toString();
}

export function getStoredPlayerId(): string | undefined {
  try {
    if (typeof sessionStorage === "undefined") return undefined;
    const value = sessionStorage.getItem(PLAYER_ID_STORAGE_KEY);
    return value && value.trim().length > 0 ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function setStoredPlayerId(playerId: string): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (playerId && playerId.trim().length > 0) {
      sessionStorage.setItem(PLAYER_ID_STORAGE_KEY, playerId.trim());
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

/**
 * Resilient LAN WebSocket client with:
 *  - URL normalization (`normalizeLanWsUrl`)
 *  - Exponential backoff auto-reconnect (0.5s -> 4s, up to 10 retries)
 *  - Tab-scoped `playerId` persistence in `sessionStorage("dbr_player_id")`
 *  - 2-second ping/pong RTT & median-filtered `serverClockOffsetMs` clock sync
 */
export class LanWsClient {
  private readonly pingIntervalMs: number;
  private readonly initialReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly maxReconnectAttempts: number;

  private ws: WebSocket | null = null;
  private targetUrl = "";
  private intentionalClose = false;
  private disposed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  private _playerId: string | undefined = getStoredPlayerId();
  private _rttMs = 0;
  private _serverClockOffsetMs = 0;
  private _hasClockSync = false;
  private readonly rttSamples: number[] = [];
  private readonly offsetSamples: number[] = [];

  private readonly messageListeners = new Set<(msg: ServerMessage) => void>();
  private readonly openListeners = new Set<() => void>();
  private readonly closeListeners = new Set<(info: LanWsCloseInfo) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();

  constructor(options?: LanWsClientOptions) {
    this.pingIntervalMs = options?.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS;
    this.initialReconnectDelayMs = options?.initialReconnectDelayMs ?? INITIAL_RECONNECT_DELAY_MS;
    this.maxReconnectDelayMs = options?.maxReconnectDelayMs ?? MAX_RECONNECT_DELAY_MS;
    this.maxReconnectAttempts = options?.maxReconnectAttempts ?? MAX_RECONNECT_ATTEMPTS;
  }

  get connected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  get url(): string {
    return this.targetUrl;
  }

  /** Tab-scoped playerId persisted in `sessionStorage("dbr_player_id")`. */
  get playerId(): string | undefined {
    return this._playerId;
  }

  /** Live smoothed round-trip time in milliseconds. */
  get rttMs(): number {
    return this._rttMs;
  }

  /**
   * Median-filtered offset such that `performance.now() + serverClockOffsetMs ≈ serverTimeMs`.
   */
  get serverClockOffsetMs(): number {
    return this._serverClockOffsetMs;
  }

  get hasClockSync(): boolean {
    return this._hasClockSync;
  }

  setPlayerId(id: string): void {
    this._playerId = id;
    setStoredPlayerId(id);
  }

  /**
   * Seeds `serverClockOffsetMs` from a snapshot timestamp before the first `pong` arrives.
   */
  observeServerTime(serverTimeMs: number): void {
    if (!this._hasClockSync) {
      this._serverClockOffsetMs = serverTimeMs - performance.now();
    }
  }

  connect(rawUrl: string): void {
    if (this.disposed) return;
    this.clearTimers();
    this.teardownSocket(true);

    this.targetUrl = normalizeLanWsUrl(rawUrl);
    this.intentionalClose = false;
    this.reconnectAttempts = 0;
    this.openSocket();
  }

  disconnect(): void {
    this.intentionalClose = true;
    this.clearTimers();
    this.teardownSocket(false);
  }

  dispose(): void {
    this.disposed = true;
    this.disconnect();
    this.messageListeners.clear();
    this.openListeners.clear();
    this.closeListeners.clear();
    this.errorListeners.clear();
  }

  send(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch (err) {
      this.emitError(`Failed to send WebSocket message: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  onMessage(cb: (msg: ServerMessage) => void): () => void {
    this.messageListeners.add(cb);
    return () => {
      this.messageListeners.delete(cb);
    };
  }

  onOpen(cb: () => void): () => void {
    this.openListeners.add(cb);
    return () => {
      this.openListeners.delete(cb);
    };
  }

  onClose(cb: (info: LanWsCloseInfo) => void): () => void {
    this.closeListeners.add(cb);
    return () => {
      this.closeListeners.delete(cb);
    };
  }

  onError(cb: (message: string) => void): () => void {
    this.errorListeners.add(cb);
    return () => {
      this.errorListeners.delete(cb);
    };
  }

  private openSocket(): void {
    if (this.disposed || this.intentionalClose) return;

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.targetUrl);
    } catch (err) {
      this.emitError(`Could not open WebSocket to ${this.targetUrl}: ${err instanceof Error ? err.message : String(err)}`);
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.addEventListener("open", () => {
      if (this.ws !== socket) return;
      this.reconnectAttempts = 0;
      this.startPingLoop();
      for (const cb of this.openListeners) {
        cb();
      }
    });

    socket.addEventListener("message", (event) => {
      if (this.ws !== socket) return;
      if (typeof event.data !== "string") return;

      let msg: ServerMessage;
      try {
        msg = JSON.parse(event.data) as ServerMessage;
      } catch {
        this.emitError("Received malformed JSON from server");
        return;
      }

      if (msg.type === "pong") {
        this.handlePong(msg.clientTimeMs, msg.serverTimeMs);
      } else if (msg.type === "welcome") {
        this.setPlayerId(msg.playerId);
      }

      for (const cb of this.messageListeners) {
        cb(msg);
      }
    });

    socket.addEventListener("error", () => {
      if (this.ws !== socket) return;
      this.emitError(`WebSocket connection error (${this.targetUrl})`);
    });

    socket.addEventListener("close", (event) => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.stopPingLoop();

      const willReconnect =
        !this.disposed &&
        !this.intentionalClose &&
        this.reconnectAttempts < this.maxReconnectAttempts;

      const info: LanWsCloseInfo = {
        code: event.code,
        reason: event.reason || "",
        wasClean: event.wasClean,
        willReconnect,
        attempt: this.reconnectAttempts,
      };

      for (const cb of this.closeListeners) {
        cb(info);
      }

      if (willReconnect) {
        this.scheduleReconnect();
      } else if (!this.disposed && !this.intentionalClose) {
        this.emitError(`Disconnected from ${this.targetUrl} after ${this.maxReconnectAttempts} reconnect attempts`);
      }
    });
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.intentionalClose) return;
    if (this.reconnectAttempts >= this.maxReconnectAttempts) return;
    if (this.reconnectTimer !== null) return;

    const delayMs = Math.min(
      this.maxReconnectDelayMs,
      this.initialReconnectDelayMs * Math.pow(2, this.reconnectAttempts)
    );
    this.reconnectAttempts += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delayMs);
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    // Fire an immediate ping on open so RTT & clock offset lock in right away
    this.sendPing();
    this.pingTimer = setInterval(() => {
      this.sendPing();
    }, this.pingIntervalMs);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendPing(): void {
    this.send({ type: "ping", clientTimeMs: performance.now() });
  }

  private handlePong(clientTimeMs: number, serverTimeMs: number): void {
    const now = performance.now();
    const rtt = Math.max(0, now - clientTimeMs);
    const estimatedServerNow = serverTimeMs + rtt * 0.5;
    const offset = estimatedServerNow - now;

    this.rttSamples.push(rtt);
    if (this.rttSamples.length > CLOCK_SAMPLE_WINDOW) {
      this.rttSamples.shift();
    }

    this.offsetSamples.push(offset);
    if (this.offsetSamples.length > CLOCK_SAMPLE_WINDOW) {
      this.offsetSamples.shift();
    }

    this._rttMs = Math.round(median(this.rttSamples));
    this._serverClockOffsetMs = median(this.offsetSamples);
    this._hasClockSync = true;
  }

  private clearTimers(): void {
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private teardownSocket(silent: boolean): void {
    const socket = this.ws;
    this.ws = null;
    if (!socket) return;
    try {
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close(1000, silent ? "reconnect" : "client_disconnect");
      }
    } catch {
      // Ignore close errors on already-closing sockets
    }
  }

  private emitError(message: string): void {
    for (const cb of this.errorListeners) {
      cb(message);
    }
  }
}
