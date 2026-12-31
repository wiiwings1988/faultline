import {
  CAST_EXTENTS as ext,CREEP_CELL,D,creepTumorRings,entangleReach,findOpenGeyser,heroCastReach,hyperionPath,mapSize,
  matchesAbilityProfile,mineCoverFits,visibleTo,wcBlinkMinimum,wcChannelReach,wcWaveProfile,
  WC_HERO_AURAS,WC_HERO_AURA_RADIUS,WC_POINT_WAVES,WC_WAVE_MIN_DISTANCE,
  type Entity,type Frame,type Pos,
} from '../../../domain/shared.ts'
import {WC3_ABILITIES,WC3_UNIT_SPECS,isWc3Kind} from '../../../units/wc3-catalog.ts'
import {campaignSpell,slotId} from '../../../domain/crosscraft/sc-hero-skills.ts'
import {unitPassiveArea} from '../../../domain/crosscraft/unit-ranges.ts'
import {isSc2Kind,isSc2WorkerKind,SC2_TERRAN_STATS} from '../../../units/sc2-terran.ts'
import {detHypot} from '../../../units/det-math.ts'
import {SC_HERO_SPECS,type ScHeroRace,type HeroAction} from '../../../units/sc-hero-catalog.ts'

const scxRace=new Map<string,ScHeroRace>()
for (const spec of Object.values(SC_HERO_SPECS))for(const id of spec.abilities)scxRace.set(id,spec.race)
export function campaignSkillRace(id:string) {
  return id.startsWith('scx_')?scxRace.get(slotId(id)):undefined
}

// The actor supplies a visible pose, ownership and the current action. The
// skill (including any form replacement) owns the shape, independently of
// who learned it, who recruited it and which interface skin is in use.
const selfDiscs=new Set([
  'AHtc','AHre','AEim','AEfk','AEtq','AEsf','AOws','AOww','AOvd','AUls','AUan',
  'ANht','ANta','ACtc','Awrs','Ara2','Amic','Abtl','Aast','Acan','Acn2',
  'Arpl','Arpm','Amel','Aroa','Adtn','Atau',
  'scx_ram_w','scx_vow_w','scx_weaver_w','scx_thorn_r',
])
const auras=new Set(['scx_marshal_e','scx_mind_e','scx_cinder_e','scx_vow_r'])
const bands=new Set(['scx_marshal_q','scx_oracle_r','scx_vow_q'])
const wounded=new Set(['AHhb','AUdc','Ahea','Anh1','Anh2','scx_matron_w'])
const trees=new Set(['Aeat','Agra','Aesn'])
const unitDiscs=new Set(['AUfn','Afak','ACls','Alsh','Aspl','Auco','ANab','scx_weaver_q','scx_weaver_dw'])
const distance=(a:Pos,b:Pos)=>detHypot(b.x-a.x,b.y-a.y)
const friendlyTo=(a:Entity,b:Entity,f:Frame)=>a.team===b.team || !!f.allyTeams?.includes(b.team)

export function castSkillId(actionId:string) {
  if (actionId.startsWith('hero:reveal:') && actionId.endsWith(':Andt'))return 'Andt'
  if (!actionId.startsWith('hero:cast:') && !actionId.startsWith('hero:learn:') &&
      !actionId.startsWith('hero:passive:')) return
  const id=actionId.slice(actionId.lastIndexOf(':')+1)
  if (WC3_ABILITIES[id] || id.startsWith('scx_')) return id
}

export function previewSkill(caster:Entity,skill:HeroAction,frame:Frame) {
  const id=skill.indicatorId ?? castSkillId(skill.id)
  if (!id || caster.team!==(frame.viewerTeam ?? 0) || caster.ugcModel || caster.heroView?.polymorph ||
      frame.campaign?.missionId?.startsWith('wc3_ugc:')) return
  if (frame.rules==='starcraft' && (id.startsWith('scx_') || id!=='ANbl' && WC3_ABILITIES[id]?.isHeroAbility)) return
  return id
}

// Neither a learned passive nor Battle Stations has a learn/cast row.
// Resolve a passive only on the selected owner's visible list.
export function hoverOrder(actionId:string,caster?:Entity):HeroAction|undefined {
  if (actionId.startsWith('hero:passive:')) {
    const id=castSkillId(actionId)
    const passive=caster?.heroView?.passives?.find(p=>p.id===id)
    if (passive) {
      const t=campaignSpell(passive.id,passive.level)
      return {...passive,id:actionId,aim:'passive',targeting:'instant',cost:0,cd:0,range:t?.range,radius:t?.radius}
    }
  }
  if (actionId==='hero:cast:Abtl') return {id:actionId,aim:'self',targeting:'instant',cost:0,cd:0,
    name:WC3_ABILITIES.Abtl.name,description:'',radius:WC3_ABILITIES.Abtl.levelStats[0].area*.375}
}

export function usableSpellTarget(caster:Entity,skill:HeroAction,id:string,frame:Frame,hit?:Entity):hit is Entity {
  if (!hit || hit.hp<=0 || hit.unselectable) return false
  const friendly=friendlyTo(caster,hit,frame)
  if (skill.aim==='ally' && !friendly || skill.aim==='enemy' && friendly) return false
  if (friendly && wounded.has(id) && hit.maxHp && hit.hp>=hit.maxHp) return false
  const stats=isSc2Kind(hit.kind) ? SC2_TERRAN_STATS[hit.kind] : undefined
  const massive=stats?.attributes.includes('Massive') || hit.heroView?.scForm==='brutalisk' || hit.heroView?.scForm==='leviathan'
  const worker=hit.kind==='worker' || hit.kind==='sc2_mule' || hit.kind==='wc3_ugho' || isSc2WorkerKind(hit.kind)
  const summoned=stats?.attributes.includes('Summoned') || hit.kind==='wc3_ucsB' ||
    hit.kind==='wc3_ucsC' || hit.lifeRatio!==undefined
  if (id==='ANch' || id==='ANtm' || id==='Aps2' || id==='Acmg') {
    // Match the visible portion of ordinaryTarget(). Hidden statuses,
    // population and cargo contents remain the simulation's decision.
    if (hit.hero || hit.camp || hit.morphTarget || hit.heroView?.scForm || hit.cargoCount ||
        (hit.build??1)<1 || worker || massive || id==='Acmg' && !summoned ||
        id==='ANtm' && (summoned || hit.heroView?.manaShield || hit.heroView?.polymorph)) return false
  }
  if (!friendly && (hit.heroView?.avatar || hit.heroView?.spinning)) return false
  if ((id==='Acyc' || id==='ACcy') && (massive || hit.flying || hit.invulnerable)) return false
  if (id==='Adev' && (massive || hit.flying || hit.hero || hit.morphTarget || hit.cargoCount ||
      (hit.camp?.tier??0)>=3 || hit.order==='build' ||
      (isWc3Kind(hit.kind) ? WC3_UNIT_SPECS[hit.kind].level : D[hit.kind].pop)>Number(WC3_ABILITIES.Adev.levelStats[0].data.A))) return false
  if (id==='Aabs' && (caster.id===hit.id || hit.team!==caster.team || !(hit.energy??0) ||
      caster.maxEnergy!=null && caster.energy===caster.maxEnergy)) return false
  if ((id==='Asac' || id==='Alam') && caster.team!==hit.team) return false
  if ((id==='Aco2' || id==='Aco3') && (caster.burrowed || hit.burrowed || hit.morphTarget || hit.lifeRatio!=null)) return false
  if (id.startsWith('scx_') && (hit.build ?? 1)<1) return false
  if (id==='scx_matron_r' && (hit.tunnelExitReady===false || hit.morphTarget || hit.lifeRatio!==undefined && !hit.tunnelExitReady)) return false
  if (id==='scx_oracle_e' && !(hit.energy ?? 0)) return false
  if (id==='scx_mind_q' && worker) return false
  if (id==='scx_shade_w' || id==='scx_mind_r' || id==='scx_oracle_w') {
    if (worker || hit.hero || hit.heroView?.scForm || !D[hit.kind].pop || hit.cargoCap || stats?.cargoCap ||
        hit.cargoCount || hit.camp || hit.burrowed || hit.morphTarget || summoned || id==='scx_shade_w' && massive) return false
  }
  return matchesAbilityProfile(caster,hit,id,friendly,skill.level)
}

export function validSpellPoint(caster:Pos,id:string,ground:Pos|null,frame:Frame,minRange=0) {
  if (!ground) return false
  const {width,height}=mapSize(frame.map)
  if (!(ground.x>=0 && ground.y>=0 && ground.x<=width && ground.y<=height)) return false
  const min=WC_POINT_WAVES.includes(id) ? WC_WAVE_MIN_DISTANCE :
    id==='AEbl'||id==='ANbl' ? minRange || wcBlinkMinimum() : bands.has(id) || id==='scx_marshal_r' ? 1 : minRange
  return !min || distance(caster,ground)>=min
}

function findTree(at:Pos,frame:Frame) {
  let best:Entity|undefined
  let near:number=ext.tree.snap
  for (const e of frame.entities ?? []) {
    if (e.resource?.appearance!=='tree' || e.hp<=0) continue
    const d=distance(at,e)
    if (d<near || d===near && (!best || e.id<best.id)) {best=e;near=d}
  }
  return best
}

// Only visible resources can be snapped. The simulation rechecks terrain,
// fog and final occupancy at the actual release time.
export function pointTarget(caster:Entity,id:string,ground:Pos|null,frame:Frame,hit?:Entity,minRange=0):(Pos & Pick<Entity,'resource'>)|undefined {
  const tree=hit?.resource?.appearance==='tree' && hit.hp>0 ? hit : undefined
  const point=(trees.has(id) || id==='AEfn') && tree ? tree : ground
  if (!point || !validSpellPoint(caster,id,point,frame,minRange)) return
  if (id.startsWith('scx_') && frame.entities?.length && !(caster.team===0 && frame.cheats?.mapRevealed) &&
      !visibleTo(caster.team,point,frame.entities,frame.map,frame.sweeps,frame.lingeringSight,frame.allyTeams)) return
  if (trees.has(id)) return tree ?? findTree(point,frame)
  if (id!=='Aent') return point
  const node=findOpenGeyser(hit ?? point,frame.entities,ext.Aent.snap)
  if (!node || distance(caster,node)>entangleReach(frame.rules,node.resource?.appearance==='goldMine') ||
      !mineCoverFits('wc3_egol',node,frame.entities)) return
  return node
}

type Plan = {
  reach:number
  circle?:{center:Pos,radius:number,texture:'area'|'hover'|'scStorm'}
  wave?:{dx:number,dy:number,reach:number,near:number,far:number}
  rings?:{center:Pos,radius:number}[]
  lanes?:{center:Pos,radius:number,dx:number,dy:number}
  flight?:{start:Pos,to:Pos,radius:number}
  bandOrigin?:Pos
  approach?:boolean
  lineOnly?:boolean
  coneOnly?:boolean
}

// This describes the current pose, not future footsteps, hidden bounces or
// the displaced spawn position of a summon that has yet to be placed.
export function castPreview(caster:Entity,skill:HeroAction,frame:Frame,ground:Pos|null,hit?:Entity,hover=false):Plan|undefined {
  const id=previewSkill(caster,skill,frame)
  if (!id) return
  const plan:Plan={reach:0}
  const circle=(center:Pos,radius=skill.radius ?? 0,texture:'area'|'hover'|'scStorm'='area')=>{
    if (radius>0) plan.circle={center,radius,texture}
  }
  const ring=(center:Pos,radius:number)=>{
    if (radius>0) (plan.rings ??= []).push({center,radius})
  }
  const rows=WC3_ABILITIES[id]?.levelStats
  const row=rows?.[(skill.level ?? 1)-1] ?? rows?.[0]
  const selfDestruct = WC3_ABILITIES[id]?.code === 'Asds'
  if (hover && caster.spell==='Channel:'+id && skill.id.startsWith('hero:cast:')) {
    if (id==='AHdr' || id==='ANdr') return {reach:wcChannelReach(row!)}
    if (id==='Amls' || id==='Aps2') return {reach:(skill.range ?? 0)+80}
  }
  if (skill.aim==='passive' || skill.aim==='self') {
    const passive=skill.aim==='passive' ? unitPassiveArea(id,skill.level) : undefined
    if (passive || id==='scx_bastion_e') {
      const impact=passive?.impact || id==='scx_bastion_e'
      const center=impact ? (caster.order==='attack' || caster.firing) && caster.target!=null &&
        frame.entities?.find(e=>e.id===caster.target && e.hp>0 && !e.resource && !e.unselectable) : caster
      if (center && !(id==='Aflk' && !center.flying || id==='Afsh' && D[center.kind].building)) {
        circle(center,passive?.radius ?? skill.radius,'hover')
        for (const radius of passive?.rings??[]) ring(center,radius)
      }
    }
    else if (WC_HERO_AURAS.includes(id)) circle(caster,WC_HERO_AURA_RADIUS,'hover')
    else if (id==='scx_ram_e') plan.reach=skill.range ?? 0
    else if (auras.has(id)) circle(caster,skill.radius,'hover')
    else if (id==='Amfl') circle(caster,ext.Amfl.trigger,'hover')
    else if ((selfDestruct || selfDiscs.has(id)) && !(id==='AEim' && caster.heroView?.immolation && skill.id.startsWith('hero:cast:'))) circle(caster)
    if (id==='scx_thorn_r') ring(caster,ext.scx_thorn_r.inner)
    if (selfDestruct) ring(caster,Number(row!.data.A)*.375)
    return plan
  }
  const unit=skill.aim==='ally' || skill.aim==='enemy' || skill.aim==='either'
  const target=unit && !hover && usableSpellTarget(caster,skill,id,frame,hit) ? hit : undefined
  const minimum=skill.minRange ?? (id==='AEbl'||id==='ANbl' ? wcBlinkMinimum(row) : 0)
  const aim=hover ? undefined : unit ? target : pointTarget(caster,id,ground,frame,hit,minimum)
  const resource=aim?.resource
  let range=heroCastReach(skill.range ?? 0,target,id)
  if (id==='Aent') range=entangleReach(frame.rules,resource?.appearance==='goldMine' || hit?.resource?.appearance==='goldMine')
  const size=mapSize(frame.map)
  if (range<Math.hypot(size.width,size.height)) plan.reach=range
  if (id==='AHmt' || id==='scx_matron_r') circle(caster)
  if (minimum) ring(caster,minimum)
  if (!aim) return plan
  const span=distance(caster,aim)
  const dx=span ? (aim.x-caster.x)/span : 1,dy=span ? (aim.y-caster.y)/span : 0
  plan.approach=id!=='Andt' && span>range
  if (WC_POINT_WAVES.includes(id) || id==='ANfl') {
    if (row && span>=WC_WAVE_MIN_DISTANCE) {
      plan.wave={dx,dy,...wcWaveProfile(id,row)}
      if (plan.wave.near===plan.wave.far) plan.lineOnly=true
      else plan.coneOnly=true
    }
  } else if (bands.has(id)) {
    const width=skill.radius ?? 0
    plan.bandOrigin=caster
    plan.wave={dx,dy,reach:id==='scx_vow_q'?Math.min(span,range):range,near:width,far:width}
  } else if (id==='scx_marshal_r' && skill.pathLength) {
    plan.flight={...hyperionPath(caster,aim,skill.pathLength,size.width,size.height),radius:skill.radius ?? 0}
  } else if (id==='ANst') {
    const radius=skill.radius ?? 0
    circle(aim)
    plan.lanes={center:aim,radius,dx,dy}
    ring(aim,radius+Number(row!.data.D)*.375)
  } else if (id==='ANto') {
    const building=WC3_ABILITIES.Atdg.levelStats[0]
    circle(aim,building.area*.375,'hover')
    ring(aim,Number(building.data.B)*.375)
    ring(aim,WC3_ABILITIES.Atsp.levelStats[0].area*.375)
    ring(aim,WC3_ABILITIES.Aasl.levelStats[0].area*.375)
  } else if (id==='ANia') {
    circle(aim,Number(row!.data.E)*.375,'hover')
    ring(aim,Number(row!.data.C)*.375)
  } else if (id==='Asta') {
    circle(aim,Number(row!.data.C)*.375)
    ring(aim,Number(row!.data.B)*.375)
  } else if (id==='Aeye' || id==='Aesn') {
    const scout=id==='Aeye' ? WC3_UNIT_SPECS.wc3_oeye : WC3_UNIT_SPECS.wc3_nowl
    circle(aim,scout.sight,'hover')
    if (scout.detectorRange) ring(aim,scout.detectorRange)
  } else if (id==='Aent') circle(aim,resource?.radius ?? 38,'hover')
  else if (trees.has(id)) circle(aim,ext.tree.snap,'hover')
  else if (id==='Ahwd') circle(aim,ext.Ahwd.heal)
  else if (id==='Arai') circle(aim,ext.Arai.corpse)
  else if (id==='Asps' && target && friendlyTo(caster,target,frame)) circle(aim,ext.Asps.transfer,'hover')
  else if (id==='AOcl' || id==='AOhw' || id==='scx_cinder_r') circle(aim,skill.radius,'hover')
  else if (id==='scx_oracle_q') circle(aim,skill.radius,'scStorm')
  else if (id==='scx_mind_q') circle(aim,ext.scx_mind_q.attack,'hover')
  else if (id==='scx_thorn_q') circle(aim,ext.scx_thorn_q.acquire,'hover')
  else if (id==='scx_flicker_w') circle(aim,ext.scx_flicker_w.isolation,'hover')
  else if (id==='scx_matron_e') circle(aim,creepTumorRings(skill.radius ?? 0)*CREEP_CELL,'hover')
  else if (unitDiscs.has(id) || !unit && id!=='AEbl' && id!=='ANbl' && id!=='ANsy') circle(aim)
  if (id==='Afak') ring(aim,Number(row!.data.E)*.375)
  if (id==='scx_bastion_q') ring(aim,ext.scx_bastion_q.inner)
  if (id==='scx_shade_r') ring(aim,ext.scx_shade_r.inner)
  if (id==='scx_mind_w') ring(aim,ext.scx_mind_w.trigger)
  return plan
}
