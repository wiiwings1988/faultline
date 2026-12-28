import assert from 'node:assert/strict'
import test from 'node:test'
import {setImmediate as settled} from 'node:timers/promises'
import {MenuMusic, TAVERN_BGM_PACK} from '../src/platform/bgm.ts'

// Record Web Audio scheduling without loading the local-only soundtrack.
function player(t, ready = Promise.resolve(), hasPack) {
  const sources = [], loads = []
  const original = globalThis.window
  const node = {connect() {}, disconnect() {}}
  class Context {
    state = 'running'
    currentTime = 10
    addEventListener() {}
    createGain() {
      return {...node, gain: {cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}}}
    }
    createBufferSource() {
      return {...node, start(when, offset = 0, duration) {
        sources.push(this)
        this.when = when
        this.offset = offset
        this.duration = duration
      }, stop(when) { this.stopAt = when }}
    }
    async decodeAudioData(bytes) {
      const tavern = new Uint8Array(bytes)[0] === 1
      if (tavern) await ready
      return {tavern, duration: 120}
    }
    async close() {}
  }
  globalThis.window = {AudioContext: Context}
  const music = new MenuMusic({async loadVoiceSet(id) {
    loads.push(id)
    return {bgm: [Uint8Array.of(id === TAVERN_BGM_PACK ? 1 : 0)]}
  }}, undefined, true, hasPack)
  t.after(() => {
    music.dispose()
    if (original === undefined) delete globalThis.window
    else globalThis.window = original
  })
  return {music, sources, loads}
}

test('only the weather plays before lift, then the intro plays once across battle returns', async t => {
  const {music, sources, loads} = player(t)
  music.sync('rain', true, true, 'intro')
  await settled()
  assert.ok(loads.includes(TAVERN_BGM_PACK))
  assert.deepEqual(sources.map(s => s.buffer.tavern), [false])
  music.sync('rain', true, true, 'lifting')
  await settled()
  const [weather, song] = sources
  assert.ok(weather.stopAt > song.when)
  assert.equal(song.when, 10.28)
  assert.equal(song.offset, 0)
  assert.equal(weather.loop, true)
  assert.equal(song.loop, false)
  assert.equal(song.duration, 5208964 / 44100)
  music.sync('rain', true, true, 'hall')
  music.unlock()
  await settled()
  assert.equal(sources.length, 2)
  music.sync('rain', false, false)
  music.sync('snow', true, true, 'hall')
  await settled()
  assert.deepEqual(sources.map(s => s.buffer.tavern), [false, true, true])
  assert.equal(sources[2].offset, 13.3)
  assert.equal(sources[2].duration, 5208964 / 44100 - 13.3)
  assert.equal(loads.filter(id => id === TAVERN_BGM_PACK).length, 1)
})

test('natural endings change the disc in the two music sleeves, including after a manual soundtrack', async t => {
  const {music, sources} = player(t, undefined, () => true)
  const pool = music.records.filter(r=>['酒馆乐队','公路金曲'].includes(r.sleeve)).map(r=>r.id)
  assert.equal(pool.length, 12)
  music.sync('rain', true, true, 'hall')
  await settled()
  assert.ok(pool.includes(music.loadedRecordId))
  music.selectRecord('grove')
  await settled()
  sources[0].onended() // stopped by the manual selection
  await settled()
  assert.equal(music.loadedRecordId, 'grove')
  assert.equal(sources.length, 2)
  for (let i = 0; i < 4; i++) {
    const before = music.loadedRecordId
    assert.equal(sources.at(-1).loop, false)
    sources.at(-1).onended()
    await settled()
    assert.equal(sources.length, 3+i)
    assert.ok(pool.includes(music.loadedRecordId))
    assert.notEqual(music.loadedRecordId, before)
    assert.equal(music.recordId, music.loadedRecordId)
  }
  music.pauseRecord()
  sources.at(-1).onended()
  await settled()
  assert.equal(music.recordPaused, true)
  assert.equal(sources.length, 6)
  music.pauseRecord()
  await settled()
  assert.equal(sources.length, 7)
  music.setLoading(true)
  sources.at(-1).onended()
  await settled()
  assert.equal(sources.length, 7)
})

test('leaving during decode cancels the start without consuming the first direct entrance', async t => {
  const {promise, resolve} = Promise.withResolvers()
  const {music, sources} = player(t, promise)
  music.sync('snow', true, true, 'lifting')
  await settled()
  music.sync('snow', false, false)
  resolve()
  await settled()
  assert.equal(sources.length, 0)
  music.sync('snow', true, true, 'hall')
  await settled()
  assert.equal(sources.length, 1)
  assert.equal(sources[0].offset, 0)
  assert.equal(sources[0].buffer.tavern, true)
})

test('campaign, setup, a room and the hall keep a single source at its current position', async t => {
  const {music, sources} = player(t)
  music.sync('rain', true, true, 'hall')
  await settled()
  const song = sources[0]
  for (const weather of ['clear','wind','snow']) {
    music.sync(weather, true, false)
    music.unlock()
    await settled()
  }
  music.sync('sand', true, true, 'hall')
  await settled()
  assert.equal(sources.length, 1)
  assert.equal(song.buffer.tavern, true)
  assert.equal(song.stopAt, undefined)
})

test('a full loader stops the outgoing track immediately and holds the returning menu until hidden', async t => {
  const {music, sources} = player(t)
  music.sync('rain', true, false)
  await settled()
  assert.equal(sources[0].buffer.tavern, true)
  music.setLoading(true)
  assert.equal(sources[0].stopAt, 10)
  music.sync('rain', false, false)
  music.setLoading(false)
  await settled()
  assert.equal(sources.length, 1)
  music.setLoading(true)
  music.sync('wind', true, false)
  music.setLoading(true)
  music.unlock()
  await settled()
  assert.equal(sources.length, 1)
  music.setLoading(false)
  await settled()
  assert.equal(sources.length, 2)
  assert.equal(sources[1].offset, 13.3)
})

test('decode finishing behind the loader stays silent, including a failed launch returning to the same page', async t => {
  const {promise, resolve} = Promise.withResolvers()
  const {music, sources} = player(t, promise)
  music.sync('rain', true, false)
  await settled()
  music.setLoading(true)
  resolve()
  await settled()
  music.unlock()
  await settled()
  assert.equal(sources.length, 0)
  music.setLoading(false)
  await settled()
  assert.equal(sources.length, 1)
  assert.equal(sources[0].offset, 0)
})
