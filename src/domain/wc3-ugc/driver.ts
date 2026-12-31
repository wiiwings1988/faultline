import {detAtan2, detCos, detHypot, detSin} from '../../units/det-math.ts'
import type {Actor} from '../actor.ts'
import type {CampaignDriver} from '../campaign-driver.ts'
import type {Sc2Engine} from '../sc2-economy.ts'
import {
  D,
  HZ,
  NEUTRAL_TEAM,
  hasRelief,
  stormRegion,
  type CampaignBossBarView,
  type CampaignFrame,
  type Command,
  type Wc3UgcPayload,
} from '../shared.ts'
import type {World} from '../world.ts'
import {JASS_EVENT, installJassConstants} from './constants.ts'
import {fourccToInt, makeJassHandle} from './jass-ast.ts'
import {parseJassSource} from './jass-parser.ts'
import {JassVm} from './jass-vm.ts'
import {Wc3UgcMobaBotDirector} from './moba-bot.ts'
import {initBlizzardGlobals, installWc3Natives} from './natives.ts'
import {Wc3UgcRuntimeState, DEFAULT_SPELL_BUFF_CODES, resolveUgcSpellProfile, type UgcTrigger} from './state.ts'

type PendingUgcCast = {
  readonly code: string
  readonly buildCode?: string
  readonly loadTarget?: boolean
  readonly itemId?: number
  readonly targetId?: number
  x: number
  y: number
  readonly range: number
  moveGoalX: number
  moveGoalY: number
}

type ActiveTornadoField = {
  readonly casterId: number
  readonly unitId?: number
  x: number
  y: number
  readonly radius: number
  readonly dps: number
  readonly pctMaxHpPerSec?: number
  readonly lifesteal?: number
  readonly untilTick: number
}

/**
 * Deterministic 20Hz Warcraft III UGC / RPG Scenario Driver (`CampaignDriver` implementation).
 * Runs standard JASS (`war3map.j`), match-scoped `W3O + SLK` object data, 16-slot alliances,
 * 6-slot item synthesis triggers, dialogs, multiboards, and wave timers inside the pure domain layer.
 */
export class Wc3UgcDriver implements CampaignDriver {
  readonly missionId: string
  private readonly vm: JassVm
  private readonly state: Wc3UgcRuntimeState
  private readonly mobaBots = new Wc3UgcMobaBotDirector()
  private inBarrageSplash = false
  private readonly lastBarrageTick = new Map<number, number>()
  private readonly pendingCasts = new Map<number, PendingUgcCast>()
  private readonly activeVortices: ActiveTornadoField[] = []
  private readonly payload: Wc3UgcPayload
  private pendingSkipCinematic = false
  private pendingHeroPicks: {readonly targetId: number, readonly dueTick: number}[] = []
  private world!: World

  constructor(payload: Wc3UgcPayload, seed = 0x5eed1234) {
    this.payload = payload
    this.missionId = 'wc3_ugc:' + payload.mapName
    this.vm = new JassVm()
    installJassConstants(this.vm)
    this.state = new Wc3UgcRuntimeState(payload, this.vm)
    this.state.setSeed(seed)
    this.state.onSpawnField = f => this.activeVortices.push(f)
    installWc3Natives(this.vm, this.state)
  }

  init(world: World, _engine: Sc2Engine): void {
    this.world = world
    this.state.world = world
    initBlizzardGlobals(this.vm, this.state)
    ;(world as {rules?: string}).rules = 'warcraft'
    world.customVictory = true

    for (let t = 0; t < world.money.length; t++) {
      world.money[t] = 0
      world.gas[t] = 0
    }

    // Wire match-local HeroView & command hooks onto World without touching static melee catalogs
    const prevHooks = world.campaignHooks
    world.campaignHooks = {
      ...prevHooks,
      describeHeroView: (actor, viewerTeam, base) => this.state.describeHeroView(actor, viewerTeam, base),
      issueUgcAction: (cmd, team) => this.handleUgcCommand(cmd, team),
    }

    // Spawn map trees & preplaced destructables from war3map.doo when present
    const trees = world.localCrosscraft?.trees ?? []
    const treeActorsByCoord = new Map<string, Actor>()
    for (const tree of trees) {
      const a = world.add('sc2_mineral', NEUTRAL_TEAM, tree)
      a.hp = a.maxHp = tree.capacity || 100
      a.resource = {
        id: a.id,
        x: tree.x,
        y: tree.y,
        shape: 'scatter',
        role: 'secondary',
        appearance: 'tree',
        treeStyle: 'classic',
        capacity: tree.capacity || 100,
        radius: tree.radius || 12,
      }
      this.state.treeActorCount++
      treeActorsByCoord.set(`${tree.x}:${tree.y}:${tree.kindId}`, a)
    }
    for (const pd of this.payload.preplacedDestructables ?? []) {
      const wx = this.state.toWc3X(pd.x)
      const wy = this.state.toWc3Y(pd.y)
      const linkedTree = pd.isTree ? treeActorsByCoord.get(`${pd.x}:${pd.y}:${pd.rawcode}`) : undefined
      const inst = this.state.createDestructable(pd.rawcode, wx, wy, pd.lifePct <= 0, linkedTree)
      if (pd.lifePct > 0 && pd.lifePct < 100) {
        inst.life = Math.max(1, Math.round((inst.maxLife * pd.lifePct) / 100))
        if (linkedTree) linkedTree.hp = inst.life
      }
      if (pd.creationNumber !== undefined && pd.creationNumber >= 0) {
        const pad = String(pd.creationNumber).padStart(4, '0')
        this.vm.setGlobal(`gg_dest_${pd.rawcode}_${pad}`, this.state.handle('destructable', inst.id), 'destructable')
      }
    }

    // Spawn preplaced units from war3mapUnits.doo ONLY on Widgetized UGC maps whose war3map.j stripped CreateAllUnits()
    const scriptSpawnsPreplacedUnits = /\bfunction\s+CreateAllUnits\b/.test(this.payload.scriptJ)
    if (!scriptSpawnsPreplacedUnits) {
      for (const u of this.payload.preplacedUnits) {
        const wx = this.state.toWc3X(u.x)
        const wy = this.state.toWc3Y(u.y)
        const actor = this.state.spawnUnit(u.player, u.rawcode, wx, wy, (-u.angleRad * 180) / Math.PI)
        if (u.creationNumber !== undefined && u.creationNumber >= 0) {
          const pad = String(u.creationNumber).padStart(4, '0')
          this.vm.setGlobal(`gg_unit_${u.rawcode}_${pad}`, this.state.handle('unit', actor.id), 'unit')
        }
      }
    }

    // Prepare single-player 3v3 MOBA AI slots on 2-force Tavern maps (e.g. 《真·三国无双 V3.9d》) before config()/main()
    this.mobaBots.prepareSlots(this.state)

    // Parse & load war3map.j, execute config(), sync diplomacy, then boot main()
    this.vm.resetOpBudget(4_000_000)
    const program = parseJassSource(this.payload.scriptJ)
    this.vm.loadProgram(program)
    this.vm.runSync('config')
    this.state.syncAlliancesToWorld()
    this.vm.spawnAction('main', {}, 0)
    this.mobaBots.afterMainInit(this.state)

    // Seed all registered regions with pre-existing actors so stationary NPCs never false-fire enter_region
    for (const reg of this.state.regions.values()) {
      for (const u of world.actors) {
        if (u.hp > 0 && !u.resource && !u.hidden && reg.rects.some(r => this.state.rectContainsWorld(r, u.x, u.y))) {
          reg.insideActors.add(u.id)
        }
      }
    }

    // Focus initial camera on human player's unit (unless main() already applied a cinematic/script camera setup)
    if (!this.state.pendingCamera) {
      const hp = this.state.humanWcPlayer
      const ownUnit = world.actorsForTeam(0).find(a => a.hero && !a.unselectable) ??
        world.actorsForTeam(0).find(a => !a.unselectable)
      if (ownUnit) {
        this.state.panPlayerCamera(hp, this.state.toWc3X(ownUnit.x), this.state.toWc3Y(ownUnit.y), 0)
      } else {
        const neutralHeroes = world.actorsForTeam(NEUTRAL_TEAM).filter(a => a.hero && !a.hidden && !a.unselectable)
        if (neutralHeroes.length >= 2) {
          const anchor = neutralHeroes[0]
          const cluster = neutralHeroes.filter(h => detHypot(h.x - anchor.x, h.y - anchor.y) < 900)
          const cx = cluster.reduce((s, h) => s + h.x, 0) / cluster.length
          const cy = cluster.reduce((s, h) => s + h.y, 0) / cluster.length
          this.state.panPlayerCamera(hp, this.state.toWc3X(cx), this.state.toWc3Y(cy), 0)
        } else {
          const start0 = this.state.playerStarts.get(hp) ?? this.state.playerStarts.get(0)
          if (start0) this.state.panPlayerCamera(hp, start0.wx, start0.wy, 0)
        }
      }
    }
  }

  step(world: World, _engine: Sc2Engine): void {
    this.vm.resetOpBudget()
    const tick = world.tick

    // 0. Advance 24-hour Day/Night Clock, Timed Production/Construction Tasks & Transport Cargo Positions
    if (this.state.timeOfDayActive && this.state.timeOfDayScale > 0) {
      this.state.timeOfDay = (this.state.timeOfDay + (0.05 * this.state.timeOfDayScale) / HZ) % 24
    }
    if (this.state.activeTasks.size > 0) {
      for (const [actorId, task] of [...this.state.activeTasks.entries()]) {
        const u = world.findAny(actorId)
        if (!u || u.hp <= 0) {
          this.state.activeTasks.delete(actorId)
          continue
        }
        task.progressTicks++
        if (task.progressTicks >= task.totalTicks) {
          this.state.completeProductionTask(actorId)
          continue
        }
        const ratio = Math.min(0.99, Math.max(0.08, task.progressTicks / Math.max(1, task.totalTicks)))
        if (task.kind === 'construct') {
          const prevBuild = u.build
          u.build = ratio
          const hpGain = Math.max(0, Math.round(u.maxHp * (ratio - prevBuild)))
          if (hpGain > 0) u.hp = Math.min(u.maxHp, u.hp + hpGain)
        } else {
          u.ugcTask = {name: task.label, progress: ratio}
        }
      }
    }
    if (this.state.transportOf.size > 0) {
      for (const [pid, tid] of [...this.state.transportOf.entries()]) {
        const tr = world.findAny(tid)
        const p = world.findAny(pid)
        if (!p || p.hp <= 0) {
          this.state.transportOf.delete(pid)
          this.state.cargoOf.get(tid)?.delete(pid)
          continue
        }
        if (!tr || tr.hp <= 0) {
          this.state.unloadTransport(tr ?? p, p.x, p.y)
          continue
        }
        p.x = tr.x
        p.y = tr.y
      }
    }

    // 1. Advance JASS Timers
    for (const timer of [...this.state.timers.values()]) {
      if (!timer.running || timer.dueTick > tick) continue
      if (timer.periodic && timer.periodTicks > 0) {
        timer.dueTick = tick + timer.periodTicks
      } else {
        timer.running = false
      }
      if (timer.callbackFn) {
        this.vm.spawnAction(timer.callbackFn, {expiredTimerId: timer.id}, tick)
      }
      for (const trig of this.state.triggers.values()) {
        if (!trig.enabled || trig.destroyed) continue
        if (trig.bindings.some(b => b.kind === 'timer_expire' && b.timerId === timer.id)) {
          this.state.fireTrigger(trig, {expiredTimerId: timer.id})
        }
      }
    }

    // 2. Advance Trigger-owned Periodic & Single Timer Events
    for (const trig of [...this.state.triggers.values()]) {
      if (!trig.enabled || trig.destroyed) continue
      let fire = false
      for (const b of trig.bindings) {
        if (b.kind === 'timer_single' && !b.fired && b.dueTick <= tick) {
          b.fired = true
          fire = true
        } else if (b.kind === 'timer_periodic' && b.dueTick <= tick) {
          b.dueTick = tick + Math.max(1, b.periodTicks)
          fire = true
        }
      }
      if (fire) this.state.fireTrigger(trig, {})
    }

    // 3. Check Enter-Region, Leave-Region, Threshold & Unit-In-Range Triggers (every 2 ticks = 10 Hz)
    if (tick % 2 === 0) {
      const liveUnits = world.actors.filter(u => u.hp > 0 && !u.resource && !u.hidden)
      if (this.state.regions.size > 0) {
        for (const reg of this.state.regions.values()) {
          if (!reg.rects.length) continue
          for (const prevId of [...reg.insideActors]) {
            const u = world.findAny(prevId)
            if (!u || u.hp <= 0 || u.resource || u.hidden) reg.insideActors.delete(prevId)
          }
          for (const u of liveUnits) {
            const inside = reg.rects.some(r => this.state.rectContainsWorld(r, u.x, u.y))
            const wasInside = reg.insideActors.has(u.id)
            if (inside && !wasInside) {
              reg.insideActors.add(u.id)
              const wcP = this.state.teamToWc3(u.team)
              for (const trig of this.state.triggers.values()) {
                if (!trig.enabled || trig.destroyed) continue
                if (trig.bindings.some(b => b.kind === 'enter_region' && b.regionId === reg.id)) {
                  this.state.fireTrigger(trig, {triggerUnitId: u.id, triggerPlayerId: wcP})
                }
              }
            } else if (!inside && wasInside) {
              reg.insideActors.delete(u.id)
              const wcP = this.state.teamToWc3(u.team)
              for (const trig of this.state.triggers.values()) {
                if (!trig.enabled || trig.destroyed) continue
                if (trig.bindings.some(b => b.kind === 'leave_region' && b.regionId === reg.id)) {
                  this.state.fireTrigger(trig, {triggerUnitId: u.id, triggerPlayerId: wcP})
                }
              }
            }
          }
        }
      }
      for (const trig of [...this.state.triggers.values()]) {
        if (!trig.enabled || trig.destroyed) continue
        for (const b of trig.bindings) {
          if (b.kind === 'unit_state') {
            const u = world.findAny(b.actorId)
            if (!u || u.hp <= 0) {
              b.wasTrue = false
              continue
            }
            const nowTrue = this.state.evalLimitOp(this.state.readUnitStateValue(u, b.stateId), b.op, b.limit)
            if (nowTrue && !b.wasTrue) {
              b.wasTrue = true
              this.state.fireTrigger(trig, {
                eventId: JASS_EVENT.UNIT_STATE_LIMIT,
                triggerUnitId: u.id,
                triggerPlayerId: this.state.teamToWc3(u.team),
              })
            } else if (!nowTrue) {
              b.wasTrue = false
            }
            continue
          }
          if (b.kind === 'player_state') {
            const nowTrue = this.state.evalLimitOp(this.state.readPlayerStateValue(b.wcPlayer, b.stateId), b.op, b.limit)
            if (nowTrue && !b.wasTrue) {
              b.wasTrue = true
              this.state.fireTrigger(trig, {triggerPlayerId: b.wcPlayer})
            } else if (!nowTrue) {
              b.wasTrue = false
            }
            continue
          }
          if (b.kind === 'time_of_day') {
            const eps = Math.max(0.05, 0.12 * Math.max(1, this.state.timeOfDayScale))
            const nowTrue = this.state.evalLimitOp(this.state.timeOfDay, b.op, b.limit, eps)
            if (nowTrue && !b.wasTrue) {
              b.wasTrue = true
              this.state.fireTrigger(trig, {eventId: 2})
            } else if (!nowTrue) {
              b.wasTrue = false
            }
            continue
          }
          if (b.kind === 'var_limit') {
            const rawVal = this.vm.getGlobal(b.varName)
            const curVal = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : 0
            const nowTrue = this.state.evalLimitOp(curVal, b.op, b.limit)
            if (nowTrue && !b.wasTrue) {
              b.wasTrue = true
              this.state.fireTrigger(trig, {})
            } else if (!nowTrue) {
              b.wasTrue = false
            }
            continue
          }
          if (b.kind !== 'unit_in_range') continue
          const center = world.findAny(b.centerActorId)
          if (!center || center.hp <= 0 || center.hidden) continue
          for (const prevId of [...b.insideActors]) {
            const u = world.findAny(prevId)
            if (!u || u.hp <= 0 || u.resource || u.hidden) b.insideActors.delete(prevId)
          }
          for (const u of liveUnits) {
            if (u.id === center.id) continue
            const inside = detHypot(u.x - center.x, u.y - center.y) <= b.radiusWorld
            const wasInside = b.insideActors.has(u.id)
            if (inside && !wasInside) {
              b.insideActors.add(u.id)
              this.state.fireTrigger(trig, {
                triggerUnitId: u.id,
                triggerPlayerId: this.state.teamToWc3(u.team),
              })
            } else if (!inside && wasInside) {
              b.insideActors.delete(u.id)
            }
          }
        }
      }
    }

    // 4. Resume sleeping TriggerSleepAction / PolledWait coroutines, drive pending walk-to-cast spells, active vortices, waygates & MOBA AI
    this.vm.stepSleeping(tick)
    if (this.pendingHeroPicks.length > 0) {
      for (let i = this.pendingHeroPicks.length - 1; i >= 0; i--) {
        if (tick < this.pendingHeroPicks[i].dueTick) continue
        const pickId = this.pendingHeroPicks[i].targetId
        this.pendingHeroPicks.splice(i, 1)
        const alreadyHasHero = world.actorsForTeam(0).some(a => a.hp > 0 && !a.hidden && a.hero)
        if (!alreadyHasHero) {
          this.onCallMercenary('ugc:select:' + pickId)
        }
      }
    }
    if (this.pendingSkipCinematic) {
      if (this.tryFireEndCinematic() || !this.state.cinematicMode) {
        this.pendingSkipCinematic = false
      }
    }
    this.stepPendingCasts()
    this.stepActiveVortices(tick)
    this.stepWaygates(tick)
    this.mobaBots.step(this.state, (cmd, team) => { this.handleUgcCommand(cmd, team) })

    // 4b. Expire timed morphs & buffs, propagate dynamic Auras, pulse active Lightning beams, apply HP regen & auto-loot nearby ground items
    if (tick % 10 === 0) {
      for (const u of world.actors) {
        if (u.hp <= 0 || u.resource) continue
        const ext = this.state.unitExtras.get(u.id)
        if (!ext) continue
        if (ext.activeMorph && ext.activeMorph.untilTick > 0 && ext.activeMorph.untilTick <= tick) {
          this.state.revertUnitMorph(u)
        }
        if (ext.groundedUntilTick !== undefined && ext.groundedUntilTick <= tick) {
          this.state.endAirGroundPull(u, ext)
        }
        if (ext.cycloneUntilTick !== undefined && ext.cycloneUntilTick <= tick) {
          this.state.endCycloneLift(u, ext)
        }
        if (ext.activeBuffs.size > 0) {
          for (const [bCode, bf] of [...ext.activeBuffs.entries()]) {
            if (bf.untilTick <= tick) ext.activeBuffs.delete(bCode)
          }
        }
        if (ext.tempBuffs.some(b => b.untilTick <= tick)) {
          this.state.recomputeUnitCombatDeltas(u, ext)
        }
      }
      for (const ln of this.state.lightnings.values()) {
        if (!ln.destroyed) this.state.emitLightningPulse(ln)
      }
    }
    if (tick % HZ === 0) {
      this.state.stepAuras()
      for (const u of world.actors) {
        if (u.hp <= 0 || u.hidden || u.resource) continue
        const ext = this.state.unitExtras.get(u.id)
        const regen = ext?.hpRegenBonus ?? 0
        if (regen > 0 && u.hp < u.maxHp) {
          u.hp = Math.min(u.maxHp, u.hp + regen)
        }
        if (tick % (15 * HZ) === 0 && ext && (ext.abilities.get('Aexh') ?? 0) > 0) {
          this.state.recordCorpse(u.x, u.y, 'ugho', 340, 90)
        }
      }
    }
    if (tick % 4 === 0 && this.state.items.size > 0) {
      const collectors = world.actorsForTeam(0).filter(u => u.hp > 0 && !u.hidden && !D[u.kind].building)
      if (collectors.length > 0) {
        for (const it of [...this.state.items.values()]) {
          if (it.holderActorId !== undefined || it.removed || (it.dropCooldownUntil ?? 0) > tick) continue
          const iSpec = this.payload.items[it.rawcode]
          for (const hero of collectors) {
            if (detHypot(hero.x - it.x, hero.y - it.y) > 118) continue
            const ext = this.state.unitExtras.get(hero.id)
            if (!ext) continue
            if (iSpec?.powerup || ext.items.some(s => s === null)) {
              this.state.giveItemToActor(hero, it)
              break
            }
          }
        }
      }
    }

    // 5. Drift & expire floating TextTags and Minimap Pings
    for (const [id, tt] of this.state.textTags) {
      if (!tt.permanent && tt.expireTick > 0 && tt.expireTick <= tick) {
        this.state.textTags.delete(id)
        continue
      }
      tt.x += tt.vx / HZ
      tt.y += tt.vy / HZ
    }
    for (let i = this.state.pings.length - 1; i >= 0; i--) {
      if (this.state.pings[i].untilTick <= tick) this.state.pings.splice(i, 1)
    }
  }

  onActorKilled(actor: Actor, killerTeam: number): void {
    const killer = this.state.findActor(actor.lastHitSourceId ?? -1)
    this.state.notifyUnitKilled(actor, killer, killerTeam)
  }

  onActorDamaged(actor: Actor, amount: number, attacker?: Actor): void {
    // 0. Active Mana Shield (`ANms` / `ACmf`) redirects incoming damage to Mana before lethal check
    let effAmount = amount
    if (amount > 0 && actor.damage > 0) {
      const afterShield = this.state.absorbWithManaShield(actor, amount)
      const absorbed = amount - afterShield
      if (absorbed > 0) {
        actor.damage = Math.max(0, actor.damage - absorbed)
        effAmount = afterShield
      }
    }

    // 1. Passive Reincarnation (`AOre`, e.g. 许褚-重生 A01D)
    if (actor.hp - actor.damage <= 0) {
      this.state.tryTriggerReincarnation(actor)
    }

    if (effAmount > 0) {
      this.state.fireUnitDamagedEvent(actor, effAmount, attacker)
    }

    if (attacker) {
      const atkExt = this.state.unitExtras.get(attacker.id)
      // 2a. Passive Pillage (`Asal`, e.g. 华理TD 小偷/扒手/学校/助教 掠夺偷钱) & Barrage Multi-Shot (`Aroc` 多重箭)
      if (atkExt && effAmount > 0 && actor.hp > 0 && !actor.invulnerable && this.world.isEnemy(attacker.team, actor.team)) {
        for (const [abCode, rank] of atkExt.abilities) {
          if (rank <= 0) continue
          const lvStats = this.state.resolveAbilityStats(abCode, rank)
          if (lvStats.baseCode === 'Asal') {
            const ratio = lvStats.dataA && lvStats.dataA > 0 ? lvStats.dataA : 0.5
            const targetCost = Math.max(20, this.payload.units[actor.ugcRawcode ?? '']?.goldCost ?? (D[actor.kind].building ? 150 : 40))
            const stolen = Math.max(1, Math.round((Math.min(effAmount, Math.max(1, actor.maxHp)) / Math.max(1, actor.maxHp)) * targetCost * ratio))
            this.world.money[attacker.team] = (this.world.money[attacker.team] ?? 0) + stolen
          } else if (
            lvStats.baseCode === 'Aroc' &&
            !this.inBarrageSplash &&
            this.world.tick - (this.lastBarrageTick.get(attacker.id) ?? -99) >= 4
          ) {
            this.lastBarrageTick.set(attacker.id, this.world.tick)
            const maxTargets = Math.min(12, Math.max(2, Math.round(lvStats.dataC && lvStats.dataC >= 2 ? lvStats.dataC : 5)))
            const arrowDmg = lvStats.dataA && lvStats.dataA > 1 ? lvStats.dataA : Math.max(10, effAmount)
            const rangeWc3 = lvStats.area || this.payload.units[attacker.ugcRawcode ?? '']?.attackRange || 750
            const searchRad = Math.max(180, Math.min(560, (rangeWc3 * 3) / 8))
            const dmgFn = this.vm.natives.get('UnitDamageTarget')
            if (dmgFn) {
              const atkH = makeJassHandle('unit', attacker.id)
              let extra = 0
              this.inBarrageSplash = true
              try {
                for (const foe of this.world.actors.slice()) {
                  if (extra >= maxTargets - 1) break
                  if (foe.id === actor.id || foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || D[foe.kind].building) continue
                  if (!this.world.isEnemy(attacker.team, foe.team)) continue
                  if (detHypot(foe.x - attacker.x, foe.y - attacker.y) <= searchRad) {
                    dmgFn([atkH, makeJassHandle('unit', foe.id), arrowDmg], this.vm)
                    extra++
                  }
                }
              } finally {
                this.inBarrageSplash = false
              }
            }
          }
        }
      }

      // 2b. Auto-Orb Elemental Arrows & Frost / Poison Tower Slows (`AHfa` / `AHca` / `AEpa` / `Afr2` / `Afra` / `Aspo` / `Apoi` / `Aven`)
      if (atkExt && this.world.tick - atkExt.lastOrbProcTick >= 10 && actor.hp > 0 && !actor.invulnerable && this.world.isEnemy(attacker.team, actor.team)) {
        for (const [abCode, rank] of atkExt.abilities) {
          if (rank <= 0) continue
          const lvStats = this.state.resolveAbilityStats(abCode, rank)
          const base = lvStats.baseCode
          if (base === 'Afr2' || base === 'Afra' || base === 'Aspo' || base === 'Apoi' || base === 'Aven') {
            atkExt.lastOrbProcTick = this.world.tick
            if (!D[actor.kind].building) {
              const slowSec = lvStats.heroDurationSec ?? lvStats.durationSec ?? 2.5
              actor.slowTicks = Math.max(actor.slowTicks, Math.round(slowSec * HZ))
              this.state.applyUnitBuff(actor, lvStats.buffId || (base === 'Afr2' || base === 'Afra' ? 'Bfro' : 'Bpoi'), slowSec, true)
            }
            break
          }
          if (base !== 'AHfa' && base !== 'AHca' && base !== 'AEpa') continue
          const mana = lvStats.manaCost ?? 12
          if (attacker.energy < mana) continue
          atkExt.lastOrbProcTick = this.world.tick
          attacker.energy = Math.max(0, attacker.energy - mana)
          if ((base === 'AHca' || base === 'AEpa') && !D[actor.kind].building) {
            actor.slowTicks = Math.max(actor.slowTicks, Math.round(2.5 * HZ))
            this.state.applyUnitBuff(actor, lvStats.buffId || (base === 'AHca' ? 'Bfro' : 'Bpoi'), 2.5, true)
          }
          const bonusDmg = lvStats.dataA && lvStats.dataA > 2 ? lvStats.dataA : 14 * rank
          this.vm.natives.get('UnitDamageTarget')?.([makeJassHandle('unit', attacker.id), makeJassHandle('unit', actor.id), bonusDmg], this.vm)
          break
        }
      }

      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_ATTACKED, JASS_EVENT.UNIT_ATTACKED, {
        triggerUnitId: actor.id,
        attackedUnitId: actor.id,
        attackerUnitId: attacker.id,
      })
    }
  }

  onPlayerChat(team: number, text: string): boolean {
    const wcPlayer = this.state.teamToWc3(team)
    const matching: {trig: UgcTrigger, match: string}[] = []
    for (const trig of this.state.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      for (const b of trig.bindings) {
        if (b.kind !== 'chat' || b.wcPlayer !== wcPlayer) continue
        if (b.exact ? text === b.match : text.includes(b.match)) {
          matching.push({trig, match: b.match})
          break
        }
      }
    }
    for (const m of matching) {
      this.state.fireTrigger(m.trig, {
        chatPlayerId: wcPlayer,
        triggerPlayerId: wcPlayer,
        chatString: text,
        chatMatched: m.match,
      })
    }
    return matching.length > 0
  }

  onCallMercenary(mercId: string): void {
    const hp = this.state.humanWcPlayer
    if (mercId.startsWith('ugc:dialog:')) {
      const [, , dStr, bStr] = mercId.split(':')
      const dialogId = Number(dStr), buttonId = Number(bStr)
      const dlg = this.state.dialogs.get(dialogId)
      if (!dlg) return
      dlg.visibleTo.delete(hp)
      const matching = [...this.state.triggers.values()].filter(trig =>
        trig.enabled && !trig.destroyed && trig.bindings.some(b =>
          (b.kind === 'dialog' && b.dialogId === dialogId) ||
          (b.kind === 'dialog_button' && b.buttonId === buttonId),
        ),
      )
      for (const trig of matching) {
        this.state.fireTrigger(trig, {
          clickedDialogId: dialogId,
          clickedButtonId: buttonId,
          triggerPlayerId: hp,
        })
      }
      return
    }
    if (mercId.startsWith('ugc:key:')) {
      const eventId = Number(mercId.slice('ugc:key:'.length))
      if (eventId >= JASS_EVENT.PLAYER_ARROW_LEFT_DOWN && eventId <= JASS_EVENT.PLAYER_ARROW_UP_UP) {
        for (const trig of this.state.triggers.values()) {
          if (!trig.enabled || trig.destroyed) continue
          if (trig.bindings.some(b => b.kind === 'player_event' && b.eventId === eventId && b.wcPlayer === hp)) {
            this.state.fireTrigger(trig, {eventId, triggerPlayerId: hp})
          }
        }
      }
      return
    }
    if (mercId.startsWith('ugc:select:')) {
      const actorId = Number(mercId.slice('ugc:select:'.length))
      const actor = this.world.findAny(actorId)
      if (!actor || actor.hp <= 0) return
      let sel = this.state.playerSelections.get(hp)
      if (!sel) {
        sel = new Set()
        this.state.playerSelections.set(hp, sel)
      }
      sel.clear()
      sel.add(actor.id)
      const matching = [...this.state.triggers.values()].filter(trig =>
        trig.enabled && !trig.destroyed && trig.bindings.some(b =>
          (b.kind === 'player_unit' && b.eventId === JASS_EVENT.PLAYER_UNIT_SELECTED && b.wcPlayer === hp) ||
          (b.kind === 'unit' && b.eventId === JASS_EVENT.UNIT_SELECTED && b.actorId === actor.id),
        ),
      )
      for (const trig of matching) {
        this.state.fireTrigger(trig, {
          eventId: JASS_EVENT.PLAYER_UNIT_SELECTED,
          triggerPlayerId: hp,
          triggerUnitId: actor.id,
        })
      }
    }
  }

  onSkipCinematic(): void {
    if (!this.tryFireEndCinematic()) {
      this.pendingSkipCinematic = true
    }
  }

  private tryFireEndCinematic(): boolean {
    const hp = this.state.humanWcPlayer
    let fired = false
    for (const trig of this.state.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      if (trig.bindings.some(b => b.kind === 'player_event' && b.eventId === JASS_EVENT.PLAYER_END_CINEMATIC && b.wcPlayer === hp)) {
        fired = true
        this.state.fireTrigger(trig, {triggerPlayerId: hp})
      }
    }
    return fired
  }

  private handleUgcCommand(cmd: Command, team: number): boolean {
    const ab = cmd.ability
    if (!ab || (!ab.startsWith('ugc:') && !ab.startsWith('hero:use:'))) return false
    const wcPlayer = this.state.teamToWc3(team)

    if (ab.startsWith('hero:use:')) {
      const parts = ab.split(':')
      const compactIndex = Number(parts[2])
      const actor = this.world.find(cmd.ids?.[0] ?? -1)
      const ext = actor ? this.state.unitExtras.get(actor.id) : undefined
      const heldIds = ext ? ext.items.filter((x): x is number => x !== null) : []
      const itemId = heldIds[compactIndex]
      const inst = itemId != null ? this.state.items.get(itemId) : undefined
      if (!actor || !ext || !inst || actor.team !== team || actor.hp <= 0) return true
      const iSpec = this.payload.items[inst.rawcode]
      const actAbCode = this.state.resolveItemActiveAbility(iSpec)
      if (!actAbCode) return true
      const actSpec = this.payload.abilities[actAbCode]
      const profile = resolveUgcSpellProfile(actSpec, actAbCode)
      const mana = actSpec?.manaCost ?? 0
      const usesCharges = Boolean(iSpec?.perishable || (iSpec?.charges !== undefined && iSpec.charges > 0))
      if (
        (usesCharges && inst.charges <= 0) ||
        actor.energy < mana ||
        (actor.abilityCds.get('ugc:item:' + inst.id) ?? 0) > 0 ||
        (actor.abilityCds.get('ugc:itemcode:' + inst.rawcode) ?? 0) > 0
      ) {
        return true
      }

      let targetUnit = cmd.target !== undefined ? this.world.findAny(cmd.target) : undefined
      const targetLoc = Number.isFinite(cmd.x) && Number.isFinite(cmd.y)
        ? {x: cmd.x!, y: cmd.y!}
        : targetUnit ? {x: targetUnit.x, y: targetUnit.y} : {x: actor.x, y: actor.y}
      if (!targetUnit && profile.targeting === 'unit') {
        targetUnit = this.findNearestSpellTarget(actor, targetLoc, profile.baseCode)
      }
      const castGoal = profile.targeting === 'unit' && targetUnit
        ? {x: targetUnit.x, y: targetUnit.y}
        : targetLoc
      if (profile.targeting !== 'instant' && profile.rangeWorld) {
        const dist = detHypot(castGoal.x - actor.x, castGoal.y - actor.y)
        if (dist > profile.rangeWorld + 38) {
          actor.finish(true)
          actor.enqueue({action: 'move', x: castGoal.x, y: castGoal.y})
          this.pendingCasts.set(actor.id, {
            code: actAbCode,
            itemId: inst.id,
            targetId: targetUnit?.id,
            x: castGoal.x,
            y: castGoal.y,
            range: profile.rangeWorld,
            moveGoalX: castGoal.x,
            moveGoalY: castGoal.y,
          })
          return true
        }
      }
      this.pendingCasts.delete(actor.id)
      this.performUgcItemUse(actor, ext, inst, actAbCode, targetLoc, targetUnit)
      return true
    }

    if (ab.startsWith('ugc:pickhero:')) {
      const targetId = Number(ab.slice('ugc:pickhero:'.length))
      const target = this.world.findAny(targetId)
      if (!target || target.hp <= 0) return true
      // Fire 1st selection immediately, and schedule 2nd selection on next tick right after stepSleeping()
      // so 1-click, 0.10s/0.30s window, AND 0.03s-debounced (X Hero Siege) selection triggers all recruit in one click!
      this.onCallMercenary('ugc:select:' + target.id)
      const alreadyHasHero = this.world.actorsForTeam(team).some(a => a.hp > 0 && !a.hidden && a.hero)
      if (!alreadyHasHero) {
        this.pendingHeroPicks = [
          {targetId: target.id, dueTick: this.world.tick + 1},
          {targetId: target.id, dueTick: this.world.tick + 10},
        ]
      }
      return true
    }

    if (ab.startsWith('ugc:buyitem:')) {
      const [, , shopIdStr, itemCode] = ab.split(':')
      const shop = this.world.find(Number(shopIdStr))
      const iSpec = this.payload.items[itemCode]
      const ownHeroes = this.world.actorsForTeam(team)
        .filter(a => a.hp > 0 && !a.hidden && a.hero)
        .sort((a, b) => a.id - b.id)
      const ownUnits = this.world.actorsForTeam(team)
        .filter(a => a.hp > 0 && !a.hidden && !D[a.kind].building)
        .sort((a, b) => a.id - b.id)
      const candidates = ownHeroes.length ? ownHeroes : ownUnits
      // Prefer the player's primary hero (`ownHeroes[0]`); only spill over to auxiliary heroes / courier if primary bag is full!
      const buyer = iSpec?.powerup
        ? candidates[0]
        : (candidates.find(u => this.state.unitExtras.get(u.id)?.items.some(s => s === null)) ?? candidates[0])
      if (!shop || !buyer) {
        this.world.setNote(team, '请先拥有一名在场英雄再购买装备')
        return true
      }
      if (!this.state.hasShopPatronNearby(team, shop)) {
        this.world.setNote(team, '请让己方英雄或信使靠近商店后再购买装备')
        return true
      }
      const gold = iSpec?.goldCost ?? 100
      const wood = iSpec?.lumberCost ?? 0
      if ((this.world.money[team] ?? 0) < gold || (this.world.gas[team] ?? 0) < wood) {
        this.world.setNote(team, '资源不足，无法购买该物品')
        return true
      }
      const inst = this.state.createItem(itemCode, this.state.toWc3X(buyer.x), this.state.toWc3Y(buyer.y))
      if (!this.state.giveItemToActor(buyer, inst)) {
        this.state.removeItemInstance(inst.id)
        this.world.setNote(team, '英雄背包已满')
        return true
      }
      this.world.money[team] -= gold
      this.world.gas[team] -= wood
      this.state.fireUnitEvent(shop, JASS_EVENT.PLAYER_UNIT_SELL_ITEM, JASS_EVENT.UNIT_SELL_ITEM, {
        triggerUnitId: buyer.id,
        sellingUnitId: shop.id,
        soldItemId: inst.id,
        manipulatedItemId: inst.id,
        triggerPlayerId: wcPlayer,
      })
      return true
    }

    if (ab.startsWith('ugc:buyunit:')) {
      const [, , shopIdStr, unitCode] = ab.split(':')
      const shop = this.world.find(Number(shopIdStr))
      if (!shop) return true
      this.state.buyUnitFromShop(team, shop, unitCode)
      return true
    }

    const actor = this.world.findAny(cmd.ids?.[0] ?? -1)
    const ext = actor ? this.state.unitExtras.get(actor.id) : undefined
    if (!actor || !ext || actor.team !== team || actor.hp <= 0) return true

    if (ab === 'ugc:cancel') {
      this.state.cancelProductionTask(actor.id)
      return true
    }

    if (ab === 'ugc:load') {
      let passenger = cmd.target !== undefined ? this.world.findAny(cmd.target) : undefined
      if (!passenger && Number.isFinite(cmd.x) && Number.isFinite(cmd.y)) {
        let bestD = 120
        for (const cand of this.world.actors) {
          if (cand.id === actor.id || cand.hp <= 0 || cand.hidden || cand.resource || D[cand.kind].building || cand.flying) continue
          if (!this.world.isAlly(actor.team, cand.team)) continue
          const d = detHypot(cand.x - cmd.x!, cand.y - cmd.y!)
          if (d < bestD) { bestD = d; passenger = cand }
        }
      }
      if (!passenger || passenger.id === actor.id) return true
      if (detHypot(passenger.x - actor.x, passenger.y - actor.y) > 190) {
        actor.finish(true)
        actor.enqueue({action: 'move', x: passenger.x, y: passenger.y})
        this.pendingCasts.set(actor.id, {
          code: ab,
          loadTarget: true,
          targetId: passenger.id,
          x: passenger.x,
          y: passenger.y,
          range: 170,
          moveGoalX: passenger.x,
          moveGoalY: passenger.y,
        })
        return true
      }
      this.pendingCasts.delete(actor.id)
      this.state.loadUnitIntoTransport(actor, passenger)
      return true
    }

    if (ab === 'ugc:unload') {
      const dropX = Number.isFinite(cmd.x) ? cmd.x! : actor.x
      const dropY = Number.isFinite(cmd.y) ? cmd.y! : actor.y
      this.state.unloadTransport(actor, dropX, dropY)
      return true
    }

    if (ab.startsWith('ugc:pickup:')) {
      const itemId = Number(ab.slice('ugc:pickup:'.length))
      const inst = this.state.items.get(itemId)
      if (!inst || inst.removed || inst.holderActorId !== undefined) return true
      const iSpec = this.payload.items[inst.rawcode]
      if (!iSpec?.powerup && !ext.items.some(s => s === null)) {
        this.world.setNote(team, '背包已满，请先丢弃一件物品或派货运马拾取')
        return true
      }
      if (detHypot(actor.x - inst.x, actor.y - inst.y) <= 230) {
        inst.dropCooldownUntil = 0
        this.state.giveItemToActor(actor, inst)
      } else {
        inst.dropCooldownUntil = 0
        actor.finish(true)
        actor.enqueue({action: 'move', x: inst.x, y: inst.y})
      }
      return true
    }

    if (ab.startsWith('ugc:drop:')) {
      const compactIdx = Number(ab.slice('ugc:drop:'.length))
      const heldSlots: number[] = []
      for (let i = 0; i < ext.items.length; i++) if (ext.items[i] !== null) heldSlots.push(i)
      const realSlot = heldSlots[compactIdx]
      const itemId = realSlot !== undefined ? ext.items[realSlot] : null
      const inst = itemId != null ? this.state.items.get(itemId) : undefined
      if (inst && realSlot !== undefined) {
        ext.items[realSlot] = null
        inst.holderActorId = undefined
        inst.x = actor.x + 34
        inst.y = actor.y + 18
        inst.dropCooldownUntil = this.world.tick + 80
        this.state.recomputeUnitCombatDeltas(actor, ext)
        this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_DROP_ITEM, JASS_EVENT.UNIT_DROP_ITEM, {
          triggerUnitId: actor.id,
          manipulatedItemId: inst.id,
        })
      }
      return true
    }

    if (ab.startsWith('ugc:build:')) {
      const buildCode = ab.slice('ugc:build:'.length)
      const bSpec = this.payload.units[buildCode]
      if (!bSpec) return true
      const maxAllowed = this.state.getPlayerTechMax(wcPlayer, buildCode)
      if (maxAllowed === 0 || (maxAllowed > 0 && this.state.countPlayerUnitsOfCode(wcPlayer, buildCode) >= maxAllowed)) {
        this.world.setNote(team, '该建筑当前不可建造或已达数量上限')
        return true
      }
      const missingReq = this.state.missingTechRequirement(wcPlayer, bSpec.requirements)
      if (missingReq) {
        this.world.setNote(team, missingReq)
        return true
      }
      const gold = bSpec.goldCost ?? 0
      const wood = bSpec.lumberCost ?? 0
      if ((this.world.money[team] ?? 0) < gold || (this.world.gas[team] ?? 0) < wood) {
        this.world.setNote(team, '黄金或木材不足，无法建造')
        return true
      }
      const rawLoc = Number.isFinite(cmd.x) && Number.isFinite(cmd.y)
        ? {x: cmd.x!, y: cmd.y!}
        : {x: actor.x + 48, y: actor.y}
      const snappedWx = Math.round(this.state.toWc3X(rawLoc.x) / 64) * 64
      const snappedWy = Math.round(this.state.toWc3Y(rawLoc.y) / 64) * 64
      const buildLoc = {x: this.state.toWorldX(snappedWx), y: this.state.toWorldY(snappedWy)}
      const dist = detHypot(buildLoc.x - actor.x, buildLoc.y - actor.y)
      if (dist > 135) {
        actor.finish(true)
        actor.enqueue({action: 'move', x: buildLoc.x, y: buildLoc.y})
        this.pendingCasts.set(actor.id, {
          code: ab,
          buildCode,
          x: buildLoc.x,
          y: buildLoc.y,
          range: 110,
          moveGoalX: buildLoc.x,
          moveGoalY: buildLoc.y,
        })
        return true
      }
      this.pendingCasts.delete(actor.id)
      this.performUgcBuild(actor, team, buildCode, buildLoc)
      return true
    }

    if (ab.startsWith('ugc:upgrade:')) {
      if (this.state.activeTasks.has(actor.id)) return true
      const upCode = ab.slice('ugc:upgrade:'.length)
      const uSpec = this.payload.units[upCode]
      if (!uSpec) return true
      const maxAllowed = this.state.getPlayerTechMax(wcPlayer, upCode)
      if (maxAllowed === 0 || (maxAllowed > 0 && this.state.countPlayerUnitsOfCode(wcPlayer, upCode) >= maxAllowed)) {
        this.world.setNote(team, '该升级当前不可用或已达数量上限')
        return true
      }
      const missingReq = this.state.missingTechRequirement(wcPlayer, uSpec.requirements)
      if (missingReq) {
        this.world.setNote(team, missingReq)
        return true
      }
      const gold = uSpec.goldCost ?? 0
      const wood = uSpec.lumberCost ?? 0
      if ((this.world.money[team] ?? 0) < gold || (this.world.gas[team] ?? 0) < wood) {
        this.world.setNote(team, '黄金或木材不足，无法升级')
        return true
      }
      this.world.money[team] = Math.max(0, (this.world.money[team] ?? 0) - gold)
      this.world.gas[team] = Math.max(0, (this.world.gas[team] ?? 0) - wood)
      if (uSpec.buildTime !== undefined && uSpec.buildTime >= 6) {
        const totalTicks = Math.min(80, Math.max(10, Math.round(uSpec.buildTime * HZ * 0.25)))
        const label = `升级 ${uSpec.name || upCode}`
        actor.ugcTask = {name: label, progress: 0.08}
        this.state.activeTasks.set(actor.id, {
          kind: 'upgrade',
          actorId: actor.id,
          code: upCode,
          label,
          team,
          wcPlayer,
          goldSpent: gold,
          woodSpent: wood,
          progressTicks: 0,
          totalTicks,
        })
        this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_UPGRADE_START, JASS_EVENT.UNIT_UPGRADE_START, {
          triggerUnitId: actor.id,
          triggerPlayerId: wcPlayer,
        })
        return true
      }
      const nextTower = this.state.replaceUnit(actor, upCode, 3)
      this.state.fireUnitEvent(nextTower, JASS_EVENT.PLAYER_UNIT_UPGRADE_START, JASS_EVENT.UNIT_UPGRADE_START, {
        triggerUnitId: nextTower.id,
        triggerPlayerId: wcPlayer,
      })
      this.state.fireUnitEvent(nextTower, JASS_EVENT.PLAYER_UNIT_UPGRADE_FINISH, JASS_EVENT.UNIT_UPGRADE_FINISH, {
        triggerUnitId: nextTower.id,
        triggerPlayerId: wcPlayer,
      })
      return true
    }

    if (ab.startsWith('ugc:train:')) {
      if (this.state.activeTasks.has(actor.id)) return true
      const trCode = ab.slice('ugc:train:'.length)
      const tSpec = this.payload.units[trCode]
      if (!tSpec) return true
      const maxAllowed = this.state.getPlayerTechMax(wcPlayer, trCode)
      if (maxAllowed === 0 || (maxAllowed > 0 && this.state.countPlayerUnitsOfCode(wcPlayer, trCode) >= maxAllowed)) {
        this.world.setNote(team, '该单位当前不可训练或已达数量上限')
        return true
      }
      const missingReq = this.state.missingTechRequirement(wcPlayer, tSpec.requirements)
      if (missingReq) {
        this.world.setNote(team, missingReq)
        return true
      }
      const gold = tSpec.goldCost ?? 0
      const wood = tSpec.lumberCost ?? 0
      const food = tSpec.foodCost ?? 0
      const foodCap = this.state.playerFoodCaps.get(wcPlayer) ?? 100
      if (food > 0 && foodCap > 0 && this.state.getPlayerFoodUsed(wcPlayer) + food > foodCap) {
        this.world.setNote(team, '人口上限已满，无法训练')
        return true
      }
      if ((this.world.money[team] ?? 0) < gold || (this.world.gas[team] ?? 0) < wood) {
        this.world.setNote(team, '黄金或木材不足，无法训练')
        return true
      }
      this.world.money[team] = Math.max(0, (this.world.money[team] ?? 0) - gold)
      this.world.gas[team] = Math.max(0, (this.world.gas[team] ?? 0) - wood)
      const trTypeId = fourccToInt(trCode)
      if (tSpec.buildTime !== undefined && tSpec.buildTime >= 6) {
        const totalTicks = Math.min(80, Math.max(10, Math.round(tSpec.buildTime * HZ * 0.25)))
        const label = `训练 ${tSpec.name || trCode}`
        actor.ugcTask = {name: label, progress: 0.08}
        this.state.activeTasks.set(actor.id, {
          kind: 'train',
          actorId: actor.id,
          code: trCode,
          label,
          team,
          wcPlayer,
          goldSpent: gold,
          woodSpent: wood,
          progressTicks: 0,
          totalTicks,
        })
        this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_TRAIN_START, JASS_EVENT.UNIT_TRAIN_START, {
          triggerUnitId: actor.id,
          trainedUnitTypeId: trTypeId,
          triggerPlayerId: wcPlayer,
        })
        return true
      }
      const trained = this.state.spawnUnit(wcPlayer, trCode, this.state.toWc3X(actor.x), this.state.toWc3Y(actor.y) - 128, 270)
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_TRAIN_START, JASS_EVENT.UNIT_TRAIN_START, {
        triggerUnitId: actor.id,
        trainedUnitTypeId: trTypeId,
        triggerPlayerId: wcPlayer,
      })
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_TRAIN_FINISH, JASS_EVENT.UNIT_TRAIN_FINISH, {
        triggerUnitId: actor.id,
        trainedUnitId: trained.id,
        trainedUnitTypeId: trTypeId,
        triggerPlayerId: wcPlayer,
      })
      return true
    }

    if (ab.startsWith('ugc:research:')) {
      if (this.state.activeTasks.has(actor.id)) return true
      const resCode = ab.slice('ugc:research:'.length)
      const upSpec = this.payload.upgrades?.[resCode]
      const curLv = this.state.getPlayerTechCount(wcPlayer, resCode)
      const maxAllowed = this.state.getPlayerTechMax(wcPlayer, resCode)
      const maxLv = maxAllowed > 0 ? Math.min(maxAllowed, upSpec?.maxLevel ?? 1) : (upSpec?.maxLevel ?? 1)
      if (maxAllowed === 0 || curLv >= maxLv) return true
      const missingReq = this.state.missingTechRequirement(wcPlayer, upSpec?.requirements)
      if (missingReq) {
        this.world.setNote(team, missingReq)
        return true
      }
      const gold = (upSpec?.goldBase ?? 50) + curLv * (upSpec?.goldInc ?? 0)
      const wood = (upSpec?.lumberBase ?? 0) + curLv * (upSpec?.lumberInc ?? 0)
      if ((this.world.money[team] ?? 0) < gold || (this.world.gas[team] ?? 0) < wood) {
        this.world.setNote(team, '黄金或木材不足，无法研究该科技')
        return true
      }
      this.world.money[team] = Math.max(0, (this.world.money[team] ?? 0) - gold)
      this.world.gas[team] = Math.max(0, (this.world.gas[team] ?? 0) - wood)
      const techId = fourccToInt(resCode)
      const resTime = upSpec?.timeBase !== undefined ? upSpec.timeBase + curLv * (upSpec.timeInc ?? 0) : undefined
      if (resTime !== undefined && resTime >= 6) {
        const totalTicks = Math.min(80, Math.max(10, Math.round(resTime * HZ * 0.25)))
        const label = `研究 ${upSpec?.name || resCode}`
        actor.ugcTask = {name: label, progress: 0.08}
        this.state.activeTasks.set(actor.id, {
          kind: 'research',
          actorId: actor.id,
          code: resCode,
          label,
          team,
          wcPlayer,
          goldSpent: gold,
          woodSpent: wood,
          progressTicks: 0,
          totalTicks,
        })
        this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_RESEARCH_START, JASS_EVENT.UNIT_RESEARCH_START, {
          triggerUnitId: actor.id,
          researchedTechId: techId,
          triggerPlayerId: wcPlayer,
        })
        return true
      }
      this.state.addPlayerTechResearched(wcPlayer, resCode, 1)
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_RESEARCH_START, JASS_EVENT.UNIT_RESEARCH_START, {
        triggerUnitId: actor.id,
        researchedTechId: techId,
        triggerPlayerId: wcPlayer,
      })
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_RESEARCH_FINISH, JASS_EVENT.UNIT_RESEARCH_FINISH, {
        triggerUnitId: actor.id,
        researchedTechId: techId,
        triggerPlayerId: wcPlayer,
      })
      return true
    }

    if (ab.startsWith('ugc:learn:')) {
      const code = ab.slice('ugc:learn:'.length)
      if (ext.skillPoints <= 0) return true
      const aSpec = this.payload.abilities[code]
      const curRank = ext.abilities.get(code) ?? 0
      const maxLv = aSpec?.levels ?? 4
      const baseReq = aSpec?.reqLevel ?? 1
      const reqLv = baseReq + curRank * (baseReq >= 6 ? 5 : 2)
      if (curRank >= maxLv || ext.level < reqLv) return true
      const next = curRank + 1
      ext.abilities.set(code, next)
      ext.skillPoints--
      this.state.recomputeUnitCombatDeltas(actor, ext)
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_HERO_SKILL, JASS_EVENT.UNIT_HERO_SKILL, {
        triggerUnitId: actor.id,
        learnedSkillId: fourccToInt(code),
      })
      return true
    }

    if (ab.startsWith('ugc:cast:')) {
      const rawCode = ab.slice('ugc:cast:'.length)
      const baseSkillCode = this.state.resolveBaseAbility(ext, rawCode)
      const code = this.state.resolveMorphedAbility(ext, baseSkillCode)
      if (!this.state.isPlayerAbilityAvailable(wcPlayer, baseSkillCode) || !this.state.isPlayerAbilityAvailable(wcPlayer, code)) {
        return true
      }
      const rank = Math.max(1, this.state.getAbilityLevel(ext, code) || 1)
      const lvStats = this.state.resolveAbilityStats(code, rank)
      const profile = resolveUgcSpellProfile({
        baseRawcode: lvStats.baseCode,
        castRange: lvStats.castRange,
        area: lvStats.area,
      }, code)
      const mana = lvStats.manaCost ?? 0
      // Check parent Spell Book or morphed ANeg base cooldown
      const parentBook = this.findParentSpellBook(ext, code)
      const cdKey = parentBook ? 'ugc:cast:' + parentBook : 'ugc:cast:' + baseSkillCode
      const isToggleOff = ext.manaShield?.abilityCode === code ||
        (ext.activeMorph?.abilityCode === code && ext.activeMorph.untilTick === 0)
      if (
        !isToggleOff && (
          actor.energy < mana ||
          (actor.abilityCds.get(cdKey) ?? 0) > 0 ||
          (actor.abilityCds.get('ugc:cast:' + code) ?? 0) > 0
        )
      ) {
        return true
      }

      let targetUnit = cmd.target !== undefined ? this.world.findAny(cmd.target) : undefined
      const targetLoc = Number.isFinite(cmd.x) && Number.isFinite(cmd.y)
        ? {x: cmd.x!, y: cmd.y!}
        : targetUnit ? {x: targetUnit.x, y: targetUnit.y} : {x: actor.x, y: actor.y}
      if (!targetUnit && profile.targeting === 'unit') {
        targetUnit = this.findNearestSpellTarget(actor, targetLoc, profile.baseCode)
      }
      const castGoal = profile.targeting === 'unit' && targetUnit
        ? {x: targetUnit.x, y: targetUnit.y}
        : targetLoc

      // Walk into cast range first when targeting a distant unit or point!
      if (profile.targeting !== 'instant' && profile.rangeWorld) {
        const dist = detHypot(castGoal.x - actor.x, castGoal.y - actor.y)
        if (dist > profile.rangeWorld + 38) {
          actor.finish(true)
          actor.enqueue({action: 'move', x: castGoal.x, y: castGoal.y})
          this.pendingCasts.set(actor.id, {
            code,
            targetId: targetUnit?.id,
            x: castGoal.x,
            y: castGoal.y,
            range: profile.rangeWorld,
            moveGoalX: castGoal.x,
            moveGoalY: castGoal.y,
          })
          return true
        }
      }

      this.pendingCasts.delete(actor.id)
      this.performUgcCast(actor, ext, code, targetLoc, targetUnit)
      return true
    }

    return false
  }

  snapshot(): CampaignFrame {
    const cam = this.state.snapshotCameraDirective()
    let bossBar: CampaignBossBarView | undefined
    if (this.state.bossActorId !== undefined) {
      const boss = this.world.findAny(this.state.bossActorId)
      if (boss && boss.hp > 0) {
        bossBar = {
          title: boss.customName ?? D[boss.kind].name,
          value: Math.ceil(boss.hp),
          max: Math.max(1, Math.ceil(boss.maxHp)),
        }
      }
    }
    let victoryStats: NonNullable<CampaignFrame['victoryStats']> | undefined
    if (this.state.outcome) {
      const ownHeroes = this.world.actorsForTeam(0).filter(a => a.hero)
      const mainHero = ownHeroes[0]
      const mainLv = mainHero ? (this.state.unitExtras.get(mainHero.id)?.level ?? 1) : 0
      victoryStats = [
        ...(mainHero ? [{label: '主控武将', value: `${mainHero.customName ?? D[mainHero.kind].name} (${mainLv} 级)`}] : []),
        {label: '歼敌数量', value: String(this.world.kills[0] ?? 0)},
        ...(bossBar ? [{label: `${bossBar.title}剩余生命`, value: `${bossBar.value} / ${bossBar.max}`}] : []),
      ]
    }
    return {
      missionId: this.missionId,
      title: this.payload.mapName,
      difficulty: 'normal',
      objectives: this.state.snapshotObjectives(),
      pings: this.state.pings.map(({id, x, y, color}) => ({id, x, y, color})),
      timers: this.state.snapshotTimers(),
      cinematic: this.state.cinematicMode,
      cinematicSkippable: this.state.cinematicMode,
      hideSupply: this.world.population(0, false).cap === 0,
      camera: cam,
      reveals: this.world.campaignReveals.length ? this.world.campaignReveals.map(r => ({...r})) : undefined,
      banner: this.state.latestBanner,
      fade: this.state.latestFade,
      outcome: this.state.outcome,
      victoryStats,
      sfx: this.state.snapshotSfx(),
      soundtrack: this.state.activeSoundtrack,
      textTags: this.state.snapshotTextTags(),
      bossBar,
      dialog: this.state.snapshotDialog(),
      board: this.state.snapshotBoard(),
      gameCacheSnapshot: this.state.takeDirtyGameCacheSnapshot(),
      preloadSaveFile: this.state.latestPreloadSave,
    }
  }

  private findParentSpellBook(ext: {abilities: Map<string, number>}, subCode: string): string | undefined {
    for (const [abCode, rank] of ext.abilities) {
      if (rank <= 0) continue
      const spec = this.payload.abilities[abCode]
      if ((spec?.baseRawcode ?? abCode) !== 'Aspb') continue
      const list = spec?.spellList?.length ? spec.spellList : (abCode === 'A088' ? ['A089', 'A08B', 'A082'] : [])
      if (list.includes(subCode)) return abCode
    }
    return undefined
  }

  private stepPendingCasts(): void {
    if (!this.pendingCasts.size) return
    for (const [actorId, pc] of [...this.pendingCasts.entries()]) {
      const actor = this.world.findAny(actorId)
      const ext = actor ? this.state.unitExtras.get(actor.id) : undefined
      if (!actor || !ext || actor.hp <= 0 || actor.hidden || actor.paused || actor.rootTicks > 0) {
        if (!actor || actor.hp <= 0) this.pendingCasts.delete(actorId)
        continue
      }
      let targetUnit: Actor | undefined
      if (pc.targetId !== undefined) {
        targetUnit = this.world.find(pc.targetId)
        if (!targetUnit || targetUnit.hp <= 0 || targetUnit.hidden) {
          this.pendingCasts.delete(actorId)
          continue
        }
        pc.x = targetUnit.x
        pc.y = targetUnit.y
      }
      const dist = detHypot(pc.x - actor.x, pc.y - actor.y)
      if (dist <= pc.range + 42) {
        this.pendingCasts.delete(actorId)
        actor.finish(true)
        if (pc.buildCode) {
          this.performUgcBuild(actor, actor.team, pc.buildCode, {x: pc.x, y: pc.y})
        } else if (pc.loadTarget && targetUnit) {
          this.state.loadUnitIntoTransport(actor, targetUnit)
        } else if (pc.itemId !== undefined) {
          const inst = this.state.items.get(pc.itemId)
          if (inst && !inst.removed && inst.holderActorId === actor.id) {
            this.performUgcItemUse(actor, ext, inst, pc.code, {x: pc.x, y: pc.y}, targetUnit)
          }
        } else {
          this.performUgcCast(actor, ext, pc.code, {x: pc.x, y: pc.y}, targetUnit)
        }
        continue
      }
      // Cancel pending cast if player overrode the hero's movement order
      const head = actor.orders[0]
      if (!head) {
        if (pc.targetId !== undefined && detHypot(pc.x - pc.moveGoalX, pc.y - pc.moveGoalY) > 32) {
          pc.moveGoalX = pc.x
          pc.moveGoalY = pc.y
          actor.finish(true)
          actor.enqueue({action: 'move', x: pc.x, y: pc.y})
        } else {
          this.pendingCasts.delete(actorId)
        }
        continue
      }
      if (head.action !== 'move' || detHypot((head.x ?? 0) - pc.moveGoalX, (head.y ?? 0) - pc.moveGoalY) > 96) {
        this.pendingCasts.delete(actorId)
      }
    }
  }

  private stepActiveVortices(tick: number): void {
    if (!this.activeVortices.length) return
    const dmgNative = this.vm.natives.get('UnitDamageTarget')
    for (let i = this.activeVortices.length - 1; i >= 0; i--) {
      const v = this.activeVortices[i]
      if (tick >= v.untilTick) {
        this.activeVortices.splice(i, 1)
        continue
      }
      const unit = v.unitId !== undefined ? this.world.find(v.unitId) : undefined
      if (unit && unit.hp > 0) {
        v.x = unit.x
        v.y = unit.y
      }
      if (tick % (HZ / 2) !== 0 || !dmgNative) continue
      const caster = this.state.findActor(v.casterId)
      if (!caster) continue
      const casterH = makeJassHandle('unit', caster.id)
      let totalDealt = 0
      for (const foe of this.world.actors.slice()) {
        if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable) continue
        if (!this.world.isEnemy(caster.team, foe.team)) continue
        if (detHypot(foe.x - v.x, foe.y - v.y) <= v.radius + D[foe.kind].r) {
          const pulseDmg = (v.dps + (v.pctMaxHpPerSec ? foe.maxHp * v.pctMaxHpPerSec : 0)) * 0.5
          dmgNative([casterH, makeJassHandle('unit', foe.id), pulseDmg], this.vm)
          totalDealt += pulseDmg
        }
      }
      if (v.lifesteal && totalDealt > 0 && caster.hp > 0) {
        caster.hp = Math.min(caster.maxHp, caster.hp + totalDealt * v.lifesteal)
      }
    }
  }

  private performUgcBuild(builder: Actor, team: number, buildCode: string, buildLoc: {x: number, y: number}): void {
    const wcPlayer = this.state.teamToWc3(team)
    const bSpec = this.payload.units[buildCode]
    if (!bSpec) return
    const maxAllowed = this.state.getPlayerTechMax(wcPlayer, buildCode)
    if (maxAllowed === 0 || (maxAllowed > 0 && this.state.countPlayerUnitsOfCode(wcPlayer, buildCode) >= maxAllowed)) return
    if (this.state.missingTechRequirement(wcPlayer, bSpec.requirements)) return
    const gold = bSpec.goldCost ?? 0
    const wood = bSpec.lumberCost ?? 0
    if ((this.world.money[team] ?? 0) < gold || (this.world.gas[team] ?? 0) < wood) {
      this.world.setNote(team, '黄金或木材不足，无法建造')
      return
    }
    const occupied = this.world.actors.some(u =>
      u.hp > 0 && !u.hidden && (u.resource || D[u.kind].building || (u.ugcRawcode && this.payload.units[u.ugcRawcode]?.isBuilding)) &&
      Math.abs(u.x - buildLoc.x) < 38 && Math.abs(u.y - buildLoc.y) < 38,
    )
    const terrainBuildable = hasRelief(this.world.map)
      ? stormRegion(this.world.map).walkable(buildLoc, 0)
      : this.world.nav.clear(buildLoc, buildLoc, [], -6)
    if (occupied || !terrainBuildable) {
      this.world.setNote(team, '该位置无法建造，请选择空旷路面')
      return
    }
    this.world.money[team] = Math.max(0, (this.world.money[team] ?? 0) - gold)
    this.world.gas[team] = Math.max(0, (this.world.gas[team] ?? 0) - wood)
    const wx = this.state.toWc3X(buildLoc.x)
    const wy = this.state.toWc3Y(buildLoc.y)
    const tower = this.state.spawnUnit(wcPlayer, buildCode, wx, wy, 270)
    tower.x = buildLoc.x
    tower.y = buildLoc.y
    const buildSec = bSpec.buildTime ?? 1.5
    if (buildSec > 0.1) {
      const totalTicks = Math.min(36, Math.max(8, Math.round(buildSec * HZ * 0.35)))
      tower.build = 0.1
      tower.hp = Math.max(1, Math.round(tower.maxHp * 0.1))
      this.world.refresh()
      this.state.activeTasks.set(tower.id, {
        kind: 'construct',
        actorId: tower.id,
        code: buildCode,
        label: `建造 ${bSpec.name || buildCode}`,
        team,
        wcPlayer,
        goldSpent: gold,
        woodSpent: wood,
        progressTicks: 0,
        totalTicks,
      })
      this.state.fireUnitEvent(tower, JASS_EVENT.PLAYER_UNIT_CONSTRUCT_START, -1, {
        triggerUnitId: tower.id,
        constructedUnitId: tower.id,
        triggerPlayerId: wcPlayer,
      })
      return
    }
    this.world.refresh()
    this.state.fireUnitEvent(tower, JASS_EVENT.PLAYER_UNIT_CONSTRUCT_START, -1, {
      triggerUnitId: tower.id,
      constructedUnitId: tower.id,
      triggerPlayerId: wcPlayer,
    })
    this.state.fireUnitEvent(tower, JASS_EVENT.PLAYER_UNIT_CONSTRUCT_FINISH, JASS_EVENT.UNIT_CONSTRUCT_FINISH, {
      triggerUnitId: tower.id,
      constructedUnitId: tower.id,
      triggerPlayerId: wcPlayer,
    })
  }

  private stepWaygates(tick: number): void {
    if (tick % 6 !== 0 || !this.state.waygates.size) return
    for (const [gateId, wg] of this.state.waygates) {
      if (!wg.active) continue
      const gate = this.world.findAny(gateId)
      if (!gate || gate.hp <= 0 || gate.hidden) continue
      const destX = this.state.toWorldX(wg.wx)
      const destY = this.state.toWorldY(wg.wy)
      for (const u of this.world.actors) {
        if (u.id === gateId || u.hp <= 0 || u.hidden || u.resource || D[u.kind].building) continue
        if ((this.state.waygateCooldowns.get(u.id) ?? 0) > tick) continue
        if (detHypot(u.x - gate.x, u.y - gate.y) <= 96) {
          this.state.waygateCooldowns.set(u.id, tick + 40)
          u.x = destX
          u.y = destY
          u.finish(true)
          this.world.emitSpell(u, 'AEbl', {x: destX, y: destY}, 0.55, 38, u, 'cast', {x: gate.x, y: gate.y})
        }
      }
    }
  }

  private performUgcCast(
    actor: Actor,
    ext: {
      abilities: Map<string, number>
      heroSkills?: readonly string[]
      str: number
      agi: number
      int: number
      bonusStr: number
      bonusAgi: number
      bonusInt: number
    },
    rawCode: string,
    targetLoc: {x: number, y: number},
    targetUnit?: Actor,
  ): void {
    const baseSkillCode = this.state.resolveBaseAbility(ext, rawCode)
    const code = this.state.resolveMorphedAbility(ext, baseSkillCode)
    const rank = Math.max(1, this.state.getAbilityLevel(ext, code) || 1)
    const lvStats = this.state.resolveAbilityStats(code, rank)
    const fullExt = this.state.unitExtras.get(actor.id)

    // Instant free toggle-OFF for active Mana Shield (`ANms`/`ACmf`) or permanent Toggle Morph (`Abrf`/`Arav`/`Amrf`/`Arob`)
    if (fullExt?.manaShield?.abilityCode === code) {
      this.state.toggleManaShield(actor, code, rank, true)
      this.world.emitSpell(actor, 'ANms', {x: actor.x, y: actor.y}, 0.5, 42, actor, 'cast', {x: actor.x, y: actor.y})
      return
    }
    if (fullExt?.activeMorph?.abilityCode === code && fullExt.activeMorph.untilTick === 0) {
      this.state.revertUnitMorph(actor)
      this.world.emitSpell(actor, lvStats.baseCode, {x: actor.x, y: actor.y}, 0.6, 46, actor, 'cast', {x: actor.x, y: actor.y})
      return
    }

    const profile = resolveUgcSpellProfile({
      baseRawcode: lvStats.baseCode,
      castRange: lvStats.castRange,
      area: lvStats.area,
    }, code)
    const mana = lvStats.manaCost ?? 0
    const parentBook = this.findParentSpellBook(ext, code)
    const parentSpec = parentBook ? this.payload.abilities[parentBook] : undefined
    const cdKey = parentBook ? 'ugc:cast:' + parentBook : 'ugc:cast:' + baseSkillCode
    const cdSec = parentSpec?.cooldownSec ?? lvStats.cooldownSec ?? 6
    if (
      actor.energy < mana ||
      (actor.abilityCds.get(cdKey) ?? 0) > 0 ||
      (actor.abilityCds.get('ugc:cast:' + code) ?? 0) > 0
    ) return

    const cdTicks = Math.max(1, Math.round(cdSec * HZ))
    actor.energy = Math.max(0, actor.energy - mana)
    actor.abilityCds.set(cdKey, cdTicks)
    if (parentBook || baseSkillCode !== code) actor.abilityCds.set('ugc:cast:' + code, cdTicks)

    if (profile.targeting !== 'instant' && detHypot(targetLoc.x - actor.x, targetLoc.y - actor.y) > 4) {
      const ang = detAtan2(targetLoc.y - actor.y, targetLoc.x - actor.x)
      actor.angle = ang
      actor.hullAngle = ang
    }
    actor.spellAnim = actor.kind.startsWith('wc3_') ? 'Spell:' + profile.vfxId : 'Spell'
    actor.spellTicks = 16

    const abIdInt = fourccToInt(code)
    const ctx = {
      triggerUnitId: actor.id,
      spellUnitId: actor.id,
      spellAbilityId: abIdInt,
      spellTargetUnitId: targetUnit?.id,
      spellTargetLoc: targetLoc,
    }
    const fxBefore = this.state.scriptSpellEffects
    const actorsBefore = this.world.actors.length
    this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_CAST, JASS_EVENT.UNIT_SPELL_CAST, ctx)
    this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_EFFECT, JASS_EVENT.UNIT_SPELL_EFFECT, ctx)
    this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_ENDCAST, JASS_EVENT.UNIT_SPELL_ENDCAST, ctx)

    // Weather Spell Book sub-spells (e.g. A089 雨 / A08B 雾 / A082 雪)
    if (parentBook) {
      const weatherVfx = code === 'A08B' ? 'Aclf' : 'AHbz'
      this.world.emitSpell(actor, weatherVfx, {x: actor.x, y: actor.y}, 2.4, 240, actor, 'cast', {x: actor.x, y: actor.y})
      return
    }
    // Blizzard storm ultimate (e.g. 诸葛亮-冰雪暴 A07M)
    if (code === 'A07M') {
      this.world.emitSpell(actor, 'AHbz', {x: actor.x, y: actor.y}, 5.0, 200, undefined, 'cast', {x: actor.x, y: actor.y})
      return
    }

    // Intrinsic WC3 C++ Morph / Avatar / Mana Shield engine effects execute even when a map SPELL_EFFECT trigger also attaches VFX/UI
    const intrinsicBase = profile.baseCode
    const isIntrinsicMorphOrShield =
      intrinsicBase === 'AEme' || intrinsicBase === 'Abrf' || intrinsicBase === 'Arav' ||
      intrinsicBase === 'Amrf' || intrinsicBase === 'Arob' || intrinsicBase === 'ANcr' ||
      intrinsicBase === 'AHav' || intrinsicBase === 'ANms' || intrinsicBase === 'ACmf'
    if (
      (isIntrinsicMorphOrShield && actor.hp > 0 && !this.state.removedActorIds.has(actor.id)) ||
      (this.state.scriptSpellEffects === fxBefore && this.world.actors.length === actorsBefore)
    ) {
      this.executeFallbackWc3Spell(actor, ext, code, rank, targetLoc, targetUnit)
    }
  }

  private performUgcItemUse(
    actor: Actor,
    ext: {
      abilities: Map<string, number>
      items: (number | null)[]
      str: number
      agi: number
      int: number
      bonusStr: number
      bonusAgi: number
      bonusInt: number
    },
    inst: {id: number, rawcode: string, charges: number, removed?: boolean},
    actAbCode: string,
    targetLoc: {x: number, y: number},
    targetUnit?: Actor,
  ): void {
    const iSpec = this.payload.items[inst.rawcode]
    const actSpec = this.payload.abilities[actAbCode]
    const profile = resolveUgcSpellProfile(actSpec, actAbCode)
    const bCode = profile.baseCode
    const mana = actSpec?.manaCost ?? 0
    const usesCharges = Boolean(iSpec?.perishable || (iSpec?.charges !== undefined && iSpec.charges > 0))
    if (
      (usesCharges && inst.charges <= 0) ||
      actor.energy < mana ||
      (actor.abilityCds.get('ugc:item:' + inst.id) ?? 0) > 0 ||
      (actor.abilityCds.get('ugc:itemcode:' + inst.rawcode) ?? 0) > 0
    ) return

    actor.energy = Math.max(0, actor.energy - mana)
    const defaultCd = bCode === 'APsa' ? 60 : bCode === 'Absk' ? 30 : iSpec?.perishable ? 1 : 20
    const cdSec = actSpec?.cooldownSec ?? defaultCd
    const cdTicks = Math.max(1, Math.round(cdSec * HZ))

    const ctx = {
      triggerUnitId: actor.id,
      manipulatedItemId: inst.id,
      spellUnitId: actor.id,
      spellAbilityId: fourccToInt(actAbCode),
      spellTargetUnitId: targetUnit?.id,
      spellTargetLoc: targetLoc,
    }
    const fxBefore = this.state.scriptSpellEffects
    const cdsClearedProbe = '__probe_cd__'
    actor.abilityCds.set(cdsClearedProbe, 99)
    this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_USE_ITEM, JASS_EVENT.UNIT_USE_ITEM, ctx)
    this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_CAST, JASS_EVENT.UNIT_SPELL_CAST, ctx)
    this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_EFFECT, JASS_EVENT.UNIT_SPELL_EFFECT, ctx)
    this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_ENDCAST, JASS_EVENT.UNIT_SPELL_ENDCAST, ctx)
    const didResetCds = !actor.abilityCds.has(cdsClearedProbe)
    actor.abilityCds.delete(cdsClearedProbe)

    // Always place the item itself on cooldown (even after 冰晶羽扇 UnitResetCooldown!)
    actor.abilityCds.set('ugc:item:' + inst.id, cdTicks)
    actor.abilityCds.set('ugc:itemcode:' + inst.rawcode, cdTicks)

    if (didResetCds || actSpec?.name?.includes('重置')) {
      for (const k of [...actor.abilityCds.keys()]) {
        if (!k.startsWith('ugc:item')) actor.abilityCds.delete(k)
      }
      this.world.emitSpell(actor, 'Adis', actor, 0.9, 54, actor, 'cast', actor)
    } else if (bCode === 'AIh1' || bCode === 'AIh2' || bCode === 'AIhx' || bCode === 'AIrl' || bCode === 'AIhe') {
      const fallbackHeal = bCode === 'AIhx' ? 50 : bCode === 'AIh1' ? 250 : bCode === 'AIrl' ? 350 : 500
      const heal = actSpec?.dataA && actSpec.dataA > 0 ? actSpec.dataA : fallbackHeal
      actor.hp = Math.min(actor.maxHp, actor.hp + heal)
      this.world.emitSpell(actor, 'AHhb', actor, 0.75, 40, actor, 'hit', actor)
    } else if (bCode === 'AIdb' || bCode === 'AIha') {
      const heal = actSpec?.dataA && actSpec.dataA > 0 ? actSpec.dataA : 300
      for (const ally of this.world.actors) {
        if (ally.hp <= 0 || ally.hidden || ally.resource || D[ally.kind].building) continue
        if (this.world.isAlly(actor.team, ally.team) && detHypot(ally.x - actor.x, ally.y - actor.y) <= 240) {
          ally.hp = Math.min(ally.maxHp, ally.hp + heal)
        }
      }
      this.world.emitSpell(actor, 'AEtq', actor, 1.1, 200, actor, 'cast', actor)
    } else if (bCode === 'AIpr' || bCode === 'AIm1' || bCode === 'AIm2' || bCode === 'AIma') {
      const manaGain = actSpec?.dataB ?? actSpec?.dataA ?? 180
      actor.energy = Math.min(actor.maxEnergy, actor.energy + manaGain)
      this.world.emitSpell(actor, 'Arpm', actor, 0.75, 40, actor, 'hit', actor)
    } else if (bCode === 'AIda') {
      const arm = actSpec?.dataA && actSpec.dataA > 0 ? actSpec.dataA : 6
      for (const ally of this.world.actors) {
        if (ally.hp <= 0 || ally.hidden || ally.resource || D[ally.kind].building) continue
        if (this.world.isAlly(actor.team, ally.team) && detHypot(ally.x - actor.x, ally.y - actor.y) <= 240) {
          this.state.addTempBuff(ally, 'item:AIda', 20, {armorBonus: arm})
        }
      }
      this.world.emitSpell(actor, 'AHds', actor, 1.2, 180, actor, 'cast', actor)
    } else if (bCode === 'APsa' || bCode === 'AIsa') {
      for (const ally of this.world.actors) {
        if (ally.hp <= 0 || ally.hidden || ally.resource || D[ally.kind].building) continue
        if (this.world.isAlly(actor.team, ally.team) && detHypot(ally.x - actor.x, ally.y - actor.y) <= 240) {
          this.state.addTempBuff(ally, 'item:APsa', 10, {speedMul: 1.85})
        }
      }
      this.world.emitSpell(actor, 'Ablo', actor, 1.1, 180, actor, 'cast', actor)
    } else if (bCode === 'AIv1' || bCode === 'AIv2') {
      actor.fieldCloakTicks = Math.max(actor.fieldCloakTicks, 15 * HZ)
      this.world.emitSpell(actor, 'Aivs', actor, 15, 36, actor, 'cast', actor)
    } else if (bCode === 'AIbk') {
      const origin = {x: actor.x, y: actor.y}
      actor.x = targetLoc.x
      actor.y = targetLoc.y
      actor.finish(true)
      this.world.emitSpell(actor, 'AEbl', targetLoc, 0.55, 42, actor, 'cast', origin)
    } else if (bCode === 'AIfz') {
      const tgt = targetUnit && this.world.isEnemy(actor.team, targetUnit.team)
        ? targetUnit
        : this.findNearestSpellTarget(actor, targetLoc, bCode)
      if (tgt) {
        const boltDmg = actSpec?.dataA && actSpec.dataA > 10 ? actSpec.dataA : 400
        this.world.emitSpell(actor, 'AUdc', {x: tgt.x, y: tgt.y}, 0.6, 36, tgt, 'cast', {x: actor.x, y: actor.y})
        this.vm.natives.get('UnitDamageTarget')?.([makeJassHandle('unit', actor.id), makeJassHandle('unit', tgt.id), boltDmg], this.vm)
      }
    } else if (bCode === 'AIcy') {
      const tgt = targetUnit ?? this.findNearestSpellTarget(actor, targetLoc, bCode)
      if (tgt && !D[tgt.kind].building) {
        tgt.rootTicks = Math.max(tgt.rootTicks, 4 * HZ)
        this.world.emitSpell(actor, 'Acyc', tgt, 4, 36, tgt, 'cast', {x: actor.x, y: actor.y})
      }
    } else if (bCode === 'AIdi' || bCode === 'AIfg') {
      const rad = 180
      this.world.emitSpell(actor, bCode === 'AIfg' ? 'Aclf' : 'Adis', targetLoc, bCode === 'AIfg' ? 6 : 0.9, rad, undefined, 'cast', {x: actor.x, y: actor.y})
      for (const foe of this.world.actors.slice()) {
        if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || !this.world.isEnemy(actor.team, foe.team)) continue
        if (detHypot(foe.x - targetLoc.x, foe.y - targetLoc.y) <= rad) {
          if (bCode === 'AIfg' && !D[foe.kind].building) foe.slowTicks = Math.max(foe.slowTicks, 6 * HZ)
          if (foe.timedLifeMax > 0) {
            this.vm.natives.get('UnitDamageTarget')?.([makeJassHandle('unit', actor.id), makeJassHandle('unit', foe.id), 300], this.vm)
          }
        }
      }
    } else if (bCode === 'AIhw') {
      const wcP = this.state.teamToWc3(actor.team)
      const ward = this.state.spawnUnit(wcP, 'ohwd', this.state.toWc3X(targetLoc.x), this.state.toWc3Y(targetLoc.y), 270)
      ward.timedLifeTicks = 30 * HZ
      ward.timedLifeMax = 30 * HZ
      this.world.emitSpell(actor, 'Ahwd', targetLoc, 1.2, 160, ward, 'cast', targetLoc)
    } else if (this.state.scriptSpellEffects === fxBefore) {
      this.executeFallbackWc3Spell(actor, ext, actAbCode, 1, targetLoc, targetUnit)
    }

    if (usesCharges && inst.charges > 0) {
      inst.charges--
      if (iSpec?.perishable && inst.charges <= 0) {
        this.state.removeItemInstance(inst.id)
      }
    }
  }

  private findNearestSpellTarget(caster: Actor, at: {x: number, y: number}, baseCode: string): Actor | undefined {
    const wantAlly = baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw' ||
      baseCode === 'Ablo' || baseCode === 'AUfu' || baseCode === 'Ainf'
    let best: Actor | undefined
    let bestDist = 210
    for (const u of this.world.actors) {
      if (u.hp <= 0 || u.hidden || u.resource || u.invulnerable) continue
      const ok = wantAlly ? this.world.isAlly(caster.team, u.team) : this.world.isEnemy(caster.team, u.team)
      if (!ok) continue
      const d = detHypot(u.x - at.x, u.y - at.y)
      if (d < bestDist) { bestDist = d; best = u }
    }
    return best
  }

  private executeFallbackWc3Spell(
    caster: Actor,
    ext: {str: number, agi: number, int: number, bonusStr: number, bonusAgi: number, bonusInt: number},
    code: string,
    rank: number,
    targetLoc: {x: number, y: number},
    targetUnit?: Actor,
  ): void {
    const aSpec = this.payload.abilities[code]
    const lvStats = this.state.resolveAbilityStats(code, rank)
    const profile = resolveUgcSpellProfile({
      baseRawcode: lvStats.baseCode,
      castRange: lvStats.castRange,
      area: lvStats.area,
    }, code)
    const baseCode = profile.baseCode
    const defBuff = DEFAULT_SPELL_BUFF_CODES[baseCode]
    const spellBuffCode = lvStats.buffId || defBuff?.code
    const spellDur = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 10
    if (baseCode === 'ANcl' || baseCode === 'Aspb') return
    const maxStat = Math.max(ext.str + ext.bonusStr, ext.agi + ext.bonusAgi, ext.int + ext.bonusInt)
    const dmgNative = this.vm.natives.get('UnitDamageTarget')
    const casterH = makeJassHandle('unit', caster.id)

    if (baseCode === 'AEbl' || baseCode === 'AHmt') {
      const origin = {x: caster.x, y: caster.y}
      caster.x = targetLoc.x
      caster.y = targetLoc.y
      caster.finish(true)
      this.world.emitSpell(caster, 'AEbl', targetLoc, 0.55, 42, caster, 'cast', origin)
      return
    }
    if (baseCode === 'ANtm' && targetUnit && this.world.isEnemy(caster.team, targetUnit.team) && !targetUnit.hero && !D[targetUnit.kind].building) {
      const factor = lvStats.dataA && lvStats.dataA > 0 ? lvStats.dataA : 1.0
      const unitGold = Math.max(25, this.payload.units[targetUnit.ugcRawcode ?? '']?.goldCost ?? 50)
      this.world.money[caster.team] = (this.world.money[caster.team] ?? 0) + Math.max(10, Math.round(unitGold * factor))
      this.world.emitSpell(caster, 'AHhb', {x: targetUnit.x, y: targetUnit.y}, 0.85, 42, targetUnit, 'cast', {x: caster.x, y: caster.y})
      dmgNative?.([casterH, makeJassHandle('unit', targetUnit.id), targetUnit.hp + 99999, false, false, 0, 26, 0], this.vm)
      return
    }
    if (baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw' || baseCode === 'AEtq') {
      const heal = (lvStats.dataA && lvStats.dataA > 10 ? lvStats.dataA : 150 * rank) + (ext.int + ext.bonusInt) * 2
      const tgt = targetUnit && this.world.isAlly(caster.team, targetUnit.team) ? targetUnit : caster
      tgt.hp = Math.min(tgt.maxHp, tgt.hp + heal)
      if (spellBuffCode) this.state.applyUnitBuff(tgt, spellBuffCode, spellDur, false)
      this.world.emitSpell(caster, baseCode === 'AEtq' ? 'AEtq' : 'AHhb', tgt, 0.8, 48, tgt, 'hit', {x: caster.x, y: caster.y})
      return
    }
    // Summon Tornado / Ward (`AIsw`, `ANto`, `Arsp`, e.g. 诸葛亮-飓风 A08A, 庞统-龙卷风 A003)
    if (baseCode === 'AIsw' || baseCode === 'ANto' || baseCode === 'Arsp') {
      const wcP = this.state.teamToWc3(caster.team)
      const sumCode = lvStats.summonUnit && this.payload.units[lvStats.summonUnit] ? lvStats.summonUnit : 'ntor'
      const sum = this.state.spawnUnit(wcP, sumCode, this.state.toWc3X(targetLoc.x), this.state.toWc3Y(targetLoc.y), 270)
      sum.timedLifeTicks = 10 * HZ
      sum.timedLifeMax = 10 * HZ
      this.state.fireUnitEvent(caster, JASS_EVENT.PLAYER_UNIT_SUMMON, JASS_EVENT.UNIT_SUMMON, {
        triggerUnitId: caster.id,
        summoningUnitId: caster.id,
        summonedUnitId: sum.id,
      })
      const dps = (baseCode === 'Arsp' ? 55 : 30) + 25 * rank + Math.round((ext.int + ext.bonusInt) * 0.6)
      this.world.emitSpell(caster, 'ANto', targetLoc, 10, 125, undefined, 'cast', targetLoc)
      this.activeVortices.push({
        casterId: caster.id,
        unitId: sum.hp > 0 ? sum.id : undefined,
        x: targetLoc.x,
        y: targetLoc.y,
        radius: baseCode === 'Arsp' ? 165 : 130,
        dps,
        untilTick: this.world.tick + 10 * HZ,
      })
      return
    }
    // Bladestorm & Locust Swarm (`AOww` 关羽/夏侯渊旋风斩, `AUls` 夏侯惇九幽万魂噬/马岱鹰眼)
    if (baseCode === 'AOww' || baseCode === 'AUls') {
      const dur = baseCode === 'AOww' ? 6.5 : 12
      const rad = baseCode === 'AOww' ? 115 : 185
      const dps = lvStats.dataA && lvStats.dataA > 10
        ? lvStats.dataA
        : (baseCode === 'AOww' ? (105 + 45 * (rank - 1)) : (55 + 25 * (rank - 1)))
      if (baseCode === 'AOww') caster.rootTicks = 0
      if (spellBuffCode) this.state.applyUnitBuff(caster, spellBuffCode, dur, false)
      this.world.emitSpell(caster, baseCode, {x: caster.x, y: caster.y}, dur, rad, caster, 'cast', {x: caster.x, y: caster.y})
      this.activeVortices.push({
        casterId: caster.id,
        unitId: caster.id,
        x: caster.x,
        y: caster.y,
        radius: rad,
        dps,
        lifesteal: baseCode === 'AUls' ? 0.65 : undefined,
        untilTick: this.world.tick + Math.round(dur * HZ),
      })
      return
    }
    // Mirror Image (`AOmi` 服部半藏/魏延/太史慈分身术)
    if (baseCode === 'AOmi') {
      const wcP = this.state.teamToWc3(caster.team)
      const count = Math.min(3, Math.max(1, rank))
      this.world.emitSpell(caster, 'AOmi', {x: caster.x, y: caster.y}, 0.8, 56, caster, 'cast', {x: caster.x, y: caster.y})
      for (let i = 0; i < count; i++) {
        const ang = caster.angle + (i - (count - 1) * 0.5) * 1.1
        const clone = this.state.spawnUnit(
          wcP,
          caster.ugcRawcode ?? 'hfoo',
          this.state.toWc3X(caster.x + detCos(ang) * 44),
          this.state.toWc3Y(caster.y + detSin(ang) * 44),
          270,
        )
        clone.hero = false
        clone.scIllusion = true
        clone.maxHp = Math.max(200, Math.round(caster.maxHp * 0.65))
        clone.hp = clone.maxHp
        clone.timedLifeTicks = 25 * HZ
        clone.timedLifeMax = 25 * HZ
      }
      return
    }
    // Corpse-based Necromancer Raise Dead (`Arai`, `AIrd`) & Death Knight Animate Dead (`AUan`)
    if (baseCode === 'Arai' || baseCode === 'AIrd') {
      const wcP = this.state.teamToWc3(caster.team)
      const searchR = Math.max(225, ((lvStats.castRange || 600) * 3) / 8)
      const consumed = this.state.consumeCorpsesNear(caster.x, caster.y, searchR, 1)
      if (consumed.length === 0) {
        // Refund mana & cooldown when no corpse is available nearby
        caster.energy = Math.min(caster.maxEnergy, caster.energy + (lvStats.manaCost ?? 75))
        caster.abilityCds.delete('ugc:cast:' + code)
        if (caster.team === 0) this.world.setNote(0, '附近没有可召唤的尸体')
        return
      }
      const corpse = consumed[0]
      const skelCode = lvStats.summonUnit && this.payload.units[lvStats.summonUnit] ? lvStats.summonUnit : 'uske'
      const skelCount = Math.max(1, Math.min(4, Math.round(lvStats.dataA && lvStats.dataA >= 1 && lvStats.dataA <= 6 ? lvStats.dataA : 2)))
      const lifeSec = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 40
      let firstSkel: Actor | undefined
      for (let k = 0; k < skelCount; k++) {
        const sk = this.state.spawnUnit(wcP, skelCode, this.state.toWc3X(corpse.x + k * 22), this.state.toWc3Y(corpse.y), 270)
        sk.timedLifeTicks = Math.round(lifeSec * HZ)
        sk.timedLifeMax = Math.round(lifeSec * HZ)
        firstSkel ??= sk
        this.state.fireUnitEvent(caster, JASS_EVENT.PLAYER_UNIT_SUMMON, JASS_EVENT.UNIT_SUMMON, {
          triggerUnitId: caster.id,
          summoningUnitId: caster.id,
          summonedUnitId: sk.id,
        })
      }
      this.world.emitSpell(caster, 'AUan', {x: corpse.x, y: corpse.y}, 0.9, 44, firstSkel, 'cast', {x: caster.x, y: caster.y})
      return
    }
    if (baseCode === 'AUan') {
      const wcP = this.state.teamToWc3(caster.team)
      const maxRaise = Math.max(1, Math.min(6, Math.round(lvStats.dataA && lvStats.dataA >= 1 && lvStats.dataA <= 12 ? lvStats.dataA : 6)))
      const consumed = this.state.consumeCorpsesNear(caster.x, caster.y, 340, maxRaise)
      const lifeSec = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 40
      if (consumed.length > 0) {
        let firstRaised: Actor | undefined
        for (const c of consumed) {
          const rev = this.state.spawnUnit(wcP, c.rawcode, this.state.toWc3X(c.x), this.state.toWc3Y(c.y), 270)
          rev.maxHp = Math.max(rev.maxHp, c.maxHp)
          rev.hp = rev.maxHp
          rev.invulnerable = true
          rev.timedLifeTicks = Math.round(lifeSec * HZ)
          rev.timedLifeMax = Math.round(lifeSec * HZ)
          firstRaised ??= rev
          this.state.fireUnitEvent(caster, JASS_EVENT.PLAYER_UNIT_SUMMON, JASS_EVENT.UNIT_SUMMON, {
            triggerUnitId: caster.id,
            summoningUnitId: caster.id,
            summonedUnitId: rev.id,
          })
        }
        this.world.emitSpell(caster, 'AUan', {x: caster.x, y: caster.y}, 1.2, 84, firstRaised, 'cast', {x: caster.x, y: caster.y})
        return
      }
    }
    // Companions, Beasts, Wards & Skeletons (`AHwe`, `Arsg`, `Aesr`, `AEst`, `AUan` fallback, `AOsf`, `Ahwd`, `AOsw`, `Asta`, `Aeye`)
    if (
      baseCode === 'AHwe' || baseCode === 'ANsg' || baseCode === 'ANsq' ||
      baseCode === 'ANsw' || baseCode === 'Arsg' || baseCode === 'Aesr' || baseCode === 'AEst' ||
      baseCode === 'AEfn' || baseCode === 'AUan' || baseCode === 'AOwd' ||
      baseCode === 'AOsf' || baseCode === 'Ahwd' || baseCode === 'AOsw' || baseCode === 'Asta' || baseCode === 'Aeye'
    ) {
      const wcP = this.state.teamToWc3(caster.team)
      const spawnAt = profile.targeting === 'point' ? targetLoc : {x: caster.x + 32, y: caster.y - 32}
      const sumCode = lvStats.summonUnit && this.payload.units[lvStats.summonUnit]
        ? lvStats.summonUnit
        : (baseCode === 'AOwd' || baseCode === 'AOsw' || baseCode === 'Ahwd')
          ? 'ohwd'
          : baseCode === 'AHwe' ? 'hwat'
          : (baseCode === 'ANsw' || baseCode === 'AEst') ? 'nwe1'
          : (baseCode === 'AEfn' || baseCode === 'Aesr') ? 'efon'
          : baseCode === 'AUan' ? 'uske'
          : 'ngz1'
      const count = baseCode === 'AUan' || baseCode === 'AOsf' ? 2 : 1
      let firstSum: Actor | undefined
      for (let k = 0; k < count; k++) {
        const sum = this.state.spawnUnit(wcP, sumCode, this.state.toWc3X(spawnAt.x + k * 28), this.state.toWc3Y(spawnAt.y), 270)
        sum.maxHp = Math.max(sum.maxHp, 350 * rank + maxStat * 10)
        sum.hp = sum.maxHp
        const lifeSec = baseCode === 'AHwe' && (lvStats.cooldownSec ?? 0) >= 120 ? 80 : 35
        sum.timedLifeTicks = lifeSec * HZ
        sum.timedLifeMax = lifeSec * HZ
        firstSum ??= sum
        this.state.fireUnitEvent(caster, JASS_EVENT.PLAYER_UNIT_SUMMON, JASS_EVENT.UNIT_SUMMON, {
          triggerUnitId: caster.id,
          summoningUnitId: caster.id,
          summonedUnitId: sum.id,
        })
      }
      this.world.emitSpell(caster, profile.vfxId, spawnAt, 0.9, 54, firstSum, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Wind Walk (`AOwk`, `ANwk` 服部半藏-隐斩 / 风行刃)
    if (baseCode === 'AOwk' || baseCode === 'ANwk') {
      const dur = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : (10 + 2 * rank)
      caster.fieldCloakTicks = Math.max(caster.fieldCloakTicks, Math.round(dur * HZ))
      this.state.addTempBuff(caster, 'spell:windwalk', dur, {speedMul: 1.3 + 0.08 * rank, atkBonus: 35 * rank}, spellBuffCode, false)
      this.world.emitSpell(caster, 'AOwk', {x: caster.x, y: caster.y}, dur, 40, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Frenzy / Berserk (`Afzy`, `Absk` 赵云-无双 / 许褚-白热 / 黄月瑛-狂气 / 张飞-狂战士 / 黄忠-箭术)
    if (baseCode === 'Afzy' || baseCode === 'Absk') {
      const dur = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : (8 + 2 * rank)
      caster.stimTicks = Math.max(caster.stimTicks, Math.round(dur * HZ))
      this.state.addTempBuff(caster, 'spell:frenzy', dur, {speedMul: 1.25, atkBonus: 18 * rank}, spellBuffCode, false)
      this.world.emitSpell(caster, baseCode, {x: caster.x, y: caster.y}, dur, 44, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Mana Shield (`ANms` 血魔盾/法力护盾, `ACmf`)
    if (baseCode === 'ANms' || baseCode === 'ACmf') {
      this.state.toggleManaShield(caster, code, rank)
      this.world.emitSpell(caster, 'ANms', {x: caster.x, y: caster.y}, 0.8, 46, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Shadowmeld / Invisibility (`Ashm`, `Aivs`)
    if (baseCode === 'Ashm' || baseCode === 'Aivs') {
      const dur = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 20
      caster.fieldCloakTicks = Math.max(caster.fieldCloakTicks, Math.round(dur * HZ))
      this.world.emitSpell(caster, 'Aivs', {x: caster.x, y: caster.y}, dur, 40, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Unit Form Morph (`AEme` 恶魔变身/黄月瑛-凤穿, `Abrf` 熊形态, `Arav`/`Amrf` 乌鸦形态, `Arob` 机械形态, `ANcr` 化学狂暴)
    if (
      baseCode === 'AEme' || baseCode === 'Abrf' || baseCode === 'Arav' ||
      baseCode === 'Amrf' || baseCode === 'Arob' || baseCode === 'ANcr'
    ) {
      const defaultAlt: Readonly<Record<string, string>> = {
        AEme: 'Edmm',
        Abrf: 'edcm',
        Arav: 'edtm',
        Amrf: 'edtm',
        Arob: 'Nrob',
        ANcr: caster.ugcRawcode ?? 'Nalc',
      }
      const altCode = lvStats.morphUnit || defaultAlt[baseCode] || (caster.ugcRawcode ?? 'Edmm')
      const explicitHeroDur = aSpec?.levelData?.[rank]?.heroDurationSec ?? aSpec?.heroDurationSec
      const isPermanentToggle =
        (baseCode === 'Abrf' || baseCode === 'Arav' || baseCode === 'Amrf' || baseCode === 'Arob') &&
        !(explicitHeroDur && explicitHeroDur > 0)
      const dur = isPermanentToggle
        ? 0
        : (explicitHeroDur && explicitHeroDur > 0
          ? explicitHeroDur
          : (baseCode === 'ANcr' ? (lvStats.heroDurationSec || 25) : (lvStats.heroDurationSec && lvStats.heroDurationSec >= 5 ? lvStats.heroDurationSec : 60)))
      const hpBonus = baseCode === 'AEme'
        ? (lvStats.dataE !== undefined ? lvStats.dataE : 500)
        : 0
      const speedMul = baseCode === 'ANcr'
        ? 1 + (lvStats.dataE && lvStats.dataE > 0 && lvStats.dataE <= 3 ? lvStats.dataE : 0.5)
        : 1
      caster.rootTicks = 0
      this.state.morphUnitForm(caster, code, altCode, dur, {hpBonus, speedMul})
      if (baseCode === 'ANcr') {
        caster.stimTicks = Math.max(caster.stimTicks, Math.round((dur || 25) * HZ))
      }
      if (spellBuffCode && dur > 0) this.state.applyUnitBuff(caster, spellBuffCode, dur, false)
      this.world.emitSpell(caster, baseCode === 'AEme' ? 'AEme' : 'AHav', {x: caster.x, y: caster.y}, 1.5, 52, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Avatar & Divine Shield (`AHav` 张飞-万夫莫敌 / 项羽-力拔山兮, `AHds`)
    if (baseCode === 'AHav' || baseCode === 'AHds') {
      const dur = (lvStats.heroDurationSec && lvStats.heroDurationSec > 0 ? lvStats.heroDurationSec : lvStats.durationSec) ||
        (baseCode === 'AHds' ? (15 + 10 * (rank - 1)) : 25)
      caster.rootTicks = 0
      caster.slowTicks = 0
      this.state.removeUnitBuffs(caster, false, true)
      if (baseCode === 'AHds') {
        const full = this.state.unitExtras.get(caster.id)
        if (full) full.magicImmuneUntilTick = Math.max(full.magicImmuneUntilTick, this.world.tick + Math.round(dur * HZ))
        this.state.addTempBuff(caster, 'spell:AHds', dur, {armorBonus: 50}, spellBuffCode || 'BHds', false)
      } else {
        // Authentic W3A Hav1=DataA (armor), Hav2=DataB (HP), Hav3=DataC (attack), Hav4=DataD (magic immunity)
        const armBonus = lvStats.dataA !== undefined ? lvStats.dataA : 5
        const hpBonus = lvStats.dataB !== undefined ? lvStats.dataB : 500
        const atkBonus = lvStats.dataC !== undefined ? lvStats.dataC : 20
        const full = this.state.unitExtras.get(caster.id)
        if (full && (lvStats.dataD === undefined || lvStats.dataD > 0)) {
          full.magicImmuneUntilTick = Math.max(full.magicImmuneUntilTick, this.world.tick + Math.round(dur * HZ))
        }
        this.state.addTempBuff(caster, 'spell:AHav', dur, {hpBonus, atkBonus, armorBonus: armBonus}, spellBuffCode || 'BHav', false)
      }
      this.world.emitSpell(caster, 'AHav', {x: caster.x, y: caster.y}, 1.5, 52, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Roar (`Ara2`, `Aroa` 单于阿速达-怒吼)
    if (baseCode === 'Ara2' || baseCode === 'Aroa') {
      const dur = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 20
      const mul = lvStats.dataA && lvStats.dataA > 0 && lvStats.dataA <= 5 ? lvStats.dataA : (0.15 + 0.08 * rank)
      for (const ally of this.world.actors) {
        if (ally.hp <= 0 || ally.hidden || ally.resource || D[ally.kind].building) continue
        if (this.world.isAlly(caster.team, ally.team) && detHypot(ally.x - caster.x, ally.y - caster.y) <= 220) {
          this.state.addTempBuff(ally, 'spell:roar', dur, {atkMul: mul}, spellBuffCode, false)
        }
      }
      this.world.emitSpell(caster, 'Ara2', {x: caster.x, y: caster.y}, 1.1, 160, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Ally Armor / Bloodlust / Lightning Shield (`Ainf`, `AUfu`, `Ablo`, `Alsh`)
    if (baseCode === 'Ainf' || baseCode === 'AUfu' || baseCode === 'Ablo' || baseCode === 'Alsh') {
      const tgt = targetUnit ?? caster
      const dur = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 15
      if (baseCode === 'Ablo') {
        tgt.stimTicks = Math.max(tgt.stimTicks, Math.round(dur * HZ))
        this.state.addTempBuff(tgt, 'spell:Ablo', dur, {speedMul: 1.25, atkBonus: 14 * rank}, spellBuffCode, false)
      } else if (baseCode === 'Alsh') {
        this.state.applyUnitBuff(tgt, spellBuffCode, dur, false)
        this.activeVortices.push({
          casterId: caster.id,
          unitId: tgt.id,
          x: tgt.x,
          y: tgt.y,
          radius: 95,
          dps: 30 + 15 * rank,
          untilTick: this.world.tick + Math.round(dur * HZ),
        })
      } else {
        this.state.addTempBuff(tgt, 'spell:' + baseCode, dur, {armorBonus: 3 + 2 * rank, atkBonus: baseCode === 'Ainf' ? 10 * rank : 0}, spellBuffCode, false)
      }
      this.world.emitSpell(caster, baseCode, tgt, 10, 44, tgt, 'cast', {x: caster.x, y: caster.y})
      return
    }
    // Death Pact (`AUdp` 曹洪-灵魂飨宴)
    if (baseCode === 'AUdp') {
      caster.hp = Math.min(caster.maxHp, caster.hp + 250 * rank + maxStat * 4)
      this.world.emitSpell(caster, 'AUdp', {x: caster.x, y: caster.y}, 1.0, 48, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    if (!dmgNative) return

    const hasExplicitLvA = aSpec?.levelData?.[rank]?.dataA !== undefined
    const specData = lvStats.dataA && lvStats.dataA > 1 ? lvStats.dataA : 95
    const baseDmg = (hasExplicitLvA && specData > 5
      ? specData
      : Math.max(85 + 60 * (rank - 1), specData * (0.75 + 0.45 * (rank - 1)))) + maxStat * (0.8 + 0.35 * rank)

    // Bouncing Chain Lightning (`AOcl`, `ACcl`, e.g. 诸葛亮-暴雷雨 A087: 80/145/205/265 across 2/3/4/5 targets!)
    if (baseCode === 'AOcl' || baseCode === 'ACcl') {
      const maxTargets = 1 + rank
      const hitIds = new Set<number>()
      let cur = (targetUnit && this.world.isEnemy(caster.team, targetUnit.team))
        ? targetUnit
        : this.findNearestSpellTarget(caster, targetLoc, baseCode)
      let prevPos = {x: caster.x, y: caster.y}
      let curDmg = baseDmg
      for (let hop = 0; hop < maxTargets && cur; hop++) {
        hitIds.add(cur.id)
        this.world.emitSpell(caster, 'AOcl', {x: cur.x, y: cur.y}, 0.5, 28, cur, hop === 0 ? 'cast' : 'hit', prevPos)
        dmgNative([casterH, makeJassHandle('unit', cur.id), curDmg], this.vm)
        prevPos = {x: cur.x, y: cur.y}
        curDmg *= 0.88
        let next: Actor | undefined
        let bestD = 210
        for (const cand of this.world.actors) {
          if (cand.hp <= 0 || cand.hidden || cand.resource || cand.invulnerable || hitIds.has(cand.id)) continue
          if (D[cand.kind].building || !this.world.isEnemy(caster.team, cand.team)) continue
          const d = detHypot(cand.x - prevPos.x, cand.y - prevPos.y)
          if (d < bestD) { bestD = d; next = cand }
        }
        cur = next
      }
      return
    }

    // Directional Line Wave (`AOsh`, `AUcs`, `AUim`, `ANbf`, `ANcf`)
    if (baseCode === 'AOsh' || baseCode === 'AUcs' || baseCode === 'AUim' || baseCode === 'ANbf' || baseCode === 'ANcf') {
      const dx = targetLoc.x - caster.x, dy = targetLoc.y - caster.y
      const len = detHypot(dx, dy)
      const ux = len > 1 ? dx / len : detCos(caster.angle), uy = len > 1 ? dy / len : detSin(caster.angle)
      const reach = 270, halfW = 68
      const endPt = {x: caster.x + ux * reach, y: caster.y + uy * reach}
      this.world.emitSpell(caster, profile.vfxId, endPt, 0.75, halfW, undefined, 'cast', {x: caster.x, y: caster.y})
      for (const foe of this.world.actors.slice()) {
        if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || !this.world.isEnemy(caster.team, foe.team)) continue
        const rx = foe.x - caster.x, ry = foe.y - caster.y
        const along = rx * ux + ry * uy
        if (along < -20 || along > reach + 24) continue
        if (Math.abs(rx * uy - ry * ux) <= halfW + D[foe.kind].r) {
          if (baseCode === 'AUim' && !D[foe.kind].building) foe.rootTicks = Math.max(foe.rootTicks, Math.round(1.6 * HZ))
          dmgNative([casterH, makeJassHandle('unit', foe.id), baseDmg], this.vm)
        }
      }
      return
    }

    // Spell Steal (`Asps`), Abolish Magic (`Aadm`), & AoE Dispel Magic (`Adis`, `Adsm`, `AIdi`)
    if (baseCode === 'Asps' && targetUnit) {
      this.state.stealOrTransferBuff(caster, targetUnit)
      this.world.emitSpell(caster, 'Adis', {x: targetUnit.x, y: targetUnit.y}, 0.85, 40, targetUnit, 'cast', {x: caster.x, y: caster.y})
      return
    }
    if (baseCode === 'Aadm' && targetUnit) {
      const sumDmg = lvStats.dataB && lvStats.dataB > 10 ? lvStats.dataB : 300
      this.state.dispelUnitMagic(caster, targetUnit, sumDmg)
      this.world.emitSpell(caster, 'Adis', {x: targetUnit.x, y: targetUnit.y}, 0.85, 40, targetUnit, 'cast', {x: caster.x, y: caster.y})
      return
    }
    if (baseCode === 'Adis' || baseCode === 'Adsm' || baseCode === 'AIdi') {
      const dispRad = Math.max(105, Math.min(320, profile.radiusWorld ?? 135))
      const sumDmg = lvStats.dataB && lvStats.dataB > 10 ? lvStats.dataB : 200
      for (const u of this.world.actors.slice()) {
        if (u.hp <= 0 || u.hidden || u.resource || D[u.kind].building) continue
        if (detHypot(u.x - targetLoc.x, u.y - targetLoc.y) <= dispRad) {
          this.state.dispelUnitMagic(caster, u, sumDmg)
        }
      }
      this.world.emitSpell(caster, 'Adis', targetLoc, 0.95, dispRad, undefined, 'cast', {x: caster.x, y: caster.y})
      return
    }

    // Single-target Possession/Charm (`ANch`, `Achd`, `ACch`, `Apos`), Air-to-Ground Ensnare/Web (`Aens`, `ACen`, `Aweb`) & Cyclone (`Acyc`, `ACcy`, `AIcy`)
    if (targetUnit && this.world.isEnemy(caster.team, targetUnit.team) && !D[targetUnit.kind].building) {
      if (baseCode === 'ANch' || baseCode === 'Achd' || baseCode === 'ACch' || baseCode === 'Apos') {
        if (!targetUnit.hero && !this.state.isMagicImmune(targetUnit)) {
          this.world.emitSpell(caster, profile.vfxId, {x: targetUnit.x, y: targetUnit.y}, 0.85, 36, targetUnit, 'cast', {x: caster.x, y: caster.y})
          const setOwner = this.vm.natives.get('SetUnitOwner')
          if (setOwner) {
            setOwner([makeJassHandle('unit', targetUnit.id), makeJassHandle('player', this.state.teamToWc3(caster.team)), true], this.vm)
          } else {
            targetUnit.team = caster.team
            this.world.invalidateIndex()
          }
          targetUnit.finish(true)
          if (baseCode === 'Apos' && !caster.hero) {
            caster.hp = 0
            caster.hidden = true
            caster.fatalDeathType = 'remove'
            this.state.removedActorIds.add(caster.id)
          }
        }
        return
      }
      if (baseCode === 'Aens' || baseCode === 'ACen' || baseCode === 'Aweb') {
        const ensDur = lvStats.heroDurationSec && targetUnit.hero
          ? lvStats.heroDurationSec
          : (lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 12)
        this.world.emitSpell(caster, 'Aens', {x: targetUnit.x, y: targetUnit.y}, 0.85, 36, targetUnit, 'cast', {x: caster.x, y: caster.y})
        this.state.applyAirGroundPull(targetUnit, ensDur, spellBuffCode || (baseCode === 'Aweb' ? 'Bweb' : 'Bens'))
        return
      }
      if (baseCode === 'Acyc' || baseCode === 'ACcy' || baseCode === 'AIcy') {
        if (!this.state.isMagicImmune(targetUnit)) {
          const cycDur = lvStats.heroDurationSec && targetUnit.hero
            ? lvStats.heroDurationSec
            : (lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 6)
          this.world.emitSpell(caster, 'Acyc', {x: targetUnit.x, y: targetUnit.y}, 0.85, 36, targetUnit, 'cast', {x: caster.x, y: caster.y})
          this.state.applyCycloneLift(targetUnit, cycDur, spellBuffCode || 'Bcyc')
        }
        return
      }
    }

    // Single-target bolts, disables, mana burn, life drain, purge & orb arrows
    if (targetUnit && this.world.isEnemy(caster.team, targetUnit.team) && profile.targeting === 'unit' && (lvStats.area ?? 0) <= 0) {
      if (this.state.isMagicImmune(targetUnit)) return
      this.world.emitSpell(caster, profile.vfxId, {x: targetUnit.x, y: targetUnit.y}, 0.85, 36, targetUnit, 'cast', {x: caster.x, y: caster.y})
      if (baseCode === 'AEmb') {
        const burned = Math.min(targetUnit.energy, 60 + 55 * rank)
        targetUnit.energy = Math.max(0, targetUnit.energy - burned)
        dmgNative([casterH, makeJassHandle('unit', targetUnit.id), Math.max(55 * rank, burned)], this.vm)
        return
      }
      if (baseCode === 'ANdr' || baseCode === 'AHdr') {
        dmgNative([casterH, makeJassHandle('unit', targetUnit.id), baseDmg], this.vm)
        caster.hp = Math.min(caster.maxHp, caster.hp + baseDmg * 0.75)
        return
      }
      if (baseCode === 'Aprg') {
        if (!D[targetUnit.kind].building) {
          targetUnit.slowTicks = Math.max(targetUnit.slowTicks, 4 * HZ)
          this.state.applyUnitBuff(targetUnit, spellBuffCode || 'Bprg', 4, true)
        }
        this.state.removeUnitBuffs(targetUnit, true, false)
        if (targetUnit.timedLifeMax > 0) dmgNative([casterH, makeJassHandle('unit', targetUnit.id), 350], this.vm)
        return
      }
      if (baseCode === 'Afae') {
        this.state.addTempBuff(targetUnit, 'debuff:Afae', 20, {armorBonus: -(2 + 2 * rank)}, spellBuffCode || 'Bfae', true)
        return
      }
      if (
        (baseCode === 'AHtb' || baseCode === 'ACtb' || baseCode === 'AEer' || baseCode === 'AOhx' ||
         baseCode === 'Aply' || baseCode === 'AUsl' || baseCode === 'Amls' || baseCode === 'Acyc') &&
        !D[targetUnit.kind].building
      ) {
        const stunSec = lvStats.heroDurationSec && targetUnit.hero
          ? lvStats.heroDurationSec
          : (lvStats.durationSec && lvStats.durationSec > 0
            ? lvStats.durationSec
            : (baseCode === 'AUsl' || baseCode === 'AOhx' ? 3.5 : baseCode === 'Amls' ? 3 : 2))
        targetUnit.rootTicks = Math.max(targetUnit.rootTicks, Math.round(stunSec * HZ))
        this.state.applyUnitBuff(targetUnit, spellBuffCode || 'BPSE', stunSec, true)
      }
      if ((baseCode === 'AUfn' || baseCode === 'AEsh' || baseCode === 'AHca' || baseCode === 'AEpa') && !D[targetUnit.kind].building) {
        targetUnit.slowTicks = Math.max(targetUnit.slowTicks, 3 * HZ)
        this.state.applyUnitBuff(targetUnit, spellBuffCode || 'Bfro', 3, true)
      }
      const finalDmg = baseCode === 'AUsl' ? 0 : baseDmg
      if (finalDmg > 0) dmgNative([casterH, makeJassHandle('unit', targetUnit.id), finalDmg], this.vm)
      return
    }

    // Sustained AoE Storm Fields (`AUin` 司马懿-星落, `ANrf` 司马懿-火雨术, `ANst` 马超-万马奔腾/糜竺-自爆部队, `AHbz`, `AHfs`, `AOeq`)
    const radius = Math.max(125, Math.min(380, profile.radiusWorld ?? 135))
    const center = profile.targeting === 'point' || profile.targeting === 'unit' ? targetLoc : {x: caster.x, y: caster.y}
    if (
      baseCode === 'AUin' || baseCode === 'ANrf' || baseCode === 'ACrf' ||
      baseCode === 'ANst' || baseCode === 'AHbz' || baseCode === 'AHfs' || baseCode === 'AOeq'
    ) {
      const dur = baseCode === 'ANst' ? 8 : 6
      const fieldRad = baseCode === 'ANst' ? Math.max(175, radius) : radius
      this.world.emitSpell(caster, profile.vfxId, center, dur, fieldRad, undefined, 'cast', {x: caster.x, y: caster.y})
      if (baseCode === 'AUin') {
        for (const foe of this.world.actors.slice()) {
          if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || D[foe.kind].building) continue
          if (this.world.isEnemy(caster.team, foe.team) && detHypot(foe.x - center.x, foe.y - center.y) <= fieldRad) {
            foe.rootTicks = Math.max(foe.rootTicks, Math.round(1.5 * HZ))
          }
        }
      }
      this.activeVortices.push({
        casterId: caster.id,
        x: center.x,
        y: center.y,
        radius: fieldRad,
        dps: Math.round(baseDmg * 0.45),
        untilTick: this.world.tick + dur * HZ,
      })
      return
    }

    // Instant Point / Self AoE (`ANsi`, `Acdh`, `AHtc`, `AOws`, `AEfk`, etc.)
    this.world.emitSpell(caster, profile.vfxId, center, 1.1, radius, undefined, 'cast', {x: caster.x, y: caster.y})
    const isStomp = baseCode === 'AHtc' || baseCode === 'ACtc' || baseCode === 'AOws' || baseCode === 'Awrs' || baseCode === 'Awrg'
    for (const foe of this.world.actors.slice()) {
      if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable) continue
      if (!this.world.isEnemy(caster.team, foe.team)) continue
      if (detHypot(foe.x - center.x, foe.y - center.y) <= radius) {
        if (isStomp && !D[foe.kind].building) {
          foe.rootTicks = Math.max(foe.rootTicks, Math.round(1.6 * HZ))
          this.state.applyUnitBuff(foe, spellBuffCode || 'BHtc', 1.6, true)
        }
        if ((baseCode === 'Acdh' || baseCode === 'ANsi') && !D[foe.kind].building) {
          foe.slowTicks = Math.max(foe.slowTicks, 4 * HZ)
          this.state.applyUnitBuff(foe, spellBuffCode || 'BNsi', 4, true)
        }
        if (baseCode !== 'Acdh') dmgNative([casterH, makeJassHandle('unit', foe.id), baseDmg], this.vm)
      }
    }
  }
}
