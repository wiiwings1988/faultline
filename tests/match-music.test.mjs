import assert from 'node:assert/strict'
import test from 'node:test'
import {setImmediate as settled} from 'node:timers/promises'
import {BattleAudio} from '../src/platform/battle-audio.ts'

const filename = race => `presentation/sc2/packs/music-${race}.js`
const wc = {wc_human:'terran', wc_orc:'terran', wc_undead:'zerg', wc_nightelf:'protoss'}

// Synthetic IDs travel through the same chunk and Web Audio APIs as the
// installed packs. The tests neither load recordings nor play real sound.
function setup(t, {available = () => true, waitForClip, ambience = false} = {}) {
  const loads = [], sources = [], clips = []
  const clip = name => Uint8Array.of(clips.push(name) - 1)
  const loader = {
    async loadModule(path) {
      loads.push(path)
      if (path.endsWith('/sfx-ambience.js')) {
        return {default: ambience ? {amb_clear:[clip('wind')]} : {}}
      }
      const race = path.match(/^presentation\/sc2\/packs\/music-([a-z_]+)\.js$/)?.[1]
      if (!race) throw new Error('Unexpected music pack ' + path)
      const tracks = [clip(race + '/1'), clip(race + '/2')]
      return {default: race in wc ? {tracks} :
        {tracks, victory:[clip('victory')], defeat:[clip('defeat')]}}
    },
  }
  const node = {connect(other) { this.to = other }, disconnect() { this.disconnected = true }}
  let ctx
  class Context {
    currentTime = 10
    state = 'running'
    constructor() { ctx = this }
    createGain() {
      return {...node, gain:{
        value: 1, targets: [],
        setValueAtTime(value) { this.value = value },
        cancelScheduledValues() {},
        linearRampToValueAtTime(value) { this.value = value },
        setTargetAtTime(value, time, smoothing) {
          this.value = value
          this.targets.push({value, time, smoothing})
        },
      }}
    }
    createBufferSource() {
      return {...node, start() { sources.push(this) }, stop() { this.stopped = true }}
    }
    async decodeAudioData(bytes) {
      const name = clips[new Uint8Array(bytes)[0]]
      await waitForClip?.(name)
      return {name, duration:90, length:0, numberOfChannels:2}
    }
    async suspend() { this.state = 'suspended' }
    async close() { this.state = 'closed' }
  }
  const original = globalThis.window
  globalThis.window = {AudioContext:Context, setTimeout}
  const audio = new BattleAudio(loader, available)
  audio.unlock()
  const frame = (patch = {}) => audio.update(ctx.currentTime * 1000, {
    playerRace:'terran', scenario:'sc2', playing:true, muted:false, paused:false,
    tick:1, winner:null, entities:[], view:{x:0,y:0,w:100,h:100},
    env:{map:'training', scene:'whitebox', weather:'clear', flash:0, creepActive:false},
    ...patch,
  })
  t.after(() => {
    audio.dispose()
    if (original === undefined) delete globalThis.window
    else globalThis.window = original
  })
  return {audio, ctx, loads, sources, frame, played:()=>sources.map(s=>s.buffer.name)}
}

test('preparation and idle frames cannot start music, playback rotates only after a track ends', async t => {
  const {audio, frame, played, sources} = setup(t)
  await audio.prepareForMatch('sc2', 'terran', 10)
  frame({playing:false})
  frame({paused:true})
  frame({muted:true})
  audio.setHidden(true)
  frame()
  audio.setHidden(false)
  frame({campaignMusic:true})
  assert.deepEqual(played(), [])
  frame()
  frame()
  assert.deepEqual(played(), ['terran/1'])
  const master = sources[0].to.to.to.gain
  frame({muted:true})
  assert.equal(master.value, 0)
  frame()
  audio.setHidden(true)
  assert.equal(master.value, 0)
  audio.setHidden(false)
  assert.equal(master.value, 1)
  sources[0].onended()
  frame()
  assert.deepEqual(played(), ['terran/1','terran/2'])
  frame({campaignMusic:true})
  assert.ok(sources[1].stopped && sources[1].disconnected)
  frame({scenario:'classic'})
  frame({playing:false})
  assert.ok(sources[2].stopped)
  frame({scenario:'training'})
  audio.suspendBattlefield()
  assert.ok(sources[3].stopped && sources[3].disconnected)
  assert.deepEqual(played(), ['terran/1','terran/2','terran/1','terran/2'])
})

test('combat, advisor and pause lower just the backing track, with fast attack and smooth release', async t => {
  const {audio, frame, sources, ctx} = setup(t, {ambience:true})
  await audio.prepareForMatch('sc2','terran',10)
  await settled()
  frame()
  const level = sources.find(s=>s.buffer.name==='terran/1').to.gain
  const wind = sources.find(s=>s.buffer.name==='wind').to.gain
  const baseline = wind.value
  assert.equal(level.value, .115)
  frame({combat:true})
  assert.equal(level.value, .048)
  const attack = level.targets.at(-1).smoothing
  ctx.currentTime += .55
  frame()
  assert.equal(level.value, .048)
  ctx.currentTime += .20
  frame()
  assert.equal(level.value, .115)
  assert.ok(level.targets.at(-1).smoothing > attack)
  audio.duckMusic(2)
  frame({combat:true})
  assert.equal(level.value, .035)
  assert.equal(wind.value, baseline)
  frame({paused:true})
  assert.equal(level.value, .032)
  ctx.currentTime += 2.1
  frame()
  assert.equal(level.value, .115)
  frame({winner:0})
  frame({winner:0})
  assert.equal(sources.filter(s=>s.buffer.name==='victory').length, 1)
  assert.equal(sources.find(s=>s.buffer.name==='victory').to.gain.value, .48)
})

for (const native of [true,false]) {
  for (const [playerRace, alternate] of Object.entries(wc)) {
    test(`${playerRace} uses the ${native?'WC3':'fallback SC'} music path without a foreign stinger`, async t => {
      const {audio, frame, sources, played, loads} = setup(t, {available:id=>native || !id.includes('/music-wc_')})
      const expected = native ? playerRace : alternate
      await audio.prepareForMatch('sc2', playerRace, 10)
      frame({playerRace})
      assert.deepEqual(loads.filter(id=>id.includes('/music-')), [filename(expected)])
      assert.deepEqual(played(), [expected+'/1'])
      frame({playerRace,winner:1})
      assert.equal(audio.playOutcomeStinger(playerRace,false), false)
      assert.ok(sources[0].stopped)
      assert.equal(sources.length,1)
    })
  }
}

test('late decodes cannot start during loading or replace the current race, and old PCM is evicted', async t => {
  const {promise, resolve} = Promise.withResolvers()
  const {audio, frame, loads, played} = setup(t, {waitForClip:name=>name.startsWith('terran/') ? promise : undefined})
  frame()
  await settled()
  audio.suspendBattlefield()
  await audio.prepareForMatch('sc2','zerg',10)
  resolve()
  await settled()
  assert.deepEqual(played(), [])
  frame({playerRace:'zerg'})
  assert.deepEqual(played(), ['zerg/1'])
  audio.suspendBattlefield()
  await audio.prepareForMatch('sc2','protoss',10)
  frame({playerRace:'protoss'})
  audio.suspendBattlefield()
  await audio.prepareForMatch('sc2','zerg',10)
  frame({playerRace:'zerg'})
  assert.deepEqual(played(), ['zerg/1','protoss/1','zerg/2'])
  assert.equal(loads.filter(id=>id===filename('zerg')).length,2)
})
