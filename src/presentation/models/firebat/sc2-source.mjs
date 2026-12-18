// PLACEHOLDER_SC2. Serialize only the native firebat joint hierarchy, bind
// matrices and original actions. No model geometry, bitmaps or baked poses.
import {AnimationClip,AnimationMixer,Bone,Group,LoopOnce,Matrix4,Quaternion,Vector3} from 'three'
const names=['Stand','Walk','Attack','Death','Death Silentkill']
const profiles=new WeakMap()

export function firebatProfile({scene,animations}){
  const skin=scene.getObjectByProperty('isSkinnedMesh',true)?.skeleton
  if(!skin)throw Error('火蝠参考缺少原始蒙皮')
  const main=scene.getObjectByName('Main')
  if(!main)throw Error('火蝠参考缺少 Main 骨骼')
  scene.updateMatrixWorld(true)
  const joints=[]
  main.traverse(node=>{
    const i=skin.bones.indexOf(node)
    if(i<0)return
    joints.push({name:node.name,parent:node===main?null:node.parent.name,
      position:node.position.toArray(),quaternion:node.quaternion.toArray(),scale:node.scale.toArray(),
      inverse:skin.boneInverses[i].toArray()})
  })
  const ids=new Set(joints.map(j=>j.name))
  const clips=names.map(name=>{
    const clip=AnimationClip.findByName(animations,name)
    if(!clip)throw Error('火蝠参考缺少 '+name)
    const tracks=clip.tracks.filter(track=>ids.has(track.name.split('.')[0]))
    if(!tracks.length)throw Error('火蝠参考没有可用的 '+name+' 轨道')
    return {name,duration:clip.duration,uuid:'firebat-motion-'+name,
      tracks:tracks.map(track=>track.constructor.toJSON(track))}
  })
  return {source:'PLACEHOLDER_SC2',basis:main.parent.matrixWorld.toArray(),joints,clips}
}

// Reuse immutable bind data and keyframes across all wearers of this suit.
// The mixer, action clocks and mutable joint transforms belong to each unit.
function prepare(input){
  const existing=profiles.get(input)
  if(existing)return existing
  const data=input.scene?firebatProfile(input):input
  if(data.source!=='PLACEHOLDER_SC2')throw Error('火蝠动作来源不匹配')
  const clips=names.map(name=>{
    const record=data.clips.find(c=>c.name===name)
    if(!record?.tracks.length||!(record.duration>0))throw Error('缺少火蝠动作 '+name)
    return AnimationClip.parse(record)
  })
  const joints=data.joints.map(j=>{
    const inverse=new Matrix4().fromArray(j.inverse)
    const bind=new Vector3().setFromMatrixPosition(inverse.clone().invert())
    return {...j,inverse,bind}
  })
  // Keep the original clips intact. Filter once in parent-first order,
  // including the shoulder socket itself, the hose and the nozzle attachment.
  // The two layers inherit the same attacking chest, with independent clocks.
  const right=new Set()
  for(const j of joints){
    if(j.name==='Box_RtShoulder'||right.has(j.parent))right.add(j.name)
  }
  const onRight=track=>right.has(track.name.split('.')[0])
  const [stand,walk,attack,death,silent]=clips
  const torso=new AnimationClip('AttackBody',attack.duration,attack.tracks.filter(t=>!onRight(t)))
  const arm=new AnimationClip('StandRight',stand.duration,stand.tracks.filter(onRight))
  if(!arm.tracks.length||torso.tracks.length===attack.tracks.length)throw Error('火蝠普攻缺少右肩动作分层')
  const profile={basis:data.basis,joints,clips,playback:[stand,walk,torso,arm,death,silent]}
  profiles.set(input,profile)
  return profile
}

export class FirebatSource {
  root=new Group()
  nodes=new Map()
  delta=new Matrix4()
  scale=new Vector3()
  offset=new Vector3()
  constructor(input){
    const data=prepare(input)
    this.root.matrixAutoUpdate=false
    this.root.matrix.fromArray(data.basis)
    for(const j of data.joints){
      const bone=new Bone()
      bone.name=j.name
      bone.position.fromArray(j.position)
      bone.scale.fromArray(j.scale)
      bone.quaternion.fromArray(j.quaternion)
      const parent=j.parent?this.node(j.parent).bone:this.root
      parent.add(bone)
      this.nodes.set(j.name,{bone,inverse:j.inverse,bind:j.bind,
        position:new Vector3(),turn:new Quaternion()})
    }
    this.clips=data.clips
    this.mixer=new AnimationMixer(this.root)
    // Activate every binding before the first sample. With zero weight,
    // a property absent from the current take returns to its rest value.
    this.actions={}
    for(const clip of data.playback){
      const action=this.mixer.clipAction(clip).setLoop(LoopOnce,1)
      action.clampWhenFinished=true
      this.actions[clip.name]=action.play()
    }
  }
  node(name){
    const result=this.nodes.get(name)
    if(!result)throw Error('缺少火蝠骨骼 '+name)
    return result
  }
  sample(index,seconds){
    if(index!==0&&index!==1)throw Error('未知火蝠动作 '+index)
    this.blend(index===0?seconds:0,index===1?seconds:0,index)
  }
  blend(standSeconds,walkSeconds,walkWeight){
    // The caller owns both clocks. Mix the native local tracks first, so
    // every downstream mount sees one coherent world-space pose.
    const weight=Math.max(0,Math.min(1,walkWeight))
    this.actions.Stand.time=standSeconds
    this.actions.Walk.time=walkSeconds
    this.evaluate(1-weight,weight,0,0)
  }
  attack(standSeconds,attackSeconds){
    const {AttackBody,StandRight}=this.actions
    AttackBody.time=Math.max(0,attackSeconds)%AttackBody.getClip().duration
    StandRight.time=Math.max(0,standSeconds)%StandRight.getClip().duration
    this.evaluate(0,0,1,0)
  }
  death(seconds,silent=false){
    const action=this.actions[silent?'Death Silentkill':'Death']
    action.time=Math.max(0,Math.min(seconds,action.getClip().duration))
    this.evaluate(0,0,0,silent?0:1,silent?1:0)
  }
  evaluate(idle,moving,firing,fallen,silent=0){
    const {Stand,Walk,AttackBody,StandRight,Death}=this.actions
    Stand.setEffectiveWeight(idle)
    Walk.setEffectiveWeight(moving)
    AttackBody.setEffectiveWeight(firing)
    StandRight.setEffectiveWeight(firing)
    Death.setEffectiveWeight(fallen)
    this.actions['Death Silentkill'].setEffectiveWeight(silent)
    this.mixer.update(0)
    this.root.updateMatrixWorld(true)
    for(const j of this.nodes.values()){
      j.position.setFromMatrixPosition(j.bone.matrixWorld)
      this.delta.multiplyMatrices(j.bone.matrixWorld,j.inverse).decompose(this.offset,j.turn,this.scale)
      j.turn.normalize()
    }
  }
  dispose(){
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.root)
  }
}
