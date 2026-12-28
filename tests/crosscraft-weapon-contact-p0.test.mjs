import {test} from 'node:test'
import assert from 'node:assert/strict'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {warcraftShotCue} from '../src/presentation/models/wc3/weapon-cues.ts'
import {contactStyle,impactSurface,contactSound} from '../src/presentation/models/wc3/surface.mjs'

test('the actual weapon take and selected slot distinguish the two blades and air weapons',()=>{
  const shot=(code,slot=1,clip='Attack 1')=>warcraftShotCue({
    type:'shot',sourceKind:'wc3_'+code,weaponSlot:slot,
  },clip)
  assert.equal(shot('Edem'),'blade1')
  assert.equal(shot('Edem',1,'Attack 2'),'blade2')
  assert.equal(shot('Edem',2),undefined)
  assert.equal(shot('hgyr',1),undefined)
  assert.equal(shot('hgyr',2),'drop')
  assert.equal(shot('echm',1),'acidLaunch')
  assert.equal(shot('echm',2),'lightning')
  assert.equal(warcraftShotCue({type:'shot',style:'melee'}),undefined)
  assert.equal(warcraftShotCue({type:'hit',subject:{kind:'wc3_Edem'}}),undefined)
})

test('a Biological flag is not permission to spray blood on animated wood, bone, light or stone',()=>{
  for(const [k,material] of Object.entries({uske:'bone',ewsp:'spirit',emtg:'stone',etol:'wood',etrp:'wood',hmtt:'metal',ogru:'blood',ugho:'ichor'})){
    const s=WC3_UNIT_SPECS['wc3_'+k]
    const surface=impactSurface(s,s.id)
    assert.equal(surface,material,k)
    assert.equal(contactStyle(surface,{cause:'impact'}),material==='metal'?'sparks':material)
    assert.equal(contactStyle(surface,{cause:'fire'}),'singe')
    assert.equal(contactStyle(surface,{deathType:'electrocute'}),'electric')
  }
  assert.equal(contactSound('spirit'),undefined)
  assert.equal(contactSound('bone'),'stone')
  assert.equal(contactSound('wood'),'wood')
  assert.equal(impactSurface(undefined,'sc2_zealot',true),'shield')
  assert.equal(contactStyle('shield',{cause:'fire'}),'shield')
  assert.equal(impactSurface(undefined,'sc2_zergling',false),'ichor')
})
