import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {RoomManager} from '../server/room.ts'
import {TavernAccounts} from '../server/tavern-accounts.ts'
import {teamIdForSlot} from '../src/domain/shared.ts'

// Isolate both the account file and the room transport.
function fixture(t) {
  const previous = process.env.TAVERN_DB
  const dir = mkdtempSync(join(tmpdir(),'ccraft-cards-'))
  process.env.TAVERN_DB = join(dir,'players.sqlite')
  const manager = new RoomManager()
  t.after(() => {
    manager.disposeAll()
    if (previous === undefined) delete process.env.TAVERN_DB
    else process.env.TAVERN_DB = previous
    rmSync(dir,{recursive:true,force:true})
  })
  return function connect(name, token) {
    let handlers
    const events = []
    const ws = {
      isOpen:true, bufferedAmount:0,
      setHandlers(h) { handlers = h },
      sendText(text) { events.push(JSON.parse(text)); return true },
      close() { this.isOpen = false; handlers.onClose() },
    }
    manager.attachConnection(ws)
    const send = (type,fields={}) => handlers.onMessage(JSON.stringify({type,...fields}))
    const act = (action,fields={}) => send('tavern',{action,...fields})
    const last = key => events.findLast(e => e.type === key || e.event === key)
    send('hello',{name,token})
    return {
      act,send,last,events,close:() => ws.close(),
      enter(ticket) {
        act('enter',{name,avatar:'marine',ticket})
        return last('registered').self.id
      },
      card(id) {
        const before = events.length
        act('card',{id})
        assert.equal(events[before]?.event,'card')
        return events[before].card
      },
    }
  }
}

test('cards are private replies, saved signatures belong to the sender and offline names remain clickable', t => {
  const connect = fixture(t)
  const a = connect('同名'), b = connect('同名')
  const me = a.enter(), other = b.enter()
  const ticket = a.last('registered').ticket
  a.act('signature',{id:other,text:'\u0000\n'+'🍵'.repeat(33),level:99,wins:88})
  const updated = a.last('card').card
  assert.equal(updated.id,me)
  assert.equal(updated.signature,'🍵'.repeat(32))
  assert.equal(updated.level,1)
  assert.equal(b.last('card'),undefined)
  assert.equal(b.card(other).signature,'')
  assert.deepEqual(updated.modes,[1,2,3,4].map(teamSize => ({teamSize,games:0,wins:0,streak:0})))
  assert.deepEqual(updated.races,[])
  assert.deepEqual(updated.rivalry,{games:0,wins:0,together:0})
  assert.deepEqual(Object.keys(a.last('state').state.self).sort(),['avatar','id','name'])
  a.act('say',{scope:'line',text:'落座',avatar:'fake'})
  const chat = b.last('chat').entry
  assert.equal(chat.avatar,'marine')
  a.close()
  assert.deepEqual(b.card(chat.from),updated)
  assert.ok(!JSON.stringify(b.events).includes(ticket))
  const back = connect('旧名')
  assert.equal(back.enter(ticket),me)
  back.act('signature',{text:''})
  assert.equal(b.card(me).signature,'')
})

function duel(t,options={}) {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.now()})
  const connect = fixture(t)
  const a = connect('山石'), b = connect('海风')
  const me = a.enter(), other = b.enter()
  a.act('leave')
  b.act('leave')
  a.send('create_room',{teamSize:1,fillCpu:false,...options})
  b.send('join_room',{code:a.last('room_state').room.code})
  const team = teamIdForSlot(1,1)
  b.send('update_seat',{team,race:'random'})
  b.send('update_seat',{team,ready:true})
  a.send('start_match')
  t.mock.timers.tick(3000)
  assert.ok(b.last('match_starting'))
  return {connect,a,b,me,other}
}

test('a server decision survives a reconnect and uses the launch account and resolved race exactly once', t => {
  const {connect,a,b,me,other} = duel(t)
  const {playerRace} = b.last('match_starting').start
  const {ticket} = b.last('registered')
  a.send('match_ready')
  b.send('match_ready')
  b.close()
  const back = connect('重连',b.last('welcome').token)
  assert.equal(back.last('match_starting').start.playerRace,playerRace)
  back.act('signature',{text:'无凭据'})
  assert.equal(back.last('notice').error,true)
  const different = back.enter()
  assert.notEqual(different,other)
  back.send('match_ready')
  back.send('match_surrender')
  back.send('match_surrender')
  assert.equal(a.last('match_ended').winnerSide,0)
  assert.deepEqual(a.card(me).modes[0],{teamSize:1,games:1,wins:1,streak:1})
  assert.deepEqual(a.card(other).races,[{race:playerRace,games:1}])
  assert.deepEqual(a.card(other).rivalry,{games:1,wins:1,together:0})
  assert.deepEqual(a.card(different).races,[])
  const original = connect('海风')
  assert.equal(original.enter(ticket),other)
  assert.deepEqual(original.card(me).rivalry,{games:1,wins:0,together:0})
})

test('relay reports cannot award results, even when they end the room match', t => {
  const {a,b,me} = duel(t,{syncMode:'lockstep'})
  a.send('match_ready')
  b.send('match_ready')
  for (const player of [a,b]) player.send('lockstep_match_over',{winnerSide:0,hash:1,tick:1})
  assert.equal(a.last('match_ended').winnerSide,0)
  assert.deepEqual(a.card(me).races,[])
})

test('surrender before the simulation starts leaves no result', t => {
  const {a,b,me} = duel(t)
  b.send('match_surrender')
  assert.equal(a.last('match_ended').winnerSide,0)
  assert.deepEqual(a.card(me).races,[])
})

test('statistics persist per size, sort ties by recency and count allies separately from opponents', t => {
  fixture(t)
  let accounts = new TavernAccounts()
  try {
    const ids = Array.from({length:8},(_,i) => accounts.register('成员'+i,'marine').profile.id)
    const [a,b,c] = ids
    const seats = (size,race) => ids.slice(0,size*2).map((_,team) => ({
      kind:'human',team,side:team<size ? 0 : 1,race,
    }))
    const track = roster => accounts.stats.track(roster,team => ids[team])
    const pair = seats(1,'terran')
    assert.equal(track([pair[0],{...pair[1],kind:'ai'}]),undefined)
    assert.equal(track([pair[0],{...pair[1],team:0}]),undefined)
    assert.equal(track([pair[0],{...pair[1],team:99}]),undefined)
    assert.equal(track(seats(2,'terran').slice(1)),undefined)
    assert.equal(track(seats(2,'terran').map((p,i) => i === 0 ? {...p,side:1} : p)),undefined)
    function play(size,race,winner) {
      const finish = track(seats(size,race))
      finish(winner)
      finish(1-winner)
    }
    for (const winner of [0,0,1]) play(1,'terran',winner)
    for (let i = 0; i < 3; i++) play(1,'zerg',0)
    play(2,'wc_orc',0)
    play(3,'wc_orc',1)
    play(4,'wc_orc',0)
    assert.equal(accounts.stats.card(a,a).level,1)
    play(4,'wc_orc',0)
    accounts.close()
    accounts = new TavernAccounts()
    // Compare the actual public representation, independent of SQLite row prototypes.
    const card = (viewer,id) => JSON.parse(JSON.stringify(accounts.stats.card(viewer,id)))
    assert.equal(card(a,a).level,2)
    assert.deepEqual(card(a,a).modes,[
      {teamSize:1,games:6,wins:5,streak:3},
      {teamSize:2,games:1,wins:1,streak:1},
      {teamSize:3,games:1,wins:0,streak:0},
      {teamSize:4,games:2,wins:2,streak:2},
    ])
    assert.deepEqual(card(a,a).races,[
      {race:'wc_orc',games:4},{race:'zerg',games:3},{race:'terran',games:3},
    ])
    assert.deepEqual(card(a,b).rivalry,{games:6,wins:5,together:4})
    assert.deepEqual(card(b,a).rivalry,{games:6,wins:1,together:4})
    assert.deepEqual(card(a,c).rivalry,{games:1,wins:1,together:3})
    assert.deepEqual(card(a,a).rivalry,{games:0,wins:0,together:0})
  } finally {
    accounts.close()
  }
})
