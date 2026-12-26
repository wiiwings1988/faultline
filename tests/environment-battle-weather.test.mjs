import test from 'node:test'
import assert from 'node:assert/strict'
import {MatchWeather} from '../src/domain/battle-weather.ts'
import {WeatherPlanner, weatherWeights} from '../src/domain/weather-planner.ts'
import {weatherTerrain} from '../src/domain/field-layout.ts'
import {parseFieldJSON} from '../src/platform/local-map.ts'
import {HZ} from '../src/domain/shared.ts'
import {Sim} from '../src/domain/sim.ts'
import {World} from '../src/domain/world.ts'
import {Movement} from '../src/domain/movement.ts'
import {encodeFrameDelta, applyFrameDelta} from '../src/platform/net-protocol.ts'
import {weatherBulletin, weatherCountdown} from '../src/presentation/hud/weather.ts'
import {EnvironmentState} from '../src/presentation/stage/environment/state.ts'
import {Snowpack} from '../src/presentation/stage/environment/terrain/snowpack.ts'

// Fixed fronts isolate exact bulletin and movement boundaries from the draw.
const scripted = [
  {kind: 'clear', seconds: 45, strength: .6, direction: -18},
  {kind: 'rain', seconds: 45, strength: 1.5, direction: 25, intensity: 1, thunder: .65},
  {kind: 'wind', seconds: 36, strength: 3, direction: 70},
  {kind: 'sand', seconds: 45, strength: 2.4, direction: 123, intensity: 1},
  {kind: 'clear', seconds: 40, strength: .6, direction: 156},
  {kind: 'snow', seconds: 55, strength: 1.8, direction: 138, intensity: .85},
  {kind: 'clear', seconds: 45, strength: .6, direction: 162},
]
function script(fronts) {
  let index = 0
  return {next: () => ({intensity: 0, thunder: 0, ...fronts[index++ % fronts.length]})}
}
function clock(planner = script(scripted)) {
  const weather = new MatchWeather({ignoresSnowSlowAt: x => x < 32}, planner)
  let tick = 0
  return {
    weather,
    at(seconds) {
      assert.ok(seconds * HZ >= tick)
      while (tick < seconds * HZ) weather.step(++tick)
      return weather.snapshot()
    },
  }
}
const close = (a, b) => assert.ok(Math.abs(a-b) < 1e-9, `${a} != ${b}`)

function schedule(map, seed, terrain) {
  const planner = new WeatherPlanner(map, seed, terrain)
  let front
  return Array.from({length: 64}, () => (front = planner.next(front)))
}

test('opening conditions draw from the full map weights and take effect on the first tick', () => {
  const starts = (map, terrain) => Array.from({length: 256}, (_, seed) =>
    clock(new WeatherPlanner(map, seed, terrain)).at(0))
  const jungle = starts('ashes')
  const desert = starts('local', {biome: 'desert', water: 0, highland: 0})
  const glacier = starts('local', {biome: 'glacier', water: 0, highland: 0})
  const kinds = frames => new Set(frames.map(w => w.kind))
  assert.deepEqual(kinds(jungle), new Set(['clear', 'rain', 'wind']))
  assert.deepEqual(kinds(desert), new Set(['clear', 'rain', 'sand', 'wind']))
  assert.deepEqual(kinds(glacier), new Set(['clear', 'rain', 'snow', 'wind']))
  for (const [frames, kind] of [[jungle, 'rain'], [desert, 'sand'], [glacier, 'snow']]) {
    const draws = frames.filter(w => w.kind === kind)
    assert.ok(new Set(draws.map(w => w.intensity)).size > 1)
    assert.ok(draws.some(w => w.intensity > .85))
    assert.ok(draws.some(w => w.intensity < .60))
    for (const w of draws) {
      assert.equal(w.intensity, w.peak)
      assert.equal(w.snowCover, 0)
      const slow = kind === 'snow' ? 0 : kind === 'sand' ? w.intensity : Math.max(0, (w.intensity - .6) / .4)
      close(w.groundSlow, slow * .01)
      assert.match(weatherBulletin(w, 0), /^开局/)
      assert.equal(weatherBulletin(w, 6 * HZ), '')
    }
  }
})

test('loading does not consume the opening notice or postpone the next forecast', () => {
  const rain = clock(script([scripted[1], scripted[2]])).at(0)
  assert.match(weatherBulletin(rain, 8 * HZ, 8 * HZ), /开局暴雨.*减速/)
  assert.equal(weatherBulletin(rain, 14 * HZ, 8 * HZ), '')
  assert.match(weatherBulletin(rain, 35 * HZ, 34 * HZ), /阵风将至/)
  assert.match(weatherBulletin(clock(script([scripted[5], scripted[4]])).at(0), 0), /开局暴雪.*菌毯/)
})

test('seeded fronts vary by match and biome and never select a zero-weight kind', () => {
  const sample = schedule('training', 0)
  assert.deepEqual(sample, schedule('training', 0))
  assert.notDeepEqual(sample, schedule('training', 1))
  assert.notDeepEqual(sample, schedule('coastal', 0))
  assert.ok(schedule('coastal', 0).every(f => f.kind !== 'sand'))
  const wet = {water: .25, highland: .5}
  const local = biome => schedule('local', 0, {...wet, biome})
  assert.notDeepEqual(local('jungle').map(f => f.kind), local('glacier').map(f => f.kind))
  for (const biome of ['orbital', 'facility', 'glacier', 'volcanic', 'jungle', 'desert']) {
    const weights = weatherWeights('local', {...wet, biome})
    const fronts = local(biome)
    assert.ok(fronts.every(f => weights[f.kind] > 0))
    if (biome === 'orbital' || biome === 'facility') {
      assert.ok(fronts.every(f => f.kind === 'clear' || f.kind === 'wind'))
      assert.ok(fronts.some((f, i) => i && f.kind === fronts[i-1].kind))
    } else {
      assert.ok(fronts.every((f, i) => !i || f.kind !== fronts[i-1].kind))
    }
  }
  const rain = sample.filter(f => f.kind === 'rain')
  const durations = {clear: [150, 240], rain: [150, 210], snow: [165, 225], sand: [150, 195], wind: [150, 180]}
  const all = [...sample, ...schedule('training', 1), ...schedule('storm', 47)]
  assert.deepEqual(new Set(all.map(f => f.kind)), new Set(Object.keys(durations)))
  for (const f of all) {
    const [min, max] = durations[f.kind]
    assert.ok(Number.isInteger(f.seconds) && f.seconds >= min && f.seconds <= max)
    assert.ok(f.seconds / 2 >= 75)
  }
  for (const key of ['seconds', 'intensity', 'strength', 'direction']) {
    assert.ok(new Set(rain.map(f => f[key])).size > 1, key)
  }
  for (const f of rain) {
    assert.ok(f.intensity >= .35 && f.intensity <= 1)
    assert.ok(f.strength >= .7 && f.strength <= 2.45)
    if (f.intensity < .78) assert.equal(f.thunder, 0)
  }
})

test('multi-minute weather countdown switches to seconds in the last minute', () => {
  assert.equal(weatherCountdown(240), '4:00后')
  assert.equal(weatherCountdown(125), '2:05后')
  assert.equal(weatherCountdown(60), '1:00后')
  assert.equal(weatherCountdown(59), '59秒后')
  assert.equal(weatherCountdown(10), '10秒后')
})

test('published fronts keep their promised kind and peak across repeated reads and transitions', () => {
  const expected = schedule('storm', 47)
  const {at} = clock(new WeatherPlanner('storm', 47))
  let seconds = 0
  for (const [i, front] of expected.slice(0, 12).entries()) {
    const w = at(seconds)
    assert.equal(w.kind, front.kind)
    assert.notEqual(w.kind, 'sand')
    assert.equal(w.startTick, seconds * HZ)
    assert.equal(w.endTick, (seconds + front.seconds) * HZ)
    assert.equal(w.next, expected[i+1].kind)
    assert.equal(w.nextPeak, expected[i+1].intensity)
    assert.equal(at(seconds + 6).intensity, front.intensity)
    seconds += front.seconds
    const warning = at(seconds - 10)
    assert.deepEqual(at(seconds - 10), warning)
    assert.equal(warning.next, w.next)
    const arrival = at(seconds)
    assert.equal(arrival.kind, warning.next)
    assert.equal(arrival.peak, warning.nextPeak)
  }
})

test('local weather counts reachable uplands and water and retains JSON biomes without artwork', () => {
  const bare = {walk: [1,1,0,0], water: [0,0,0,1], elevation: [0,1,2,0]}
  const terrain = weatherTerrain(bare)
  assert.deepEqual(terrain, {biome: 'badlands', water: .25, highland: .5})
  const flat = weatherWeights('local', {biome: 'badlands', water: 0, highland: 0})
  const wet = weatherWeights('local', terrain)
  assert.ok(wet.rain > flat.rain && wet.sand < flat.sand)
  assert.ok(wet.wind > flat.wind && wet.snow > flat.snow)
  for (const biome of ['volcanic', 'desert']) {
    const dry = weatherWeights('local', {...terrain, biome, water: 0})
    assert.deepEqual(weatherWeights('local', {...terrain, biome}), dry)
    assert.equal(dry.snow, 0)
  }
  const layer = (size, cellSize, value) =>
    ({width: size, height: size, cellSize, data: Array(size * size).fill(value)})
  const field = {
    width: 64, height: 64, tileSize: 32, starts: [{x: 400, y: 400}, {x: 1600, y: 1600}],
    minerals: [{x: 620, y: 500}], walk: layer(256, 8, 1), elevation: layer(256, 8, 0),
    ramps: layer(256, 8, 0), terrain: {...layer(64, 32, 2), legend: {1: '沙漠', 2: 'G26-01'}},
  }
  for (const [tileset, biome] of [[undefined, 'glacier'], ['雨林', 'jungle'], [0, 'badlands']]) {
    const {art, ...physics} = parseFieldJSON(JSON.stringify({...field, tileset}))
    assert.equal(weatherTerrain({...physics, biome: undefined, art}).biome, biome)
    assert.equal(weatherTerrain(physics).biome, biome)
  }
})

test('the warning, change and all-clear use simulation time, including skipped HUD frames', () => {
  const {at} = clock()
  const start = at(0)
  assert.equal(start.kind, 'clear')
  assert.equal(start.next, 'rain')
  assert.equal(start.endTick, 45 * HZ)
  assert.equal(weatherBulletin(start, 35 * HZ - 1), '')
  assert.match(weatherBulletin(start, 35 * HZ), /降雨/)
  const rain = at(45)
  assert.equal(rain.kind, 'rain')
  assert.equal(rain.groundSlow, 0)
  assert.match(weatherBulletin(rain, 47 * HZ), /地面/)
  assert.equal(weatherBulletin(rain, 51 * HZ), '')
  assert.equal(at(55).groundSlow, .01)
  assert.equal(at(90).kind, 'wind')
  assert.equal(at(126).kind, 'sand')
  assert.equal(at(135).groundSlow, .01)
  assert.equal(at(171).groundSlow, 0)
  assert.equal(at(211).kind, 'snow')
  assert.match(weatherBulletin(at(260), 260 * HZ), /融雪/)
  const clear = at(266)
  assert.equal(clear.kind, 'clear')
  assert.equal(Math.abs(start.windDirection - clear.windDirection), 180)
  assert.match(weatherBulletin(clear, 266 * HZ), /消融/)
})

test('light rain and a sheltered wind shift do not announce a ground slow', () => {
  const {at} = clock(script([scripted[0], {...scripted[1], intensity: .6, thunder: 0}, scripted[4], scripted[6]]))
  assert.match(weatherBulletin(at(35), 35 * HZ), /小雨/)
  assert.match(weatherBulletin(at(45), 45 * HZ), /不影响地面/)
  assert.equal(at(51).groundSlow, 0)
  assert.match(weatherBulletin(at(120), 120 * HZ), /风向/)
})

test('only active creep removes fresh snow, including during thaw, for either side', () => {
  const {at, weather} = clock()
  const factor = (kind, x, team = 0) => weather.groundFactor({kind, x, y: 10, team})
  at(60)
  assert.equal(factor('sc2_marine', 12), .99)
  assert.equal(at(211).snowCover, 0)
  const fresh = at(222)
  assert.ok(fresh.snowCover > 0 && fresh.snowCover < 1)
  assert.equal(at(253).snowCover, 1)
  for (const team of [0, 1]) {
    assert.equal(factor('sc2_marine', 12, team), 1)
    assert.equal(factor('sc2_marine', 80, team), .98)
  }
  for (const kind of ['sc2_siege_tank', 'sc2_cyclone']) assert.equal(factor(kind, 80), .99)
  for (const kind of ['worker', 'sc2_scv', 'sc2_drone', 'sc2_probe', 'sc2_mule']) assert.equal(factor(kind, 80), 1)
  close(at(286).snowCover, .5)
  close(factor('striker', 80), .99)
  assert.equal(factor('striker', 12), 1)
  assert.equal(at(307).snowCover, 0)
})

test('rain or sand stacks with thawing snow and creep cancels only the snow term', () => {
  for (const storm of ['rain', 'sand']) {
    const fronts = ['snow', storm, 'clear'].map(kind => scripted.find(f => f.kind === kind))
    const {at, weather} = clock(script(fronts))
    const transition = at(55)
    assert.equal(transition.snowCover, 1)
    assert.match(weatherBulletin(transition, 55 * HZ), /残雪/)
    const now = at(65)
    assert.equal(now.kind, storm)
    close(now.snowCover, .75)
    close(now.groundSlow, .025)
    const factor = (x, kind = 'sc2_marine') => weather.groundFactor({kind, x, y: 0})
    close(factor(80), .975)
    close(factor(12), .99)
    close(factor(80, 'sc2_cyclone'), .9875)
    close(factor(12, 'sc2_cyclone'), .995)
  }
})

test('both movement paths apply weather once, with air speed projected onto travel direction', () => {
  const {weather, at} = clock()
  function stride(data, flying, angle, active) {
    const world = new World('training', 'sc2')
    if (active) world.weather = weather
    const e = world.add(flying ? 'sc2_medivac' : data ? 'sc2_marine' : 'striker', 0, {x: 640, y: 640})
    e.angle = e.hullAngle = angle
    const target = {x: e.x + 300 * Math.cos(angle), y: e.y + 300 * Math.sin(angle)}
    if (data) {
      e.sc2Data.currentSpeed = 10000
      world.sc2Data.physics.stepMoveTo(e, target)
    } else {
      new Movement(world).go(e, target, 10)
    }
    return Math.hypot(e.x - 640, e.y - 640)
  }
  const ratio = (data, flying, angle) => stride(data, flying, angle, true) / stride(data, flying, angle, false)
  at(60)
  for (const data of [false, true]) close(ratio(data, false, 0), .99)
  const wind = at(101).windDirection * Math.PI / 180
  for (const data of [false, true]) {
    close(ratio(data, true, wind), 1.01)
    close(ratio(data, true, wind + Math.PI), .99)
    close(ratio(data, true, wind + Math.PI / 2), 1)
  }
})

test('the same detached public conditions reach both observers and network deltas; game over freezes them', () => {
  const seed = 182
  const sim = new Sim('training', 'training', 'custom', 'terran', 'terran', 'none', undefined, undefined, 'dynamic', seed)
  const first = sim.frame()
  const [opening, expected] = schedule('training', seed)
  assert.equal(first.weather.kind, opening.kind)
  assert.equal(first.weather.intensity, opening.intensity)
  assert.equal(first.weather.windStrength, opening.strength)
  assert.equal(first.weather.windDirection, opening.direction)
  assert.equal(first.weather.endTick, opening.seconds * HZ)
  assert.equal(first.weather.next, expected.kind)
  const full = encodeFrameDelta(undefined, first)
  assert.equal(full.patch.kind, 'full')
  const view = applyFrameDelta(undefined, full.patch)
  assert.deepEqual(view.weather, first.weather)
  for (let i = 0; i < first.weather.endTick + 7 * HZ; i++) sim.step()
  const now = sim.frame()
  assert.equal(now.weather.kind, expected.kind)
  assert.equal(now.weather.intensity, first.weather.nextPeak)
  assert.equal(now.weather.windStrength, expected.strength)
  assert.deepEqual(sim.frame(1).weather, now.weather)
  const delta = encodeFrameDelta(full.baseline, now)
  assert.equal(delta.patch.kind, 'delta')
  assert.deepEqual(applyFrameDelta(view, delta.patch).weather, now.weather)
  now.weather.kind = expected.kind === 'clear' ? 'rain' : 'clear'
  assert.equal(sim.frame().weather.kind, expected.kind)
  sim.surrender()
  const end = sim.frame()
  sim.step()
  assert.equal(sim.tick, end.tick)
  assert.deepEqual(sim.frame().weather, end.weather)
  assert.equal(new Sim('classic').frame().weather, undefined)
})

test('resuming automatic weather restores authoritative snow even while paused and effects are hidden', () => {
  const {at} = clock()
  const snapshot = at(220)
  const visual = new EnvironmentState(), pack = new Snowpack()
  visual.configure({scene: 'terrain', weatherVisible: false, weather: 'snow', intensity: 1, snowDepth: 1.5})
  pack.update(0, visual.snapshot())
  assert.equal(pack.update(220, visual.snapshot()), 1.5)
  const settings = visual.follow(snapshot)
  assert.equal(settings.weatherVisible, false)
  assert.equal(settings.scene, 'terrain')
  assert.equal(pack.update(220, settings, snapshot.snowCover), snapshot.snowCover)
  assert.equal(pack.update(220, settings, 0), 0)
})
