// Buildings can have buried foundations, alternate configurations collapsed
// by their skeletons and several levels of roof above a single footprint.
// At the first hit, sample the nearest live triangle in each orthographic
// cell. Return bind coordinates so no view-space effect follows the camera.
import {BackSide,FrontSide,Vector3} from 'three'

const size=36
const vertex=(g,i)=>g.index?g.index.getX(i):i

export function buildingSurface(root,ranges,panels,eye){
  const origin=new Vector3().setFromMatrixPosition(root.matrixWorld)
  const up=new Vector3(0,eye.z,-eye.y)
  const v=new Vector3(),positions=new Map()
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity
  // Prefer the solid shell to alpha-cut railing, decals and support planes.
  const solid=ranges.some(r=>!r.paint.alphaTest)
  for(const {mesh,paint} of ranges){
    if((solid&&paint.alphaTest)||positions.has(mesh))continue
    const coords=new Float32Array(mesh.geometry.attributes.position.count*3)
    positions.set(mesh,coords)
    for(let i=0;i<coords.length;i+=3){
      mesh.getVertexPosition(i/3,v).applyMatrix4(mesh.matrixWorld).sub(origin)
      coords[i]=v.x
      coords[i+1]=v.dot(up)
      coords[i+2]=v.dot(eye)
      if(v.y<0)continue
      left=Math.min(left,v.x);right=Math.max(right,v.x)
      bottom=Math.min(bottom,coords[i+1]);top=Math.max(top,coords[i+1])
    }
  }
  const step=Math.max(right-left,top-bottom)/size
  if(!(step>0))return []
  const depth=new Float32Array(size*size).fill(-Infinity)
  const grid=new Array(depth.length)
  const base=new Vector3(),u=new Vector3(),v2=new Vector3()
  const cellLo=x=>Math.max(0,Math.ceil(x-.5))
  const cellHi=x=>Math.min(size-1,Math.floor(x-.5))
  for(const {mesh,paint,first,last} of ranges){
    if(solid&&paint.alphaTest)continue
    const coords=positions.get(mesh),g=mesh.geometry
    const {attribute,matrix}=panels.get(mesh)
    const winding=mesh.matrixWorld.determinant()<0?-1:1
    for(let i=first;i+2<last;i+=3){
      const ia=vertex(g,i)*3,ib=vertex(g,i+1)*3,ic=vertex(g,i+2)*3
      const ax=(coords[ia]-left)/step,ay=(coords[ia+1]-bottom)/step
      const bx=(coords[ib]-left)/step,by=(coords[ib+1]-bottom)/step
      const cx=(coords[ic]-left)/step,cy=(coords[ic+1]-bottom)/step
      const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
      if(Math.abs(det)<1e-6 || (paint.side===FrontSide && det*winding<0) ||
          (paint.side===BackSide && det*winding>0))continue
      const x0=cellLo(Math.min(ax,bx,cx)),x1=cellHi(Math.max(ax,bx,cx))
      const y0=cellLo(Math.min(ay,by,cy)),y1=cellHi(Math.max(ay,by,cy))
      if(x0>x1||y0>y1)continue
      base.fromBufferAttribute(attribute,ia/3)
      u.fromBufferAttribute(attribute,ib/3).sub(base)
      v2.fromBufferAttribute(attribute,ic/3).sub(base)
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const dx=x+.5-ax,dy=y+.5-ay
        const b=(dx*(cy-ay)-dy*(cx-ax))/det,c=(dy*(bx-ax)-dx*(by-ay))/det
        if(b<0||c<0||b+c>1)continue
        const k=y*size+x,z=(1-b-c)*coords[ia+2]+b*coords[ib+2]+c*coords[ic+2]
        if(z<=depth[k])continue
        const h=(bottom+(y+.5)*step)*up.y+z*eye.y
        if(h<0)continue
        depth[k]=z
        const hit=grid[k]??={rest:new Vector3()}
        hit.h=h
        hit.rest.copy(base).addScaledVector(u,b).addScaledVector(v2,c).applyMatrix4(matrix)
      }
    }
  }
  // All visible cells contribute to the area budget. Start the first
  // pool on a broad, elevated face, away from rims and isolated spindles.
  const points=grid.filter(Boolean)
  const high=Math.max(0,...points.map(p=>p.h))
  let roofs=0
  for(let i=0;i<grid.length;i++){
    const p=grid[i]
    if(!p)continue
    const x=i%size
    p.roof=p.h>high*.46 && x>=2 && x<size-2 &&
      [2,-2,2*size,-2*size].every(d=>grid[i+d]&&Math.abs(depth[i+d]-depth[i])<step*4)
    if(p.roof)roofs++
  }
  if(!roofs)for(const p of points)p.roof=p.h>=high*.46
  return points
}
