import {D, HZ, wallRadius, type Pos} from '../shared.ts'
import type {Actor} from '../actor.ts'
import type {HeroHost} from './hero-state.ts'
import {distance} from '../path.ts'
import {adjustVitals} from './battle.ts'
import {buildingExit} from './building-exit.ts'
import {WC3_ABILITIES, WC3_UNIT_SPECS, isWc3Kind} from '../../units/wc3-catalog.ts'

const callRadius = WC3_ABILITIES.Amic.levelStats[0].area * .375
const militiaDuration = Math.round(WC3_ABILITIES.Amil.levelStats[0].durationSec * HZ)
const salvage = WC3_ABILITIES.Auns.levelStats[0].data
const pitDuration = Math.round(WC3_UNIT_SPECS.wc3_ushd.time * HZ)
const burrowRange = WC3_ABILITIES.Abtl.levelStats[0].area * .375
const peonLimit = Number(WC3_ABILITIES.Abun.levelStats[0].data.A)

export function canRingBell(a:Actor) {
  return a.ready && (a.kind === 'wc3_hkee' || a.kind === 'wc3_hcas' || a.kind === 'wc3_htow' && a.startingHall)
}

function turnMilitia(w:HeroHost, worker:Actor, armed:boolean) {
  worker.finish(true)
  worker.morphKind(armed ? 'wc3_hmil' : 'wc3_hpea')
  adjustVitals(worker,w.rules)
  w.updateSight(worker)
  worker.militiaTicks = armed ? militiaDuration : 0
  if (!armed) resumeGathering(w,worker)
  w.emit('ready',worker,undefined,'impact',armed?'wc_militia':'wc_worker_return')
}

function resumeGathering(w:HeroHost, worker:Actor) {
  if (worker.order || !worker.harvester) return
  const h = worker.harvester
  const target = w.find(h.mine)
  if (h.cargo || h.gasCargo) worker.enqueue({action:'return_cargo'})
  else if (target && (target.kind === 'sc2_geyser' || target.kind === 'sc2_mineral' || target.hostGeyserId !== undefined)) worker.enqueue({action:'harvest',target:target.id})
}

function sendToBell(unit:Actor, hall:Actor, armed:boolean) {
  if (unit.hp <= 0 || unit.garrisonId !== undefined || unit.paused || unit.hidden || unit.uncommandable ||
      unit.timedLifeMax || unit.kind !== (armed ? 'wc3_hpea' : 'wc3_hmil') || unit.order?.action === 'build') return false
  unit.finish(true)
  unit.enqueue({action:'ability',ability:armed ? 'take_arms' : 'back_to_work',target:hall.id})
  return true
}

export function ringBell(w:HeroHost, hall:Actor, armed:boolean) {
  if (!canRingBell(hall)) return false
  let called = 0
  for (const unit of w.actorsForTeam(hall.team)) {
    if (distance(unit,hall) <= callRadius && sendToBell(unit,hall,armed)) called++
  }
  return called > 0
}

export function battleStations(w:HeroHost, host:Actor):boolean {
  if (host.kind !== 'wc3_otrb' || !host.ready) return false
  const team = w.actorsForTeam(host.team)
  const reserved = team.filter(a=>a.hp > 0 && a.order?.action === 'load' && a.order.target === host.id).length
  const slots = peonLimit - host.cargoIds.length - reserved
  if (slots <= 0) return false
  const candidates = team.filter(a=>a.kind === 'wc3_opeo' && a.ready && !a.paused && !a.hidden &&
    !a.uncommandable && a.garrisonId === undefined && (a.order?.action === 'harvest' || !a.order ||
      a.order.action === 'hold' || a.order.action === 'return_cargo') && distance(a,host)<=burrowRange)
    .sort((a,b)=>distance(a,host)-distance(b,host) || a.id-b.id).slice(0,slots)
  for (const peon of candidates) {
    peon.finish(true)
    peon.enqueue({action:'load',target:host.id})
  }
  return !!candidates.length
}

export function standDown(w:HeroHost, host:Actor):void {
  for (const unit of w.actorsForTeam(host.team)) {
    if (unit.kind !== 'wc3_opeo' || unit.order?.action !== 'load' || unit.order.target !== host.id) continue
    unit.finish()
    resumeGathering(w,unit)
  }
}

function sacrifice(w:HeroHost, worker:Actor, pit:Actor) {
  if (pit.kind !== 'wc3_usap' || !pit.ready || pit.sacrificeId !== undefined || pit.unsummoning ||
      worker.kind !== 'wc3_uaco' || worker.timedLifeMax || worker.order?.action === 'build' ||
      worker.garrisonId !== undefined || worker.damage >= worker.hp + worker.shields || worker.invulnerable) return false
  worker.finish(true)
  if (distance(worker,pit) > wallRadius(pit.kind) + 28) {
    worker.enqueue({action:'ability',ability:'enter_pit',target:pit.id})
    return true
  }
  // Convert the same living unit and retain its population reservation. The
  // shade is inside the pit and cannot scout, fight or be selected until ready.
  worker.morphKind('wc3_ushd')
  adjustVitals(worker,w.rules)
  w.updateSight(worker)
  worker.garrisonId = pit.id
  pit.sacrificeId = worker.id
  pit.sacrificeTicks = pitDuration
  return true
}

export function castFactionOrder(w:HeroHost,a:Actor,b:Actor,id:string):boolean {
  if (a.team !== b.team || a.unsummoning || b.unsummoning) return false
  if (id === 'Amic') return ringBell(w,a,true)
  if (id === 'Amil') {
    const hall = w.actorsForTeam(a.team).filter(canRingBell).sort((l,r)=>distance(a,l)-distance(a,r))[0]
    return !!hall && sendToBell(a,hall,a.kind === 'wc3_hpea')
  }
  if (id === 'Asac' || id === 'Alam') return id === 'Asac' ? sacrifice(w,b,a) : sacrifice(w,a,b)
  if (id !== 'Auns' || a.kind !== 'wc3_uaco' || !b.ready || !isWc3Kind(b.kind) || !D[b.kind].building ||
      WC3_UNIT_SPECS[b.kind].race !== 'wc_undead' || b.factory?.jobs.length || b.sacrificeId !== undefined ||
      b.morphTarget || b.researchJob || b.damage >= b.hp + b.shields || b.invulnerable) return false
  b.unsummoning = b.hp
  return true
}

type Spawn = (a:Actor,p:Pos)=>Pos
export function leavePit(w:HeroHost,pit:Actor,spawn:Spawn,cancelled:boolean) {
  const unit = w.findAny(pit.sacrificeId)
  pit.sacrificeTicks = 0
  if (!unit || unit.garrisonId !== pit.id) {
    pit.sacrificeId = undefined
    return
  }
  if (cancelled && unit.kind !== 'wc3_uaco') {
    unit.morphKind('wc3_uaco')
    adjustVitals(unit,w.rules)
    w.updateSight(unit)
  }
  // A blocked pit retains the shade or cancelled acolyte until a slot opens.
  // A destroyed pit frees its own floor and cannot retry on a later tick.
  if (pit.hp <= 0) w.refresh()
  const p = pit.hp <= 0
    ? spawn(unit,{x:pit.x,y:pit.y})
    : buildingExit(w,pit,unit.kind,unit.kind === 'wc3_uaco' ? w.find(unit.harvester?.mine) : undefined,unit.id)
  if (!p) return
  pit.sacrificeId = undefined
  unit.garrisonId = undefined
  unit.x = p.x
  unit.y = p.y
  if (unit.kind === 'wc3_uaco') resumeGathering(w,unit)
  w.emit('ready',unit)
}

export function stepFactionOrder(w:HeroHost,a:Actor,move:(p:Pos,reach:number)=>boolean,spawn:Spawn):boolean {
  if (a.unsummoning) {
    const amount = Number(salvage.B)/HZ
    if (a.hp > amount) a.hp -= amount
    else if (a.damage < a.hp + a.shields) {
      a.noKillCredit = true
      a.accumulateDamage(a.hp+a.shields+a.barrierHp,'impact','salvage')
      w.money[a.team] += Math.floor(D[a.kind].cost * Number(salvage.A))
      w.gas[a.team] += Math.floor((D[a.kind].gas ?? 0) * Number(salvage.A))
      a.unsummoning = 0
    }
    return true
  }
  if (a.sacrificeId !== undefined) {
    if (--a.sacrificeTicks <= 0) leavePit(w,a,spawn,false)
    return true
  }
  if (a.militiaTicks && --a.militiaTicks <= 0 && a.kind === 'wc3_hmil') {
    turnMilitia(w,a,false)
    return true
  }
  const order = a.order
  if (order?.action !== 'ability') return false
  const pit = order.ability === 'enter_pit'
  if (!pit && order.ability !== 'take_arms' && order.ability !== 'back_to_work') return false
  const target = w.find(order.target)
  if (!target || target.team !== a.team ||
      (pit ? target.kind !== 'wc3_usap' || target.sacrificeId !== undefined : !canRingBell(target))) {
    a.finish()
    resumeGathering(w,a)
    return true
  }
  if (!move(target,wallRadius(target.kind)+22)) return true
  if (pit) {
    if (!sacrifice(w,a,target)) a.finish()
  } else turnMilitia(w,a,order.ability === 'take_arms')
  return true
}

export function factionJob(a:Actor) {
  if (a.sacrificeId !== undefined) return {name:a.sacrificeTicks ? '献祭侍僧' : '等待出口腾空',progress:1-a.sacrificeTicks/pitDuration}
  if (a.unsummoning) return {name:'反召唤',progress:1-a.hp/a.unsummoning}
}
