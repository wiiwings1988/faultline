import {test} from 'node:test'
import assert from 'node:assert/strict'
import {regularProfiles} from '../src/application/tavern-regulars.ts'
import {regularCards,regularCardExamples} from '../src/application/tavern-regular-cards.ts'

test('each regular keeps one coherent record independent of the current visit', async ()=>{
  const other=await import('../src/application/tavern-regular-cards.ts?second-client')
  assert.deepEqual(regularCards,other.regularCards)
  assert.equal(regularCards.size,regularProfiles.size)
  for(const [id,profile] of regularProfiles){
    const card=regularCards.get(id)
    assert.equal(card.id,id)
    assert.equal(card.name,profile.name)
    assert.equal(card.avatar,profile.avatar)
    assert.equal(card.simulated,true)
    assert.deepEqual(card.modes.map(m=>m.teamSize),[1,2,3,4])
    const games=card.modes.reduce((total,m)=>total+m.games,0)
    for(const mode of card.modes){
      assert.ok(mode.streak>=0 && mode.streak<=mode.wins && mode.wins<=mode.games)
    }
    assert.equal(card.level,1+Math.floor(games/10))
    assert.equal(new Set(card.races.map(r=>r.race)).size,3)
    assert.equal(card.races.reduce((total,r)=>total+r.games,0),games)
    assert.ok(card.races[0].games>card.races[1].games && card.races[1].games>=card.races[2].games)
    assert.deepEqual(card.rivalry,{games:0,wins:0,together:0})
    assert.equal('modes' in profile,false)
  }
})

test('each background has a real entry from the regular roster in the preview',()=>{
  const races=['wc_human','terran','wc_orc','zerg','wc_undead','protoss','wc_nightelf']
  assert.deepEqual(regularCardExamples.map(c=>c.races[0].race),races)
  for(const example of regularCardExamples){
    assert.equal(regularCards.get(example.id),example)
    assert.equal([...regularCards.values()].filter(c=>c.races[0].race===example.races[0].race).length,5)
  }
})
