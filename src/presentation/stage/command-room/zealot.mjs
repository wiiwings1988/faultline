// PLACEHOLDER_SC2. Spear of Adun showcase armour; the staff, shield and body
// are skinned to the same StoryMode rig and all use the same planted stance.
import * as T from 'three'
import {
  Fn,
  float,
  max,
  mix,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {
  safeCloneMaterial,
  safeMaterialColor,
  safeMaterialMetalness,
  safeMaterialRoughness,
} from '../../models/tsl-node-material.mjs'

function gildedArmor(mesh) {
  const m = safeCloneMaterial(mesh.material)
  m.envMapIntensity = 0.81
  if (m.transparent) {
    m.emissiveIntensity = 2.35
    m.opacity = 0.84
    m.depthWrite = false
    m.blending = T.AdditiveBlending
    return m
  }
  // Never illuminate the armour from the blurred preview of the UV1 mask.
  // Keep the weapon sheets independent of the narrow inlaid light channels.
  m.emissiveIntensity = 0
  m.roughness = 0.72
  if (m.normalMap) m.normalScale.multiplyScalar(1.08)

  const baseCol = safeMaterialColor()
  const gild = smoothstep(0.005, 0.09, baseCol.r.sub(baseCol.b))
  m.colorNode = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) return vec4(1.0)
    const c = safeMaterialColor()
    const g = smoothstep(0.005, 0.09, c.r.sub(c.b))
    const tinted = c.rgb.mul(mix(vec3(0.80, 0.85, 0.93), vec3(1.34, 0.86, 0.43), g))
    return vec4(tinted, c.a)
  })()
  m.metalnessNode = max(safeMaterialMetalness(), gild.mul(0.68))
  m.roughnessNode = safeMaterialRoughness().mul(float(1.0).sub(gild.mul(0.19)))
  return m
}

export function zealot(asset, mixers) {
  const root = cloneRig(asset.scene)
  const mixer = new T.AnimationMixer(root)
  mixers.push(mixer)
  const idle = mixer.clipAction(T.AnimationClip.findByName(asset.animations, 'Stand Work Superior')).play()
  const awaitingMask = new Set()
  function pose(t) {
    for (const m of awaitingMask) {
      if (m.emissiveMap.image?.width >= 512) {
        m.emissiveIntensity = 2.35
        awaitingMask.delete(m)
      }
    }
    idle.time = t % idle.getClip().duration
    mixer.update(0)
  }
  return {
    root,
    pose,
    coat(mesh) {
      const m = gildedArmor(mesh)
      if (!m.transparent && m.emissiveMap) awaitingMask.add(m)
      return m
    },
  }
}
