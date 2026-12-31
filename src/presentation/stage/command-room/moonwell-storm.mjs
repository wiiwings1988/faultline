// Wind moves the cloud cover, loose leaves and ground mist towards the
// right. Geometry in front of the storm occludes every layer.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {float,length,mix,positionLocal,smoothstep,texture,uniform,vec2,vec3} from 'three/tsl'
import {radiance} from './moonwell-fire.mjs'
import {moonGust,windTravel} from './moonwell-wind.mjs'

const {sin,cos,floor,PI}=Math
const rand=i=>T.MathUtils.euclideanModulo(3452.135*sin(i*189.7+13),1)
const {lerp}=T.MathUtils

// Periodic fractal density. Use the same field at different depths and
// velocities, with a separate static sample for the lunar maria.
function clouds(){
  const n=384,pixels=new Uint8Array(n*n*4)
  const values=Float32Array.from({length:256*256},(_,i)=>rand(i+52))
  function layer(u,v,f){
    const x=u*f,y=v*f,i=floor(x),j=floor(y)
    const s=(x-i)**2*(3-2*(x-i)),t=(y-j)**2*(3-2*(y-j))
    const a=i%f,b=(i+1)%f,c=256*(j%f),d=256*((j+1)%f)
    return lerp(lerp(values[c+a],values[c+b],s),lerp(values[d+a],values[d+b],s),t)
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=i/n,v=j/n
    let value=0,weight=.49
    for(let f=4;f<=256;f*=2){
      value+=weight*layer(u,v,f)
      weight*=.52
    }
    const a=4*(j*n+i)
    pixels[a]=pixels[a+1]=pixels[a+2]=Math.min(255,value*255)
    pixels[a+3]=255
  }
  const map=new T.DataTexture(pixels,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  return map
}

function moonlight(scene,noise,time,flash){
  const sky=new MeshBasicNodeMaterial({fog:false,depthWrite:false})
  const p=positionLocal.xy
  const sample=st=>texture(noise,st).r
  const r=length(p.sub(vec2(-1,18.4))).div(15.6)
  const halo=float(1).div(r.pow2().mul(1.68).add(.34))
  const height=smoothstep(-16,47,p.y)
  const far=sample(p.mul(vec2(.008,.016)).sub(vec2(time.mul(.009),0)))
  const near=sample(p.mul(vec2(.015,.032)).add(far.mul(.23)).sub(vec2(time.mul(.029),time.mul(.003))))
  const fringe=sample(p.mul(vec2(.038,.064)).sub(vec2(time.mul(.051),0)))
  const storm=far.mul(.49).add(near.mul(.37)).add(fringe.mul(.14))
  const cover=smoothstep(.36,.73,storm)
  const skyColor=mix(vec3(.022,.087,.095),vec3(.017,.009,.057),height)
  const aura=vec3(.17,.36,.51).mul(halo)
  const moon=sample(p.mul(.037).add(sample(p.mul(.015)).mul(.16)))
  const disc=vec3(.62,.86,1).mul(moon.mul(.6).add(.68)).add(halo.mul(.24))
  const clear=mix(disc,skyColor.add(aura),smoothstep(.987,1.01,r))
  const shade=mix(vec3(.093,.145,.225),vec3(.01,.012,.043),cover)
  const silver=vec3(.38,.61,.78).mul(halo).mul(float(1).sub(cover))
  const clouds=shade.add(silver).add(vec3(.28,.45,.45).mul(flash).mul(storm))
  sky.colorNode=mix(clear,clouds,cover.mul(mix(float(.58),float(.98),smoothstep(.6,1.42,r))))
    .add(vec3(.018,.081,.036).mul(float(1).sub(height)).mul(fringe))
  const sheet=new T.Mesh(new T.PlaneGeometry(246,138),sky)
  sheet.position.set(0,17,-103)
  sheet.renderOrder=-5
  scene.add(sheet)
}

function lightning(scene,side){
  const mat=new T.MeshBasicMaterial({color:0xb3eaff,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  const root=new T.Group()
  root.position.set(side*21,46,-62)
  scene.add(root)
  function channel(p,count,width,seed,slope){
    const path=[p.clone()]
    for(let i=1;i<count;i++){
      p=p.clone().add(new T.Vector3(slope+3.5*(rand(i+seed)-.5),-1.25-.83*rand(i+seed+7),rand(i*81)-.5))
      path.push(p)
    }
    const curve=new T.CatmullRomCurve3(path,false,'catmullrom',.11)
    root.add(new T.Mesh(new T.TubeGeometry(curve,count*3,width,4),mat))
    return path
  }
  const path=channel(new T.Vector3(),23,.061,side*94,-side*.26)
  for(const i of [6,10,15])channel(path[i],8,.024,side*81+i,side*(i===10?-1.3:.81))
  return value=>{
    root.visible=value>.035
    mat.opacity=value
  }
}

function windfall(scene){
  const g=new T.OctahedronGeometry(1,0).scale(.095,.36,.049)
  const leaves=new T.InstancedMesh(g,new T.MeshStandardMaterial({color:0x9386b6,roughness:.77}),94)
  const sparks=new T.InstancedMesh(new T.IcosahedronGeometry(.048,0),
    new T.MeshBasicMaterial({color:0xb6ff79}),148)
  const cloud=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    color:0x76de9c,map:radiance(),transparent:true,depthWrite:false,opacity:.21,
    blending:T.AdditiveBlending,
  }),62)
  const obj=new T.Object3D()
  for(const mesh of [leaves,sparks,cloud]){
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
  }
  const seeds=Array.from({length:sparks.count},(_,i)=>[rand(i+2),rand(i+219),rand(i+451),rand(i+652)])
  return (t,wind)=>{
    for(const mesh of [leaves,sparks,cloud]){
      for(let i=0;i<mesh.count;i++){
        const [a,b,c,d]=seeds[i],u=a+wind*(.024+.047*c)
        const life=u-floor(u),size=sin(PI*life)
        if(mesh===leaves){
          obj.position.set(64*life-32,9+30*b-12*life+2*sin(4*u+t),-39+45*d)
          obj.scale.setScalar((.45+.62*b)*size)
          obj.rotation.set(t*2.4+i,1.65*t+i,1.25+.86*sin(2.1*t+i))
        }else if(mesh===cloud){
          obj.position.set(55*life-27.5,1.7+4.2*b+sin(t*.64+i),-29+37*d)
          obj.scale.set((13+16*c)*size,(2.7+6*b)*size,1)
          obj.rotation.set(0,0,.26*sin(t*.34+i))
        }else{
          obj.position.set(-23+life*46,1.5+16*b+2*sin(u*8+i),-18+28*d)
          obj.scale.setScalar(size*(.64+.54*cos(t*3+i)))
          obj.rotation.set(0,0,0)
        }
        obj.updateMatrix()
        mesh.setMatrixAt(i,obj.matrix)
      }
      mesh.instanceMatrix.needsUpdate=true
    }
  }
}

export function moonStorm(scene,resources){
  const noise=clouds()
  resources.owned.add(noise)
  scene.background=new T.Color(0x121225)
  scene.fog=new T.Fog(0x374654,97,161)
  const time=uniform(0),flash=uniform(0)
  moonlight(scene,noise,time,flash)
  const strikes=[lightning(scene,-1),lightning(scene,1)]
  const skyLight=new T.DirectionalLight(0x9cdfff,0)
  scene.add(skyLight)
  const particles=windfall(scene)
  return {noise,time,update(t){
    // Integrate the changing speed so moving particles never snap back.
    const wind=windTravel(t)
    const gust=moonGust(t)
    time.value=wind
    const cycle=floor(t/8.7),age=t-cycle*8.7-2.6-3*rand(cycle)
    const bright=Math.exp(-((age/.085)**2))+.52*Math.exp(-(((age-.19)/.13)**2))
    const left=rand(cycle+66)>.5
    strikes[0](left?bright:0)
    strikes[1](left?0:bright)
    flash.value=bright
    skyLight.position.set(left?-26:26,40,-38)
    skyLight.intensity=bright*3.1
    particles(t,wind)
    return gust
  }}
}
