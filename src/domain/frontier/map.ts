// Frontier Defense map layout, Storm Ridge survey validation, modular wall snapping,
// and unified friendly/enemy breach-aware grid pathfinding.
import { detHypot } from '../../units/det-math.ts'
import {stormRegion} from '../shared.ts'
import {
  BUILD_DEFS,
  FRONTIER_MAP_HEIGHT,
  FRONTIER_MAP_WIDTH,
  FRONTIER_TERRAIN_MAP,
  FRONTIER_TERRAIN_ORIGIN,
  WALL_GRID,
  type FrontierBuildKind,
  type FrontierBuildingFrame,
  type FrontierBuildingKind,
  type FrontierBuildingState,
  type FrontierPlacementResult,
  type FrontierPoint,
  type FrontierStock,
  type FrontierTruckFrame,
  type FrontierZoneId,
} from './types.ts'

export const HQ_SITE: Readonly<FrontierPoint> = Object.freeze({x: 960, y: 1140})
export const WAREHOUSE_SITE = Object.freeze({x: 1095, y: 1215, r: 40})
export const LANDING_PAD_SITE = Object.freeze({x: 960, y: 1340, r: 66})

export const ROCK_SITE = Object.freeze({x: 520, y: 960, r: 108})
export const WATER_SITE = Object.freeze({x: 1380, y: 1020, r: 100})
export const METAL_SITE = Object.freeze({x: 560, y: 1440, r: 108})
export const WIND_RIDGE_SITE = Object.freeze({x: 1520, y: 1340, r: 125})

export const DEFENSE_ZONES: Readonly<Record<FrontierZoneId, Readonly<{id: FrontierZoneId, name: string, x: number, y: number}>>> = Object.freeze({
  ne: Object.freeze({id: 'ne', name: '东北主防线', x: 1440, y: 740}),
  north: Object.freeze({id: 'north', name: '北峡侧防线', x: 528, y: 620}),
  reserve: Object.freeze({id: 'reserve', name: '中枢预备队', x: 980, y: 980}),
})

export const POI_SITES = Object.freeze([
  Object.freeze({
    id: 'poi-engineering',
    kind: 'engineering' as const,
    name: '废弃工程站',
    description: '北峡谷旧工站，保存完整重型动力模块。清剿守卫后可运回强化炮台、拆解取料或原地修复。',
    x: 560,
    y: 220,
    r: 86,
  }),
  Object.freeze({
    id: 'poi-recon',
    kind: 'recon' as const,
    name: '高地侦察站',
    description: '东北高地监测塔，可揭露来袭虫潮编制与侧翼路径，并有两名工程幸存者待援。',
    x: 1760,
    y: 320,
    r: 86,
  }),
  Object.freeze({
    id: 'poi-supply',
    kind: 'supply' as const,
    name: '坠毁补给舱',
    description: '东南侧翼散落的轨道货舱，内含工业合金、重型部件与急救包。',
    x: 1780,
    y: 1520,
    r: 80,
  }),
])

export const SPAWN_SITES = Object.freeze({
  ne: Object.freeze({id: 'ne', name: '东北主虫巢', x: 2140, y: 180}),
  north: Object.freeze({id: 'north', name: '北峡虫穴', x: 780, y: 96}),
  se: Object.freeze({id: 'se', name: '东南侧翼', x: 2120, y: 1650}),
})

export const NAV_CELL = 32
export const NAV_COLS = Math.floor(FRONTIER_MAP_WIDTH / NAV_CELL)
export const NAV_ROWS = Math.floor(FRONTIER_MAP_HEIGHT / NAV_CELL)

export function distance(a: FrontierPoint, b: FrontierPoint): number {
  return detHypot(a.x - b.x, a.y - b.y)
}

export function terrainPoint(point: FrontierPoint): FrontierPoint {
  return {x: FRONTIER_TERRAIN_ORIGIN.x + point.x, y: FRONTIER_TERRAIN_ORIGIN.y + point.y}
}

export function circleHitsRect(
  center: FrontierPoint & {r: number},
  rect: FrontierPoint & {width: number, height: number},
  margin = 0,
): boolean {
  const dx = Math.max(0, Math.abs(center.x - rect.x) - rect.width / 2)
  const dy = Math.max(0, Math.abs(center.y - rect.y) - rect.height / 2)
  return detHypot(dx, dy) < center.r + margin
}

export function snapBuildPoint(kind: FrontierBuildKind, x: number, y: number): FrontierPoint {
  const def = BUILD_DEFS[kind]
  if (!def.gridSnap) return {x: Math.round(x), y: Math.round(y)}
  const sx = kind === 'gate'
    ? Math.round(x / WALL_GRID) * WALL_GRID
    : Math.floor(x / WALL_GRID) * WALL_GRID + WALL_GRID / 2
  const sy = Math.floor(y / WALL_GRID) * WALL_GRID + WALL_GRID / 2
  return {x: sx, y: sy}
}

/** Orthogonal or 45-degree clean snapped wall strip between two world points. */
export function wallLinePoints(from: FrontierPoint, to: FrontierPoint, maxSegments = 16): FrontierPoint[] {
  const a = snapBuildPoint('wall', from.x, from.y)
  const b = snapBuildPoint('wall', to.x, to.y)
  const gx0 = Math.round((a.x - WALL_GRID / 2) / WALL_GRID)
  const gy0 = Math.round((a.y - WALL_GRID / 2) / WALL_GRID)
  const gx1 = Math.round((b.x - WALL_GRID / 2) / WALL_GRID)
  const gy1 = Math.round((b.y - WALL_GRID / 2) / WALL_GRID)
  const dx = gx1 - gx0
  const dy = gy1 - gy0
  const steps = Math.min(maxSegments - 1, Math.max(Math.abs(dx), Math.abs(dy)))
  const out: FrontierPoint[] = []
  const seen = new Set<string>()
  const push = (gx: number, gy: number) => {
    const key = `${gx},${gy}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({x: gx * WALL_GRID + WALL_GRID / 2, y: gy * WALL_GRID + WALL_GRID / 2})
  }
  if (steps === 0) {
    push(gx0, gy0)
    return out
  }
  // Prefer crisp L-shaped or straight orthogonal walls so segments seal with zero diagonal leaks.
  const absX = Math.abs(dx)
  const absY = Math.abs(dy)
  if (absX >= absY) {
    const sx = dx >= 0 ? 1 : -1
    const len = Math.min(maxSegments - 1, absX)
    for (let i = 0; i <= len; i++) push(gx0 + i * sx, gy0)
    const sy = dy >= 0 ? 1 : -1
    const rem = Math.min(maxSegments - out.length, absY)
    for (let j = 1; j <= rem; j++) push(gx0 + len * sx, gy0 + j * sy)
  } else {
    const sy = dy >= 0 ? 1 : -1
    const len = Math.min(maxSegments - 1, absY)
    for (let j = 0; j <= len; j++) push(gx0, gy0 + j * sy)
    const sx = dx >= 0 ? 1 : -1
    const rem = Math.min(maxSegments - out.length, absX)
    for (let i = 1; i <= rem; i++) push(gx0 + i * sx, gy0 + len * sy)
  }
  return out
}

export type PlacementCheckState = {
  buildings: Pick<FrontierBuildingFrame, 'id' | 'kind' | 'x' | 'y' | 'width' | 'height' | 'state'>[]
  trucks: Pick<FrontierTruckFrame, 'x' | 'y'>[]
  stock: Pick<FrontierStock, 'material' | 'alloy' | 'heavy'>
}

export function canPlaceFrontier(
  state: PlacementCheckState,
  kind: FrontierBuildKind,
  rawX: number,
  rawY: number,
  ignoreCost = false,
): FrontierPlacementResult {
  if (!Object.hasOwn(BUILD_DEFS, kind) || !Number.isFinite(rawX) || !Number.isFinite(rawY)) {
    return {ok: false, reason: '无效的设施或坐标'}
  }
  const def = BUILD_DEFS[kind]
  const {x, y} = snapBuildPoint(kind, rawX, rawY)
  const rect = {x, y, width: def.width, height: def.height}
  if (
    x < def.width / 2 + 24 || x > FRONTIER_MAP_WIDTH - def.width / 2 - 24 ||
    y < def.height / 2 + 24 || y > FRONTIER_MAP_HEIGHT - def.height / 2 - 24
  ) {
    return {ok: false, reason: '超出防区边界'}
  }
  const region = stormRegion(FRONTIER_TERRAIN_MAP)
  const checkRadius = def.gridSnap ? 18 : Math.max(def.width, def.height) / 2
  const terrainOk = def.gridSnap
    ? region.walkable(terrainPoint(rect), 14)
    : region.buildable(terrainPoint(rect), checkRadius)
  if (!terrainOk) return {ok: false, reason: '地形坡度或岩崖不适合部署'}

  // Fortification walls/gates may seal tightly against each other; non-fortifications keep loading aisles.
  const isFort = kind === 'wall' || kind === 'gate'
  for (const b of state.buildings) {
    if (b.state === 'ruined') continue
    const bIsFort = b.kind === 'wall' || b.kind === 'gate'
    const pad = isFort && bIsFort ? -1 : isFort || bIsFort ? 6 : 18
    if (
      Math.abs(x - b.x) < (def.width + b.width) / 2 + pad &&
      Math.abs(y - b.y) < (def.height + b.height) / 2 + pad
    ) {
      return {ok: false, reason: isFort ? '位置已被工事或设施占用' : '与已有设施重叠或缺少货运通道'}
    }
  }
  if (circleHitsRect(LANDING_PAD_SITE, rect, 10)) return {ok: false, reason: '接驳坪需保持畅通'}
  if (circleHitsRect(WAREHOUSE_SITE, rect, 14)) return {ok: false, reason: '工业货场需保留装卸空间'}
  for (const poi of POI_SITES) {
    if (circleHitsRect({x: poi.x, y: poi.y, r: poi.r * 0.6}, rect, 6)) {
      return {ok: false, reason: '外围探索点不可直接覆盖建造'}
    }
  }
  if (kind === 'mine') {
    if (distance(rect, ROCK_SITE) > ROCK_SITE.r) return {ok: false, reason: '必须部署在岩矿区内'}
  } else if (!isFort && circleHitsRect(ROCK_SITE, rect, 4)) {
    return {ok: false, reason: '此处保留为岩矿采掘区'}
  }
  if (kind === 'metalmine') {
    if (distance(rect, METAL_SITE) > METAL_SITE.r) return {ok: false, reason: '必须部署在金属矿脉区'}
  } else if (!isFort && circleHitsRect(METAL_SITE, rect, 4)) {
    return {ok: false, reason: '此处保留为金属矿脉区'}
  }
  if (kind === 'water') {
    if (distance(rect, WATER_SITE) > WATER_SITE.r) return {ok: false, reason: '必须部署在水源区内'}
  } else if (!isFort && circleHitsRect(WATER_SITE, rect, 4)) {
    return {ok: false, reason: '此处保留为水源区'}
  }
  if (state.trucks.some(t => Math.abs(t.x - x) < def.width / 2 + 8 && Math.abs(t.y - y) < def.height / 2 + 8)) {
    return {ok: false, reason: '货车正在经过，稍后再放置'}
  }
  if (!ignoreCost) {
    if (state.stock.material < def.cost) return {ok: false, reason: `建材不足（需要 ${def.cost}）`}
    if (state.stock.alloy < def.alloyCost) return {ok: false, reason: `工业合金不足（需要 ${def.alloyCost}）`}
    if (state.stock.heavy < def.heavyCost) return {ok: false, reason: `重型部件不足（需要 ${def.heavyCost}）`}
  }
  return {ok: true}
}

export type NavObstacleBuilding = {
  id: number
  kind: FrontierBuildingKind
  x: number
  y: number
  width: number
  height: number
  state: FrontierBuildingState
  gatePolicy: 'auto' | 'locked' | 'open'
  openRatio: number
}

/** Pre-surveyed Storm Ridge terrain mask + dynamic building/wall/gate occupancy grid. */
export class FrontierNavGrid {
  private readonly terrainWalk = new Uint8Array(NAV_COLS * NAV_ROWS)
  private readonly friendlyWalk = new Uint8Array(NAV_COLS * NAV_ROWS)
  private readonly enemyWalk = new Uint8Array(NAV_COLS * NAV_ROWS)
  private readonly cellBlocker = new Int32Array(NAV_COLS * NAV_ROWS)
  private readonly pred = new Int32Array(NAV_COLS * NAV_ROWS)
  private readonly dist = new Int32Array(NAV_COLS * NAV_ROWS)
  private dirty = true

  constructor() {
    const region = stormRegion(FRONTIER_TERRAIN_MAP)
    for (let r = 0; r < NAV_ROWS; r++) {
      for (let c = 0; c < NAV_COLS; c++) {
        const p = this.cellPoint(c, r)
        const inBounds = p.x >= 20 && p.x <= FRONTIER_MAP_WIDTH - 20 && p.y >= 20 && p.y <= FRONTIER_MAP_HEIGHT - 20
        this.terrainWalk[r * NAV_COLS + c] = inBounds && region.walkable(terrainPoint(p), 10) ? 1 : 0
      }
    }
  }

  markDirty(): void { this.dirty = true }

  private cellPoint(c: number, r: number): FrontierPoint {
    return {x: (c + 0.5) * NAV_CELL, y: (r + 0.5) * NAV_CELL}
  }

  private indexAt(p: FrontierPoint): number {
    const c = Math.max(0, Math.min(NAV_COLS - 1, Math.floor(p.x / NAV_CELL)))
    const r = Math.max(0, Math.min(NAV_ROWS - 1, Math.floor(p.y / NAV_CELL)))
    return r * NAV_COLS + c
  }

  sync(buildings: readonly NavObstacleBuilding[], waveCombat: boolean): void {
    if (!this.dirty) return
    this.dirty = false
    this.friendlyWalk.set(this.terrainWalk)
    this.enemyWalk.set(this.terrainWalk)
    this.cellBlocker.fill(0)

    // Warehouse pad is non-walkable center so trucks dock cleanly around it.
    for (let r = 0; r < NAV_ROWS; r++) {
      for (let c = 0; c < NAV_COLS; c++) {
        const idx = r * NAV_COLS + c
        if (!this.terrainWalk[idx]) continue
        if (distance(this.cellPoint(c, r), WAREHOUSE_SITE) < WAREHOUSE_SITE.r - 10) {
          this.friendlyWalk[idx] = 0
          this.enemyWalk[idx] = 0
        }
      }
    }

    for (const b of buildings) {
      if (b.state === 'ruined') continue
      const isGate = b.kind === 'gate'
      const isWall = b.kind === 'wall'
      const solid = b.state !== 'construction' || (!isWall && !isGate)
      if (!solid) continue
      const pad = isWall || isGate ? 4 : 2
      const c0 = Math.max(0, Math.floor((b.x - b.width / 2 - pad) / NAV_CELL))
      const c1 = Math.min(NAV_COLS - 1, Math.floor((b.x + b.width / 2 + pad) / NAV_CELL))
      const r0 = Math.max(0, Math.floor((b.y - b.height / 2 - pad) / NAV_CELL))
      const r1 = Math.min(NAV_ROWS - 1, Math.floor((b.y + b.height / 2 + pad) / NAV_CELL))
      const gateOpenForEnemy = isGate && b.gatePolicy === 'open'
      const gateClosedForFriend = isGate && (b.gatePolicy === 'locked' || (b.gatePolicy === 'auto' && waveCombat))
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const idx = r * NAV_COLS + c
          if (!isGate || gateClosedForFriend) this.friendlyWalk[idx] = 0
          if (!gateOpenForEnemy) {
            this.enemyWalk[idx] = 0
            if (isWall || isGate || this.cellBlocker[idx] === 0) this.cellBlocker[idx] = b.id
          }
        }
      }
    }
  }

  isWalkable(p: FrontierPoint, enemy = false): boolean {
    const idx = this.indexAt(p)
    return (enemy ? this.enemyWalk[idx] : this.friendlyWalk[idx]) === 1
  }

  private nearestWalkable(p: FrontierPoint, mask: Uint8Array): number {
    const startIdx = this.indexAt(p)
    if (mask[startIdx]) return startIdx
    const sc = startIdx % NAV_COLS
    const sr = Math.floor(startIdx / NAV_COLS)
    for (let rad = 1; rad <= 6; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue
          const c = sc + dc, r = sr + dr
          if (c < 0 || r < 0 || c >= NAV_COLS || r >= NAV_ROWS) continue
          const idx = r * NAV_COLS + c
          if (mask[idx]) return idx
        }
      }
    }
    return -1
  }

  private clearLine(a: FrontierPoint, b: FrontierPoint, mask: Uint8Array): boolean {
    const steps = Math.max(1, Math.ceil(distance(a, b) / 14))
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const idx = this.indexAt({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t})
      if (!mask[idx]) return false
    }
    return true
  }

  route(start: FrontierPoint, target: FrontierPoint, enemy = false): FrontierPoint[] {
    const mask = enemy ? this.enemyWalk : this.friendlyWalk
    if (this.clearLine(start, target, mask)) return [target]
    const first = this.nearestWalkable(start, mask)
    const last = this.nearestWalkable(target, mask)
    if (first < 0 || last < 0) return []
    if (first === last) return [target]

    this.pred.fill(-1)
    this.pred[first] = first
    const queue: number[] = [first]
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
    for (let head = 0; head < queue.length && this.pred[last] < 0; head++) {
      const cur = queue[head]
      const cx = cur % NAV_COLS
      const cy = Math.floor(cur / NAV_COLS)
      for (const [dx, dy] of dirs) {
        const nx = cx + dx, ny = cy + dy
        if (nx < 0 || ny < 0 || nx >= NAV_COLS || ny >= NAV_ROWS) continue
        const next = ny * NAV_COLS + nx
        if (!mask[next] || this.pred[next] >= 0) continue
        if (dx !== 0 && dy !== 0 && (!mask[cy * NAV_COLS + nx] || !mask[ny * NAV_COLS + cx])) continue
        this.pred[next] = cur
        queue.push(next)
      }
    }
    if (this.pred[last] < 0) return []
    const raw: FrontierPoint[] = [target]
    for (let i = last; ; i = this.pred[i]) {
      raw.push(this.cellPoint(i % NAV_COLS, Math.floor(i / NAV_COLS)))
      if (i === first) break
    }
    raw.reverse()
    const path: FrontierPoint[] = []
    let cur = start
    for (let i = 0; i < raw.length;) {
      let farthest = i
      for (let j = raw.length - 1; j > i; j--) {
        if (this.clearLine(cur, raw[j], mask)) { farthest = j; break }
      }
      path.push(raw[farthest])
      cur = raw[farthest]
      i = farthest + 1
    }
    return path
  }

  /**
   * Weighted breach-aware enemy routing: walks around terrain cliffs, prefers open gaps,
   * or picks the lowest-cost blocking wall/gate to smash through if sealed or heavily detoured.
   */
  routeEnemyWithBreach(
    start: FrontierPoint,
    target: FrontierPoint,
    preferBreach: boolean,
  ): {path: FrontierPoint[], breachId: number | null} {
    // First try an open route; if reasonable length and not a dedicated breacher, take it.
    const openPath = this.route(start, target, true)
    const direct = distance(start, target)
    if (openPath.length > 0 && !preferBreach) {
      let len = 0, prev = start
      for (const pt of openPath) { len += distance(prev, pt); prev = pt }
      if (len < direct * 1.85 + 240) return {path: openPath, breachId: null}
    }
    // Weighted Dijkstra over terrainWalk where wall/gate cells carry breach penalty.
    const first = this.nearestWalkable(start, this.terrainWalk)
    const last = this.nearestWalkable(target, this.terrainWalk)
    if (first < 0 || last < 0) return {path: openPath, breachId: null}

    this.dist.fill(1e9)
    this.pred.fill(-1)
    this.dist[first] = 0
    this.pred[first] = first
    // Binary min-heap priority queue (O(V log V) instead of O(V^2) linear scan; tie-broken by node id for determinism).
    const heapNode: number[] = [first]
    const heapDist: number[] = [0]
    const pushHeap = (node: number, d: number) => {
      let i = heapNode.length
      heapNode.push(node)
      heapDist.push(d)
      while (i > 0) {
        const p = (i - 1) >> 1
        if (heapDist[p] < d || (heapDist[p] === d && heapNode[p] <= node)) break
        heapNode[i] = heapNode[p]
        heapDist[i] = heapDist[p]
        i = p
      }
      heapNode[i] = node
      heapDist[i] = d
    }
    const popHeap = (): [number, number] => {
      const topNode = heapNode[0]
      const topDist = heapDist[0]
      const lastNode = heapNode.pop()!
      const lastDist = heapDist.pop()!
      const n = heapNode.length
      if (n > 0) {
        let i = 0
        while (true) {
          const l = (i << 1) + 1
          if (l >= n) break
          const r = l + 1
          let c = l
          if (r < n && (heapDist[r] < heapDist[l] || (heapDist[r] === heapDist[l] && heapNode[r] < heapNode[l]))) {
            c = r
          }
          if (lastDist < heapDist[c] || (lastDist === heapDist[c] && lastNode <= heapNode[c])) break
          heapNode[i] = heapNode[c]
          heapDist[i] = heapDist[c]
          i = c
        }
        heapNode[i] = lastNode
        heapDist[i] = lastDist
      }
      return [topNode, topDist]
    }
    const wallCost = preferBreach ? 45 : 140
    const dirs: readonly [number, number, number][] = [
      [1, 0, 10], [0, 1, 10], [-1, 0, 10], [0, -1, 10],
      [1, 1, 14], [-1, 1, 14], [1, -1, 14], [-1, -1, 14],
    ]
    let popped = 0
    while (heapNode.length && popped < 4800) {
      const [cur, bestVal] = popHeap()
      if (bestVal > this.dist[cur]) continue
      popped++
      if (cur === last) break
      const cx = cur % NAV_COLS, cy = Math.floor(cur / NAV_COLS)
      for (const [dx, dy, baseStep] of dirs) {
        const nx = cx + dx, ny = cy + dy
        if (nx < 0 || ny < 0 || nx >= NAV_COLS || ny >= NAV_ROWS) continue
        const next = ny * NAV_COLS + nx
        if (!this.terrainWalk[next]) continue
        const blocked = this.enemyWalk[next] === 0
        const blockerId = this.cellBlocker[next]
        if (blocked && blockerId <= 0) continue
        const step = baseStep + (blocked ? wallCost : 0)
        const nd = bestVal + step
        if (nd < this.dist[next]) {
          this.dist[next] = nd
          this.pred[next] = cur
          pushHeap(next, nd)
        }
      }
    }
    if (this.pred[last] < 0) return {path: openPath, breachId: null}
    const cells: number[] = []
    for (let i = last; ; i = this.pred[i]) {
      cells.push(i)
      if (i === first) break
    }
    cells.reverse()
    const path: FrontierPoint[] = []
    let breachId: number | null = null
    for (let i = 1; i < cells.length; i++) {
      const cell = cells[i]
      if (this.enemyWalk[cell] === 0 && this.cellBlocker[cell] > 0) {
        breachId = this.cellBlocker[cell]
        break
      }
      if (i % 2 === 0 || i === cells.length - 1) {
        path.push(this.cellPoint(cell % NAV_COLS, Math.floor(cell / NAV_COLS)))
      }
    }
    if (!breachId) path.push(target)
    return {path, breachId}
  }
}
