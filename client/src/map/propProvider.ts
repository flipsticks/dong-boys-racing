/**
 * Lightweight, flat-shaded, vertex-colored low-poly prop provider matching
 * `STYLE_GUIDE.md` and `docs/reference/style-reference.png`.
 *
 * Every prop merges into ONE vertex-colored BufferGeometry sharing a single
 * matte MeshStandardMaterial so `THREE.InstancedMesh` draws each prop type
 * in **1 draw call** — keeping the entire Belvoir Park Playground well under
 * the 150 map draw-call budget on MacBook Neo!
 *
 * When `feat/models` merges, pass its `PropProvider` to `buildBelvoirParkMap({ propProvider })`
 * to swap seamlessly.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PropAsset, PropId, PropProvider } from "./types";

// Official STYLE_GUIDE.md Palette
const C = {
  meadowGreen: 0xa4c36a,
  springLawn: 0xb5d17b,
  sagePine: 0x748458,
  oliveCanopy: 0x5f7048,
  gumLeaf: 0x6f8452,
  gumBark: 0xc2b8a3,
  decidLight: 0x698849,
  decidDark: 0x4f6d3a,
  cedar: 0x6e533e,
  deepBark: 0x5b4332,
  granite: 0x828e9a,
  graniteLight: 0x9aa6b2,
  paleSlate: 0xb4c0cc,
  sand: 0xd8c39a,
  daisy: 0xf7f7f2,
  marigold: 0xe88b28,
  buttercup: 0xe2cc4b,
  signalOrange: 0xff5a26,
  charcoal: 0x2e3238,
  steel: 0x7e8891,
  tinRoof: 0xcfd6db,
  brick: 0xa86f58,
  slideBlue: 0x3b86b8,
  slideOrange: 0xe07030,
  ropeLime: 0x5f9d57,
  ropeRed: 0xc84e3f,
  sailWhite: 0xf2f2ec,
};

function paint(
  geo: THREE.BufferGeometry,
  colorHex: number,
  options?: { tx?: number; ty?: number; tz?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; jitter?: number; seed?: number }
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
  if (options?.sx !== undefined || options?.sy !== undefined || options?.sz !== undefined) {
    nonIdx.scale(options.sx ?? 1, options.sy ?? 1, options.sz ?? 1);
  }
  if (options?.rx) nonIdx.rotateX(options.rx);
  if (options?.ry) nonIdx.rotateY(options.ry);
  if (options?.rz) nonIdx.rotateZ(options.rz);

  if (options?.jitter && options.jitter > 0) {
    const pos = nonIdx.getAttribute("position") as THREE.BufferAttribute;
    const j = options.jitter;
    const seed = options.seed ?? 13;
    // Hash vertex position so shared corners move identically (no cracks!)
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const h = Math.sin(vx * 12.9898 + vy * 78.233 + vz * 37.719 + seed) * 43758.5453;
      const hx = (h - Math.floor(h)) * 2 - 1;
      const h2 = Math.sin(vx * 39.346 + vy * 11.135 + vz * 83.155 + seed * 1.7) * 24634.6345;
      const hz = (h2 - Math.floor(h2)) * 2 - 1;
      pos.setXYZ(i, vx + hx * j, vy, vz + hz * j);
    }
    pos.needsUpdate = true;
  }

  if (options?.tx || options?.ty || options?.tz) {
    nonIdx.translate(options.tx ?? 0, options.ty ?? 0, options.tz ?? 0);
  }

  // Strip UVs if present to guarantee merge compatibility
  if (nonIdx.getAttribute("uv")) nonIdx.deleteAttribute("uv");

  const posCount = nonIdx.getAttribute("position").count;
  const col = new THREE.Color(colorHex);
  const colors = new Float32Array(posCount * 3);
  for (let i = 0; i < posCount; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  nonIdx.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function finalize(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error("Failed to merge prop geometry parts");
  }
  merged.computeBoundingSphere();
  return merged;
}

function box(w: number, h: number, d: number, color: number, opts?: Parameters<typeof paint>[2]) {
  return paint(new THREE.BoxGeometry(w, h, d), color, opts);
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  color: number,
  opts?: Parameters<typeof paint>[2]
) {
  return paint(new THREE.CylinderGeometry(rt, rb, h, seg), color, opts);
}

function cone(r: number, h: number, seg: number, color: number, opts?: Parameters<typeof paint>[2]) {
  return paint(new THREE.ConeGeometry(r, h, seg), color, opts);
}

function ico(r: number, detail: number, color: number, opts?: Parameters<typeof paint>[2]) {
  return paint(new THREE.IcosahedronGeometry(r, detail), color, opts);
}

function buildGeometryFor(id: PropId): THREE.BufferGeometry {
  switch (id) {
    // ── Foliage & Nature ────────────────────────────────────────────────────
    case "pine_tree":
      return finalize([
        cyl(0.28, 0.4, 2.0, 6, C.deepBark, { ty: 1.0 }),
        cone(2.2, 3.0, 6, C.oliveCanopy, { ty: 2.9, jitter: 0.14, seed: 1 }),
        cone(1.75, 2.7, 6, C.sagePine, { ty: 4.5, ry: 0.45, jitter: 0.11, seed: 2 }),
        cone(1.2, 2.3, 6, C.sagePine, { ty: 6.0, ry: 0.9, jitter: 0.08, seed: 3 }),
      ]);

    case "gum_tree":
      return finalize([
        cyl(0.26, 0.45, 3.8, 6, C.gumBark, { ty: 1.85, rz: 0.06 }),
        cyl(0.14, 0.2, 2.2, 5, C.gumBark, { tx: 0.85, ty: 3.9, rz: -0.58 }),
        cyl(0.13, 0.18, 1.9, 5, C.gumBark, { tx: -0.75, ty: 3.7, rz: 0.52 }),
        ico(1.85, 0, C.oliveCanopy, { tx: 0.1, ty: 5.5, sy: 0.62, jitter: 0.22, seed: 11 }),
        ico(1.4, 0, C.gumLeaf, { tx: 1.4, ty: 5.1, sy: 0.58, jitter: 0.18, seed: 12 }),
        ico(1.3, 0, C.sagePine, { tx: -1.25, ty: 4.9, sy: 0.6, jitter: 0.18, seed: 13 }),
        ico(1.25, 0, C.gumLeaf, { tx: 0.2, ty: 6.3, sy: 0.55, jitter: 0.16, seed: 14 }),
      ]);

    case "deciduous_tree":
      return finalize([
        cyl(0.28, 0.42, 2.8, 6, C.deepBark, { ty: 1.4 }),
        ico(2.2, 1, C.decidDark, { tx: 0, ty: 4.2, sy: 0.84, jitter: 0.18, seed: 21 }),
        ico(1.55, 0, C.decidLight, { tx: 0.95, ty: 4.85, sy: 0.8, jitter: 0.16, seed: 22 }),
        ico(1.4, 0, C.decidLight, { tx: -0.95, ty: 4.5, sy: 0.8, jitter: 0.15, seed: 23 }),
      ]);

    case "bush_cluster":
      return finalize([
        ico(0.95, 0, C.oliveCanopy, { tx: -0.45, ty: 0.55, sy: 0.72, jitter: 0.12, seed: 31 }),
        ico(0.82, 0, C.sagePine, { tx: 0.5, ty: 0.5, sy: 0.75, jitter: 0.1, seed: 32 }),
        ico(0.68, 0, C.springLawn, { tx: 0.05, ty: 0.75, sy: 0.7, jitter: 0.09, seed: 33 }),
      ]);

    case "flower_daisy": {
      const parts = [cyl(0.03, 0.03, 0.28, 4, C.oliveCanopy, { ty: 0.14 })];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        parts.push(
          box(0.08, 0.025, 0.16, C.daisy, {
            tx: Math.cos(a) * 0.1,
            ty: 0.29,
            tz: Math.sin(a) * 0.1,
            ry: -a + Math.PI / 2,
          })
        );
      }
      parts.push(cyl(0.06, 0.06, 0.04, 6, C.buttercup, { ty: 0.30 }));
      return finalize(parts);
    }

    case "flower_marigold": {
      const parts = [cyl(0.035, 0.035, 0.36, 4, C.oliveCanopy, { ty: 0.18 })];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        parts.push(
          box(0.09, 0.04, 0.16, C.marigold, {
            tx: Math.cos(a) * 0.11,
            ty: 0.38,
            tz: Math.sin(a) * 0.11,
            ry: -a + Math.PI / 2,
            rx: 0.18,
          })
        );
      }
      parts.push(ico(0.08, 0, C.buttercup, { ty: 0.4 }));
      return finalize(parts);
    }

    case "grass_tuft":
      return finalize([
        cone(0.11, 0.45, 4, C.springLawn, { tx: -0.1, ty: 0.2, rz: 0.28 }),
        cone(0.11, 0.52, 4, C.meadowGreen, { tx: 0.02, ty: 0.24, rx: -0.15 }),
        cone(0.1, 0.4, 4, C.springLawn, { tx: 0.12, ty: 0.18, rz: -0.32 }),
      ]);

    case "boulder_a":
      return finalize([ico(1.0, 0, C.granite, { ty: 0.45, sx: 1.2, sy: 0.78, sz: 0.95, jitter: 0.14, seed: 41 })]);

    case "boulder_b":
      return finalize([ico(0.88, 0, C.graniteLight, { ty: 0.4, sx: 1.05, sy: 0.85, sz: 1.2, jitter: 0.12, seed: 42 })]);

    case "creek_boulder":
      return finalize([
        ico(0.68, 0, C.graniteLight, { ty: 0.24, sx: 1.38, sy: 0.48, sz: 0.96, jitter: 0.09, seed: 45 }),
      ]);

    case "climbing_boulder":
      return finalize([
        ico(2.2, 1, C.granite, { ty: 1.25, sx: 1.22, sy: 1.02, sz: 0.98, jitter: 0.22, seed: 51 }),
        ico(1.3, 0, C.graniteLight, { tx: 0.9, ty: 1.9, sz: 0.9, jitter: 0.14, seed: 52 }),
        // Bright climbing holds
        box(0.22, 0.16, 0.18, C.signalOrange, { tx: 0.9, ty: 1.1, tz: 1.95 }),
        box(0.2, 0.16, 0.18, C.buttercup, { tx: -0.4, ty: 1.65, tz: 1.85 }),
        box(0.2, 0.16, 0.18, C.slideBlue, { tx: 0.2, ty: 2.25, tz: 1.45 }),
        box(0.22, 0.16, 0.18, C.ropeLime, { tx: -1.1, ty: 1.0, tz: 1.65 }),
      ]);

    case "stepping_stone":
      return finalize([cyl(0.58, 0.64, 0.14, 7, C.paleSlate, { ty: 0.07, jitter: 0.08, seed: 61 })]);

    case "hollow_log":
      return finalize([
        cyl(0.45, 0.48, 2.8, 7, C.cedar, { ty: 0.42, rz: Math.PI / 2, jitter: 0.04, seed: 71 }),
        // Dark hollow ends
        cyl(0.32, 0.32, 0.08, 6, C.deepBark, { tx: 1.38, ty: 0.42, rz: Math.PI / 2 }),
        cyl(0.32, 0.32, 0.08, 6, C.deepBark, { tx: -1.38, ty: 0.42, rz: Math.PI / 2 }),
        // Signature yellow shelf fungi (matching style-reference.png!)
        cyl(0.22, 0.14, 0.07, 6, C.buttercup, { tx: -0.35, ty: 0.86, tz: 0.12 }),
        cyl(0.18, 0.12, 0.06, 6, C.buttercup, { tx: 0.15, ty: 0.85, tz: -0.1 }),
        cyl(0.14, 0.1, 0.06, 6, C.buttercup, { tx: 0.48, ty: 0.82, tz: 0.18 }),
      ]);

    case "tree_stump":
      return finalize([
        cyl(0.46, 0.68, 0.62, 7, C.deepBark, { ty: 0.31, jitter: 0.05, seed: 81 }),
        cyl(0.42, 0.42, 0.05, 7, C.sand, { ty: 0.62 }),
      ]);

    // ── Playground Equipment (Stage 1 & Stage 2) ────────────────────────────
    case "climbing_tower": {
      // Iconic 7.3m Belvoir Park Monolith climbing tower!
      const parts: THREE.BufferGeometry[] = [];
      const h = 7.3;
      const hw = 1.65;
      // 4 sturdy steel/timber corner posts
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          parts.push(box(0.28, h, 0.28, C.charcoal, { tx: sx * hw, ty: h * 0.5, tz: sz * hw }));
        }
      }
      // Tiered platforms
      parts.push(
        box(3.5, 0.25, 3.5, C.cedar, { ty: 2.2 }),
        box(3.5, 0.25, 3.5, C.cedar, { ty: 4.5 }),
        box(3.7, 0.28, 3.7, C.cedar, { ty: 6.7 }),
        // Slanted bright skillion roof cap
        box(4.2, 0.24, 4.2, C.slideOrange, { ty: 7.55, rx: 0.14 }),
        // Mid enclosure panels with peep holes (colourful side slats)
        box(3.2, 1.5, 0.14, C.slideBlue, { tx: 0, ty: 3.1, tz: -hw }),
        box(0.14, 1.5, 3.2, C.ropeLime, { tx: -hw, ty: 5.4, tz: 0 }),
        box(3.2, 1.2, 0.14, C.buttercup, { tx: 0, ty: 5.3, tz: hw }),
        // Climbing wall lower face
        box(2.8, 2.2, 0.16, C.graniteLight, { tx: hw, ty: 1.1, tz: 0, ry: Math.PI / 2 })
      );
      return finalize(parts);
    }

    case "twisted_slide": {
      // 4m spiral slide descending cleanly from the Monolith tower
      const parts: THREE.BufferGeometry[] = [];
      const steps = 12;
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        const angle = t * Math.PI * 1.45;
        const rad = 1.1 + t * 1.4;
        const y = 4.0 * (1 - t) + 0.35;
        parts.push(
          box(1.1, 0.28, 0.85, C.signalOrange, {
            tx: Math.cos(angle) * rad * 0.55,
            ty: y,
            tz: Math.sin(angle) * rad * 0.55,
            ry: -angle,
            rx: 0.35,
          })
        );
      }
      // Central steel support pole & entry landing post
      parts.push(cyl(0.18, 0.22, 4.1, 6, C.steel, { ty: 2.05 }));
      return finalize(parts);
    }

    case "wave_slide":
      return finalize([
        // Elevated landing deck + twin rails
        box(1.8, 0.18, 1.5, C.cedar, { tx: 0, ty: 1.75, tz: -1.1 }),
        box(0.16, 2.2, 0.16, C.steel, { tx: -0.82, ty: 1.1, tz: -1.75 }),
        box(0.16, 2.2, 0.16, C.steel, { tx: 0.82, ty: 1.1, tz: -1.75 }),
        // Chute segments forming a wave slide
        box(1.25, 0.22, 1.5, C.slideBlue, { tx: 0, ty: 1.35, tz: 0.0, rx: 0.45 }),
        box(1.25, 0.22, 1.3, C.slideBlue, { tx: 0, ty: 0.82, tz: 1.15, rx: 0.22 }),
        box(1.25, 0.22, 1.35, C.slideBlue, { tx: 0, ty: 0.42, tz: 2.2, rx: 0.4 }),
      ]);

    case "flying_fox_post":
      return finalize([
        // A-frame launch/landing steel & timber arch
        cyl(0.13, 0.16, 3.6, 6, C.steel, { tx: -0.85, ty: 1.7, rz: -0.18 }),
        cyl(0.13, 0.16, 3.6, 6, C.steel, { tx: 0.85, ty: 1.7, rz: 0.18 }),
        box(1.6, 0.22, 0.35, C.signalOrange, { ty: 3.3 }),
        // Small wooden launch deck
        box(1.6, 0.18, 1.2, C.cedar, { ty: 0.75 }),
      ]);

    case "ninja_obstacle":
      return finalize([
        cyl(0.12, 0.14, 2.9, 6, C.charcoal, { tx: -1.8, ty: 1.45 }),
        cyl(0.12, 0.14, 2.9, 6, C.charcoal, { tx: 1.8, ty: 1.45 }),
        box(3.9, 0.18, 0.18, C.signalOrange, { ty: 2.85 }),
        // Hanging rings / monkey bars
        cyl(0.06, 0.06, 0.55, 5, C.buttercup, { tx: -0.9, ty: 2.48 }),
        cyl(0.06, 0.06, 0.55, 5, C.buttercup, { tx: 0.0, ty: 2.48 }),
        cyl(0.06, 0.06, 0.55, 5, C.buttercup, { tx: 0.9, ty: 2.48 }),
        // Stepping beam underneath
        box(3.2, 0.22, 0.34, C.cedar, { ty: 0.45 }),
      ]);

    case "swing_set":
      return finalize([
        cyl(0.1, 0.12, 3.2, 6, C.steel, { tx: -2.1, ty: 1.5, rz: -0.12, rx: 0.2 }),
        cyl(0.1, 0.12, 3.2, 6, C.steel, { tx: -2.1, ty: 1.5, rz: -0.12, rx: -0.2 }),
        cyl(0.1, 0.12, 3.2, 6, C.steel, { tx: 2.1, ty: 1.5, rz: 0.12, rx: 0.2 }),
        cyl(0.1, 0.12, 3.2, 6, C.steel, { tx: 2.1, ty: 1.5, rz: 0.12, rx: -0.2 }),
        cyl(0.09, 0.09, 4.6, 6, C.slideBlue, { ty: 2.95, rz: Math.PI / 2 }),
        // Two swing seats + suspension chains
        box(0.55, 0.08, 0.28, C.charcoal, { tx: -0.8, ty: 0.72 }),
        cyl(0.025, 0.025, 2.25, 4, C.steel, { tx: -1.04, ty: 1.84 }),
        cyl(0.025, 0.025, 2.25, 4, C.steel, { tx: -0.56, ty: 1.84 }),
        box(0.55, 0.08, 0.28, C.charcoal, { tx: 0.8, ty: 0.72 }),
        cyl(0.025, 0.025, 2.25, 4, C.steel, { tx: 0.56, ty: 1.84 }),
        cyl(0.025, 0.025, 2.25, 4, C.steel, { tx: 1.04, ty: 1.84 }),
      ]);

    case "basket_swing":
      return finalize([
        cyl(0.11, 0.13, 3.3, 6, C.steel, { tx: -1.65, ty: 1.55, rx: 0.22 }),
        cyl(0.11, 0.13, 3.3, 6, C.steel, { tx: -1.65, ty: 1.55, rx: -0.22 }),
        cyl(0.11, 0.13, 3.3, 6, C.steel, { tx: 1.65, ty: 1.55, rx: 0.22 }),
        cyl(0.11, 0.13, 3.3, 6, C.steel, { tx: 1.65, ty: 1.55, rx: -0.22 }),
        cyl(0.1, 0.1, 3.6, 6, C.ropeLime, { ty: 3.05, rz: Math.PI / 2 }),
        // Basket seat + 4 angled suspension ropes
        cyl(0.75, 0.65, 0.14, 10, C.signalOrange, { ty: 0.88 }),
        cyl(0.028, 0.028, 2.22, 4, C.charcoal, { tx: -0.62, ty: 1.98, rz: -0.24 }),
        cyl(0.028, 0.028, 2.22, 4, C.charcoal, { tx: 0.62, ty: 1.98, rz: 0.24 }),
        cyl(0.028, 0.028, 2.22, 4, C.charcoal, { tx: -0.35, ty: 1.98, rz: -0.14, rx: 0.22 }),
        cyl(0.028, 0.028, 2.22, 4, C.charcoal, { tx: 0.35, ty: 1.98, rz: 0.14, rx: -0.22 }),
      ]);

    case "liberty_swing":
      return finalize([
        // Accessible wheelchair Liberty Swing frame
        box(0.18, 3.1, 0.18, C.slideBlue, { tx: -1.5, ty: 1.55, tz: -1.1 }),
        box(0.18, 3.1, 0.18, C.slideBlue, { tx: -1.5, ty: 1.55, tz: 1.1 }),
        box(0.18, 3.1, 0.18, C.slideBlue, { tx: 1.5, ty: 1.55, tz: -1.1 }),
        box(0.18, 3.1, 0.18, C.slideBlue, { tx: 1.5, ty: 1.55, tz: 1.1 }),
        box(3.3, 0.22, 0.22, C.buttercup, { ty: 3.0 }),
        // Wheelchair platform carriage
        box(1.2, 0.16, 1.4, C.steel, { ty: 0.45 }),
        box(1.2, 0.75, 0.1, C.signalOrange, { ty: 0.85, tz: -0.68 }),
      ]);

    case "carousel_wheelchair":
      return finalize([
        // Flush all-abilities accessible carousel fitting two wheelchairs
        cyl(2.05, 2.1, 0.16, 12, C.tinRoof, { ty: 0.08 }),
        cyl(1.9, 1.9, 0.2, 12, C.ropeLime, { ty: 0.12 }),
        cyl(0.24, 0.3, 0.85, 8, C.charcoal, { ty: 0.52 }),
        // Curved handrail frames with mid bars
        box(1.75, 0.08, 0.08, C.signalOrange, { tx: -0.95, ty: 1.02, tz: 0 }),
        box(1.75, 0.08, 0.08, C.signalOrange, { tx: 0.95, ty: 1.02, tz: 0 }),
        box(1.75, 0.06, 0.06, C.charcoal, { tx: -0.95, ty: 0.62, tz: 0 }),
        box(1.75, 0.06, 0.06, C.charcoal, { tx: 0.95, ty: 0.62, tz: 0 }),
        cyl(0.06, 0.06, 0.95, 5, C.signalOrange, { tx: -1.75, ty: 0.55 }),
        cyl(0.06, 0.06, 0.95, 5, C.signalOrange, { tx: 1.75, ty: 0.55 }),
      ]);

    case "spinner_donut":
      // Tilted ring/donut spinner iconic to Belvoir Park!
      return finalize([
        cyl(0.16, 0.22, 0.55, 6, C.charcoal, { ty: 0.28 }),
        paint(new THREE.TorusGeometry(0.95, 0.16, 6, 12), C.signalOrange, {
          ty: 0.72,
          rx: Math.PI / 2 + 0.34,
          rz: 0.15,
        }),
        cyl(0.25, 0.25, 0.16, 8, C.steel, { ty: 0.68, rx: 0.34, rz: 0.15 }),
      ]);

    case "seesaw_spinner":
      // Multi-rider spinning seesaw with seats & handles
      return finalize([
        cyl(0.18, 0.24, 0.62, 6, C.charcoal, { ty: 0.31 }),
        box(3.4, 0.14, 0.22, C.steel, { ty: 0.66, rz: 0.14 }),
        box(0.45, 0.1, 0.38, C.slideBlue, { tx: -1.45, ty: 0.54 }),
        box(0.45, 0.1, 0.38, C.signalOrange, { tx: 1.45, ty: 0.9 }),
        cyl(0.04, 0.04, 0.35, 5, C.charcoal, { tx: -1.15, ty: 0.76 }),
        cyl(0.04, 0.04, 0.35, 5, C.charcoal, { tx: 1.15, ty: 1.1 }),
      ]);

    case "spider_dome":
      return finalize([
        cyl(0.4, 0.4, 0.18, 6, C.signalOrange, { ty: 3.4 }),
        cone(3.1, 3.3, 6, C.graniteLight, { ty: 1.65 }),
      ]);

    case "pyramid_climber":
      return finalize([
        cyl(0.16, 0.2, 5.4, 6, C.steel, { ty: 2.7 }),
        cone(2.9, 5.1, 8, C.ropeRed, { ty: 2.55 }),
        cyl(0.25, 0.25, 0.25, 6, C.buttercup, { ty: 5.42 }),
      ]);

    case "boat_play_structure":
      return finalize([
        box(1.8, 0.75, 3.6, C.cedar, { ty: 0.4 }),
        cone(1.25, 1.8, 4, C.cedar, { ty: 0.42, tz: -2.5, rx: -Math.PI / 2, ry: Math.PI / 4, sy: 0.62 }),
        box(1.9, 0.16, 3.7, C.slideBlue, { ty: 0.85 }),
        cyl(0.09, 0.11, 2.7, 5, C.deepBark, { ty: 1.9, tz: -0.4 }),
        box(0.08, 1.0, 1.25, C.sailWhite, { ty: 2.5, tz: 0.2 }),
      ]);

    case "outdoor_gym_station":
      return finalize([
        cyl(0.1, 0.1, 1.85, 6, C.charcoal, { ty: 0.92 }),
        box(1.2, 0.1, 0.1, C.ropeLime, { ty: 1.55 }),
        box(0.65, 0.12, 0.45, C.slideOrange, { ty: 0.65, tz: 0.45 }),
        box(0.55, 0.08, 0.55, C.steel, { ty: 0.04 }),
      ]);

    case "leaf_canopy":
      return finalize([
        cyl(0.1, 0.12, 3.2, 6, C.charcoal, { ty: 1.6 }),
        cyl(1.75, 1.75, 0.12, 6, 0xbbd9c9, { ty: 3.2, sx: 0.8, sz: 1.35, rz: 0.1 }),
      ]);

    case "shade_sail_tri":
      // Pure white base geometry — tinted green/blue/white per instance!
      return finalize([
        cyl(0.09, 0.11, 3.9, 5, C.steel, { tx: -3.2, ty: 1.95, tz: -2.2 }),
        cyl(0.09, 0.11, 4.3, 5, C.steel, { tx: 3.4, ty: 2.15, tz: -1.8 }),
        cyl(0.09, 0.11, 3.6, 5, C.steel, { tx: 0.2, ty: 1.8, tz: 3.6 }),
        cyl(4.2, 4.2, 0.12, 3, C.sailWhite, { ty: 3.92, rx: 0.06, rz: -0.05 }),
      ]);

    case "shade_sail_quad":
      return finalize([
        cyl(0.09, 0.11, 4.0, 5, C.steel, { tx: -3.2, ty: 2.0, tz: -2.8 }),
        cyl(0.09, 0.11, 4.2, 5, C.steel, { tx: 3.2, ty: 2.1, tz: -2.8 }),
        cyl(0.09, 0.11, 3.8, 5, C.steel, { tx: 3.2, ty: 1.9, tz: 2.8 }),
        cyl(0.09, 0.11, 4.1, 5, C.steel, { tx: -3.2, ty: 2.05, tz: 2.8 }),
        box(6.7, 0.12, 5.9, C.sailWhite, { ty: 3.95, rx: 0.04, rz: 0.03 }),
      ]);

    // ── Park Structures & Furnishings ───────────────────────────────────────
    case "fence_rail":
      return finalize([
        box(0.16, 1.08, 0.16, C.deepBark, { tx: -1.0, ty: 0.54 }),
        box(0.16, 1.08, 0.16, C.deepBark, { tx: 1.0, ty: 0.54 }),
        box(2.15, 0.1, 0.09, C.cedar, { ty: 0.96 }),
        box(2.15, 0.09, 0.07, C.cedar, { ty: 0.52 }),
        box(2.15, 0.09, 0.07, C.cedar, { ty: 0.18 }),
        // Vertical timber pickets / balusters for crisp playground fence feel
        box(0.06, 0.78, 0.05, C.cedar, { tx: -0.5, ty: 0.56 }),
        box(0.06, 0.78, 0.05, C.cedar, { tx: 0.0, ty: 0.56 }),
        box(0.06, 0.78, 0.05, C.cedar, { tx: 0.5, ty: 0.56 }),
      ]);

    case "safety_fence_low":
      return finalize([
        cyl(0.05, 0.05, 0.92, 5, C.charcoal, { tx: -1.0, ty: 0.46 }),
        cyl(0.05, 0.05, 0.92, 5, C.charcoal, { tx: 1.0, ty: 0.46 }),
        box(2.1, 0.06, 0.06, C.charcoal, { ty: 0.88 }),
        box(2.1, 0.04, 0.04, C.steel, { ty: 0.5 }),
        box(2.1, 0.04, 0.04, C.steel, { ty: 0.2 }),
      ]);

    case "boardwalk_post":
      return finalize([
        box(0.16, 1.05, 0.16, C.cedar, { ty: 0.52 }),
        box(0.2, 0.08, 0.2, C.deepBark, { ty: 1.06 }),
      ]);

    case "park_bench":
      return finalize([
        box(1.9, 0.1, 0.46, C.cedar, { ty: 0.46 }),
        box(1.9, 0.34, 0.08, C.cedar, { ty: 0.78, tz: -0.22, rx: -0.15 }),
        box(0.12, 0.46, 0.4, C.charcoal, { tx: -0.78, ty: 0.23 }),
        box(0.12, 0.46, 0.4, C.charcoal, { tx: 0.78, ty: 0.23 }),
      ]);

    case "picnic_table":
      return finalize([
        box(2.2, 0.1, 0.9, C.cedar, { ty: 0.78 }),
        box(2.2, 0.08, 0.32, C.cedar, { ty: 0.46, tz: -0.68 }),
        box(2.2, 0.08, 0.32, C.cedar, { ty: 0.46, tz: 0.68 }),
        box(0.12, 0.76, 1.5, C.charcoal, { tx: -0.82, ty: 0.38 }),
        box(0.12, 0.76, 1.5, C.charcoal, { tx: 0.82, ty: 0.38 }),
      ]);

    case "bbq_shelter":
      return finalize([
        box(0.2, 2.7, 0.2, C.charcoal, { tx: -2.6, ty: 1.35, tz: -1.9 }),
        box(0.2, 2.7, 0.2, C.charcoal, { tx: 2.6, ty: 1.35, tz: -1.9 }),
        box(0.2, 2.7, 0.2, C.charcoal, { tx: 2.6, ty: 1.35, tz: 1.9 }),
        box(0.2, 2.7, 0.2, C.charcoal, { tx: -2.6, ty: 1.35, tz: 1.9 }),
        // Slate-grey skillion/gable roof matching Stage 2 accessible BBQ shelter
        box(6.2, 0.18, 4.9, 0x7c868f, { ty: 2.95, rx: 0.08 }),
        box(6.3, 0.12, 0.18, C.charcoal, { ty: 3.15, tz: -2.42 }),
        // BBQ hotplate plinth
        box(1.3, 0.92, 0.85, C.granite, { tx: -1.2, ty: 0.46 }),
        box(1.0, 0.06, 0.6, C.charcoal, { tx: -1.2, ty: 0.94 }),
      ]);

    case "small_gazebo":
      return finalize([
        box(0.14, 2.5, 0.14, C.cedar, { tx: -1.45, ty: 1.25, tz: -1.45 }),
        box(0.14, 2.5, 0.14, C.cedar, { tx: 1.45, ty: 1.25, tz: -1.45 }),
        box(0.14, 2.5, 0.14, C.cedar, { tx: 1.45, ty: 1.25, tz: 1.45 }),
        box(0.14, 2.5, 0.14, C.cedar, { tx: -1.45, ty: 1.25, tz: 1.45 }),
        cone(2.6, 1.15, 4, 0x93ad8e, { ty: 3.05, ry: Math.PI / 4 }),
      ]);

    case "toilet_block":
      return finalize([
        box(6.8, 2.9, 4.8, C.sand, { ty: 1.45 }),
        box(6.9, 0.65, 4.9, C.granite, { ty: 0.32 }),
        // Sloped skillion metal roof
        box(7.8, 0.25, 5.8, C.tinRoof, { ty: 3.18, rx: 0.1 }),
        // Entry doors accent
        box(1.0, 2.1, 0.12, C.oliveCanopy, { tx: -1.4, ty: 1.05, tz: 2.42 }),
        box(1.0, 2.1, 0.12, C.oliveCanopy, { tx: 1.4, ty: 1.05, tz: 2.42 }),
      ]);

    case "drinking_fountain":
      return finalize([
        cyl(0.12, 0.15, 0.95, 6, C.steel, { ty: 0.48 }),
        cyl(0.24, 0.16, 0.12, 8, C.paleSlate, { ty: 0.96 }),
      ]);

    case "waste_basket":
      return finalize([
        cyl(0.28, 0.24, 0.88, 6, C.oliveCanopy, { ty: 0.44 }),
        cyl(0.3, 0.28, 0.12, 6, C.charcoal, { ty: 0.92 }),
      ]);

    case "bike_rack":
      return finalize([
        box(0.08, 0.78, 0.08, C.steel, { tx: -0.7, ty: 0.39 }),
        box(0.08, 0.78, 0.08, C.steel, { tx: 0.0, ty: 0.39 }),
        box(0.08, 0.78, 0.08, C.steel, { tx: 0.7, ty: 0.39 }),
        box(1.8, 0.08, 0.08, C.steel, { ty: 0.78 }),
      ]);

    case "woodfired_oven":
      return finalize([
        // Iconic Belvoir Park Community Wood-Fired Oven!
        box(2.8, 1.0, 2.4, C.brick, { ty: 0.5 }),
        ico(1.05, 1, C.graniteLight, { ty: 1.35, sy: 0.85, jitter: 0.06, seed: 91 }),
        box(0.65, 0.52, 0.22, C.charcoal, { ty: 1.25, tz: 0.95 }),
        cyl(0.18, 0.2, 1.4, 6, C.charcoal, { ty: 2.55, tz: -0.35 }),
        // Protective tiny canopy roof
        box(3.4, 0.18, 3.0, C.tinRoof, { ty: 3.1, rx: 0.08 }),
      ]);

    case "parking_bollard":
      return finalize([
        cyl(0.1, 0.12, 0.88, 6, C.cedar, { ty: 0.44 }),
        cyl(0.105, 0.105, 0.12, 6, C.buttercup, { ty: 0.72 }),
      ]);

    // ── Race Dressing (optional overlay) ────────────────────────────────────
    case "start_arch":
      return finalize([
        box(0.42, 4.6, 0.42, C.cedar, { tx: -5.2, ty: 2.3 }),
        box(0.42, 4.6, 0.42, C.cedar, { tx: 5.2, ty: 2.3 }),
        box(11.0, 0.85, 0.38, C.charcoal, { ty: 4.55 }),
        box(2.0, 0.87, 0.4, C.daisy, { tx: -3.2, ty: 4.55 }),
        box(2.0, 0.87, 0.4, C.daisy, { tx: 0.8, ty: 4.55 }),
        box(2.0, 0.87, 0.4, C.daisy, { tx: 4.0, ty: 4.55 }),
      ]);

    case "boost_chevron":
      return finalize([
        box(1.5, 0.06, 0.5, C.signalOrange, { tx: -0.55, ty: 0.03, ry: -0.55 }),
        box(1.5, 0.06, 0.5, C.signalOrange, { tx: 0.55, ty: 0.03, ry: 0.55 }),
      ]);

    case "traffic_cone":
      return finalize([
        box(0.44, 0.06, 0.44, C.charcoal, { ty: 0.03 }),
        cone(0.16, 0.58, 6, C.signalOrange, { ty: 0.32 }),
        cyl(0.085, 0.12, 0.12, 6, C.daisy, { ty: 0.32 }),
      ]);
  }
}

export function createDefaultPropProvider(): PropProvider {
  const sharedMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const cache = new Map<PropId, PropAsset>();

  return {
    getPropGeometry(propId: PropId): PropAsset {
      let existing = cache.get(propId);
      if (!existing) {
        existing = {
          geometry: buildGeometryFor(propId),
          material: sharedMaterial,
        };
        cache.set(propId, existing);
      }
      return existing;
    },
    createPropMesh(propId: PropId): THREE.Object3D {
      const asset = this.getPropGeometry(propId);
      if (!asset) return new THREE.Group();
      const mesh = new THREE.Mesh(asset.geometry, asset.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    },
  };
}
