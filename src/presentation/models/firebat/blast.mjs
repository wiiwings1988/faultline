// PLACEHOLDER_SC2. Reuse the three firebat_death rigid-body takes on
// Firebat 07's own geometry. All translations are in model space.
import {Bone,Box3,MathUtils,Matrix4,Quaternion,Skeleton,Sphere,Vector3} from 'three'
import profile from '../../../../assets/units/firebat/07/Firebat-07-Blast.json'

const {hz,frames,precision,parts,clips}=profile
const metres=3.22/1.19 // height ratio of the 07 and reference shells
const layouts=new WeakMap()

// The original 07 batches the tanks, buckle and cuff into larger joints.
// Split the palette at those boundaries, keeping the original triangles,
// atlas, hard normals, AO, team channels and custom depth rendering intact.
// Only simultaneous wrecks share this copy. Live units never reference it.
function acquire(original){
  const cached=layouts.get(original)
  if(cached){cached.users++;return cached}
  if(original.attributes.position.count!==profile.map.length)throw Error('火蝠爆裂分件与 07 低模不匹配')
  const geometry=original.clone()
  const {skinIndex}=geometry.attributes
  const slots=[],indices=new Map(),vertices=parts.map(()=>[])
  for(let i=0;i<skinIndex.count;i++){
    const part=parseInt(profile.map[i],16),source=skinIndex.getX(i)
    const key=source*parts.length+part
    if(!indices.has(key)){
      indices.set(key,slots.length)
      slots.push({source,part})
    }
    skinIndex.setX(i,indices.get(key))
    vertices[part].push(i)
  }
  const layout={geometry,slots,vertices,users:1}
  layouts.set(original,layout)
  return layout
}

class Fragment {
  delta=new Matrix4()
  rotation=new Quaternion()
  next=new Quaternion()
  center=new Vector3()
  target=new Vector3()
  constructor(track,vertices,geometry,bind){
    this.track=track
    // Freeze the incoming attack, vent or walking pose. Use the actual
    // armour extent for support, including whichever petals are still open.
    const {position,skinIndex}=geometry.attributes
    const box=new Box3(),p=new Vector3()
    const cloud=this.points=new Float32Array(vertices.length*3)
    for(let i=0;i<vertices.length;i++){
      const index=vertices[i]
      p.fromBufferAttribute(position,index).applyMatrix4(bind[skinIndex.getX(index)])
      box.expandByPoint(p)
      p.toArray(cloud,3*i)
    }
    box.getCenter(this.center)
  }

  sample(frame){
    const {data,apex,hit}=this.track
    const {center,target,rotation,next,delta,points}=this
    const i=Math.min(frames-1,Math.floor(frame)),f=frame-i,k=i*8
    const read=j=>MathUtils.lerp(data[k+j],data[k+j+8],f)*metres/precision
    rotation.fromArray(data,k+3).normalize().slerp(next.fromArray(data,k+11).normalize(),f)
    delta.makeRotationFromQuaternion(rotation)
    const e=delta.elements
    // Keep the actual 07 contact edge on the floor as the piece rolls.
    // The reference centre follows the launch arc, then the reference
    // clearance drives each rebound independently of the original pivot.
    let minY=Infinity
    for(let j=0;j<points.length;j+=3){
      const y=e[1]*points[j]+e[5]*points[j+1]+e[9]*points[j+2]
      if(y<minY)minY=y
    }
    target.copy(center).applyQuaternion(rotation).negate().add(center)
    target.x+=read(0)
    target.z+=read(2)
    const flight=target.y+read(1)
    const bounce=read(7)-minY
    const contact=MathUtils.smoothstep(frame,apex,hit)
    target.y=frame===0?0:Math.max(-minY,MathUtils.lerp(flight,bounce,contact))
    delta.setPosition(target)
  }
}

export class FirebatBlast {
  duration=3.45
  constructor(suit,id){
    const mesh=this.mesh=suit.mesh
    this.original=mesh.geometry
    this.source=mesh.skeleton
    this.bounds=mesh.boundingSphere
    this.side=id%2?-1:1
    const clip=clips[Math.abs(id)%clips.length]
    this.variant=clip.name
    const {slots,vertices,geometry}=this.layout=acquire(this.original)
    suit.rig.updateMatrixWorld(true)
    // 07 uses identity inverse binds. A private detached palette gives
    // each fragment an independent absolute transform without reparenting.
    this.bind=slots.map(({source})=>this.source.bones[source].matrixWorld.clone())
    this.pieces=clip.tracks.map((track,i)=>new Fragment(track,vertices[i],geometry,this.bind))
    this.skin=new Skeleton(slots.map(()=>new Bone()),slots.map(()=>new Matrix4()))
    mesh.geometry=geometry
    mesh.skeleton=this.skin
    mesh.boundingSphere=new Sphere(new Vector3(0,2,0),16)
    this.update(0)
  }

  update(age){
    const frame=MathUtils.clamp(age*hz,0,frames)
    if(frame===this.previous)return
    this.previous=frame
    for(const piece of this.pieces)piece.sample(frame)
    const {slots}=this.layout
    for(let i=0;i<slots.length;i++){
      this.skin.bones[i].matrixWorld.multiplyMatrices(this.pieces[slots[i].part].delta,this.bind[i])
    }
  }

  dispose(){
    if(!this.mesh)return
    this.mesh.geometry=this.original
    this.mesh.skeleton=this.source
    this.mesh.boundingSphere=this.bounds
    this.mesh=null
    this.skin.dispose()
    if(--this.layout.users===0){
      this.layout.geometry.dispose()
      layouts.delete(this.original)
    }
  }
}
