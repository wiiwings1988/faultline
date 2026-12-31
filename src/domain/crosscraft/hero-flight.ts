import {hashMix,hashStr} from '../../units/det-math.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {HZ,matchesAbilityProfile} from '../shared.ts'
import type {Talent} from './abilities.ts'
import {isPresent,type HeroHost} from './hero-state.ts'

// PLACEHOLDER_WC3: Missilespeed from the supplied units/*abilityfunc.txt.
// Convert distance once, using the same 48:128 scale as the cast ranges.
const speed = new Map([
  ['AHtb',1000],['ACtb',1000],['AUdc',1100],['AEsh',1200],
  ['AHfa',1500],['ANba',1050],['ANia',1000],['Apxf',900],
  ['ANfa',1500],['ANab',700],['Aens',1500],['ACen',1500],['Aweb',1500],['Afak',1500],
])

export function spellMissileSpeed(id:string):number | undefined {
  const authored = speed.get(id)
  return authored === undefined ? undefined : authored * .375
}

interface Missile {
  source:Actor
  team:number
  target:Actor
  targetTeam:number
  friendly:boolean
  id:string
  spell:Talent
  due:number
}

/** Unit-locked shots keep their release time through movement, loss of
 * sight, or death of the source. Never emit new target coordinates into fog. */
export class SpellFlights {
  private shots:Missile[]=[]
  launch(w:HeroHost,source:Actor,target:Actor,id:string,spell:Talent) {
    const velocity=spellMissileSpeed(id)
    if (!velocity) return
    const ticks=Math.max(1,Math.ceil(distance(source,target)*HZ/velocity))
    this.shots.push({source,target,team:source.team,targetTeam:target.team,id,spell,
      friendly:w.isAlly(source.team,target.team),due:w.tick+ticks})
    return ticks/HZ
  }

  step(w:HeroHost,impact:(shot:Missile)=>void) {
    let keep=0
    for (const shot of this.shots) {
      if (shot.due>w.tick) {
        this.shots[keep++]=shot
        continue
      }
      const {source,target,team,targetTeam,id,spell,friendly}=shot
      if (!isPresent(target) || target.invulnerable || target.team!==targetTeam || source.team!==team ||
          !(friendly ? w.isAlly(team,targetTeam) : w.isEnemy(team,targetTeam)) ||
          !matchesAbilityProfile(source,target,id,friendly,spell.record?.level)) continue
      impact(shot)
    }
    this.shots.length=keep
  }

  stateHash(h:number) {
    for (const s of this.shots) {
      h=hashStr(hashMix(hashMix(h,s.source.id),s.target.id),s.id)
      h=hashMix(hashMix(hashMix(h,s.team),s.targetTeam),s.due)
      h=hashMix(hashMix(h,s.spell.record?.level??1),s.friendly?1:0)
    }
    return h
  }
}
