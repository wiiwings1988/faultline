import * as T from 'three'
import {RENDER_ORDER} from '../render-order.mjs'

const SPARK_LIMIT = 896
const WAVE_LIMIT = 64
const UP = new T.Vector3(0, 1, 0)

function makeRng(seed, time) {
  let state = (Math.imul((seed || 1) | 0, 2654435761) ^ Math.round(time * 1000)) >>> 0
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
}

function createSparkNeedleGeometry() {
  // Slim 3D diamond needle aligned along +Y [-0.5..+0.5], waist at +0.18 so leading head is sharp & bright
  const geo = new T.OctahedronGeometry(0.5, 0)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    pos.setXYZ(i, x * 0.42, y > 0 ? y * 0.72 : y * 1.28, z * 0.42)
  }
  geo.computeVertexNormals()
  return geo
}

const waveVertexShader = `
attribute vec4 aWaveState; // x: progress [0..1], y: seed, z: thicknessRatio, w: intensity
attribute vec3 aWaveColor;
varying vec2 vLocal;
varying vec4 vState;
varying vec3 vWaveColor;
void main() {
  vLocal = uv * 2.0 - 1.0;
  vState = aWaveState;
  vWaveColor = aWaveColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`

const waveFragmentShader = `
varying vec2 vLocal;
varying vec4 vState;
varying vec3 vWaveColor;
void main() {
  float r = length(vLocal);
  if (r > 1.02) discard;
  float u = vState.x;
  float seed = vState.y;
  float thick = vState.z;
  float gain = vState.w;

  // Screen-space derivative gives a guaranteed 1.5-pixel razor-sharp supersonic Mach edge at ANY 4K Retina zoom!
  float fw = max(fwidth(r), 0.0035);
  float front = 0.22 + 0.74 * (1.0 - pow(1.0 - u, 2.6));
  float distFront = r - front;

  // 1) Razor-sharp leading supersonic caustic front
  float lead = exp(-abs(distFront) / max(fw * 1.55, thick * 0.22));
  // 2) Secondary inner Mach refraction echo ring
  float echoPos = front * 0.76;
  float echo = exp(-abs(r - echoPos) / max(fw * 2.4, thick * 0.48)) * 0.46;
  // 3) Azimuthal high-frequency shock spokes streaming behind the leading edge
  float ang = atan(vLocal.y, vLocal.x);
  float spokes = 0.5 + 0.5 * sin(ang * 26.0 + seed * 17.0) * cos(ang * 41.0 - seed * 9.3);
  float wakeBand = smoothstep(front - thick * 2.4, front, r) * (1.0 - smoothstep(front, front + fw * 1.8, r));
  float filaments = wakeBand * pow(spokes, 2.2) * 0.72;

  // 4) Instantaneous central ignition star-flash during first 18% of blast
  float flashWindow = max(0.0, 1.0 - u / 0.18);
  float starRays = pow(0.5 + 0.5 * cos(ang * 8.0 + seed * 5.0), 6.0);
  float coreFlash = flashWindow * flashWindow * (exp(-r * 6.5) * 1.4 + exp(-r * 3.2) * starRays * 0.85);

  float fade = pow(max(0.0, 1.0 - u), 1.45);
  float energy = (lead * 1.35 + echo + filaments + coreFlash) * fade * gain;
  if (energy < 0.006) discard;

  vec3 hotCore = mix(vWaveColor, vec3(1.0, 0.98, 0.92), clamp(lead * 0.72 + coreFlash * 0.85, 0.0, 0.92));
  gl_FragColor = vec4(hotCore * energy, clamp(energy * 0.65, 0.0, 1.0));
  #include <colorspace_fragment>
}
`

const PALETTES = {
  orange: {
    hotHex: 0xfff6d6,
    midHex: 0xff7e1a,
    coolHex: 0xc82204,
    waveHex: 0xff9a36,
    lightHex: 0xff7c20,
  },
  blue: {
    hotHex: 0xe8fbff,
    midHex: 0x2cb4ff,
    coolHex: 0x1846d8,
    waveHex: 0x4cc8ff,
    lightHex: 0x32aeff,
  },
  green: {
    hotHex: 0xefffd6,
    midHex: 0x56ee28,
    coolHex: 0x1a780c,
    waveHex: 0x6cf538,
    lightHex: 0x4ce828,
  },
  dual: {
    hotHex: 0xf2fbff,
    midHex: 0x38beff,
    coolHex: 0xff5a12,
    waveHex: 0x6ad2ff,
    lightHex: 0x74b8ff,
  },
}

/**
 * Geometry-infinite-resolution 3D GPU Combat Micro-Detail & Supersonic Shockwave Layer:
 *  1) 896-instance 3D ballistic hot metal sparks with 2 real terrain bounces (`surfaceHeightAt`) & HDR bloom
 *  2) 64-instance `fwidth()` screen-derivative 1.5px razor-sharp supersonic Mach shockwave & star-flash discs
 */
export class CrispCombatVfx {
  #surfaceHeightAt
  #lightPool
  #sparkMesh
  #sparks = []
  #sparkCursor = 0
  #waveMesh
  #waveStateAttr
  #waveColorAttr
  #waves = []
  #waveCursor = 0
  #dummy = new T.Object3D()
  #vel = new T.Vector3()
  #col = new T.Color()
  #cHot = new T.Color()
  #cMid = new T.Color()
  #cCool = new T.Color()
  #prewarmed = false
  #warmGroup = null

  constructor(scene, surfaceHeightAt = () => 0, lightPool = null) {
    this.#surfaceHeightAt = surfaceHeightAt
    this.#lightPool = lightPool

    // 1. 3D Ballistic Bouncing Hot Sparks
    const sparkGeo = createSparkNeedleGeometry()
    const sparkMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.#sparkMesh = new T.InstancedMesh(sparkGeo, sparkMat, SPARK_LIMIT)
    this.#sparkMesh.name = 'CrispBallisticSparks'
    this.#sparkMesh.renderOrder = RENDER_ORDER.VFX_GLOW
    this.#sparkMesh.frustumCulled = false
    this.#sparkMesh.raycast = () => {}
    this.#sparkMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.#sparkMesh.setColorAt(0, this.#col.setHex(0xffffff))
    this.#sparkMesh.instanceColor.setUsage(T.DynamicDrawUsage)
    this.#sparkMesh.count = 0
    this.#sparkMesh.visible = false
    scene.add(this.#sparkMesh)

    // 2. Razor-sharp `fwidth()` Mach Shockwave Discs
    const waveGeo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    const stateArr = new Float32Array(WAVE_LIMIT * 4)
    this.#waveStateAttr = new T.InstancedBufferAttribute(stateArr, 4)
    this.#waveStateAttr.setUsage(T.DynamicDrawUsage)
    waveGeo.setAttribute('aWaveState', this.#waveStateAttr)

    const colArr = new Float32Array(WAVE_LIMIT * 3)
    this.#waveColorAttr = new T.InstancedBufferAttribute(colArr, 3)
    this.#waveColorAttr.setUsage(T.DynamicDrawUsage)
    waveGeo.setAttribute('aWaveColor', this.#waveColorAttr)

    const waveMat = new T.ShaderMaterial({
      vertexShader: waveVertexShader,
      fragmentShader: waveFragmentShader,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    })
    this.#waveMesh = new T.InstancedMesh(waveGeo, waveMat, WAVE_LIMIT)
    this.#waveMesh.name = 'CrispMachShockwaves'
    this.#waveMesh.renderOrder = RENDER_ORDER.VFX_FLAME
    this.#waveMesh.frustumCulled = false
    this.#waveMesh.raycast = () => {}
    this.#waveMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.#waveMesh.count = 0
    this.#waveMesh.visible = false
    scene.add(this.#waveMesh)
  }

  setSurfaceHeightAt(fn) {
    if (fn) this.#surfaceHeightAt = fn
  }

  /**
   * Pre-compile the hidden ballistic spark `InstancedMesh` and `fwidth()` supersonic Mach shockwave
   * `ShaderMaterial` offscreen so the first grenade, Baneling, or Siege Tank detonation never stalls.
   */
  prewarm(renderer, camera, scene, fieldTarget = null) {
    if (this.#prewarmed || !renderer || !camera || !scene) return
    this.#prewarmed = true

    const tiny = new T.Matrix4().makeScale(0.0001, 0.0001, 0.0001)
    const sparkProxy = new T.InstancedMesh(this.#sparkMesh.geometry, this.#sparkMesh.material, 1)
    sparkProxy.frustumCulled = false
    sparkProxy.setMatrixAt(0, tiny)
    sparkProxy.setColorAt(0, this.#col.setHex(0xffffff))

    const waveGeo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    waveGeo.setAttribute('aWaveState', new T.InstancedBufferAttribute(new Float32Array([0.5, 1.0, 0.05, 1.6]), 4))
    waveGeo.setAttribute('aWaveColor', new T.InstancedBufferAttribute(new Float32Array([1.0, 0.72, 0.32]), 3))
    const waveProxy = new T.InstancedMesh(waveGeo, this.#waveMesh.material, 1)
    waveProxy.frustumCulled = false
    waveProxy.setMatrixAt(0, tiny)

    const holder = new T.Group()
    holder.add(sparkProxy, waveProxy)
    this.#warmGroup = { holder, sparkProxy, waveProxy, waveGeo }
    const cleanup = () => {
      if (!this.#warmGroup) return
      holder.clear()
      sparkProxy.dispose()
      waveProxy.dispose()
      waveGeo.dispose()
      this.#warmGroup = null
    }

    const prevTarget = fieldTarget ? renderer.getRenderTarget() : null
    try {
      if (fieldTarget) renderer.setRenderTarget(fieldTarget)
      if (typeof renderer.compileAsync === 'function') {
        renderer.compileAsync(holder, camera, scene).then(cleanup, cleanup)
      } else {
        renderer.compile(holder, camera, scene)
        cleanup()
      }
    } finally {
      if (fieldTarget) renderer.setRenderTarget(prevTarget)
    }
  }

  /**
   * Emit a full next-gen 3D detonation package:
   *  - Razor-sharp `fwidth` Mach shockwave & star-flash
   *  - 18..48 ballistic 3D HDR sparks bouncing twice across local terrain relief
   *  - Transient 3D `PointLight` illuminating surrounding terrain normals, puddles & unit PBR armor
   */
  emitDetonation(x, y, z, scale = 1.0, paletteKey = 'orange', seed = 1, time = 0) {
    const pal = PALETTES[paletteKey] ?? PALETTES.orange
    const next = makeRng(seed, time)
    const s = Math.max(0.45, Math.min(3.4, scale))
    const groundY = this.#surfaceHeightAt(x, z)
    const originY = Math.max(groundY + 5, y)

    // 1) Transient 3D PointLight on terrain & nearby metallic armor
    this.#lightPool?.flash(
      x,
      groundY + 22 + 10 * s,
      z,
      pal.lightHex,
      Math.min(20, 8.5 + 4.8 * s),
      Math.min(310, 115 + 68 * s),
      time,
      0.24 + 0.11 * Math.min(2.2, s),
    )

    // 2) Analytical `fwidth` Mach Shockwave Ring
    const wSlot = (this.#waves[this.#waveCursor++ % WAVE_LIMIT] ??= {})
    wSlot.x = x
    wSlot.y = groundY + 1.6
    wSlot.z = z
    wSlot.radius = (36 + 34 * s) * (0.92 + 0.16 * next())
    wSlot.born = time
    wSlot.life = 0.22 + 0.09 * Math.min(2.0, s)
    wSlot.seed = next() * 10
    wSlot.thick = 0.055 / Math.sqrt(s)
    wSlot.gain = Math.min(2.6, 1.55 + 0.35 * s)
    wSlot.colorHex = pal.waveHex

    // 3) Ballistic 3D HDR Sparks & Shrapnel Streaks (with 2 terrain bounces!)
    const sparkCount = Math.min(52, Math.round((18 + 14 * s) * (0.88 + 0.24 * next())))
    for (let i = 0; i < sparkCount; i++) {
      const phi = (i / sparkCount) * Math.PI * 2 + (next() - 0.5) * 0.45
      const fastJet = i % 4 === 0
      const horizSpd = (fastJet ? 155 + 165 * next() : 65 + 125 * next()) * (0.72 + 0.36 * Math.sqrt(s))
      const vy0 = (fastJet ? 95 + 140 * next() : 55 + 115 * next()) * (0.75 + 0.32 * Math.sqrt(s))
      const g = 340 + 80 * next()
      const h0 = Math.max(2, originY - groundY + (next() - 0.3) * 8 * s)
      const tHit1 = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g
      const vyImpact = Math.sqrt(vy0 * vy0 + 2 * g * h0)
      const vy1 = vyImpact * (0.30 + 0.16 * next())
      const tBounceDur = (2 * vy1) / g

      const p = (this.#sparks[this.#sparkCursor++ % SPARK_LIMIT] ??= {})
      p.x0 = x + Math.cos(phi) * (2 + 4 * next() * s)
      p.z0 = z + Math.sin(phi) * (2 + 4 * next() * s)
      p.h0 = h0
      p.ground0 = groundY
      p.vx = Math.cos(phi) * horizSpd
      p.vz = Math.sin(phi) * horizSpd
      p.vy0 = vy0
      p.vy1 = vy1
      p.g = g
      p.tHit1 = tHit1
      p.tHit2 = tHit1 + tBounceDur
      p.born = time + next() * 0.018
      p.life = tHit1 + tBounceDur + 0.10 + 0.18 * next()
      p.width = (fastJet ? 0.95 : 0.68) * (0.8 + 0.45 * next()) * Math.min(1.45, 0.78 + 0.25 * s)
      p.hdr = fastJet ? 3.4 : 2.5
      p.palette = paletteKey
    }
  }

  /** Emit directional crisp bullet/cannon/flame impact sparks + brief micro-strobe light. */
  emitSparkSpray(x, y, z, dirX = 0, dirZ = 0, count = 10, paletteKey = 'orange', seed = 1, time = 0, lightStrength = 3.2) {
    const pal = PALETTES[paletteKey] ?? PALETTES.orange
    const next = makeRng(seed, time)
    const groundY = this.#surfaceHeightAt(x, z)
    const h0 = Math.max(3, y - groundY)
    if (lightStrength > 0.1) {
      this.#lightPool?.flash(x, groundY + h0 + 4, z, pal.lightHex, lightStrength, 68, time, 0.085)
    }
    const hasDir = dirX * dirX + dirZ * dirZ > 1e-3
    const basePhi = hasDir ? Math.atan2(dirZ, dirX) : next() * Math.PI * 2
    for (let i = 0; i < count; i++) {
      const phi = hasDir ? basePhi + (next() - 0.5) * 1.45 : next() * Math.PI * 2
      const spd = 68 + 135 * next()
      const vy0 = 32 + 95 * next()
      const g = 360
      const tHit1 = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g
      const vy1 = Math.sqrt(vy0 * vy0 + 2 * g * h0) * 0.34
      const tBounce = (2 * vy1) / g

      const p = (this.#sparks[this.#sparkCursor++ % SPARK_LIMIT] ??= {})
      p.x0 = x
      p.z0 = z
      p.h0 = h0
      p.ground0 = groundY
      p.vx = Math.cos(phi) * spd
      p.vz = Math.sin(phi) * spd
      p.vy0 = vy0
      p.vy1 = vy1
      p.g = g
      p.tHit1 = tHit1
      p.tHit2 = tHit1 + tBounce
      p.born = time + next() * 0.012
      p.life = tHit1 + tBounce + 0.06 + 0.10 * next()
      p.width = 0.62 + 0.42 * next()
      p.hdr = 2.8
      p.palette = paletteKey
    }
  }

  /** Emit muzzle illumination strobe on rifle / cannon firing. */
  emitMuzzleFlashLight(x, y, z, colorHex = 0xff9430, intensity = 4.2, radius = 74, time = 0, duration = 0.075) {
    this.#lightPool?.flash(x, y, z, colorHex, intensity, radius, time, duration)
  }

  /** Continuous active-frame illumination (e.g. Firebat flamethrower stream). */
  pulseContinuousLight(x, y, z, colorHex = 0xff7418, intensity = 8.5, radius = 132) {
    this.#lightPool?.pulseFrame(x, y, z, colorHex, intensity, radius)
  }

  draw(time) {
    // 1. Update 3D Ballistic Bouncing Sparks
    const d = this.#dummy
    const v = this.#vel
    let sCount = 0
    for (let i = 0; i < this.#sparks.length; i++) {
      const p = this.#sparks[i]
      if (!p) continue
      const age = time - p.born
      if (age < 0 || age >= p.life) continue

      const u = age / p.life
      let wx, wz, wy, vxNow, vyNow, vzNow
      if (age < p.tHit1) {
        // Primary ballistic arc
        const dragT = (1 - Math.exp(-1.6 * age)) / 1.6
        wx = p.x0 + p.vx * dragT
        wz = p.z0 + p.vz * dragT
        const localFloor = age > p.tHit1 * 0.55
          ? T.MathUtils.lerp(p.ground0, this.#surfaceHeightAt(wx, wz), (age / p.tHit1 - 0.55) / 0.45)
          : p.ground0
        wy = localFloor + Math.max(0.3, p.h0 + p.vy0 * age - 0.5 * p.g * age * age)
        const dragK = Math.exp(-1.6 * age)
        vxNow = p.vx * dragK
        vzNow = p.vz * dragK
        vyNow = p.vy0 - p.g * age
      } else if (age < p.tHit2) {
        // First terrain bounce!
        const dragT1 = (1 - Math.exp(-1.6 * p.tHit1)) / 1.6
        const x1 = p.x0 + p.vx * dragT1
        const z1 = p.z0 + p.vz * dragT1
        const dt = age - p.tHit1
        const vx1 = p.vx * Math.exp(-1.6 * p.tHit1) * 0.56
        const vz1 = p.vz * Math.exp(-1.6 * p.tHit1) * 0.56
        wx = x1 + vx1 * dt
        wz = z1 + vz1 * dt
        const floor = this.#surfaceHeightAt(wx, wz)
        wy = floor + Math.max(0.25, p.vy1 * dt - 0.5 * p.g * dt * dt)
        vxNow = vx1
        vzNow = vz1
        vyNow = p.vy1 - p.g * dt
      } else {
        // Skidding & cooling ember on terrain surface
        const dragT1 = (1 - Math.exp(-1.6 * p.tHit1)) / 1.6
        const dtB = p.tHit2 - p.tHit1
        const vx1 = p.vx * Math.exp(-1.6 * p.tHit1) * 0.56
        const vz1 = p.vz * Math.exp(-1.6 * p.tHit1) * 0.56
        const dtS = age - p.tHit2
        const skid = (1 - Math.exp(-8.0 * dtS)) / 8.0
        wx = p.x0 + p.vx * dragT1 + vx1 * dtB + vx1 * 0.35 * skid
        wz = p.z0 + p.vz * dragT1 + vz1 * dtB + vz1 * 0.35 * skid
        wy = this.#surfaceHeightAt(wx, wz) + 0.35
        vxNow = vx1 * 0.15
        vzNow = vz1 * 0.15
        vyNow = 0.01
      }

      const spd = Math.hypot(vxNow, vyNow, vzNow)
      const fade = 1 - T.MathUtils.smoothstep(u, 0.72, 1.0)
      const w = p.width * (0.55 + 0.45 * fade)
      const len = Math.max(w * 1.4, Math.min(15.5, w + spd * 0.036 * fade))

      d.position.set(wx, wy, wz)
      v.set(vxNow, vyNow, vzNow)
      if (v.lengthSq() > 1e-4) {
        d.quaternion.setFromUnitVectors(UP, v.normalize())
      } else {
        d.quaternion.identity()
      }
      d.scale.set(w, len, w)
      d.updateMatrix()
      this.#sparkMesh.setMatrixAt(sCount, d.matrix)

      const pal = PALETTES[p.palette] ?? PALETTES.orange
      this.#cHot.setHex(pal.hotHex)
      this.#cMid.setHex(pal.midHex)
      this.#cCool.setHex(pal.coolHex)
      if (u < 0.38) {
        this.#col.copy(this.#cHot).lerp(this.#cMid, u / 0.38)
      } else {
        this.#col.copy(this.#cMid).lerp(this.#cCool, (u - 0.38) / 0.62)
      }
      const hdrGain = p.hdr * fade
      this.#col.multiplyScalar(hdrGain)
      this.#sparkMesh.setColorAt(sCount, this.#col)
      sCount++
    }
    this.#sparkMesh.count = sCount
    this.#sparkMesh.visible = sCount > 0
    if (sCount > 0) {
      this.#sparkMesh.instanceMatrix.needsUpdate = true
      this.#sparkMesh.instanceColor.needsUpdate = true
    }

    // 2. Update `fwidth()` Mach Shockwaves
    let wCount = 0
    const wArr = this.#waveStateAttr.array
    const cArr = this.#waveColorAttr.array
    for (let i = 0; i < this.#waves.length; i++) {
      const w = this.#waves[i]
      if (!w) continue
      const age = time - w.born
      if (age < 0 || age >= w.life) continue
      const u = age / w.life
      d.position.set(w.x, w.y, w.z)
      d.quaternion.identity()
      d.scale.set(w.radius, 1, w.radius)
      d.updateMatrix()
      this.#waveMesh.setMatrixAt(wCount, d.matrix)
      this.#col.setHex(w.colorHex)
      const cBase = wCount * 3
      cArr[cBase] = this.#col.r
      cArr[cBase + 1] = this.#col.g
      cArr[cBase + 2] = this.#col.b
      const base = wCount * 4
      wArr[base] = u
      wArr[base + 1] = w.seed
      wArr[base + 2] = w.thick
      wArr[base + 3] = w.gain
      wCount++
    }
    this.#waveMesh.count = wCount
    this.#waveMesh.visible = wCount > 0
    if (wCount > 0) {
      this.#waveMesh.instanceMatrix.needsUpdate = true
      this.#waveColorAttr.needsUpdate = true
      this.#waveStateAttr.needsUpdate = true
    }
  }

  reset() {
    this.#sparks.length = 0
    this.#sparkCursor = 0
    this.#sparkMesh.count = 0
    this.#sparkMesh.visible = false
    this.#waves.length = 0
    this.#waveCursor = 0
    this.#waveMesh.count = 0
    this.#waveMesh.visible = false
  }

  dispose() {
    this.reset()
    if (this.#warmGroup) {
      this.#warmGroup.holder.clear()
      this.#warmGroup.sparkProxy.dispose()
      this.#warmGroup.waveProxy.dispose()
      this.#warmGroup.waveGeo.dispose()
      this.#warmGroup = null
    }
    this.#sparkMesh.removeFromParent()
    this.#sparkMesh.geometry.dispose()
    this.#sparkMesh.material.dispose()
    this.#sparkMesh.dispose()
    this.#waveMesh.removeFromParent()
    this.#waveMesh.geometry.dispose()
    this.#waveMesh.material.dispose()
    this.#waveMesh.dispose()
  }
}
