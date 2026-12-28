// Isolated ability probes have no movement, income or combat loop. Advance the
// same 20 Hz spell subsystem through the release and any declared flight, then
// let each probe examine uncommitted damage just as it does for instant spells.
import assert from 'node:assert/strict'
import {HZ} from '../src/domain/shared.ts'
import {SC_HERO_SPECS,isScHeroKind} from '../src/units/sc-hero-catalog.ts'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'

export function advanceRelease(w,a,id) {
  const tick=()=>{w.tick++;w.heroes.step()}
  const started=w.tick
  const key='hero:cast:'+id
  if (a.order?.ability==='hero:prepare:'+id) {
    const spec=isScHeroKind(a.kind) ? SC_HERO_SPECS[a.kind] : WC3_UNIT_SPECS[a.kind]
    const ticks=Math.round(spec.castPointSec*HZ)
    assert.equal(w.heroes.windupRemaining(a),ticks/HZ)
    const before=a.energy
    for(let i=1;i<ticks;i++)tick()
    assert.equal(a.energy,before,'early debit '+id)
    assert.ok(!a.abilityCds.has(key),'early cooldown '+id)
    tick()
  }
  const event=w.events.findLast(e=>e.tick>=started && e.type==='spell' && e.phase==='cast' &&
    e.shooterId===a.id && e.spellId===id)
  if (event?.travelSeconds) {
    const n=Math.round(event.travelSeconds*HZ)
    for (let i=0;i<n;i++)tick()
  }
}
