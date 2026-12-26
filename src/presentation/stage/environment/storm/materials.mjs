import * as T from 'three'
import {texture, uniform} from 'three/tsl'
import {buildCoastalSurfaceMaterial} from '../coastal/materials.mjs'
import {filmUniforms} from '../wet-film.mjs'
import {asTextureNode, asUniformNode} from '../tsl-material.mjs'

export const stormNoise = ''
export const stormSun = ''
export const stormSurfaceSampling = ''

// The stage already owns the decoded 03.3 source images. Borrow only the
// texture uniforms. This map has independent placement, puddles and time.
export function makeStormMaterials(coastal, field, snow, size, industrial) {
  const parent = coastal.materials
  const uniforms = {
    ...filmUniforms(),
    landMap: parent.uniforms.landMap,
    noiseMap: parent.uniforms.noiseMap,
    coastalMapSize: uniform(new T.Vector2(size.width, size.height)),
    stormField: texture(field),
    terrainTime: uniform(0),
    terrainWet: uniform(0),
    coastalSnow: uniform(0),
    stormTracks: asTextureNode(snow.uniform),
    stormSnowArea: asUniformNode(snow.area),
    stormPerennial: uniform(0),
    stormPackDepth: uniform(0),
    stormPrevailing: uniform(new T.Vector3(1, 0, 0)),
    ...(industrial ? {industrialStrength: uniform(0), industrialRain: uniform(0)} : {}),
  }
  const soil = buildCoastalSurfaceMaterial(uniforms, {
    rock: false,
    stormMode: true,
    vertexColors: false,
    stormDrift: true,
  })
  const rock = buildCoastalSurfaceMaterial(uniforms, {
    rock: true,
    stormMode: true,
    vertexColors: true,
    stormDrift: false,
  })
  // NodeMaterial.positionNode handles snow-drift shadow displacement natively.
  return {uniforms, soil, rock, depth: null}
}
