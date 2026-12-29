/**
 * Procedural architectural material & CanvasTexture library for the
 * **Belvoir Park Playground** — stylized low-poly illustration aesthetic.
 *
 * Every texture is generated deterministically via a seeded PRNG (no `Math.random()`),
 * authored as a clean, sunlit, painterly low-poly render of real Belvoir Park
 * photography that harmonizes seamlessly with the flat-shaded meadow (`#A4C36A`)
 * and toy-like RC cars:
 * - Warm sunlit low-contrast stylized woodchip mulch
 * - Minimalist 3x6 interlocking mosaic rubber path with subtle 5x5 dot perforations
 * - Matte turquoise EPDM softfall & smooth charcoal slide-landing rubber
 * - Soft architectural galvanized corrugated iron roofing (zero moiré)
 * - Clean weathered silver-taupe timber slats & debarked eucalyptus logs
 * - Perforated eucalyptus-leaf laser-cut shade canopies (alpha cutout)
 * - 2-panel under-deck sensory atlas (colorful 3D numbers + speaking-tube wall)
 * - Alpha-cutout PVC chain-link fencing, crimson/black woven rope hammock & tree guard mesh
 * - 3-panel chartreuse HDPE sensory wall atlas (clean flat-illustration vector style)
 * - Clean knitted HDPE shade-cloth micro-texture with sunlit backlit translucency
 */

import * as THREE from "three";

export interface PlaygroundMaterialKit {
  woodchipMulchMat: THREE.MeshStandardMaterial;
  mosaicTilePathMat: THREE.MeshStandardMaterial;
  turquoiseSoftfallMat: THREE.MeshStandardMaterial;
  blackRubberMat: THREE.MeshStandardMaterial;
  corrugatedRoofMat: THREE.MeshStandardMaterial;
  weatheredTimberMat: THREE.MeshStandardMaterial;
  timberLogMat: THREE.MeshStandardMaterial;
  leafCanopyMat: THREE.MeshStandardMaterial;
  underDeckPanelsMat: THREE.MeshStandardMaterial;
  archSteelMat: THREE.MeshStandardMaterial;
  glossySlideMat: THREE.MeshStandardMaterial;
  chainLinkMat: THREE.MeshStandardMaterial;
  ropeHammockMat: THREE.MeshStandardMaterial;
  sensoryPanelsMat: THREE.MeshStandardMaterial;
  shadeSailMat: THREE.MeshStandardMaterial;
  treeGuardMat: THREE.MeshStandardMaterial;
  flatVertexMat: THREE.MeshStandardMaterial;
  cablesMat: THREE.MeshStandardMaterial;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Deterministic PRNG & canvas helpers
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const num = parseInt(clean, 16);
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  return a < 1 ? `rgba(${cr},${cg},${cb},${a.toFixed(3)})` : `rgb(${cr},${cg},${cb})`;
}

function shiftColor(hex: string, delta: number, a = 1): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbStr(r + delta, g + delta, b + delta, a);
}

function createCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to acquire 2D canvas context for playground texture.");
  }
  return { canvas, ctx };
}

function drawWrapped(
  w: number,
  h: number,
  x: number,
  y: number,
  margin: number,
  drawFn: (ox: number, oy: number) => void
): void {
  const xs = [0];
  const ys = [0];
  if (x < margin) xs.push(w);
  else if (x > w - margin) xs.push(-w);
  if (y < margin) ys.push(h);
  else if (y > h - margin) ys.push(-h);
  for (let ix = 0; ix < xs.length; ix++) {
    for (let iy = 0; iy < ys.length; iy++) {
      drawFn(x + xs[ix], y + ys[iy]);
    }
  }
}

function makeTexture(
  canvas: HTMLCanvasElement,
  textures: THREE.CanvasTexture[],
  opts: { repeat?: boolean; srgb?: boolean } = {}
): THREE.CanvasTexture {
  const { repeat = true, srgb = true } = opts;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  textures.push(tex);
  return tex;
}

// ---------------------------------------------------------------------------
// 1. Stylized Sunlit Woodchip Mulch (512x512 seamless tiling)
// ---------------------------------------------------------------------------

function buildWoodchipMulchTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rand = mulberry32(0x1a7f3c91);

  // Warm sunlit golden-tan matte base — harmonizes with flat-shaded meadow & sand
  ctx.fillStyle = "#DFCBA5";
  ctx.fillRect(0, 0, S, S);

  // Ultra-low-contrast stylized palette (max ±7% luminance variance, zero harsh shadows)
  const chipPalette = ["#D5BF96", "#E7D7B7", "#CCB58B", "#E2D1AE"];

  const drawStylizedChip = (
    cx: number,
    cy: number,
    len: number,
    wid: number,
    angle: number,
    taper: number,
    colorHex: string,
    jitter: number
  ) => {
    const halfL = len * 0.5;
    const halfW = wid * 0.5;
    const wLeft = halfW * taper;
    const wRight = halfW * (1.85 - taper);
    const r = Math.min(halfW * 0.45, 3.8);

    const pts: Array<[number, number]> = [
      [-halfL, -wLeft],
      [halfL, -wRight],
      [halfL, wRight],
      [-halfL, wLeft],
    ];

    const margin = halfL + 6;
    drawWrapped(S, S, cx, cy, margin, (ox, oy) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const prev = pts[(i + 3) % 4];
        const curr = pts[i];
        const next = pts[(i + 1) % 4];
        const dx1 = prev[0] - curr[0];
        const dy1 = prev[1] - curr[1];
        const l1 = Math.hypot(dx1, dy1) || 1;
        const dx2 = next[0] - curr[0];
        const dy2 = next[1] - curr[1];
        const l2 = Math.hypot(dx2, dy2) || 1;
        const rr = Math.min(r, l1 * 0.35, l2 * 0.35);
        const sx = curr[0] + (dx1 / l1) * rr;
        const sy = curr[1] + (dy1 / l1) * rr;
        const ex = curr[0] + (dx2 / l2) * rr;
        const ey = curr[1] + (dy2 / l2) * rr;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
        ctx.quadraticCurveTo(curr[0], curr[1], ex, ey);
      }
      ctx.closePath();
      ctx.fillStyle = shiftColor(colorHex, jitter);
      ctx.fill();
      ctx.restore();
    });
  };

  // ~250 clean, larger, flat geometric woodchips — zero drop shadows or dark specks
  const chipCount = 250;
  for (let i = 0; i < chipCount; i++) {
    const cx = rand() * S;
    const cy = rand() * S;
    const len = 20 + rand() * 24;
    const wid = 8.5 + rand() * 7.5;
    const angle = rand() * Math.PI * 2;
    const taper = 0.78 + rand() * 0.28;
    const colorHex = chipPalette[Math.floor(rand() * chipPalette.length)];
    const jitter = (rand() - 0.5) * 4;
    drawStylizedChip(cx, cy, len, wid, angle, taper, colorHex, jitter);
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 2. Minimalist Mosaic Perforated Tile Path (512x1024, 3x6 square tiles)
// ---------------------------------------------------------------------------

function buildMosaicTilePathTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const W = 512;
  const H = 1024;
  const COLS = 3;
  const ROWS = 6;
  const { canvas, ctx } = createCanvas(W, H);
  const rand = mulberry32(0x4b92e107);

  // Clean subtle seam color (no harsh dark grout)
  ctx.fillStyle = "#889098";
  ctx.fillRect(0, 0, W, H);

  // 3x6 Belvoir Park mosaic rhythm: clean cool-grey base + crisp matte accent tiles
  const BASE_GREY = "#A7AEB4";
  const tileGrid: string[][] = [
    [BASE_GREY, "#E8D16B", BASE_GREY], // Row 0: butter yellow
    [BASE_GREY, BASE_GREY, "#E5E0D3"], // Row 1: cream
    ["#DB5B53", BASE_GREY, BASE_GREY], // Row 2: coral red
    [BASE_GREY, "#E68D4C", BASE_GREY], // Row 3: warm apricot-orange
    [BASE_GREY, BASE_GREY, "#62A8D0"], // Row 4: sky blue
    ["#788088", BASE_GREY, BASE_GREY], // Row 5: cool slate
  ];

  for (let row = 0; row < ROWS; row++) {
    const y0 = Math.round((row * H) / ROWS);
    const y1 = Math.round(((row + 1) * H) / ROWS);
    const th = y1 - y0;

    for (let col = 0; col < COLS; col++) {
      const x0 = Math.round((col * W) / COLS);
      const x1 = Math.round(((col + 1) * W) / COLS);
      const tw = x1 - x0;

      const baseHex = tileGrid[row][col];
      const isBaseGrey = baseHex === BASE_GREY;
      const tileTint = isBaseGrey ? (rand() - 0.5) * 5 : 0;

      // Thin clean seam gap (2px inset)
      const pad = 2;
      const rx = x0 + pad;
      const ry = y0 + pad;
      const rw = tw - pad * 2;
      const rh = th - pad * 2;

      // Flat clean matte tile body (zero gritty micro-specks)
      ctx.fillStyle = shiftColor(baseHex, tileTint);
      ctx.fillRect(rx, ry, rw, rh);

      // Whisper-soft minimalist bevel highlight & shade
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.fillRect(rx, ry, rw, 2);
      ctx.fillRect(rx, ry, 2, rh);

      ctx.fillStyle = "rgba(60, 68, 76, 0.12)";
      ctx.fillRect(rx, ry + rh - 2, rw, 2);
      ctx.fillRect(rx + rw - 2, ry, 2, rh);

      // Subtle low-contrast stylized 5x5 dot perforations
      const gridN = 5;
      const innerPad = 18;
      const innerW = rw - innerPad * 2;
      const innerH = rh - innerPad * 2;
      const cellW = innerW / gridN;
      const cellH = innerH / gridN;
      const dotR = Math.min(cellW, cellH) * 0.22;

      ctx.fillStyle = "rgba(60, 68, 76, 0.22)";
      for (let gy = 0; gy < gridN; gy++) {
        for (let gx = 0; gx < gridN; gx++) {
          const cx = rx + innerPad + (gx + 0.5) * cellW;
          const cy = ry + innerPad + (gy + 0.5) * cellH;
          ctx.beginPath();
          ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 3. Clean Matte Stylized Turquoise Softfall (512x512 seamless tiling)
// ---------------------------------------------------------------------------

function buildTurquoiseSoftfallTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rand = mulberry32(0x73d4a912);

  // Clean matte aqua-turquoise base
  ctx.fillStyle = "#48B4C4";
  ctx.fillRect(0, 0, S, S);

  // 30 super-subtle large painterly soft tonal patches (zero static noise)
  const patchColors = ["#56C0CF", "#3FA4B5"];
  for (let i = 0; i < 30; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const rx = 28 + rand() * 44;
    const ry = 20 + rand() * 34;
    const rot = rand() * Math.PI;
    const col = patchColors[i & 1];
    ctx.fillStyle = shiftColor(col, 0, 0.25);
    drawWrapped(S, S, x, y, Math.max(rx, ry) + 4, (ox, oy) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  // Sparse, clean tiny pale-mint accent flecks
  const fleckColors = ["#D5F4EE", "#E6FAF6", "#C2ECE6"];
  for (let i = 0; i < 64; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 1.8 + rand() * 1.6;
    ctx.fillStyle = shiftColor(fleckColors[i % fleckColors.length], 0, 0.52);
    drawWrapped(S, S, x, y, r + 2, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 4. Clean Matte Charcoal Slide-Landing Rubber (256x256 seamless tiling)
// ---------------------------------------------------------------------------

function buildBlackRubberTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  const rand = mulberry32(0x2e88c419);

  // Smooth clean matte dark charcoal-slate
  ctx.fillStyle = "#383F48";
  ctx.fillRect(0, 0, S, S);

  // Whisper-soft large tonal warmth patches (zero noisy grit)
  const tones = ["#414953", "#31373F"];
  for (let i = 0; i < 24; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const rx = 18 + rand() * 28;
    const ry = 14 + rand() * 22;
    const rot = rand() * Math.PI;
    ctx.fillStyle = shiftColor(tones[i & 1], 0, 0.22);
    drawWrapped(S, S, x, y, Math.max(rx, ry) + 4, (ox, oy) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 5. Stylized Galvanized Corrugated Roof (512x512 seamless, no bumpMap)
// ---------------------------------------------------------------------------

function buildCorrugatedRoofTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  const img = ctx.createImageData(S, S);
  const data = img.data;

  // Clean pale galvanized silver-grey with gentle low-contrast sinusoidal ribs
  const [cr, cg, cb] = hexToRgb("#DFE3E1"); // Soft sunlit crest
  const [tr, tg, tb] = hexToRgb("#C1C7C6"); // Gentle architectural trough
  const ribs = 16; // Clean architectural pitch — zero moiré striping
  const twoPi = Math.PI * 2;

  for (let y = 0; y < S; y++) {
    const phase = (y / S) * twoPi * ribs;
    const t = 0.5 + 0.5 * Math.sin(phase);
    const r = clampByte(tr + (cr - tr) * t);
    const g = clampByte(tg + (cg - tg) * t);
    const b = clampByte(tb + (cb - tb) * t);

    for (let x = 0; x < S; x++) {
      const idx = (y * S + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle architectural sheet overlap seam
  const seamX = S * 0.5;
  ctx.fillStyle = "rgba(155, 162, 164, 0.24)";
  ctx.fillRect(seamX, 0, 2, S);
  ctx.fillStyle = "rgba(238, 242, 240, 0.26)";
  ctx.fillRect(seamX - 1.5, 0, 1.5, S);

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 6. Clean Stylized Weathered Timber Slats (512x512 seamless, no bumpMap)
// ---------------------------------------------------------------------------

function buildWeatheredTimberTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rand = mulberry32(0x61c88647);

  // Clean weathered silver-taupe architectural planks/slats (soft ±5% variation)
  const slats = 12;
  const slatW = S / slats;
  const slatPalette = ["#91887E", "#877E74", "#9A9186"];

  ctx.fillStyle = "#91887E";
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < slats; i++) {
    const x0 = i * slatW;
    const baseHex = slatPalette[(i + Math.floor(rand() * 2)) % slatPalette.length];
    const tone = (rand() - 0.5) * 4;

    ctx.fillStyle = shiftColor(baseHex, tone);
    ctx.fillRect(x0, 0, slatW + 0.5, S);

    // Subtle soft sunlit left bevel
    ctx.fillStyle = "rgba(255, 252, 245, 0.08)";
    ctx.fillRect(x0 + 1.5, 0, 2, S);

    // 2 broad ultra-low-contrast painterly vertical tonal bands (zero muddy grain noise)
    for (let b = 0; b < 2; b++) {
      const bx = x0 + 5 + rand() * (slatW - 14);
      const bw = 4 + rand() * 7;
      ctx.fillStyle =
        b === 0 ? "rgba(255, 250, 240, 0.065)" : "rgba(80, 72, 64, 0.065)";
      ctx.fillRect(bx, 0, bw, S);
    }

    // Crisp minimal thin vertical slat seam (#6D655D, alpha 0.55)
    ctx.fillStyle = "rgba(109, 101, 93, 0.55)";
    ctx.fillRect(x0, 0, 1.8, S);
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 7. Clean Stylized Debarked Eucalyptus Log (512x512 seamless, no bumpMap)
// ---------------------------------------------------------------------------

function buildTimberLogTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rand = mulberry32(0x3f10a77e);

  // Clean stylized warm debarked eucalyptus grey-taupe
  ctx.fillStyle = "#8E8478";
  ctx.fillRect(0, 0, S, S);

  // Subtle soft vertical stylized bark strokes (#7D7469, #9B9185)
  const strokePalette = ["#7D7469", "#9B9185"];
  ctx.lineCap = "round";
  for (let i = 0; i < 42; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const len = 70 + rand() * 160;
    const w = 5 + rand() * 11;
    const col = strokePalette[i & 1];
    ctx.strokeStyle = shiftColor(col, 0, 0.28 + rand() * 0.14);
    ctx.lineWidth = w;
    drawWrapped(S, S, x, y, len + w, (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(ox, oy - len * 0.5);
      ctx.lineTo(ox, oy + len * 0.5);
      ctx.stroke();
    });
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 8. Perforated Eucalyptus-Leaf Canopy Cutout (512x512 alpha mask, ClampToEdge)
// ---------------------------------------------------------------------------

function buildLeafCanopyTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);

  // Solid white mask — tinted cleanly by vertex color (#A8C2AE top / #3B3E3B underside)
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, S, S);

  // Punch crisp curved organic eucalyptus-leaf laser-cut holes across blade interior,
  // preserving a clean solid perimeter rim and solid central spine (x ~ 256).
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "rgba(0, 0, 0, 1)";

  const punchLeafCutout = (
    cx: number,
    cy: number,
    len: number,
    wid: number,
    angle: number,
    bend: number
  ) => {
    const halfL = len * 0.5;
    const halfW = wid * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-halfL, 0);
    ctx.quadraticCurveTo(0, -halfW + bend, halfL, 0);
    ctx.quadraticCurveTo(0, halfW + bend, -halfL, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  // Symmetrical-yet-organic pairs of angled eucalyptus-leaf cutouts along both sides of spine
  // Each entry: [distFromSpine, yNorm, len, wid, angleOutward, bend]
  const cutoutPairs: Array<[number, number, number, number, number, number]> = [
    // Inner column close to central spine
    [52, 0.20, 62, 22, -0.58, -5],
    [58, 0.34, 72, 25, -0.50, -6],
    [60, 0.49, 76, 26, -0.44, -6],
    [58, 0.64, 70, 24, -0.48, -5],
    [50, 0.78, 56, 20, -0.56, -4],
    // Outer column inside solid perimeter rim
    [118, 0.28, 58, 21, -0.72, -5],
    [130, 0.43, 66, 23, -0.64, -6],
    [128, 0.58, 64, 22, -0.66, -5],
    [114, 0.72, 54, 19, -0.74, -4],
    // Subtle smaller secondary leaf-bud perforations between veins
    [94, 0.19, 36, 14, -0.42, -3],
    [98, 0.36, 38, 15, -0.36, -3],
    [100, 0.52, 40, 15, -0.34, -3],
    [96, 0.67, 36, 14, -0.38, -3],
    [88, 0.81, 32, 13, -0.44, -2],
  ];

  const spineX = S * 0.5;
  for (let i = 0; i < cutoutPairs.length; i++) {
    const [dx, yn, len, wid, ang, bend] = cutoutPairs[i];
    const y = yn * S;
    // Left half of blade (pointing outward-left & slightly forward)
    punchLeafCutout(spineX - dx, y, len, wid, Math.PI - ang, -bend);
    // Right half of blade (staggered very slightly for organic hand-crafted feel)
    const yStagger = y + (i % 2 === 0 ? 7 : -7);
    punchLeafCutout(spineX + dx, yStagger, len, wid, ang, bend);
  }

  ctx.globalCompositeOperation = "source-over";
  return makeTexture(canvas, textures, { repeat: false, srgb: true });
}

// ---------------------------------------------------------------------------
// 9. Under-Deck Sensory Panels 2-Panel Atlas (512x256, ClampToEdge)
//    Left (u: 0..0.5): Raised colorful tactile numbers (1,2,3,4,5,6,7,8,10)
//    Right (u: 0.5..1.0): Cream tactile speaking-tube wall with speaker grilles
// ---------------------------------------------------------------------------

function buildUnderDeckPanelsAtlas(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const HALF = W * 0.5;
  const { canvas, ctx } = createCanvas(W, H);

  // =========================================================================
  // LEFT PANEL (u: 0..0.5): Cream Wall with Raised Stylized Numbers (step_116)
  // =========================================================================
  ctx.fillStyle = "#E5DEC9";
  ctx.fillRect(0, 0, HALF, H);

  // Subtle architectural panel edge framing
  ctx.strokeStyle = "rgba(115, 108, 95, 0.22)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, HALF - 4, H - 4);

  const drawRaisedNumber = (
    text: string,
    cx: number,
    cy: number,
    size: number,
    fillHex: string,
    rot = 0
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.font = `800 ${size}px "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Soft cast shadow for raised 3D sculptural relief
    ctx.fillStyle = "rgba(72, 66, 54, 0.24)";
    ctx.fillText(text, 4, 5);

    // Subtle extruded bevel side
    ctx.fillStyle = shiftColor(fillHex, -26);
    ctx.fillText(text, 1.8, 2.2);

    // Crisp matte front face
    ctx.fillStyle = fillHex;
    ctx.fillText(text, 0, 0);

    // Soft top-left edge highlight
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 1.2;
    ctx.strokeText(text, -0.5, -0.5);
    ctx.restore();
  };

  // Playful composition directly inspired by Belvoir Park under-deck number wall
  drawRaisedNumber("1", 56, 48, 52, "#9A9FA0", -0.04);
  drawRaisedNumber("6", 54, 106, 62, "#6AA2C6", 0.03);
  drawRaisedNumber("5", 124, 68, 72, "#7E8580", -0.03);
  drawRaisedNumber("8", 198, 46, 44, "#3B4248", 0.05);
  drawRaisedNumber("3", 174, 128, 86, "#6C8D78", 0.02);
  drawRaisedNumber("4", 72, 188, 84, "#D6A43A", -0.03);
  drawRaisedNumber("2", 112, 206, 72, "#F5F0E4", 0.04);
  drawRaisedNumber("10", 162, 212, 42, "#5E804E", -0.04);
  drawRaisedNumber("7", 214, 198, 66, "#363D44", 0.03);

  // =========================================================================
  // RIGHT PANEL (u: 0.5..1.0): Cream Speaking-Tube Tactile Sensory Wall
  // =========================================================================
  ctx.fillStyle = "#E4DCC6";
  ctx.fillRect(HALF, 0, HALF, H);

  ctx.strokeStyle = "rgba(115, 108, 95, 0.22)";
  ctx.lineWidth = 4;
  ctx.strokeRect(HALF + 2, 2, HALF - 4, H - 4);

  // Clean curved pipe reliefs running across the tactile sensory wall
  const drawReliefPipe = (
    drawPath: () => void,
    colorHex: string,
    width: number
  ) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Soft cast shadow
    ctx.save();
    ctx.translate(3, 4);
    ctx.strokeStyle = "rgba(68, 62, 52, 0.22)";
    ctx.lineWidth = width;
    ctx.beginPath();
    drawPath();
    ctx.stroke();
    ctx.restore();

    // Darker rim / pipe underside
    ctx.strokeStyle = shiftColor(colorHex, -24);
    ctx.lineWidth = width;
    ctx.beginPath();
    drawPath();
    ctx.stroke();

    // Main matte pipe body
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = width - 3;
    ctx.beginPath();
    drawPath();
    ctx.stroke();

    // Clean sunlit highlight strip along pipe
    ctx.strokeStyle = shiftColor(colorHex, 26, 0.55);
    ctx.lineWidth = Math.max(2, width * 0.22);
    ctx.beginPath();
    drawPath();
    ctx.stroke();
  };

  // Curved speaking-tube pipes connecting circular grilles
  drawReliefPipe(() => {
    ctx.moveTo(HALF + 68, 86);
    ctx.bezierCurveTo(HALF + 68, 165, HALF + 148, 42, HALF + 188, 96);
  }, "#6F8E84", 15);

  drawReliefPipe(() => {
    ctx.moveTo(HALF + 188, 96);
    ctx.bezierCurveTo(HALF + 220, 155, HALF + 165, 212, HALF + 122, 184);
  }, "#D6A84C", 14);

  drawReliefPipe(() => {
    ctx.moveTo(HALF + 68, 86);
    ctx.bezierCurveTo(HALF + 32, 145, HALF + 62, 206, HALF + 122, 184);
  }, "#6C98B4", 13);

  // Circular speaking-tube speaker grilles
  const drawSpeakerGrille = (cx: number, cy: number, radius: number, ringHex: string) => {
    // Drop shadow
    ctx.fillStyle = "rgba(62, 56, 46, 0.25)";
    ctx.beginPath();
    ctx.arc(cx + 3, cy + 4, radius + 2, 0, Math.PI * 2);
    ctx.fill();

    // Outer architectural bezel ring
    ctx.fillStyle = ringHex;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    // Brushed aluminum/cream inner grille plate
    ctx.fillStyle = "#C6CDD0";
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.78, 0, Math.PI * 2);
    ctx.fill();

    // Clean concentric acoustic perforation dots
    ctx.fillStyle = "#3A424A";
    ctx.beginPath();
    ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
    ctx.fill();

    const innerDots = 6;
    for (let i = 0; i < innerDots; i++) {
      const a = (i / innerDots) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(a) * radius * 0.34,
        cy + Math.sin(a) * radius * 0.34,
        2.5,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    const outerDots = 12;
    for (let i = 0; i < outerDots; i++) {
      const a = (i / outerDots) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(a) * radius * 0.6,
        cy + Math.sin(a) * radius * 0.6,
        2.2,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  };

  drawSpeakerGrille(HALF + 68, 86, 28, "#3B434A");
  drawSpeakerGrille(HALF + 188, 96, 26, "#4D6D64");
  drawSpeakerGrille(HALF + 122, 184, 29, "#3B434A");

  // Clean corner mounting bolts on both panels
  const bolts: Array<[number, number]> = [
    [16, 16], [HALF - 16, 16], [16, H - 16], [HALF - 16, H - 16],
    [HALF + 16, 16], [W - 16, 16], [HALF + 16, H - 16], [W - 16, H - 16],
  ];
  for (const [bx, by] of bolts) {
    ctx.fillStyle = "#9BA3A8";
    ctx.beginPath();
    ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#525A60";
    ctx.beginPath();
    ctx.arc(bx, by, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  return makeTexture(canvas, textures, { repeat: false, srgb: true });
}

// ---------------------------------------------------------------------------
// 10. Alpha-Cutout Black Chain-Link Fence (256x256 seamless)
// ---------------------------------------------------------------------------

function buildChainLinkTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  // 8x8 diamond cells (32px pitch): crisp at close range and survives mipmapping cleanly
  const cells = 8;
  const step = S / cells;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const drawWireFamily = (slopeSign: 1 | -1) => {
    for (let k = -cells - 2; k <= cells * 2 + 2; k++) {
      const x0 = -step;
      const y0 = slopeSign === 1 ? x0 + k * step : -x0 + k * step;
      const x1 = S + step;
      const y1 = slopeSign === 1 ? x1 + k * step : -x1 + k * step;

      // Main charcoal/black PVC-coated wire
      ctx.strokeStyle = "#1E2226";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      // Subtle metallic/PVC sunlit edge highlight
      ctx.strokeStyle = "#3A4047";
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(x0 - 0.6, y0 - 0.6);
      ctx.lineTo(x1 - 0.6, y1 - 0.6);
      ctx.stroke();
    }
  };

  drawWireFamily(1);
  drawWireFamily(-1);

  // Subtle twisted diamond knuckle thickening at wire crossings
  const halfStep = step * 0.5;
  for (let j = -1; j <= cells * 2 + 1; j++) {
    for (let i = -1; i <= cells * 2 + 1; i++) {
      if (((i + j) & 1) !== 0) continue;
      const cx = i * halfStep;
      const cy = j * halfStep;
      ctx.fillStyle = "#191C20";
      ctx.beginPath();
      ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 11. Alpha-Cutout Woven Crimson & Black Rope Hammock (512x512 seamless)
// ---------------------------------------------------------------------------

function buildRopeHammockTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  // 6x6 seamless diagonal diamond climbing net (step = 85.333px)
  const cells = 6;
  const step = S / cells;
  const halfStep = step * 0.5;

  const drawBraidedRope = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    coreColor: string,
    hiColor: string,
    shadowColor: string
  ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;

    // Outer dark edge for crisp alpha cutout
    ctx.strokeStyle = shadowColor;
    ctx.lineWidth = 13.0;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Main cylindrical rope body
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 10.2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Twisted braided-strand diagonal highlights along rope
    const strandPitch = 9.5;
    const count = Math.ceil(dist / strandPitch);
    for (let i = 0; i <= count; i++) {
      const d = i * strandPitch;
      const px = x0 + ux * d;
      const py = y0 + uy * d;

      ctx.strokeStyle = hiColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(px - ux * 2.5 - nx * 3.8, py - uy * 2.5 - ny * 3.8);
      ctx.lineTo(px + ux * 2.8 + nx * 3.4, py + uy * 2.8 + ny * 3.4);
      ctx.stroke();

      ctx.strokeStyle = shadowColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + ux * 1.6 - nx * 4.2, py + uy * 1.6 - ny * 4.2);
      ctx.lineTo(px + ux * 6.2 + nx * 3.8, py + uy * 6.2 + ny * 3.8);
      ctx.stroke();
    }
  };

  // Family B (slope -1): black climbing ropes
  for (let m = -2; m <= cells * 2 + 2; m++) {
    const x0 = -step;
    const y0 = -x0 + m * step;
    const x1 = S + step;
    const y1 = -x1 + m * step;
    drawBraidedRope(x0, y0, x1, y1, "#22262B", "#464D56", "#111316");
  }

  // Family A (slope +1): crimson-red climbing ropes
  for (let k = -cells - 2; k <= cells + 2; k++) {
    const x0 = -step;
    const y0 = x0 + k * step;
    const x1 = S + step;
    const y1 = x1 + k * step;
    drawBraidedRope(x0, y0, x1, y1, "#A62B2C", "#D04B4C", "#651617");
  }

  // Dark molded connector knots/clamps at every rope intersection
  for (let j = -1; j <= cells * 2 + 1; j++) {
    for (let i = -1; i <= cells * 2 + 1; i++) {
      if (((i + j) & 1) !== 0) continue;
      const cx = i * halfStep;
      const cy = j * halfStep;

      ctx.fillStyle = "#16191D";
      ctx.beginPath();
      ctx.arc(cx, cy, 9.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#262B31";
      ctx.beginPath();
      ctx.arc(cx, cy, 7.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#48505A";
      ctx.beginPath();
      ctx.arc(cx - 2.0, cy - 2.0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 12. 3-Panel Chartreuse Sensory Wall Atlas (1024x512, ClampToEdge)
//     Clean flat-illustration vector style
// ---------------------------------------------------------------------------

function buildSensoryPanelsAtlas(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const { canvas, ctx } = createCanvas(W, H);

  const panelBounds: Array<[number, number]> = [
    [0, Math.round(W / 3)],
    [Math.round(W / 3), Math.round((2 * W) / 3)],
    [Math.round((2 * W) / 3), W],
  ];

  // Clean matte chartreuse/lime-green HDPE panel backdrop + bevels + corner bolts
  for (let p = 0; p < 3; p++) {
    const [x0, x1] = panelBounds[p];
    const pw = x1 - x0;

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#97C429");
    grad.addColorStop(0.55, "#8DB824");
    grad.addColorStop(1, "#82AC20");
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, pw, H);

    // Subtle panel edge seam & top/bottom trim
    ctx.fillStyle = "rgba(30, 42, 12, 0.28)";
    ctx.fillRect(x0, 0, 4, H);
    ctx.fillRect(x1 - 4, 0, 4, H);
    ctx.fillRect(x0, H - 5, pw, 5);
    ctx.fillStyle = "rgba(218, 245, 118, 0.32)";
    ctx.fillRect(x0 + 4, 0, pw - 8, 4);

    // Corner mounting bolts
    const boltOffsets: Array<[number, number]> = [
      [x0 + 22, 24],
      [x1 - 22, 24],
      [x0 + 22, H - 26],
      [x1 - 22, H - 26],
    ];
    for (const [bx, by] of boltOffsets) {
      ctx.fillStyle = "rgba(28, 38, 12, 0.32)";
      ctx.beginPath();
      ctx.arc(bx + 1.5, by + 2, 7.0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#B8C0C4";
      ctx.beginPath();
      ctx.arc(bx, by, 6.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#525A60";
      ctx.beginPath();
      ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Helper for clean stylized tactile sliding knobs
  const drawKnob = (cx: number, cy: number, radius: number, colorHex: string) => {
    ctx.fillStyle = "rgba(18, 24, 10, 0.34)";
    ctx.beginPath();
    ctx.arc(cx + 2.5, cy + 3.5, radius + 1.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = shiftColor(colorHex, -36);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = colorHex;
    ctx.beginPath();
    ctx.arc(cx - 0.8, cy - 0.8, radius * 0.86, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
    ctx.beginPath();
    ctx.ellipse(
      cx - radius * 0.28,
      cy - radius * 0.3,
      radius * 0.32,
      radius * 0.2,
      -0.6,
      0,
      Math.PI * 2
    );
    ctx.fill();
  };

  // =========================================================================
  // PANEL 1 (u: 0..1/3): Curved Pipe-Maze Channels + Bright Sliding Knobs
  // =========================================================================
  {
    const [x0, x1] = panelBounds[0];
    const pw = x1 - x0;
    const px = (f: number) => x0 + f * pw;
    const py = (f: number) => f * H;

    const strokeMazeTrack = (drawPath: () => void) => {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      ctx.strokeStyle = "#DFE4D2";
      ctx.lineWidth = 20;
      ctx.beginPath();
      drawPath();
      ctx.stroke();

      ctx.strokeStyle = "#242B30";
      ctx.lineWidth = 14;
      ctx.beginPath();
      drawPath();
      ctx.stroke();
    };

    strokeMazeTrack(() => {
      ctx.moveTo(px(0.16), py(0.16));
      ctx.lineTo(px(0.16), py(0.36));
      ctx.quadraticCurveTo(px(0.16), py(0.44), px(0.28), py(0.44));
      ctx.lineTo(px(0.46), py(0.44));
      ctx.quadraticCurveTo(px(0.56), py(0.44), px(0.56), py(0.34));
      ctx.lineTo(px(0.56), py(0.22));
      ctx.quadraticCurveTo(px(0.56), py(0.14), px(0.70), py(0.14));
      ctx.lineTo(px(0.84), py(0.14));
      ctx.lineTo(px(0.84), py(0.36));
      ctx.quadraticCurveTo(px(0.84), py(0.46), px(0.72), py(0.46));
      ctx.lineTo(px(0.68), py(0.46));
      ctx.lineTo(px(0.68), py(0.68));
      ctx.quadraticCurveTo(px(0.68), py(0.78), px(0.82), py(0.78));
      ctx.lineTo(px(0.82), py(0.88));
    });

    strokeMazeTrack(() => {
      ctx.moveTo(px(0.34), py(0.14));
      ctx.lineTo(px(0.34), py(0.30));
      ctx.moveTo(px(0.28), py(0.44));
      ctx.lineTo(px(0.28), py(0.62));
      ctx.quadraticCurveTo(px(0.28), py(0.70), px(0.16), py(0.70));
      ctx.lineTo(px(0.16), py(0.86));
      ctx.lineTo(px(0.48), py(0.86));
      ctx.quadraticCurveTo(px(0.56), py(0.86), px(0.56), py(0.74));
      ctx.lineTo(px(0.56), py(0.60));
      ctx.lineTo(px(0.44), py(0.60));
    });

    const ports: Array<[number, number]> = [
      [px(0.44), py(0.24)],
      [px(0.72), py(0.28)],
      [px(0.42), py(0.74)],
      [px(0.82), py(0.60)],
    ];
    for (const [hx, hy] of ports) {
      ctx.fillStyle = "#DFE4D2";
      ctx.beginPath();
      ctx.arc(hx, hy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#242B30";
      ctx.beginPath();
      ctx.arc(hx, hy, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    drawKnob(px(0.16), py(0.24), 17, "#F2CF2E");
    drawKnob(px(0.56), py(0.26), 16, "#2E84CC");
    drawKnob(px(0.84), py(0.25), 17, "#EB7A24");
    drawKnob(px(0.38), py(0.44), 16, "#DC3E36");
    drawKnob(px(0.24), py(0.70), 17, "#EB7A24");
    drawKnob(px(0.68), py(0.58), 16, "#F2CF2E");
    drawKnob(px(0.48), py(0.86), 17, "#2E84CC");
    drawKnob(px(0.80), py(0.80), 16, "#DC3E36");
  }

  // =========================================================================
  // PANEL 2 (u: 1/3..2/3): Wooden Labyrinth Disc + Metallic Slider Bar
  // =========================================================================
  {
    const [x0, x1] = panelBounds[1];
    const pw = x1 - x0;
    const cx = x0 + pw * 0.5;
    const cy = 202;
    const discR = 114;

    ctx.fillStyle = "rgba(24, 34, 10, 0.34)";
    ctx.beginPath();
    ctx.arc(cx + 5, cy + 7, discR + 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#483A26";
    ctx.beginPath();
    ctx.arc(cx, cy, discR + 3, 0, Math.PI * 2);
    ctx.fill();

    const discGrad = ctx.createRadialGradient(
      cx - discR * 0.25,
      cy - discR * 0.25,
      10,
      cx,
      cy,
      discR
    );
    discGrad.addColorStop(0, "#DEC28B");
    discGrad.addColorStop(0.7, "#CCAE74");
    discGrad.addColorStop(1, "#B2935A");
    ctx.fillStyle = discGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, discR - 2, 0, Math.PI * 2);
    ctx.clip();

    const ringRadii = [96, 76, 56, 36];
    const ringGaps: Array<[number, number]> = [
      [0.3, 3.4],
      [1.8, 5.1],
      [0.9, 4.1],
      [2.6, 5.7],
    ];
    ctx.lineCap = "round";
    for (let rIdx = 0; rIdx < ringRadii.length; rIdx++) {
      const r = ringRadii[rIdx];
      const [g1, g2] = ringGaps[rIdx];
      const gapSpan = 0.38;

      const drawArc = (a0: number, a1: number) => {
        ctx.strokeStyle = "#3B2E1E";
        ctx.lineWidth = 8.0;
        ctx.beginPath();
        ctx.arc(cx, cy, r, a0, a1);
        ctx.stroke();

        ctx.strokeStyle = "#221A11";
        ctx.lineWidth = 4.0;
        ctx.beginPath();
        ctx.arc(cx, cy, r, a0, a1);
        ctx.stroke();
      };

      drawArc(g1 + gapSpan, g2 - gapSpan);
      drawArc(g2 + gapSpan, g1 + Math.PI * 2 - gapSpan);
    }

    const radials: Array<[number, number, number]> = [
      [0.75, 56, 96],
      [2.35, 36, 76],
      [3.85, 56, 96],
      [5.35, 36, 76],
    ];
    for (const [ang, r0, r1] of radials) {
      ctx.strokeStyle = "#2E2417";
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }

    const holes: Array<[number, number]> = [
      [0.2, 86],
      [1.4, 66],
      [2.9, 86],
      [4.5, 66],
      [5.8, 46],
      [2.0, 46],
    ];
    for (const [ang, dist] of holes) {
      const hx = cx + Math.cos(ang) * dist;
      const hy = cy + Math.sin(ang) * dist;
      ctx.fillStyle = "#231B12";
      ctx.beginPath();
      ctx.arc(hx, hy, 6.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#E0C48D";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.fillStyle = "#525A60";
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#C8D0D4";
    ctx.beginPath();
    ctx.arc(cx - 1, cy - 1, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3E454A";
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const boxW = pw * 0.72;
    const boxH = 92;
    const boxX = cx - boxW * 0.5;
    const boxY = 358;

    ctx.fillStyle = "rgba(22, 32, 10, 0.34)";
    ctx.beginPath();
    ctx.roundRect(boxX + 3, boxY + 4, boxW, boxH, 10);
    ctx.fill();

    ctx.fillStyle = "#282E34";
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 10);
    ctx.fill();

    ctx.strokeStyle = "#B8C2C8";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const barYs = [boxY + 26, boxY + 66];
    for (let b = 0; b < barYs.length; b++) {
      const by = barYs[b];
      const barX = boxX + 18;
      const barW = boxW - 36;
      const barH = 18;

      const metalGrad = ctx.createLinearGradient(0, by - barH * 0.5, 0, by + barH * 0.5);
      metalGrad.addColorStop(0, "#A4ACB2");
      metalGrad.addColorStop(0.32, "#EDF2F5");
      metalGrad.addColorStop(0.65, "#CDD4DA");
      metalGrad.addColorStop(1, "#6C757C");

      ctx.fillStyle = metalGrad;
      ctx.beginPath();
      ctx.roundRect(barX, by - barH * 0.5, barW, barH, 6);
      ctx.fill();

      const beadX = b === 0 ? barX + barW * 0.34 : barX + barW * 0.68;
      ctx.fillStyle = "#1E2328";
      ctx.beginPath();
      ctx.roundRect(beadX - 11, by - 12, 22, 24, 5);
      ctx.fill();
      ctx.fillStyle = "#D6DDE2";
      ctx.beginPath();
      ctx.roundRect(beadX - 7, by - 9, 14, 18, 3);
      ctx.fill();
    }
  }

  // =========================================================================
  // PANEL 3 (u: 2/3..1): Organic Branching Tree / Flower Cutout Tracks
  // =========================================================================
  {
    const [x0, x1] = panelBounds[2];
    const pw = x1 - x0;
    const px = (f: number) => x0 + f * pw;
    const py = (f: number) => f * H;

    const strokeBranch = (drawPath: () => void, width = 14) => {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      ctx.strokeStyle = "#E6DEC8";
      ctx.lineWidth = width + 6;
      ctx.beginPath();
      drawPath();
      ctx.stroke();

      ctx.strokeStyle = "#242A2E";
      ctx.lineWidth = width;
      ctx.beginPath();
      drawPath();
      ctx.stroke();
    };

    strokeBranch(() => {
      ctx.moveTo(px(0.50), py(0.90));
      ctx.bezierCurveTo(px(0.46), py(0.70), px(0.54), py(0.50), px(0.50), py(0.24));
    }, 16);

    strokeBranch(() => {
      ctx.moveTo(px(0.49), py(0.72));
      ctx.bezierCurveTo(px(0.32), py(0.68), px(0.20), py(0.60), px(0.17), py(0.44));
    }, 13);

    strokeBranch(() => {
      ctx.moveTo(px(0.51), py(0.46));
      ctx.bezierCurveTo(px(0.36), py(0.42), px(0.24), py(0.30), px(0.22), py(0.18));
    }, 12);

    strokeBranch(() => {
      ctx.moveTo(px(0.50), py(0.68));
      ctx.bezierCurveTo(px(0.68), py(0.65), px(0.78), py(0.54), px(0.83), py(0.40));
    }, 13);

    strokeBranch(() => {
      ctx.moveTo(px(0.51), py(0.42));
      ctx.bezierCurveTo(px(0.65), py(0.36), px(0.74), py(0.26), px(0.79), py(0.17));
    }, 12);

    const drawPetalMotif = (
      cx: number,
      cy: number,
      rot: number,
      rx: number,
      ry: number,
      fillHex: string
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);

      ctx.fillStyle = "rgba(22, 32, 10, 0.34)";
      ctx.beginPath();
      ctx.ellipse(2.5, 3.5, rx + 2, ry + 2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#262B30";
      ctx.beginPath();
      ctx.ellipse(0, 0, rx + 3, ry + 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = fillHex;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#262B30";
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(rx, ry) * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawPetalMotif(px(0.22), py(0.62), -0.45, 22, 15, "#E5859B");
    drawPetalMotif(px(0.77), py(0.56), 0.5, 21, 14, "#EFE6D2");
    drawPetalMotif(px(0.34), py(0.28), -0.6, 18, 13, "#EDD054");
    drawPetalMotif(px(0.68), py(0.28), 0.55, 19, 13, "#E5859B");

    drawKnob(px(0.50), py(0.21), 19, "#EFE6D2");
    drawKnob(px(0.18), py(0.44), 16, "#E5859B");
    drawKnob(px(0.23), py(0.18), 15, "#EFE6D2");
    drawKnob(px(0.83), py(0.40), 16, "#EDD054");
    drawKnob(px(0.79), py(0.17), 15, "#E5859B");
    drawKnob(px(0.49), py(0.58), 16, "#EDD054");
  }

  return makeTexture(canvas, textures, { repeat: false, srgb: true });
}

// ---------------------------------------------------------------------------
// 13. Clean Woven HDPE Shade-Cloth Micro-Texture (256x256 seamless, vertex-tinted)
// ---------------------------------------------------------------------------

function buildShadeSailTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);

  // Near-white neutral knitted shade-cloth base so vertex colors stay vivid & luminous
  ctx.fillStyle = "#F5F7F7";
  ctx.fillRect(0, 0, S, S);

  // Clean subtle knitted warp/weft HDPE monofilament weave (exact 4px pitch)
  const pitch = 4;
  for (let y = 0; y < S; y += pitch) {
    ctx.fillStyle = "rgba(190, 198, 202, 0.26)";
    ctx.fillRect(0, y, S, 1.4);
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.fillRect(0, y + 1.4, S, 1.2);
  }
  for (let x = 0; x < S; x += pitch) {
    ctx.fillStyle = "rgba(184, 192, 196, 0.22)";
    ctx.fillRect(x, 0, 1.3, S);
  }

  // Subtle knitted pinhole micro-pores at alternating warp/weft intersections
  for (let y = 0; y < S; y += pitch) {
    const offset = ((y / pitch) & 1) * (pitch * 0.5);
    for (let x = 0; x < S; x += pitch) {
      const px = (x + offset) % S;
      ctx.fillStyle = "rgba(164, 174, 180, 0.22)";
      ctx.fillRect(px + 1, y + 1, 1.5, 1.5);
    }
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// 14. Alpha-Cutout Black Wire-Mesh Tree Guard (256x256 seamless)
// ---------------------------------------------------------------------------

function buildTreeGuardTexture(textures: THREE.CanvasTexture[]): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = createCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  // Fine black welded rectangular wire mesh (16 vertical x 8 horizontal = 16x32px cells)
  const vCount = 16;
  const hCount = 8;
  const dx = S / vCount;
  const dy = S / hCount;

  // Vertical wires
  for (let i = 0; i < vCount; i++) {
    const x = i * dx;
    ctx.fillStyle = "#1B1F24";
    ctx.fillRect(x - 1.3, 0, 2.6, S);
    if (x < 2) ctx.fillRect(S - 1.3, 0, 1.3, S);
    ctx.fillStyle = "#363D45";
    ctx.fillRect(x - 0.6, 0, 0.8, S);
  }

  // Horizontal wires
  for (let j = 0; j < hCount; j++) {
    const y = j * dy;
    ctx.fillStyle = "#1B1F24";
    ctx.fillRect(0, y - 1.3, S, 2.6);
    if (y < 2) ctx.fillRect(0, S - 1.3, S, 1.3);
    ctx.fillStyle = "#363D45";
    ctx.fillRect(0, y - 0.6, S, 0.8);
  }

  // Subtle welded wire intersection beads
  for (let j = 0; j < hCount; j++) {
    for (let i = 0; i < vCount; i++) {
      ctx.fillStyle = "#15181C";
      ctx.fillRect(i * dx - 1.8, j * dy - 1.8, 3.6, 3.6);
    }
  }

  return makeTexture(canvas, textures, { repeat: true, srgb: true });
}

// ---------------------------------------------------------------------------
// Public Kit Factory
// ---------------------------------------------------------------------------

export function createPlaygroundMaterialKit(): PlaygroundMaterialKit {
  const textures: THREE.CanvasTexture[] = [];
  const materials: THREE.MeshStandardMaterial[] = [];

  const trackMat = (mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    materials.push(mat);
    return mat;
  };

  const woodchipTex = buildWoodchipMulchTexture(textures);
  const mosaicTileTex = buildMosaicTilePathTexture(textures);
  const turquoiseTex = buildTurquoiseSoftfallTexture(textures);
  const blackRubberTex = buildBlackRubberTexture(textures);
  const corrugatedTex = buildCorrugatedRoofTexture(textures);
  const weatheredTimberTex = buildWeatheredTimberTexture(textures);
  const timberLogTex = buildTimberLogTexture(textures);
  const leafCanopyTex = buildLeafCanopyTexture(textures);
  const underDeckPanelsTex = buildUnderDeckPanelsAtlas(textures);
  const chainLinkTex = buildChainLinkTexture(textures);
  const ropeHammockTex = buildRopeHammockTexture(textures);
  const sensoryAtlasTex = buildSensoryPanelsAtlas(textures);
  const shadeSailTex = buildShadeSailTexture(textures);
  const treeGuardTex = buildTreeGuardTexture(textures);

  const woodchipMulchMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: woodchipTex,
      roughness: 0.92,
      metalness: 0,
    })
  );

  const mosaicTilePathMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: mosaicTileTex,
      roughness: 0.86,
      metalness: 0,
    })
  );

  const turquoiseSoftfallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: turquoiseTex,
      roughness: 0.88,
      metalness: 0,
    })
  );

  const blackRubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: blackRubberTex,
      roughness: 0.9,
      metalness: 0,
    })
  );

  const corrugatedRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: corrugatedTex,
      roughness: 0.55,
      metalness: 0.16,
      side: THREE.DoubleSide,
      flatShading: false,
    })
  );

  const weatheredTimberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: weatheredTimberTex,
      roughness: 0.88,
      metalness: 0,
      side: THREE.DoubleSide,
      flatShading: false,
    })
  );

  const timberLogMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: timberLogTex,
      roughness: 0.87,
      metalness: 0,
      flatShading: false,
    })
  );

  const leafCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leafCanopyTex,
      alphaTest: 0.42,
      transparent: false,
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.04,
    })
  );

  const underDeckPanelsMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: underDeckPanelsTex,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );

  const archSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.44,
      metalness: 0.22,
      flatShading: false,
    })
  );

  const glossySlideMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.05,
      flatShading: false,
      side: THREE.DoubleSide,
    })
  );

  const chainLinkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: chainLinkTex,
      alphaTest: 0.42,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.2,
    })
  );

  const ropeHammockMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: ropeHammockTex,
      alphaTest: 0.4,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0,
    })
  );

  const sensoryPanelsMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: sensoryAtlasTex,
      roughness: 0.52,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  );

  const shadeSailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: shadeSailTex,
      vertexColors: true,
      roughness: 0.8,
      metalness: 0,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide,
      flatShading: false,
    })
  );
  // Sunlit backlit translucency so overhead sails glow vibrantly from underneath
  shadeSailMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
       totalEmissiveRadiance += diffuseColor.rgb * 0.36;`
    );
  };
  shadeSailMat.customProgramCacheKey = () => "belvoir_shade_sail_translucent_v1";

  const treeGuardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: treeGuardTex,
      alphaTest: 0.4,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.15,
    })
  );

  const flatVertexMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: true,
      roughness: 0.86,
      metalness: 0.04,
    })
  );

  const cablesMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      flatShading: false,
      roughness: 0.55,
      metalness: 0.35,
    })
  );

  const dispose = (): void => {
    for (const tex of textures) {
      tex.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
  };

  return {
    woodchipMulchMat,
    mosaicTilePathMat,
    turquoiseSoftfallMat,
    blackRubberMat,
    corrugatedRoofMat,
    weatheredTimberMat,
    timberLogMat,
    leafCanopyMat,
    underDeckPanelsMat,
    archSteelMat,
    glossySlideMat,
    chainLinkMat,
    ropeHammockMat,
    sensoryPanelsMat,
    shadeSailMat,
    treeGuardMat,
    flatVertexMat,
    cablesMat,
    dispose,
  };
}
