import {
  D, HZ, trainingCost, trainingFood, trainingGas, isFactionBase, isBlighted, isLumberDepot, NEUTRAL_TEAM, canMedicHeal, canRepairKind, colorForTeam, didViewerWin, footprintTouchesSc2Creep, isAllyOfViewer, isDeployableUnitKind, isEnemyOfViewer, isGasExtractorKind, isInSc2PowerMatrix, isOnSc2Creep, isOwnedByViewer, mapLayout, military, parseGmSceneCommand, parseGmTechCommand, parseStarCraftCheat, sideOfTeam, siteAllowed, placementRadius, viewerTeamOf, ALL_DEATH_TYPES, labSiteAt,
  type AiDebugAction, type AiProfile, type Command, type DamageKind, type DeathType, type Entity, type Frame, type GmSceneCommand, type HotkeyPreset, type Kind, type Pos,
  type Scenario, type MapId, type MatchRules, type MatchSeatSpec, type RosterMode, type SkinMode, type VoiceLang, type Sc2Race,
} from '../domain/shared.ts'
import {
  missingResearch, FACTIONS, SC2_ABILITIES, SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind,
  sc2PrereqMet, sc2TrainList, sc2RaceForKind,
} from '../units/sc2-terran.ts'
import {controls, passivePositions} from './actions.ts'
import {cardMenu, commandColumns} from './command-card.ts'
import {isSc2AutocastId,supportsSc2Autocast} from '../units/sc2-autocast.ts'
import {isWc3Kind, isWc3Race, WC3_UNIT_SPECS} from '../units/wc3-catalog.ts'
import {ANVIL} from '../units/anvil.ts'
import {MISSILE_PODS} from '../units/missile-pods.ts'
import {ghostDirection} from '../units/ghost.ts'
import {AmbushAlerts} from './ambush.ts'
import {isRecognizedCheatOrGmCommand, planSinglePlayerAiReply, type PlannedAiReply} from './ai-chat.ts'
import {BattleTutorial} from './tutorial.ts'
import {Selection} from './selection.ts'
import type {
  BattleTacticalPing, CameraPort, ChatChannelScope, Feedback, GroupAction, HudView, MatchPort, Modal, RoomChatEntry, TacticalPingKind, UnitVoicePort,
} from './contracts.ts'

const quick = ['hq', 'army', 'army_focus', 'bay', 'workers', 'idle_worker', 'all_idle_workers', 'firebat']
const cameraStart = {x: 625, y: 1070}

const BUILDING_SELECT_CUE: Partial<Record<Kind, string>> = {
  // Faultline facilities
  hq: 'bldg:command_center',
  bay: 'bldg:factory',
  relay: 'bldg:supply_depot',
  turret: 'bldg:missile_turret',
  // SC2 Terran facilities
  sc2_command_center: 'bldg:command_center',
  sc2_orbital_command: 'bldg:orbital_command',
  sc2_planetary_fortress: 'bldg:planetary_fortress',
  sc2_supply_depot: 'bldg:supply_depot',
  sc2_supply_depot_lowered: 'bldg:supply_depot',
  sc2_refinery: 'bldg:refinery',
  sc2_barracks: 'bldg:barracks',
  sc2_engineering_bay: 'bldg:engineering_bay',
  sc2_bunker: 'bldg:bunker',
  sc2_missile_turret: 'bldg:missile_turret',
  sc2_sensor_tower: 'bldg:sensor_tower',
  sc2_ghost_academy: 'bldg:ghost_academy',
  sc2_factory: 'bldg:factory',
  sc2_armory: 'bldg:armory',
  sc2_starport: 'bldg:starport',
  sc2_fusion_core: 'bldg:fusion_core',
  sc2_tech_lab: 'bldg:tech_lab',
  sc2_reactor: 'bldg:reactor',
  sc2_auto_turret: 'bldg:auto_turret',
  // SC2 Zerg structures
  sc2_hatchery: 'bldg:hatchery',
  sc2_lair: 'bldg:lair',
  sc2_hive: 'bldg:hive',
  sc2_extractor: 'bldg:extractor',
  sc2_spawning_pool: 'bldg:spawning_pool',
  sc2_evolution_chamber: 'bldg:evolution_chamber',
  sc2_roach_warren: 'bldg:roach_warren',
  sc2_baneling_nest: 'bldg:baneling_nest',
  sc2_spine_crawler: 'bldg:spine_crawler',
  sc2_spore_crawler: 'bldg:spore_crawler',
  sc2_hydralisk_den: 'bldg:hydralisk_den',
  sc2_lurker_den: 'bldg:lurker_den',
  sc2_infestation_pit: 'bldg:infestation_pit',
  sc2_spire: 'bldg:spire',
  sc2_greater_spire: 'bldg:greater_spire',
  sc2_nydus_network: 'bldg:nydus_network',
  sc2_ultralisk_cavern: 'bldg:ultralisk_cavern',
  sc2_creep_tumor: 'bldg:creep_tumor',
  // SC2 Protoss structures
  sc2_nexus: 'bldg:nexus',
  sc2_pylon: 'bldg:pylon',
  sc2_assimilator: 'bldg:assimilator',
  sc2_gateway: 'bldg:gateway',
  sc2_warpgate: 'bldg:warpgate',
  sc2_forge: 'bldg:forge',
  sc2_photon_cannon: 'bldg:photon_cannon',
  sc2_cybernetics_core: 'bldg:cybernetics_core',
  sc2_twilight_council: 'bldg:twilight_council',
  sc2_templar_archive: 'bldg:templar_archive',
  sc2_dark_shrine: 'bldg:dark_shrine',
  sc2_robotics_facility: 'bldg:robotics_facility',
  sc2_robotics_bay: 'bldg:robotics_bay',
  sc2_stargate: 'bldg:stargate',
  sc2_fleet_beacon: 'bldg:fleet_beacon',
}

function buildingSelectCue(e: Entity, entities: readonly Entity[], selfTeam = 0): string | undefined {
  if (e.team !== selfTeam || e.hp <= 0 || !D[e.kind]?.building) return undefined
  if (isWc3Kind(e.kind)) {
    const race=WC3_UNIT_SPECS[e.kind].race
    return race ? 'wc-faction:'+race+':'+((e.build??1)<1?'build':'select') : undefined
  }
  if ((e.build ?? 1) < 1) {
    if (isSc2ZergKind(e.kind)) return 'bldg:zerg_construct'
    if (isSc2ProtossKind(e.kind)) return 'bldg:protoss_construct'
    return 'bldg:terran_construct'
  }
  if (
    isSc2ProtossKind(e.kind) &&
    e.kind !== 'sc2_nexus' && e.kind !== 'sc2_pylon' && e.kind !== 'sc2_assimilator' &&
    !isInSc2PowerMatrix(e, entities, e.team)
  ) {
    return 'bldg:protoss_unpowered'
  }
  return BUILDING_SELECT_CUE[e.kind]
}

// Local feedback only. A unit clicked during Move or Patrol does not turn
// the simulation's point command into a persistent tracking order.
type OrderClick = Pos & {
  seq: number
  kind: 'move' | 'attack' | 'patrol'
  air: boolean
  targetId?: number
}

/** UI state only. Ownership, resources, order validity and damage belong to the simulation. */
export class Session {
  frame!: Frame
  scenario: Scenario
  rosterMode: RosterMode = 'custom'
  private matchSeats?: readonly MatchSeatSpec[]
  playerRace: Sc2Race = 'terran'
  aiRace: Sc2Race = 'terran'
  aiProfile: AiProfile = 'full'
  skinMode: SkinMode = 'custom'
  voiceLang: VoiceLang = 'en'
  hotkeyPreset?: HotkeyPreset
  onPrefsChange?: () => void
  onGmPanel?: (visible: boolean) => void
  tutorialDismissed = false
  tutorialStartCollapsed = false
  onTutorialDismissed?: () => void
  onSceneCheat?: (cmd: GmSceneCommand) => {enabled: boolean, note: string} | undefined
  onSendRemoteChat?: (text: string, scope: ChatChannelScope, targetTeam: number | undefined, matchTick: number) => void
  onSendRemotePing?: (ping: {x: number; y: number; kind: TacticalPingKind; label?: string; matchTick: number}) => void
  mapId: MapId = 'training'
  mapName = ''
  autoStart = false
  playing = false
  modal: Modal = ''
  speed = 1
  muted = false
  mode = ''
  private queuedTarget = ''
  private bagTarget?: {owner:number, slot:number, item:string}
  surrendered = false
  private ended = false
  private peaks: Partial<Record<Kind, number>> = {}
  private opening = true
  private selectDrop: false | 'default' | Kind = false
  private message = ''
  private remaining = 0
  private alarm?: Pos & {tick: number}
  private ambush = new AmbushAlerts()
  private tutorial?: BattleTutorial
  private lastHurtAlarmTick = -9999
  private alerts: Array<Pos & {tick: number; label: string; kind: 'hurt' | 'event'}> = []
  private alertCursor = 0
  private selection = new Selection()
  private idleWorkerCursor = 0
  private hqCursor = 0
  private selectSeq = 0
  private pingSeq = 0
  private chatEntries: RoomChatEntry[] = []
  private activeTacticalPings: Array<BattleTacticalPing & {ageSec: number}> = []
  private mutedTeams = new Set<number>()
  private localChatSeq = 0
  private localPingSeq = 0
  private clockSec = 0
  private pingWindowAges: number[] = []
  private aiReplyCooldowns = new Map<string, number>()
  private pendingAiReply?: {remainingSec: number; plan: PlannedAiReply}
  ping?: Pos & {
    bad: boolean
    age: number
    seq?: number
    kind?: 'move' | 'attack' | 'patrol' | 'rally' | 'harvest' | 'ally'
    targetId?: number
    targetRadius?: number
    orderClicks?: readonly OrderClick[]
  }

  private readonly match: MatchPort
  private readonly camera: CameraPort
  private readonly feedback: Feedback
  private readonly voices?: UnitVoicePort

  constructor(
    match: MatchPort,
    camera: CameraPort,
    feedback: Feedback,
    voices?: UnitVoicePort,
    initialScenario: Scenario = 'training',
  ) {
    this.match = match
    this.camera = camera
    this.feedback = feedback
    this.voices = voices
    this.scenario = initialScenario
  }
  get running() { return this.playing && !this.modal && this.frame?.winner === null }
  get ready() { return !!this.frame }
  get chosen() { return this.selection.current(this.frame.entities) }
  get activeCastGroup() { return this.selection.activeSubgroup(this.frame.entities) }
  get viewerTeam() { return viewerTeamOf(this.frame) }
  get isRemote() { return Boolean(this.match.isRemote) }
  private get allies() {
    const selfTeam = this.viewerTeam
    return this.frame.entities.filter(e => e.team === selfTeam)
  }

  reset(
    scenario = this.scenario,
    map = this.mapId,
    rosterMode = this.rosterMode,
    autoStart = this.autoStart,
    playerRace = this.playerRace,
    aiRace = this.aiRace,
    aiProfile = this.aiProfile,
    seats?: readonly MatchSeatSpec[],
  ) {
    this.voices?.silence()
    this.autoStart = autoStart
    if (map !== 'local') this.mapName = ''
    this.opening = true
    this.ended = false
    this.surrendered = false
    this.peaks = {}
    this.selectDrop = false
    this.scenario = scenario
    this.rosterMode = rosterMode
    this.matchSeats = seats
    this.playerRace = playerRace
    this.aiRace = aiRace
    this.aiProfile = aiProfile
    this.mapId = map
    this.playing = false
    this.mode = this.modal = this.message = ''
    this.speed = 1
    this.alarm = this.ping = undefined
    this.ambush = new AmbushAlerts()
    this.tutorial = undefined
    this.lastHurtAlarmTick = -9999
    this.alerts = []
    this.alertCursor = 0
    this.chatEntries = []
    this.activeTacticalPings = []
    this.mutedTeams.clear()
    this.pingWindowAges = []
    this.aiReplyCooldowns.clear()
    this.pendingAiReply = undefined
    this.selection = new Selection()
    this.camera.look(map === 'training' ? cameraStart : mapLayout(map).homes[0])
    if (map === 'training' && scenario !== 'sc2' && aiProfile === 'full' && !seats?.length) this.match.reset(scenario)
    else this.match.reset(scenario, map, rosterMode, playerRace, aiRace, aiProfile, seats)
  }

  /** A GM map or roster change starts a new local match. Carry the same
   * resolved players and rules, including the original per-seat rosters. */
  exerciseSeats(rules: MatchRules | undefined, player = this.playerRace, enemy = this.aiRace,
    profile = this.aiProfile, roster = this.rosterMode): readonly MatchSeatSpec[] | undefined {
    if (!rules) return
    const seats: readonly MatchSeatSpec[] = this.matchSeats ?? [
      {team:0, side:0, slotIndex:1, name:'指挥官', kind:'human', race:player, aiProfile:'none'},
      {team:1, side:1, slotIndex:1, name:'电脑', kind:'ai', race:enemy, aiProfile:profile},
    ]
    return seats.map(s => {
      if (s.team === 0) return {...s, rules, race:player, rosterMode:roster}
      if (s.team === 1) return {...s, rules, race:enemy, aiProfile:profile}
      return {...s, rules}
    })
  }

  selectMap(map: MapId) {
    const seats = map === 'lab' ? undefined : this.exerciseSeats(this.frame?.rules)
    this.reset(this.scenario, map, this.rosterMode, false, this.playerRace, this.aiRace, this.aiProfile, seats)
  }

  launch(
    scenario: Scenario,
    map: MapId,
    mapName = '',
    rosterMode = this.rosterMode,
    playerRace = this.playerRace,
    aiRace = this.aiRace,
    aiProfile = this.aiProfile,
    seats?: readonly MatchSeatSpec[],
  ) {
    this.mapName = map === 'local' ? mapName : ''
    this.reset(scenario, map, rosterMode, true, playerRace, aiRace, aiProfile, seats)
    if (aiProfile === 'none' && !this.frame?.campaign && !mapName && !this.match.isRemote && !seats?.length) {
      this.say('快速训练 · 默认无电脑 AI，按 Enter 输入「显示GM面板」可指派对手')
    }
  }

  leave() {
    this.voices?.silence()
    this.playing = false
    this.mode = this.modal = this.message = ''
    this.ping = undefined
    this.sync()
  }

  setSkinMode(skinMode: SkinMode) {
    this.skinMode = skinMode
  }

  setVoiceLang(lang: VoiceLang) {
    this.voiceLang = lang
    this.voices?.setLanguage?.(lang)
  }

  setHotkeyPreset(preset: HotkeyPreset) {
    this.hotkeyPreset = preset
  }

  cycleSubgroup(reverse = false): boolean {
    if (!this.ready || this.modal) return false
    const next = this.selection.cycleSubgroup(this.frame.entities, reverse)
    if (!next) return false
    this.mode = ''
    this.feedback.play('uiSubselect')
    return true
  }

  private pushAlert(x: number, y: number, tick: number, label: string, kind: 'hurt' | 'event' = 'event') {
    this.alarm = {x, y, tick}
    const head = this.alerts[0]
    if (head && head.kind === kind && Math.hypot(head.x - x, head.y - y) < 135 && tick - head.tick < 4 * HZ) {
      head.x = x
      head.y = y
      head.tick = tick
      head.label = label
      this.alertCursor = 0
      return
    }
    this.alerts.unshift({x, y, tick, label, kind})
    if (this.alerts.length > 5) this.alerts.length = 5
    this.alertCursor = 0
  }

  private jumpToAlert(): void {
    if (this.alerts.length > 0) {
      const idx = this.alertCursor % this.alerts.length
      const item = this.alerts[idx]
      this.alertCursor = (idx + 1) % this.alerts.length
      this.feedback.play('uiMinimap')
      this.camera.look(item)
      this.say(this.alerts.length > 1 ? `事件定位：${item.label}（${idx + 1}/${this.alerts.length}）` : `事件定位：${item.label}`)
      return
    }
    if (this.alarm) {
      this.feedback.play('uiMinimap')
      this.camera.look(this.alarm)
      return
    }
    this.feedback.play('error')
    if (this.scenario === 'sc2') this.say('暂无近期战场事件或交战警报')
  }

  applyRosterMode(rosterMode: RosterMode, scenario: Scenario = 'sc2') {
    this.reset(scenario, this.mapId, rosterMode, false, this.playerRace, this.aiRace)
  }

  applyRaces(playerRace: Sc2Race, aiRace: Sc2Race = this.aiRace, scenario: Scenario = 'sc2') {
    this.reset(scenario, this.mapId, this.rosterMode, false, playerRace, aiRace)
  }

  private rememberTutorial(): void {
    if (this.tutorialDismissed) return
    this.tutorialDismissed = true
    this.onTutorialDismissed?.()
  }

  private startTutorial(collapsed = false): void {
    this.tutorial = new BattleTutorial(this.frame, this.scenario, this.playerRace, () => this.rememberTutorial(), collapsed)
  }

  accept(frame: Frame) {
    const previous = this.frame
    this.frame = frame
    if (frame.rosterMode) this.rosterMode = frame.rosterMode
    const selfTeam = viewerTeamOf(frame)
    this.selection.ownerTeam = selfTeam
    if (frame.tick === 0 || (previous && frame.tick < previous.tick)) this.ambush = new AmbushAlerts()
    this.ambush.accept(frame)
    const counts: Partial<Record<Kind, number>> = {}
    for (const e of frame.entities) {
      if (e.team === selfTeam && e.hp > 0 && e.started !== false) counts[e.kind] = (counts[e.kind] ?? 0) + 1
    }
    for (const [k, n] of Object.entries(counts) as [Kind, number][]) {
      if (n > (this.peaks[k] ?? 0)) this.peaks[k] = n
    }
    if (!frame.tick) {
      if (this.scenario === 'sc2') {
        const bats = this.allies.filter(e => e.kind === 'firebat' || e.kind === 'sc2_firebat')
        const fallback = this.allies.filter(
          e => isFactionBase(e.kind),
        )
        const ugcStarter = !bats.length && !fallback.length && frame.campaign
          ? this.allies.filter(e => !e.unselectable && !D[e.kind].building)
          : []
        const openingUnits = bats.length
          ? bats
          : fallback.length
            ? fallback
            : (frame.campaign?.missionId.startsWith('wc3_ugc:') && ugcStarter.length > 1 ? [ugcStarter[0]] : ugcStarter)
        this.choose(openingUnits)
        if (this.opening && (frame.viewerTeam !== undefined || openingUnits[0])) {
          const home = openingUnits[0] ?? this.allies[0]
          if (home) this.camera.look(home)
        }
      } else {
        this.choose(this.allies.filter(e => e.kind === (this.scenario === 'training' ? 'firebat' : 'hq')))
      }
    } else if (frame.campaign?.missionId.startsWith('wc3_ugc:') && previous) {
      // Auto-select & focus any newly acquired controllable hero (whether spawned fresh or transferred from Neutral Passive)!
      const prevOwnHeroIds = new Set(
        previous.entities.filter(e => e.team === this.viewerTeam && e.hero && !e.unselectable).map(e => e.id),
      )
      const newOwnHero = this.allies.find(e => e.hero && !e.unselectable && !prevOwnHeroIds.has(e.id))
      if (newOwnHero) {
        this.choose([newOwnHero])
        this.camera.look(newOwnHero)
      }
    } else if (this.opening && this.match.isRemote) {
      const home = this.allies.find(
        e => isFactionBase(e.kind) || e.kind === 'hq',
      ) ?? this.allies[0]
      if (home) this.camera.look(home)
      if (!this.playing && frame.winner === null) this.start(false)
    } else if (this.selectDrop && previous) {
      const deployed = this.allies.filter(
        e => (this.selectDrop !== 'default' ? e.kind === this.selectDrop :
          e.kind === 'marine' || e.kind === 'sc2_marine' ||
          e.kind === 'sc2_zergling' || e.kind === 'sc2_zealot'
        ) && !previous.entities.some(p => p.id === e.id),
      )
      if (deployed.length) this.choose(deployed)
      if (deployed.length || frame.note) this.selectDrop = false
    }
    // Auto-select player's combat squad when a campaign cutscene returns control to the player
    if (previous?.campaign?.cinematic && frame.campaign && !frame.campaign.cinematic) {
      const squad = this.allies.filter(e => !e.unselectable && !D[e.kind].building && e.kind !== 'sc2_camp_special_ops_dropship')
      if (squad.length) {
        this.selection.choose(squad, frame.entities, false)
        const lead = squad.find(e => e.hero) ?? squad[0]
        if (lead) this.camera.look(lead)
      }
    }
    // The opening selection is automatic and must not solve the first lesson.
    if (this.opening) {
      if (!this.tutorialDismissed && !frame.rules && !frame.campaign && !this.match.isRemote) this.startTutorial(this.tutorialStartCollapsed)
    } else if (!frame.campaign && !this.match.isRemote) this.tutorial?.accept(frame)
    this.opening = false
    if (!frame.tick && this.autoStart && frame.winner === null) this.start(false)
    this.voices?.accept(frame, this.running && !this.muted)
    this.selection.prune(frame.entities)
    if (!this.chosen.length || (this.mode === 'heal' && !this.chosen.some(e => e.kind === 'medic'))) this.mode = ''
    if (this.bagTarget) {
      const {owner,slot,item}=this.bagTarget
      if (this.mode === 'bag:carry:'+slot || this.mode === 'ability:hero:use:'+slot+':'+item) {
        const lead = this.bagOwner()
        if (lead?.id !== owner || lead.heroView?.bag?.slots[slot]?.id !== item) this.mode=''
      } else this.bagTarget=undefined
    }
    if (this.mode === 'ability:ghost_deploy' && !this.chosen.some(e => e.ghostKit && !e.ghost)) this.mode = ''
    if (frame.note) {
      this.say(frame.note)
      if (frame.note.startsWith('Cheat Enabled')) this.feedback.play('uiAction')
      else if (frame.note.startsWith('Cheat Disabled')) this.feedback.play('uiClose')
      else {
        this.feedback.play('error')
        this.notifyErrorAdvisor(frame.note)
      }
    }
    const prevUps = new Set(previous?.upgrades ?? [])
    const newlyCompletedUp = this.scenario === 'sc2' && frame.tick > 0
      ? (frame.upgrades ?? []).find(u => !prevUps.has(u))
      : undefined

    for (const f of frame.fx) {
      if (f.type === 'hurt' && f.team === selfTeam) {
        const announce = frame.tick - this.lastHurtAlarmTick > 6 * HZ
        const hitBase = frame.entities.some(
          e => e.team === selfTeam && e.hp > 0 && D[e.kind]?.building && Math.hypot(e.x - f.x, e.y - f.y) <= D[e.kind].r + 28,
        )
        const hitWorker = !hitBase && frame.entities.some(
          e => e.team === selfTeam && e.hp > 0 && isSc2WorkerKind(e.kind) && Math.hypot(e.x - f.x, e.y - f.y) <= 36,
        )
        const alertTitle = hitBase ? '基地遭到攻击' : hitWorker ? '矿区工人遇袭' : '前线遇袭'
        this.pushAlert(f.x, f.y, frame.tick, alertTitle, 'hurt')
        if (announce) {
          this.lastHurtAlarmTick = frame.tick
          this.say(this.scenario === 'sc2' ? `${alertTitle} · 按 空格 跳转` : '前线遇袭 · 按 J 跳转')
          if(!isWc3Race(this.playerRace))this.feedback.play('alarm')
          if (this.scenario === 'sc2' && !this.muted) {
            this.feedback.advisor?.(
              this.playerRace,
              this.voiceLang,
              hitBase ? 'base_attack' : hitWorker ? 'economy_attack' : 'forces_attack',
            )
          }
        }
        continue
      }
      if (this.scenario !== 'sc2' || frame.tick <= 0 || f.team !== selfTeam || f.type !== 'ready') continue

      if (f.style === 'wc_build_end' || f.style === 'terran_build_end' || f.style === 'zerg_build_end' || f.style === 'protoss_build_end') {
        const bldg = frame.entities.find(e => e.team === selfTeam && D[e.kind]?.building && Math.hypot(e.x - f.x, e.y - f.y) < 14)
        this.pushAlert(f.x, f.y, frame.tick, (bldg ? D[bldg.kind].name : '建筑') + '建造完成')
        if (!this.muted && bldg && (bldg.kind === 'sc2_tech_lab' || bldg.kind === 'sc2_reactor')) {
          this.feedback.advisor?.(this.playerRace, this.voiceLang, 'special_done')
        }
      } else if (f.style==='wc_upgrade'){
        const b=frame.entities.find(e=>e.team===selfTeam && D[e.kind]?.building && Math.hypot(e.x-f.x,e.y-f.y)<14)
        this.pushAlert(f.x,f.y,frame.tick,(b?D[b.kind].name:'建筑')+'升级完成')
      } else if (f.readyUnitId !== undefined) {
        const unit = frame.entities.find(e => e.id === f.readyUnitId)
        if (
          unit && !isSc2WorkerKind(unit.kind) &&
          unit.kind !== 'sc2_larva' && unit.kind !== 'sc2_egg' && unit.kind !== 'sc2_mule' &&
          unit.kind !== 'sc2_broodling' && unit.kind !== 'sc2_locust' &&
          unit.kind !== 'sc2_interceptor' && unit.kind !== 'sc2_auto_turret'
        ) {
          const name = unit.podOpen != null ? MISSILE_PODS.name : unit.anvil ? ANVIL.name : D[unit.kind].name
          this.pushAlert(unit.x, unit.y, frame.tick, name + '已就绪')
        }
      } else if (f.style === 'gas_depleted') {
        this.pushAlert(f.x, f.y, frame.tick, '高能瓦斯泉已枯竭')
        this.say('高能瓦斯泉已枯竭 · 按 空格 查看')
        if (!this.muted) this.feedback.advisor?.(this.playerRace, this.voiceLang, 'gas_depleted')
      } else if (f.style === 'mineral_depleted') {
        this.pushAlert(f.tx ?? f.x, f.ty ?? f.y, frame.tick, '晶矿簇已采空')
        this.say('一处晶矿簇已采空 · 按 空格 查看')
        if (!this.muted) this.feedback.advisor?.(this.playerRace, this.voiceLang, 'minerals_depleted')
      } else if (!f.style && f.readyUnitId === undefined) {
        const bldg = frame.entities.find(e => e.team === selfTeam && D[e.kind]?.building && Math.hypot(e.x - f.x, e.y - f.y) < 14)
        if (newlyCompletedUp) {
          const upName = SC2_UPGRADES[newlyCompletedUp]?.name ?? '科技升级'
          this.pushAlert(f.x, f.y, frame.tick, upName + '研发完成')
          this.say(upName + '研发完成 · 按 空格 查看')
          if (!this.muted) {
            const isWeaponOrArmor = /_(?:weapons|armor|plating|carapace|melee|missile|flyer|shields)_\d$/.test(newlyCompletedUp) ||
              newlyCompletedUp === 'building_armor'
            this.feedback.advisor?.(this.playerRace, this.voiceLang, isWeaponOrArmor ? 'upgrade_done' : 'research_done')
          }
        } else if (bldg) {
          this.pushAlert(f.x, f.y, frame.tick, D[bldg.kind].name + '升级完成')
          if (!this.muted) {
            const specialMorph =
              bldg.kind === 'sc2_warpgate' || bldg.kind === 'sc2_lair' ||
              bldg.kind === 'sc2_hive' || bldg.kind === 'sc2_greater_spire'
            this.feedback.advisor?.(this.playerRace, this.voiceLang, specialMorph ? 'special_done' : 'upgrade_done')
          }
        }
      }
    }
    if (frame.winner !== null && !this.ended) {
      this.ended = true
      this.show('end')
      this.feedback.play(didViewerWin(frame) ? 'win' : 'loss')
    }
  }

  advance(dt: number) {
    this.clockSec += dt
    if ((this.remaining -= dt) <= 0) this.message = ''
    if (this.ping && (this.ping.age += dt) > .65) this.ping = undefined
    if (this.pingWindowAges.length > 0) {
      let write = 0
      for (let i = 0; i < this.pingWindowAges.length; i++) {
        const age = this.pingWindowAges[i] + dt
        if (age < 4.0) this.pingWindowAges[write++] = age
      }
      this.pingWindowAges.length = write
    }
    if (this.activeTacticalPings.length > 0) {
      let write = 0
      for (let i = 0; i < this.activeTacticalPings.length; i++) {
        const item = this.activeTacticalPings[i]
        const nextAge = item.ageSec + dt
        if (nextAge < 5.5) {
          item.ageSec = nextAge
          this.activeTacticalPings[write++] = item
        }
      }
      this.activeTacticalPings.length = write
    }
    if (this.pendingAiReply) {
      this.pendingAiReply.remainingSec -= dt
      if (this.pendingAiReply.remainingSec <= 0) {
        const {plan} = this.pendingAiReply
        this.pendingAiReply = undefined
        if (this.ready && this.frame.winner === null && !this.mutedTeams.has(plan.senderTeam)) {
          this.appendChatEntry({
            id: --this.localChatSeq,
            sender: plan.sender,
            senderTeam: plan.senderTeam,
            side: plan.side,
            color: plan.color,
            scope: plan.scope,
            ...(plan.targetTeam !== undefined ? {targetTeam: plan.targetTeam} : {}),
            ...(plan.targetName ? {targetName: plan.targetName} : {}),
            matchTick: this.frame.tick,
            text: plan.text,
            time: Math.round(this.clockSec * 1000),
          })
          this.feedback.play('uiChat')
        }
      }
    }
  }

  private controlsCacheKey = ''
  private controlsCacheEntities?: Entity[]
  private controlsCacheUpgrades?: readonly string[]
  private controlsCacheCheats?: unknown
  private controlsCacheValue: ReturnType<typeof controls> = []

  private activeControls() {
    const entities = this.frame?.entities ?? []
    const upgrades = this.frame?.upgrades ?? []
    const cheats = this.frame?.cheats
    const enabledTech = this.frame?.campaign?.enabledTech
    const techSig = enabledTech?.length ? enabledTech.join(',') : ''
    const key = `${this.selection.revision}|${this.scenario}|${this.frame?.rules}|${this.rosterMode}|${this.mode}|${this.hotkeyPreset}|${techSig}|${this.viewerTeam}`
    if (
      this.controlsCacheEntities === entities &&
      this.controlsCacheUpgrades === upgrades &&
      this.controlsCacheCheats === cheats &&
      this.controlsCacheKey === key
    ) {
      return this.controlsCacheValue
    }
    this.controlsCacheEntities = entities
    this.controlsCacheUpgrades = upgrades
    this.controlsCacheCheats = cheats
    this.controlsCacheKey = key
    this.controlsCacheValue = controls(
      this.chosen,
      this.scenario,
      this.rosterMode,
      this.mode,
      entities,
      upgrades,
      this.hotkeyPreset,
      this.selection.activeSubgroup(entities),
      cheats,
      enabledTech,
      this.viewerTeam,
      this.frame?.rules,
    )
    return this.controlsCacheValue
  }

  view(cursor: Pos | null): HudView {
    const selection = this.chosen
    const activeSubgroup = this.selection.activeSubgroup(this.frame.entities)
    const subgroupCount = this.selection.subgroupKinds(this.frame.entities).length
    return {
      frame: this.frame,
      isRemote: this.isRemote,
      selection,
      groups: this.selection.groups,
      groupSubgroups: this.selection.groupSubgroups,
      actions: this.activeControls(),
      commandCard: {columns:commandColumns(this.frame.rules),passiveSlots:passivePositions(selection[0],this.frame.rules)},
      scenario: this.scenario,
      rosterMode: this.rosterMode,
      playerRace: this.playerRace,
      aiRace: this.aiRace,
      aiProfile: this.aiProfile,
      skinMode: this.skinMode,
      voiceLang: this.voiceLang,
      ...(this.hotkeyPreset ? {hotkeyPreset: this.hotkeyPreset} : {}),
      ...(activeSubgroup ? {activeSubgroup, subgroupCount} : {}),
      alarm: this.alarm,
      ambush: this.ambush.visible,
      tutorial: this.tutorial?.view,
      modal: this.modal,
      playing: this.playing,
      muted: this.muted,
      mode: this.mode,
      message: this.message,
      speed: this.speed,
      view: this.camera.bounds(),
      cursor,
      peaks: {...this.peaks},
      selectSeq: this.selectSeq,
      chatEntries: this.chatEntries,
      tacticalPings: this.activeTacticalPings,
      mutedTeams: this.mutedTeams,
      ...(this.surrendered ? {surrendered: true} : {}),
      ...(this.mapName ? {mapName: this.mapName} : {}),
      ...(this.mapId !== 'training' ? {map: this.mapId} : {}),
    }
  }

  notify(text: string): void { this.say(text) }

  private appendChatEntry(entry: RoomChatEntry): void {
    this.chatEntries = this.chatEntries.length >= 120
      ? [...this.chatEntries.slice(-119), entry]
      : [...this.chatEntries, entry]
  }

  private resolveTargetSeatLabel(targetTeam?: number): string | undefined {
    if (targetTeam === undefined || !this.frame) return undefined
    const found = this.frame.players?.find(p => p.team === targetTeam)
    if (found) return found.name
    if (!this.isRemote && targetTeam !== this.viewerTeam) return '电脑 AI'
    return `席位 ${targetTeam + 1}`
  }

  sendChat(rawText: string, scope: ChatChannelScope = 'all', targetTeam?: number): void {
    const trimmed = typeof rawText === 'string' ? rawText.replace(/[\r\n]/g, ' ').trim().slice(0, 200) : ''
    if (!trimmed || !this.ready) return

    const lower = trimmed.toLowerCase()
    if (lower === '/clear' || lower === '/cls' || lower === '清空聊天') {
      this.chatEntries = []
      this.feedback.play('uiClose')
      this.say('已清空本局消息记录')
      return
    }
    if (lower === '/log' || lower === '/f11' || lower === '消息记录') {
      this.show('chat-log')
      return
    }

    const compact = trimmed.replace(/\s+/g, '').toLowerCase()
    if (compact === '显示gm面板' || compact === '隐藏gm面板' || compact === '重看新手引导') {
      this.debugCheat(trimmed)
      return
    }

    const slashStripped = trimmed.startsWith('/') ? trimmed.slice(1).trim() : trimmed
    if (!this.isRemote) {
      if (isRecognizedCheatOrGmCommand(slashStripped)) {
        this.debugCheat(slashStripped)
        return
      }
      if (this.frame.campaign?.missionId.startsWith('wc3_ugc:')) {
        this.match.debugCheat?.(trimmed)
      } else if (trimmed.startsWith('/')) {
        this.feedback.play('error')
        this.say('未知局内指令：' + trimmed.slice(0, 28))
        return
      }
      const selfTeam = this.viewerTeam
      const selfSide = this.frame.viewerSide ?? sideOfTeam(selfTeam)
      const selfPlayer = this.frame.players?.find(p => p.team === selfTeam)
      const senderName = selfPlayer?.name || '指挥官'
      const senderColor = selfPlayer?.color || colorForTeam(selfTeam)
      const effectiveScope: ChatChannelScope =
        scope === 'whisper' && targetTeam !== undefined ? 'whisper' : scope === 'allies' ? 'allies' : 'all'
      const targetName = effectiveScope === 'whisper' ? this.resolveTargetSeatLabel(targetTeam) : undefined
      this.appendChatEntry({
        id: --this.localChatSeq,
        sender: senderName,
        senderTeam: selfTeam,
        side: selfSide,
        color: senderColor,
        scope: effectiveScope,
        ...(effectiveScope === 'whisper' && targetTeam !== undefined ? {targetTeam} : {}),
        ...(targetName ? {targetName} : {}),
        matchTick: this.frame.tick,
        text: trimmed,
        time: Math.round(this.clockSec * 1000),
      })
      this.feedback.play('uiChat')

      const planned = planSinglePlayerAiReply({
        text: trimmed,
        scope: effectiveScope,
        targetTeam,
        frame: this.frame,
        scenario: this.scenario,
        aiRace: this.aiRace,
        aiProfile: this.aiProfile,
        seed: this.frame.tick + Math.abs(this.localChatSeq) * 7,
        nowSec: this.clockSec,
        cooldowns: this.aiReplyCooldowns,
      })
      if (planned) {
        this.aiReplyCooldowns.set(planned.category, this.clockSec)
        this.pendingAiReply = {remainingSec: planned.delaySec, plan: planned}
      }
      return
    }

    // Multiplayer: block single-player simulation cheats locally so players never leak cheat strings to opponents.
    if (parseStarCraftCheat(slashStripped) || parseGmTechCommand(slashStripped)) {
      this.appendChatEntry({
        id: --this.localChatSeq,
        sender: '系统',
        text: '联机对战模式下禁用单机秘籍指令',
        matchTick: this.frame.tick,
        time: Math.round(this.clockSec * 1000),
        system: true,
      })
      this.feedback.play('error')
      return
    }

    this.onSendRemoteChat?.(trimmed, scope, targetTeam, this.frame.tick)
  }

  receiveRemoteChat(entry: RoomChatEntry): void {
    if (!this.ready) return
    if (!entry.system && entry.senderTeam !== undefined && this.mutedTeams.has(entry.senderTeam)) {
      return
    }
    if (entry.id > 0 && this.chatEntries.some(e => e.id === entry.id)) return
    this.appendChatEntry({
      ...entry,
      matchTick: entry.matchTick ?? this.frame.tick,
    })
    if (!this.muted) this.feedback.play('uiChat')
  }

  private ingestTacticalPing(raw: Omit<BattleTacticalPing, 'createdAtMs'>): void {
    if (!this.ready) return
    if (this.mutedTeams.has(raw.senderTeam)) return
    const matchTick = raw.matchTick ?? this.frame.tick
    const pingItem: BattleTacticalPing & {ageSec: number} = {
      ...raw,
      matchTick,
      createdAtMs: Math.round(this.clockSec * 1000),
      ageSec: 0,
    }
    this.activeTacticalPings = [...this.activeTacticalPings.slice(-7), pingItem]
    const actionText = raw.label || (
      raw.kind === 'attack' ? '请求进攻目标' : raw.kind === 'defend' ? '请求协防此处' : '发出战术信号'
    )
    this.pushAlert(raw.x, raw.y, matchTick, `${raw.sender}：${actionText}`, 'event')
    this.appendChatEntry({
      id: --this.localChatSeq,
      sender: raw.sender,
      senderTeam: raw.senderTeam,
      ...(raw.senderPlayerId ? {senderPlayerId: raw.senderPlayerId} : {}),
      side: raw.side,
      color: raw.color,
      scope: 'allies',
      matchTick,
      ping: {x: raw.x, y: raw.y, kind: raw.kind},
      text: `${actionText}（按 空格 定位）`,
      time: Math.round(this.clockSec * 1000),
    })
    this.feedback.play('tacticalPing', this.panFor(raw))
  }

  receiveRemotePing(ping: Omit<BattleTacticalPing, 'createdAtMs'>): void {
    this.ingestTacticalPing(ping)
  }

  sendTacticalPing(pos: Pos, requestedKind?: TacticalPingKind, hit?: Entity): void {
    if (!this.ready || this.modal || this.frame.winner !== null) return
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return
    if (this.pingWindowAges.length >= 4) {
      this.feedback.play('error')
      this.say('战术信号发送过于频繁，请稍候')
      return
    }
    this.pingWindowAges.push(0)

    let kind: TacticalPingKind = requestedKind ?? 'alert'
    let label = kind === 'attack' ? '请求进攻此处' : kind === 'defend' ? '请求协防此处' : '发出战术信号'
    if (hit && hit.team !== NEUTRAL_TEAM && hit.hp > 0) {
      const unitLabel = D[hit.kind]?.name ?? '目标'
      if (isEnemyOfViewer(hit.team, this.frame)) {
        kind = 'attack'
        label = `请求集火：${unitLabel}`
      } else {
        kind = requestedKind === 'attack' ? 'attack' : 'defend'
        label = `${kind === 'attack' ? '标记友军：' : '请求协防：'}${unitLabel}`
      }
    }

    if (this.isRemote) {
      this.onSendRemotePing?.({
        x: Math.round(pos.x),
        y: Math.round(pos.y),
        kind,
        label,
        matchTick: this.frame.tick,
      })
      return
    }

    const selfTeam = this.viewerTeam
    const selfSide = this.frame.viewerSide ?? sideOfTeam(selfTeam)
    const selfPlayer = this.frame.players?.find(p => p.team === selfTeam)
    this.ingestTacticalPing({
      id: ++this.localPingSeq,
      sender: selfPlayer?.name || '指挥官',
      senderTeam: selfTeam,
      side: selfSide,
      color: selfPlayer?.color || colorForTeam(selfTeam),
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      kind,
      label,
      matchTick: this.frame.tick,
    })
  }

  toggleMuteTeam(team: number): void {
    if (!Number.isInteger(team) || team === this.viewerTeam) return
    const next = new Set(this.mutedTeams)
    if (next.has(team)) next.delete(team)
    else next.add(team)
    this.mutedTeams = next
    this.feedback.play('click')
  }

  private say(text: string) { this.message = text; this.remaining = 2.3 }

  private notifyErrorAdvisor(note: string): void {
    if (this.scenario !== 'sc2' || this.muted) return
    let key: string | undefined
    if (note.includes('金币不足') || note.includes('黄金不足') || note.includes('晶矿不足') || note.includes('晶矿或瓦斯不足') || note.includes('需要 150 晶矿') || note.includes('资源不足')) {
      key = 'minerals'
    } else if (note.includes('瓦斯不足') || note.includes('木材不足')) {
      key = 'gas'
    } else if (note.includes('补给不足') || note.includes('人口不足')) {
      key = 'supply'
    } else if (note.includes('能量不足')) {
      key = 'energy'
    } else if (note.includes('瓦斯泉上') || note.includes('空闲高能瓦斯泉') || note.includes('空闲瓦斯泉')) {
      key = 'place_geyser'
    } else if (
      note.includes('菌毯范围内') || note.includes('菌毯上扎根') ||
      note.includes('灵能矩阵内') || note.includes('无法降落') || note.includes('不可降落')
    ) {
      key = 'place_rule'
    } else if (
      note.includes('此处无法放置') || note.includes('无法在异虫菌毯上建造') ||
      note.includes('平坦空地') || note.includes('空间不足')
    ) {
      key = 'build_error'
    }
    if (key) this.feedback.advisor?.(this.playerRace, this.voiceLang, key)
  }
  private sync() { this.match.rate(this.running ? this.speed : 0) }
  private start(announce = true) {
    if (this.playing) return
    this.playing = true
    if (announce) this.feedback.play('start')
    this.sync()
  }
  private show(modal: Modal) {
    if (modal) {
      this.voices?.silence()
      this.feedback.play(modal === 'end' ? 'uiScore' : 'uiPopup')
    } else if (this.modal) {
      this.feedback.play('uiClose')
    }
    this.modal = modal; this.mode = ''; this.sync()
  }
  pause() { if (this.running) this.show('pause') }
  callMercenary(mercId: string) { this.match.callMercenary?.(mercId) }
  choose(es: Entity[], add = false) {
    if (es.length) this.selectSeq++
    this.selection.choose(es, this.frame.entities, add)
    if (!this.opening && !add && es.length === 1 && this.frame.campaign?.missionId.startsWith('wc3_ugc:')) {
      this.match.callMercenary?.('ugc:select:' + es[0].id)
    }
    this.selected(es)
  }
  box(es: Entity[], add: boolean, workers: boolean) {
    if (es.length) this.selectSeq++
    this.selection.box(es, this.frame.entities, add, workers)
    this.selected(es)
  }
  private panFor(point: Pos): number {
    if (typeof this.camera.bounds !== 'function') return 0
    const {x, w} = this.camera.bounds()
    return w > 0 ? Math.max(-1, Math.min(1, (point.x - x) * 2 / w - 1)) : 0
  }
  private selected(es: Entity[]) {
    this.mode = ''
    if (!this.opening && !this.modal && !this.selectDrop && this.tutorial?.view.current && es.length) {
      const picked = new Set(es.map(e => e.id))
      this.tutorial.select(this.chosen.filter(e => picked.has(e.id)))
    }
    if (!this.opening && es.length && !isWc3Kind(es[0].kind)) this.feedback.play('select')
    if (this.opening || this.modal || this.muted) return
    const picked = new Set(es.map(e => e.id))
    const active = this.chosen.filter(e => picked.has(e.id))
    const primary = active[0]
    if (primary) {
      const bldgCue = buildingSelectCue(primary, this.frame.entities, this.viewerTeam)
      if (bldgCue) this.feedback.play(bldgCue, this.panFor(primary))
    }
    this.voices?.input('select', active)
  }

  private matchesQuick(e: Entity, id: string): boolean {
    if (id === 'army' || id === 'army_focus') {
      // Keep the Undead wood line intact. A direct selection or control
      // group can still turn any chopping ghoul into a fighter.
      if (e.kind==='wc3_ugho' && (e.order==='harvest' || e.order==='return_cargo')) return false
      return military(e)
    }
    if (id === 'hq') {
      return e.kind === 'hq' || isFactionBase(e.kind)
    }
    if (id === 'workers' || id === 'idle_worker' || id === 'all_idle_workers') {
      return e.kind === 'worker' || isSc2WorkerKind(e.kind)
    }
    if (id === 'bay') {
      return e.kind === 'bay' || (e.kind.startsWith('wc3_') && !isFactionBase(e.kind) && sc2TrainList(e.kind).length > 0) ||
        e.kind === 'sc2_barracks' || e.kind === 'sc2_factory' || e.kind === 'sc2_starport' ||
        e.kind === 'sc2_larva' ||
        e.kind === 'sc2_gateway' || e.kind === 'sc2_warpgate' || e.kind === 'sc2_robotics_facility' || e.kind === 'sc2_stargate'
    }
    if (id === 'firebat') return e.kind === 'firebat' || e.kind === 'sc2_firebat'
    return e.kind === id
  }

  private quick(id: string) {
    if (id === 'idle_worker' || id === 'all_idle_workers') {
      const workers = this.allies.filter(e => this.matchesQuick(e, 'workers'))
      const idle = workers.filter(e => !e.order || e.order === 'idle')
      if (!idle.length) {
        this.feedback.play('error')
        return this.say('当前没有闲置工人')
      }
      if (id === 'all_idle_workers') {
        this.choose(idle)
        this.feedback.play('uiIdleWorker')
        this.camera.look(idle[0])
        return
      }
      const picked = idle[this.idleWorkerCursor % idle.length]
      this.idleWorkerCursor = (this.idleWorkerCursor + 1) % idle.length
      this.choose([picked])
      this.feedback.play('uiIdleWorker')
      this.camera.look(picked)
      return
    }
    let all = this.allies.filter(e => this.matchesQuick(e, id))
    if (!all.length) {
      this.feedback.play('error')
      return this.say('没有可用单位')
    }
    if (id === 'hq' && this.scenario === 'sc2' && all.length > 1) {
      const curIdx = all.findIndex(b => this.selection.includes(b))
      const picked = curIdx >= 0 ? all[(curIdx + 1) % all.length] : all[this.hqCursor++ % all.length]
      this.choose([picked])
      this.camera.look(picked)
      return
    }
    if (id === 'workers') all = [all.find(e => e.order === 'idle') ?? all.find(e => e.order !== 'build') ?? all[0]]
    const {x, y, w, h} = this.camera.bounds()
    const first = all[0]
    const visible = first.x > x + 55 && first.y > y + 90 && first.x < x + w - 55 && first.y < y + h - 60
    const focus = id === 'army_focus' || this.selection.includes(first) || id === 'hq' || (id !== 'army' && !visible)
    this.choose(all)
    if (id === 'workers') this.feedback.play('uiIdleWorker')
    if (focus) this.camera.look(all[0])
  }

  group(key: string, save: GroupAction, double = false) {
    if (save === true || save === 'save') {
      this.selection.save(key, this.frame.entities)
      this.tutorial?.save(key, this.chosen)
      this.feedback.play('uiGroup')
      return this.say('编队 ' + key + ' 已保存')
    }
    if (save === 'append') {
      if (!this.chosen.some(e => isOwnedByViewer(e.team, this.frame))) return
      const merged = this.selection.append(key, this.frame.entities)
      if (!merged.length) return
      this.choose(merged)
      this.tutorial?.save(key, merged)
      this.feedback.play('uiGroup')
      return this.say('已增编至编队 ' + key)
    }
    if (save === 'steal') {
      if (!this.chosen.some(e => isOwnedByViewer(e.team, this.frame))) return
      const stolen = this.selection.steal(key, this.frame.entities)
      if (!stolen.length) return
      this.choose(stolen)
      this.tutorial?.save(key, stolen)
      this.feedback.play('uiGroup')
      return this.say('编队 ' + key + ' 已重编')
    }
    const items = this.selection.group(key, this.frame.entities)
    if (!items.length) return
    if (double) this.camera.look(items[0])
    this.choose(items)
    this.selection.restoreGroupSubgroup(key, this.frame.entities)
  }

  debugMarine(team: 0 | 1, kind?: Kind, at?: Pos, count = 1): void {
    if (this.opening || this.modal || this.frame.winner !== null || (team !== 0 && team !== 1)) return
    if (kind !== undefined && !isDeployableUnitKind(kind)) return
    const {x, y, w, h} = this.camera.bounds()
    const offset = team === 1 ? Math.min(128, w * .32, h * .5) : 0
    // A landmark can frame a cliff or a pit. At that exact camera preset,
    // use the clear approach. Free panning restores ordinary centre placement.
    if (!at && this.mapId === 'lab') {
      const site = labSiteAt(x+w/2,y+h/2)
      if (site) at = site.drops[team]
    }
    this.start(false)
    this.mode = ''
    if (team === 0) this.selectDrop = kind ?? 'default'
    this.match.debugMarine?.(team, at ?? {x: x + w / 2 - offset, y: y + h / 2 - offset * .5}, kind, count)
  }

  debugAi(action: AiDebugAction): void {
    if (this.opening || this.modal || this.frame.winner !== null) return
    const profileLabels: Record<AiProfile, string> = {
      none: '无电脑 AI（静态待命）',
      full: '标准对战 AI（运营 + 微操）',
      aggressive: '高压快攻 AI（快攻 + 微操）',
      tactical: '战术微操 AI（仅施法走位）',
      macro: '宏观运营 AI（仅采矿爆兵）',
    }
    const raceLabels = FACTIONS

    if (action.startsWith('assign_ai:')) {
      const parts = action.split(':')
      const race = (parts[1] === 'zerg' || parts[1] === 'protoss' ? parts[1] : 'terran') as Sc2Race
      const profile = (['none', 'full', 'aggressive', 'tactical', 'macro'].includes(parts[2]) ? parts[2] : 'full') as AiProfile
      if (this.frame?.rules && race !== this.aiRace && profile !== 'none') {
        return this.say('请在兵种与配音面板切换阵营并开始新局')
      }
      if (!this.frame?.rules) this.aiRace = race
      this.aiProfile = profile
      if (profile !== 'none') {
        this.start(false)
        this.mode = ''
      }
      this.match.debugAi?.(action)
      this.onPrefsChange?.()
      this.say(profile === 'none'
        ? 'GM：已停用敌方电脑 AI（静态待命）'
        : `GM：已指派「${raceLabels[race]} · ${profileLabels[profile]}」，电脑开始运转`)
      return
    }
    if (action.startsWith('set_profile:')) {
      const profile = (['none', 'full', 'aggressive', 'tactical', 'macro'].includes(action.slice(12)) ? action.slice(12) : 'full') as AiProfile
      this.aiProfile = profile
      if (profile !== 'none') {
        this.start(false)
        this.mode = ''
      }
      this.match.debugAi?.(action)
      this.onPrefsChange?.()
      this.say(profile === 'none'
        ? 'GM：已停用敌方电脑 AI（静态待命）'
        : `GM：已指派「${profileLabels[profile]}」，电脑开始运转`)
      return
    }
    if (action === 'toggle_tactical' || action === 'toggle_macro' || action === 'force_attack' || action === 'force_retreat') {
      this.start(false)
      if (action === 'force_attack' || action === 'force_retreat') this.mode = ''
    }
    this.match.debugAi?.(action)
    if (action === 'fill_energy') this.say('GM：已补满全场单位能量并清零技能冷却')
    else if (action === 'unlock_all_tech') this.say('GM：已为双方解锁全部技能与攻防科技')
    else if (action === 'force_attack') this.say('GM：已触发敌方 AI 全军进攻波次')
    else if (action === 'force_retreat') this.say('GM：已触发敌方 AI 全军战术撤退')
  }

  debugCheat(code: string): void {
    const trimmed = typeof code === 'string' ? code.trim() : ''
    if (!trimmed || this.opening) return
    const local = trimmed.replace(/\s+/g, '').toLowerCase()
    if (local === '显示gm面板' || local === '隐藏gm面板') {
      const show = local === '显示gm面板'
      this.onGmPanel?.(show)
      this.feedback.play(show ? 'uiPopup' : 'uiClose')
      return
    }
    if (local === '重看新手引导') return this.use('tutorial:replay')
    const sceneCmd = parseGmSceneCommand(trimmed)
    if (sceneCmd && this.onSceneCheat) {
      const res = this.onSceneCheat(sceneCmd)
      if (res) {
        this.say(res.note)
        this.feedback.play(res.enabled ? 'uiAction' : 'uiClose')
      }
      return
    }
    this.match.debugCheat?.(trimmed)
  }

  debugDeath(cause: DamageKind, deathType?: DeathType): number[] {
    if (this.opening || this.modal || this.frame.winner !== null) return []
    if (cause !== 'impact' && cause !== 'fire' && cause !== 'explosive') return []
    if (deathType !== undefined && !ALL_DEATH_TYPES.includes(deathType)) return []
    const ids = this.chosen.filter(e => e.team !== 2 && e.hp > 0).map(e => e.id)
    if (!ids.length) return []
    this.start(false)
    this.mode = ''
    this.match.debugDeath(ids, cause, deathType)
    return ids
  }

  private issue(command: Omit<Command, 'ids'>, actors = this.chosen) {
    const selfTeam = this.viewerTeam
    const allowUgcTarget = command.action === 'ability' && Boolean(
      command.ability?.startsWith('ugc:pickhero:') ||
      command.ability?.startsWith('ugc:buyitem:') ||
      command.ability?.startsWith('ugc:buyunit:'),
    )
    const units = allowUgcTarget ? actors : actors.filter(e => e.team === selfTeam)
    const ids = units.map(e => e.id)
    if (!ids.length || this.modal || this.frame.winner !== null) return
    this.start()
    this.match.command({...command, ids})
    this.tutorial?.issued(command, units, this.frame)
    if (!this.muted) this.voices?.input(command.action, units, command.target)
    this.mode = ''
  }

  private actionLockReason(id: string): string {
    const f = this.frame
    if (!f || typeof f.money !== 'number') return ''
    const selfTeam = this.viewerTeam
    const primary = f.rules === 'warcraft' ? '黄金不足' : '晶矿不足'
    const secondary = f.rules === 'warcraft' ? '木材不足' : '高能瓦斯不足'
    const owned = new Set<string>(f.entities.filter(e => e.team === selfTeam && (e.build ?? 1) >= 1).map(e => e.kind))
    if (f.rules) owned.add('rule:' + f.rules)
    const ups = new Set(f.upgrades ?? [])
    const freeTech = Boolean(f.cheats?.freeTech)
    const ignoreSupply = Boolean(f.cheats?.ignoreSupply)
    const freeCast = Boolean(f.cheats?.freeCast)

    if (id.startsWith('research:')) {
      const up = SC2_UPGRADES[id.slice(9)]
      if (!up) return ''
      const requirement = missingResearch(up,owned,ups)
      if (!freeTech && requirement) return requirement
      if (up.cost > f.money) return primary
      if (up.gas > (f.gas ?? 0)) return secondary
      return ''
    }

    if (id.startsWith('ability:')) {
      const abId = id.slice(8)
      const ab = SC2_ABILITIES[abId]
      if (!ab) return ''
      if (!freeTech && ab.reqUpgrade && !ups.has(ab.reqUpgrade)) return '需先研发' + (SC2_UPGRADES[ab.reqUpgrade]?.name ?? ab.reqUpgrade)
      if (!freeTech && ab.reqBuilding && !sc2PrereqMet([ab.reqBuilding], owned)) return '需' + D[ab.reqBuilding].name
      const control = this.activeControls().find(item => item.id === id)
      if (!freeCast && control?.cooldownSeconds) return '技能冷却中'
      if (!freeCast && control?.energyShortfall) return '能量不足'
      if (ab.id === 'morph_orbital' && f.money < 150) return primary
      if (ab.id === 'morph_planetary' && (f.money < 150 || (f.gas ?? 0) < 150)) return '资源不足'
      if (ab.id === 'build_tech_lab' && (f.money < 50 || (f.gas ?? 0) < 25)) return '资源不足'
      if (ab.id === 'build_reactor' && (f.money < 50 || (f.gas ?? 0) < 50)) return '资源不足'
      return ''
    }

    if (id.startsWith('train:')) {
      const kind = id.slice(6) as Kind
      const d = D[kind]
      if (!d) return ''
      if (!freeTech && kind === 'ranger' && !owned.has('relay')) return '需供能塔'
      if (isSc2Kind(kind)) {
        const spec = SC2_TERRAN_STATS[kind]
        if (!freeTech && !sc2PrereqMet(spec.prereq, owned)) return '缺少前置建筑'
        if (!freeTech && spec.needsTechLab) {
          const hasTl = this.chosen.some(b => {
            if (b.addonId === undefined) return false
            const ad = f.entities.find(x => x.id === b.addonId)
            return ad?.kind === 'sc2_tech_lab' && (ad.build ?? 1) >= 1
          })
          if (!hasTl) return '需加挂科技实验室'
        }
        if (!ignoreSupply && typeof f.pop === 'number' && typeof f.cap === 'number' && d.pop > 0 && f.pop + trainingFood(kind) > f.cap) return f.rules === 'warcraft' ? '食物不足' : '补给不足'
        const building = this.chosen[0]
        if (building?.unavailableHeroes?.includes(kind)) return '英雄已招募或需升级主基地'
        if (building?.firstHeroFree && f.rules === 'warcraft') return ''
        if (trainingCost(kind,f.rules) > f.money) return primary
        if (trainingGas(kind,f.rules) > (f.gas ?? 0)) return secondary
        return ''
      }
      if (trainingGas(kind,f.rules) > (f.gas ?? 0)) return secondary
      if (!ignoreSupply && typeof f.pop === 'number' && typeof f.cap === 'number' && d.pop > 0 && f.pop + d.pop > f.cap) return '人口不足'
      if (trainingCost(kind,f.rules) > f.money) return f.gas !== undefined ? primary : '辉晶不足'
    }
    return ''
  }

  // Selection.current puts the active subgroup first, just as the HUD does.
  // A bag action belongs only to its visible owner, never to a second
  // selected carrier which happens to hold an item of the same kind.
  private bagOwner() {
    const lead=this.chosen[0]
    return this.frame.rules==='warcraft' && lead?.team===this.viewerTeam && lead.heroView?.bag ? lead : undefined
  }

  abilityCaster(id:string,append=false) {
    if (/^hero:(?:use|give|drop|sell):/.test(id)) {
      const lead=this.bagOwner()
      return lead?.heroView?.actions.some(a=>a.id===id) ? lead : undefined
    }
    const group=this.selection.activeSubgroup(this.frame.entities)
    if (id.startsWith('hero:passive:')) {
      const skill=id.slice('hero:passive:'.length)
      return this.chosen.find(e=>(!group || e.kind===group) && e.heroView?.passives?.some(p=>p.id===skill))
    }
    // The direct battle-stations button belongs to the active subgroup.
    if (id==='hero:cast:Abtl') return this.chosen.find(e=>!group || e.kind===group)
    const suitable=this.chosen.filter(e=>(!group || e.kind===group) && e.heroView?.actions.some(a=>a.id===id))
    const available=suitable.filter(e=>e.heroView?.actions.some(a=>a.id===id && !a.disabled))
    // A second manual spell should use an idle member of the active subgroup
    // before interrupting another caster. Shift preserves the original queue.
    if (!append && id.startsWith('hero:cast:')) {
      const idle=available.find(e=>!e.castWindup && !e.spell?.startsWith('Channel:'))
      if (idle) return idle
    }
    return available[0] ?? suitable[0]
  }

  private toggleAutocast(id:string) {
    const control = this.activeControls().find(a => a.id === id)
    const ability = control?.autocastCommand
    if (control?.autocast === undefined || !ability) return
    const group = this.selection.activeSubgroup(this.frame.entities)
    const chosen = this.chosen.filter(e => !group || e.kind === group)
    let casters = chosen
    if (ability.startsWith('sc2:auto:')) {
      const key = ability.slice('sc2:auto:'.length)
      if (!isSc2AutocastId(key)) return
      const hasCharge = this.frame.upgrades?.includes('charge') ?? false
      casters = chosen.filter(e => supportsSc2Autocast(e,key,hasCharge))
    } else if (ability.startsWith('hero:auto:')) {
      casters = chosen.filter(e => e.heroView?.actions.some(a => a.id === ability))
    }
    const enabled = !control.autocast
    this.feedback.play('uiAction')
    this.issue({action:'ability',ability,autocast:enabled},casters)
  }

  use(id: string, append = false) {
    // Repeating the same hotkey between waypoints must not toggle off an
    // already armed Shift cursor. Other command cards retain their modes.
    if (append && id===this.queuedTarget && this.mode===id) return
    this.queuedTarget=''
    if (id.startsWith('autocast:')) return this.toggleAutocast(id.slice('autocast:'.length))
    if (id.startsWith('cheat:')) {
      this.debugCheat(id.slice(6))
      return
    }
    if (id.startsWith('chat-send:')) {
      const rest = id.slice(10)
      const c1 = rest.indexOf(':')
      const c2 = c1 >= 0 ? rest.indexOf(':', c1 + 1) : -1
      if (c1 > 0 && c2 >= c1 + 1) {
        const rawScope = rest.slice(0, c1)
        const scope: ChatChannelScope = rawScope === 'allies' || rawScope === 'whisper' ? rawScope : 'all'
        const teamStr = rest.slice(c1 + 1, c2)
        const parsedTeam = teamStr !== '' ? Number(teamStr) : undefined
        const text = rest.slice(c2 + 1)
        this.sendChat(text, scope, Number.isFinite(parsedTeam) ? parsedTeam : undefined)
      }
      return
    }
    if (id === 'chat-log') {
      return this.show(this.modal === 'chat-log' ? '' : 'chat-log')
    }
    if (id === 'tactical_ping') {
      if (this.modal || this.frame.winner !== null) return
      this.mode = this.mode === 'tactical_ping' ? '' : 'tactical_ping'
      this.feedback.play(this.mode ? 'uiAction' : 'uiClose')
      return
    }
    if (id.startsWith('hud-toast:')) {
      this.say(id.slice(10))
      return
    }
    if (id.startsWith('chat-ping:')) {
      const rest = id.slice(10)
      const sep = rest.indexOf(':')
      if (sep > 0) {
        const rawKind = rest.slice(0, sep)
        const kind: TacticalPingKind = rawKind === 'attack' || rawKind === 'defend' ? rawKind : 'alert'
        const [xs, ys] = rest.slice(sep + 1).split(',')
        const x = Number(xs), y = Number(ys)
        if (Number.isFinite(x) && Number.isFinite(y)) {
          this.sendTacticalPing({x, y}, kind)
        }
      }
      return
    }
    if (id.startsWith('chat-mute:')) {
      this.toggleMuteTeam(Number(id.slice(10)))
      return
    }
    if (id.startsWith('chat-jump:')) {
      const [xs, ys] = id.slice(10).split(',')
      const x = Number(xs), y = Number(ys)
      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (this.modal === 'chat-log') this.show('')
        this.feedback.play('uiMinimap')
        this.camera.look({x, y})
      }
      return
    }
    if (id === 'hotkey:grid' || id === 'hotkey:standard') {
      const nextPreset: HotkeyPreset = id === 'hotkey:standard' ? 'standard' : 'grid'
      if (this.hotkeyPreset !== nextPreset) {
        this.hotkeyPreset = nextPreset
        this.mode = ''
        this.onPrefsChange?.()
      }
      this.feedback.play('click')
      this.say(nextPreset === 'grid' ? '已切换至方案 A：左手分区热键' : '已切换至方案 B：星际 II 标准热键')
      return
    }
    if (id === 'voice-lang') {
      this.setVoiceLang(this.voiceLang === 'zh' ? 'en' : 'zh')
      this.onPrefsChange?.()
      this.feedback.play('click')
      return
    }
    if (id === 'mute') {
      this.muted = !this.muted
      if (this.muted) this.voices?.silence()
      this.feedback.mute(this.muted)
      if (!this.muted) this.feedback.play('click')
      this.onPrefsChange?.()
      return
    }
    if (id === 'skip-cinematic') {
      this.match.skipCinematic?.()
      return
    }
    if (id === 'restart') {
      if (this.isRemote) return
      this.feedback.play('uiNav')
      return this.reset(this.scenario, this.mapId, this.rosterMode, this.autoStart,
        this.playerRace, this.aiRace, this.aiProfile, this.matchSeats)
    }
    if (id === 'scenario') {
      this.feedback.play('uiNav')
      const next: Scenario = this.scenario === 'training' ? 'classic' : this.scenario === 'classic' ? 'sc2' : 'training'
      return this.reset(next)
    }
    if (id === 'surrender') {
      if (this.frame?.winner !== null) return
      this.feedback.play('uiClose')
      this.surrendered = true
      this.modal = ''
      this.mode = ''
      this.voices?.silence()
      this.match.surrender?.()
      return
    }
    if (id === 'score') {
      if (this.frame?.winner !== null) this.show('end')
      return
    }
    if (this.modal === 'end') {
      if (id === 'close') this.show('')
      return
    }
    if (this.frame?.winner !== null) {
      if (id === 'chat-log') return this.show('chat-log')
      if (id === 'pause' || id === 'help' || id === 'battle-menu') return this.show('end')
      if (id === 'enemy') { this.feedback.play('uiMinimap'); return this.camera.look(mapLayout(this.mapId).homes[1]) }
      if (id === 'alarm' || id === 'space_jump') {
        this.jumpToAlert()
        return
      }
      if (id === 'hq') return this.quick('hq')
      return
    }
    if (id === 'help') return this.show(this.modal === 'help' ? '' : 'help')
    if (id === 'close') return this.show('')
    // The battle menu may also be opened before the first order. Quick
    // pause uses the same input and clock interlock without a settings panel.
    if (id === 'battle-menu') return this.show('pause')
    if (id === 'freeze') {
      if (this.modal === 'freeze') this.show('')
      else if (this.running) this.show('freeze')
      return
    }
    if (id === 'pause') return this.modal ? this.show('') : !this.playing ? this.start() : this.show('pause')
    if (this.modal) return
    if (id === 'tutorial:toggle') return this.tutorial?.toggle()
    if (id === 'tutorial:skip') {
      if (this.tutorial?.view.current) this.rememberTutorial()
      this.tutorial = undefined
      return
    }
    if (id === 'tutorial:replay') {
      this.startTutorial()
      return
    }
    if (id === 'start') return this.start()
    if (id === 'enemy') { this.feedback.play('uiMinimap'); return this.camera.look(mapLayout(this.mapId).homes[1]) }
    if (id === 'alarm' || id === 'space_jump') {
      this.jumpToAlert()
      return
    }
    if (id.startsWith('stack-focus:')) {
      const targetKind = id.slice(12) as Kind
      if (this.selection.focusSubgroup(targetKind, this.frame.entities)) {
        this.mode = ''
        this.feedback.play('uiSubselect')
      }
      return
    }
    if (id.startsWith('stack-only:')) {
      const targetKind = id.slice(11) as Kind
      const only = this.chosen.filter(e => e.kind === targetKind)
      if (only.length) {
        this.feedback.play('uiSubselect')
        this.choose(only, false)
      }
      return
    }
    if (id.startsWith('stack-drop:')) {
      const targetKind = id.slice(11) as Kind
      const rest = this.chosen.filter(e => e.kind !== targetKind)
      if (rest.length) {
        this.feedback.play('uiSubselect')
        this.choose(rest, false)
      }
      return
    }
    if (id === 'select_larva') {
      const selfTeam = this.viewerTeam
      const hatches = this.chosen.filter(
        e => e.team === selfTeam && (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive'),
      )
      const nearby = this.allies.filter(
        a => a.kind === 'sc2_larva' && a.hp > 0 &&
          hatches.some(h => Math.hypot(a.x - h.x, a.y - h.y) < 240),
      )
      const larvae = nearby.length ? nearby : this.allies.filter(a => a.kind === 'sc2_larva' && a.hp > 0)
      if (!larvae.length) {
        this.feedback.play('error')
        return this.say('当前主巢暂无可用幼虫')
      }
      this.choose(larvae, false)
      return
    }
    if (quick.includes(id)) return this.quick(id)
    if (id.startsWith('group:')) {
      const key = id.slice(6), first = this.selection.group(key, this.frame.entities)[0]
      return this.group(key, false, first && this.selection.includes(first))
    }
    if (id.startsWith('focus:')) {
      this.feedback.play('uiSubselect')
      const targetId = Number(id.slice(6))
      const found = this.frame.entities.filter(e => e.id === targetId)
      if (found[0] && this.chosen.length === 1 && this.chosen[0].id === targetId) {
        this.camera.look(found[0])
      }
      return this.choose(found)
    }
    if (id === 'send') {
      this.quick('army')
      if (this.chosen.some(military)) {
        this.mode = 'advance'
        this.target(mapLayout(this.mapId).homes[1], false, false)
        this.say('全军向敌方基地推进')
      }
      return
    }
    if (id === 'clear') {
      if (this.mode) { this.mode = ''; this.feedback.play('uiClose') }
      return
    }
    if (id === 'menu:basic' || id === 'menu:advanced' || id === 'menu:skill' || id.startsWith('menu:hero:')) {
      this.mode = this.mode === id || id === 'menu:hero:0' ? '' : id
      this.feedback.play('uiCmd')
      return
    }
    if (id.startsWith('bag:carry:')) {
      const slotIdx = Number(id.slice('bag:carry:'.length))
      const lead = this.bagOwner()
      const bagItem = Number.isInteger(slotIdx) ? lead?.heroView?.bag?.slots[slotIdx] : undefined
      if (!lead || !bagItem) return
      if (this.mode === id) {
        this.mode = ''
        this.feedback.play('uiClose')
        return
      }
      this.mode = id
      this.bagTarget={owner:lead.id,slot:slotIdx,item:bagItem.id}
      this.feedback.play('uiCmd')
      const itemName = lead.heroView?.inventory?.[slotIdx] ?? bagItem.id
      this.say(`已拿起 ${itemName}：左键点地面放下 · 点友军转交 · 点商店出售（右键或 Esc 取消）`)
      return
    }
    if (id === 'stop' || id === 'hold' || id === 'cancel' || id === 'return_cargo' || id === 'halt_build') {
      this.feedback.play(id === 'cancel' ? 'uiClose' : 'uiCmd')
      return this.issue({action: id})
    }
    if (id === 'push' && this.chosen.some(e => e.firebat?.mode === 'push')) {
      this.feedback.play('uiCmd')
      return this.issue({action: 'cease'})
    }
    if (id.startsWith('research:')) {
      const lock = this.actionLockReason(id)
      if (lock) { this.feedback.play('error'); this.say(lock); this.notifyErrorAdvisor(lock) }
      else this.feedback.play('uiAction')
      return this.issue({action: 'research', upgrade: id.slice(9)})
    }
    if (id.startsWith('ability:')) {
      const abilityId = id.slice(8)
      if (this.frame.rules && !SC2_ABILITIES[abilityId]) {
        const control = this.activeControls().find(item => item.id === id)
        const caster = this.abilityCaster(abilityId,append) ?? this.chosen[0]
        const action = caster?.heroView?.actions.find(a=>a.id===abilityId)
        // The six bag slots stay usable when a shop or spell occupies the
        // current command page. Only accept a live, owned item's exact action.
        const item = /^hero:(?:use|give|drop|sell):(\d+):(.+)$/.exec(abilityId)
        const fromBag = item && action && caster === this.bagOwner() &&
          caster.heroView?.bag?.slots[Number(item[1])]?.id === item[2]
        if (!control && !fromBag) return
        const locked = control?.disabledReason || action?.disabled
        if (locked) return this.say(locked)
        if (action && action.targeting !== 'instant') {
          this.mode = this.mode === id ? '' : id
          if (this.mode && item && fromBag) this.bagTarget={owner:caster.id,slot:Number(item[1]),item:item[2]}
          return
        }
        if (this.mode.startsWith('ability:')) this.mode = ''
        if (abilityId.startsWith('hero:learn:') && cardMenu(this.mode) === 'menu:skill' && (caster?.heroView?.points ?? 1) <= 1) {
          this.mode = ''
        }
        const groupOrder = ['battle_stations','burrow_exit','back_to_work','auto_repair','prefer_air'].includes(abilityId)
        if (abilityId === 'hero:cast:Amil') {
          for (const unit of this.chosen) if (unit.kind === caster.kind) this.issue({action:'ability',ability:abilityId},[unit])
          return
        }
        const queueable = abilityId.startsWith('hero:cast:') || abilityId.startsWith('hero:use:')
        return this.issue({action:'ability',ability:abilityId,append:append && queueable},groupOrder ? this.chosen : [caster])
      }
      const spec = SC2_ABILITIES[abilityId]
      if (!spec) return
      if (abilityId === 'ghost_deploy' || abilityId === 'ghost_pack') {
        if (this.rosterMode !== 'custom' || !this.activeControls().some(c => c.id === id)) return
        if (abilityId === 'ghost_pack') {
          this.feedback.play('uiAction')
          return this.issue({action: 'ability', ability: abilityId},
            this.chosen.filter(e => e.ghost && e.ghost.phase !== 'pack'))
        }
      }
      const lock = this.actionLockReason(id)
      if (spec.targeting === 'instant') {
        if (lock) { this.feedback.play('error'); this.say(lock); this.notifyErrorAdvisor(lock) }
        else this.feedback.play('uiAction')
        return this.issue({action: 'ability', ability: abilityId})
      }
      if (lock && this.mode !== id) {
        this.feedback.play('error')
        this.notifyErrorAdvisor(lock)
        return this.say(lock)
      }
      this.mode = this.mode === id ? '' : id
      this.feedback.play(this.mode ? 'uiAction' : 'uiClose')
      return
    }
    const kind = id.split(':')[1] as Kind
    if (id.startsWith('train:')) {
      if (kind === 'medic' && !this.activeControls().some(a => a.id === id)) return
      const lock = this.actionLockReason(id)
      if (lock) { this.feedback.play('error'); this.say(lock); this.notifyErrorAdvisor(lock) }
      else this.feedback.play('uiCmd')
      return this.issue({action: 'train', kind})
    }
    if (id.startsWith('build:')) {
      if (trainingCost(kind,this.frame.rules) > this.frame.money) {
        this.feedback.play('error')
        const msg = this.frame.rules === 'warcraft' ? '黄金不足' : this.scenario === 'sc2' ? '晶矿不足' : '辉晶不足'
        this.notifyErrorAdvisor(msg)
        return this.say(msg)
      }
      const gasReq = trainingGas(kind,this.frame.rules)
      if (gasReq > (this.frame.gas ?? 0)) {
        this.feedback.play('error')
        const msg = this.frame.rules === 'warcraft' ? '木材不足' : '高能瓦斯不足'
        this.notifyErrorAdvisor(msg)
        return this.say(msg)
      }
      if (isSc2Kind(kind) && typeof this.frame.money === 'number' && !this.frame.cheats?.freeTech) {
        const selfTeam = this.viewerTeam
        const owned = new Set<string>(this.frame.entities.filter(e => e.team === selfTeam && (e.build ?? 1) >= 1).map(e => e.kind))
        if (this.frame.rules) owned.add('rule:' + this.frame.rules)
        if (!sc2PrereqMet(SC2_TERRAN_STATS[kind].prereq, owned)) {
          this.feedback.play('error')
          return this.say('缺少前置建筑')
        }
      }
    }
    if (this.activeControls().some(c => c.id === id)) {
      this.mode = this.mode === id ? '' : id
      this.feedback.play(this.mode ? 'uiCmd' : 'uiClose')
    }
  }

  map(p: Pos, right: boolean, append: boolean, alt = false) {
    if (this.modal) return
    if (alt) {
      this.sendTacticalPing(p, right ? 'attack' : 'alert')
      return
    }
    if (right || (this.mode && !this.mode.startsWith('build:') && !this.mode.startsWith('menu:'))) {
      this.target(p, right, append)
    } else {
      this.camera.look(p)
    }
  }

  releaseQueuedTarget() {
    if (this.queuedTarget && this.mode===this.queuedTarget) this.mode=''
    this.queuedTarget=''
  }

  target(p: Pos, right: boolean, append: boolean, hit?: Entity) {
    if (this.queuedTarget && (right || !append)) this.releaseQueuedTarget()
    if (this.mode === 'tactical_ping') {
      this.mode = ''
      if (right) { this.feedback.play('uiClose'); return }
      this.sendTacticalPing(p, 'alert', hit)
      return
    }
    if (this.mode.startsWith('bag:carry:')) {
      const slotIdx = Number(this.mode.slice('bag:carry:'.length))
      this.mode = ''
      if (right) { this.feedback.play('uiClose'); return }
      const carrier = this.bagOwner()
      const bagItem = Number.isInteger(slotIdx) ? carrier?.heroView?.bag?.slots[slotIdx] : undefined
      if (!carrier || !bagItem || carrier.id!==this.bagTarget?.owner || bagItem.id!==this.bagTarget?.item) return
      const hActions = carrier.heroView?.actions ?? []
      const giveAct = hActions.find(a => a.id === `hero:give:${slotIdx}:${bagItem.id}`)
      const sellAct = hActions.find(a => a.id === `hero:sell:${slotIdx}:${bagItem.id}`)
      const dropAct = hActions.find(a => a.id === `hero:drop:${slotIdx}:${bagItem.id}`)
      if (hit && hit.id !== carrier.id && isAllyOfViewer(hit.team, this.frame) && !D[hit.kind].building && giveAct) {
        this.feedback.play('uiCmd')
        this.issue({action: 'ability', ability: giveAct.id, target: hit.id, x: hit.x, y: hit.y, append}, [carrier])
        return
      }
      if (hit && D[hit.kind].building && sellAct && !sellAct.disabled) {
        this.feedback.play('uiAction')
        this.issue({action: 'ability', ability: sellAct.id, target: hit.id, x: hit.x, y: hit.y, append}, [carrier])
        return
      }
      if (dropAct) {
        this.feedback.play('uiCmd')
        this.issue({action: 'ability', ability: dropAct.id, x: p.x, y: p.y, append}, [carrier])
      }
      return
    }
    if (right && this.mode) { this.mode = ''; this.feedback.play('uiClose'); return }
    const selfTeam = this.viewerTeam
    const selected = this.chosen, first = selected[0]
    let castTarget: Entity | undefined, castSource: Entity | undefined
    let friendlyCast=false
    if (!first || first.team !== selfTeam || this.modal || this.frame.winner !== null) return
    let mode = this.mode
    if (mode.startsWith('menu:')) mode = ''
    const healers = hit && (mode === 'heal' || (!mode && isAllyOfViewer(hit.team, this.frame)))
      ? selected.filter(e => e.kind === 'medic' && canMedicHeal(e,hit,!!this.frame.rules && isAllyOfViewer(hit.team,this.frame)))
      : []

    const attackableHit = (t?: Entity) => Boolean(
      t && !t.invulnerable && !t.unselectable && (
        isEnemyOfViewer(t.team, this.frame) ||
        (t.team === NEUTRAL_TEAM && t.kind !== 'ore' && t.kind !== 'sc2_mineral' && t.kind !== 'sc2_geyser')
      ),
    )

    if (!mode) {
      const armedBuilding = D[first.kind].building && !first.flying && isSc2Kind(first.kind) &&
        (SC2_TERRAN_STATS[first.kind].weapons.length > 0 || (first.kind === 'sc2_bunker' && (first.cargoCount ?? 0) > 0))
      if (armedBuilding && attackableHit(hit)) {
        mode = 'attack'
      } else if (D[first.kind].building && !first.flying && !first.uprooted) {
        const canRally = first.kind === 'hq' || first.kind === 'bay' || sc2TrainList(first.kind, this.rosterMode).length > 0
        if (!canRally) return
        mode = 'rally'
      } else if (attackableHit(hit)) {
        mode = 'attack'
      } else if (healers.length) {
        mode = 'heal'
      } else if (
        hit?.kind === 'sc2_geyser' && !this.frame.rules &&
        selected.some(e => isSc2WorkerKind(e.kind) || e.kind === 'sc2_mule')
      ) {
        this.feedback.play('error')
        return this.say('请先在高能瓦斯泉上建造精炼厂 / 萃取场 / 同化炉')
      } else if (
        (hit?.kind === 'ore' || hit?.kind === 'sc2_mineral' || (this.frame.rules && hit?.kind === 'sc2_geyser') || (hit && isGasExtractorKind(hit.kind) && hit.team === selfTeam && ((hit.build ?? 1) >= 1 || hit.kind === 'wc3_egol'))) &&
        selected.some(e => e.kind === 'worker' || e.kind === 'wc3_ugho' || isSc2WorkerKind(e.kind) || e.kind === 'sc2_mule')
      ) {
        mode = 'harvest'
      } else if (
        hit && hit.team === selfTeam && (hit.build ?? 1) >= 1 &&
        (
          isFactionBase(hit.kind) || (this.frame.rules === 'warcraft' && isLumberDepot(hit.kind) &&
            selected.some(e => (e.gasCargo ?? 0) > 0))
        ) &&
        selected.some(e => (e.cargo ?? 0) > 0 || (e.gasCargo ?? 0) > 0)
      ) {
        mode = 'return_cargo'
      } else if (
        hit && hit.team === selfTeam && (hit.build ?? 1) < 1 && D[hit.kind].building &&
        !isSc2ZergKind(hit.kind) && !isSc2ProtossKind(hit.kind) &&
        selected.some(e => e.kind === 'sc2_scv' || e.kind === 'wc3_hpea')
      ) {
        mode = 'harvest' // SCV resumes building unfinished friendly Terran structure
      } else if (
        hit && isAllyOfViewer(hit.team, this.frame) && (hit.build ?? 1) >= 1 && hit.maxHp && hit.hp < hit.maxHp &&
        selected.some(e => canRepairKind(e.kind,hit.kind))
      ) {
        mode = 'repair'
      } else if (
        hit && hit.team === selfTeam && (hit.build ?? 1) >= 1 && isSc2Kind(hit.kind) && SC2_TERRAN_STATS[hit.kind].cargoCap &&
        selected.some(e => e.id !== hit.id && !e.flying && !D[e.kind].building)
      ) {
        mode = 'load'
      } else {
        mode = 'move'
      }
    }

    if (mode === 'heal') {
      if (!hit || !healers.length) {
        this.feedback.play('error')
        return this.say('请选择另一名友方地面生物或飞行死神，机械单位无法治疗')
      }
      this.issue({action: 'heal', target: hit.id, append}, healers)
      this.feedback.play('uiAction')
    } else if (mode.startsWith('build:')) {
      const kind = mode.slice(6) as Kind
      if (!siteAllowed(kind, p, this.frame.entities, selfTeam, this.frame.map, this.frame.creep, Boolean(this.frame.cheats?.mapRevealed), this.frame.lingeringSight, this.frame.allyTeams, this.frame.blightZones, this.frame.blight)) {
        this.feedback.play('error')
        const r = placementRadius(kind)
        let msg = kind.startsWith('wc3_') ? '请留出完整地基和升级空间，并选择视野内的平地' : '请选择视野内的平坦空地'
        if (isGasExtractorKind(kind)) msg = kind==='wc3_ugol' ? '请选择可见的空矿，并留出闹鬼金矿的建造空间' : '请点选可见的空闲高能瓦斯泉'
        else if (D[kind].building && sc2RaceForKind(kind)==='wc_undead' && !isFactionBase(kind) &&
            (!this.frame.blight || !isBlighted(p,this.frame.blight))) msg = '需在腐地上召唤，可先建造浮空城、闹鬼金矿或使用献祭之颅'
        else if (isSc2ZergKind(kind) && kind !== 'sc2_hatchery' && !isOnSc2Creep(p, this.frame.entities, this.frame.creep)) {
          msg = '异虫建筑必须放置在菌毯范围内'
        } else if (!kind.startsWith('wc3_') && isSc2Kind(kind) && !isSc2ZergKind(kind as string) && !isGasExtractorKind(kind) && footprintTouchesSc2Creep(p, r, this.frame.entities, this.frame.creep)) {
          msg = '无法在异虫菌毯上建造建筑'
        } else if (isSc2ProtossKind(kind) && kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && !isInSc2PowerMatrix(p, this.frame.entities, selfTeam)) {
          msg = '星灵建筑必须放置在水晶塔灵能矩阵内'
        }
        this.notifyErrorAdvisor(msg)
        return this.say(msg)
      }
      this.issue({action: 'build', kind, ...p, append})
      // Warcraft starts at the actual foundation. A queued blueprint may
      // still be cancelled or refused before its builder reaches the site.
      const placeSound = isWc3Kind(kind) ? undefined : isSc2ZergKind(kind)
        ? 'sc2:zerg_build_place'
        : isSc2ProtossKind(kind)
          ? 'sc2:protoss_build_place'
          : isSc2Kind(kind)
            ? 'sc2:terran_build_place'
            : 'build'
      if(placeSound)this.feedback.play(placeSound)
    } else if (mode.startsWith('ability:')) {
      const abilityId = mode.slice(8)
      const caster = this.abilityCaster(abilityId,append)
      const spec = SC2_ABILITIES[abilityId] ?? caster?.heroView?.actions.find(a=>a.id===abilityId)
      if (!spec) return
      let resolvedHit = hit
      if (spec.targeting === 'unit' && (abilityId.startsWith('ugc:cast:') || abilityId.startsWith('hero:use:'))) {
        const wantAlly = 'aim' in spec && spec.aim === 'ally'
        const validUgcUnitTarget = (cand?: Entity) => {
          if (!cand || cand.hp <= 0 || cand.resource || cand.invulnerable || cand.unselectable) return false
          const isFriendly = cand.team === selfTeam || Boolean(this.frame.allyTeams?.includes(cand.team))
          return wantAlly ? isFriendly : (!isFriendly && cand.team !== NEUTRAL_TEAM)
        }
        if (!validUgcUnitTarget(resolvedHit)) {
          resolvedHit = undefined
          let bestDist = 140
          for (const cand of this.frame.entities) {
            if (!validUgcUnitTarget(cand)) continue
            const d = Math.hypot(cand.x - p.x, cand.y - p.y)
            if (d < bestDist) {
              bestDist = d
              resolvedHit = cand
            }
          }
        }
      }
      if (spec.targeting === 'unit' && !resolvedHit) {
        this.feedback.play('error')
        return this.say('请左键点选目标单位')
      }
      // Capture the recipient selected by the same resolution as the command.
      // A point cast over a unit must not attach to that unit by accident.
      castSource=caster
      if (['hero:cast:Aeat','hero:cast:Agra','hero:cast:Aesn'].includes(abilityId) &&
          resolvedHit?.resource?.appearance !== 'tree') {
        let bestTree: Entity | undefined
        let bestTreeDist = 56
        for (const cand of this.frame.entities) {
          if (cand.resource?.appearance !== 'tree' || cand.hp <= 0) continue
          const d = Math.hypot(cand.x - p.x, cand.y - p.y)
          if (d < bestTreeDist) {
            bestTreeDist = d
            bestTree = cand
          }
        }
        if (bestTree) resolvedHit = bestTree
      }
      const tree = resolvedHit?.resource?.appearance === 'tree' &&
        ['hero:cast:Aeat','hero:cast:Agra','hero:cast:Aesn','hero:cast:AEfn'].includes(abilityId)
      const deposit=abilityId==='hero:cast:Aent' && resolvedHit?.kind==='sc2_geyser'
      const mineral=abilityId==='calldown_mule' && (resolvedHit?.kind==='ore'||resolvedHit?.kind==='sc2_mineral')
      if (spec.targeting==='unit' || tree || deposit || mineral) castTarget=resolvedHit
      friendlyCast='aim' in spec && (spec.aim==='ally'||spec.aim==='self'||spec.aim==='point')
      if (caster) {
        const point = tree && resolvedHit ? {x:resolvedHit.x,y:resolvedHit.y} : p
        this.issue({action:'ability',ability:abilityId,...point,target:resolvedHit?.id,append},[caster])
      } else if (abilityId === 'repair_target' && hit) {
        this.issue({action: 'repair', target: hit.id, append})
      } else if (abilityId === 'ghost_deploy') {
        const casters = selected.filter(e => e.ghostKit && !e.ghost && e.team === selfTeam)
        if (ghostDirection(casters, p.x, p.y) === undefined) {
          this.feedback.play('error')
          return this.say('请在幽灵身外点选警戒方向')
        }
        this.issue({action: 'ability', ability: abilityId, x: p.x, y: p.y}, casters)
      } else {
        this.issue({action: 'ability', ability: abilityId, ...p, target: hit?.id, append})
      }
      if(!selected[0] || !isWc3Kind(selected[0].kind))this.feedback.play('attack')
    } else {
      if (
        mode === 'harvest' &&
        hit?.kind === 'sc2_geyser' && !this.frame.rules
      ) {
        this.feedback.play('error')
        return this.say('请先在高能瓦斯泉上建造精炼厂 / 萃取场 / 同化炉')
      }
      if (
        mode === 'harvest' &&
        hit?.kind !== 'ore' && hit?.kind !== 'sc2_mineral' && !(this.frame.rules && hit?.kind === 'sc2_geyser') &&
        !(hit && isGasExtractorKind(hit.kind) && hit.team === selfTeam) &&
        !(hit && hit.team === selfTeam && (hit.build ?? 1) < 1)
      ) {
        this.feedback.play('error')
        return this.say(this.scenario === 'sc2' ? '请点选晶矿簇或瓦斯采集建筑' : '请点选辉晶矿')
      }
      if (mode === 'advance' && hit && (attackableHit(hit) ||
          (hit.resource?.appearance === 'tree' && selected.some(e=>e.canTargetTrees)) || (this.scenario === 'sc2' && isAllyOfViewer(hit.team, this.frame)))) {
        mode = 'attack'
      }
      if (mode === 'attack' && hit && selected.every(e => e.id === hit.id)) {
        this.feedback.play('error')
        return this.say('无法攻击自身')
      }
      if (mode === 'attack' && selected.every(e => e.kind === 'medic')) {
        this.feedback.play('error')
        return this.say('医疗兵无法攻击，请指定友军或选择地面推进')
      }
      const repeat=append && !right && this.scenario==='sc2' &&
        !this.frame.campaign?.missionId?.startsWith('wc3_ugc:') &&
        (this.mode==='move' || this.mode==='advance' || this.mode==='patrol') ? this.mode : ''
      this.issue({
        action: mode as Command['action'],
        ...p,
        append,
        target: mode === 'attack' || mode === 'harvest' || mode === 'repair' || mode === 'load' || mode === 'return_cargo' ? hit?.id : undefined,
      })
      if (repeat && !this.mode) this.mode=this.queuedTarget=repeat
      if(!selected[0] || !isWc3Kind(selected[0].kind))this.feedback.play(
        mode === 'attack' || mode === 'advance' || mode === 'push'
          ? 'attack'
          : mode === 'rally'
            ? 'rally'
            : 'move',
      )
    }
    let pingKind: 'move' | 'attack' | 'patrol' | 'rally' | 'harvest' | 'ally' = 'move'
    let targetId: number | undefined
    let targetRadius: number | undefined

    if (mode.startsWith('build:')) {
      pingKind = 'ally'
      if (hit?.kind==='sc2_geyser' && isGasExtractorKind(mode.slice(6) as Kind)) {
        targetId=hit.id
        targetRadius=D[hit.kind].r
      }
    } else if (mode.startsWith('ability:')) {
      const abilityId = mode.slice(8)
      const utilityPoint = new Set([
        'scanner_sweep', 'calldown_mule', 'blink', 'tactical_jump', 'ghost_deploy',
        'build_creep_tumor', 'spread_creep_tumor', 'land_building', 'psionic_transfer', 'root_crawler', 'auto_turret',
      ])
      if (castTarget) {
        pingKind = castTarget.resource || castTarget.kind==='ore' || castTarget.kind==='sc2_mineral' ||
          castTarget.kind==='sc2_geyser' ? 'harvest' : isEnemyOfViewer(castTarget.team,this.frame) ? 'attack' : 'ally'
        targetId=castTarget.id
        targetRadius=castTarget.resource?.radius ?? D[castTarget.kind].r
      } else {
        pingKind = friendlyCast || utilityPoint.has(abilityId) ? 'ally' : 'attack'
      }
    } else if (mode === 'attack' || mode === 'advance' || mode === 'push') {
      pingKind = 'attack'
      if (mode === 'attack' && hit) {
        targetId = hit.id
        targetRadius = D[hit.kind].r
      }
    } else if (mode === 'harvest' && hit) {
      pingKind = hit.team === selfTeam ? 'ally' : 'harvest'
      targetId = hit.id
      targetRadius = D[hit.kind].r
    } else if ((mode === 'heal' || mode === 'repair' || mode === 'load' || mode === 'return_cargo') && hit) {
      pingKind = 'ally'
      targetId = hit.id
      targetRadius = D[hit.kind].r
    } else if (mode === 'patrol') {
      pingKind = 'patrol'
    } else if (mode === 'rally') {
      pingKind = 'rally'
      if (hit) {
        targetId = hit.id
        targetRadius = D[hit.kind].r
      }
    }

    const seq=++this.pingSeq
    // Only local confirmations use the native click pool. Keep queued paths,
    // rally markers, tactical pings and Push on their independent timelines.
    let orderClicks=this.ping?.age===0 ? this.ping.orderClicks : undefined
    if (!append && this.scenario==='sc2' && !this.frame.campaign?.missionId?.startsWith('wc3_ugc:') &&
        (mode==='move' || mode==='patrol' || mode==='attack' || mode==='advance' ||
         mode==='harvest' || mode==='return_cargo' || mode==='repair' || mode==='load' || mode==='heal' ||
         mode.startsWith('build:') || mode.startsWith('ability:'))) {
      if ((mode==='move' || mode==='patrol') && hit && hit.hp>0 && !hit.unselectable &&
          !hit.resource && hit.kind!=='ore' && hit.kind!=='sc2_mineral' && hit.kind!=='sc2_geyser') {
        targetId=hit.id
        targetRadius=D[hit.kind].r
      }
      const subgroup=this.selection.activeSubgroup(this.frame.entities)
      const source=castSource ?? (subgroup ? selected.find(e=>e.kind===subgroup) ?? first : first)
      const click:OrderClick={x:p.x,y:p.y,seq,kind:pingKind==='attack'?'attack':mode==='patrol'?'patrol':'move',air:!!source.flying,
        ...(targetId!==undefined ? {targetId} : {})}
      orderClicks=orderClicks ? [...orderClicks.slice(-11),click] : [click]
    }
    this.ping = {
      ...p,
      age: 0,
      bad: pingKind === 'attack',
      seq,
      kind: pingKind,
      ...(orderClicks ? {orderClicks} : {}),
      ...(targetId !== undefined ? {targetId, targetRadius} : {}),
    }
  }
}
