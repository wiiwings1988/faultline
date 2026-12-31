// A distant battlefield behind the real skinned hero, with separate depth
// layers for cloud banks, psionic discharges, airborne ash and foreground rock.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {abs,mix,smoothstep as fade,texture,uniform,uv,vec2,vec3} from 'three/tsl'
import {softLight} from './artanis-blade.mjs'
import {aiurRuins} from './aiur-ruins.mjs'
import {lightning} from './aiur-storm.mjs'
import {aiurFlights} from './aiur-air.mjs'

const {sin,cos,PI}=Math
const {lerp,smoothstep}=T.MathUtils

// Stable per visit; sampling the room clock is enough to resume any layer.
function generator(state){
  return ()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
}

function vaporMap(random){
  const c=document.createElement('canvas')
  c.width=c.height=256
  const ctx=c.getContext('2d')
  const pixels=ctx.createImageData(256,256)
  const field=new Float32Array(256*256)
  for(let n=4;n<=128;n*=2){
    const grid=Float32Array.from({length:(n+1)**2},()=>random()-.5)
    for(let i=0;i<field.length;i++){
      const u=(i%256)*n/256,v=(i>>8)*n/256,k=Math.floor(u)+(n+1)*Math.floor(v)
      const x=smoothstep(u%1,0,1),y=smoothstep(v%1,0,1)
      field[i]+=lerp(lerp(grid[k],grid[k+1],x),lerp(grid[k+n+1],grid[k+n+2],x),y)*Math.pow(4/n,.57)
    }
  }
  for(let i=0;i<field.length;i++){
    const r=Math.hypot(i%256-128,(i>>8)-128)/128
    const a=smoothstep(.52+field[i],.02,1.02)*(1-smoothstep(r,.28,1))
    pixels.data.set([255,255,255,Math.round(255*a)],4*i)
  }
  ctx.putImageData(pixels,0,0)
  // The same octave field without the radial falloff supplies the cloud
  // ceiling. Mirrored wrapping keeps both axes continuous above the painting.
  const bytes=Uint8Array.from(field,v=>Math.round(255*smoothstep(v,-.83,.83)))
  const noise=new T.DataTexture(bytes,256,256,T.RedFormat)
  noise.wrapS=noise.wrapT=T.MirroredRepeatWrapping
  noise.magFilter=noise.minFilter=T.LinearFilter
  noise.needsUpdate=true
  return {cloud:new T.CanvasTexture(c),noise}
}

function sky(root,map,noise){
  // Leave the approved 16:10 gate flat. Curve only the outer wings around
  // the orbit, keeping the horizon level as they turn toward the camera.
  const plane=new T.PlaneGeometry(5,5,160,100)
  const {position,uv:coords}=plane.attributes
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i)
    const arc=Math.max(0,Math.abs(x)-.5)*PI/2
    const depth=66*(1-cos(arc))
    if(arc>0)position.setXYZ(i,Math.sign(x)*(.5+.64*sin(arc)),y+depth*.0035,depth)
    coords.setXY(i,x+.5,y+.5)
  }
  // Crossfade on all four sides *inside* the original image. In a tall
  // viewport an edge texel must never be projected across the uncovered sky.
  const m=new MeshBasicNodeMaterial({map,fog:false,depthWrite:false})
  m.addEventListener('dispose',()=>noise.dispose())
  const at=uv(),side=abs(at.x.sub(.5)),drift=uniform(0)
  const art=texture(map,at).rgb
  const skyUV=at.mul(vec2(1.6,1))
  const broad=texture(noise,skyUV.mul(1.45).add(vec2(drift,.19))).r
  const billow=texture(noise,skyUV.mul(3.8).add(vec2(.48,drift.mul(-.6)))).r
  const density=fade(.19,.84,broad.mul(.72).add(billow.mul(.28)))
  const clouds=mix(vec3(.008,.016,.033),vec3(.091,.15,.228),density)
  const haze=fade(-.13,.21,at.y).mul(fade(.2,.61,at.y).oneMinus())
  const horizon=mix(vec3(.135,.15,.18),vec3(.33,.22,.135),fade(.15,.85,at.x))
  const extension=mix(clouds,horizon,haze.mul(.77))
  const ceiling=fade(.81,.993,at.y)
  const inside=fade(.46,.498,side).oneMinus().mul(ceiling.oneMinus()).mul(fade(.005,.075,at.y))
  const exposure=fade(1.04,1.98,at.y).mul(.67).oneMinus().mul(fade(-.48,.14,at.y))
  m.colorNode=mix(extension,art,inside).mul(exposure)
    .mul(vec3(.85,.87,.91)).mul(uniform(m.color))
  const plate=new T.Mesh(plane,m)
  plate.renderOrder=-20
  plate.frustumCulled=false
  root.add(plate)
  return {plate,drift}
}

function vapor(root,map,color,x,y,z,width,height,angle,opacity,phase,wind){
  const m=new T.MeshBasicMaterial({map,color,transparent:true,depthWrite:false,fog:false})
  const layer=new T.Mesh(new T.PlaneGeometry(width,height),m)
  layer.renderOrder=z<0?1:4
  root.add(layer)
  return (t,flash)=>{
    const a=t*.23+phase
    layer.position.set(x+wind*sin(a),y+height*.12*cos(a*1.45),z)
    layer.rotation.z=angle+.07*sin(a*.81)
    layer.scale.y=1+.13*cos(a)
    m.opacity=opacity*(.81+.19*sin(1.54*a)+.15*flash)
  }
}

function landscape(root,map,glow,vaporTex,noise,eye,restView){
  const distant=new T.Group()
  // The storm, sun and discharge keep their world bearings throughout a
  // drag. The image aspect remains fixed, including during panel resizing.
  distant.quaternion.copy(restView)
  distant.position.set(0,0,-94).applyQuaternion(restView).add(eye)
  root.add(distant)
  const {plate,drift}=sky(distant,map,noise)
  const discharge=lightning(distant,glow)
  const width=94*36/32.9
  const height=width*map.image.height/map.image.width
  plate.scale.set(width,height,1)
  const banks=[
    vapor(distant,vaporTex,0x112338,-22,20,4,79,24,-.16,.62,1.4,14),
    vapor(distant,vaporTex,0x506680,23,15,8,63,19,.32,.38,.1,-12),
    vapor(distant,vaporTex,0x293449,-7,29,12,94,27,.19,.54,3.8,19),
    vapor(distant,vaporTex,0xc79770,29,-17,15,39,6,.19,.48,2,9),
    vapor(distant,vaporTex,0x797886,-27,-17,19,44,8,-.06,.48,4,6),
  ]
  const sun=softLight(distant,glow,0xffb667,34,19,.12,2)
  return (t,gate)=>{
    drift.value=t*.008
    const flash=discharge(t,width,height,94*gate)
    plate.material.color.setRGB(.84+flash*.20,.87+flash*.34,.93+flash*.52)
    for(const bank of banks)bank(t,flash)
    sun.position.set(.36*width,-.133*height,3)
    sun.material.opacity=.14+.046*sin(.91*t)+.028*sin(.37*t)
  }
}

function brokenRidge(root,random){
  const floor=new T.Mesh(new T.PlaneGeometry(130,57),new T.MeshStandardMaterial({
    color:0x26212a,roughness:.92,metalness:.13}))
  floor.rotation.x=-PI/2
  floor.position.z=-8
  floor.receiveShadow=true
  root.add(floor)
  const stone=new T.IcosahedronGeometry(1,1)
  const pos=stone.getAttribute('position')
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    const f=.99+.15*sin(6.7*x+8*y)*cos(z*8.4)
    pos.setXYZ(i,x*f,y*f,z*f)
  }
  stone.computeVertexNormals()
  const ridge=new T.InstancedMesh(stone,new T.MeshStandardMaterial({
    roughness:.75,metalness:.28,flatShading:true}),175)
  ridge.receiveShadow=ridge.castShadow=true
  const tmp=new T.Object3D(),tint=new T.Color()
  function shard(i,x,y,z,r,h,d,roll){
    tmp.position.set(x,y,z)
    tmp.scale.set(r,h,d)
    tmp.rotation.set(.35*(random()-.5),.42*(random()-.5),roll)
    tmp.updateMatrix()
    ridge.setMatrixAt(i,tmp.matrix)
    ridge.setColorAt(i,tint.setHex(i%3===0?0x422e2c:0x27242d).multiplyScalar(.5+.7*random()))
  }
  for(let i=0;i<173;i++){
    const x=(random()-.5)*56,z=18*random()-3
    const r=(.23+2.8*random())*(.26+.74*smoothstep(Math.abs(x),6,13))
    shard(i,x,.03,z,r*1.38,r*.53,r,(random()-.5)*1.08)
  }
  shard(173,6.7,1.03,15.3,4.22,.78,.99,.39)
  shard(174,-10,1.14,12.5,3.46,1.12,1.49,-.36)
  root.add(ridge)
}

function cinders(root,random){
  const count=116
  const g=new T.IcosahedronGeometry(1,0)
  const motes=new T.InstancedMesh(g,new T.MeshBasicMaterial({fog:false}),count)
  const temp=new T.Object3D(),color=new T.Color()
  const trajectories=Array.from({length:count},(_,i)=>{
    motes.setColorAt(i,color.setHex(i%4?0xffad59:0x789fd0).multiplyScalar(.51+random()*2))
    return {x:(random()-.5)*48,z:random()*32-15,seed:random(),size:.009+.022*random(),speed:.044+.097*random()}
  })
  motes.instanceMatrix.setUsage(T.DynamicDrawUsage)
  motes.frustumCulled=false
  root.add(motes)
  return t=>{
    trajectories.forEach(({x,z,seed,size,speed},i)=>{
      const u=(t*speed+seed)%1,r=size*sin(PI*u)
      temp.position.set(x+4.7*u+.44*sin(i+t*2),u*15,z+.41*cos(i+t))
      temp.scale.set(r,r*(1.2+seed*1.46),r)
      temp.rotation.z=-.42+.25*cos(t+i)
      temp.updateMatrix()
      motes.setMatrixAt(i,temp.matrix)
    })
    motes.instanceMatrix.needsUpdate=true
  }
}

export function aiurBattlefield(root,wall,glow,library,mixers,eye,restView){
  const {cloud,noise}=vaporMap(generator(6137))
  // Keep the original ridge layout independent of future sky edits.
  const random=generator(3185135457)
  const far=landscape(root,wall,glow,cloud,noise,eye,restView)
  const ruins=aiurRuins(root,library.ruins,library.ribbon,mixers,glow,cloud)
  const flights=aiurFlights(root,library,mixers,glow,eye,restView)
  brokenRidge(root,random)
  const embers=cinders(root,random)
  const smoke=[
    vapor(root,cloud,0xe2bb93,-12,3.2,9,17,6,-.32,.58,1.4,2.3),
    vapor(root,cloud,0xceae90,-7,2.3,14.5,10,3,-.28,.49,2,1.6),
    vapor(root,cloud,0xffc891,13,3.4,10,15,5.6,.29,.6,4,1.8),
    vapor(root,cloud,0x7a7682,6,1.8,15,15,2.6,.16,.5,6.5,-1.6),
  ]
  return (t,order,camera)=>{
    const gate=2*Math.tan(T.MathUtils.degToRad(camera.fov)*.5)
    far(t,gate)
    flights(t,gate,camera)
    ruins(t)
    embers(t)
    for(const drift of smoke)drift(t,order)
  }
}
