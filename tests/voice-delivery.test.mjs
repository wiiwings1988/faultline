import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {checkVoiceOutput} from '../scripts/voice-pack.mjs'
import {checkVoiceDelivery, checkVoiceSpec, verifyVoicePack} from '../scripts/check-voices.mjs'

const medic = JSON.parse(readFileSync(new URL('../src/units/medic.spec.json', import.meta.url), 'utf8'))

// Exercise the contract without mutating the actual packs or their recordings.
function medicCues() {
  const clips = {}
  for (const [event, count] of Object.entries(medic.voice.events)) {
    if (Number.isInteger(count)) clips[event] = Array.from({length: count}, (_, i) => event + '-' + i + '.mp3')
  }
  clips.stop = [clips.select[0]]
  clips.hold = [clips.select.at(-1)]
  return clips
}

test('the complete shipping roster meets the voice delivery contract', () => {
  assert.doesNotThrow(() => checkVoiceDelivery())
})

test('every unit declares voice, both languages and every required event', () => {
  assert.doesNotThrow(() => checkVoiceSpec(medic))
  for (const omit of [
    spec => delete spec.voice,
    spec => delete spec.voice.locales.en,
    spec => delete spec.voice.locales.zh,
    spec => delete spec.voice.events.skillStart,
    spec => delete spec.voice.events.burnt,
    spec => delete spec.voice.events.harvest,
  ]) {
    const spec = structuredClone(medic)
    omit(spec)
    assert.throws(() => checkVoiceSpec(spec))
  }
})

test('missing and inapplicable events require a real explanation', () => {
  for (const reason of ['', '   ', 'TODO']) {
    const spec = structuredClone(medic)
    spec.voice.events.hurt = {missing: reason}
    assert.throws(() => checkVoiceSpec(spec))
    spec.voice.events.hurt = {notApplicable: reason}
    assert.throws(() => checkVoiceSpec(spec))
  }
})

test('a documented gap in one language cannot excuse the other language', () => {
  const spec = structuredClone(medic)
  spec.voice.events.hurt = {
    zh: 1,
    en: {missing: '本版英文包没有医疗兵存活受击录音，画面内受击暂时只播放护甲音效。'},
  }
  const cues = medicCues()
  delete cues.hurt
  assert.doesNotThrow(() => checkVoiceSpec(spec))
  assert.doesNotThrow(() => verifyVoicePack(spec.voice, 'en', cues))
  assert.throws(() => verifyVoicePack(spec.voice, 'zh', cues))
  delete spec.voice.events.hurt.en
  assert.throws(() => checkVoiceSpec(spec))
})

test('a required event must supply enough distinct recordings in each pack', () => {
  for (const lang of ['zh', 'en']) {
    const cues = medicCues()
    assert.doesNotThrow(() => verifyVoicePack(medic.voice, lang, cues))
    delete cues.skillStart
    assert.throws(() => verifyVoicePack(medic.voice, lang, cues))
    cues.skillStart = []
    assert.throws(() => verifyVoicePack(medic.voice, lang, cues))
    cues.skillStart = ['one.mp3', 'one.mp3']
    assert.throws(() => verifyVoicePack(medic.voice, lang, cues))
  }
})

test('reuse must use the named recordings and fallback must match runtime dispatch', () => {
  const cues = medicCues()
  const spec = structuredClone(medic)
  assert.doesNotThrow(() => verifyVoicePack(spec.voice, 'zh', cues))
  assert.throws(() => verifyVoicePack(spec.voice, 'zh', {...cues, stop: [cues.move[0]]}))
  spec.voice.events.burnt = {fallback: 'move'}
  assert.throws(() => {
    checkVoiceSpec(spec)
    verifyVoicePack(spec.voice, 'zh', cues)
  })
})

test('a whole-unit exception cannot be silent about its reason or conceal a partial event table', () => {
  const spec = structuredClone(medic)
  spec.voice = {kinds: ['medic'], missing: '本地开发版双语素材库尚未提供该角色的录音。'}
  assert.doesNotThrow(() => checkVoiceSpec(spec))
  spec.voice.events = {ready: 1}
  assert.throws(() => checkVoiceSpec(spec))
  spec.voice = {kinds: ['medic'], missing: '无'}
  assert.throws(() => checkVoiceSpec(spec))
})

test('the built language pack must be in the lazy manifest and contain the referenced bytes', () => {
  const id = 'presentation/sc2/packs/voice-en-medic.js'
  const bytes = Buffer.from('audio-fixture')
  const output = new Map(['index','bank','events','skills'].map(k => ['presentation/voice/' + k + '.js','module']))
  const packs = new Map([[id,new Map([['ready.mp3',bytes]])]])
  const inspect = lazy => checkVoiceOutput({packs,overrides:new Map()},output,lazy)
  const lazy = {[id]:'hash'}
  assert.throws(() => inspect(lazy))
  output.set(id, 'unrelated bytes')
  assert.throws(() => inspect(lazy))
  output.set(id, 'data:audio/mpeg;base64,' + bytes.toString('base64'))
  assert.throws(() => inspect({}))
  assert.doesNotThrow(() => inspect(lazy))
})
