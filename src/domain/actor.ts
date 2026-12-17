import { FirebatCycle } from './firebat-cycle.ts'
import { D, HZ, type Action, type DamageKind, type Kind, type Pos } from './shared.ts'

export type Order = {
  action: Extract<Action, 'move' | 'advance' | 'attack' | 'hold' | 'harvest' | 'build'>
  x?: number, y?: number, target?: number
}

export class Route {
  path: Pos[] = []
  goal?: Pos
  revision = 0
  stuck = 0
  waypoint?: Pos
  remaining = Infinity

  reset(): void {
    this.path = []
    this.goal = this.waypoint = undefined
    this.stuck = 0
    this.remaining = Infinity
  }
}

/** Only workers carry ore. An interruption clears work progress, never the cargo. */
export class Harvester {
  mine?: number
  cargo?: number
  private ticks = 0

  reset(): void { this.ticks = 0 }

  extract(ore: Actor): boolean {
    const pulse = this.ticks % 5 === 0
    if (++this.ticks >= Math.round(HZ*1.45)) {
      this.cargo = Math.min(ore.hp,8)
      ore.hp -= this.cargo
      this.reset()
    }
    return pulse
  }

  unload(): number {
    const delivered = this.cargo ?? 0
    this.cargo = 0
    this.reset()
    return delivered
  }
}

/** Production belongs to the building. The queue reserves supply until spawn or cancellation. */
export class ProductionQueue {
  private readonly queue: Kind[] = []
  progress = 0
  rally?: Pos

  get jobs(): readonly Kind[] { return this.queue }
  get full(): boolean { return this.queue.length >= 5 }

  enqueue(kind: Kind): void {
    if (!this.full) this.queue.push(kind)
  }

  cancel(): Kind | undefined {
    const last = this.queue.pop()
    if (!this.jobs.length) this.progress = 0
    return last
  }

  step(): Kind | undefined {
    const job = this.jobs[0]
    if (!job) return
    this.progress = Math.min(1, this.progress + 1 / (D[job].time * HZ))
    if (this.progress < .999999) return
    this.progress = 0
    return this.queue.shift()
  }
}

export class Actor {
  readonly id: number
  readonly kind: Kind
  readonly team: number
  x: number
  y: number
  angle: number
  hp: number
  build = 1
  started = true
  moving = false
  damage = 0
  fatalCause: DamageKind = 'impact'
  flash = 0
  cooldown = 0
  focus?: number

  readonly harvester?: Harvester
  readonly route = new Route()
  private readonly commands: Order[] = []
  readonly factory?: ProductionQueue
  readonly firebat?: FirebatCycle

  constructor(id: number, kind: Kind, team: number, p: Pos) {
    this.id = id
    this.kind = kind
    this.team = team
    this.x = p.x
    this.y = p.y
    this.angle = team ? 2.5 : -.64
    this.hp = D[kind].hp
    if (kind === 'worker') this.harvester = new Harvester()
    if (kind === 'hq' || kind === 'bay') this.factory = new ProductionQueue()
    if (kind === 'firebat') this.firebat = new FirebatCycle()
  }

  get ready(): boolean { return this.build >= 1 && this.hp > 0 }
  get mobile(): boolean { return !D[this.kind].building }
  get orders(): readonly Order[] { return this.commands }
  get busy(): boolean { return this.commands.length >= 32 }
  get order(): Order | undefined { return this.orders[0] }

  // Sim resolves all damage together. Capture the first lethal crossing,
  // even if this particular hit has no visual event on the current tick.
  accumulateDamage(amount: number, cause: DamageKind): void {
    const previous = this.damage
    this.damage += amount
    if (previous < this.hp && this.damage >= this.hp) this.fatalCause = cause
  }

  enqueue(order: Order): void {
    if (!this.busy) this.commands.push(order)
  }

  /** Complete one order or replace the entire queue. Aim and heat stay independent. */
  finish(all = false): void {
    if (all) this.commands.length = 0
    else this.commands.shift()
    this.route.reset()
    this.focus = undefined
    this.harvester?.reset()
  }
}
