import {D, type Kind, type MatchRules} from '../shared.ts'
import {isSc2Kind, SC2_TERRAN_STATS} from '../../units/sc2-terran.ts'
import {isWc3Kind, WC3_ABILITIES, WC3_DEPENDENCIES, WC3_UNIT_SPECS, WC3_UPGRADES} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'

export {nightAt} from '../shared.ts'

const WC_TOWERS = new Set<Kind>(['wc3_hgtw', 'wc3_hctw', 'wc3_hatw', 'wc3_owtw', 'wc3_uzg1', 'wc3_uzg2', 'wc3_etrp'])
const SC_TOWERS = new Set<Kind>(['sc2_photon_cannon', 'sc2_spine_crawler', 'sc2_spore_crawler', 'sc2_missile_turret', 'sc2_auto_turret', 'sc2_bunker'])
const SC_MAGIC_ATTACKERS = new Set<Kind>(['sc2_archon', 'sc2_void_ray', 'sc2_oracle', 'sc2_sentry', 'sc2_mothership'])
const SC_SIEGE_ATTACKERS = new Set<Kind>(['sc2_siege_tank_sieged', 'sc2_liberator_ag', 'sc2_tempest', 'sc2_baneling'])
const SC_NORMAL_CANNONS = new Set<Kind>([
  'sc2_immortal', 'sc2_marauder', 'sc2_stalker', 'sc2_siege_tank', 'sc2_roach', 'sc2_colossus',
  'sc2_lurker', 'sc2_lurker_burrowed', 'sc2_thor', 'sc2_planetary_fortress',
  'sc2_photon_cannon', 'sc2_spine_crawler', 'firebat',
])
const WC_HEAVY_GIANTS = new Set<Kind>(['wc3_emtg', 'wc3_ufro', 'wc3_echm'])

// Host rule owns the TTK budget; only the visiting game's units and static
// defense towers rotate their HP/DPS aspect ratio onto the host's clock.
export function durability(kind:Kind, rules?:MatchRules):number {
  if (!rules || kind.startsWith('scx_') || kind === 'sc2_egg' || kind === 'sc2_larva') return 1
  if (WC_TOWERS.has(kind)) return rules === 'starcraft' ? .55 : 1
  if (SC_TOWERS.has(kind)) return rules === 'warcraft' ? 1.8 : 1
  if (D[kind].building) return 1
  if (isWc3Kind(kind)) {
    if (rules === 'warcraft' || WC3_UNIT_SPECS[kind].hero) return 1
    return WC3_UNIT_SPECS[kind].worker ? .22 : D[kind].range > 90 ? .26 : .28
  }
  if (rules === 'starcraft') return 1
  // Burrowing changes which weapon the lurker can fire, not its health pool.
  if (kind === 'sc2_lurker_burrowed') return durability('sc2_lurker',rules)
  if (kind === 'firebat') return 2.4
  if (kind === 'sc2_zealot') return 3.1
  if (D[kind].pop > 0 && D[kind].pop < 1) return 2.5
  if (D[kind].hp >= 300) return 2.6
  return D[kind].range > 90 ? 3.3 : 3.6
}

export function ruleAttackSpeedScale(kind:Kind, rules?:MatchRules, isHero = false):number {
  if (!rules || isHero || kind.startsWith('scx_')) return 1
  if (isWc3Kind(kind)) return rules === 'starcraft' && !WC3_UNIT_SPECS[kind].hero ? 1.35 : 1
  return rules === 'warcraft' ? .72 : 1
}

export function ruleWeaponDamageScale(attacker:Actor, rules?:MatchRules, suicide = false):number {
  if (!rules || attacker.hero || attacker.scForm || attacker.kind.startsWith('scx_')) return 1
  if (isWc3Kind(attacker.kind)) return rules === 'starcraft' && suicide ? .35 : 1
  if (rules !== 'warcraft') return 1
  return suicide || attacker.kind === 'sc2_baneling' ? 2.3 : .9
}

export function ruleArmorScale(kind:Kind, rules?:MatchRules, isHero = false):number {
  if (!rules || isHero || kind.startsWith('scx_')) return 1
  if (isWc3Kind(kind)) return rules === 'starcraft' ? .4 : 1
  return rules === 'warcraft' ? 2 : 1
}

export function ruleAbilityScale(isWcSource:boolean, rules?:MatchRules, isHero = false):number {
  if (!rules || isHero) return 1
  return isWcSource ? (rules === 'starcraft' ? .35 : 1) : (rules === 'warcraft' ? 2.3 : 1)
}

export function ruleAoeFactor(targetCount:number, rules?:MatchRules):number {
  return rules === 'warcraft' && targetCount > 6 ? 6 / targetCount : 1
}

export function crossAttributes<T extends string>(kind:Kind, base:readonly T[]):readonly T[] {
  if (WC_HEAVY_GIANTS.has(kind)) {
    const filtered = base.filter(a => a !== 'Light')
    return filtered.includes('Armored' as T) ? filtered : ['Armored' as T, ...filtered]
  }
  if (kind === 'wc3_ugho') {
    const filtered = base.filter(a => a !== 'Armored')
    return filtered.includes('Light' as T) ? filtered : ['Light' as T, ...filtered]
  }
  return base
}

export function adjustVitals(actor:Actor, rules?:MatchRules):void {
  const factor = durability(actor.kind, rules)
  if (factor === 1) return
  actor.hp = Math.max(1, Math.round(actor.hp * factor))
  actor.maxHp = Math.round(actor.maxHp * factor)
  actor.shields = Math.round(actor.shields * factor)
  actor.maxShields = Math.round(actor.maxShields * factor)
}

export function upgradeLevel(upgrades:ReadonlySet<string>, key:string):number {
  if (upgrades.has(key + '_3')) return 3
  if (upgrades.has(key + '_2')) return 2
  return upgrades.has(key) ? 1 : 0
}

// miscgame.txt lists columns in this order. "none" and "normal" are distinct.
const armourClass:Record<string,number> = {small:0, medium:1, large:2, fort:3, normal:4, hero:5, divine:6, none:7}
const multipliers:Record<string,number[]> = {
  normal:[1,1.5,1,.7,1,1,.05,1], pierce:[2,.75,1,.35,1,.5,.05,1.5],
  siege:[1,.5,1,1.5,1,.5,.05,1.5], magic:[1.25,.75,2,.35,1,.5,.05,1],
  hero:[1,1,1,.5,1,1,.05,1], chaos:[1,1,1,1,1,1,1,1],
  spells:[1,1,1,1,1,.7,.05,1],
}

function targetScAttributes(target:Actor):readonly string[] {
  if (isSc2Kind(target.kind)) return crossAttributes(target.kind, SC2_TERRAN_STATS[target.kind].attributes)
  if (target.kind === 'firebat') return ['Armored', 'Biological']
  if (target.kind === 'medic') return ['Light', 'Biological']
  return D[target.kind].building ? ['Armored', 'Mechanical', 'Structure'] : ['Armored', 'Mechanical']
}

function armorIndex(target:Actor, tech?:ReadonlySet<string>) {
  if (target.hero) return armourClass.hero
  if (isWc3Kind(target.kind)) {
    const spec = WC3_UNIT_SPECS[target.kind]
    if (target.uprooted && spec.ancient) return armourClass.large
    if (tech?.has('Rorb') && spec.upgrades.includes('Rorb')) return armourClass.fort
    return armourClass[spec.armorType] ?? armourClass.none
  }
  if (D[target.kind].building && !target.uprooted) return armourClass.fort
  const attrs = targetScAttributes(target)
  if (attrs.includes('Armored')) return armourClass.large
  if (target.flying) return armourClass.small
  if (!attrs.includes('Light') || D[target.kind].range <= 85) return armourClass.normal
  return armourClass.medium
}

export function canFragment(target:Actor):boolean {
  const index = armorIndex(target)
  return index === armourClass.none || index === armourClass.medium
}

export function combatCategory(attacker:Actor):string {
  const kind = attacker.kind
  if (isWc3Kind(kind)) return WC3_UNIT_SPECS[kind].weapons[0]?.attackType ?? 'normal'
  if (attacker.hero||attacker.kind==='scx_hyperion'||attacker.kind==='scx_hero_ram') return 'hero'
  if(attacker.scForm==='brutalisk')return 'normal'
  if(attacker.scForm==='leviathan')return 'magic'
  if (SC_MAGIC_ATTACKERS.has(kind)) return 'magic'
  if (SC_SIEGE_ATTACKERS.has(kind)) return 'siege'
  if (SC_NORMAL_CANNONS.has(kind)) return 'normal'
  return D[kind].range > 85 ? 'pierce' : 'normal'
}

function armorFactor(armor:number):number {
  if (armor >= 0) return 1 / (1 + .06 * armor)
  // Avoid platform-dependent pow() in lockstep. Interpolate fractional debuffs.
  const magnitude = Math.min(512, -armor)
  const whole = Math.floor(magnitude)
  let remaining = 1
  for (let i = 0; i < whole; i++) remaining *= .94
  return 2 - remaining * (1 - .06 * (magnitude - whole))
}

export function crossDamage(attacker:Actor, target:Actor, raw:number, armor:number,
  attackType?:string, tech?:ReadonlySet<string>):number {
  const category = attackType ?? combatCategory(attacker)
  const multiplier = (multipliers[category] ?? multipliers.normal)[armorIndex(target,tech)]
  return Math.max(.5, raw * multiplier * armorFactor(armor))
}

export function magicImmune(target:Actor):boolean {
  if (!isWc3Kind(target.kind)) return false
  const abilities = WC3_DEPENDENCIES[target.kind].abilities
  return abilities.includes('Amim') || abilities.includes('ACmi')
}

type Defenses = {
  magicAllowed?(actor:Actor):boolean
  ethereal?(actor:Actor):boolean
}

/** Check before consuming a barrier. Secondary hits do not run the normal
 * attacker's on-hit effects, so they need this same gate as direct attacks. */
export function weaponAllowed(target:Actor,type:string,defenses?:Defenses):boolean {
  if (target.invulnerable) return false
  if (type==='magic' || type==='spells') {
    return defenses?.magicAllowed?.(target) ?? !magicImmune(target)
  }
  return !(defenses?.ethereal?.(target) ?? target.kind==='wc3_ospm')
}

/** Spells use the host's category matrix without ordinary armour points. */
export function spellDamage(target:Actor,raw:number,rules?:MatchRules):number {
  return rules==='warcraft' ? raw*multipliers.spells[armorIndex(target)] : raw
}

/** Passive weapon defenses are shared by XML and spec attacks, in either ruleset.
 * Spell effects that bypass armour do not enter the weapon calculation. */
export function weaponDamage(attacker:Actor, target:Actor, raw:number, armor:number, rules:MatchRules,
  tech:ReadonlySet<string>, attackType = combatCategory(attacker)):number {
  raw *= ruleWeaponDamageScale(attacker, rules)
  if (rules === 'starcraft' && isWc3Kind(attacker.kind) && !attacker.hero) {
    const attrs = targetScAttributes(target)
    if (attackType === 'magic' && attrs.includes('Armored')) raw *= 1.5
    else if (attackType === 'siege' && D[target.kind].building && !target.uprooted) raw *= 1.5
    else if (attackType === 'pierce' && attrs.includes('Light')) raw *= 1.25
  }
  if (isWc3Kind(target.kind)) {
    const abilities = WC3_DEPENDENCIES[target.kind].abilities
    if (attackType === 'magic' && magicImmune(target)) return 0
    if (attackType === 'pierce' && abilities.includes('Aegr')) {
      const grace = Number(WC3_ABILITIES.Aegr.levelStats[0].data.A)
      raw *= rules === 'starcraft' ? 1 - (1 - grace) * .75 : grace
    }
    if (tech.has('Rehs') && abilities.includes('Assk')) {
      const {B,C} = WC3_ABILITIES.Assk.levelStats[0].data
      const skinScale = rules === 'starcraft' ? .4 : 1
      raw = Math.min(raw,Math.max(Number(B) * skinScale,raw - Number(C) * skinScale))
    }
  }
  return rules === 'warcraft' ? crossDamage(attacker,target,raw,armor,attackType,tech) : Math.max(.5,raw - armor)
}

// Each technology affects precisely the unitbalance.slk membership list. For
// ratd an extra die of the actual weapon is rolled per point, including slot 2.
interface TechEffect {id:string, base:number, mod:number}
const byUnit = new Map<string,Map<string,TechEffect[]>>()
for (const spec of Object.values(WC3_UNIT_SPECS)) {
  const index = new Map<string,TechEffect[]>()
  for (const id of spec.upgrades) {
    for (const row of WC3_UPGRADES[id]?.effects ?? []) {
      const group = index.get(row.effect) ?? []
      group.push({id,base:row.base,mod:row.mod})
      index.set(row.effect,group)
    }
  }
  byUnit.set(spec.id,index)
}

export function wcEffect(actor:Actor, tech:ReadonlySet<string>, key:string):number {
  if (!tech?.size) return 0
  const entries = byUnit.get(actor.kind)?.get(key)
  if (!entries) return 0
  let total = 0
  for (const row of entries) {
    const level = upgradeLevel(tech,row.id)
    if (level) total += key === 'rarm' ? level : row.base + (level - 1) * row.mod
  }
  return total
}

export function wcBonus(actor:Actor, upgrades:ReadonlySet<string>, stat:'armor'|'attack'):number {
  if (!isWc3Kind(actor.kind)) return stat === 'armor' ? actor.ugcArmorDelta : actor.ugcAttackDelta
  const spec = WC3_UNIT_SPECS[actor.kind]
  if (stat === 'armor') return spec.armorPerUpgrade * wcEffect(actor,upgrades,'rarm') + actor.ugcArmorDelta
  return wcEffect(actor,upgrades,'ratd') * ((spec.weapons[0]?.sides ?? 1) + 1) / 2 + actor.ugcAttackDelta
}
