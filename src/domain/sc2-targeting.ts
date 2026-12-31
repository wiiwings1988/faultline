// Shared by orders and the public snapshot preview. Distances are in world
// units. Spells touching an actor can reach the actor's edge. Deployment,
// teleports and the Cyclone tether instead measure between centres.
import {SC2_ABILITIES,SC2_SCALE} from '../units/sc2-terran.ts'
import {D,mapSize,type Kind,type MapId,type Pos} from './shared.ts'
import {distance} from './path.ts'

export const SC2_LOCK_TETHER=14*SC2_SCALE
export const SC2_MINE_TRIGGER=5*SC2_SCALE
export const SC2_CHARGE_MIN=26
export const SC2_TUMOR_CLEARANCE=18
export const SC2_TUMOR_EXTENSION=20

const aimed = new Set(['snipe','lock_on','anti_armor_missile','yamato_cannon','abduct','feedback',
  'transfusion','kd8_charge','emp_round','corrosive_bile','fungal_growth','blinding_cloud','psi_storm',
  'purification_nova','auto_turret','build_creep_tumor'])
const clampToRange = new Set(['liberator_ag_mode','blink','psionic_transfer'])
type Body = {kind:Kind}

export function sc2Reach(caster:Body,id:string,range:number|undefined,target?:Body,
    formal=true,customGhost=false):number {
  if (!range) return 0
  if (id==='sentinel_missile') return SC2_MINE_TRIGGER+(target?D[target.kind].r:0)
  if (id==='charge_target' || id==='medivac_heal') return range
  if (id==='spread_creep_tumor') return range+SC2_TUMOR_EXTENSION
  if (clampToRange.has(id)) return range
  if (id==='spawn_larva' || formal && aimed.has(id) || customGhost && (id==='snipe'||id==='emp_round')) {
    return range + D[caster.kind].r + (target ? D[target.kind].r : 0)
  }
  return 0
}

export function sc2WithinCastRange(caster:Body & Pos,id:string,range:number|undefined,point?:Pos,unit?:Body & Pos) {
  // Inject and daughter tumors have additional checks in their own handlers.
  if (!range || !aimed.has(id)) return true
  const at=unit??point
  return !!at && distance(caster,at)<=sc2Reach(caster,id,range,unit)
}

export function sc2EffectRadius(id:string,customGhost=false):number {
  // The original roster uses a 60-unit EMP. The custom Ghost's 56-unit
  // effect is still the radius in its equipment specification.
  if (id==='emp_round' && !customGhost) return 60
  if (id==='sentinel_missile') return 1.75*SC2_SCALE
  return SC2_ABILITIES[id]?.radius ?? 0
}

export function sc2Destination(caster:Pos,id:string,point:Pos,map?:MapId):Pos {
  if (id==='tactical_jump') {
    const {width,height}=mapSize(map)
    return {x:Math.max(60,Math.min(width-60,point.x)),y:Math.max(60,Math.min(height-60,point.y))}
  }
  if (!clampToRange.has(id)) return point
  const limit=SC2_ABILITIES[id].range!
  const d=distance(caster,point)
  if (d<=limit) return point
  return {x:caster.x+(point.x-caster.x)/d*limit,y:caster.y+(point.y-caster.y)/d*limit}
}
