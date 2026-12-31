import {coastalWalkable, hasRelief, mapLayout, mapSize, stormRegion, type MapId, type Pos} from '../shared.ts'
import type {CrosscraftMapSource, MapResource} from '../../units/crosscraft-map-types.ts'
import {detAtan2, detCos, detHypot, detSin} from '../../units/det-math.ts'

type Neutral = CrosscraftMapSource['neutrals'][number]
type Camp = {tier: 1 | 2 | 3, position: Pos, units: Neutral[]}
export type ForestPlanContext = {
  map: MapId
  resources: MapResource[]
  camps: Camp[]
  services: Neutral[]
  starts: readonly Pos[]
  occupied: readonly Pos[]
  openingMines: readonly (MapResource | undefined)[]
  nextId: number
  heroGame: boolean
}

const TREE_RADIUS = 12
const ROW_STEP = 48
const HALF_STEP = 24
const INV_SQRT2 = 0.7071067811865476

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
 * Plant alien xeno-forests (`XT-01..XT-03`) on StarCraft maps following the
 * cliff-aware "有崖不叠树、填凹不缩路 + 主分矿厚林保底" rules:
 *  1. Zero Road & Choke Squeeze: multi-mouth corridors (`< 680` scaled span with
 *     `openMouths >= 2`) and cliff-repelled medial-axis march highways (`~264u`
 *     wide) get 0 trees so ramps, bridges and corridors keep 100% original width.
 *  2. Lush Main-Base Horseshoe Amphitheater: keeps `>= 256` courtyard clearance
 *     and open ramp-facing production plazas, while filling a thick multi-layer
 *     rear/flank forest starting right at `R = 256` behind the Town Hall & Gold Mine
 *     all the way to the plateau's rear corners (`~180-300` trees on standard maps).
 *  3. Guaranteed Per-Expansion U-Shaped Wood Pockets: highways terminate at each
 *     expansion's open front Town Hall pad (`>= 216` tree clearance, avoiding sibling
 *     twin deposits) rather than over the deposit itself, wrapping `235°` thick
 *     lumber groves (`26-68` trees) behind EVERY expansion gold mine including naturals.
 *  4. Single-Mouth Dead-End Cliff Alcoves & Cliff-Compensated Budget: tactical
 *     groves fill true single-mouth concave bays (`openMouths <= 1`, `>= 202°`),
 *     unoccupied map corners and cliff-less plains.
 */
export function plantWarcraftForest(ctx: ForestPlanContext): number {
  const {map, resources, camps, services, starts, occupied, openingMines, heroGame} = ctx
  let {nextId} = ctx
  const {width, height} = mapSize(map)
  const midX = width / 2, midY = height / 2
  const middle = {x: midX, y: midY}
  const span = Math.min(width, height)
  const scale = Math.max(0.58, Math.min(1, span / 4096))
  const layout = mapLayout(map)
  const region = hasRelief(map) ? stormRegion(map) : undefined
  const treeRole: MapResource['role'] = heroGame ? 'secondary' : 'none'

  const nonTreeResources = resources.filter(r => r.appearance !== 'tree')
  const deposits = nonTreeResources.filter(r => r.shape === 'deposit')
  const minerals = nonTreeResources.filter(r => r.appearance === 'mineral')
  const openingSet = new Set(openingMines.filter((m): m is MapResource => Boolean(m)))
  const expansionDeposits = deposits.filter(d => !openingSet.has(d) && !starts.some(s => distSq(s, d) <= 400 ** 2))

  const walkableAt = (x: number, y: number, pad: number): boolean => {
    if (x < pad || y < pad || x > width - pad || y > height - pad) return false
    const p = {x, y}
    if (region && !region.walkable(p, pad)) return false
    if (map === 'coastal' && !coastalWalkable(p, pad)) return false
    return !layout.rocks.some(rk => distSq(p, rk) < (rk.r + pad) ** 2)
  }

  const buildableTreeAt = (p: Pos, edgeMargin = 44): boolean => {
    if (p.x < edgeMargin || p.y < edgeMargin || p.x > width - edgeMargin || p.y > height - edgeMargin) return false
    if (region) {
      if (!region.buildable(p, TREE_RADIUS + 16) || region.fieldAt(p.x, p.y).ramp) return false
    } else if (map === 'coastal' && !coastalWalkable(p, TREE_RADIUS + 26)) {
      return false
    }
    if (layout.rocks.some(rk => distSq(p, rk) < (rk.r + TREE_RADIUS + 24) ** 2)) return false
    return true
  }

  // 1) 48x48 cliff & border clearance field
  const cols = Math.max(4, Math.ceil(width / ROW_STEP))
  const rows = Math.max(4, Math.ceil(height / ROW_STEP))
  const total = cols * rows
  const pass = new Uint8Array(total)
  const cliffDist = new Float32Array(total).fill(1e9)
  const bfsQueue: number[] = []

  const posOf = (idx: number): Pos => ({
    x: Math.min(width - HALF_STEP, (idx % cols) * ROW_STEP + HALF_STEP),
    y: Math.min(height - HALF_STEP, Math.floor(idx / cols) * ROW_STEP + HALF_STEP),
  })

  const cellOf = (p: Pos): number => {
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor(p.x / ROW_STEP)))
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor(p.y / ROW_STEP)))
    if (pass[r0 * cols + c0]) return r0 * cols + c0
    let best = r0 * cols + c0, bestD = Infinity
    for (let dr = -5; dr <= 5; dr++) {
      for (let dc = -5; dc <= 5; dc++) {
        const nr = r0 + dr, nc = c0 + dc
        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
        const idx = nr * cols + nc
        if (!pass[idx]) continue
        const d = dr * dr + dc * dc
        if (d < bestD) { bestD = d; best = idx }
      }
    }
    return best
  }

  const edgeDistAt = (p: Pos): number => {
    const c = Math.max(0, Math.min(cols - 1, Math.floor(p.x / ROW_STEP)))
    const r = Math.max(0, Math.min(rows - 1, Math.floor(p.y / ROW_STEP)))
    return cliffDist[r * cols + c]
  }

  const rampPoints: Pos[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c
      const p = posOf(idx)
      if (walkableAt(p.x, p.y, 18)) pass[idx] = 1
      if (region && region.fieldAt(p.x, p.y).ramp) rampPoints.push(p)
      const onBorder = c === 0 || r === 0 || c === cols - 1 || r === rows - 1
      if (!pass[idx] || onBorder) {
        cliffDist[idx] = 0
        bfsQueue.push(idx)
      }
    }
  }

  const dirs8 = [
    [-1, 0, 48], [1, 0, 48], [0, -1, 48], [0, 1, 48],
    [-1, -1, 68], [1, -1, 68], [-1, 1, 68], [1, 1, 68],
  ] as const

  for (let h = 0; h < bfsQueue.length; h++) {
    const u = bfsQueue[h]
    const ur = Math.floor(u / cols), uc = u % cols, d = cliffDist[u]
    for (const [dc, dr, w] of dirs8) {
      const nr = ur + dr, nc = uc + dc
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
      const v = nr * cols + nc
      if (cliffDist[v] > d + w) {
        cliffDist[v] = d + w
        bfsQueue.push(v)
      }
    }
  }

  // 2) Pre-locate expansion front Town Hall landing pads BEFORE stamping highways,
  //    avoiding sibling twin-mines and terminating highways in front of the deposit.
  const expPreliminary = expansionDeposits.map(dep => {
    const siblings = expansionDeposits.filter(other => other !== dep && distSq(other, dep) <= 640 ** 2)
    const depH = region ? region.heightAt(dep.x, dep.y) : 0
    const toMid = detAtan2(midY - dep.y, midX - dep.x)
    let bestA = toMid
    let bestScore = -1e9
    for (let k = 0; k < 24; k++) {
      const a = k * (Math.PI / 12)
      const ca = detCos(a), sa = detSin(a)
      const p1 = {x: dep.x + 288 * ca, y: dep.y + 288 * sa}
      const p2 = {x: dep.x + 420 * ca, y: dep.y + 420 * sa}
      if (!walkableAt(p1.x, p1.y, 88)) continue
      if (region && Math.abs(region.heightAt(p1.x, p1.y) - depH) > 14) continue
      let s = cliffDist[cellOf(p1)] * 1.4 + (walkableAt(p2.x, p2.y, 64) ? cliffDist[cellOf(p2)] : -180)
      s += detCos(a - toMid) * 65
      for (const sib of siblings) {
        if (distSq(p1, sib) < 284 ** 2) s -= 480
      }
      if (s > bestScore) { bestScore = s; bestA = a }
    }
    const pad = {x: Math.round(dep.x + 288 * detCos(bestA)), y: Math.round(dep.y + 288 * detSin(bestA))}
    return {dep, depH, siblings, pad, mouthAngle: bestA}
  })

  // 3) Multi-route medial-axis highway network (sized for 4-abreast heavy units without bulldozing expansion basins)
  const roadHalfWidth = new Float32Array(total)
  const stampRoad = (idx: number, radius: number) => {
    const cr = Math.ceil((radius + 48) / ROW_STEP)
    const r0 = Math.floor(idx / cols), c0 = idx % cols
    const p0 = posOf(idx)
    for (let dr = -cr; dr <= cr; dr++) {
      const nr = r0 + dr
      if (nr < 0 || nr >= rows) continue
      for (let dc = -cr; dc <= cr; dc++) {
        const nc = c0 + dc
        if (nc < 0 || nc >= cols) continue
        const k = nr * cols + nc
        const qPt = posOf(k)
        const rem = radius - detHypot(qPt.x - p0.x, qPt.y - p0.y)
        if (rem > roadHalfWidth[k]) roadHalfWidth[k] = rem
      }
    }
  }

  const rampHubs: Pos[] = []
  for (const rp of rampPoints) {
    if (!rampHubs.some(h => distSq(h, rp) < 220 ** 2)) rampHubs.push(rp)
  }

  const sectorSeeds = [
    middle,
    {x: width * 0.5, y: height * 0.22}, {x: width * 0.5, y: height * 0.78},
    {x: width * 0.22, y: height * 0.5}, {x: width * 0.78, y: height * 0.5},
    {x: width * 0.34, y: height * 0.34}, {x: width * 0.66, y: height * 0.66},
    {x: width * 0.66, y: height * 0.34}, {x: width * 0.34, y: height * 0.66},
  ].filter(p => walkableAt(p.x, p.y, Math.round(64 * scale)))

  // Exclude creep camps seated directly on expansion deposits (their highway node is already `exp.pad`!)
  const standaloneCamps = camps.filter(c => expansionDeposits.every(dep => distSq(c.position, dep) > 260 ** 2))

  type GraphNode = {pos: Pos; origin: Pos; kind: string; key: string; width: number}
  const graphNodes: GraphNode[] = [
    ...starts.map((pos, i) => {
      const nearRamp = rampHubs
        .filter(rp => distSq(rp, pos) <= (1650 * scale) ** 2)
        .sort((a, b) => distSq(a, pos) - distSq(b, pos))[0]
      const toCenter = detAtan2(midY - pos.y, midX - pos.x)
      const fallback = {
        x: Math.round(pos.x + Math.round(220 * scale) * detCos(toCenter)),
        y: Math.round(pos.y + Math.round(220 * scale) * detSin(toCenter)),
      }
      const anchor = nearRamp ?? (walkableAt(fallback.x, fallback.y, 48) ? fallback : pos)
      return {pos: anchor, origin: pos, kind: 'start', key: `start:${i}`, width: Math.max(96, Math.round(136 * scale))}
    }),
    ...expPreliminary.map((e, i) => ({pos: e.pad, origin: e.pad, kind: 'exp', key: `exp:${i}`, width: Math.max(92, Math.round(132 * scale))})),
    ...rampHubs.map((pos, i) => ({pos, origin: pos, kind: 'ramp', key: `ramp:${i}`, width: Math.max(108, Math.round(156 * scale))})),
    ...services.map((pos, i) => ({pos, origin: pos, kind: 'svc', key: `svc:${i}`, width: Math.max(96, Math.round(136 * scale))})),
    ...standaloneCamps.map((c, i) => ({pos: c.position, origin: c.position, kind: 'camp', key: `camp:${i}`, width: Math.max(88, Math.round(124 * scale))})),
    ...sectorSeeds.map((pos, i) => ({pos, origin: pos, kind: 'sec', key: `sec:${i}`, width: Math.max(100, Math.round(144 * scale))})),
  ]

  const distArr = new Float64Array(total)
  const parentArr = new Int32Array(total)
  const exitTargetOfStart = new Map<string, number>()
  const wallBand = Math.round(280 * scale)

  function dijkstraFrom(srcNode: GraphNode) {
    distArr.fill(1e18)
    parentArr.fill(-1)
    const sIdx = cellOf(srcNode.pos)
    distArr[sIdx] = 0
    const heap = [sIdx]
    const push = (v: number) => {
      heap.push(v)
      let i = heap.length - 1
      while (i > 0) {
        const p = (i - 1) >> 1
        if (distArr[heap[p]] <= distArr[heap[i]]) break
        const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p
      }
    }
    const pop = (): number => {
      const top = heap[0]
      const last = heap.pop()!
      if (heap.length) {
        heap[0] = last
        let i = 0
        for (;;) {
          const l = i * 2 + 1, r = l + 1
          let m = i
          if (l < heap.length && distArr[heap[l]] < distArr[heap[m]]) m = l
          if (r < heap.length && distArr[heap[r]] < distArr[heap[m]]) m = r
          if (m === i) break
          const tmp = heap[i]; heap[i] = heap[m]; heap[m] = tmp; i = m
        }
      }
      return top
    }

    while (heap.length) {
      const u = pop()
      const du = distArr[u]
      const ur = Math.floor(u / cols), uc = u % cols
      for (const [dc, dr, stepLen] of dirs8) {
        const nr = ur + dr, nc = uc + dc
        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
        const v = nr * cols + nc
        if (!pass[v]) continue
        const clr = Math.min(wallBand, cliffDist[v])
        const wallPenalty = 1 + ((wallBand - clr) / 100) ** 2
        const nd = du + stepLen * wallPenalty
        if (nd < distArr[v]) {
          distArr[v] = nd
          parentArr[v] = u
          push(v)
        }
      }
    }

    const reachable = graphNodes
      .filter(n => n !== srcNode)
      .map(n => ({node: n, idx: cellOf(n.pos), cost: distArr[cellOf(n.pos)]}))
      .filter(x => x.cost < 1e17)
      .sort((a, b) => a.cost - b.cost)

    if (!reachable.length) {
      stampRoad(sIdx, Math.max(112, Math.round(160 * scale)))
      return
    }

    const chosen = reachable.slice(0, 5)
    const lookDist = Math.round(460 * scale)
    for (const target of chosen) {
      const w = Math.min(srcNode.width, target.node.width)
      let cur = target.idx, guard = 0
      let exitSample = cur
      while (cur >= 0 && guard++ < total) {
        stampRoad(cur, w)
        const cp = posOf(cur)
        if (detHypot(cp.x - srcNode.origin.x, cp.y - srcNode.origin.y) <= lookDist) {
          exitSample = cur
        }
        if (cur === sIdx) break
        cur = parentArr[cur]
      }
      if (srcNode.kind === 'start' && !exitTargetOfStart.has(srcNode.key)) {
        const ep = posOf(exitSample)
        exitTargetOfStart.set(srcNode.key, detAtan2(ep.y - srcNode.origin.y, ep.x - srcNode.origin.x))
      }
    }
  }

  for (const node of graphNodes) dijkstraFrom(node)
  const rampApron = Math.max(132, Math.round(196 * scale))
  for (const rp of rampPoints) stampRoad(cellOf(rp), rampApron)

  const onRoad = (p: Pos, extra = 0): boolean => {
    const c = Math.max(0, Math.min(cols - 1, Math.floor(p.x / ROW_STEP)))
    const r = Math.max(0, Math.min(rows - 1, Math.floor(p.y / ROW_STEP)))
    return roadHalfWidth[r * cols + c] > extra
  }

  // 4) Geometric classifier: distinguish 2-mouth through-corridors from 1-mouth dead-end alcoves
  const probeInner = Math.round(144 * scale)
  const probeOuter = Math.round(236 * scale)
  const corridorMinSpan = Math.round(600 * scale)
  const corridorWideSpan = Math.round(680 * scale)
  const spanAxes = [
    [1, 0],
    [0, 1],
    [INV_SQRT2, INV_SQRT2],
    [INV_SQRT2, -INV_SQRT2],
  ] as const

  function alcoveShapeAt(p: Pos) {
    let minSpan = Infinity
    for (const [dx, dy] of spanAxes) {
      let posD = 0, negD = 0
      for (let r = 32; r <= 1280; r += 32) {
        if (!walkableAt(p.x + dx * r, p.y + dy * r, 14)) break
        posD = r
      }
      for (let r = 32; r <= 1280; r += 32) {
        if (!walkableAt(p.x - dx * r, p.y - dy * r, 14)) break
        negD = r
      }
      if (posD + negD < minSpan) minSpan = posD + negD
    }

    const sec = new Uint8Array(16)
    let blockedCount = 0
    for (let k = 0; k < 16; k++) {
      const a = k * (Math.PI / 8)
      const ca = detCos(a), sa = detSin(a)
      if (
        !walkableAt(p.x + probeInner * ca, p.y + probeInner * sa, 14) ||
        !walkableAt(p.x + probeOuter * ca, p.y + probeOuter * sa, 14)
      ) {
        sec[k] = 1
        blockedCount++
      }
    }
    let openMouths = 0
    for (let k = 0; k < 16; k++) {
      if (!sec[k] && sec[(k + 15) % 16]) openMouths++
    }
    if (blockedCount === 0) openMouths = 1
    const wrapDeg = blockedCount * 22.5
    const isTrueDeadEndBay = openMouths <= 1 && wrapDeg >= 202
    const isCorridorInvasion =
      (minSpan < corridorMinSpan && (openMouths >= 2 || wrapDeg < 202)) ||
      (openMouths >= 2 && minSpan < corridorWideSpan)
    return {minSpan, wrapDeg, openMouths, isTrueDeadEndBay, isCorridorInvasion}
  }

  // 5) Base & expansion orientations
  const baseInfos = starts.map((home, i) => {
    const occIdx = occupied.findIndex(o => distSq(o, home) <= 4)
    const mine = (occIdx >= 0 ? openingMines[occIdx] : undefined) ??
      deposits.filter(d => distSq(d, home) <= 440 ** 2).sort((a, b) => distSq(a, home) - distSq(b, home))[0]
    const h0 = region ? region.heightAt(home.x, home.y) : 0
    const localRamp = rampHubs
      .filter(rp => distSq(rp, home) <= (1650 * scale) ** 2)
      .sort((a, b) => distSq(a, home) - distSq(b, home))[0]
    const exitAngle = localRamp
      ? detAtan2(localRamp.y - home.y, localRamp.x - home.x)
      : (exitTargetOfStart.get(`start:${i}`) ?? detAtan2(midY - home.y, midX - home.x))
    const rearAngle = wrapAngle(exitAngle + Math.PI)
    const patches = minerals.filter(m => distSq(m, home) <= 520 ** 2)
    return {home, h0, mine, localRamp, exitAngle, rearAngle, patches}
  })

  const expInfos = expPreliminary.map(e => {
    const toMid = detAtan2(midY - e.dep.y, midX - e.dep.x)
    let bestA = e.mouthAngle, bestScore = -1e9
    for (let k = 0; k < 24; k++) {
      const a = k * (Math.PI / 12)
      const probe = {x: e.dep.x + 292 * detCos(a), y: e.dep.y + 292 * detSin(a)}
      if (!walkableAt(probe.x, probe.y, 88)) continue
      if (region && Math.abs(region.heightAt(probe.x, probe.y) - e.depH) > 14) continue
      const idx = cellOf(probe)
      let s = roadHalfWidth[idx] * 1.5 + cliffDist[idx] * 1.2 + detCos(a - toMid) * 70
      for (const sib of e.siblings) {
        if (distSq(probe, sib) < 284 ** 2) s -= 480
      }
      if (s > bestScore) { bestScore = s; bestA = a }
    }
    const pad = {x: Math.round(e.dep.x + 292 * detCos(bestA)), y: Math.round(e.dep.y + 292 * detSin(bestA))}
    return {dep: e.dep, h0: e.depH, pad, mouthAngle: bestA, rearAngle: wrapAngle(bestA + Math.PI)}
  })

  // 6) Flatland block-dividing islands ONLY on wide cliff-less plains (never inside cliffed corridors)
  const islandMinCliff = Math.round(780 * scale)
  const islandRoadGap = Math.round(140 * scale)
  const islandBaseGapSq = Math.round(1550 * scale) ** 2
  const islandSpacingSq = Math.round(620 * scale) ** 2
  const islandRadius = Math.max(96, Math.round(140 * scale))
  const islandSeeds: {p: Pos; radius: number; weight: number}[] = []
  for (let r = 4; r < rows - 4; r += 3) {
    for (let c = 4; c < cols - 4; c += 3) {
      const idx = r * cols + c
      if (cliffDist[idx] < islandMinCliff) continue
      const p = posOf(idx)
      const mp = {x: width - p.x, y: height - p.y}
      if (onRoad(p, islandRoadGap) || onRoad(mp, islandRoadGap)) continue
      if (starts.some(s => distSq(p, s) < islandBaseGapSq || distSq(mp, s) < islandBaseGapSq)) continue
      if (islandSeeds.some(s => distSq(p, s.p) < islandSpacingSq)) continue
      islandSeeds.push({p, radius: islandRadius, weight: 65})
      if (distSq(p, mp) > 96 ** 2) islandSeeds.push({p: mp, radius: islandRadius, weight: 65})
    }
  }

  const mapCorners: readonly Pos[] = [
    {x: 0, y: 0},
    {x: width, y: 0},
    {x: 0, y: height},
    {x: width, y: height},
  ]
  const emptyCorners = mapCorners.filter(cn => starts.every(s => distSq(cn, s) > (1500 * scale) ** 2))

  const planted: Pos[] = []
  const plantedKeys = new Set<string>()
  const keyOf = (p: Pos) => `${p.x},${p.y}`
  const rampClearSq = Math.max(128, Math.round(200 * scale)) ** 2
  const rampYardSq = Math.round(480 * scale) ** 2
  const rampLaneSq = Math.round(340 * scale) ** 2
  const rampFanDist = Math.round(740 * scale)
  const flatFanDist = Math.round(860 * scale)
  const expPadClearSq = Math.max(212, Math.round(220 * scale)) ** 2
  const expMouthClear = Math.round(420 * scale)
  const shieldedExpMinSpan = Math.round(340 * scale)

  function conflictsWithEntities(p: Pos, minResGap = 54, minStartDist = 256): boolean {
    if (starts.some(s => distSq(p, s) < minStartDist ** 2)) return true
    if (layout.bays.some(b => distSq(p, b) < 116 ** 2)) return true
    if (services.some(s => distSq(p, s) < 126 ** 2)) return true
    if (camps.some(c => c.units.some(u => distSq(p, u) < 84 ** 2))) return true
    if (rampPoints.some(rp => distSq(p, rp) < rampClearSq)) return true
    for (const r of nonTreeResources) {
      const gap = r.shape === 'deposit' ? Math.max(minResGap, 68) : minResGap
      if (distSq(p, r) < (TREE_RADIUS + r.radius + gap) ** 2) return true
    }
    for (const t of planted) {
      if (distSq(p, t) < (TREE_RADIUS * 2 + 12) ** 2) return true
    }
    return false
  }

  function inProtectedZone(p: Pos): boolean {
    if (onRoad(p, 0)) return true
    for (const b of baseInfos) {
      const d = detHypot(p.x - b.home.x, p.y - b.home.y)
      if (d < 256) return true
      const ang = detAtan2(p.y - b.home.y, p.x - b.home.x)
      const dfExit = Math.abs(wrapAngle(ang - b.exitAngle))
      if (b.localRamp) {
        if (distSq(p, b.localRamp) < rampYardSq) return true
        if (segDistSq(p, b.home, b.localRamp) < rampLaneSq) return true
        if (d < rampFanDist && dfExit < Math.PI * 0.36) return true
      } else if (d < flatFanDist && dfExit < Math.PI * 0.38) {
        return true
      }
      if (b.mine && segDistSq(p, b.home, b.mine) < 92 ** 2) return true
      for (const m of b.patches) {
        if (segDistSq(p, b.home, m) < 64 ** 2) return true
      }
    }
    for (const e of expInfos) {
      if (distSq(p, e.pad) < expPadClearSq) return true
      if (segDistSq(p, e.dep, e.pad) < 108 ** 2) return true
      const d = detHypot(p.x - e.dep.x, p.y - e.dep.y)
      const ang = detAtan2(p.y - e.dep.y, p.x - e.dep.x)
      if (d < expMouthClear && Math.abs(wrapAngle(ang - e.mouthAngle)) < Math.PI * 0.31) return true
    }
    return false
  }

  // Points tucked strictly behind a main base on its own plateau (away from the ramp)
  // or directly in the lee behind an expansion deposit opposite its Town Hall pad are
  // dead-end resource backwoods, never march corridors.
  function inShieldedDepositBackwood(p: Pos, minSpan: number): boolean {
    for (const b of baseInfos) {
      const d = detHypot(p.x - b.home.x, p.y - b.home.y)
      if (d >= 256 && d <= 1140 && (!region || Math.abs(region.heightAt(p.x, p.y) - b.h0) <= 14)) {
        const dfExit = Math.abs(wrapAngle(detAtan2(p.y - b.home.y, p.x - b.home.x) - b.exitAngle))
        if (dfExit >= Math.PI * 0.40) return true
      }
    }
    if (minSpan >= shieldedExpMinSpan) {
      for (const e of expInfos) {
        const d = detHypot(p.x - e.dep.x, p.y - e.dep.y)
        if (d >= 108 && d <= 440 && (!region || Math.abs(region.heightAt(p.x, p.y) - e.h0) <= 16)) {
          const dfRear = Math.abs(wrapAngle(detAtan2(p.y - e.dep.y, p.x - e.dep.x) - e.rearAngle))
          if (dfRear <= Math.PI * 0.58) return true
        }
      }
    }
    return false
  }

  function emitTree(p: Pos): boolean {
    const k = keyOf(p)
    if (plantedKeys.has(k)) return false
    if (planted.some(t => distSq(p, t) < (TREE_RADIUS * 2 + 12) ** 2)) return false
    plantedKeys.add(k)
    planted.push(p)
    resources.push({
      id: nextId++,
      x: p.x,
      y: p.y,
      radius: TREE_RADIUS,
      capacity: 100,
      appearance: 'tree',
      treeStyle: 'xeno',
      shape: 'scatter',
      role: treeRole,
    })
    return true
  }

  function scorePoint(p: Pos): number {
    if (!buildableTreeAt(p) || inProtectedZone(p) || conflictsWithEntities(p)) return -1
    const {minSpan, wrapDeg, isTrueDeadEndBay, isCorridorInvasion} = alcoveShapeAt(p)
    if (isCorridorInvasion && !inShieldedDepositBackwood(p, minSpan)) return -1

    const edgeDist = edgeDistAt(p)
    let score = -1

    // A) Thick Lush Main-Base Horseshoe Amphitheater:
    //    Starts right at R=256 behind the Town Hall & Gold Mine and fills back to the
    //    plateau's rear walls; inner ring (R=256..680) has higher priority than outer corners
    //    so main bases never starve expansion wood pockets.
    for (const b of baseInfos) {
      const d = detHypot(p.x - b.home.x, p.y - b.home.y)
      if (d < 256 || d > 1120) continue
      if (region && Math.abs(region.heightAt(p.x, p.y) - b.h0) > 14) continue
      const ang = detAtan2(p.y - b.home.y, p.x - b.home.x)
      const dfExit = Math.abs(wrapAngle(ang - b.exitAngle))
      if (dfExit >= Math.PI * 0.48) {
        const rearness = (dfExit - Math.PI * 0.48) / (Math.PI * 0.52)
        const maxReach = Math.round((660 + 440 * rearness) * (0.75 + 0.25 * scale))
        if (d <= maxReach || edgeDist <= Math.round(300 * scale)) {
          const bandScore = d <= 680 ? 105 - Math.abs(d - 380) * 0.015 : 94 - (d - 680) * 0.015
          score = Math.max(score, bandScore + rearness * 4)
        }
      } else if (dfExit >= Math.PI * 0.34) {
        const flankT = (dfExit - Math.PI * 0.34) / (Math.PI * 0.14)
        const allowedEdge = Math.round((156 + 172 * flankT) * (0.72 + 0.28 * scale))
        if (d <= 860 && (edgeDist <= allowedEdge || (d <= 520 && flankT > 0.55))) {
          score = Math.max(score, 95 + flankT * 4 - edgeDist * 0.03)
        }
      }
    }

    // B) Thick Lush Expansion ~235° U-Shaped Wood Pocket (TOP PRIORITY so NO expansion is ever barren):
    //    Wraps behind and around both rear shoulders of EVERY expansion gold mine (d=108..460).
    for (const e of expInfos) {
      const d = detHypot(p.x - e.dep.x, p.y - e.dep.y)
      if (d < 108 || d > 460) continue
      if (region && Math.abs(region.heightAt(p.x, p.y) - e.h0) > 16) continue
      const ang = detAtan2(p.y - e.dep.y, p.x - e.dep.x)
      const dfRear = Math.abs(wrapAngle(ang - e.rearAngle))
      const maxArc = Math.PI * 0.65
      if (dfRear <= maxArc) {
        const taper = detCos((dfRear / maxArc) * Math.PI * 0.5)
        const maxReach = Math.round((260 + 200 * taper) * (0.78 + 0.22 * scale))
        if (d <= maxReach || (dfRear <= Math.PI * 0.50 && edgeDist <= Math.round(300 * scale))) {
          const innerBoost = d <= 340 ? 109 : 99
          score = Math.max(score, innerBoost + taper * 5 - Math.abs(d - 196) * 0.03)
        }
      }
    }

    // C) True Single-Mouth Dead-End Cliff Alcoves (`openMouths <= 1` and `wrapDeg >= 202°`)
    if (isTrueDeadEndBay && edgeDist <= 216) {
      score = Math.max(score, 86 + (wrapDeg - 202) * 0.12 - edgeDist * 0.1)
    }

    // D) Unoccupied Map-Corner Dead-End Woods (only on 2-player / non-4-corner maps, zero corridor squeeze)
    if (emptyCorners.length) {
      const borderDist = Math.min(p.x, p.y, width - p.x, height - p.y)
      if (borderDist <= 228 && minSpan >= Math.round(720 * scale)) {
        for (const cn of emptyCorners) {
          const cd = detHypot(p.x - cn.x, p.y - cn.y)
          if (cd <= Math.round(980 * scale)) {
            score = Math.max(score, 83 - borderDist * 0.08 - cd * 0.006)
          }
        }
      }
    }

    // E) Flatland Block-Dividing Forest Islands (ONLY on wide cliff-less plains)
    for (const isl of islandSeeds) {
      const d = detHypot(p.x - isl.p.x, p.y - isl.p.y)
      if (d <= isl.radius) {
        score = Math.max(score, isl.weight + (1 - d / isl.radius) * 16)
      }
    }

    return score
  }

  // 7) Enumerate center-symmetric 24x48 staggered brick lattice
  type Candidate = {pts: Pos[]; score: number}
  const candidates: Candidate[] = []
  const visited = new Set<string>()
  let totalSlots = 0
  let unwalkSlots = 0

  const maxJy = Math.floor((midY - 44) / ROW_STEP)
  for (let jy = -maxJy; jy <= maxJy; jy++) {
    const y = symRound(midY + jy * ROW_STEP, midY)
    const odd = (Math.abs(jy) & 1) === 1
    const maxJx = odd ? Math.floor((midX - 44) / ROW_STEP - 0.5) : Math.floor((midX - 44) / ROW_STEP)
    const minJx = odd ? -maxJx - 1 : -maxJx
    for (let jx = minJx; jx <= maxJx; jx++) {
      const x = symRound(midX + (odd ? jx + 0.5 : jx) * ROW_STEP, midX)
      const p = {x, y}
      totalSlots++
      if (!walkableAt(x, y, 16)) unwalkSlots++
      const k = keyOf(p)
      if (visited.has(k)) continue
      const mp = {x: width - x, y: height - y}
      const mk = keyOf(mp)
      visited.add(k)
      visited.add(mk)

      const s1 = scorePoint(p)
      if (k === mk) {
        if (s1 > 0) candidates.push({pts: [p], score: s1})
        continue
      }
      const s2 = scorePoint(mp)
      if (s1 > 0 && s2 > 0) candidates.push({pts: [p, mp], score: (s1 + s2) * 0.5})
      else if (s1 > 0) candidates.push({pts: [p], score: s1 - 3})
      else if (s2 > 0) candidates.push({pts: [mp], score: s2 - 3})
    }
  }

  // 8) Cliff-compensated forest budget: existing StarCraft cliffs/water offset total tree quota
  const existingCliffRatio = unwalkSlots / Math.max(1, totalSlots)
  const targetBlockedRatio = starts.length <= 2 ? 0.48 : 0.50
  const treeBudgetRatio = Math.max(0.11, Math.min(0.26, targetBlockedRatio - existingCliffRatio))
  const maxTrees = Math.min(2800, Math.max(120, Math.round(totalSlots * treeBudgetRatio)))

  candidates.sort((a, b) => b.score - a.score)
  const selected: Candidate[] = []
  let budgeted = 0
  for (const g of candidates) {
    if (budgeted + g.pts.length > maxTrees + 8) continue
    selected.push(g)
    budgeted += g.pts.length
    if (budgeted >= maxTrees) break
  }

  // 9) Cohesive grove pruning: drop stray isolated 1-tree dots
  const tentative = new Set<string>()
  for (const g of selected) for (const pt of g.pts) tentative.add(keyOf(pt))
  const countBrickNeighbors = (p: Pos): number => {
    let n = 0
    for (const [dx, dy] of [[-48, 0], [48, 0], [-24, -48], [24, -48], [-24, 48], [24, 48]] as const) {
      if (tentative.has(`${p.x + dx},${p.y + dy}`)) n++
    }
    return n
  }

  const minClumpNb = span < 2400 ? 1 : 2
  for (const g of selected) {
    if (g.pts.every(pt => countBrickNeighbors(pt) < minClumpNb)) continue
    for (const pt of g.pts) {
      if (countBrickNeighbors(pt) < 1) continue
      emitTree(pt)
    }
  }

  // 10a) Per-expansion guaranteed woodline backstop: ensure NO expansion gold mine is ever barren
  const minExpTrees = span < 2400 ? 14 : 24
  for (const e of expInfos) {
    let count = planted.filter(t => distSq(t, e.dep) <= 480 ** 2).length
    if (count >= minExpTrees) continue
    for (const r of [128, 172, 216, 260, 304, 348, 392]) {
      for (let k = -11; k <= 11 && count < minExpTrees + 2; k++) {
        const a = e.rearAngle + k * (Math.PI / 16)
        const cand = {
          x: symRound(e.dep.x + r * detCos(a), midX),
          y: symRound(e.dep.y + r * detSin(a), midY),
        }
        if (!buildableTreeAt(cand) || conflictsWithEntities(cand, 54, 256)) continue
        if (region && Math.abs(region.heightAt(cand.x, cand.y) - e.h0) > 16) continue
        if (expInfos.some(other => distSq(cand, other.pad) < 212 ** 2 || segDistSq(cand, other.dep, other.pad) < 104 ** 2)) continue
        if (onRoad(cand, 32)) continue
        if (emitTree(cand)) count++
      }
      if (count >= minExpTrees) break
    }
  }

  // 10b) Guaranteed per-start usable backwood safety net (256..560) for tight asymmetric maps
  for (const b of baseInfos) {
    if (planted.some(t => distSq(t, b.home) <= 560 ** 2)) continue
    for (const strictCorridor of [true, false]) {
      if (planted.some(t => distSq(t, b.home) <= 560 ** 2)) break
      let added = 0
      for (const r of [288, 336, 384, 432, 480, 528]) {
        for (let k = -10; k <= 10; k++) {
          const a = b.rearAngle + k * (Math.PI / 14)
          const cand = {
            x: symRound(b.home.x + r * detCos(a), midX),
            y: symRound(b.home.y + r * detSin(a), midY),
          }
          if (!buildableTreeAt(cand) || conflictsWithEntities(cand, 54, 256)) continue
          if (b.mine && segDistSq(cand, b.home, b.mine) < 88 ** 2) continue
          if (strictCorridor && (onRoad(cand, 0) || alcoveShapeAt(cand).isCorridorInvasion)) continue
          if (!strictCorridor && onRoad(cand, 48)) continue
          if (emitTree(cand)) added++
          if (added >= 6) break
        }
        if (added >= 4) break
      }
    }
  }

  return nextId
}
