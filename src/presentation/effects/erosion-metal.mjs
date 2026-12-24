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
  uniformArray,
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
  const copy = safeCloneMaterial(source)
  const hasSuitBind = Boolean(mesh.geometry.attributes.suitBind)
  const uSites = uniformArray(sites, 'vec4')
  const uTiming = uniform(timing)
  const uFrame = uniform(panel.matrix)
  const restPos = hasSuitBind ? attribute('suitBind', 'vec3') : positionGeometry
  const vErosion = varying(uFrame.mul(vec4(restPos, 1.0)).xyz, 'vErosion')
  const paintMask = resolvePaintMask(source)
  const isStandard = Boolean(copy.isMeshStandardNodeMaterial)
  const prevOut = getBaseOutput(copy)

  copy.outputNode = Fn(() => {
    const base = prevOut
    const p = vErosion
    const t = uTiming.x
    const flow = wetFrontTsl(p, t)

    let field = float(4.0)
    let pulse = float(0.0)
    for (let i = 0; i < 4; i++) {
      const site = uSites.element(i)
      const d = length(p.add(flow).sub(site.xyz)).sub(site.w)
      field = joinPoolsTsl(field, d)
      const wave = d.add(0.16).sub(uTiming.y.mul(0.76)).div(0.038)
      const pVal = exp(wave.mul(wave).negate()).mul(float(1.0).sub(smoothstep(0.0, 0.31, uTiming.y)))
      pulse = select(abs(uTiming.z.sub(float(i))).lessThan(0.5), pVal, pulse)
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
    silver = mix(silver, vec3(0.83, 0.29, 0.045), uTiming.w.mul(crack).mul(0.87))

    const lamp = isStandard ? smoothstep(0.42, 1.0, length(emissive)) : float(0.0)
    const expose = float(1.0).sub(paintMask.mul(0.57)).mul(float(1.0).sub(lamp.mul(0.91)))
    let outCol = base.rgb.mul(float(1.0).sub(lip.mul(expose).mul(0.64)))
    outCol = mix(outCol, min(silver, vec3(0.93)), wet.mul(expose))
    return vec4(outCol, base.a)
  })()

  setTslMeta(copy, {
    erosion: {
      sites,
      timing,
      uSites,
      uTiming,
      hasSuitBind,
    },
  })

  return copy
}
