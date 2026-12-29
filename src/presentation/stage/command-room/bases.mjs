import * as T from 'three'

// Geometry is batched by finish, including the small rim details. All distances
// are in stage units. Both decks have a flat central bearing surface at y=.88.
const {sin, cos, PI, exp, abs, pow, max, min, hypot} = Math
const tau = 2*PI, smooth = (a,b,x) => T.MathUtils.smoothstep(x,a,b)
const V = (x,y,z) => new T.Vector3(x,y,z)
const C = hex => new T.Color(hex)
const polar = (r,a,y) => V(r*cos(a),y,r*sin(a))
const fract = n => n-Math.floor(n)
const random = n => fract(sin(n*93.13+22.712)*17145.217)
const saturate = n => max(0,min(1,n))

function layer(root,name,options,shadow=true){
  const xyz=[],uv=[],colors=[],tri=[],seams=[]
  const Material=options.clearcoat===undefined?T.MeshStandardMaterial:T.MeshPhysicalMaterial
  const mat=new Material({vertexColors:true,...options})
  function grid(cols,rows,sample,seam=false) {
    const first=xyz.length/3
    for(let y=0; y<=rows; y++){
      const base=xyz.length/3
      for(let x=0; x<=cols; x++){
        const [p,c,s,t]=sample(x/cols,y/rows)
        xyz.push(p.x,p.y,p.z);colors.push(c.r,c.g,c.b);uv.push(s,t)
        const i=base+x
        if(x&&y)tri.push(i-cols-2,i-cols-1,i-1,i-1,i-cols-1,i)
      }
      if(seam)seams.push([base,base+cols])
    }
    return first
  }
  function build(){
    if(!tri.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(tri);g.computeVertexNormals()
    const normal=g.attributes.normal, a=new T.Vector3(), b=new T.Vector3()
    for(const [i,j] of seams) {
      a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,j)).normalize()
      normal.setXYZ(i,a.x,a.y,a.z);normal.setXYZ(j,a.x,a.y,a.z)
    }
    const m=new T.Mesh(g,mat)
    m.name=name;m.receiveShadow=true;m.castShadow=shadow
    root.add(m)
    return m
  }
  return {grid,mat,build}
}

// Parallel transport along the axis keeps flutes continuous through tight bends.
function sweep(batch,axis,width,tint,steps=16,sides=8,phase=0,shape=null){
  const frames=[]
  let tx=V(0,1,0)
  for(let j=0;j<=steps;j++){
    const v=j/steps, d=axis(min(1,v+.001)).sub(axis(max(0,v-.001))).normalize()
    if(abs(tx.dot(d))>.996)tx=abs(d.x)<.8?V(1,0,0):V(0,0,1)
    tx=tx.clone().addScaledVector(d,-tx.dot(d)).normalize()
    frames.push([axis(v),tx,d.clone().cross(tx),width(v),tint(v)])
  }
  batch.grid(sides,steps,(u,v)=>{
    const [p,x,z,r,c]=frames[Math.round(v*steps)]
    const a=u*tau
    const [sx,sz]=shape?shape(a,v):[cos(a),sin(a)]
    return [p.clone().addScaledVector(x,r*sx).addScaledVector(z,r*sz),c,u,phase+v*1.1]
  },true)
}

function texture(data,size,height=size) {
  const tex=new T.DataTexture(data,size,height)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true
  return tex
}

// Seamless, correlated albedo/roughness/normal fields. Warped capillaries
// interrupt broad wet folds; the temple version is a faint brushed glaze.
export function createBaseTextures(organic){
  const n=256, albedo=new Uint8Array(n*n*4), normal=new Uint8Array(n*n*4)
  const rough=new Uint8Array(n*n*4), h=new Float32Array(n*n)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const ix=j*n+i, k=ix*4, x=tau*i/n, y=tau*j/n
    const grain=random(ix)
    const a=sin(2*x+y)+.48*sin(4*y-x)+.18*cos(9*x+7*y)
    const b=cos(3*y+1.9*a+sin(2*x))+.36*sin(8*x-y)
    const micro=sin(14*x-5*y+3*a)+.4*cos(21*y+6*b)+.24*sin(44*x+5*a)
    const line=pow(max(0,cos(6*x+3*y+4.8*b+2.5*a+.4*micro)),9)
    h[ix]=organic?.41*b+.19*a+.074*micro+.25*line+.04*grain:.004*micro+.021*grain+.01*sin(y*39+a)
    const val=organic?.67+.105*b+.12*line+.056*grain:.86+.022*a+.086*grain
    albedo[k]=255*saturate(val+(organic?.12*line:0))
    albedo[k+1]=albedo[k+2]=255*saturate(val)
    rough[k]=rough[k+1]=rough[k+2]=255*saturate(organic?.54+.23*grain-.13*b:.58+.3*grain+.046*a)
    albedo[k+3]=rough[k+3]=255
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=(j*n+i)*4
    const dx=h[j*n+((i+1)%n)]-h[j*n+((i+n-1)%n)]
    const dy=h[((j+1)%n)*n+i]-h[((j+n-1)%n)*n+i]
    const scale=127/Math.sqrt(1+dx*dx+dy*dy)
    normal[k]=128-scale*dx;normal[k+1]=128-scale*dy;normal[k+2]=128+scale;normal[k+3]=255
  }
  return {map:texture(albedo,n),roughnessMap:texture(rough,n),normalMap:texture(normal,n)}
}

function currentMap(organic){
  const values=new Uint8Array(256*4)
  for(let j=0;j<256;j++){
    const t=j/256
    const i=organic?.05+.92*exp(-235*(t-.4)**2)+.34*exp(-345*(t-.57)**2):
      .22+.49*exp(-25*(t-.47)**2)+.28*exp(-400*(t-.39)**2)
    values.set([i*255,i*255,i*255,255],j*4)
  }
  return texture(values,1,256)
}

function hive(root){
  // The archived incubation floor no longer needs a texture kit at lobby load.
  const maps=createBaseTextures(true),flow=currentMap(true)
  const wet={...maps,metalness:0,roughness:.43,clearcoat:.78,clearcoatRoughness:.145,
    clearcoatNormalMap:maps.normalMap,clearcoatNormalScale:new T.Vector2(.33,.33)}
  const bed=layer(root,'creep',{
    ...wet,roughness:.54,clearcoat:.46,normalScale:new T.Vector2(1.28,1.28),
  },false)
  const folds=layer(root,'tendons',wet)
  const shell=layer(root,'sickle chitin',{...maps,roughness:.62,metalness:0})
  const veins=layer(root,'vascular pulse',{roughness:.24,emissive:0xc33119,emissiveMap:flow},false)
  const egg=layer(root,'incubators',{...wet,emissive:0x8e2011,emissiveMap:maps.map})
  const purple=C(0x281626),red=C(0x73293c),pith=C(0x320f1a),ivory=C(0xddac81)
  const marrow=C(0x67212a),bronze=C(0x9c5636)
  function band(x,z){
    const a=Math.atan2(z,x),r=hypot(x,z)
    const w=sin(x*.48+1.7*sin(z*.37))+.61*sin(z*.86+sin(x*.58))+.32*cos(1.82*x+.7*z)
    const ridge=r-11.14-.31*sin(a*10)-.24*cos(a*7)
    const y=.88*(1-smooth(9.7,12.2,r))+.32*exp(-ridge*ridge*1.2)
    return y+smooth(10,18,r)*(.32*w+.36+.014*min(42,abs(x))+1.1*smooth(12,31,-z))
  }
  // Concentrate tessellation under the stage and the bases of the lateral claws.
  bed.grid(176,104,(u,v)=>{
    const q=u*2-1,s=1-2*v,x=96*q*(.29+.71*q*q)
    const z=s>0?s*(25+40*s*s):s*(33.0+1.34*sin(.47*x)+.54*sin(1.24*x))
    const r=hypot(x,z),a=Math.atan2(z,x)
    const c=purple.clone().lerp(red,.23+.14*sin(.6*r+sin(6*a))+.09*cos(x*.77+sin(z)))
    if(r>8.6)c.multiplyScalar(1-.34*exp(-((r-12)**2)/3))
    return [V(x,band(x,z),z),c,x*.087,z*.087]
  })

  // Large stranded roots run into the basin, with paired side branches.
  for(let i=0;i<21;i++){
    const a=i*tau/21,phase=random(i+7),reach=9+12*random(i+2)
    const base=.25+.39*phase
    function path(t,branch=0){
      const w=a+.039*sin(6*t+phase*7)+.053*t*cos(10*t+i)+.093*t*branch
      const r=9.2+reach*t, x=r*cos(w),z=r*sin(w)
      return V(x,band(x,z)-.09,z)
    }
    const size=t=>base*pow(max(0,sin(PI*t)),.49)
    sweep(folds,path,t=>size(t)+.032,t=>purple.clone().lerp(red,.41+t*.32),30,8,phase)
    const cap=t=>path(t).add(V(0,size(t)*.93,0))
    sweep(veins,cap,t=>.096*size(t)+.013,()=>marrow,30,5,phase)
    for(const branch of [-1,1]){
      const twig=u=>path(.23+.65*u,branch*u)
      sweep(folds,twig,t=>.018+base*.42*(1-t),()=>marrow,15,6,phase)
    }
  }
  // Interleaved folds around the nest. Vary thickness and elevation instead
  // of keeping three rigid circular bands under the tail.
  for(let i=0;i<3;i++){
    const curve=t=>{
      const a=t*tau
      return polar(9.7+.59*i+.59*sin(a*5+i*.65),a,.71+.28*sin(7*a+i*1.94))
    }
    const size=t=>.52+.17*cos(11*t*tau+i)+.105*sin(7*t*tau)
    sweep(folds,curve,size,t=>pith.clone().lerp(red,.46+.28*sin(t*tau*11)),160,10)
    sweep(veins,t=>curve(t).add(V(0,.95*size(t),0)),()=>.051,()=>marrow,160,5,i*.32)
  }
  function hook(x,z,h,reach,angle,rad){
    const base=band(x,z)-.3
    const path=t=>V(x+reach*(.55*sin(t*PI)-t*t)*cos(angle),base+h*(t+.23*sin(PI*t)),
      z+reach*(.55*sin(t*PI)-t*t)*sin(angle))
    sweep(shell,path,t=>rad*(1-t)**.82+.018,
      t=>pith.clone().lerp(bronze,smooth(.12,.76,t)).lerp(ivory,smooth(.58,.99,t)),
      21,12,0,(a,t)=>[cos(a)*(.89+.11*cos(4*a)),sin(a)*(.64+.13*sin(t*4))])
  }
  for(let i=0;i<18;i++){
    const a=i*tau/18,r=11.24+.17*sin(i*23)
    hook(r*cos(a),r*sin(a),1.15+.34*cos(i*3),.73,a,.42)
  }
  // Keep the sightline clear to the standing figure. Tall spurs live behind it.
  for(const side of [-1,1]){
    const off=side<0?0:3
    for(let i=0;i<4;i++){
      hook(side*(20.7+i*3.7),-12-i*3.8,10.7+4.1*sin(i*2+off),4.4,
        side<0?PI+.4:-.4,2.6+.21*i)
    }
    for(let i=0;i<5;i++){
      const x=side*(15.8+3.8*(i%3)+random(i+off)*1.3),z=-7.3+5.7*Math.floor(i/3)+sin(6*i+off)
      const h=3.5+3.38*random(i+9+off),r=.31*h
      const base=band(x,z)-.23
      function cell(u,v,extra=0){
        const a=u*tau+.51*v
        const k=r*(.004+pow(max(0,sin(v*PI)),.59))*(1.24-.43*v)+extra
        return V(x+.13*side*h*v+k*cos(a),base+h*v,z+k*sin(a))
      }
      egg.grid(22,15,(u,v)=>[cell(-u,v),bronze.clone().lerp(pith,.45+.35*cos(6*v)),u,v],true)
      for(let j=0;j<7;j++){
        sweep(folds,t=>cell(j/7,t,.025),t=>.027+.16*sin(PI*t),t=>purple.clone().lerp(red,t),14,6)
      }
    }
  }
  // Side banks are fused lobes, not a painted wall. Feeders follow the same
  // parametric surface as the membrane so both move together with the pulse.
  const tissue=layer(root,'brood membrane',{...wet,roughness:.39,clearcoat:.91,
    normalScale:new T.Vector2(.83,.83),emissive:0x681013,emissiveMap:maps.map})
  const lining=C(0x9c3443),blood=C(0x510e26),crease=C(0x280918)
  for(const d of [-1,1]){
    const shapes=[[13.5,1.79,1.8,3.32,3.35,3.1],[12,1.39,4.87,2.7,2.25,2.7],
      [14.1,4.12,-.61,2.63,3.67,2.3],[15.6,6.6,-3.42,2.42,3.45,2.8],
      [10.1,1.06,7.4,2.86,1.44,2.3],[7.45,.85,9.03,2.45,.92,1.81]]
    shapes.forEach(([x,y,z,w,h,depth],i)=>{
      const seed=1.38*i+2.46*d
      function body(u,v){
        const a=-tau*u+.61*sin(3*v+seed),b=PI*(v-.5)
        const seam=pow(.5+.5*sin(4*a+4*v+seed+.62*sin(7*v)),7)
        const r=cos(b)*(.99+.08*cos(a*3+seed)+.04*sin(8*a-5*v)-.12*seam)
        const point=V(d*(x+.18*h*sin(b)+.39*sin(seed))+w*r*cos(a),
          y+h*sin(b)*(.98+.074*cos(seed))+cos(b)*.23*sin(3*a+v*8),z+depth*r*sin(a))
        return [point,seam]
      }
      tissue.grid(34,20,(u,v)=>{
        const [p,seam]=body(u,v)
        const tint=blood.clone().lerp(lining,.37+.24*sin(3*tau*u+seed)+.19*cos(v*10))
        tint.lerp(crease,.49*seam+.32*(1-smooth(.15,.77,v)))
        return [p,tint,2*u+seed,v+seed*.39]
      },true)
      for(let j=0;j<5;j++){
        const path=t=>body(.52+j*.095+.021*sin(t*11+seed+j)+.012*sin(t*19+seed),.05+.88*t)[0]
        sweep(tissue,path,t=>.015+(.044+.038*random(j+i))*sin(PI*t),t=>crease.clone().lerp(marrow,t*.7),18,6,seed)
      }
    })
  }
  const bank=tissue.build()
  for(const b of [bed,folds,shell,veins,egg])b.build()
  return t=>{
    flow.offset.y=-.33*t
    const beat=.5+.5*sin(3.55*t)
    veins.mat.emissiveIntensity=.37+.38*beat
    egg.mat.emissiveIntensity=.17+.11*beat**3
    bank.scale.y=1+.017*sin(1.65*t)+.012*beat**3
    tissue.mat.emissiveIntensity=.07+.07*beat**3
  }
}

function temple(root,kits){
  const maps=kits ? kits.base('protoss') : createBaseTextures(false),flow=currentMap(false)
  const slate=layer(root,'star stone',{...maps,metalness:.46,roughness:.48},false)
  const ivory=layer(root,'porcelain',{...maps,roughness:.39,metalness:.24})
  const brass=layer(root,'chased gold',{...maps,roughness:.47,metalness:.79})
  const energy=layer(root,'resonance',{roughness:.24,emissive:0x37cbff,emissiveMap:flow},false)
  const blue=C(0x1a2e4b),deep=C(0x0c192d),gold=C(0xe6b56a),pale=C(0xffe0a0)
  const white=C(0xede4ca),edge=C(0x9d998e),aqua=C(0x56bac8)
  // Higher-order angular offsets make nested porcelain plates interlock. The
  // sharp inner and outer bevels keep the thin sheets legible at grazing angles.
  function course(batch,color,r0,h0,r1,h1,start=0,span=tau,twist=0){
    const n=max(3,Math.ceil(112*span/tau))
    batch.grid(n,1,(u,v)=>{
      const r=r0+(r1-r0)*v, a=start+span*u+twist*v
      const point=polar(r,a,h0+(h1-h0)*v)
      return batch===energy?[point,color,v,3*a/tau]:[point,color,point.x*.12,point.z*.12]
    },span===tau)
  }
  function arc(r0,r1,y,a,length,turn,light){
    const body=light?ivory:slate
    course(brass,gold,r0,y-.14,r0+.17,y,a,length,.013)
    course(body,light?white:blue,r0+.17,y,r1-.21,y,a+.013,length,turn)
    course(brass,pale,r1-.21,y,r1-.08,y-.072,a+turn+.013,length,.009)
    course(brass,gold,r1-.08,y-.072,r1,y-.22,a+turn+.022,length,.005)
  }
  slate.grid(14,8,(u,v)=>{
    const x=96*(2*u-1), z=65-96*v
    return [V(x,-.11,z),deep,x/7,z/7]
  })
  // The underlay sits immediately underneath the pressed top plates. Its
  // continuous sidewall gives the pad a solid contact with the nave floor.
  course(slate,blue,.001,.83,10.84,.83)
  course(brass,gold,10.84,.83,11.60,.45)
  course(slate,deep,11.6,.45,11.6,-.13)
  course(energy,aqua,11.61,.12,11.61,.23)
  course(slate,blue,.001,.88,3.15,.88)
  course(brass,pale,3.15,.88,3.4,.88)
  course(energy,aqua,3.43,.87,3.55,.87)
  for(let i=0;i<12;i++){
    const a=i*tau/12
    arc(3.64,7.56,.88,a+.012,tau/12-.024,.17,i%3===1)
    course(brass,gold,4.13,.897,7.29,.897,a+.105,.015,.119)
    course(energy,aqua,7.61,.88,7.82,.88,a+.036,tau/12-.064)
    arc(7.97,10.92,.88,a+.017,tau/12-.034,-.13,i%3!==0)
    course(brass,gold,8.33,.893,8.43,.893,a+.061,tau/12-.125)
    course(energy,aqua,9.14,.90,10.43,.90,a+.243,.056,-.066)
    course(energy,aqua,11.07,.746,11.34,.607,a+.031,tau/12-.062)
  }
  for(let k=0;k<3;k++){
    const r=12.12+k*5.88,n=16+4*k
    for(let i=0;i<n;i++){
      const a=i*tau/n
      arc(r,r+5.62,.073,a+.007,tau/n-.014,.067,(i+2*k)%5===0)
      course(energy,aqua,r+.28,.085,r+5.34,.085,a+.047,.009,.064)
    }
    course(brass,gold,r+5.64,.056,r+5.77,.056)
  }

  // A pair of swept rails defines the aisle, leaving a gap at the back of the
  // stage. Thin shards hang between them without any geometry above the hero.
  const shards=[]
  for(const d of [-1,1]){
    for(let j=0;j<3;j++){
      const path=t=>V(d*(14.4+j*3.82+(3.4+j)*sin(3*t+.5)-2.5*t),
        -.09+(7.4+j*2.45)*t*t,-2.6-13.1*t-2.01*j)
      const span=t=>.052+(1.63+j*.1)*sin(PI*pow(t,.84))
      const profile=(a,v)=>[.26*cos(a),sin(a)]
      sweep(ivory,path,span,t=>edge.clone().lerp(white,t),32,8,0,profile)
      sweep(brass,t=>path(t).add(V(0,.24*span(t),.05)),t=>.04+.22*span(t),()=>gold,32,8)
      sweep(energy,t=>path(t).add(V(0,.24*span(t)+.24,.13)),t=>.017+.064*span(t),()=>aqua,32,6)
    }
    for(let j=0;j<3;j++){
      const float=new T.Group()
      const size=[1.74,1.03,.74][j]
      float.position.set(d*(15.9+3.25*j),0,-8.5-3.4*j)
      float.rotation.z=d*(.16+j*.085)
      root.add(float)
      const shard=layer(float,'floating prism',{...maps,roughness:.29,metalness:.56,flatShading:true})
      const facet=layer(float,'prism core',{...maps,metalness:.31,roughness:.21,
        emissive:0x229dbb,emissiveIntensity:.72,flatShading:true})
      for(const [batch,w,h,c,z] of [[shard,1,2.6,gold,0],[facet,.66,1.88,aqua,.23]]){
        batch.grid(4,2,(u,v)=>{
          const r=.003+sin(PI*v), a=-u*tau
          return [V(w*cos(a)*r,h*(v*2-1),z+.58*w*sin(a)*r),c,u,v]
        })
        batch.build()
      }
      float.scale.setScalar(size)
      shards.push({float,y:6.85+1.51*j,phase:2.19*j+d*.82})
    }
  }
  for(const batch of [slate,ivory,brass,energy])batch.build()
  return (t,p)=>{
    flow.offset.y=-.37*t-.38*smooth(.22,.76,p)
    energy.mat.emissiveIntensity=1.16+.21*sin(1.53*t)+1.19*sin(p*PI)
    for(const {float,y,phase} of shards){
      float.position.y=y+.43*sin(1.16*t+phase)+.54*sin(p*PI)
      float.rotation.y=.33*sin(.65*t+phase)
    }
  }
}

export function createBases(scene,race,kits){
  const root=new T.Group()
  root.name=race+' command floor'
  const update=race==='zerg'?hive(root):race==='protoss'?temple(root,kits):()=>{}
  scene.add(root)
  update(0,1)
  return {root,update}
}
