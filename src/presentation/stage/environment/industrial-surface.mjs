import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  clamp,
  dFdx,
  dFdy,
  float,
  max,
  normalMap,
  sRGBTransferEOTF,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {surfaceIds} from './atlas-materials.mjs'
import {chainEnvMask} from './tsl-material.mjs'

// A single authored face or footprint covers [0,1]² once. The atlas keeps
// its original sampling state for the ground and other material instances.
// The caller owns just the returned material, never its source textures.
export function atlasSurface(assets, id, options = {}) {
  const index = surfaceIds.indexOf(id)
  if (index < 0) throw Error('地貌图集缺少款号 ' + id)
  const {color, normal, mask} = assets.textures
  const material = new MeshStandardNodeMaterial({
    name: id,
    map: color,
    normalMap: normal,
    roughnessMap: mask,
    metalness: 1,
    roughness: 1,
    ...options,
  })
  const uCell = uniform(new T.Vector2(index % 6, Math.floor(index / 6)))
  const baseUv = uv()
  const patchUv = uCell.mul(512.0).add(8.0).add(vec2(baseUv.x, float(1.0).sub(baseUv.y)).mul(496.0)).div(3072.0)

  const sampleAtlas = () => {
    const dx = clamp(dFdx(patchUv), vec2(-0.00178), vec2(0.00178))
    const dy = clamp(dFdy(patchUv), vec2(-0.00178), vec2(0.00178))
    const col = sRGBTransferEOTF(texture(color, patchUv).grad(dx, dy))
    const msk = texture(mask, patchUv).grad(dx, dy).rgb
    const nrm = texture(normal, patchUv).grad(dx, dy)
    return {col, msk, nrm}
  }

  if (id === 'G13-01') {
    chainEnvMask(material, sampleAtlas().msk.g.greaterThanEqual(0.23))
  }

  material.colorNode = Fn(() => {
    const {col} = sampleAtlas()
    return col
  })()

  material.roughnessNode = Fn(() => {
    const {msk} = sampleAtlas()
    return float(material.roughness).mul(msk.r)
  })()

  material.metalnessNode = Fn(() => {
    const {msk} = sampleAtlas()
    return float(material.metalness).mul(msk.g)
  })()

  material.emissiveNode = Fn(() => {
    const {col, msk} = sampleAtlas()
    return col.rgb.mul(max(float(0.0), msk.b.sub(0.025)))
  })()

  material.normalNode = Fn(() => {
    const {nrm} = sampleAtlas()
    // patchUv flips V (1 - uv.y) for the flipY=false top-left atlas, while NormalMapNode's
    // tangent frame derives from unflipped uv(); flip Y scale to match the down bitangent.
    return normalMap(nrm, vec2(1.0, -1.0))
  })()

  return material
}
