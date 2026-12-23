import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  abs,
  atan,
  attribute,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  fwidth,
  length,
  max,
  min,
  mix,
  normalGeometry,
  normalLocal,
  normalView,
  normalViewGeometry,
  normalize,
  output,
  positionLocal,
  positionView,
  positionViewDirection,
  reflect,
  select,
  sign,
  sin,
  smoothstep,
  transformNormalByInverseViewMatrix,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {STAGE_HEMI_UNIFORMS} from '../tsl-node-material.mjs'

// Two low-order surface-tension modes on different axes. xyz = slope, w = radial fraction.
const hgSurfaceTsl = Fn(([n, seconds, side]) => {
  const t = seconds.add(side.mul(0.965))
  const a = vec3(0.8, 0.0, 0.6)
  const b = vec3(-0.36, 0.8, 0.48)
  const u = dot(n, a)
  const v = dot(n, b)
  const c1 = cos(t.mul(2.56))
  const s1 = sin(t.mul(2.56))
  let h = u.mul(u).sub(v.mul(v)).mul(c1).add(u.mul(v).mul(s1).mul(2.0)).mul(0.052)
  let slope = a.mul(u.mul(c1).add(v.mul(s1))).add(b.mul(u.mul(s1).sub(v.mul(c1)))).mul(0.104)

  const p = vec3(0.6, 0.0, -0.8)
  const q = vec3(0.48, 0.8, 0.36)
  const f = dot(n, p)
  const g = dot(n, q)
  const k = f.mul(f).sub(g.mul(g))
  const l = f.mul(g).mul(2.0)
  const c2 = cos(t.mul(4.41).add(0.6))
  const s2 = sin(t.mul(4.41).add(0.6))
  h = h.add(k.mul(f).sub(l.mul(g)).mul(c2).add(k.mul(g).add(l.mul(f)).mul(s2)).mul(0.029))
  slope = slope.add(p.mul(k.mul(c2).add(l.mul(s2))).add(q.mul(k.mul(s2).sub(l.mul(c2)))).mul(0.087))

  const w = clamp(n.y.add(0.69).div(0.60), 0.0, 1.0)
  const freeSurface = w.mul(w).mul(float(3.0).sub(w.mul(2.0)))
  const slopeScaled = slope.mul(freeSurface)
  const slopeY = slopeScaled.y.add(h.mul(10.0).mul(w).mul(w.oneMinus()))
  return vec4(slopeScaled.x, slopeY, slopeScaled.z, h.mul(freeSurface))
})

const mercurySkyTsl = Fn(([ray, skyTint, groundTint]) => {
  const az = atan(ray.x, ray.z.add(0.00001))
  const footprint = min(float(0.5), max(length(dFdx(ray)), length(dFdy(ray))))
  const detail = float(1.0).sub(smoothstep(0.04, 0.30, footprint))
  const ridge = float(0.56)
    .sub(ray.x.mul(ray.x).mul(0.26))
    .add(sin(az.mul(3.0).add(0.9)).mul(0.080))
    .add(sin(az.mul(8.0)).mul(0.026))
    .add(detail.mul(sin(az.mul(29.0).add(0.2)).mul(0.010).add(sin(az.mul(67.0)).mul(0.006))))
  const y = ray.y.sub(ridge)
  const edge = float(0.009).add(footprint.mul(0.34))
  const above = smoothstep(edge.negate(), edge, y)

  let upper = mix(vec3(0.68, 0.69, 0.74), vec3(0.13, 0.18, 0.27), smoothstep(0.54, 0.98, ray.y))
  const strip = ray.z.sub(0.29).add(ray.x.mul(0.12)).add(sin(ray.x.mul(5.0)).mul(0.095)).div(float(0.32).add(footprint.mul(0.12)))
  const opening = smoothstep(0.55, 0.87, ray.y)
  upper = upper.add(vec3(0.54, 0.62, 0.72).mul(exp(strip.mul(strip).negate().sub(ray.x.mul(ray.x).mul(0.68)))).mul(opening))

  const bounce = smoothstep(0.53, 1.06, y.negate())
  let lower = mix(vec3(0.005, 0.008, 0.012), vec3(0.52, 0.58, 0.67), bounce)
  const shore = ray.y.add(0.58).add(sin(az.mul(4.0)).mul(0.14)).add(detail.mul(sin(ray.x.mul(17.0))).mul(0.048))
  lower = lower.add(vec3(0.47, 0.48, 0.50).mul(exp(shore.mul(shore).mul(-27.0))))

  let field = mix(lower.mul(groundTint), upper.mul(skyTint), above)
  const shelf = float(0.64).add(sin(az.mul(3.0).sub(0.8)).mul(0.15)).add(sin(az.mul(5.0).add(1.6)).mul(0.065))
  const bank = smoothstep(shelf.negate().sub(edge), shelf.negate().add(edge), y).mul(above.oneMinus())
  field = mix(field, vec3(0.0015, 0.002, 0.004), bank.mul(0.98))

  const toSun = ray.sub(normalize(vec3(-0.12, 0.55, 1.0)))
  const d2 = dot(toSun, toSun)
  const ink = bank.mul(smoothstep(0.005, 0.10, d2))
  const spread = float(0.004).add(footprint.mul(footprint).mul(0.25))
  field = field.add(
    vec3(1.0, 0.58, 0.23).mul(exp(d2.mul(-22.0)).mul(0.18).add(float(0.024).div(spread).mul(exp(d2.div(spread).negate())))),
  )
  return vec4(field, ink)
})

export function mercurySurface(environment, paint, hits, seconds, radius) {
  const metal = new MeshStandardNodeMaterial({
    name: 'Mercury • optical surface',
    color: 0xf7f9ff,
    metalness: 1,
    roughness: 0.058,
    envMap: environment,
    envMapIntensity: 0.90,
  })

  const uRight = uniform(hits.right.value)
  const uLeft = uniform(hits.left.value)
  const uSeconds = seconds?.isUniformNode ? seconds : uniform(seconds?.value ?? 0)
  const uPaint = uniform(paint)
  const fRadius = float(radius)

  const aSide = attribute('hgSide', 'float')
  const vRestN = varying(normalGeometry, 'vHgRestN')
  const vSide = varying(aSide, 'vHgSide')

  // Same closed surface and concave contact in both colour and shadow passes.
  metal.positionNode = Fn(() => {
    const n0 = normalGeometry
    const motion = hgSurfaceTsl(n0, uSeconds, aSide)
    const contact = select(aSide.lessThan(0.0), uRight, uLeft)
    const hitActive = contact.w.greaterThanEqual(0.0).and(contact.w.lessThan(0.60))
    const delta = n0.sub(contact.xyz)
    const dent = smoothstep(0.0, 0.10, contact.w).mul(float(1.0).sub(smoothstep(0.10, 0.60, contact.w)))
    const dentDisp = select(hitActive, exp(dot(delta, delta).mul(-10.0)).mul(dent).mul(0.033), float(0.0))
    return positionLocal.add(normalize(normalLocal).mul(fRadius.mul(motion.w).sub(dentDisp)))
  })()

  // Reconstruct the exact bone-rotated rest-to-view basis on the sphere via screen derivatives
  // of positionView against rest-space normalGeometry. Zero UV seams, tracks any shoulder pose.
  const evalSphereFrame = () => {
    const r = normalize(vRestN)
    const N = normalViewGeometry
    const refAxis = select(abs(r.y).lessThan(0.9), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0))
    const uRest = normalize(cross(refAxis, r))
    const vRest = cross(r, uRest)

    const dRx = dFdx(vRestN)
    const dRy = dFdy(vRestN)
    const dPx = dFdx(positionView)
    const dPy = dFdy(positionView)

    const a11 = dot(dRx, uRest)
    const a12 = dot(dRy, uRest)
    const a21 = dot(dRx, vRest)
    const a22 = dot(dRy, vRest)
    const det = a11.mul(a22).sub(a12.mul(a21))
    const safeDet = select(abs(det).greaterThan(1e-7), det, float(1e-7))

    const uRaw = dPx.mul(a22).sub(dPy.mul(a21)).div(safeDet)
    const uView = normalize(uRaw.sub(N.mul(dot(uRaw, N))).add(vec3(1e-6, 0.0, 0.0)))
    const vRaw = dPy.mul(a11).sub(dPx.mul(a12)).div(safeDet)
    const vOrth = vRaw.sub(N.mul(dot(vRaw, N))).sub(uView.mul(dot(vRaw, uView)))
    const vView = normalize(vOrth.add(cross(N, uView).mul(1e-4)))

    const restToView = w => uView.mul(dot(w, uRest)).add(vView.mul(dot(w, vRest))).add(N.mul(dot(w, r)))
    return {r, N, restToView}
  }

  const evalContactRipples = () => {
    const contact = select(vSide.lessThan(0.0), uRight, uLeft)
    const axisU = normalize(cross(vec3(0.0, 0.0, 1.0), contact.xyz).add(vec3(1e-5, 0.0, 0.0)))
    const axisV = cross(contact.xyz, axisU)
    const r = normalize(vRestN)
    const p = vec2(dot(r, axisU), dot(r, axisV))
    const facingHit = dot(r, contact.xyz)
    const age = contact.w
    const active = age.greaterThanEqual(0.0).and(age.lessThan(1.0))

    const a = abs(p)
    const k = smoothstep(-0.09, 0.09, a.x.sub(a.y))
    const d = max(a.x, a.y).add(min(a.x, a.y).mul(0.068))
    const slope = sign(p).mul(mix(vec2(0.068, 1.0), vec2(1.0, 0.068), k))
    const fade = smoothstep(0.08, 0.50, facingHit).mul(float(1.0).sub(smoothstep(0.46, 1.0, age)))
    const offset = vec3(d.sub(0.09).sub(age.mul(1.02))).add(vec3(0.0, 0.235, 0.47))
    const width = max(float(0.028), fwidth(d).mul(0.6))
    const bands = exp(offset.mul(offset).div(width.mul(width)).negate()).mul(vec3(1.0, 0.68, 0.42))
    const crest = select(active, dot(bands, vec3(1.0)).mul(fade).mul(min(float(1.0), float(0.095).div(width))), float(0.0))
    const bend = select(active, dot(bands, offset.div(width)).mul(0.40).mul(fade), float(0.0))
    const core = select(active, exp(dot(p, p).mul(-12.0)).mul(float(1.0).sub(smoothstep(0.09, 0.6, age))).mul(fade), float(0.0))
    const disturbance = slope.mul(bend).sub(p.mul(core.mul(1.9)))
    return {axisU, axisV, crest, core, disturbance, active}
  }

  metal.normalNode = Fn(() => {
    const {r, restToView} = evalSphereFrame()
    const motion = hgSurfaceTsl(r, uSeconds, vSide)
    const slopeRest = motion.xyz.sub(r.mul(dot(motion.xyz, r)))
    const deformedRest = normalize(r.sub(slopeRest.div(float(1.0).add(motion.w))))
    let n = normalize(restToView(deformedRest))

    const mountView = normalize(restToView(normalize(vec3(vSide.mul(0.08), -1.0, 0.12))))
    const inwardView = normalize(restToView(normalize(vec3(vSide.negate(), 0.06, -0.18))))
    const fine = float(1.0).sub(smoothstep(0.07, 0.28, length(fwidth(normalViewGeometry))))
    const seatAngle = dot(n, mountView)
    const across = dot(n, inwardView)
    const flow = fine.mul(0.042).mul(sin(seatAngle.mul(8.0).add(across.mul(2.1)).sub(uSeconds.mul(2.25))))
    const crossW = fine.mul(0.025).mul(sin(across.mul(6.5).sub(seatAngle.mul(3.2)).add(uSeconds.mul(2.98))))
    n = normalize(n.add(mountView.sub(n.mul(seatAngle)).mul(flow)).add(inwardView.sub(n.mul(across)).mul(crossW)))

    const {axisU, axisV, disturbance, active} = evalContactRipples()
    const uV = normalize(restToView(axisU))
    const vV = normalize(restToView(axisV))
    const delta = uV.mul(disturbance.x).add(vV.mul(disturbance.y))
    const nHit = normalize(n.add(delta).sub(n.mul(dot(n, delta))))
    return select(active, nHit, n)
  })()

  metal.outputNode = Fn(() => {
    const base = output
    const {restToView} = evalSphereFrame()
    const {crest, core} = evalContactRipples()
    const mountView = normalize(restToView(normalize(vec3(vSide.mul(0.08), -1.0, 0.12))))
    const inwardView = normalize(restToView(normalize(vec3(vSide.negate(), 0.06, -0.18))))

    const hgRay = reflect(positionViewDirection.negate(), normalView)
    const hgWorld = transformNormalByInverseViewMatrix(hgRay, cameraViewMatrix)
    const hgSky = mix(vec3(0.54), STAGE_HEMI_UNIFORMS.skyColor, 0.39)
    const hgGround = mix(vec3(0.47), STAGE_HEMI_UNIFORMS.groundColor, 0.48)
    const skyPack = mercurySkyTsl(hgWorld, hgSky, hgGround)
    let distant = skyPack.rgb
    const hgInk = skyPack.a

    const facing = dot(hgRay, inwardView)
    const shell = mix(vec3(0.009, 0.011, 0.017), vec3(0.18, 0.16, 0.14), smoothstep(0.85, 0.99, facing))
    distant = mix(distant, shell, smoothstep(0.79, 0.92, facing).mul(0.86))

    const seat = dot(hgRay, mountView)
    const underside = mix(vec3(0.037, 0.045, 0.063), uPaint, smoothstep(0.86, 0.94, seat))
    distant = mix(distant, underside, smoothstep(0.76, 0.92, seat).mul(0.84))

    let outCol = base.rgb.mul(0.08).add(distant)
    outCol = outCol.mul(float(1.0).sub(hgInk.mul(0.76).mul(float(1.0).sub(smoothstep(0.18, 0.90, max(outCol.r, outCol.b))))))
    outCol = outCol.mul(float(1.0).sub(core.mul(0.86)))
    outCol = outCol.add(vec3(1.4, 2.25, 3.0).mul(crest)).add(vec3(2.0, 0.86, 0.2).mul(core).mul(core))
    return vec4(outCol, base.a)
  })()

  return {metal, depth: null}
}
