// PLACEHOLDER_WC3. Local melee layout only. Read four data members, never the
// source map's script, imports, player definitions or executable object data.
import type {CrosscraftMapSource, LocalData} from '../domain/field-layout.ts'
import type {FieldBiome, Pos, Wc3UgcPlacedDestructable, Wc3UgcPlacedUnit} from '../domain/shared.ts'
import {WC3_BASE_TREES} from '../domain/wc3-ugc/catalog-ref.ts'
import {MpqArchiveReader, readLayoutMember} from './mpq.ts'
import {extractWarcraftUgcPayload} from './wc3-ugc/archive.ts'
import {parseSlkTable} from './wc3-ugc/object-data.ts'

export {WC3_BASE_TREES}

const WORLD_SCALE = 3 / 8
const TILE = 128 * WORLD_SCALE
const CELLS = TILE / 16
const SERVICES = new Set(['ngme', 'ntav', 'nmer', 'ngad', 'nmoo', 'nfoh'])
const RANDOM_CREEP_BY_LEVEL = ['nkob', 'nkob', 'ngno', 'nftr', 'nogr', 'nogr', 'ngst'] as const
const PACKED_MAGIC = 'WC3L'
const MAX_TREES = 16384
const MAX_NEUTRALS = 1024

class Reader {
  readonly data: DataView
  offset = 0

  constructor(bytes: Uint8Array, signature?: string) {
    this.data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (signature && this.id() !== signature) throw Error('魔兽地图数据标识错误，预期 ' + signature)
  }

  take(n: number) {
    const start = this.offset
    if (n < 0 || n > this.data.byteLength - start) throw Error('魔兽地图数据不完整')
    this.offset += n
    return start
  }

  u8() { return this.data.getUint8(this.take(1)) }
  i32() { return this.data.getInt32(this.take(4), true) }
  u32() { return this.data.getUint32(this.take(4), true) }

  count(limit: number) {
    const n = this.u32()
    if (n > limit) throw Error('魔兽地图记录数量超出支持范围')
    return n
  }

  coord() {
    const value = this.data.getFloat32(this.take(4), true)
    if (!Number.isFinite(value)) throw Error('魔兽地图坐标无效')
    return value
  }

  cstring() {
    const start = this.offset
    const bytes = new Uint8Array(this.data.buffer, this.data.byteOffset, this.data.byteLength)
    let end = start
    while (end < bytes.length && bytes[end] !== 0) end++
    if (end >= bytes.length) throw Error('魔兽地图字符串未闭合')
    this.offset = end + 1
    let out = ''
    for (let i = start; i < Math.min(end, start + 64); i++) out += String.fromCharCode(bytes[i])
    return out
  }

  id() { return String.fromCharCode(this.u8(), this.u8(), this.u8(), this.u8()) }
}

/** Extract custom destructable rawcodes inheriting from base trees in optional war3map.w3b (v1–v3) or Widgetized DestructableData.slk. */
export function readWarcraftCustomTrees(w3b?: Uint8Array, destructableSlk?: Uint8Array): ReadonlySet<string> {
  const trees = new Set(WC3_BASE_TREES)
  if (destructableSlk && destructableSlk.byteLength > 0) {
    for (const [id, rec] of parseSlkTable(destructableSlk)) {
      if ((rec.targType ?? '').toLowerCase().includes('tree')) trees.add(id)
    }
  }
  if (!w3b || w3b.byteLength < 12) return trees
  try {
    const reader = new Reader(w3b)
    const version = reader.u32()
    if (version < 1 || version > 3) return trees
    for (let table = 0; table < 2; table++) {
      if (reader.offset + 4 > w3b.byteLength) break
      const objects = reader.count(4096)
      for (let i = 0; i < objects; i++) {
        const origId = reader.id()
        const newId = reader.id()
        const sets = version >= 3 ? reader.count(64) : 1
        let isTree = trees.has(origId)
        for (let s = 0; s < sets; s++) {
          if (version >= 3) reader.take(8)
          const mods = reader.count(512)
          for (let m = 0; m < mods; m++) {
            const modId = reader.id()
            const vtype = reader.u32()
            let strVal = ''
            if (vtype === 0) reader.i32()
            else if (vtype === 1 || vtype === 2) reader.take(4)
            else if (vtype === 3) strVal = reader.cstring()
            else return trees
            reader.take(4)
            if (modId === 'btar') isTree = strVal.toLowerCase().includes('tree')
          }
        }
        if (isTree && /^[a-zA-Z0-9_]{4}$/.test(newId)) trees.add(newId)
      }
    }
    return trees
  } catch {
    return trees
  }
}

function readTerrain(w3e: Uint8Array, wpm: Uint8Array) {
  const land = new Reader(w3e, 'W3E!')
  const version = land.u32()
  if (version !== 11 && version !== 12) throw Error('仅支持 W3E 第 11 或 12 版地形数据')
  const pointStride = version === 12 ? 8 : 7
  const rampBit = version === 12 ? 64 : 16
  const texMask = version === 12 ? 63 : 15
  const tileset = String.fromCharCode(land.u8())
  land.take(4)
  const tileIds = Array.from({length: land.count(version === 12 ? 64 : 32)}, () => land.id())
  land.take(4 * land.count(64))
  const width = land.u32() - 1, height = land.u32() - 1
  const ox = land.coord(), oy = land.coord()
  const columns = width * CELLS, rows = height * CELLS
  if ([columns, rows].some(n => n < 96 || n > 1536 || n % 4)) throw Error('魔兽地图需要 32 至 512 格宽高')
  const path = new Reader(wpm, 'MP3W')
  if (path.u32() !== 0 || path.u32() !== width * 4 || path.u32() !== height * 4) {
    throw Error('魔兽地图通行层与地形尺寸不匹配')
  }
  const pointCount = (width + 1) * (height + 1)
  const start = land.take(pointCount * pointStride)
  const pathStart = path.take(width * height * 16)
  const walk = new Uint8Array(columns * rows), build = new Uint8Array(walk.length)
  const water = new Uint8Array(walk.length), ramps = new Uint8Array(walk.length)
  const bridge = new Uint8Array(walk.length)
  const elevation = new Uint8Array(walk.length)
  const terrain = new Float32Array(pointCount)
  const layers = new Uint8Array(pointCount)
  let low = 15, high = 0
  for (let i = 0; i < pointCount; i++) {
    const offset = start + i * pointStride
    const level = layers[i] = w3e[offset + pointStride - 1] & 15
    terrain[i] = (land.data.getUint16(offset, true) - 8192) / 4
    low = Math.min(low, level)
    high = Math.max(high, level)
  }

  // Source maps can sculpt a hill hundreds of units high on the *same*
  // walkable terrace. Preserve the cliff tiers without turning that brush
  // into a vision blocker, and stay inside the camera's 210-unit pick ray.
  const tierHeight = Math.min(48, 180 / Math.max(1, high - low))
  for (let i = 0; i < pointCount; i++) {
    const relief = 8 * terrain[i] / (120 + Math.abs(terrain[i]))
    terrain[i] = (layers[i] - low) * tierHeight + relief
  }
  // WC3 starts in the lower left, the battle grid in the upper left. Keep
  // the 3/8 scale in both axes and project WPM 4×4 samples to 3×3 nav cells.
  const stride = columns + 1
  const heights = new Float32Array(stride * (rows + 1))
  let dryMinHeight = Infinity, anyMinHeight = Infinity
  for (let y = 0; y <= rows; y++) {
    const j = Math.min(height - 1, Math.floor((rows - y) / CELLS))
    const v = (rows - y) / CELLS - j
    const py = Math.floor((rows - y - .5) * 4 / CELLS)
    for (let x = 0; x <= columns; x++) {
      const i = Math.min(width - 1, Math.floor(x / CELLS))
      const u = x / CELLS - i
      const a = j * (width + 1) + i, b = a + width + 1
      const z = (terrain[a] * (1-u) + terrain[a + 1] * u) * (1-v) +
        (terrain[b] * (1-u) + terrain[b + 1] * u) * v
      heights[y * stride + x] = z
      if (x === columns || y === rows) continue
      const index = y * columns + x
      const flags = wpm[pathStart + py * width * 4 + Math.floor((x + .5) * 4 / CELLS)]
      const vertex = (v > .5 ? b : a) + (u >= .5 ? 1 : 0)
      const layer = layers[vertex]
      const dry = (flags & 0x40) !== 0
      walk[index] = flags & 2 ? 0 : 1
      build[index] = flags & 10 ? 0 : 1
      water[index] = !walk[index] && !dry ? 1 : 0
      ramps[index] = walk[index] && (w3e[start + vertex * pointStride + 4] & rampBit) ? 1 : 0
      bridge[index] = walk[index] && !dry && !ramps[index] ? 1 : 0
      // The public survey represents at most eight height tiers. Precise
      // vertex heights are retained separately for motion, picking and art.
      elevation[index] = Math.round((layer - low) * Math.min(1, 7 / Math.max(1, high - low)))
      if (walk[index]) {
        anyMinHeight = Math.min(anyMinHeight, z)
        if (dry) dryMinHeight = Math.min(dryMinHeight, z)
      }
    }
  }
  const minHeight = Number.isFinite(dryMinHeight) ? dryMinHeight : anyMinHeight
  if (!Number.isFinite(minHeight)) throw Error('魔兽地图没有可用的陆地')
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      const k = y * stride + x
      const adj = Math.min(y, rows - 1) * columns + Math.min(x, columns - 1)
      const submerged = water[adj] && (!x || water[adj-1]) && (!y || water[adj-columns]) &&
        (!x || !y || water[adj-columns-1])
      const h = heights[k] - minHeight
      heights[k] = submerged ? Math.min(-40, h - 40) : Math.max(-30, h)
    }
  }
  // Destructable bridges bake walkable flags over deep river trenches in WPM.
  // Relax bridge deck vertices from their pinned riverbank landings so units
  // cross at bank elevation instead of plunging into the riverbed.
  const deckEdges = new Uint8Array(heights.length), freeDeck: number[] = []
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      if (!bridge[y * columns + x]) continue
      const k = y * stride + x
      deckEdges[k] |= 2 | 8; deckEdges[k + 1] |= 1 | 8
      deckEdges[k + stride] |= 2 | 4; deckEdges[k + stride + 1] |= 1 | 4
    }
  }
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      const k = y * stride + x
      if (!deckEdges[k]) continue
      let pinned = false
      for (let cy = Math.max(0, y - 1); cy <= Math.min(rows - 1, y) && !pinned; cy++) {
        for (let cx = Math.max(0, x - 1); cx <= Math.min(columns - 1, x); cx++) {
          const c = cy * columns + cx
          if (walk[c] && !bridge[c]) { pinned = true; break }
        }
      }
      if (!pinned) freeDeck.push(k)
    }
  }
  if (freeDeck.length) {
    for (let pass = 0; pass < 64; pass++) {
      let delta = 0
      for (const k of freeDeck) {
        const e = deckEdges[k]
        let sum = 0, n = 0
        if (e & 1) { sum += heights[k - 1]; n++ }
        if (e & 2) { sum += heights[k + 1]; n++ }
        if (e & 4) { sum += heights[k - stride]; n++ }
        if (e & 8) { sum += heights[k + stride]; n++ }
        if (!n) continue
        const next = Math.max(heights[k], sum / n)
        delta = Math.max(delta, next - heights[k])
        heights[k] = next
      }
      if (delta < .01) break
    }
  }
  const biomes: Record<string, FieldBiome> = {
    B: 'desert', D: 'volcanic', G: 'volcanic', I: 'glacier', N: 'glacier', W: 'glacier',
    C: 'facility', Y: 'facility', O: 'twilight', K: 'badlands',
  }
  const biome = biomes[tileset] ?? 'jungle'
  const era = ['badlands', 'orbital', 'facility', 'volcanic', 'jungle', 'desert', 'glacier', 'twilight'].indexOf(biome)
  const labels = tileIds.map(code => {
    const brush = code.slice(1).toLowerCase()
    if (/ice/.test(brush)) return 'ice'
    if (/sno|snw/.test(brush)) return 'snow'
    if (/rok|rck|roc|rks|stn|cob|bri|til|mar/.test(brush)) return 'rock'
    if (/vin|lvd|moss/.test(brush)) return 'jungle'
    if (/grs|grd|grr|lgr|dgr|gras/.test(brush)) return 'grass'
    if (/san|dsr|dsd/.test(brush)) return 'sand'
    if (/mud/.test(brush)) return 'mud'
    if (/drt|dro|drg|drh|drr/.test(brush)) return 'dirt'
    return biome === 'glacier' ? 'snow' : biome === 'volcanic' ? 'ash' : 'soil'
  })
  // One artwork tile spans four survey samples. Keep the source brush at
  // its geographic centre instead of reinterpreting WC3 codes as SCM tiles.
  const maxBrush = Math.max(0, labels.length - 1)
  const cells = []
  for (let y = 2; y < rows; y += 4) {
    for (let x = 2; x < columns; x += 4) {
      const p = Math.round((rows - y) / CELLS) * (width + 1) + Math.round(x / CELLS)
      cells.push(Math.min(maxBrush, w3e[start + pointStride * p + 4] & texMask))
    }
  }
  return {columns, rows, walk, build, water, ramps, elevation, heights, biome, ox, oy, ground: {era, labels, cells}}
}

function drops(reader: Reader) {
  const sets = reader.count(128)
  const result: {itemId: string, chance: number}[] = []
  for (let i = 0; i < sets; i++) {
    const size = reader.count(128)
    for (let j = 0; j < size; j++) {
      const itemId = reader.id()
      const chance = reader.u32()
      if (chance && chance <= 100 && /^[a-zA-Z0-9_]{4}$/.test(itemId)) result.push({itemId, chance})
    }
  }
  return result
}

function hasInlineAsciiSkin(reader: Reader) {
  if (reader.offset + 4 > reader.data.byteLength) return false
  for (let k = 0; k < 4; k++) {
    const b = reader.data.getUint8(reader.offset + k)
    if (b < 48 || b > 122) return false
  }
  return true
}

function resolveCreepCode(code: string, tableCode: string, randomLevel: number): string {
  if (code !== 'uDNR' && !/^YYU[0-9]$/.test(code)) return code
  if (tableCode) return tableCode
  const lvl = code.startsWith('YYU') ? Number(code[3]) : randomLevel >= 0 ? randomLevel : 2
  return RANDOM_CREEP_BY_LEVEL[Math.max(0, Math.min(RANDOM_CREEP_BY_LEVEL.length - 1, lvl))]
}

function isDestructableCandidateCode(code: string, treeCodes: ReadonlySet<string>): boolean {
  if (treeCodes.has(code)) return true
  // Custom destructables ('B000'..'B999') & standard WC3 destructables (gates, rocks, barrels, bridges: *T*, LTg*, DTg*, ATg*, ITg*, ZTg*)
  if (/^B[0-9A-Z]{3}$/.test(code)) return true
  return /^[ABDFGIJKLNOVWYZ]T[a-z0-9]{2}$/.test(code)
}

function objectsPass(
  bytes: Uint8Array,
  terrain: ReturnType<typeof readTerrain>,
  source: CrosscraftMapSource,
  units: boolean,
  treeCodes: ReadonlySet<string>,
  assumeSub11Skin: boolean,
  placedOut?: Wc3UgcPlacedUnit[],
  destructablesOut?: Wc3UgcPlacedDestructable[],
) {
  const reader = new Reader(bytes, 'W3do')
  const version = reader.u32(), subversion = reader.u32()
  if (version !== 8 && version !== 7) throw Error('暂不支持该魔兽地图的物件版本')
  const count = reader.count(65536)
  const starts: (Pos & {player: number})[] = []
  const legacyGuards: CrosscraftMapSource['neutrals'] = []
  let extendedSlots = false
  for (let i = 0; i < count; i++) {
    const code = reader.id()
    reader.take(4)
    const x = Math.round((reader.coord() - terrain.ox) * WORLD_SCALE)
    const y = Math.round(terrain.rows * 16 - (reader.coord() - terrain.oy) * WORLD_SCALE)
    reader.take(4) // z
    const wcAngle = reader.coord()
    reader.take(12) // scale x, y, z
    // Reforged 1.32+ subversion 11 embeds a 4-byte skin ID, whereas classic TFT 1.07–1.31 W3do v8.11 omits it.
    if ((assumeSub11Skin && subversion >= 11) || hasInlineAsciiSkin(reader)) reader.take(4)
    const flags = reader.u8()
    const inBounds = x >= 0 && y >= 0 && x < terrain.columns * 16 && y < terrain.rows * 16
    if (!units) {
      const life = reader.u8()
      if (version >= 8) {
        reader.take(4)
        drops(reader)
      }
      const creationNumber = reader.i32()
      const isTree = treeCodes.has(code)
      if (inBounds && flags && life && isTree) {
        if (source.trees.length < MAX_TREES) {
          source.trees.push({x, y, kindId: code, capacity: 100, radius: 12})
        } else if (!destructablesOut) {
          throw Error('魔兽地图树木过多')
        }
      }
      if (destructablesOut && inBounds && /^[a-zA-Z0-9_]{4}$/.test(code) && isDestructableCandidateCode(code, treeCodes)) {
        destructablesOut.push({
          rawcode: code,
          x,
          y,
          angleRad: -wcAngle,
          lifePct: life,
          creationNumber,
          isTree,
        })
      }
      continue
    }

    const player = reader.u32()
    if (player >= 24 && player <= 27) extendedSlots = true
    reader.take(10)
    if (assumeSub11Skin && subversion >= 11) reader.take(4)
    const loot = drops(reader)
    const gold = reader.u32()
    reader.take(4)
    if (version >= 8) reader.take(subversion >= 11 ? 16 : 4)
    reader.take(reader.count(1024) * 8)
    reader.take(reader.count(1024) * 12)
    const randomMode = reader.u32()
    let randomLevel = -1
    let tableCode = ''
    if (randomMode === 0) {
      const b0 = reader.u8(), b1 = reader.u8(), b2 = reader.u8()
      reader.u8()
      randomLevel = b0 | (b1 << 8) | (b2 << 16)
    } else if (randomMode === 1) {
      reader.take(8)
    } else if (randomMode === 2) {
      const choices = reader.count(1024)
      let bestWeight = -1
      for (let j = 0; j < choices; j++) {
        const candidate = reader.id()
        const weight = reader.u32()
        if (weight > bestWeight && /^[a-zA-Z0-9_]{4}$/.test(candidate) &&
            candidate !== 'uDNR' && !candidate.startsWith('YY')) {
          bestWeight = weight
          tableCode = candidate
        }
      }
    }
    reader.take(4) // custom color
    const waygateRect = reader.i32()
    const creationNumber = reader.i32()

    if (!inBounds) continue
    if (placedOut && code !== 'sloc' && code !== 'iDNR' && code !== 'bDNR' && !/^YYI[0-9]$/.test(code)) {
      const unitCode = resolveCreepCode(code, tableCode, randomLevel)
      if (/^[a-zA-Z0-9_]{4}$/.test(unitCode)) {
        // Normalize Reforged 1.32+ 24-slot neutral indices (24..27 -> 12..15) so preplaced Hostile creeps (24->12) stay enemies!
        const normPlayer = player >= 24 && player <= 27 ? player - 12 : player
        placedOut.push({
          rawcode: unitCode,
          player: normPlayer,
          x,
          y,
          angleRad: -wcAngle,
          creationNumber,
          ...(waygateRect >= 0 ? {waygateRectIndex: waygateRect} : {}),
        })
      }
    }
    if (code === 'sloc') starts.push({x, y, player})
    else if (code === 'ngol') {
      if (source.goldMines.length >= 256) throw Error('魔兽地图金矿过多')
      source.goldMines.push({x, y, kindId: code, radius: 44, capacity: gold > 0 && gold <= 1000000 ? gold : 12500})
    } else if (SERVICES.has(code) || player === 24 || player === 12) {
      if (code === 'iDNR' || code === 'bDNR' || /^YYI[0-9]$/.test(code)) continue
      const unitCode = resolveCreepCode(code, tableCode, randomLevel)
      if (!/^[a-zA-Z0-9_]{4}$/.test(unitCode)) continue
      if (source.neutrals.length + legacyGuards.length >= MAX_NEUTRALS) {
        if (placedOut) continue
        throw Error('魔兽地图中立单位过多')
      }
      const isService = SERVICES.has(unitCode)
      const recipients = player === 12 && !isService ? legacyGuards : source.neutrals
      recipients.push({x, y, kindId: 'wc3_' + unitCode, role: isService ? 'service' : 'creep',
        ...(loot.length ? {drops: loot} : {})})
    }
  }
  if (!extendedSlots) source.neutrals.push(...legacyGuards)
  const uniqueStarts: Pos[] = []
  for (const {x, y} of starts.sort((a,b) => a.player - b.player)) {
    if (uniqueStarts.some(p => Math.hypot(p.x - x, p.y - y) < 64)) continue
    uniqueStarts.push({x, y})
  }
  return uniqueStarts
}

function objects(
  bytes: Uint8Array,
  terrain: ReturnType<typeof readTerrain>,
  source: CrosscraftMapSource,
  units: boolean,
  treeCodes: ReadonlySet<string>,
  placedOut?: Wc3UgcPlacedUnit[],
  destructablesOut?: Wc3UgcPlacedDestructable[],
) {
  const prevTrees = source.trees.length
  const prevMines = source.goldMines.length
  const prevNeutrals = source.neutrals.length
  const prevPlaced = placedOut?.length ?? 0
  const prevDest = destructablesOut?.length ?? 0
  try {
    return objectsPass(bytes, terrain, source, units, treeCodes, true, placedOut, destructablesOut)
  } catch (firstErr) {
    if (bytes.byteLength >= 12 && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true) >= 11) {
      source.trees.length = prevTrees
      source.goldMines.length = prevMines
      source.neutrals.length = prevNeutrals
      if (placedOut) placedOut.length = prevPlaced
      if (destructablesOut) destructablesOut.length = prevDest
      return objectsPass(bytes, terrain, source, units, treeCodes, false, placedOut, destructablesOut)
    }
    throw firstErr
  }
}

export function parseWarcraftSections(
  land: Uint8Array,
  path: Uint8Array,
  doodads: Uint8Array,
  units: Uint8Array,
  w3b?: Uint8Array,
): LocalData {
  const terrain = readTerrain(land, path)
  const treeCodes = readWarcraftCustomTrees(w3b)
  const crosscraft: CrosscraftMapSource = {source: 'warcraft', trees: [], goldMines: [], neutrals: []}
  objects(doodads, terrain, crosscraft, false, treeCodes)
  const starts = objects(units, terrain, crosscraft, true, treeCodes)
  if (starts.length < 2 || !crosscraft.goldMines.length || !crosscraft.trees.length) {
    throw Error('请选择含出生点、金矿和树木的魔兽标准对战地图')
  }
  crosscraft.ground = terrain.ground
  crosscraft.originalStarts = starts.length
  const {columns, rows, walk, build, elevation, heights, ramps, water, biome} = terrain
  const point = ({x, y}: Pos) => ({x, y})
  // The room supports eight active seats. Unused starts remain available to
  // the neutral placement logic through the map's original mine positions.
  return {columns, rows, walk, build, elevation, heights, ramps, water, biome, crosscraft,
    starts: starts.slice(0, 8), minerals: crosscraft.trees.map(point), vents: crosscraft.goldMines.map(point)}
}

export function isPackedWarcraftBlob(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 20 &&
    bytes[0] === 0x57 && bytes[1] === 0x43 && bytes[2] === 0x33 && bytes[3] === 0x4c
}

export function isWarcraftArchiveBlob(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 32) return false
  const isHm3w = bytes[0] === 0x48 && bytes[1] === 0x4d && bytes[2] === 0x33 && bytes[3] === 0x57
  const isMpq = bytes[0] === 0x4d && bytes[1] === 0x50 && bytes[2] === 0x51 && bytes[3] === 0x1a
  return isHm3w || isMpq
}

export function parsePackedWarcraftBlob(bytes: Uint8Array): LocalData {
  const reader = new Reader(bytes, PACKED_MAGIC)
  const slice = () => {
    const len = reader.u32()
    const off = reader.take(len)
    return bytes.subarray(off, off + len)
  }
  const land = slice(), path = slice(), doodads = slice(), units = slice()
  const w3b = reader.offset + 4 <= bytes.byteLength ? slice() : undefined
  return parseWarcraftSections(land, path, doodads, units, w3b?.byteLength ? w3b : undefined)
}

export async function readWarcraftLayout(bytes: Uint8Array): Promise<LocalData> {
  const mpq = new MpqArchiveReader(bytes)
  const [land, path, doodads, units, w3b, destructableSlk, rawScript] = await Promise.all([
    readLayoutMember(bytes, 'WAR3MAP.W3E'),
    readLayoutMember(bytes, 'WAR3MAP.WPM'),
    mpq.tryRead('WAR3MAP.DOO'),
    mpq.tryRead('WAR3MAPUNITS.DOO'),
    mpq.tryRead('WAR3MAP.W3B'),
    mpq.tryRead('Units\\DestructableData.slk'),
    mpq.tryRead('scripts\\war3map.j').then(b => b ?? mpq.tryRead('war3map.j')),
  ])

  const scriptText = rawScript ? new TextDecoder('utf-8', {fatal: false}).decode(rawScript) : ''
  const looksStandardMelee = !scriptText || (scriptText.length < 32_768 && /\b(MeleeInitVictoryDefeat|MeleeStartingUnits)\b/.test(scriptText))

  if (doodads && units && looksStandardMelee) {
    try {
      return parseWarcraftSections(land, path, doodads, units, w3b)
    } catch {
      // Fall through to scripted UGC loader if melee resource/start requirements are not met.
    }
  }

  const terrain = readTerrain(land, path)
  const treeCodes = readWarcraftCustomTrees(w3b, destructableSlk)
  const crosscraft: CrosscraftMapSource = {
    source: 'warcraft',
    mode: 'ugc_scripted',
    trees: [],
    goldMines: [],
    neutrals: [],
    ground: terrain.ground,
  }
  const preplacedDestructables: Wc3UgcPlacedDestructable[] = []
  if (doodads) {
    try { objects(doodads, terrain, crosscraft, false, treeCodes, undefined, preplacedDestructables) } catch { /* tolerate stripped doodad tables */ }
  }
  const preplacedUnits: Wc3UgcPlacedUnit[] = []
  let starts: Pos[] = []
  if (units) {
    try { starts = objects(units, terrain, crosscraft, true, treeCodes, preplacedUnits) } catch { /* tolerate custom unit doo */ }
  }

  const ugc = await extractWarcraftUgcPayload(
    bytes,
    {ox: terrain.ox, oy: terrain.oy, columns: terrain.columns, rows: terrain.rows},
    preplacedUnits,
    preplacedDestructables,
  )
  crosscraft.ugc = ugc

  if (starts.length < 2) {
    const uniq: Pos[] = [...starts]
    for (const p of ugc.players) {
      if (!uniq.some(q => Math.hypot(q.x - p.startX, q.y - p.startY) < 48)) {
        uniq.push({x: p.startX, y: p.startY})
      }
    }
    const cx = terrain.columns * 8, cy = terrain.rows * 8
    while (uniq.length < 2) {
      uniq.push({x: Math.max(64, Math.min(terrain.columns * 16 - 64, cx + (uniq.length ? 96 : -96))), y: cy})
    }
    starts = uniq
  }
  crosscraft.originalStarts = starts.length
  const {columns, rows, walk, build, elevation, heights, ramps, water, biome} = terrain
  const point = ({x, y}: Pos) => ({x, y})
  return {
    columns, rows, walk, build, elevation, heights, ramps, water, biome, crosscraft,
    starts: starts.slice(0, 8),
    minerals: crosscraft.trees.map(point),
    vents: crosscraft.goldMines.map(point),
  }
}
