import * as T from 'three'
import {grips,lengths} from '../../art/marine/09/model/rig.mjs'
import {setMantle,setGuard} from '../../art/marine/09/model/mounts.mjs'
import {readAnatomy} from './marine-rig.mjs'

// PLACEHOLDER_SC2. Temporary live fitting only. 09 already has a glTF skin;
// use that exact skin for this comparison, including all flexible seals.
// Transform the single-joint contact surfaces back into local coordinates
// once. Multi-weight bellows are inside the rigid collision envelope.
function contacts(root){
  const p=new T.Vector3(),surfaces=new Map()
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const {bones,boneInverses}=mesh.skeleton
    const {position,skinIndex,skinWeight}=mesh.geometry.attributes
    for(let i=0;i<position.count;i++){
      if(skinWeight.getX(i)<.9999)continue
      const id=skinIndex.getX(i),bone=bones[id]
      if(!surfaces.has(bone))surfaces.set(bone,[])
      p.fromBufferAttribute(position,i).applyMatrix4(mesh.bindMatrix).applyMatrix4(boneInverses[id])
      surfaces.get(bone).push(p.x,p.y,p.z)
    }
  })
  return bone=>{
    const a=surfaces.get(bone),m=bone.matrixWorld.elements
    if(!a)return Infinity
    let y=Infinity
    for(let i=0;i<a.length;i+=3)y=Math.min(y,m[1]*a[i]+m[5]*a[i+1]+m[9]*a[i+2])
    return y+m[13]
  }
}

export function fit09(stage){
  const unit=stage.create(0,1),root=unit.root
  const bones=readAnatomy(root)
  for(const name of ['Rifle','Shoulder_L','Shoulder_R','Shield_L','Muzzle']){
    bones[name]=root.getObjectByName(name)
    if(!bones[name])throw Error('09 缺少装备挂点 · '+name)
  }
  const v=(...values)=>new T.Vector3(...values)
  const bottom=contacts(root)
  return {
    root,bones,bottom,dispose:unit.dispose,
    grips,leg:lengths,arm:{upper:lengths.upper,forearm:lengths.lower},
    pad(s){setMantle(bones,s)},
    guard(release){setGuard(bones,release)},
    elbow(arm,release){
      const guide=v(arm.s==='R'?-.45:.45,.018,arm.s==='R'?.195:-.1)
      guide.applyQuaternion(bones.BoneSpine02.getWorldQuaternion(new T.Quaternion()))
      arm.elbow.lerp(guide.add(arm.shoulder),.72*(1-release))
    },
    // Reference wrist travel, with a clearance offset for the 09 receiver.
    // This keeps the gun at the belt as the upper body counter-rotates.
    aim(source,gun){
      return source.point('BoneHandR').add(v(.025,.007,.461).applyQuaternion(gun))
    }
  }
}
