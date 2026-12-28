import assert from 'node:assert/strict'
import test from 'node:test'
import {audit} from '../scripts/wc3-skill-audit.mjs'
import {WC3_ABILITIES,WC3_ROSTERS,WC3_DEPENDENCIES} from '../src/units/wc3-catalog.ts'

test('all melee hero levels and regular spell commands cause their stated world changes',()=>{
  const frames = new Set()
  const rows = audit(({kind,id,rank,frame})=>{
    assert.ok(frame.fx.some(e=>e.type==='spell' && e.spellId===id && e.phase==='cast'))
    frames.add([kind,id,rank].join('/'))
  })
  const roster = [...Object.values(WC3_ROSTERS).flatMap(r=>r.heroes),...WC3_DEPENDENCIES.wc3_ntav.sellUnits]
  const heroRows = rows.filter(row=>row.hero)
  assert.equal(heroRows.length,96)
  for (const kind of roster) {
    const skills = heroRows.filter(row=>row.kind===kind)
    assert.equal(skills.length,4,kind)
    for (const {id,results} of skills) assert.equal(results.length,WC3_ABILITIES[id].levels,id)
  }
  const errors = []
  for (const {kind,id,results} of rows) {
    for (const {rank,error} of results) {
      if (error) errors.push(kind + '/' + id + '/' + rank + ' ' + error)
    }
  }
  assert.deepEqual(errors,[])
  assert.ok(frames.size>=335,'an active spell lost its caster-visible event')
})
