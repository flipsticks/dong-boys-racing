import type { SurfaceType } from "@dbr/shared";
import type { ProvingGroundData } from "../sim/provingGround";
import type { SimCarState, SimHazard } from "../sim/types";

const MINIMAP_SURFACE_COLOR: Record<SurfaceType, string> = {
  path_paved: "#64748B",
  path_dirt: "#C8B393",
  boardwalk: "#9A7456",
  grass: "#A4C36A",
  sand_playground: "#E2CFA8",
  water_oob: "#6EA8C4",
};

/**
 * Clean translucent 2D Canvas circuit minimap showing:
 *  - Track loop colored by road surface (Paved / Dirt / Timber)
 *  - Infield Loose Sand & Dirt grip pads
 *  - Start/finish marker
 *  - Every racer's live position (with directional arrow for YOU)
 *  - Active traps, homing ducks, and swooping magpies
 */
export class MinimapRenderer {
  private ctx: CanvasRenderingContext2D;
  private width: number;
  private height: number;
  private world: ProvingGroundData;

  private pad = 16;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private staticLayer: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, world: ProvingGroundData) {
    this.ctx = canvas.getContext("2d")!;
    this.width = canvas.width;
    this.height = canvas.height;
    this.world = world;

    const bounds = world.track.bounds;
    const worldW = bounds.maxX - bounds.minX;
    const worldH = bounds.maxZ - bounds.minZ;
    const usableW = this.width - this.pad * 2;
    const usableH = this.height - this.pad * 2;
    this.scale = Math.min(usableW / worldW, usableH / worldH);
    this.offsetX = this.width * 0.5 - ((bounds.minX + bounds.maxX) * 0.5) * this.scale;
    this.offsetY = this.height * 0.5 - ((bounds.minZ + bounds.maxZ) * 0.5) * this.scale;

    // Pre-render the static arena, grip pads, 72-segment track loop & start line ONCE
    this.staticLayer = document.createElement("canvas");
    this.staticLayer.width = this.width;
    this.staticLayer.height = this.height;
    this.bakeStaticTrack();
  }

  private bakeStaticTrack(): void {
    const ctx = this.staticLayer.getContext("2d")!;
    const s = this.scale;
    const ox = this.offsetX;
    const oy = this.offsetY;

    const b = this.world.track.bounds;
    const tlX = b.minX * s + ox;
    const tlY = b.minZ * s + oy;
    const brX = b.maxX * s + ox;
    const brY = b.maxZ * s + oy;
    ctx.fillStyle = "rgba(164, 195, 106, 0.22)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(tlX, tlY, brX - tlX, brY - tlY, 8);
    ctx.fill();
    ctx.stroke();

    for (const p of this.world.patches) {
      const px = (p.x - p.width * 0.5) * s + ox;
      const py = (p.z - p.depth * 0.5) * s + oy;
      ctx.fillStyle = MINIMAP_SURFACE_COLOR[p.surface];
      ctx.globalAlpha = 0.72;
      ctx.fillRect(px, py, p.width * s, p.depth * s);
      ctx.globalAlpha = 1;
    }

    const wps = this.world.track.waypoints;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.strokeStyle = "rgba(26, 32, 44, 0.72)";
    ctx.lineWidth = 13;
    ctx.beginPath();
    for (let i = 0; i <= wps.length; i++) {
      const wp = wps[i % wps.length];
      const cx = wp.x * s + ox;
      const cy = wp.z * s + oy;
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    }
    ctx.stroke();

    ctx.lineWidth = 9;
    for (let i = 0; i < wps.length; i++) {
      const a = wps[i];
      const bPt = wps[(i + 1) % wps.length];
      ctx.strokeStyle = MINIMAP_SURFACE_COLOR[a.surface];
      ctx.beginPath();
      ctx.moveTo(a.x * s + ox, a.z * s + oy);
      ctx.lineTo(bPt.x * s + ox, bPt.z * s + oy);
      ctx.stroke();
    }

    const startCp = this.world.track.checkpoints[0];
    if (startCp) {
      const scX = startCp.center.x * s + ox;
      const scY = startCp.center.z * s + oy;
      const rx = -startCp.forward.z;
      const rz = startCp.forward.x;
      ctx.strokeStyle = "#F7F7F2";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(scX - rx * 7, scY - rz * 7);
      ctx.lineTo(scX + rx * 7, scY + rz * 7);
      ctx.stroke();
    }
  }

  render(cars: SimCarState[], hazards: SimHazard[], timeSec: number): void {
    const ctx = this.ctx;
    const s = this.scale;
    const ox = this.offsetX;
    const oy = this.offsetY;

    ctx.clearRect(0, 0, this.width, this.height);
    // Blit pre-baked static track layer in 1 fast draw call!
    ctx.drawImage(this.staticLayer, 0, 0);

    // Active world hazards (Bunnings Snags, Homing Magpies, Magpie Swarms!)
    for (const h of hazards) {
      const hx = h.x * s + ox;
      const hy = h.z * s + oy;
      if (h.powerUpId === "safety_cone") {
        // Bunnings snag & spilled onions marker
        ctx.fillStyle = "#EA580C";
        ctx.strokeStyle = "#F6EFE2";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(hx, hy, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (h.powerUpId === "homing_duck") {
        // Thrown spinning Gum Stick marker
        ctx.fillStyle = "#A16207";
        ctx.strokeStyle = "#FDE68A";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(hx, hy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (h.powerUpId === "swooping_magpie") {
        // Pulsing red warning ring with single orbiting Swooping Magpie dot
        const pulse = 5.8 + Math.sin(timeSec * 16) * 2.0;
        ctx.strokeStyle = "#EF4444";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hx, hy, pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#F8FAFC";
        ctx.strokeStyle = "#0F172A";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(hx, hy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // AI racers first, then Player on top so player is always unmistakable
    let player: SimCarState | undefined;
    for (const car of cars) {
      if (car.isPlayer) {
        player = car;
        continue;
      }
      const cx = car.x * s + ox;
      const cy = car.z * s + oy;
      ctx.fillStyle = car.bodyHex;
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (player) {
      const px = player.x * s + ox;
      const py = player.z * s + oy;
      // Pulsing halo
      const halo = 8.5 + Math.sin(timeSec * 7) * 1.5;
      ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
      ctx.beginPath();
      ctx.arc(px, py, halo, 0, Math.PI * 2);
      ctx.fill();

      // Directional triangle pointing along car heading (-sin(yaw), -cos(yaw))
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const angle = Math.atan2(fz, fx);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.fillStyle = "#FEF08A";
      ctx.strokeStyle = "#111827";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8.5, 0);
      ctx.lineTo(-5.5, -5.2);
      ctx.lineTo(-3.2, 0);
      ctx.lineTo(-5.5, 5.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
