import type { Actor } from './actor.ts'
import type { Sc2Engine } from './sc2-economy.ts'
import type { CampaignFrame, Command } from './shared.ts'
import type { World } from './world.ts'

/**
 * Generic deterministic campaign runtime hook consumed by Sim.
 * Decoupled from SC2 specifics so both PLACEHOLDER_SC2 original campaigns
 * and future Faultline original story missions share the exact same engine seam.
 */
export interface CampaignDriver {
  readonly missionId: string
  init(world: World, engine: Sc2Engine): void
  step(world: World, engine: Sc2Engine): void
  onActorKilled?(actor: Actor, killerTeam: number): void
  onActorDamaged?(actor: Actor, amount: number, attacker?: Actor): void
  onActorOrder?(actor: Actor, command: Command): void
  onUnitConstructed?(actor: Actor): void
  onUnitTrained?(actor: Actor, producer?: Actor): void
  onPlayerPropChanged?(team: number, prop: 'minerals' | 'gas'): void
  onPlayerChat?(team: number, text: string): boolean
  onCallMercenary?(mercId: string): void
  saveCheckpoint?(label?: string): boolean
  loadCheckpoint?(): boolean
  onSkipCinematic?(): void
  snapshot(): CampaignFrame
}
