import {test} from 'node:test'
import assert from 'node:assert/strict'
import {RoomManager} from '../server/room.ts'

const first = {race:'wc_undead',rosterMode:'custom'}
const second = {race:'terran',rosterMode:'sc2'}

function inn(t) {
  const previous = process.env.TAVERN_DB
  process.env.TAVERN_DB = ':memory:'
  const server = new RoomManager()
  t.after(() => {
    server.disposeAll()
    if (previous === undefined) delete process.env.TAVERN_DB
    else process.env.TAVERN_DB = previous
  })
  return name => {
    let handlers
    const events = []
    const ws = {
      isOpen:true,bufferedAmount:0,
      setHandlers(h) { handlers = h },
      sendText(raw) { events.push(JSON.parse(raw)); return true },
      close() { this.isOpen = false; handlers.onClose() },
    }
    server.attachConnection(ws)
    const send = (type,fields={}) => handlers.onMessage(JSON.stringify({type,...fields}))
    const act = (action,fields={}) => send('tavern',{action,...fields})
    const last = key => events.findLast(e => e.type === key || e.event === key)
    send('hello',{name})
    act('enter',{name,avatar:'marine'})
    return {
      send,act,last,events,close:() => ws.close(),id:last('registered').self.id,
      get state() { return last('state').state },
      get room() { return last('room_state')?.room },
      invite(other) { act('challenge',{id:other.id,...first}); return this.state.duel?.code },
    }
  }
}

test('a private duel uses ordinary preparation with independent seats and no automatic start', t => {
  const enter = inn(t), a = enter('同名'), b = enter('同名'), c = enter('旁观')
  const code = a.invite(b)
  assert.ok(code)
  assert.deepEqual(a.state.duel,{code,peer:b.state.self,incoming:false})
  assert.deepEqual(b.state.duel,{code,peer:a.state.self,incoming:true})
  assert.equal(a.room,undefined)
  b.act('accept_duel',{code,...second})
  assert.deepEqual(a.room,b.room)
  const room = a.room
  assert.equal(room.hostPlayerId,a.last('welcome').playerId)
  assert.equal(room.teamSize,1)
  assert.equal(room.isPrivate,true)
  assert.equal(room.status,'lobby')
  assert.equal(room.rules,'starcraft')
  assert.equal(room.syncMode,'state')
  assert.equal(room.countdownEndsAt,null)
  assert.deepEqual(room.seats.map(({race,rosterMode,side,ready}) => ({race,rosterMode,side,ready})),[
    {...first,side:0,ready:true},{...second,side:1,ready:false},
  ])
  for (const p of [a,b]) {
    assert.equal(p.state.duel,undefined)
    assert.match(p.last('notice').message,/回原房间/)
    assert.equal(p.last('match_starting'),undefined)
  }
  a.send('update_room',{map:{mapId:'storm',title:'风暴矿脊',starts:4}})
  assert.equal(b.room.map.mapId,'storm')
  c.send('list_rooms')
  assert.deepEqual(c.last('room_list').rooms,[])
  assert.deepEqual(c.state.tables,[])
  assert.equal(c.room,undefined)
  assert.ok(!JSON.stringify(c.events).includes(code))
})

test('only the intended players can reply once, with validated picks and current invitation codes', t => {
  const enter = inn(t), a = enter('铜锤'), b = enter('海风'), c = enter('山石')
  a.invite(a)
  a.invite(a.state.people.find(p => p.simulated))
  a.act('challenge',{id:b.id,...first,race:'random'})
  assert.equal(a.state.duel,undefined)
  const code = a.invite(b)
  c.invite(b)
  b.invite(c)
  a.act('accept_duel',{code,...second})
  b.act('accept_duel',{code,...second,rosterMode:'unknown'})
  b.act('cancel_duel',{code})
  c.act('accept_duel',{code,...second})
  assert.equal(c.state.duel,undefined)
  assert.equal(a.state.duel.code,code)
  assert.equal(b.room,undefined)
  b.act('decline_duel',{code})
  assert.equal(a.state.duel,undefined)
  const again = a.invite(b)
  b.act('accept_duel',{code,...second})
  assert.equal(b.state.duel.code,again)
  a.act('cancel_duel',{code:again})
  assert.equal(b.state.duel,undefined)
  assert.equal(b.room,undefined)
})

test('timeouts, leaving the floor and closing a connection invalidate both pending seats', t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const enter = inn(t), a = enter('铜锤'), b = enter('海风')
  const code = a.invite(b)
  t.mock.timers.tick(60_000)
  b.act('accept_duel',{code,...second})
  assert.equal(b.room,undefined)
  assert.equal(a.state.duel,undefined)
  a.invite(b)
  a.act('leave')
  assert.equal(b.state.duel,undefined)
  a.act('enter',{name:'铜锤',avatar:'marine'})
  assert.ok(b.invite(a))
  b.close()
  assert.equal(a.state.duel,undefined)
})

test('joining matchmaking or an ordinary room wins over a pending invitation', t => {
  const enter = inn(t), a = enter('铜锤'), b = enter('海风')
  const code = a.invite(b)
  a.send('mm_join',{teamSize:2,...first})
  assert.equal(b.state.duel,undefined)
  b.act('accept_duel',{code,...second})
  assert.equal(b.invite(a),undefined)
  a.send('list_rooms')
  assert.equal(a.last('mm_state').matchmaking.ticket.teamSize,2)
  a.send('mm_leave')
  const again = a.invite(b)
  b.send('create_room',{teamSize:2,isPrivate:true})
  const old = b.room.code
  assert.equal(a.state.duel,undefined)
  b.act('accept_duel',{code:again,...second})
  assert.equal(a.invite(b),undefined)
  assert.equal(a.room,undefined)
  assert.equal(b.room.code,old)
})

test('only confirmed friends and party members may challenge across lines', t => {
  const enter = inn(t), a = enter('铜锤')
  for (let i=0; i<15; i++) enter('同线'+i)
  const b = enter('海风')
  assert.notEqual(a.state.line,b.state.line)
  a.act('friend',{id:b.id})
  assert.equal(a.invite(b),undefined)
  b.act('accept',{id:a.id})
  assert.ok(a.invite(b))
  b.act('remove',{id:a.id})
  assert.equal(a.state.duel,undefined)
  a.act('invite',{id:b.id})
  b.act('join_party',{id:a.id})
  const code = a.invite(b)
  b.act('accept_duel',{code,...second})
  assert.equal(a.room.code,b.room.code)
  assert.equal(a.state.party.roomCode,undefined)
  assert.equal(a.state.party.members.length,2)
})
