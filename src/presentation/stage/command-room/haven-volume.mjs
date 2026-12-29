// Sculpt the surrounding surge and return current as one continuous surface.
import * as T from 'three'

const {min,max,floor,ceil,sqrt}=Math
const cell=.225,layer=.30
const x0=-15,y0=-6,z0=-46
const nx=190,ny=193,nz=125,plane=nx*ny
const offset=(i,j,k)=>i+nx*j+plane*k

// Each stroke sweeps a changing radius along a path in room coordinates.
// Smooth the join between strokes only: a densely sampled bend shouldn't
// get thicker just because it contains more control points.
export function waveVolume(){
  const field=new Float32Array(plane*nz).fill(64)
  function sweep(blend,...points){
    const lo=[nx,ny,nz],hi=[0,0,0]
    for(const [x,y,z,r] of points){
      const reach=r+blend+.6
      lo[0]=min(lo[0],floor((x-x0-reach)/cell))
      lo[1]=min(lo[1],floor((y-y0-reach)/cell))
      lo[2]=min(lo[2],floor((z-z0-reach)/layer))
      hi[0]=max(hi[0],ceil((x-x0+reach)/cell))
      hi[1]=max(hi[1],ceil((y-y0+reach)/cell))
      hi[2]=max(hi[2],ceil((z-z0+reach)/layer))
    }
    const segments=[]
    for(let i=1;i<points.length;i++){
      const [x,y,z,r]=points[i-1],[u,v,w,s]=points[i]
      const a=u-x,b=v-y,c=w-z,dr=s-r
      const inv=1/(a*a+b*b+c*c)
      // Closest point on the tapered envelope (including the two ends).
      const taper=dr*sqrt(inv/max(.001,1-inv*dr*dr))
      segments.push({x,y,z,r,a,b,c,dr,inv,taper})
    }
    for(let k=max(0,lo[2]);k<=min(nz-1,hi[2]);k++){
      for(let j=max(0,lo[1]);j<=min(ny-1,hi[1]);j++){
        for(let i=max(0,lo[0]);i<=min(nx-1,hi[0]);i++){
          const index=offset(i,j,k)
          let distance=64
          for(let m=0;m<segments.length;m++){
            const s=segments[m]
            const dx=x0+cell*i-s.x,dy=y0+cell*j-s.y,dz=z0+layer*k-s.z
            const a=dx*s.a+dy*s.b+dz*s.c
            const b=dx*dx+dy*dy+dz*dz
            const t=min(1,max(0,(a+s.taper*sqrt(max(0,b-a*a*s.inv)))*s.inv))
            distance=min(distance,sqrt(max(0,b+t*(t/s.inv-2*a)))-s.r-s.dr*t)
          }
          const old=field[index],h=max(0,blend-Math.abs(distance-old))
          field[index]=min(distance,old)-.25*h*h/blend
        }
      }
    }
  }
  return {sweep,mesh:()=>surfaceNets(field)}
}

// Surface nets. One shared vertex per crossing cell, at the mean of its
// edge intersections. Only the current and previous Z slice need indices.
function surfaceNets(field){
  const positions=[],indices=[],slots=new Uint32Array(2*plane)
  const corners=[0,1,nx,1+nx,plane,plane+1,plane+nx,plane+1+nx]
  const axes=[1,nx,plane],edges=[]
  for(let p=0;p<8;p++)for(let axis=0;axis<3;axis++){
    if(!(p&(1<<axis)))edges.push([corners[p],axes[axis],p&1,(p>>1)&1,p>>2,axis])
  }
  for(let k=0;k<nz-1;k++)for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
    const base=offset(i,j,k),value=field[base]
    if(Math.abs(value)>.55)continue
    let x=0,y=0,z=0,hits=0
    for(let e=0;e<edges.length;e++){
      const edge=edges[e],a=field[base+edge[0]],b=field[base+edge[0]+edge[1]]
      if((a<0)===(b<0))continue
      const f=a/(a-b)
      x+=edge[2]+(edge[5]===0?f:0)
      y+=edge[3]+(edge[5]===1?f:0)
      z+=edge[4]+(edge[5]===2?f:0)
      hits++
    }
    if(!hits)continue
    const slot=base%(2*plane),id=positions.length/3
    slots[slot]=id
    positions.push(x0+cell*(i+x/hits),y0+cell*(j+y/hits),z0+layer*(k+z/hits))
    for(let axis=0;axis<3;axis++){
      if((value<0)===(field[base+axes[axis]]<0))continue
      const a=axes[(axis+1)%3],b=axes[(axis+2)%3]
      if((!i&&axis!==0)||(!j&&axis!==1)||(!k&&axis!==2))continue
      const p=slots[(slot+2*plane-a)%(2*plane)]
      const q=slots[(slot+2*plane-a-b)%(2*plane)]
      const r=slots[(slot+2*plane-b)%(2*plane)]
      if(value<0)indices.push(id,p,q,id,q,r)
      else indices.push(id,r,q,id,q,p)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setIndex(indices)
  return geometry
}
