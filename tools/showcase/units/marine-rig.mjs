import * as T from 'three'

// PLACEHOLDER_SC2: the two local sources have different scene wrappers but
// exactly the same anatomical tree below Root. This table describes topology
// only. All offsets and rigid attachment frames below belong to the A3 suit.
export const sides=['R','L']
const torso={Root:null,BoneSpine01:'Root',BoneSpine02:'BoneSpine01',
  BoneHead:'BoneSpine02',BoneWaist:'Root'}
const anatomy={...torso}
for(const s of sides){
  function chain(parent,...names){
    for(const part of names){
      const name='Bone'+part+s
      anatomy[name]=parent
      parent=name
    }
  }
  chain('BoneSpine02','Shoulder','Arm','ForeArm','Hand')
  chain('BoneWaist','Hip','Leg','Calf','Foot')
}

export function readAnatomy(root){
  const bones={}
  for(const [name,parent] of Object.entries(anatomy)){
    const joint=root.getObjectByName(name)
    if(!joint||parent&&joint.parent!==bones[parent])
      throw Error('本地动作骨架缺失或层级不匹配 · '+name)
    bones[name]=joint
  }
  return bones
}

export const grip={
  R:new T.Vector3(-.095,-.03,-.02),L:new T.Vector3(.09,-.055,.48)
}
export const armLength={upper:.43,forearm:.515}
export const legLength={thigh:.45,shin:.385}

export function defineRig(){
  const bones={}
  function add(name,parent){
    const bone=bones[name]=new T.Bone()
    bone.name=name
    if(parent)bones[parent].add(bone)
    return bone
  }
  for(const [name,parent] of Object.entries(anatomy))add(name,parent)
  bones.BoneSpine01.position.y=.015
  bones.BoneSpine02.position.y=.030
  bones.BoneHead.position.set(0,1.065,.075)
  for(const s of sides){
    const sign=s==='R'?-1:1
    bones['BoneLeg'+s].position.x=sign*.24
    bones['BoneCalf'+s].position.y=-legLength.thigh
    bones['BoneFoot'+s].position.y=-legLength.shin
    bones['BoneShoulder'+s].position.set(0,.684,.039)
    bones['BoneArm'+s].position.x=s==='R'?-.505:.491
    bones['BoneForeArm'+s].position.y=-armLength.upper
    bones['BoneHand'+s].position.y=-armLength.forearm
    // Keep the shell's non-uniform scale off the kinematic chain.
    add('Shoulder_'+s,'BoneArm'+s)
    add('Upper_'+s,'BoneArm'+s).scale.set(1.07,armLength.upper/.5,1.07)
    add('Forearm_'+s,'BoneForeArm'+s).scale.set(1.1,armLength.forearm/.5,1.1)
  }
  add('Rifle','BoneHandR').position.copy(grip.R).negate()
  add('Muzzle','Rifle').position.set(0,.1,1.073)
  add('Glove_L','BoneHandL').position.copy(grip.L).negate()
  add('Shield_L','BoneForeArmL')
  return {rig:bones.Root,bones}
}

// On 08 the support glove and rifle were exported as one object. Split whole
// connected pieces, never individual triangles or screen-space silhouettes.
// Weld UV and hard normal seams for classification only. In rifle space the
// glove surrounds the underside of the handguard between z=.36 and .58.
// The barrel extends outside this box and the rail pins are above the palm.
function gloveVertices(geometry,rifle){
  const {position,skinIndex}=geometry.attributes
  const parents=new Map(),weld=new Map()
  function group(i){
    const p=parents.get(i)
    if(p===i)return i
    const root=group(p)
    parents.set(i,root)
    return root
  }
  const join=(a,b)=>parents.set(group(a),group(b))
  for(let i=0;i<position.count;i++){
    if(skinIndex.getX(i)!==rifle)continue
    parents.set(i,i)
    const key=[position.getX(i),position.getY(i),position.getZ(i)].map(n=>Math.round(n*1e5)).join('/')
    if(weld.has(key))join(i,weld.get(key))
    else weld.set(key,i)
  }
  const indices=geometry.index.array
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]
    if(!parents.has(a))continue
    join(a,indices[i+1])
    join(a,indices[i+2])
  }
  const extents=new Map(),p=new T.Vector3()
  for(const i of parents.keys()){
    const id=group(i)
    if(!extents.has(id))extents.set(id,new T.Box3())
    extents.get(id).expandByPoint(p.fromBufferAttribute(position,i))
  }
  const glove=new Set()
  for(const [id,{min,max}] of extents){
    if(min.z>.354&&max.z<.585&&min.y<.032&&max.y<.076)glove.add(id)
  }
  return Array.from(parents.keys()).filter(i=>glove.has(group(i)))
}

export function bindSuit(asset,bones){
  const skin={M08:'Root',Pelvis:'BoneWaist',Chassis:'BoneSpine02',Helmet:'BoneHead'}
  for(const s of sides){
    skin['Thigh_'+s]='BoneLeg'+s
    skin['Shin_'+s]='BoneCalf'+s
    skin['Boot_'+s]='BoneFoot'+s
  }
  // MarineAsset packs each vertex in joint-local coordinates. Re-index the
  // cloned skin against the new hierarchy; inverse binds stay identity.
  const original=[],joints=Object.values(bones)
  asset.rig.traverse(({name})=>{
    const bone=bones[skin[name]??name]
    if(!bone)throw Error('A3 缺少装甲绑定 · '+name)
    original.push(bone)
  })
  const glove=gloveVertices(asset.geometry,original.indexOf(bones.Rifle))
  if(!glove.length)throw Error('无法从 08 持枪组件中分离左手套')
  const geometry=asset.geometry.clone(),indices=geometry.attributes.skinIndex
  const remap=original.map(b=>joints.indexOf(b))
  for(let i=0;i<indices.count;i++)indices.setX(i,remap[indices.getX(i)])
  const gloveSlot=joints.indexOf(bones.Glove_L)
  for(const i of glove)indices.setX(i,gloveSlot)
  return {joints,geometry}
}

// The actual sole, armour, and equipment vertices provide support planes for
// any orientation, including falling onto the front edge of the helmet.
export function contactSurface({geometry,joints},glass){
  const {position,skinIndex}=geometry.attributes
  const points=new Map(joints.map(b=>[b.name,[]]))
  for(let i=0;i<position.count;i++){
    const bone=joints[skinIndex.getX(i)]
    points.get(bone.name).push(position.getX(i),position.getY(i),position.getZ(i))
  }
  const lens=glass.attributes.position
  for(let i=0;i<lens.count;i++)points.get('BoneHead').push(lens.getX(i),lens.getY(i),lens.getZ(i))
  return bone=>{
    const a=points.get(bone.name),m=bone.matrixWorld.elements
    let y=Infinity
    for(let i=0;i<a.length;i+=3)y=Math.min(y,m[1]*a[i]+m[5]*a[i+1]+m[9]*a[i+2])
    return y+m[13]
  }
}
