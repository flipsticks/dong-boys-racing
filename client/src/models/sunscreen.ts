import * as THREE from "three";
import type { CarRig } from "./cars/mx5.js";

// Register before attaching transient pickups. Only the car contributes to the mask.
export function createSunscreen(renderer: THREE.WebGLRenderer) {
  const layer=29;
  const mask=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
  const horizontal=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
  const black=new THREE.Color(0);
  const solid=new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide,depthTest:false,fog:false});
  const ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,2);
  const screen=new THREE.Scene();
  const vertexShader=`
    varying vec2 v;
    void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }
  `;
  const blur=`
    varying vec2 v;
    uniform sampler2D source;
    uniform vec2 stepUV;
    float soften(){
      float g=texture2D(source,v).r*.227027;
      for(int i=-1;i<=1;i+=2){
        vec2 d=float(i)*stepUV;
        g+=texture2D(source,v+d*1.384615).r*.316216;
        g+=texture2D(source,v+d*3.230769).r*.070270;
      }
      return g;
    }
  `;
  const first=new THREE.ShaderMaterial({
    vertexShader,depthTest:false,depthWrite:false,
    uniforms:{source:{value:mask.texture},stepUV:{value:new THREE.Vector2()}},
    fragmentShader:blur+'void main(){gl_FragColor=vec4(vec3(soften()),1.);}'
  });
  const last=new THREE.ShaderMaterial({
    vertexShader,depthTest:false,depthWrite:false,transparent:true,
    uniforms:{source:{value:horizontal.texture},stepUV:{value:new THREE.Vector2()},outline:{value:mask.texture},time:{value:0}},
    fragmentShader:blur+`
      uniform sampler2D outline;
      uniform float time;
      void main(){
        float inside=texture2D(outline,v).r;
        float g=soften();
        float edge=mix(g,1.-g,inside);
        float pulse=.94+.06*sin(time*2.5);
        float glint=pow(max(0.,cos((v.x+.38*v.y)*8.-time*1.6)),18.);
        vec3 sun=mix(vec3(1.,.73,.24),vec3(1.,.998,.91),smoothstep(.02,.43,edge));
        float alpha=mix(.68*smoothstep(0.,.55,g),.055+.29*edge,inside);
        alpha+=glint*(.08*inside+.22*edge);
        gl_FragColor=vec4(sun,alpha*pulse);
      }
    `
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),first);
  quad.frustumCulled=false;
  screen.add(quad);
  const size=new THREE.Vector2();
  return {
    attach(rig:CarRig){
      rig.root.traverse(o=>{if(o instanceof THREE.Mesh && o!==rig.blobShadow)o.layers.enable(layer);});
    },
    draw(scene:THREE.Scene,camera:THREE.PerspectiveCamera,time:number,targetDist?:number){
      renderer.getDrawingBufferSize(size);
      const w=Math.ceil(size.x/2),h=Math.ceil(size.y/2);
      mask.setSize(w,h);horizontal.setSize(w,h);
      const dist=Math.max(0.5,targetDist??camera.position.length());
      const radius=THREE.MathUtils.clamp(.049/(dist*Math.tan(camera.fov*Math.PI/360)),.004,.04);
      const step=radius/1.62;
      first.uniforms.stepUV.value.set(step/camera.aspect,0);
      last.uniforms.stepUV.value.set(0,step);
      last.uniforms.time.value=time;
      const bg=scene.background,old=scene.overrideMaterial,bits=camera.layers.mask;
      const clear=renderer.autoClear,target=renderer.getRenderTarget();
      const oldShadowAuto=renderer.shadowMap.autoUpdate;
      try{
        renderer.shadowMap.autoUpdate=false;
        scene.background=black;scene.overrideMaterial=solid;camera.layers.set(layer);
        renderer.setRenderTarget(mask);
        renderer.render(scene,camera);
        quad.material=first;
        renderer.setRenderTarget(horizontal);
        renderer.render(screen,ortho);
        quad.material=last;
        renderer.setRenderTarget(target);
        renderer.autoClear=false;
        renderer.render(screen,ortho);
      } finally {
        renderer.shadowMap.autoUpdate=oldShadowAuto;
        renderer.setRenderTarget(target);renderer.autoClear=clear;
        scene.background=bg;scene.overrideMaterial=old;camera.layers.mask=bits;
      }
    },
    dispose(){mask.dispose();horizontal.dispose();quad.geometry.dispose();solid.dispose();first.dispose();last.dispose();}
  };
}
