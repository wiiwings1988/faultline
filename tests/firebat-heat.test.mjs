import test from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {HZ} from '../src/domain/shared.ts'
import {heatBar, heatPercent, isRedHot, secondsToFull} from '../src/presentation/firebat-heat.ts'

test('red heat is a cue at 3.6 s, forced vent follows six full seconds of Q', () => {
  const sim = new Sim('training')
  const bats = () => sim.frame().entities.filter(e => e.team === 0 && e.firebat)
  const ids = bats().map(e => e.id)
  assert.equal(ids.length,3)
  sim.command({action:'push',ids,x:1160,y:1140})
  for (let tick=1; tick<=6*HZ; tick++) {
    sim.step()
    if (tick === 4*HZ) sim.command({action:'cease',ids:[ids[1]]})
    const [first,stopped] = bats()
    assert.equal(first.firebat.mode,'push')
    assert.equal(first.firing,true)
    assert.ok(Math.abs(first.firebat.heat - tick/(6*HZ)) < 1e-8)
    assert.equal(isRedHot(first.firebat.heat),tick >= 3.6*HZ)
    if (tick===1) assert.equal(secondsToFull(first.firebat.heat),6)
    if (tick===3.6*HZ) assert.equal(secondsToFull(first.firebat.heat),2.4)
    if (tick===6*HZ) assert.equal(secondsToFull(first.firebat.heat),0)
    assert.equal(heatPercent(heatBar(first.firebat)) === 100,tick === 6*HZ)
    if (tick >= 4*HZ) {
      assert.equal(stopped.firebat.mode,'idle')
      assert.equal(heatBar(stopped.firebat),stopped.firebat.heat)
      assert.ok(heatBar(stopped.firebat) < 1)
    }
  }
  // The renderer may first see the cooldown after several steps in a batch.
  for (let tick=1; tick<=2*HZ; tick++) {
    sim.step()
    const [first] = bats()
    const state = first.firebat
    assert.equal(state.mode,tick === 2*HZ ? 'idle' : 'vent')
    assert.ok(Math.abs(state.timer - (2-tick/HZ)) < 1e-8)
    if (tick <= .2*HZ) assert.equal(heatBar(state),1)
    if (tick >= .4*HZ) assert.ok(Math.abs(heatBar(state)-state.heat) < 1e-8)
  }
})
