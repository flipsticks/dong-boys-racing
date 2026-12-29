import { GAME_CONFIG } from "@dbr/shared";
import { startLanServer, type LanServerOptions } from "./createServer";

function parseCliOptions(argv: string[]): LanServerOptions {
  const opts: LanServerOptions = {};

  if (process.env.PORT) {
    const envPort = Number(process.env.PORT);
    if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) {
      opts.port = envPort;
    }
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--port" || arg === "-p") {
      const next = Number(argv[++i]);
      if (Number.isInteger(next) && next > 0 && next <= 65535) {
        opts.port = next;
      }
    } else if (arg === "--host") {
      const next = argv[++i];
      if (next) opts.host = next;
    } else if (arg === "--static-dir") {
      const next = argv[++i];
      if (next) opts.staticDir = next;
    } else if (arg === "--audio-dir") {
      const next = argv[++i];
      if (next) opts.audioDir = next;
    } else if (arg === "--fallback-port") {
      opts.fallbackPort = true;
    }
  }

  if (opts.port === undefined) {
    opts.port = GAME_CONFIG.DEFAULT_SERVER_PORT;
  }

  return opts;
}

function printBanner(handle: Awaited<ReturnType<typeof startLanServer>>): void {
  const line = "=".repeat(56);
  console.log("");
  console.log(line);
  console.log("  DONG BOYS RACING — LAN MULTIPLAYER SERVER");
  console.log(line);
  console.log(`  Local:    ${handle.localUrl}`);
  console.log(`  LAN IP:   ${handle.primaryLanUrl}`);
  console.log(`  mDNS:     ${handle.mdnsUrl}`);

  if (handle.lanUrls.length > 1) {
    for (const extraUrl of handle.lanUrls.slice(1)) {
      console.log(`  Alt LAN:  ${extraUrl}`);
    }
  }

  console.log(line);

  if (handle.qrAscii) {
    console.log("  Scan on Wi-Fi to join from another laptop/tablet:");
    console.log("");
    const indentedQr = handle.qrAscii
      .trimEnd()
      .split("\n")
      .map((row) => `  ${row}`)
      .join("\n");
    console.log(indentedQr);
    console.log("");
  }

  console.log("  Press Ctrl+C to stop the server.");
  console.log("");
}

async function main(): Promise<void> {
  const options = parseCliOptions(process.argv.slice(2));
  const handle = await startLanServer(options);
  printBanner(handle);

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[server] Received ${signal} — shutting down...`);

    const forceExit = setTimeout(() => {
      process.exit(1);
    }, 3000);
    forceExit.unref();

    try {
      await handle.close();
      console.log("[server] Stopped cleanly.");
      process.exit(0);
    } catch (err) {
      console.error("[server] Error during shutdown:", err);
      process.exit(1);
    }
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((err) => {
  console.error("[server] Failed to start LAN server:", err);
  process.exit(1);
});
