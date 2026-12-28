// Orthographic grey status art from a posed model. All measurements below are
// in a 96 px HUD slot, including when the reference uses a 140 px source.
import {createCanvas} from '@napi-rs/canvas'
import {Vector3,Vector4,Box3,Matrix4,Matrix3,MathUtils} from 'three'

const rad=MathUtils.degToRad
const ss=6
const clamp=x=>Math.max(0,Math.min(1,x))

export function renderWire(scene,options){
  const {size=96}=options
  const n=ss*size
  scene.updateMatrixWorld(true)
  const buffers=rasterize(scene,options,n)
  return expose(buffers,n,size,options)
}

// Project the model orthographically, retaining only the front surface
// at each subpixel. Paint, texture maps and the scene lighting play no part.
function rasterize(scene,{turn=0,tilt=0,roll=0,span=77,accent},n){
  const view=new Matrix4().makeRotationZ(rad(roll))
    .multiply(new Matrix4().makeRotationX(rad(tilt)))
    .multiply(new Matrix4().makeRotationY(rad(turn)))
  const meshes=[],bounds=new Box3()
  scene.traverseVisible(o=>{
    if(!o.isMesh)return
    const matrix=new Matrix4().multiplyMatrices(view,o.matrixWorld)
    if(Math.abs(matrix.determinant())<1e-6)return
    const normal=new Matrix3().getNormalMatrix(matrix)
    const {position:p,normal:m}=o.geometry.attributes
    const vertices=[],direction=new Vector4()
    for(let i=0;i<p.count;i++){
      const v=o.getVertexPosition(i,new Vector3()).applyMatrix4(matrix)
      const norm=new Vector3().fromBufferAttribute(m,i)
      if(o.isSkinnedMesh){
        // A direction has no translation component. Use the same weights as the position.
        direction.set(norm.x,norm.y,norm.z,0)
        o.applyBoneTransform(i,direction)
        norm.copy(direction)
      }
      norm.applyNormalMatrix(normal)
      bounds.expandByPoint(v)
      vertices.push({v,norm})
    }
    meshes.push({vertices,indices:o.geometry.index.array,accent:accent?.(o),cut:o.userData.wireCut,sample:o.userData.wireSample})
  })
  const center=bounds.getCenter(new Vector3()),dim=bounds.getSize(new Vector3())
  // Leave space for the one-pixel condition glow added by the HUD.
  const scale=n/96*span/Math.max(dim.x,dim.y)
  const z=new Float32Array(n*n).fill(-Infinity),nx=new Float32Array(n*n),ny=new Float32Array(n*n),nz=new Float32Array(n*n)
  const highlights=new Float32Array(n*n)
  for(const {vertices,indices,accent,cut,sample} of meshes){
    for(const {v} of vertices){
      v.sub(center).multiplyScalar(scale)
      v.x=n/2+v.x-.5
      v.y=n/2-v.y-.5
    }
    for(let i=0;i<indices.length;i+=3){
      const {v:a,norm:s}=vertices[indices[i]],{v:b,norm:t}=vertices[indices[i+1]],{v:c,norm:u}=vertices[indices[i+2]]
      const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y
      const det=dx*ey-dy*ex
      if(Math.abs(det)<1e-5)continue
      const x0=Math.ceil(Math.min(a.x,b.x,c.x)),x1=Math.max(a.x,b.x,c.x)
      const y0=Math.ceil(Math.min(a.y,b.y,c.y)),y1=Math.max(a.y,b.y,c.y)
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const j=((x-a.x)*ey-(y-a.y)*ex)/det, k=((y-a.y)*dx-(x-a.x)*dy)/det,h=1-j-k
        if(j<0||k<0||h<0)continue
        const id=y*n+x,depth=h*a.z+j*b.z+k*c.z
        if(depth<=z[id])continue
        if(cut && cut(i,h,j,k))continue
        const ink=sample?sample(i,h,j,k):0
        if(ink===undefined)continue
        z[id]=depth
        nx[id]=s.x*h+t.x*j+u.x*k
        ny[id]=s.y*h+t.y*j+u.y*k
        nz[id]=s.z*h+t.z*j+u.z*k
        highlights[id]=ink+(accent ? accent(indices[i],x*96/n,y*96/n,nx[id],ny[id],nz[id]) : 0)
      }
    }
  }
  return {z,nx,ny,nz,highlights}
}

function expose({z,nx,ny,nz,highlights},n,size,{detail=1,fill=0,rim=1}){
  const canvas=createCanvas(size,size),ctx=canvas.getContext('2d'),pixels=ctx.createImageData(size,size)
  const offsets=[]
  for(const r of [2,4,6,8])for(let i=0;i<16;i++){
    const a=i*Math.PI/8
    offsets.push([Math.round(r*size/96*Math.sin(a))*n+Math.round(r*size/96*Math.cos(a)),r/ss])
  }
  const weight=new Float32Array(size*size), light=new Float32Array(size*size)
  for(let i=0;i<z.length;i++){
    if(!Number.isFinite(z[i]))continue
    const x=nx[i],y=ny[i],v=Math.abs(nz[i])
    const key=clamp(-.62*x+.72*y+.32*v)
    let outer=0,inner=0,shade=0,crease=0
    // Separate the outline, foreground depth breaks and shallow panel seams.
    // The rear side of a depth break receives a soft contact shadow.
    for(const [step,r] of offsets){
      const j=i+step
      if(z[j]===-Infinity){outer=Math.max(outer,clamp(1.02+rim-r));continue}
      const d=(z[i]-z[j])*96/n
      inner=Math.max(inner,clamp((d-.98*r-.5)/2.9)*clamp(1.69-r))
      shade+=clamp((-d-1.5*r)/5)
      if(r<=.7)crease=Math.max(crease,clamp((.84-x*nx[j]-y*ny[j]-v*Math.abs(nz[j]))*1.4)*clamp(1-Math.abs(d)/2))
    }
    const py=Math.floor(i/n)/ss
    const top=clamp(.24+.8*(1-py/size))
    const gleam=highlights[i]
    const edge=clamp(-.8*x+.05*y+.58*v)
    const base=15+50*key+108*key**6+62*(1-v)**2+60*edge**8+gleam
    const value=(base+fill+detail*(85*crease+121*inner))*(1-.59*clamp(shade/16))*(.47+.82*top)
    const lum=Math.max(value,outer*205)
    const dest=Math.floor(i/n/ss)*size+Math.floor(i%n/ss)
    weight[dest]++;light[dest]+=Math.min(255,lum)
  }
  for(let i=0;i<weight.length;i++){
    if(!weight[i])continue
    let glow=0,area=0
    for(const d of [-size,-1,1,size]){
      glow+=light[i+d]||0;area+=weight[i+d]||0
    }
    const center=light[i]/weight[i]
    const l=area ? .76*center+.24*glow/area : center
    pixels.data.set([l,l,l,255*weight[i]/ss/ss],4*i)
  }
  ctx.putImageData(pixels,0,0)
  return canvas.toBuffer('image/png')
}
