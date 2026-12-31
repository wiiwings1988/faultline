// Geometry shared by offline plates, proof sheets and the live HUD
// adapter. All boxes are half-open, in atlas coordinates. The screen
// transform changes width only in the centre of the inspector.
import {bandColumns} from './rail.mjs'

export const hudScale = (width, height) => Math.min(1.35, width / 1280, height / 800)

export function layout(die, width, height, scale = hudScale(width, height), open = false) {
  const [left, right, top, bottom] = die.deck
  const lo = die.insert[0]
  // Production omits the right portrait post. End the rail
  // on the unadorned command lip, even in a narrow drawer.
  const hi = open ? die.commandsInsert[1] : die.insert[1]
  const pitch = scale * die.pitch
  const extra = width / pitch - (right - left)
  // The two immutable ends keep the same pitch as the sockets. Between
  // them only the two material bands are drawn, over the black opening.
  const bands = die.rail.bands.map(b => {
    if (!open) return bandColumns(b, extra)
    const ornaments = b.ornaments.filter(o => o.kind !== 'centre')
    return bandColumns({...b, hi, ornaments}, extra)
  })
  // runs contains the fixed left and right ranges only. Each band
  // supplies its own intervening surface and retained shoulder widths.
  const runs = [[left, lo, 0, (lo - left) * pitch], [hi, right, width - (right - hi) * pitch, width]]
  const x = u => (u - left + (u >= hi ? extra : 0)) * pitch
  const y = v => height - (bottom - v) * pitch
  const box = ([l, t, r, b]) => [x(l), y(t), x(r), y(b)]
  return {runs, bands, scale, pitch, extra, box, top: y(top), open}
}

// Fit an arbitrary rectangular world into the unclipped square.
export function mapContent([l, t, r, b], worldWidth, worldHeight) {
  const s = Math.min((r - l) / worldWidth, (b - t) / worldHeight)
  return [(l + r - worldWidth * s) / 2, (t + b - worldHeight * s) / 2, (l + r + worldWidth * s) / 2, (t + b + worldHeight * s) / 2]
}

// Compute all cell edges from one side length, avoiding fractional
// accumulation or separate width/height fitting by grid tracks.
export function slots(box, cols, metrics) {
  const {side, gapX, gapY} = metrics
  return Array.from({length: cols * 3}, (_, i) => {
    const l = box[0] + (i % cols) * (side + gapX)
    const t = box[1] + Math.floor(i / cols) * (side + gapY)
    return [l, t, l + side, t + side]
  })
}
