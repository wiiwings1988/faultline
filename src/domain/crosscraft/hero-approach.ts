import {hashMix, hashStr} from '../../units/det-math.ts'
import {campaignSpell} from './sc-hero-skills.ts'
import {castPointTicks} from './hero-windup.ts'
import type {HeroAction} from '../../units/sc-hero-catalog.ts'
import type {Actor,Order} from '../actor.ts'
import {distance} from '../path.ts'
import {D,HZ,heroCastReach,type Command,type Pos} from '../shared.ts'
import {isPresent,type HeroHost} from './hero-state.ts'

interface PendingCast {
  actor:Actor
  team:number
  targetTeam?:number
  order:Order
  command:Command
  action:HeroAction
  deadline:number
}

export type CastDestination = Pos & {reach:number}

/** Never retain a target's position across loss of vision. Route ownership is
 * represented by a normal move order. Replacing that order cancels the cast. */
export class CastApproach {
  private readonly w:HeroHost
  private readonly pending = new Map<number,PendingCast>()

  constructor(w:HeroHost) { this.w = w }

  private destination(actor:Actor,action:HeroAction,cmd:Command):CastDestination | undefined {
    const team = actor.team
    const reach = action.range ?? 0
    if (action.targeting === 'unit') {
      const target = this.w.find(cmd.target)
      if (!target || !isPresent(target)) return
      const ally = this.w.isAlly(team,target.team)
      if ((action.aim === 'ally' && !ally) || (action.aim === 'enemy' && ally)) return
      if (!ally && (!this.w.isEnemy(team,target.team) || !this.w.canTarget(team,target))) return
      if (ally && !this.w.sees(team,target)) return
      return {x:target.x,y:target.y,reach:heroCastReach(reach,target,action.id.split(':')[2])}
    }
    if (action.targeting !== 'point' || !Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return
    const point = {x:cmd.x!,y:cmd.y!,reach}
    if (point.x < 0 || point.y < 0 || point.x > this.w.nav.width || point.y > this.w.nav.height) return
    if (!this.w.sees(team,point)) return
    return point
  }

  has(actor:Actor) {
    return this.pending.get(actor.id)?.order === actor.order && !!actor.order
  }

  begin(actor:Actor,action:HeroAction,cmd:Command):boolean {
    if (!actor.mobile || actor.burrowed || actor.morphTarget || !D[actor.kind].speed ||
        actor.order?.action === 'build' || !action.range || action.targeting === 'instant') return false
    const target = this.destination(actor,action,cmd)
    if (!target || distance(actor,target) <= target.reach) return false
    this.cancel(actor)
    const order:Order = {action:'move',x:target.x,y:target.y,ability:action.id}
    actor.finish(true)
    actor.sc2Data?.cancelWeaponSwing()
    actor.enqueue(order)
    this.pending.set(actor.id,{
      actor,team:actor.team,order,action,
      targetTeam:action.targeting==='unit' ? this.w.find(cmd.target)?.team : undefined,
      command:{...cmd,ids:[actor.id]},
      deadline:this.w.tick + 45 * HZ,
    })
    return true
  }

  cancel(actor:Actor) {
    const cast = this.pending.get(actor.id)
    if (!cast) return
    this.pending.delete(actor.id)
    if (cast.order === actor.order) actor.finish()
  }

  step(resume:(actor:Actor,cmd:Command)=>void,blocked:(actor:Actor)=>boolean) {
    for (const cast of this.pending.values()) {
      const {actor,team,order,action,command,deadline} = cast
      if (actor.order !== order || !isPresent(actor) || actor.team !== team || deadline <= this.w.tick ||
          actor.paused || actor.uncommandable || this.w.defeatedTeams.has(team)) {
        this.cancel(actor)
        continue
      }
      const target = this.destination(actor,action,command)
      if (!target || (action.targeting==='unit' && this.w.find(command.target)?.team!==cast.targetTeam)) {
        this.cancel(actor)
        this.w.setNote(team,'目标已失去视野或离开战场')
      } else if (distance(actor,target) <= this.releaseReach(cast,target)) {
        if (blocked(actor)) continue
        this.cancel(actor)
        resume(actor,command)
      } else {
        order.x = target.x
        order.y = target.y
      }
    }
  }

  private releaseReach(cast:PendingCast,p:CastDestination) {
    if (cast.action.targeting!=='unit' || !cast.action.id.startsWith('hero:cast:')) return p.reach
    const b=this.w.find(cast.command.target)
    if (!b?.moving) return p.reach
    // Don't start at the very edge while pursuing a receding target. Use its
    // observed displacement only, never the destination of a hidden order.
    const retreat=distance(cast.actor,p)-distance(cast.actor,{x:cast.order.x!,y:cast.order.y!})
    const spell=campaignSpell(cast.action.id.slice('hero:cast:'.length),cast.action.level)
    const ticks=spell?Math.round(spell.wind*HZ):castPointTicks(cast.actor.kind)
    return p.reach-Math.min(p.reach*.3,Math.max(0,retreat)*ticks)
  }

  stateHash(h:number) {
    for (const {actor,action,command,order,deadline,targetTeam} of this.pending.values()) {
      h=hashMix(h,targetTeam??-1)
      h = hashMix(hashStr(h,action.id),actor.id)
      h = hashMix(hashMix(h,command.target ?? 0),deadline)
      h = hashMix(hashMix(h,Math.round(order.x! * 16)),Math.round(order.y! * 16))
    }
    return h
  }
}
