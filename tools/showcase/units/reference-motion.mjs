import * as T from 'three'

// PLACEHOLDER_SC2. M3 SEQS timings in seconds. The converted GLB may include
// unrelated long tracks, so seek in source seconds instead of time-stretching.
// Death has an 8.333 s sequence, including a long hold on the ground.
export const referenceClips=[
  {key:'Stand',duration:2.667},
  {key:'Walk',duration:.667},
  {key:'Attack',duration:1},
  {key:'Death',duration:1.8}
]

// Measured once from the standing body, excluding equipment above the helmet.
// Keep the source pelvis excursion and all horizontal movement intact.
const scale=2.325/.8373
class ReferenceRig {
  constructor({scene,animations},fall){
    this.root=scene
    this.animations=animations
    this.mixer=new T.AnimationMixer(scene)
    scene.scale.setScalar(scale)
    scene.position.y=.0068*scale
    let part=0
    scene.traverse(node=>{
      if(!node.isMesh)return
      // MarineDeathEx1 bundles several mutually exclusive death variants.
      // The first primitive holds the animated shield (including Shield02),
      // the third the intact suit. Debris belongs to other sequences.
      node.visible=!fall||part===0||part===2
      node.frustumCulled=false
      node.castShadow=node.receiveShadow=true
      part++
    })
  }
  sample(key,seconds){
    if(this.key!==key){
      const clip=T.AnimationClip.findByName(this.animations,key)
      if(!clip)throw Error('本地机枪兵参考缺少动作 '+key)
      this.action?.stop()
      this.action=this.mixer.clipAction(clip).reset().setLoop(T.LoopOnce,1)
      this.action.clampWhenFinished=true
      this.action.play()
      this.key=key
    }
    this.action.time=seconds
    this.mixer.update(0)
  }
  dispose(){
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.root)
    const resources=new Set()
    this.root.traverse(node=>{
      if(!node.isMesh)return
      resources.add(node.geometry)
      if(node.skeleton)resources.add(node.skeleton)
      const materials=Array.isArray(node.material)?node.material:[node.material]
      for(const material of materials){
        resources.add(material)
        for(const value of Object.values(material))if(value?.isTexture)resources.add(value)
      }
    })
    for(const item of resources)item.dispose()
    this.root.removeFromParent()
  }
}

export class ReferenceMotion {
  root=new T.Group()
  constructor(live,fall){
    this.live=new ReferenceRig(live,false)
    this.fall=new ReferenceRig(fall,true)
    this.root.add(this.live.root,this.fall.root)
  }
  sample(index,seconds){
    const {key}=referenceClips[index]
    this.live.root.visible=key!=='Death'
    this.fall.root.visible=key==='Death'
    const rig=key==='Death'?this.fall:this.live
    rig.sample(key,seconds)
  }
  dispose(){
    this.live.dispose()
    this.fall.dispose()
  }
}
