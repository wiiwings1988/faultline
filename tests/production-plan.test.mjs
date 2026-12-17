import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {Worker} from 'node:worker_threads'
import {ProductionPlan} from '../src/domain/production-plan.ts'
import {Sim} from '../src/domain/sim.ts'

const opening = () => new Sim('training').frame()
const get = (f,kind) => f.entities.find(e => e.team === 0 && e.kind === kind)
const setting = (targets,priority=[],reserve=0) => ({enabled:true,targets,priority,reserve})
const train = (id,kind) => ({action:'train',kind,ids:[id]})
function planned(frame,...args) {
  const plan = new ProductionPlan()
  plan.configure(setting(...args))
  return plan.orders(frame)
}

test('plans are opt-in, bounded, and evaluated at the start of each fifth tick',()=>{
  const frame = opening(), plan = new ProductionPlan()
  const firebat = train(get(frame,'bay').id,'firebat')
  assert.deepEqual(plan.orders(frame),[])
  plan.configure(setting({firebat:4}))
  assert.deepEqual(plan.orders(frame),[firebat])
  assert.deepEqual(plan.orders({...frame,tick:4}),[])
  assert.deepEqual(plan.orders({...frame,tick:5}),[firebat])
  assert.deepEqual(plan.orders({...frame,tick:10,winner:0}),[])
  plan.configure({...setting({firebat:4}),enabled:false})
  assert.deepEqual(plan.orders(frame),[])
  assert.deepEqual(planned(frame,{striker:-1,firebat:3.9,ranger:NaN,worker:Infinity,ore:5,bay:9}),[])
  const ample = {...frame,money:2100}
  assert.deepEqual(planned(ample,{firebat:4},[],2500),[firebat])
  assert.deepEqual(planned({...frame,money:99},{firebat:4},[],-50),[])
  for (let i=3;i<99;i++) frame.entities.push({...get(frame,'firebat'),id:100+i})
  assert.deepEqual(planned({...frame,cap:250},{firebat:100}),[])
})

test('idle, finished friendly facilities share one budget, counting all queued units once',()=>{
  const frame = opening(), bay = get(frame,'bay'), hq = get(frame,'hq')
  frame.entities.push({...bay,id:60,team:1},{...bay,id:61,started:false,build:0},
    {...bay,id:62,build:.99},{...bay,id:63},{...bay,id:64},{...bay,id:65})
  bay.queue=['striker','firebat']
  frame.pop+=4
  frame.cap+=16
  const before=structuredClone(frame)
  const targets = {striker:4,firebat:5,worker:6}
  const all = [train(63,'striker'),train(64,'firebat'),train(hq.id,'worker')]
  assert.deepEqual(planned(frame,targets),all)
  assert.deepEqual(planned(frame,targets,[],26),all.slice(0,2))
  assert.deepEqual(planned({...frame,cap:frame.pop+4},targets),all.slice(0,2))
  assert.deepEqual(planned({...frame,cap:frame.pop+1},targets),[all[2]])
  assert.deepEqual(planned({...frame,money:999},{firebat:12}),
    [train(63,'firebat'),train(64,'firebat'),train(65,'firebat')])
  assert.deepEqual(frame,before)
})

test('a ready priority order saves up, while missing tech, capacity or supply cannot block other lines',()=>{
  const frame = opening(), bay = get(frame,'bay'), hq = get(frame,'hq')
  const worker = train(hq.id,'worker')
  const targets = {striker:3,firebat:4,worker:6}
  assert.deepEqual(planned(frame,targets,['firebat'],141),[])
  assert.deepEqual(planned(frame,targets,['firebat'],140),[train(bay.id,'firebat')])
  assert.deepEqual(planned({...frame,cap:frame.pop+1},targets,['firebat'],141),[worker])
  frame.entities.push({...bay,id:60,kind:'relay',team:1},{...bay,id:61,kind:'relay',build:.9})
  const unlock = {ranger:2,worker:6}
  assert.deepEqual(planned(frame,unlock,['ranger'],145),[worker])
  frame.entities.at(-1).build=1
  assert.deepEqual(planned(frame,unlock,['ranger'],145),[train(bay.id,'ranger')])
  bay.queue=['striker']
  assert.deepEqual(planned(frame,targets,['firebat'],141),[worker])
})

test('equal priorities rotate across repeated vacancies and survive editing the plan',()=>{
  const frame = opening(), plan = new ProductionPlan()
  const targets = {striker:5,firebat:6}
  for (const priority of [[],['firebat','striker']]) {
    for (const expected of ['striker','firebat','striker','firebat']) {
      plan.configure(setting(targets,priority))
      assert.deepEqual(plan.orders(frame),[train(get(frame,'bay').id,expected)])
      frame.tick+=5
    }
  }
})

test('simultaneous HQ production cannot starve another product at the factory',()=>{
  const frame = opening(), plan = new ProductionPlan()
  plan.configure(setting({striker:6,firebat:6,worker:8}))
  assert.deepEqual(plan.orders(frame).map(c=>c.kind),['striker','worker'])
  frame.tick+=100
  assert.deepEqual(plan.orders(frame).map(c=>c.kind),['firebat','worker'])
})

// Run the actual worker entry. Only bridge the browser message API to Node's thread.
async function clock(t) {
  const bridge = `
    import {parentPort,workerData} from 'node:worker_threads'
    globalThis.postMessage = data => parentPort.postMessage(data)
    globalThis.onmessage = null
    await import(workerData)
    parentPort.on('message', data => globalThis.onmessage({data}))
  `
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(bridge)), {
    workerData:new URL('../src/platform/worker.ts',import.meta.url).href
  })
  t.after(()=>worker.terminate())
  const send = message => worker.postMessage(message)
  let seq = 0
  const reply = async message => {
    send(message)
    const [data] = await once(worker,'message')
    assert.equal(data.request,message.request)
    return data.frame
  }
  const reset = () => reply({type:'reset',manual:true,scenario:'training'})
  const step = ticks => reply({type:'step',ticks,request:++seq})
  const rate = speed => send({type:'rate',speed})
  const command = command => send({type:'command',command})
  const plan = value => send({type:'plan',value})
  return {initial:await reset(),reset,step,rate,command,plan}
}

test('batch stepping preserves all observed FX and feedback in one reply and matches ordinary orders',
  {timeout:10000},async t=>{
    const {initial,step,rate,command,plan} = await clock(t)
    const locked = train(get(initial,'bay').id,'ranger')
    const worker = train(get(initial,'hq').id,'worker')
    const reference = new Sim('training')
    plan(setting({worker:7}))
    rate(1)
    command(locked)
    reference.command(locked)
    for (let tick=0;tick<102;tick++) {
      if (tick === 0 || tick === 100) reference.command(worker)
      reference.step()
    }
    const batch = await step(102)
    assert.match(batch.note,/供能塔/)
    assert.ok(batch.fx.some(f=>f.type==='ready'))
    assert.deepEqual(batch,reference.frame())
    const next = await step(1)
    reference.step()
    assert.deepEqual(next,reference.frame())
  })

test('manual orders take the idle slot first, pause freezes the plan, disabling keeps jobs, reset clears it',
  {timeout:10000},async t=>{
    const {initial,reset,step,rate,command,plan} = await clock(t)
    plan(setting({firebat:5}))
    assert.deepEqual(await step(20),initial)
    rate(1)
    command(train(get(initial,'bay').id,'striker'))
    const first=await step(1)
    assert.deepEqual(get(first,'bay').queue,['striker'])
    rate(0)
    const paused=await step(120)
    assert.equal(paused.tick,first.tick)
    assert.deepEqual(get(paused,'bay'),get(first,'bay'))
    rate(2)
    assert.deepEqual(get(await step(99),'bay').queue,[])
    assert.deepEqual(get(await step(1),'bay').queue,['firebat'])
    plan({...setting({firebat:5}),enabled:false})
    const done=await step(161)
    assert.equal(done.entities.filter(e=>e.team===0&&e.kind==='firebat').length,4)
    assert.deepEqual(get(done,'bay').queue,[])
    plan(setting({firebat:5}))
    assert.deepEqual(await reset(),initial)
    rate(1)
    assert.deepEqual(get(await step(20),'bay').queue,[])
  })
