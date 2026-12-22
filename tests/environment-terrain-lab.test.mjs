import test from 'node:test'
import assert from 'node:assert/strict'
import {HZ,labSiteAt,stormRegion,terrainLab} from '../src/domain/shared.ts'
import {Sim} from '../src/domain/sim.ts'
import {World} from '../src/domain/world.ts'

const {tree,road}=terrainLab
const region=stormRegion('lab')
function industrial(u,v){
  const c=Math.cos(road.angle),s=Math.sin(road.angle)
  return {x:road.x+road.scale*(c*u-s*v),y:road.y+road.scale*(s*u+c*v)}
}

test('lab deck stays open while the octagonal service shaft and foundry block travel and construction',()=>{
  for(const p of [industrial(94,10),industrial(69,10),industrial(-120,-18)]){
    assert.equal(region.fieldAt(p.x,p.y).walk,false)
    assert.equal(region.walkable(p),false)
    assert.equal(region.buildable(p,24),false)
  }
  const edge=industrial(65,10)
  assert.ok(region.walkable(edge))
  assert.equal(region.walkable(edge,16),false)
  assert.ok(region.buildable(industrial(0,74),48))
  const world=new World('lab')
  world.refresh()
  assert.ok(world.nav.clear(industrial(0,-170),industrial(0,170)))
  assert.equal(world.nav.clear(industrial(52,10),industrial(139,10)),false)
})

test('lab cliff has a reachable upper bench and no direct path through the roots',()=>{
  const world=new World('lab')
  world.refresh()
  const upper={x:tree.x,y:tree.y-220}
  assert.ok(region.heightAt(upper.x,upper.y)>100)
  assert.equal(region.heightAt(tree.worker.x,tree.worker.y),0)
  assert.equal(world.nav.clear(tree.worker,upper),false)
  const route=world.nav.route(tree.worker,upper)
  assert.ok(route.length>1)
  assert.ok(Math.hypot(route.at(-1).x-upper.x,route.at(-1).y-upper.y)<2)
  assert.equal(region.buildable({x:tree.x,y:tree.y},32),false)
})

test('both camera presets retain friendly sight for deployment after the idle worker timeout',()=>{
  const sim=new Sim('sc2','lab','custom','terran','terran','none')
  for(let t=0;t<5*HZ;t++)sim.step()
  for(const site of [tree,road]){
    for(const p of [site.focus,site.near])assert.equal(labSiteAt(p.x,p.y),site)
    assert.equal(labSiteAt(site.focus.x+50,site.focus.y),undefined)
    assert.ok(sim.frame().entities.some(e=>e.team===0&&e.kind==='sc2_scv'&&
      Math.hypot(e.x-site.worker.x,e.y-site.worker.y)<16))
    for(const team of [0,1]){
      const drop=site.drops[team]
      sim.debugMarine(team,drop,'sc2_marine')
      sim.step()
      assert.ok(sim.frame().entities.some(e=>e.team===team&&e.kind==='sc2_marine'&&
        Math.hypot(e.x-drop.x,e.y-drop.y)<32))
    }
  }
})
