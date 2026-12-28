// Shared TSL wet-surface, puddle mask, and water-slope sampling for both
// EnvironmentComposite (screen-space puddle reflection) and terrain/weather shaders.
import {coastalTerrain, coastalToWorld} from '../../../domain/shared.ts'
import {createDrainage} from './storm/drainage.mjs'
import {
  Fn, float, uint, vec2, vec3, uvec2, uvec4, ivec2,
  mix, smoothstep, clamp, abs, floor, fract, max, min, length,
  bitXor, shiftRight, bitAnd, If, select, textureSize,
} from 'three/tsl'

const BASE_ANCHORS = coastalTerrain.bases.map(p => {
  const q = coastalToWorld(p.x, p.y)
  return {x: q.x, y: q.y, side: p.team ? -1 : 1}
})

// Fast TSL port of stormNoise's non-repeating bilinear integer hash cN(p)
export const stormHashNoiseTsl = Fn(([p]) => {
  const shifted = p.sub(0.5)
  const f = fract(shifted)
  const i = uvec2(ivec2(floor(shifted)))
  const qx = uvec4(i.x).add(uvec4(0, 1, 0, 1)).mul(uvec4(uint(0x045d9f3b)))
  const qy = uvec4(i.y).add(uvec4(0, 0, 1, 1)).mul(uvec4(uint(0x27d4eb2d)))
  const q = bitXor(bitXor(qx, qy), uvec4(uint(0x00891338))).toVar()
  q.assign(bitXor(q, shiftRight(q, uvec4(uint(16)))).mul(uvec4(uint(0x7feb352d))))
  const n = vec4FromUvec4(bitAnd(bitXor(q, shiftRight(q, uvec4(uint(15)))), uvec4(uint(0x00ffffff)))).div(16777215.0)
  const pair = mix(vec2(n.x, n.z), vec2(n.y, n.w), f.x)
  return mix(pair.x, pair.y, f.y)
})

function vec4FromUvec4(u) {
  return u.toVec4()
}

export function createWetSurfaceSamplingTsl(u, {storm = false} = {}) {
  const cN = storm
    ? p => stormHashNoiseTsl(p)
    : p => u.noiseMap.sample(p.div(256.0)).level(0).r

  const cFB = p => cN(p).mul(0.48)
    .add(cN(p.mul(2.41)).mul(0.26))
    .add(cN(p.mul(5.73)).mul(0.15))
    .add(cN(p.mul(13.0)).mul(0.11))

  const cFB2 = p => cN(p).mul(0.66).add(cN(p.mul(2.41)).mul(0.34))

  const legacyXZ = world => vec2(world.x, world.y.sub(u.coastalMapSize.y.mul(0.5)))

  const waterSlope = Fn(([p]) => {
    const warp = vec2(cN(p.mul(0.032)), cN(vec2(p.y, p.x).mul(0.026).add(43.0))).sub(0.5)
    const path = p.add(warp.mul(6.0)).sub(u.filmDrift)
    const longWave = cN(path.mul(vec2(0.054, 0.218)).add(vec2(0.041, 0.167).mul(u.terrainTime)))
    const rotPath = vec2(path.x.mul(0.87).sub(path.y.mul(0.49)), path.x.mul(0.49).add(path.y.mul(0.87)))
    const chop = cN(rotPath.mul(0.153).sub(vec2(0.22, 0.067).mul(u.terrainTime)))
    const grain = cN(p.mul(0.42).add(vec2(0.23, -0.29).mul(u.terrainTime)))
    return vec2(
      chop.mul(0.69).add(grain.mul(0.31)).sub(0.5),
      longWave.mul(0.76).add(grain.mul(0.24)).sub(0.5),
    ).mul(float(0.32).add(u.terrainWet.mul(0.68)))
  })

  const rainCover = Fn(([p, depression, hard]) => {
    const amount = u.standingWater
    const surface = u.terrainWet.mul(float(0.23).add(smoothstep(0.31, 0.54, depression.add(hard.mul(0.014))).mul(0.77)))
    const out = vec3(surface, 0.0, 0.0).toVar()
    If(amount.greaterThanEqual(0.001), () => {
      const warp = vec2(cN(p.mul(0.016)), cN(vec2(p.y, p.x).mul(0.021).add(28.0))).sub(0.5)
      const pw = p.add(warp.mul(32.0))
      const q = vec2(pw.x.mul(0.91).sub(pw.y.mul(0.415)), pw.x.mul(0.415).add(pw.y.mul(0.91)))
      const basin = cN(q.mul(vec2(0.010, 0.017))).mul(0.64).add(cN(q.mul(0.031).add(17.0)).mul(0.36))
      const pocket = cN(q.mul(vec2(0.047, 0.062)).add(warp.mul(0.83)))
      const hollow = max(depression.mul(0.54).add(basin.mul(0.46)), depression.mul(0.50).add(pocket.mul(0.50)).sub(0.093))
      const level = hollow.add(hard.mul(0.014)).sub(float(0.618).sub(amount.mul(0.12)))
      const fill = smoothstep(0.015, 0.87, amount)
      const pool = fill.mul(smoothstep(-0.012, 0.019, level))
      const shore = fill.mul(smoothstep(-0.061, -0.016, level)).mul(float(1.0).sub(smoothstep(-0.01, 0.017, level)))
      out.assign(vec3(surface, pool, shore))
    })
    return out
  })

  const stormFieldAt = p => {
    const uvCoord = clamp(p, vec2(0.0), u.coastalMapSize).add(8.0).div(u.coastalMapSize.add(16.0))
    return u.stormField.sample(uvCoord).level(0)
  }

  const coastalApron = storm
    ? Fn(([p]) => {
      const field = stormFieldAt(p)
      const grain = cN(p.mul(0.048).add(vec2(37.2, 18.9)))
      return vec3(float(0.502).add(grain.sub(0.5).mul(0.022)).sub(field.a.mul(0.01)), 0.0, field.a.mul(0.78))
    })
    : Fn(([world]) => {
      const chart = legacyXZ(world).toVar()
      const best = float(1e8).toVar()
      const gate = float(0.0).toVar()
      for (const a of BASE_ANCHORS) {
        const orig = vec2(a.x, a.y)
        const d = length(world.sub(orig))
        If(d.lessThan(best), () => {
          best.assign(d)
          chart.assign(vec2(world.x.sub(a.x).mul(a.side), world.y.sub(a.y)).add(vec2(333.0, 25.0)))
          gate.assign(float(1.0).sub(smoothstep(260.0, 465.0, d)))
        })
      }
      const atlas = u.apronMap.sample(clamp(vec2(chart.x.div(1152.0), float(0.5).add(chart.y.div(576.0))), vec2(0.0), vec2(1.0))).level(0).rgb
      const site = u.coastalLayout.sample(clamp(world.div(u.coastalMapSize), vec2(0.0), vec2(1.0))).level(0)
      return vec3(
        mix(0.502, atlas.r, gate),
        atlas.g.mul(gate),
        max(atlas.b.mul(gate), clamp(site.a.mul(0.45).add(site.r.mul(0.24)), 0.0, 1.0)),
      )
    })

  const coastalWetMask = Fn(([world]) => {
    const out = float(0.0).toVar()
    If(u.standingWater.greaterThan(0.012), () => {
      if (!storm && u.bayDepth) {
        const hasPits = vec2(textureSize(u.bayDepth)).x.greaterThan(1.0)
        If(hasPits, () => {
          const rain = u.standingWater
          const dry = float(1.0).sub(rain)
          const edge = float(0.07).add(dry.mul(0.28)).add(dry.mul(dry).mul(0.23)).add(float(1.0).sub(smoothstep(0.0, 0.44, rain)).mul(0.39))
          const grain = cN(world.mul(0.065)).sub(0.5).mul(0.013)
          const pit = u.bayDepth.sample(world.add(1.0).div(u.coastalMapSize.add(2.0))).level(0).r
          const pitLvl = pit.sub(edge).add(grain)
          out.assign(smoothstep(0.012, 0.31, rain).mul(smoothstep(0.004, 0.105, pitLvl)))
        }).Else(() => {
          const p = legacyXZ(world)
          const v = cFB2(p.mul(0.009).add(vec2(0.06, -0.04)))
          const crust = cFB2(p.mul(0.034))
          const grit = cFB2(p.mul(0.157))
          const road = coastalApron(world).z
          const pits = crust.mul(0.63).add(grit.mul(0.22)).add(v.mul(0.15))
          const coat = rainCover(world, pits, road)
          out.assign(coat.y.mul(0.93).add(coat.x.mul(0.07)))
        })
      } else {
        const p = legacyXZ(world)
        const v = cFB2(p.mul(0.009).add(vec2(0.06, -0.04)))
        const crust = cFB2(p.mul(0.034))
        const grit = cFB2(p.mul(0.157))
        const road = coastalApron(world).z
        const pits = crust.mul(0.63).add(grit.mul(0.22)).add(v.mul(0.15))
        const coat = rainCover(world, pits, road)
        out.assign(coat.y.mul(0.93).add(coat.x.mul(0.07)))
      }
    })
    return out
  })

  const mineralCover = storm && u.industrialStrength ? createDrainage(u,cN,stormFieldAt) : null
  const stormWetMask = storm
    ? Fn(([world]) => {
      const field = stormFieldAt(world.xz)
      const bed = field.b.mul(320.0).sub(64.0)
      const ok = bed.greaterThanEqual(-30.0).and(abs(bed.sub(world.y)).lessThanEqual(3.0)).and(field.g.lessThanEqual(0.83))
      const regular = select(
        ok,
        coastalWetMask(world.xz).mul(float(1.0).sub(smoothstep(0.15, 0.66, field.r))).mul(float(1.0).sub(field.g)),
        float(0.0),
      )
      if(!mineralCover)return regular
      const wet=float(0).toVar()
      If(u.industrialStrength.greaterThan(.5),()=>{
        // Keep above-ground actors and vertical faces out of the SSR input.
        If(abs(bed.sub(world.y)).lessThan(2.5),()=>{
          wet.assign(mineralCover(world.xz).y)
        })
      }).Else(()=>{wet.assign(regular)})
      return wet
    })
    : null

  return {cN, cFB, cFB2, waterSlope, rainCover, coastalApron, coastalWetMask, stormWetMask, mineralCover}
}
