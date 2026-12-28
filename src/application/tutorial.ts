import {HZ, military, siteAllowed, type Command, type Entity, type Frame, type Kind, type Sc2Race, type Scenario} from '../domain/shared.ts'

const course = ['home', 'mine', 'workers', 'gasRig', 'supply', 'train', 'select', 'move', 'group', 'gas', 'advance'] as const
type Step = typeof course[number]
type Track = {bases: readonly Kind[], producer: Kind, unit: Kind, worker: Kind, supply: Kind, mineral: Kind, rig?: Kind}
const tracks: Record<Sc2Race | 'legacy', Track> = {
  terran: {
    bases: ['sc2_command_center', 'sc2_orbital_command', 'sc2_planetary_fortress'],
    producer: 'sc2_barracks', unit: 'sc2_marine', worker: 'sc2_scv', supply: 'sc2_supply_depot',
    mineral: 'sc2_mineral', rig: 'sc2_refinery',
  },
  protoss: {
    bases: ['sc2_nexus'], producer: 'sc2_gateway', unit: 'sc2_zealot', worker: 'sc2_probe',
    supply: 'sc2_pylon', mineral: 'sc2_mineral', rig: 'sc2_assimilator',
  },
  zerg: {
    bases: ['sc2_hatchery', 'sc2_lair', 'sc2_hive'], producer: 'sc2_larva', unit: 'sc2_zergling',
    worker: 'sc2_drone', supply: 'sc2_overlord', mineral: 'sc2_mineral', rig: 'sc2_extractor',
  },
  wc_human: {bases:['wc3_htow','wc3_hkee','wc3_hcas'],producer:'wc3_hbar',unit:'wc3_hfoo',worker:'wc3_hpea',supply:'wc3_hhou',mineral:'sc2_mineral'},
  wc_orc: {bases:['wc3_ogre','wc3_ostr','wc3_ofrt'],producer:'wc3_obar',unit:'wc3_ogru',worker:'wc3_opeo',supply:'wc3_otrb',mineral:'sc2_mineral'},
  wc_undead: {bases:['wc3_unpl','wc3_unp1','wc3_unp2'],producer:'wc3_usep',unit:'wc3_ugho',worker:'wc3_uaco',supply:'wc3_uzig',mineral:'sc2_mineral'},
  wc_nightelf: {bases:['wc3_etol','wc3_etoa','wc3_etoe'],producer:'wc3_eaom',unit:'wc3_earc',worker:'wc3_ewsp',supply:'wc3_emow',mineral:'sc2_mineral'},
  legacy: {bases: ['hq'], producer: 'bay', unit: 'striker', worker: 'worker', supply: 'relay', mineral: 'ore'},
}

export type TutorialView = Readonly<Track & {
  steps: readonly Step[]
  current?: Step
  status: Readonly<Partial<Record<Step, 'done'>>>
  collapsed: boolean
  squad?: string
  homeId?: number
  miner?: number
  returningOldLoad?: boolean
  delivered?: number
  gasTarget?: number
}>

const soldier = (e: Entity) => e.team === 0 && e.hp > 0 && military(e)
const liveRig = (e: Entity, rig: Kind) => e.team === 0 && e.kind === rig && e.hp > 0 && e.reserve !== 0

/** One run of the optional lesson. Observes local gestures and detached player frames only. */
export class BattleTutorial {
  private state: TutorialView
  private readonly existingSupply = new Set<number>()
  private queued = 0
  private workers = 0
  private load = 0
  private gasBalance = 0
  private maneuver?: {action: 'move' | 'advance', ids: Set<number>, until: number}

  private readonly onComplete: () => void

  constructor(frame: Frame, scenario: Scenario, race: Sc2Race, onComplete: () => void, collapsed = false) {
    this.onComplete = onComplete
    const track = tracks[scenario === 'sc2' ? frame.playerRace ?? race : 'legacy']
    const rig = track.rig
    const hasGas = rig && frame.entities.some(e => liveRig(e, rig) ||
      (e.kind === 'sc2_geyser' && e.reserve !== 0 && siteAllowed(rig, e, frame.entities, 0, frame.map,
        frame.creep, Boolean(frame.cheats?.mapRevealed), frame.lingeringSight)))
    const steps = course.filter(s => hasGas || (s !== 'gasRig' && s !== 'gas'))
    this.state = {...track, rig: hasGas ? rig : undefined, steps, current: steps[0], status: {}, collapsed}
    for (const e of frame.entities) {
      if (e.team !== 0) continue
      if (this.isSupply(e)) this.existingSupply.add(e.id)
      this.queued += this.training(e, track.unit)
      this.workers += this.training(e, track.worker)
      if (rig && liveRig(e, rig) && e.started !== false) this.mark('gasRig')
    }
  }

  get view(): TutorialView { return this.state }

  private mark(step: Step, squad = this.state.squad): void {
    const {steps} = this.state
    if (this.state.status[step] || !steps.includes(step)) return
    const status = {...this.state.status, [step]: 'done' as const}
    this.state = {...this.state, status, squad, current: steps.find(s => !status[s])}
    if (!this.state.current) this.onComplete()
  }

  toggle(): void {
    this.state = {...this.state, collapsed: !this.state.collapsed}
  }

  select(units: readonly Entity[]): void {
    const base = units.find(e => e.team === 0 && this.state.bases.includes(e.kind))
    if (base && !this.state.status.home) {
      this.state = {...this.state, homeId: base.id}
      this.mark('home')
    }
    if (units.some(soldier)) this.mark('select')
  }

  save(squad: string, units: readonly Entity[]): void {
    if (units.some(soldier)) this.mark('group', squad)
  }

  issued(command: Omit<Command, 'ids'>, units: readonly Entity[], frame: Frame): void {
    const {action, target} = command
    const t = this.state
    if (!t.current) return
    if (action === 'harvest' && target !== undefined) {
      const source = frame.entities.find(e => e.id === target)
      const worker = units.find(e => e.team === 0 && e.kind === t.worker)
      if (worker && source?.kind === t.mineral && !t.status.mine) {
        // A worker already carrying ore must unload it before the newly requested trip.
        this.load = 0
        this.state = {...t, miner: worker.id, returningOldLoad: !!worker.cargo}
      } else if (worker && source && t.rig && liveRig(source, t.rig) && (source.build ?? 1) >= 1 && !t.status.gas) {
        this.state = {...t, gasTarget: source.id}
        this.gasBalance = frame.gas ?? 0
      }
      return
    }
    if (action !== 'move' && action !== 'advance') return
    if (t.status[action]) return
    const ids = new Set(units.filter(soldier).map(e => e.id))
    if (ids.size) this.maneuver = {action, ids, until: frame.tick + HZ * 2}
  }

  private isSupply(e: Entity): boolean {
    return e.kind === this.state.supply || e.morphTarget === this.state.supply ||
      (this.state.supply === 'sc2_supply_depot' && e.kind === 'sc2_supply_depot_lowered')
  }

  private training(e: Entity, kind: Kind): number {
    if (e.morphTarget === kind) return 1
    // A warp gate creates a partially built unit instead of a queue entry.
    if (e.kind === kind && (e.build ?? 1) < 1 && e.started !== false) return 1
    return e.queue?.reduce((n, k) => n + Number(k === kind), 0) ?? 0
  }

  private mining(frame: Frame): void {
    const {miner, status, gasTarget} = this.state
    if (miner !== undefined && !status.mine) {
      const worker = frame.entities.find(e => e.team === 0 && e.id === miner && e.hp > 0)
      // Other workers, refunds and spending also affect the balance. Only the
      // tracked worker's loaded -> empty transition proves its delivery.
      if (worker && this.load && worker.cargo === 0) {
        this.state = {...this.state, delivered: this.load, miner: undefined}
        this.mark('mine')
      } else if (!worker || (worker.order !== 'harvest' && worker.order !== 'return_cargo') ||
          (this.state.rig && worker.target !== undefined && frame.entities.some(e => e.id === worker.target && e.kind === this.state.rig))) {
        this.state = {...this.state, miner: undefined}
      } else if (!worker.cargo && this.state.returningOldLoad) this.state = {...this.state, returningOldLoad: false}
      else if (worker.cargo && !this.state.returningOldLoad) this.load = worker.cargo
    }
    if (gasTarget !== undefined && !status.gas) {
      const rig = frame.entities.find(e => e.team === 0 && e.id === gasTarget)
      // Gas workers disappear inside the chamber. Track the working facility
      // and the team's credited gas, never interpret disappearance as a delivery.
      const working = rig && rig.reserve !== 0 && (rig.activeGas || rig.workers || frame.entities.some(e => e.team === 0 && e.target === rig.id && e.order === 'harvest'))
      if (!working) this.state = {...this.state, gasTarget: undefined}
      else if ((frame.gas ?? 0) > this.gasBalance) this.mark('gas')
      this.gasBalance = frame.gas ?? 0
    }
  }

  accept(frame: Frame): void {
    if (!this.state.current || frame.winner !== null) return
    this.mining(frame)
    if (this.maneuver && frame.tick > this.maneuver.until) this.maneuver = undefined
    const {status, unit, worker, rig} = this.state
    if (!this.maneuver && status.supply && status.train && status.workers && (!rig || status.gasRig)) return
    let queued = 0, workers = 0
    for (const e of frame.entities) {
      if (e.team !== 0 || e.hp <= 0) continue
      if (this.maneuver && e.order === this.maneuver.action && this.maneuver.ids.has(e.id)) {
        this.mark('select')
        this.mark(this.maneuver.action)
        this.maneuver = undefined
      }
      if (!status.train) queued += this.training(e, unit)
      if (!status.workers) workers += this.training(e, worker)
      if (!status.gasRig && rig && liveRig(e, rig) && e.started !== false) this.mark('gasRig')
      if (!status.supply && e.started !== false && this.isSupply(e) && !this.existingSupply.has(e.id)) this.mark('supply')
    }
    if (queued > this.queued) this.mark('train')
    if (workers > this.workers) this.mark('workers')
    this.queued = queued
    this.workers = workers
  }
}
