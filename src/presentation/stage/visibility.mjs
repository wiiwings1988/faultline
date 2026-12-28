import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture, attribute, varying, positionLocal, screenUV,
  float, vec2, vec3, vec4,
  mix, smoothstep, clamp, abs, fract, floor, pow, max, dot, length,
  If, Discard, select,
} from 'three/tsl'
import {isAllyOfViewer, mapSize, sightRadius, stormRegion, hasRelief} from '../../domain/shared.ts'
import {SC2_TERRAN_STATS, isSc2Kind} from '../../units/sc2-terran.ts'
import {createRenderTarget, mutableTexture} from './renderer.mjs'

const MAX_CASTERS = 640
const HEIGHT_MIN = -64
const HEIGHT_SPAN = 384 // Encodes [-64 .. +320] world height into 8-bit hardware-filterable R channel

// --- Shared TSL helpers for League-of-Legends Depth-Reconstructed Fog of War ---
const lolFogHash21 = Fn(([pIn]) => {
  const p = fract(pIn.mul(vec2(127.1, 311.7))).toVar()
  p.addAssign(dot(p, p.add(34.23)))
  return fract(p.x.mul(p.y))
})

const lolFogNoise = Fn(([p]) => {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)))
  return mix(
    mix(lolFogHash21(i), lolFogHash21(i.add(vec2(1.0, 0.0))), u.x),
    mix(lolFogHash21(i.add(vec2(0.0, 1.0))), lolFogHash21(i.add(vec2(1.0, 1.0))), u.x),
    u.y,
  )
})

function sampleBicubicRG(fogMapNode, uvIn, texSize) {
  const coord = uvIn.mul(texSize).sub(0.5)
  const base = floor(coord)
  const f = coord.sub(base)
  const f2 = f.mul(f)
  const f3 = f2.mul(f)

  const omf = vec2(1.0).sub(f)
  const w0 = omf.mul(omf).mul(omf).div(6.0)
  const w1 = f3.mul(3.0).sub(f2.mul(6.0)).add(4.0).div(6.0)
  const w2 = f3.mul(-3.0).add(f2.mul(3.0)).add(f.mul(3.0)).add(1.0).div(6.0)
  const w3 = f3.div(6.0)

  const g0 = w0.add(w1)
  const g1 = w2.add(w3)
  const h0 = base.sub(0.5).add(w1.div(max(g0, vec2(1e-5)))).div(texSize)
  const h1 = base.add(1.5).add(w3.div(max(g1, vec2(1e-5)))).div(texSize)

  const t00 = fogMapNode.sample(vec2(h0.x, h0.y)).level(0).rg
  const t10 = fogMapNode.sample(vec2(h1.x, h0.y)).level(0).rg
  const t01 = fogMapNode.sample(vec2(h0.x, h1.y)).level(0).rg
  const t11 = fogMapNode.sample(vec2(h1.x, h1.y)).level(0).rg

  return mix(mix(t00, t10, g1.x), mix(t01, t11, g1.x), g1.y)
}

/**
 * Shared League of Legends PC (Summoner's Rift) Depth-Reconstructed Fog of War TSL builder.
 * Expects `filmWorld(screenUvNode, rawDepthNode)` returning world-space `vec3`, and operates
 * on perceptual display-sRGB `sceneCol` (`[0..1]`) right before linear output conversion.
 */
export function createLoLFogTsl({fogMap, fogTexSize, fogMapSize, fogTime}, filmWorld) {
  return Fn(([sceneCol, suv, rawDepth, worldPos, historyCol = sceneCol]) => {
    const out = sceneCol.toVar()
    // Off-platform pixels look past the floating tactical slab into the 3D orbital skybox.
    If(rawDepth.lessThan(0.9998), () => {
      // Stamp shader puts worldZ=0 at ndc.y=+1 (top of RenderTarget => TSL sample UV y=0),
      // and worldZ=mapH at ndc.y=-1 (bottom of RenderTarget => TSL sample UV y=1).
      const baseUv = vec2(worldPos.x.div(fogMapSize.x), worldPos.z.div(fogMapSize.y))
      const raw0 = sampleBicubicRG(fogMap, clamp(baseUv, 0.0, 1.0), fogTexSize).toVar()
      const outDelta = max(max(worldPos.xz.negate(), worldPos.xz.sub(fogMapSize)), vec2(0.0))
      const borderAtten = float(1.0).sub(smoothstep(20.0, 260.0, length(outDelta)))
      raw0.mulAssign(vec2(borderAtten, mix(0.26, 1.0, borderAtten)))

      // 100% untouched sunlit battlefield inside active vision core
      If(raw0.x.lessThan(0.996), () => {
        const p = worldPos.xz.mul(0.0066)
        const n1 = lolFogNoise(p.add(vec2(fogTime.mul(0.052), fogTime.mul(0.031))))
        const n2 = lolFogNoise(p.mul(1.82).add(vec2(fogTime.mul(-0.041), fogTime.mul(0.047))).add(vec2(5.2, 1.3)))
        const warp = vec2(n1, n2).sub(0.5).mul(1.18)

        const billow = lolFogNoise(p.mul(1.32).add(warp).add(vec2(fogTime.mul(0.028), fogTime.mul(-0.021))))
        const wisp = lolFogNoise(p.mul(3.35).sub(warp.mul(0.72)).add(vec2(fogTime.mul(-0.066), fogTime.mul(0.049))))
        const mist = billow.mul(0.63).add(wisp.mul(0.37))
        const mistSigned = mist.sub(0.5)

        const edgeMask0 = max(
          float(4.0).mul(raw0.x).mul(float(1.0).sub(raw0.x)),
          float(4.0).mul(raw0.y).mul(float(1.0).sub(raw0.y)).mul(float(1.0).sub(raw0.x)),
        )
        const rawFog = raw0.toVar()
        If(edgeMask0.greaterThan(0.001), () => {
          const warpedUv = clamp(baseUv.add(warp.mul(vec2(22.0).div(max(fogMapSize, vec2(1.0)))).mul(edgeMask0)), 0.0, 1.0)
          rawFog.assign(mix(raw0, sampleBicubicRG(fogMap, warpedUv, fogTexSize), clamp(edgeMask0.mul(1.25), 0.0, 1.0)))
        })

        const rawVis = clamp(rawFog.x, 0.0, 1.0)
        const rawHist = clamp(max(rawFog.y, rawVis), 0.0, 1.0)

        const visBand = float(4.0).mul(rawVis).mul(float(1.0).sub(rawVis))
        const histBand = float(4.0).mul(rawHist).mul(float(1.0).sub(rawHist))

        const vis = smoothstep(0.17, 0.90, rawVis.add(mistSigned.mul(0.25).mul(visBand)))
        const hist = max(smoothstep(0.15, 0.90, rawHist.add(mistSigned.mul(0.22).mul(histBand))), vis)

        // Zone 2: Unexplored Abyssal Shroud (computed only when hist < 0.999)
        const unexploredCol = vec3(0.0).toVar()
        If(hist.lessThan(0.999), () => {
          const pNear = filmWorld(suv, float(0.0))
          const pFar = filmWorld(suv, float(1.0))
          const dir = pFar.sub(pNear)
          const t = select(abs(dir.y).greaterThan(1e-5), pNear.y.negate().div(dir.y), float(0.0))
          const shroudPos = pNear.add(dir.mul(t))
          const sp = shroudPos.xz.mul(0.0056)
          const sn1 = lolFogNoise(sp.add(vec2(fogTime.mul(0.038), fogTime.mul(0.024))))
          const sn2 = lolFogNoise(sp.mul(1.76).add(vec2(fogTime.mul(-0.031), fogTime.mul(0.036))).add(vec2(3.7, 8.1)))
          const swarp = vec2(sn1, sn2).sub(0.5).mul(0.95)
          const sBillow = lolFogNoise(sp.mul(1.24).add(swarp).add(vec2(fogTime.mul(0.022), fogTime.mul(-0.017))))
          const sWisp = lolFogNoise(sp.mul(2.85).sub(swarp.mul(0.65)).add(vec2(fogTime.mul(-0.048), fogTime.mul(0.037))))
          const cloudCrest = smoothstep(0.24, 0.88, sBillow.mul(0.68).add(sWisp.mul(0.32)))
          unexploredCol.assign(mix(vec3(0.010, 0.015, 0.026), vec3(0.024, 0.040, 0.068), cloudCrest))
        })

        If(hist.lessThanEqual(0.0005).and(vis.lessThanEqual(0.0005)), () => {
          out.assign(unexploredCol)
        }).Else(() => {
          // Zone 1: Explored Tactical Fog
          // Do not apply the visible-field contrast or split tint again
          // to the explored ground or use it to drive the shroud rim.
          const luma = dot(historyCol, vec3(0.238, 0.654, 0.108))
          const desat = mix(historyCol, vec3(luma), 0.76)
          const nocturnalCurve = pow(max(desat, vec3(0.0)), vec3(1.26))
          const moonTint = mix(vec3(0.22, 0.33, 0.49), vec3(0.29, 0.42, 0.60), billow)
          const exploredCol = nocturnalCurve.mul(moonTint).toVar()

          const valleyFactor = float(1.0).sub(smoothstep(-6.0, 62.0, worldPos.y))
          const valleyMistMask = float(0.30).add(valleyFactor.mul(0.70)).mul(smoothstep(0.26, 0.88, mist))
          const valleyMistCol = mix(vec3(0.048, 0.094, 0.152), vec3(0.084, 0.156, 0.236), wisp)
          exploredCol.assign(mix(exploredCol, valleyMistCol.add(exploredCol.mul(0.46)), valleyMistMask.mul(0.44)))
          exploredCol.addAssign(vec3(0.016, 0.031, 0.054).mul(float(0.65).add(billow.mul(0.35))))

          const foggedCol = mix(unexploredCol, exploredCol, hist).toVar()

          // Zone 3: Volumetric Penumbra Depth Trough & Hextech-Moonlit Mist Rim
          const outerTrough = smoothstep(0.04, 0.24, vis).mul(float(1.0).sub(smoothstep(0.24, 0.62, vis)))
          foggedCol.mulAssign(float(1.0).sub(outerTrough.mul(0.24).mul(float(0.62).add(billow.mul(0.38)))))

          const finalCol = mix(foggedCol, sceneCol, vis).toVar()

          const activeRim = pow(clamp(float(4.0).mul(vis).mul(float(1.0).sub(vis)), 0.0, 1.0), 1.55)
          const wispCrest = smoothstep(0.22, 0.88, wisp.mul(0.58).add(billow.mul(0.42)))
          const rimVeilCol = mix(vec3(0.052, 0.128, 0.225), vec3(0.112, 0.236, 0.356), wispCrest)
          finalCol.addAssign(rimVeilCol.mul(activeRim).mul(float(0.42).add(wispCrest.mul(0.46))).mul(float(1.0).sub(clamp(luma, 0.0, 1.0).mul(0.35))))

          const shroudRim = pow(clamp(float(4.0).mul(hist).mul(float(1.0).sub(hist)), 0.0, 1.0), 1.60).mul(float(1.0).sub(vis))
          finalCol.addAssign(vec3(0.024, 0.052, 0.098).mul(shroudRim).mul(float(0.42).add(billow.mul(0.58))))

          out.assign(clamp(finalCol, vec3(0.0), vec3(1.0)))
        })
      })
    })
    return out
  })
}

// Legacy GLSL string export retained for external references if any.
export const lolFogShaderChunk = ''

function makeFogTarget(w, h) {
  return createRenderTarget(w, h, {
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    wrapS: T.ClampToEdgeWrapping,
    wrapT: T.ClampToEdgeWrapping,
    format: T.RGBAFormat,
    type: T.UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
  })
}

function makeFlatHeightTex() {
  const zero = Math.round(((0 - HEIGHT_MIN) / HEIGHT_SPAN) * 255)
  const data = new Uint8Array([zero, 0, 0, 255])
  const tex = new T.DataTexture(data, 1, 1, T.RGBAFormat)
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

function makeBlackTex() {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, T.RGBAFormat)
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

function bakeReliefHeightTex(region, width, height) {
  const S = 512
  const data = new Uint8Array(S * S * 4)
  for (let iy = 0; iy < S; iy++) {
    const wz = (1 - (iy + 0.5) / S) * height
    for (let ix = 0; ix < S; ix++) {
      const wx = ((ix + 0.5) / S) * width
      const h = region.heightAt(wx, wz)
      const norm = Math.max(0, Math.min(255, Math.round(((h - HEIGHT_MIN) / HEIGHT_SPAN) * 255)))
      const idx = (iy * S + ix) * 4
      data[idx] = norm
      data[idx + 1] = norm
      data[idx + 2] = norm
      data[idx + 3] = 255
    }
  }
  const tex = new T.DataTexture(data, S, S, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

/**
 * League of Legends PC (Summoner's Rift) Style Depth-Reconstructed GPU Fog of War (WebGPU + WebGL2 TSL).
 */
export class Visibility {
  #rawVisionTarget = null
  #rawHistoryTarget = null
  #blurTempTarget = null
  #blurredFogTarget = null

  #heightTex = makeFlatHeightTex()
  #flatHeightTex = this.#heightTex
  #dummyTex = makeBlackTex()
  #texSize = new T.Vector2(640, 416)
  #mapSize = new T.Vector2(2560, 1664)
  #time = 0

  #passCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  #decayScene = new T.Scene()
  #decayMat = null
  #uDecayStep = uniform(0.08)

  #stampScene = new T.Scene()
  #stampGeo = null
  #stampAttr = null
  #stampBuf = new Float32Array(MAX_CASTERS * 4)
  #stampMat = null
  #uHeightTex = null
  #uMapSize = uniform(new T.Vector2(2560, 1664))
  #uPadFactor = uniform(1.06)
  #uInnerRatio = uniform(0.88)
  #uOuterRatio = uniform(1.03)
  #uCheckCliff = uniform(0)

  #blurScene = new T.Scene()
  #blurQuad = null
  #blurCombineHMat = null
  #blurRgMat = null
  #uVisTex = null
  #uHistTex = null
  #uStepX = uniform(1 / 640)
  #uInputTex = null
  #uAxisStep = uniform(new T.Vector2(0, 1 / 416))

  #clearRequested = true
  #snapDecay = false
  #blurPending = false
  #lastTick = 0
  #historyQueue = []
  #lastSweeps = []
  #lastLingering = []
  #hasSc2Units = false
  #lastDrawNow = null
  #prevStampBuf = new Float32Array(MAX_CASTERS * 4)
  #prevCount = -1
  #prevCheckElevation = null
  #decayRemaining = 0.36
  #tmpClearColor = new T.Color()
  #fogState = {active: false, map: null, texSize: this.#texSize, mapSize: this.#mapSize, time: 0}

  constructor(_scene) {
    // Preserves Stage's `this.visibility.mesh.visible` contract for GM `fogVisible` & `overview()` toggles
    this.mesh = {visible: true}
    this.#initGpuPasses()
    this.setMap('training')
  }

  #initGpuPasses() {
    this.#uHeightTex = mutableTexture(this.#heightTex)
    this.#uVisTex = mutableTexture(this.#dummyTex)
    this.#uHistTex = mutableTexture(this.#dummyTex)
    this.#uInputTex = mutableTexture(this.#dummyTex)

    // 1. Decay pass (ReverseSubtractEquation: dst = max(0, dst - step))
    this.#decayMat = new MeshBasicNodeMaterial({
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      transparent: true,
      blending: T.CustomBlending,
      blendEquation: T.ReverseSubtractEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      blendEquationAlpha: T.ReverseSubtractEquation,
      blendSrcAlpha: T.OneFactor,
      blendDstAlpha: T.OneFactor,
    })
    this.#decayMat.vertexNode = vec4(positionLocal.xy, 0.0, 1.0)
    this.#decayMat.colorNode = vec3(this.#uDecayStep)
    this.#decayMat.opacityNode = this.#uDecayStep
    const decayQuad = new T.Mesh(new T.PlaneGeometry(2, 2), this.#decayMat)
    decayQuad.frustumCulled = false
    this.#decayScene.add(decayQuad)

    // 2. Instanced vision/history caster stamp pass (MaxEquation)
    const baseQuad = new T.PlaneGeometry(2, 2)
    const instGeo = new T.InstancedBufferGeometry()
    instGeo.index = baseQuad.index
    instGeo.attributes.position = baseQuad.attributes.position
    instGeo.attributes.uv = baseQuad.attributes.uv
    this.#stampAttr = new T.InstancedBufferAttribute(this.#stampBuf, 4)
    this.#stampAttr.setUsage(T.DynamicDrawUsage)
    instGeo.setAttribute('aCaster', this.#stampAttr)
    instGeo.instanceCount = 0
    this.#stampGeo = instGeo

    const aCaster = attribute('aCaster', 'vec4')
    const reach = aCaster.z.mul(this.#uPadFactor)
    const worldXZVert = vec2(aCaster.x.add(positionLocal.x.mul(reach)), aCaster.y.sub(positionLocal.y.mul(reach)))
    const stampClipUv = vec2(worldXZVert.x.div(this.#uMapSize.x), float(1.0).sub(worldXZVert.y.div(this.#uMapSize.y)))
    const vWorldXZ = varying(worldXZVert, 'vFogWorldXZ')
    const vCaster = varying(aCaster, 'vFogCaster')

    const stampOut = Fn(() => {
      const radius = vCaster.z
      If(radius.lessThanEqual(0.5), () => { Discard() })
      const dist = length(vWorldXZ.sub(vCaster.xy))
      const radial = float(1.0).sub(smoothstep(radius.mul(this.#uInnerRatio), radius.mul(this.#uOuterRatio), dist))
      If(radial.lessThanEqual(0.001), () => { Discard() })

      const cliffMask = float(1.0).toVar()
      If(this.#uCheckCliff.greaterThan(0.5).and(vCaster.w.lessThan(50000.0)), () => {
        // uHeightTex is a DataTexture (flipY=false) where row 0 = worldZ=H, row S-1 = worldZ=0
        const hUv = clamp(vec2(vWorldXZ.x.div(this.#uMapSize.x), float(1.0).sub(vWorldXZ.y.div(this.#uMapSize.y))), 0.0, 1.0)
        const targetH = this.#uHeightTex.sample(hUv).level(0).r.mul(HEIGHT_SPAN).add(HEIGHT_MIN)
        cliffMask.assign(float(1.0).sub(smoothstep(vCaster.w.add(17.5), vCaster.w.add(26.5), targetH)))
        If(cliffMask.lessThanEqual(0.001), () => { Discard() })
      })
      const v = radial.mul(cliffMask)
      return vec4(v, v, v, v)
    })()

    this.#stampMat = new MeshBasicNodeMaterial({
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      transparent: true,
      blending: T.CustomBlending,
      blendEquation: T.MaxEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      blendEquationAlpha: T.MaxEquation,
      blendSrcAlpha: T.OneFactor,
      blendDstAlpha: T.OneFactor,
    })
    this.#stampMat.vertexNode = vec4(stampClipUv.mul(2.0).sub(1.0), 0.0, 1.0)
    this.#stampMat.colorNode = stampOut

    const stampMesh = new T.Mesh(instGeo, this.#stampMat)
    stampMesh.frustumCulled = false
    this.#stampScene.add(stampMesh)

    // 3. Separable 9-tap bilinear Gaussian blur: Pass 1H (combine rawVis + rawHist)
    const pairAt = uvCoord => {
      const clamped = clamp(uvCoord, vec2(0.0), vec2(1.0))
      const v = this.#uVisTex.sample(clamped).level(0).r
      const h = max(this.#uHistTex.sample(clamped).level(0).r, v)
      return vec2(v, h)
    }

    this.#blurCombineHMat = new MeshBasicNodeMaterial({
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: T.NoBlending,
    })
    this.#blurCombineHMat.vertexNode = vec4(positionLocal.xy, 0.0, 1.0)
    this.#blurCombineHMat.colorNode = Fn(() => {
      const d1 = vec2(this.#uStepX.mul(1.407333), 0.0)
      const d2 = vec2(this.#uStepX.mul(3.294215), 0.0)
      const sum = pairAt(screenUV).mul(0.204164)
        .add(pairAt(screenUV.add(d1)).add(pairAt(screenUV.sub(d1))).mul(0.304005))
        .add(pairAt(screenUV.add(d2)).add(pairAt(screenUV.sub(d2))).mul(0.093913))
      return vec3(sum.x, max(sum.y, sum.x), 0.0)
    })()

    // 4. Separable 9-tap bilinear Gaussian blur: RG ping-pong passes
    this.#blurRgMat = new MeshBasicNodeMaterial({
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: T.NoBlending,
    })
    this.#blurRgMat.vertexNode = vec4(positionLocal.xy, 0.0, 1.0)
    this.#blurRgMat.colorNode = Fn(() => {
      const d1 = this.#uAxisStep.mul(1.407333)
      const d2 = this.#uAxisStep.mul(3.294215)
      const s0 = this.#uInputTex.sample(screenUV).level(0).rg
      const s1a = this.#uInputTex.sample(clamp(screenUV.add(d1), vec2(0.0), vec2(1.0))).level(0).rg
      const s1b = this.#uInputTex.sample(clamp(screenUV.sub(d1), vec2(0.0), vec2(1.0))).level(0).rg
      const s2a = this.#uInputTex.sample(clamp(screenUV.add(d2), vec2(0.0), vec2(1.0))).level(0).rg
      const s2b = this.#uInputTex.sample(clamp(screenUV.sub(d2), vec2(0.0), vec2(1.0))).level(0).rg
      const sum = s0.mul(0.204164).add(s1a.add(s1b).mul(0.304005)).add(s2a.add(s2b).mul(0.093913))
      return vec3(sum.x, max(sum.y, sum.x), 0.0)
    })()

    this.#blurQuad = new T.Mesh(new T.PlaneGeometry(2, 2), this.#blurCombineHMat)
    this.#blurQuad.frustumCulled = false
    this.#blurScene.add(this.#blurQuad)
  }

  setMap(map) {
    const region = hasRelief(map) ? stormRegion(map) : undefined
    if (this.map === map && this.region === region) return
    this.region = region
    this.map = map
    const {width, height} = mapSize(map)
    const relief = !!region

    // 512px max covers 4096-5120 wu at ~8-10 wu/texel (finer than the 24 wu Gaussian blur),
    // cutting 36% blur fill-rate vs 640px while preserving smooth exploration edges.
    const maxDim = 512
    const aspect = width / Math.max(1, height)
    const texW = aspect >= 1 ? maxDim : Math.max(256, Math.round(maxDim * aspect))
    const texH = aspect >= 1 ? Math.max(256, Math.round(maxDim / aspect)) : maxDim

    this.#rawVisionTarget?.dispose()
    this.#rawHistoryTarget?.dispose()
    this.#blurTempTarget?.dispose()
    this.#blurredFogTarget?.dispose()

    this.#rawVisionTarget = makeFogTarget(texW, texH)
    this.#rawHistoryTarget = makeFogTarget(texW, texH)
    this.#blurTempTarget = makeFogTarget(texW, texH)
    this.#blurredFogTarget = makeFogTarget(texW, texH)

    this.#texSize.set(texW, texH)
    this.#mapSize.set(width, height)

    if (this.#heightTex && this.#heightTex !== this.#flatHeightTex) {
      this.#heightTex.dispose()
    }
    this.#heightTex = relief ? bakeReliefHeightTex(region, width, height) : this.#flatHeightTex
    this.#uHeightTex.value = this.#heightTex
    this.#uMapSize.value.set(width, height)

    this.#uVisTex.value = this.#rawVisionTarget.texture
    this.#uHistTex.value = this.#rawHistoryTarget.texture
    this.#uStepX.value = 1 / texW

    this.#clearRequested = true
    this.#historyQueue.length = 0
    this.#lastDrawNow = null
    this.#prevCount = -1
    this.#decayRemaining = 0.36
    this.#lastTickSig = ''
  }

  #lastTickSig = ''
  #viewerFrame = undefined

  #casterSig(entities, sweeps, lingering, frame) {
    let h1 = 2166136261 >>> 0
    let h2 = 0x9e3779b9 >>> 0
    let n = 0
    if (entities) {
      for (let i = 0; i < entities.length && n < MAX_CASTERS; i++) {
        const e = entities[i]
        if (!isAllyOfViewer(e.team, frame)) continue
        const r = sightRadius(e)
        if (!r) continue
        const qx = Math.round(e.x * 0.25)
        const qy = Math.round(e.y * 0.25)
        const qr = Math.round(r)
        h1 = Math.imul(h1 ^ qx, 16777619) >>> 0
        h1 = Math.imul(h1 ^ qy, 16777619) >>> 0
        h2 = Math.imul(h2 ^ ((qr << 1) | (e.flying ? 1 : 0)), 2246822519) >>> 0
        n++
      }
    }
    if (lingering) {
      for (let i = 0; i < lingering.length && n < MAX_CASTERS; i++) {
        const v = lingering[i]
        if (!isAllyOfViewer(v.team, frame) || !(v.r > 0)) continue
        h1 = Math.imul(h1 ^ Math.round(v.x * 2), 16777619) >>> 0
        h1 = Math.imul(h1 ^ Math.round(v.y * 2), 16777619) >>> 0
        h2 = Math.imul(h2 ^ Math.round(v.r), 2246822519) >>> 0
        n++
      }
    }
    if (sweeps) {
      for (let i = 0; i < sweeps.length && n < MAX_CASTERS; i++) {
        const s = sweeps[i]
        if (!isAllyOfViewer(s.team, frame) || !(s.r > 0)) continue
        h1 = Math.imul(h1 ^ Math.round(s.x * 2), 16777619) >>> 0
        h1 = Math.imul(h1 ^ Math.round(s.y * 2), 16777619) >>> 0
        h2 = Math.imul(h2 ^ Math.round(s.r), 2246822519) >>> 0
        n++
      }
    }
    return `${n}:${h1}:${h2}`
  }

  #packCasters(entities, sweeps, lingering, checkElevation, frame = this.#viewerFrame) {
    let count = 0
    const buf = this.#stampBuf
    const region = this.region

    if (entities) {
      for (let i = 0; i < entities.length && count < MAX_CASTERS; i++) {
        const e = entities[i]
        if (!isAllyOfViewer(e.team, frame)) continue
        const r = sightRadius(e)
        if (!r) continue
        const flying = e.flying ?? (isSc2Kind(e.kind) ? SC2_TERRAN_STATS[e.kind].flying : false)
        const viewerH = checkElevation && !flying && region ? region.heightAt(e.x, e.y) : 99999
        const o = count * 4
        buf[o] = e.x
        buf[o + 1] = e.y
        buf[o + 2] = r
        buf[o + 3] = viewerH
        count++
      }
    }

    if (lingering) {
      for (let i = 0; i < lingering.length && count < MAX_CASTERS; i++) {
        const v = lingering[i]
        if (!isAllyOfViewer(v.team, frame) || !(v.r > 0)) continue
        const viewerH = checkElevation && !v.flying && region ? region.heightAt(v.x, v.y) : 99999
        const o = count * 4
        buf[o] = v.x
        buf[o + 1] = v.y
        buf[o + 2] = v.r
        buf[o + 3] = viewerH
        count++
      }
    }

    if (sweeps) {
      for (let i = 0; i < sweeps.length && count < MAX_CASTERS; i++) {
        const s = sweeps[i]
        if (!isAllyOfViewer(s.team, frame) || !(s.r > 0)) continue
        const o = count * 4
        buf[o] = s.x
        buf[o + 1] = s.y
        buf[o + 2] = s.r
        buf[o + 3] = 99999
        count++
      }
    }

    return count
  }

  /** Record simulation tick snapshot (preserves exploration history across ticks even at 2x speed). */
  update(f) {
    this.#viewerFrame = f
    this.setMap(f.map ?? 'training')
    if (f.tick === 0 || f.tick < this.#lastTick) {
      this.#clearRequested = true
      this.#snapDecay = false
      this.#historyQueue.length = 0
      this.#lastTickSig = ''
    } else if (f.tick - this.#lastTick > 10) {
      this.#snapDecay = true
    }
    this.#lastTick = f.tick
    const campReveals = f.campaign?.reveals
    this.#lastSweeps = campReveals?.length
      ? [...(f.sweeps ?? []), ...campReveals]
      : (f.sweeps ?? [])
    this.#lastLingering = f.lingeringSight ?? []
    this.#hasSc2Units = f.gas !== undefined || this.#hasSc2Units || f.entities.some(e => isSc2Kind(e.kind))
    // Only enqueue history when vision casters actually changed so settled vision cleanly skips all 7 GPU passes.
    const sig = this.#casterSig(f.entities, this.#lastSweeps, this.#lastLingering, f)
    if (sig !== this.#lastTickSig || this.#clearRequested || this.#snapDecay) {
      this.#lastTickSig = sig
      if (this.#historyQueue.length < 48) {
        this.#historyQueue.push({entities: f.entities, sweeps: this.#lastSweeps, lingering: this.#lastLingering, frame: f})
      }
    }
  }

  /** Stage 0: Update 60/120 FPS revealer masks and run 2-iteration separable 9-tap Gaussian blur. */
  draw(renderer, poses, frame, time, nowMs, forceReveal = false) {
    if (!this.mesh || !this.#rawVisionTarget || !this.#rawHistoryTarget || !this.#blurredFogTarget) return
    if (frame) {
      this.#viewerFrame = frame
      this.setMap(frame.map ?? 'training')
      const campReveals = frame.campaign?.reveals
      this.#lastSweeps = campReveals?.length
        ? [...(frame.sweeps ?? []), ...campReveals]
        : (frame.sweeps ?? [])
      this.#lastLingering = frame.lingeringSight ?? []
    }

    this.#time = time

    const checkElevation = Boolean(this.region) && this.#hasSc2Units
    const activeEntities = poses ?? frame?.entities ?? []
    const liveCount = this.#packCasters(activeEntities, this.#lastSweeps, this.#lastLingering, checkElevation, frame ?? this.#viewerFrame)

    let castersChanged = liveCount !== this.#prevCount || checkElevation !== this.#prevCheckElevation
    if (!castersChanged) {
      const buf = this.#stampBuf
      const prev = this.#prevStampBuf
      for (let i = 0, len = liveCount * 4; i < len; i++) {
        if (Math.abs(buf[i] - prev[i]) > 0.05) {
          castersChanged = true
          break
        }
      }
    }

    // Do not lose exploration history or leave current vision stale while
    // revealed. Only the final blur is unobserved. Refresh it on the first
    // normal draw, even if the camera and all casters are stationary.
    const urgent = this.#clearRequested || this.#snapDecay || (this.#blurPending && !forceReveal)
    const mustRun = urgent || this.#historyQueue.length > 0
    if (mustRun || castersChanged) {
      this.#decayRemaining = 0.36
    }

    // Skip all FoW GPU passes when vision & exploration are completely settled.
    if (!mustRun && !castersChanged && this.#decayRemaining <= 0) {
      this.#lastDrawNow = nowMs
      return
    }

    // Cap non-urgent FoW GPU updates (including normal mining/walking history ticks) to ~15 Hz
    // (66 ms); exploration history stays lossless because #historyQueue buffers ticks until flush.
    if (!urgent && this.#lastDrawNow !== null && nowMs - this.#lastDrawNow < 66) {
      return
    }

    const dt = this.#lastDrawNow === null ? 0.016 : Math.max(0, Math.min(0.1, (nowMs - this.#lastDrawNow) * 0.001))
    this.#lastDrawNow = nowMs
    if (!mustRun && !castersChanged) {
      this.#decayRemaining = Math.max(0, this.#decayRemaining - dt)
    }

    this.#prevCount = liveCount
    this.#prevCheckElevation = checkElevation
    if (liveCount > 0) {
      this.#prevStampBuf.set(this.#stampBuf.subarray(0, liveCount * 4))
    }

    this.#uCheckCliff.value = checkElevation ? 1 : 0

    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    const prevShadowAuto = renderer.shadowMap.autoUpdate
    renderer.autoClear = false
    renderer.shadowMap.autoUpdate = false

    try {
      if (this.#clearRequested) {
        this.#clearRequested = false
        const prevColor = renderer.getClearColor(this.#tmpClearColor)
        const prevAlpha = renderer.getClearAlpha()
        renderer.setClearColor(0x000000, 0)
        for (const rt of [this.#rawHistoryTarget, this.#rawVisionTarget, this.#blurTempTarget, this.#blurredFogTarget]) {
          renderer.setRenderTarget(rt)
          renderer.clear(true, false, false)
        }
        renderer.setClearColor(prevColor, prevAlpha)
      } else {
        const stepVal = this.#snapDecay ? 1 : (dt > 0 ? Math.max(2 / 255, Math.min(1, dt / 0.24)) : 0)
        this.#snapDecay = false
        if (stepVal > 0) {
          this.#uDecayStep.value = stepVal
          renderer.setRenderTarget(this.#rawVisionTarget)
          renderer.render(this.#decayScene, this.#passCamera)
        }
      }

      // 2. Flush queued 20Hz simulation ticks into persistent history so fast units never leave gaps
      let packedLive = true
      if (this.#historyQueue.length > 0) {
        packedLive = false
        renderer.setRenderTarget(this.#rawHistoryTarget)
        this.#uInnerRatio.value = 0.90
        this.#uOuterRatio.value = 1.02
        for (const snap of this.#historyQueue) {
          const n = this.#packCasters(snap.entities, snap.sweeps, snap.lingering, checkElevation, snap.frame)
          if (n > 0) {
            this.#stampGeo.instanceCount = n
            this.#stampAttr.needsUpdate = true
            renderer.render(this.#stampScene, this.#passCamera)
          }
        }
        this.#historyQueue.length = 0
      }

      // 3. Stamp interpolated unit poses into BOTH active vision and persistent history
      const finalCount = packedLive ? liveCount : this.#packCasters(activeEntities, this.#lastSweeps, this.#lastLingering, checkElevation)
      if (finalCount > 0) {
        this.#stampGeo.instanceCount = finalCount
        this.#stampAttr.needsUpdate = true

        this.#uInnerRatio.value = 0.88
        this.#uOuterRatio.value = 1.03
        renderer.setRenderTarget(this.#rawVisionTarget)
        renderer.render(this.#stampScene, this.#passCamera)

        this.#uInnerRatio.value = 0.90
        this.#uOuterRatio.value = 1.02
        renderer.setRenderTarget(this.#rawHistoryTarget)
        renderer.render(this.#stampScene, this.#passCamera)
      }

      if (forceReveal) {
        this.#blurPending = true
        return
      }
      const invW = 1 / this.#texSize.x
      const invH = 1 / this.#texSize.y

      // Single 9-tap separable Gaussian pass at 512px with 1.45x texel stride matches the soft
      // fog edge while cutting 2 full-RT GPU render passes per FoW update.
      this.#blurQuad.material = this.#blurCombineHMat
      this.#uStepX.value = invW * 1.45
      renderer.setRenderTarget(this.#blurTempTarget)
      renderer.render(this.#blurScene, this.#passCamera)

      this.#blurQuad.material = this.#blurRgMat
      this.#uInputTex.value = this.#blurTempTarget.texture
      this.#uAxisStep.value.set(0, invH * 1.45)
      renderer.setRenderTarget(this.#blurredFogTarget)
      renderer.render(this.#blurScene, this.#passCamera)
      this.#blurPending = false
    } finally {
      renderer.setRenderTarget(prevTarget)
      renderer.autoClear = prevAutoClear
      renderer.shadowMap.autoUpdate = prevShadowAuto
    }
  }

  /** Fog state payload consumed by `EnvironmentComposite` across all battle maps (terrain & whitebox). */
  fogState(forceReveal = false) {
    this.#fogState.active = Boolean(!forceReveal && this.mesh?.visible && this.#blurredFogTarget)
    this.#fogState.map = this.#blurredFogTarget?.texture ?? null
    this.#fogState.texSize = this.#texSize
    this.#fogState.mapSize = this.#mapSize
    this.#fogState.time = this.#time
    return this.#fogState
  }

  dispose() {
    if (!this.mesh) return
    this.mesh = null

    this.#rawVisionTarget?.dispose()
    this.#rawHistoryTarget?.dispose()
    this.#blurTempTarget?.dispose()
    this.#blurredFogTarget?.dispose()

    if (this.#heightTex && this.#heightTex !== this.#flatHeightTex) {
      this.#heightTex.dispose()
    }
    this.#flatHeightTex.dispose()
    this.#dummyTex.dispose()

    for (const child of this.#decayScene.children) child.geometry?.dispose()
    for (const child of this.#blurScene.children) child.geometry?.dispose()
    this.#decayMat?.dispose()
    this.#stampGeo?.dispose()
    this.#stampMat?.dispose()
    this.#blurCombineHMat?.dispose()
    this.#blurRgMat?.dispose()
  }
}
