import * as T from "three";

export type ActiveId = "lipo_turbo"|"poly_shield"|"safety_cone"|"aussie_thong"|"homing_duck"|"swooping_magpie";
type V=[number,number,number];
type G=T.Group;
type Paint=T.ColorRepresentation;
const coal=0x171c29, ink=0x090e16, feather=0xfff9e8, tin=0xc6d4dd, gold=0xffb829;
function group(name:string,parent?:G,x=0,y=0,z=0){
  const o=new T.Group();o.name=name;o.position.set(x,y,z);parent?.add(o);return o;
}
// Bake flat facets into one vertex-coloured mesh for each moving part.
const paintMat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.74,flatShading:true});
const batches=new WeakMap<G,{pos:number[],rgb:number[]}>();
function face(g:G,c:Paint,...pts:V[]){
  if(!batches.has(g))batches.set(g,{pos:[],rgb:[]});
  const b=batches.get(g)!,color=new T.Color(c);
  for(let i=2;i<pts.length;i++){
    b.pos.push(...pts[0],...pts[i-1],...pts[i]);
    for(let j=0;j<3;j++)b.rgb.push(color.r,color.g,color.b);
  }
}
function finish(g:G){
  const groups:G[]=[];
  g.traverse(o=>{if(o instanceof T.Group && batches.has(o))groups.push(o)});
  for(const part of groups){
    const b=batches.get(part)!, geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(b.pos,3));
    geo.setAttribute("color",new T.Float32BufferAttribute(b.rgb,3));
    geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,paintMat);mesh.castShadow=true;part.add(mesh);batches.delete(part);
  }
  return g;
}
function solid(g:G,c:Paint,geo:T.BufferGeometry,at:V,scale:V=[1,1,1],rot=new T.Quaternion()){
  const v=geo.attributes.position,idx=geo.index;
  const point=(i:number)=>new T.Vector3().fromBufferAttribute(v,idx?idx.getX(i):i).multiply(new T.Vector3(...scale)).applyQuaternion(rot).add(new T.Vector3(...at)).toArray() as V;
  for(let i=0;i<(idx?.count??v.count);i+=3)face(g,c,point(i),point(i+1),point(i+2));
  geo.dispose();
}
function oval(g:G,c:Paint,at:V,size:V){solid(g,c,new T.IcosahedronGeometry(1),at,size)}
function box(g:G,c:Paint,at:V,size:V){solid(g,c,new T.BoxGeometry(...size),at)}
function rod(g:G,c:Paint,a:V,b:V,r:number,end=r,n=6,open=true){
  const d=new T.Vector3(...b).sub(new T.Vector3(...a));
  solid(g,c,new T.CylinderGeometry(end,r,d.length(),n,1,open),[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],[1,1,1],new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
}
export function magpie(scale=1){
  const bird=group("swarm_bird_0");
  oval(bird,coal,[0,0,.01],[.345,.37,.792]);
  oval(bird,ink,[0,.185,-.568],[.313,.312,.351]);
  oval(bird,feather,[0,.258,-.26],[.33,.191,.302]);
  oval(bird,feather,[0,.269,.074],[.242,.107,.427]);
  rod(bird,0xb5c6d5,[0,.169,-.762],[0,.116,-1.085],.118,.042,6);
  rod(bird,ink,[0,.116,-1.085],[0,.088,-1.2],.043,.001,6);
  for(const s of [-1,1]){
    oval(bird,0xb33819,[s*.251,.215,-.67],[.047,.066,.057]);
    face(bird,ink,[s*.291,.24,-.685],[s*.292,.185,-.68],[s*.293,.216,-.644]);
    face(bird,feather,[s*.294,.244,-.677],[s*.296,.222,-.671],[s*.295,.239,-.654]);
    const wing=group(s<0?"wing_l":"wing_r",bird,s*.205,.097,-.092);
    const p=(x:number,y:number,z:number):V=>[s*x,y,z];
    const elbow=p(.67,.143,-.244),wrist=p(1.16,.126,-.065);
    face(wing,ink,p(0,0,-.225),elbow,wrist,p(1.05,.058,.454),p(.42,0,.594),p(0,0,.433));
    face(wing,coal,p(0,-.051,-.20),elbow,p(.009,.011,-.26));
    face(wing,feather,p(.074,.048,-.197),p(.537,.143,-.203),p(.83,.152,.05),p(.51,.103,.293),p(.168,.082,.259));
    for(let i=0;i<7;i++){
      const x=1.09-i*.098, z=-.12+i*.085;
      const tip=1.835-.087*i-.012*i*i;
      const a=p(x,.122-i*.009,z), b=p(tip,.034-i*.017,.087+i*.126);
      const c=p(tip-.135,.014-i*.017,.187+i*.12), d=p(x-.198,.072-i*.009,z+.18);
      face(wing,i%2?0x232937:ink,a,b,c,d);
      face(wing,0x343b46,a,p(tip-.15,.048-i*.017,.104+i*.126),p(x-.042,.135-i*.009,z+.03));
    }
    for(let i=0;i<3;i++){
      const x=.092*i;
      face(bird,ink,p(x,.082,.4),p(x+.088,.061,.416),p(x+.105,.173,1.36-i*.067),p(x,.171,1.39-i*.067));
      face(bird,feather,p(x,.136,.701),p(x+.09,.123,.691),p(x+.099,.164,.998),p(x,.162,1.04));
    }
    rod(bird,coal,p(.105,-.179,.304),p(.156,-.259,.633),.035,.026,4);
    for(const offset of [-.047,.048])rod(bird,ink,p(.156,-.259,.633),p(.16+offset,-.31,.722),.025,.004,4);
  }
  bird.scale.setScalar(scale);return finish(bird);
}

/** Curved multi-segment sautéed caramelised onion C-ring / ribbon (soft low-poly arc, never spiky shards!). */
function onionArc(
  g: G,
  cMain: Paint,
  cEdge: Paint,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  arcStart: number,
  arcSpan: number,
  width: number,
  thickness: number,
  tiltX = 0,
  tiltZ = 0,
  segs = 5
) {
  const rIn = Math.max(0.015, radius - width * 0.5);
  const rOut = radius + width * 0.5;
  const pt = (ang: number, r: number, yOff: number): V => {
    const lx = Math.cos(ang) * r;
    const lz = Math.sin(ang) * r;
    const ly = yOff + lx * tiltZ + lz * tiltX;
    return [cx + lx, cy + ly, cz + lz];
  };
  for (let i = 0; i < segs; i++) {
    const a0 = arcStart + (arcSpan * i) / segs;
    const a1 = arcStart + (arcSpan * (i + 1)) / segs;
    const midLift = Math.sin(((i + 0.5) / segs) * Math.PI) * thickness * 0.55;
    // Top glossy caramelised surface
    face(g, cMain, pt(a0, rIn, thickness + midLift), pt(a0, rOut, thickness + midLift), pt(a1, rOut, thickness + midLift), pt(a1, rIn, thickness + midLift));
    // Outer deeper-caramelised rim wall
    face(g, cEdge, pt(a0, rOut, 0), pt(a1, rOut, 0), pt(a1, rOut, thickness + midLift), pt(a0, rOut, thickness + midLift));
    // Inner translucent rim wall
    face(g, cEdge, pt(a0, rIn, thickness + midLift), pt(a1, rIn, thickness + midLift), pt(a1, rIn, 0), pt(a0, rIn, 0));
  }
}

export function snagBread(){
  const g=group("snag_bread"), bread=group("bread_group",g,0,.04);
  const crust=0xc2722a, crustDark=0xa3581b, crumb=0xfff2d6, crumbCrease=0xf0d69b, oilSheen=0xd9a143;
  // Classic Australian white sandwich bread slice (softly rounded top loaf arch + puffed pillowy crust + center fold!)
  for(const side of [-1,1]){
    const h=group(side<0?"bread_left":"bread_right",bread,0,.08);
    h.rotation.z=side*.68;
    // Slightly arched sandwich-loaf half-slice profile (wider/rounded shoulders at -Z top of loaf, flat heel at +Z)
    const sx = (u: number) => side * u;
    const topCrumb = 0.082;
    const baseY = -0.045;
    const outline: Array<[number, number]> = [
      [0.0, -0.76],
      [0.44, -0.78],
      [0.68, -0.72],
      [0.77, -0.56],
      [0.74, -0.34],
      [0.72, 0.58],
      [0.66, 0.72],
      [0.0, 0.74],
    ];
    const inset = 0.89;
    // Build pillowy white crumb center + golden crust border rim
    for(let i=0;i<outline.length-1;i++){
      const [x0,z0]=outline[i], [x1,z1]=outline[i+1];
      const ix0=x0*inset, iz0=z0*0.91, ix1=x1*inset, iz1=z1*0.91;
      // Soft pillowy crumb fan from center crease
      face(h, i===0||i===outline.length-2 ? crumb : crumb, [0, topCrumb - 0.012, 0], [sx(ix0), topCrumb, iz0], [sx(ix1), topCrumb, iz1]);
      // Golden crust top bezel
      face(h, crust, [sx(ix0), topCrumb, iz0], [sx(x0), topCrumb - 0.01, z0], [sx(x1), topCrumb - 0.01, z1], [sx(ix1), topCrumb, iz1]);
      // Rounded crust outer edge wall
      face(h, crustDark, [sx(x0), topCrumb - 0.01, z0], [sx(x0), baseY, z0], [sx(x1), baseY, z1], [sx(x1), topCrumb - 0.01, z1]);
      // Underside
      face(h, crumbCrease, [0, baseY, 0], [sx(x1), baseY, z1], [sx(x0), baseY, z0]);
    }
    // Warm glossy butter / caramelised-onion oil stain soaking into the center fold of the bread
    face(h, oilSheen,
      [sx(0.01), topCrumb + 0.005, -0.56],
      [sx(0.28), topCrumb + 0.005, -0.46],
      [sx(0.32), topCrumb + 0.005, 0.44],
      [sx(0.01), topCrumb + 0.005, 0.54]
    );

    // Rich bed of overlapping curved C-shaped caramelised onion rings piled along the bread!
    const onionSpecs: Array<[number, number, number, number, number, number, number]> = [
      [0.14, -0.48, 0.16, 0.2, 2.5, 0.068, 0.048],
      [0.24, -0.30, 0.19, 1.3, 2.7, 0.072, 0.052],
      [0.12, -0.14, 0.17, -0.6, 2.8, 0.068, 0.056],
      [0.26, 0.02, 0.20, 2.1, 2.6, 0.074, 0.052],
      [0.14, 0.18, 0.18, 0.5, 2.7, 0.070, 0.056],
      [0.23, 0.34, 0.16, 3.0, 2.5, 0.066, 0.048],
      [0.11, 0.48, 0.14, 1.7, 2.4, 0.062, 0.044],
      // Second layered mound right down the sausage crease
      [0.08, -0.34, 0.15, 2.6, 2.4, 0.064, 0.064],
      [0.09, -0.02, 0.17, 0.9, 2.6, 0.068, 0.070],
      [0.08, 0.28, 0.15, -1.1, 2.5, 0.064, 0.064],
    ];
    const mainPalette = [0xf2bc52, 0xe09630, 0xc46d1e, 0xf6cf74];
    const edgePalette = [0x8c3c11, 0x732d0b, 0x9e4b16, 0xa8591c];
    onionSpecs.forEach(([ox, oz, rad, aStart, aSpan, w, thick], idx) => {
      onionArc(
        h,
        mainPalette[idx % mainPalette.length],
        edgePalette[idx % edgePalette.length],
        sx(ox),
        topCrumb + 0.006,
        oz,
        rad,
        side > 0 ? aStart : Math.PI - aStart - aSpan,
        aSpan,
        w,
        thick,
        (idx % 2 ? 0.08 : -0.06),
        side * 0.08,
        5
      );
    });
  }

  // Authentic curled caramelised onion rings spilled onto the bitumen around the bread (purely visual!)
  const spillCount = 14;
  const spillMain = [0xe8a43b, 0xf3c363, 0xc97422, 0xdfa044];
  const spillEdge = [0x7d330e, 0x994917, 0x6b2809, 0x8a3d12];
  for (let k = 0; k < spillCount; k++) {
    const angle = (k / spillCount) * Math.PI * 2 + (k % 3) * 0.18;
    const dist = 0.96 + (k % 3) * 0.24;
    const ox = Math.cos(angle) * dist;
    const oz = Math.sin(angle) * (dist * 1.08);
    onionArc(
      g,
      spillMain[k % spillMain.length],
      spillEdge[k % spillEdge.length],
      ox,
      0.012,
      oz,
      0.13 + (k % 3) * 0.035,
      angle * 1.7,
      2.2 + (k % 3) * 0.55,
      0.056,
      0.036,
      0,
      0,
      5
    );
  }
  return finish(g);
}
export function rollingSnag(){
  const g=group("rolling_sausage"),r=group("roll_body",g);
  const rings=[[-.92,.015],[-.856,.164],[-.695,.24],[.695,.24],[.856,.164],[.92,.015]];
  const pt=(x:number,a:number,r:number):V=>[x,r*Math.cos(a),r*Math.sin(a)];
  for(let j=1;j<rings.length;j++)for(let k=0;k<10;k++){
    const [x,r0]=rings[j-1],[y,r1]=rings[j],a=k*Math.PI/5,b=(k+1)*Math.PI/5;
    face(r,k%3===0?0x9e3b18:0xb84b23,pt(x,a,r0),pt(x,b,r0),pt(y,b,r1),pt(y,a,r1));
  }
  for(let j=0;j<6;j++)for(let k=0;k<3;k++){
    const x=-.61+j*.222+k*.027,a=.62832*(k-1);
    face(r,0x622915,pt(x,a,.243),pt(x+.055,a,.243),pt(x+.082,a+.628,.243),pt(x+.027,a+.628,.243));
  }
  for(let j=0;j<9;j++){
    const x=-.69+j*.15,a=(j%2?1:-1)*.46;
    rod(r,0xf52b12,pt(x,a,.249),pt(x+.15,-a,.249),.037,.037,4);
    rod(r,0xffbb0d,pt(x,a+.33,.248),pt(x+.15,-a+.33,.248),.019,.019,3);
  }
  return finish(g);
}

export function gumStick(){
  const root=group("gum_stick"),g=group("gum_stick_spin",root);
  const wood=0x80502e;
  rod(g,wood,[-.18,-.033,.951],[.056,.025,.24],.069,.049,6,false);
  rod(g,0xa57044,[.056,.025,.24],[-.057,.062,-.51],.055,.041);
  rod(g,wood,[-.057,.062,-.51],[-.23,.132,-.991],.047,.021,6,false);
  rod(g,wood,[.034,.045,-.067],[.417,.127,-.583],.039,.013,6,false);
  for(const [x,z,s] of [[.411,-.568,1],[.36,-.502,-1],[-.21,-.922,-1],[-.105,-.63,1],[.025,.033,-1]]){
    const a:V=[x,.112,z],mid:V=[x+.214*s,.224,z-.162],tip:V=[x+.485*s,.126,z-.494];
    face(g,0x559c72,a,[x+.121*s,.189,z-.28],tip,mid);
    face(g,0x296650,a,mid,tip,[x+.345*s,.15,z-.124]);
    rod(g,0xb5ce83,a,mid,.009,.004,3);
  }
  return finish(root);
}
export function fizzCan(){
  const g=group("fizz_can");
  const ring=(bottom:number,top:number,r:number,r2:number,c:Paint,open=true)=>rod(g,c,[0,bottom,0],[0,top,0],r,r2,12,open);
  ring(-.554,-.48,.279,.319,tin,false);
  ring(-.48,.48,.319,.319,0xffce16);
  ring(.48,.549,.319,.276,tin,false);
  ring(.546,.569,.294,.294,0xe4edf1);
  ring(-.19,.17,.325,.325,0x0b754a);
  ring(-.214,-.182,.327,.327,feather);
  ring(.165,.193,.327,.327,feather);
  for(const s of [-1,1]){
    const p=(x:number,y:number):V=>[x,y,s*.332];
    face(g,feather,p(.022,.155),p(-.14,-.022),p(.021,.003));
    face(g,feather,p(-.021,.034),p(.141,.044),p(-.056,-.169));
  }
  oval(g,ink,[0,.557,-.138],[.092,.009,.096]);
  const tab=new T.Mesh(new T.BoxGeometry(.128,.032,.212),new T.MeshStandardMaterial({color:0x73848d}));
  tab.name="soda_tab";tab.position.set(0,.578,.047);g.add(tab);
  return finish(g);
}
export function sunscreen(){
  const g=group("spf_spray");
  rod(g,0xffc828,[0,-.42,0],[0,.42,0],.24,.24,10,false);
  rod(g,0x0977bd,[0,-.17,0],[0,.216,0],.245,.245,10);
  rod(g,feather,[0,.417,0],[0,.56,0],.24,.129,10,false);
  rod(g,0x145182,[0,.55,0],[0,.594,0],.124,.124,8,false);
  const nozzle=group("nozzle",g,0,.64,0);
  box(nozzle,feather,[0,0,0],[.155,.123,.209]);
  rod(nozzle,ink,[0,0,-.103],[0,0,-.119],.032,.032,6,false);
  for(const s of [-1,1]){
    const y=.034,z=.25*s;
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,b=a+Math.PI/6;
      face(g,gold,[0,y,z],[.085*Math.cos(a),y+.085*Math.sin(a),z],[.085*Math.cos(b),y+.085*Math.sin(b),z]);
      if(i%2===0)face(g,feather,[.103*Math.cos(a-.2),y+.103*Math.sin(a-.2),z],[.151*Math.cos(a),y+.151*Math.sin(a),z],[.103*Math.cos(a+.2),y+.103*Math.sin(a+.2),z]);
    }
  }
  return finish(g);
}
// Heel at origin, toe toward -Z. Paint is per deployer, never a shared global tint.
// Artist-wheel complements. White has no hue, so use a saturated dark navy.
export function soleColour(bodyHex:string){
  const {h,s,l}=new T.Color(bodyHex).getHSL({h:0,s:0,l:0},T.SRGBColorSpace);
  if(s<.12 || l>.935)return new T.Color(l>.5?0x173fa1:0xffd839);
  const hue=h*360;
  const tone=hue<14||hue>=335?0x16c856:
    hue<40?0x1858ec:hue<77?0x8721db:hue<168?0xef2634:
    hue<198?0xff4424:hue<252?0xff7a0a:0xffd329;
  return new T.Color(tone);
}
export function thong(bodyHex:string){
  const g=group("thong_pivot"),base=soleColour(bodyHex);
  const deep=base,tread=base.clone().multiplyScalar(.17);
  const outline=[[-.36,.034],[-.476,-.295],[-.489,-.777],[-.423,-1.175],[-.588,-1.655],[-.659,-2.169],[-.53,-2.554],[-.308,-2.809],[.019,-2.876],[.338,-2.761],[.604,-2.521],[.685,-2.123],[.568,-1.655],[.468,-1.126],[.477,-.349],[.32,.037],[0,.11]];
  const pt=(i:number,y:number,k=1):V=>[outline[i][0]*k,y,(outline[i][1]+1.35)*k-1.35];
  for(let i=0;i<outline.length;i++){
    const j=(i+1)%outline.length;
    face(g,deep,[0,.139,-1.36],pt(i,.139,.971),pt(j,.139,.971));
    face(g,tread,[0,-.123,-1.36],pt(j,-.123),pt(i,-.123));
    for(const [a,b,c] of [[-.123,-.036,tread],[-.036,.007,0xffedbf],[.007,.139,deep]] as const)
      face(g,c,pt(i,a),pt(j,a),pt(j,b,b>.1?.971:1),pt(i,b,b>.1?.971:1));
  }
  rod(g,ink,[-.066,.11,-2.207],[-.066,.452,-2.207],.065,.093,7,false);
  for(const s of [-1,1]){
    const a:V=[-.066,.43,-2.209],b:V=[s*.349,.456,-1.802],c:V=[s*.444,.093,-1.159];
    rod(g,ink,a,b,.097,.099,6);rod(g,ink,b,c,.099,.079,6);
    rod(g,ink,[s*.444,-.144,-1.159],[s*.444,.146,-1.159],.099,.094,6,false);
  }
  return finish(g);
}
export function createPowerUpMesh(id:ActiveId,variant:"world"|"pickup"="pickup",bodyHex="#C92A2A"){
  const g=group(id);
  switch(id){
    case "lipo_turbo":g.add(fizzCan());break;
    case "poly_shield":g.add(sunscreen());break;
    case "homing_duck":g.add(gumStick());break;
    case "aussie_thong":g.add(thong(bodyHex));break;
    case "swooping_magpie":{
      group("swarm_flock",g).add(magpie(variant==="world"?1.25:1));
      if(variant==="world"){
        const ring=new T.Mesh(new T.RingGeometry(1.55,2.2,18),new T.MeshBasicMaterial({color:0xff503c,side:T.DoubleSide,transparent:true,opacity:.58}));
        ring.name="target_ring";ring.rotation.x=-Math.PI/2;ring.position.y=-4.6;g.add(ring);
      }
      break;
    }
    case "safety_cone":{
      g.add(snagBread());const roll=rollingSnag();roll.position.y=.48;roll.rotation.y=Math.PI/2;g.add(roll);break;
    }
  }
  return g;
}
