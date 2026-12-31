// Test-only staged fight. Cast and observe through the project's regular
// 20 Hz spell system. Do not supply particles or poses from the test driver.
import {World} from '../../../src/domain/world.ts'
import {Sc2Engine} from '../../../src/domain/sc2-economy.ts'
import {Movement} from '../../../src/domain/movement.ts'
import {Observer} from '../../../src/domain/observer.ts'
import {HZ} from '../../../src/domain/shared.ts'
import assert from 'node:assert/strict'

export function fixture(){
  const seats=['wc_orc','wc_human'].map((race,team)=>({
    team,side:team,slotIndex:1,kind:'human',rules:'warcraft',name:race,aiProfile:'none',race,
  }))
  const w=new World('training','sc2','sc2','wc_orc','wc_human','04A',seats)
  const engine=new Sc2Engine(w,new Movement(w)),observer=new Observer()
  const add=(kind,x,y,team=0)=>w.add(kind,team,{x,y})
  const hero=add('wc3_Obla',800,710)
  for(let i=0;i<60 && w.heroes.snapshot(hero,0).level<6;i++){
    const v=add('sc2_battlecruiser',930,690,1)
    w.heroes.creditHit(hero,v);v.hp=0;w.heroes.onDeath(v)
  }
  const issue=ability=>engine.issue({ids:[hero.id],action:'ability',ability},0)
  issue('hero:learn:AOww')
  hero.energy=hero.maxEnergy
  hero.angle=1.05
  add('wc3_ogru',677,756)
  add('wc3_oshm',720,596)
  add('wc3_hfoo',849,744,1)
  add('wc3_hfoo',776,656,1)
  add('wc3_hfoo',928,676,1)
  add('wc3_hfoo',991,745,1)
  w.refresh()
  w.events.length=0
  const frames=[]
  let born
  for(let i=0;i<=10*HZ;i++){
    if(i===6)issue('hero:cast:AOww')
    if(i)w.heroes.step()
    const frame=observer.frame(w,0)
    if(frame.fx.some(e=>e.type==='spell' && e.spellId==='AOww' && e.phase==='cast'))born=i
    const main=frame.entities.find(e=>e.id===hero.id)
    frames.push({tick:i,fx:frame.fx,entities:frame.entities,spin:!!main?.heroView?.spinning})
    if(born!==undefined){
      // Choreograph a known translation within the cast to check attachment.
      const f=Math.min(1,Math.max(0,((i+1-born)/HZ-2.3)/2.3))
      hero.x=800+86*(.5-.5*Math.cos(Math.PI*f))
      hero.y=710-28*Math.sin(Math.PI*f)
    }
    w.tick++
  }
  assert.ok(born>0,'No committed AOww from the actual engine')
  const cast=frames[born].fx.find(e=>e.spellId==='AOww'&&e.phase==='cast')
  assert.equal(cast.seconds,7)
  return {hero:hero.id,frames,born,hz:HZ,cast}
}
