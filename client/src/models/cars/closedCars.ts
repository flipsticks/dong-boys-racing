import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getCarById, getCarColor, type CarColorId, type CarId } from "@dbr/shared";
import type { CarRig } from "./mx5.js";
import { createLeMansPetrolCap } from "./petrolCap.js";

type Shape = "xv" | "commodore";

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
  const wheelRadius = suv ? .35 : .337;
  const axleY = wheelRadius;
  const axleZ = suv ? 1.333 : 1.458;
  const half = length / 2, w = width / 2;
  const sill = suv ? .215 : .145;
  const belt = suv ? 1.035 : .965;
  const ink = new THREE.MeshStandardMaterial({color:0x131921,flatShading:true});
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
  const sections: number[][] = [[-half,.72,suv?.89:.765,sill+.075],
    [-half+.095,.91,suv?.943:.819,sill+.03],[-half+.31,.976,suv?.969:.865,sill]];
  for(const axle of [-axleZ,axleZ]){
    const h=axle<0?(suv?.99:.917):belt+.042;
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
    let prev:Point[]=[];
    sections.forEach(([z,f,h,y],i)=>{
      const x=w*f, base=y<axleY && Math.abs(z)<half-.29?x-.041:x;
      const row=[p(0,h,z),p(x*.81,h+.012,z),p(x*.966,h-.047,z),
        p(x,h-.115,z),p(base,y+(suv?.073:.025),z),p(base,y,z),p(.62,y,z)];
      if(!i || i===sections.length-1) face(paint,...row.slice(0,6),p(0,y,z));
      if(prev.length){
        const vertical=Math.abs(prev[0][2]-z)<.0001;
        for(let j=vertical?3:0;j<6;j++){
          const mat=j===5?ink:j===4 && suv?dark:paint;
          if(vertical && j===3) face(paint,prev[j],prev[j+1],row[j+1]);
          else face(mat,prev[j],prev[j+1],row[j+1],row[j]);
        }
      }
      prev=row;
    });
    // Roof centre, drip rail and shoulder follow separate curves.
    const cabin=suv?[
      [-1.035,1.00,.748,.99],[-.30,1.506,.637,1.017],[-.08,1.561,.648,1.028],
      [.34,1.58,.649,1.046],[1.26,1.566,.645,1.083],[1.69,1.51,.616,1.096],[2.077,1.06,.725,1.048]
    ]:[
      [-1.19,.94,.789,.922],[-.427,1.382,.645,.96],[-.18,1.449,.653,.968],
      [.28,1.47,.664,.99],[.86,1.435,.64,1.016],[1.09,1.359,.622,1.038],[1.802,1.011,.76,1.006]
    ];
    let last:Point[]=[];
    cabin.forEach(([z,h,x,b],i)=>{
      const edge=suv?.775:.822;
      const row=[p(0,h,z),p(x-.045,h-.029,z),p(x,h-.067,z),
        p(edge,b,z),p(edge,b-.1,z)];
      if(i){
        face(i===1||i===6?glass:paint,last[0],last[1],row[1],row[0]);
        face(paint,last[1],last[2],row[2],row[1]);
        face(i===6?paint:glass,last[2],last[3],row[3],row[2]);
        face(paint,last[3],last[4],row[4],row[3]);
      }
      last=row;
    });
    const edge=suv?.775:.822;
    const pillar=(i:number,span:number,mat:THREE.Material)=>{
      const [z,h,x,b]=cabin[i];
      face(mat,p(x+.008,h-.062,z-span),p(x+.008,h-.065,z+.025),
        p(edge+.008,b,z+.046),p(edge+.008,b,z-span+.016));
    };
    pillar(3,.068,ink);
    pillar(4,suv?.04:.11,suv?ink:paint);
    const [az,ah,ax]=cabin[1];
    face(paint,p(ax+.01,ah-.055,az),p(ax+.01,ah-.079,az+.05),
      p(edge+.01,cabin[0][3],cabin[0][0]+.12),p(edge+.01,cabin[0][3],cabin[0][0]));
    if(!suv) face(paint,p(.644,1.383,.756),p(.629,1.301,1.09),p(.834,1.028,1.17),p(.833,1.016,1.01));
    bakeGeo(batches,paint,new THREE.IcosahedronGeometry(1,0),s*(w+.063),belt+.094,-.68,undefined,.137,.078,.107);
    bakeGeo(batches,ink,box(.196,.043,.093),s*(w-.047),belt+.044,-.67);
    for(const z of [.105,suv?1.02:1.09])
      bakeGeo(batches,suv?paint:alloy,box(.039,.03,.151),s*w*(z<.5?.969:.99),belt-.148,z);
    if(suv){
      face(dark,p(.55,1.51,-.289),p(.55,1.636,-.017),p(.55,1.633,1.443),p(.55,1.49,1.69));
      bakeGeo(batches,dark,box(.058,.047,1.485),s*.55,1.623,.715);
      face(paint,p(0,1.518,1.66),p(.63,1.49,1.66),p(.64,1.48,1.877),p(0,1.51,1.902));
    }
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
        face(mat,...polygon.map(([x,y,d])=>p(x,y,Math.sign(d)*(half+.008+Math.abs(d)-1-
          Math.max(0,x-corner)*.095/(w*.19)))));
      }
    }
    if(suv){
      wrap(ink,front(0,.842),front(.339,.842),front(.432,.737),front(.323,.574),front(0,.574));
      wrap(alloy,front(0,.754,-.005),front(.397,.797,-.005),front(.35,.741,-.005),front(0,.701,-.005));
      wrap(dark,front(0,.532),front(.561,.532),front(.77,.595,.104),front(.769,.286,.103),front(0,.273));
      wrap(ink,front(0,.49,-.006),front(.38,.49,-.006),front(.47,.352,-.006),front(0,.352,-.006));
      wrap(alloy,front(0,.349,-.008),front(.49,.349,-.008),front(.409,.294,-.008),front(0,.294,-.008));
      wrap(ink,front(.397,.807),front(.665,.897),front(.82,.889,.249),front(.799,.68,.075),front(.469,.659));
      wrap(lamp,front(.474,.773,-.007),front(.658,.804,-.007),front(.799,.852,.172),front(.77,.723,.056),front(.5,.706,-.007));
      wrap(white,front(.585,.442,-.008),front(.668,.454,-.008),front(.668,.386,-.008),front(.585,.382,-.008));
      wrap(tail,rear(.325,.991),rear(.67,1.009),rear(.825,1.005,.294),rear(.817,.797,.09),rear(.45,.765));
      wrap(lens,rear(.35,.977,-.006),rear(.668,.992,-.006),rear(.812,.995,.069),rear(.734,.916,.024),rear(.445,.895,-.006));
      wrap(reverseLamp,rear(.471,.869,-.01),rear(.672,.89,-.01),rear(.652,.839,-.01),rear(.504,.822,-.01));
    } else {
      wrap(ink,front(0,.738),front(.45,.738),front(.336,.538),front(0,.538));
      wrap(alloy,front(0,.735,-.006),front(.47,.752,-.006),front(.426,.708,-.006),front(0,.678,-.006));
      wrap(dark,front(.433,.746),front(.695,.799),front(.861,.79,.259),front(.853,.564,.094),front(.519,.561));
      wrap(lamp,front(.474,.729,-.006),front(.694,.765,-.006),front(.836,.758,.195),front(.835,.606,.079),front(.531,.597,-.006));
      wrap(ink,front(0,.435),front(.396,.435),front(.479,.263),front(0,.263));
      wrap(dark,front(.514,.429),front(.794,.429,.05),front(.756,.282,.036),front(.564,.282));
      wrap(lamp,front(.621,.392,-.005),front(.707,.392,-.005),front(.707,.328,-.005),front(.621,.328,-.005));
      wrap(tail,rear(.369,.888),rear(.698,.959),rear(.871,.928,.265),rear(.858,.666,.096),rear(.592,.633));
      wrap(lens,rear(.41,.874,-.005),rear(.699,.929,-.005),rear(.858,.889,.074),rear(.81,.803,.046),rear(.498,.79,-.005));
      wrap(reverseLamp,rear(.527,.767,-.009),rear(.808,.776,.037),rear(.78,.719,.03),rear(.568,.713,-.009));
    }
    wrap(dark,rear(0,suv?.51:.351),rear(.65,suv?.51:.351),rear(.8,.37,.061),rear(0,sill+.07));
    wrap(ink,rear(0,.746),rear(.257,.746),rear(.224,.572),rear(0,.572));
    wrap(alloy,rear(0,.711,-.004),rear(.185,.711,-.004),rear(.185,.612,-.004),rear(0,.612,-.004));
  }
  if(!suv){
    bakeGeo(batches,alloy,new THREE.CylinderGeometry(.049,.049,.159,8,1,true),-.579,.237,2.39,new THREE.Euler(Math.PI/2,0,0));
    bakeGeo(batches,paint,box(1.42,.039,.108),0,.995,2.364);
  }
  bakeGeo(batches,alloy,new THREE.CircleGeometry(.063,10),0,suv?.734:.637,-half-.025,new THREE.Euler(0,Math.PI,0),suv?1.38:1,suv?.75:1,1);
  face(ink,[-.68,sill,-axleZ],[.68,sill,-axleZ],[.68,sill,axleZ],[-.68,sill,axleZ]);
  for(const [mat,vertices] of batches){
    mat.side=THREE.DoubleSide;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.computeVertexNormals();
    add(geo,mat,'facets',0,0,0);
  }
  // Shared tire geometry + merged left/right rim+spokes wheel geometries (8 draw calls instead of 28–36!)
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.18, 12);
  tireGeo.rotateZ(Math.PI / 2);
  const spokes = suv ? 5 : 7;
  const buildAlloyWheelGeo = (side: -1 | 1): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    const rimGeo = new THREE.RingGeometry(wheelRadius * .54, wheelRadius * .64, 12);
    rimGeo.rotateY(side * Math.PI / 2);
    rimGeo.translate(side * .092, 0, 0);
    parts.push(rimGeo);
    const mat4 = new THREE.Matrix4();
    const euler = new THREE.Euler(0, 0, 0, 'XYZ');
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < spokes; i++) {
      const a = i * Math.PI * 2 / spokes;
      const bladeGeo = new THREE.PlaneGeometry(suv ? .082 : .046, .212);
      euler.set(a, side * Math.PI / 2, 0);
      quat.setFromEuler(euler);
      pos.set(side * .094, .101 * Math.cos(a), .101 * Math.sin(a));
      mat4.compose(pos, quat, one);
      bladeGeo.applyMatrix4(mat4);
      parts.push(bladeGeo);
    }
    return mergeWheelParts(parts);
  };
  const alloyWheelLeft = buildAlloyWheelGeo(-1);
  const alloyWheelRight = buildAlloyWheelGeo(1);

  const wheels = {} as CarRig["wheels"];
  for (const [key, side, z] of [["fl", -1, -axleZ], ["fr", 1, -axleZ], ["rl", -1, axleZ], ["rr", 1, axleZ]] as const) {
    const pivot = new THREE.Group();
    pivot.name = `wheel_${key}`;
    pivot.position.set(side * width * 0.44, axleY, z);
    root.add(pivot);
    add(tireGeo, dark, `tire_${key}`, 0, 0, 0, pivot);
    add(side < 0 ? alloyWheelLeft : alloyWheelRight, alloy, `rim_${key}`, 0, 0, 0, pivot);
    wheels[key] = pivot;
  }
  const antennaPivot = new THREE.Group();
  antennaPivot.name = "antenna_pivot";
  antennaPivot.position.set(width * 0.29, suv ? 1.54 : 0.99, suv ? 1.24 : 1.90);
  root.add(antennaPivot);
  add(new THREE.CylinderGeometry(0.012, 0.018, 0.66, 5), dark, "antenna_whip", 0, 0.33, 0, antennaPivot);
  add(new THREE.IcosahedronGeometry(0.058, 0), tip, "antenna_tip", 0, 0.69, 0, antennaPivot);
  const blobShadow = add(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x1c2526, transparent: true, opacity: 0.23, depthWrite: false }), "blob_shadow", 0, 0.012, 0);
  blobShadow.scale.set(width * 0.53, length * 0.52, 1);
  blobShadow.rotation.x = -Math.PI / 2;
  const { filler, setCap } = suv
    ? createLeMansPetrolCap(0.75, 1.12, 1.46, -0.28, 1.0)
    : createLeMansPetrolCap(0.76, 1.02, 1.56, -0.24, 1.02);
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

export const createSubaruXv = (colorId?: CarColorId) => createClosedCar("subaru_xv", "xv", colorId);
export const createCommodore2006 = (colorId?: CarColorId) => createClosedCar("commodore_2006", "commodore", colorId);
