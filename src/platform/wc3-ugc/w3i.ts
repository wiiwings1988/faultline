import type {Wc3UgcCoordTransform, Wc3UgcPlayerSlot} from '../../domain/shared.ts'
import {decodeWc3Text, resolveTrigStr, stripWc3Colors} from './wts.ts'

const WORLD_SCALE = 3 / 8
const utf8 = new TextDecoder('utf-8', {fatal: false})

export function wc3ToWorld(wx: number, wy: number, tf: Wc3UgcCoordTransform): {x: number, y: number} {
  const maxW = tf.columns * 16
  const maxH = tf.rows * 16
  const x = Math.max(32, Math.min(maxW - 32, Math.round((wx - tf.ox) * WORLD_SCALE)))
  const y = Math.max(32, Math.min(maxH - 32, Math.round(maxH - (wy - tf.oy) * WORLD_SCALE)))
  return {x, y}
}

class BinaryCursor {
  private readonly view: DataView
  private readonly bytes: Uint8Array
  offset = 0

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  get remaining(): number { return this.bytes.byteLength - this.offset }

  take(n: number): number {
    if (n < 0 || this.offset + n > this.bytes.byteLength) throw Error('w3i eof')
    const at = this.offset
    this.offset += n
    return at
  }

  i32(): number { return this.view.getInt32(this.take(4), true) }
  u32(): number { return this.view.getUint32(this.take(4), true) }
  f32(): number { return this.view.getFloat32(this.take(4), true) }

  cstring(): string {
    let end = this.offset
    while (end < this.bytes.byteLength && this.bytes[end] !== 0) end++
    if (end >= this.bytes.byteLength) throw Error('w3i str eof')
    const text = utf8.decode(this.bytes.subarray(this.offset, end))
    this.offset = end + 1
    return text
  }
}

export type ParsedMapHeader = {
  mapName: string
  mapDescription: string
  author: string
  players: Wc3UgcPlayerSlot[]
}

/**
 * Parse `war3map.w3i` (RoC v18, TFT v25, Reforged v28/v31) with fallback
 * extraction from JASS `config()` when map optimizers strip or obfuscate `w3i`.
 */
export function parseMapHeader(
  w3iBytes: Uint8Array | undefined,
  scriptJ: string,
  wts: ReadonlyMap<number, string>,
  tf: Wc3UgcCoordTransform,
): ParsedMapHeader {
  let mapName = ''
  let mapDescription = ''
  let author = ''
  const playersBySlot = new Map<number, Wc3UgcPlayerSlot>()

  if (w3iBytes && w3iBytes.byteLength >= 32) {
    try {
      const c = new BinaryCursor(w3iBytes)
      const version = c.i32()
      if (version === 18 || version === 25 || version === 28 || version === 31) {
        c.i32() // save count
        c.i32() // editor version
        if (version >= 28) c.take(16) // 4x version ints
        mapName = stripWc3Colors(resolveTrigStr(c.cstring(), wts))
        author = stripWc3Colors(resolveTrigStr(c.cstring(), wts))
        mapDescription = stripWc3Colors(resolveTrigStr(c.cstring(), wts))
        c.cstring() // playersRecommended
        c.take(32 + 16) // camera bounds (8 floats) + complements (4 ints)
        c.take(8 + 4 + 1) // playable w, h, flags, tileset
        if (version === 18) {
          c.i32(); c.cstring(); c.cstring(); c.cstring()
          c.i32(); c.cstring(); c.cstring(); c.cstring()
        } else {
          c.i32(); c.cstring(); c.cstring(); c.cstring(); c.cstring()
          c.i32(); c.cstring(); c.cstring(); c.cstring(); c.cstring()
          c.i32() // game data set
          c.cstring(); c.cstring(); c.cstring(); c.cstring()
          c.take(4 + 4 + 4 + 4 + 4) // terrain fog (int, 2 floats, int, rgba)
          c.take(4); c.cstring(); c.take(1 + 4) // weather, sound env, light env, water tint
          if (version >= 28) c.i32() // script language (0=JASS, 1=Lua)
          if (version >= 31) c.take(8) // supported modes + game data version
        }
        const playerCount = c.u32()
        if (playerCount <= 28) {
          for (let i = 0; i < playerCount; i++) {
            const id = c.i32()
            const controller = c.i32()
            const race = c.i32()
            c.i32() // fixed start pos
            const rawName = stripWc3Colors(resolveTrigStr(c.cstring(), wts))
            const wx = c.f32()
            const wy = c.f32()
            c.u32() // ally low
            c.u32() // ally high
            if (version >= 31) c.take(8) // enemy low/high
            if (id >= 0 && id < 16) {
              const p = wc3ToWorld(wx, wy, tf)
              playersBySlot.set(id, {
                id,
                controller,
                race,
                name: rawName || `玩家 ${id + 1}`,
                startX: p.x,
                startY: p.y,
                force: 0,
              })
            }
          }
          const forceCount = c.u32()
          if (forceCount <= 16) {
            for (let f = 0; f < forceCount; f++) {
              const flags = c.u32()
              const mask = c.u32()
              c.cstring() // force name
              for (let id = 0; id < 16; id++) {
                if ((mask & (1 << id)) && playersBySlot.has(id)) {
                  const prev = playersBySlot.get(id)!
                  playersBySlot.set(id, {
                    ...prev,
                    force: f,
                    alliedVictory: Boolean(flags & 2),
                  })
                }
              }
            }
          }
        }
      }
    } catch {
      // Fall back cleanly to JASS config() inspection below.
    }
  }

  // Cross-fill or recover metadata from JASS config() / InitCustomPlayerSlots() / InitCustomTeams()
  const nameMatch = /SetMapName\s*\(\s*"((?:[^"\\]|\\.)*)"\s*\)/.exec(scriptJ)
  if (!mapName && nameMatch) {
    mapName = stripWc3Colors(resolveTrigStr(nameMatch[1].replace(/\\n/g, '\n'), wts))
  }
  const descMatch = /SetMapDescription\s*\(\s*"((?:[^"\\]|\\.)*)"\s*\)/.exec(scriptJ)
  if (!mapDescription && descMatch) {
    mapDescription = stripWc3Colors(resolveTrigStr(descMatch[1].replace(/\\n/g, '\n'), wts))
  }

  const startLocs = new Map<number, {x: number, y: number}>()
  const locRe = /DefineStartLocation\s*\(\s*(\d+)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g
  let m: RegExpExecArray | null
  while ((m = locRe.exec(scriptJ)) !== null) {
    startLocs.set(Number(m[1]), wc3ToWorld(Number(m[2]), Number(m[3]), tf))
  }

  const ensureSlot = (id: number): Wc3UgcPlayerSlot => {
    const existing = playersBySlot.get(id)
    if (existing) return existing
    const fallbackPos = startLocs.get(id) ?? startLocs.get(0) ?? {x: tf.columns * 8, y: tf.rows * 8}
    const created: Wc3UgcPlayerSlot = {
      id,
      controller: 1,
      race: 1,
      name: `玩家 ${id + 1}`,
      startX: fallbackPos.x,
      startY: fallbackPos.y,
      force: 0,
    }
    playersBySlot.set(id, created)
    return created
  }

  const ctrlRe = /SetPlayerController\s*\(\s*Player\s*\(\s*(\d+)\s*\)\s*,\s*(MAP_CONTROL_[A-Z_]+)\s*\)/g
  while ((m = ctrlRe.exec(scriptJ)) !== null) {
    const id = Number(m[1])
    if (id < 0 || id >= 16) continue
    const slot = ensureSlot(id)
    const kind = m[2]
    const controller = kind === 'MAP_CONTROL_USER' ? 1
      : kind === 'MAP_CONTROL_COMPUTER' ? 2
      : kind === 'MAP_CONTROL_RESCUABLE' ? 4 : 3
    playersBySlot.set(id, {...slot, controller})
  }

  const pStartRe = /SetPlayerStartLocation\s*\(\s*Player\s*\(\s*(\d+)\s*\)\s*,\s*(\d+)\s*\)/g
  while ((m = pStartRe.exec(scriptJ)) !== null) {
    const id = Number(m[1]), locIdx = Number(m[2])
    if (id < 0 || id >= 16) continue
    const loc = startLocs.get(locIdx)
    if (!loc) continue
    const slot = ensureSlot(id)
    playersBySlot.set(id, {...slot, startX: loc.x, startY: loc.y})
  }

  const teamRe = /SetPlayerTeam\s*\(\s*Player\s*\(\s*(\d+)\s*\)\s*,\s*(\d+)\s*\)/g
  while ((m = teamRe.exec(scriptJ)) !== null) {
    const id = Number(m[1]), force = Number(m[2])
    if (id < 0 || id >= 16) continue
    const slot = ensureSlot(id)
    playersBySlot.set(id, {...slot, force})
  }

  if (!playersBySlot.size) {
    const center = startLocs.get(0) ?? {x: tf.columns * 8, y: tf.rows * 8}
    playersBySlot.set(0, {id: 0, controller: 1, race: 1, name: '玩家 1', startX: center.x, startY: center.y, force: 0})
    playersBySlot.set(1, {id: 1, controller: 2, race: 1, name: '电脑 1', startX: center.x, startY: center.y, force: 1})
  }

  const players = [...playersBySlot.values()].sort((a, b) => a.id - b.id)
  return {
    mapName: mapName || '魔兽自定义场景',
    mapDescription,
    author,
    players,
  }
}

export function parseMaxHeroLevel(miscBytes?: Uint8Array): number {
  if (!miscBytes || !miscBytes.byteLength) return 10
  const text = decodeWc3Text(miscBytes)
  const match = /^\s*MaxHeroLevel\s*=\s*(\d+)/im.exec(text)
  if (!match) return 10
  return Math.max(1, Math.min(1000, Number(match[1]) || 10))
}
