import {WC3_ABILITIES,isWc3Kind} from '../../units/wc3-catalog.ts'
import {hashMix} from '../../units/det-math.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {D,HZ,type Kind} from '../shared.ts'
import {heroCue,isPresent,temporaryUnit,spawnPoint,type HeroHost} from './hero-state.ts'
import {ruleAbilityScale} from './battle.ts'

interface Split {
  hero:Actor
  spirits:Actor[]
  until:number
}

interface Factory {
  building:Actor
  clockwork:Kind
  next:number
  period:number
  lifetime:number
}

type SpawnHit = (source:Actor,target:Actor,damage:number,id:string)=>void

/** Timers start at cast time, independent of global time, render frames and
 * other summons. The original hero stays on its owner's population ledger. */
export class HeroSummons {
  private readonly splitHeroes = new Map<number,Split>()
  private readonly factories = new Map<number,Factory>()
  private readonly lava = new Map<number,{hits:number,generation:number}>()
  private readonly w:HeroHost
  private readonly damage:SpawnHit

  constructor(w:HeroHost,damage:SpawnHit) {
    this.w = w
    this.damage = damage
  }

  split(hero:Actor,seconds:number):boolean {
    if (this.splitHeroes.has(hero.id) || hero.hidden || hero.garrisonId !== undefined) return false
    const spirits:Actor[] = []
    const kinds = ['wc3_npn1','wc3_npn2','wc3_npn3'] as const
    // Retire spirits here, on the same tick as recombination. The scheduler
    // would otherwise remove the last surviving spirit before we can check it.
    for (const kind of kinds) {
      const spirit = temporaryUnit(this.w,kind,hero.team,hero,seconds + 1)
      if (!spirit) {
        for (const unit of spirits) this.retire(unit)
        return false
      }
      spirits.push(spirit)
    }
    spirits.forEach((unit,i)=>heroCue(this.w,hero,'ANef',unit,'spawn',.75,hero,i))
    hero.finish(true)
    hero.hidden = true
    hero.invulnerable = true
    hero.uncommandable = true
    this.splitHeroes.set(hero.id,{hero,spirits,until:this.w.tick + seconds * HZ})
    return true
  }

  private retire(unit:Actor) {
    unit.fatalDeathType = 'remove'
    unit.noKillCredit = true
    unit.hp = 0
  }

  private rejoin(split:Split,survivor?:Actor) {
    const {hero,spirits} = split
    this.splitHeroes.delete(hero.id)
    hero.hidden = hero.uncommandable = hero.invulnerable = false
    const location = survivor ?? spirits[0]
    for (const spirit of spirits) if (spirit.hp > 0) this.retire(spirit)
    const at = spawnPoint(this.w,hero.kind,location) ?? location
    hero.x = at.x
    hero.y = at.y
    this.w.nav.constrain(hero,D[hero.kind].r)
    if (survivor) this.w.emitSpell(hero,'ANef',hero,0,0,undefined,'end')
    else hero.accumulateDamage(hero.hp+hero.shields+hero.barrierHp,'impact','normal',true)
  }

  addFactory(building:Actor,rank:number,engineering:number) {
    const key = engineering ? 'ANs' + engineering : 'ANsy'
    const spec = WC3_ABILITIES[key].levelStats[rank-1].data
    const kind = 'wc3_' + spec.B
    if (!isWc3Kind(kind)) return
    const period = Math.round(Number(spec.A)*HZ)
    this.factories.set(building.id,{
      building,clockwork:kind,period,next:this.w.tick + period,lifetime:Number(spec.C),
    })
  }

  lavaStrike(a:Actor) {
    if (!a.kind.startsWith('wc3_nlv') || !isPresent(a) || a.timedLifeTicks<=0) return
    const mark = this.lava.get(a.id) ?? {hits:0,generation:0}
    this.lava.set(a.id,mark)
    const row = WC3_ABILITIES.ANlm.levelStats[Number(a.kind.at(-1))-1].data
    if (mark.generation >= Number(row.F) || ++mark.hits < Number(row.C)) return
    const child = temporaryUnit(this.w,a.kind,a.team,a,a.timedLifeTicks/HZ)
    if (!child) return
    mark.generation++
    mark.hits = 0
    this.lava.set(child.id,{...mark})
    a.hp = a.maxHp
    this.w.emitSpell(a,'ANlm',child,.5,0,child,'hit')
  }

  onDeath(a:Actor) {
    this.factories.delete(a.id)
    this.lava.delete(a.id)
    const split = this.splitHeroes.get(a.id)
    if (split) {
      for (const spirit of split.spirits) if (spirit.hp > 0) this.retire(spirit)
      this.splitHeroes.delete(a.id)
    }
    if (a.fatalDeathType === 'remove') return
    if (a.kind === 'wc3_ncgb' || a.kind === 'wc3_ncg1' || a.kind === 'wc3_ncg2') {
      const id = a.kind === 'wc3_ncgb' ? 'Asdg' : a.kind === 'wc3_ncg1' ? 'Asd2' : 'Asd3'
      const spec = WC3_ABILITIES[id].levelStats[0].data
      const blastScale = ruleAbilityScale(true, this.w.rules)
      for (const b of this.w.actors) {
        if (!isPresent(b) || b.flying || !this.w.isEnemy(a.team,b.team)) continue
        const d = distance(a,b)
        if (d <= Number(spec.C)*.375) this.damage(a,b,Number(d <= Number(spec.A)*.375 ? spec.B : spec.D) * blastScale,id)
      }
      this.w.emitSpell(a,id,a,.3,Number(spec.C)*.375,undefined,'hit')
    }
  }

  step() {
    for (const split of this.splitHeroes.values()) {
      const survivor = split.spirits.find(a=>isPresent(a) && a.team===split.hero.team)
      if (!survivor || this.w.tick >= split.until) this.rejoin(split,survivor)
    }
    for (const factory of this.factories.values()) {
      if (factory.next > this.w.tick) continue
      factory.next += factory.period
      const building = factory.building
      if (!isPresent(building) || building.timedLifeTicks <= 1) continue
      const unit = temporaryUnit(this.w,factory.clockwork,building.team,building,factory.lifetime)
      if (unit) this.w.emitSpell(building,'ANsy',unit,.25,0,unit,'hit')
    }
  }

  stateHash(h:number) {
    for (const split of this.splitHeroes.values()) {
      h = hashMix(hashMix(h,split.hero.id),split.until)
      for (const spirit of split.spirits) h = hashMix(h,spirit.id)
    }
    for (const {building,next} of this.factories.values()) h = hashMix(hashMix(h,building.id),next)
    for (const [id,mark] of this.lava) h = hashMix(hashMix(hashMix(h,id),mark.hits),mark.generation)
    return h
  }
}
