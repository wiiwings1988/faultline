import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {JointOverlay} from './motion-guides.mjs'
import {FirebatStage} from './units/firebat.mjs'
import {FirebatMotion} from './units/firebat-motion.mjs'
import {FirebatGuide} from './firebat-guide.mjs'
import {Lighting} from './lighting.mjs'
import {previewGait} from './units/marine-gait.mjs'
import {ReboundMarine} from './units/marine-rebind.mjs'
import {MarineStage} from './units/marine.mjs'
import {Marine09Stage} from './units/marine09.mjs'
import {Marine11Stage} from './units/marine11.mjs'
import {Marine11Motion} from './units/marine11-motion.mjs'
import {Marine12Stage,Marine12Motion} from './units/marine12.mjs'
import {fit09} from './units/marine09-motion.mjs'
import {ReferenceMotion,referenceClips} from './units/reference-motion.mjs'
import {units,referenceOnly,assetKey,firebatStrideSeconds} from './catalog.mjs'

export async function createMotionStage(bytes,level,id='marine',variant='b'){
  if(id==='firebat'){
    const [model,data]=await Promise.all([bytes('firebat',level),bytes('PLACEHOLDER_SC2','firebat')])
    const profile=JSON.parse(new TextDecoder().decode(data))
    const gltf=await new GLTFLoader().parseAsync(model.buffer.slice(model.byteOffset,model.byteOffset+model.byteLength),'')
    const asset=new FirebatStage(gltf)
    return new MotionStage(asset.create(0),asset,id,profile)
  }
  const buffers=await Promise.all([
    bytes('PLACEHOLDER_SC2','live'),bytes('PLACEHOLDER_SC2','fall'),bytes(assetKey(id,variant),level)
  ])
  const [live,fall,marine]=await Promise.all(buffers.map(b=>new GLTFLoader().parseAsync(b.buffer,'')))
  const Adapter=id==='marine12'?Marine12Stage:id==='marine11'?Marine11Stage:id==='marine09'?Marine09Stage:MarineStage
  return new MotionStage(new ReferenceMotion(live,fall),new Adapter(marine),id)
}

class MotionStage {
  scene=new T.Scene()
  camera=new T.OrthographicCamera(-1,1,1,-1,.01,120)
  center=new T.Vector3()
  constructor(reference,asset,id,profile){
    this.id=id
    this.reference=reference
    this.asset=asset
    this.firebat=id==='firebat'
    if(this.firebat){
      this.rebound=new FirebatMotion(asset.asset,profile)
      this.setTeam=team=>{
        const mat=asset.asset.material(team===1?0xff3419:0x1265ff)
        this.reference.suit.mesh.material=mat
        this.rebound.root.material=mat
      }
      const [stand,walk]=this.rebound.source.clips
      this.clips=[
        {name:'待机',left:reference.suit.actions.get('idle').getClip().duration,right:stand.duration},
        {name:'行走',left:firebatStrideSeconds,right:walk.duration}
      ]
      this.guides=new FirebatGuide(reference.suit,this.rebound)
    }else this.setupMarine(reference,asset,id)
    const renderer=this.renderer=new T.WebGLRenderer({alpha:true,antialias:true})
    this.canvas=renderer.domElement
    this.canvas.setAttribute('aria-label',this.firebat?'火蝠 07 旧动作与 SC2 映射对照':'左侧为本地参考，右侧为本作机枪兵。拖动同步旋转，滚轮缩放。')
    renderer.setClearColor(0,0)
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.05
    this.light=new Lighting(this.scene,renderer,false,this.firebat)
    this.scene.add(reference.root,this.rebound.root)
    if(this.marine)this.scene.add(this.marine.root)
  }
  setupMarine(reference,asset,id){
    const twelve=id==='marine12'
    this.clips=referenceOnly(id)?referenceClips.map(({key,duration},i)=>{
      // Keep the original floor hold as part of the complete Death sequence.
      const seconds=twelve&&key==='Death'?T.AnimationClip.findByName(reference.fall.animations,key).duration:duration
      return {name:['待机','持枪跑动','点射','中弹倒地'][i],left:seconds,right:seconds}
    }):units[id].clips.map(({name,duration},i)=>({name,left:referenceClips[i].duration,right:duration}))
    if(twelve){
      this.rebound=new Marine12Motion(asset,reference)
      this.setTeam=asset.setTeam
    }else if(id==='marine11'){
      this.rebound=new Marine11Motion(asset,reference)
      this.setTeam=this.rebound.fitting.setTeam
    }else{
      this.marine=asset.create(0,0)
      this.rebound=new ReboundMarine(asset.asset,reference,id==='marine09'?fit09(asset):null)
    }
    this.guides=new JointOverlay(reference,this.marine,this.rebound)
  }
  async changeVersion(bytes,variant){
    // The same reference joints also back the overlay. Keep their live
    // transforms, camera and lighting while replacing just the suit.
    const buffer=await bytes(assetKey('marine12',variant),'high')
    if(this.disposed)return
    const model=new Marine12Stage(await new GLTFLoader().parseAsync(buffer.buffer,''))
    if(this.disposed){model.dispose();return}
    let next
    try{next=new Marine12Motion(model,this.reference)}
    catch(error){model.dispose();throw error}
    this.rebound.dispose()
    this.asset.dispose()
    this.asset=model
    this.rebound=next
    this.setTeam=model.setTeam
    this.scene.add(next.root)
  }
  resize(w,h){
    // Equal integer pixel widths avoid a different projection on odd displays.
    this.renderer.setSize(w-w%2,h,false)
  }
  frame({clip,angle,elevation,zoom,solo,drive,feet}){
    const {camera,center,canvas}=this
    const aspect=canvas.width/((solo?1:2)*canvas.height)
    const fallen=clip===3,firing=clip===2
    center.set(0,fallen ? .98 : 1.15,firing ? .47 : fallen&&drive!=='full'?-.08:.08)
    const width=fallen?(solo&&drive==='full'?4.52:4.92):firing?3.48:2.96
    const eleven=this.id==='marine11'
    const margin=eleven?(fallen?1.05:.86):this.id==='marine09'?.44:0
    if(eleven)center.set(0,fallen?.97:1.22,firing?.52:fallen?.16:.3)
    if(this.id==='marine12')center.set(0,fallen?.95:firing?1.06:1.16,firing?.12:fallen?.1:.15)
    // A fixed floor-relative crop keeps the sole contact readable while
    // stepping, switching suits or showing the source beside the trial.
    const boots=this.id==='marine12'&&feet
    if(boots)center.set(0,fallen?.79:.48,.06)
    if(this.firebat)center.set(0,feet?.56:1.56,feet?.12:.04)
    const height=(this.firebat?(feet?Math.max(1.80,3.25/aspect):Math.max(4.10,4.06/aspect)):boots?Math.max(fallen?2.55:1.68,(fallen?3.9:2.94)/aspect):
      Math.max(fallen?3.55:eleven?3.32:3.06,(width+margin)/aspect))/zoom
    camera.left=-height*aspect/2
    camera.right=-camera.left
    camera.top=height/2
    camera.bottom=-camera.top
    camera.position.setFromSphericalCoords(38,Math.PI/2-elevation,angle).add(center)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
  }
  draw(state){
    const {renderer,canvas,reference,marine}=this
    const {clip,left,right,solo,drive}=state
    this.frame(state)
    let target=clip
    if(this.id==='marine'&&clip===1&&drive==='original'){
      this.gait??=marine.addPreview(walk=>previewGait(reference.live,walk))
      target=this.gait
    }
    const full=this.firebat||referenceOnly(this.id)||drive==='full'
    if(this.firebat){
      reference.sample(clip,left,false)
      this.rebound.sample(clip,right,state.toe)
    }else{
      reference.sample(clip,full?right:left)
      if(this.id==='marine12')this.rebound.sample(referenceClips[clip].key,right,state.bare,!!state.toe)
      else if(full)this.rebound.sample(referenceClips[clip].key,right,state.bare)
      else marine.sample(target,right,false)
    }
    // One camera, fixed floor and light rig. Render the shadow map anew for
    // each half so neither model casts a shadow on the other.
    const w=canvas.width/(solo?1:2),h=canvas.height
    renderer.setScissorTest(true)
    for(let i=0;i<(solo?1:2);i++){
      const ours=solo||i===1
      reference.root.visible=!ours
      if(marine)marine.root.visible=ours&&!full
      this.rebound.root.visible=ours&&full
      renderer.setViewport(i*w,0,w,h)
      renderer.setScissor(i*w,0,w,h)
      renderer.render(this.scene,this.camera)
    }
    this.guides.draw(state,this.camera,canvas,this.rebound.toeInfo)
    return this.rebound.toeInfo
  }
  dispose(){
    this.disposed=true
    this.reference.dispose()
    this.rebound.dispose()
    this.marine?.dispose()
    this.asset.dispose()
    this.light.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
