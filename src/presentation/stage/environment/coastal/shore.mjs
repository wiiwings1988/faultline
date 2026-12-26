import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  abs,
  attribute,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  faceDirection,
  float,
  length,
  max,
  min,
  mix,
  normalize,
  positionGeometry,
  positionLocal,
  positionView,
  select,
  sin,
  smoothstep,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {W, H, coastalTerrain, coastalToWorld, coastalWalkable, mapLayout} from '../../../../domain/shared.ts'
import {shoreline} from './geometry.mjs'
import {groundSnow} from '../terrain/snowpack.ts'
import {createWindTsl, createWindUniforms, updateWindUniforms} from '../weather/wind-shader.mjs'
import {asUniformNode} from '../tsl-material.mjs'
import {applyBannerAssignments, evalRacialBannerClothTsl, resolveBannerAssignments} from '../racial-banners.mjs'

const random = seed => () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296
const tau = Math.PI * 2

class Builder {
  p = []; c = []; root = []; lever = []; kind = []; scale = []; race = []; ix = []
  vertex(p, color, root, lever, kind = 0, scale = 1, race = 0) {
    const n = this.p.length / 3
    this.p.push(...p); this.c.push(...color); this.root.push(...root); this.lever.push(...lever); this.kind.push(kind); this.scale.push(scale); this.race.push(race)
    return n
  }
  quad(a, b, c, d) {this.ix.push(a, b, d, a, d, c)}
  append(geometry, matrix, color) {
    geometry.applyMatrix4(matrix)
    const p = geometry.attributes.position, index = geometry.index, offset = this.p.length / 3
    for (let i = 0; i < p.count; i++) this.vertex([p.getX(i), p.getY(i), p.getZ(i)], color, [0, 0, 0], [0, 0])
    if (index) for (let i = 0; i < index.count; i++) this.ix.push(offset + index.getX(i))
    else for (let i = 0; i < p.count; i++) this.ix.push(offset + i)
    geometry.dispose()
  }
  geometry(dynamic = true) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.setIndex(this.ix)
    if (dynamic) {
      g.setAttribute('shoreAnchor', new T.Float32BufferAttribute(this.root, 3))
      g.setAttribute('shoreLever', new T.Float32BufferAttribute(this.lever, 2))
      g.setAttribute('shoreKind', new T.Float32BufferAttribute(this.kind, 1))
      g.setAttribute('shoreScale', new T.Float32BufferAttribute(this.scale, 1))
      g.setAttribute('bannerRace', new T.Float32BufferAttribute(this.race, 1))
    }
    g.computeVertexNormals(); g.computeBoundingSphere()
    return g
  }
}

/** Shared TSL material builder for 03.3 segmented shore grass and frayed pennants (used by Coastal & Storm). */
export function buildShoreClothMaterial(uniforms, {stormMode = false} = {}) {
  const material = new MeshStandardNodeMaterial({
    vertexColors: false,
    side: T.DoubleSide,
    roughness: 0.88,
    metalness: 0.02,
  })
  const {envBase, envSpring} = createWindTsl(uniforms)
  const uWind = uniforms.envWind
  const uTime = uniforms.envTime
  const uArid = asUniformNode(uniforms.shoreArid)

  const aAnchor = attribute('shoreAnchor', 'vec3')
  const aLever = attribute('shoreLever', 'vec2')
  const aKind = attribute('shoreKind', 'float')
  const aScale = attribute('shoreScale', 'float')
  const aBannerRace = attribute('bannerRace', 'float')

  const vType = varying(aKind, 'vShoreType')
  const vHeight = varying(positionGeometry.y.sub(aAnchor.y), 'vShoreHeight')
  const vChart = varying(aLever, 'vShoreChart')
  const vBannerRace = varying(aBannerRace, 'vShoreBannerRace')

  material.positionNode = Fn(() => {
    const p = positionLocal
    const u = aLever.x
    const q = aLever.y
    const scale = aScale
    const gust = envBase(aAnchor.xz)
    const strength = clamp(gust.div(0.78), 0.0, 1.6)
    const direction = uWind.xy
    const across = vec2(direction.y.negate(), direction.x)

    // Grass blade
    const response = float(1.0).sub(exp(max(float(0.0), gust).mul(-0.9)))
    const load = min(float(0.72), min(strength, float(1.0)).mul(0.08).add(response.mul(0.86)))
    const flutterG = strength.mul(0.055).mul(sin(uTime.mul(6.2).add(q).sub(dot(aAnchor.xz, direction).mul(0.047))))
    const recoilGRaw = envSpring(aAnchor.xz, float(0.0))
    const recoilG = recoilGRaw.div(float(1.0).add(length(recoilGRaw).div(0.48)))
    const grassXZ = p.xz.add(direction.mul(u.mul(load))).add(across.mul(u.mul(flutterG))).add(recoilG.mul(u))
    const grassY = p.y.sub(u.mul(load.mul(0.18).add(load.mul(load).mul(0.42)).add(dot(recoilG, recoilG).mul(0.22))))
    const grassPos = vec3(grassXZ.x, grassY, grassXZ.y)

    // Frayed pennant cloth
    const spread = smoothstep(0.025, 0.74, gust.add(strength.mul(0.18)))
    const reach = u.mul(67.0).mul(scale)
    const clothLoad = min(gust, float(1.5))
    const wave = uTime.mul(7.5).sub(u.mul(12.8)).sub(dot(aAnchor.xz, direction).mul(0.024)).add(q.mul(3.1))
    const flutterF = sin(wave).mul(0.63).add(sin(wave.mul(1.71).add(q)).mul(0.37)).mul(strength)
    const fringe = u.mul(u).mul(sin(uTime.mul(15.4).sub(u.mul(23.1)).add(q.mul(5.2)))).mul(strength)
    const aVal = sin(q.mul(29.4)).mul(1.09)
    const droop = float(5.1).add(aVal.mul(0.87)).mul(sin(u.mul(Math.PI * 0.88))).mul(scale)
    const recoilFRaw = envSpring(aAnchor.xz, float(1.0))
    const recoilF = recoilFRaw.div(float(1.0).add(length(recoilFRaw).div(0.8)))

    const flagXZ = aAnchor.xz
      .add(direction.mul(reach.mul(float(0.10).add(spread.mul(0.90)))))
      .add(across.mul(scale).mul(u.mul(float(5.2).add(clothLoad.mul(5.8))).mul(flutterF).add(fringe.mul(2.6))))
      .add(recoilF.mul(reach.mul(0.72)))
    const flagY = aAnchor.y
      .sub(q.mul(24.0).mul(scale))
      .sub(droop)
      .add(u.mul(u).mul(1.2).mul(aVal).mul(scale))
      .sub(reach.mul(0.45).mul(spread.oneMinus()))
      .add(scale.mul(u.mul(clothLoad.mul(2.3).add(flutterF.mul(3.2))).add(fringe.mul(2.1))))
      .add(u.mul(3.5).mul(dot(recoilF, across)).mul(scale))
    const flagPos = vec3(flagXZ.x, flagY, flagXZ.y)

    return select(aKind.lessThan(0.5), grassPos, flagPos)
  })()

  material.colorNode = Fn(() => {
    const vCol = vertexColor().rgb
    const grassCol0 = vCol.mul(float(0.72).add(smoothstep(0.3, 18.0, vHeight).mul(0.38)))
    const grassCol = mix(grassCol0, grassCol0.mul(vec3(1.23, 0.98, 0.61)), uArid.mul(0.68))
    const flagCol = evalRacialBannerClothTsl(vCol, vChart, vBannerRace)

    return vec4(select(vType.lessThan(0.5), grassCol, flagCol), 1.0)
  })()

  material.normalNode = Fn(() => {
    const faceN = normalize(cross(dFdx(positionView), dFdy(positionView)))
    return stormMode ? faceN : faceN.mul(faceDirection)
  })()

  return material
}

function isDeck(x, z, margin = 14) {
  const px = x / W * 1000, pz = z / H * 800
  return [coastalTerrain.bridge, coastalTerrain.dyke].some(r => px > r.x - margin && px < r.x + r.w + margin && pz > r.y - margin && pz < r.y + r.h + margin)
}
function clearOfSites(x, z) {return !mapLayout('coastal').homes.concat(mapLayout('coastal').bays, mapLayout('coastal').starts).some(p => Math.hypot(x - p.x, z - p.y) < 112)}

/** 03.3 shore model construction, located by public shoreline/blocker data. */
export class CoastalShore {
  snowAnchors = []
  flagSites = []
  flagRecords = []
  bannerSig = ''
  constructor(root, wind) {
    this.wind = wind; this.root = new T.Group(); this.root.name = 'coastal.original-segmented-shore'; root.add(this.root)
    this.uniforms = {...createWindUniforms(), shoreArid: uniform(0)}
    const b = new Builder(), solid = new Builder(), r = random(210713); let tufts = 0, blades = 0, flags = 0
    const tuft = (x, z, size, bloom = true) => {
      if (!coastalWalkable({x, y: z}) || isDeck(x, z) || !clearOfSites(x, z)) return
      this.snowAnchors.push({x, z, size})
      tufts++; const count = Math.round(11 + r() * 9), rootY = -0.65
      for (let i = 0; i < count; i++) {
        blades++; const theta = r() * tau, dx = Math.cos(theta), dz = Math.sin(theta), spread = r() ** 0.8
        const l = size * (0.55 + 0.68 * r()) * (1 - 0.2 * spread), width = (0.57 + r() * 0.87) * 1.12, roll = theta + 0.8 * r(), ax = Math.cos(roll) * width, az = Math.sin(roll) * width, phase = r() * tau, tip = bloom && i % 6 === 0
        const top = new T.Color([0xd9b45e, 0x96ac53, 0xbed37a, 0xebce7b, 0x779546][i % 5]), bottom = new T.Color(0x2a371f), tone = 0.62 + 0.52 * r(), lean = size * (0.078 + spread * 0.65); let previous
        for (let j = 0; j <= (tip ? 7 : 4); j++) {
          const f = Math.min(1, j * 0.25), u = tip && j >= 5 ? (j - 4) / 3 : 0, x0 = x + dx * (size * 0.42 * spread + lean * f * f) + u * 1.3, z0 = z + dz * (size * 0.42 * spread + lean * f * f), y0 = rootY + l * (f * (1 - 0.19 * spread * f) + 0.29 * u)
          const w = (tip ? [0.37, 0.45, 0.38, 0.32, 0.24, 1.33, 1.22, 0.09] : [0.32, 0.8, 0.79, 0.47, 0.03])[j]
          const color = (tip && j > 4 ? new T.Color(j === 7 ? 0xffe9b2 : 0xdfb46d) : bottom.clone().lerp(top, f)).multiplyScalar(tone).toArray(), lever = [l * (f * f + u * 0.4), phase]
          const ends = [b.vertex([x0 + ax * w, y0, z0 + az * w], color, [x, rootY, z], lever), b.vertex([x0 - ax * w, y0, z0 - az * w], color, [x, rootY, z], lever)]
          if (previous) b.quad(previous[0], previous[1], ends[0], ends[1]); previous = ends
        }
      }
    }
    const outline = shoreline()
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], c = outline[(i + 1) % outline.length], dx = c.x - a.x, dz = c.y - a.y, len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len
      for (let distance = r() * 10; distance < len; distance += 7 + r() * 8) {
        const t = distance / len, x = a.x + dx * t, z = a.y + dz * t
        for (let row = 0; row < 2; row++) {
          if (row && r() < 0.24) continue
          const inward = 7 + row * 15 + r() * 9, side = (r() - 0.5) * 7, X = x + nx * inward + dx / len * side, Z = z + nz * inward + dz / len * side
          tuft(X, Z, 18 + r() * 14, row === 0 || r() > 0.4)
        }
      }
    }
    for (const rock of mapLayout('coastal').rocks) for (let j = 0; j < 11; j++) {
      const a = j * tau / 11 + r() * 0.3, d = rock.r + 6 + r() * 19
      tuft(rock.x + Math.cos(a) * d, rock.y + Math.sin(a) * d, 14 + r() * 15, j % 2 === 0)
    }
    const metal = new T.Color(0x514e45), oxide = new T.Color(0x865535), topMetal = new T.Color(0xbc8c5c), dark = new T.Color(0x23272b), q = new T.Quaternion(), axis = new T.Vector3(0, 1, 0)
    const tube = (x, y, z, top, bottom, h, n, color) => solid.append(new T.CylinderGeometry(top, bottom, h, n), new T.Matrix4().makeTranslation(x, y, z), color.toArray())
    const rod = (a, c, radius, color) => {const A = new T.Vector3(...a), C = new T.Vector3(...c), d = C.clone().sub(A), m = new T.Matrix4().compose(A.add(C).multiplyScalar(0.5), q.setFromUnitVectors(axis, d.clone().normalize()), new T.Vector3(1, 1, 1)); solid.append(new T.CylinderGeometry(radius, radius, d.length(), 5), m, color.toArray())}
    const pennant = (x, z, s, n) => {
      flags++; const top = 66 * s, seed = random(21 + n * 13), tone = new T.Color([0xc84b26, 0xce552a, 0xa34624, 0xb14b2a][n % 4]), holes = [[0.71, 0.59, 0.05, 0.085], [0.56, 0.83, 0.032, 0.067], [0.66, 0.22, 0.023, 0.041], [0.39, 0.61, 0.025, 0.043]]
      tube(x, top * 0.51, z, 0.84 * s, 1.5 * s, top * 1.03, 7, metal); tube(x, 4, z, 2.6, 4.2, 9, 8, dark)
      for (const f of [0.18, 0.54, 0.66, 0.962, 1.017]) tube(x, f * top, z, 1.6, 1.8, 1.8, 7, f > 0.9 ? topMetal : oxide)
      for (const d of [-1, 1]) {rod([x + d * 9, 1, z], [x, 23 * s, z], 0.71, dark); rod([x, top * 0.61, z], [x + d * 14, 2, z + d * 2], 0.245, metal)}
      const start = b.p.length / 3, shades = [], hoist = []
      let previous
      for (let j = 0; j <= 19; j++) {
        const row = [], v = j / 19
        for (let i = 0; i <= 41; i++) {
          const u = i / 41, a = 1.09 * Math.sin(v * 29.4), u2 = u + 0.028 * Math.sin(v * 12 + n) * u ** 3, droop = (5.1 + 0.87 * a) * Math.sin(u * Math.PI * 0.88)
          const shade = (j > 0 && j < 19 ? 0.92 : 0.44) + 0.12 * seed()
          const color = (i < 2 ? new T.Color(0xe7b577) : tone.clone()).multiplyScalar(shade).toArray()
          shades.push(shade)
          hoist.push(i < 2 ? 1 : 0)
          row.push(b.vertex([x + 0.5 + u2 * 67 * s, top * 0.963 - v * 24 * s - droop * s + u * u * 1.2 * a * s, z - u * 67 * s * 0.235], color, [x, top * 0.963, z], [u, v], 1, s, 0))
          if (!i || !j) continue
          const tail = 0.805 + 0.148 * Math.sin(43 * v + n) + 0.042 * Math.sin(v * 24) + 0.083 * seed()
          if (u > tail || ((j === 6 || j === 13 || j === 14) && u > 0.51 + 0.13 * seed()) || holes.some(([a, c, w, h]) => Math.hypot((u - a) / w, (v - c) / h) < 0.85 + 0.3 * seed()) || (j === 19 && i > 11 && seed() < 0.36)) continue
          b.quad(previous[i - 1], previous[i], row[i - 1], row[i])
        }
        previous = row
      }
      this.flagSites.push({x, z})
      this.flagRecords.push({
        start,
        count: shades.length,
        variant: n,
        hoist: Uint8Array.from(hoist),
        shades: Float32Array.from(shades),
      })
    }
    for (const [i, p] of mapLayout('coastal').rocks.entries()) {
      if (i % 2) continue
      const d = Math.hypot(W / 2 - p.x, H / 2 - p.y), x = p.x + (W / 2 - p.x) / d * (p.r + 15), z = p.y + (H / 2 - p.y) / d * (p.r + 15)
      if (coastalWalkable({x, y: z}) && !isDeck(x, z)) pennant(x, z, 0.98 + r() * 0.35, i)
    }
    this.material = buildShoreClothMaterial(this.uniforms, {stormMode: false})
    this.mesh = new T.Mesh(b.geometry(), this.material)
    this.mesh.name = 'coastal.03.3.grass-seedheads-frayed-flags'
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.root.add(this.mesh)
    this.metalMaterial = new T.MeshStandardMaterial({vertexColors: true, roughness: 0.65, metalness: 0.58})
    this.masts = new T.Mesh(solid.geometry(false), this.metalMaterial)
    this.masts.castShadow = this.masts.receiveShadow = true
    this.root.add(this.masts)
    this.counts = {tufts, blades, flags, vertices: b.p.length / 3, triangles: b.ix.length / 3}
    this.syncBanners(null)
  }
  syncBanners(frame) {
    if (!this.flagSites.length) return
    const {sig, list} = resolveBannerAssignments(this.flagSites, {layout: mapLayout('coastal'), frame})
    if (sig === this.bannerSig) return
    this.bannerSig = sig
    applyBannerAssignments(this.mesh.geometry, this.flagRecords, list)
  }
  update(time, settings = {}) {
    this.root.visible = settings.vegetation !== false
    const sandArid = settings.weatherBlend ? settings.weatherBlend.arid : (settings.weather === 'sand' ? 1 : 0)
    this.uniforms.shoreArid.value = Math.max(sandArid, Math.min(1, groundSnow(settings)))
    updateWindUniforms(this.uniforms, this.wind, time)
  }
  stats() {return {...this.counts}}
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.customDepthMaterial?.dispose()
    this.masts.geometry.dispose()
    this.metalMaterial.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}
