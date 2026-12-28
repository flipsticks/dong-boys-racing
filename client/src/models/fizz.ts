import * as THREE from "three";
import type { CarRig } from "./cars/mx5.js";

// One reusable pickup effect per active vehicle, separate from its body geometry.
export function fizzEffect(fx: NonNullable<CarRig["effects"]>) {
  const can=new THREE.Group(), jets=new THREE.Group();
  const gold=new THREE.MeshBasicMaterial({color:0xffc516});
  const foam=new THREE.MeshBasicMaterial({color:0xfff6ba});
  const silver=new THREE.MeshStandardMaterial({color:0xe4edfc});
  const lime=new THREE.MeshBasicMaterial({color:0x328243});
  const mesh=(parent:THREE.Group,geo:THREE.BufferGeometry,mat:THREE.Material,x:number,y:number,z:number)=>{
    const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m;
  };
  mesh(can,new THREE.CylinderGeometry(.157,.157,.52,10),gold,0,-.26,0);
  for(const y of [0,-.52])mesh(can,new THREE.CylinderGeometry(.156,.156,.032,10),silver,0,y,0);
  mesh(can,new THREE.CylinderGeometry(.161,.161,.17,10),lime,0,-.258,0);
  mesh(can,new THREE.CylinderGeometry(.165,.165,.048,10),foam,0,-.26,0);
  const stream=mesh(fx.filler,new THREE.CylinderGeometry(.03,.057,1,7),gold,0,.4,0);
  const bubble=new THREE.IcosahedronGeometry(.025,0);
  const drops=Array.from({length:12},(_,i)=>mesh(fx.filler,bubble,i%2?foam:gold,0,0,0));
  for(const x of [-1.1,-.3]){
    const jet=mesh(jets,new THREE.ConeGeometry(.12,1.13,7),gold,x,-.85,1.06);
    jet.rotation.x=Math.PI/2;
  }
  fx.filler.add(can,jets);
  let progress=-1,boostUntil=0,previous=0,fast=false;
  return {
    collect(now:number){progress=0;previous=now;fast=false;},
    boost(now:number){
      if(progress>=0)fast=true;
      boostUntil=now+1.75;
    },
    update(now:number){
      if(progress>=0){
        progress+=Math.max(0,now-previous)/(fast?.22:2.4);
        if(progress>=1)progress=-1;
      }
      previous=now;
      const t=progress;
      const smooth=THREE.MathUtils.smoothstep;
      fx.setCap(smooth(t,0,.18)*(1-smooth(t,.81,.99)));
      can.visible=t>=0 && t<.86;
      const tilt=smooth(t,.04,.29)*(1-smooth(t,.69,.86));
      can.rotation.z=2.32*tilt;
      can.position.set(.42*(1-tilt),.765+.57*(1-tilt),0);
      can.scale.setScalar(smooth(t,0,.11)*(1-smooth(t,.75,.86)));
      stream.visible=t>.287 && t<.697;
      const pour=smooth(t,.287,.34)*(1-smooth(t,.644,.697));
      stream.scale.set(1,.77*pour,1);
      stream.position.y=.77-.385*pour;
      drops.forEach((d,i)=>{
        d.visible=t>.33 && t<.78;
        const u=(t*5+i/12)%1, a=2.4*i;
        d.position.set(.24*u*Math.cos(a),.04+1.08*u*(1-u),.24*u*Math.sin(a));
        d.scale.setScalar(1-u*.85);
      });
      jets.visible=now<boostUntil;
      jets.scale.z=.92+.1*Math.sin(now*32);
      return jets.visible?"Boost active":progress>=0?"Pouring fizz":"";
    }
  };
}
