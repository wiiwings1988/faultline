import type { Actor } from './actor.ts'
import { OrderPathProjection } from './order-path.ts'
import {isAltar} from './crosscraft/hero-state.ts'
import {rootDuration} from './crosscraft/economy.ts'
import {canTargetTrees} from './crosscraft/combat-weapons.ts'
import {factionJob} from './crosscraft/faction-orders.ts'
import {wcBonus} from './crosscraft/battle.ts'
import { snapshotCheats } from './cheats.ts'
import { mirrorCoverage, mirrorPenalty } from './mirror-erosion.ts'
import { anvilSwing } from './sc2-data/anvil.ts'
import { SC2_TERRAN_STATS, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, sc2TrainList, sc2RaceForKind } from '../units/sc2-terran.ts'
import {CARRIER_HANGAR} from '../units/sc2-autocast.ts'
import { isWc3Kind, WC3_UNIT_SPECS } from '../units/wc3-catalog.ts'
import { D, HZ, depositSlots, isLifeTree, hasRelief, stormRegion, isGasExtractorKind, isInSc2PowerMatrix, type Entity, type FX, type Frame } from './shared.ts'
import { point, type World } from './world.ts'

type SeenLaunches = {weapons:Set<number>, spells:Set<string>}
function spellArrival(f:FX):string {
  return f.spellId+':'+f.targetId+':'+((f.tick??0)+Math.round((f.travelSeconds??0)*HZ))
}
function remember<T>(ids:Set<T>,id:T):void {
  ids.add(id)
  if(ids.size>1024)ids.delete(ids.values().next().value!)
}

function hiddenWcShotStyle(f: FX): string | undefined {
  if (f.type !== 'shot' || !f.sourceKind || !isWc3Kind(f.sourceKind)) return undefined
  const k = f.sourceKind.slice(4)
  if (f.style === 'melee' || k==='emtg') return k.toLowerCase().startsWith('u') ? 'wc_slash_soul' : 'wc_slash'
  if ((k === 'hrtt' || k === 'hmtt') && (f.weaponSlot === 2 || f.targetAir)) return 'wc_rocket'
  if ((k === 'hrtt' || k === 'hmtt') && !f.travelSeconds) return 'wc_cannon'
  if (k === 'hgyr' && (f.weaponSlot === 2 || (!f.targetAir && (f.travelSeconds ?? 0) > 0))) return 'wc_bomb'
  if (f.style === 'gauss') return 'wc_bullet'
  if (k === 'echm' && (f.weaponSlot === 1 || f.style === 'wc_lob')) return 'wc_acid'
  if (k === 'uloc') return 'wc_locust'
  if (k === 'ucry') return 'wc_web'
  if (['okod','nftr','nftb','nftt','nftk'].includes(k)) return 'wc_axe'
  if (k === 'otbr') return 'wc_flask'
  if (k === 'uban') return 'wc_shriek'
  if (k === 'Edmm') return 'wc_chaos'
  if (k === 'hwat' || k === 'hwt2' || k === 'hwt3') return 'wc_water'
  if (['ohun','otbk','otrb','owyv','edry','nqb1','nqb2','nqb3'].includes(k)) return 'wc_spear'
  if (f.orb && f.weaponSlot===2) return f.travelSeconds?'wc_orb':'wc_orb_ray'
  if (['ngna','Emoo','Nbrn','Nngs'].includes(k)) return 'wc_arrow'
  if (k==='Nalc') return 'wc_flask'
  const slot = WC3_UNIT_SPECS[f.sourceKind]?.weaponSlots.find(w => w.slot === f.weaponSlot)
  const artillery = slot ? slot.weaponType === 'artillery' : k === 'ebal'
  if (k === 'esen' || k === 'ebal') return artillery ? 'wc_glaive_lob' : 'wc_glaive'
  if (k === 'ufro' || k === 'uzg2' || k === 'unp1' || k === 'unp2' || k === 'Ulic') return 'wc_frost'
  if (['echm','Ofar','oshm','hgry','ngnw','uobs','npn2','nwzg','nwe2','nwe3'].includes(k)) return 'wc_arc'
  if (k === 'umtw') return artillery ? 'wc_plague_lob' : 'wc_plague_stone'
  if (f.style === 'wc_blight') return 'wc_blight'
  if (k === 'etrp' || k === 'ngst' || k === 'nggr') return 'wc_grove_stone'
  if (f.style === 'wc_lob') return artillery ? 'wc_artillery' : 'wc_lob'
  if (['hphx','Hamg','Nfir','Hblm','nkog','nrdk','nfsh','nfsp','nlv1','nlv2','nlv3'].includes(k)) return 'wc_flame'
  if (f.style === 'wc_arrow') return k === 'edry' || k === 'owyv' ? 'wc_arrow_grove' : k.toLowerCase().startsWith('e') ? 'wc_arrow_moon' : 'wc_arrow'
  return k.toLowerCase().startsWith('u') ? 'wc_bolt_decay' : k.toLowerCase().startsWith('o') ? 'wc_bolt_ember' : 'wc_bolt'
}

type FrameIndex = {
  readonly workersByMine: Map<number, number>
  readonly sc2WorkersByMine: Map<number, number>
  readonly minerals: Actor[]
}

/** Snapshot projection is the visibility and ownership boundary. Returned objects are detached. */
export class Observer {
  // Keep only release markers already sent to this viewer. A projectile may
  // outlive the caster without revealing a previously unseen attacker.
  private readonly launches=new WeakMap<World,Map<number,SeenLaunches>>()
  private seenLaunches(world:World, team:number, fx:FX[]):SeenLaunches{
    let teams=this.launches.get(world)
    if(!teams)this.launches.set(world,teams=new Map())
    let seen=teams.get(team)
    if(!seen)teams.set(team,seen={weapons:new Set(),spells:new Set()})
    for(const f of fx)if(f.trackedMissile && f.id!=null){
      if(f.type==='shot')remember(seen.weapons,f.id)
      if(f.type==='spell')remember(seen.spells,spellArrival(f))
    }
    return seen
  }

  private describe(e: Actor, team: number, world: World, index?: FrameIndex): Entity {
    const {id, kind, hp, angle, hullAngle, moving, build} = e
    const view: Entity = {
      id, kind, hp: Math.ceil(hp), angle, moving, cargo: e.harvester?.cargo, build,
      team: e.team, ...point(e), firing: e.flash > 0,
    }
    if (world.rules) {
      view.rules = world.rules
      if (e.resource) {
        const {openingFor: _owner, ...resource} = e.resource
        view.resource = resource
      }
      if (e.camp) view.camp = {...e.camp}
      if (e.sight !== undefined) view.sight = e.sight
      if (e.moving && e.kind.startsWith('wc3_')) view.moveRate = e.moveRate
      if (e.attackWindup && e.attackWindup.due > world.tick && e.focus !== undefined) {
        view.attackWindup = (e.attackWindup.due - world.tick) / HZ
        view.attackRate = e.attackWindup.rate
        view.attackSlot = e.attackWindup.slot
      }
      if (!e.resource) {
        const baseHero = world.heroes.snapshot(e,team)
        view.heroView = world.campaignHooks?.describeHeroView
          ? world.campaignHooks.describeHeroView(e, team, baseHero)
          : baseHero
      }
      if (e.team === team && isLifeTree(kind) && e.ready && !e.uprooted) {
        const bound = world.actorsForTeam(team).some(a=>a.hp>0 && a.entangledBy === e.id)
        view.heroView ??= {actions:[]}
        view.heroView.actions.push({
          id:'hero:cast:Aent',name:'缠绕金矿',description:'选择附近空闲矿洞，根须长成后派小精灵入驻。每棵生命之树可维持一座矿。',
          targeting:'point',aim:'point',cost:0,cd:0,
          disabled:bound ? '已连接矿洞' : e.morphTarget ? '正在升级主基地' : undefined,
        })
      }
      if (e.team===team && kind==='scx_tumor') view.tunnelExitReady=e.scCreepRadius>0
      if (e.entangledBy !== undefined) view.entangledBy = e.entangledBy
      if (e.harvester?.boundSlot !== undefined && e.harvester.activelyWorking) {
        view.boundSlot = e.harvester.boundSlot
        view.target = e.order?.target
      }
    }
    const roster = world.terranRosterOf(e)
    if (roster) view.rosterMode = roster
    if (world.isCustomGhost(e)) {
      view.ghostKit = true
      if (e.ghost) view.ghost = e.ghost.snapshot(world.tick)
    }
    const coverage = mirrorCoverage(e, world.tick)
    if (coverage) {
      view.mirrorCoverage = coverage
      if (mirrorPenalty(e,world.tick,'snapshot')) view.mirrorBroken = true
    }
    const pods = e.sc2Data?.pods
    if (pods) {
      view.podOpen = pods.open
      if (pods.targetId !== undefined) view.podTargetId = pods.targetId
    }
    if (e.sc2Data?.anvil) {
      view.anvil = true
      const swing = anvilSwing(e.sc2Data.weapons[0])
      if (swing) view.anvilSwing = swing
      if (world.scenario !== 'sc2') view.firing = !moving && (swing !== undefined || e.flash > 0)
    }
    if (Math.abs(hullAngle - angle) > 1e-3) view.hullAngle = hullAngle
    if (e.maxEnergy > 0) {
      view.energy = Math.floor(e.energy)
      view.maxEnergy = e.maxEnergy
    }
    if (world.scenario === 'sc2') {
      if (!e.started) view.started = false
      view.maxHp = e.maxHp
      if (e.maxShields > 0) {
        view.shields = Math.ceil(e.shields)
        view.maxShields = e.maxShields
      }
      if (
        isSc2ProtossKind(kind) &&
        SC2_TERRAN_STATS[kind].building &&
        kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && kind !== 'sc2_assimilator'
      ) {
        view.powered = isInSc2PowerMatrix(e, world.actorsForTeam(e.team), e.team)
      }
      if (e.harvester?.gasCargo) view.gasCargo = e.harvester.gasCargo
      if (e.harvester?.activelyWorking) view.gathering = true
      if (e.sacrificeId!==undefined && e.sacrificeTicks>0) view.sacrificing=true
      if (e.kind === 'sc2_geyser' || isGasExtractorKind(kind)) {
        // The saturation badge counts assignments. Work clips count only
        // people already inside a chamber or at a visible work socket.
        view.activeWorkers=e.activeMinerId===undefined ? 0 : 1
        view.reserve = e.geyserReserve
      }
      if (isGasExtractorKind(kind) && e.activeMinerId !== undefined) {
        view.activeGas = true
      }
      if (
        D[kind].building && e.started && build < 1 &&
        (sc2RaceForKind(kind) === 'terran' || sc2RaceForKind(kind) === 'wc_human') &&
        kind !== 'sc2_tech_lab' && kind !== 'sc2_reactor'
      ) {
        const activeBuilder = e.builderId !== undefined ? world.find(e.builderId) : undefined
        const hasWelder = !!activeBuilder &&
          activeBuilder.order?.action === 'build' &&
          activeBuilder.order.target === e.id
        if (!hasWelder) view.halted = true
      }
      const dataHints = world.sc2Data.describePresentation(e)
      if (dataHints) {
        view.firing = dataHints.firing
        view.armor = dataHints.armor
        if (dataHints.combatReady) view.combatReady = true
        if (dataHints.aimAir) view.aimAir = true
        if (dataHints.stimmed) view.stimmed = true
        if (dataHints.shielded) view.shielded = true
        if (dataHints.wireframeKey) view.wireframeKey = dataHints.wireframeKey
        if (Math.abs(dataHints.moveSpeedRatio - 1) > 0.02) {
          view.moveRate = Number(dataHints.moveSpeedRatio.toFixed(2))
        }
        if (dataHints.marauderWalkRate !== undefined) {
          view.marauderWalkRate = Number(dataHints.marauderWalkRate.toFixed(3))
        }
        if (Math.abs(dataHints.atkSpeedRatio - 1) > 0.02) {
          view.attackRate = Number(dataHints.atkSpeedRatio.toFixed(2))
        }
      } else {
        if (isSc2Kind(kind)) view.armor = world.sc2Data.armorOf(e)
        if (e.stimTicks > 0) view.stimmed = true
      }
      if (kind === 'sc2_marauder' && world.hasMirrorArmor(e)) view.mirrorArmor = true
      if (e.flying) view.flying = true
      if (e.concealed) view.cloaked = true
      if (e.burrowed) view.burrowed = true
      if ((e.concealed || e.burrowed) && e.team !== team) view.detected = true
      if (e.spellAnim && e.spellTicks > 0) {
        view.spell = e.spellAnim
        const remaining=world.heroes.windupRemaining(e)
        if (remaining && remaining>0) view.castWindup=remaining
      }
      if (kind === 'sc2_reaper' && !e.flying && moving && e.sc2Data && e.sc2Data.cliffJumpTicks > 0) {
        view.cliffJumpTicks = e.sc2Data.cliffJumpTicks
        view.cliffProgress = e.sc2Data.cliffProgress
        const jump=e.sc2Data.cliffJump
        if (jump && hasRelief(world.map)) {
          const region=stormRegion(world.map)
          const fromH=region.heightAt(jump.start.x,jump.start.y)
          const toH=region.heightAt(jump.end.x,jump.end.y)
          let peakH=Math.max(fromH,toH)
          for (let s=1; s<8; s++) {
            const q=s/8
            const h=region.heightAt(
              jump.start.x+(jump.end.x-jump.start.x)*q,
              jump.start.y+(jump.end.y-jump.start.y)*q,
            )
            if (h>peakH) peakH=h
          }
          view.cliffHeights=[fromH,toH,peakH]
        }
      }
      if (e.timedLifeMax > 0 && e.timedLifeTicks > 0) {
        view.lifeRatio = Math.max(0, Math.min(1, e.timedLifeTicks / e.timedLifeMax))
      }
      if (isSc2Kind(kind) && SC2_TERRAN_STATS[kind].cargoCap) {
        view.cargoCount = e.cargoIds.length
        view.cargoCap = SC2_TERRAN_STATS[kind].cargoCap
        if (e.team === team && e.cargoIds.length > 0) {
          if (kind === 'sc2_bunker') view.passengerIds = e.cargoIds.slice()
          view.passengers = e.cargoIds.map(cid => world.findAny(cid)?.kind).filter((k): k is Entity['kind'] => !!k)
        }
      }
      if (e.addonId !== undefined) view.addonId = e.addonId
      if (e.parentId !== undefined) view.parentId = e.parentId
      if (e.morphTarget && e.morphTotal > 0) {
        view.morphTarget = e.morphTarget
        view.morphProgress = Math.min(1, Math.max(0, 1 - e.morphTicks / e.morphTotal))
      }
      if (e.liberatorZone) view.liberatorZone = {...e.liberatorZone}
      if (e.tumorSpent) view.tumorSpent = true
      if (e.generatingCreep) view.generatingCreep = true
      if (e.uprooted) view.uprooted = true
      if (e.rootTicks) view.morphProgress = 1-e.rootTicks/rootDuration
      if (e.focus !== undefined && (kind === 'wc3_hgyr' || kind === 'wc3_hrtt' || kind === 'wc3_Nalc')) {
        const aim = world.find(e.focus)
        if (aim?.flying && (aim.team === team || world.canTarget(team,aim))) view.aimAir = true
      }
      if (e.guardianShieldTicks > 0) view.guardianShield = true
      if (e.chronoTicks > 0) view.chronoBoosted = true
      if (e.prismaticTicks > 0) view.prismatic = true
      if (e.slowTicks>0 && e.fungalUntil>world.tick && !D[kind].building) view.fungalSlowed=true
      if (e.armorDebuffTicks>0 && e.antiArmorUntil>world.tick) view.armorDebuffed=true
      if (e.lockTicks>0 && e.lockTargetId!=null) view.lockTargetId=e.lockTargetId
      if (e.afterburnerTicks>0) view.afterburning=true
      if (e.injectTicks>0) view.injecting=true
      if (e.extraSupply) view.extraSupply=true
      if (kind==='sc2_immortal' && e.barrierTicks>0 && e.barrierHp>0) view.barrierActive=true
      if (e.castTicks>0 && (e.castAbility==='yamato_cannon'||e.castAbility==='tactical_jump'))
        view.abilityCharge=e.castAbility
      if (e.invulnerable) view.invulnerable = true
      if (e.unselectable) view.unselectable = true
      if (e.hero) view.hero = true
      if (e.customName) view.customName = e.customName
      if (e.ugcRawcode) view.ugcRawcode = e.ugcRawcode
      if (e.ugcModel) view.ugcModel = e.ugcModel
      if (e.ugcIcon) view.ugcIcon = e.ugcIcon
      if (e.scriptAnim) view.scriptAnim = e.scriptAnim
      if (Math.abs(e.scale - 1) > 0.02) view.scale = e.scale
      if (e.ugcFlyHeight > 0.5) view.flyHeight = Number((e.ugcFlyHeight * 0.375).toFixed(2))
      if (e.ugcAlpha < 255) view.vertexAlpha = Number((e.ugcAlpha / 255).toFixed(3))
      if (e.ugcTint) view.vertexTint = e.ugcTint
      if (Math.abs(e.ugcTimeScale - 1) > 0.02) {
        view.moveRate = Number(((view.moveRate ?? 1) * e.ugcTimeScale).toFixed(2))
        view.attackRate = Number(((view.attackRate ?? 1) * e.ugcTimeScale).toFixed(2))
      }
    }
    if (e.firebat) {
      view.firebat = e.firebat.snapshot()
      view.firing = e.firebat.firing
    }
    if (world.rules && view.armor !== undefined && !e.resource) {
      view.armor = world.sc2Data.armorOf(e, 'snapshot')
    }
    if (view.armor === undefined && (coverage || kind === 'medic')) view.armor = world.sc2Data.armorOf(e)
    if ((kind==='medic'||kind==='sc2_medivac') && e.healingTarget!==undefined)
      view.healingTarget=e.healingTarget
    if (kind==='medic' && e.team===team && e.order?.action==='heal')view.medicTarget=e.order.target
    if (e.team === team) {
      if (!e.started) view.started = false
      view.order = e.morphTarget ? 'morph' : (e.researchJob ? 'research' : (e.order?.action || 'idle'))
      view.target ??= e.focus ?? e.order?.target
      if (e.abilityCds.size > 0) {
        const cds: Record<string, number> = {}
        for (const [ab, ticks] of e.abilityCds) {
          if (ticks > 0) cds[ab] = Math.ceil(ticks / 20)
        }
        if (Object.keys(cds).length) view.cooldowns = cds
      }
      if (world.scenario === 'sc2' && e.ready && !e.flying) {
        if (isGasExtractorKind(kind)) {
          view.workers = index
            ? (index.workersByMine.get(e.id) ?? 0)
            : world.actors.filter(w => w.team === team && w.hp > 0 && w.harvester?.mine === e.id).length
          view.workersMax = depositSlots(world.rules)
        } else if (
          kind === 'sc2_command_center' || kind === 'sc2_orbital_command' || kind === 'sc2_planetary_fortress' ||
          kind === 'sc2_hatchery' || kind === 'sc2_lair' || kind === 'sc2_hive' ||
          kind === 'sc2_nexus'
        ) {
          if (index) {
            let patchCount = 0
            let workerCount = 0
            const mins = index.minerals
            const r2 = 420 * 420
            for (let i = 0; i < mins.length; i++) {
              const m = mins[i]
              const dx = m.x - e.x, dy = m.y - e.y
              if (dx * dx + dy * dy <= r2) {
                patchCount++
                workerCount += index.sc2WorkersByMine.get(m.id) ?? 0
              }
            }
            view.workers = workerCount
            view.workersMax = Math.min(16, Math.max(8, patchCount * 2))
          } else {
            const nearPatches = new Set(
              world.actors.filter(m => m.kind === 'sc2_mineral' && m.resource?.role !== 'none' && m.hp > 0 && (m.x - e.x) ** 2 + (m.y - e.y) ** 2 <= 420 ** 2).map(m => m.id),
            )
            view.workers = world.actors.filter(w => w.team === team && isSc2WorkerKind(w.kind) && w.hp > 0 && w.harvester?.mine !== undefined && nearPatches.has(w.harvester.mine)).length
            view.workersMax = Math.min(16, Math.max(8, nearPatches.size * 2))
          }
        }
      }
      if (world.rules && canTargetTrees(e,world.upgrades[team])) view.canTargetTrees = true
      if (e.autoRepair) view.autoRepair = true
      if (e.sc2Autocast) view.sc2Autocast = {...e.sc2Autocast}
      if (e.kind === 'sc2_carrier') {
        view.interceptors = (e.interceptorStock ?? CARRIER_HANGAR.initial) + e.interceptorIds.filter(id => world.find(id)).length
      }
      if (e.preferAir) view.preferAir = true
      if (e.militiaTicks) view.militiaSeconds = Math.ceil(e.militiaTicks/20)
      if (world.rules === 'warcraft' && isAltar(kind)) {
        if (!world.heroes.hasHero(team)) view.firstHeroFree = true
        const blocked = sc2TrainList(kind).filter(item=>!world.heroes.canTrain(team,item.kind))
        if (blocked.length) view.unavailableHeroes = blocked.map(item=>item.kind)
      }
      if (e.unsummoning) view.unsummoning = true
      const job = world.rules && factionJob(e)
      if (e.rootTicks) {
        view.factionJob = e.uprooted ? '扎根' : '拔根'
        view.progress = 1-e.rootTicks/rootDuration
      } else if (e.revival) {
        view.factionJob = '复活 ' + D[e.revival.kind].name
        view.progress = Math.min(1,(world.tick-e.revival.start)/Math.max(1,e.revival.end-e.revival.start))
      } else if (e.ugcTask) {
        view.factionJob = e.ugcTask.name
        view.progress = e.ugcTask.progress
      } else if (job) {
        view.factionJob = job.name
        view.progress = job.progress
      } else if (e.morphTarget && e.morphTotal > 0) {
        view.progress = Math.min(1, 1 - e.morphTicks / e.morphTotal)
      } else if (e.researchJob) {
        view.research = e.researchJob
        view.progress = e.researchProgress
      } else if (!e.mobile || e.factory) {
        view.progress = e.factory?.progress ?? 0
        const q = e.factory?.jobs.slice() ?? []
        if (e.factory?.reactorJob) {
          q.splice(1, 0, e.factory.reactorJob)
          view.reactorJob = e.factory.reactorJob
          view.reactorProgress = e.factory.reactorProgress
        }
        view.queue = q
        if (e.factory?.rally) view.rally = point(e.factory.rally)
      }
    }
    return view
  }

  frame(
    world: World,
    team: number,
    opts?: {preserveEvents?: boolean; connectedTeams?: ReadonlySet<number>},
  ): Frame {
    const coveredGeyserIds = new Set<number>()
    const workersByMine = new Map<number, number>()
    const sc2WorkersByMine = new Map<number, number>()
    const minerals: Actor[] = []
    const geysers: Actor[] = []
    const unhostedExtractors: Actor[] = []
    const isSc2 = world.scenario === 'sc2'
    for (let i = 0; i < world.actors.length; i++) {
      const a = world.actors[i]
      if (a.hp <= 0) continue
      if (a.kind === 'sc2_mineral') {
        if (a.resource?.role !== 'none') minerals.push(a)
      } else if (a.kind === 'sc2_geyser') {
        geysers.push(a)
      }
      if (isSc2 && a.team === team && a.harvester?.mine !== undefined &&
          (!world.rules || (a.order?.action === 'harvest' && a.harvester.mine === a.order.target &&
            ((a.kind !== 'wc3_ewsp' && a.kind !== 'wc3_uaco') || a.harvester.activelyWorking)))) {
        const mid = a.harvester.mine
        workersByMine.set(mid, (workersByMine.get(mid) ?? 0) + 1)
        if (isSc2WorkerKind(a.kind)) {
          sc2WorkersByMine.set(mid, (sc2WorkersByMine.get(mid) ?? 0) + 1)
        }
      }
      if ((!isSc2 || a.started) && isGasExtractorKind(a.kind)) {
        if (a.hostGeyserId !== undefined) coveredGeyserIds.add(a.hostGeyserId)
        else unhostedExtractors.push(a)
      }
    }
    for (let i = 0; i < unhostedExtractors.length; i++) {
      const a = unhostedExtractors[i]
      for (let j = 0; j < geysers.length; j++) {
        const g = geysers[j]
        if ((g.x - a.x) ** 2 + (g.y - a.y) ** 2 < 32 ** 2) coveredGeyserIds.add(g.id)
      }
    }
    const index: FrameIndex = {workersByMine, sc2WorkersByMine, minerals}
    const entities: Entity[] = []
    for (let i = 0; i < world.actors.length; i++) {
      const e = world.actors[i]
      if (e.hp <= 0 || e.hidden || e.garrisonId !== undefined) continue
      if (e.ugcAlpha <= 4 && e.unselectable) continue
      if (isSc2 && !e.started && e.team !== team) continue
      if (e.kind === 'sc2_geyser' && coveredGeyserIds.has(e.id)) continue
      if (e.team !== team && e.team !== 2 && !world.sharesVision(team, e.team)) {
        if (!world.sees(team, e)) continue
        // Burrowed/cloaked enemies without detection remain hidden from targeting & snapshot!
        if ((e.concealed || e.burrowed) && !world.isDetected(team, e)) continue
      }
      entities.push(this.describe(e, team, world, index))
    }
    // Distance-based vision alone is insufficient for cloaked, loaded or lost patients.
    const visible = new Map<number,Entity>()
    for (const e of entities) visible.set(e.id,e)
    const paths=isSc2 ? new OrderPathProjection(visible) : undefined
    for (const e of entities) {
      // Publish work only when both endpoints are visible. Never project an
      // enemy's queued orders, path or hidden resource via a beam attachment.
      if (isSc2 && e.gathering && e.hp>0) {
        const order=world.findAny(e.id)?.order
        const target=order?.target===undefined ? undefined : visible.get(order.target)
        if (target && target.hp>0 && order) {
          const action=order.action
          if (action==='harvest') {
            const scatter=target.kind==='sc2_mineral' || target.kind==='ore'
            const resource=world.rules==='warcraft' ? (scatter?'lumber':'gold') : (scatter?'mineral':'gas')
            e.work={action,target:target.id,resource}
            if (target.activeWorkers!==undefined) target.activeWorkers++
          } else if (action==='build' || action==='repair') e.work={action,target:target.id}
        }
      }
      if (paths && e.team===team && e.order!=='idle') {
        const path=paths.read(world.findAny(e.id)?.orders)
        if (path) e.orderPath=path
      }
      if (e.lockTargetId!=null && !visible.has(e.lockTargetId))delete e.lockTargetId
      if (e.entangledBy !== undefined && !visible.has(e.entangledBy)) delete e.entangledBy
      if (e.boundSlot !== undefined && !visible.has(e.target!)) {
        delete e.boundSlot
        delete e.target
      }
      if (e.podOpen !== undefined) {
        if (e.podTargetId !== undefined && !visible.has(e.podTargetId)) delete e.podTargetId
        if (e.target !== undefined && !visible.has(e.target)) delete e.target
      }
      if (e.healingTarget !== undefined && !visible.has(e.healingTarget)) delete e.healingTarget
      if (e.target !== undefined && !visible.has(e.target) &&
          (e.order==='attack' || world.isCustomGhost(world.findAny(e.target)))) delete e.target
      if (e.medicTarget !== undefined && !visible.has(e.medicTarget)) {
        delete e.medicTarget
        delete e.target
      }
    }
    // Both versions of the launcher may hit after losing sight. Hit events
    // identify the victim, not the shooter. Blast visibility is independent.
    let fx = world.events.filter(f =>
      world.eventAllowed(f, team) &&
      (f.type!=='delivery' && f.type!=='mine' || f.shooterId!==undefined && visible.has(f.shooterId)) &&
      (f.type !== 'hit' || f.weaponEffect !== 'PunisherGrenadesLaunchSet' ||
        (f.subject !== undefined && visible.has(f.subject.id))) &&
      (f.type !== 'mirror' || (f.subject !== undefined && visible.has(f.subject.id))) &&
      (f.readyUnitId === undefined || visible.has(f.readyUnitId)) &&
      (f.healTargetId === undefined || (visible.has(f.shooterId!) && visible.has(f.healTargetId))) &&
      ((f.type === 'ready' && !f.scAbility || f.type === 'hurt')
        ? f.team === team
        : (((f.type !== 'shot' || f.shooterId !== undefined) &&
            (f.team === team || world.sharesVision(team, f.team))) ||
           world.sees(team, f))) &&
      (f.tx === undefined || world.sees(team, {x: f.tx, y: f.ty!})))
    const seen=world.rules && fx.length ? this.seenLaunches(world,team,fx) : undefined
    if(seen && fx.some(f=>f.phase==='land'))fx=fx.filter(f=>f.phase!=='land' || seen.spells.has(spellArrival(f)))
    const lethal = new Set<number>()
    for (let i = 0; i < fx.length; i++) {
      const s = fx[i].subject
      if (fx[i].type === 'blast' && s !== undefined) lethal.add(s.id)
    }
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i]
      const hidePod = f.podTargetId !== undefined && !visible.has(f.podTargetId)
      const hideMirror = f.mirrorTargetId !== undefined && !visible.has(f.mirrorTargetId)
      const hideFrom = f.fromId !== undefined && !visible.has(f.fromId) && !lethal.has(f.fromId)
      const hideTarget = f.targetId !== undefined && !visible.has(f.targetId) && !lethal.has(f.targetId)
      const hideSource = f.sourceKind && f.shooterId !== undefined && !visible.has(f.shooterId)
      const hideAngle = (f.hitAngle!==undefined || !!f.wcContact) && !visible.has(world.hitSource(f)??-1)
      const privateAmount=f.team!==team && (f.amount!==undefined || f.replenishLife!==undefined)
      if (!hidePod && !hideMirror && !hideFrom && !hideTarget && !hideSource && !hideAngle && !privateAmount) continue
      // Other viewers may still see this target when the server projects their own frame.
      const projected = fx[i] = {...f}
      if (privateAmount || hideTarget) {
        if (privateAmount) delete projected.amount
        if (f.replenishLife!==undefined) {
          projected.replenishLife=Number(!hideTarget && f.replenishLife>0)
          projected.replenishMana=Number(!hideTarget && (f.replenishMana??0)>0)
        }
      }
      if (hideAngle) {
        delete projected.hitAngle
        const shot=f.wcContact?.shot
        if(shot!=null && seen?.weapons.has(shot))projected.wcContact={shot}
        else delete projected.wcContact
      }
      if (hidePod) delete projected.podTargetId
      if (hideMirror) delete projected.mirrorTargetId
      if (hideFrom) {
        delete projected.fromId
        delete projected.missileIndex
      }
      if (hideTarget) {
        delete projected.targetId
        delete projected.targetAir
        if (f.type === 'shot') {
          delete projected.hitDamage
          if(f.sourceKind?.startsWith('wc3_') || f.style?.startsWith('wc_'))projected.releaseOnly=true
        }
      }
      if (hideSource) {
        const safeStyle = hiddenWcShotStyle(f)
        if (safeStyle) projected.style = safeStyle
        delete projected.shooterId
        delete projected.sourceKind
        delete projected.impaleYaw
        delete projected.attackSpellId
        if (f.scAbility && f.scPhase!=='depart') delete projected.scAbility
        delete projected.orb
        delete projected.weaponSlot
      }
    }
    const note = world.noteFor(team)
    if (!opts?.preserveEvents) {
      world.events.length = 0
      world.clearNote()
    } else {
      world.clearNote(team)
    }
    const base: Frame = {
      ...(world.rules ? {rules:world.rules} : {}),
      ...(world.map !== 'training' ? {map: world.map} : {}),
      ...(world.weather ? {weather: world.weather.snapshot()} : {}),
      tick: world.tick,
      entities,
      money: world.money[team] ?? 0,
      ...world.population(team),
      winner: world.winner,
      fx,
      note,
      kills: world.kills[team] ?? 0,
    }
    if (world.rules) {
      const corpses=world.heroes.corpsesFor(team)
      if(corpses?.length)base.corpses=corpses
      const blight = world.blight.snapshot(world,team)
      if (blight) base.blight = blight
    }
    if (world.rules === 'warcraft') {
      base.goldIncomeTenths = world.goldIncomeTenths(team)
      base.heroLoot = world.heroes.lootFor(team)
      if (world.isNight() && world.moonUntil > world.tick) base.moonUntil = world.moonUntil
      const zones = world.blightZones.filter(zone=>zone.until>world.tick && world.sees(team,zone))
      if (zones.length) base.blightZones = zones.map(zone=>({...zone}))
    }
    const sharedAllies = world.allyTeamsOf(team)
    if (world.multiSeat) {
      base.viewerTeam = team
      base.viewerSide = world.sideOf(team)
      base.allyTeams = sharedAllies
      base.players = world.playerInfos(opts?.connectedTeams)
      base.winnerSide = world.winnerSide
    } else if (sharedAllies.length > 1) {
      base.allyTeams = sharedAllies
    }
    if (team === 0 && !world.multiSeat) {
      const cheatSnap = snapshotCheats(world.cheats)
      if (cheatSnap) base.cheats = cheatSnap
    }
    const teamLingering = world.visionRemnants.filter(v => world.sharesVision(team, v.team))
    if (teamLingering.length) {
      base.lingeringSight = teamLingering.map(v => ({
        x: v.x,
        y: v.y,
        r: v.r,
        team: v.team,
        ...(v.flying ? {flying: true} : {}),
      }))
    }
    if (world.scenario === 'sc2') {
      base.gas = world.gas[team] ?? 0
      base.upgrades = [...(world.upgrades[team] ?? [])]
      base.rosterMode = world.rosterFor(team)
      base.playerRace = world.teamRaces[team] ?? 'terran'
      const foeTeam = world.multiSeat
        ? world.seats.find(s => s.side !== world.sideOf(team))?.team ?? 1
        : team === 1 ? 0 : 1
      base.aiRace = world.teamRaces[foeTeam] ?? 'terran'
      if (base.aiRace === 'terran') base.aiRosterMode = world.rosterFor(foeTeam)
      if (world.sweeps.length) {
        base.sweeps = world.sweeps.filter(s=>s.team===team || world.sharesVision(team,s.team))
          .map(s => ({x:s.x,y:s.y,r:s.r,team:s.team,...(s.spellId && {spellId:s.spellId})}))
      }
      const creepSnap = world.creep.projectForTeam(
        team,
        world.actors,
        world.sweeps,
        team === 0 && !world.multiSeat && world.cheats.mapRevealed,
        world.visionRemnants,
        (world.multiSeat || sharedAllies.length > 1) ? sharedAllies : undefined,
      )
      if (creepSnap) base.creep = creepSnap
    }
    return base
  }
}
