import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {JointOverlay} from './motion-guides.mjs'
import {Lighting} from './lighting.mjs'
import {previewGait} from './units/marine-gait.mjs'
import {ReboundMarine} from './units/marine-rebind.mjs'
import {MarineStage} from './units/marine.mjs'
import {Marine09Stage} from './units/marine09.mjs'
import {Marine11Stage} from './units/marine11.mjs'
import {Marine11Motion} from './units/marine11-motion.mjs'
import {fit09} from './units/marine09-motion.mjs'
import {ReferenceMotion,referenceClips} from './units/reference-motion.mjs'
import {units} from './catalog.mjs'

export async function createMotionStage(bytes,level,id='marine'){
  const buffers=await Promise.all([
    bytes('PLACEHOLDER_SC2','live'),bytes('PLACEHOLDER_SC2','fall'),bytes(id,level)
  ])
  const [live,fall,marine]=await Promise.all(buffers.map(b=>new GLTFLoader().parseAsync(b.buffer,'')))
  const Adapter=id==='marine11'?Marine11Stage:id==='marine09'?Marine09Stage:MarineStage
  return new MotionStage(new ReferenceMotion(live,fall),new Adapter(marine),id)
}

class MotionStage {
  scene=new T.Scene()
  camera=new T.OrthographicCamera(-1,1,1,-1,.01,120)
  center=new T.Vector3()
  constructor(reference,asset,id){
    this.id=id
    const eleven=id==='marine11'
    this.clips=eleven?referenceClips.map(({duration},i)=>({
      name:['待机','持枪跑动','点射','中弹倒地'][i],left:duration,right:duration
    })):units[id].clips.map(({name,duration},i)=>({name,left:referenceClips[i].duration,right:duration}))
    this.reference=reference
    this.asset=asset
    this.marine=eleven?null:asset.create(0,0)
    this.rebound=eleven?new Marine11Motion(asset,reference):
      new ReboundMarine(asset.asset,reference,id==='marine09'?fit09(asset):null)
    if(eleven)this.setTeam=this.rebound.fitting.setTeam
    this.guides=new JointOverlay(reference,this.marine,this.rebound)
    const renderer=this.renderer=new T.WebGLRenderer({alpha:true,antialias:true})
    this.canvas=renderer.domElement
    this.canvas.setAttribute('aria-label','左侧为本地参考，右侧为本作机枪兵。拖动同步旋转，滚轮缩放。')
    renderer.setClearColor(0,0)
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.05
    this.light=new Lighting(this.scene,renderer,false,false)
    this.scene.add(reference.root,this.rebound.root)
    if(this.marine)this.scene.add(this.marine.root)
  }
  resize(w,h){
    // Equal integer pixel widths avoid a different projection on odd displays.
    this.renderer.setSize(w-w%2,h,false)
  }
  frame({clip,angle,elevation,zoom,solo,drive}){
    const {camera,center,canvas}=this
    const aspect=canvas.width/((solo?1:2)*canvas.height)
    const fallen=clip===3,firing=clip===2
    center.set(0,fallen ? .98 : 1.15,firing ? .47 : fallen&&drive!=='full'?-.08:.08)
    const width=fallen?(solo&&drive==='full'?4.52:4.92):firing?3.48:2.96
    const eleven=this.id==='marine11'
    const margin=eleven?(fallen?1.05:.86):this.id==='marine09'?.44:0
    if(eleven)center.set(0,fallen?.97:1.22,firing?.52:fallen?.16:.3)
    const height=Math.max(fallen?3.55:eleven?3.32:3.06,(width+margin)/aspect)/zoom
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
    const full=this.id==='marine11'||drive==='full'
    reference.sample(clip,full?right:left)
    if(full)this.rebound.sample(referenceClips[clip].key,right,state.bare)
    else marine.sample(target,right,false)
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
    this.guides.draw(state,this.camera,canvas)
  }
  dispose(){
    this.reference.dispose()
    this.rebound.dispose()
    this.marine?.dispose()
    this.asset.dispose()
    this.light.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
