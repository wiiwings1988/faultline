// PLACEHOLDER_SC2. Local medivac rig. Flight transforms use the same metric
// and perspective as the portrait camera, including the two engine sockets.
import * as THREE from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';

function hotCore(){
  const plate=document.createElement('canvas');
  plate.width=plate.height=96;
  const ctx=plate.getContext('2d');
  const gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  for(const [t,c] of [[0,'#ffffff'],[.07,'#fffedb'],[.18,'#ffd888dd'],[.38,'#ff9b3944'],[.65,'#ff60181a'],[1,'#ff411000']])
    gradient.addColorStop(t,c);
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,96,96);
  const tex=new THREE.CanvasTexture(plate);
  tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}

export function fleet(scene,asset,focal,mixers){
  let haloGeometry;
  const fire=hotCore();
  const jetGeometry=new THREE.ConeGeometry(1,1,12,1,true);
  jetGeometry.rotateX(-Math.PI/2);
  jetGeometry.translate(0,0,-.5);
  const orange=new THREE.MeshBasicMaterial({color:0xff873a,transparent:true,opacity:.38,
    depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
  const bright=orange.clone();bright.color.setHex(0xffec9c);bright.opacity=.76;
  const ships=[ // duration, phase, size, displacement in altitude, distance
    [16.8,.354,146,0,0],[16.8,.275,124,-92,980],[16.8,.223,100,-132,1650],
    [22,.55,87,-148,3100],[22,.46,82,-118,3400]
  ].map(([period,phase,size,alt,depth],n)=>{
    const hull=clone(asset.scene);
    const root=new THREE.Group();
    const jets=[];
    hull.traverse(node=>{
      if(!node.isMesh)return;
      const m=node.material;
      // Omit targeting proxies, built-in plane lights and the ground shadow.
      node.visible=/medivac/i.test(m.name);
      if(!node.visible)return;
      node.frustumCulled=false;
      m.roughness=.72;m.metalness=.28;
      m.emissiveIntensity=.54;
    });
    root.add(hull);scene.add(root);
    root.scale.setScalar(size);
    const mixer=new THREE.AnimationMixer(hull);
    mixers.push(mixer);
    const fly=THREE.AnimationClip.findByName(asset.animations,'Walk');
    if(fly)mixer.clipAction(fly).play();
    for(const sign of [-1,1]){
      const dock=new THREE.Group();
      const socket=hull.getObjectByName(sign>0?'Star2Part04jetglow02':'Star2Part04jetglow01');
      const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:fire,transparent:true,
        blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
      // Three supplies a global quad to every Sprite. Own one local copy so
      // releasing our halos cannot dispose a quad in a different renderer.
      haloGeometry??=halo.geometry.clone();
      halo.geometry=haloGeometry;
      const plume=new THREE.Mesh(jetGeometry,orange);
      const core=new THREE.Mesh(jetGeometry,bright);
      const exhaust=new THREE.Group();exhaust.add(plume,core);
      halo.position.z=-.075;
      dock.add(halo,exhaust);root.add(dock);
      dock.position.set(sign*.714,.205,-.745);
      jets.push({dock,halo,plume,core,socket});
    }
    const here=new THREE.Vector3(),ahead=new THREE.Vector3(),local=new THREE.Vector3();
    function track(out,p){
      const depthOffset=500+depth+2850*p+650*p*p;
      const perspective=(focal+depthOffset)/focal;
      const x=-484+2400*p+48*Math.sin(4*p);
      const y=244+alt+42*Math.sin(p*6.4+n*.29)+55*p;
      return out.set((x-701)*perspective,y*perspective,-depthOffset);
    }
    return t=>{
      const p=(t/period+phase)%1;
      root.visible=p>.006&&p<.99;
      if(!root.visible)return;
      track(here,p);track(ahead,p+.001);
      root.position.copy(here);
      root.lookAt(ahead);
      root.rotateZ(.065+.11*Math.sin(7.1*p-.31*n)+.018*Math.sin(2*t+n));
      if(fly)mixer.setTime((t+n*.39)%fly.duration);
      hull.updateWorldMatrix(true,true);
      for(const [j,{dock,halo,plume,core,socket}] of jets.entries()){
        if(socket){
          socket.getWorldPosition(local);
          root.worldToLocal(local);
          dock.position.copy(local);dock.position.z-=.11;
        }
        const pulse=1+.095*Math.sin(22*t+2*n+j*1.7)+.05*Math.sin(35*t+3*n);
        halo.scale.set(1.15*pulse,.73*pulse,1);
        plume.scale.set(.097,.097,.97*pulse);
        core.scale.set(.071,.071,.53*pulse);
      }
    };
  });
  return t=>{for(const fly of ships)fly(t)};
}
