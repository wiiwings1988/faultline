// PLACEHOLDER_SC2. Offline transfer of Death Eviscerate to the 07 battle suit.
// node tools/art/firebat/08/sever-motion.mjs --write
import {readFile,writeFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import {AnimationMixer,LoopOnce,MathUtils,Matrix4,Quaternion,Texture,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Leg} from '../../../../src/presentation/models/firebat/leg.mjs'

const hooks=registerHooks({resolve(id,context,next){
  if(id.endsWith('/leg-parts.json'))return {...next(id,context),importAttributes:{type:'json'}}
  return next(id,context)
}})
const {SuitAsset}=await import('../../../../src/presentation/models/firebat/asset.mjs')
hooks.deregister()
async function load(path){
  const bytes=await readFile(path)
  return new GLTFLoader().register(parser=>({name:'Joints',beforeRoot(){
    for(const m of parser.json.materials){
      if(m.pbrMetallicRoughness){
        delete m.pbrMetallicRoughness.baseColorTexture
        delete m.pbrMetallicRoughness.metallicRoughnessTexture
      }
      delete m.normalTexture
      delete m.emissiveTexture
      delete m.occlusionTexture
    }
  }})).parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
}
const source=await load('assets/placeholder-sc2/terran/models/marauder_death_eviscerate.glb')
const target=await load('assets/units/firebat/07/Firebat-07-Low.glb')
target.scene.traverse(b=>{if(b.material?.name==='cast')b.material.map=new Texture({})})
const {rig,geometry}=new SuitAsset(target)
const mixer=new AnimationMixer(source.scene)
const clip=source.animations.find(c=>c.name==='Death Eviscerate')
const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
action.clampWhenFinished=true
function sample(t){
  action.time=t
  mixer.update(0)
  source.scene.updateMatrixWorld(true)
}
const vec=(...v)=>new Vector3(...v)
const quat=()=>new Quaternion()
const matrix=(p,q)=>new Matrix4().makeRotationFromQuaternion(q).setPosition(p)
const pos=m=>vec().setFromMatrixPosition(m)
const turn=m=>quat().setFromRotationMatrix(m)
const bone=name=>rig.getObjectByName(name)
const original=name=>source.scene.getObjectByName(name)
const smooth=MathUtils.smoothstep
const bones=[]
rig.updateMatrixWorld(true)
rig.traverse(b=>{if(b!==rig)bones.push(b)})
const start=new Map(bones.map(b=>[b,b.matrixWorld.clone()]))
const legs=[new Leg(rig,-1),new Leg(rig,1)]
const right=bone('Elbow_R'),left=bone('Elbow_L'),pad=bone('Cast_iron_shell')
const waist=bone('F07'),chest=bone('Chassis')
const channels=[waist,chest,right,left,pad,bone('Upper_L'),bone('Helmet')]
for(const leg of legs)channels.push(leg.thigh,leg.cap,leg.shin,leg.boot)
const round=x=>Math.round(x*1e5)/1e5
const tracks=Object.fromEntries(channels.map(b=>[b.name,[]]))
const snapshots={}
for(const t of [0,.62,1.32,1.44]){
  sample(t)
  snapshots[t]=new Map(source.scene.getObjectByProperty('isSkinnedMesh',true).skeleton.bones
    .map(b=>[b.name,{at:b.getWorldPosition(vec()),q:b.getWorldQuaternion(quat())}]))
}
function spin(name,t=0){
  return original(name).getWorldQuaternion(quat()).multiply(snapshots[t].get(name).q.clone().invert())
}
function transfer(name,anchor,scale,t=0){
  const pivot=snapshots[t].get(name)
  const p=original(name).getWorldPosition(vec()).sub(pivot.at).multiplyScalar(scale).add(anchor)
  const q=spin(name,t)
  return matrix(p.sub(anchor.clone().applyQuaternion(q)),q)
}
function interpolate(a,b,w){
  return matrix(pos(a).lerp(pos(b),w),turn(a).slerp(turn(b),w))
}

// Preserve the individual leg links on the way down. Their meshes are in
// suit coordinates and rotate about the knee/ankle, not their node origins.
function fitLeg(leg,side,lower,world){
  const thigh=spin('BoneLeg'+side),shin=spin('BoneCalf'+side),foot=spin('BoneFoot'+side)
  const hip=leg.bindHip.clone().applyMatrix4(lower)
  const knee=hip.sub(leg.up.clone().applyQuaternion(thigh).multiplyScalar(Math.sqrt(leg.upperSq)))
  const ankle=knee.clone().addScaledVector(leg.down.clone().applyQuaternion(shin),Math.sqrt(leg.lowerSq))
  for(const [b,q] of [[leg.thigh,thigh],[leg.cap,thigh.clone().slerp(shin,.5)],[leg.shin,shin]]){
    world.set(b,matrix(knee.clone().sub(leg.bindKnee.clone().applyQuaternion(q)),q))
  }
  world.set(leg.boot,matrix(ankle.sub(leg.bindAnkle.clone().applyQuaternion(foot)),foot))
}

// The elbow and pauldron are separate pieces in this source. In the 07
// hierarchy these nodes used to be children of the torso. The packed leg
// bones already have identity parents. Retain each hose end on its fitting.
const group=new Map()
for(const b of bones){
  let g=group.get(b.parent)??0
  if(b===chest)g=1
  if(b===right)g=2
  if(b===pad)g=3
  if(b===left||b.name==='Upper_L')g=0
  const link=/^Flex_([RL])_(\d+)$/.exec(b.name)
  if(link&&+link[2]>=10)g=link[1]==='R'?2:0
  group.set(b,g)
}
const {position,skinIndex}=geometry.attributes
const hz=30
const frames=3*hz+1
const hose={}
for(const b of bones){
  if(!b.name.startsWith('Flex_'))continue
  const end=b.name.startsWith('Flex_R')?right:left
  const attach=group.get(b)===1?b.parent:end
  const m=start.get(attach).clone().invert().multiply(start.get(b))
  hose[b.name]={attach:attach.name,m:m.elements.map(round)}
}
let impact=null,contact=null
for(let frame=0;frame<frames;frame++){
  const age=frame/hz
  sample(age)
  const torsoCut=smooth(age,1.32,1.53),barrelCut=smooth(age,.62,.90),padCut=smooth(age,1.44,1.8)
  const pelvis=transfer('BoneWaist',vec(0,1.3,0),2.15)
  const torso=transfer('BoneBack02',vec(0,1.78,0),2.62)
  const barrel=interpolate(torso,transfer('Mesh02',vec(-1,.98,.16),2.42,.62),barrelCut)
  const shoulder=interpolate(pelvis,transfer('Object06',vec(.74,2.13,.03),2.44,1.44),padCut)
  const deltas=[pelvis,torso,barrel,shoulder]
  const world=new Map()
  for(const b of bones)world.set(b,deltas[group.get(b)].clone().multiply(start.get(b)))
  fitLeg(legs[0],'R',pelvis,world)
  fitLeg(legs[1],'L',pelvis,world)
  const head=bone('Helmet')
  world.set(head,matrix(pos(world.get(head)),spin('BoneHead').multiply(turn(start.get(head)))))

  // Solve each detached island on the real vertices, preserving the source
  // trajectories in the air and the last orientation at ground contact.
  const floor=[Infinity,Infinity,Infinity,Infinity],lowest=[]
  const matrices=bones.map(b=>world.get(b).elements)
  const parts=bones.map(b=>group.get(b))
  for(let i=0;i<position.count;i++){
    const j=skinIndex.getX(i),g=parts[j],m=matrices[j]
    const y=m[1]*position.getX(i)+m[5]*position.getY(i)+m[9]*position.getZ(i)+m[13]
    if(y<floor[g]){floor[g]=y;lowest[g]=i}
  }
  const adjust=(g,linked,cut,a,b)=>MathUtils.lerp(linked,Math.max(-floor[g],-floor[g]*smooth(age,a,b)),cut)
  const dy=[-floor[0]]
  dy.push(adjust(1,dy[0],torsoCut,1.53,1.71))
  dy.push(adjust(2,dy[1],barrelCut,.84,1.09))
  dy.push(adjust(3,dy[0],padCut,1.9,2.26))
  for(const b of bones)world.get(b).elements[13]+=dy[group.get(b)]
  if(!impact&&torsoCut===1&&(floor[1]<0||age>=1.7)){
    impact=age
    const k=lowest[1],p=vec().fromBufferAttribute(position,k).applyMatrix4(world.get(bones[skinIndex.getX(k)]))
    contact=[round(p.x),.055,round(p.z)]
  }
  for(const b of channels){
    const local=(world.get(b.parent)??new Matrix4()).clone().invert().multiply(world.get(b))
    tracks[b.name].push(...pos(local).toArray().map(round),...turn(local).normalize().toArray().map(round))
  }
}
const data={source:'PLACEHOLDER_SC2',clip:clip.name,donor:'marauder_death_eviscerate',hz,frames,tracks,hose,impact,contact}
if(process.argv.includes('--write')){
  const path='assets/units/firebat/07/Firebat-07-Sever.json'
  await writeFile(path,JSON.stringify(data)+'\n')
  console.log(path,clip.name,frames,'frames, impact',impact,contact)
}else process.stdout.write(JSON.stringify(data))
