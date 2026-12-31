import * as T from 'three'
import {canyonGust,canyonTravel} from './warsong-wind.mjs'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn,Loop,If,Discard,abs,exp,float,length,mat3,max,min,mix,modelViewMatrix,normalize,
  positionGeometry,positionLocal,positionViewDirection,sign,smoothstep,texture3D,uniform,
  varying,vec2,vec3,vec4,
} from 'three/tsl'
import {VolumeAsset} from '../../effects/volume-asset.mjs'

const {sin,cos,PI}=Math
const rand=i=>T.MathUtils.euclideanModulo(sin(17.137*i+2.95)*59318.34,1)

function sunset(scene,flow,travel){
  const sky=new MeshBasicNodeMaterial({fog:false,depthWrite:false})
  const p=positionLocal.xy
  const field=texture3D(flow)
  const st=p.mul(vec2(.007,.015)).add(vec2(travel.mul(.009),0))
  const far=field.sample(vec3(st,.13)).x
  const curl=field.sample(vec3(st.mul(2.3).add(far.mul(.18)),travel.mul(.013))).y
  const wisps=field.sample(vec3(st.mul(5.6).add(curl.mul(.13)),.37)).z
  const density=far.mul(.54).add(curl.mul(.3)).add(wisps.mul(.16))
  const h=smoothstep(-7,38,p.y)
  const horizon=mix(vec3(1.12,.42,.129),vec3(.052,.088,.172),h)
  const r=length(p.sub(vec2(16,13))).div(8.2)
  const glow=vec3(1.28,.55,.165).div(r.pow2().add(.66))
  const sun=vec3(2.7,1.76,.94).mul(float(1).sub(smoothstep(.992,1.008,r)))
  const veil=smoothstep(.39,.69,density.add(h.mul(.074)))
  const clouds=mix(vec3(.57,.248,.16),vec3(.039,.045,.079),h.mul(.73).add(veil.mul(.27)))
  sky.colorNode=mix(horizon.add(glow).add(sun),clouds.add(glow.mul(.34)),veil.mul(.91))
  const dome=new T.Mesh(new T.PlaneGeometry(362,184),sky)
  dome.position.set(0,10,-108)
  dome.renderOrder=-10
  scene.add(dome)
  scene.background=new T.Color(0x403545)
  scene.fog=new T.Fog(0xc9835f,103,183)
}

// Sample several cross sections of the same moving 3D density field.
// Opaque rock, gate, paws and boots occlude each at its own depth.
function dust(scene,flow,travel){
  const field=texture3D(flow)
  for(const [z,h,alpha] of [[-59,25,.67],[-39,19,.47],[-23,10,.33],[-8,5,.27],[4,2.1,.15],[16,1.8,.12]]){
    const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false,side:T.DoubleSide})
    const p=positionLocal.xy
    const st=vec3(p.x.add(travel.mul(3.55)).mul(.019),p.y.mul(.37/h),z*.021)
    const broad=field.sample(st).x
    const curl=field.sample(st.mul(2.65).add(broad.mul(.17))).y
    const roll=field.sample(st.mul(6.1).add(curl.mul(.16))).z
    const amount=broad.mul(.65).add(curl.mul(.24)).add(roll.mul(.11))
    const top=float(1).sub(smoothstep(.12,.95,p.y.div(h).add(float(.5).sub(amount).mul(.59))))
    mat.colorNode=mix(vec3(.31,.11,.056),vec3(1,.56,.235),curl)
    mat.opacityNode=top.mul(smoothstep(.27,.76,amount)).mul(alpha)
    const layer=new T.Mesh(new T.PlaneGeometry(154,h*2.8),mat)
    layer.position.z=z
    layer.renderOrder=-3
    scene.add(layer)
  }
}

// Integrate only across the length of the ray inside the fire. The
// column leans downwind while the root stays inside the stone bowl.
function flame(volume,time,wind,phase){
  const field=texture3D(volume.field)
  const entry=varying(positionGeometry,'vBowlEntry')
  const ray=varying(mat3(modelViewMatrix).inverse().mul(positionViewDirection.negate()),'vBowlRay')
  const out=Fn(()=>{
    const d=normalize(ray)
    const exit=vec3(.5).sub(sign(d).mul(entry)).div(max(abs(d),vec3(.00001)))
    const step=min(exit.x,min(exit.y,exit.z)).div(18)
    const p=entry.add(d.mul(step.mul(.5))).toVar()
    const sum=vec4(0).toVar()
    Loop(18,()=>{
      const h=p.y.add(.5)
      const drift=h.pow2().mul(.34).mul(wind)
      const st=p.mul(vec3(1.2,.78,1.2)).add(vec3(time.mul(.26),time.mul(-.72),phase))
      const curl=field.sample(st).level(0).xyz.sub(.5)
      const grain=field.sample(st.mul(2.16).add(curl.mul(.43))).level(0).z
      const r=length(p.xz.add(vec2(drift.sub(.085),0)).add(curl.xz.mul(h.mul(.48).add(.13))))
      const heat=float(.95).sub(h).sub(r.mul(2.82)).add(curl.y.mul(.58)).add(grain.sub(.5).mul(.35))
      const edge=float(1).sub(smoothstep(.37,.5,max(abs(p.x),abs(p.z))))
      const density=smoothstep(-.02,.22,heat).mul(edge).mul(float(1).sub(smoothstep(.7,1,h)))
      const a=float(1).sub(exp(density.mul(step).mul(-9)))
      const color=mix(vec3(1.52,.072,.006),vec3(3.26,1.28,.21),smoothstep(.15,.68,heat))
      sum.addAssign(vec4(color,1).mul(float(1).sub(sum.a)).mul(a))
      p.addAssign(d.mul(step))
    })
    If(sum.a.lessThan(.006),()=>{Discard()})
    return vec4(sum.rgb.div(max(sum.a,.006)),sum.a)
  })()
  const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false})
  mat.colorNode=out.rgb
  mat.opacityNode=out.a
  return mat
}

function pyres(scene,bowls,volume,time,wind,travel){
  const lights=bowls.map(({x,y,z,size},i)=>{
    const plume=new T.Mesh(volume.box,flame(volume,time,wind,i*.43))
    plume.position.set(x-.085*size,y+.374*size,z)
    plume.scale.set(size,.95*size,size)
    scene.add(plume)
    const light=new T.PointLight(0xff731c,1,16,1.85)
    light.position.set(x,y+1.35,z)
    scene.add(light)
    return light
  })
  const sparks=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color:0xff9835,transparent:true,depthWrite:false,blending:T.AdditiveBlending}),112)
  sparks.frustumCulled=false
  scene.add(sparks)
  const m=new T.Matrix4(),stretch=new T.Vector3()
  return t=>{
    lights.forEach((l,i)=>{l.intensity=96+15*sin(10.7*t+i*3)+12*cos(7.9*t+i)+9*sin(t*14.71+i)})
    for(let i=0;i<sparks.count;i++){
      const {x,y,z,size}=bowls[i%bowls.length]
      const age=(rand(i)+t*(.38+.34*rand(i+13)))%1
      const s=(.016+.031*rand(i+27))*sin(PI*age)
      const lift=size*(.77+1.14*rand(i+51))*age
      const drift=age*age*(6.3+rand(i+41)*3.45)+age*(travel.value-.87*t)
      m.makeRotationZ(.14+1.14*age).scale(stretch.set(s,2.3*s,s))
      m.setPosition(x+1.23*sin(i*41+age*6)-drift,y+lift,z+1.26*cos(i+5*age))
      sparks.setMatrixAt(i,m)
    }
    sparks.instanceMatrix.needsUpdate=true
  }
}

export function canyonAir(scene,bowls,resources){
  const volume=new VolumeAsset(64)
  resources.owned.add(volume.field)
  resources.owned.add(volume.box)
  const time=uniform(0),wind=uniform(.9),travel=uniform(0)
  sunset(scene,volume.field,travel)
  dust(scene,volume.field,travel)
  const embers=pyres(scene,bowls,volume,time,wind,travel)
  return {flow:volume.field,travel,update(t){
    time.value=t
    // Integrate speed so a gust never snaps airborne dust back to its origin.
    wind.value=canyonGust(t)
    travel.value=canyonTravel(t)
    embers(t)
    return wind.value
  }}
}
