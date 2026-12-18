import * as T from 'three'
import {sides} from './marine-rig.mjs'

// S01-C, in the same 500 design units per metre as 11/build.py. All
// 34 nodes of the static GLB were exported in a single assembly frame.
const v=(...a)=>new T.Vector3(...a)
const point=(x,y,z)=>v((x-627)/500,(1221-y)/500,z/500)
const X=v(1,0,0),Y=v(0,1,0),down=v(0,-1,0)
const center=point(627,608,-4)
const shoulderMid=point(627,274,36.5)
const arms={upper:.44,forearm:.536}
const rightWrist=point(286,607,451),leftWrist=point(935,611,288)
const yaw=a=>new T.Quaternion().setFromAxisAngle(Y,a)
const worldQ=b=>b.getWorldQuaternion(new T.Quaternion())
const direction=(a,b)=>b.clone().sub(a).normalize()
const align=(a,b)=>new T.Quaternion().setFromUnitVectors(a,b)

// Construct an orthogonal frame whose X axis is lateral, -Y runs along
// the arm. This is also the fitting frame used by the cuff manufacturer.
export function sleeveFrame(axis,lateral){
  const y=axis.clone().normalize().negate()
  const x=lateral.clone().projectOnPlane(y)
  if(x.lengthSq()<1e-9)x.copy(Y).projectOnPlane(y)
  x.normalize()
  return new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(x,y,v().crossVectors(x,y)))
}

function bindElbow(shoulder,wrist,sign){
  const direction=wrist.clone().sub(shoulder)
  const length=direction.length()
  const projection=(arms.upper**2-arms.forearm**2+length*length)/(2*length)
  const normal=v(sign,.165,-.08).projectOnPlane(direction.normalize()).normalize()
  return shoulder.clone().addScaledVector(direction,projection)
    .addScaledVector(normal,Math.sqrt(Math.max(0,arms.upper**2-projection**2)))
}

// Leave the inspection sculpt at full width. The tactical edition narrows
// the shoulder and hip pivots while keeping both wrist and rifle sockets.
export function marine11Rig(width=1){
  const lower={thigh:v(.102*width,-.494,.090).length(),shin:v(.098*width,-.476,-.054).length(),sole:.256}
  const bones={},orientation={}
  function joint(name,parent,p,q=new T.Quaternion()){
    const o=bones[name]=new T.Bone()
    o.name=name
    o.position.copy(p)
    if(parent){
      parent.add(o)
      parent.worldToLocal(o.position)
      o.quaternion.copy(worldQ(parent)).invert().multiply(q)
    }else o.quaternion.copy(q)
    orientation[name]=q.clone()
    return o
  }
  const root=joint('Root',null,center)
  const waist=joint('BoneWaist',root,center)
  const lumbar=joint('BoneSpine01',root,point(627,574,-4))
  const chest=joint('BoneSpine02',lumbar,point(627,529,-4))
  joint('BoneHead',chest,point(627,165,76))
  // The receiver points along +X at rest, while the motion's weapon socket
  // points along +Z. Both wrists and the muzzle use this same change of basis.
  const carry=yaw(Math.PI/2)
  for(const s of sides){
    const k=s==='L'?1:-1
    const wrist=k===1?leftWrist:rightWrist
    const shoulder=point(627+k*315*width,274,k===1?-45:118)
    const elbow=bindElbow(shoulder,wrist,k)
    const clavicle=joint('BoneShoulder'+s,chest,shoulderMid,align(v(k,0,0),direction(shoulderMid,shoulder)))
    const upper=joint('BoneArm'+s,clavicle,shoulder,sleeveFrame(direction(shoulder,elbow),X))
    joint('Shoulder_'+s,upper,shoulder)
    const lowerArm=joint('BoneForeArm'+s,upper,elbow,sleeveFrame(direction(elbow,wrist),X))
    joint('BoneHand'+s,lowerArm,wrist,carry)
    const hip=joint('BoneHip'+s,waist,center.clone().addScaledVector(X,k*.107*width))
    const start=point(627+k*162*width,608,-4),knee=point(627+k*213*width,855,41),ankle=point(627+k*262*width,1093,14)
    const thigh=joint('BoneLeg'+s,hip,start,align(down,direction(start,knee)))
    const shin=joint('BoneCalf'+s,thigh,knee,align(down,direction(knee,ankle)))
    joint('BoneFoot'+s,shin,ankle,yaw(k*.102))
  }
  const gun=joint('Rifle',bones.BoneHandR,rightWrist,carry)
  joint('Muzzle',gun,point(1154,653,412),carry)
  root.updateMatrixWorld(true)
  const spacing=gun.worldToLocal(leftWrist.clone())
  return {bones,orientation,grips:{R:v(),L:spacing},leg:lower,arm:arms,width}
}

// A single parent per rigid subassembly. In particular the shield follows
// the forearm through pronation. It cannot slide independently of its mount.
export const attachments={
  BoneWaist:['M11_Pelvis','M11_Belt'],
  BoneSpine01:['Abdomen'],
  BoneSpine02:['Corselet','ThermalPack','PackBridgeR','PackBridgeL','Gorget','HelmetSeat'],
  BoneHead:['Visor'],
  BoneForeArmL:['L1','L2','L3'],BoneForeArmR:['R1'],
  BoneHandR:['TriggerGlove'],BoneHandL:['SupportGlove'],
  Rifle:['Stock','Receiver','Magazine','Shroud','Sight','Muzzle']
}
for(const s of sides){
  attachments['Shoulder_'+s]=['Mantle_'+s]
  attachments['BoneArm'+s]=['UpperArm'+s]
  attachments['BoneLeg'+s]=['M11_Thigh_'+s]
  attachments['BoneCalf'+s]=['M11_Knee_'+s]
  attachments['BoneFoot'+s]=['M11_Gaiter_'+s,'M11_Boot_'+s]
}

// Copy only contact coordinates. The author's buffer attributes, material,
// image maps, mesh hierarchy within each subassembly and face normals stay
// unchanged. Query in the current pose, without relying on a rest AABB.
function contactPoints(part,bone){
  const chunks=[]
  const local=bone.matrixWorld.clone().invert()
  const p=v()
  part.traverse(node=>{
    if(!node.isMesh)return
    const src=node.geometry.attributes.position
    const points=new Float32Array(src.count*3)
    const matrix=local.clone().multiply(node.matrixWorld)
    for(let i=0;i<src.count;i++)p.fromBufferAttribute(src,i).applyMatrix4(matrix).toArray(points,i*3)
    chunks.push(points)
  })
  return {part,chunks}
}

export function bindMarine11(asset){
  const instance=asset.create()
  const root=instance.root
  const nodes=new Map(root.children.map(node=>[node.name,node]))
  const profile=marine11Rig()
  const b=profile.bones
  const contacts=new Map()
  for(const names of Object.values(attachments))for(const name of names){
    if(!nodes.has(name))throw Error('11 版动作缺少分件 '+name)
  }
  root.add(b.Root)
  root.updateMatrixWorld(true)
  for(const [name,labels] of Object.entries(attachments)){
    const bone=b[name]
    const list=[]
    for(const label of labels){
      const node=nodes.get(label)
      if(label==='Muzzle')node.name='BarrelCasing'
      list.push(contactPoints(node,bone))
      // attach computes the inverse bind in the original common rest pose.
      bone.attach(node)
    }
    contacts.set(bone,list)
  }
  const shield=[nodes.get('L2'),nodes.get('L3')]
  const bottom=contactReader(contacts)
  return {...profile,root,bottom,dispose:instance.dispose,
    setPlayerColor:instance.setPlayerColor,setTeam:instance.setTeam,
    bare(value){for(const part of shield)part.visible=!value}}
}


// Both the split sculpt and the field GLB feed this reader positions
// local to each joint. Do not apply the sculpt inverse twice to the LOD.
export function contactReader(contacts){
  return function bottom(bone){
    const m=bone.matrixWorld.elements
    let y=Infinity
    for(const {part,chunks} of contacts.get(bone)??[]){
      if(!part.visible)continue
      for(const a of chunks){
        for(let i=0;i<a.length;i+=3)y=Math.min(y,m[1]*a[i]+m[5]*a[i+1]+m[9]*a[i+2])
      }
    }
    return y+m[13]
  }
}
