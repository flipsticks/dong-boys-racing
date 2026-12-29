import fs from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { GAME_CONFIG, type ClientMessage, type RacePhase, type ServerMessage } from "@dbr/shared";
import { discoverLanInfo, type LanDiscoveryInfo } from "./lanDiscovery";
import { RaceRoom, type ClientConnection } from "./room";

export interface LanServerOptions {
  port?: number;
  host?: string;
  /** If true and `port` is busy (EADDRINUSE), automatically bind the next free port. */
  fallbackPort?: boolean;
  /** Directory containing built Vite client assets (defaults to `<repo>/client/dist`). */
  staticDir?: string;
  /** Fallback directory for `/audio/*` files (defaults to `<repo>/assets/audio`). */
  audioDir?: string;
  /** WebSocket upgrade path (defaults to `/ws`). */
  wsPath?: string;
}

export interface ServerInfoPayload {
  name: string;
  port: number;
  host: string;
  localUrl: string;
  lanUrl: string;
  primaryLanUrl: string;
  mdnsUrl: string;
  lanIps: string[];
  lanUrls: string[];
  qrSvg: string;
  wsPath: string;
  phase: RacePhase;
  playerCount: number;
  maxPlayers: number;
  trackId: string;
}

export interface LanServerHandle {
  port: number;
  host: string;
  localUrl: string;
  primaryLanUrl: string;
  mdnsUrl: string;
  lanIps: string[];
  lanUrls: string[];
  qrAscii: string;
  qrSvg: string;
  room: RaceRoom;
  getServerInfo(): ServerInfoPayload;
  close(): Promise<void>;
}

const HEARTBEAT_INTERVAL_MS = 10_000;
const HEARTBEAT_TIMEOUT_MS = 20_000;
const MAX_WS_PAYLOAD_BYTES = 64 * 1024;
const FALLBACK_PORT_SPAN = 20;

const MIME_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".webm": "video/webm",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".wasm": "application/wasm",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function rawDataToString(data: RawData): string {
  if (typeof data === "string") return data;
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  return Buffer.from(data).toString("utf8");
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? "application/octet-stream";
}

function resolveDefaultRepoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // Works from both `server/src/` and `server/dist/`
  return path.resolve(here, "..", "..");
}

function resolveSafeFilePath(baseDir: string, relativeUrlPath: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const stripped = relativeUrlPath.replace(/^\/+/, "");
  const target = path.resolve(resolvedBase, stripped);
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return target;
}

function isRegularFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function serveFile(req: IncomingMessage, res: ServerResponse, filePath: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const isImmutableAsset = filePath.includes(`${path.sep}assets${path.sep}`) && ext !== ".html";
  const cacheControl =
    ext === ".html"
      ? "no-cache"
      : isImmutableAsset
        ? "public, max-age=31536000, immutable"
        : "public, max-age=300";

  res.writeHead(200, {
    "Content-Type": getMimeType(filePath),
    "Content-Length": stat.size,
    "Cache-Control": cacheControl,
  });

  if (req.method === "HEAD") {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    }
    res.end("Internal Server Error");
  });
  stream.pipe(res);
}

async function listenWithFallback(
  server: http.Server,
  host: string,
  preferredPort: number,
  fallbackPort: boolean
): Promise<number> {
  const tryListen = (port: number): Promise<number> =>
    new Promise((resolve, reject) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.off("listening", onListening);
        reject(err);
      };
      const onListening = () => {
        server.off("error", onError);
        const addr = server.address();
        if (addr && typeof addr === "object") {
          resolve(addr.port);
        } else {
          resolve(port);
        }
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(port, host);
    });

  try {
    return await tryListen(preferredPort);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (!fallbackPort || code !== "EADDRINUSE") {
      throw err;
    }

    for (let offset = 1; offset <= FALLBACK_PORT_SPAN; offset++) {
      try {
        return await tryListen(preferredPort + offset);
      } catch (nextErr) {
        if ((nextErr as NodeJS.ErrnoException)?.code !== "EADDRINUSE") {
          throw nextErr;
        }
      }
    }

    // Last resort: OS-assigned ephemeral port
    return await tryListen(0);
  }
}

export async function startLanServer(options: LanServerOptions = {}): Promise<LanServerHandle> {
  const repoRoot = resolveDefaultRepoRoot();
  const host = options.host ?? "0.0.0.0";
  const preferredPort = options.port ?? GAME_CONFIG.DEFAULT_SERVER_PORT;
  const fallbackPort = options.fallbackPort ?? false;
  const staticDir = path.resolve(options.staticDir ?? path.join(repoRoot, "client", "dist"));
  const audioDir = path.resolve(options.audioDir ?? path.join(repoRoot, "assets", "audio"));
  const wsPath = options.wsPath ?? "/ws";

  const startedAtMs = Date.now();
  const room = new RaceRoom();
  let lanInfo: LanDiscoveryInfo | null = null;
  let boundPort = preferredPort;

  const getServerInfo = (): ServerInfoPayload => {
    const info = lanInfo;
    return {
      name: "Dong Boys Racing LAN Server",
      port: boundPort,
      host,
      localUrl: info?.localUrl ?? `http://localhost:${boundPort}`,
      lanUrl: info?.primaryLanUrl ?? `http://localhost:${boundPort}`,
      primaryLanUrl: info?.primaryLanUrl ?? `http://localhost:${boundPort}`,
      mdnsUrl: info?.mdnsUrl ?? `http://localhost:${boundPort}`,
      lanIps: info?.lanIps ?? [],
      lanUrls: info?.lanUrls ?? [],
      qrSvg: info?.qrSvg ?? "",
      wsPath,
      phase: room.getPhase(),
      playerCount: room.getConnectedHumanCount(),
      maxPlayers: GAME_CONFIG.MAX_PLAYERS,
      trackId: room.getTrackId(),
    };
  };

  const httpServer = http.createServer((req, res) => {
    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      res.end();
      return;
    }

    let pathname: string;
    try {
      const parsedUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      pathname = decodeURIComponent(parsedUrl.pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return;
    }

    if (pathname === "/health") {
      sendJson(res, 200, {
        ok: true,
        phase: room.getPhase(),
        players: room.getConnectedHumanCount(),
        uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
      });
      return;
    }

    if (pathname === "/api/server-info") {
      sendJson(res, 200, getServerInfo());
      return;
    }

    // Serve `/audio/*` from staticDir first, falling back to repo `assets/audio/`
    if (pathname.startsWith("/audio/")) {
      const relAudio = pathname.slice("/audio/".length);
      const inStatic = resolveSafeFilePath(path.join(staticDir, "audio"), relAudio);
      if (inStatic && isRegularFile(inStatic)) {
        serveFile(req, res, inStatic);
        return;
      }
      const inAudioDir = resolveSafeFilePath(audioDir, relAudio);
      if (!inAudioDir) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
        return;
      }
      if (isRegularFile(inAudioDir)) {
        serveFile(req, res, inAudioDir);
        return;
      }
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    // Serve built client static files from `staticDir`
    const relPath = pathname === "/" ? "index.html" : pathname;
    const candidate = resolveSafeFilePath(staticDir, relPath);
    if (!candidate) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    if (isRegularFile(candidate)) {
      serveFile(req, res, candidate);
      return;
    }

    // SPA fallback for extensionless routes when index.html exists
    const indexHtml = path.join(staticDir, "index.html");
    if (!path.extname(pathname) && isRegularFile(indexHtml)) {
      serveFile(req, res, indexHtml);
      return;
    }

    if (pathname === "/" && !isRegularFile(indexHtml)) {
      const html = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Dong Boys Racing LAN Server</title></head>
  <body style="font-family:system-ui,sans-serif;padding:2rem;max-width:640px;margin:auto;">
    <h1>Dong Boys Racing LAN Server</h1>
    <p>The authoritative WebSocket server is running on <code>${wsPath}</code>, but built client assets were not found in <code>${staticDir}</code>.</p>
    <p>Run <code>npm run build:client</code> or connect via the Vite dev server.</p>
  </body>
</html>`;
      res.writeHead(503, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  const lastSeenBySocket = new Map<WebSocket, number>();

  httpServer.on("upgrade", (req, socket, head) => {
    let pathname = "";
    try {
      pathname = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`).pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== wsPath) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws: WebSocket) => {
    lastSeenBySocket.set(ws, Date.now());

    const conn: ClientConnection = {
      send(msg: ServerMessage): void {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      },
      close(code?: number, reason?: string): void {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(code, reason);
        }
      },
    };

    ws.on("pong", () => {
      lastSeenBySocket.set(ws, Date.now());
    });

    ws.on("message", (rawData: RawData) => {
      lastSeenBySocket.set(ws, Date.now());

      let parsed: unknown;
      try {
        const text = rawDataToString(rawData);
        parsed = JSON.parse(text);
      } catch {
        conn.send({ type: "error", message: "Invalid JSON message." });
        return;
      }

      if (!parsed || typeof parsed !== "object" || typeof (parsed as { type?: unknown }).type !== "string") {
        conn.send({ type: "error", message: "Malformed message envelope." });
        return;
      }

      room.handleMessage(conn, parsed as ClientMessage);
    });

    ws.on("close", () => {
      lastSeenBySocket.delete(ws);
      room.handleDisconnect(conn);
    });

    ws.on("error", () => {
      lastSeenBySocket.delete(ws);
      room.handleDisconnect(conn);
    });
  });

  // WebSocket heartbeat: ping every 10s, terminate sockets dead for >20s
  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const ws of wss.clients) {
      const lastSeen = lastSeenBySocket.get(ws) ?? now;
      if (now - lastSeen > HEARTBEAT_TIMEOUT_MS) {
        lastSeenBySocket.delete(ws);
        ws.terminate();
        continue;
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  boundPort = await listenWithFallback(httpServer, host, preferredPort, fallbackPort);
  lanInfo = await discoverLanInfo(boundPort);
  room.setLanInfo(lanInfo);

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;

    clearInterval(heartbeatTimer);
    room.dispose();

    for (const ws of wss.clients) {
      try {
        ws.close(1001, "Server shutting down");
        ws.terminate();
      } catch {
        // Ignore socket teardown errors
      }
    }
    lastSeenBySocket.clear();

    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });

    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
      httpServer.closeAllConnections?.();
    });
  };

  return {
    port: boundPort,
    host,
    localUrl: lanInfo.localUrl,
    primaryLanUrl: lanInfo.primaryLanUrl,
    mdnsUrl: lanInfo.mdnsUrl,
    lanIps: lanInfo.lanIps,
    lanUrls: lanInfo.lanUrls,
    qrAscii: lanInfo.qrAscii,
    qrSvg: lanInfo.qrSvg,
    room,
    getServerInfo,
    close,
  };
}
