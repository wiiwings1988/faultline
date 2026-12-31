import {mineApproach,openingParty,startingParty,openingHallPoint} from './opening.ts'
import {casterRegen} from './hero-upgrades.ts'
import {entangleMine, gatherWisp, severRoots, wispGatherReach} from './night-elf.ts'
import {D, HZ, blightRadius, depositSlots, isLifeTree, isFactionBase as townHall, isGasExtractorKind, mapLayout, mapSize, siteAllowed, footprintRadius, wallRadius, movingRadius, type Kind, type Pos, type Sc2Race} from '../shared.ts'
import {detAtan2, detCos, detSin} from '../../units/det-math.ts'
import {isWc3Kind, isWc3Race, WC3_ABILITIES, WC3_DEPENDENCIES, WC3_ROSTERS, WC3_UPGRADES, WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {sc2PrereqMet, wcEvolutionCost} from '../../units/sc2-terran.ts'
import {distance} from '../path.ts'
import {obstaclePaddingFor} from '../sc2-data/physics.ts'
import type {World} from '../world.ts'
import type {Actor} from '../actor.ts'
import type {Movement} from '../movement.ts'
import {setupCrosscraftMap} from './map-setup.ts'
import {durability, upgradeLevel} from './battle.ts'

const scStart = {
  terran: {worker:'sc2_scv',base:'sc2_command_center',extractor:'sc2_refinery'},
  zerg: {worker:'sc2_drone',base:'sc2_hatchery',extractor:'sc2_extractor'},
  protoss: {worker:'sc2_probe',base:'sc2_nexus',extractor:'sc2_assimilator'},
} as const

function openingRig(race:Sc2Race):Kind|undefined {
  if (!isWc3Race(race)) return scStart[race].extractor
  const party=startingParty[race]
  return 'mine' in party ? party.mine : undefined
}

function gatherReach(kind:Kind|undefined, target:Actor) {
  if (kind==='wc3_ewsp') return wispGatherReach(target)
  if (kind==='wc3_uaco' && target.kind!=='sc2_mineral') {
    return Math.max(wallRadius(target.kind)+D.wc3_uaco.r+2,Number(WC3_ABILITIES.Abgm.levelStats[0].data.D)*.375+4)
  }
  return (target.resource?.radius ?? wallRadius(target.kind))+29
}

function isGatherer(from:Pos):from is Actor {
  return 'harvester' in from && !!from.harvester
}

// Navigation projects an obstructed destination to the nearest stop. A
// projected stop outside work range is not proof that a tree can be cut.
// Reuse the mover's route, then check the static rim rather than running
// an additional map-wide route search for every tree in an AI decision.
export function harvestApproach(w:World,from:Pos,target:Actor):boolean {
  const unit=isGatherer(from) ? from : undefined
  const reach=gatherReach(unit?.kind,target)
  if (distance(from,target)<=reach+1) return true
  const route=unit?.route
  if (route?.goal && route.revision===w.nav.version && distance(route.goal,target)<1) {
    const end=route.path.at(-1)
    if (end) return distance(end,target)<=reach+4
    if (route.stuck>0) return false
  }
  const pad=unit ? obstaclePaddingFor(unit) : 8
  const bearing=detAtan2(from.y-target.y,from.x-target.x)
  for (let i=0;i<24;i++) {
    const a=bearing+Math.ceil(i/2)*(i%2 ? 1 : -1)*Math.PI/12
    const p={x:target.x+(reach-2)*detCos(a),y:target.y+(reach-2)*detSin(a)}
    if (p.x<16 || p.y<16 || p.x>w.nav.width-16 || p.y>w.nav.height-16) continue
    if (w.nav.clear(p,p,[],pad)) return true
  }
  return false
}

export function nearestResource(w:World, from:Pos, team:number, primary:boolean, preferTree?:boolean,skip?:Actor):Actor|undefined {
  const candidates:{resource:Actor,score:number}[]=[]
  const assignments = new Map<number,number>()
  for (const unit of w.actorsForTeam(team)) {
    if (unit===from || unit.hp<=0) continue
    const order = unit.order
    if (order?.action === 'harvest' && order.target !== undefined) {
      assignments.set(order.target,(assignments.get(order.target) ?? 0)+1)
    }
  }
  const deposit = (w.rules === 'warcraft') === primary
  const race = w.teamRaces[team]
  const rig = openingRig(race)
  for (const a of w.actors) {
    if (a===skip || a.hp <= 0 || !a.ready || a.unsummoning) continue
    if (deposit) {
      if (a.geyserReserve <= 0) continue
      if (rig ? a.kind !== rig || a.team !== team : a.kind !== 'sc2_geyser') continue
      if (!rig && w.actors.some(b => b.hostGeyserId === a.id && b.hp > 0)) continue
    } else if (a.kind !== 'sc2_mineral') continue
    if (a.resource?.role === 'none' || (a.resource?.appearance === 'tree' && w.rules !== 'warcraft')) continue
    const load = assignments.get(a.id) ?? 0
    if (race === 'wc_nightelf' && load >= (deposit ? depositSlots(w.rules) : 1)) continue
    if (race === 'wc_undead' && deposit && load>=depositSlots(w.rules)) continue
    // Leave the close trees on SC maps for nature abilities when ordinary miners can use crystals.
    const wantsTree = preferTree ?? (isWc3Race(race) && w.rules === 'warcraft')
    const preferOther = !deposit && (a.resource?.appearance === 'tree') !== wantsTree
    const d=distance(a,from)
    if (skip && (d>380 || !w.sees(team,a))) continue
    candidates.push({resource:a,score:d+load*(deposit ? 35 : 175)+(preferOther ? 300 : 0)})
  }
  candidates.sort((a,b)=>a.score-b.score)
  return candidates.find(({resource})=>harvestApproach(w,from,resource))?.resource
}

type Gather = (unit:Actor, resource:Actor) => void
export function setupMelee(w:World, movement:Movement, gather:Gather, larvae:(base:Actor,count:number)=>void, auto:boolean):void {
  if (!w.rules) return
  const layout = mapLayout(w.map)
  const starts = layout.starts.length >= 2 ? [...layout.starts] : layout.homes.map((p,team)=>({...p,team}))
  const {width,height} = mapSize(w.map)
  if (w.activeTeams.length > starts.length) throw Error('地图的出生点少于参战席位')
  // Follow the tactical preview. Both side leaders claim their home first,
  // then the remaining seats alternate and take the closest unused start.
  const order = w.seats.length ? [...w.seats].sort((a,b)=>a.slotIndex-b.slotIndex || a.side-b.side)
    .map(s=>s.team) : w.activeTeams
  for (const team of order) {
    const home = layout.homes[w.sideOf(team)]
    let nearest = 0
    for (let i = 1; i < starts.length; i++) {
      if (distance(starts[i],home) < distance(starts[nearest],home)) nearest = i
    }
    const {x,y} = starts.splice(nearest,1)[0]
    w.openingSites.set(team,{x,y})
  }
  const chosen = w.activeTeams.map(team => ({...w.openingSites.get(team)!, team}))
  const resources = setupCrosscraftMap(w,w.rules,chosen)
  const wc = w.rules === 'warcraft'
  for (const start of chosen) {
    const {team} = start
    const race = w.teamRaces[team]
    const roster = isWc3Race(race) ? WC3_ROSTERS[race] : scStart[race]
    const hall = isWc3Race(race) ? startingParty[race].hall : roster.base
    const at = isWc3Race(race) ? openingHallPoint(w,start,hall,openingRig(race),chosen) : start
    if (at !== start) w.openingSites.set(team,at)
    const base = w.add(hall,team,at)
    if (race === 'wc_human') base.startingHall = startingParty[race].bell
    const sorted = resources.slice().sort((a,b)=>distance(a,base)-distance(b,base))
    const scatter = sorted.filter(a=>a.kind === 'sc2_mineral' && a.resource?.role !== 'none' && (wc || a.resource?.appearance !== 'tree'))
    const useTrees = isWc3Race(race) && wc
    const preferred = scatter.filter(a=>(a.resource?.appearance === 'tree') === useTrees && distance(a,base)<=720)
    const vent = sorted.find(a=>a.resource?.openingFor === team) ??
      sorted.find(a=>a.kind === 'sc2_geyser' && a.resource?.openingFor === undefined && !w.actors.some(b=>b.hostGeyserId === a.id))
    const rig = openingRig(race)
    let mine = vent
    if (vent && race === 'wc_nightelf') {
      mine = entangleMine(w,base,vent,true)
      if (!mine) throw Error('生命之树无法连接开局矿洞')
    } else if (vent && rig && (wc || race === 'wc_undead')) {
      mine = w.add(rig,team,vent)
      mine.hostGeyserId = vent.id
      mine.geyserReserve = vent.geyserReserve
      if (race==='wc_undead') w.blight.seedHauntedOpening(mineApproach(base,mine),team)
    }
    w.money[team] = wc ? 500 : 300
    w.gas[team] = wc ? 150 : 50
    const angle = detAtan2(height/2-start.y,width/2-start.x)
    if (race === 'zerg') {
      w.add('sc2_overlord',team,{x:start.x + detCos(angle)*125,y:start.y + detSin(angle)*125})
      larvae(base,3)
    }
    w.refresh()
    const patches:Actor[]=[]
    for (const patch of preferred.length ? preferred : scatter) {
      if (harvestApproach(w,base,patch)) patches.push(patch)
      if (patches.length===8) break
    }
    if (!patches.length) patches.push(...scatter.slice(0,8))
    const target = wc ? mine : patches[0]
    if (base.factory && target) base.factory.rally = {x:target.x,y:target.y}
    const party = isWc3Race(race) ? openingParty(race,w.rules,base,mine,patches)
      : Array.from({length:wc?5:7},(_,i)=>{
          const resource = wc && i<4 ? mine : patches[i % patches.length]
          const destination=resource??start
          return {kind:roster.worker,resource,at:{x:(start.x+destination.x)/2,y:(start.y+destination.y)/2}}
        })
    for (const {kind,resource,at} of party) {
      const p = movement.spawn(kind,team,at)
      const unit = w.add(kind,team,p)
      unit.angle = angle
      if (resource && (w.humanTeams.has(team) || (w.seats.find(s=>s.team===team)?.aiProfile ?? (auto?'full':'none')) !== 'none')) gather(unit,resource)
    }
  }
  w.refresh()
  w.blight.step(w)
}

export function canMine(w:World, worker:Actor, target:Actor):boolean {
  if (!worker.harvester || worker.kind === 'wc3_hmil' || worker.kind === 'wc3_ushd' || target.hp <= 0 || target.unsummoning) return false
  if (target.kind === 'wc3_egol') {
    const owner = w.find(target.entangledBy)
    return worker.kind === 'wc3_ewsp' && target.team === worker.team && target.geyserReserve > 0 &&
      !!owner?.ready && !owner.uprooted && owner.team === target.team && isLifeTree(owner.kind)
  }
  if (!target.ready) return false
  const scatter = target.kind === 'sc2_mineral'
  if (scatter && (target.resource?.role === 'none' || (target.resource?.appearance === 'tree' && w.rules !== 'warcraft'))) return false
  if (worker.kind === 'wc3_ugho' && !scatter) return false
  if (scatter) return !(w.rules === 'warcraft' && worker.kind === 'wc3_uaco')
  if (worker.kind === 'sc2_mule' || target.geyserReserve <= 0) return false
  if (isGasExtractorKind(target.kind)) return target.team === worker.team && worker.kind !== 'wc3_ewsp'
  return target.kind === 'sc2_geyser' && !openingRig(w.teamRaces[worker.team]) &&
    !w.actors.some(b=>b.hostGeyserId === target.id && b.hp > 0)
}

export function miningStyle(kind:Kind) {
  return kind==='sc2_drone'?'drone_mine':kind==='sc2_probe'?'probe_mine':kind==='sc2_mule'?'mule_mine':'scv_mine'
}

/** Deposit shape controls slots. The selected rules control which wallet receives a delivery. */
export function gatherCrossResource(w:World, actor:Actor, target:Actor, move:(p:Pos,reach:number)=>boolean):void {
  const h = actor.harvester!
  const scatter = target.kind === 'sc2_mineral'
  const wc = w.rules === 'warcraft'
  h.mine=target.id
  h.lastSource=scatter ? (target.resource?.appearance==='tree' ? 'tree' : 'mineral') : 'deposit'
  function nearbyWork() {
    if (actor.orders.length!==1) return false
    const other=nearestResource(w,actor,actor.team,scatter!==wc,h.lastSource==='tree',target)
    if (!other || !canMine(w,actor,other)) return false
    actor.finish()
    h.mine=other.id
    h.idleTicks=0
    actor.enqueue({action:'harvest',target:other.id})
    return true
  }
  if (!canMine(w,actor,target)) {
    if (!scatter && target.geyserReserve<=0 && nearbyWork()) return
    actor.finish()
    return
  }
  const reach=gatherReach(actor.kind,target)
  function approach() {
    if (move(target,reach)) return true
    // A worker may still be walking around the forest. Only switch away
    // when the path repeatedly terminates short, never on a normal detour.
    if (actor.moving || actor.route.path.length) h.idleTicks=0
    else if (scatter && ++h.idleTicks>=2*HZ) {
      h.idleTicks=0
      nearbyWork()
    }
    return false
  }
  if (actor.kind === 'wc3_ewsp') {
    if (gatherWisp(w,actor,target,approach)) return
    if (scatter && nearbyWork()) return
    actor.finish()
    if (!actor.order) actor.enqueue({action:'hold'})
    w.setNote(actor.team,scatter ? '此处已有小精灵驻守' : '缠绕矿工位已满')
    return
  }
  if (!approach()) return
  const slotLimit = scatter ? 1 : depositSlots(w.rules)
  if (actor.kind === 'wc3_uaco' && !scatter) {
    const stats = WC3_ABILITIES.Abgm.levelStats[0].data
    if (h.boundSlot === undefined) {
      const reserved = new Set(w.actorsForTeam(actor.team)
        .filter(b=>b.hp>0 && b.order?.action==='harvest' && b.order.target===target.id)
        .map(b=>b.harvester?.boundSlot))
      for(let i=0;i<slotLimit;i++) if (!reserved.has(i)) { h.boundSlot=i; break }
      if (h.boundSlot===undefined) return
      // Straddle the hall-to-mine approach by half a slot pitch so slot 0 never
      // parks directly in the arrival corridor and blocks later workers under hard collision.
      const hall = w.actorsForTeam(actor.team).filter(b=>b.hp>0 && townHall(b.kind))
        .sort((a,b)=>distance(a,target)-distance(b,target))[0]
      const facing = hall ? detAtan2(hall.y-target.y,hall.x-target.x)
        : detAtan2(w.nav.height/2-target.y,w.nav.width/2-target.x)
      const angle = facing + Math.PI/slotLimit + 2*Math.PI*h.boundSlot/slotLimit
      const radius = Math.max(wallRadius(target.kind)+10,Number(stats.D)*.375)
      for (const r of [radius, Math.max(wallRadius(target.kind)+D[actor.kind].r+1, radius-10)]) {
        const at = {x:target.x+r*detCos(angle),y:target.y+r*detSin(angle)}
        if (w.nav.clear(at,at,[],D[actor.kind].r)) { actor.x=at.x; actor.y=at.y; break }
      }
      actor.route.reset()
    }
    actor.angle = actor.hullAngle = detAtan2(target.y-actor.y,target.x-actor.x)
    actor.moving = false
    h.activelyWorking = true
    h.boundSource = 'haunted'
    const ticks = Math.round(HZ*(wc ? Number(stats.B)*Number(stats.C) : 5.2))
    if (h.channel(ticks)) {
      const paid = Math.min(target.geyserReserve,wc ? Number(stats.A) : 4)
      target.geyserReserve -= paid
      const host = w.findAny(target.hostGeyserId)
      if (host) host.geyserReserve = target.geyserReserve
      w.collect(actor.team,wc ? paid : 0,wc ? 0 : paid,actor,target,true)
      if(paid>0)w.emit('mine',actor,target,'impact','wc_gold')
    }
    return
  }
  const inRange = w.actorsForTeam(actor.team).filter(b => b.hp > 0 && b.harvester && b.order?.target === target.id &&
    b.order.action === 'harvest' && !b.harvester.cargo && (!b.harvester.gasCargo || b.harvester.chopping) && distance(b,target) <= reach + 5)
  if (inRange.indexOf(actor) >= slotLimit) {
    if (scatter && ++h.idleTicks >= HZ) {
      h.idleTicks = 0
      nearbyWork()
    }
    return
  }
  h.idleTicks = 0
  const primary = scatter !== wc
  actor.angle = actor.hullAngle = detAtan2(target.y-actor.y, target.x-actor.x)
  actor.moving = false
  h.activelyWorking = true
  if (wc && scatter && (actor.kind === 'wc3_hpea' || actor.kind === 'wc3_opeo' || actor.kind === 'wc3_ugho' ||
      actor.kind === 'sc2_scv' || actor.kind === 'sc2_probe' || actor.kind === 'sc2_drone')) {
    const data = WC3_ABILITIES[actor.kind === 'wc3_ugho' ? 'Ahrl' : 'Ahar'].levelStats[0]
    const level = actor.kind === 'wc3_hpea' ? upgradeLevel(w.upgrades[actor.team],'Rhlh') : 0
    const tech = WC3_UPGRADES.Rhlh.effects.find(e=>e.effect==='rlum')!
    const capacity = Number(data.data.B) + (level ? tech.base+(level-1)*tech.mod : 0)
    h.chopping = true
    if (h.channel(Math.round(HZ*data.durationSec))) {
      const cut = Math.min(Number(data.data.A),capacity-h.gasCargo,target.hp)
      target.hp -= cut
      h.gasCargo += cut
      w.emit('mine',actor,target,'impact',isWc3Kind(actor.kind)?'wc_wood':miningStyle(actor.kind))
      if (target.hp <= 0 || h.gasCargo >= capacity) {
        h.reset()
        actor.route.reset()
      }
    }
    return
  }
  if (!scatter && wc) {
    // All returning carriers share the same one-load-per-second mine.
    // A worker can prepare a load while the previous carrier clears the exit.
    // The neutral deposit holds the clock even if its refinery is replaced.
    const source = w.findAny(target.hostGeyserId) ?? target
    if (!h.channel(HZ,source.goldReadyAt <= w.tick)) return
    source.goldReadyAt = w.tick + HZ
    h.cargo = Math.min(Number(WC3_ABILITIES.Ahar.levelStats[0].data.C),target.geyserReserve)
    target.geyserReserve -= h.cargo
    source.geyserReserve = target.geyserReserve
    if(h.cargo>0)w.emit('mine',actor,target,'impact',isWc3Kind(actor.kind)?'wc_gold':miningStyle(actor.kind))
    actor.route.reset()
    return
  }
  // Away WC workers match the 50-mineral SC harvester cost; 71.25 u/s Peasants
  // and Peons carry 7 minerals/trip (vs 6 for faster 88-126 u/s workers and 9 for
  // 2-pop Ghouls) to equalize real per-worker minerals/minute across map sizes.
  const quantity = !scatter ? 4 : actor.kind === 'sc2_mule' ? (wc ? 12 : 25) :
    wc ? 5 : actor.kind==='wc3_ugho' ? 9 : (actor.kind==='wc3_hpea' || actor.kind==='wc3_opeo') ? 7 : 6
  if (h.extract(target,quantity,wc ? 1.65 : 1.45)) w.emit('mine',actor,target,'impact',
    isWc3Kind(actor.kind)?(scatter?'wc_wood':'wc_gold'):miningStyle(actor.kind))
  const amount = h.cargo || h.gasCargo
  if (amount) {
    h.cargo = primary ? amount : 0
    h.gasCargo = primary ? 0 : amount
    if (!scatter && target.hostGeyserId !== undefined) {
      const source = w.findAny(target.hostGeyserId)
      if (source) source.geyserReserve = target.geyserReserve
    }
    actor.route.reset()
  }
}

// Construction reserves the entire chain up front. Upgrades stay at the
// original site. Recheck physical growth against later obstructions (e.g.
// scenario spawns), without charging a second terrain or blight requirement.
export function canEvolveHere(w:World, actor:Actor, next:Kind):boolean {
  if (!isWc3Kind(next) || !D[next].building || actor.uprooted || actor.flying) return false
  const r=wallRadius(next)
  if (r<=wallRadius(actor.kind)) return true
  if (actor.x<r || actor.y<r || actor.x>w.nav.width-r || actor.y>w.nav.height-r) return false
  return !w.actors.some(other=>{
    if (other===actor || other.hp<=0 || other.flying || !D[other.kind].building) return false
    // Loose walking trees can be displaced just like other mobile units.
    if (other.uprooted && !other.rootTicks) return false
    return distance(actor,other) < r + footprintRadius(other)
  })
}

export function evolve(w:World, actor:Actor, next:Kind):boolean {
  const price = wcEvolutionCost(actor.kind,next,w.rules)
  if (!price || !isWc3Kind(next) || !canEvolveHere(w,actor,next)) return false
  if (!actor.ready || actor.unsummoning || actor.rootTicks || actor.uprooted || actor.researchJob || actor.factory?.jobs.length || actor.morphTarget) return false
  const team = actor.team
  const owned = new Set<string>(w.actorsForTeam(team).filter(e=>e.ready).map(e=>e.kind))
  if (w.rules === 'starcraft') owned.add('rule:starcraft')
  const d = WC3_UNIT_SPECS[next]
  if (!sc2PrereqMet(d.prereq,owned) || w.money[team] < price.cost || w.gas[team] < price.gas) return false
  w.money[team] -= price.cost
  w.gas[team] -= price.gas
  actor.morphTarget = next
  actor.morphTicks = actor.morphTotal = Math.max(HZ, Math.round(price.time * HZ))
  return true
}

export function stepFaction(w:World, a:Actor):void {
  if (!a.ready || !isWc3Kind(a.kind)) return
  const spec = WC3_UNIT_SPECS[a.kind]
  const ups = w.upgrades[a.team]
  const night = w.isNight()
  if (a.eatTreeTicks > 0) {
    const data = WC3_ABILITIES.Aeat.levelStats[0]
    a.hp = Math.min(a.maxHp,a.hp + Number(data.data.C)*durability(a.kind,w.rules)/(data.durationSec*HZ))
    a.eatTreeTicks--
  }
  const abilities = WC3_DEPENDENCIES[a.kind].abilities
  if (abilities.includes('Ashm') && w.rules === 'warcraft') {
    if (!night) a.shadowHold = false
    const rest = !a.order || a.order.action === 'hold'
    if (!night || !rest || a.flash || a.spellTicks || a.morphTarget) a.shadowTicks = 0
    else {
      const fade = Math.round(Number(WC3_ABILITIES.Ashm.levelStats[0].data.A)*HZ)
      a.shadowTicks = Math.min(fade,a.shadowTicks+1)
      if (a.shadowTicks >= fade) a.fieldCloakTicks = Math.max(a.fieldCloakTicks,2)
    }
  }
  if (a.maxEnergy && !(a.team===0 && w.cheats.freeCast) &&
      (a.kind !== 'wc3_emow' || night || w.rules !== 'warcraft')) {
    const regen = spec.manaRegen + casterRegen(a,ups) + (ups.has('insight') ? 1.5 : 0)
    a.energy = Math.min(a.maxEnergy,Math.max(0,a.energy+regen/HZ))
  }
  if (spec.regenType === 'night' && !night && w.rules === 'warcraft') return
  if (spec.regenType === 'blight' && !onBlight(w,a) && !ups.has('march')) return
  let gain = spec.regen
  if (abilities.includes('Aotr') && ups.has('Rotr')) gain += WC3_UPGRADES.Rotr.effects[0].base
  if (ups.has('march') && a.outOfCombatTicks > 60) gain += 2
  if (ups.has('devotion')) gain += 1
  if (ups.has('moon_blessing') && a.outOfCombatTicks > 80) gain += 2
  if (gain > 0) a.hp = Math.min(a.maxHp,a.hp + (gain * durability(a.kind,w.rules)) / HZ)
}

export function onBlight(w:World, p:Pos):boolean {
  if (w.blight.initialized) return w.blight.hasBlightAt(p.x,p.y)
  if (w.blightZones.some(zone=>zone.until>w.tick && distance(zone,p)<zone.r)) return true
  return w.activeTeams.some(team=>w.actorsForTeam(team).some(a=>(a.x-p.x)**2 + (a.y-p.y)**2 < blightRadius(a)**2))
}

export const rootDuration = Math.round(HZ*WC3_ABILITIES.Aro1.levelStats[0].durationSec)

function mayRoot(w:World,a:Actor) {
  if (!siteAllowed(a.kind,a,w.actors.filter(x=>x!==a),a.team,w.map,w.creep,true,[],w.allyTeamsOf(a.team))) return false
  const wall=wallRadius(a.kind)
  return !w.actors.some(b=>b!==a && b.hp>0 && b.mobile && !b.flying && !b.hidden &&
    b.garrisonId===undefined && !b.harvester?.inEntangledMine && !b.sc2Data?.cliffJumpTicks &&
    distance(a,b) < wall+Math.max(movingRadius(b),obstaclePaddingFor(b)))
}

export function rootAncient(w:World,a:Actor):boolean {
  if (!a.ready || !isWc3Kind(a.kind) || !WC3_UNIT_SPECS[a.kind].ancient || !D[a.kind].building || a.morphTarget || a.researchJob || a.factory?.jobs.length) return false
  if (a.rootTicks || (a.uprooted && !mayRoot(w,a))) return false
  a.finish(true)
  a.rootTicks = rootDuration
  w.emitSpell(a,a.kind==='wc3_etrp'?'Aro2':'Aro1',a,rootDuration/HZ,D[a.kind].r,a)
  a.spellTicks = rootDuration
  a.spellAnim = a.uprooted ? 'Morph Alternate' : 'Morph'
  return true
}

export function stepRoot(w:World,a:Actor) {
  if (--a.rootTicks > 0) return
  if (a.uprooted && !mayRoot(w,a)) {
    a.spellTicks=0
    a.spellAnim=undefined
    w.setNote(a.team,'扎根位置被占用')
    return
  }
  a.uprooted = !a.uprooted
  a.route.reset()
  if (isLifeTree(a.kind)) {
    if (a.uprooted) severRoots(w,a)
    else entangleMine(w,a)
  }
  w.refresh()
}
