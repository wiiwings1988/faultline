import {DataTexture, RedFormat, RGBAFormat, UnsignedByteType, NearestFilter, LinearFilter} from 'three'
import {brushPixels} from './warcraft-brush.mjs'
import {
  If,
  abs,
  clamp,
  cos,
  dFdx,
  dFdy,
  float,
  floor,
  fract,
  int,
  ivec2,
  max,
  min,
  mix,
  select,
  sin,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl'

// The source map's row 0 lies at Z=0. One terrain tile spans four surveyed
// movement cells per axis. Keep indices discrete, never filter ID numbers.
const empty = 255
const excluded = new Set(['G06-01', 'G06-02', 'G07-01', 'G09-01', 'G10-01', 'G11-01', 'G11-02', 'G13-01'])
const blocked = new Set(['G03-01', 'G03-02', 'G08-01', 'G14-01', 'G15-01', 'G24-01'])
const water = new Set(['G03-01', 'G03-02', 'G24-01'])

// Distances to the eight adjoining *faces* at each small cell centre. A
// diagonal neighbour meeting at one corner has less sway than a whole edge.
const neighbours = []
for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
  if (!i && !j) continue
  const weight = []
  for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) {
    const dx = Math.max(0, Math.abs((x - 1.5) * 0.25 - i) - 0.5)
    const dz = Math.max(0, Math.abs((z - 1.5) * 0.25 - j) - 0.5)
    weight.push((i && j ? 0.62 : 1) / (0.026 + dx * dx + dz * dz))
  }
  neighbours.push({i, j, weight})
}

export function sourceCells(source, ids) {
  if (source.sampled) return source.sampled
  const {width, height, slots, secondary, walk} = source
  const n = width * height
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 256 || height > 256 ||
     !(slots instanceof Uint8Array) || slots.length !== n || (secondary && secondary.length !== n) ||
     (walk && walk.length !== 16 * n) || (source.water && source.water.length !== 16 * n)) {
    throw Error('原图地表与地图网格尺寸不匹配。')
  }
  const safe = id => id < ids.length && !excluded.has(ids[id]) ? id : empty
  const pixels = new Uint8Array(n * 16), balance = new Float32Array(16)
  const stride = width * 4
  for (let z = 0; z < height; z++) for (let x = 0; x < width; x++) {
    const i = z * width + x, a = safe(slots[i]), b = safe(secondary?.[i])
    const split = a !== b && b !== empty
    const mask = split ? source.masks?.[i] ?? 0 : 0
    const aWet = blocked.has(ids[a]), bWet = blocked.has(ids[b])
    if (split) {
      balance.fill(0)
      for (const edge of neighbours) {
        const u = x + edge.i, v = z + edge.j
        if (u < 0 || u >= width || v < 0 || v >= height) continue
        const j = v * width + u, other = safe(slots[j])
        if (other !== a && other !== b) continue
        // A neighbouring transition is weaker evidence than solid ground.
        const sign = (other === b ? 1 : -1) * (secondary[j] === empty ? 1 : 0.38)
        for (let k = 0; k < 16; k++) balance[k] += sign * edge.weight[k]
      }
    }
    for (let k = 0; k < 16; k++) {
      const q = (z * 4 + (k >> 2)) * stride + x * 4 + (k & 3)
      // Reuse the exact side wherever the original subcell belongs
      // exclusively to one of the two base brushes. Unknowns use context.
      let id = (mask & (1 << k)) ? a : (mask & (1 << (k + 16))) ? b : (split && balance[k] > 0 ? b : a)
      // Liquid and void are allowed only on the blocked side. Ground
      // textures never create a new bridge or turn a passage into a pool.
      if (aWet || bWet) {
        const land = aWet ? (bWet ? empty : b) : a
        const basin = aWet ? a : b
        if (walk?.[q]) id = land
        else if (source.water && water.has(ids[basin])) id = source.water[q] ? basin : land
      }
      pixels[q] = id
    }
  }
  source.sampled = pixels
  return pixels
}

export function sourceTexture(source, ids) {
  const pixels = sourceCells(source, ids)
  const tex = new DataTexture(source.warcraft ? brushPixels(source,pixels) : pixels,
    source.width * 4, source.height * 4, source.warcraft ? RGBAFormat : RedFormat, UnsignedByteType)
  tex.name = 'environment.source.ground'
  tex.minFilter = tex.magFilter = source.warcraft ? LinearFilter : NearestFilter
  tex.generateMipmaps = false
  tex.flipY = false
  tex.needsUpdate = true
  return tex
}

export const sourceSampling = () => ''

const isSlotF = (fNode, id) => abs(fNode.sub(float(id))).lessThan(0.5)

/**
 * Pure TSL port of sourceLand / authoredBed / snowBrush / looseSoil for
 * AtlasMaterials. Evaluates each distinct surface in its own atlas cell with
 * explicit screen-space derivatives (100% WGSL-uniformity-safe).
 */
export function createSourceSamplingTsl({
  slot,
  uAtlasSlots,
  uAtlasWaterLevel,
  uTerrainTime,
  wetNoise,
  bedGradient,
  bedMix,
  bedLuma,
  sourceAt,
  brushStride,
  nativeSlots,
  brushShift,
  sourceLiquid,
  sourceBasin,
  atlasChannel,
}) {
  const S = id => slot(id)
  const S_G01_01 = S('G01-01'), S_G02_01 = S('G02-01'), S_G03_01 = S('G03-01'), S_G03_02 = S('G03-02')
  const S_G04_01 = S('G04-01'), S_G05_01 = S('G05-01'), S_G05_02 = S('G05-02'), S_G08_01 = S('G08-01')
  const S_G12_01 = S('G12-01'), S_G14_01 = S('G14-01'), S_G15_01 = S('G15-01'), S_G16_01 = S('G16-01')
  const S_G17_01 = S('G17-01'), S_G18_01 = S('G18-01'), S_G19_01 = S('G19-01'), S_G19_02 = S('G19-02')
  const S_G20_01 = S('G20-01'), S_G20_02 = S('G20-02'), S_G22_01 = S('G22-01'), S_G22_02 = S('G22-02')
  const S_G24_01 = S('G24-01'), S_G25_01 = S('G25-01'), S_G26_01 = S('G26-01'), S_G26_02 = S('G26-02')
  const S_G27_01 = S('G27-01')

  const snowBrush = id => select(id.equal(S_G26_01).or(id.equal(S_G26_02))
    .or(float(id).equal(nativeSlots.y)).or(float(id).equal(nativeSlots.z)), float(1.0), float(0.0))
  const isGravel = id => id.equal(S_G05_01).or(id.equal(S_G05_02))
  const mineralBrush = id => select(id.equal(S_G01_01).or(isGravel(id)), float(1), float(0))
  const jungle = isSlotF(uAtlasSlots.w, S_G03_01)

  const looseSoil = biome => {
    let col = vec3(0.267, 0.207, 0.141)
    col = select(isSlotF(biome, S_G25_01), vec3(0.218, 0.182, 0.147), col)
    col = select(isSlotF(biome, S_G15_01), vec3(0.192, 0.158, 0.156), col)
    col = select(isSlotF(biome, S_G27_01), vec3(0.155, 0.179, 0.322), col)
    col = select(isSlotF(biome, S_G24_01), vec3(0.525, 0.235, 0.095), col)
    return col
  }

  const authoredBed = (id, p, dx, dy, wear, fallback) => {
    const outPig = fallback.pigment.toVar()
    const outGrad = fallback.gradient.toVar()
    const outSurf = fallback.surface.toVar()

    If(id.notEqual(255).and(sourceBasin(id).not()), () => {
      const span = float(343.0).toVar()
      If(id.equal(S_G04_01).or(id.equal(S_G18_01)), () => { span.assign(261.0) })
      If(id.equal(S_G22_01).or(id.equal(S_G27_01)), () => { span.assign(551.0) })
      If(id.equal(S_G25_01).or(id.equal(S_G22_02)), () => { span.assign(432.0) })

      If(brushStride.equal(3.0), () => { span.assign(240.0) })
      const uv = p.div(span)
      const coord = uv.toVar()
      const jacobian = vec2(1).toVar()
      const amount = float(0.89).toVar()
      const station = isSlotF(uAtlasSlots.w, S_G08_01)
      const indoor = isSlotF(uAtlasSlots.w, S_G14_01)
      const dusk = isSlotF(uAtlasSlots.w, S_G27_01)
      const desert = isSlotF(uAtlasSlots.w, S_G24_01)
      const ash = isSlotF(uAtlasSlots.w, S_G15_01)

      If(brushStride.notEqual(3.0).and(id.equal(S_G19_01).or(id.equal(S_G19_02)).or(id.equal(S_G20_01)).or(id.equal(S_G20_02))), () => {
        // These windows fold back over the same atlas cell. Carry the
        // signed derivative into both mip selection and tangent slopes.
        If(id.equal(S_G19_02), () => {
          const phase = uv.mul(8.0)
          jacobian.assign(cos(phase).mul(vec2(.704, .328)))
          coord.assign(vec2(0.125, 0.0625).add(vec2(0.088, 0.041).mul(sin(phase))))
        })
        If(id.equal(S_G20_01).or(id.equal(S_G20_02)), () => {
          const phase = uv.mul(5.0)
          jacobian.assign(cos(phase).mul(.91))
          coord.assign(vec2(0.25).add(sin(phase).mul(0.182)))
        })
        amount.assign(float(0.10).add(smoothstep(0.37, 0.69, wear).mul(0.74)))
      })

      const scale = jacobian.div(span)
      const bed = bedGradient(float(id), coord, dx.mul(scale), dy.mul(scale))
      const bedPig = bed.pigment.mul(float(0.83).add(wear.mul(0.29))).toVar()
      const slope = bed.gradient.xz.mul(jacobian)
      const bedGrad = vec3(slope.x, slope.x.mul(.44).sub(slope.y.mul(.61)), slope.y).toVar()
      const bedSurf = bed.surface.toVar()
      const mottling = clamp(bedLuma(bedPig).sub(0.36).mul(0.76).add(wear.sub(0.5).mul(0.75)), -0.35, 0.32)

      If(brushStride.equal(3.0), () => {
        // Coastal performs the final display-to-linear conversion. Preserve
        // low light detail here; dark stone should not turn into black holes.
        // Offset and rotate the secondary read in world space so isolated
        // features on the source sheet do not repeat in straight rows.
        const turn=v=>vec2(v.y.negate(),v.x).mul(.73)
        const alt=bedGradient(float(id),turn(coord).add(vec2(.32,.61)),turn(dx.div(span)),turn(dy.div(span)))
        const alternate=smoothstep(.22,.8,wear).mul(.56)
        const color=mix(bedPig,alt.pigment,alternate)
        const shade=mix(color,vec3(bedLuma(color)),.08).mul(.94).add(vec3(.014,.015,.017))
        outPig.assign(mix(fallback.pigment,shade,.968))
        outGrad.assign(mix(bedGrad,vec3(alt.gradient.z,alt.gradient.y,alt.gradient.x.negate()),alternate))
        outSurf.assign(mix(bedSurf,alt.surface,alternate))
        If(float(id).equal(nativeSlots.w),()=>{
          // Localized fissures only where W3E paints the underground lava brush.
          const pulse=sin(uTerrainTime.mul(1.65).add(p.x.mul(.025)).sub(p.y.mul(.014)))
          const veins=smoothstep(.26,.6,bedLuma(color).add(wear.mul(.1)))
          outPig.addAssign(vec3(.55,.15,.035).mul(veins).mul(pulse.mul(.22).add(.78)))
          outSurf.z.assign(veins.mul(.64))
        })
      }).ElseIf(station.or(indoor), () => {
        If(station.and(id.equal(S_G12_01)), () => {
          bedPig.assign(bedPig.mul(vec3(0.66, 0.62, 0.58)))
          bedSurf.y.assign(0.57)
        }).Else(() => {
          const grate = indoor.and(id.equal(S_G17_01))
          const base = select(indoor, vec3(0.107, 0.137, 0.19), vec3(0.233, 0.273, 0.336)).toVar()
          If(id.equal(S_G05_02), () => {
            base.assign(select(station, vec3(0.418, 0.446, 0.477), vec3(0.245, 0.248, 0.259)))
          })
          If(grate, () => {
            const slit = abs(fract(p.x.mul(0.145)).sub(0.5))
            const beam = smoothstep(0.40, 0.48, abs(fract(p.y.mul(0.017)).sub(0.5)))
            const bar = smoothstep(0.16, 0.28, slit)
            base.assign(vec3(0.221, 0.232, 0.213).mul(float(0.61).add(bar.mul(0.47)).add(beam.mul(0.38))))
          })
          const seam = abs(fract(p.div(64.0)).sub(0.5))
          const panelLine = float(1.0).sub(smoothstep(0.455, 0.495, max(seam.x, seam.y)))
          const panelTone = float(0.93).add(wetNoise(floor(p.div(64.0)).mul(0.37).add(7.1)).mul(0.12))
          bedPig.assign(base.mul(float(1.0).add(mottling.mul(0.52))).mul(panelTone).mul(float(0.82).add(panelLine.mul(0.18))))
          bedGrad.mulAssign(0.48)
          bedSurf.assign(vec3(float(0.52).sub(float(1.0).sub(panelLine).mul(0.12)), 0.44, 0.0))
        })
        outPig.assign(mix(fallback.pigment, bedPig, 0.966))
        outGrad.assign(mix(fallback.gradient, bedGrad, 0.966))
        outSurf.assign(mix(fallback.surface, bedSurf, 0.966))
      }).Else(() => {
        If(id.equal(S_G01_01), () => {
          // Preserve the atlas's cool mineral and warm silt fractions.
          // Keep the biome tint dominant outside the jungle.
          const tint = looseSoil(uAtlasSlots.w).mul(float(1).add(mottling.mul(.52)))
          const soil = bed.pigment.mul(vec3(.62, .65, .69))
          bedPig.assign(mix(tint, soil, select(jungle, float(.64), float(.16))))
          bedGrad.mulAssign(select(jungle, float(.87), float(.69)))
          amount.assign(0.968)
        })
        If(isGravel(id), () => {
          // G05 packs smoother stone crowns over a rough bed of fines.
          // Use that transition for colour and relief without a second tap.
          const crown = float(1).sub(smoothstep(.69, .88, bedSurf.x))
          const fines = looseSoil(uAtlasSlots.w).mul(float(.87).add(mottling.mul(.36)))
          const stone = bed.pigment.mul(select(jungle, vec3(.72,.75,.79), vec3(.88)))
          const reveal = select(jungle, float(.49), float(.26)).add(crown.mul(.23))
          bedPig.assign(mix(fines, stone, reveal))
          bedGrad.mulAssign(float(.78).add(crown.mul(.18)))
        })
        If(id.equal(S_G04_01).and(isSlotF(uAtlasSlots.w, S_G25_01)), () => {
          bedPig.assign(mix(bedPig.mul(vec3(0.56, 0.76, 0.54)), vec3(0.129, 0.21, 0.069), 0.49))
          amount.assign(0.966)
        })
        If(dusk, () => {
          If(id.equal(S_G19_02).or(id.equal(S_G20_02)), () => {
            bedPig.mulAssign(vec3(0.44, 0.52, 0.84))
          })
          If(id.equal(S_G02_01).or(id.equal(S_G05_02)), () => {
            bedPig.assign(vec3(0.102, 0.124, 0.223).mul(float(1.0).add(mottling)))
          })
        })
        If(ash.and(id.equal(S_G17_01)), () => {
          bedPig.assign(vec3(0.206, 0.166, 0.166).mul(float(1.0).add(mottling)))
        })
        If(ash.and(id.equal(S_G16_01)), () => {
          bedPig.mulAssign(vec3(0.81, 0.52, 0.48))
          bedSurf.z.mulAssign(0.62)
        })
        If(desert.and(id.equal(S_G22_01).or(id.equal(S_G22_02))), () => {
          bedPig.assign(mix(bedPig.mul(vec3(0.96, 0.82, 0.55)), vec3(0.67, 0.354, 0.126), 0.56))
          bedGrad.mulAssign(0.68)
        })
        If(id.equal(S_G02_01), () => { bedSurf.x.assign(min(0.52, bedSurf.x)) })
        If(id.equal(S_G18_01), () => { bedPig.mulAssign(vec3(0.76, 0.73, 0.46)) })
        If(id.equal(S_G26_01).or(id.equal(S_G26_02)), () => {
          bedPig.mulAssign(vec3(0.94, 0.88, 0.80))
          amount.assign(0.96)
        })
        If(id.equal(S_G25_01), () => {
          bedPig.mulAssign(vec3(0.67, 0.83, 0.97))
          bedSurf.x.assign(min(0.33, bedSurf.x))
        })
        If(id.equal(S_G16_01).or(id.equal(S_G27_01)), () => {
          bedSurf.z.mulAssign(float(0.57).add(sin(uTerrainTime.mul(1.17).add(wear.mul(5.0))).mul(0.21)))
        })
        outPig.assign(mix(fallback.pigment, bedPig, amount))
        outGrad.assign(mix(fallback.gradient, bedGrad, amount))
        outSurf.assign(mix(fallback.surface, bedSurf, amount))
      })
    })
    return {pigment: outPig, gradient: outGrad, surface: outSurf}
  }

  const sourceLand = (world, pIn, warp, wear, cliff, faceUp, soil, wallIn, atlasPowderVar) => {
    const xz = world.xz
    const p = pIn.toVar()
    const wallPig = wallIn.pigment.toVar()
    const wallGrad = wallIn.gradient.toVar()
    const wallSurf = wallIn.surface.toVar()

    If(isSlotF(uAtlasSlots.w, S_G08_01).or(isSlotF(uAtlasSlots.w, S_G14_01)), () => {
      p.assign(xz)
      wallPig.assign(vec3(0.119, 0.143, 0.185).mul(float(0.66).add(bedLuma(wallPig))))
    }).ElseIf(isSlotF(uAtlasSlots.w, S_G27_01), () => {
      wallPig.assign(vec3(0.134, 0.14, 0.239).mul(float(0.69).add(bedLuma(wallPig))))
    }).ElseIf(isSlotF(uAtlasSlots.w, S_G03_01), () => {
      wallPig.assign(mix(wallPig, vec3(0.35, 0.303, 0.238), 0.29))
    }).ElseIf(isSlotF(uAtlasSlots.w, S_G15_01), () => {
      wallPig.mulAssign(vec3(0.73, 0.57, 0.53))
    })

    const dx = dFdx(p)
    const dy = dFdy(p)
    const wx = dFdx(xz)
    const wy = dFdy(xz)
    const center = sourceAt(ivec2(floor(xz.div(16.0))))
    const basin = sourceBasin(center).and(sourceLiquid(center).not())

    const tide = float(1.0).sub(smoothstep(1.0, 12.0, world.y.sub(uAtlasWaterLevel).add(wear.sub(0.5).mul(3.0))))
    If(tide.greaterThan(0.0), () => {
      wallPig.mulAssign(mix(vec3(1.0), vec3(0.65, 0.74, 0.81), tide))
      wallSurf.x.assign(mix(wallSurf.x, 0.34, tide))
    })
    const wall = {pigment: wallPig, gradient: wallGrad, surface: wallSurf}

    const fringe = warp.mul(9.0).toVar()
    const organicBiome = isSlotF(uAtlasSlots.w, S_G25_01)
      .or(isSlotF(uAtlasSlots.w, S_G03_01))
      .or(isSlotF(uAtlasSlots.w, S_G24_01))
      .or(isSlotF(uAtlasSlots.w, S_G03_02))
    If(organicBiome, () => {
      const fleck = vec2(wetNoise(xz.mul(0.089)), wetNoise(xz.mul(0.127).add(31.4))).sub(0.5)
      const edge = smoothstep(vec2(0.04), vec2(0.43), abs(fract(xz.div(16.0)).sub(0.5)))
      fringe.assign(edge.mul(clamp(warp.mul(12.0).add(fleck.mul(9.0)), vec2(-6.0), vec2(6.0))))
    })

    // Interpolate the original WC brush centres, never the four repeated
    // survey samples or the numeric material IDs. Keep SC subcell masks.
    const wide = brushStride.greaterThan(1.0)
    If(wide, () => {
      const detail = vec2(wetNoise(xz.mul(.113)),wetNoise(xz.mul(.087).add(11.4))).sub(.5)
      fringe.assign(brushShift(xz).add(detail.mul(7.0)))
    })
    // W3E vertices live on a 48-unit lattice, unlike the 64-unit centres
    // in the generic local layout. Do not shift the original paths by half a tile.
    const native = brushStride.equal(3.0)
    const q = xz.add(select(basin, vec2(0.0), fringe)).div(brushStride.mul(16.0))
      .sub(select(native,float(0),float(.5)))
    const cell = ivec2(floor(q).mul(brushStride).add(select(native,float(0),floor(brushStride.mul(.5)))))
    const stepX = ivec2(int(brushStride),0), stepZ = ivec2(0,int(brushStride))
    const f = select(wide, smoothstep(vec2(0),vec2(1),fract(q)),smoothstep(vec2(0.05), vec2(0.95), fract(q)))
    const id0 = sourceAt(cell)
    const id1 = sourceAt(cell.add(stepX))
    const id2 = sourceAt(cell.add(stepZ))
    const id3 = sourceAt(cell.add(stepX).add(stepZ))

    const snowDrift = vec2(wetNoise(xz.mul(0.029).add(4.7)), wetNoise(xz.mul(0.037).sub(11.2))).sub(0.5)
    const snowFine = vec2(wetNoise(xz.mul(0.091).add(17.1)), wetNoise(xz.mul(0.113).sub(6.4))).sub(0.5)
    const snowQ = xz.add(clamp(snowDrift.mul(18.0).add(snowFine.mul(7.0)), vec2(-13.0), vec2(13.0))).div(16.0).sub(0.5)
    const sCell = ivec2(floor(snowQ))
    const sf0 = fract(snowQ)
    const sf = sf0.mul(sf0).mul(vec2(3.0).sub(sf0.mul(2.0)))
    const fineSnow = mix(
      mix(snowBrush(sourceAt(sCell)), snowBrush(sourceAt(sCell.add(ivec2(1, 0)))), sf.x),
      mix(snowBrush(sourceAt(sCell.add(ivec2(0, 1)))), snowBrush(sourceAt(sCell.add(ivec2(1, 1)))), sf.x),
      sf.y,
    )
    const coverageSnow = select(wide, mix(mix(snowBrush(id0),snowBrush(id1),f.x),
      mix(snowBrush(id2),snowBrush(id3),f.x),f.y),fineSnow)
    if (atlasPowderVar) {
      // Let the native snow crystals remain visible through a thin settled
      // layer. Weather-driven accumulation and fresh tracks remain separate.
      const pack=select(native,float(.63).add(wear.mul(.24)),float(1))
      const snowEdge=select(native,smoothstep(.12,.94,coverageSnow),smoothstep(.22,.88,coverageSnow))
      atlasPowderVar.assign(select(sourceBasin(center),float(0),snowEdge.mul(float(1).sub(cliff)).mul(pack)))
    }

    const bWarp = clamp(warp.mul(9.0).add(vec2(wetNoise(xz.mul(0.073).add(3.1)), wetNoise(xz.mul(0.089).sub(9.4))).sub(0.5).mul(6.5)), vec2(-6.0), vec2(6.0))
    const bq = xz.add(bWarp).div(16.0).sub(0.5)
    const bCell = ivec2(floor(bq))
    const bf0 = fract(bq)
    const bf = bf0.mul(bf0).mul(vec2(3.0).sub(bf0.mul(2.0)))
    const bId0 = sourceAt(bCell)
    const bId1 = sourceAt(bCell.add(ivec2(1, 0)))
    const bId2 = sourceAt(bCell.add(ivec2(0, 1)))
    const bId3 = sourceAt(bCell.add(ivec2(1, 1)))
    const b0 = sourceBasin(bId0).and(sourceLiquid(bId0).not())
    const b1 = sourceBasin(bId1).and(sourceLiquid(bId1).not())
    const b2 = sourceBasin(bId2).and(sourceLiquid(bId2).not())
    const b3 = sourceBasin(bId3).and(sourceLiquid(bId3).not())
    const basinCover = mix(
      mix(select(b0, float(1.0), float(0.0)), select(b1, float(1.0), float(0.0)), bf.x),
      mix(select(b2, float(1.0), float(0.0)), select(b3, float(1.0), float(0.0)), bf.x),
      bf.y,
    )
    const hasBasin = basin.or(basinCover.greaterThan(0.02))
    const basinFill = select(hasBasin, smoothstep(0.26, 0.78, basinCover).mul(smoothstep(0.36, 0.86, faceUp)), float(0.0))

    const baseHost = bedMix(soil, wall, cliff)
    const hostPig = baseHost.pigment.toVar()
    const hostGrad = baseHost.gradient.toVar()
    const hostSurf = baseHost.surface.toVar()

    If(basinFill.lessThan(0.995), () => {
      const a = authoredBed(id0, p, dx, dy, wear, soil)
      const allSame = id0.equal(id1).and(id0.equal(id2)).and(id0.equal(id3))
      If(allSame, () => {
        const m = bedMix(a, wall, cliff)
        hostPig.assign(m.pigment)
        hostGrad.assign(m.gradient)
        hostSurf.assign(m.surface)
      }).Else(() => {
        const bPig = a.pigment.toVar(), bGrad = a.gradient.toVar(), bSurf = a.surface.toVar()
        If(id1.notEqual(id0), () => {
          const s = authoredBed(id1, p, dx, dy, wear, soil)
          bPig.assign(s.pigment); bGrad.assign(s.gradient); bSurf.assign(s.surface)
        })
        const cPig = a.pigment.toVar(), cGrad = a.gradient.toVar(), cSurf = a.surface.toVar()
        If(id2.equal(id1), () => {
          cPig.assign(bPig); cGrad.assign(bGrad); cSurf.assign(bSurf)
        }).ElseIf(id2.notEqual(id0), () => {
          const s = authoredBed(id2, p, dx, dy, wear, soil)
          cPig.assign(s.pigment); cGrad.assign(s.gradient); cSurf.assign(s.surface)
        })
        const dPig = a.pigment.toVar(), dGrad = a.gradient.toVar(), dSurf = a.surface.toVar()
        If(id3.equal(id2), () => {
          dPig.assign(cPig); dGrad.assign(cGrad); dSurf.assign(cSurf)
        }).ElseIf(id3.equal(id1), () => {
          dPig.assign(bPig); dGrad.assign(bGrad); dSurf.assign(bSurf)
        }).ElseIf(id3.notEqual(id0), () => {
          const s = authoredBed(id3, p, dx, dy, wear, soil)
          dPig.assign(s.pigment); dGrad.assign(s.gradient); dSurf.assign(s.surface)
        })
        const top = bedMix(a, {pigment: bPig, gradient: bGrad, surface: bSurf}, f.x)
        const bot = bedMix({pigment: cPig, gradient: cGrad, surface: cSurf}, {pigment: dPig, gradient: dGrad, surface: dSurf}, f.x)
        const floorTex = bedMix(top, bot, f.y)
        const m = bedMix(floorTex, wall, cliff)
        hostPig.assign(m.pigment)
        hostGrad.assign(m.gradient)
        hostSurf.assign(m.surface)
      })
    })

    If(hasBasin, () => {
      const basinId = select(basin, center, select(b0, bId0, select(b1, bId1, select(b2, bId2, bId3))))
      If(basinId.equal(S_G15_01), () => {
        const hotRim = smoothstep(0.04, 0.34, basinCover)
          .mul(float(1.0).sub(smoothstep(0.34, 0.76, basinCover)))
          .mul(smoothstep(0.3, 0.8, faceUp))
        hostPig.assign(mix(hostPig, hostPig.mul(vec3(0.55, 0.35, 0.30)).add(vec3(0.24, 0.065, 0.012)), hotRim.mul(0.72)))
        hostSurf.z.assign(max(hostSurf.z, hotRim.mul(0.26)))
      })
      If(basinFill.greaterThan(0.005), () => {
        const colour = atlasChannel(float(basinId), xz, uTerrainTime, float(1.0).sub(basinFill), float(1.0), soil.pigment, vec2(0.0), wx, wy)
        const emission = select(basinId.equal(S_G15_01), float(0.52), float(0.16))
        hostPig.assign(mix(hostPig, colour, basinFill))
        hostGrad.assign(mix(hostGrad, vec3(0.0), basinFill))
        hostSurf.assign(mix(hostSurf, vec3(0.72, 0.02, emission), basinFill))
      })
    })

    // Resolve the finer grain once per fragment, after mixing neighbours.
    If(organicBiome.and(hasBasin.not()), () => {
      const grit = wetNoise(xz.mul(.52).add(warp.mul(1.35)))
      const chip = wetNoise(xz.mul(.167).add(warp.mul(.63)))
      const wash = smoothstep(.29, .73, wear.add(chip.sub(.5).mul(.28)))
      const flecks = smoothstep(.68, .81, grit.mul(.58).add(chip.mul(.42)))
      const patina = mix(vec3(.83,.8,.74), vec3(1.08,1.11,1.1), wash)
      const stain = patina.mul(grit.mul(.26).add(.86)).add(flecks.mul(.31)).toVar()
      const relief = float(1.03).add(chip.mul(.69)).toVar()
      const rough = wash.sub(.5).mul(.32).toVar()
      If(jungle, () => {
        // Interpolate the same four brush IDs as the substrate. Keep the
        // broader alluvial bands off leaves, rock walls and masonry.
        const soil = mix(mix(mineralBrush(id0), mineralBrush(id1), f.x),
          mix(mineralBrush(id2), mineralBrush(id3), f.x), f.y).mul(cliff.oneMinus())
        // Bend the existing world-space warp across its other axis. Let
        // broad mineral veins carry the contrast, leaving sparse fine grit.
        const curl = warp.y.mul(warp.x.mul(1.23).add(.65)).sub(warp.x.mul(.81))
        const silt = smoothstep(-.31, .32, curl.add(chip.sub(.5).mul(.12)))
        const tint = mix(vec3(.79,.88,.99), vec3(1.09,1.03,.92), silt)
        const fines = grit.mul(.074).add(.96).add(flecks.mul(.056))
        stain.assign(mix(stain, tint.mul(fines), soil))
        relief.assign(mix(relief, float(1.04).add(chip.mul(.17)), soil))
        rough.assign(mix(rough, silt.sub(.5).mul(.13), soil))
      })
      hostPig.mulAssign(stain)
      hostGrad.mulAssign(relief)
      hostSurf.x.assign(clamp(hostSurf.x.add(rough),.12,.96))
    })
    return {pigment: hostPig, gradient: hostGrad, surface: hostSurf}
  }

  return {snowBrush, looseSoil, authoredBed, sourceLand}
}
