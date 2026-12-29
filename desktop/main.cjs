"use strict";

const { app, BrowserWindow, ipcMain, shell } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const DEFAULT_HOST_PORT = 3000;
const WINDOW_TITLE = "Dong Boys Racing — Wodonga 3690";
const WINDOW_BG_COLOR = "#CBE4F6";

const MIME_TYPES = Object.freeze({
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
});

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {http.Server | null} */
let loopbackServer = null;
let loopbackUrl = "";

/**
 * @typedef {object} LanServerHandle
 * @property {number} port
 * @property {string} host
 * @property {string} localUrl
 * @property {string} primaryLanUrl
 * @property {string} mdnsUrl
 * @property {string[]} lanIps
 * @property {string[]} lanUrls
 * @property {string} qrSvg
 * @property {() => Promise<void>} close
 */

/** @type {LanServerHandle | null} */
let hostHandle = null;
/** @type {Promise<ReturnType<typeof formatHostStatus>> | null} */
let hostStartInFlight = null;
/** @type {Promise<void> | null} */
let shutdownInFlight = null;
let isQuitting = false;

function resolveAppPaths() {
  if (app.isPackaged) {
    return {
      staticDir: path.join(process.resourcesPath, "client-dist"),
      serverEntry: path.join(process.resourcesPath, "server-dist", "server.mjs"),
      audioDir: path.join(process.resourcesPath, "audio"),
    };
  }

  const repoRoot = path.resolve(__dirname, "..");
  return {
    staticDir: path.join(repoRoot, "client", "dist"),
    serverEntry: path.join(repoRoot, "server", "dist", "server.mjs"),
    audioDir: path.join(repoRoot, "assets", "audio"),
  };
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || "application/octet-stream";
}

function resolveSafeFilePath(baseDir, relativeUrlPath) {
  const resolvedBase = path.resolve(baseDir);
  const stripped = relativeUrlPath.replace(/^\/+/, "");
  const target = path.resolve(resolvedBase, stripped);
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return target;
}

function isRegularFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function serveFile(req, res, filePath) {
  let stat;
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
  const isImmutableAsset =
    filePath.includes(`${path.sep}assets${path.sep}`) && ext !== ".html";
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

/**
 * Starts a loopback-only HTTP static server on `127.0.0.1` with an OS-assigned
 * ephemeral port so ES modules, WebGL2, and `/audio/*` behave identically in
 * Solo and LAN modes without `file://` CORS issues.
 */
function startLoopbackStaticServer({ staticDir, audioDir }) {
  const server = http.createServer((req, res) => {
    const method = req.method || "GET";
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

    let pathname;
    try {
      const parsed = new URL(req.url || "/", "http://127.0.0.1");
      pathname = decodeURIComponent(parsed.pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return;
    }

    if (pathname === "/health") {
      const body = JSON.stringify({ ok: true, mode: "desktop-loopback" });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Length": Buffer.byteLength(body),
      });
      res.end(body);
      return;
    }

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

    const indexHtml = path.join(staticDir, "index.html");
    if (!path.extname(pathname) && isRegularFile(indexHtml)) {
      serveFile(req, res, indexHtml);
      return;
    }

    if (pathname === "/" && !isRegularFile(indexHtml)) {
      const html = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>${WINDOW_TITLE}</title></head>
  <body style="font-family:system-ui,sans-serif;background:${WINDOW_BG_COLOR};color:#102033;padding:2.5rem;max-width:640px;margin:auto;">
    <h1>Dong Boys Racing — Build Required</h1>
    <p>Could not find built client assets at <code>${staticDir}</code>.</p>
    <p>Run <code>npm run build</code> from the repository root, then restart the desktop app.</p>
  </body>
</html>`;
      res.writeHead(503, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      const addr = server.address();
      if (!addr || typeof addr !== "object") {
        reject(new Error("Failed to resolve loopback server port."));
        return;
      }
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}/`,
      });
    });
  });
}

function normalizePort(portOrOpts) {
  let raw = portOrOpts;
  if (raw && typeof raw === "object") {
    raw = raw.port;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const rounded = Math.trunc(raw);
    if (rounded >= 1 && rounded <= 65535) {
      return rounded;
    }
  }
  return DEFAULT_HOST_PORT;
}

function formatHostStatus(handle) {
  if (!handle) {
    return {
      running: false,
      port: 0,
      lanIps: [],
      lanUrls: [],
    };
  }

  return {
    ok: true,
    running: true,
    port: handle.port,
    wsUrl: `ws://127.0.0.1:${handle.port}/ws`,
    localUrl: handle.localUrl,
    lanUrl: handle.primaryLanUrl,
    primaryLanUrl: handle.primaryLanUrl,
    mdnsUrl: handle.mdnsUrl,
    lanIps: handle.lanIps,
    lanUrls: handle.lanUrls,
    qrSvg: handle.qrSvg,
    lanQrSvg: handle.qrSvg,
  };
}

async function startEmbeddedHost(portOrOpts) {
  const requestedPort = normalizePort(portOrOpts);
  const explicitPortProvided =
    typeof portOrOpts === "number" ||
    (portOrOpts && typeof portOrOpts === "object" && typeof portOrOpts.port === "number");

  if (hostStartInFlight) {
    return hostStartInFlight;
  }

  if (hostHandle) {
    if (!explicitPortProvided || hostHandle.port === requestedPort) {
      return formatHostStatus(hostHandle);
    }
    await stopEmbeddedHost();
  }

  const startTask = (async () => {
    const { staticDir, serverEntry, audioDir } = resolveAppPaths();

    if (!isRegularFile(serverEntry)) {
      return {
        ok: false,
        running: false,
        port: 0,
        wsUrl: "",
        localUrl: "",
        lanUrl: "",
        primaryLanUrl: "",
        mdnsUrl: "",
        lanIps: [],
        lanUrls: [],
        qrSvg: "",
        lanQrSvg: "",
        error: `Embedded LAN server bundle not found at ${serverEntry}. Run "npm run build" first.`,
      };
    }

    try {
      const serverModule = await import(pathToFileURL(serverEntry).href);
      if (typeof serverModule.startLanServer !== "function") {
        throw new Error("Bundled server module does not export startLanServer().");
      }

      const handle = await serverModule.startLanServer({
        port: requestedPort,
        host: "0.0.0.0",
        fallbackPort: true,
        staticDir,
        audioDir,
      });

      hostHandle = handle;
      return formatHostStatus(handle);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        running: false,
        port: 0,
        wsUrl: "",
        localUrl: "",
        lanUrl: "",
        primaryLanUrl: "",
        mdnsUrl: "",
        lanIps: [],
        lanUrls: [],
        qrSvg: "",
        lanQrSvg: "",
        error: message,
      };
    }
  })();

  hostStartInFlight = startTask;
  try {
    return await startTask;
  } finally {
    if (hostStartInFlight === startTask) {
      hostStartInFlight = null;
    }
  }
}

async function stopEmbeddedHost() {
  if (hostStartInFlight) {
    try {
      await hostStartInFlight;
    } catch {
      // Ignore startup failure during stop
    }
  }

  const active = hostHandle;
  hostHandle = null;
  if (active) {
    try {
      await active.close();
    } catch (err) {
      console.error("[desktop] Error closing embedded LAN server:", err);
    }
  }
  return { ok: true };
}

async function shutdownAllServers() {
  if (shutdownInFlight) {
    return shutdownInFlight;
  }

  shutdownInFlight = (async () => {
    await stopEmbeddedHost();

    const activeLoopback = loopbackServer;
    loopbackServer = null;
    if (activeLoopback) {
      await new Promise((resolve) => {
        activeLoopback.close(() => resolve());
        if (typeof activeLoopback.closeAllConnections === "function") {
          activeLoopback.closeAllConnections();
        }
      });
    }
  })();

  return shutdownInFlight;
}

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function registerIpcHandlers() {
  ipcMain.handle("dbr:host-start", async (_event, portOrOpts) => {
    return startEmbeddedHost(portOrOpts);
  });

  ipcMain.handle("dbr:host-stop", async () => {
    return stopEmbeddedHost();
  });

  ipcMain.handle("dbr:host-status", async () => {
    return formatHostStatus(hostHandle);
  });

  ipcMain.handle("dbr:open-external", async (_event, rawUrl) => {
    if (typeof rawUrl === "string" && isAllowedExternalUrl(rawUrl)) {
      await shell.openExternal(rawUrl);
    }
  });
}

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: WINDOW_TITLE,
    backgroundColor: WINDOW_BG_COLOR,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (isAllowedExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, targetUrl) => {
    if (!loopbackUrl) return;
    try {
      const targetOrigin = new URL(targetUrl).origin;
      const appOrigin = new URL(loopbackUrl).origin;
      if (targetOrigin !== appOrigin) {
        event.preventDefault();
        if (isAllowedExternalUrl(targetUrl)) {
          void shell.openExternal(targetUrl);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
    // Always release the LAN host port when the app window closes
    void stopEmbeddedHost();
  });

  void win.loadURL(loopbackUrl);
  mainWindow = win;
  return win;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    registerIpcHandlers();

    const { staticDir, audioDir } = resolveAppPaths();
    const started = await startLoopbackStaticServer({ staticDir, audioDir });
    loopbackServer = started.server;
    loopbackUrl = started.url;

    createMainWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  }).catch((err) => {
    console.error("[desktop] Failed to initialize application:", err);
    app.quit();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("before-quit", (event) => {
    if (isQuitting) return;
    isQuitting = true;
    event.preventDefault();
    shutdownAllServers().finally(() => {
      app.quit();
    });
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      app.quit();
    });
  }
}
