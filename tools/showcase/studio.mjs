import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Lighting} from './lighting.mjs'
import {MarineStage} from './units/marine.mjs'
import {Marine09Stage} from './units/marine09.mjs'
import {Marine10Stage} from './units/marine10.mjs'
import {Marine11Stage} from './units/marine11.mjs'
import {Marine12Stage} from './units/marine12.mjs'
import {createCandidate} from './units/candidate.mjs'
import {FirebatStage} from './units/firebat.mjs'
import {classicStage} from './units/classic.mjs'
import {units,referenceOnly} from './catalog.mjs'

const adapters={marine:MarineStage,marine09:Marine09Stage,marine10:Marine10Stage,
  marine11:Marine11Stage,marine12:Marine12Stage,firebat:FirebatStage}
export async function createStage(s,bytes){
  const canvas=document.createElement('canvas')
  const {id,team,field}=s
  canvas.setAttribute('aria-label',units[id].title+'三维模型，拖动旋转，滚轮缩放')
  if(s.preview){
    const asset=await createCandidate(bytes.buffer)
    const stage=new Studio(canvas,asset,false,0,id)
    stage.triangles=asset.triangles
    return stage
  }
  if(units[id].classic)return Object.assign(classicStage(id,canvas,bytes),{canvas})
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer,'')
  let triangles=0
  gltf.scene.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3})
  const Adapter=adapters[id]
  const stage=new Studio(canvas,new Adapter(gltf),field,referenceOnly(id)?s.reviewTeam:team,id)
  stage.triangles=triangles
  return stage
}

class Studio {
  scene=new T.Scene()
  camera=new T.OrthographicCamera(-1,1,1,-1,.01,120)
  center=new T.Vector3()
  constructor(canvas,asset,field,team,id){
    this.canvas=canvas
    this.asset=asset
    this.id=id
    const renderer=this.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
    renderer.setClearColor(0,0)
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.05
    const firebat=id==='firebat'
    this.light=new Lighting(this.scene,renderer,field,firebat)
    this.instances=Array.from({length:field?12:1},(_,i)=>{
      const item=asset.create(team,i)
      if(field)item.root.position.set((i%4-1.5)*(firebat?4.3:id==='marine09'?2.76:2.17),0,
        (Math.floor(i/4)-1)*(firebat?4:id==='marine09'?2.86:2.27))
      this.scene.add(item.root)
      return item
    })
    if(referenceOnly(id))this.setTeam=this.instances[0].setTeam
  }
  resize(w,h){this.renderer.setSize(w,h,false)}
  duration(s){return units[this.id].still?0:units[this.id].clips[s.clip].duration}
  frame(s){
    const {camera,canvas,center}=this
    const {angle,elevation,field,clip,zoom}=s
    const aspect=canvas.width/canvas.height
    const heavy=this.id==='firebat',fire=heavy&&[2,3].includes(clip)&&s.effects
    const firing=!heavy&&clip===2,venting=heavy&&clip===4&&s.effects
    const fallen=clip===(heavy?5:3)
    let h=heavy?4.52:3.16,w=heavy?4.65:2.7
    center.set(0,heavy?1.58:1.145,0)
    if(firing){center.z=.76;h=3.6;w=4.15}
    if(fire){center.z=5.75;w=17.6;h=7.4+7*Math.sin(elevation)*Math.abs(Math.cos(angle))}
    if(venting){center.z=-.6;w=7.6;h=5.9}
    if(fallen){center.y*=.81;center.z=-.4;h*=1.16;w*=1.29}
    if(this.id==='marine09'){
      center.z=s.preview?0:fallen?-.42:firing?.54:.24
      w=fallen?4.8:firing?4.35:3.42
    }
    const aligned=units[this.id].still&&s.reference
    if(this.id==='marine10'){
      // The 1030 × 941 art crop and the model share the same projection.
      // In compare mode fit comes from the actual crop height in the page.
      center.set(0,(889-941/2)/370,0)
      h=aligned?941/370:2.92
      w=aligned?0:3.1
    }
    if(this.id==='marine12'){
      this.asset.select(s.part)
      center.set(.07,1.15,.10)
      h=aligned?2.65:2.97
      w=aligned?0:3.12
    }else if(this.id==='marine11'){
      const focus=this.asset.select(s.part)
      if(focus){
        center.copy(focus.center)
        w=1.19*focus.width
        h=1.2*(focus.height*Math.cos(elevation)+focus.width*Math.sin(elevation))
      }else{
        // The square S01-C drawing uses 500 pixels per metre.
        center.set(0,1.188,0)
        h=aligned?1254/500:2.94
        w=aligned?0:3.08
      }
    }
    if(field){
      w=heavy?(fire?39:27):13.2
      h=heavy?(fire?34:23):11.5
      center.y=heavy?1.25:.89
    }
    const height=Math.max(h,w/aspect)/zoom/s.fit
    // Offset the optical centre a little right of the information column.
    const off=aligned||s.compact||field?0:.035
    camera.left=height*aspect*(-.5-off)
    camera.right=height*aspect*(.5-off)
    camera.top=height*(.5-s.rise)
    camera.bottom=height*(-.5-s.rise)
    camera.position.setFromSphericalCoords(38,Math.PI/2-elevation,angle).add(center)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
  }
  draw(s){
    this.frame(s)
    this.light.floor.material.uniforms.stride.value=s.stride
    for(const [i,instance] of this.instances.entries()){
      const phase=i===0?s.phase:(s.phase+i*.381966)%1
      instance.inspect?.(s.inspection)
      instance.sample(s.clip,phase*this.duration(s),s.effects)
    }
    this.renderer.render(this.scene,this.camera)
  }
  dispose(){
    for(const instance of this.instances)instance.dispose()
    this.asset.dispose()
    this.light.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
