import type {Actor} from '../actor.ts'
import type {World} from '../world.ts'
import type {Sc2Engine} from '../sc2-economy.ts'
import {D,HZ,isCombatTeam} from '../shared.ts'
import {distance} from '../path.ts'
import {SC2_ABILITIES,isSc2ZergKind} from '../../units/sc2-terran.ts'

/** A queen gets at most one command per decision. Injured defenders take
 * precedence over injecting a base which is already producing larvae. */
export function tendBrood(w:World,engine:Sc2Engine,team:number,bases:Actor[],ready:Actor[],enemies:Actor[]){
  const queens=ready.filter(a=>a.kind==='sc2_queen' && !a.paused && !a.uncommandable &&
    !w.heroes.stunned(a) && !w.heroes.silenced(a))
  const healFloor = w.rules === 'warcraft' ? 120 : 60
  const findPatient = (queen:Actor) => ready.filter(u=>(isSc2ZergKind(u.kind) || u.hero) &&
      u.maxHp-u.hp>=healFloor &&
      distance(queen,u)<=SC2_ABILITIES.transfusion.range!+D[queen.kind].r+D[u.kind].r)
    .sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0]
  const assigned=new Set<number>()
  for(const hall of bases){
    const queen=queens.filter(q=>!assigned.has(q.id)).sort((a,b)=>distance(a,hall)-distance(b,hall))[0]
    if(!queen)break
    assigned.add(queen.id)
    const cast=(ability:string,target:Actor)=>engine.issue({ids:[queen.id],action:'ability',ability,target:target.id},team)
    const threatened=enemies.some(e=>isCombatTeam(e.team) && (distance(e,hall)<480 || distance(e,queen)<480))
    if(threatened && queen.energy>=50){
      const patient=findPatient(queen)
      if(patient){cast('transfusion',patient);continue}
    }
    const reach=SC2_ABILITIES.spawn_larva.range!+D[queen.kind].r+D[hall.kind].r
    if(distance(queen,hall)>reach){
      if(!threatened && (!queen.moving || w.tick%(10*HZ)===0)) {
        engine.issue({ids:[queen.id],action:'move',x:hall.x,y:hall.y},team)
      }
      continue
    }
    if(queen.energy>=25 && hall.injectTicks<=0 &&
        ready.filter(a=>a.kind==='sc2_larva' && distance(a,hall)<240).length<=16)cast('spawn_larva',hall)
  }
  for(const queen of queens){
    if(assigned.has(queen.id) || queen.energy<50)continue
    if(!enemies.some(e=>isCombatTeam(e.team) && distance(e,queen)<520))continue
    const patient=findPatient(queen)
    if(patient)engine.issue({ids:[queen.id],action:'ability',ability:'transfusion',target:patient.id},team)
  }
}
