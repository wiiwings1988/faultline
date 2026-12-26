import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  attribute,
  clamp,
  dot,
  exp,
  float,
  length,
  max,
  min,
  positionLocal,
  select,
  sin,
  smoothstep,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {mapLayout} from '../../../../domain/shared.ts'
import {createWindTsl, createWindUniforms, updateWindUniforms} from '../weather/wind-shader.mjs'
import {applyBannerAssignments, evalRacialBannerClothTsl, resolveBannerAssignments} from '../racial-banners.mjs'

const source = seed => () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296

class Builder {
  p = []; c = []; roots = []; levers = []; kinds = []; races = []; indices = []
  vertex(p, c, anchor, lever, phase, kind, race = 0) {
    const i = this.p.length / 3
    this.p.push(...p); this.c.push(...c); this.roots.push(...anchor); this.levers.push(lever, phase); this.kinds.push(kind); this.races.push(race)
    return i
  }
  quad(a, b, c, d) {this.indices.push(a, b, d, a, d, c)}
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.setAttribute('anchor', new T.Float32BufferAttribute(this.roots, 3))
    g.setAttribute('leverage', new T.Float32BufferAttribute(this.levers, 2))
    g.setAttribute('vegetationKind', new T.Float32BufferAttribute(this.kinds, 1))
    g.setAttribute('bannerRace', new T.Float32BufferAttribute(this.races, 1))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}

function buildVegetationMaterial(uniforms) {
  const material = new MeshStandardNodeMaterial({vertexColors: false, roughness: 0.88, side: T.DoubleSide})
  const {envBase, envSpring} = createWindTsl(uniforms)
  const uWind = uniforms.envWind
  const uTime = uniforms.envTime

  const aLeverage = attribute('leverage', 'vec2')
  const aKind = attribute('vegetationKind', 'float')
  const aBannerRace = attribute('bannerRace', 'float')

  const vType = varying(aKind, 'vVegType')
  const vChart = varying(aLeverage, 'vVegChart')
  const vBannerRace = varying(aBannerRace, 'vVegBannerRace')

  material.positionNode = Fn(() => {
    const p = positionLocal
    const anchor = attribute('anchor', 'vec3')
    const leverage = aLeverage
    const kind = aKind
    const u = leverage.x
    const q = leverage.y
    const gust = envBase(anchor.xz)
    const strength = clamp(gust.div(0.78), 0.0, 1.6)
    const direction = uWind.xy
    const across = vec2(direction.y.negate(), direction.x)

    // Grass blade
    const response = float(1.0).sub(exp(max(float(0.0), gust).mul(-0.9)))
    const bend = min(float(0.72), min(strength, float(1.0)).mul(0.08).add(response.mul(0.86)))
    const flutterG = strength.mul(0.055).mul(sin(uTime.mul(6.2).add(q).sub(dot(anchor.xz, direction).mul(0.047))))
    const recoilGRaw = envSpring(anchor.xz, float(0.0))
    const recoilG = recoilGRaw.div(float(1.0).add(length(recoilGRaw).div(0.48)))
    const grassXZ = p.xz.add(direction.mul(u.mul(bend))).add(across.mul(u.mul(flutterG))).add(recoilG.mul(u))
    const grassY = p.y.sub(u.mul(bend.mul(0.18).add(bend.mul(bend).mul(0.42)).add(dot(recoilG, recoilG).mul(0.22))))
    const grassPos = vec3(grassXZ.x, grassY, grassXZ.y)

    // Torn cloth pennant
    const spread = smoothstep(0.025, 0.74, gust.add(strength.mul(0.18)))
    const reach = u.mul(67.0)
    const wave = uTime.mul(7.5).sub(u.mul(12.8)).sub(dot(anchor.xz, direction).mul(0.024)).add(q.mul(3.1))
    const flutterF = sin(wave).mul(0.63).add(sin(wave.mul(1.71).add(q)).mul(0.37)).mul(strength)
    const fringe = u.mul(u).mul(sin(uTime.mul(15.4).sub(u.mul(23.1)).add(q.mul(5.2)))).mul(strength)
    const recoilFRaw = envSpring(anchor.xz, float(1.0))
    const recoilF = recoilFRaw.div(float(1.0).add(length(recoilFRaw).div(0.8)))
    const gustCap = min(gust, float(1.5))
    const flagXZ = anchor.xz
      .add(direction.mul(reach.mul(float(0.1).add(spread.mul(0.9)))))
      .add(across.mul(u.mul(float(5.2).add(gustCap.mul(5.8))).mul(flutterF).add(fringe.mul(2.6))))
      .add(recoilF.mul(reach.mul(0.72)))
    const flagY = anchor.y
      .sub(q.mul(24.0))
      .sub(reach.mul(0.45).mul(spread.oneMinus()))
      .add(u.mul(gustCap.mul(2.3).add(flutterF.mul(3.2))))
      .add(fringe.mul(2.1))
      .add(u.mul(3.5).mul(dot(recoilF, across)))
    const flagPos = vec3(flagXZ.x, flagY, flagXZ.y)

    return select(kind.lessThan(0.5), grassPos, flagPos)
  })()

  material.colorNode = Fn(() => {
    const vCol = vertexColor().rgb
    const flagCol = evalRacialBannerClothTsl(vCol, vChart, vBannerRace)
    return vec4(select(vType.lessThan(0.5), vCol, flagCol), 1.0)
  })()

  return material
}

/** Actual ribbons, spikelets, torn cloth and metal masts. One bend for both passes. */
export class Vegetation {
  flagSites = []
  flagRecords = []
  bannerSig = ''
  constructor(scene, wind, {width = 2560, height = 1664, rocks = []} = {}) {
    this.wind = wind; this.root = new T.Group(); this.root.name = 'environment.vegetation'; scene.add(this.root)
    this.uniforms = createWindUniforms()
    const b = new Builder(), r = source(210713), tau = Math.PI * 2
    const tuft = (x, z, size, bloom) => {
      const count = Math.round(9 + r() * 10)
      for (let i = 0; i < count; i++) {
        const theta = r() * tau, dx = Math.cos(theta), dz = Math.sin(theta), spread = r() ** 0.8
        const l = size * (0.55 + 0.68 * r()) * (1 - 0.2 * spread), w = 0.57 + r() * 0.87, phase = r() * tau, tip = bloom && i % 6 === 0
        const col = new T.Color([0xd9b45e, 0x96ac53, 0xbed37a, 0xebce7b, 0x779546][i % 5]), dark = new T.Color(0x2a371f), shade = 0.62 + 0.52 * r()
        let previous
        for (let j = 0; j <= (tip ? 7 : 4); j++) {
          const f = Math.min(1, j * 0.25), u = tip && j >= 5 ? (j - 4) / 3 : 0, h = l * (f * (1 - 0.19 * spread * f) + 0.29 * u), lean = size * (0.078 + spread * 0.65)
          const x0 = x + dx * (size * 0.42 * spread + lean * f * f) + u * 1.3, z0 = z + dz * (size * 0.42 * spread + lean * f * f)
          const widthV = (tip ? [0.37, 0.45, 0.38, 0.32, 0.24, 1.33, 1.22, 0.09] : [0.32, 0.8, 0.79, 0.47, 0.03])[j] * w
          const tone = tip && j > 4 ? new T.Color(j === 7 ? 0xffe9b2 : 0xdfb46d) : dark.clone().lerp(col, f)
          tone.multiplyScalar(shade)
          const ends = [
            b.vertex([x0 + dz * widthV, h, z0 - dx * widthV], tone.toArray(), [x, 0, z], l * (f * f + u * 0.4), phase, 0),
            b.vertex([x0 - dz * widthV, h, z0 + dx * widthV], tone.toArray(), [x, 0, z], l * (f * f + u * 0.4), phase, 0),
          ]
          if (previous) b.quad(previous[0], previous[1], ends[0], ends[1])
          previous = ends
        }
      }
    }
    for (const rock of rocks) for (let i = 0; i < 8; i++) {
      const a = r() * tau, rad = rock.r + 5 + r() * 13
      tuft(rock.x + Math.cos(a) * rad, rock.y + Math.sin(a) * rad, 10 + r() * 16, i % 2 === 0)
    }
    for (let i = 0; i < 110; i++) {
      const x = 20 + r() * (width - 40), z = i % 2 ? 12 + r() * 12 : height - 24 + r() * 12
      tuft(x, z, 17 + r() * 18, true)
    }
    const flagPoints = [[width * 0.17, height - 35], [width * 0.48, height - 24], [width * 0.77, 22], [width * 0.12, 42], [width * 0.82, height - 28], [width * 0.39, 30]]
    const steel = new T.MeshStandardMaterial({color: 0x514e45, roughness: 0.63, metalness: 0.58})
    this.mastGeometry = new T.CylinderGeometry(0.85, 1.6, 70, 8)
    flagPoints.forEach(([x, z], n) => {
      const mast = new T.Mesh(this.mastGeometry, steel); mast.position.set(x, 35, z); mast.castShadow = true; this.root.add(mast)
      const Wf = 41, Hf = 19, tone = new T.Color([0xc84b26, 0xce552a, 0xa34624][n % 3]), random = source(21 + n * 7), rows = []
      const start = b.p.length / 3, shades = [], hoist = []
      for (let j = 0; j <= Hf; j++) {
        const row = [], v = j / Hf
        for (let i = 0; i <= Wf; i++) {
          const u = i / Wf, a = 1.09 * Math.sin(v * 29.4), droop = (5.1 + 0.87 * a) * Math.sin(u * Math.PI * 0.88)
          const shade = 0.75 + 0.25 * random()
          const c = tone.clone().multiplyScalar(shade)
          if (i < 2) c.setHex(0xe7b577)
          shades.push(shade)
          hoist.push(i < 2 ? 1 : 0)
          const index = b.vertex([x + u * 67, 66 * 0.963 - v * 24 - droop + u * u * 1.2 * a, z - u * 67 * 0.235], c.toArray(), [x, 66 * 0.963, z], u, v, 1, 0)
          row.push(index)
          if (!i || !j) continue
          const tail = 0.805 + 0.148 * Math.sin(43 * v + n) + 0.042 * Math.sin(v * 24) + 0.083 * random()
          if (u > tail || ((j === 6 || j === 13 || j === 14) && u > 0.51 + 0.13 * random()) || Math.hypot((u - 0.7) / 0.052, (v - 0.59) / 0.085) < 1 || Math.hypot((u - 0.39) / 0.025, (v - 0.61) / 0.043) < 1) continue
          b.quad(rows[j - 1][i - 1], rows[j - 1][i], row[i - 1], index)
        }
        rows.push(row)
      }
      this.flagSites.push({x, z})
      this.flagRecords.push({
        start,
        count: shades.length,
        variant: n,
        hoist: Uint8Array.from(hoist),
        shades: Float32Array.from(shades),
      })
    })
    this.steel = steel
    this.material = buildVegetationMaterial(this.uniforms)
    this.mesh = new T.Mesh(b.geometry(), this.material)
    this.mesh.name = 'environment.grass-and-torn-flags'
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.root.add(this.mesh)
    this.syncBanners(null)
  }
  syncBanners(frame) {
    if (!this.flagSites.length) return
    const {sig, list} = resolveBannerAssignments(this.flagSites, {layout: mapLayout('training'), frame})
    if (sig === this.bannerSig) return
    this.bannerSig = sig
    applyBannerAssignments(this.mesh.geometry, this.flagRecords, list)
  }
  update(time, settings = {}) {this.wind.configure(settings); updateWindUniforms(this.uniforms, this.wind, time)}
  stats() {return {vertices: this.mesh.geometry.attributes.position.count, flags: 6}}
  reset() {}
  dispose() {
    this.mesh.geometry.dispose()
    this.material.dispose()
    this.mesh.customDepthMaterial?.dispose()
    this.mastGeometry.dispose()
    this.steel.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}
