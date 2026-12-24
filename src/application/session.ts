import {
  D, HZ, canMedicHeal, footprintTouchesSc2Creep, isDeployableUnitKind, isGasExtractorKind, isInSc2PowerMatrix, isOnSc2Creep, mapLayout, military, parseGmSceneCommand, siteAllowed, ALL_DEATH_TYPES, labSiteAt,
  type AiDebugAction, type AiProfile, type Command, type DamageKind, type DeathType, type Entity, type Frame, type GmSceneCommand, type HotkeyPreset, type Kind, type Pos,
  type Scenario, type MapId, type RosterMode, type SkinMode, type VoiceLang, type Sc2Race,
} from '../domain/shared.ts'
import {
  SC2_ABILITIES, SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind,
  sc2PrereqMet, sc2TrainList,
} from '../units/sc2-terran.ts'
import {controls} from './actions.ts'
import {ANVIL} from '../units/anvil.ts'
import {MISSILE_PODS} from '../units/missile-pods.ts'
import {ghostDirection} from '../units/ghost.ts'
import {AmbushAlerts} from './ambush.ts'
import {BattleTutorial} from './tutorial.ts'
import {Selection} from './selection.ts'
import type {CameraPort, Feedback, GroupAction, HudView, MatchPort, Modal, UnitVoicePort} from './contracts.ts'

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

function buildingSelectCue(e: Entity, entities: readonly Entity[]): string | undefined {
  if (e.team !== 0 || e.hp <= 0 || !D[e.kind]?.building) return undefined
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

/** UI state only. Ownership, resources, order validity and damage belong to the simulation. */
export class Session {
  frame!: Frame
  scenario: Scenario
  rosterMode: RosterMode = 'custom'
  playerRace: Sc2Race = 'terran'
  aiRace: Sc2Race = 'terran'
  aiProfile: AiProfile = 'full'
  skinMode: SkinMode = 'custom'
  voiceLang: VoiceLang = 'zh'
  hotkeyPreset?: HotkeyPreset
  onPrefsChange?: () => void
  onGmPanel?: (visible: boolean) => void
  tutorialDismissed = false
  tutorialStartCollapsed = false
  onTutorialDismissed?: () => void
  onSceneCheat?: (cmd: GmSceneCommand) => {enabled: boolean, note: string} | undefined
  mapId: MapId = 'training'
  mapName = ''
  autoStart = false
  playing = false
  modal: Modal = ''
  speed = 1
  muted = false
  mode = ''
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
  ping?: Pos & {
    bad: boolean
    age: number
    seq?: number
    kind?: 'move' | 'attack' | 'patrol' | 'rally' | 'harvest' | 'ally'
    targetId?: number
    targetRadius?: number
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
  private get allies() { return this.frame.entities.filter(e => e.team === 0) }

  reset(
    scenario = this.scenario,
    map = this.mapId,
    rosterMode = this.rosterMode,
    autoStart = this.autoStart,
    playerRace = this.playerRace,
    aiRace = this.aiRace,
    aiProfile = this.aiProfile,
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
    this.selection = new Selection()
    this.camera.look(map === 'training' ? cameraStart : mapLayout(map).homes[0])
    if (map === 'training' && scenario !== 'sc2' && aiProfile === 'full') this.match.reset(scenario)
    else this.match.reset(scenario, map, rosterMode, playerRace, aiRace, aiProfile)
  }

  selectMap(map: MapId) { this.reset(this.scenario, map, this.rosterMode, false, this.playerRace, this.aiRace, this.aiProfile) }

  launch(
    scenario: Scenario,
    map: MapId,
    mapName = '',
    rosterMode = this.rosterMode,
    playerRace = this.playerRace,
    aiRace = this.aiRace,
    aiProfile = this.aiProfile,
  ) {
    this.mapName = map === 'local' ? mapName : ''
    this.reset(scenario, map, rosterMode, true, playerRace, aiRace, aiProfile)
    if (aiProfile === 'none') {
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
    if (frame.tick === 0 || (previous && frame.tick < previous.tick)) this.ambush = new AmbushAlerts()
    this.ambush.accept(frame)
    const counts: Partial<Record<Kind, number>> = {}
    for (const e of frame.entities) {
      if (e.team === 0 && e.hp > 0 && e.started !== false) counts[e.kind] = (counts[e.kind] ?? 0) + 1
    }
    for (const [k, n] of Object.entries(counts) as [Kind, number][]) {
      if (n > (this.peaks[k] ?? 0)) this.peaks[k] = n
    }
    if (!frame.tick) {
      if (this.scenario === 'sc2') {
        const bats = this.allies.filter(e => e.kind === 'firebat' || e.kind === 'sc2_firebat')
        const fallback = this.allies.filter(
          e => e.kind === 'sc2_command_center' || e.kind === 'sc2_hatchery' || e.kind === 'sc2_nexus',
        )
        this.choose(bats.length ? bats : fallback)
      } else {
        this.choose(this.allies.filter(e => e.kind === (this.scenario === 'training' ? 'firebat' : 'hq')))
      }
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
    // The opening selection is automatic and must not solve the first lesson.
    if (this.opening) {
      if (!this.tutorialDismissed) this.startTutorial(this.tutorialStartCollapsed)
    } else this.tutorial?.accept(frame)
    this.opening = false
    if (!frame.tick && this.autoStart && frame.winner === null) this.start(false)
    this.voices?.accept(frame, this.running && !this.muted)
    this.selection.prune(frame.entities)
    if (!this.chosen.length || (this.mode === 'heal' && !this.chosen.some(e => e.kind === 'medic'))) this.mode = ''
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
      if (f.type === 'hurt' && f.team === 0) {
        const announce = frame.tick - this.lastHurtAlarmTick > 6 * HZ
        const hitBase = frame.entities.some(
          e => e.team === 0 && e.hp > 0 && D[e.kind]?.building && Math.hypot(e.x - f.x, e.y - f.y) <= D[e.kind].r + 28,
        )
        const hitWorker = !hitBase && frame.entities.some(
          e => e.team === 0 && e.hp > 0 && isSc2WorkerKind(e.kind) && Math.hypot(e.x - f.x, e.y - f.y) <= 36,
        )
        const alertTitle = hitBase ? '基地遭到攻击' : hitWorker ? '矿区工人遇袭' : '前线遇袭'
        this.pushAlert(f.x, f.y, frame.tick, alertTitle, 'hurt')
        if (announce) {
          this.lastHurtAlarmTick = frame.tick
          this.say(this.scenario === 'sc2' ? `${alertTitle} · 按 空格 跳转` : '前线遇袭 · 按 J 跳转')
          this.feedback.play('alarm')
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
      if (this.scenario !== 'sc2' || frame.tick <= 0 || f.team !== 0 || f.type !== 'ready') continue

      if (f.style === 'terran_build_end' || f.style === 'zerg_build_end' || f.style === 'protoss_build_end') {
        const bldg = frame.entities.find(e => e.team === 0 && D[e.kind]?.building && Math.hypot(e.x - f.x, e.y - f.y) < 14)
        this.pushAlert(f.x, f.y, frame.tick, (bldg ? D[bldg.kind].name : '建筑') + '建造完成')
        if (!this.muted && bldg && (bldg.kind === 'sc2_tech_lab' || bldg.kind === 'sc2_reactor')) {
          this.feedback.advisor?.(this.playerRace, this.voiceLang, 'special_done')
        }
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
        const bldg = frame.entities.find(e => e.team === 0 && D[e.kind]?.building && Math.hypot(e.x - f.x, e.y - f.y) < 14)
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
      this.feedback.play(frame.winner === 0 ? 'win' : 'loss')
    }
  }

  advance(dt: number) {
    if ((this.remaining -= dt) <= 0) this.message = ''
    if (this.ping && (this.ping.age += dt) > .65) this.ping = undefined
  }

  private activeControls() {
    const entities = this.frame?.entities ?? []
    return controls(
      this.chosen,
      this.scenario,
      this.rosterMode,
      this.mode,
      entities,
      this.frame?.upgrades ?? [],
      this.hotkeyPreset,
      this.selection.activeSubgroup(entities),
      this.frame?.cheats,
    )
  }

  view(cursor: Pos | null): HudView {
    const selection = this.chosen
    const activeSubgroup = this.selection.activeSubgroup(this.frame.entities)
    const subgroupCount = this.selection.subgroupKinds(this.frame.entities).length
    return {
      frame: this.frame,
      selection,
      groups: this.selection.groups,
      groupSubgroups: this.selection.groupSubgroups,
      actions: this.activeControls(),
      scenario: this.scenario,
      rosterMode: this.rosterMode,
      playerRace: this.playerRace,
      aiRace: this.aiRace,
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
      ...(this.surrendered ? {surrendered: true} : {}),
      ...(this.mapName ? {mapName: this.mapName} : {}),
      ...(this.mapId !== 'training' ? {map: this.mapId} : {}),
    }
  }

  private say(text: string) { this.message = text; this.remaining = 2.3 }

  private notifyErrorAdvisor(note: string): void {
    if (this.scenario !== 'sc2' || this.muted) return
    let key: string | undefined
    if (note.includes('晶矿不足') || note.includes('晶矿或瓦斯不足') || note.includes('需要 150 晶矿') || note.includes('资源不足')) {
      key = 'minerals'
    } else if (note.includes('瓦斯不足')) {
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
  choose(es: Entity[], add = false) {
    if (es.length) this.selectSeq++
    this.selection.choose(es, this.frame.entities, add)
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
    if (!this.opening && es.length) this.feedback.play('select')
    if (this.opening || this.modal || this.muted) return
    const picked = new Set(es.map(e => e.id))
    const active = this.chosen.filter(e => picked.has(e.id))
    const primary = active[0]
    if (primary) {
      const bldgCue = buildingSelectCue(primary, this.frame.entities)
      if (bldgCue) this.feedback.play(bldgCue, this.panFor(primary))
    }
    this.voices?.input('select', active)
  }

  private matchesQuick(e: Entity, id: string): boolean {
    if (id === 'army' || id === 'army_focus') return military(e)
    if (id === 'hq') {
      return e.kind === 'hq' ||
        e.kind === 'sc2_command_center' || e.kind === 'sc2_orbital_command' || e.kind === 'sc2_planetary_fortress' ||
        e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive' ||
        e.kind === 'sc2_nexus'
    }
    if (id === 'workers' || id === 'idle_worker' || id === 'all_idle_workers') {
      return e.kind === 'worker' || isSc2WorkerKind(e.kind)
    }
    if (id === 'bay') {
      return e.kind === 'bay' ||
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
      if (!this.chosen.some(e => e.team === 0)) return
      const merged = this.selection.append(key, this.frame.entities)
      if (!merged.length) return
      this.choose(merged)
      this.tutorial?.save(key, merged)
      this.feedback.play('uiGroup')
      return this.say('已增编至编队 ' + key)
    }
    if (save === 'steal') {
      if (!this.chosen.some(e => e.team === 0)) return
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
    const raceLabels: Record<Sc2Race, string> = {terran: '人类', zerg: '异虫', protoss: '星灵'}

    if (action.startsWith('assign_ai:')) {
      const parts = action.split(':')
      const race = (parts[1] === 'zerg' || parts[1] === 'protoss' ? parts[1] : 'terran') as Sc2Race
      const profile = (['none', 'full', 'aggressive', 'tactical', 'macro'].includes(parts[2]) ? parts[2] : 'full') as AiProfile
      this.aiRace = race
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
    const units = actors.filter(e => e.team === 0)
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
    const owned = new Set(f.entities.filter(e => e.team === 0 && (e.build ?? 1) >= 1).map(e => e.kind))
    const ups = new Set(f.upgrades ?? [])
    const freeTech = Boolean(f.cheats?.freeTech)
    const ignoreSupply = Boolean(f.cheats?.ignoreSupply)
    const freeCast = Boolean(f.cheats?.freeCast)

    if (id.startsWith('research:')) {
      const up = SC2_UPGRADES[id.slice(9)]
      if (!up) return ''
      if (!freeTech && up.prereqBuilding && !sc2PrereqMet([up.prereqBuilding], owned)) return '需' + D[up.prereqBuilding].name
      if (up.cost > f.money) return '晶矿不足'
      if (up.gas > (f.gas ?? 0)) return '高能瓦斯不足'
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
      if (ab.id === 'morph_orbital' && f.money < 150) return '晶矿不足'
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
        if (!ignoreSupply && typeof f.pop === 'number' && typeof f.cap === 'number' && d.pop > 0 && f.pop + d.pop > f.cap) return '补给不足'
        if (d.cost > f.money) return '晶矿不足'
        if (spec.gas > (f.gas ?? 0)) return '高能瓦斯不足'
        return ''
      }
      if (kind === 'firebat' && f.gas !== undefined && 25 > f.gas) return '高能瓦斯不足'
      if ((d.gas ?? 0) > (f.gas ?? 0)) return '高能瓦斯不足'
      if (!ignoreSupply && typeof f.pop === 'number' && typeof f.cap === 'number' && d.pop > 0 && f.pop + d.pop > f.cap) return '人口不足'
      if (d.cost > f.money) return f.gas !== undefined ? '晶矿不足' : '辉晶不足'
    }
    return ''
  }

  use(id: string) {
    if (id.startsWith('cheat:')) {
      this.debugCheat(id.slice(6))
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
    if (id === 'restart') { this.feedback.play('uiNav'); return this.reset() }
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
    if (id === 'speed' && (!this.modal || this.modal === 'pause')) {
      this.speed = this.speed === 1 ? 1.5 : this.speed === 1.5 ? 2 : 1
      this.feedback.play('click')
      return this.sync()
    }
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
    if (id === 'speedUp' || id === 'speedDown') {
      const steps = [1, 1.5, 2]
      const curIdx = steps.indexOf(this.speed)
      const nextIdx = id === 'speedUp'
        ? Math.min(steps.length - 1, (curIdx >= 0 ? curIdx : 0) + 1)
        : Math.max(0, (curIdx >= 0 ? curIdx : 0) - 1)
      this.speed = steps[nextIdx]
      this.feedback.play('click')
      this.say('游戏速度 ' + this.speed + '×')
      return this.sync()
    }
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
      const hatches = this.chosen.filter(
        e => e.team === 0 && (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive'),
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
      return this.choose(this.frame.entities.filter(e => e.id === Number(id.slice(6))))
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
    if (id === 'menu:basic' || id === 'menu:advanced') {
      this.mode = id
      this.feedback.play('uiCmd')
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
      if (D[kind].cost > this.frame.money) {
        this.feedback.play('error')
        const msg = this.scenario === 'sc2' ? '晶矿不足' : '辉晶不足'
        this.notifyErrorAdvisor(msg)
        return this.say(msg)
      }
      const gasReq = isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].gas : 0
      if (gasReq > (this.frame.gas ?? 0)) {
        this.feedback.play('error')
        this.notifyErrorAdvisor('高能瓦斯不足')
        return this.say('高能瓦斯不足')
      }
      if (isSc2Kind(kind) && typeof this.frame.money === 'number' && !this.frame.cheats?.freeTech) {
        const owned = new Set(this.frame.entities.filter(e => e.team === 0 && (e.build ?? 1) >= 1).map(e => e.kind))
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

  map(p: Pos, right: boolean, append: boolean) {
    if (this.modal) return
    if (right || (this.mode && !this.mode.startsWith('build:') && !this.mode.startsWith('menu:'))) {
      this.target(p, right, append)
    } else {
      this.camera.look(p)
    }
  }

  target(p: Pos, right: boolean, append: boolean, hit?: Entity) {
    if (right && this.mode) { this.mode = ''; this.feedback.play('uiClose'); return }
    const selected = this.chosen, first = selected[0]
    if (!first || first.team !== 0 || this.modal || this.frame.winner !== null) return
    let mode = this.mode
    if (mode.startsWith('menu:')) mode = ''
    const healers = hit && (mode === 'heal' || (!mode && hit.team === 0))
      ? selected.filter(e => e.kind === 'medic' && canMedicHeal(e, hit))
      : []

    if (!mode) {
      const armedBuilding = D[first.kind].building && !first.flying && isSc2Kind(first.kind) &&
        (SC2_TERRAN_STATS[first.kind].weapons.length > 0 || (first.kind === 'sc2_bunker' && (first.cargoCount ?? 0) > 0))
      if (armedBuilding && hit?.team === 1) {
        mode = 'attack'
      } else if (D[first.kind].building && !first.flying) {
        const canRally = first.kind === 'hq' || first.kind === 'bay' || sc2TrainList(first.kind, this.rosterMode).length > 0
        if (!canRally) return
        mode = 'rally'
      } else if (hit?.team === 1) {
        mode = 'attack'
      } else if (healers.length) {
        mode = 'heal'
      } else if (
        hit?.kind === 'sc2_geyser' &&
        selected.some(e => isSc2WorkerKind(e.kind) || e.kind === 'sc2_mule')
      ) {
        this.feedback.play('error')
        return this.say('请先在高能瓦斯泉上建造精炼厂 / 萃取场 / 同化炉')
      } else if (
        (hit?.kind === 'ore' || hit?.kind === 'sc2_mineral' || (hit && isGasExtractorKind(hit.kind) && hit.team === 0 && (hit.build ?? 1) >= 1)) &&
        selected.some(e => e.kind === 'worker' || isSc2WorkerKind(e.kind) || e.kind === 'sc2_mule')
      ) {
        mode = 'harvest'
      } else if (
        hit && hit.team === 0 && (hit.build ?? 1) >= 1 &&
        (
          hit.kind === 'sc2_command_center' || hit.kind === 'sc2_orbital_command' || hit.kind === 'sc2_planetary_fortress' ||
          hit.kind === 'sc2_hatchery' || hit.kind === 'sc2_lair' || hit.kind === 'sc2_hive' || hit.kind === 'sc2_nexus'
        ) &&
        selected.some(e => (e.cargo ?? 0) > 0 || (e.gasCargo ?? 0) > 0)
      ) {
        mode = 'return_cargo'
      } else if (
        hit && hit.team === 0 && (hit.build ?? 1) < 1 && D[hit.kind].building &&
        !isSc2ZergKind(hit.kind) && !isSc2ProtossKind(hit.kind) &&
        selected.some(e => e.kind === 'sc2_scv')
      ) {
        mode = 'harvest' // SCV resumes building unfinished friendly Terran structure
      } else if (
        hit && hit.team === 0 && (hit.build ?? 1) >= 1 && hit.maxHp && hit.hp < hit.maxHp &&
        isSc2Kind(hit.kind) && SC2_TERRAN_STATS[hit.kind].attributes.includes('Mechanical') &&
        selected.some(e => e.kind === 'sc2_scv' || e.kind === 'sc2_mule')
      ) {
        mode = 'repair'
      } else if (
        hit && hit.team === 0 && (hit.build ?? 1) >= 1 && isSc2Kind(hit.kind) && SC2_TERRAN_STATS[hit.kind].cargoCap &&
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
      if (!siteAllowed(kind, p, this.frame.entities, 0, this.frame.map, this.frame.creep, Boolean(this.frame.cheats?.mapRevealed), this.frame.lingeringSight)) {
        this.feedback.play('error')
        const r = D[kind].r
        let msg = '请选择视野内的平坦空地'
        if (isGasExtractorKind(kind)) msg = '请点选可见的空闲高能瓦斯泉'
        else if (isSc2ZergKind(kind) && kind !== 'sc2_hatchery' && !isOnSc2Creep(p, this.frame.entities, this.frame.creep)) {
          msg = '异虫建筑必须放置在菌毯范围内'
        } else if (isSc2Kind(kind) && !isSc2ZergKind(kind as string) && !isGasExtractorKind(kind) && footprintTouchesSc2Creep(p, r, this.frame.entities, this.frame.creep)) {
          msg = '无法在异虫菌毯上建造建筑'
        } else if (isSc2ProtossKind(kind) && kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && !isInSc2PowerMatrix(p, this.frame.entities, 0)) {
          msg = '星灵建筑必须放置在水晶塔灵能矩阵内'
        }
        this.notifyErrorAdvisor(msg)
        return this.say(msg)
      }
      this.issue({action: 'build', kind, ...p, append})
      const placeSound = isSc2ZergKind(kind)
        ? 'sc2:zerg_build_place'
        : isSc2ProtossKind(kind)
          ? 'sc2:protoss_build_place'
          : isSc2Kind(kind)
            ? 'sc2:terran_build_place'
            : 'build'
      this.feedback.play(placeSound)
    } else if (mode.startsWith('ability:')) {
      const abilityId = mode.slice(8)
      const spec = SC2_ABILITIES[abilityId]
      if (!spec) return
      if (spec.targeting === 'unit' && !hit) {
        this.feedback.play('error')
        return this.say('请左键点选目标单位')
      }
      if (abilityId === 'repair_target' && hit) {
        this.issue({action: 'repair', target: hit.id, append})
      } else if (abilityId === 'ghost_deploy') {
        const casters = selected.filter(e => e.ghostKit && !e.ghost && e.team === 0)
        if (ghostDirection(casters, p.x, p.y) === undefined) {
          this.feedback.play('error')
          return this.say('请在幽灵身外点选警戒方向')
        }
        this.issue({action: 'ability', ability: abilityId, x: p.x, y: p.y}, casters)
      } else {
        this.issue({action: 'ability', ability: abilityId, ...p, target: hit?.id, append})
      }
      this.feedback.play('attack')
    } else {
      if (
        mode === 'harvest' &&
        hit?.kind === 'sc2_geyser'
      ) {
        this.feedback.play('error')
        return this.say('请先在高能瓦斯泉上建造精炼厂 / 萃取场 / 同化炉')
      }
      if (
        mode === 'harvest' &&
        hit?.kind !== 'ore' && hit?.kind !== 'sc2_mineral' &&
        !(hit && isGasExtractorKind(hit.kind) && hit.team === 0) &&
        !(hit && hit.team === 0 && (hit.build ?? 1) < 1)
      ) {
        this.feedback.play('error')
        return this.say(this.scenario === 'sc2' ? '请点选晶矿簇或瓦斯采集建筑' : '请点选辉晶矿')
      }
      if (mode === 'advance' && hit && (hit.team === 1 || (this.scenario === 'sc2' && hit.team === 0))) {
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
      this.issue({
        action: mode as Command['action'],
        ...p,
        append,
        target: mode === 'attack' || mode === 'harvest' || mode === 'repair' || mode === 'load' ? hit?.id : undefined,
      })
      this.feedback.play(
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
    } else if (mode.startsWith('ability:')) {
      const abilityId = mode.slice(8)
      const spec = SC2_ABILITIES[abilityId]
      const utilityPoint = new Set([
        'scanner_sweep', 'calldown_mule', 'blink', 'tactical_jump', 'ghost_deploy',
        'build_creep_tumor', 'land_building', 'psionic_transfer',
      ])
      if (abilityId === 'calldown_mule' && hit && (hit.kind === 'ore' || hit.kind === 'sc2_mineral')) {
        pingKind = 'harvest'
        targetId = hit.id
        targetRadius = D[hit.kind].r
      } else if (spec?.targeting === 'unit' && hit) {
        pingKind = hit.team === 1 ? 'attack' : 'ally'
        targetId = hit.id
        targetRadius = D[hit.kind].r
      } else {
        pingKind = utilityPoint.has(abilityId) ? 'patrol' : 'attack'
      }
    } else if (mode === 'attack' || mode === 'advance' || mode === 'push') {
      pingKind = 'attack'
      if (mode === 'attack' && hit) {
        targetId = hit.id
        targetRadius = D[hit.kind].r
      }
    } else if (mode === 'harvest' && hit) {
      pingKind = hit.team === 0 ? 'ally' : 'harvest'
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

    this.ping = {
      ...p,
      age: 0,
      bad: pingKind === 'attack',
      seq: ++this.pingSeq,
      kind: pingKind,
      ...(targetId !== undefined ? {targetId, targetRadius} : {}),
    }
  }
}
