import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Session} from '../src/application/session.ts'
import {Sim} from '../src/domain/sim.ts'
import {FieldCamera} from '../src/presentation/stage/camera.mjs'
import {D} from '../src/domain/shared.ts'

function harness() {
  const sent=[], rates=[]
  const camera=new FieldCamera({getBoundingClientRect:()=>({left:0,top:44,width:1280,height:580})})
  const game=new Session({
    command(cmd){sent.push(cmd)}, reset(){}, rate(speed){rates.push(speed)}
  },camera,{mute(){},play(){}})
  game.reset()
  game.accept(new Sim('training').frame())
  return {game,sent,rates,camera}
}
test('input translates to orders, without changing authoritative snapshots',()=>{
  const {game,sent,rates}=harness()
  const before=structuredClone(game.frame)
  game.use('push')
  game.target({x:1010,y:1130},true,false)
  assert.equal(game.mode,'')
  assert.equal(sent.length,0)
  game.use('push')
  game.target({x:1090,y:1130},false,false)
  assert.deepEqual(sent[0].ids,game.chosen.map(e=>e.id))
  assert.equal(sent[0].action,'push')
  game.target({x:910,y:1300},true,true)
  assert.equal(sent[1].action,'move')
  assert.equal(sent[1].append,true)
  game.pause()
  game.target({x:1200,y:1300},true,false)
  assert.deepEqual(rates,[1,0])
  assert.equal(sent.length,2)
  assert.deepEqual(game.frame,before)
})
test('production, invalid placement and construction preview only emit legal intents',()=>{
  const {game,sent}=harness()
  game.use('bay')
  const button=game.view(null).actions.find(c=>c.key==='E')
  assert.equal(button.kind,'firebat')
  game.use(button.id)
  assert.equal(sent.at(-1).kind,'firebat')
  assert.equal(game.frame.money,240)
  game.use('workers')
  game.use('build:relay')
  game.target({x:510,y:1130},false,false)
  assert.equal(sent.length,1)
  game.target({x:540,y:1310},false,false)
  assert.equal(sent[1].action,'build')
  assert.equal(sent[1].kind,'relay')
  assert.equal(game.frame.money,240)
})
test('groups cannot retain casualties or survive a reset',()=>{
  const {game}=harness()
  game.group('4',true)
  const last=game.chosen[2].id
  const next={...game.frame,tick:1,entities:game.frame.entities.filter(e=>e.id!==last)}
  game.accept(next)
  game.use('hq')
  game.group('4',false)
  assert.equal(game.chosen.length,2)
  assert.ok(game.chosen.every(e=>!D[e.kind].building))
  game.reset()
  game.accept(new Sim('training').frame())
  assert.equal(game.view(null).groups.size,0)
})
test('ground, projected selection and pointer-centred zoom agree with the Three camera',async()=>{
  const {camera}=harness()
  const {Vector3}=await import('three')
  const anchor={x:716,y:1096}
  const start=camera.project(anchor.x,anchor.y)
  for (const wheel of [-90,-120,85,100,25]) {
    camera.zoom(start,wheel)
    const p=camera.ground(start)
    assert.ok(Math.hypot(p.x-anchor.x,p.y-anchor.y)<1e-7)
    const pos=new Vector3(734,34,1064).project(camera.camera)
    const result=camera.project(734,1064,34)
    assert.ok(Math.abs((pos.x+1)*640-result.x)<1e-6)
    assert.ok(Math.abs(44+(1-pos.y)*290-result.y)<1e-6)
  }
})
