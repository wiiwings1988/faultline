import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {AnimationMixer,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {checkModel,checkSpec} from '../scripts/check-soldier.mjs'
import {MissileRack,MissilePose} from '../src/presentation/models/marauder/pod-rig.mjs'
import {infantryClips,RUN_SPEED} from '../src/presentation/models/marauder/infantry-run.mjs'
import {suitVersion,marauderSlots} from '../src/presentation/models/marauder/rig.mjs'
import {MISSILE_PODS} from '../src/units/missile-pods.ts'

const read=path=>readFileSync(new URL('../'+path,import.meta.url))
const spec=JSON.parse(read('src/units/marauder.spec.json'))
const bytes=read(spec.runtime.geometry)
const meta=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12))).nodes[0].extras
const {guide,pod}=meta.mechanism
const vec=(array,sign=1)=>new Vector3(sign*array[0],array[1],array[2])
const close=(a,b)=>assert(a.distanceTo(b)<1e-5,a.toArray()+' vs '+b.toArray())
const rest=(bone,p)=>p.clone().applyQuaternion(bone.quaternion).add(bone.position)
function connected(s){
  close(rest(s.arm,s.shoulder),s.shoulder)
  close(rest(s.arm,s.elbow0),rest(s.sleeve,s.elbow0))
  close(rest(s.sleeve,s.wrist0),rest(s.hand,s.wrist0))
}
function gripping(rack,s){
  close(rest(s.sleeve,s.wrist0),rest(rack.guide,s.wrist0))
  close(rest(s.hand,s.wrist0),rest(rack.guide,s.wrist0))
  assert(s.hand.quaternion.angleTo(rack.guide.quaternion)<1e-5)
}
async function source(key='live'){
  const path=spec.model.externalRig[key]
  const b=read(key==='live'?path:path.path)
  const loader=new GLTFLoader().register(parser=>({
    name:'Joints',beforeRoot(){for(const n of parser.json.nodes)delete n.mesh},
  }))
  const {scene,parser,animations}=await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')
  return {rig:await parser.getDependency('skin',0),scene,animations}
}

test('04A is identified even when closed; historical variants keep distinct resources',()=>{
  assert.equal(suitVersion({podOpen:0}),'04A')
  assert.equal(suitVersion({anvil:true}),'03')
  assert.equal(suitVersion({}),'02D')
  assert.equal(spec.runtime.variant,'04A')
  assert.equal(spec.runtime.geometry,spec.model.lods.Low.path)
  assert.equal(spec.runtime.loadout.cellsPerSide,pod.cells.length)
  assert(Math.abs(spec.runtime.groundMovement.customRosterBaseSpeed-MISSILE_PODS.speed)<1e-6)
  checkSpec(spec)
  const summary=checkModel(bytes,spec.model,'Low')
  assert.equal(summary.meshes,1)
  assert.equal(summary.triangles,13134)
  assert.equal(meta.platedCount,12910*3)
})

test('04A hands, elbows, pistons, doors and cell sockets remain joined when interrupted',async()=>{
  const {rig}=await source()
  const rack=new MissileRack(rig,meta.mechanism)
  const at=name=>rack.rig.getBoneByName(name)
  let t=0
  for(const p of [0,.125,.375,.75,.65,.55,.675,.8,1,1,1,.95,.72,.48,.18,0]){
    rack.update(p,t+=.05)
    if(p===0)close(rack.guide.position,new Vector3())
    for(const side of rack.sides){
      connected(side)
      gripping(rack,side)
      close(side.lid.scale,new Vector3(1,1,1))
    }
    for(const [id,s] of [['R',-1],['L',1]]){
      const arm=at('AimArm'+id),fore=at('AimForeArm'+id)
      close(rest(arm,vec(guide.shoulder,s)),vec(guide.shoulder,s))
      close(rest(arm,vec(guide.elbow,s)),rest(fore,vec(guide.elbow,s)))
      close(rest(fore,vec(guide.wrist,s)),rest(rack.guide,vec(guide.wrist,s)))
      const center=vec(pod.stowed,s),hinge=center.clone().add(vec(pod.hinge,s))
      const box=at('Pod'+id),base=vec(pod.base,s),pin=center.clone().add(vec(pod.tip,s))
      close(rest(box,hinge),rest(at('Lid'+id),hinge))
      close(rest(at('Link'+id),base),base)
      close(rest(at('Rod'+id),pin),rest(box,pin))
      assert(rest(box,pin).distanceTo(base)<=pod.linkLength+pod.rodLength)
      if(p===1)close(rest(box,center),vec(pod.open,s))
      if(p===0)close(rest(box,center),center)
    }
  }
})

test('04A mirror lids float over their own cells, fire, retract and return to ordinary hinges',async()=>{
  const {rig}=await source()
  const rack=new MissileRack(rig,meta.mechanism)
  rack.update(0,0)
  assert.equal(rack.lids,null)
  rack.equip(true)
  const pair=rack.lids
  rack.equip(true)
  assert.equal(rack.lids,pair)
  const [right,left]=pair.parts
  assert.equal(pair.parts.length,2)
  assert.notEqual(right.mesh.material,left.mesh.material)
  const initial=pair.parts.map(({mesh})=>mesh.position.clone())
  let time=0
  for(const p of [0,.55,.4,.72,1]){
    rack.update(p,time+=.05)
    for(const [i,{s,u,mesh}] of pair.parts.entries()){
      assert.equal(s,rack.sides[i])
      assert.equal(mesh.parent,s.module)
      assert(mesh.castShadow && mesh.customDepthMaterial)
      close(s.lid.scale,new Vector3(.001,.001,.001))
      close(rest(s.lid,s.start.clone().multiply(s.lid.scale)),rest(s.module,s.start))
      assert(mesh.position.y+u.lidHover.value>s.start.y+pod.cells[0][1])
      if(p===0)assert.equal(u.lidOpen.value,0)
      if(p>0 && p<1)assert(u.lidOpen.value>0 && u.lidOpen.value<1)
      if(p===1){
        assert.equal(u.lidOpen.value,1)
        assert(mesh.position.y>initial[i].y+.05)
      }
    }
  }
  rack.launch('right',2,time)
  assert.equal(right.u.lidAge.value,0)
  assert.equal(left.u.lidAge.value,1)
  assert.deepEqual(right.u.lidCell.value.toArray(),[-pod.cells[2][0],pod.cells[2][2]])
  rack.launch('left',1,time+=.1)
  assert.equal(left.u.lidAge.value,0)
  assert(right.u.lidAge.value>0 && right.u.lidAge.value<1)
  assert.deepEqual(left.u.lidCell.value.toArray(),[pod.cells[1][0],pod.cells[1][2]])
  for(const p of [1,.63,.31,0])rack.update(p,time+=.15)
  for(const [i,{u,mesh}] of pair.parts.entries()){
    close(mesh.position,initial[i])
    assert.equal(u.lidOpen.value,0)
    assert.equal(u.lidAge.value,1)
  }
  rack.equip(false)
  assert.equal(rack.lids,null)
  for(const {s,mesh} of [right,left]){
    assert.equal(mesh.parent,null)
    close(s.lid.scale,new Vector3(1,1,1))
    const hinge=s.start.clone().add(s.hinge)
    close(rest(s.module,hinge),rest(s.lid,hinge))
  }
  rack.equip(true)
  const mounted=rack.lids.parts.map(({mesh})=>mesh)
  rack.dispose()
  assert(mounted.every(mesh=>mesh.parent===null))
})

test('04A dual release only withdraws fired rounds, independent of the carrier and neighbouring unit',async()=>{
  const {rig,scene,animations}=await source()
  const rack=new MissileRack(rig,meta.mechanism)
  const count=rig.bones.length
  const pose=new MissilePose(rack)
  const action=new AnimationMixer(scene).clipAction(animations.find(a=>a.name==='Stand')).play()
  action.getMixer().update(0)
  pose.apply({podOpen:1},1,'pod_stand',action)
  const sockets=new Set()
  for(const [i,s] of rack.sides.entries()){
    for(let k=0;k<4;k++){
      const point=rack.launch(i?'left':'right',k,1)
      close(point,s.cells[k].socket.getWorldPosition(new Vector3()))
      sockets.add(point.toArray().join(','))
      assert(s.cells[k].nose.position.distanceTo(s.module.position)>.1)
      if(!i)close(rack.sides[1].cells[k].nose.position,rack.sides[1].module.position)
    }
  }
  assert.equal(sockets.size,8)
  assert.equal(rig.bones.length,count)
  rack.update(1,2)
  for(const side of rack.sides)for(const c of side.cells)close(c.nose.position,side.module.position)
  pose.dispose()
})

test('04A retargets the B2 lower tracks only, retaining the original upper phase and both source assets',async()=>{
  const {rig,animations}=await source()
  const {groundMovement:run}=spec.runtime
  const marine=JSON.parse(read(run.motion)).live.clips.find(c=>c.name==='Walk')
  const original=animations.find(c=>c.name==='Walk')
  const upper=original.tracks.find(t=>t.name==='BoneBack02.quaternion')
  const times=upper.times.slice()
  const combined=infantryClips(animations,rig)
  const walk=combined.find(c=>c.name==='Walk')
  assert.notEqual(walk,original)
  assert.equal(walk.duration,marine.duration)
  assert.equal(walk.duration,run.cycleSeconds)
  assert.equal(RUN_SPEED,run.groundSpeedAt1x)
  assert.equal(upper.times.at(-1),times.at(-1))
  assert.deepEqual(upper.times,times)
  for(const c of animations)if(c!==original)assert(combined.includes(c))
  for(const joint of ['BoneWaist','BoneLegR','BoneLegL','BoneCalfR','BoneCalfL']){
    const donor=marine.tracks.find(t=>t.name===joint+'.quaternion')
    const track=walk.tracks.find(t=>t.name===donor.name)
    assert.deepEqual(track.times,Float32Array.from(donor.times))
    assert.deepEqual(track.values,Float32Array.from(donor.values))
  }
  const chest=walk.tracks.find(t=>t.name===upper.name)
  assert.deepEqual(chest.values,upper.values)
  chest.times.forEach((t,i)=>assert(Math.abs(t/walk.duration-times[i]/original.duration)<1e-6))
})

// The producer changed only the run to a one-handed carry. Require the
// original two-hand lock at rest, on reacquisition and at actual release.
test('04A runs with the right hand on the optic, regrips with the left and retains stride across a stop and a launch',async()=>{
  const {rig,scene,animations}=await source()
  const rack=new MissileRack(rig,meta.mechanism),pose=new MissilePose(rack)
  const mixer=new AnimationMixer(scene)
  const walk=mixer.clipAction(infantryClips(animations,rack.rig).find(c=>c.name==='Walk')).play()
  pose.beginWalk(walk,2)
  const first=walk.time
  pose.beginWalk(walk,3)
  assert(Math.abs(first-walk.time)>walk.getClip().duration*.4)
  const moving={moving:true,angle:0,podOpen:0}
  const [right,left]=rack.sides
  assert.equal(right.hand.name,'GloveR')
  assert.equal(left.hand.name,'GloveL')
  for(const joint of ['GloveR','GloveL','SightHelmet'])assert(meta.bindings.includes(joint))
  const swing=[]
  const frames=Math.ceil(walk.getClip().duration*60)+12
  for(let tick=0;tick<frames;tick++){
    pose.restore()
    mixer.update(1/60)
    pose.apply(moving,tick/60,'walk',walk)
    gripping(rack,right)
    if(tick===0)gripping(rack,left)
    for(const s of rack.sides){
      connected(s)
      close(rest(s.module,s.pivot),rest(s.rod,s.pivot))
    }
    if(tick>=12){
      const wrist=rest(left.hand,left.wrist0)
      assert(wrist.distanceTo(rest(rack.guide,left.wrist0))>.12)
      swing.push(wrist.z)
    }
  }
  assert(Math.max(...swing)-Math.min(...swing)>.06)
  const saved=walk.time
  const guidePosition=rack.guide.position.clone()
  const raised=rest(rack.guide,rack.grip).sub(rack.grip)
  assert(raised.y>0 && raised.y<rack.lift.y)
  assert(raised.x<0)
  const free=rest(left.hand,left.wrist0)
  const helmet=rack.helmet.quaternion.clone()
  // Live research can switch the lids after the pose was already applied.
  for(const enabled of [true,false]){
    rack.equip(enabled)
    close(rack.guide.position,guidePosition)
    close(rest(left.hand,left.wrist0),free)
    gripping(rack,right)
  }
  pose.restore()
  pose.apply({...moving,halted:true},(frames-1)/60,'walk',walk)
  close(rack.guide.position,guidePosition)
  close(rest(left.hand,left.wrist0),free)
  assert(rack.helmet.quaternion.angleTo(helmet)<1e-5)
  pose.restore()
  walk.stop()
  const idle=mixer.clipAction(animations.find(c=>c.name==='Stand')).play()
  for(let tick=0;tick<10;tick++){
    pose.restore()
    mixer.update(1/60)
    pose.apply({podOpen:0},(frames+tick)/60,'pod_stand',idle)
    for(const s of rack.sides)connected(s)
    gripping(rack,right)
    if(tick===0)assert(rest(left.hand,left.wrist0).distanceTo(rest(rack.guide,left.wrist0))>.12)
  }
  gripping(rack,left)
  pose.restore()
  const fire=(frames+10)/60
  pose.apply({podOpen:1,podTargetId:4},fire,'pod_stand',idle,true)
  for(const s of rack.sides)gripping(rack,s)
  rack.launch('left',0,fire)
  for(const s of rack.sides){
    connected(s)
    gripping(rack,s)
  }
  pose.restore()
  pose.beginWalk(walk.reset(),2)
  assert.equal(walk.time,saved)
  pose.dispose()
})

test('04A fits the intact and split casualty skeletons without editing shared bind matrices',async()=>{
  for(const key of ['death','cut']){
    const {rig}=await source(key)
    const original=rig.boneInverses.map(b=>b.clone())
    const rack=new MissileRack(rig,meta.mechanism)
    rack.update(.75,0,false)
    assert(marauderSlots(rack.rig.bones,meta.bindings,key==='cut').every(n=>n>=0))
    assert.deepEqual(rig.boneInverses,original)
  }
})
