// PLACEHOLDER_SC2. Adapt only the local StoryMode T1B body. Its fourth UV
// channel is not carried in the general two-channel GLB. Appendages use UV0.
import * as T from 'three'
import {MeshPhysicalNodeMaterial} from 'three/webgpu'
import {
  Fn,
  abs,
  clamp,
  dot,
  float,
  max,
  mix,
  normalView,
  output,
  positionViewDirection,
  pow,
  smoothstep,
  texture,
  uv,
  vec3,
  vec4,
} from 'three/tsl'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {safeCopyMaterial, safeMaterialColor, safeMaterialRoughness} from '../../models/tsl-node-material.mjs'
import packed from '../../../../assets/placeholder-sc2/lobby/hydralisk-uv3.bin'

const {smoothstep: jsSmoothstep} = T.MathUtils
const coords = new DataView(packed.buffer, packed.byteOffset, packed.byteLength)
const uv3 = new Float32Array(packed.byteLength / 2)
for (let i = 0; i < uv3.length; i++) uv3[i] = coords.getInt16(i * 2, true) / 2048

function skin(mesh, finish) {
  const base = mesh.material
  if (base.name === 'SMX1_HydraliskEye') {
    const eyes = base.clone()
    eyes.emissive.setHex(0xffb835)
    eyes.emissiveIntensity = 2.1
    return eyes
  }
  const body = base.name === 'SMX1_HydraliskBody'
  if (body) {
    if (mesh.geometry.attributes.position.count * 2 !== uv3.length) throw Error('刺蛇身体与第四组贴图坐标不匹配')
    // The GLTF is private to this lobby visit and released with the room.
    mesh.geometry.setAttribute('uv', new T.BufferAttribute(uv3, 2))
  }
  const m = safeCopyMaterial(new MeshPhysicalNodeMaterial(), base)
  const aoTex = body ? finish.bodyAO : finish.partsAO
  m.aoMap = aoTex
  m.aoMapIntensity = 0.83
  m.emissiveIntensity = 0.53
  m.envMapIntensity = 0.76
  m.metalness = 0
  m.clearcoat = 0.8
  m.clearcoatRoughness = 0.16
  m.clearcoatNormalMap = m.normalMap
  m.clearcoatNormalScale.setScalar(0.42)
  m.normalScale.setScalar(0.88)
  m.ior = 1.4

  const evalTissue = () => {
    const baseCol = safeMaterialColor()
    const pigment = baseCol.rgb
    const bone = smoothstep(0.045, 0.31, pigment.g).mul(smoothstep(0.01, 0.09, pigment.r.sub(pigment.b)))
    const soft = smoothstep(0.15, 0.86, float(1.0).sub(pigment.g.div(max(float(0.012), pigment.r)))).mul(bone.oneMinus())
    const damp = clamp(float(0.28).add(soft.mul(0.64)).sub(bone.mul(0.20)), 0.08, 0.94)
    const cavity = aoTex ? texture(aoTex, uv()).r : float(1.0)
    const spec = clamp(float(0.84).sub(safeMaterialRoughness()).mul(1.85), 0.0, 1.0)
    return {baseCol, pigment, bone, soft, damp, cavity, spec}
  }

  m.colorNode = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) return vec4(1.0)
    const {baseCol, pigment, bone, soft, cavity} = evalTissue()
    const tissue = vec3(0.94, 0.57, 0.42).mul(pigment)
    const shell = pigment.mul(vec3(0.59, 0.52, 0.64))
    const col = mix(mix(shell, tissue, soft), pigment.mul(vec3(0.89, 0.77, 0.61)), bone).mul(float(0.42).add(cavity.mul(0.58)))
    return vec4(col, baseCol.a)
  })()

  m.roughnessNode = Fn(() => {
    const {damp, cavity, spec} = evalTissue()
    return clamp(
      float(0.54).sub(damp.mul(0.225)).sub(spec.mul(0.14)).add(cavity.oneMinus().mul(0.08)),
      0.18,
      0.57,
    )
  })()

  m.metalnessNode = float(0.0)

  m.clearcoatNode = Fn(() => {
    const {damp} = evalTissue()
    return mix(float(0.12), float(0.81), damp)
  })()

  m.clearcoatRoughnessNode = Fn(() => {
    const {damp, spec} = evalTissue()
    return clamp(float(0.35).sub(damp.mul(0.17)).sub(spec.mul(0.055)), 0.135, 0.36)
  })()

  m.outputNode = Fn(() => {
    const {soft, cavity} = evalTissue()
    const rim = float(1.0).sub(clamp(abs(dot(normalView, positionViewDirection)), 0.0, 1.0))
    const scatter = rim.mul(rim)
    return vec4(output.rgb.add(vec3(0.28, 0.025, 0.009).mul(soft).mul(cavity).mul(scatter)), output.a)
  })()

  return m
}

export function hydralisk(asset, mixers, finish) {
  const root = cloneRig(asset.scene), mixer = new T.AnimationMixer(root)
  mixers.push(mixer)
  const run = ['Stand', 'Stand 01', 'Stand 02', 'Stand Work'].map(name =>
    mixer.clipAction(T.AnimationClip.findByName(asset.animations, name)).play())
  const head = root.getObjectByName('Head'), jaw = root.getObjectByName('Jaw')
  const handles = [head, jaw].filter(Boolean).map(bone => ({bone, previous: bone.quaternion.clone()}))
  function pose(t, attention, attack) {
    const u = (t + 1.3) % 13.4
    const b = 0.68 * jsSmoothstep(u, 2.2, 3.3) * (1 - jsSmoothstep(u, 6.4, 7.6))
    const c = 0.48 * jsSmoothstep(u, 8.3, 9.1) * (1 - jsSmoothstep(u, 11.9, 13.4))
    const f = attack * 0.59, weights = [(1 - b - c) * (1 - f), b * (1 - f), c * (1 - f), f]
    for (const {bone, previous} of handles) bone.quaternion.copy(previous)
    run.forEach((action, i) => {
      action.time = t % action.getClip().duration
      action.setEffectiveWeight(weights[i])
    })
    mixer.update(0)
    for (const {bone, previous} of handles) previous.copy(bone.quaternion)
    if (head) head.rotateY(0.054 * attention + 0.025 * Math.sin(t * 1.63))
    if (jaw) jaw.rotateX(0.046 * Math.sin(t * 2.3) + 0.155 * attack)
  }
  return {root, pose, coat: mesh => skin(mesh, finish)}
}
