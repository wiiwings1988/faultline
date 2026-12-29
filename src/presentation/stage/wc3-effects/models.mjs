// PLACEHOLDER_WC3. These meshes are optional, local-only GLB packs. A
// streamed model may appear mid-flight, but it never postpones the attack.
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {wc3ModelPacks} from '../../models/wc3/assets.ts'
import {loadWc3Rig,disposeRig} from '../../models/wc3/load.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'

const zAxis=new T.Vector3(0,0,1), axis=new T.Vector3(), basis=new T.Matrix4()
const anchors=new Set(['AEer','AOeq','AUfn','Aens','Acyc','Amls','Aply'])
const armaments={Hpal:[],Hmkg:['AHtb'],Udea:['AUdc'],Ulic:['AUfn'],Ekee:['AEer'],Ofar:['AOeq'],
  Ewar:['AEsh'],Nalc:['ANab'],hsor:['Aply'],hdhw:['Amls'],edot:['Acyc'],orai:['Aens']}
const spin=new Set(['esen','ebal','Oshd','ocat','hgry'])
function release(instance) {
  instance.root.removeFromParent()
  instance.mixer?.stopAllAction()
  instance.mixer?.uncacheRoot(instance.root)
  instance.root.traverse(n=>n.skeleton?.dispose())
}

export class CombatModels {
  loaded=new Map()
  pending=new Set()
  requested=new Set()
  count=0
  constructor(scene,loader){this.scene=scene;this.loader=loader}
  load(key) {
    const pack=wc3ModelPacks[key]
    if (!pack || !this.loader || this.requested.has(pack))return
    this.requested.add(pack)
    const job=loadWc3Rig(this.loader,key).then(gltf=>{
      if(this.disposed) {disposeRig(gltf);return}
      this.loaded.set(pack,{gltf,pool:[]})
    }).catch(error=>console.warn('本地法术模型加载失败，保留战场光效',key,error))
      .finally(()=>this.pending.delete(job))
    this.pending.add(job)
  }
  prepare(entities) {
    for(const {kind} of entities) {
      if(!kind.startsWith('wc3_'))continue
      const raw=kind.slice(4)
      this.load('wcfx_u'+raw)
      for(const id of armaments[raw]??[])this.load('wcfx_s'+id)
    }
  }
  // compileAsync projects the holder against the actual field camera.
  // Pack origins may be outside it and some geosets only appear on Birth.
  // Match render()'s culling flags without ever attaching the shared GLTF
  // source, starting a mixer or spending a projectile slot.
  prepareShaders(holder) {
    const prepared=[]
    for(const entry of this.loaded.values()){
      if(entry.warmed)continue
      entry.gltf.scene.traverse(n=>{
        if(!n.isMesh)return
        const mesh=n.clone(false)
        mesh.frustumCulled=false
        mesh.visible=true
        holder.add(mesh)
      })
      prepared.push(entry)
    }
    return prepared
  }
  begin(){
    for(const {pool} of this.loaded.values())for(const inst of pool){
      inst.idle=inst.root.visible?0:inst.idle+1
      inst.root.visible=false
    }
  }
  // The limit covers retained clones, not every missile type ever seen.
  // Reclaim an idle clone from a different pool before declining the mesh.
  reclaim(except){
    let oldest,owner
    for(const {pool} of this.loaded.values()){
      if(pool===except)continue
      for(const inst of pool){
        if(!inst.root.visible && inst.idle>0 && (!oldest || inst.idle>oldest.idle)){
          oldest=inst
          owner=pool
        }
      }
    }
    if(!oldest)return false
    owner.splice(owner.indexOf(oldest),1)
    release(oldest)
    this.count--
    return true
  }
  render(key,p,dir,age,life,scale=1,up) {
    const pack=wc3ModelPacks[key]
    if(!pack)return false
    const entry=this.loaded.get(pack)
    if(!entry){this.load(key);return false}
    const {pool,gltf}=entry
    let instance=pool.find(i=>!i.root.visible)
    const id=key.slice(6)
    const anchor=key.startsWith('wcfx_s') && anchors.has(id)
    if(!instance) {
      if(pool.length>=8 || (this.count>=72 && !this.reclaim(pool)))return false
      const root=clone(gltf.scene)
      root.name='Warcraft · '+key
      root.traverse(n=>{
        if(!n.isMesh)return
        n.frustumCulled=false
        if(n.material?.transparent)n.renderOrder=RENDER_ORDER.VFX_PROJECTILE
      })
      const clips=gltf.animations
      const birth=clips.find(c=>/^birth$/i.test(c.name))
      const loop=clips.find(c=>/^stand/i.test(c.name))
      const mixer=clips.length ? new T.AnimationMixer(root) : null
      instance={root,mixer,birth,loop,idle:0}
      this.scene.add(root)
      this.count++
      pool.push(instance)
    }
    const {root,mixer,birth,loop}=instance
    root.visible=true
    const growing=anchor && birth && age<birth.duration
    const clip=growing?birth:loop??birth
    if(clip && mixer) {
      const t=anchor && loop && !growing?Math.max(0,age-(birth?.duration??0)):age
      if(instance.active!==clip) {
        mixer.stopAllAction()
        const action=mixer.clipAction(clip)
        action.clampWhenFinished=true
        action.setLoop(T.LoopOnce,1).reset().play()
        instance.active=clip
      }
      const action=mixer.clipAction(clip)
      action.paused=false
      mixer.setTime(clip===loop?t%clip.duration:Math.min(t,Math.max(0,clip.duration-.001)))
    }
    root.position.copy(p)
    if(dir && up)root.quaternion.setFromRotationMatrix(basis.makeBasis(axis.crossVectors(up,dir),up,dir))
    else if(dir)root.quaternion.setFromUnitVectors(zAxis,dir)
    else root.quaternion.identity()
    if(spin.has(id))root.rotateY(age*17)
    if(id==='AHtb')root.rotateX(age*15)
    root.scale.setScalar(scale * (anchor ? Math.min(1,Math.max(.01,life-age)*6) : 1))
    return true
  }
  dispose(){
    this.disposed=true
    for(const {pool,gltf} of this.loaded.values()) {
      for(const inst of pool)release(inst)
      disposeRig(gltf)
    }
    this.loaded.clear()
    this.count=0
  }
}
