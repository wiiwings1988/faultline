import {AnimationClip,AnimationMixer,LoopOnce} from 'three'
import {units} from '../catalog.mjs'

// Only these two paint slots belong to the player. Changing them in place
// also updates all three pilots without rebuilding their animation bindings.
const paints=new Map([
  ['01K.team',[0x1265ff,0xff3419]],
  ['01K.teamDark',[0x123699,0xa3190c]]
])

// The floor belongs to the display. Only shift the enclosing group vertically.
// Always use the new armor's actual vertices rather than a rotated bounding box.
export function seatOnStage(root,clipName){
  const falling=clipName==='Death Silentkill'||clipName==='Death'
  const ground=root.getObjectByName(clipName==='Death'?'ReaperDeath':'ReaperGround')
  ground.position.y=0
  if(ground.scale.x===0)return
  // Spell has its own takeoff. Do not pull the feet down during that arc.
  const plant=['Stand','Stand 01','Fidget','Walk','Attack'].includes(clipName)
  root.updateMatrixWorld(true)
  let low=Infinity
  ground.traverse(node=>{
    if(!node.isMesh)return
    if(!falling&&!node.parent.name.includes('Sole_')&&!node.parent.parent?.name.includes('Sole_'))return
    const m=node.matrixWorld.elements,p=node.geometry.attributes.position
    for(let i=0;i<p.count;i++){
      const y=m[1]*p.getX(i)+m[5]*p.getY(i)+m[9]*p.getZ(i)+m[13]
      if(y<low)low=y
    }
  })
  if(Number.isFinite(low))ground.position.y=plant?-low:Math.max(0,-low)
}

export class ReaperStage {
  resources=new Set()
  tints=new Map()
  constructor({scene,animations,parser}){
    this.master=scene
    // The live readout must describe the file and action currently in the
    // mixer, even when the playhead crosses a Jump or Unload boundary.
    const data=parser.json
    const version=data.asset.generator?.match(/Reaper (\w+)$/)?.[1]
    if(version!==units.reaper.serial)throw Error('死神模型与展示台版本不一致，请重新载入')
    this.readouts=new Map()
    this.clips=units.reaper.clips.map(({key,source})=>{
      // Keep the three original jump clips and both unload clips independent.
      // The playhead chooses the source; no retiming, resampling or pose solver.
      const parts=(source??[key]).map(name=>{
        const clip=AnimationClip.findByName(animations,name)
        if(!clip||!(clip.duration>0))throw Error('死神 01M 缺少有效动作 '+name)
        const origin=data.animations.find(a=>a.name===clip.name)?.extras?.source
        if(origin!==(source?'PLACEHOLDER_SC2':'original'))throw Error('死神动作来源不符 '+name)
        this.readouts.set(clip,version+' · '+(origin==='original'?'原创':'SC2')+' · '+clip.name)
        return clip
      })
      const total=parts.reduce((s,c)=>s+c.duration,0)
      // Dummy01 is scaled to zero at 0.500 s, followed by effects only.
      return {parts,duration:key==='death'?Math.min(.4995,total):total}
    })
    scene.traverse(node=>{
      if(!node.isMesh)return
      node.castShadow=node.receiveShadow=true
      this.resources.add(node.geometry)
      for(const material of Array.isArray(node.material)?node.material:[node.material]){
        this.resources.add(material)
        if(paints.has(material.name))this.tints.set(material,paints.get(material.name))
        for(const value of Object.values(material))if(value?.isTexture)this.resources.add(value)
      }
    })
  }
  duration(index){return this.clips[index].duration}
  setTeam(team){
    for(const [material,colors] of this.tints)material.color.setHex(colors[team])
  }
  create(team){
    this.setTeam(team)
    // Each rigid assembly has its own animated pivot hierarchy. Geometry and
    // materials live on the stage and are shared across the formation.
    const root=this.master.clone()
    const branches=root.children.filter(o=>o.name.startsWith('Reaper'))
    const mixer=new AnimationMixer(root)
    const {clips,readouts}=this
    let active
    return {
      root,
      get playback(){return readouts.get(active?.getClip())},
      sample(index,seconds){
        const {parts,duration}=clips[index]
        let time=Math.min(duration,Math.max(0,seconds)),clip=parts[0]
        for(let i=1;i<parts.length&&time>=clip.duration;i++){
          time-=clip.duration
          clip=parts[i]
        }
        if(active?.getClip()!==clip){
          active?.stop()
          active=mixer.clipAction(clip).setLoop(LoopOnce,1).reset().play()
        }
        // The showcase clock owns time, including reverse scrubbing and
        // sampling the very last frame before a one-way deployment repeats.
        active.time=time
        mixer.update(0)
        for(const group of branches)group.visible=group.scale.x!==0
        seatOnStage(root,clip.name)
      },
      dispose(){
        mixer.stopAllAction()
        mixer.uncacheRoot(root)
        root.removeFromParent()
      }
    }
  }
  dispose(){
    for(const item of this.resources){
      item.dispose()
      if(item.isTexture)item.image?.close?.()
    }
    this.resources.clear()
    this.tints.clear()
  }
}
