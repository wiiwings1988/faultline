// PLACEHOLDER_SC2. Input and stage use the same snapshot-only checks.
// Hidden blockers, simultaneous orders and final spawn displacement stay
// with the simulation. No world access from the pointer or the decal layer.
import type {HudView} from '../../../application/contracts.ts'
import {
  CREEP_CELL,D,NEUTRAL_TEAM,canRepairKind,coastalWalkable,hasRelief,inTerranHealingLayer,isOnSc2Creep,
  mapLayout,mapSize,matchesAbilityProfile,siteAllowed,stormRegion,visibleTo,wallRadius,
  type Entity,type Frame,type Kind,type Pos,
} from '../../../domain/shared.ts'
import {distance} from '../../../domain/path.ts'
import {
  SC2_CHARGE_MIN,SC2_LOCK_TETHER,SC2_MINE_TRIGGER,SC2_TUMOR_CLEARANCE,sc2Destination,sc2EffectRadius,sc2Reach,
} from '../../../domain/sc2-targeting.ts'
import {SC2_GAMEDATA,sc2DataUnitForKind} from '../../../units/sc2-gamedata.generated.ts'
import {
  SC2_ABILITIES,SC2_SCALE,SC2_TERRAN_STATS,isSc2Kind,isSc2ZergKind,sc2RaceForKind,sc2UnitAbilities,
} from '../../../units/sc2-terran.ts'
import {GHOST} from '../../../units/ghost.ts'

const actorsUsingRadar2=new Set(['snipe','emp_round','auto_turret','yamato_cannon','lock_on','liberator_ag_mode',
  'transfusion','build_creep_tumor','spread_creep_tumor','fungal_growth','corrosive_bile','abduct','blinding_cloud',
  'psi_storm','feedback','purification_nova','siege_mode','burrow_mine','sentinel_missile'])
const areaTexture:Record<string,string>={
  scanner_sweep:'scScan',liberator_ag_mode:'scLiberator',psi_storm:'scStorm',
}
const structures=new Set(['land_building','root_crawler','auto_turret','build_creep_tumor','spread_creep_tumor'])
const movement=new Set(['blink','psionic_transfer','tactical_jump'])
const combatUnits=new Set(['snipe','lock_on','anti_armor_missile','yamato_cannon','feedback'])
const attackOrders=new Set(['charge_target','sentinel_missile','sap_structure'])
const isGhostKit=(e:Entity,frame:Frame)=>e.kind==='sc2_ghost' && (!!e.ghostKit || (e.rosterMode??frame.rosterMode)==='custom')
const eligible=(e:Entity,frame:Frame)=>e.team===(frame.viewerTeam??0) && e.hp>0 && !e.ugcModel &&
  !e.heroView?.polymorph && (e.build??1)>=1 && isSc2Kind(e.kind)

export function sc2AbilityCaster(chosen:readonly Entity[],id:string,frame:Frame):Entity|undefined {
  const spec=SC2_ABILITIES[id]
  if (!spec || !chosen.length || frame.campaign?.missionId?.startsWith('wc3_ugc:')) return
  const upgrades=new Set(frame.upgrades)
  if (frame.cheats?.freeTech && spec.reqUpgrade) upgrades.add(spec.reqUpgrade)
  let first:Entity|undefined
  for (const e of chosen) {
    if (!eligible(e,frame)) continue
    const list=sc2UnitAbilities(e.kind,!!e.flying,!!e.burrowed,e.addonId!=null,e.cargoCount??0,upgrades,
      {tumorSpent:e.tumorSpent,generatingCreep:e.generatingCreep,uprooted:e.uprooted,
       rosterMode:e.rosterMode??frame.rosterMode,ghost:e.ghost})
    if (!list.some(a=>a.id===id)) continue
    first??=e
    if (frame.cheats?.freeCast || !e.cooldowns?.[id] && (e.energy??0)>=(spec.energy??0)) return e
  }
  return first
}

function unitAllowed(caster:Entity,id:string,frame:Frame,hit:Entity,friendly:boolean):boolean {
  if (hit.hp<=0 || hit.unselectable || hit.team===NEUTRAL_TEAM) return false
  const own=caster.team===hit.team
  if (attackOrders.has(id)) {
    if (friendly || hit.invulnerable || hit.started===false) return false
    if (id==='sentinel_missile') return !!caster.burrowed && !D[hit.kind].building
    if (id==='sap_structure') return !caster.burrowed && !hit.flying && D[hit.kind].building
    return !hit.flying
  }
  if (frame.rules && !matchesAbilityProfile(caster,hit,id,friendly)) return false
  if (combatUnits.has(id) && friendly) return false
  if (frame.rules && !friendly) {
    if (hit.started===false) return false
    if (id==='feedback' || id==='abduct') {
      if (hit.heroView?.avatar || hit.heroView?.spinning || hit.kind==='wc3_Edmm') return false
    } else if (hit.kind==='wc3_ospm' || hit.heroView?.effectMarks?.includes('banish')) return false
  }
  const ready=(hit.build??1)>=1
  const hurt=hit.maxHp==null || hit.hp<hit.maxHp
  const bio=!isSc2Kind(hit.kind) || SC2_TERRAN_STATS[hit.kind].attributes.includes('Biological')
  switch (id) {
    case 'medivac_heal': {
      const form=hit.heroView?.scForm
      const biological=form ? form==='brutalisk'||form==='leviathan' ||
        form==='hyperion' && bio : isSc2Kind(hit.kind) ? bio : hit.kind==='firebat'||hit.kind==='medic'
      return (frame.rules?friendly:own) && hit.id!==caster.id && ready && hurt && !hit.invulnerable &&
        !D[hit.kind].building && inTerranHealingLayer(hit) && biological
    }
    case 'snipe': return bio && !D[hit.kind].building
    case 'feedback': return (hit.maxEnergy??0)>0 && (hit.energy??0)>=1
    case 'repair_target': return (frame.rules?friendly:own) && hit.id!==caster.id && ready && hurt &&
      canRepairKind(caster.kind,hit.kind)
    case 'extra_supplies': return own && !hit.extraSupply && (hit.kind==='sc2_supply_depot'||hit.kind==='sc2_supply_depot_lowered')
    case 'chrono_boost': return own && ready && D[hit.kind].building
    case 'spawn_larva': return own && ready && !hit.injecting &&
      (hit.kind==='sc2_hatchery' || hit.kind==='sc2_lair' || hit.kind==='sc2_hive')
    case 'transfusion': return (frame.rules?friendly:own) && hurt && (bio || isSc2ZergKind(hit.kind))
    case 'abduct': return hit.id!==caster.id && !D[hit.kind].building
    default: return true
  }
}

function clearPoint(p:Pos,frame:Frame,tumor:boolean):boolean {
  // Navigation.clear(p,p) uses a 16-unit pad and the current wall radius.
  const region=hasRelief(frame.map)?stormRegion(frame.map):undefined
  if (region && !region.walkable(p,16) || frame.map==='coastal' && !coastalWalkable(p,24)) return false
  for (const rock of mapLayout(frame.map??'training').rocks) {
    if (distance(rock,p)<rock.r+16-.1 && !region?.vents.some(v=>distance(rock,v)<16)) return false
  }
  for (const e of frame.entities) {
    if (e.hp<=0 || e.flying || !D[e.kind].building) continue
    const d=distance(e,p)
    if (tumor && d<D[e.kind].r+SC2_TUMOR_CLEARANCE) return false
    if (e.uprooted || e.started===false || e.kind==='sc2_supply_depot_lowered' || e.kind==='sc2_creep_tumor' ||
        e.kind==='scx_tumor' || e.kind==='scx_mine' || e.kind==='scx_pod') continue
    if (d<(e.resource?.radius??wallRadius(e.kind))+16-.1) return false
  }
  return true
}

function canPlace(caster:Entity,id:string,p:Pos,frame:Frame):boolean {
  const reveal=caster.team===0 && !!frame.cheats?.mapRevealed
  if (id==='land_building' || id==='root_crawler') {
    const others=frame.entities.filter(e=>e.id!==caster.id)
    return (id!=='root_crawler'||isOnSc2Creep(p,others,frame.creep)) &&
      siteAllowed(caster.kind,p,others,caster.team,frame.map,frame.creep,reveal,frame.lingeringSight,frame.allyTeams)
  }
  if (id==='auto_turret') return clearPoint(p,frame,false)
  return !caster.tumorSpent && isOnSc2Creep(p,frame.entities,frame.creep) &&
    (reveal || visibleTo(caster.team,p,frame.entities,frame.map,frame.sweeps,frame.lingeringSight,frame.allyTeams)) &&
    clearPoint(p,frame,true)
}

export function sc2CastState(caster:Entity,id:string,frame:Frame,ground:Pos|null,hit?:Entity) {
  const spec=SC2_ABILITIES[id]
  if (!spec || !eligible(caster,frame) || frame.campaign?.missionId?.startsWith('wc3_ugc:')) return
  const race=sc2RaceForKind(caster.kind)
  const unit=spec.targeting==='unit'
  const friendly=!!hit && (caster.team===hit.team || !!frame.allyTeams?.includes(hit.team))
  const target=unit && hit && unitAllowed(caster,id,frame,hit,friendly) ? hit : undefined
  const reach=sc2Reach(caster,id,spec.range,target,!!frame.rules,isGhostKit(caster,frame))
  const at=unit ? target : spec.targeting==='point' && ground ? sc2Destination(caster,id,ground,frame.map) : undefined
  let invalid=unit ? !!hit && !target : spec.targeting==='point' && !at
  if (at) {
    const {width,height}=mapSize(frame.map)
    const span=distance(caster,at)
    invalid=at.x<0 || at.x>width || at.y<0 || at.y>height ||
      id==='charge_target' && span<SC2_CHARGE_MIN ||
      id!=='medivac_heal' && !!reach && span>reach+1e-6 || structures.has(id) && !canPlace(caster,id,at,frame)
  }
  const mineral=id==='calldown_mule' && (hit?.kind==='ore'||hit?.kind==='sc2_mineral')
  return {race,reach,at,invalid,locked:!invalid && (!!target || mineral),friendly:unit?friendly:mineral}
}

type Plan = {
  caster:Entity,hover:boolean,race:string,reach:number,rangeTexture:string,approach?:boolean,
  rings?:{center:Pos,radius:number}[],circle?:{center:Pos,radius:number,texture:string},
  placement?:{kind:Kind,center:Pos,allowed:boolean}
}

function weaponLimits(kind:Kind,frame:Frame) {
  const unit=sc2DataUnitForKind(kind)
  const weapon=unit?.weapons[0] && SC2_GAMEDATA.weapons[unit.weapons[0].weapon]
  if (!unit || !weapon) return {outer:D[kind].range,inner:0}
  const tracking=kind==='sc2_auto_turret' && frame.upgrades?.includes('hisec_autotracking') ? 1 : 0
  return {outer:(unit.radius+weapon.range+tracking)*SC2_SCALE,
    inner:weapon.minRange>0?(unit.radius+weapon.minRange)*SC2_SCALE:0}
}

export function sc2CastPreview(view:HudView,poses:readonly Entity[],hoverId?:number):Plan|undefined {
  const {frame,heroPreview:request,mode}=view
  if (view.modal || view.scenario!=='sc2') return
  const hover=!!request?.hover
  const id=hover ? request!.actionId : mode.startsWith('ability:') ? mode.slice(8) : ''
  if (!SC2_ABILITIES[id] || id==='ghost_deploy' && !hover) return
  const owner=request?.actionId===id ? request.casterId : sc2AbilityCaster(view.selection,id,frame)?.id
  if (owner==null) return
  const caster=poses.find(e=>e.id===owner)
  if (!caster) return
  const hit=hover || hoverId==null ? undefined : poses.find(e=>e.id===hoverId)
  const state=sc2CastState(caster,id,frame,hover?null:view.cursor,hit)
  if (!state) return
  const radar=actorsUsingRadar2.has(id)
  const plan:Plan={caster,hover,race:state.race,reach:state.reach,
    rangeTexture:radar ? (hover?'scRadarHover':'scRadar') : (hover?'hover':'range')}
  const circle=(center:Pos,radius:number,texture='hover')=>{if(radius>0)plan.circle={center,radius,texture}}
  const secondary=(radius:number)=>{if(radius>0)plan.rings=[{center:caster,radius}]}
  if (id==='lock_on' && hover) secondary(SC2_LOCK_TETHER)
  if (id==='charge_target') secondary(SC2_CHARGE_MIN)
  if (hover) {
    if (id==='guardian_shield') circle(caster,sc2EffectRadius(id))
    else if (id==='burrow_mine') plan.reach=SC2_MINE_TRIGGER
    else if (id==='burrow_up') {
      const grids=caster.kind==='sc2_baneling'?1:caster.kind==='sc2_hydralisk'||caster.kind==='sc2_queen'?5:2
      plan.reach=grids*SC2_SCALE
    }
    else if (id==='repair_target') plan.reach=7*SC2_SCALE
    else if (id==='sap_structure') {
      // Auto-acquisition is edge-to-edge. Manual attack orders can close
      // from farther away and the blast is centred on the moving Baneling.
      const unit=SC2_GAMEDATA.units.Baneling
      const weapon=SC2_GAMEDATA.weapons.VolatileBurstBuilding
      const area=SC2_GAMEDATA.effects.VolatileBurstU2.splash?.[0]?.radius
      const scan=caster.order==='hold'?weapon.range:weapon.minScanRange
      plan.reach=Math.min(caster.sight??unit.sight*SC2_SCALE,(unit.radius+scan)*SC2_SCALE)
      if (area) secondary((unit.radius+area)*SC2_SCALE)
    }
    else if (id==='ghost_deploy') {plan.reach=GHOST.range;secondary(GHOST.minRange)}
    else if (id==='warp_prism_phasing_mode') plan.reach=132
    else if (id==='generate_creep') plan.reach=4*CREEP_CELL
    else if (id==='siege_mode' || id==='burrow_lurker') {
      const limits=weaponLimits(id==='siege_mode'?'sc2_siege_tank_sieged':'sc2_lurker_burrowed',frame)
      plan.reach=limits.outer
      secondary(limits.inner)
    }
    return plan
  }
  const {at,invalid}=state
  if (!at) return plan
  plan.approach=invalid
  const radius=sc2EffectRadius(id,isGhostKit(caster,frame))
  if (radius) circle(at,radius,areaTexture[id]??'area')
  else if (movement.has(id)) circle(at,D[caster.kind].r)
  else if (structures.has(id)) {
    const tumor=id==='build_creep_tumor'||id==='spread_creep_tumor'
    const kind=tumor?'sc2_creep_tumor':id==='auto_turret'?'sc2_auto_turret':caster.kind
    plan.placement={kind,center:at,allowed:!invalid}
    if (tumor) circle(at,10*CREEP_CELL)
    else if (id==='auto_turret' || id==='root_crawler') circle(at,weaponLimits(kind,frame).outer)
  }
  return plan
}
