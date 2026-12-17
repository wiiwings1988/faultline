import {mapLayout,type Scenario} from './shared.ts'
import type {World} from './world.ts'
import type {Economy} from './economy.ts'

/** Maintain the two team ledgers. All four outposts have local mining. */
export function setupStorm(world:World,economy:Economy,scenario:Scenario){
  const layout=mapLayout('storm')
  const mines=layout.ores.map(p=>world.add('ore',2,p))
  for(const [i,site] of layout.starts.entries()){
    const sign=site.team?-1:1
    const local=(dx:number,dz:number)=>({x:site.x+sign*dx,y:site.y+sign*dz})
    const hq=world.add('hq',site.team,site)
    const bay=world.add('bay',site.team,layout.bays[i])
    if(hq.factory)hq.factory.rally={...layout.ores[7*i+3]}
    if(bay.factory)bay.factory.rally=local(392,-70)
    for(let j=1;j<=5;j++){
      const ore=mines[7*i+j]
      const worker=world.add('worker',site.team,{x:site.x+.61*(ore.x-site.x),y:site.y+.61*(ore.y-site.y)})
      economy.harvest(worker,ore)
    }
    const heading=site.team?Math.PI:0
    for(const [kind,dx,dz] of [['striker',130,91],['striker',202,112],['ranger',273,113]] as const){
      world.add(kind,site.team,local(dx,dz)).angle=heading
    }
    if(i===0 && scenario==='training'){
      for(const dz of [-106,-36,34])world.add('firebat',0,local(350,dz)).angle=heading
    }
  }
}
