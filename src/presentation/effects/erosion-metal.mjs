import {Matrix4, Vector4} from 'three'
import {
  Fn,
  abs,
  attribute,
  cameraViewMatrix,
  clamp,
  diffuseColor,
  emissive,
  exp,
  float,
  fwidth,
  length,
  max,
  min,
  mix,
  normalView,
  normalize,
  positionGeometry,
  positionViewDirection,
  reflect,
  select,
  sin,
  smoothstep,
  transformNormalByInverseViewMatrix,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  STAGE_HEMI_UNIFORMS,
  getBaseOutput,
  getTslMeta,
  safeCloneMaterial,
  setTslMeta,
} from '../models/tsl-node-material.mjs'

// Shared per-object uniforms so every unit coated by Marauder MirrorErosion
// reuses the exact same cached TSL outputNode per (source material, hasSuitBind),
// hitting 100% WebGPU `nodeBuilderCache` with 0.00 ms TSL build on hit and never
// failing during shadow/override material passes.
function resolveErosionProp(object, material, key) {
  if (material?.[key]) return material[key]
  const objMat = object?.material
  if (Array.isArray(objMat)) {
    for (let i = 0; i < objMat.length; i++) {
      if (objMat[i]?.[key]) return objMat[i][key]
    }
  } else if (objMat?.[key]) {
    return objMat[key]
  }
  return null
}

const _erosionSiteRefs = [0, 1, 2, 3].map(idx => {
  const key = `erosionSite${idx}`
  return uniform(new Vector4(0, 0, 0, -2)).onObjectUpdate(({object, material}, self) => {
    const src = resolveErosionProp(object, material, key)
    if (src) self.value.copy(src)
    else self.value.set(0, 0, 0, -2)
  })
})
const _erosionTimingRef = uniform(new Vector4(0, 1, 0, 0)).onObjectUpdate(({object, material}, self) => {
  const src = resolveErosionProp(object, material, 'erosionTiming')
  if (src) self.value.copy(src)
  else self.value.set(0, 1, 0, 0)
})
const _erosionFrameRef = uniform(new Matrix4()).onObjectUpdate(({object, material}, self) => {
  const src = resolveErosionProp(object, material, 'erosionFrame')
  if (src) self.value.copy(src)
  else self.value.identity()
})
const _vErosionSuit = varying(_erosionFrameRef.mul(vec4(attribute('suitBind', 'vec3'), 1.0)).xyz, 'vErosion')
const _vErosionGeom = varying(_erosionFrameRef.mul(vec4(positionGeometry, 1.0)).xyz, 'vErosion')
const _erosionOutputCache = new WeakMap()
const _erosionMaterialPool = new WeakMap()
const _erosionPoolMeta = new WeakMap()

// Stage-owned uniforms, sampled on the target's rest surface before skinning.
// The boundary is a smooth union; nearby pools lose their inner edge.
const joinPoolsTsl = Fn(([a, b]) => {
  const k = max(float(0.0), float(0.058).sub(abs(a.sub(b))))
  return min(a, b).sub(k.mul(k).mul(0.25 / 0.058))
})

const wetFrontTsl = Fn(([p, t]) => {
  const pYzx = vec3(p.y, p.z, p.x)
  const pZxy = vec3(p.z, p.x, p.y)
  return sin(pYzx.mul(15.0).add(pZxy.mul(7.0)).add(vec3(t, t.negate(), t.mul(0.69))))
    .mul(0.019)
    .add(sin(pZxy.mul(31.0).sub(p.mul(21.0)).add(vec3(t.mul(0.71), t, t.negate()))).mul(0.009))
})

// Keep the army's identifying paint and powered lamps visible through
// the effect. Only use channels provided by each model's own paint pass.
function resolvePaintMask(source) {
  if (source.userData?.playerColor) return float(1.0)
  const meta = getTslMeta(source)
  if (meta?.teamMaskNode) return meta.teamMaskNode
  return smoothstep(0.12, 0.4, max(diffuseColor.r, diffuseColor.b).sub(diffuseColor.g))
}

export function erosionPaint(source, mesh, panel, sites, timing) {
  const hasSuitBind = Boolean(mesh.geometry.attributes.suitBind)
  const srcMeta = getTslMeta(source)
  const nodeOwner = srcMeta.templateSource ?? source
  const variantKey = srcMeta.templateVariant ?? ''
  const cacheKey = `${variantKey}|${hasSuitBind ? 1 : 0}`

  const poolBuckets = _erosionMaterialPool.get(nodeOwner)
  const poolList = poolBuckets?.get(cacheKey)
  let copy = poolList?.length ? poolList.pop() : null
  if (copy) {
    copy.opacity = source.opacity
    if (source.sc2TeamColor) copy.sc2TeamColor = source.sc2TeamColor
    if (source.emissive && copy.emissive) copy.emissive.copy(source.emissive)
    copy.erosionSite0 = sites[0]
    copy.erosionSite1 = sites[1]
    copy.erosionSite2 = sites[2]
    copy.erosionSite3 = sites[3]
    copy.erosionTiming = timing
    copy.erosionFrame = panel.matrix
    setTslMeta(copy, {
      erosion: {
        sites,
        timing,
        hasSuitBind,
      },
    })
    return copy
  }

  copy = safeCloneMaterial(source)
  copy.erosionSite0 = sites[0]
  copy.erosionSite1 = sites[1]
  copy.erosionSite2 = sites[2]
  copy.erosionSite3 = sites[3]
  copy.erosionTiming = timing
  copy.erosionFrame = panel.matrix
  _erosionPoolMeta.set(copy, {owner: nodeOwner, cacheKey})

  let perSource = _erosionOutputCache.get(nodeOwner)
  if (!perSource) {
    perSource = new Map()
    _erosionOutputCache.set(nodeOwner, perSource)
  }
  let outputNode = perSource.get(cacheKey)
  if (!outputNode) {
    const vErosion = hasSuitBind ? _vErosionSuit : _vErosionGeom
    const paintMask = resolvePaintMask(source)
    const isStandard = Boolean(copy.isMeshStandardNodeMaterial)
    const prevOut = getBaseOutput(copy)

    outputNode = Fn(() => {
      const base = prevOut
      const p = vErosion
      const t = _erosionTimingRef.x
      const flow = wetFrontTsl(p, t)

      let field = float(4.0)
      let pulse = float(0.0)
      for (let i = 0; i < 4; i++) {
        const site = _erosionSiteRefs[i]
        const d = length(p.add(flow).sub(site.xyz)).sub(site.w)
        field = joinPoolsTsl(field, d)
        const wave = d.add(0.16).sub(_erosionTimingRef.y.mul(0.76)).div(0.038)
        const pVal = exp(wave.mul(wave).negate()).mul(float(1.0).sub(smoothstep(0.0, 0.31, _erosionTimingRef.y)))
        pulse = select(abs(_erosionTimingRef.z.sub(float(i))).lessThan(0.5), pVal, pulse)
      }

      const px = clamp(fwidth(field).mul(0.65), 0.003, 0.047)
      const wet = float(1.0).sub(smoothstep(px.negate(), px, field))
      const bevel = float(1.0).sub(smoothstep(0.0, px.add(0.014), abs(field.add(0.012))))
      const lip = float(1.0).sub(smoothstep(0.0, px.add(0.016), abs(field.sub(0.012))))

      // Broad moving black/silver reflections survive the normal field zoom.
      const n = normalize(normalView.add(flow.mul(6.0)).add(vec3(bevel.mul(0.09), pulse.mul(0.13), 0.0)))
      const ray = transformNormalByInverseViewMatrix(reflect(positionViewDirection.negate(), n), cameraViewMatrix)
      const h = ray.y
        .mul(0.36)
        .add(sin(p.y.mul(11.0).add(p.x.mul(5.0)).sub(p.z.mul(3.0)).add(t.mul(0.72))).mul(0.40))
        .add(flow.y.mul(5.0))
      const width = clamp(fwidth(h).mul(0.62), 0.045, 0.21)
      const deep = mix(vec3(0.005, 0.009, 0.015), vec3(0.052, 0.082, 0.113), smoothstep(0.0, 0.6, h.negate()))
      const sky = mix(vec3(0.76, 0.83, 0.90), vec3(0.085, 0.133, 0.18), smoothstep(0.0, 0.54, h))
      let silver = mix(deep, sky, smoothstep(width.negate(), width, h))
      const glint = h.add(0.31).div(float(0.048).add(width.mul(0.52)))
      silver = silver.add(vec3(0.34, 0.40, 0.46).mul(exp(glint.mul(glint).negate())))
      silver = silver.mul(clamp(vec3(0.68).add(STAGE_HEMI_UNIFORMS.skyColor.mul(0.23)), vec3(0.66), vec3(1.1)))
      silver = silver.add(vec3(0.50, 0.56, 0.60).mul(bevel.add(pulse.mul(0.42))))

      const seam = abs(
        sin(p.x.mul(15.0).add(p.z.mul(7.0)).sub(p.y.mul(10.0)).add(flow.x.mul(12.0)).add(flow.y.mul(6.0))),
      )
      const aa = clamp(fwidth(seam), 0.035, 0.26)
      const crack = float(1.0).sub(smoothstep(0.035, float(0.035).add(aa), seam))
      silver = mix(silver, vec3(0.83, 0.29, 0.045), _erosionTimingRef.w.mul(crack).mul(0.87))

      const lamp = isStandard ? smoothstep(0.42, 1.0, length(emissive)) : float(0.0)
      const expose = float(1.0).sub(paintMask.mul(0.57)).mul(float(1.0).sub(lamp.mul(0.91)))
      let outCol = base.rgb.mul(float(1.0).sub(lip.mul(expose).mul(0.64)))
      outCol = mix(outCol, min(silver, vec3(0.93)), wet.mul(expose))
      return vec4(outCol, base.a)
    })()
    perSource.set(cacheKey, outputNode)
  }

  copy.outputNode = outputNode

  setTslMeta(copy, {
    erosion: {
      sites,
      timing,
      hasSuitBind,
    },
  })

  return copy
}

export function releaseErosionMaterial(mat) {
  if (!mat) return
  const meta = _erosionPoolMeta.get(mat)
  if (meta) {
    let buckets = _erosionMaterialPool.get(meta.owner)
    if (!buckets) {
      buckets = new Map()
      _erosionMaterialPool.set(meta.owner, buckets)
    }
    let list = buckets.get(meta.cacheKey)
    if (!list) {
      list = []
      buckets.set(meta.cacheKey, list)
    }
    if (list.length < 12) {
      mat.erosionSite0 = null
      mat.erosionSite1 = null
      mat.erosionSite2 = null
      mat.erosionSite3 = null
      mat.erosionTiming = null
      mat.erosionFrame = null
      if (!list.includes(mat)) list.push(mat)
      return
    }
  }
  mat.dispose()
}
