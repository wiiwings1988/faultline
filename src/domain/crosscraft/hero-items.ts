import {hashMix} from '../../units/det-math.ts'
import {WC3_ABILITIES, WC3_ITEMS} from '../../units/wc3-catalog.ts'
import type {HeroAction} from '../../units/sc-hero-catalog.ts'
import {D, HZ, siteAllowed, type Command} from '../shared.ts'
import {distance} from '../path.ts'
import type {Actor} from '../actor.ts'
import {isBiological,isPresent,isTown,squadTeleport,type HeroHost} from './hero-state.ts'

interface UseTarget {
  targeting: HeroAction['targeting']
  aim?: HeroAction['aim']
  range?: number
  radius?: number
  description: string
}
export const useTargets: Record<string,UseTarget> = {
  stwp: {targeting:'unit', aim:'ally', range:65535, radius:220, description:'选择己方主基地，传送自身与附近队伍'},
  stel: {targeting:'unit', aim:'ally', range:65535, description:'将自己传送到友军身边'},
  ssan: {targeting:'unit', aim:'ally', range:263, description:'将己方部队送回基地并恢复生命'},
  spre: {targeting:'unit', aim:'ally', range:263, description:'将己方部队送回基地'},
  ritd: {targeting:'unit', aim:'ally', range:150, radius:169, description:'献祭己方普通单位，持续治疗周围友军'},
  hslv: {targeting:'unit', aim:'ally', range:210, description:'持续恢复友军生命，受到攻击时中断'},
  plcl: {targeting:'unit', aim:'ally', range:210, description:'持续恢复友军法力，受到攻击时中断'},
  tsct: {targeting:'point', aim:'point', range:145, radius:D.wc3_hwtw.r, description:'在附近的可建造位置展开一座哨塔'},
  tgrh: {targeting:'point', aim:'point', range:205, radius:D.wc3_ogre.r, description:'在附近的可建造位置展开一座兽人大厅'},
  skul: {targeting:'point', aim:'point', range:188, radius:WC3_ABILITIES.Ablp.levelStats[0].area*.375, description:'在目标位置铺设腐地，可供亡灵建造和恢复，未受建筑保护的部分可以驱散'},
  moon: {targeting:'instant',description:'令全场进入夜间，持续 30 秒'},
}

export function itemCooldown(id:string) {
  const ability = WC3_ITEMS[id].abilities[0]
  return WC3_ABILITIES[ability]?.levelStats[0]?.cooldownSec || (id === 'stwp' ? 30 : 10)
}

interface Recovery {
  actor:Actor
  hp:number
  mana:number
  remaining:number
  interruptible:boolean
}
export class ItemEffects {
  private readonly w:HeroHost
  private readonly recoveries = new Map<string,Recovery>()
  private readonly deployments = new Map<number,{duration:number,started:number}>()
  constructor(w:HeroHost) { this.w = w }

  private recover(unit:Actor,hp:number,mana:number,seconds:number,interruptible:boolean) {
    if ((hp > 0 && unit.hp >= unit.maxHp) || (mana > 0 && unit.energy >= unit.maxEnergy)) return false
    const remaining = seconds * HZ
    const key = unit.id + (hp ? ':hp' : ':energy')
    this.recoveries.set(key,{actor:unit,hp:hp/remaining,mana:mana/remaining,remaining,interruptible})
    return true
  }

  apply(caster:Actor,id:string,cmd:Command):boolean {
    const w = this.w
    const team = caster.team
    const target = useTargets[id]
    if (target?.targeting === 'point') {
      if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return false
      const at = {x:cmd.x!,y:cmd.y!}
      if (at.x < 0 || at.y < 0 || at.x > w.nav.width || at.y > w.nav.height ||
          distance(caster,at) > target.range! || !w.sees(team,at)) return false
      if (id === 'skul') {
        w.blightZones.push({...at,r:target.radius!,until:w.tick + 180 * HZ})
        w.emitSpell(caster,'Ablp',at,.8,target.radius!)
        return true
      }
      const kind = id === 'tsct' ? 'wc3_hwtw' : 'wc3_ogre'
      if (!siteAllowed(kind,at,w.actors,team,w.map,w.creep)) return false
      const site = w.add(kind,team,at)
      site.build = .1
      site.hp = Math.max(1,Math.round(site.maxHp * site.build))
      this.deployments.set(site.id,{duration:(id === 'tsct' ? 4 : 20) * HZ,started:w.tick})
      w.refresh()
      return true
    }
    if (id === 'moon') {
      if (w.moonUntil > w.tick) return false
      w.moonUntil = w.tick + HZ * 30
      for (const unit of w.actors) w.updateSight(unit)
      return true
    }
    if (id === 'sreg') {
      let affected = false
      for (const unit of w.actors) {
        if (isPresent(unit) && unit.mobile && isBiological(unit) && w.isAlly(unit.team,team) &&
            distance(unit,caster) <= 225 && this.recover(unit,225,0,45,true)) affected = true
      }
      return affected
    }
    const unit = w.find(cmd.target)
    if (!unit || !unit.ready || !isPresent(unit) || !w.isAlly(team,unit.team) ||
        distance(caster,unit) > (target.range ?? 0) + D[unit.kind].r) return false
    if (id === 'stel') return unit !== caster && squadTeleport(w,caster,unit,0,1)
    if (unit.team !== team && id !== 'hslv' && id !== 'plcl') return false
    if (id === 'stwp') {
      return isTown(unit.kind) && !unit.uprooted && !unit.flying && squadTeleport(w,caster,unit,220,16)
    }
    if (!unit.mobile || D[unit.kind].building || unit.burrowed || unit.morphTarget ||
        unit.order?.action === 'build' || unit.uncommandable) return false
    if (id === 'spre' || id === 'ssan') {
      const town = w.actorsForTeam(team).find(b=>b.ready && isTown(b.kind) && !b.uprooted && !b.flying)
      if (!town || !squadTeleport(w,unit,town,0,1)) return false
      if (id === 'ssan') this.recover(unit,300,0,15,false)
      return true
    }
    if (id === 'ritd') {
      if (unit.hero || unit.invulnerable || unit.godMode || !isBiological(unit) || unit.timedLifeMax) return false
      unit.noKillCredit = true
      unit.accumulateDamage(unit.hp + unit.shields + unit.barrierHp,'impact','eat')
      for (const ally of w.actors) {
        if (isPresent(ally) && ally.mobile && isBiological(ally) && w.isAlly(ally.team,team) &&
            distance(ally,caster) < target.radius!) this.recover(ally,175,0,45,false)
      }
      return true
    }
    if (id === 'hslv') return isBiological(unit) && this.recover(unit,400,0,45,true)
    if (id === 'plcl') return this.recover(unit,0,100,30,true)
    return false
  }

  step() {
    const w = this.w
    if (w.moonUntil && w.tick >= w.moonUntil) {
      w.moonUntil = 0
      for (const unit of w.actors) w.updateSight(unit)
    }
    for (let i = w.blightZones.length-1; i >= 0; i--) {
      if (w.blightZones[i].until <= w.tick) w.blightZones.splice(i,1)
    }
    for (const [id,entry] of this.deployments) {
      const site = w.find(id)
      if (!site || site.ready) {
        this.deployments.delete(id)
        continue
      }
      const fraction = Math.min(1,.1 + .9 * (w.tick - entry.started) / entry.duration)
      if (site.build < fraction) {
        site.hp = Math.min(site.maxHp,site.hp + site.maxHp * (fraction - site.build))
        site.build = fraction
      }
      if (site.ready) {
        this.deployments.delete(id)
        w.emit('ready',site)
      }
    }
    for (const [key,r] of this.recoveries) {
      if (r.actor.hp <= 0 || (r.interruptible && (r.actor.damage || r.actor.outOfCombatTicks === 0))) {
        this.recoveries.delete(key)
        continue
      }
      r.actor.hp = Math.min(r.actor.maxHp,r.actor.hp + r.hp)
      r.actor.energy = Math.min(r.actor.maxEnergy,r.actor.energy + r.mana)
      if (--r.remaining <= 0) this.recoveries.delete(key)
    }
  }

  stateHash(h:number) {
    h = hashMix(h,this.w.moonUntil)
    for (const zone of this.w.blightZones) {
      h = hashMix(hashMix(h,Math.round(zone.x * 16)),Math.round(zone.y * 16))
      h = hashMix(h,zone.until)
    }
    for (const [id,entry] of this.deployments) h = hashMix(hashMix(h,id),entry.started)
    for (const r of this.recoveries.values()) {
      h = hashMix(hashMix(h,r.actor.id),r.remaining)
      h = hashMix(hashMix(h,Math.round(r.hp * 1000)),Math.round(r.mana * 1000))
    }
    return h
  }
}
