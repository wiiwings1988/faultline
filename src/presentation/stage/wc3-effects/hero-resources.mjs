// PLACEHOLDER_WC3. Public races and the viewer's own skill card are
// enough to stage the art. Never inspect the simulation or opponent queues.
import {Group} from 'three'
import {eventArt,extraArt} from './pkb-cues.mjs'
import {WC3_ITEMS,WC3_ABILITIES,WC3_DEPENDENCIES,WC3_ROSTERS} from '../../../units/wc3-catalog.ts'
import {wc3HeroArt,wc3ProjectileArt,wc3PkbIndex} from '../../models/wc3/assets.ts'
import {tavernSchedule,tavernOffer} from '../../wc3-recruitment.ts'
import {HeroMeshes} from './hero-meshes.mjs'
import {HeroParticles} from './hero-particles.mjs'
import {PkbPlayer} from './pkb-player.mjs'
import {HeroBeams} from './hero-beams.mjs'

const idle=()=>new Promise(resolve=>{
  if (globalThis.requestIdleCallback)globalThis.requestIdleCallback(resolve,{timeout:160})
  else setTimeout(resolve,16)
})
const linked=new Set(['AHdr','AEmb','AOhw','AOcl','ANfl','ANdr','Amls','Aspl','Amfl','Alit'])
const ownedElsewhere=new Set(['impalemisstarget','impalehittarget'])
const missileKeys=new Set(Object.values(wc3ProjectileArt))
const flightAtlas=[...missileKeys].slice(0,1)
const keysFor=id=>id==='missile-atlas'?flightAtlas:wc3HeroArt[id] ?? []
const pkbKeys=ids=>{
  const keys=new Set()
  for(const id of ids){
    extraArt(keys,id)
    if(id.startsWith('wc3_') || id.startsWith('ugc:') || id.startsWith('prop-'))keys.add(id)
    else if(id==='@markers'){keys.add('selectionmarker');keys.add('attackmarker')}
    else if(id!=='missile-atlas'){
      for(const key of keysFor(id))keys.add(key)
      if(wc3ProjectileArt[id])keys.add(wc3ProjectileArt[id])
      if(linked.has(id))keys.add('@beams')
      if(id==='AUim'){keys.add('impalemisstarget');keys.add('impalehittarget')}
      keys.add('wcfx_s'+id)
    }
  }
  return [...keys]
}
// The Reforged fire arrow is entirely particle-driven. Its old planar
// mesh would add a second shaft and force a redundant rig into prewarm.
const meshKeys=keys=>keys.filter(k=>k!=='searingarrowmissile' && !missileKeys.has('flight-'+k))
const ordinary=kind=>WC3_DEPENDENCIES[kind]?.abilities ?? []
// Secondary abilities are often first seen on the same tick as their
// summoned owner. Prepare them from the public command, before that spawn.
const dependents={
  AHpx:['Apxf'],AUin:['ANpi'],ANef:['Apig'],ANto:['Atsp','Aasl'],
  ANsg:['ANbl','ANbh'],Ahwd:['Aoar'],Apts:['Aap2'],
  Avng:['Asp1'],
}
const abilities=kind=>WC3_DEPENDENCIES[kind]?.heroAbilities ?? []

export class HeroResources {
  requested=new Set()
  queued=new Set()
  known=new Set()
  generation=0
  constructor(scene,loader) {
    this.meshes=new HeroMeshes(scene,loader)
    this.particles=new HeroParticles(scene,loader)
    this.beams=new HeroBeams(scene,loader)
    this.pkb=new PkbPlayer(scene,loader)
    this.particles.pkb=this.beams.pkb=this.pkb
  }
  prepare(ids) {
    const keys=new Set()
    let beam=false
    for(const id of ids) {
      if(linked.has(id))beam=true
      for(const key of keysFor(id))if(!ownedElsewhere.has(key))keys.add(key)
    }
    return Promise.all([this.meshes.prepare(meshKeys([...keys])),this.particles.prepare([...keys]),beam && this.beams.prepare(),this.pkb.prepare(pkbKeys(ids))])
  }
  // An unannounced scripted acquisition can arrive without an altar or
  // shop. Never wait on a resource from the draw or command path.
  request(id) {
    if(this.disposed || !this.enabled || (!wc3HeroArt[id] && !eventArt[id] && id!=='Arev') || this.requested.has(id))return
    this.requested.add(id)
    // If the first cast beats an idle job, start I/O now and leave
    // shader preparation in the bounded queue for the other variants.
    this.queued.add(id)
    void this.prepare([id])
    this.schedule()
  }
  offer(kind) {
    if(this.known.has(kind))return
    this.known.add(kind)
    if(!this.requested.has(kind))this.queued.add(kind)
    if(flightAtlas.length && !this.requested.has('missile-atlas'))this.queued.add('missile-atlas')
    const enqueue=id=>{
      if(wc3HeroArt[id] && !this.requested.has(id))this.queued.add(id)
      for(const sub of dependents[id]??[])if(wc3HeroArt[sub] && !this.requested.has(sub))this.queued.add(sub)
    }
    for(const id of ordinary(kind))enqueue(id)
    if(this.heroes)for(const id of abilities(kind))enqueue(id)
    if(abilities(kind).length)for(const id of ['Arev','@orbs'])if(!this.requested.has(id))this.queued.add(id)
  }
  observe(frame) {
    this.heroes=frame?.rules!=='starcraft'
    this.enabled=Boolean(!this.disposed && frame?.rules &&
      !frame.campaign?.missionId?.startsWith('wc3_ugc:') && wc3HeroArt.AHbz)
    this.ugc=!!(wc3PkbIndex && !this.disposed && frame?.campaign?.missionId?.startsWith('wc3_ugc:'))
    if (!this.enabled && !this.ugc)return
    if(!this.opening) {
      if(frame.playerRace?.startsWith('wc_'))this.requested.add('@markers')
      const races=new Set([frame.playerRace,frame.aiRace,...(frame.players??[]).map(p=>p.race)])
      if(flightAtlas.length && ([...races].some(r=>WC3_ROSTERS[r]) ||
          frame.entities?.some(e=>!e.ugcModel && WC3_DEPENDENCIES[e.kind])))this.requested.add('missile-atlas')
      // Only the visible opening army belongs on the loading curtain.
      // Follow reinforcements via the viewer's own queue and unit cards.
      for(const e of frame.entities??[])if(!e.ugcModel)for(const id of ordinary(e.kind)){
        if(wc3HeroArt[id])this.requested.add(id)
      }
      if(this.heroes && !this.ugc)for(const race of races)for(const kind of WC3_ROSTERS[race]?.heroes??[]){
        this.offer(kind)
        for(const id of abilities(kind))if(WC3_ABILITIES[id]?.reqLevel===1) {
          this.queued.delete(id)
          this.requested.add(id)
        }
      }
      for(const e of frame.entities??[])if(!e.ugcModel && WC3_DEPENDENCIES[e.kind]){
        this.requested.add(e.kind)
        this.queued.delete(e.kind)
      }
      this.initial=[...this.requested]
      const generation=this.generation
      this.opening=this.prepare(this.initial).then(()=>{
        if(this.generation!==generation || this.disposed)return
        for(const key of this.pkb.world.plan(this.pkb.bindings))this.queued.add(key)
        this.schedule()
      })
    }
    for(const key of this.pkb.world.plan(this.pkb.bindings))this.queued.add(key)
    if(this.lastScan!=null && frame.tick>=this.lastScan && frame.tick-this.lastScan<5)return
    this.lastScan=frame.tick
    let tavern=false
    for (const e of frame.entities??[]) {
      if(e.ugcModel){
        const route='ugc:'+e.ugcModel.trim().replace(/\//g,'\\').replace(/^\\+/,'').toLowerCase().replace(/\.(mdx|mdl)$/,'')
        if(!this.requested.has(route))this.queued.add(route)
        if(e.ugcRawcode && !this.requested.has('wc3_'+e.ugcRawcode))this.queued.add('wc3_'+e.ugcRawcode)
        continue
      }
      if(e.kind==='wc3_ntav')tavern=true
      if (WC3_DEPENDENCIES[e.kind])this.offer(e.kind)
      if(e.team!==(frame.viewerTeam??0))continue
      for(const kind of e.queue??[])if(WC3_DEPENDENCIES[kind])this.offer(kind)
      if(e.morphTarget && WC3_DEPENDENCIES[e.morphTarget])this.offer(e.morphTarget)
      for(const action of e.heroView?.actions??[]){
        if(action.id.startsWith('hero:buy:') || action.id.startsWith('hero:awaken:')){
          const kind=tavernOffer(action.id,action.cd)
          if(kind)this.offer(kind)
        }
        if(action.id.startsWith('hero:use:')){
          const item=WC3_ITEMS[action.id.split(':')[3]]
          for(const key of item?.abilities??[])if(eventArt[key] && !this.requested.has(key))this.queued.add(key)
        }
        const id=action.indicatorId
        if(id && wc3HeroArt[id] && !this.requested.has(id) && !action.disabled)this.queued.add(id)
      }
    }
    if (this.heroes && tavern)for (const {kind,tick} of tavernSchedule)if(frame.tick>=tick)this.offer(kind)
    // Software paths skip the loading curtain's GPU stage. Do not lose
    // asset prefetch there, even if the first visible action is an autocast.
    if(frame.tick>0 && !this.compile)this.decodeOnly=true
    this.schedule()
  }
  async stage(keys,holder,upload,ids) {
    const release=await this.meshes.warmup(meshKeys(keys),holder,upload)
    let clean
    try {
      clean=await this.particles.warmup(keys,holder,upload)
      this.beams.warmup(holder,upload)
      this.pkb.warm(pkbKeys(ids),holder,upload)
    } catch (error) {release?.();throw error}
    return ()=>{release?.();clean?.()}
  }
  async warmup(holder,compile,upload,camera) {
    if (!this.opening || this.disposed)return
    const generation=this.generation
    await this.opening
    if(this.disposed || this.generation!==generation)return
    this.camera=camera
    const keys=[...new Set(this.initial.flatMap(keysFor))]
    const release=await this.stage(keys,holder,upload,this.initial)
    return ()=>{
      release()
      if (this.disposed || this.generation!==generation)return
      this.compile=compile
      this.upload=upload
      this.schedule()
    }
  }
  async schedule() {
    if(!(this.compile||this.decodeOnly) || this.running || !this.queued.size || this.disposed)return
    this.running=true
    const generation=this.generation
    const alive=()=>!this.disposed && generation===this.generation
    try {
      while(alive() && this.queued.size) {
        await idle()
        if(!alive() || !this.queued.size)break
        const id=this.queued.values().next().value
        this.queued.delete(id)
        this.requested.add(id)
        const holder=new Group(),textures=new Set()
        let release
        try {
          await this.prepare([id])
          if (!alive())break
          if(!this.compile)continue
          release=await this.stage(keysFor(id),holder,t=>textures.add(t),[id])
          let count=0
          for(const tex of textures) {
            if (!(count++%2))await idle()
            if(!alive())break
            this.upload(tex)
          }
          if(alive() && holder.children.length)await this.compile(holder)
        } catch(error) {
          console.warn('技能后台预热未完成',id,error)
        } finally {release?.();holder.clear()}
      }
    } finally {
      this.running=false
      if(!alive() && !this.disposed)this.schedule()
    }
  }
  begin(time,bounds) {
    this.pkb.begin(this.camera,this.actors,time,bounds,this.enabled || this.ugc)
    this.meshes.begin(this.camera)
    this.particles.begin(this.camera)
    this.beams.begin(this.camera)
  }
  has(key){return this.enabled && (this.meshes.has(key) || this.particles.has(key))}
  render(key,p,dir,t,life,scale=1,seed=1) {
    if(t<0 || t>=life || !this.has(key))return false
    const mesh=this.meshes.render(key,p,dir,t,life,scale)
    const particles=this.particles.render(key,p,dir,t,life,scale,seed)
    return mesh || particles
  }
  finish(){
    this.pkb.finish()
    this.particles.finish()
    this.beams.finish()
  }
  reset(){
    this.generation++
    this.decodeOnly=false
    this.ugc=false
    this.enabled=false
    this.requested.clear()
    this.queued.clear()
    this.known.clear()
    this.initial=this.opening=this.compile=this.lastScan=this.upload=undefined
    this.pkb.reset()
    this.meshes.reset()
    this.particles.reset()
    this.beams.reset()
  }
  dispose(){
    this.disposed=true
    this.reset()
    this.pkb.dispose()
    this.meshes.dispose()
    this.particles.dispose()
    this.beams.dispose()
  }
}
