import {DataTexture, NearestFilter, RGBAFormat, RedFormat, UnsignedByteType, Vector3, Vector4} from 'three'
import {
  Fn,
  If,
  abs,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  floor,
  fract,
  int,
  ivec2,
  length,
  max,
  min,
  mix,
  mod,
  normalWorld,
  normalize,
  output,
  pow,
  select,
  sin,
  smoothstep,
  texture,
  textureSize,
  transformNormalByInverseViewMatrix,
  transformNormalByViewMatrix,
  uniform,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {BIOMES} from './atlas-biomes.mjs'
import {sourceTexture, createSourceSamplingTsl} from './source-ground.mjs'
import {buildBasaltMaterial} from './terrain/materials.mjs'
import {buildCoastalSurfaceMaterial, buildOceanMaterial} from './coastal/materials.mjs'
import {
  STAGE_LIGHT_UNIFORMS,
  asUniformNode,
  captureEnvShadowMask,
  displayFromLinear,
  extractCombatPointLight,
  getEnvMeta,
  linearFromDisplay,
  safeCloneEnvMaterial,
} from './tsl-material.mjs'

// Row-major order of tools/art/environment/atlas/surfaces/items.json.
export const surfaceIds = Object.freeze([
  'G01-01', 'G02-01', 'G03-01', 'G03-02', 'G04-01', 'G05-01',
  'G05-02', 'G06-01', 'G06-02', 'G07-01', 'G08-01', 'G09-01',
  'G10-01', 'G11-01', 'G11-02', 'G12-01', 'G13-01', 'G14-01',
  'G15-01', 'G16-01', 'G17-01', 'G18-01', 'G19-01', 'G19-02',
  'G20-01', 'G20-02', 'G21-01', 'G22-01', 'G22-02', 'G23-01',
  'G24-01', 'G25-01', 'G26-01', 'G26-02', 'G27-01', 'G28-01',
])

function slot(id) {
  const n = surfaceIds.indexOf(id)
  if (n < 0) throw Error('未知地表款号 ' + id)
  return n
}

const S_G03_01 = slot('G03-01'), S_G03_02 = slot('G03-02'), S_G08_01 = slot('G08-01')
const S_G10_01 = slot('G10-01'), S_G14_01 = slot('G14-01'), S_G15_01 = slot('G15-01')
const S_G24_01 = slot('G24-01'), S_G25_01 = slot('G25-01'), S_G27_01 = slot('G27-01')
const S_DESERT_DEPOSITS = slot(BIOMES.desert.deposits)

// Display exposure, neutral mineral fraction, film retention, compression.
// Values belong to the surface, never to the player's colour or emissive VFX.
const finish = {
  jungle:   [.96, .19, .58, .74],
  badlands: [.90, .24, .62, .97],
  orbital:  [1.05,.04, .96, .23],
  facility: [1.02,.08, .94, .30],
  volcanic: [1.04,.12, .78, .47],
  desert:   [.87, .23, .42, 1.0],
  glacier:  [.96, .06, .82, .46],
  twilight: [1.02,.10, .76, .54],
}

const isSlotF = (fNode, id) => abs(fNode.sub(float(id))).lessThan(0.5)

// World width per 496-texel repeat. Independent spans and a continuous
// blend field keep the contacts off the UV seams.
const dimensions = {
  jungle: [436, 269, 353],
  badlands: [367, 279, 247], orbital: [296, 314, 372], facility: [249, 346, 281],
  volcanic: [534, 346, 305], desert: [623, 359, 438], glacier: [393, 497, 297], twilight: [535, 479, 324],
}

function makeDummyRgba() {
  const tex = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, RGBAFormat)
  tex.needsUpdate = true
  return tex
}

function makeDummySource() {
  const tex = new DataTexture(new Uint8Array([255]), 1, 1, RedFormat, UnsignedByteType)
  tex.minFilter = tex.magFilter = NearestFilter
  tex.generateMipmaps = false
  tex.flipY = false
  tex.needsUpdate = true
  return tex
}

function createAtlasSamplers(u) {
  const uAtlasColor = u.atlasColor
  const uAtlasNormal = u.atlasNormal
  const uAtlasMask = u.atlasMask
  const uPropContact = u.propContact
  const uPropArea = u.propArea
  const uSourceGrid = u.sourceGrid
  const nativeSlots = u.nativeSlots
  const uSourceEnabled = u.sourceEnabled
  const uWaterDamp = u.waterDamp
  const uAtlasSlots = u.atlasSlots
  const uAtlasSpan = u.atlasSpan

  const seatShade = Fn(([worldXZ]) => {
    const st = worldXZ.div(uPropArea.xy)
    const inBounds = st.x.greaterThanEqual(0.0).and(st.y.greaterThanEqual(0.0))
      .and(st.x.lessThanEqual(1.0)).and(st.y.lessThanEqual(1.0))
    const shade = uPropContact.sample(clamp(st, vec2(0.0), vec2(1.0))).level(0).rg
    return select(inBounds, float(1.0).sub(max(shade.x, shade.y.mul(uPropArea.z)).mul(0.44)), float(1.0))
  })

  const sourceAt = Fn(([cell]) => {
    const sz = ivec2(textureSize(uSourceGrid))
    const out = int(255).toVar()
    const inBounds = cell.x.greaterThanEqual(0).and(cell.y.greaterThanEqual(0))
      .and(cell.x.lessThan(sz.x)).and(cell.y.lessThan(sz.y))
    If(inBounds, () => {
      out.assign(int(uSourceGrid.load(cell).r.mul(255.0).add(0.5)))
    })
    return out
  })

  const sourceLiquid = id => id.equal(S_G03_01).or(id.equal(S_G03_02)).or(id.equal(S_G24_01))
  const sourceBasin = id => sourceLiquid(id).or(id.equal(S_G08_01)).or(id.equal(S_G14_01)).or(id.equal(S_G15_01))

  const bedGradientXZ = slope => vec3(slope.x, dot(slope, vec2(0.44, -0.61)), slope.y)
  const atlasDifferential = delta => clamp(delta.mul(496.0), vec2(-7.5), vec2(7.5)).div(3072.0)

  const bedGradient = (id, coord, dxIn, dyIn) => {
    const tile = vec2(mod(id, 6.0), floor(id.div(6.0)))
    const uv = tile.mul(512.0).add(8.0).add(fract(coord).mul(496.0)).div(3072.0)
    const dx = atlasDifferential(dxIn)
    const dy = atlasDifferential(dyIn)
    const pigment = uAtlasColor.sample(uv).grad(dx, dy).rgb
    // fields.py packs a unit (x, z, up) vector. Divide by up to
    // recover the slope before blending brushes in terrain space.
    const packed = uAtlasNormal.sample(uv).grad(dx, dy).rgb.mul(2).sub(1)
    const slope = packed.rg.div(max(.52, packed.b))
    const surfRaw = uAtlasMask.sample(uv).grad(dx, dy).rgb
    const surface = vec3(surfRaw.r, surfRaw.g, max(0.0, surfRaw.b.sub(0.025)))
    return {pigment, gradient: bedGradientXZ(slope), surface}
  }

  const bedRead = (id, coord) => bedGradient(id, coord, dFdx(coord), dFdy(coord))
  const bedLuma = c => dot(c, vec3(0.24, 0.67, 0.09))
  const bedMix = (a, b, t) => ({
    pigment: mix(a.pigment, b.pigment, t),
    gradient: mix(a.gradient, b.gradient, t),
    surface: mix(a.surface, b.surface, t),
  })
  const bedBump = (n, grad) => normalize(n.add(grad.sub(n.mul(dot(n, grad))).mul(0.84)))

  const basinRead = (id, pos, span, dx, dy) => bedGradient(id, pos.div(span), dx.div(span), dy.div(span))

  const atlasChannel = Fn(([id, pos, t, shoreAmount, shadowAmount, old, running, dx, dy]) => {
    const edge = vec2(sin(pos.y.mul(0.046).add(pos.x.mul(0.017)).add(t.mul(0.63))), sin(pos.x.mul(0.025).sub(pos.y.mul(0.027)).add(t.mul(0.84))))
    const ripple = vec2(sin(pos.x.mul(0.097).add(edge.y).sub(t.mul(0.44))), cos(pos.y.mul(0.061).add(edge.x.mul(0.67)).add(t.mul(0.58))))
    const driftUV = pos.add(edge.mul(5.2)).add(ripple.mul(1.7))
    const damping = float(1.0).sub(uWaterDamp.mul(0.14))
    const parallax = cameraPosition.xz
    const srcOn = uSourceEnabled.greaterThan(0.5)
    const out = vec3(0.0).toVar()

    If(isSlotF(id, S_G03_01), () => {
      const lagoon = basinRead(id, pos.add(edge.mul(1.77)).add(ripple.mul(0.52)), 488.0, dx, dy)
      const n = normalize(vec3(lagoon.gradient.x.add(edge.x.mul(0.038)), 1.0, lagoon.gradient.z.add(ripple.y.mul(0.046))))
      const glint = pow(max(0.0, dot(n, normalize(vec3(-0.17, 1.0, 0.09)))), 84.0)
      const still = lagoon.pigment.mul(vec3(0.79, 0.98, 0.85)).mul(float(0.64).add(shadowAmount.mul(0.36)))
        .add(vec3(0.084, 0.135, 0.13).mul(glint).mul(shadowAmount))
      If(srcOn, () => {
        const deep = select(isSlotF(uAtlasSlots.w, S_G27_01), vec3(0.056, 0.065, 0.125), vec3(0.125, 0.155, 0.263))
        out.assign(
          deep.mul(float(0.72).add(bedLuma(still).mul(0.44)).add(shadowAmount.mul(0.31)))
            .add(vec3(0.076, 0.091, 0.134).mul(glint))
            .add(vec3(0.06, 0.074, 0.126).mul(shoreAmount))
            .add(old.mul(0.12)),
        )
      }).Else(() => {
        out.assign(mix(old, still, float(0.72).sub(shoreAmount.mul(0.26)).mul(damping)))
      })
    }).ElseIf(isSlotF(id, S_G08_01), () => {
      const space = basinRead(id, pos.sub(parallax.mul(0.54)), 889.0, dx, dy)
      const dust = basinRead(id, pos.sub(parallax.mul(0.18)).add(vec2(t.mul(0.49), t.mul(0.12))), 674.0, dx, dy)
      const field = space.pigment.mul(float(0.78).add(space.surface.z.mul(0.29)))
        .add(dust.pigment.mul(float(0.23).add(dust.surface.z.mul(0.77))))
      out.assign(field.add(vec3(0.033, 0.064, 0.113).mul(shoreAmount)))
    }).ElseIf(isSlotF(id, S_G14_01), () => {
      const shaft = pos.sub(parallax.mul(0.029))
      const pipes = basinRead(id, shaft, 416.0, dx, dy)
      const works = basinRead(id, vec2(shaft.y, shaft.x).sub(vec2(parallax.y, parallax.x).mul(0.052)).add(103.0), 517.0, dx, dy)
      const aperture = smoothstep(0.087, 0.44, pipes.surface.y)
      const lift = clamp(float(1.0).add(dot(pipes.gradient.xz, vec2(-0.53, -0.35))), 0.54, 1.39)
      const base = mix(works.pigment.mul(0.27), pipes.pigment.mul(0.67).mul(lift), aperture)
      const beacon = float(0.91).add(sin(t.mul(1.9).add(floor(shaft.y.div(166.0)))).mul(0.09))
      out.assign(base.mul(float(0.57).add(shadowAmount.mul(0.43))).mul(damping).add(pipes.pigment.mul(pipes.surface.z).mul(beacon)))
    }).ElseIf(isSlotF(id, S_G25_01), () => {
      const ice = basinRead(id, pos, 467.0, dx, dy)
      const below = basinRead(id, pos.sub(parallax.mul(0.012)).add(ice.gradient.xz.mul(7.0)), 791.0, dx, dy)
      let floe = mix(ice.pigment, below.pigment, 0.19)
      const glint = pow(clamp(float(0.63).add(ripple.x.mul(0.26)).add(ice.gradient.z.mul(0.67)), 0.0, 1.0), 8.0)
      floe = floe.mul(vec3(0.56, 0.71, 0.86)).add(vec3(0.06, 0.12, 0.15).mul(glint)).add(vec3(0.13, 0.19, 0.22).mul(shoreAmount))
      out.assign(floe.mul(float(0.65).add(shadowAmount.mul(0.35))).mul(damping))
    }).ElseIf(isSlotF(id, S_G15_01), () => {
      const melt = basinRead(id, driftUV.add(vec2(-1.9, 4.3).mul(t)).add(running.mul(6.0)), 472.0, dx, dy)
      const vents = basinRead(id, vec2(driftUV.y, driftUV.x).add(vec2(2.9, -1.7).mul(t)), 849.0, dx, dy)
      const heat = smoothstep(0.08, 0.83, melt.surface.z.mul(0.86).add(vents.surface.z.mul(0.42)).add(edge.y.mul(0.12)))
      If(srcOn, () => {
        const glow = pow(heat, 4.0).mul(smoothstep(0.25, 0.94, vents.surface.z.add(melt.surface.z.mul(0.29))))
        const ash = melt.pigment.mul(vec3(0.14, 0.094, 0.098)).add(vec3(0.056, 0.035, 0.038))
        out.assign(ash.add(vec3(0.71, 0.092, 0.012).mul(glow)).add(vec3(0.14, 0.136, 0.028).mul(pow(glow, 7.0))))
      }).Else(() => {
        let base = mix(melt.pigment.mul(0.71), vec3(1.0, 0.23, 0.026), heat)
        base = base.add(vec3(0.32, 0.39, 0.17).mul(heat).mul(heat).mul(float(0.82).add(ripple.y.mul(0.17))))
        out.assign(base.mul(float(1.0).sub(shoreAmount.mul(0.31))).mul(float(0.83).add(max(shadowAmount, heat).mul(0.17))))
      })
    }).ElseIf(isSlotF(id, S_G24_01), () => {
      const pool = basinRead(id, pos.add(edge.mul(0.52)).add(running.mul(2.5)).add(vec2(-0.42, 0.58).mul(t)), 386.0, dx, dy)
      const n = normalize(vec3(pool.gradient.x.add(edge.y.mul(0.04)), 1.0, pool.gradient.z.add(ripple.x.mul(0.04))))
      const glint = pow(max(0.0, dot(n, normalize(vec3(-0.14, 1.0, 0.12)))), 91.0)
      const oil = pool.pigment.mul(vec3(0.69, 0.72, 0.81))
        .add(vec3(0.136, 0.159, 0.223).mul(glint).mul(float(0.51).add(ripple.y.mul(0.39))).mul(shadowAmount))
      out.assign(oil.mul(float(1.0).sub(shoreAmount.mul(0.36))).add(vec3(0.052, 0.041, 0.053).mul(shoreAmount)))
    }).ElseIf(isSlotF(id, S_G27_01), () => {
      const abyss = basinRead(id, pos.sub(parallax.mul(0.047)).add(edge.mul(2.3)), 409.0, dx, dy)
      const pulse = float(0.64).add(sin(t.mul(1.4).add(pos.y.mul(0.031)).add(edge.x.mul(0.37))).mul(0.36))
      const rift = vec3(0.013, 0.025, 0.075).add(abyss.pigment.mul(vec3(0.18, 0.16, 0.28)))
        .add(vec3(0.21, 0.48, 0.84).mul(abyss.surface.z).mul(pulse))
      out.assign(rift.add(vec3(0.072, 0.109, 0.18).mul(shoreAmount)))
    }).Else(() => {
      const flow = basinRead(id, driftUV.add(running.mul(21.0)).add(vec2(-1.5, 8.3).mul(t)), 398.0, dx, dy)
      const stream = flow.pigment.mul(float(0.56).add(shadowAmount.mul(0.51))).mul(vec3(1.23, 0.88, 0.75))
      If(srcOn, () => {
        out.assign(mix(vec3(0.102, 0.13, 0.218).add(stream.mul(vec3(0.27, 0.17, 0.31))), old, 0.14))
      }).Else(() => {
        out.assign(mix(old, stream, damping.mul(0.41).mul(float(1.0).sub(shoreAmount.mul(0.53)))))
      })
    })
    return out
  })

  const atlasRock = (world, n, face, cliff, shift) => {
    const pos = world.add(vec3(shift.x, shift.y, shift.y.mul(0.6).sub(shift.x.mul(0.8)))).div(uAtlasSpan.z)
    const dx = dFdx(pos)
    const dy = dFdy(pos)
    const rockPig = vec3(0.0).toVar()
    const rockSurf = vec3(0.0).toVar()
    const rockGrad = vec3(0.0).toVar()
    If(cliff.greaterThan(0.0), () => {
      const facade=uSourceGrid.sample(world.xz.div(vec2(textureSize(uSourceGrid)).mul(16))).level(0).a
      const stone=(uv,dx,dy)=>{
        const base=bedGradient(uAtlasSlots.z,uv,dx,dy)
        const pigment=base.pigment.toVar(),gradient=base.gradient.toVar(),surface=base.surface.toVar()
        If(nativeSlots.x.greaterThanEqual(0).and(facade.greaterThan(.001)),()=>{
          const other=bedGradient(nativeSlots.x,uv,dx,dy)
          const weight=smoothstep(.08,.92,facade)
          pigment.assign(mix(pigment,other.pigment,weight))
          gradient.assign(mix(gradient,other.gradient,weight))
          surface.assign(mix(surface,other.surface,weight))
        })
        return {pigment,gradient,surface}
      }
      const w0 = clamp(abs(n), face.mul(0.4), face.mul(2.0))
      const w2 = w0.mul(w0)
      const w4 = max(w2.mul(w2).sub(0.001), vec3(0.0))
      const w = w4.div(max(dot(w4, vec3(1.0)), 1e-6))
      If(w.x.greaterThan(0.0), () => {
        const side = stone(pos.zy, dx.zy, dy.zy)
        rockPig.addAssign(side.pigment.mul(w.x))
        rockSurf.addAssign(side.surface.mul(w.x))
        rockGrad.y.addAssign(side.gradient.z.mul(w.x))
        rockGrad.z.addAssign(side.gradient.x.mul(w.x))
      })
      If(w.y.greaterThan(0.0), () => {
        const cap = stone(pos.xz, dx.xz, dy.xz)
        rockPig.addAssign(cap.pigment.mul(w.y))
        rockSurf.addAssign(cap.surface.mul(w.y))
        rockGrad.x.addAssign(cap.gradient.x.mul(w.y))
        rockGrad.z.addAssign(cap.gradient.z.mul(w.y))
      })
      If(w.z.greaterThan(0.0), () => {
        const front = stone(pos.xy, dx.xy, dy.xy)
        rockPig.addAssign(front.pigment.mul(w.z))
        rockSurf.addAssign(front.surface.mul(w.z))
        rockGrad.x.addAssign(front.gradient.x.mul(w.z))
        rockGrad.y.addAssign(front.gradient.z.mul(w.z))
      })
    })
    return {pigment: rockPig, gradient: rockGrad, surface: rockSurf}
  }

  function createAtlasLand({wetNoise, terrainTime, atlasGround, atlasPowderVar}) {
    const srcSamplers = atlasGround
      ? createSourceSamplingTsl({
        slot,
        uAtlasSlots,
        uAtlasWaterLevel: u.atlasWaterLevel,
        uTerrainTime: terrainTime,
        wetNoise,
        bedGradient,
        bedMix,
        bedLuma,
        sourceAt,
        brushStride: u.brushStride,
        nativeSlots,
        brushShift: xz => uSourceGrid.sample(xz.div(vec2(textureSize(uSourceGrid)).mul(16))).level(0)
          .gb.mul(255).sub(127.5).mul(.25),
        sourceLiquid,
        sourceBasin,
        atlasChannel,
      })
      : null

    return (world, n, cliff, compact) => {
      const area = abs(cross(dFdx(world), dFdy(world)))
      const magnitude = length(area)
      const face = select(magnitude.greaterThan(1e-8), area.div(max(magnitude, 1e-8)), abs(n))
      const p = world.xz.add(vec2(0.44, -0.61).mul(world.y))
      const span = vec2(wetNoise(p.mul(0.0023).add(13.76)), wetNoise(p.mul(0.0049).sub(19.49))).sub(0.5)
      const patchUv = p.add(span.mul(61.0))
      const drift = wetNoise(patchUv.mul(0.00635).add(3.132))
      const grain = wetNoise(p.mul(0.247))
      const breakUp = drift.mul(0.56)
        .add(wetNoise(patchUv.mul(0.021)).mul(0.25))
        .add(wetNoise(p.mul(0.068)).mul(0.13))
        .add(grain.mul(0.06))
      const warp = vec2(wetNoise(p.mul(0.011)), wetNoise(p.mul(0.019).add(span.mul(0.41)))).sub(0.5)

      const powder = isSlotF(uAtlasSlots.x, S_G10_01)
      const rawMainUV = patchUv.add(warp.mul(7.0)).div(uAtlasSpan.x)
      const mainUV = select(powder, vec2(0.25, 0.125).add(vec2(0.143, 0.071).mul(sin(rawMainUV.mul(6.283).add(span.mul(2.0))))), rawMainUV)
      const a0 = bedRead(uAtlasSlots.x, mainUV)

      // GLSL mat2(.8, -.6, .6, .8) * v = (.8*v.x + .6*v.y, -.6*v.x + .8*v.y)
      // transpose(turn) * g = (.8*g.x - .6*g.y, .6*g.x + .8*g.y)
      const bIn = p.sub(span.mul(25.0)).add(warp.mul(3.0))
      const bCoord = vec2(bIn.x.mul(0.8).add(bIn.y.mul(0.6)), bIn.x.mul(-0.6).add(bIn.y.mul(0.8))).div(uAtlasSpan.y)
      const b0 = bedRead(uAtlasSlots.y, bCoord)
      const bGradInit = bedGradientXZ(vec2(b0.gradient.x.mul(0.8).sub(b0.gradient.z.mul(0.6)), b0.gradient.x.mul(0.6).add(b0.gradient.z.mul(0.8))))

      const wall0 = atlasRock(world, n, face, cliff, span.mul(26.0).add(warp.mul(3.0)))
      const finesCoord = patchUv.add(warp.mul(13.0)).div(423.0)
      const finesDx = dFdx(finesCoord)
      const finesDy = dFdy(finesCoord)

      const aPig = a0.pigment.toVar(), aGrad = a0.gradient.toVar(), aSurf = a0.surface.toVar()
      const bPig = b0.pigment.toVar(), bGrad = bGradInit.toVar(), bSurf = b0.surface.toVar()
      const wPig = wall0.pigment.toVar(), wGrad = wall0.gradient.toVar(), wSurf = wall0.surface.toVar()
      const blend = smoothstep(0.409, 0.708, breakUp.add(bedLuma(bPig).sub(0.33).mul(0.17)).sub(compact.mul(0.107))).toVar()

      If(powder, () => {
        const stain = clamp(aPig.r.sub(aPig.b).mul(0.62).add(aSurf.r.mul(0.7)), 0.0, 1.0)
        const flakes = grain.mul(0.43).add(wetNoise(p.mul(0.091)).mul(0.34)).add(wetNoise(p.mul(0.356)).mul(0.23))
        const dust = flakes.mul(0.54).add(drift.mul(0.25)).add(stain.mul(0.21))
        If(isSlotF(uAtlasSlots.w, S_G08_01), () => {
          aPig.assign(mix(vec3(0.125, 0.153, 0.203), vec3(0.364, 0.436, 0.513), dust))
          bPig.assign(vec3(0.66, 0.823, 1.0).mul(bedLuma(bPig)))
          wPig.mulAssign(vec3(0.66, 0.79, 1.03))
        }).Else(() => {
          aPig.assign(mix(vec3(0.194, 0.152, 0.128), vec3(0.422, 0.367, 0.309), dust))
          aPig.assign(mix(aPig, vec3(0.521, 0.25, 0.125), smoothstep(0.55, 0.75, stain.add(span.x.mul(0.25))).mul(0.7)))
          bPig.mulAssign(vec3(0.97, 0.83, 0.73))
          wPig.mulAssign(vec3(0.83, 0.738, 0.68))
        })
        aSurf.y.assign(float(0.28).add(flakes.mul(0.26)))
        aSurf.x.assign(float(0.46).add(stain.mul(0.32)))
        blend.assign(float(0.09).add(blend.mul(0.41)))
      }).ElseIf(isSlotF(uAtlasSlots.w, S_G03_01), () => {
        const lowland = float(1.0).sub(smoothstep(-14.0, 29.0, world.y))
        const fray = wetNoise(p.mul(0.071).add(warp.mul(0.3))).sub(0.5).mul(0.22).add(grain.sub(0.5).mul(0.12))
        const cover = drift.mul(0.54).add(breakUp.mul(0.46)).add(fray).sub(compact.mul(0.17)).sub(lowland.mul(0.082))
        blend.assign(smoothstep(0.297, 0.546, cover.add(bedLuma(bPig).sub(0.34).mul(0.063))))
        aPig.mulAssign(vec3(0.89, 0.891, 0.785))
        aSurf.x.assign(min(aSurf.x, float(0.59).sub(lowland.mul(0.18))))
        bPig.mulAssign(vec3(0.65, 0.84, 0.73))
        wPig.assign(mix(wPig.mul(vec3(0.74, 0.84, 0.80)), bPig, blend.mul(0.32)))
      }).ElseIf(isSlotF(uAtlasSlots.w, S_G15_01), () => {
        const heat = aSurf.z.mul(float(0.78).add(sin(terrainTime.mul(1.39).add(drift.mul(4.0))).mul(0.12)))
        aPig.assign(mix(aPig.mul(vec3(0.94, 0.878, 0.94)), vec3(0.72, 0.216, 0.047), heat.mul(0.72)))
        aSurf.z.assign(heat.mul(0.29))
        bPig.mulAssign(vec3(0.73, 0.66, 0.69))
        wPig.mulAssign(vec3(0.645, 0.617, 0.711))
      }).ElseIf(isSlotF(uAtlasSlots.w, S_G25_01), () => {
        aPig.mulAssign(vec3(0.74, 0.825, 0.87))
        bPig.mulAssign(vec3(0.78, 0.85, 0.88))
        wPig.assign(mix(wPig.mul(vec3(0.74, 0.93, 1.21)), aPig, drift.mul(0.37)))
      }).ElseIf(isSlotF(uAtlasSlots.w, S_G27_01), () => {
        bPig.mulAssign(vec3(0.89, 0.96, 1.16))
        wPig.mulAssign(vec3(0.76, 0.69, 0.914))
        aSurf.z.mulAssign(float(0.56).add(sin(terrainTime.mul(0.86).add(drift.mul(5.0))).mul(0.19)))
      }).ElseIf(isSlotF(uAtlasSlots.w, S_G24_01), () => {
        const hollow = wetNoise(p.mul(0.00192).add(span.mul(0.58))).mul(0.47)
          .add(float(1.0).sub(drift).mul(0.28))
          .add(float(1.0).sub(smoothstep(-12.0, 55.0, world.y)).mul(0.25))
        const fines = bedGradient(float(S_DESERT_DEPOSITS), finesCoord, finesDx, finesDy)
        const ft = smoothstep(0.46, 0.67, hollow.add(grain.sub(0.5).mul(0.05)))
        aPig.assign(mix(aPig, fines.pigment, ft))
        aGrad.assign(mix(aGrad, fines.gradient, ft))
        aSurf.assign(mix(aSurf, fines.surface, ft))
        aPig.mulAssign(vec3(0.90, 0.873, 0.81))
        bPig.mulAssign(vec3(0.88, 0.81, 0.75))
      }).Else(() => {
        aPig.mulAssign(vec3(1.024, 0.936, 0.84))
        bPig.mulAssign(vec3(0.94, 0.87, 0.76))
      })

      const soilBase = bedMix(
        {pigment: aPig, gradient: aGrad, surface: aSurf},
        {pigment: bPig, gradient: bGrad, surface: bSurf},
        blend,
      )
      // Reuse the existing world-space samples at three scales. Compacted
      // routes lose loose fines, while sheltered edges keep rough grains.
      const response = u.atlasFinish
      const compression = smoothstep(.25,.82,compact.mul(.76).add(breakUp.mul(.48))).mul(response.w)
      const fines = smoothstep(.27,.73,breakUp.add(span.y.mul(.21)))
      const wear = float(.84).add(fines.mul(.17)).add(grain.mul(.13)).sub(compression.mul(.13))
      const pigment = mix(soilBase.pigment,vec3(bedLuma(soilBase.pigment)),response.y)
      const roughness = clamp(soilBase.surface.x.add(fines.mul(.09)).sub(compression.mul(.21)),.16,1)
      const soil = {
        pigment: pigment.mul(wear).mul(response.x),
        gradient: soilBase.gradient.mul(float(1.24).sub(compression.mul(.47))),
        surface: vec3(roughness,soilBase.surface.yz),
      }
      // Bedding follows elevation across neighbouring faces rather than UV seams.
      const fold = world.y.mul(.29).add(world.x.mul(.023)).sub(world.z.mul(.017)).add(drift.mul(4)).add(grain.mul(.38))
      const seam = smoothstep(.62,.98,sin(fold)).mul(.19)
      const wall = {pigment: wPig.mul(float(1.02).sub(seam)), gradient: wGrad.mul(1.17), surface: wSurf}

      if (atlasGround && srcSamplers) {
        const outPig = vec3(0.0).toVar()
        const outGrad = vec3(0.0).toVar()
        const outSurf = vec3(0.0).toVar()
        If(uSourceEnabled.greaterThan(0.5), () => {
          const sl = srcSamplers.sourceLand(world, p.add(span.mul(31.0)).add(warp.mul(7.0)), warp, breakUp.mul(0.62).add(grain.mul(0.38)), cliff, face.y, soil, wall, atlasPowderVar)
          outPig.assign(sl.pigment)
          outGrad.assign(sl.gradient)
          outSurf.assign(sl.surface)
        }).Else(() => {
          if (atlasPowderVar) {
            If(isSlotF(uAtlasSlots.w, S_G25_01), () => {
              atlasPowderVar.assign(float(1.0).sub(cliff))
            })
          }
          const m = bedMix(soil, wall, cliff)
          outPig.assign(m.pigment)
          outGrad.assign(m.gradient)
          outSurf.assign(m.surface)
        })
        return {pigment: outPig, gradient: outGrad, surface: outSurf}
      }

      return bedMix(soil, wall, cliff)
    }
  }

  return {seatShade, sourceAt, sourceLiquid, sourceBasin, bedBump, atlasChannel, createAtlasLand}
}

// Single scattering GGX with Schlick Fresnel and correlated Smith visibility.
// The atlas already supplies base colour, roughness, metal and relief. Work
// in linear light, with the same sun and shadow as the surrounding meshes.
const bedSpecular = Fn(([n, v, l, h, roughness, f0]) => {
  const nl = clamp(dot(n, l), 0, 1)
  const nv = clamp(dot(n, v), .045, 1)
  const nh = clamp(dot(n, h), 0, 1)
  const a = roughness.mul(roughness)
  const a2 = a.mul(a)
  const den = nh.mul(nh).mul(a2.sub(1)).add(1)
  const distribution = a2.div(max(.00002, den.mul(den).mul(Math.PI)))
  const visibility = float(.5).div(max(.003, mix(nl.mul(nv).mul(2), nl.add(nv), a)))
  const f = pow(clamp(dot(v, h), 0, 1).oneMinus(), 5)
  return mix(f0, vec3(1), f).mul(distribution.mul(visibility).mul(nl))
})

function variant(original, uniforms, role, flat, river) {
  const samplers = createAtlasSamplers(uniforms)
  const uSourceEnabled = uniforms.sourceEnabled
  const uAtlasSlots = uniforms.atlasSlots

  if (role === 'liquid') {
    const meta = getEnvMeta(original)
    const evalBasinTint = (pos, time, shoreAmount, shadowAmount, oldColour, running, riverData, slip, wash, sunlit) => {
      const dx = dFdx(pos)
      const dy = dFdy(pos)
      const basinId = uAtlasSlots.w.toVar()
      If(uSourceEnabled.greaterThan(0.5), () => {
        const mapped = samplers.sourceAt(ivec2(floor(pos.div(16.0))))
        If(isSlotF(basinId, S_G27_01), () => { basinId.assign(float(S_G03_01)) })
        If(samplers.sourceBasin(mapped).or(mapped.equal(S_G25_01)), () => { basinId.assign(float(mapped)) })
      })
      const liquidTint = samplers.atlasChannel(basinId, pos, time, shoreAmount, shadowAmount, oldColour, running, dx, dy).toVar()
      if (river && riverData && slip && wash && sunlit) {
        If(uSourceEnabled.greaterThan(0.5).and(samplers.sourceLiquid(int(basinId.add(0.5)))), () => {
          const shallows = float(1.0).sub(smoothstep(1.0, 14.0, abs(riverData.z)))
          const froth = float(1.0).sub(smoothstep(0.4, 4.8, abs(riverData.z.add(slip.mul(3.6)))))
          liquidTint.mulAssign(float(1.0).sub(shallows.mul(0.25)))
          liquidTint.addAssign(vec3(0.15, 0.205, 0.23).mul(froth).mul(smoothstep(0.31, 0.76, wash.add(slip.mul(0.14)))).mul(float(0.43).add(sunlit.mul(0.57))))
        })
      }
      return liquidTint
    }

    if (meta.liquidKind === 'flat') {
      const copy = safeCloneEnvMaterial(original)
      const shadowMask = captureEnvShadowMask(copy)
      const pos = meta.waterPosNode
      const time = meta.waterTimeNode
      copy.outputNode = Fn(() => {
        const baseOut = output
        const oldDisp = displayFromLinear(baseOut.rgb)
        const tint = evalBasinTint(pos, time, float(0.0), shadowMask, oldDisp, vec2(0.0), null, null, null, null)
        let lin = linearFromDisplay(tint)
        const combat = extractCombatPointLight(baseOut.rgb, normalize(normalWorld), shadowMask, 0.65)
        const cAlbedo = clamp(lin.mul(1.4).add(0.05), 0.05, 0.82)
        lin = lin.add(combat.mul(cAlbedo.mul(1.4).add(0.28)))
        return vec4(lin, baseOut.a)
      })()
      return copy
    }

    const cfg = meta.oceanConfig
    if (!cfg) return safeCloneEnvMaterial(original)
    return buildOceanMaterial(cfg.mask, {
      sharedUniforms: cfg.uniforms,
      stormRiver: cfg.stormRiver,
      air: cfg.air,
      size: cfg.size,
      liquidHook: ctx => evalBasinTint(
        ctx.pos, ctx.time, ctx.shoreAmount, ctx.shadowAmount, ctx.oldColour,
        ctx.running, ctx.riverData, ctx.slip, ctx.wash, ctx.sunlit,
      ),
    }).material
  }

  const atlasGround = role === 'soil'
  const sourceSurvey = role === 'soil' && river

  if (flat) {
    const cfg = getEnvMeta(original).basaltConfig
    if (!cfg) return safeCloneEnvMaterial(original)
    return buildBasaltMaterial(cfg.uniforms, {
      ...cfg,
      customFlatSubstrate: ctx => {
        const atlasLand = samplers.createAtlasLand({
          wetNoise: ctx.wetNoise,
          terrainTime: ctx.terrainTime,
          atlasGround,
          atlasPowderVar: null,
        })
        const vPig = vec3(0.0).toVar('atlasFlatPig')
        const vGrad = vec3(0.0).toVar('atlasFlatGrad')
        const vSurf = vec3(0.0).toVar('atlasFlatSurf')
        const vUp = vec3(0.0, 1.0, 0.0).toVar('atlasFlatUp')

        const evalFlat = Fn(() => {
          const {wp, site} = ctx.evalBasalt()
          const baseN = ctx.baseNormalExpr()
          const up = normalize(transformNormalByInverseViewMatrix(baseN, cameraViewMatrix))
          const cliffMask = max(float(1.0).sub(smoothstep(0.45, 0.93, up.y)), smoothstep(1.7, 24.0, abs(wp.y)))
          const floorTex = atlasLand(wp, up, cliffMask, max(site.r, site.a))
          let pigment = pow(max(vec3(0.003), floorTex.pigment.mul(samplers.seatShade(wp.xz))), vec3(2.2))
          if (cfg.vertexColors) pigment = pigment.mul(vertexColor().rgb)
          vPig.assign(pigment)
          vGrad.assign(floorTex.gradient)
          vSurf.assign(floorTex.surface)
          vUp.assign(up)
          return pigment
        })().toVar('atlasFlatEval')

        const colorNode = Fn(() => {
          const {puddle} = ctx.evalBasalt()
          const baseCol = ctx.baseColorExpr()
          const rgb = mix(baseCol.rgb, evalFlat.mul(float(1.0).sub(ctx.terrainWet.mul(0.19))), float(0.974).sub(puddle.mul(0.43)))
          return vec4(rgb, baseCol.a)
        })()

        const roughnessNode = Fn(() => {
          const {puddle} = ctx.evalBasalt()
          const _s = evalFlat.x.mul(0.0)
          return mix(vSurf.x.add(_s), ctx.baseRoughExpr(), max(ctx.terrainWet.mul(0.52), puddle))
        })()

        const metalnessNode = Fn(() => {
          const _s = evalFlat.x.mul(0.0)
          return vSurf.y.add(_s)
        })()

        const emissiveNode = Fn(() => {
          const _s = evalFlat.x.mul(0.0)
          return ctx.baseEmissive.add(evalFlat.mul(vSurf.z.add(_s)))
        })()

        const normalNode = Fn(() => {
          const _s = evalFlat.x.mul(0.0)
          const bumped = samplers.bedBump(vUp, vGrad.add(_s))
          return normalize(transformNormalByViewMatrix(bumped, cameraViewMatrix))
        })()

        return {colorNode, roughnessNode, metalnessNode, emissiveNode, normalNode}
      },
    })
  }

  const cfg = getEnvMeta(original).coastalSurfaceConfig
  if (!cfg) return safeCloneEnvMaterial(original)
  return buildCoastalSurfaceMaterial(cfg.uniforms, {
    ...cfg,
    sourceSurvey,
    atlasSurveyed: true,
    atlasGround,
    atlasSourceEnabled: uSourceEnabled,
    substrateHook: ctx => {
      const {world, N, geomN, light, eye, H, sky, rockLit, sun, rainy, film, pool, road, slope, field, colour, wetNoise, terrainTime, atlasPowderVar, rainSky, atlasSpecular, poolEdge, crustMix, grit} = ctx
      const atlasLand = samplers.createAtlasLand({wetNoise, terrainTime, atlasGround, atlasPowderVar})

      const cliffMask = clamp(slope, 0.0, 1.0).toVar()
      if (atlasGround) {
        If(uSourceEnabled.greaterThan(0.5), () => {
          cliffMask.assign(float(1.0).sub(smoothstep(0.55, 0.955, N.y)))
          if (sourceSurvey && field) {
            const ramp = smoothstep(0.07, 0.41, field.a).mul(float(1.0).sub(smoothstep(0.49, 0.64, field.a)))
            cliffMask.mulAssign(float(1.0).sub(ramp.mul(0.89)))
          }
        })
      }

      const floorTex = atlasLand(world, N, cliffMask, road)
      const facetN = samplers.bedBump(N, floorTex.gradient).toVar()
      const incidence = max(0.0, dot(light, facetN))
      const metal = clamp(floorTex.surface.y, 0, 1)
      const pigment = floorTex.pigment
      const retention = uniforms.atlasFinish.z
      const sealed = clamp(floorTex.surface.x.oneMinus().add(road.mul(.46)).add(metal.mul(.36)),0,1)
      const dry = max(atlasPowderVar, smoothstep(.03,.3,floorTex.surface.z))
      const runoff = smoothstep(.33,.92,N.y)
      const water = pool.mul(dry.oneMinus())
      const wet = clamp(film.mul(retention).mul(float(.67).add(sealed.mul(.65)))
        .mul(float(.44).add(runoff.mul(.56))).add(poolEdge.mul(.14)),0,1).mul(dry.oneMinus()).toVar()
      const coat = max(wet,water).toVar()
      // Keep emissive seams, snow, the wet layer and reflective decking out
      // of the diffuse daylight adjustment shared by terrain substrates.
      ctx.diffuseBed.assign(max(dry,coat).oneMinus().mul(metal.mul(.75).oneMinus()))
      // Surface depth and coverage are different. A filled depression can
      // return a long reflection even before the whole map is saturated.
      const depth = smoothstep(.12,.58,water).mul(runoff).toVar()
      const occlusion = samplers.seatShade(world.xz).toVar()
      const roughness = clamp(mix(floorTex.surface.x, .18, coat), .245, .98)
      const fill = mix(vec3(.48,.555,.665),vec3(.36,.453,.58),rainy)
      const key = mix(vec3(1.1,.992,.848),vec3(.81,.908,1.02),rainy)
      // Shadowed soil still sees directional skylight. Use the recovered
      // micro-normal so the diffuse return preserves channels and ridges.
      const exposedSky = clamp(dot(facetN,STAGE_LIGHT_UNIFORMS.rimDir),0,1)
      const skyFill = mix(fill,vec3(.59,.78,1.04),rockLit.oneMinus().mul(rainy.oneMinus()))
      const ambient = skyFill.mul(float(.27).add(sky.mul(.37)).add(exposedSky.mul(.40)))
      const beam = key.mul(rockLit).mul(incidence).mul(float(.56).add(sun.mul(.54)))
      let lit = pigment.mul(ambient.add(beam)).mul(float(.79).add(rockLit.mul(.21)))
      // Wet pores absorb diffuse light. The reflected lobe is added once,
      // after conversion to linear light. Deep pools obscure more relief.
      lit = lit.mul(float(1).sub(rainy.mul(.14)).sub(coat.mul(.26)).sub(metal.mul(.18)))
      lit = mix(lit,vec3(.069,.091,.106).mul(float(.62).add(rockLit.mul(.38))),water.mul(.51))
      colour.assign(lit.mul(occlusion).add(pigment.mul(floorTex.surface.z).mul(.69)))

      const f0 = mix(vec3(.032),linearFromDisplay(pigment),metal.mul(coat.oneMinus()))
      const spec = bedSpecular(facetN,eye,light,H,roughness,f0)
      const direct = spec.mul(STAGE_LIGHT_UNIFORMS.sunColor).mul(STAGE_LIGHT_UNIFORMS.sunIntensity)
      atlasSpecular.assign(min(vec3(.57),direct.mul(rockLit).mul(float(.53).add(sun.mul(.35))))
        .mul(occlusion).mul(dry.oneMinus()))
      if (atlasGround) {
        If(coat.greaterThan(.001),()=>{
          // Liquid bridges the small grooves in the bed. Leave the soil's
          // relief in diffuse shading, but filter it out of deep reflections.
          const exposed = mix(facetN,geomN,clamp(wet.mul(.48).add(depth.mul(.84)),0,.97))
          const filmNormal = normalize(exposed)
          const returned = rainSky(world.xz,filmNormal,eye,light,rockLit,vec2(wet,water))
          // Only a narrow, broken lobe catches the opening between clouds.
          // Limit it with shelter, surface roughness and the local wet mask.
          const cloudEdge = crustMix.sub(.5).mul(.67).add(grit.sub(.5).mul(.18))
          const skyHalf = normalize(eye.add(normalize(vec3(light.x.mul(.34).add(cloudEdge),.56,-.81))))
          const angle = clamp(dot(filmNormal,skyHalf),0,1)
          const band = smoothstep(mix(.994,.94,roughness),.9998,angle)
          const gloss = band.mul(band).mul(roughness.oneMinus()).mul(coat)
            .mul(rockLit.mul(.76).add(.24)).mul(sun.mul(.64).add(.36))
            .mul(smoothstep(.27,.72,crustMix).mul(.8).add(.2))
          atlasSpecular.addAssign(returned.mul(float(.157).add(sealed.mul(.16)).add(water.mul(.10)))
            .add(vec3(.48,.713,.93).mul(gloss).mul(.22))
            .mul(occlusion).mul(occlusion))
        })
      }
      if (atlasGround && cfg.stormMode) {
        const slopeGate = smoothstep(.79,.97,N.y).mul(cliffMask.oneMinus())
        return max(max(water.mul(.93),depth.mul(.89)), wet.mul(.83)).mul(slopeGate)
      }
    },
  })
}

/** One material set per map. Bind only active surfaces. Restore borrowed
 * materials before map teardown and never take ownership of atlas textures. */
export class AtlasMaterials {
  constructor(surface, floors, soil) {
    this.surface = surface
    this.floors = floors
    const {ground, materials} = surface
    const flat = !ground && !materials.surface
    const wet = (surface.uniforms ?? materials.uniforms).terrainWet
    this._dummyRgba = makeDummyRgba()
    this._dummySource = makeDummySource()
    this._ownedSourceTex = null
    this.uniforms = {
      atlasColor: Object.assign(texture(this._dummyRgba), {mergeable: false}),
      atlasNormal: Object.assign(texture(this._dummyRgba), {mergeable: false}),
      atlasMask: Object.assign(texture(this._dummyRgba), {mergeable: false}),
      propContact: Object.assign(texture(this._dummyRgba), {mergeable: false}),
      propArea: uniform(new Vector3(1, 1, 1)),
      sourceGrid: Object.assign(texture(this._dummySource), {mergeable: false}),
      sourceEnabled: uniform(0),
      brushStride: uniform(1),
      nativeSlots: uniform(new Vector4(-1,-1,-1,-1)),
      atlasWaterLevel: uniform(surface.seaLevel ?? 0),
      atlasSlots: uniform(new Vector4()),
      atlasFinish: uniform(new Vector4(1,0,0,0)),
      atlasSpan: uniform(new Vector3(400, 300, 300)),
      waterDamp: asUniformNode(wet),
    }
    this.base = {
      soil,
      rock: ground?.rockMaterial ?? materials.surface?.rock ?? materials.rock,
      liquid: ground?.river.material ?? surface.ocean?.material ?? surface.water.material,
    }
    this.applied = {}
    for (const [role, original] of Object.entries(this.base)) {
      this.applied[role] = variant(original, this.uniforms, role, flat, !!ground)
    }
  }
  bind(active) {
    if (!active) this.setSource(null)
    if (this.active === active) return
    const target = active ? this.applied : this.base
    const source = active ? this.base : this.applied
    for (const mesh of this.floors) mesh.material = target.soil
    const {root, props} = this.surface
    // Storm creates further pieces as the camera visits new sectors.
    if (props) props.rock = target.rock
    root.traverse(node => {
      if (!node.isMesh) return
      if (node.material === source.rock) node.material = target.rock
      if (node.material === source.liquid) node.material = target.liquid
    })
    this.active = active
  }
  contact(footprint, plants) {
    this.uniforms.propContact.value = footprint?.map ?? this._dummyRgba
    this.uniforms.propArea.value.set(footprint?.width ?? 1, footprint?.height ?? 1, plants ? 1 : 0)
  }
  setSource(source) {
    if (source === this.source) return
    // Construct first. Invalid source data leaves the running map's
    // selector and the shared material uniforms intact.
    const next = source ? sourceTexture(source, surfaceIds) : null
    this._ownedSourceTex?.dispose()
    this._ownedSourceTex = next
    this.uniforms.sourceGrid.value = next ?? this._dummySource
    this.uniforms.sourceEnabled.value = next ? 1 : 0
    this.uniforms.brushStride.value = source?.native ? 3 : source?.warcraft ? 4 : 1
    this.source = source
  }
  set(style, textures, source = null) {
    textures = source?.native?.textures ?? textures
    const {land, water} = BIOMES[style]
    if (!textures?.color || !textures.normal || !textures.mask) throw Error('缺少地表材质图集')
    this.setSource(source)
    const u = this.uniforms
    const native=source?.native
    u.nativeSlots.value.set(native?.cliffSlots?.[0]??-1,native?.snowIds[0]??-1,native?.snowIds[1]??-1,native?.lavaId??-1)
    u.atlasSlots.value.set(...land.map(slot), slot(water))
    u.atlasFinish.value.set(...finish[style])
    u.atlasSpan.value.set(...dimensions[style])
    u.atlasColor.value = textures.color
    u.atlasNormal.value = textures.normal
    u.atlasMask.value = textures.mask
    this.bind(true)
  }
  dispose() {
    this.bind(false)
    for (const mat of Object.values(this.applied)) mat.dispose()
    this._ownedSourceTex?.dispose()
    this._dummyRgba.dispose()
    this._dummySource.dispose()
  }
}
