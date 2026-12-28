import {Sim} from '../domain/sim.ts'
import {ProductionPlan} from '../domain/production-plan.ts'
import {HZ, installLocalRegion, type FX} from '../domain/shared.ts'
import {makeLocalRegion, makeCampaignRegion} from '../domain/field-layout.ts'
import {SC2_CAMPAIGN_SCRIPTS} from '../domain/sc2-campaign/catalog.ts'
import {Sc2CampaignDriver} from '../domain/sc2-campaign/runtime.ts'
import {Wc3UgcDriver} from '../domain/wc3-ugc/driver.ts'
import type {Reply} from '../application/contracts.ts'
import type {MatchRequest} from './match.ts'
import {FrontierEconomy} from '../domain/frontier-economy.ts'
import type {FrontierPlacement, FrontierReply, FrontierRequest} from './frontier-match.ts'
import {MenuDefenseSimulation} from '../domain/menu-defense.ts'
import type {MenuDefenseReply, MenuDefenseRequest} from './menu-defense-match.ts'
import {compareLockstepActions} from './net-protocol.ts'
import {
  applyLockstepAction,
  createMultiplayerSim,
  replayMatchToTick,
  stepMultiplayerTick,
  type MultiplayerSimBundle,
} from './sim-replay.ts'
import type {LockstepFrameItem, LockstepReply, LockstepRequest} from './lockstep-match.ts'

// Commands and fixed steps share one FIFO. A test driver may replace the clock only.
class MatchClock {
  private sim!: Sim
  private plan = new ProductionPlan()
  private rate = 0
  private last = 0
  private fraction = 0
  private manual = false
  private lastSentCreepRev = -1

  private advance(count: number, request?: number) {
    const fx: FX[] = []
    let note: string | undefined
    for (let i = 0; i < count && this.sim.winner === null; i++) {
      if (this.plan.due(this.sim.tick)) {
        const view = this.sim.frame()
        fx.push(...view.fx)
        note = view.note ?? note
        for (const order of this.plan.orders(view)) this.sim.command(order)
      }
      this.sim.step()
    }
    const frame = this.sim.frame()
    if (fx.length) frame.fx = fx.concat(frame.fx)
    frame.note ??= note
    if (frame.winner !== null) this.rate = 0
    let creepUnchanged = false
    const creepRev = frame.creep?.revision ?? -1
    if (frame.creep && creepRev === this.lastSentCreepRev) {
      creepUnchanged = true
      frame.creep = undefined
    } else {
      this.lastSentCreepRev = creepRev
    }
    postMessage({frame, request, ...(creepUnchanged ? {creepUnchanged: true} : {})} satisfies Reply)
  }
  receive(r: MatchRequest) {
    if (r.type === 'reset') {
      this.rate = 0
      this.fraction = 0
      this.manual = r.manual
      this.lastSentCreepRev = -1
      if (r.campaign) {
        const md = r.campaign.mapData
        const script = SC2_CAMPAIGN_SCRIPTS[r.campaign.missionId]
        if (!script) throw Error('未找到战役剧本：' + r.campaign.missionId)
        installLocalRegion(makeCampaignRegion(md.terrain))
        const driver = new Sc2CampaignDriver(md, script, r.campaign.difficulty)
        this.sim = new Sim('sc2', 'local', 'sc2', r.playerRace ?? 'terran', 'terran', 'none', driver)
      } else {
        if (r.map === 'local') {
          if (!r.layout) throw Error('缺少本地地图数据')
          installLocalRegion(makeLocalRegion(r.layout))
        }
        const wc3Ugc = r.map === 'local' && r.layout?.crosscraft?.mode === 'ugc_scripted'
          ? r.layout.crosscraft.ugc
          : undefined
        if (wc3Ugc) {
          const seed = r.manual ? 0x5eed1234 : crypto.getRandomValues(new Uint32Array(1))[0]
          const driver = new Wc3UgcDriver(wc3Ugc, seed)
          this.sim = new Sim('sc2', 'local', 'sc2', r.playerRace ?? 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', seed)
        } else {
          // A local duel can now carry seats solely to distinguish the two rosters.
          // Keep the original duel economy and spawn layout in that case.
          const localDuel = r.seats?.length === 2 &&
            r.seats.some(s => s.team === 0 && s.kind === 'human') &&
            r.seats.some(s => s.team === 1 && s.kind === 'ai')
          this.sim = new Sim(
            r.scenario,
            r.map,
            r.rosterMode ?? 'custom',
            r.playerRace ?? 'terran',
            r.aiRace ?? 'terran',
            r.aiProfile ?? 'full',
            undefined,
            r.seats,
            'dynamic',
            r.manual ? undefined : crypto.getRandomValues(new Uint32Array(1))[0],
            localDuel,
          )
        }
      }
      this.plan = new ProductionPlan()
      this.advance(0)
    } else if (r.type === 'command') this.sim.command(r.command)
    else if (r.type === 'debug-death') {
      if (this.rate > 0) this.sim.debugDeath(r.ids, r.cause, r.deathType)
    }
    else if (r.type === 'debug-marine') {
      if (this.rate > 0) this.sim.debugMarine(r.team, r.at, r.kind, r.count)
    }
    else if (r.type === 'debug-ai') {
      this.sim.debugAi(r.action)
      this.advance(0)
    }
    else if (r.type === 'debug-cheat') {
      this.sim.debugCheat(r.code)
      this.advance(0)
    }
    else if (r.type === 'surrender') {
      this.sim.surrender(0)
      this.advance(0)
    }
    else if (r.type === 'skip-cinematic') {
      this.sim.skipCinematic()
      this.advance(0)
    }
    else if (r.type === 'call-merc') {
      this.sim.callMercenary(r.mercId)
      this.advance(0)
    }
    else if (r.type === 'save-checkpoint') {
      this.sim.saveCheckpoint(r.label)
      this.advance(0)
    }
    else if (r.type === 'load-checkpoint') {
      this.sim.loadCheckpoint()
      this.advance(0)
    }
    else if (r.type === 'plan') this.plan.configure(r.value)
    else if (r.type === 'rate') { this.rate = r.speed; this.last = performance.now() }
    else if (r.type === 'step' && this.manual) {
      this.advance(this.rate ? r.ticks : 0, r.request)
    }
  }
  pump() {
    if (!this.rate || this.manual) return
    const now = performance.now()
    this.fraction += Math.min(now - this.last, 200) * HZ * this.rate / 1000
    this.last = now
    const whole = Math.floor(this.fraction)
    if (!whole) return
    this.fraction -= whole
    this.advance(whole)
  }
  nextDelayMs(): number {
    if (!this.rate || this.manual) return 50
    const elapsed = Math.min(performance.now() - this.last, 200) * HZ * this.rate / 1000
    const rem = 1 - (this.fraction + elapsed)
    if (rem <= 0) return 1
    return Math.max(1, Math.min(50, Math.floor(rem * 1000 / (HZ * this.rate))))
  }
}

// Frontier Defense owns its independent F0–F5 simulation and FIFO in the shared Worker host.
class FrontierClock {
  private model?: FrontierEconomy
  private paused = false
  private last = 0
  private fraction = 0

  private publish(placement?: FrontierPlacement) {
    if (!this.model) return
    postMessage({
      type: 'frontier-snapshot', snapshot: this.model.snapshot(), paused: this.paused,
      ...(placement === undefined ? {} : {placement}),
    } satisfies FrontierReply)
  }

  private fail(error: unknown) {
    this.paused = true
    postMessage({
      type: 'frontier-error',
      message: error instanceof Error ? error.message : String(error),
    } satisfies FrontierReply)
  }

  receive(request: FrontierRequest) {
    try {
      if (request.type === 'frontier-reset') {
        this.model = new FrontierEconomy(request.mode)
        this.paused = false
        this.fraction = 0
        this.last = performance.now()
        this.publish()
        return
      }
      if (!this.model) throw new Error('边境防线对局尚未建立')
      switch (request.type) {
        case 'frontier-mode':
          this.model.setMode(request.mode)
          this.paused = false
          this.fraction = 0
          this.last = performance.now()
          this.publish()
          break
        case 'frontier-place':
          this.publish(this.model.place(...request.args))
          break
        case 'frontier-wall-line':
          this.publish(this.model.placeWallLine(request.from, request.to))
          break
        case 'frontier-upgrade':
          this.model.upgradeBuilding(request.id)
          this.publish()
          break
        case 'frontier-priority':
          this.model.setArrivalPriority(request.priority)
          this.publish()
          break
        case 'frontier-enabled':
          this.model.setEnabled(request.id, request.enabled)
          this.publish()
          break
        case 'frontier-gate-policy':
          this.model.setGatePolicy(request.id, request.policy)
          this.publish()
          break
        case 'frontier-armory-mode':
          this.model.setArmoryMode(request.id, request.mode)
          this.publish()
          break
        case 'frontier-garrison-plan':
          this.model.setGarrisonPlan(request.targetGarrison, request.zoneTargets)
          this.publish()
          break
        case 'frontier-repair-all':
          this.model.repairAll()
          this.publish()
          break
        case 'frontier-squad-move':
          this.model.squadMove(request.x, request.y, request.attackMove)
          this.publish()
          break
        case 'frontier-squad-recall':
          this.model.squadRecall(request.zone)
          this.publish()
          break
        case 'frontier-squad-skill':
          this.model.squadSkill()
          this.publish()
          break
        case 'frontier-choose-perk':
          this.model.choosePerk(request.perk)
          this.publish()
          break
        case 'frontier-resolve-poi':
          this.model.resolvePoi(request.poiId, request.choice)
          this.publish()
          break
        case 'frontier-start-wave':
          this.model.startWave()
          this.publish()
          break
        case 'frontier-early-wave':
          this.model.triggerEarlyWave()
          this.publish()
          break
        case 'frontier-advance-chapter':
          this.model.advanceChapter()
          this.publish()
          break
        case 'frontier-retry-checkpoint':
          this.model.retryCheckpoint()
          this.paused = false
          this.publish()
          break
        case 'frontier-export-save':
          postMessage({type: 'frontier-save', raw: this.model.exportSave()} satisfies FrontierReply)
          break
        case 'frontier-import-save': {
          const res = this.model.importSave(request.raw)
          if (!res.ok) this.fail(res.reason ?? '存档加载失败')
          else { this.paused = false; this.publish() }
          break
        }
        case 'frontier-pause':
          this.paused = request.paused
          this.last = performance.now()
          this.publish()
          break
      }
    } catch (error) {
      this.fail(error)
    }
  }

  pump() {
    if (!this.model || this.paused) return
    try {
      const now = performance.now()
      this.fraction += Math.min(now - this.last, 200) * HZ / 1000
      this.last = now
      const whole = Math.floor(this.fraction)
      if (!whole) return
      this.fraction -= whole
      for (let i = 0; i < whole; i++) this.model.step()
      this.publish()
    } catch (error) {
      this.fail(error)
    }
  }
}

class MenuDefenseClock {
  private model?: MenuDefenseSimulation
  private paused = false
  private last = 0
  private fraction = 0

  private publish() {
    if (!this.model) return
    postMessage({
      type: 'menu-defense-frame',
      frame: this.model.frame(),
      paused: this.paused,
    } satisfies MenuDefenseReply)
  }

  private fail(error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    postMessage({type: 'menu-defense-error', message} satisfies MenuDefenseReply)
  }

  receive(request: MenuDefenseRequest) {
    try {
      if (request.type === 'menu-defense-start') {
        // Publish the mining base immediately. Only the first visible
        // battlefield frame may release the clock and begin deployment.
        this.model = new MenuDefenseSimulation(0, request.attackFaction)
        this.paused = true
        this.fraction = 0
        this.last = performance.now()
        this.publish()
      } else if (request.type === 'menu-defense-unlock') {
        this.model?.unlockKinds(request.kinds)
      } else if (request.type === 'menu-defense-pause') {
        this.paused = request.paused
        this.fraction = 0
        this.last = performance.now()
      }
    } catch (error) {
      this.fail(error)
    }
  }

  pump() {
    if (!this.model || this.paused) return
    try {
      const now = performance.now()
      this.fraction += Math.min(now - this.last, 160) * HZ / 1000
      this.last = now
      const whole = Math.floor(this.fraction)
      if (!whole) return
      this.fraction -= whole
      for (let i = 0; i < whole; i++) this.model.step()
      this.publish()
    } catch (error) {
      this.fail(error)
    }
  }
  nextDelayMs(): number {
    if (!this.model || this.paused) return 50
    const elapsed = Math.min(performance.now() - this.last, 160) * HZ / 1000
    const rem = 1 - (this.fraction + elapsed)
    if (rem <= 0) return 1
    return Math.max(1, Math.min(50, Math.floor(rem * 1000 / HZ)))
  }
}

class LockstepClock {
  private bundle?: MultiplayerSimBundle
  private viewerTeam = 0
  private lastSentCreepRev = -1
  private nextHashTick = 20

  private packFrame(frame: ReturnType<Sim['frame']>): LockstepFrameItem {
    const creepRev = frame.creep?.revision ?? -1
    if (frame.creep && creepRev === this.lastSentCreepRev) {
      frame.creep = undefined
      return {frame, creepUnchanged: true}
    }
    this.lastSentCreepRev = creepRev
    return {frame}
  }

  private fail(error: unknown, request?: number): void {
    postMessage({
      type: 'lockstep-error',
      message: error instanceof Error ? error.message : String(error),
      ...(request !== undefined ? {request} : {}),
    } satisfies LockstepReply)
  }

  receive(req: LockstepRequest): void {
    try {
      if (req.type === 'lockstep-init') {
        this.bundle = createMultiplayerSim({
          scenario: req.scenario,
          map: req.map,
          seats: req.seats,
          matchSeed: req.matchSeed,
          customLayout: req.layout,
        })
        this.viewerTeam = req.viewerTeam
        this.lastSentCreepRev = -1
        this.nextHashTick = 20
        const frame = this.bundle.sim.frame(this.viewerTeam)
        this.lastSentCreepRev = frame.creep?.revision ?? -1
        postMessage({
          type: 'lockstep-ready',
          request: req.request,
          tick: this.bundle.sim.tick,
          hash: this.bundle.sim.stateHash(),
          frame,
        } satisfies LockstepReply)
        return
      }
      if (req.type === 'lockstep-replay') {
        this.bundle = createMultiplayerSim({
          scenario: req.scenario,
          map: req.map,
          seats: req.seats,
          matchSeed: req.matchSeed,
          customLayout: req.layout,
        })
        this.viewerTeam = req.viewerTeam
        this.lastSentCreepRev = -1
        const hash = replayMatchToTick(this.bundle, req.actionLog, req.targetTick)
        this.nextHashTick = Math.floor(this.bundle.sim.tick / 20) * 20 + 20
        const frame = this.bundle.sim.frame(this.viewerTeam)
        this.lastSentCreepRev = frame.creep?.revision ?? -1
        postMessage({
          type: 'lockstep-ready',
          request: req.request,
          tick: this.bundle.sim.tick,
          hash,
          frame,
        } satisfies LockstepReply)
        return
      }
      if (req.type === 'lockstep-turn') {
        if (!this.bundle) return
        const {sim, teamPlans, sortedTeams} = this.bundle
        const b = req.bundle
        if (b.actions.length > 0) {
          const ordered = b.actions.length > 1
            ? [...b.actions].sort(compareLockstepActions)
            : b.actions
          for (let i = 0; i < ordered.length; i++) {
            applyLockstepAction(sim, teamPlans, ordered[i])
          }
        }
        const frames: LockstepFrameItem[] = []
        const steps = Math.max(1, Math.trunc(b.stepTicks || 1))
        for (let i = 0; i < steps; i++) {
          if (sim.winner !== null) break
          stepMultiplayerTick(sim, teamPlans, sortedTeams)
          frames.push(this.packFrame(sim.frame(this.viewerTeam)))
        }
        if (frames.length === 0) {
          frames.push(this.packFrame(sim.frame(this.viewerTeam)))
        }
        let hash: number | undefined
        let hashTick: number | undefined
        if (sim.tick >= this.nextHashTick) {
          hash = sim.stateHash()
          hashTick = sim.tick
          this.nextHashTick = sim.tick + 20
        }
        const matchOver = sim.winner !== null
          ? {tick: sim.tick, winnerSide: sim.winnerSide, hash: sim.stateHash()}
          : undefined
        postMessage({
          type: 'lockstep-stepped',
          turn: b.turn,
          tick: sim.tick,
          frames,
          ...(hash !== undefined ? {hash, hashTick} : {}),
          ...(matchOver ? {matchOver} : {}),
        } satisfies LockstepReply)
      }
    } catch (error) {
      const reqId = req.type === 'lockstep-init' || req.type === 'lockstep-replay' ? req.request : undefined
      this.fail(error, reqId)
    }
  }
}

type AnyWorkerRequest = MatchRequest | FrontierRequest | MenuDefenseRequest | LockstepRequest

function isFrontierRequest(request: AnyWorkerRequest): request is FrontierRequest {
  return request.type.startsWith('frontier-')
}

function isMenuDefenseRequest(request: AnyWorkerRequest): request is MenuDefenseRequest {
  return request.type.startsWith('menu-defense-')
}

function isLockstepRequest(request: AnyWorkerRequest): request is LockstepRequest {
  return request.type.startsWith('lockstep-')
}

const clock = new MatchClock()
const frontier = new FrontierClock()
const menuDefense = new MenuDefenseClock()
const lockstep = new LockstepClock()
let activeMode: 'match' | 'frontier' | 'menu' | 'lockstep' = 'match'
let pumpTimer: ReturnType<typeof setTimeout> | null = null

function activeDelayMs(): number {
  if (activeMode === 'lockstep') return 500
  if (activeMode === 'menu') return menuDefense.nextDelayMs()
  if (activeMode === 'frontier') return 12
  return clock.nextDelayMs()
}

function schedulePump() {
  if (pumpTimer !== null) clearTimeout(pumpTimer)
  if (activeMode === 'lockstep') {
    pumpTimer = null
    return
  }
  pumpTimer = setTimeout(runPump, activeDelayMs())
}

function runPump() {
  pumpTimer = null
  if (activeMode === 'lockstep') return
  if (activeMode === 'menu') menuDefense.pump()
  else if (activeMode === 'frontier') frontier.pump()
  else clock.pump()
  schedulePump()
}

onmessage = (event: MessageEvent<AnyWorkerRequest>) => {
  if (isLockstepRequest(event.data)) {
    activeMode = 'lockstep'
    lockstep.receive(event.data)
    if (pumpTimer !== null) {
      clearTimeout(pumpTimer)
      pumpTimer = null
    }
    return
  }
  if (isMenuDefenseRequest(event.data)) {
    activeMode = 'menu'
    menuDefense.receive(event.data)
  } else if (isFrontierRequest(event.data)) {
    activeMode = 'frontier'
    frontier.receive(event.data)
  } else {
    activeMode = 'match'
    clock.receive(event.data)
  }
  schedulePump()
}
schedulePump()
