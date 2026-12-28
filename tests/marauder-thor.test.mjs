import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {AnimationMixer,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {sampleThorWalk,ThorWalk as ArchivedThorWalk,stride,plantFraction} from '../tools/art/sc2_marauder/02/archive/thor-walk.mjs'
import {prepareThorWalk,ThorWalk} from '../src/presentation/models/marauder/thor-walk.mjs'
import {MarauderWeight} from '../src/presentation/models/marauder/weight-02d.mjs'

// PLACEHOLDER_SC2. Only node transforms and existing action tracks are needed.
async function motion(name){
  const bytes=readFileSync(new URL('../assets/placeholder-sc2/terran/models/'+name+'.glb',import.meta.url))
  const loader=new GLTFLoader().register(p=>({
    name:'PoseOnly',
    beforeRoot(){for(const node of p.json.nodes)delete node.mesh},
  }))
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
}
const near=(a,b)=>assert(Math.abs(a-b)<1e-5,a+' vs '+b)
const fieldSpeed=JSON.parse(readFileSync(new URL('../tools/art/sc2_marauder/02/field-manifest.json',import.meta.url),'utf8'))
  .runtime.groundMovement.customRosterBaseSpeed
const entity=x=>({id:5,x,y:0,angle:0,moving:true})
const foot=(gait,sign)=>{
  const leg={sign,name:sign<0?'right':'left'}
  gait.foot(leg)
  return leg
}

// Historical 02D: keep the sampled controller and its 15% foot hold verifiable
// independently of the live, unmodified Walk clip.
test('02D archive samples the actual Thor Walk while preserving its source and rejecting missing motion',async()=>{
  const source=await motion('thor')
  const pose=()=>{const p=[];source.scene.traverse(o=>p.push(...o.position,...o.quaternion,...o.scale));return p}
  const before=pose()
  const data=sampleThorWalk(source)
  assert.deepEqual(pose(),before)
  assert.throws(()=>sampleThorWalk({...source,animations:[]}),/Thor Walk clip/)
  const clip=source.animations.find(c=>c.name==='Walk')
  near(data.duration,clip.duration)
  const mixer=new AnimationMixer(source.scene)
  const action=mixer.clipAction(clip).play()
  const point=name=>source.scene.getObjectByName(name).getWorldPosition(new Vector3())
  for(const i of [0,data.contacts.right,Math.floor(data.frames.length*.43),data.contacts.left]){
    action.time=i*clip.duration/data.frames.length
    mixer.update(0)
    const frame=data.frames[i]
    near(frame.y,point('Bone_Pelvis').y)
    near(frame.left.z,point('Unit_Terran_Thor_Foot09').z)
    near(frame.right.z,point('Unit_Terran_Thor_Foot13').z)
    near(frame.right.lift,point('Evt_FootPrintRight').y)
  }
})

test('02D archive holds the foot contact on each side, ignores pauses and does not advance a second unit',async()=>{
  const data=sampleThorWalk(await motion('thor'))
  const gait=new ArchivedThorWalk(32,data),other=new ArchivedThorWalk(32,data)
  const step=32*stride/2
  const at=t=>{
    gait.advance(entity(t*step),.05,true)
    return {pose:gait.pose,anchor:t*stride/2+gait.offset,left:foot(gait,1),right:foot(gait,-1)}
  }
  near(plantFraction,.15)
  for(let i=0;i<20;i++)at(i/20)
  for(const i of [1,2]){
    const a=at(i+.05),b=at(i+.19)
    near(a.pose,b.pose)
    near(a.anchor,b.anchor)
    for(const side of ['left','right']){
      near(a[side].footZ-b[side].footZ,.14*stride/2)
      near(a[side].toePitch,0)
    }
    const next=at(i+.44)
    const lead=i===1?'left':'right',trail=i===1?'right':'left'
    assert(next[lead].footY<next[trail].footY)
  }
  const phase=gait.phase
  gait.advance({...entity(1000),halted:true},.05,true)
  gait.advance(entity(0),.05,true)
  near(gait.phase,phase)
  near(other.phase,0)
})

// Live 02D: compare the donor against a separate mixer playing the source
// directly. Use a cadence off the old 60 Hz sample grid, with an exact seam.
const walkNodes=[
  'Bone_Pelvis','Bone_Torso',
  'Bone_Leg_Upper_R','Bone_Leg_Lower_R','Unit_Terran_Thor_Foot13','Evt_FootPrintRight',
  'Bone_Leg_Upper_L','Bone_Leg_Lower_L','Unit_Terran_Thor_Foot09','Evt_FootPrintLeft',
]
function matrices(root){
  root.updateMatrixWorld(true)
  return walkNodes.map(name=>{
    const node=root.getObjectByName(name)
    assert.ok(node,'missing Walk node '+name)
    return node.matrixWorld.toArray()
  })
}

test('02D plays the original two-second Thor Walk at normal speed through the loop seam',async t=>{
  const source=await motion('thor')
  const clip=source.animations.find(c=>c.name==='Walk')
  const data=await prepareThorWalk(source)
  await assert.rejects(prepareThorWalk({...source,animations:[]}),/Thor Walk clip/)
  assert.equal(data.clip,clip)
  near(clip.duration,2)
  const gait=new ThorWalk(32,data)
  const mixer=new AnimationMixer(source.scene)
  const reference=mixer.clipAction(clip).play()
  t.after(()=>{gait.dispose();mixer.stopAllAction();mixer.uncacheRoot(source.scene)})
  assert.notEqual(gait.root,source.scene)
  for(let tick=0;tick<=144;tick++){
    const seconds=tick/64
    gait.advance({...entity(fieldSpeed*seconds),moveRate:.4,marauderWalkRate:1},tick===0?0:1/64,true)
    reference.time=seconds%2
    mixer.update(0)
    near(gait.phase,reference.time/2)
    const expected=matrices(source.scene),actual=matrices(gait.root)
    for(const [i,name] of walkNodes.entries()){
      for(let j=0;j<16;j++){
        assert(Math.abs(actual[i][j]-expected[i][j])<1e-5,
          name+' matrix element '+j+' at '+seconds+'s')
      }
    }
  }
})

test('02D applies buffs and slows exactly once without restarting the original clip',async t=>{
  const gait=new ThorWalk(32,await prepareThorWalk(await motion('thor')))
  t.after(()=>gait.dispose())
  gait.advance(entity(0),0,true)
  let x=0,time=0
  // Even under stim the XML walk rate is clamped to its 0.4 floor.
  for(const rate of [1,1.5,.75,.5,1]){
    x+=.1*fieldSpeed*rate
    time+=.1*rate
    gait.advance({...entity(x),moveRate:.4,marauderWalkRate:rate,stimmed:rate===1.5||rate===.75},.1,true)
    near(gait.phase,time/2)
  }
})

test('02D freezes Walk when halted and shares neither the sampled pose nor clock across units',async t=>{
  const source=await motion('thor')
  const before=matrices(source.scene)
  const data=await prepareThorWalk(source)
  const first=new ThorWalk(32,data),second=new ThorWalk(32,data)
  t.after(()=>{first.dispose();second.dispose()})
  assert.notEqual(first.root,second.root)
  first.advance(entity(0),0,true)
  second.advance({...entity(0),id:6},0,true)
  const idle=matrices(second.root)
  for(let i=1;i<=8;i++)first.advance(entity(fieldSpeed*i/32),1/32,true)
  near(first.phase,.125)
  near(second.phase,0)
  assert.deepEqual(matrices(second.root),idle)
  const paused=matrices(first.root)
  first.advance({...entity(fieldSpeed/4),halted:true},.05,true)
  second.advance({...entity(fieldSpeed/32),id:6},1/32,true)
  near(first.phase,.125)
  near(second.phase,1/64)
  assert.deepEqual(matrices(first.root),paused)
  assert.deepEqual(matrices(source.scene),before)
})

test('02D puts the original knee and foot travel on the visible rig, including at shot release',async t=>{
  const src=await motion('marauder')
  const rig=await src.parser.getDependency('skin',0)
  const layer=new MarauderWeight(rig,32,await prepareThorWalk(await motion('thor')))
  const mixer=new AnimationMixer(src.scene)
  const stand=mixer.clipAction(src.animations.find(c=>c.name==='Stand')).play()
  t.after(()=>{layer.dispose();mixer.stopAllAction();mixer.uncacheRoot(src.scene)})
  const pairs=[
    ['BoneBack02','Bone_Torso'],['BoneWaist','Bone_Pelvis'],
    ['BoneCalfR','Bone_Leg_Lower_R'],['BoneFootR','Unit_Terran_Thor_Foot13'],
    ['BoneCalfL','Bone_Leg_Lower_L'],['BoneFootL','Unit_Terran_Thor_Foot09'],
  ]
  const point=(root,name)=>root.getObjectByName(name).getWorldPosition(new Vector3())
  const offsets=new Map()
  for(let tick=0;tick<=140;tick++){
    layer.restore()
    mixer.update(0)
    layer.apply(entity(fieldSpeed*tick/64),tick/64,'walk',stand)
    if(tick<12)continue
    for(const {hip,knee,ankle,toe} of layer.sides){
      for(const j of [hip,knee,ankle,toe])assert(Math.abs(j.node.quaternion.lengthSq()-1)<1e-12)
    }
    for(const [target,donor] of pairs){
      const delta=point(src.scene,target).addScaledVector(point(layer.march.root,donor),-.312)
      if(!offsets.has(target))offsets.set(target,delta)
      near(delta.distanceTo(offsets.get(target)),0)
    }
  }
  const before=layer.soles(),phase=layer.march.phase
  layer.restore()
  stand.stop()
  const attack=mixer.clipAction(src.animations.find(c=>c.name==='Attack Right')).play()
  mixer.update(0)
  layer.fire('right',140/64)
  layer.apply({firing:true},140/64,'attack_mirror_right',attack,true)
  near(layer.march.phase,phase)
  assert.equal(before.length,2)
  assert.equal(layer.soles().length,2)
  for(const [i,foot] of layer.soles().entries()){
    for(const key of ['x','z','heel','toe','length','yaw'])near(foot[key],before[i][key])
  }
})

test('02D pelvis advances through both contacts without freezing or lunging on release',async()=>{
  const src=await motion('marauder')
  const rig=await src.parser.getDependency('skin',0)
  const layer=new MarauderWeight(rig,32,await prepareThorWalk(await motion('thor')))
  const action=new AnimationMixer(src.scene).clipAction(src.animations.find(c=>c.name==='Stand')).play()
  const hip=rig.getBoneByName('Root'),p=new Vector3()
  const delta=fieldSpeed/32/60
  let previous
  for(let i=0;i<=160;i++){
    layer.restore()
    action.getMixer().update(0)
    layer.apply(entity(i*delta*32),i/60,'walk',action)
    hip.getWorldPosition(p)
    const z=p.z+i*delta
    if(i>=60){
      assert(Math.abs(p.x)<.017,'excess lateral shift')
      assert(z-previous>delta*.5 && z-previous<delta*1.5,'pelvis speed at frame '+i)
    }
    previous=z
  }
})

test('02D can absorb a one-tick obstruction while still yielding immediately to firing',async t=>{
  const gait=new ThorWalk(32,await prepareThorWalk(await motion('thor')))
  t.after(()=>gait.dispose())
  for(let i=0;i<12;i++)gait.advance(entity(i*3),.05,true)
  const phase=gait.phase
  gait.advance({...entity(33),moving:false},.05,false)
  assert(gait.driving)
  near(gait.phase,phase)
  gait.advance(entity(36),.05,true)
  gait.advance({...entity(36),moving:false,firing:true},.05,false)
  assert(!gait.driving)
})

test('02D pinned arm joints remain coincident on a Marauder attack and raw pose is reversible',async()=>{
  const src=await motion('marauder')
  const rig=await src.parser.getDependency('skin',0)
  const layer=new MarauderWeight(rig,32,await prepareThorWalk(await motion('thor')))
  const mixer=new AnimationMixer(src.scene)
  const action=mixer.clipAction(src.animations.find(c=>c.name==='Attack Right')).play()
  action.time=.10
  mixer.update(0)
  const local=()=>rig.bones.map(b=>[...b.position,...b.quaternion])
  const before=local()
  layer.fire('right',0)
  layer.apply({firing:true},.10,'attack_mirror_right',action,true)
  const pin=(name,p)=>{
    const index=rig.bones.findIndex(b=>b.name===name)
    return rig.bones[index].localToWorld(new Vector3(...p).applyMatrix4(rig.boneInverses[index]))
  }
  for(const [side,label] of [[-1,'R'],[1,'L']]){
    const shoulder=[side*.465,.817,.009],elbow=[side*.465,.650,.006]
    near(pin('BoneBack02',shoulder).distanceTo(pin('BoneArm'+label,shoulder)),0)
    near(pin('BoneArm'+label,elbow).distanceTo(pin('BoneForeArm'+label,elbow)),0)
  }
  layer.restore()
  assert.deepEqual(local(),before)
})
