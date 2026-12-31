import {SC2_LOCK_TETHER, SC2_MINE_TRIGGER} from './sc2-targeting.ts'
import { sc2AutocastEnabled } from '../units/sc2-autocast.ts'
import {directImpact, recordImpact, wcImpact} from './crosscraft/combat-impact.ts'
import {combatCategory, crossAttributes, durability, ruleAbilityScale, ruleAoeFactor, weaponAllowed, wcBonus} from './crosscraft/battle.ts'
import {CombatPassives} from './crosscraft/combat-passives.ts'
import {heroCue} from './crosscraft/hero-state.ts'
import {isScHeroKind,SC_HERO_SPECS} from '../units/sc-hero-catalog.ts'
import {hashMix} from '../units/det-math.ts'
import {deterministicUnitFloat} from './sc2-data/state.ts'
import {CombatTiming, type Strike} from './crosscraft/combat-timing.ts'
import {meleeWallReach,specSingleMelee,touchingWall} from './crosscraft/melee-contact.ts'
import {availableTarget, canAttackTree, splashRadius, wcAreaProc, wcBounce, wcLine, wcSplash, wcWeapon} from './crosscraft/combat-weapons.ts'
import {isWc3Kind, WC3_UNIT_SPECS, type Wc3Weapon} from '../units/wc3-catalog.ts'
import { detAtan2, detCos, detSin } from '../units/det-math.ts'
import type { Actor } from './actor.ts'
import { absorbedByMirror, directSpecAttack } from './mirror-armor.ts'
import type { Movement } from './movement.ts'
import { distance } from './path.ts'
import { D, HZ, REAPER_AIR_RANGE, inTerranHealingLayer, isCombatTeam, military, type DamageKind, type DeathType, type FX, type Pos } from './shared.ts'
import {
  SC2_SCALE, SC2_TERRAN_STATS, isSc2Kind, isSc2ZergKind, type Sc2Attribute, type Sc2WeaponSpec,
} from '../units/sc2-terran.ts'
import { factionRound } from './sc2-data/effects.ts'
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
  if (target.scForm==='odin'||target.scForm==='dragoon')return ['Mechanical','Armored','Heroic']
  if (target.scForm==='brutalisk'||target.scForm==='leviathan')return ['Massive','Armored','Biological']
  if (isSc2Kind(target.kind)) return crossAttributes(target.kind, SC2_TERRAN_STATS[target.kind].attributes)
  if (target.kind === 'firebat') return ['Armored', 'Biological']
  if (target.kind === 'medic') return ['Light', 'Biological']
  return D[target.kind].building ? ['Armored', 'Mechanical', 'Structure'] : ['Armored', 'Mechanical']
}

export function canMedivacHealTarget(world: Pick<World,'rules'|'isAlly'|'sees'>, medivac: Actor, target: Actor): boolean {
  const allied = world.rules ? world.isAlly(medivac.team, target.team) : target.team === medivac.team
  return allied && target !== medivac && target.ready && !target.hidden && !target.invulnerable &&
    target.garrisonId === undefined && target.hp < target.maxHp && target.damage < target.hp + target.shields &&
    !D[target.kind].building && inTerranHealingLayer(target) && targetAttributes(target).includes('Biological') &&
    world.sees(medivac.team, target)
}

export class Sc2Combat {
  private readonly world: World
  private readonly movement: Movement
  private readonly timing: CombatTiming
  private readonly passives: CombatPassives
  private readonly lastAlert = new Map<number, number>()
  // Correlation is visual only, not part of a strike or the lockstep hash.
  private readonly releases = new WeakMap<Strike,NonNullable<FX['wcContact']>>()
  private immediateShot?: {strike: Strike, event: FX}

  constructor(world: World, movement: Movement) {
    this.world = world
    this.movement = movement
    this.passives = new CombatPassives(world)
    this.timing = new CombatTiming(world,s=>this.launch(s),s=>this.impact(s))
  }

  stepWeapons(): void {
    this.timing.step()
    this.passives.step()
    if(this.world.rules!=='warcraft')return
    for(const e of this.world.actors){
      const swing=e.scShot
      if(!swing)continue
      const target=this.world.find(swing.target)
      const valid=e.hp>0 && e.damage<e.hp+e.shields && !e.paused && !this.world.heroes.disarmed(e) &&
        e.scForm===swing.form && e.garrisonId===undefined && e.order?.action!=='move' &&
        (e.order?.action!=='attack'||e.order.target===swing.target) && target &&
        this.world.isEnemy(e.team,target.team) && this.world.canTarget(e.team,target)
      if(valid&&swing.due>this.world.tick)continue
      e.scShot=undefined;e.attackWindup=undefined
      if(!valid||!target||!isScHeroKind(e.kind))continue
      const w=this.pickWeapon(e,target)?.weapon
      if(!w||distance(e,target)>w.range+D[target.kind].r+24)continue
      const base=SC_HERO_SPECS[e.kind],lo=base.minDamage,hi=base.maxDamage
      const roll=lo+Math.floor(deterministicUnitFloat(this.world.tick,e.id,target.id)*(hi-lo+1))
      e.flash=4
      this.dealWeaponHit(e,e,{...w,damage:w.damage+roll-base.damage},target)
    }
  }
  stateHash(h:number): number {
    if(this.world.rules==='warcraft')for(const e of this.world.actors) {
      if(e.scShot)h=hashMix(hashMix(hashMix(h,e.id),e.scShot.target),e.scShot.due)
      if(e.scWeapon)h=hashMix(hashMix(h,e.id),Math.round(e.scWeapon.damage*100))
      if(e.scIllusion||e.scCreepRadius||e.scSilenceDetection)h=hashMix(hashMix(hashMix(h,e.id),e.scCreepRadius+e.scSilenceDetection),Math.round(e.scDamageScale*100))
    }
    return this.passives.stateHash(this.timing.stateHash(h))
  }

  private launch(s:Strike):void {
    const {cause} = wcImpact(s.a,s.weapon)
    const prev = this.world.events.at(-1)
    const aim = s.weapon.weaponType === 'artillery' ? s.aim : s.target
    this.world.emit('shot',s.a,aim,cause,this.shotStyleFor(s.a,s.weapon),splashRadius(s.weapon) || undefined,
      undefined,undefined,(s.due-s.released)/HZ,s.weapon.slot)
    const launched = this.world.events.at(-1)
    if (!launched || launched === prev || launched.type !== 'shot') return
    if (s.autocast) {
      launched.orb = s.autocast.orb
      launched.attackSpellId = s.autocast.id
    }
    // Bind the actual weapon slot at release. A later upgrade, morph or
    // death must never change an in-flight projectile into another ability.
    if(!launched.attackSpellId){
      const tech=this.world.upgrades[s.a.team]
      switch(s.a.kind){
        case 'wc3_echm':launched.attackSpellId=s.weapon.slot===1?'Acor':'Alit';break
        case 'wc3_nwe2':case 'wc3_nwe3':launched.attackSpellId='Alit';break
        case 'wc3_hrtt':if(s.weapon.slot===2)launched.attackSpellId='Aroc';break
        case 'wc3_ocat':if(tech?.has('Robf'))launched.attackSpellId='Abof';break
        case 'wc3_uzg2':launched.attackSpellId='Afra';break
        case 'wc3_unp1':case 'wc3_unp2':launched.attackSpellId='Afr2';break
        case 'wc3_ufro':if(tech?.has('Rufb') && D[s.target.kind].building)launched.attackSpellId='Afrz';break
      }
    }
    if (launched.id!=null) this.releases.set(s,{
      shot:launched.id,weapon:s.a.kind.slice(4)+':'+s.weapon.slot,
      ...(launched.orb ? {orb:launched.orb} : {}),
      ...(launched.attackSpellId ? {attackSpellId:launched.attackSpellId} : {}),
    })
    if (s.due === s.released) {
      launched.hitDamage = 0
      this.immediateShot = {strike: s, event: launched}
    }
  }

  private impact(s:Strike):void {
    const immediate = this.immediateShot?.strike === s ? this.immediateShot.event : undefined
    this.immediateShot = undefined
    const {a,target,weapon,raw} = s
    const w = this.world
    if (!w.rules) return
    if (target.kind === 'sc2_marauder' && weapon.weaponType !== 'normal' && directSpecAttack(weapon) &&
        absorbedByMirror(w,target,a.team,s.from)) return
    const {cause,deathType,element} = wcImpact(a,weapon)
    const center = weapon.weaponType === 'artillery' ? s.aim : target
    const hit = (t:Actor, amount:number, type = weapon.attackType, primary = false) => {
      const before = t.damage
      const secondary=type==='spells' && weapon.attackType!=='spells'
      const damage = factionRound(w,w.sc2Data.teamCatalogs,a,t,amount,
        secondary ? weapon.attackType : type,weapon.weaponType!=='normal',secondary?0:1)
      if (damage<=0) return
      t.accumulateDamage(damage,cause,deathType)
      if (t.damage <= before) return
      if (w.isEnemy(a.team,t.team)) {
        if (primary) {
          w.heroes.onHit(a,t,t.damage - before,type,weapon.weaponType === 'normal')
          if (t.damage > before) this.passives.strike(a,t)
        } else w.heroes.creditHit(a,t)
      }
      const contact = primary && a.kind==='wc3_hgyr' && weapon.slot===2 ? 'wc_impact_bomb' :
        primary && a.kind==='wc3_echm' && weapon.slot===1 ? 'wc_impact_acid' : 'wc_impact'
      const recorded = recordImpact(w,{id:a.id,team:a.team,...s.from},t,before,cause,deathType,element,contact,
        primary ? this.releases.get(s) : undefined)
      if (recorded && primary && immediate) immediate.hitDamage = t.lastHitDamage
      if (primary && s.autocast && t.damage > before) w.heroes.impactAutocastStrike(a,t,s.autocast)
      if (recorded && w.isEnemy(a.team,t.team)) this.notifyHurt(t)
    }
    const gap = Math.max(0,distance(center,target) - D[target.kind].r)
    const fraction = !gap ? 1 : weapon.splash?.find(r=>gap <= r.radius)?.fraction ?? 0
    if (availableTarget(target) && fraction) hit(target,raw * fraction,weapon.attackType,true)
    if (weapon.weaponType === 'mbounce') wcBounce(w,a,target,weapon,raw,hit)
    if (weapon.weaponType === 'mline') wcLine(w,a,target,weapon,s.from,raw,hit)
    if (splashRadius(weapon)) {
      wcSplash(w,a,target,weapon,center,raw,hit)
      if (weapon.splashTargets.includes('tree')) w.heroes.destroyTrees(center,splashRadius(weapon))
    }
    this.passives.ground(a,center)
    wcAreaProc(w,a,target,center,s.released,hit,(id,t)=>{
      w.emitSpell(a,id,t,.58,0,t,'hit',t,undefined,undefined,false,{spellArt:'recipient'})
    })
  }

  private attackRate(a:Actor):number {
    const stim = a.stimTicks > 0 ? 1.5 : 1
    return this.world.rules ? Math.max(.2,stim * this.world.heroes.attackRate(a)) : stim
  }

  speedFactor(e: Actor): number {
    let f = e.speedBonus
    if (this.world.upgrades[e.team]?.has('march')) f *= 1.12
    if (e.firebat) f *= e.firebat.mobility
    if (e.stimTicks > 0) f *= 1.5
    if (e.afterburnerTicks > 0) f *= 1.7
    if (e.slowTicks > 0) f *= 0.5
    return f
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
    let bonus = rangeBonus + (this.world.rules ? this.world.heroes.rangeBonus(attacker) : 0)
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

  // Ancients and the enlarged SC melee hero have collision radii larger
  // than their nominal melee reach. Contact must suffice in hard collision.
  private baseRange(a:Actor, weapon:Sc2WeaponSpec):number {
    const rawRange = a.ugcRangeOverride !== undefined && a.ugcRangeOverride > 0 ? a.ugcRangeOverride : weapon.range
    return this.world.rules && (isWc3Kind(a.kind) || a.hero)
      ? Math.max(rawRange,D[a.kind].r + 5) : rawRange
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
    if (this.world.rules && isWc3Kind(attacker.kind)) {
      const tree = attacker.kind === 'wc3_emtg' && this.world.heroes.wieldingTree(attacker)
      const orb = target.flying && attacker.hero && this.world.heroes.hasAttackOrb(attacker)
      const weapon = wcWeapon(attacker,target,this.world.upgrades[attacker.team],tree,orb)
      return weapon && (target.resource || weaponAllowed(target,weapon.attackType,this.world.heroes))
        ? {weapon,airSlot:false} : null
    }
    if (this.world.rules && !weaponAllowed(target,combatCategory(attacker),this.world.heroes)) return null
    if(attacker.scWeapon)return this.matchesLayer(attacker.scWeapon,target)?{weapon:attacker.scWeapon,airSlot:false}:null
    const list = SC2_TERRAN_STATS[attacker.kind].weapons
    for (let i = 0; i < list.length; i++) {
      if (this.matchesLayer(list[i], target)) {
        return {weapon: list[i], airSlot: i > 0}
      }
    }
    return null
  }

  private damagePerRound(attacker: Actor, weapon: Sc2WeaponSpec, target: Actor, fraction: number): number {
    const attrs = targetAttributes(target)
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
    if (this.world.rules) {
      perHit += this.world.heroes.attackBonus(attacker) + wcBonus(attacker, this.world.upgrades[attacker.team], 'attack')
      return factionRound(this.world,this.world.sc2Data.teamCatalogs,attacker,target,
        perHit*fraction,combatCategory(attacker),weapon.range>=90)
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
      (weapon.splash && weapon.splash.length > 0 && (!('weaponType' in weapon) || weapon.weaponType !== 'mbounce'))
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
    if (attacker.scForm==='brutalisk'||k==='scx_ling') return 'melee'
    if (attacker.scForm==='leviathan'||k==='scx_hunter') return 'acid'
    if (attacker.scForm==='hyperion') return 'laser'
    if (attacker.scForm==='dragoon') return 'plasma'
    if (isWc3Kind(k)) {
      const attack = WC3_UNIT_SPECS[k].weaponSlots.find(w => w.id === weapon.id)
      const effRange = attacker.ugcRangeOverride !== undefined && attacker.ugcRangeOverride > 0 ? attacker.ugcRangeOverride : weapon.range
      if ((attack ? attack.weaponType === 'normal' : weapon.range < 60) && effRange < 90) return 'melee'
      if (k === 'wc3_uloc') return 'wc_blight'
      if (attack?.attackType === 'siege') return 'wc_lob'
      if (k === 'wc3_hrif' || k === 'wc3_hgyr') return 'gauss'
      if (k === 'wc3_ucry' || k === 'wc3_ubsp' || k === 'wc3_unec') return 'wc_blight'
      if (attack?.attackType === 'pierce' || k === 'wc3_Emoo' || k === 'wc3_Nbrn') return 'wc_arrow'
      return 'plasma'
    }
    if (k.startsWith('scx_hero_')) {
      if (weapon.range < 80) return 'melee'
      if (k === 'scx_hero_cinder') return 'gauss'
      if (k === 'scx_hero_bastion') return attacker.scForm==='odin'?'siege':'gauss'
      if (k === 'scx_hero_marshal') return 'gauss'
      if (k === 'scx_hero_shade') return 'snipe'
      return isSc2ZergKind(k) ? 'acid' : 'plasma'
    }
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
      const prevDmg = victim.damage
      const totalVitals = victim.hp + victim.shields
      if (this.world.rules && prevDmg>=totalVitals) return
      if (this.world.rules) {
        for (let i=0;i<hits && victim.damage<totalVitals;i++) {
          const amount=this.damagePerRound(attacker,weapon,victim,frac)
          if (amount<=0) break
          victim.accumulateDamage(amount,cause,deathType)
        }
      } else victim.accumulateDamage(this.damagePerRound(attacker,weapon,victim,frac)*hits,cause,deathType)
      if (this.world.rules && victim.damage > prevDmg && this.world.isEnemy(attacker.team, victim.team)) {
        this.world.heroes.onHit(attacker,victim,victim.damage - prevDmg,combatCategory(attacker),weapon.range < 90)
      }
      if (this.world.rules) {
        if (!recordImpact(this.world,attacker,victim,prevDmg,cause,deathType,undefined,false)) return
        this.world.emit('hit',victim,undefined,cause,undefined,undefined,visualEffect)
      } else if (prevDmg < totalVitals && victim.damage >= totalVitals) {
        if (this.world.isAlly(attacker.team, victim.team)) victim.noKillCredit = true
        else attacker.kills++
      }
      if (
        weapon.slows && this.world.rosterFor(attacker.team) === 'sc2' &&
        isCombatTeam(attacker.team) &&
        this.world.upgrades[attacker.team].has('concussive_shells') &&
        !targetAttributes(victim).includes('Massive') &&
        !D[victim.kind].building
      ) {
        victim.slowTicks = Math.max(victim.slowTicks, Math.round(1.5 * HZ))
      }
      if (this.world.isEnemy(attacker.team, victim.team)) this.notifyHurt(victim)
    }

    hitTarget(primary, 1)
    // Secondary bullets use the same roll, but neither copy item effects nor
    // proc another splash. Resolve each victim's own armor before the hit.
    const splash=this.world.rules&&(attacker.hero||attacker.scForm==='brutalisk')?this.world.heroes.heroSplash(attacker):undefined
    if(splash){
      const victims=this.world.actors.filter(v=>v!==primary&&v.hp>0&&!v.hidden&&!v.invulnerable&&v.garrisonId===undefined&&
        v.flying===primary.flying&&this.world.isEnemy(attacker.team,v.team)&&distance(primary,v)<=splash.radius)
        .sort((a,b)=>distance(primary,a)-distance(primary,b)||a.id-b.id).slice(0,splash.count)
      for(const v of victims){
        const before=v.damage
        v.accumulateDamage(this.damagePerRound(attacker,weapon,v,splash.fraction),cause,deathType)
        if(recordImpact(this.world,attacker,v,before,cause,deathType)){
          this.world.heroes.creditHit(attacker,v)
          if(attacker.hero)heroCue(this.world,attacker,'scx_bastion_e',v,'pulse',.25,primary)
        }
      }
    }
    if (!this.world.rules) this.world.emit('hit', primary, undefined, cause, undefined, undefined, visualEffect)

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
    if (!spec.weapons.length && !e.scWeapon && !e.molotovEnabled) return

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
    const sightR = e.sight ?? D[e.kind].sight
    let best: Actor | undefined
    let bestScore = Infinity
    for (const t of this.world.actors) {
      if (!this.world.isEnemy(e.team, t.team) || t.hp <= 0 || t.garrisonId !== undefined) continue
      const picked = this.pickWeapon(e, t)
      if (!picked) continue
      const wRange = this.baseRange(e,picked.weapon) + extraR
      const minR = picked.weapon.minRange ?? 0
      const dist = distance(origin, t)
      const edge = dist - D[t.kind].r
      if (minR > 0 && edge < minR) continue
      const scanLimit = pinned ? wRange : isWc3Kind(e.kind)
        ? Math.max(wRange,WC3_UNIT_SPECS[e.kind].acquire) : Math.max(wRange, ENGAGE_RANGE, sightR * 0.85)
      if (dist > Math.max(sightR, wRange + 40) || edge > scanLimit) continue
      const priority = military(t) || D[t.kind].damage > 0 ? 0 : !D[t.kind].building ? 90 : 140
      const airPriority = e.kind === 'wc3_ugar' && e.preferAir && t.flying
      const score = edge - (e.focus === t.id ? 24 : 0) + priority - (airPriority ? 1000 : 0)
      if (score >= bestScore) continue
      if (!this.world.canTarget(e.team, t)) continue
      bestScore = score; best = t
    }
    return best
  }

  stepSpecialPassives(e: Actor): void {
    const vitScale = durability(e.kind, this.world.rules)
    const scAbilScale = ruleAbilityScale(false, this.world.rules, e.hero)
    // 0a. Zerg passive biological regeneration (+0.38 HP/sec across all Zerg units & buildings)
    if (!e.kind.startsWith('scx_') && !e.scForm && isSc2ZergKind(e.kind) && e.hp > 0 && e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + (0.3828 * vitScale) / HZ)
    }

    // 0b. Protoss plasma shield regeneration (after ~7.14s / 10 game-s out of combat, +2.8 Shields/sec)
    if (e.maxShields > 0 && e.shields < e.maxShields && e.outOfCombatTicks >= Math.round((10 / 1.4) * HZ)) {
      e.shields = Math.min(e.maxShields, e.shields + (2.8 * vitScale) / HZ)
    }

    // 0c. Protoss Mothership Cloaking Field (cloaks nearby friendly units & structures within 5.0 grids)
    if (e.kind === 'sc2_mothership' && e.ready) {
      const r = 5 * SC2_SCALE
      for (const ally of this.world.actors) {
        if (ally === e || !(this.world.rules ? this.world.isAlly(e.team,ally.team) : ally.team === e.team) || ally.hp <= 0 || ally.kind === 'sc2_mothership') continue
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
      e.hp = Math.min(e.maxHp, e.hp + (20 * vitScale) / HZ)
    }

    if (e.kind === 'sc2_medivac') this.stepMedivacHeal(e, scAbilScale)

    if (e.kind === 'sc2_widow_mine') this.stepSentinelMissile(e, scAbilScale)

    // 4. Cyclone Lock-On tracking missile stream while moving!
    if (e.kind === 'sc2_cyclone' && e.lockTicks > 0 && e.lockTargetId !== undefined) {
      const locked = this.world.find(e.lockTargetId)
      if (!locked || distance(e, locked) > SC2_LOCK_TETHER || !this.world.canTarget(e.team, locked)) {
        e.lockTicks = 0
        e.lockTargetId = undefined
      } else {
        e.lockTicks--
        e.angle = detAtan2(locked.y - e.y, locked.x - e.x)
        if (this.world.tick % 10 === 0) {
          const streamScale = this.world.rules === 'warcraft' ? .65 : 1
          this.world.emitAbility('lock_on','shot', e, locked, 'explosive', 'missile')
          directImpact(this.world,e,locked,14 * streamScale,'explosive','blast')
          this.notifyHurt(locked)
        }
      }
    }

    // 5. Bunker garrisoned infantry fire out from Bunker position with +1 grid range!
    if (e.kind === 'sc2_bunker' && e.ready && e.cargoIds.length > 0) {
      for (const cid of e.cargoIds) {
        const soldier = this.world.findAny(cid)
        if (!soldier || (this.world.rules && this.world.heroes.disarmed(soldier))) continue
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
            const flameScale = this.world.rules === 'warcraft' ? .65 : 1
            // A passenger has no visible actor to play its continuous jet.
            // Rate-limit the bunker outlet to the flame emitter's lifespan.
            if((this.world.tick+soldier.id)%4===0)this.world.emit('shot',e,nearFoe,'fire','flame')
            directImpact(this.world,soldier,nearFoe,dmg * flameScale,'fire','fire')
            e.flash = 4
            this.notifyHurt(nearFoe)
          }
          continue
        }
        const target = this.acquireSc2(soldier, e, SC2_SCALE, true)
        if (!target) continue
        const picked = this.pickWeapon(soldier, target)
        if (!picked || soldier.cooldown > 0) continue
        const cdFactor = 1 / this.attackRate(soldier)
        soldier.cooldown = Math.max(1, Math.round(picked.weapon.cd * cdFactor * HZ))
        e.flash = 4
        this.dealWeaponHit(soldier, e, picked.weapon, target)
      }
    }
  }

  private stepMedivacHeal(medivac: Actor, scale: number): void {
    const previous = medivac.healingTarget
    medivac.healingTarget = undefined
    const order = medivac.order
    const range = 4.5 * SC2_SCALE
    let patient: Actor | undefined
    if (order?.action === 'heal') {
      patient = this.world.find(order.target)
      if (!patient || !canMedivacHealTarget(this.world, medivac, patient)) {
        medivac.finish()
        return
      }
      if (distance(medivac, patient) > range) {
        if (medivac.sc2Data) this.world.sc2Data.physics.stepMoveTo(medivac, patient, range - 4)
        else this.movement.go(medivac, patient, range - 4, this.speedFactor(medivac))
        return
      }
    } else if (order?.action !== 'move' && medivac.energy >= 1 && sc2AutocastEnabled(medivac, 'medivac_heal')) {
      let lowestRatio = 1
      for (const ally of this.world.actors) {
        if (distance(medivac, ally) > range || !canMedivacHealTarget(this.world, medivac, ally)) continue
        const ratio = ally.hp / ally.maxHp
        if (ratio < lowestRatio) {
          lowestRatio = ratio
          patient = ally
        }
      }
    }
    if (!patient || medivac.energy < 1) return

    const heal = Math.min(patient.maxHp - patient.hp, 12.6 * scale / HZ)
    patient.hp += heal
    medivac.energy = Math.max(0, medivac.energy - heal / (3 * scale))
    medivac.angle = detAtan2(patient.y - medivac.y, patient.x - medivac.x)
    medivac.healingTarget = patient.id
    if (previous !== patient.id || this.world.tick % 4 === 0) {
      this.world.emitAbility('medivac_heal','shot', medivac, patient, 'impact', 'heal')
    }
    if (order?.action === 'heal' && patient.hp >= patient.maxHp) medivac.finish()
  }

  private sentinelTarget(mine: Actor, target: Actor): boolean {
    return !D[target.kind].building && target.damage < target.hp + target.shields &&
      this.world.isEnemy(mine.team, target.team) && this.world.canTarget(mine.team, target)
  }

  private stepSentinelMissile(mine: Actor, scale: number): void {
    const order = mine.order
    const manual = order?.action === 'ability' && order.ability === 'sentinel_missile'
    if (!mine.burrowed || mine.spellTicks > 0 && mine.spellAnim === 'Burrow') {
      if (manual && !mine.burrowed) mine.finish()
      return
    }
    if ((mine.abilityCds.get('sentinel_missile') ?? 0) > 0) return

    let victim: Actor | undefined
    if (manual) {
      const target = this.world.find(order.target)
      if (target && this.sentinelTarget(mine, target) && distance(mine, target) - D[target.kind].r <= SC2_MINE_TRIGGER) {
        victim = target
      }
      mine.finish()
    } else if (sc2AutocastEnabled(mine, 'sentinel_missile')) {
      let bestDistance = SC2_MINE_TRIGGER
      for (const foe of this.world.actors) {
        const edge = distance(mine, foe) - D[foe.kind].r
        if (edge > bestDistance || !this.sentinelTarget(mine, foe)) continue
        bestDistance = edge
        victim = foe
      }
    }
    if (!victim) return

    mine.abilityCds.set('sentinel_missile', 29 * HZ)
    mine.empRevealTicks = Math.max(mine.empRevealTicks, 3 * HZ)
    this.world.emitAbility('sentinel_missile','shot', mine, victim, 'explosive', 'missile', 1.75 * SC2_SCALE)
    directImpact(this.world, mine, victim, 125 * scale, 'explosive', 'blast', true)
    this.notifyHurt(victim)
    const splash = this.world.actors.filter(other =>
      other !== victim && other.team !== 2 && other.hp > 0 && !D[other.kind].building &&
      other.garrisonId === undefined && distance(victim, other) - D[other.kind].r <= 1.75 * SC2_SCALE,
    )
    const aoeCap = ruleAoeFactor(splash.length, this.world.rules)
    for (const other of splash) {
      directImpact(this.world, mine, other, 40 * scale * aoeCap, 'explosive', 'blast')
      this.notifyHurt(other)
    }
  }

  engage(e: Actor): void {
    if (e.kind === 'wc3_otrb' && !e.cargoIds.length) return
    if (e.sc2Data && !e.scWeapon) {
      this.world.sc2Data.weapons.engage(e)
      return
    }
    if (this.world.rules && (e.scShot || this.timing.windingUp(e) || this.world.heroes.disarmed(e))) return
    // Custom Firebat-07 inside SC2 match!
    if (e.firebat) {
      return this.engageCustomFirebat(e)
    }

    const order = e.order
    const explicit = order?.action === 'attack'
    let target = explicit ? this.world.find(order.target) : undefined
    const tree = target && this.world.rules && canAttackTree(e,target,this.world.upgrades[e.team])
    if (explicit && (!target || target.id === e.id || !(tree ? this.world.sees(e.team,target) : this.world.canTarget(e.team,target)))) {
      e.finish()
      return
    }

    // Patrol order pauses to fight nearby enemies, otherwise shuttles between origin and destination
    const patrolling = order?.action === 'patrol'
    const pinned = e.kind==='scx_hyperion' || order?.action === 'hold' || !e.mobile || (!e.flying && D[e.kind].speed <= 0)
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
    const wRange = this.baseRange(e,picked.weapon) + this.extraRange(e)
    const minR = picked.weapon.minRange ?? 0
    const edge = distance(e, target) - D[target.kind].r

    const wallReach = wRange >= 90 ? undefined : meleeWallReach(e,target,specSingleMelee(picked.weapon))
    const beyondRange = edge > wRange && !touchingWall(e,target,wallReach)
    if (beyondRange || (minR > 0 && edge < minR)) {
      if (!pinned && beyondRange) {
        const approach = D[target.kind].r + Math.max(12,wRange-4)
        this.movement.go(e,target,Math.max(approach,wallReach??0),this.speedFactor(e))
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
    const rate = this.attackRate(e)
    const garrisonRate = e.kind === 'wc3_otrb' ? Math.max(1,e.cargoIds.length) : 1
    const baseCd = e.ugcCooldownOverride !== undefined && e.ugcCooldownOverride > 0 ? e.ugcCooldownOverride : picked.weapon.cd
    e[cdField] = Math.max(1, Math.round(baseCd * HZ / (rate * garrisonRate)))
    if(this.world.rules && e.hero && isScHeroKind(e.kind)){
      this.world.heroes.breakStealth(e)
      e.outOfCombatTicks=0
      const due=this.world.tick+Math.min(e.cooldown,Math.ceil(SC_HERO_SPECS[e.kind].damagePoint*HZ/rate))
      e.scShot={due,target:target.id,form:e.scForm}
      e.attackWindup={due,rate,slot:1}
      return
    }
    if (this.world.rules && isWc3Kind(e.kind)) {
      this.timing.start(e,target,picked.weapon as Wc3Weapon,rate)
      return
    }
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
    const lvlBonus = (1 + 0.12 * this.weaponLevel(e.team, 'infantry')) * (this.world.rules === 'warcraft' ? .65 : 1)
    for (const victim of this.world.actors) {
      const isForceAlly = explicit && target !== undefined && victim.id === target.id && victim.id !== e.id
      if ((!this.world.isEnemy(e.team, victim.team) && !isForceAlly) || victim.team === 2 || victim.hp <= 0 || victim.flying || victim.garrisonId !== undefined) continue
      if (!state.covers(victim.x - e.x, victim.y - e.y, D[victim.kind].r)) continue
      const prevDmg = victim.damage
      const totalVitals = victim.hp + victim.shields
      directImpact(this.world,e,victim,damage * lvlBonus,'fire','fire')
      if (this.world.isAlly(e.team, victim.team) && prevDmg < totalVitals && victim.damage >= totalVitals) {
        victim.noKillCredit = true
      }
      if (this.world.isEnemy(e.team, victim.team)) this.notifyHurt(victim)
    }
  }
}
