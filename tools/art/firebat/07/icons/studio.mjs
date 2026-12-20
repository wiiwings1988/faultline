// Only the camera, studio lights and the moment of exposure are specific
// to the HUD. The moving parts and shoulder relief come from the GLB source.
import * as T from 'three'
import {bands,colors,columns,frameIndex,fps,perTeam,size} from './frames.mjs'
import {buildActor,stateAt} from '../model/actor.mjs'
import {paintArmour} from '../model/enamel.mjs'
import {noiseVolume,volumeFS} from '../model/fx.mjs'
const V=T.Vector3,team=0x1661ff
const canvas=size=>Object.assign(document.createElement('canvas'),{width:size,height:size})

function lightRig(scene){
  // Keep the softbox reflections in linear HDR, especially on the dark alloys.
  const w=256,h=128,env=new Float32Array(w*h*4)
  const bell=x=>Math.exp(-x*x)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=(x/w-.5)*Math.PI*2,v=(y/h-.5)*Math.PI
    const a=Math.cos(v)*Math.cos(u),b=Math.sin(v),c=Math.cos(v)*Math.sin(u)
    const base=.041+.11*Math.max(0,b)
    const warm=bell((v-.63)/.14)*bell((a+.55)/.49)*7
    const cold=bell((a-.80)/.09)*bell((b-.36)/.25)*6
    const rim=bell((c+.76)/.1)*bell((b-.36)/.33)*6
    env.set([base+warm+cold*.46+rim*.22, base+warm*.84+cold*.78+rim*.56, base+warm*.67+cold+rim,1],4*(x+w*y))
  }
  const map=new T.DataTexture(env,w,h,T.RGBAFormat,T.FloatType)
  map.mapping=T.EquirectangularReflectionMapping
  map.needsUpdate=true
  scene.environment=map
  scene.environmentIntensity=.86
  scene.add(new T.HemisphereLight(0xbdd7ff,0x655857,.62))
  function beam(color,intensity,x,y,z){
    const l=new T.DirectionalLight(color,intensity)
    l.position.set(x,y,z)
    scene.add(l)
    return l
  }
  const key=beam(0xffdea9,3.48,-3.9,4,4.2)
  key.target.position.set(0,2,0)
  scene.add(key.target)
  key.castShadow=true
  key.shadow.mapSize.set(1536,1536)
  Object.assign(key.shadow.camera,{left:-2.5,right:2.5,bottom:-2.5,top:2.5,near:.2,far:14})
  key.shadow.normalBias=.003
  key.shadow.bias=-.00019
  beam(0x68adff,4.84,4.8,2.3,-2.9)
  beam(0xffbc65,3.23,-3,3,-4)
  beam(0x62a6ff,1.2,2,-2.5,3.2)
}

function shine(scene){
  const map=canvas(192),g=map.getContext('2d')
  const glow=g.createRadialGradient(96,96,0,96,96,96)
  for(const [r,a] of [[0,1],[.09,.67],[.21,.3],[.47,.083],[1,0]]){
    glow.addColorStop(r,'rgba(255,255,255,'+a+')')
  }
  g.fillStyle=glow
  g.fillRect(0,0,192,192)
  const tex=new T.CanvasTexture(map)
  return (pt,color,w,h,opacity)=>{
    const material=new T.SpriteMaterial({color,map:tex,transparent:true,depthWrite:false,opacity,
      blending:T.AdditiveBlending,toneMapped:false})
    const s=new T.Sprite(material)
    s.scale.set(w,h,1)
    s.position.copy(pt)
    s.renderOrder=15
    scene.add(s)
    return s
  }
}

// Reuse the game's volumetric plasma shader and noise, aligned to Flare_R/L.
// Short exposure keeps the two bright cores legible at toolbar scale.
const vs=`
varying vec3 entry,ray;
void main(){
  vec4 eye=modelViewMatrix*vec4(position,1.);
  entry=position+vec3(0.,0.,.5);
  ray=mat3(inverse(modelViewMatrix))*eye.xyz;
  gl_Position=projectionMatrix*eye;
}`
function jets(scene,actor,glint){
  // Match the field's high-heat response, preserving blue detail at HUD scale.
  const anchor='float core=smoothstep(.65,1.92,heat);'
  if(!volumeFS.includes(anchor))throw Error('Check volume shader exposure')
  const fragmentShader=volumeFS.replace(anchor,
    'heat*=1.07; float core=.89*(1.-exp(-.71*max(0.,heat-.62)));')
  for(const [i,{p}] of actor.flames.entries()){
    const uniforms={
      seed:{value:.47*i},noiseMap:{value:noiseVolume()},
      clock:{value:2.44},curveSide:{value:i?1:-1},power:{value:.98},tail:{value:0},head:{value:1},
      tint:{value:new T.Color(0x0053fc)},height:{value:new T.Vector4(0,0,0,1)}
    }
    const mat=new T.ShaderMaterial({vertexShader:vs,fragmentShader,uniforms,
      depthWrite:false,transparent:true,toneMapped:false})
    const jet=new T.Mesh(new T.BoxGeometry(1,1,1),mat)
    jet.scale.set(3.96,3.88,5.05)
    jet.position.copy(p).add(new V(0,0,jet.scale.z*.5))
    jet.renderOrder=i?10:11
    scene.add(jet)
    const bounce=new T.PointLight(0x378cff,3.5,3,1.4)
    bounce.position.copy(p).add(new V(0,.27,.34))
    scene.add(bounce)
    glint(p.clone().add(new V(0,0,.24)),0x3188ff,2.5,2.5,.9)
    glint(p.clone().add(new V(0,0,.38)),0xbde9ff,1.23,.81,.89)
    // A few bright flecks on each expanding edge of the volume.
    for(let j=0;j<46;j++){
      const a=j*2.415+i, z=.24+2.48*((j*127)%47)/47
      const radius=(.22+.31*z)*(.67+.52*Math.abs(Math.sin(j*33)))
      const q=p.clone().add(new V(Math.sin(a)*radius,Math.cos(a)*radius,z))
      const ember=glint(q,j%3===0?0x52aaff:0xb2ddff,.137,.43,1.12)
      ember.material.rotation=.83+.32*Math.sin(a)
    }
  }
}

// All three team variants use actual enamel and lamp materials. Only the
// short-lived bounce lights vary with the arms or the louvres. They do not
// recolor the visor, neutral plates, studio walls or the whole HUD frame.
function animate(scene,actor,collar,renderer,frameCamera,expose){
  const out=canvas(columns*size)
  out.height=Math.ceil(perTeam*colors.length/columns)*size
  const c=out.getContext('2d',{alpha:false})
  const reflect=[-1,1].map(()=>{
    const light=new T.PointLight(0xffffff,0,2.8,1.53)
    scene.add(light)
    return light
  })
  renderer.setSize(320,320,false)
  for(const [id,hex] of colors.entries()){
    actor.team(hex)
    actor.m.team.emissive.set(hex)
    collar.color.set(hex).lerp(new T.Color(0xffffff),.094)
    reflect.forEach(l=>l.color.set(hex))
    for(const [mode,band] of Object.entries(bands)){
      for(let frame=0;frame<band.count;frame++){
        const t=frame/fps, index=frameIndex(mode,t,id)
        actor.pose(t,band.name)
        const {fire,vent,left,right}=stateAt(t,band.name)
        for(const [i,light] of reflect.entries()){
          const power=fire*(i?left:right)
          if(mode==='vent'){
            light.position.copy(actor.steam[i].p).add(new V(0,.04,.14))
            light.intensity=vent*(.15+.042*Math.sin(6*Math.PI*t+i))
          }else{
            light.position.copy(actor.flames[i].p).add(new V(0,.08,.18))
            light.intensity=power*(1.73+.56*Math.sin(8*Math.PI*t+i))
          }
        }
        frameCamera()
        c.drawImage(expose(size),index%columns*size,Math.floor(index/columns)*size)
      }
    }
  }
  for(const l of reflect)scene.remove(l)
  renderer.setSize(768,768,false)
  actor.team(team)
  actor.m.team.emissive.set(team)
  collar.color.set(0x4b99ff)
  // Keep the complete embedded data URL below a megabyte on this build.
  for(const quality of [.87,.83,.79,.75,.71,.67,.63,.59]){
    const url=out.toDataURL('image/webp',quality)
    if(url.startsWith('data:image/webp;')&&url.length<=1000000)return url
  }
  throw Error('Profile the portrait sheet before increasing the HUD budget')
}

window.renderIcons=()=>{
  const scene=new T.Scene(), cam=new T.PerspectiveCamera(26,1,.02,36)
  const renderer=new T.WebGLRenderer({canvas:canvas(768),antialias:true,preserveDrawingBuffer:true})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1
  const actor=buildActor(true)
  paintArmour(actor.root)
  scene.add(actor.root)
  actor.team(team)
  actor.m.eyes.emissiveIntensity=8
  lightRig(scene)
  const back=canvas(256),bg=back.getContext('2d')
  const mist=bg.createRadialGradient(81,94,24,81,94,149)
  mist.addColorStop(0,'#294273');mist.addColorStop(.66,'#13263c');mist.addColorStop(1,'#080c16')
  bg.fillStyle=mist
  bg.fillRect(0,0,256,256)
  scene.background=new T.CanvasTexture(back)
  scene.background.colorSpace=T.SRGBColorSpace
  actor.m.team.emissive.set(team)
  actor.m.team.emissiveIntensity=.125
  // Cold reflected light from the status lights around the collar.
  const blue=new T.PointLight(0x4b99ff,.273,1.25,1.87)
  blue.position.set(.26,2.584,.036)
  scene.add(blue)
  const glint=shine(scene)
  const eyes=[-1,1].map(sign=>glint(new V(),0xff5500,.395,.18,.94))
  const framing=(at,yaw,pitch,d,roll)=>{
    const r=d*Math.cos(pitch)
    cam.position.copy(at).add(new V(Math.sin(yaw)*r,d*Math.sin(pitch),Math.cos(yaw)*r))
    cam.lookAt(at)
    cam.rotateZ(roll)
    for(const [i,eye] of eyes.entries()){
      eye.position.set(i?.078:-.078,.003,.215).applyMatrix4(actor.head.matrixWorld)
    }
  }
  const expose=n=>{
    renderer.render(scene,cam)
    if(renderer.getContext().getError()!==0||renderer.getContext().isContextLost())throw Error('WebGL render failed')
    const out=canvas(n),c=out.getContext('2d')
    c.imageSmoothingQuality='high'
    c.drawImage(renderer.domElement,0,0,n,n)
    const g=c.createRadialGradient(n*.5,n*.45,n*.26,n*.5,n*.5,n*.71)
    g.addColorStop(0,'#03071400')
    g.addColorStop(1,'#030714b3')
    c.fillStyle=g
    c.fillRect(0,0,n,n)
    return out
  }
  actor.pose(.25,'Idle')
  const frameCamera=()=>framing(new V(.02,2.413,.346),.53,.185,2.3,-.099)
  frameCamera()
  const portrait=expose(256).toDataURL()
  const animation=animate(scene,actor,blue,renderer,frameCamera,expose)
  actor.pose(.16,'Push')
  jets(scene,actor,glint)
  framing(new V(-.03,1.86,1.25),-.69,.58,9.56,.072)
  const push=expose(128).toDataURL()
  return {portrait,push,animation}
}
