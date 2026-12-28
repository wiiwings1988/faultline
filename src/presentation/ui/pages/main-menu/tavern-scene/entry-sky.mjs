// A separate slice of the same physical star field seen out of the gallery.
// Positions below are world positions; the door, roof and their lights still
// share the hall's depth buffer. The entrance clock owns every update.
import * as T from 'three'
import {box,disk,mesh,randomStream,lightPaint} from './workshop.mjs'
import {group} from './hall.mjs'
import {riftSky} from './rift-sky.mjs'

const {PI,cos,sin}=Math
const tau=PI*2

// A sphere and a separately inclined annulus, not a second background pass.
// Both use the same noise atlas as the rift seen through the inn's windows.
function ringWorld(parent,fields){
  const orbit=group(parent,8.6,33.7,-77)
  const skin=new T.ShaderMaterial({
    uniforms:{fields},
    vertexShader:`
      varying vec3 unit,world,n;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        world=p.xyz;unit=normalize(position);n=normalize(mat3(modelMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D fields;
      varying vec3 unit,world,n;
      void main(){
        vec3 v=normalize(cameraPosition-world);
        vec3 f=normalize(n);
        vec2 uv=vec2(atan(unit.x,unit.z),asin(clamp(unit.y,-1.,1.)))*vec2(.31831,.617);
        vec3 plates=texture2D(fields,uv*.45).xyz-.5;
        vec4 cells=texture2D(fields,uv*2.+plates.xy*.055);
        vec4 filaments=texture2D(fields,uv*6.+.17*cells.xy);
        float rim=1.-max(0.,dot(v,f));
        vec3 light=normalize(vec3(.91,.32,-.39));
        float day=dot(f,light);
        float weather=smoothstep(.484,.78,cells.b*.7+filaments.b*.3+plates.r*.43);
        float cities=smoothstep(.68,.88,filaments.g)*pow(cells.a,3.)*(1.-weather);
        vec3 rgb=vec3(.008,.012,.052)+vec3(.019,.021,.059)*(1.+plates.g*2.);
        rgb+=vec3(.15,.11,.42)*weather*(.3+max(0.,day));
        rgb+=vec3(2.1,.68,.18)*cities;
        float dusk=smoothstep(.03,.63,day)*(1.-smoothstep(.44,.93,rim));
        rgb+=vec3(1.59,.45,.205)*dusk*(.23+plates.b*.37+weather*.86+filaments.b*.28);
        rgb+=vec3(.29,.38,1.14)*(pow(rim,2.9)*.89+pow(rim,9.)*1.74)
          *(.21+.91*smoothstep(-.67,.4,day));
        gl_FragColor=vec4(rgb,1.);
      }`
  })
  const globe=new T.Mesh(new T.SphereGeometry(13.9,84,56),skin)
  orbit.add(globe)
  const dust=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 st; void main(){st=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 st;
      void main(){
        float a=(length(st)-16.)/16.;
        float gaps=1.-smoothstep(.022,.032,abs(a-.404));
        float line=pow(.5+.5*cos(a*173.),3.);
        float band=mix(.18,.68,smoothstep(.12,.42,a))+.16*sin(32.*a)+.28*line;
        float fade=smoothstep(0.,.10,a)*(1.-smoothstep(.77,1.,a));
        vec3 c=mix(vec3(.175,.053,.237),vec3(1.05,.329,.23),.49+.39*cos(a*22.));
        gl_FragColor=vec4(c,fade*clamp(band,0.,.75)*(1.-gaps));
      }`
  })
  const rings=new T.Mesh(new T.RingGeometry(16,32,200,4),dust)
  rings.rotation.set(1.985,-.095,.421,'ZXY')
  rings.renderOrder=-4
  orbit.add(rings)
  return t=>{globe.rotation.y=.0091*t;globe.rotation.z=.184}
}

function skyVault(parent){
  const sky=group(parent,0,2.85,30)
  const drift=riftSky(sky)
  const field=sky.getObjectByName('Confluence')
  field.material.depthWrite=false
  // The original sky cap supplies both the volume coordinates and noise
  // octaves. Shape the two fissures to leave a dark area behind each pilot.
  field.material.vertexShader=field.material.vertexShader.replace('world=p.xyz;','world=position;')
  field.material.fragmentShader=`
    varying vec3 world;
    uniform float clock;
    uniform sampler2D fields;
    vec3 cloud(vec2 uv){return texture2D(fields,uv).xyz-.5;}
    void main(){
      vec2 p=world.xy/max(.01,-world.z);
      float t=clock*.003;
      vec3 a=cloud(p*.71+vec2(.094+t,.814));
      vec3 b=cloud(p*2.11+vec2(.562,.44-t)+a.xy*.092);
      vec3 c=cloud(p*6.35+vec2(.73,.56)+b.xy*.054);
      vec3 d=cloud(p*18.+vec2(.3+t,.17)+c.xy*.095);
      float n=a.z+.435*b.z+.22*c.z+.093*d.z;
      float fold=a.x*.072+b.y*.033+c.x*.012+d.x*.004;
      float seam=p.y-.251+.585*p.x+fold;
      float cut=abs(seam)-.008-.005*sin(p.x*26.+a.x*15.);
      float strength=exp(-11.*abs(p.x+.167))*smoothstep(.245,.308,p.y);
      float horizon=p.y-.131-.125*abs(p.x)+fold;
      float gas=smoothstep(-.13,.30,n+.135*sin(13.*p.x+a.y*3.));
      float clouds=exp(-18.*abs(horizon))*(.19+gas*gas*.98);
      float glow=exp(-26.*abs(cut))*strength;
      vec3 base=vec3(.004,.006,.028)+vec3(.025,.051,.157)*(.48+n);
      vec3 nebula=mix(vec3(.11,.237,.66),vec3(.65,.101,.567),smoothstep(-.4,.41,b.y+a.x));
      vec3 rgb=base+nebula*clouds*.78;
      rgb+=vec3(.065,.029,.18)*gas*exp(-9.*abs(p.y-.335+fold));
      rgb+=vec3(.11,.37,1.05)*exp(-12.*abs(horizon+.043))*(.15+.33*gas);
      vec2 pocket=(p-vec2(-.44,.31))*vec2(4.6,10.);
      rgb=mix(rgb,base+.024*nebula,.89*exp(-dot(pocket,pocket)));
      rgb+=vec3(.79,.105,1.52)*glow*(.37+gas);
      rgb+=vec3(2.21,.55,1.91)*exp(-233.*abs(cut))*strength*(.24+gas*1.35);
      rgb+=vec3(2.89,1.38,2.76)*exp(-944.*abs(cut))*strength;
      rgb=mix(rgb,base*.37,(1.-smoothstep(-.009,-.001,cut))*min(1.,strength*3.));
      // Cool layers of mist sit below the inn's hanging rock foundation.
      float shelf=smoothstep(.435,.627,abs(p.x))*(1.-smoothstep(.018,.187,p.y+fold));
      float wisps=smoothstep(-.28,.42,n+fold*3.7+.091*cos(42.*p.y+29.*fold));
      vec3 mist=mix(vec3(.043,.061,.216),vec3(.617,.579,1.322),wisps);
      rgb=mix(rgb,mist*(.64+.34*cos(13.*p.y+fold*3.)),shelf);
      float dust=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      gl_FragColor=vec4(max(vec3(0.),rgb*(.966+.068*dust)),1.);
    }`
  // The shattered satellite belongs in the room's side views. Its original
  // foreground position would overlap the wing and its ice wake.
  for(const node of sky.children){
    if(node.isGroup||node.name==='Shadowed horizon')node.visible=false
    if(node.isPoints)node.material.vertexShader=node.material.vertexShader.replace('width*1.74','width*2.68')
  }
  const revolve=ringWorld(parent,field.material.uniforms.fields)
  return t=>{drift(t);revolve(t)}
}

// Suspended abbey on a split shelf. The arch is actually open and the
// needle spires can clear the parapet independently as the shelf tilts.
function ruins(kit,parent){
  const rand=randomStream(97143)
  const basalt=kit.stone(0x403065).clone(),trim=kit.metal(0x8365a9),rune=lightPaint(0xff8d66,3.1)
  basalt.emissive.setRGB(.019,.008,.049)
  basalt.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float edge=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
      outgoingLight+=vec3(.161,.062,.46)*edge;
      #include <opaque_fragment>`)
  }
  const island=group(parent,39.1,20.87,-48)
  const rock=new T.DodecahedronGeometry(1,0)
  for(let i=0;i<18;i++){
    const x=(rand()-.5)*10.4,r=.6+rand()*.74
    const shard=mesh(island,rock,basalt,x,-1.07-rand()*.63,rand()*1.6-.8)
    shard.scale.set(1.6*r,(1.7+rand()*1.63)*r,r)
    shard.rotation.z=(rand()-.5)*.48
  }
  for(const [x,h,r] of [[-4.51,1.25,.41],[-.42,3.09,.37],[.61,3.98,.83],[1.85,4.53,.66],[3.44,3.38,.58],[4.32,2.04,.52]]){
    const spire=group(island,x,0,rand()*.87)
    disk(spire,basalt,0,h*.5,0,r,h,r*.72,8)
    for(const y of [.19,h*.61,h-.16])disk(spire,trim,0,y,0,r*1.14,.172,r*1.1,8)
    disk(spire,trim,0,h*1.23,0,r*1.14,h*.5,.004,8)
    for(let j=0;j<6;j++){
      const slit=group(spire,0,0,0,tau*j/6)
      box(slit,rune,0,h*.73,.817*r,.086,.374,.059)
    }
  }
  const arch=mesh(island,new T.TorusGeometry(1.63,.291,8,24,PI),basalt,-2.46,.792,.498)
  arch.scale.y=1.13
  for(let j=0;j<22;j++) {
    const x=(rand()-.5)*10,h=.63+rand()**2*3.2
    disk(island,basalt,x,-1.71-h*.46,(rand()-.5)*1.25,.014,h,.13+rand()*.43,5)
      .rotation.z=rand()*.23-.117
  }
  kit.batch(island)
  island.traverse(o=>{o.castShadow=o.receiveShadow=false})
  const gravel=new T.InstancedMesh(rock,basalt,70)
  const temp=new T.Object3D()
  for(let i=0;i<gravel.count;i++){
    const d=65+rand()*27,side=i%3?1:-1
    const x=side>0?.391+rand()*.245:-.093-rand()*.165
    const s=.043+rand()**4*.434
    temp.position.set(x*d,2.85+d*((side>0?.211+.20*(x-.52):.251-.585*x)+.042*(rand()-.5)),30-d)
    temp.scale.set(s*1.97,s*(.67+rand()),s*.82)
    temp.rotation.set(rand()*.6,rand()*.9,(side>0?.37:-.45)+rand()*.41)
    temp.updateMatrix()
    gravel.setMatrixAt(i,temp.matrix)
  }
  parent.add(gravel)
  return t=>{
    island.position.y=20.87+.435*sin(t*.248)
    island.rotation.set(-.083,.189+.072*sin(.11*t),.101+.037*cos(t*.203))
    gravel.rotation.y=.013*sin(t*.111)
  }
}

function exhaust(parent,length,radius) {
  // Taper both colour and cross-section along the local rearward axis.
  const plume=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false,
    vertexShader:`varying float along;void main(){along=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float along;
      void main(){float f=pow(max(0.,1.-along),2.);
        gl_FragColor=vec4(mix(vec3(.011,.17,1.68),vec3(.013,1.52,4.23),f),f*.79);}`
  })
  const cone=mesh(parent,new T.CylinderGeometry(.004,radius,length,10,1,true),plume,0,0,-length*.5)
  cone.rotation.x=-PI*.5
  return cone
}

// The shared room lights are aimed at the timber, leaving underside flight
// surfaces black. Give only these cloned materials a second source: warm
// reflected light from the planet and a grazing, blue-white sky reflection.
function flightFinish(root,ice) {
  root.traverse(o=>{
    if(!o.isMesh||!o.visible||o.material.transparent)return
    const coat=o.material=o.material.clone()
    coat.metalness=ice?.32:.43
    coat.roughness=.47
    coat.emissiveIntensity=ice?1.86:1.15
    coat.customProgramCacheKey=()=>ice?'entry-ice':'entry-gold'
    coat.onBeforeCompile=shader=>{
      const light=ice?`
        vec3 shell=mix(vec3(.027,.153,.343),vec3(.481,.808,1.28),albedo);
        outgoingLight=outgoingLight*.67+shell*(.16+key*.81)+vec3(.16,.65,1.49)*edge;
        outgoingLight+=vec3(.51,.84,1.48)*shine;
      `:`
        vec3 alloy=mix(vec3(.04,.009,.004),vec3(.98,.424,.077),albedo*albedo);
        outgoingLight=outgoingLight*vec3(.32,.25,.21)+alloy*(.12+.54*key)+vec3(.59,.22,.052)*edge;
        outgoingLight+=vec3(.85,.55,.25)*shine;
      `
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        {
          vec3 N=normalize(normal);
          vec3 V=normalize(vViewPosition);
          vec3 L=normalize(vec3(-.42,.68,.73));
          float key=max(0.,dot(L,N));
          float albedo=clamp(sqrt(max(0.,dot(diffuseColor.rgb,vec3(.4,.5,.1))))*1.67,0.,1.);
          float edge=pow(1.-clamp(abs(dot(N,V)),0.,1.),2.75);
          float shine=pow(max(0.,dot(N,normalize(V+L))),18.);
          ${light}
        }
        #include <opaque_fragment>`)
    }
  })
}

// Ice filaments follow the last tail joint in world space. Narrow curved
// sections taper toward the distant end and pass behind foreground stone.
function iceWake(wing,parent){
  const tail=wing.getObjectByName('tail_06_bind_jnt')
  if(!tail)return ()=>{}
  const attach=group(parent,0,0,0)
  const ribbons=[]
  for(let j=0;j<4;j++){
    const geo=new T.PlaneGeometry(1,1,36,1)
    const mat=new T.ShaderMaterial({
      side:T.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 st;void main(){
        float fade=pow(1.-st.x,1.7)*smoothstep(0.,.06,st.x);
        float a=abs(2.*st.y-1.);
        vec3 rgb=vec3(.026,.236,.798)*(1.-a)+vec3(.45,.88,1.52)*pow(1.-a,8.);
        gl_FragColor=vec4(rgb,.51*fade);
      }`
    })
    const band=new T.Mesh(geo,mat)
    band.frustumCulled=false
    attach.add(band)
    ribbons.push(geo.attributes.position)
  }
  return t=>{
    tail.getWorldPosition(attach.position)
    parent.worldToLocal(attach.position)
    ribbons.forEach((pos,j)=>{
      for(let i=0;i<=36;i++){
        const u=i/36
        const phase=t*1.66-u*8-j*.52
        const h=u*(1.17*sin(phase)+.264*cos(phase*2+j)-.66)
        const w=(j?.14:.54)*(.39+u)
        for(let k=0;k<2;k++)pos.setXYZ(i+37*k,-9.57*u,h+(k?1:-1)*w,-1.42*u+j*.03)
      }
      pos.needsUpdate=true
    })
  }
}

// Steer the shoulders into a glide while retaining the rig's elbow, wrist
// and finger movement. The trailing digit determines the bank of the wing
// about the long digit. Aiming just the tip can leave a membrane edge-on.
function glidingPose(wing){
  const from=new T.Vector3(),to=new T.Vector3(),back=new T.Vector3()
  const sideAxis=new T.Vector3(),up=new T.Vector3(),inverse=new T.Matrix4()
  const frame=new T.Matrix4(),pivot=new T.Quaternion(),bank=new T.Quaternion()
  function orientation(target,forward,trail){
    forward.normalize()
    up.crossVectors(forward,trail).normalize()
    sideAxis.crossVectors(up,forward)
    return target.setFromRotationMatrix(frame.makeBasis(forward,sideAxis,up))
  }
  const joints=[]
  for(const side of ['L','R']){
    const arm=wing.getObjectByName(side+'_wing_01_bind_jnt')
    const tip=wing.getObjectByName(side+'_wing_B_04_bind_jnt')
    const trail=wing.getObjectByName(side+'_wing_D_03_bind_jnt')
    if(arm&&tip&&trail)joints.push({arm,tip,trail})
  }
  const shoulders=joints.map(()=>new T.Vector3())
  return t=>{
    if(joints.length!==2)return
    joints.forEach(({arm},i)=>arm.getWorldPosition(shoulders[i]))
    for(const [i,{arm,tip,trail}] of joints.entries()){
      const near=shoulders[i].z>shoulders[1-i].z
      inverse.copy(arm.parent.matrixWorld).invert()
      tip.getWorldPosition(from).applyMatrix4(inverse).sub(arm.position)
      trail.getWorldPosition(back).applyMatrix4(inverse).sub(arm.position)
      orientation(pivot,from,back)
      const beat=.069*sin(t*2.48)
      to.set(near?-.96:-.74,(near?.268:.616)+beat,near?.38:-.77).transformDirection(inverse)
      back.set(-.71,-.79,near?.15:-.12).transformDirection(inverse)
      orientation(bank,to,back)
      arm.quaternion.premultiply(bank.multiply(pivot.invert()))
    }
  }
}

// PLACEHOLDER_WC3 / PLACEHOLDER_SC2. Use only the local animated rigs.
function airTraffic(kit,parent,files){
  const routes=[]
  const canUse=(key,clip)=>files.get(key)?.animations.some(c=>c.name===clip)
  if(canUse('ufro','Walk 1')){
    const wing=kit.collection.place(parent,'ufro',12.63,'Walk 1',{phase:.13,rate:.79})
    flightFinish(wing,true)
    const wake=iceWake(wing,parent),glide=glidingPose(wing)
    routes.push(t=>{
      const x=T.MathUtils.euclideanModulo(44.84+1.69*t,126)-63
      const d=43+2.48*sin(.349*t)
      wing.position.set(x,2.85+.302*d+.22*sin(2.17*t),30-d)
      wing.rotation.set(-.132+.078*cos(2.17*t),1.77+.085*sin(.461*t),-.12+.085*sin(1.17*t),'YXZ')
      glide(t)
      wake(t)
    })
  }
  if(canUse('phoenix','Walk')){
    for(const [offset,depth,speed,size,rise] of [[17.79,53,2.63,7.47,.312],[33.5,64,2.47,5.08,.352],[23.7,81,2.1,3.04,.262]]){
      const craft=kit.collection.place(parent,'phoenix',size,'Walk',{phase:rise})
      flightFinish(craft,false)
      const engine=group(craft,0,0,-craft.userData.fit[2]*.313)
      const length=size*1.12
      const plume=exhaust(engine,length,size*.022)
      kit.glow(engine,0,0,0,size*.36,0x259aff,.57)
      kit.glow(engine,0,0,0,size*.125,0x63faff,.97)
      routes.push(t=>{
        const x=offset+86-T.MathUtils.euclideanModulo(t*speed+86,172)
        const d=depth+1.26*sin(.52*t+offset)
        craft.position.set(x,2.85+rise*d+.34*sin(.82*t+offset),30-d)
        craft.rotation.set(.078+.043*sin(.84*t+offset),-1.61+.097*sin(.46*t+offset),-.4+.108*cos(.71*t+offset),'YXZ')
        plume.scale.y=.96+.085*sin(12*t+offset)
        plume.position.z=-length*.5*plume.scale.y
      })
    }
  }
  return t=>{for(const move of routes)move(t)}
}

export function buildEntrySky(kit,parent,{files}){
  const root=group(parent,0,0,0)
  root.name='Entrance • astral crossing'
  const sky=skyVault(root),drift=ruins(kit,root),fly=airTraffic(kit,root,files)
  let arrival
  return {update(time){
    arrival??=time
    const t=time-arrival
    sky(t)
    drift(t)
    fly(t)
  }}
}
