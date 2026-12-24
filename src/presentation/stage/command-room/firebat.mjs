// PLACEHOLDER_SC2. Only the command-room rig has this topology and UV layout.
import * as T from 'three'
import {MeshPhysicalNodeMaterial} from 'three/webgpu'
import {
  Fn,
  TBNViewMatrix,
  attribute,
  clamp,
  dot,
  emissive,
  float,
  mix,
  normalize,
  output,
  smoothstep,
  sqrt,
  texture,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {
  safeCopyMaterial,
  safeMaterialColor,
  safeMaterialEmissive,
  safeMaterialNormal,
  safeMaterialRoughness,
} from '../../models/tsl-node-material.mjs'
import occlusion from '../../../../assets/placeholder-sc2/lobby/firebat-ao.bin'
import parts from '../../../../assets/placeholder-sc2/lobby/firebat-parts.json'

function enamel(base, {envMap, grain}) {
  const m = safeCopyMaterial(new MeshPhysicalNodeMaterial(), base)
  m.envMap = envMap
  m.envMapIntensity = 0.68
  m.clearcoat = 0.135
  m.clearcoatRoughness = 0.34
  m.ior = 1.48
  m.emissiveIntensity = 0.52
  m.normalScale.setScalar(1.08)

  const vVis = varying(attribute('bayVisibility', 'float'), 'vBayVisibility')

  const evalSurface = () => {
    const baseCol = safeMaterialColor()
    const baseRgb = baseCol.rgb
    const value = dot(baseRgb, vec3(0.26, 0.63, 0.11))
    const oldSpec = clamp(float(0.82).sub(safeMaterialRoughness()).mul(1.93), 0.0, 1.0)
    const gTex = texture(grain, uv().mul(3.2)).rgb
    const fTex = texture(grain, uv().mul(9.57)).rgb
    const pits = gTex.b.sub(0.50).add(fTex.g.sub(0.5).mul(0.5))
    const rub = smoothstep(0.678, 0.84, gTex.b).mul(smoothstep(0.15, 0.55, oldSpec))
    const paint = smoothstep(0.01, 0.084, baseRgb.r.sub(baseRgb.b))
    const safety = smoothstep(0.12, 0.31, baseRgb.g)
      .mul(smoothstep(0.22, 0.47, baseRgb.r))
      .mul(smoothstep(0.09, 0.18, baseRgb.g.sub(baseRgb.b)))
    const rubber = float(1.0).sub(smoothstep(0.002, 0.043, value))
    return {baseRgb, oldSpec, gTex, fTex, pits, rub, paint, safety, rubber}
  }

  m.colorNode = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) return vec4(1.0)
    const {baseRgb, oldSpec, pits, rub, paint, rubber} = evalSurface()
    const burnt = mix(baseRgb.mul(vec3(1.18, 0.79, 0.72)), baseRgb.mul(vec3(1.58, 0.58, 0.43)), paint)
    const parker = mix(baseRgb.mul(vec3(0.81, 1.02, 1.32)), sqrt(baseRgb.max(0.0)).mul(vec3(0.58, 0.64, 0.73)), 0.4)
    const shell = mix(parker, burnt, paint)
      .mul(float(1.08).add(oldSpec.mul(0.38)).sub(pits.mul(0.52)))
      .mul(float(1.0).sub(rubber.mul(0.33)))
    const col = mix(shell, vec3(0.54, 0.57, 0.60), rub.mul(0.62))
    return vec4(col, safeMaterialColor().a)
  })()

  m.metalnessNode = Fn(() => {
    const {rub, paint, rubber} = evalSurface()
    const met = mix(mix(float(0.76), float(0.11), paint), float(0.06), rubber)
    return mix(met, float(0.88), rub)
  })()

  m.roughnessNode = Fn(() => {
    const {oldSpec, pits, rub, paint, rubber} = evalSurface()
    return clamp(
      float(0.49)
        .sub(oldSpec.mul(0.15))
        .add(rubber.mul(0.13))
        .add(pits.mul(0.35))
        .sub(rub.mul(0.15))
        .add(paint.mul(0.03)),
      0.22,
      0.8,
    )
  })()

  m.emissiveNode = Fn(() => {
    const {safety} = evalSurface()
    return safeMaterialEmissive().add(vec3(1.0, 0.27, 0.033).mul(safety).mul(2.25))
  })()

  if (m.normalMap) {
    m.normalNode = Fn(() => {
      const gTex = texture(grain, uv().mul(3.2)).rgb
      const fTex = texture(grain, uv().mul(9.57)).rgb
      const micro = gTex.rg.sub(0.5).mul(0.73).add(fTex.rg.sub(0.5))
      return normalize(safeMaterialNormal().add(TBNViewMatrix.mul(vec3(micro.mul(0.085), 0.0))))
    })()
  }

  const ambient = mix(float(0.22), float(1.0), smoothstep(0.04, 0.94, vVis))
  m.aoNode = ambient
  m.outputNode = Fn(() => {
    const lit = output.rgb.sub(emissive).max(0.0)
    return vec4(lit.mul(mix(float(0.74), float(1.0), ambient)).add(emissive), output.a)
  })()

  return m
}

export function firebat(asset, mixers, finish) {
  const root = cloneRig(asset.scene)
  const mixer = new T.AnimationMixer(root)
  mixers.push(mixer)
  const action = name => mixer.clipAction(T.AnimationClip.findByName(asset.animations, name)).play()
  const idle = action('Stand'), alt = action('Stand_01')
  const materials = new Map()
  function coat(mesh) {
    const base = mesh.material
    const count = mesh.geometry.attributes.position.count
    const part = parts.find(([name, , n]) => name === base.name && n === count)
    if (!part || part[1] + count > occlusion.length) throw Error('火蝠模型与整备舱遮蔽数据不匹配')
    const ao = Float32Array.from(occlusion.subarray(part[1], part[1] + count), v => v / 255)
    mesh.geometry.setAttribute('bayVisibility', new T.BufferAttribute(ao, 1))
    if (!materials.has(base)) materials.set(base, enamel(base, finish))
    return materials.get(base)
  }
  function pose(t) {
    const f = 0.5 - 0.5 * Math.cos(t * Math.PI / 8)
    idle.time = t % idle.getClip().duration
    alt.time = t % alt.getClip().duration
    idle.setEffectiveWeight(1 - f)
    alt.setEffectiveWeight(f)
    mixer.update(0)
  }
  return {root, pose, coat}
}
