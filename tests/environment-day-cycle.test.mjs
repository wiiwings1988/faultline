import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {DAY_CYCLE_TICKS, DAY_PHASE_PRESETS, DAY_TICKS, HZ, dayCycleAt} from '../src/domain/shared.ts'
import {World} from '../src/domain/world.ts'
import {withTerrainImages} from './terrain-images.mjs'

const [{Lighting}, {EnvironmentComposite}] = await withTerrainImages(() => Promise.all([
  import('../src/presentation/stage/environment/index.mjs'),
  import('../src/presentation/stage/composite.mjs'),
]))

test('dayCycleAt progresses smoothly across morning, day, orange dusk, and night and wraps seamlessly', () => {
  const start = dayCycleAt(0)
  const wrap = dayCycleAt(DAY_CYCLE_TICKS)
  assert.equal(start.phase, 'morning')
  assert.equal(start.clock24, '06:00')
  assert.ok(Math.abs(start.morning - wrap.morning) < 1e-12)
  assert.ok(Math.abs(start.dusk - wrap.dusk) < 1e-12)
  assert.ok(Math.abs(start.night - wrap.night) < 1e-12)

  const midday = dayCycleAt(75 * HZ)
  assert.equal(midday.phase, 'day')
  assert.equal(midday.clock24, '12:00')
  assert.equal(midday.morning, 0)
  assert.equal(midday.dusk, 0)
  assert.equal(midday.night, 0)
  assert.equal(midday.day, 1)

  const duskPeak = dayCycleAt(148 * HZ)
  assert.equal(duskPeak.phase, 'dusk')
  assert.equal(duskPeak.dusk, 1)

  const midnight = dayCycleAt(195 * HZ)
  assert.equal(midnight.phase, 'night')
  assert.equal(midnight.clock24, '00:00')
  assert.equal(midnight.night, 1)

  // Verify C0 continuity across every 0.25s step including the 240s -> 0s boundary
  let prev = dayCycleAt(DAY_CYCLE_TICKS - 5)
  for (let tick = 0; tick <= DAY_CYCLE_TICKS; tick += 5) {
    const cur = dayCycleAt(tick)
    assert.ok(Math.abs(cur.morning - prev.morning) < 0.03)
    assert.ok(Math.abs(cur.dusk - prev.dusk) < 0.03)
    assert.ok(Math.abs(cur.night - prev.night) < 0.03)
    prev = cur
  }
})

test('StarCraft rules keep standard sight at night while Warcraft rules apply night sight', () => {
  const scWorld = new World({scenario: 'sc2', rules: 'starcraft'})
  const wcWorld = new World({scenario: 'sc2', rules: 'warcraft'})
  scWorld.tick = DAY_TICKS + 20 * HZ
  wcWorld.tick = DAY_TICKS + 20 * HZ
  assert.equal(dayCycleAt(scWorld.tick).phase, 'night')
  assert.equal(scWorld.isNight(), false)
  assert.equal(wcWorld.isNight(), true)
})

test('Lighting and EnvironmentComposite shift warm orange at dusk and darken cool blue at night', t => {
  const scene = new T.Scene(), rig = new Lighting(scene)
  const film = new EnvironmentComposite(), camera = new T.OrthographicCamera(-5, 5, 5, -5, 1, 100)
  t.after(() => { rig.dispose(); film.dispose() })

  const base = {map: 'ashes', style: 'jungle', scene: 'terrain', weather: 'clear'}
  rig.update({x: 2048, y: 2048}, base, 0, undefined, false, DAY_PHASE_PRESETS.day)
  const dayKey = rig.key.color.clone(), daySkyI = rig.sky.intensity, dayKeyI = rig.key.intensity, dayKeyY = rig.key.position.y

  rig.update({x: 2048, y: 2048}, base, 0, undefined, false, DAY_PHASE_PRESETS.morning)
  const mornSkyI = rig.sky.intensity
  assert.ok(mornSkyI < daySkyI && mornSkyI > daySkyI * 0.75)

  rig.update({x: 2048, y: 2048}, base, 0, undefined, false, DAY_PHASE_PRESETS.dusk)
  const duskKey = rig.key.color.clone(), duskSkyI = rig.sky.intensity, duskKeyY = rig.key.position.y
  // Dusk shifts sunlight strongly toward warm orange (higher R/B ratio, lower B, lower sun height)
  assert.ok(duskKey.r / Math.max(1e-4, duskKey.b) > dayKey.r / Math.max(1e-4, dayKey.b) * 1.45)
  assert.ok(duskKeyY < dayKeyY)
  assert.ok(duskSkyI < daySkyI)

  rig.update({x: 2048, y: 2048}, base, 0, undefined, false, DAY_PHASE_PRESETS.night)
  const nightKey = rig.key.color.clone(), nightSkyI = rig.sky.intensity, nightKeyI = rig.key.intensity
  // Night cools to moonlight (blue > red) and significantly lowers ambient + key intensities
  assert.ok(nightKey.b > nightKey.r)
  assert.ok(nightSkyI < duskSkyI && nightKeyI < dayKeyI * 0.5)

  let current = null
  const renderer = {
    autoClear: true,
    getDrawingBufferSize: v => v.set(160, 90),
    getRenderTarget: () => current,
    setRenderTarget: target => { current = target },
    render() {},
  }
  film.render(renderer, scene, camera, null, null, [], false, null, {...base, dayCycle: DAY_PHASE_PRESETS.day})
  const dayAtmo = film.uniforms.atmosphereColor.value.clone()
  film.render(renderer, scene, camera, null, null, [], false, null, {...base, dayCycle: DAY_PHASE_PRESETS.dusk})
  const duskAtmo = film.uniforms.atmosphereColor.value.clone()
  assert.ok(duskAtmo.r > dayAtmo.r && duskAtmo.b < dayAtmo.b)
})
