import { detCos, detHypot, detSin } from '../units/det-math.ts'
import type { MarauderKit } from '../units/missile-pods.ts'
import { GHOST } from '../units/ghost.ts'
import { Actor } from './actor.ts'
import { createCheatState, type CheatState } from './cheats.ts'
import { CreepGrid } from './creep-grid.ts'
import type { MatchWeather } from './battle-weather.ts'
import { Sc2DataRuntime } from './sc2-data/index.ts'
import { anvilSide, anvilWeapon } from './sc2-data/anvil.ts'
import { obstaclePaddingFor } from './sc2-data/physics.ts'
import { isSc2Kind, sc2RaceForKind, SC2_TERRAN_STATS } from '../units/sc2-terran.ts'
import {
  D, MAX_TEAM_SLOTS, NEUTRAL_TEAM, colorForTeam, isCombatTeam, isGasExtractorKind, mapSize, hasRelief, sideOfTeam, stormRegion, mapLayout, coastalWalkable, visibleTo,
  type CampaignRevealZone, type DamageKind, type DiplomacyStance, type Kind, type Pos, type FX, type MapId, type MatchPlayerInfo, type MatchSeatSpec, type PlayerSide, type PodCue, type Scenario,
  type RosterMode, type ScannerZone, type Sc2Race, type VisionZone,
} from './shared.ts'
import { Navigation, distance } from './path.ts'

export function point(p: Pos): Pos { return { x: p.x, y: p.y } }

export type ActiveSweep = ScannerZone & { ticksLeft: number }
export type ActiveVisionRemnant = VisionZone & { ticksLeft: number }

/** Match-local state shared by rule components. No references to input or rendering. */
export class World {
  tick = 0
  winner: number | null = null
  winnerSide: PlayerSide | null = null
  readonly scenario: Scenario
  readonly marauderKit: MarauderKit
  rosterMode: RosterMode = 'custom'
  private readonly teamRosters: (RosterMode | undefined)[] = []
  readonly multiSeat: boolean
  readonly seats: readonly MatchSeatSpec[]
  readonly activeTeams: readonly number[]
  readonly defeatedTeams = new Set<number>()
  readonly teamRaces: Sc2Race[] = Array.from({length: MAX_TEAM_SLOTS}, () => 'terran')
  readonly teamSides: number[] = Array.from({length: MAX_TEAM_SLOTS}, (_, i) => i === NEUTRAL_TEAM ? -1 : sideOfTeam(i))
  readonly humanTeams = new Set<number>([0])
  readonly money: number[]
  readonly gas: number[]
  readonly kills: number[] = Array.from({length: MAX_TEAM_SLOTS}, () => 0)
  readonly upgrades: Set<string>[] = Array.from({length: MAX_TEAM_SLOTS}, () => new Set<string>())
  readonly sweeps: ActiveSweep[] = []
  readonly visionRemnants: ActiveVisionRemnant[] = []
  readonly campaignReveals: CampaignRevealZone[] = []
  customVictory = false
  campaignEnabledTech?: string[]
  campaignHooks?: {
    onUnitConstructed?: (actor: Actor) => void
    onUnitTrained?: (actor: Actor, producer?: Actor) => void
    onPlayerPropChanged?: (team: number, prop: 'minerals' | 'gas') => void
  }
  private diplomacy?: Map<number, Map<number, {stance: DiplomacyStance, vision?: boolean}>>
  readonly cheats: CheatState = createCheatState()
  readonly sc2Data: Sc2DataRuntime
  readonly creep: CreepGrid
  weather?: MatchWeather
  readonly nav: Navigation
  readonly map: MapId
  readonly events: FX[] = []
  /** AI may investigate the same coarse area shown on the opponent's radar. */
  readonly lastAmbush = new Map<number, Pos & {r: number, until: number}>()
  private readonly concealedFrom = new WeakMap<FX, number>()
  actors: Actor[] = []
  private readonly byId = new Map<number, Actor>()
  private readonly teamActors: Actor[][] = Array.from({length: MAX_TEAM_SLOTS}, () => [])
  private indexedHasSc2 = false
  private indexedActors: Actor[] | null = null
  private indexedCount = -1
  private readonly notes: Array<string | undefined> = Array.from({length: MAX_TEAM_SLOTS}, () => undefined)
  private nextId = 1

  get nextActorId(): number { return this.nextId }

  get note(): string | undefined { return this.notes[0] }
  set note(message: string | undefined) { this.notes[0] = message }

  setNote(team: number, message: string | undefined): void {
    if (isCombatTeam(team)) this.notes[team] = message
  }
  noteFor(team: number): string | undefined {
    return isCombatTeam(team) ? this.notes[team] : undefined
  }
  clearNote(team?: number): void {
    if (team === undefined) {
      this.notes.fill(undefined)
    } else if (isCombatTeam(team)) {
      this.notes[team] = undefined
    }
  }
  broadcastNote(message: string): void {
    for (const t of this.activeTeams) this.notes[t] = message
  }

  constructor(
    map: MapId = 'training',
    scenario: Scenario = 'classic',
    rosterMode: RosterMode = 'custom',
    playerRace: Sc2Race = 'terran',
    aiRace: Sc2Race = 'terran',
    marauderKit: MarauderKit = '04A',
    seats?: readonly MatchSeatSpec[],
    localDuel = false,
  ) {
    this.map = map
    this.scenario = scenario
    // Classic and training maps have two economies even when a side owns
    // multiple starting bases. SC2 also supports sparse seat IDs and campaigns.
    const ledgers = scenario === 'sc2' || seats?.length ? MAX_TEAM_SLOTS : 2
    this.money = Array(ledgers).fill(240)
    this.gas = Array(ledgers).fill(0)
    this.marauderKit = marauderKit
    this.rosterMode = rosterMode
    this.teamRaces[0] = playerRace
    this.teamRaces[1] = aiRace
    if (seats && seats.length > 0) {
      // A local duel may carry two rosters, but still uses the original map starts and GM controls.
      this.multiSeat = !localDuel
      this.seats = seats.map(s => ({...s, color: s.color ?? colorForTeam(s.team)}))
      this.activeTeams = this.seats.map(s => s.team)
      this.humanTeams.clear()
      for (const s of this.seats) {
        this.teamRaces[s.team] = s.race
        this.teamRosters[s.team] = s.rosterMode
        this.teamSides[s.team] = s.side
        if (s.kind === 'human') this.humanTeams.add(s.team)
      }
      if (this.multiSeat) {
        for (const a of this.seats) {
          for (const b of this.seats) {
            if (a.team === b.team) continue
            const same = a.side === b.side
            this.setDiplomacy(a.team, b.team, same ? 'ally' : 'enemy', same)
          }
        }
      }
    } else {
      this.multiSeat = false
      this.seats = []
      this.activeTeams = [0, 1]
    }
    this.sc2Data = new Sc2DataRuntime(this)
    this.creep = new CreepGrid(map)
    const {width, height} = mapSize(map)
    this.nav = new Navigation(
      width,
      height,
      hasRelief(map)
        ? stormRegion(map).walkable
        : map === 'coastal'
          ? (p, padding) => coastalWalkable(p, Math.max(24, padding))
          : undefined,
    )
  }

  sideOf(team: number): PlayerSide {
    return this.teamSides[team] === 1 ? 1 : 0
  }

  rosterFor(team: number): RosterMode {
    return this.teamRosters[team] ?? this.rosterMode
  }

  terranRosterOf(actor: Actor): RosterMode | undefined {
    return this.scenario === 'sc2' && isCombatTeam(actor.team) && sc2RaceForKind(actor.kind) === 'terran'
      ? this.rosterFor(actor.team) : undefined
  }

  isCustomGhost(actor?: Actor): boolean {
    return actor?.kind === 'sc2_ghost' && this.rosterFor(actor.team) === 'custom'
  }

  allyTeamsOf(team: number): number[] {
    if (!this.multiSeat && !this.diplomacy) return [team]
    const out: number[] = [team]
    for (const other of this.activeTeams) {
      if (other !== team && this.sharesVision(team, other)) out.push(other)
    }
    return out
  }

  playerInfos(connectedTeams?: ReadonlySet<number>): MatchPlayerInfo[] {
    return this.seats.map(s => ({
      team: s.team,
      side: s.side,
      slotIndex: s.slotIndex,
      kind: s.kind,
      name: s.name,
      race: s.race,
      ...(s.race === 'terran' ? {rosterMode: this.rosterFor(s.team)} : {}),
      color: s.color ?? colorForTeam(s.team),
      ...(s.kind === 'human' && connectedTeams ? {connected: connectedTeams.has(s.team)} : {}),
      ...(this.defeatedTeams.has(s.team) ? {defeated: true} : {}),
    }))
  }

  /** Only the historical Anvil can absorb a round, even with stale team research. */
  hasMirrorArmor(unit: Actor): boolean {
    return this.rosterFor(unit.team) === 'custom' && this.marauderKit === 'anvil' &&
      unit.kind === 'sc2_marauder' && unit.sc2Data?.anvil === true &&
      isCombatTeam(unit.team) && this.upgrades[unit.team].has('marauder_mirror_armor')
  }

  /** Production, combat drops and GM placement must agree on the movement layer. */
  spawnsFlying(kind: Kind, team: number): boolean {
    if (kind === 'sc2_reaper') {
      return this.rosterFor(team) === 'custom' && isCombatTeam(team) && this.upgrades[team].has('reaper_flight')
    }
    return isSc2Kind(kind) && SC2_TERRAN_STATS[kind].flying
  }

  /** Share the GM air-drop spacing with simultaneous winged spawns and unloads. */
  airSpawn(kind: Kind, at: Pos): Pos {
    const minAirSep = Math.max(18, D[kind].r * 1.35)
    const bounded = (x: number, y: number): Pos => ({
      x: Math.max(32, Math.min(this.nav.width - 32, x)),
      y: Math.max(32, Math.min(this.nav.height - 32, y)),
    })
    for (let ring = 0; ring < 12; ring++) {
      const slots = ring * 6 || 1
      for (let j = 0; j < slots; j++) {
        const angle = (j * 2 * Math.PI) / slots
        const p = bounded(at.x + ring * 26 * detCos(angle), at.y + ring * 26 * detSin(angle))
        if (!this.actors.some(e => e.hp > 0 && e.flying && distance(e, p) < minAirSep)) return p
      }
    }
    return bounded(at.x, at.y)
  }

  invalidateIndex(): void {
    this.indexedActors = null
    this.indexedCount = -1
  }

  setDiplomacy(from: number, to: number, stance: DiplomacyStance, vision?: boolean): void {
    this.diplomacy ??= new Map()
    let row = this.diplomacy.get(from)
    if (!row) {
      row = new Map()
      this.diplomacy.set(from, row)
    }
    const prev = row.get(to)
    row.set(to, {stance, vision: vision ?? prev?.vision ?? (stance === 'ally')})
  }

  isEnemy(a: number, b: number): boolean {
    if (a === b) return false
    if (!this.diplomacy) return a !== 2 && b !== 2
    const rel = this.diplomacy.get(a)?.get(b)
    if (rel) return rel.stance === 'enemy'
    return a !== 2 && b !== 2 && ((a === 0 && b === 1) || (a === 1 && b === 0))
  }

  isAlly(a: number, b: number): boolean {
    if (a === b) return true
    if (!this.diplomacy) return false
    return this.diplomacy.get(a)?.get(b)?.stance === 'ally'
  }

  sharesVision(viewer: number, owner: number): boolean {
    if (viewer === owner) return true
    if (!this.diplomacy) return false
    return Boolean(this.diplomacy.get(owner)?.get(viewer)?.vision || this.diplomacy.get(viewer)?.get(owner)?.vision)
  }

  private syncIndex(): void {
    if (this.indexedActors === this.actors && this.indexedCount === this.actors.length) return
    this.byId.clear()
    for (let t = 0; t < MAX_TEAM_SLOTS; t++) this.teamActors[t].length = 0
    let hasSc2 = false
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i]
      this.byId.set(a.id, a)
      if (a.team >= 0 && a.team < MAX_TEAM_SLOTS) this.teamActors[a.team].push(a)
      if (!hasSc2 && a.garrisonId === undefined && isSc2Kind(a.kind)) hasSc2 = true
    }
    this.indexedHasSc2 = hasSc2
    this.indexedActors = this.actors
    this.indexedCount = this.actors.length
  }

  add(kind: Kind, team: number, p: Pos): Actor {
    const actor = new Actor(this.nextId++, kind, team, p)
    this.sc2Data.initActor(actor)
    if (team === 0 && this.cheats.godMode) actor.godMode = true
    if (kind === 'sc2_reaper' && this.spawnsFlying(kind, team)) actor.liftReaper()
    this.actors.push(actor)
    if (this.indexedActors === this.actors) {
      this.byId.set(actor.id, actor)
      if (actor.team >= 0 && actor.team < MAX_TEAM_SLOTS) this.teamActors[actor.team].push(actor)
      if (!this.indexedHasSc2 && isSc2Kind(actor.kind)) this.indexedHasSc2 = true
      this.indexedCount = this.actors.length
    }
    return actor
  }

  find(id?: number): Actor | undefined {
    if (id === undefined) return undefined
    this.syncIndex()
    const e = this.byId.get(id)
    return e && e.hp > 0 && e.garrisonId === undefined ? e : undefined
  }

  findAny(id?: number): Actor | undefined {
    if (id === undefined) return undefined
    this.syncIndex()
    const e = this.byId.get(id)
    return e && e.hp > 0 ? e : undefined
  }

  actorsForTeam(team: number): readonly Actor[] {
    this.syncIndex()
    return team >= 0 && team < MAX_TEAM_SLOTS ? this.teamActors[team] : this.actors
  }

  refresh(): void {
    const coveredGeyserIds = new Set<number>()
    for (const a of this.actors) {
      if (a.hp > 0 && isGasExtractorKind(a.kind) && a.hostGeyserId !== undefined) {
        coveredGeyserIds.add(a.hostGeyserId)
      }
    }
    const blockers = this.actors
      .filter(
        e => !e.mobile && e.hp > 0 && e.started &&
          !coveredGeyserIds.has(e.id) &&
          e.kind !== 'sc2_supply_depot_lowered' && e.kind !== 'sc2_creep_tumor',
      )
      .map(e => ({ ...point(e), r: D[e.kind].r }))
    const relief = hasRelief(this.map) ? stormRegion(this.map) : undefined
    const baseRocks = this.scenario === 'sc2' && relief && relief.vents.length > 0
      ? mapLayout(this.map).rocks.filter(rk => !relief.vents.some(v => detHypot(v.x - rk.x, v.y - rk.y) < 16))
      : mapLayout(this.map).rocks
    this.nav.reset([...baseRocks, ...blockers])
    for (const e of this.actors) {
      if (e.mobile && !e.flying && !e.sc2Data?.cliffJumpTicks && e.garrisonId === undefined) {
        this.nav.constrain(e, obstaclePaddingFor(e))
      }
    }
  }

  isDetected(viewerTeam: number, target: Actor): boolean {
    if (viewerTeam === 0 && this.cheats.mapRevealed) return true
    if (!target.concealed && !target.burrowed) return true
    if (target.empRevealTicks > 0) return true
    for (const s of this.sweeps) {
      if (this.sharesVision(viewerTeam, s.team) && (s.x - target.x) ** 2 + (s.y - target.y) ** 2 <= s.r ** 2) return true
    }
    this.syncIndex()
    const teams = this.multiSeat || this.diplomacy ? this.allyTeamsOf(viewerTeam) : [viewerTeam]
    for (let ti = 0; ti < teams.length; ti++) {
      const t = teams[ti]
      const list = t >= 0 && t < MAX_TEAM_SLOTS ? this.teamActors[t] : this.actors
      for (let i = 0; i < list.length; i++) {
        const e = list[i]
        if (e.team !== t || e.hp <= 0 || !e.ready || e.garrisonId !== undefined) continue
        if (target.ghost?.phase === 'prone' && e.mobile && distance(e, target) <= GHOST.minRange) return true
        if (isSc2Kind(e.kind) && SC2_TERRAN_STATS[e.kind].detector) {
          const sr = D[e.kind].sight
          if ((e.x - target.x) ** 2 + (e.y - target.y) ** 2 <= sr * sr) return true
        }
      }
    }
    return false
  }

  sees(team: number, p: Pos): boolean {
    if (team === 0 && this.cheats.mapRevealed) return true
    for (let i = 0; i < this.campaignReveals.length; i++) {
      const r = this.campaignReveals[i]
      if (this.sharesVision(team, r.team) && (r.x - p.x) ** 2 + (r.y - p.y) ** 2 <= r.r ** 2) return true
    }
    this.syncIndex()
    if (this.multiSeat) {
      const allies = this.allyTeamsOf(team)
      for (let ti = 0; ti < allies.length; ti++) {
        const t = allies[ti]
        const viewers = t >= 0 && t < MAX_TEAM_SLOTS ? this.teamActors[t] : this.actors
        if (visibleTo(t, p, viewers, this.scenario === 'sc2' ? this.map : undefined, this.sweeps, this.visionRemnants)) {
          return true
        }
      }
      return false
    }
    if (this.diplomacy) {
      for (let i = 0; i < this.actors.length; i++) {
        const e = this.actors[i]
        if (e.hp <= 0 || e.hidden || e.garrisonId !== undefined) continue
        if (!this.sharesVision(team, e.team)) continue
        const sr = e.build >= 1 ? D[e.kind].sight : 110
        if (sr > 0 && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= sr * sr) return true
      }
      return visibleTo(
        team,
        p,
        team >= 0 && team < MAX_TEAM_SLOTS ? this.teamActors[team] : this.actors,
        this.scenario === 'sc2' ? this.map : undefined,
        this.sweeps,
        this.visionRemnants,
      )
    }
    const viewers = isCombatTeam(team) && (this.scenario !== 'sc2' || this.indexedHasSc2)
      ? this.teamActors[team]
      : this.actors
    return visibleTo(
      team,
      p,
      viewers,
      this.scenario === 'sc2' ? this.map : undefined,
      this.sweeps,
      this.visionRemnants,
    )
  }

  canTarget(viewerTeam: number, target: Actor): boolean {
    if (target.hp <= 0 || target.hidden || target.invulnerable || target.garrisonId !== undefined) return false
    if (this.scenario === 'sc2' && !target.started && target.team !== viewerTeam) return false
    if (!this.sees(viewerTeam, target)) return false
    if ((target.concealed || target.burrowed) && !this.isDetected(viewerTeam, target)) return false
    return true
  }

  population(team: number): { pop: number, cap: number } {
    let pop = 0, cap = 0
    for (const e of this.actors) {
      if (e.team !== team || e.hp <= 0) continue
      pop += D[e.kind].pop
      if (e.kind === 'sc2_egg' && e.eggTarget) {
        pop += D[e.eggTarget].pop * e.eggCount
      }
      if (e.ready) {
        cap += D[e.kind].cap + (e.extraSupply ? 8 : 0)
      }
      if (e.factory) {
        for (const k of e.factory.jobs) pop += D[k].pop
        if (e.factory.reactorJob) pop += D[e.factory.reactorJob].pop
      }
    }
    if (this.scenario === 'sc2') cap = Math.min(200, cap)
    return { pop: Math.ceil(pop), cap }
  }

  private effectSequence = 0

  private queueEffect(event: FX): void {
    if (event.sourceKind) {
      event.id = ++this.effectSequence
      event.tick = this.tick
    }
    // Keep a confirmed sniper warning through a burst of ordinary weapon effects.
    // In a frame without warnings this is the usual bounded FIFO.
    if (this.events.length >= 150) {
      const index = this.events.findIndex(f => f.type !== 'ambush')
      if (index < 0 && event.type !== 'ambush') return
      this.events.splice(Math.max(0, index), 1)
    }
    this.events.push(event)
  }

  warnAmbush(victim: Actor, bearing: number, level: 1 | 2 | 3, search?: Pos & {r: number}): void {
    const team = victim.team
    if (search) this.lastAmbush.set(team, {...search, until: this.tick + GHOST.searchTicks})
    this.queueEffect({type: 'ambush', team, ...point(victim), bearing, level, ...(search && {search})})
  }

  /** Record concealment at emission, including when a hidden casualty is removed before projection. */
  eventAllowed(event: FX, viewer: number): boolean {
    if (event.type === 'ambush') return event.team === viewer
    return !((this.concealedFrom.get(event) ?? 0) & (1 << viewer))
  }

  private concealGhostEvent(event: FX, actor: Actor): void {
    let hidden = this.concealedFrom.get(event) ?? 0
    for (const viewer of this.activeTeams) {
      if (!this.sharesVision(viewer, actor.team) && !this.isDetected(viewer, actor)) hidden |= 1 << viewer
    }
    if (hidden) this.concealedFrom.set(event, hidden)
  }

  emitAbility(
    scAbility: string,
    type: FX['type'],
    actor: Actor,
    target?: Pos,
    cause: DamageKind = 'impact',
    style?: string,
    radius?: number,
    scPhase?: FX['scPhase'],
  ): void {
    this.emit(type, actor, target, cause, style, radius, undefined, undefined, {scAbility, scPhase})
  }

  emitAbilityImpact(
    scAbility: string,
    area: {x: number, y: number, r: number, team: number},
    style?: string,
  ): void {
    this.queueEffect({
      type: 'hit',
      team: area.team,
      x: area.x,
      y: area.y,
      radius: area.r,
      ...(style ? {style} : {}),
      scAbility,
      scPhase: 'impact',
    })
  }

  emit(
    type: FX['type'],
    e: Actor,
    target?: Pos,
    cause: DamageKind = 'impact',
    style?: string,
    radius?: number,
    weaponEffect?: string,
    pod?: PodCue,
    ability?: Pick<FX, 'scAbility' | 'scPhase'>,
  ): void {
    if (type === 'shot' && !ability && e.garrisonId !== undefined) {
      const host = this.find(e.garrisonId)
      if (host && host.kind === 'sc2_bunker') e = host
    }
    const event: FX = {type, team: e.team, ...point(e)}
    if (type === 'shot' || type === 'mine') event.shooterId = e.id
    if (ability) {
      event.scAbility = ability.scAbility
      if (ability.scPhase) event.scPhase = ability.scPhase
      event.shooterId = e.id
      event.sourceKind = e.kind
      if (target instanceof Actor) {
        event.targetId = target.id
        if (target.flying) event.targetAir = true
        if (target.concealed || target.burrowed) this.concealGhostEvent(event, target)
      }
      if (e.concealed || e.burrowed) this.concealGhostEvent(event, e)
    } else if (type === 'shot' && target instanceof Actor && (weaponEffect || e.kind.startsWith('sc2_'))) {
      event.sourceKind = e.kind
      event.targetId = target.id
      if (target.flying) event.targetAir = true
      if (e.concealed || e.burrowed) this.concealGhostEvent(event, e)
      if (target.concealed || target.burrowed) this.concealGhostEvent(event, target)
    }
    if (type === 'shot' && pod && 'podSide' in pod) Object.assign(event, pod)
    if (type === 'hit' && pod?.podAdjacency) event.podAdjacency = true
    // Observer discards the hit when its victim is removed on this tick.
    if (type === 'blast' && e.fatalPodAdjacencyTick === this.tick) event.podAdjacency = true
    if (type === 'shot' && weaponEffect === anvilWeapon.effect && e.sc2Data?.anvil) {
      event.anvilSide = anvilSide(e.sc2Data.weapons[0])
      event.cause = cause
    } else if (type === 'shot' && target instanceof Actor && this.hasMirrorArmor(target) &&
        e.team !== target.team && (weaponEffect || style === 'grenade' || style === 'gauss')) {
      event.mirrorTargetId = target.id
    }
    if (type === 'shot' && target instanceof Actor && target.flying &&
        (e.kind === 'sc2_reaper' || target.kind === 'sc2_reaper' || e.ghost)) event.targetAir = true
    if (type === 'ready' && (!style || style === 'zerg_morph_finish') && !D[e.kind].building) event.readyUnitId = e.id
    if (style === 'heal' && (e.kind === 'medic' || e.kind === 'sc2_medivac') && target instanceof Actor) event.healTargetId = target.id
    if (style) event.style = style
    if (radius) event.radius = radius
    if (weaponEffect) event.weaponEffect = weaponEffect
    if (type === 'mirror') {
      event.subject = {id: e.id, kind: e.kind, angle: e.angle, ...(e.sc2Data?.anvil ? {anvil: true} : {})}
    } else if (type === 'hit' || type === 'blast') {
      const shielded = e.sc2Data && isCombatTeam(e.team)
        ? this.sc2Data.teamCatalogs[e.team].actorCoverCleared(e.sc2Data.unitId)
        : undefined
      event.subject = {
        id: e.id,
        kind: e.kind,
        angle: e.angle,
        ...(e.sc2Data?.anvil ? {anvil: true} : {}),
        ...(e.flying ? {flying: true} : {}),
        ...(type === 'blast' && this.hasMirrorArmor(e) ? {mirrorArmor: true} : {}),
        ...(shielded !== undefined ? {shielded} : {}),
        ...(e.build < 1 ? {build: e.build} : {}),
      }
      event.cause = type === 'blast' ? e.fatalCause : cause
      if (type === 'blast') event.deathType = e.fatalDeathType
      if (e.concealed || e.burrowed) this.concealGhostEvent(event, e)
    }
    if (event.subject) {
      const roster = this.terranRosterOf(e)
      if (roster) event.subject.rosterMode = roster
      if (e.sc2Data?.pods) event.subject.podOpen = e.sc2Data.pods.open
    }
    if (this.isCustomGhost(e)) {
      if (event.subject) {
        event.subject.ghostKit = true
        if (e.ghost) event.subject.ghost = e.ghost.snapshot(this.tick)
      }
      if (e.concealed) this.concealGhostEvent(event, e)
    }
    // Resolve the patient's own kit, even if a different seat emitted the beam.
    if (target instanceof Actor && this.isCustomGhost(target) && target.concealed) {
      this.concealGhostEvent(event, target)
    }
    if (target) { event.tx = target.x; event.ty = target.y }
    this.queueEffect(event)
  }
}
