import {coastalWalkable, hasRelief, mapLayout, mapSize, stormRegion, type MapId, type Pos} from '../shared.ts'
import type {CrosscraftMapSource, MapResource} from '../../units/crosscraft-map-types.ts'
import {detAtan2, detCos, detHypot, detSin} from '../../units/det-math.ts'

export type WarcraftToStarcraftContext = {
  map: MapId
  data: CrosscraftMapSource
  starts: readonly Pos[]
  occupied: readonly (Pos & {team?: number})[]
  resources: MapResource[]
  deposits: MapResource[]
  opening: Set<MapResource>
  openingMines: MapResource[]
  nextId: number
}

const GRID_STEP = 32
const DEG = Math.PI / 180

const distSq = (a: Pos, b: Pos) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

function symRound(value: number, half: number): number {
  if (value < half) return Math.round(value)
  if (value > half) return Math.round(half * 2) - Math.round(half * 2 - value)
  return Math.round(half)
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

function segDistSq(p: Pos, a: Pos, b: Pos): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (!lenSq) return distSq(p, a)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return distSq(p, {x: a.x + t * dx, y: a.y + t * dy})
}

/**
 * Standard StarCraft 2-row staggered 8-mineral crescent (inner 4 + outer 4)
 * bookended by two outer-wing Vespene Geysers (±76° at R=368, matching empirical
 * SC tournament & SC2 templates).
 */
type CrescentSpec = {
  readonly rInner: number
  readonly rOuter: number
  readonly rGas: number
  readonly wingDeg: number
}

const CRESCENT_TIERS: readonly CrescentSpec[] = [
  {rInner: 304, rOuter: 352, rGas: 368, wingDeg: 76},
  {rInner: 288, rOuter: 334, rGas: 352, wingDeg: 73},
  {rInner: 272, rOuter: 314, rGas: 334, wingDeg: 70},
  {rInner: 252, rOuter: 294, rGas: 314, wingDeg: 68},
]

const INNER_ANGLES_DEG = [-24, -8, 8, 24] as const
const OUTER_ANGLES_DEG = [-33, -16, 16, 33] as const

/**
 * Build a landmass-aware open-road distance field (accounting for authored trees)
 * so both mainland expansions and isolated island expansions locate their true
 * unobstructed pocket mouth instead of blindly aiming toward map center.
 */
function buildLandAndRoadField(
  width: number,
  height: number,
  walkable: (p: Pos, r: number) => boolean,
  trees: readonly CrosscraftMapSource['trees'][number][],
  starts: readonly Pos[],
  goldMines: readonly CrosscraftMapSource['goldMines'][number][],
) {
  const cols = Math.max(4, Math.ceil(width / GRID_STEP))
  const rows = Math.max(4, Math.ceil(height / GRID_STEP))
  const total = cols * rows
  const landPass = new Uint8Array(total)
  const treeBlocked = new Uint8Array(total)

  for (let r = 0; r < rows; r++) {
    const y = Math.min(height - 16, r * GRID_STEP + 16)
    for (let c = 0; c < cols; c++) {
      const x = Math.min(width - 16, c * GRID_STEP + 16)
      if (walkable({x, y}, 18)) landPass[r * cols + c] = 1
    }
  }

  for (const t of trees) {
    const minC = Math.max(0, Math.floor((t.x - 30) / GRID_STEP))
    const maxC = Math.min(cols - 1, Math.floor((t.x + 30) / GRID_STEP))
    const minR = Math.max(0, Math.floor((t.y - 30) / GRID_STEP))
    const maxR = Math.min(rows - 1, Math.floor((t.y + 30) / GRID_STEP))
    for (let r = minR; r <= maxR; r++) {
      const py = r * GRID_STEP + 16
      for (let c = minC; c <= maxC; c++) {
        const px = c * GRID_STEP + 16
        if ((px - t.x) ** 2 + (py - t.y) ** 2 <= (t.radius + 16) ** 2) {
          treeBlocked[r * cols + c] = 1
        }
      }
    }
  }

  const openPass = new Uint8Array(total)
  for (let i = 0; i < total; i++) {
    if (landPass[i] && !treeBlocked[i]) openPass[i] = 1
  }

  // Label walkable landmass components (ignoring trees) so island expansions
  // seed open clearings/beaches on their own island when disconnected from starts.
  const comp = new Int32Array(total).fill(-1)
  const compHasStart = new Set<number>()
  let nextComp = 0
  const bfsQueue = new Int32Array(total)

  const cellIdx = (p: Pos) => {
    const c = Math.max(0, Math.min(cols - 1, Math.floor(p.x / GRID_STEP)))
    const r = Math.max(0, Math.min(rows - 1, Math.floor(p.y / GRID_STEP)))
    return r * cols + c
  }
  const posOf = (idx: number): Pos => ({
    x: (idx % cols) * GRID_STEP + 16,
    y: Math.floor(idx / cols) * GRID_STEP + 16,
  })

  for (let i = 0; i < total; i++) {
    if (!landPass[i] || comp[i] >= 0) continue
    const cid = nextComp++
    comp[i] = cid
    let head = 0, tail = 0
    bfsQueue[tail++] = i
    while (head < tail) {
      const u = bfsQueue[head++]
      const ur = Math.floor(u / cols), uc = u % cols
      for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const nr = ur + dr, nc = uc + dc
        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
        const v = nr * cols + nc
        if (landPass[v] && comp[v] < 0) {
          comp[v] = cid
          bfsQueue[tail++] = v
        }
      }
    }
  }

  const INF = 0x3fffffff
  const roadDist = new Int32Array(total).fill(INF)
  const roadParent = new Int32Array(total).fill(-1)
  let qHead = 0, qTail = 0

  const seedCell = (idx: number) => {
    if (idx < 0 || idx >= total || roadDist[idx] === 0) return
    roadDist[idx] = 0
    bfsQueue[qTail++] = idx
  }

  for (const s of starts) {
    const idx = cellIdx(s)
    if (comp[idx] >= 0) compHasStart.add(comp[idx])
    seedCell(idx)
  }

  // For islands without any player start (e.g. Twisted Meadows corner islands),
  // seed open 3x3 tree-free clearings outside immediate mine footprints.
  for (let r = 2; r < rows - 2; r++) {
    for (let c = 2; c < cols - 2; c++) {
      const idx = r * cols + c
      const cid = comp[idx]
      if (cid < 0 || compHasStart.has(cid) || !openPass[idx]) continue
      let wideOpen = true
      for (let dr = -2; dr <= 2 && wideOpen; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (!openPass[(r + dr) * cols + (c + dc)]) { wideOpen = false; break }
        }
      }
      if (!wideOpen) continue
      const p = posOf(idx)
      if (goldMines.some(m => distSq(p, m) < 240 ** 2)) continue
      seedCell(idx)
    }
  }

  while (qHead < qTail) {
    const u = bfsQueue[qHead++]
    const du = roadDist[u]
    const ur = Math.floor(u / cols), uc = u % cols
    for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const nr = ur + dr, nc = uc + dc
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
      const v = nr * cols + nc
      if (!openPass[v] || roadDist[v] <= du + 1) continue
      roadDist[v] = du + 1
      roadParent[v] = u
      bfsQueue[qTail++] = v
    }
  }

  return {
    INF,
    roadAt(p: Pos): number {
      const base = cellIdx(p)
      if (roadDist[base] < INF) return roadDist[base]
      const r0 = Math.floor(base / cols), c0 = base % cols
      let best = INF
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r0 + dr, nc = c0 + dc
          if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
          const d = roadDist[nr * cols + nc]
          if (d < best) best = d
        }
      }
      return best
    },
    roadEntryFrom(p: Pos, steps = 6): Pos | undefined {
      let bestIdx = -1, bestD = INF
      const base = cellIdx(p)
      const r0 = Math.floor(base / cols), c0 = base % cols
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r0 + dr, nc = c0 + dc
          if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
          const idx = nr * cols + nc
          if (roadDist[idx] < bestD) { bestD = roadDist[idx]; bestIdx = idx }
        }
      }
      if (bestIdx < 0 || bestD >= INF) return undefined
      let cur = bestIdx
      for (let s = 0; s < steps && roadParent[cur] >= 0; s++) {
        cur = roadParent[cur]
      }
      return posOf(cur)
    },
    exitAngleFromStart(home: Pos, fallbackTo: Pos): number {
      const startIdx = cellIdx(home)
      const r0 = Math.floor(startIdx / cols), c0 = startIdx % cols
      // Sample open road cells on ring ~220..320 that connect towards the map centre
      let bestAngle = detAtan2(fallbackTo.y - home.y, fallbackTo.x - home.x)
      let bestScore = Infinity
      for (let dr = -10; dr <= 10; dr++) {
        for (let dc = -10; dc <= 10; dc++) {
          const distCells = dr * dr + dc * dc
          if (distCells < 49 || distCells > 100) continue
          const nr = r0 + dr, nc = c0 + dc
          if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
          const idx = nr * cols + nc
          if (roadDist[idx] >= INF) continue
          const p = posOf(idx)
          const score = detHypot(p.x - fallbackTo.x, p.y - fallbackTo.y) + roadDist[idx] * 8
          if (score < bestScore) {
            bestScore = score
            bestAngle = detAtan2(p.y - home.y, p.x - home.x)
          }
        }
      }
      return bestAngle
    },
  }
}

/**
 * Convert a Warcraft III map's Gold Mines into native StarCraft Crystal Mineral
 * crescents + outer-wing Vespene Geysers while keeping ~96-98% of authored WC3
 * forests as `role: 'none'` sight-blocking obstacles and guaranteeing unobstructed
 * main-base and outer-expansion pocket mouths.
 */
export function spawnStarcraftResourcesOnWarcraftMap(ctx: WarcraftToStarcraftContext): number {
  const {map, data, starts, occupied, resources, deposits, opening, openingMines} = ctx
  let {nextId} = ctx
  const {width, height} = mapSize(map)
  const halfX = width / 2, halfY = height / 2
  const middle = {x: halfX, y: halfY}
  const layout = mapLayout(map)
  const region = hasRelief(map) ? stormRegion(map) : undefined

  function walkable(p: Pos, radius: number): boolean {
    if (p.x < radius || p.y < radius || p.x > width - radius || p.y > height - radius) return false
    if (region && !region.walkable(p, radius)) return false
    if (map === 'coastal' && !coastalWalkable(p, radius)) return false
    return !layout.rocks.some(q => distSq(p, q) < (radius + q.r) ** 2)
  }

  function buildable(p: Pos, radius: number): boolean {
    if (!walkable(p, radius)) return false
    return !region || region.buildable(p, radius)
  }

  function sameTerrace(a: Pos, b: Pos): boolean {
    return !region || Math.abs(region.heightAt(a.x, a.y) - region.heightAt(b.x, b.y)) <= 12
  }

  const authoredTrees = data.trees
  const roadField = buildLandAndRoadField(width, height, walkable, authoredTrees, starts, data.goldMines)

  // Precompute whether each authored tree has deeper forest backing behind it
  // (used to prefer carving thick forest pocket rims rather than 1-row partitions).
  const treeHasBacking = new Uint8Array(authoredTrees.length)
  const cellBucket = new Map<number, number[]>()
  const bKey = (x: number, y: number) => (Math.floor(y / 128) << 16) ^ Math.floor(x / 128)
  for (let i = 0; i < authoredTrees.length; i++) {
    const t = authoredTrees[i]
    const k = bKey(t.x, t.y)
    let list = cellBucket.get(k)
    if (!list) { list = []; cellBucket.set(k, list) }
    list.push(i)
  }
  for (let i = 0; i < authoredTrees.length; i++) {
    const t = authoredTrees[i]
    const bx = Math.floor(t.x / 128), by = Math.floor(t.y / 128)
    let neighbors = 0
    for (let dy = -1; dy <= 1 && neighbors < 4; dy++) {
      for (let dx = -1; dx <= 1 && neighbors < 4; dx++) {
        const list = cellBucket.get(((by + dy) << 16) ^ (bx + dx))
        if (!list) continue
        for (const j of list) {
          if (i !== j && distSq(t, authoredTrees[j]) <= 120 ** 2) neighbors++
        }
      }
    }
    if (neighbors >= 3) treeHasBacking[i] = 1
  }

  const carvedTreeIndices = new Set<number>()
  const spawnedNodes: {x: number; y: number; r: number; shape: 'scatter' | 'deposit'}[] = []
  const reservedHalls: Pos[] = [...starts]

  function nearbyTreeIndices(center: Pos, radius: number): number[] {
    const out: number[] = []
    const minBx = Math.floor((center.x - radius) / 128)
    const maxBx = Math.floor((center.x + radius) / 128)
    const minBy = Math.floor((center.y - radius) / 128)
    const maxBy = Math.floor((center.y + radius) / 128)
    const r2 = radius * radius
    for (let by = minBy; by <= maxBy; by++) {
      for (let bx = minBx; bx <= maxBx; bx++) {
        const list = cellBucket.get((by << 16) ^ bx)
        if (!list) continue
        for (const idx of list) {
          if (!carvedTreeIndices.has(idx) && distSq(center, authoredTrees[idx]) <= r2) {
            out.push(idx)
          }
        }
      }
    }
    return out
  }

  function pushResource(
    p: Pos,
    appearance: 'mineral' | 'geyser',
    tightSite: boolean,
  ): MapResource {
    const deposit = appearance === 'geyser'
    const res: MapResource = {
      id: nextId++,
      x: p.x,
      y: p.y,
      role: deposit ? 'secondary' : 'primary',
      shape: deposit ? 'deposit' : 'scatter',
      appearance,
      capacity: deposit ? 2250 : 1800,
      radius: deposit ? 44 : 20,
      converted: true,
      ...(tightSite ? {tightSite: true} : {}),
    }
    resources.push(res)
    if (deposit) deposits.push(res)
    spawnedNodes.push({x: p.x, y: p.y, r: res.radius, shape: res.shape})
    return res
  }

  function conflictsWithSpawned(p: Pos, radius: number, hall: Pos, minHallDist: number): boolean {
    if (distSq(p, hall) < minHallDist ** 2) return true
    if (reservedHalls.some(h => h !== hall && distSq(p, h) < (minHallDist + 24) ** 2)) return true
    for (const s of spawnedNodes) {
      const gap = radius === 44 && s.r === 44 ? 120 : (radius === 44 || s.r === 44) ? 104 : 48
      if (distSq(p, s) < gap ** 2) return true
    }
    return false
  }

  /**
   * Fit the best StarCraft 2-row staggered mineral crescent + outer-wing geysers
   * around `hall`, rotating slightly around `pocketAxis` to avoid cliffs/edges
   * and minimize thin-partition tree cuts, then carve the 3 unobstructed zones.
   */
  function placeCrescentAndCarve(
    hall: Pos,
    pocketAxis: number,
    frontExitAxis: number | undefined,
    roadEntry: Pos | undefined,
    occIndex: number,
    isExpansion: boolean,
    tightSite: boolean,
  ) {
    const minCrystalHall = tightSite ? 172 : 200
    const minGeyserHall = tightSite ? 224 : 276
    const localTrees = nearbyTreeIndices(hall, 520)

    type PlanChoice = {
      mins: Pos[]
      geysers: Pos[]
      carve: number[]
      cost: number
    }
    let best: PlanChoice | undefined

    for (const [tierIdx, tier] of CRESCENT_TIERS.entries()) {
      for (let step = 0; step <= 24; step++) {
        const delta = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (5 * DEG)
        const axis = wrapAngle(pocketAxis + delta)
        if (frontExitAxis !== undefined && Math.abs(wrapAngle(axis - frontExitAxis)) < 75 * DEG) continue

        const mins: Pos[] = []
        let terrainOk = true
        for (const deg of INNER_ANGLES_DEG) {
          const a = axis + deg * DEG
          const p = {
            x: symRound(hall.x + tier.rInner * detCos(a), halfX),
            y: symRound(hall.y + tier.rInner * detSin(a), halfY),
          }
          if (
            !walkable(p, 22) ||
            !sameTerrace(p, hall) ||
            conflictsWithSpawned(p, 20, hall, minCrystalHall) ||
            (roadEntry && segDistSq(p, hall, roadEntry) < 66 ** 2)
          ) {
            terrainOk = false
            break
          }
          mins.push(p)
        }
        if (!terrainOk) continue

        for (const deg of OUTER_ANGLES_DEG) {
          const a = axis + deg * DEG
          const p = {
            x: symRound(hall.x + tier.rOuter * detCos(a), halfX),
            y: symRound(hall.y + tier.rOuter * detSin(a), halfY),
          }
          if (
            !walkable(p, 22) ||
            !sameTerrace(p, hall) ||
            conflictsWithSpawned(p, 20, hall, minCrystalHall) ||
            (roadEntry && segDistSq(p, hall, roadEntry) < 66 ** 2)
          ) {
            terrainOk = false
            break
          }
          mins.push(p)
        }
        if (!terrainOk) continue

        // Outer-wing geysers (±76° default, with ±64..±106° single-wing cliff & road-mouth dodge)
        const geysers: Pos[] = []
        for (const side of [1, -1] as const) {
          let wingPos: Pos | undefined
          for (const gDeg of [tier.wingDeg, tier.wingDeg + 10, tier.wingDeg - 8, tier.wingDeg + 20, tier.wingDeg + 30]) {
            const a = axis + side * gDeg * DEG
            if (frontExitAxis !== undefined && Math.abs(wrapAngle(a - frontExitAxis)) < 20 * DEG) continue
            for (const gR of [tier.rGas, tier.rGas - 18, tier.rGas + 16]) {
              if (gR < minGeyserHall) continue
              const p = {
                x: symRound(hall.x + gR * detCos(a), halfX),
                y: symRound(hall.y + gR * detSin(a), halfY),
              }
              if (!buildable(p, 48) || !sameTerrace(p, hall)) continue
              if (roadEntry && segDistSq(p, hall, roadEntry) < 76 ** 2) continue
              if (conflictsWithSpawned(p, 44, hall, minGeyserHall)) continue
              if (mins.some(m => distSq(p, m) < 104 ** 2)) continue
              if (geysers.some(g => distSq(p, g) < 120 ** 2)) continue
              wingPos = p
              break
            }
            if (wingPos) break
          }
          if (wingPos) geysers.push(wingPos)
        }

        if (geysers.length < (occIndex >= 0 ? 2 : 1)) continue

        // Evaluate 3-zone tree carving cost (penalizing 1-row unbacked partition trees)
        const carve: number[] = []
        let treePenalty = 0
        for (const ti of localTrees) {
          const t = authoredTrees[ti]
          let hit = false
          if (distSq(t, hall) < (tightSite ? 132 : 196) ** 2) hit = true
          else if (roadEntry && segDistSq(t, hall, roadEntry) < 62 ** 2) hit = true
          else if (mins.some(m => distSq(t, m) < 58 ** 2 || segDistSq(t, hall, m) < 42 ** 2)) hit = true
          else if (geysers.some(g => distSq(t, g) < 84 ** 2 || segDistSq(t, hall, g) < 56 ** 2)) hit = true
          if (hit) {
            carve.push(ti)
            treePenalty += treeHasBacking[ti] ? 1.5 : 18
          }
        }

        const missingGasPenalty = (2 - geysers.length) * 180
        const cost = tierIdx * 32 + Math.abs(delta) * 28 + treePenalty + missingGasPenalty
        if (!best || cost < best.cost) {
          best = {mins, geysers, carve, cost}
        }
      }
      if (best && best.geysers.length === 2 && tierIdx === 0 && best.cost < 45) break
    }

    if (best) {
      for (const ti of best.carve) carvedTreeIndices.add(ti)
      const spawnedGas = best.geysers.map(p => pushResource(p, 'geyser', tightSite))
      for (const p of best.mins) pushResource(p, 'mineral', tightSite)
      if (occIndex >= 0 && spawnedGas[0]) {
        spawnedGas[0].openingFor = occupied[occIndex]?.team ?? occIndex
        opening.add(spawnedGas[0])
        openingMines[occIndex] = spawnedGas[0]
      }
      return
    }

    // Fallback for ultra-cramped cliff ledges / micro-islands where full 8-patch rigid arc exceeds ledge width
    const fallbackGas: MapResource[] = []
    for (const side of [1, -1] as const) {
      let placed = false
      for (const r of [360, 336, 308, 280, 240]) {
        const isTight = tightSite || r < 276
        for (let step = 0; step <= 20 && !placed; step++) {
          const a = pocketAxis + side * (68 * DEG + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (6 * DEG))
          const p = {x: symRound(hall.x + r * detCos(a), halfX), y: symRound(hall.y + r * detSin(a), halfY)}
          if (!walkable(p, 44) || !sameTerrace(p, hall)) continue
          if (conflictsWithSpawned(p, 44, hall, isTight ? 216 : 276)) continue
          fallbackGas.push(pushResource(p, 'geyser', isTight))
          placed = true
        }
        if (placed) break
      }
    }
    if (occIndex >= 0 && fallbackGas[0]) {
      fallbackGas[0].openingFor = occupied[occIndex]?.team ?? occIndex
      opening.add(fallbackGas[0])
      openingMines[occIndex] = fallbackGas[0]
    }
    const fallbackMins: Pos[] = []
    for (const r of [304, 344, 272, 240]) {
      const isTight = tightSite || r < 200
      for (let step = 0; step < 24 && fallbackMins.length < 8; step++) {
        const a = pocketAxis + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (8 * DEG)
        if (frontExitAxis !== undefined && Math.abs(wrapAngle(a - frontExitAxis)) < 85 * DEG) continue
        const p = {x: symRound(hall.x + r * detCos(a), halfX), y: symRound(hall.y + r * detSin(a), halfY)}
        if (!walkable(p, 22) || !sameTerrace(p, hall)) continue
        if (conflictsWithSpawned(p, 20, hall, isTight ? 168 : 200)) continue
        pushResource(p, 'mineral', isTight)
        fallbackMins.push(p)
      }
    }
    for (const ti of localTrees) {
      const t = authoredTrees[ti]
      if (
        (distSq(t, hall) < (tightSite ? 132 : 196) ** 2) ||
        (roadEntry && segDistSq(t, hall, roadEntry) < 62 ** 2) ||
        fallbackMins.some(m => distSq(t, m) < 56 ** 2 || segDistSq(t, hall, m) < 40 ** 2) ||
        fallbackGas.some(g => distSq(t, g) < 82 ** 2 || segDistSq(t, hall, g) < 54 ** 2)
      ) {
        carvedTreeIndices.add(ti)
      }
    }
  }

  // 1) Main bases & unoccupied start locations
  const usedAuthoredMines = new Set<CrosscraftMapSource['goldMines'][number]>()
  const allStartRecords = [
    ...occupied.map((home, occIndex) => ({home, occIndex})),
    ...starts.filter(s => !occupied.some(o => distSq(s, o) <= 96 ** 2)).map(home => ({home, occIndex: -1})),
  ]

  for (const {home, occIndex} of allStartRecords) {
    const paired = data.goldMines
      .filter(m => !usedAuthoredMines.has(m) && distSq(m, home) <= 420 ** 2)
      .sort((a, b) => distSq(a, home) - distSq(b, home))[0]
    if (paired) usedAuthoredMines.add(paired)
    const frontExit = roadField.exitAngleFromStart(home, middle)
    const pocketAxis = paired
      ? detAtan2(paired.y - home.y, paired.x - home.x)
      : wrapAngle(frontExit + Math.PI)
    placeCrescentAndCarve(home, pocketAxis, frontExit, undefined, occIndex, false, false)
  }

  // 2) Neutral expansions & outer / island wild mines:
  //    Locate the true open pocket mouth connected to the landmass's open road/beach
  //    network before placing the StarCraft crescent toward the back of the U-pocket.
  for (const mine of data.goldMines) {
    if (usedAuthoredMines.has(mine)) continue

    // Compute 360° open-ray profile (every 10°) around the authored Gold Mine
    const rayFree = new Float32Array(36)
    for (let k = 0; k < 36; k++) {
      const a = k * 10 * DEG
      let reach = 64
      for (let r = 84; r <= 540; r += 24) {
        const p = {x: mine.x + r * detCos(a), y: mine.y + r * detSin(a)}
        if (!walkable(p, 24) || !sameTerrace(p, mine)) break
        if (nearbyTreeIndices(p, 40).length > 0) break
        reach = r
      }
      rayFree[k] = reach
    }
    const windowFree = new Float32Array(36)
    for (let k = 0; k < 36; k++) {
      let sum = 0
      for (let dk = -3; dk <= 3; dk++) {
        sum += rayFree[(k + dk + 36) % 36] * (4 - Math.abs(dk))
      }
      windowFree[k] = sum
    }

    let bestHall: Pos | undefined
    let bestTight = false
    let bestScore = Infinity

    for (const [rings, padR, isTight] of [
      [[296, 280, 314, 332], 112, false],
      [[296, 280, 314, 332], 92, false],
      [[256, 232, 208], 92, true],
    ] as const) {
      for (const r of rings) {
        for (let k = 0; k < 36; k++) {
          const a = k * 10 * DEG
          const p = {
            x: symRound(mine.x + r * detCos(a), halfX),
            y: symRound(mine.y + r * detSin(a), halfY),
          }
          if (!buildable(p, padR) || !sameTerrace(p, mine)) continue
          if (reservedHalls.some(h => distSq(p, h) < 360 ** 2)) continue
          if (spawnedNodes.some(s => distSq(p, s) < (s.shape === 'deposit' ? 280 : 210) ** 2)) continue

          const rd = roadField.roadAt(p)
          const treesOnPad = nearbyTreeIndices(p, isTight ? 128 : 196).length
          const score =
            (rd >= roadField.INF ? 250000 : rd * 16) +
            treesOnPad * 650 -
            windowFree[k] * 0.45 +
            Math.abs(r - 296) * 2 +
            (isTight ? 90000 : 0)
          if (score < bestScore) {
            bestScore = score
            bestHall = p
            bestTight = isTight
          }
        }
      }
      if (bestHall && bestScore < 200000) break
    }

    if (bestHall) {
      reservedHalls.push(bestHall)
      // Only carve an exterior road funnel if this expansion is NOT an intentionally
      // 100% forest-sealed secret mine (bestScore < 200000 means roadAt < INF).
      const roadEntry = bestScore < 200000 ? roadField.roadEntryFrom(bestHall, 6) : undefined
      const pocketAxis = detAtan2(mine.y - bestHall.y, mine.x - bestHall.x)
      const mouthAxis = roadEntry
        ? detAtan2(roadEntry.y - bestHall.y, roadEntry.x - bestHall.x)
        : wrapAngle(pocketAxis + Math.PI)
      placeCrescentAndCarve(bestHall, pocketAxis, mouthAxis, roadEntry, -1, true, bestTight)
    } else {
      // Completely sealed secret pocket without an external hall terrace
      pushResource(mine, 'geyser', true)
      const toMid = detAtan2(halfY - mine.y, halfX - mine.x)
      for (const deg of [-50, -30, -10, 10, 30, 50]) {
        const a = toMid + Math.PI + deg * DEG
        const p = {x: Math.round(mine.x + 124 * detCos(a)), y: Math.round(mine.y + 124 * detSin(a))}
        if (walkable(p, 20) && !conflictsWithSpawned(p, 20, mine, 96)) {
          pushResource(p, 'mineral', true)
        }
      }
    }
  }

  // 3) Emit all remaining uncarved authored WC3 trees (`role: 'none'`, 0 mineral yield)
  for (let i = 0; i < authoredTrees.length; i++) {
    if (carvedTreeIndices.has(i)) continue
    const tree = authoredTrees[i]
    resources.push({
      id: nextId++,
      x: tree.x,
      y: tree.y,
      role: 'none',
      shape: 'scatter',
      appearance: 'tree',
      capacity: tree.capacity,
      radius: tree.radius,
    })
  }

  return nextId
}
