import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Group} from 'three'
import {Session} from '../src/application/session.ts'
import {D} from '../src/domain/shared.ts'
import {OrderClickLayer} from '../src/presentation/stage/order-clicks.mjs'
import {orderClickPacks} from '../src/presentation/order-click-assets.ts'

const unit=(kind,id,team)=>({kind,id,team,hp:D[kind].hp,x:100+id*35,y:200,angle:0})
function setup(race,kind) {
  const commands=[]
  const match={reset(){},rate(){},command(c){commands.push(c)}}
  const camera={look(){},bounds:()=>({x:0,y:0,w:1200,h:800})}
  const s=new Session(match,camera,{play(){},mute(){}})
  s.reset('sc2','training','sc2')
  const actor=unit(kind,1,0),friend=unit(kind,2,0),enemy=unit('sc2_marine',3,1)
  s.accept({playerRace:race,tick:0,entities:[actor,friend,enemy],money:250,gas:0,pop:2,cap:15,
    winner:null,fx:[],kills:0,upgrades:[],rosterMode:'sc2',rules:'warcraft'})
  s.choose([actor])
  return {s,commands,actor,friend,enemy}
}

test('seven races distinguish terrain clicks, unit confirmations and Shift without altering order targets',()=>{
  for (const [race,kind] of Object.entries({terran:'sc2_marine',protoss:'sc2_zealot',zerg:'sc2_zergling',
    wc_human:'wc3_hfoo',wc_orc:'wc3_ogru',wc_nightelf:'wc3_earc',wc_undead:'wc3_ugho'})) {
    const {s,commands,friend,enemy}=setup(race,kind)
    const p={x:311,y:416}
    for (const mode of ['move','patrol','advance']) {
      s.mode=mode
      s.target(p,false,false)
      const ground=s.ping.orderClicks.at(-1)
      assert.equal(ground.kind,mode==='advance'?'attack':mode)
      assert.equal(ground.targetId,undefined)
      assert.equal(commands.at(-1).action,mode)
      s.mode=mode
      const hit=mode==='advance'?enemy:friend
      s.target(p,false,false,hit)
      assert.equal(s.ping.orderClicks.at(-1).targetId,hit.id)
      assert.equal(commands.at(-1).target,mode==='advance'?enemy.id:undefined)
      assert.equal(commands.at(-1).x,p.x)
    }
    assert.equal(s.ping.orderClicks.length,6)
    s.advance(.01)
    s.target(p,true,true,enemy)
    assert.equal(s.ping.orderClicks,undefined)
    assert.equal(commands.at(-1).append,true)
    s.target(p,true,false,enemy)
    assert.equal(s.ping.orderClicks[0].kind,'attack')
    assert.equal(s.ping.orderClicks[0].targetId,enemy.id)
    s.advance(.01)
    s.mode='push'
    s.target(p,false,false)
    assert.equal(s.ping.orderClicks,undefined)
  }
})

test('work and cargo commands use the clicked resource or building in all seven skins',()=>{
  for (const [race,kind] of Object.entries({terran:'sc2_scv',protoss:'sc2_probe',zerg:'sc2_drone',
    wc_human:'wc3_hpea',wc_orc:'wc3_opeo',wc_undead:'wc3_ugho',wc_nightelf:'wc3_ewsp'})) {
    const {s,commands}=setup(race,kind)
    const tree={...unit('sc2_mineral',7,2),resource:{radius:12,appearance:'tree'}}
    s.target({x:tree.x-5,y:tree.y},true,false,tree)
    assert.equal(commands.at(-1).action,'harvest')
    assert.equal(commands.at(-1).target,tree.id)
    assert.equal(s.ping.orderClicks.at(-1).targetId,tree.id)
    assert.equal(s.ping.orderClicks.at(-1).kind,'move')
    s.advance(.01)
    s.mode='harvest'
    s.target(tree,false,true,tree)
    assert.equal(s.ping.orderClicks,undefined)
  }
  const {s}=setup('terran','sc2_scv')
  const base=unit('sc2_command_center',8,0)
  for (const mode of ['repair','return_cargo','ability:repair_target']) {
    s.mode=mode
    s.target({x:300,y:310},false,false,base)
    assert.equal(s.ping.orderClicks.at(-1).targetId,base.id)
    assert.equal(s.ping.bad,false)
  }
})

test('moon well targets the recipient and a ground cast over a unit stays at the clicked point',()=>{
  const {s,actor,friend,commands}=setup('wc_nightelf','wc3_emow')
  actor.heroView={actions:[{id:'hero:cast:Ambt',targeting:'unit',aim:'ally'}]}
  s.mode='ability:hero:cast:Ambt'
  s.target({x:300,y:310},false,false,friend)
  assert.equal(commands.at(-1).target,friend.id)
  assert.equal(s.ping.orderClicks.at(-1).targetId,friend.id)
  assert.equal(s.ping.bad,false)
  s.mode='ability:scanner_sweep'
  s.target({x:300,y:310},false,false,friend)
  assert.equal(s.ping.orderClicks.at(-1).targetId,undefined)
  assert.equal(s.ping.orderClicks.at(-1).x,300)
})

test('a flying source picks the air variant while a clicked flyer gets a unit ring',()=>{
  const {s,actor,friend}=setup('terran','sc2_viking_fighter')
  actor.flying=friend.flying=true
  s.target({x:310,y:350},true,false)
  assert.equal(s.ping.orderClicks[0].air,true)
  s.mode='move'
  s.target({x:310,y:350},false,false,friend)
  assert.equal(s.ping.orderClicks.at(-1).targetId,friend.id)
})

test('orders are consumed once, visible target motion follows interpolation and the ring retires on loss of vision',t=>{
  const prior=orderClickPacks.terran
  orderClickPacks.terran='test-click'
  t.after(()=>{if (prior===undefined)delete orderClickPacks.terran;else orderClickPacks.terran=prior})
  const scene=new Scene(),draws=[]
  const layer=new OrderClickLayer(scene,null,{selectionRadius:()=>23})
  const marker={root:new Group(),duration:1.5,show(pt,age,_height,r){draws.push({...pt,age,r})}}
  const list=[marker]
  layer.pools.set('test-click',{wc:false,idle:new Map([['attack:unit',list]]),art:{dispose(){}}})
  const view={frame:{viewerTeam:0},selection:[]}
  const ping={seq:3,orderClicks:[{seq:3,kind:'attack',x:5,y:8,targetId:9}]}
  const target=unit('sc2_marine',9,1)
  assert.ok(layer.draw(view,ping,[target],'terran',4,null))
  assert.ok(layer.draw(view,ping,[{...target,x:560}],'terran',4.2,null))
  assert.equal(scene.children.length,1)
  assert.equal(draws[1].x,560)
  assert.equal(draws[1].r,23)
  assert.equal(draws[1].friendly,false)
  assert.ok(draws[1].age>0)
  assert.ok(layer.draw(view,ping,[],'terran',4.3,null))
  assert.equal(scene.children.length,0)
  assert.equal(list.length,1)
  layer.draw(view,ping,[target],'terran',4.4,null)
  assert.equal(draws.length,2)
  assert.equal(layer.draw(view,{seq:4,kind:'attack'},[target],'terran',4.5,null),false)
  layer.dispose()
})
