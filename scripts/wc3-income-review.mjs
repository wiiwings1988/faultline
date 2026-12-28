// Standard seat 1 on a normal start. Without AI, balances are net deposits
// because no train/build commands spend any of the starting resources.
//   node --experimental-strip-types scripts/wc3-income-review.mjs local ai protoss
import {readFile} from 'node:fs/promises'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ,military,installLocalRegion,isInSc2PowerMatrix} from '../src/domain/shared.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {isSc2WorkerKind} from '../src/units/sc2-terran.ts'
const map=process.argv[2]??'ashes'
if(!['local','ashes'].includes(map))throw Error('Use ashes or local')
if(map==='local')installLocalRegion(makeLocalRegion(await readWarcraftLayout(await readFile('参考/wc3-placeholder/raw/war3.w3mod:maps/frozenthrone/(2)echoisles.w3x'))))
const ai=process.argv[3]==='ai'
const races=process.argv[4]?.split(',')??['wc_human','wc_orc','wc_nightelf','wc_undead','terran','protoss','zerg']
for(const rules of ['warcraft','starcraft'])for(const race of races){
 const seats=['wc_human',race].map((race,team)=>({race,team,side:team,slotIndex:1,name:race,rules,kind:ai&&team?'ai':'human',aiProfile:team&&ai?'full':'none'}))
 const sim=new Sim('sc2',map,'sc2','wc_human',race,ai?'full':'none',undefined,seats,'legacy',1,true)
 const w=sim.world,start=[w.money[1],w.gas[1]]
 const samples=[]
 const t=ai?360:120
 for(let i=0;i<t*HZ && sim.winner===null;i++){
   sim.step()
   sim.flushEvents()
   if(w.tick%(60*HZ)===0){
     const own=w.actorsForTeam(1)
     const army=own.filter(a=>!a.hero&&military(a)&&!D[a.kind].building&&!isSc2WorkerKind(a.kind))
     samples.push(ai?[w.money[1],w.gas[1],army.length,own.filter(a=>isSc2WorkerKind(a.kind)).length]:[w.money[1]-start[0],w.gas[1]-start[1]])
   }
 }
 const own=w.actorsForTeam(1)
 console.log(map,rules,race,JSON.stringify(samples),ai?own.filter(a=>D[a.kind].building).map(a=>a.kind.slice(4)+(!a.ready?'*':'')+(race==='protoss'&&!isInSc2PowerMatrix(a,w.actors,1)?'!':'')).join(','):'')
}
