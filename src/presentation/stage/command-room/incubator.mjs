import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, varying, positionLocal, positionView, normalView,
  float, vec3, vec4, mix, smoothstep, clamp,
  abs as tslAbs, sin as tslSin, pow as tslPow, max as tslMax, dot, normalize,
} from 'three/tsl'

const {sin,cos,abs,PI,exp,max,min,pow}=Math
const tau=2*PI
const V=(x,y,z)=>new T.Vector3(x,y,z), C=h=>new T.Color(h)
const hash=i=>T.MathUtils.euclideanModulo(43758.54*sin(i*23.78+4.73),1)
const step=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)
const line=(...v)=>{
  const curve=new T.CatmullRomCurve3(v.map(p=>V(...p)))
  return t=>curve.getPoint(t)
}
const dark=C(0x251327),shell=C(0x533058),scute=C(0x8b4e63),horn=C(0xbf7860)
const flesh=C(0x612338),artery=C(0x922d35),silhouette=C(0x33101b)

// Adjacent ribs share a material and a single indexed draw. Carry a normal
// along each centerline to prevent sudden twists as a tendril turns upward.
class Ribs {
  xyz=[];uv=[];rgb=[];faces=[];seams=[]
  grid(w,h,fn){
    for(let j=0;j<=h;j++){
      const start=this.xyz.length/3
      for(let i=0;i<=w;i++){
        const [q,c,s,t]=fn(i/w,j/h)
        this.xyz.push(q.x,q.y,q.z);this.uv.push(s,t);this.rgb.push(c.r,c.g,c.b)
        const n=start+i
        if(i&&j)this.faces.push(n-w-2,n-w-1,n-1,n-1,n-w-1,n)
      }
      this.seams.push([start,start+w])
    }
  }
  add(path,width,shade,steps=18,sides=7,ridge=0,flat=1,phase=0){
    let x=V(0,0,1)
    const axis=[]
    for(let i=0;i<=steps;i++){
      const v=i/steps
      const n=path(min(1,v+.001)).sub(path(max(0,v-.001))).normalize()
      if(abs(x.dot(n))>.993)x=abs(n.x)<.8?V(1,0,0):V(0,1,0)
      x=x.clone().addScaledVector(n,-x.dot(n)).normalize()
      axis.push([path(v),x,n.clone().cross(x),width(v),shade(v)])
    }
    this.grid(sides,steps,(u,v)=>{
      const [q,x,y,r,c]=axis[Math.round(steps*v)]
      const a=u*tau,k=r*(1+ridge*cos(3*a+3*v))
      const pt=q.clone().addScaledVector(x,k*cos(a)*flat).addScaledVector(y,k*sin(a))
      return [pt,c,u,v+phase]
    })
  }
  geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.faces);g.computeVertexNormals()
    const n=g.attributes.normal,x=V(),y=V()
    for(const [i,j] of this.seams){
      x.fromBufferAttribute(n,i).add(y.fromBufferAttribute(n,j)).normalize()
      n.setXYZ(i,x.x,x.y,x.z);n.setXYZ(j,x.x,x.y,x.z)
    }
    return g
  }
}
function put(parent,shape,mat,shadow=false){
  const o=new T.Mesh(shape instanceof Ribs?shape.geometry():shape,mat)
  o.castShadow=shadow;o.receiveShadow=true
  parent.add(o)
  return o
}
function enamel(){
  const n=192,fibers=new Uint8Array(4*n*n),pulse=new Uint8Array(4*n)
  for(let j=0;j<n;j++){
    const t=j/n, y=t*tau
    const light=.025+.81*exp(-158*(t-.37)**2)+.4*exp(-333*(t-.565)**2)
    pulse.set([255*light,255*light,255*light,255],4*j)
    for(let i=0;i<n;i++){
      const x=tau*i/n
      const f=sin(x*5+sin(4*y+x))+cos(3*y-x)+.27*cos(15*x+5*y)
      const rib=pow(.5+.5*sin(14*x+3*y+f*1.4),5)
      const stain=.72+.061*f+.087*hash(j*n+i)+.052*rib
      fibers.set([249*stain,225*stain,255*stain,255],4*(j*n+i))
    }
  }
  const map=new T.DataTexture(fibers,n,n), wave=new T.DataTexture(pulse,1,n)
  for(const tex of [map,wave]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter
    tex.generateMipmaps=true;tex.needsUpdate=true
  }
  const plate=new T.MeshPhysicalMaterial({vertexColors:true,map,bumpMap:map,bumpScale:.14,metalness:0,roughness:.41,
    roughnessMap:map,clearcoat:.6,clearcoatRoughness:.2})
  const cord=new T.MeshPhysicalMaterial({vertexColors:true,map,roughness:.31,clearcoat:.88,clearcoatRoughness:.13,
    metalness:0,emissiveMap:wave,emissive:0xab2a13})
  return {plate,cord,wave,map}
}

// Loops taper into a stalk at each end, with a compressed back and a slightly
// bent axis. The vein paths and the cradle are sampled from this same surface.
function sac(a,v,extra=0){
  const h=2*v-1
  const r=.11+2.66*pow(max(0,sin(PI*v)),.48)*(1-.16*h)*(1+.045*sin(3*a+4*v)+.022*cos(7*a-3*v))
  return V((r+extra)*sin(a)+.35*sin(4.9*v),h*5.17,(.79*r+extra)*cos(a)+.32*h)
}
function casing(){
  const skin=new Ribs(),frame=new Ribs(),nerves=new Ribs()
  skin.grid(48,32,(u,v)=>[sac(tau*u,v),horn,u,v])
  for(const d of [-1,1]){
    const edge=t=>d===1?t:1-t
    for(let i=0;i<7;i++){
      const a=(i+.5)*tau/7,scale=.19+.25*hash(i+d*4)
      const branch=t=>sac(a+.31*d*sin(PI*t),edge(t*scale),.17-.15*t)
      frame.add(branch,t=>.018+.39*pow(1-t,.72)*(1+.21*sin(t*PI*2)),
        t=>dark.clone().lerp(scute,t),15,8,.21,.76)
    }
    for(let j=0;j<6;j++){
      const seed=hash(8*d+j), start=(j+.33+.4*seed)*tau/6
      const span=.32+.35*seed
      const angle=t=>start+d*.49*sin(3.7*t+seed)+.058*cos(15*t+j)
      const branch=t=>sac(angle(t),edge(.025+span*t),.052)
      nerves.add(branch,t=>.009+.113*(1-t)**1.23,t=>flesh.clone().lerp(artery,t),21,6,0,1,seed)
      for(let k=0;k<3;k++){
        const offset=.21+k*.215
        const twig=t=>sac(angle(offset+t*.125)+(k%2?1:-1)*(.38*t+.04*sin(9*t)),
          edge(.025+span*(offset+t*.29)),.034)
        nerves.add(twig,t=>.003+.055*(1-t),()=>flesh,8,4,0,1,offset+seed)
      }
    }
  }
  return {skin:skin.geometry(),frame:frame.geometry(),nerves:nerves.geometry()}
}

// A curled arthropod, lit through the rear wall. Silhouette, folded forelimbs,
// shell segments and tail are real surfaces behind the front membrane.
function larva(){
  const b=new Ribs()
  const color=t=>silhouette.clone().lerp(flesh,.19*pow(sin(PI*t),4))
  const spine=line([.81,1.32,.06],[.08,1.91,.13],[-1.06,1.55,.06],[-1.46,.19,-.2],
    [-.93,-1.47,-.31],[.29,-2.41,-.12],[1.25,-1.79,.17],[.88,-.95,.26],[.17,-1.23,.38])
  b.add(spine,t=>.025+(.59+.32*sin(PI*t))*pow(1-t,.82)*(1+.087*cos(75*t)),color,72,10)
  b.add(line([.07,1.91,0],[.73,1.69,.05],[1.15,1.13,.19],[.92,.54,.21]),
    t=>.079+.72*pow(sin(t*PI),.61),color,16,9,.11)
  for(let i=0;i<6;i++){
    const u=.06+.068*i,q=spine(u)
    b.add(t=>q.clone().add(V(-(.51+.47*u)*t,1.22*t-.39*t*t,.06)),
      t=>.014+.29*(1-t),color,8,6)
  }
  for(const d of [-1,1]){
    b.add(line([.8,1.97,.1],[.55+d*.31,2.63,.06],[.24+d*.64,3.11,.04],[-.24+d*.74,3.23,.12]),
      t=>.012+.094*(1-t),color,10,5)
    b.add(line([-.82,.99,d*.3],[-.17,.22,d*.83],[.91,-.24,d*.73],[.23,-.83,d*.44]),
      t=>.014+.17*(1-t)+.084*sin(PI*t),color,14,6)
    for(let j=0;j<3;j++){
      const a=spine(.29+j*.059)
      b.add(t=>a.clone().add(V(t*.84-d*.13,.44*t-.26*sin(t*PI),d*(.42+.21*sin(PI*t)))),
        t=>.016+.119*(1-t),color,7,5)
    }
  }
  return b.geometry()
}

function amber(back,shared,beat){
  // A warm opaque far wall supplies the backlight. The view-dependent near
  // surface only becomes milky at grazing angles, retaining the embryo outline.
  const vPt = varying(positionLocal, 'vAmbPt')
  const vEyeDir = varying(positionView.negate(), 'vAmbEye')
  const vShellN = varying(normalView, 'vAmbN')
  const clock = shared.time
  const charge = shared.drive
  const mat = new MeshBasicNodeMaterial({
    side: back ? T.BackSide : T.FrontSide,
    transparent: !back,
    depthWrite: back,
    toneMapped: false,
  })
  const out = Fn(() => {
    const eye = normalize(vEyeDir)
    const n0 = normalize(vShellN)
    const edge = float(1.0).sub(tslAbs(dot(n0, eye)))
    const band = tslSin(dot(vPt, vec3(5.3, 1.4, 1.7)).add(clock.mul(0.33)).add(tslSin(vPt.y.mul(2.94).add(vPt.z.mul(3.5))).mul(1.9)))
    const fold = tslSin(vPt.x.mul(10.0).add(vPt.y.mul(3.8)).add(clock.mul(0.25)).add(band.mul(0.8)))
    const honey = clamp(float(0.57).add(band.mul(0.18)).add(fold.mul(0.08)).add(beat.mul(0.084)).add(charge.mul(0.09)), 0.05, 1.0)
    const wick = float(1.0).sub(smoothstep(0.56, 1.0, tslAbs(vPt.y.mul(0.194))))
    const ochre = vec3(0.58, 0.055, 0.004)
    const sunshine = vec3(1.8, 0.75, 0.105)
    if (back) {
      const col = mix(ochre, sunshine, honey.mul(wick))
        .mul(float(0.39).add(beat.mul(0.09)).add(charge.mul(0.16)).add(band.mul(0.08)))
      return vec4(col, 1.0)
    }
    const n = normalize(n0.add(vec3(fold, band.mul(0.71), 0.0).mul(0.038)))
    const shine = tslPow(tslMax(0.0, dot(n, normalize(eye.add(vec3(-0.56, 0.73, 0.28))))), 65.0)
    const glint = tslPow(tslMax(0.0, dot(n, normalize(eye.add(vec3(0.96, 0.16, -0.22))))), 96.0)
    const fiber = tslPow(tslMax(0.0, fold), 9.0)
    const film = mix(ochre, vec3(1.13, 0.42, 0.074), float(0.15).add(edge.mul(0.83)).add(band.mul(0.09)))
      .add(vec3(0.77, 0.22, 0.012).mul(fiber.mul(0.28).add(edge.mul(0.31))))
      .add(vec3(1.37, 0.98, 0.66).mul(shine))
      .add(vec3(0.58, 0.44, 0.47).mul(glint))
    const a = float(0.16).add(band.mul(0.056)).add(fiber.mul(0.09)).add(edge.mul(0.51)).add(float(1.0).sub(wick).mul(0.26))
    return vec4(film, clamp(a.add(shine.mul(0.47)).add(glint.mul(0.45)), 0.08, 0.95))
  })()
  mat.colorNode = out.rgb
  if (!back) mat.opacityNode = out.a
  return mat
}

// Flexible cages grow from the floor and lock into the roof. Teeth along the
// outside of each arch overlap like scales. Only the tips move near the viewer.
function vault(root,finish,pods){
  const plates=new Ribs(),feeders=new Ribs(),claws=[]
  const bone=t=>shell.clone().lerp(scute,.37+.29*sin(3.4*t)).lerp(horn,step(t,.59,1))
  for(const d of [-1,1]){
    for(let j=0;j<3;j++){
      const z=-10.6-j*5.4,b=5.83*j
      const rib=line([d*(14+b),-.8,z+4],[d*(17.5+b),5,z+1],[d*(18.6+b),16,z],
        [d*(15.94+b),23,z-2],[d*(12+b),29,z],[d*(6+b),34,z+3],[d*(3+b),45,z+2])
      const r=t=>(1.34+.63*cos(t*tau))*(1+.118*sin(t*37+j))
      plates.add(rib,r,t=>dark.clone().lerp(shell,.62+.27*sin(24*t)),58,12,.14)
      for(let k=0;k<8;k++){
        const a=.012+.102*k
        const plate=t=>{
          const q=rib(a+t*.15)
          return q.add(V(d*(1.4*sin(t*PI)-2.13*t*t),t*1.8,1.12))
        }
        plates.add(plate,t=>r(a)*(.11+1.16*pow(1-t,.69)),bone,17,9,.17,.9)
      }
      for(let k=0;k<3;k++){
        const branch=t=>rib(t).add(V(d*(k-1)*.56,0,r(t)*1.03+.21*sin(11*t+k)))
        feeders.add(branch,t=>.19+.046*cos(38*t),()=>flesh,57,6,0,1,.31*k+.15*j)
      }
    }
    // A pair of sharply curved, ribbed near-field hooks, never crossing
    // the central ten-unit lane occupied by the selected creature.
    const joint=new T.Group()
    joint.position.set(d*15,-.64,5.4)
    root.add(joint)
    const sections=new Ribs(),lines=new Ribs()
    for(let i=0;i<3;i++){
      const h=[9.9,6.2,12.3][i]+d*.77
      const claw=t=>V(d*(2.05*i+1.61*sin(PI*t)-3.19*t*t),h*(t+.16*sin(PI*t)),1.1*t-1.47*i)
      const thickness=t=>.023+1.24*(1-t)**.67*(1+.16*sin(t*21))
      sections.add(claw,thickness,bone,32,12,.22)
      lines.add(t=>claw(t).add(V(-.52*d*thickness(t),0,thickness(t)*.74)),
        t=>.18*(1-t)+.02,()=>marrowTint,27,6,.08,1,i*.4)
    }
    put(joint,sections,finish.plate,true)
    put(joint,lines,finish.cord)
    claws.push({joint,d})
  }
  // Bridge the small swaying distance at each pole with overlapping sheaths.
  for(const [x,y,z,scale,roll] of pods){
    const d=Math.sign(x)
    for(const pole of [-1,1]){
      const end=V(x-pole*4.4*scale*sin(roll),y+pole*4.79*scale,z)
      const connection=line(end.toArray(),[end.x+d*1.46*scale,end.y+pole*1.37*scale,z-.55],
        [x+d*3.42,y+pole*6.5*scale,z-1.18],[x+d*3.7,pole>0?37:-1.37,z-2.35])
      const girth=t=>scale*(.49+.22*cos(11*t)+t*.5)
      plates.add(connection,girth,t=>dark.clone().lerp(scute,.41+.24*cos(19*t)),22,8,.16)
      feeders.add(t=>connection(t).add(V(.14*sin(t*13),0,girth(t))),t=>.12*scale,()=>artery,25,5,0,1,y*.17)
    }
  }
  put(root,plates,finish.plate,true)
  put(root,feeders,finish.cord)
  return (t,drive)=>{
    for(const {joint,d} of claws){
      joint.rotation.z=d*(.047*sin(1.76*t+d)+.079*drive)
      joint.rotation.x=.035*cos(2.1*t+.35*d)
    }
  }
}
const marrowTint=C(0xa34b37)

function motes(root){
  const count=94,positions=new T.BufferAttribute(new Float32Array(3*count),3)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',positions)
  const dots=new Uint8Array(32*32*4)
  for(let k=0;k<1024;k++){
    const r=max(0,1-Math.hypot((k%32)-15.5,Math.floor(k/32)-15.5)/15.5)
    dots.set([255,209,121,255*r*r],4*k)
  }
  const map=new T.DataTexture(dots,32,32)
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true
  const mat=new T.PointsMaterial({size:.45,color:0xffcc7c,map,blending:T.AdditiveBlending,
    transparent:true,depthWrite:false})
  const spores=new T.Points(geo,mat)
  spores.frustumCulled=false;spores.renderOrder=5;root.add(spores)
  return (t,drive)=>{
    for(let j=0;j<count;j++){
      const y=(hash(j+4)*31+t*(.65+.51*hash(j+23)))%31
      const x=(j%2?-1:1)*(10.7+hash(j)*7.4)+.62*sin(y*1.18+j)
      positions.setXYZ(j,x,y-.82,-10+hash(j*3)*17+1.47*cos(t+y))
    }
    positions.needsUpdate=true
    mat.opacity=.73+.24*drive
  }
}

export function createIncubator(root){
  const mount=new T.Group()
  mount.name='Brood chamber • gestation'
  root.add(mount)
  const shapes=casing(),fetus=larva(),finish=enamel()
  const suspended=new T.MeshBasicMaterial({vertexColors:true})
  const shared={time:uniform(0),drive:uniform(0)}
  // x, y, z, relative scale and cant. Stagger tiers to break mirror symmetry.
  const pods=[[-13.3,10.1,-8.3,1.04,.15],[13.4,12.7,-9.2,1.13,-.14],
    [14.1,4.4,-5.1,.54,.18],[-14.38,19.94,-11.5,.61,-.21],
    [-22.47,13.16,-14.21,.88,.25],[22.66,16.28,-15.3,.76,-.37]]
  const moveRibs=vault(mount,finish,pods),floatSpores=motes(mount)
  const eggs=pods.map(([x,y,z,r,roll],i)=>{
    const holder=new T.Group(),beat=uniform(0)
    holder.position.set(x,y,z);holder.rotation.z=roll;mount.add(holder)
    put(holder,shapes.skin,amber(true,shared,beat))
    put(holder,shapes.skin,amber(false,shared,beat)).renderOrder=3
    put(holder,shapes.frame,finish.plate,true)
    put(holder,shapes.nerves,finish.cord)
    const baby=put(holder,fetus,suspended)
    const light=i<2?new T.PointLight(0xff8d31,16,10.8,1.68):null
    if(light){light.position.z=1.54;holder.add(light)}
    return (t,drive)=>{
      const phase=t*(1.43+.083*i)+i*2.31,breath=sin(phase)
      const throb=pow(.5+.5*sin(phase*2.13),5)
      const contraction=pow(.5+.5*cos(phase*.68+.53),12)
      beat.value=.42*breath+.67*throb
      const swell=.031*breath+.017*throb+.025*drive
      holder.scale.set(r*(1+swell),r*(1-.36*swell),r*(1+.88*swell))
      holder.rotation.z=roll+.027*cos(phase*.73)
      holder.position.y=y+.097*breath
      baby.position.set(.104*sin(phase*.74),.18*sin(phase*.96)+.16*contraction,.08*sin(phase))
      baby.rotation.set(.095*sin(phase), (i%2?PI:0)+.17*cos(phase*.8),
        .097*breath+.18*contraction*sin(phase*4)+.072*drive)
      if(light)light.intensity=13+3.1*breath+4*throb+4.1*drive
    }
  })
  return (t,p=1,activity=0)=>{
    const drive=.58*activity+.42*sin(PI*p)
    shared.time.value=t;shared.drive.value=drive
    finish.wave.offset.y=-.34*t+.083*sin(2*t)
    finish.cord.emissiveIntensity=.75+.64*drive+.12*sin(3.1*t)
    moveRibs(t,drive);floatSpores(t,drive)
    for(const animate of eggs)animate(t,drive)
  }
}
