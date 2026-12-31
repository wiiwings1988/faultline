import plates from '../../../../assets/hud/21/plates.json' with {type: 'json'}

export const atlasWidth = 2172
export const atlasHeight = 724
const headers = {
  zerg: {header: [44, 125, 804, 1040, 30, 65, 108, 154], headerRail: [357, 686], gauge: .42},
  protoss: {header: [26, 183, 848, 1037, 30, 63, 123, 149], headerRail: [270, 730], gauge: .39},
  terran: {header: [55, 140, 970, 1049, 43, 102, 170, 207], headerRail: [380, 640], gauge: .33},
}

// Grid extents cover all touched texels, just as in the baker's glass
// check. Layout below uses the exact logical cell size about this centre.
const bounds = ([l, t, r, b]) => [Math.floor(l), Math.floor(t), Math.ceil(r), Math.ceil(b)]
export const dies = Object.fromEntries(Object.entries(plates.starcraft).map(([race, d]) => [race, {
  ...headers[race],
  ...d,
  commandGrid: bounds(d.commandGrid),
}]))

export function dieFor(race) {
  return dies[race] ?? dies.terran
}

export function headerLayout(race, screenW) {
  const {header: [l, a, b, r, t, c, d], headerRail: rail, gauge: nominal} = headers[race] ?? headers.terran
  const port = Math.min(342, Math.max(284, screenW * .21), screenW * .36)
  const bank = Math.min(528, Math.max(386, screenW * .325), screenW * .63)
  const caps = rail[0] - l + r - rail[1]
  const gauge = Math.min(nominal, port / (caps + 4), bank / (caps + 4))
  return {
    port, bank, gauge, outer: (a - l) * gauge, inner: (r - b) * gauge,
    mid: ((c + d) / 2 - t) * gauge - 1, clearance: (d - c) * gauge,
  }
}

export function instruments(race) {
  const die = dieFor(race)
  const {deck: [l, r, , bottom], pitch, radar, inspector, radio, commands, commandGrid, radarRail} = die
  const y0 = 234 - bottom * pitch
  const inset = ([x, t, right, b], anchor) => ({
    l: x, t, r: right, b, x: (x - anchor) * pitch, y: y0 + t * pitch,
    width: (right - x) * pitch, height: (b - t) * pitch,
  })
  const right = (a, b) => (r - (a + b) / 2) * pitch
  const side = Math.round(die.cell.side * pitch)
  const gapX = Math.round(die.cell.gapX * pitch), gapY = Math.round(die.cell.gapY * pitch)
  const gridWidth = cols => cols * side + (cols - 1) * gapX
  const gridHeight = 3 * side + 2 * gapY
  const gridY = rect => y0 + (rect[1] + rect[3]) * pitch / 2
  const inspectorLeft = (inspector[0] - l) * pitch + 6
  const inspectorRight = (r - inspector[2]) * pitch + 6
  const railSlots = {}
  if (radarRail?.slots) {
    for (const [k, slot] of Object.entries(radarRail.slots)) {
      railSlots[k] = inset(slot, l)
    }
  }
  return {
    y0,
    side, gapX, gapY,
    commandCols: die.commandCols,
    radar: inset(radar, l),
    radarPlot: inset(die.radarPlot, l),
    radio: inset(radio, r),
    commands: inset(commands, r),
    railSlots,
    radarIconSize: (radarRail?.iconSize ?? 28) * pitch,
    inspectorLeft,
    inspectorRight,
    inspectorTop: y0 + inspector[1] * pitch,
    inspectorBottom: y0 + inspector[3] * pitch,
    selection: inspectorLeft,
    selectionEnd: inspectorRight,
    cardRight: right(commandGrid[0], commandGrid[2]),
    cardTop: gridY(commandGrid) - gridHeight / 2,
    cardBottom: gridY(commandGrid) + gridHeight / 2,
    cardWidth: gridWidth(die.commandCols),
    cardHeight: gridHeight,
    top: y0 + commands[1] * pitch,
    cutoff: y0 + commands[3] * pitch,
  }
}

// Return [source start, source end, destination start, destination end] for top header rails.
export function fitRail(left, right, start, end, pitch, [lo, hi]) {
  const runs = []
  let cursor = start
  function put(a, b) {
    if (Math.abs(a - b) < 1e-6) return
    const next = cursor + Math.abs(b - a) * pitch
    runs.push([a, b, cursor, next])
    cursor = next
  }
  const extra = (end - start) / pitch - (right - left)
  if (Math.abs(extra) < 1e-6) return [[left, right, start, end]]
  if (extra < 0) {
    const cut = (lo + hi + extra) / 2
    if (cut < lo - 1e-5) throw Error('HUD aperture has no room for its two end pieces')
    put(left, cut)
    put(cut - extra, right)
  } else {
    const pairs = Math.ceil(extra / (2 * (hi - lo)))
    put(left, hi)
    for (let i = 0; i < pairs; i++) {
      const turn = hi - extra / (2 * pairs)
      put(hi, turn)
      put(turn, hi)
    }
    put(hi, right)
  }
  return runs
}
