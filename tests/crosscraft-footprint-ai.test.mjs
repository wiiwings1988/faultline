import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {HZ,isFactionBase,placementRadius} from '../src/domain/shared.ts'
import {stepCrossAi} from '../src/domain/crosscraft/opponent.ts'
import {distance} from '../src/domain/path.ts'

// Isolate the selection decision: a projected route ending outside the
// foundation must not cause a wisp to reserve it and subsequently stall.
test('night elf AI requires access to the foundation itself before reserving a building',()=>{
  const race='wc_nightelf'
  const seats=[race,'wc_human'].map((race,team)=>({race,team,side:team,rules:'warcraft',slotIndex:1,
    name:race,kind:'ai',aiProfile:'none'}))
  const sim=new Sim('sc2','ashes','sc2','wc_nightelf','wc_human','none',undefined,seats,'legacy',1)
  const w=sim.world
  const hall=w.actorsForTeam(0).find(a=>isFactionBase(a.kind))
  for(const worker of w.actorsForTeam(0).filter(a=>a.kind==='wc3_ewsp')){
    worker.x=hall.x
    worker.y=hall.y
  }
  w.money[0]=5000
  w.gas[0]=5000
  const attempts=[]
  sim.sc2Engine.reserveBuild=(workers,kind,p,team)=>{
    attempts.push({workers,kind,p,team})
    return hall
  }
  w.nav.route=(_from,p)=>[{x:p.x+40,y:p.y}]
  w.tick=HZ
  stepCrossAi(w,sim.sc2Engine,0,'macro')
  assert.equal(attempts.length,0)
  w.nav.route=(_from,p)=>[{x:p.x,y:p.y}]
  w.tick+=HZ
  stepCrossAi(w,sim.sc2Engine,0,'macro')
  assert.ok(attempts.length>0)
  const {kind,p}=attempts[0]
  assert.ok(distance(p,hall)>=placementRadius(kind)+placementRadius(hall.kind)+12)
})
