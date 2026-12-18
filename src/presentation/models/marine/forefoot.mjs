// Optional B2 extension. All lengths below are in the boot's metre frame,
// with the ankle as origin. Keep the authored foot transform as the parent.
import {Bone,BufferGeometry,BufferAttribute,MathUtils,Matrix4,Skeleton,Vector3} from 'three'

const {clamp,smoothstep,lerp,degToRad,radToDeg}=MathUtils
const ball=.232,axleHeight=.058,cap=.265
const maxFlex=degToRad(15)
const sides=['R','L']

// A sole cap can have a single triangle running from the arch to the tip.
// Subdivide only the transition, once at load. The instep cover and toe
// casting stay rigid, while the rubber return and sole can bend between them.
const stations=[-.126,-.08,-.01,.066,.125,.165,.193,.219,.243,cap]
function influence(h,z){
  // Distribute the extra slope over the length of the loaded sole.
  // The front lever gets shorter towards the tip. Compensate for it so
  // the arch doesn't kink downwards before the foot's rolling edge.
  if(z>=cap)return 1
  const start=-.126,end=.242,tip=.475
  const sole=clamp((z-start)*(tip-end)/((end-start)*(tip-z)),0,1)
  const upper=smoothstep(z,.219,cap)
  return lerp(sole,upper,smoothstep(h,.082,.112))
}
function split(poly,z){
  const rear=[],front=[]
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length]
    if(a.z<=z)rear.push(a)
    if(a.z>=z)front.push(a)
    if((a.z<z&&b.z>z)||(a.z>z&&b.z<z)){
      const t=(z-a.z)/(b.z-a.z)
      const point={z,h:lerp(a.h,b.h,t),p:a.p.clone().lerp(b.p,t),
        n:a.n.clone().lerp(b.n,t).normalize(),c:a.c.clone().lerp(b.c,t)}
      rear.push(point)
      front.push(point)
    }
  }
  return [rear,front]
}

function forefootGeometry(geometry,frame,spec){
  const {position,normal,color,skinWeight}=geometry.attributes
  const points=[],polys=[],indices=[],buffers={position:[],normal:[],color:[],skinIndex:[],skinWeight:[]}
  const local=new Vector3()
  for(let i=0;i<position.count;i++){
    const p=new Vector3().fromBufferAttribute(position,i)
    local.copy(p).applyMatrix4(frame)
    const {z}=local,h=local.y+spec.height
    // Actual bevel and projected corners, including roll about the long axis.
    if(h<.016&&z>.29)spec.tread.push(local.clone())
    points.push({p,z,h,n:new Vector3().fromBufferAttribute(normal,i),c:new Vector3().fromBufferAttribute(color,i)})
  }
  function vertex(pt){
    if(pt.index!==undefined)return pt.index
    const t=influence(pt.h,pt.z)
    const w=Math.round(t*255)
    pt.index=buffers.position.length/3
    buffers.position.push(pt.p.x,pt.p.y,pt.p.z)
    buffers.normal.push(pt.n.x,pt.n.y,pt.n.z)
    buffers.color.push(pt.c.x,pt.c.y,pt.c.z)
    buffers.skinIndex.push(spec.index,spec.toeIndex,0,0)
    if(skinWeight.normalized)buffers.skinWeight.push(255-w,w,0,0)
    else buffers.skinWeight.push(1-t,t,0,0)
    return pt.index
  }
  const ix=geometry.index.array
  for(let i=0;i<ix.length;i+=3){
    let poly=[points[ix[i]],points[ix[i+1]],points[ix[i+2]]]
    const lo=Math.min(poly[0].z,poly[1].z,poly[2].z)
    const hi=Math.max(poly[0].z,poly[1].z,poly[2].z)
    for(const z of stations){
      if(z<=lo||z>=hi)continue
      const [rear,front]=split(poly,z)
      polys.push(rear)
      poly=front
    }
    polys.push(poly)
    for(const ring of polys){
      for(let j=2;j<ring.length;j++)indices.push(vertex(ring[0]),vertex(ring[j-1]),vertex(ring[j]))
    }
    polys.length=0
  }
  const g=new BufferGeometry()
  for(const [name,values] of Object.entries(buffers)){
    const attr=geometry.attributes[name]
    g.setAttribute(name,new BufferAttribute(new attr.array.constructor(values),attr.itemSize,attr.normalized))
  }
  g.setIndex(indices)
  return g
}

// Prepare a shared set of weights once. The untouched buffers are also
// retained for a frame-identical A/B switch on the animation desk.
export function prepareForefeet(scene,boots){
  const changes=[]
  const specs=sides.map((side,i)=>{
    const part=scene.getObjectByName('boot'+side)
    const calibration=boots.find(entry=>entry.side===side)
    const bind=part?.getObjectByProperty('isSkinnedMesh',true)?.skeleton
    if(!bind||!calibration)throw Error('B2 前掌缺少靴子或脚骨坐标 '+side)
    const name='BoneFoot'+side,index=bind.bones.findIndex(b=>b.name===name)
    if(index<0)throw Error('B2 前掌缺少 '+name)
    const frame=new Matrix4().fromArray(calibration.frame)
    const toBoot=frame.clone().invert().multiply(bind.boneInverses[index])
    const height=calibration.sole[0]
    const pivot=new Vector3(0,axleHeight-height,ball)
    const spec={side,index,toeIndex:bind.bones.length+i,frame,pivot,height,tread:[],
      inverse:new Matrix4().makeTranslation(pivot.clone().negate()).multiply(toBoot)}
    part.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return
      const geometry=forefootGeometry(mesh.geometry,toBoot,spec)
      changes.push({mesh,geometry,original:mesh.geometry})
    })
    const unique=new Map(spec.tread.map(p=>[p.toArray().map(n=>Math.round(n*1e5)).join(','),p]))
    spec.tread=[...unique.values()]
    if(!spec.tread.length)throw Error('B2 缺少前掌接触面 '+side)
    spec.tip=spec.tread.filter(p=>p.y<.002-height).reduce((a,b)=>b.z>a.z?b:a).clone()
    // Center the display marker on the toe. Contact uses both edges.
    spec.tip.x=0
    return spec
  })
  return {specs,changes}
}

class Toe {
  constructor(spec,foot){
    this.spec=spec
    this.bone=new Bone()
    this.bone.name='BoneToe'+spec.side
    this.bone.matrixAutoUpdate=false
    this.rest=spec.frame.clone().multiply(new Matrix4().makeTranslation(spec.pivot))
    this.bone.matrix.copy(this.rest)
    foot.add(this.bone)
    this.axes=new Matrix4()
    this.offset=new Matrix4()
    this.info={angle:0,pivot:new Vector3(),tip:new Vector3(),height:0}
    this.shift=new Vector3()
  }

  update(weight){
    const {spec,bone,info,axes,offset}=this
    const {pivot,height,tread,frame,tip}=spec
    // In a standing squad the parent already propagates the neutral
    // transform. Don't scan both treads on every idle or death update.
    if(weight<=0){
      if(info.angle!==0){
        bone.matrix.copy(this.rest)
        bone.updateMatrixWorld(true)
        info.angle=0
      }
      return
    }
    axes.multiplyMatrices(bone.parent.matrixWorld,frame)
    // Project local coordinates onto the floor normal. The driver is a
    // function of this pose only, so seek, pause and slow motion agree.
    const e=axes.elements
    const nx=e[1],ny=e[5],nz=e[9],base=e[13]
    let low=Infinity
    for(const p of tread)low=Math.min(low,base+nx*p.x+ny*p.y+nz*p.z)
    const heel=base-ny*height-.2*nz
    const slope=Math.atan2(-nz,ny)
    const load=weight*smoothstep(heel-low,.018,.132)*(1-smoothstep(low,.016,.134))
    const angle=clamp(slope*.87,0,maxFlex)*load
    const c=Math.cos(angle),s=Math.sin(angle)
    // A fixed ball rotation alone lifts the tip of a toe-down source boot.
    // Let the flexible arch compress instead: keep the distal contact
    // stationary, then compensate for the lowest real tread edge.
    const ty=tip.y-pivot.y,tz=tip.z-pivot.z
    const shift=this.shift.set(0,ty*(1-c)-s*tz,tz*(1-c)+s*ty)
    if(angle>0){
      const py=ny*c-nz*s,pz=ny*s+nz*c
      const floor=base+ny*(pivot.y+shift.y)+nz*(pivot.z+shift.z)
      let bent=Infinity
      for(const p of tread)bent=Math.min(bent,floor+nx*p.x+py*(p.y-pivot.y)+pz*(p.z-pivot.z))
      const dy=clamp(-bent,-.022,.022)*load/(nx*nx+ny*ny+nz*nz)
      shift.x+=nx*dy;shift.y+=ny*dy;shift.z+=nz*dy
    }
    offset.makeRotationX(-angle).setPosition(shift.x,pivot.y+shift.y,pivot.z+shift.z)
    bone.matrix.multiplyMatrices(frame,offset)
    bone.updateMatrixWorld(true)
    info.pivot.setFromMatrixPosition(bone.matrixWorld)
    info.tip.copy(tip).sub(pivot).applyMatrix4(bone.matrixWorld)
    info.angle=radToDeg(angle)
    info.height=low
  }
}

export class Forefeet {
  constructor(specs,bones,inverses,markers=[]){
    this.feet=specs.map(spec=>new Toe(spec,bones[spec.index]))
    this.skin=new Skeleton([...bones,...this.feet.map(f=>f.bone),...markers],
      [...inverses,...specs.map(s=>s.inverse),...markers.map(()=>new Matrix4())])
    this.info={R:this.feet[0].info,L:this.feet[1].info}
  }
  // The two source takes have distinct armatures. Keep the palette indices
  // stable for the death take as well, with both forefeet unflexed.
  transfer(bones,markers){
    for(const foot of this.feet)bones[foot.spec.index].add(foot.bone)
    this.skin.bones=[...bones,...this.feet.map(f=>f.bone),...markers]
  }
  update(weight){
    for(const foot of this.feet)foot.update(weight)
    return this.info
  }
  dispose(){
    for(const foot of this.feet)foot.bone.removeFromParent()
    this.skin.dispose()
  }
}
