import test from 'node:test'
import assert from 'node:assert/strict'
import {needsRadioFrame} from '../src/presentation/sc2/radio-timing.mjs'

test('SC unit, building and hero radio paint each display frame between snapshots', () => {
  for (const key of ['marineportrait', 'hydraliskportrait', 'zealotportrait',
    'adjutantportrait', 'zergbuildingex2_portrait', 'executorportrait', 'scx_hero_vow']) {
    for (const hz of [60, 90, 120, 144, 240]) {
      let last
      for (let i = 0; i < hz; i++) {
        const frame = {key, time:i/hz, poseTime:2*i/hz, speaking:false}
        assert.equal(needsRadioFrame(frame, last, false), true, key + ' at ' + hz + ' Hz')
        last = frame
        assert.equal(needsRadioFrame({...frame}, last, false), false)
      }
    }
  }
})

test('a paused receiver holds the last image except for layout or voice changes', () => {
  const frozen = {time:7, poseTime:4, speaking:true}
  assert.equal(needsRadioFrame(frozen, undefined, false), true)
  assert.equal(needsRadioFrame({...frozen}, frozen, false), false)
  assert.equal(needsRadioFrame({...frozen}, frozen, true), true)
  assert.equal(needsRadioFrame({...frozen, speaking:false}, frozen, false), true)
  assert.equal(needsRadioFrame({...frozen, poseTime:4.01}, frozen, false), true)
  assert.equal(needsRadioFrame({...frozen, time:7.01}, frozen, false), true)
})

test('WC provider retains the existing distinction between units and selected structures', () => {
  const before = {provider:{}, time:0, poseTime:0, speaking:false}
  const next = {...before, time:1/120, poseTime:1/120}
  assert.equal(needsRadioFrame(next, before, false), false)
  assert.equal(needsRadioFrame({...next, time:.032}, before, false), true)
  assert.equal(needsRadioFrame({...next, followDisplay:true}, before, false), true)
  assert.equal(needsRadioFrame({...next, speaking:true}, before, false), true)
})
