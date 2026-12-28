import * as T from 'three'
import {float,mix,normalWorld,positionLocal,positionWorld,smoothstep,uniform,vec3,vec4} from 'three/tsl'
import {D} from '../../../domain/shared.ts'
import {deathPose} from './aftermath-models.mjs'
import {aftermathById,aftermathItems} from './aftermath-items.mjs'
import {aftermathSites} from './aftermath-sites.mjs'
import {AftermathFX} from './aftermath-fx.mjs'
import {previewDecoration as ambientPreview} from './terrain-lab.mjs'
import {chainEnvMask,consumeEnvBaseColor,safeCloneEnvMaterial,envHash21Tsl,envNoise21Tsl,
  getEnvBaseMetalness,getEnvBaseRoughness} from './tsl-material.mjs'
import {imprint,groundPrint} from './aftermath-imprint.mjs'

// Pick points on the actual fallen hull, never on the invisible bind pose.
function sockets({root,size,center},id){
  const crash=id.startsWith('W06')
  const fire=crash||id.startsWith('W01')
  if(!fire&&!id.startsWith('W03'))return []
  const offsets=crash?[[id==='W06-03'?-.26:.26,-.18]]:
    fire&&id!=='W01-03'?[[-.15,-.12],[.20,.19]]:[[0,0]]
  return offsets.map(([u,v],i)=>{
    const target=center.clone().add(new T.Vector3(u*size.x,.31*size.y,v*size.z))
    const point=new T.Vector3(),best=target.clone()
    let distance=Infinity
    root.traverse(n=>{
      if(!n.isMesh)return
      for(let j=0;j<n.geometry.attributes.position.count;j+=2){
        n.getVertexPosition(j,point).applyMatrix4(n.matrixWorld)
        const d=point.distanceToSquared(target)
        if(d<distance){distance=d;best.copy(point)}
      }
    })
    return {position:best.toArray(),kind:fire?'fire':'spark',size:crash?29:fire?(i?17:36):12}
  })
}

function ports(model,scale,seed){
  model.updateWorldMatrix(true,false)
  return model.userData.vents.map(({position,kind,size},i)=>{
    const {x,y,z}=new T.Vector3(...position).applyMatrix4(model.matrixWorld)
    return {x,y,z,kind,size:scale*size,seed:(seed+Math.imul(0x9e3779b1,i))>>>0}
  })
}

export function previewDecoration(model,id,layer){
  if(!aftermathById.has(id))return ambientPreview(model,id)
  const emitters=ports(model,1,0)
  const mark=layer.stamps.get(id)
  if(!emitters.length&&!mark.liquid&&!mark.crash)return
  const fx=emitters.length?new AftermathFX(model,null,layer.order):null
  const stain=mark.liquid||mark.crash?groundPrint(mark,layer.order):null
  if(stain){
    const {center,ground}=layer.templates.get(id)
    stain.position.set(center.x,ground,center.z)
    model.add(stain)
  }
  return {active:true,hasParticles:!!fx,groundSpan:stain?mark.width*.86:0,
    update(t){
      const changed=!!fx||!stain?.visible
      if(stain)stain.visible=true
      fx?.update(t,null,emitters)
      return changed
    },
    reset(){if(stain)stain.visible=false;fx?.update(0,null,[])},
    dispose(){stain?.removeFromParent();stain?.geometry.dispose();fx?.dispose()}}
}

// Buildings and creep can cover the wreck and its shadow. Passing units
// occlude only the pixels in front of them through normal depth testing.
function finish(scene,wet,snow,group,modelScale){
  const materials=new Map()
  const cover=uniform(0).onObjectUpdate(({object},u)=>{u.value=object.userData.burial??0})
  scene.traverse(n=>{
    if(!n.isMesh)return
    n.castShadow=n.receiveShadow=true
    if(!materials.has(n.material)){
      const m=safeCloneEnvMaterial(n.material)
      const base=consumeEnvBaseColor(m)
      const layer=snow.mul(smoothstep(.36,.93,normalWorld.y)).mul(
        envNoise21Tsl(positionWorld.xz.mul(.18)).mul(.58).add(.42))
      m.envMapIntensity=.63
      let paint=base.rgb
      if(group==='W06'){
        // The burn belongs to the hull, including when turning the GM sample.
        const soot=envNoise21Tsl(positionLocal.xz.mul(.083*modelScale).add(positionLocal.y.mul(.057*modelScale)))
        paint=paint.mul(mix(vec3(.16,.13,.12),vec3(.83,.79,.72),smoothstep(.28,.77,soot)))
      }
      if(group==='W05'||group==='W06')m.emissiveIntensity=0
      m.colorNode=vec4(mix(paint.mul(float(1).sub(wet.mul(.24))),vec3(.67,.75,.83),layer),base.a)
      m.roughnessNode=mix(getEnvBaseRoughness(m).mul(float(1).sub(wet.mul(.28))),float(.92),layer)
      m.metalnessNode=getEnvBaseMetalness(m).mul(layer.oneMinus())
      const grain=envHash21Tsl(positionWorld.xz.add(positionWorld.y.mul(.47)).mul(2.6).floor())
      chainEnvMask(m,grain.greaterThanEqual(cover))
      materials.set(n.material,m)
    }
    n.material=materials.get(n.material)
  })
}

export class Aftermath {
  root=new T.Group()
  stamps=new Map()
  wet=uniform(0)
  snow=uniform(0)
  items=[]
  emitting=[]
  locations=new Map()
  constructor(parent,wind,order){
    this.order=order
    this.root.name='environment.aftermath'
    this.fx=new AftermathFX(this.root,wind,order)
    parent.add(this.root)
  }
  templates=new Map()
  async load(loadGltf,modelScale){
    // Publish each template only after the pose and its imprint are ready.
    // The actor factory still owns the source materials and textures.
    await Promise.all(aftermathItems.map(async item=>{
      const {id}=item
      try{
        const pack=await loadGltf(item.key)
        if(this.disposed)return
        const template=deathPose(pack,item,modelScale)
        const {root}=template
        root.userData.vents=sockets(template,id)
        finish(root,this.wet,this.snow,item.group,modelScale)
        this.stamps.set(id,imprint(template,item.group,this.wet,this.snow))
        this.templates.set(id,template)
      }catch(error){
        console.error('战争遗迹加载失败 '+id+' '+item.key,error)
      }
    }))
    if(!this.disposed)this.ready=true
  }
  sample(id){
    const template=this.templates.get(id)
    if(!template)throw Error('无法读取战场遗骸 '+id)
    return template.root.clone()
  }
  clear(){
    for(const item of this.items){
      item.root.removeFromParent()
      item.stain.geometry.dispose()
    }
    this.items.length=0
    this.locations=new Map()
    this.combined=null
    this.base=null
    this.map=null
    this.layer=null
    this.emitting.length=0
    this.fx.update(0,null,this.emitting)
  }
  // Decide footprints before building rocks and grass. During a live style
  // change the incoming terrain is still detached, so sample its own relief.
  layout(map,style,layer,relief=layer?.relief){
    const target=relief===layer?.relief?layer:{...layer,relief}
    const sites=aftermathSites(map,style,target,this.templates)
    const footprints=[]
    for(const site of sites){
      const {id,size:span,x,z,yaw}=site
      const {size}=this.templates.get(id)
      const scale=Math.min(1.15,span/Math.hypot(size.x,size.z))
      site.scale=scale
      const c=Math.cos(yaw),s=Math.sin(yaw),mark=this.stamps.get(id)
      footprints.push({x,z,c,s,rx:size.x*scale*.5+6,rz:size.z*scale*.5+6})
      if(mark.crash){
        const length=mark.width*scale
        footprints.push({x:x-s*length*.28,z:z-c*length*.28,c,s,rx:length*.105,rz:length*.15})
      }
    }
    return {sites,footprints,items:[],locations:new Map(),dispose(){
      for(const item of this.items)item.stain.geometry.dispose()
      this.items.length=0
    }}
  }
  makeItem(plan,env,site){
    const {id,x,y,z,seed,yaw,scale}=site
    const model=this.sample(id),{center,ground}=this.templates.get(id)
    const root=new T.Group(),mark=this.stamps.get(id)
    root.name='battlefield.'+id
    root.position.set(x,y,z)
    root.rotation.y=yaw
    root.scale.setScalar(scale)
    model.position.set(-center.x,-ground-.52/scale,-center.z)
    root.add(model)
    const stain=groundPrint(mark,this.order,env,site,scale)
    root.add(stain)
    const emitters=ports(model,scale,seed)
    const pieces=[stain]
    model.traverse(n=>{if(n.isMesh)pieces.push(n)})
    plan.items.push({...site,root,pieces,stain,emitters})
    if(!plan.locations.has(id))plan.locations.set(id,[])
    plan.locations.get(id).push({x,y:z-(y+(center.y-ground)*scale)/Math.tan(.70),
      depth:315,encounter:site.encounter})
  }
  async prepareLayout(map,style,layer,relief,heightAt,yieldFrame,shouldYield){
    const plan=this.layout(map,style,layer,relief)
    const env={map,themes:{active:layer},surfaceHeightAt:relief?.heightAt??heightAt}
    try{
      for(const site of plan.sites){
        if(shouldYield())await yieldFrame()
        this.makeItem(plan,env,site)
      }
      return plan
    }catch(error){
      plan.dispose()
      throw error
    }
  }
  arrange(env,prepared){
    if(!this.ready||env.map==='lab')return
    const map=env.map,layer=env.themes?.active,style=env.themes?.style
    if(this.map===map&&this.layer===layer)return
    const plan=prepared??this.layout(map,style,layer)
    if(!prepared){
      try{
        for(const site of plan.sites)this.makeItem(plan,env,site)
      }catch(error){
        plan.dispose()
        throw error
      }
    }
    this.clear()
    this.map=map
    this.layer=layer
    this.items=plan.items
    plan.items=[]
    this.locations=plan.locations
    for(const item of this.items)this.root.add(item.root)
    env.surface.props?.setAftermath(plan.footprints)
  }
  catalog(base){
    if(!this.locations.size)return base
    if(!this.combined||this.base!==base){
      this.base=base
      this.combined=new Map(base)
      for(const [id,points] of this.locations)this.combined.set(id,points)
    }
    return this.combined
  }
  update(env,time,settings,poses,camera){
    if(!this.ready)return
    // Keep the dedicated art review scene and its industrial sample intact.
    this.root.visible=env.map!=='lab'&&camera.factor>=.35
    if(!this.root.visible)return
    const surfaceWet=settings.weatherBlend?settings.weatherBlend.surfaceWet:(settings.weather==='rain'?settings.intensity:0)
    this.wet.value=Math.max(env.puddles.level,surfaceWet)
    this.snow.value=Math.min(.96,settings.snowCover??0)
    const {x,y,w,h}=camera.bounds()
    this.emitting.length=0
    for(const site of this.items){
      const root=site.root
      root.visible=site.x>x-175&&site.x<x+w+175&&site.z>y-175&&site.z<y+h+420
      if(!root.visible)continue
      let burial=0
      for(const e of poses){
        if(Math.abs(e.x-site.x)>255||Math.abs(e.y-site.z)>255)continue
        const stat=D[e.kind]
        if(!stat?.building||e.flying||e.uprooted||e.started===false||e.hp<=0)continue
        const gap=Math.hypot(e.x-site.x,e.y-site.z)-stat.r-site.radius
        if(gap<15)burial=Math.max(burial,1-T.MathUtils.smoothstep(gap,-8,15))
      }
      if(env.liveCreep.hasData&&env.liveCreep.isCoveredAt(site.x,site.z,6))burial=1
      root.visible=burial<1
      for(const mesh of site.pieces)mesh.userData.burial=burial
      if(burial<.6)this.emitting.push(...site.emitters)
    }
    this.fx.update(time,settings,this.emitting)
  }
  dispose(){
    this.clear()
    this.disposed=true
    const materials=new Set()
    for(const {root,bones} of this.templates.values()){
      root.traverse(node=>{if(node.material)materials.add(node.material)})
      for(const skeleton of bones)skeleton.dispose()
    }
    this.templates.clear()
    for(const m of materials)m.dispose()
    this.fx.dispose()
    for(const {material,map} of this.stamps.values()){map.dispose();material.dispose()}
    this.stamps.clear()
    this.root.removeFromParent()
  }
}
