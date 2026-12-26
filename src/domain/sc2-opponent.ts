// PLACEHOLDER_SC2: Unified StarCraft II (3.1.4 LotV) opponent controller combining 4 Hz Tactical AI
// (per-unit spellcasting, mode transforms, blink/retreat micro & hazard dodging) and 1 Hz Melee AI
// (multi-base economy, T1-T3 tech tree, upgrades, InitCounters & Gather/Attack/Defend/Retreat waves).
import type { Sc2Engine } from './sc2-economy.ts'
import { SC2_AI_CONFIG } from './sc2-ai/config.ts'
import { Sc2MeleeAI } from './sc2-ai/melee.ts'
import { Sc2TacticalAI } from './sc2-ai/tactical.ts'
import { military, type AiProfile, type Sc2AiDebugSnapshot } from './shared.ts'
import type { World } from './world.ts'

export class Sc2Opponent {
  private tactical = new Sc2TacticalAI()
  private melee = new Sc2MeleeAI()
  readonly team: number
  profile: AiProfile
  tacticalEnabled: boolean
  macroEnabled: boolean

  constructor(initialProfile: AiProfile = 'full', team = 1) {
    this.team = team
    this.profile = initialProfile
    this.tacticalEnabled = initialProfile === 'full' || initialProfile === 'aggressive' || initialProfile === 'tactical'
    this.macroEnabled = initialProfile === 'full' || initialProfile === 'aggressive' || initialProfile === 'macro'
    if (this.macroEnabled) {
      this.melee.activateAt(0, initialProfile === 'aggressive')
    }
  }

  resetBrain(profile: AiProfile, nowTick: number): void {
    this.tactical = new Sc2TacticalAI()
    this.melee = new Sc2MeleeAI()
    this.profile = profile
    this.tacticalEnabled = profile === 'full' || profile === 'aggressive' || profile === 'tactical'
    this.macroEnabled = profile === 'full' || profile === 'aggressive' || profile === 'macro'
    if (this.macroEnabled) {
      this.melee.activateAt(nowTick, profile === 'aggressive')
    }
  }

  setProfile(profile: AiProfile, world: World, engine: Sc2Engine): void {
    this.profile = profile
    this.tacticalEnabled = profile === 'full' || profile === 'aggressive' || profile === 'tactical'
    this.macroEnabled = profile === 'full' || profile === 'aggressive' || profile === 'macro'
    if (profile === 'none') {
      engine.haltTeamOperations(this.team)
      return
    }
    if (this.macroEnabled) {
      this.melee.activateAt(world.tick, profile === 'aggressive')
      this.melee.think(world, engine, this.team)
      this.tactical.suspectCloakDanger = this.melee.enemyCloakDanger
    }
    if (this.tacticalEnabled) {
      this.tactical.suspectCloakDanger = this.melee.enemyCloakDanger
      this.tactical.step(world, engine, this.team)
    }
  }

  syncProfileFromToggles(world: World, engine: Sc2Engine): void {
    if (this.tacticalEnabled && this.macroEnabled) {
      this.profile = this.melee.aggressiveMode ? 'aggressive' : 'full'
    } else if (this.tacticalEnabled) {
      this.profile = 'tactical'
    } else if (this.macroEnabled) {
      this.profile = 'macro'
    } else {
      this.profile = 'none'
    }
    if (this.macroEnabled) {
      this.melee.activateAt(world.tick, this.melee.aggressiveMode)
      this.melee.think(world, engine, this.team)
    } else if (this.profile === 'none') {
      engine.haltTeamOperations(this.team)
    }
  }

  registerGmSpawn(id: number): void {
    this.melee.registerGmSpawn(id)
  }

  forceAttack(world: World, engine: Sc2Engine, team = this.team): void {
    this.melee.forceAttack(world, engine, team)
  }

  forceRetreat(world: World, engine: Sc2Engine, team = this.team): void {
    this.melee.forceRetreat(world, engine, team)
  }

  snapshot(world: World, team = this.team): Sc2AiDebugSnapshot {
    const armySize = world.actors.filter(a => a.team === team && a.hp > 0 && a.ready && a.garrisonId === undefined && military(a)).length
    return {
      profile: this.profile,
      aiActive: this.tacticalEnabled || this.macroEnabled,
      aiRace: world.teamRaces[team] ?? 'terran',
      tacticalEnabled: this.tacticalEnabled,
      macroEnabled: this.macroEnabled,
      waveState: this.melee.currentWaveState,
      squadSize: this.melee.activeSquadSize,
      armySize,
      enemyAirSeen: this.melee.enemyHasAir,
      enemyCloakSeen: this.melee.enemyCloakDanger,
      knownBases: this.melee.knownBuildingCount,
      techUnlocked: world.upgrades[team].size,
      ...(this.tactical.lastCast ? {lastCast: this.tactical.lastCast, lastCastTick: this.tactical.lastCastTick} : {}),
    }
  }

  /** Per-tick fixed-step entry: runs Melee AI at 1 Hz and Tactical AI at 4 Hz (every 0.25s). */
  step(world: World, engine: Sc2Engine): void {
    const tick = world.tick
    if (tick <= 0) return
    if (this.macroEnabled && tick % SC2_AI_CONFIG.meleeIntervalTicks === 0) {
      this.melee.think(world, engine, this.team)
      this.tactical.suspectCloakDanger = this.melee.enemyCloakDanger
    }
    if (this.tacticalEnabled && tick % SC2_AI_CONFIG.tacticalIntervalTicks === 0) {
      this.tactical.suspectCloakDanger = this.melee.enemyCloakDanger
      this.tactical.step(world, engine, this.team)
    }
  }

  /** Direct 1 Hz compatibility entry. */
  think(world: World, engine: Sc2Engine): void {
    if (this.macroEnabled) this.melee.think(world, engine, this.team)
    this.tactical.suspectCloakDanger = this.melee.enemyCloakDanger
    if (this.tacticalEnabled) this.tactical.step(world, engine, this.team)
  }
}
