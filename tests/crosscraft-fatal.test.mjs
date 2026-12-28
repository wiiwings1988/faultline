import test from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {HZ} from '../src/domain/shared.ts'
import {spellImpact} from '../src/domain/crosscraft/combat-impact.ts'
import {applyFrameDelta,encodeFrameDelta} from '../src/platform/net-protocol.ts'

function match(ai=false,teams=[0,1]){
  const seats=teams.map((team,index)=>({
    team,side:index%2,slotIndex:1+Math.floor(index/2),race:index%2?'zerg':'wc_undead',
    rules:'warcraft',name:String(team),kind:ai?'ai':'human',aiProfile:ai?'full':'none',
  }))
  return new Sim('sc2',teams.length>2?'coastal':'training','sc2','wc_undead','zerg',
    ai?'full':'none',undefined,seats,'legacy',19)
}

test('a full undead versus zerg match reaches strategic defeat from the real opening, with visible casualties',()=>{
  const sim=match(true)
  const w=sim.world
  const dead=new Set()
  let hits=0,bodies=0,spells=0
  for(let i=0;i<720*HZ && sim.winner===null;i++){
    sim.step()
    for(const f of w.events){
      if(f.type==='hit' && f.hitDamage>0)hits++
      if(f.type==='spell')spells++
      if(f.type==='blast'){
        assert.ok(!dead.has(f.subject.id),'duplicate loss for '+f.subject.id)
        dead.add(f.subject.id)
        if(f.corpseUntil){
          assert.ok(f.corpseUntil>w.tick)
          bodies++
        }
      }
    }
    sim.flushEvents()
  }
  assert.notEqual(sim.winnerSide,null,'no result by 12 minutes')
  assert.ok(w.defeatedTeams.has(1-sim.winnerSide))
  assert.ok(!w.defeatedTeams.has(sim.winnerSide))
  assert.ok(spells>0 && hits>20 && bodies>0)
  assert.ok(w.kills[0]+w.kills[1]>0 && w.kills[0]+w.kills[1]<=dead.size)
  const frozen=sim.stateHash()
  sim.step()
  assert.equal(sim.stateHash(),frozen)
})

test('an actual frost nova command carries the spell element, health-capped damage and credit through the next step',()=>{
  const sim=match(),w=sim.world
  const hero=w.add('wc3_Ulic',0,{x:980,y:600})
  for(let i=0;i<90*HZ && hero.energy<125;i++)sim.step()
  assert.ok(hero.energy>=125)
  const target=w.add('sc2_marine',1,{x:1100,y:600})
  w.refresh()
  const hp=target.hp
  sim.command({ids:[hero.id],action:'ability',ability:'hero:learn:AUfn'})
  sim.command({ids:[hero.id],action:'ability',ability:'hero:cast:AUfn',target:target.id})
  for(let i=0;i<7;i++)sim.step()
  assert.equal(target.damage,0)
  assert.equal(target.hp,hp)
  sim.step()
  assert.ok(target.hp<=0)
  const report=sim.frame(0)
  const blast=report.fx.find(f=>f.type==='blast' && f.subject?.id===target.id)
  assert.equal(blast.hitElement,'frost')
  assert.equal(blast.hitDamage,hp)
  assert.equal(Math.abs(blast.hitAngle),Math.PI)
  assert.equal(report.kills,1)
  assert.equal(hero.kills,1)
  assert.equal(report.corpses.find(c=>c.id===target.id).until,blast.corpseUntil)
})

test('only the actual lethal seat scores, allied splash never pays and a late hit cannot steal a kill',()=>{
  const sim=match(false,[0,1,3,6]),w=sim.world
  const striker=w.add('wc3_Ofar',3,{x:480,y:450})
  const friend=w.add('wc3_Hblm',0,{x:455,y:450})
  const enemy=w.add('wc3_hpea',6,{x:520,y:455})
  const ally=w.add('wc3_hpea',0,{x:520,y:480})
  spellImpact(w,striker,enemy,enemy.hp,'AOcl')
  assert.equal(spellImpact(w,friend,enemy,50,'AHfs'),false)
  spellImpact(w,striker,ally,ally.hp,'ANvc')
  sim.step()
  assert.equal(w.kills[3],1)
  assert.equal(w.kills[0],0)
  assert.equal(striker.kills,1)
  const f=w.events.find(f=>f.type==='blast' && f.subject?.id===enemy.id)
  assert.equal(f.deathType,'electrocute')
  assert.equal(w.events.filter(e=>e.type==='blast' && e.subject?.id===ally.id).length,1)
})

test('corpse flags, fog, cargo and raising share one body and deltas remove it',()=>{
  const sim=match(),w=sim.world
  const wagon=w.add('wc3_umtw',0,{x:710,y:720})
  const necro=w.add('wc3_unec',0,{x:750,y:715})
  const attacker=w.add('wc3_Hblm',0,{x:670,y:720})
  const bodies=['wc3_hfoo','wc3_uban','wc3_emtg','wc3_hgry','wc3_ewsp','wc3_Hpal']
    .map((kind,i)=>w.add(kind,1,{x:730,y:720+24*i}))
  for(const b of bodies)spellImpact(w,attacker,b,b.hp,'AHfs')
  sim.step()
  const ground=sim.frame(0)
  const ids=bodies.map(b=>b.id)
  assert.deepEqual(ground.corpses.filter(b=>ids.includes(b.id)).map(b=>b.id),[ids[0]])
  const body=ground.corpses.find(b=>b.id===ids[0])
  assert.equal(body.until-body.created,90*HZ)
  assert.equal(body.kind,'wc3_hfoo')
  sim.command({ids:[wagon.id],action:'ability',ability:'hero:cast:Amel'})
  const stored=sim.frame(0)
  assert.equal(stored.corpses?.some(b=>b.id===body.id)??false,false)
  const {patch:delta}=encodeFrameDelta(ground,stored)
  assert.deepEqual(applyFrameDelta(ground,delta).corpses,stored.corpses)
  sim.command({ids:[wagon.id],action:'ability',ability:'hero:cast:Amed'})
  const exposed=sim.frame(0)
  assert.equal(exposed.corpses.filter(b=>b.id===body.id).length,1)
  sim.command({ids:[necro.id],action:'ability',ability:'hero:cast:Arai',x:wagon.x,y:wagon.y})
  assert.equal(w.heroes.windupRemaining(necro),.5)
  for(let i=0;i<10;i++)sim.step()
  assert.equal(w.actors.filter(b=>b.kind==='wc3_uske').length,2)
  assert.ok(!sim.frame(0).corpses?.some(b=>b.id===body.id))
})

test('fog hides a distant shooter direction and a distant grave, without deleting the defender’s view',()=>{
  const sim=match(),w=sim.world
  const attacker=w.actorsForTeam(0).find(a=>a.kind==='wc3_uaco')
  const victim=w.actorsForTeam(1).find(a=>a.kind==='sc2_drone')
  assert.equal(w.sees(1,attacker),false)
  spellImpact(w,attacker,victim,victim.hp,'AUdc')
  sim.step()
  const ours=sim.frame(0,{preserveEvents:true}),theirs=sim.frame(1)
  const loss=theirs.fx.find(f=>f.type==='blast' && f.subject?.id===victim.id)
  assert.equal(loss.hitAngle,undefined)
  assert.equal(loss.hitElement,'death')
  assert.ok(!ours.corpses?.some(b=>b.id===victim.id))
  assert.ok(theirs.corpses.some(b=>b.id===victim.id))
})

test('a transport loss settles hidden passengers once in either creation order',()=>{
  for(const reversed of [true,false]){
    const sim=match(),w=sim.world
    const source=w.add('wc3_Ofar',0,{x:520,y:400})
    const make=kind=>w.add(kind,1,{x:640,y:400})
    const [ship,passenger]=reversed?[make('sc2_medivac'),make('sc2_marine')]:
      [make('sc2_marine'),make('sc2_medivac')].reverse()
    w.refresh()
    sim.command({ids:[passenger.id],action:'load',target:ship.id},1)
    sim.step()
    assert.equal(passenger.garrisonId,ship.id)
    spellImpact(w,source,ship,ship.hp+ship.shields,'ANfl')
    sim.step()
    assert.equal(w.kills[0],2)
    assert.equal(w.findAny(passenger.id),undefined)
    assert.ok(!sim.frame(0).corpses?.some(b=>b.id===passenger.id))
  }
})
