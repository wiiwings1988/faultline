import { hashMix, hashStr } from '../../units/det-math.ts'
import { WC3_ABILITIES, WC3_ITEMS, WC3_UPGRADES, isWc3Kind, WC3_UNIT_SPECS } from '../../units/wc3-catalog.ts'
import {formId,slotId} from './sc-hero-skills.ts'
import {heroCue,heroStats} from './hero-state.ts'
import { isScHeroKind, SC_HERO_SPECS, type HeroView, type HeroAction, type HeroLoot } from '../../units/sc-hero-catalog.ts'
import type { Actor, Order } from '../actor.ts'
import { distance } from '../path.ts'
import { CAMP_TEAM, CAST_EXTENTS, D, HZ, NEUTRAL_TEAM, isCombatTeam, isInSc2PowerMatrix, trainingCount, trainingCost, trainingGas, wcBlinkMinimum, type Command, type FX, type Kind, type Pos } from '../shared.ts'
import { deterministicUnitFloat } from '../sc2-data/state.ts'
import { heroAbilities, talent, unitAbilities, type Talent } from './abilities.ts'
import {unitPassives} from './unit-ranges.ts'
import { rangeBonus, syncTraining } from './hero-upgrades.ts'
import { canRingBell } from './faction-orders.ts'
import { CastWindups } from './hero-windup.ts'
import { CastApproach } from './hero-approach.ts'
import { HeroAutocast, type AutocastStrike } from './hero-autocast.ts'
import { HeroCombat } from './hero-combat.ts'
import { canUseVendor, HeroMarket } from './hero-market.ts'
import {
  experienceSteps, grantExperience, splitKillExperience, XP_UNITS, hasItem, hasSpace, isAltar, isHero, isPresent, isSummoned,
  newHero, recruitPoint, refreshHero, spawnPoint, type HeroHost, type HeroState,
} from './hero-state.ts'

function skillMeasures(id:string,t:Talent) {
  const radius=id==='Arai' ? CAST_EXTENTS.Arai.corpse : id==='Amfl' ? CAST_EXTENTS.Amfl.trigger : t.radius
  return {aim:t.aim,range:t.range,radius,
    ...(id==='scx_marshal_r' ? {pathLength:t.power} : {}),
    ...(t.effect==='blink' ? {minRange:wcBlinkMinimum(t.record)} : id==='scx_flicker_q' ? {minRange:t.power} : {})}
}

const orbColors = new Map<string,NonNullable<FX['orb']>>([
  ['ofr2','fire'],['ofir','fire'],['ofro','frost'],['oli2','lightning'],['oven','venom'],['ocor','corruption'],
])

interface Fallen {
  team: number
  kind: Kind
  state: HeroState
  altar?: number
  readyAt: number
  auto?: 'AOre' | 'AIrc'
  manaAtDeath: number
  x: number
  y: number
  cooldowns: Map<string, number>
}

const tier2 = new Set([
  'wc3_hkee','wc3_ostr','wc3_unp1','wc3_etoa','sc2_factory','sc2_lair',
  'sc2_twilight_council','sc2_robotics_facility','sc2_stargate',
])
const tier3 = new Set(['wc3_hcas','wc3_ofrt','wc3_unp2','wc3_etoe','sc2_starport','sc2_hive',
  'sc2_templar_archive','sc2_dark_shrine','sc2_fleet_beacon','sc2_robotics_bay'])

function canLearn(h: HeroState, id: string, index: number): string | undefined {
  const rank = h.ranks.get(id) ?? 0
  const ultimate = (WC3_ABILITIES[id]?.reqLevel ?? (index === 3 ? 6 : 1)) >= 6
  if (!h.points || rank >= (ultimate ? 1 : 3)) return '没有可分配的技能点'
  const required = ultimate ? 6 : 1 + 2 * rank
  if (h.level < required) return '需要英雄达到 ' + required + ' 级'
}

// Local miscgame.txt ReviveBaseFactor, ReviveLevelFactor, ReviveTimeFactor,
// ReviveMaxTimeFactor and HeroMaxRevive*. Revival occupies the actual altar.
function revivePrice(f:Fallen) {
  return Math.min(700, Math.floor(D[f.kind].cost * (4 + f.state.level - 1) / 10))
}
function reviveTicks(f:Fallen) {
  return Math.max(1,Math.round(HZ * Math.min(150,D[f.kind].time * Math.min(2,.6*f.state.level))))
}

function tavernPrice(f:Fallen) {
  const d = D[f.kind]
  const tenths = 8 + 2*(f.state.level-1)
  return {gold:Math.min(1400,Math.floor(d.cost*tenths/10)),
    wood:Math.min(350,Math.floor((d.gas ?? 0)*tenths/10))}
}

function queuedSpell(order:Order | undefined) {
  return order?.action === 'ability' && (order.ability?.startsWith('hero:cast:') || order.ability?.startsWith('hero:use:'))
}

function mixHero(hash: number, hero: HeroState) {
  hash = hashMix(hashMix(hash, hero.xp * XP_UNITS + hero.xpRemainder), hero.points)
  hash = hashMix(hashMix(hashMix(hash,hero.strength),hero.intellect),hero.agility)
  for (const [id, rank] of hero.ranks) hash = hashMix(hashStr(hash, id), rank)
  for (const item of hero.items) hash = hashMix(hashStr(hash, item.id), item.charges)
  return hash
}

/** All hero and neutral interactions are match-local. The same validation builds
 * the player's command card and authorizes commands arriving from the network. */
export class HeroRuntime {
  private readonly w: HeroHost
  private readonly heroes = new Map<number, HeroState>()
  private readonly fallen: Fallen[] = []
  private readonly combat: HeroCombat
  private readonly market: HeroMarket
  private readonly autocast: HeroAutocast
  private readonly approach: CastApproach
  private readonly windups: CastWindups

  constructor(world: HeroHost) {
    this.w = world
    this.combat = new HeroCombat(world, this.heroes)
    this.windups = new CastWindups(world,this.combat)
    this.autocast = new HeroAutocast(world,this.combat,this.windups)
    this.approach = new CastApproach(world)
    this.market = new HeroMarket(world, this.combat, this.heroes,
      (team, kind) => this.canTrain(team, kind), team => this.hasHero(team))
  }

  corpsesFor(team:number) { return this.combat.corpsesFor(team) }
  absorbSpell(a:Actor,damage:number) { return this.combat.absorbSpell(a,damage) }
  preparing(a:Actor) { return this.windups.has(a) }
  windupRemaining(a:Actor) { return this.windups.remaining(a) }
  casting(a:Actor):boolean { return this.preparing(a) || this.approach.has(a) || this.combat.channeling(a) || !!queuedSpell(a.order) }
  lootFor(team: number): HeroLoot[] { return this.market.lootFor(team) }

  settledDamage(a:Actor,shieldBefore:number):void {this.combat.campaign.settledDamage(a,shieldBefore)}
  heroSplash(a:Actor){return this.combat.campaign.splash(a)}
  breakStealth(a:Actor) { this.combat.campaign.breakStealth(a) }

  actorAdded(actor: Actor): void {
    if (this.w.rules) {
      syncTraining(this.w,actor)
      this.combat.actorAdded(actor)
    }
    if (this.w.rules !== 'warcraft' || !isHero(actor.kind) || !isCombatTeam(actor.team)) return
    actor.hero = true
    const state = newHero(actor)
    if (!this.fallen.some(f => f.team === actor.team) &&
        !this.w.actorsForTeam(actor.team).some(a => this.heroes.has(a.id))) {
      state.items.push({id:'stwp',charges:1})
    }
    this.heroes.set(actor.id, state)
  }

  rebirthSupply(team:number):number {
    let reserved = 0
    for (const f of this.fallen) if (f.auto && f.team===team) reserved += D[f.kind].pop
    return reserved
  }

  hasHero(team:number):boolean {
    return this.fallen.some(f=>f.team === team) || this.w.actorsForTeam(team).some(actor=>
      actor.hp > 0 && !actor.timedLifeMax && (actor.hero || actor.factory?.jobs.some(isHero)))
  }

  canTrain(team: number, kind: Kind): boolean {
    if (!isHero(kind)) return true
    if (this.w.rules !== 'warcraft' || !isCombatTeam(team)) return false
    const owned = new Set<Kind>()
    let limit = 1
    for (const actor of this.w.actorsForTeam(team)) {
      if (actor.hp <= 0 || actor.timedLifeMax) continue
      if (actor.hero) owned.add(this.combat.baseForm(actor.kind))
      if (!actor.ready) continue
      if (tier3.has(actor.kind)) limit = 3
      if (tier2.has(actor.kind)) limit = Math.max(limit,2)
      for (const job of actor.factory?.jobs ?? []) if (isHero(job)) owned.add(job)
    }
    for (const entry of this.fallen) if (entry.team === team) owned.add(entry.kind)
    return !owned.has(kind) && owned.size < limit
  }

  rangeBonus(actor: Actor): number { return rangeBonus(actor,this.w.upgrades[actor.team]) }
  magicAllowed(actor:Actor):boolean { return this.combat.magicAllowed(actor) }
  ethereal(actor:Actor):boolean { return this.combat.ethereal(actor) }
  silenced(actor: Actor): boolean { return this.combat.silenced(actor) }
  interrupt(actor:Actor):void {
    this.approach.cancel(actor)
    this.windups.cancel(actor)
    this.combat.interrupt(actor)
  }
  // Several items can supply passive effects. Pick one visual in inventory
  // order at release, without changing any of the on-hit stacking rules.
  attackOrb(a:Actor):FX['orb'] {
    const state=this.heroes.get(a.id)
    if(state)for(const item of state.items){
      const color=orbColors.get(item.id)
      if(color)return color
    }
  }
  hasAttackOrb(a:Actor):boolean {
    return this.attackOrb(a)!==undefined
  }

  destroyTrees(at:Pos,radius:number):void { this.combat.destroyTrees(at,radius) }
  wieldingTree(actor:Actor):boolean { return this.combat.wieldingTree(actor) }
  disarmed(actor:Actor):boolean { return this.preparing(actor) || !!queuedSpell(actor.order) || this.combat.disarmed(actor) }
  attackRate(actor:Actor):number { return this.combat.attackRate(actor) }
  attackBonus(actor: Actor): number { return this.combat.attackBonus(actor) }
  armorBonus(actor: Actor): number { return this.combat.armorBonus(actor) }
  hasWcArmorDebuff(actor: Actor): boolean { return this.combat.hasWcArmorDebuff(actor) }
  stunned(actor: Actor): boolean { return this.combat.stunned(actor) }
  creditHit(source:Actor,target:Actor):void { this.combat.creditHit(source,target) }
  onHit(attacker: Actor, victim: Actor, damage: number, attackType?:string, melee?:boolean): void {
    this.combat.onHit(attacker, victim, damage, attackType, melee)
  }
  releaseAutocastStrike(a:Actor,target:Actor) { return this.autocast.releaseStrike(a,target) }
  impactAutocastStrike(a:Actor,target:Actor,strike:AutocastStrike) {
    this.autocast.impactStrike(a,target,strike)
  }

  onDeath(actor: Actor): void {
    if (actor.revival) this.cancelRevival(actor,false)
    const h = this.heroes.get(actor.id)
    if (h) {
      this.heroes.delete(actor.id)
      if (actor.fatalDeathType !== 'remove' && !this.w.defeatedTeams.has(actor.team)) {
        const rebirth = h.ranks.has('AOre') && !actor.abilityCds.has('hero:cast:AOre')
        const auto = rebirth ? 'AOre' : hasItem(h,'ankh') ? 'AIrc' : undefined
        if (rebirth) actor.abilityCds.set('hero:cast:AOre',WC3_ABILITIES.AOre.levelStats[0].cooldownSec * HZ)
        else if (auto) h.items.splice(h.items.findIndex(i => i.id === 'ankh'),1)
        const cooldowns = new Map<string, number>()
        for (const [id,ticks] of actor.abilityCds) cooldowns.set(id,this.w.tick + ticks)
        const delay = auto ? Number(WC3_ABILITIES[auto].levelStats[0].data.A) : 0
        if(auto && delay>0)this.w.emitSpell(actor,auto,actor,delay,32,undefined,'hit')
        const kind = this.combat.baseForm(actor.kind)
        if (kind !== actor.kind) h.innateHp = D[kind].hp
        this.fallen.push({team:actor.team, kind, state:h, readyAt:this.w.tick + delay * HZ,
          x:actor.x, y:actor.y, auto, manaAtDeath:actor.energy, cooldowns})
        this.w.setNote(actor.team,D[actor.kind].name + (auto ? ' 即将重生' : ' 阵亡，可在英雄建筑复活'))
      }
    }
    this.approach.cancel(actor)
    this.windups.cancel(actor)
    this.autocast.onDeath(actor)
    this.market.onDeath(actor)
    const killerTeam = this.combat.onDeath(actor)
    if (this.w.rules !== 'warcraft' || actor.noKillCredit || isSummoned(actor) || D[actor.kind].building ||
        actor.fatalDeathType === 'remove' || actor.fatalDeathType === 'timeout' || actor.resource ||
        killerTeam === undefined || !isCombatTeam(killerTeam) || !this.w.isEnemy(killerTeam,actor.team)) return
    const recipients = this.w.actors.filter(u => this.heroes.has(u.id) && isPresent(u) &&
      this.w.isAlly(u.team,killerTeam) && distance(u,actor) <= 450)
    const d = D[actor.kind]
    // Price the actual order in the host economy before splitting its XP.
    // Carry fractional shares of both single and paired orders across revival.
    const count = h || actor.camp ? 1 : trainingCount(actor.kind)
    const bounty = h ? 85 + h.level * 22 : actor.camp ? actor.camp.tier * 52 :
      Math.max(6,Math.min(160,Math.round(trainingCost(actor.kind,this.w.rules) * .22 +
        trainingGas(actor.kind,this.w.rules) * .28 + d.pop * count * 5)))
    for (const a of recipients) {
      const state = this.heroes.get(a.id)!
      const previous = state.level
      // PLACEHOLDER_WC3: miscgame.txt HeroFactorXP. Killing another
      // player's army can still advance a level-five hero.
      if (actor.camp) {
        const share = Math.floor(bounty / recipients.length)
        const factor = [80,70,60,50][state.level - 1] ?? 0
        const campXP = Math.min(Math.floor(share * factor / 100),Math.max(0,experienceSteps[4] - state.xp))
        grantExperience(a,state,campXP)
      } else grantExperience(a,state,splitKillExperience(state,bounty,recipients.length,count))
      if (state.level !== previous) this.w.emit('ready',a,undefined,'impact','level_up')
    }
    if (!actor.camp) return
    const {tier, drops} = actor.camp
    recipients.sort((a,b) => Number(b.team === killerTeam) - Number(a.team === killerTeam) ||
      distance(a,actor) - distance(b,actor) || a.id - b.id)
    const loot = drops?.filter((drop,i) => deterministicUnitFloat(this.w.tick,actor.id,i) * 100 < drop.chance)
      .map(drop => drop.itemId) ?? []
    if (!drops?.length && !this.w.actors.some(a => a !== actor && a.hp > 0 && a.camp &&
        a.camp.campId === actor.camp?.campId)) {
      const table = [['phea','pman','rde1'],['cnob','rat9','prvt'],['ckng','ankh','ratf']][tier - 1]
      loot.push(table[actor.id % table.length])
    }
    for (const id of loot) this.market.drop(id,actor,recipients,killerTeam)
  }

  cancelRevival(altar:Actor,refund=true) {
    const job = altar.revival
    if (!job) return
    const f = this.fallen.find(e=>e.altar === altar.id && e.kind === job.kind)
    if (f) {
      f.altar = undefined
      f.readyAt = 0
      if (refund) this.w.money[f.team] += job.cost
    }
    altar.revival = undefined
  }

  private revive(f: Fallen, at: Actor | Fallen, buyer?: Actor): boolean {
    const w = this.w
    if (f.readyAt > w.tick || w.defeatedTeams.has(f.team)) return false
    const p = 'id' in at ? recruitPoint(w,f.kind,f.team,at,buyer) : spawnPoint(w,f.kind,at)
    if (!p) {
      if (f.altar !== undefined && f.readyAt === w.tick) w.setNote(f.team,'祭坛出口受阻，清空后自动复活')
      return false
    }
    if (f.altar !== undefined) {
      const altar = w.find(f.altar)
      if (!altar || altar.team !== f.team || altar.revival?.kind !== f.kind) return false
      altar.revival = undefined
    }
    const a = w.add(f.kind,f.team,p)
    this.heroes.set(a.id,f.state)
    refreshHero(a,f.state)
    // An altar completes in heroes.step before the unit loop of this tick.
    // The restored timers already account for all elapsed ticks, including this one.
    if(isScHeroKind(f.kind))a.scRevivedAt=w.tick
    for (const [id,until] of f.cooldowns) if (until > w.tick) a.abilityCds.set(id,until - w.tick)
    a.hp = a.maxHp
    // refreshHero preserves resource ratios during ordinary stat changes.
    // An altar instead restores the catalogue start, even at a higher level.
    const initial = isWc3Kind(f.kind) ? WC3_UNIT_SPECS[f.kind].energyStart :
      isScHeroKind(f.kind) ? SC_HERO_SPECS[f.kind].energyStart : a.energy
    a.energy = f.auto ? a.maxEnergy / 2 : Math.min(a.maxEnergy,initial)
    if (at.kind === 'wc3_ntav') {
      heroCue(w,a,'Aawa',a,'spawn',1.6)
      a.hp = Math.max(1,Math.floor(a.maxHp*.5))
      if (isScHeroKind(a.kind)) a.shields=Math.floor(a.maxShields*.5)
      a.energy = 0
    }
    if (f.auto === 'AIrc') {
      const data = WC3_ABILITIES.AIrc.levelStats[0].data
      a.hp = Math.min(a.maxHp,Number(data.B))
      a.energy = Math.min(a.maxEnergy,Number(data.C)<0 ? f.manaAtDeath : Number(data.C))
    }
    if (f.auto) w.emitSpell(a,f.auto,a,1,48,a)
    else if (f.altar !== undefined && isWc3Kind(a.kind)) heroCue(w,a,'Arev',a,'spawn',1.8)
    this.fallen.splice(this.fallen.indexOf(f),1)
    w.emit('ready',a)
    return true
  }

  private altarPowered(altar:Actor):boolean {
    return altar.kind!=='scx_memory_spire' || isInSc2PowerMatrix(altar,this.w.actorsForTeam(altar.team),altar.team)
  }

  private actions(actor: Actor, h?: HeroState): HeroAction[] {
    const actions: HeroAction[] = []
    const w = this.w
    const skillIds = h ? heroAbilities(this.combat.baseForm(actor.kind)) : []
    if (actor.scIllusion || actor.scForm==='leviathan' || actor.scForm==='brutalisk' || actor.scControlOwner!==undefined) return []
    const learned = h && isScHeroKind(actor.kind)
      ? skillIds.filter(key=>h.ranks.has(key)).map(key=>formId(key,actor.scForm))
      : [...h?.ranks.keys() ?? [], ...unitAbilities(actor.kind)]
    if (canRingBell(actor) && !learned.includes('Amic')) learned.push('Amic')
    const toggles: HeroAction[] = []
    for (const id of learned) {
      const rank = h?.ranks.get(slotId(id)) ?? 1
      const ability = this.combat.forCaster(actor,id,rank)
      if (!ability || ability.aim === 'passive') continue
      const toggle = this.autocast.action(actor,id,ability)
      if (toggle) toggles.push(toggle)
      const key = 'hero:cast:' + id
      const freeCast = actor.team === 0 && w.cheats?.freeCast
      const ticks = freeCast || ability.cooldown===0 ? 0 : actor.abilityCds.get('hero:cast:'+slotId(id)) ?? 0
      const requires = ability.requires
      const tech = requires?.split('_')
      const disabled = requires && tech && !w.upgrades[actor.team].has(requires) && !(actor.team === 0 && w.cheats?.freeTech)
        ? '需要研究 ' + (WC3_UPGRADES[tech[0]]?.name ?? tech[0]) + (tech[1] ? ' ' + tech[1] + ' 级' : '') :
        ticks > 0 ? '冷却中' : !freeCast && actor.energy < ability.mana
          ? (isWc3Kind(actor.kind) ? '还需 ' + Math.ceil(ability.mana - actor.energy) + ' 点法力' : '能量不足')
          : this.stunned(actor) ? '受到控制，暂时无法施法' : this.combat.castBlock(actor,id)
      actions.push({
        id:key, name:ability.name, description:ability.description, level:rank, cost:ability.mana,
        cd:ticks / HZ, disabled, ...skillMeasures(id,ability),
        targeting:ability.aim === 'self' ? 'instant' : ability.aim === 'point' ? 'point' : 'unit',
      })
    }
    actions.push(...toggles)
    if (h?.points) {
      for (const [index,id] of skillIds.entries()) {
        const rank = h.ranks.get(id) ?? 0
        const ability = talent(id, rank + 1)
        if (!ability) continue
        if (rank >= (WC3_ABILITIES[id]?.reqLevel === 6 || (!WC3_ABILITIES[id] && index === 3) ? 1 : 3)) continue
        const currentId=formId(id,actor.scForm)
        const preview=this.combat.forCaster(actor,currentId,rank+1) ?? ability
        actions.push({id:'hero:learn:' + id, name:'学习 ' + ability.name, description:ability.description,
          ...skillMeasures(currentId,preview),...(currentId!==id ? {indicatorId:currentId} : {}),
          targeting:'instant',cost:0,cd:0,level:rank + 1,disabled:canLearn(h,id,index)})
      }
    }
    if (actor.mobile) this.market.actions(actor,h,actions)
    if (w.rules === 'warcraft') {
      if (isAltar(actor.kind)) {
        for (const f of this.fallen) {
          if (f.team !== actor.team || f.auto) continue
          const price = revivePrice(f)
          const wait = Math.max(0,Math.ceil((f.readyAt - w.tick) / HZ))
          actions.push({id:'hero:revive:' + f.kind, name:'复活 ' + D[f.kind].name,
            description:price + ' 黄金 · ' + reviveTicks(f)/HZ + ' 秒 · 保留等级和装备',targeting:'instant',cost:0,cd:wait,
            disabled:f.altar !== undefined ? '正在复活' :
              !this.altarPowered(actor) ? '需要灵能矩阵供能' :
              actor.revival || actor.factory?.jobs.length || actor.morphTarget || actor.researchJob || actor.unsummoning ? '建筑正忙' :
              w.money[f.team] < price ? '资源不足' :
              !hasSpace(w,f.team,f.kind) ? '人口不足' : undefined})
        }
      }
      if (actor.mobile) {
        const tavern = this.nearTavern(actor)
        if (tavern) for (const f of this.fallen) {
          if (f.auto || f.team !== actor.team || f.altar !== undefined) continue
          const {gold,wood} = tavernPrice(f)
          actions.push({id:'hero:awaken:' + f.kind,name:'酒馆复活 ' + D[f.kind].name,
            description:gold + ' 黄金 · ' + wood + ' 木材 · 立即复活，半血且没有法力',targeting:'instant',cost:0,cd:0,
            disabled:w.money[f.team]<gold || w.gas[f.team]<wood ? '资源不足' : !hasSpace(w,f.team,f.kind) ? '人口不足' : undefined})
        }
      }
    }
    return actions
  }

  private nearTavern(a:Actor) {
    if (!this.fallen.length || !a.mobile || !isPresent(a)) return
    return this.w.actorsForTeam(NEUTRAL_TEAM).find(b=>b.kind==='wc3_ntav' && canUseVendor(a,b,this.w))
  }

  snapshot(actor: Actor, viewerTeam: number): HeroView | undefined {
    if (!this.w.rules || !actor.ready || actor.harvester?.inEntangledMine || actor.timedLifeMax > 0 && actor.hero) return
    if (!isCombatTeam(actor.team)) {
      if (actor.team!==CAMP_TEAM) return
      // Only the visible camp member's own aura or receiving mark. Never
      // disclose another camp member, its position, commands or inventory.
      const view=this.combat.visibleForm(actor)
      if (view?.auraIds?.length || view?.auraRecipient) {
        return {actions:[],auraIds:view.auraIds,auraRecipient:view.auraRecipient}
      }
      return
    }
    const h = this.heroes.get(actor.id)
    const form = this.combat.visibleForm(actor)
    const remaining = this.windupRemaining(actor)
    if (actor.team !== viewerTeam) return h || form ? {level:h?.level,actions:[],...form} : undefined
    const actions = this.actions(actor,h)
    const bag = this.market.bagView(actor,h)
    if (!h) {
      const passives=actor.ugcModel || actor.ugcRawcode || actor.scIllusion || actor.scForm || actor.scControlOwner!==undefined
        ? undefined : unitPassives(actor.kind,this.w.upgrades[actor.team])
      return actions.length || form || bag || passives ? {...form,actions,inventory:this.market.inventory(actor),
        ...(bag && {bag}),...(passives && {passives})} : undefined
    }
    const passives: NonNullable<HeroView['passives']> = []
    for (const [rawId, rank] of h.ranks) {
      const curId = formId(rawId, actor.scForm)
      const ab = this.combat.forCaster(actor, curId, rank)
      if (ab && ab.aim === 'passive') {
        passives.push({id: curId, name: ab.name, description: ab.description, level: rank})
      }
    }
    const base = heroStats(actor.kind)
    return {...form,scRadar:this.combat.campaign.radar(actor),...(remaining && remaining>0 ? {castWindup:remaining} : {}),
      level:h.level,xp:h.xp,nextXp:experienceSteps[h.level],points:h.points,
      levelStartXp:experienceSteps[h.level-1] ?? 0,bag,
      ...(passives.length ? {passives} : {}),
      attributes:base ? {strength:base.str+h.bonuses.str,agility:base.agi+h.bonuses.agi,intellect:base.int+h.bonuses.int} : undefined,
      inventory:h.items.map(item => WC3_ITEMS[item.id].name + (item.charges > 1 ? ' ×' + item.charges : '')),actions}
  }

  issue(cmd: Command, team: number): boolean {
    if (cmd.action !== 'ability' || !cmd.ability?.startsWith('hero:')) return false
    if (!this.w.rules || !isCombatTeam(team) || this.w.defeatedTeams.has(team)) return true
    if (cmd.ability.startsWith('hero:auto:')) {
      const id = cmd.ability.slice('hero:auto:'.length)
      const ids = cmd.autocast === undefined ? cmd.ids.slice(0,1) : cmd.ids
      for (const actorId of ids) {
        const caster = this.w.find(actorId)
        if (!caster?.ready || caster.team !== team || caster.paused || caster.unsummoning ||
            caster.uncommandable || !isPresent(caster)) continue
        if (!this.actions(caster,this.heroes.get(caster.id)).some(action=>action.id === cmd.ability && !action.disabled)) continue
        this.autocast.toggle(caster,id,cmd.autocast)
      }
      return true
    }
    const a = this.w.find(cmd.ids[0])
    if (!a?.ready || a.rootTicks || a.unsummoning || !isPresent(a) || a.team !== team || a.paused || a.hidden || a.uncommandable) return true
    if (this.stunned(a) && !cmd.ability.startsWith('hero:learn:')) {
      this.w.setNote(team,'受到控制，暂时无法执行该操作')
      return true
    }
    const h = this.heroes.get(a.id)
    const action = this.actions(a,h).find(entry => entry.id === cmd.ability)
    if (!action || action.disabled) {
      this.w.setNote(team,action?.disabled ?? '当前无法执行该操作')
      return true
    }
    const [,op,id,product] = cmd.ability.split(':')
    if (op === 'learn' && h) {
      h.ranks.set(id,1 + (h.ranks.get(id) ?? 0))
      h.points--
      if (id==='ANeg') this.w.emitSpell(a,id,a,.7,36,a,'hit')
      this.w.setNote(team,action.name)
    } else if (op === 'cast' || op === 'use') {
      const ability = op === 'cast' ? this.combat.forCaster(a,id,h?.ranks.get(slotId(id)) ?? 1) : undefined
      if (op === 'cast' && (!ability || !this.combat.validTarget(a,id,ability,cmd))) {
        this.w.setNote(team,'该技能不能作用于所选目标')
        return true
      }
      if (cmd.append && a.mobile && a.order && a.order.action !== 'hold') {
        if (a.busy) this.w.setNote(team,'指令队列已满')
        else a.enqueue({action:'ability',ability:cmd.ability,target:cmd.target,x:cmd.x,y:cmd.y})
        return true
      }
      const previous = a.orders.slice()
      if (this.approach.begin(a,action,cmd)) {
        this.windups.cancel(a)
        this.combat.interrupt(a)
        this.breakShadowHold(a)
        return true
      }
      if (ability && this.windups.begin(a,id,ability,cmd)) {
        this.approach.cancel(a)
        this.breakShadowHold(a)
        return true
      }
      const success = ability ? this.combat.cast(a,id,ability,cmd) : this.market.issue(a,h,cmd)
      if (success) {
        this.windups.cancel(a)
        this.autocast.reserveManual(a)
        this.approach.cancel(a)
        if (id !== 'Ashm') this.breakShadowHold(a)
        if (op === 'use') this.combat.interrupt(a)
        // A successful manual replacement supersedes a previous walk, but
        // not any fresh order created by the ability (e.g. militia).
        if (a.order && previous.includes(a.order) && (previous[0].action === 'move' ||
            previous[0].ability?.startsWith('hero:') || previous.length > 1 && previous[0].action !== 'build')) a.finish(true)
      } else {
        const treeSkill = ['Aeat','Agra','Aesn','AEfn'].includes(id)
        this.w.setNote(team,treeSkill ? '请在施法范围内选择可见的树木' : '目标、距离或施放条件不符合要求')
      }
    } else if (op === 'awaken') {
      const fallen = this.fallen.find(f=>f.team===team && f.kind===id && !f.auto && f.altar===undefined)
      const tavern = this.nearTavern(a)
      if (!fallen || !tavern || !this.revive(fallen,tavern,a)) {
        this.w.setNote(team,'酒馆无法复活该英雄或出口被阻挡')
        return true
      }
      const {gold,wood} = tavernPrice(fallen)
      this.w.money[team] -= gold
      this.w.gas[team] -= wood
    } else if (op === 'revive') {
      const fallen = this.fallen.find(f => f.team === team && f.kind === id && !f.auto)
      if (!fallen || fallen.altar !== undefined || !isAltar(a.kind)) return true
      const cost = revivePrice(fallen)
      this.w.money[team] -= cost
      fallen.altar = a.id
      fallen.readyAt = this.w.tick + reviveTicks(fallen)
      a.revival = {kind:fallen.kind,start:this.w.tick,end:fallen.readyAt,cost}
    } else if (!this.market.issue(a,h,cmd)) {
      this.w.setNote(team,op === 'buy' && isWc3Kind(product)
        ? '雇佣失败，请检查出口、人口和资源' : '交易或物品使用条件不符')
    }
    return true
  }

  private breakShadowHold(a:Actor) {
    if (a.shadowHold) a.fieldCloakTicks = 0
    a.shadowHold = false
    a.shadowTicks = 0
  }

  private resume(a:Actor,cmd:Command) {
    // An approach, blink or channel normally owns the whole order queue.
    // Detach only the commands Shift-added after that cast, then reattach
    // them behind its next stage even if the target has become invalid.
    const tail = a.orders.slice()
    if (tail.length) a.finish(true)
    this.issue(cmd,a.team)
    if (isPresent(a)) for (const order of tail) a.enqueue(order)
  }

  step(): void {
    if (!this.w.rules) return
    this.combat.step()
    this.windups.step((a,automatic)=>{
      if (!automatic) this.autocast.reserveManual(a)
    })
    for (const a of this.w.actors) {
      const order = a.order
      if (!order || !queuedSpell(order) || this.stunned(a) || a.paused || !isPresent(a)) continue
      a.finish()
      this.resume(a,{action:'ability',ids:[a.id],ability:order.ability,target:order.target,x:order.x,y:order.y})
    }
    this.approach.step((a,cmd) => this.resume(a,cmd),a=>this.stunned(a))
    this.autocast.step()
    this.market.step()
    if (this.w.rules !== 'warcraft') return
    for (const f of this.fallen.slice()) {
      if (f.auto && f.readyAt <= this.w.tick && !this.w.defeatedTeams.has(f.team)) this.revive(f,f)
      else if (f.altar !== undefined) {
        const altar = this.w.find(f.altar)
        if (!altar || altar.team !== f.team || altar.revival?.kind !== f.kind) {
          if (altar?.revival?.kind === f.kind) this.cancelRevival(altar,false)
          f.altar = undefined
          f.readyAt = 0
        } else if (altar.paused || !this.altarPowered(altar)) {
          // Shift both timestamps so the waiting time and displayed progress
          // freeze together. Keep the reservation and the cancellation refund.
          f.readyAt++
          altar.revival.start++
          altar.revival.end++
        } else if (f.readyAt <= this.w.tick && altar.ready) this.revive(f,altar)
      }
    }
  }

  stateHash(seed: number): number {
    let hash = this.windups.stateHash(seed)
    for (const [id, state] of this.heroes) hash = mixHero(hashMix(hash,id),state)
    for (const f of this.fallen) {
      hash = mixHero(hashMix(hashStr(hash,f.kind),f.readyAt),f.state)
      hash = hashMix(hash,f.altar ?? -1)
      hash = hashStr(hashMix(hash,f.team),f.auto ?? '')
      if (f.auto === 'AIrc') hash = hashMix(hash,Math.round(f.manaAtDeath*16))
      for (const [key,until] of f.cooldowns) hash = hashMix(hashStr(hash,key),until)
    }
    for (const a of this.w.actors) {
      for (const o of a.orders) {
        if (!queuedSpell(o)) continue
        hash = hashMix(hashStr(hash,o.ability!),o.target ?? 0)
        hash = hashMix(hashMix(hash,Math.round((o.x ?? 0)*16)),Math.round((o.y ?? 0)*16))
      }
      if (!a.abilityCds.size && !a.timedLifeMax) continue
      hash = hashMix(hashMix(hash,a.id),a.timedLifeTicks)
      for (const [key,ticks] of a.abilityCds) hash = hashMix(hashStr(hash,key),Math.round(ticks * 2))
    }
    return this.combat.stateHash(this.autocast.stateHash(this.market.stateHash(this.approach.stateHash(hash))))
  }
}
