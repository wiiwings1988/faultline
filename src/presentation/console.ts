import {isFactionBase} from '../domain/shared.ts'
import {allyColorModeNotice, cycleAllyColorMode} from './team-palette.ts'
import {scHeroBuildingsFor} from '../units/sc-hero-catalog.ts'
import {isWc3Race,WC3_ROSTERS} from '../units/wc3-catalog.ts'
import type {ChatChannelScope, Control, GroupAction, HudView, InputPort, TacticalPingKind} from '../application/contracts.ts'
import type {AiProfile, Kind, Entity, Pos, Frame, MapId, MatchSeatSpec, Scenario, RosterMode, Sc2Race} from '../domain/shared.ts'
import {ProductionSettings, type Plan, type PlanView} from './production-settings.ts'

type Orders = {actions(tab: Kind): Control[], dispatch(tab: Kind, id: string): void, configure(value: Plan): void}
type Production = {quick: boolean, tab: Kind, tabs: Kind[], sites: Entity[], actions: Control[]}
export type ConsoleView = HudView & {production?: Production, plan: PlanView, tutorialBase?: Entity}

const legacyTabs: Kind[] = ['bay', 'hq', 'relay', 'turret']
const sc2TerranTabs: Kind[] = ['sc2_barracks', 'sc2_factory', 'sc2_starport', 'sc2_command_center']
const sc2ZergTabs: Kind[] = ['sc2_hatchery', 'sc2_larva', 'sc2_spawning_pool', 'sc2_evolution_chamber']
const sc2ProtossTabs: Kind[] = ['sc2_gateway', 'sc2_robotics_facility', 'sc2_stargate', 'sc2_nexus']
export const matchTab = (e: Entity, tab: Kind) =>
  tab.startsWith('wc3_') && isFactionBase(tab) ? isFactionBase(e.kind) : tab === 'sc2_command_center'
    ? (e.kind === 'sc2_command_center' || e.kind === 'sc2_orbital_command' || e.kind === 'sc2_planetary_fortress')
    : tab === 'sc2_hatchery'
      ? (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive')
      : tab === 'sc2_gateway'
        ? (e.kind === 'sc2_gateway' || e.kind === 'sc2_warpgate')
        : e.kind === tab

/** Routes both keyboard and button gestures according to the visible panel. */
export class ConsoleInput {
  shelled = false
  navigate?: (target: 'home' | 'versus') => void
  onOpenCheatBar?: (forcedScope?: ChatChannelScope) => boolean
  onCloseCheatBar?: () => void
  private tab?: Kind
  private settings = new ProductionSettings()
  private opening = true
  private quick?: {since: number, used: boolean}
  private orders: Orders
  private playSound?: (cue: string) => void
  readonly port: InputPort
  constructor(port: InputPort, orders: Orders, playSound?: (cue: string) => void) {
    this.port = port
    this.orders = orders
    this.playSound = playSound
    if (port.ready) this.accept(port.frame)
  }
  accept(frame: Frame): boolean {
    if (!this.opening) return false
    this.settings.reset(frame)
    this.opening = false
    this.close()
    return true
  }
  private get tabs(): Kind[] {
    if (this.port.scenario !== 'sc2') return legacyTabs
    const race = this.port.frame?.playerRace ?? 'terran'
    const wc = this.port.frame?.rules === 'warcraft'
    if (isWc3Race(race)) {
      const lines:Record<typeof race, Kind[]> = {
        wc_human:['wc3_hbar','wc3_hars',wc?'wc3_halt':'wc3_harm'],
        wc_orc:['wc3_obar','wc3_obea',wc?'wc3_oalt':'wc3_osld'],
        wc_undead:['wc3_usep','wc3_uslh',wc?'wc3_uaod':'wc3_utod'],
        wc_nightelf:['wc3_eaom','wc3_eaoe',wc?'wc3_eate':'wc3_eaow'],
      }
      return [...lines[race],WC3_ROSTERS[race].base]
    }
    const tabs = race === 'zerg' ? sc2ZergTabs : race === 'protoss' ? sc2ProtossTabs : sc2TerranTabs
    return wc ? [tabs[0],tabs[1],scHeroBuildingsFor(race)[0],tabs[3]] : tabs
  }
  get open(): boolean { return !!this.tab }
  close(): void { this.tab = undefined; this.quick = undefined; this.settings.confirm = false }
  resetTab(): void { this.close(); this.opening = true }
  selectMap(map: MapId): void { this.close(); this.opening = true; this.port.selectMap(map) }
  launch(
    scenario: Scenario,
    map: MapId,
    mapName = '',
    rosterMode?: RosterMode,
    playerRace?: Sc2Race,
    aiRace?: Sc2Race,
    aiProfile?: AiProfile,
    seats?: readonly MatchSeatSpec[],
  ): void {
    this.close()
    this.opening = true
    if (this.port.launch) this.port.launch(scenario, map, mapName, rosterMode, playerRace, aiRace, aiProfile, seats)
    else this.port.selectMap(map)
  }
  leave(): void {
    this.close()
    this.onCloseCheatBar?.()
    this.port.leave?.()
  }
  openCheatBar(forcedScope?: ChatChannelScope): boolean {
    if (this.shelled || !this.port.ready || this.port.modal || this.port.frame.winner !== null) return false
    return Boolean(this.onOpenCheatBar?.(forcedScope))
  }
  closeCheatBar(): void {
    this.onCloseCheatBar?.()
  }
  sendChat(text: string, scope: ChatChannelScope, targetTeam?: number): void {
    if (this.port.sendChat) this.port.sendChat(text, scope, targetTeam)
    else this.port.debugCheat?.(text)
  }
  sendTacticalPing(pos: Pos, kind?: TacticalPingKind, hit?: Entity): void {
    this.port.sendTacticalPing?.(pos, kind, hit)
  }

  // A tap pins the full panel. A held chord (` in SC2, B in legacy) borrows the command deck.
  pressProduction(time: number): void {
    this.use('production')
    if (this.tab) this.quick = {since: time, used: false}
  }
  releaseProduction(time?: number): void {
    if (!this.quick) return
    if (time === undefined || time - this.quick.since >= 400 || this.quick.used) this.close()
    this.quick = undefined
  }
  cycleTabOrSubgroup(reverse = false): void {
    if (this.tab) {
      if (this.quick) this.quick.used = true
      this.settings.confirm = false
      const tabs = this.tabs
      const idx = Math.max(0, tabs.indexOf(this.tab))
      const next = tabs[(idx + (reverse ? -1 : 1) + tabs.length) % tabs.length]
      if (next && next !== this.tab) this.playSound?.('uiTab')
      this.tab = next
      return
    }
    if (this.port.cycleSubgroup?.(reverse)) return
    if (this.port.scenario === 'sc2') this.use('hq')
  }
  view(cursor: Pos | null): ConsoleView {
    const view = {...this.port.view(cursor), plan: this.settings.view(this.port.frame.tick)}
    const tab = this.tab
    if (!tab) return view
    const tabs = this.tabs
    const selfTeam = view.frame.viewerTeam ?? 0
    const sites = view.frame.entities.filter(e => e.team === selfTeam && matchTab(e, tab))
    const actions = this.orders.actions(tab)
    return {...view, actions, production: {quick: !!this.quick, tab, tabs, sites, actions}}
  }
  group(n: string, save: GroupAction, twice: boolean): void {
    const isSelect = save === false || save === 'select'
    if (this.tab && isSelect && /^[1-4]$/.test(n)) {
      if (this.quick) this.quick.used = true
      this.settings.confirm = false
      const next = this.tabs[Number(n) - 1]
      if (next && next !== this.tab) this.playSound?.('uiTab')
      else this.playSound?.('click')
      this.tab = next
      return
    }
    if (isSelect) this.close()
    this.port.group(n, save, twice)
  }
  use(id: string, shift = false): void {
    if (id === 'radar:allies') {
      const mode = cycleAllyColorMode()
      this.playSound?.('click')
      this.port.use('hud-toast:' + allyColorModeNotice(mode))
      return
    }
    if (id === 'menu') { this.playSound?.('uiNav'); this.leave(); this.navigate?.('home'); return }
    if (id === 'lobby') { this.playSound?.('uiNav'); this.leave(); this.navigate?.('versus'); return }
    if (id === 'restart' || id === 'scenario') { this.close(); this.opening = true }
    if (this.port.modal) return this.port.use(id)
    if (id === 'production') {
      this.port.use('clear')
      if (this.tab) { this.playSound?.('uiClose'); return this.close() }
      const tabs = this.tabs
      const e = this.port.chosen[0]
      const selfTeam = this.port.frame?.viewerTeam ?? 0
      this.tab = tabs.find(k => e?.team === selfTeam && matchTab(e, k)) ?? tabs[0]
      this.playSound?.('uiTab')
      return
    }
    if (this.tab && id.startsWith('plan:')) {
      this.playSound?.('click')
      const plan = this.settings.edit(id, this.tab, this.port.frame.tick, shift)
      if (plan) this.orders.configure(plan)
      return
    }
    if (this.tab && id.startsWith('production:')) {
      if (this.quick) this.quick.used = true
      if (!id.startsWith('production:build:')) {
        this.playSound?.(id === 'production:cancel' ? 'uiClose' : 'uiCmd')
      }
      this.orders.dispatch(this.tab, id)
      if (this.port.mode) this.close()
      return
    }
    if (id.startsWith('save:')) return this.group(id.slice(5), true, false)
    if (id.startsWith('append:')) return this.group(id.slice(7), 'append', false)
    if (this.tab && id.startsWith('group:')) return this.group(id.slice(6), false, false)
    if (['army', 'army_focus', 'firebat', 'workers', 'idle_worker', 'all_idle_workers', 'bay', 'hq', 'send'].includes(id) || id.startsWith('focus:')) {
      this.close()
    }
    this.port.use(id,shift)
  }
}
