import * as T from 'three'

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

    // Pre-smooth water/cliff mask to attenuate edge noise at the shoreline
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

        // Keep a conservative border for the translucent fringe and its noise.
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
