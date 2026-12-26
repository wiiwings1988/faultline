import {Sim} from '../domain/sim.ts'
import {ProductionPlan} from '../domain/production-plan.ts'
import {makeLocalRegion, type LocalData} from '../domain/field-layout.ts'
import {
  installLocalRegion,
  type MapId,
  type MatchSeatSpec,
  type RosterMode,
  type Scenario,
} from '../domain/shared.ts'
import type {LockstepAction, RecordedTickAction} from './net-protocol.ts'

export type MultiplayerSimConfig = {
  readonly scenario: Scenario
  readonly map: MapId
  readonly seats: readonly MatchSeatSpec[]
  readonly matchSeed: number
  readonly customLayout?: LocalData | null
}

export type MultiplayerSimBundle = {
  readonly sim: Sim
  readonly teamPlans: Map<number, ProductionPlan>
  readonly sortedTeams: readonly number[]
}

/**
 * Canonical multiplayer Sim factory shared by the authoritative server and
 * browser Lockstep Workers so initial state is bit-for-bit identical.
 */
export function createMultiplayerSim(cfg: MultiplayerSimConfig): MultiplayerSimBundle {
  if (cfg.map === 'local') {
    if (!cfg.customLayout) throw new Error('缺少自定义地图数据')
    installLocalRegion(makeLocalRegion(cfg.customLayout))
  }
  const p0Race = cfg.seats.find(s => s.side === 0)?.race ?? 'terran'
  const p1Race = cfg.seats.find(s => s.side === 1)?.race ?? 'terran'
  const simRosterMode: RosterMode = cfg.seats[0]?.rosterMode ?? 'custom'
  const sim = new Sim(
    cfg.scenario,
    cfg.map,
    simRosterMode,
    p0Race,
    p1Race,
    'full',
    undefined,
    cfg.seats,
    'dynamic',
    cfg.matchSeed >>> 0,
    false,
  )
  const sortedTeams = [...sim.activeTeams].sort((a, b) => a - b)
  const teamPlans = new Map<number, ProductionPlan>()
  for (const t of sortedTeams) teamPlans.set(t, new ProductionPlan())
  return {sim, teamPlans, sortedTeams}
}

export function applyLockstepAction(
  sim: Sim,
  teamPlans: Map<number, ProductionPlan>,
  action: LockstepAction,
): void {
  if (action.kind === 'cmd') {
    sim.command(action.command, action.team)
  } else if (action.kind === 'plan') {
    let plan = teamPlans.get(action.team)
    if (!plan) {
      plan = new ProductionPlan()
      teamPlans.set(action.team, plan)
    }
    plan.configure(action.value)
  } else if (action.kind === 'surrender') {
    sim.surrender(action.team)
  }
}

/**
 * Advances the simulation by exactly one fixed 20 Hz tick, evaluating every
 * team's ProductionPlan in canonical ascending team order before sim.step().
 */
export function stepMultiplayerTick(
  sim: Sim,
  teamPlans: Map<number, ProductionPlan>,
  sortedTeams: readonly number[],
  connectedTeams?: ReadonlySet<number>,
): void {
  if (sim.winner !== null) return
  for (let i = 0; i < sortedTeams.length; i++) {
    const team = sortedTeams[i]
    const plan = teamPlans.get(team)
    if (!plan || !plan.due(sim.tick)) continue
    const view = sim.frame(team, {preserveEvents: true, ...(connectedTeams ? {connectedTeams} : {})})
    for (const order of plan.orders(view)) {
      sim.command(order, team)
    }
  }
  sim.step()
}

/**
 * Deterministically replays a recorded match action log from tick 0 to targetTick.
 * Used identically for both `state -> lockstep` client catch-up and `lockstep -> state`
 * server reconstruction.
 */
export function replayMatchToTick(
  bundle: MultiplayerSimBundle,
  actionLog: readonly RecordedTickAction[],
  targetTick: number,
): number {
  const {sim, teamPlans, sortedTeams} = bundle
  let cursor = 0
  while (cursor < actionLog.length && actionLog[cursor].tick < sim.tick) {
    cursor++
  }
  while (sim.tick < targetTick && sim.winner === null) {
    const curTick = sim.tick
    while (cursor < actionLog.length && actionLog[cursor].tick === curTick) {
      applyLockstepAction(sim, teamPlans, actionLog[cursor].action)
      cursor++
    }
    stepMultiplayerTick(sim, teamPlans, sortedTeams)
    sim.flushEvents()
  }
  while (cursor < actionLog.length && actionLog[cursor].tick === sim.tick) {
    applyLockstepAction(sim, teamPlans, actionLog[cursor].action)
    cursor++
  }
  sim.flushEvents()
  return sim.stateHash()
}
