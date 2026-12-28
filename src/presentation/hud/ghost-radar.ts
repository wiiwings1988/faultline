import type {Entity, Pos} from '../../domain/shared.ts'
import {GHOST, ghostDirection} from '../../units/ghost.ts'

// Draw after fog, never into exploration history. A position or bearing must
// come from an own unit in the current player snapshot, not a hit or a ping.
export function friendlyGhost(e: Entity, selfTeam = 0): boolean {
  return e.kind === 'sc2_ghost' && e.team === selfTeam && e.hp > 0 && e.started !== false
}

// Canvas and the ground plane share the same clockwise X/Y axes. Use world
// units for the entire sector, including the unpainted central blind zone.
function addSector(c: CanvasRenderingContext2D, origin: Pos, direction: number): void {
  const {x, y} = origin
  const start = direction - GHOST.halfAngle, end = direction + GHOST.halfAngle
  c.moveTo(x + GHOST.range * Math.cos(start), y + GHOST.range * Math.sin(start))
  c.arc(x, y, GHOST.range, start, end)
  c.arc(x, y, GHOST.minRange, end, start, true)
  c.closePath()
}

function paintSectors(c: CanvasRenderingContext2D, px: number, active: boolean): void {
  c.fillStyle = active ? 'rgba(62,245,188,.22)' : 'rgba(85,209,255,.14)'
  c.fill()
  c.lineJoin = 'round'
  if (!active) c.setLineDash([2.5 * px, 1.6 * px])
  c.lineWidth = 1.9 * px
  c.strokeStyle = 'rgba(3,19,28,.72)'
  c.stroke()
  c.lineWidth = 1.05 * px
  c.strokeStyle = active ? '#6bffd1' : '#78e4ff'
  c.stroke()
}

// Use one path per state so overlapping sectors don't stack opaque fills.
export function ghostCoverage(c: CanvasRenderingContext2D, units: readonly Entity[], px: number): void {
  if (!units.length) return
  c.save()
  for (const phase of ['deploy','prone'] as const) {
    let any = false
    c.beginPath()
    for (const e of units) {
      if (e.ghost?.phase !== phase) continue
      addSector(c, e, e.ghost.direction)
      any = true
    }
    if (any) {
      c.setLineDash([])
      paintSectors(c, px, phase === 'prone')
    }
  }
  c.restore()
}

export function ghostPreview(c: CanvasRenderingContext2D, selection: readonly Entity[], cursor: Pos, px: number, selfTeam = 0): void {
  const casters = selection.filter(e => friendlyGhost(e, selfTeam) && e.ghostKit && !e.ghost)
  const direction = ghostDirection(casters, cursor.x, cursor.y)
  if (direction === undefined) return
  c.save()
  c.beginPath()
  for (const e of casters) addSector(c, e, direction)
  paintSectors(c, px, false)
  c.restore()
}

export function ghostMarkers(c: CanvasRenderingContext2D, units: readonly Entity[], selected: ReadonlySet<number> | null, px: number): void {
  if (!units.length) return
  c.save()
  c.lineJoin = 'round'
  for (const e of units) {
    const bold = selected?.has(e.id)
    const r = (bold ? 4 : 3.25) * px
    c.beginPath()
    c.moveTo(e.x, e.y - r)
    c.lineTo(e.x + r, e.y)
    c.lineTo(e.x, e.y + r)
    c.lineTo(e.x - r, e.y)
    c.closePath()
    c.fillStyle = e.ghost?.phase === 'prone' ? '#6bffd1' : '#74dfff'
    c.fill()
    c.lineWidth = 1.2 * px
    c.strokeStyle = '#041727'
    c.stroke()
    if (bold) {
      c.lineWidth = px
      c.strokeStyle = '#fff9d4'
      c.stroke()
    }
    c.fillStyle = '#062638'
    c.fillRect(e.x - px, e.y - px, 2 * px, 2 * px)
  }
  c.restore()
}
