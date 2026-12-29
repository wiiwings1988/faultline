// Sculpted B2 staggered non-enclosing host-rock outcrops + dual-layer fracture PBR shader for SC2 Mineral Crystals.
// Implements:
// 1. 3D half-space convex polyhedron plane-clipping + 3D edge chamfer bevels (broad chiseled planar rock faces, zero cones).
// 2. Physical T/Y tectonic fault splitting into fitted interlocking sub-blocks with recessed 3D glowing cyan mineral ore veins.
// 3. Dual-layer rock fracture PBR shader (deep glowing primary split fissures + non-glowing dark dry secondary cracks with world-scale bump).
// 4. Five variant-specific non-enclosing staggered layouts (>68% crystal perimeter directly meeting bare soil) + satellite crystal spurs.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  If,
  Loop,
  abs,
  attribute,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  faceDirection,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  normalViewGeometry,
  normalize,
  positionView,
  select,
  sign,
  sin,
  smoothstep,
  step,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'

const _outcropCache = new Map()
const _splatTexCache = new Map()
let _rockMat = null

// Variant-tailored staggered layouts calibrated against measured 3D crystal spire positions of mineral_field & alt1..4.
// Every layout leaves >68% of the crystal perimeter plunging directly into bare soil (zero ring / zero horseshoe wrap).
const VARIANT_LAYOUTS = {
  // mineral_field: tall left-back spire (-16,-15, Y=56) & right spire (+16,-6, Y=39); upper-right cleft boulder + front-right offset slab
  mineral_field: {
    seed: 0x51a7d391,
    crystalCenter: [-8, -4],
    primary: {
      cx: 5.0, cz: -10.4, rx: 13.0, rz: 10.2, h: 16.8, yaw: 0.34,
      topTiltX: -0.15, topTiltZ: 0.16, faultYaw: 0.52, gap: 1.55, tSplit: true,
    },
    secondary: {
      cx: 14.2, cz: 13.2, rx: 9.2, rz: 7.0, h: 6.8, yaw: -0.42,
      topTiltX: 0.12, topTiltZ: 0.15, faultYaw: -0.35, gap: 0.92,
    },
    pebbles: [
      {cx: -6.5, cz: 14.8, rx: 3.4, rz: 2.6, h: 2.9, yaw: 0.7},
      {cx: 4.8, cz: 15.8, rx: 2.6, rz: 2.1, h: 2.2, yaw: 1.9},
      {cx: 23.2, cz: 8.2, rx: 3.0, rz: 2.4, h: 2.6, yaw: -0.8},
      {cx: -5.2, cz: -18.2, rx: 2.7, rz: 2.2, h: 2.4, yaw: 2.4},
    ],
    spurs: [
      {x: 7.2, y: 6.4, z: -9.2, r: 3.0, h: 15.4, tiltX: 0.34, tiltZ: -0.22, yaw: 0.5},
      {x: 20.4, y: -0.6, z: 14.4, r: 2.7, h: 12.8, tiltX: 0.32, tiltZ: 0.24, yaw: 0.9},
      {x: 17.6, y: -0.6, z: 16.8, r: 1.95, h: 8.4, tiltX: 0.20, tiltZ: 0.36, yaw: 2.1},
      {x: 10.2, y: -0.5, z: 17.4, r: 1.4, h: 4.8, tiltX: -0.18, tiltZ: 0.32, yaw: 1.3},
    ],
  },

  // mineral_field_alt1: tall center spire (+2,-4, Y=48), left spires (-14,0, Y=28); right-back boulder + front-left offset slab
  mineral_field_alt1: {
    seed: 0x7bc2914d,
    crystalCenter: [-4, 0],
    primary: {
      cx: 13.4, cz: -6.2, rx: 12.4, rz: 9.8, h: 15.6, yaw: -0.38,
      topTiltX: 0.16, topTiltZ: 0.13, faultYaw: -0.58, gap: 1.48, tSplit: true,
    },
    secondary: {
      cx: -10.8, cz: 14.0, rx: 8.8, rz: 6.7, h: 6.4, yaw: 0.52,
      topTiltX: -0.12, topTiltZ: 0.15, faultYaw: 0.85, gap: 0.88,
    },
    pebbles: [
      {cx: 22.4, cz: 1.8, rx: 3.2, rz: 2.5, h: 2.8, yaw: 1.1},
      {cx: -1.8, cz: 15.4, rx: 2.7, rz: 2.1, h: 2.3, yaw: 2.6},
      {cx: 11.4, cz: -14.8, rx: 2.9, rz: 2.3, h: 2.5, yaw: -1.2},
    ],
    spurs: [
      {x: 15.2, y: 6.0, z: -4.8, r: 2.8, h: 14.2, tiltX: 0.36, tiltZ: -0.18, yaw: 1.4},
      {x: -16.6, y: -0.6, z: 15.4, r: 2.5, h: 11.6, tiltX: -0.32, tiltZ: 0.25, yaw: 0.4},
      {x: -13.8, y: -0.6, z: 17.4, r: 1.85, h: 7.6, tiltX: -0.18, tiltZ: 0.35, yaw: 2.3},
    ],
  },

  // mineral_field_alt2: tall back spire (+2,-16, Y=42) & left spire (-18,+2, Y=27); left-back cleft boulder + front-right offset slab
  mineral_field_alt2: {
    seed: 0x39e4a82f,
    crystalCenter: [-3, -3],
    primary: {
      cx: -9.0, cz: -9.2, rx: 12.2, rz: 9.6, h: 14.8, yaw: 0.58,
      topTiltX: -0.16, topTiltZ: -0.13, faultYaw: 0.28, gap: 1.44, tSplit: true,
    },
    secondary: {
      cx: 10.4, cz: 12.2, rx: 8.8, rz: 6.6, h: 6.2, yaw: -0.30,
      topTiltX: 0.14, topTiltZ: 0.11, faultYaw: -0.74, gap: 0.88,
    },
    pebbles: [
      {cx: -19.8, cz: -7.4, rx: 3.1, rz: 2.4, h: 2.7, yaw: 0.5},
      {cx: 1.6, cz: 14.8, rx: 2.6, rz: 2.0, h: 2.1, yaw: 1.8},
      {cx: 18.6, cz: 6.4, rx: 2.9, rz: 2.3, h: 2.5, yaw: -0.6},
    ],
    spurs: [
      {x: -7.8, y: 5.8, z: -10.6, r: 2.6, h: 13.4, tiltX: -0.26, tiltZ: -0.24, yaw: 1.7},
      {x: 16.2, y: -0.6, z: 13.4, r: 2.5, h: 11.4, tiltX: 0.34, tiltZ: 0.22, yaw: 0.8},
      {x: 13.4, y: -0.6, z: 15.8, r: 1.8, h: 7.4, tiltX: 0.18, tiltZ: 0.36, yaw: 2.5},
    ],
  },

  // mineral_field_alt3: tall right-back (+18,-18, Y=50) & left-back (-18,-14, Y=37); center-back cleft boulder + front-left offset slab
  mineral_field_alt3: {
    seed: 0x94d16c53,
    crystalCenter: [6, -4],
    primary: {
      cx: -3.2, cz: -11.6, rx: 12.8, rz: 9.8, h: 16.2, yaw: -0.44,
      topTiltX: -0.15, topTiltZ: -0.14, faultYaw: -0.18, gap: 1.52, tSplit: true,
    },
    secondary: {
      cx: -9.8, cz: 12.8, rx: 9.0, rz: 6.8, h: 6.6, yaw: 0.38,
      topTiltX: -0.11, topTiltZ: 0.15, faultYaw: 0.66, gap: 0.90,
    },
    pebbles: [
      {cx: -20.8, cz: 6.0, rx: 3.3, rz: 2.5, h: 2.9, yaw: 1.3},
      {cx: -1.4, cz: 15.4, rx: 2.6, rz: 2.1, h: 2.2, yaw: 0.2},
      {cx: 6.2, cz: -18.4, rx: 2.8, rz: 2.2, h: 2.4, yaw: 2.2},
    ],
    spurs: [
      {x: -2.0, y: 6.2, z: -12.8, r: 2.9, h: 14.6, tiltX: -0.22, tiltZ: -0.28, yaw: 0.6},
      {x: -15.8, y: -0.6, z: 14.0, r: 2.6, h: 11.8, tiltX: -0.30, tiltZ: 0.26, yaw: 1.9},
      {x: -12.8, y: -0.5, z: 16.4, r: 1.75, h: 7.0, tiltX: -0.16, tiltZ: 0.34, yaw: 0.3},
    ],
  },

  // mineral_field_alt4: tall right-back (+12,-14, Y=42) & left (-26,-2, Y=36); left-back cleft boulder + front-right offset slab
  mineral_field_alt4: {
    seed: 0x62f08b77,
    crystalCenter: [-4, -1],
    primary: {
      cx: -10.6, cz: -9.8, rx: 12.6, rz: 9.6, h: 15.0, yaw: 0.42,
      topTiltX: -0.15, topTiltZ: -0.15, faultYaw: 0.72, gap: 1.48, tSplit: true,
    },
    secondary: {
      cx: 6.4, cz: 12.6, rx: 8.8, rz: 6.7, h: 6.4, yaw: -0.50,
      topTiltX: 0.15, topTiltZ: 0.12, faultYaw: -0.40, gap: 0.88,
    },
    pebbles: [
      {cx: -20.8, cz: -11.2, rx: 3.0, rz: 2.3, h: 2.6, yaw: 2.0},
      {cx: -2.2, cz: 15.4, rx: 2.6, rz: 2.1, h: 2.2, yaw: 0.9},
      {cx: 16.6, cz: 9.8, rx: 3.0, rz: 2.3, h: 2.6, yaw: -0.9},
    ],
    spurs: [
      {x: -9.6, y: 5.8, z: -11.2, r: 2.7, h: 13.8, tiltX: -0.24, tiltZ: -0.26, yaw: 1.1},
      {x: 12.2, y: -0.6, z: 13.8, r: 2.5, h: 11.4, tiltX: 0.32, tiltZ: 0.24, yaw: 2.4},
      {x: 9.4, y: -0.6, z: 16.0, r: 1.8, h: 7.2, tiltX: 0.16, tiltZ: 0.36, yaw: 0.7},
    ],
  },
}

function makeRng(seed0) {
  let s = seed0 >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

const v3Add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const v3Sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const v3Scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
const v3Lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const v3Dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const v3Cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
function v3Norm(a) {
  const len = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / len, a[1] / len, a[2] / len]
}
const v3Dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

function createBoxPolyhedron(hx, yMin, yMax, hz) {
  return [
    {verts: [[-hx, yMax, hz], [hx, yMax, hz], [hx, yMax, -hz], [-hx, yMax, -hz]], normal: [0, 1, 0], tag: 'outer'},
    {verts: [[-hx, yMin, -hz], [hx, yMin, -hz], [hx, yMin, hz], [-hx, yMin, hz]], normal: [0, -1, 0], tag: 'bottom'},
    {verts: [[-hx, yMin, hz], [hx, yMin, hz], [hx, yMax, hz], [-hx, yMax, hz]], normal: [0, 0, 1], tag: 'outer'},
    {verts: [[hx, yMin, -hz], [-hx, yMin, -hz], [-hx, yMax, -hz], [hx, yMax, -hz]], normal: [0, 0, -1], tag: 'outer'},
    {verts: [[hx, yMin, hz], [hx, yMin, -hz], [hx, yMax, -hz], [hx, yMax, hz]], normal: [1, 0, 0], tag: 'outer'},
    {verts: [[-hx, yMin, -hz], [-hx, yMin, hz], [-hx, yMax, hz], [-hx, yMax, -hz]], normal: [-1, 0, 0], tag: 'outer'},
  ]
}

function dedupLoop(pts, eps2 = 1e-6) {
  const out = []
  for (const p of pts) {
    if (!out.length || v3Dist2(out[out.length - 1], p) > eps2) out.push(p)
  }
  if (out.length > 1 && v3Dist2(out[0], out[out.length - 1]) <= eps2) out.pop()
  return out
}

// Clip a 3D convex polyhedron against half-space dot(n, p) - dist <= 0 (guaranteed right-handed outward CCW winding).
function clipPolyhedron(faces, rawNormal, dist, tag = 'outer') {
  const n = v3Norm(rawNormal)
  const nextFaces = []
  const capRaw = []

  for (const face of faces) {
    const vs = face.verts
    const ds = vs.map(v => v3Dot(n, v) - dist)
    let allIn = true
    let allOut = true
    for (const d of ds) {
      if (d > 1e-5) allIn = false
      if (d < -1e-5) allOut = false
    }
    if (allIn) {
      nextFaces.push(face)
      continue
    }
    if (allOut) continue

    const clipped = []
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i]
      const b = vs[(i + 1) % vs.length]
      const da = ds[i]
      const db = ds[(i + 1) % vs.length]
      if (da <= 1e-5) clipped.push(a)
      if ((da < -1e-5 && db > 1e-5) || (da > 1e-5 && db < -1e-5)) {
        const hit = v3Lerp(a, b, da / (da - db))
        clipped.push(hit)
        capRaw.push(hit)
      } else if (Math.abs(da) <= 1e-5) {
        capRaw.push(a)
      }
    }
    const clean = dedupLoop(clipped)
    if (clean.length >= 3) {
      nextFaces.push({verts: clean, normal: face.normal, tag: face.tag})
    }
  }

  // Deduplicate cap vertices and sort CCW around outward plane normal n
  const capUnique = []
  for (const p of capRaw) {
    if (!capUnique.some(q => v3Dist2(p, q) <= 1e-5)) capUnique.push(p)
  }
  if (capUnique.length >= 3) {
    let cx = 0, cy = 0, cz = 0
    for (const p of capUnique) {
      cx += p[0]
      cy += p[1]
      cz += p[2]
    }
    const c = [cx / capUnique.length, cy / capUnique.length, cz / capUnique.length]
    const ref = Math.abs(n[1]) < 0.88 ? [0, 1, 0] : [1, 0, 0]
    const u = v3Norm(v3Cross(ref, n))
    const v = v3Cross(n, u) // u x v = +n -> increasing atan2(v, u) is exact outward CCW!
    capUnique.sort((p1, p2) => {
      const d1 = v3Sub(p1, c)
      const d2 = v3Sub(p2, c)
      return Math.atan2(v3Dot(d1, v), v3Dot(d1, u)) - Math.atan2(v3Dot(d2, v), v3Dot(d2, u))
    })
    nextFaces.push({verts: capUnique, normal: n, tag})
  }
  return nextFaces
}

function cloneFaces(faces) {
  return faces.map(f => ({
    verts: f.verts.map(v => [v[0], v[1], v[2]]),
    normal: [f.normal[0], f.normal[1], f.normal[2]],
    tag: f.tag,
  }))
}

// Sculpt a blocky chiseled volcanic ironstone boulder (flat-tilted table + beveled shoulders + irregular planar cliffs).
function buildChiseledBoulder({rx, rz, h, topTiltX = 0, topTiltZ = 0, rand, slabMode = false}) {
  let faces = createBoxPolyhedron(rx * 1.45, -2.2, h * 1.35, rz * 1.45)

  // 1. Broad flat-tilted top strata plane (eliminates spiky cone peaks)
  faces = clipPolyhedron(faces, [topTiltX, 1.0, topTiltZ], h * (0.95 + rand() * 0.08), 'outer')

  // 2. Secondary stepped top table cut across one corner for natural chiseled block asymmetry
  const stepAng = rand() * Math.PI * 2
  faces = clipPolyhedron(
    faces,
    [Math.cos(stepAng) * 0.34, 0.94, Math.sin(stepAng) * 0.34],
    h * (slabMode ? 0.88 : 0.84) + (rand() - 0.5) * 0.8,
    'outer',
  )

  // 3. Flared angular rock-wedge slopes (52°..72° grounded base flare like Vespene Geyser boulders, avoiding upright round stumps)
  const sideCount = 6
  const basePhase = rand() * Math.PI * 2
  for (let i = 0; i < sideCount; i++) {
    const ang = basePhase + (i / sideCount) * Math.PI * 2 + (rand() - 0.5) * 0.42
    const ca = Math.cos(ang)
    const sa = Math.sin(ang)
    const asym = 0.80 + rand() * 0.34
    const slopeY = slabMode ? (0.32 + rand() * 0.26) : (0.36 + rand() * 0.36)
    const n = v3Norm([ca / Math.max(2, rx), slopeY / Math.max(3, h), sa / Math.max(2, rz)])
    const support = Math.hypot(ca * rx * asym * n[0], sa * rz * asym * n[2]) || (Math.min(rx, rz) * 0.85)
    const pt = [ca * rx * asym, h * 0.12, sa * rz * asym]
    const dist = Math.max(2.0, v3Dot(n, pt) + support * 0.02)
    faces = clipPolyhedron(faces, n, dist, 'outer')
  }

  // 4. 2 to 3 crisp angular shoulder cleavage cuts (avoid over-chamfering into a round dome)
  const shoulderCount = slabMode ? 2 : 3
  const shPhase = rand() * Math.PI * 2
  for (let k = 0; k < shoulderCount; k++) {
    const ang = shPhase + k * ((Math.PI * 2) / shoulderCount) + (rand() - 0.5) * 0.65
    const ca = Math.cos(ang)
    const sa = Math.sin(ang)
    const dip = slabMode ? (0.74 + rand() * 0.14) : (0.62 + rand() * 0.18)
    const n = v3Norm([ca * (1 - dip * 0.42), dip, sa * (1 - dip * 0.42)])
    const anchor = [ca * rx * 0.66, h * (slabMode ? 0.80 : 0.76), sa * rz * 0.66]
    faces = clipPolyhedron(faces, n, v3Dot(n, anchor), 'outer')
  }

  return faces
}

function transformPoint(p, {cx, cy = 0, cz, yaw = 0, tiltX = 0, tiltZ = 0}) {
  // Small rock heave tilt around local origin, then yaw, then world offset
  let [x, y, z] = p
  if (tiltX !== 0) {
    const c = Math.cos(tiltX), s = Math.sin(tiltX)
    const ny = y * c - z * s
    const nz = y * s + z * c
    y = ny
    z = nz
  }
  if (tiltZ !== 0) {
    const c = Math.cos(tiltZ), s = Math.sin(tiltZ)
    const nx = x * c - y * s
    const ny = x * s + y * c
    x = nx
    y = ny
  }
  const cyaw = Math.cos(yaw)
  const syaw = Math.sin(yaw)
  return [
    cx + x * cyaw - z * syaw,
    cy + y,
    cz + x * syaw + z * cyaw,
  ]
}

// Emit beveled chiseled rock faces into geometry buffers with physical 3D edge chamfers & cleft/vein metadata.
function emitRockPolyhedron(faces, xform, blockSeed, hRef, out, bevelScale = 1.0) {
  const {positions, normals, restPositions, metas} = out
  // Average normals at shared corners for real 3D chamfer pull-in
  const cornerMap = new Map()
  const keyOf = v => `${Math.round(v[0] * 50)},${Math.round(v[1] * 50)},${Math.round(v[2] * 50)}`
  for (const f of faces) {
    if (f.tag === 'bottom') continue
    for (const v of f.verts) {
      const k = keyOf(v)
      let acc = cornerMap.get(k)
      if (!acc) {
        acc = [0, 0, 0]
        cornerMap.set(k, acc)
      }
      acc[0] += f.normal[0]
      acc[1] += f.normal[1]
      acc[2] += f.normal[2]
    }
  }

  const pushVert = (localP, worldN, meta) => {
    const wp = transformPoint(localP, xform)
    positions.push(wp[0], wp[1], wp[2])
    restPositions.push(wp[0], wp[1], wp[2])
    normals.push(worldN[0], worldN[1], worldN[2])
    metas.push(meta[0], meta[1], meta[2], meta[3])
  }

  const emitTri = (p0, p1, p2, m0, m1, m2) => {
    const wp0 = transformPoint(p0, xform)
    const wp1 = transformPoint(p1, xform)
    const wp2 = transformPoint(p2, xform)
    const n = v3Norm(v3Cross(v3Sub(wp1, wp0), v3Sub(wp2, wp0)))
    for (const [wp, m] of [[wp0, m0], [wp1, m1], [wp2, m2]]) {
      positions.push(wp[0], wp[1], wp[2])
      restPositions.push(wp[0], wp[1], wp[2])
      normals.push(n[0], n[1], n[2])
      metas.push(m[0], m[1], m[2], m[3])
    }
  }
  void pushVert

  const pullAmt = 0.24 * bevelScale
  for (const f of faces) {
    if (f.tag === 'bottom') continue
    const vs = f.verts
    if (vs.length < 3) continue
    let cx = 0, cy = 0, cz = 0
    for (const v of vs) {
      cx += v[0]
      cy += v[1]
      cz += v[2]
    }
    const c = [cx / vs.length, cy / vs.length, cz / vs.length]
    let avgR = 0
    for (const v of vs) avgR += Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2])
    avgR /= vs.length

    const isCleft = f.tag === 'cleft' ? 1.0 : 0.0
    const isVeinCore = f.tag === 'vein' ? 1.0 : 0.0

    if (isVeinCore > 0.5) {
      // Recessed glowing cyan ore-vein core nestled deep inside the tectonic split gorge
      for (let i = 1; i < vs.length - 1; i++) {
        const m0 = [0.0, 1.0, 1.0, blockSeed]
        emitTri(vs[0], vs[i], vs[i + 1], m0, m0, m0)
      }
      continue
    }

    const insetT = Math.max(0.10, Math.min(0.24, (0.72 * bevelScale) / Math.max(1.4, avgR)))
    const outer = []
    const inner = []
    const outerMeta = []
    const innerMeta = []

    for (const v of vs) {
      const avgN = v3Norm(cornerMap.get(keyOf(v)) ?? f.normal)
      // Keep subterranean root vertices un-pulled so rock bases stay sealed
      const pull = v[1] > -0.4 ? pullAmt : 0.0
      const ov = v3Sub(v, v3Scale(avgN, pull))
      const iv = v3Lerp(v, c, insetT)
      outer.push(ov)
      inner.push(iv)

      // Deep inside tectonic cleft walls (lower/mid height, recessed away from outer surface), bounce cyan vein light
      const hNorm = Math.max(0, Math.min(1, v[1] / Math.max(4.0, hRef)))
      const cleftGlow = isCleft * Math.max(0, 1.0 - hNorm * 1.12) * 0.48
      const iNorm = Math.max(0, Math.min(1, iv[1] / Math.max(4.0, hRef)))
      const innerCleftGlow = isCleft * Math.max(0, 1.0 - iNorm * 1.05) * 0.62

      outerMeta.push([isCleft > 0.5 ? 0.55 : 1.0, isCleft, cleftGlow, blockSeed])
      innerMeta.push([0.08, isCleft, innerCleftGlow, blockSeed])
    }

    const cNorm = Math.max(0, Math.min(1, c[1] / Math.max(4.0, hRef)))
    const centerMeta = [0.0, isCleft, isCleft * Math.max(0, 1.0 - cNorm * 1.02) * 0.68, blockSeed]

    // 1. 3D chamfer bevel ring around face perimeter
    for (let i = 0; i < vs.length; i++) {
      const j = (i + 1) % vs.length
      emitTri(outer[i], outer[j], inner[j], outerMeta[i], outerMeta[j], innerMeta[j])
      emitTri(outer[i], inner[j], inner[i], outerMeta[i], innerMeta[j], innerMeta[i])
    }
    // 2. Crisp flat chiseled interior rock face
    for (let i = 0; i < vs.length; i++) {
      const j = (i + 1) % vs.length
      emitTri(c, inner[i], inner[j], centerMeta, innerMeta[i], innerMeta[j])
    }
  }
}

// Build a recessed 3D glowing mineral ore-vein core inside a tectonic fault gorge (inset 1.25 units from outer rock skin).
function emitRecessedVeinCore(parentFaces, faultN, faultDist, veinThickness, topCapY, xform, blockSeed, hRef, out) {
  let shrunk = cloneFaces(parentFaces)
  // Inset every outer & top plane so the glowing vein sits deep inside the crack, never sticking out
  for (const f of parentFaces) {
    if (f.tag === 'bottom') continue
    const d0 = v3Dot(f.normal, f.verts[0])
    const inset = f.normal[1] > 0.65 ? 2.1 : 1.35
    shrunk = clipPolyhedron(shrunk, f.normal, d0 - inset, 'vein')
  }
  shrunk = clipPolyhedron(shrunk, [0, 1, 0], topCapY, 'vein')
  shrunk = clipPolyhedron(shrunk, faultN, faultDist + veinThickness, 'vein')
  shrunk = clipPolyhedron(shrunk, v3Scale(faultN, -1), -faultDist + veinThickness, 'vein')
  for (const f of shrunk) {
    if (f.tag !== 'bottom') f.tag = 'vein'
  }
  if (shrunk.length >= 4) {
    emitRockPolyhedron(shrunk, xform, blockSeed, hRef, out, 0.25)
  }
}

// Sculpt and physically split a host boulder along 1 or 2 intersecting T/Y tectonic fault gorges.
function addSplitFracturedBoulder(spec, rand, out, slabMode = false) {
  const {cx, cz, rx, rz, h, yaw = 0, topTiltX = 0, topTiltZ = 0, faultYaw = 0.4, gap = 1.5, tSplit = false} = spec
  const parent = buildChiseledBoulder({rx, rz, h, topTiltX, topTiltZ, rand, slabMode})

  const n1 = v3Norm([Math.cos(faultYaw), (rand() - 0.5) * 0.14, Math.sin(faultYaw)])
  const faultOffset1 = (rand() - 0.5) * Math.min(rx, rz) * 0.14
  const halfGap = gap * 0.5

  const blockA = clipPolyhedron(cloneFaces(parent), n1, faultOffset1 - halfGap, 'cleft')
  const remB = clipPolyhedron(cloneFaces(parent), v3Scale(n1, -1), -faultOffset1 - halfGap, 'cleft')

  // Emit recessed glowing cyan ore vein deep inside the primary split gorge
  emitRecessedVeinCore(
    parent,
    n1,
    faultOffset1,
    Math.max(0.28, halfGap * 0.52),
    h * (slabMode ? 0.62 : 0.68),
    {cx, cy: 0, cz, yaw},
    rand(),
    h,
    out,
  )

  // Block A shifts & tilts slightly outward from internal crystal growth pressure
  const heaveA = slabMode ? 0.25 : 0.48
  const offA = [n1[0] * -heaveA, slabMode ? 0.35 : 0.75, n1[2] * -heaveA]
  const cyaw = Math.cos(yaw), syaw = Math.sin(yaw)
  const worldOffA = [offA[0] * cyaw - offA[2] * syaw, offA[1], offA[0] * syaw + offA[2] * cyaw]
  emitRockPolyhedron(
    blockA,
    {
      cx: cx + worldOffA[0],
      cy: worldOffA[1],
      cz: cz + worldOffA[2],
      yaw,
      tiltX: -n1[2] * (slabMode ? 0.03 : 0.055),
      tiltZ: n1[0] * (slabMode ? 0.03 : 0.055),
    },
    rand(),
    h,
    out,
    slabMode ? 0.75 : 1.0,
  )

  if (tSplit || slabMode) {
    // Secondary intersecting T/Y fault splitting the opposite side into 2 distinct uneven sub-blocks
    const faultYaw2 = faultYaw + (1.28 + rand() * 0.42)
    const n2 = v3Norm([Math.cos(faultYaw2), (rand() - 0.5) * 0.12, Math.sin(faultYaw2)])
    const gap2 = gap * 0.74
    const subB1 = clipPolyhedron(cloneFaces(remB), n2, -gap2 * 0.5, 'cleft')
    const subB2 = clipPolyhedron(cloneFaces(remB), v3Scale(n2, -1), -gap2 * 0.5, 'cleft')

    if (!slabMode) {
      emitRecessedVeinCore(
        remB,
        n2,
        0,
        Math.max(0.24, gap2 * 0.38),
        h * 0.56,
        {cx, cy: 0, cz, yaw},
        rand(),
        h,
        out,
      )
    }

    const push1 = [n1[0] * 0.36 - n2[0] * 0.28, slabMode ? -0.25 : -0.65, n1[2] * 0.36 - n2[2] * 0.28]
    const wPush1 = [push1[0] * cyaw - push1[2] * syaw, push1[1], push1[0] * syaw + push1[2] * cyaw]
    emitRockPolyhedron(
      subB1,
      {
        cx: cx + wPush1[0],
        cy: wPush1[1],
        cz: cz + wPush1[2],
        yaw,
        tiltX: n1[2] * 0.04,
        tiltZ: -n1[0] * 0.04,
      },
      rand(),
      h,
      out,
      slabMode ? 0.72 : 0.95,
    )

    const push2 = [n1[0] * 0.42 + n2[0] * 0.34, slabMode ? -0.45 : -1.15, n1[2] * 0.42 + n2[2] * 0.34]
    const wPush2 = [push2[0] * cyaw - push2[2] * syaw, push2[1], push2[0] * syaw + push2[2] * cyaw]
    emitRockPolyhedron(
      subB2,
      {
        cx: cx + wPush2[0],
        cy: wPush2[1],
        cz: cz + wPush2[2],
        yaw,
        tiltX: n2[2] * 0.055,
        tiltZ: -n2[0] * 0.055,
      },
      rand(),
      h,
      out,
      slabMode ? 0.68 : 0.90,
    )
  } else {
    emitRockPolyhedron(remB, {cx, cy: -0.4, cz, yaw}, rand(), h, out, 0.95)
  }
}

function addLooseOrePebble(spec, rand, out) {
  const {cx, cz, rx, rz, h, yaw = 0} = spec
  const pebble = buildChiseledBoulder({
    rx,
    rz,
    h,
    topTiltX: (rand() - 0.5) * 0.36,
    topTiltZ: (rand() - 0.5) * 0.36,
    rand,
    slabMode: true,
  })
  emitRockPolyhedron(pebble, {cx, cy: -0.25, cz, yaw}, rand(), h, out, 0.42)
}

// Build faceted 6-sided hexagonal sapphire crystal spurs (using the native compiled SC2 Crystal Jade material).
function buildSatelliteCrystalSpurs(spurs, rand) {
  const positions = []
  const normals = []
  const uvs = []

  const emitTri = (p0, p1, p2, uv0, uv1, uv2) => {
    const n = v3Norm(v3Cross(v3Sub(p1, p0), v3Sub(p2, p0)))
    for (const [p, uv] of [[p0, uv0], [p1, uv1], [p2, uv2]]) {
      positions.push(p[0], p[1], p[2])
      normals.push(n[0], n[1], n[2])
      uvs.push(uv[0], uv[1])
    }
  }

  for (const s of spurs) {
    const sides = 6
    const shoulderY = s.h * (0.66 + rand() * 0.08)
    const tipLocal = [(rand() - 0.5) * s.r * 0.22, s.h, (rand() - 0.5) * s.r * 0.22]
    const xform = {cx: s.x, cy: s.y, cz: s.z, yaw: s.yaw ?? 0, tiltX: s.tiltX ?? 0, tiltZ: s.tiltZ ?? 0}

    const baseRing = []
    const topRing = []
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + (rand() - 0.5) * 0.16
      const rad = s.r * (0.84 + rand() * 0.28)
      const bx = Math.cos(a) * rad
      const bz = Math.sin(a) * rad * 0.86
      baseRing.push(transformPoint([bx, -1.2, bz], xform))
      topRing.push(transformPoint([bx * 0.84, shoulderY + (rand() - 0.5) * s.h * 0.08, bz * 0.84], xform))
    }
    const tip = transformPoint(tipLocal, xform)

    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      const u0 = 0.18 + (i / sides) * 0.64
      const u1 = 0.18 + ((i + 1) / sides) * 0.64
      emitTri(baseRing[i], baseRing[j], topRing[j], [u0, 0.18], [u1, 0.18], [u1, 0.72])
      emitTri(baseRing[i], topRing[j], topRing[i], [u0, 0.18], [u1, 0.72], [u0, 0.72])
      emitTri(topRing[i], topRing[j], tip, [u0, 0.72], [u1, 0.72], [(u0 + u1) * 0.5, 0.94])
    }
  }

  const geo = new T.BufferGeometry()
  const posArr = new Float32Array(positions)
  geo.setAttribute('position', new T.Float32BufferAttribute(posArr, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.userData.restPos = new Float32Array(posArr)
  geo.computeBoundingSphere()
  return geo
}

const sc2RockHash31Tsl = Fn(([pIn]) => {
  const p = fract(pIn.mul(vec3(0.1031, 0.1030, 0.0973))).toVar()
  p.addAssign(dot(p, vec3(p.y, p.x, p.z).add(33.33)))
  return fract(p.x.add(p.y).mul(p.z))
})

const sc2RockHash33Tsl = Fn(([pIn]) => {
  const p = vec3(
    dot(pIn, vec3(127.1, 311.7, 74.7)),
    dot(pIn, vec3(269.5, 183.3, 246.1)),
    dot(pIn, vec3(113.5, 271.9, 124.6)),
  )
  return fract(sin(p).mul(43758.5453123))
})

const sc2RockNoise31Tsl = Fn(([p]) => {
  const i = floor(p)
  const fRaw = fract(p)
  const f = fRaw.mul(fRaw).mul(float(3.0).sub(fRaw.mul(2.0)))
  const n000 = sc2RockHash31Tsl(i)
  const n100 = sc2RockHash31Tsl(i.add(vec3(1.0, 0.0, 0.0)))
  const n010 = sc2RockHash31Tsl(i.add(vec3(0.0, 1.0, 0.0)))
  const n110 = sc2RockHash31Tsl(i.add(vec3(1.0, 1.0, 0.0)))
  const n001 = sc2RockHash31Tsl(i.add(vec3(0.0, 0.0, 1.0)))
  const n101 = sc2RockHash31Tsl(i.add(vec3(1.0, 0.0, 1.0)))
  const n011 = sc2RockHash31Tsl(i.add(vec3(0.0, 1.0, 1.0)))
  const n111 = sc2RockHash31Tsl(i.add(vec3(1.0, 1.0, 1.0)))
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z,
  )
})

// Single-pass 3D Voronoi cell-border distance (27 cells instead of 2x27) for brittle dry rock cracks
const sc2VoronoiBorder3DTsl = Fn(([x]) => {
  const n = floor(x)
  const f = fract(x)
  const d1 = float(8.0).toVar()
  const d2 = float(8.0).toVar()
  const r1 = vec3(0.0).toVar()
  const r2 = vec3(0.0).toVar()
  Loop({start: -1, end: 2, type: 'int'}, ({i: k}) => {
    Loop({start: -1, end: 2, type: 'int'}, ({i: j}) => {
      Loop({start: -1, end: 2, type: 'int'}, ({i}) => {
        const g = vec3(float(i), float(j), float(k))
        const o = sc2RockHash33Tsl(n.add(g))
        const r = g.add(float(0.14).add(o.mul(0.72))).sub(f)
        const d = dot(r, r)
        If(d.lessThan(d1), () => {
          d2.assign(d1)
          r2.assign(r1)
          d1.assign(d)
          r1.assign(r)
        }).ElseIf(d.lessThan(d2), () => {
          d2.assign(d)
          r2.assign(r)
        })
      })
    })
  })
  const diff = r2.sub(r1)
  const lenSq = dot(diff, diff)
  return select(
    lenSq.greaterThan(0.0001),
    dot(r1.add(r2).mul(0.5), normalize(diff)),
    float(8.0),
  )
})

export function getMineralHostRockMaterial(envMap = null) {
  if (_rockMat) return _rockMat
  const mat = new MeshStandardNodeMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.05,
    envMap: envMap ?? null,
    envMapIntensity: 0.44,
  })

  const vRockRest = varying(attribute('aRockRest', 'vec3'), 'vRockRest')
  const vRockMeta = varying(attribute('aRockMeta', 'vec4'), 'vRockMeta')

  // Evaluated ONCE per fragment via shared VarNodes (eliminates 4x duplicate Voronoi across
  // colorNode/normalNode/roughnessNode/emissiveNode, and keeps emissiveNode Voronoi-free).
  const rockGrainVec = Fn(() => {
    const bSeed = vRockMeta.w
    const rp = vRockRest.add(vec3(bSeed.mul(19.3), bSeed.mul(7.1), bSeed.mul(13.7)))
    const grainCoarse = sc2RockNoise31Tsl(rp.mul(0.24))
    const grainMid = sc2RockNoise31Tsl(rp.mul(0.68))
    const grainFine = sc2RockNoise31Tsl(rp.mul(1.95))
    const topGrad = smoothstep(0.4, 13.5, vRockRest.y)
    return vec4(grainCoarse, grainMid, grainFine, topGrad)
  })().toVar('sc2RockGrain')

  const rockCrackVec = Fn(() => {
    const edgeWear = clamp(vRockMeta.x, 0.0, 1.0)
    const isCleft = clamp(vRockMeta.y, 0.0, 1.0)
    const veinMeta = clamp(vRockMeta.z, 0.0, 1.0)
    const bSeed = vRockMeta.w
    const nonVein = float(1.0).sub(step(0.85, veinMeta))

    const grainCoarse = rockGrainVec.x
    const grainMid = rockGrainVec.y
    const grainFine = rockGrainVec.z
    const topGrad = rockGrainVec.w
    const rockGrain = grainCoarse.mul(0.52).add(grainMid.mul(0.32)).add(grainFine.mul(0.16))

    const rp = vRockRest.add(vec3(bSeed.mul(19.3), bSeed.mul(7.1), bSeed.mul(13.7)))
    const mask1 = smoothstep(0.30, 0.55, sc2RockNoise31Tsl(rp.mul(0.19).add(vec3(8.4))))
    const mask2 = smoothstep(0.42, 0.68, sc2RockNoise31Tsl(rp.mul(0.38).add(vec3(17.2))))

    const dryPrimary = float(0.0).toVar()
    const drySecondary = float(0.0).toVar()
    const crackLip = float(0.0).toVar()
    If(nonVein.greaterThan(0.5).and(max(mask1, mask2).greaterThan(0.001)), () => {
      const warp = vec3(
        sc2RockNoise31Tsl(rp.mul(0.27).add(vec3(4.2))),
        sc2RockNoise31Tsl(rp.mul(0.27).add(vec3(11.7))),
        sc2RockNoise31Tsl(rp.mul(0.27).add(vec3(23.1))),
      ).sub(0.5)
      If(mask1.greaterThan(0.001), () => {
        const dCrack1 = sc2VoronoiBorder3DTsl(rp.mul(0.175).add(warp.mul(0.42)))
        const p1 = float(1.0).sub(smoothstep(0.012, 0.054, dCrack1)).mul(mask1)
        dryPrimary.assign(p1)
        crackLip.assign(float(1.0).sub(smoothstep(0.052, 0.105, dCrack1)).mul(p1.oneMinus()).mul(mask1))
      })
      If(mask2.greaterThan(0.001), () => {
        const dCrack2 = sc2VoronoiBorder3DTsl(rp.mul(0.370).sub(warp.mul(0.34)).add(vec3(5.3)))
        drySecondary.assign(float(1.0).sub(smoothstep(0.008, 0.034, dCrack2)).mul(mask2).mul(0.60))
      })
    })
    const sc2DryCrack = clamp(dryPrimary.add(drySecondary), 0.0, 1.0).mul(nonVein)
    const wearMask = edgeWear.mul(smoothstep(0.30, 0.72, grainMid.add(topGrad.mul(0.25)))).mul(float(1.0).sub(isCleft.mul(0.55)))
    return vec4(rockGrain, sc2DryCrack, crackLip, wearMask)
  })().toVar('sc2RockCrack')

  mat.colorNode = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) return vec4(1.0)
    const isCleft = clamp(vRockMeta.y, 0.0, 1.0)
    const veinMeta = clamp(vRockMeta.z, 0.0, 1.0)
    const bSeed = vRockMeta.w
    const isVein = veinMeta.greaterThan(0.85)
    const nonVein = float(1.0).sub(step(0.85, veinMeta))
    const grainMid = rockGrainVec.y
    const grainFine = rockGrainVec.z
    const topGrad = rockGrainVec.w
    const rockGrain = rockCrackVec.x
    const sc2DryCrack = rockCrackVec.y
    const crackLip = rockCrackVec.z
    const wearMask = rockCrackVec.w

    const bTone = float(0.92).add(fract(bSeed.mul(7.73)).mul(0.16))
    const colLower = vec3(0.068, 0.044, 0.031).mul(bTone)
    const colUpper = vec3(0.205, 0.132, 0.088).mul(bTone)
    let stoneCol = mix(colLower, colUpper, topGrad).mul(float(0.84).add(rockGrain.mul(0.32)))

    const ridgeBuff = vec3(0.285, 0.196, 0.134).mul(bTone)
    stoneCol = mix(stoneCol, ridgeBuff, wearMask.mul(0.50).add(crackLip.mul(0.20)))
    stoneCol = stoneCol.mul(mix(float(1.0), float(0.46), isCleft.mul(nonVein)))
    const innerBounce = isCleft.mul(veinMeta).mul(nonVein)
    stoneCol = stoneCol.add(vec3(0.015, 0.115, 0.210).mul(innerBounce))
    stoneCol = mix(stoneCol, vec3(0.014, 0.010, 0.008), sc2DryCrack.mul(0.84))

    const soilSkirt = float(1.0).sub(smoothstep(-0.15, 1.8, vRockRest.y)).mul(float(0.38).add(grainMid.oneMinus().mul(0.38)))
    stoneCol = mix(stoneCol, vec3(0.028, 0.027, 0.029), clamp(soilSkirt, 0.0, 0.72))
    const seamCrease = smoothstep(-0.20, 1.55, vRockRest.y)
    stoneCol = stoneCol.mul(mix(float(0.52), float(1.0), seamCrease))

    const vPulse = float(0.65).add(grainFine.mul(0.35)).mul(smoothstep(-0.1, 1.8, vRockRest.y))
    const veinCol = vec3(0.04, 0.34, 0.56).mul(vPulse)
    return vec4(select(isVein, veinCol, stoneCol), 1.0)
  })()

  mat.normalNode = Fn(() => {
    const rockGrain = rockCrackVec.x
    const sc2DryCrack = rockCrackVec.y
    const crackLip = rockCrackVec.z
    const bumpH = sc2DryCrack.mul(-0.52).add(crackLip.mul(0.10)).add(rockGrain.sub(0.5).mul(0.18))
    const nGeom = normalViewGeometry
    const sigX = dFdx(positionView.negate())
    const sigY = dFdy(positionView.negate())
    const r1 = cross(sigY, nGeom)
    const r2 = cross(nGeom, sigX)
    const det = dot(sigX, r1).mul(faceDirection)
    const absDet = max(abs(det), float(1e-6))
    const grad = sign(det).mul(r1.mul(dFdx(bumpH)).add(r2.mul(dFdy(bumpH))))
    return normalize(nGeom.mul(absDet).sub(grad))
  })()

  mat.roughnessNode = Fn(() => {
    const isVein = clamp(vRockMeta.z, 0.0, 1.0).greaterThan(0.85)
    const rockGrain = rockCrackVec.x
    const sc2DryCrack = rockCrackVec.y
    const wearMask = rockCrackVec.w
    const rockR = clamp(
      float(0.74).add(float(0.5).sub(rockGrain).mul(0.14)).add(sc2DryCrack.mul(0.16)).sub(wearMask.mul(0.08)),
      0.48,
      0.96,
    )
    return select(isVein, float(0.22), rockR)
  })()

  mat.emissiveNode = Fn(() => {
    const isCleft = clamp(vRockMeta.y, 0.0, 1.0)
    const veinMeta = clamp(vRockMeta.z, 0.0, 1.0)
    const isVein = veinMeta.greaterThan(0.85)
    const grainMid = rockGrainVec.y
    const grainFine = rockGrainVec.z
    const veinGroundFade = smoothstep(-0.1, 2.2, vRockRest.y)
    const veinFil = smoothstep(0.28, 0.82, grainMid.mul(0.65).add(grainFine.mul(0.45)))
    const veinCol = mix(vec3(0.05, 0.56, 0.96), vec3(0.32, 0.92, 1.0), veinFil).mul(veinGroundFade.mul(1.28))
    const cleftGlow = vec3(0.02, 0.22, 0.42).mul(veinMeta.mul(0.55).mul(veinGroundFade))
    return select(isVein, veinCol, select(isCleft.greaterThan(0.5), cleftGlow, vec3(0.0)))
  })()

  attachBattleWeatherCoat(mat, {structure: true, scenery: true, snowWeight: 0.48, wetWeight: 0.85, groundDust: 0.22})
  _rockMat = mat
  return mat
}

function boxBlur2D(src, w, h, radius) {
  if (radius <= 0) return new Float32Array(src)
  const tmp = new Float32Array(w * h)
  const dst = new Float32Array(w * h)
  const inv = 1 / (2 * radius + 1)
  for (let y = 0; y < h; y++) {
    const row = y * w
    let acc = 0
    for (let k = -radius; k <= radius; k++) {
      acc += src[row + Math.max(0, Math.min(w - 1, k))]
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc * inv
      const outX = Math.max(0, x - radius)
      const inX = Math.min(w - 1, x + radius + 1)
      acc += src[row + inX] - src[row + outX]
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0
    for (let k = -radius; k <= radius; k++) {
      acc += tmp[Math.max(0, Math.min(h - 1, k)) * w + x]
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc * inv
      const outY = Math.max(0, y - radius)
      const inY = Math.min(h - 1, y + radius + 1)
      acc += tmp[inY * w + x] - tmp[outY * w + x]
    }
  }
  return dst
}

function blurSmooth2D(src, w, h, radius) {
  return boxBlur2D(boxBlur2D(src, w, h, radius), w, h, radius)
}

// Slice a 3D triangle soup with horizontal ground plane Y = sliceY and fill via NON-ZERO WINDING (so overlapping crystal prisms never cancel out!).
function rasterizeHorizontalSlice(mask, S, halfW, halfD, getTriCount, getTriVerts, sliceY = 0.45) {
  const segs = []
  const nTris = getTriCount()
  for (let t = 0; t < nTris; t++) {
    const tri = getTriVerts(t)
    if (!tri) continue
    const [p0, p1, p2] = tri
    // Outward triangle normal in world (X, Y, Z)
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2]
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2]
    const nx = e1y * e2z - e1z * e2y
    const nz = e1x * e2y - e1y * e2x

    const pts = []
    const edges = [[p0, p1], [p1, p2], [p2, p0]]
    for (const [a, b] of edges) {
      const da = a[1] - sliceY
      const db = b[1] - sliceY
      if ((da <= 0 && db > 0) || (da > 0 && db <= 0)) {
        const u = da / (da - db)
        pts.push([a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u])
      }
    }
    if (pts.length >= 2) {
      let [ax, az] = pts[0]
      let [bx, bz] = pts[1]
      // Orient segment consistently in world XZ so outward normal (nx, nz) always points to the right of A -> B:
      // Right-hand perpendicular of d = (bx - ax, bz - az) in XZ is (dz, -dx); align dot((dz, -dx), (nx, nz)) > 0
      if ((bz - az) * nx - (bx - ax) * nz < 0) {
        const tx = ax, tz = az
        ax = bx; az = bz
        bx = tx; bz = tz
      }
      const u0 = ((ax / halfW) * 0.5 + 0.5) * (S - 1)
      const v0 = (0.5 - (az / halfD) * 0.5) * (S - 1)
      const u1 = ((bx / halfW) * 0.5 + 0.5) * (S - 1)
      const v1 = (0.5 - (bz / halfD) * 0.5) * (S - 1)
      segs.push([u0, v0, u1, v1])
    }
  }

  // 1. Non-zero winding scanline fill across every pixel row py (overlapping prisms sum to +2/+3 and NEVER punch holes!)
  for (let py = 0; py < S; py++) {
    const yScan = py + 0.137
    const events = []
    for (let i = 0; i < segs.length; i++) {
      const [u0, v0, u1, v1] = segs[i]
      if (v0 <= yScan && v1 > yScan) {
        events.push({x: u0 + ((yScan - v0) / (v1 - v0)) * (u1 - u0), dir: 1})
      } else if (v1 <= yScan && v0 > yScan) {
        events.push({x: u0 + ((yScan - v0) / (v1 - v0)) * (u1 - u0), dir: -1})
      }
    }
    if (events.length >= 2) {
      events.sort((a, b) => a.x - b.x)
      let winding = 0
      for (let k = 0; k + 1 < events.length; k++) {
        winding += events[k].dir
        if (winding !== 0) {
          const xStart = Math.max(0, Math.floor(events[k].x))
          const xEnd = Math.min(S - 1, Math.ceil(events[k + 1].x))
          for (let px = xStart; px <= xEnd; px++) {
            mask[py * S + px] = 1.0
          }
        }
      }
    }
  }

  // 2. Crisp 1px boundary stroke so thin crystal blade tips never drop out between scanlines
  for (let i = 0; i < segs.length; i++) {
    const [u0, v0, u1, v1] = segs[i]
    const steps = Math.max(1, Math.ceil(Math.hypot(u1 - u0, v1 - v0) * 1.5))
    for (let s = 0; s <= steps; s++) {
      const px = Math.round(u0 + ((u1 - u0) * s) / steps)
      const py = Math.round(v0 + ((v1 - v0) * s) / steps)
      if (px >= 0 && px < S && py >= 0 && py < S) {
        mask[py * S + px] = 1.0
      }
    }
  }
  return segs.length > 0
}

function bakeMineralContactSplatRgba(data, S, halfW, halfD, layout, rockPos, spurPos, crystalRoot = null) {
  const silRock = new Float32Array(S * S)
  const silCrys = new Float32Array(S * S)

  // 1. Exact solid-filled Y = 0.35 ground cross-section of opaque boulders, slabs, vein cores & pebbles
  if (rockPos) {
    const triCount = Math.floor(rockPos.length / 9)
    rasterizeHorizontalSlice(
      silRock, S, halfW, halfD,
      () => triCount,
      t => {
        const o = t * 9
        return [
          [rockPos[o], rockPos[o + 1], rockPos[o + 2]],
          [rockPos[o + 3], rockPos[o + 4], rockPos[o + 5]],
          [rockPos[o + 6], rockPos[o + 7], rockPos[o + 8]],
        ]
      },
      0.35,
    )
  }

  // 2. Exact solid-filled Y = 0.35 ground cross-section of satellite crystal spurs
  if (spurPos) {
    const triCount = Math.floor(spurPos.length / 9)
    rasterizeHorizontalSlice(
      silCrys, S, halfW, halfD,
      () => triCount,
      t => {
        const o = t * 9
        return [
          [spurPos[o], spurPos[o + 1], spurPos[o + 2]],
          [spurPos[o + 3], spurPos[o + 4], spurPos[o + 5]],
          [spurPos[o + 6], spurPos[o + 7], spurPos[o + 8]],
        ]
      },
      0.35,
    )
  }

  // 3. Exact solid-filled Y = 0.55 ground cross-section of main crystal prisms (zero mid-air overhang, 100% solid interior!)
  let hasCrystalTris = false
  if (crystalRoot) {
    const scale = crystalRoot.scale?.x || 32
    const offY = crystalRoot.position?.y || 0.45
    crystalRoot.traverse(node => {
      if (!node.isMesh || !node.visible) return
      const pos = node.geometry?.attributes?.position
      if (!pos) return
      const idx = node.geometry.index
      const triCount = Math.floor((idx ? idx.count : pos.count) / 3)
      const ok = rasterizeHorizontalSlice(
        silCrys, S, halfW, halfD,
        () => triCount,
        t => {
          const b = t * 3
          const i0 = idx ? idx.getX(b) : b
          const i1 = idx ? idx.getX(b + 1) : b + 1
          const i2 = idx ? idx.getX(b + 2) : b + 2
          return [
            [pos.getX(i0) * scale, pos.getY(i0) * scale + offY, pos.getZ(i0) * scale],
            [pos.getX(i1) * scale, pos.getY(i1) * scale + offY, pos.getZ(i1) * scale],
            [pos.getX(i2) * scale, pos.getY(i2) * scale + offY, pos.getZ(i2) * scale],
          ]
        },
        0.55,
      )
      if (ok) hasCrystalTris = true
    })
  }
  if (!hasCrystalTris) {
    const [ccx, ccz] = layout.crystalCenter
    for (let py = 0; py < S; py++) {
      const wz = (0.5 - (py + 0.5) / S) * 2 * halfD
      for (let px = 0; px < S; px++) {
        const wx = ((px + 0.5) / S * 2 - 1) * halfW
        if (Math.hypot((wx - ccx) / 18.0, (wz - ccz) / 11.0) <= 1.0) {
          silCrys[py * S + px] = 1.0
        }
      }
    }
  }

  // Match Vespene Geyser's world-unit Gaussian falloff (1 px = 0.36 wu): tight seam + soft organic smoky fade, zero sharp ink blotch
  const rSeam = boxBlur2D(silRock, S, S, 1)
  const rTight = blurSmooth2D(silRock, S, S, 2)
  const rMid = blurSmooth2D(silRock, S, S, 5)
  const rWide = blurSmooth2D(silRock, S, S, 11)

  const cSeam = boxBlur2D(silCrys, S, S, 1)
  const cTight = blurSmooth2D(silCrys, S, S, 2)
  const cMid = blurSmooth2D(silCrys, S, S, 5)
  const cWide = blurSmooth2D(silCrys, S, S, 10)

  const hash = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const a = hash(ix, iy), b = hash(ix + 1, iy)
    const c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1)
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy
  }
  const fbm = (x, y) => 0.58 * noise(x, y) + 0.28 * noise(x * 2.3 + 5.7, y * 2.3 + 3.1) + 0.14 * noise(x * 5.1, y * 5.1)

  for (let py = 0; py < S; py++) {
    const nz = (py + 0.5) / S * 2 - 1
    for (let px = 0; px < S; px++) {
      const nx = (px + 0.5) / S * 2 - 1
      const idx = py * S + px
      const organic = 0.58 + 0.62 * fbm(px * 0.085 + 2.3, py * 0.085 + 7.9)
      const grit = 0.86 + 0.26 * noise(px * 0.28, py * 0.28)
      const edgeFade = Math.max(0, Math.min(1, (0.95 - Math.max(Math.abs(nx), Math.abs(nz))) / 0.15))

      const aRock = Math.min(0.84, rSeam[idx] * 0.56 + rTight[idx] * 0.20 + rMid[idx] * 0.15 * organic + rWide[idx] * 0.07 * organic)
      const aCrys = Math.min(0.72, cSeam[idx] * 0.48 + cTight[idx] * 0.17 + cMid[idx] * 0.12 * organic + cWide[idx] * 0.05 * organic)

      const rawAlpha = Math.max(aRock, aCrys, Math.min(0.85, aRock + aCrys * 0.32))
      const alpha = Math.max(0, Math.min(1, rawAlpha * edgeFade))

      const wDom = aCrys > aRock ? (1.0 - aRock / Math.max(1e-4, aCrys)) * 0.45 : 0.0
      const fringe = Math.max(0, Math.min(1, Math.max(rWide[idx], cWide[idx]) - Math.max(rSeam[idx], cSeam[idx]) * 0.78))

      const cr = Math.round((7 + 12 * fringe - 1 * wDom) * grit)
      const cg = Math.round((8 + 12 * fringe + 2 * wDom) * grit)
      const cb = Math.round((10 + 11 * fringe + 7 * wDom) * grit)

      const o = idx * 4
      data[o] = Math.max(0, Math.min(255, cr))
      data[o + 1] = Math.max(0, Math.min(255, cg))
      data[o + 2] = Math.max(0, Math.min(255, cb))
      data[o + 3] = Math.round(alpha * 255)
    }
  }
}

// Isotropic 92x92 world-unit contour-hugging ground-contact AO splat with exact Z-aligned UV mapping.
export function getMineralOutcropSplatTexture(modelKey = 'mineral_field', rockPos = null, spurPos = null, rockMetas = null) {
  const key = VARIANT_LAYOUTS[modelKey] ? modelKey : 'mineral_field'
  if (_splatTexCache.has(key)) return _splatTexCache.get(key)

  const layout = VARIANT_LAYOUTS[key]
  const S = 256
  const halfW = 46.0
  const halfD = 46.0
  const data = new Uint8Array(S * S * 4)
  bakeMineralContactSplatRgba(data, S, halfW, halfD, layout, rockPos, spurPos, null, rockMetas)

  const tex = new T.DataTexture(data, S, S, T.RGBAFormat)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = T.ClampToEdgeWrapping
  tex.wrapT = T.ClampToEdgeWrapping
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  const spec = {tex, w: halfW * 2, d: halfD * 2, halfW, halfD, size: S, upgradedWithCrystal: false}
  _splatTexCache.set(key, spec)
  return spec
}

export function buildMineralHostRockOutcrop(modelKey = 'mineral_field', envMap = null, crystalRoot = null) {
  const key = VARIANT_LAYOUTS[modelKey] ? modelKey : 'mineral_field'
  if (_outcropCache.has(key)) {
    const cached = _outcropCache.get(key)
    if (crystalRoot && !cached.splatSpec.upgradedWithCrystal) {
      bakeMineralContactSplatRgba(
        cached.splatTex.image.data,
        cached.splatSpec.size,
        cached.splatSpec.halfW,
        cached.splatSpec.halfD,
        VARIANT_LAYOUTS[key],
        cached.geo.userData.restPos,
        cached.spurGeo.userData.restPos,
        crystalRoot,
        cached.geo.attributes.aRockMeta.array,
      )
      cached.splatTex.needsUpdate = true
      cached.splatSpec.upgradedWithCrystal = true
    }
    return cached
  }

  const layout = VARIANT_LAYOUTS[key]
  const rand = makeRng(layout.seed)
  const out = {positions: [], normals: [], restPositions: [], metas: []}

  // 1. Off-center primary T/Y-split host boulder interlocking between crystal spire groups
  addSplitFracturedBoulder(layout.primary, rand, out, false)

  // 2. Diagonally offset lower flat-fractured cracked stone slab across bare soil
  addSplitFracturedBoulder(layout.secondary, rand, out, true)

  // 3. Asymmetric scattered broken ore pebbles (never arranged in a circle)
  for (const peb of layout.pebbles) {
    addLooseOrePebble(peb, rand, out)
  }

  const geo = new T.BufferGeometry()
  const posArr = new Float32Array(out.positions)
  const metaArr = new Float32Array(out.metas)
  geo.setAttribute('position', new T.Float32BufferAttribute(posArr, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(out.normals, 3))
  geo.setAttribute('aRockRest', new T.Float32BufferAttribute(out.restPositions, 3))
  geo.setAttribute('aRockMeta', new T.Float32BufferAttribute(metaArr, 4))
  geo.userData.restPos = new Float32Array(posArr)
  geo.computeBoundingSphere()

  const spurGeo = buildSatelliteCrystalSpurs(layout.spurs, rand)
  const splat = getMineralOutcropSplatTexture(key, geo.userData.restPos, spurGeo.userData.restPos, metaArr)
  if (crystalRoot && !splat.upgradedWithCrystal) {
    bakeMineralContactSplatRgba(
      splat.tex.image.data,
      splat.size,
      splat.halfW,
      splat.halfD,
      layout,
      geo.userData.restPos,
      spurGeo.userData.restPos,
      crystalRoot,
      metaArr,
    )
    splat.tex.needsUpdate = true
    splat.upgradedWithCrystal = true
  }
  const entry = {
    geo,
    spurGeo,
    mat: getMineralHostRockMaterial(envMap),
    splatW: splat.w,
    splatD: splat.d,
    splatTex: splat.tex,
    splatSpec: splat,
  }
  _outcropCache.set(key, entry)
  return entry
}
