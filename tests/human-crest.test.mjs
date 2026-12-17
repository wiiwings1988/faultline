import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {humanCrest, selectHumanCrest} from '../src/presentation/human-crest.mjs'
import {stamps} from '../src/presentation/hud/glyphs.ts'
import {buildTorso} from '../tools/art/firebat/07/model/cuirass.mjs'

test('the HUD and the authored Firebat chest use the same faction crest', () => {
  assert.ok(stamps.includes('<symbol id="stamp-logo" viewBox="0 0 24 24">' + humanCrest.hud + '</symbol>'))
  const root = new Group()
  buildTorso(root, {})
  const badge = root.getObjectByName('Faultline • cast crest')
  assert.equal(badge.children.length, humanCrest.plates.length)
  for (const [i, piece] of badge.children.entries()) {
    const outline = piece.geometry.parameters.shapes.getPoints().slice(0, -1)
    assert.deepEqual(outline.map(p => p.toArray()), humanCrest.plates[i].map(([x,y]) => [x*.004,y*.004]))
  }
})

test('an unknown crest cannot silently replace the active artwork', () => {
  assert.throws(() => selectHumanCrest('missing'), /Unknown or incomplete human crest/)
  assert.ok(humanCrest.hud && humanCrest.plates.length)
})
