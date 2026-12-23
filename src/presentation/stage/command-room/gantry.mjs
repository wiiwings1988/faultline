import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, attribute, varying, positionLocal, uv,
  modelViewMatrix, cameraProjectionMatrix,
  float, vec2, vec3, vec4, pow, max, length,
} from 'three/tsl'

const {sin,cos,PI}=Math
const {smoothstep:step}=T.MathUtils
const v=(...xyz)=>new T.Vector3(...xyz)
const ink=0x181d22,iron=0x42484c,rail=0x59626a,steel=0x9ca4a4,paint=0xbc7827,boot=0x111417
const amber=0xff9826,white=0xd0eaff

// A common solids batch for both sides. Piston axes and hose segments follow
// the real moving pins, rather than inheriting a scaled parent transform.
function rig(root){
  const cast=new T.MeshStandardMaterial({roughness:.53,metalness:.68})
  const chrome=new T.MeshStandardMaterial({roughness:.25,metalness:.85})
  const bulb=new T.MeshBasicMaterial({toneMapped:false})
  const cable=new T.MeshStandardMaterial({roughness:.74,metalness:.09})
  const box=new T.BoxGeometry(),round=new T.CylinderGeometry(.5,.5,1,16)
  const nut=new T.CylinderGeometry(.5,.5,1,6)
  const s=new T.Shape()
  s.moveTo(-.5,-.32);s.lineTo(-.32,-.5);s.lineTo(.32,-.5);s.lineTo(.5,-.32)
  s.lineTo(.5,.32);s.lineTo(.32,.5);s.lineTo(-.32,.5);s.lineTo(-.5,.32);s.closePath()
  const block=new T.ExtrudeGeometry(s,{depth:.88,bevelEnabled:true,bevelSegments:1,bevelSize:.02,bevelThickness:.06}).center()
  const types={
    plate:[block,cast,140],beam:[box,cast,280],axle:[round,cast,190],
    bolt:[nut,chrome,132],rod:[round,chrome,96],hose:[round,cable,170],
    led:[box,bulb,84]
  }
  const batches={}
  for(const [name,[geo,mat,max]] of Object.entries(types)){
    const mesh=new T.InstancedMesh(geo,mat,max)
    mesh.frustumCulled=false
    mesh.receiveShadow=mat!==bulb
    mesh.castShadow=['plate','axle','rod'].includes(name)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count=0
    root.add(mesh)
    batches[name]=mesh
  }
  const m=new T.Matrix4(),axis=v(0,1,0),up=v(0,0,1),q=new T.Quaternion(),d=v(),mid=v(),size=v(),rgb=new T.Color()
  function insert(type,tint){
    const b=batches[type],i=b.count++
    b.setMatrixAt(i,m)
    rgb.setHex(tint)
    if(type==='led'||type==='lamp')rgb.multiplyScalar(2.25)
    b.setColorAt(i,rgb)
  }
  function part(type,tint,x,y,z,width,h,depth,angle=0){
    q.setFromAxisAngle(up,angle)
    m.compose(mid.set(x,y,z),q,size.set(width,h,depth))
    insert(type,tint)
  }
  function link(type,tint,a,b,width,depth=width){
    d.subVectors(b,a)
    const length=d.length()
    q.setFromUnitVectors(axis,d.normalize())
    mid.lerpVectors(a,b,.5)
    m.compose(mid,q,size.set(width,length,depth))
    insert(type,tint)
  }
  const fixed={}
  function seal(){
    for(const [k,b] of Object.entries(batches))fixed[k]=b.count
  }
  function begin(){for(const [k,b] of Object.entries(batches))b.count=fixed[k]}
  function end(){
    for(const b of Object.values(batches)){
      b.instanceMatrix.needsUpdate=true
      if(b.instanceColor)b.instanceColor.needsUpdate=true
    }
  }
  return {part,link,begin,end,seal}
}

function structure({part,link}){
  // Two weather seals and a maintenance conduit bridge above the launch well.
  for(const s of [-1,1]){
    const x=s*15.8
    part('plate',ink,x,1.22,-8,4.45,2.5,4.24)
    part('plate',rail,x,2.46,-8,4.19,.52,3.9)
    part('plate',iron,x,5.88,-8,3.29,6.65,3.26)
    part('beam',boot,x,5.1,-6.38,2.34,3.46,.21)
    for(let j=0;j<8;j++)part('beam',rail,x,3.73+.39*j,-6.22,2.05,.14,.19)
    for(const k of [-1,1]){
      part('beam',ink,x+k*1.34,5.98,-6.41,.27,5.67,.4)
      part('beam',paint,x+k*1.34,7.57,-6.18,.25,.54,.04)
    }
    // Recessed vertical channels behind the arm. The top sweep keeps
    // the central hatch and the helmet's skyline clear.
    const a=v(19.8*s,.05,-12),b=v(19.8*s,24,-12),c=v(12.4*s,31.4,-12)
    link('beam',ink,a,b,4.8,4)
    link('beam',iron,b,c,3.6,4)
    link('beam',rail,v(19*s,24,-9.92),v(12*s,31,-9.92),.43)
    for(const k of [-1,1]){
      const r=19.76*s+k*1.26
      link('axle',rail,v(r,0,-9.65),v(r,23.43,-9.65),.62)
      for(let j=0;j<8;j++)part('axle',ink,r,1.08+j*2.97,-9.65,.86,.32,.86)
    }
    for(let j=0;j<5;j++){
      const px=(17.55-j*.93)*s
      part('plate',rail,px,26.75+j*.91,-9.94,.45,2.21,.38,-s*.779)
    }
    for(const z of [-12,-8]){
      link('axle',iron,v(7.5*s,31.82,z),v(29*s,31.82,z),1.27)
      for(let j=0;j<7;j++){
        const r=10+j*2.9
        link('axle',ink,v((r-.23)*s,31.82,z),v((r+.23)*s,31.82,z),1.55)
      }
    }
    part('plate',ink,s*11.3,29.72,-8.6,6.1,1.12,2.12)
    part('beam',rail,s*11.3,29.86,-7.5,5.6,.66,.18)
    for(let n=0;n<6;n++)part('led',white,s*(9.3+n*.78),29.82,-7.36,.61,.23,.08)
    part('led',amber,s*17.92,21.42,-9.86,.1,1.83,.12)
  }
  part('beam',ink,0,32.35,-9.43,33,2.32,5.52)
  part('beam',rail,0,31.52,-6.54,33,.51,.59)
  part('beam',iron,0,32.72,-6.55,33,.54,.42)
  for(let j=0;j<13;j++)part('beam',rail,(j-6)*2.49,32.12,-6.52,.27,2.23,.32,(j%2?1:-1)*1.19)
}

function hinge(r,a,radius){
  const {x,y,z}=a
  for(const [size,end,tint] of [[1,1.11,ink],[.87,1.21,rail],[.64,1.32,iron],[.43,1.41,boot],[.29,1.48,steel]]){
    r.link('axle',tint,v(x,y,z+(size===1?-1.15:end-.15)),v(x,y,z+end),radius*2*size)
  }
  for(let j=0;j<6;j++){
    const angle=j*PI/3,px=x+.76*radius*cos(angle),py=y+.76*radius*sin(angle)
    r.link('bolt',steel,v(px,py,z+1.2),v(px,py,z+1.31),.14*radius)
  }
}

function line(r,a,b,c,d,thickness){
  // Cubic hose with a fixed slack loop over the elbow.
  let start=a
  for(let j=1;j<=12;j++){
    const t=j/12,u=1-t
    const end=v().addScaledVector(a,u*u*u).addScaledVector(b,3*u*u*t)
      .addScaledVector(c,3*u*t*t).addScaledVector(d,t*t*t)
    const tail=end.clone().lerp(start,-.11)
    r.link('hose',boot,start,tail,thickness)
    if(j===1||j===11)r.link('rod',rail,start,start.clone().lerp(end,.5),thickness*1.48)
    start=end
  }
}

function piston(r,a,b){
  const at=t=>a.clone().lerp(b,t)
  r.link('axle',ink,a,at(.59),.56)
  r.link('axle',paint,at(.085),at(.44),.62)
  r.link('rod',steel,at(.52),b,.29)
  for(const t of [.03,.43,.54,.9])r.link('axle',rail,at(t),at(t+.05),t<.56?.68:.46)
}

function articulated(r,side,t,p,activity){
  const u=step(p,.16,.78)
  const unlock=step(p,.045,.29)
  const settle=sin(PI*step(p,.74,.98))
  const idle=sin(t*.73+side)*.042+sin(t*.21)*.028
  const retract=u+.018*settle+u*activity*.12
  const a=.26-.29*retract+idle*.42*u
  const b=-.19-.76*retract+idle*u
  const base=v(15.8*side,9.15,-7.84)
  const elbow=v(base.x-6.6*sin(a)*side,base.y+6.6*cos(a),base.z)
  const wrist=v(elbow.x-3.19*cos(b)*side,elbow.y+3.19*sin(b),base.z)
  const inward=-side
  // Parallel clevis plates, visible gasket between the painted cheek castings.
  for(const [from,to,width,tint] of [[base,elbow,2.12,paint],[elbow,wrist,1.43,iron]]){
    const at=(q,z)=>from.clone().lerp(to,q).add(v(0,0,z))
    r.link('plate',ink,at(.01,0),at(.995,0),width,1.74)
    r.link('plate',tint,at(.07,.69),at(.94,.69),width*.92,.6)
    r.link('plate',tint,at(.07,-.69),at(.94,-.69),width*.92,.6)
    r.link('beam',ink,at(.18,1),at(.85,1),width*.56,.11)
    if(from===base){
      const angle=Math.atan2(to.y-from.y,to.x-from.x)
      for(let j=0;j<6;j++){
        const f=at(.26+j*.096,1.09)
        r.part('beam',paint,f.x,f.y,f.z,.28,width*.55,.045,angle-.34)
      }
    }
  }
  const cylinderA=base.clone().add(v(inward*1.41,-.68,.38))
  const cylinderB=elbow.clone().add(v(inward*.88,-.32,.38))
  piston(r,cylinderA,cylinderB)
  r.link('axle',rail,base,cylinderA,.77)
  r.link('axle',rail,elbow,cylinderB,.64)
  const pistonA=base.clone().lerp(elbow,.58).add(v(0,0,1.37))
  const pistonB=wrist.clone().lerp(elbow,.33).add(v(0,0,1.37))
  piston(r,pistonA,pistonB)
  for(const pt of [pistonA,pistonB])r.link('bolt',steel,pt.clone().add(v(0,0,-.46)),pt.clone().add(v(0,0,.21)),.44)
  for(const offset of [0,.4]){
    line(r,base.clone().add(v(side,-.32,-.44+offset)),
      base.clone().add(v(4.46*side,1.68,-.81+offset)),
      elbow.clone().add(v(2.73*side,4.9,-.82+offset)),
      elbow.clone().add(v(-.49*side,.58,-.69+offset)),.27)
  }
  line(r,elbow.clone().add(v(.68*side,0,.15)),elbow.clone().add(v(.26*side,3.11,.25)),
    wrist.clone().add(v(0,3.61,.16)),wrist,.21)
  hinge(r,base,1.53);hinge(r,elbow,1.28);hinge(r,wrist,.86)
  // Opposed jaws spread before the arm folds, exposing two striped service pads.
  for(const k of [-1,1]){
    const one=wrist.clone().add(v(inward*(.66+.3*unlock),k*(.88+.64*unlock),.44))
    const tip=one.clone().add(v(inward*(.91-.29*unlock),-.2*k,0))
    r.link('plate',rail,wrist,one,.5,.75)
    r.link('plate',paint,one,tip,.54,.82)
    r.link('beam',ink,one.clone().add(v(0,-.26*k,0)),tip.clone().add(v(0,-.26*k,0)),.18,.72)
  }
  r.part('led',unlock<.6?amber:white,wrist.x,wrist.y,wrist.z+1.53,.29,.11,.05)
  // A quarter-turn stopcock on the return line vents above the wrist.
  const valve=wrist.clone().add(v(.58*side,.57,.87))
  const nozzle=valve.clone().add(v(0,.68,0))
  r.link('axle',ink,valve,nozzle,.39)
  r.link('rod',steel,nozzle.clone().add(v(0,-.16,0)),nozzle,.47)
  const stem=valve.clone().add(v(0,.28,.62))
  r.link('bolt',rail,valve.clone().add(v(0,.28,0)),stem,.33)
  r.part('beam',0xb74821,stem.x,stem.y,stem.z,.83,.15,.12,side*PI*.5*(1-unlock))
  return nozzle
}

function workLight(root,s){
  const light=new T.SpotLight(0xcbe0ec,145,31,.29,.67,1.6)
  light.position.set(11.3*s,29.31,-8.56)
  root.add(light,light.target)
  const geometry=new T.CylinderGeometry(.71,5.74,23.5,24,1,true)
  geometry.translate(0,-11.75,0)
  const powerU=uniform(0)
  const material=new MeshBasicNodeMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.BackSide,toneMapped:false,
  })
  material.uniforms={power:powerU}
  material.colorNode=vec3(0.59,0.79,1.0)
  material.opacityNode=pow(uv().y,2.3).mul(powerU)
  const volume=new T.Mesh(geometry,material)
  volume.position.copy(light.position)
  volume.renderOrder=3
  root.add(volume)
  const axis=v(0,-1,0),dir=v()
  return (t,p,activity)=>{
    const move=sin(.48*t+s*1.6)
    light.target.position.set(s*(11.74+1.37*move-1.82*activity),8.2,-1.5+.72*cos(.41*t))
    const power=.65+step(p,.24,.88)*.31+activity*.43
    light.intensity=172*power
    material.uniforms.power.value=.087*power
    volume.quaternion.setFromUnitVectors(axis,dir.subVectors(light.target.position,light.position).normalize())
  }
}

function vapor(root){
  // Use instanced camera-facing billboard quads so WebGPU (1px point limit) renders full-size steam puffs.
  const count=18,baseQuad=new T.PlaneGeometry(1,1)
  const geometry=new T.InstancedBufferGeometry()
  geometry.index=baseQuad.index
  geometry.attributes.position=baseQuad.attributes.position
  const xyz=new T.InstancedBufferAttribute(new Float32Array(3*count),3)
  xyz.setUsage(T.DynamicDrawUsage)
  const weights=new T.InstancedBufferAttribute(new Float32Array(count),1)
  weights.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('aCenter',xyz);geometry.setAttribute('aWeight',weights)
  geometry.instanceCount=count
  const aCenter=attribute('aCenter','vec3')
  const aWeight=attribute('aWeight','float')
  const vLevel=varying(aWeight,'vVaporLevel')
  const vQuad=varying(positionLocal.xy,'vVaporQuad')
  const material=new MeshBasicNodeMaterial({depthWrite:false,transparent:true,toneMapped:false})
  material.vertexNode=Fn(()=>{
    const eye=modelViewMatrix.mul(vec4(aCenter,1.0))
    const worldSize=float(1.7).sub(aWeight.mul(0.86)).mul(3.6)
    return cameraProjectionMatrix.mul(vec4(eye.xy.add(positionLocal.xy.mul(worldSize)),eye.z,eye.w))
  })()
  const f=max(0.0,float(1.0).sub(length(vQuad).mul(2.0)))
  material.colorNode=vec3(0.67,0.74,0.81)
  material.opacityNode=vLevel.mul(0.23).mul(f).mul(f)
  const foam=new T.Mesh(geometry,material)
  foam.frustumCulled=false;foam.renderOrder=4
  root.add(foam)
  return (t,p,left,right)=>{
    const phase=step(p,.19,.49)
    for(let j=0;j<count;j++){
      const a=j%2?left:right,side=j%2?-1:1
      const u=(t*1.4+j*.597)%1
      xyz.setXYZ(j,a.x+side*u*(.81+.74*sin(5*j+t)),a.y+.08+3.27*u,a.z+.59*u*cos(j*2+t))
      const pressure=phase*(1-step(p,.45,.84))+.18*powPositive(sin(t*.49+side*1.41))
      weights.setX(j,pressure*sin(u*PI))
    }
    xyz.needsUpdate=weights.needsUpdate=true
  }
}
const powPositive=x=>Math.max(0,x)**14

export function createGantry(root){
  const carriage=new T.Group()
  carriage.name='Armour service gantry'
  root.add(carriage)
  const r=rig(carriage)
  structure(r);r.seal()
  const port=workLight(carriage,-1),starboard=workLight(carriage,1),steam=vapor(carriage)
  function update(t,p,activity=0){
    r.begin()
    const left=articulated(r,-1,t,p,activity),right=articulated(r,1,t,p,activity)
    r.end()
    port(t,p,activity);starboard(t,p,activity)
    steam(t,p,left,right)
  }
  update(0,0,0)
  return update
}
