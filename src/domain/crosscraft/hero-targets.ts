import {WC3_ABILITIES, WC3_UNIT_SPECS, isWc3Kind} from '../../units/wc3-catalog.ts'
import {distance} from '../path.ts'
import type {Actor} from '../actor.ts'
import {D,matchesAbilityProfile,type Pos} from '../shared.ts'
import {isBiological,isPresent,type HeroHost} from './hero-state.ts'
import type {Talent} from './abilities.ts'

// A foe must be targetable at order time. A point spell, on the other hand,
// can cover a cloaked unit without treating it as a legal unit selection.
type SpellWorld = Pick<HeroHost,'rules'|'isEnemy'|'isAlly'|'sees'|'canTarget'> & {
  heroes: {magicAllowed(a:Actor):boolean,ethereal(a:Actor):boolean}
}
const enemyUnit = new Set(['snipe','lock_on','anti_armor_missile','yamato_cannon','abduct','feedback'])
const spellDamage = new Set(['psi_storm','feedback','abduct','fungal_growth','blinding_cloud'])
const aimed = new Set([...enemyUnit,'transfusion','kd8_charge','emp_round','corrosive_bile',
  'fungal_growth','blinding_cloud','psi_storm','purification_nova'])

export function inAbilityReach(a:Actor,id:string,range:number|undefined,point?:Pos,unit?:Actor) {
  if (!range || !aimed.has(id)) return true
  const target = unit ?? point
  return !!target && distance(a,target) <= range + D[a.kind].r + (unit ? D[unit.kind].r : 0)
}

export function scSpellTarget(w:SpellWorld,caster:Actor,id:string,b:Actor|undefined):boolean {
  const team = caster.team
  if (!enemyUnit.has(id) && id!=='transfusion' && id!=='repair_target') return true
  if (!b || !isPresent(b)) return false
  const ally = w.isAlly(team,b.team)
  if (!matchesAbilityProfile(caster,b,id,ally)) return false
  if (id==='transfusion' || id==='repair_target' || id==='abduct' && ally) return ally && w.sees(team,b)
  if (!w.isEnemy(team,b.team) || !w.canTarget(team,b)) return false
  if (spellDamage.has(id)) return w.heroes.magicAllowed(b)
  return !w.heroes.ethereal(b)
}

export function scAreaTarget(w:SpellWorld,team:number,id:string,b:Actor) {
  // Storm, Bile and Nova have always affected both armies. Other areas
  // ignore teammates, including a friendly seat with a different team ID.
  const both = id==='psi_storm' || id==='corrosive_bile' || id==='purification_nova'
  if (!w.rules) return b.team!==2 && (both || b.team!==team)
  if (!isPresent(b) || b.invulnerable || (!both && !w.isEnemy(team,b.team))) return false
  if (spellDamage.has(id)) return w.heroes.magicAllowed(b)
  return id==='emp_round' || !w.heroes.ethereal(b)
}

export function matchesSpell(caster:Actor,target:Actor,t:Talent) {
  const flags = t.record?.targets
  if (!flags?.length) return true
  if (flags.includes('notself') && caster === target) return false
  if (flags.includes('nonhero') && target.hero) return false
  if (flags.includes('nonancient') && isWc3Kind(target.kind) && WC3_UNIT_SPECS[target.kind].ancient) return false
  if (flags.includes('organic') && !isBiological(target)) return false
  if (flags.includes('player') && !flags.includes('ally') && !flags.includes('enemy') && caster.team !== target.team) return false
  if (D[target.kind].building) return flags.includes('structure')
  if (flags.includes('structure') && !flags.includes('air') && !flags.includes('ground')) return false
  if (flags.includes('nonsapper') && target.kind==='wc3_ngsp') return false
  if (target.flying && flags.includes('ground') && !flags.includes('air')) return false
  if (!target.flying && flags.includes('air') && !flags.includes('ground')) return false
  return true
}

// Combat-control time belongs to the affected unit, not the primary target
// or caster. Keep the local Warcraft table authoritative. StarCraft talents
// without a separate hero row use the mixed-match half-duration rule.
const reducedControl = new Set(['stun','snare','silence','slow','jump'])
export function spellDuration(t:Talent, target:Actor):number {
  if (!target.hero) return t.seconds
  if (t.record) return t.record.heroDurationSec || t.seconds
  return reducedControl.has(t.effect) ? t.seconds * .5 : t.seconds
}

/** Damage accumulates until Sim resolves the tick. Native plasma shields
 * absorb that accumulated amount before life. A second attacker gets only
 * the additional life loss beyond the previously pending hits. */
export function lifeLost(target:Actor, before:number, after=target.damage):number {
  const pending = (damage:number) => Math.min(target.hp,Math.max(0,damage-target.shields))
  return Math.max(0,pending(after) - pending(before))
}

export function abilityValue(id:string, rank:number, field:string): number {
  if (!rank) return 0
  return Number(WC3_ABILITIES[id]?.levelStats[rank - 1]?.data[field] ?? 0)
}

/** Return targets in travel order. Blade width is in map units. A widening
 * wave uses the near and far width from the selected ability level. */
export function waveTargets(caster:Actor, at:Pos, enemies:Actor[], t:Talent, id:string) {
  const length = distance(caster,at)
  if (!length || !t.record) return []
  const dx = (at.x - caster.x) / length
  const dy = (at.y - caster.y) / length
  const field = t.record.data
  const reach = Number(id === 'AUim' ? field.A : field.C) * .375
  const near = t.record.area * .375
  const far = id === 'AUim' ? near : Number(field.D) * .375
  const along = (p:Pos) => (p.x-caster.x) * dx + (p.y-caster.y) * dy
  return enemies.filter(unit => {
    const d = along(unit)
    if (d < 0 || d > reach + D[unit.kind].r) return false
    const width = near + (far - near) * Math.min(1,d / reach)
    return Math.abs((unit.x-caster.x)*dy - (unit.y-caster.y)*dx) <= width + D[unit.kind].r
  }).sort((a,b) => along(a) - along(b) || a.id - b.id)
}
