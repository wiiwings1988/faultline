import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {RoomManager} from '../server/room.ts'
import {TavernRegulars,hallGaits} from '../src/application/tavern-regulars.ts'
import {canStand,hallSpawn,walkStep} from '../src/application/tavern-floor.mjs'

// Tests never open a public port or reuse a production account store.
function inn(t){
  const dir=mkdtempSync(join(tmpdir(),'ccraft-inn-'))
  const previous=process.env.TAVERN_DB
  process.env.TAVERN_DB=join(dir,'players.sqlite')
  let server=new RoomManager()
  t.after(()=>{
    server.disposeAll()
    if(previous===undefined)delete process.env.TAVERN_DB
    else process.env.TAVERN_DB=previous
    rmSync(dir,{recursive:true,force:true})
  })
  function enter(name,ticket){
    let handlers
    const events=[]
    const ws={isOpen:true,bufferedAmount:0,
      setHandlers(h){handlers=h},
      sendText(text){events.push(JSON.parse(text));return true},
      close(){this.isOpen=false;handlers.onClose()}
    }
    server.attachConnection(ws)
    const send=(type,fields={})=>handlers.onMessage(JSON.stringify({type,...fields}))
    const act=(action,fields={})=>send('tavern',{action,...fields})
    const latest=event=>events.findLast(e=>e.event===event)
    send('hello',{name})
    act('enter',{name,avatar:'marine',ticket})
    return {events,act,send,latest,close:()=>ws.close(),
      get id(){return latest('registered')?.self.id},
      get state(){return latest('state')?.state},
      get room(){return events.findLast(e=>e.type==='room_state')?.room}}
  }
  return {enter,restart(){server.disposeAll();server=new RoomManager()}}
}

test('tavern identity and accepted friendships survive a restart independently of nicknames',t=>{
  const {enter,restart}=inn(t)
  const a=enter('同名'),b=enter('同名')
  assert.notEqual(a.id,b.id)
  const ticket=a.latest('registered').ticket
  a.act('friend',{id:b.id})
  assert.equal(b.state.incoming[0].id,a.id)
  b.act('accept',{id:a.id})
  a.act('profile',{name:'铜锤',avatar:'hrif'})
  assert.equal(b.state.friends[0].name,'铜锤')
  assert.ok(!JSON.stringify(b.events).includes(ticket))
  restart()
  const back=enter('本机旧名',ticket)
  assert.deepEqual(back.state.self,{id:a.id,name:'铜锤',avatar:'hrif'})
  assert.equal(back.state.friends[0].id,b.id)
  assert.equal(back.state.friends[0].online,false)
  back.act('remove',{id:b.id})
  assert.equal(back.state.friends.length,0)
})

test('line isolation, cross-line party, mirrored public seats and private-room withdrawal',async t=>{
  const {enter}=inn(t)
  const a=enter('山石'),watcher=enter('观众')
  for(let i=0;i<14;i++)enter('同线'+i)
  const b=enter('海风')
  assert.notEqual(a.state.line,b.state.line)
  b.act('line',{line:a.state.line})
  assert.notEqual(a.state.line,b.state.line)
  assert.ok(b.latest('notice').error)
  a.act('move',{x:1.2,z:7.5,yaw:.15})
  await delay(160)
  assert.ok(watcher.latest('positions').moves.some(p=>p.id===a.id&&p.x===1.2))
  assert.equal(b.latest('positions'),undefined)
  a.act('say',{scope:'line',text:'开桌'})
  assert.equal(watcher.latest('chat').entry.text,'开桌')
  assert.equal(b.latest('chat'),undefined)
  a.act('invite',{id:b.id})
  b.act('join_party',{id:a.id})
  a.act('say',{scope:'party',text:'同队'})
  assert.equal(b.latest('chat').entry.text,'同队')
  assert.equal(watcher.latest('chat').entry.text,'开桌')
  a.act('prefer_table',{slot:4})
  a.act('leave')
  a.send('create_room',{teamSize:2,fillCpu:false})
  assert.equal(watcher.state.tables[0].slot,4)
  assert.equal(b.state.party.roomCode,a.room.code)
  b.send('join_room',{code:a.room.code})
  const humans=a.room.seats.filter(s=>s.role==='human')
  assert.equal(humans.length,2)
  assert.equal(humans[0].side,humans[1].side)
  const table=watcher.state.tables[0]
  assert.equal(b.state.tables[0].code,table.code)
  assert.deepEqual(b.state.tables[0].seats,table.seats)
  assert.equal(table.seats.find(s=>s.id===b.id).line,b.state.line)
  b.act('line',{line:watcher.state.line})
  assert.equal(b.state.line,watcher.state.line)
  b.act('roam',{active:true})
  assert.equal(watcher.state.people.find(p=>p.id===b.id).roaming,true)
  assert.equal(watcher.state.tables[0].seats.length,2)
  b.act('roam',{active:false})
  assert.ok(!watcher.state.people.find(p=>p.id===b.id).roaming)
  a.send('update_room',{isPrivate:true})
  assert.equal(watcher.state.tables.length,0)
  assert.equal(b.state.tables.length,0)
  assert.equal(b.state.party.roomCode,undefined)
  b.act('leave_party')
  assert.equal(b.state.party,null)
})

test('guests share the same simulated regulars while only humans count toward line capacity',async t=>{
  const {enter}=inn(t)
  const a=enter('山石')
  const regulars=guest=>guest.state.people.filter(p=>p.simulated===true)
  const original=regulars(a)
  assert.equal(original.length,3)
  const avatars=['hrif','opeo','ugho','esen','marine','zergling','reaver']
  for(const p of original){
    assert.ok(p.id && p.name)
    assert.ok(avatars.includes(p.avatar))
    assert.ok([p.x,p.z,p.yaw].every(Number.isFinite))
  }
  function check(...humans){
    const current=regulars(a)
    assert.equal(current.length,4-humans.length)
    assert.equal(new Set(a.state.people.map(p=>p.id)).size,4)
    for(const p of current){
      const first=original.find(q=>q.id===p.id)
      assert.equal(p.name,first?.name)
      assert.equal(p.avatar,first?.avatar)
    }
    for(const guest of humans){
      assert.equal(guest.state.line,a.state.line)
      assert.equal(guest.state.lines.find(l=>l.id===a.state.line).count,humans.length)
      assert.deepEqual(new Set(regulars(guest)),new Set(current))
      assert.deepEqual(new Set(guest.state.people.filter(p=>!p.simulated).map(p=>p.id)),new Set(humans.map(h=>h.id)))
    }
  }
  check(a)
  const b=enter('海风')
  check(a,b)
  const c=enter('铜锤')
  check(a,b,c)
  const d=enter('云雀')
  check(a,b,c,d)
  d.close()
  assert.equal(regulars(a).length,0)
  await delay(6350)
  const refill=regulars(a)
  assert.equal(refill.length,1)
  assert.ok(avatars.includes(refill[0].avatar))
  for(const guest of [a,b,c]){
    assert.equal(guest.state.lines[0].count,3)
    assert.deepEqual(regulars(guest),refill)
  }
})

test('regulars accept immediately without approving human requests or joining parties',t=>{
  const {enter}=inn(t)
  const a=enter('山石'),b=enter('海风')
  const regular=a.state.people.find(p=>p.simulated)
  a.act('friend',{id:b.id})
  a.act('friend',{id:regular.id})
  assert.deepEqual(a.state.friends.map(p=>p.id),[regular.id])
  assert.equal(a.state.friends[0].simulated,true)
  assert.deepEqual(a.state.outgoing.map(p=>p.id),[b.id])
  assert.deepEqual(b.state.incoming.map(p=>p.id),[a.id])
  assert.deepEqual(b.state.friends,[])
  a.act('invite',{id:regular.id})
  assert.equal(a.state.party,null)
  b.act('accept',{id:a.id})
  assert.deepEqual(a.state.outgoing,[])
  assert.deepEqual(a.state.friends.filter(p=>!p.simulated).map(p=>p.id),[b.id])
  assert.deepEqual(a.state.friends.filter(p=>p.simulated).map(p=>p.id),[regular.id])
  assert.deepEqual(b.state.friends.map(p=>p.id),[a.id])
})

test('a simulated friendship and its later removal both persist across restarts',t=>{
  const {enter,restart}=inn(t)
  const a=enter('山石'),ticket=a.latest('registered').ticket
  const {id,name,avatar}=a.state.people.find(p=>p.simulated)
  a.act('friend',{id})
  restart()
  const back=enter('旧名',ticket)
  assert.equal(back.id,a.id)
  assert.deepEqual(back.state.friends.map(p=>[p.id,p.name,p.avatar,p.simulated]),[[id,name,avatar,true]])
  back.act('remove',{id})
  assert.deepEqual(back.state.friends,[])
  restart()
  const again=enter('旧名',ticket)
  assert.equal(again.id,a.id)
  assert.deepEqual(again.state.friends,[])
})

test('regulars roam using all seven avatar gaits on the actual hall floor',()=>{
  let seed=18493
  const roll=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const models=new Set()
  for(let line=0;line<12;line++){
    const hall=new TavernRegulars(roll)
    hall.reconcile(0,1,[hallSpawn],new Set())
    assert.equal(new Set(hall.people.map(p=>p.avatar)).size,3)
    const totals=new Map(hall.people.map(p=>[p.id,0]))
    for(let now=0;now<=30000;now+=100){
      const previous=new Map(hall.people.map(p=>[p.id,{...p}]))
      hall.step(now,[hallSpawn])
      for(const p of hall.people){
        const last=previous.get(p.id)
        const dx=p.x-last.x,dz=p.z-last.z,d=Math.hypot(dx,dz)
        const end=walkStep(last,dx,dz)
        assert.ok(canStand(p.x,p.z))
        assert.ok(Math.hypot(end.x-p.x,end.z-p.z)<.000001)
        assert.ok(d<=hallGaits[p.avatar].speed*.1+.00001)
        totals.set(p.id,totals.get(p.id)+d)
        models.add(p.avatar)
      }
    }
    for(const length of totals.values())assert.ok(length>1)
  }
  assert.equal(models.size,7)
})
