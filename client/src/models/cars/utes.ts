import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getCarById, getCarColor, type CarColorId, type CarId } from "@dbr/shared";
import type { CarRig } from "./mx5.js";
import { createLeMansPetrolCap } from "./petrolCap.js";

type Shape = "hilux" | "falcon";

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

function createUte(id: CarId, shape: Shape, colorId?: CarColorId): CarRig {
  const definition = getCarById(id);
  const color = getCarColor(definition, colorId);
  const truck = shape === "hilux";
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
  const wheelRadius = truck ? .429 : .341;
  const axleY = wheelRadius;
  const axleZ = truck ? 1.5425 : 1.552;
  const half = length / 2, w = width / 2;
  // Reduce the HiLux front overhang and wheelbase without moving the cab or bed.
  const setback = truck ? .32 : 0;
  const nose = half - setback;
  const frontAxle = -axleZ + (truck ? .17 : 0);
  const sill = truck ? .302 : .14;
  const belt = truck ? 1.187 : .974;
  const ink = new THREE.MeshStandardMaterial({color:0x131921,flatShading:true});
  const reverseLamp=new THREE.MeshBasicMaterial();
  const brightRed=new THREE.Color(0xff3220);
  const lens = new THREE.MeshBasicMaterial({color:0xec3034});
  const lamp = new THREE.MeshBasicMaterial({color:0xe0edfa});
  type Point = [number,number,number];
  const batches = new Map<THREE.Material, number[]>();
  const postTaperDetails: Array<() => void> = [];
  function face(material:THREE.Material,...pts:Point[]) {
    if(!batches.has(material)) batches.set(material,[]);
    const data=batches.get(material)!;
    for(let i=2;i<pts.length;i++) data.push(...pts[0],...pts[i-1],...pts[i]);
  }
  // Build the lower shell as a series of cross-sections, cutting the arches
  // into the actual silhouette so the wheels remain free to steer.
  const arch=wheelRadius+(truck?.048:.038);
  const segments=truck?6:8;
  const bed=truck?1.037:.443, rail=truck?1.224:1.022;
  const sections: number[][] = [[-nose,.72,truck?1.071:.797,sill+.075],
    [-nose+.095,.91,truck?1.099:.848,sill+.03],[-nose+.31,.976,truck?1.12:.876,sill]];
  for(const axle of [frontAxle,axleZ]){
    const h=axle<0?(truck?1.125:.923):belt+.042;
    sections.push([axle-arch,.984,h-.022,sill]);
    for(let k=0;k<=segments;k++){
      const a=k*Math.PI/segments;
      sections.push([axle-arch*Math.cos(a),.984+.016*Math.sin(a),
        h+.019*Math.sin(a)-.022*Math.cos(a),axleY+arch*Math.sin(a)]);
    }
    sections.push([axle+arch,.984,h+.022,sill]);
    if(axle<0) sections.push([0,.969,belt,sill],[bed,.987,rail,sill]);
  }
  sections.push([half-.29,.98,belt+.035,sill+.034],[half-.085,.91,belt+.013,sill+.08],
    [half,.72,belt-.015,sill+.09]);
  for(const s of [-1,1]){
    const p=(x:number,y:number,z:number):Point=>[s*x,y,z];
    let prev:Point[]=[];
    sections.forEach(([z,f,h,y],i)=>{
      const x=w*f, base=y<axleY && z > -nose+.29 && z<half-.29?x-.041:x;
      const row=[z>=bed?p(z===half?w*.72:.719,rail,z):p(0,h,z),p(x*.85,z>=bed?rail:h+.012,z),p(x*.966,h-.047,z),
        p(x,h-.115,z),p(base,y+(truck?.087:.025),z),p(truck && y>=axleY?base+.055:base,y,z),p(.62,y,z)];
      if(!i) face(paint,...row.slice(0,6),p(0,y,z));
      if(i===sections.length-1) face(paint,p(0,rail,z),...row.slice(1,6),p(0,y,z));
      if(z===bed) face(paint,p(0,rail,z),row[0],prev[0]);
      if(prev.length){
        const vertical=Math.abs(prev[0][2]-z)<.0001;
        for(let j=vertical?3:0;j<6;j++){
          const mat=j===5?ink:j===4 && truck?dark:paint;
          if(vertical && j===3) face(paint,prev[j],prev[j+1],row[j+1]);
          else face(mat,prev[j],prev[j+1],row[j+1],row[j]);
        }
      }
      prev=row;
    });
    // Cab stations run from the windscreen base to the back window.
    const cab=truck?[
      [-1.23,1.135,.807],[-.65,1.746,.702],[-.42,1.815,.706],
      [.071,1.815,.71],[.81,1.786,.69],[.94,1.716,.683],[.99,1.213,.79]
    ]:[
      [-1.29,.938,.804],[-.543,1.415,.65],[-.29,1.493,.66],
      [.018,1.493,.659],[.254,1.456,.65],[.319,1.396,.64],[.384,1.015,.777]
    ];
    const edge=truck?.81:.8;
    let last:Point[]=[];
    cab.forEach(([z,h,x],i)=>{
      const line=belt+.035*z;
      const row=[p(0,h,z),p(x-.05,h-.027,z),p(x,h-.068,z),p(edge,line,z),p(edge,line-.116,z)];
      if(i){
        face(i===1||i===6?glass:paint,last[0],last[1],row[1],row[0]);
        face(paint,last[1],last[2],row[2],row[1]);
        face(i>=5?paint:glass,last[2],last[3],row[3],row[2]);
        face(paint,last[3],last[4],row[4],row[3]);
      }
      last=row;
    });
    const [z0,h0,x0]=cab[1];
    face(paint,p(x0-.024,h0-.041,z0),p(x0+.012,h0-.079,z0+.054),
      p(edge+.01,belt-.049,cab[0][0]+.13),p(cab[0][2]-.048,cab[0][1]-.046,cab[0][0]));
    if(truck){
      face(ink,p(.722,1.75,-.019),p(.722,1.75,.096),p(.821,belt,.111),p(.821,belt,-.008));
      for(const axle of [frontAxle,axleZ]){
        postTaperDetails.push(()=>bakeGeo(batches,ink,new THREE.CircleGeometry(arch+.014,8,0,Math.PI),s*.619,axleY,axle,new THREE.Euler(0,s*Math.PI/2,0)));
      }
      postTaperDetails.push(()=>bakeGeo(batches,ink,box(.173,.074,1.85),s*.932,.312,.03));
    }
    {
      // Polished sports bar with angled braces behind the rear window.
      const tube=(a:Point,b:Point)=>{
        const axis=new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
        const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.clone().normalize());
        postTaperDetails.push(()=>bakeGeo(batches,truck?dark:alloy,new THREE.CylinderGeometry(.036,.036,axis.length(),5,1,true),
          (a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,q));
      };
      const top=truck?p(.693,1.731,1.115):p(.656,1.414,.494);
      tube(p(.77,rail,truck?1.129:.511),top);
      tube(top,p(0,top[1],top[2]));
      tube(top,p(.766,rail,truck?1.733:1.008));
    }
    postTaperDetails.push(()=>{
      bakeGeo(batches,truck?alloy:paint,new THREE.IcosahedronGeometry(1,0),s*(w+.085),belt+.106,-.85,undefined,.144,truck?.115:.071,.098);
      bakeGeo(batches,ink,box(.215,.045,.088),s*(w-.033),belt+.055,-.84);
      for(const z of truck?[-.14,.722]:[.032])
        bakeGeo(batches,alloy,box(.04,.032,.17),s*w*.977,belt-.126,z);
    });
    // Tub liner, squared tailgate and narrow caps around the recessed tray.
    const end=half-.135, floor=truck?.829:.723;
    const a=p(.719,rail,bed), b=p(.719,rail,end), c=p(.719,floor,end), d=p(.719,floor,bed);
    face(dark,a,b,c,d);
    face(dark,a,d,p(0,floor,bed),p(0,rail,bed));
    face(dark,b,c,p(0,floor,end),p(0,rail,end));
    face(ink,d,c,p(0,floor,end),p(0,floor,bed));
    face(paint,b,p(0,rail,end),p(0,rail,half),p(w*.72,rail,half));
    face(paint,b,p(.719,rail,half-.085),p(w*.72,rail,half));
    for(let j=1;j<=4;j++){
      const x=.149*j;
      face(dark,p(x,floor+.004,bed),p(x+.032,floor+.004,bed),p(x+.032,floor+.004,end),p(x,floor+.004,end));
    }
    const seam=bed-.012;
    face(dark,p(w*.998,sill+.11,seam),p(w*.998,sill+.11,seam+.012),p(w*.996,rail-.078,seam+.012),p(w*.996,rail-.078,seam));
    // A shallow wrap onto each wing keeps the lenses visible in profile.
    // Split graphics at the bumper corner to follow the body without intersections.
    const front=(x:number,y:number,d=0):Point=>[x,y,-1-Math.max(0,-d)];
    const rear=(x:number,y:number,d=0):Point=>[x,y,1+Math.max(0,-d)];
    function wrap(mat:THREE.Material,...points:Point[]){
      const corner=w*.72;
      for(const outer of [false,true]){
        const polygon:Point[]=[];
        points.forEach((a,i)=>{
          const b=points[(i+1)%points.length];
          if((a[0]>corner)===outer) polygon.push(a);
          if((a[0]>corner)!==(b[0]>corner)){
            const t=(corner-a[0])/(b[0]-a[0]);
            polygon.push([corner,a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])]);
          }
        });
        face(mat,...polygon.map(([x,y,d])=>p(x,y,Math.sign(d)*((d<0?nose:half)+.008+Math.abs(d)-1-
          Math.max(0,x-corner)*.095/(w*.19)))));
      }
    }
    if(truck){
      wrap(alloy,front(0,1.038),front(.475,1.038),front(.602,.669),front(.46,.493),front(0,.493));
      wrap(ink,front(0,.984,-.006),front(.449,.984,-.006),front(.548,.672,-.006),front(.422,.535,-.006),front(0,.535,-.006));
      for(const y of [.625,.718,.811,.904]) wrap(dark,front(0,y,-.012),front(.474,y,-.012),front(.47,y+.022,-.012),front(0,y+.022,-.012));
      wrap(ink,front(.453,1.01),front(.838,1.067),front(.814,.862),front(.524,.823));
      wrap(lamp,front(.494,.993,-.006),front(.816,1.027,-.006),front(.788,.955,-.006),front(.54,.938,-.006));
      wrap(dark,front(.605,.752),front(.811,.789),front(.775,.513),front(.57,.512));
      wrap(lamp,front(.65,.651,-.006),front(.751,.651,-.006),front(.751,.591,-.006),front(.65,.591,-.006));
      wrap(ink,front(0,.511),front(.769,.511),front(.72,.38),front(0,.38));
      wrap(alloy,front(0,.474,-.014),front(.463,.474,-.014),front(.37,.351,-.014),front(0,.351,-.014));
      wrap(ink,front(.077,.438,-.019),front(.291,.438,-.019),front(.272,.403,-.019),front(.077,.403,-.019));
      face(ink,p(.916,1.03,-1.123),p(.914,1.027,-.997),p(.922,.938,-1.033),p(.922,.94,-1.123));
    }else{
      wrap(ink,front(0,.733),front(.456,.733),front(.372,.618),front(0,.618));
      wrap(alloy,front(0,.731,-.004),front(.45,.731,-.004),front(.414,.709,-.004),front(0,.709,-.004));
      wrap(dark,front(.411,.751),front(.854,.832),front(.821,.589),front(.507,.578));
      for(const x of [.565,.684]){
        postTaperDetails.push(()=>bakeGeo(batches,lamp,new THREE.CircleGeometry(.051,8),s*x,.685,-nose-.018,new THREE.Euler(0,Math.PI,0)));
      }
      wrap(white,front(.749,.75,-.005),front(.827,.782,-.005),front(.79,.665,-.005),front(.751,.663,-.005));
      wrap(ink,front(0,.537),front(.349,.537),front(.505,.257),front(0,.257));
      wrap(dark,front(.508,.467),front(.805,.492),front(.769,.301),front(.58,.301));
      wrap(lamp,front(.634,.407,-.005),front(.729,.407,-.005),front(.729,.351,-.005),front(.634,.351,-.005));
    }
    const top=rail-.047, low=truck?.612:.48;
    wrap(tail,rear(.633,top),rear(.839,top),rear(.832,low),rear(.651,low));
    wrap(lens,rear(.652,top-.02,-.005),rear(.827,top-.02,-.005),rear(.811,low+.031,-.005),rear(.665,low+.031,-.005));
    wrap(reverseLamp,rear(.661,low+.187,-.009),rear(.821,low+.187,-.009),rear(.817,low+.104,-.009),rear(.664,low+.104,-.009));
    wrap(ink,rear(0,top-.045),rear(.158,top-.045),rear(.151,top-.112),rear(0,top-.112));
    wrap(truck?alloy:dark,rear(0,low-.016),rear(.8,low-.016),rear(.768,sill+.107),rear(0,sill+.107));
    wrap(ink,rear(0,low-.03,-.007),rear(.226,low-.03,-.007),rear(.225,low-.194,-.007),rear(0,low-.194,-.007));
    wrap(white,rear(0,low-.05,-.012),rear(.181,low-.05,-.012),rear(.181,low-.17,-.012),rear(0,low-.17,-.012));
  }
  postTaperDetails.push(()=>bakeGeo(batches,alloy,new THREE.CircleGeometry(.063,10),0,truck?.816:.677,-nose-.025,new THREE.Euler(0,Math.PI,0),1.37,truck?.97:.62,1));
  face(ink,[-.68,sill,frontAxle],[.68,sill,frontAxle],[.68,sill,axleZ],[-.68,sill,axleZ]);
  // Ease the bonnet and its trim into a narrower, lower nose ahead of the axle (before baking non-tapered details).
  if (truck) {
    for (const vertices of batches.values()) {
      for (let i = 0; i < vertices.length; i += 3) {
        const t = THREE.MathUtils.clamp((frontAxle - vertices[i+2]) / (frontAxle + nose), 0, 1);
        const upper = THREE.MathUtils.clamp((vertices[i+1] - .53) / .54, 0, 1);
        vertices[i] *= 1 - .052 * t * upper;
        vertices[i+1] -= .052 * t * upper;
      }
    }
  }
  for (const bake of postTaperDetails) bake();
  for(const [mat,vertices] of batches){
    mat.side=THREE.DoubleSide;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.computeVertexNormals();
    add(geo,mat,'facets',0,0,0);
  }
  // Shared tire geometry + merged left/right rim+spokes wheel geometries (8 draw calls instead of 28–32!)
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, truck ? .285 : .18, 12);
  tireGeo.rotateZ(Math.PI / 2);
  const spokes = truck ? 6 : 5;
  const buildAlloyWheelGeo = (side: -1 | 1): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    const rimGeo = new THREE.RingGeometry(wheelRadius * .54, wheelRadius * .64, truck ? 10 : 12);
    rimGeo.rotateY(side * Math.PI / 2);
    rimGeo.translate(side * (truck ? .145 : .092), 0, 0);
    parts.push(rimGeo);
    const mat4 = new THREE.Matrix4();
    const euler = new THREE.Euler(0, 0, 0, 'XYZ');
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < spokes; i++) {
      const a = i * Math.PI * 2 / spokes;
      const bladeGeo = new THREE.PlaneGeometry(truck ? .069 : .046, truck ? .239 : .212);
      euler.set(a, side * Math.PI / 2, 0);
      quat.setFromEuler(euler);
      pos.set(side * (truck ? .147 : .094), .101 * Math.cos(a), .101 * Math.sin(a));
      mat4.compose(pos, quat, one);
      bladeGeo.applyMatrix4(mat4);
      parts.push(bladeGeo);
    }
    return mergeWheelParts(parts);
  };
  const alloyWheelLeft = buildAlloyWheelGeo(-1);
  const alloyWheelRight = buildAlloyWheelGeo(1);

  const wheels = {} as CarRig["wheels"];
  for (const [key, side, z] of [["fl", -1, frontAxle], ["fr", 1, frontAxle], ["rl", -1, axleZ], ["rr", 1, axleZ]] as const) {
    const pivot = new THREE.Group();
    pivot.name = `wheel_${key}`;
    pivot.position.set(side * width * 0.44, axleY, z);
    root.add(pivot);
    add(tireGeo, truck ? ink : dark, `tire_${key}`, 0, 0, 0, pivot);
    add(side < 0 ? alloyWheelLeft : alloyWheelRight, alloy, `rim_${key}`, 0, 0, 0, pivot);
    wheels[key] = pivot;
  }
  const antennaPivot = new THREE.Group();
  antennaPivot.name = "antenna_pivot";
  antennaPivot.position.set(width * 0.29, truck ? 1.77 : 1.435, truck ? .69 : .136);
  root.add(antennaPivot);
  add(new THREE.CylinderGeometry(0.012, 0.018, 0.66, 5), dark, "antenna_whip", 0, 0.33, 0, antennaPivot);
  add(new THREE.IcosahedronGeometry(0.058, 0), tip, "antenna_tip", 0, 0.69, 0, antennaPivot);
  const blobShadow = add(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x1c2526, transparent: true, opacity: 0.23, depthWrite: false }), "blob_shadow", 0, 0.012, setback / 2);
  blobShadow.scale.set(width * 0.53, (length - setback) * 0.52, 1);
  blobShadow.rotation.x = -Math.PI / 2;
  if (truck) {
    root.scale.setScalar(1.13);
  }
  const { filler, setCap } = truck
    ? createLeMansPetrolCap(0.70, rail + 0.04, 2.02, -0.10, 1.05)
    : createLeMansPetrolCap(0.76, rail + 0.03, 1.88, -0.12, 1.02);
  root.add(filler);
  const effects: NonNullable<CarRig["effects"]> = {
    filler,
    setCap,
    lights(brake, reverse, drift, time) {
      const pulse = drift ? 0.5 - 0.5 * Math.cos(time * 11) : 0;
      const power = brake ? 1 : pulse;
      lens.color.setHex(0x791928).lerp(brightRed, power);
      tail.emissive.setRGB(0.67 * power, 0.007 * power, 0);
      reverseLamp.color.setHex(reverse ? 0xffffff : 0x626b76);
    },
  };
  effects.lights(false, false, false, 0);
  return { root, bodyMeshes, wheels, antennaPivot, blobShadow, triangleCount, effects };
}

export const createHilux = (colorId?: CarColorId) => createUte("hilux_2020", "hilux", colorId);
export const createFalconUte = (colorId?: CarColorId) => createUte("falcon_2012", "falcon", colorId);
