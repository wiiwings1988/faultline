import {viewerTeamOf, type Frame, type Pos} from '../domain/shared.ts'
import {GHOST} from '../units/ghost.ts'

type Bearing = {angle: number, level: 1 | 2 | 3, until: number}
type Search = Pos & {r: number, until: number}
export type AmbushView = {bearings: readonly Bearing[], searches: readonly Search[]}

// Keep the last public cues across worker batches, independent of draw cadence.
// No shooter ID, hit location, or hidden entity reference survives here.
const BEARING_TICKS = GHOST.bearingTicks
const SEARCH_TICKS = GHOST.searchTicks

export class AmbushAlerts {
  private bearings: Bearing[] = []
  private searches: Search[] = []

  get visible(): AmbushView | undefined {
    return this.bearings.length || this.searches.length
      ? {bearings: this.bearings, searches: this.searches} : undefined
  }

  accept(frame: Frame): void {
    const {tick, fx} = frame
    const selfTeam = viewerTeamOf(frame)
    if (this.bearings.length) this.bearings = this.bearings.filter(b => tick < b.until)
    if (this.searches.length) this.searches = this.searches.filter(s => tick < s.until)
    for (const f of fx) {
      if (f.type !== 'ambush' || f.team !== selfTeam || !f.level || f.bearing == null) continue
      const angle = f.bearing
      // The simulation counts each shooter separately. Never sum simultaneous shots.
      const same = this.bearings.find(b => Math.cos(b.angle - angle) > .99)
      if (!same) this.bearings.push({angle, level: f.level, until: tick + BEARING_TICKS})
      else if (f.level >= same.level) {
        same.level = f.level
        same.until = tick + BEARING_TICKS
      }
      if (f.level !== 3 || !f.search) continue
      const {x,y,r} = f.search
      const zone = this.searches.find(s => s.x === x && s.y === y && s.r === r)
      if (zone) zone.until = tick + SEARCH_TICKS
      else this.searches.push({x,y,r,until: tick + SEARCH_TICKS})
    }
  }
}
