// PLACEHOLDER_WC3 / PLACEHOLDER_SC2. Reuse the stage depth and terrain sampler. The opaque
// boundary of the art, not the texture's outer glow, is the gameplay edge.
import * as T from 'three'
import {hasRelief,wcWaveHalfWidth} from '../../domain/shared.ts'
import {castImage,loadCastSkin} from '../models/wc3/cast-art.ts'
import {wc3CastPacks} from '../models/wc3/assets.ts'
import {campaignSkillRace,castPreview,castSkillId,hoverOrder} from '../models/wc3/cast-preview.ts'
import {sc2RaceForKind} from '../../units/sc2-terran.ts'
import {castDetails} from './cast-details.mjs'
import {animatedProjection,projectionImages} from './sc2-ability-guide-motion.mjs'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'
import {safeCompile,safeInitTexture} from './renderer.mjs'

const maps=['range','hover','area','rectangle','line','cone']
const sc2Maps=['scRadar','scRadarHover','scScan','scLiberator','scStorm']

// The native line points towards the top of the image. Move the near and
// far rows independently: Carrion Swarm is a flat-ended widening corridor.
export function castSurface(name,calibration,width,height) {
  const directional=calibration.length===4 || name==='cone'
  const geometry=directional ? new T.PlaneGeometry(1,1,16,32) : new T.PlaneGeometry(1,1,40,40)
  const {position,uv}=geometry.attributes
  const xy=new Float32Array(position.count*2)
  const [x,y,r,bottom]=calibration
  for (let i=0;i<position.count;i++) {
    const u=uv.getX(i),v=uv.getY(i)
    if (directional) {
      xy[i*2]=2*u-1
      xy[i*2+1]=v
      if (name!=='cone') uv.setXY(i,(x+(r-x)*u)/width,1-(bottom+(y-bottom)*v)/height)
    } else {
      xy[i*2]=(u*width-x)/r
      xy[i*2+1]=((1-v)*height-y)/r
    }
  }
  position.setUsage(T.DynamicDrawUsage)
  let lastX,lastY,lastR,lastDx,lastDy,lastNear,lastFar,lastHeight,lastTime
  function fit(center,radius,wave,heightAt,time) {
    const dx=wave?.dx,dy=wave?.dy
    if (center.x===lastX && center.y===lastY && radius===lastR && dx===lastDx && dy===lastDy &&
        lastNear===wave?.near && lastFar===wave?.far && lastHeight===heightAt &&
        time>=lastTime && time-lastTime<.2) return
    const remap=name==='cone' && (lastR!==radius || lastNear!==wave?.near || lastFar!==wave?.far)
    const apex=remap ? wave.reach*wave.near/(wave.far-wave.near) : 0
    lastX=center.x;lastY=center.y;lastR=radius;lastDx=dx;lastDy=dy
    lastNear=wave?.near;lastFar=wave?.far;lastHeight=heightAt;lastTime=time
    for (let i=0;i<position.count;i++) {
      const lateral=xy[i*2],forward=xy[i*2+1]
      let wx,wz
      if (wave) {
        const d=forward*wave.reach
        const offset=lateral*wcWaveHalfWidth(wave,d)
        wx=center.x+dx*d-dy*offset
        wz=center.y+dy*d+dx*offset
        if (remap) {
          // The native gradient has a circular rim. Map that rim onto the
          // flat end of the trapezoid so the two far corners keep their
          // full colour without an overlapping RectangleRangeIndicator.
          const depth=apex+d
          const scale=r*depth/((apex+wave.reach)*Math.hypot(depth,offset))
          uv.setXY(i,(x+offset*scale)/width,1-(y-depth*scale)/height)
        }
      } else {
        wx=center.x+lateral*radius
        wz=center.y+forward*radius
      }
      position.setXYZ(i,wx,(heightAt?.(wx,wz) ?? 0)+1.1,wz)
    }
    position.needsUpdate=true
    if (remap) uv.needsUpdate=true
  }
  return {geometry,fit}
}

function decal(name,image,calibration) {
  const map=new T.Texture(image)
  map.colorSpace=T.SRGBColorSpace
  map.needsUpdate=true
  const {geometry,fit}=castSurface(name,calibration,image.width,image.height)
  const material=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    map,transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,fog:false,
  }),6.8)
  material.forceSinglePass=true
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Cast · '+name
  mesh.renderOrder=name==='range' || name==='scRadar' ? 6 : name==='rectangle' ? 7 : 8
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.raycast=()=>{}
  return {mesh,fit,maps:[map],update(ms,opacity){material.opacity=opacity},dispose(){
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
    map.dispose()
  }}
}

export class WcCastGuide {
  root=new T.Group()
  skins=new Map()
  jobs=new Map()
  details=castDetails()
  constructor(scene,loader) {
    this.loader=loader
    this.root.add(this.details.mesh)
    scene.add(this.root)
  }

  prepare(frame,playerRace) {
    const race=frame?.campaign?.missionId?.startsWith('wc3_ugc:') ? undefined : frame?.playerRace ?? playerRace
    if (this.race===race && this.job) return this.job
    this.clear()
    this.race=race
    if (!race) return
    this.load(race)
    this.ownedSkins(frame?.entities,frame?.viewerTeam??0)
    return this.job=Promise.all(this.jobs.values())
  }

  // A captured unit can have a different race than the interface. Prepare
  // that unit's targeting layers as soon as it becomes selectable.
  ownedSkins(entities,team) {
    if (!this.race || !entities) return
    for (const e of entities) {
      if (e.team!==team || e.ugcModel) continue
      if(e.kind.startsWith('sc2_')||e.kind.startsWith('scx_')){
        const key=sc2RaceForKind(e.kind)
        if (!this.jobs.has(key)) this.load(key)
      }
      for(const action of e.heroView?.actions??[]){
        const key=campaignSkillRace(action.indicatorId??castSkillId(action.id)??'')
        if(key && !this.jobs.has(key))this.load(key)
      }
    }
  }

  load(race) {
    if (!wc3CastPacks[race] || !this.loader?.loadModule) return
    const generation=this.generation
    const job=loadCastSkin(this.loader,race).then(async skin=>{
      if (!skin || generation!==this.generation) return
      const names=maps.concat(sc2Maps.filter(name=>skin.maps[name] && skin.calibration[name]))
      const motion=skin.sc2Motion
      const [layers,images]=await Promise.all([
        projectionImages(motion).catch(error=>console.warn('技能投影动画解析失败，使用静态贴图',race,error)),
        Promise.all(names.map(name=>motion?.decals[name] ? null : castImage(skin.maps[name]))),
      ])
      if (!layers && motion) await Promise.all(names.map(async (name,i)=>{
        if (!images[i]) images[i]=await castImage(skin.maps[name])
      }))
      if (generation!==this.generation) return
      const decals=new Map()
      for (const [i,name] of names.entries()) {
        const calibration=skin.calibration[name]
        const item=layers && motion.decals[name]
          ? animatedProjection(name,castSurface(name,calibration,512,512),motion.decals[name],layers)
          : decal(name,images[i],calibration)
        decals.set(name,item)
        this.root.add(item.mesh)
      }
      this.skins.set(race,decals)
      // A captured caster can introduce the additive/masked SC2 material
      // after a Warcraft-only opening. Warm that shader before targeting.
      if (this.preparation) await this.warm([decals],this.preparation)
    }).catch(error=>{
      if (generation===this.generation) console.warn('施法指示图加载失败，保留通用提示',race,error)
    })
    this.jobs.set(race,job)
  }

  async prewarm(renderer,camera,scene,target) {
    const generation=this.generation
    await Promise.all(this.jobs.values())
    if (generation!==this.generation || !this.skins.size || this.warmed) return
    this.preparation={renderer,camera,scene,target}
    await this.warm(this.skins.values(),this.preparation)
    if (generation===this.generation) this.warmed=true
  }

  async warm(sets,{renderer,camera,scene,target}) {
    const holder=new T.Group()
    const details=this.details.mesh.clone(false)
    details.visible=true
    holder.add(details)
    for (const decals of sets) for (const {mesh,maps} of decals.values()) {
      for (const map of maps) safeInitTexture(renderer,map)
      const sample=mesh.clone()
      sample.visible=true
      holder.add(sample)
    }
    try {
      await safeCompile(renderer,holder,camera,scene,target)
    } finally {holder.clear()}
  }

  draw(view,poses,hoverId,heightAt,time,fallback,sc2Plan) {
    this.root.visible=false
    if (view.modal || view.frame.campaign?.missionId?.startsWith('wc3_ugc:')) return false
    this.ownedSkins(view.selection,view.frame.viewerTeam??0)
    const request=view.heroPreview
    const action=sc2Plan ? view.mode : request?.actionId
    if (action!==this.action || time<this.start) {
      this.start=time
      this.action=action
    }
    let plan=sc2Plan,caster=sc2Plan?.caster,race=sc2Plan?.race
    if (!plan) {
      if (!request) return false
      caster=poses.find(e=>e.id===request.casterId)
      const skill=caster?.heroView?.actions.find(a=>a.id===request.actionId) ??
        (request.hover && hoverOrder(request.actionId,caster))
      if (!skill || !caster || caster.hp<=0) return false
      const hit=hoverId==null ? undefined : poses.find(e=>e.id===hoverId)
      race=campaignSkillRace(skill.indicatorId??castSkillId(request.actionId)??'')
      plan=castPreview(caster,skill,view.frame,view.cursor,hit,request.hover)
      if (!plan) return false
    }
    if (this.active) for (const {mesh} of this.active.values()) mesh.visible=false
    this.root.visible=true
    const sample=hasRelief(view.frame.map) ? heightAt : null
    const active=this.active=this.skins.get(race ?? view.frame.playerRace ?? view.playerRace)
    const native=!!active?.size
    this.details.draw(plan,sample,native)
    if (!native) {
      // Missing local media must not turn a directional cast into a disc.
      if (plan.reach) fallback.circle(caster,plan.reach,plan.wave ? 0x639540 : 0x97ee42)
      if (plan.circle) fallback.circle(plan.circle.center,plan.circle.radius,0x93cbeb)
      if (plan.wave) {
        const {dx,dy,reach,near,far}=plan.wave
        const corner=(d,w)=>[caster.x+dx*d-dy*w,caster.y+dy*d+dx*w]
        if (plan.lineOnly) {
          const shoulder=reach-far*.4
          fallback.line([corner(0,-near),corner(shoulder,-far),corner(reach,0),corner(shoulder,far),
            corner(0,near),corner(0,-near)],0x97ee42)
        } else fallback.line([corner(0,-near),corner(reach,-far),corner(reach,far),corner(0,near),corner(0,-near)],0x97ee42)
      }
      return true
    }
    const place=(name,center,radius,wave,opacity=1)=>{
      const generic=name==='scRadar'?'range':name==='scRadarHover'?'hover':'area'
      const {mesh,fit,update}=active.get(name) ?? active.get(generic)
      fit(center,radius,wave,sample,time)
      update((time-this.start)*1000,opacity)
      mesh.visible=true
    }
    if (plan.reach) place(plan.rangeTexture??(request?.hover?'hover':'range'),caster,plan.reach,null,plan.wave ? .36 : 1)
    const opacity=plan.approach ? .55 : 1
    if (plan.circle) place(plan.circle.texture,plan.circle.center,plan.circle.radius,null,opacity)
    if (plan.flight) {
      const {start,to}=plan.flight
      const reach=Math.hypot(to.x-start.x,to.y-start.y)
      if (reach>0) place('line',start,reach,{reach,dx:(to.x-start.x)/reach,dy:(to.y-start.y)/reach,near:14,far:14},opacity)
    }
    if (plan.wave) {
      const wave=plan.wave
      // SCX uses its direction strip once, plus just the measured caps.
      if (plan.lineOnly || plan.bandOrigin) place('line',caster,wave.reach,wave,opacity)
      else if (plan.coneOnly) place('cone',caster,wave.reach,wave,opacity)
      else place('rectangle',caster,wave.reach,wave,opacity)
    }
    return true
  }

  generation=0
  clear() {
    this.generation++
    this.job=null
    this.warmed=false
    this.preparation=null
    this.action=null
    this.active=null
    this.jobs.clear()
    for (const decals of this.skins.values()) for (const item of decals.values()) item.dispose()
    this.skins.clear()
  }
  dispose() {
    this.clear()
    this.details.dispose()
    this.root.removeFromParent()
  }
}
