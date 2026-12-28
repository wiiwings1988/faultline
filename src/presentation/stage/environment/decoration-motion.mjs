import * as T from 'three'
import {DecorationParticles} from './decoration-particles.mjs'
import {safeCloneEnvMaterial} from './tsl-material.mjs'

const outlets=new Set(['spore','pollen','ember','vent'])
const ease=(t,a,b)=>T.MathUtils.smoothstep(t,a,b)
const variation=n=>{
  n=Math.imul(n^(n>>>16),0x7feb352d)
  n=Math.imul(n^(n>>>15),0x846ca68b)
  return ((n^(n>>>16))>>>0)/4294967296
}
function instanceSeed(object){
  const {x,z}=object.position
  let seed=Math.imul(Math.round(x*8),73856093)^Math.imul(Math.round(z*8),19349663)
  for(const c of object.name)seed=Math.imul(seed^c.charCodeAt(0),16777619)
  return seed
}

// Every pose is sampled from the authored rest transform. A culled model can
// re-enter the camera at any tick without integrating missed frames.
class Joint {
  constructor(node,{kind,axis,amount}){
    this.node=node
    this.kind=kind
    this.axis=new T.Vector3(...axis).normalize()
    this.amount=amount
    if(kind==='glow')this.source=node.material
    else if(kind==='slide')this.position=node.position.clone()
    else if(kind==='breathe')this.scale=node.scale.clone()
    else this.rotation=node.quaternion.clone()
  }
  pose(t,tremble){
    const {node,axis,kind,amount}=this
    if(kind==='glow'){
      // The loader shares a material across instances and sometimes even
      // different props. Keep the exact snow/wet shader on the private lamp.
      if(!this.lamp){
        this.lamp=safeCloneEnvMaterial(this.source)
      }
      node.material=this.lamp
      const pulse=ease(t,0,.42)*(1-ease(t,.51,1.6))
      this.lamp.emissiveIntensity=this.source.emissiveIntensity*(1+amount*pulse)
      return
    }
    if(kind==='breathe'){
      const peak=ease(t,0,.48)*(1-ease(t,.5,1.52))
      node.scale.copy(this.scale).multiplyScalar(1+amount*peak)
      return
    }
    // Coupled joints (notably meshing gears) use the same easing and ratio.
    const excursion=ease(t,0,1.15)*(1-ease(t,1.62,2.91))
    if(kind==='slide'){
      node.position.copy(this.position).addScaledVector(axis,amount*.68*excursion)
      return
    }
    let phase=.7*excursion
    if(kind==='spin')phase=ease(t,0,2.64)
    if(kind==='swing'){
      phase=Math.sin(t*(tremble?18:7.6))*Math.exp(-t*(tremble?2.65:1.35))*(1-ease(t,1.3,2.2))
    }
    node.quaternion.copy(this.rotation)
    node.rotateOnAxis(axis,T.MathUtils.degToRad(amount*phase))
  }
  reset(){
    if(this.source)this.node.material=this.source
    if(this.rotation)this.node.quaternion.copy(this.rotation)
    if(this.scale)this.node.scale.copy(this.scale)
    if(this.position)this.node.position.copy(this.position)
  }
  dispose(){this.reset();this.lamp?.dispose()}
}

const matrix=new T.Matrix4()
// Resolve the nozzle at launch, including moving ancestors. Exclude the
// preview turntable and its automatic scale from all physical coordinates.
function launch(socket,space,born,wind,seed,base){
  matrix.identity()
  for(let n=socket.node;n&&n!==space;n=n.parent){
    n.updateMatrix()
    matrix.premultiply(n.matrix)
  }
  const point=new T.Vector3().setFromMatrixPosition(matrix)
  const normal=new T.Vector3(...socket.axis).transformDirection(matrix)
  const xz=[point.x,point.z]
  // sample(born, xz).gust is capped and includes blast velocity. Take only
  // the base flow here, since WindField.particle integrates the impulse.
  const air=wind?.sample(born)
  const gust=wind?.sample(born,xz).baseGust
  const drift=air?{x:air.x*gust,z:air.z*gust}:{x:.42,z:-.14}
  Object.assign(socket,{point,normal,xz,born,drift,seed,base})
}

class Gesture {
  joints=[]
  sockets=[]
  playing=false
  update(t,time,layer,prop,seed){
    if(t<0||t>=3){
      this.reset()
      return false
    }
    this.playing=true
    const {wind,space,particles}=layer
    // The short cap shake precedes the puff. Air valves open near peak
    // dilation. Sample once per burst, even when entering mid-gesture.
    for(let i=0;i<this.sockets.length;i++){
      const socket=this.sockets[i]
      const delay=(socket.kind==='spore'?.24:.46)+i*.067
      if(t<delay)continue
      const stream=seed+i*2.39
      if(socket.seed!==stream){
        for(const joint of this.joints)joint.pose(delay,prop.spores)
        launch(socket,space,time-t+delay,wind,stream,prop.object.position.y)
      }
      particles.emit(socket,time,prop.span,wind)
    }
    for(const joint of this.joints)joint.pose(t,prop.spores)
    return true
  }
  reset(){
    if(!this.playing)return
    for(const joint of this.joints)joint.reset()
    for(const socket of this.sockets)socket.seed=undefined
    this.playing=false
  }
  dispose(){for(const joint of this.joints)joint.dispose()}
}

class Decoration {
  constructor(object,preview){
    this.object=object
    const slots=new Map()
    object.traverse(node=>{
      const spec=node.userData.ambient
      if(!spec)return
      const slot=spec.slot??0
      if(!slots.has(slot))slots.set(slot,new Gesture())
      const gesture=slots.get(slot)
      if(outlets.has(spec.kind)){
        gesture.sockets.push({node,...spec})
        this.emits=true
        if(spec.kind==='spore')this.spores=true
      }else gesture.joints.push(new Joint(node,spec))
    })
    this.gestures=[...slots.values()]
    if(!this.gestures.length)return
    if(this.emits){
      const size=new T.Box3().setFromObject(object).getSize(new T.Vector3())
      const extent=Math.max(size.x,size.y,size.z)
      this.span=preview?extent:T.MathUtils.clamp(extent,24,104)
    }
    this.seed=instanceSeed(object)
    this.period=preview?5.8:10+variation(this.seed)*8
    this.offset=preview?.08:.65+variation(this.seed+1)*8
  }
  update(time,layer){
    const cycle=Math.floor((time-this.offset)/this.period)
    const seed=this.seed+cycle*13
    const delay=cycle>0&&!layer.preview?variation(seed+3)*2:0
    const age=time-this.offset-cycle*this.period-delay
    if(cycle<0||age<0||age>=3.6){
      this.reset()
      return false
    }
    const count=this.gestures.length
    const first=(cycle+(layer.preview?0:Math.floor(variation(this.seed+2)*count)))%count
    const echoes=this.spores&&(layer.preview||variation(seed+7)>.38)
    let active=false
    for(let i=0;i<count;i++){
      const index=(i+first)%count
      const gesture=this.gestures[index]
      if(i===0||(echoes&&i<=2)){
        if(gesture.update(age-i*.26,time,layer,this,seed+index*.17))active=true
      }else gesture.reset()
    }
    return this.playing=active
  }
  reset(){
    if(!this.playing)return
    for(const gesture of this.gestures)gesture.reset()
    this.playing=false
  }
  dispose(){for(const gesture of this.gestures)gesture.dispose()}
}

export class AmbientLayer {
  list=[]
  beacons=[]
  constructor(space,wind,preview=false){
    this.space=space
    this.wind=wind
    this.preview=preview
    for(const object of preview?[space]:space.children){
      const prop=new Decoration(object,preview)
      if(prop.gestures.length)this.list.push(prop)
      // Keep actual lamp sockets only. Do not invent a light at the centre
      // of every building, rock or canopy.
      for(const gesture of prop.gestures)for(const joint of gesture.joints){
        if(joint.kind!=='glow'||!joint.source?.emissive||!joint.node.geometry)continue
        const {geometry}=joint.node
        if(!geometry.boundingBox)geometry.computeBoundingBox()
        this.beacons.push({object,node:joint.node,local:geometry.boundingBox.getCenter(new T.Vector3()),world:new T.Vector3()})
      }
    }
    this.active=this.list.length>0
    this.hasSpores=this.list.some(prop=>prop.spores)
    this.hasParticles=this.list.some(prop=>prop.emits)
    if(this.hasParticles)this.particles=new DecorationParticles(space)
  }
  lightRain(slot,camera,rain){
    if(!slot||rain<.02||camera.fit||!this.beacons.length)return
    const {x,y,w,h}=camera.bounds()
    let pick,first=Infinity,next=Infinity
    for(const lamp of this.beacons){
      if(!lamp.object.visible||!lamp.node.visible)continue
      const p=lamp.node.localToWorld(lamp.world.copy(lamp.local))
      const d=Math.max(Math.abs((p.x-x)/w-.5),Math.abs((p.z-p.y/Math.tan(.7)-y)/h-.5))
      if(d<first){next=first;first=d;pick=lamp}
      else if(d<next)next=d
    }
    if(!pick||first>=.55)return
    const {emissive,emissiveIntensity}=pick.node.material
    const brightness=Math.max(emissive.r,emissive.g,emissive.b)
    if(brightness<=.001)return
    slot.position.copy(pick.world)
    slot.color.copy(emissive).multiplyScalar(1/brightness)
    slot.distance=72
    slot.intensity=920*rain*Math.min(1,brightness*emissiveIntensity)*
      (1-ease(first,.39,.55))*ease(next-first,0,.06)
  }
  update(time){
    const previous=this.playing
    this.playing=false
    this.particles?.begin()
    for(const prop of this.list){
      if(!prop.object.visible){prop.reset();continue}
      if(prop.update(time,this))this.playing=true
    }
    this.particles?.finish()
    return Boolean(previous||this.playing)
  }
  reset(){
    for(const prop of this.list)prop.reset()
    this.particles?.begin()
    this.particles?.finish()
    this.playing=false
  }
  dispose(){
    for(const prop of this.list)prop.dispose()
    this.particles?.dispose()
    this.list.length=0
  }
}
