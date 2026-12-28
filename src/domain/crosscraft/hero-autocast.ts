import {hashMix, hashStr} from '../../units/det-math.ts'
import type {HeroAction} from '../../units/sc-hero-catalog.ts'
import {isWc3Kind,WC3_ABILITIES,WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {D,HZ,isCombatTeam,type Command} from '../shared.ts'
import {unitAbilities,type Talent} from './abilities.ts'
import {matchesSpell} from './hero-targets.ts'
import type {CastWindups} from './hero-windup.ts'
import type {HeroCombat} from './hero-combat.ts'
import {isBiological,isPresent,isSummoned,type HeroHost} from './hero-state.ts'

// A caster can reserve mana for one chosen automatic spell. Re-evaluate only
// local, visible targets and leave movement, harvest, patrol and build orders intact.
const automatic = new Set(['Avng','Afzy','ACbb','ACsw','Apsh','Asps','Ahea','Ainf','Aslo','Ablo','Acrs','Afae','Afa2','Aweb','Aens','Aadm','Arpl','Arpm',
  'Ambt','Afak','Arai','Auhf','Arej','Anh1','Anh2','Amls','Asta','Aeye','Acyc','Advm','Apg2'])
const defaultFallback = new Set(['Arpl','Anh1','Anh2','Ambt'])
const allyHeal = new Set(['Ahea','Arej','Anh1','Anh2'])

function needed(a:Actor,b:Actor,id:string,w:HeroHost,combat:HeroCombat) {
  if (id === 'Aadm' || id === 'Asps' || id === 'Advm' || id === 'Apg2') {
    if (w.isAlly(a.team,b.team)) return combat.hasHarmful(b)
    return w.canTarget(a.team,b) && (combat.hasBeneficial(b) || (id !== 'Asps' && isSummoned(b)))
  }
  if (id === 'Arpl') return b.hp < b.maxHp - 5
  if (id === 'Arpm') return a !== b && b.energy < b.maxEnergy - 3
  if (id === 'Ambt') return isBiological(b) && (b.hp < b.maxHp - 9 || b.energy < b.maxEnergy - 9)
  if (allyHeal.has(id)) return isBiological(b) && b.hp < b.maxHp - 15
  if (id === 'Ablo' || id === 'Auhf' || id === 'Ainf') {
    return !b.stimTicks && (b.abilityCds.get('auto.buff:' + id) ?? 0) <= 0 &&
      D[b.kind].damage > 0 && (b.focus !== undefined || b.outOfCombatTicks < HZ * 3)
  }
  if (!w.canTarget(a.team,b)) return false
  if (id === 'Aweb' || id === 'Amls') return b.flying
  if (id === 'Afae' || id === 'Afa2') return b.armorDebuffTicks <= 0
  if (id === 'Acrs') return !combat.hasHarmful(b)
  if (id === 'Aslo' || id === 'Aens') return b.slowTicks <= 0
  return true
}

function targetFor(w:HeroHost,a:Actor,id:string,t:Talent,combat:HeroCombat) {
  if (id === 'Apsh') return a.outOfCombatTicks < HZ / 2 && !a.invulnerable ? a : undefined
  const both = t.aim === 'either' && id !== 'Auhf'
  const friendly = t.aim === 'ally' || id === 'Arpl' || id === 'Arpm' || id === 'Auhf'
  const radius = t.aim === 'self' ? t.radius : t.range
  let best: Actor | undefined
  let score = -Infinity
  for (const b of w.actors) {
    if (!isPresent(b) || !b.mobile || !b.ready || b.invulnerable || (!friendly && b.camp && b.camp.alertUntil < w.tick)) continue
    if (both ? !(w.isAlly(a.team,b.team) || w.isEnemy(a.team,b.team)) : friendly ? !w.isAlly(a.team,b.team) : !w.isEnemy(a.team,b.team)) continue
    if (!matchesSpell(a,b,t)) continue
    const distanceToCaster = distance(a,b)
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
    if (selected !== undefined) return selected
    if (!isWc3Kind(a.kind)) return
    const source = WC3_UNIT_SPECS[a.kind].autoCast
    if (!source) return unitAbilities(a.kind).find(id=>defaultFallback.has(id))
    // The table references the base ability code even for alternate forms.
    return unitAbilities(a.kind).find(id=>id===source || WC3_ABILITIES[id].code === source)
  }

  action(a:Actor,id:string,t:Talent): HeroAction | undefined {
    if (!automatic.has(id)) return
    const enabled = this.active(a) === id
    return {
      id:'hero:auto:' + id,
      name:(enabled ? '关闭自动 · ' : '自动 · ') + t.name,
      description:enabled ? '点击改为仅手动施放' : '启用后自动选择范围内的合适目标，替换此前的自动技能',
      targeting:'instant',cost:0,cd:0,
    }
  }

  toggle(a:Actor,id:string) {
    this.selected.set(a.id,this.active(a) === id ? '' : id)
  }

  reserveManual(a:Actor) {
    if (!a.hero && isWc3Kind(a.kind)) this.manualUntil.set(a.id,this.w.tick + Math.max(1,a.spellTicks))
  }

  onDeath(a:Actor) {
    this.selected.delete(a.id)
    this.manualUntil.delete(a.id)
  }

  committed(id:string,t:Talent,cmd:Command) {
    if (id==='Ainf' || id==='Auhf' || id==='Ablo') {
      this.w.find(cmd.target)?.abilityCds.set('auto.buff:'+id,t.seconds*HZ)
    }
  }

  private begin(a:Actor,id:string,t:Talent,cmd:Command) {
    if (!this.combat.validTarget(a,id,t,cmd)) return
    if (!this.windups.begin(a,id,t,cmd,true) && this.combat.cast(a,id,t,cmd)) this.committed(id,t,cmd)
  }

  step() {
    const w = this.w
    // Stagger the scan, bounded to two decisions per second per active caster.
    for (const a of w.actors) {
      if ((w.tick + a.id) % (HZ / 2) || !isWc3Kind(a.kind) || !isCombatTeam(a.team) || a.hero ||
          a.hidden || a.paused || !a.ready || a.garrisonId !== undefined || a.uncommandable || a.moving || a.shadowHold || (this.manualUntil.get(a.id) ?? 0) > w.tick ||
          a.order && !['hold','attack','advance'].includes(a.order.action)) continue
      this.manualUntil.delete(a.id)
      const id = this.active(a)
      if (!id || !unitAbilities(a.kind).includes(id) || this.combat.stunned(a) || this.combat.channeling(a) ||
          this.combat.castBlock(a,id) || a.abilityCds.has('hero:cast:' + id)) continue
      const t = this.combat.forCaster(a,id,1)
      if (!t || a.energy < t.mana || (t.requires && !w.upgrades[a.team].has(t.requires))) continue
      if (id === 'Arai' || id === 'Avng') {
        const body = this.combat.corpseTarget(a,t.range)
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
