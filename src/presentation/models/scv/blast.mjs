// PLACEHOLDER_SC2. Three scv_death takes driving only the authored 01 suit.
// Distances are model metres, independent of the world-space instance scale.
import {Bone,Box3,MathUtils,Matrix4,Quaternion,Skeleton,Sphere,Vector3} from 'three'
import profile from '../../../../assets/units/sc2_scv/01/SCV-01-Blast.json'

const {hz,frames,clips,precision}=profile
const metres=2.72/1.15
const layouts=new WeakMap()

// The palette order is preserved, including the glass and non-rendering
// attachment nodes. Split each hose at its midpoint so both ends stay put.
function groupOf(bone){
  for(let b=bone;b;b=b.parent){
    const key=b.name
    if(key==='ServicePack'||key==='ToolChest')return 'pack'
    if(key==='Bridge')return 'bridge'
    if(key==='Turret')return 'cab'
    if(key==='Track_R')return 'right'
    if(key==='Track_L')return 'left'
    if(key==='Arm_R'||key==='Shoulder_R')return 'drill'
    if(key==='Arm_L'||key==='Shoulder_L')return 'clamp'
    const link=/^Conduit_([LR])_(\d+)$/.exec(key)
    if(link)return Number(link[2])<4?'cab':link[1]==='R'?'drill':'clamp'
  }
  return 'cab'
}

// Weld only for computing support. Neither the live skin nor its geometry
// is ever rewritten. The same side of a tread remains attached to its pod.
function layoutFor(geometry,bones){
  if(layouts.has(geometry))return layouts.get(geometry)
  const {position,skinIndex}=geometry.attributes
  const points=bones.map(()=>[])
  const seen=new Set()
  for(let i=0;i<position.count;i++){
    const slot=skinIndex.getX(i)
    if(bones[slot].name==='Mineral'||bones[slot].name==='Gas')continue
    const key=slot+','+position.getX(i)+','+position.getY(i)+','+position.getZ(i)
    if(seen.has(key))continue
    seen.add(key)
    points[slot].push(i)
  }
  const list=bones.map((b,i)=>({part:groupOf(b),indices:points[i]}))
  layouts.set(geometry,list)
  return list
}

// The source hides some fragments with a near-zero scale. Join these to
// adjacent moving parts instead of shrinking real armour out of view.
// In the arm-only take, retain one connected undercarriage and one cabin.
function carrier(part,take){
  if(take.tracks[part])return part
  if(take.name==='Death 04')return part==='cab'||part==='pack'?'cab':'right'
  return part==='right'?'bridge':'right'
}

class Piece {
  delta=new Matrix4()
  orientation=new Quaternion()
  next=new Quaternion()
  origin=new Vector3()
  shift=new Vector3()
  box=new Box3()
  vertices=[]

  constructor(part,take,sever){
    this.track=take.tracks[part]??clips[0].tracks[part]
    this.sever=sever
    this.partial=!take.tracks[part]
    this.sign=part==='drill'||part==='right'||part==='pack'?-1:1
    this.bias=part==='drill'||part==='clamp'?1.18:part==='left'||part==='right' ? .78 : .43
  }

  freeze(){
    this.box.getCenter(this.origin)
    this.cloud=new Float32Array(this.vertices)
    this.vertices=null
  }

  sample(frame){
    const {track,origin,shift,orientation,next,delta,cloud}=this
    if(!cloud.length)return
    const {data,apex,hit}=track
    const i=Math.min(frames-1,Math.floor(frame)),k=i*8,f=frame-i
    const distance=j=>MathUtils.lerp(data[k+j],data[k+j+8],f)*metres/precision
    orientation.fromArray(data,k+3).normalize().slerp(next.fromArray(data,k+11).normalize(),f)
    delta.makeRotationFromQuaternion(orientation)
    // Rotate around the centre of this exact pose, including open jaws
    // and the sampled tread positions, then follow the reference centre.
    shift.copy(origin).applyQuaternion(orientation).negate().add(origin)
    let x=distance(0),z=distance(2)
    let lift=1
    if(this.partial){
      // Arms leave toward +X. The cab tips the other way on a shorter arc.
      x=-Math.abs(x)
      lift=.35
    }
    if(this.sever){
      const cut=MathUtils.smoothstep(frame/hz,0,.42)
      x=this.sign*(Math.abs(x)*.42+this.bias*cut)
      z*=.53
      lift*=.24
    }
    shift.x+=x
    shift.z+=z
    // Switch to the recorded post-impact clearance around first contact,
    // using the actual lowest 01 vertex for the support height each frame.
    const e=delta.elements
    let low=Infinity
    for(let j=0;j<cloud.length;j+=3){
      low=Math.min(low,e[1]*cloud[j]+e[5]*cloud[j+1]+e[9]*cloud[j+2])
    }
    const flight=shift.y+distance(1)*lift
    const bounce=distance(7)*lift-low
    const contact=MathUtils.smoothstep(frame,apex,hit)
    shift.y=frame===0?0:Math.max(-low,MathUtils.lerp(flight,bounce,contact))
    delta.setPosition(shift)
  }
}

export class ScvBlast {
  duration=3.9
  endPoseTime=1.45
  constructor(mesh,id,sever=false){
    const take=clips[Math.abs(id)%clips.length]
    this.variant=take.name
    this.mesh=mesh
    this.source=mesh.skeleton
    this.bounds=mesh.boundingSphere
    const bones=this.source.bones
    const layout=layoutFor(mesh.geometry,bones)
    const position=mesh.geometry.attributes.position
    const p=new Vector3(),groups=new Map()
    // Keep palette indexing identical for the transparent cab pass.
    let root=bones[0]
    while(root.parent?.isBone)root=root.parent
    root.updateWorldMatrix(true,true)
    this.slots=layout.map(({part,indices},i)=>{
      const key=carrier(part,take)
      if(!groups.has(key))groups.set(key,new Piece(key,take,sever))
      const piece=groups.get(key),bind=bones[i].matrixWorld.clone()
      for(const index of indices){
        p.fromBufferAttribute(position,index).applyMatrix4(bind)
        piece.box.expandByPoint(p)
        piece.vertices.push(p.x,p.y,p.z)
      }
      const joint=new Bone()
      joint.name=bones[i].name
      return {piece,bind,joint}
    })
    this.parts=[...groups.values()]
    for(const piece of this.parts)piece.freeze()
    this.skin=new Skeleton(this.slots.map(s=>s.joint),bones.map(()=>new Matrix4()))
    mesh.skeleton=this.skin
    mesh.boundingSphere=new Sphere(new Vector3(0,3,0),13)
    this.update(0)
  }

  update(age){
    const frame=MathUtils.clamp(age*hz,0,frames)
    if(frame===this.previous)return
    this.previous=frame
    for(const piece of this.parts)piece.sample(frame)
    for(const {joint,piece,bind} of this.slots)joint.matrixWorld.multiplyMatrices(piece.delta,bind)
  }

  dispose(){
    if(!this.mesh)return
    this.mesh.skeleton=this.source
    this.mesh.boundingSphere=this.bounds
    this.mesh=null
    this.skin.dispose()
  }
}
