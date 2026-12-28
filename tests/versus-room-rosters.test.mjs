import assert from 'node:assert/strict'
import {test} from 'node:test'
import {RoomManager} from '../server/room.ts'
import {teamIdForSlot} from '../src/domain/shared.ts'
import {applyFrameDelta} from '../src/platform/net-protocol.ts'

const hostTeam = teamIdForSlot(0, 1)
const guestTeam = teamIdForSlot(1, 1)
const ally = teamIdForSlot(0, 2)
const enemy = teamIdForSlot(1, 2)

// Exercise the message dispatcher and serialized responses without opening sockets.
function connect(manager, name, token) {
  const received = []
  let handlers
  const ws = {
    isOpen: true, bufferedAmount: 0,
    setHandlers(value) { handlers = value },
    sendText(raw) { received.push(JSON.parse(raw)) },
    close() { this.isOpen = false; handlers.onClose() },
  }
  manager.attachConnection(ws)
  const send = (type, data) => handlers.onMessage(JSON.stringify({type, ...data}))
  const latest = type => {
    const msg = received.findLast(m => m.type === type)
    assert.ok(msg, `${name} did not receive ${type}: ${received.at(-1)?.message ?? ''}`)
    return msg
  }
  send('hello', {name, token})
  return {
    send, latest,
    close: () => ws.close(),
    seat: team => latest('room_state').room.seats.find(s => s.team === team),
    edit: (team, patch) => send('update_seat', {team, ...patch}),
    reject(type, data) {
      const before = received.length
      send(type, data)
      assert.ok(received.slice(before).some(m => m.type === 'error'), `expected rejection: ${type}`)
    },
  }
}

function lobby(t, options = {}) {
  const manager = new RoomManager()
  t.after(() => manager.disposeAll())
  const host = connect(manager, '房主')
  host.send('create_room', {
    teamSize: 2, race: 'terran', rosterMode: 'sc2', fillCpu: false, ...options,
  })
  const code = host.latest('room_state').room.code
  const guest = connect(manager, '玩家')
  return {manager, host, guest, code}
}

test('players control only their own roster, including legacy room edits', t => {
  const {host, guest, code} = lobby(t)
  guest.send('join_room', {code, race: 'terran'})
  assert.equal(guest.seat(hostTeam).rosterMode, 'sc2')
  assert.equal(host.seat(guestTeam).rosterMode, 'custom')
  guest.edit(guestTeam, {ready: true})
  assert.equal(host.seat(guestTeam).ready, true)
  guest.edit(guestTeam, {rosterMode: 'sc2'})
  assert.equal(host.seat(guestTeam).ready, false)
  assert.equal(host.seat(guestTeam).rosterMode, 'sc2')
  guest.edit(guestTeam, {ready: true})
  host.edit(hostTeam, {rosterMode: 'custom'})
  assert.equal(guest.seat(guestTeam).ready, false)
  assert.equal(guest.seat(hostTeam).rosterMode, 'custom')
  host.reject('update_seat', {team: guestTeam, rosterMode: 'custom'})
  guest.reject('update_seat', {team: hostTeam, rosterMode: 'sc2'})
  guest.reject('update_seat', {team: guestTeam, rosterMode: 'invalid'})
  guest.reject('update_room', {rosterMode: 'sc2'})
  host.send('update_room', {rosterMode: 'custom'})
  assert.equal(guest.seat(hostTeam).rosterMode, 'custom')
  assert.equal(guest.seat(guestTeam).rosterMode, 'sc2')
})

test('only the current host controls CPUs and changes revoke guest readiness', t => {
  const {host, guest, code} = lobby(t, {fillCpu: true, isPrivate: true})
  guest.reject('join_room', {code, race: 'terran'})
  assert.equal(host.seat(guestTeam).role, 'cpu')
  host.edit(guestTeam, {role: 'open'})
  guest.send('join_room', {code, race: 'terran', rosterMode: 'custom'})
  host.edit(ally, {race: 'terran', rosterMode: 'sc2'})
  assert.equal(guest.seat(ally).rosterMode, 'sc2')
  guest.edit(guestTeam, {ready: true})
  guest.reject('update_seat', {team: ally, rosterMode: 'custom'})
  assert.equal(host.seat(guestTeam).ready, true)
  host.edit(ally, {rosterMode: 'custom'})
  assert.equal(guest.seat(guestTeam).ready, false)
  host.reject('start_match')
  host.edit(guestTeam, {transferHost: true})
  assert.equal(guest.seat(guestTeam).isHost, true)
  assert.equal(guest.seat(ally).rosterMode, 'custom')
  host.reject('update_seat', {team: ally, rosterMode: 'sc2'})
  guest.edit(ally, {rosterMode: 'sc2'})
  assert.equal(host.seat(ally).rosterMode, 'sc2')
  assert.equal(host.seat(guestTeam).rosterMode, 'custom')
  assert.equal(host.seat(hostTeam).rosterMode, 'sc2')
})

test('the roster follows a player through a seat move and room resize', t => {
  const {host, guest, code} = lobby(t, {rosterMode: 'custom'})
  guest.send('join_room', {code, race: 'terran', rosterMode: 'sc2'})
  guest.edit(guestTeam, {race: 'random'})
  guest.edit(guestTeam, {ready: true})
  guest.edit(enemy, {takeSeat: true})
  assert.equal(host.seat(enemy).race, 'random')
  assert.equal(host.seat(enemy).rosterMode, 'sc2')
  assert.equal(host.seat(enemy).ready, false)
  assert.equal(host.seat(guestTeam).role, 'open')
  assert.equal(host.seat(guestTeam).rosterMode, 'custom')
  host.send('update_room', {teamSize: 1})
  assert.equal(host.seat(guestTeam).playerId, guest.latest('welcome').playerId)
  guest.edit(guestTeam, {race: 'terran'})
  assert.equal(host.seat(guestTeam).rosterMode, 'sc2')
  assert.equal(host.seat(hostTeam).rosterMode, 'custom')
})

test('mixed 2v2 sends each viewer the correct start, allied units and reconnect roster', t => {
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()})
  const {manager, host, guest, code} = lobby(t)
  guest.send('join_room', {code, race: 'terran', rosterMode: 'custom'})
  host.edit(ally, {role: 'cpu', race: 'terran', rosterMode: 'custom'})
  host.edit(enemy, {role: 'cpu', race: 'terran', rosterMode: 'sc2'})
  guest.edit(guestTeam, {ready: true})
  host.send('start_match')
  // A room launch waits for the host's cancellation window, then rechecks
  // the seats. Exercise that path without sleeping for three real seconds.
  const {countdownEndsAt} = host.latest('room_state').room
  assert.equal(countdownEndsAt - Date.now(), 3000)
  t.mock.timers.tick(3000)
  const expected = {[hostTeam]: 'sc2', [ally]: 'custom', [guestTeam]: 'custom', [enemy]: 'sc2'}
  const byTeam = seats => Object.fromEntries(seats.map(s => [s.team, s.rosterMode]))
  for (const [client, team, teammate] of [[host, hostTeam, ally], [guest, guestTeam, enemy]]) {
    const {start} = client.latest('match_starting')
    assert.equal(start.viewerTeam, team)
    assert.equal(start.rosterMode, expected[team])
    assert.deepEqual(byTeam(start.seats), expected)
    client.send('match_ready')
    const frame = applyFrameDelta(undefined, client.latest('frame').patch)
    assert.equal(frame.viewerTeam, team)
    assert.equal(frame.rosterMode, expected[team])
    assert.deepEqual(byTeam(frame.players), expected)
    for (const owner of [team, teammate]) {
      const hall = frame.entities.find(e => e.team === owner && e.kind === 'sc2_command_center')
      assert.equal(hall?.rosterMode, expected[owner])
    }
  }
  guest.reject('update_seat', {team: guestTeam, rosterMode: 'sc2'})
  guest.close()
  const resumed = connect(manager, '玩家', guest.latest('welcome').token)
  assert.deepEqual(resumed.latest('match_starting').start, guest.latest('match_starting').start)
})

test('a host rule change revokes readiness and follows every resolved seat', t => {
  t.mock.timers.enable({apis: ['Date', 'setTimeout']})
  const {host, guest, code} = lobby(t, {teamSize: 1, rules: 'starcraft', race: 'wc_undead'})
  guest.send('join_room', {code, race: 'zerg'})
  guest.edit(guestTeam, {ready: true})
  guest.reject('update_room', {rules: 'warcraft'})
  host.reject('update_room', {rules: 'unsupported'})
  assert.equal(host.latest('room_state').room.rules, 'starcraft')
  host.send('update_room', {rules: 'warcraft'})
  assert.equal(host.seat(guestTeam).ready, false)
  host.reject('start_match')
  guest.edit(guestTeam, {ready: true})
  host.send('start_match')
  t.mock.timers.tick(3000)
  for (const client of [host, guest]) {
    const {start} = client.latest('match_starting')
    assert.deepEqual(start.seats.map(s => [s.race, s.rules]), [['wc_undead', 'warcraft'], ['zerg', 'warcraft']])
    client.send('match_ready')
    const frame = applyFrameDelta(undefined, client.latest('frame').patch)
    assert.equal(frame.rules, 'warcraft')
    assert.ok(frame.entities.some(e => e.kind === (client === host ? 'wc3_unpl' : 'sc2_hatchery')))
  }
})
