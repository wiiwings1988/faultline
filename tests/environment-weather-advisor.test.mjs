import test from 'node:test'
import assert from 'node:assert/strict'
import {HZ} from '../src/domain/shared.ts'
import {WeatherAnnouncements, WEATHER_ALERT_PACK, weatherCue} from '../src/platform/weather-advisor.ts'
import {Sound} from '../src/platform/sound.ts'

const frame = (kind, startTick = 0, tick = startTick, changes = {}) => ({
  tick, winner: null, weather: {kind, startTick, endTick: startTick + 40 * HZ, peak: .85, snowCover: 0, ...changes},
})

test('weather announces at opening and changes, without replaying across pauses, prewarnings or decode latency', () => {
  const calls = new WeatherAnnouncements()
  const opening = frame('snow')
  assert.equal(calls.update(opening, false), 'weather_snow')
  assert.equal(calls.update(opening, false), 'weather_snow')
  calls.consume()
  assert.equal(calls.update(opening, false), undefined)
  assert.equal(calls.update({...opening, tick: 32 * HZ}, false), undefined)
  assert.equal(calls.update(frame('clear', 40 * HZ, 41 * HZ, {snowCover: .8}), false), 'weather_thaw')
  calls.consume()
  assert.equal(calls.update(frame('clear', 80 * HZ), false), 'weather_shift')
  calls.consume()
  assert.equal(calls.update(opening, false), 'weather_snow')
})

test('a stale, muted or terminal weather alert cannot play after the channel clears', () => {
  const calls = new WeatherAnnouncements()
  assert.equal(calls.update(frame('rain'), true), undefined)
  assert.equal(calls.update(frame('rain', 0, HZ), false), undefined)
  assert.equal(calls.update(frame('wind', 40 * HZ), false), 'weather_wind')
  assert.equal(calls.update(frame('wind', 40 * HZ, 50 * HZ), false), undefined)
  assert.equal(calls.update(frame('sand', 80 * HZ), false), 'weather_sand')
  assert.equal(calls.update({...frame('sand', 80 * HZ), winner: 1}, false), undefined)
  assert.equal(calls.update({tick: 0, winner: null}, false), undefined)
  assert.equal(calls.update(frame('clear'), false), 'weather_clear')
})

test('the same short weather sample plays once for all three factions in either language', () => {
  assert.equal(WEATHER_ALERT_PACK, 'presentation/sc2/packs/sfx-weather.js')
  for (const lang of ['zh', 'en']) {
    for (const race of ['terran', 'zerg', 'protoss']) {
      const sound = new Sound(), played = []
      const alert = {duration: .45}
      sound.ctx = {state: 'running', currentTime: 0}
      sound.samples.set('weather_alert', [alert])
      sound.samples.set('adv_' + lang + '_' + race + '_weather_rain', [{duration: 4}])
      sound.playAdvisorBuffer = (sample, combat, weather) => played.push({sample, combat, weather})
      const opening = {...frame('rain'), playerRace: race}
      sound.syncWeatherAlert(opening, false)
      assert.equal(played.length, 0)
      sound.syncWeatherAlert(opening, true)
      sound.syncWeatherAlert(opening, true)
      assert.deepEqual(played, [{sample: alert, combat: false, weather: true}])
      const next = {...frame('wind', 40 * HZ), playerRace: race}
      sound.activeAdvisor = {endAt: 2, combat: true}
      sound.syncWeatherAlert(next, true)
      assert.equal(played.length, 1)
      sound.ctx.currentTime = 3
      sound.syncWeatherAlert(next, true)
      assert.equal(played.length, 2)
      assert.equal(played[1].sample, alert)
    }
  }
})

test('weather events still distinguish light rain over residual snow', () => {
  assert.equal(weatherCue({kind: 'rain', peak: .6, snowCover: 0}), 'weather_drizzle')
  assert.equal(weatherCue({kind: 'rain', peak: .6, snowCover: .3}), 'weather_sleet')
  assert.equal(weatherCue({kind: 'rain', peak: .8, snowCover: 0}), 'weather_rain')
})
