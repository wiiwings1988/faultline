// Broken ground suspended beyond the flight lanes. The sites are supplied
// by the exterior's shared model library; only rock and particulates live here.
import * as T from 'three'
import {randomStream} from './workshop.mjs'

const {PI,cos,sin,max,pow}=Math
const tau=2*PI
const v=(x,y,z)=>new T.Vector3(x,y,z)
const c=(x,y,z)=>new T.Color(x,y,z)
const basis=v(-.55,.54,-.63).normalize()

// The same strata pass across the exposed cliffs and the larger chips. Local
// coordinates keep the flecks anchored when a raft slowly turns in the void.
function bedrock(rand) {
  const n=256, texture=new Uint8Array(n*n)
  const field=new Float32Array(n*n)
  for(let k=0;k<6;k++){
    const w=8<<k,mask=w-1
    const values=Float32Array.from({length:w*w},()=>rand()-.5)
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const a=x*w/n,b=y*w/n,i=Math.floor(a),j=Math.floor(b)
      const s=a-i,t=b-j,next=(i+1)&mask,row=((j+1)&mask)*w
      field[y*n+x]+=pow(.74,k)*((1-t)*(values[j*w+i]*(1-s)+values[j*w+next]*s)
        +t*(values[row+i]*(1-s)+values[row+next]*s))
    }
  }
  for(let i=0;i<texture.length;i++) texture[i]=T.MathUtils.clamp(122+field[i]*121,0,255)
  const map=new T.DataTexture(texture,n,n,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return new T.ShaderMaterial({
    vertexColors:true,uniforms:{grain:{value:map}},
    vertexShader:`
      varying vec3 p,lit;
      void main(){
        p=position;
        lit=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 p,lit;
      uniform sampler2D grain;
      void main(){
        vec2 q=vec2(p.x-.58*p.z+.18*p.y,p.y+.49*p.z);
        float vein=texture2D(grain,q*.35).r;
        float fine=texture2D(grain,1.54*q+vein*.04).r;
        float band=texture2D(grain,q*vec2(.057,1.34)+vein*.061).r;
        vec3 albedo=lit*(.34+.53*vein+.64*fine+.23*band);
        gl_FragColor=vec4(albedo,1.);
      }`
  })
}

// Each detached slab includes a fractured rim, displaced strata, tapering
// seams, spurs breaking off along strike, and a hot cut across its underside.
// They are accumulated in one geometry per site instead of a mesh per shard.
function ledge(g,rock,rand,spec) {
  const {r,depth,heat,light,lean}=spec
  const points=[],colors=[],n=33
  const pigment=c(.105,.137,.159), shadow=c(.101,.081,.105)
  const normal=v(), edge=v(), hue=c(), tint=c()
  function face(a,b,d,layer,glow=0) {
    normal.subVectors(b,a).cross(edge.subVectors(d,a)).normalize()
    const lightward=max(0,normal.dot(basis))
    const lip=pow(max(0,.46*normal.x+.71*normal.y-.52*normal.z),4)
    hue.copy(pigment).lerp(shadow,.62*rand())
      .multiplyScalar((.087+.55*lightward+.28*lip)*(.68+.45*rand())*layer)
    for(const q of [a,b,d]){
      points.push(q.x,q.y,q.z)
      const falloff=1/(1+q.distanceToSquared(light)*1.86)
      tint.copy(heat).multiplyScalar(glow+falloff*.66).add(hue)
      colors.push(tint.r,tint.g,tint.b)
    }
  }
  const rim=Array.from({length:n},(_,i)=>{
    const a=(i+.28*rand())*tau/n
    const length=(.87+.22*rand()+.106*sin(4*a+.329)+.064*sin(8*a+.13))*r
    return [length*sin(a),length*cos(a)*.824,rand()]
  })
  function layer(width,h,rough,twist,drift=0) {
    return rim.map(([x,z,k])=>{
      const m=width*(.941+rand()*.117)
      return v(m*(x+z*twist)+lean*h*depth*.34,
        -depth*(h+rough*(k*.65+rand()*.35-.48)),m*(z-x*twist)+drift*r)
    })
  }
  const levels=[
    layer(.061,1,.117,.37,-.137),layer(.341,.769,.284,-.121,-.086),
    layer(.692,.55,.329,.085,-.089),layer(.914,.275,.202,-.132),
    layer(.883,.188,.08,-.112),layer(1,.097,.089,.006),
    layer(.981,.026,.061,0),layer(.685,0,.008,.004)
  ]
  const top=v(0,.009,0), bottom=v(depth*.34*lean,-1.066*depth,-.137*r)
  const strata=[.32,.74,.96,.45,.81,1.36,.78]
  for(let i=0;i<n;i++){
    const j=(i+1)%n
    face(bottom,levels[0][j],levels[0][i],.26)
    for(let k=0;k<levels.length-1;k++){
      const a=levels[k], b=levels[k+1]
      const fracture=k===3&&i%9<5 ? .092*rand() : 0
      face(a[i],a[j],b[j],strata[k],fracture)
      face(b[j],b[i],a[i],strata[k],fracture*.28)
    }
    face(top,levels[7][i],levels[7][j],.82)
  }
  // Angular blocks of schist, some still attached and others suspended just
  // beyond the broken edge. A common shear gives the fracture a clear pull.
  function flake(x,y,z,size,h,lit) {
    const cap=[],heel=[]
    const s=5
    for(let j=0;j<s;j++){
      const a=j*tau/s, d=size*(.72+.42*rand())
      cap.push(v(x+d*cos(a),y+h*.16*rand(),z+d*.71*sin(a)))
      heel.push(v(x+d*.57*cos(a)+lean*.13*h,y-h*(.55+.24*rand()),z+d*.46*sin(a)))
    }
    const tip=v(x+lean*.29*h,y-h,z+.11*size), lid=v(x,y+h*.17,z)
    for(let j=0;j<s;j++){
      const k=(j+1)%s
      face(cap[j],cap[k],heel[k],.914)
      face(heel[k],heel[j],cap[j],.592)
      face(lid,cap[k],cap[j],1.51)
      face(tip,heel[j],heel[k],.68,j===2?lit:0)
    }
  }
  for(let i=0;i<n;i++){
    const q=levels[5][i]
    flake(q.x,q.y-.016,q.z,(.068+.117*rand())*r,depth*(.156+.624*rand()),i%5===0 ? .26 : 0)
  }
  for(let j=0;j<64;j++){
    const [x,z]=rim[j%n]
    const s=1.11+.603*rand(), size=(.01+.061*rand()**3)*r
    flake(x*s+lean*.43,-depth*(.28+.83*rand()),z*s,size,size*(1.04+2.1*rand()),j%9===0 ? .68 : 0)
  }
  // Slender exposed cracks follow the actual rim vertices. They are a seam
  // in the stone, not a transparent screen-space outline.
  for(let i=0;i<n;i++) {
    if(i%11===0||i%7===3)continue
    const j=(i+1)%n
    const a=levels[5][i],b=levels[5][j]
    const u=a.clone().lerp(levels[6][i],.022+.14*rand())
    const w=b.clone().lerp(levels[6][j],.045+.09*rand())
    const bright=i%3===0?1.92:.639
    const offset=q=>v(q.x*1.019,q.y,q.z*1.019)
    face(offset(a),offset(b),offset(w),.26,bright)
    face(offset(w),offset(u),offset(a),.26,bright)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const shell=new T.Mesh(geo,rock)
  g.add(shell)
}

// A decaying eccentric ring. Debris stays concentrated in broken arcs on
// either side, leaving most of the fissure's centre free of silhouettes.
function belt(root,rand) {
  const chips=new T.IcosahedronGeometry(1,0)
  const attr=chips.attributes.position
  for(let i=0;i<attr.count;i++){
    const x=attr.getX(i),y=attr.getY(i),z=attr.getZ(i)
    const k=.96+.27*sin(x*9.1+y*4.8+z*17.2)
    attr.setXYZ(i,k*x+.21*y,y*k,k*z+.11*x)
  }
  chips.computeVertexNormals()
  const material=new T.MeshStandardMaterial({
    color:0xffffff,metalness:.27,roughness:.85,flatShading:true,fog:false
  })
  const orbit=new T.Group()
  orbit.position.set(-1.23,-1.63,-48)
  orbit.rotation.z=.135
  root.add(orbit)
  const flecks=new T.InstancedMesh(chips,material,480)
  const dummy=new T.Object3D(), tint=new T.Color()
  const dust=[],rgb=[]
  // The two sides of the ring live at different depths, and always drift
  // together. Sparsity increases towards the inside, where the traffic is.
  for(let i=0;i<1860;i++){
    const a=tau*rand(),bias=cos(a),jitter=rand()+rand()+rand()-1.5
    const radius=23.73+1.36*sin(6*a)+jitter*3.115
    const x=radius*sin(a),y=6.52*bias+1.72*jitter+.49*sin(9*a),z=10.31*bias+rand()*2
    const fade=Math.min(1,.068+Math.abs(x)*.074)
    if(i<flecks.count){
      const r=fade*(.063+.53*rand()**6)
      dummy.position.set(x,y,z)
      dummy.rotation.set(a*7,6*rand(),6*rand())
      dummy.scale.set(1.172*r,r*(.36+.437*rand()),.61*r)
      dummy.updateMatrix()
      flecks.setMatrixAt(i,dummy.matrix)
      flecks.setColorAt(i,tint.set(0x68707c).multiplyScalar(.16+.535*rand()))
    }else{
      if(rand()>.93+.069*fade || sin(a*13)+2*rand()<.148)continue
      dust.push(x,y,z)
      tint.set(rand()<.28?0xffb35c:0x91e8e7).multiplyScalar(fade*(.063+.78*rand()**7))
      rgb.push(tint.r,tint.g,tint.b)
    }
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(dust,3))
  geom.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  const motes=new T.Points(geom,new T.PointsMaterial({
    size:.153,sizeAttenuation:true,vertexColors:true,transparent:true,
    blending:T.AdditiveBlending,opacity:.53,fog:false,depthWrite:false
  }))
  orbit.add(flecks,motes)

  // A second, nearer spill of crumbling rock. It precesses at a different rate.
  const spill=new T.InstancedMesh(chips,material,88)
  for(let i=0;i<spill.count;i++){
    const side=i%2===0?1:-1, x=side*(11.44+rand()*12.81)
    const y=(i%3===0?1:-1)*(4.5+rand()*4.82)+.34*sin(i)
    const size=.104+.86*rand()**5
    const z=-28.69-3.72*rand()
    // Thin the near stream across the three sightlines. Preserve small
    // foreground flecks so the intervening space retains visible parallax.
    const px=x/(6.82-z),py=(y-.6)/(6.82-z)
    const clear=Math.min(Math.hypot(px+.309,py+.102),Math.hypot(px-.353,py+.103),
      Math.hypot(px+.458,py-.076))
    const s=size*T.MathUtils.smoothstep(clear,.061,.14)+.024
    dummy.position.set(x,y,z)
    dummy.rotation.set(rand()*6,rand()*6,rand()*6)
    dummy.scale.set(1.19*s,.57*s,.692*s)
    dummy.updateMatrix()
    spill.setMatrixAt(i,dummy.matrix)
    spill.setColorAt(i,tint.set(0x5c6a76).multiplyScalar(.313+.34*rand()))
  }
  root.add(spill)
  return t=>{
    orbit.rotation.set(.041*sin(t*.063),.064*sin(t*.048),.135+.078*cos(.059*t))
    spill.position.y=.516*cos(.167*t)
    spill.position.x=.953*sin(.091*t)
  }
}

// Small clusters of embers escape from the sheared side. Their flares remain
// depth-tested in the shared exterior, even when a ship passes between windows.
function cinders(g,spec,rand,clock) {
  const {r,heat,light,depth,lean}=spec
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1))
  const source=[],drift=[]
  function spark(x,y,z,radius,burn,speed) {
    source.push(x,y,z,radius)
    drift.push(rand()*tau,burn,speed,rand())
  }
  // The fire itself is low enough to frame the model rather than obscure it.
  spark(light.x,light.y,light.z,2.47,.244,0)
  spark(light.x,light.y,light.z,.819,.668,0)
  spark(light.x,light.y,light.z,.192,3.2,0)
  for(let i=0;i<14;i++){
    const a=rand()*tau,d=.55*rand()
    spark(light.x+cos(a)*d,.027+.24*rand(),light.z+sin(a)*d,.041+rand()*.143,.81+rand(),0)
  }
  for(let i=0;i<28;i++) {
    const a=rand()*tau, d=r*(.96+.46*rand())
    spark(d*sin(a),-(.13+.79*rand())*depth,.71*d*cos(a),.054+.19*rand(),.37+rand(),.081+rand()*.078)
  }
  for(let i=0;i<15;i++) spark(light.x+.28*(rand()-.5),light.y,light.z,.058+.05*rand(),1.53,.25+rand()*.42)
  geo.setAttribute('originSize',new T.InstancedBufferAttribute(new Float32Array(source),4))
  geo.setAttribute('cycle',new T.InstancedBufferAttribute(new Float32Array(drift),4))
  geo.instanceCount=source.length/4
  const sparkVolume=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{clock,heat:{value:heat},lean:{value:lean}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec4 originSize,cycle;
      uniform float clock,lean;
      varying vec2 coords;
      varying float intensity;
      void main(){
        vec3 p=originSize.xyz;
        float a=cycle.x;
        float pulse=.83+.108*sin(clock*3.9+a)+.11*sin(clock*6.57+a*5.);
        intensity=cycle.y*pulse;
        if(cycle.z>0.){
          float f=fract(cycle.z*clock+a);
          vec3 shift=cycle.z<.2?vec3(lean*1.27,-1.49,.37):vec3(-lean*.21,.963,.05);
          p+=f*shift*(.69+cycle.w);
          p.x+=.147*sin(a+f*6.3)*f;
          intensity*=sin(f*3.14159);
        }
        vec4 eye=modelViewMatrix*vec4(p,1.);
        eye.xy+=position.xy*originSize.w*pulse;
        coords=position.xy;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform vec3 heat;
      varying vec2 coords;
      varying float intensity;
      void main(){
        float d=dot(coords,coords);
        float falloff=exp(-17.*d)+1.08*exp(-82.*d);
        gl_FragColor=vec4(heat*intensity*falloff,1.);
      }`
  }))
  sparkVolume.frustumCulled=false
  sparkVolume.renderOrder=3
  g.add(sparkVolume)
}

export function addFragments(kit,place) {
  const root=new T.Group()
  root.name='Adrift • fragments of three worlds'
  kit.stage.add(root)
  const rand=randomStream(251127),clock={value:0}
  const rock=bedrock(rand)
  const turn=belt(root,rand)
  const rafts=[
    {id:'ntav',clip:'Stand Work 1',size:5.64,anchor:v(-11.93,-5.42,-31.92),
      r:4.25,depth:4.47,tilt:[.256,.203,-.164],lean:-1,
      heat:c(1.73,.517,.119),light:v(.915,.283,2.282)},
    {id:'nexus',clip:'Stand Work',size:5.78,anchor:v(15.86,-5.94,-38.13),
      r:4.56,depth:4.19,tilt:[.37,-.262,.263],lean:1,
      heat:c(.103,.783,1.62),light:v(-1.74,.306,2.298)},
    {id:'hatchery',clip:'Stand',size:5.37,anchor:v(-26.56,2.75,-51.17),
      r:3.86,depth:3.48,tilt:[.462,.477,.457],lean:1,
      heat:c(1.09,.191,.419),light:v(-1.23,.258,2.121)}
  ].map((spec,i)=>{
    const raft=new T.Group()
    raft.name='Shelf • '+spec.id
    root.add(raft)
    ledge(raft,rock,rand,spec)
    const model=kit.collection.has(spec.id) ? place(raft,spec.id,spec.size,spec.clip,{base:true}) : null
    if(model)model.rotation.y=[.164,-.362,.186][i]
    cinders(raft,spec,rand,clock)
    if(i===0) {
      // A vein of minerals on the same slab as the old inn hints at the two
      // worlds crossing. The mineral field is the existing project model.
      const ore=place(raft,'mineral_field',1.32,'Stand',{base:true})
      ore.position.set(-2.466,-.075,1.194)
      ore.rotation.y=.707
    }
    if(i===1) {
      const spire=place(raft,'pylon',1.838,'Stand',{base:true})
      spire.position.set(2.789,-.063,.962)
      spire.rotation.y=.317
    }
    const [pitch,yaw,roll]=spec.tilt
    return t=>{
      const k=.139*t+2.74*i
      raft.position.copy(spec.anchor)
      raft.position.x+=.31*sin(k*.728)
      raft.position.y+=.25*cos(k)
      raft.position.z+=.373*sin(k*.83)
      raft.rotation.set(pitch+.033*sin(k*1.16),yaw+.07*sin(k*.82),roll+.056*cos(k*.91))
    }
  })
  function update(t) {
    clock.value=t
    turn(t)
    for(const drift of rafts)drift(t)
  }
  update(0)
  return update
}
