// Full-frame traces after the reviewed stationary-unit and free-spawn changes.
// Pre-change v0.1 traces, retained for audit (2026-12-16):
// idle      [3097,1,"bab315290f0b02602ac0ef2b1619607ac7926326f11818612aa8f92ba9bd30e5"]
// production [2867,0,"95671368d49b7c4319f1a30f6a27dd75d0dbb5d2786c4a15c742f4bce93f02f0"]
// Runtime and CI never load the archive. Round float coordinates across JS platforms.
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {homes,HZ} from '../src/domain/shared.ts'

function orders(sim,frame,second) {
  const own=frame.entities.filter(e=>e.team===0)
  const get=k=>own.find(e=>e.kind===k)
  const army=own.filter(e=>e.kind==='striker'||e.kind==='ranger').map(e=>e.id)
  const worker=get('worker'),hq=get('hq'),bay=get('bay')
  if(second%50===0 && second<=150 && worker) sim.command({action:'build',kind:'relay',ids:[worker.id],x:460+second*2,y:1360})
  if(hq && second<60 && own.filter(e=>e.kind==='worker').length<9 && !hq.queue.length)
    sim.command({action:'train',ids:[hq.id],kind:'worker'})
  if(bay && !bay.queue.length) sim.command({action:'train',ids:[bay.id],kind:army.length%2?'striker':'ranger'})
  if(second%60===10 && second>=70) sim.command({action:'advance',ids:army,...homes[1]})
}
function replay(play) {
  const sim=new Sim('classic')
  const hash=createHash('sha256')
  let frame=sim.frame()
  while(frame.winner===null && frame.tick<300*HZ) {
    if(play && frame.tick%HZ===0) orders(sim,frame,frame.tick/HZ)
    sim.step()
    frame=sim.frame()
    const entities=frame.entities.map(e=>[e.id,e.kind,e.team,e.x,e.y,e.hp,e.angle,!!e.moving,e.cargo,
      !!e.firing,e.order,e.target,e.build,e.queue,e.progress,e.rally?.x,e.rally?.y])
    const events=frame.fx.map(f=>[f.type,f.team,f.x,f.y,f.tx,f.ty])
    hash.update(JSON.stringify([frame.tick,frame.money,frame.pop,frame.cap,frame.winner,frame.kills,frame.note,entities,events],
      (_,v)=>typeof v==='number'?Math.round(v*1e6)/1e6:v))
  }
  return [frame.tick,frame.winner,hash.digest('hex')]
}
test('classic idle defeat matches every reviewed public frame',()=>assert.deepEqual(replay(false),[3035,1,"1ba6c87827f863515975e7cae30c621c3365a0fbc28f5d44f70bdcc32a87bc6e"]))
test('classic production victory matches every reviewed public frame',()=>assert.deepEqual(replay(true),[2798,0,"31b969d08ec691af06256b72485776ff2551531ac7fd90ab7bacea6cb3ee01dd"]))
