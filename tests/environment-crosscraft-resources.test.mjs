import assert from 'node:assert/strict'
import test from 'node:test'
import {crosscraftMapPlan} from '../src/domain/crosscraft/map-rules.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {hasRelief, installLocalRegion, mapLayout, stormRegion} from '../src/domain/shared.ts'
import {Sim} from '../src/domain/sim.ts'

const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y)

function checkResources(map, rules) {
  const layout = mapLayout(map)
  const starts = (layout.starts.length ? layout.starts : layout.homes)
    .map(({x,y}, index) => ({x,y,team:[0,1,3,6][index]}))
  const plan = crosscraftMapPlan(map, rules, starts)
  assert.deepEqual(plan, crosscraftMapPlan(map, rules, starts))
  const trees = plan.resources.filter(r => r.appearance === 'tree')
  const crystals = plan.resources.filter(r => r.appearance === 'mineral')
  if (rules === 'starcraft') {
    assert.equal(crystals.length, layout.ores.length)
    assert.ok(trees.every(t => t.role === 'none'))
  } else {
    assert.equal(crystals.length, 0, 'Warcraft rules cancel original SC crystal minerals')
    assert.ok(trees.every(t => t.role === 'secondary'))
  }
  const mines = plan.resources.filter(r => r.openingFor !== undefined)
  assert.equal(mines.length,starts.length)
  assert.equal(new Set(mines.map(r => r.openingFor)).size, starts.length)
  for (const start of starts) {
    const mine = mines.find(r => r.openingFor === start.team)
    assert.equal(mine.shape, 'deposit')
    assert.equal(mine.role, rules === 'warcraft' ? 'primary' : 'secondary')
    assert.ok(distance(start,mine) <= (rules === 'warcraft' ? 336 : 704))
    assert.ok(trees.every(tree => distance(start,tree) >= 256), map + ' keeps 256 base courtyard clear of trees')
    assert.ok(trees.some(tree => distance(start,tree) <= 576), map + ' keeps backwood trees around base pocket')
  }
  const points = plan.resources.filter(r => r.appearance !== 'tree')
  for (const tree of trees) {
    assert.equal(tree.shape,'scatter')
    assert.ok(tree.capacity > 0)
    assert.ok(points.every(p => distance(tree,p) >= tree.radius + p.radius + 52))
    if (hasRelief(map)) assert.ok(stormRegion(map).buildable(tree,tree.radius + 16))
  }
}

test('seven-faction StarCraft layouts keep harvesting lanes and nearby usable trees in both rulesets', () => {
  const columns = 256, rows = 192
  const layer = () => new Uint8Array(columns * rows)
  const starts = [{x:620,y:760}, {x:3400,y:2140}]
  const data = {
    columns, rows, starts, walk:layer().fill(1), elevation:layer(), water:layer(), ramps:layer(),
    minerals:starts.flatMap(p => Array.from({length:8}, (_,i) => ({x:p.x + i*64 - 224, y:p.y+300}))),
    vents:starts.map(p => ({x:p.x-350,y:p.y})),
  }
  installLocalRegion(makeLocalRegion(data))
  for (const id of ['ashes','training','storm','coastal','local']) {
    checkResources(id,'starcraft')
    checkResources(id,'warcraft')
  }
})

test('on Ashes an ancient must uproot to eat a nearby real tree and recover over time without consuming its mineral line', () => {
  const seats = ['wc_nightelf','zerg'].map((race,team) => ({
    race,team,side:team,slotIndex:1,kind:'human',rules:'warcraft',name:race,aiProfile:'none',
  }))
  const sim = new Sim('sc2','ashes','sc2','wc_nightelf','zerg','none',undefined,seats,'legacy',7)
  const world = sim.world
  const ancient = world.actors.find(a => a.kind === 'wc3_etol')
  const tree = world.actors
    .filter(a => a.resource?.appearance === 'tree')
    .sort((a, b) => distance(a, ancient) - distance(b, ancient))[0]
  assert.ok(tree && distance(tree, ancient) >= 256)
  const minerals = () => world.actors.filter(a => a.resource?.appearance === 'mineral').map(a => [a.id,a.hp])
  const blocked = () => world.nav.obstacles.some(p => distance(p,tree) < 1 && p.r === tree.resource.radius)
  // Healing now takes 30 seconds. Keep the opposing workers from mining
  // crystals independently during this tree-consumption assertion.
  for(const worker of world.actorsForTeam(1)) if (worker.harvester) {
    worker.finish(true)
    worker.enqueue({action:'hold'})
  }
  const initial = minerals()
  assert.equal(tree.kind,'sc2_mineral')
  assert.ok(blocked())
  ancient.hp -= 300
  sim.command({action:'ability', ability:'hero:cast:Aeat', ids:[ancient.id], x:tree.x, y:tree.y}, 0)
  sim.step()
  assert.equal(world.find(tree.id),tree)
  assert.equal(ancient.hp,ancient.maxHp-300)
  sim.command({action:'ability', ability:'ancient_root', ids:[ancient.id]},0)
  assert.equal(ancient.uprooted,false)
  for(let i=0;i<50;i++) sim.step()
  assert.ok(ancient.uprooted)
  sim.command({action:'ability', ability:'hero:cast:Aeat', ids:[ancient.id], x:tree.x, y:tree.y},0)
  for(let i=0;i<12*20 && world.find(tree.id) && ancient.eatTreeTicks===0;i++) sim.step()
  assert.ok(ancient.eatTreeTicks > 0)
  assert.equal(world.find(tree.id),undefined)
  assert.equal(blocked(),false)
  const hpAtDigestStart = ancient.hp
  for(let i=0;i<5*20;i++) sim.step()
  assert.ok(ancient.hp > hpAtDigestStart + 70)
  for(let i=0;i<30*20;i++) sim.step()
  assert.equal(ancient.hp,ancient.maxHp)
  assert.deepEqual(minerals(),initial)
})
