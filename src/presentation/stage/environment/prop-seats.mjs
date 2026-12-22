import * as T from 'three'
import {landmarkRelief} from './source-relief.mjs'
import {wave} from './terrain/surface.ts'

// Several adjacent public circles describe a single blocking ridge. Leave
// clearance for both bevels and treat a nearly contained disk as one host.
export function separation(spot,sites,feature){
  let radius=spot.r
  for(const other of sites){
    if(other===spot)continue
    const d=Math.hypot(spot.x-other.x,spot.z-other.z)
    const total=spot.r+other.r
    if(d<.58*total){
      const smaller=other.r>spot.r||other.r===spot.r&&sites.indexOf(other)<sites.indexOf(spot)
      if(other===feature||spot!==feature&&smaller)return 0
    }else radius=Math.min(radius,(d-6)*spot.r/total)
  }
  return radius
}

// Sample the rest-pose feet, not the canopy, fan blades or the maximum
// projection of a crane. Keep a convex perimeter below the mounting plate.
function sole(part){
  const dirs=Array.from({length:24},(_,i)=>new T.Vector2(Math.cos(i*Math.PI/12),Math.sin(i*Math.PI/12)))
  const points=[],limits=dirs.map(()=>-Infinity)
  const p=new T.Vector3()
  part.updateWorldMatrix(true,true)
  const inv=part.matrixWorld.clone().invert()
  const threshold=part.userData.height*.1/part.scale.y
  let material
  part.traverse(n=>{
    if(!n.isMesh||n.userData.ambient)return
    const m=n.material
    if(!material&&m.name==='Gunmetal & enamel')material=m
    const mat=new T.Matrix4().multiplyMatrices(inv,n.matrixWorld)
    const a=n.geometry.attributes.position
    for(let i=0;i<a.count;i++){
      p.fromBufferAttribute(a,i).applyMatrix4(mat)
      if(p.y>threshold)continue
      for(let k=0;k<dirs.length;k++){
        const extent=p.x*dirs[k].x+p.z*dirs[k].y
        if(extent>limits[k]){
          limits[k]=extent
          points[k]=[p.x,p.z]
        }
      }
    }
  })
  const outline=points.filter(([x,z],i)=>{
    const prev=points[(i+points.length-1)%points.length]
    return Math.hypot(x-prev[0],z-prev[1])>.1
  })
  return {material,outline}
}

// The lower course is embedded in the host rock. A narrow bevel and dark
// gasket follow the equipment outline. No street surface is added.
function collar(part,drop){
  const {material,outline}=sole(part)
  if(!material||outline.length<3)return
  const cx=outline.reduce((s,p)=>s+p[0],0)/outline.length
  const cz=outline.reduce((s,p)=>s+p[1],0)/outline.length
  const k=part.scale.y,r=part.userData.seat.radius/k
  const p=[],uv=[],colors=[],idx=[],count=outline.length
  const ring=(y,spread,color)=>{
    const shade=new T.Color(color),start=p.length/3
    for(const [a,b] of outline){
      const x=cx+(a-cx)*spread,z=cz+(b-cz)*spread
      p.push(x,y/k,z)
      // The first cell of the structure atlas is unpainted cast iron.
      uv.push(.167+.135*x/r,.167+.118*z/r+.016*y/drop)
      const v=.83+.16*Math.sin(a*1.91+b*.8)
      colors.push(shade.r*v,shade.g*v,shade.b*v)
    }
    if(!start)return
    for(let i=0;i<count;i++){
      const a=start-count+i,b=start-count+(i+1)%count
      idx.push(a,a+count,b,b,a+count,b+count)
    }
  }
  const lip=Math.min(1.8,.16*drop)
  ring(-drop,1.065,0x292725)
  ring(-lip*1.6,1.055,0x564f48)
  ring(-lip*1.12,1.058,0x92908a)
  ring(-lip*.52,1.028,0x6c7372)
  ring(-lip*.49,1.012,0x323438)
  ring(.16,.997,0x27272a)
  const first=p.length/3-count
  for(let i=1;i<count-1;i++)idx.push(first,first+i+1,first+i)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const rim=new T.Mesh(g,material)
  rim.name='terrain.equipment-base'
  rim.castShadow=rim.receiveShadow=true
  part.add(rim)
  part.addEventListener('removed',()=>g.dispose())
}

function flatRidges(surface,seats){
  const rock=surface.obstacles??surface.rocks
  const undo=[]
  const inside=(x,z)=>seats.some(s=>(x-s.x)**2+(z-s.z)**2<(s.radius+4)**2)
  function fit(){
    if(undo.length)return
    // A new style is prepared while the previous style is still on
    // screen. Only at apply time has that style restored the real ridge.
    const original=rock.geometry
    const shape=original.clone(),p=shape.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),height=p.getY(i)
      if(height<=0)continue
      let result=height
      for(const seat of seats){
        const d=Math.hypot(x-seat.x,z-seat.z)
        const outer=surface.obstacles?seat.host+1:Math.max(seat.host+1,seat.radius+24)
        if(d>outer)continue
        const blend=surface.obstacles?0:T.MathUtils.smoothstep(d,seat.radius+6,outer)
        const top=Math.max(.25,seat.top-.65)
        let cut=top*(1-Math.exp(-height/top))
        if(!surface.obstacles){
          // Lower exposed bedding into the soil at uneven intervals. The
          // original coastal contour is the exact circle union for gameplay.
          const strata=wave(69,x/23,z/17),cracks=wave(6,x/8,z/11)
          const rim=T.MathUtils.smoothstep(d/seat.host+.33*(strata-.5)+.19*(cracks-.5),.52,.99)
          cut=T.MathUtils.lerp(cut,-3,rim)
        }
        result=Math.min(result,T.MathUtils.lerp(cut,height,blend))
      }
      if(result<height)p.setY(i,result)
    }
    shape.computeVertexNormals()
    shape.computeBoundingSphere()
    rock.geometry=shape
    undo.push(()=>{rock.geometry=original;shape.dispose()})
    if(surface.caps){
      surface.caps.setBed(shape,inside)
      undo.push(()=>surface.caps.setBed(original))
    }
    // A mast in the coastal base layer belongs to its original outcrop.
    // Only retire the fixtures whose host is occupied by this new layer.
    for(const obj of surface.decor?.children??[]){
      const host=obj.userData.rockAnchor
      if(!host||!inside(host.x,host.y))continue
      const shown=obj.visible
      obj.visible=false
      undo.push(()=>{obj.visible=shown})
    }
  }
  function restore(){while(undo.length)undo.pop()()}
  return {restore,apply(){
    try{fit()}catch(error){restore();throw error}
  }}
}

export function fitLandmarks(root,surface,region){
  const seats=[]
  for(const part of root.children){
    const {seat,id}=part.userData
    if(!seat)continue
    const hard=/^D(2[2-5]|3[0-246-9]|4[0-7]|49|5[01])-/.test(id)
    // Physical rocks have no terrain height on the two flat layouts.
    // Let stems and broken stone reach into the remaining rock instead
    // of floating at a guessed fraction of the blocker radius.
    if(!region&&!hard&&id)part.position.y=Math.min(4,seat.host*.053)
    const top=seat.top??part.position.y
    seats.push({...seat,top})
    if(hard)collar(part,region?6:Math.max(5,top+2))
  }
  return {seats,relief:region?landmarkRelief(region,seats):flatRidges(surface,seats)}
}
