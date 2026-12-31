// PLACEHOLDER_WC3. The field, command room and portrait use different packs.
// Initial preparation only uses public factions. Later skills use the
// viewer's own menu, without inspecting anyone else's choices or orders.
import {Group} from 'three'
import {D} from '../../../domain/shared.ts'
import {WC3_ROSTERS,WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'
import {applyTacticalGroundDepthBias} from '../../stage/selection-rings.mjs'
import {wc3ModelPacks} from './assets.ts'
import {FieldInsignia} from './insignia.mjs'
import {hexForm,openingSpellRigs} from '../../stage/wc3-effects/hero-spell-rigs.mjs'
import {firstTroop,UnitWarmupPlan,usesCloak} from './unit-warmup-plan.mjs'

function openingTeams(frame,visualTeam,packs) {
  const result=new Map()
  if (frame.campaign?.missionId?.startsWith('wc3_ugc:')) return result
  function add(race,team) {
    const heroes=frame.rules==='starcraft' ? [] : WC3_ROSTERS[race]?.heroes ?? []
    for (const kind of [...heroes,firstTroop[race]]) {
      if (!kind || !packs[kind]) continue
      if (!result.has(kind)) result.set(kind,new Set())
      result.get(kind).add(team)
    }
  }
  add(frame.playerRace,0)
  if (!frame.players?.length) add(frame.aiRace,1)
  for (const player of frame.players ?? []) add(player.race,visualTeam(player))
  return result
}

const slot=(kind,team)=>kind+':'+team
const textureSlots=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap']
function idleSlice(run) {
  if (globalThis.requestIdleCallback) globalThis.requestIdleCallback(run,{timeout:180})
  else setTimeout(run,16)
}

// Wind Walk, Shadowmeld and burrow use a separate translucent variant.
// Compile it without ever putting the live actor in stealth.
function cloakMaterials(factory,body,team,holder) {
  for (let i=0;i<body.sources?.length;i++) {
    const mesh=body.meshes[i].clone(false)
    mesh.material=factory.material(body.sources[i],team,false,'cloaked',body.batchEligible)
    mesh.visible=true
    mesh.castShadow=mesh.frustumCulled=false
    holder.add(mesh)
  }
}

// Compile with the loading pass. Each kind/team gets a distinct skeleton,
// while the underlying GLB and immutable action plans remain factory-owned.
export class HeroWarmup {
  idle=new Map()
  staged=new Set()
  insignias=new Map()
  queued=new Map()
  requested=new Set()
  textures=new WeakSet()
  disposed=false

  constructor(packs=wc3ModelPacks) {
    this.packs=packs
    this.plan=new UnitWarmupPlan(packs)
  }

  prepareEffects(frame,models) {
    if (this.disposed) return
    this.effects=models
    const byKind=openingTeams(frame,p=>p.team,this.packs)
    if (byKind.size) models.prepare(Array.from(byKind.keys(),kind=>({kind})))
  }

  async #stageKind(factory,kind,teams,holder,staged,signs) {
    if (this.disposed || factory.disposed) return
    if (!teams.some(team=>!this.staged.has(slot(kind,team)))) return
    try {
      if (!await factory.load(kind)) return
    } catch (error) {
      console.warn('战场模型预载失败，保留按需加载',kind,error)
      return
    }
    for (const team of teams) {
      const key=slot(kind,team)
      if (factory.disposed || this.disposed || this.staged.has(key)) continue
      this.staged.add(key)
      let body
      const flags=[]
      try {
        const spec=WC3_UNIT_SPECS[kind]
        body=factory.create(kind,team,{kind,team,started:true,build:1,hero:spec.hero,flying:spec.flying})
        // Exclude staging objects from live crowd batches and casualty scans.
        factory.liveBodies.delete(body)
        await body.ready
        if (!body.rig || factory.disposed || this.disposed) {
          body.dispose()
          this.staged.delete(key)
          continue
        }
        for (const [name,clip] of body.clips) {
          if (/^(stand|walk|attack|spell|channel|morph|birth)\b/.test(name)) body.mixer.clipAction(clip)
        }
        body.root.traverse(node=>{
          if (!node.isMesh) return
          flags.push([node,node.visible,node.frustumCulled])
          node.visible=true
          node.frustumCulled=false
        })
        body.root.updateMatrixWorld(true)
        if (usesCloak(kind)) cloakMaterials(factory,body,team,holder)
        if (spec.hero && kind!=='wc3_Edmm' && kind!=='wc3_Nrob' && !signs.has(kind) && !this.insignias.has(kind)) {
          const sign=new FieldInsignia(holder,D[kind],D[kind].r,applyTacticalGroundDepthBias)
          sign.mesh.frustumCulled=false
          sign.mesh.material.opacity=.82
          signs.set(kind,sign)
        }
        holder.add(body.root)
        staged.push({key,body,flags})
      } catch (error) {
        this.staged.delete(key)
        body?.dispose()
        console.warn('战场模型预热未完成，保留按需装配',kind,error)
      }
    }
  }

  async stage(factory,frame,holder,visualTeam,compile,upload) {
    if (this.disposed || factory.disposed) return
    const byKind=openingTeams(frame,visualTeam,this.packs)
    // A starting Ghoul or other live troop is already in the opening draw.
    // Keep any other visual team's variant independent.
    for (const body of factory.liveBodies) {
      if (!body.entity?.ugcModel && body.rig && !body.spec?.hero) byKind.get(body.kind)?.delete(body.team)
    }
    for (const [kind,teams] of openingSpellRigs(byKind,this.packs)) byKind.set(kind,teams)
    if (compile && !frame.campaign?.missionId?.startsWith('wc3_ugc:')) {
      this.compile=compile
      this.upload=upload
      this.visualTeam=visualTeam
    }
    return this.#stageRigs(factory,byKind,holder)
  }

  async #stageRigs(factory,byKind,holder) {
    const entries=Array.from(byKind,([kind,teams])=>[kind,[...teams]])
    const staged=[],signs=new Map()
    // Limit concurrent decompression, parsing and image decoding. A mirror
    // match with several seats still needs just one source GLB per hero.
    for (let i=0;i<entries.length;i+=2) {
      await Promise.all(entries.slice(i,i+2).map(([kind,teams])=>
        this.#stageKind(factory,kind,teams,holder,staged,signs)))
      if (factory.disposed || this.disposed) break
    }
    if (!staged.length && !signs.size) return
    return success=>{
      const keep=success && !this.disposed && !factory.disposed
      for (const [kind,sign] of signs) {
        sign.mesh.removeFromParent()
        sign.mesh.frustumCulled=true
        if (keep && !this.insignias.has(kind)) this.insignias.set(kind,sign)
        else sign.dispose()
      }
      for (const {key,body,flags} of staged) {
        body.root.removeFromParent()
        for (const [mesh,visible,culled] of flags) {
          mesh.visible=visible
          mesh.frustumCulled=culled
        }
        if (keep) this.idle.set(key,body)
        else {
          this.staged.delete(key)
          body.dispose()
        }
      }
    }
  }

  #request=(kind,team,priority,effectsOnly=false)=>{
    if (!this.packs[kind] || !WC3_UNIT_SPECS[kind] || WC3_UNIT_SPECS[kind].building) return
    const key=slot(kind,team)
    const pending=this.queued.get(key)
    if (pending) {
      pending.priority=Math.min(pending.priority,priority)
      if (effectsOnly) pending.effectsOnly=true
      return
    }
    if (this.requested.has(key) || this.staged.has(key) || (!effectsOnly && this.plan.seen.has(key))) return
    if (effectsOnly && !this.effects?.needsWarmup?.(kind)) return
    this.requested.add(key)
    this.queued.set(key,{key,kind,team,priority,effectsOnly})
  }

  prepareLearnable(factory,frame) {
    if (!this.compile || this.disposed || factory.disposed ||
        frame.campaign?.missionId?.startsWith('wc3_ugc:') || this.menuTick===frame.tick) return
    this.menuTick=frame.tick
    this.plan.observe(frame,this.visualTeam,this.#request)
    if (this.queued.size && !this.scheduled) this.#schedule(factory)
  }

  async #uploadMaps(holder) {
    if (!this.upload) return
    const maps=[]
    holder.traverse(node=>{
      if (!node.isMesh) return
      for (const key of textureSlots) {
        const tex=node.material?.[key]
        if (!tex?.image || this.textures.has(tex)) continue
        this.textures.add(tex)
        maps.push(tex)
      }
    })
    // No synchronous offscreen render while the match is running. Bound
    // texture uploads to two per opportunity, including shared ORM maps.
    for (let i=0;i<maps.length;i+=2) {
      await new Promise(idleSlice)
      if (this.disposed) return
      this.upload(maps[i])
      if (i+1<maps.length) this.upload(maps[i+1])
    }
  }

  #schedule(factory) {
    this.scheduled=true
    const run=async()=>{
      if (this.disposed || factory.disposed) return
      let next
      for (const candidate of this.queued.values()) {
        if (!next || candidate.priority<next.priority) next=candidate
      }
      if (!next) {this.scheduled=false;return}
      const {key,kind,team,effectsOnly}=next
      this.queued.delete(key)
      const holder=new Group()
      let release,completed=false
      try {
        if (!effectsOnly) release=await this.#stageRigs(factory,new Map([[kind,[team]]]),holder)
        if (this.disposed || factory.disposed) return
        const effects=await this.effects?.stageKind?.(kind,holder)
        if ((release || effects?.length) && !this.disposed && !factory.disposed) {
          await this.#uploadMaps(holder)
          if (this.disposed || factory.disposed) return
          await this.compile(holder)
          for (const entry of effects ?? []) entry.warmed=true
          completed=true
        }
      } catch (error) {
        console.warn('兵种及技能预热失败，保留按需加载',kind,error)
      } finally {
        release?.(completed)
        holder.clear()
        this.scheduled=false
        if (this.queued.size && !this.disposed && !factory.disposed) this.#schedule(factory)
      }
    }
    idleSlice(run)
  }

  takeInsignia(entity,parent) {
    if (entity.ugcModel || entity.camp || entity.heroView?.polymorph) return
    const sign=this.insignias.get(entity.kind)
    if (!sign) return
    this.insignias.delete(entity.kind)
    parent.add(sign.mesh)
    return sign
  }

  take(kind,team,entity) {
    if (this.disposed || !this.idle.size || entity.ugcModel || entity.camp) return
    if (hexForm(kind) ? entity.heroView?.polymorph!==kind :
        entity.kind!==kind || entity.heroView?.polymorph) return
    const key=slot(kind,team)
    const body=this.idle.get(key)
    if (!body || body.factory.disposed) return
    this.idle.delete(key)
    body.entity=entity
    body.factory.liveBodies.add(body)
    return body
  }

  dispose() {
    this.disposed=true
    this.queued.clear()
    this.requested.clear()
    this.compile=null
    this.upload=null
    this.effects=null
    this.visualTeam=null
    for (const sign of this.insignias.values()) sign.dispose()
    this.insignias.clear()
    for (const body of this.idle.values()) body.dispose()
    this.idle.clear()
    this.staged.clear()
  }
}
