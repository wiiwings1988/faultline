// Shell-space bake. Each moving part owns six orthographic charts. Bake the
// actual high-detail casting once, then reuse its charts on both editions.
import * as T from 'three'

const N=1024, border=4
const {abs,min,max,floor,hypot}=Math
const clamp=x=>max(0,min(1,x))
const axes=[[2,1,0],[0,2,1],[0,1,2]]
const plates=bone=>bone.children.filter(o=>o.isMesh&&!/^(Pilot|worklight|visor)/.test(o.material.name))

function layout(bones){
  const charts=[]
  for(const bone of bones){
    const meshes=plates(bone)
    if(!meshes.length)continue
    const box=new T.Box3()
    for(const mesh of meshes){
      mesh.geometry.computeBoundingBox()
      box.union(mesh.geometry.boundingBox)
    }
    box.expandByScalar(.012)
    const start=box.min.toArray(),size=box.getSize(new T.Vector3()).toArray()
    const scale=/Shoulder|Chassis|Rifle|Shield/.test(bone.name)?1.27:/Boot|Upper|Pelvis/.test(bone.name) ? .76 : 1
    for(const [i,j,k] of axes)for(const dir of [1,-1]){
      charts.push({bone:bone.name,i,j,k,dir,start,size,scale,meshes})
    }
  }
  // Fit shelves with gutters for linear filtering.
  for(let density=238;density>=90;density-=3){
    for(const c of charts){
      c.d=density*c.scale
      c.w=Math.ceil(c.size[c.i]*c.d)+border*2
      c.h=Math.ceil(c.size[c.j]*c.d)+border*2
    }
    const sorted=charts.slice().sort((a,b)=>b.h-a.h)
    let x=0,y=0,row=0
    for(const c of sorted){
      if(x+c.w>N){x=0;y+=row;row=0}
      c.x=x+border;c.y=y+border
      x+=c.w;row=max(row,c.h)
    }
    if(y+row<=N)return charts
  }
  throw Error('Cannot pack marine surface atlas')
}

// Z-buffer the outside surface of each individual joint. Occluded hinge
// edges cannot stamp a line of paint chips onto the plate in front of them.
function imprint(chart,z,id){
  const {x,y,i,j,k,d,start,dir,meshes}=chart
  for(const [slot,mesh] of meshes.entries()){
    const g=mesh.geometry, a=g.attributes.position.array,ix=g.index.array
    for(let t=0;t<ix.length;t+=3){
      const p=3*ix[t],b=3*ix[t+1],c=3*ix[t+2]
      const x0=x+(a[p+i]-start[i])*d,y0=y+(a[p+j]-start[j])*d
      const ux=(a[b+i]-a[p+i])*d,uy=(a[b+j]-a[p+j])*d
      const vx=(a[c+i]-a[p+i])*d,vy=(a[c+j]-a[p+j])*d
      const det=ux*vy-uy*vx
      if(abs(det)<.01)continue
      const xmin=Math.ceil(x0+min(0,ux,vx)),xmax=x0+max(0,ux,vx)
      const ymin=Math.ceil(y0+min(0,uy,vy)),ymax=y0+max(0,uy,vy)
      for(let v=ymin;v<=ymax;v++)for(let u=xmin;u<=xmax;u++){
        const s=((u-x0)*vy-(v-y0)*vx)/det,r=((v-y0)*ux-(u-x0)*uy)/det
        if(min(s,r,1-r-s)<-1e-6)continue
        const at=v*N+u,h=dir*(a[p+k]+s*(a[b+k]-a[p+k])+r*(a[c+k]-a[p+k]))*d
        if(h>z[at]){z[at]=h;id[at]=slot+1}
      }
    }
  }
}

function texture(pixels,color=false){
  const map=new T.DataTexture(new Uint8Array(pixels.buffer),N,N)
  if(color)map.colorSpace=T.SRGBColorSpace
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

function coating(charts){
  const size=N*N
  const z=new Float32Array(size).fill(-1e4),id=new Uint8Array(size)
  for(const chart of charts)imprint(chart,z,id)
  let state=4708
  const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)
  const broad=new Float32Array(size),grit=new Float32Array(size)
  for(const step of [64,32,16,8,4,2,1]){
    const field=step>=8?broad:grit,n=N/step+1
    const grid=Float32Array.from({length:n*n},()=>rand()-.5)
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const x=i/step,y=j/step,a=floor(x)+n*floor(y),u=x%1,v=y%1
      field[j*N+i]+=(1-v)*((1-u)*grid[a]+u*grid[a+1])+v*((1-u)*grid[a+n]+u*grid[a+n+1])
    }
  }
  const base=new Uint8ClampedArray(size*4),orm=new Uint8ClampedArray(size*4)
  const h=new Float32Array(size),normal=new Uint8ClampedArray(size*4)
  const cuts=new Float32Array(size)
  // Short scored arcs, rather than a repeated grunge tile.
  for(const c of charts){
    const count=/Shoulder|Chassis|Shield|Rifle|Shin/.test(c.bone)?7:2
    for(let a=0;a<count;a++){
      const px=c.x+rand()*(c.w-2*border),py=c.y+rand()*(c.h-2*border)
      const theta=(rand()-.5)*2.7,dx=Math.cos(theta),dy=Math.sin(theta)
      const len=(.013+rand()*.09)*c.d
      for(let s=-len;s<len;s+=.45){
        const x=Math.round(px+dx*s),y=Math.round(py+dy*s+.37*Math.sin(s*.31))
        if(x<c.x||x>=c.x+c.w-2*border||y<c.y||y>=c.y+c.h-2*border)continue
        const at=x+y*N
        cuts[at]=max(cuts[at],(.55+.45*rand())*(1-(s/len)**2))
      }
    }
  }
  for(let p=0;p<size;p++){
    let lip=0,groove=0
    if(id[p])for(const e of [-1,1,N,-N]){
      const delta=z[p]-z[p+e]
      const seam=(id[p]!==id[p+e])
      // Curvature and steps, not the gradient across a gently sloped plate.
      const curve=delta+(z[p]-z[p-e])
      lip=max(lip,clamp((curve-.32)*.78),seam&&delta>0?.78:0)
      groove=max(groove,clamp((-delta-1.6)*.46),seam&&delta<0?.45:0)
    }
    const t=broad[p],g=grit[p],i=p*4
    const fleck=clamp((.86*g+t*.44+lip*.9-.88)*3.8)
    const chip=max(fleck,cuts[p]),rub=lip*(.52+.38*clamp(g+.53))
    const value=232+t*21+g*15+rub*34-chip*101-groove*58
    base.set([value+chip*35,value-chip*5,value-chip*30-5*groove,255],i)
    orm.set([255,228+g*16+t*16-rub*62-chip*39,220+rub*56+chip*52-groove*36,255],i)
    h[p]=t*.16+g*.065+rub*.32-chip*.77-groove*.41
  }
  for(let p=0;p<size;p++){
    const x=(h[p+1]-h[p-1])*.68||0,y=(h[p+N]-h[p-N])*.68||0
    const inv=127/hypot(x,y,1)
    normal.set([128-x*inv,128-y*inv,128+inv,255],p*4)
  }
  const packed=texture(orm)
  return {map:texture(base,true),normalMap:texture(normal),roughnessMap:packed,metalnessMap:packed}
}

// Split shared vertices only where triangles need different charts.
function unwrap(g,charts){
  const ix=g.index.array,p=g.attributes.position,n=g.attributes.normal
  const indices=[],sources=[],uv=[],used=new Map()
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),avg=new T.Vector3()
  for(let t=0;t<ix.length;t+=3){
    a.fromBufferAttribute(p,ix[t]);b.fromBufferAttribute(p,ix[t+1]);c.fromBufferAttribute(p,ix[t+2])
    const cross=b.sub(a).cross(c.sub(a))
    avg.fromBufferAttribute(n,ix[t]).add(c.fromBufferAttribute(n,ix[t+1])).add(a.fromBufferAttribute(n,ix[t+2]))
    if(cross.dot(avg)<0)cross.negate()
    const x=abs(cross.x),y=abs(cross.y),z=abs(cross.z)
    const face=x>max(y,z)?0:y>z?1:2
    const side=2*face+Number(cross.getComponent(face)<0)
    const {i,j,d,start,x:u,y:v}=charts[side]
    for(let k=0;k<3;k++){
      const id=ix[t+k],key=id*6+side
      if(!used.has(key)){
        used.set(key,sources.length)
        sources.push(id)
        const s=p.array[id*3+i],r=p.array[id*3+j]
        uv.push((u+.5+(s-start[i])*d)/N,(v+.5+(r-start[j])*d)/N)
      }
      indices.push(used.get(key))
    }
  }
  for(const key of ['position','normal','color']){
    const input=g.attributes[key].array,data=new Float32Array(sources.length*3)
    for(let i=0;i<sources.length;i++)data.set(input.subarray(3*sources[i],3*sources[i]+3),i*3)
    g.setAttribute(key,new T.BufferAttribute(data,3))
  }
  g.setIndex(indices)
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
}

export function bakeEnamel(bones){
  const charts=layout(bones),maps=coating(charts)
  for(const c of charts)delete c.meshes
  return {charts,maps}
}

export function fitEnamel(bones,{charts,maps}){
  for(const bone of bones){
    const faces=charts.filter(c=>c.bone===bone.name)
    for(const mesh of plates(bone)){
      unwrap(mesh.geometry,faces)
      Object.assign(mesh.material,maps)
    }
  }
}
