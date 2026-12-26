import { detAtan2, detCos, detHypot, detSin } from './det-math.ts'
import { SC2_GRID_SCALE as CELL } from './sc2-gamedata.generated.ts'

/** 01A field tuning. Distances are world units, angles radians, times 20 Hz ticks. */
export const GHOST = Object.freeze({
  speed: 89.6, // World units per real second. The original roster retains its CUnit speed.
  range: 12 * CELL,
  minRange: 3 * CELL,
  halfAngle: Math.PI / 6,
  deployTicks: 30,
  packTicks: 20,
  aimTicks: 16,
  periodTicks: 80,
  recoilTicks: 7,
  damage: 80,
  searchRadius: 4 * CELL,
  searchTicks: 100,
  bearingTicks: 36,
  refreshDistance: CELL,
})

type Point = {x: number, y: number}
export type GhostPhase = 'deploy' | 'prone' | 'pack'
export interface GhostView {
  phase: GhostPhase
  progress: number
  direction: number
  aim: number
  focus: number
  shots: number
  recoil: number
}

/** The caller supplies just the eligible standing units, including in mixed selections. */
export function ghostDirection(units: readonly Point[], x: number, y: number): number | undefined {
  if (!units.length || !Number.isFinite(x) || !Number.isFinite(y)) return
  let cx = 0, cy = 0
  for (const u of units) { cx += u.x; cy += u.y }
  const dx = x - cx / units.length, dy = y - cy / units.length
  if (detHypot(dx, dy) > 1e-6) return detAtan2(dy, dx)
}

export function inGhostSector(origin: Point, direction: number, target: Point): boolean {
  const dx = target.x - origin.x, dy = target.y - origin.y
  const d = detHypot(dx, dy)
  return d > GHOST.minRange && d <= GHOST.range &&
    dx * detCos(direction) + dy * detSin(direction) >= d * detCos(GHOST.halfAngle) - 1e-8
}

/** A fixed coarse search cell prevents repeated shots from triangulating the actual position. */
export function ghostSearch(point: Point, width: number, height: number): Point & {r: number} {
  // The worst cell-corner distance plus the allowed one-cell adjustment stays inside r.
  const cell = 4 * CELL
  const middle = (v: number, limit: number) => {
    const first = Math.floor(v / cell) * cell
    return (first + Math.min(first + cell, limit)) * .5
  }
  let x = middle(point.x, width)
  const y = middle(point.y, height)
  if (detHypot(point.x - x, point.y - y) < CELL) {
    x += point.x > x || x + CELL >= width ? -CELL : CELL
  }
  return {x, y, r: GHOST.searchRadius}
}

/** Position history is owned by the shooter. Re-aiming on the spot is not a new ambush. */
export type GhostSite = Point & {shots: number, nextShot: number}

export class GhostPost {
  phase: GhostPhase = 'deploy'
  elapsed = 0
  aim: number
  target?: number
  focusTicks = 0
  lastOpportunity = 0

  readonly direction: number
  readonly site: GhostSite

  constructor(direction: number, site: GhostSite, now: number) {
    this.direction = this.aim = direction
    this.site = site
    this.lastOpportunity = now
  }

  pack(): void {
    if (this.phase === 'pack') return
    // An interrupted deployment only needs to stand up from the current height.
    this.elapsed = this.phase === 'prone' ? 0 :
      GHOST.packTicks - Math.ceil(GHOST.packTicks * this.elapsed / GHOST.deployTicks)
    this.phase = 'pack'
    this.loseTarget()
  }

  loseTarget(): void {
    this.target = undefined
    this.focusTicks = 0
  }

  snapshot(now: number): GhostView {
    const {phase, direction, aim, site} = this
    const duration = phase === 'pack' ? GHOST.packTicks : GHOST.deployTicks
    const sinceShot = now - (site.nextShot - GHOST.periodTicks)
    return {
      phase, direction, aim, shots: site.shots,
      progress: phase === 'prone' ? 1 : Math.min(1, this.elapsed / duration),
      focus: this.focusTicks / GHOST.aimTicks,
      recoil: Math.max(0, 1 - sinceShot / GHOST.recoilTicks),
    }
  }
}
