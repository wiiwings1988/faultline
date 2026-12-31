import { detCos, detHypot, detSin } from '../units/det-math.ts'
import type { MarauderKit } from '../units/missile-pods.ts'
import { GHOST } from '../units/ghost.ts'
import {BlightField} from './crosscraft/blight.ts'
import { HeroRuntime } from './crosscraft/heroes.ts'
import {adjustVitals, nightAt} from './crosscraft/battle.ts'
import {isWc3Kind, isWc3Race, WC3_UNIT_SPECS} from '../units/wc3-catalog.ts'
import { Actor } from './actor.ts'
import { createCheatState, type CheatState } from './cheats.ts'
import { CreepGrid } from './creep-grid.ts'
import type { MatchWeather } from './battle-weather.ts'
import { Sc2DataRuntime } from './sc2-data/index.ts'
import { anvilSide, anvilWeapon } from './sc2-data/anvil.ts'
import { obstaclePaddingFor } from './sc2-data/physics.ts'
import { isSc2Kind, sc2RaceForKind, SC2_TERRAN_STATS } from '../units/sc2-terran.ts'
import type { HeroView } from '../units/sc-hero-catalog.ts'
import type { CrosscraftMapSource } from '../units/crosscraft-map-types.ts'
import {
  D, wallRadius, MAX_TEAM_SLOTS, NEUTRAL_TEAM, buildTreeSightField, colorForTeam, isCombatTeam, isGasExtractorKind, mapSize, hasRelief, sideOfTeam, stormRegion, mapLayout, coastalWalkable, visibleTo,
  type CampaignRevealZone, type Command, type DamageKind, type DiplomacyStance, type Kind, type Pos, type FX, type SpellVisualDetails, type MapId, type MatchPlayerInfo, type MatchSeatSpec, type PlayerSide, type PodCue, type Scenario,
  type MatchRules, type RosterMode, type ScannerZone, type Sc2Race, type TreeSightField, type VisionZone,
} from './shared.ts'
import { Navigation, distance } from './path.ts'

export function point(p: Pos): Pos { return { x: p.x, y: p.y } }

// Saturation only. Keep original event order, especially release → impact
// and channel → end. Do not let extra splash cues erase a principal shot.
function eventPriority(f:FX):number {
  if(f.type==='ambush')return 5
  if(f.type==='delivery'||f.spellArt||f.style==='wc_build_loop')return 0
  if(f.type==='blast'||f.type==='ready'||f.phase==='end')return 4
  if(f.type==='spell')return f.phase==='hit'?1:3
  if(f.type==='shot')return f.fromId==null?3:1
  if(f.type==='hit')return f.wcContact||f.weaponEffect?3:1
  return f.type==='mine'?0:2
}

export type ActiveSweep = ScannerZone & { ticksLeft: number }
export type ActiveVisionRemnant = VisionZone & { ticksLeft: number }

/** Match-local state shared by rule components. No references to input or rendering. */
export class World {
  tick = 0
  winner: number | null = null
  winnerSide: PlayerSide | null = null
  readonly scenario: Scenario
  readonly rules?: MatchRules
  readonly heroes: HeroRuntime
  moonUntil = 0
  readonly blight: BlightField
  readonly blightZones: (Pos & {r:number,until:number})[] = []

  isNight():boolean {
    return this.rules === 'warcraft' && (this.moonUntil > this.tick || nightAt(this.tick))
  }

  private readonly upkeepRemainder = Array<number>(MAX_TEAM_SLOTS).fill(0)

  pendingIncomeTenths(team:number):number { return this.upkeepRemainder[team] }

  // Food reserved in queues counts towards the cap but never towards upkeep.
  goldIncomeTenths(team:number):4|7|10 {
    const population = this.population(team, false).pop
    return population > 80 ? 4 : population > 50 ? 7 : 10
  }

  collect(team:number, primary:number, secondary:number, worker?:Actor, site?:Actor, inPlace=false):void {
    const first = primary>0
    if (this.rules === 'warcraft' && primary > 0) {
      const tenths = primary * this.goldIncomeTenths(team) + this.upkeepRemainder[team]
      this.upkeepRemainder[team] = tenths % 10
      primary = Math.floor(tenths / 10)
    }
    this.money[team] += primary
    this.gas[team] += secondary
    // Emit once on actual credit, after upkeep. No income on pickup or approach.
    if (!worker || !site || primary+secondary<=0) return
    const wc = this.rules==='warcraft'
    const resource = wc ? (first?'gold':'lumber') : (first?'mineral':'gas')
    const style = isWc3Kind(worker.kind) ? (resource==='gold'||resource==='gas'?'wc_drop_gold':'wc_drop_wood') :
      first?'sc2_drop_mineral':'sc2_drop_gas'
    const event:FX={type:'delivery', tick:this.tick, team, resource, amount:primary+secondary,
      sourceKind:worker.kind, shooterId:worker.id, targetId:site.id, style, ...point(worker)}
    if (inPlace) event.inPlace=true
    if (worker.concealed || worker.burrowed) this.concealGhostEvent(event,worker)
    this.queueEffect(event)
  }

  updateSight(actor: Actor):void {
    if (this.rules !== 'warcraft') return
    const spec = isWc3Kind(actor.kind) ? WC3_UNIT_SPECS[actor.kind] : undefined
    const improved = isWc3Kind(actor.kind) && spec?.upgrades.includes('Reuv') && this.upgrades[actor.team]?.has('Reuv')
    const night = this.isNight() && !improved
    actor.sight = night ? actor.kind.startsWith('scx_hero_') ? 300 : (spec?.sightNight || Math.round(D[actor.kind].sight * .62)) : D[actor.kind].sight
  }
  readonly marauderKit: MarauderKit
  rosterMode: RosterMode = 'custom'
  private readonly teamRosters: (RosterMode | undefined)[] = []
  readonly multiSeat: boolean
  readonly seats: readonly MatchSeatSpec[]
  readonly activeTeams: readonly number[]
  readonly openingSites = new Map<number,Pos>()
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
    describeHeroView?: (actor: Actor, viewerTeam: number, base?: HeroView) => HeroView | undefined
    issueUgcAction?: (cmd: Command, team: number) => boolean
  }

  get localCrosscraft(): CrosscraftMapSource | undefined {
    return this.map === 'local' ? stormRegion('local').crosscraft : undefined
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
  private treeSightTick = -1
  private treeSightCount = -1
  private treeSightHash = 0
  private treeSightField?: TreeSightField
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
    const requested = seats?.find(seat => seat.rules)?.rules
    if (requested && requested !== 'warcraft' && requested !== 'starcraft') throw new Error('对战规则无效')
    if (seats?.some(seat => seat.rules && seat.rules !== requested)) throw new Error('同一局只能使用一套对战规则')
    this.rules = requested ?? (this.teamRaces.some(isWc3Race) || (map === 'local' && stormRegion(map).crosscraft)
      ? 'starcraft' : undefined)
    if (this.rules) for (const team of this.activeTeams) this.upgrades[team].add('rule:' + this.rules)
    this.heroes = new HeroRuntime(this)
    this.sc2Data = new Sc2DataRuntime(this)
    this.creep = new CreepGrid(map)
    this.blight = new BlightField(map)
    const {width, height} = mapSize(map)
    this.nav = new Navigation(
      width,
      height,
      hasRelief(map)
        ? stormRegion(map).walkable
        : map === 'coastal'
          ? (p, padding) => coastalWalkable(p, Math.max(24, padding))
          : undefined,
      Boolean(this.rules) || (map==='local' && stormRegion(map).crosscraft?.source==='warcraft'),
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
    const candidates = this.diplomacy
      ? new Set([...this.activeTeams, ...(this.diplomacy.get(team)?.keys() ?? [])])
      : this.activeTeams
    for (const other of candidates) {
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
    this.treeSightTick = -1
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
    if (this.rules) {
      adjustVitals(actor, this.rules)
      this.updateSight(actor)
      this.heroes.actorAdded(actor)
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
    this.treeSightTick = -1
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
          e.kind !== 'sc2_supply_depot_lowered' && e.kind !== 'sc2_creep_tumor' &&
          e.kind !== 'scx_tumor' && e.kind!=='scx_mine' && e.kind!=='scx_pod',
      )
      .map(e => ({ ...point(e), r: e.resource?.radius ?? wallRadius(e.kind) }))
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
        if (e.scSilenceDetection > this.tick) continue
        if (target.ghost?.phase === 'prone' && e.mobile && distance(e, target) <= GHOST.minRange) return true
        if (isSc2Kind(e.kind) && (SC2_TERRAN_STATS[e.kind].detector || e.kind === 'wc3_nowl' || e.kind === 'wc3_now2' || e.kind === 'wc3_now3')) {
          const detector = isWc3Kind(e.kind) ? WC3_UNIT_SPECS[e.kind] : undefined
          if (detector?.detectorUpgrade && !this.upgrades[t].has(detector.detectorUpgrade)) continue
          const sr = detector?.detectorRange ?? e.sight ?? D[e.kind].sight
          if ((e.x - target.x) ** 2 + (e.y - target.y) ** 2 <= sr * sr) return true
        }
      }
    }
    return false
  }

  private currentTreeSight(): TreeSightField | undefined {
    if (this.scenario !== 'sc2' && !this.rules) return undefined
    this.syncIndex()
    if (this.treeSightField && this.treeSightTick === this.tick) return this.treeSightField
    const neutrals = this.teamActors[NEUTRAL_TEAM]
    let count = 0
    let hash = 2166136261 >>> 0
    for (let i = 0; i < neutrals.length; i++) {
      const a = neutrals[i]
      if (a.hp <= 0 || a.resource?.appearance !== 'tree') continue
      count++
      hash = Math.imul(hash ^ a.id, 16777619) >>> 0
    }
    if (!this.treeSightField || count !== this.treeSightCount || hash !== this.treeSightHash) {
      this.treeSightCount = count
      this.treeSightHash = hash
      this.treeSightField = buildTreeSightField(neutrals, this.map)
    }
    this.treeSightTick = this.tick
    return this.treeSightField
  }

  sees(team: number, p: Pos): boolean {
    if (team === 0 && this.cheats.mapRevealed) return true
    for (let i = 0; i < this.campaignReveals.length; i++) {
      const r = this.campaignReveals[i]
      if (this.sharesVision(team, r.team) && (r.x - p.x) ** 2 + (r.y - p.y) ** 2 <= r.r ** 2) return true
    }
    this.syncIndex()
    const treeSight = this.currentTreeSight()
    if (this.multiSeat || this.rules) {
      const allies = this.allyTeamsOf(team)
      for (let ti = 0; ti < allies.length; ti++) {
        const t = allies[ti]
        const viewers = t >= 0 && t < MAX_TEAM_SLOTS ? this.teamActors[t] : this.actors
        if (visibleTo(t, p, viewers, this.scenario === 'sc2' ? this.map : undefined, this.sweeps, this.visionRemnants, undefined, treeSight)) {
          return true
        }
      }
      return false
    }
    if (this.diplomacy) {
      const allies = this.allyTeamsOf(team)
      for (let ti = 0; ti < allies.length; ti++) {
        const t = allies[ti]
        const viewers = t >= 0 && t < MAX_TEAM_SLOTS ? this.teamActors[t] : this.actors
        if (visibleTo(t, p, viewers, this.scenario === 'sc2' ? this.map : undefined, this.sweeps, this.visionRemnants, undefined, treeSight)) {
          return true
        }
      }
      return false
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
      undefined,
      treeSight,
    )
  }

  canTarget(viewerTeam: number, target: Actor): boolean {
    if (target.hp <= 0 || target.hidden || target.invulnerable || target.garrisonId !== undefined) return false
    if (this.scenario === 'sc2' && !target.started && target.team !== viewerTeam) return false
    if (!this.sees(viewerTeam, target)) return false
    if ((target.concealed || target.burrowed) && !this.isDetected(viewerTeam, target)) return false
    return true
  }

  population(team: number, includeQueued = true): { pop: number, cap: number } {
    let pop = 0, cap = 0
    for (const e of this.actors) {
      if (e.hp <= 0) continue
      // Temporary domination transfers control only. Keep the original supply
      // reservation until the unit returns or actually dies.
      if(e.scControlOwner!==undefined){
        if(e.scControlOwner===team)pop+=D[e.kind].pop
        continue
      }
      if(e.team!==team)continue
      if (!this.rules || !e.timedLifeTicks && !e.timedLifeMax) pop += D[e.kind].pop
      // Morph work reserves only the increase; the source still pays upkeep.
      // Eggs reserve the whole brood below (two zerglings per egg).
      if (this.rules && includeQueued && e.morphTarget && e.kind !== 'sc2_egg' && !e.timedLifeMax) {
        pop += Math.max(0,D[e.morphTarget].pop - D[e.kind].pop)
      }
      if (includeQueued && e.kind === 'sc2_egg' && e.eggTarget) {
        pop += D[e.eggTarget].pop * e.eggCount
      }
      if (e.ready && !e.scIllusion) {
        cap += D[e.kind].cap + (e.extraSupply ? 8 : 0)
      }
      if (includeQueued && e.revival) pop += D[e.revival.kind].pop
      if (includeQueued && e.factory) {
        for (const k of e.factory.jobs) pop += D[k].pop
        if (e.factory.reactorJob) pop += D[e.factory.reactorJob].pop
      }
    }
    if (includeQueued && this.rules==='warcraft') pop+=this.heroes.rebirthSupply(team)
    if (this.scenario === 'sc2') cap = Math.min(this.rules === 'warcraft' ? 100 : 200, cap)
    return { pop: Math.ceil(pop), cap }
  }

  private effectSequence = 0
  private readonly hitSources = new WeakMap<FX,number>()
  hitSource(f:FX):number|undefined {return this.hitSources.get(f)}

  dispelBlight(at:Pos, radius:number) {
    this.blight.dispel(at,radius)
  }

  emitSpell(caster:Actor, id:string, at:Pos, seconds:number, radius:number, target?:Actor,
      phase:'cast'|'hit'|'end'='cast', origin:Pos=caster, missileIndex?:number, travelSeconds?:number, interrupted=false,
      details?:SpellVisualDetails):void {
    if (!this.rules) return
    const event:FX = {type:'spell', spellId:id, phase, seconds, radius, team:caster.team,
      shooterId:caster.id,sourceKind:caster.kind, ...point(origin), tx:at.x, ty:at.y}
    if (missileIndex !== undefined) event.missileIndex = missileIndex
    if (details) Object.assign(event,details)
    // A secondary projectile originates at its primary victim or host.
    // Only expose this socket to observers who can see that unit.
    if (phase==='hit' && origin instanceof Actor && (origin!==caster || id==='scx_mind_q') && origin!==target &&
        (id==='scx_weaver_dw'||id==='scx_bastion_e'||id==='scx_mind_q'||id==='AOcl'||id==='AOhw'||id==='Aspl')) {
      event.fromId=origin.id
      if (origin.concealed || origin.burrowed)this.concealGhostEvent(event,origin)
    }
    if (interrupted && phase==='end') event.interrupted=true
    if (travelSeconds !== undefined) {
      event.travelSeconds = travelSeconds
      if(travelSeconds>0 && target) event.trackedMissile=true
    }
    if (target) {
      event.targetId = target.id
      if (target.flying) event.targetAir = true
      if (target.concealed || target.burrowed) this.concealGhostEvent(event,target)
    }
    if (caster.concealed || caster.burrowed) this.concealGhostEvent(event,caster)
    this.queueEffect(event)
  }

  /** A validated spell flight, including heals and snares. No caster id or
   * launch position. This consumes an existing visual, never starts a cast. */
  spellLanded(target:Actor,id:string,supported=false):void {
    if(!this.rules)return
    const event:FX={type:'spell',phase:'land',spellId:id,team:target.team,
      targetId:target.id,...point(target)}
    if(supported)event.supported=true
    if(target.concealed||target.burrowed)this.concealGhostEvent(event,target)
    this.queueEffect(event)
  }

  private queueEffect(event: FX): void {
    if (event.spellArt) {
      // Recipient art is expendable. Leave room for casts and attacks and
      // keep the sequence of gameplay and missile IDs unchanged.
      if (this.events.length>=112) return
      event.tick=this.tick
    } else if (event.type==='delivery') {
      if (this.events.length>=150) return
    } else if (event.sourceKind || (this.rules && (event.type==='blast' || event.type==='hit' || event.phase==='land' || event.fromId!==undefined))) {
      event.id = ++this.effectSequence
      event.tick = this.tick
    }
    if (this.events.length >= 150) {
      if(this.rules){
        let index=-1, lowest=eventPriority(event)
        for(let i=0;i<this.events.length;i++){
          const priority=eventPriority(this.events[i])
          if(priority<lowest || (priority===lowest && index<0)){
            lowest=priority
            index=i
            if(priority===0)break
          }
        }
        if(index<0)return
        this.events.splice(index,1)
      }else{
        const credit=this.events.findIndex(f=>f.type==='delivery')
        const index=credit<0?this.events.findIndex(f=>f.type!=='ambush'):credit
        if(index<0 && event.type!=='ambush')return
        this.events.splice(Math.max(0,index),1)
      }
    }
    this.events.push(event)
  }

  /** Secondary bounce and line-pierce segments carry only spatial endpoints,
   * never shooterId or sourceKind, so hidden shooters stay concealed and
   * previous victims never play an attack animation. */
  emitSecondary(team: number, from: Actor, to: Actor, style: string, missileIndex?: number): FX {
    const event: FX = {
      type: 'shot', team, style, ...point(from), tx: to.x, ty: to.y,
      fromId: from.id, targetId: to.id, travelSeconds: 0,
    }
    if (missileIndex !== undefined) event.missileIndex = missileIndex
    if (to.flying) event.targetAir = true
    if (from.concealed || from.burrowed) this.concealGhostEvent(event, from)
    if (to.concealed || to.burrowed) this.concealGhostEvent(event, to)
    this.queueEffect(event)
    return event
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

  emitAbility(scAbility:string,type:'shot'|'ready',actor:Actor,target:Pos|undefined,
      cause:DamageKind,style:string,radius?:number,scPhase?:FX['scPhase']) {
    this.emit(type,actor,target,cause,style,radius,undefined,undefined,undefined,undefined,undefined,{scAbility,scPhase})
  }

  // Fields may outlive their source. Never borrow an unrelated unit's
  // position to emit an impact at the visible centre of an area.
  emitAbilityImpact(scAbility:string,area:Pos & {team:number,r:number},style:string) {
    this.queueEffect({type:'ready',...point(area),tx:area.x,ty:area.y,team:area.team,tick:this.tick,
      scAbility,scPhase:'impact',style,radius:area.r})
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
    travelSeconds?: number,
    weaponSlot?: 1|2,
    wcContact?: FX['wcContact'],
    ability?:Pick<FX,'scAbility'|'scPhase'>,
  ): void {
    // Both the initial round and delayed salvos leave the bunker. Only
    // rebind the visual origin here; damage still belongs to the passenger.
    if(type==='shot' && !ability && e.garrisonId!=null){
      const host=this.find(e.garrisonId)
      if(host?.kind==='sc2_bunker' && host.team===e.team && host.cargoIds.includes(e.id))e=host
    }
    const event: FX = {type, team: e.team, ...point(e)}
    if (ability) {
      event.scAbility=ability.scAbility
      if (ability.scPhase)event.scPhase=ability.scPhase
      event.shooterId=e.id
      event.sourceKind=e.kind
      if (e.concealed||e.burrowed)this.concealGhostEvent(event,e)
      if (target instanceof Actor) {
        event.targetId=target.id
        if(target.flying)event.targetAir=true
        if(target.concealed||target.burrowed)this.concealGhostEvent(event,target)
      }
    }
    // A mixed army may contain both production systems. Route the emitting
    // object, never the player's chosen rules or the target resource.
    if(!ability && this.rules && (type==='mine'||type==='ready'||type==='blast'||type==='hurt') && isWc3Kind(e.kind)){
      const race=WC3_UNIT_SPECS[e.kind]?.race
      if(race)event.wcRace=race
      if(type==='ready' && style?.startsWith('wc_') && D[e.kind].building){
        event.siteId=e.id
        event.tick=this.tick
      }
    }
    // A split salvo can outlive a target change. Bind the shot, including
    // beams and instant weapon effects, to the actual victim at launch.
    if (type === 'shot' && (travelSeconds !== undefined || !ability && target instanceof Actor &&
        (weaponEffect || e.kind.startsWith('sc2_') || e.kind.startsWith('scx_')))) {
      event.sourceKind = e.kind
      if (travelSeconds!==undefined)event.travelSeconds = travelSeconds
      if (weaponSlot !== undefined) event.weaponSlot = weaponSlot
      if (e.hero && weaponSlot!==undefined) {
        const orb=this.heroes.attackOrb(e)
        if(orb) event.orb=orb
      }
      if (target instanceof Actor) {
        event.targetId = target.id
        if((travelSeconds??0)>0 && weaponSlot!==undefined)event.trackedMissile=true
        if (target.flying) event.targetAir = true
        if (target.concealed || target.burrowed) this.concealGhostEvent(event,target)
      }
      if (e.concealed || e.burrowed) this.concealGhostEvent(event,e)
    }
    if (type === 'shot' || type === 'mine') event.shooterId = e.id
    if (type==='mine') {
      event.tick=this.tick
      if (target instanceof Actor) event.targetId=target.id
      if (e.concealed || e.burrowed) this.concealGhostEvent(event,e)
    }
    if (type==='ready' && (style==='wc_militia'||style==='wc_worker_return')) {
      event.readyUnitId=e.id
      event.tick=this.tick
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
    if (type === 'ready' && (!style || style==='zerg_morph_finish') && !D[e.kind].building) event.readyUnitId = e.id
    if (style === 'heal' && e.kind === 'medic' && target instanceof Actor) event.healTargetId = target.id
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
        ...(e.flying ? {flying:true} : {}),
        ...(type === 'blast' && this.hasMirrorArmor(e) ? {mirrorArmor: true} : {}),
        ...(shielded !== undefined ? {shielded} : {}),
        ...(e.build < 1 ? {build: e.build} : {}),
      }
      if (this.rules) {
        if (e.lastHitTick===this.tick) {
          if (e.lastHitDamage>0) event.hitDamage=e.lastHitDamage
          if (type==='hit' && e.lastHitType) event.deathType=e.lastHitType
          if (e.lastHitSourceId!==undefined) {
            this.hitSources.set(event,e.lastHitSourceId)
            if(e.lastHitAngle!==undefined) event.hitAngle=e.lastHitAngle
            if(wcContact && type==='hit' && event.hitDamage)event.wcContact=wcContact
          }
          if (e.hitElement) event.hitElement=e.hitElement
        }
        if (type==='blast' && e.corpseUntil!==undefined) event.corpseUntil=e.corpseUntil
      }
      event.cause = type === 'blast' ? e.fatalCause : cause
      if (type === 'blast') event.deathType = e.fatalDeathType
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
      if (e.concealed && type!=='hit' && type!=='blast') this.concealGhostEvent(event, e)
    }
    // A line or splash may touch a hidden body even when the ground is
    // visible. Suppress both its effect and its positional audio without
    // relying on that actor surviving until the next frame is projected.
    if ((type==='hit'||type==='blast') && (e.concealed||e.burrowed)) {
      this.concealGhostEvent(event,e)
    }
    // Resolve the patient's own kit, even if a different seat emitted the beam.
    if (target instanceof Actor && this.isCustomGhost(target) && target.concealed) {
      this.concealGhostEvent(event, target)
    }
    if (target) { event.tx = target.x; event.ty = target.y }
    this.queueEffect(event)
  }
}
