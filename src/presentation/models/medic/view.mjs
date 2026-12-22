import * as T from 'three'
import {medicPaint,paintKey} from './paint.mjs'
import {prepareDeathSurface} from '../firebat/death-surface.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {MedicFall} from './fall.mjs'
import {RescueBeam} from './beam.mjs'

const metres=14
const {clamp,smoothstep}=T.MathUtils
const channels=Object.keys(medicPaint())

// Shared plates in one draw. Keep the transparent curved lens independent.
function batch(list,visor=false){
  const total=list.reduce((n,{obj})=>n+obj.geometry.attributes.position.count,0)
  const g=new T.BufferGeometry()
  function add(name,size,Data=Float32Array){
    const data=new Data(total*size)
    g.setAttribute(name,new T.BufferAttribute(data,size))
    return data
  }
  const xyz=add('position',3),norm=add('normal',3),idx=add('skinIndex',4,Uint16Array)
  const weight=add('skinWeight',4),color=visor?null:add('color',3),surface=visor?null:add('alloy',4)
  const uv=visor?null:add('uv',2)
  const indices=[]
  let base=0
  for(const {obj,bone} of list){
    const {material:m,geometry:geo}=obj,{position,normal,color:ao}=geo.attributes
    xyz.set(position.array,base*3)
    norm.set(normal.array,base*3)
    if(geo.index)for(const id of geo.index.array)indices.push(id+base)
    else for(let j=0;j<position.count;j++)indices.push(base+j)
    const channel=channels.indexOf(paintKey(m.name,obj.name))+1
    const rgb=channel?[1,1,1]:m.color.toArray()
    if(!visor)uv.set(geo.attributes.uv.array,base*2)
    const paint=[m.roughness,m.metalness,channel,m.normalMap?m.normalScale.x:0]
    for(let j=0;j<position.count;j++){
      const i=base+j
      idx[4*i]=bone
      weight[4*i]=1
      if(!visor){
        for(let k=0;k<3;k++)color[3*i+k]=rgb[k]*(ao?.array[3*j+k]??1)
        surface.set(paint,4*i)
      }
    }
    base+=position.count
  }
  g.setIndex(indices)
  return g
}
function enamel(maps,team,spell=false){
  const palette=medicPaint(team,spell)
  const m=new T.MeshStandardMaterial({...maps,vertexColors:true,roughness:1,metalness:1,envMapIntensity:.78,side:T.DoubleSide})
  m.customProgramCacheKey=()=>'medic-01c-enamel-v2'
  m.onBeforeCompile=shader=>{
    shader.uniforms.medicPaint={value:channels.map(key=>palette[key][0])}
    shader.uniforms.medicGlow={value:channels.map(key=>palette[key][1])}
    shader.vertexShader='attribute vec4 alloy; varying vec4 medicPanel;\n'+shader.vertexShader.replace(
      '#include <color_vertex>','#include <color_vertex>\nmedicPanel=alloy;')
    shader.fragmentShader=`uniform vec3 medicPaint[${channels.length}], medicGlow[${channels.length}];
      varying vec4 medicPanel;\n`+shader.fragmentShader
      .replace('#include <map_fragment>',`
        if(medicPanel.w>0.)diffuseColor.rgb*=texture2D(map,vMapUv).rgb;
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 relief=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
        float suitPx=max(abs(dFdx(vViewPosition.x)),abs(dFdy(vViewPosition.y)));
        float crisp=mix(1.,.32,smoothstep(.16,.52,suitPx));
        normal=normalize(tbn*vec3(relief.xy*medicPanel.w*crisp,relief.z));
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        roughnessFactor=medicPanel.x*(medicPanel.w>0.?roughnessFactor:1.);
        metalnessFactor=medicPanel.y*(medicPanel.w>0.?metalnessFactor*.72:1.);
        if(medicPanel.z>.5){
          int plateIndex=int(medicPanel.z+.5)-1;
          diffuseColor.rgb*=medicPaint[plateIndex];
          totalEmissiveRadiance=medicGlow[plateIndex];
        }
      `)
  }
  return attachBattleWeatherCoat(m,{structure:false,snowWeight:.22,wetWeight:1.0})
}
export class MedicAsset {
  constructor({scene,animations}){
    this.clips=animations
    const root=this.rig=new T.Bone()
    root.name='MedicRig'
    const armour=[],visor=[]
    let next=0
    function visit(node,parent,index){
      if(node.isMesh){
        const list=node.material.name==='visor'?visor:armour
        list.push({obj:node,bone:index})
        return
      }
      const joint=new T.Bone().copy(node,false)
      parent.add(joint)
      const slot=next++
      for(const child of node.children)visit(child,joint,slot)
    }
    for(const node of scene.children)visit(node,root,-1)
    this.armour=batch(armour)
    this.window=batch(visor,true)
    this.visor=visor[0].obj.material
    this.visor.vertexColors=false
    this.visor.forceSinglePass=true
    this.visor.depthWrite=false
    const bones=[]
    root.updateMatrixWorld(true)
    root.traverse(b=>{if(b!==root)bones.push(b)})
    prepareDeathSurface(this.armour,bones)
    prepareDeathSurface(this.window,bones)
    const {map,normalMap,metalnessMap,roughnessMap}=armour.find(a=>a.obj.material.map).obj.material
    const maps=this.maps={map,normalMap,metalnessMap,roughnessMap}
    this.colors=[0,1].map(side=>enamel(maps,side))
    this.treating=[0,1].map(side=>enamel(maps,side,true))
    for(const {obj} of armour.concat(visor))obj.geometry.dispose()
    for(const mat of new Set(armour.map(a=>a.obj.material)))mat.dispose()
  }
  dispose(){
    for(const tex of new Set(Object.values(this.maps)))tex.dispose()
    this.armour.dispose();this.window.dispose();this.visor.dispose()
    for(const m of [...this.colors,...this.treating])m.dispose()
  }
}

export class MedicView {
  root=new T.Group()
  local=new T.Group()
  contactDecal=false
  gait=0
  walking=0
  casting=0
  constructor(asset,team,studio=false){
    this.root.name='medic.01C'
    this.local.scale.setScalar(studio?1:metres)
    this.root.add(this.local)
    const rig=this.rig=asset.rig.clone(),bones=[]
    rig.traverse(b=>{if(b!==rig)bones.push(b)})
    const skin=this.skin=new T.Skeleton(bones,bones.map(()=>new T.Matrix4()))
    const add=(geometry,material,name)=>{
      const mesh=new T.SkinnedMesh(geometry,material)
      mesh.name=name
      mesh.bindMode=T.DetachedBindMode
      mesh.bind(skin,new T.Matrix4())
      mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,.05),3.4)
      mesh.castShadow=mesh.receiveShadow=name==='Medic'
      this.local.add(mesh)
      return mesh
    }
    const side=team===1?1:0
    this.idlePaint=asset.colors[side]
    this.emitter=skin.getBoneByName('HealEmitter')
    this.chest=skin.getBoneByName('Chest')
    this.activePaint=asset.treating[side]
    this.armour=add(asset.armour,this.idlePaint,'Medic')
    this.window=add(asset.window,asset.visor,'Visor')
    const mixer=this.mixer=new T.AnimationMixer(rig)
    this.actions=new Map(asset.clips.map(c=>{
      const a=mixer.clipAction(c).setLoop(T.LoopOnce,1)
      a.clampWhenFinished=true
      return [c.name,a.play()]
    }))
    this.sample('Stand',0)
  }
  blend(stand,walk,weight,cast,spellTime){
    for(const [key,action] of this.actions){
      const w=key==='Walk'?weight*(1-cast):key==='Stand'?(1-weight)*(1-cast):key==='Spell'?cast:0
      action.setEffectiveWeight(w)
      if(w>0)action.time=(key==='Walk'?walk:key==='Spell'?spellTime:stand)%action.getClip().duration
    }
    this.mixer.update(0);this.rig.updateMatrixWorld(true)
  }
  sample(name,seconds){
    this.armour.material=name==='Spell'?this.activePaint:this.idlePaint
    for(const [key,action] of this.actions){
      action.setEffectiveWeight(key===name?1:0)
      if(key===name)action.time=clamp(seconds,0,action.getClip().duration)
    }
    this.mixer.update(0);this.rig.updateMatrixWorld(true)
  }
  update(e,time){
    const delta=Math.max(0,time-(this.last??time))
    this.last=time
    this.walking+=clamp((e.moving?1:0)-this.walking,-delta*9,delta*9)
    if(e.moving)this.gait+=delta*(e.moveRate??1)
    const active=e.healingTarget!=null
    if(active&&this.patient==null)this.castStart=time
    this.patient=e.healingTarget
    this.casting+=clamp((active?1:0)-this.casting,-delta*8,delta*8)
    this.armour.material=active?this.activePaint:this.idlePaint
    if(!active&&this.beam)this.beam.mesh.visible=false
    this.blend(time+e.id*.31,this.gait,smoothstep(this.walking,0,1),
      smoothstep(this.casting,0,1),time-(this.castStart??time))
  }
  healingPoint(out){
    return this.local.localToWorld(out.set(0,.15,0).applyMatrix4(this.chest.matrixWorld))
  }
  link(point,radius,time){
    if(!point){
      if(this.beam)this.beam.mesh.visible=false
      return
    }
    this.beam??=new RescueBeam(this.local)
    this.beam.link(this.emitter,point,radius,time)
  }
  fall(event,start,style){
    this.beam?.dispose()
    this.beam=null
    this.armour.material=this.idlePaint
    return new MedicFall(this,event,start,style)
  }
  dispose(){
    this.beam?.dispose()
    this.mixer.stopAllAction();this.mixer.uncacheRoot(this.rig)
    this.skin.dispose()
    this.root.removeFromParent();this.root.clear()
  }
}
