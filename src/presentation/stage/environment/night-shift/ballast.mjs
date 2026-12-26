import {MeshStandardNodeMaterial} from 'three/webgpu'
import {Fn,abs,cameraViewMatrix,clamp,float,mix,normalWorldGeometry,normalize,positionWorld,
  smoothstep,transformNormalByViewMatrix,vec2,vec3,vec4} from 'three/tsl'
import {laneAt} from './paving.mjs'

// Use the GLB's surveyed mesh, but replace the pale wind-rib normal map with
// broken clinker, packed earth, fine grit and rust washed out of the factory.
export function ballastMaterial(surface) {
  const mat=new MeshStandardNodeMaterial({metalness:.067})
  const noise=p=>surface.noiseMap.sample(p.div(256)).level(0).r
  const p=laneAt(positionWorld)
  const rain=surface.terrainWet
  const warp=vec2(noise(p.mul(.077)),noise(p.mul(.043).add(8))).sub(.5)
  const rock=p.add(warp.mul(4.8))
  const bedding=noise(rock.mul(.095)).mul(.64).add(noise(p.mul(.025)).mul(.36))
  const chips=noise(rock.mul(.59)).mul(.59).add(noise(rock.mul(1.18)).mul(.41))
  const sand=noise(p.mul(2.4))
  const v=chips.mul(.72).add(sand.mul(.28))
  const edge=smoothstep(37,50,abs(p.x)).oneMinus()
  const wet=rain.mul(smoothstep(.22,.75,bedding.mul(.76).add(edge.mul(.31)).add(v.mul(.21))))
  const coke=smoothstep(.3,.68,v)
  mat.colorNode=Fn(()=>{
    const rust=smoothstep(.43,.78,bedding.add(v.mul(.15)))
    const slag=mix(vec3(.025,.032,.031),vec3(.145,.091,.059),rust)
    const gravel=mix(.35,1.1,coke).add(smoothstep(.69,.9,v).mul(1.9))
    const albedo=slag.mul(gravel).mul(float(1).sub(wet.mul(.53))).mul(float(1).sub(edge.mul(.28)))
    return vec4(albedo,1)
  })()
  mat.roughnessNode=clamp(float(.95).sub(wet.mul(.56)).sub(sand.mul(.16)),.245,.98)
  mat.normalNode=Fn(()=>{
    const n=vec2(v,noise(rock.mul(.84).add(18))).sub(.5).mul(.8)
    const grit=vec2(sand,noise(p.mul(2.8).add(47))).sub(.5).mul(.28)
    const slope=n.add(grit).mul(float(1).sub(wet.mul(.53)))
    const base=mix(normalWorldGeometry,vec3(0,1,0),.47)
    return transformNormalByViewMatrix(normalize(base.add(vec3(slope.x,0,slope.y))),cameraViewMatrix)
  })()
  return mat
}
