import {detCos,detSin,hashMix,hashStr} from '../../units/det-math.ts'
import {isWc3Kind,WC3_ABILITIES,WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {CAST_EXTENTS,D,HZ,NEUTRAL_TEAM,type Kind,type Pos} from '../shared.ts'
import type {Talent} from './abilities.ts'
import {heroCue,isBiological,isSummoned,spawnPoint,temporaryUnit,type HeroHost} from './hero-state.ts'

type Corpse = Pos & {id:number,kind:Kind,team:number,created:number,until:number,angle?:number,artificial?:boolean}
// miscdata.txt: DecayTime followed by BoneDecayTime.
const decayTicks = (2 + 88) * HZ
const corpseSources = new Set<Kind>(['wc3_ugrv','wc3_umtw'])
const tauren = new Set<Kind>(['wc3_otau','wc3_ospw','wc3_ospm'])
const forbiddenDeaths = new Set(['remove','salvage','timeout','eat','disintegrate'])
const storesLimit = Number(WC3_ABILITIES.Sch2.levelStats[0].data.A)
const bodyPeriod = WC3_ABILITIES.Aexh.levelStats[0].durationSec * HZ

/** The ground, a corpse wagon and a spell are exclusive owners. A body is
 * taken only on a successful cast. Manufactured bodies cannot yield free troops. */
export class Corpses {
  private readonly w: HeroHost
  private readonly bodies: Corpse[] = []
  private readonly animated=new WeakSet<Actor>()
  private nextArtificialId = -1
  private readonly stores = new Map<number,Corpse[]>()
  private readonly nextBody = new Map<number,number>()
  private readonly vengeance = new Map<number,Actor[]>()

  constructor(w:HeroHost) { this.w = w }

  stored(a:Actor) { return this.stores.get(a.id)?.length ?? 0 }

  snapshot(team:number):Corpse[] {
    return this.bodies.filter(body=>body.until>this.w.tick && this.w.sees(team,body)).map(b=>({...b}))
  }

  actorAdded(a:Actor) {
    if (corpseSources.has(a.kind)) this.nextBody.set(a.id,this.w.tick + bodyPeriod)
  }

  onDeath(a:Actor) {
    if(this.animated.delete(a))heroCue(this.w,a,'AUan',a,'expire',1)
    this.nextBody.delete(a.id)
    for (const spirit of this.vengeance.get(a.id) ?? []) {
      if (spirit.hp <= 0) continue
      spirit.fatalDeathType = 'remove'
      spirit.noKillCredit = true
      spirit.hp = 0
    }
    this.vengeance.delete(a.id)
    this.unload(a)
    // Web changes which weapons can hit a flyer, not its corpse type.
    const raisable = isWc3Kind(a.kind) ? !!(WC3_UNIT_SPECS[a.kind].deathFlags & 1) :
      isBiological(a) && !a.flying && !this.w.spawnsFlying(a.kind,a.team)
    if (a.team === NEUTRAL_TEAM || a.hero || isSummoned(a) || a.resource || a.noKillCredit || a.garrisonId!==undefined ||
        D[a.kind].building || !raisable || a.kind === 'sc2_larva' || a.kind === 'sc2_egg' ||
        forbiddenDeaths.has(a.fatalDeathType)) return
    a.corpseUntil=this.w.tick + decayTicks
    this.bodies.push({id:a.id,x:a.x,y:a.y,kind:a.kind,team:a.team,created:this.w.tick,
      angle:a.angle,until:a.corpseUntil})
  }

  private drop(a:Actor,body:Corpse) {
    const r=D[a.kind].r+13
    // Spread the contents around the producer so a corpse can actually be
    // clicked. Reuse the same ID after storage, never duplicate the body.
    for (let i=0;i<8;i++) {
      const angle=(body.id+i)*2.3999632297
      const p={x:a.x+detCos(angle)*r,y:a.y+detSin(angle)*r}
      if (p.x<0 || p.y<0 || p.x>=this.w.nav.width || p.y>=this.w.nav.height) continue
      if (!this.w.nav.clear(p,p,[],3) || this.bodies.some(t=>distance(t,p)<15)) continue
      this.bodies.push({...body,...p,until:this.w.tick+decayTicks})
      return
    }
    this.bodies.push({...body,x:a.x,y:a.y,until:this.w.tick+decayTicks})
  }

  private take(body:Corpse) {
    const i = this.bodies.indexOf(body)
    if (i >= 0) this.bodies.splice(i,1)
  }

  nearest(a:Actor,at:Pos,radius:number,spell?:string):Corpse | undefined {
    let nearest:Corpse | undefined
    let best = radius
    for (const body of this.bodies) {
      if (body.until <= this.w.tick || distance(body,at) > best) continue
      if (spell === 'AHre' && (body.artificial || !this.w.isAlly(a.team,body.team))) continue
      if (spell === 'Aast' && (body.artificial || !this.w.isAlly(a.team,body.team) || !tauren.has(body.kind))) continue
      if (spell === 'AHre' || spell === 'Aast') {
        const {pop,cap}=this.w.population(body.team)
        if (this.w.defeatedTeams.has(body.team) || pop + D[body.kind].pop > cap) continue
      }
      if (!this.w.sees(a.team,body)) continue
      nearest = body
      best = distance(body,at)
    }
    return nearest
  }

  consume(a:Actor,radius:number) {
    const body = this.nearest(a,a,radius)
    if (!body || a.hp >= a.maxHp) return false
    this.take(body)
    return true
  }

  store(a:Actor,radius:number) {
    const body = this.nearest(a,a,radius)
    const stored = this.stores.get(a.id) ?? []
    if (!body || stored.length >= storesLimit) return false
    this.take(body)
    stored.push(body)
    this.stores.set(a.id,stored)
    return true
  }

  unload(a:Actor) {
    for (const body of this.stores.get(a.id) ?? []) this.drop(a,body)
    this.stores.delete(a.id)
  }

  raiseSkeletons(a:Actor, at:Pos):boolean {
    const body = this.nearest(a,at,CAST_EXTENTS.Arai.corpse)
    const tech = this.w.upgrades[a.team]
    const seconds = 45 + (tech.has('Rusl') || tech.has('Rusm') ? 20 : 0)
    if (!body) return false
    const unit=temporaryUnit(this.w,'wc3_uske',a.team,body,seconds)
    if (!unit) return false
    heroCue(this.w,a,'Arai',unit,'spawn',1.4)
    this.take(body)
    temporaryUnit(this.w,tech.has('Rusm') ? 'wc3_uskm' : 'wc3_uske',a.team,body,seconds)
    return true
  }

  beetleCapacity(a:Actor,t:Talent) {
    const count = this.w.actorsForTeam(a.team).filter(b => b.kind.startsWith('wc3_ucs') && b.hp > 0).length
    return Math.min(t.power,Number(t.record?.data.E ?? 6)-count)
  }

  hasVengeanceSlot(a:Actor,t:Talent):boolean {
    return (this.vengeance.get(a.id)?.filter(spirit=>spirit.hp>0).length ?? 0) < Number(t.record?.data.E)
  }

  private beetles(a:Actor,at:Pos,t:Talent) {
    const body = this.nearest(a,at,t.radius)
    const kind = 'wc3_' + t.summon
    if (!body || !isWc3Kind(kind)) return false
    const max = this.beetleCapacity(a,t)
    if (max < 1) return false
    for (let i=0;i<max;i++) {
      const p = spawnPoint(this.w,kind,body)
      if (!p) return i>0
      if (!i) this.take(body)
      const beetle = this.w.add(kind,a.team,p)
      this.w.emit('ready',beetle)
    }
    return true
  }

  resurrect(a:Actor,at:Pos,id:string,t:Talent) {
    if (id === 'Arai') return this.raiseSkeletons(a,at)
    if (id === 'AUcb') return this.beetles(a,at,t)
    let count = 0
    for (let i=0;i<t.power;i++) {
      const body = this.nearest(a,at,t.radius,id)
      if (!body) break
      const kind = id === 'Avng' ? 'wc3_even' : body.kind === 'wc3_hmil' ? 'wc3_hpea' :
        body.kind === 'wc3_ucrm' ? 'wc3_ucry' : body.kind
      const spirits = this.vengeance.get(a.id)?.filter(s=>s.hp>0) ?? []
      if (id === 'Avng' && spirits.length>=Number(t.record?.data.E)) break
      if (t.effect === 'recover') {
        const {pop,cap} = this.w.population(body.team)
        if (pop + D[kind].pop > cap || this.w.defeatedTeams.has(body.team)) break
        const p = spawnPoint(this.w,kind,body)
        if (!p) break
        const unit = this.w.add(kind,body.team,p)
        this.w.emit('ready',unit)
        if (id==='AHre'||id==='Aast') heroCue(this.w,a,id,unit,'spawn',1.6)
      } else {
        const unit = temporaryUnit(this.w,kind,a.team,body,t.seconds)
        if (!unit) break
        if (id === 'AUan' || id === 'Avng') unit.invulnerable = true
        if (id==='Avng') heroCue(this.w,a,id,unit,'spawn',1.2)
        if (id==='AUan') {
          this.animated.add(unit)
          heroCue(this.w,a,id,unit,'spawn',2.34)
        }
        if (id === 'Avng') this.vengeance.set(a.id,[...spirits,unit])
      }
      count++
      this.take(body)
    }
    return count > 0
  }

  step() {
    const tick = this.w.tick
    for (const [id,next] of this.nextBody) {
      const a = this.w.findAny(id)
      if (!a || !a.ready || (a.kind === 'wc3_umtw' && !this.w.upgrades[a.team].has('Ruex'))) {
        this.nextBody.set(id,tick + bodyPeriod)
        continue
      }
      if (next > tick) continue
      this.nextBody.set(id,tick + bodyPeriod)
      const body:Corpse = {id:this.nextArtificialId,x:a.x,y:a.y,kind:'wc3_ugho',team:a.team,
        created:tick,until:tick+decayTicks,artificial:true}
      if (a.kind === 'wc3_umtw') {
        const stored = this.stores.get(a.id) ?? []
        if (stored.length >= storesLimit) continue
        stored.push(body)
        this.stores.set(a.id,stored)
      } else {
        if (this.bodies.filter(c=>c.until>tick && distance(c,a)<145).length>=5) continue
        this.drop(a,body)
      }
      this.nextArtificialId--
    }
    if (tick % HZ === 0) {
      for (let i=this.bodies.length-1;i>=0;i--) if (this.bodies[i].until<=tick) this.bodies.splice(i,1)
    }
  }

  stateHash(h:number) {
    h=hashMix(h,this.nextArtificialId)
    for (const [id,spirits] of this.vengeance) {
      h = hashMix(h,id)
      for (const spirit of spirits) h = hashMix(h,spirit.id)
    }
    for (const [id,next] of this.nextBody) h = hashMix(hashMix(h,id),next)
    for (const body of this.bodies) {
      h = hashMix(hashMix(hashStr(h,body.kind),body.until),body.team)
      h = hashMix(hashMix(h,body.id),body.created)
      h = hashMix(hashMix(h,Math.round(body.x * 16)),Math.round(body.y * 16))
    }
    for (const [id,bodies] of this.stores) {
      h = hashMix(h,id)
      for (const body of bodies) h = hashMix(hashMix(hashStr(h,body.kind),body.team),body.id)
    }
    return h
  }
}
