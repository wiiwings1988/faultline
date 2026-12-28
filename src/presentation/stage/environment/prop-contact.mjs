import * as T from 'three'

// Project the bottom of the authored assembly in its neutral pose. The
// support of a tank, an open frame and a tree have very different shapes.
// Moving heads, canopy leaves and raised crossbars must not cast a second
// full silhouette. Ordinary shadows still come from the directional light.
const side=32
function soleSamples(assets,id,authored){
  const model=authored??assets.copy(id)
  const box=authored?new T.Box3().setFromObject(model):null
  const {size,center}=box?{size:box.getSize(new T.Vector3()),center:box.getCenter(new T.Vector3())}:assets.extent(id)
  if(!size.x||!size.z)return {samples:[],span:0}
  const rise=Math.min(15,Math.max(1.7,.19*size.y))
  const points=new Uint8Array(side*side)
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  function project(p){
    p.x=(p.x-center.x)/size.x*side+side/2
    p.z=(p.z-center.z)/size.z*side+side/2
  }
  function mark(x,z,y){
    if(y>rise)return
    const i=Math.min(side-1,Math.max(0,Math.floor(z)))*side+Math.min(side-1,Math.max(0,Math.floor(x)))
    points[i]=Math.max(points[i],Math.round(255*(1-T.MathUtils.smoothstep(y,0,rise))))
  }
  model.updateMatrixWorld(true)
  model.traverse(n=>{
    if(!n.isMesh||n.userData.ambient||/leaf|Crown/.test(n.name))return
    const g=n.geometry,p=g.attributes.position
    const vertex=(v,i)=>v.fromBufferAttribute(p,g.index?g.index.getX(i):i).applyMatrix4(n.matrixWorld)
    const count=g.userData.contactIndexCount??g.index?.count??p.count
    for(let j=0;j<count;j+=3){
      vertex(a,j);vertex(b,j+1);vertex(c,j+2)
      if(Math.min(a.y,b.y,c.y)>rise)continue
      project(a);project(b);project(c)
      mark(a.x,a.z,a.y);mark(b.x,b.z,b.y);mark(c.x,c.z,c.y)
      const dx=b.x-a.x,dz=b.z-a.z,ex=c.x-a.x,ez=c.z-a.z,det=dx*ez-ex*dz
      if(Math.abs(det)<.001)continue
      const left=Math.floor(Math.min(a.x,b.x,c.x)),right=Math.max(a.x,b.x,c.x)
      const near=Math.floor(Math.min(a.z,b.z,c.z)),far=Math.max(a.z,b.z,c.z)
      for(let z=near+.5;z<far;z++)for(let x=left+.5;x<right;x++){
        const u=((x-a.x)*ez-(z-a.z)*ex)/det,v=((z-a.z)*dx-(x-a.x)*dz)/det
        if(u>=0&&v>=0&&u+v<=1)mark(x,z,a.y*(1-u-v)+b.y*u+c.y*v)
      }
    }
  })
  const samples=[]
  for(let i=0;i<points.length;i++)if(points[i]){
    samples.push([((i%side+.5)/side-.5)*size.x+(box?center.x:0),((Math.floor(i/side)+.5)/side-.5)*size.z+(box?center.z:0),points[i]])
  }
  return {samples,span:Math.max(size.x,size.z)}
}

// One world-space contact map, up to 2048², sampled below the rain and
// snow layers. R holds fixed props, G keeps the vegetation toggle reversible.
export async function propContact(assets,size,root,decor,yieldFrame,shouldYield,authored){
  const pitch=Math.max(3,Math.ceil(Math.max(size.width,size.height)/2048))
  const width=Math.ceil(size.width/pitch),height=Math.ceil(size.height/pitch)
  const data=new Uint8Array(width*height*2),cache=new Map()
  function add(id,x,z,k,yaw,plant,kz=k,mesh){
    if(!mesh&&(!id||!/^D/.test(id)||/^D(12|13|17|18|19|23|24|27)-/.test(id)))return
    if(!cache.has(id))cache.set(id,soleSamples(assets,id,mesh))
    const {samples,span}=cache.get(id)
    const c=Math.cos(yaw),s=Math.sin(yaw),channel=plant?1:0
    const spread=T.MathUtils.clamp(span*k*.098,3.8,14)/pitch
    for(const [u,v,value] of samples){
      const X=(x+c*k*u+s*kz*v)/pitch-.5,Z=(z-s*k*u+c*kz*v)/pitch-.5
      const l=Math.max(0,Math.ceil(X-spread)),r=Math.min(width-1,X+spread)
      const t=Math.max(0,Math.ceil(Z-spread)),b=Math.min(height-1,Z+spread)
      for(let j=t;j<=b;j++)for(let i=l;i<=r;i++){
        const f=1-((i-X)**2+(j-Z)**2)/(spread*spread)
        if(f<=0)continue
        const index=2*(j*width+i)+channel
        data[index]=Math.max(data[index],Math.round(value*f*f))
      }
    }
  }
  for(const p of decor?decor.items:root.children){
    if(yieldFrame&&shouldYield?.())await yieldFrame()
    if(!decor)add(p.userData.id,p.position.x,p.position.z,p.scale.x,p.rotation.y,p.userData.plant)
    else if(!p.wall&&!p.crossing)add(p.id,p.x,p.z,p.k,p.yaw,p.plant)
  }
  if(authored)for(const {label,items,model,floating,plant} of authored.values()){
    if(floating)continue
    if(yieldFrame&&shouldYield?.())await yieldFrame()
    for(const p of items)add(label,p.x,p.y,p.scaleX,p.angle,plant,p.scaleY,model)
  }
  if(decor?.rims?.material)await decor.rims.shadeFeet(data,width,height,pitch,yieldFrame,shouldYield)
  const map=new T.DataTexture(data,width,height,T.RGFormat)
  map.minFilter=map.magFilter=T.LinearFilter
  map.unpackAlignment=1
  map.needsUpdate=true
  return {map,width:width*pitch,height:height*pitch}
}
