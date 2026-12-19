import {
  D, HZ, footprintTouchesSc2Creep, isGasExtractorKind, isInSc2PowerMatrix, isOnSc2Creep, mapLayout, military, siteAllowed, ALL_DEATH_TYPES,
  type Command, type DamageKind, type DeathType, type Entity, type Frame, type Kind, type Pos,
  type Scenario, type MapId, type RosterMode, type SkinMode, type VoiceLang, type Sc2Race,
} from '../domain/shared.ts'
import {
  SC2_ABILITIES, SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind,
  sc2PrereqMet, sc2TrainList,
} from '../units/sc2-terran.ts'
import {controls} from './actions.ts'
import {Selection} from './selection.ts'
import type {CameraPort, Feedback, HudView, MatchPort, Modal, UnitVoicePort} from './contracts.ts'

const quick = ['hq', 'army', 'bay', 'workers', 'firebat']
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
  skinMode: SkinMode = 'custom'
  voiceLang: VoiceLang = 'zh'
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
  private selectDrop: false | 'default' | 'firebat' = false
  private message = ''
  private remaining = 0
  private alarm?: Pos & {tick: number}
  private selection = new Selection()
  ping?: Pos & {bad: boolean, age: number}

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
    this.mapId = map
    this.playing = false
    this.mode = this.modal = this.message = ''
    this.speed = 1
    this.alarm = this.ping = undefined
    this.selection = new Selection()
    this.camera.look(map === 'training' ? cameraStart : mapLayout(map).homes[0])
    if (map === 'training' && scenario !== 'sc2') this.match.reset(scenario)
    else this.match.reset(scenario, map, rosterMode, playerRace, aiRace)
  }

  selectMap(map: MapId) { this.reset(this.scenario, map, this.rosterMode, false, this.playerRace, this.aiRace) }

  launch(
    scenario: Scenario,
    map: MapId,
    mapName = '',
    rosterMode = this.rosterMode,
    playerRace = this.playerRace,
    aiRace = this.aiRace,
  ) {
    this.mapName = map === 'local' ? mapName : ''
    this.reset(scenario, map, rosterMode, true, playerRace, aiRace)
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

  applyRosterMode(rosterMode: RosterMode, scenario: Scenario = 'sc2') {
    this.reset(scenario, this.mapId, rosterMode, false, this.playerRace, this.aiRace)
  }

  applyRaces(playerRace: Sc2Race, aiRace: Sc2Race = this.aiRace, scenario: Scenario = 'sc2') {
    this.reset(scenario, this.mapId, this.rosterMode, false, playerRace, aiRace)
  }

  accept(frame: Frame) {
    const previous = this.frame
    this.frame = frame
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
        e => (this.selectDrop === 'firebat' ? e.kind === 'firebat' :
          e.kind === 'marine' || e.kind === 'sc2_marine' ||
          e.kind === 'sc2_zergling' || e.kind === 'sc2_zealot'
        ) && !previous.entities.some(p => p.id === e.id),
      )
      if (deployed.length || frame.note) this.selectDrop = false
      if (deployed.length) this.choose(deployed)
    }
    this.opening = false
    if (!frame.tick && this.autoStart && frame.winner === null) this.start()
    this.voices?.accept(frame, this.running && !this.muted)
    this.selection.prune(frame.entities)
    if (!this.chosen.length) this.mode = ''
    if (frame.note) { this.say(frame.note); this.feedback.play('error') }
    for (const f of frame.fx) {
      if (f.type === 'hurt' && f.team === 0 && (!this.alarm || frame.tick - this.alarm.tick > 6 * HZ)) {
        this.alarm = {x: f.x, y: f.y, tick: frame.tick}
        this.say('前线遇袭 · 按 J 跳转')
        this.feedback.play('alarm')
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
    return controls(
      this.chosen,
      this.scenario,
      this.rosterMode,
      this.mode,
      this.frame?.entities ?? [],
      this.frame?.upgrades ?? [],
    )
  }

  view(cursor: Pos | null): HudView {
    const selection = this.chosen
    return {
      frame: this.frame,
      selection,
      groups: this.selection.groups,
      actions: this.activeControls(),
      scenario: this.scenario,
      rosterMode: this.rosterMode,
      playerRace: this.playerRace,
      aiRace: this.aiRace,
      skinMode: this.skinMode,
      voiceLang: this.voiceLang,
      alarm: this.alarm,
      modal: this.modal,
      playing: this.playing,
      muted: this.muted,
      mode: this.mode,
      message: this.message,
      speed: this.speed,
      view: this.camera.bounds(),
      cursor,
      peaks: {...this.peaks},
      ...(this.surrendered ? {surrendered: true} : {}),
      ...(this.mapName ? {mapName: this.mapName} : {}),
      ...(this.mapId !== 'training' ? {map: this.mapId} : {}),
    }
  }

  private say(text: string) { this.message = text; this.remaining = 2.3 }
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
    this.selection.choose(es, this.frame.entities, add)
    this.selected(es)
  }
  box(es: Entity[], add: boolean, workers: boolean) {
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
    if (es.length) this.feedback.play('select')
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
    if (id === 'army') return military(e)
    if (id === 'hq') {
      return e.kind === 'hq' ||
        e.kind === 'sc2_command_center' || e.kind === 'sc2_orbital_command' || e.kind === 'sc2_planetary_fortress' ||
        e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive' ||
        e.kind === 'sc2_nexus'
    }
    if (id === 'workers') return e.kind === 'worker' || isSc2WorkerKind(e.kind)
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
    let all = this.allies.filter(e => this.matchesQuick(e, id))
    if (!all.length) {
      this.feedback.play('error')
      return this.say('没有可用单位')
    }
    if (id === 'workers') all = [all.find(e => e.order === 'idle') ?? all.find(e => e.order !== 'build') ?? all[0]]
    const {x, y, w, h} = this.camera.bounds()
    const first = all[0]
    const visible = first.x > x + 55 && first.y > y + 90 && first.x < x + w - 55 && first.y < y + h - 60
    const focus = this.selection.includes(first) || id === 'hq' || (id !== 'army' && !visible)
    this.choose(all)
    if (id === 'workers') this.feedback.play('uiIdleWorker')
    if (focus) this.camera.look(all[0])
  }

  group(key: string, save: boolean, double = false) {
    if (save) {
      this.selection.save(key, this.frame.entities)
      this.feedback.play('uiGroup')
      return this.say('编队 ' + key + ' 已保存')
    }
    const items = this.selection.group(key, this.frame.entities)
    if (!items.length) return
    if (double) this.camera.look(items[0])
    this.choose(items)
  }

  debugMarine(team: 0 | 1, kind?: 'firebat'): void {
    if (this.opening || this.modal || this.frame.winner !== null || (team !== 0 && team !== 1)) return
    if (kind !== undefined && (kind !== 'firebat' || team !== 0)) return
    const {x, y, w, h} = this.camera.bounds()
    const offset = team === 1 ? Math.min(128, w * .32, h * .5) : 0
    this.start(false)
    this.mode = ''
    if (team === 0) this.selectDrop = kind ?? 'default'
    this.match.debugMarine?.(team, {x: x + w / 2 - offset, y: y + h / 2 - offset * .5}, kind)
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

  private issue(command: Omit<Command, 'ids'>) {
    const units = this.chosen.filter(e => e.team === 0)
    const ids = units.map(e => e.id)
    if (!ids.length || this.modal || this.frame.winner !== null) return
    this.start()
    this.match.command({...command, ids})
    if (!this.muted) this.voices?.input(command.action, units)
    this.mode = ''
  }

  private actionLockReason(id: string): string {
    const f = this.frame
    if (!f || typeof f.money !== 'number') return ''
    const owned = new Set(f.entities.filter(e => e.team === 0 && (e.build ?? 1) >= 1).map(e => e.kind))
    const ups = new Set(f.upgrades ?? [])

    if (id.startsWith('research:')) {
      const up = SC2_UPGRADES[id.slice(9)]
      if (!up) return ''
      if (up.prereqBuilding && !sc2PrereqMet([up.prereqBuilding], owned)) return '需' + D[up.prereqBuilding].name
      if (up.cost > f.money) return '晶矿不足'
      if (up.gas > (f.gas ?? 0)) return '高能瓦斯不足'
      return ''
    }

    if (id.startsWith('ability:')) {
      const abId = id.slice(8)
      const ab = SC2_ABILITIES[abId]
      if (!ab) return ''
      if (ab.reqUpgrade && !ups.has(ab.reqUpgrade)) return '需先研发' + (SC2_UPGRADES[ab.reqUpgrade]?.name ?? ab.reqUpgrade)
      if (ab.reqBuilding && !sc2PrereqMet([ab.reqBuilding], owned)) return '需' + D[ab.reqBuilding].name
      const sel = this.chosen
      if (sel.length > 0 && sel.every(u => (u.cooldowns?.[abId] ?? 0) > 0)) return '技能冷却中'
      if (ab.energy && sel.length > 0 && !sel.some(u => (u.energy ?? 0) >= ab.energy!)) return '能量不足'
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
      if (kind === 'ranger' && !owned.has('relay')) return '需供能塔'
      if (isSc2Kind(kind)) {
        const spec = SC2_TERRAN_STATS[kind]
        if (!sc2PrereqMet(spec.prereq, owned)) return '缺少前置建筑'
        if (spec.needsTechLab) {
          const hasTl = this.chosen.some(b => {
            if (b.addonId === undefined) return false
            const ad = f.entities.find(x => x.id === b.addonId)
            return ad?.kind === 'sc2_tech_lab' && (ad.build ?? 1) >= 1
          })
          if (!hasTl) return '需加挂科技实验室'
        }
        if (typeof f.pop === 'number' && typeof f.cap === 'number' && d.pop > 0 && f.pop + d.pop > f.cap) return '补给不足'
        if (d.cost > f.money) return '晶矿不足'
        if (spec.gas > (f.gas ?? 0)) return '高能瓦斯不足'
        return ''
      }
      if (kind === 'firebat' && f.gas !== undefined && 25 > f.gas) return '高能瓦斯不足'
      if (typeof f.pop === 'number' && typeof f.cap === 'number' && d.pop > 0 && f.pop + d.pop > f.cap) return '人口不足'
      if (d.cost > f.money) return f.gas !== undefined ? '晶矿不足' : '辉晶不足'
    }
    return ''
  }

  use(id: string) {
    if (id === 'mute') {
      this.muted = !this.muted
      if (this.muted) this.voices?.silence()
      this.feedback.mute(this.muted)
      if (!this.muted) this.feedback.play('click')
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
      if (id === 'pause' || id === 'help') return this.show('end')
      if (id === 'enemy') { this.feedback.play('uiMinimap'); return this.camera.look(mapLayout(this.mapId).homes[1]) }
      if (id === 'alarm') {
        if (this.alarm) { this.feedback.play('uiMinimap'); this.camera.look(this.alarm) }
        else this.feedback.play('error')
        return
      }
      if (id === 'hq') return this.quick('hq')
      return
    }
    if (id === 'help') return this.show(this.modal === 'help' ? '' : 'help')
    if (id === 'close') return this.show('')
    if (id === 'pause') return this.modal ? this.show('') : !this.playing ? this.start() : this.show('pause')
    if (this.modal) return
    if (id === 'start') return this.start()
    if (id === 'speed') {
      this.speed = this.speed === 1 ? 1.5 : this.speed === 1.5 ? 2 : 1
      this.feedback.play('click')
      return this.sync()
    }
    if (id === 'enemy') { this.feedback.play('uiMinimap'); return this.camera.look(mapLayout(this.mapId).homes[1]) }
    if (id === 'alarm') {
      if (this.alarm) { this.feedback.play('uiMinimap'); this.camera.look(this.alarm) }
      else this.feedback.play('error')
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
      if (lock) { this.feedback.play('error'); this.say(lock) }
      else this.feedback.play('uiAction')
      return this.issue({action: 'research', upgrade: id.slice(9)})
    }
    if (id.startsWith('ability:')) {
      const abilityId = id.slice(8)
      const spec = SC2_ABILITIES[abilityId]
      if (!spec) return
      const lock = this.actionLockReason(id)
      if (spec.targeting === 'instant') {
        if (lock) { this.feedback.play('error'); this.say(lock) }
        else this.feedback.play('uiAction')
        return this.issue({action: 'ability', ability: abilityId})
      }
      if (lock && this.mode !== id) {
        this.feedback.play('error')
        return this.say(lock)
      }
      this.mode = this.mode === id ? '' : id
      this.feedback.play(this.mode ? 'uiAction' : 'uiClose')
      return
    }
    const kind = id.split(':')[1] as Kind
    if (id.startsWith('train:')) {
      const lock = this.actionLockReason(id)
      if (lock) { this.feedback.play('error'); this.say(lock) }
      else this.feedback.play('uiCmd')
      return this.issue({action: 'train', kind})
    }
    if (id.startsWith('build:')) {
      if (D[kind].cost > this.frame.money) {
        this.feedback.play('error')
        return this.say(this.scenario === 'sc2' ? '晶矿不足' : '辉晶不足')
      }
      const gasReq = isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].gas : 0
      if (gasReq > (this.frame.gas ?? 0)) {
        this.feedback.play('error')
        return this.say('高能瓦斯不足')
      }
      if (isSc2Kind(kind) && typeof this.frame.money === 'number') {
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

    if (!mode) {
      if (D[first.kind].building && !first.flying) {
        const canRally = first.kind === 'hq' || first.kind === 'bay' || sc2TrainList(first.kind, this.rosterMode).length > 0
        if (!canRally) return
        mode = 'rally'
      } else if (hit?.team === 1) {
        mode = 'attack'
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

    if (mode.startsWith('build:')) {
      const kind = mode.slice(6) as Kind
      if (!siteAllowed(kind, p, this.frame.entities, 0, this.frame.map, this.frame.creep)) {
        this.feedback.play('error')
        const r = D[kind].r
        if (isGasExtractorKind(kind)) return this.say('请点选可见的空闲高能瓦斯泉')
        if (isSc2ZergKind(kind) && kind !== 'sc2_hatchery' && !isOnSc2Creep(p, this.frame.entities, this.frame.creep)) {
          return this.say('异虫建筑必须放置在菌毯范围内')
        }
        if (isSc2Kind(kind) && !isSc2ZergKind(kind as string) && !isGasExtractorKind(kind) && footprintTouchesSc2Creep(p, r, this.frame.entities, this.frame.creep)) {
          return this.say('无法在异虫菌毯上建造建筑')
        }
        if (isSc2ProtossKind(kind) && kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && !isInSc2PowerMatrix(p, this.frame.entities, 0)) {
          return this.say('星灵建筑必须放置在水晶塔灵能矩阵内')
        }
        return this.say('请选择视野内的平坦空地')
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
      if (mode === 'advance' && hit?.team === 1) mode = 'attack'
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
    this.ping = {...p, age: 0, bad: ['advance', 'attack', 'push'].includes(mode) || mode.startsWith('ability:')}
  }
}
