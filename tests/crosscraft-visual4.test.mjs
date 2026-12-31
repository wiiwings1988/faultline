import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Sim} from '../src/domain/sim.ts'
import {WC3_UNIT_SPECS as units} from '../src/units/wc3-catalog.ts'
import {attackPoint,fieldAction,swingPoseTime} from '../src/presentation/models/wc3/animation.mjs'
import {upperBodyClip} from '../src/presentation/models/wc3/moving-cast.mjs'
import {CrossRemains,remainsKey} from '../src/presentation/models/wc3/cross-remains.mjs'
import {WarcraftEffects} from '../src/presentation/stage/wc3-effects/index.mjs'

// Controlled encounter. Unit placement is confined to the initial scenario.
// Observer projects the ordinary combat, damage, ability and removal events.
function encounter(rows) {
  const seats=['wc_nightelf','zerg'].map((race,team)=>({
    race,team,side:team,slotIndex:1,name:race,rules:'warcraft',kind:'human',aiProfile:'none',
  }))
  const actors=[]
  const scenario={init(w) {
    for (const [kind,team,x,y] of rows) actors.push(w.add(kind,team,{x,y}))
  },step(){},snapshot(){return {}}}
  const sim=new Sim('sc2','training','sc2','wc_nightelf','zerg','none',scenario,seats,'legacy',35,true)
  const step=()=>{sim.step();return sim.frame(0)}
  return {sim,actors,step}
}

test('a real attack enters its wind-up before launch and a move cancels the pose',()=>{
  const {actors:[unit,foe],sim,step}=encounter([['wc3_earc',0,790,570],['sc2_zergling',1,940,570]])
  sim.command({action:'attack',ids:[unit.id],target:foe.id},0)
  const first=step()
  const actor=first.entities.find(a=>a.id===unit.id)
  assert.ok(actor.attackWindup>0)
  const spec=units[unit.kind]
  assert.equal(fieldAction(spec,actor,false,false),'attack')
  assert.ok(!first.fx.some(f=>f.type==='shot' && f.shooterId===unit.id))
  const next=step().entities.find(a=>a.id===unit.id)
  assert.ok(next.attackWindup<actor.attackWindup)
  assert.ok(swingPoseTime(attackPoint(spec),next.attackRate,-next.attackWindup,1)>0)
  sim.command({action:'move',ids:[unit.id],x:500,y:570},0)
  const cancel=step().entities.find(a=>a.id===unit.id)
  assert.equal(cancel.attackWindup,undefined)
  assert.notEqual(fieldAction(spec,cancel,false,false),'attack')
  assert.equal(attackPoint(units.wc3_hrtt,true),.125)
  assert.equal(attackPoint(units.wc3_hrtt,false),.5)
})

test('mounted spell animation retains rider channels and does not animate the horse or visibility keys',()=>{
  const names=['bone_chest','L_shoulder_bind_jnt','weapon_bind_jnt','mount_bone_chest','pelvis_bind_jnt','weapon_geo_7']
  const clip=new T.AnimationClip('Spell 1',1,names.map(b=>new T.QuaternionKeyframeTrack(b+'.quaternion',[0],[0,0,0,1])))
  const cast=upperBodyClip(clip)
  assert.deepEqual(cast.tracks.map(t=>t.name),names.slice(0,3).map(b=>b+'.quaternion'))
  assert.equal(upperBodyClip(clip),cast)
})

test('a Warcraft spell hits a Zergling in pursuit and emits a single element-specific impact',()=>{
  const {sim,actors:[dk,ling],step}=encounter([['wc3_Udea',0,791,380],['sc2_zergling',1,953,380]])
  sim.command({ids:[dk.id],action:'ability',ability:'hero:learn:AUdc'},0)
  sim.command({ids:[dk.id],action:'ability',ability:'hero:cast:AUdc',target:ling.id},0)
  let frame=step()
  assert.equal(frame.entities.find(a=>a.id===dk.id).castWindup,.4)
  for(let i=1;i<9;i++)frame=step()
  const flight=frame.fx.find(e=>e.spellId==='AUdc' && e.phase==='cast')
  assert.ok(flight.travelSeconds>0)
  sim.command({ids:[dk.id],action:'move',x:1180,y:460},0)
  for(let i=0;i<Math.round(flight.travelSeconds*20);i++) {
    assert.equal(frame.fx.some(f=>f.type==='hit' && f.subject?.id===ling.id),false)
    frame=step()
  }
  const caster=frame.entities.find(a=>a.id===dk.id)
  assert.equal(caster.spell,'Spell:AUdc')
  assert.ok(caster.moving)
  const hit=frame.fx.find(f=>f.type==='hit'&&f.subject?.id===ling.id)
  assert.equal(hit.hitElement,'death')
  const vfx=new WarcraftEffects(new T.Scene(),()=>0,null,null,new Map())
  vfx.contact(hit,0,24)
  vfx.contact(hit,0,24)
  assert.equal(vfx.active.length,1)
  vfx.draw(.07)
  assert.ok(vfx.b.light.count>0)
  vfx.draw(.6)
  assert.equal(vfx.active.length,0)
  vfx.dispose()
})

test('a visible SC corpse reuses the original death rig and disappears on Raise Dead',async()=>{
  const {sim,actors,step}=encounter([
    ['wc3_earc',0,790,562],['wc3_earc',0,790,625],['sc2_zergling',1,886,610],['wc3_earc',0,790,682],
  ])
  for (const actor of actors.filter(a=>!a.team)) sim.command({action:'attack',ids:[actor.id],target:actors[2].id})
  let frame
  for(let i=0;i<240;i++) frame=step()
  const corpse=frame.corpses.find(c=>c.id===actors[2].id)
  const key=remainsKey(corpse.kind)
  assert.equal(key,'zergling_death')
  // Node has no DOM image decoder. Preserve the authored material channels
  // while sampling the actual bone weights and keyframes from the game GLB.
  const loader=new GLTFLoader().register(()=>({name:'geometryOnly',loadTexture:async()=>new T.Texture()}))
  const bytes=readFileSync(new URL('../assets/placeholder-sc2/terran/models/zergling_death.glb',import.meta.url))
  const rig=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  const field=new CrossRemains(new T.Scene(),{loadGltf:async()=>rig},()=>12)
  field.sync(frame,new Map(),()=>{})
  await Promise.all(field.jobs.values())
  const body=field.actors.get(corpse.id)
  assert.ok(body.children.length>0 && body.children.every(mesh=>mesh.isMesh&&!mesh.isSkinnedMesh))
  const bounds=new T.Box3().setFromObject(body)
  assert.ok(bounds.min.y>=12 && bounds.min.y<12.2)
  const necro=sim.world.add('wc3_unec',0,{x:corpse.x-100,y:corpse.y})
  sim.world.refresh()
  sim.command({ids:[necro.id],action:'ability',ability:'hero:cast:Arai',x:corpse.x,y:corpse.y})
  for(let i=0;i<10;i++)frame=step()
  field.sync(frame,new Map(),()=>{})
  assert.equal(field.actors.size,0)
  assert.equal(body.parent,null)
  assert.equal(frame.entities.filter(e=>e.kind==='wc3_uske').length,2)
  field.reset()
})

test('the cross-faction sniper follows the current visible socket and retires its earlier tracer',()=>{
  const {sim,actors:[hero,enemy],step}=encounter([['scx_hero_shade',0,790,582],['wc3_uaco',1,1001,582]])
  sim.command({action:'attack',ids:[hero.id],target:enemy.id})
  const socket=new T.Vector3(790,27,582)
  const actor={e:hero,body:{muzzleWorld:()=>socket}}
  const fx=new WarcraftEffects(new T.Scene(),()=>0,null,null,new Map([[hero.id,actor]]))
  let shot,spell,loss,started
  for (let tick=1;tick<150;tick++) {
    if (enemy.hp<=125 && enemy.hp>0 && !started) {
      started=sim.tick
      sim.command({action:'ability',ids:[hero.id],ability:'hero:learn:scx_shade_q'})
      sim.command({action:'ability',ids:[hero.id],ability:'hero:cast:scx_shade_q',target:enemy.id})
    }
    const frame=step()
    for (const f of frame.fx) {
      if (f.type==='shot' && f.shooterId===hero.id) shot=f
      if (f.spellId==='scx_shade_q')spell=f
      if (f.type==='blast' && f.subject.id===enemy.id)loss=f
    }
    if (loss) break
  }
  assert.equal(spell.tick-started,16)
  assert.equal(loss.deathType,'silentkill')
  assert.equal(fx.shot(shot,socket,new T.Vector3(shot.tx,16,shot.ty),0),true)
  socket.y=41
  fx.draw(.01)
  assert.equal(fx.active[0].start.y,41)
  fx.spell(spell,.05)
  assert.deepEqual(fx.active.map(s=>s.id),['scx_shade_q'])
  fx.dispose()
})
