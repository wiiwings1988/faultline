import {detAtan2, detCos, detHypot, detSin} from '../../units/det-math.ts'
import type {Actor} from '../actor.ts'
import type {CampaignDriver} from '../campaign-driver.ts'
import type {Sc2Engine} from '../sc2-economy.ts'
import {
  D,
  HZ,
  NEUTRAL_TEAM,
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
import {Wc3UgcRuntimeState, resolveUgcSpellProfile} from './state.ts'

type PendingUgcCast = {
  readonly code: string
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
  private readonly pendingCasts = new Map<number, PendingUgcCast>()
  private readonly activeVortices: ActiveTornadoField[] = []
  private world!: World

  constructor(private readonly payload: Wc3UgcPayload, seed = 0x5eed1234) {
    this.missionId = 'wc3_ugc:' + payload.mapName
    this.vm = new JassVm()
    installJassConstants(this.vm)
    this.state = new Wc3UgcRuntimeState(payload, this.vm)
    this.state.setSeed(seed)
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

    // Spawn map trees from war3map.doo when present
    const region = world.map === 'local' ? world.nav : undefined
    void region
    const trees = world.localCrosscraft?.trees ?? []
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
    }

    // Spawn preplaced units from war3mapUnits.doo (for non-Widgetized UGC maps)
    for (const u of this.payload.preplacedUnits) {
      const wx = this.state.toWc3X(u.x)
      const wy = this.state.toWc3Y(u.y)
      const actor = this.state.spawnUnit(u.player, u.rawcode, wx, wy, (-u.angleRad * 180) / Math.PI)
      if (u.creationNumber !== undefined && u.creationNumber >= 0) {
        const pad = String(u.creationNumber).padStart(4, '0')
        this.vm.setGlobal(`gg_unit_${u.rawcode}_${pad}`, this.state.handle('unit', actor.id), 'unit')
      }
    }

    // Prepare single-player 3v3 MOBA AI slots on 2-force Tavern maps (e.g. 《真·三国无双 V3.9d》) before config()/main()
    this.mobaBots.prepareSlots(this.state)

    // Parse & load war3map.j, execute config(), sync diplomacy, then boot main()
    this.vm.resetOpBudget(1_500_000)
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

    // Focus initial camera on human player's unit (e.g. 选英雄小精灵 next to 蜀国酒馆), or Neutral Passive hero pool, or start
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

  step(world: World, _engine: Sc2Engine): void {
    this.vm.resetOpBudget()
    const tick = world.tick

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

    // 3. Check Enter-Region, Leave-Region & Unit-In-Range Triggers (every 2 ticks = 10 Hz)
    if (tick % 2 === 0) {
      if (this.state.regions.size > 0) {
        for (const reg of this.state.regions.values()) {
          if (!reg.rects.length) continue
          for (const u of world.actors) {
            if (u.hp <= 0 || u.resource || u.hidden) {
              reg.insideActors.delete(u.id)
              continue
            }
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
          if (b.kind !== 'unit_in_range') continue
          const center = world.findAny(b.centerActorId)
          if (!center || center.hp <= 0 || center.hidden) continue
          for (const u of world.actors) {
            if (u.id === center.id || u.hp <= 0 || u.resource || u.hidden) {
              b.insideActors.delete(u.id)
              continue
            }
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

    // 4. Resume sleeping TriggerSleepAction / PolledWait coroutines, drive pending walk-to-cast spells, active vortices & MOBA AI
    this.vm.stepSleeping(tick)
    this.stepPendingCasts()
    this.stepActiveVortices(tick)
    this.mobaBots.step(this.state, (cmd, team) => { this.handleUgcCommand(cmd, team) })

    // 4b. Apply item/aura HP regen & auto-loot nearby ground items for Player 0 heroes/couriers
    if (tick % HZ === 0) {
      for (const u of world.actors) {
        if (u.hp <= 0 || u.hidden || u.resource) continue
        const regen = this.state.unitExtras.get(u.id)?.hpRegenBonus ?? 0
        if (regen > 0 && u.hp < u.maxHp) {
          u.hp = Math.min(u.maxHp, u.hp + regen)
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

  onActorDamaged(actor: Actor, _amount: number, attacker?: Actor): void {
    if (attacker) {
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_ATTACKED, JASS_EVENT.UNIT_ATTACKED, {
        triggerUnitId: actor.id,
        attackedUnitId: actor.id,
        attackerUnitId: attacker.id,
      })
    }
  }

  onPlayerChat(team: number, text: string): boolean {
    const wcPlayer = this.state.teamToWc3(team)
    let matchedAny = false
    for (const trig of this.state.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      for (const b of trig.bindings) {
        if (b.kind !== 'chat' || b.wcPlayer !== wcPlayer) continue
        const ok = b.exact ? text === b.match : text.includes(b.match)
        if (ok) {
          matchedAny = true
          this.state.fireTrigger(trig, {
            chatPlayerId: wcPlayer,
            triggerPlayerId: wcPlayer,
            chatString: text,
          })
          break
        }
      }
    }
    return matchedAny
  }

  onCallMercenary(mercId: string): void {
    const hp = this.state.humanWcPlayer
    if (mercId.startsWith('ugc:dialog:')) {
      const [, , dStr, bStr] = mercId.split(':')
      const dialogId = Number(dStr), buttonId = Number(bStr)
      const dlg = this.state.dialogs.get(dialogId)
      if (!dlg) return
      dlg.visibleTo.delete(hp)
      for (const trig of this.state.triggers.values()) {
        if (!trig.enabled || trig.destroyed) continue
        if (trig.bindings.some(b =>
          (b.kind === 'dialog' && b.dialogId === dialogId) ||
          (b.kind === 'dialog_button' && b.buttonId === buttonId),
        )) {
          this.state.fireTrigger(trig, {
            clickedDialogId: dialogId,
            clickedButtonId: buttonId,
            triggerPlayerId: hp,
          })
        }
      }
      return
    }
    if (mercId.startsWith('ugc:select:')) {
      const actorId = Number(mercId.slice('ugc:select:'.length))
      const actor = this.world.findAny(actorId)
      if (!actor || actor.hp <= 0) return
      for (const trig of this.state.triggers.values()) {
        if (!trig.enabled || trig.destroyed) continue
        if (trig.bindings.some(b => b.kind === 'player_unit' && b.eventId === JASS_EVENT.PLAYER_UNIT_SELECTED && b.wcPlayer === hp)) {
          this.state.fireTrigger(trig, {
            triggerPlayerId: hp,
            triggerUnitId: actor.id,
          })
        }
      }
    }
  }

  onSkipCinematic(): void {
    const hp = this.state.humanWcPlayer
    for (const trig of this.state.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      if (trig.bindings.some(b => b.kind === 'player_event' && b.eventId === JASS_EVENT.PLAYER_END_CINEMATIC && b.wcPlayer === hp)) {
        this.state.fireTrigger(trig, {triggerPlayerId: hp})
      }
    }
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
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_USE_ITEM, JASS_EVENT.UNIT_USE_ITEM, {
        triggerUnitId: actor.id,
        manipulatedItemId: inst.id,
      })
      const iSpec = this.payload.items[inst.rawcode]
      for (const abId of iSpec?.abilities ?? []) {
        const abSpec = this.payload.abilities[abId]
        const bCode = abSpec?.baseRawcode ?? abId
        if (bCode === 'AIhe' || bCode === 'AIh1' || bCode === 'AIh2' || bCode === 'AIre') {
          actor.hp = Math.min(actor.maxHp, actor.hp + (abSpec?.dataA ?? 500))
        }
        if (bCode === 'AIma' || bCode === 'AIm1' || bCode === 'AIre') {
          actor.energy = Math.min(actor.maxEnergy, actor.energy + (abSpec?.dataB ?? abSpec?.dataA ?? 300))
        }
      }
      if (iSpec?.perishable && inst.charges > 0) {
        inst.charges--
        if (inst.charges <= 0) this.state.removeItemInstance(inst.id)
      }
      return true
    }

    if (ab.startsWith('ugc:pickhero:')) {
      const targetId = Number(ab.slice('ugc:pickhero:'.length))
      const target = this.world.findAny(targetId)
      if (!target || target.hp <= 0) return true
      // Fire double-selection sequence so maps requiring 2 clicks (first=bio+token, second=confirm) confirm in one click!
      this.onCallMercenary('ugc:select:' + target.id)
      this.onCallMercenary('ugc:select:' + target.id)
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

    const actor = this.world.find(cmd.ids?.[0] ?? -1)
    const ext = actor ? this.state.unitExtras.get(actor.id) : undefined
    if (!actor || !ext || actor.team !== team || actor.hp <= 0) return true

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
      const aSpec = this.payload.abilities[code]
      const profile = resolveUgcSpellProfile(aSpec, code)
      const mana = aSpec?.manaCost ?? 0
      // Check parent Spell Book or morphed ANeg base cooldown
      const parentBook = this.findParentSpellBook(ext, code)
      const cdKey = parentBook ? 'ugc:cast:' + parentBook : 'ugc:cast:' + baseSkillCode
      if (
        actor.energy < mana ||
        (actor.abilityCds.get(cdKey) ?? 0) > 0 ||
        (actor.abilityCds.get('ugc:cast:' + code) ?? 0) > 0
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
    const cam = this.state.pendingCamera
    this.state.pendingCamera = undefined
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
      cinematic: false,
      cinematicSkippable: false,
      hideSupply: this.world.population(0, false).cap === 0,
      camera: cam,
      banner: this.state.latestBanner,
      outcome: this.state.outcome,
      victoryStats,
      textTags: this.state.snapshotTextTags(),
      bossBar,
      dialog: this.state.snapshotDialog(),
      board: this.state.snapshotBoard(),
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
      const actor = this.world.find(actorId)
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
        this.performUgcCast(actor, ext, pc.code, {x: pc.x, y: pc.y}, targetUnit)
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
      const pulseDmg = v.dps * 0.5
      for (const foe of this.world.actors.slice()) {
        if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable) continue
        if (!this.world.isEnemy(caster.team, foe.team)) continue
        if (detHypot(foe.x - v.x, foe.y - v.y) <= v.radius + D[foe.kind].r) {
          dmgNative([casterH, makeJassHandle('unit', foe.id), pulseDmg], this.vm)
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
    const aSpec = this.payload.abilities[code]
    const profile = resolveUgcSpellProfile(aSpec, code)
    const mana = aSpec?.manaCost ?? 0
    const parentBook = this.findParentSpellBook(ext, code)
    const parentSpec = parentBook ? this.payload.abilities[parentBook] : undefined
    const cdKey = parentBook ? 'ugc:cast:' + parentBook : 'ugc:cast:' + baseSkillCode
    const cdSec = parentSpec?.cooldownSec ?? aSpec?.cooldownSec ?? 6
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

    if (this.state.scriptSpellEffects === fxBefore && this.world.actors.length === actorsBefore) {
      this.executeFallbackWc3Spell(actor, ext, code, rank, targetLoc, targetUnit)
    }
  }

  private findNearestSpellTarget(caster: Actor, at: {x: number, y: number}, baseCode: string): Actor | undefined {
    const wantAlly = baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw'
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
    const profile = resolveUgcSpellProfile(aSpec, code)
    const baseCode = profile.baseCode
    if (baseCode === 'ANcl' || baseCode === 'Aspb') return
    const maxStat = Math.max(ext.str + ext.bonusStr, ext.agi + ext.bonusAgi, ext.int + ext.bonusInt)
    const dmgNative = this.vm.natives.get('UnitDamageTarget')
    const casterH = makeJassHandle('unit', caster.id)

    if (baseCode === 'AEbl') {
      const origin = {x: caster.x, y: caster.y}
      caster.x = targetLoc.x
      caster.y = targetLoc.y
      caster.finish(true)
      this.world.emitSpell(caster, 'AEbl', targetLoc, 0.55, 42, caster, 'cast', origin)
      return
    }
    if (baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw' || baseCode === 'AEtq') {
      const heal = 150 * rank + (ext.int + ext.bonusInt) * 2
      const tgt = targetUnit && this.world.isAlly(caster.team, targetUnit.team) ? targetUnit : caster
      tgt.hp = Math.min(tgt.maxHp, tgt.hp + heal)
      this.world.emitSpell(caster, baseCode === 'AEtq' ? 'AEtq' : 'AHhb', tgt, 0.8, 48, tgt, 'hit', {x: caster.x, y: caster.y})
      return
    }
    // Summon Tornado / Ward (`AIsw`, `ANto`, e.g. 诸葛亮-飓风 A08A)
    if (baseCode === 'AIsw' || baseCode === 'ANto') {
      const wcP = this.state.teamToWc3(caster.team)
      const sumCode = aSpec?.summonUnit && this.payload.units[aSpec.summonUnit] ? aSpec.summonUnit : 'ntor'
      const sum = this.state.spawnUnit(wcP, sumCode, this.state.toWc3X(targetLoc.x), this.state.toWc3Y(targetLoc.y), 270)
      sum.timedLifeTicks = 10 * HZ
      sum.timedLifeMax = 10 * HZ
      this.state.fireUnitEvent(caster, JASS_EVENT.PLAYER_UNIT_SUMMON, JASS_EVENT.UNIT_SUMMON, {
        triggerUnitId: caster.id,
        summoningUnitId: caster.id,
        summonedUnitId: sum.id,
      })
      const dps = 30 + 25 * rank + Math.round((ext.int + ext.bonusInt) * 0.6)
      this.world.emitSpell(caster, 'ANto', targetLoc, 10, 115, undefined, 'cast', targetLoc)
      this.activeVortices.push({
        casterId: caster.id,
        unitId: sum.hp > 0 ? sum.id : undefined,
        x: targetLoc.x,
        y: targetLoc.y,
        radius: 130,
        dps,
        untilTick: this.world.tick + 10 * HZ,
      })
      return
    }
    if (
      baseCode === 'AHwe' || baseCode === 'ANsg' || baseCode === 'ANsq' ||
      baseCode === 'ANsw' || baseCode === 'AEfn' || baseCode === 'AOmi' || baseCode === 'AOwd' ||
      baseCode === 'AOsf' || baseCode === 'Ahwd' || baseCode === 'AOsw' || baseCode === 'Asta' || baseCode === 'Aeye'
    ) {
      const wcP = this.state.teamToWc3(caster.team)
      const spawnAt = profile.targeting === 'point' ? targetLoc : {x: caster.x + 28, y: caster.y - 28}
      const sumCode = aSpec?.summonUnit && this.payload.units[aSpec.summonUnit]
        ? aSpec.summonUnit
        : baseCode === 'AOmi'
          ? (caster.ugcRawcode ?? 'hfoo')
          : (baseCode === 'AOwd' || baseCode === 'AOsw' || baseCode === 'Ahwd')
            ? 'ohwd'
            : baseCode === 'AHwe' ? 'hwat' : baseCode === 'ANsw' ? 'nwe1' : 'ngz1'
      const sum = this.state.spawnUnit(wcP, sumCode, this.state.toWc3X(spawnAt.x), this.state.toWc3Y(spawnAt.y), 270)
      sum.maxHp = Math.max(sum.maxHp, 350 * rank + maxStat * 10)
      sum.hp = sum.maxHp
      sum.timedLifeTicks = 30 * HZ
      sum.timedLifeMax = 30 * HZ
      this.world.emitSpell(caster, profile.vfxId, spawnAt, 0.9, 54, sum, 'cast', {x: caster.x, y: caster.y})
      this.state.fireUnitEvent(caster, JASS_EVENT.PLAYER_UNIT_SUMMON, JASS_EVENT.UNIT_SUMMON, {
        triggerUnitId: caster.id,
        summoningUnitId: caster.id,
        summonedUnitId: sum.id,
      })
      return
    }
    if (baseCode === 'Absk' || baseCode === 'AHds' || baseCode === 'AOwk' || baseCode === 'ANwk' || baseCode === 'AHav') {
      caster.hp = Math.min(caster.maxHp, caster.hp + 80 * rank + maxStat * 2)
      this.world.emitSpell(caster, profile.vfxId, {x: caster.x, y: caster.y}, 1.4, 48, caster, 'cast', {x: caster.x, y: caster.y})
      return
    }
    if (!dmgNative) return

    const specData = aSpec?.dataA && aSpec.dataA > 1 ? aSpec.dataA : 95
    const baseDmg = Math.max(85 + 60 * (rank - 1), specData * (0.75 + 0.45 * (rank - 1))) + maxStat * (0.8 + 0.35 * rank)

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

    // Directional Line Wave (`AOsh`, `AUcs`, `AUim`, `ANbf`)
    if (baseCode === 'AOsh' || baseCode === 'AUcs' || baseCode === 'AUim' || baseCode === 'ANbf') {
      const dx = targetLoc.x - caster.x, dy = targetLoc.y - caster.y
      const len = detHypot(dx, dy)
      const ux = len > 1 ? dx / len : detCos(caster.angle), uy = len > 1 ? dy / len : detSin(caster.angle)
      const reach = 270, halfW = 64
      const endPt = {x: caster.x + ux * reach, y: caster.y + uy * reach}
      this.world.emitSpell(caster, profile.vfxId, endPt, 0.75, halfW, undefined, 'cast', {x: caster.x, y: caster.y})
      for (const foe of this.world.actors.slice()) {
        if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || !this.world.isEnemy(caster.team, foe.team)) continue
        const rx = foe.x - caster.x, ry = foe.y - caster.y
        const along = rx * ux + ry * uy
        if (along < -20 || along > reach + 24) continue
        if (Math.abs(rx * uy - ry * ux) <= halfW + D[foe.kind].r) {
          if (baseCode === 'AUim' && !D[foe.kind].building) foe.rootTicks = Math.max(foe.rootTicks, Math.round(1.5 * HZ))
          dmgNative([casterH, makeJassHandle('unit', foe.id), baseDmg], this.vm)
        }
      }
      return
    }

    // Single-target bolts / stuns (`AHtb`, `ACtb`, `AEsh`, `AUdc`, `AUfn`, `AEer`, `AOhx`, `Aply`)
    if (targetUnit && this.world.isEnemy(caster.team, targetUnit.team) && profile.targeting === 'unit' && (aSpec?.area ?? 0) <= 0) {
      this.world.emitSpell(caster, profile.vfxId, {x: targetUnit.x, y: targetUnit.y}, 0.65, 36, targetUnit, 'cast', {x: caster.x, y: caster.y})
      if ((baseCode === 'AHtb' || baseCode === 'ACtb' || baseCode === 'AEer' || baseCode === 'AOhx' || baseCode === 'Aply' || baseCode === 'AUsl') && !D[targetUnit.kind].building) {
        targetUnit.rootTicks = Math.max(targetUnit.rootTicks, 2 * HZ)
      }
      dmgNative([casterH, makeJassHandle('unit', targetUnit.id), baseDmg], this.vm)
      return
    }

    // Point / Self AoE (`AHbz`, `AHfs`, `ANrf`, `ANsi`, `AHtc`, `AOws`, `AEfk`, `AOww`, etc.)
    const radius = Math.max(125, Math.min(380, profile.radiusWorld ?? 125))
    const center = profile.targeting === 'point' || profile.targeting === 'unit' ? targetLoc : {x: caster.x, y: caster.y}
    this.world.emitSpell(caster, profile.vfxId, center, 1.1, radius, undefined, 'cast', {x: caster.x, y: caster.y})
    const isStomp = baseCode === 'AHtc' || baseCode === 'ACtc' || baseCode === 'AOws' || baseCode === 'Awrs' || baseCode === 'Awrg'
    for (const foe of this.world.actors.slice()) {
      if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable) continue
      if (!this.world.isEnemy(caster.team, foe.team)) continue
      if (detHypot(foe.x - center.x, foe.y - center.y) <= radius) {
        if (isStomp && !D[foe.kind].building) foe.rootTicks = Math.max(foe.rootTicks, Math.round(1.6 * HZ))
        dmgNative([casterH, makeJassHandle('unit', foe.id), baseDmg], this.vm)
      }
    }
  }
}
