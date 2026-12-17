import {coastalTerrain,coastalToWorld,type Scenario} from './shared.ts'
import type {World} from './world.ts'
import type {Economy} from './economy.ts'

/** Four HQ positions under the existing two-team ledgers. A map rehearsal,
 * not four independent players, neutral combat rules, or a new economy. */
export function setupCoastal(world:World,economy:Economy,scenario:Scenario):void{
  const map=coastalTerrain
  const mines=map.bases.map(base=>{
    return map.startOreOffsets.map(({x:dx,y:dy})=>world.add('ore',2,coastalToWorld(base.x+(base.team?-dx:dx),base.y+dy)))
  })
  for(const p of [...map.naturals,...map.expansions])for(const [dx,dy]of [[-28,-10],[0,-18],[28,-10]])world.add('ore',2,coastalToWorld(p.x+dx,p.y+dy))
  for(const [i,base]of map.bases.entries()){
    const h=coastalToWorld(base.x,base.y),direction=base.team?-1:1
    world.add('hq',base.team,h)
    world.add('bay',base.team,coastalToWorld(base.x+direction*95,base.y+(base.y<400?25:-25)))
    for(const ore of mines[i]){
      const worker=world.add('worker',base.team,{x:(ore.x+h.x)*.5,y:(ore.y+h.y)*.5})
      economy.harvest(worker,ore)
    }
    for(const [kind,dx,dy]of [['striker',84,64],['striker',117,64],['ranger',100,96]] as const){
      const p=coastalToWorld(base.x+direction*dx,base.y+(base.y<400?dy:-dy))
      const unit=world.add(kind,base.team,p);unit.angle=base.team?Math.PI:0
    }
  }
  if(scenario==='training'){
    for(const [dx,dy]of [[150,-25],[150,-55],[150,-85]])world.add('firebat',0,coastalToWorld(170+dx,575+dy)).angle=0
  }
}
