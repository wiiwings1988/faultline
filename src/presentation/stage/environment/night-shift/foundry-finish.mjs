import {
  Fn, abs, cameraViewMatrix, clamp, float, fract, max, mix, normalWorldGeometry, normalize,
  positionLocal, positionWorld, smoothstep, vec2, vec3, vec4,
} from 'three/tsl'
import {
  consumeEnvBaseColor, getEnvBaseMetalness, getEnvBaseNormal, getEnvBaseRoughness, safeCloneEnvMaterial,
} from '../tsl-material.mjs'
import {terrainLab} from '../../../../domain/shared.ts'
import {laneAt} from './paving.mjs'

// Retain the original embossed normal, PBR masks and shadow receiver.
// Standalone buildings carry their finish in the authored coordinate frame.
function oxidation(original,surface,standalone) {
  const mat=safeCloneEnvMaterial(original)
  const albedo=consumeEnvBaseColor(mat)
  const rough=getEnvBaseRoughness(mat)
  const metal=getEnvBaseMetalness(mat)
  const normal=getEnvBaseNormal(mat)
  const noise=p=>surface.noiseMap.sample(p.div(256)).level(0).r
  const lane=standalone ? positionLocal.xz : laneAt(positionWorld)
  const y=standalone ? positionLocal.y : positionWorld.y.div(terrainLab.road.scale)
  const top=smoothstep(.48,.84,normalWorldGeometry.y)
  const u=lane.x.sub(lane.y.mul(.91))
  const uv=mix(vec2(u,y),lane,top)
  const macro=noise(uv.mul(.082))
  const grain=noise(uv.mul(2.65))
  const pits=noise(uv.mul(.76).add(grain.mul(.38)))
  const run=noise(vec2(u.mul(1.16),y.mul(.086)))
  const rust=smoothstep(.53,.8,macro.mul(.24).add(pits.mul(.31)).add(grain.mul(.18)).add(run.mul(.27)))
  const scaled=smoothstep(.49,.85,grain.mul(.59).add(pits.mul(.41)))
  const raw=mix(vec3(.038,.022,.013),vec3(.179,.081,.033),pits)
  const sediment=smoothstep(-2,3.8,y.add(macro.mul(2))).oneMinus().mul(top.oneMinus())
  const grime=mix(1,.28,sediment).mul(mix(.41,1.25,grain.mul(.43).add(pits.mul(.57))))
  const wet=surface.terrainWet.mul(smoothstep(.21,.71,macro.mul(.64).add(run.mul(.36))))
  const above=smoothstep(-2,.8,y).mul(smoothstep(.85,1.6,y).oneMinus()).mul(top)
  // Offset paint on the two sill edges and the open shaft's steel rim.
  // Flaked paint follows the same pits that interrupt the varnish.
  const lip=abs(lane.sub(vec2(94,10)))
  const rim=max(max(lip.x.sub(26),lip.y.sub(31)),lip.x.add(lip.y).sub(48).mul(.707))
  const atRim=smoothstep(.65,1,abs(rim.sub(4.6))).oneMinus()
  const threshold=abs(lane.y.add(43.1)).sub(7.7)
  const atGate=smoothstep(.38,.62,abs(threshold)).oneMinus()
    .mul(smoothstep(39,40,lane.x.negate())).mul(smoothstep(57,58,lane.x.negate()).oneMinus())
  const hatch=smoothstep(.38,.48,fract(lane.x.mul(.255).add(lane.y.mul(.31))))
  const pigment=standalone ? float(0) : max(atGate,atRim).mul(above).mul(hatch).mul(smoothstep(.28,.7,scaled.add(pits.mul(.5))))
  mat.colorNode=Fn(()=>{
    const coat=mix(albedo.rgb,raw,rust.mul(.91))
    const scuffed=coat.mul(grime).mul(mix(1,.68,wet)).add(vec3(.045,.036,.022).mul(scaled.mul(rust)))
    return vec4(mix(scuffed,vec3(.63,.3,.044),pigment),albedo.a)
  })()
  mat.roughnessNode=clamp(rough.mul(.86).add(grain.mul(.095)).add(rust.mul(.29)).sub(wet.mul(.08)),.17,.91)
  mat.metalnessNode=mix(metal,.09,max(rust,pigment))
  mat.normalNode=Fn(()=>{
    const etched=vec3(pits.sub(.5),run.sub(.5),grain.sub(.5)).mul(rust.mul(.25).add(.13))
    return normalize(normal.add(cameraViewMatrix.mul(vec4(etched,0)).xyz))
  })()
  return mat
}

export function foundryFinish(road,surface,sediment,{standalone=false}={}) {
  const cache=new Map(),slots=[]
  function finish(material){
    if(!material.isMeshStandardNodeMaterial||material.emissive?.getHex()||/reflector|glow|ice|ember/i.test(material.name))return material
    if(!cache.has(material)){
      const mat=oxidation(material,surface,standalone)
      if(!standalone&&/Industrial.*road|Shaft.*deck/i.test(material.name))sediment.receive(mat)
      cache.set(material,mat)
    }
    return cache.get(material)
  }
  const pieces=standalone?['Foundry','Fittings']:['Road','Apron','Foundry','Shaft','Jib']
  for(const id of pieces){
    road.getObjectByName(id)?.traverse(node=>{
      if(!node.isMesh)return
      const day=node.material
      const night=Array.isArray(day)?day.map(finish):finish(day)
      slots.push({node,day,night})
    })
  }
  return {
    show(active){for(const {node,night,day} of slots)node.material=active?night:day},
    dispose(){for(const mat of cache.values())mat.dispose();cache.clear();slots.length=0},
  }
}
