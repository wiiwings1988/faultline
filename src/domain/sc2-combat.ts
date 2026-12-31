import { detAtan2, detCos, detSin } from '../units/det-math.ts'
import type { Actor } from './actor.ts'
import { absorbedByMirror, directSpecAttack } from './mirror-armor.ts'
import type { Movement } from './movement.ts'
import { distance } from './path.ts'
import { SC2_LOCK_TETHER, SC2_MINE_TRIGGER } from './sc2-targeting.ts'
import { D, HZ, REAPER_AIR_RANGE, inTerranHealingLayer, isCombatTeam, military, type DamageKind, type DeathType, type Pos } from './shared.ts'
import { sc2AutocastEnabled } from '../units/sc2-autocast.ts'
import {
  SC2_SCALE, SC2_TERRAN_STATS, isSc2Kind, isSc2ZergKind, type Sc2Attribute, type Sc2WeaponSpec,
} from '../units/sc2-terran.ts'
import { REAPER_WING_EFFECT } from './sc2-data/weapons.ts'
import type { World } from './world.ts'

const ALERT_INTERVAL = 7 * HZ
const ENGAGE_RANGE = 220
const reaperWingCannon: Sc2WeaponSpec = {
  ...SC2_TERRAN_STATS.sc2_reaper.weapons[0],
  id: 'reaper_wing_cannon', name: '飞羽双炮', target: 'air', range: REAPER_AIR_RANGE,
}
const civilianMolotovWeapon: Sc2WeaponSpec = {
  id: 'civilian_molotov',
  name: '燃烧瓶',
  target: 'ground',
  damage: 14,
  attacks: 1,
  cd: 1.55,
  range: 4.5 * SC2_SCALE,
  upgradeGroup: 'none',
  splash: [{radius: 26, fraction: 1}],
}

function targetAttributes(target: Actor): readonly Sc2Attribute[] {
  if (isSc2Kind(target.kind)) return SC2_TERRAN_STATS[target.kind].attributes
  if (target.kind === 'firebat') return ['Armored', 'Biological']
  if (target.kind === 'medic') return ['Light', 'Biological']
  return D[target.kind].building ? ['Armored', 'Mechanical', 'Structure'] : ['Armored', 'Mechanical']
}

export function canMedivacHealTarget(
  world: Pick<World, 'isAlly' | 'sees'>,
  medivac: Actor,
  target: Actor,
): boolean {
  return target.team === medivac.team && target !== medivac && target.ready &&
    !target.hidden && !target.invulnerable && target.garrisonId === undefined &&
    target.hp < target.maxHp && target.damage < target.hp + target.shields &&
    !D[target.kind].building && inTerranHealingLayer(target) &&
    targetAttributes(target).includes('Biological') && world.sees(medivac.team, target)
}

export class Sc2Combat {
  private readonly world: World
  private readonly movement: Movement
  private readonly lastAlert = new Map<number, number>()

  constructor(world: World, movement: Movement) {
    this.world = world
    this.movement = movement
  }

  speedFactor(e: Actor): number {
    let f = e.speedBonus || 1
    if (e.firebat) f *= e.firebat.mobility
    if (e.stimTicks > 0) f *= 1.5
    if (e.afterburnerTicks > 0) f *= 1.7
    if (e.slowTicks > 0) f *= 0.5
    return f
  }

  private targetAttributes(target: Actor): readonly Sc2Attribute[] {
    return targetAttributes(target)
  }

  private weaponLevel(team: number, group: Sc2WeaponSpec['upgradeGroup']): number {
    if (!isCombatTeam(team)) return 0
    const ups = this.world.upgrades[team]
    if (group === 'infantry') {
      return (ups.has('infantry_weapons_1') ? 1 : 0) + (ups.has('infantry_weapons_2') ? 1 : 0) + (ups.has('infantry_weapons_3') ? 1 : 0)
    }
    if (group === 'vehicle') {
      return (ups.has('vehicle_weapons_1') ? 1 : 0) + (ups.has('vehicle_weapons_2') ? 1 : 0) + (ups.has('vehicle_weapons_3') ? 1 : 0)
    }
    if (group === 'ship') {
      return (ups.has('ship_weapons_1') ? 1 : 0) + (ups.has('ship_weapons_2') ? 1 : 0) + (ups.has('ship_weapons_3') ? 1 : 0)
    }
    return 0
  }

  private extraRange(attacker: Actor, rangeBonus = 0): number {
    let bonus = rangeBonus
    if (isCombatTeam(attacker.team) && this.world.upgrades[attacker.team].has('hisec_autotracking')) {
      if (
        attacker.kind === 'sc2_missile_turret' ||
        attacker.kind === 'sc2_planetary_fortress' ||
        attacker.kind === 'sc2_auto_turret'
      ) {
        bonus += SC2_SCALE
      }
    }
    return bonus
  }

  private matchesLayer(w: Sc2WeaponSpec, target: Actor): boolean {
    if (w.target === 'both') return true
    return w.target === 'air' ? target.flying : !target.flying
  }

  private pickWeapon(attacker: Actor, target: Actor): {weapon: Sc2WeaponSpec; airSlot: boolean} | null {
    if (!isSc2Kind(attacker.kind)) return null
    if (attacker.molotovEnabled && !target.flying) {
      return {weapon: civilianMolotovWeapon, airSlot: false}
    }
    if (attacker.kind === 'sc2_reaper' && attacker.flying && attacker.garrisonId === undefined && target.flying) {
      // airSlot selects a separate cooldown, which the two wing cannons never get.
      return {weapon: reaperWingCannon, airSlot: false}
    }
    const list = SC2_TERRAN_STATS[attacker.kind].weapons
    for (let i = 0; i < list.length; i++) {
      if (this.matchesLayer(list[i], target)) {
        return {weapon: list[i], airSlot: i > 0}
      }
    }
    return null
  }

  private damagePerRound(attacker: Actor, weapon: Sc2WeaponSpec, target: Actor, fraction: number): number {
    const attrs = this.targetAttributes(target)
    const lvl = this.weaponLevel(attacker.team, weapon.upgradeGroup)
    let perHit = weapon.damage + lvl * (weapon.upgradePerLevel ?? 1)
    if (weapon.bonus) {
      for (const a of attrs) {
        if (weapon.bonus[a]) perHit += weapon.bonus[a]! + lvl
      }
    }
    // Infernal Pre-Igniter (Blue Flame) bonus vs Light for Hellion (+5) & Hellbat (+12)
    if (
      isCombatTeam(attacker.team) &&
      this.world.upgrades[attacker.team].has('infernal_preigniter') &&
      attrs.includes('Light')
    ) {
      if (attacker.kind === 'sc2_hellion') perHit += 5
      else if (attacker.kind === 'sc2_hellbat') perHit += 12
    }
    return Math.max(0.5, perHit * fraction - this.world.sc2Data.armorOf(target,'damage'))
  }

  private deathSpecFor(attacker: Actor, weapon: Sc2WeaponSpec, target: Actor): {cause: DamageKind; deathType: DeathType} {
    if (
      weapon === civilianMolotovWeapon ||
      attacker.kind === 'sc2_hellion' || attacker.kind === 'sc2_hellbat' ||
      attacker.kind === 'sc2_firebat' || attacker.kind === 'firebat' ||
      (attacker.kind === 'sc2_battlecruiser' && !target.flying)
    ) {
      return {cause: 'fire', deathType: 'fire'}
    }
    if (
      attacker.kind === 'sc2_marauder' ||
      attacker.kind === 'sc2_siege_tank' ||
      attacker.kind === 'sc2_siege_tank_sieged' ||
      attacker.kind === 'sc2_planetary_fortress' ||
      attacker.kind === 'sc2_liberator_ag' ||
      (weapon.splash && weapon.splash.length > 0)
    ) {
      return {cause: 'explosive', deathType: 'blast'}
    }
    return {cause: 'impact', deathType: 'normal'}
  }

  private notifyHurt(victim: Actor): void {
    if (!isCombatTeam(victim.team)) return
    const last = this.lastAlert.get(victim.team) ?? -999
    if (this.world.tick - last > ALERT_INTERVAL) {
      this.world.emit('hurt', victim)
      this.lastAlert.set(victim.team, this.world.tick)
    }
  }

  private shotStyleFor(attacker: Actor, weapon: Sc2WeaponSpec): string {
    const k = attacker.kind
    if (weapon === civilianMolotovWeapon) return 'grenade'
    if (weapon === reaperWingCannon) return 'gauss'
    if (k === 'sc2_hellion' || k === 'sc2_hellbat' || k === 'sc2_firebat') {
      const blue = (k === 'sc2_hellion' || k === 'sc2_hellbat') &&
        isCombatTeam(attacker.team) &&
        this.world.upgrades[attacker.team].has('infernal_preigniter')
      return blue ? 'blue_flame' : 'flame'
    }
    if (k === 'sc2_siege_tank_sieged' || k === 'sc2_planetary_fortress' || k === 'sc2_liberator_ag') return 'siege'
    if (k === 'sc2_siege_tank' || k === 'sc2_viking_assault') return 'cannon'
    if (k === 'sc2_thor') return weapon.target === 'air' ? 'missile' : 'cannon'
    if (k === 'sc2_marauder' || k === 'sc2_reaper') return 'grenade'
    if (k === 'sc2_viking_fighter' || k === 'sc2_banshee' || k === 'sc2_missile_turret' || k === 'sc2_cyclone' || k === 'sc2_liberator') return 'missile'
    if (k === 'sc2_battlecruiser' || k === 'sc2_ghost') return 'laser'
    return 'gauss'
  }

  private dealWeaponHit(attacker: Actor, origin: Pos, weapon: Sc2WeaponSpec, primary: Actor): void {
    const {cause, deathType} = this.deathSpecFor(attacker, weapon, primary)
    const style = this.shotStyleFor(attacker, weapon)
    const visualEffect = weapon === reaperWingCannon ? REAPER_WING_EFFECT : undefined
    const splashR = weapon.splash?.length ? weapon.splash[weapon.splash.length - 1].radius : undefined
    this.world.emit('shot', attacker, primary, cause, style, splashR, visualEffect)

    // Spec-only weapons group a salvo into one call. Resolve the individual
    // rounds before summing their damage or applying the on-hit slow.
    let hits = weapon.attacks
    if (primary.kind === 'sc2_marauder' && directSpecAttack(weapon)) {
      for (let i = 0; i < weapon.attacks; i++) {
        if (absorbedByMirror(this.world, primary, attacker.team, origin)) hits--
      }
      if (hits === 0) return
    }

    const hitTarget = (victim: Actor, frac: number) => {
      const dmg = this.damagePerRound(attacker, weapon, victim, frac) * hits
      const prevDmg = victim.damage
      const totalVitals = victim.hp + victim.shields
      victim.accumulateDamage(dmg, cause, deathType)
      if (prevDmg < totalVitals && victim.damage >= totalVitals) {
        if (this.world.isAlly(attacker.team, victim.team)) victim.noKillCredit = true
        else attacker.kills++
      }
      if (
        weapon.slows && this.world.rosterFor(attacker.team) === 'sc2' &&
        isCombatTeam(attacker.team) &&
        this.world.upgrades[attacker.team].has('concussive_shells') &&
        !this.targetAttributes(victim).includes('Massive') &&
        !D[victim.kind].building
      ) {
        victim.slowTicks = Math.max(victim.slowTicks, Math.round(1.5 * HZ))
      }
      if (this.world.isEnemy(attacker.team, victim.team)) this.notifyHurt(victim)
    }

    hitTarget(primary, 1)
    this.world.emit('hit', primary, undefined, cause, undefined, undefined, visualEffect)

    // Radial splash (Siege Tank, Planetary Fortress, Thor AA, Liberator AA)
    if (weapon.splash && weapon.splash.length) {
      const outer = weapon.splash[weapon.splash.length - 1].radius
      for (const other of this.world.actors) {
        if (other === primary || other.hp <= 0 || other.hidden || other.invulnerable || other.garrisonId !== undefined) continue
        if (!this.matchesLayer(weapon, other)) continue
        // Friendly fire applies only to Siege Tank Crucio Shock Cannon in SC2!
        if (!this.world.isEnemy(attacker.team, other.team) && attacker.kind !== 'sc2_siege_tank_sieged') continue
        const edge = Math.max(0, distance(primary, other) - D[other.kind].r)
        if (edge > outer) continue
        let frac = 0
        for (const ring of weapon.splash) {
          if (edge <= ring.radius) { frac = ring.fraction; break }
        }
        if (frac > 0) hitTarget(other, frac)
      }
    }

    // Line splash (Hellion flamethrower)
    if (weapon.lineSplashWidth) {
      const yaw = detAtan2(primary.y - origin.y, primary.x - origin.x)
      const cos = detCos(yaw), sin = detSin(yaw)
      const maxLen = weapon.range + 28
      for (const other of this.world.actors) {
        if (other === primary || other.hp <= 0 || !this.world.isEnemy(attacker.team, other.team) || other.flying || other.garrisonId !== undefined) continue
        const dx = other.x - origin.x, dy = other.y - origin.y
        const along = dx * cos + dy * sin
        const perp = Math.abs(-dx * sin + dy * cos)
        if (along > 0 && along <= maxLen + D[other.kind].r && perp <= weapon.lineSplashWidth + D[other.kind].r * 0.6) {
          hitTarget(other, 1)
        }
      }
    }

    // Cone splash (Hellbat / SC2 Firebat)
    if (weapon.coneSplashAngle) {
      const yaw = detAtan2(primary.y - origin.y, primary.x - origin.x)
      const maxLen = weapon.range + 28
      for (const other of this.world.actors) {
        if (other === primary || other.hp <= 0 || !this.world.isEnemy(attacker.team, other.team) || other.flying || other.garrisonId !== undefined) continue
        const d = distance(origin, other) - D[other.kind].r
        if (d > maxLen) continue
        let diff = detAtan2(other.y - origin.y, other.x - origin.x) - yaw
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        if (Math.abs(diff) <= weapon.coneSplashAngle) {
          hitTarget(other, 1)
        }
      }
    }
  }

  private acquireSc2(e: Actor, origin: Pos, rangeBonus = 0, pinned = false): Actor | undefined {
    if (e.kind === 'sc2_scv' || e.kind === 'sc2_mule') return
    if (!isSc2Kind(e.kind)) return
    const spec = SC2_TERRAN_STATS[e.kind]
    if (!spec.weapons.length && !e.molotovEnabled) return

    // Liberator Defender Mode only acquires non-building ground enemies inside its deployed circle!
    if (e.kind === 'sc2_liberator_ag') {
      const zone = e.liberatorZone
      if (!zone) return
      let best: Actor | undefined
      let bestScore = Infinity
      for (const t of this.world.actors) {
        if (!this.world.isEnemy(e.team, t.team) || t.hp <= 0 || t.garrisonId !== undefined || t.flying || D[t.kind].building) continue
        const dZone = distance(zone, t)
        if (dZone >= bestScore || dZone > zone.r + D[t.kind].r * 0.5) continue
        if (!this.world.canTarget(e.team, t)) continue
        bestScore = dZone; best = t
      }
      return best
    }

    const extraR = this.extraRange(e, rangeBonus)
    const sightR = D[e.kind].sight
    let best: Actor | undefined
    let bestScore = Infinity
    for (const t of this.world.actors) {
      if (!this.world.isEnemy(e.team, t.team) || t.hp <= 0 || t.garrisonId !== undefined) continue
      const picked = this.pickWeapon(e, t)
      if (!picked) continue
      const wRange = picked.weapon.range + extraR
      const minR = picked.weapon.minRange ?? 0
      const dist = distance(origin, t)
      const edge = dist - D[t.kind].r
      if (minR > 0 && edge < minR) continue
      const scanLimit = pinned ? wRange : Math.max(wRange, ENGAGE_RANGE, sightR * 0.85)
      if (dist > Math.max(sightR, wRange + 40) || edge > scanLimit) continue
      const priority = military(t) || D[t.kind].damage > 0 ? 0 : !D[t.kind].building ? 90 : 140
      const score = edge - (e.focus === t.id ? 24 : 0) + priority
      if (score >= bestScore) continue
      if (!this.world.canTarget(e.team, t)) continue
      bestScore = score; best = t
    }
    return best
  }

  stepSpecialPassives(e: Actor): void {
    // 0a. Zerg passive biological regeneration (+0.38 HP/sec across all Zerg units & buildings)
    if (isSc2ZergKind(e.kind) && e.hp > 0 && e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + 0.3828 / HZ)
    }

    // 0b. Protoss plasma shield regeneration (after ~7.14s / 10 game-s out of combat, +2.8 Shields/sec)
    if (e.maxShields > 0 && e.shields < e.maxShields && e.outOfCombatTicks >= Math.round((10 / 1.4) * HZ)) {
      e.shields = Math.min(e.maxShields, e.shields + 2.8 / HZ)
    }

    // 0c. Protoss Mothership Cloaking Field (cloaks nearby friendly units & structures within 5.0 grids)
    if (e.kind === 'sc2_mothership' && e.ready) {
      const r = 5 * SC2_SCALE
      for (const ally of this.world.actors) {
        if (ally === e || ally.team !== e.team || ally.hp <= 0 || ally.kind === 'sc2_mothership') continue
        if (distance(e, ally) <= r + D[ally.kind].r) {
          ally.fieldCloakTicks = 6
        }
      }
    }

    // 0d. Protoss Carrier Interceptor tether & automatic return-to-hangar orbit when target dies
    if (e.kind === 'sc2_interceptor' && e.parentId !== undefined) {
      const carrier = this.world.find(e.parentId)
      if (!carrier) {
        e.noKillCredit = true
        e.accumulateDamage(e.hp + e.shields + 999, 'impact', 'remove')
        return
      }
      if (distance(e, carrier) > 13 * SC2_SCALE || (e.focus === undefined && !e.order)) {
        const ang = ((this.world.tick * 0.08) + e.id * 0.8) % (Math.PI * 2)
        const orbit = {x: carrier.x + detCos(ang) * 44, y: carrier.y + detSin(ang) * 44}
        if (e.sc2Data) this.world.sc2Data.physics.stepMoveTo(e, orbit, 10)
      }
    }

    // 1. Reaper out-of-combat Combat Drugs regeneration (after 10s out of combat, +20 HP/sec)
    if (e.kind === 'sc2_reaper' && e.hp < e.maxHp && e.outOfCombatTicks >= 10 * HZ) {
      e.hp = Math.min(e.maxHp, e.hp + 20 / HZ)
    }

    // 2. Medivac biological healing beam (manual target or autocast)
    if (e.kind === 'sc2_medivac') {
      this.stepMedivacHeal(e)
    }

    // 3. Widow Mine burrowed Sentinel Missile (manual target or autocast)
    if (e.kind === 'sc2_widow_mine' && e.burrowed) {
      this.stepSentinelMissile(e)
    }

    // 4. Cyclone Lock-On tracking missile stream while moving!
    if (e.kind === 'sc2_cyclone' && e.lockTicks > 0 && e.lockTargetId !== undefined) {
      const locked = this.world.find(e.lockTargetId)
      if (!locked || distance(e, locked) - D[e.kind].r - D[locked.kind].r > SC2_LOCK_TETHER || !this.world.canTarget(e.team, locked)) {
        e.lockTicks = 0
        e.lockTargetId = undefined
      } else {
        e.lockTicks--
        e.angle = detAtan2(locked.y - e.y, locked.x - e.x)
        if (this.world.tick % 10 === 0) {
          this.world.emitAbility('lock_on', 'shot', e, locked, 'explosive', 'missile')
          locked.accumulateDamage(14, 'explosive', 'blast')
          this.notifyHurt(locked)
        }
      }
    }

    // 5. Bunker garrisoned infantry fire out from Bunker position with +1 grid range!
    if (e.kind === 'sc2_bunker' && e.ready && e.cargoIds.length > 0) {
      for (const cid of e.cargoIds) {
        const soldier = this.world.findAny(cid)
        if (!soldier) continue
        if (this.world.sc2Data.stepGarrisoned(soldier, e)) continue
        soldier.x = e.x
        soldier.y = e.y
        soldier.cooldown = Math.max(0, soldier.cooldown - 1)
        if (soldier.firebat) {
          // Garrisoned custom firebat uses basic flame stream out of bunker
          let nearFoe: Actor | undefined
          let minD = 180
          for (const f of this.world.actors) {
            if (!this.world.isEnemy(e.team, f.team) || f.hp <= 0 || f.garrisonId !== undefined || f.flying) continue
            const d = distance(e, f) - D[f.kind].r
            if (d >= minD) continue
            if (!this.world.canTarget(e.team, f)) continue
            minD = d; nearFoe = f
          }
          const yaw = nearFoe ? detAtan2(nearFoe.y - e.y, nearFoe.x - e.x) : null
          const dmg = soldier.firebat.step(1 / HZ, yaw)
          if (dmg > 0 && nearFoe) {
            nearFoe.accumulateDamage(dmg, 'fire')
            e.flash = 4
            if ((this.world.tick + soldier.id) % 4 === 0) this.world.emit('shot', e, nearFoe, 'fire', 'flame')
            this.notifyHurt(nearFoe)
          }
          continue
        }
        const target = this.acquireSc2(soldier, e, SC2_SCALE, true)
        if (!target) continue
        const picked = this.pickWeapon(soldier, target)
        if (!picked || soldier.cooldown > 0) continue
        const cdFactor = soldier.stimTicks > 0 ? 1 / 1.5 : 1
        soldier.cooldown = Math.max(1, Math.round(picked.weapon.cd * cdFactor * HZ))
        e.flash = 4
        this.dealWeaponHit(soldier, e, picked.weapon, target)
      }
    }
  }

  private stepMedivacHeal(e: Actor): void {
    const order = e.order
    const manual = order?.action === 'heal'
    let patient: Actor | undefined
    if (manual) {
      patient = this.world.find(order.target)
      if (!patient || !canMedivacHealTarget(this.world, e, patient)) {
        e.healingTarget = undefined
        e.finish()
        return
      }
      const reach = 4.5 * SC2_SCALE + D[e.kind].r + D[patient.kind].r
      if (distance(e, patient) > reach) {
        e.healingTarget = undefined
        if (e.sc2Data) this.world.sc2Data.physics.stepMoveTo(e, patient, Math.max(16, reach - 8))
        else this.movement.go(e, patient, Math.max(16, reach - 8), this.speedFactor(e))
        return
      }
    } else if (e.energy >= 1 && order?.action !== 'move' && sc2AutocastEnabled(e, 'medivac_heal')) {
      let lowestRatio = 1.01
      for (const ally of this.world.actors) {
        if (!canMedivacHealTarget(this.world, e, ally)) continue
        if (distance(e, ally) > 4.5 * SC2_SCALE + D[e.kind].r + D[ally.kind].r) continue
        if (ally.id === e.healingTarget) { patient = ally; break }
        const ratio = ally.hp / ally.maxHp
        if (ratio < lowestRatio) { lowestRatio = ratio; patient = ally }
      }
    }

    const previous = e.healingTarget
    e.healingTarget = undefined
    if (!patient || e.energy < 1) return
    e.route.reset()
    const heal = Math.min(patient.maxHp - patient.hp, 12.6 / HZ)
    patient.hp += heal
    e.energy = Math.max(0, e.energy - heal / 3)
    e.healingTarget = patient.id
    e.angle = detAtan2(patient.y - e.y, patient.x - e.x)
    if (previous !== patient.id || this.world.tick % 4 === 0) {
      this.world.emitAbility('medivac_heal', 'shot', e, patient, 'impact', 'heal')
    }
    if (manual && patient.hp >= patient.maxHp) e.finish()
  }

  private sentinelTarget(mine: Actor, target: Actor | undefined): target is Actor {
    return !!target && this.world.isEnemy(mine.team, target.team) && target.hp > 0 &&
      target.garrisonId === undefined && !D[target.kind].building &&
      distance(mine, target) - D[target.kind].r <= SC2_MINE_TRIGGER &&
      this.world.canTarget(mine.team, target)
  }

  private stepSentinelMissile(e: Actor): void {
    const manual = e.order?.action === 'ability' && e.order.ability === 'sentinel_missile'
    const freeCast = e.team === 0 && this.world.cheats.freeCast
    if (!freeCast && (e.abilityCds.get('sentinel_missile') ?? 0) > 0) return
    let victim: Actor | undefined
    if (manual) {
      const requested = this.world.find(e.order?.target)
      if (!this.sentinelTarget(e, requested)) {
        e.finish()
        return
      }
      victim = requested
      e.finish()
    } else if (sc2AutocastEnabled(e, 'sentinel_missile')) {
      let bestD = SC2_MINE_TRIGGER
      for (const foe of this.world.actors) {
        if (!this.sentinelTarget(e, foe)) continue
        const edge = distance(e, foe) - D[foe.kind].r
        if (edge <= bestD) { bestD = edge; victim = foe }
      }
    }
    if (!victim) return
    if (!freeCast) e.abilityCds.set('sentinel_missile', 29 * HZ)
    e.empRevealTicks = Math.max(e.empRevealTicks, 3 * HZ)
    this.world.emitAbility('sentinel_missile', 'shot', e, victim, 'explosive', 'missile', 1.75 * SC2_SCALE)
    victim.accumulateDamage(125, 'explosive', 'blast')
    this.world.emit('hit', victim, undefined, 'explosive')
    this.notifyHurt(victim)
    for (const other of this.world.actors) {
      if (other === victim || other.team === 2 || other.hp <= 0 || D[other.kind].building || other.garrisonId !== undefined) continue
      if (distance(victim, other) - D[other.kind].r <= 1.75 * SC2_SCALE) {
        other.accumulateDamage(40, 'explosive', 'blast')
        this.notifyHurt(other)
      }
    }
  }

  engage(e: Actor): void {
    if (e.sc2Data) {
      this.world.sc2Data.weapons.engage(e)
      return
    }
    // Custom Firebat-07 inside SC2 match!
    if (e.firebat) {
      return this.engageCustomFirebat(e)
    }

    const order = e.order
    const explicit = order?.action === 'attack'
    let target = explicit ? this.world.find(order.target) : undefined
    if (explicit && (!target || target.id === e.id || !this.world.canTarget(e.team, target))) {
      e.finish()
      return
    }

    // Patrol order pauses to fight nearby enemies, otherwise shuttles between origin and destination
    const patrolling = order?.action === 'patrol'
    const pinned = order?.action === 'hold' || (!e.flying && D[e.kind].speed <= 0)
    target ??= this.acquireSc2(e, e, 0, pinned)

    if (!target) {
      e.focus = undefined
      if (order?.action === 'advance') {
        this.movement.moveToOrder(e, this.speedFactor(e))
      } else if (patrolling && order.x !== undefined && order.y !== undefined) {
        if (this.movement.go(e, {x: order.x, y: order.y}, 14, this.speedFactor(e))) {
          e.reachPatrolPoint()
        }
      }
      return
    }

    const picked = this.pickWeapon(e, target)
    if (!picked) {
      if (explicit) e.finish()
      return
    }

    e.focus = target.id
    const wRange = picked.weapon.range + this.extraRange(e)
    const minR = picked.weapon.minRange ?? 0
    const edge = distance(e, target) - D[target.kind].r

    if (edge > wRange || (minR > 0 && edge < minR)) {
      if (!pinned && edge > wRange) {
        this.movement.go(e, target, D[target.kind].r + Math.max(12, wRange - 4), this.speedFactor(e))
      }
      // Battlecruiser fires while moving if another target is in range, or chases until in range
      return
    }

    // Battlecruiser can keep moving on move/patrol/advance while firing; normal units stop to shoot
    if (!picked.weapon.fireWhileMoving) {
      e.route.reset()
    } else if ((order?.action === 'advance' || patrolling) && order.x !== undefined && order.y !== undefined) {
      this.movement.go(e, {x: order.x, y: order.y}, 14, this.speedFactor(e))
    }

    e.angle = detAtan2(target.y - e.y, target.x - e.x)
    const cdField = picked.airSlot ? 'cooldownAir' : 'cooldown'
    if (e[cdField] > 0) return
    const cdFactor = e.stimTicks > 0 ? 1 / 1.5 : 1
    e[cdField] = Math.max(1, Math.round(picked.weapon.cd * cdFactor * HZ))
    e.flash = 4
    this.dealWeaponHit(e, e, picked.weapon, target)
  }

  private engageCustomFirebat(e: Actor): void {
    const state = e.firebat!
    const order = e.order
    const explicit = order?.action === 'attack'
    let target = explicit ? this.world.find(order.target) : undefined
    if (explicit && (!target || target.id === e.id || !this.world.canTarget(e.team, target) || target.flying)) {
      e.finish()
      return
    }
    if (!target && order?.action !== 'move') {
      let bestScore = Infinity
      const limit = order?.action === 'hold' ? D.firebat.range : Math.max(D.firebat.range, ENGAGE_RANGE)
      for (const t of this.world.actors) {
        if (!this.world.isEnemy(e.team, t.team) || t.hp <= 0 || t.garrisonId !== undefined || t.flying) continue
        const d = distance(e, t)
        const edge = d - D[t.kind].r
        if (d > D.firebat.sight || edge > limit) continue
        const score = edge - (e.focus === t.id ? 24 : 0) + (military(t) ? 0 : 100)
        if (score >= bestScore) continue
        if (!this.world.canTarget(e.team, t)) continue
        bestScore = score; target = t
      }
    }
    e.focus = target?.id
    const near = !!target && order?.action !== 'move' && distance(e, target) - D[target.kind].r <= D.firebat.range
    const basic = near && target ? detAtan2(target.y - e.y, target.x - e.x) : null
    const damage = state.step(1 / HZ, basic)
    const speed = state.mobility * this.speedFactor(e)
    const pushing = state.mode === 'push'
    if (speed > 0) {
      if (order?.action === 'move' || (order?.action === 'advance' && (!near || state.mode !== 'idle'))) {
        this.movement.moveToOrder(e, speed)
      } else if (order?.action === 'patrol' && (!near || state.mode !== 'idle') && order.x !== undefined && order.y !== undefined) {
        if (this.movement.go(e, {x: order.x, y: order.y}, 14, speed)) {
          e.reachPatrolPoint(false)
        }
      } else if (target && order?.action !== 'hold' && (pushing || !near)) {
        this.movement.go(e, target, D[target.kind].r + (pushing ? 26 : D.firebat.range - 3), speed)
      }
    }
    if (state.firing) e.angle = state.yaw
    if (damage <= 0) return
    const lvlBonus = 1 + 0.12 * this.weaponLevel(e.team, 'infantry')
    for (const victim of this.world.actors) {
      const isForceAlly = explicit && target !== undefined && victim.id === target.id && victim.id !== e.id
      if ((!this.world.isEnemy(e.team, victim.team) && !isForceAlly) || victim.team === 2 || victim.hp <= 0 || victim.flying || victim.garrisonId !== undefined) continue
      if (!state.covers(victim.x - e.x, victim.y - e.y, D[victim.kind].r)) continue
      const prevDmg = victim.damage
      const totalVitals = victim.hp + victim.shields
      victim.accumulateDamage(damage * lvlBonus, 'fire')
      if (this.world.isAlly(e.team, victim.team) && prevDmg < totalVitals && victim.damage >= totalVitals) {
        victim.noKillCredit = true
      }
      if (this.world.isEnemy(e.team, victim.team)) this.notifyHurt(victim)
    }
  }
}
