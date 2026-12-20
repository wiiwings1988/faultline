import {AnimationMixer,LoopOnce,MathUtils,Sphere,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import bytes from '../../../../assets/units/sc2_reaper/01/Reaper-01M-Air.bin'
import {FlightThrusters} from './thrusters.mjs'
import {WingMotion} from './wing-motion.mjs'

const {smoothstep}=MathUtils
export const liftThrust=phase=>smoothstep(phase,.04,.26)*(1-smoothstep(phase,.62,1))

// Shared airborne geometry and takes. The GM and each live suit own
// independent skeletons, playback weights and clocks.
export class ReaperAirRig {
  constructor(getAsset){this.getAsset=getAsset}

  async load(){
    if(this.disposed)throw Error('死神飞行模型已释放')
    if(!this.pending)this.pending=this.unpack().catch(error=>{this.pending=null;throw error})
    return this.pending
  }

  async unpack(){
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
    const data=await new Response(stream).arrayBuffer()
    const {scene,animations}=await new GLTFLoader().parseAsync(data,'')
    const shell=scene.getObjectByProperty('isSkinnedMesh',true)
    const geo=shell.geometry
    shell.material.dispose()
    if(this.disposed){shell.skeleton.dispose();geo.dispose();return}
    geo.setAttribute('reaperCoat',geo.getAttribute('_coat'))
    // The air exporter already stores positions in one common bind space.
    geo.setAttribute('suitBind',geo.getAttribute('position'))
    geo.deleteAttribute('_coat')
    shell.castShadow=shell.receiveShadow=true
    this.scene=scene
    this.shell=shell
    this.clips=new Map(animations.map(clip=>[clip.name,clip]))
  }

  create(team){
    if(!this.scene||this.disposed)throw Error('死神飞行模型尚未加载')
    const root=clone(this.scene)
    const shell=root.getObjectByProperty('isSkinnedMesh',true)
    const asset=this.getAsset(),side=team===1?1:0
    shell.material=asset.paint[side]
    let jets=new FlightThrusters(asset.thrusters,root,asset.tints[side])
    const stopJets=()=>{jets?.dispose();jets=null}
    shell.boundingSphere=new Sphere(new Vector3(0,1.7,0),3.5)
    const mixer=new AnimationMixer(root)
    const clips=this.clips
    const wings=new WingMotion(root)
    let active
    return {
      root,shell,mixer,clips,stopJets,wings,
      thrust(time,drive,rise,turn){jets?.update(time,drive,rise,turn)},
      sample(key,seconds){
        wings.restore()
        const cruise=key==='cruise'
        const clip=clips.get(cruise?'hover':key)
        if(!clip)throw Error('死神缺少飞行动作 '+key)
        if(active?.getClip()!==clip){
          active?.stop()
          active=mixer.clipAction(clip).reset().setLoop(LoopOnce,1).play()
          active.clampWhenFinished=true
        }
        // The GM clock owns scrubbing and repetition, including the last frame.
        active.time=Math.min(clip.duration,Math.max(0,seconds))
        mixer.update(0)
        const phase=active.time/clip.duration
        const drive=cruise?1:key==='recall'?1-smoothstep(phase,.76,1):0
        wings.apply(active.time,key==='lift'?smoothstep(phase,.44,1):1,drive,0,0,key==='strafe'?1:0)
        root.rotation.x=cruise?.32:0
        root.position.z=-1.65*Math.sin(root.rotation.x)
        this.thrust(active.time,drive,key==='lift'?liftThrust(phase):0,0)
      },
      dispose(){
        stopJets()
        mixer.stopAllAction()
        mixer.uncacheRoot(root)
        shell.skeleton.dispose()
        root.removeFromParent()
      }
    }
  }

  dispose(){
    if(this.disposed)return
    this.disposed=true
    this.shell?.geometry.dispose()
    this.shell?.skeleton.dispose()
    this.scene=this.shell=null
    this.clips?.clear()
  }
}
