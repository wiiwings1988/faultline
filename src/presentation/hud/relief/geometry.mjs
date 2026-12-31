import {BufferAttribute, BufferGeometry} from 'three'
import {atlasWidth as W, dieFor, fitRail} from './layout.mjs'
import {layout} from './projection.mjs'

const FIELD_STEP = 4
const MESH_STEP = 8
function samples(a, b, left, right) {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / MESH_STEP))
  return Array.from({length: n + 1}, (_, i) => [a + (b - a) * i / n, left + (right - left) * i / n])
}

// A single projection for every material. A UV seam always gets a separate
// column so a cropped strip cannot interpolate through the skipped artwork.
export function reliefPieces(race, viewport, width, scale, open, projection) {
  const {screenW, screenH, port, bank, gauge} = viewport
  const die = dieFor(race)
  const {deck: [, , top, bottom], header, headerRail, pitch} = die
  const pieces = []
  const headRows = samples(header[4], header[7], -1, (header[7] - header[4]) * gauge - 1)
  for (const [span, right] of [[port, false], [bank, true]]) {
    const runs = fitRail(header[0], header[3], 0, span, gauge, headerRail)
    for (const [from, to, x1, x2] of runs) {
      const columns = right ? samples(W - to, W - from, screenW - x2, screenW - x1) : samples(from, to, x1, x2)
      pieces.push({columns, rows: headRows, isDeck: false})
    }
  }

  const y = sy => screenH + (sy - bottom) * pitch * scale
  const rows = samples(top, bottom, y(top), y(bottom))
  const fit = projection ?? layout(die, width * scale, screenH, scale, open)
  const [west, east] = fit.runs
  // Keep both source ranges disjoint. The plate occupies [0,W) and
  // the generated rail starts at W, with the same texel pitch. Its
  // separate atlas interval drives continuous lighting across both joins.
  const span = east[0] + fit.extra - west[1]
  pieces.push({columns: samples(...west), rows, isDeck: true})
  pieces.push({columns: samples(W, W + span, west[3], east[2]), rows, isDeck: true, centre: [west[1], east[0]]})
  pieces.push({columns: samples(...east), rows, isDeck: true})
  // At a cut the two source columns differ. Blend their adjoining material
  // over a short distance; a mirrored return already shares a source column.
  const ordered = pieces.filter(piece => !piece.isDeck).sort((a, b) => a.columns[0][1] - b.columns[0][1])
  for (let i = 1; i < ordered.length; i++) {
    const a = ordered[i - 1], b = ordered[i]
    const [u, x] = a.columns.at(-1), [v, y] = b.columns[0]
    if (Math.abs(x - y) > .01 || Math.abs(u - v) < 1) continue
    a.endOffset = v - u
    b.startOffset = u - v
  }
  return pieces
}

export function makeRelief(race, field, viewport, width, scale, open, projection, strip) {
  const die = dieFor(race)
  const pieces = reliefPieces(race, viewport, width, scale, open, projection)
  // Write directly into GPU buffers. Avoid temporary boxed vertex arrays
  // and their collection during a layout change in the middle of a match.
  let count = 0, cells = 0
  for (const {columns, rows} of pieces) {
    count += columns.length * rows.length
    cells += (columns.length - 1) * (rows.length - 1)
  }
  const positions = new Float32Array(count * 3), uv = new Float32Array(count * 2)
  const railUv = new Float32Array(count * 2).fill(-1)
  const tissue = new Uint8Array(count), join = new Float32Array(count * 2)
  const indices = new (count > 65535 ? Uint32Array : Uint16Array)(cells * 6)
  let v = 0, offset = 0
  for (const {columns, rows, isDeck, centre, startOffset = 0, endOffset = 0} of pieces) {
    const thickness = isDeck ? 12 * scale : 5
    const first = columns[0][0], last = columns.at(-1)[0]
    const feather = Math.min(17, Math.abs(last - first) * .5)
    for (let j = 0; j < rows.length; j++) {
      const [sy, py] = rows[j]
      const row = Math.floor(sy / FIELD_STEP) * (W / FIELD_STEP)
      for (let i = 0; i < columns.length; i++, v++) {
        const [sx, px] = columns[i]
        const u = (sx - first) / (last - first)
        const atlasX = centre ? centre[0] + u * (centre[1] - centre[0]) : sx
        let heights = field, k = (row + Math.floor(atlasX / FIELD_STEP)) * 2
        if (centre && strip) {
          const [, , top, bottom] = die.deck
          railUv[2 * v] = u
          railUv[2 * v + 1] = (sy - top) / (bottom - top)
          // Endpoints share their heights with the neighbouring cap.
          if (i > 0 && i < columns.length - 1) {
            heights = strip.field
            const fieldRow = Math.min((sy >> 2) - (top >> 2), heights.length / (strip.width * 2) - 1)
            k = 2 * (fieldRow * strip.width + Math.min(strip.width - 1, Math.floor(u * strip.width)))
          }
        }
        const z = heights[k] * thickness / 255
        positions[3 * v] = px
        positions[3 * v + 1] = -py
        positions[3 * v + 2] = z
        uv[2 * v] = atlasX / W
        uv[2 * v + 1] = sy / die.height
        const distance = Math.min(Math.abs(sx - first), Math.abs(sx - last))
        tissue[v] = heights[k + 1] * Math.min(1, distance / 11)
        if (startOffset || endOffset) {
          const off = Math.abs(sx - first) < Math.abs(sx - last) ? startOffset : endOffset
          const weight = Math.max(0, 1 - distance / feather)
          join[2 * v] = off / W
          join[2 * v + 1] = off ? .5 * weight * weight : 0
        }
        if (i && j) {
          const a = v - columns.length - 1
          indices[offset++] = a
          indices[offset++] = v - 1
          indices[offset++] = a + 1
          indices[offset++] = a + 1
          indices[offset++] = v - 1
          indices[offset++] = v
        }
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  geometry.setAttribute('railUv', new BufferAttribute(railUv, 2))
  geometry.setAttribute('tissue', new BufferAttribute(tissue, 1, true))
  geometry.setAttribute('seam', new BufferAttribute(join, 2))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  return geometry
}
