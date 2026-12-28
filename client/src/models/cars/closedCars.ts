import * as THREE from "three";
import { getCarById, getCarColor, type CarColorId, type CarId } from "@dbr/shared";
import type { CarRig } from "./mx5.js";

type Shape = "xv" | "commodore";

function createClosedCar(id: CarId, shape: Shape, colorId?: CarColorId): CarRig {
  const definition = getCarById(id);
  const color = getCarColor(definition, colorId);
  const suv = shape === "xv";
  const length = definition.canonicalLength;
  const width = definition.canonicalWidth;
  const root = new THREE.Group();
  root.name = id;
  const paint = new THREE.MeshStandardMaterial({ color: color.bodyHex, flatShading: true, roughness: 0.54, metalness: 0.04 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2e3238, flatShading: true, roughness: 0.88 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x4a5d70, flatShading: true, roughness: 0.29, metalness: 0.04 });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xc8d0d8, flatShading: true, roughness: 0.66, metalness: 0.08 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9eee5, flatShading: true, roughness: 0.6 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xb9242d, flatShading: true, roughness: 0.6 });
  const tip = new THREE.MeshStandardMaterial({ color: color.accentHex, flatShading: true, roughness: 0.5 });
  const bodyMeshes: THREE.Mesh[] = [];
  let triangleCount = 0;
  function add(geometry: THREE.BufferGeometry, material: THREE.Material, name: string, x: number, y: number, z: number, parent: THREE.Group = root) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    triangleCount += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
    if (material === paint) bodyMeshes.push(mesh);
    return mesh;
  }
  const box = (w: number, h: number, l: number) => new THREE.BoxGeometry(w, h, l);
  const wheelRadius = suv ? 0.37 : 0.34;
  const axleY = wheelRadius;
  const bodyY = suv ? 0.85 : 0.70;
  const bodyHeight = suv ? 0.42 : 0.35;
  const axleZ = suv ? 1.42 : 1.59;
  add(box(width * 0.91, bodyHeight, length * 0.96), paint, "painted_body", 0, bodyY, 0);
  add(box(width * 0.83, 0.12, suv ? 1.1 : 1.42), paint, "hood", 0, bodyY + bodyHeight / 2 + 0.04, -length * 0.28);
  add(box(width * 0.82, 0.11, suv ? 0.45 : 0.9), paint, "rear_deck", 0, bodyY + bodyHeight / 2 + 0.03, length * 0.39);
  if (suv) {
    add(box(width * 0.95, 0.18, length * 0.94), dark, "lower_cladding", 0, 0.53, 0);
    add(box(width * 0.77, 0.10, 2.44), paint, "roof", 0, 1.50, 0.33);
  } else {
    add(box(width * 0.73, 0.09, 1.93), paint, "roof", 0, 1.40, -0.05);
  }
  const glassY = suv ? 1.30 : 1.17;
  const glassLength = suv ? 2.37 : 1.84;
  const glassZ = suv ? 0.33 : -0.05;
  add(box(width * 0.76, suv ? 0.38 : 0.32, glassLength), glass, "tinted_cabin", 0, glassY, glassZ);
  const windscreen = add(box(width * 0.72, suv ? 0.41 : 0.35, 0.025), glass, "windscreen", 0, glassY, glassZ - glassLength / 2 - 0.02);
  windscreen.rotation.x = suv ? -0.2 : -0.37;
  for (const side of [-1, 1]) {
    const sideName = side < 0 ? "left" : "right";
    const sideGlass = add(box(0.025, suv ? 0.37 : 0.29, glassLength * 0.86), glass, `side_windows_${sideName}`, side * width * 0.39, glassY, glassZ);
    sideGlass.rotation.z = side * (suv ? 0.06 : 0.13);
    add(box(0.055, suv ? 0.37 : 0.32, 0.055), paint, `b_pillar_${sideName}`, side * width * 0.39, glassY, glassZ + 0.1);
    add(box(0.26, 0.10, 0.20), white, `headlight_${sideName}`, side * width * 0.32, bodyY + 0.08, -length * 0.48);
    add(box(0.36, 0.13, 0.06), tail, `wraparound_taillight_${sideName}`, side * width * 0.31, bodyY + 0.11, length * 0.48);
    add(box(0.15, 0.09, 0.22), dark, `mirror_${sideName}`, side * width * 0.48, glassY - 0.13, glassZ - 0.54);
    if (suv) {
      add(box(0.045, 0.08, 2.25), dark, `roof_rail_${sideName}`, side * width * 0.32, 1.55, 0.31);
      for (const z of [-axleZ, axleZ]) add(box(0.08, 0.43, 0.74), dark, `wheel_arch_${sideName}_${z}`, side * width * 0.47, 0.50, z);
    }
  }
  add(box(suv ? 0.78 : 0.91, suv ? 0.19 : 0.17, 0.035), dark, suv ? "hex_grille" : "commodore_grille", 0, bodyY - 0.04, -length * 0.485);
  if (suv) {
    add(box(width * 0.76, 0.09, 0.26), dark, "rear_roof_spoiler", 0, 1.54, 1.43);
    add(box(0.04, 0.44, 0.035), paint, "hatch_seam", 0, 1.12, length * 0.48);
  } else {
    add(box(width * 0.75, 0.045, 0.11), paint, "rear_boot_lip", 0, 0.96, length * 0.46);
    add(new THREE.CylinderGeometry(0.047, 0.047, 0.12, 8), alloy, "exhaust", -0.57, 0.35, length * 0.49).rotation.x = Math.PI / 2;
  }
  const wheels = {} as CarRig["wheels"];
  for (const [key, side, z] of [["fl", -1, -axleZ], ["fr", 1, -axleZ], ["rl", -1, axleZ], ["rr", 1, axleZ]] as const) {
    const pivot = new THREE.Group();
    pivot.name = `wheel_${key}`;
    pivot.position.set(side * width * 0.44, axleY, z);
    root.add(pivot);
    add(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.18, 12), dark, `tire_${key}`, 0, 0, 0, pivot).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(wheelRadius * 0.57, wheelRadius * 0.57, 0.19, 10), alloy, `alloy_${key}`, 0, 0, 0, pivot).rotation.z = Math.PI / 2;
    wheels[key] = pivot;
  }
  const antennaPivot = new THREE.Group();
  antennaPivot.name = "antenna_pivot";
  antennaPivot.position.set(width * 0.29, suv ? 1.57 : 0.98, suv ? 1.24 : 1.90);
  root.add(antennaPivot);
  add(new THREE.CylinderGeometry(0.012, 0.018, 0.66, 5), dark, "antenna_whip", 0, 0.33, 0, antennaPivot);
  add(new THREE.IcosahedronGeometry(0.058, 0), tip, "antenna_tip", 0, 0.69, 0, antennaPivot);
  const blobShadow = add(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x1c2526, transparent: true, opacity: 0.23, depthWrite: false }), "blob_shadow", 0, 0.012, 0);
  blobShadow.scale.set(width * 0.53, length * 0.52, 1);
  blobShadow.rotation.x = -Math.PI / 2;
  return { root, bodyMeshes, wheels, antennaPivot, blobShadow, triangleCount };
}

export const createSubaruXv = (colorId?: CarColorId) => createClosedCar("subaru_xv", "xv", colorId);
export const createCommodore2006 = (colorId?: CarColorId) => createClosedCar("commodore_2006", "commodore", colorId);
