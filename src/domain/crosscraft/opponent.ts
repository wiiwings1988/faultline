import {
  D, HZ, trainingCost, trainingCount, trainingFood, trainingGas, depositSlots, isFactionBase as townHall, isCombatTeam, isGasExtractorKind, isLifeTree, mapLayout,
  military, siteAllowed, footprintRadius, placementRadius, wallRadius, hasRelief, stormRegion, coastalWalkable, type AiProfile, type Kind, type Pos, type Sc2Race,
} from '../shared.ts'
import {exitCandidates,exitClearance} from './building-exit.ts'
import {detAtan2, detCos, detSin} from '../../units/det-math.ts'
import {
  isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind, missingResearch, sc2PrereqMet, sc2ResearchList, sc2TrainList,
  SC2_TERRAN_STATS, SC2_UPGRADES, wcEvolutionCost, wcTrainedKind,
} from '../../units/sc2-terran.ts'
import {isWc3Kind, isWispBuilding, WC3_DEPENDENCIES, WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {scHeroBuildingsFor} from '../../units/sc-hero-catalog.ts'
import {distance} from '../path.ts'
import {obstaclePaddingFor} from '../sc2-data/physics.ts'
import type {World} from '../world.ts'
import type {Actor} from '../actor.ts'
import type {Sc2Engine} from '../sc2-economy.ts'
import {isAltar, isHero, isPresent} from './hero-state.ts'
import {harvestApproach} from './economy.ts'
import {talent} from './abilities.ts'
import {localFleet,transport,type IslandFleet,type Expansion} from './opponent-ferry.ts'
import {combatOrders,heroTarget,learnChoice,spellPriority} from './opponent-tactics.ts'
import {campaignRecruit,type SpellTarget} from './opponent-heroes.ts'
import {tendBrood} from './opponent-brood.ts'
import {escortRecruit,lineFood,productionOrder} from './opponent-production.ts'
import {FieldCommander} from './opponent-field.ts'

type Plan = {
  base: Kind, supply: Kind, line: Kind, train: Kind[], altar?: Kind, rig?: Kind, tech: Kind[], shop?: Kind,
}
const plans: Record<Sc2Race, Plan> = {
  wc_human: {
    base:'wc3_htow', supply:'wc3_hhou', line:'wc3_hbar', altar:'wc3_halt', shop:'wc3_hvlt',
    train:['wc3_hfoo','wc3_hrif','wc3_hmpr','wc3_hsor','wc3_hspt','wc3_hkni','wc3_hgry','wc3_hmtm'],
    tech:['wc3_hbla','wc3_hlum','wc3_hars','wc3_harm','wc3_hgra'],
  },
  wc_orc: {
    base:'wc3_ogre', supply:'wc3_otrb', line:'wc3_obar', altar:'wc3_oalt', shop:'wc3_ovln',
    train:['wc3_ogru','wc3_ohun','wc3_orai','wc3_oshm','wc3_owyv','wc3_otau','wc3_ocat'],
    tech:['wc3_ofor','wc3_obea','wc3_osld','wc3_otto'],
  },
  wc_undead: {
    base:'wc3_unpl', supply:'wc3_uzig', line:'wc3_usep', altar:'wc3_uaod', rig:'wc3_ugol', shop:'wc3_utom',
    train:['wc3_ugho','wc3_ucry','wc3_unec','wc3_ugar','wc3_uabo','wc3_ufro','wc3_uobs','wc3_umtw'],
    tech:['wc3_ugrv','wc3_utod','wc3_uslh','wc3_ubon'],
  },
  wc_nightelf: {
    base:'wc3_etol', supply:'wc3_emow', line:'wc3_eaom', altar:'wc3_eate', shop:'wc3_eden',
    train:['wc3_earc','wc3_esen','wc3_edry','wc3_edoc','wc3_edot','wc3_echm','wc3_ebal'],
    tech:['wc3_edob','wc3_eaoe','wc3_eaow','wc3_edos'],
  },
  terran: {
    base:'sc2_command_center', supply:'sc2_supply_depot', line:'sc2_barracks', rig:'sc2_refinery',
    train:['sc2_marine','sc2_marauder','sc2_medivac','sc2_siege_tank','sc2_hellion','sc2_viking_fighter','sc2_banshee','sc2_thor'],
    tech:['sc2_factory','sc2_starport','sc2_engineering_bay','sc2_armory'],
  },
  zerg: {
    base:'sc2_hatchery', supply:'sc2_overlord', line:'sc2_spawning_pool', rig:'sc2_extractor',
    train:['sc2_zergling','sc2_roach','sc2_hydralisk','sc2_mutalisk','sc2_ultralisk'],
    tech:['sc2_roach_warren','sc2_hydralisk_den','sc2_infestation_pit','sc2_evolution_chamber','sc2_spire','sc2_ultralisk_cavern'],
  },
  protoss: {
    base:'sc2_nexus', supply:'sc2_pylon', line:'sc2_gateway', rig:'sc2_assimilator',
    train:['sc2_zealot','sc2_stalker','sc2_immortal','sc2_colossus','sc2_void_ray'],
    tech:['sc2_cybernetics_core','sc2_robotics_facility','sc2_robotics_bay','sc2_forge','sc2_stargate'],
  },
}

type Budget = {cost:number, gas?:number}
type Memory = {
  known: Map<number, Pos>
  checked: Map<string, number>
  progress: Map<number, {build:number, tick:number}>
  stalled: Map<string, Pos & {until:number}>
  expansion?: Expansion
  fleet?: IslandFleet
  field?: FieldCommander
}
const memories = new WeakMap<World, Map<number, Memory>>()
function memory(w: World, team: number) {
  let teams = memories.get(w)
  if (!teams) memories.set(w, teams = new Map())
  let state = teams.get(team)
  if (!state) teams.set(team, state = {known:new Map(),checked:new Map(),progress:new Map(),stalled:new Map(),fleet:localFleet(w)})
  return state
}

function nearest<T extends Pos>(list: readonly T[], p: Pos): T | undefined {
  let best: T | undefined, d = Infinity
  for (const item of list) {
    const gap = (item.x-p.x)**2 + (item.y-p.y)**2
    if (gap < d) {best = item; d = gap}
  }
  return best
}

function heroOrders(w: World, engine: Sc2Engine, team:number, ready:Actor[], enemies:Actor[],combatants:Actor[],allies:Actor[]) {
  let campaignFriends:Actor[]|undefined
  for (const unit of ready) {
    if (!unit.hero && !isAltar(unit.kind)) continue
    if(unit.scInTransit || unit.order?.action==='load' || w.heroes.casting(unit))continue
    const view=w.heroes.snapshot(unit,team)
    const actions = view?.actions.filter(a=>!a.disabled)
    if (!actions?.length) continue
    const cast = (ability:string, target?:SpellTarget) => engine.issue({
      ids:[unit.id], action:'ability', ability, target:target?.id, x:target?.x, y:target?.y,
    },team)
    const learn = actions.find(a=>a.id.startsWith('hero:revive:')) ?? learnChoice(unit,actions)
    if (learn) {cast(learn.id); continue}
    if (!unit.hero) continue
    if (unit.hp < unit.maxHp * .6) {
      const heal = actions.find(a=>a.id.startsWith('hero:use:') && /:(phea|pghe|hslv|shea)$/.test(a.id))
      if (heal) {cast(heal.id,heal.id.endsWith(':hslv')?unit:undefined); continue}
    }
    const enemy = nearest(enemies,unit)
    if (unit.kind==='wc3_Udea') {
      const rod=actions.find(a=>a.id.startsWith('hero:use:') && a.id.endsWith(':rnec'))
      if(rod && enemy && distance(unit,enemy)<360 &&
          w.heroes.corpsesFor(team).some(b=>distance(unit,b)<170)){
        cast(rod.id)
        continue
      }
      if(!enemy || distance(unit,enemy)>390){
        const sale=actions.find(a=>a.id.startsWith('hero:buy:') && a.id.endsWith(':rnec'))
        if(sale && !view?.actions.some(a=>a.id.startsWith('hero:use:') && a.id.endsWith(':rnec')) &&
           w.money[team]>=400)cast(sale.id)
      }
    }
    if(view?.immolation && (!enemy || distance(unit,enemy)>182)){
      const off=actions.find(a=>a.id==='hero:cast:AEim')
      if(off){cast(off.id);continue}
    }
    if(!enemy || distance(unit,enemy)>215){
      const pickup=actions.find(a=>a.id.startsWith('hero:loot:'))
      if(pickup){cast(pickup.id);continue}
    }
    if (!enemy || distance(unit,enemy) > 390) {
      const supply = actions.find(a=>a.id.startsWith('hero:buy:') && a.id.endsWith(':phea'))
      if (supply && w.money[team] > 500 && !actions.some(a=>a.id.startsWith('hero:use:') && a.id.endsWith(':phea'))) cast(supply.id)
    }
    if((unit.attackWindup || unit.scShot) && unit.hp>.38*unit.maxHp)continue
    if(unit.kind==='scx_hero_weaver' && view?.spinning)continue
    const spells=actions.filter(a=>a.id.startsWith('hero:cast:'))
      .sort((a,b)=>spellPriority(unit,b)-spellPriority(unit,a))
    for (const action of spells) {
      const id=action.id.slice('hero:cast:'.length),campaign=id.startsWith('scx_')
      const t=talent(id,action.level)
      if(!t || (!campaign && ['teleport','suicide','blink'].includes(t.effect)) || (t.effect==='sacrifice' && id!=='AUdp'))continue
      // Avoid repeatedly toggling off an active Overdrive or an escape cloak.
      if(campaign && action.cost===0 && t.mana>0)continue
      const friends=campaign?(campaignFriends??=ready.concat(allies.filter(b=>b.team!==team && b.ready &&
        isPresent(b) && w.isAlly(team,b.team) && w.sees(team,b)))):ready
      const target=heroTarget(w,unit,id,t,friends,enemies,combatants)
      if(!target)continue
      const energy=unit.energy
      cast(action.id,campaign&&action.targeting==='point'?{x:target.x,y:target.y}:target)
      if(unit.abilityCds.has(action.id) || w.heroes.casting(unit) || unit.energy<energy)break
    }
  }
}

/** Scout public starts, then public resource sites. Never read the hidden
 * assignment of players to starts or chase a building through the fog. */
function fieldOrders(w:World, engine:Sc2Engine, team:number, state:Memory, army:Actor[], bases:Actor[],
  enemies:Actor[], deposits:Actor[], profile:AiProfile) {
  const commander = state.field ??= new FieldCommander()
  commander.step(w,engine,team,state,army,bases,enemies,deposits,profile)
}

function canReachSite(w:World, worker:Actor, target:Pos, kind:Kind, scReach=40):boolean {
  if (worker.route.stuck > 12) return false
  const wisp = worker.kind==='wc3_ewsp' && isWispBuilding(kind)
  // A wisp must enter the unstarted foundation. Other WC workers may
  // construct from its current perimeter, even if room for an upgrade is reserved.
  const reach = wisp ? 16 : isWc3Kind(kind) ? wallRadius(kind)+26 : D[kind].r+scReach
  const tolerance = isWc3Kind(kind) ? 0 : 32
  if (distance(worker,target) <= reach + (isWc3Kind(kind) ? 0 : 8)) return true
  const path = w.nav.route(worker,target,[],0,obstaclePaddingFor(worker))
  const end = path.at(-1)
  return !!end && distance(end,target) <= reach + tolerance
}

function recordStalledSite(state:Memory, site:Pos, until:number):void {
  const key = Math.round(site.x / 24) + ',' + Math.round(site.y / 24)
  state.stalled.set(key,{x:site.x,y:site.y,until})
}

function siteRecentlyStalled(state:Memory, p:Pos, radius:number, tick:number):boolean {
  for (const [key,entry] of state.stalled) {
    if (entry.until <= tick) state.stalled.delete(key)
    else if (distance(p,entry) < radius + 30) return true
  }
  return false
}

function maintainConstruction(w:World, engine:Sc2Engine, team:number, state:Memory, own:Actor[], builders:Actor[]) {
  for (const [id] of state.progress) if (!own.some(a=>a.id===id && !a.ready)) state.progress.delete(id)
  const human = w.teamRaces[team] === 'wc_human'
  for (const site of own) {
    if (site.ready || !D[site.kind].building) continue
    const activeBuilders = own.filter(a=>a.order?.action==='build' && a.order.target===site.id)
    if (human && activeBuilders.length===1 && site.started && site.build>.05 && site.build<.85 &&
        (site.kind==='wc3_hbar' || townHall(site.kind)) &&
        w.money[team]>=260 && (w.gas[team]>=80 || trainingGas(site.kind,w.rules)===0)) {
      const helper = nearest(builders.filter(a=>a.kind==='wc3_hpea' && a.order?.action!=='build' &&
        distance(a,site)<360 && !state.fleet?.across(a,site) && canReachSite(w,a,site,site.kind,36)),site)
      if (helper) engine.issue({ids:[helper.id],action:'harvest',target:site.id},team)
    }
    const prev = state.progress.get(site.id)
    if (!prev || prev.build !== site.build) {
      state.progress.set(site.id,{build:site.build,tick:w.tick})
      continue
    }
    const age = w.tick-prev.tick
    if (age >= 22*HZ) {
      engine.issue({ids:[site.id],action:'cancel'},team)
      recordStalledSite(state,site,w.tick + 75*HZ)
      continue
    }
    if (age < 4*HZ || activeBuilders.length) continue
    const builder = nearest(builders.filter(a=>(a.kind==='wc3_hpea' || a.kind==='sc2_scv') &&
      !state.fleet?.across(a,site) && canReachSite(w,a,site,site.kind,36)),site)
    if (builder) engine.issue({ids:[builder.id],action:'harvest',target:site.id},team)
  }
}

function place(w:World, engine:Sc2Engine, team:number, known:Actor[], builders:Actor[], anchor:Pos, kind:Kind,
  state:Memory):boolean {
  const radius = placementRadius(kind)
  const gas = isGasExtractorKind(kind)
  const allyTeams = w.allyTeamsOf(team)
  // Prefer a free, path-reachable worker to one already attached to a mine or
  // carrying a shipment. Exclude workers trapped inside sealed pockets.
  const builderFor=(p:Pos)=>{
    const candidates=builders.filter(a=>a.order?.action!=='build' && !state.fleet?.across(a,p) &&
      canReachSite(w,a,p,kind))
    const cost=(a:Actor)=>distance(a,p)+(a.harvester?.boundSource?200:0)+
      (a.harvester?.cargo || a.harvester?.gasCargo ? 140:0)
    return candidates.sort((a,b)=>cost(a)-cost(b) || a.id-b.id)[0]
  }
  const bearing = detAtan2(w.nav.height/2-anchor.y,w.nav.width/2-anchor.x)
  // A refinery on the far side of a mineral arc can be 640 units away.
  // Keep the corridor from the hall clear even between two harvest trips.
  const lanes = known.filter(a => (isGasExtractorKind(a.kind) && a.team === team ||
    a.resource?.openingFor === team || a.resource?.appearance === 'mineral') &&
    distance(a,anchor) < 725)
  function obstructs(p:Pos) {
    return lanes.some(target => {
      const dx = target.x-anchor.x, dy = target.y-anchor.y
      const fraction = ((p.x-anchor.x)*dx + (p.y-anchor.y)*dy)/(dx*dx+dy*dy || 1)
      if (fraction < 0 || fraction > 1) return false
      return (p.x-anchor.x-dx*fraction)**2 + (p.y-anchor.y-dy*fraction)**2 < (radius+38)**2
    })
  }
  const resourceBlocked = (p:Pos) => !gas && !townHall(kind) &&
    known.some(a=>a.resource && distance(a,p) < radius + (a.resource.radius + (a.resource.appearance === 'tree' ? 28 : 48)))
  const crowded = (p:Pos, minGap:number) => !gas && !townHall(kind) && minGap > 12 &&
    known.some(a=>!a.resource && a.hp>0 && !a.flying && D[a.kind].building &&
      a.kind!=='sc2_supply_depot_lowered' && a.kind!=='sc2_creep_tumor' && (!a.uprooted || a.rootTicks>0) &&
      distance(a,p) < radius + footprintRadius(a) + minGap)
  // A producer needs at least one ground-unit slot immediately beyond its
  // footprint. Preview that opening with the same reserved radii used for
  // placement, including buildings which have not started construction yet.
  const solid = known.filter(a=>a.hp>0 && !a.flying && (!a.mobile || a.uprooted && a.rootTicks>0) &&
    a.kind!=='sc2_supply_depot_lowered' && a.kind!=='sc2_creep_tumor')
  const outputRadius = (k:Kind) => isWc3Kind(k) && D[k].building ? Math.max(0,
    ...sc2TrainList(k).filter(({kind:unit})=>isWc3Kind(unit) && !WC3_UNIT_SPECS[unit].flying).map(({kind:unit})=>D[unit].r)) : 0
  const producers = solid.filter(a=>a.team===team).map(a=>({a,r:outputRadius(a.kind)})).filter(({r})=>r>0)
  const exitRadius = outputRadius(kind)
  const terrain = hasRelief(w.map) ? stormRegion(w.map) : undefined
  const rocks = terrain?.vents.length
    ? mapLayout(w.map).rocks.filter(rk => !terrain.vents.some(v => distance(v, rk) < 16))
    : mapLayout(w.map).rocks
  const clearExit = (center:Pos, buildingRadius:number, unitRadius:number, newSite?:Pos) => {
    const clearance = exitClearance(unitRadius)
    const toward = {x:w.nav.width/2,y:w.nav.height/2}
    for (const q of exitCandidates(center,buildingRadius,unitRadius,toward)) {
      if (q.x<clearance || q.y<clearance || q.x>w.nav.width-clearance || q.y>w.nav.height-clearance) continue
      if (newSite && distance(q,newSite)<radius+clearance) continue
      if (solid.some(a=>a!==center && distance(a,q)<(a.resource?.radius??placementRadius(a.kind))+clearance)) continue
      if (terrain && !terrain.walkable(q,clearance)) continue
      if (w.map==='coastal' && !coastalWalkable(q,clearance)) continue
      if (rocks.some(a=>distance(a,q)<a.r+clearance)) continue
      return true
    }
    return false
  }
  const footprint = (p:Pos, reserveAddon:boolean) => {
    if(state.fleet?.across(anchor,p))return false
    const addon=reserveAddon && (kind==='sc2_barracks' || kind==='sc2_factory' || kind==='sc2_starport')
    // Keep an unoccupied attachment socket even before either lab is paid for.
    if(reserveAddon && known.some(a=>a.team===team && !a.addonId &&
      (a.kind==='sc2_barracks' || a.kind==='sc2_factory' || a.kind==='sc2_starport') &&
      distance(p,{x:a.x+84,y:a.y+14})<radius+D.sc2_tech_lab.r+12))return false
    if(addon && !siteAllowed('sc2_tech_lab',{x:p.x+84,y:p.y+14},known,team,w.map,w.creep,false,w.visionRemnants,allyTeams))return false
    if (!siteAllowed(kind,p,known,team,w.map,w.creep,false,w.visionRemnants,allyTeams,w.blightZones,w.blight.snapshot(w,team))) return false
    if (exitRadius && !clearExit(p,wallRadius(kind),exitRadius)) return false
    if (producers.some(({a,r})=>distance(a,p)<placementRadius(a.kind)+radius+2*r+40 &&
      clearExit(a,wallRadius(a.kind),r) && !clearExit(a,wallRadius(a.kind),r,p))) return false
    return true
  }
  const pylons = isSc2ProtossKind(kind) && !gas && !townHall(kind) && kind!=='sc2_pylon'
    ? known.filter(a=>a.team===team && a.kind==='sc2_pylon' && a.ready)
        .sort((a,b)=>distance(a,anchor)-distance(b,anchor))
    : []
  const anchorActor = known.find(a => a.x===anchor.x && a.y===anchor.y && (a.resource || (D[a.kind].building && !a.flying && !a.uprooted)))
  const anchorRadius = anchorActor ? anchorActor.resource?.radius ?? placementRadius(anchorActor.kind) : 0
  const rings = townHall(kind)
    ? (anchorActor?.resource?.tightSite ? [210,244,278,304] : [278,296,314,330])
    : [152,198,246,302,360,419]
  // Extend the search around larger WC foundations without reducing the
  // original corridor gap or changing the search order on smaller sites.
  const extra = isWc3Kind(kind) ? Math.max(0,radius + anchorRadius + (townHall(kind) ? 12 : 42) - rings[0]) : 0
  const sites = gas ? [0] : [...new Set([...rings,...rings.map(ring=>ring+extra)])].sort((a,b)=>a-b)
  for (const [minGap, reserveAddon] of (gas || townHall(kind) ? [[12,false]] : [[42,true],[24,false]]) as [number,boolean][]) {
    // On a wooded start a pylon can power a crescent that town-centred rings
    // miss. Enforce the same corridor and tree clearance as other factions so
    // Protoss never walls its own Gateway output into a dead-end pocket.
    for (const node of pylons) {
      const firstRing = Math.min(204, radius + D.sc2_pylon.r + Math.max(16, minGap))
      for (const ring of [firstRing, 148, 180, 206]) {
        for (let i=0;i<24;i++) {
          const angle=bearing + i*Math.PI/12
          const p={x:Math.round(node.x+ring*detCos(angle)),y:Math.round(node.y+ring*detSin(angle))}
          if(obstructs(p) || resourceBlocked(p) || crowded(p,minGap) || siteRecentlyStalled(state,p,radius,w.tick))continue
          if(!footprint(p,reserveAddon))continue
          const builder=builderFor(p)
          if(builder && engine.reserveBuild([builder],kind,p,team))return true
        }
      }
    }
    for (const ring of sites) {
      for (let n=0;n<(gas?1:24);n++) {
        const angle = bearing + Math.PI / 2 + n * Math.PI / 12
        const p = {x:Math.round(anchor.x + ring * detCos(angle)),y:Math.round(anchor.y + ring * detSin(angle))}
        if (!gas && !townHall(kind) && obstructs(p)) continue
        if (!gas && siteRecentlyStalled(state,p,radius,w.tick)) continue
        if (resourceBlocked(p) || crowded(p,minGap)) continue
        if (!footprint(p,reserveAddon)) continue
        const builder = builderFor(p)
        if (!builder) continue
        if (engine.reserveBuild([builder],kind,p,team)) return true
      }
    }
  }
  return false
}

export function assignGatherers(w:World, engine:Sc2Engine, team:number, resources:Actor[], miners:Actor[], bases:Actor[],fleet?:IslandFleet) {
  if (!miners.length || !bases.length) return
  // Expansion workers cannot walk across water to balance the main.
  // Issue orders against the bases and work sites on their own shore.
  if (fleet) {
    const crews:Actor[][]=[]
    for (const unit of miners) {
      const crew=crews.find(c=>!fleet.across(c[0],unit))
      if (crew) crew.push(unit)
      else crews.push([unit])
    }
    for (const crew of crews) {
      const local=(a:Actor)=>!fleet.across(a,crew[0])
      const halls=bases.filter(local)
      if (halls.length) assignGatherers(w,engine,team,resources.filter(local),crew,halls)
    }
    return
  }
  const wc = w.rules === 'warcraft'
  const nightElf = w.teamRaces[team] === 'wc_nightelf'
  const deposits = resources.filter(a=>a.kind!=='sc2_mineral' && a.hp>0 && !a.unsummoning && a.geyserReserve > 0)
  const scatter = resources.filter(a=>a.kind==='sc2_mineral' && a.hp>0 && a.resource?.role !== 'none' &&
    (wc || a.resource?.appearance !== 'tree'))
  const load = new Map<number,number>()
  const count = (a:Actor) => load.get(a.id) ?? 0
  const ordinary = miners.filter(a=>a.kind!=='wc3_ugho')
  const cutters = miners.filter(a=>a.kind==='wc3_ugho')
  // Travelling harvesters leave a slot vacant on every return journey.
  // Stationary workers stay in one slot until reassigned.
  const undead = w.teamRaces[team] === 'wc_undead'
  const channels = nightElf || undead
  const limit = depositSlots(w.rules) + (channels ? 0 : wc ? 6 : 2)
  const slots=(a:Actor)=>a.kind==='sc2_mineral' ? (wc || nightElf ? 1 : 2) :
    Math.min(limit,Math.ceil(a.geyserReserve/(wc ? 10 : 4)))
  const capacity=deposits.reduce((sum,a)=>sum+slots(a),0)
  // Opening cash alone does not indicate a shortage.
  const short=w.tick>=30*HZ && w.gas[team]<125 && w.money[team]>=240
  const ample=w.gas[team]>=200 && w.money[team]<180
  // Move at most one additional worker for a budget imbalance. Under SC
  // rules a cutting ghoul already contributes to the primary mineral line.
  const n=ordinary.length
  const gasCap=bases.length>1 && w.gas[team]<180 ? 5 : 3
  const baseCrew=wc ? Math.min(bases.length>1 && w.gas[team]<180 ? 5 : 3,Math.max(1,Math.floor(n/4)))
    : Math.min(gasCap,Math.max(1,Math.floor(miners.length/3)))
  const primaryFloor=n===1 && short ? 0 : Math.min(n,Math.max(0,(n>=4 ? 2 : 1)-(wc ? 0 : cutters.length)))
  const rawSecondary=!wc && w.tick<30*HZ && miners.length<=6 && w.gas[team]>=50 ? 0 :
    !wc && w.gas[team]>=400 && w.money[team]<350 ? 0 :
    !wc && w.gas[team]>=260 && w.money[team]<300 ? 1 :
    wc && w.gas[team]>=420 && w.money[team]<240 ? 1 :
    Math.max(1,baseCrew+(short ? 1 : ample ? -1 : 0))
  const secondary=Math.min(n-primaryFloor,rawSecondary)
  const mining=Math.min(capacity,wc ? (undead ? n : n-secondary) : secondary)
  const current = (u:Actor) => u.order?.action === 'harvest' ? w.find(u.order.target) : undefined
  const priority=(u:Actor)=>{
    const h=u.harvester
    if (h?.boundSlot!==undefined) return 5
    if (h?.chopping) return 4
    if (h?.activelyWorking) return 3
    return h?.cargo || h?.gasCargo ? 2 : 1
  }
  const role=(unit:Actor)=>{
    const old=current(unit)
    if (!old) return 0
    return deposits.includes(old) ? priority(unit) : -priority(unit)
  }
  ordinary.sort((a,b)=>role(b)-role(a))
  const mineCrew=new Set(ordinary.slice(0,mining))
  const waiting:Actor[]=[]
  // Reserve all valid ongoing jobs first. Otherwise an earlier idle worker
  // can steal a later wisp's tree or force a channel to restart every second.
  for (const unit of [...ordinary,...cutters].sort((a,b)=>priority(b)-priority(a))) {
    const old=current(unit)
    const held=old && (mineCrew.has(unit) ? deposits : scatter).includes(old) &&
      count(old)<slots(old) && harvestApproach(w,unit,old)
    if (held && old) load.set(old.id,count(old)+1)
    else waiting.push(unit)
  }
  for (const unit of waiting) {
    const pick=(mine:boolean)=>{
      if (mine ? unit.kind==='wc3_ugho' : wc && unit.kind==='wc3_uaco') return
      const choices:{a:Actor,score:number}[]=[]
      for (const a of mine ? deposits : scatter) {
        if (count(a)>=slots(a)) continue
        const base=nearest(bases,a)
        if (!base) continue
        const wrongMaterial=!mine && (a.resource?.appearance==='tree')!==(isWc3Kind(unit.kind) && wc)
        const score=distance(a,unit)+distance(a,base)*.7+count(a)*200+(wrongMaterial ? 350 : 0)
        choices.push({a,score})
      }
      choices.sort((a,b)=>a.score-b.score)
      return choices.find(({a})=>harvestApproach(w,unit,a))?.a
    }
    const mine=mineCrew.has(unit)
    const next=pick(mine) ?? pick(!mine)
    if (!next) continue
    load.set(next.id,count(next)+1)
    if (current(unit)!==next) engine.issue({action:'harvest',ids:[unit.id],target:next.id},team)
  }
}

/** Workers scout the public deposit before choosing an expansion footprint.
 * Abort contested or unreachable attempts without a synthetic spawn. */
function expand(w:World, engine:Sc2Engine, team:number, state:Memory, plan:Plan, known:Actor[],
  bases:Actor[], builders:Actor[], deposits:Actor[], enemies:Actor[]):boolean {
  if (bases.length >= 3 || !builders.length) return false
  let active = state.expansion
  if (!active) {
    // An unscouted start is an assault/scout objective, not a free mine.
    // Never infer whether another seat actually occupied that public start.
    const starts = state.fleet ? mapLayout(w.map).starts : []
    const homeReach = w.rules==='warcraft' || w.localCrosscraft?.source==='warcraft' ? 336 : 704
    const sites = deposits.filter(p=>{
      if(!p.geyserReserve || state.fleet && !state.fleet.canExpand && !builders.some(a=>!state.fleet!.across(a,p)))return false
      if (known.some(a=>townHall(a.kind) && distance(a,p)<715)) return false
      if (starts.some(s=>distance(s,p)<=homeReach && !w.sees(team,s))) return false
      if (enemies.some(a=>!a.camp && distance(a,p)<280)) return false
      const last = state.checked.get('mine:'+p.x+','+p.y)
      return last===undefined || w.tick-last > 90*HZ
    })
    const localSites=sites.filter(p=>builders.some(a=>!state.fleet?.across(a,p)))
    const routeDistance=(from:Pos,to:Actor)=>{
      const probe=builders.find(a=>!state.fleet?.across(a,to))
      if(!probe)return distance(from,to)
      const path=w.nav.route(from,to,[],0,obstaclePaddingFor(probe))
      if(!path.length)return distance(from,to)+9999
      let sum=0,prev:Pos=from
      for(const wp of path){sum+=distance(prev,wp);prev=wp}
      const end=path.at(-1)!
      return sum+(distance(end,to)>160?9999:0)
    }
    let target:Actor|undefined,walkSpan=0
    if(localSites.length){
      const ranked=localSites.map(p=>({p,d:routeDistance(bases[0],p)})).sort((a,b)=>a.d-b.d)
      target=ranked[0]?.p
      walkSpan=ranked[0]?.d ?? 0
    }else{
      target=nearest(sites,bases[0])
      walkSpan=target ? distance(bases[0],target) : 0
    }
    if (!target) return false
    const builder = nearest(builders.filter(a=>!state.fleet?.across(a,target)),target) ??
      nearest(builders.filter(a=>isPresent(a) && !state.fleet?.across(a,bases[0])),target)
    if(!builder)return false
    const overseas=state.fleet?.across(builder,target)
    const walkBudgetSec=Math.max(65,Math.min(160,Math.round(Math.min(4800,walkSpan)/34+35)))
    active = {point:{x:target.x,y:target.y},builder:builder.id,until:w.tick+(overseas?180:walkBudgetSec)*HZ}
    state.expansion = active
  }
  const builder = builders.find(a=>a.id===active!.builder)
  if (!builder) return false
  const {point} = active
  if(state.fleet?.across(builder,point))return false
  if (enemies.some(a=>a.camp && distance(a,point)<335)) {
    if (distance(builder,point)<325 && !state.fleet?.across(builder,bases[0])) {
      const span = Math.max(1, distance(point,bases[0]))
      const staging = {
        x: Math.round(point.x + (bases[0].x - point.x) * 365 / span),
        y: Math.round(point.y + (bases[0].y - point.y) * 365 / span),
      }
      if (!builder.order || builder.order.action!=='move' || distance({x:builder.order.x??0,y:builder.order.y??0},staging)>32) {
        engine.issue({ids:[builder.id],action:'move',...staging},team)
      }
    }
    return false
  }
  if (distance(builder,point)>305) {
    if (builder.order?.action!=='move') engine.issue({ids:[builder.id],action:'move',...point},team)
    return false
  }
  if (!place(w,engine,team,known,[builder],point,plan.base,state)) return false
  state.expansion = undefined
  return true
}

/** One decision per second. Commit spending only via normal unit actions.
 * Each unmet milestone protects its own cost from discretionary production. */
export function stepCrossAi(w:World,engine:Sc2Engine,team:number,profile:AiProfile):void {
  if (w.tick % HZ !== 0 || !w.rules || profile==='none') return
  const state = memory(w,team)
  const race = w.teamRaces[team], plan = plans[race], wc = w.rules==='warcraft'
  const own = w.actorsForTeam(team).filter(a=>a.hp>0)
  const ready = own.filter(a=>a.ready && isPresent(a))
  const bases = ready.filter(a=>townHall(a.kind) && !a.uprooted && !a.flying)
  const base = bases[0]
  // An entangled wisp is deliberately exempt from attacks and spells.
  // It still occupies a real economic slot and can leave to build or harvest.
  const workers = own.filter(a=>a.ready && isSc2WorkerKind(a.kind) &&
    (isPresent(a) || a.kind==='wc3_ewsp' && a.harvester?.inEntangledMine))
  const harvesters = workers.filter(a=>a.order?.action!=='build' && !a.uncommandable)
  const neutrals=w.actorsForTeam(2)
  const physical = neutrals.filter(a=>a.hp>0 && !!a.resource)
  const deposits = physical.filter(a=>a.kind==='sc2_geyser')
  const enemies = w.actors.filter(a=>w.isEnemy(team,a.team) && w.canTarget(team,a))
  const ghouls = ready.filter(a=>a.kind==='wc3_ugho')
  const necropolis=wc && race==='wc_undead'
  const undead=race==='wc_undead'
  const swarm=race==='zerg'
  // One Ghoul keeps the lumber line alive. A second helps only when timber
  // is short and there is still a combat escort. Keep occupied cutters first.
  const extra=necropolis && ghouls.length>=4 && w.gas[team]<140
  const chopping=(a:Actor)=>Number(a.order?.action==='harvest' || !!a.harvester?.gasCargo)
  const cutters=race==='wc_undead'?ghouls.sort((a,b)=>chopping(b)-chopping(a)).slice(0,extra?2:1):[]
  const fleet=state.fleet
  const army = ready.filter(a=>military(a) && !cutters.includes(a) && !a.uncommandable && !a.morphTarget &&
    (!transport(a) || !fleet && a.kind==='sc2_medivac') && !D[a.kind].building)
  const allies = w.allyTeamsOf(team).flatMap(t=>w.actorsForTeam(t)).filter(a=>a.hp>0)
  const known = [...allies,...physical,...enemies,...neutrals.filter(a=>!a.resource && a.hp>0 && w.sees(team,a))]
  const structuresSeen=enemies.filter(a=>D[a.kind].building && isCombatTeam(a.team))
  for(const [id,p] of state.known){
    if(w.sees(team,p) && !structuresSeen.some(a=>a.id===id))state.known.delete(id)
  }
  for(const a of structuresSeen)state.known.set(a.id,{x:a.x,y:a.y})
  // A passenger is absent from ready until the actual unload. Expire the
  // effort once, even if this tick cannot afford a new hall or has no army.
  const active=state.expansion
  if(active){
    const worker=own.find(a=>a.id===active.builder)
    if(!worker || !base || w.tick>=active.until || enemies.some(e=>!e.camp && distance(e,active.point)<280)){
      state.checked.set('mine:'+active.point.x+','+active.point.y,w.tick)
      state.expansion=undefined
      if(worker && base && isPresent(worker) && worker.order?.action==='move' && !fleet?.across(worker,base)){
        engine.issue({ids:[worker.id],action:'move',x:base.x,y:base.y},team)
      }
    }
  }
  fleet?.step(w,engine,team,bases,ready,army,state.known,known,enemies,state.expansion,profile==='macro')
  const free=(a:Actor)=>!fleet?.assigned.has(a.id)
  if (profile!=='macro') {
    const combatants=army.filter(a=>free(a)&&!a.scInTransit&&!a.scShot)
    heroOrders(w,engine,team,ready.filter(free),enemies,combatants,allies)
    if(combatants.length)combatOrders(w,engine,team,combatants,enemies,ready)
    fieldOrders(w,engine,team,state,combatants,bases,enemies,deposits,profile)
  }
  if (profile==='tactical') return
  if (!base) {
    const surviving = ready.find(a=>D[a.kind].building)
    if (surviving && !own.some(a=>townHall(a.kind))) {
      place(w,engine,team,known,harvesters,surviving,plan.base,state)
    }
    return
  }
  const rigs = known.filter(a=>isGasExtractorKind(a.kind))
  const local = (a:Actor) => bases.some(b=>distance(a,b)<730 && !fleet?.across(a,b))
  const resources = physical.filter(a=>local(a) && (a.kind==='sc2_mineral' ||
    !plan.rig && !rigs.some(b=>b.hostGeyserId===a.id)))
  resources.push(...rigs.filter(a=>a.team===team && (a.ready || a.kind==='wc3_egol')))
  const available = harvesters.filter(a=>free(a) && a.id!==state.expansion?.builder)
  const miners = available.filter(a=>!a.order || a.order.action==='harvest' || a.order.action==='hold')
  assignGatherers(w,engine,team,resources,[...miners,...cutters.filter(free)],bases,fleet)
  maintainConstruction(w,engine,team,state,own,available)

  const structures = own.filter(a=>D[a.kind].building)
  const building = structures.filter(a=>!a.ready)
  const owned = new Set<string>(ready.map(a=>a.kind))
  owned.add('rule:'+w.rules)
  const has = (kind:Kind) => own.some(a=>a.kind===kind || a.eggTarget===kind ||
    a.morphTarget===kind || a.factory?.jobs.includes(kind))
  const unlocked = (kind:Kind) => !isSc2Kind(kind) || sc2PrereqMet(SC2_TERRAN_STATS[kind].prereq,owned)
  const train = (kind:Kind) => {
    if (!unlocked(kind)) return false
    // A brood uses larvae, not the hatchery's queen production slot.
    const brood=isSc2ZergKind(kind) && !isHero(kind) && kind!=='sc2_queen'
    const producers = ready.filter(a=>a.factory && (brood || !a.factory.jobs.length) &&
      (brood || !a.morphTarget) && !a.revival && !a.uprooted && !a.flying &&
      !(isWc3Kind(a.kind) && (a.researchJob || a.unsummoning)) &&
      sc2TrainList(a.kind,w.rosterFor(team),w.campaignEnabledTech,w.upgrades[team]).some(item=>item.kind===kind))
    if (isSc2WorkerKind(kind) && producers.length>1) {
      const nearby = (hall:Actor) => workers.filter(a=>distance(a,hall)<620).length
      producers.sort((a,b)=>nearby(a)-nearby(b))
    }
    return producers.length>0 && engine.enqueueTrain(producers,kind,team)
  }
  const budgetFor=(kind:Kind):Budget=>({cost:trainingCost(kind,w.rules),gas:trainingGas(kind,w.rules)})
  let gold = 0, lumber = 0
  const affordable = (budget:Budget) => budget.cost <= Math.max(0,w.money[team]-gold) &&
    (budget.gas ?? 0) <= Math.max(0,w.gas[team]-lumber)
  function reserve(budget:Budget) {
    gold = Math.max(gold,budget.cost)
    lumber = Math.max(lumber,budget.gas ?? 0)
  }
  if(fleet?.reserve)reserve(budgetFor(fleet.reserve))
  let placed = false
  function build(kind:Kind, anchor:Actor = base) {
    // An altar and barracks under construction must not block the house
    // needed for either queue. A new site still requires an actual builder.
    if (placed || !unlocked(kind) || building.length >= (kind===plan.supply || kind===plan.line ? 3 : 2)) return
    const price = budgetFor(kind)
    if (!affordable(price)) {reserve(price); return}
    placed = place(w,engine,team,known,available,anchor,kind,state)
    if (!placed && race==='protoss' && kind!=='sc2_pylon' && !isGasExtractorKind(kind) && !townHall(kind) &&
        !own.some(a=>a.kind==='sc2_pylon' && !a.ready) && affordable(budgetFor('sc2_pylon'))) {
      placed = place(w,engine,team,known,available,anchor,'sc2_pylon',state)
    }
  }

  // A second builder may work while the supply site or altar is underway.
  const {cap,pop} = w.population(team)
  const spare=cap-pop
  const force=lineFood(army)
  const defending=enemies.some(e=>isCombatTeam(e.team) && D[e.kind].damage>0 &&
    bases.some(h=>distance(e,h)<510))
  if (race==='wc_orc') {
    for (const burrow of ready) {
      if (burrow.kind!=='wc3_otrb') continue
      const raided=enemies.some(e=>isCombatTeam(e.team) && D[e.kind].damage>0 && distance(e,burrow)<330)
      if (raided && !burrow.cargoIds.length) engine.issue({ids:[burrow.id],action:'ability',ability:'battle_stations'},team)
      else if (!raided && burrow.cargoIds.length &&
          !enemies.some(e=>isCombatTeam(e.team) && D[e.kind].damage>0 && distance(e,burrow)<420)) {
        engine.issue({ids:[burrow.id],action:'ability',ability:'burrow_exit'},team)
      }
    }
  } else if (race==='wc_human') {
    for (const hall of bases) {
      if (hall.kind!=='wc3_hkee' && hall.kind!=='wc3_hcas' && !(hall.kind==='wc3_htow' && hall.startingHall)) continue
      const raiderFood=lineFood(enemies.filter(e=>isCombatTeam(e.team) && !e.flying && D[e.kind].damage>0 && distance(e,hall)<300))
      const guardFood=lineFood(army.filter(a=>distance(a,hall)<390))
      if (raiderFood>=3 && raiderFood>guardFood+1 && !own.some(a=>a.kind==='wc3_hmil')) {
        engine.issue({ids:[hall.id],action:'ability',ability:'hero:cast:Amic'},team)
      } else if (own.some(a=>a.kind==='wc3_hmil' && distance(a,hall)<420) &&
          !enemies.some(e=>isCombatTeam(e.team) && D[e.kind].damage>0 && distance(e,hall)<380)) {
        engine.issue({ids:[hall.id],action:'ability',ability:'back_to_work'},team)
      }
    }
  }
  const trainable=(k:Kind)=>unlocked(k) && affordable(budgetFor(k))
  const altar = wc ? plan.altar ?? scHeroBuildingsFor(race)[0] : undefined
  const firstHero = !!altar && !w.heroes.hasHero(team)
  const recruit = altar && (isWc3Kind(altar)
    ? sc2TrainList(altar).find(t=>isHero(t.kind) && w.heroes.canTrain(team,t.kind))?.kind
    : campaignRecruit(w,team,altar,profile,firstHero,army,enemies))
  const heroFood=firstHero && recruit ? D[recruit].pop : 0
  const pendingSupply=own.some(a=>a.kind===plan.supply && !a.ready || a.eggTarget===plan.supply)
  const safety=Math.max(5,trainingFood(plan.train[0])+3)
  const supplyNeeded=cap<(wc?100:200) && spare-heroFood<safety && !pendingSupply
  // Acolytes occupy their own five mine slots. Replace the missing miners
  // while the altar and ziggurat are being summoned, before optional tech.
  if (necropolis && workers.length<5 && spare>0 && !hasPendingWorker(own,'wc3_uaco') &&
      (workers.length<4 || has(plan.supply))) train('wc3_uaco')
  if (altar && !has(altar)) build(altar)
  if (recruit && firstHero && owned.has(altar) && spare>=heroFood) train(recruit)
  if (supplyNeeded && race==='zerg') {
    if (!train(plan.supply)) reserve(budgetFor(plan.supply))
  } else if (race!=='zerg' && (supplyNeeded || !has(plan.supply) &&
      (race==='protoss' || race==='terran' || !wc))) build(plan.supply)
  if (!has(plan.line)) build(plan.line)

  // A long-range gas outlet can be outside opening sight. Walk a scout
  // worker there, then let reserveBuild perform the full placement check.
  for (const hall of bases) {
    if (!plan.rig || (placed && !isLifeTree(hall.kind))) continue
    if (rigs.some(a=>a.team===team && a.geyserReserve>0 && distance(hall,a)<=704)) continue
    const vent = nearest(deposits.filter(d=>distance(hall,d)<=704 && !fleet?.across(hall,d) && d.geyserReserve>0 &&
      !rigs.some(r=>r.hostGeyserId===d.id)),hall)
    if (!vent) continue
    if (!w.sees(team,vent)) {
      const scout = nearest(available.filter(a=>!fleet?.across(a,vent)),vent)
      if (scout && scout.order?.action!=='move' && scout.order?.action!=='build') {
        engine.issue({ids:[scout.id],action:'move',x:vent.x,y:vent.y},team)
      }
    } else if (isLifeTree(hall.kind)) {
      engine.issue({ids:[hall.id],action:'ability',ability:'hero:cast:Aent',target:vent.id},team)
    } else build(plan.rig,vent)
  }

  const workerKind = sc2TrainList(base.kind).find(t=>isSc2WorkerKind(t.kind))?.kind
  const workerTarget = wc ? (race==='wc_undead' ? 5 : race==='wc_nightelf' ? 11 : 14) : 15
  const existing = own.filter(a=>isSc2WorkerKind(a.kind)).length
  const target = workerTarget + (bases.length-1)*(wc ? 5 : 8)
  // Drones disappear when starting each new structure. Recover the mineral
  // line before another discretionary building competes for the same larva.
  const lowWorkers = existing < (necropolis ? 5 : swarm ? 11 : wc ? 9 : 11)
  const roomForWorker=spare>heroFood || (spare>0 && pendingSupply && !owned.has(altar??plan.base))
  if (workerKind && lowWorkers && existing<target && roomForWorker && !hasPendingWorker(own,workerKind) &&
      (existing<4 || trainable(workerKind))) train(workerKind)
  if (race==='wc_undead' && wc && !ghouls.length && !has('wc3_ugho')) train('wc3_ugho')

  // Use completed regular food, not headcount. An egg's two Zerglings,
  // two Grunts, and a lone level-one hero are very different escorts.
  const counts=(k:Kind)=>own.reduce((n,a)=>n+(a.kind===k ? 1 : a.eggTarget===k ? a.eggCount :
    a.factory?.jobs.includes(k) ? trainingCount(k) : 0),0)
  // The crypt is also the research site. Request Cannibalize before
  // filling the next slot, once the army can survive its 15-second pause.
  if (necropolis && owned.has('wc3_ugrv') && !defending && force>=4 &&
      !w.upgrades[team].has('Ruac') && !own.some(a=>a.researchJob==='Ruac')) {
    const crypt=ready.find(a=>a.kind===plan.line && !a.researchJob && !a.factory?.jobs.length)
    if(crypt && affordable(SC2_UPGRADES.Ruac))engine.startResearch([crypt],'Ruac',team)
  }
  const firstTech=plan.tech[0]
  const incomingAir=enemies.some(a=>isCombatTeam(a.team) && a.flying && D[a.kind].damage>0)
  if (necropolis && has(plan.line) && !has(firstTech) && !defending && ghouls.length>=2) build(firstTech)
  if (swarm && owned.has(plan.line) && !has(firstTech) && !defending && counts('sc2_zergling')>=4) build(firstTech)
  // A facility must actually be able to train the missing role. Never hold
  // money for an unbuilt prerequisite or an unreachable queue.
  const availableRole=(k:Kind)=>unlocked(k) && ready.some(a=>a.factory && !a.uprooted &&
    sc2TrainList(a.kind,w.rosterFor(team),w.campaignEnabledTech,w.upgrades[team]).some(t=>t.kind===k))
  const reinforce=()=>{
    if (!owned.has(plan.line)) return false
    const room=w.population(team)
    const hold=firstHero && !w.heroes.hasHero(team) ? heroFood : 0
    if(undead || swarm){
      const surplusPrimary = undead && w.money[team]>=450 && w.gas[team]<35
      const wanted=escortRecruit(plan.line,counts,availableRole,incomingAir,defending,surplusPrimary)
      if(wanted && room.pop+trainingFood(wanted)+hold<=room.cap){
        const budget=budgetFor(wanted)
        // Preserve the first ranged purchase across small deliveries.
        // A depleted secondary resource must never freeze the whole line.
        if(trainable(wanted)){
          if(train(wanted))return true
        }else if(w.gas[team]>=(budget.gas??0) && (!defending || force>=2)){
          reserve(budget)
          return false
        }
      }
    }
    const candidates=plan.train.map(k=>wcTrainedKind(k,w.upgrades[team]))
      .filter(k=>trainable(k) && room.pop+trainingFood(k)+hold<=room.cap)
    const priority=productionOrder(candidates,army,enemies,counts,!!fleet,state.known.size>0)
    return priority.some(train)
  }
  // Keep production open during the vulnerable first minutes. Do not spend
  // the last unit's worth of resources on optional research or a distant base.
  const exposed=defending || force<5 ||
    (necropolis && owned.has(firstTech) && counts('wc3_ucry')<2) ||
    (swarm && owned.has(firstTech) && counts('sc2_roach')<2)
  const sent=exposed && reinforce()
  if (exposed && !sent && owned.has(plan.line) && !supplyNeeded && force<5) reserve(budgetFor(plan.train[0]))
  // Fortify an existing supply tower, never create a free defense. Each
  // upgrade still consumes its normal difference in cost and build time.
  if(necropolis && owned.has(firstTech) && force>=3 &&
      !has('wc3_uzg1') && !has('wc3_uzg2') && (defending || force>=6)){
    const tower=nearest(ready.filter(a=>a.kind==='wc3_uzig' && !a.morphTarget && !a.unsummoning),
      nearest(enemies,base) ?? base)
    const next=defending?'wc3_uzg2':'wc3_uzg1'
    const cost=wcEvolutionCost('wc3_uzig',next,w.rules)
    if(tower && cost && affordable(cost))engine.issue({ids:[tower.id],action:'ability',ability:'evolve:'+next},team)
  }
  const canAdvance=force>=(profile==='aggressive'?7:4) ||
    w.tick>=HZ*210 && force>=2 && owned.has(plan.line)
  // Unlock the first complementary unit (rifle, fiend, huntress, etc.)
  // before multiple tiers of structures crowd out the first fighting group.
  if (force>=2 && !placed && !has(firstTech) && !defending) build(firstTech)
  if (!firstHero && recruit && force>=6 && !defending && affordable(D[recruit])) train(recruit)
  const step = isWc3Kind(base.kind) ? WC3_DEPENDENCIES[base.kind].upgradesTo[0] :
    base.kind==='sc2_hatchery' ? 'sc2_lair' : base.kind==='sc2_lair' ? 'sc2_hive' : undefined
  const tierThree=step==='wc3_hcas' || step==='wc3_ofrt' || step==='wc3_unp2' || step==='wc3_etoe' || step==='sc2_hive'
  if (canAdvance && step && (!tierThree || force>=10) && !defending &&
      (!swarm || counts('sc2_roach')>=2 || w.tick>=220*HZ) &&
      unlocked(step) && !base.morphTarget && !base.factory?.jobs.length) {
    const cost = wcEvolutionCost(base.kind,step,w.rules) ?? D[step]
    if (affordable(cost)) {
      const ability = isWc3Kind(step) ? 'evolve:'+step : step==='sc2_lair' ? 'morph_lair' : 'morph_hive'
      engine.issue({ids:[base.id],action:'ability',ability},team)
    } else if (force>=6) reserve(cost)
  }

  // Scout while saving for the hall, not after paying for every optional
  // workshop. Under Warcraft rules begin reserving an expansion before the
  // sole 12,500-gold main mine runs dry and deadlocks both economies.
  const basePrice=budgetFor(plan.base)
  const localReserve=wc ? resources.reduce((sum,r)=>sum+(r.kind!=='sc2_mineral' ? r.geyserReserve : 0),0) : Infinity
  const canFundBase=!wc || bases.length>1 || w.money[team]+localReserve>=basePrice.cost
  if (!canFundBase && state.expansion) state.expansion=undefined
  const mainDepleting=wc && bases.length===1 && canFundBase &&
    !resources.some(r=>r.kind!=='sc2_mineral' && r.geyserReserve>5400)
  const scoutBudget=canFundBase && (profile==='macro' || mainDepleting || (w.money[team]>=basePrice.cost*.5 &&
    w.gas[team]>=(basePrice.gas??0)*.5))
  const readyForBase=swarm && bases.length===1 && existing>=10 && owned.has('sc2_roach_warren') && canFundBase ?
    force>=5 && w.money[team]>=200 : mainDepleting ? force>=4 : force>=8
  if (w.tick>=HZ*145 && bases.length<3 && canFundBase && !building.some(a=>townHall(a.kind)) &&
      (state.expansion || (readyForBase && !defending && scoutBudget))) {
    if (expand(w,engine,team,state,plan,known,bases,harvesters.filter(free),deposits,enemies)) placed=true
    if (state.expansion && !defending) reserve(basePrice)
  }
  // Do not leave the Slaughterhouse unable to train its support unit.
  if (necropolis && owned.has('wc3_uslh') && !has('wc3_utom') && !defending) build('wc3_utom')
  const techPool = (race==='terran' || race==='zerg') && bases.length===1 && force<(wc ? 14 : 10)
    ? plan.tech.slice(0,2) : plan.tech
  if (canAdvance && !placed && !defending && (force>=6 || necropolis && owned.has('wc3_unp1') && force>=4)) {
    const nextTech=necropolis && !has('wc3_uslh') && unlocked('wc3_uslh') ?
      'wc3_uslh' : techPool.find(k=>!has(k) && unlocked(k))
    if (nextTech) build(nextTech)
    else if (wc && (bases.length>=2 || force>=10)) {
      const shop = plan.shop ?? scHeroBuildingsFor(race)[1]
      if (shop && !has(shop)) build(shop)
    }
  }
  if (race==='zerg') {
    tendBrood(w,engine,team,bases,ready,enemies)
    if (owned.has(plan.line) && (canAdvance || swarm && force>=2) && counts('sc2_queen')<bases.length) {
      if (trainable('sc2_queen')) train('sc2_queen')
      else if(swarm && !defending && !has('sc2_queen') && has(firstTech)) reserve(budgetFor('sc2_queen'))
    }
  }
  if (race==='terran' && (canAdvance || force>=3)) {
    // Prioritize Barracks Tech Lab first so Marauders, Stimpack and Combat Shield unlock on 1 base.
    for(const kind of ['sc2_barracks','sc2_factory','sc2_starport']){
      const workshop=ready.find(a=>a.kind===kind && !a.flying && !a.addonId)
      if(!workshop || !affordable(budgetFor('sc2_tech_lab')))continue
      engine.issue({ids:[workshop.id],action:'ability',ability:'build_tech_lab'},team)
      if(workshop.addonId)break
    }
  }
  if(fleet?.train && !has(fleet.train) && affordable(budgetFor(fleet.train)))train(fleet.train)
  if (workerKind && !lowWorkers && existing<target && spare>=2 && trainable(workerKind) &&
      (force>=3 || w.money[team]>=225) && !defending && (!firstHero || spare>5) &&
      !hasPendingWorker(own,workerKind)) train(workerKind)

  // Commit key combat upgrades and a second production line before ongoing unit
  // queues drain every 50-65 gold delivery below the 100-150 threshold.
  const linePrice = budgetFor(plan.line), firstUnitPrice = budgetFor(plan.train[0])
  const lineCount = structures.filter(a=>a.kind===plan.line).length
  const busyLines = ready.filter(a=>a.kind===plan.line)
  const keyUpgrades = new Set([
    'stimpack','combat_shield','concussive_shells','zergling_speed','roach_speed','grooved_spines',
    'warpgate_research','charge','blink_tech','extended_thermal_lance','psi_storm_tech',
    'Rhde','Rora','Reib','Ruwb','Rhar','Rhme','Rora','Rume','Ruar','Rema','Resm',
    'infantry_weapons_1','infantry_armor_1','ground_weapons_1','ground_armor_1','zerg_missile_weapons_1','zerg_carapace_1',
  ])
  if (!exposed && !defending && (canAdvance && force>=6 || race==='terran' && force>=4) && w.tick % (2*HZ)===0) {
    for (const site of ready) {
      if (!D[site.kind].building || site.researchJob || site.morphTarget) continue
      if (isWc3Kind(site.kind) && site.factory?.jobs.length && force<8) continue
      const parentKind = site.parentId !== undefined ? w.find(site.parentId)?.kind : undefined
      const options = sc2ResearchList(site.kind,parentKind,w.upgrades[team],w.rosterFor(team),w.marauderKit)
        .filter(u=>!missingResearch(u,owned,w.upgrades[team]))
      const priority = options.find(u=>keyUpgrades.has(u.id)) ?? (w.tick % (4*HZ)===0 ? options[0] : undefined)
      if (!priority) continue
      if (affordable(priority)) {
        if (engine.startResearch([site],priority.id,team)) break
      } else if (keyUpgrades.has(priority.id) && !own.some(a=>!!a.researchJob) &&
          w.gas[team]>=(priority.gas??0) && w.money[team]>=priority.cost*.55) {
        reserve(priority)
        break
      }
    }
  }
  if (race!=='zerg' && !placed && !exposed && !defending && has(firstTech) && lineCount===1 &&
      force>=(wc ? 8 : 6) && busyLines.some(a=>a.factory?.jobs.length) &&
      (affordable(linePrice) || w.gas[team]>=(linePrice.gas??0) && w.money[team]>=linePrice.cost*.7)) {
    build(plan.line)
  }

  if (!exposed) reinforce()
  // A real surplus and a busy line justify a second (or high-surplus third) production building.
  // Zerg army throughput is handled by larvae, queens and new hatcheries.
  if (race!=='zerg' && !placed && has(firstTech) && force>=5 &&
      (lineCount===1 && busyLines.some(a=>a.factory?.jobs.length) &&
        affordable({cost:linePrice.cost+firstUnitPrice.cost,gas:(linePrice.gas??0)+(firstUnitPrice.gas??0)}) ||
       lineCount===2 && w.money[team]>=650 && busyLines.length>=2 && busyLines.every(a=>a.factory?.jobs.length) &&
        affordable(linePrice))) build(plan.line)
}

function hasPendingWorker(own: Actor[], worker:Kind) {
  return own.some(a=>a.eggTarget===worker || a.factory?.jobs.includes(worker))
}
