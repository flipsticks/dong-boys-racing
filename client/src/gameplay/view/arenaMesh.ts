import * as THREE from "three";
import type { SurfaceType } from "@dbr/shared";
import type { ProvingGroundData } from "../sim/provingGround";

/**
 * Low-poly Proving Ground test arena matching STYLE_GUIDE.md:
 *  - Bright sunlit meadow green ground
 *  - Flat-shaded track loop color-coded by surface (Paved, Dirt, Timber)
 *  - Labeled infield Loose Sand & Dirt grip-test pads
 *  - Checkered start/finish gantry
 *  - Split-rail cedar perimeter fences & instanced low-poly pine trees for speed sense
 *  - Floating spinning '?' item crates
 */

export interface ArenaVisuals {
  group: THREE.Group;
  itemCrateMeshes: Map<string, THREE.Group>;
}

const SURFACE_COLORS: Record<SurfaceType, string> = {
  path_paved: "#525B66",
  path_dirt: "#B8A486",
  boardwalk: "#7E5E44",
  grass: "#A4C36A",
  sand_playground: "#D8C39A",
  water_oob: "#6EA8C4",
};

function createCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const sq = 16;
  for (let y = 0; y < canvas.height; y += sq) {
    for (let x = 0; x < canvas.width; x += sq) {
      const dark = ((x / sq) + (y / sq)) % 2 === 0;
      ctx.fillStyle = dark ? "#2E3238" : "#F7F7F2";
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

function createQuestionMarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#F59E0B";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "#FFF7ED";
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, 112, 112);

  ctx.fillStyle = "#2E3238";
  ctx.font = "900 84px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 68, 72);

  ctx.fillStyle = "#FFFBEB";
  ctx.fillText("?", 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPadLabelTexture(label: string, bgHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle dashed border
  ctx.strokeStyle = "rgba(46, 50, 56, 0.35)";
  ctx.lineWidth = 10;
  ctx.setLineDash([22, 14]);
  ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);

  ctx.fillStyle = "rgba(46, 50, 56, 0.72)";
  ctx.font = "900 38px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, canvas.width / 2, canvas.height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildTrackRibbon(world: ProvingGroundData): THREE.Group {
  const ribbonGroup = new THREE.Group();
  const wps = world.track.waypoints;
  const n = wps.length;

  // Group quad segments by SurfaceType so each surface has clean flat-shaded material
  const buckets = new Map<SurfaceType, number[]>();
  const kerbPositions: number[] = [];
  const dashPositions: number[] = [];

  for (let i = 0; i < n; i++) {
    const a = wps[i];
    const b = wps[(i + 1) % n];
    const prev = wps[(i - 1 + n) % n];
    const next = wps[(i + 2) % n];

    // Smooth tangents at a and b
    const tax = b.x - prev.x;
    const taz = b.z - prev.z;
    const tal = Math.hypot(tax, taz) || 1;
    const rax = -taz / tal;
    const raz = tax / tal;

    const tbx = next.x - a.x;
    const tbz = next.z - a.z;
    const tbl = Math.hypot(tbx, tbz) || 1;
    const rbx = -tbz / tbl;
    const rbz = tbx / tbl;

    const hwA = a.halfWidth;
    const hwB = b.halfWidth;
    const yRoad = 0.04;

    const aLx = a.x - rax * hwA;
    const aLz = a.z - raz * hwA;
    const aRx = a.x + rax * hwA;
    const aRz = a.z + raz * hwA;

    const bLx = b.x - rbx * hwB;
    const bLz = b.z - rbz * hwB;
    const bRx = b.x + rbx * hwB;
    const bRz = b.z + rbz * hwB;

    let verts = buckets.get(a.surface);
    if (!verts) {
      verts = [];
      buckets.set(a.surface, verts);
    }
    // Two upward-facing triangles (CCW looking down +Y)
    verts.push(
      aLx, yRoad, aLz,
      aRx, yRoad, aRz,
      bRx, yRoad, bRz,

      aLx, yRoad, aLz,
      bRx, yRoad, bRz,
      bLx, yRoad, bLz
    );

    // Pale slate road kerbs along both edges
    const kerbW = 0.85;
    const yKerb = 0.055;
    for (const side of [-1, 1]) {
      const iAx = a.x + rax * hwA * side;
      const iAz = a.z + raz * hwA * side;
      const oAx = a.x + rax * (hwA + kerbW) * side;
      const oAz = a.z + raz * (hwA + kerbW) * side;

      const iBx = b.x + rbx * hwB * side;
      const iBz = b.z + rbz * hwB * side;
      const oBx = b.x + rbx * (hwB + kerbW) * side;
      const oBz = b.z + rbz * (hwB + kerbW) * side;

      if (side === 1) {
        kerbPositions.push(
          iAx, yKerb, iAz, oAx, yKerb, oAz, oBx, yKerb, oBz,
          iAx, yKerb, iAz, oBx, yKerb, oBz, iBx, yKerb, iBz
        );
      } else {
        kerbPositions.push(
          oAx, yKerb, oAz, iAx, yKerb, iAz, iBx, yKerb, iBz,
          oAx, yKerb, oAz, iBx, yKerb, iBz, oBx, yKerb, oBz
        );
      }
    }

    // Alternating dashed center line on paved road
    if (a.surface === "path_paved" && i % 2 === 0) {
      const dw = 0.24;
      const yDash = 0.06;
      const dALx = a.x - rax * dw;
      const dALz = a.z - raz * dw;
      const dARx = a.x + rax * dw;
      const dARz = a.z + raz * dw;
      const dBLx = b.x - rbx * dw;
      const dBLz = b.z - rbz * dw;
      const dBRx = b.x + rbx * dw;
      const dBRz = b.z + rbz * dw;
      dashPositions.push(
        dALx, yDash, dALz, dARx, yDash, dARz, dBRx, yDash, dBRz,
        dALx, yDash, dALz, dBRx, yDash, dBRz, dBLx, yDash, dBLz
      );
    }
  }

  for (const [surface, verts] of buckets.entries()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: SURFACE_COLORS[surface],
      roughness: 0.9,
      metalness: 0.02,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    ribbonGroup.add(mesh);
  }

  if (kerbPositions.length > 0) {
    const kerbGeo = new THREE.BufferGeometry();
    kerbGeo.setAttribute("position", new THREE.Float32BufferAttribute(kerbPositions, 3));
    kerbGeo.computeVertexNormals();
    const kerbMat = new THREE.MeshStandardMaterial({
      color: "#B4C0CC",
      roughness: 0.88,
      flatShading: true,
    });
    const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
    kerbMesh.receiveShadow = true;
    ribbonGroup.add(kerbMesh);
  }

  if (dashPositions.length > 0) {
    const dashGeo = new THREE.BufferGeometry();
    dashGeo.setAttribute("position", new THREE.Float32BufferAttribute(dashPositions, 3));
    dashGeo.computeVertexNormals();
    const dashMat = new THREE.MeshBasicMaterial({ color: "#F7F7F2" });
    ribbonGroup.add(new THREE.Mesh(dashGeo, dashMat));
  }

  return ribbonGroup;
}

export function createProvingGroundVisuals(world: ProvingGroundData): ArenaVisuals {
  const group = new THREE.Group();

  // 1. Meadow Green ground base
  const groundGeo = new THREE.PlaneGeometry(420, 320);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    color: "#A4C36A",
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  group.add(ground);

  // Subtle low-contrast grid on the meadow for crisp speed perception
  const grid = new THREE.GridHelper(260, 26, "#88AA52", "#95B75D");
  grid.position.y = 0.015;
  group.add(grid);

  // 2. Track ribbon (Paved / Dirt / Timber)
  group.add(buildTrackRibbon(world));

  // 3. Infield Grip Test Pads (Loose Sand 40% & Dirt 80%)
  for (const patch of world.patches) {
    const padGeo = new THREE.PlaneGeometry(patch.width, patch.depth);
    padGeo.rotateX(-Math.PI / 2);
    const tex = createPadLabelTexture(patch.label, SURFACE_COLORS[patch.surface]);
    const padMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.92,
      flatShading: true,
    });
    const padMesh = new THREE.Mesh(padGeo, padMat);
    padMesh.position.set(patch.x, 0.035, patch.z);
    padMesh.receiveShadow = true;
    group.add(padMesh);
  }

  // 4. Start / Finish Line Strip + Simple Gantry Arch at checkpoint 0
  const startCp = world.track.checkpoints[0];
  if (startCp) {
    const startGroup = new THREE.Group();
    startGroup.position.set(startCp.center.x, 0, startCp.center.z);
    startGroup.rotation.y = Math.atan2(-startCp.forward.x, -startCp.forward.z);

    const checkerTex = createCheckerTexture();
    const stripGeo = new THREE.PlaneGeometry(18.2, 3.6);
    stripGeo.rotateX(-Math.PI / 2);
    const stripMesh = new THREE.Mesh(
      stripGeo,
      new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.85 })
    );
    stripMesh.position.y = 0.065;
    stripMesh.receiveShadow = true;
    startGroup.add(stripMesh);

    // Gantry pillars & overhead checkered banner
    const postMat = new THREE.MeshStandardMaterial({
      color: "#6E533E",
      roughness: 0.88,
      flatShading: true,
    });
    for (const side of [-10.2, 10.2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 0.9), postMat);
      post.position.set(side, 3.1, 0);
      post.castShadow = true;
      startGroup.add(post);
    }
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(21.4, 1.3, 0.7),
      new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.65 })
    );
    banner.position.set(0, 6.2, 0);
    banner.castShadow = true;
    startGroup.add(banner);

    group.add(startGroup);
  }

  // 5. Split-rail cedar perimeter fences matching colliders
  const fenceMat = new THREE.MeshStandardMaterial({
    color: "#6E533E",
    roughness: 0.9,
    flatShading: true,
  });
  const hw = world.arenaHalfWidth;
  const hd = world.arenaHalfDepth;
  const wallSpecs = [
    { x: 0, z: -hd, w: hw * 2 + 2, d: 1.2 },
    { x: 0, z: hd, w: hw * 2 + 2, d: 1.2 },
    { x: hw, z: 0, w: 1.2, d: hd * 2 + 2 },
    { x: -hw, z: 0, w: 1.2, d: hd * 2 + 2 },
  ];
  for (const w of wallSpecs) {
    const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(w.w, 0.45, w.d), fenceMat);
    lowerRail.position.set(w.x, 0.6, w.z);
    lowerRail.castShadow = true;
    lowerRail.receiveShadow = true;
    group.add(lowerRail);

    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(w.w, 0.45, w.d), fenceMat);
    upperRail.position.set(w.x, 1.55, w.z);
    upperRail.castShadow = true;
    upperRail.receiveShadow = true;
    group.add(upperRail);
  }

  // 6. Instanced low-poly pine trees & granite boulders outside the fence (2 draw calls total!)
  const treeCount = 46;
  const trunkGeo = new THREE.CylinderGeometry(0.45, 0.65, 3.0, 6);
  trunkGeo.translate(0, 1.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: "#5B4332",
    roughness: 0.92,
    flatShading: true,
  });
  const crownGeo = new THREE.ConeGeometry(2.8, 6.8, 6);
  crownGeo.translate(0, 5.6, 0);
  const crownMat = new THREE.MeshStandardMaterial({
    color: "#748458",
    roughness: 0.9,
    flatShading: true,
  });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  trunks.castShadow = true;
  crowns.castShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2;
    const rx = hw + 10 + (i % 3) * 8;
    const rz = hd + 10 + ((i + 1) % 3) * 8;
    const x = Math.cos(angle) * rx;
    const z = Math.sin(angle) * rz;
    const s = 0.85 + (i % 4) * 0.2;
    dummy.position.set(x, 0, z);
    dummy.rotation.y = i * 1.1;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    crowns.setMatrixAt(i, dummy.matrix);
  }
  group.add(trunks, crowns);

  // 7. Floating '?' arcade item crates
  const qTex = createQuestionMarkTexture();
  const crateMat = new THREE.MeshStandardMaterial({
    map: qTex,
    roughness: 0.42,
    metalness: 0.06,
    flatShading: true,
  });
  const crateGeo = new THREE.BoxGeometry(1.55, 1.55, 1.55);
  const padBaseGeo = new THREE.CylinderGeometry(1.15, 1.25, 0.12, 8);
  const padBaseMat = new THREE.MeshStandardMaterial({
    color: "#E2CC4B",
    roughness: 0.7,
    flatShading: true,
  });

  const itemCrateMeshes = new Map<string, THREE.Group>();
  for (const pad of world.track.itemPads) {
    // Ground ring stays visible even during cooldown
    const base = new THREE.Mesh(padBaseGeo, padBaseMat);
    base.position.set(pad.position.x, 0.08, pad.position.z);
    group.add(base);

    const crateHolder = new THREE.Group();
    crateHolder.position.set(pad.position.x, 1.35, pad.position.z);
    const box = new THREE.Mesh(crateGeo, crateMat);
    box.castShadow = true;
    crateHolder.add(box);

    group.add(crateHolder);
    itemCrateMeshes.set(pad.id, crateHolder);
  }

  return { group, itemCrateMeshes };
}
