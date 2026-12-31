// PLACEHOLDER_WC3. A single streamed vertex and index buffer serves every
// atlas. Each material owns a draw range, never a second set of buffers.
import {RENDER_ORDER} from '../../render-order.mjs'

const SOFT=2,PREMULT=3
const modes=['ScreenAligned','ViewposAligned','AxisAligned','AxisAlignedSpheroid','AxisAlignedCapsule','PlaneAligned']
const blends=['Additive','AdditiveNoAlpha','AlphaBlend','PremultipliedAlpha']
const noRaycast=()=>{}
const enumValue=(v,names)=>typeof v==='number'?v:names.indexOf(v)

function material(T,texture,blend) {
  const m=new T.MeshBasicMaterial({
    map:texture,vertexColors:true,transparent:true,depthWrite:false,depthTest:true,
    side:T.DoubleSide,toneMapped:false,fog:false,
    blending:blend>=SOFT ? T.NormalBlending : T.AdditiveBlending,
    premultipliedAlpha:blend===PREMULT,
  })
  if(blend===1){
    // ONE + ONE for colour, keep the destination alpha.
    m.blending=T.CustomBlending
    m.blendSrc=m.blendDst=T.OneFactor
    m.blendSrcAlpha=T.ZeroFactor
    m.blendDstAlpha=T.OneFactor
  }
  m.forceSinglePass=true
  return m
}

// Stable far-to-near order for source-over cards. Sort only their indices.
// Float32 keys are ordered with a small insertion pass or four byte passes.
// Additive particles never enter the comparison or bucket paths.
function orderAlpha(ids,n,depth,bits,scratch,hist) {
  if(n<=32){
    for(let i=1;i<n;i++){
      const q=ids[i],z=depth[q]
      let j=i
      while(j>0 && depth[ids[j-1]]<z){ids[j]=ids[j-1];j--}
      ids[j]=q
    }
    return
  }
  for(let i=0;i<n;i++){
    const q=ids[i],b=bits[q]
    if((b&0x80000000)===0)bits[q]=b^0x7fffffff
  }
  for(let shift=0;shift<32;shift+=8){
    hist.fill(0)
    for(let i=0;i<n;i++)hist[(bits[ids[i]]>>>shift)&255]++
    let next=0
    for(let k=0;k<256;k++){const count=hist[k];hist[k]=next;next+=count}
    for(let i=0;i<n;i++){
      const q=ids[i],bin=(bits[q]>>>shift)&255
      scratch[hist[bin]++]=q
    }
    const a=ids;ids=scratch;scratch=a
  }
}

function update(buffer,count) {
  buffer.clearUpdateRanges()
  buffer.addUpdateRange(0,count)
  buffer.needsUpdate=true
}

export class PkbQuadStore {
  groups=[]
  byTexture=new Map()
  pages=new WeakMap()
  uploaded=new WeakSet()
  count=0
  dropped=0
  invalid=0
  drawCalls=0

  constructor(T,scene,capacity=32768) {
    if(!Number.isSafeInteger(capacity) || capacity<=0)throw new RangeError('Invalid PKB quad capacity')
    this.T=T
    this.scene=scene
    this.capacity=capacity
    this.look=new T.Vector3()
    this.vertices=new T.InterleavedBuffer(new Float32Array(capacity*36),9)
    // Stream usage keeps uploads versioned. DynamicDrawUsage can cause
    // repeated full uploads on different passes of Three's common backend.
    this.vertices.setUsage(T.StreamDrawUsage)
    this.position=new T.InterleavedBufferAttribute(this.vertices,3,0)
    this.uv=new T.InterleavedBufferAttribute(this.vertices,2,3)
    this.color=new T.InterleavedBufferAttribute(this.vertices,4,5)
    const Index=capacity<16384 ? Uint16Array : Uint32Array
    this.index=new T.BufferAttribute(new Index(capacity*6),1).setUsage(T.StreamDrawUsage)
    this.index.array.set([0,1,2,0,2,3])
    this.groupId=new Uint16Array(capacity)
    this.depth=new Float32Array(capacity)
    this.depthBits=new Uint32Array(this.depth.buffer)
    this.order=new Uint32Array(capacity)
    this.scratch=new Uint32Array(capacity)
    this.hist=new Uint32Array(256)
    this.sorted=0
    this.tail=capacity
  }

  group(texture,blend) {
    let table=this.byTexture.get(texture)
    if(!table)this.byTexture.set(texture,table=[])
    if(table[blend])return table[blend]
    const T=this.T
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',this.position)
    geo.setAttribute('uv',this.uv)
    geo.setAttribute('color',this.color)
    geo.setIndex(this.index)
    // The player performs culling. Supply the centre for Three's inter-mesh
    // transparent sort without scanning the unused portion of the stream.
    geo.boundingSphere=new T.Sphere(new T.Vector3(),Infinity)
    geo.setDrawRange(0,6)
    const mesh=new T.Mesh(geo,material(T,texture,blend))
    mesh.name='WC3 PKB '+blends[blend]+' / '+texture.id
    mesh.frustumCulled=false
    mesh.raycast=noRaycast
    mesh.visible=false
    mesh.renderOrder=blend>=SOFT?RENDER_ORDER.VFX_SMOKE:RENDER_ORDER.VFX_GLOW
    this.scene.add(mesh)
    const g=table[blend]={id:this.groups.length,mesh,geo,alpha:blend>=SOFT,n:0,offset:0,x:0,y:0,z:0}
    this.groups.push(g)
    return g
  }

  pageInfo(page) {
    let info=this.pages.get(page)
    if(info)return info
    const {texture,kind='Billboard'}=page
    const blend=enumValue(page.blend,blends),mode=enumValue(page.mode,modes)
    if(!blends[blend] || !modes[mode])throw new Error('Unsupported PKB renderer '+page.blend+' / '+page.mode)
    if(kind!=='Billboard' && kind!=='Ribbon' && kind!=='Distortion')
      throw new Error('Unsupported PKB geometry '+kind)
    const nx=Math.max(1,page.nx|0),ny=Math.max(1,page.ny|0)
    const du=(page.u1-page.u0)/nx,dv=(page.v1-page.v0)/ny
    if(!(du>0 && dv>0 && texture.image?.width>0 && texture.image?.height>0))
      throw new Error('PKB atlas must be decoded with a nonempty UV region')
    const padU=Math.min(du,1/texture.image.width)*.5,padV=Math.min(dv,1/texture.image.height)*.5
    const flip=!!page.flip
    info={
      group:this.group(texture,blend),mode,blend,ribbon:kind==='Ribbon',distort:kind==='Distortion',
      nx,cells:nx*ny,du,dv,hasU:page.hasU,
      x:page.u0+(flip?du-padU:padU),y:page.v0+padV,
      width:(du-padU*2)*(flip?-1:1),height:dv-padV*2,
    }
    this.pages.set(page,info)
    return info
  }

  warm(page,holder,upload) {
    if(this.disposed)return
    const group=this.pageInfo(page).group
    if(group.warmed)return
    if(!this.uploaded.has(page.texture)){
      upload(page.texture)
      this.uploaded.add(page.texture)
    }
    const proxy=new this.T.Mesh(group.geo,group.mesh.material)
    proxy.frustumCulled=false
    proxy.renderOrder=group.mesh.renderOrder
    holder.add(proxy)
    group.warmed=true
  }

  resetCounts() {
    this.count=this.invalid=this.dropped=this.drawCalls=this.sorted=0
    this.tail=this.capacity
    for(const g of this.groups)g.n=g.x=g.y=g.z=0
  }

  reserve(g,x,y,z) {
    if(this.count>=this.capacity){this.dropped++;return -1}
    const q=this.count++
    this.groupId[q]=g.id
    if(g.alpha){
      this.depth[q]=this.look.x*x+this.look.y*y+this.look.z*z
      this.order[this.sorted++]=q
    }else this.order[--this.tail]=q
    g.n++
    g.x+=x;g.y+=y;g.z+=z
    return q*36
  }

  vertex(i,x,y,z,u,v,r,g,b,a) {
    const data=this.vertices.array
    data[i]=x;data[i+1]=y;data[i+2]=z
    data[i+3]=u;data[i+4]=v
    data[i+5]=r;data[i+6]=g;data[i+7]=b;data[i+8]=a
  }

  faces(q) {
    const g=this.groups[this.groupId[q]],dst=this.index.array,k=g.offset,n=q*4
    dst[k]=n;dst[k+1]=n+1;dst[k+2]=n+2;dst[k+3]=n;dst[k+4]=n+2;dst[k+5]=n+3
    g.offset+=6
  }

  submit() {
    let offset=0
    for(const g of this.groups){
      g.mesh.visible=g.n>0
      g.geo.setDrawRange(offset,g.n*6)
      if(!g.n)continue
      this.drawCalls++
      g.offset=offset
      offset+=g.n*6
      g.geo.boundingSphere.center.set(g.x/g.n,g.y/g.n,g.z/g.n)
    }
    if(!this.count)return
    orderAlpha(this.order,this.sorted,this.depth,this.depthBits,this.scratch,this.hist)
    for(let j=0;j<this.sorted;j++)this.faces(this.order[j])
    for(let j=this.capacity-1;j>=this.tail;j--)this.faces(this.order[j])
    update(this.vertices,this.count*36)
    update(this.index,this.count*6)
  }

  dispose() {
    if(this.disposed)return
    this.disposed=true
    for(const g of this.groups){
      g.mesh.removeFromParent()
      g.geo.dispose()
      g.mesh.material.dispose()
    }
    // Textures belong to the atlas loader and can have other users.
    this.groups.length=0
    this.byTexture.clear()
    this.pages=new WeakMap()
    this.resetCounts()
  }
}
