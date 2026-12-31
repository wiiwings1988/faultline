// PLACEHOLDER_SC2. Native unlit material inputs, evaluated by the stage's
// standard lighting, shadow and weather passes (no light from the study render).
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,attribute,clamp,dFdx,dFdy,float,fract,max,mix,normalMap,normalWorldGeometry,
  normalize,positionGeometry,positionWorld,smoothstep,texture,transformNormalToView,
  uv,vec2,vec3,vec4,
} from 'three/tsl'
import {createWindTsl} from '../weather/wind-shader.mjs'

const detail=attribute('belSurface','vec3')
const vegetation=new Set([12,14,15,16,17,19,20,21,22,23,33,34,52,58,59])
export const isVegetation=mid=>vegetation.has(mid)

function groundLayers(scene,charts){
  const {w,h,scale}=scene
  const grid=positionWorld.xz.div(scale)
  const maskUv=vec2(grid.x.div(w),float(1).sub(grid.y.div(h)))
  const masks=[texture(charts.mask0,maskUv),texture(charts.mask1,maskUv)]
  const tile=vec2(grid.x,grid.y.sub(h)).mul(3/32)
  const repeat=vec2(1008/4096,1008/2048)
  const dx=dFdx(tile).mul(repeat),dy=dFdy(tile).mul(repeat)
  const local=fract(tile).mul(repeat)
  let color=vec3(0),slope=vec2(0),total=float(0)
  for(let i=0;i<8;i++){
    const origin=vec2(((i%4)*1024+8)/4096,(Math.floor(i/4)*1024+8)/2048)
    const coord=local.add(origin)
    const weight=masks[i>>2]['rgba'[i%4]]
    const diffuse=texture(charts.color,coord).grad(dx,dy)
    const normal=texture(charts.normal,coord).grad(dx,dy)
    color=color.add(diffuse.rgb.mul(weight))
    slope=slope.add(normal.xy.sub(.5).mul(weight))
    total=total.add(weight)
  }
  const divisor=max(.001,total)
  const delta=slope.mul(vec2(1.36,-1.36)).div(divisor)
  const n=normalize(normalWorldGeometry.add(vec3(delta.x,0,delta.y)))
  return {color:color.div(divisor),normal:transformNormalToView(n)}
}

function weatherCoat(m,u,color,ground,foliage,opacity){
  const top=smoothstep(.36,.92,normalWorldGeometry.y)
  let snow=u.coastalSnow.mul(top)
  let wet=u.terrainWet
  if(ground){
    const area=u.stormSnowArea
    const p=positionWorld.xz.sub(area.xy).div(area.zw)
    const inWindow=smoothstep(0,.004,p.x).mul(smoothstep(0,.004,p.y))
      .mul(float(1).sub(smoothstep(.996,1,p.x))).mul(float(1).sub(smoothstep(.996,1,p.y)))
    const track=u.stormTracks.sample(p).level(0)
    const pressed=max(track.r,track.g.mul(.76)).mul(inWindow)
    snow=snow.mul(float(1).sub(pressed.mul(.84)))
    wet=clamp(wet.add(u.standingWater.mul(top).mul(.2)),0,1)
  }
  const ao=detail.r.mul(.53).add(.47)
  const base=color.mul(ao).mul(float(1).sub(wet.mul(foliage?.12:.24)))
  const white=vec3(.68,.78,.88).mul(ao)
  m.colorNode=vec4(mix(base,white,snow.mul(.92)),opacity)
  m.roughnessNode=mix(mix(.9,foliage?.49:.32,wet),.96,snow)
}

function movingWater(m,kind,img,u){
  const t=u.terrainTime
  if(kind===5){
    const flow=t.mul(.024).add(u.filmDrift.x.mul(.002))
    const a=texture(img,uv().mul(.18).add(vec2(flow,flow.mul(.6))))
    const b=texture(img,uv().mul(.33).sub(vec2(flow.mul(.64),flow)))
    const ripple=mix(a.rgb,b.rgb,.46)
    m.normalNode=normalMap(ripple,vec2(.47,-.47).mul(u.terrainWet.mul(.58).add(1)))
    m.colorNode=mix(vec3(.015,.105,.133),vec3(.03,.24,.235),ripple.r)
    m.roughnessNode=mix(.24,.38,u.terrainWet)
    m.metalness=.14
  }else{
    const sheet=texture(img,uv()).a
    const streak=texture(img,uv().mul(vec2(2.5,.58)).sub(vec2(0,t.mul(.52)))).a
    const foam=clamp(sheet.mul(.58).add(streak.mul(.64)),0,1)
    m.colorNode=mix(vec3(.03,.155,.205),vec3(.63,.86,.91),foam)
    m.emissiveNode=vec3(.023,.06,.075).mul(foam)
    m.transparent=true
    m.depthWrite=false
    m.opacityNode=clamp(sheet.mul(.8).add(.17),0,1)
    m.roughness=.38
  }
}

export function createMaterials(scene,charts,ground){
  const layers=groundLayers(scene,charts)
  const wind=createWindTsl(ground.river.air)
  const u=ground.uniforms
  const materials=new Map()
  function get(mid){
    if(materials.has(mid))return materials.get(mid)
    const [d,n,glow,alpha,cut,kind]=scene.materials[mid]
    const m=new MeshStandardNodeMaterial({side:T.DoubleSide})
    m.name='BelShir.'+mid
    materials.set(mid,m)
    const land=kind===1||kind===9,cliff=kind===2||kind===3
    if(kind===5||kind===6){
      movingWater(m,kind,charts[d],u)
      return m
    }
    const sample=land?null:texture(charts[d],uv())
    if(kind===8){
      m.colorNode=sample.rgb
      m.emissiveNode=sample.rgb.mul(.6)
      m.transparent=true
      m.opacityNode=sample.a
      m.depthWrite=false
      m.blending=T.AdditiveBlending
      return m
    }
    let color=land?layers.color:sample.rgb
    if(land)m.normalNode=layers.normal
    if(n>=0&&!land){
      const strength=kind===4?.42:.78
      m.normalNode=normalMap(texture(charts[n],uv()).rgb,vec2(strength,-strength))
    }
    if(cliff){
      color=mix(color.mul(kind===2?1.13:1.01),layers.color,detail.g)
      m.normalNode=normalize(mix(m.normalNode,layers.normal,detail.g))
    }
    if(glow>=0)m.emissiveNode=texture(charts[glow],uv(mid===50?1:0)).rgb.mul(.8)
    if(alpha>=0){
      m.alphaTest=cut/255
      m.map=charts[d]
    }
    if(kind===4||mid===12||mid===14){
      m.positionNode=Fn(()=>{
        const p=positionGeometry.xz
        const drift=wind.envWind.xy.mul(wind.envBase(p)).add(wind.envSpring(p,float(.58)).mul(3.4))
        const offset=drift.mul(detail.b).mul(1.35)
        return positionGeometry.add(vec3(offset.x,0,offset.y))
      })()
    }
    weatherCoat(m,u,color,land||cliff,isVegetation(mid),alpha>=0?sample.a:float(1))
    return m
  }
  return {get,dispose(){for(const m of materials.values())m.dispose()}}
}
