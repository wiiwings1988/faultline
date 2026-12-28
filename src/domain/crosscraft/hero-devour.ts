import {WC3_ABILITIES,isWc3Kind,WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {hashMix} from '../../units/det-math.ts'
import {D,HZ} from '../shared.ts'
import type {Actor} from '../actor.ts'
import {recordImpact} from './combat-impact.ts'
import {ruleAbilityScale} from './battle.ts'
import {isBiological,isMassive,isPresent,spawnPoint,type HeroHost} from './hero-state.ts'

const digestion = WC3_ABILITIES.Advc.levelStats[0].data
const maxLevel = Number(WC3_ABILITIES.Adev.levelStats[0].data.A)
const biteDamage = Number(digestion.C)
const cooldown = Number(digestion.B) * HZ

/** Swallowed units remain on the original owner's roster and consume supply.
 * Keep them out of transport cargo, which dies automatically with the hull. */
export class Devour {
  private readonly meals = new Map<number,{carrier:Actor,prey:Actor,next:number}>()
  private readonly w:HeroHost

  constructor(w:HeroHost) { this.w = w }

  active(actor:Actor) { return this.meals.has(actor.id) }

  swallow(carrier:Actor,prey:Actor):boolean {
    if (this.active(carrier) || !isPresent(prey) || prey.flying || prey.hero || isMassive(prey) ||
        !isBiological(prey) || prey.invulnerable || prey.godMode || prey.morphTarget || prey.cargoIds.length ||
        prey.uncommandable || prey.factory || D[prey.kind].building ||
        (isWc3Kind(prey.kind) ? WC3_UNIT_SPECS[prey.kind].level : D[prey.kind].pop) > maxLevel ||
        (prey.camp?.tier ?? 0) >= 3 || prey.order?.action === 'build' || this.active(prey)) return false
    prey.finish(true)
    prey.garrisonId = carrier.id
    prey.moving = false
    this.meals.set(carrier.id,{carrier,prey,next:this.w.tick + HZ})
    return true
  }

  release(actor:Actor) {
    const meal = this.meals.get(actor.id)
    if (!meal) return
    this.meals.delete(actor.id)
    const {prey} = meal
    if (prey.garrisonId !== actor.id || prey.hp <= 0) return
    const at = spawnPoint(this.w,prey.kind,actor) ?? {x:actor.x,y:actor.y}
    this.w.nav.constrain(at,D[prey.kind].r)
    prey.x = at.x
    prey.y = at.y
    prey.garrisonId = undefined
    prey.finish(true)
  }

  step(hit:(caster:Actor,victim:Actor)=>void) {
    for (const [id,meal] of this.meals) {
      const {carrier,prey} = meal
      if (carrier.hp <= 0 || !this.w.isEnemy(carrier.team,prey.team)) {
        this.release(carrier)
        continue
      }
      if (prey.hp <= 0 || prey.garrisonId !== id) {
        this.meals.delete(id)
        carrier.abilityCds.set('hero:cast:Adev',cooldown)
        continue
      }
      prey.x = carrier.x
      prey.y = carrier.y
      if (this.w.tick < meal.next || carrier.paused || carrier.garrisonId !== undefined) continue
      meal.next = this.w.tick + HZ
      const before = prey.damage
      prey.accumulateDamage(biteDamage * ruleAbilityScale(true, this.w.rules),'impact','eat')
      if (recordImpact(this.w,carrier,prey,before,'impact','eat',undefined,false)) hit(carrier,prey)
      if (prey.damage >= prey.hp + prey.shields) {
        this.meals.delete(id)
        carrier.abilityCds.set('hero:cast:Adev',cooldown)
      }
    }
  }

  stateHash(h:number) {
    for (const {carrier,prey,next} of this.meals.values()) {
      h = hashMix(hashMix(hashMix(h,carrier.id),prey.id),next)
    }
    return h
  }
}
