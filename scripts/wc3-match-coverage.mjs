// Complete the matchup grid without replaying the four browser games or
// crosscraft-fatal.test.mjs's undead/Zerg game. All seats use ordinary AI.
import {Sim} from '../src/domain/sim.ts'
import {HZ} from '../src/domain/shared.ts'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'

const races=['wc_human','wc_orc','wc_undead','wc_nightelf']
const away=['terran','zerg','protoss']
const covered=new Set(['wc_human-protoss-warcraft','wc_undead-terran-warcraft',
 'wc_orc-zerg-starcraft','wc_nightelf-protoss-starcraft','wc_undead-zerg-warcraft'])
const index=Number(process.argv[2]), home=races[index]
assert.ok(home)
const root='.work/round7/matches'
await mkdir(root,{recursive:true})
for(const rules of ['warcraft','starcraft'])for(const rival of away) {
  const key=[home,rival,rules].join('-')
  if(covered.has(key))continue
  const seats=[home,rival].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,kind:'ai',aiProfile:'full',rules,
  }))
  const sim=new Sim('sc2','training','sc2',home,rival,'full',undefined,seats,'legacy',19)
  const w=sim.world
  const stats={key,home,rival,rules,peakPop:[0,0],level:[0,0],casts:[{},{}],deaths:{},soldiers:[[],[]],
    firstContact:null,damage:[0,0],timeline:[]}
  const units=[new Set(),new Set()]
  while (sim.winnerSide===null && w.tick<20*60*HZ) {
    sim.step()
    for(const e of w.events){
      if(e.team!==0 && e.team!==1) continue
      if(e.type==='hit' && e.hitDamage>0){
        stats.firstContact??=w.tick
        stats.damage[e.team]+=e.hitDamage
      }
      if(e.type==='spell' && e.phase==='cast') {
        const tally=stats.casts[e.team]
        tally[e.spellId]=(tally[e.spellId]??0)+1
      }
      if(e.type==='blast')stats.deaths[e.deathType]=(stats.deaths[e.deathType]??0)+1
    }
    sim.flushEvents()
    if(w.tick%(5*HZ))continue
    for(const t of [0,1]){
      const {pop,cap}=w.population(t)
      assert.ok(cap<=(rules==='warcraft'?100:200),key)
      assert.ok(w.money[t]>=0 && w.gas[t]>=0,key)
      stats.peakPop[t]=Math.max(stats.peakPop[t],pop)
      for(const a of w.actorsForTeam(t)){
        if(!a.ready) continue
        units[t].add(a.kind)
        if(a.hero){
          assert.equal(rules,'warcraft')
          stats.level[t]=Math.max(stats.level[t],w.heroes.snapshot(a,t)?.level??0)
        }
      }
    }
    if(w.tick%(60*HZ)===0) stats.timeline.push({tick:w.tick,balances:[0,1].map(t=>[w.money[t],w.gas[t],w.population(t).pop]),kills:w.kills.slice(0,2)})
  }
  stats.soldiers=units.map(s=>[...s])
  Object.assign(stats,{winner:sim.winnerSide,tick:w.tick,hash:sim.stateHash(),kills:w.kills.slice(0,2)})
  await writeFile(root+'/'+key+'.json',JSON.stringify(stats,null,2)+'\n',{flag:'wx'})
  console.log(key,stats.winner,w.tick/HZ,stats.peakPop,stats.level)
  if(sim.winnerSide===null)process.exitCode=1
}
