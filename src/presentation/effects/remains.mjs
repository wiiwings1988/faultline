import {Vector4} from 'three'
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

// Shared per-object wreck parameter uniform: vec4(age, 4/radius, charred, coverage).
// Uses `onObjectUpdate` with fallback to `object.material.wreckParams` so both the main pass
// (`material === remainsMat`) and `ShadowNode.renderShadow` (`material === ShadowMaterial`,
// where `object.material` still holds the remains material) read valid parameters with zero
// undefined access while hitting 100% WebGPU `nodeBuilderCache` (0.00 ms TSL build on death).
function resolveWreckParams(object, material) {
  if (material?.wreckParams) return material.wreckParams
  const objMat = object?.material
  if (Array.isArray(objMat)) {
    for (let i = 0; i < objMat.length; i++) {
      if (objMat[i]?.wreckParams) return objMat[i].wreckParams
    }
  } else if (objMat?.wreckParams) {
    return objMat.wreckParams
  }
  return null
}

const _wreckParamsRef = uniform(new Vector4(0, 1, 0, 1)).onObjectUpdate(({object, material}, self) => {
  const src = resolveWreckParams(object, material)
  if (src) self.value.copy(src)
  else self.value.set(0, 1, 0, 1)
})
const _wreckCoverageRef = _wreckParamsRef.w
const _wreckBindPosVar = varying(positionGeometry, 'vWreckBindPos')
const _remainsNodeCache = new WeakMap()
const _remainsMaterialPool = new WeakMap()
const _remainsPoolMeta = new WeakMap()
const _idleWreckParams = new Vector4(0, 1, 0, 1)

// One instance per casualty. Geometry, texture maps and the live palette
// remain with the factory. Only this body receives the replacement materials.
export class Remains {
  surfaces = new Map()
  bindings = []
  params = new Vector4(0, 1, 0, 1)

  constructor(root, charred, surface, keepLighting = false) {
    this.surface = surface
    this.keepLighting = Boolean(keepLighting && !charred)
    this.params.set(0, 1, charred ? 1 : 0, 1)
    let radius = 0
    root.traverse(mesh => {
      if (!mesh.isMesh || mesh.isInstancedMesh || mesh.userData.skipRemains) return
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
    this.params.y = 4 / (radius || 1)
  }

  copy(live) {
    const liveMeta = getTslMeta(live)
    const nodeOwner = liveMeta.templateSource ?? live
    const variantKey = liveMeta.templateVariant ?? ''
    const surfaceKey = this.surface?.key ?? ''
    const cacheKey = `${variantKey}|${this.keepLighting ? 1 : 0}|${live.side ?? 0}|${surfaceKey}`

    const poolBuckets = _remainsMaterialPool.get(nodeOwner)
    const poolList = poolBuckets?.get(cacheKey)
    let mat = poolList?.length ? poolList.pop() : null
    if (mat) {
      mat.opacity = live.opacity
      mat.wreckParams = this.params
      mat.sc2DissolveParams = live.sc2DissolveParams ?? null
      if (live.sc2TeamColor) mat.sc2TeamColor = live.sc2TeamColor
      if (live.sc2AddEmisColor) mat.sc2AddEmisColor = live.sc2AddEmisColor
      if (live.color && mat.color) mat.color.copy(live.color)
      if (live.emissive && mat.emissive) mat.emissive.copy(live.emissive)
      if (!this.keepLighting && this.surface?.bindToMaterial) {
        this.surface.bindToMaterial(mat)
      }
      if (!this.keepLighting) {
        setTslMeta(mat, {
          wreck: {
            params: this.params,
            prevOutputStage: liveMeta.outputStage ?? null,
          },
          outputStage: 'remains',
        })
      }
      return mat
    }

    mat = safeCloneMaterial(live)
    mat.alphaHash = true
    mat.wreckParams = this.params
    // Three includes enumerable null fields in the program key. Match
    // the pooled shape on the first draw, including non-dissolving pieces.
    mat.sc2DissolveParams = live.sc2DissolveParams ?? null
    _remainsPoolMeta.set(mat, {owner: nodeOwner, cacheKey})

    let perLive = _remainsNodeCache.get(nodeOwner)
    if (!perLive) {
      perLive = new Map()
      _remainsNodeCache.set(nodeOwner, perLive)
    }
    let cached = perLive.get(cacheKey)
    if (!cached) {
      const baseOpacity = getBaseOpacity(mat)
      const opacityNode = baseOpacity.mul(_wreckCoverageRef)
      mat.opacityNode = opacityNode
      chainMaskNode(mat, alphaHashShadowMask(_wreckCoverageRef), {shadowOnly: true})

      if (!this.keepLighting) {
        const isStandard = Boolean(mat.isMeshStandardNodeMaterial)
        const prevOut = getBaseOutput(mat)
        mat.outputNode = Fn(() => {
          const base = prevOut
          const outCol = base.rgb.toVar()
          const wreckAge = _wreckParamsRef.x
          const wreckScale = _wreckParamsRef.y
          const wreckChar = _wreckParamsRef.z
          const unpowered = max(wreckChar, smoothstep(0.015, 0.19, wreckAge))

          if (isStandard) {
            const lamp = smoothstep(0.24, 0.95, length(emissive))
            outCol.assign(max(vec3(0.0), outCol.sub(emissive.mul(unpowered))))
            outCol.mulAssign(mix(float(1.0), mix(float(0.58), float(0.045), lamp), unpowered))
          } else {
            outCol.mulAssign(mix(float(1.0), float(0.035), unpowered))
          }

          If(wreckChar.greaterThan(0.5), () => {
            const p = _wreckBindPosVar.mul(wreckScale).add(vec3(4.1, 13.7, 9.3))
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
      }

      cached = {
        opacityNode: mat.opacityNode,
        maskNode: mat.maskNode,
        maskShadowNode: mat.maskShadowNode,
        outputNode: mat.outputNode,
      }
      perLive.set(cacheKey, cached)
    } else {
      mat.opacityNode = cached.opacityNode
      mat.maskNode = cached.maskNode
      mat.maskShadowNode = cached.maskShadowNode
      mat.outputNode = cached.outputNode
      if (!this.keepLighting && this.surface?.bindToMaterial) {
        this.surface.bindToMaterial(mat)
      }
    }

    if (!this.keepLighting) {
      setTslMeta(mat, {
        wreck: {
          params: this.params,
          prevOutputStage: getTslMeta(live).outputStage ?? null,
        },
        outputStage: 'remains',
      })
    }
    return mat
  }

  update(age, opacity) {
    this.params.x = age
    this.params.w = opacity
    if (this.surface) this.surface.setAge ? this.surface.setAge(age) : (this.surface.age.value = age)
    for (const [live, mat] of this.surfaces) mat.opacity = live.opacity * opacity
  }

  dispose() {
    for (const {mesh, live, depth} of this.bindings) {
      mesh.material = live
      mesh.customDepthMaterial = depth
    }
    this.bindings.length = 0
    for (const mat of this.surfaces.values()) {
      const meta = _remainsPoolMeta.get(mat)
      if (meta) {
        let buckets = _remainsMaterialPool.get(meta.owner)
        if (!buckets) {
          buckets = new Map()
          _remainsMaterialPool.set(meta.owner, buckets)
        }
        let list = buckets.get(meta.cacheKey)
        if (!list) {
          list = []
          buckets.set(meta.cacheKey, list)
        }
        if (list.length < 12) {
          mat.wreckParams = _idleWreckParams
          mat.sc2DissolveParams = null
          if (!list.includes(mat)) list.push(mat)
          continue
        }
      }
      mat.dispose()
    }
    this.surfaces.clear()
  }
}
