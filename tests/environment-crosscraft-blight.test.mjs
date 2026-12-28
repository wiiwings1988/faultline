import assert from 'node:assert/strict'
import {advanceRelease} from '../scripts/wc3-release.mjs'
import test from 'node:test'
import {World} from '../src/domain/world.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Observer} from '../src/domain/observer.ts'
import {Movement} from '../src/domain/movement.ts'
import {HZ,blightRadius,isBlighted,siteAllowed} from '../src/domain/shared.ts'
import {onBlight,stepFaction} from '../src/domain/crosscraft/economy.ts'
import {applyFrameDelta,encodeFrameDelta} from '../src/platform/net-protocol.ts'

function match(rules='warcraft') {
  const seats=['wc_undead','zerg'].map((race,team)=>({team,side:team,race,kind:'human',slotIndex:1,name:race,rules,aiProfile:'none'}))
  const world=new World('training','sc2','sc2','wc_undead','zerg','04A',seats)
  const observer=new Observer()
  const engine=new Sc2Engine(world,new Movement(world))
  const view=(team=0)=>observer.frame(world,team,{preserveEvents:true})
  const add=(kind,x,y,team=0)=>world.add(kind,team,{x,y})
  const step=(n=1)=>{
    for(let i=0;i<n;i++){
      world.tick++
      world.blight.step(world)
    }
  }
  return {world,view,step,engine,add}
}

for(const rules of ['warcraft','starcraft']) test(rules+' blight grows from completed structures, uses the same cells in snapshots, healing and build previews',()=>{
  const {world:w,view,step,add}=match(rules)
  const base=add('wc3_unpl',470,286)
  const ghoul=add('wc3_ugho',920,286)
  const tower=add('wc3_uzig',730,286)
  tower.build=.8
  w.refresh()
  w.blight.step(w)
  assert.equal(blightRadius(base),360)
  assert.equal(blightRadius(tower),0)
  const opening=view()
  assert.ok(isBlighted(base,opening.blight))
  assert.ok(!onBlight(w,ghoul))
  const buildable=f=>siteAllowed('wc3_ugrv',ghoul,f.entities,0,'training',f.creep,false,[],[0],f.blightZones,f.blight)
  assert.equal(buildable(opening),false)
  ghoul.hp=100
  stepFaction(w,ghoul)
  assert.equal(ghoul.hp,100)
  tower.build=1
  assert.equal(blightRadius(tower),288)
  step()
  assert.ok(!onBlight(w,ghoul))
  step(HZ)
  const grown=view()
  assert.ok(onBlight(w,ghoul))
  stepFaction(w,ghoul)
  assert.ok(ghoul.hp>100)
  assert.ok(buildable(grown))
  const encoded=encodeFrameDelta(opening,grown)
  const delivered=applyFrameDelta(opening,encoded.patch)
  assert.ok(isBlighted(ghoul,delivered.blight))
  assert.ok(!isBlighted(ghoul,opening.blight))
  for (let x=160;x<1120;x+=13)for(let y=256;y<780;y+=29){
    const p={x,y}
    assert.equal(isBlighted(p,delivered.blight),onBlight(w,p))
  }
  w.blight.dispel(ghoul,82)
  assert.ok(onBlight(w,ghoul))
  tower.hp=0
  step(2)
  assert.ok(onBlight(w,ghoul),'the painted ground remains when the building dies')
  const before=view()
  w.blight.dispel(ghoul,82)
  assert.ok(!onBlight(w,ghoul))
  const after=view()
  assert.equal(isBlighted(ghoul,after.blight),false)
  assert.equal(buildable(after),false)
  assert.ok(isBlighted(ghoul,before.blight))
  assert.ok(onBlight(w,base))
})

test('scouting reveals cells without revealing the hidden source or updates in the fog',()=>{
  const {world:w,view,add,step}=match()
  const base=add('wc3_unpl',450,480)
  const scout=add('sc2_zergling',2180,750,1)
  w.refresh()
  w.blight.step(w)
  assert.equal(view(1).blight,undefined)
  scout.x=935
  scout.y=480
  w.refresh()
  step(5)
  const limited=view(1)
  const edge={x:766,y:480}
  assert.ok(isBlighted(edge,limited.blight))
  assert.ok(!isBlighted(base,limited.blight))
  assert.ok(!limited.entities.some(e=>e.id===base.id))
  scout.x=2180
  w.refresh()
  base.hp=0
  step()
  w.blight.dispel(edge,80)
  assert.ok(isBlighted(edge,view(1).blight),'no live updates outside vision')
  scout.x=935
  w.refresh()
  step(5)
  assert.ok(!isBlighted(edge,view(1).blight))
})

test('a skull can be cleansed by actual priest dispel and does not repaint on the next tick',()=>{
  const {world:w,view,add,step,engine}=match()
  const acolyte=add('wc3_uaco',740,300)
  const priest=add('wc3_hmpr',800,300,1)
  w.upgrades[1].add('Rhpt')
  priest.energy=200
  w.blightZones.push({x:750,y:300,r:131.25,until:180*HZ})
  w.refresh()
  step()
  assert.ok(isBlighted(acolyte,view().blight))
  engine.issue({ids:[priest.id],action:'ability',ability:'hero:cast:Adis',x:750,y:300},1)
  advanceRelease(w,priest,'Adis')
  step()
  assert.ok(!onBlight(w,acolyte))
  assert.equal(isBlighted(acolyte,view().blight),false)
  assert.ok(onBlight(w,{x:640,y:300}))
  assert.ok(view(1).fx.some(e=>e.spellId==='Adis'))
})

test('blight and creep remain independent at the same point',()=>{
  const {world:w,add}=match()
  const base=add('wc3_unpl',520,460)
  const hatch=add('sc2_hatchery',729,466,1)
  w.refresh()
  w.creep.seedOpeningSources(w.actors)
  w.blight.step(w)
  assert.ok(w.creep.hasCreepAt(hatch.x,hatch.y))
  assert.ok(onBlight(w,hatch))
  assert.equal(blightRadius(hatch),0)
  base.hp=0
  w.blight.step(w)
  w.blight.dispel(hatch,120)
  assert.equal(onBlight(w,hatch),false)
  assert.ok(w.creep.hasCreepAt(hatch.x,hatch.y))
})

test('spell snapshots omit concealed sources and preserve only the target seen by each player',()=>{
  const {world:w,view,add}=match()
  const caster=add('wc3_uaco',470,560)
  const foe=add('sc2_zergling',512,560,1)
  w.refresh()
  caster.cloaked=true
  w.emitSpell(caster,'AUdc',foe,.42,30,foe)
  assert.ok(!view(1).fx.some(f=>f.spellId==='AUdc'))
  assert.equal(view(0).fx.find(f=>f.spellId==='AUdc').targetId,foe.id)
  caster.cloaked=false
  w.emitSpell(caster,'AUfn',foe,1,80,foe)
  const visible=view(1).fx.find(f=>f.spellId==='AUfn')
  assert.equal(visible.sourceKind,caster.kind)
  assert.equal(visible.shooterId,caster.id)
  assert.equal(visible.targetId,foe.id)
  assert.equal(visible.phase,'cast')
  assert.ok(visible.id>0)
})
