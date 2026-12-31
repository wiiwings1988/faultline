// PLACEHOLDER_SC2. Local M3 effect playback. The animator owns no spell
// rules, target searches or damage timers. It consumes already visible poses.
import * as T from 'three'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {workerBatches} from '../stage/sc2-worker-batches.mjs'
import {safeCompile,safeInitTexture} from '../stage/renderer.mjs'
import {AbilityRigs} from './ability-rigs.mjs'
import {abilityBeams} from './ability-beams.mjs'

const up=new T.Vector3(0,1,0),offset=new T.Vector3(),dir=new T.Vector3()
const q=new T.Quaternion(),basis=new T.Quaternion(),v=new T.Vector3()
const {clamp,lerp}=T.MathUtils

function sample({times,values},ms) {
  for(let i=1;i<times.length;i++)if(ms<times[i]){
    return lerp(values[i-1],values[i],clamp((ms-times[i-1])/Math.max(1,times[i]-times[i-1]),0,1))
  }
  return values[values.length-1]
}

export async function loadAbilityM3(scene,data){
  const image=new Image()
  image.src=data.atlas.url
  const ribbons=new Map()
  const images=Object.entries(data.models).filter(([,m])=>m.url).map(async ([key,m])=>{
    const img=new Image()
    img.src=m.url
    await img.decode()
    const texture=new T.Texture(img)
    texture.colorSpace=T.SRGBColorSpace
    texture.needsUpdate=true
    ribbons.set(key,texture)
  })
  await Promise.all([image.decode(),...images])
  const rigs=new AbilityRigs(scene)
  try{await rigs.load(data.models)}
  catch(error){rigs.dispose();throw error}
  const map=new T.Texture(image)
  map.colorSpace=T.SRGBColorSpace
  map.flipY=map.generateMipmaps=false
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  const parts=workerBatches(map,data.atlas)
  const beams=abilityBeams(scene,map,data)
  const burrow=new Map(data.burrow.clips.map(clip=>{
    const channels=clip.tracks.map(([joint,property,times,values])=>{
      const track=property==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
      return new track(T.PropertyBinding.sanitizeNodeName(joint)+'.'+property,times,values)
    })
    return [clip.name,new T.AnimationClip(clip.name,clip.duration,channels)]
  }))
  const joints=new WeakMap()
  function anchor(rig,name) {
    let index=joints.get(rig)
    if(!index){index=new Map();joints.set(rig,index)}
    if(!index.has(name))index.set(name,rig.getObjectByName(name)??null)
    return index.get(name)
  }
  return {
    beams,burrow,anchor,ribbons,
    projectile(key){return rigs.entries.get(key)?.gltf},
    async warm(renderer,camera,scene,target){
      this.camera=camera
      if(this.warmed)return
      const group=new T.Group(),textures=new Set([map,...ribbons.values()])
      rigs.warm(group,tex=>textures.add(tex))
      for(const mesh of [...parts.meshes,...beams.meshes]){
        const sibling=new T.Mesh(mesh.geometry,mesh.material)
        sibling.frustumCulled=false
        group.add(sibling)
      }
      try{
        for(const texture of textures)safeInitTexture(renderer,texture)
        await safeCompile(renderer,group,camera,scene,target)
        this.warmed=true
      }finally{
        group.clear()
        rigs.endWarm()
      }
    },
    begin(){
      rigs.begin()
      beams.begin(this.camera)
    },
    play(state,key,clip,age,now,point,scale=1,options={}){
      const source=data.models[key]
      if(!source || age<0)return
      const segment=source.clips[clip]??source.clips[clip+' 01']
      const duration=Math.max(1,segment?.duration??1000)
      const ms=age*1000
      const loop=!!options.loop
      const t=loop?ms%duration:Math.min(ms,duration)
      const body=rigs.show(key,clip,t/1000,scale,point,options.dir,options.replace)
      if(body && options.yaw!=null && !options.replace)body.rotation.y=options.yaw
      if(!segment?.events.length || (!loop && ms>duration+125))return
      const rig=body??options.anchor
      const fresh=state.clip!==segment || t<state.ms || now-state.time>.24
      if(!fresh && (t===state.ms || state.time===now))return
      const prev=fresh?Math.max(-1,t-100):state.ms
      if(fresh){
        state.rates??=new Float32Array(24)
        state.rates.fill(0)
      }
      const delta=fresh?1/30:Math.min(.1,Math.max(0,now-state.time))
      state.clip=segment
      state.ms=t
      state.time=now
      basis.identity()
      if(options.yaw!=null)basis.setFromAxisAngle(up,options.yaw)
      else if(options.dir && dir.copy(options.dir).lengthSq()>.0001)basis.setFromUnitVectors(v.set(0,0,1),dir.normalize())
      for(const event of segment.events){
        const i=event.emitter,p=source.emitters[i]
        const credit=state.rates[i]+Math.max(0,sample(event.rate,t))*delta
        let count=Math.floor(credit)
        state.rates[i]=credit-count
        for(const burst of event.bursts)if(burst[0]>prev && burst[0]<=t)count+=burst[1]
        if(count<=0)continue
        const node=rig && anchor(rig,p.joint)
        if(options.center){
          // Launch/impact ribbon endpoints have authoring offsets along
          // a reference beam. The live target supplies the real endpoint.
          offset.copy(point)
          q.copy(basis)
        }else if(node){
          node.getWorldPosition(offset)
          node.getWorldQuaternion(q)
        }else{
          offset.fromArray(p.anchor).multiplyScalar(scale*SC2_SCALE).applyQuaternion(basis).add(point)
          dir.fromArray(p.anchor,3)
          if(dir.lengthSq()>.0001)q.setFromUnitVectors(up,dir.normalize()).premultiply(basis)
          else q.copy(basis)
        }
        // Preserve the timing of every burst. The field limits overlapping
        // debris and shield wisps to retain the readable silhouettes below.
        parts.emit(p,Math.min(24,count),offset,q,scale*SC2_SCALE,options.gain??.86,now)
      }
    },
    finish(time){
      beams.flush()
      parts.draw(time,this.camera)
    },
    reset(){
      rigs.begin()
      parts.reset()
      beams.flush()
    },
    dispose(){
      rigs.dispose()
      parts.dispose()
      beams.dispose()
      for(const tex of ribbons.values())tex.dispose()
      ribbons.clear()
      map.dispose()
    },
  }
}
