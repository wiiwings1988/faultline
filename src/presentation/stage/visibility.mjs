import * as T from 'three'
import {mapSize, sightRadius, stormRegion, hasRelief} from '../../domain/shared.ts'
import {SC2_TERRAN_STATS, isSc2Kind} from '../../units/sc2-terran.ts'

const MAX_CASTERS = 640
const HEIGHT_MIN = -64
const HEIGHT_SPAN = 384 // Encodes [-64 .. +320] world height into 8-bit hardware-filterable R channel

const QUAD_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const DECAY_FRAG = `
uniform float uDecayStep;
void main() {
  gl_FragColor = vec4(uDecayStep);
}
`

const STAMP_VERT = `
attribute vec4 aCaster; // x: worldX, y: worldZ, z: sightRadius, w: viewerHeight (99999 if flying/flat)
uniform vec2 uMapSize;
uniform float uPadFactor;
varying vec2 vWorldXZ;
varying vec4 vCaster;

void main() {
  vCaster = aCaster;
  float reach = aCaster.z * uPadFactor;
  // Negate position.y offset so flipping uv.y keeps positive 2D Jacobian (CCW front-facing winding)
  vec2 worldXZ = vec2(aCaster.x + position.x * reach, aCaster.y - position.y * reach);
  vWorldXZ = worldXZ;
  vec2 uv = vec2(worldXZ.x / uMapSize.x, 1.0 - worldXZ.y / uMapSize.y);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}
`

const STAMP_FRAG = `
uniform sampler2D uHeightTex;
uniform vec2 uMapSize;
uniform float uInnerRatio;
uniform float uOuterRatio;
uniform float uCheckCliff;
varying vec2 vWorldXZ;
varying vec4 vCaster;

void main() {
  float radius = vCaster.z;
  if (radius <= 0.5) discard;
  float dist = length(vWorldXZ - vCaster.xy);
  float radial = 1.0 - smoothstep(radius * uInnerRatio, radius * uOuterRatio, dist);
  if (radial <= 0.001) discard;

  float cliffMask = 1.0;
  if (uCheckCliff > 0.5 && vCaster.w < 50000.0) {
    vec2 hUv = clamp(vec2(vWorldXZ.x / uMapSize.x, 1.0 - vWorldXZ.y / uMapSize.y), 0.0, 1.0);
    float targetH = texture2D(uHeightTex, hUv).r * ${HEIGHT_SPAN.toFixed(1)} + (${HEIGHT_MIN.toFixed(1)});
    // Matches rule-layer visibleTo(): targetH <= viewerH + 24
    cliffMask = 1.0 - smoothstep(vCaster.w + 17.5, vCaster.w + 26.5, targetH);
    if (cliffMask <= 0.001) discard;
  }

  float v = radial * cliffMask;
  gl_FragColor = vec4(v, v, v, v);
}
`

// 5-fetch Hardware-Bilinear 9-Tap Separable Gaussian Blur (packs R = vision, G = explored history).
// Running two H+V ping-pong passes produces an exact 17x17 2D Gaussian kernel that fuses overlapping
// unit circles into liquid League-of-Legends metaball squad contours and softens cliff penumbras.
const BLUR_COMBINE_H_FRAG = `
uniform sampler2D uVisTex;
uniform sampler2D uHistTex;
uniform float uStepX;
varying vec2 vUv;

vec2 pairAt(vec2 uv) {
  float v = texture2D(uVisTex, uv).r;
  float h = max(texture2D(uHistTex, uv).r, v);
  return vec2(v, h);
}

void main() {
  vec2 d1 = vec2(1.407333 * uStepX, 0.0);
  vec2 d2 = vec2(3.294215 * uStepX, 0.0);
  vec2 sum = pairAt(vUv) * 0.204164
    + (pairAt(vUv + d1) + pairAt(vUv - d1)) * 0.304005
    + (pairAt(vUv + d2) + pairAt(vUv - d2)) * 0.093913;
  gl_FragColor = vec4(sum.x, max(sum.y, sum.x), 0.0, 1.0);
}
`

const BLUR_RG_FRAG = `
uniform sampler2D uInputTex;
uniform vec2 uAxisStep;
varying vec2 vUv;

void main() {
  vec2 d1 = uAxisStep * 1.407333;
  vec2 d2 = uAxisStep * 3.294215;
  vec2 sum = texture2D(uInputTex, vUv).rg * 0.204164
    + (texture2D(uInputTex, vUv + d1).rg + texture2D(uInputTex, vUv - d1).rg) * 0.304005
    + (texture2D(uInputTex, vUv + d2).rg + texture2D(uInputTex, vUv - d2).rg) * 0.093913;
  gl_FragColor = vec4(sum.x, max(sum.y, sum.x), 0.0, 1.0);
}
`

/**
 * Shared League of Legends PC (Summoner's Rift) Depth-Reconstructed Fog of War GLSL chunk.
 * Expects `filmWorld(vec2 uv, float z)` to be defined in the host fragment shader, and operates
 * on perceptual display-sRGB `sceneCol` (`[0..1]`) right before linear output conversion.
 */
export const lolFogShaderChunk = `
uniform bool fogActive;
uniform sampler2D fogMap;
uniform vec2 fogTexSize;
uniform vec2 fogMapSize;
uniform float fogTime;

// 4-tap Fast Bicubic B-Spline filter on dual RG channels (R = blurred vision, G = blurred history)
vec2 lolFog_sampleBicubicRG(sampler2D tex, vec2 uv, vec2 texSize) {
  vec2 coord = uv * texSize - 0.5;
  vec2 base = floor(coord);
  vec2 f = coord - base;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;

  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
  vec2 w2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0;
  vec2 w3 = f3 / 6.0;

  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = (base - 0.5 + w1 / max(g0, vec2(1e-5))) / texSize;
  vec2 h1 = (base + 1.5 + w3 / max(g1, vec2(1e-5))) / texSize;

  vec2 t00 = texture2D(tex, vec2(h0.x, h0.y)).rg;
  vec2 t10 = texture2D(tex, vec2(h1.x, h0.y)).rg;
  vec2 t01 = texture2D(tex, vec2(h0.x, h1.y)).rg;
  vec2 t11 = texture2D(tex, vec2(h1.x, h1.y)).rg;

  return mix(mix(t00, t10, g1.x), mix(t01, t11, g1.x), g1.y);
}

float lolFog_hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float lolFog_noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(lolFog_hash21(i), lolFog_hash21(i + vec2(1.0, 0.0)), u.x),
    mix(lolFog_hash21(i + vec2(0.0, 1.0)), lolFog_hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec3 lolFog_shroudPlanePos(vec2 screenUv) {
  vec3 pNear = filmWorld(screenUv, 0.0);
  vec3 pFar  = filmWorld(screenUv, 1.0);
  vec3 dir   = pFar - pNear;
  float t    = abs(dir.y) > 1e-5 ? (-pNear.y / dir.y) : 0.0;
  return pNear + dir * t;
}

vec3 applyLoLFogWorld(vec3 sceneCol, vec2 screenUv, float rawDepth, vec3 worldPos) {
  // Off-platform pixels look past the floating tactical slab into the 3D orbital skybox.
  bool hasGeometry = rawDepth < 0.9998;
  if (!hasGeometry) {
    return sceneCol;
  }

  vec2 baseUv = vec2(worldPos.x / fogMapSize.x, 1.0 - worldPos.z / fogMapSize.y);
  vec2 raw0 = lolFog_sampleBicubicRG(fogMap, clamp(baseUv, 0.0, 1.0), fogTexSize);
  vec2 outDelta = max(max(-worldPos.xz, worldPos.xz - fogMapSize), vec2(0.0));
  float borderAtten = 1.0 - smoothstep(20.0, 260.0, length(outDelta));
  raw0 *= vec2(borderAtten, mix(0.26, 1.0, borderAtten));

  // 100% untouched sunlit battlefield inside active vision core
  if (raw0.x >= 0.996) {
    return sceneCol;
  }

  // Domain-warped dual-layer curling Rift smoke tendrils on explored/border terrain
  vec2 p = worldPos.xz * 0.0066;
  float n1 = lolFog_noise(p + vec2(fogTime * 0.052, fogTime * 0.031));
  float n2 = lolFog_noise(p * 1.82 + vec2(-fogTime * 0.041, fogTime * 0.047) + vec2(5.2, 1.3));
  vec2 warp = (vec2(n1, n2) - 0.5) * 1.18;

  float billow = lolFog_noise(p * 1.32 + warp + vec2(fogTime * 0.028, -fogTime * 0.021));
  float wisp   = lolFog_noise(p * 3.35 - warp * 0.72 + vec2(-fogTime * 0.066, fogTime * 0.049));
  float mist   = billow * 0.63 + wisp * 0.37;
  float mistSigned = mist - 0.5;

  // Physically curl the vision & shroud UV boundary with organic smoke tendrils (confined strictly to edges)
  float edgeMask0 = max(
    4.0 * raw0.x * (1.0 - raw0.x),
    4.0 * raw0.y * (1.0 - raw0.y) * (1.0 - raw0.x)
  );
  vec2 rawFog = raw0;
  if (edgeMask0 > 0.001) {
    vec2 warpedUv = clamp(baseUv + warp * (22.0 / max(fogMapSize, vec2(1.0))) * edgeMask0, 0.0, 1.0);
    rawFog = mix(raw0, lolFog_sampleBicubicRG(fogMap, warpedUv, fogTexSize), min(1.0, edgeMask0 * 1.25));
  }

  float rawVis  = clamp(rawFog.x, 0.0, 1.0);
  float rawHist = clamp(max(rawFog.y, rawVis), 0.0, 1.0);

  float visBand  = 4.0 * rawVis * (1.0 - rawVis);
  float histBand = 4.0 * rawHist * (1.0 - rawHist);

  // Trim outer Gaussian blur tail (<0.17) so unscouted tall spires outside sightRadius never ghost-glow in black shroud
  float vis  = smoothstep(0.17, 0.90, rawVis  + mistSigned * 0.25 * visBand);
  float hist = smoothstep(0.15, 0.90, rawHist + mistSigned * 0.22 * histBand);
  hist = max(hist, vis);

  // --- Zone 2: Unexplored Abyssal Shroud (Sampled strictly on flat shroudPos.xz with ZERO zMap or sceneCol bleed) ---
  vec3 unexploredCol = vec3(0.0);
  if (hist < 0.999) {
    vec3 shroudPos = lolFog_shroudPlanePos(screenUv);
    vec2 sp = shroudPos.xz * 0.0056;
    float sn1 = lolFog_noise(sp + vec2(fogTime * 0.038, fogTime * 0.024));
    float sn2 = lolFog_noise(sp * 1.76 + vec2(-fogTime * 0.031, fogTime * 0.036) + vec2(3.7, 8.1));
    vec2 swarp = (vec2(sn1, sn2) - 0.5) * 0.95;
    float sBillow = lolFog_noise(sp * 1.24 + swarp + vec2(fogTime * 0.022, -fogTime * 0.017));
    float sWisp   = lolFog_noise(sp * 2.85 - swarp * 0.65 + vec2(-fogTime * 0.048, fogTime * 0.037));
    float cloudCrest = smoothstep(0.24, 0.88, sBillow * 0.68 + sWisp * 0.32);
    vec3 abyssDeep  = vec3(0.010, 0.015, 0.026);
    vec3 abyssCloud = vec3(0.024, 0.040, 0.068);
    unexploredCol = mix(abyssDeep, abyssCloud, cloudCrest);
  }

  if (hist <= 0.0005 && vis <= 0.0005) {
    return unexploredCol;
  }

  // --- Zone 1: Explored Tactical Fog (Summoner's Rift Nocturnal Moonlight + 3D Valley Mist) ---
  float luma = dot(sceneCol, vec3(0.238, 0.654, 0.108));
  // Strip 76% warm daylight saturation while preserving 3D rock/cliff/grid relief contrast
  vec3 desat = mix(sceneCol, vec3(luma), 0.76);
  vec3 nocturnalCurve = pow(max(desat, vec3(0.0)), vec3(1.26));
  vec3 moonTint = mix(vec3(0.22, 0.33, 0.49), vec3(0.29, 0.42, 0.60), billow);
  vec3 exploredCol = nocturnalCurve * moonTint;

  // Height-aware 3D valley mist: pools softly over low ground & riverbeds, letting high cliffs & roofs emerge
  float valleyFactor = 1.0 - smoothstep(-6.0, 62.0, worldPos.y);
  float valleyMistMask = (0.30 + 0.70 * valleyFactor) * smoothstep(0.26, 0.88, mist);
  vec3 valleyMistCol = mix(vec3(0.048, 0.094, 0.152), vec3(0.084, 0.156, 0.236), wisp);
  exploredCol = mix(exploredCol, valleyMistCol + exploredCol * 0.46, valleyMistMask * 0.44);
  exploredCol += vec3(0.016, 0.031, 0.054) * (0.65 + 0.35 * billow);

  // Blend Unexplored Shroud -> Explored Moonlight
  vec3 foggedCol = mix(unexploredCol, exploredCol, hist);

  // --- Zone 3: Volumetric Penumbra Depth Trough & Signature LoL Hextech-Moonlit Mist Rim ---
  float outerTrough = smoothstep(0.04, 0.24, vis) * (1.0 - smoothstep(0.24, 0.62, vis));
  foggedCol *= 1.0 - 0.24 * outerTrough * (0.62 + 0.38 * billow);

  vec3 finalCol = mix(foggedCol, sceneCol, vis);

  // Translucent swirling cyan-indigo mist sheen along the active vision lip (kept below bloom blowout)
  float activeRim = pow(clamp(4.0 * vis * (1.0 - vis), 0.0, 1.0), 1.55);
  float wispCrest = smoothstep(0.22, 0.88, wisp * 0.58 + billow * 0.42);
  vec3 rimVeilCol = mix(vec3(0.052, 0.128, 0.225), vec3(0.112, 0.236, 0.356), wispCrest);
  finalCol += rimVeilCol * activeRim * (0.42 + 0.46 * wispCrest) * (1.0 - 0.35 * clamp(luma, 0.0, 1.0));

  // Subtle deep-indigo cloud crest along the Explored <-> Unexplored frontier
  float shroudRim = pow(clamp(4.0 * hist * (1.0 - hist), 0.0, 1.0), 1.60) * (1.0 - vis);
  finalCol += vec3(0.024, 0.052, 0.098) * shroudRim * (0.42 + 0.58 * billow);

  return clamp(finalCol, vec3(0.0), vec3(1.0));
}
vec3 applyLoLFog(vec3 sceneCol, vec2 screenUv, float rawDepth) {
  return rawDepth < 0.9998 ? applyLoLFogWorld(sceneCol, screenUv, rawDepth, filmWorld(screenUv, rawDepth)) : sceneCol;
}
`

function makeFogTarget(w, h) {
  return new T.WebGLRenderTarget(w, h, {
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
 * League of Legends PC (Summoner's Rift) Style Depth-Reconstructed GPU Fog of War:
 * - Stage 0 GPU Revealer Masks (`rawVision` + persistent `rawHistory`) at 60/120 FPS interpolated unit poses
 * - 2-Iteration Separable 9-Tap Bilinear Gaussian Blur (effective 17x17 2D Gaussian) fusing unit circles into
 *   liquid-smooth metaball squad perimeters and velvety cliff penumbras
 * - Hardware DepthTexture 3D world-position reconstruction (`filmWorld`) wrapping cliffs, buildings, and valleys
 *   with zero floating-plane roof parallax
 * - Chromatic desaturation + nocturnal indigo-teal moonlight + height-pooled valley mist + domain-warped cyan-indigo mist rim
 */
export class Visibility {
  #rawVisionTarget = null
  #rawHistoryTarget = null
  #blurTempTarget = null
  #blurredFogTarget = null

  #heightTex = makeFlatHeightTex()
  #flatHeightTex = this.#heightTex
  #texSize = new T.Vector2(640, 416)
  #mapSize = new T.Vector2(2560, 1664)
  #time = 0

  #passCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  #decayScene = new T.Scene()
  #decayMat = null

  #stampScene = new T.Scene()
  #stampGeo = null
  #stampAttr = null
  #stampBuf = new Float32Array(MAX_CASTERS * 4)
  #stampMat = null

  #blurScene = new T.Scene()
  #blurQuad = null
  #blurCombineHMat = null
  #blurRgMat = null

  #clearRequested = true
  #snapDecay = false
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
    this.#decayMat = new T.ShaderMaterial({
      uniforms: {uDecayStep: {value: 0.08}},
      vertexShader: QUAD_VERT,
      fragmentShader: DECAY_FRAG,
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: T.CustomBlending,
      blendEquation: T.ReverseSubtractEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      blendEquationAlpha: T.ReverseSubtractEquation,
      blendSrcAlpha: T.OneFactor,
      blendDstAlpha: T.OneFactor,
    })
    const decayQuad = new T.Mesh(new T.PlaneGeometry(2, 2), this.#decayMat)
    decayQuad.frustumCulled = false
    this.#decayScene.add(decayQuad)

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

    this.#stampMat = new T.ShaderMaterial({
      uniforms: {
        uHeightTex: {value: this.#heightTex},
        uMapSize: {value: new T.Vector2(2560, 1664)},
        uPadFactor: {value: 1.06},
        uInnerRatio: {value: 0.88},
        uOuterRatio: {value: 1.03},
        uCheckCliff: {value: 0},
      },
      vertexShader: STAMP_VERT,
      fragmentShader: STAMP_FRAG,
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: T.CustomBlending,
      blendEquation: T.MaxEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      blendEquationAlpha: T.MaxEquation,
      blendSrcAlpha: T.OneFactor,
      blendDstAlpha: T.OneFactor,
    })
    const stampMesh = new T.Mesh(instGeo, this.#stampMat)
    stampMesh.frustumCulled = false
    this.#stampScene.add(stampMesh)

    this.#blurCombineHMat = new T.ShaderMaterial({
      uniforms: {
        uVisTex: {value: null},
        uHistTex: {value: null},
        uStepX: {value: 1 / 640},
      },
      vertexShader: QUAD_VERT,
      fragmentShader: BLUR_COMBINE_H_FRAG,
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: T.NoBlending,
    })

    this.#blurRgMat = new T.ShaderMaterial({
      uniforms: {
        uInputTex: {value: null},
        uAxisStep: {value: new T.Vector2(0, 1 / 416)},
      },
      vertexShader: QUAD_VERT,
      fragmentShader: BLUR_RG_FRAG,
      side: T.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: T.NoBlending,
    })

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

    // Match Riot Summoner's Rift world-to-texel scale (~4.0-6.4 world units/texel) so the
    // 17x17 separable Gaussian blur spans ~45-64 world units, then Bicubic B-Spline upsamples cleanly
    const maxDim = relief ? 1280 : 640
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
    this.#stampMat.uniforms.uHeightTex.value = this.#heightTex
    this.#stampMat.uniforms.uMapSize.value.set(width, height)

    this.#blurCombineHMat.uniforms.uVisTex.value = this.#rawVisionTarget.texture
    this.#blurCombineHMat.uniforms.uHistTex.value = this.#rawHistoryTarget.texture
    this.#blurCombineHMat.uniforms.uStepX.value = 1 / texW

    this.#clearRequested = true
    this.#historyQueue.length = 0
    this.#lastDrawNow = null
    this.#prevCount = -1
    this.#decayRemaining = 0.36
  }

  #packCasters(entities, sweeps, lingering, checkElevation) {
    let count = 0
    const buf = this.#stampBuf
    const region = this.region

    if (entities) {
      for (let i = 0; i < entities.length && count < MAX_CASTERS; i++) {
        const e = entities[i]
        if (e.team !== 0) continue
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
        if (v.team !== 0 || !(v.r > 0)) continue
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
        if (s.team !== 0 || !(s.r > 0)) continue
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
    this.setMap(f.map ?? 'training')
    if (f.tick === 0 || f.tick < this.#lastTick) {
      this.#clearRequested = true
      this.#snapDecay = false
      this.#historyQueue.length = 0
    } else if (f.tick - this.#lastTick > 10) {
      this.#snapDecay = true
    }
    this.#lastTick = f.tick
    this.#lastSweeps = f.sweeps ?? []
    this.#lastLingering = f.lingeringSight ?? []
    this.#hasSc2Units = f.gas !== undefined || f.entities.some(e => isSc2Kind(e.kind))
    if (this.#historyQueue.length < 48) {
      this.#historyQueue.push({entities: f.entities, sweeps: this.#lastSweeps, lingering: this.#lastLingering})
    }
  }

  /** Stage 0: Update 60/120 FPS revealer masks and run 2-iteration separable 9-tap Gaussian blur. */
  draw(renderer, poses, frame, time, nowMs) {
    if (!this.mesh || !this.#rawVisionTarget || !this.#rawHistoryTarget || !this.#blurredFogTarget) return
    if (frame) {
      this.setMap(frame.map ?? 'training')
      this.#lastSweeps = frame.sweeps ?? []
      this.#lastLingering = frame.lingeringSight ?? []
    }

    this.#time = time

    const checkElevation = Boolean(this.region) && this.#hasSc2Units
    const activeEntities = poses ?? frame?.entities ?? []
    const liveCount = this.#packCasters(activeEntities, this.#lastSweeps, this.#lastLingering, checkElevation)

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

    const mustRun = this.#clearRequested || this.#snapDecay || this.#historyQueue.length > 0
    if (mustRun || castersChanged) {
      this.#decayRemaining = 0.36
    }

    // Skip all 7 full-RT GPU passes when vision & exploration are completely settled.
    if (!mustRun && !castersChanged && this.#decayRemaining <= 0) {
      this.#lastDrawNow = nowMs
      return
    }

    // Between 20 Hz simulation ticks, cap interpolated fog redraws to ~30 Hz (imperceptible through 17x17 Gaussian).
    if (!mustRun && this.#lastDrawNow !== null && nowMs - this.#lastDrawNow < 30) {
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

    this.#stampMat.uniforms.uCheckCliff.value = checkElevation ? 1 : 0

    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    const prevShadowAuto = renderer.shadowMap.autoUpdate
    renderer.autoClear = false
    renderer.shadowMap.autoUpdate = false

    try {
      // 1. Clear or temporally decay active vision (~0.24s silky fog roll-in behind moving/fallen units)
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
        const step = this.#snapDecay ? 1 : (dt > 0 ? Math.max(2 / 255, Math.min(1, dt / 0.24)) : 0)
        this.#snapDecay = false
        if (step > 0) {
          this.#decayMat.uniforms.uDecayStep.value = step
          renderer.setRenderTarget(this.#rawVisionTarget)
          renderer.render(this.#decayScene, this.#passCamera)
        }
      }

      // 2. Flush queued 20Hz simulation ticks into persistent history so fast units never leave gaps
      let packedLive = true
      if (this.#historyQueue.length > 0) {
        packedLive = false
        renderer.setRenderTarget(this.#rawHistoryTarget)
        this.#stampMat.uniforms.uInnerRatio.value = 0.90
        this.#stampMat.uniforms.uOuterRatio.value = 1.02
        for (const snap of this.#historyQueue) {
          const n = this.#packCasters(snap.entities, snap.sweeps, snap.lingering, checkElevation)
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

        this.#stampMat.uniforms.uInnerRatio.value = 0.88
        this.#stampMat.uniforms.uOuterRatio.value = 1.03
        renderer.setRenderTarget(this.#rawVisionTarget)
        renderer.render(this.#stampScene, this.#passCamera)

        this.#stampMat.uniforms.uInnerRatio.value = 0.90
        this.#stampMat.uniforms.uOuterRatio.value = 1.02
        renderer.setRenderTarget(this.#rawHistoryTarget)
        renderer.render(this.#stampScene, this.#passCamera)
      }

      // 4. Two-iteration Separable 9-Tap Bilinear Gaussian Blur (effective 17x17 2D Gaussian):
      //    Pass 1H (combine rawVis + rawHist -> blurTemp) -> Pass 1V (blurTemp -> blurredFog)
      //    Pass 2H (blurredFog -> blurTemp)               -> Pass 2V (blurTemp -> blurredFog)
      const invW = 1 / this.#texSize.x
      const invH = 1 / this.#texSize.y

      this.#blurQuad.material = this.#blurCombineHMat
      this.#blurCombineHMat.uniforms.uStepX.value = invW
      renderer.setRenderTarget(this.#blurTempTarget)
      renderer.render(this.#blurScene, this.#passCamera)

      this.#blurQuad.material = this.#blurRgMat
      this.#blurRgMat.uniforms.uInputTex.value = this.#blurTempTarget.texture
      this.#blurRgMat.uniforms.uAxisStep.value.set(0, invH)
      renderer.setRenderTarget(this.#blurredFogTarget)
      renderer.render(this.#blurScene, this.#passCamera)

      this.#blurRgMat.uniforms.uInputTex.value = this.#blurredFogTarget.texture
      this.#blurRgMat.uniforms.uAxisStep.value.set(invW * 1.15, 0)
      renderer.setRenderTarget(this.#blurTempTarget)
      renderer.render(this.#blurScene, this.#passCamera)

      this.#blurRgMat.uniforms.uInputTex.value = this.#blurTempTarget.texture
      this.#blurRgMat.uniforms.uAxisStep.value.set(0, invH * 1.15)
      renderer.setRenderTarget(this.#blurredFogTarget)
      renderer.render(this.#blurScene, this.#passCamera)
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

    for (const child of this.#decayScene.children) child.geometry?.dispose()
    for (const child of this.#blurScene.children) child.geometry?.dispose()
    this.#decayMat?.dispose()
    this.#stampGeo?.dispose()
    this.#stampMat?.dispose()
    this.#blurCombineHMat?.dispose()
    this.#blurRgMat?.dispose()
  }
}
