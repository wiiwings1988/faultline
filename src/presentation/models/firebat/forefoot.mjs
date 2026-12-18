// The 07 exporter batches disconnected shells by material. Work in the
// boot builder's local axes, including its small lateral sole offset.
import {Bone,Box3,BufferAttribute,BufferGeometry,MathUtils,Matrix4,Skeleton,Vector3} from 'three'

const {clamp,smoothstep,degToRad,radToDeg}=MathUtils
const pivot=new Vector3(0,.066,.185)
const maxBend=degToRad(18)
const cuts=[-.31,-.23,-.14,-.07,.015,.082,.13,.16,pivot.z]
function bootFrame(side){
  const sign=side==='R'?-1:1
  return new Matrix4().makeRotationY(sign<0?-.095:.321)
    .setPosition(sign*.463,0,sign<0?.112:-.114)
    .multiply(new Matrix4().makeTranslation(sign*.02,0,0))
}

// Rejoin UV and normal duplicates for classification only. Each lug,
// sabaton or toe casting must move together across its hard edges.
function pieces(geometry,feet){
  const {position,skinIndex}=geometry.attributes
  const byBone=new Map(feet.map(f=>[f.index,f]))
  const points=new Map(),weld=new Map()
  for(let i=0;i<position.count;i++){
    const foot=byBone.get(skinIndex.getX(i))
    if(!foot)continue
    const p=new Vector3().fromBufferAttribute(position,i).applyMatrix4(foot.toLocal)
    const key=foot.index+':'+p.toArray().map(n=>Math.round(n*1e5)).join(',')
    const part=weld.get(key)??{box:new Box3()}
    weld.set(key,part)
    part.box.expandByPoint(p)
    points.set(i,{foot,p,part})
  }
  function find(part){
    if(part.parent)part.parent=find(part.parent)
    return part.parent??part
  }
  const ix=geometry.index.array
  for(let i=0;i<ix.length;i+=3){
    const a=points.get(ix[i])
    if(!a)continue
    const root=find(a.part)
    for(let k=1;k<3;k++){
      const b=points.get(ix[i+k])
      if(b?.foot!==a.foot)throw Error('07 靴子跨越刚性分件')
      const other=find(b.part)
      if(root!==other){other.parent=root;root.box.union(other.box)}
    }
  }
  for(const point of points.values())point.part=find(point.part)
  return points
}

function soleWeight(z){
  if(z>=pivot.z)return 1
  // The toe rotates around the loaded end. Account for the changing lever
  // so the rear sole compresses gradually rather than folding into the rim.
  const start=cuts[0],tip=.52
  const t=clamp((z-start)/(pivot.z-start),0,1)
  return t*(tip-pivot.z)/(tip-z)
}
function weight({part,p}){
  const {min,max}=part.box
  // Rubber, lip and short traction blocks. Keep each short block rigid.
  if(max.y<.125)return soleWeight(max.z-min.z>.5?p.z:(min.z+max.z)*.5)
  if(min.z>.12&&max.z>.45)return 1 // one forged steel toe
  if(max.z<.12)return soleWeight(p.z)*(1-smoothstep(p.y,.105,.265))
  if(min.z<-.20)return soleWeight(p.z)*(1-smoothstep(p.y,.105,.30))
  // Both instep leaves and their trim slide over the moving casting.
  return min.y<.22||max.z>.31 ? .68 : .34
}

// Keep all original vertex offsets. Only split long triangles in the
// flexible sole and its lip. Interpolate the atlas, AO and normals at cuts.
function reweight(original,feet){
  const points=pieces(original,feet)
  const sourceVertex=[],extra=[],indices=[]
  const count=original.attributes.position.count
  function intersection(a,b,z){
    const A=points.get(a),B=points.get(b)
    const t=(z-A.p.z)/(B.p.z-A.p.z)
    const id=count+extra.length
    extra.push({a,b,t})
    sourceVertex[id]=sourceVertex[a]??a
    points.set(id,{...A,p:A.p.clone().lerp(B.p,t)})
    return id
  }
  function fan(poly){
    for(let i=2;i<poly.length;i++)indices.push(poly[0],poly[i-1],poly[i])
  }
  const ix=original.index.array
  for(let i=0;i<ix.length;i+=3){
    const box=points.get(ix[i])?.part.box
    if(!box||box.max.y>=.125||box.max.z-box.min.z<=.5){
      indices.push(ix[i],ix[i+1],ix[i+2])
      continue
    }
    let polygon=[ix[i],ix[i+1],ix[i+2]]
    const zs=polygon.map(id=>points.get(id).p.z)
    const min=Math.min(...zs),max=Math.max(...zs)
    for(const z of cuts){
      if(z<=min||z>=max)continue
      const near=[],far=[]
      for(let j=0;j<polygon.length;j++){
        const a=polygon[j],b=polygon[(j+1)%polygon.length]
        const za=points.get(a).p.z,zb=points.get(b).p.z
        if(za<=z)near.push(a)
        if(za>=z)far.push(a)
        if((za-z)*(zb-z)<0){
          const id=intersection(a,b,z)
          near.push(id);far.push(id)
        }
      }
      fan(near)
      polygon=far
    }
    fan(polygon)
  }
  const geometry=new BufferGeometry()
  for(const [name,attribute] of Object.entries(original.attributes)){
    const {array,itemSize:n,normalized}=attribute
    const data=new array.constructor((count+extra.length)*n)
    data.set(array)
    if(name!=='skinIndex'&&name!=='skinWeight'){
      for(const [i,{a,b,t}] of extra.entries()){
        for(let k=0;k<n;k++)data[(count+i)*n+k]=MathUtils.lerp(data[a*n+k],data[b*n+k],t)
      }
    }
    geometry.setAttribute(name,new BufferAttribute(data,n,normalized))
  }
  geometry.setIndex(indices)
  const normal=geometry.attributes.normal,n=new Vector3()
  for(let i=count;i<normal.count;i++){
    n.fromBufferAttribute(normal,i).normalize()
    normal.setXYZ(i,n.x,n.y,n.z)
  }
  geometry.userData.sourceVertex=sourceVertex
  const {skinIndex,skinWeight}=geometry.attributes
  for(const [i,point] of points){
    const w=weight(point),{foot,p}=point
    skinIndex.setXYZW(i,foot.index,foot.toeIndex,0,0)
    skinWeight.setXYZW(i,1-w,w,0,0)
    if(p.y<.022)foot.tread.push({p,w})
  }
  return geometry
}

// One per 07 mesh and bone layout. Everything here stays in bind space.
// Individual soldiers never share a live bone or a pose buffer.
export class ForefootAsset {
  constructor(geometry,bones){
    this.feet=['R','L'].map((side,i)=>{
      const index=bones.findIndex(b=>b.name==='Boot_'+side)
      if(index<0)throw Error('缺少 07 战靴 '+side)
      const frame=bootFrame(side)
      const rest=frame.clone().multiply(new Matrix4().makeTranslation(pivot))
      return {side,index,toeIndex:bones.length+i,frame,toLocal:frame.clone().invert(),
        rest,inverse:rest.clone().invert(),tread:[]}
    })
    this.geometry=reweight(geometry,this.feet)
    for(const foot of this.feet){
      const front=foot.tread.filter(({w})=>w===1)
      if(!front.length)throw Error('缺少 07 前掌踏块 Forefoot_'+foot.side)
      foot.tip=front.reduce((a,b)=>a.p.z>b.p.z?a:b).p.clone()
      foot.tip.x=0
    }
  }
  dispose(){
    this.geometry.dispose()
  }
}

class Toe {
  constructor(spec,parent){
    this.spec=spec
    this.bone=new Bone()
    this.bone.name='Forefoot_'+spec.side
    this.bone.matrixAutoUpdate=false
    this.bone.matrix.copy(spec.rest)
    parent.add(this.bone)
    this.axes=new Matrix4()
    this.offset=new Matrix4()
    this.info={angle:0,pivot:new Vector3(),tip:new Vector3()}
  }
  pose(walking){
    const {bone,axes,offset,info}=this
    const {frame,tip,tread,rest}=this.spec
    axes.multiplyMatrices(bone.parent.matrixWorld,frame)
    const e=axes.elements,nx=e[1],ny=e[5],nz=e[9],y=e[13]
    let front=Infinity,rear=Infinity
    for(const {p,w} of tread){
      const h=y+nx*p.x+ny*p.y+nz*p.z
      if(w===1)front=Math.min(front,h)
      if(p.z<-.18)rear=Math.min(rear,h)
    }
    const slope=Math.atan2(-nz,ny)
    const load=smoothstep(rear-front,.025,.19)*(1-smoothstep(front,.018,.15))
    const a=walking?clamp(slope*.94,0,maxBend)*load:0
    if(a>0){
      // Hold the end of the loaded toe while the arch yields. The ankle,
      // shin and original 07 foot stay exactly on their sampled transforms.
      const c=Math.cos(a),s=Math.sin(a)
      const ty=tip.y-pivot.y,tz=tip.z-pivot.z
      const dy=ty*(1-c)-s*tz,dz=tz*(1-c)+s*ty
      let adjust=0
      for(const {p,w} of tread){
        if(w<=0)continue
        const h=y+nx*p.x+ny*p.y+nz*p.z
        const dyLocal=(c-1)*(p.y-pivot.y)+s*(p.z-pivot.z)+dy
        const dzLocal=-s*(p.y-pivot.y)+(c-1)*(p.z-pivot.z)+dz
        adjust=Math.max(adjust,(front-h)/w-ny*dyLocal-nz*dzLocal)
      }
      adjust=Math.min(.02,adjust)
      offset.makeRotationX(-a).setPosition(nx*adjust,pivot.y+dy+ny*adjust,pivot.z+dz+nz*adjust)
      bone.matrix.multiplyMatrices(frame,offset)
    }else bone.matrix.copy(rest)
    bone.updateMatrixWorld(true)
    info.pivot.setFromMatrixPosition(bone.matrixWorld)
    info.tip.copy(tip).sub(pivot).applyMatrix4(bone.matrixWorld)
    info.angle=radToDeg(a)
  }
}

export class FirebatForefeet {
  constructor(geometry,skin,shared=null){
    // The desk also supports a standalone actor that owns its own asset.
    const asset=shared??new ForefootAsset(geometry,skin.bones)
    this.ownedAsset=shared?null:asset
    this.geometry=asset.geometry
    if(asset.feet.some((f,i)=>f.toeIndex!==skin.bones.length+i||skin.bones[f.index]?.name!=='Boot_'+f.side)){
      throw Error('07 前掌与战靴骨序不匹配')
    }
    this.feet=asset.feet.map(f=>new Toe(f,skin.bones[f.index]))
    this.skin=new Skeleton([...skin.bones,...this.feet.map(f=>f.bone)],
      [...skin.boneInverses,...asset.feet.map(f=>f.inverse)])
    this.info={R:this.feet[0].info,L:this.feet[1].info}
  }
  update(enabled){
    for(const f of this.feet)f.pose(enabled)
    return this.info
  }
  dispose(){
    for(const f of this.feet)f.bone.removeFromParent()
    this.ownedAsset?.dispose()
    this.skin.dispose()
  }
}
