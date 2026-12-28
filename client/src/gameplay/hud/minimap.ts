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
  }

  private toCanvas(x: number, z: number): { cx: number; cy: number } {
    return {
      cx: x * this.scale + this.offsetX,
      cy: z * this.scale + this.offsetY,
    };
  }

  render(cars: SimCarState[], hazards: SimHazard[], timeSec: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Subtle meadow arena outline
    const b = this.world.track.bounds;
    const tl = this.toCanvas(b.minX, b.minZ);
    const br = this.toCanvas(b.maxX, b.maxZ);
    ctx.fillStyle = "rgba(164, 195, 106, 0.22)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(tl.cx, tl.cy, br.cx - tl.cx, br.cy - tl.cy, 8);
    ctx.fill();
    ctx.stroke();

    // Infield grip test pads
    for (const p of this.world.patches) {
      const ptl = this.toCanvas(p.x - p.width * 0.5, p.z - p.depth * 0.5);
      ctx.fillStyle = MINIMAP_SURFACE_COLOR[p.surface];
      ctx.globalAlpha = 0.72;
      ctx.fillRect(ptl.cx, ptl.cy, p.width * this.scale, p.depth * this.scale);
      ctx.globalAlpha = 1;
    }

    // Track loop segments colored by surface
    const wps = this.world.track.waypoints;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Dark casing outline first
    ctx.strokeStyle = "rgba(26, 32, 44, 0.72)";
    ctx.lineWidth = 13;
    ctx.beginPath();
    for (let i = 0; i <= wps.length; i++) {
      const wp = wps[i % wps.length];
      const pt = this.toCanvas(wp.x, wp.z);
      if (i === 0) ctx.moveTo(pt.cx, pt.cy);
      else ctx.lineTo(pt.cx, pt.cy);
    }
    ctx.stroke();

    // Per-surface inner track segments
    ctx.lineWidth = 9;
    for (let i = 0; i < wps.length; i++) {
      const a = wps[i];
      const bPt = wps[(i + 1) % wps.length];
      const pa = this.toCanvas(a.x, a.z);
      const pb = this.toCanvas(bPt.x, bPt.z);
      ctx.strokeStyle = MINIMAP_SURFACE_COLOR[a.surface];
      ctx.beginPath();
      ctx.moveTo(pa.cx, pa.cy);
      ctx.lineTo(pb.cx, pb.cy);
      ctx.stroke();
    }

    // Start / Finish line tick at checkpoint 0
    const startCp = this.world.track.checkpoints[0];
    if (startCp) {
      const sc = this.toCanvas(startCp.center.x, startCp.center.z);
      const rx = -startCp.forward.z;
      const rz = startCp.forward.x;
      ctx.strokeStyle = "#F7F7F2";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sc.cx - rx * 7, sc.cy - rz * 7);
      ctx.lineTo(sc.cx + rx * 7, sc.cy + rz * 7);
      ctx.stroke();
    }

    // Active world hazards (cones, homing ducks, swooping magpie!)
    for (const h of hazards) {
      const hp = this.toCanvas(h.x, h.z);
      if (h.powerUpId === "safety_cone") {
        ctx.fillStyle = "#FF5A26";
        ctx.beginPath();
        ctx.arc(hp.cx, hp.cy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (h.powerUpId === "homing_duck") {
        ctx.fillStyle = "#FACC15";
        ctx.strokeStyle = "#1E293B";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(hp.cx, hp.cy, 4.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (h.powerUpId === "swooping_magpie") {
        const pulse = 5.5 + Math.sin(timeSec * 16) * 2.2;
        ctx.strokeStyle = "#EF4444";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hp.cx, hp.cy, pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#F8FAFC";
        ctx.beginPath();
        ctx.arc(hp.cx, hp.cy, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // AI racers first, then Player on top so player is always unmistakable
    for (const car of cars) {
      if (car.isPlayer) continue;
      const pt = this.toCanvas(car.x, car.z);
      ctx.fillStyle = car.bodyHex;
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const player = cars.find((c) => c.isPlayer);
    if (player) {
      const pt = this.toCanvas(player.x, player.z);
      // Pulsing halo
      const halo = 8.5 + Math.sin(timeSec * 7) * 1.5;
      ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, halo, 0, Math.PI * 2);
      ctx.fill();

      // Directional triangle pointing along car heading (-sin(yaw), -cos(yaw))
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const angle = Math.atan2(fz, fx);
      ctx.save();
      ctx.translate(pt.cx, pt.cy);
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
