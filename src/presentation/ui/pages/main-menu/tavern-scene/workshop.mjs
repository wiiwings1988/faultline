import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

export function randomStream(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
}
export function painted(w,h,fn) {
  const page = document.createElement('canvas')
  page.width=w
  page.height=h
  fn(page.getContext('2d'),w,h)
  const tex = new T.CanvasTexture(page)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}
export const mesh = (group,g,m,x=0,y=0,z=0) => {
  const o=new T.Mesh(g,m)
  o.position.set(x,y,z)
  o.castShadow=o.receiveShadow=!m.transparent && !m.isMeshBasicMaterial
  group.add(o)
  return o
}
const cube=new T.BoxGeometry()
// Only the interior's palette opts in. Custom finishes and cut planks
// write their own UVs, so they must keep independent vertex buffers.
const shapePools=new WeakMap()
function shape(m,key,create){
  const pool=shapePools.get(m)
  if(!pool)return create()
  if(pool.has(key))return pool.get(key)
  const g=create()
  if(pool.size>=192)pool.delete(pool.keys().next().value)
  pool.set(key,g)
  return g
}
export function box(group,m,x,y,z,w,h,d,r=0,segments=1) {
  const g=r ? shape(m,`box/${w}/${h}/${d}/${r}/${segments}`,
    ()=>new RoundedBoxGeometry(w,h,d,segments,r)) : cube
  const o=mesh(group,g,m,x,y,z)
  if(!r) o.scale.set(w,h,d)
  return o
}
export function rod(group,m,a,b,r,steps=10) {
  const A=new T.Vector3(...a), B=new T.Vector3(...b), axis=B.clone().sub(A)
  const length=axis.length()
  const o=disk(group,m,0,0,0,r,length,r,steps)
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize())
  o.position.lerpVectors(A,B,.5)
  return o
}
export function path(group,m,ps,r) {
  const c=new T.CatmullRomCurve3(ps.map(p=>new T.Vector3(...p)))
  return mesh(group,new T.TubeGeometry(c,ps.length*5,r,8),m)
}
export function disk(group,m,x,y,z,r,h,rt=r,segments=32) {
  const g=shape(m,`disk/${rt}/${r}/${h}/${segments}`,()=>new T.CylinderGeometry(rt,r,h,segments))
  return mesh(group,g,m,x,y,z)
}
export function panel(group,m,x,y,z,w,h) {
  return mesh(group,new T.PlaneGeometry(w,h),m,x,y,z)
}
export const lightPaint = (color,power=1) => new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(power)})
export const lacquer = (color,roughness=.63,metalness=.12) => new T.MeshStandardMaterial({color,roughness,metalness})

// The surface functions wrap at both edges. Wide waves drive the growth rings
// and the normal map, with finer independent pores to break up reflected light.
function* surface(kind) {
  const rand=randomStream(6371), n=512
  const noiseGrid=Float32Array.from({length:256*256},()=>rand()-.5)
  function noise(x,y,wx,wy) {
    x*=wx; y*=wy
    const ix=Math.floor(x),iy=Math.floor(y),a=ix&(wx-1),b=iy&(wy-1),c=(ix+1)&(wx-1),d=(iy+1)&(wy-1)
    let u=x-ix,v=y-iy
    u=u*u*(3-2*u); v=v*v*(3-2*v)
    return (1-v)*((1-u)*noiseGrid[256*b+a]+u*noiseGrid[256*b+c])+v*((1-u)*noiseGrid[256*d+a]+u*noiseGrid[256*d+c])
  }
  const height=new Float32Array(n*n)
  const img=new ImageData(n,n),pixels=img.data
  for(let j=0;j<n;j++){
    if(j&&j%32===0)yield
    for(let i=0;i<n;i++){
      const u=i/n,v=j/n, f=rand()-.5, wide=noise(u,v,4,4), mid=noise(u,v,16,16), fine=noise(u,v,128,128)
      let l,k
      if(kind==='wood'){
        const w=v+.075*wide+.035*noise(u,v,8,8)+.007*noise(u,v,16,32)
        const grain=.5+.5*Math.sin(2*Math.PI*(w*24+1.1*noise(u,w,4,32)))
        const band=noise(u,w,8,128)+.5*noise(u,w,16,256)
        k=band*.6-.4*grain**6+.32*f+.28*wide
        l=216+61*k+23*wide+14*mid+7*f
      } else if(kind==='leather'){
        k=fine+.6*f+.56*noise(u,v,256,256)
        l=222+28*k+16*mid+35*wide
      } else if(kind==='stone'){
        k=.76*mid+fine*.4+f*.45+noise(u,v,64,64)*.55
        l=200+54*k+40*wide
      } else {
        k=f*.4+.44*noise(u,v,8,256)+.2*fine
        l=219+k*41+17*wide+14*mid+10*noise(u,v,32,32)
      }
      const p=i+j*n
      height[p]=k
      pixels[p*4]=pixels[p*4+1]=pixels[p*4+2]=Math.min(255,l)
      pixels[p*4+3]=255
    }
  }
  const albedo=painted(n,n,ctx=>{
    ctx.putImageData(img,0,0)
    for(let i=0;i<(kind==='wood'?480:220);i++){
      const x=rand()*n,y=rand()*n,ang=(rand()-.5)*(kind==='wood'?.18:3),length=rand()**3*100
      ctx.lineWidth=.3+rand()*.9
      ctx.strokeStyle=rand()>.45?'#4b271736':'#fff2db56'
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(ang)*length,y+Math.sin(ang)*length);ctx.stroke()
    }
  })
  const data=new Uint8Array(n*n*4)
  for(let j=0;j<n;j++){
    if(j%128===0)yield
    for(let i=0;i<n;i++){
      const k=i+j*n,dx=height[((i-1)&511)+j*n]-height[((i+1)&511)+j*n],dy=height[i+((j-1)&511)*n]-height[i+((j+1)&511)*n]
      const s=127/Math.hypot(dx,dy,1)
      data[4*k]=128+dx*s;data[4*k+1]=128+dy*s;data[4*k+2]=128+s;data[4*k+3]=255
    }
  }
  const normal=new T.DataTexture(data,n,n)
  normal.flipY=true
  normal.generateMipmaps=true
  normal.minFilter=T.LinearMipMapLinearFilter
  normal.magFilter=T.LinearFilter
  normal.anisotropy=4
  for(const t of [albedo,normal]){t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true}
  return {albedo,normal}
}

// Consolidate static geometry in the local coordinates of its owner. A batch
// never absorbs a light, transparent surface, sprite, or movable assembly.
function batch(parent){
  const groups=new Map()
  parent.updateWorldMatrix(true,true)
  const inv=parent.matrixWorld.clone().invert()
  parent.traverse(o=>{
    if(!o.isMesh||!o.visible||o.isInstancedMesh||o.isSkinnedMesh||o.userData.dynamic||
       Array.isArray(o.material)||o.material.transparent||o.material.isShaderMaterial)return
    const m=o.material
    if(!groups.has(m))groups.set(m,[])
    groups.get(m).push(o)
  })
  const mat=new T.Matrix4(), norm=new T.Matrix3()
  for(const [m,items] of groups){
    if(items.length<2)continue
    let verts=0, indices=0
    for(const {geometry:g} of items){
      verts+=g.attributes.position.count
      indices+=g.index?.count ?? g.attributes.position.count
    }
    const pos=new Float32Array(3*verts), nrm=new Float32Array(3*verts), uv=new Float32Array(2*verts)
    const idx=new (verts>65535?Uint32Array:Uint16Array)(indices)
    const rgb=m.vertexColors?new Float32Array(3*verts).fill(1):null
    let base=0,write=0
    for(const o of items){
      const g=o.geometry,a=g.attributes, size=a.position.count
      mat.multiplyMatrices(inv,o.matrixWorld)
      norm.getNormalMatrix(mat)
      // Batch only local affine transforms. Write directly into the final
      // vertex buffers instead of bouncing every component via Vector3.
      const e=mat.elements,n=norm.elements,p=a.position,s=a.normal
      const copyUV=a.uv?.itemSize===2&&!a.uv.isInterleavedBufferAttribute&&a.uv.array instanceof Float32Array
      if(copyUV)uv.set(a.uv.array,2*base)
      for(let i=0;i<size;i++){
        const k=base+i,j=3*k
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
        pos[j]=e[0]*x+e[4]*y+e[8]*z+e[12]
        pos[j+1]=e[1]*x+e[5]*y+e[9]*z+e[13]
        pos[j+2]=e[2]*x+e[6]*y+e[10]*z+e[14]
        if(s){
          const u=s.getX(i),v=s.getY(i),w=s.getZ(i)
          const nx=n[0]*u+n[3]*v+n[6]*w,ny=n[1]*u+n[4]*v+n[7]*w,nz=n[2]*u+n[5]*v+n[8]*w
          const invLength=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1)
          nrm[j]=nx*invLength
          nrm[j+1]=ny*invLength
          nrm[j+2]=nz*invLength
        }
        if(!copyUV&&a.uv){uv[2*k]=a.uv.getX(i);uv[2*k+1]=a.uv.getY(i)}
        if(rgb&&a.color){rgb[j]=a.color.getX(i);rgb[j+1]=a.color.getY(i);rgb[j+2]=a.color.getZ(i)}
      }
      const count=g.index?.count??size
      const mirror=mat.determinant()<0
      for(let i=0;i<count;i++){
        const j=mirror ? i+(i%3===1?1:i%3===2?-1:0) : i
        idx[write++]=base+(g.index?g.index.getX(j):j)
      }
      base+=size
      o.removeFromParent()
    }
    const joined=new T.BufferGeometry()
    joined.setAttribute('position',new T.BufferAttribute(pos,3))
    joined.setAttribute('normal',new T.BufferAttribute(nrm,3))
    joined.setAttribute('uv',new T.BufferAttribute(uv,2))
    if(rgb)joined.setAttribute('color',new T.BufferAttribute(rgb,3))
    joined.setIndex(new T.BufferAttribute(idx,1))
    mesh(parent,joined,m)
  }
}

export function createKit(stage){
  const surfaces=new Map(),geometryPool=new Map()
  async function prepareSurfaces(yieldIfBusy){
    for(const kind of ['wood','metal','leather','stone']){
      if(surfaces.has(kind))continue
      const steps=surface(kind)
      let step=steps.next()
      while(!step.done){
        await yieldIfBusy()
        step=steps.next()
      }
      surfaces.set(kind,step.value)
    }
  }
  function collection(kind,roughness,metalness,strength){
    const cache=new Map()
    return color=>{
      if(!cache.has(color)){
        // Other callers can still construct a single material synchronously.
        if(!surfaces.has(kind)){
          const steps=surface(kind)
          let step=steps.next()
          while(!step.done)step=steps.next()
          surfaces.set(kind,step.value)
        }
        const maps=surfaces.get(kind)
        const material=new T.MeshStandardMaterial({color,map:maps.albedo,normalMap:maps.normal,
          normalScale:new T.Vector2(strength,strength),metalness,roughness})
        shapePools.set(material,geometryPool)
        cache.set(color,material)
      }
      return cache.get(color)
    }
  }
  const haze=painted(128,128,c=>{
    const gradient=c.createRadialGradient(64,64,0,64,64,64)
    for(const [stop,alpha] of [[0,1],[.17,.84],[.4,.43],[.7,.12],[1,0]]) gradient.addColorStop(stop,'rgba(255,255,255,'+alpha+')')
    c.fillStyle=gradient;c.fillRect(0,0,128,128)
  })
  const pool=painted(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64)
    for(const [s,a] of [[0,1],[.5,.94],[.68,.74],[.81,.34],[1,0]])g.addColorStop(s,'rgba(255,255,255,'+a+')')
    c.fillStyle=g;c.fillRect(0,0,128,128)
  })
  function glow(parent,x,y,z,diameter,color,opacity=.45){
    const sprite=new T.Sprite(new T.SpriteMaterial({map:haze,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity,color}))
    sprite.scale.setScalar(diameter)
    sprite.position.set(x,y,z)
    sprite.renderOrder=4
    parent.add(sprite)
    return sprite
  }
  const shadowMats=new Map()
  function shade(parent,x,y,z,w,d,opacity=.62){
    if(!shadowMats.has(opacity))shadowMats.set(opacity,new T.MeshBasicMaterial({map:pool,transparent:true,depthWrite:false,color:0x0e0710,opacity,polygonOffset:true,polygonOffsetFactor:-1}))
    const spot=panel(parent,shadowMats.get(opacity),x,y,z,w,d)
    spot.rotation.x=-Math.PI/2
    spot.renderOrder=-3
    return spot
  }
  return {stage,batch,glow,shade,prepareSurfaces,wood:collection('wood',.49,.045,.31),metal:collection('metal',.4,.68,.2),
    leather:collection('leather',.48,.03,.32),stone:collection('stone',.82,.015,.52)}
}
