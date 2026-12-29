import assert from 'node:assert/strict'
import test from 'node:test'
import {setImmediate as settled} from 'node:timers/promises'
import {MenuMusic, TAVERN_BGM_PACK} from '../src/platform/bgm.ts'

// Record Web Audio scheduling without loading the local-only soundtrack.
function player(t, ready = Promise.resolve(), hasPack, saved = new Map(), tavernAvailable=true) {
  const sources = [], effects = [], loads = []
  let time = 10
  const original = globalThis.window
  const node = {connect(target) {this.output=target}, disconnect() {this.output=undefined}}
  class Context {
    state = 'running'
    get currentTime() {return time}
    addEventListener() {}
    createBuffer(channels,length,sampleRate) {
      assert.equal(channels,1)
      const pcm=new Float32Array(length)
      return {sampleRate,duration:length/sampleRate,getChannelData:()=>pcm}
    }
    createGain() {
      const events = []
      return {...node, events, gain: {
        value: 1,
        cancelScheduledValues(at) {events.push(['cancel',at])},
        setValueAtTime(value,at) {events.push(['set',value,at])},
        linearRampToValueAtTime(value,at) {events.push(['ramp',value,at])},
      }}
    }
    createBufferSource() {
      return {...node, connect(gain) {this.output=gain;this.envelope=gain.events}, start(when, offset = 0, duration) {
        if(this.buffer.getChannelData)effects.push(this)
        else sources.push(this)
        this.when = when
        this.offset = offset
        this.duration = duration
      }, stop(when=time) { this.stopAt = when }}
    }
    async decodeAudioData(bytes) {
      const tavern = new Uint8Array(bytes)[0] === 1
      if (tavern) await ready
      return {tavern, duration: 120}
    }
    async close() {}
  }
  globalThis.window = {AudioContext: Context,localStorage:{
    getItem:key=>saved.get(key)??null,
    setItem:(key,value)=>saved.set(key,value),
  }}
  const music = new MenuMusic({async loadVoiceSet(id) {
    loads.push(id)
    if(id.includes('/music-wc_'))return {tracks:[Uint8Array.of(0)]}
    return {bgm: [Uint8Array.of(id === TAVERN_BGM_PACK ? 1 : 0)]}
  }}, undefined, tavernAvailable, hasPack)
  t.after(() => {
    music.dispose()
    if (original === undefined) delete globalThis.window
    else globalThis.window = original
  })
  return {music, sources, effects, loads, advance(seconds){time+=seconds}}
}

test('deck mute leaves the playhead running and silences both manual and automatic changes',async t=>{
  const {music,sources,effects,advance}=player(t,undefined,()=>true)
  music.sync('rain',true,true,'hall')
  await settled()
  const bus=sources[0].output.output
  const master=bus.output
  const before=master.events.length
  music.setRecordMuted(true)
  assert.equal(music.recordPlaying,true)
  assert.equal(music.recordPaused,false)
  assert.equal(sources[0].stopAt,undefined)
  assert.equal(master.events.length,before)
  assert.deepEqual(bus.events.at(-1).slice(0,2),['ramp',0])
  music.selectRecord('grove')
  await settled()
  assert.equal(sources[1].output.output,bus)
  advance(122)
  sources[1].onended()
  await settled()
  assert.equal(sources[2].output.output,bus)
  assert.equal(effects.length,0)
  music.mute(true)
  music.setRecordMuted(false)
  assert.equal(music.recordMuted,false)
  assert.deepEqual(bus.events.at(-1).slice(0,2),['ramp',1])
  assert.deepEqual(master.events.at(-1).slice(0,2),['ramp',0])
  assert.equal(sources.length,3)
  music.mute(false)
  advance(2)
  music.selectRecord('keep')
  await settled()
  assert.equal(effects[0].output,bus)
  music.setRecordMuted(true)
  assert.equal(effects[0].stopAt,134)
})

test('deck volume adjusts only the record bus, survives mute, and restores the last audible level', async t=>{
  const saved=new Map([['wc-sc.tavern.jukebox.volume','43']])
  const {music,sources,effects,advance}=player(t,undefined,()=>true,saved)
  music.sync('rain',true,true,'hall')
  await settled()
  const bus=sources[0].output.output
  const before=bus.output.events.length
  assert.equal(bus.gain.value,.43)
  music.setRecordVolume(29)
  assert.equal(music.recordVolume,29)
  assert.deepEqual(bus.events.at(-1).slice(0,2),['ramp',.29])
  music.setRecordMuted(true)
  assert.equal(music.recordVolume,0)
  music.setRecordMuted(false)
  assert.equal(music.recordVolume,29)
  music.setRecordVolume(0)
  assert.equal(music.recordMuted,true)
  assert.equal(saved.get('wc-sc.tavern.jukebox.volume'),'29')
  music.setRecordVolume(61)
  assert.equal(music.recordMuted,false)
  assert.equal(saved.get('wc-sc.tavern.jukebox.muted'),'0')
  assert.equal(saved.get('wc-sc.tavern.jukebox.volume'),'61')
  assert.equal(bus.output.events.length,before)
  assert.equal(sources.length,1)
  assert.equal(sources[0].stopAt,undefined)
  advance(2)
  music.selectRecord('grove')
  await settled()
  assert.equal(effects[0].output,bus)
  assert.equal(sources[1].output.output,bus)
  assert.deepEqual(bus.events.at(-1).slice(0,2),['ramp',.61])
})

test('saved deck mute leaves the opening audible and is restored before the lift',async t=>{
  const saved=new Map([['wc-sc.tavern.jukebox.muted','1']])
  const {music,sources}=player(t,undefined,undefined,saved)
  music.sync('rain',true,true,'intro')
  await settled()
  const master=sources[0].output.output
  assert.equal(music.recordMuted,true)
  assert.equal(master.gain.value,1)
  music.sync('rain',true,true,'lifting')
  await settled()
  const deck=sources[1].output.output
  assert.equal(deck.output,master)
  assert.equal(deck.gain.value,0)
  music.setRecordMuted(false)
  assert.equal(saved.get('wc-sc.tavern.jukebox.muted'),'0')
})

test('an opening song reused as the first disc moves to the muted deck without restarting',async t=>{
  const saved=new Map([['wc-sc.tavern.jukebox.muted','1']])
  const {music,sources}=player(t,undefined,undefined,saved,false)
  music.sync('sand',true,true,'intro')
  await settled()
  const master=sources[0].output.output
  music.sync('sand',true,true,'lifting')
  await settled()
  assert.equal(sources.length,1)
  assert.equal(sources[0].output.output.output,master)
  assert.equal(sources[0].output.output.gain.value,0)
})

test('manual and automatic drops share a quiet, short cue and never advance the music themselves',async t=>{
  const {music,sources,effects,advance}=player(t,undefined,()=>true)
  music.sync('rain',true,true,'hall')
  await settled()
  assert.equal(effects.length,0)
  advance(2)
  music.selectRecord('grove')
  await settled()
  assert.equal(effects.length,1)
  function checkCue(effect,record,dropAt) {
    const pcm=effect.buffer.getChannelData(0),rate=effect.buffer.sampleRate
    const drop=Math.round((dropAt-effect.when+effect.offset)*rate)
    assert.equal(record.when-dropAt,.5)
    assert.equal(pcm.length-drop,Math.round(.6*rate))
    const loudest=part=>part.reduce((n,v)=>Math.max(n,Math.abs(v)),0)
    assert.ok(loudest(pcm)<=.03101)
    assert.ok(loudest(pcm.subarray(0,rate*.1))>0)
    assert.equal(loudest(pcm.subarray(rate*.15,drop)),0)
    assert.ok(loudest(pcm.subarray(drop,drop+rate*.03))>.005)
    assert.ok(loudest(pcm.subarray(drop+rate*.2,drop+rate*.35))>0)
    return pcm
  }
  const manual=checkCue(effects[0],sources[1],13)
  effects[0].onended()
  await settled()
  assert.equal(sources.length,2)
  advance(121.5)
  sources[1].onended()
  await settled()
  assert.equal(effects.length,2)
  assert.notDeepEqual(checkCue(effects[1],sources[2],134.5),manual)
  music.pauseRecord()
  assert.equal(effects[1].stopAt,133.5)
  music.pauseRecord()
  await settled()
  assert.equal(effects.length,2)
})

test('reduced motion shortens the lift and mute or background never replays the drop',async t=>{
  const {music,sources,effects,advance}=player(t,undefined,()=>true)
  window.matchMedia=()=>({matches:true})
  music.sync('rain',true,true,'hall')
  await settled()
  advance(2)
  music.selectRecord('grove')
  await settled()
  assert.equal(sources[1].when,12.95)
  assert.ok(Math.abs(effects[0].when+effects[0].buffer.duration-13.05)<.0001)
  music.mute(true)
  assert.equal(effects[0].stopAt,12)
  music.selectRecord('keep')
  await settled()
  music.setHidden(true)
  music.mute(false)
  music.selectRecord('grove')
  await settled()
  music.setHidden(false)
  assert.equal(effects.length,1)
})

test('music starts half a second after contact and preserves its opening and final fade', async t => {
  const {music,sources,advance}=player(t,undefined,()=>true)
  music.sync('rain',true,true,'hall')
  await settled()
  advance(2)
  music.selectRecord('grove')
  await settled()
  const [first,next]=sources
  assert.deepEqual(first.envelope.at(-1),['ramp',0,12.45])
  assert.equal(first.stopAt,12.45)
  assert.equal(next.when,13.5)
  assert.equal(next.offset,0)
  assert.equal(music.recordChanging,true)
  assert.deepEqual(next.envelope,[
    ['set',0,13.5],['ramp',.28,14.25],['set',.28,132.6],['ramp',0,133.5],
  ])
  advance(121.5)
  next.onended()
  await settled()
  assert.equal(sources[2].when,135)
  advance(1)
  assert.equal(music.recordChanging,true)
  advance(.5)
  assert.equal(music.recordChanging,false)
})

test('skipping before needle drop and loading silence both pending and outgoing records',async t=>{
  const {music,sources,effects,advance}=player(t,undefined,()=>true)
  music.sync('clear',true,true,'hall')
  await settled()
  advance(2)
  music.selectRecord('grove')
  await settled()
  advance(.125)
  music.selectRecord('keep')
  await settled()
  assert.equal(sources[1].stopAt,12.125)
  assert.ok(sources[1].stopAt<sources[1].when)
  assert.equal(effects[0].stopAt,12.125)
  effects[0].onended()
  music.setLoading(true)
  assert.equal(effects[1].stopAt,12.125)
  for(const source of sources){
    assert.equal(source.stopAt,12.125)
    source.onended()
  }
  await settled()
  assert.equal(sources.length,3)
  assert.equal(music.recordPlaying,false)
})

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
