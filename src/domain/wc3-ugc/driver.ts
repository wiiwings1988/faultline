import {detHypot} from '../../units/det-math.ts'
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
import {installWc3Natives} from './natives.ts'
import {Wc3UgcRuntimeState, teamToWc3Player, wc3PlayerToTeam} from './state.ts'

/**
 * Deterministic 20Hz Warcraft III UGC / RPG Scenario Driver (`CampaignDriver` implementation).
 * Runs standard JASS (`war3map.j`), match-scoped `W3O + SLK` object data, 16-slot alliances,
 * 6-slot item synthesis triggers, dialogs, multiboards, and wave timers inside the pure domain layer.
 */
export class Wc3UgcDriver implements CampaignDriver {
  readonly missionId: string
  private readonly vm: JassVm
  private readonly state: Wc3UgcRuntimeState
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

    // Parse & load war3map.j, execute config(), sync diplomacy, then boot main()
    this.vm.resetOpBudget(1_500_000)
    const program = parseJassSource(this.payload.scriptJ)
    this.vm.loadProgram(program)
    this.vm.runSync('config')
    this.state.syncAlliancesToWorld()
    this.vm.spawnAction('main', {}, 0)

    // Seed all registered regions with pre-existing actors so stationary NPCs never false-fire enter_region
    for (const reg of this.state.regions.values()) {
      for (const u of world.actors) {
        if (u.hp > 0 && !u.resource && !u.hidden && reg.rects.some(r => this.state.rectContainsWorld(r, u.x, u.y))) {
          reg.insideActors.add(u.id)
        }
      }
    }

    // Focus initial camera on Player 0's unit, or the Neutral Passive hero selection pool, or start0
    const ownUnit = world.actorsForTeam(0).find(a => a.hero && !a.unselectable) ??
      world.actorsForTeam(0).find(a => !a.unselectable)
    if (ownUnit) {
      this.state.panPlayerCamera(0, this.state.toWc3X(ownUnit.x), this.state.toWc3Y(ownUnit.y), 0)
    } else {
      const neutralHeroes = world.actorsForTeam(NEUTRAL_TEAM).filter(a => a.hero && !a.hidden && !a.unselectable)
      if (neutralHeroes.length >= 2) {
        const anchor = neutralHeroes[0]
        const cluster = neutralHeroes.filter(h => detHypot(h.x - anchor.x, h.y - anchor.y) < 900)
        const cx = cluster.reduce((s, h) => s + h.x, 0) / cluster.length
        const cy = cluster.reduce((s, h) => s + h.y, 0) / cluster.length
        this.state.panPlayerCamera(0, this.state.toWc3X(cx), this.state.toWc3Y(cy), 0)
      } else {
        const start0 = this.state.playerStarts.get(0)
        if (start0) this.state.panPlayerCamera(0, start0.wx, start0.wy, 0)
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

    // 3. Check Enter-Region & Unit-In-Range Triggers (every 4 ticks = 5 Hz)
    if (tick % 4 === 0) {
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
              const wcP = teamToWc3Player(u.team)
              for (const trig of this.state.triggers.values()) {
                if (!trig.enabled || trig.destroyed) continue
                if (trig.bindings.some(b => b.kind === 'enter_region' && b.regionId === reg.id)) {
                  this.state.fireTrigger(trig, {triggerUnitId: u.id, triggerPlayerId: wcP})
                }
              }
            } else if (!inside && wasInside) {
              reg.insideActors.delete(u.id)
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
                triggerPlayerId: teamToWc3Player(u.team),
              })
            } else if (!inside && wasInside) {
              b.insideActors.delete(u.id)
            }
          }
        }
      }
    }

    // 4. Resume sleeping TriggerSleepAction / PolledWait coroutines
    this.vm.stepSleeping(tick)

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
    const wcPlayer = teamToWc3Player(team)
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
    if (mercId.startsWith('ugc:dialog:')) {
      const [, , dStr, bStr] = mercId.split(':')
      const dialogId = Number(dStr), buttonId = Number(bStr)
      const dlg = this.state.dialogs.get(dialogId)
      if (!dlg) return
      dlg.visibleTo.delete(0)
      for (const trig of this.state.triggers.values()) {
        if (!trig.enabled || trig.destroyed) continue
        if (trig.bindings.some(b =>
          (b.kind === 'dialog' && b.dialogId === dialogId) ||
          (b.kind === 'dialog_button' && b.buttonId === buttonId),
        )) {
          this.state.fireTrigger(trig, {
            clickedDialogId: dialogId,
            clickedButtonId: buttonId,
            triggerPlayerId: 0,
          })
        }
      }
      return
    }
    if (mercId.startsWith('ugc:select:')) {
      const actorId = Number(mercId.slice('ugc:select:'.length))
      const actor = this.world.findAny(actorId)
      if (!actor || actor.hp <= 0) return
      // Note: TriggerRegisterPlayerSelectionEventBJ binds to the SELECTING player (Player 0), while GetTriggerUnit() returns the selected unit!
      for (const trig of this.state.triggers.values()) {
        if (!trig.enabled || trig.destroyed) continue
        if (trig.bindings.some(b => b.kind === 'player_unit' && b.eventId === JASS_EVENT.PLAYER_UNIT_SELECTED && b.wcPlayer === 0)) {
          this.state.fireTrigger(trig, {
            triggerPlayerId: 0,
            triggerUnitId: actor.id,
          })
        }
      }
    }
  }

  onSkipCinematic(): void {
    for (const trig of this.state.triggers.values()) {
      if (!trig.enabled || trig.destroyed) continue
      if (trig.bindings.some(b => b.kind === 'player_event' && b.eventId === JASS_EVENT.PLAYER_END_CINEMATIC && b.wcPlayer === 0)) {
        this.state.fireTrigger(trig, {triggerPlayerId: 0})
      }
    }
  }

  private handleUgcCommand(cmd: Command, team: number): boolean {
    const ab = cmd.ability
    if (!ab || (!ab.startsWith('ugc:') && !ab.startsWith('hero:use:'))) return false
    const wcPlayer = teamToWc3Player(team)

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
      const spawned = this.state.spawnUnit(wcPlayer, unitCode, this.state.toWc3X(shop.x), this.state.toWc3Y(shop.y) - 96, 270)
      this.state.fireUnitEvent(shop, JASS_EVENT.PLAYER_UNIT_SELL, JASS_EVENT.UNIT_SELL, {
        triggerUnitId: shop.id,
        sellingUnitId: shop.id,
        soldUnitId: spawned.id,
        triggerPlayerId: wcPlayer,
      })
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
      const next = (ext.abilities.get(code) ?? 0) + 1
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
      const code = ab.slice('ugc:cast:'.length)
      const rank = Math.max(1, ext.abilities.get(code) ?? 1)
      const aSpec = this.payload.abilities[code]
      const mana = aSpec?.manaCost ?? 0
      const cdSec = aSpec?.cooldownSec ?? 6
      if (actor.energy < mana || (actor.abilityCds.get(ab) ?? 0) > 0) return true
      actor.energy = Math.max(0, actor.energy - mana)
      actor.abilityCds.set(ab, Math.max(1, Math.round(cdSec * HZ)))
      actor.spellAnim = 'spell'
      actor.spellTicks = 14
      let targetUnit = cmd.target !== undefined ? this.world.findAny(cmd.target) : undefined
      const targetLoc = Number.isFinite(cmd.x) && Number.isFinite(cmd.y)
        ? {x: cmd.x!, y: cmd.y!}
        : targetUnit ? {x: targetUnit.x, y: targetUnit.y} : {x: actor.x, y: actor.y}
      if (!targetUnit) {
        targetUnit = this.findNearestSpellTarget(actor, targetLoc, aSpec?.baseRawcode ?? code)
      }
      const abIdInt = fourccToInt(code)
      const ctx = {
        triggerUnitId: actor.id,
        spellUnitId: actor.id,
        spellAbilityId: abIdInt,
        spellTargetUnitId: targetUnit?.id,
        spellTargetLoc: targetLoc,
      }
      const fxBefore = this.state.scriptSpellEffects
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_CAST, JASS_EVENT.UNIT_SPELL_CAST, ctx)
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_EFFECT, JASS_EVENT.UNIT_SPELL_EFFECT, ctx)
      this.state.fireUnitEvent(actor, JASS_EVENT.PLAYER_UNIT_SPELL_ENDCAST, JASS_EVENT.UNIT_SPELL_ENDCAST, ctx)
      if (this.state.scriptSpellEffects === fxBefore) {
        this.executeFallbackWc3Spell(actor, ext, code, rank, targetLoc, targetUnit)
      }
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

  private findNearestSpellTarget(caster: Actor, at: {x: number, y: number}, baseCode: string): Actor | undefined {
    const wantAlly = baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw'
    let best: Actor | undefined
    let bestDist = 180
    for (const u of this.world.actors) {
      if (u.hp <= 0 || u.hidden || u.resource) continue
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
    const baseCode = aSpec?.baseRawcode ?? code
    if (baseCode === 'ANcl') return
    const maxStat = Math.max(ext.str + ext.bonusStr, ext.agi + ext.bonusAgi, ext.int + ext.bonusInt)
    const dmgNative = this.vm.natives.get('UnitDamageTarget')
    const casterH = makeJassHandle('unit', caster.id)

    if (baseCode === 'AEbl') {
      caster.x = targetLoc.x
      caster.y = targetLoc.y
      caster.finish(true)
      this.world.emit('ready', caster)
      return
    }
    if (baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw' || baseCode === 'AEtq') {
      const heal = 150 * rank + (ext.int + ext.bonusInt) * 2
      const tgt = targetUnit && this.world.isAlly(caster.team, targetUnit.team) ? targetUnit : caster
      tgt.hp = Math.min(tgt.maxHp, tgt.hp + heal)
      this.world.emit('ready', tgt)
      return
    }
    if (
      baseCode === 'AHwe' || baseCode === 'ANsg' || baseCode === 'ANsq' ||
      baseCode === 'ANsw' || baseCode === 'AEfn' || baseCode === 'AOmi' || baseCode === 'AOwd'
    ) {
      const wcP = teamToWc3Player(caster.team)
      const sumCode = baseCode === 'AOmi'
        ? (caster.ugcRawcode ?? 'hfoo')
        : baseCode === 'AOwd'
          ? 'osp1'
          : baseCode === 'AHwe' ? 'hwat' : baseCode === 'ANsw' ? 'nwe1' : 'ngz1'
      const sum = this.state.spawnUnit(wcP, sumCode, this.state.toWc3X(caster.x) + 64, this.state.toWc3Y(caster.y) - 64, 270)
      sum.maxHp = Math.max(sum.maxHp, 350 * rank + maxStat * 10)
      sum.hp = sum.maxHp
      sum.timedLifeTicks = 30 * HZ
      sum.timedLifeMax = 30 * HZ
      return
    }
    if (baseCode === 'Absk' || baseCode === 'AHds' || baseCode === 'AOwk') {
      caster.hp = Math.min(caster.maxHp, caster.hp + 80 * rank + maxStat * 2)
      this.world.emit('ready', caster)
      return
    }
    if (!dmgNative) return

    const specData = aSpec?.dataA && aSpec.dataA > 1 ? aSpec.dataA : 130
    const baseDmg = Math.max(120 * rank, specData * (0.65 + 0.45 * rank)) + maxStat * (1.1 + 0.55 * rank)
    if (targetUnit && this.world.isEnemy(caster.team, targetUnit.team) && (aSpec?.area ?? 0) <= 0 &&
      (baseCode === 'AHtb' || baseCode === 'ACtb' || baseCode === 'AEsh' || baseCode === 'AUdc' || baseCode === 'AOcl')) {
      dmgNative([casterH, makeJassHandle('unit', targetUnit.id), baseDmg], this.vm)
      return
    }

    const radius = Math.max(135, Math.min(380, ((aSpec?.area ?? 280) * 3) / 8))
    const center = (aSpec?.castRange ?? 0) > 0 ? targetLoc : {x: caster.x, y: caster.y}
    for (const foe of this.world.actors.slice()) {
      if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable) continue
      if (!this.world.isEnemy(caster.team, foe.team)) continue
      if (detHypot(foe.x - center.x, foe.y - center.y) <= radius) {
        dmgNative([casterH, makeJassHandle('unit', foe.id), baseDmg], this.vm)
      }
    }
  }
}
