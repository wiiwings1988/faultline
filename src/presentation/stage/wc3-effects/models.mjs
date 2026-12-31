// PLACEHOLDER_WC3. These meshes are optional, local-only GLB packs. A
// streamed model may appear mid-flight, but it never postpones the attack.
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {WC3_DEPENDENCIES} from '../../../units/wc3-catalog.ts'
import {wc3ModelPacks} from '../../models/wc3/assets.ts'
import {loadWc3Rig,disposeRig} from '../../models/wc3/load.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'

const zAxis=new T.Vector3(0,0,1), axis=new T.Vector3(), basis=new T.Matrix4()
const anchors=new Set(['AEer','AOeq','AUfn','Aens','Acyc','Amls','Aply'])
function effectKeys(kind) {
  const raw=kind.slice(4)
  // Siege Engine upgrades share the barrage missile, and Fiends share
  // their Web model with the subterranean form.
  const projectile=raw==='hmtt' ? 'hrtt' : raw==='ucrm' ? 'ucry' : raw
  const keys=['wcfx_u'+projectile]
  const spec=WC3_DEPENDENCIES[kind]
  if (spec) for (const list of [spec.heroAbilities,spec.abilities]) for (const id of list) {
    if (wc3ModelPacks['wcfx_s'+id]) keys.push('wcfx_s'+id)
    if (id==='ACen')keys.push('wcfx_sAens')
    if (id==='ACcy')keys.push('wcfx_sAcyc')
    if (id==='ANvc') keys.push('wcfx_sANvm') // Volcano also emits a separate missile.
  }
  return keys
}
const spin=new Set(['esen','ebal','Oshd','ocat','hgry'])
function createInstance(gltf,key) {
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
  return {root,mixer,birth,loop,idle:0}
}

function release(instance) {
  instance.root.removeFromParent()
  instance.mixer?.stopAllAction()
  instance.mixer?.uncacheRoot(instance.root)
  instance.root.traverse(n=>n.skeleton?.dispose())
}

export class CombatModels {
  loaded=new Map()
  jobs=new Map()
  pending=new Set()
  requested=new Set()
  count=0
  constructor(scene,loader){this.scene=scene;this.loader=loader}
  load(key) {
    const pack=wc3ModelPacks[key]
    if (!pack || !this.loader || this.disposed)return
    if (this.requested.has(pack))return this.jobs.get(pack)
    this.requested.add(pack)
    const job=loadWc3Rig(this.loader,key).then(gltf=>{
      if(this.disposed) {disposeRig(gltf);return}
      this.loaded.set(pack,{gltf,key,pool:[]})
    }).catch(error=>console.warn('本地法术模型加载失败，保留战场光效',key,error))
      .finally(()=>{this.pending.delete(job);this.jobs.delete(pack)})
    this.jobs.set(pack,job)
    this.pending.add(job)
    return job
  }
  prepare(entities) {
    for(const {kind} of entities) {
      if(!kind.startsWith('wc3_'))continue
      for (const key of effectKeys(kind)) this.load(key)
    }
  }
  needsWarmup(kind) {
    return effectKeys(kind).some(key=>{
      const pack=wc3ModelPacks[key]
      return pack && !this.loaded.get(pack)?.warmed
    })
  }
  async stageKind(kind,holder) {
    const keys=effectKeys(kind).filter(key=>wc3ModelPacks[key])
    if (!keys.length || this.disposed) return []
    await Promise.all(keys.map(key=>this.load(key)))
    if (this.disposed) return []
    return this.prepareShaders(holder,new Set(keys.map(key=>wc3ModelPacks[key])))
  }
  // compileAsync projects the holder against the actual field camera.
  // Pack origins may be outside it and some geosets only appear on Birth.
  // Match render()'s culling flags without ever attaching the shared GLTF
  // source, starting a mixer or spending a projectile slot.
  prepareShaders(holder,only) {
    const prepared=[]
    for(const [pack,entry] of this.loaded){
      if(entry.warmed || (only && !only.has(pack)))continue
      // A shader proxy alone leaves skeleton cloning and animation binding
      // on the first cast. Keep one unplayed spell instance until a real
      // render request takes it. It owns no slot and has no scene parent.
      if(entry.key && !entry.standby && !entry.pool.length) {
        const rig=createInstance(entry.gltf,entry.key)
        if(rig.birth)rig.mixer.clipAction(rig.birth)
        if(rig.loop)rig.mixer.clipAction(rig.loop)
        rig.root.updateMatrixWorld(true)
        entry.standby=rig
      }
      const source=entry.standby?.root ?? entry.gltf.scene
      source.traverse(n=>{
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
      instance=entry.standby ?? createInstance(gltf,key)
      entry.standby=null
      this.scene.add(instance.root)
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
    for(const {pool,gltf,standby} of this.loaded.values()) {
      if(standby)release(standby)
      for(const inst of pool)release(inst)
      disposeRig(gltf)
    }
    this.loaded.clear()
    this.count=0
  }
}
