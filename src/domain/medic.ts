import { detAtan2 } from '../units/det-math.ts'
import type { Actor } from './actor.ts'
import { distance } from './path.ts'
import { HZ, MEDIC, canMedicHeal, type Pos } from './shared.ts'
import { ruleAbilityScale } from './crosscraft/battle.ts'
import type { Sc2WorldHost } from './sc2-data/state.ts'

type MedicWorld = Pick<Sc2WorldHost<Actor>, 'actors' | 'tick' | 'find' | 'emit' | 'rules' | 'isAlly'>
interface MedicMovement {
  go(actor: Actor, point: Pos, reach: number, speed: number): boolean
  moveToOrder(actor: Actor, speed: number): void
}

export function medicArmor(e: Actor, upgrades: readonly ReadonlySet<string>[]): number {
  const team = upgrades[e.team]
  let armor: number = MEDIC.armor
  for (let i = 1; i <= 3; i++) if (team?.has('infantry_armor_' + i)) armor++
  return armor - (e.armorDebuffTicks > 0 ? 3 : 0)
}

function eligible(e: Actor, patient: Actor, world?:MedicWorld): boolean {
  return patient.ready && patient.garrisonId === undefined &&
    patient.damage < patient.hp + patient.shields && canMedicHeal(e,patient,!!world?.rules && world.isAlly(e.team,patient.team))
}

/** Invalid orders leave the previous task intact, including other members of a mixed selection. */
export function orderHeal(selected: readonly Actor[], patient?: Actor, append = false, world?:MedicWorld): void {
  if (!patient) return
  for (const e of selected) {
    if (!eligible(e, patient,world)) continue
    if (!append) e.finish(true)
    e.enqueue({action: 'heal', target: patient.id})
  }
}

function nearbyPatient(e: Actor, world: MedicWorld): Actor | undefined {
  let best: Actor | undefined
  for (const ally of world.actors) {
    if (ally.hp >= ally.maxHp || !eligible(e, ally,world) || distance(e, ally) > MEDIC.range) continue
    // Finish the current treatment before triaging again. Actor insertion order breaks ties.
    if (ally.id === e.healingTarget) return ally
    if (!best || ally.hp / ally.maxHp < best.hp / best.maxHp) best = ally
  }
  return best
}

/** Shared by the training ground and SC2. Move/load orders run before this step. */
export function stepMedic(e: Actor, world: MedicWorld, movement: MedicMovement): void {
  const speed = e.slowTicks > 0 ? 0.5 : 1
  const order = e.order
  let patient: Actor | undefined
  if (order?.action === 'heal') {
    patient = world.find(order.target)
    if (!patient || !eligible(e, patient,world)) {
      e.finish()
      return
    }
    if (distance(e, patient) > MEDIC.range) {
      e.healingTarget = undefined
      movement.go(e, patient, MEDIC.range - 4, speed)
      return
    }
    if (patient.hp >= patient.maxHp) {
      e.finish()
      return
    }
  } else if (e.energy >= 1) {
    patient = nearbyPatient(e, world)
  }

  const previous = e.healingTarget
  e.healingTarget = undefined
  if (patient) {
    e.route.reset()
    e.angle = e.hullAngle = detAtan2(patient.y - e.y, patient.x - e.x)
    if (e.energy < 1) return
    const healScale = ruleAbilityScale(false, world.rules)
    const hp = Math.min(patient.maxHp - patient.hp, (MEDIC.healingPerSecond * healScale) / HZ)
    patient.hp += hp
    e.energy -= hp / (MEDIC.hpPerEnergy * healScale)
    e.healingTarget = patient.id
    if (previous !== patient.id || world.tick % 4 === 0) world.emit('shot', e, patient, 'impact', 'heal')
    if (order?.action === 'heal' && patient.hp >= patient.maxHp) e.finish()
    return
  }

  if (order?.action === 'advance') {
    movement.moveToOrder(e, speed)
  } else if (order?.action === 'patrol' && order.x !== undefined && order.y !== undefined) {
    if (movement.go(e, {x: order.x, y: order.y}, 14, speed)) {
      const x = order.x, y = order.y
      order.x = order.originX ?? e.x
      order.y = order.originY ?? e.y
      order.originX = x
      order.originY = y
      e.route.reset()
    }
  }
}
