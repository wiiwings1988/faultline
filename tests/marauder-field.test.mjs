import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkModel, checkSpec} from '../scripts/check-soldier.mjs'
import {marauderSlots} from '../src/presentation/models/marauder/rig.mjs'
import {selectMarauderDeath} from '../src/presentation/models/marauder/death.mjs'
import {MarauderWeight} from '../src/presentation/models/marauder/weight.mjs'
import {AnvilPose,interpolatePunch} from '../src/presentation/models/marauder/anvil-pose.mjs'
import {ANVIL} from '../src/units/anvil.ts'
import {SiegeMarch,stride,plantFraction} from '../src/presentation/models/marauder/march.mjs'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {AnimationMixer,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const read=path=>readFileSync(new URL('../'+path,import.meta.url))
const active=JSON.parse(read('src/units/marauder.spec.json'))
const anvil=JSON.parse(read('tools/art/sc2_marauder/03/field-manifest.json'))
const current=JSON.parse(read('tools/art/sc2_marauder/02/field-manifest.json'))
const shell=read(current.runtime.geometry)

// Preserve both archived suits and 01B3's own movement baseline. The live,
// full-death and split source clips are shared; 02D alone adds a fourth rig.
const spec=structuredClone(current)
spec.runtime.variant='01B3'
spec.runtime.geometry='assets/units/sc2_marauder/01/Marauder-01B3-Low.glb'
spec.runtime.groundMovement={
  slot:'Walk',source:'original',controller:'src/presentation/models/marauder/march.mjs',
  phase:'interpolated-distance',stride:3.10,plantFraction:.15,customRosterBaseSpeed:67.2,basePose:'Stand',
}
spec.runtime.poseLayer={path:'src/presentation/models/marauder/weight.mjs',skin:'custom',
  states:['stand','walk','ready','attack'],soles:['BoneFootR','BoneFootL'],recoil:['Object02','BoneForeArmL']}
const model=spec.model
model.lods.Low={path:spec.runtime.geometry,maxTriangles:14000}
model.bounds={min:[-.603947,0,-.427010],max:[.603301,1.045729,.290000],tolerance:.001}
delete model.externalRig.walk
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

test('03 Anvil base speed is roster-specific and applies before buffs and slows',()=>{
  assert.equal(spec.runtime.groundMovement.customRosterBaseSpeed,67.2)
  assert.equal(current.runtime.groundMovement.customRosterBaseSpeed,19.1)
  assert.equal(anvil.runtime.groundMovement.customRosterBaseSpeed,76.8)
  assert.equal(active.runtime.groundMovement.customRosterBaseSpeed,100.8)
  for(const roster of ['custom','sc2']){
    const world=new World('training','sc2',roster,'terran','terran','anvil')
    const expected=roster==='custom'?76.8:100.8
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

test('03 Anvil snapshot keeps the chassis cadence separate from the legacy walk rate floor',()=>{
  const world=new World('training','sc2','custom','terran','terran','anvil')
  const unit=world.add('sc2_marauder',0,{x:640,y:640})
  const observer=new Observer()
  const view=()=>observer.frame(world,0).entities.find(e=>e.id===unit.id)
  assert.equal(view().moveRate,.76)
  assert.equal(view().marauderWalkRate,1)
  unit.slowTicks=3
  assert.equal(view().moveRate,.4)
  assert.equal(view().marauderWalkRate,.5)
  unit.sc2Data.moveSpeedMultiplier=1.5
  assert.equal(view().marauderWalkRate,.75)
  unit.slowTicks=0
  assert.equal(view().marauderWalkRate,1.5)
  unit.moving=true
  unit.sc2Data.currentSpeed=76.8
  assert.equal(view().marauderWalkRate,1)
  unit.sc2Data.currentSpeed=19.1
  assert.equal(view().moveRate,.4)
  assert.equal(view().marauderWalkRate,.249)
})

for(const base of [19.1,76.8])test('03 Anvil recognises combined slows and a fully blocked step from '+base,()=>{
  const world=new World('training','sc2','custom','terran','terran','anvil')
  const unit=world.add('sc2_marauder',0,{x:640,y:640})
  world.add('sc2_marine',0,{x:320,y:320})
  // Also retain the old 02D sub-.25/tick obstruction regression.
  unit.sc2Data.moveSpeedMultiplier=.5*base/76.8
  unit.slowTicks=40
  const physics=world.sc2Data.physics
  for(let tick=0;tick<26;tick++){
    world.tick=tick
    physics.stepMoveTo(unit,{x:960,y:640})
    physics.stepCrowdSeparation()
    assert.equal(unit.moving,true)
    assert.equal(unit.route.stuck,0)
  }
  assert(Math.abs(unit.x-640-26*base*.25/20)<1e-6)
  unit.sc2Data.preStepX=unit.x
  unit.sc2Data.preStepY=unit.y
  physics.stepCrowdSeparation()
  assert.equal(unit.moving,false)
  assert(unit.route.stuck>0)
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

// Work only on an in-memory copy. Repack the JSON chunk so mutations can
// also exercise a missing attribute or an invalid plate boundary.
function changed02D(change){
  const end=20+shell.readUInt32LE(12)
  const g=JSON.parse(shell.toString('utf8',20,end))
  const binary=Buffer.from(shell.subarray(end))
  const {attributes:a}=g.meshes[0].primitives[0]
  const acc=g.accessors[a._MIRROR]
  const offset=8+g.bufferViews[acc.bufferView].byteOffset+(acc.byteOffset??0)
  const mask=new Float32Array(binary.buffer,binary.byteOffset+offset,4*acc.count)
  change(g.nodes[g.scenes[g.scene].nodes[0]].extras,a,mask)
  const json=Buffer.from(JSON.stringify(g)),size=Math.ceil(json.length/4)*4
  const modified=Buffer.alloc(20+size+binary.length,32)
  shell.copy(modified,0,0,20)
  modified.writeUInt32LE(modified.length,8)
  modified.writeUInt32LE(size,12)
  json.copy(modified,20)
  binary.copy(modified,20+size)
  return modified
}

test('03 gauntlet mesh uses named forearm sockets on all three external rigs',()=>{
  checkSpec(anvil)
  const {runtime,model}=anvil
  assert.equal(runtime.variant,'03')
  assert.equal(runtime.roster,'custom')
  assert.equal(runtime.loadout.effect,ANVIL.effect)
  assert.equal(runtime.groundMovement.customRosterBaseSpeed,ANVIL.speed)
  assert.equal(runtime.geometry,model.lods.Low.path)
  assert.equal(model.lods.Low.maxTriangles,14000)
  const bytes=read(runtime.geometry)
  const meta=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12))).nodes[0].extras
  assert.deepEqual(meta.ports.map(p=>p.joint),['BoneForeArmR','BoneForeArmL'])
  const summary=checkModel(bytes,model,'Low')
  assert.equal(summary.meshes,1)
  assert.equal(summary.triangles,13824)
  assert.equal(meta.platedCount,13208*3)
})

test('03 alternates real knuckles, holds its pose on pause and restores the mixer',async()=>{
  const {rig,action}=await poseRig('Stand',0)
  const pose=new AnvilPose(rig)
  const raw=()=>rig.bones.map(n=>[...n.position,...n.quaternion])
  const before=raw()
  const z=(joint,x)=>{
    const bone=rig.getBoneByName(joint)
    return bone.localToWorld(new Vector3(x,.210,.006).applyMatrix4(rig.boneInverses[rig.bones.indexOf(bone)])).z
  }
  for(const side of ['right','left']){
    const contact={side,phase:'recovery',progress:0}
    const prev={side,phase:'windup',progress:.8}
    assert.deepEqual(interpolatePunch(prev,contact,.5),{...prev,progress:.9})
    assert.equal(interpolatePunch(prev,contact,1),contact)
    pose.apply({anvilSwing:contact},1,'anvil_guard',action,true)
    const right=z('BoneForeArmR',-.465),left=z('BoneForeArmL',.465)
    assert(side==='right'?right>left:left>right)
    const held=raw()
    pose.restore()
    assert.deepEqual(raw(),before)
    pose.apply({anvilSwing:contact,halted:true},1,'anvil_guard',action)
    assert.deepEqual(raw(),held)
    pose.restore()
  }
  pose.dispose()
  assert.deepEqual(raw(),before)
})

test('02D paired mirror plates and named joints fit the declared low shell and four motion sources',()=>{
  checkSpec(current)
  const {model:m,runtime}=current
  assert.equal(runtime.variant,'02D')
  assert.equal(runtime.geometry,'assets/units/sc2_marauder/02/Marauder-02D-Low.glb')
  assert.equal(m.lods.Low.path,runtime.geometry)
  assert.equal(m.lods.Low.maxTriangles,14000)
  assert.equal(runtime.groundMovement.source,'PLACEHOLDER_SC2')
  assert.deepEqual(m.externalRig.walk,{path:'assets/placeholder-sc2/terran/models/thor.glb',clip:'Walk',duration:2})
  const json=JSON.parse(shell.toString('utf8',20,20+shell.readUInt32LE(12)))
  const meta=json.nodes[json.scenes[json.scene].nodes[0]].extras
  const summary=checkModel(shell,m,'Low')
  assert.equal(summary.meshes,1)
  assert.equal(summary.triangles,meta.triangleCount)
  assert(summary.triangles<=m.lods.Low.maxTriangles)
})

test('02D rejects a missing, misaligned or truncated receiver range',()=>{
  const check=change=>checkModel(changed02D(change),current.model,'Low')
  assert.throws(()=>check(meta=>{delete meta.platedCount}),/plated index range/)
  assert.throws(()=>check(meta=>{meta.platedCount++}),/plated index range/)
  assert.throws(()=>check(meta=>{meta.platedCount=meta.triangleCount*3}),/plated index range/)
  assert.throws(()=>check(meta=>{meta.platedCount=3}),/mirror plate in receiver range/)
  assert.throws(()=>check(meta=>{meta.triangleCount++}),/triangle count/)
})

test('02D needs both shoulder masks and must not ripple unmarked surfaces',()=>{
  const check=change=>checkModel(changed02D(change),current.model,'Low')
  assert.throws(()=>check((meta,a)=>{delete a._MIRROR}),/missing _MIRROR/)
  for(const side of [-1,1]){
    assert.throws(()=>check((meta,a,mask)=>{
      for(let i=0;i<mask.length;i+=4){
        if(mask[i]===1 && mask[i+1]===side)mask.fill(0,i,i+4)
      }
    }),/both mirror shoulders/)
  }
  assert.throws(()=>check((meta,a,mask)=>{
    for(let i=0;i<mask.length;i+=4)mask[i+1]*=-1
  }),/shoulder side or joint/)
  assert.throws(()=>check((meta,a,mask)=>{
    for(let i=0;i<mask.length;i+=4)if(mask[i]===0)mask[i+2]=1
  }),/unassigned ripple/)
})

test('02D checks just the donor Walk alongside every original live and death clip',()=>{
  const check=change=>{
    const m=structuredClone(current.model)
    change(m)
    return checkModel(shell,m,'Low')
  }
  assert.throws(()=>check(m=>{delete m.externalRig.walk}),/Thor Walk source/)
  assert.throws(()=>check(m=>{m.externalRig.walk.clip='Stand'}),/Thor Walk source/)
  assert.throws(()=>check(m=>{m.externalRig.walk.duration+=.1}),/Walk duration/)
  assert.throws(()=>check(m=>{delete m.clips.Walk}),/clip names/)
  assert.throws(()=>check(m=>{m.externalRig.death.clips.Death+=.1}),/Death duration/)
  assert.throws(()=>check(m=>{m.externalRig.cut.clips['Death Eviscerate']+=.1}),/Death Eviscerate duration/)
})
