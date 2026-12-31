import {FACTIONS} from '../units/sc2-terran.ts'
import {CARRIER_HANGAR,sc2HasAmbushBurrow} from '../units/sc2-autocast.ts'
import {stepCamp} from './crosscraft/map-setup.ts'
import {stepCrossAi} from './crosscraft/opponent.ts'
import { hashMix, hashStr, quantizeNetNumber } from '../units/det-math.ts'
import {
  W, H, HZ, D, MEDIC, DEATH_VISION_TICKS, homes, bays, ores, ALL_DEATH_TYPES, gmAllowsUpgrade, isCombatTeam, isDeployableUnitKind, military, parseGmTechCommand, parseStarCraftCheat, terrainLab,
  type AiDebugAction, type AiProfile, type Command, type DamageKind, type DeathType, type GmTechCommand, type Pos, type Kind, type Frame, type Scenario, type MapId, type MatchSeatSpec, type RosterMode, type Sc2Race,
} from './shared.ts'
import { distance } from './path.ts'
import { MISSILE_PODS } from '../units/missile-pods.ts'
import type { Actor } from './actor.ts'
import { World } from './world.ts'
import { MatchWeather } from './battle-weather.ts'
import { WeatherPlanner } from './weather-planner.ts'
import { Movement } from './movement.ts'
import { stepMedic } from './medic.ts'
import { Economy } from './economy.ts'
import { Combat } from './combat.ts'
import { Orders } from './orders.ts'
import { Observer } from './observer.ts'
import { Opponent } from './opponent.ts'
import { Sc2Engine } from './sc2-economy.ts'
import { Sc2Combat } from './sc2-combat.ts'
import { Sc2Opponent } from './sc2-opponent.ts'
import { setupStorm } from './storm-setup.ts'
import { setupLocal } from './local-setup.ts'
import { setupCoastal } from './coastal-setup.ts'
import type { CampaignDriver } from './campaign-driver.ts'

/** Single clock, fixed order of operations. No rule depends on display frame rate. */
export class Sim {
  private debugLoss = false
  private classicAiEnabled = true
  private readonly drops: {team: 0 | 1, at: Pos, kind?: Kind}[] = []
  private readonly world: World
  private readonly movement: Movement
  private readonly economy: Economy
  private readonly combat: Combat
  private readonly orders: Orders
  private readonly sc2Engine?: Sc2Engine
  private readonly sc2Combat?: Sc2Combat
  private readonly sc2Opponent?: Sc2Opponent
  private readonly sc2Opponents = new Map<number, Sc2Opponent>()
  private readonly campaignDriver?: CampaignDriver
  private readonly observer = new Observer()
  private readonly opponent: Opponent

  constructor(
    scenario: Scenario = 'classic',
    map: MapId = 'training',
    rosterMode: RosterMode = 'custom',
    playerRace: Sc2Race = 'terran',
    aiRace: Sc2Race = 'terran',
    aiProfile: AiProfile = 'full',
    campaignDriver?: CampaignDriver,
    seats?: readonly MatchSeatSpec[],
    // Bare classic/training simulations replay the original flat-map rules.
    weatherMode: 'dynamic' | 'legacy' = scenario === 'classic' && map === 'training' ? 'legacy' : 'dynamic',
    weatherSeed?: number,
    localDuel = false,
  ) {
    this.campaignDriver = campaignDriver
    const effectiveScenario: Scenario = seats && seats.length > 0 ? 'sc2' : scenario
    this.world = new World(map, effectiveScenario, rosterMode, playerRace, aiRace, '04A', seats, localDuel)
    if (weatherMode === 'dynamic' && !campaignDriver && map !== 'lab') {
      this.world.weather = new MatchWeather(this.world.creep, new WeatherPlanner(map, weatherSeed))
    }
    this.movement = new Movement(this.world)
    this.economy = new Economy(this.world, this.movement)
    this.combat = new Combat(this.world, this.movement)
    this.orders = new Orders(this.world, this.economy, this.movement)
    const opponentProfile = localDuel ? seats?.find(s => s.team === 1)?.aiProfile ?? aiProfile : aiProfile
    const enemyActive = this.world.multiSeat || opponentProfile !== 'none'
    this.classicAiEnabled = !this.world.multiSeat && enemyActive
    this.opponent = new Opponent(this.classicAiEnabled)

    // Each drill site starts with normal worker sight. Moving or losing the
    // worker removes that sight just as it does at the main base.
    if (map === 'lab') {
      const worker = effectiveScenario !== 'sc2' ? 'worker' : playerRace === 'zerg' ? 'sc2_drone' : playerRace === 'protoss' ? 'sc2_probe' : 'sc2_scv'
      for (const site of [terrainLab.tree, terrainLab.road]) {
        // Stay here until ordered away, including when idle workers normally
        // return to the mineral line after a short delay.
        this.add(worker, 0, site.worker).enqueue({action:'hold'})
      }
    }

    if (effectiveScenario === 'sc2') {
      this.sc2Engine = new Sc2Engine(this.world, this.movement)
      this.sc2Combat = new Sc2Combat(this.world, this.movement)
      if (this.world.multiSeat) {
        for (const seat of this.world.seats) {
          if (seat.kind === 'ai' && seat.aiProfile !== 'none') {
            this.sc2Opponents.set(seat.team, new Sc2Opponent(seat.aiProfile, seat.team))
          }
        }
        this.sc2Opponent = this.sc2Opponents.values().next().value ?? new Sc2Opponent('none', 1)
      } else {
        this.sc2Opponent = new Sc2Opponent(this.campaignDriver ? 'none' : opponentProfile, 1)
      }
      if (this.campaignDriver) {
        this.world.customVictory = true
        this.world.campaignHooks = {
          onUnitConstructed: a => this.campaignDriver?.onUnitConstructed?.(a),
          onUnitTrained: (a, p) => this.campaignDriver?.onUnitTrained?.(a, p),
          onPlayerPropChanged: (t, prop) => this.campaignDriver?.onPlayerPropChanged?.(t, prop),
        }
        this.campaignDriver.init(this.world, this.sc2Engine)
        this.world.refresh()
      } else {
        this.sc2Engine.setupMatch(enemyActive)
        this.world.creep.seedOpeningSources(this.world.actors)
      }
      return
    }

    if (map === 'local' || map === 'ashes' || map === 'lab') { setupLocal(this.world, this.economy, scenario, enemyActive); return }
    if (map === 'storm') { setupStorm(this.world, this.economy, scenario); this.refresh(); return }
    if (map === 'coastal') { setupCoastal(this.world, this.economy, scenario); this.refresh(); return }
    const fields = ores.map(p => this.add('ore', 2, p))
    for (const team of [0, 1]) {
      const local = (x: number, y: number) => team ? {x: W - x, y: H - y} : {x, y}
      const h = homes[team]
      this.add('hq', team, h)
      this.add('bay', team, bays[team])
      for (let j = 0; j < 5; j++) {
        const ore = fields[2 * j + team]
        const worker = this.add('worker', team, {x: (ore.x + h.x) * .5, y: (ore.y + h.y) * .5})
        if (team === 0 || enemyActive) this.economy.harvest(worker, ore)
      }
      this.add('striker', team, local(720, 1170)).angle = team ? -2.51 : .63
      this.add('striker', team, local(799, 1152)).angle = team ? -2.51 : .63
      this.add('ranger', team, local(764, 1208)).angle = team ? -2.51 : .63
    }
    if (scenario === 'training') {
      for (const y of [1080, 1140, 1200]) this.add('firebat', 0, {x: 900, y}).angle = 0
    }
    this.refresh()
  }

  get tick(): number { return this.world.tick }
  get winner(): number | null { return this.world.winner }
  get winnerSide(): 0 | 1 | null { return this.world.winnerSide }
  get activeTeams(): readonly number[] { return this.world.activeTeams }
  get multiSeat(): boolean { return this.world.multiSeat }

  flushEvents(): void {
    this.world.events.length = 0
    this.world.clearNote()
  }

  command(raw: Command, team = 0): void {
    if (this.world.defeatedTeams.has(team)) return
    const c: Command = {
      ...raw,
      ...(typeof raw.x === 'number' && Number.isFinite(raw.x) ? {x: quantizeNetNumber(raw.x)} : {}),
      ...(typeof raw.y === 'number' && Number.isFinite(raw.y) ? {y: quantizeNetNumber(raw.y)} : {}),
    }
    if (this.sc2Engine) {
      this.sc2Engine.issue(c, team)
      if (this.campaignDriver?.onActorOrder) {
        for (const id of c.ids) {
          const a = this.world.find(id)
          if (a && a.team === team) this.campaignDriver.onActorOrder(a, c)
        }
      }
    } else {
      this.orders.issue(c, team)
    }
  }

  /** Fast 32-bit deterministic simulation state checksum for lockstep verification & hot-switch checks. */
  stateHash(): number {
    const w = this.world
    let h = 0x811c9dc5
    h = hashMix(h, w.tick)
    h = hashMix(h, w.nextActorId)
    h = hashMix(h, w.winner === null ? -1 : w.winner)
    h = hashMix(h, w.winnerSide === null ? -1 : w.winnerSide)
    for (const t of w.activeTeams) {
      h = hashMix(h, t)
      h = hashMix(h, Math.round((w.money[t] ?? 0) * 16))
      h = hashMix(h, Math.round((w.gas[t] ?? 0) * 16))
      if (w.rules === 'warcraft') h = hashMix(h,w.pendingIncomeTenths(t))
      h = hashMix(h, w.kills[t] ?? 0)
      h = hashMix(h, w.defeatedTeams.has(t) ? 1 : 0)
    }
    if (w.weather) {
      const ws = w.weather.snapshot()
      h = hashStr(h, ws.kind)
      h = hashMix(h, Math.round(ws.intensity * 1000))
      h = hashMix(h, Math.round(ws.snowCover * 10000))
      h = hashMix(h, Math.round(ws.windDirection * 10))
    }
    h = hashMix(h, w.actors.length)
    for (let i = 0; i < w.actors.length; i++) {
      const a = w.actors[i]
      h = hashMix(h, a.id)
      h = hashMix(h, a.team)
      h = hashStr(h, a.kind)
      h = hashMix(h, Math.round(a.x * 16))
      h = hashMix(h, Math.round(a.y * 16))
      h = hashMix(h, Math.round(a.hp * 16))
      h = hashMix(h, Math.round(a.shields * 16))
      h = hashMix(h, Math.round(a.energy * 16))
      h = hashMix(h, Math.round(a.build * 1000))
      h = hashMix(h, Math.round(a.angle * 1000))
      h = hashMix(h, a.focus ?? -1)
      if (a.sc2Autocast) {
        for (const [id,enabled] of Object.entries(a.sc2Autocast).sort(([left],[right]) => left < right ? -1 : left > right ? 1 : 0)) {
          h = hashMix(hashStr(h,id),Number(enabled))
        }
      }
      if (a.kind === 'sc2_carrier') {
        h = hashMix(hashMix(h,a.interceptorStock ?? CARRIER_HANGAR.initial),a.interceptorBuildTicks)
        for (const id of a.interceptorIds) h = hashMix(h,id)
      }
      if (sc2HasAmbushBurrow(a.kind) || a.kind === 'sc2_widow_mine') h = hashMix(h,Number(a.burrowed))
      if (a.kind === 'sc2_cyclone') h = hashMix(hashMix(h,a.lockTargetId ?? -1),a.lockTicks)
      if (a.kind === 'sc2_immortal') h = hashMix(hashMix(h,a.barrierTicks),Math.round(a.barrierHp * 16))
      if (w.rules && (a.kind==='sc2_hatchery' || a.kind==='sc2_lair' || a.kind==='sc2_hive')) {
        h=hashMix(hashMix(h,a.larvaTicks),a.injectTicks)
      }
      if (w.rules && a.kind.startsWith('wc3_')) {
        h = hashMix(hashMix(hashMix(h,a.militiaTicks),a.sacrificeTicks),a.sacrificeId ?? -1)
        h = hashMix(hashMix(h,a.shadowTicks),Number(a.shadowHold))
        h = hashMix(h,Math.round(a.unsummoning*16))
        h = hashMix(h,Number(a.startingHall))
        h = hashMix(h,a.eatTreeTicks)
        h = hashMix(hashMix(h,a.rootTicks),Number(a.autoRepair))
        h = hashMix(h,Number(a.preferAir))
      }
      if (w.rules && a.freeRecruit) h = hashStr(h,a.freeRecruit)
      if (w.rules && (a.harvester || a.hostGeyserId !== undefined || a.kind === 'sc2_geyser')) {
        h = hashMix(h,a.harvester?.boundSlot ?? -1)
        if (a.harvester?.boundSource) h = hashStr(h,a.harvester.boundSource)
        h = hashMix(h,a.harvester?.mine ?? -1)
        h = hashMix(h,a.entangledBy ?? -1)
        h = hashMix(h,a.geyserReserve)
        h = hashMix(h,a.goldReadyAt)
        h = hashMix(h,Number(a.harvester?.chopping))
        if(a.harvester?.lastSource) h=hashStr(h,a.harvester.lastSource)
      }
    }
    if (w.rules) {
      h = hashStr(h, w.rules)
      for (const team of w.activeTeams) {
        h = hashStr(h, w.teamRaces[team])
        for (const tech of w.upgrades[team]) h = hashStr(h, tech)
      }
      h = w.blight.stateHash(h)
      h = w.heroes.stateHash(h)
      if (this.sc2Combat) h = this.sc2Combat.stateHash(h)
    }
    return h >>> 0
  }

  skipCinematic(): void {
    this.campaignDriver?.onSkipCinematic?.()
  }

  callMercenary(mercId: string): void {
    this.campaignDriver?.onCallMercenary?.(mercId)
  }

  saveCheckpoint(label?: string): boolean {
    return this.campaignDriver?.saveCheckpoint?.(label) ?? false
  }

  loadCheckpoint(): boolean {
    return this.campaignDriver?.loadCheckpoint?.() ?? false
  }

  frame(team = 0, opts?: {preserveEvents?: boolean; connectedTeams?: ReadonlySet<number>}): Frame {
    const f = this.observer.frame(this.world, team, opts)
    if (this.sc2Engine && this.sc2Engine.hazardZones.length > 0) {
      const hz = this.sc2Engine.hazardZones
        .filter(z => this.world.sharesVision(team, z.team) || this.world.sees(team, z))
        .map(z => ({
          kind: z.kind,
          x: z.x,
          y: z.y,
          r: z.r,
          team: z.team,
          progress: Number(Math.max(0, Math.min(1, 1 - z.ticksLeft / Math.max(1, z.totalTicks))).toFixed(3)),
        }))
      if (hz.length) f.hazardZones = hz
    }
    if (!this.world.multiSeat) {
      if (this.sc2Opponent) f.aiDebug = this.sc2Opponent.snapshot(this.world, 1)
      else if (!this.classicAiEnabled) {
        f.aiDebug = {
          profile: 'none',
          aiActive: false,
          aiRace: 'terran',
          tacticalEnabled: false,
          macroEnabled: false,
          waveState: 'gather',
          squadSize: 0,
          armySize: this.world.actors.filter(a => a.team === 1 && a.hp > 0 && a.ready && military(a)).length,
          enemyAirSeen: false,
          enemyCloakSeen: false,
          knownBases: 0,
          techUnlocked: 0,
        }
      }
    }
    if (this.campaignDriver) {
      f.campaign = this.campaignDriver.snapshot()
    }
    return f
  }
  surrender(team = 0): void {
    if (this.world.winner !== null) return
    if (!this.world.multiSeat) {
      if (team === 0 || team === 1) this.world.winner = 1 - team
      return
    }
    if (!isCombatTeam(team) || this.world.defeatedTeams.has(team)) return
    this.world.defeatedTeams.add(team)
    this.sc2Engine?.haltTeamOperations(team)
    const seat = this.world.seats.find(s => s.team === team)
    if (seat) this.world.broadcastNote(`${seat.name} 已投降退出战斗`)
    this.checkMultiSeatVictory()
  }

  private checkMultiSeatVictory(): void {
    const w = this.world
    if (!w.multiSeat || w.winner !== null || w.cheats.stayingAlive || w.customVictory) return
    const side0Alive = w.seats.some(s => s.side === 0 && !w.defeatedTeams.has(s.team))
    const side1Alive = w.seats.some(s => s.side === 1 && !w.defeatedTeams.has(s.team))
    if (!side0Alive || !side1Alive) {
      w.winnerSide = side0Alive ? 0 : 1
      w.winner = w.winnerSide
    }
  }

  debugMarine(team: 0 | 1, at: Pos, kind?: Kind, count = 1): void {
    if (this.winner !== null || (team !== 0 && team !== 1) || !Number.isFinite(at?.x) || !Number.isFinite(at?.y)) return
    if (kind !== undefined && !isDeployableUnitKind(kind)) return
    const total = Math.max(1, Math.min(12, Math.floor(Number.isFinite(count) ? count : 1)))
    for (let i = 0; i < total; i++) {
      this.drops.push({team, at: {x: at.x, y: at.y}, kind})
    }
  }

  private executeTechCommand(cmd: GmTechCommand): void {
    const w = this.world
    if (cmd.kind === 'upgrade' && !gmAllowsUpgrade(cmd.id, this.sc2Engine ? w.rosterFor(0) : undefined, w.marauderKit)) {
      w.note = cmd.id === 'concussive_shells'
        ? '震撼弹仅适用于星际 II 原版编制'
        : cmd.id === 'marauder_mirror_armor'
          ? `镜面装甲仅供旧版砧式铁卫使用，${MISSILE_PODS.name} 04A 无法装备`
          : '「' + cmd.nameZh + '」仅适用于星际对局的自定义编制'
      return
    }
    if (!this.sc2Engine) {
      if (cmd.kind === 'finish_active') {
        let done = 0
        for (const a of w.actors.slice()) {
          if (a.team !== 0 || a.hp <= 0) continue
          if (!a.ready) { a.started = true; a.build = 1; a.hp = a.maxHp; done++ }
          while (a.factory && a.factory.jobs.length > 0) { this.economy.produce(a); done++ }
        }
        w.refresh()
        w.note = done > 0 ? `Cheat Enabled · 已立即秒完 ${done} 项在建/在产队列` : '当前没有进行中的建造或产兵任务'
        return
      }
      w.cheats.freeTech = true
      w.note = 'Cheat Enabled · 已解锁当前模式科技限制（游隼战车无需供能塔）'
      return
    }

    const raceTitle = FACTIONS
    switch (cmd.kind) {
      case 'all': {
        const added = this.sc2Engine.unlockAllUpgrades(0)
        w.note = added > 0
          ? `Cheat Enabled · 已解锁全部兵种技能与 Lv.3 满级攻防护盾（新增 ${added} 项）`
          : 'Cheat Enabled · 全部兵种技能与 Lv.3 攻防护盾均已处于满级'
        return
      }
      case 'abilities': {
        const added = this.sc2Engine.unlockUnitAbilities(0)
        w.note = added > 0
          ? `Cheat Enabled · Medieval Man（已解锁 ${added} 项兵种技能与被动，攻防等级保持不变）`
          : 'Cheat Enabled · 全部兵种主动技能与专属被动均已解锁'
        return
      }
      case 'combat_step': {
        const {unlocked, maxTier} = this.sc2Engine.stepUpgradeChains(0)
        w.note = unlocked > 0
          ? `Cheat Enabled · Something For Nothing（全系武器/护甲/护盾已升至 Lv.${maxTier}）`
          : 'Cheat Enabled · 全系武器、护甲与护盾已达最高级 Lv.3'
        return
      }
      case 'combat_max': {
        const {unlocked} = this.sc2Engine.stepUpgradeChains(0, {max: true})
        w.note = unlocked > 0
          ? 'Cheat Enabled · 已将全系武器、护甲与护盾直达最高级 Lv.3'
          : 'Cheat Enabled · 全系武器、护甲与护盾已处于最高级 Lv.3'
        return
      }
      case 'weapons_max': {
        const {unlocked} = this.sc2Engine.stepUpgradeChains(0, {category: 'weapon', max: true})
        w.note = unlocked > 0
          ? 'Cheat Enabled · 已将全系武器攻击直达 Lv.3'
          : 'Cheat Enabled · 全系武器攻击已处于 Lv.3'
        return
      }
      case 'armor_max': {
        const {unlocked} = this.sc2Engine.stepUpgradeChains(0, {category: 'defense', max: true})
        w.note = unlocked > 0
          ? 'Cheat Enabled · 已将全系护甲与等离子护盾直达 Lv.3'
          : 'Cheat Enabled · 全系护甲与等离子护盾已处于 Lv.3'
        return
      }
      case 'race_all': {
        const added = this.sc2Engine.unlockAllUpgrades(0, cmd.race)
        w.note = added > 0
          ? `Cheat Enabled · 已解锁「${raceTitle[cmd.race]}」全套技能与 Lv.3 攻防（新增 ${added} 项）`
          : `Cheat Enabled · 「${raceTitle[cmd.race]}」全套技能与 Lv.3 攻防均已解锁`
        return
      }
      case 'finish_active': {
        const count = this.sc2Engine.finishActiveWork(0)
        const blocked = w.actorsForTeam(0).some(a=>a.hp>0 && a.kind.startsWith('wc3_') &&
          (a.factory?.progress===1 || (a.morphTarget && a.morphTicks===0) || (!a.ready && !a.started)))
        w.note = blocked
          ? 'Cheat Enabled · 已完成 ' + count + ' 项，余下任务等待出口或施工空间'
          : count > 0
          ? `Cheat Enabled · 已秒完我方 ${count} 项在建建筑、在研科技与孵化队列`
          : 'Cheat Enabled · 当前没有进行中的建造、研发或孵化任务'
        return
      }
      case 'enemy_all': {
        const added = this.sc2Engine.unlockAllUpgrades(1)
        w.note = added > 0
          ? `Cheat Enabled · 已为敌方电脑解锁全套技能与 Lv.3 满攻防（新增 ${added} 项）`
          : 'Cheat Enabled · 敌方电脑全套科技已处于满级'
        return
      }
      case 'upgrade': {
        const fresh = this.sc2Engine.unlockUpgradeById(0, cmd.id)
        w.note = fresh
          ? `Cheat Enabled · 已快速解锁科技「${cmd.nameZh}」`
          : `Cheat Enabled · 科技「${cmd.nameZh}」已处于解锁状态`
        return
      }
      case 'chain': {
        const res = this.sc2Engine.stepSingleChain(0, cmd.key, cmd.mode === 'max')
        if (!res) return
        w.note = res.newlyUnlocked
          ? `Cheat Enabled · 「${res.nameZh}」已提升至 Lv.${res.level}`
          : `Cheat Enabled · 「${res.nameZh}」已达最高级 Lv.3`
        return
      }
    }
  }

  debugCheat(rawCode: string): void {
    const trimmed = typeof rawCode === 'string' ? rawCode.trim() : ''
    if (!trimmed) return
    if (this.campaignDriver?.onPlayerChat?.(0, trimmed)) return
    const techCmd = parseGmTechCommand(trimmed)
    if (techCmd) {
      this.executeTechCommand(techCmd)
      return
    }
    const spec = parseStarCraftCheat(trimmed)
    if (!spec) {
      this.world.note = '未识别的星际秘籍或科技名：' + trimmed.slice(0, 36)
      return
    }
    const w = this.world
    switch (spec.id) {
      case 'show_me_the_money':
        w.money[0] += 10000
        w.gas[0] += 10000
        w.note = w.scenario === 'sc2'
          ? 'Cheat Enabled · Show Me The Money（+10,000 晶矿与瓦斯）'
          : 'Cheat Enabled · Show Me The Money（+10,000 辉晶）'
        return
      case 'whats_mine_is_mine':
        w.money[0] += 500
        w.note = w.scenario === 'sc2'
          ? 'Cheat Enabled · Whats Mine Is Mine（+500 晶矿）'
          : 'Cheat Enabled · Whats Mine Is Mine（+500 辉晶）'
        return
      case 'breathe_deep':
        w.gas[0] += 500
        w.note = 'Cheat Enabled · Breathe Deep（+500 高能瓦斯）'
        return
      case 'black_sheep_wall':
        w.cheats.mapRevealed = !w.cheats.mapRevealed
        w.note = w.cheats.mapRevealed
          ? 'Cheat Enabled · Black Sheep Wall（全图迷雾透视与反隐已开启）'
          : 'Cheat Disabled · Black Sheep Wall（战争迷雾已恢复）'
        return
      case 'operation_cwal':
        w.cheats.fastBuild = !w.cheats.fastBuild
        w.note = w.cheats.fastBuild
          ? 'Cheat Enabled · Operation CWAL（20 倍极速建造与研发已开启）'
          : 'Cheat Disabled · Operation CWAL（建造速度恢复正常）'
        return
      case 'power_overwhelming':
        w.cheats.godMode = !w.cheats.godMode
        for (const a of w.actors) {
          if (a.team === 0 && a.hp > 0) a.godMode = w.cheats.godMode
        }
        w.note = w.cheats.godMode
          ? 'Cheat Enabled · Power Overwhelming（我方全体无敌已开启）'
          : 'Cheat Disabled · Power Overwhelming（我方无敌已关闭）'
        return
      case 'food_for_thought':
        w.cheats.ignoreSupply = !w.cheats.ignoreSupply
        w.note = w.cheats.ignoreSupply
          ? 'Cheat Enabled · Food For Thought（无视补给上限已开启）'
          : 'Cheat Disabled · Food For Thought（补给上限恢复正常）'
        return
      case 'modify_the_phase_variance':
        w.cheats.freeTech = !w.cheats.freeTech
        w.note = w.cheats.freeTech
          ? 'Cheat Enabled · Modify The Phase Variance（无视科技树限制已开启）'
          : 'Cheat Disabled · Modify The Phase Variance（科技树限制已恢复）'
        return
      case 'the_gathering':
        w.cheats.freeCast = !w.cheats.freeCast
        if (w.cheats.freeCast) {
          for (const a of w.actors) {
            if (a.team !== 0 || a.hp <= 0) continue
            if (a.maxEnergy > 0) a.energy = a.maxEnergy
            a.abilityCds.clear()
            a.sc2Data?.abilCooldownGameSec.clear()
          }
        }
        w.note = w.cheats.freeCast
          ? 'Cheat Enabled · The Gathering（无限能量与技能零冷却已开启）'
          : 'Cheat Disabled · The Gathering（能量与冷却恢复正常）'
        return
      case 'something_for_nothing':
        this.executeTechCommand({kind: 'combat_step'})
        return
      case 'medieval_man':
        this.executeTechCommand({kind: 'abilities'})
        return
      case 'staying_alive':
        w.cheats.stayingAlive = !w.cheats.stayingAlive
        w.note = w.cheats.stayingAlive
          ? 'Cheat Enabled · Staying Alive（已锁定对局不判胜负）'
          : 'Cheat Disabled · Staying Alive（恢复正常胜负判定）'
        return
      case 'there_is_no_cow_level':
        if (w.winner === null) {
          w.winner = 0
          w.note = 'Cheat Enabled · There Is No Cow Level（直接获胜）'
        }
        return
      case 'game_over_man':
        if (w.winner === null) {
          w.winner = 1
          w.note = 'Cheat Enabled · Game Over Man（直接战败）'
        }
        return
    }
  }

  debugAi(action: AiDebugAction): void {
    if (this.winner !== null) return
    if (this.world.rules && this.sc2Engine && this.sc2Opponent &&
        (action.startsWith('assign_ai:') || action.startsWith('set_profile:') ||
         action === 'toggle_tactical' || action === 'toggle_macro')) {
      const ai = this.sc2Opponents.get(1) ?? this.sc2Opponent
      if (action.startsWith('assign_ai:') && action.split(':')[1] !== this.world.teamRaces[1] && !action.endsWith(':none')) {
        this.world.note = '七族对战请在整备页或兵种与配音面板切换阵营并开始新局'
        return
      }
      let profile = action.split(':').at(-1) as AiProfile
      if (action.startsWith('toggle_')) {
        const tactical = action === 'toggle_tactical' ? !ai.tacticalEnabled : ai.tacticalEnabled
        const macro = action === 'toggle_macro' ? !ai.macroEnabled : ai.macroEnabled
        profile = tactical ? (macro ? 'full' : 'tactical') : (macro ? 'macro' : 'none')
      }
      if (!['none','full','aggressive','tactical','macro'].includes(profile)) return
      ai.resetBrain(profile,this.world.tick)
      if (profile === 'none') this.sc2Engine.haltTeamOperations(1)
      return
    }
    if (action.startsWith('assign_ai:')) {
      const parts = action.split(':')
      const race = (parts[1] === 'zerg' || parts[1] === 'protoss' ? parts[1] : 'terran') as Sc2Race
      const profile = (['none', 'full', 'aggressive', 'tactical', 'macro'].includes(parts[2]) ? parts[2] : 'full') as AiProfile
      if (this.sc2Opponent && this.sc2Engine) {
        if (this.world.teamRaces[1] !== race) {
          const autoHarvest = profile === 'full' || profile === 'aggressive' || profile === 'macro'
          this.sc2Engine.respawnEnemyCamp(race, autoHarvest)
          this.sc2Opponent.resetBrain(profile, this.world.tick)
          if (profile !== 'none') this.sc2Opponent.setProfile(profile, this.world, this.sc2Engine)
        } else {
          this.sc2Opponent.setProfile(profile, this.world, this.sc2Engine)
        }
      } else {
        this.classicAiEnabled = profile !== 'none'
        if (this.classicAiEnabled) this.startClassicWorkersAndOpponent()
      }
      return
    }
    if (action.startsWith('set_profile:')) {
      const raw = action.slice(12)
      const profile = (['none', 'full', 'aggressive', 'tactical', 'macro'].includes(raw) ? raw : 'full') as AiProfile
      if (this.sc2Opponent && this.sc2Engine) {
        this.sc2Opponent.setProfile(profile, this.world, this.sc2Engine)
      } else {
        this.classicAiEnabled = profile !== 'none'
        if (this.classicAiEnabled) this.startClassicWorkersAndOpponent()
      }
      return
    }
    if (action === 'toggle_tactical') {
      if (this.sc2Opponent && this.sc2Engine) {
        this.sc2Opponent.tacticalEnabled = !this.sc2Opponent.tacticalEnabled
        this.sc2Opponent.syncProfileFromToggles(this.world, this.sc2Engine)
      }
      return
    }
    if (action === 'toggle_macro') {
      if (this.sc2Opponent && this.sc2Engine) {
        this.sc2Opponent.macroEnabled = !this.sc2Opponent.macroEnabled
        this.sc2Opponent.syncProfileFromToggles(this.world, this.sc2Engine)
      } else {
        this.classicAiEnabled = !this.classicAiEnabled
        if (this.classicAiEnabled) this.startClassicWorkersAndOpponent()
      }
      return
    }
    if (action === 'fill_energy') {
      for (const a of this.world.actors) {
        if (a.hp <= 0 || (a.team !== 0 && a.team !== 1)) continue
        if (a.maxEnergy > 0) a.energy = a.maxEnergy
        a.abilityCds.clear()
        a.sc2Data?.abilCooldownGameSec.clear()
        a.cooldown = 0
        a.cooldownAir = 0
      }
      return
    }
    if (action === 'unlock_all_tech') {
      if (this.sc2Engine) {
        this.sc2Engine.unlockAllUpgrades(0)
        this.sc2Engine.unlockAllUpgrades(1)
      }
      return
    }
    if (action === 'force_attack') {
      if (this.sc2Opponent && this.sc2Engine) {
        this.sc2Opponent.forceAttack(this.world, this.sc2Engine, 1)
      } else {
        const ids = this.world.actors.filter(a => a.team === 1 && a.hp > 0 && a.ready && military(a)).map(a => a.id)
        if (ids.length) this.orders.issue({action: 'advance', ids, ...homes[0]}, 1)
      }
      return
    }
    if (action === 'force_retreat') {
      if (this.sc2Opponent && this.sc2Engine) {
        this.sc2Opponent.forceRetreat(this.world, this.sc2Engine, 1)
      } else {
        const ids = this.world.actors.filter(a => a.team === 1 && a.hp > 0 && a.ready && military(a)).map(a => a.id)
        if (ids.length) this.orders.issue({action: 'move', ids, ...homes[1]}, 1)
      }
    }
  }

  private startClassicWorkersAndOpponent(): void {
    this.opponent.activateAt(this.world.tick)
    const oresList = this.world.actors.filter(a => a.kind === 'ore' && a.hp > 0)
    const enemyHq = this.world.actors.find(a => a.team === 1 && a.kind === 'hq' && a.hp > 0)
    if (oresList.length && enemyHq) {
      const near = oresList.slice().sort((a, b) => distance(a, enemyHq) - distance(b, enemyHq)).slice(0, 5)
      let i = 0
      for (const w of this.world.actors) {
        if (w.team === 1 && w.kind === 'worker' && w.hp > 0 && !w.order) {
          this.economy.harvest(w, near[i++ % near.length])
        }
      }
    }
    this.opponent.think(this.world, this.orders)
  }

  private deployMarine(team: 0 | 1, at: Pos, requested?: Kind): void {
    const w = this.world
    const race = w.teamRaces[team]
    const kind: Kind = requested ?? (w.scenario === 'sc2'
      ? (race === 'zerg' ? 'sc2_zergling' : race === 'protoss' ? 'sc2_zealot' : 'sc2_marine')
      : 'marine')
    const isFlying = w.spawnsFlying(kind, team)
    let p: Pos
    if (isFlying) {
      p = w.airSpawn(kind, at)
      if (!w.sees(0, at) || !w.sees(0, p) || distance(at, p) > 168) {
        w.note = '请将镜头移到己方视野内的空地'
        return
      }
    } else {
      p = this.movement.spawn(kind, team, {...at})
      const maxSpan = requested !== undefined ? 168 : 112
      if (!w.sees(0, at) || !w.sees(0, p) || distance(at, p) > maxSpan || !w.nav.clear(p, p) ||
          w.actors.some(e => e.hp > 0 && !e.flying && distance(e, p) < D[e.kind].r + D[kind].r)) {
        w.note = '请将镜头移到己方视野内的空地'
        return
      }
    }
    const m = w.add(kind, team, p)
    m.angle = m.hullAngle = team ? -Math.PI / 2 : Math.PI * .4
    if (team === 1) this.sc2Opponent?.registerGmSpawn(m.id)
  }

  // Local GM action only. It is deliberately outside the player/AI order
  // protocol. Resolve on the next fixed step so tick zero remains a reset.
  debugDeath(ids: readonly number[], cause: DamageKind, deathType?: DeathType): void {
    if (this.winner !== null || !Array.isArray(ids) || !['impact', 'fire', 'explosive'].includes(cause)) return
    if (deathType !== undefined && !ALL_DEATH_TYPES.includes(deathType)) return
    const selected = new Set(ids)
    for (const actor of this.world.actors) {
      if (!selected.has(actor.id) || actor.hp <= 0 || actor.team === 2 || actor.damage >= actor.hp + actor.shields) continue
      if (actor.team !== 0 && !this.world.sees(0, actor)) continue
      actor.barrierTicks = 0
      actor.barrierHp = 0
      actor.accumulateDamage(actor.hp + actor.shields, cause, deathType, true)
      this.debugLoss = true
    }
  }

  // Scenario setup only. The command protocol cannot spawn entities or bypass production.
  private add(kind: Kind, team: number, p: Pos): Actor { return this.world.add(kind, team, p) }
  private refresh(): void { this.world.refresh() }

  step(): void {
    if (this.world.winner !== null) return
    this.world.tick++
    this.world.weather?.step(this.world.tick)
    for (let i = this.world.visionRemnants.length - 1; i >= 0; i--) {
      if (--this.world.visionRemnants[i].ticksLeft <= 0) {
        this.world.visionRemnants.splice(i, 1)
      }
    }
    if (this.debugLoss) {
      this.debugLoss = false
      this.resolve()
      if (this.world.winner !== null) return
    }
    for (const drop of this.drops) this.deployMarine(drop.team, drop.at, drop.kind)
    this.drops.length = 0
    if (this.sc2Engine && this.sc2Combat && this.sc2Opponent) {
      this.world.creep.step(this.world.actors)
      this.sc2Engine.stepTimers()
      if (this.world.rules) {
        this.world.blight.step(this.world)
        this.sc2Combat.stepWeapons()
        this.world.heroes.step()
        if (this.campaignDriver) {
          this.campaignDriver.step(this.world, this.sc2Engine)
        } else if (this.world.multiSeat) {
          for (const [team,ai] of this.sc2Opponents) {
            if (!this.world.defeatedTeams.has(team)) stepCrossAi(this.world,this.sc2Engine,team,ai.profile)
          }
        } else stepCrossAi(this.world,this.sc2Engine,1,this.sc2Opponent.profile)
      } else if (this.campaignDriver) {
        this.campaignDriver.step(this.world, this.sc2Engine)
      } else if (this.world.multiSeat) {
        for (const [team, ai] of this.sc2Opponents) {
          if (!this.world.defeatedTeams.has(team)) {
            ai.step(this.world, this.sc2Engine)
          }
        }
      } else {
        this.sc2Opponent.step(this.world, this.sc2Engine)
      }
      const stepCombat = (a: Actor) => this.sc2Combat!.engage(a)
      const stepPassives = (a: Actor) => this.sc2Combat!.stepSpecialPassives(a)
      for (const e of this.world.actors.slice()) {
        if (e.hp > 0 && !e.paused && !e.hidden && e.garrisonId === undefined) {
          if (e.resource && e.team === 2) continue
          if (this.world.rules && this.world.tick % HZ === 0) this.world.updateSight(e)
          if (e.camp && stepCamp(e, this.world)) continue
          const oldX = e.x, oldY = e.y
          this.sc2Engine.stepActor(e, stepCombat, stepPassives)
          if (e.moving && e.kind.startsWith('wc3_') && D[e.kind].speed) {
            const speed = Math.sqrt((e.x-oldX)**2 + (e.y-oldY)**2)*HZ
            e.moveRate = Math.min(4,Math.round(100*speed/D[e.kind].speed)/100)
          }
        }
      }
      this.movement.separate()
      this.resolve()
      return
    }
    this.world.sc2Data.stepEffects()
    if (this.classicAiEnabled && this.world.tick % HZ === 0) this.opponent.think(this.world, this.orders)
    // Units spawned while processing factories act for the first time next tick.
    for (const e of this.world.actors.slice()) {
      if (e.hp > 0) this.update(e)
    }
    this.movement.separate()
    this.resolve()
  }

  private update(e: Actor): void {
    e.moving = false
    e.flash = Math.max(0, e.flash - 1)
    e.cooldown = Math.max(0, e.cooldown - 1)
    if (!e.ready) return this.economy.construct(e)
    if (!e.mobile) {
      if (e.kind === 'turret') this.combat.engage(e)
      else if (e.factory) this.economy.produce(e)
      return
    }
    const action = e.order?.action
    // GM can deploy the barracks heavy in classic training too. It needs
    // the same weapons and projectile clock as a trained squad.
    if ((e.sc2Data?.anvil || e.sc2Data?.pods) && this.world.sc2Data.stepActor(e)) return
    if (e.kind === 'medic') {
      if (e.team === 0 && this.world.cheats.freeCast) e.energy = e.maxEnergy
      else e.energy = Math.min(e.maxEnergy, e.energy + MEDIC.energyRegen / HZ)
    }
    if (action === 'harvest' || action === 'build') return this.economy.work(e)
    if (action === 'move' && !e.firebat) return this.movement.moveToOrder(e)
    if (e.kind === 'medic') return stepMedic(e, this.world, this.movement)
    this.combat.engage(e)
  }

  private settleDeaths(settled?:Set<Actor>):boolean {
    const w = this.world
    let refresh = false
    for (const e of w.actors) {
      if (settled?.has(e)) continue
      if (e.damage > 0) {
        const dealt = e.damage, shieldBefore = e.shields
        if (e.shields > 0) {
          const absorbed = Math.min(e.shields, e.damage)
          e.shields -= absorbed
          e.damage -= absorbed
        }
        e.hp -= e.damage
        e.damage = 0
        if (w.rules && e.hero) w.heroes.settledDamage(e,shieldBefore)
        // Commands issued between steps accumulate immediately. Their final
        // hit must remain the lethal cue when the next step resolves them.
        if (w.rules && e.hp<=0 && e.lastHitTick===w.tick-1 && e.lastHitType===e.fatalDeathType) {
          e.lastHitTick=w.tick
        }
        this.campaignDriver?.onActorDamaged?.(
          e,
          dealt,
          e.lastHitSourceId !== undefined ? w.findAny(e.lastHitSourceId) : undefined,
        )
      }
      if (e.hp > 0) continue
      settled?.add(e)
      if (e.sc2Data?.cliffJumpTicks) e.sc2Data.clearCliffJump()
      if (!e.mobile) refresh = true
      if (e.kind === 'ore' || e.kind === 'sc2_mineral' || e.kind === 'sc2_geyser') continue
      if (e.team === 2 && !this.campaignDriver) continue
      if (!e.noKillCredit && D[e.kind].building && e.build < 1) {
        e.fatalDeathType = 'under_construction'
      }
      if (w.rules) w.heroes.onDeath(e)
      if (
        w.scenario !== 'classic' &&
        isCombatTeam(e.team) &&
        e.started &&
        e.garrisonId === undefined &&
        e.fatalDeathType !== 'remove'
      ) {
        const deadSight = e.build >= 1 ? (e.sight ?? D[e.kind].sight) : 110
        if (deadSight > 0) {
          w.visionRemnants.push({
            x: e.x,
            y: e.y,
            r: deadSight,
            team: e.team,
            ...(e.flying ? {flying: true} : {}),
            ticksLeft: DEATH_VISION_TICKS,
          })
        }
      }
      if (e.fatalDeathType !== 'remove') {
        if (!e.noKillCredit && e.fatalDeathType !== 'timeout' && e.fatalDeathType !== 'salvage') {
          if (w.rules) {
            // A flight, dot or hazard retains the firing seat after its caster
            // dies. Neutral camp kills and friendly deaths credit no player.
            const killer=e.lastHitTick===w.tick ? e.lastHitTeam : undefined
            if (killer!==undefined && isCombatTeam(killer) && isCombatTeam(e.team) && w.isEnemy(killer,e.team)) {
              w.kills[killer]++
              const source=w.findAny(e.lastHitSourceId)
              if (source && source.team===killer) source.kills++
            }
          } else if (w.multiSeat) {
            if (isCombatTeam(e.team)) {
              const foeSide = 1 - w.sideOf(e.team)
              for (const t of w.activeTeams) {
                if (w.sideOf(t) === foeSide) w.kills[t]++
              }
            }
          } else if (e.team === 0 || e.team === 1) {
            w.kills[1 - e.team]++
          }
        }
        if (!w.rules || e.garrisonId===undefined) w.emit('blast', e)
        this.campaignDriver?.onActorKilled?.(e, e.lastHitTeam ?? (e.team === 1 ? 0 : 1))
      }
      if (this.sc2Engine) {
        this.sc2Engine.onActorDestroyed(e)
        if ((e.kind === 'sc2_bunker' || e.kind === 'wc3_otrb') && e.cargoIds.length > 0) {
          this.sc2Engine.unloadAllCargo(e)
        } else if (e.cargoIds.length > 0) {
          for (const cid of e.cargoIds) {
            const p = w.findAny(cid)
            if (p) {
              p.hp = 0
              if (w.rules) {
                // The ordinary casualty pass handles the passenger exactly
                // once, including when its roster index precedes the hull.
                p.fatalCause=e.fatalCause
                p.fatalDeathType='blast'
                p.noKillCredit ||= e.noKillCredit
                p.lastHitSourceId=e.lastHitSourceId
                p.lastHitTeam=e.lastHitTeam
                p.lastHitTick=e.lastHitTick
                p.x=e.x
                p.y=e.y
              } else if (w.multiSeat) {
                if (isCombatTeam(p.team)) {
                  const foeSide = 1 - w.sideOf(p.team)
                  for (const t of w.activeTeams) {
                    if (w.sideOf(t) === foeSide) w.kills[t]++
                  }
                }
              } else if (p.team === 0 || p.team === 1) {
                w.kills[1 - p.team]++
              }
            }
          }
          e.cargoIds.length = 0
        }
        if (e.interceptorIds.length > 0) {
          for (const iid of e.interceptorIds) {
            const ic = w.findAny(iid)
            if (ic) { ic.noKillCredit = true; ic.fatalDeathType = 'remove'; ic.hp = 0 }
          }
          e.interceptorIds.length = 0
        }
        if (e.addonId !== undefined) {
          const addon = w.find(e.addonId)
          if (addon) addon.parentId = undefined
        }
        if (e.parentId !== undefined) {
          const parent = w.find(e.parentId)
          if (parent) parent.addonId = undefined
        }
      } else if (e.harvester) {
        this.economy.abandon(e)
      }
    }
    return refresh
  }

  private resolve(): void {
    const w = this.world
    // Death callbacks can damage an earlier actor or destroy passengers,
    // summons or construction sites. Drain only those newly affected, before
    // checking victory. An actor's death callback cannot run twice.
    const settled = w.rules ? new Set<Actor>() : undefined
    let refresh=this.settleDeaths(settled)
    while (settled?.size && w.actors.some(a=>!settled.has(a) && (a.hp<=0 || a.damage>0))) {
      refresh=this.settleDeaths(settled) || refresh
    }
    w.actors = w.actors.filter(e => e.hp > 0)
    if (refresh) this.refresh()
    if (w.cheats.stayingAlive || w.customVictory) return
    const strategic = (e:Actor) => D[e.kind].building && e.started &&
      e.kind!=='sc2_auto_turret' && e.kind!=='sc2_creep_tumor' &&
      (!w.rules || (!e.timedLifeTicks && !e.timedLifeMax && !e.camp && e.hostGeyserId===undefined &&
        e.kind!=='wc3_egol' && e.kind!=='wc3_ugol' && e.kind!=='sc2_tech_lab' && e.kind!=='sc2_reactor'))
    if (w.multiSeat) {
      for (const seat of w.seats) {
        if (w.defeatedTeams.has(seat.team)) continue
        const alive = w.actors.some(e=>e.team===seat.team && strategic(e))
        if (!alive) {
          w.defeatedTeams.add(seat.team)
          if (w.rules) this.sc2Engine?.haltTeamOperations(seat.team)
          w.broadcastNote(`${seat.name} 已被击败！`)
        }
      }
      this.checkMultiSeatVictory()
      return
    }
    if (w.scenario === 'sc2') {
      const alive = [0,1].map(t=>w.actors.some(e=>e.team===t && strategic(e)))
      if (!alive[0] || !alive[1]) w.winner = alive[0] ? 0 : 1
    } else {
      const alive = [0, 1].map(t => w.actors.some(e => e.team === t && e.kind === 'hq' && e.started))
      if (!alive[0] || !alive[1]) w.winner = alive[0] ? 0 : 1
    }
  }
}
