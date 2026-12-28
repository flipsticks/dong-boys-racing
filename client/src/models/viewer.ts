import { createSunscreen } from "./sunscreen.js";
import { fizzEffect } from "./fizz.js";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CAR_CATALOG, type CarId } from "@dbr/shared";
import { createFestiva, createI30, createHilux, createFalconUte, createMx5, createSubaruXv, createCommodore2006, type CarRig } from "./index.js";

const scene = new THREE.Scene();
scene.background = new THREE.Color("#D8E7B8");
scene.fog = new THREE.Fog("#D8E5B8", 110, 340);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
camera.position.set(5.95, 3.5, -7.36);
camera.position.multiplyScalar(Math.max(1, .86 / camera.aspect));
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
controls.target.set(0, 0.78, 0);
const views: Record<string, number[]> = {
  Front: [0,1.44,-6.5], Side: [9.65,1.42,0], Rear: [0,2.24,6.35], Tray: [5.8,5.48,7.25], Reset: [5.95,3.5,-7.36]
};
for (const [name, [x,y,z]] of Object.entries(views)) {
  const button = document.createElement("button");
  button.textContent = name;
  button.onclick = () => {
    controls.reset();
    camera.position.set(x,y,z).multiplyScalar(Math.max(1, .86 / camera.aspect));
    controls.target.set(0,.78,0);
    controls.update();
  };
  document.querySelector("header")!.append(button);
}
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
const sunscreen=createSunscreen(renderer);
let protectedCar=true;
const toggle=document.createElement("button");
function showState(){
  toggle.textContent=protectedCar?"☀ Sunscreen on":"☀ Sunscreen off";
  toggle.style.background=protectedCar?"#ffce57":"#263733";
  toggle.style.color=protectedCar?"#312408":"white";
  toggle.setAttribute("aria-pressed",String(protectedCar));
}
toggle.onclick=()=>{protectedCar=!protectedCar;showState();};
showState();
document.querySelector("header")!.append(toggle);
const panel=document.createElement("section");
panel.style.cssText="position:absolute;bottom:14px;left:50%;transform:translateX(-50%);width:max-content;max-width:90%;background:#fffdebf5;border-radius:14px;padding:10px 14px 14px;text-align:center";
document.body.append(panel);
const message=document.createElement("div");
message.style.cssText="font-size:13px;font-weight:600";
panel.append(message);
const flags={Brake:false,Reverse:false,Drift:false};
let demo: ReturnType<typeof fizzEffect>|undefined;
const now=()=>performance.now()/1000;
function loadDemo(){
  panel.hidden=!rig.effects;
  demo=rig.effects?fizzEffect(rig.effects):undefined;
  if(!demo)return;
  controls.target.set(.1,1.04,.76);
  camera.position.set(2.1,3.14,7.32).multiplyScalar(Math.max(1,.8/camera.aspect));
  controls.update();
}
for(const name of ['Brake','Reverse','Drift','Collect fizz','Boost'] as const){
  const button=document.createElement('button');
  button.textContent=name;
  button.onclick=()=>{
    if(name==='Collect fizz')demo?.collect(now());
    else if(name==='Boost')demo?.boost(now());
    else {
      flags[name]=!flags[name];
      button.setAttribute('aria-pressed',String(flags[name]));
      button.style.background=flags[name]?'#ad3924':'';
    }
  };
  panel.append(button);
}

function updateCar() {
  scene.remove(rig.root);
  const id = car.value as CarId;
  const builders: Record<string, (color: string) => CarRig> = {
    mx5_nd: createMx5, subaru_xv: createSubaruXv, commodore_2006: createCommodore2006,
    hilux_2020: createHilux, falcon_2012: createFalconUte, festiva_1999: createFestiva, i30_2015: createI30,
  };
  rig = (builders[id] ?? createMx5)(paint.value);
  scene.add(rig.root);
  updateStats();
  sunscreen.attach(rig);
  loadDemo();
}
car.value="hilux_2020"; updatePaintOptions(); updateCar();
car.addEventListener("change", () => { updatePaintOptions(); updateCar(); });
paint.addEventListener("change", updateCar);
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
function animate() {
  requestAnimationFrame(animate);
  const time=now();
  rig.effects?.lights(flags.Brake,flags.Reverse,flags.Drift,time);
  const label=demo?.update(time)||"HiLux demo · Collect fizz, then boost";
  if(message.textContent!==label)message.textContent=label;
  controls.update();
  renderer.render(scene,camera);
  if(protectedCar)sunscreen.draw(scene,camera,time);
}
animate();
