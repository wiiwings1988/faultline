import {Skeleton} from 'three'
import {Marine10Stage} from './marine10.mjs'
import {Forefeet,prepareForefeet} from '../../../src/presentation/models/marine/forefoot.mjs'
import profile from '../../../assets/units/marine/12/Marine-12-B2-Motion.json' with {type:'json'}

// The static assembly is a normal, self-contained skinned GLB. The motion
// desk loads a separate copy, so team changes never affect other viewers.
export class Marine12Stage extends Marine10Stage {
  constructor(gltf){
    super(gltf)
    this.paint=new Map()
    this.meshes=[]
    this.skins=new Set()
    this.root.traverse(node=>{
      if(!node.isSkinnedMesh)return
      this.meshes.push(node)
      this.skins.add(node.skeleton)
      node.frustumCulled=false
      for(const material of [node.material].flat()){
        if(material.userData.playerColor)this.paint.set(material,material.color.clone())
      }
    })
    this.shield=['mount','shield'].map(name=>this.root.getObjectByName(name))
    if(!this.meshes.length||this.shield.some(item=>!item))throw Error('12 B 缺少蒙皮或短盾装配件')
  }
  setTeam=(team)=>{
    for(const [material,blue] of this.paint){
      if(team===1)material.color.setHex(0xe43724)
      else material.color.copy(blue)
    }
  }
  select(part){
    for(const piece of this.shield)piece.visible=part!=='bare'
  }
  create(team){
    this.setTeam(team)
    return {...super.create(),setTeam:this.setTeam}
  }
  dispose(){
    for(const skin of this.skins)skin.dispose()
    super.dispose()
  }
}

// PLACEHOLDER_SC2. Use the actual, already animated joint objects. The only
// per-suit data is the inverse bind of its own carry assembly. Do not solve
// a pose, clamp a muzzle, adjust a foot, or run a second animation mixer.
export class Marine12Motion {
  sharedSkeleton=true
  constructor(asset,reference){
    this.asset=asset
    this.root=asset.root
    const bind=asset.meshes[0].skeleton
    const attach=source=>{
      const joints=bind.bones.map(({name})=>{
        const node=source.root.getObjectByName(name)
        if(!node?.isBone)throw Error('本地 SC2 参考缺少 12 B 所需骨骼 '+name)
        return node
      })
      return {source,skin:new Skeleton(joints,bind.boneInverses)}
    }
    this.live=attach(reference.live)
    this.fall=attach(reference.fall)
  }
  sample(key,_seconds,bare,toe=false){
    const slot=key==='Death'?this.fall:this.live
    this.slot=slot
    // The source is hidden when viewing just B. Its matrices still drive
    // both the body and the joint overlay, including the full death take.
    slot.source.root.updateWorldMatrix(true,true)
    // The comparison model continues to use its original joints. Only our
    // B2 copy gets the extended palette, in the live gait only.
    const flex=toe&&key==='Walk'
    if(flex&&!this.feet){
      this.prepared=prepareForefeet(this.root,profile.boots)
      this.feet=new Forefeet(this.prepared.specs,slot.skin.bones,slot.skin.boneInverses)
    }
    const skin=flex?this.feet.skin:slot.skin
    if(skin!==this.currentSkin){
      for(const mesh of this.asset.meshes)mesh.skeleton=skin
      for(const {mesh,geometry,original} of this.prepared?.changes??[]){
        mesh.geometry=flex?geometry:original
      }
      this.currentSkin=skin
    }
    this.toeInfo=flex?this.feet.update(1):null
    this.asset.select(bare?'bare':'all')
  }
  dispose(){
    for(const {mesh,geometry,original} of this.prepared?.changes??[]){
      mesh.geometry=original
      geometry.dispose()
    }
    this.feet?.dispose()
    this.live.skin.dispose()
    this.fall.skin.dispose()
    this.root.removeFromParent()
  }
}
