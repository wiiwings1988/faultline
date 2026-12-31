// PLACEHOLDER_WC3. Sun-baked gravel, wind-scoured flagstones and two
// distinct ledges. The floor and the scattered objects share the same relief.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {mix,normalMap,positionGeometry,smoothstep,texture,texture3D,vec2,vec3} from 'three/tsl'
import {sandstone} from './warsong-rock.mjs'

const {sin,cos,PI}=Math
const rand=i=>T.MathUtils.euclideanModulo(45137.48*sin(41.34*i+13.19),1)
const {smoothstep:ramp}=T.MathUtils

function ground(x,z){
  const a=ramp(z,7,19)
  return -.15+a*(.18*sin(z*.52+x*.78)+.091*cos(x*1.83-z*.84)+.11*sin(z*1.6))
}

function earth(brushes,stone,flow){
  if(!brushes)return new T.MeshStandardMaterial({map:stone,color:0xb56746,roughness:.93})
  const mat=new MeshStandardNodeMaterial()
  const p=positionGeometry.xz.mul(vec2(1,-1))
  const field=texture3D(flow)
  const swell=field.sample(vec3(p.mul(.012),.52)).x
  const chips=field.sample(vec3(p.mul(.042),.75)).y
  const grit=field.sample(vec3(p.mul(.17),.12)).z
  const gravel=smoothstep(.35,.68,swell.mul(.7).add(chips.mul(.3)))
  const sand=smoothstep(.46,.81,chips.add(grit.sub(.5).mul(.38)))
  const st=p.add(vec2(swell,chips).mul(.49))
  const uv=[st.mul(.071),st.mul(.105).yx.negate(),st.mul(.048)]
  function blend(channel){
    const layers=brushes.map((b,i)=>texture(b[channel],uv[i]).rgb)
    return mix(mix(layers[0],layers[1],gravel),layers[2],sand)
  }
  mat.colorNode=blend('color').mul(vec3(.79,.58,.48)).mul(grit.mul(.54).add(.64))
  mat.normalNode=normalMap(vec3(blend('normal').rg,1),vec2(.91))
  mat.roughnessNode=blend('mask').r.mul(.69).add(.19)
  return mat
}

export function canyonFloor(scene,{stone,brushes,rock},flow,feet,place){
  const grain=stone.clone()
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.needsUpdate=true
  const geo=new T.PlaneGeometry(216,165,210,183).rotateX(-PI/2).translate(0,0,-31)
  const {position,uv}=geo.attributes
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i)
    position.setY(i,ground(x,z))
    uv.setXY(i,x*.09,z*.09)
  }
  geo.computeVertexNormals()
  const floor=new T.Mesh(geo,earth(brushes,grain,flow))
  floor.receiveShadow=true
  scene.add(floor)
  sandstone(scene,rock,grain,flow,feet,place,ground)
  for(let i=0;i<162;i++){
    const s=i%2?1:-1,z=rand(i-71)*37-4,x=s*(rand(i+27)*13+3.9)
    const size=.23+rand(i+226)**2*(z>10?1.13:1.65)
    place('rock',x,ground(x,z)-.39*size,z,size,6*rand(i+85))
    if(i%3===0)place('grass',x+s*.58,ground(x,z)-.15,z-.82,.51+rand(i+300)*1.41,i*1.36)
  }
  for(const s of [-1,1])for(let i=0;i<11;i++){
    const x=s*(9.6+rand(i+s*121)*6),z=rand(i+s*81)*33-7
    place('thorn',x,ground(x,z)-.43,z,1.4+rand(i*43+s)*2.37,i*2.17)
  }
  place('ribs',8.25,-.57,10.51,2.71,-.55)
  place('bones',-5.76,-.27,18.75,1.12,-.73)
  place('trophy',5.21,-.44,16.88,1.77,-.56)
  return grain
}
