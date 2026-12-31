import {detAtan2, detCos, detSin} from '../../units/det-math.ts'
import {WC3_ABILITIES} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {D, HZ, NEUTRAL_TEAM, CAST_EXTENTS, entangleReach, depositSlots, findOpenGeyser, isLifeTree, mineCoverFits, wallRadius, type Pos} from '../shared.ts'
import type {World} from '../world.ts'

const entangle = WC3_ABILITIES.Aent.levelStats[0]
export const entangleTicks = Math.round(entangle.castTimeSec * HZ)
const wispHarvest = WC3_ABILITIES.Awha.levelStats[0]
const mineData = WC3_ABILITIES.Aegm.levelStats[0].data
// The original 43-unit station is inside the roots and one unit clear of
// the mine wall. Navigation aims two units inside the approach distance.
const stationRadius = Math.max(43,wallRadius('wc3_egol') + D.wc3_ewsp.r + 1)

export function wispGatherReach(target:Actor):number {
  const reach = (target.resource?.radius ?? D[target.kind].r) + 30
  return target.kind === 'wc3_egol' ? Math.max(reach,stationRadius + 2) : reach
}

function linkedMine(w: World, tree: Actor) {
  return w.actorsForTeam(tree.team).find(a => a.hp > 0 && a.kind === 'wc3_egol' && a.entangledBy === tree.id)
}

function eligible(w: World, tree: Actor, deposit: Actor): boolean {
  if (deposit.kind !== 'sc2_geyser' || deposit.geyserReserve <= 0 || deposit.hp <= 0) return false
  // Warcraft rules spawn Gold Mines at standard ~290 distance on both map families.
  // Authored SC Vespene Geysers under StarCraft rules may sit across a wider arc.
  const radius = entangleReach(w.rules,deposit.resource?.appearance === 'goldMine')
  return distance(tree,deposit) <= radius && findOpenGeyser(deposit,w.actors,1) === deposit
}

/** The tree owns the roots, the neutral node owns the remaining reserves. */
export function entangleMine(w: World, tree: Actor, p?: Pos, opening = false): Actor | undefined {
  if (!w.rules || !tree.ready || !isLifeTree(tree.kind) || tree.uprooted || tree.morphTarget || linkedMine(w,tree)) return
  let deposit: Actor | undefined
  let nearest = p ? CAST_EXTENTS.Aent.snap : Infinity
  for (const a of w.actorsForTeam(NEUTRAL_TEAM)) {
    if (a.kind !== 'sc2_geyser') continue
    const d = distance(a,p ?? tree)
    if (d > nearest || !eligible(w,tree,a)) continue
    if (!opening && (!w.sees(tree.team,a) || !mineCoverFits('wc3_egol',a,w.actors))) continue
    nearest = d
    deposit = a
  }
  if (!deposit) return
  const mine = w.add('wc3_egol',tree.team,deposit)
  mine.hostGeyserId = deposit.id
  mine.entangledBy = tree.id
  mine.geyserReserve = deposit.geyserReserve
  if (!opening) {
    mine.build = 0
    mine.hp = Math.ceil(mine.maxHp * .1)
    tree.spellAnim = 'Spell'
    tree.spellTicks = entangleTicks
    w.emitSpell(tree,'Aent',mine,entangleTicks/HZ,76,mine)
  }
  if (tree.factory && (!tree.factory.rally || opening)) tree.factory.rally = {x:mine.x,y:mine.y}
  w.refresh()
  return mine
}

export function releaseWisps(w:World, mine:Actor) {
  for (const unit of w.actorsForTeam(mine.team)) {
    if (unit.kind !== 'wc3_ewsp' || unit.order?.action !== 'harvest' || unit.order.target !== mine.id) continue
    unit.finish()
    if (!unit.order) unit.enqueue({action:'hold'})
  }
}

export function severRoots(w:World, source:Actor):void {
  const mine = source.kind === 'wc3_egol' ? source : linkedMine(w,source)
  if (!mine) return
  const deposit = w.findAny(mine.hostGeyserId)
  if (deposit) deposit.geyserReserve = mine.geyserReserve
  releaseWisps(w,mine)
  const tree = w.findAny(mine.entangledBy)
  if (tree?.factory?.rally && distance(tree.factory.rally,mine) < 1) tree.factory.rally = undefined
  mine.entangledBy = undefined
  if (mine.hp > 0) {
    mine.noKillCredit = true
    mine.fatalDeathType = 'remove'
    mine.hp = 0
  }
}

export function wispOrder(w:World, unit:Actor, resource:Actor):Actor | undefined {
  if (unit.kind !== 'wc3_ewsp' || resource.kind !== 'sc2_geyser') return resource
  const cover = w.actors.find(a=>a.hp > 0 && a.hostGeyserId === resource.id)
  if (cover) return cover.team === unit.team ? cover : undefined
  for (const tree of w.actorsForTeam(unit.team)) {
    if (!isLifeTree(tree.kind)) continue
    const bound = entangleMine(w,tree,resource)
    if (bound) return bound
  }
}

// Do not switch wallets or send an exposed wisp across the map when a
// tree is eaten, felled or awakened. Respect orders queued by the player.
export function reattachWisp(w:World, unit:Actor):void {
  const wc = w.rules === 'warcraft'
  const wantAppearance = wc ? 'tree' : 'mineral'
  const busy = new Set(w.actorsForTeam(unit.team)
    .filter(a=>a.hp > 0 && a.order?.action === 'harvest').map(a=>a.order!.target))
  let best:Actor | undefined
  let radius = 380
  for (const node of w.actorsForTeam(NEUTRAL_TEAM)) {
    if (node.resource?.appearance !== wantAppearance || node.resource?.role === 'none' || node.hp <= 0 || busy.has(node.id)) continue
    const d = distance(unit,node)
    if (d < radius && w.sees(unit.team,node)) { best = node; radius = d }
  }
  unit.harvester!.mine = best?.id
  unit.enqueue(best ? {action:'harvest',target:best.id} : {action:'hold'})
  if (!best) w.setNote(unit.team,wc ? '附近没有空树，小精灵已待命' : '附近没有空闲晶矿，小精灵已待命')
}

function chooseSlot(w:World, unit:Actor, target:Actor):number | undefined {
  const count = target.kind === 'wc3_egol' ? depositSlots(w.rules) : 1
  const used = new Set<number>()
  for (const peer of w.actorsForTeam(unit.team)) {
    if (peer.id === unit.id || peer.hp <= 0 || peer.order?.target !== target.id || peer.order.action !== 'harvest') continue
    if (peer.harvester?.boundSlot !== undefined) used.add(peer.harvester.boundSlot)
  }
  for (let slot = 0; slot < count; slot++) if (!used.has(slot)) return slot
}

/** Both forms of gathering are stationary channels. Movement and building
 * commands release the binding through Actor.finish and Harvester.reset. */
export function gatherWisp(w:World, unit:Actor, target:Actor, move:(p:Pos,reach:number)=>boolean):boolean {
  const h = unit.harvester!
  const mine = target.kind === 'wc3_egol'
  const tree = target.resource?.appearance === 'tree'
  if (tree && w.rules !== 'warcraft') return false
  const maxReach = wispGatherReach(target)
  if (h.boundSlot === undefined || distance(unit,target) > maxReach + 15) {
    if (h.boundSlot !== undefined) h.reset()
    if (!move(target,maxReach)) return true
    const slot = chooseSlot(w,unit,target)
    if (slot === undefined) return false
    h.idleTicks=0
    h.boundSlot = slot
    unit.route.reset()
    if (mine) {
      const slots = depositSlots(w.rules)
      const hall = w.findAny(target.entangledBy)
      const facing = hall ? detAtan2(hall.y-target.y,hall.x-target.x)
        : detAtan2(w.nav.height/2-target.y,w.nav.width/2-target.x)
      const angle = facing + Math.PI / slots + (slot / slots) * 2 * Math.PI
      const anchor = {x:target.x + detCos(angle)*stationRadius, y:target.y + detSin(angle)*stationRadius}
      if (w.nav.clear(anchor,anchor,[],D[unit.kind].r)) Object.assign(unit,anchor)
    }
  }
  unit.moving = false
  unit.angle = unit.hullAngle = detAtan2(target.y-unit.y,target.x-unit.x)
  if (!target.ready) return true
  h.boundSource = mine ? 'mine' : tree ? 'tree' : 'mineral'
  h.activelyWorking = true
  const wc = w.rules === 'warcraft'
  const seconds = mine ? (wc ? Number(mineData.B)*depositSlots(w.rules) : 5.2) : (wc ? wispHarvest.durationSec : 4.85)
  if (!h.channel(Math.round(HZ * seconds))) return true
  const primary = mine === wc
  let amount = mine ? (wc ? Number(mineData.A) : 4) : (wc ? Number(wispHarvest.data.A) : 7)
  if (mine) {
    amount = Math.min(amount,target.geyserReserve)
    target.geyserReserve -= amount
    const host = w.findAny(target.hostGeyserId)
    if (host) host.geyserReserve = target.geyserReserve
  } else if (!tree) {
    amount = Math.min(amount,target.hp)
    target.hp -= amount
  }
  w.collect(unit.team,primary ? amount : 0,primary ? 0 : amount,unit,target,true)
  if(amount>0)w.emit('mine',mine?target:unit,target,'impact',mine?'wc_gold':'wc_wood')
  if (mine && target.geyserReserve === 0) {
    severRoots(w,target)
    w.setNote(unit.team,'缠绕矿已采尽，小精灵已退出')
  }
  return true
}
