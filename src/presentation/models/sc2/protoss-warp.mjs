// PLACEHOLDER_SC2: High-contrast unlit Protoss warp-in shader & singularity core for `protoss_build.glb`
// (`ProtossBuildingBirth.m3`). Eliminates MeshStandardMaterial envMap whitewash on bright whitebox floors,
// restores the collapsed `Sphere02xx01BlackHole` cosmic-sapphire contrast core + ground Khalai warp anchor ring,
// and drives concurrent `GLstand` hex-scanner sweeps across `Stand Build Start -> Stand Build -> Stand Build End`.
import * as T from 'three'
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
  // Hide collapsed 0-size M3 black-hole helper primitives; replaced by smooth Fresnel singularity core below.
  if (nm.includes('xxx222') || /^material_12$/i.test(nm)) {
    return null
  }

  const tex = origMat?.map ?? origMat?.emissiveMap ?? null
  const isOuterShield = nm === 'first'
  const isInnerGrid = nm === '88'
  const isHexScanner = nm.startsWith('technohex')
  const isTechBox = nm.includes('box')

  const mat = new T.MeshBasicMaterial({
    map: tex,
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  })

  const scrollU = isOuterShield ? '0.16' : isInnerGrid ? '-0.22' : isHexScanner ? '0.0' : '0.08'
  const scrollV = isOuterShield ? '0.11' : isInnerGrid ? '0.18' : isHexScanner ? '-0.24' : '0.0'
  const gain = isHexScanner ? '0.58' : isTechBox ? '0.22' : isOuterShield ? '0.68' : isInnerGrid ? '0.55' : '0.78'
  const gamma = isOuterShield ? '1.85' : isInnerGrid ? '1.60' : '1.40'
  const maskExpr = isHexScanner
    ? 'smoothstep(0.80, 0.97, pwPeak) * smoothstep(0.48, 0.96, pwSample.a)'
    : isTechBox
      ? 'smoothstep(0.86, 0.99, pwPeak) * pwSample.a'
      : `pow(clamp((pwPeak - 0.12) / 0.88, 0.0, 1.0), ${gamma}) * pwSample.a`

  mat.onBeforeCompile = shader => {
    shader.uniforms.uPwTime = timeUniform
    shader.uniforms.uPwFade = fadeUniform
    shader.vertexShader =
      'varying vec3 vPwNormal;\nvarying vec3 vPwViewDir;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        #if defined( USE_ENVMAP ) || defined( USE_SKINNING )
          vPwNormal = normalize(transformedNormal);
        #else
          vPwNormal = normalize(normalMatrix * normal);
        #endif
        vPwViewDir = normalize(-mvPosition.xyz);`,
      )
    shader.fragmentShader =
      'uniform float uPwTime;\nuniform float uPwFade;\nvarying vec3 vPwNormal;\nvarying vec3 vPwViewDir;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec2 pwUv = vMapUv + vec2(${scrollU}, ${scrollV}) * uPwTime;
          vec4 pwSample = texture2D(map, pwUv);
          // High-pass energy extraction so grey-blue background fills (tronhex1_blue ~0.71) drop cleanly to 0
          float pwPeak = max(pwSample.b, max(pwSample.g, pwSample.r));
          float pwMask = ${maskExpr};
          // Keep red channel low so multi-layer additive stacking stays vivid electric cyan-blue instead of clipping to white
          vec3 pwCyan = mix(vec3(0.008, 0.34, 0.96), vec3(0.09, 0.82, 1.0), smoothstep(0.48, 0.99, pwPeak));
          float pwEdge = 1.0;
          ${
            isOuterShield
              ? `{
                   float ndv = clamp(abs(dot(normalize(vPwNormal), normalize(vPwViewDir))), 0.0, 1.0);
                   // Soft grazing-angle fade hides geodesic polygon facets while keeping swirling plasma bands crisp
                   pwEdge = smoothstep(0.05, 0.44, ndv) * mix(1.22, 0.55, ndv);
                 }`
              : ''
          }
          diffuseColor.rgb = pwCyan * (pwMask * ${gain} * pwEdge * uPwFade);
          diffuseColor.a = clamp(pwMask * pwEdge * uPwFade, 0.0, 1.0);
        #else
          diffuseColor.rgb *= vec3(0.08, 0.62, 1.0) * (0.55 * uPwFade);
          diffuseColor.a *= uPwFade;
        #endif`,
      )
  }
  mat.customProgramCacheKey = () =>
    `sc2-protoss-warp-mesh-v3-${isOuterShield ? 'sh' : isInnerGrid ? 'gr' : isHexScanner ? 'hx' : isTechBox ? 'bx' : 'gn'}`
  return mat
}

function createSingularityCoreMaterial(timeUniform, coreUniform) {
  const mat = new T.ShaderMaterial({
    uniforms: {
      uPwTime: timeUniform,
      uPwCore: coreUniform, // x = core opacity, y = pulse phase
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.FrontSide,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uPwTime;
      uniform vec2 uPwCore;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        float ndv = clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);
        // Smooth radial Fresnel singularity: zero hard polygon edge, deep cosmic royal-sapphire center
        float voidAlpha = pow(ndv, 1.18) * 0.92 * uPwCore.x;
        if (voidAlpha < 0.004) discard;

        // Swirling psionic spiral filaments + razor-sharp event-horizon plasma ring
        float az = atan(vLocalPos.z, vLocalPos.x);
        float swirl = sin(vLocalPos.y * 8.5 - uPwTime * 4.4 + az * 3.0) * 0.5 + 0.5;
        float swirl2 = sin(vLocalPos.y * 12.0 + uPwTime * 3.3 - az * 2.0) * 0.5 + 0.5;
        float plasma = pow(swirl * swirl2, 2.2);

        // Event horizon ring at ndv ~ 0.38 + tight inner singularity ring at ndv ~ 0.78
        float ringFw = max(fwidth(ndv) * 1.5, 0.038);
        float horizonRing = 1.0 - smoothstep(0.0, ringFw * 2.2, abs(ndv - 0.38));
        float innerRing = 1.0 - smoothstep(0.0, ringFw * 2.0, abs(ndv - 0.78));

        vec3 deepVoid = vec3(0.006, 0.028, 0.115);
        vec3 cobaltMid = vec3(0.018, 0.16, 0.56);
        vec3 electricCyan = vec3(0.14, 0.78, 1.0);
        vec3 brightCyan = vec3(0.66, 0.96, 1.0);

        vec3 col = mix(cobaltMid, deepVoid, smoothstep(0.20, 0.72, ndv));
        col += electricCyan * (plasma * 0.62 * smoothstep(0.15, 0.85, ndv));
        col = mix(col, electricCyan * 1.15, horizonRing * 0.80);
        col = mix(col, brightCyan, innerRing * (0.55 + 0.25 * sin(uPwTime * 6.5)));

        gl_FragColor = vec4(col, clamp(voidAlpha + horizonRing * 0.36 * uPwCore.x, 0.0, 0.95));
      }
    `,
  })
  return mat
}

function createWarpAnchorRingMaterial(timeUniform, ringUniform) {
  return new T.ShaderMaterial({
    uniforms: {
      uPwTime: timeUniform,
      uPwRing: ringUniform, // x = opacity, y = progress (0..1)
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 vCentered;
      void main() {
        vCentered = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uPwTime;
      uniform vec2 uPwRing;
      varying vec2 vCentered;

      void main() {
        float r = length(vCentered);
        if (r > 1.0 || uPwRing.x < 0.005) discard;
        float fw = max(fwidth(r), 0.006);
        float ang = atan(vCentered.y, vCentered.x);

        // Dark sapphire contrast moat under the warp field so ground ring reads crisply on whitebox & snow
        float moat = (1.0 - smoothstep(0.25, 0.92, r)) * 0.42;
        float moatRing = (1.0 - smoothstep(0.0, 0.09, abs(r - 0.78))) * 0.46;

        // Outer 1.5px razor-sharp rotating Khalai segmented conduit ring
        float outerLine = 1.0 - smoothstep(fw * 0.7, fw * 2.1, abs(r - 0.78));
        float segOuter = smoothstep(-0.15, 0.25, cos(ang * 4.0 - uPwTime * 1.9));

        // Inner counter-rotating progress/harmonic ring
        float innerLine = 1.0 - smoothstep(fw * 0.7, fw * 2.0, abs(r - 0.50));
        float segInner = smoothstep(-0.25, 0.20, cos(ang * 6.0 + uPwTime * 2.7));

        // 4 cardinal Protoss pylon-alignment chevrons
        float tick = (1.0 - smoothstep(0.0, 0.07, abs(sin(ang * 2.0)))) *
                     smoothstep(0.52, 0.58, r) * (1.0 - smoothstep(0.84, 0.90, r));

        float lineGlow = outerLine * (0.35 + 0.65 * segOuter) + innerLine * (0.30 + 0.70 * segInner) + tick * 0.65;
        float alpha = clamp((moat + moatRing + lineGlow * 0.92) * uPwRing.x, 0.0, 0.95);
        if (alpha < 0.006) discard;

        vec3 darkBase = vec3(0.012, 0.055, 0.18);
        vec3 cyanLine = mix(vec3(0.14, 0.78, 1.0), vec3(0.86, 0.99, 1.0), clamp(lineGlow, 0.0, 1.0));
        vec3 col = mix(darkBase, cyanLine, clamp(lineGlow * 1.15 / max(0.05, moat + moatRing + lineGlow), 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
}

/**
 * Decorate a cloned `protoss_build.glb` scene with unlit high-contrast energy shaders,
 * a smooth Fresnel cosmic-sapphire singularity core, and a crisp `fwidth()` ground warp anchor ring.
 */
export function buildProtossWarpRig(rig, clips) {
  const timeUniform = {value: 0}
  const fadeUniform = {value: 1}
  const coreUniform = {value: new T.Vector2(1, 0)}
  const ringUniform = {value: new T.Vector2(1, 0)}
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

  return {
    mixer,
    ownedMats,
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
        vfx.pulseProtossWarpLight?.(wx, wy + Math.max(18, radius * 0.65), wz, radius, collapseT)
        if (dt > 0 && timeSeconds >= nextArcAt) {
          nextArcAt = timeSeconds + 0.11
          vfx.emitProtossWarpPulse?.(sceneRoot, wx, wy, wz, radius, openT, collapseT, (entityId || 1) ^ Math.round(timeSeconds * 37), timeSeconds)
        }
      }
    },
    dispose() {
      mixer?.stopAllAction()
      for (const m of ownedMats) m?.dispose()
      ownedMats.length = 0
    },
  }
}

function createUnitWarpColumnMaterial(timeUniform, colUniform) {
  return new T.ShaderMaterial({
    uniforms: {
      uPwTime: timeUniform,
      uPwCol: colUniform, // x = opacity, y = progress (0..1)
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vAzimuth;
      void main() {
        vUv = uv;
        vAzimuth = atan(position.z, position.x);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uPwTime;
      uniform vec2 uPwCol;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vAzimuth;

      void main() {
        if (uPwCol.x < 0.005) discard;
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
        float edgeFade = smoothstep(0.03, 0.44, ndv);
        float vertFade = smoothstep(0.0, 0.07, vUv.y) * (1.0 - smoothstep(0.52, 1.0, vUv.y));

        // Dual counter-rotating upward-streaming helical psionic filaments
        float h1 = pow(sin(vAzimuth * 4.0 - vUv.y * 9.5 + uPwTime * 5.2) * 0.5 + 0.5, 3.2);
        float h2 = pow(sin(vAzimuth * 6.0 + vUv.y * 13.0 - uPwTime * 6.4) * 0.5 + 0.5, 3.4);
        float filaments = clamp(h1 * 0.74 + h2 * 0.58, 0.0, 1.0);

        // Rising horizontal materialization scan band sweeping from feet (0.05) to head (0.82)
        float scanY = mix(0.05, 0.82, clamp(uPwCol.y, 0.0, 1.0));
        float fwY = max(fwidth(vUv.y) * 1.6, 0.012);
        float scanLine = 1.0 - smoothstep(0.0, fwY * 1.9, abs(vUv.y - scanY));
        float scanHalo = (1.0 - smoothstep(0.0, 0.085, abs(vUv.y - scanY))) * 0.42;
        float scanGlow = (scanLine * 0.90 + scanHalo) * (1.0 - smoothstep(0.84, 1.0, vUv.y));

        float baseVeil = 0.20 * vertFade;
        float glow = filaments * 0.66 * vertFade + scanGlow;
        float alpha = clamp((baseVeil + glow) * edgeFade * uPwCol.x, 0.0, 0.94);
        if (alpha < 0.006) discard;

        vec3 darkSapphire = vec3(0.010, 0.048, 0.165);
        vec3 electricCyan = vec3(0.10, 0.78, 1.0);
        vec3 brightScan = vec3(0.76, 0.98, 1.0);
        vec3 energyCol = mix(electricCyan, brightScan, clamp(scanLine * 0.85 + filaments * 0.35, 0.0, 1.0));
        vec3 col = mix(darkSapphire, energyCol, clamp(glow * 1.15 / max(0.04, baseVeil + glow), 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
}

/**
 * Build a Warpgate psionic warp-in column + Khalai ground conduit ring for Protoss units (`build: 0.2 -> 1.0`).
 */
export function buildProtossUnitWarpRig(radius = 18) {
  const holder = new T.Group()
  holder.name = 'sc2.protoss.unit_warp'
  const timeUniform = {value: 0}
  const ringUniform = {value: new T.Vector2(1, 0)}
  const colUniform = {value: new T.Vector2(1, 0)}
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
        vfx.pulseProtossWarpLight?.(wx, wy + Math.max(16, effR * 0.8), wz, Math.max(22, effR * 1.25), collapseT)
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
