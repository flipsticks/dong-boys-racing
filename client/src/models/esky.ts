import * as THREE from "three";
import {createPowerUpMesh, type ActiveId} from "./powerups";
export function createEskyQuestionBadgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  // Classic Aussie blue background with crisp white border & subtle '?' badge
  ctx.fillStyle = "#1D63B8";
  ctx.fillRect(0, 0, 128, 128);

  // Rounded white plaque in the center
  ctx.fillStyle = "#F7F7F2";
  ctx.beginPath();
  ctx.roundRect(20, 20, 88, 88, 18);
  ctx.fill();

  ctx.strokeStyle = "#93C5FD";
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = "#1D63B8";
  ctx.font = "900 72px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createEskyCoolerMesh(badgeTex: THREE.CanvasTexture): THREE.Group {
  const esky = new THREE.Group();

  const blueBodyMat = new THREE.MeshStandardMaterial({
    color: "#1D63B8",
    roughness: 0.45,
    metalness: 0.05,
    flatShading: true,
  });
  const blueDarkMat = new THREE.MeshStandardMaterial({
    color: "#154A8A",
    roughness: 0.55,
    flatShading: true,
  });
  const whiteLidMat = new THREE.MeshStandardMaterial({
    color: "#F7F7F2",
    roughness: 0.42,
    metalness: 0.04,
    flatShading: true,
  });
  const latchMat = new THREE.MeshStandardMaterial({
    color: "#CBD5E1",
    roughness: 0.35,
    metalness: 0.18,
    flatShading: true,
  });
  const badgeMat = new THREE.MeshStandardMaterial({
    map: badgeTex,
    roughness: 0.4,
    flatShading: true,
  });

  // Lower cooler tub (slightly tapered feel via recessed base rim)
  const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.14, 1.06), blueDarkMat);
  baseFoot.position.y = -0.5;
  baseFoot.castShadow = true;
  esky.add(baseFoot);

  // Four walls keep the inside visible after the lid lifts.
  for (const side of [-1,1]) {
    const wide=new THREE.Mesh(new THREE.BoxGeometry(1.86,.94,.09),blueBodyMat);
    wide.position.set(0,.02,side*.545);
    const end=new THREE.Mesh(new THREE.BoxGeometry(.09,.94,1),blueBodyMat);
    end.position.set(side*.885,.02,0);
    esky.add(wide,end);
  }
  const hinge=new THREE.Group();
  hinge.name="esky_lid";
  hinge.position.set(0,.49,-.59);
  esky.add(hinge);
  // Overhanging classic white hinged Esky lid + molded top deck
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.24, 1.28), whiteLidMat);
  lid.position.y = 0.58;
  lid.castShadow = true;
  lid.position.sub(hinge.position); hinge.add(lid);

  const lidTop = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.09, 0.98), whiteLidMat);
  lidTop.position.y = 0.72;
  lidTop.castShadow = true;
  lidTop.position.sub(hinge.position); hinge.add(lidTop);

  // Subtle front & back '?' badges on the blue Esky body
  const badgeGeo = new THREE.PlaneGeometry(0.66, 0.66);
  const frontBadge = new THREE.Mesh(badgeGeo, badgeMat);
  frontBadge.position.set(0, 0.02, 0.6);
  esky.add(frontBadge);

  const backBadge = new THREE.Mesh(badgeGeo, badgeMat);
  backBadge.rotation.y = Math.PI;
  backBadge.position.set(0, 0.02, -0.6);
  esky.add(backBadge);

  // Front lid clasp/latch
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.12), latchMat);
  latch.position.set(0, 0.48, 0.64);
  latch.position.sub(hinge.position); hinge.add(latch);

  // Classic white side carry handles (left & right)
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.62), whiteLidMat);
    grip.position.set(side * 1.04, 0.28, 0);
    grip.castShadow = true;
    esky.add(grip);

    for (const zEnd of [-0.24, 0.24]) {
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.12), whiteLidMat);
      mount.position.set(side * 0.97, 0.34, zEnd);
      esky.add(mount);
    }
  }

  return esky;
}

export function resetEsky(box:THREE.Group){
  box.userData.restScale ??= box.scale.x;
  box.scale.setScalar(box.userData.restScale);
  box.visible=true;
  box.getObjectByName("esky_lid")!.rotation.x=0;
}

// Progress follows the existing simulation clock. The visual never grants or consumes an item.
export class EskyPickup {
  readonly reward:THREE.Group;
  readonly hinge:THREE.Object3D;
  readonly origin=new THREE.Vector3();
  readonly box:THREE.Group;readonly id:ActiveId;
  constructor(scene:THREE.Scene,box:THREE.Group,id:ActiveId,paint:string){
    this.box=box;this.id=id;
    resetEsky(box);
    this.hinge=box.getObjectByName("esky_lid")!;
    box.getWorldPosition(this.origin);
    this.reward=createPowerUpMesh(id,"pickup",paint);
    scene.add(this.reward);
    this.update(0,this.origin);
  }
  update(progress:number,target:THREE.Vector3){
    const t=THREE.MathUtils.clamp(progress,0,1),smooth=THREE.MathUtils.smoothstep;
    this.hinge.rotation.x=-2.04*smooth(t,0,.24);
    const factor=this.box.userData.restScale;
    this.box.scale.setScalar(factor*(1-smooth(t,.34,.58)));
    this.box.visible=t<.58;
    const item=this.reward;
    const rise=smooth(t,.125,.41),follow=smooth(t,.17,.89);
    item.visible=t>.125 && t<1;
    item.position.lerpVectors(this.origin,target,follow);
    item.position.y+=factor*(1.62*rise+.73*Math.sin(Math.PI*follow))*(1-smooth(t,.59,1));
    const size={swooping_magpie:.49,aussie_thong:.58,homing_duck:.69,safety_cone:.68,lipo_turbo:1.06,poly_shield:1.04}[this.id];
    const scale=factor*size*rise*(1-smooth(t,.68,1));
    item.scale.setScalar(scale);
    item.rotation.y=this.id==="swooping_magpie"?Math.PI+.45*t:t*1.8;
    if(this.id==="aussie_thong"){
      const heel=item.getObjectByName("thong_pivot")!;
      heel.rotation.x=1.08;heel.position.set(0,-1.21,.62);
    }else if(this.id==="swooping_magpie"){
      const f=.48*Math.sin(t*21);
      item.getObjectByName("wing_l")!.rotation.z=-f;
      item.getObjectByName("wing_r")!.rotation.z=f;
    }else if(this.id==="homing_duck")item.rotation.z=.73;
  }
  dispose(){
    this.reward.removeFromParent();
    this.reward.traverse(o=>{
      if(o instanceof THREE.Mesh){
        o.geometry.dispose();
        if(o.name==="soda_tab")o.material.dispose();
      }
    });
  }
}
