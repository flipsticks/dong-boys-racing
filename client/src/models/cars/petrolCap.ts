import * as THREE from "three";

const sharedCollarMat = new THREE.MeshStandardMaterial({
  color: 0xe2e8f0,
  flatShading: true,
  roughness: 0.34,
  metalness: 0.24,
});
sharedCollarMat.userData.shared = true;

const sharedBoreMat = new THREE.MeshStandardMaterial({
  color: 0x11161f,
  flatShading: true,
  roughness: 0.9,
});
sharedBoreMat.userData.shared = true;

const sharedTabMat = new THREE.MeshStandardMaterial({
  color: 0xef4444,
  flatShading: true,
  roughness: 0.48,
});
sharedTabMat.userData.shared = true;

// Cached module-scope geometries (zero per-car allocation!)
const collarGeo = new THREE.CylinderGeometry(0.165, 0.192, 0.075, 10);
collarGeo.userData.shared = true;

const ringGeo = new THREE.TorusGeometry(0.118, 0.022, 6, 10);
ringGeo.userData.shared = true;

const intakeGeo = new THREE.CircleGeometry(0.114, 10);
intakeGeo.userData.shared = true;

const capGeo = new THREE.CylinderGeometry(0.156, 0.162, 0.044, 10);
capGeo.userData.shared = true;

const tabGeo = new THREE.BoxGeometry(0.06, 0.034, 0.11);
tabGeo.userData.shared = true;

const REST_GLOW = new THREE.Color(0xd99b26);
const ACTIVE_GLOW = new THREE.Color(0xfff176);

/**
 * Attempt C — Chunky Le Mans brushed-alloy racing flip-cap with glowing golden Fizz ring
 * & red quick-release tab. Mounts cleanly onto curved rear haunches across all 7 cars.
 */
export function createLeMansPetrolCap(
  x: number,
  y: number,
  z: number,
  tiltZ = -0.22,
  scale = 1.0
): { filler: THREE.Group; setCap: (open: number) => void } {
  const filler = new THREE.Group();
  filler.name = "fizz_filler";
  filler.position.set(x, y, z);
  filler.rotation.z = tiltZ;
  filler.scale.setScalar(scale);

  const collar = new THREE.Mesh(collarGeo, sharedCollarMat);
  collar.name = "fizz_collar";
  filler.add(collar);

  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const innerRing = new THREE.Mesh(ringGeo, glowMat);
  innerRing.name = "fizz_glow_ring";
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 0.039;
  filler.add(innerRing);

  const bore = new THREE.Mesh(intakeGeo, sharedBoreMat);
  bore.name = "intake";
  bore.rotation.x = -Math.PI / 2;
  bore.position.y = 0.04;
  filler.add(bore);

  const hinge = new THREE.Group();
  hinge.name = "fizz_hinge";
  hinge.position.set(0, 0.042, -0.16);
  filler.add(hinge);

  const lid = new THREE.Mesh(capGeo, sharedCollarMat);
  lid.name = "fizz_cap";
  lid.position.set(0, 0.02, 0.16);
  hinge.add(lid);

  const tab = new THREE.Mesh(tabGeo, sharedTabMat);
  tab.name = "fizz_tab";
  tab.position.set(0, 0.044, 0.30);
  hinge.add(tab);

  function setCap(open: number): void {
    const t = THREE.MathUtils.clamp(open, 0, 1);
    hinge.rotation.x = -1.92 * t;
    glowMat.color.copy(REST_GLOW).lerp(ACTIVE_GLOW, t);
  }
  setCap(0);

  return { filler, setCap };
}
