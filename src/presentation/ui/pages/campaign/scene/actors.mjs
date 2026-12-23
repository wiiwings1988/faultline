// PLACEHOLDER_SC2. Portrait geometry, joint hierarchy, textures and animation
// are local assets. The template cameras, billboards and backdrop quads stay out.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {fleet} from './flight.mjs';
import {portraitOptics,portraitSources,portraitSurface} from './portrait-pbr.mjs';

const WIDTH=1402, HEIGHT=1122, FOCAL=3100;
const specs=[
  {id:'marine',at:[1050,490],anchor:[0,.760,.069],span:.294,yaw:-.81,pitch:.032,
    base:'Stand',accent:'Stand 02',rate:.85,cycle:16.4,strength:.64,
    sky:0xc8dbef,floor:0x58433c,key:0xffdfb7,rim:0xff862c,edge:0x62baff},
  {id:'hydra',at:[1040,612],anchor:[-.035,.21,.054],span:1.57,yaw:-.72,pitch:-.048,
    base:'Stand',accent:'Stand 01',rate:.82,cycle:12.7,strength:.53,
    sky:0xc9b2c6,floor:0x9f3140,key:0xffe2ce,rim:0xff7439,edge:0xd7e1ff},
  {id:'templar',at:[967,446],anchor:[0,.431,.27],span:1.49,yaw:-.317,pitch:.073,
    base:'Stand 03',accent:'Stand',rate:.83,cycle:13.2,strength:.72,
    sky:0xd0ebff,floor:0x53567b,key:0xffebc6,rim:0xffcd71,edge:0x24daff}
];
const ramp=(t,a,b)=>{const x=Math.min(1,Math.max(0,(t-a)/(b-a)));return x*x*(3-2*x)};

// PLACEHOLDER_SC2. Only the pack bytes are shared. Each visit parses its own
// textures and skeletons, including the source rig for the five ship clones.
const packs=[
  'presentation/sc2/packs/portrait-marine.js',
  'presentation/sc2/packs/portrait-hydra.js',
  'presentation/sc2/packs/portrait-templar.js',
  'presentation/sc2/packs/portrait-medivac.js'
];

function releaseScenes(roots){
  // Cloned rigs have distinct bone textures but share geometry, maps and
  // materials. Different maps can also reference the same decoded bitmap.
  const resources=new Set(),bitmaps=new Set();
  for(const root of roots)root.traverse(node=>{
    if(node.skeleton)resources.add(node.skeleton);
    if(node.shadow)resources.add(node.shadow);
    if(node.geometry)resources.add(node.geometry);
    const list=Array.isArray(node.material)?node.material:[node.material];
    for(const material of list){
      if(!material||resources.has(material))continue;
      resources.add(material);
      for(const map of Object.values(material)){
        if(!map?.isTexture)continue;
        resources.add(map);
        if(map.image?.close)bitmaps.add(map.image);
      }
    }
  });
  for(const resource of resources)resource.dispose();
  for(const image of bitmaps)image.close();
  for(const root of roots)root.clear();
}

function daylight(scene,spec,index){
  const target=new THREE.Object3D();
  target.position.set(spec.at[0]-701,561-spec.at[1]-70,-40);
  scene.add(target);
  const make=(color,intensity,x,y,z)=>{
    const light=new THREE.DirectionalLight(color,intensity);
    light.position.set(x,y,z).add(target.position);
    light.target=target;
    scene.add(light);return light;
  };
  const sky=new THREE.HemisphereLight(spec.sky,spec.floor,[.66,.54,.58][index]);
  scene.add(sky);
  // Let the shadow-casting key shape the jaw instead of filling its
  // underside with the unshadowed moving light.
  const key=make(spec.key,[2.29,2.46,1.74][index],-1250,1060,index===1?1280:1580);
  key.castShadow=true;
  const d=1040;
  Object.assign(key.shadow.camera,{left:-d,right:d,top:d,bottom:-d,near:300,far:5100});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024,1024);
  key.shadow.bias=-.00032;key.shadow.normalBias=2.2;
  const rim=make(spec.rim,4.4,-1540,570,-1180);
  const edge=make(spec.edge,[1.92,1.32,1.66][index],1100,320,-510);
  const sheen=index===1?make(0xfff6ee,1.31,-1510,1410,520):null;
  const bounce=make(index===1?0xff5518:0x83bdff,.36,340,-240,750);
  return t=>{
    const pulse=.5+.5*Math.sin(t*1.8);
    rim.intensity=(index===1?3.38:3.22)+pulse*.42;
    edge.position.y=target.position.y+320+86*Math.sin(t*.52);
    edge.position.x=target.position.x+1100+94*Math.sin(t*.34);
    if(sheen){
      sheen.position.x=target.position.x-1510+210*Math.sin(t*.42);
      sheen.position.z=target.position.z+520+190*Math.sin(t*.58+.6);
    }
    bounce.intensity=.36+.2*pulse+.1*Math.sin(t*3.4);
    if(index===0){
      const age=(t+.46)%4.6-.62;
      rim.intensity+=age>=0?2.5*Math.exp(-5.3*age):0;
    }
  };
}

function actor(asset,spec,index,mixers,optics){
  const scene=new THREE.Scene();
  scene.environment=optics.sky[index];
  if(index===1)scene.environmentIntensity=1.55;
  const pivot=new THREE.Group();
  const model=asset.scene;
  const scale=HEIGHT/spec.span;
  model.position.set(...spec.anchor).negate();
  pivot.add(model);
  scene.add(pivot);pivot.scale.setScalar(scale);
  model.traverse(n=>{if(n.isMesh)portraitSurface(n,spec.id,index===1?optics.film:optics.grain)});
  const mixer=new THREE.AnimationMixer(model);
  mixers.push(mixer);
  const idle=mixer.clipAction(THREE.AnimationClip.findByName(asset.animations,spec.base));
  const gesture=mixer.clipAction(THREE.AnimationClip.findByName(asset.animations,spec.accent));
  // Both actions sample absolute clip times, so revisiting a chapter does not
  // restart a blink and opening a menu cannot interrupt a breathing cycle.
  idle.play();gesture.play();
  const baseLength=idle.getClip().duration,gestLength=gesture.getClip().duration;
  const light=daylight(scene,spec,index);
  const shoulder=index===0?['Bone_ShoulderL','Bone_ShoulderR'].map(name=>model.getObjectByName(name)):null;
  const upperLids=index===0?['EyeLid_Upper_L','EyeLid_Upper_R'].map(n=>model.getObjectByName(n)):null;
  const lowerLids=index===0?['EyeLid_Lower_L','EyeLid_Lower_R'].map(n=>model.getObjectByName(n)):null;
  const jaw=index===1?model.getObjectByName('Bone12'):null;
  const offsets=[...(shoulder||[]),...(upperLids||[]),...(lowerLids||[]),jaw]
    .filter(Boolean).map(b=>({b,p:b.position.clone(),q:b.quaternion.clone()}));
  const eyes=[];
  if(index===1)model.traverse(o=>{if(o.isMesh&&/^Eyes$/.test(o.material.name))eyes.push(o.material)});
  const materials=new Set();
  if(index===2)model.traverse(o=>{if(o.isMesh&&o.visible&&o.material.emissiveMap)materials.add(o.material)});
  function pose(t,lookX,lookY){
    const clock=t*spec.rate+.07*Math.sin(t*.91);
    const accent=(clock+spec.cycle*.68)%spec.cycle;
    const weight=spec.strength*ramp(accent,0,.74)*(1-ramp(accent,gestLength-.93,gestLength));
    idle.time=clock%baseLength;
    gesture.time=Math.min(gestLength,accent);
    idle.setEffectiveWeight(1-weight);
    gesture.setEffectiveWeight(weight);
    // Remove the previous secondary motion even on a held source key.
    for(const {b,p,q} of offsets){b.position.copy(p);b.quaternion.copy(q)}
    mixer.update(0);
    for(const {b,p,q} of offsets){p.copy(b.position);q.copy(b.quaternion)}
    const phase=t*[1.54,2.19,1.25][index]+.11*Math.sin(.87*t);
    const inhale=Math.sin(phase)+.16*Math.sin(2*phase-.57);
    const rise=[4,8,18][index]*inhale;
    pivot.position.set(spec.at[0]-701+2.5*Math.sin(t*.68)+lookX*8,561-spec.at[1]+rise-lookY*4,0);
    pivot.rotation.set(spec.pitch+.009*Math.sin(phase-.3)+lookY*.014,
      spec.yaw+.029*Math.sin(t*.58)+lookX*.04,.007*Math.cos(phase),'YXZ');
    if(index===0){
      // The recorded blink has a fast downstroke and slower opening.
      // Preserve the authored eyelid poses when the two head motions overlap.
      for(let j=0;j<2;j++){
        const bone=shoulder[j];
        if(bone){
          bone.position.x+=.00155*inhale;
        }
        const lid=upperLids[j],low=lowerLids[j];
        if(lid&&low){
          const closed=ramp(.02779-lid.position.x,.0004,.00265);
          lid.position.x-=.00052*closed;
          low.position.x+=.00018*closed;
        }
      }
    }else if(index===1){
      const swell=.5+.5*Math.sin(t*1.91-.4);
      for(const material of eyes)material.emissiveIntensity=1.65+1.29*swell;
      if(jaw)jaw.rotateZ(.019*Math.sin(phase-.8));
    }else{
      for(const material of materials)material.emissiveIntensity=1.33+.27*Math.sin(t*1.69);
    }
    light(t);
  }
  return {scene,pose,drawn:false};
}

function queueWarmup(actors){
  const programs=[],uploads=[],materials=new Set(),textures=new Set();
  for(const item of actors){
    uploads.push({item,map:item.scene.environment});
    item.scene.traverseVisible(node=>{
      if(!node.isMesh&&!node.isSprite)return;
      const m=node.material;
      if(materials.has(m))return;
      materials.add(m);
      programs.push({item,node});
      for(const map of Object.values(m)){
        if(!map?.isTexture||textures.has(map))continue;
        textures.add(map);
        uploads.push({item,map});
      }
    });
  }
  return programs.concat(uploads);
}

/**
 * @param {import('../../../../../application/contracts.ts').ChunkLoaderPort} loader
 * @param {AbortSignal} signal
 * @param {number} firstChapter
 */
export async function createWallpaper(loader,signal,firstChapter=0){
  const roots=new Set(),mixers=[],actors=[];
  let renderer,camera,fly,rejectPending,warmup,optics;
  let disposed=false,frame=0;
  function dispose(){
    if(disposed)return;
    disposed=true;
    cancelAnimationFrame(frame);
    signal.removeEventListener('abort',cancel);
    for(const mixer of mixers){
      mixer.stopAllAction();
      mixer.uncacheRoot(mixer.getRoot());
    }
    releaseScenes(roots);
    optics?.dispose();optics=null;
    roots.clear();
    actors.length=mixers.length=0;
    warmup=null;
    fly=camera=null;
    if(renderer){
      renderer.dispose();
      renderer.forceContextLoss();
      renderer=null;
    }
  }
  function cancel(){
    rejectPending?.(signal.reason ?? new DOMException('战役页面已关闭','AbortError'));
    dispose();
  }
  async function readModel(pack){
    // Binary chunks are shared with the rest of the client and cannot be
    // cancelled globally. Drop a late arrival before parsing whenever possible.
    const bytes=await loader.loadBinary(pack);
    if(disposed)return;
    const file=bytes.byteOffset===0 && bytes.byteLength===bytes.buffer.byteLength
      ? bytes.buffer : bytes.slice().buffer;
    const {scene,animations}=await new GLTFLoader().parseAsync(file,'');
    if(disposed){
      releaseScenes([scene]);
      return;
    }
    roots.add(scene);
    return {scene,animations};
  }
  function paint(ctx,index,t,lookX=0,lookY=0){
    if(disposed)return;
    const {pose,scene}=actors[index];
    pose(t,lookX,lookY);
    if(index===0)fly(t);
    renderer.render(scene,camera);
    actors[index].drawn=true;
    ctx.drawImage(renderer.domElement,0,0,WIDTH,HEIGHT);
  }
  // Submit the selected portrait before painting it. Interleave large map
  // uploads with parallel shader linking instead of blocking the first draw.
  const pending=new Set();
  function submit({item,node,map}){
    if(map){renderer.initTexture(map);return}
    const materials=renderer.compile(node,camera,item.scene);
    for(const material of materials){
      for(const program of renderer.properties.get(material).programs.values())pending.add(program);
    }
  }
  function finishOne(){
    const program=pending.values().next().value;
    if(!program?.isReady())return false;
    program.getUniforms();
    pending.delete(program);
    return true;
  }
  async function prime(){
    const first=actors[firstChapter]??actors[0];
    const queue=queueWarmup([first]);
    queue.push({item:first,map:optics.grain});
    const parallel=renderer.extensions.has('KHR_parallel_shader_compile');
    while(queue.length||pending.size){
      signal.throwIfAborted();
      const deadline=performance.now()+8;
      while(queue.length&&performance.now()<deadline)submit(queue.shift());
      while(!queue.length&&performance.now()<deadline&&finishOne()){}
      if(!queue.length&&(!parallel||!pending.size))break;
      await new Promise(resolve=>{frame=requestAnimationFrame(resolve)});
    }
    pending.clear();
    warmup=queueWarmup(actors.filter(a=>a!==first));
  }
  // Other chapters use spare UI ticks and the same renderer.
  function warmNext(){
    while(warmup?.length){
      const job=warmup.shift();
      if(job.item.drawn)continue;
      submit(job);
      return;
    }
    if(!disposed)finishOne();
  }

  signal.throwIfAborted();
  const aborted=new Promise((_,reject)=>{rejectPending=reject});
  signal.addEventListener('abort',cancel,{once:true});
  try{
    const [models,light]=await Promise.race([
      Promise.all([Promise.all(packs.map(readModel)),portraitSources(loader)]),aborted,
    ]);
    signal.throwIfAborted();
    // Allocate a private, transparent render target only after all four
    // assets arrive. No WebGL context is left pending on a slow load.
    renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
    renderer.setClearColor(0x000000,0);
    renderer.setSize(WIDTH,HEIGHT,false);
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.04;
    camera=new THREE.PerspectiveCamera(2*Math.atan(HEIGHT/(2*FOCAL))*180/Math.PI,WIDTH/HEIGHT,60,14000);
    camera.position.z=FOCAL;
    optics=portraitOptics(light);
    specs.forEach((spec,index)=>{
      const item=actor(models[index],spec,index,mixers,optics);
      actors.push(item);
      // The portrait is now a child of the lit scene.
      roots.delete(models[index].scene);
      roots.add(item.scene);
    });
    fly=fleet(actors[0].scene,models[3],FOCAL,mixers);
    await Promise.race([prime(),aborted]);
    signal.throwIfAborted();
    return {paint,warmNext,dispose};
  }catch(error){
    dispose();
    throw error;
  }finally{
    rejectPending=null;
  }
}
