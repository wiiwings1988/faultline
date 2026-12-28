// Diffuse transfer between the visible faces of a height field. All RGB
// operations are linear. Direct sunlight and open sky are *sources* here,
// never added to the receiving texel unless they bounce off another face.
const sectors = 16
const skyIrradiance = .24
const sideHeight = 40
const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)))

// Store one representative receiver per sector for the second gather.
// The primary gather integrates each newly visible interval individually.
const weightBits = 11, weightMax = (1 << weightBits) - 1
const maxSteps = 1 << (16 - weightBits)

function ray(x, z, cellX, cellZ, cols, stride, reach, sun) {
  const scale = Math.max(Math.abs(x) / cellX, Math.abs(z) / cellZ)
  const offset = new Int32Array(maxSteps), index = new Int32Array(maxSteps)
  const gx = new Int8Array(maxSteps), gz = new Int8Array(maxSteps)
  const inverse = new Float32Array(maxSteps), along = new Float32Array(maxSteps)
  const travel = new Float32Array(maxSteps), segment = new Float32Array(maxSteps), fade = new Float32Array(maxSteps)
  let count = 0
  for (let i = 1; i <= maxSteps; i++) {
    const dx = Math.round(i * x / (scale * cellX))
    const dz = Math.round(i * z / (scale * cellZ))
    const length = Math.hypot(dx * cellX, dz * cellZ)
    if (length > reach) break
    offset[count] = dx + dz * stride
    index[count] = dx + dz * cols
    gx[count] = dx
    gz[count] = dz
    inverse[count] = 1 / length
    travel[count] = i / scale
    segment[count] = 1 / Math.hypot((dx-(gx[count-1] || 0))*cellX, (dz-(gz[count-1] || 0))*cellZ)
    along[count] = (sun[0] * dx * cellX + sun[2] * dz * cellZ) / length
    // The angular area already accounts for distance. Only taper the
    // artificial cutoff, to avoid a hard halo at the last sampled ring.
    fade[count] = Math.min(1, (1 - length / reach) * 4)
    count++
  }
  return {count, offset, index, inverse, along, travel, segment, fade, gx, gz}
}

function paint(albedo, i, rgb) {
  albedo[3*i] = byte(rgb[0])
  albedo[3*i+1] = byte(rgb[1])
  albedo[3*i+2] = byte(rgb[2])
}

// Estimate the receiver tangent in height units per cell. Use the two
// smaller, same-signed rises, including one-sided differences at the map
// edge. This removes a planar slope without smoothing away a one-cell wall.
function tangent(field, a, axis) {
  if (field[a-axis] === -Infinity) a += axis
  else if (field[a+axis] === -Infinity) a -= axis
  const left = field[a] - field[a-axis], right = field[a+axis] - field[a]
  return left*right > 0 && Number.isFinite(left+right)
    ? (left > 0 ? Math.min(left,right) : Math.max(left,right)) : 0
}

/**
 * Texel centres cover [0,width] x [0,height] in row-major X,+Z order.
 * RGB = clamp(3 * reflected irradiance), A = diffuse sky visibility.
 * upward RGB = clamp(2 * ground return to vertical receivers), A stores
 * the underlying terrain height (y + 64) / 320, even under static props.
 * heights and albedo are the upper envelope of land and static objects.
 * yieldFrame may throw/reject to cancel; no state is published mid-bake.
 */
export async function bakeIndirect({
  width, height, step, heightAt, surfaceAt, obstacles = [],
  sunDirection = [-860, 1450, -620], yieldFrame, shouldYield,
}) {
  if (![width,height,step].every(v => Number.isFinite(v) && v > 0)) {
    throw new RangeError('Invalid indirect-light grid dimensions')
  }
  const cols = Math.ceil(width / step), rows = Math.ceil(height / step)
  const cellX = width / cols, cellZ = height / rows
  const n = cols * rows
  const heights = new Float32Array(n), albedo = new Uint8Array(n * 3)
  const data = new Uint8Array(n * 4), upward = new Uint8Array(n * 4)
  // Scheduling belongs to the caller. With only a yield callback, split
  // the job deterministically by the number of cells visited.
  let batch = 0
  const pause = (work = cols) => {
    if (!yieldFrame) return false
    if (shouldYield) return shouldYield()
    batch += work
    if (batch < 32768) return false
    batch = 0
    return true
  }
  for (let j = 0; j < rows; j++) {
    const z = (j + .5) * cellZ
    for (let i = j * cols, x = 0; x < cols; i++, x++) {
      const u = (x + .5) * cellX
      heights[i] = heightAt(u,z)
      upward[4*i+3] = byte((heights[i]+64)/320)
      paint(albedo, i, surfaceAt(u,z))
    }
    if (pause()) await yieldFrame()
  }

  // A prop's height is relative to the ground, never to the last prop.
  // Keep tiny footprints on at least their closest texel.
  const ground = obstacles.length ? heights.slice() : heights
  if (obstacles.length) {
    for (const o of obstacles) {
      const {x,z,radius:r,height:h,color} = o
      if (!(r > 0 && h > 0) || x+r < 0 || z+r < 0 || x-r > width || z-r > height) continue
      const left = Math.max(0, Math.floor((x-r)/cellX))
      const right = Math.min(cols-1, Math.floor((x+r)/cellX))
      const top = Math.max(0, Math.floor((z-r)/cellZ))
      const bottom = Math.min(rows-1, Math.floor((z+r)/cellZ))
      const cx = Math.floor(x/cellX), cz = Math.floor(z/cellZ)
      for (let j = top; j <= bottom; j++) {
        const dz = (j+.5)*cellZ-z
        for (let k = left; k <= right; k++) {
          const dx = (k+.5)*cellX-x
          if (dx*dx + dz*dz > r*r && (cx !== k || cz !== j)) continue
          const i = j*cols+k, roof = ground[i]+h
          if (roof <= heights[i]) continue
          heights[i] = roof
          paint(albedo, i, color)
        }
      }
      if (pause((bottom-top+1)*(right-left+1))) await yieldFrame()
    }
  }

  const reach = Math.max(224, 3 * Math.max(cellX,cellZ))
  const border = Math.min(maxSteps, Math.ceil(reach / Math.min(cellX,cellZ)))
  const stride = cols + 2*border, start = border * (stride+1)
  // A low apron represents open boundaries and removes bounds tests in
  // the ray loop. A straight ray leaving the rectangle cannot re-enter.
  const field = new Float32Array(stride * (rows+2*border)).fill(-Infinity)
  for (let j = 0; j < rows; j++) field.set(heights.subarray(j*cols, (j+1)*cols), start+j*stride)
  const tiltX = new Float32Array(n), tiltZ = new Float32Array(n)
  for (let j = 0; j < rows; j++) {
    for (let i = j*cols, a = start+j*stride, x = 0; x < cols; i++, a++, x++) {
      tiltX[i] = tangent(field, a, 1)
      tiltZ[i] = tangent(field, a, stride)
    }
    if (pause()) await yieldFrame()
  }

  const norm = Math.hypot(...sunDirection)
  if (!norm || !Number.isFinite(norm)) throw new RangeError('Invalid sun direction')
  const sun = sunDirection.map(v => v / norm)
  const sunlit = new Uint8Array(n)
  if (sun[1] > 0) {
    sunlit.fill(1)
    const horizontal = Math.hypot(sun[0], sun[2])
    if (horizontal > 1e-6) {
      const line = ray(sun[0]/horizontal, sun[2]/horizontal, cellX, cellZ, cols, stride, reach, sun)
      const rise = line.travel.map(t => t * sun[1] / horizontal)
      for (let j = 0; j < rows; j++) {
        for (let x = 0, a = start+j*stride; x < cols; x++, a++) {
          const y = field[a]
          for (let k = 0; k < line.count; k++) {
            if (field[a+line.offset[k]] > y + rise[k]) {
              sunlit[j*cols+x] = 0
              break
            }
          }
        }
        if (pause()) await yieldFrame()
      }
    }
  }

  const first = new Float32Array(n*3), blocked = new Float32Array(n)
  const sectorsHit = new Uint16Array(n*sectors)
  const paths = []
  for (let d = 0; d < sectors; d++) {
    const angle = d * 2 * Math.PI / sectors
    const path = ray(Math.cos(angle), Math.sin(angle), cellX, cellZ, cols, stride, reach, sun)
    paths.push(path)
    const {offset,index,inverse,along,fade,count,gx,gz,segment} = path
    for (let j = 0; j < rows; j++) {
      for (let i = j*cols, a = start+j*stride, x = 0; x < cols; i++, a++, x++) {
        const y = field[a], tx = tiltX[i], tz = tiltZ[i]
        let horizon = 0, coverage = 0, total = 0, largest = 0, peak = 0
        for (let k = 0; k < count; k++) {
          const h = field[a+offset[k]]
          const slope = (h-y-tx*gx[k]-tz*gz[k])*inverse[k]
          if (slope <= horizon) continue
          horizon = slope
          // Integral of cos(theta) over a visible elevation interval,
          // divided by pi. Equal azimuth sectors share the same 1/N factor.
          const next = slope*slope/(1+slope*slope)
          const weight = (next-coverage)*fade[k]
          coverage = next
          total += weight
          if (weight > largest) { largest = weight; peak = k }
          const hit = i+index[k]
          if (!sunlit[hit]) continue
          // The visible face rises towards the donor. A sun-facing scarp
          // returns its own colour, a backlit one receives sky only.
          const pitch = (h - (k ? field[a+offset[k-1]] : y))*segment[k]
          const cosine = Math.max(0, sun[1]-pitch*along[k])/Math.sqrt(1+pitch*pitch)
          const power = weight*cosine/(sectors*255)
          first[3*i] += albedo[3*hit]*power
          first[3*i+1] += albedo[3*hit+1]*power
          first[3*i+2] += albedo[3*hit+2]*power
        }
        if (total > 0) {
          blocked[i] += total/sectors
          sectorsHit[d*n+i] = (peak << weightBits) | Math.round(total*weightMax)
        }
      }
      if (pause()) await yieldFrame()
    }
  }

  // Reuse the dominant face of each sector for sky-lit diffuse return
  // and a second sun bounce. Read only the previous pass, never a result
  // already updated this sweep. The receiver's own BRDF belongs in shader.
  for (let j = 0; j < rows; j++) {
    for (let i = j*cols; i < (j+1)*cols; i++) {
      let r = first[3*i], g = first[3*i+1], b = first[3*i+2]
      if (blocked[i] > 0) for (let d = 0; d < sectors; d++) {
        const link = sectorsHit[d*n+i]
        if (!link) continue
        const hit = i + paths[d].index[link >>> weightBits]
        const amount = (link & weightMax) / (weightMax*sectors*255)
        const sky = skyIrradiance*(1-blocked[hit])
        r += amount*albedo[3*hit]*(sky+first[3*hit])
        g += amount*albedo[3*hit+1]*(sky+first[3*hit+1])
        b += amount*albedo[3*hit+2]*(sky+first[3*hit+2])
      }
      data[4*i] = byte(r*3)
      data[4*i+1] = byte(g*3)
      data[4*i+2] = byte(b*3)
      data[4*i+3] = byte(1-blocked[i])
    }
    if (pause()) await yieldFrame()
  }
  // The horizontal gather is complete. Reuse its RGB scratch space for
  // outgoing ground radiance, including light received from other faces.
  // Fold normal length into the emitter so it is paid once per donor.
  for (let j = 0; j < rows; j++) {
    for (let i = j*cols; i < (j+1)*cols; i++) {
      const tx = tiltX[i]/cellX, tz = tiltZ[i]/cellZ
      const inv = 1/Math.sqrt(1+tx*tx+tz*tz)
      const beam = sunlit[i]*Math.max(0,sun[1]-sun[0]*tx-sun[2]*tz)*inv
      const irradiance = beam + skyIrradiance*(1-blocked[i])
      for (let c = 0; c < 3; c++) {
        first[3*i+c] = albedo[3*i+c]*(inv/255)*(irradiance + data[4*i+c]/765)
      }
    }
    if (pause()) await yieldFrame()
  }

  // Reverse the elevation search for a receiver on a vertical wall or
  // prop. Use every other primary ray. Average over horizontal normals
  // since this grid stores RGB, not a directional basis. For a level
  // patch the projected diffuse form factor is
  // 2/pi * height * r² * dr / (height²+r²)², shared by all azimuths.
  const sideReach = Math.max(144, 2.5 * Math.max(cellX,cellZ))
  const floorRays = []
  for (let d = 0; d < sectors; d += 2) {
    const path = paths[d]
    const r2 = new Float32Array(path.count), area = new Float32Array(path.count)
    let count = 0
    for (let k = 0; k < path.count; k++) {
      const distance = 1/path.inverse[k]
      if (distance >= sideReach) break
      r2[k] = distance*distance
      const fade = Math.min(1,(1-distance/sideReach)*4)
      area[k] = (4/(Math.PI*sectors))*r2[k]*fade/path.segment[k]
      count++
    }
    floorRays.push({...path,r2,area,count})
  }
  for (let j = 0; j < rows; j++) {
    for (let i = j*cols, a = start+j*stride, x = 0; x < cols; i++, a++, x++) {
      const y = ground[i]+sideHeight
      let r = 0, g = 0, b = 0
      for (const path of floorRays) {
        const {count,offset,index,inverse,gx,gz,r2,area} = path
        let horizon = Infinity
        for (let k = 0; k < count; k++) {
          const drop = y-field[a+offset[k]]
          if (drop <= 0 || drop === Infinity) break
          const slope = drop*inverse[k]
          if (slope >= horizon) continue
          horizon = slope
          // Raised obstacles still occlude lower surfaces behind them,
          // but do not become sources of light from below.
          if (drop < sideHeight) continue
          const hit = i+index[k]
          const facing = drop+tiltX[hit]*gx[k]+tiltZ[hit]*gz[k]
          if (facing <= 0) continue
          const sq = r2[k]+drop*drop
          const w = area[k]*facing/(sq*sq)
          r += first[3*hit]*w
          g += first[3*hit+1]*w
          b += first[3*hit+2]*w
        }
      }
      upward[4*i] = byte(r*2)
      upward[4*i+1] = byte(g*2)
      upward[4*i+2] = byte(b*2)
    }
    if (pause()) await yieldFrame()
  }
  return {cols,rows,data,upward,heights,albedo}
}
