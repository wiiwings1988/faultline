import {WC3_ABILITIES, WC3_UNIT_SPECS, isWc3Kind, type Wc3Weapon} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'
import {D, type FX, type Pos} from '../shared.ts'
import {distance} from '../path.ts'
import {deterministicUnitFloat, type Sc2WorldHost} from '../sc2-data/state.ts'
import {canFragment, magicImmune, ruleAbilityScale, wcEffect} from './battle.ts'

type Host = Sc2WorldHost<Actor> & {
  emitSecondary?(team:number, from:Actor, to:Actor, style:string, missileIndex?:number):FX|void
}
type Hit = (victim:Actor, raw:number, type?:string) => void
const SCALE = .375

function layerMatches(target:Actor, targets:readonly string[]):boolean {
  return targets.includes(target.flying ? 'air' : D[target.kind].building && !target.uprooted ? 'structure' : 'ground')
}

function treeWeapon(a:Actor, tech:ReadonlySet<string>):Wc3Weapon|undefined {
  if (!isWc3Kind(a.kind)) return
  const mask = wcEffect(a,tech,'renw')
  return WC3_UNIT_SPECS[a.kind].weaponSlots.find(w => (mask ? mask & w.slot : w.enabled) &&
    w.weaponType === 'artillery' && w.targetsRaw.includes('tree'))
}

export function canTargetTrees(a:Actor, tech:ReadonlySet<string>):boolean {
  return !!treeWeapon(a,tech)
}

export function canAttackTree(a:Actor, target:Actor, tech:ReadonlySet<string>):boolean {
  return target.resource?.appearance === 'tree' && target.hp > 0 && !target.hidden && canTargetTrees(a,tech)
}

/** Disabled slots include hero orb weapons, felling tools and weapons unlocked
 * by research. A slot mask replaces the default mask rather than extending it. */
export function wcWeapon(a:Actor, target:Actor, tech:ReadonlySet<string>, wieldingTree:boolean, orb = false):Wc3Weapon|undefined {
  if (!isWc3Kind(a.kind)) return
  if (target.resource) return target.resource.appearance === 'tree' ? treeWeapon(a,tech) : undefined
  const spec = WC3_UNIT_SPECS[a.kind]
  const mask = spec.ancient ? (a.kind === 'wc3_etrp' ? (a.uprooted ? 1 : 2) : (a.uprooted ? 2 : 1))
    : wieldingTree || (orb && spec.hero && target.flying && !spec.weapons[0]?.targetsRaw.includes('air')) ? 2 : wcEffect(a,tech,'renw')
  for (const w of spec.weaponSlots) {
    if (!(mask ? mask & w.slot : w.enabled) || !layerMatches(target,w.targetsRaw)) continue
    if (w.attackType === 'magic' && magicImmune(target)) continue
    return w
  }
}

export function wcRoll(tick:number, attacker:Actor, weapon:Wc3Weapon, tech:ReadonlySet<string>):number {
  const count = weapon.dice + wcEffect(attacker,tech,'ratd')
  let total = weapon.minDamage - weapon.dice + attacker.ugcAttackDelta
  for (let i = 0; i < count; i++) {
    const roll = deterministicUnitFloat(tick,attacker.id,100 + 32 * weapon.slot + i)
    total += Math.min(weapon.sides,1 + Math.floor(roll * weapon.sides))
  }
  return Math.max(1, total)
}

export function availableTarget(target:Actor):boolean {
  return target.hp > 0 && !target.hidden && !target.resource && !target.invulnerable && target.garrisonId === undefined
}

function splashAllowed(world:Host, a:Actor, t:Actor, weapon:Wc3Weapon):boolean {
  if (!availableTarget(t) || !layerMatches(t,weapon.splashTargets)) return false
  if (weapon.splashTargets.includes('enemy') && !world.isEnemy(a.team,t.team)) return false
  return a !== t || !weapon.splashTargets.includes('notself')
}

export function splashRadius(weapon:Wc3Weapon):number {
  if (weapon.weaponType !== 'msplash' && weapon.weaponType !== 'artillery') return 0
  return weapon.splash?.at(-1)?.radius ?? 0
}

/** An artillery shell lands at the launch aim point. Guided splash follows the
 * primary. Only the artillery records omitting "enemy" can harm friendlies. */
export function wcSplash(world:Host, a:Actor, primary:Actor, weapon:Wc3Weapon, center:Pos, raw:number, hit:Hit):void {
  const radius = splashRadius(weapon)
  if (!radius) return
  for (const other of world.actors) {
    if (other === primary || !splashAllowed(world,a,other,weapon)) continue
    const gap = Math.max(0,distance(center,other) - D[other.kind].r)
    if (gap > radius) continue
    const ring = weapon.splash?.find(r => gap <= r.radius)
    if (ring?.fraction) hit(other,raw * ring.fraction)
  }
}

export function wcBounce(world:Host, a:Actor, primary:Actor, weapon:Wc3Weapon, raw:number, hit:Hit):void {
  const total = weapon.targetCount + wcEffect(a,world.upgrades[a.team],'ratc')
  const radius = weapon.splash?.[0].radius ?? 0
  const visited = new Set([primary.id])
  let last = primary
  let hop = 0
  while (visited.size < total) {
    let next:Actor|undefined
    let best = radius
    for (const other of world.actors) {
      if (visited.has(other.id) || !splashAllowed(world,a,other,weapon)) continue
      const d = distance(last,other)
      if (d > best || (d === best && next && next.id < other.id) || !world.canTarget(a.team,other)) continue
      next = other
      best = d
    }
    if (!next) return
    visited.add(next.id)
    raw *= 1 - weapon.damageLoss
    const before = next.damage
    const fx = world.emitSecondary?.(a.team,last,next,'wc_bounce',hop++)
    hit(next,raw)
    if (fx) fx.hitDamage = next.damage > before ? next.lastHitDamage : 0
    last = next
  }
}

export function wcLine(world:Host, a:Actor, primary:Actor, weapon:Wc3Weapon, from:Pos, raw:number, hit:Hit):void {
  const reach = weapon.spillDist + wcEffect(a,world.upgrades[a.team],'rasd') * SCALE
  const len = distance(from,primary)
  if (!reach || !len) return
  const dx = (primary.x - from.x) / len, dy = (primary.y - from.y) / len
  const targets: {unit:Actor, along:number}[] = []
  for (const other of world.actors) {
    if (other === primary || !splashAllowed(world,a,other,weapon)) continue
    const x = other.x - primary.x, y = other.y - primary.y
    const along = x * dx + y * dy
    if (along <= 0 || along > reach || Math.abs(x * dy - y * dx) > weapon.spillRadius + D[other.kind].r) continue
    targets.push({unit:other,along})
  }
  let prev = primary
  for (const t of targets.sort((l,r)=>l.along - r.along || l.unit.id - r.unit.id)) {
    raw *= 1 - weapon.damageLoss
    const before = t.unit.damage
    const fx = world.emitSecondary?.(a.team,prev,t.unit,'wc_pierce')
    hit(t.unit,raw)
    if (fx) fx.hitDamage = t.unit.damage > before ? t.unit.lastHitDamage : 0
    if (!t.unit.concealed && !t.unit.burrowed) prev = t.unit
  }
}

/** Secondary effects have their own target filters and fixed damage bands.
 * Do not recursively proc the caster's normal attack passives on each victim. */
export function wcAreaProc(world:Host, a:Actor, primary:Actor, center:Pos, tick:number, hit:Hit,contact?:(id:string,t:Actor)=>void):void {
  const tech = world.upgrades[a.team]
  const pulverize = a.kind === 'wc3_otau'
  const key = pulverize ? 'Awar' : a.kind === 'wc3_hmtm' && tech.has('Rhfs') && !D[primary.kind].building ? 'Afsh'
    : a.kind === 'wc3_hgyr' && tech.has('Rhfc') && primary.flying ? 'Aflk' : undefined
  if (!key) return
  const {data,area,targets} = WC3_ABILITIES[key].levelStats[pulverize && tech.has('Rows') ? 1 : 0]
  if (pulverize && deterministicUnitFloat(tick,a.id,251) * 100 >= Number(data.A)) return
  const outer = Number(pulverize ? data.D : data.B)
  const procScale = ruleAbilityScale(true, world.rules)
  for (const t of world.actors) {
    if (!availableTarget(t) || !world.isEnemy(a.team,t.team) || !layerMatches(t,targets)) continue
    if (key === 'Aflk' && t === primary) continue
    if (key === 'Afsh' && !canFragment(t)) continue
    const range = distance(center,t) / SCALE
    if (range > outer) continue
    if (pulverize) hit(t,Number(data.B) * procScale * (range <= Number(data.C) ? 1 : .5),'spells')
    else {
      const amount = range <= area ? data.C : range <= Number(data.A) ? data.D : data.E
      const before=t.damage
      hit(t,Number(amount) * procScale,'spells')
      if(t.damage>before)contact?.(key,t)
    }
  }
}
