import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture, positionLocal, screenUV, textureSize,
  float, int, vec2, vec3, vec4,
  mix, smoothstep, clamp, abs, cos, sin, exp, sqrt, min, max, dot,
  normalize, length, reflect, If, Loop, Break, select,
  getViewPosition, getScreenPositionFromClip, sRGBTransferOETF, sRGBTransferEOTF,
} from 'three/tsl'
import {Upscaler, QualityMode} from '@pmndrs/upscaler'
import {createWetSurfaceSamplingTsl} from './environment/index.mjs'
import {PuddleReflection} from './puddle-reflection.mjs'
import {createLoLFogTsl} from './visibility.mjs'
import {
  attachDepthTexture,
  createRenderTarget,
  getBackendLabel,
  getOutputRenderTarget,
  getSampledDepthTargetSamples,
  isWebGPUBackend,
  mutableTexture,
  supportsHalfFloat,
} from './renderer.mjs'

const UPSCALER_MODES = Object.freeze({
  off: null,
  'native-aa': QualityMode.NativeAA,
  quality: QualityMode.Quality,
  balanced: QualityMode.Balanced,
  performance: QualityMode.Performance,
})

function readInitialUpscalerMode() {
  try {
    if (typeof location === 'undefined') return 'off'
    const req = new URLSearchParams(location.search).get('upscaler')
    if (req && req in UPSCALER_MODES) return req
  } catch { /* ignore */ }
  return 'off'
}

// Main-Menu (`faultline-03-diorama.js` / Environment-03.3 `filmFrag`) aligned
// battlefield post-processing in TSL (compiles to WGSL on WebGPU and GLSL on WebGL2):
// - Single-pass `0.654 / 0.34 / 2.83` highlight soft-knee matching `monsoonFrag`
// - Resolution-normalized 12-tap contact depth AO (`0.45` grounded weight, halo-guarded)
// - 3-pass half/quarter-res true HDR Kawase emissive bloom + 12-tap display shimmer
// - Main-Menu strength rain puddle mirror/SSR reflections & far-horizon aerial perspective
// - Metal-seam micro-contrast reconstruction (silhouette-edge guarded) + Main-Menu film grade
// - Optional WebGPU @pmndrs/upscaler hook support (wired in Phase 4)

const ATMOSPHERE_PALETTES = Object.freeze({
  default:  [0.184, 0.315, 0.414], // Main Menu cool sea-spray horizon haze
  volcanic: [0.340, 0.215, 0.165],
  desert:   [0.455, 0.375, 0.275],
  twilight: [0.165, 0.205, 0.335],
  glacier:  [0.520, 0.635, 0.745],
  jungle:   [0.195, 0.305, 0.295],
  badlands: [0.365, 0.320, 0.265],
  orbital:  [0.175, 0.250, 0.345],
  facility: [0.165, 0.225, 0.305],
  tree:     [0.195, 0.305, 0.295],
  road:     [0.210, 0.275, 0.340],
})

const filmLum = c => dot(c, vec3(0.238, 0.654, 0.108))
const filmDisplay = v => sRGBTransferOETF(max(v, vec3(0.0)))
const filmLinear = v => sRGBTransferEOTF(max(v, vec3(0.0)))
const filmSoftKnee = d => min(d, vec3(0.654)).add(vec3(0.34).mul(vec3(1.0).sub(exp(max(vec3(0.0), d.sub(0.654)).mul(-2.83)))))

function makeBlackPixel() {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, T.RGBAFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

function makeDummyDepth() {
  return new T.DepthTexture(1, 1, T.UnsignedIntType)
}

function makeFullscreenMat(colorNode) {
  const mat = new MeshBasicNodeMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })
  mat.vertexNode = vec4(positionLocal.xy, 0.0, 1.0)
  mat.colorNode = colorNode
  return mat
}

function buildBloomMaterials(blackTex) {
  const preSrc = mutableTexture(blackTex)
  const preTexel = uniform(new T.Vector2())
  const extractHdr = uvCoord => {
    const c = max(preSrc.sample(clamp(uvCoord, vec2(0.0), vec2(1.0))).level(0).rgb, vec3(0.0))
    const excess = max(vec3(0.0), c.sub(vec3(1.02)))
    const peak = max(excess.r, max(excess.g, excess.b))
    const soft = smoothstep(0.0, 0.32, peak)
    return excess.mul(soft).div(float(1.0).add(peak.mul(0.35)))
  }
  const prefilterMat = makeFullscreenMat(Fn(() => {
    const d = preTexel.mul(0.75)
    return extractHdr(screenUV.add(vec2(d.x.negate(), d.y.negate())))
      .add(extractHdr(screenUV.add(vec2(d.x, d.y.negate()))))
      .add(extractHdr(screenUV.add(vec2(d.x.negate(), d.y))))
      .add(extractHdr(screenUV.add(vec2(d.x, d.y))))
      .mul(0.25)
  })())
  prefilterMat.userData.u = {srcMap: preSrc, texel: preTexel}

  const blurSrc = mutableTexture(blackTex)
  const blurTexel = uniform(new T.Vector2())
  const blurSpread = uniform(1.5)
  const blurMat = makeFullscreenMat(Fn(() => {
    const d = blurTexel.mul(blurSpread)
    return blurSrc.sample(clamp(screenUV.add(vec2(d.x.negate(), d.y.negate())), vec2(0.0), vec2(1.0))).level(0).rgb
      .add(blurSrc.sample(clamp(screenUV.add(vec2(d.x, d.y.negate())), vec2(0.0), vec2(1.0))).level(0).rgb)
      .add(blurSrc.sample(clamp(screenUV.add(vec2(d.x.negate(), d.y)), vec2(0.0), vec2(1.0))).level(0).rgb)
      .add(blurSrc.sample(clamp(screenUV.add(vec2(d.x, d.y)), vec2(0.0), vec2(1.0))).level(0).rgb)
      .mul(0.25)
  })())
  blurMat.userData.u = {srcMap: blurSrc, texel: blurTexel, spread: blurSpread}

  const wideMap = mutableTexture(blackTex)
  const tightMap = mutableTexture(blackTex)
  const combTexel = uniform(new T.Vector2())
  const combineMat = makeFullscreenMat(Fn(() => {
    const d = combTexel.mul(1.25)
    const sampleW = off => wideMap.sample(clamp(screenUV.add(off), vec2(0.0), vec2(1.0))).level(0).rgb
    const wide = wideMap.sample(screenUV).level(0).rgb.mul(0.25)
      .add(sampleW(vec2(d.x.negate(), 0.0)).add(sampleW(vec2(d.x, 0.0))).add(sampleW(vec2(0.0, d.y.negate()))).add(sampleW(vec2(0.0, d.y))).mul(0.125))
      .add(sampleW(vec2(d.x.negate(), d.y.negate())).add(sampleW(vec2(d.x, d.y.negate()))).add(sampleW(vec2(d.x.negate(), d.y))).add(sampleW(vec2(d.x, d.y))).mul(0.0625))
    const tight = tightMap.sample(screenUV).level(0).rgb
    return tight.mul(0.34).add(wide.mul(0.66))
  })())
  combineMat.userData.u = {wideMap, tightMap, texel: combTexel}

  return {prefilterMat, blurMat, combineMat}
}

function buildFilmMaterial(u, mode) {
  const storm = mode === 'storm'
  const base = mode === 'base'

  const filmSample = uvCoord => filmSoftKnee(filmDisplay(u.imageMap.sample(clamp(uvCoord, vec2(0.0), vec2(1.0))).level(0).rgb))
  const sampleDepth = uvCoord => float(u.zMap.sample(clamp(uvCoord, vec2(0.0), vec2(1.0))))

  // Coordinate-system-safe world reconstruction on both WebGPU ([0,1] depth, top-down UV) and WebGL2 ([-1,1] depth)
  const filmWorld = Fn(([suv, z]) => {
    const viewPos = getViewPosition(suv, z, u.inverseProjection)
    return u.cameraWorld.mul(vec4(viewPos, 1.0)).xyz
  })

  const applyLoLFog = createLoLFogTsl(
    {fogMap: u.fogMap, fogTexSize: u.fogTexSize, fogMapSize: u.fogMapSize, fogTime: u.fogTime},
    filmWorld,
  )

  const wetSurface = base ? null : createWetSurfaceSamplingTsl(u, {storm})

  const filmPuddle = base ? null : Fn(([colorIn, worldIn, mask], builder) => {
    const isWebGPU = builder.renderer.coordinateSystem === T.WebGPUCoordinateSystem
    const color = colorIn.toVar()
    const P = worldIn.toVar()
    const chop = wetSurface.waterSlope(P.xz)
    const done = int(0).toVar()

    If(u.mirrorActive.greaterThan(0.5), () => {
      const clip = u.mirrorProjection.mul(vec4(P.x, 0.0, P.z, 1.0))
      const texel = vec2(1.0).div(vec2(textureSize(u.mirrorMap)))
      const muv = getScreenPositionFromClip(clip).add(chop.mul(vec2(1.45, -2.1)).mul(texel))
      const span = texel.mul(vec2(0.65, 1.08))
      const inBounds = muv.x.greaterThanEqual(span.x).and(muv.x.lessThanEqual(float(1.0).sub(span.x)))
        .and(muv.y.greaterThanEqual(span.y)).and(muv.y.lessThanEqual(float(1.0).sub(span.y)))
      If(inBounds, () => {
        const hit = u.mirrorMap.sample(muv).level(0).mul(0.48)
          .add(
            u.mirrorMap.sample(muv.add(span)).level(0)
              .add(u.mirrorMap.sample(muv.sub(span)).level(0))
              .add(u.mirrorMap.sample(muv.add(vec2(span.x, span.y.negate()))).level(0))
              .add(u.mirrorMap.sample(muv.sub(vec2(span.x, span.y.negate()))).level(0))
              .mul(0.13),
          )
        If(hit.a.greaterThanEqual(0.01), () => {
          const image = filmSoftKnee(filmDisplay(hit.rgb.div(max(hit.a, 0.01))))
          const reflected = image.mul(vec3(0.81, 0.87, 0.94)).add(vec3(0.021, 0.031, 0.040))
          color.assign(mix(color, reflected, hit.a.mul(mask).mul(float(0.42).add(chop.y.mul(0.085)))))
        })
      })
      done.assign(1)
    })

    If(done.equal(0), () => {
      const tilt = chop.mul(mix(0.083, 0.041, mask))
      const D = reflect(u.viewDirection, normalize(vec3(tilt.x, 1.0, tilt.y)))
      const shift = float(0.5).add(chop.y)
      const q = screenUV.toVar()
      const valid = float(0.0).toVar()
      if (storm) P.y.addAssign(0.24)
      else P.y.assign(0.24)

      // Project origin P and ray direction D into top-down UV + depth buffer [0..1]
      const startClip = u.viewProjection.mul(vec4(P, 1.0))
      const stepClip = u.viewProjection.mul(vec4(D, 0.0))
      const startZ = isWebGPU ? startClip.z : startClip.z.mul(0.5).add(0.5)
      const stepZ = isWebGPU ? stepClip.z : stepClip.z.mul(0.5)
      const start = vec3(startClip.x.mul(0.5).add(0.5), float(0.5).sub(startClip.y.mul(0.5)), startZ)
      const stepUV = vec3(stepClip.x.mul(0.5), stepClip.y.mul(-0.5), stepZ)

      const previous = float(0.0).toVar()
      Loop(12, ({i}) => {
        const n = float(i).add(0.67).add(shift.mul(0.2))
        const t = float(1.45).add(n.mul(2.64)).add(n.mul(n).mul(0.69))
        const tc = start.add(stepUV.mul(t)).toVar()
        If(tc.x.lessThan(0.002).or(tc.x.greaterThan(0.998)).or(tc.y.lessThan(0.002)).or(tc.y.greaterThan(0.998)), () => {
          Break()
        })
        const gap = tc.z.sub(sampleDepth(tc.xy)).mul(u.depthRange).toVar()
        If(gap.greaterThan(0.24), () => {
          const lo = previous.toVar()
          const hi = t.toVar()
          for (let k = 0; k < 2; k++) {
            const mid = lo.add(hi).mul(0.5)
            const probe = start.add(stepUV.mul(mid))
            const delta = probe.z.sub(sampleDepth(probe.xy)).mul(u.depthRange)
            If(delta.greaterThan(0.24), () => {
              hi.assign(mid)
              tc.assign(probe)
              gap.assign(delta)
            }).Else(() => {
              lo.assign(mid)
            })
          }
          const edgeDist = min(min(tc.x, float(1.0).sub(tc.x)), min(tc.y, float(1.0).sub(tc.y)))
          const fade = smoothstep(0.0, 0.035, edgeDist)
          valid.assign(fade.mul(float(1.0).sub(smoothstep(68.0, 132.0, hi))).mul(float(1.0).sub(smoothstep(19.0, 42.0, gap))))
          q.assign(tc.xy.add(u.px.mul(chop).mul(vec2(1.35, -2.5))))
          Break()
        })
        previous.assign(t)
      })

      If(valid.greaterThanEqual(0.001), () => {
        const v = vec2(1.45, 2.65).mul(u.px).mul(float(1.35).sub(mask.mul(0.57)))
        const obj = filmSample(q).mul(0.38)
          .add(
            filmSample(q.add(v))
              .add(filmSample(q.sub(v)))
              .add(filmSample(q.add(vec2(v.x.negate(), v.y))))
              .add(filmSample(q.add(vec2(v.x, v.y.negate()))))
              .mul(0.155),
          )
        const refl = obj.mul(vec3(0.80, 0.86, 0.93)).add(vec3(0.023, 0.032, 0.039))
        color.assign(mix(color, refl, valid.mul(mask).mul(float(0.36).add(shift.mul(0.12)))))
      })
    })
    return color
  })

  return makeFullscreenMat(Fn(() => {
    const raw = filmSample(screenUV)
    const c = raw.toVar()
    const h = sampleDepth(screenUV)
    const occ = float(0.0).toVar()
    const world = vec3(0.0).toVar()
    const hasWorld = int(0).toVar()

    if (!base) {
      If(h.lessThan(0.9999), () => {
        world.assign(filmWorld(screenUV, h))
        hasWorld.assign(1)
        const surfaceOk = storm
          ? u.standingWater.greaterThan(0.01)
          : u.standingWater.greaterThan(0.01).and(abs(world.y).lessThan(1.3))
        If(surfaceOk, () => {
          const wet = storm ? wetSurface.stormWetMask(world) : wetSurface.coastalWetMask(world.xz)
          If(wet.greaterThan(0.14), () => {
            c.assign(filmPuddle(c, world, wet))
          })
        })
      })
    }

    const kPx = u.px.mul(u.pxScale)
    const bloom = vec3(0.0).toVar()
    const soft = vec3(0.0).toVar()
    const maxEdgeDz = float(0.0).toVar()

    for (let i = 0; i < 12; i++) {
      const r = 1.38 + i * 0.89
      const ax = Math.cos(i * 2.40)
      const ay = Math.sin(i * 2.40)
      const a = vec2(ax, ay)
      const delta = a.mul(kPx).mul(r)
      If(h.lessThan(0.9998), () => {
        const sampleD = sampleDepth(screenUV.add(delta))
        If(sampleD.lessThan(0.9998), () => {
          const dz = h.sub(sampleD).mul(u.depthRange)
          occ.addAssign(smoothstep(1.4, 4.7, dz).mul(float(1.0).sub(smoothstep(11.0, 26.0, dz))))
        })
      })
      const b = filmSample(screenUV.add(delta.mul(1.12)))
      const bright = smoothstep(0.72, 0.98, filmLum(b).mul(0.54).add(max(b.r, max(b.g, b.b)).mul(0.46)))
      bloom.addAssign(b.mul(bright).mul(0.98 - i * 0.053))
      if (i < 4) {
        const sUv = clamp(screenUV.add(u.px.mul(a).mul(0.89)), vec2(0.0), vec2(1.0))
        soft.addAssign(filmSample(sUv))
        const sD = sampleDepth(sUv)
        maxEdgeDz.assign(max(maxEdgeDz, abs(h.sub(sD)).mul(u.depthRange)))
      }
    }

    c.mulAssign(float(1.0).sub(occ.mul(0.45 / 12.0)))
    const hdrGlow = u.hdrBloomMap.sample(screenUV).level(0).rgb.mul(u.hdrBloomStrength)
    c.addAssign(bloom.mul(0.038).add(hdrGlow.div(vec3(1.0).add(hdrGlow.mul(0.65))).mul(0.55)))

    const d = raw.sub(soft.mul(0.25))
    const edgeGuard = float(1.0).sub(smoothstep(2.4, 9.5, maxEdgeDz))
    c.addAssign(clamp(d.mul(0.12), vec3(-0.026), vec3(0.026)).sub(d.mul(smoothstep(0.22, 0.61, abs(filmLum(d)))).mul(0.25)).mul(edgeGuard))

    // Top-of-screen far horizon in top-down screenUV is screenUV.y -> 0, so bottomUpY = 1 - screenUV.y
    const bottomUpY = screenUV.y.oneMinus()
    If(u.atmosphereStrength.greaterThan(0.001).and(h.lessThan(0.9998)), () => {
      const farBand = smoothstep(0.54, 1.0, bottomUpY)
      c.assign(mix(c, u.atmosphereColor, clamp(farBand.mul(farBand).mul(u.atmosphereStrength), 0.0, 0.26)))
    })

    c.assign(max(vec3(0.0), c.sub(0.193).mul(1.102).add(0.193)))
    c.assign(mix(vec3(filmLum(c)), c, 1.055))
    const centered = screenUV.sub(0.5)
    c.mulAssign(float(1.0).sub(u.vignetteStrength.mul(dot(centered, centered))))
    c.addAssign(vec3(0.011, 0.018, 0.023))

    If(u.fogActive.greaterThan(0.5).and(h.lessThan(0.9998)), () => {
      If(hasWorld.equal(0), () => {
        world.assign(filmWorld(screenUV, h))
      })
      c.assign(applyLoLFog(c, screenUV, h, world))
    })

    If(u.edgeFrameStrength.greaterThan(0.001), () => {
      const edgeD = abs(centered).mul(2.0)
      const topT = smoothstep(0.68, 1.0, bottomUpY)
      const botT = smoothstep(0.72, 1.0, screenUV.y)
      const sideT = smoothstep(0.64, 1.0, edgeD.x)
      const cornerT = smoothstep(0.56, 1.38, length(edgeD.mul(vec2(0.96, 1.02))))
      const topBand = topT.mul(sqrt(topT)).mul(0.56)
      const botBand = botT.mul(sqrt(botT)).mul(0.64)
      const sideBand = sideT.mul(sideT).mul(0.48)
      const cornerOval = cornerT.mul(cornerT).mul(0.58)
      const rim = clamp(max(max(topBand, botBand), max(sideBand, cornerOval)).add(cornerOval.mul(0.22)), 0.0, 0.82).mul(u.edgeFrameStrength)
      c.assign(mix(c, vec3(filmLum(c)).mul(vec3(0.84, 0.94, 1.02)), rim.mul(0.28)))
      c.assign(mix(c, vec3(0.014, 0.021, 0.022), rim))
    })

    return filmLinear(c)
  })())
}

export class EnvironmentComposite {
  #bloomScene = null
  #bloomCamera = null
  #bloomQuad = null
  #prefilterMat = null
  #blurMat = null
  #combineMat = null
  #bloomHalf = null
  #bloomQuarter = null
  #bloomUp = null
  #blackTex = null
  #dummyDepth = null
  #tmpColor = new T.Color()
  #u = null
  #upscalerMode = readInitialUpscalerMode()
  #upscaler = null
  #upscalerRenderer = null
  #upscalerFailed = false
  #upscalerConfiguredKey = ''
  #upscalerInitPending = false
  #filmTarget = null
  #presentTex = null
  #presentMat = null
  #presentScene = null
  #presentQuad = null
  #lastDisplayW = 0
  #lastDisplayH = 0
  #lastRenderW = 0
  #lastRenderH = 0

  constructor() {
    this.mirror = new PuddleReflection()
    this.#blackTex = makeBlackPixel()
    this.#dummyDepth = makeDummyDepth()

    this.#u = {
      imageMap: mutableTexture(this.#blackTex),
      zMap: mutableTexture(this.#dummyDepth),
      hdrBloomMap: mutableTexture(this.#blackTex),
      mirrorMap: mutableTexture(this.#blackTex),
      mirrorProjection: uniform(this.mirror.matrix),
      mirrorActive: uniform(0),
      px: uniform(new T.Vector2(1 / 1280, 1 / 720)),
      pxScale: uniform(1),
      hdrBloomStrength: uniform(0),
      atmosphereColor: uniform(new T.Color(0.184, 0.315, 0.414)),
      atmosphereStrength: uniform(0),
      edgeFrameStrength: uniform(0),
      inverseProjection: uniform(new T.Matrix4()),
      cameraWorld: uniform(new T.Matrix4()),
      viewProjection: uniform(new T.Matrix4()),
      viewDirection: uniform(new T.Vector3(0, -1, 0)),
      depthRange: uniform(1),
      vignetteStrength: uniform(0.56),
      fogActive: uniform(0),
      fogMap: mutableTexture(this.#blackTex),
      fogTexSize: uniform(new T.Vector2(640, 416)),
      fogMapSize: uniform(new T.Vector2(2560, 1664)),
      fogTime: uniform(0),
      // Surface uniforms mirrored from active coastal / storm environment
      noiseMap: mutableTexture(this.#blackTex),
      apronMap: mutableTexture(this.#blackTex),
      coastalLayout: mutableTexture(this.#blackTex),
      bayDepth: mutableTexture(this.#blackTex),
      stormField: mutableTexture(this.#blackTex),
      coastalMapSize: uniform(new T.Vector2(2560, 1664)),
      terrainTime: uniform(0),
      terrainWet: uniform(0),
      coastalSnow: uniform(0),
      filmDrift: uniform(new T.Vector2()),
      standingWater: uniform(0),
    }
    this.uniforms = this.#u

    this.material = buildFilmMaterial(this.#u, 'coastal')
    this.baseMaterial = buildFilmMaterial(this.#u, 'base')
    this.stormMaterial = null
    this.scene = new T.Scene()
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.material)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.size = new T.Vector2()

    const bloom = buildBloomMaterials(this.#blackTex)
    this.#prefilterMat = bloom.prefilterMat
    this.#blurMat = bloom.blurMat
    this.#combineMat = bloom.combineMat
    this.#bloomScene = new T.Scene()
    this.#bloomCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.#bloomQuad = new T.Mesh(new T.PlaneGeometry(2, 2), this.#prefilterMat)
    this.#bloomQuad.frustumCulled = false
    this.#bloomScene.add(this.#bloomQuad)

    this.#presentTex = mutableTexture(this.#blackTex)
    this.#presentMat = makeFullscreenMat(Fn(() => this.#presentTex.sample(screenUV).level(0).rgb)())
    this.#presentScene = new T.Scene()
    this.#presentQuad = new T.Mesh(new T.PlaneGeometry(2, 2), this.#presentMat)
    this.#presentQuad.frustumCulled = false
    this.#presentScene.add(this.#presentQuad)
  }

  get upscalerMode() {
    return this.#upscalerMode
  }

  get upscalerReady() {
    return Boolean(this.#upscaler?.isReady)
  }

  setUpscalerMode(mode) {
    const next = mode in UPSCALER_MODES ? mode : 'off'
    if (next === this.#upscalerMode) return
    this.#upscalerMode = next
    this.#upscalerConfiguredKey = ''
  }

  upscalerInfo(renderer) {
    const webgpu = isWebGPUBackend(renderer)
    const device = webgpu ? renderer?.backend?.device : null
    const supported = Boolean(webgpu && device && !this.#upscalerFailed && Upscaler.isSupported(device))
    const active = Boolean(supported && this.#upscalerMode !== 'off' && this.#upscaler?.isReady)
    return {
      backend: getBackendLabel(renderer),
      supported,
      mode: supported ? this.#upscalerMode : 'off',
      active,
      preparing: Boolean(supported && this.#upscalerMode !== 'off' && this.#upscalerInitPending && !active),
      renderWidth: this.#lastRenderW || this.target?.width || 0,
      renderHeight: this.#lastRenderH || this.target?.height || 0,
      displayWidth: this.#lastDisplayW || this.target?.width || 0,
      displayHeight: this.#lastDisplayH || this.target?.height || 0,
    }
  }

  #resolveUpscaler(renderer, displayW, displayH) {
    this.#lastDisplayW = displayW
    this.#lastDisplayH = displayH
    const qualityMode = UPSCALER_MODES[this.#upscalerMode]
    if (!qualityMode || this.#upscalerFailed || !isWebGPUBackend(renderer)) {
      this.#lastRenderW = displayW
      this.#lastRenderH = displayH
      return {active: false, renderW: displayW, renderH: displayH}
    }
    const device = renderer?.backend?.device
    if (!device || !Upscaler.isSupported(device)) {
      this.#lastRenderW = displayW
      this.#lastRenderH = displayH
      return {active: false, renderW: displayW, renderH: displayH}
    }
    if (this.#upscaler && this.#upscalerRenderer !== renderer) {
      this.#upscaler.dispose()
      this.#upscaler = null
      this.#upscalerConfiguredKey = ''
    }
    if (!this.#upscaler) {
      try {
        this.#upscaler = new Upscaler({renderer})
        this.#upscalerRenderer = renderer
        this.#upscaler.settings.sharpness = 0.25
      } catch (err) {
        this.#upscalerFailed = true
        console.warn('[EnvironmentComposite] Upscaler creation failed:', err)
        this.#lastRenderW = displayW
        this.#lastRenderH = displayH
        return {active: false, renderW: displayW, renderH: displayH}
      }
    }
    const cfgKey = `${displayW}x${displayH}:${qualityMode}`
    if (this.#upscalerConfiguredKey !== cfgKey) {
      try {
        this.#upscaler.configure({
          displayWidth: displayW,
          displayHeight: displayH,
          qualityMode,
          path: 'spatial',
        })
        this.#upscaler.settings.sharpness = 0.25
        this.#upscalerConfiguredKey = cfgKey
        this.#presentTex.value = this.#upscaler.outputTexture
        if (!this.#upscaler.isReady && !this.#upscalerInitPending) {
          this.#upscalerInitPending = true
          this.#upscaler.init().catch(err => {
            this.#upscalerFailed = true
            console.warn('[EnvironmentComposite] Upscaler init failed:', err)
          }).finally(() => {
            this.#upscalerInitPending = false
          })
        }
      } catch (err) {
        this.#upscalerFailed = true
        console.warn('[EnvironmentComposite] Upscaler configure failed:', err)
        this.#lastRenderW = displayW
        this.#lastRenderH = displayH
        return {active: false, renderW: displayW, renderH: displayH}
      }
    }
    if (!this.#upscaler.isReady) {
      this.#lastRenderW = displayW
      this.#lastRenderH = displayH
      return {active: false, renderW: displayW, renderH: displayH}
    }
    const renderW = Math.max(1, this.#upscaler.renderWidth)
    const renderH = Math.max(1, this.#upscaler.renderHeight)
    this.#lastRenderW = renderW
    this.#lastRenderH = renderH
    return {active: true, renderW, renderH}
  }

  #ensureFilmTarget(width, height) {
    if (!this.#filmTarget) {
      this.#filmTarget = createRenderTarget(width, height, {
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        type: T.HalfFloatType,
      })
      this.#filmTarget.samples = 0
    } else if (this.#filmTarget.width !== width || this.#filmTarget.height !== height) {
      this.#filmTarget.setSize(width, height)
    }
    return this.#filmTarget
  }

  #syncSurfaceUniforms(surfaceUniforms) {
    if (!surfaceUniforms) return
    const u = this.#u
    const syncTex = key => {
      const val = surfaceUniforms[key]?.value
      if (val) u[key].value = val
    }
    syncTex('noiseMap')
    syncTex('apronMap')
    syncTex('coastalLayout')
    syncTex('bayDepth')
    syncTex('stormField')
    if (surfaceUniforms.coastalMapSize?.value) u.coastalMapSize.value.copy(surfaceUniforms.coastalMapSize.value)
    if (surfaceUniforms.filmDrift?.value) u.filmDrift.value.copy(surfaceUniforms.filmDrift.value)
    if (surfaceUniforms.terrainTime !== undefined) u.terrainTime.value = surfaceUniforms.terrainTime.value ?? 0
    if (surfaceUniforms.terrainWet !== undefined) u.terrainWet.value = surfaceUniforms.terrainWet.value ?? 0
    if (surfaceUniforms.coastalSnow !== undefined) u.coastalSnow.value = surfaceUniforms.coastalSnow.value ?? 0
    if (surfaceUniforms.standingWater !== undefined) u.standingWater.value = surfaceUniforms.standingWater.value ?? 0
  }

  ensureTarget(renderer, overrideW = 0, overrideH = 0) {
    renderer.getDrawingBufferSize(this.size)
    const width = Math.max(1, Math.round(overrideW || this.size.x))
    const height = Math.max(1, Math.round(overrideH || this.size.y))
    const useFloat = supportsHalfFloat(renderer)
    const rtType = useFloat ? T.HalfFloatType : T.UnsignedByteType
    if (!this.target) {
      this.target = createRenderTarget(width, height, {
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: true,
        type: rtType,
      })
      this.target.samples = getSampledDepthTargetSamples(renderer, 4)
      attachDepthTexture(this.target, width, height, T.UnsignedIntType)
    } else if (this.target.width !== width || this.target.height !== height) {
      this.target.setSize(width, height)
    }
    if (useFloat) {
      const hw = Math.max(2, width >> 1), hh = Math.max(2, height >> 1)
      const qw = Math.max(2, width >> 2), qh = Math.max(2, height >> 2)
      const opts = {minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, stencilBuffer: false, type: T.HalfFloatType}
      if (!this.#bloomHalf) {
        this.#bloomHalf = createRenderTarget(hw, hh, opts)
        this.#bloomQuarter = createRenderTarget(qw, qh, opts)
        this.#bloomUp = createRenderTarget(hw, hh, opts)
      } else if (this.#bloomHalf.width !== hw || this.#bloomHalf.height !== hh) {
        this.#bloomHalf.setSize(hw, hh)
        this.#bloomQuarter.setSize(qw, qh)
        this.#bloomUp.setSize(hw, hh)
      }
    }
    return this.target
  }

  #runHdrBloom(renderer, width, height) {
    if (!this.#bloomHalf || !this.#bloomQuarter || !this.#bloomUp) return this.#blackTex
    const hw = this.#bloomHalf.width, hh = this.#bloomHalf.height
    const qw = this.#bloomQuarter.width, qh = this.#bloomQuarter.height

    const pu = this.#prefilterMat.userData.u
    pu.srcMap.value = this.target.texture
    pu.texel.value.set(1 / width, 1 / height)
    this.#bloomQuad.material = this.#prefilterMat
    renderer.setRenderTarget(this.#bloomHalf)
    renderer.render(this.#bloomScene, this.#bloomCamera)

    const bu = this.#blurMat.userData.u
    bu.srcMap.value = this.#bloomHalf.texture
    bu.texel.value.set(1 / hw, 1 / hh)
    bu.spread.value = 1.5
    this.#bloomQuad.material = this.#blurMat
    renderer.setRenderTarget(this.#bloomQuarter)
    renderer.render(this.#bloomScene, this.#bloomCamera)

    const cu = this.#combineMat.userData.u
    cu.wideMap.value = this.#bloomQuarter.texture
    cu.tightMap.value = this.#bloomHalf.texture
    cu.texel.value.set(1 / qw, 1 / qh)
    this.#bloomQuad.material = this.#combineMat
    renderer.setRenderTarget(this.#bloomUp)
    renderer.render(this.#bloomScene, this.#bloomCamera)
    return this.#bloomUp.texture
  }

  #updateAtmosphere(whitebox, envSettings) {
    const u = this.#u
    if (whitebox || !envSettings) {
      u.atmosphereStrength.value = 0
      u.hdrBloomStrength.value = whitebox ? 0.48 : 0.72
      u.edgeFrameStrength.value = whitebox ? 0.55 : 0.45
      return
    }
    const style = envSettings.style
    const pal = ATMOSPHERE_PALETTES[style] ?? ATMOSPHERE_PALETTES.default
    u.atmosphereColor.value.setRGB(pal[0], pal[1], pal[2])
    const weather = envSettings.weather ?? 'clear'
    const intensity = Math.max(0, Math.min(1, envSettings.intensity ?? 0.75))
    let strength = 0.095
    let frame = 1.0
    if (weather === 'rain') {
      u.atmosphereColor.value.lerp(this.#tmpColor.setRGB(0.184, 0.315, 0.414), 0.55)
      strength = 0.10 + 0.085 * intensity
      frame = 1.06
    } else if (weather === 'snow') {
      u.atmosphereColor.value.lerp(this.#tmpColor.setRGB(0.54, 0.65, 0.76), 0.62)
      strength = 0.09 + 0.065 * intensity
    } else if (weather === 'sand') {
      u.atmosphereColor.value.lerp(this.#tmpColor.setRGB(0.50, 0.36, 0.20), 0.68)
      strength = 0.11 + 0.10 * intensity
      frame = 1.06
    }
    if (style === 'volcanic' || style === 'twilight') frame = Math.max(frame, 1.06)
    u.atmosphereStrength.value = strength
    u.hdrBloomStrength.value = 0.76
    u.edgeFrameStrength.value = frame
  }

  render(renderer, scene, camera, surfaceUniforms = null, casters = null, actors = [], whitebox = false, fog = null, envSettings = null) {
    if (surfaceUniforms?.stormField && !this.stormMaterial) {
      this.stormMaterial = buildFilmMaterial(this.#u, 'storm')
    }
    this.quad.material = !surfaceUniforms ? this.baseMaterial : surfaceUniforms.stormField ? this.stormMaterial : this.material
    renderer.getDrawingBufferSize(this.size)
    const displayW = Math.max(1, Math.round(this.size.x))
    const displayH = Math.max(1, Math.round(this.size.y))
    const upState = this.#resolveUpscaler(renderer, displayW, displayH)
    this.ensureTarget(renderer, upState.renderW, upState.renderH)
    const width = this.target.width, height = this.target.height
    const u = this.#u
    this.#syncSurfaceUniforms(surfaceUniforms)
    u.vignetteStrength.value = whitebox ? 0.34 : 0.64
    u.pxScale.value = Math.max(0.85, Math.min(1.85, height / 1080))
    this.#updateAtmosphere(whitebox, envSettings)
    const fogOn = Boolean(fog?.active && fog.map)
    u.fogActive.value = fogOn ? 1 : 0
    if (fogOn) {
      u.fogMap.value = fog.map
      u.fogTexSize.value.copy(fog.texSize)
      u.fogMapSize.value.copy(fog.mapSize)
      u.fogTime.value = fog.time
    }
    u.imageMap.value = this.target.texture
    u.zMap.value = this.target.depthTexture
    u.px.value.set(1 / width, 1 / height)
    const previous = getOutputRenderTarget(renderer, this.target)
    const prevTone = renderer.toneMapping
    renderer.toneMapping = T.NoToneMapping
    try {
      renderer.setRenderTarget(this.target)
      renderer.clear()
      renderer.render(scene, camera)
      // Read camera matrices AFTER renderer.render(scene, camera) so WebGPURenderer has synchronized
      // camera.coordinateSystem & camera.projectionMatrix for the active backend.
      u.inverseProjection.value.copy(camera.projectionMatrixInverse)
      u.cameraWorld.value.copy(camera.matrixWorld)
      u.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      camera.getWorldDirection(u.viewDirection.value)
      u.depthRange.value = camera.far - camera.near

      u.hdrBloomMap.value = this.#runHdrBloom(renderer, width, height)
      const mirrorOn = Boolean(surfaceUniforms && casters)
      u.mirrorActive.value = mirrorOn ? 1 : 0
      if (mirrorOn) u.mirrorMap.value = this.mirror.capture(renderer, scene, camera, casters, actors, this.size)
      if (upState.active && !previous) {
        const filmRT = this.#ensureFilmTarget(width, height)
        renderer.setRenderTarget(filmRT)
        renderer.render(this.scene, this.camera)
        renderer.setRenderTarget(null)
        this.#upscaler.dispatch({color: filmRT.texture}, camera)
        this.#presentTex.value = this.#upscaler.outputTexture
        renderer.render(this.#presentScene, this.camera)
      } else {
        renderer.setRenderTarget(previous)
        renderer.render(this.scene, this.camera)
      }
    } finally {
      renderer.setRenderTarget(previous)
      renderer.toneMapping = prevTone
    }
  }

  dispose() {
    this.mirror.dispose()
    this.#upscaler?.dispose()
    this.#upscaler = null
    this.#upscalerRenderer = null
    this.#filmTarget?.dispose()
    this.#presentQuad?.geometry.dispose()
    this.#presentMat?.dispose()
    this.#presentScene?.clear()
    this.target?.dispose()
    this.#bloomHalf?.dispose()
    this.#bloomQuarter?.dispose()
    this.#bloomUp?.dispose()
    this.#blackTex?.dispose()
    this.#dummyDepth?.dispose()
    this.#bloomQuad?.geometry.dispose()
    this.#prefilterMat?.dispose()
    this.#blurMat?.dispose()
    this.#combineMat?.dispose()
    this.#bloomScene?.clear()
    this.quad.geometry.dispose()
    this.material.dispose()
    this.baseMaterial.dispose()
    this.stormMaterial?.dispose()
    this.scene.clear()
  }
}
