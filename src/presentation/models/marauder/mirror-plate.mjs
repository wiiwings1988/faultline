import {Vector2} from 'three'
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
  diffuseColor,
  dot,
  exp,
  float,
  inverseSqrt,
  length,
  max,
  min,
  mix,
  normalGeometry,
  normalView,
  normalViewGeometry,
  normalize,
  positionGeometry,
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
import {
  STAGE_HEMI_UNIFORMS,
  consumeBaseColor,
  getBaseEmissive,
  getBaseMetalness,
  getBaseNormal,
  getBaseOutput,
  getBaseRoughness,
  setTslMeta,
} from '../tsl-node-material.mjs'

const plateHorizonTsl = Fn(([ray, px, skyTint, groundTint]) => {
  const az = atan(ray.x, ray.z.add(0.00001))
  const fine = float(1.0).sub(smoothstep(0.045, 0.24, px))
  const ridge = float(0.32)
    .add(sin(az.mul(3.0).add(0.5)).mul(0.072))
    .add(sin(az.mul(9.0)).mul(0.034))
    .add(fine.mul(sin(az.mul(22.0).add(0.7)).mul(0.012).add(sin(az.mul(59.0)).mul(0.007))))
  const y = ray.y.sub(ridge)
  const edge = float(0.009).add(px.mul(0.28))
  const sky = smoothstep(edge.negate(), edge, y)

  const cloud = ray.y.sub(0.70).sub(ray.x.mul(0.10)).add(sin(ray.x.mul(6.0).add(ray.z.mul(2.0))).mul(0.067))
  const strip = cloud.div(float(0.080).add(px.mul(0.20)))
  const wisps = cloud.add(0.17).add(sin(ray.z.mul(14.0).add(ray.x)).mul(0.033))
  const upper = mix(vec3(0.88, 0.94, 1.04), vec3(0.12, 0.19, 0.32), smoothstep(0.0, 0.55, y))
    .add(vec3(0.78, 0.82, 0.87).mul(exp(strip.mul(strip).negate())))
    .add(vec3(0.58).mul(fine).mul(exp(wisps.mul(wisps).mul(-650.0))))
  const lowerBase = mix(vec3(0.002, 0.004, 0.008), vec3(0.075, 0.083, 0.108), smoothstep(0.32, 1.30, y.negate()))
  const bank = ray.y.add(0.87).add(sin(az.mul(4.0)).mul(0.07))
  const lower = lowerBase.add(vec3(0.24, 0.24, 0.26).mul(exp(bank.mul(bank).mul(-82.0))))
  return mix(lower.mul(groundTint), upper.mul(skyTint), sky)
})

const recovery = 0.44

/** Attach once per suit instance, after installing its enamel shader. */
export function attachMirrorPlate(material, unitId = 0) {
  const uActive = uniform(0)
  const uClock = uniform(0)
  const uAge = uniform(new Vector2(1, 1))
  const uSector = uniform(new Vector2())
  const phaseFor = id => ((id * 0.61803398875) % 1) * 9.7
  let phase = phaseFor(unitId)
  let right = -Infinity, left = -Infinity

  // 02D vertex contract: x = ordinary / convertible / permanent seam (0/1/2),
  // y = wearer's right / no impact / left (-1/0/+1), zw = unfolded shoulder map.
  const vMirrorPanel = varying(
    Fn(() => {
      const mp = attribute('mirrorPanel', 'vec4')
      const secondary = abs(mp.y).lessThan(0.5)
      const zw = select(
        secondary,
        vec2(positionGeometry.x.add(positionGeometry.z.mul(0.31)), positionGeometry.y.sub(positionGeometry.z.mul(0.73))).mul(5.0),
        mp.zw,
      )
      const yFade = mp.y.mul(float(0.1).add(smoothstep(-0.7, -0.12, normalGeometry.y).mul(0.9)))
      const my = select(secondary, mp.y, yFade)
      return vec4(mp.x, my, zw.x, zw.y)
    })(),
    'vMirrorPanel',
  )

  const plateActive = vMirrorPanel.x.greaterThan(1.5).or(uActive.greaterThan(0.5).and(vMirrorPanel.x.greaterThan(0.5)))
  const isSeam = uActive.lessThan(0.5)

  const baseColor = consumeBaseColor(material)
  const baseEmissive = getBaseEmissive(material)
  const baseRough = getBaseRoughness(material)
  const baseMetal = getBaseMetalness(material)
  const baseNormal = getBaseNormal(material)
  const prevOutput = getBaseOutput(material)

  // Evaluate impact ripples and pixel footprint unconditionally for WGSL uniform derivative flow.
  const evalImpact = () => {
    const plateUV = vMirrorPanel.zw
    const plateDx = dFdx(plateUV)
    const plateDy = dFdy(plateUV)
    const platePixel = min(float(0.38), max(length(plateDx), length(plateDy)))
    const side = sign(vMirrorPanel.y)
    const age = select(side.lessThan(0.0), uAge.x, uAge.y)
    const exposed = smoothstep(0.12, 0.96, abs(vMirrorPanel.y))
    const impactOn = isSeam.not().and(exposed.greaterThan(0.0)).and(age.lessThan(1.0))

    const p = abs(plateUV)
    const box = max(p.x, p.y)
    const radius = float(0.028).add(smoothstep(0.04, 0.70, box).mul(0.16))
    const blend = max(float(0.0), radius.sub(abs(p.x.sub(p.y))))
    const distanceToHit = box.add(blend.mul(blend).mul(0.25).div(radius))
    const k = clamp(float(0.5).add(p.x.sub(p.y).div(radius).mul(0.5)), 0.0, 1.0)
    const gradient = sign(plateUV).mul(vec2(k, float(1.0).sub(k)))
    const reach = float(0.090).add(age.mul(float(1.84).sub(age.mul(0.46))))
    const fronts = vec3(reach).sub(vec3(0.0, 0.247, 0.494))
    const width = max(float(0.036), platePixel.mul(0.50))
    const d = vec3(distanceToHit).sub(fronts).div(width)
    const bands = exp(d.mul(d).negate()).mul(smoothstep(vec3(0.01), vec3(0.09), fronts)).mul(vec3(1.0, 0.82, 0.60))
    const fade = exposed.mul(float(1.0).sub(smoothstep(0.52, 1.0, age))).mul(min(float(1.0), float(0.14).div(width)))

    const crest = select(impactOn, dot(bands, vec3(1.0)).mul(fade), float(0.0))
    const coreR = max(float(0.073), platePixel.mul(0.80))
    const aa = max(float(0.006), platePixel.mul(0.43))
    const core = select(
      impactOn,
      exposed.mul(float(1.0).sub(smoothstep(coreR.sub(aa), coreR.add(aa), box))).mul(float(1.0).sub(smoothstep(0.28, 0.59, age))),
      float(0.0),
    )

    const sector = select(side.lessThan(0.0), uSector.x, uSector.y)
    const entry = normalize(vec2(float(1.0).sub(abs(sector)).add(0.12), sector.add(0.085)))
    const point = plateUV.sub(entry.mul(coreR.mul(0.32))).div(coreR.mul(0.49))
    const heatBase = exposed.mul(exp(dot(point, point).negate())).mul(float(1.0).sub(smoothstep(0.035, 0.25, age)))
    const along = dot(plateUV, entry)
    const crossDist = dot(plateUV, vec2(entry.y.negate(), entry.x)).div(max(float(0.014), platePixel.mul(0.38)))
    const streak = exp(crossDist.mul(crossDist).negate())
      .mul(smoothstep(0.0, 0.06, along))
      .mul(float(1.0).sub(smoothstep(0.1, 0.78, along)))
      .mul(float(1.0).sub(smoothstep(0.0, 0.21, age)))
    const heat = select(impactOn, heatBase.add(exposed.mul(streak).mul(0.64)), float(0.0))

    const slopeWave = gradient.mul(dot(bands, d).mul(fade).mul(0.63)).sub(gradient.mul(core.mul(0.21)))
    return {plateUV, plateDx, plateDy, platePixel, side, impactOn, crest, core, heat, slopeWave}
  }

  material.colorNode = Fn(() => {
    const mirrorCol = select(isSeam, vec3(0.45, 0.48, 0.53), vec3(0.944, 0.966, 0.994))
    return vec4(select(plateActive, mirrorCol, baseColor.rgb), baseColor.a)
  })()

  material.emissiveNode = Fn(() => select(plateActive, vec3(0.0), baseEmissive))()
  material.metalnessNode = Fn(() => select(plateActive, float(1.0), baseMetal))()
  material.roughnessNode = Fn(() => select(plateActive, select(isSeam, float(0.13), float(0.067)), baseRough))()

  material.normalNode = Fn(() => {
    const {plateUV, plateDx, plateDy, side, impactOn, slopeWave} = evalImpact()
    const plateQx = dFdx(positionView.negate())
    const plateQy = dFdy(positionView.negate())
    const nGeom = normalViewGeometry
    const xAxis = cross(plateQy, nGeom)
    const yAxis = cross(nGeom, plateQx)
    const gradU = xAxis.mul(plateDx.x).add(yAxis.mul(plateDy.x))
    const gradV = xAxis.mul(plateDx.y).add(yAxis.mul(plateDy.y))
    const invScale = inverseSqrt(max(float(1e-12), max(dot(gradU, gradU), dot(gradV, gradV))))

    const t = uClock.add(side.mul(1.61))
    let slope = vec2(
      sin(plateUV.x.mul(3.3).add(plateUV.y.mul(2.6)).sub(t.mul(1.79))).mul(0.041),
      cos(plateUV.y.mul(4.1).sub(plateUV.x.mul(1.5)).add(t.mul(1.63))).mul(0.059),
    ).add(clamp(plateUV, vec2(-1.0), vec2(1.0)).mul(0.135))
    slope = select(isSeam, slope.mul(0.55), slope)
    slope = select(impactOn, slope.add(slopeWave), slope)

    const mirrorN = normalize(nGeom.add(gradU.mul(slope.x).add(gradV.mul(slope.y)).mul(invScale)))
    return select(plateActive, mirrorN, baseNormal)
  })()

  material.outputNode = Fn(() => {
    const base = prevOutput
    const {platePixel, crest, core, heat} = evalImpact()
    const ray = transformNormalByInverseViewMatrix(
      reflect(positionViewDirection.negate(), normalView),
      cameraViewMatrix,
    )
    const skyTint = clamp(vec3(0.52).add(STAGE_HEMI_UNIFORMS.skyColor.mul(0.42)), vec3(0.55), vec3(1.3))
    const groundTint = clamp(vec3(0.62).add(STAGE_HEMI_UNIFORMS.groundColor.mul(0.42)), vec3(0.63), vec3(1.2))
    const horizon = plateHorizonTsl(ray, platePixel, skyTint, groundTint)
    // Analytic distant sky reflection blended with direct specular glints from PBR lighting.
    let mirrorOut = base.rgb.mul(0.14).add(horizon.mul(diffuseColor.rgb))
    mirrorOut = mirrorOut.add(vec3(1.04, 1.21, 1.45).mul(crest))
    mirrorOut = mix(mirrorOut, vec3(0.002, 0.003, 0.005), core)
    mirrorOut = mirrorOut.add(vec3(4.4, 1.62, 0.34).mul(heat))
    return vec4(select(plateActive, mirrorOut, base.rgb), base.a)
  })()

  setTslMeta(material, {
    mirrorPlate: {
      plateEquipped: uActive,
      plateClock: uClock,
      plateAge: uAge,
      plateSector: uSector,
    },
    outputStage: 'mirrorPlate',
  })

  return {
    // A detached shader warmup has no wearer. Transfer it once with the
    // actual phase, never an impact clock from another unit.
    bindWearer(id) {
      phase = phaseFor(id)
      uClock.value = 0
      uSector.value.set(0,0)
      this.equip(false)
    },
    equip(enabled) {
      uActive.value = enabled ? 1 : 0
      if (!enabled) {
        right = left = -Infinity
        uAge.value.set(1, 1)
      }
    },
    absorb(time, side) {
      if (!uActive.value) return
      // Use the supplied sector only. Axial shots disturb the older side.
      const entry = side === 'back' ? -1 : side === 'front' ? 1 : 0
      if (side === 'left' || (side !== 'right' && left < right)) {
        left = time
        uSector.value.y = entry
        uAge.value.y = 0
      } else {
        right = time
        uSector.value.x = entry
        uAge.value.x = 0
      }
    },
    update(time) {
      uClock.value = time + phase
      // Event time can lead the interpolated presentation by one sim tick.
      uAge.value.set(
        Math.min(1, Math.max(0, (time - right) / recovery)),
        Math.min(1, Math.max(0, (time - left) / recovery)),
      )
    },
  }
}
