import {coastalWalkable, hasRelief, mapLayout, mapSize, stormRegion, type MapId, type MatchRules, type Pos} from '../shared.ts'
import type {CampState, CrosscraftMapSource, MapResource} from '../../units/crosscraft-map-types.ts'
import {detAtan2, detCos, detHypot, detSin} from '../../units/det-math.ts'
import {spawnStarcraftResourcesOnWarcraftMap} from './starcraft-cluster.ts'
import {plantWarcraftForest} from './warcraft-forest.ts'

type Neutral = CrosscraftMapSource['neutrals'][number]
type Camp = {tier: CampState['tier'], position: Pos, units: Neutral[]}
type Plan = {
  source: CrosscraftMapSource['source']
  resources: MapResource[]
  camps: Camp[]
  services: Neutral[]
}

const distanceSq = (p: Pos, q: Pos) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2
const near = (p: Pos, group: readonly Pos[], r: number) => group.some(q => distanceSq(p, q) <= r * r)

function symRound(value: number, half: number): number {
  if (value < half) return Math.round(value)
  if (value > half) return Math.round(half * 2) - Math.round(half * 2 - value)
  return Math.round(half)
}

const center = (group: readonly Pos[], halfX?: number, halfY?: number) => {
  const mx = group.reduce((n, p) => n + p.x, 0) / group.length
  const my = group.reduce((n, p) => n + p.y, 0) / group.length
  return {
    x: halfX !== undefined ? symRound(mx, halfX) : Math.round(mx),
    y: halfY !== undefined ? symRound(my, halfY) : Math.round(my),
  }
}

/** A mineral arc may bend, so relate patches by adjacent distances rather
 * than the distance to the first patch. Never group a whole forest this way. */
function mineralLines(patches: readonly Pos[], reach: number) {
  const pending = new Set(patches)
  const lines: Pos[][] = []
  for (const first of patches) {
    if (!pending.delete(first)) continue
    const group = [first]
    for (const point of group) {
      for (const next of pending) {
        if (distanceSq(point, next) > reach ** 2) continue
        group.push(next)
        pending.delete(next)
      }
    }
    lines.push(group)
  }
  return lines
}

/**
 * Rule-native resource planning across StarCraft and Warcraft maps:
 * - StarCraft rules on Warcraft maps: cancel Gold Mines, keep authored trees as
 *   decorative/tactical obstacles (`role: 'none'`, 0 yield), and spawn standard
 *   StarCraft Crystal Mineral arcs + Vespene Geysers around every base & expansion.
 * - Warcraft rules on StarCraft maps: cancel authored Crystal Minerals & Geysers,
 *   spawn Gold Mines at Warcraft distance (~290) plus 8-rule alien xeno-forests.
 * - Same-rule native maps retain their authored resources (with SC maps planting
 *   tactical `role: 'none'` xeno-forests under SC rules only when Night Elf plays).
 */
export function crosscraftMapPlan(
  map: MapId,
  rules: MatchRules,
  occupiedStarts?: readonly (Pos & {team?: number})[],
  options?: {hasNightElf?: boolean},
): Plan {
  const layout = mapLayout(map)
  const starts = layout.starts.length ? layout.starts : layout.homes
  const occupied = occupiedStarts ?? starts
  const region = hasRelief(map) ? stormRegion(map) : undefined
  const data = region?.crosscraft
  const native = data?.source === 'warcraft'
  const heroGame = rules === 'warcraft'
  const plantTrees = !native && (heroGame || (options?.hasNightElf ?? true))
  const {width, height} = mapSize(map)
  const halfX = width / 2, halfY = height / 2
  const mapMiddle = {x: Math.round(halfX), y: Math.round(halfY)}
  const plan: Plan = {source: native ? 'warcraft' : 'starcraft', resources: [], camps: [], services: []}
  const {resources, services, camps} = plan
  const deposits: MapResource[] = []
  let nextId = 1

  function addResource(
    p: Pos,
    appearance: MapResource['appearance'],
    capacity: number,
    radius: number,
    extra?: {converted?: boolean; tightSite?: boolean; treeStyle?: 'xeno' | 'classic'},
  ): MapResource {
    const deposit = appearance === 'goldMine' || appearance === 'geyser'
    const role: MapResource['role'] = appearance === 'tree'
      ? (heroGame ? 'secondary' : 'none')
      : deposit
        ? (heroGame ? 'primary' : 'secondary')
        : 'primary'
    const resource: MapResource = {
      id: nextId++,
      x: p.x,
      y: p.y,
      role,
      shape: deposit ? 'deposit' : 'scatter',
      appearance,
      capacity,
      radius,
      ...(extra?.treeStyle ? {treeStyle: extra.treeStyle} : {}),
      ...(extra?.converted ? {converted: true} : {}),
      ...(extra?.tightSite ? {tightSite: true} : {}),
    }
    resources.push(resource)
    if (deposit) deposits.push(resource)
    return resource
  }

  const mapRocks = region?.vents.length
    ? layout.rocks.filter(rk => !region.vents.some(v => distanceSq(v, rk) < 16 ** 2))
    : layout.rocks

  function walkable(p: Pos, radius: number): boolean {
    if (p.x < radius || p.y < radius || p.x > width - radius || p.y > height - radius) return false
    if (region && !region.walkable(p, radius)) return false
    if (map === 'coastal' && !coastalWalkable(p, radius)) return false
    return !mapRocks.some(q => distanceSq(p, q) < (radius + q.r) ** 2)
  }

  function buildable(p: Pos, radius: number): boolean {
    if (!walkable(p, radius)) return false
    return !region || region.buildable(p, radius)
  }

  function available(p: Pos, radius: number, minStartGap = 108): boolean {
    if (!walkable(p, radius)) return false
    if (near(p, starts, radius + minStartGap) || near(p, services, radius + 60)) return false
    if (resources.some(q => distanceSq(p, q) < (radius + q.radius + 8) ** 2)) return false
    return !camps.some(c => near(p, c.units, radius + 25))
  }

  function site(p: Pos, radius: number, ring: number, limit: number, avoid?: (q: Pos) => boolean) {
    const centered = distanceSq(p, mapMiddle) <= 4
    for (let r = ring; r <= limit; r += 32) {
      for (let n = 0; n < 16; n++) {
        const angle = centered
          ? Math.floor(n / 2) * Math.PI / 8 + (n % 2 ? Math.PI : 0)
          : (p.x < halfX ? Math.PI : 0) + n * Math.PI / 8
        const q = {
          x: symRound(p.x + r * detCos(angle), halfX),
          y: symRound(p.y + r * detSin(angle), halfY),
        }
        if (!avoid?.(q) && available(q, radius) && (radius < 40 || buildable(q, radius))) return q
      }
    }
  }

  function sameTerrace(a: Pos, b: Pos): boolean {
    return !region || Math.abs(region.heightAt(a.x, a.y) - region.heightAt(b.x, b.y)) <= 12
  }

  /** Check whether at least one legal Town Hall pad exists outside the 272 ring. */
  function hasHallLandingOutsideRing(depositPos: Pos, ringMin = 276, ringMax = 334): boolean {
    const toMid = detAtan2(halfY - depositPos.y, halfX - depositPos.x)
    for (let r = ringMin; r <= ringMax; r += 14) {
      for (let k = 0; k < 24; k++) {
        const a = toMid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12)
        const pad = {x: Math.round(depositPos.x + r * detCos(a)), y: Math.round(depositPos.y + r * detSin(a))}
        if (!buildable(pad, 84) || !sameTerrace(pad, depositPos)) continue
        if (resources.some(res => res.appearance === 'tree' && !res.tightSite && distanceSq(pad, res) < 192 ** 2)) continue
        return true
      }
    }
    return false
  }

  const opening = new Set<MapResource>()
  const openingMines: MapResource[] = []
  const mineStock = heroGame ? 12500 : 2250

  if (native && heroGame) {
    // 1) Warcraft map under Warcraft rules: keep authored trees & gold mines
    const nativeTrees: MapResource[] = []
    for (const tree of data.trees) nativeTrees.push(addResource(tree, 'tree', tree.capacity, tree.radius))
    for (const mine of data.goldMines) addResource(mine, 'goldMine', mine.capacity, 44)

    // Preserve 100% of authored WC3 trees while tagging pocket-rim trunks on the ~5%
    // narrow authored WC3 starts/expansions whose sole landing pad sits at 128..191.
    for (const s of starts) {
      for (const t of nativeTrees) {
        if (distanceSq(s, t) < 192 ** 2) t.tightSite = true
      }
    }
    for (const mine of deposits) {
      if (starts.some(s => distanceSq(s, mine) <= 380 ** 2)) continue
      if (hasHallLandingOutsideRing(mine)) continue
      const toMid = detAtan2(halfY - mine.y, halfX - mine.x)
      let bestPad: Pos | undefined
      let bestMinTreeSq = 0
      for (let r = 276; r <= 334; r += 14) {
        for (let k = 0; k < 24; k++) {
          const a = toMid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12)
          const pad = {x: Math.round(mine.x + r * detCos(a)), y: Math.round(mine.y + r * detSin(a))}
          if (!buildable(pad, 84) || !sameTerrace(pad, mine)) continue
          let minSq = Infinity
          for (const t of nativeTrees) {
            const dSq = distanceSq(pad, t)
            if (dSq < minSq) minSq = dSq
          }
          // Skip intentionally tree-sealed secret mines (e.g. Adrenaline d=69 < 126)
          if (minSq >= 126 ** 2 && minSq > bestMinTreeSq) {
            bestMinTreeSq = minSq
            bestPad = pad
          }
        }
      }
      if (bestPad) {
        for (const t of nativeTrees) {
          if (distanceSq(bestPad, t) < 192 ** 2) t.tightSite = true
        }
      }
    }

    const startsByChoice = occupied.map((home, index) => ({
      home,
      index,
      candidates: deposits.filter(d => distanceSq(d, home) <= 336 ** 2)
        .sort((a, b) => distanceSq(a, home) - distanceSq(b, home)),
    })).sort((a, b) => a.candidates.length - b.candidates.length)

    for (const {home, index, candidates} of startsByChoice) {
      let mine = candidates.find(d => !opening.has(d))
      if (!mine) {
        const q = site(home, 44, 288, 336)
        if (!q) throw Error('出生点附近没有满足通行要求的矿洞位置')
        mine = addResource(q, 'goldMine', mineStock, 44, {converted: true})
      }
      mine.openingFor = occupiedStarts?.[index]?.team ?? index
      opening.add(mine)
      openingMines[index] = mine
    }
  } else if (native && !heroGame) {
    // 2) Warcraft map under StarCraft rules:
    //    Cancel Gold Mines, spawn true StarCraft 2-row staggered 8-mineral crescents
    //    bookended by ±76° outer-wing Vespene Geysers (~368), locate true open road
    //    mouths for all outer/island expansions, and carve pocket-rim blockers while
    //    retaining ~97-99% of authored WC3 forests as `role: 'none'` sight obstacles.
    nextId = spawnStarcraftResourcesOnWarcraftMap({
      map,
      data,
      starts,
      occupied,
      resources,
      deposits,
      opening,
      openingMines,
      nextId,
    })
  } else if (!native && heroGame) {
    // 3) StarCraft map under Warcraft rules:
    //    Cancel authored SC Crystal Minerals & Geysers, spawn Gold Mines at
    //    Warcraft distance (~290) around all starts & expansions, then plant xeno-forests.
    const original = map === 'local' || map === 'ashes'
    const authoredClusters = mineralLines(layout.ores, original ? 224 : 140)
      .map(group => ({group, mid: center(group, halfX, halfY)}))

    function placeWarcraftGoldMineNearStart(home: Pos): MapResource {
      const localOres = layout.ores.filter(o => distanceSq(o, home) <= 680 ** 2)
      const localVents = (region?.vents ?? []).filter(v => distanceSq(v, home) <= 680 ** 2)
      const anchorGroup = localOres.length ? localOres : localVents
      const targetPoint = anchorGroup.length ? center(anchorGroup, halfX, halfY) : undefined
      const preferredAngle = targetPoint
        ? detAtan2(targetPoint.y - home.y, targetPoint.x - home.x)
        : detAtan2(home.y - halfY, home.x - halfX)

      for (const strictRadius of [52, 44]) {
        for (const ring of [290, 304, 278, 318, 332]) {
          for (let step = 0; step <= 36; step++) {
            const a = preferredAngle + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 18)
            const q = {
              x: symRound(home.x + ring * detCos(a), halfX),
              y: symRound(home.y + ring * detSin(a), halfY),
            }
            if (!(strictRadius >= 50 ? buildable(q, strictRadius) : walkable(q, 44))) continue
            if (!sameTerrace(q, home)) continue
            if (starts.some(s => distanceSq(q, s) < 274 ** 2)) continue
            if (deposits.some(d => distanceSq(q, d) < 180 ** 2)) continue
            return addResource(q, 'goldMine', mineStock, 44, {converted: true})
          }
        }
      }
      // Micro-island fallback closer than 272
      for (const ring of [248, 220, 196]) {
        for (let step = 0; step < 24; step++) {
          const a = preferredAngle + step * (Math.PI / 12)
          const q = {x: symRound(home.x + ring * detCos(a), halfX), y: symRound(home.y + ring * detSin(a), halfY)}
          if (walkable(q, 44) && !deposits.some(d => distanceSq(q, d) < 140 ** 2)) {
            return addResource(q, 'goldMine', mineStock, 44, {converted: true, tightSite: true})
          }
        }
      }
      throw Error('出生点附近没有满足通行要求的金矿位置')
    }

    for (const [index, home] of occupied.entries()) {
      const mine = placeWarcraftGoldMineNearStart(home)
      mine.openingFor = occupiedStarts?.[index]?.team ?? index
      opening.add(mine)
      openingMines[index] = mine
    }
    for (const emptyStart of starts) {
      if (near(emptyStart, occupied, 120)) continue
      placeWarcraftGoldMineNearStart(emptyStart)
    }

    // Spawn expansion Gold Mines for every non-start mineral cluster and SC1 expansion geyser pocket
    const startClear = original ? 680 : 340
    const depositClear = original ? 360 : 260
    const placeExpansionGoldMine = (mid: Pos, groupLen: number) => {
      if (near(mid, starts, startClear) || near(mid, deposits, depositClear)) return

      // Fairness invariant: opposing center clusters straddling the midpoint merge to exact mapMiddle
      if (groupLen >= 4 && distanceSq(mid, mapMiddle) <= 64 ** 2) {
        if (!near(mapMiddle, deposits, 140) && buildable(mapMiddle, 44)) {
          addResource(mapMiddle, 'goldMine', mineStock, 44, {converted: true})
          return
        }
      }

      if (buildable(mid, 48) && !near(mid, starts, 276) && hasHallLandingOutsideRing(mid)) {
        addResource(mid, 'goldMine', mineStock, 44, {converted: true})
        return
      }

      let placed: Pos | undefined
      let tight = false
      const awayFromMid = detAtan2(mid.y - halfY, mid.x - halfX)
      for (const r of [0, 36, 72, 108, 144, 180]) {
        const steps = r === 0 ? 1 : 16
        for (let k = 0; k < steps && !placed; k++) {
          const a = awayFromMid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8)
          const q = r === 0 ? mid : {x: symRound(mid.x + r * detCos(a), halfX), y: symRound(mid.y + r * detSin(a), halfY)}
          if (!buildable(q, 44) || near(q, starts, 276) || near(q, deposits, 220)) continue
          if (hasHallLandingOutsideRing(q)) placed = q
        }
        if (placed) break
      }
      if (!placed) {
        for (const r of [0, 36, 72, 108]) {
          const steps = r === 0 ? 1 : 16
          for (let k = 0; k < steps && !placed; k++) {
            const a = awayFromMid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8)
            const q = r === 0 ? mid : {x: symRound(mid.x + r * detCos(a), halfX), y: symRound(mid.y + r * detSin(a), halfY)}
            if (!walkable(q, 44) || near(q, starts, 276) || near(q, deposits, 180)) continue
            if (hasHallLandingOutsideRing(q, 206, 276)) {
              placed = q
              tight = true
            }
          }
          if (placed) break
        }
      }
      if (!placed && walkable(mid, 44) && !near(mid, deposits, 180)) {
        placed = mid
        tight = true
      }
      if (placed) addResource(placed, 'goldMine', mineStock, 44, {converted: true, tightSite: tight})
    }

    for (const {group, mid} of authoredClusters) {
      if (group.length < 3) continue
      placeExpansionGoldMine(mid, group.length)
    }
    for (const vent of region?.vents ?? []) {
      placeExpansionGoldMine(vent, 3)
    }
  } else {
    // 4) StarCraft map under StarCraft rules: keep authored minerals & geysers
    for (const point of layout.ores) addResource(point, 'mineral', 1800, 20)
    for (const point of region?.vents ?? []) addResource(point, 'geyser', 2250, 44)

    const noVents = !deposits.length
    const startsByChoice = occupied.map((home, index) => ({
      home,
      index,
      candidates: deposits.filter(d => distanceSq(d, home) <= 704 ** 2)
        .sort((a, b) => distanceSq(a, home) - distanceSq(b, home)),
    })).sort((a, b) => a.candidates.length - b.candidates.length)

    for (const {home, index, candidates} of startsByChoice) {
      let mine = candidates.find(d => !opening.has(d))
      if (!mine) {
        const q = site(home, 44, 288, 540, p => distanceSq(p, home) < 276 ** 2)
        if (!q) throw Error('出生点附近没有满足通行要求的矿洞位置')
        mine = addResource(q, 'geyser', 2250, 44, {converted: true})
      }
      mine.openingFor = occupiedStarts?.[index]?.team ?? index
      opening.add(mine)
      openingMines[index] = mine
    }

    if (noVents) {
      const original = map === 'local' || map === 'ashes'
      const groups = mineralLines(layout.ores, original ? 224 : 132)
      for (const group of groups) {
        const mid = center(group, halfX, halfY)
        if (group.length < (original ? 6 : 3) || near(mid, occupied, 320) || near(mid, deposits, 340)) continue
        const q = site(mid, 44, 128, 288, p => starts.some(s => distanceSq(p, s) < 276 ** 2))
        if (q) addResource(q, 'geyser', 2250, 44, {converted: true})
      }
    }
  }

  function finish() {
    if (plantTrees) {
      nextId = plantWarcraftForest({
        map,
        resources,
        camps,
        services,
        starts,
        occupied,
        openingMines,
        nextId,
        heroGame,
      })
    }
    return plan
  }

  if (!heroGame) {
    // Keep authored ferry access on isolated plateaux. The SC menu restricts
    // these laboratories to transport, without generating any other services.
    if (native) {
      for (const unit of data.neutrals) {
        if (unit.role === 'service' && unit.kindId === 'wc3_ngad') services.push(unit)
      }
    }
    return finish()
  }

  // Reserve all opening deposits, nearby twin vents, and the main-base mining lanes.
  const protectedMines = deposits.filter(mine => opening.has(mine) || near(mine, openingMines, 230))
  const openingResources = occupied.flatMap((home, i) => {
    const patches = resources.filter(r => r.shape === 'scatter' && distanceSq(r, home) <= 720 ** 2)
      .sort((a, b) => distanceSq(a, home) - distanceSq(b, home)).slice(0, 8)
    const mine = openingMines[i]
    return [...patches, ...(mine ? [...patches, mine].map(target => center([home, target])) : [])]
  })
  const protectedSite = (p: Pos) =>
    near(p, occupied, 320) || near(p, protectedMines, 300) || near(p, openingResources, 210)

  if (native) {
    for (const unit of data.neutrals) {
      if (unit.role === 'service') {
        services.push(unit)
        continue
      }
      if (protectedSite(unit)) continue
      const camp = camps.find(c => near(unit, c.units, 154))
      if (camp) camp.units.push(unit)
      else camps.push({position: {x: unit.x, y: unit.y}, tier: 1, units: [unit]})
    }
    for (const camp of camps) {
      camp.position = center(camp.units)
      camp.tier = camp.units.length >= 6 ? 3 : camp.units.length >= 4 ? 2 : 1
    }
  } else {
    const isCenterDeposit = (p: Pos) => distanceSq(p, mapMiddle) <= 96 ** 2
    const claimed: Pos[] = []
    const routes = occupied.map(home => deposits.filter(p => !protectedSite(p) && !near(p, occupied, 420))
      .sort((a, b) => Number(isCenterDeposit(a)) - Number(isCenterDeposit(b)) || distanceSq(a, home) - distanceSq(b, home)))
    const empty = starts.filter(p => !near(p, occupied, 120))
    const groups = [
      ['sc2_zergling', 'sc2_zergling', 'sc2_roach'],
      ['sc2_marauder', 'sc2_marauder', 'sc2_marine', 'sc2_marine'],
      ['sc2_ultralisk', 'sc2_hydralisk', 'sc2_hydralisk', 'sc2_roach'],
    ]
    for (let round = 0; round < 5; round++) {
      for (const route of routes) {
        const anchor = route.find(p => !near(p, claimed, 280))
        if (!anchor) continue
        claimed.push(anchor)
        const tier = near(anchor, empty, 470) || round >= 3 ? 3 : (round === 0 && !isCenterDeposit(anchor)) ? 1 : 2
        const camp: Camp = {position: {x: anchor.x, y: anchor.y}, tier, units: []}
        camps.push(camp)
        for (const kindId of groups[tier - 1]) {
          const q = site(anchor, kindId === 'sc2_ultralisk' ? 34 : 18, 92, 188, protectedSite)
          if (q) camp.units.push({...q, kindId, role: 'creep'})
        }
        if (!camp.units.length) camps.pop()
      }
    }
    if (!camps.length) {
      for (const f of [0.24, 0.72, 0.38, 0.62]) {
        const pair: Camp[] = []
        for (const side of [-1, 1]) {
          const position = {x: symRound(width * (0.5 + 0.09 * side), halfX), y: symRound(height * f, halfY)}
          const units = groups[0].map((kindId, i) => ({
            x: position.x + side * (i === 2 ? 26 : -15),
            y: position.y + [24, -24, 0][i],
            kindId,
            role: 'creep' as const,
          }))
          if (!available(position, 72) || units.some(u => protectedSite(u))) break
          pair.push({position, units, tier: 1})
        }
        if (pair.length === 2) {
          camps.push(...pair)
          break
        }
      }
    }
  }

  // Keep any authored neutral structures. Supply missing services close to the
  // centre, pairing their footprints across the midpoint for symmetric corridors.
  let firstServicePos: Pos | undefined
  for (const kindId of ['wc3_ntav', 'wc3_ngme']) {
    if (services.some(s => s.kindId === kindId)) continue
    let q: Pos | undefined
    if (firstServicePos) {
      const mirror = {x: width - firstServicePos.x, y: height - firstServicePos.y}
      if (available(mirror, 52) && buildable(mirror, 52)) q = mirror
    }
    q ??= site(mapMiddle, 52, 96, Math.max(width, height) / 2)
    if (q) {
      firstServicePos ??= q
      services.push({...q, kindId, role: 'service'})
    }
  }
  return finish()
}
