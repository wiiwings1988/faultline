import {isWc3Kind, WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {wcTrainedKind} from '../../units/sc2-terran.ts'
import type {Actor} from '../actor.ts'
import {adjustVitals, durability, wcEffect} from './battle.ts'
import type {HeroHost} from './hero-state.ts'

export function rangeBonus(a: Actor, tech: ReadonlySet<string>): number {
  return wcEffect(a,tech,'ratr') * .375
}

export function attackUpgrade(a: Actor, tech: ReadonlySet<string>): number {
  return wcEffect(a,tech,'ratx')
}

export function attackSpeedUpgrade(a: Actor, tech: ReadonlySet<string>): number {
  return wcEffect(a,tech,'rats')
}

export function moveUpgrade(a: Actor, tech: ReadonlySet<string>): number {
  if (!isWc3Kind(a.kind)) return 0
  const speed = WC3_UNIT_SPECS[a.kind].speed
  return speed ? wcEffect(a,tech,'rmvx') * .375 / speed : 0
}

/** Derive from base stats so the result doesn't depend on whether a unit was
 * trained before or after the upgrade, or has switched forms multiple times. */
export function syncTraining(w: HeroHost, a: Actor): void {
  if (!isWc3Kind(a.kind) || a.hero || !a.ready || a.hp <= 0) return
  const tech = w.upgrades[a.team]
  if (!tech?.size) return
  const next = wcTrainedKind(a.kind,tech)
  if (next !== a.kind) {
    a.morphKind(next)
    adjustVitals(a,w.rules)
    w.updateSight(a)
  }
  const spec = WC3_UNIT_SPECS[a.kind]
  const hp = wcEffect(a,tech,'rhpx') + spec.hp * wcEffect(a,tech,'rhpo')
  const mana = wcEffect(a,tech,'rmnx')
  const hpLimit = Math.round((spec.hp + hp) * durability(a.kind,w.rules))
  if (hp && a.maxHp !== hpLimit) {
    const newHp = a.hp + hpLimit - a.maxHp
    a.maxHp = hpLimit
    a.hp = Math.min(hpLimit,Math.max(1,newHp))
  }
  const manaLimit = spec.energyMax + mana
  if (mana && a.maxEnergy !== manaLimit) {
    a.energy = Math.max(0,Math.min(manaLimit, a.energy + manaLimit - a.maxEnergy))
    a.maxEnergy = manaLimit
  }
}

export function casterRegen(a: Actor, tech: ReadonlySet<string>): number {
  return wcEffect(a,tech,'rmnr')
}
