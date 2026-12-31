import {recordImpact} from './combat-impact.ts'
import {ruleAbilityScale} from './battle.ts'
import {hashMix, hashStr} from '../../units/det-math.ts'
import {WC3_ABILITIES} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'
import {D, HZ, type Pos} from '../shared.ts'
import {distance} from '../path.ts'
import type {Sc2WorldHost} from '../sc2-data/state.ts'
import {isBiological, isUndead, type HeroHost} from './hero-state.ts'
import {availableTarget} from './combat-weapons.ts'

type Disease = 'Bapl'
type Poison = 'Aven' | 'Aspo' | 'ACvs'
type Burn = 'Aliq'
type Affliction = {id:Disease|Poison|Burn, source:Actor, target:Actor, next:number, ends:number, amount:number}
type GroundEffect = {id:'Abof'|'Apts', source:Actor, center:Pos, next:number, ends:number}
type Host = Sc2WorldHost<Actor> & Pick<HeroHost,'emitSpell'> & {heroes:{creditHit(a:Actor,t:Actor):void}}

/** Use one clock per debuff and victim. Re-entering a cloud or receiving a
 * second poisoned spear refreshes its lifetime without restarting its pulse. */
export class CombatPassives {
  private readonly world:Host
  private readonly effects = new Map<string,Affliction>()
  private readonly fields:GroundEffect[] = []

  constructor(world:Host) { this.world = world }

  private mark(id:Affliction['id'], source:Actor, target:Actor, seconds:number, amount:number) {
    const key = target.id + id
    const ends = this.world.tick + Math.round(seconds * HZ)
    const old = this.effects.get(key)
    if (old) {
      old.ends = ends
      old.source = source
    } else {
      this.effects.set(key,{id,source,target,ends,next:this.world.tick + HZ,amount})
      if(id!=='Bapl')this.world.emitSpell(source,id,target,.46,D[target.kind].r,target,'hit',target)
    }
  }

  strike(source:Actor,target:Actor) {
    const tech = this.world.upgrades[source.team]
    const id = source.kind === 'wc3_nmrm' ? 'ACvs' : source.kind === 'wc3_owyv' && tech.has('Rovs') ? 'Aven' : source.kind === 'wc3_edry' ? 'Aspo'
      : source.kind === 'wc3_otbr' && tech.has('Rolf') ? 'Aliq' : undefined
    if (!id || (id === 'Aliq' ? !D[target.kind].building : !isBiological(target) || D[target.kind].building)) return
    const stats = WC3_ABILITIES[id].levelStats[0]
    this.mark(id,source,target,target.hero ? stats.heroDurationSec : stats.durationSec,Number(stats.data.A))
  }

  ground(source:Actor,at:Pos) {
    const w = this.world
    const tech = w.upgrades[source.team]
    const id = source.kind === 'wc3_ocat' && tech.has('Robf') ? 'Abof' :
      source.kind === 'wc3_umtw' && tech.has('Rupc') ? 'Apts' : undefined
    if (!id) return
    const data = WC3_ABILITIES[id].levelStats[0]
    const ends = w.tick + Math.round(data.durationSec * HZ)
    this.fields.push({id,source,center:{x:at.x,y:at.y},next:w.tick + (id === 'Abof' ? Math.round(Number(data.data.B) * HZ) : HZ),ends})
    if (id === 'Apts') this.infect(source,at,'Aap2')
    // A visible impact owns these stationary visuals. Never send the
    // distant attacker's location as a second particle origin.
    const radius=(id==='Apts' ? WC3_ABILITIES.Aap2.levelStats[0].area : data.area)*.375
    w.emitSpell(source,id,at,(ends-w.tick)/HZ,radius,undefined,'hit',at)
  }

  private damage(source:Actor,target:Actor,amount:number,fire:boolean) {
    if (!availableTarget(target) || target.damage >= target.hp + target.shields) return
    const scaled = amount * ruleAbilityScale(true, this.world.rules)
    const before = target.damage
    const cause = fire ? 'fire' : 'impact'
    target.accumulateDamage(scaled,cause)
    if (recordImpact(this.world,source,target,before,cause,fire?'fire':'normal',fire?undefined:'poison') &&
        this.world.isEnemy(source.team,target.team)) this.world.heroes.creditHit(source,target)
  }

  private infect(source:Actor,center:Pos,id:'Aap1'|'Aap2') {
    const {area,data} = WC3_ABILITIES[id].levelStats[0]
    for (const target of this.world.actors) {
      if (target.flying || !availableTarget(target) || !this.world.isEnemy(source.team,target.team) ||
          !isBiological(target) || isUndead(target) || D[target.kind].building || distance(center,target) > area * .375) continue
      this.mark('Bapl',source,target,Number(data.A),Number(data.B))
    }
  }

  step():void {
    const w = this.world
    if (!w.rules) return
    if (w.tick % HZ === 0) for (const a of w.actors) {
      if (a.kind === 'wc3_uabo' && a.ready && !a.hidden && a.garrisonId === undefined && w.upgrades[a.team].has('Rupc')) {
        this.infect(a,a,'Aap1')
      }
    }
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i]
      if (f.ends < w.tick) { this.fields.splice(i,1); continue }
      if (f.next > w.tick) continue
      if (f.id === 'Apts') {
        this.infect(f.source,f.center,'Aap2')
        f.next += HZ
      } else {
        const {area,data} = WC3_ABILITIES.Abof.levelStats[0]
        for (const t of w.actors) {
          if (!t.flying && availableTarget(t) && distance(t,f.center) <= area * .375) {
            const before=t.damage
            this.damage(f.source,t,Number(data.A),true)
            if(t.damage>before)w.emitSpell(f.source,'Abof',t,.72,0,t,'hit',t,undefined,undefined,false,{spellArt:'recipient'})
          }
        }
        f.next += Math.round(Number(data.B) * HZ)
      }
    }
    for (const [key,d] of this.effects) {
      if (d.target.hp <= 0 || d.ends < w.tick) { this.effects.delete(key); continue }
      if (d.next <= w.tick) {
        const before=d.target.damage
        this.damage(d.source,d.target,d.amount,d.id === 'Aliq')
        if(d.target.damage>before){
          const id=d.id==='Bapl' ? (d.source.kind==='wc3_uabo'?'Aap1':'Aap2') : d.id
          w.emitSpell(d.source,id,d.target,1,0,d.target,'hit',d.target,undefined,undefined,false,{spellArt:'recipient'})
        }
        d.next += HZ
      }
    }
  }

  stateHash(h:number):number {
    for (const f of this.fields) {
      h = hashMix(hashMix(hashMix(hashStr(h,f.id),f.source.id),f.next),f.ends)
      h = hashMix(hashMix(h,Math.round(f.center.x * 64)),Math.round(f.center.y * 64))
    }
    for (const [key,d] of this.effects) {
      h = hashMix(hashMix(hashMix(hashStr(h,key),d.source.id),d.next),d.ends)
    }
    return h
  }
}
