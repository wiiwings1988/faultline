// PLACEHOLDER_SC2. Only centre offsets, rotations and bounce heights come
// from the temporary infantry takes. All geometry and pivots belong to 01C.
import {Box3,Group,MathUtils,Quaternion,Sphere,Vector3} from 'three'
import profile from '../../../../assets/units/medic/01/Medic-01C-Death.json'

const {frames,hz,precision}=profile
const metres=2.23/.84
const layouts=new WeakMap()

// Collapse duplicate positions at hard edges and paint seams once per mesh.
// Each 01C vertex belongs to one joint in that joint's local coordinates.
function layout(geometry){
  if(layouts.has(geometry))return layouts.get(geometry)
  const {skinIndex,position}=geometry.attributes,seen=new Set(),slots=[]
  for(let i=0;i<position.count;i++){
    const slot=skinIndex.getX(i)
    const key=[slot,position.getX(i),position.getY(i),position.getZ(i)].join(',')
    if(seen.has(key))continue
    seen.add(key)
    if(!slots[slot])slots[slot]=[]
    slots[slot].push(i)
  }
  layouts.set(geometry,slots)
  return slots
}

class Piece {
  group=new Group()
  center=new Vector3()
  shift=new Vector3()
  turn=new Quaternion()
  next=new Quaternion()
  constructor(rig,key,track){
    this.track=track
    this.joint=rig.getObjectByName(key)
    this.parent=this.joint.parent
    rig.add(this.group)
    this.group.attach(this.joint)
    this.group.matrixAutoUpdate=false
  }
  capture(bones,meshes){
    const box=new Box3(),p=new Vector3(),points=[]
    const members=new Set()
    this.joint.traverse(b=>members.add(b))
    for(const {geometry} of meshes){
      const {position}=geometry.attributes
      layout(geometry).forEach((indices,i)=>{
        const bone=bones[i]
        if(!members.has(bone))return
        for(const index of indices){
          p.fromBufferAttribute(position,index).applyMatrix4(bone.matrixWorld)
          box.expandByPoint(p)
          points.push(p.x,p.y,p.z)
        }
      })
    }
    box.getCenter(this.center)
    this.points=new Float32Array(points)
  }
  update(frame){
    const {group,center,shift,turn,next,points}=this
    const {data,apex,hit}=this.track
    const i=Math.min(frames-1,Math.floor(frame)),t=frame-i,k=i*8
    const distance=j=>MathUtils.lerp(data[k+j],data[k+j+8],t)*metres/precision
    turn.fromArray(data,k+3).normalize().slerp(next.fromArray(data,k+11).normalize(),t)
    const delta=group.matrix.makeRotationFromQuaternion(turn)
    shift.copy(center).applyQuaternion(turn).negate().add(center)
    shift.x+=distance(0)
    shift.z+=distance(2)
    // Track the actual lowest surface as the long shield rolls. After the
    // apex transition from flight to the take's ground-relative clearance.
    const e=delta.elements
    let floor=Infinity
    for(let j=0;j<points.length;j+=3){
      floor=Math.min(floor,e[1]*points[j]+e[5]*points[j+1]+e[9]*points[j+2])
    }
    const contact=MathUtils.smoothstep(frame,apex,hit)
    shift.y=frame===0?0:Math.max(-floor,MathUtils.lerp(shift.y+distance(1),distance(7)-floor,contact))
    delta.setPosition(shift)
  }
  dispose(){
    this.group.matrix.identity()
    this.parent.attach(this.joint)
    this.group.removeFromParent()
  }
}

export class MedicFragments {
  endPoseTime=frames/hz
  constructor(view,type,id){
    const {takes}=profile[type]
    const {tracks,name}=takes[Math.abs(id)%takes.length]
    this.variant=name
    this.hit=tracks.Chest.hit/hz
    this.rig=view.rig
    // Only the instance's detached joints are reparented. The hose remains
    // attached at both ends, and visor and armour still use the same skin.
    this.pieces=Object.entries(tracks).map(([key,track])=>new Piece(this.rig,key,track))
    const meshes=[view.armour,view.window]
    this.bounds=meshes.map(mesh=>[mesh,mesh.boundingSphere])
    for(const mesh of meshes)mesh.boundingSphere=new Sphere(new Vector3(0,2,0),12)
    this.rig.updateMatrixWorld(true)
    for(const piece of this.pieces)piece.capture(view.skin.bones,meshes)
  }
  update(age){
    const frame=MathUtils.clamp(age*hz,0,frames)
    if(frame===this.previous)return
    this.previous=frame
    for(const piece of this.pieces)piece.update(frame)
    this.rig.updateMatrixWorld(true)
  }
  dispose(){
    for(let i=this.pieces.length-1;i>=0;i--)this.pieces[i].dispose()
    this.pieces.length=0
    for(const [mesh,bounds] of this.bounds)mesh.boundingSphere=bounds
  }
}
