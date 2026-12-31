// PLACEHOLDER_SC2 · adapt the supplied terrain's coverage, normal and specular
// inputs to the stage's Blinn-Phong lights. Terrain positions are in XZ here.
import * as T from 'three'
import {MeshPhongNodeMaterial} from 'three/webgpu'
import {
  Fn, If, abs, cameraViewMatrix, clamp, cross, float, max, min, mix,
  modelWorldMatrix, normalLocal, normalize, positionLocal, sRGBTransferEOTF,
  smoothstep, step, textureSize, transformNormalByViewMatrix, varying, vec2, vec3, vec4,
} from 'three/tsl'
import {mutableEnvTexture} from '../tsl-material.mjs'

// Fixed scale instead of stretching a normalized map UV over rectangular maps.
// Use a 128-cell reference field (32 world units per cell) and 10:3 base/edge tiling.
const baseUV = p => p.mul(10 / 4096)
const edgeUV = p => p.mul(3 / 4096)
const OPAQUE = 0.20

export async function loadCreepImages() {
  const {creepMaps} = await import('./index.mjs')
  const loader = new T.ImageLoader()
  return Object.fromEntries(await Promise.all(Object.entries(creepMaps).map(async ([name, uri]) => {
    try {
      return [name, await loader.loadAsync(uri)]
    } catch (cause) {
      throw new Error('菌毯贴图加载失败 ' + name, {cause})
    }
  })))
}

export function createCreepMaterial(u, weather, empty) {
  const maps = {}
  for (const key of ['diffuse', 'specular', 'edge', 'surface', 'noise']) maps[key] = mutableEnvTexture(empty)
  const material = new MeshPhongNodeMaterial({
    shininess: 30, transparent: true, depthWrite: true, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -1, visible: false,
  })
  material.name = 'PLACEHOLDER_SC2 · Creep'
  function bind(images) {
    for (const [name, image] of Object.entries(images)) {
      const map = new T.Texture(image)
      map.name = 'PLACEHOLDER_SC2 · Creep ' + name
      map.wrapS = map.wrapT = T.RepeatWrapping
      map.flipY = false
      map.anisotropy = 4
      map.needsUpdate = true
      maps[name].value = map
    }
    material.visible = true
    return Object.values(maps).map(node => node.value)
  }

  // The field owns expansion, memory and water exclusion. Only break up its
  // transition band. No moving noise in the footprint or in ground occlusion.
  const coverage = Fn(([p, q]) => {
    const front = q.r.toVar()
    If(abs(q.r).lessThan(48), () => {
      const noise = maps.noise.sample(p.div(288)).level(0).r
      front.addAssign(noise.sub(0.392).mul(0.45 * 64).mul(q.b))
    })
    return smoothstep(-20, 28, front)
  })
  const edgeAlpha = p => maps.surface.sample(edgeUV(p)).level(0).r
  const covers = Fn(([p, q]) => coverage(p, q).mul(edgeAlpha(p)).greaterThanEqual(OPAQUE))

  const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz
  const p = varying(world.xz, 'vCreepXZ')
  const ground = varying(normalLocal, 'vCreepGround')
  material.positionNode = Fn(() => {
    const xz = world.xz
    const uv = xz.div(u.uWorldSpan)
    const snowBed = vec2(0).toVar()
    If(u.uSnowScale.greaterThan(0), () => {
      const texel = vec2(1).div(vec2(textureSize(u.uSnowMap)))
      const snowUV = clamp(uv, 0, 1).mul(vec2(1).sub(texel)).add(texel.mul(0.5))
      snowBed.assign(u.uSnowMap.sample(snowUV).level(0).rg)
    })
    const q = u.uField.sample(uv).level(0)
    const height = maps.surface.sample(baseUV(xz)).level(3).g
    const lift = coverage(xz, q).mul(float(0.55).add(min(height.mul(4), 0.9)))
      .mul(float(1).sub(snowBed.g.mul(0.52)))
    return positionLocal.add(vec3(0, snowBed.r.mul(u.uSnowScale).add(lift).add(0.08), 0))
  })()

  const field = u.uField.sample(p.div(u.uWorldSpan)).level(0)
  const mass = coverage(p, field)
  const fringe = edgeAlpha(p)
  const alpha = mass.mul(fringe).mul(clamp(abs(ground.y).mul(5), 0, 1))
  // Merge the two terrain passes in this depth-writing ground layer. Cut nearly
  // invisible fragments before they can occlude snow, marks or selection rings.
  material.maskNode = alpha.greaterThan(0.002)
  material.opacityNode = clamp(alpha.div(OPAQUE), 0, 1)
  const tint = mix(vec3(1.1, 1, 1.1), vec3(1), step(OPAQUE, alpha))
  const uv = baseUV(p)
  const snow = Fn(() => {
    const cover = vec3(0).toVar()
    If(u.uSnow.greaterThan(0), () => { cover.assign(weather.snowPatchesB(p).mul(u.uSnow)) })
    return cover
  })().toVar('creepSnow')
  const wet = clamp(u.uRain.add(snow.z).add(snow.y.mul(0.38)), 0, 1)
  const pigment = maps.diffuse.sample(uv).rgb.mul(tint).mul(float(1).sub(wet.mul(0.10)))
  const slush = mix(pigment, vec3(0.34, 0.48, 0.61), snow.y.mul(0.31))
  material.colorNode = sRGBTransferEOTF(mix(slush, vec3(0.77, 0.855, 0.94), snow.x.mul(0.96)))
  const gloss = clamp(fringe.mul(5).sub(0.5), 0, 1).mul(float(1).sub(snow.x))
  material.specularNode = maps.specular.sample(uv).rgb.mul(0.42).add(wet.mul(0.026)).mul(gloss).mul(tint)

  material.normalNode = Fn(() => {
    // Rebuild the interior normal from the supplied height field. Slow noise
    // changes only the local slopes, never the base UV, silhouette or geometry.
    const texel = float(1 / 1024)
    const dx = vec2(texel, 0), dz = vec2(0, texel)
    const height = at => maps.surface.sample(at).g
    const gradient = vec2(height(uv.sub(dx)).sub(height(uv.add(dx))),
      height(uv.sub(dz)).sub(height(uv.add(dz))))
    const drift = u.uTime.mul(vec2(0.016, -0.011))
    const noiseUV = p.div(320)
    const wave = vec2(maps.noise.sample(noiseUV.add(drift)).r, maps.noise.sample(noiseUV.yx.sub(drift)).r).sub(0.392)
    const interior = normalize(vec3(gradient.mul(5.5).add(wave.mul(field.a).mul(0.45)), 1))
    const edge = maps.edge.sample(edgeUV(p)).rgb.mul(2).sub(1)
    const n = mix(edge, interior, clamp(mass.sub(0.74).mul(4), 0, 1)).toVar()
    If(u.uRain.greaterThan(0.001), () => {
      const ripple = weather.rainReliefB(p)
      n.xy.subAssign(ripple.yz.mul(u.uRain))
    })
    const up = normalize(ground)
    const tangent = normalize(vec3(max(up.y, 0.0001), up.x.negate(), 0))
    const bitangent = cross(tangent, up)
    return transformNormalByViewMatrix(tangent.mul(n.x).add(bitangent.mul(n.y)).add(up.mul(n.z)), cameraViewMatrix)
  })()

  return {material, coverage, covers, bind}
}
