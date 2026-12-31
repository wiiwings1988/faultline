import {hashMix, hashStr} from '../../units/det-math.ts'
import type {HeroAction} from '../../units/sc-hero-catalog.ts'
import {isWc3Kind,WC3_ABILITIES,WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {D,HZ,heroCastReach,isCombatTeam,type Command,type FX} from '../shared.ts'
import {unitAbilities,type Talent} from './abilities.ts'
import {ruleAbilityScale} from './battle.ts'
import {matchesSpell} from './hero-targets.ts'
import type {CastWindups} from './hero-windup.ts'
import type {HeroCombat} from './hero-combat.ts'
import {isBiological,isPresent,isSummoned,type HeroHost} from './hero-state.ts'

// A caster can reserve mana for one chosen automatic spell. Re-evaluate only
// local, visible targets and leave movement, harvest, patrol and build orders intact.
const automatic = new Set(['Avng','Afzy','ACbb','ACsw','Apsh','Asps','Ahea','Ainf','Aslo','Ablo','Acrs','Afae','Afa2','Aweb','Aens','Aadm','Arpl','Arpm',
  'Ambt','Arai','Auhf','Arej','Anh1','Anh2','Amls','Asta','Aeye','Acyc','Advm','Apg2','AUcb','AUfu','ACdm','ACd2',
  'ACif','Amel','Auco','Asds','Asdg','Asd2','Asd3'])
const attackSpells = new Map<string,NonNullable<FX['orb']>>([
  ['AHfa','fire'],['ANba','corruption'],['ANfa','frost'],['ANia','fire'],['Afak','corruption'],
])
const defaultFallback = new Set(['Arpl','Anh1','Anh2','Ambt'])
const allyHeal = new Set(['Ahea','Arej','Anh1','Anh2'])
const buffs = new Set(['Ablo','ACbb','Auhf','Ainf','ACif'])

export interface AutocastStrike {
  id:string
  spell:Talent
  team:number
  targetTeam:number
  orb:NonNullable<FX['orb']>
}

function needed(a:Actor,b:Actor,id:string,w:HeroHost,combat:HeroCombat) {
  if (WC3_ABILITIES[id]?.code==='Aadm' || id === 'Asps' || id === 'Advm' || id === 'Apg2') {
    if (w.isAlly(a.team,b.team)) return combat.hasHarmful(b)
    return w.canTarget(a.team,b) && (combat.hasBeneficial(b) || (id !== 'Asps' && isSummoned(b)))
  }
  if (id === 'Arpl') return b.hp < b.maxHp - 5
  if (id === 'Arpm') return a !== b && b.energy < b.maxEnergy - 3
  if (id === 'AUfu') return b.outOfCombatTicks < HZ * 2 && !combat.hasFrostArmor(b)
  if (id === 'Ambt') return isBiological(b) && (b.hp < b.maxHp - 9 || b.energy < b.maxEnergy - 9)
  if (id === 'Arej' && combat.hasRejuvenation(b)) return false
  if (allyHeal.has(id)) return isBiological(b) && b.hp < b.maxHp - 15
  if (buffs.has(id)) {
    return !b.stimTicks && !combat.hasAutoBuff(b,id) &&
      D[b.kind].damage > 0 && (b.focus !== undefined || b.outOfCombatTicks < HZ * 3)
  }
  if (!w.canTarget(a.team,b)) return false
  if (id === 'Aweb' || id === 'Amls' || id === 'Auco') return b.flying
  if (id === 'Afae' || id === 'Afa2') return b.armorDebuffTicks <= 0
  if (id === 'Acrs') return !combat.hasHarmful(b)
  if (id === 'Aslo' || id === 'ACsw' || id === 'Aens') return b.slowTicks <= 0
  return true
}

function targetFor(w:HeroHost,a:Actor,id:string,t:Talent,combat:HeroCombat) {
  if (id === 'Apsh') return a.outOfCombatTicks < HZ / 2 && !a.invulnerable ? a : undefined
  const both = (t.aim === 'either' && id !== 'Auhf') || id === 'Advm'
  const friendly = t.aim === 'ally' || id === 'Arpl' || id === 'Arpm' || id === 'Auhf'
  const unit=t.aim==='enemy' || t.aim==='ally' || t.aim==='either'
  const selfDestruct = WC3_ABILITIES[id]?.code === 'Asds'
  let best: Actor | undefined
  let score = -Infinity
  for (const b of w.actors) {
    if (!isPresent(b) || (!b.mobile && !((unit || selfDestruct) && t.record?.targets.includes('structure'))) ||
        !b.ready || b.invulnerable || (!friendly && b.camp && b.camp.alertUntil < w.tick)) continue
    const ally = w.isAlly(a.team,b.team)
    if (both ? !(ally || w.isEnemy(a.team,b.team)) : friendly ? !ally : !w.isEnemy(a.team,b.team)) continue
    if (ally ? !w.sees(a.team,b) : !combat.magicAllowed(b)) continue
    if (!matchesSpell(a,b,t)) continue
    const distanceToCaster = distance(a,b)
    const radius=unit ? heroCastReach(t.range,b,id) : t.aim==='self' ? t.radius : t.range
    if (distanceToCaster > radius || !needed(a,b,id,w,combat)) continue
    // An immune front unit must not consume the scan and starve a valid
    // target behind it. Apply the same checks used by the manual command.
    if (t.aim!=='point' && t.aim!=='self' &&
        !combat.validTarget(a,id,t,{action:'ability',ids:[a.id],target:b.id})) continue
    const urgency = friendly ? (b.maxHp - b.hp) / b.maxHp : 0
    const rating = urgency * 500 - distanceToCaster
    if (rating > score) {
      score = rating
      best = b
    }
  }
  return best
}

export class HeroAutocast {
  private readonly selected = new Map<number,string>()
  private readonly manualUntil = new Map<number,number>()
  private readonly w: HeroHost
  private readonly combat: HeroCombat

  private readonly windups:CastWindups
  constructor(w:HeroHost, combat:HeroCombat,windups:CastWindups) {
    this.windups=windups
    this.w = w
    this.combat = combat
  }

  private active(a:Actor) {
    const selected = this.selected.get(a.id)
    if (selected === '' || !isWc3Kind(a.kind)) return
    if (a.hero) return selected
    const available = unitAbilities(a.kind)
    const source = selected ? WC3_ABILITIES[selected]?.code : WC3_UNIT_SPECS[a.kind].autoCast
    if (!source) return available.find(id=>defaultFallback.has(id))
    // Ground and air forms can use different records for the same spell.
    return available.find(id=>id === selected || id === source || WC3_ABILITIES[id].code === source)
  }

  action(a:Actor,id:string,t:Talent): HeroAction | undefined {
    if (!automatic.has(id) && !attackSpells.has(id)) return
    const enabled = this.active(a) === id
    return {
      id:'hero:auto:' + id,
      name:(enabled ? '关闭自动 · ' : '自动 · ') + t.name,
      description:enabled ? '点击改为仅手动施放' : attackSpells.has(id)
        ? '启用后对合适的普攻目标附加技能效果，每次出手消耗法力'
        : '启用后自动选择范围内的合适目标，替换此前的自动技能',
      targeting:'instant',cost:0,cd:0,
    }
  }

  toggle(a:Actor,id:string,enabled?:boolean) {
    const active = this.active(a)
    if (enabled ?? (active !== id)) {
      if (active === id) return
      if (active) this.windups.cancelAutomatic(a,active)
      this.selected.set(a.id,id)
    } else if (active === id) {
      this.windups.cancelAutomatic(a,id)
      this.selected.set(a.id,'')
    }
  }

  reserveManual(a:Actor) {
    if (!a.hero && isWc3Kind(a.kind)) this.manualUntil.set(a.id,this.w.tick + Math.max(1,a.spellTicks))
  }

  onDeath(a:Actor) {
    this.selected.delete(a.id)
    this.manualUntil.delete(a.id)
  }

  // The weapon owns the swing and projectile. Reserve mana only once the
  // shot is released, and keep its learned rank even if the toggle changes.
  releaseStrike(a:Actor,target:Actor):AutocastStrike | undefined {
    const w = this.w
    if (!isCombatTeam(a.team) || a.rootTicks || w.defeatedTeams.has(a.team)) return
    const id = this.active(a)
    if (!id) return
    const orb = attackSpells.get(id)
    if (!orb) return
    const rank = a.hero ? this.combat.rank(a,id) : Number(unitAbilities(a.kind).includes(id))
    const spell = rank ? this.combat.forCaster(a,id,rank) : undefined
    const free = a.team === 0 && w.cheats?.freeCast
    if (!spell || (!free && (a.energy < spell.mana || a.abilityCds.has('hero:cast:'+id))) ||
        distance(a,target) > heroCastReach(spell.range,target,id) ||
        !this.combat.validTarget(a,id,spell,{action:'ability',ids:[a.id],target:target.id})) return
    this.combat.commitSpellCost(a,id,spell.mana,spell.record?.cooldownSec ?? spell.cooldown)
    const attackSpell = id === 'Afak'
      ? {...spell,power:Number(spell.record?.data.A) * ruleAbilityScale(true,w.rules)} : spell
    return {id,spell:attackSpell,orb,team:a.team,targetTeam:target.team}
  }

  impactStrike(a:Actor,target:Actor,strike:AutocastStrike) {
    if (a.team !== strike.team || target.team !== strike.targetTeam || !this.w.isEnemy(a.team,target.team)) return
    this.combat.applyAttackSpell(a,target,strike.id,strike.spell)
  }

  private begin(a:Actor,id:string,t:Talent,cmd:Command) {
    if (!this.combat.validTarget(a,id,t,cmd)) return
    if (!this.windups.begin(a,id,t,cmd,true)) this.combat.cast(a,id,t,cmd)
  }

  step() {
    const w = this.w
    // Stagger the scan, bounded to two decisions per second per active caster.
    for (const a of w.actors) {
      if ((w.tick + a.id) % (HZ / 2) || !isWc3Kind(a.kind) || !isCombatTeam(a.team) ||
          !isPresent(a) || a.paused || !a.ready || a.unsummoning || a.rootTicks || w.defeatedTeams.has(a.team) ||
          a.uncommandable || a.moving || a.shadowHold || (this.manualUntil.get(a.id) ?? 0) > w.tick ||
          a.order && !['hold','attack','advance'].includes(a.order.action)) continue
      this.manualUntil.delete(a.id)
      const id = this.active(a)
      const free = a.team === 0 ? w.cheats : undefined
      if (!id || attackSpells.has(id) || this.combat.stunned(a) || this.combat.channeling(a) ||
          this.combat.castBlock(a,id) || (!free?.freeCast && a.abilityCds.has('hero:cast:' + id))) continue
      const rank = a.hero ? this.combat.rank(a,id) : Number(unitAbilities(a.kind).includes(id))
      if (!rank || a.hero && a.spellTicks > 0) continue
      const t = this.combat.forCaster(a,id,rank)
      if (!t || (!free?.freeCast && a.energy < t.mana) || (t.requires && !free?.freeTech && !w.upgrades[a.team].has(t.requires))) continue
      if (id === 'Arai' || id === 'Avng' || id === 'AUcb' || id === 'Amel') {
        const body = this.combat.corpseTarget(a,id,t)
        if (body) this.begin(a,id,t,{ids:[a.id],action:'ability',x:body.x,y:body.y})
        continue
      }
      const target = id === 'Afzy' ? (a.focus ? a : undefined) : targetFor(w,a,id,t,this.combat)
      if (!target) continue
      this.begin(a,id,t,{ids:[a.id],action:'ability',target:target.id,x:target.x,y:target.y})
    }
  }

  stateHash(h:number) {
    for (const [id,end] of this.manualUntil) h = hashMix(hashMix(h,id),end)
    for (const [id,key] of this.selected) h = hashStr(hashMix(h,id),key)
    return h
  }
}
