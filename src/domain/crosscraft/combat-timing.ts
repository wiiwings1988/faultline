import {hashMix, hashStr} from '../../units/det-math.ts'
import {WC3_ABILITIES,type Wc3Weapon} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {D, HZ, type Pos} from '../shared.ts'
import type {Sc2WorldHost} from '../sc2-data/state.ts'
import {wcRoll, wcWeapon, availableTarget, canAttackTree} from './combat-weapons.ts'
import {meleeWallReach,touchingWall,wcSingleMelee} from './melee-contact.ts'
import type {AutocastStrike} from './hero-autocast.ts'
import {spellMissileSpeed} from './hero-flight.ts'

export interface Swing {
  a:Actor
  target:Actor
  weapon:Wc3Weapon
  due:number
}
export interface Strike extends Swing {
  released:number
  from:Pos
  aim:Pos
  raw:number
  autocast?:AutocastStrike
}
type WeaponHost = Sc2WorldHost<Actor> & {
  sees(team:number,target:Pos):boolean
  heroes: {
    stunned(a:Actor):boolean
    disarmed(a:Actor):boolean
    wieldingTree(a:Actor):boolean
    hasAttackOrb(a:Actor):boolean
    rangeBonus(a:Actor):number
    attackBonus(a:Actor):number
    releaseAutocastStrike(a:Actor,target:Actor):AutocastStrike|undefined
  }
}

/** While winding up, orders, disability and loss of target can all cancel a hit.
 * Once released, a missile survives the attacker's death. Snapshot damage once
 * so every splash ring and bounce belongs to the same deterministic dice roll. */
export class CombatTiming {
  private readonly windup = new Map<number,Swing>()
  private readonly flight:Strike[] = []
  private readonly world:WeaponHost
  private readonly launch:(s:Strike)=>void
  private readonly impact:(s:Strike)=>void

  constructor(w:WeaponHost, launch:(s:Strike)=>void, impact:(s:Strike)=>void) {
    this.world = w
    this.launch = launch
    this.impact = impact
  }

  windingUp(a:Actor):boolean { return this.windup.has(a.id) }

  start(a:Actor, target:Actor, weapon:Wc3Weapon, rate:number):void {
    const ticks = Math.min(a.cooldown,Math.ceil(weapon.damagePoint * HZ / rate))
    const swing = {a,target,weapon,due:this.world.tick + ticks}
    if (ticks) {
      this.windup.set(a.id,swing)
      a.attackWindup = {due:swing.due,rate,slot:weapon.slot}
    } else this.release(swing)
  }

  private release(swing:Swing):void {
    const {a,target,weapon} = swing
    const w = this.world
    const raw = wcRoll(w.tick,a,weapon,w.upgrades[a.team]) + w.heroes.attackBonus(a) -
      (a.kind === 'wc3_emtg' && weapon.slot === 2 ? 1 : 0)
    a.flash = 4
    this.fire(swing,target,raw)
    // Aroc is a multi-target property of the upgraded AA weapon. It does
    // not grant the unmodified tank a second, instant spell attack.
    if (a.kind !== 'wc3_hrtt' || !target.flying || weapon.slot!==2) return
    const row = WC3_ABILITIES.Aroc.levelStats[0]
    const others = w.actors.filter(t => t!==target && t.flying && availableTarget(t) &&
      w.isEnemy(a.team,t.team) && distance(a,t)-D[t.kind].r<=row.area*.375 && w.canTarget(a.team,t))
      .sort((l,r)=>distance(a,l)-distance(a,r) || l.id-r.id)
    let budget=Number(row.data.B)-raw
    for (const t of others.slice(0,Number(row.data.C)-1)) {
      if(budget<=0)break
      const amount=Math.min(Number(row.data.A),budget)
      this.fire(swing,t,amount)
      budget-=amount
    }
  }

  private fire(swing:Swing,target:Actor,raw:number):void {
    const {a,weapon}=swing
    const autocast = a.hero || a.kind === 'wc3_ubsp' ? this.world.heroes.releaseAutocastStrike(a,target) : undefined
    const missile=weapon.weaponType!=='normal' && weapon.weaponType!=='instant' && weapon.missileSpeed>0
    const velocity = (autocast ? spellMissileSpeed(autocast.id) : undefined) ?? weapon.missileSpeed
    const flight=missile?Math.ceil(distance(a,target)*HZ/velocity):0
    const tick=this.world.tick
    const shot:Strike={...swing,target,raw,released:tick,due:tick+flight,from:{x:a.x,y:a.y},aim:{x:target.x,y:target.y},autocast}
    this.launch(shot)
    if (flight) this.flight.push(shot)
    else this.impact(shot)
  }

  step():void {
    const w = this.world
    for (const [id,swing] of this.windup) {
      const {a,target,weapon,due} = swing
      const tree = canAttackTree(a,target,w.upgrades[a.team])
      const cancelled = !a.ready || a.paused || a.hidden || a.hp <= 0 || a.garrisonId !== undefined ||
        a.focus !== target.id || (a.kind === 'wc3_otrb' && !a.cargoIds.length) ||
        w.heroes.disarmed(a) || w.heroes.stunned(a) || (!tree && !availableTarget(target))
      if (!cancelled && due > w.tick) continue
      this.windup.delete(id)
      a.attackWindup = undefined
      const selected = !cancelled && wcWeapon(a,target,w.upgrades[a.team],
        a.kind === 'wc3_emtg' && w.heroes.wieldingTree(a),target.flying && a.hero && w.heroes.hasAttackOrb(a))
      const edge = distance(a,target) - D[target.kind].r
      const effRange = a.ugcRangeOverride !== undefined && a.ugcRangeOverride > 0 ? a.ugcRangeOverride : weapon.range
      const reach = effRange >= 90 ? undefined : meleeWallReach(a,target,wcSingleMelee(weapon))
      const range = Math.max(effRange,D[a.kind].r+5)+w.heroes.rangeBonus(a)
      const outOfRange = reach!==undefined && edge>range
        ? !touchingWall(a,target,reach) : edge>effRange+w.heroes.rangeBonus(a)+Math.max(15,D[a.kind].r)
      if (!selected || selected.id !== weapon.id || !(tree ? w.sees(a.team,target) : w.canTarget(a.team,target)) || outOfRange) {
        a.cooldown = 0
        continue
      }
      this.release(swing)
    }
    let keep = 0
    for (const shot of this.flight) {
      if (shot.due > w.tick) this.flight[keep++] = shot
      else if (availableTarget(shot.target) || shot.weapon.weaponType === 'artillery') this.impact(shot)
    }
    this.flight.length = keep
  }

  stateHash(h:number):number {
    const mix = (s:Swing) => {
      h = hashStr(hashMix(hashMix(hashMix(h,s.a.id),s.target.id),s.due),s.weapon.id)
    }
    for (const swing of this.windup.values()) mix(swing)
    for (const s of this.flight) {
      mix(s)
      h = hashMix(hashMix(h,s.released),Math.round(s.raw * 100))
      if (s.autocast) {
        const {id, spell, team, targetTeam} = s.autocast
        h = hashMix(hashMix(hashStr(h,id),team),targetTeam)
        h = hashMix(h,spell.record?.level ?? 1)
      }
      for (const n of [s.aim.x,s.aim.y,s.from.x,s.from.y]) h = hashMix(h,Math.round(n * 64))
    }
    return h
  }
}
