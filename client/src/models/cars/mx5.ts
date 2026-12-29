import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getCarById, getCarColor, type CarColorId } from "@dbr/shared";
import { createLeMansPetrolCap } from "./petrolCap.js";

export interface CarRig {
  root: THREE.Group;
  bodyMeshes: THREE.Mesh[];
  wheels: { fl: THREE.Group; fr: THREE.Group; rl: THREE.Group; rr: THREE.Group };
  antennaPivot: THREE.Group;
  blobShadow: THREE.Mesh;
  triangleCount: number;
  effects?: {
    filler: THREE.Group;
    setCap(open: number): void;
    lights(brake: boolean, reverse: boolean, drift: boolean, seconds: number): void;
  };
}

function bakeGeo(
  batches: Map<THREE.Material, number[]>,
  mat: THREE.Material,
  geo: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rot?: THREE.Euler | THREE.Quaternion,
  sx = 1,
  sy = 1,
  sz = 1
): void {
  let list = batches.get(mat);
  if (!list) {
    list = [];
    batches.set(mat, list);
  }
  const v = geo.attributes.position;
  const idx = geo.index;
  const count = idx ? idx.count : v.count;
  const q =
    rot instanceof THREE.Quaternion
      ? rot
      : rot
      ? new THREE.Quaternion().setFromEuler(rot)
      : new THREE.Quaternion();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    q,
    new THREE.Vector3(sx, sy, sz)
  );
  const pt = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    pt.fromBufferAttribute(v, idx ? idx.getX(i) : i).applyMatrix4(m);
    list.push(pt.x, pt.y, pt.z);
  }
  geo.dispose();
}

function mergeWheelParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const g = part.index ? part.toNonIndexed() : part.clone();
    part.dispose();
    g.deleteAttribute("uv");
    if (!g.attributes.normal) g.computeVertexNormals();
    normalized.push(g);
  }
  const merged = mergeGeometries(normalized, false)!;
  for (const g of normalized) g.dispose();
  return merged;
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
  // Stations from nose to tail: z, half-width, centre height, crest, arch cutout.
  type Point = [number, number, number];
  const stations = [
    [-1.96,.48,.56,.55,.18],[-1.88,.66,.61,.62,.16],[-1.71,.775,.65,.72,.15],
    [-1.54,.84,.68,.78,.16],[-1.54,.84,.68,.78,.32],
    [-1.495,.85,.69,.79,.49],[-1.37,.865,.71,.81,.615],[-1.20,.87,.73,.82,.66],
    [-1.03,.86,.75,.81,.615],[-.905,.85,.76,.80,.49],[-.86,.845,.765,.795,.32],
    [-.86,.845,.765,.795,.14],[-.48,.815,.79,.79,.14],
    [.10,.80,.78,.765,.14],[.64,.82,.81,.815,.14],
    [.88,.85,.84,.86,.14],[.88,.85,.84,.86,.32],[.925,.855,.845,.87,.49],
    [1.05,.865,.85,.89,.615],[1.22,.87,.86,.90,.66],[1.39,.86,.86,.89,.615],
    [1.515,.85,.86,.875,.49],[1.56,.845,.86,.87,.32],[1.56,.845,.86,.87,.16],
    [1.78,.795,.855,.835,.18],[1.91,.68,.83,.79,.23],[1.96,.49,.815,.78,.245]
  ];
  const black = new THREE.MeshStandardMaterial({color:0x12161e,flatShading:true});
  const led = new THREE.MeshBasicMaterial({color:0x791928});
  const reverseLamp = new THREE.MeshBasicMaterial({color:0x626b76});
  const brightRed = new THREE.Color(0xff3220);
  const batches = new Map<THREE.Material,number[]>();
  function face(mat: THREE.Material, ...points: Point[]) {
    if (!batches.has(mat)) batches.set(mat, []);
    const vertices = batches.get(mat)!;
    for(let i=2;i<points.length;i++) vertices.push(...points[0],...points[i-1],...points[i]);
  }
  function beam(a:Point,b:Point,r:number,mat:THREE.Material) {
    const v=new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.clone().normalize());
    bakeGeo(batches,mat,new THREE.CylinderGeometry(r,r,v.length(),5,1,true),
      (a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,q);
  }
  for (const s of [-1,1]) {
    let prev:Point[]=[];
    stations.forEach(([z,w,h,c,y],i)=>{
      const x=s*w;
      const row:Point[]=[[0,h,z],[x*.73,c,z],[x*.93,c-.045,z],
        [x,c-.12,z],[x*(y<.3?.91:1),y,z],[s*.63,y,z]];
      if(i===0 || i===stations.length-1) face(paint,...row.slice(0,5),[0,y,z]);
      if(prev.length) {
        const upright=prev[0][2]===z;
        for(let j=upright?3:0;j<5;j++){
          if(upright && j===3) { face(paint,row[3],row[4],prev[4]); continue; }
          const cockpit=i>=13 && i<=18 && j===0;
          face(j===4?black:cockpit?charcoal:paint,prev[j],row[j],row[j+1],prev[j+1]);
        }
      }
      prev=row;
    });
    // Swept lamp housings wrap onto the front wings.
    const p=(x:number,y:number,z:number):Point=>[s*x,y,z];
    face(black,p(.365,.565,-1.968),p(.49,.526,-1.962),p(.67,.555,-1.88),p(.744,.644,-1.738),p(.585,.63,-1.92));
    face(light,p(.409,.566,-1.977),p(.508,.547,-1.966),p(.65,.568,-1.898),p(.71,.625,-1.782),p(.56,.604,-1.945));
    face(black,p(0,.46,-1.969),p(.37,.485,-1.97),p(.525,.46,-1.969),p(.415,.235,-1.971),p(0,.21,-1.972));
    face(charcoal,p(0,.19,-1.974),p(.43,.21,-1.974),p(.56,.18,-1.922),p(0,.15,-1.965));
    face(light,p(.565,.32,-1.932),p(.684,.359,-1.856),p(.684,.338,-1.856),p(.565,.30,-1.932));
    face(black,p(0,.25,1.966),p(.48,.25,1.966),p(.65,.33,1.967),p(.32,.39,1.969),p(0,.39,1.969));
    face(led,p(.46,.73,1.978),p(.72,.746,1.91),p(.60,.689,1.965),p(.46,.663,1.978));
    // Rear lamp rings batched by material (preserves brake/reverse/drift light animations!)
    for(const [radius,depth,mat] of [[.109,1.969,black],[.094,1.972,led],[.059,1.975,redLight],[.032,1.978,reverseLamp]] as const)
      bakeGeo(batches,mat,new THREE.CircleGeometry(radius,12),s*.47,.675,depth);
    beam(p(.655,.79,-.44),p(.574,1.205,.045),.035,black);
    beam(p(.65,.773,-.25),p(.879,.88,-.23),.024,black);
    bakeGeo(batches,paint,new THREE.IcosahedronGeometry(1,0),s*.903,.895,-.23,undefined,.119,.062,.085);
    bakeGeo(batches,charcoal,box(.35,.30,.14),s*.317,.896,.68,new THREE.Euler(.18,0,0));
    bakeGeo(batches,black,box(.218,.177,.126),s*.317,1.084,.726);
    bakeGeo(batches,charcoal,new THREE.TorusGeometry(.157,.031,4,6,Math.PI),s*.322,.966,.927);
    for(const offset of [-.157,.157]) beam(p(.322+offset,.82,.927),p(.322+offset,.971,.927),.031,charcoal);
    for(const z of [-1.20,1.22]){
      bakeGeo(batches,black,new THREE.CircleGeometry(.358,12),s*.63,.32,z,new THREE.Euler(0,s*Math.PI/2,0));
    }
    beam(p(.823,.701,.57),p(.832,.711,.705),.014,alloy);
  }
  face(glass,[-.655,.79,-.44],[.655,.79,-.44],[.574,1.205,.045],[-.574,1.205,.045]);
  beam([-.6,1.205,.045],[.6,1.205,.045],.036,black);
  for(const x of [.46,.558]) beam([x,.272,1.87],[x,.272,1.99],.043,alloy);
  face(black,[-.64,.16,-1.5],[.64,.16,-1.5],[.64,.16,1.5],[-.64,.16,1.5]);
  for(const [mat,vertices] of batches) {
    mat.side=THREE.DoubleSide;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.computeVertexNormals();
    const meshName = mat === redLight ? 'rear_brake_lens' : mat === reverseLamp ? 'rear_reverse_lens' : 'facets';
    add(geo,mat,meshName,0,0,0);
  }
  // Shared tire geometry + merged left/right rim+8-spoke wheel geometries (8 draw calls instead of 40!)
  const tireGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.166, 12);
  tireGeo.rotateZ(Math.PI / 2);
  const buildAlloyWheelGeo = (sign: -1 | 1): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    const rimGeo = new THREE.RingGeometry(.178, .213, 12);
    rimGeo.rotateY(sign * Math.PI / 2);
    rimGeo.translate(sign * .085, 0, 0);
    parts.push(rimGeo);
    const mat4 = new THREE.Matrix4();
    const euler = new THREE.Euler(0, 0, 0, 'XYZ');
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const spokeGeo = new THREE.PlaneGeometry(.038, .20);
      euler.set(a, sign * Math.PI / 2, 0);
      quat.setFromEuler(euler);
      pos.set(sign * .086, .093 * Math.cos(a), .093 * Math.sin(a));
      mat4.compose(pos, quat, one);
      spokeGeo.applyMatrix4(mat4);
      parts.push(spokeGeo);
    }
    return mergeWheelParts(parts);
  };
  const alloyWheelLeft = buildAlloyWheelGeo(-1);
  const alloyWheelRight = buildAlloyWheelGeo(1);

  const wheels = {} as CarRig["wheels"];
  for (const [key, x, z] of [["fl", -0.76, -1.20], ["fr", 0.76, -1.20], ["rl", -0.76, 1.22], ["rr", 0.76, 1.22]] as const) {
    const pivot = new THREE.Group();
    pivot.name = `wheel_${key}`;
    pivot.position.set(x, 0.31, z);
    root.add(pivot);
    add(tireGeo, charcoal, `tire_${key}`, 0, 0, 0, pivot);
    add(x < 0 ? alloyWheelLeft : alloyWheelRight, alloy, `rim_${key}`, 0, 0, 0, pivot);
    wheels[key] = pivot;
  }
  const antennaPivot = new THREE.Group();
  antennaPivot.name = "antenna_pivot";
  antennaPivot.position.set(0.60, 0.85, 1.52);
  root.add(antennaPivot);
  add(new THREE.CylinderGeometry(0.012, 0.018, 0.65, 5), charcoal, "antenna_whip", 0, 0.32, 0, antennaPivot);
  add(new THREE.IcosahedronGeometry(0.055, 0), accent, "antenna_tip", 0, 0.67, 0, antennaPivot);
  const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x1c2526, transparent: true, opacity: 0.23, depthWrite: false });
  const blobShadow = add(new THREE.CircleGeometry(1, 20), shadowMaterial, "blob_shadow", 0, 0.012, 0);
  blobShadow.scale.set(0.85, 1.83, 1);
  blobShadow.rotation.x = -Math.PI / 2;
  const { filler, setCap } = createLeMansPetrolCap(0.66, 0.85, 1.26, -0.25, 0.96);
  root.add(filler);
  const effects: NonNullable<CarRig["effects"]> = {
    filler,
    setCap,
    lights(brake, reverse, drift, time) {
      const pulse = drift ? 0.5 - 0.5 * Math.cos(time * 11) : 0;
      const power = brake ? 1 : pulse;
      led.color.setHex(0x791928).lerp(brightRed, power);
      redLight.emissive.setRGB(0.67 * power, 0.007 * power, 0);
      reverseLamp.color.setHex(reverse ? 0xffffff : 0x626b76);
    },
  };
  effects.lights(false, false, false, 0);
  return { root, bodyMeshes, wheels, antennaPivot, blobShadow, triangleCount, effects };
}
