import assert from 'node:assert/strict'
import test from 'node:test'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ} from '../src/domain/shared.ts'
import {isAltar} from '../src/domain/crosscraft/hero-state.ts'
import {sc2TrainList} from '../src/units/sc2-terran.ts'

// Only run the economy until the first hero emerges. Travel, prerequisite
// power and time waiting for a decision or free food are separate from work.
for(const race of ['wc_human','wc_orc','wc_undead','wc_nightelf','terran','protoss','zerg']){
  test(race+' / ordinary opening, actual altar construction and first hero training clocks',()=>{
    const seats=[race,'terran'].map((r,team)=>({race:r,team,side:team,slotIndex:1,name:r,
      kind:'ai',aiProfile:team===0?'macro':'none',rules:'warcraft'}))
    const sim=new Sim('sc2','training','sc2',race,'terran','none',undefined,seats,'legacy',19)
    const w=sim.world
    let altar,firstBuild,ready,training,hero
    for(let i=0;i<240*HZ && !hero;i++){
      sim.step()
      sim.flushEvents()
      altar??=w.actorsForTeam(0).find(a=>isAltar(a.kind))
      if(!altar)continue
      if(altar.build>0)firstBuild??=w.tick
      if(altar.ready)ready??=w.tick
      if(altar.factory?.progress>0){
        training??=w.tick
        assert.ok(altar.freeRecruit)
      }
      hero=w.actorsForTeam(0).find(a=>a.hero)
    }
    assert.ok(altar?.ready && hero && firstBuild && training,JSON.stringify({race,firstBuild,ready,training,note:w.note}))
    console.log(race,altar.kind,hero.kind,{firstBuild,ready,training,emerged:w.tick})
    assert.equal(D[altar.kind].time,60)
    assert.equal(ready-firstBuild+1,60*HZ)
    assert.equal(w.tick-training+1,55*HZ)
    const recruits=sc2TrainList(altar.kind)
    assert.equal(recruits.length,4)
    assert.ok(recruits.every(c=>D[c.kind].time===55 && D[c.kind].pop===5))
    assert.equal(altar.freeRecruit,undefined)
    assert.ok(!Object.values(w.cheats).some(Boolean))
  })
}
