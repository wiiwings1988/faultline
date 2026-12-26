import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture, texture3D, varying, positionWorld, screenUV, screenCoordinate,
  float, vec2, vec3, vec4,
  mix, smoothstep, clamp, step, abs, sin, fract, mod, pow, exp, min, max, dot, normalize,
  If, Loop, Break, Continue, Discard, select, getViewPosition,
} from 'three/tsl'
import {createWindTsl} from './wind-shader.mjs'

function noiseTexture() {
  const n = 32, data = new Uint8Array(n * n * n)
  let seed = 73113
  for (let i = 0; i < data.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    data[i] = (seed >>> 24)
  }
  const map = new T.Data3DTexture(data, n, n, n)
  map.format = T.RedFormat
  map.wrapS = map.wrapT = map.wrapR = T.RepeatWrapping
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

function makeDummyBlack() {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, T.RGBAFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

export class SandVolume {
  constructor(root, windUniforms, width, height) {
    this.#noiseTex = noiseTexture()
    this.#dummyDepth = new T.DepthTexture(1, 1, T.UnsignedIntType)
    this.#dummyRelief = makeDummyBlack()

    const u = {
      ...windUniforms,
      noiseMap: Object.assign(texture3D(this.#noiseTex), {mergeable: false}),
      sceneDepth: Object.assign(texture(this.#dummyDepth), {mergeable: false}),
      reliefMap: Object.assign(texture(this.#dummyRelief), {mergeable: false}),
      reliefSize: uniform(new T.Vector2()),
      inverseProjection: uniform(new T.Matrix4()),
      cameraWorld: uniform(new T.Matrix4()),
      viewport: uniform(new T.Vector2(1920, 1080)),
      extent: uniform(new T.Vector2(width, height)),
      rayDirection: uniform(new T.Vector3(0, -0.64, -0.76)),
      sunDirection: uniform(new T.Vector3(-0.4, 0.8, -0.3)),
      sunColor: uniform(new T.Color(1, 1, 1)),
      intensity: uniform(0.72),
      sandIntensity: uniform(0),
      snowIntensity: uniform(0),
      snowMode: uniform(0),
      hasDepth: uniform(0),
      maxSteps: uniform(8),
    }

    const {envTime, envTravel, envWind, envParticle} = createWindTsl(u)
    const vWorldEntry = varying(positionWorld, 'vSandEntry')

    const noiseAt = p => u.noiseMap.sample(p).level(0).x

    const out = Fn(() => {
      const dir = normalize(u.rayDirection)
      const origin = vWorldEntry
      const hasRelief = u.reliefSize.x.greaterThan(0.0)
      const lo = vec3(-120.0, select(hasRelief, float(-50.0), float(0.0)), -120.0)
      const hi = vec3(u.extent.x.add(120.0), select(hasRelief, float(650.0), float(440.0)), u.extent.y.add(120.0))
      const safe = vec3(
        select(dir.x.lessThan(0.0), float(-1.0), float(1.0)),
        select(dir.y.lessThan(0.0), float(-1.0), float(1.0)),
        select(dir.z.lessThan(0.0), float(-1.0), float(1.0)),
      ).mul(max(abs(dir), vec3(0.00001)))
      const ts = mix(lo, hi, step(vec3(0.0), dir)).sub(origin).div(safe)
      const stop = min(ts.x, min(ts.y, ts.z)).toVar()
      If(stop.lessThanEqual(0.0), () => { Discard() })

      If(u.hasDepth.greaterThan(0.5), () => {
        const dVal = float(u.sceneDepth.sample(screenUV))
        const viewPos = getViewPosition(screenUV, dVal, u.inverseProjection)
        const opaque = u.cameraWorld.mul(vec4(viewPos, 1.0)).xyz
        stop.assign(min(stop, dot(opaque.sub(origin), dir).sub(0.5)))
      })
      If(stop.lessThanEqual(0.0), () => { Discard() })

      // Hoist frame- and ray-invariant wind parameters outside the 12-step raymarch loop.
      const direction = envWind.xy
      const across = vec2(direction.y.negate(), direction.x)
      const travel = envTravel.mul(2.3)
      const span = max(u.extent.x, u.extent.y).add(900.0)
      const front = mod(travel.add(span.mul(0.5)), span).sub(span.mul(0.5))
      const snowGain = smoothstep(1.0, 2.3, envWind.z).mul(smoothstep(0.60, 0.98, u.snowIntensity))
      const sandGain = smoothstep(0.0, 0.18, u.sandIntensity)
      const midPt = origin.add(dir.mul(stop.mul(0.5)))
      const localShift = envParticle(envTime, midPt.xz, float(0.0), float(-10000.0), vec3(1.35, 1.35, 0.18)).xz
      const windAdvect = vec3(direction.x, 0.0, direction.y).mul(travel.mul(0.0024))
      const fineShift = vec3(0.12, envTime.mul(0.013), 0.07)
      const invReliefSpan = vec2(1.0).div(max(u.reliefSize.add(16.0), vec2(1.0)))

      const densityFast = Fn(([pIn, bedCached]) => {
        const p = pIn.toVar()
        If(hasRelief, () => { p.y.subAssign(bedCached) })
        const q = p.xz.sub(localShift)
        const relative = q.sub(u.extent.mul(0.5))
        const along = dot(relative, direction).toVar()
        const crosswind = dot(relative, across)
        If(hasRelief, () => {
          along.assign(mod(along.sub(travel).add(1360.0), 2720.0).sub(1360.0).add(front))
        })

        const sandOut = float(0.0).toVar()
        const snowOut = float(0.0).toVar()
        If(snowGain.greaterThan(0.001).and(p.y.greaterThanEqual(-140.0)).and(p.y.lessThanEqual(380.0)), () => {
          const a = along.sub(mod(travel, 1500.0)).add(750.0).add(sin(crosswind.mul(0.013)).mul(35.0)).div(155.0)
          const b = along.sub(mod(travel.mul(0.87).add(700.0), 1500.0)).add(750.0).add(sin(crosswind.mul(0.024)).mul(23.0)).div(185.0)
          const pyA = p.y.sub(42.0).div(43.0)
          const pyB = p.y.sub(135.0).div(57.0)
          const band = exp(a.mul(a).negate()).mul(exp(pyA.mul(pyA).negate()))
            .add(exp(b.mul(b).negate()).mul(exp(pyB.mul(pyB).negate())).mul(0.55))
          If(band.mul(snowGain).greaterThanEqual(0.0008), () => {
            const uvw = vec3(q.x.mul(0.0024), p.y.mul(0.007), q.y.mul(0.0024)).sub(windAdvect)
            const n = noiseAt(uvw)
            const fine = noiseAt(uvw.mul(2.7).add(fineShift))
            const curl = smoothstep(0.22, 0.70, n.mul(0.65).add(fine.mul(0.35)))
            snowOut.assign(max(0.0, band.mul(float(0.22).add(curl.mul(0.8))).mul(snowGain)))
          })
        })
        If(sandGain.greaterThan(0.001), () => {
          const hLim = float(155.0).add(u.sandIntensity.mul(190.0)).mul(float(1.0).add(sin(crosswind.mul(0.011).sub(front.mul(0.001))).mul(0.10)))
          If(p.y.greaterThan(0.0).and(p.y.lessThan(hLim.add(35.0))), () => {
            const wave = sin(crosswind.mul(0.008).add(front.mul(0.001))).mul(62.0)
              .add(sin(crosswind.mul(0.021).sub(front.mul(0.0008))).mul(30.0))
            const s = along.sub(front).sub(wave).sub(p.y.mul(0.22))
            const thickness = float(250.0).add(u.sandIntensity.mul(200.0)).add(sin(crosswind.mul(0.007).add(front.mul(0.0008))).mul(48.0))
            const wall = smoothstep(thickness.negate(), thickness.negate().add(130.0), s)
              .mul(float(1.0).sub(smoothstep(-15.0, 95.0, s)))
              .mul(float(1.0).sub(smoothstep(hLim.mul(0.62), hLim, p.y)))
            const dsC = s.sub(20.0).div(80.0)
            const dyC = p.y.sub(hLim.mul(0.76)).div(64.0)
            const crown = exp(dsC.mul(dsC).add(dyC.mul(dyC)).negate()).mul(0.6)
            const ground = exp(p.y.negate().div(22.0)).mul(float(0.22).add(sin(along.mul(0.023).sub(travel.mul(0.045)).add(crosswind.mul(0.007))).mul(0.18)))
            If(wall.add(crown).add(max(0.0, ground)).mul(sandGain).greaterThanEqual(0.0005), () => {
              const holes = sin(crosswind.mul(0.019).add(sin(crosswind.mul(0.006)).mul(1.2)).add(front.mul(0.002))).mul(0.5).add(0.5)
              const broken = float(1.0).sub(smoothstep(0.79, 0.97, holes).mul(0.75))
              const uvw = vec3(q.x.mul(0.0024), p.y.mul(0.007), q.y.mul(0.0024)).sub(windAdvect)
              const n = noiseAt(uvw)
              const fine = noiseAt(uvw.mul(2.7).add(fineShift))
              const curl = smoothstep(0.22, 0.70, n.mul(0.65).add(fine.mul(0.35)))
              const rho = wall.mul(0.77).add(crown).mul(broken).mul(float(0.20).add(curl.mul(0.95))).add(max(0.0, ground).mul(curl))
                .mul(smoothstep(0.0, 4.0, p.y)).mul(float(1.0).sub(smoothstep(hLim, hLim.add(35.0), p.y)))
              sandOut.assign(max(0.0, rho.mul(sandGain)))
            })
          })
        })
        return vec2(sandOut, snowOut)
      })

      // Fast shadow-step evaluator reusing the primary sample's relief height and a single
      // coarse 3D noise tap (avoids doubling 3D texture + relief fetches along the sun ray).
      const densityShadow = Fn(([pIn, bedCached]) => {
        const p = pIn.toVar()
        If(hasRelief, () => { p.y.subAssign(bedCached) })
        const q = p.xz.sub(localShift)
        const relative = q.sub(u.extent.mul(0.5))
        const along = dot(relative, direction).toVar()
        const crosswind = dot(relative, across)
        If(hasRelief, () => {
          along.assign(mod(along.sub(travel).add(1360.0), 2720.0).sub(1360.0).add(front))
        })
        const sandOut = float(0.0).toVar()
        const snowOut = float(0.0).toVar()
        If(snowGain.greaterThan(0.001).and(p.y.greaterThanEqual(-140.0)).and(p.y.lessThanEqual(380.0)), () => {
          const a = along.sub(mod(travel, 1500.0)).add(750.0).add(sin(crosswind.mul(0.013)).mul(35.0)).div(155.0)
          const b = along.sub(mod(travel.mul(0.87).add(700.0), 1500.0)).add(750.0).add(sin(crosswind.mul(0.024)).mul(23.0)).div(185.0)
          const pyA = p.y.sub(42.0).div(43.0)
          const pyB = p.y.sub(135.0).div(57.0)
          const band = exp(a.mul(a).negate()).mul(exp(pyA.mul(pyA).negate()))
            .add(exp(b.mul(b).negate()).mul(exp(pyB.mul(pyB).negate())).mul(0.55))
          If(band.mul(snowGain).greaterThanEqual(0.002), () => {
            const uvw = vec3(q.x.mul(0.0024), p.y.mul(0.007), q.y.mul(0.0024)).sub(windAdvect)
            const curl = smoothstep(0.22, 0.70, noiseAt(uvw))
            snowOut.assign(max(0.0, band.mul(float(0.22).add(curl.mul(0.8))).mul(snowGain)))
          })
        })
        If(sandGain.greaterThan(0.001), () => {
          const hLim = float(155.0).add(u.sandIntensity.mul(190.0))
          If(p.y.greaterThan(0.0).and(p.y.lessThan(hLim.add(35.0))), () => {
            const wave = sin(crosswind.mul(0.008).add(front.mul(0.001))).mul(62.0)
            const s = along.sub(front).sub(wave).sub(p.y.mul(0.22))
            const thickness = float(250.0).add(u.sandIntensity.mul(200.0))
            const wall = smoothstep(thickness.negate(), thickness.negate().add(130.0), s)
              .mul(float(1.0).sub(smoothstep(-15.0, 95.0, s)))
              .mul(float(1.0).sub(smoothstep(hLim.mul(0.62), hLim, p.y)))
            const ground = exp(p.y.negate().div(22.0)).mul(0.22)
            If(wall.add(ground).mul(sandGain).greaterThanEqual(0.002), () => {
              const uvw = vec3(q.x.mul(0.0024), p.y.mul(0.007), q.y.mul(0.0024)).sub(windAdvect)
              const curl = smoothstep(0.22, 0.70, noiseAt(uvw))
              sandOut.assign(max(0.0, wall.mul(0.82).mul(float(0.20).add(curl.mul(0.95))).add(ground.mul(curl)).mul(sandGain)))
            })
          })
        })
        return vec2(sandOut, snowOut)
      })

      const steps = clamp(u.maxSteps, 4.0, 8.0)
      const ds = stop.div(steps)
      const jitter = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))))
      const p = origin.add(dir.mul(ds.mul(float(0.15).add(jitter.mul(0.70))))).toVar()
      const trans = float(1.0).toVar()
      const colour = vec3(0.0).toVar()
      const sunTint = vec3(0.76).add(clamp(u.sunColor, vec3(0.0), vec3(1.5)).mul(0.24))
      const sunStep = u.sunDirection.mul(34.0)

      Loop(8, ({i}) => {
        If(float(i).greaterThanEqual(steps), () => { Break() })
        const bedNow = float(0.0).toVar()
        If(hasRelief, () => {
          bedNow.assign(u.reliefMap.sample(p.xz.add(8.0).mul(invReliefSpan)).level(0).b.mul(320.0).sub(64.0))
        })
        const dPair = densityFast(p, bedNow)
        const dTotal = dPair.x.add(dPair.y)
        If(dTotal.greaterThanEqual(0.001), () => {
          const kEff = dPair.x.mul(0.0032).mul(u.sandIntensity).add(dPair.y.mul(0.0024).mul(u.snowIntensity))
          const alpha = float(1.0).sub(exp(kEff.negate().mul(ds)))
          const sPair = densityShadow(p.add(sunStep), bedNow)
          const lit = exp(sPair.x.add(sPair.y).mul(-0.68))
          const earth = mix(vec3(0.24, 0.20, 0.15), vec3(0.73, 0.58, 0.37), lit)
          const ice = mix(vec3(0.38, 0.47, 0.56), vec3(0.83, 0.91, 0.97), lit)
          const snowShare = dPair.y.div(max(0.00001, dTotal))
          const tone = mix(earth, ice, snowShare).mul(sunTint)
          colour.addAssign(tone.mul(alpha).mul(trans))
          trans.mulAssign(float(1.0).sub(alpha))
          If(trans.lessThan(0.01), () => { Break() })
        })
        p.addAssign(dir.mul(ds))
      })

      const opacity = float(1.0).sub(trans)
      If(opacity.lessThan(0.003), () => { Discard() })
      return vec4(colour.div(max(opacity, 0.00001)), min(0.87, opacity))
    })()

    this.material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    })
    this.material.uniforms = u
    // Assign the vec4 directly to colorNode (opacity stays 1) so TSL never evaluates the 30-step raymarch twice.
    this.material.colorNode = out

    this.mesh = new T.Mesh(new T.BoxGeometry(width + 240, 440, height + 240), this.material)
    this.mesh.position.set(width * 0.5, 220, height * 0.5)
    this.mesh.renderOrder = 25
    this.mesh.name = 'environment.weather.volume'
    root.add(this.mesh)
    this.sunLight = null
    this.#hasRealDepth = false
  }

  #noiseTex = null
  #dummyDepth = null
  #dummyRelief = null
  #hasRealDepth = false

  update(kind, intensity, camera, scene, blend = null) {
    const u = this.material.uniforms
    const sandAmt = blend ? blend.sand : (kind === 'sand' ? intensity : 0)
    const snowAmt = blend ? blend.snow : (kind === 'snow' ? intensity : 0)
    const visible = sandAmt > 0.002 || (snowAmt > 0.6 && u.envWind.value.z > 1)
    this.mesh.visible = visible
    u.sandIntensity.value = sandAmt
    u.snowIntensity.value = snowAmt
    u.intensity.value = Math.max(sandAmt, snowAmt)
    u.snowMode.value = snowAmt > sandAmt ? 1 : 0
    if (!visible) return
    if (camera) {
      u.inverseProjection.value.copy(camera.projectionMatrixInverse)
      u.cameraWorld.value.copy(camera.matrixWorld)
      camera.getWorldDirection(u.rayDirection.value)
    }
    let sun = this.sunLight
    if (sun) {
      let cur = sun
      while (cur.parent) cur = cur.parent
      if (cur !== scene) sun = null
    }
    if (!sun) {
      let best = null
      scene.traverse(node => {
        if (!node.isDirectionalLight) return
        if (node.castShadow && !sun) sun = node
        if (!best || node.intensity > best.intensity) best = node
      })
      sun = sun ?? best
      this.sunLight = sun
    }
    if (sun) {
      u.sunDirection.value.copy(sun.position).sub(sun.target.position).normalize()
      u.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity)
    }
  }

  setStepCount(steps) {
    this.material.uniforms.maxSteps.value = T.MathUtils.clamp(Math.round(Number(steps) || 8), 4, 8)
  }

  setDepth(depthTex, width, height) {
    const u = this.material.uniforms
    if (depthTex) {
      u.sceneDepth.value = depthTex
      u.hasDepth.value = 1
      this.#hasRealDepth = true
    } else {
      u.sceneDepth.value = this.#dummyDepth
      u.hasDepth.value = 0
      this.#hasRealDepth = false
    }
    u.viewport.value.set(width, height)
  }

  get hasRealDepth() {
    return this.#hasRealDepth
  }

  dispose() {
    this.sunLight = null
    this.#noiseTex?.dispose()
    this.#dummyDepth?.dispose()
    this.#dummyRelief?.dispose()
    this.mesh.geometry.dispose()
    this.material.dispose()
    this.mesh.removeFromParent()
  }
}
