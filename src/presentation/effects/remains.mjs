import {Vector3} from 'three'
import {
  Fn,
  If,
  abs,
  clamp,
  dot,
  emissive,
  float,
  length,
  max,
  mix,
  positionGeometry,
  smoothstep,
  sqrt,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  alphaHashShadowMask,
  chainMaskNode,
  coalNoiseTsl,
  getBaseOpacity,
  getBaseOutput,
  getTslMeta,
  safeCloneMaterial,
  setTslMeta,
} from '../models/tsl-node-material.mjs'

// One instance per casualty. Geometry, texture maps and the live palette
// remain with the factory. Only this body receives the replacement materials.
export class Remains {
  surfaces = new Map()
  bindings = []
  coverage = uniform(1)

  constructor(root, charred, surface, keepLighting = false) {
    this.surface = surface
    this.keepLighting = Boolean(keepLighting && !charred)
    this.state = uniform(new Vector3(0, 1, charred ? 1 : 0))
    let radius = 0
    root.traverse(mesh => {
      if (!mesh.isMesh || mesh.isInstancedMesh) return
      const live = mesh.material
      if (!live) return
      const isStd = live.isMeshStandardMaterial || live.isMeshStandardNodeMaterial
      const isBasic = live.isMeshBasicMaterial || live.isMeshBasicNodeMaterial
      if (!isStd && !isBasic) return
      radius = Math.max(radius, (mesh.boundingSphere ?? mesh.geometry.boundingSphere)?.radius ?? 0)
      this.bindings.push({mesh, live, depth: mesh.customDepthMaterial})
      if (!this.surfaces.has(live)) this.surfaces.set(live, this.copy(live))
      mesh.material = this.surfaces.get(live)
      // NodeMaterial drives both main depth prepass and shadow cutout via maskNode / maskShadowNode.
      if (mesh.customDepthMaterial) mesh.customDepthMaterial = undefined
    })
    this.state.value.y = 4 / (radius || 1)
  }

  copy(live) {
    const mat = safeCloneMaterial(live)
    mat.alphaHash = true
    const baseOpacity = getBaseOpacity(mat)
    mat.opacityNode = baseOpacity.mul(this.coverage)
    chainMaskNode(mat, alphaHashShadowMask(this.coverage), {shadowOnly: true})

    if (this.keepLighting) return mat

    const isStandard = Boolean(mat.isMeshStandardNodeMaterial)
    const prevOut = getBaseOutput(mat)
    const wreckState = this.state
    const vBindPos = varying(positionGeometry, 'vWreckBindPos')

    mat.outputNode = Fn(() => {
      const base = prevOut
      const outCol = base.rgb.toVar()
      const wreckAge = wreckState.x
      const unpowered = max(wreckState.z, smoothstep(0.015, 0.19, wreckAge))

      if (isStandard) {
        const lamp = smoothstep(0.24, 0.95, length(emissive))
        outCol.assign(max(vec3(0.0), outCol.sub(emissive.mul(unpowered))))
        outCol.mulAssign(mix(float(1.0), mix(float(0.58), float(0.045), lamp), unpowered))
      } else {
        outCol.mulAssign(mix(float(1.0), float(0.035), unpowered))
      }

      If(wreckState.z.greaterThan(0.5), () => {
        const p = vBindPos.mul(wreckState.y).add(vec3(4.1, 13.7, 9.3))
        const grain = coalNoiseTsl(p.mul(4.9))
        const patchiness = coalNoiseTsl(p.mul(1.35).add(grain.mul(0.32)))
        const ridges = sqrt(clamp(dot(outCol, vec3(0.26, 0.64, 0.10)), 0.0, 1.0))
        const coal = float(0.004)
          .add(grain.mul(0.007))
          .add(ridges.mul(0.036).mul(float(0.35).add(patchiness.mul(0.65))))
        const crack = float(1.0).sub(
          smoothstep(0.003, 0.035, abs(patchiness.sub(0.48).add(grain.sub(0.5).mul(0.09)))),
        )
        const ember = crack.mul(grain).mul(grain).mul(float(1.0).sub(smoothstep(0.06, 1.22, wreckAge)))
        outCol.assign(vec3(1.0, 0.965, 0.94).mul(coal).add(vec3(0.38, 0.031, 0.006).mul(ember)))
      })

      return vec4(outCol, base.a)
    })()

    this.surface?.applyToMaterial(mat)
    setTslMeta(mat, {
      wreck: {
        state: this.state,
        coverage: this.coverage,
        prevOutputStage: getTslMeta(live).outputStage ?? null,
      },
      outputStage: 'remains',
    })
    return mat
  }

  update(age, opacity) {
    this.state.value.x = age
    if (this.surface) this.surface.age.value = age
    this.coverage.value = opacity
    for (const [live, mat] of this.surfaces) mat.opacity = live.opacity * opacity
  }

  dispose() {
    for (const {mesh, live, depth} of this.bindings) {
      mesh.material = live
      mesh.customDepthMaterial = depth
    }
    this.bindings.length = 0
    for (const mat of this.surfaces.values()) mat.dispose()
    this.surfaces.clear()
  }
}
