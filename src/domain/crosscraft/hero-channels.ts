import {hashMix, hashStr} from '../../units/det-math.ts'
import type {Actor,Order} from '../actor.ts'
import {distance} from '../path.ts'
import {HZ,type Pos} from '../shared.ts'
import {isPresent,type HeroHost} from './hero-state.ts'

interface Channel {
  caster:Actor
  order:Order
  id:string
  team:number
  until:number
  next:number
  interval:number
  target?:Actor
  targetTeam?:number
  valid?:()=>boolean
  friendly?:boolean
  tether:number
  pulse?:(tick:number) => boolean | void
  finish?:(complete:boolean) => void
  signature?:()=>number
  signal?:Pos
}

/** One channel per caster. Ordinary move/stop orders, silence, death and
 * interrupted tethers terminate it using the same cleanup as natural expiry. */
export class SpellChannels {
  private readonly w:HeroHost
  private readonly active = new Map<number,Channel>()
  constructor(world:HeroHost) { this.w = world }

  has(a:Actor,id?:string) {
    const current = this.active.get(a.id)
    return !!current && (id === undefined || current.id === id)
  }

  begin(a:Actor,id:string,seconds:number,options:Partial<Pick<Channel,'target'|'tether'|'pulse'|'finish'|'interval'|'signature'|'valid'|'signal'>>) {
    this.end(a,false)
    // Keep the channel at the head of the same queue that owns movement.
    // Shift orders wait behind it. A replacement (including an external
    // taunt, teleport or conversion) changes the head and breaks the spell.
    const order:Order = {action:'ability',ability:'hero:channel:' + id}
    a.finish(true)
    a.enqueue(order)
    a.moving = false
    const interval = options.interval ?? HZ
    this.active.set(a.id,{caster:a,id,order,team:a.team,until:this.w.tick + Math.round(seconds * HZ),
      next:this.w.tick + interval,interval,tether:0,...options,
      targetTeam:options.target?.team,
      friendly:options.target && this.w.isAlly(a.team,options.target.team)})
  }

  end(a:Actor,complete:boolean) {
    const channel = this.active.get(a.id)
    if (!channel) return
    this.active.delete(a.id)
    if (a.order === channel.order) a.finish()
    channel.finish?.(complete)
    // A disappearing tether must not reveal the newly hidden endpoint.
    const t = channel.target
    const visible = t && isPresent(t) && (this.w.isAlly(a.team,t.team) ?
      this.w.sees(a.team,t) : this.w.canTarget(a.team,t)) ? t : undefined
    this.w.emitSpell(a,channel.id,channel.signal ?? visible ?? a,0,0,visible,'end',channel.signal ?? a,undefined,undefined,!complete)
    a.spellTicks = 0
    a.spellAnim = undefined
  }

  endOnTarget(target:Actor,dispel?:'harmful'|'beneficial') {
    for (const c of this.active.values()) {
      if (c.target !== target) continue
      // Possession is broken by interrupting the caster. It is not an
      // ordinary buff to steal from the prospective host.
      if (dispel && (c.id==='Aps2' || c.friendly !== (dispel==='beneficial'))) continue
      this.end(c.caster,false)
    }
  }

  step(blocked:(a:Actor) => boolean,magicAllowed:(target:Actor)=>boolean) {
    const w = this.w
    for (const c of this.active.values()) {
      const {caster:a,target} = c
      if (!isPresent(a) || a.team !== c.team || a.paused || blocked(a) || a.order !== c.order ||
          target && (!isPresent(target) || target.team!==c.targetTeam || distance(a,target) > c.tether ||
            c.valid && !c.valid() ||
            c.id==='Amls' && !target.flying ||
            (c.friendly ? !w.isAlly(a.team,target.team) || !w.sees(a.team,target) :
              !w.isEnemy(a.team,target.team) || !w.canTarget(a.team,target) || !magicAllowed(target)))) {
        this.end(a,false)
        continue
      }
      a.spellAnim = a.kind.startsWith('wc3_') || c.id.startsWith('scx_') ? 'Channel:' + c.id : 'Spell'
      a.spellTicks = 2
      if (w.tick >= c.next) {
        c.next += c.interval
        if (c.pulse?.(w.tick) === false || target && !isPresent(target)) {
          this.end(a,false)
          continue
        }
      }
      if (w.tick >= c.until) this.end(a,true)
    }
  }

  stateHash(h:number) {
    for (const [id,c] of this.active) {
      h = hashStr(hashMix(hashMix(h,id),c.team),c.id)
      if(c.signature) h=hashMix(h,c.signature())
      if(c.target) h=hashMix(hashMix(h,c.friendly ? 1 : 0),c.targetTeam ?? -1)
      h = hashMix(hashMix(hashMix(h,c.next),c.until),c.target?.id ?? 0)
    }
    return h
  }
}
