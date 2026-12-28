import type {Actor} from '../actor.ts'
import type {World} from '../world.ts'
import type {Sc2Engine} from '../sc2-economy.ts'
import {D,HZ,matchesAbilityProfile} from '../shared.ts'
import {distance} from '../path.ts'
import {isBiological,isPresent} from './hero-state.ts'
import {talent,type Talent} from './abilities.ts'

function busy(w:World,a:Actor) {
  const job=a.harvester
  return !a.ready || !isPresent(a) || a.paused || a.uncommandable || a.morphTarget || a.burrowed ||
    a.castAbility || a.attackWindup || w.heroes.casting(a) || w.heroes.stunned(a) ||
    job?.chopping || job?.activelyWorking || job?.cargo || job?.gasCargo ||
    a.orders.some(o=>['harvest','return_cargo','build','repair','load','ability'].includes(o.action))
}

const danger=(a:Actor,enemies:readonly Actor[])=>enemies.some(b=>D[b.kind].damage>0 &&
  distance(a,b)<=Math.max(235,D[b.kind].range+80))

/** The caller has already removed lumber crews and units assigned to the
 * ferry. Only an expendable summon or a badly wounded fighting ghoul may
 * save a knight. In safety keep permanent troops and let the aura work. */
export function deathPactTarget(w:World,a:Actor,t:Talent,army:readonly Actor[],enemies:readonly Actor[]) {
  if(a.kind!=='wc3_Udea' || a.hp>a.maxHp*.38 || a.energy<t.mana)return
  const fighting=danger(a,enemies)
  let best:Actor|undefined
  let bestScore=0
  for(const b of army){
    const summon=b.kind==='wc3_uske' || b.kind==='wc3_uskm'
    if(!summon && !(fighting && b.kind==='wc3_ugho' && b.hp<=b.maxHp*.4))continue
    if(b.team!==a.team || b.hero || b.invulnerable || b.godMode || busy(w,b) || b.order?.action==='move' ||
       distance(a,b)>t.range || !w.sees(a.team,b) || !matchesAbilityProfile(a,b,'AUdp',true))continue
    // The donor must survive the cast point and yield meaningful life.
    if(b.timedLifeMax && b.timedLifeTicks<=HZ)continue
    const gain=Math.min(a.maxHp-a.hp,(b.hp-b.damage)*t.power)
    if(gain<Math.min(a.maxHp*.08,a.hp))continue
    const score=gain+(summon?a.maxHp:0)
    if(score>bestScore){best=b;bestScore=score}
  }
  return best
}

export function undeadSupport(w:World,engine:Sc2Engine,team:number,army:readonly Actor[],enemies:readonly Actor[],ready:readonly Actor[]){
  let bodies:ReturnType<typeof w.heroes.corpsesFor>|undefined
  for(const a of army){
    const kind=a.kind
    if(kind!=='wc3_ugho' && kind!=='wc3_uabo' && kind!=='wc3_unec' && kind!=='wc3_uobs')continue
    if(a.team!==team || busy(w,a) || a.order?.action==='move' || w.heroes.silenced(a))continue
    const issue=(id:string,point?:{x:number,y:number})=>{
      const ability='hero:cast:'+id
      if(a.abilityCds.has(ability))return
      engine.issue({action:'ability',ids:[a.id],ability,x:point?.x,y:point?.y},team)
    }
    if(kind==='wc3_uobs'){
      const heal=talent('Arpl')!,mana=talent('Arpm')!
      const recipients=ready.filter(b=>b.mobile && b.ready && isPresent(b) && isBiological(b) && w.isAlly(team,b.team))
      if(recipients.some(b=>distance(a,b)<=heal.radius && b.maxHp-b.hp>=heal.power))issue('Arpl')
      else if(recipients.some(b=>distance(a,b)<=mana.radius && b.maxEnergy-b.energy>=mana.power))issue('Arpm')
      continue
    }
    const raise=kind==='wc3_unec'
    if(raise){
      if(!enemies.some(b=>distance(a,b)<420))continue
    }else if(a.hp>=a.maxHp*.7 || a.outOfCombatTicks<2*HZ || danger(a,enemies))continue
    const id=raise?'Arai':kind==='wc3_uabo'?'Acn2':'Acan'
    const spell=talent(id)!
    if(a.abilityCds.has('hero:cast:'+id) || spell.mana>a.energy ||
       (spell.requires && !w.upgrades[team].has(spell.requires)))continue
    if(!bodies){
      // Another spell may still be winding up from the previous decision.
      // Exclude its point without exposing bodies outside current vision.
      const claimed=ready.filter(b=>b.order?.ability==='hero:prepare:Arai').map(b=>b.order!)
      bodies=w.heroes.corpsesFor(team).filter(b=>!claimed.some(o=>o.x===b.x && o.y===b.y))
    }
    const reach=raise?spell.range:spell.radius
    const body=bodies.filter(b=>distance(a,b)<=reach).sort((l,r)=>distance(a,l)-distance(a,r)||l.id-r.id)[0]
    if(!body)continue
    issue(id,raise?body:undefined)
    // Reserve a body only for this decision, never change the corpse ledger.
    if(w.heroes.casting(a)||a.abilityCds.has('hero:cast:'+id))bodies=bodies.filter(b=>b.id!==body.id)
  }
}
