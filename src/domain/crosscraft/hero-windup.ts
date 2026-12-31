import {detAtan2,hashMix,hashStr} from '../../units/det-math.ts'
import {isScHeroKind,SC_HERO_SPECS} from '../../units/sc-hero-catalog.ts'
import {isWc3Kind,WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import type {Actor,Order} from '../actor.ts'
import {distance} from '../path.ts'
import {HZ,heroCastReach,type Command,type Kind} from '../shared.ts'
import {slotId,formId} from './sc-hero-skills.ts'
import type {Talent} from './abilities.ts'
import type {HeroCombat} from './hero-combat.ts'
import {isPresent,type HeroHost} from './hero-state.ts'

// Toggles, inventory and job changes don't borrow a unit's spell animation.
// Construction, sacrifice and boarding have their own order/occupancy clocks.
const immediate = new Set(['Adef','AEim','ANms','Ashm','Afzy','Apsh','Amic','Amil','Aent',
  'Alam','Asac','Auns','Amel','Amed','Aco2','Aco3','Adec','Aave','Arav','Amrf','Amcf'])

export function castPointTicks(kind:Kind):number {
  const spec=isWc3Kind(kind) ? WC3_UNIT_SPECS[kind] : isScHeroKind(kind) ? SC_HERO_SPECS[kind] : undefined
  return spec ? Math.round(spec.castPointSec*HZ) : 0
}

function pose(id:string) { return 'Spell:'+id }

interface Windup {
  actor:Actor
  kind:Kind
  team:number
  targetTeam?:number
  order:Order
  id:string
  spell:Talent
  automatic:boolean
  due:number
}

/** Hold a normal order until the authored cast point. There is no resource
 * debit, cooldown, damage or missile before release. The player can still
 * replace this order, and subsequent Shift orders remain behind it. */
export class CastWindups {
  private readonly w:HeroHost
  private readonly combat:HeroCombat
  private readonly active = new Map<number,Windup>()

  constructor(w:HeroHost,combat:HeroCombat) {
    this.w=w
    this.combat=combat
  }

  has(a:Actor) { return this.active.has(a.id) }
  remaining(a:Actor) {
    const cast=this.active.get(a.id)
    return cast && a.order === cast.order ? (cast.due-this.w.tick)/HZ : undefined
  }

  begin(a:Actor,id:string,t:Talent,cmd:Command,automatic=false):boolean {
    if (immediate.has(id) || t.effect==='form') return false
    const ticks=t.wind===undefined ? castPointTicks(a.kind) : Math.round(t.wind*HZ)
    if (!ticks || a.order?.action==='build') return false
    const unit=t.aim==='ally' || t.aim==='enemy' || t.aim==='either'
    const target=unit ? this.w.find(cmd.target) : undefined
    const point=t.aim==='point' ? {x:cmd.x!,y:cmd.y!} : target
    if ((unit && !target) || (point && distance(a,point)>heroCastReach(t.range,target,id))) return false
    // Repeating the exact same target before release must not restart
    // the clock forever. A new destination or a new spell still replaces it.
    const old=this.active.get(a.id)
    if (old && old.id===id && old.kind===a.kind && old.team===a.team && old.order===a.order &&
        old.order.target===target?.id && old.targetTeam===target?.team &&
        (t.aim!=='point' || old.order.x===cmd.x && old.order.y===cmd.y)) return true
    this.cancel(a)
    this.combat.interrupt(a)
    const resume=automatic ? a.orders.slice() : []
    const order:Order={action:'ability',ability:'hero:prepare:'+id,target:target?.id,
      x:t.aim==='point'?cmd.x:undefined,y:t.aim==='point'?cmd.y:undefined}
    a.finish(true)
    a.sc2Data?.cancelWeaponSwing()
    if(a.scShot){a.scShot=undefined;a.attackWindup=undefined}
    a.enqueue(order)
    for (const old of resume) a.enqueue(old)
    a.moving=false
    if (id.startsWith('scx_') && id!=='scx_shade_e') this.combat.campaign.breakStealth(a,id)
    a.spellAnim=pose(id)
    a.spellTicks=ticks+1
    if (point && (point.x!==a.x || point.y!==a.y)) a.angle=detAtan2(point.y-a.y,point.x-a.x)
    this.active.set(a.id,{actor:a,team:a.team,kind:a.kind,targetTeam:target?.team,
      id,spell:t,order,automatic,due:this.w.tick+ticks})
    return true
  }

  cancel(a:Actor) {
    const c=this.active.get(a.id)
    if (!c) return
    this.active.delete(a.id)
    if (c.order===a.order) a.finish()
    if (a.spellAnim===pose(c.id)) {
      a.spellAnim=undefined
      a.spellTicks=0
    }
  }

  cancelAutomatic(a:Actor,id:string) {
    const cast = this.active.get(a.id)
    if (cast?.automatic && cast.id === id) this.cancel(a)
  }

  step(released:(a:Actor,automatic:boolean)=>void) {
    const w=this.w
    for (const c of this.active.values()) {
      const {actor:a,id,order,spell:t,team}=c
      const target=w.find(order.target)
      const free=team===0 && w.cheats?.freeCast
      const cmd:Command={action:'ability',ability:'hero:cast:'+id,ids:[a.id],target:order.target,x:order.x,y:order.y}
      if (a.order!==order || !isPresent(a) || a.team!==team || a.kind!==c.kind || !a.ready ||
          a.paused || a.rootTicks || a.unsummoning || w.defeatedTeams.has(team) ||
          this.combat.stunned(a) || this.combat.castBlock(a,id) ||
          (!free && (a.energy<t.mana || t.cooldown>0 && a.abilityCds.has('hero:cast:'+slotId(id)))) ||
          (t.requires && !w.upgrades[team].has(t.requires) && !(team===0 && w.cheats?.freeTech)) ||
          formId(slotId(id),a.scForm)!==id || target?.team!==c.targetTeam || !this.combat.validTarget(a,id,t,cmd)) {
        this.cancel(a)
        continue
      }
      if (target && (target.x!==a.x || target.y!==a.y)) a.angle=detAtan2(target.y-a.y,target.x-a.x)
      if (w.tick<c.due) continue
      this.cancel(a)
      // A channel or teleport can clear the queue. Only preserve orders the
      // player appended after this cast, never the old movement it replaced.
      const tail=a.orders.slice()
      if (tail.length) a.finish(true)
      if (this.combat.cast(a,id,t,cmd)) released(a,c.automatic)
      else if (!c.automatic) w.setNote(team,'施法目标已离开范围或条件不再满足')
      if (a.team===team && isPresent(a)) for (const next of tail) a.enqueue(next)
    }
  }

  stateHash(h:number) {
    for (const c of this.active.values()) {
      h=hashStr(hashStr(hashMix(hashMix(h,c.actor.id),c.due),c.id),c.kind)
      h=hashMix(hashMix(hashMix(h,c.team),c.targetTeam??-1),c.automatic?1:0)
      h=hashMix(hashMix(h,c.order.target??0),c.spell.record?.level??1)
      h=hashMix(hashMix(h,Math.round((c.order.x??0)*16)),Math.round((c.order.y??0)*16))
    }
    return h
  }
}
