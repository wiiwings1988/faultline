import type {Actor} from '../actor.ts'
import {D, HZ, NEUTRAL_TEAM, isFactionBase, type Kind, type Pos, type HeroArtCue, type SpellVisualDetails} from '../shared.ts'
import {distance} from '../path.ts'
import type {Sc2WorldHost} from '../sc2-data/state.ts'
import {SC2_TERRAN_STATS, isSc2Kind} from '../../units/sc2-terran.ts'
import {WC3_ABILITIES, WC3_ITEMS, WC3_UNIT_SPECS, WC3_DEPENDENCIES, isWc3Kind} from '../../units/wc3-catalog.ts'
import {isScFacilityKind, isScHeroKind, SC_HERO_SPECS, SC_HERO_FACILITIES} from '../../units/sc-hero-catalog.ts'
import {detCos, detSin} from '../../units/det-math.ts'
import {buildingExit} from './building-exit.ts'

export interface HeroHost extends Sc2WorldHost<Actor> {
  dispelBlight(at:Pos,radius:number):void
  emitSpell(caster:Actor,id:string,at:Pos,seconds:number,radius:number,target?:Actor,
    phase?:'cast'|'hit'|'end',origin?:Pos,missileIndex?:number,travelSeconds?:number,interrupted?:boolean,
    details?:SpellVisualDetails):void
  spellLanded(target:Actor,id:string,supported?:boolean):void
  moonUntil: number
  readonly blightZones: (Pos & {r:number, until:number})[]
  isNight(): boolean
  spawnsFlying(kind:Kind,team:number):boolean
  readonly money: number[]
  readonly gas: number[]
  readonly visionRemnants: (Pos & {team:number, r:number, ticksLeft:number})[]
  readonly sweeps: (Pos & {team: number, r: number, ticksLeft: number, spellId?:string})[]
  readonly defeatedTeams: ReadonlySet<number>
  actorsForTeam(team: number): readonly Actor[]
  population(team: number): {pop: number, cap: number}
  setNote(team: number, message: string | undefined): void
  sees(team: number, p: Pos): boolean
  readonly campaignHooks?: {readonly describeHeroView?: unknown}
  invalidateIndex(): void
  updateSight(actor: Actor): void
  refresh(): void
}

// The simulation owns the identity of each actual recipient. The observer
// applies the regular visibility and concealment checks before presentation.
export function heroCue(w:HeroHost,source:Actor,id:string,target:Actor,spellArt:HeroArtCue,
    seconds=1,origin:Pos=target,index?:number) {
  w.emitSpell(source,id,target,seconds,0,target,'hit',origin,index,undefined,false,{spellArt})
}

export const experienceSteps = [0, 200, 500, 900, 1400, 2000, 2700, 3500, 4400, 5400]
// Up to four allied seats with three heroes each. Twice the least common
// multiple of 1..12 represents equal shares of an order, including each
// Zergling half, without losing fractions when nearby recipients change.
export const XP_UNITS = 55_440

export interface HeroState {
  level: number
  xp: number
  xpRemainder: number
  points: number
  ranks: Map<string, number>
  items: {id: string, charges: number}[]
  innateHp: number
  innateEnergy: number
  strength: number
  intellect: number
  agility: number
  // Derived from growth, tomes and worn equipment. Starting attributes are
  // already included in the catalogue's base damage, armour, life and mana.
  bonuses: {str:number, agi:number, int:number}
}

export function isHero(kind: string): boolean {
  return isScHeroKind(kind) || (isWc3Kind(kind) && WC3_UNIT_SPECS[kind].hero)
}

export function isAltar(kind: string): boolean {
  if (isScFacilityKind(kind)) return SC_HERO_FACILITIES[kind].role === 'recruit'
  return kind === 'wc3_uaod' || kind === 'wc3_halt' || kind === 'wc3_oalt' || kind === 'wc3_eate'
}

export function heroStats(kind:Kind) {
  return isWc3Kind(kind) ? WC3_UNIT_SPECS[kind].heroAttributes :
    isScHeroKind(kind) ? SC_HERO_SPECS[kind].heroAttributes : undefined
}

export function isBiological(a: Actor) {
  if (a.scForm==='odin' || a.scForm==='dragoon') return false
  if (isSc2Kind(a.kind)) return SC2_TERRAN_STATS[a.kind].attributes.includes('Biological')
  return a.kind === 'medic' || a.kind === 'firebat' || a.kind === 'marine'
}

export function isUndead(a: Actor) {
  return isWc3Kind(a.kind) && WC3_UNIT_SPECS[a.kind].undead
}

export function hasAbility(a: Actor, id: string) {
  return isWc3Kind(a.kind) && WC3_DEPENDENCIES[a.kind].abilities.includes(id)
}

export function isMassive(a: Actor) {
  if (a.scForm==='brutalisk'||a.scForm==='leviathan') return true
  return isSc2Kind(a.kind) && SC2_TERRAN_STATS[a.kind].attributes.includes('Massive')
}

export function isSummoned(a: Actor) {
  // Carrion beetles keep their summoning origin while burrowed.
  return a.timedLifeMax > 0 || a.kind === 'wc3_ucsB' || a.kind === 'wc3_ucsC' ||
    (isSc2Kind(a.kind) && SC2_TERRAN_STATS[a.kind].attributes.includes('Summoned'))
}

export function isPresent(a: Actor) {
  return a.hp > 0 && a.damage < a.hp + a.shields && !a.harvester?.inEntangledMine && !a.hidden && a.garrisonId === undefined && a.team !== NEUTRAL_TEAM && !a.resource
}

/** Only ground recruits and paid revivals leave a Warcraft building.
 * Flying hires, resurrection in place and spell targets keep their own rules. */
export function recruitPoint(w: HeroHost, kind: Kind, team: number, site: Actor, buyer?: Actor): Pos | undefined {
  if (!isWc3Kind(site.kind) || w.spawnsFlying(kind,team)) return spawnPoint(w,kind,site)
  const toward = buyer ?? site.factory?.rally ?? {x:w.nav.width/2,y:w.nav.height/2}
  return buildingExit(w,site,kind,toward)
}

export function spawnPoint(w: HeroHost, kind: Kind, center: Pos, jumper?:Actor): Pos | undefined {
  const radius = Math.max(14, D[kind].r)
  const air = isSc2Kind(kind) && SC2_TERRAN_STATS[kind].flying
  for (let ring = 0; ring < 6; ring++) {
    const samples = ring ? 8 * ring : 1
    for (let index = 0; index < samples; index++) {
      const angle = Math.PI * 2 * index / samples
      // A large jumping hero can have a combined contact radius between
      // two spawn rings. Test the actual contact ring, ignoring its old body.
      const gap = jumper && 'kind' in center ? D[(center as Actor).kind].r : 0
      const offset = jumper && ring ? radius + gap + 1 + (ring-1)*8 : ring * (radius + 14)
      const p = {x: center.x + detCos(angle) * offset, y: center.y + detSin(angle) * offset}
      if (p.x < radius || p.x > w.nav.width - radius || p.y < radius || p.y > w.nav.height - radius) continue
      if (!air && !w.nav.clear(p, p, [], radius)) continue
      if (w.actors.some(a => a!==jumper && a.mobile && a.flying === air && isPresent(a) && distance(a,p) < D[a.kind].r + radius)) continue
      return p
    }
  }
}

export function squadTeleport(w: HeroHost, caster: Actor, to: Pos, radius: number, limit: number, spell?:string): boolean {
  const nearby = w.actorsForTeam(caster.team).filter(a => a !== caster && isPresent(a) &&
    a.mobile && !D[a.kind].building && a.ready && !a.burrowed && !a.morphTarget && !a.paused && !a.uncommandable && a.order?.action !== 'build' && distance(caster,a) <= radius).slice(0, limit - 1)
  for (const unit of [caster, ...nearby]) {
    const at = spawnPoint(w, unit.kind, to)
    if (!at) {
      if (unit === caster) return false
      continue
    }
    unit.finish(true)
    unit.x = at.x
    unit.y = at.y
    w.emit('ready', unit, undefined, 'impact', 'jump')
    if (spell==='AHmt') heroCue(w,caster,spell,unit,'spawn',1.2)
  }
  return true
}

export function temporaryUnit(w: HeroHost, kind: Kind, team: number, p: Pos, seconds: number) {
  const at = spawnPoint(w, kind, p)
  if (!at) return
  const unit = w.add(kind, team, at)
  unit.timedLifeTicks = unit.timedLifeMax = Math.ceil(Math.max(1,seconds) * HZ)
  w.emit('ready', unit)
  return unit
}

export function newHero(a: Actor): HeroState {
  return {
    level: 1, xp: 0, xpRemainder: 0, points: 1, ranks: new Map(), items: [],
    innateHp: a.maxHp, innateEnergy: a.maxEnergy, strength: 0, intellect: 0, agility: 0, bonuses:{str:0,agi:0,int:0},
  }
}

// Item and level bonuses recompute from an immutable baseline, so selling items,
// morphing and reviving never recursively award an attribute gain.
export function refreshHero(a: Actor, h: HeroState) {
  const growth = heroStats(a.kind)
  const tank = D[a.kind].hp >= 700
  let strength = Math.floor((h.level - 1) * (growth?.strPlus ?? (tank ? 3.5 : 2))) + h.strength
  let intellect = Math.floor((h.level - 1) * (growth?.intPlus ?? (tank ? 1.6 : 3))) + h.intellect
  let agility = Math.floor((h.level - 1) * (growth?.agiPlus ?? 2)) + h.agility
  let hp = h.innateHp, mana = h.innateEnergy
  for (const {id} of h.items) {
    const ability = WC3_ITEMS[id]?.abilities[0]
    const stats = ability && WC3_ABILITIES[ability]?.levelStats[0]?.data
    if (!stats) continue
    if (id === 'prvt' || id === 'rhth') hp += Number(stats.A)
    if (id === 'penr' || id === 'pmna') mana += Number(stats.A)
    if (['cnob','ckng','belv','rag1','bgst','ciri','rst1','rin1'].includes(id)) {
      agility += Number(stats.A)
      intellect += Number(stats.B)
      strength += Number(stats.C)
    }
  }
  h.bonuses = {str:strength,agi:agility,int:intellect}
  const baseShield = isScHeroKind(a.kind) ? SC_HERO_SPECS[a.kind].shields : 0
  if (baseShield) {
    const capacity = baseShield + strength * 5
    a.shields = Math.min(capacity, capacity * a.shields / Math.max(1,a.maxShields))
    a.maxShields = capacity
  }
  hp += strength * (baseShield ? 20 : 25)
  mana += intellect * 15
  a.hp = Math.min(hp, Math.max(1, hp * a.hp / Math.max(1,a.maxHp)))
  a.energy = Math.min(mana, Math.max(0,mana * a.energy / Math.max(1,a.maxEnergy)))
  a.maxHp = hp
  a.maxEnergy = mana
}

export function splitKillExperience(h:HeroState, bounty:number, recipients:number, batch:number):number {
  if (h.level>=10) return 0
  const units = h.xpRemainder + Math.floor((bounty * XP_UNITS) / (recipients * batch))
  h.xpRemainder = units % XP_UNITS
  return Math.floor(units / XP_UNITS)
}

export function grantExperience(a: Actor, h: HeroState, amount: number) {
  h.xp = Math.min(experienceSteps[9], h.xp + amount)
  if (h.xp===experienceSteps[9]) h.xpRemainder=0
  while (h.level < 10 && h.xp >= experienceSteps[h.level]) {
    h.points++
    h.level++
    refreshHero(a,h)
  }
}

export function hasItem(h: HeroState | undefined, id: string): boolean {
  return h?.items.some(item => item.id === id) ?? false
}

export function hasSpace(w: HeroHost, team: number, kind: Kind) {
  const {pop,cap} = w.population(team)
  return pop + D[kind].pop <= cap
}

export const isTown = isFactionBase
