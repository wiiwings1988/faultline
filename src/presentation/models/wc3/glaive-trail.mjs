// PLACEHOLDER_WC3. Stateless clip-time reconstructed dual-warglaive trails
// shared by the UnitShowcase turntable and live Warcraft III battlefield actors.
import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

const sat = x => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (a, b, x) => {
  if (a === b) return x < a ? 0 : 1
  const t = sat((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const hash = n => {
  const h = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return h - Math.floor(h)
}

// Measured directly from .work/wc3/models/Edem.glb.gz (Illidan:weapon_01_geo on
// weapon_01_bind_jnt and Illidan:weapon_02_geo on weapon_02_bind_jnt) in bone-local
// source units. Each crescent warglaive has two curved cutting wings (+Z front,
// -Z rear) meeting at the central runic shield guard around the hand grip.
function makeLandmarks(sign, bone, meshPattern) {
  return Object.freeze({
    hand: sign > 0 ? 'left' : 'right',
    sign,
    bone,
    meshPattern,
    grip: Object.freeze([-1.06 * sign, 1.93, -0.76]),
    front: Object.freeze({
      root: Object.freeze([5.84 * sign, -2.27, 9.56]),
      mid: Object.freeze([5.79 * sign, 2.35, 18.65]),
      tip: Object.freeze([-1.107 * sign, 14.62, 26.979]),
    }),
    rear: Object.freeze({
      root: Object.freeze([1.52 * sign, -5.98, -9.62]),
      mid: Object.freeze([-3.65 * sign, -4.85, -18.72]),
      tip: Object.freeze([-14.546 * sign, 4.219, -26.718]),
    }),
  })
}

export const GLAIVE_LANDMARKS = Object.freeze({
  left: makeLandmarks(1, 'weapon_01_bind_jnt', /weapon_01_geo/i),
  right: makeLandmarks(-1, 'weapon_02_bind_jnt', /weapon_02_geo/i),
})

// Distinct left/right Night-Elf fel-jade chromatic split derived from Edem.glb.gz
// base celadon steel (#7eb892) and rune emissive (#00ff4c):
// - Left glaive (weapon_01): cool teal-jade / ice-mint edge
// - Right glaive (weapon_02): vivid fel-emerald / spring-jade edge
export const GLAIVE_PALETTES = Object.freeze({
  left: Object.freeze({
    rimHot: new T.Color(0xdcfff5),
    rimCore: new T.Color(0x46ffd0),
    bandMid: new T.Color(0x0ed49a),
    bandDeep: new T.Color(0x065c4b),
    moteHot: new T.Color(0xb8ffee),
    moteTint: new T.Color(0x22efb4),
  }),
  right: Object.freeze({
    rimHot: new T.Color(0xecffdc),
    rimCore: new T.Color(0x74ff62),
    bandMid: new T.Color(0x1ce255),
    bandDeep: new T.Color(0x0a5e24),
    moteHot: new T.Color(0xd4ffad),
    moteTint: new T.Color(0x3af264),
  }),
})

// Offline-sampled at 240 Hz from Edem.glb.gz (Reforged) and classic.json (SD->HD).
// Wind-up crouch/chambering and post-hit pose hold / return-to-idle recovery are
// excluded so blades never stay lit at rest or flash behind the back on recovery.
export const GLAIVE_CUES = Object.freeze({
  attack: Object.freeze({
    classic: Object.freeze([0.165, 0.308]),
    reforged: Object.freeze([0.245]),
  }),
  attack2: Object.freeze({
    classic: Object.freeze([0.275, 0.458]),
    reforged: Object.freeze([0.115, 0.235]),
  }),
})

export function glaiveCuesFor(key) {
  const entry = GLAIVE_CUES[key]
  return entry
    ? {classic: [...entry.classic], reforged: [...entry.reforged]}
    : {classic: [], reforged: []}
}

export const GLAIVE_SWING_PROFILES = Object.freeze({
  attack: Object.freeze({
    classic: Object.freeze([
      // Opener: right-hand horizontal cross-slash across front (+Z = 1.66 m)
      Object.freeze({
        hand: 'right', start: 0.125, end: 0.255, fade: 0.045, lookback: 0.078,
        frontWeight: 1.0, rearWeight: 0.48, cueWing: 'front', cueSpan: Object.freeze([0.14, 0.235]),
        motes: 6, seed: 11,
      }),
      // Main strike: left-hand diagonal upward cleave through +Z = 1.93 m at 0.30s
      Object.freeze({
        hand: 'left', start: 0.265, end: 0.44, fade: 0.05, lookback: 0.088,
        frontWeight: 1.0, rearWeight: 0.56, cueWing: 'front', cueSpan: Object.freeze([0.275, 0.355]),
        motes: 8, seed: 29,
      }),
    ]),
    reforged: Object.freeze([
      // Crouch-coiled single left-hand uppercut cleave (+Z = 1.75 m, y -> 2.78 m)
      Object.freeze({
        hand: 'left', start: 0.198, end: 0.382, fade: 0.052, lookback: 0.088,
        frontWeight: 1.0, rearWeight: 0.46, cueWing: 'front', cueSpan: Object.freeze([0.205, 0.315]),
        motes: 8, seed: 47,
      }),
    ]),
  }),
  attack2: Object.freeze({
    classic: Object.freeze([
      // Lead spin-cut: left glaive sweeps front wing into rear wing across +Z = 1.82 m
      Object.freeze({
        hand: 'left', start: 0.148, end: 0.422, fade: 0.046, lookback: 0.082,
        frontWeight: 0.92, rearWeight: 1.0, cueWing: 'rear', cueSpan: Object.freeze([0.24, 0.365]),
        motes: 7, seed: 67,
      }),
      // 360-spin finisher: right glaive horizontal backhand cleave (+Z = 1.61 m)
      Object.freeze({
        hand: 'right', start: 0.382, end: 0.554, fade: 0.048, lookback: 0.086,
        frontWeight: 0.5, rearWeight: 1.0, cueWing: 'rear', cueSpan: Object.freeze([0.42, 0.52]),
        motes: 7, seed: 89,
      }),
    ]),
    reforged: Object.freeze([
      // Whirlwind beat 1: left glaive rapid horizontal spin-slash (+Z = 1.32 m)
      Object.freeze({
        hand: 'left', start: 0.068, end: 0.238, fade: 0.045, lookback: 0.078,
        frontWeight: 1.0, rearWeight: 0.8, cueWing: 'front', cueSpan: Object.freeze([0.08, 0.15]),
        motes: 7, seed: 109,
      }),
      // Whirlwind beat 2: right glaive follow-up horizontal cleave (+Z = 1.60 m)
      Object.freeze({
        hand: 'right', start: 0.188, end: 0.32, fade: 0.048, lookback: 0.082,
        frontWeight: 0.58, rearWeight: 1.0, cueWing: 'rear', cueSpan: Object.freeze([0.2, 0.27]),
        motes: 7, seed: 131,
      }),
    ]),
  }),
})

const NON_MELEE_CLIP = /\b(?:alternate|morph|spell|throw|channel|walk|stand|ready|death|dissipate|decay|birth|hit)\b/i

export function resolveGlaiveProfile(clip, options = {}) {
  if (Array.isArray(options.windows)) {
    return {key: options.key ?? 'custom', variant: options.classic ? 'classic' : 'reforged', windows: options.windows}
  }
  let key = options.key
  if (key && key !== 'attack' && key !== 'attack2') return null
  if (!key) {
    const raw = (clip?.name ?? '').trim()
    if (!raw || NON_MELEE_CLIP.test(raw)) return null
    if (/^attack(?:\s*[-_]?\s*2|\s+two)\b/i.test(raw)) key = 'attack2'
    else if (/^attack(?:\s*[-_]?\s*1|\s+one)?$/i.test(raw)) key = 'attack'
    else return null
  }
  const table = GLAIVE_SWING_PROFILES[key]
  if (!table) return null
  const classic = options.classic ?? ((clip?.duration ?? 2) < 1.08)
  const variant = classic ? 'classic' : 'reforged'
  return {key, variant, windows: table[variant], cues: GLAIVE_CUES[key][variant]}
}

export function hasGlaiveRig(rig) {
  return Boolean(
    rig?.getObjectByName?.(GLAIVE_LANDMARKS.left.bone) &&
    rig?.getObjectByName?.(GLAIVE_LANDMARKS.right.bone)
  )
}

// Samples the actual weapon_01_bind_jnt / weapon_02_bind_jnt tracks inside each
// authored fast-swing window at 250 Hz so audio cues match the exact peak of
// the visible blade-tip / cutting-edge arc.
export function measureGlaiveCues(rig, key, classicClip, reforgedClip) {
  if (key !== 'attack' && key !== 'attack2') return {classic: [], reforged: []}
  if (!hasGlaiveRig(rig)) return glaiveCuesFor(key)
  const leftBone = rig.getObjectByName(GLAIVE_LANDMARKS.left.bone)
  const rightBone = rig.getObjectByName(GLAIVE_LANDMARKS.right.bone)
  let leftMesh = null, rightMesh = null
  rig.traverse(node => {
    if (!node.isMesh || !node.name) return
    if (!leftMesh && GLAIVE_LANDMARKS.left.meshPattern.test(node.name)) leftMesh = node
    if (!rightMesh && GLAIVE_LANDMARKS.right.meshPattern.test(node.name)) rightMesh = node
  })
  const hands = {
    left: {bone: leftBone, mesh: leftMesh, spec: GLAIVE_LANDMARKS.left},
    right: {bone: rightBone, mesh: rightMesh, spec: GLAIVE_LANDMARKS.right},
  }
  const identity = new T.Matrix4()
  const matA = new T.Matrix4(), matB = new T.Matrix4()
  const pA = new T.Vector3(), pB = new T.Vector3(), mA = new T.Vector3(), mB = new T.Vector3()
  const apply = (arr, mat, out) => {
    const e = mat.elements
    return out.set(
      e[0] * arr[0] + e[4] * arr[1] + e[8] * arr[2] + e[12],
      e[1] * arr[0] + e[5] * arr[1] + e[9] * arr[2] + e[13],
      e[2] * arr[0] + e[6] * arr[1] + e[10] * arr[2] + e[14],
    )
  }

  const measureClip = (clip, variant) => {
    const fallback = [...GLAIVE_CUES[key][variant]]
    if (!clip) return fallback
    const sampler = new ClipWeaponSampler(rig, hands, clip)
    if (!sampler.hasTracks) return fallback
    const windows = GLAIVE_SWING_PROFILES[key][variant]
    const peaks = []
    const dt = 0.004
    for (const [idx, win] of windows.entries()) {
      const hand = hands[win.hand]
      const [cStart, cEnd] = win.cueSpan ?? [win.start, win.end]
      const wingKeys = win.cueWing ? [win.cueWing] : ['front', 'rear']
      let bestTime = fallback[idx] ?? (cStart + cEnd) * 0.5
      let bestSpeed = -1
      for (let t = cStart + dt; t <= cEnd + 1e-6; t += dt) {
        const t0 = Math.max(cStart, t - dt)
        const h = Math.max(1e-4, t - t0)
        if (!sampler.evaluate(win.hand, t0, identity, hand.bone, matA)) continue
        if (!sampler.evaluate(win.hand, t, identity, hand.bone, matB)) continue
        const scale = Math.max(1e-5, Math.hypot(matB.elements[0], matB.elements[1], matB.elements[2]))
        let score = 0
        for (const wingKey of wingKeys) {
          const wing = hand.spec[wingKey]
          apply(wing.tip, matA, pA)
          apply(wing.tip, matB, pB)
          apply(wing.mid, matA, mA)
          apply(wing.mid, matB, mB)
          const tipV = pB.distanceTo(pA) / (h * scale)
          const midV = mB.distanceTo(mA) / (h * scale)
          // Weight forward strike reach (+Z in rig space) so cues lock onto the
          // effective outward slash rather than lateral chambering or follow-through.
          const forwardBias = 1 + 0.25 * sat(pB.z / (32 * scale))
          score = Math.max(score, (tipV * 0.72 + midV * 0.28) * forwardBias)
        }
        if (score > bestSpeed) {
          bestSpeed = score
          bestTime = (t0 + t) * 0.5
        }
      }
      peaks.push(Math.round(bestTime * 1000) / 1000)
    }
    return peaks
  }

  return {
    classic: measureClip(classicClip, 'classic'),
    reforged: measureClip(reforgedClip, 'reforged'),
  }
}

// Shared procedural 128x64 RGBA DataTexture (zero external image files, zero DOM
// canvas required, identical in WebGLRenderer, WebGPURenderer, and headless Node):
// - Top half (v in [0.04, 0.46]): sheared multi-filament crescent ribbon falloff
// - Bottom half (v in [0.54, 0.96]): anti-aliased 4-point anisotropic diamond mote
let sharedState = null

function createProceduralTrailTexture() {
  const width = 128, height = 64
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const vTex = (y + 0.5) / height
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const idx = (y * width + x) * 4
      let lum = 0, alpha = 0
      if (vTex < 0.5) {
        const w = sat((vTex - 0.03) / 0.44)
        // Longitudinal envelope: soft entry behind steel blade, smooth tail taper
        const head = .78 + .22 * smooth(0, .04, u)
        const tail = Math.pow(1 - u, .91)
        // Subtle combed air-shear filaments along the sweep
        const streakA = 0.84 + 0.16 * Math.sin((w * 19.5 + u * 2.2) * Math.PI)
        const streakB = 0.9 + 0.1 * Math.cos((w * 37.0 - u * 3.4) * Math.PI)
        // Radial profile: razor rim (w~0) -> curved bevel -> sheer belly -> root seam
        const rim = Math.exp(-w * 17.0)
        const bevel = 0.93 * Math.exp(-w * 2.35) * smooth(0.98, 0.72, w)
        const runeLine = 0.34 * Math.exp(-Math.pow((w - 0.23) / 0.044, 2))
        const rootSeam = 0.29 * Math.exp(-Math.pow((w - 0.83) / 0.065, 2)) * smooth(1.0, 0.93, w)
        const radial = Math.min(1, rim + bevel + runeLine + rootSeam)
        alpha = sat(1.22 * head * tail * radial * streakA * streakB)
        lum = sat(0.72 + 0.28 * rim + 0.12 * runeLine)
      } else {
        // Diamond / 4-point needle glint for cyan-emerald motes
        const dx = (u - 0.5) * 2
        const dy = ((vTex - 0.75) / 0.22)
        const r2 = dx * dx + dy * dy
        const star = Math.pow(Math.abs(dx), 0.72) + Math.pow(Math.abs(dy), 0.72)
        const core = Math.exp(-r2 * 11.0)
        const spikes = Math.exp(-star * 3.45) * smooth(1.0, 0.68, Math.sqrt(r2))
        alpha = sat(core * 0.72 + spikes * 0.85)
        lum = sat(0.75 + 0.25 * core)
      }
      const c = Math.round(lum * 255)
      data[idx] = c
      data[idx + 1] = c
      data[idx + 2] = c
      data[idx + 3] = Math.round(alpha * 255)
    }
  }
  const tex = new T.DataTexture(data, width, height, T.RGBAFormat, T.UnsignedByteType)
  tex.wrapS = T.ClampToEdgeWrapping
  tex.wrapT = T.ClampToEdgeWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function retainSharedMaterial() {
  if (!sharedState) {
    const texture = createProceduralTrailTexture()
    const material = new T.MeshBasicMaterial({
      map: texture,
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      side: T.DoubleSide,
    })
    material.forceSinglePass = true
    sharedState = {texture, material, refs: 0}
  }
  sharedState.refs++
  return sharedState.material
}

function releaseSharedMaterial() {
  if (!sharedState) return
  sharedState.refs--
  if (sharedState.refs <= 0) {
    sharedState.material.dispose()
    sharedState.texture.dispose()
    sharedState = null
  }
}

// Evaluates weapon_01_bind_jnt / weapon_02_bind_jnt transforms directly from the
// AnimationClip's KeyframeTracks at any arbitrary timestamp tau without mutating
// the live AnimationMixer or bone hierarchy.
class ClipWeaponSampler {
  constructor(rig, hands, clip) {
    this.duration = Math.max(1e-4, clip.duration || 0)
    const byTarget = new Map()
    for (const track of clip.tracks ?? []) {
      const dot = track.name.lastIndexOf('.')
      if (dot < 0) continue
      const target = track.name.slice(0, dot)
      const prop = track.name.slice(dot + 1)
      let bucket = byTarget.get(target)
      if (!bucket) {
        bucket = {}
        byTarget.set(target, bucket)
      }
      bucket[prop] = track.createInterpolant()
    }
    const lookup = node => byTarget.get(node.uuid) ?? (node.name ? byTarget.get(node.name) : undefined)
    this.chains = {}
    this.meshVis = {}
    this.hasTracks = false
    for (const key of ['left', 'right']) {
      const {bone, mesh} = hands[key]
      const chain = []
      let cur = bone
      while (cur && cur !== rig) {
        const tracks = lookup(cur)
        if (tracks && (tracks.position || tracks.quaternion || tracks.scale)) this.hasTracks = true
        chain.unshift({
          node: cur,
          pos: tracks?.position ?? null,
          quat: tracks?.quaternion ?? null,
          scale: tracks?.scale ?? null,
        })
        cur = cur.parent
      }
      this.chains[key] = chain
      const meshTracks = mesh ? lookup(mesh) : null
      this.meshVis[key] = {mesh, scale: meshTracks?.scale ?? null}
    }
    this._p = new T.Vector3()
    this._q = new T.Quaternion()
    this._s = new T.Vector3()
    this._m = new T.Matrix4()
  }

  evaluate(handKey, tau, rigWorldMatrix, boneNode, outMatrix) {
    const t = Math.max(0, Math.min(this.duration, tau))
    const vis = this.meshVis[handKey]
    if (vis.scale) {
      const sv = vis.scale.evaluate(t)
      if (sv[0] <= 0.001) return false
    } else if (vis.mesh && (!vis.mesh.visible || vis.mesh.scale.x <= 0.001)) {
      return false
    }
    if (!this.hasTracks) {
      boneNode.updateWorldMatrix(true, false)
      outMatrix.copy(boneNode.matrixWorld)
      return true
    }
    outMatrix.copy(rigWorldMatrix)
    const p = this._p, q = this._q, s = this._s, m = this._m
    for (const step of this.chains[handKey]) {
      const {node} = step
      if (step.pos) {
        const v = step.pos.evaluate(t)
        p.set(v[0], v[1], v[2])
      } else p.copy(node.position)
      if (step.quat) {
        const v = step.quat.evaluate(t)
        q.set(v[0], v[1], v[2], v[3]).normalize()
      } else q.copy(node.quaternion)
      if (step.scale) {
        const v = step.scale.evaluate(t)
        s.set(v[0], v[1], v[2])
      } else s.copy(node.scale)
      if (s.x <= 0.001) return false
      m.compose(p, q, s)
      outMatrix.multiply(m)
    }
    return true
  }
}

const SLICE_STEPS = 20
const MAX_SLICES = SLICE_STEPS + 1
const MAX_VERTICES = 7200

const V_RIBBON_TOP = 0.036
const V_RIBBON_RIM = 0.072
const V_RIBBON_MID = 0.147
const V_RIBBON_BOT = 0.455
const V_MOTE_TOP = 0.54
const V_MOTE_BOT = 0.96

function bezierPoint(out, a, b, c, t) {
  const inv = 1 - t
  const w0 = inv * inv, w1 = 2 * inv * t, w2 = t * t
  return out.set(
    a.x * w0 + b.x * w1 + c.x * w2,
    a.y * w0 + b.y * w1 + c.y * w2,
    a.z * w0 + b.z * w1 + c.z * w2,
  )
}

export class GlaiveTrail {
  vertexCount = 0
  disposed = false
  #samplers = new WeakMap()
  #toLocal = new T.Matrix4()
  #hasParentTransform = false
  #boneMat = new T.Matrix4()
  #boneMatPrev = new T.Matrix4()
  #col = new T.Color()
  #vA = new T.Vector3()
  #vB = new T.Vector3()
  #vC = new T.Vector3()
  #vD = new T.Vector3()
  #tan = new T.Vector3()
  #rad = new T.Vector3()
  #norm = new T.Vector3()
  #side = new T.Vector3()
  #moteTip = new T.Vector3()
  #moteMid = new T.Vector3()
  #moteRoot = new T.Vector3()
  #moteGrip = new T.Vector3()
  #motePrevTip = new T.Vector3()
  #slices

  constructor(rig, options = {}) {
    const leftBone = rig?.getObjectByName?.(GLAIVE_LANDMARKS.left.bone)
    const rightBone = rig?.getObjectByName?.(GLAIVE_LANDMARKS.right.bone)
    if (!leftBone || !rightBone) {
      throw Error('恶魔猎手双刃特效缺少独立武器骨骼 weapon_01_bind_jnt / weapon_02_bind_jnt')
    }
    this.rig = rig
    let leftMesh = null, rightMesh = null
    rig.traverse(node => {
      if (!node.isMesh || !node.name) return
      if (!leftMesh && GLAIVE_LANDMARKS.left.meshPattern.test(node.name)) leftMesh = node
      if (!rightMesh && GLAIVE_LANDMARKS.right.meshPattern.test(node.name)) rightMesh = node
    })
    this.hands = {
      left: {bone: leftBone, mesh: leftMesh, spec: GLAIVE_LANDMARKS.left, palette: GLAIVE_PALETTES.left},
      right: {bone: rightBone, mesh: rightMesh, spec: GLAIVE_LANDMARKS.right, palette: GLAIVE_PALETTES.right},
    }

    this.#slices = Array.from({length: MAX_SLICES}, () => ({
      valid: false,
      tau: 0,
      scale: 1,
      grip: new T.Vector3(),
      front: {
        tip: new T.Vector3(), bevel: new T.Vector3(), belly: new T.Vector3(),
        mid: new T.Vector3(), root: new T.Vector3(), fin: new T.Vector3(), speed: 0,
      },
      rear: {
        tip: new T.Vector3(), bevel: new T.Vector3(), belly: new T.Vector3(),
        mid: new T.Vector3(), root: new T.Vector3(), fin: new T.Vector3(), speed: 0,
      },
    }))

    const geo = this.geometry = new T.BufferGeometry()
    this.posAttr = new T.BufferAttribute(new Float32Array(MAX_VERTICES * 3), 3).setUsage(T.DynamicDrawUsage)
    this.colAttr = new T.BufferAttribute(new Float32Array(MAX_VERTICES * 4), 4).setUsage(T.DynamicDrawUsage)
    this.uvAttr = new T.BufferAttribute(new Float32Array(MAX_VERTICES * 2), 2).setUsage(T.DynamicDrawUsage)
    geo.setAttribute('position', this.posAttr)
    geo.setAttribute('color', this.colAttr)
    geo.setAttribute('uv', this.uvAttr)
    geo.setDrawRange(0, 0)

    const material = retainSharedMaterial()
    const mesh = this.mesh = new T.Mesh(geo, material)
    this.root = mesh
    mesh.name = 'Wc3GlaiveTrail'
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.renderOrder = RENDER_ORDER.VFX_GLOW
    mesh.userData.skipRemains = true
    mesh.raycast = () => {}

    const parent = options.parent === undefined ? (rig.parent ?? rig) : options.parent
    if (parent) parent.add(mesh)
  }

  #samplerFor(clip) {
    let sampler = this.#samplers.get(clip)
    if (!sampler) {
      sampler = new ClipWeaponSampler(this.rig, this.hands, clip)
      this.#samplers.set(clip, sampler)
    }
    return sampler
  }

  #pushVertex(p, c, alpha, u, v) {
    if (this.vertexCount >= MAX_VERTICES) return
    let x = p.x, y = p.y, z = p.z
    if (this.#hasParentTransform) {
      const e = this.#toLocal.elements
      const nx = e[0] * x + e[4] * y + e[8] * z + e[12]
      const ny = e[1] * x + e[5] * y + e[9] * z + e[13]
      const nz = e[2] * x + e[6] * y + e[10] * z + e[14]
      x = nx; y = ny; z = nz
    }
    const i = this.vertexCount++
    this.posAttr.setXYZ(i, x, y, z)
    this.colAttr.setXYZW(i, c.r, c.g, c.b, sat(alpha))
    this.uvAttr.setXY(i, u, v)
  }

  #pushQuad(a, b, c, d, colOuter, colInner, a0, a1, b0, b1, u0, u1, vOuter, vInner) {
    if (this.vertexCount + 6 > MAX_VERTICES) return
    if (a0 <= 0.002 && a1 <= 0.002 && b0 <= 0.002 && b1 <= 0.002) return
    this.#pushVertex(a, colOuter, a0, u0, vOuter)
    this.#pushVertex(b, colInner, b0, u0, vInner)
    this.#pushVertex(c, colInner, b1, u1, vInner)
    this.#pushVertex(a, colOuter, a0, u0, vOuter)
    this.#pushVertex(c, colInner, b1, u1, vInner)
    this.#pushVertex(d, colOuter, a1, u1, vOuter)
  }

  #transformLandmark(arr, mat, out) {
    const e = mat.elements
    const x = arr[0], y = arr[1], z = arr[2]
    return out.set(
      e[0] * x + e[4] * y + e[8] * z + e[12],
      e[1] * x + e[5] * y + e[9] * z + e[13],
      e[2] * x + e[6] * y + e[10] * z + e[14],
    )
  }

  #matrixScale(mat) {
    const e = mat.elements
    return Math.max(1e-5, Math.hypot(e[0], e[1], e[2]))
  }

  #sampleSwingWindow(sampler, win, seconds, globalOpacity) {
    if (seconds < win.start + 0.005 || seconds > win.end + win.fade + 0.16) return
    const hand = this.hands[win.hand]
    if (!hand) return
    const {spec, palette, bone} = hand
    const rigWorld = this.rig.matrixWorld

    // 1. Reconstruct curved world-space crescent arc & thin bright rim
    if (seconds <= win.end + win.fade) {
      const headTime = Math.min(seconds, win.end + win.fade * 0.52)
      const shrink = seconds <= win.end ? 1 : Math.max(0.16, 1 - 0.8 * ((seconds - win.end) / win.fade))
      const tailTime = Math.max(win.start, headTime - win.lookback * 1.12 * shrink)
      const span = headTime - tailTime
      if (span >= 0.004) {
        const enter = smooth(win.start, win.start + 0.025, seconds)
        const after = seconds <= win.end ? 1 : 1 - smooth(win.end, win.end + win.fade, seconds)
        const envelope = enter * after * globalOpacity
        if (envelope > 0.004) {
          let validCount = 0
          for (let i = 0; i <= SLICE_STEPS; i++) {
            const tau = headTime - span * (i / SLICE_STEPS)
            const s = this.#slices[i]
            s.tau = tau
            s.valid = sampler.evaluate(win.hand, tau, rigWorld, bone, this.#boneMat)
            if (!s.valid) continue
            validCount++
            s.scale = this.#matrixScale(this.#boneMat)
            this.#transformLandmark(spec.grip, this.#boneMat, s.grip)
            for (const wingKey of ['front', 'rear']) {
              const wSpec = spec[wingKey]
              const wOut = s[wingKey]
              this.#transformLandmark(wSpec.tip, this.#boneMat, wOut.tip)
              this.#transformLandmark(wSpec.mid, this.#boneMat, wOut.mid)
              this.#transformLandmark(wSpec.root, this.#boneMat, wOut.root)
              bezierPoint(wOut.bevel, wOut.tip, wOut.mid, wOut.root, 0.14)
              bezierPoint(wOut.belly, wOut.tip, wOut.mid, wOut.root, 0.48)
            }
          }
          if (validCount >= 2) {
            // Compute scale-invariant cutting speeds (source units / sec) and 3D slash-plane normals
            for (let i = 0; i <= SLICE_STEPS; i++) {
              const cur = this.#slices[i]
              if (!cur.valid) continue
              const prev = i > 0 && this.#slices[i - 1].valid ? this.#slices[i - 1] : cur
              const next = i < SLICE_STEPS && this.#slices[i + 1].valid ? this.#slices[i + 1] : cur
              const dt = Math.max(1e-4, Math.abs(prev.tau - next.tau))
              for (const wingKey of ['front', 'rear']) {
                const wc = cur[wingKey]
                this.#tan.subVectors(prev[wingKey].tip, next[wingKey].tip)
                const dist = this.#tan.length()
                wc.speed = dist / (dt * cur.scale)
                this.#rad.subVectors(wc.tip, cur.grip)
                this.#norm.crossVectors(this.#tan, this.#rad)
                if (this.#norm.lengthSq() > 1e-10) this.#norm.normalize()
                else this.#norm.set(0, 1, 0)
                wc.fin.copy(this.#norm)
              }
            }

            for (const [wingKey, baseWeight] of [['front', win.frontWeight], ['rear', win.rearWeight]]) {
              if (baseWeight <= 0.01) continue
              this.#emitWingRibbon(wingKey, baseWeight * envelope, palette)
            }
          }
        }
      }
    }

    // 2. Deterministic clip-time-seeded cyan-emerald motes (restrained, zero ghosting)
    this.#emitDeterministicMotes(sampler, win, hand, seconds, globalOpacity)
  }

  #emitWingRibbon(wingKey, weight, palette) {
    for (let i = 0; i < SLICE_STEPS; i++) {
      const s0 = this.#slices[i], s1 = this.#slices[i + 1]
      if (!s0.valid || !s1.valid) continue
      const w0 = s0[wingKey], w1 = s1[wingKey]
      const g0 = smooth(260, 735, w0.speed) * weight
      const g1 = smooth(260, 735, w1.speed) * weight
      if (g0 <= 0.004 && g1 <= 0.004) continue

      const u0 = i / SLICE_STEPS
      const u1 = (i + 1) / SLICE_STEPS

      // Outer cutting bevel strip (tip -> bevel): bright jade core into bandMid
      this.#pushQuad(
        w0.tip, w0.bevel, w1.bevel, w1.tip,
        palette.rimCore, palette.bandMid,
        0.88 * g0, 0.88 * g1, 0.67 * g0, 0.67 * g1,
        u0, u1, V_RIBBON_TOP, V_RIBBON_MID,
      )
      // Mid crescent band (bevel -> belly): translucent sheared fel-jade body
      this.#pushQuad(
        w0.bevel, w0.belly, w1.belly, w1.bevel,
        palette.bandMid, palette.bandDeep,
        0.67 * g0, 0.67 * g1, 0.32 * g0, 0.32 * g1,
        u0, u1, V_RIBBON_MID, 0.34,
      )
      // Inner crescent web to real blade root (belly -> root, leaving grip open & dark)
      this.#pushQuad(
        w0.belly, w0.root, w1.root, w1.belly,
        palette.bandDeep, palette.bandMid,
        0.32 * g0, 0.32 * g1, 0.19 * g0, 0.19 * g1,
        u0, u1, 0.34, V_RIBBON_BOT,
      )

      // Hair-thin bright rim along outer cutting arc + orthogonal 3D edge-on fin
      const rim0 = g0 * Math.pow(1 - u0, 0.55)
      const rim1 = g1 * Math.pow(1 - u1, 0.55)
      this.#vA.lerpVectors(w0.tip, w0.bevel, 0.40)
      this.#vB.lerpVectors(w1.tip, w1.bevel, 0.40)
      this.#pushQuad(
        w0.tip, this.#vA, this.#vB, w1.tip,
        palette.rimHot, palette.rimCore,
        0.9 * rim0, 0.9 * rim1, 0.35 * rim0, 0.35 * rim1,
        u0, u1, V_RIBBON_TOP, V_RIBBON_RIM,
      )

      // Feathered orthogonal 3D fin (+/- 0.86 source units = ~3.4 cm in showcase)
      // peaks dead-center on the tip arc and fades to 0 at both outer edges so
      // vertical edge-on cleaves stay razor-sharp without rectangular cutoffs.
      const finW0 = 0.86 * s0.scale * (1 - 0.45 * u0)
      const finW1 = 0.86 * s1.scale * (1 - 0.45 * u1)
      for (const sign of [1, -1]) {
        this.#vA.copy(w0.tip).addScaledVector(w0.fin, sign * finW0)
        this.#vB.copy(w1.tip).addScaledVector(w1.fin, sign * finW1)
        this.#pushQuad(
          w0.tip, this.#vA, this.#vB, w1.tip,
          palette.rimHot, palette.rimCore,
          0.76 * rim0, 0.76 * rim1, 0, 0,
          u0, u1, V_RIBBON_TOP, V_RIBBON_RIM,
        )
      }
    }

    // Leading-edge razor glint clinging to the physical crescent cutting edge only at high speed
    const head = this.#slices[0]
    const tail1 = this.#slices[1]
    if (head.valid && tail1?.valid) {
      const wh = head[wingKey], wt = tail1[wingKey]
      const glint = smooth(580, 1180, wh.speed) * weight
      if (glint > 0.02) {
        this.#tan.subVectors(wt.tip, wh.tip)
        if (this.#tan.lengthSq() > 1e-10) {
          this.#tan.normalize()
          const wake = 0.75 * head.scale
          const segs = 6
          for (let k = 0; k < segs; k++) {
            const t0 = k / segs, t1 = (k + 1) / segs
            bezierPoint(this.#vA, wh.tip, wh.mid, wh.root, t0 * 0.86)
            bezierPoint(this.#vD, wh.tip, wh.mid, wh.root, t1 * 0.86)
            this.#vB.copy(this.#vA).addScaledVector(this.#tan, wake * (1 - 0.45 * t0))
            this.#vC.copy(this.#vD).addScaledVector(this.#tan, wake * (1 - 0.45 * t1))
            const f0 = glint * (1 - 0.65 * t0), f1 = glint * (1 - 0.65 * t1)
            this.#pushQuad(
              this.#vA, this.#vB, this.#vC, this.#vD,
              palette.rimHot, palette.rimCore,
              0.82 * f0, 0.82 * f1, 0, 0,
              0.04, 0.22, V_RIBBON_TOP, V_RIBBON_RIM,
            )
          }
        }
      }
    }
  }

  #emitDeterministicMotes(sampler, win, hand, seconds, globalOpacity) {
    const count = win.motes ?? 0
    if (count <= 0 || globalOpacity <= 0.01) return
    const {spec, palette, bone} = hand
    const rigWorld = this.rig.matrixWorld
    const span = win.end - win.start
    if (span <= 0.02) return

    for (let k = 0; k < count; k++) {
      const seed = win.seed + k * 19.37
      const jitter = (hash(seed) - 0.5) * 0.014
      const tBorn = Math.max(win.start + 0.01, Math.min(win.end - 0.008,
        win.start + span * ((k + 0.45) / count) + jitter))
      const life = 0.11 + 0.05 * hash(seed + 7.1)
      const age = seconds - tBorn
      if (age < 0 || age > life) continue

      const dtProbe = 0.008
      if (!sampler.evaluate(win.hand, tBorn, rigWorld, bone, this.#boneMat)) continue
      if (!sampler.evaluate(win.hand, Math.max(0, tBorn - dtProbe), rigWorld, bone, this.#boneMatPrev)) continue

      const scale = this.#matrixScale(this.#boneMat)
      this.#transformLandmark(spec.grip, this.#boneMat, this.#moteGrip)

      // Pick the faster active wing at tBorn
      let bestWing = null, bestScore = 0
      for (const [wingKey, wWeight] of [['front', win.frontWeight], ['rear', win.rearWeight]]) {
        if (wWeight <= 0.05) continue
        this.#transformLandmark(spec[wingKey].tip, this.#boneMat, this.#moteTip)
        this.#transformLandmark(spec[wingKey].tip, this.#boneMatPrev, this.#motePrevTip)
        const spd = this.#moteTip.distanceTo(this.#motePrevTip) / (dtProbe * scale)
        const score = spd * wWeight
        if (score > bestScore) {
          bestScore = score
          bestWing = wingKey
        }
      }
      if (!bestWing || bestScore < 500) continue

      const wSpec = spec[bestWing]
      this.#transformLandmark(wSpec.tip, this.#boneMat, this.#moteTip)
      this.#transformLandmark(wSpec.mid, this.#boneMat, this.#moteMid)
      this.#transformLandmark(wSpec.root, this.#boneMat, this.#moteRoot)
      this.#transformLandmark(wSpec.tip, this.#boneMatPrev, this.#motePrevTip)

      const edgeT = 0.02 + 0.22 * hash(seed + 13.7)
      const p0 = bezierPoint(this.#vA, this.#moteTip, this.#moteMid, this.#moteRoot, edgeT)

      this.#tan.subVectors(this.#moteTip, this.#motePrevTip)
      if (this.#tan.lengthSq() < 1e-10) continue
      this.#tan.normalize()

      this.#rad.subVectors(p0, this.#moteGrip)
      if (this.#rad.lengthSq() < 1e-10) this.#rad.set(0, 1, 0)
      else this.#rad.normalize()

      this.#norm.crossVectors(this.#tan, this.#rad)
      if (this.#norm.lengthSq() < 1e-10) this.#norm.set(0, 1, 0)
      else this.#norm.normalize()

      // Short, restrained outward & tangential shear wake (max ~3.2 source units = ~13 cm)
      const u = age / life
      const drift = age * (1 - 0.42 * u) * scale
      const outThrow = 11 + 11 * hash(seed + 23.3)
      const tanCarry = 13 + 12 * hash(seed + 31.9)
      const curl = (hash(seed + 41.1) - 0.5) * 9
      p0.addScaledVector(this.#rad, outThrow * drift)
        .addScaledVector(this.#tan, tanCarry * drift)
        .addScaledVector(this.#norm, curl * drift)

      const fade = smooth(0, 0.14, u) * Math.pow(1 - u, 1.85) * smooth(500, 1050, bestScore) * globalOpacity
      if (fade <= 0.015) continue

      const halfLen = (0.90 + 0.77 * hash(seed + 53.5)) * scale * (1 - 0.28 * u)
      const halfWid = (0.31 + 0.24 * hash(seed + 61.7)) * scale * (1 - 0.38 * u)

      // Axis of shard aligned with local wake velocity
      this.#side.copy(this.#tan).multiplyScalar(0.72).addScaledVector(this.#rad, 0.52).normalize()
      this.#col.copy(palette.moteHot).lerp(palette.moteTint, u * 0.78)

      // Two crossed orthogonal 3D diamond micro-quads so the glint reads from any camera angle
      for (const perp of [this.#norm, this.#rad]) {
        this.#vB.copy(p0).addScaledVector(this.#side, -halfLen).addScaledVector(perp, -halfWid)
        this.#vC.copy(p0).addScaledVector(this.#side, -halfLen).addScaledVector(perp, halfWid)
        this.#vD.copy(p0).addScaledVector(this.#side, halfLen).addScaledVector(perp, halfWid)
        const vE = this.#motePrevTip.copy(p0).addScaledVector(this.#side, halfLen).addScaledVector(perp, -halfWid)
        this.#pushQuad(
          this.#vB, this.#vC, this.#vD, vE,
          this.#col, this.#col,
          fade * 0.86, fade * 0.86, fade * 0.86, fade * 0.86,
          0, 1, V_MOTE_TOP, V_MOTE_BOT,
        )
      }
    }
  }

  sample(clip, seconds, options = true) {
    if (this.disposed) return 0
    const opts = typeof options === 'boolean' ? {enabled: options} : (options ?? {})
    const enabled = opts.enabled ?? true
    const opacity = opts.opacity ?? 1
    if (!enabled || opacity <= 0.005 || !clip || !Number.isFinite(seconds)) {
      this.clear()
      return 0
    }
    const profile = resolveGlaiveProfile(clip, opts)
    if (!profile || !profile.windows.length) {
      this.clear()
      return 0
    }

    this.rig.updateWorldMatrix(true, false)
    const parent = this.mesh.parent
    if (parent) {
      parent.updateWorldMatrix(true, false)
      this.#toLocal.copy(parent.matrixWorld).invert()
      this.#hasParentTransform = true
    } else {
      this.#hasParentTransform = false
    }

    this.vertexCount = 0
    const sampler = this.#samplerFor(clip)
    const dur = Math.max(1e-4, clip.duration || sampler.duration)
    const clampedSeconds = Math.max(0, Math.min(dur, seconds))
    for (const win of profile.windows) {
      this.#sampleSwingWindow(sampler, win, clampedSeconds, opacity)
    }

    if (!this.vertexCount) {
      this.clear()
      return 0
    }

    this.geometry.setDrawRange(0, this.vertexCount)
    for (const attr of [this.posAttr, this.colAttr, this.uvAttr]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, this.vertexCount * attr.itemSize)
      attr.needsUpdate = true
    }
    this.mesh.visible = true
    return this.vertexCount
  }

  // Direct one-line adapter for Wc3Body in src/presentation/models/wc3/field.mjs.
  updateBody(body, visible = true) {
    if (this.disposed) return 0
    if (
      !visible || !body || body.dead || body.disposed ||
      body.action !== 'attack' || !body.active || !body.anim ||
      body.root?.visible === false || body.rig?.visible === false
    ) {
      this.clear()
      return 0
    }
    const opacity = body.phase === 'cloaked' ? 0.34 : 1
    return this.sample(body.active, body.anim.time, {enabled: true, classic: false, opacity})
  }

  clear() {
    this.vertexCount = 0
    this.geometry.setDrawRange(0, 0)
    this.mesh.visible = false
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.clear()
    this.mesh.removeFromParent()
    this.geometry.dispose()
    releaseSharedMaterial()
  }
}
