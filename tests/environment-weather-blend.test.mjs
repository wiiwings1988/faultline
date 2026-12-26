import test from 'node:test'
import assert from 'node:assert/strict'
import {MatchWeather} from '../src/domain/battle-weather.ts'
import {HZ} from '../src/domain/shared.ts'
import {EnvironmentState} from '../src/presentation/stage/environment/state.ts'
import {WeatherBlend} from '../src/presentation/stage/environment/weather-blend.ts'
import {WindField} from '../src/presentation/stage/environment/weather/wind-field.mjs'

const fronts = [
  {kind: 'rain', seconds: 40, strength: 1.5, direction: -165, intensity: 0.9, thunder: 0.7},
  {kind: 'snow', seconds: 45, strength: 2.2, direction: 170, intensity: 0.85, thunder: 0},
  {kind: 'clear', seconds: 40, strength: 0.6, direction: 20, intensity: 0, thunder: 0},
]

function makeMatchClock() {
  let idx = 0
  const planner = {next: () => ({...fronts[idx++ % fronts.length]})}
  const match = new MatchWeather({ignoresSnowSlowAt: () => false}, planner)
  let tick = 0
  return {
    at(sec) {
      const target = Math.round(sec * HZ)
      while (tick < target) match.step(++tick)
      return match.snapshot()
    },
  }
}

test('opening front starts at full strength while automatic boundary transitions continuously without jumps', () => {
  const clock = makeMatchClock()
  const state = new EnvironmentState()
  const blend = new WeatherBlend()

  const w0 = clock.at(0)
  const s0 = state.follow(w0)
  const b0 = blend.update(0, s0, w0)
  assert.equal(b0.rain, w0.intensity)
  assert.equal(b0.surfaceWet, w0.intensity)
  assert.equal(b0.weights.rain, 1)

  // Step across the 40s rain -> snow boundary at 20 Hz and verify every channel moves smoothly.
  let prev = b0
  for (let tick = 1; tick <= 50 * HZ; tick++) {
    const t = tick / HZ
    const cond = clock.at(t)
    const settings = state.follow(cond)
    const cur = blend.update(t, settings, cond)
    assert.ok(Math.abs(cur.rain - prev.rain) < 0.06, `rain jumped at ${t}s: ${prev.rain} -> ${cur.rain}`)
    assert.ok(Math.abs(cur.snow - prev.snow) < 0.06, `snow jumped at ${t}s: ${prev.snow} -> ${cur.snow}`)
    assert.ok(Math.abs(cur.surfaceWet - prev.surfaceWet) < 0.06, `wet jumped at ${t}s`)
    assert.ok(Math.abs(cur.weights.rain - prev.weights.rain) < 0.06, `rain sky weight jumped at ${t}s`)
    assert.ok(Math.abs(cur.weights.snow - prev.weights.snow) < 0.06, `snow sky weight jumped at ${t}s`)
    const angleStep = Math.abs(((((cur.windDirection - prev.windDirection) + 540) % 360) - 180))
    assert.ok(angleStep < 5, `wind direction jumped at ${t}s: ${prev.windDirection} -> ${cur.windDirection}`)
    const sum = cur.weights.clear + cur.weights.rain + cur.weights.snow + cur.weights.sand + cur.weights.wind
    assert.ok(Math.abs(sum - 1) < 1e-6)
    prev = cur
  }
  assert.equal(prev.rain, 0)
  assert.ok(prev.snow > 0.8)
  assert.ok(prev.weights.snow > 0.98)
})

test('live GM switches crossfade media and dry surfaces gradually; pause freezes and snap applies immediately', () => {
  const state = new EnvironmentState()
  const blend = new WeatherBlend()
  let settings = state.configure({scene: 'terrain', weather: 'rain', intensity: 0.8, windDirection: -170, windStrength: 0.8})
  const start = blend.update(10, settings)
  assert.equal(start.rain, 0.8)
  assert.equal(start.surfaceWet, 0.8)

  // Live switch from rain to sand at t = 10s
  settings = state.configure({weather: 'sand', intensity: 0.9, windDirection: 170, windStrength: 2.4})
  const mid = blend.update(10.8, settings)
  assert.ok(mid.rain > 0.05 && mid.rain < 0.8, 'outgoing rain fades gradually')
  assert.ok(mid.sand > 0.05 && mid.sand < 0.9, 'incoming sand builds simultaneously')
  assert.ok(mid.surfaceWet > mid.rain, 'wet surfaces dry more slowly than airborne rain')
  // Shortest arc between -170 and +170 crosses +-180, never 0
  assert.ok(Math.abs(mid.windDirection) > 150, `expected shortest arc near +-180, got ${mid.windDirection}`)

  // Paused frames (dt === 0) must not advance a single value
  const pausedA = blend.update(10.8, settings)
  const pausedB = blend.update(10.8, settings)
  assert.deepEqual(pausedA, pausedB)

  // Paused GM snap applies immediately
  settings = state.configure({weather: 'snow', intensity: 0.75})
  blend.snap()
  const snapped = blend.update(10.8, settings)
  assert.equal(snapped.snow, 0.75)
  assert.equal(snapped.rain, 0)
  assert.equal(snapped.sand, 0)
  assert.equal(snapped.weights.snow, 1)
})

test('WindField integrates travel monotonically across mid-match wind strength shifts', () => {
  const constant = new WindField({windStrength: 1.2, windDirection: 30})
  const stepped = new WindField({windStrength: 1.2, windDirection: 30})
  for (let i = 0; i <= 120; i++) {
    const t = i * 0.5
    assert.ok(Math.abs(constant.sample(t).travel - stepped.sample(t).travel) < 1e-9)
  }

  let prevTravel = stepped.sample(180).travel
  // Abrupt or ramped wind drop at t = 180s must never send sandwalls or water ripples flying backward
  for (const nextStrength of [2.8, 0.4, 2.2, 0.3]) {
    stepped.configure({windStrength: nextStrength})
    const sameTick = stepped.sample(180).travel
    assert.ok(Math.abs(sameTick - prevTravel) < 1e-9, 'changing strength at same timestamp does not teleport travel')
    const nextTick = stepped.sample(180.05).travel
    assert.ok(nextTick >= prevTravel && nextTick - prevTravel < 30, `monotonic bounded step: ${prevTravel} -> ${nextTick}`)
    prevTravel = nextTick
  }
})
