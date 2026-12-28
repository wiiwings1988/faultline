import * as T from 'three'
import {randomStream} from './workshop.mjs'

// Periodic density, wisps, granular ridges and filament noise. The expensive
// octaves are shared by all port cameras and the unobstructed exterior view.
function makeFields(random) {
  const n=512
  const fields=new Uint8Array(n*n*4)
  const m=new Float32Array(n*n)
  for(let oct=0;oct<7;oct++){
    const count=8<<oct, mask=count-1, scale=count/n
    const grid=Float32Array.from({length:count*count},()=>random()-.5)
    for(let y=0;y<n;y++){
      const j=Math.floor(y*scale), a=j*count, b=((j+1)&mask)*count
      let v=y*scale-j
      v*=v*(3-2*v)
      for(let x=0;x<n;x++){
        const i=Math.floor(x*scale), k=(i+1)&mask, p=y*n+x
        let u=x*scale-i
        u*=u*(3-2*u)
        const f=(1-v)*((1-u)*grid[a+i]+u*grid[a+k])+v*((1-u)*grid[b+i]+u*grid[b+k])
        m[p]+=f*(.61**oct)
        if(oct===1 || oct===3 || oct===6) {
          const channel=oct===1?0:oct===3?1:2
          fields[p*4+channel]=Math.max(0,Math.min(255,128+179*m[p]))
        }
        if(oct===6)fields[p*4+3]=128+f*254
      }
    }
  }
  const tex=new T.DataTexture(fields,n,n)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

const projection=`
  varying vec3 world;
  void main(){
    vec4 p=modelMatrix*vec4(position,1.);
    world=p.xyz;
    gl_Position=projectionMatrix*viewMatrix*p;
  }
`
const common=`
  uniform float clock;
  uniform sampler2D fields;
  varying vec3 world;
  vec4 flow(vec2 uv){ return texture2D(fields,uv)-.5; }
  float grain(){
    return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  }
`

// Two intersecting emission fronts. Warp their dust lanes independently;
// the sharp threads catch light on the outside of a dark central fissure.
const storm=common+`
  void main() {
    vec2 p=world.xy/(-world.z);
    float t=clock*.0019;
    float x=p.x-.012;
    float spine=.105+.305*x-.26*x*x+.028*sin(x*10.);
    vec2 q=vec2(x,p.y-spine);
    vec2 a=vec2(flow(q*.47+vec2(.215,.664+t)).y,flow(q*.52+vec2(.657+t,.43)).y);
    vec2 bend=q+vec2(.054,.109)*a;
    vec4 veil=flow(bend*vec2(.91,1.87)+vec2(.37-t,.235));
    vec4 wake=flow(bend*vec2(2.82,4.1)+.112*veil.xy+vec2(.6,.963+t));
    vec4 thread=flow(bend*vec2(6.3,11.6)+.07*wake.xy);
    float grainy=veil.z+.47*wake.z+.18*thread.z;
    float edge=bend.y+.054*veil.z+.014*wake.z+.0036*thread.z;
    float gap=.006+.013*smoothstep(-.3,.38,grainy+.35*x);
    float radial=abs(edge)-gap;
    float hot=smoothstep(-.155,.16,x-.094*grainy+.054*sign(edge));
    float envelope=exp(-2.85*abs(x));
    float core=exp(-36.*abs(radial))*envelope;
    float wisp=exp(-143.*abs(radial))*envelope;
    float ridge=exp(-376.*abs(radial+.0023*thread.y));
    float darkLane=smoothstep(-.011,.001,radial);
    float torn=smoothstep(-.225,.263,grainy+.12*sin(27.*bend.y+1.2*veil.x));
    float cloud=exp(-9.9*abs(radial))*torn*torn*envelope;
    float plume=exp(-17.*abs(q.y-.102-.145*veil.y-.057*wake.z))*smoothstep(-.1,.47,a.x+thread.z*.1);
    vec3 teal=vec3(.076,.5,.547);
    vec3 amber=vec3(.93,.347,.085);
    vec3 light=mix(teal,amber,hot);
    vec3 dust=mix(vec3(.035,.13,.176),vec3(.237,.101,.046),hot);
    vec3 base=vec3(.0019,.004,.009)+vec3(.003,.011,.018)*(.63+.72*a.x);
    vec3 c=base+dust*(.048+.11*grainy+.47*plume);
    c+=light*cloud*.96;
    c+=light*core*(.065+.673*torn);
    c+=mix(light,vec3(1.24,1.25,1.06),.274)*wisp*(.11+1.61*torn*torn);
    c+=mix(light,vec3(1.4,1.36,1.08),.54)*ridge*envelope*(.10+1.35*torn*torn);
    c=mix(base*1.3,c,darkLane);
    // Waves of light travel over the broken edges, never through the void.
    float wave=.5+.5*sin(24.*x-clock*.49+6.*a.x);
    c+=light*pow(wave,5.)*wisp*(.25+.48*torn);
    float flare=length((p-vec2(.021,.115))*vec2(.78,1.27));
    c+=vec3(1.24,.808,.43)*(.142*exp(-19.*flare)+.87*exp(-153.*flare));
    c+=vec3(.107,.229,.252)*exp(-13.*abs(p.y+.061))*exp(-5.5*abs(p.x+.354))*(.68+.37*veil.z);
    c*=1.+(grain()-.5)*.075;
    gl_FragColor=vec4(c,1.);
  }
`

// Project the actual tangent of a sphere 236 units across. Only the visible
// upper cap needs shading. The near edge remains clear of the flight lanes.
const horizon=common+`
  void main(){
    vec3 v=normalize(world-cameraPosition);
    vec3 centre=vec3(-52.,-133.,-134.);
    vec3 to=centre-cameraPosition;
    float along=dot(v,to);
    vec3 perp=along*v-to;
    float limb=length(perp)-118.;
    if(limb>18.)discard;
    float sun=exp(-.038*abs(world.x+27.));
    vec3 air=mix(vec3(.044,.284,.415),vec3(.814,.719,.392),sun*sun);
    float h=abs(limb);
    vec3 scattering=air*(.18*exp(-h*.143)+1.22*exp(-h*.807)+2.62*exp(-h*4.19));
    if(limb>0.) {
      float alpha=min(1.,exp(-limb*.32)*.38);
      gl_FragColor=vec4(scattering/max(alpha,.00001),alpha);
      return;
    }
    vec3 n=(perp-v*sqrt(max(0.,118.*118.-dot(perp,perp))))/118.;
    vec2 uv=vec2(atan(n.x,n.z)*.72,asin(clamp(n.y,-1.,1.))*2.16)+vec2(clock*.0006,.14);
    vec4 land=flow(uv*.87);
    vec4 swirls=flow(uv*vec2(2.18,3.06)+land.xy*.168);
    vec4 cumulus=flow(uv*5.6+swirls.xy*.087+vec2(clock*.0018,0.));
    vec4 detail=flow(uv*18.4+.113*cumulus.xy);
    float continents=smoothstep(-.045,.069,land.z+.28*swirls.z+.055*detail.y);
    float clouds=smoothstep(-.105,.319,swirls.z+.37*cumulus.z+.19*detail.z);
    float scatter=exp(-h*.079);
    vec3 sea=mix(vec3(.002,.009,.023),vec3(.007,.047,.068),smoothstep(-.43,.26,land.z));
    vec3 earth=mix(sea,vec3(.044,.047,.045)*(1.+.84*swirls.y),continents);
    vec3 c=mix(earth,vec3(.185,.215,.214),clouds*clouds)*(.22+scatter*(.84+.46*sun));
    float city=pow(max(0.,detail.w+.5),8.)*smoothstep(.05,.39,cumulus.y)*(1.-clouds)*continents;
    c+=vec3(.99,.426,.119)*city*.71;
    c+=vec3(.013,.086,.109)*scatter+scattering;
    c*=1.+(grain()-.5)*.07;
    gl_FragColor=vec4(c,1.);
  }
`

// A curved backdrop stays inside the camera's far clip when looking through
// an off-axis window. Every direction in this sector still has Z < -60.
function cap(radius,below=false) {
  const g=new T.PlaneGeometry(3.76,below?1.46:2.68,40,24)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i)-(below ? .582 : 0)
    const d=radius/Math.hypot(x,y,1)
    p.setXYZ(i,x*d,y*d,-d)
  }
  return g
}

function stars(scene,random,clock){
  const pos=[],rgb=[],size=[]
  const colors=[0xfbffd9,0x7bcfde,0xf8bf85,0xe6f6ff].map(v=>new T.Color(v))
  for(let i=0;i<14800;i++){
    const band=i%3===0
    const x=(random()-.5)*(band?2.46:3.51)
    const y=band ? .125+.274*x-.208*x*x+.244*(random()+random()-1) : (random()-.5)*2.15
    const d=Math.max(60.5,(153+random()*16)/Math.hypot(1,x,y))
    pos.push(x*d,y*d,-d)
    const power=random()**9
    colors[i%4].clone().multiplyScalar(.043+power*1.56).toArray(rgb,rgb.length)
    size.push(.58+power*.71+random()**36*1.86)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('tint',new T.Float32BufferAttribute(rgb,3))
  g.setAttribute('width',new T.Float32BufferAttribute(size,1))
  const mat=new T.ShaderMaterial({
    uniforms:{clock},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 tint;
      attribute float width;
      uniform float clock;
      varying vec3 c;
      void main() {
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=max(1.,width*1.74);
        c=tint*(.84+.16*sin(clock*.816+position.y*18.28));
      }`,
    fragmentShader:`
      varying vec3 c;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(c,exp(-4.1*dot(p,p)));
      }`
  })
  const points=new T.Points(g,mat)
  points.renderOrder=-9
  scene.add(points)
}

// A parted basalt satellite, with exposed incandescent rock below three
// irregular plates. Ejecta are actual instanced, tumbling shards.
function shatteredMoon(scene,random,uniforms) {
  const root=new T.Group()
  root.position.set(36.4,6.43,-96.5)
  root.rotation.z=.391
  scene.add(root)
  const moon=new T.IcosahedronGeometry(6.42,15)
  const p=moon.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const r=1+.018*Math.sin(x*2.6+y*2.1)*Math.cos(z*2.4)
    p.setXYZ(i,x*r,y*r,z*r)
  }
  const rock=new T.ShaderMaterial({
    vertexShader:`
      varying vec3 local,n,world;
      void main(){
        local=position;
        n=normalize(mat3(modelMatrix)*normal);
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    uniforms,
    fragmentShader:common+`
      varying vec3 local,n;
      void main(){
        vec3 unit=normalize(local);
        vec2 st=unit.xy*.95+unit.z*.196;
        vec4 f=flow(st*.61);
        vec4 d=flow(st*2.087);
        vec4 a=flow(st*9.8);
        float cut=unit.x+.21*unit.y+.32*f.z+.091*d.z;
        float fault=unit.y-.18-.49*unit.x+.25*d.y+.078*a.y;
        float crack=min(abs(cut)-.041,max(abs(fault)-.028,-cut));
        if(crack<0.)discard;
        vec3 l=normalize(vec3(-.83,.376,-.21));
        vec3 view=normalize(cameraPosition-world);
        vec3 face=normalize(n+vec3(d.z,f.y,a.y)*.37);
        float day=max(0.,dot(l,face));
        float rim=pow(1.-clamp(dot(view,normalize(n)),0.,1.),3.1);
        vec3 stone=vec3(.28,.20,.153)*(1.+.68*f.z+.43*d.z+.44*a.y);
        vec3 c=stone*(.018+day*1.48)+vec3(.003,.008,.019);
        c+=rim*(vec3(.04,.114,.132)+day*vec3(2.47,1.38,.58));
        c+=vec3(1.,.224,.032)*exp(-37.*crack)*(.33+.41*d.z);
        gl_FragColor=vec4(c,1.);
      }`
  })
  root.add(new T.Mesh(moon,rock))
  const molten=new T.MeshBasicMaterial({color:new T.Color(2.41,.43,.046),fog:false})
  root.add(new T.Mesh(new T.IcosahedronGeometry(5.96,5),molten))
  const chips=new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshStandardMaterial({
    color:0x675449,metalness:.134,roughness:.89,fog:false
  }),148)
  const tr=new T.Object3D()
  for(let i=0;i<chips.count;i++){
    const x=(random()-.5)*39
    const y=.014*x*x-.058*x+(random()-.5)*3.42
    const r=(.046+random()**5*.632)*Math.min(1,16/(Math.abs(x)+.01))
    tr.position.set(x,y,(random()>.5?1:-1)*(7.73+random()*3.36))
    tr.rotation.set(random()*6.28,random()*6.28,random()*6.28)
    tr.scale.set(r*1.38,r*.85,r*.67)
    tr.updateMatrix()
    chips.setMatrixAt(i,tr.matrix)
  }
  root.add(chips)
  return t=>{
    root.rotation.z=.391+.031*Math.sin(.033*t)
    chips.rotation.x=.092*Math.sin(.117*t)
    molten.color.r=2.34+.32*Math.sin(.713*t)
  }
}

function meteors(scene) {
  const streaks=[]
  for(const [x,y,z,len,duration,period,phase] of [
    [-8,31,-89,10,1.76,12.31,.58],[52,23,-111,14,2.08,17.32,6.1],
    [-31,22,-81,6,1.18,11.88,4.58],[61,17,-99,7.6,1.53,17.32,6.51]
  ]){
    const mat=new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      uniforms:{power:{value:0}},
      vertexShader:`varying vec2 st; void main(){st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`
        uniform float power;
        varying vec2 st;
        void main(){
          float v=abs(st.y-.5);
          float tail=exp(-v*31.)*(1.-st.x)*(1.-st.x);
          float head=exp(-st.x*92.-v*8.);
          gl_FragColor=vec4(vec3(.56,1.18,1.3)*tail+vec3(3.7,2.48,1.34)*head,power);
        }`
    })
    const strip=new T.Mesh(new T.PlaneGeometry(len,.86),mat)
    strip.rotation.z=.48
    strip.renderOrder=-3
    scene.add(strip)
    streaks.push(t=>{
      const age=((t+phase)%period)/duration
      strip.visible=age<1
      if(!strip.visible)return
      strip.position.set(x-54*age,y-28.1*age,z)
      mat.uniforms.power.value=1.24*Math.sin(Math.PI*age)
    })
  }
  return t=>{for(const tick of streaks)tick(t)}
}

export function riftSky(scene) {
  const stream=randomStream(801213)
  const clock={value:0},uniforms={clock,fields:{value:makeFields(stream)}}
  const field=new T.Mesh(cap(185),new T.ShaderMaterial({
    uniforms,vertexShader:projection,fragmentShader:storm
  }))
  field.name='Confluence'
  field.renderOrder=-12
  scene.add(field)
  stars(scene,stream,clock)
  const planet=new T.Mesh(cap(151,true),new T.ShaderMaterial({
    uniforms,vertexShader:projection,fragmentShader:horizon,transparent:true,depthWrite:false
  }))
  planet.name='Shadowed horizon'
  planet.renderOrder=-7
  scene.add(planet)
  const rock=shatteredMoon(scene,stream,uniforms),fire=meteors(scene)
  return t=>{clock.value=t;rock(t);fire(t)}
}
