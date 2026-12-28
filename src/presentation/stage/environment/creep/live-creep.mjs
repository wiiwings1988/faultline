import * as T from 'three'
import {MeshPhysicalNodeMaterial} from 'three/webgpu'
import {
  Break,
  Continue,
  Fn,
  If,
  Loop,
  abs,
  attribute,
  bool,
  cameraViewMatrix,
  clamp,
  cos,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  floor,
  fract,
  int,
  length,
  max,
  min,
  mix,
  mod,
  modelWorldMatrix,
  normalLocal,
  normalize,
  output,
  positionLocal,
  positionWorld,
  pow,
  sRGBTransferEOTF,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  textureSize,
  transformNormalByViewMatrix,
  uniform,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {CREEP_CELL, D, HZ, coastalWalkable, hasRelief, mapSize, stormRegion} from '../../../../domain/shared.ts'
import {CreepState} from './state.ts'
import {groundSnow} from '../terrain/snowpack.ts'
import {disposeTree} from '../resources.mjs'
import {CreepSdfWorkspace, bakeVascularRosettePair} from './bio-rosette.mjs'
import {captureEnvShadowMask, chainEnvMask} from '../tsl-material.mjs'

const CHUNK_WORLD = 1024
const CHUNK_SEG = 80 // 12.8 world units per vertex — smooth ramp folds at 2.56x fewer tris than 128
const GROUND_SURFACE_RENDER_ORDER = 1 // Matches RENDER_ORDER.GROUND_SURFACE in src/presentation/render-order.mjs
const MAX_SOURCES = 20
const MAX_CONTACTS = 96
const MAX_SCALLOP = 20.0
const BED_DEPTH = 24.0
const OPAQUE_DEPTH = 6.5
const TIP_LENGTH = 15.0

const ZERG_PAD_KINDS = new Set([
  'sc2_hatchery',
  'sc2_lair',
  'sc2_hive',
  'sc2_spawning_pool',
  'sc2_evolution_chamber',
  'sc2_roach_warren',
  'sc2_baneling_nest',
  'sc2_hydralisk_den',
  'sc2_lurker_den',
  'sc2_infestation_pit',
  'sc2_spire',
  'sc2_greater_spire',
  'sc2_ultralisk_cavern',
  'sc2_nydus_network',
  'sc2_spine_crawler',
  'sc2_spore_crawler',
  'sc2_creep_tumor',
])

function sourceExtentForEntity(e) {
  if (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive') return 462
  if (e.kind === 'sc2_creep_tumor') return 378
  if ((e.kind === 'sc2_overlord' || e.kind === 'sc2_overseer') && e.generatingCreep) return 236
  if (e.kind === 'sc2_nydus_network' && (e.build ?? 1) >= 1) return 236
  return 0
}

function sourcePriority(extent) {
  return extent > 420 ? 3 : extent > 300 ? 2 : 1
}

const hashC = Fn(([p]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123)))

const hash2C = Fn(([p]) => {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453123))
})

const noiseC = Fn(([p]) => {
  const i = floor(p)
  const f0 = fract(p)
  const f = f0.mul(f0).mul(vec2(3.0).sub(f0.mul(2.0)))
  return mix(
    mix(hashC(i), hashC(i.add(vec2(1.0, 0.0))), f.x),
    mix(hashC(i.add(vec2(0.0, 1.0))), hashC(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  )
})

const rot2C = p => vec2(p.x.mul(0.80).add(p.y.mul(0.60)), p.x.mul(-0.60).add(p.y.mul(0.80)))

const fbmC = Fn(([pIn]) => {
  const p = pIn.toVar()
  const v = noiseC(p).mul(0.52).toVar()
  p.assign(rot2C(p).mul(2.07))
  v.addAssign(noiseC(p).mul(0.31))
  p.assign(rot2C(p).mul(2.13))
  v.addAssign(noiseC(p).mul(0.17))
  return v
})

const capillarySubNet = Fn(([p]) => {
  const pW = p.mul(0.022)
  const wA = pW.add(13.1)
  const wB = pW.add(vec2(41.9, 23.7))
  const warp = vec2(
    noiseC(wA).mul(0.68).add(noiseC(rot2C(wA).mul(2.13)).mul(0.32)),
    noiseC(wB).mul(0.68).add(noiseC(rot2C(wB).mul(2.13)).mul(0.32)),
  ).sub(0.5)
  const wp = p.mul(vec2(0.048, 0.056)).add(warp.mul(0.82))
  // Tighten jitter to [0.26, 0.74] so 2x2 Voronoi is mathematically seam-free for delta < 0.155
  // (missed outer neighbors are always >= 0.206 farther than d1), preserving 2.25x speedup over 3x3.
  const base = floor(wp.sub(0.5))
  const fp = wp.sub(base)
  const d1 = float(8.0).toVar()
  const d2 = float(8.0).toVar()
  Loop(2, ({i: j}) => {
    Loop(2, ({i}) => {
      const g = vec2(float(i), float(j))
      const o = hash2C(base.add(g)).mul(0.48).add(0.26)
      const r = g.add(o).sub(fp)
      const d = dot(r, r)
      If(d.lessThan(d1), () => {
        d2.assign(d1)
        d1.assign(d)
      }).ElseIf(d.lessThan(d2), () => {
        d2.assign(d)
      })
    })
  })
  const delta = sqrt(d2).sub(sqrt(d1))
  const fine = clamp(float(1.0).sub(delta.div(0.155)), 0.0, 1.0)
  return vec2(fine.mul(fine), clamp(delta.div(0.46), 0.0, 1.0))
})

const tissueBody = front => smoothstep(-3.0, 19.0, front)

const rootProfile = (rimFront, rimTipScale, vessel, shore) => {
  const t = clamp(rimFront.negate().div(rimTipScale.mul(TIP_LENGTH)), 0.0, 1.0)
  const core = smoothstep(float(0.24).add(t.mul(0.52)), float(0.84).add(t.mul(0.16)), vessel)
  return shore.mul(core).mul(float(1.0).sub(smoothstep(0.08, 1.0, t)))
}

const tissueRelief = (body, ros, root) => {
  const bed = float(0.65).add(ros.z.mul(1.35)).add(ros.x.mul(1.10)).add(ros.w.mul(0.60))
  return mix(root.mul(0.36), bed, body)
}

function buildLiveCreepHelpers(u) {
  // Returns vec4(front, vesselXZ.x, vesselXZ.y, tipScale)
  const creepRim = Fn(([uvIn, p, q]) => {
    const out = vec4(q.r, p.x, p.y, 1.0).toVar()
    If(abs(q.r).lessThanEqual(MAX_SCALLOP + BED_DEPTH), () => {
      const texel = vec2(1.0).div(vec2(textureSize(u.uField)))
      const dx = vec2(texel.x, 0.0)
      const dz = vec2(0.0, texel.y)
      const slope = vec2(
        u.uField.sample(uvIn.add(dx)).level(0).r.sub(u.uField.sample(uvIn.sub(dx)).level(0).r),
        u.uField.sample(uvIn.add(dz)).level(0).r.sub(u.uField.sample(uvIn.sub(dz)).level(0).r),
      )
      const inward = slope.div(max(8.0, length(slope)))
      const foot = p.sub(inward.mul(q.r))
      const bay = fbmC(foot.mul(0.0082).add(5.7)).sub(0.5)
      const lobe = smoothstep(0.12, 0.88, noiseC(foot.mul(0.033).add(19.3))).sub(0.5)
      const fold = noiseC(foot.mul(0.094).add(7.5)).sub(0.5)
      const front = q.r.add(q.b.mul(bay.mul(25.0).add(lobe.mul(11.0)).add(fold.mul(3.4))))
      const reach = max(float(2.0).sub(front), 0.0)
      const tangent = vec2(inward.y.negate(), inward.x)
      const vesselXZ = p.add(inward.add(tangent.mul(bay.mul(0.5).add(reach.mul(0.025).mul(lobe)))).mul(reach))
      out.assign(vec4(front, vesselXZ.x, vesselXZ.y, float(0.76).add(fold.mul(0.48))))
    })
    return out
  })

  const creepCovers = Fn(([uvIn, p]) => {
    const q = u.uField.sample(uvIn).level(0)
    const out = bool(false).toVar()
    If(q.r.greaterThan(OPAQUE_DEPTH + MAX_SCALLOP), () => {
      out.assign(true)
    }).ElseIf(q.r.greaterThan(OPAQUE_DEPTH - MAX_SCALLOP), () => {
      const rim = creepRim(uvIn, p, q)
      out.assign(rim.x.greaterThan(OPAQUE_DEPTH))
    })
    return out
  })

  const sampleQuadUv = (localNorm, quad) => {
    const qBase = vec2(mod(quad, 2.0), floor(quad.mul(0.5))).mul(0.5)
    return qBase.add(clamp(localNorm.mul(0.5).add(0.5), 0.008, 0.992).mul(0.5))
  }

  const sampleVascularField = Fn(([rim]) => {
    const p = rim.yz
    const ros = vec4(0.0).toVar()
    const knownCov = float(0.0).toVar()
    Loop(MAX_SOURCES, ({i}) => {
      If(int(i).greaterThanEqual(u.uSourceCount), () => { Break() })
      const src = u.uSourcePosScale.element(i)
      const d = p.sub(src.xy).mul(src.z)
      const r2 = dot(d, d)
      If(r2.lessThan(0.98), () => {
        const cs = u.uSourceRot.element(i)
        const rotD = vec2(cs.x.mul(d.x).sub(cs.y.mul(d.y)), cs.y.mul(d.x).add(cs.x.mul(d.y)))
        const s = u.uRosette.sample(sampleQuadUv(rotD, src.w)).level(0)
        ros.assign(max(ros, s))
        knownCov.assign(max(knownCov, float(1.0).sub(smoothstep(0.64, 0.98, sqrt(r2)))))
      })
    })
    const fill = float(1.0).sub(knownCov).mul(smoothstep(4.0, BED_DEPTH, rim.x))
    If(fill.greaterThan(0.0), () => {
      const lat = vec4(0.0).toVar()
      const baseId = floor(p.div(500.0).sub(0.5))
      Loop(2, ({i: jy}) => {
        Loop(2, ({i: jx}) => {
          const cid = baseId.add(vec2(float(jx), float(jy)))
          const rnd = hash2C(cid.add(17.0))
          const center = cid.add(0.5).mul(500.0).add(rnd.sub(0.5).mul(146.0))
          const d = p.sub(center).mul(1.0 / 452.0)
          If(dot(d, d).lessThan(0.98), () => {
            const ang = hashC(cid.add(61.0)).mul(6.2831853)
            const ca = cos(ang)
            const sa = sin(ang)
            const rotD = vec2(ca.mul(d.x).sub(sa.mul(d.y)), sa.mul(d.x).add(ca.mul(d.y)))
            const quad = floor(hashC(cid.add(103.0)).mul(4.0))
            lat.assign(max(lat, u.uRosette.sample(sampleQuadUv(rotD, quad)).level(0)))
          })
        })
      })
      ros.assign(max(ros, lat.mul(fill)))
    })
    return ros
  })

  const reliefScore = s => s.z.mul(1.35).add(s.x.mul(1.10)).add(s.w.mul(0.60))

  // Evaluates vessel geometry, mipmapped trilinear filtering, dominant rosette UV Jacobian for
  // smooth eps=1.4 finite-difference normals (only 2 extra tex taps instead of 2x 20-source loops),
  // and arterial/venous flow metadata in one pass.
  const evalVascularWithFlow = (rim, dPdx, dPdy) => {
    const p = rim.yz
    const ros = vec4(0.0).toVar()
    const redLumen = float(0.0).toVar()
    const cyanLumen = float(0.0).toVar()
    const redMeta = vec2(0.0).toVar()
    const cyanMeta = vec2(0.0).toVar()
    const knownCov = float(0.0).toVar()
    const winScore = float(0.0).toVar()
    const winUv = vec2(0.0).toVar()
    const winDuX = vec2(0.0).toVar()
    const winDuZ = vec2(0.0).toVar()
    const winUvDx = vec2(0.0).toVar()
    const winUvDy = vec2(0.0).toVar()
    const winGain = float(0.0).toVar()

    Loop(MAX_SOURCES, ({i}) => {
      If(int(i).greaterThanEqual(u.uSourceCount), () => { Break() })
      const src = u.uSourcePosScale.element(i)
      const d = p.sub(src.xy).mul(src.z)
      const r2 = dot(d, d)
      If(r2.lessThan(0.98), () => {
        const cs = u.uSourceRot.element(i)
        const rotD = vec2(cs.x.mul(d.x).sub(cs.y.mul(d.y)), cs.y.mul(d.x).add(cs.x.mul(d.y)))
        const uvScale = src.z.mul(0.25)
        const uvDx = vec2(cs.x.mul(dPdx.x).sub(cs.y.mul(dPdx.y)), cs.y.mul(dPdx.x).add(cs.x.mul(dPdx.y))).mul(uvScale)
        const uvDy = vec2(cs.x.mul(dPdy.x).sub(cs.y.mul(dPdy.y)), cs.y.mul(dPdy.x).add(cs.x.mul(dPdy.y))).mul(uvScale)
        const qUv = sampleQuadUv(rotD, src.w)
        const s = u.uRosette.sample(qUv).grad(uvDx, uvDy)
        const fl = u.uRosetteFlow.sample(qUv).level(0)
        ros.assign(max(ros, s))
        const sc = reliefScore(s)
        If(sc.greaterThan(winScore), () => {
          winScore.assign(sc)
          winUv.assign(qUv)
          const epsScale = uvScale.mul(1.4)
          winDuX.assign(vec2(cs.x, cs.y).mul(epsScale))
          winDuZ.assign(vec2(cs.y.negate(), cs.x).mul(epsScale))
          winUvDx.assign(uvDx)
          winUvDy.assign(uvDy)
          winGain.assign(1.0)
        })
        If(fl.g.greaterThan(redLumen), () => {
          redLumen.assign(fl.g)
          redMeta.assign(vec2(fl.r, fl.a))
        })
        If(fl.b.greaterThan(cyanLumen), () => {
          cyanLumen.assign(fl.b)
          cyanMeta.assign(vec2(fl.r, fl.a))
        })
        knownCov.assign(max(knownCov, float(1.0).sub(smoothstep(0.64, 0.98, sqrt(r2)))))
      })
    })
    const fill = float(1.0).sub(knownCov).mul(smoothstep(4.0, BED_DEPTH, rim.x))
    If(fill.greaterThan(0.0), () => {
      const lat = vec4(0.0).toVar()
      const latR = float(0.0).toVar()
      const latC = float(0.0).toVar()
      const latRM = vec2(0.0).toVar()
      const latCM = vec2(0.0).toVar()
      const baseId = floor(p.div(500.0).sub(0.5))
      const latUvScale = float(0.25 / 452.0)
      const latEpsScale = float(1.4 * 0.25 / 452.0)
      Loop(2, ({i: jy}) => {
        Loop(2, ({i: jx}) => {
          const cid = baseId.add(vec2(float(jx), float(jy)))
          const rnd = hash2C(cid.add(17.0))
          const center = cid.add(0.5).mul(500.0).add(rnd.sub(0.5).mul(146.0))
          const d = p.sub(center).mul(1.0 / 452.0)
          If(dot(d, d).lessThan(0.98), () => {
            const ang = hashC(cid.add(61.0)).mul(6.2831853)
            const ca = cos(ang)
            const sa = sin(ang)
            const rotD = vec2(ca.mul(d.x).sub(sa.mul(d.y)), sa.mul(d.x).add(ca.mul(d.y)))
            const uvDx = vec2(ca.mul(dPdx.x).sub(sa.mul(dPdx.y)), sa.mul(dPdx.x).add(ca.mul(dPdx.y))).mul(latUvScale)
            const uvDy = vec2(ca.mul(dPdy.x).sub(sa.mul(dPdy.y)), sa.mul(dPdy.x).add(ca.mul(dPdy.y))).mul(latUvScale)
            const quad = floor(hashC(cid.add(103.0)).mul(4.0))
            const qUv = sampleQuadUv(rotD, quad)
            const s = u.uRosette.sample(qUv).grad(uvDx, uvDy)
            lat.assign(max(lat, s))
            const sc = reliefScore(s).mul(fill)
            If(sc.greaterThan(winScore), () => {
              winScore.assign(sc)
              winUv.assign(qUv)
              winDuX.assign(vec2(ca, sa).mul(latEpsScale))
              winDuZ.assign(vec2(sa.negate(), ca).mul(latEpsScale))
              winUvDx.assign(uvDx)
              winUvDy.assign(uvDy)
              winGain.assign(fill)
            })
            const fl = u.uRosetteFlow.sample(qUv).level(0)
            If(fl.g.greaterThan(latR), () => { latR.assign(fl.g); latRM.assign(vec2(fl.r, fl.a)) })
            If(fl.b.greaterThan(latC), () => { latC.assign(fl.b); latCM.assign(vec2(fl.r, fl.a)) })
          })
        })
      })
      ros.assign(max(ros, lat.mul(fill)))
      If(latR.mul(fill).greaterThan(redLumen), () => { redLumen.assign(latR.mul(fill)); redMeta.assign(latRM) })
      If(latC.mul(fill).greaterThan(cyanLumen), () => { cyanLumen.assign(latC.mul(fill)); cyanMeta.assign(latCM) })
    })
    return {ros, redLumen, cyanLumen, redMeta, cyanMeta, winScore, winUv, winDuX, winDuZ, winUvDx, winUvDy, winGain}
  }

  const liveTissueHeight = Fn(([uvIn, p]) => {
    const q = u.uField.sample(uvIn).level(0)
    const h = float(0.0).toVar()
    If(q.r.greaterThan(-MAX_SCALLOP - 3.0), () => {
      const rim = creepRim(uvIn, p, q)
      const body = tissueBody(rim.x)
      If(body.greaterThan(0.0), () => {
        const ros = sampleVascularField(rim)
        const breath = sin(u.uTime.mul(1.48).sub(q.g.mul(16.0))).mul(0.04).mul(clamp(q.a, 0.25, 1.0))
        h.assign(body.mul(float(0.68).add(ros.z.mul(0.58)).add(ros.w.mul(0.26)).add(breath)))
      })
    })
    return h
  })

  const pixelRelief = Fn(([p, uvIn]) => {
    const q = u.uField.sample(uvIn).level(0)
    const rim = creepRim(uvIn, p, q)
    const ros = sampleVascularField(rim)
    return tissueRelief(tissueBody(rim.x), ros, rootProfile(rim.x, rim.w, ros.x, q.b))
  })

  const rainReliefB = Fn(([p]) => {
    const cell = floor(p.div(19.0))
    const ripple = vec3(0.0).toVar()
    Loop({start: -1, end: 2, name: 'j'}, ({j}) => {
      Loop({start: -1, end: 2, name: 'i'}, ({i}) => {
        const id = cell.add(vec2(float(i), float(j)))
        const seed = hashC(id)
        const period = float(2.3).add(seed.mul(1.1))
        const age = mod(u.uTime.add(seed.mul(13.7)), period)
        const center = id.add(vec2(float(0.19).add(hashC(id.add(13.0)).mul(0.62)), float(0.19).add(hashC(id.add(37.0)).mul(0.62)))).mul(19.0)
        const off = p.sub(center)
        const r = max(length(off), 0.01)
        const radius = age.mul(7.4)
        const delta = r.sub(radius)
        const envelope = smoothstep(0.0, 0.10, age).mul(float(1.0).sub(smoothstep(0.54, 1.03, age)))
        const bell = exp(float(-0.57).mul(delta).mul(delta)).mul(envelope)
        const wave = sin(delta.mul(3.5))
        const h = float(0.092).mul(bell).mul(wave)
        const derivative = float(0.092).mul(bell).mul(cos(delta.mul(3.5)).mul(3.5).sub(delta.mul(1.14).mul(wave)))
        const grad = off.mul(derivative.div(r))
        ripple.addAssign(vec3(h, grad.x, grad.y))
      })
    })
    return ripple
  })

  const snowPatchesB = Fn(([p]) => {
    // 2x2 neighborhood around floor(p/13 - 0.5) covers every overlapping 6.5u patch at 2.25x lower GPU cost than 3x3.
    const cell = floor(p.div(13.0).sub(0.5))
    const cover = vec3(0.0).toVar()
    const flux = float(1.0).add(sin(u.uTime.mul(0.45)).mul(0.39)).add(cos(u.uTime.mul(1.2)).mul(0.14)).div(1.53)
    Loop(2, ({i: j}) => {
      Loop(2, ({i}) => {
        const id = cell.add(vec2(float(i), float(j)))
        const seed = hashC(id)
        const period = float(7.2).add(seed.mul(2.1))
        const age = mod(u.uTime.add(seed.mul(21.3)), period)
        If(age.lessThan(u.uSinceFall), () => { Continue() })
        const cycle = floor(u.uTime.add(seed.mul(21.3)).div(period))
        const random = hashC(id.add(cycle.mul(0.731)))
        If(hashC(id.mul(1.31).add(cycle.mul(1.19)).add(83.0)).greaterThan(0.36), () => { Continue() })
        const center = id.add(vec2(
          float(0.06).add(hashC(id.add(cycle).add(7.0)).mul(0.88)),
          float(0.06).add(hashC(id.sub(cycle).add(29.0)).mul(0.88)),
        )).mul(13.0)
        const off = p.sub(center)
        // Early-reject cells beyond max snow-patch + edge-noise reach (~10.7u) before trig/noise ALU.
        If(dot(off, off).greaterThan(115.0), () => { Continue() })
        const angle = hashC(id.add(cycle).add(57.0)).mul(6.2831853)
        const ca = cos(angle)
        const sa = sin(angle)
        const local = vec2(ca.mul(off.x).sub(sa.mul(off.y)), sa.mul(off.x).add(ca.mul(off.y)))
        const stretch = float(0.72).add(hashC(id.sub(cycle).add(43.0)).mul(0.85))
        const attach = smoothstep(0.0, 0.45, age)
        const melt = smoothstep(1.85, 5.15, age)
        const larger = float(1.0).add(step(0.83, random).mul(0.22))
        const radius = float(3.65).add(random.mul(2.9)).mul(larger).mul(attach).mul(float(1.0).sub(melt.mul(0.93)))
        const broad = noiseC(p.mul(0.205).add(id.mul(7.1)))
        const torn = noiseC(p.mul(0.74).add(id.mul(13.7)))
        const edgeNoise = broad.sub(0.5).mul(3.35).add(torn.sub(0.5).mul(1.95))
        const r = length(local.mul(vec2(stretch, float(1.0).div(stretch))))
        const edge = r.sub(radius).add(edgeNoise.mul(attach).mul(float(1.0).sub(melt.mul(0.58))))
        const life = float(1.0).sub(smoothstep(4.45, 5.35, age)).mul(smoothstep(0.0, 0.17, age))
        const broken = smoothstep(float(0.16).add(melt.mul(0.35)), float(0.39).add(melt.mul(0.35)), broad.mul(0.58).add(torn.mul(0.42)))
        const powder = float(1.0).sub(smoothstep(-0.68, 0.58, edge)).mul(life).mul(broken).mul(float(0.73).add(smoothstep(0.17, 0.79, torn).mul(0.27)))
        const rim = exp(float(-1.8).mul(edge).mul(edge)).mul(smoothstep(0.80, 2.65, age)).mul(float(1.0).sub(smoothstep(4.8, 5.7, age))).mul(float(0.54).add(broken.mul(0.46)))
        const film = float(1.0).sub(smoothstep(4.1, 6.45, age)).mul(smoothstep(1.65, 3.15, age))
          .mul(float(1.0).sub(smoothstep(float(3.7).add(random.mul(2.7)), float(6.3).add(random.mul(2.7)), r.add(edgeNoise.mul(0.65)))))
        const supply = smoothstep(0.12, 0.65, flux.add(seed.mul(0.20)))
        cover.assign(max(cover, vec3(powder, rim, film).mul(supply)))
      })
    })
    return cover
  })

  return {creepRim, creepCovers, sampleVascularField, evalVascularWithFlow, liveTissueHeight, pixelRelief, rainReliefB, snowPatchesB}
}

// Each chunk starts as an indexed PlaneGeometry with contiguous Float32
// attributes. Preserve Three's triangle order and round after every face
// addition so a shared edge keeps exactly the same vertex normals.
function fitCreepChunk(geo, relief, centerX, centerZ) {
  const p = geo.attributes.position.array
  for (let i = 0; i < p.length; i += 3) {
    p[i+1] = relief.heightAt(centerX + p[i], centerZ + p[i+2])
  }
  const index = geo.index.array, n = geo.attributes.normal.array
  n.fill(0)
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]*3, b = index[i+1]*3, c = index[i+2]*3
    const ux = p[c]-p[b], uy = p[c+1]-p[b+1], uz = p[c+2]-p[b+2]
    const vx = p[a]-p[b], vy = p[a+1]-p[b+1], vz = p[a+2]-p[b+2]
    const x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx
    n[a] += x; n[a+1] += y; n[a+2] += z
    n[b] += x; n[b+1] += y; n[b+2] += z
    n[c] += x; n[c+1] += y; n[c+2] += z
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i], y = n[i+1], z = n[i+2]
    const s = 1 / (Math.sqrt(x*x + y*y + z*z) || 1)
    n[i] = x*s; n[i+1] = y*s; n[i+2] = z*s
  }
  geo.attributes.normal.needsUpdate = true
}

/**
 * Multi-source dynamic 3D Zerg living-tissue creep renderer.
 * Combines a HalfFloat 2D Euclidean Signed Distance Field (C2-smooth perimeter, zero grid staircases)
 * with Environment-03.3's procedural multi-generation branching arterial rosettes, tapering 3D root tendrils,
 * translucent blister vesicles, colored wet-mucus specular, rain ripples/runoff, and staggered snow melting.
 */
export class LiveCreep {
  root = new T.Group()
  state = new CreepState()
  sdfWorkspace = new CreepSdfWorkspace()
  map = 'training'
  lastRevision = -1
  lastPadSignature = ''
  hasData = false
  hasServerData = false
  previewKey = ''
  cols = 0
  rows = 0
  cell = CREEP_CELL
  upsample = 4
  texCols = 0
  texRows = 0
  rememberedSources = new Map()

  constructor(scene) {
    this.scene = scene
    this.root.name = 'live-creep-surface'
    this.root.visible = false
    scene.add(this.root)

    const emptyHalf = T.DataUtils.toHalfFloat(-64)
    const zeroHalf = T.DataUtils.toHalfFloat(0)
    this.fieldTexture = new T.DataTexture(
      new Uint16Array([emptyHalf, zeroHalf, zeroHalf, zeroHalf]),
      1,
      1,
      T.RGBAFormat,
      T.HalfFloatType,
    )
    this.fieldTexture.wrapS = T.ClampToEdgeWrapping
    this.fieldTexture.wrapT = T.ClampToEdgeWrapping
    this.fieldTexture.minFilter = T.LinearFilter
    this.fieldTexture.magFilter = T.LinearFilter
    this.fieldTexture.flipY = false
    this.fieldTexture.generateMipmaps = false
    this.fieldTexture.needsUpdate = true

    this.dummyRosette = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, T.RGBAFormat)
    this.dummyRosette.minFilter = T.LinearFilter
    this.dummyRosette.magFilter = T.LinearFilter
    this.dummyRosette.needsUpdate = true
    this.rosetteTexture = null
    this.rosetteFlowTexture = null

    const srcPosArr = Array.from({length: MAX_SOURCES}, () => new T.Vector4(0, 0, 1 / 462, 0))
    const srcRotArr = Array.from({length: MAX_SOURCES}, () => new T.Vector2(1, 0))
    const contactArr = Array.from({length: MAX_CONTACTS}, () => new T.Vector3())

    this.uniforms = {
      uField: Object.assign(texture(this.fieldTexture), {mergeable: false}),
      uRosette: Object.assign(texture(this.dummyRosette), {mergeable: false}),
      uRosetteFlow: Object.assign(texture(this.dummyRosette), {mergeable: false}),
      uTime: uniform(0),
      uRain: uniform(0),
      uSnow: uniform(0),
      uSinceFall: uniform(0),
      uSnowMap: Object.assign(texture(this.dummyRosette), {mergeable: false}),
      uSnowScale: uniform(0),
      uWorldSpan: uniform(new T.Vector2(2560, 1664)),
      uSourceCount: uniform(0, 'int'),
      uSourcePosScale: uniformArray(srcPosArr, 'vec4'),
      uSourceRot: uniformArray(srcRotArr, 'vec2'),
      uContactCount: uniform(0, 'int'),
      uContacts: uniformArray(contactArr, 'vec3'),
      uCreepVisible: uniform(0).onRenderUpdate(() => (this.root.visible ? 1 : 0)),
    }

    const u = this.uniforms
    const h = buildLiveCreepHelpers(u)
    this._creepCovers = h.creepCovers
    this._creepRim = h.creepRim

    this.material = new MeshPhysicalNodeMaterial({
      color: 0x573148,
      roughness: 0.41,
      metalness: 0.04,
      envMapIntensity: 0.55,
      specularIntensity: 1.35,
      specularColor: new T.Color(0xb18cff),
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: T.FrontSide,
    })

    const wPosVert = modelWorldMatrix.mul(vec4(positionLocal, 1.0)).xyz
    const vTissueXZ = varying(wPosVert.xz, 'vLiveCreepXZ')
    const vFieldUv = varying(wPosVert.xz.div(u.uWorldSpan), 'vLiveCreepUv')
    const vObjN = varying(Fn(() => {
      const pN = wPosVert.xz
      const uvN = pN.div(u.uWorldSpan)
      const stepN = float(6.0)
      const duX = vec2(stepN.div(u.uWorldSpan.x), 0.0)
      const duZ = vec2(0.0, stepN.div(u.uWorldSpan.y))
      const hl = h.liveTissueHeight(uvN.sub(duX), pN.sub(vec2(stepN, 0.0)))
      const hr = h.liveTissueHeight(uvN.add(duX), pN.add(vec2(stepN, 0.0)))
      const hd = h.liveTissueHeight(uvN.sub(duZ), pN.sub(vec2(0.0, stepN)))
      const hu = h.liveTissueHeight(uvN.add(duZ), pN.add(vec2(0.0, stepN)))
      return normalize(normalLocal.add(vec3(hl.sub(hr).mul(0.65), 0.0, hd.sub(hu).mul(0.65))))
    })(), 'vLiveCreepObjN')

    this.material.positionNode = Fn(() => {
      const xz = wPosVert.xz
      const fUv = xz.div(u.uWorldSpan)
      const snowContact = float(0.0).toVar()
      const snowLift = float(0.0).toVar()
      If(u.uSnowScale.greaterThan(0.0), () => {
        const pixel = vec2(1.0).div(vec2(textureSize(u.uSnowMap)))
        const snowUv = clamp(fUv, 0.0, 1.0).mul(vec2(1.0).sub(pixel)).add(pixel.mul(0.5))
        const snowBed = u.uSnowMap.sample(snowUv).level(0).rg
        snowContact.assign(snowBed.y)
        snowLift.assign(snowBed.x.mul(u.uSnowScale))
      })
      const hTissue = h.liveTissueHeight(fUv, xz)
      const lift = snowLift.add(hTissue.mul(float(1.0).sub(snowContact.mul(0.52)))).add(0.08)
      return positionLocal.add(vec3(0.0, lift, 0.0))
    })()

    // Fragment mask: fast-accept opaque interior (~85% of creep pixels), skipping rim/vascular math.
    this.material.maskNode = Fn(() => {
      const q = u.uField.sample(vFieldUv).level(0)
      const keep = bool(false).toVar()
      If(q.r.greaterThan(OPAQUE_DEPTH + MAX_SCALLOP), () => {
        keep.assign(true)
      }).ElseIf(q.r.greaterThan(-MAX_SCALLOP - TIP_LENGTH), () => {
        const rim = h.creepRim(vFieldUv, vTissueXZ, q)
        If(rim.x.greaterThan(-TIP_LENGTH), () => {
          const ros = h.sampleVascularField(rim)
          const root = rootProfile(rim.x, rim.w, ros.x, q.b)
          const film = smoothstep(-5.5, OPAQUE_DEPTH, rim.x.add(q.b.mul(ros.y).mul(2.6)))
          const coverage = mix(film, float(1.0), root.mul(0.72))
          keep.assign(coverage.greaterThanEqual(0.012))
        })
      })
      return keep
    })()

    // Shadow mask: only the opaque bed casts a shadow; translucent skirt lies flat.
    this.material.maskShadowNode = Fn(() => h.creepCovers(vFieldUv, vTissueXZ))()

    // Shared per-fragment creep shading evaluation (computed once per fragment).
    const vColAlpha = vec4(0.0, 0.0, 0.0, 1.0).toVar('lcColAlpha')
    const vMeta = vec4(0.0).toVar('lcMeta') // x: bolusHeight, y: veinGloss, z: wetFilm, w: peakPulse
    const vMicro = vec2(0.0).toVar('lcMicro')
    const vBlood = vec3(0.0).toVar('lcBlood')

    const evalLiveCreepFrag = Fn(() => {
      const q = u.uField.sample(vFieldUv).level(0)
      const rim = h.creepRim(vFieldUv, vTissueXZ, q)
      const dPdx = dFdx(vTissueXZ)
      const dPdy = dFdy(vTissueXZ)
      const vFlow = h.evalVascularWithFlow(rim, dPdx, dPdy)
      const ros = vFlow.ros
      const body = tissueBody(rim.x)
      const root = rootProfile(rim.x, rim.w, ros.x, q.b)
      const film = smoothstep(-5.5, OPAQUE_DEPTH, rim.x.add(q.b.mul(ros.y).mul(2.6)))
      const coverage = mix(film, float(1.0), root.mul(0.72))

      const cap = capillarySubNet(vTissueXZ).mul(body)

      // Smooth per-pixel finite-difference vessel normal (eps=1.4, gain=0.62 matching original e1ceeef)
      // using ONLY 2 mip-filtered taps on the winning rosette instead of 2x2 coarse-quad dFdx/dFdy
      // (eliminates pixelated specular speckles) or 2x full 20-source loops (keeps full perf speedup).
      const microGrad = vec2(0.0).toVar()
      If(vFlow.winGain.greaterThan(0.001), () => {
        const sX = u.uRosette.sample(vFlow.winUv.add(vFlow.winDuX)).grad(vFlow.winUvDx, vFlow.winUvDy)
        const sZ = u.uRosette.sample(vFlow.winUv.add(vFlow.winDuZ)).grad(vFlow.winUvDx, vFlow.winUvDy)
        const hX = sX.z.mul(1.35).add(sX.x.mul(1.10)).add(sX.w.mul(0.60)).mul(vFlow.winGain)
        const hZ = sZ.z.mul(1.35).add(sZ.x.mul(1.10)).add(sZ.w.mul(0.60)).mul(vFlow.winGain)
        const gradScale = mix(float(0.32), float(0.62), body)
        microGrad.assign(vec2(vFlow.winScore.sub(hX), vFlow.winScore.sub(hZ)).mul(gradScale))
      })

      const strands = mix(root, clamp(ros.y.mul(0.21).add(ros.x.mul(0.82)).add(cap.x.mul(0.25)), 0.0, 1.0), body)
      const grain = noiseC(vTissueXZ.mul(0.135))
      const salt = noiseC(vTissueXZ.mul(0.37))
      const heightTex = clamp(
        float(0.24).add(ros.z.mul(0.58)).add(cap.y.mul(0.10)).add(cap.x.mul(0.08)).add(noiseC(vTissueXZ.mul(0.042)).sub(0.5).mul(0.14)),
        0.0,
        1.0,
      )
      const vigor = clamp(q.a, 0.26, 1.0)
      const pulse = pow(float(0.5).add(sin(u.uTime.mul(3.33).sub(q.g.mul(22.0)).add(grain.mul(1.9))).mul(0.5)), 4.0).mul(smoothstep(0.32, 0.95, vigor))
      const alive = float(0.64).add(vigor.mul(0.36))

      const meat = mix(vec3(0.113, 0.057, 0.121), vec3(0.269, 0.124, 0.215), clamp(heightTex.mul(0.36).add(grain.mul(0.44)).add(salt.mul(0.20)), 0.0, 1.0))
      const cord = mix(vec3(0.188, 0.078, 0.162), vec3(0.372, 0.154, 0.256), strands.mul(0.56).add(pulse.mul(0.22)))

      const flowAlive = smoothstep(0.28, 0.94, vigor)
      const vesselMask = mix(clamp(root.mul(1.10), 0.0, 1.0), smoothstep(0.10, 0.72, ros.x), body)
      const redVessel = clamp(vFlow.redLumen.mul(vesselMask), 0.0, 1.0)
      const cyanVessel = clamp(vFlow.cyanLumen.mul(vesselMask), 0.0, 1.0)

      const rPhase = vFlow.redMeta.x.mul(13.5).sub(u.uTime.mul(1.55)).add(vFlow.redMeta.y.mul(6.28318))
      const rWave = smoothstep(0.26, 0.98, float(0.5).add(sin(rPhase).mul(0.5)))
      const rBolus = pow(rWave, 2.7).mul(flowAlive)

      const cPhase = vFlow.cyanMeta.x.mul(12.0).add(u.uTime.mul(1.28)).add(vFlow.cyanMeta.y.mul(6.28318))
      const cWave = smoothstep(0.28, 0.98, float(0.5).add(sin(cPhase).mul(0.5)))
      const cBolus = pow(cWave, 2.9).mul(flowAlive)

      const redPulse = redVessel.mul(rBolus)
      const cyanPulse = cyanVessel.mul(cBolus)
      const peakPulse = max(redPulse, cyanPulse)

      const redCord = mix(cord, vec3(0.56, 0.072, 0.092), clamp(redVessel.mul(float(0.08).add(rBolus.mul(0.84))), 0.0, 0.92))
      const flowCord = mix(redCord, vec3(0.082, 0.365, 0.455), clamp(cyanVessel.mul(float(0.08).add(cBolus.mul(0.84))), 0.0, 0.92))
      const tissueColor = mix(meat, flowCord, strands.mul(mix(float(0.88), float(0.58), body))).toVar()
      const vesicles = smoothstep(0.14, 0.78, ros.w).mul(body)
      tissueColor.assign(mix(tissueColor, vec3(0.292, 0.108, 0.266).add(vec3(0.102, 0.034, 0.060).mul(pulse)), vesicles.mul(0.46)))
      // Subtle grounded rim darkening compensates for castShadow=false with zero shadow-pass overhead.
      tissueColor.mulAssign(float(0.91).add(grain.mul(0.09)).mul(alive).mul(mix(float(0.86), float(1.0), body)))

      const bolusHeight = redPulse.add(cyanPulse).mul(0.95)
      const veinGloss = clamp(strands.mul(0.62).add(vesicles.mul(0.88)).add(float(1.0).sub(body).mul(film).mul(0.28)).add(peakPulse.mul(0.38)), 0.0, 1.0)

      If(u.uRain.greaterThan(0.0), () => {
        const stream = pow(float(0.5).add(sin(vTissueXZ.x.mul(0.16).add(vTissueXZ.y.mul(0.13)).sub(u.uTime.mul(4.9)).add(heightTex.mul(15.0))).mul(0.5)), 7.0)
        tissueColor.mulAssign(mix(float(1.0), float(0.86), u.uRain))
        tissueColor.addAssign(vec3(0.026, 0.038, 0.048).mul(stream).mul(strands).mul(u.uRain))
      })

      const snowMask = float(0.0).toVar()
      const wetFilm = float(0.0).toVar()
      If(u.uSnow.greaterThan(0.0), () => {
        const snow = h.snowPatchesB(vTissueXZ).mul(u.uSnow)
        tissueColor.assign(mix(tissueColor, vec3(0.34, 0.48, 0.61), snow.y.mul(0.31)))
        tissueColor.assign(mix(tissueColor, vec3(0.77, 0.855, 0.94), snow.x.mul(0.96)))
        wetFilm.assign(snow.z.add(snow.y.mul(0.38)))
        snowMask.assign(snow.x)
      })

      const bloodHide = coverage.mul(float(1.0).sub(snowMask.mul(0.88)))
      const bloodSub = vec3(0.22, 0.018, 0.020).mul(redPulse.mul(float(0.45).add(strands.mul(0.55))))
        .add(vec3(0.014, 0.135, 0.190).mul(cyanPulse.mul(float(0.45).add(strands.mul(0.55)))))
        .mul(bloodHide)

      vColAlpha.assign(vec4(sRGBTransferEOTF(tissueColor), coverage.mul(0.994)))
      vMeta.assign(vec4(bolusHeight, veinGloss, wetFilm, peakPulse))
      vMicro.assign(microGrad.mul(float(1.0).add(peakPulse.mul(0.28))))
      vBlood.assign(bloodSub)
      return vColAlpha
    })().toVar('lcEvaluated')

    this.material.colorNode = vec4(evalLiveCreepFrag.rgb, 1.0)
    this.material.opacityNode = evalLiveCreepFrag.a

    this.material.normalNode = Fn(() => {
      // Touch evalLiveCreepFrag so vMicro and vMeta are populated before normal evaluation.
      const _sync = evalLiveCreepFrag.a.mul(0.0)
      const microN = vec3(vMicro.x.add(_sync), 0.0, vMicro.y).toVar()
      const dPosX = dFdx(vTissueXZ)
      const dPosY = dFdy(vTissueXZ)
      const detB = dPosX.x.mul(dPosY.y).sub(dPosX.y.mul(dPosY.x))
      const dBx = dFdx(vMeta.x)
      const dBy = dFdy(vMeta.x)
      If(abs(detB).greaterThan(1e-5), () => {
        const invDet = float(1.0).div(detB)
        const bGradRaw = vec2(dBx.mul(dPosY.y).sub(dBy.mul(dPosX.y)), dPosX.x.mul(dBy).sub(dPosY.x.mul(dBx))).mul(invDet)
        const gLen = length(bGradRaw)
        const bGrad = bGradRaw.mul(min(float(1.0), float(0.85).div(max(gLen, 1e-4))))
        microN.addAssign(vec3(bGrad.x.negate(), 0.0, bGrad.y.negate()).mul(0.85))
      })
      If(u.uRain.greaterThan(0.001), () => {
        const impacts = h.rainReliefB(vTissueXZ)
        microN.addAssign(vec3(impacts.y.negate(), 0.0, impacts.z.negate()).mul(u.uRain))
      })
      // Add perturbation in world space BEFORE transforming/normalizing to view space:
      // `transformNormalByViewMatrix` normalizes its input, so passing `microN` directly would
      // blow tiny gradients up to unit length and turn zero-gradient flat tissue into NaN black pits.
      return transformNormalByViewMatrix(normalize(vObjN).add(microN), cameraViewMatrix)
    })()

    this.material.roughnessNode = Fn(() => {
      const _sync = evalLiveCreepFrag.a.mul(0.0)
      return mix(float(0.46), float(0.11), clamp(u.uRain.mul(0.82).add(vMeta.z).add(vMeta.y.mul(0.45)).add(_sync), 0.0, 1.0))
    })()

    const shadowMask = captureEnvShadowMask(this.material)
    this.material.outputNode = Fn(() => {
      const base = output
      const _sync = evalLiveCreepFrag.a.mul(0.0)
      const litLuma = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722))
      const bloodLit = clamp(litLuma.mul(5.2).mul(float(0.25).add(shadowMask.mul(0.75))).add(0.16).add(_sync), 0.0, 1.20)
      return vec4(base.rgb.add(vBlood.mul(bloodLit)), base.a)
    })()

    this.depthMaterial = null
    this.chunks = new Map()
    this.rawGrid = new Uint16Array(0)
    this.waterMask = new Uint8Array(0)
    this.lastBuildAt = -Infinity
    this.pendingBuild = null
    this.creepSettingsScratch = {creep: true}
  }

  ensureRosette() {
    if (this.rosetteTexture) return
    const {rosette, flow} = bakeVascularRosettePair()
    this.rosetteTexture = rosette
    this.rosetteFlowTexture = flow
    this.uniforms.uRosette.value = rosette
    this.uniforms.uRosetteFlow.value = flow
  }

  // Workers compress the tissue below the metal steps. Clip only the buried
  // parts of the pad before it writes depth.
  coverLandingPad(material) {
    if (!material?.isNodeMaterial) return
    const {uWorldSpan, uCreepVisible} = this.uniforms
    const keepMask = Fn(() => {
      const keep = bool(true).toVar()
      If(uCreepVisible.greaterThan(0.5), () => {
        If(this._creepCovers(positionWorld.xz.div(uWorldSpan), positionWorld.xz), () => {
          keep.assign(false)
        })
      })
      return keep
    })()
    chainEnvMask(material, keepMask)
  }

  // Smoothly flatten and bury ground grass blades / reeds rooted under live creep
  // in the vertex stage so blades never poke through the purple membrane and never
  // leave floating half-sliced tips. Banners / pennants stay intact via `kindAttr`.
  coverFoliage(material, {rootAttr, kindAttr = null} = {}) {
    if (!material?.isNodeMaterial || !material.positionNode || !rootAttr) return
    const prevPos = material.positionNode
    const {uField, uWorldSpan, uCreepVisible} = this.uniforms
    const creepRim = this._creepRim
    material.positionNode = Fn(() => {
      const pos = vec3(prevPos).toVar()
      const root = attribute(rootAttr, 'vec3')
      const isGrass = kindAttr ? attribute(kindAttr, 'float').lessThan(0.5) : bool(true)
      If(uCreepVisible.greaterThan(0.5).and(isGrass), () => {
        const fUv = root.xz.div(uWorldSpan)
        const q = uField.sample(fUv).level(0)
        If(q.r.greaterThan(-MAX_SCALLOP - 4.0), () => {
          const rim = creepRim(fUv, root.xz, q)
          const bury = smoothstep(-3.0, 1.5, rim.x)
          const buried = vec3(root.x, root.y.sub(3.0), root.z)
          pos.assign(mix(pos, buried, bury))
        })
      })
      return pos
    })()
  }

  // Fragment-level suppression for ground-level instanced foliage (e.g. tree-style ground ferns).
  coverGroundMask(material) {
    if (!material?.isNodeMaterial) return
    const {uField, uWorldSpan, uCreepVisible} = this.uniforms
    const creepRim = this._creepRim
    const keepMask = Fn(() => {
      const keep = bool(true).toVar()
      If(uCreepVisible.greaterThan(0.5), () => {
        const fUv = positionWorld.xz.div(uWorldSpan)
        const q = uField.sample(fUv).level(0)
        If(q.r.greaterThan(MAX_SCALLOP), () => {
          keep.assign(false)
        }).ElseIf(q.r.greaterThan(-MAX_SCALLOP), () => {
          const rim = creepRim(fUv, positionWorld.xz, q)
          If(rim.x.greaterThan(0.0), () => {
            keep.assign(false)
          })
        })
      })
      return keep
    })()
    chainEnvMask(material, keepMask)
  }

  // Fast O(1) CPU query against the 8u-resolution signed distance field so low placed
  // ground shrubs/ferns (D06/D07) hide cleanly when covered by active creep.
  isCoveredAt(x, z, margin = 4) {
    if (!this.root.visible || !this.hasData || !this.texCols || !this.texRows) return false
    const sdf = this.sdfWorkspace.sdf
    if (!sdf || sdf.length < this.texCols * this.texRows) return false
    const spanW = this.uniforms.uWorldSpan.value.x
    const spanH = this.uniforms.uWorldSpan.value.y
    if (spanW <= 0 || spanH <= 0) return false
    const tx = Math.floor((x / spanW) * this.texCols)
    const ty = Math.floor((z / spanH) * this.texRows)
    if (tx < 0 || tx >= this.texCols || ty < 0 || ty >= this.texRows) return false
    return sdf[ty * this.texCols + tx] > -margin
  }

  setMap(map) {
    if (this.map === map && this.chunks.size === 0) return
    this.map = map
    this.clearChunks()
    this.lastRevision = -1
    this.lastPadSignature = ''
    this.lastBuildAt = -Infinity
    this.pendingBuild = null
    this.hasData = false
    this.rememberedSources.clear()
    this.waterMask = new Uint8Array(0)
    const {width, height} = mapSize(map)
    this.uniforms.uWorldSpan.value.set(width, height)
  }

  clearChunks() {
    for (const chunk of this.chunks.values()) {
      this.root.remove(chunk.mesh)
      chunk.mesh.geometry.dispose()
    }
    this.chunks.clear()
  }

  reset() {
    this.state.reset()
    this.lastRevision = -1
    this.lastPadSignature = ''
    this.lastBuildAt = -Infinity
    this.pendingBuild = null
    this.hasData = false
    this.hasServerData = false
    this.previewKey = ''
    this.rememberedSources.clear()
    this.uniforms.uSourceCount.value = 0
    this.root.visible = false
    for (const chunk of this.chunks.values()) chunk.mesh.visible = false
  }

  // Shoreline and texture storage depend only on the map, not on explored
  // terrain. Never infer a source, touch visibility or advance creep here.
  prewarmShore(frame) {
    if (this.hasData || (frame?.aiRace !== 'zerg' && frame?.playerRace !== 'zerg')) return
    const {width, height} = mapSize(this.map)
    const cols = Math.max(1, Math.ceil(width / CREEP_CELL))
    const rows = Math.max(1, Math.ceil(height / CREEP_CELL))
    // Keep larger custom layouts on demand.
    if (cols * rows > 65536) return
    this.cell = CREEP_CELL
    this.privateEnsureBuffers(cols, rows)
    if (width >= CHUNK_WORLD && height >= CHUNK_WORLD) this.prepareChunkPlane()
  }

  prepareChunkPlane() {
    return this.chunkPlane ??= new T.PlaneGeometry(CHUNK_WORLD, CHUNK_WORLD, CHUNK_SEG, CHUNK_SEG).rotateX(-Math.PI / 2)
  }

  privateEnsureBuffers(cols, rows) {
    const upsample = cols * rows <= 8192 ? 4 : 2 // 8 world units/texel on 2560x1664, 16 on 8192x8192
    const texCols = cols * upsample
    const texRows = rows * upsample
    if (
      this.cols === cols &&
      this.rows === rows &&
      this.texCols === texCols &&
      this.texRows === texRows &&
      this.waterMask.length === texCols * texRows
    ) {
      return
    }
    this.cols = cols
    this.rows = rows
    this.upsample = upsample
    this.texCols = texCols
    this.texRows = texRows
    this.rawGrid = new Uint16Array(cols * rows)
    const texSize = texCols * texRows

    const spanW = cols * this.cell
    const spanH = rows * this.cell
    this.waterMask = new Uint8Array(texSize)
    const relief = hasRelief(this.map) ? stormRegion(this.map) : null
    for (let ty = 0; ty < texRows; ty++) {
      const wz = ((ty + 0.5) / texRows) * spanH
      for (let tx = 0; tx < texCols; tx++) {
        const wx = ((tx + 0.5) / texCols) * spanW
        let dry = 1
        if (this.map === 'coastal' && !coastalWalkable({x: wx, y: wz}, 0)) dry = 0
        else if (relief && relief.heightAt(wx, wz) <= relief.water + 2.5) dry = 0
        this.waterMask[ty * texCols + tx] = dry
      }
    }

    this.sdfWorkspace.ensure(texCols, texRows, this.waterMask)

    this.fieldTexture.dispose()
    const halfRgba = new Uint16Array(texSize * 4)
    this.fieldTexture = new T.DataTexture(halfRgba, texCols, texRows, T.RGBAFormat, T.HalfFloatType)
    this.fieldTexture.wrapS = T.ClampToEdgeWrapping
    this.fieldTexture.wrapT = T.ClampToEdgeWrapping
    this.fieldTexture.minFilter = T.LinearFilter
    this.fieldTexture.magFilter = T.LinearFilter
    this.fieldTexture.flipY = false
    this.fieldTexture.generateMipmaps = false
    this.fieldTexture.needsUpdate = true
    this.uniforms.uField.value = this.fieldTexture
  }

  collectZergPads(frame) {
    const pads = []
    const entities = frame?.entities
    if (!entities) return {pads, signature: ''}
    let sig = ''
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      if (e.hp <= 0 || e.started === false || e.flying || e.uprooted) continue
      if (!ZERG_PAD_KINDS.has(e.kind)) continue
      const r = D[e.kind]?.r ?? 36
      const rx = Math.round(e.x)
      const ry = Math.round(e.y)
      pads.push({x: rx, y: ry, r})
      sig += `${e.id}:${rx},${ry};`
    }
    return {pads, signature: sig}
  }

  syncSources(frame, gmPreview) {
    const entities = frame?.entities
    if (entities) {
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i]
        if (e.hp <= 0 || e.started === false) continue
        const extent = sourceExtentForEntity(e)
        if (extent <= 0) continue
        const idNum = Number(e.id) || (i + 1)
        const h1 = Math.imul(idNum, 2654435761) >>> 0
        const h2 = Math.imul(idNum, 1597334677) >>> 0
        const quadrant = h1 & 3
        const angle = ((h2 % 360) * Math.PI) / 180
        this.rememberedSources.set(idNum, {
          id: idNum,
          x: e.x,
          y: e.y,
          invExtent: 1 / extent,
          priority: sourcePriority(extent),
          quadrant,
          cosA: Math.cos(angle),
          sinA: Math.sin(angle),
        })
      }
    }

    // Prune remembered sources only after their creep footprint has completely decayed
    if (this.cols > 0 && this.rows > 0) {
      for (const [id, src] of this.rememberedSources) {
        const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(src.x / this.cell)))
        const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(src.y / this.cell)))
        if ((this.rawGrid[cy * this.cols + cx] & 63) === 0) {
          this.rememberedSources.delete(id)
        }
      }
    }

    const list = Array.from(this.rememberedSources.values())
    if (list.length === 0 && gmPreview && this.previewAnchor) {
      list.push({
        id: -1,
        x: this.previewAnchor.x,
        y: this.previewAnchor.y,
        invExtent: 1 / 462,
        priority: 3,
        quadrant: 0,
        cosA: 1,
        sinA: 0,
      })
    }

    list.sort((a, b) => b.priority - a.priority || a.id - b.id)
    const count = Math.min(MAX_SOURCES, list.length)
    this.uniforms.uSourceCount.value = count
    const posArr = this.uniforms.uSourcePosScale.array ?? this.uniforms.uSourcePosScale.value
    const rotArr = this.uniforms.uSourceRot.array ?? this.uniforms.uSourceRot.value
    for (let i = 0; i < count; i++) {
      const s = list[i]
      posArr[i].set(s.x, s.y, s.invExtent, s.quadrant)
      rotArr[i].set(s.cosA, s.sinA)
    }
  }

  accept(frame, gmPreview = false) {
    let snap = frame?.creep
    const hasServer = Boolean(snap && snap.runs && snap.runs.length > 0)
    this.hasServerData = hasServer
    if (!hasServer && gmPreview && frame?.rosterMode !== undefined) {
      snap = this.buildPreviewSnapshot(frame)
    }
    if (!snap || !snap.runs || snap.runs.length === 0) {
      if (this.hasData) {
        this.hasData = false
        this.lastRevision = -1
        this.lastPadSignature = ''
        this.lastBuildAt = -Infinity
        this.pendingBuild = null
        this.previewKey = ''
        this.rememberedSources.clear()
        this.uniforms.uSourceCount.value = 0
        this.root.visible = false
        for (const chunk of this.chunks.values()) chunk.mesh.visible = false
      }
      return
    }

    this.ensureRosette()
    const {pads, signature} = this.collectZergPads(frame)
    if (
      snap.revision === this.lastRevision &&
      signature === this.lastPadSignature &&
      snap.cols === this.cols &&
      snap.rows === this.rows
    ) {
      this.pendingBuild = null
      this.syncSources(frame, gmPreview)
      return
    }

    // Use the same match clock as the interpolated surface update. Pausing
    // the game must not age a pending upload or advance creep independently.
    const now = (frame.tick ?? 0) * 1000 / HZ
    const structural = !this.hasData || signature !== this.lastPadSignature || snap.cols !== this.cols || snap.rows !== this.rows
    if (!structural && now >= this.lastBuildAt && now - this.lastBuildAt < 220) {
      this.pendingBuild = {snap, pads, signature, frame, gmPreview}
      this.syncSources(frame, gmPreview)
      return
    }
    this.commitBuild(snap, pads, signature, frame, gmPreview, now)
  }

  commitBuild(snap, pads, signature, frame, gmPreview, now) {
    this.pendingBuild = null
    this.lastBuildAt = now
    this.lastRevision = snap.revision
    this.lastPadSignature = signature
    this.cell = snap.cell || CREEP_CELL
    const {cols, rows, runs} = snap
    this.privateEnsureBuffers(cols, rows)

    const {width, height} = mapSize(this.map)
    const spanW = cols * this.cell
    const spanH = rows * this.cell
    this.uniforms.uWorldSpan.value.set(spanW, spanH)

    const raw = this.rawGrid
    raw.fill(0)
    let p = 0
    while (p < runs.length) {
      const start = runs[p]
      const len = runs[p + 1]
      for (let k = 0; k < len; k++) {
        raw[start + k] = runs[p + 2 + k]
      }
      p += 2 + len
    }

    this.syncSources(frame, gmPreview)

    const chunksX = Math.max(1, Math.ceil(width / CHUNK_WORLD))
    const chunksZ = Math.max(1, Math.ceil(height / CHUNK_WORLD))
    const activeChunks = new Set()
    const texelWorld = this.cell / this.upsample

    this.sdfWorkspace.build({
      raw,
      cols,
      rows,
      upsample: this.upsample,
      texelWorld,
      waterMask: this.waterMask,
      zergPads: pads,
      outHalf: this.fieldTexture.image.data,
      chunkWorld: CHUNK_WORLD,
      chunksX,
      chunksZ,
      activeChunks,
    })

    this.fieldTexture.needsUpdate = true
    this.hasData = activeChunks.size > 0
    this.syncChunks(activeChunks, width, height)
  }

  buildPreviewSnapshot(frame) {
    const {width, height} = mapSize(this.map)
    const cols = Math.max(1, Math.ceil(width / CREEP_CELL))
    const rows = Math.max(1, Math.ceil(height / CREEP_CELL))
    const selfTeam = frame.viewerTeam ?? 0
    const anchor = frame.entities?.find(e => e.team === selfTeam && D[e.kind]?.building)
      ?? frame.entities?.find(e => e.team === selfTeam)
      ?? {x: width * 0.25, y: height * 0.65}
    this.previewAnchor = {x: anchor.x, y: anchor.y}
    const ax = Math.round(anchor.x / CREEP_CELL)
    const ay = Math.round(anchor.y / CREEP_CELL)
    const key = `${this.map}:${ax}:${ay}`
    if (key === this.previewKey && this.cachedPreview) return this.cachedPreview
    this.previewKey = key
    const runs = []
    const rCells = 13
    for (let cy = Math.max(0, ay - rCells); cy <= Math.min(rows - 1, ay + rCells); cy++) {
      let start = -1
      const vals = []
      for (let cx = Math.max(0, ax - rCells); cx <= Math.min(cols - 1, ax + rCells); cx++) {
        const d = Math.hypot(cx - ax, cy - ay)
        if (d <= rCells + 0.35) {
          const idx = cy * cols + cx
          if (start < 0) start = idx
          const dist6 = Math.min(63, Math.round((d / rCells) * 63))
          vals.push(63 | (1 << 6) | (dist6 << 7))
        } else if (start >= 0) {
          runs.push(start, vals.length, ...vals)
          start = -1
          vals.length = 0
        }
      }
      if (start >= 0) runs.push(start, vals.length, ...vals)
    }
    this.cachedPreview = {cols, rows, cell: CREEP_CELL, revision: -900000 - ax * 512 - ay, runs}
    return this.cachedPreview
  }

  syncChunks(activeKeys, mapW, mapH) {
    for (const [key, chunk] of this.chunks) {
      if (!activeKeys.has(key)) chunk.mesh.visible = false
    }
    const relief = hasRelief(this.map) ? stormRegion(this.map) : null
    for (const key of activeKeys) {
      let chunk = this.chunks.get(key)
      if (!chunk) {
        const cx = key % 1024
        const cz = (key - cx) / 1024
        const x0 = cx * CHUNK_WORLD
        const z0 = cz * CHUNK_WORLD
        const spanX = Math.min(CHUNK_WORLD, mapW - x0)
        const spanZ = Math.min(CHUNK_WORLD, mapH - z0)
        if (spanX <= 0 || spanZ <= 0) continue
        const segX = Math.max(8, Math.round((spanX / CHUNK_WORLD) * CHUNK_SEG))
        const segZ = Math.max(8, Math.round((spanZ / CHUNK_WORLD) * CHUNK_SEG))
        const geo = spanX === CHUNK_WORLD && spanZ === CHUNK_WORLD
          ? this.prepareChunkPlane().clone()
          : new T.PlaneGeometry(spanX, spanZ, segX, segZ).rotateX(-Math.PI / 2)
        const centerX = x0 + spanX * 0.5
        const centerZ = z0 + spanZ * 0.5
        if (relief) fitCreepChunk(geo, relief, centerX, centerZ)
        const mesh = new T.Mesh(geo, this.material)
        mesh.position.set(centerX, 0, centerZ)
        mesh.receiveShadow = true
        mesh.castShadow = false
        mesh.userData.skipFieldDepth = true
        mesh.matrixAutoUpdate = false
        mesh.updateMatrix()
        mesh.renderOrder = GROUND_SURFACE_RENDER_ORDER
        this.root.add(mesh)
        chunk = {mesh, x0, z0, x1: x0 + spanX, z1: z0 + spanZ}
        this.chunks.set(key, chunk)
      }
      chunk.mesh.visible = true
    }
  }

  update(time, settings, poses, surface, camera = null, selected = null) {
    if (this.pendingBuild) {
      const now = time * 1000
      if (now - this.lastBuildAt >= 220) {
        const b = this.pendingBuild
        this.commitBuild(b.snap, b.pads, b.signature, b.frame, b.gmPreview, now)
      }
    }
    if (!this.hasData) {
      this.root.visible = false
      return
    }
    this.root.visible = true
    const cs = this.creepSettingsScratch
    Object.assign(cs, settings)
    cs.creep = true
    const state = this.state.update(time, cs)
    const u = this.uniforms
    const cover = groundSnow(settings)
    const hasSnowTex = !hasRelief(this.map) && surface?.snowTexture && surface?.snowSize
    u.uTime.value = time
    u.uRain.value = state.rain
    u.uSinceFall.value = state.sinceFall
    u.uSnow.value = state.snow * Math.min(1, Math.max(0.25, cover * 6), settings.snowDepth ?? 1)
    u.uSnowMap.value = hasSnowTex ? surface.snowTexture : this.dummyRosette
    u.uSnowScale.value = (hasSnowTex && cover > 0 && settings.scene === 'terrain') ? surface.snowSize.heightScale : 0

    // Do not punch moving vertex-depression craters under grounded units: at 40° oblique view,
    // dropping an 8-unit mesh grid under moving units creates visible parallax spatial waves ("空间波动")
    // and moving Depth-AO halos. Grounded membrane thickness + selection-ring depth bias keep feet and rings clean.
    u.uContactCount.value = 0
  }

  ringClearance(x, z, r) {
    if (!this.root.visible || !this.hasData || this.cols === 0) return 0
    const pad = r + 20
    const minCx = Math.max(0, Math.floor((x - pad) / this.cell))
    const maxCx = Math.min(this.cols - 1, Math.floor((x + pad) / this.cell))
    const minCy = Math.max(0, Math.floor((z - pad) / this.cell))
    const maxCy = Math.min(this.rows - 1, Math.floor((z + pad) / this.cell))
    for (let cy = minCy; cy <= maxCy; cy++) {
      const off = cy * this.cols
      for (let cx = minCx; cx <= maxCx; cx++) {
        if ((this.rawGrid[off + cx] & 63) > 0) return 1.65
      }
    }
    return 0
  }

  buildPrewarmMesh() {
    const geo = new T.PlaneGeometry(16, 16, 1, 1).rotateX(-Math.PI / 2)
    const mesh = new T.Mesh(geo, this.material)
    mesh.receiveShadow = true
    mesh.castShadow = false
    mesh.frustumCulled = false
    mesh.userData.skipFieldDepth = true
    return mesh
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.clearChunks()
    this.chunkPlane?.dispose()
    this.chunkPlane = null
    this.root.removeFromParent()
    this.depthMaterial?.dispose()
    this.material.dispose()
    this.fieldTexture.dispose()
    this.dummyRosette.dispose()
    this.rosetteTexture?.dispose()
    this.rosetteFlowTexture?.dispose()
    disposeTree(this.root)
  }
}
