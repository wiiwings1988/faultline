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

function spatialHash(x: number, y: number): number {
  let h = (Math.imul(x + 37, 73856093) ^ Math.imul(y + 91, 19349663)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0
  return (h ^ (h >>> 15)) >>> 0
}

/** Build a coarse walkable graph on 48x48 cells to trace true march corridors
 * around cliffs, canyons and water so forest walls never seal off ramps or bases. */
function buildRoadMask(
  width: number,
  height: number,
  walkableAt: (x: number, y: number, pad: number) => boolean,
  anchors: readonly Pos[],
  hubs: readonly Pos[],
): {onRoad: (p: Pos, extraPad?: number) => boolean; exitDir: (from: Pos, to: Pos) => number} {
  const cols = Math.max(4, Math.ceil(width / ROW_STEP))
  const rows = Math.max(4, Math.ceil(height / ROW_STEP))
  const total = cols * rows
  const pass = new Uint8Array(total)
  for (let r = 0; r < rows; r++) {
    const y = Math.min(height - 24, r * ROW_STEP + HALF_STEP)
    for (let c = 0; c < cols; c++) {
      const x = Math.min(width - 24, c * ROW_STEP + HALF_STEP)
      if (walkableAt(x, y, 22)) pass[r * cols + c] = 1
    }
  }
  const cellOf = (p: Pos): number => {
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor(p.x / ROW_STEP)))
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor(p.y / ROW_STEP)))
    if (pass[r0 * cols + c0]) return r0 * cols + c0
    let best = r0 * cols + c0, bestD = Infinity
    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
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
  const posOf = (idx: number): Pos => ({
    x: (idx % cols) * ROW_STEP + HALF_STEP,
    y: Math.floor(idx / cols) * ROW_STEP + HALF_STEP,
  })

  // Stamp road clearance radius (in world units) onto a coarse distance field.
  const roadRadius = new Float32Array(total)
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
        const q = posOf(k)
        const rem = radius - detHypot(q.x - p0.x, q.y - p0.y)
        if (rem > roadRadius[k]) roadRadius[k] = rem
      }
    }
  }

  const dirs = [
    [-1, 0, 10], [1, 0, 10], [0, -1, 10], [0, 1, 10],
    [-1, -1, 14], [1, -1, 14], [-1, 1, 14], [1, 1, 14],
  ] as const

  const parent = new Int32Array(total)
  const cost = new Int32Array(total)
  const firstStepDir = new Map<string, number>()

  function bfsFrom(goal: Pos, targets: readonly {pos: Pos; width: number; key?: string}[]) {
    cost.fill(0x3fffffff)
    parent.fill(-1)
    const gIdx = cellOf(goal)
    cost[gIdx] = 0
    // Simple bucketed / ring queue (weights 10 and 14 on <= 30k cells runs in <0.5ms)
    const queue: number[] = [gIdx]
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head]
      const cu = cost[u]
      const ur = Math.floor(u / cols), uc = u % cols
      for (const [dc, dr, w] of dirs) {
        const nr = ur + dr, nc = uc + dc
        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue
        const v = nr * cols + nc
        if (!pass[v]) continue
        const nextCost = cu + w
        if (nextCost < cost[v]) {
          cost[v] = nextCost
          parent[v] = u
          queue.push(v)
        }
      }
    }
    for (const t of targets) {
      let cur = cellOf(t.pos)
      if (cost[cur] >= 0x3fffffff) {
        // Disconnected island plateau: protect direct local approach toward goal
        stampRoad(cur, t.width)
        continue
      }
      let lookahead = cur
      for (let step = 0; step < 5 && parent[lookahead] >= 0; step++) {
        lookahead = parent[lookahead]
      }
      if (t.key && lookahead !== cur) {
        const lp = posOf(lookahead)
        firstStepDir.set(t.key, detAtan2(lp.y - t.pos.y, lp.x - t.pos.x))
      }
      let guard = 0
      while (cur >= 0 && guard++ < total) {
        stampRoad(cur, t.width)
        if (cur === gIdx) break
        cur = parent[cur]
      }
    }
  }

  const center = {x: width / 2, y: height / 2}
  bfsFrom(center, [
    ...hubs.map((pos, i) => ({pos, width: 118, key: `hub:${i}:${pos.x},${pos.y}`})),
    ...anchors.map(pos => ({pos, width: 98})),
  ])
  // Also connect each main base directly to its nearest natural expansion anchor
  for (const h of hubs) {
    const nearExp = anchors
      .filter(a => distSq(a, h) > 360 ** 2 && distSq(a, h) < 2600 ** 2)
      .sort((a, b) => distSq(a, h) - distSq(b, h))[0]
    if (nearExp) bfsFrom(nearExp, [{pos: h, width: 106}])
  }

  return {
    onRoad(p: Pos, extraPad = 0): boolean {
      const c = Math.max(0, Math.min(cols - 1, Math.floor(p.x / ROW_STEP)))
      const r = Math.max(0, Math.min(rows - 1, Math.floor(p.y / ROW_STEP)))
      return roadRadius[r * cols + c] > extraPad
    },
    exitDir(from: Pos, fallbackTo: Pos): number {
      for (let i = 0; i < hubs.length; i++) {
        if (hubs[i].x === from.x && hubs[i].y === from.y) {
          const found = firstStepDir.get(`hub:${i}:${from.x},${from.y}`)
          if (found !== undefined) return found
        }
      }
      return detAtan2(fallbackTo.y - from.y, fallbackTo.x - from.x)
    },
  }
}

/**
 * Plant Warcraft III melee-density alien xeno-forests (`XT-01..XT-03`) on
 * StarCraft maps following the 8 empirical rules from 481 WC3 ladder maps
 * plus Subtractive Courtyard Guarantee (做法甲):
 *  1. 24x48 brick-wall staggered lattice (center-symmetric).
 *  2. 25%-33% walkable dry-land coverage scaled by player count.
 *  3. 240° C-shaped main-base courtyard + protected 200-supply yard + 126 close tongue.
 *  4. 270° deep U-shaped expansion pockets behind every expansion deposit.
 *  5. 180° semi-circular creep camp alcoves + ~146-unit tavern/shop kiting pillars.
 *  6. Dual-layer cliff-top + cliff-foot rim bands + ramp-shoulder pinches.
 *  7. Flatland dividing peninsulas & 3-tier forest islands (micro / medium / large).
 *  8. Thick 4-7 row map-border frame, 1-2 row breakable thin partitions between
 *     adjacent pockets, and natural scalloped outer rims.
 */
export function plantWarcraftForest(ctx: ForestPlanContext): number {
  const {map, resources, camps, services, starts, occupied, openingMines, heroGame} = ctx
  let {nextId} = ctx
  const {width, height} = mapSize(map)
  const midX = width / 2, midY = height / 2
  const middle = {x: midX, y: midY}
  const layout = mapLayout(map)
  const region = hasRelief(map) ? stormRegion(map) : undefined
  const treeRole: MapResource['role'] = heroGame ? 'secondary' : 'none'

  const nonTreeResources = resources.filter(r => r.appearance !== 'tree')
  const deposits = nonTreeResources.filter(r => r.shape === 'deposit')
  const minerals = nonTreeResources.filter(r => r.appearance === 'mineral')
  const openingSet = new Set(openingMines.filter((m): m is MapResource => Boolean(m)))
  const expansionDeposits = deposits.filter(d => !openingSet.has(d) && !starts.some(s => distSq(s, d) <= 380 ** 2))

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

  const roads = buildRoadMask(
    width,
    height,
    walkableAt,
    [...expansionDeposits, ...services, ...camps.map(c => c.position)],
    starts,
  )

  // Precompute ramp centres for Rule 6 ramp-shoulder pinches & ramp mouth safety
  const rampPoints: Pos[] = []
  if (region) {
    for (let y = 24; y < height; y += 32) {
      for (let x = 24; x < width; x += 32) {
        if (region.fieldAt(x, y).ramp) rampPoints.push({x, y})
      }
    }
  }

  // Precompute base orientations & protected mining lanes
  const baseInfos = starts.map(home => {
    const occIdx = occupied.findIndex(o => distSq(o, home) <= 4)
    const mine = (occIdx >= 0 ? openingMines[occIdx] : undefined) ??
      deposits.filter(d => distSq(d, home) <= 420 ** 2).sort((a, b) => distSq(a, home) - distSq(b, home))[0]
    const frontAngle = roads.exitDir(home, middle)
    const toMidAngle = detAtan2(midY - home.y, midX - home.x)
    const mineAngle = mine ? detAtan2(mine.y - home.y, mine.x - home.x) : wrapAngle(frontAngle + Math.PI)
    const patches = minerals.filter(m => distSq(m, home) <= 520 ** 2)
    return {home, mine, frontAngle, toMidAngle, mineAngle, patches}
  })

  // Precompute expansion Town Hall landing pads & 90° open mouth directions
  const expInfos = expansionDeposits.map(dep => {
    const openAngle = detAtan2(midY - dep.y, midX - dep.x)
    let pad: Pos = {x: Math.round(dep.x + 290 * detCos(openAngle)), y: Math.round(dep.y + 290 * detSin(openAngle))}
    for (let step = 0; step < 24; step++) {
      const a = openAngle + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 12)
      const cand = {x: Math.round(dep.x + 290 * detCos(a)), y: Math.round(dep.y + 290 * detSin(a))}
      if (walkableAt(cand.x, cand.y, 92) && (!region || region.buildable(cand, 92))) {
        pad = cand
        break
      }
    }
    const mouthAngle = detAtan2(pad.y - dep.y, pad.x - dep.x)
    return {dep, pad, mouthAngle}
  })

  const planted: Pos[] = []
  const plantedKeys = new Set<string>()
  const keyOf = (p: Pos) => `${p.x},${p.y}`

  function conflictsWithEntities(p: Pos, minResGap = 54, minStartDist = 124): boolean {
    if (starts.some(s => distSq(p, s) < minStartDist ** 2)) return true
    if (layout.bays.some(b => distSq(p, b) < 116 ** 2)) return true
    if (services.some(s => distSq(p, s) < 118 ** 2)) return true
    if (camps.some(c => c.units.some(u => distSq(p, u) < 76 ** 2))) return true
    if (rampPoints.some(rp => distSq(p, rp) < 108 ** 2)) return true
    for (const r of nonTreeResources) {
      const gap = r.shape === 'deposit' ? Math.max(minResGap, 66) : minResGap
      if (distSq(p, r) < (TREE_RADIUS + r.radius + gap) ** 2) return true
    }
    for (const t of planted) {
      if (distSq(p, t) < (TREE_RADIUS * 2 + 12) ** 2) return true
    }
    return false
  }

  function inProtectedCourtyard(p: Pos): boolean {
    if (roads.onRoad(p, 0)) return true
    for (const b of baseInfos) {
      const d = detHypot(p.x - b.home.x, p.y - b.home.y)
      // Core building yard around the Town Hall (256 radius)
      if (d < 256) return true
      // Forward 200-supply production & addon plaza (both true road exit & direct center bearing)
      const dfRoad = Math.abs(wrapAngle(detAtan2(p.y - b.home.y, p.x - b.home.x) - b.frontAngle))
      const dfMid = Math.abs(wrapAngle(detAtan2(p.y - b.home.y, p.x - b.home.x) - b.toMidAngle))
      if (d < 420 && (dfRoad < Math.PI * 0.40 || dfMid < Math.PI * 0.34)) return true
      // Mining lanes to opening deposit & mineral patches
      if (b.mine && segDistSq(p, b.home, b.mine) < 82 ** 2) return true
      for (const m of b.patches) {
        if (segDistSq(p, b.home, m) < 58 ** 2) return true
      }
    }
    for (const e of expInfos) {
      if (distSq(p, e.pad) < 136 ** 2) return true
      if (segDistSq(p, e.dep, e.pad) < 88 ** 2) return true
    }
    return false
  }

  function emitTree(p: Pos): boolean {
    const k = keyOf(p)
    if (plantedKeys.has(k)) return false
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

  // Step A (Rule 3 tactical tongue): guarantee 2-3 close trees at R=125..168 on
  // the rear flank of every start (clear of r=100 hall >=124, inside Aeat <=130!).
  for (const b of baseInfos) {
    let count = 0
    // Place on the flank between rear and side (away from front yard AND clear of mine lane)
    const baseTongueAngle = wrapAngle(b.mineAngle + (b.home.x < midX ? 1 : -1) * (Math.PI * 0.42))
    for (const ring of [126, 152, 178]) {
      for (let i = 0; i < 36 && count < 3; i++) {
        const a = baseTongueAngle + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 18)
        const dfFront = Math.abs(wrapAngle(a - b.frontAngle))
        const dfMid = Math.abs(wrapAngle(a - b.toMidAngle))
        if (dfFront < Math.PI * 0.45 || dfMid < Math.PI * 0.40) continue
        const p = {
          x: symRound(b.home.x + ring * detCos(a), midX),
          y: symRound(b.home.y + ring * detSin(a), midY),
        }
        if (!buildableTreeAt(p, 40)) continue
        if (b.mine && segDistSq(p, b.home, b.mine) < 68 ** 2) continue
        if (b.patches.some(m => segDistSq(p, b.home, m) < 52 ** 2)) continue
        if (conflictsWithEntities(p, 52, 125)) continue
        emitTree(p)
        count++
        if (ring === 126 && count >= 2) break
      }
    }
  }

  // Step B (Rule 5 service kiting pillars): 2-4 symmetric small pillars at ~146 units around Taverns/Shops
  for (const svc of services) {
    let count = 0
    const baseA = detAtan2(svc.y - midY, svc.x - midX)
    for (const pillarIdx of [0, 1, 2]) {
      const centerA = baseA + (pillarIdx - 1) * (Math.PI * 0.58)
      for (const [dr, da] of [[146, 0], [146, 0.28], [182, 0.14]] as const) {
        if (count >= 8) break
        const p = {
          x: symRound(svc.x + dr * detCos(centerA + da), midX),
          y: symRound(svc.y + dr * detSin(centerA + da), midY),
        }
        if (!buildableTreeAt(p) || roads.onRoad(p, -18) || conflictsWithEntities(p, 54, 126)) continue
        emitTree(p)
        count++
      }
    }
  }

  // Step C: Enumerate the 24x48 staggered brick lattice (Rule 1), grouped in
  // center-symmetric pairs so symmetric maps receive strictly symmetric forests.
  type Candidate = {pts: Pos[]; score: number; border: boolean}
  const candidates: Candidate[] = []
  const visitedLattice = new Set<string>()
  let dryLandSlots = 0

  const edgeProximity = (p: Pos): number => {
    const borderDist = Math.min(p.x, p.y, width - p.x, height - p.y)
    let edgeDist = borderDist
    if (region || map === 'coastal' || layout.rocks.length) {
      for (const r of [48, 96, 144, 192]) {
        let hit = false
        for (let k = 0; k < 8; k++) {
          const a = k * (Math.PI / 4)
          if (!walkableAt(p.x + r * detCos(a), p.y + r * detSin(a), 14)) {
            hit = true
            break
          }
        }
        if (hit) {
          edgeDist = Math.min(edgeDist, r)
          break
        }
      }
    }
    return edgeDist
  }

  // Seed symmetric flatland island centres (Rule 7) on medium/large areas
  const islandSeeds: {p: Pos; radius: number; weight: number}[] = []
  const span = Math.min(width, height)
  const seedRings = span >= 5600
    ? [[0.23, 210, 48], [0.36, 145, 42], [0.14, 96, 36]]
    : span >= 3400
      ? [[0.26, 150, 44], [0.16, 92, 36]]
      : [[0.28, 108, 38]]
  for (const [frac, rad, wt] of seedRings) {
    for (let k = 0; k < 6; k++) {
      const a = k * (Math.PI / 3) + 0.37
      const sx = symRound(midX + width * frac * detCos(a), midX)
      const sy = symRound(midY + height * frac * detSin(a), midY)
      const sp = {x: sx, y: sy}
      const mp = {x: width - sx, y: height - sy}
      for (const cand of [sp, mp]) {
        if (!roads.onRoad(cand, 44) && walkableAt(cand.x, cand.y, 48)) {
          islandSeeds.push({p: cand, radius: rad, weight: wt})
        }
      }
    }
  }

  function scorePoint(p: Pos): number {
    if (!buildableTreeAt(p) || inProtectedCourtyard(p) || conflictsWithEntities(p)) return -1
    let score = 0
    const edgeDist = edgeProximity(p)
    const borderDist = Math.min(p.x, p.y, width - p.x, height - p.y)

    // Rule 8a: Outer map frame (4-6 rows thick)
    if (borderDist <= 264) {
      score = Math.max(score, 82 - borderDist * 0.1)
    }

    // Rule 6: Cliff-top + cliff-foot dual-layer forest bands + ramp-shoulder pinches
    if (edgeDist <= 204) {
      score = Math.max(score, 76 - edgeDist * 0.12)
    }
    for (const rp of rampPoints) {
      const dr = detHypot(p.x - rp.x, p.y - rp.y)
      if (dr >= 112 && dr <= 216) {
        score = Math.max(score, 88 - (dr - 112) * 0.15)
      }
    }

    // Rule 3: Main-base 240° C-shaped enclosure
    let nearMainPocket = false
    for (const b of baseInfos) {
      const d = detHypot(p.x - b.home.x, p.y - b.home.y)
      if (d < 256 || d > 576) continue
      const ang = detAtan2(p.y - b.home.y, p.x - b.home.x)
      const dfFront = Math.abs(wrapAngle(ang - b.frontAngle))
      if (dfFront >= Math.PI * 0.42) {
        nearMainPocket = true
        // Behind the mine (R=350..560) and along the flanks (R=260..520)
        const ideal = Math.abs(wrapAngle(ang - b.mineAngle)) < Math.PI * 0.35 ? 430 : 350
        score = Math.max(score, 96 - Math.abs(d - ideal) * 0.08)
      }
    }

    // Rule 4: Expansion 270° deep U-shaped forest bay
    let nearExpPocket = false
    for (const e of expInfos) {
      const d = detHypot(p.x - e.dep.x, p.y - e.dep.y)
      if (d < 112 || d > 420) continue
      const ang = detAtan2(p.y - e.dep.y, p.x - e.dep.x)
      if (Math.abs(wrapAngle(ang - e.mouthAngle)) >= Math.PI * 0.27) {
        nearExpPocket = true
        score = Math.max(score, 94 - Math.abs(d - 230) * 0.08)
      }
    }

    // Rule 8b: Thin 1-2 row breakable partition between adjacent main & natural pockets
    if (nearMainPocket && nearExpPocket) {
      // Keep the saddle ridge thin (1-2 rows) by trimming off-center rows in the overlap band
      const mainD = Math.min(...baseInfos.map(b => detHypot(p.x - b.home.x, p.y - b.home.y)))
      const expD = Math.min(...expInfos.map(e => detHypot(p.x - e.dep.x, p.y - e.dep.y)))
      if (Math.abs(mainD - expD - 110) > 54) return -1
      score = Math.max(score, 91)
    }

    // Rule 5: Creep camp 180° semi-circular alcove
    for (const c of camps) {
      const d = detHypot(p.x - c.position.x, p.y - c.position.y)
      if (d < 92 || d > 276) continue
      const openA = detAtan2(midY - c.position.y, midX - c.position.x)
      const ang = detAtan2(p.y - c.position.y, p.x - c.position.x)
      if (Math.abs(wrapAngle(ang - openA)) >= Math.PI * 0.5) {
        score = Math.max(score, 89 - Math.abs(d - 168) * 0.1)
      }
    }

    // Rule 7: Open flatland dividing peninsulas & 3-tier islands
    for (const isl of islandSeeds) {
      const d = detHypot(p.x - isl.p.x, p.y - isl.p.y)
      if (d <= isl.radius) {
        score = Math.max(score, isl.weight + (1 - d / isl.radius) * 18)
      }
    }

    return score > 0 ? score : -1
  }

  const maxJy = Math.floor((midY - 44) / ROW_STEP)
  for (let jy = -maxJy; jy <= maxJy; jy++) {
    const y = symRound(midY + jy * ROW_STEP, midY)
    const odd = (Math.abs(jy) & 1) === 1
    const maxJx = odd ? Math.floor((midX - 44) / ROW_STEP - 0.5) : Math.floor((midX - 44) / ROW_STEP)
    const minJx = odd ? -maxJx - 1 : -maxJx
    for (let jx = minJx; jx <= maxJx; jx++) {
      const x = symRound(midX + (odd ? jx + 0.5 : jx) * ROW_STEP, midX)
      const p = {x, y}
      if (walkableAt(x, y, 16)) dryLandSlots++
      const k = keyOf(p)
      if (visitedLattice.has(k)) continue
      const mp = {x: width - x, y: height - y}
      const mk = keyOf(mp)
      visitedLattice.add(k)
      visitedLattice.add(mk)

      const s1 = scorePoint(p)
      if (k === mk) {
        if (s1 > 0) candidates.push({pts: [p], score: s1, border: Math.min(x, y, width - x, height - y) <= 120})
        continue
      }
      const s2 = scorePoint(mp)
      if (s1 > 0 && s2 > 0) {
        const border = Math.min(x, y, width - x, height - y) <= 120
        candidates.push({pts: [p, mp], score: (s1 + s2) * 0.5, border})
      } else if (s1 > 0) {
        candidates.push({pts: [p], score: s1 - 6, border: Math.min(x, y, width - x, height - y) <= 120})
      } else if (s2 > 0) {
        candidates.push({pts: [mp], score: s2 - 6, border: Math.min(mp.x, mp.y, width - mp.x, height - mp.y) <= 120})
      }
    }
  }

  // Rule 2: Target 25%-33% of walkable dry-land lattice slots by player count
  const nPlayers = Math.max(2, starts.length)
  const coverageRatio = nPlayers <= 2 ? 0.31 : nPlayers <= 4 ? 0.284 : 0.256
  const targetTotal = Math.min(4000, Math.max(72, Math.round(dryLandSlots * coverageRatio)))

  candidates.sort((a, b) => b.score - a.score)

  const selectedGroups: Candidate[] = []
  let budgeted = planted.length
  for (const group of candidates) {
    if (budgeted + group.pts.length > targetTotal + 16) continue
    if (group.pts.some(pt => plantedKeys.has(keyOf(pt)))) continue
    selectedGroups.push(group)
    budgeted += group.pts.length
    if (budgeted >= targetTotal) break
  }

  // Rule 8c: Natural 1-cell jagged rim scallops for Wisp / Shadowmeld nooks
  // Count brick-lattice neighbours among selected groups; trim ~16% of outer 1-2 neighbour fringe tips
  const tentativeSet = new Set<string>(plantedKeys)
  for (const g of selectedGroups) for (const pt of g.pts) tentativeSet.add(keyOf(pt))

  const countBrickNeighbors = (p: Pos): number => {
    let n = 0
    for (const [dx, dy] of [[-48, 0], [48, 0], [-24, -48], [24, -48], [-24, 48], [24, 48]] as const) {
      if (tentativeSet.has(`${p.x + dx},${p.y + dy}`)) n++
    }
    return n
  }

  for (const g of selectedGroups) {
    if (!g.border) {
      const p0 = g.pts[0]
      const nb = countBrickNeighbors(p0)
      if ((nb === 1 || nb === 2) && (spatialHash(Math.min(p0.x, width - p0.x), Math.min(p0.y, height - p0.y)) % 6 === 0)) {
        continue
      }
    }
    for (const pt of g.pts) emitTree(pt)
  }

  return nextId
}
