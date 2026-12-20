import type { Actor } from './actor.ts'
import { isSc2Kind, SC2_TERRAN_STATS } from '../units/sc2-terran.ts'
import {
  CREEP_CELL, D, HZ, coastalWalkable, hasRelief, mapLayout, mapSize, sightRadius, stormRegion,
  type CreepSnapshot, type MapId, type Pos, type ScannerZone, type VisionZone,
} from './shared.ts'

// SC2 LotV (voidmulti.sc2mod) CBehaviorCreepSource & CGame parameters:
// - Hatchery/Lair/Hive (makeCreep8x6): 25x25 template (~13 cells radius), Period = 0.42s (~8 ticks)
// - CreepTumor (makeCreep4x4): 21x21 template (~10 cells radius), Period = 0.42s (~8 ticks)
// - Overlord GenerateCreep (makeCreep2x2Overlord): 13x13 template (~4 cells radius), Period = 0.50s (10 ticks)
// - Nydus Network / Worm: small local pad (~4 cells radius), Period = 0.42s
// - CreepBlendTime = 1.0s (20 ticks), CreepDecayTime = 4.0s outer-edge peeling decay
const GROW_TICKS_STRUCTURE = Math.max(1, Math.round(0.42 * HZ)) // 8 ticks
const GROW_TICKS_OVERLORD = Math.max(1, Math.round(0.5 * HZ))   // 10 ticks
const BLEND_IN_PER_TICK = 13                                    // ~1.0s to reach 255
const FRINGE_DECAY_PER_TICK = 4                                 // ~4.0s per outer peel cycle
const ACTIVE_MASS_THRESHOLD = 64

type CachedSource = {
  cx: number
  cy: number
  rings: number
  cells: Int32Array
  dists: Uint8Array
}

export class CreepGrid {
  readonly map: MapId
  readonly width: number
  readonly height: number
  readonly cols: number
  readonly rows: number
  readonly size: number
  readonly passable: Uint8Array
  readonly mass: Uint8Array
  readonly fed: Uint8Array
  readonly dist: Uint8Array

  private readonly prevMass: Uint8Array
  private readonly bfsCost: Int16Array
  private readonly bfsAnchor: Int32Array
  private readonly bfsQueue: Int32Array
  private readonly sourceCache = new Map<number, CachedSource>()
  private readonly explored: [Uint8Array, Uint8Array]
  private readonly memory: [Uint16Array, Uint16Array]
  private readonly revealedMemory: [Uint16Array, Uint16Array]
  private readonly lastRevealAll: [boolean, boolean] = [false, false]
  private readonly snapshots: [CreepSnapshot | undefined, CreepSnapshot | undefined] = [undefined, undefined]
  private readonly revisions: [number, number] = [0, 0]
  private activeCount = 0

  constructor(map: MapId) {
    this.map = map
    const {width, height} = mapSize(map)
    this.width = width
    this.height = height
    this.cols = Math.max(1, Math.ceil(width / CREEP_CELL))
    this.rows = Math.max(1, Math.ceil(height / CREEP_CELL))
    this.size = this.cols * this.rows
    this.passable = new Uint8Array(this.size)
    this.mass = new Uint8Array(this.size)
    this.prevMass = new Uint8Array(this.size)
    this.fed = new Uint8Array(this.size)
    this.dist = new Uint8Array(this.size)
    this.bfsCost = new Int16Array(this.size)
    this.bfsAnchor = new Int32Array(this.size)
    this.bfsQueue = new Int32Array(this.size)
    this.explored = [new Uint8Array(this.size), new Uint8Array(this.size)]
    this.memory = [new Uint16Array(this.size), new Uint16Array(this.size)]
    this.revealedMemory = [new Uint16Array(this.size), new Uint16Array(this.size)]
    this.rebuildPassable()
  }

  private rebuildPassable(): void {
    const {cols, rows, width, height, map} = this
    const relief = hasRelief(map) ? stormRegion(map) : undefined
    const baseRocks = relief && relief.vents.length > 0
      ? mapLayout(map).rocks.filter(rk => !relief.vents.some(v => Math.hypot(v.x - rk.x, v.y - rk.y) < 16))
      : mapLayout(map).rocks
    for (let cy = 0; cy < rows; cy++) {
      const y = (cy + 0.5) * CREEP_CELL
      for (let cx = 0; cx < cols; cx++) {
        const x = (cx + 0.5) * CREEP_CELL
        const idx = cy * cols + cx
        if (x < 12 || y < 12 || x > width - 12 || y > height - 12) {
          this.passable[idx] = 0
          continue
        }
        if (relief && !relief.walkable({x, y}, 0)) {
          this.passable[idx] = 0
          continue
        }
        if (map === 'coastal' && !coastalWalkable({x, y}, 4)) {
          this.passable[idx] = 0
          continue
        }
        let blockedByRock = false
        for (const rk of baseRocks) {
          const rr = Math.max(8, rk.r - 8)
          if ((x - rk.x) ** 2 + (y - rk.y) ** 2 < rr * rr) {
            blockedByRock = true
            break
          }
        }
        this.passable[idx] = blockedByRock ? 0 : 1
      }
    }
  }

  get hasAnyCreep(): boolean {
    return this.activeCount > 0
  }

  cellIndexAt(x: number, y: number): number {
    const cx = Math.floor(x / CREEP_CELL)
    const cy = Math.floor(y / CREEP_CELL)
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return -1
    return cy * this.cols + cx
  }

  hasCreepAt(x: number, y: number): boolean {
    if (this.activeCount === 0) return false
    const idx = this.cellIndexAt(x, y)
    return idx >= 0 && this.mass[idx] >= ACTIVE_MASS_THRESHOLD
  }

  /** Faultline rule: ground units standing on living creep ignore snow ground slow. */
  ignoresSnowSlowAt(x: number, y: number): boolean {
    return this.hasCreepAt(x, y)
  }

  /** Check whether a circular building footprint overlaps any active creep cell. */
  footprintTouchesCreep(p: Pos, radius: number): boolean {
    if (this.activeCount === 0) return false
    const pad = Math.max(12, radius - 6)
    const minCx = Math.max(0, Math.floor((p.x - pad) / CREEP_CELL))
    const maxCx = Math.min(this.cols - 1, Math.floor((p.x + pad) / CREEP_CELL))
    const minCy = Math.max(0, Math.floor((p.y - pad) / CREEP_CELL))
    const maxCy = Math.min(this.rows - 1, Math.floor((p.y + pad) / CREEP_CELL))
    const r2 = (pad + CREEP_CELL * 0.35) ** 2
    for (let cy = minCy; cy <= maxCy; cy++) {
      const y = (cy + 0.5) * CREEP_CELL
      for (let cx = minCx; cx <= maxCx; cx++) {
        const x = (cx + 0.5) * CREEP_CELL
        if ((x - p.x) ** 2 + (y - p.y) ** 2 <= r2) {
          if (this.mass[cy * this.cols + cx] >= ACTIVE_MASS_THRESHOLD) return true
        }
      }
    }
    return false
  }

  /** Clear creep cells within worldRadius around center (used when GM hot-swaps enemy faction). */
  clearRadius(center: Pos, worldRadius: number): void {
    const minCx = Math.max(0, Math.floor((center.x - worldRadius) / CREEP_CELL))
    const maxCx = Math.min(this.cols - 1, Math.ceil((center.x + worldRadius) / CREEP_CELL))
    const minCy = Math.max(0, Math.floor((center.y - worldRadius) / CREEP_CELL))
    const maxCy = Math.min(this.rows - 1, Math.ceil((center.y + worldRadius) / CREEP_CELL))
    const r2 = worldRadius * worldRadius
    let changed = false
    for (let cy = minCy; cy <= maxCy; cy++) {
      const y = (cy + 0.5) * CREEP_CELL
      for (let cx = minCx; cx <= maxCx; cx++) {
        const x = (cx + 0.5) * CREEP_CELL
        if ((x - center.x) ** 2 + (y - center.y) ** 2 > r2) continue
        const idx = cy * this.cols + cx
        if (this.mass[idx] > 0 || this.fed[idx] > 0) {
          this.mass[idx] = 0
          this.prevMass[idx] = 0
          this.fed[idx] = 0
          this.dist[idx] = 255
          this.memory[0][idx] = 0
          this.memory[1][idx] = 0
          changed = true
        }
      }
    }
    if (changed) {
      this.snapshots[0] = undefined
      this.snapshots[1] = undefined
      this.revisions[0]++
      this.revisions[1]++
    }
  }

  /** Seed starting melee Hatcheries immediately with full grown Footprint8x6CreepSourceGrown. */
  seedOpeningSources(actors: readonly Actor[]): void {
    for (const a of actors) {
      if (a.hp <= 0 || !a.started) continue
      if (a.kind === 'sc2_hatchery' || a.kind === 'sc2_lair' || a.kind === 'sc2_hive') {
        a.creepRings = a.ready ? 13 : 3
        a.creepTickAcc = 0
      } else if (a.kind === 'sc2_creep_tumor') {
        a.creepRings = a.ready ? 10 : 2
        a.creepTickAcc = 0
      }
    }
    this.step(actors, true)
  }

  private hasCellLineOfSight(cx: number, cy: number, ax: number, ay: number, bx: number, by: number): boolean {
    const {cols, passable} = this
    const dx = bx - ax
    const dy = by - ay
    const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2
    if (steps <= 0) return true
    for (let s = 1; s <= steps; s++) {
      const fx = ax + (dx * s) / steps
      const fy = ay + (dy * s) / steps
      const ix = Math.round(fx)
      const iy = Math.round(fy)
      if (Math.hypot(ix - cx, iy - cy) > 2.6 && passable[iy * cols + ix] === 0) return false
    }
    return true
  }

  private computeSourceMask(cx: number, cy: number, rings: number): {cells: Int32Array; dists: Uint8Array} {
    const {cols, rows, passable, bfsCost, bfsAnchor, bfsQueue} = this
    // Cost in 1/100th cell units (+0.35 cell radius avoids axis-aligned +/-R single-cell pimples)
    const maxCost = Math.round((rings + 0.35) * 100)
    const minX = Math.max(0, cx - rings - 1)
    const maxX = Math.min(cols - 1, cx + rings + 1)
    const minY = Math.max(0, cy - rings - 1)
    const maxY = Math.min(rows - 1, cy + rings + 1)
    for (let y = minY; y <= maxY; y++) {
      const rowOff = y * cols
      for (let x = minX; x <= maxX; x++) {
        bfsCost[rowOff + x] = 32767
      }
    }
    let head = 0
    let tail = 0
    const startIdx = cy * cols + cx
    // Allow source center even if building footprint sits on top of the tile; neighbors filter by passable
    bfsCost[startIdx] = 0
    bfsAnchor[startIdx] = startIdx
    bfsQueue[tail++] = startIdx

    while (head < tail) {
      const cur = bfsQueue[head++]
      const baseCost = bfsCost[cur]
      if (baseCost >= maxCost) continue
      const x = cur % cols
      const y = (cur - x) / cols
      const anc = bfsAnchor[cur]
      const ax = anc % cols
      const ay = (anc - ax) / cols
      const ancCost = bfsCost[anc]

      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < minY || ny > maxY) continue
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = x + dx
          if (nx < minX || nx > maxX) continue
          const nIdx = ny * cols + nx
          const distFromOrigin = Math.hypot(nx - cx, ny - cy)
          // Keep cells inside the structure's own base pad always reachable; outside pad must be walkable land
          if (distFromOrigin > 2.6) {
            if (passable[nIdx] === 0) continue
            if (dx !== 0 && dy !== 0 && passable[y * cols + nx] === 0 && passable[ny * cols + x] === 0) continue
          }
          let nextCost: number
          let nextAnchor: number
          if (this.hasCellLineOfSight(cx, cy, ax, ay, nx, ny)) {
            nextAnchor = anc
            nextCost = ancCost + Math.round(Math.hypot(nx - ax, ny - ay) * 100)
          } else {
            nextAnchor = cur
            nextCost = baseCost + Math.round(Math.hypot(dx, dy) * 100)
          }
          if (nextCost <= maxCost && nextCost < bfsCost[nIdx]) {
            bfsCost[nIdx] = nextCost
            bfsAnchor[nIdx] = nextAnchor
            bfsQueue[tail++] = nIdx
          }
        }
      }
    }

    const hitCells = new Int32Array(tail)
    const hitDists = new Uint8Array(tail)
    let outCount = 0
    // Deduplicate BFS revisits
    for (let y = minY; y <= maxY; y++) {
      const rowOff = y * cols
      for (let x = minX; x <= maxX; x++) {
        const idx = rowOff + x
        const c = bfsCost[idx]
        if (c <= maxCost) {
          hitCells[outCount] = idx
          hitDists[outCount] = Math.min(63, Math.round((c * 63) / 1335))
          outCount++
        }
      }
    }
    return {
      cells: hitCells.subarray(0, outCount),
      dists: hitDists.subarray(0, outCount),
    }
  }

  private targetSourceSpec(a: Actor): {maxRings: number; startRings: number; period: number} | null {
    if (a.hp <= 0 || !a.started) return null
    if (a.kind === 'sc2_hatchery' || a.kind === 'sc2_lair' || a.kind === 'sc2_hive') {
      if (!a.ready) return {maxRings: 3, startRings: 3, period: GROW_TICKS_STRUCTURE}
      return {maxRings: 13, startRings: 4, period: GROW_TICKS_STRUCTURE}
    }
    if (a.kind === 'sc2_creep_tumor') {
      if (!a.ready) return {maxRings: 2, startRings: 2, period: GROW_TICKS_STRUCTURE}
      return {maxRings: 10, startRings: 2, period: GROW_TICKS_STRUCTURE}
    }
    if ((a.kind === 'sc2_overlord' || a.kind === 'sc2_overseer') && a.generatingCreep && !a.moving) {
      return {maxRings: 4, startRings: 1, period: GROW_TICKS_OVERLORD}
    }
    if (a.kind === 'sc2_nydus_network') {
      if (!a.ready) return null
      return {maxRings: 4, startRings: 2, period: GROW_TICKS_STRUCTURE}
    }
    return null
  }

  step(actors: readonly Actor[], instantFill = false): void {
    const {cols, rows, size, mass, fed, dist, passable} = this
    let anySource = false
    const seenSourceIds = new Set<number>()

    for (const a of actors) {
      const spec = this.targetSourceSpec(a)
      if (!spec) {
        if ((a.kind === 'sc2_overlord' || a.kind === 'sc2_overseer') && a.moving) {
          a.creepRings = 0
          a.creepTickAcc = 0
        }
        continue
      }
      anySource = true
      seenSourceIds.add(a.id)
      if (a.creepRings < spec.startRings) {
        a.creepRings = spec.startRings
        a.creepTickAcc = 0
      } else if (a.creepRings < spec.maxRings && !instantFill) {
        a.creepTickAcc++
        if (a.creepTickAcc >= spec.period) {
          a.creepTickAcc = 0
          a.creepRings++
        }
      }
      const rings = Math.min(spec.maxRings, a.creepRings)
      const cx = Math.max(0, Math.min(cols - 1, Math.floor(a.x / CREEP_CELL)))
      const cy = Math.max(0, Math.min(rows - 1, Math.floor(a.y / CREEP_CELL)))
      let cached = this.sourceCache.get(a.id)
      if (!cached || cached.cx !== cx || cached.cy !== cy || cached.rings !== rings) {
        const mask = this.computeSourceMask(cx, cy, rings)
        cached = {cx, cy, rings, cells: mask.cells, dists: mask.dists}
        this.sourceCache.set(a.id, cached)
      }
    }

    for (const id of this.sourceCache.keys()) {
      if (!seenSourceIds.has(id)) this.sourceCache.delete(id)
    }

    if (!anySource && this.activeCount === 0) return

    fed.fill(0)
    if (anySource) {
      dist.fill(63)
      for (const id of seenSourceIds) {
        const cached = this.sourceCache.get(id)
        if (!cached) continue
        const {cells, dists} = cached
        for (let i = 0; i < cells.length; i++) {
          const idx = cells[i]
          fed[idx] = 1
          if (dists[i] < dist[idx]) dist[idx] = dists[i]
        }
      }
    }

    // Snapshot previous mass for 4-way symmetric outer-fringe peeling so decay never cascades in one tick
    const {prevMass} = this
    prevMass.set(mass)
    let nextActive = 0
    for (let idx = 0; idx < size; idx++) {
      if (fed[idx]) {
        const next = instantFill ? 255 : Math.min(255, prevMass[idx] + BLEND_IN_PER_TICK)
        mass[idx] = next
        if (next > 0) nextActive++
      } else if (prevMass[idx] > 0) {
        const x = idx % cols
        const y = (idx - x) / cols
        let openEdge = false
        let liveNeighbors = 0
        if (x > 0 && passable[idx - 1]) {
          if (prevMass[idx - 1] < ACTIVE_MASS_THRESHOLD) openEdge = true
          else liveNeighbors++
        }
        if (x < cols - 1 && passable[idx + 1]) {
          if (prevMass[idx + 1] < ACTIVE_MASS_THRESHOLD) openEdge = true
          else liveNeighbors++
        }
        if (y > 0 && passable[idx - cols]) {
          if (prevMass[idx - cols] < ACTIVE_MASS_THRESHOLD) openEdge = true
          else liveNeighbors++
        }
        if (y < rows - 1 && passable[idx + cols]) {
          if (prevMass[idx + cols] < ACTIVE_MASS_THRESHOLD) openEdge = true
          else liveNeighbors++
        }
        if (openEdge || liveNeighbors === 0) {
          const next = Math.max(0, prevMass[idx] - FRINGE_DECAY_PER_TICK)
          mass[idx] = next
          if (next > 0) nextActive++
        } else {
          // Interior unfed tissue darkens (fed=0 -> low vigor) and waits for the shrinking edge to reach it
          mass[idx] = Math.min(prevMass[idx], 232)
          nextActive++
        }
      }
    }
    this.activeCount = nextActive
  }

  /**
   * Fog-of-war safe snapshot for `team` (0 or 1).
   * - Currently visible cells update live.
   * - Previously explored fogged cells retain their last-seen creep state.
   * - Unexplored black-mask cells stay 0 (never leaks hidden enemy Zerg bases).
   */
  projectForTeam(
    team: number,
    actors: readonly Actor[],
    sweeps: readonly ScannerZone[],
    revealAll = false,
    lingering?: readonly VisionZone[],
  ): CreepSnapshot | undefined {
    const slot = team === 1 ? 1 : 0
    const mem = this.memory[slot]
    const exp = this.explored[slot]
    const modeFlipped = this.lastRevealAll[slot] !== revealAll
    this.lastRevealAll[slot] = revealAll

    if (this.activeCount === 0 && !this.snapshots[slot] && !modeFlipped) return undefined

    // Pre-collect living viewers for fast cell-visibility checks
    const relief = hasRelief(this.map) ? stormRegion(this.map) : undefined
    const checkElevation = !!relief && actors.some(e => isSc2Kind(e.kind))
    const viewers: {x: number; y: number; r2: number; flying: boolean; h: number}[] = []
    for (const e of actors) {
      if (e.team !== slot || e.hp <= 0 || e.garrisonId !== undefined) continue
      const r = sightRadius(e)
      if (r <= 0) continue
      const flying = e.flying || (isSc2Kind(e.kind) ? SC2_TERRAN_STATS[e.kind].flying : false)
      const h = checkElevation && !flying ? relief!.heightAt(e.x, e.y) : 0
      viewers.push({x: e.x, y: e.y, r2: r * r, flying, h})
    }
    if (lingering) {
      for (const v of lingering) {
        if (v.team !== slot || v.r <= 0) continue
        const flying = Boolean(v.flying)
        const h = checkElevation && !flying ? relief!.heightAt(v.x, v.y) : 0
        viewers.push({x: v.x, y: v.y, r2: v.r * v.r, flying, h})
      }
    }
    const teamSweeps = sweeps.filter(s => s.team === slot)

    const {cols, rows, mass, fed, dist} = this
    let changed = false
    let anyKnown = false

    for (let cy = 0; cy < rows; cy++) {
      const y = (cy + 0.5) * CREEP_CELL
      const rowOff = cy * cols
      for (let cx = 0; cx < cols; cx++) {
        const idx = rowOff + cx
        // Fast skip if neither live creep nor remembered creep exists here and we don't need to clear memory
        if (mass[idx] === 0 && mem[idx] === 0) continue

        const x = (cx + 0.5) * CREEP_CELL
        let visible = false
        for (let i = 0; i < teamSweeps.length; i++) {
          const s = teamSweeps[i]
          if ((s.x - x) ** 2 + (s.y - y) ** 2 <= s.r * s.r) { visible = true; break }
        }
        if (!visible) {
          let targetH: number | undefined
          for (let i = 0; i < viewers.length; i++) {
            const v = viewers[i]
            if ((v.x - x) ** 2 + (v.y - y) ** 2 > v.r2) continue
            if (!checkElevation || v.flying) { visible = true; break }
            targetH ??= relief!.heightAt(x, y)
            if (targetH <= v.h + 24) { visible = true; break }
          }
        }

        if (visible) {
          exp[idx] = 1
          const m = mass[idx]
          // Quantise mass to 6 bits (0..63) so small sub-frame ticks don't churn RLE snapshots needlessly,
          // while still giving 64 smooth steps for growth/decay transitions:
          // bits 0..5: mass6 (0..63), bit 6: fed (0..1), bits 7..12: dist6 (0..63)
          const packed = m === 0 ? 0 : (Math.max(1, m >> 2) | (fed[idx] << 6) | ((dist[idx] & 63) << 7))
          if (mem[idx] !== packed) {
            mem[idx] = packed
            changed = true
          }
        }
        if (mem[idx] !== 0) anyKnown = true
      }
    }

    if (revealAll) {
      const revMem = this.revealedMemory[slot]
      let revChanged = modeFlipped
      let anyLive = false
      for (let idx = 0; idx < this.size; idx++) {
        const m = mass[idx]
        const packed = m === 0 ? 0 : (Math.max(1, m >> 2) | (fed[idx] << 6) | ((dist[idx] & 63) << 7))
        if (packed !== 0) anyLive = true
        if (revMem[idx] !== packed) {
          revMem[idx] = packed
          revChanged = true
        }
      }
      if (!anyLive) {
        if (this.snapshots[slot] !== undefined) {
          this.revisions[slot]++
          this.snapshots[slot] = undefined
        }
        return undefined
      }
      if (!revChanged && this.snapshots[slot]) return this.snapshots[slot]
      this.revisions[slot]++
      const runs: number[] = []
      let idx = 0
      const total = this.size
      while (idx < total) {
        if (revMem[idx] === 0) { idx++; continue }
        const start = idx
        while (idx < total && revMem[idx] !== 0) idx++
        const len = idx - start
        runs.push(start, len)
        for (let k = start; k < idx; k++) runs.push(revMem[k])
      }
      const snap: CreepSnapshot = {
        cols,
        rows,
        cell: CREEP_CELL,
        revision: this.revisions[slot],
        runs,
      }
      this.snapshots[slot] = snap
      return snap
    }

    if (modeFlipped) changed = true

    if (!anyKnown) {
      if (this.snapshots[slot] !== undefined) {
        this.revisions[slot]++
        this.snapshots[slot] = undefined
      }
      return undefined
    }

    if (!changed && this.snapshots[slot]) {
      return this.snapshots[slot]
    }

    this.revisions[slot]++
    const runs: number[] = []
    let idx = 0
    const total = this.size
    while (idx < total) {
      if (mem[idx] === 0) {
        idx++
        continue
      }
      const start = idx
      while (idx < total && mem[idx] !== 0) idx++
      const len = idx - start
      runs.push(start, len)
      for (let k = start; k < idx; k++) runs.push(mem[k])
    }
    const snap: CreepSnapshot = {
      cols,
      rows,
      cell: CREEP_CELL,
      revision: this.revisions[slot],
      runs,
    }
    this.snapshots[slot] = snap
    return snap
  }
}
