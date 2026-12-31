import {detAtan2, detCos, detHypot, detSin} from '../../units/det-math.ts'
import type {Actor} from '../actor.ts'
import {D, HZ, NEUTRAL_TEAM, type Command, type Pos} from '../shared.ts'
import {WC3_PLAYER_NEUTRAL_PASSIVE} from './constants.ts'
import type {Wc3UgcRuntimeState} from './state.ts'

type BotSlotPlan = {
  readonly wcPlayer: number
  readonly team: number
  readonly force: number
  readonly lane: 0 | 1 | 2 // 0 = Top/Left, 1 = Mid, 2 = Bot/Right
  readonly mode: 'moba' | 'arena'
  readonly pickTick: number
  readonly preferredHeroes: readonly string[]
  pickedHero: boolean
  shopIdx: number
}

const SHU_PREFERRED: readonly (readonly string[])[] = [
  ['O003', 'O002', 'H01P', 'H004'], // Top: 关羽 / 张飞 / 孟获 / 魏延
  ['H008', 'O000', 'E003', 'U002'], // Mid: 诸葛亮 / 庞统 / 黄月瑛 / 徐庶
  ['E000', 'U00J', 'H003', 'U006'], // Bot: 赵云 / 马超 / 黄忠 / 刘备
]

const WEI_PREFERRED: readonly (readonly string[])[] = [
  ['H006', 'N005', 'N00W', 'U007'], // Top: 典韦 / 许褚 / 夏侯惇 / 曹仁
  ['U00A', 'U000', 'U00I', 'H010'], // Mid: 司马懿 / 郭嘉 / 荀彧 / 曹操
  ['H005', 'E006', 'E005', 'N004'], // Bot: 张辽 / 甄姬 / 服部半藏 / 夏侯渊
]

// Progressive shopping build order (triggers authentic JASS recipe synthesis like 力量护腕!)
const BOT_SHOP_BUILD: readonly string[] = [
  'bspd', 'I002', // 速度之靴 / 皮靴
  'rst1', 'rde1', 'sor2', // 力量手套 + 护腕 + 力量护腕制作书 -> 力量护腕!
  'I01S', 'I00G', // 活丹 / 百草丸
  'I00X', 'I02B', 'I00E', // 铁剑 / 钢铁之锤 / 月光枪
  'I00V', 'I00U', // 青龙胆 + 朱雀翼 -> 合成神器!
  'I012', 'I001', 'I01Y', // 银剑 / 大斧 / 孙子兵法
]

/**
 * Deterministic single-player MOBA General AI for 2-force Tavern maps (such as 《真·三国无双 V3.9d》).
 * Drives allied & opposing hero slots exclusively through the map's own Tavern/Shop/Skill contracts
 * so JASS triggers (teleport, wisp cleanup, multiboard K/D, revive timers, item synthesis) run natively.
 */
export class Wc3UgcMobaBotDirector {
  private readonly bots: BotSlotPlan[] = []
  private active = false
  private forceBases = new Map<number, Pos>()

  /** Inspect player slots before `config()/main()` to activate 3v3 AI hero slots on 2-force MOBA maps or autonomous PvP opponents on pure multi-team Arena/Frenzy maps. */
  prepareSlots(state: Wc3UgcRuntimeState): void {
    const players = state.payload.players
    const hasHeroTavern = Object.values(state.payload.units).some(u =>
      (u.sellUnits?.length ?? 0) >= 4 &&
      u.sellUnits!.some(code => state.payload.units[code]?.isHero),
    )

    const compByForce = new Map<number, number>()
    const usersByForce = new Map<number, number[]>()
    for (const p of players) {
      if (p.id < 0 || p.id >= 12) continue
      if (p.controller === 2) {
        compByForce.set(p.force, (compByForce.get(p.force) ?? 0) + 1)
      } else if (p.controller === 1) {
        const list = usersByForce.get(p.force) ?? []
        list.push(p.id)
        usersByForce.set(p.force, list)
      }
    }
    const humanForce = state.playerForces.get(state.humanWcPlayer) ?? 0
    const otherForces = [...usersByForce.keys()].filter(f => f !== humanForce)
    if (otherForces.length === 0) return

    // Branch A: 2-force Tavern + Computer Creep MOBA (e.g. 真·三国无双, DotA, 血色潮汐)
    const enemyForce = otherForces[0]
    if (hasHeroTavern && compByForce.get(humanForce) && compByForce.get(enemyForce)) {
      const allyUsers = (usersByForce.get(humanForce) ?? []).filter(id => id !== state.humanWcPlayer)
      const enemyUsers = usersByForce.get(enemyForce) ?? []
      if (enemyUsers.length > 0) {
        const chosenAllies = allyUsers.slice(0, 2)
        const chosenEnemies = enemyUsers.slice(0, 3)
        chosenAllies.forEach((wcP, idx) => {
          const lane = (idx === 0 ? 0 : 2) as 0 | 1 | 2
          this.registerBot(state, wcP, humanForce, lane, 'moba', 60 + idx * 25, SHU_PREFERRED[lane], `蜀将电脑${idx + 1}`)
        })
        chosenEnemies.forEach((wcP, idx) => {
          const lane = (idx % 3) as 0 | 1 | 2
          this.registerBot(state, wcP, enemyForce, lane, 'moba', 70 + idx * 25, WEI_PREFERRED[lane], `魏将电脑${idx + 1}`)
        })
        this.active = this.bots.length > 0
        return
      }
    }

    // Branch B: Pure Multi-Team PvP Arena / Frenzy / Skillshot maps with NO built-in Computer wave players
    // (e.g. Pudge Wars, Mirana Wars, Shadowraze Wars, Footmen Frenzy, Angel Arena, Archer Wars, Spellcraft)
    if (compByForce.size === 0) {
      const opposingSlots: {wcP: number, force: number}[] = []
      for (const f of otherForces) {
        for (const wcP of usersByForce.get(f) ?? []) {
          opposingSlots.push({wcP, force: f})
        }
      }
      opposingSlots.slice(0, 3).forEach((s, idx) => {
        const lane = (idx % 3) as 0 | 1 | 2
        this.registerBot(state, s.wcP, s.force, lane, 'arena', 40 + idx * 20, [], `对手电脑${idx + 1}`)
      })
      this.active = this.bots.length > 0
    }
  }

  private registerBot(
    state: Wc3UgcRuntimeState,
    wcPlayer: number,
    force: number,
    lane: 0 | 1 | 2,
    mode: 'moba' | 'arena',
    pickTick: number,
    preferredHeroes: readonly string[],
    label: string,
  ): void {
    state.playerSlotStates.set(wcPlayer, 1) // PLAYER_SLOT_STATE_PLAYING
    state.playerControllers.set(wcPlayer, 1) // MAP_CONTROL_COMPUTER
    state.playerNames.set(wcPlayer, label)
    this.bots.push({
      wcPlayer,
      team: state.wc3ToTeam(wcPlayer),
      force,
      lane,
      mode,
      pickTick,
      preferredHeroes,
      pickedHero: false,
      shopIdx: 0,
    })
  }

  /** Locate each force's main stronghold (`hcas` / highest-HP structure) after `main()` spawns bases. */
  afterMainInit(state: Wc3UgcRuntimeState): void {
    if (!this.active) return
    for (const force of [0, 1]) {
      let best: Actor | undefined
      let bestHp = 0
      for (const u of state.world.actors) {
        if (u.hp <= 0 || u.resource || !D[u.kind].building) continue
        const wcP = state.teamToWc3(u.team)
        if (wcP >= 12 || state.playerForces.get(wcP) !== force) continue
        if (u.maxHp > bestHp) {
          bestHp = u.maxHp
          best = u
        }
      }
      if (best) this.forceBases.set(force, {x: best.x, y: best.y})
    }
  }

  step(
    state: Wc3UgcRuntimeState,
    issueCommand: (cmd: Command, team: number) => void,
  ): void {
    if (!this.active || state.outcome) return
    const tick = state.world.tick
    if (tick % HZ !== 0) return

    for (const bot of this.bots) {
      if (bot.mode === 'arena') {
        this.stepArenaBot(state, bot, tick, issueCommand)
        continue
      }
      if (!bot.pickedHero) {
        if (tick >= bot.pickTick) this.tryPickHero(state, bot)
        continue
      }
      const hero = state.world.actorsForTeam(bot.team).find(a => a.hero && a.hp > 0 && !a.hidden)
      if (!hero) continue
      const ext = state.unitExtras.get(hero.id)
      if (!ext) continue

      // 1. Learn hero skills whenever skill points are available
      if (ext.skillPoints > 0 && ext.heroSkills.length > 0) {
        // Prefer ultimate (index 3) when eligible, else cycle skills
        const order = [3, 0, 1, 2, 4]
        for (const idx of order) {
          const abCode = ext.heroSkills[idx]
          if (!abCode) continue
          const aSpec = state.payload.abilities[abCode]
          const curRank = ext.abilities.get(abCode) ?? 0
          const maxLv = aSpec?.levels ?? 4
          const reqLv = (aSpec?.reqLevel ?? (idx === 3 ? 6 : 1)) + curRank * (idx === 3 ? 5 : 2)
          if (curRank < maxLv && ext.level >= reqLv) {
            issueCommand({action: 'ability', ability: 'ugc:learn:' + abCode, ids: [hero.id]}, bot.team)
            break
          }
        }
      }

      // 2. Buy equipment when near allied base / shops and gold suffices
      const ownBase = this.forceBases.get(bot.force)
      if (ownBase && detHypot(hero.x - ownBase.x, hero.y - ownBase.y) <= 960) {
        this.tryBuyNextItem(state, bot, hero)
      }

      // 3. Retreat to fountain if critically wounded (< 28% HP)
      if (ownBase && hero.hp < hero.maxHp * 0.28) {
        if (detHypot(hero.x - ownBase.x, hero.y - ownBase.y) > 260) {
          hero.finish(true)
          hero.enqueue({action: 'move', x: ownBase.x, y: ownBase.y})
        } else if (hero.hp < hero.maxHp) {
          // Fountain rapid regeneration
          hero.hp = Math.min(hero.maxHp, hero.hp + Math.round(hero.maxHp * 0.08))
          hero.energy = Math.min(hero.maxEnergy, hero.energy + Math.round(hero.maxEnergy * 0.08))
        }
        continue
      }

      // 4. Cast active hero skill on nearby enemy hero or creep wave
      const enemy = this.findNearestEnemy(state, hero, 340)
      if (enemy) {
        for (const [abCode, rank] of ext.abilities) {
          if (rank <= 0 || abCode === 'Aamk' || abCode === 'Avul') continue
          const cdKey = 'ugc:cast:' + abCode
          if ((hero.abilityCds.get(cdKey) ?? 0) > 0) continue
          const aSpec = state.payload.abilities[abCode]
          const mana = aSpec?.manaCost ?? 75
          if (hero.energy >= mana && (aSpec?.cooldownSec ?? 0) > 0) {
            issueCommand({
              action: 'ability',
              ability: cdKey,
              ids: [hero.id],
              target: enemy.id,
              x: enemy.x,
              y: enemy.y,
            }, bot.team)
            break
          }
        }
      }

      // 5. March along assigned lane waypoints (Top / Mid / Bot) when idle
      if (hero.orders.length === 0 && !hero.busy) {
        const target = this.computeLaneAdvanceTarget(state, bot, hero)
        if (target) {
          hero.enqueue({action: 'advance', x: target.x, y: target.y})
        }
      }
    }
  }

  private tryPickHero(state: Wc3UgcRuntimeState, bot: BotSlotPlan): void {
    const wisps = state.world.actorsForTeam(bot.team).filter(u => u.hp > 0 && !u.hidden && !D[u.kind].building)
    if (!wisps.length) {
      bot.pickedHero = true
      return
    }
    const neutralTeam = state.wc3ToTeam(WC3_PLAYER_NEUTRAL_PASSIVE)
    const taverns = state.world.actorsForTeam(neutralTeam).filter(t => {
      const ext = state.unitExtras.get(t.id)
      return Boolean(ext && ext.sellUnits.length > 0 && state.hasShopPatronNearby(bot.team, t))
    })
    if (!taverns.length) return

    // Try preferred iconic generals first, then any available hero in reach
    const candidates: {tavern: Actor, code: string}[] = []
    for (const pref of bot.preferredHeroes) {
      const tav = taverns.find(t => state.unitExtras.get(t.id)?.sellUnits.includes(pref))
      if (tav && state.getPlayerTechMax(bot.wcPlayer, pref) !== 0) {
        candidates.push({tavern: tav, code: pref})
      }
    }
    for (const tav of taverns) {
      for (const code of state.unitExtras.get(tav.id)?.sellUnits ?? []) {
        if (state.payload.units[code]?.isHero && state.getPlayerTechMax(bot.wcPlayer, code) !== 0) {
          candidates.push({tavern: tav, code})
        }
      }
    }

    for (const c of candidates) {
      const alreadyTaken = state.world.actors.some(a => a.hp > 0 && a.ugcRawcode === c.code)
      if (alreadyTaken) continue
      const spawned = state.buyUnitFromShop(bot.team, c.tavern, c.code)
      if (spawned) {
        bot.pickedHero = true
        const heroName = spawned.customName ?? c.code
        state.playerNames.set(bot.wcPlayer, `${bot.force === 0 ? '蜀' : '魏'}·${heroName}`)
        return
      }
    }
  }

  private tryBuyNextItem(state: Wc3UgcRuntimeState, bot: BotSlotPlan, hero: Actor): void {
    if (bot.shopIdx >= BOT_SHOP_BUILD.length) return
    const ext = state.unitExtras.get(hero.id)
    if (!ext || !ext.items.some(s => s === null)) return
    const itemCode = BOT_SHOP_BUILD[bot.shopIdx]
    const iSpec = state.payload.items[itemCode]
    const gold = iSpec?.goldCost ?? 500
    if ((state.world.money[bot.team] ?? 0) < gold) return

    // Find any friendly or neutral shop selling this item
    const shop = state.world.actors.find(s => {
      if (s.hp <= 0 || s.resource) return false
      if (s.team !== NEUTRAL_TEAM && !state.world.isAlly(bot.team, s.team)) return false
      return Boolean(state.unitExtras.get(s.id)?.sellItems.includes(itemCode))
    })
    if (!shop) {
      bot.shopIdx++
      return
    }
    const inst = state.createItem(itemCode, state.toWc3X(hero.x), state.toWc3Y(hero.y))
    if (state.giveItemToActor(hero, inst)) {
      state.world.money[bot.team] -= gold
      bot.shopIdx++
    } else {
      state.removeItemInstance(inst.id)
    }
  }

  private findNearestEnemy(state: Wc3UgcRuntimeState, hero: Actor, maxDist: number): Actor | undefined {
    let bestHero: Actor | undefined
    let bestHeroD = maxDist
    let bestUnit: Actor | undefined
    let bestUnitD = maxDist
    for (const foe of state.world.actors) {
      if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable) continue
      if (!state.world.isEnemy(hero.team, foe.team)) continue
      const d = detHypot(foe.x - hero.x, foe.y - hero.y)
      if (foe.hero && d < bestHeroD) {
        bestHeroD = d
        bestHero = foe
      } else if (!D[foe.kind].building && d < bestUnitD) {
        bestUnitD = d
        bestUnit = foe
      }
    }
    return bestHero ?? bestUnit
  }

  private computeLaneAdvanceTarget(state: Wc3UgcRuntimeState, bot: BotSlotPlan, hero: Actor): Pos | undefined {
    const enemyForce = bot.force === 0 ? 1 : 0
    const foeBase = this.forceBases.get(enemyForce)
    const ownBase = this.forceBases.get(bot.force)
    if (!foeBase || !ownBase) return foeBase

    const w = state.world.nav.width
    const h = state.world.nav.height
    // In Faultline world coordinates: lower-left Shu base is ~(x=900, y=h-900), upper-right Wei base is ~(x=w-900, y=900)
    // Top lane corner is upper-left ~(x=820, y=820); Mid river is ~(w/2, h/2); Bot lane corner is lower-right ~(x=w-820, y=h-820)
    const corner: Pos = bot.lane === 0
      ? {x: Math.round(w * 0.14), y: Math.round(h * 0.16)}
      : bot.lane === 2
        ? {x: Math.round(w * 0.86), y: Math.round(h * 0.84)}
        : {x: Math.round(w * 0.50), y: Math.round(h * 0.50)}

    const distToFoe = detHypot(hero.x - foeBase.x, hero.y - foeBase.y)
    const cornerToFoe = detHypot(corner.x - foeBase.x, corner.y - foeBase.y)
    // Before passing the lane corner, march toward the lane corner; past the corner, push toward the enemy stronghold!
    if (distToFoe > cornerToFoe + 320 && detHypot(hero.x - corner.x, hero.y - corner.y) > 420) {
      return corner
    }
    return foeBase
  }

  /** Autonomous tactical & skillshot AI for pure multi-team Arena / Frenzy / Skillshot PvP maps. */
  private stepArenaBot(
    state: Wc3UgcRuntimeState,
    bot: BotSlotPlan,
    tick: number,
    issueCommand: (cmd: Command, team: number) => void,
  ): void {
    const ownCombat = state.world.actorsForTeam(bot.team).filter(a =>
      a.hp > 0 && !a.hidden && !a.resource && !D[a.kind].building && !a.paused &&
      state.teamToWc3(a.team) === bot.wcPlayer &&
      !(state.payload.units[a.ugcRawcode ?? '']?.buildUnits?.length),
    )
    if (!bot.pickedHero && ownCombat.filter(a => a.hero).length === 0 && tick >= bot.pickTick) {
      this.tryPickHero(state, bot)
      if (!bot.pickedHero) {
        // Also support neutral showcase hero click-selection arenas (e.g. Angel Arena / Custom Hero Arena)
        const neutralHero = state.world.actors.find(a =>
          a.hp > 0 && !a.hidden && a.hero && state.teamToWc3(a.team) >= 12,
        )
        if (neutralHero) {
          issueCommand({action: 'ability', ability: `ugc:pickhero:${neutralHero.id}`, ids: [neutralHero.id]}, bot.team)
          bot.pickedHero = true
        }
      }
    }
    if (ownCombat.length === 0) return

    for (const unit of ownCombat.slice(0, 12)) {
      const ext = state.unitExtras.get(unit.id)
      // 1. Auto-learn hero skills
      if (unit.hero && ext && ext.skillPoints > 0 && ext.heroSkills.length > 0) {
        for (const abCode of ext.heroSkills) {
          const aSpec = state.payload.abilities[abCode]
          const curRank = ext.abilities.get(abCode) ?? 0
          const maxLv = aSpec?.levels ?? 4
          const reqLv = (aSpec?.reqLevel ?? 1) + curRank * 2
          if (curRank < maxLv && ext.level >= reqLv) {
            issueCommand({action: 'ability', ability: 'ugc:learn:' + abCode, ids: [unit.id]}, bot.team)
            break
          }
        }
      }

      const enemy = this.findNearestEnemy(state, unit, 2600)
      if (!enemy) continue
      const dist = detHypot(enemy.x - unit.x, enemy.y - unit.y)

      // 2. Cast skillshots / offensive abilities toward enemy (Pudge Hook, Mirana Arrow, Storm Bolt, War Stomp)
      if (ext && ext.abilities.size > 0) {
        for (const [abCode, rank] of ext.abilities) {
          if (rank <= 0 || abCode === 'Aamk' || abCode === 'Avul' || abCode === 'AInv') continue
          const cdKey = 'ugc:cast:' + abCode
          if ((unit.abilityCds.get(cdKey) ?? 0) > 0) continue
          const aSpec = state.payload.abilities[abCode]
          const mana = aSpec?.manaCost ?? 0
          const castReach = Math.max(460, ((aSpec?.castRange ?? 800) * 3) / 8)
          if (unit.energy >= mana && dist <= castReach && ((aSpec?.cooldownSec ?? 0) > 0 || mana > 0)) {
            issueCommand({
              action: 'ability',
              ability: cdKey,
              ids: [unit.id],
              target: enemy.id,
              x: enemy.x,
              y: enemy.y,
            }, bot.team)
            break
          }
        }
      }

      // 3. Yield if the map's own JASS AI already issued orders; otherwise kite or advance to engage
      if (unit.orders.length > 0 || unit.busy) continue
      if (D[unit.kind].range > 110 && unit.hp < unit.maxHp * 0.45 && dist < 115) {
        const away = detAtan2(unit.y - enemy.y, unit.x - enemy.x)
        const kx = Math.max(48, Math.min(state.world.nav.width - 48, unit.x + detCos(away) * 150))
        const ky = Math.max(48, Math.min(state.world.nav.height - 48, unit.y + detSin(away) * 150))
        unit.enqueue({action: 'move', x: kx, y: ky})
      } else {
        unit.enqueue({action: 'advance', x: enemy.x, y: enemy.y})
      }
    }
  }
}
