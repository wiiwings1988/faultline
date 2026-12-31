// PLACEHOLDER_SC2. Work follows the actor's sampled clip, including stage
// changes, paused construction and scrubbed building morphs. Only an actual
// resource handoff can instantiate a held-position Death actor.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {materialColor,uniform,vec4} from 'three/tsl'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {sc2WorkerPack} from '../models/sc2/worker-assets.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {safeCompile,safeInitTexture} from './renderer.mjs'
import {workerBatches} from './sc2-worker-batches.mjs'

const {clamp,lerp}=T.MathUtils
const point=new T.Vector3(),orientation=new T.Quaternion(),worldScale=new T.Vector3()
const morphModels={
  sc2_orbital_command:'command_center',sc2_planetary_fortress:'command_center',
  sc2_lair:'hatchery',sc2_hive:'hatchery',sc2_gateway:'gateway',sc2_warpgate:'gateway',
}
const maxDeliveries=24

function sample(track,ms){
  const {times,values}=track
  for(let i=1;i<times.length;i++)if(ms<times[i]){
    return lerp(values[i-1],values[i],clamp((ms-times[i-1])/(times[i]-times[i-1]),0,1))
  }
  return values[values.length-1]
}

function curve(track,Type){
  if(track.times.length===1)return ()=>track.values[0]
  const interp=new Type('Death',track.times,track.values.flat()).createInterpolant()
  return ms=>interp.evaluate(ms)
}

// The crystal is a genuine one-joint mesh. Its mask and light are keyed
// independently of the eight crystal fragments and eleven blue sparks.
function crystalPool(data,map){
  const c=data.mineral.crystal,rect=data.atlas.rects[c.texture]
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(c.vertices,3))
  const uv=new T.Float32BufferAttribute(c.uv,2)
  for(let i=0;i<uv.count;i++){
    uv.setXY(i,(rect.x+.5+uv.getX(i)*(rect.w-1))/data.atlas.size,
      (rect.y+.5+uv.getY(i)*(rect.h-1))/data.atlas.size)
  }
  geo.setAttribute('uv',uv)
  geo.setIndex(c.indices)
  const location=curve(c.location,T.VectorKeyframeTrack)
  const rotation=curve(c.rotation,T.QuaternionKeyframeTrack)
  const scale=curve(c.scale,T.VectorKeyframeTrack)
  const midtone=uniform(0).onObjectUpdate(({object})=>object.crystalOffset??0)
  const glow=uniform(1).onObjectUpdate(({object})=>object.crystalGain??1)
  const material=new MeshBasicNodeMaterial({
    map,transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,
  })
  material.forceSinglePass=true
  material.colorNode=vec4(materialColor.rgb.mul(glow),materialColor.a.add(midtone).clamp(0,1))
  const slots=Array.from({length:maxDeliveries},()=>{
    const mesh=new T.Mesh(geo,material)
    mesh.name='sc2.work.crystal'
    mesh.frustumCulled=false
    mesh.renderOrder=RENDER_ORDER.MODEL_TRANSPARENT
    mesh.raycast=()=>{}
    mesh.visible=false
    return {mesh,born:-Infinity,point:new T.Vector3(),rotation:new T.Quaternion()}
  })
  let next=0
  return {slots,acquire(position,quaternion,time){
    const slot=slots[next]
    next=(next+1)%slots.length
    slot.point.copy(position)
    slot.rotation.copy(quaternion)
    slot.born=time
  },draw(time){
    for(const slot of slots){
      const ms=(time-slot.born)*1000,mesh=slot.mesh
      mesh.visible=ms>=0 && ms<c.midtone.times[c.midtone.times.length-1] && sample(c.midtone,ms)>-1
      if(!mesh.visible)continue
      mesh.position.fromArray(location(ms)).multiplyScalar(SC2_SCALE).applyQuaternion(slot.rotation).add(slot.point)
      mesh.quaternion.fromArray(rotation(ms)).premultiply(slot.rotation)
      mesh.scale.fromArray(scale(ms)).multiplyScalar(SC2_SCALE)
      mesh.crystalOffset=sample(c.midtone,ms)
      mesh.crystalGain=1+sample(c.light,ms)
    }
  },reset(){
    for(const slot of slots){slot.born=-Infinity;slot.mesh.visible=false}
  },dispose(){
    for(const slot of slots)slot.mesh.removeFromParent()
    geo.dispose()
    material.dispose()
  }}
}

export class Sc2WorkerEffects {
  states=new WeakMap()
  anchors=new WeakMap()
  disposed=false

  constructor(scene,loader,surfaceHeightAt){
    this.scene=scene
    this.loader=loader
    this.heightAt=surfaceHeightAt
  }

  prepare(){
    if(this.disposed || !sc2WorkerPack || !this.loader?.loadModule)return
    if(!this.job)this.job=this.loader.loadModule(sc2WorkerPack).then(async ({default:data})=>{
      if(this.disposed)return
      const image=new Image()
      image.src=data.atlas.url
      await image.decode()
      if(this.disposed)return
      const map=this.map=new T.Texture(image)
      map.colorSpace=T.SRGBColorSpace
      map.flipY=false
      map.generateMipmaps=false
      map.minFilter=T.LinearFilter
      map.needsUpdate=true
      this.crystals=crystalPool(data,map)
      this.particles=workerBatches(map,data.atlas)
      for(const slot of this.crystals.slots)this.scene.add(slot.mesh)
      this.scene.add(...this.particles.meshes)
      this.data=data
    }).catch(error=>{
      this.job=null
      console.warn('星际工人附加特效加载失败，保留已有作业动画与接触特效',error)
    })
    return this.job
  }

  async prewarm(renderer,camera,scene,fieldTarget){
    this.camera=camera
    await this.prepare()
    if(!this.data || this.disposed || this.warmed)return
    safeInitTexture(renderer,this.map)
    const root=new T.Group()
    // Compile siblings to avoid reparenting live slots during async warmup.
    for(const mesh of [...this.particles.meshes,this.crystals.slots[0].mesh]){
      const sibling=new T.Mesh(mesh.geometry,mesh.material)
      sibling.frustumCulled=false
      root.add(sibling)
    }
    try{
      await safeCompile(renderer,root,camera,scene,fieldTarget)
      this.warmed=true
    }finally{root.clear()}
  }

  deliver(f,actor,time){
    if(!this.data || f.type!=='delivery')return
    const mineral=f.style==='sc2_drop_mineral'
    if(!mineral && f.style!=='sc2_drop_gas')return
    const model=mineral?this.data.mineral:this.data.gas
    orientation.identity()
    if(!actor?.body?.workerCargoPoint?.(point,orientation)){
      point.set(f.x,(this.heightAt?.(f.x,f.y)??0)+14,f.y)
    }
    if(mineral)this.crystals.acquire(point,orientation,time)
    for(const event of model.clips.Death.events){
      const emitter=model.emitters[event.emitter]
      worldScale.fromArray(emitter.offset).multiplyScalar(SC2_SCALE).applyQuaternion(orientation).add(point)
      for(const [ms,n] of event.bursts){
        this.particles.emit(emitter,n,worldScale,orientation,SC2_SCALE,1,time+ms*.001,true)
      }
    }
  }

  work(e,body,time){
    if(!this.data || !body || e.halted || e.started===false)return
    if(e.kind==='sc2_probe'){
      // The existing blue gather orb and warp ignition are already attached.
      if(e.gasCargo>0 && body.workerCargoRig){
        this.follow(e,body,time,'gascube',body.workerCargoRig,'Stand',time*1000)
      }
      return
    }
    if(e.kind==='sc2_scv' || e.kind==='sc2_mule' || e.kind==='sc2_drone'){
      if(!(e.work || e.gathering) || e.moving || e.firing)return
      if(e.kind==='sc2_scv' && body.workerWorkPhase){
        // The SCV 01 rig exposes its own drill and welder joints and clip length.
        const phase=body.workerWorkPhase(time)
        if(phase!=null)this.follow(e,body,time,'scv',null,'Work',phase*this.data.scv.clips.Work.duration)
        return
      }
      const action=body.workerAction
      if(action)this.follow(e,body,time,e.kind.slice(4),body.workerRig,action.getClip().name,action.time*1000)
      return
    }
    const morph=morphModels[e.morphTarget]
    const action=morph ? body.workerAction : body.workerBuildAction
    const rig=morph ? body.workerRig : body.workerBuildRig
    if(!action || !rig || !rig.visible)return
    this.follow(e,body,time,morph??body.workerBuildKey,rig,action.getClip().name,action.time*1000)
  }

  follow(e,body,time,key,rig,name,ms){
    const model=this.data[key],clip=model?.clips[name]
    if(!clip)return
    let state=this.states.get(body)
    if(!state){
      state={rates:new Float32Array(32)}
      this.states.set(body,state)
    }
    if(state.time===time && state.id===e.id && state.clip===clip)return
    const delta=time-state.time
    const fresh=state.id!==e.id || state.clip!==clip || delta>.25 || delta<0 || ms<state.ms
    const prev=fresh ? Math.max(-1,ms-100) : state.ms
    const dt=fresh ? 1/30 : Math.min(.1,delta)
    if(fresh)state.rates.fill(0)
    state.time=time
    state.clip=clip
    state.id=e.id
    state.ms=ms
    if(dt<=0 || ms===prev)return
    // Preserve burst crossings when clip time is sampled at a low frame rate.
    // The one-shot terminal pose does not continue producing particles.
    for(const event of clip.events){
      const idx=event.emitter,p=model.emitters[idx]
      const current=state.rates[idx]+sample(event.rate,ms)*dt
      let count=Math.floor(current)
      state.rates[idx]=current-count
      for(const burst of event.bursts)if(burst[0]>prev && burst[0]<=ms)count+=burst[1]
      if(!count)continue
      let scale=SC2_SCALE
      if(rig){
        let map=this.anchors.get(rig)
        if(!map){map=new Map();this.anchors.set(rig,map)}
        if(!map.has(p.joint))map.set(p.joint,rig.getObjectByName(p.joint)??null)
        const node=map.get(p.joint)
        if(node){
          node.updateWorldMatrix(true,false)
          node.matrixWorld.decompose(point,orientation,worldScale)
          if(worldScale.x<.001)continue
        }else{
          rig.getWorldQuaternion(orientation)
          rig.localToWorld(point.fromArray(p.offset))
        }
        if(key.endsWith('_build'))scale=rig.scale.x
      }else{
        body.workToolWorld(point)
        orientation.identity()
      }
      // Preserve continuous source timing alongside the existing work-contact
      // pulses. Limit overlap from simultaneous sites in the gameplay camera.
      const gain=key==='scv'?.72:key==='protoss_build'?.55:key==='terran_build'?.68:1
      this.particles.emit(p,count,point,orientation,scale,gain,time)
    }
  }

  draw(time){
    this.particles?.draw(time,this.camera)
    this.crystals?.draw(time)
  }

  reset(){
    this.states=new WeakMap()
    this.anchors=new WeakMap()
    this.particles?.reset()
    this.crystals?.reset()
  }

  dispose(){
    this.disposed=true
    this.reset()
    this.particles?.dispose()
    this.crystals?.dispose()
    this.map?.dispose()
    this.data=this.crystals=this.particles=this.job=this.map=null
  }
}
