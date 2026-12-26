// Pose the project's final meshes in memory. No changes to field assets or clips.
import {readFile} from 'node:fs/promises'
import {inflateSync} from 'node:zlib'
import {AnimationClip,AnimationMixer,Group,LoopOnce,Matrix4,MeshBasicMaterial,Quaternion,Vector3,MathUtils} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {HalfCape,releaseOldMantle} from '../../../../src/presentation/models/ghost/cape.mjs'
import {optimizedClip} from '../../../../src/presentation/models/reaper/optimized.mjs'
import {MissileRack,MissilePose} from '../../../../src/presentation/models/marauder/pod-rig.mjs'
import {AnvilPose} from '../../../../src/presentation/models/marauder/anvil-pose.mjs'
import {MarauderWeight} from '../../../../src/presentation/models/marauder/weight-02d.mjs'
import {prepareThorWalk} from '../../../../src/presentation/models/marauder/thor-walk.mjs'
import {profile} from '../../../../src/presentation/models/marine/b2-motion.mjs'

async function load(path,rigClip){
  const file=await readFile(path)
  const bytes=path.endsWith('.bin') ? inflateSync(file) : file
  const loader=new GLTFLoader().register(parser=>({name:'StatusGeometry',beforeRoot(){
    const g=parser.json
    if(rigClip){
      // PLACEHOLDER_SC2. Use only the existing local pose rig, no reference mesh.
      for(const node of g.nodes)delete node.mesh
      g.animations=g.animations.filter(a=>a.name===rigClip)
    }
    g.materials=g.materials?.map(({name})=>({name}))
  }}))
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
}

function sample(scene,clip,seconds){
  const mixer=new AnimationMixer(scene)
  const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
  action.clampWhenFinished=true
  mixer.setTime(seconds)
  scene.updateMatrixWorld(true)
  return action
}

function marinePose(scene,clip,time){
  // The B2 asset stores its armature in model space. Restore the animation
  // parent before applying the shared motion profile in local bone space.
  const live=profile.live
  const parent=new Group()
  parent.matrixAutoUpdate=false
  parent.matrix.fromArray(live.parent)
  scene.add(parent)
  for(const j of live.joints){
    let node=scene.getObjectByName(j.name)
    // Attachment markers in the field clip have no vertices of their own.
    if(!node){
      node=new Group()
      node.name=j.name
      scene.getObjectByName(j.parent).add(node)
    }
    if(!j.parent)parent.add(node)
    node.position.fromArray(j.position)
    node.quaternion.fromArray(j.quaternion)
    node.scale.fromArray(j.scale)
  }
  sample(scene,AnimationClip.parse(live.clips.find(c=>c.name===clip)),time)
}

function mantle(scene,seconds,elevation){
  const body=scene.getObjectByProperty('isSkinnedMesh',true)
  const joints=body.skeleton.bones
  const slots=new Map(joints.map((b,i)=>[b.name,i]))
  // Pitch the rifle, bipod and arms together around the line of the shoulders.
  const pivot=joints[slots.get('B3_Upper_R')].position.clone()
  const axis=joints[slots.get('B3_Upper_L')].position.clone().sub(pivot).normalize()
  const raise=new Quaternion().setFromAxisAngle(axis,-MathUtils.degToRad(elevation))
  for(const b of joints)if(/^(G[12]|B3|A2)_/.test(b.name)){
    b.position.sub(pivot).applyQuaternion(raise).add(pivot)
    b.quaternion.premultiply(raise)
  }
  releaseOldMantle({geometry:body.geometry,slots})
  const view={joints,asset:{slots},chest:joints[slots.get('B2_Chest')],local:scene}
  new HalfCape(view,new MeshBasicMaterial()).sample('live',seconds,Infinity,0,0)
}

// At full extension the launcher lids have four open cells. The field
// material cuts them out in the shader, so reproduce that mask in 3D here.
function openLids(rack,scene){
  const [u,,v]=rack.pod.cells[0]
  for(const {mesh,u:uniforms} of rack.lids.parts){
    const geometry=mesh.geometry.clone()
    const {position:p,floatingPlate}=geometry.attributes
    const index=geometry.index.array
    for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)+floatingPlate.getX(i)*uniforms.lidHover.value)
    mesh.geometry=geometry
    mesh.userData.wireCut=(i,h,j,k)=>{
      const a=index[i],b=index[i+1],c=index[i+2]
      if(!floatingPlate.getX(a))return false
      const x=Math.abs(Math.abs(p.getX(a)*h+p.getX(b)*j+p.getX(c)*k)-Math.abs(u))
      const z=Math.abs(Math.abs(p.getZ(a)*h+p.getZ(b)*j+p.getZ(c)*k)-Math.abs(v))
      return Math.max(x,z)+.25*Math.max(0,.014-Math.abs(x-z))<.034*uniforms.lidOpen.value
    }
    scene.attach(mesh)
  }
}

// Same named two-joint weights and equipment drivers as the fitting plates
// in tools/art/sc2_marauder/01/fit-sheet.mjs. Bake just one static frame.
async function suit(scene,id,time){
  const body=scene.getObjectByProperty('isMesh',true)
  const {bindings,mechanism}=body.userData
  const rigData=await load('assets/placeholder-sc2/terran/models/marauder.glb','Stand')
  const source=await rigData.parser.getDependency('skin',0)
  const rack=id==='woodpecker'?new MissileRack(source,mechanism):null
  const rig=rack?.rig??source
  const action=sample(rigData.scene,rigData.animations[0],time)
  let driver
  if(rack)driver=new MissilePose(rack)
  else if(id==='anvil')driver=new AnvilPose(source,32)
  else {
    const walk=await load('assets/placeholder-sc2/terran/models/thor.glb','Walk')
    driver=new MarauderWeight(source,32,await prepareThorWalk(walk))
  }
  const unit={id:5,moving:false,angle:0,x:0,y:0,podOpen:1,anvil:id==='anvil',combatReady:true}
  // Give the two heavy stances time to raise their gauntlets and cannon mounts.
  if(!rack){
    for(let step=0;step<5;step++){
      driver.apply(unit,step*.08,'stand',action)
      driver.restore()
    }
    if(id==='marauder')driver.fire('right',time-.04)
  }
  driver.apply(unit,time,'stand',action)
  rigData.scene.updateMatrixWorld(true)
  const matrices=bindings.map(name=>{
    const i=rig.bones.findIndex(b=>b.name===name)
    if(i<0)throw Error('Missing joint '+name)
    return new Matrix4().multiplyMatrices(rig.bones[i].matrixWorld,rig.boneInverses[i])
  })
  const {position,normal,_bind:bind}=body.geometry.attributes
  const p=new Vector3(),q=new Vector3()
  for(let i=0;i<position.count;i++){
    const a=matrices[bind.getX(i)],b=matrices[bind.getY(i)],t=bind.getZ(i)
    p.fromBufferAttribute(position,i)
    q.copy(p).applyMatrix4(a).lerp(p.applyMatrix4(b),t)
    position.setXYZ(i,q.x,q.y,q.z)
    p.fromBufferAttribute(normal,i)
    q.copy(p).transformDirection(a).lerp(p.transformDirection(b),t).normalize()
    normal.setXYZ(i,q.x,q.y,q.z)
  }
  if(rack){
    openLids(rack,scene)
    rack.dispose()
  }
  driver.dispose()
}

export async function poseUnit({id,model,clip,time=.4,elevation=0}){
  const {scene,animations}=await load('assets/units/'+model)
  if(['woodpecker','marauder','anvil'].includes(id)){
    await suit(scene,id,time)
  }else if((id==='marine'||id==='marineShield')&&clip){
    marinePose(scene,clip,time)
  }else if(clip){
    const take=animations.find(a=>a.name===clip)
    if(!take)throw Error(id+' missing '+clip)
    sample(scene,id==='reaper'?optimizedClip(scene,take):take,time)
    if(id==='ghost')mantle(scene,time,elevation)
    if(id==='reaper')return scene.getObjectByName('ReaperGround')
  }
  return scene
}
