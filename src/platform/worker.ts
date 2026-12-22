import {Sim} from '../domain/sim.ts'
import {ProductionPlan} from '../domain/production-plan.ts'
import {HZ, installLocalRegion, type FX} from '../domain/shared.ts'
import {makeLocalRegion} from '../domain/field-layout.ts'
import type {Reply} from '../application/contracts.ts'
import type {MatchRequest} from './match.ts'
import {FrontierEconomy} from '../domain/frontier-economy.ts'
import type {FrontierPlacement, FrontierReply, FrontierRequest} from './frontier-match.ts'

// Commands and fixed steps share one FIFO. A test driver may replace the clock only.
class MatchClock {
  private sim!: Sim
  private plan = new ProductionPlan()
  private rate = 0
  private last = 0
  private fraction = 0
  private manual = false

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
    postMessage({frame, request} satisfies Reply)
  }
  receive(r: MatchRequest) {
    if (r.type === 'reset') {
      this.rate = 0
      this.fraction = 0
      this.manual = r.manual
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

// A0 has its own economy and FIFO, using the existing fixed-step Worker host.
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
        this.model = new FrontierEconomy()
        this.paused = false
        this.fraction = 0
        this.last = performance.now()
        this.publish()
        return
      }
      if (!this.model) throw new Error('边境防线经营初局尚未建立')
      if (request.type === 'frontier-place') {
        this.publish(this.model.place(...request.args))
      } else if (request.type === 'frontier-priority') {
        this.model.setArrivalPriority(request.priority)
        this.publish()
      } else if (request.type === 'frontier-enabled') {
        this.model.setEnabled(request.id, request.enabled)
        this.publish()
      } else if (request.type === 'frontier-pause') {
        this.paused = request.paused
        this.last = performance.now()
        this.publish()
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

function isFrontierRequest(request: MatchRequest | FrontierRequest): request is FrontierRequest {
  return request.type.startsWith('frontier-')
}

const clock = new MatchClock()
const frontier = new FrontierClock()
let frontierActive = false
onmessage = (event: MessageEvent<MatchRequest | FrontierRequest>) => {
  if (isFrontierRequest(event.data)) {
    frontierActive = true
    frontier.receive(event.data)
  } else {
    frontierActive = false
    clock.receive(event.data)
  }
}
setInterval(() => frontierActive ? frontier.pump() : clock.pump(), 12)
