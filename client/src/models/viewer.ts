import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CAR_CATALOG, type CarId } from "@dbr/shared";
import { createMx5, createSubaruXv, createCommodore2006, type CarRig } from "./index.js";

const scene = new THREE.Scene();
scene.background = new THREE.Color("#D8E7B8");
scene.fog = new THREE.Fog("#D8E5B8", 110, 340);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
camera.position.set(4, 2.4, -5);
let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch {
  document.querySelector<HTMLElement>("#stats")!.textContent = "This browser has WebGL disabled. Open the viewer in a browser with WebGL enabled to inspect the car.";
  throw new Error("WebGL is unavailable in this browser");
}
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.append(renderer.domElement);
scene.add(new THREE.HemisphereLight("#EBF5FF", "#8FA85A", 0.95));
const sun = new THREE.DirectionalLight("#FFF7E0", 1.35);
sun.position.set(5, 9, -4);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: "#A4C36A", roughness: 0.9 }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, 0);
controls.enableDamping = true;
let rig: CarRig = createMx5("red");
scene.add(rig.root);
const car = document.querySelector<HTMLSelectElement>("#car")!;
const paint = document.querySelector<HTMLSelectElement>("#paint")!;
const stats = document.querySelector<HTMLElement>("#stats")!;
function updateStats() { stats.textContent = `${rig.triangleCount} triangles · ${rig.triangleCount <= 1500 ? "within" : "over"} 1,500 triangle budget`; stats.style.color = rig.triangleCount <= 1500 ? "#25332b" : "#b22222"; }
function updatePaintOptions() {
  const definition = CAR_CATALOG.find(c => c.id === car.value)!;
  document.querySelector<HTMLElement>("#car-name")!.textContent = definition.displayName;
  paint.replaceChildren(...definition.colors.map(color => {
    const option = document.createElement("option");
    option.value = color.id;
    option.textContent = color.label;
    return option;
  }));
  paint.value = definition.defaultColorId;
}
function updateCar() {
  scene.remove(rig.root);
  const id = car.value as CarId;
  rig = id === "subaru_xv" ? createSubaruXv(paint.value) : id === "commodore_2006" ? createCommodore2006(paint.value) : createMx5(paint.value);
  scene.add(rig.root);
  updateStats();
}
updatePaintOptions();
updateStats();
car.addEventListener("change", () => { updatePaintOptions(); updateCar(); });
paint.addEventListener("change", updateCar);
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); }
animate();
