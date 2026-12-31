// PLACEHOLDER_SC2. Native geometry for airborne pods, missiles, larva sacs
// and unit cocoons. Keep action state per visible instance and pool by M3.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {RENDER_ORDER} from '../render-order.mjs'

const forward=new T.Vector3(0,0,1),dir=new T.Vector3()
const ignored=()=>{}
const glowGain={
  ImmortalOverload:.94,TemporalFieldGrowingBubbleModel:.67,FeedbackImpact:.82,
  AdeptSpiritOut:.88,AdeptSpiritIn:.88,GuardianShield:.32,ScannerSweepModel:.44,HighTemplarPsiStormModel:.54,
}
const cocoons={
  sc2_baneling:'BanelingCocoon',sc2_ravager:'RavagerCocoon',sc2_lurker:'LurkerMPEgg',
  sc2_overseer:'OverlordCocoon',sc2_brood_lord:'BroodLordCocoon',
}
export const cocoonFor=(kind)=>cocoons[kind]

async function parse(entry){
  const raw=Uint8Array.fromBase64 ? Uint8Array.fromBase64(entry.glb) :
    Uint8Array.from(atob(entry.glb),c=>c.charCodeAt(0))
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
  const out=await new GLTFLoader().parseAsync(await new Response(stream).arrayBuffer(),'')
  out.scene.updateMatrixWorld(true)
  return out
}

function instance(gltf,key){
  const root=clone(gltf.scene)
  root.name='sc2.ability.'+key
  root.traverse(node=>{if(node.isMesh)node.raycast=ignored})
  const mixer=new T.AnimationMixer(root)
  const actions=new Map(gltf.animations.map(clip=>[clip.name,mixer.clipAction(clip)]))
  return {root,mixer,actions,pose(clip,age,scale,point,direction){
    const anim=actions.get(clip)
    if(this.anim!==anim){
      this.anim=anim
      mixer.stopAllAction()
      if(anim){
        anim.reset()
        anim.setLoop(T.LoopOnce,1)
        anim.clampWhenFinished=true
        anim.play()
        anim.paused=true
      }
    }
    if(anim){
      const duration=Math.max(.001,anim.getClip().duration)
      anim.time=clip.startsWith('Stand')?age%duration:Math.min(age,duration-.0001)
      mixer.update(0)
    }
    root.position.copy(point)
    root.scale.setScalar(SC2_SCALE*scale)
    if(direction && dir.copy(direction).lengthSq()>1e-7)root.quaternion.setFromUnitVectors(forward,dir.normalize())
    else root.quaternion.identity()
    root.visible=true
  },release(){
    mixer.stopAllAction()
    mixer.uncacheRoot(root)
    root.removeFromParent()
    const unique=new Set()
    root.traverse(n=>{if(n.skeleton)unique.add(n.skeleton)})
    for(const sk of unique)sk.dispose()
  }}
}

export class AbilityRigs {
  entries=new Map()
  warmSlots=[]
  shadowed=new Map()
  constructor(scene){this.scene=scene}

  async load(models){
    // Keep concurrency bounded on the loading screen. Batches of two avoid
    // issuing every compressed GLB and all embedded image decodes at once.
    const queue=Object.entries(models).filter(([,m])=>m.glb)
    const next=async()=>{
      while(queue.length){
        const [key,model]=queue.shift()
        let gltf
        try{gltf=await parse(model)}
        catch(error){
          console.warn('技能附加模型解码失败，保留主体与发射器',key,error)
          continue
        }
        const physical=key.endsWith('Cocoon')||key==='LurkerMPEgg'||key==='SupplyDropModel'||key==='DropPodFalling'
        const remap=new Map()
        gltf.scene.traverse(n=>{
          if(!n.isMesh)return
          n.raycast=ignored
          n.frustumCulled=false
          const mat=n.material
          if(!mat.map && !mat.emissiveMap && /^Material_/.test(mat.name)){
            n.visible=false
            return
          }
          if(glowGain[key] && mat.transparent){
            if(!remap.has(mat)){
              const glow=new T.MeshBasicMaterial({
                map:mat.map??mat.emissiveMap,transparent:true,blending:T.AdditiveBlending,
                side:T.DoubleSide,depthWrite:false,toneMapped:false,opacity:glowGain[key],
              })
              glow.forceSinglePass=true
              remap.set(mat,glow)
            }
            n.material=remap.get(mat)
          }
          n.castShadow=physical && !mat.transparent
          n.receiveShadow=physical
          if(mat.transparent){
            n.renderOrder=RENDER_ORDER.MODEL_TRANSPARENT
            mat.depthWrite=false
          }
        })
        // A single Lurker attack can activate all ten authored positions.
        const spike=key==='LurkerMPAttackSpike'
        const reserve=spike?10:key.endsWith('Cocoon')||key==='LurkerMPEgg'?3:1
        const pool=Array.from({length:reserve},()=>instance(gltf,key))
        if(spike)for(const slot of pool)slot.pose('Attack',0,1,new T.Vector3())
        this.entries.set(key,{gltf,pool,used:0,remap})
        this.warmSlots.push(instance(gltf,key))
      }
    }
    await Promise.all([next(),next()])
  }

  warm(holder,upload){
    for(const {root} of this.warmSlots){
      root.traverse(n=>{
        if(n.isMesh && n.visible)for(const v of Object.values(n.material))if(v?.isTexture)upload(v)
      })
      holder.add(root)
    }
  }
  endWarm(){
    for(const slot of this.warmSlots)slot.release()
    this.warmSlots.length=0
  }

  begin(){
    for(const entry of this.entries.values()){
      for(let i=0;i<entry.used;i++)entry.pool[i].root.visible=false
      entry.used=0
    }
    for(const [node,owner] of this.shadowed)if(owner.abilityRig===node)node.visible=true
    this.shadowed.clear()
  }

  show(key,clip,age,scale,point,direction,owner){
    const entry=this.entries.get(key)
    if(!entry || entry.used>=(owner?96:key==='LurkerMPAttackSpike'?80:32))return null
    if(clip==='Death' && !entry.pool[0].actions.has(clip))return null
    const i=entry.used++
    const slot=entry.pool[i]??(entry.pool[i]=instance(entry.gltf,key))
    slot.pose(clip,age,scale,point,direction)
    if(!slot.root.parent)this.scene.add(slot.root)
    const replace=owner?.abilityRig
    if(replace){
      // Hide only the source GLB, leaving selection rings, bars, ground
      // effects and the domain actor intact. Revert on cancellation or fog.
      replace.updateWorldMatrix(true,false)
      replace.matrixWorld.decompose(slot.root.position,slot.root.quaternion,slot.root.scale)
      slot.root.scale.multiplyScalar(scale)
      if(replace.visible)this.shadowed.set(replace,owner)
      replace.visible=false
    }
    return slot.root
  }
  dispose(){
    this.begin()
    this.endWarm()
    const assets=new Set()
    for(const {gltf,pool,remap} of this.entries.values()){
      for(const slot of pool)slot.release()
      for(const mat of remap.keys()){
        assets.add(mat)
        for(const v of Object.values(mat))if(v?.isTexture)assets.add(v)
      }
      gltf.scene.traverse(n=>{
        if(!n.isMesh)return
        if(n.skeleton)assets.add(n.skeleton)
        assets.add(n.geometry)
        assets.add(n.material)
        for(const v of Object.values(n.material))if(v?.isTexture)assets.add(v)
      })
    }
    for(const asset of assets){asset.dispose();asset.image?.close?.()}
    this.entries.clear()
  }
}
