import {Sim} from '../domain/sim.ts'
import {ProductionPlan} from '../domain/production-plan.ts'
import {HZ, installLocalRegion, type FX} from '../domain/shared.ts'
import {makeLocalRegion} from '../domain/field-layout.ts'
import type {Reply} from '../application/contracts.ts'
import type {MatchRequest} from './match.ts'
import {FrontierEconomy} from '../domain/frontier-economy.ts'
import type {FrontierPlacement, FrontierReply, FrontierRequest} from './frontier-match.ts'
import {MenuDefenseSimulation} from '../domain/menu-defense.ts'
import type {MenuDefenseReply, MenuDefenseRequest} from './menu-defense-match.ts'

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
      if (r.map === 'local') {
        if (!r.layout) throw Error('缺少本地地图数据')
        installLocalRegion(makeLocalRegion(r.layout))
      }
      this.sim = new Sim(
        r.scenario,
        r.map,
        r.rosterMode ?? 'custom',
        r.playerRace ?? 'terran',
        r.aiRace ?? 'terran',
        r.aiProfile ?? 'full',
      )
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
        this.model = new MenuDefenseSimulation(0)
        this.paused = false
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
}

function isFrontierRequest(request: MatchRequest | FrontierRequest | MenuDefenseRequest): request is FrontierRequest {
  return request.type.startsWith('frontier-')
}

function isMenuDefenseRequest(request: MatchRequest | FrontierRequest | MenuDefenseRequest): request is MenuDefenseRequest {
  return request.type.startsWith('menu-defense-')
}

const clock = new MatchClock()
const frontier = new FrontierClock()
const menuDefense = new MenuDefenseClock()
let activeMode: 'match' | 'frontier' | 'menu' = 'match'
onmessage = (event: MessageEvent<MatchRequest | FrontierRequest | MenuDefenseRequest>) => {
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
}
setInterval(() => {
  if (activeMode === 'menu') menuDefense.pump()
  else if (activeMode === 'frontier') frontier.pump()
  else clock.pump()
}, 12)
