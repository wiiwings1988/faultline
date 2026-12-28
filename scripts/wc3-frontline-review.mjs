// A controlled first-contact comparison, separate from the lobby playthroughs.
// Same open strip and mirrored orders. No hero, tech or reinforcement bonuses.
import {Sim} from '../src/domain/sim.ts'
import {D,HZ,trainingCost} from '../src/domain/shared.ts'
const groups=[
  ['wc_human','wc3_hfoo'],['wc_orc','wc3_ogru'],
  ['wc_undead','wc3_ugho'],['wc_nightelf','wc3_earc'],
]
const opponents=[['terran','sc2_marine'],['zerg','sc2_zergling'],['protoss','sc2_zealot']]
const native=process.argv.includes('--native-prices')
const priceFor=(k,rules)=>trainingCost(k,native?undefined:rules)+(D[k].gas??0)
const equalSupply=process.argv.includes('--supply')
const batch=k=>k==='sc2_zergling'?2:1
function probe(rules,left,right) {
  const sides=[left,right].map(([race,k])=>{
    const price=priceFor(k,rules)
    const n=equalSupply?12/D[k].pop:Math.floor(600/price)*batch(k)
    return [race,k,n]
  })
  const seats=sides.map(([race],team)=>({team,side:team,slotIndex:1,race,name:race,rules,kind:'human',aiProfile:'none'}))
  const forces=[[],[]]
  const driver={
    init(w){
      for(const [team,[,kind,size]] of sides.entries()){
        for(let i=0;i<size;i++){
          const rows=Math.min(6,size)
          const x=team?1000+34*Math.floor(i/rows):620-34*Math.floor(i/rows)
          const y=436+36*(i%rows-(rows-1)*.5)
          forces[team].push(w.add(kind,team,{x,y}))
        }
      }
    },
    step(){},snapshot(){return {}},
  }
  const sim=new Sim('sc2','training','sc2',left[0],right[0],'none',driver,seats,'legacy',17,true)
  for(const [team,squad] of forces.entries()){
    sim.command({action:'advance',x:team?575:1045,y:436,ids:squad.map(a=>a.id)},team)
  }
  const count=()=>forces.map(s=>s.filter(a=>a.hp>0).length)
  for(let i=0;i<45*HZ&&count().every(n=>n>0)&&sim.winner===null;i++){
    sim.step()
    sim.flushEvents()
  }
  const cost=sides.map(([,k,n])=>Math.ceil(n*priceFor(k,rules)/batch(k)))
  return {rules,units:[left[1],right[1]],cost,counts:sides.map(a=>a[2]),pop:sides.map(([,k,n])=>D[k].pop*n),alive:count(),seconds:sim.tick/HZ}
}
for(const rules of ['warcraft','starcraft'])for(const side of groups)for(const foe of opponents){
  const result=probe(rules,side,foe)
  const mirrored=probe(rules,foe,side)
  console.log(JSON.stringify({...result,reversed:mirrored.alive.reverse()}))
}
