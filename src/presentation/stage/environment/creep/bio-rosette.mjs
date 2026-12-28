import * as T from 'three'

export const ROSETTE_ATLAS_SIZE = 2048
export const ROSETTE_TILE_SIZE = 1024
export const ROSETTE_WORLD_EXTENT = 460

const EDT_INF = 1e9
const EXTERIOR_LIMIT = 140
const CONTOUR_PASSES = 3

// Merge neighbouring occupied spans, including their dependency halo.
// Disconnected bases must not force a single map-wide transform. The
// Cartesian product of these runs may include empty rectangles but never
// omits any covered texel and never visits one twice.
function spans(active, out, margin) {
  let count=0
  for (let i=0; i<active.length; i++) {
    if (!active[i]) continue
    const start=Math.max(0,i-margin)
    if (!count || start>out[count-1]) {
      out[count]=start
      count+=2
    }
    out[count-1]=Math.min(active.length,i+margin+1)
  }
  return count
}

function edt1d(f, n, out, v, z) {
  let k = 0
  v[0] = 0
  z[0] = -1e20
  z[1] = 1e20
  for (let q = 1; q < n; q++) {
    const fq = f[q] + q * q
    let vk = v[k]
    let s = (fq - (f[vk] + vk * vk)) / (2 * (q - vk))
    while (s <= z[k]) {
      k--
      vk = v[k]
      s = (fq - (f[vk] + vk * vk)) / (2 * (q - vk))
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = 1e20
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    const dx = q - v[k]
    out[q] = dx * dx + f[v[k]]
  }
}

/**
 * Bake paired 2048x2048 RGBA8 4-quadrant procedural branching vascular atlases:
 *   1. `rosette`: R = vessel cord, G = adhesive collar bed, B = 3D relief height, A = translucent vesicles
 *   2. `flow`:    R = continuous vessel arc-length (0..1, dilated across collar),
 *                 G = arterial crimson inner lumen mask (0..1),
 *                 B = venous cyan-blue inner lumen mask (0..1),
 *                 A = per-vessel phase seed (0..1, dilated across collar)
 */
let _cachedRosettePayloads = null

export function bakeVascularRosettePair() {
  const S = ROSETTE_ATLAS_SIZE
  if (_cachedRosettePayloads) {
    const rosette = new T.DataTexture(_cachedRosettePayloads.pixels, S, S, T.RGBAFormat)
    rosette.wrapS = T.ClampToEdgeWrapping
    rosette.wrapT = T.ClampToEdgeWrapping
    rosette.minFilter = T.LinearMipmapLinearFilter
    rosette.magFilter = T.LinearFilter
    rosette.anisotropy = 4
    rosette.flipY = false
    rosette.generateMipmaps = true
    rosette.needsUpdate = true
    const flow = new T.DataTexture(_cachedRosettePayloads.flowPixels, S, S, T.RGBAFormat)
    flow.wrapS = T.ClampToEdgeWrapping
    flow.wrapT = T.ClampToEdgeWrapping
    flow.minFilter = T.LinearFilter
    flow.magFilter = T.LinearFilter
    flow.flipY = false
    flow.generateMipmaps = false
    flow.needsUpdate = true
    return {rosette, flow}
  }
  const {sqrt, max, min, sin, cos, pow, round, floor, ceil, PI} = Math
  const TILE = ROSETTE_TILE_SIZE
  const EXT = ROSETTE_WORLD_EXTENT
  const scale = TILE / (2 * EXT) // ~1.113 texels per world unit
  const pixels = new Uint8Array(S * S * 4)
  const flowPixels = new Uint8Array(S * S * 4)

  const tilePixels = TILE * TILE
  const tubes = new Float32Array(tilePixels)
  const diam = new Float32Array(tilePixels)
  const buds = new Float32Array(tilePixels)
  const under = new Float32Array(tilePixels)
  const redLumen = new Float32Array(tilePixels)
  const cyanLumen = new Float32Array(tilePixels)
  const arcDist = new Float32Array(tilePixels)
  const branchSeed = new Float32Array(tilePixels)
  const metaOwner = new Float32Array(tilePixels)
  const sat = x => max(0, min(1, x))
  const sq = x => x * x

  for (let quad = 0; quad < 4; quad++) {
    tubes.fill(0)
    diam.fill(0)
    buds.fill(0)
    under.fill(0)
    redLumen.fill(0)
    cyanLumen.fill(0)
    arcDist.fill(0)
    branchSeed.fill(0)
    metaOwner.fill(0)

    let seed = (954033 + quad * 131071) | 0
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296

    const dab = (wx, wz, r, seedBody = false, bloodType = -1, pathDist = 0, vSeed = 0) => {
      const u = (wx + EXT) * scale
      const v = (wz + EXT) * scale
      const rad = r * scale
      const extent = 2.35 * rad
      const left = max(8, floor(u - extent))
      const right = min(TILE - 9, ceil(u + extent))
      const top = max(8, floor(v - extent))
      const bot = min(TILE - 9, ceil(v + extent))
      const invR2 = 1 / (rad * rad)
      const thickGain = sat(0.55 + 0.45 * ((r - 1.10) / 3.0))
      const normDist = sat(pathDist / 480)
      for (let y = top; y <= bot; y++) {
        const dy2 = sq(y - v)
        const rowOff = y * TILE
        for (let x = left; x <= right; x++) {
          const d = (sq(x - u) + dy2) * invR2
          if (d > 5.52) continue
          const i = rowOff + x
          const mound = max(0, 1 - d)
          const col = (seedBody ? 0.72 : 1.0) * sq(1 - d / 5.52)
          if (seedBody) {
            const b = sqrt(mound)
            if (b > buds[i]) buds[i] = b
          } else {
            const rounded = mound * (1.52 - 0.52 * mound)
            if (rounded > tubes[i]) {
              tubes[i] = rounded
              diam[i] = r
              // 1:1 vessel-over-vessel occlusion: topmost vessel owns this pixel's blood channel cleanly
              const vMask = rounded * thickGain
              redLumen[i] = bloodType === 0 ? vMask : 0
              cyanLumen[i] = bloodType === 1 ? vMask : 0
              if (bloodType >= 0) {
                metaOwner[i] = 1.0 + rounded
                arcDist[i] = normDist
                branchSeed[i] = vSeed
              }
            }
            // Dilate arc-length & phase across the outer collar only where no vessel centerline already owns it
            if (bloodType >= 0 && col * 0.85 > metaOwner[i]) {
              metaOwner[i] = col * 0.85
              arcDist[i] = normDist
              branchSeed[i] = vSeed
            }
          }
          if (col > under[i]) under[i] = col
        }
      }
    }

    const vesicles = (wx, wz, r, bloodType = -1, pathDist = 0, vSeed = 0) => {
      dab(wx, wz, r, true, bloodType, pathDist, vSeed)
      for (let k = 0; k < 7; k++) {
        const a = rand() * PI * 2
        const dist = r * (1.12 + rand() * 1.25)
        dab(
          wx + cos(a) * dist,
          wz + sin(a) * dist,
          max(1.05, r * (0.18 + 0.36 * rand())),
          true,
          bloodType,
          pathDist + dist * 0.35,
          vSeed,
        )
      }
    }

    const vessel = (wx, wz, bearing, length, r, gen, bloodType, startDist, vSeed) => {
      let a = bearing
      let tx = wx
      let tz = wz
      let lean = 0
      let split = (0.11 + 0.09 * rand()) * length
      let bleb = (0.05 + 0.25 * rand()) * length
      const wobble = rand() * 6.28
      const wiggle = rand() * 6.28
      const step = 0.52
      let hand = rand() > 0.5 ? 1 : -1
      for (let d = 0; d < length; d += step) {
        const u = d / length
        const curDist = startDist + d
        const turn = 0.29 * sin(wobble + d * 0.081) + 0.17 * cos(wiggle + d * 0.149) + 0.28 * lean
        // Keep tip radius >= 1.08 world units (~2.4 texels full width) so bilinear filtering stays razor-smooth
        const rr = (1.08 + (r - 1.08) * (1 - u)) * (0.91 + 0.11 * cos(0.39 * d + wobble) + 0.08 * sin(d * 0.15))
        a += (bearing + turn - a) * 0.134
        lean = 0.924 * lean + rand() * 0.264 - 0.132
        tx += cos(a) * step
        tz += sin(a) * step
        if (tx * tx + tz * tz > 448 * 448) break
        dab(tx, tz, rr, false, bloodType, curDist, vSeed)
        if (rr > 1.55 && d > bleb) {
          if (rand() > 0.38) {
            vesicles(
              tx + sin(a) * rr * hand,
              tz - cos(a) * rr * hand,
              1.1 + rand() * min(3.6, rr * 1.05),
              bloodType,
              curDist,
              vSeed,
            )
          }
          bleb += 24 + 48 * rand()
        }
        if (gen > 0 && d > split) {
          const childLen = min((1.16 - u) * length * (0.24 + 0.38 * rand()), gen === 2 ? 142 : 46)
          const childR = max(1.10, rr * (0.55 + 0.28 * rand()))
          // Active main trunks carry blood smoothly into ~50% of primary forks; fine twigs stay quiet dark creep
          const childType = (bloodType >= 0 && gen === 2 && rand() < 0.50) ? bloodType : -1
          const childSeed = (vSeed + (rand() - 0.5) * 0.08 + 1) % 1
          vessel(tx, tz, a + hand * (0.33 + rand() * 0.88), childLen, childR, gen - 1, childType, curDist, childSeed)
          hand = -hand
          split += gen === 2 ? 22 + rand() * 32 : 12 + rand() * 18
        }
      }
    }

    // 26 primary trunks: ~62% stay classic dark plum; 5 arterial red + 5 venous cyan-blue existing trunks carry peristaltic blood
    const primaryCount = 26
    for (let j = 0; j < primaryCount; j++) {
      const a = ((j + 0.38 * rand()) / primaryCount) * PI * 2
      const reach = (398 + 46 * rand()) * (0.92 + 0.12 * sin(a * 3 + quad * 1.7))
      const slot = (j + quad * 3) % 13
      const bType = (slot === 0 || slot === 5 || (slot === 10 && j < 13)) ? 0
        : (slot === 2 || slot === 8 || (slot === 12 && j < 13)) ? 1 : -1
      vessel(0, 0, a, reach, 3.2 + rand() * 2.8, 2, bType, 0, rand())
    }

    // 18 mid-ring intercalated vessels: 3 red + 3 cyan-blue outer existing vessels carry peristaltic pulses
    const secondaryCount = 18
    for (let j = 0; j < secondaryCount; j++) {
      const a = ((j + 0.5 + 0.35 * rand()) / secondaryCount) * PI * 2
      const rStart = 128 + 86 * rand()
      const slot = (j + quad * 2) % 6
      const bType = slot === 1 ? 0 : slot === 4 ? 1 : -1
      vessel(
        cos(a) * rStart,
        sin(a) * rStart,
        a + (rand() - 0.5) * 0.28,
        295 - rStart * 0.42 + 45 * rand(),
        2.25 + rand() * 1.35,
        1,
        bType,
        rStart,
        rand(),
      )
    }

    // Central colony vascular nexus + scattered mucosal blister clusters (stay un-glowed dark vesicles)
    vesicles(0, 0, 9.2, -1, 0, 0.15)
    for (let j = 0; j < 96; j++) {
      const ang = rand() * PI * 2
      const rad = 28 + 365 * sqrt(rand())
      vesicles(cos(ang) * rad, sin(ang) * rad, 1.15 + rand() * 2.85, -1, rad, rand())
    }

    const qOffX = (quad & 1) * TILE
    const qOffY = (quad >> 1) * TILE
    const invScale = 1 / scale
    for (let y = 0; y < TILE; y++) {
      const wz = (y + 0.5) * invScale - EXT
      const wz2 = wz * wz
      const srcRow = y * TILE
      const dstRow = (qOffY + y) * S + qOffX
      for (let x = 0; x < TILE; x++) {
        const i = srcRow + x
        const uVal = under[i]
        const tVal = tubes[i]
        const bVal = buds[i]
        if (uVal <= 0.0005 && tVal <= 0.0005 && bVal <= 0.0005) continue
        const wx = (x + 0.5) * invScale - EXT
        const dist = sqrt(wx * wx + wz2)
        const rim = sat((446 - dist) / 28)
        if (rim <= 0) continue
        const relief = sat((0.18 * uVal + tVal * (0.36 + 0.11 * min(4.5, diam[i])) + 0.50 * bVal) * rim)
        const o = (dstRow + x) * 4
        pixels[o] = round(255 * sat(tVal * rim))
        pixels[o + 1] = round(255 * sat(uVal * rim))
        pixels[o + 2] = round(255 * relief)
        pixels[o + 3] = round(255 * sat(bVal * rim))

        flowPixels[o] = round(255 * sat(arcDist[i]))
        flowPixels[o + 1] = round(255 * sat(redLumen[i] * rim))
        flowPixels[o + 2] = round(255 * sat(cyanLumen[i] * rim))
        flowPixels[o + 3] = round(255 * sat(branchSeed[i]))
      }
    }
  }

  const rosette = new T.DataTexture(pixels, S, S, T.RGBAFormat)
  rosette.wrapS = T.ClampToEdgeWrapping
  rosette.wrapT = T.ClampToEdgeWrapping
  rosette.minFilter = T.LinearMipmapLinearFilter
  rosette.magFilter = T.LinearFilter
  rosette.anisotropy = 4
  rosette.flipY = false
  rosette.generateMipmaps = true
  rosette.needsUpdate = true

  const flow = new T.DataTexture(flowPixels, S, S, T.RGBAFormat)
  flow.wrapS = T.ClampToEdgeWrapping
  flow.wrapT = T.ClampToEdgeWrapping
  flow.minFilter = T.LinearFilter
  flow.magFilter = T.LinearFilter
  flow.flipY = false
  flow.generateMipmaps = false
  flow.needsUpdate = true

  _cachedRosettePayloads = {pixels, flowPixels}
  return {rosette, flow}
}

export function bakeVascularRosetteAtlas() {
  return bakeVascularRosettePair().rosette
}

/**
 * Allocation-free 2D Euclidean Signed Distance Field + separable Gaussian smoother
 * producing HalfFloat RGBA16F DataTexture payloads for dynamic creep rendering.
 */
export class CreepSdfWorkspace {
  texCols = 0
  texRows = 0

  ensure(texCols, texRows, waterMask) {
    if (this.texCols === texCols && this.texRows === texRows && this.waterMask === waterMask) return
    // Two imported layouts can have equal dimensions but different shores.
    this.waterMask = waterMask
    this.texCols = texCols
    this.texRows = texRows
    const n = texCols * texRows
    const maxDim = Math.max(texCols, texRows)

    this.interpMass = new Float32Array(n)
    this.sdf = new Float32Array(n)
    this.tmp = new Float32Array(n)
    this.tmpG = new Float32Array(n)
    this.tmpA = new Float32Array(n)
    this.distOutSq = new Float32Array(n)
    this.distInSq = new Float32Array(n)

    this.activeX = new Uint8Array(texCols)
    this.activeY = new Uint8Array(texRows)
    this.boundsX = new Int32Array(texCols*2)
    this.boundsY = new Int32Array(texRows*2)
    this.rowStart = new Int32Array(texRows)
    this.rowEnd = new Int32Array(texRows)
    this.edtF = new Float64Array(maxDim)
    this.edtD = new Float64Array(maxDim)
    this.edtV = new Int32Array(maxDim)
    this.edtZ = new Float64Array(maxDim + 1)

    // Pre-smooth water/cliff mask so root tendrils retract naturally near shorelines
    // The SDF isn't needed until build(). Reuse it for the startup blur.
    const shoreSmooth = this.sdf
    for (let i = 0; i < n; i++) shoreSmooth[i] = waterMask[i] ? 1.0 : 0.0
    this.blurScalar(shoreSmooth, 3)
    const toHalf = T.DataUtils.toHalfFloat
    this.shoreHalf = new Uint16Array(n)
    // Bake the exact untouched texels with the shoreline. G and A now
    // interpolate directly into their blur buffers, freeing the same bytes.
    const blank = this.blankHalf = new Uint16Array(n * 4)
    const land = toHalf(-110), blocked = toHalf(-28), one = toHalf(1), low = toHalf(.28)
    for (let i = 0; i < n; i++) {
      this.shoreHalf[i] = toHalf(Math.max(0, Math.min(1, shoreSmooth[i])))
      blank[4*i] = waterMask[i] ? land : blocked
      blank[4*i+1] = one
      blank[4*i+2] = waterMask[i] ? this.shoreHalf[i] : 0
      blank[4*i+3] = low
    }
    this.clearSupport()
    this.dirty = false
  }

  clearSupport() {
    this.sdf.fill(-EXTERIOR_LIMIT)
    this.interpMass.fill(0)
    this.tmpG.fill(1)
    this.tmpA.fill(.28)
    this.distOutSq.fill(EDT_INF)
    this.distInSq.fill(0)
  }

  blurScalar(buf, passes, left=0, top=0, right=this.texCols, bottom=this.texRows) {
    const {texCols: stride, tmp} = this
    // Work bounds are exclusive at right and bottom. The halo is constant
    // there, or the interval ends at the true edge of the texture.
    for (let pass=0; pass<passes; pass++) {
      for (let y=top; y<bottom; y++) {
        const start=y*stride+left, end=y*stride+right
        for (let i=start; i<end; i++) {
          const outer=buf[Math.max(start,i-2)]+buf[Math.min(end-1,i+2)]
          const inner=buf[Math.max(start,i-1)]+buf[Math.min(end-1,i+1)]
          tmp[i]=outer/16+inner/4+buf[i]*.375
        }
      }
      // Keep both passes row-major, so neighbouring outputs reuse all
      // five cache lines. The tap weights and Float32 rounding are unchanged.
      for (let y=top; y<bottom; y++) {
        const a=Math.max(top,y-2)*stride, b=Math.min(bottom-1,y+2)*stride
        const c=Math.max(top,y-1)*stride, d=Math.min(bottom-1,y+1)*stride
        const row=y*stride
        for (let x=left; x<right; x++) {
          buf[row+x]=(tmp[a+x]+tmp[b+x])/16+(tmp[c+x]+tmp[d+x])/4+tmp[row+x]*.375
        }
      }
    }
  }

  runEdt2d(gridSq, left=0, top=0, right=this.texCols, bottom=this.texRows) {
    const {texCols: stride, edtF, edtD, edtV, edtZ} = this
    const width=right-left,height=bottom-top
    for (let y=top; y<bottom; y++) {
      const row=y*stride+left
      for (let x=0; x<width; x++) edtF[x]=gridSq[row+x]
      edt1d(edtF,width,edtD,edtV,edtZ)
      for (let x=0; x<width; x++) gridSq[row+x]=edtD[x]
    }
    for (let x=left; x<right; x++) {
      const col=top*stride+x
      for (let y=0; y<height; y++) edtF[y]=gridSq[col+y*stride]
      edt1d(edtF,height,edtD,edtV,edtZ)
      for (let y=0; y<height; y++) gridSq[col+y*stride]=edtD[y]
    }
  }

  /**
   * Build HalfFloat RGBA16F field data and populate active 1024x1024 chunk keys.
   */
  build({
    raw,
    cols,
    rows,
    upsample,
    texelWorld,
    waterMask,
    zergPads,
    outHalf,
    chunkWorld,
    chunksX,
    chunksZ,
    activeChunks,
  }) {
    const {texCols, texRows, interpMass, sdf, distOutSq, distInSq, tmpG, tmpA} = this
    const invUp = 1 / upsample
    const {activeX,activeY,boundsX,boundsY,rowStart,rowEnd}=this
    if (this.dirty) this.clearSupport()
    this.dirty = true
    activeX.fill(0)
    activeY.fill(0)

    // Rows with no encoded cells on either side of a bilinear sample
    // have identical defaults on land and water. Include nonzero cells
    // even with zero mass; they can still carry distance and vigor.
    for (let y=0; y<rows; y++) {
      const row = y * cols
      let first = 0, end = cols
      while (first < cols && !raw[row+first]) first++
      while (end > first && !raw[row+end-1]) end--
      rowStart[y] = first
      rowEnd[y] = first < cols ? end : 0
    }

    // 1. Bilinearly upsample cell mass (0..1), source distance (0..1), and fed vigor (0.28..1.0)
    for (let ty = 0; ty < texRows; ty++) {
      const gy = (ty + 0.5) * invUp - 0.5
      const y0 = Math.max(0, Math.min(rows - 1, Math.floor(gy)))
      const y1 = Math.max(0, Math.min(rows - 1, y0 + 1))
      const fy = Math.max(0, Math.min(1, gy - y0))
      const wy0 = 1 - fy
      const r0 = y0 * cols
      const r1 = y1 * cols
      const tRow = ty * texCols
      const first = Math.min(rowStart[y0], rowStart[y1])
      if (first === cols) continue
      // A bilinear sample can touch a cell on either side of the union.
      const start = Math.max(0, (first - 1) * upsample)
      const end = Math.min(texCols, (Math.max(rowEnd[y0], rowEnd[y1]) + 1) * upsample)

      for (let tx = start; tx < end; tx++) {
        const idx = tRow + tx
        if (waterMask[idx] === 0) continue
        const gx = (tx + 0.5) * invUp - 0.5
        const x0 = Math.max(0, Math.min(cols - 1, Math.floor(gx)))
        const x1 = Math.max(0, Math.min(cols - 1, x0 + 1))
        const fx = Math.max(0, Math.min(1, gx - x0))
        const wx0 = 1 - fx

        const p00 = raw[r0 + x0]
        const p10 = raw[r0 + x1]
        const p01 = raw[r1 + x0]
        const p11 = raw[r1 + x1]

        if ((p00 | p10 | p01 | p11) === 0) continue

        // Include the entire interpolated support, even weak or decaying
        // cells below the visible threshold: they still affect G and A.
        activeX[tx]=activeY[ty]=1
        const m00 = (p00 & 63) / 63
        const m10 = (p10 & 63) / 63
        const m01 = (p01 & 63) / 63
        const m11 = (p11 & 63) / 63

        const w00 = wx0 * wy0
        const w10 = fx * wy0
        const w01 = wx0 * fy
        const w11 = fx * fy

        const m = m00 * w00 + m10 * w10 + m01 * w01 + m11 * w11
        interpMass[idx] = m

        const mw00 = w00 * (0.02 + m00)
        const mw10 = w10 * (0.02 + m10)
        const mw01 = w01 * (0.02 + m01)
        const mw11 = w11 * (0.02 + m11)
        const mwSum = mw00 + mw10 + mw01 + mw11

        const d00 = p00 ? ((p00 >> 7) & 63) / 63 : 1
        const d10 = p10 ? ((p10 >> 7) & 63) / 63 : 1
        const d01 = p01 ? ((p01 >> 7) & 63) / 63 : 1
        const d11 = p11 ? ((p11 >> 7) & 63) / 63 : 1

        const v00 = p00 ? (((p00 >> 6) & 1) ? 1.0 : 0.28) : 0.28
        const v10 = p10 ? (((p10 >> 6) & 1) ? 1.0 : 0.28) : 0.28
        const v01 = p01 ? (((p01 >> 6) & 1) ? 1.0 : 0.28) : 0.28
        const v11 = p11 ? (((p11 >> 6) & 1) ? 1.0 : 0.28) : 0.28

        tmpG[idx] = (d00 * mw00 + d10 * mw10 + d01 * mw01 + d11 * mw11) / mwSum
        tmpA[idx] = (v00 * mw00 + v10 * mw10 + v01 * mw01 + v11 * mw11) / mwSum

        const inside = m >= 0.42
        distOutSq[idx] = inside ? 0 : EDT_INF
        distInSq[idx] = inside ? EDT_INF : 0
      }
    }

    // 2. All pixels beyond this halo have distance <= -140 even
    // after the half-texel adjustment. Keep one exterior sample on
    // every side so the inward distance also stays exact. Always clear
    // old support on shrink/relocation, including the CPU occlusion field.
    const halo=Math.ceil(EXTERIOR_LIMIT/texelWorld+.5)+1
    const colsEnd=spans(activeX,boundsX,halo)
    const rowsEnd=spans(activeY,boundsY,halo)
    for (let j=0;j<rowsEnd;j+=2) for(let k=0;k<colsEnd;k+=2) {
      const top=boundsY[j],bottom=boundsY[j+1],left=boundsX[k],right=boundsX[k+1]
      this.runEdt2d(distOutSq,left,top,right,bottom)
      this.runEdt2d(distInSq,left,top,right,bottom)
      for (let y=top; y<bottom; y++) {
        const end=y*texCols+right
        for(let i=y*texCols+left; i<end; i++){
          const m=interpMass[i]
          const inside=waterMask[i]!==0 && m>=.42
          let d=inside ? (Math.sqrt(distInSq[i])-.5)*texelWorld
                       : -(Math.sqrt(distOutSq[i])-.5)*texelWorld
          if(Math.abs(d)<texelWorld*1.75 && waterMask[i]!==0){
            d+=(m-.42)*texelWorld*.92
          }
          sdf[i]=Math.max(-EXTERIOR_LIMIT,Math.min(220,d))
        }
      }
    }

    // 3. Organically wrap grounded Zerg structures sitting on/near creep so base claws never overhang bare dirt
    if (zergPads && zergPads.length > 0) {
      for (let k = 0; k < zergPads.length; k++) {
        const pad = zergPads[k]
        const ctx = Math.max(0, Math.min(texCols - 1, Math.floor(pad.x / texelWorld)))
        const cty = Math.max(0, Math.min(texRows - 1, Math.floor(pad.y / texelWorld)))
        if (sdf[cty * texCols + ctx] < -26) continue
        const reach = pad.r + 28
        const margin = reach + 42
        const minX = Math.max(0, Math.floor((pad.x - margin) / texelWorld))
        const maxX = Math.min(texCols - 1, Math.ceil((pad.x + margin) / texelWorld))
        const minY = Math.max(0, Math.floor((pad.y - margin) / texelWorld))
        const maxY = Math.min(texRows - 1, Math.ceil((pad.y + margin) / texelWorld))
        activeX.fill(1,minX,maxX+1)
        activeY.fill(1,minY,maxY+1)
        for (let ty = minY; ty <= maxY; ty++) {
          const wz = (ty + 0.5) * texelWorld
          const rowOff = ty * texCols
          for (let tx = minX; tx <= maxX; tx++) {
            const idx = rowOff + tx
            if (waterMask[idx] === 0) continue
            const wx = (tx + 0.5) * texelWorld
            const padSdf = reach - Math.hypot(wx - pad.x, wz - pad.y)
            if (padSdf > sdf[idx]) sdf[idx] = padSdf
          }
        }
      }
    }

    // 4. Three five-tap passes can influence six additional texels.
    // Include that whole margin, including any pad beyond the EDT box.
    const border=halo+2*CONTOUR_PASSES
    const blurCols=spans(activeX,boundsX,border)
    const blurRows=spans(activeY,boundsY,border)
    for (let j=0;j<blurRows;j+=2) for(let k=0;k<blurCols;k+=2) {
      const top=boundsY[j],bottom=boundsY[j+1],left=boundsX[k],right=boundsX[k+1]
      this.blurScalar(sdf,CONTOUR_PASSES,left,top,right,bottom)
      this.blurScalar(tmpG,1,left,top,right,bottom)
      this.blurScalar(tmpA,1,left,top,right,bottom)
    }

    // 5. Pack HalfFloat RGBA16F and mark active 1024x1024 terrain chunks
    const toHalf = T.DataUtils.toHalfFloat
    // Copying the immutable background also clears old bases and supports
    // a recycled texture or a different destination on any build. Preserve
    // the row-major chunk discovery order across disconnected windows.
    outHalf.set(this.blankHalf)
    for (let j=0; j<blurRows; j+=2) for (let y=boundsY[j]; y<boundsY[j+1]; y++) {
      const wz = (y + 0.5) * texelWorld
      const rowOff = y * texCols
      for (let k=0; k<blurCols; k+=2) for (let x=boundsX[k]; x<boundsX[k+1]; x++) {
        const idx = rowOff + x
        if (waterMask[idx] === 0) continue
        const rawD = sdf[idx]
        if (rawD <= -109.9 && tmpG[idx] >= 0.9995 && tmpA[idx] <= 0.2805) continue
        const o = idx * 4
        const d = Math.max(-110, Math.min(190, rawD))
        outHalf[o] = toHalf(d)
        outHalf[o + 1] = toHalf(Math.max(0, Math.min(1, tmpG[idx])))
        outHalf[o + 3] = toHalf(Math.max(0.24, Math.min(1, tmpA[idx])))

        // Root tendrils can reach up to +36 world units beyond sdf = 0
        if (d > -44) {
          const wx = (x + 0.5) * texelWorld
          const minCkX = Math.max(0, Math.floor((wx - 56) / chunkWorld))
          const maxCkX = Math.min(chunksX - 1, Math.floor((wx + 56) / chunkWorld))
          const minCkZ = Math.max(0, Math.floor((wz - 56) / chunkWorld))
          const maxCkZ = Math.min(chunksZ - 1, Math.floor((wz + 56) / chunkWorld))
          for (let cz = minCkZ; cz <= maxCkZ; cz++) {
            for (let cx = minCkX; cx <= maxCkX; cx++) {
              activeChunks.add(cz * 1024 + cx)
            }
          }
        }
      }
    }
  }
}
