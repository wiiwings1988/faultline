import * as T from 'three'
import {MeshBasicNodeMaterial, QuadMesh} from 'three/webgpu'
import {
  Fn, uniform, texture, positionLocal, screenUV, textureSize,
  float, int, vec2, vec3, vec4,
  mix, smoothstep, clamp, abs, cos, sin, exp, sqrt, min, max, dot,
  normalize, length, reflect, If, Loop, Break, select,
  getViewPosition, getScreenPositionFromClip, sRGBTransferOETF, sRGBTransferEOTF,
} from 'three/tsl'
import {Upscaler, QualityMode} from '@pmndrs/upscaler'
import {
  createNightFilm, createWetSurfaceSamplingTsl, rainAir, horizonAO, resolveHorizonAO, fieldDaylight,
  createIndirectUniforms, syncIndirectUniforms, applyIndirectLighting, STAGE_LIGHT_UNIFORMS,
} from './environment/index.mjs'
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
// - Six-sample contact AO or a half-resolution, world-scale horizon pass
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

function buildBloomMaterials(blackTex, grade) {
  const preSrc = mutableTexture(blackTex)
  const preTexel = uniform(new T.Vector2())
  const legacyGlow = c => {
    const excess = max(vec3(0.0), c.sub(vec3(1.02)))
    const peak = max(excess.r, max(excess.g, excess.b))
    return excess.mul(smoothstep(0, .32, peak)).div(float(1).add(peak.mul(.35)))
  }
  const fieldGlow = c => {
    // Use a single gain so a bright blue light keeps its green component.
    const top = max(c.r, max(c.g, c.b))
    const over = max(0, top.sub(.84).sub(grade.z.mul(.045)))
    const energy = over.mul(smoothstep(0, .48, over)).div(over.mul(.45).add(1))
    return c.mul(energy.div(max(top, .84)))
  }
  const prefilterMat = makeFullscreenMat(Fn(() => {
    const d = preTexel.mul(0.75)
    const tap = (x,y) => max(preSrc.sample(clamp(screenUV.add(vec2(x,y)), vec2(0), vec2(1))).level(0).rgb, vec3(0)).toVar()
    const a = tap(d.x.negate(),d.y.negate()), b = tap(d.x,d.y.negate())
    const c = tap(d.x.negate(),d.y), e = tap(d.x,d.y)
    // grade.x is a uniform view switch (0 or 1), never a weather weight.
    // Branch once for all four taps instead of evaluating both curves.
    const sum = vec3(0).toVar()
    const combine = filter => sum.assign(filter(a).add(filter(b)).add(filter(c)).add(filter(e)))
    If(grade.x.greaterThan(.5), () => { combine(fieldGlow) })
      .Else(() => { combine(legacyGlow) })
    return sum.mul(.25)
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

// The display-space film already includes surface reflections, contact
// shadow and indirect light. Work on luminance, reducing the correction for
// saturated team paint, glows and near-black terrain. No exposure history.
const gradeField = Fn(([color, linear, detail, grade]) => {
  const l = filmLum(color)
  const peak = max(color.r, max(color.g, color.b))
  const chroma = peak.sub(min(color.r, min(color.g, color.b)))
  // Saturated blue has low luma even on a lit panel. Include the peak in
  // the tonal mask and ease the shadow cut as rain mutes the entire scene.
  const neutral = smoothstep(.10, .36, chroma).oneMinus()
  const tone = mix(l, peak, .28)
  const mids = smoothstep(.035, .24, tone).mul(smoothstep(.62, .94, tone).oneMinus())
  const sun = grade.y
  const rain = grade.z
  const shadow = smoothstep(.18, .52, tone).oneMinus()
  const highlight = smoothstep(float(.39).sub(rain.mul(.11)), float(.78).sub(rain.mul(.16)), tone)
  // Lower fill already separates the planes. Ease the shadow cut in sun,
  // and never grade saturated team paint as if it were dark neutral soil.
  const shadowCut = float(.135).sub(rain.mul(.065)).sub(sun.mul(.024))
  const contrast = highlight.mul(.076).sub(shadow.mul(shadowCut)).mul(mids)
  const gain = contrast.add(detail.mul(.25)).mul(grade.w).mul(neutral)
  const cool = shadow.mul(sun.mul(.72).add(rain).add(.16))
  const warm = highlight.mul(sun.mul(.88).add(.08))
  const split = vec3(-.038, .003, .055).mul(cool).add(vec3(.038, .006, -.043).mul(warm))
  // Cool the neutral midtones in the open. Leave deep shadows, team
  // colours, hot emitters and the peak of the metal response readable.
  const exterior = vec3(.094,.058,.008).mul(STAGE_LIGHT_UNIFORMS.exteriorShade)
    .mul(smoothstep(.13,.32,tone)).mul(smoothstep(.52,.79,tone).oneMinus())
  const tint = split.sub(exterior).mul(neutral).mul(smoothstep(.035,.22,l)).mul(smoothstep(.68,.88,l).oneMinus())
  // Recover the shape of specular peaks from the original linear sample
  // before the old soft knee. Roll off the combined energy (including bloom)
  // by scaling RGB together so a bright surface retains its hue.
  const radiance = max(linear.r, max(linear.g, linear.b))
  const glint = smoothstep(.38, 1.6, radiance).mul(.072).mul(neutral.mul(.75).add(.25))
  const rgb = max(vec3(0), color.mul(tint.add(gain.add(glint).add(1))))
  const p = max(rgb.r, max(rgb.g, rgb.b))
  const knee = .90
  const result = rgb.toVar()
  // For p <= knee the existing shoulder is exactly the identity.
  If(p.greaterThan(knee), () => {
    const above = p.sub(knee)
    const shoulder = float(1 - knee).mul(exp(above.mul(-1 / (1 - knee))).oneMinus())
    result.mulAssign(float(1).sub(above.sub(shoulder).div(p)))
  })
  return result
})

function buildFilmMaterial(u, mode) {
  const storm = mode === 'storm'
  const base = mode === 'base'
  const night = mode === 'night' ? createNightFilm(u, rgb => filmSoftKnee(filmDisplay(rgb))) : null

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

  const wetSurface = base || night ? null : createWetSurfaceSamplingTsl(u, {storm})
  const reliefAir = storm ? rainAir(u) : null

  const filmPuddle = !wetSurface ? null : Fn(([colorIn, worldIn, mask, film], builder) => {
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
      const tilt = chop.mul(mix(0.083, 0.041, mask)).mul(film.mul(.57).add(1))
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
      const mine = storm ? u.industrialStrength : float(0)
      // On the industrial mine's wider puddles the high lip of a shelf
      // can be several metres beyond the ordinary six-step reflection.
      Loop(storm ? 8 : 6, ({i}) => {
        if(storm)If(i.greaterThanEqual(6).and(mine.lessThan(.5)),()=>{Break()})
        if(storm)If(i.greaterThanEqual(6).and(film.greaterThan(.74)),()=>{Break()})
        const n = float(i).mul(2.0).add(0.75).add(shift.mul(0.2))
        const t = float(1.45).add(n.mul(2.64)).add(n.mul(n).mul(0.69))
        const tc = start.add(stepUV.mul(t)).toVar()
        If(tc.x.lessThan(0.002).or(tc.x.greaterThan(0.998)).or(tc.y.lessThan(0.002)).or(tc.y.greaterThan(0.998)), () => {
          Break()
        })
        const gap = tc.z.sub(sampleDepth(tc.xy)).mul(u.depthRange).toVar()
        If(gap.greaterThan(0.24), () => {
          const mid = previous.add(t).mul(0.5)
          const probe = start.add(stepUV.mul(mid))
          const delta = probe.z.sub(sampleDepth(probe.xy)).mul(u.depthRange)
          const hitHi = select(delta.greaterThan(0.24), mid, t).toVar()
          If(delta.greaterThan(0.24), () => {
            tc.assign(probe)
            gap.assign(delta)
          })
          if(storm)If(mine.greaterThan(.5),()=>{
            const low=select(delta.greaterThan(.24),previous,mid).toVar()
            // Resolve narrow windows and lamp brackets within the final
            // interval. Screen edges and discontinuous depths still fade.
            for(let j=0;j<2;j++){
              const t2=low.add(hitHi).mul(.5).toVar()
              const point=start.add(stepUV.mul(t2))
              const d=point.z.sub(sampleDepth(point.xy)).mul(u.depthRange)
              If(d.greaterThan(.24),()=>{
                hitHi.assign(t2)
                tc.assign(point)
                gap.assign(d)
              }).Else(()=>{low.assign(t2)})
            }
          })
          const edgeDist = min(min(tc.x, float(1.0).sub(tc.x)), min(tc.y, float(1.0).sub(tc.y)))
          const fade = smoothstep(0.0, 0.035, edgeDist)
          const falloff=smoothstep(mix(68,122,mine).sub(film.mul(53)),mix(132,209,mine).sub(film.mul(85)),hitHi)
          valid.assign(fade.mul(falloff.oneMinus()).mul(float(1.0).sub(smoothstep(19.0, 42.0, gap))))
          q.assign(tc.xy.add(u.px.mul(chop).mul(vec2(1.35, -2.5))))
          Break()
        })
        previous.assign(t)
      })

      If(valid.greaterThanEqual(0.001), () => {
        const footprint=mix(vec2(1.45,2.65),vec2(.76,1.26),mine).add(vec2(1.41,2.37).mul(film))
        const v = footprint.mul(u.px).mul(float(1.35).sub(mask.mul(0.57)).add(mine.mul(abs(chop.y)).mul(.79)))
        const obj = filmSample(q).mul(0.50)
          .add(filmSample(q.add(v)).add(filmSample(q.sub(v))).mul(0.25))
        const refl = obj.mul(vec3(0.80, 0.86, 0.93)).add(vec3(0.023, 0.032, 0.039))
        // Retain bright points sampled from the scene; dim background
        // surfaces must not erase a warmer, brighter return at the sill.
        const lamp=smoothstep(.06,.36,color.r.sub(color.b))
          .mul(smoothstep(.0,.23,filmLum(color).sub(filmLum(refl))))
        // A resolved pool can carry the silhouette of the actual prop.
        // Leave thin damp soil, industrial highlights and planar maps alone.
        const pool = storm ? u.groundFilm.mul(mine.oneMinus()).mul(film.oneMinus()) : float(0)
        const weight=float(.36).add(shift.mul(.12)).add(mine.mul(.19)).add(pool.mul(.18))
        color.assign(mix(color, refl, valid.mul(mask).mul(weight).mul(mine.mul(lamp).mul(.83).oneMinus())))
      })
    })
    return color
  })

  return makeFullscreenMat(Fn(() => {
    const centerSample = u.imageMap.sample(clamp(screenUV, vec2(0.0), vec2(1.0))).level(0).toVar()
    const linear = centerSample.rgb
    const raw = filmSoftKnee(filmDisplay(linear)).toVar()
    const c = raw.toVar()
    const localContrast = float(0).toVar()
    const h = sampleDepth(screenUV)
    const occ = float(0.0).toVar()
    const world = vec3(0.0).toVar()
    const hasWorld = int(0).toVar()

    if (night) {
      If(h.lessThan(.9999), () => {
        world.assign(filmWorld(screenUV, h))
        hasWorld.assign(1)
        c.assign(night(c,world))
      })
    } else if (!base) {
      const puddled=u.standingWater.greaterThan(.01)
      const reflective=storm?puddled.or(u.groundFilm.greaterThan(.5).and(u.terrainWet.greaterThan(.01))):puddled
      If(u.postDetail.greaterThan(0.5).and(reflective).and(h.lessThan(0.9999)), () => {
        world.assign(filmWorld(screenUV, h))
        hasWorld.assign(1)
        const surfaceOk = storm
          ? float(1.0).greaterThan(0.5)
          : abs(world.y).lessThan(1.3)
        If(surfaceOk, () => {
          const wet=float(0).toVar(),thin=float(0).toVar()
          if(storm){
            If(u.groundFilm.greaterThan(.5),()=>{
              // Thin films contribute without stored water. Read the actual
              // material response, excluding actors, rock walls and dry soil.
              const weight=clamp(centerSample.a.oneMinus(),0,1)
              If(weight.greaterThan(.06),()=>{
                const uv=world.xz.add(8).div(u.coastalMapSize.add(16))
                const bed=u.stormField.sample(uv).level(0).b.mul(320).sub(64)
                const distance=abs(bed.sub(world.y))
                const edge=smoothstep(.78,2.1,distance).oneMinus()
                wet.assign(weight.mul(edge).mul(smoothstep(-32,-26,bed)))
                thin.assign(smoothstep(.54,.87,weight).oneMinus())
              })
            }).Else(()=>{wet.assign(wetSurface.stormWetMask(world))})
          }else wet.assign(wetSurface.coastalWetMask(world.xz))
          const cutoff=storm?mix(mix(.14,.09,u.groundFilm),.065,u.industrialStrength):float(.14)
          If(wet.greaterThan(cutoff), () => {
            c.assign(filmPuddle(c, world, wet,thin))
          })
        })
      })
    }

    if (!night) {
      // Derivative-based receiver normals need all four lanes of the
      // fragment quad, including silhouettes that border a sky pixel.
      If(u.indirect.enabled.greaterThan(.5), () => {
        world.assign(filmWorld(screenUV,h))
        hasWorld.assign(1)
        c.assign(applyIndirectLighting(u.indirect,c,world,raw,h))
      })
    }

    If(u.postDetail.greaterThan(0.5), () => {
      const kPx = u.px.mul(u.pxScale)
      const bloom = vec3(0.0).toVar()
      const soft = vec3(0.0).toVar()
      const maxEdgeDz = float(0.0).toVar()

      If(u.aoQuality.equal(1).and(h.lessThan(0.9998)), () => {
        for (let i = 0; i < 6; i++) {
          const r = 1.45 + i * 1.65
          const a = vec2(Math.cos(i * 2.40), Math.sin(i * 2.40))
          const sampleD = sampleDepth(screenUV.add(a.mul(kPx).mul(r)))
          If(sampleD.lessThan(0.9998), () => {
            const dz = h.sub(sampleD).mul(u.depthRange)
            occ.addAssign(smoothstep(1.4, 4.7, dz).mul(float(1.0).sub(smoothstep(11.0, 26.0, dz))))
          })
        }
      })

      const sUvs = []
      for (let i = 0; i < 4; i++) {
        const r = 1.45 + i * 1.65
        const a = vec2(Math.cos(i * 2.40), Math.sin(i * 2.40))
        const delta = a.mul(kPx).mul(r)
        // Exact linear threshold: linear <= 0.48 always maps below soft-knee 0.72 where smoothstep == 0,
        // skipping 3x pow (sRGB OETF) + 3x exp (softKnee) on ~85% of dark terrain pixels.
        const bLin = u.imageMap.sample(clamp(screenUV.add(delta.mul(1.12)), vec2(0.0), vec2(1.0))).level(0).rgb
        If(max(bLin.r, max(bLin.g, bLin.b)).greaterThan(0.48), () => {
          const b = filmSoftKnee(filmDisplay(bLin))
          const bright = smoothstep(0.72, 0.98, filmLum(b).mul(0.54).add(max(b.r, max(b.g, b.b)).mul(0.46)))
          bloom.addAssign(b.mul(bright).mul((0.98 - i * 0.15) * 3.0))
        })
        const sUv = clamp(screenUV.add(u.px.mul(a).mul(0.89)), vec2(0.0), vec2(1.0))
        sUvs.push(sUv)
        const sD = sampleDepth(sUv)
        maxEdgeDz.assign(max(maxEdgeDz, abs(h.sub(sD)).mul(u.depthRange)))
      }

      c.mulAssign(float(1.0).sub(occ.mul(0.45 / 6.0)))
      if (!night) {
        If(u.aoQuality.greaterThan(1.5).and(h.lessThan(.9998)), () => {
          c.mulAssign(resolveHorizonAO(u,h,raw).oneMinus())
        })
      }
      const hdrGlow = u.hdrBloomMap.sample(screenUV).level(0).rgb.mul(u.hdrBloomStrength)
      c.addAssign(bloom.mul(0.038).add(hdrGlow.div(vec3(1.0).add(hdrGlow.mul(0.65))).mul(0.55)))

      If(maxEdgeDz.lessThan(9.5), () => {
        for (let i = 0; i < 4; i++) {
          soft.addAssign(filmSoftKnee(filmDisplay(u.imageMap.sample(sUvs[i]).level(0).rgb)))
        }
        const d = raw.sub(soft.mul(0.25))
        const edgeGuard = float(1.0).sub(smoothstep(2.4, 9.5, maxEdgeDz))
        // Reuse the four same-depth taps. Exclude silhouette edges and large
        // transitions so the extra contrast does not draw a bright outline.
        const deltaL = filmLum(d).toVar()
        localContrast.assign(clamp(deltaL, -.095, .095).mul(edgeGuard)
          .mul(smoothstep(.10, .27, abs(deltaL)).oneMinus()))
        c.addAssign(clamp(d.mul(0.12), vec3(-0.026), vec3(0.026)).sub(d.mul(smoothstep(0.22, 0.61, abs(deltaL))).mul(0.25)).mul(edgeGuard))
      })
    })

    if (reliefAir) {
      If(u.rainMist.greaterThan(.001).and(h.lessThan(.9999)),()=>{
        If(hasWorld.equal(0),()=>{
          world.assign(filmWorld(screenUV,h))
          hasWorld.assign(1)
        })
        c.assign(reliefAir(c,world))
      })
    }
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

    const historyColor = c.toVar()
    if (!night) {
      If(u.fieldGrade.x.greaterThan(.5).and(h.lessThan(.9998)), () => {
        c.assign(gradeField(historyColor, linear, localContrast, u.fieldGrade))
      })
    }
    If(u.fogActive.greaterThan(0.5).and(h.lessThan(0.9998)), () => {
      If(hasWorld.equal(0), () => {
        world.assign(filmWorld(screenUV, h))
      })
      c.assign(applyLoLFog(c, screenUV, h, world, historyColor))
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

    return select(u.directOutput.greaterThan(0.5), c, filmLinear(c))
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
  #postDetail = true
  #aoQuality = 1
  #aoTarget = null
  #aoMaterial = null
  #upscalerMode = readInitialUpscalerMode()
  #userExplicitUpscaler = this.#upscalerMode !== 'off'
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
      indirect: createIndirectUniforms(),
      aoQuality: uniform(1),
      aoMap: mutableTexture(this.#blackTex),
      aoGrid: uniform(new T.Vector4(1,1,1,1)),
      aoPitch: uniform(new T.Vector2(1,1)),
      aoTurn: uniform(new T.Vector2(1,0)),
      aoRays: uniform(6),
      imageMap: mutableTexture(this.#blackTex),
      zMap: mutableTexture(this.#dummyDepth),
      hdrBloomMap: mutableTexture(this.#blackTex),
      mirrorMap: mutableTexture(this.#blackTex),
      mirrorProjection: uniform(this.mirror.matrix),
      mirrorActive: uniform(0),
      nightFlags: uniform(new T.Vector3()),
      laneMap: mutableTexture(this.#blackTex),
      waterTrails: mutableTexture(this.#blackTex),
      px: uniform(new T.Vector2(1 / 1280, 1 / 720)),
      pxScale: uniform(1),
      postDetail: uniform(1),
      hdrBloomStrength: uniform(0),
      fieldGrade: uniform(new T.Vector4(0,0,0,0)),
      atmosphereColor: uniform(new T.Color(0.184, 0.315, 0.414)),
      atmosphereStrength: uniform(0),
      edgeFrameStrength: uniform(0),
      inverseProjection: uniform(new T.Matrix4()),
      cameraWorld: uniform(new T.Matrix4()),
      viewProjection: uniform(new T.Matrix4()),
      viewDirection: uniform(new T.Vector3(0, -1, 0)),
      depthRange: uniform(1),
      vignetteStrength: uniform(0.56),
      directOutput: uniform(0),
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
      rainMist: uniform(0),
      industrialStrength: uniform(0),
      groundFilm: uniform(0),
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
    this.quadMesh = new QuadMesh(this.material)
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.size = new T.Vector2()

    const bloom = buildBloomMaterials(this.#blackTex, this.#u.fieldGrade)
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

  setUpscalerMode(mode, fromUser = true) {
    if (fromUser) this.#userExplicitUpscaler = true
    const next = mode in UPSCALER_MODES ? mode : 'off'
    if (next === this.#upscalerMode) return
    this.#upscalerMode = next
    this.#upscalerConfiguredKey = ''
  }

  setQualityProfile(profile, renderer = null) {
    if (!profile) return
    const detail = (profile.postDetail ?? 1) > 0.5 ? 1 : 0
    this.#postDetail = detail > 0.5
    this.#u.postDetail.value = detail
    this.#aoQuality = this.#postDetail ? T.MathUtils.clamp(Math.round(profile.aoQuality ?? 1),0,4) : 0
    if (this.#aoQuality < 2 && this.#aoTarget) {
      this.#u.aoMap.value = this.#blackTex
      this.#aoTarget.dispose()
      this.#aoTarget = null
    }
    if (!this.#userExplicitUpscaler && renderer && isWebGPUBackend(renderer)) {
      const device = renderer?.backend?.device
      if (device && !this.#upscalerFailed && Upscaler.isSupported(device)) {
        this.setUpscalerMode(profile.autoUpscaler ?? 'off', false)
      }
    }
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
    u.laneMap.value = surfaceUniforms.laneMap?.value ?? this.#blackTex
    u.waterTrails.value = surfaceUniforms.waterTrails ?? this.#blackTex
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
      // Soft HDR emissive bloom is inherently low-frequency; running the 3-pass Kawase
      // pyramid at 1/4 -> 1/8 -> 1/4 cuts bloom fill-rate by 4x with identical glow halo.
      const hw = Math.max(2, width >> 2), hh = Math.max(2, height >> 2)
      const qw = Math.max(2, width >> 3), qh = Math.max(2, height >> 3)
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

  #runHorizonAO(renderer, camera, width, height, battlefield) {
    const u = this.#u
    const quality = battlefield && camera.isOrthographicCamera && width>1 && height>1
      ? this.#aoQuality : Math.min(1,this.#aoQuality)
    u.aoQuality.value = quality
    if (quality<2) return
    const w = Math.ceil(width/2), h = Math.ceil(height/2)
    if (!this.#aoTarget) {
      this.#aoTarget = createRenderTarget(w,h,{
        minFilter:T.NearestFilter,magFilter:T.NearestFilter,type:T.UnsignedByteType,
        depthBuffer:false,stencilBuffer:false,generateMipmaps:false,
      })
      this.#aoTarget.texture.name = 'battlefield.horizonAO'
    } else if (w!==this.#aoTarget.width || h!==this.#aoTarget.height) {
      this.#aoTarget.setSize(w,h)
    }
    const m = camera.projectionMatrixInverse.elements
    u.aoPitch.value.set(2*Math.abs(m[0])/width,2*Math.abs(m[5])/height)
    u.aoGrid.value.set(w,h,1/w,1/h)
    const rays = 2*quality+2
    u.aoRays.value = rays
    u.aoTurn.value.set(Math.cos(2*Math.PI/rays),Math.sin(2*Math.PI/rays))
    this.#aoMaterial ??= makeFullscreenMat(horizonAO(u))
    this.#bloomQuad.material = this.#aoMaterial
    renderer.setRenderTarget(this.#aoTarget)
    renderer.render(this.#bloomScene, this.#bloomCamera)
    u.aoMap.value = this.#aoTarget.texture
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
    u.fieldGrade.value.set(0,0,0,0)
    if (whitebox || !envSettings) {
      u.atmosphereStrength.value = 0
      u.hdrBloomStrength.value = whitebox ? 0.48 : 0.72
      u.edgeFrameStrength.value = whitebox ? 0.55 : 0.45
      return
    }
    const style = envSettings.style
    const pal = ATMOSPHERE_PALETTES[style] ?? ATMOSPHERE_PALETTES.default
    const blend = envSettings.weatherBlend
    const weather = envSettings.weather ?? 'clear'
    const intensity = Math.max(0, Math.min(1, envSettings.intensity ?? 0.75))
    const wRain = blend ? blend.weights.rain : (weather === 'rain' ? 1 : 0)
    const wSnow = blend ? blend.weights.snow : (weather === 'snow' ? 1 : 0)
    const wSand = blend ? blend.weights.sand : (weather === 'sand' ? 1 : 0)
    const wClear = Math.max(0, 1 - wRain - wSnow - wSand)
    const rainAmt = blend ? blend.rain : (weather === 'rain' ? intensity : 0)
    const snowAmt = blend ? blend.snow : (weather === 'snow' ? intensity : 0)
    const sandAmt = blend ? blend.sand : (weather === 'sand' ? intensity : 0)
    if (envSettings.map !== 'lab' && envSettings.scene !== 'whitebox') {
      const daylight = fieldDaylight(envSettings)
      // Switch continuously with the same front as the sky, not with the
      // instantaneous weather enum. Keep snow and sand substantially softer.
      u.fieldGrade.value.set(1, daylight, rainAmt, .55 + .45 * daylight + .28 * rainAmt)
    }

    const p0 = pal[0], p1 = pal[1], p2 = pal[2]
    let r = p0 * wClear, g = p1 * wClear, b = p2 * wClear
    if (wRain > 0) {
      r += (p0 + (0.184 - p0) * 0.55) * wRain
      g += (p1 + (0.315 - p1) * 0.55) * wRain
      b += (p2 + (0.414 - p2) * 0.55) * wRain
    }
    if (wSnow > 0) {
      r += (p0 + (0.54 - p0) * 0.62) * wSnow
      g += (p1 + (0.65 - p1) * 0.62) * wSnow
      b += (p2 + (0.76 - p2) * 0.62) * wSnow
    }
    if (wSand > 0) {
      r += (p0 + (0.50 - p0) * 0.68) * wSand
      g += (p1 + (0.36 - p1) * 0.68) * wSand
      b += (p2 + (0.20 - p2) * 0.68) * wSand
    }
    u.atmosphereColor.value.setRGB(r, g, b)

    const baseFrame = (style === 'volcanic' || style === 'twilight') ? 1.06 : 1.0
    let strength =
      0.095 * wClear +
      (0.10 + 0.085 * rainAmt) * wRain +
      (0.09 + 0.065 * snowAmt) * wSnow +
      (0.11 + 0.10 * sandAmt) * wSand
    let frame = baseFrame * (wClear + wSnow) + 1.06 * (wRain + wSand)

    if (envSettings.map === 'storm' && style === 'road') {
      // Do not lose the top and bottom traversable strips to black framing.
      const indWeight = Math.max(0, Math.min(1, 1 - wSnow - wSand))
      const indFrame = 0.19 + 0.24 * rainAmt
      frame = frame * (1 - indWeight) + indFrame * indWeight + (1 - indWeight) * 0.0
      if (indWeight > 0.001) {
        this.#tmpColor.setRGB(0.487 - 0.246 * rainAmt, 0.50 - 0.18 * rainAmt, 0.52 - 0.145 * rainAmt)
        u.atmosphereColor.value.lerp(this.#tmpColor, indWeight)
        const indStrength = 0.064 + 0.048 * rainAmt
        strength += (indStrength - strength) * indWeight
      } else {
        frame = 0.19
      }
    }
    if (envSettings.map !== 'lab' && !(envSettings.map === 'storm' && style === 'road')) {
      // Keep playable flanks readable at 1×. Rain has its own cool depth
      // cue; it must fade out with the rain rather than persist into snow.
      frame *= .36 + .19 * rainAmt
      strength *= .82
      const cloud = rainAmt * rainAmt
      u.atmosphereColor.value.lerp(this.#tmpColor.setRGB(.185,.265,.314),cloud*.56)
    }
    let bloomStrength = envSettings.labLight === 'night' ? .49 : .76
    const dc = envSettings.map !== 'lab' && envSettings.scene !== 'whitebox' ? envSettings.dayCycle : null
    if (dc && (dc.morning > 0 || dc.dusk > 0 || dc.night > 0)) {
      const sunVis = Math.max(0.30, 1 - 0.60 * rainAmt - 0.30 * snowAmt)
      if (dc.morning > 0) {
        u.atmosphereColor.value.lerp(this.#tmpColor.setRGB(0.49, 0.38, 0.33), 0.34 * dc.morning * sunVis)
      }
      if (dc.dusk > 0) {
        const dVis = envSettings.duskGlow ?? dc.dusk * sunVis
        u.atmosphereColor.value.lerp(this.#tmpColor.setRGB(.68, .30, .125), .83 * dVis)
        strength *= 1 + .33 * dVis
      }
      if (dc.night > 0) {
        // Keep the navigable flanks and the existing team-paint mask.
        // Reduce the veil instead of crushing shadows with global exposure.
        u.atmosphereColor.value.lerp(this.#tmpColor.setRGB(.037, .073, .146), .91 * dc.night)
        strength *= 1 - .14 * dc.night
        frame *= 1 - .22 * dc.night
        bloomStrength += (.69 - bloomStrength) * dc.night
      }
      if (u.fieldGrade.value.x > 0.5) {
        u.fieldGrade.value.y *= Math.max(0, 1 - .15 * dc.morning - .48 * dc.dusk - .92 * dc.night)
        u.fieldGrade.value.w *= 1 - .17 * dc.night
      }
    }
    u.atmosphereStrength.value = strength
    u.hdrBloomStrength.value = bloomStrength
    u.edgeFrameStrength.value = frame
  }

  render(renderer, scene, camera, surfaceUniforms = null, casters = null, actors = [], whitebox = false, fog = null, envSettings = null) {
    if (surfaceUniforms?.stormField && envSettings?.labLight === 'night' && !whitebox) {
      this.#u.nightFlags.value.set(envSettings.labDecor ? 1 : 0, envSettings.weatherVisible ? 1 : 0, envSettings.labFlash)
      this.nightMaterial ??= buildFilmMaterial(this.#u, 'night')
      this.quad.material = this.nightMaterial
    } else if (surfaceUniforms?.stormField) {
      this.stormMaterial ??= buildFilmMaterial(this.#u, 'storm')
      this.quad.material = this.stormMaterial
    } else {
      this.quad.material = surfaceUniforms ? this.material : this.baseMaterial
    }
    renderer.getDrawingBufferSize(this.size)
    const displayW = Math.max(1, Math.round(this.size.x))
    const displayH = Math.max(1, Math.round(this.size.y))
    const upState = this.#resolveUpscaler(renderer, displayW, displayH)
    this.ensureTarget(renderer, upState.renderW, upState.renderH)
    const width = this.target.width, height = this.target.height
    const u = this.#u
    this.#syncSurfaceUniforms(surfaceUniforms)
    const battlefield = Boolean(!whitebox && envSettings && envSettings.map!=='lab')
    syncIndirectUniforms(u.indirect,battlefield ? envSettings.indirect : null)
    u.industrialStrength.value = surfaceUniforms?.industrialStrength?.value ?? 0
    // High-relief themes encode film in the opaque terrain's alpha. Keep
    // base terrain and the independent lab on their own puddle samplers.
    u.groundFilm.value = !whitebox && surfaceUniforms?.stormField &&
      envSettings?.style && envSettings.map !== 'lab' ? 1 : 0
    const rainfall = envSettings?.weatherBlend?.rain ??
      (envSettings?.weather === 'rain' ? envSettings.intensity ?? .75 : 0)
    // Use the existing depth-aware pass. Only precipitation contributes
    // mist, even if the ground stays wet after a front has passed.
    u.rainMist.value = u.industrialStrength.value > .5
      ? surfaceUniforms.industrialRain.value
      : u.groundFilm.value * rainfall * (envSettings?.style === 'glacier' ? .48 : .82)
    u.vignetteStrength.value = whitebox ? 0.34 :
      envSettings?.map==='storm'&&envSettings?.style==='road' ? .18 : envSettings?.map==='lab' ? .64 : .29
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
    const prevColorSpace = renderer.outputColorSpace
    renderer.toneMapping = T.NoToneMapping
    try {
      renderer.setRenderTarget(this.target)
      if (!renderer.autoClear) renderer.clear()
      renderer.render(scene, camera)
      // Read camera matrices AFTER renderer.render(scene, camera) so WebGPURenderer has synchronized
      // camera.coordinateSystem & camera.projectionMatrix for the active backend.
      u.inverseProjection.value.copy(camera.projectionMatrixInverse)
      u.cameraWorld.value.copy(camera.matrixWorld)
      u.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      camera.getWorldDirection(u.viewDirection.value)
      u.depthRange.value = camera.far - camera.near

      this.#runHorizonAO(renderer,camera,width,height,battlefield)
      u.hdrBloomMap.value = this.#postDetail ? this.#runHdrBloom(renderer, width, height) : this.#blackTex
      const mirrorOn = Boolean(this.#postDetail && surfaceUniforms && casters)
      u.mirrorActive.value = mirrorOn ? 1 : 0
      if (mirrorOn) u.mirrorMap.value = this.mirror.capture(renderer, scene, camera, casters, actors, this.size)
      if (upState.active && !previous) {
        u.directOutput.value = 0
        const filmRT = this.#ensureFilmTarget(width, height)
        renderer.setRenderTarget(filmRT)
        renderer.render(this.scene, this.camera)
        renderer.setRenderTarget(null)
        this.#upscaler.dispatch({color: filmRT.texture}, camera)
        this.#presentTex.value = this.#upscaler.outputTexture
        renderer.render(this.#presentScene, this.camera)
      } else if (!previous && isWebGPUBackend(renderer)) {
        // Direct single-pass sRGB output via QuadMesh: bypasses WebGPURenderer's internal
        // 2400x1069 rgba16float framebuffer target and redundant full-screen sRGB blit pass,
        // eliminating ~5 GB/s of VRAM traffic per frame at 120 FPS.
        u.directOutput.value = 1
        this.quadMesh.material = this.quad.material
        renderer.outputColorSpace = T.LinearSRGBColorSpace
        renderer.setRenderTarget(null)
        renderer.render(this.quadMesh, this.quadMesh.camera)
      } else {
        u.directOutput.value = 0
        renderer.setRenderTarget(previous)
        renderer.render(this.scene, this.camera)
      }
    } finally {
      u.directOutput.value = 0
      renderer.outputColorSpace = prevColorSpace
      renderer.setRenderTarget(previous)
      renderer.toneMapping = prevTone
    }
  }

  dispose() {
    this.mirror.dispose()
    this.#u.indirect.dispose?.()
    this.#aoTarget?.dispose()
    this.#aoMaterial?.dispose()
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
    this.nightMaterial?.dispose()
    this.scene.clear()
  }
}
