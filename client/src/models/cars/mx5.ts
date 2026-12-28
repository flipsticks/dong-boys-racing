import * as THREE from "three";
import { getCarById, getCarColor, type CarColorId } from "@dbr/shared";

export interface CarRig {
  root: THREE.Group;
  bodyMeshes: THREE.Mesh[];
  wheels: { fl: THREE.Group; fr: THREE.Group; rl: THREE.Group; rr: THREE.Group };
  antennaPivot: THREE.Group;
  blobShadow: THREE.Mesh;
  triangleCount: number;
}

/** Canonical 3.92 × 1.74 metre roadster. Nose points toward -Z. */
export function createMx5(colorId?: CarColorId): CarRig {
  const root = new THREE.Group();
  root.name = "mx5_nd";
  const color = getCarColor(getCarById("mx5_nd"), colorId);
  const paint = new THREE.MeshStandardMaterial({ color: color.bodyHex, flatShading: true, roughness: 0.53, metalness: 0.04 });
  const charcoal = new THREE.MeshStandardMaterial({ color: 0x2e3238, flatShading: true, roughness: 0.88 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x4a5d70, flatShading: true, roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xc8d0d8, flatShading: true, roughness: 0.66, metalness: 0.08 });
  const light = new THREE.MeshStandardMaterial({ color: 0xf4edce, flatShading: true, roughness: 0.52 });
  const redLight = new THREE.MeshStandardMaterial({ color: 0xb51b27, flatShading: true, roughness: 0.55 });
  const accent = new THREE.MeshStandardMaterial({ color: color.accentHex, flatShading: true, roughness: 0.5 });
  const bodyMeshes: THREE.Mesh[] = [];
  let triangleCount = 0;
  function add(geometry: THREE.BufferGeometry, material: THREE.Material, name: string, x: number, y: number, z: number, parent: THREE.Group = root): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    triangleCount += geometry.index ? geometry.index.count / 3 : geometry.attributes.position.count / 3;
    if (material === paint) bodyMeshes.push(mesh);
    return mesh;
  }
  const box = (w: number, h: number, l: number) => new THREE.BoxGeometry(w, h, l);
  // Narrow upper shell and broad rocker panels preserve the ND's low stance.
  add(box(1.66, 0.24, 3.78), paint, "body_shell", 0, 0.50, 0);
  add(box(1.52, 0.12, 1.72), paint, "long_hood", 0, 0.65, -0.94);
  add(box(1.53, 0.13, 0.81), paint, "rear_deck", 0, 0.67, 1.48);
  add(box(1.43, 0.05, 1.08), charcoal, "open_cockpit", 0, 0.64, 0.38);
  for (const side of [-1, 1]) {
    add(box(0.12, 0.28, 1.15), paint, `door_sill_${side}`, side * 0.76, 0.68, 0.30);
    add(box(0.26, 0.31, 0.39), charcoal, `seat_${side}`, side * 0.37, 0.82, 0.49);
    const hoop = add(new THREE.TorusGeometry(0.16, 0.025, 5, 8, Math.PI), charcoal, `roll_hoop_${side}`, side * 0.38, 0.89, 0.87);
    hoop.rotation.z = Math.PI;
    const headlamp = add(box(0.40, 0.055, 0.16), light, `headlight_${side}`, side * 0.52, 0.63, -1.76);
    headlamp.rotation.y = side * 0.18;
    add(new THREE.CylinderGeometry(0.105, 0.105, 0.025, 10), redLight, `taillight_${side}`, side * 0.57, 0.64, 1.91).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 8), alloy, `exhaust_${side}`, side * 0.42, 0.32, 1.94).rotation.x = Math.PI / 2;
  }
  add(box(0.78, 0.11, 0.025), charcoal, "smiling_grille", 0, 0.45, -1.91);
  add(box(1.46, 0.035, 0.15), paint, "ducktail_lip", 0, 0.77, 1.84);
  const windshield = add(box(1.30, 0.35, 0.025), glass, "windshield", 0, 0.90, -0.28);
  windshield.rotation.x = -0.29;
  add(box(1.39, 0.035, 0.035), charcoal, "windshield_header", 0, 1.08, -0.33);

  const wheels = {} as CarRig["wheels"];
  for (const [key, x, z] of [["fl", -0.76, -1.20], ["fr", 0.76, -1.20], ["rl", -0.76, 1.22], ["rr", 0.76, 1.22]] as const) {
    const pivot = new THREE.Group();
    pivot.name = `wheel_${key}`;
    pivot.position.set(x, 0.31, z);
    root.add(pivot);
    const tire = add(new THREE.CylinderGeometry(0.31, 0.31, 0.17, 12), charcoal, `tire_${key}`, 0, 0, 0, pivot);
    tire.rotation.z = Math.PI / 2;
    for (let spoke = 0; spoke < 5; spoke++) {
      const a = spoke * Math.PI * 2 / 5;
      const mesh = add(box(0.012, 0.19, 0.045), alloy, `spoke_${key}_${spoke}`, x < 0 ? -0.094 : 0.094, Math.cos(a) * 0.11, Math.sin(a) * 0.11, pivot);
      mesh.rotation.x = a;
    }
    wheels[key] = pivot;
  }
  const antennaPivot = new THREE.Group();
  antennaPivot.name = "antenna_pivot";
  antennaPivot.position.set(0.60, 0.75, 1.52);
  root.add(antennaPivot);
  add(new THREE.CylinderGeometry(0.012, 0.018, 0.65, 5), charcoal, "antenna_whip", 0, 0.32, 0, antennaPivot);
  add(new THREE.IcosahedronGeometry(0.055, 0), accent, "antenna_tip", 0, 0.67, 0, antennaPivot);
  const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x1c2526, transparent: true, opacity: 0.23, depthWrite: false });
  const blobShadow = add(new THREE.CircleGeometry(1, 20), shadowMaterial, "blob_shadow", 0, 0.012, 0);
  blobShadow.scale.set(0.85, 1.83, 1);
  blobShadow.rotation.x = -Math.PI / 2;
  return { root, bodyMeshes, wheels, antennaPivot, blobShadow, triangleCount };
}
