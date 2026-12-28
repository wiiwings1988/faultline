import type {Actor} from '../actor.ts'
import type {Navigation} from '../path.ts'
import {D, movingRadius, placementRadius, wallRadius, type Kind, type Pos} from '../shared.ts'
import {detAtan2, detCos, detSin} from '../../units/det-math.ts'

type ExitWorld = {readonly nav: Navigation, readonly actors: readonly Actor[]}
type Site = Pick<Actor,'kind'|'x'|'y'|'team'>

export function exitClearance(radius:number):number {
  return Math.max(20, radius)
}

// Keep the search local. Starting a new ring past a neighbouring building
// could put a newly trained unit behind a wall or on the other side of water.
export function* exitCandidates(site:Pos, wall:number, radius:number, toward?:Pos): Generator<Pos> {
  const facing = toward && (toward.x !== site.x || toward.y !== site.y)
    ? detAtan2(toward.y-site.y, toward.x-site.x) : Math.PI/2
  const offset = wall + Math.max(radius+14,exitClearance(radius)+2)
  for (let i=0; i<24; i++) {
    const a = facing + (i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/12
    yield {x:site.x+offset*detCos(a), y:site.y+offset*detSin(a)}
  }
}

/** Ground production, paid revival, unloading and outward displacement.
 * No replanning through fog, world changes or random choices during a probe. */
export function buildingExit(w:ExitWorld, site:Site, kind:Kind, toward?:Pos, ignoreId?:number):Pos|undefined {
  const radius = movingRadius({kind,uprooted:D[kind].building})
  const clearance = exitClearance(radius)
  const wall = wallRadius(site.kind)
  for (const p of exitCandidates(site,wall,radius,toward)) {
    if (p.x<clearance || p.y<clearance || p.x>w.nav.width-clearance || p.y>w.nav.height-clearance) continue
    if (!w.nav.clear(p,p,[],clearance)) continue
    const blocked = w.actors.some(a=>{
      if (a.id===ignoreId || a.hp<=0 || a.garrisonId!==undefined || a.flying || a.burrowed ||
          a.harvester?.inEntangledMine || a.sc2Data?.cliffJumpTicks) return false
      if (a.uprooted && a.rootTicks>0) {
        return (a.x-p.x)**2 + (a.y-p.y)**2 < (placementRadius(a.kind)+clearance)**2
      }
      if (a.kind==='sc2_supply_depot_lowered' || a.kind==='sc2_creep_tumor') return false
      if (!a.mobile && a.x===site.x && a.y===site.y) return false
      const separation = a.mobile ? radius + movingRadius(a) :
        clearance + (a.resource?.radius ?? (a.started ? wallRadius(a.kind) : placementRadius(a.kind)))
      return (a.x-p.x)**2 + (a.y-p.y)**2 < separation**2
    })
    if (!blocked) return p
  }
}
