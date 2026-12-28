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
import {MedicStage,pairAngle} from './units/medic.mjs'
import {ReaperStage} from './units/reaper.mjs'
import {GhostStage} from './units/ghost.mjs'
import {ScvStage} from './units/scv.mjs'
import {createDemonHunter} from './units/demon-hunter.mjs'
import {classicStage} from './units/classic.mjs'
import {units,referenceOnly} from './catalog.mjs'

const adapters={marine:MarineStage,marine09:Marine09Stage,marine10:Marine10Stage,
  marine11:Marine11Stage,marine12:Marine12Stage,firebat:FirebatStage,medic:MedicStage,reaper:ReaperStage,
  ghost:GhostStage,scv:ScvStage}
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
  // Count the one displayed suit rather than counting all three rig bindings.
  const displayed=id==='reaper'?gltf.scene.getObjectByName('ReaperGround'):gltf.scene
  displayed.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3})
  const Adapter=adapters[id]
  const asset=id==='demon-hunter'?await createDemonHunter(gltf,bytes.clips):new Adapter(gltf)
  try{
    const stage=new Studio(canvas,asset,field,referenceOnly(id)?s.reviewTeam:team,id)
    stage.triangles=triangles+(asset.triangleDelta??0)
    return stage
  }catch(error){
    asset.dispose()
    throw error
  }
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
    renderer.shadowMap.type=T.PCFShadowMap
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.05
    const wide=id==='firebat'||id==='scv'||id==='reaper'||id==='demon-hunter'
    this.light=new Lighting(this.scene,renderer,field,wide)
    const slots=units[id].formation
    this.instances=Array.from({length:field?(slots?.length??12):1},(_,i)=>{
      const item=asset.create(team,i)
      if(field&&slots)item.root.position.set(slots[i][0],0,slots[i][1])
      else if(field)item.root.position.set((i%4-1.5)*(wide?4.3:id==='marine09'?2.76:2.17),0,
        (Math.floor(i/4)-1)*(wide?4:id==='marine09'?2.86:2.27))
      this.scene.add(item.root)
      return item
    })
    if(referenceOnly(id))this.setTeam=this.instances[0].setTeam
    else if(id==='reaper')this.setTeam=team=>asset.setTeam(team)
  }
  resize(w,h){this.renderer.setSize(w,h,false)}
  duration(s){return units[this.id].still?0:this.asset.duration?.(s.clip,s.classic)??units[this.id].clips[s.clip].duration}
  frame(s){
    const {camera,canvas,center}=this
    const {angle,elevation,field,clip,zoom}=s
    const aspect=canvas.width/canvas.height
    const heavy=this.id==='firebat',fire=heavy&&[2,3].includes(clip)&&s.effects
    const scv=this.id==='scv',medic=this.id==='medic',ghost=this.id==='ghost'
    const firing=!heavy&&!scv&&!medic&&!ghost&&clip===2,venting=heavy&&clip===4&&s.effects
    const fallen=!scv&&!medic&&!ghost&&clip===(heavy?5:3)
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
    if(scv){
      // A single crop follows the machine from empty to loaded. Leave
      // space in front of the auger and above the rear service beacon.
      center.set(0,1.34,.23)
      w=field?23:4.75
      h=field?19.8:4.04+.82*Math.sin(elevation)
    }
    if(medic&&!field){
      const paired=units.medic.clips[clip].key==='heal'
      this.light.setPaired(paired)
      // Keep a fixed scale when switching between resting and casting.
      // The falling pose needs room for the shield and the backward step.
      const death=clip===4
      const scattered=death&&['blast','eviscerate'].includes(s.death)
      const stream=clip===2&&s.effects
      center.set(0,death?.87:1.10,death?-.22:stream?.62:.10)
      w=scattered?9:death?4.4:stream?4.35:2.96
      h=scattered?7:death?3.84:3.02
      if(paired){
        // Allow both silhouettes to rotate through depth without the
        // receiving suit clipping the top of an elevated projection.
        center.set(0,1.41,0)
        w=s.compact?9.6:11.1
        h=4.8+4.55*Math.abs(Math.sin(angle-pairAngle))*Math.sin(elevation)
      }
    }
    if(ghost){
      // Use a single framing for both halves of deployment. Only a dedicated
      // prone study lowers the focus, so the camera never chases a moving head.
      const key=units.ghost.clips[clip].key
      const prone=key==='prone'
      const transition=prone||key==='deploy'||key==='pack'||key==='cycle'
      const scattered=key==='death'&&s.death==='blast'
      center.set(0,field?.72:prone?.32:key==='death'?.72:.79,scattered?0:key==='death'?.2:.28)
      const depth=Math.sin(elevation)
      w=field?14:scattered?6.8:key==='death'?4.35:transition?3.95:key==='attack'?3.65:3.1
      h=field?13.8:scattered?5.5:key==='death'?2.68+1.84*depth:transition?(prone?1.65:2.42)+2.45*depth:2.46+1.15*depth
    }
    if(this.id==='reaper'){
      // A common flight crop keeps both outer guns in frame while the
      // cartridges detach, bank and return. Ground clips share a closer crop.
      const spread=units.reaper.clips[clip].spread
      center.set(0,field?1.45:spread?1.98:1.04,field?0:spread?-.14:.05)
      w=field?12.4:spread?5.35:3.34
      h=field?10.5:spread?4.95:2.96
      if(!field&&['death','silentkill'].includes(units.reaper.clips[clip].key)){
        center.set(0,.89,0)
        w=4.8;h=3.65
      }
    }
    if(this.id==='demon-hunter'){
      // Both sources share the crop, including the full wing span during morph.
      const {spread,key}=this.asset.pairs[clip]
      const rise=key.startsWith('dissipate')
      // The uncut Dissipate 1 ascends over eleven studio units. Keep
      // the ground and the entire ascent in one frame for both sources.
      center.set(0,rise?(spread?4.1:6.15):spread?1.85:1.29,spread?-.35:.2)
      w=spread?8.15:5.1
      h=(rise?(spread?9.65:14.1):spread?5.7:3.65)+Math.sin(elevation)*(spread?2.3:1.2)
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
      const phase=i===0||this.id==='reaper'||this.id==='ghost'?s.phase:(s.phase+i*.381966)%1
      instance.inspect?.(s.inspection)
      if(this.id==='scv')instance.sample(s.clip,phase*this.duration(s),s.effects,s.stride+i*.381966*units.scv.stride)
      else if(this.id==='demon-hunter')instance.sample(s.clip,phase*this.duration(s),s.classic,s.effects)
      else if(units[this.id].deaths)instance.sample(s.clip,phase*this.duration(s),s.effects,s.death,s.field)
      else instance.sample(s.clip,phase*this.duration(s),s.effects)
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
