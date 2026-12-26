import {seeded,smooth,wave} from '../terrain/surface.ts'

const tau=2*Math.PI
const bankX=2840,bankZ=7576
const c=Math.cos(.637),s=Math.sin(.637)

// The intake trestle extends beyond the original circular factory seat.
// Transform the reserved corridor in intake.mjs back into the fitted mount.
function onIntake(x,z) {
  const dx=x-bankX,dz=z-bankZ
  if(Math.abs(dx)>189||Math.abs(dz)>189)return false
  const u=(dx*c+dz*s)*.91-115,v=(dz*c-dx*s)*.91-21
  return u>-284 && u< -157 && v> -10 && v<29
}

// Short, overlapping falls on the south-west bank. The heads follow the
// scarp, the tips lie on the shoulder. A head can be inside the factory's
// exclusion radius; every actual fragment is clipped against the survey.
const falls=[
  // Lower river edge, below the gantry, and along the factory's front lip.
  [2562,7805,2608,7842,34], [2601,7663,2635,7718,41],
  [2661,7637,2654,7697,49], [2696,7611,2720,7672,42],
  [2751,7644,2728,7722,54], [2781,7662,2777,7728,44],
  [2839,7672,2820,7736,46], [2883,7665,2906,7711,36],
  [2923,7623,2960,7681,58], [2948,7567,3010,7633,54],
  // Broken wall between the plant and the light, and the two bays to its east.
  [3003,7511,3035,7601,43], [3063,7502,3075,7599,56],
  [3105,7477,3111,7561,35], [3168,7448,3197,7545,55],
  [3222,7437,3239,7510,47], [3299,7416,3274,7507,53],
  [3351,7394,3335,7483,44],
]

// Sample edge vertices and the inner face of a flake on the fitted surface.
// A slab crossing the navigation boundary becomes a thin embedded chip. The
// soft shoulder is wide enough to read at 1x without looking like a blocker.
function flake(rock,chips,at,bed,r,x,z,radius,angle,stain) {
  const q=at(x,z)
  if(!q||onIntake(x,z))return false
  const base=bed(x,z)
  if(base<q.water+.9)return false
  const ca=Math.cos(angle),sa=Math.sin(angle)
  const width=.31+.49*r()
  const start=r()*.59
  const sides=radius>4.8?6:radius>1.55?5:4
  const shape=[]
  for(let j=0;j<sides;j++){
    const a=start+tau*(j+.28*r())/sides
    const u=Math.cos(a)*(.75+r()*.25),v=Math.sin(a)*width*(.87+.13*u)
    shape.push([u*ca-v*sa,u*sa+v*ca,u])
  }
  let flat=q.walk
  if(!flat&&radius>2.2){
    for(let j=0;j<sides;j++){
      const a=shape[j],b=shape[(j+1)%sides]
      const px=x+a[0]*radius,pz=z+a[1]*radius
      const u=x+(a[0]+b[0])*radius*.5,v=z+(a[1]+b[1])*radius*.5
      // Reduce the footprint at a boundary, never carry height across it.
      // Check the reduced polygon again before appending it.
      if(at(px,pz)?.walk!==false||at(u,v)?.walk!==false||
         at((x+px)*.5,(z+pz)*.5)?.walk!==false||onIntake(px,pz)||onIntake(u,v)){
        flat=true
        break
      }
    }
  }
  if(flat)radius=Math.min(radius,2.65+1.18*r())
  const flakeHeight=flat?Math.min(.62,.17+radius*.17):radius*(.23+r()**1.4*.53)
  const h=radius<=2.2?Math.min(.61,flakeHeight):flakeHeight
  const foot=[],cap=[]
  const lean=(r()-.5)*.91
  const gain=.79+.42*r()
  for(const [a,b,u] of shape){
    const dx=radius*a,dz=radius*b,px=x+dx,pz=z+dz
    const site=at(px,pz)
    if(!site||onIntake(px,pz))return false
    const floor=bed(px,pz)
    if(floor<q.water+.38||Math.abs(floor-base)>radius*1.85)return false
    const k=.64+.25*r()
    const lift=h*Math.min(1,.6+lean*u+r()*.23)
    const X=x+dx*k,Z=z+dz*k
    cap.push([X,bed(X,Z)+lift,Z])
    foot.push([px,floor-Math.min(.62,radius*.13),pz])
  }
  // In XZ, winding the rim in reverse when viewed from the crest gives
  // an upward face. Keep a visible top facet even on the small flat chips.
  const batch=!flat&&radius>4.3?rock:chips
  const peak=[x+ca*lean*radius*.46,base+h,z+sa*lean*radius*.46]
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides
    batch.face([foot[i],cap[i],cap[j],foot[j]],gain*(.49+.26*r()),stain)
    batch.face([peak,cap[j],cap[i]],gain*(.82+.36*r()),stain*.78)
  }
  return true
}

// Each chute splits into several lenses. A large angular parent sits above
// smaller fragments which spread out as the channel widens. Shared centre
// seeds make the banks continuous where the stream crosses sector edges.
function riverside(rock,chips,tile,at,bed){
  let count=0
  for(const [id,[x0,z0,x1,z1,width]] of falls.entries()){
    if(x0<tile.x||z0<tile.z||x0>=tile.x+tile.width||z0>=tile.z+tile.height)continue
    const r=seeded(0x711ab3^Math.imul(id+13,0x1fa72bc1))
    const heading=Math.atan2(z1-z0,x1-x0)
    const nx=Math.cos(heading),nz=Math.sin(heading)
    const stain=r()*.43-.045
    const split=.57+.39*r()
    for(let l=0;l<5;l++){
      const offset=(l-2)*.46+(r()-.5)*.29
      const length=1-Math.abs(offset)*.28+.21*r()
      const stations=5+Math.floor(3*r())
      for(let j=0;j<stations;j++){
        const t=length*(j+.9*r())/stations
        const reach=t*(.95+.17*r())
        const cross=width*(offset*(.37+.62*t)+.14*Math.sin(6*t+id)+.16*(r()-.5))
        const X=x0+(x1-x0)*reach-nz*cross
        const Z=z0+(z1-z0)*reach+nx*cross
        const scale=1.16+Math.max(0,1-t)**1.4*(4.5+5.3*r())
        const n=3+Math.floor(r()*5)
        for(let i=0;i<n;i++){
          const a=heading+(r()-.5)*4.8
          const d=i===0?0:scale*(.59+r())+2+6*r()
          const radius=i===0?scale:.83+scale*(.11+.59*r()**1.8)
          const x=X+Math.cos(a)*d,z=Z+Math.sin(a)*d
          const yaw=heading+Math.PI*.5+(r()-.5)*2.1+offset*.31
          const tone=stain+(r()-.5)*.48+(t<split?.09:-.11)
          if(flake(rock,chips,at,bed,r,x,z,radius,yaw,tone))count++
        }
      }
    }
  }
  return count
}

// Find the concave toe of a slope using the fitted terrain, not the original
// height of the rock underneath a foundation. Reject uniform slopes and crests.
function toe(bed,x,z,nx,nz) {
  const height=d=>bed(x+d*nx,z+d*nz)
  let score=2.5,distance=null
  let high=height(-24),mid=height(-12)
  for(let d=-12;d<=48;d+=12){
    const low=height(d+12)
    const drop=high-mid
    const flatten=drop-Math.abs(mid-low)*.88
    if(flatten>score){score=flatten;distance=d}
    high=mid
    mid=low
  }
  return distance
}

export function addTalus(rock,chips,tile,at,bed) {
  if(tile.budget<1)return 0
  const {x,z,width,height}=tile
  const sources=[]
  let count=riverside(rock,chips,tile,at,bed)
  function fan(X,Z,nx,nz,r) {
    const start=at(X,Z)
    if(!start||onIntake(X,Z))return
    const y=bed(X,Z)
    if(y<start.water+1.8)return
    // Keep the central travel surface clear. Only a short, flat skirt of
    // fine debris is permitted to cross the edge from a neighbouring scarp.
    if(start.walk&&at(X-nx*19,Z-nz*19)?.walk!==false)return
    if(sources.some(p=>(p.x-X)**2+(p.z-Z)**2<p.gap**2))return
    sources.push({x:X,z:Z,gap:26+23*r()})
    const reach=24+r()*27
    const scale=.72+.49*r()
    const branches=2+Math.floor(r()*3)
    const heading=Math.atan2(nz,nx),shear=heading+Math.PI*.5+(r()-.5)*.95
    const rust=wave(263,X/111,Z/104)*.52-.075
    const curve=(r()-.5)*.68
    for(let i=0;i<branches;i++){
      const bend=(i/(branches-1)-.5)*1.13+(r()-.5)*.26
      const end=reach*(.61+.39*r())
      const stations=3+Math.floor(r()*3)
      const offset=(r()-.5)*21
      for(let j=0;j<stations;j++){
        const t=(j+r()*.64)/stations
        const a=heading+bend+curve*t
        const dist=t*end-5
        const cx=X+dist*Math.cos(a)-offset*nz,cz=Z+dist*Math.sin(a)+offset*nx
        const local=bed(cx,cz)
        if(local>y+5||local<start.water+.3)break
        const lumps=2+Math.floor(4*r())
        const span=(1-t)**1.54
        const size=scale*(1.14+span*(2.2+4.3*r()))
        for(let k=0;k<lumps;k++){
          const dir=r()*tau
          const d=k===0?0:size*(.73+r())+t*5*r()
          const u=cx+d*Math.cos(dir),v=cz+d*Math.sin(dir)
          const rad=k===0?size:.63+size*(.14+.57*r()**2)
          const yaw=shear+bend*.45+(r()-.5)*(.92+1.6*t)
          if(flake(rock,chips,at,bed,r,u,v,rad,yaw,rust+(r()-.5)*.34))count++
        }
      }
    }
  }

  // The slope field controls density, with a second slower variation for
  // gaps between groups. Separate cell seeds keep unloaded sectors stable.
  for(let i=x;i<x+width;i+=40)for(let j=z;j<z+height;j+=40){
    const r=seeded(Math.imul(i+107,0x48a2df)^Math.imul(j-93,0x82fe19))
    const X=i+r()*Math.min(40,x+width-i),Z=j+r()*Math.min(40,z+height-j)
    const p=at(X,Z)
    if(!p||p.bed<p.water||r()>.17+.61*wave(419,X/167,Z/123))continue
    const dx=bed(X-24,Z)-bed(X+24,Z),dz=bed(X,Z-24)-bed(X,Z+24)
    const fall=Math.hypot(dx,dz)
    if(fall<7||r()>.37+.63*smooth(7,36,fall))continue
    const nx=dx/fall,nz=dz/fall
    const d=toe(bed,X,Z,nx,nz)
    if(d!==null)fan(X+d*nx,Z+d*nz,nx,nz,r)
  }
  return count
}
