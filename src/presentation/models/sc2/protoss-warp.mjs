// PLACEHOLDER_SC2: High-contrast unlit Protoss warp-in shader & singularity core for `protoss_build.glb`
// (`ProtossBuildingBirth.m3`). Eliminates MeshStandardMaterial envMap whitewash on bright whitebox floors,
// restores the collapsed `Sphere02xx01BlackHole` cosmic-sapphire contrast core + ground Khalai warp anchor ring,
// and drives concurrent `GLstand` hex-scanner sweeps across `Stand Build Start -> Stand Build -> Stand Build End`.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture, varying, uv, positionLocal, normalView, positionViewDirection,
  float, vec2, vec3, vec4,
  mix, smoothstep, clamp, abs, sin, cos, atan, pow, max, dot, normalize, length, fwidth,
  If, Discard,
} from 'three/tsl'
import {RENDER_ORDER} from '../../render-order.mjs'

let _coreSphereGeo = null
let _anchorPlaneGeo = null
let _unitColumnGeo = null

function getCoreSphereGeo() {
  if (!_coreSphereGeo) {
    _coreSphereGeo = new T.SphereGeometry(1.14, 28, 20)
  }
  return _coreSphereGeo
}

function getAnchorPlaneGeo() {
  if (!_anchorPlaneGeo) {
    _anchorPlaneGeo = new T.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2)
  }
  return _anchorPlaneGeo
}

function getUnitColumnGeo() {
  if (!_unitColumnGeo) {
    _unitColumnGeo = new T.CylinderGeometry(1.0, 1.0, 1.0, 28, 1, true)
    _unitColumnGeo.translate(0, 0.5, 0)
  }
  return _unitColumnGeo
}

/**
 * Compile an unlit, high-contrast additive energy material for `protoss_build.glb` primitives
 * (zero `envMap` / sunlight specular whitewash, high-pass plasma contrast, soft silhouette feathering).
 */
export function compileProtossWarpMeshMaterial(origMat, timeUniform, fadeUniform) {
  const nm = (origMat?.name || '').toLowerCase()
  if (nm.includes('xxx222') || /^material_12$/i.test(nm)) {
    return null
  }

  const tex = origMat?.map ?? origMat?.emissiveMap ?? null
  const isOuterShield = nm === 'first'
  const isInnerGrid = nm === '88'
  const isHexScanner = nm.startsWith('technohex')
  const isTechBox = nm.includes('box')

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  })

  const scrollU = isOuterShield ? 0.16 : isInnerGrid ? -0.22 : isHexScanner ? 0.0 : 0.08
  const scrollV = isOuterShield ? 0.11 : isInnerGrid ? 0.18 : isHexScanner ? -0.24 : 0.0
  const gain = isHexScanner ? 0.58 : isTechBox ? 0.22 : isOuterShield ? 0.68 : isInnerGrid ? 0.55 : 0.78
  const gamma = isOuterShield ? 1.85 : isInnerGrid ? 1.60 : 1.40

  if (tex) {
    const texNode = texture(tex)
    const out = Fn(() => {
      const pwUv = uv().add(vec2(scrollU, scrollV).mul(timeUniform))
      const pwSample = texNode.sample(pwUv)
      const pwPeak = max(pwSample.b, max(pwSample.g, pwSample.r))
      const pwMask = isHexScanner
        ? smoothstep(0.80, 0.97, pwPeak).mul(smoothstep(0.48, 0.96, pwSample.a))
        : isTechBox
          ? smoothstep(0.86, 0.99, pwPeak).mul(pwSample.a)
          : pow(clamp(pwPeak.sub(0.12).div(0.88), 0.0, 1.0), gamma).mul(pwSample.a)
      const pwCyan = mix(vec3(0.008, 0.34, 0.96), vec3(0.09, 0.82, 1.0), smoothstep(0.48, 0.99, pwPeak))
      const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0)
      const pwEdge = isOuterShield ? smoothstep(0.05, 0.44, ndv).mul(mix(1.22, 0.55, ndv)) : float(1.0)
      return vec4(pwCyan.mul(pwMask.mul(gain).mul(pwEdge).mul(fadeUniform)), clamp(pwMask.mul(pwEdge).mul(fadeUniform), 0.0, 1.0))
    })()
    mat.colorNode = out.rgb
    mat.opacityNode = out.a
  } else {
    mat.colorNode = vec3(0.08, 0.62, 1.0).mul(fadeUniform.mul(0.55))
    mat.opacityNode = fadeUniform
  }
  return mat
}

function createSingularityCoreMaterial(timeUniform, coreUniform) {
  const vLocalPos = varying(positionLocal, 'vPwCorePos')
  const out = Fn(() => {
    const ndv = clamp(dot(normalize(normalView), normalize(positionViewDirection)), 0.0, 1.0)
    const voidAlpha = pow(ndv, 1.18).mul(0.92).mul(coreUniform.x)
    If(voidAlpha.lessThan(0.004), () => { Discard() })

    const az = atan(vLocalPos.z, vLocalPos.x)
    const swirl = sin(vLocalPos.y.mul(8.5).sub(timeUniform.mul(4.4)).add(az.mul(3.0))).mul(0.5).add(0.5)
    const swirl2 = sin(vLocalPos.y.mul(12.0).add(timeUniform.mul(3.3)).sub(az.mul(2.0))).mul(0.5).add(0.5)
    const plasma = pow(swirl.mul(swirl2), 2.2)

    const ringFw = max(fwidth(ndv).mul(1.5), 0.038)
    const horizonRing = float(1.0).sub(smoothstep(0.0, ringFw.mul(2.2), abs(ndv.sub(0.38))))
    const innerRing = float(1.0).sub(smoothstep(0.0, ringFw.mul(2.0), abs(ndv.sub(0.78))))

    const deepVoid = vec3(0.006, 0.028, 0.115)
    const cobaltMid = vec3(0.018, 0.16, 0.56)
    const electricCyan = vec3(0.14, 0.78, 1.0)
    const brightCyan = vec3(0.66, 0.96, 1.0)

    const col0 = mix(cobaltMid, deepVoid, smoothstep(0.20, 0.72, ndv))
      .add(electricCyan.mul(plasma.mul(0.62).mul(smoothstep(0.15, 0.85, ndv))))
    const col1 = mix(col0, electricCyan.mul(1.15), horizonRing.mul(0.80))
    const col = mix(col1, brightCyan, innerRing.mul(float(0.55).add(sin(timeUniform.mul(6.5)).mul(0.25))))
    return vec4(col, clamp(voidAlpha.add(horizonRing.mul(0.36).mul(coreUniform.x)), 0.0, 0.95))
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.FrontSide,
  })
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}

function createWarpAnchorRingMaterial(timeUniform, ringUniform) {
  const vCentered = varying(uv().mul(2.0).sub(1.0), 'vPwRingCentered')
  const out = Fn(() => {
    const r = length(vCentered)
    If(r.greaterThan(1.0).or(ringUniform.x.lessThan(0.005)), () => { Discard() })
    const fw = max(fwidth(r), 0.006)
    const ang = atan(vCentered.y, vCentered.x)

    const moat = float(1.0).sub(smoothstep(0.25, 0.92, r)).mul(0.42)
    const moatRing = float(1.0).sub(smoothstep(0.0, 0.09, abs(r.sub(0.78)))).mul(0.46)

    const outerLine = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.1), abs(r.sub(0.78))))
    const segOuter = smoothstep(-0.15, 0.25, cos(ang.mul(4.0).sub(timeUniform.mul(1.9))))

    const innerLine = float(1.0).sub(smoothstep(fw.mul(0.7), fw.mul(2.0), abs(r.sub(0.50))))
    const segInner = smoothstep(-0.25, 0.20, cos(ang.mul(6.0).add(timeUniform.mul(2.7))))

    const tick = float(1.0).sub(smoothstep(0.0, 0.07, abs(sin(ang.mul(2.0)))))
      .mul(smoothstep(0.52, 0.58, r)).mul(float(1.0).sub(smoothstep(0.84, 0.90, r)))

    const lineGlow = outerLine.mul(float(0.35).add(segOuter.mul(0.65)))
      .add(innerLine.mul(float(0.30).add(segInner.mul(0.70))))
      .add(tick.mul(0.65))
    const alpha = clamp(moat.add(moatRing).add(lineGlow.mul(0.92)).mul(ringUniform.x), 0.0, 0.95)
    If(alpha.lessThan(0.006), () => { Discard() })

    const darkBase = vec3(0.012, 0.055, 0.18)
    const cyanLine = mix(vec3(0.14, 0.78, 1.0), vec3(0.86, 0.99, 1.0), clamp(lineGlow, 0.0, 1.0))
    const col = mix(darkBase, cyanLine, clamp(lineGlow.mul(1.15).div(max(0.05, moat.add(moatRing).add(lineGlow))), 0.0, 1.0))
    return vec4(col, alpha)
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.DoubleSide,
  })
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}

// Point lights are frame-local. Even when the animation mixer skips a
// frame or the match is paused the visible emitter must be resubmitted.
export function refreshWarpLight(root,vfx,radius,timeSeconds,build,unit){
  const parent=root.parent
  if(!parent?.parent||!vfx)return
  const collapse=unit
    ? T.MathUtils.smoothstep((build-.2)/.8,.84,1)
    : T.MathUtils.smoothstep(build,.86,.995)
  const height=unit?Math.max(16,radius*.8):Math.max(18,radius*.65)
  vfx.pulseProtossWarpLight?.(parent.position.x,parent.position.y+root.position.y+height,
    parent.position.z,unit?Math.max(22,radius*1.25):radius,collapse,timeSeconds)
}

/**
 * Decorate a cloned `protoss_build.glb` scene with unlit high-contrast energy shaders,
 * a smooth Fresnel cosmic-sapphire singularity core, and a crisp `fwidth()` ground warp anchor ring.
 */
export function buildProtossWarpRig(rig, clips) {
  const origin = rig.position.clone()
  const rotation = rig.quaternion.clone()
  const scale = rig.scale.clone()
  const timeUniform = uniform(0)
  const fadeUniform = uniform(1)
  const coreUniform = uniform(new T.Vector2(1, 0))
  const ringUniform = uniform(new T.Vector2(1, 0))
  const ownedMats = []

  rig.traverse(node => {
    if (!node.isMesh) return
    const orig = Array.isArray(node.material) ? node.material[0] : node.material
    const warpMat = compileProtossWarpMeshMaterial(orig, timeUniform, fadeUniform)
    if (!warpMat) {
      node.visible = false
      node.castShadow = false
      node.receiveShadow = false
      return
    }
    ownedMats.push(warpMat)
    node.material = warpMat
    node.castShadow = false
    node.receiveShadow = false
    node.frustumCulled = false
    node.renderOrder = RENDER_ORDER.VFX_FLAME
  })

  // Smooth cosmic-sapphire singularity core centered inside `protoss_build` (`(-0.04, 1.36, 0.02)`)
  const coreMat = createSingularityCoreMaterial(timeUniform, coreUniform)
  ownedMats.push(coreMat)
  const coreMesh = new T.Mesh(getCoreSphereGeo(), coreMat)
  coreMesh.position.set(-0.04, 1.36, 0.02)
  coreMesh.castShadow = false
  coreMesh.receiveShadow = false
  coreMesh.frustumCulled = false
  coreMesh.renderOrder = RENDER_ORDER.VFX_SMOKE
  rig.add(coreMesh)

  // Razor-sharp ground-plane Khalai psionic warp anchor ring
  const ringMat = createWarpAnchorRingMaterial(timeUniform, ringUniform)
  ownedMats.push(ringMat)
  const ringMesh = new T.Mesh(getAnchorPlaneGeo(), ringMat)
  ringMesh.position.set(-0.04, 0.04, 0.02)
  ringMesh.castShadow = false
  ringMesh.receiveShadow = false
  ringMesh.frustumCulled = false
  ringMesh.renderOrder = RENDER_ORDER.GROUND_DECAL + 1
  rig.add(ringMesh)

  const mixer = clips?.length ? new T.AnimationMixer(rig) : null
  const findClip = name => clips?.find(c => c.name.toLowerCase() === name.toLowerCase()) ?? null
  const startClip = findClip('Stand Build Start')
  const loopClip = findClip('Stand Build')
  const endClip = findClip('Stand Build End')
  const glStandClip = findClip('GLstand')

  const glStandAct = mixer && glStandClip ? mixer.clipAction(glStandClip) : null
  if (glStandAct) {
    glStandAct.setLoop(T.LoopRepeat, Infinity)
    glStandAct.play()
  }

  let activePhase = ''
  let phaseAct = null
  let nextArcAt = 0
  let disposed = false

  return {
    holder: rig,
    get phaseAction(){return phaseAct},
    mixer,
    ownedMats,
    // Keep the exact compiled meshes, bindings and independent uniforms.
    // Stop the old actions first so the mixer restores every animated bone
    // before the next building can jump straight into a later phase.
    reset() {
      rig.removeFromParent()
      if (mixer) {
        mixer.stopAllAction()
        mixer.time = 0
        glStandAct?.reset().play()
      }
      rig.position.copy(origin)
      rig.quaternion.copy(rotation)
      rig.scale.copy(scale)
      rig.visible = true
      activePhase = ''
      phaseAct = null
      nextArcAt = 0
      timeUniform.value = 0
      fadeUniform.value = 1
      coreUniform.value.set(1, 0)
      ringUniform.value.set(1, 0)
      coreMesh.scale.setScalar(1)
      coreMesh.position.y = 1.36
      ringMesh.scale.setScalar(1)
      for (const mat of ownedMats) mat.opacity = 1
    },
    update({build, dt, timeSeconds, entityId, root, vfx, radius}) {
      const b = T.MathUtils.clamp(build ?? 0, 0, 1)
      timeUniform.value = timeSeconds

      // Envelope:
      // 0.00..0.22: Singularity opens & expands into full warp sphere (`Stand Build Start` 11.6s -> 16.16s)
      // 0.22..0.86: Full spinning psionic warp field (`Stand Build` 4.0s loop + `GLstand` hex scanner sweep)
      // 0.86..1.00: Collapse flash (`Stand Build End` 0.0s -> 4.6s) as full-scale 1.0x building materializes
      const openT = T.MathUtils.smoothstep(b, 0.0, 0.20)
      const collapseT = T.MathUtils.smoothstep(b, 0.86, 0.995)

      const coreScale = (0.34 + 0.66 * openT) * (1.0 - 0.82 * collapseT)
      coreMesh.scale.setScalar(Math.max(0.05, coreScale))
      coreMesh.position.y = 0.55 + 0.81 * openT
      coreUniform.value.set((0.68 + 0.32 * openT) * (1.0 - collapseT), b)

      const ringScale = (0.48 + 0.52 * openT) * (1.0 + 0.16 * collapseT)
      ringMesh.scale.setScalar(ringScale)
      ringUniform.value.set((0.72 + 0.28 * openT) * (1.0 - collapseT * 0.92), b)

      fadeUniform.value = (0.78 + 0.22 * openT) * (1.0 - collapseT * 0.72)

      if (mixer) {
        const rigDt = dt > 0 ? dt : 0
        if (glStandAct) {
          glStandAct.time = (glStandAct.time + rigDt * 1.15) % Math.max(0.1, glStandClip.duration)
        }
        if (b < 0.22 && startClip) {
          if (activePhase !== 'start') {
            if (phaseAct) phaseAct.stop()
            phaseAct = mixer.clipAction(startClip)
            phaseAct.reset()
            phaseAct.setLoop(T.LoopOnce, 1)
            phaseAct.clampWhenFinished = true
            phaseAct.paused = true
            phaseAct.play()
            activePhase = 'start'
          }
          const u = T.MathUtils.clamp(b / 0.22, 0, 1)
          // Scrub smoothly across M3's 11.4s -> 16.16s singularity-to-sphere expansion arc
          phaseAct.time = T.MathUtils.lerp(Math.min(11.4, startClip.duration * 0.7), startClip.duration - 0.02, u)
        } else if (b < 0.86 && loopClip) {
          if (activePhase !== 'loop') {
            if (phaseAct) phaseAct.stop()
            phaseAct = mixer.clipAction(loopClip)
            phaseAct.reset()
            phaseAct.setLoop(T.LoopRepeat, Infinity)
            phaseAct.paused = false
            phaseAct.play()
            activePhase = 'loop'
          }
          phaseAct.time = (phaseAct.time + rigDt * 1.25) % Math.max(0.1, loopClip.duration)
        } else if (endClip) {
          if (activePhase !== 'end') {
            if (phaseAct) phaseAct.stop()
            phaseAct = mixer.clipAction(endClip)
            phaseAct.reset()
            phaseAct.setLoop(T.LoopOnce, 1)
            phaseAct.clampWhenFinished = true
            phaseAct.paused = true
            phaseAct.play()
            activePhase = 'end'
          }
          const u = T.MathUtils.clamp((b - 0.86) / 0.14, 0, 1)
          phaseAct.time = u * Math.min(4.6, endClip.duration)
        }
        mixer.update(0)
      }

      // Live `Star2Part01lightningzaps` psionic arcs + dynamic cyan ground illumination
      const sceneRoot = root?.parent?.parent
      if (sceneRoot && root && vfx) {
        const wx = root.parent?.position?.x ?? root.position.x
        const wy = (root.parent?.position?.y ?? 0) + root.position.y
        const wz = root.parent?.position?.z ?? root.position.z
        refreshWarpLight(root,vfx,radius,timeSeconds,b,false)
        if (dt > 0 && timeSeconds >= nextArcAt) {
          nextArcAt = timeSeconds + 0.11
          vfx.emitProtossWarpPulse?.(sceneRoot, wx, wy, wz, radius, openT, collapseT, (entityId || 1) ^ Math.round(timeSeconds * 37), timeSeconds)
        }
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      rig.removeFromParent()
      mixer?.stopAllAction()
      mixer?.uncacheRoot(rig)
      const skeletons = new Set()
      rig.traverse(node => { if (node.isSkinnedMesh && node.skeleton) skeletons.add(node.skeleton) })
      for (const skeleton of skeletons) skeleton.dispose()
      for (const m of ownedMats) m?.dispose()
      ownedMats.length = 0
      // The factory owns source GLB textures and geometry. The two
      // procedural geometries are shared with other active controllers.
      rig.clear()
    },
  }
}

function createUnitWarpColumnMaterial(timeUniform, colUniform) {
  const vUv = uv()
  const vAzimuth = varying(atan(positionLocal.z, positionLocal.x), 'vPwColAz')
  const out = Fn(() => {
    If(colUniform.x.lessThan(0.005), () => { Discard() })
    const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0)
    const edgeFade = smoothstep(0.03, 0.44, ndv)
    const vertFade = smoothstep(0.0, 0.07, vUv.y).mul(float(1.0).sub(smoothstep(0.52, 1.0, vUv.y)))

    const h1 = pow(sin(vAzimuth.mul(4.0).sub(vUv.y.mul(9.5)).add(timeUniform.mul(5.2))).mul(0.5).add(0.5), 3.2)
    const h2 = pow(sin(vAzimuth.mul(6.0).add(vUv.y.mul(13.0)).sub(timeUniform.mul(6.4))).mul(0.5).add(0.5), 3.4)
    const filaments = clamp(h1.mul(0.74).add(h2.mul(0.58)), 0.0, 1.0)

    const scanY = mix(0.05, 0.82, clamp(colUniform.y, 0.0, 1.0))
    const fwY = max(fwidth(vUv.y).mul(1.6), 0.012)
    const scanLine = float(1.0).sub(smoothstep(0.0, fwY.mul(1.9), abs(vUv.y.sub(scanY))))
    const scanHalo = float(1.0).sub(smoothstep(0.0, 0.085, abs(vUv.y.sub(scanY)))).mul(0.42)
    const scanGlow = scanLine.mul(0.90).add(scanHalo).mul(float(1.0).sub(smoothstep(0.84, 1.0, vUv.y)))

    const baseVeil = vertFade.mul(0.20)
    const glow = filaments.mul(0.66).mul(vertFade).add(scanGlow)
    const alpha = clamp(baseVeil.add(glow).mul(edgeFade).mul(colUniform.x), 0.0, 0.94)
    If(alpha.lessThan(0.006), () => { Discard() })

    const darkSapphire = vec3(0.010, 0.048, 0.165)
    const electricCyan = vec3(0.10, 0.78, 1.0)
    const brightScan = vec3(0.76, 0.98, 1.0)
    const energyCol = mix(electricCyan, brightScan, clamp(scanLine.mul(0.85).add(filaments.mul(0.35)), 0.0, 1.0))
    const col = mix(darkSapphire, energyCol, clamp(glow.mul(1.15).div(max(0.04, baseVeil.add(glow))), 0.0, 1.0))
    return vec4(col, alpha)
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.DoubleSide,
  })
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}

/**
 * Build a Warpgate psionic warp-in column + Khalai ground conduit ring for Protoss units (`build: 0.2 -> 1.0`).
 */
export function buildProtossUnitWarpRig(radius = 18) {
  const holder = new T.Group()
  holder.name = 'sc2.protoss.unit_warp'
  const timeUniform = uniform(0)
  const ringUniform = uniform(new T.Vector2(1, 0))
  const colUniform = uniform(new T.Vector2(1, 0))
  const ownedMats = []

  const ringMat = createWarpAnchorRingMaterial(timeUniform, ringUniform)
  ownedMats.push(ringMat)
  const ringMesh = new T.Mesh(getAnchorPlaneGeo(), ringMat)
  ringMesh.position.set(0, 0.34, 0)
  ringMesh.castShadow = false
  ringMesh.receiveShadow = false
  ringMesh.frustumCulled = false
  ringMesh.renderOrder = RENDER_ORDER.GROUND_DECAL + 1
  holder.add(ringMesh)

  const colMat = createUnitWarpColumnMaterial(timeUniform, colUniform)
  ownedMats.push(colMat)
  const colMesh = new T.Mesh(getUnitColumnGeo(), colMat)
  colMesh.castShadow = false
  colMesh.receiveShadow = false
  colMesh.frustumCulled = false
  colMesh.renderOrder = RENDER_ORDER.VFX_FLAME
  holder.add(colMesh)

  const applyDimensions = r => {
    const ringRadius = Math.max(15, r * 1.22)
    ringMesh.scale.setScalar(ringRadius / 1.35)
    const colR = Math.max(11.5, r * 0.94)
    const colH = Math.max(46, r * 2.55)
    colMesh.scale.set(colR, colH, colR)
  }
  applyDimensions(radius)

  let nextArcAt = 0
  return {
    holder,
    ownedMats,
    update({build, dt, timeSeconds, entityId, root, vfx, radius: curR}) {
      const b = T.MathUtils.clamp(build ?? 0.2, 0, 1)
      const u = T.MathUtils.clamp((b - 0.2) / 0.8, 0, 1)
      const openT = T.MathUtils.smoothstep(u, 0.0, 0.14)
      const collapseT = T.MathUtils.smoothstep(u, 0.84, 1.0)
      const effR = curR ?? radius

      timeUniform.value = timeSeconds
      const ringRadius = Math.max(15, effR * 1.22) * (0.62 + 0.38 * openT) * (1.0 + 0.14 * collapseT)
      ringMesh.scale.setScalar(ringRadius / 1.35)
      ringUniform.value.set((0.76 + 0.24 * openT) * (1.0 - collapseT * 0.92), u)

      const colR = Math.max(11.5, effR * 0.94) * (0.72 + 0.28 * openT) * (1.0 - 0.38 * collapseT)
      const colH = Math.max(46, effR * 2.55) * (0.85 + 0.15 * openT)
      colMesh.scale.set(colR, colH, colR)
      colUniform.value.set((0.78 + 0.22 * openT) * (1.0 - collapseT), u)

      const sceneRoot = root?.parent?.parent
      if (sceneRoot && root && vfx) {
        const wx = root.parent?.position?.x ?? root.position.x
        const wy = (root.parent?.position?.y ?? 0) + root.position.y
        const wz = root.parent?.position?.z ?? root.position.z
        refreshWarpLight(root,vfx,effR,timeSeconds,b,true)
        if (dt > 0 && timeSeconds >= nextArcAt) {
          nextArcAt = timeSeconds + 0.13
          vfx.emitProtossWarpPulse?.(
            sceneRoot,
            wx,
            wy,
            wz,
            Math.max(20, effR * 1.1),
            openT,
            collapseT,
            (entityId || 1) ^ Math.round(timeSeconds * 37),
            timeSeconds,
          )
        }
      }
    },
    dispose() {
      holder.removeFromParent()
      holder.clear()
      for (const m of ownedMats) m?.dispose()
      ownedMats.length = 0
    },
  }
}
