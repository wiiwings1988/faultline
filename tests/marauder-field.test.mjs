import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkModel, checkSpec} from '../scripts/check-soldier.mjs'
import {marauderSlots} from '../src/presentation/models/marauder/rig.mjs'
import {selectMarauderDeath} from '../src/presentation/models/marauder/death.mjs'
import {MarauderWeight} from '../src/presentation/models/marauder/weight.mjs'
import {SiegeMarch,stride,plantFraction} from '../src/presentation/models/marauder/march.mjs'
import {World} from '../src/domain/world.ts'
import {AnimationMixer,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const read=path=>readFileSync(new URL('../'+path,import.meta.url))
const spec=JSON.parse(read('src/units/marauder.spec.json'))
const model=spec.model
const glb=read(spec.runtime.geometry)

async function poseRig(clipName,seconds){
  const raw=read(model.externalRig.live)
  const loader=new GLTFLoader().register(parser=>({
    name:'MotionOnly',beforeRoot(){for(const node of parser.json.nodes)delete node.mesh},
  }))
  const {scene,parser,animations}=await loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'')
  const rig=await parser.getDependency('skin',0)
  const mixer=new AnimationMixer(scene)
  const action=mixer.clipAction(animations.find(clip=>clip.name===clipName)).play()
  action.time=seconds
  mixer.update(0)
  const point=name=>rig.getBoneByName(name).getWorldPosition(new Vector3())
  return {action,point,layer:new MarauderWeight(rig),rig}
}

test('01B3 brace lowers the stance, preserves planted ankles and does not drift while paused',async()=>{
  const {action,point,layer}=await poseRig('Stand',0)
  const initial=point('Root')
  const boots=spec.runtime.poseLayer.soles.map(point)
  layer.apply({},0,'stand',action)
  const held=point('Root')
  assert(held.y < initial.y)
  for(let i=0;i<2;i++){
    assert(point(spec.runtime.poseLayer.soles[i]).distanceTo(boots[i])<1e-5)
  }
  layer.restore()
  assert(point('Root').distanceTo(initial)<1e-7)
  layer.apply({},0,'stand',action)
  assert(point('Root').distanceTo(held)<1e-7)
})

test('01B3 limits only the displayed right piston stroke and restores the input pose',async()=>{
  const {action,layer,rig}=await poseRig('Attack Right',.1)
  const ram=rig.getBoneByName('Object02')
  const before=ram.position.clone()
  layer.fire('right',0)
  layer.apply({firing:true},.1,'attack_mirror_right',action)
  assert(ram.position.distanceTo(before)>.001)
  layer.restore()
  assert(ram.position.distanceTo(before)<1e-7)
  assert.equal(action.time,.1)
})

test('01B2 remains reproducible as an offline comparison',()=>{
  const previous=structuredClone(model)
  const path='assets/units/sc2_marauder/01/Marauder-01B2-Low.glb'
  previous.lods.Low.path=path
  assert.equal(checkModel(read(path),previous,'Low').triangles,12916)
})

test('01B3 fixed sockets and named weights fit live, death and evisceration armatures',()=>{
  checkSpec(spec)
  const summary=checkModel(glb,model,'Low')
  // Two removed hoses, eight cuffs and four fittings account for 1,148 faces.
  assert.equal(summary.triangles,12088)
  assert.equal(summary.meshes,1)
})

test('01B3 rejects a swapped death rig or edited attack duration',()=>{
  const wrongRig=structuredClone(model)
  wrongRig.externalRig.cut=structuredClone(model.externalRig.death)
  assert.throws(()=>checkModel(glb,wrongRig,'Low'),/split rig/)
  const wrongAttack=structuredClone(model)
  wrongAttack.clips['Attack Right']+=.1
  assert.throws(()=>checkModel(glb,wrongAttack,'Low'),/Attack Right duration/)
})

test('01B3 cannot silently attach a missing cannon to the root',()=>{
  assert.throws(()=>marauderSlots([{name:'Root'}],['Object02'],false),/missing armour joint/)
  assert.deepEqual(marauderSlots([{name:'Mesh02'},{name:'BoneShoulderR'}],
    ['BoneArmR','Object02','BoneForeArmR'],true),[1,0,0])
})

test('01B3 standard falls never pick the blast or silent tracks',()=>{
  const clips=Object.keys(model.externalRig.death.clips).map(name=>({name}))
  for(let id=0;id<12;id++) {
    const clip=selectMarauderDeath(clips,'normal',id)
    assert.match(clip.name,/^Death(?: 0[12])?$/)
  }
  assert.equal(selectMarauderDeath(clips,'blast').name,'Death Blast')
  assert.equal(selectMarauderDeath(clips,'silentkill').name,'Death Silentkill')
})

test('01B3 base speed is roster-specific and applies before buffs and slows',()=>{
  for(const roster of ['custom','sc2']){
    const world=new World('training','sc2',roster)
    const expected=roster==='custom'?67.2:100.8
    for(const team of [0,1]){
      const actor=world.add('sc2_marauder',team,{x:640,y:640})
      const speed=()=>world.sc2Data.physics.effectiveMaxWorldSpeed(actor)
      assert(Math.abs(speed()-expected)<1e-6)
      world.upgrades[team].add('marauder_mirror_armor')
      assert(Math.abs(speed()-expected)<1e-6)
      actor.sc2Data.moveSpeedMultiplier=1.5
      assert(Math.abs(speed()-expected*1.5)<1e-6)
      actor.slowTicks=3
      assert(Math.abs(speed()-expected*.75)<1e-6)
    }
  }
})

test('01B3 holds both contacts after each landing while the actor keeps moving',()=>{
  const {unitsPerMetre:scale,groundMovement}=spec.runtime
  assert.equal(plantFraction,groundMovement.plantFraction)
  const gait=new SiegeMarch(scale)
  const step=stride*.5
  const at=t=>{
    const z=t*step
    gait.advance({x:z*scale,y:0,id:5},.05,true)
    const feet=[{sign:-1},{sign:1}]
    for(const s of feet)gait.foot(s)
    return {feet,worldZ:z+gait.offset,pose:gait.pose,z}
  }
  for(let i=0;i<20;i++)at(i/20)
  for(const start of [1,2]){
    const first=at(start+.05),last=at(start+.19)
    assert(last.z>first.z)
    assert(Math.abs(last.pose-first.pose)<1e-6)
    assert(Math.abs(last.worldZ-first.worldZ)<1e-6)
    for(let i=0;i<2;i++){
      const a=first.feet[i],b=last.feet[i]
      assert(Math.abs(first.z+a.footZ-last.z-b.footZ)<1e-6)
      assert(Math.abs(a.toePitch)<1e-6)
    }
    assert(at(start+.3).pose>last.pose)
    at(start+.65)
  }
})

test('01B3 march advances by actual displacement and alternates the support boot',()=>{
  const {unitsPerMetre:scale,groundMovement}=spec.runtime
  assert.equal(groundMovement.stride,stride)
  assert.equal(groundMovement.source,'original')
  const gait=new SiegeMarch(scale)
  const right={sign:-1},left={sign:1}
  const step=x=>gait.advance({x:x*scale*stride,y:0,id:5},.05,true)
  step(0)
  step(.15)
  gait.foot(right)
  gait.foot(left)
  const contact=right.footZ
  assert(right.footY<left.footY)
  step(.26)
  gait.foot(right)
  assert(Math.abs(right.footZ-contact+.11*stride)<1e-6)
  for(const t of [.36,.46,.56,.65])step(t)
  gait.foot(right)
  gait.foot(left)
  assert(left.footY<right.footY)
  const held=gait.phase
  gait.advance({x:1000,y:0,id:5,halted:true},.05,true)
  gait.advance({x:1000,y:0,id:5},.05,true)
  gait.advance({x:0,y:0,id:5},.05,true)
  assert.equal(gait.phase,held)
})

test('01B3 event-time firing does not rewind the walk or advance either foot',async()=>{
  const {layer,action}=await poseRig('Stand',0)
  const e={id:5,x:0,y:0,angle:0,moving:true}
  layer.apply(e,0,'walk',action)
  layer.restore()
  layer.apply({...e,x:10},.1,'walk',action)
  const phase=layer.march.phase
  assert(phase>0)
  layer.restore()
  layer.fire('left',.125)
  layer.apply({...e,moving:false,firing:true},.125,'attack_mirror_left',action,true)
  assert.equal(layer.march.phase,phase)
  layer.restore()
  layer.apply({...e,x:20},.2,'walk',action)
  assert(Math.abs(layer.march.phase-2*phase)<1e-6)
  assert.equal(layer.soles().length,2)
})
