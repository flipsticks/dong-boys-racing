import os from "node:os";
import QRCode from "qrcode";

export interface LanDiscoveryInfo {
  port: number;
  localUrl: string;
  primaryLanUrl: string;
  mdnsUrl: string;
  lanIps: string[];
  lanUrls: string[];
  qrAscii: string;
  qrSvg: string;
}

const EXCLUDED_INTERFACE_PREFIXES = [
  "utun",
  "awdl",
  "llw",
  "bridge",
  "docker",
  "veth",
  "vmnet",
  "vboxnet",
  "lo",
];

function isExcludedInterface(name: string): boolean {
  const lower = name.toLowerCase();
  return EXCLUDED_INTERFACE_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function isLinkLocalIpv4(ip: string): boolean {
  return ip.startsWith("169.254.");
}

function ipv4Priority(ip: string): number {
  if (ip.startsWith("192.168.")) return 0;
  if (ip.startsWith("10.")) return 1;
  if (ip.startsWith("172.")) {
    const secondOctet = Number(ip.split(".")[1]);
    if (Number.isInteger(secondOctet) && secondOctet >= 16 && secondOctet <= 31) {
      return 2;
    }
  }
  return 3;
}

/**
 * Scans `os.networkInterfaces()` for non-internal IPv4 addresses suitable for LAN play,
 * prioritizing `192.168.*` > `10.*` > `172.16-31.*`, excluding `169.254.*` and virtual interfaces.
 */
export function getLanIpv4Addresses(): string[] {
  const ifaces = os.networkInterfaces();
  const candidates: Array<{ ip: string; priority: number; ifaceName: string }> = [];
  const seen = new Set<string>();

  for (const [ifaceName, entries] of Object.entries(ifaces)) {
    if (!entries || isExcludedInterface(ifaceName)) continue;

    for (const entry of entries) {
      const isIpv4 = entry.family === "IPv4" || (entry.family as unknown) === 4;
      if (!isIpv4 || entry.internal) continue;
      if (!entry.address || isLinkLocalIpv4(entry.address)) continue;
      if (seen.has(entry.address)) continue;

      seen.add(entry.address);
      candidates.push({
        ip: entry.address,
        priority: ipv4Priority(entry.address),
        ifaceName,
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.ifaceName.localeCompare(b.ifaceName);
  });

  return candidates.map((c) => c.ip);
}

function buildMdnsUrl(port: number): string {
  const rawHost = os.hostname().trim().replace(/\.+$/, "");
  if (!rawHost) return `http://localhost:${port}`;
  const lower = rawHost.toLowerCase();
  const mdnsHost = lower.endsWith(".local")
    ? rawHost
    : `${rawHost.split(".")[0]}.local`;
  return `http://${mdnsHost}:${port}`;
}

export async function discoverLanInfo(port: number): Promise<LanDiscoveryInfo> {
  const localUrl = `http://localhost:${port}`;
  const lanIps = getLanIpv4Addresses();
  const lanUrls = lanIps.map((ip) => `http://${ip}:${port}`);
  const primaryLanUrl = lanUrls[0] ?? localUrl;
  const mdnsUrl = buildMdnsUrl(port);

  let qrAscii = "";
  let qrSvg = "";

  try {
    qrAscii = await QRCode.toString(primaryLanUrl, {
      type: "terminal",
      small: true,
    });
  } catch {
    qrAscii = "";
  }

  try {
    qrSvg = await QRCode.toString(primaryLanUrl, {
      type: "svg",
      margin: 1,
    });
  } catch {
    qrSvg = "";
  }

  return {
    port,
    localUrl,
    primaryLanUrl,
    mdnsUrl,
    lanIps,
    lanUrls,
    qrAscii,
    qrSvg,
  };
}
