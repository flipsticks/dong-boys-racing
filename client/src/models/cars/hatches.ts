import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getCarById, getCarColor, type CarColorId, type CarId } from "@dbr/shared";
import type { CarRig } from "./mx5.js";
import { createLeMansPetrolCap } from "./petrolCap.js";

type Shape = "festiva" | "i30";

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

function createHatch(id: CarId, shape: Shape, colorId?: CarColorId): CarRig {
  const definition = getCarById(id);
  const color = getCarColor(definition, colorId);
  const ford = shape === "festiva";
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
  const wheelRadius = ford ? .282 : .318;
  const axleY = wheelRadius;
  const axleZ = ford ? 1.195 : 1.325;
  const half = length / 2, w = width / 2;
  const sill = ford ? .148 : .145;
  const belt = ford ? .878 : .981;
  const ink = new THREE.MeshStandardMaterial({color:0x131921,flatShading:true});
  const amber=new THREE.MeshBasicMaterial({color:0xff9229});
  const lens = new THREE.MeshBasicMaterial({color:0x791928});
  const reverseLamp = new THREE.MeshBasicMaterial({color:0x626b76});
  const brightRed = new THREE.Color(0xff3220);
  const lamp = new THREE.MeshBasicMaterial({color:0xe0edfa});
  type Point = [number,number,number];
  const batches = new Map<THREE.Material, number[]>();
  function face(material:THREE.Material,...pts:Point[]) {
    if(!batches.has(material)) batches.set(material,[]);
    const data=batches.get(material)!;
    for(let i=2;i<pts.length;i++) data.push(...pts[0],...pts[i-1],...pts[i]);
  }
  // Build the lower shell as a series of cross-sections, cutting the arches
  // into the actual silhouette so the wheels remain free to steer.
  const arch=wheelRadius+.038;
  const sections: number[][] = [[-half,.72,ford?.703:.769,sill+.075],
    [-half+.095,.91,ford?.746:.835,sill+.03],[-half+.31,.976,ford?.776:.891,sill]];
  for(const axle of [-axleZ,axleZ]){
    const h=axle<0?(ford?.804:.915):belt+.042;
    sections.push([axle-arch,.984,h-.022,sill]);
    for(let k=0;k<=8;k++){
      const a=k*Math.PI/8;
      sections.push([axle-arch*Math.cos(a),.984+.016*Math.sin(a),
        h+.019*Math.sin(a)-.022*Math.cos(a),axleY+arch*Math.sin(a)]);
    }
    sections.push([axle+arch,.984,h+.022,sill]);
    if(axle<0) sections.push([0,.969,belt,sill]);
  }
  sections.push([half-.29,.98,belt+.035,sill+.034],[half-.085,.91,belt+.013,sill+.08],
    [half,.72,belt-.015,sill+.09]);
  for(const s of [-1,1]){
    const p=(x:number,y:number,z:number):Point=>[s*x,y,z];
    for(const axle of [-axleZ,axleZ]){
      bakeGeo(batches,ink,new THREE.CircleGeometry(arch+.011,10,0,Math.PI),s*.61,axleY,axle,new THREE.Euler(0,s*Math.PI/2,0));
    }
    let prev:Point[]=[];
    sections.forEach(([z,f,h,y],i)=>{
      const x=w*f, base=y<axleY && Math.abs(z)<half-.29?x-.041:x;
      const row=[p(0,h,z),p(x*.81,h+.012,z),p(x*.966,h-.047,z),
        p(x,h-.115,z),p(base,y+(ford?.073:.025),z),p(base,y,z),p(.62,y,z)];
      if(!i || i===sections.length-1) face(paint,...row.slice(0,6),p(0,y,z));
      if(prev.length){
        const vertical=Math.abs(prev[0][2]-z)<.0001;
        for(let j=vertical?3:0;j<6;j++){
          const mat=j===5?ink:j===4 && !ford?dark:paint;
          if(vertical && j===3) face(paint,prev[j],prev[j+1],row[j+1]);
          else face(mat,prev[j],prev[j+1],row[j+1],row[j]);
        }
      }
      prev=row;
    });
    // Roof centre, drip rail and shoulder follow separate curves.
    const cabin=ford?[
      [-.829,.858,.719,.835],[-.23,1.335,.613,.869],[-.057,1.409,.617,.884],
      [.254,1.425,.625,.902],[.965,1.377,.612,.944],[1.481,1.109,.635,.969],[1.821,.924,.671,.898]
    ]:[
      [-1.132,.956,.766,.923],[-.401,1.359,.654,.961],[-.114,1.441,.662,.975],
      [.298,1.47,.66,1.014],[1.037,1.455,.643,1.096],[1.498,1.406,.611,1.16],[2.013,1.018,.725,1.003]
    ];
    let last:Point[]=[];
    cabin.forEach(([z,h,x,b],i)=>{
      const edge=ford?.72:.776;
      const row=[p(0,h,z),p(x-.045,h-.029,z),p(x,h-.067,z),
        p(edge,b,z),p(edge,b-.18,z)];
      if(i){
        face(i===1||i===6||(ford && i===5)?glass:paint,last[0],last[1],row[1],row[0]);
        face(paint,last[1],last[2],row[2],row[1]);
        face(i===6?paint:glass,last[2],last[3],row[3],row[2]);
        face(paint,last[3],last[4],row[4],row[3]);
      }
      last=row;
    });
    const edge=ford?.72:.776;
    const pillar=(i:number,span:number,mat:THREE.Material)=>{
      const [z,h,x,b]=cabin[i];
      face(mat,p(x+.008,h-.062,z-span),p(x+.008,h-.065,z+.025),
        p(edge+.008,b,z+.046),p(edge+.008,b,z-span+.016));
    };
    pillar(3,.068,ford?paint:ink);
    pillar(4,.046,ford?paint:ink);
    const [az,ah,ax]=cabin[1];
    face(paint,p(ax+.01,ah-.055,az),p(ax+.01,ah-.079,az+.05),
      p(edge+.01,cabin[0][3],cabin[0][0]+.12),p(edge+.01,cabin[0][3],cabin[0][0]));
    bakeGeo(batches,ford?ink:paint,new THREE.IcosahedronGeometry(1,0),s*(w+.057),belt+.081,ford?-.562:-.7,undefined,.123,.067,.083);
    bakeGeo(batches,ink,box(.179,.043,.083),s*(w-.05),belt+.037,ford?-.562:-.7);
    for(const z of ford?[.088,.864]:[.109,1.01])
      bakeGeo(batches,ford?ink:alloy,box(.04,.031,.142),s*w*(z<.5?.968:.992),belt-.102+.036*z,z);
    if(ford){
      face(paint,p(w*.983,.526,-.841),p(w*.996,.553,.844),p(w*.996,.512,.844),p(w*.983,.486,-.841));
      face(amber,p(w,.699,-.948),p(w,.697,-.866),p(w,.655,-.866),p(w,.658,-.948));
    }else{
      face(paint,p(w*.992,.44,-.962),p(w*.997,.597,.949),p(w*.997,.52,.949),p(w*.992,.417,-.962));
    }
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
        face(mat,...polygon.map(([x,y,d])=>p(x,y,Math.sign(d)*(half+.008+Math.abs(d)-1-
          Math.max(0,x-corner)*.095/(w*.19)))));
      }
    }
    if(ford){
      // Shallow oval intake, rounded lenses and amber indicators.
      wrap(ink,front(0,.674),front(.211,.671),front(.267,.628),front(.242,.58),front(.17,.563),front(0,.563));
      wrap(dark,front(.271,.609),front(.309,.69),front(.448,.735),front(.609,.715),front(.716,.656),front(.698,.571),front(.329,.564));
      wrap(lamp,front(.291,.612,-.004),front(.325,.677,-.004),front(.45,.713,-.004),front(.607,.695,-.004),front(.689,.65,-.004),front(.665,.59,-.004),front(.331,.582,-.004));
      wrap(ink,front(0,.393),front(.472,.388),front(.507,.348),front(.451,.279),front(0,.278));
      wrap(dark,front(0,.347,-.006),front(.493,.35,-.006),front(.478,.329,-.006),front(0,.328,-.006));
      wrap(amber,front(.558,.486),front(.699,.482),front(.68,.439),front(.561,.446));
      wrap(tail,rear(.493,.862),rear(.686,.866),rear(.739,.748),rear(.727,.549),rear(.514,.545));
      wrap(lens,rear(.514,.823,-.006),rear(.675,.833,-.006),rear(.722,.73,-.006),rear(.526,.717,-.006));
      wrap(amber,rear(.523,.706,-.007),rear(.718,.71,-.007),rear(.713,.652,-.007),rear(.524,.648,-.007));
      wrap(reverseLamp,rear(.532,.636,-.007),rear(.694,.636,-.007),rear(.694,.599,-.007),rear(.532,.599,-.007));
    }else{
      wrap(alloy,front(0,.726),front(.414,.726),front(.524,.587),front(.344,.262),front(0,.262));
      wrap(ink,front(0,.701,-.006),front(.404,.701,-.006),front(.497,.586,-.006),front(.335,.283,-.006),front(0,.283,-.006));
      for(const [y,x] of [[.35,.35],[.445,.402],[.542,.451],[.635,.427]])
        wrap(alloy,front(0,y,-.01),front(x,y+.009,-.01),front(x,y-.009,-.01),front(0,y-.017,-.01));
      wrap(dark,front(.434,.725),front(.792,.831),front(.815,.761),front(.705,.605),front(.562,.594));
      wrap(lamp,front(.471,.713,-.004),front(.786,.806,-.004),front(.691,.634,-.004),front(.572,.622,-.004));
      face(dark,p(.792,.829,-half+.073),p(.862,.878,-half+.354),p(.813,.739,-half+.087));
      face(lamp,p(.8,.819,-half+.073),p(.86,.861,-half+.303),p(.817,.765,-half+.087));
      wrap(ink,front(.469,.313),front(.606,.491),front(.794,.528),front(.734,.338));
      wrap(lamp,front(.53,.346,-.006),front(.643,.439,-.006),front(.747,.473,-.006),front(.702,.37,-.006));
      wrap(tail,rear(.283,.877),rear(.571,.967),rear(.803,.995),rear(.795,.815),rear(.543,.753));
      wrap(lens,rear(.317,.874,-.007),rear(.594,.946,-.007),rear(.784,.969,-.007),rear(.718,.884,-.007),rear(.505,.832,-.007));
      wrap(reverseLamp,rear(.481,.843,-.01),rear(.747,.885,-.01),rear(.698,.836,-.01),rear(.545,.798,-.01));
      face(lens,p(.796,.981,half-.068),p(.885,1.023,half-.336),p(.811,.83,half-.093));
      face(paint,p(0,1.412,1.448),p(.607,1.375,1.448),p(.628,1.355,1.696),p(0,1.41,1.721));
    }
    const plate=ford?.688:.612;
    wrap(ink,rear(0,plate),rear(.244,plate),rear(.213,plate-.166),rear(0,plate-.166));
    wrap(white,rear(0,plate-.024,-.006),rear(.183,plate-.024,-.006),rear(.183,plate-.139,-.006),rear(0,plate-.139,-.006));
    wrap(dark,rear(0,.285),rear(.61,.293),rear(.58,.231),rear(0,.231));
  }
  bakeGeo(batches,alloy,new THREE.CircleGeometry(.063,10),0,ford?.618:.635,-half-.025,new THREE.Euler(0,Math.PI,0),1.3,ford?.52:.83,1);
  face(ink,[-.68,sill,-axleZ],[.68,sill,-axleZ],[.68,sill,axleZ],[-.68,sill,axleZ]);
  for(const [mat,vertices] of batches){
    mat.side=THREE.DoubleSide;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.computeVertexNormals();
    add(geo,mat,'facets',0,0,0);
  }
  // Merged left/right wheel geometries (8 draw calls instead of 28–44!)
  const spokes = ford ? 8 : 5;
  const buildWheelPair = (side: -1 | 1): { darkGeo: THREE.BufferGeometry; alloyGeo: THREE.BufferGeometry } => {
    const darkParts: THREE.BufferGeometry[] = [];
    const alloyParts: THREE.BufferGeometry[] = [];

    const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.18, 12);
    tireGeo.rotateZ(Math.PI / 2);
    darkParts.push(tireGeo);

    const rimGeo = new THREE.RingGeometry(wheelRadius * .54, wheelRadius * .64, 12);
    rimGeo.rotateY(side * Math.PI / 2);
    rimGeo.translate(side * .092, 0, 0);
    alloyParts.push(rimGeo);

    if (ford) {
      const capGeo = new THREE.CircleGeometry(.163, 12);
      capGeo.rotateY(side * Math.PI / 2);
      capGeo.translate(side * .093, 0, 0);
      alloyParts.push(capGeo);
    }

    const mat4 = new THREE.Matrix4();
    const euler = new THREE.Euler(0, 0, 0, 'XYZ');
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < spokes; i++) {
      const a = i * Math.PI * 2 / spokes;
      const bladeGeo = new THREE.PlaneGeometry(ford ? .028 : .062, ford ? .05 : .201);
      euler.set(a, side * Math.PI / 2, 0);
      quat.setFromEuler(euler);
      pos.set(side * .094, .101 * Math.cos(a), .101 * Math.sin(a));
      mat4.compose(pos, quat, one);
      bladeGeo.applyMatrix4(mat4);
      (ford ? darkParts : alloyParts).push(bladeGeo);
    }

    return {
      darkGeo: darkParts.length === 1 ? darkParts[0] : mergeWheelParts(darkParts),
      alloyGeo: mergeWheelParts(alloyParts),
    };
  };
  const wheelLeft = buildWheelPair(-1);
  const wheelRight = buildWheelPair(1);

  const wheels = {} as CarRig["wheels"];
  for (const [key, side, z] of [["fl", -1, -axleZ], ["fr", 1, -axleZ], ["rl", -1, axleZ], ["rr", 1, axleZ]] as const) {
    const pivot = new THREE.Group();
    pivot.name = `wheel_${key}`;
    pivot.position.set(side * width * 0.44, axleY, z);
    root.add(pivot);
    const pair = side < 0 ? wheelLeft : wheelRight;
    add(pair.darkGeo, dark, `tire_${key}`, 0, 0, 0, pivot);
    add(pair.alloyGeo, alloy, `rim_${key}`, 0, 0, 0, pivot);
    wheels[key] = pivot;
  }
  const antennaPivot = new THREE.Group();
  antennaPivot.name = "antenna_pivot";
  antennaPivot.position.set(width * 0.29, ford ? 1.333 : 1.393, ford ? .81 : 1.138);
  root.add(antennaPivot);
  add(new THREE.CylinderGeometry(0.012, 0.018, 0.66, 5), dark, "antenna_whip", 0, 0.33, 0, antennaPivot);
  add(new THREE.IcosahedronGeometry(0.058, 0), tip, "antenna_tip", 0, 0.69, 0, antennaPivot);
  const blobShadow = add(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x1c2526, transparent: true, opacity: 0.23, depthWrite: false }), "blob_shadow", 0, 0.012, 0);
  blobShadow.scale.set(width * 0.53, length * 0.52, 1);
  blobShadow.rotation.x = -Math.PI / 2;
  if (!ford) root.scale.setScalar(.85);
  const { filler, setCap } = ford
    ? createLeMansPetrolCap(0.66, 0.96, 1.24, -0.26, 0.94)
    : createLeMansPetrolCap(0.72, 1.04, 1.38, -0.28, 0.98);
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

export const createFestiva = (colorId?: CarColorId) => createHatch("festiva_1999", "festiva", colorId);
export const createI30 = (colorId?: CarColorId) => createHatch("i30_2015", "i30", colorId);
