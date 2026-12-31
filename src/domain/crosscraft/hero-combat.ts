import {detHypot,hashMix, hashStr} from '../../units/det-math.ts'
import {isSc2Kind} from '../../units/sc2-terran.ts'
import {isWc3Kind, WC3_UNIT_SPECS, WC3_ABILITIES} from '../../units/wc3-catalog.ts'
import {CampaignHeroes} from './sc-hero-runtime.ts'
import {campaignSpell,slotId,type CampaignSpell} from './sc-hero-skills.ts'
import {SC_HERO_SPECS,isScHeroKind} from '../../units/sc-hero-catalog.ts'
import type {HeroView} from '../../units/sc-hero-catalog.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {D, HZ, matchesAbilityProfile, stampedeAt, NEUTRAL_TEAM, isCombatTeam, type Command, type Kind, type Pos,
  CAST_EXTENTS, heroCastReach, wcBlinkMinimum, wcChannelReach, wcWaveProfile,
  WC_HERO_AURA_RADIUS, WC_HERO_AURAS, WC_POINT_WAVES, WC_WAVE_MIN_DISTANCE} from '../shared.ts'
import {deterministicUnitFloat} from '../sc2-data/state.ts'
import {TreeSpells} from './hero-trees.ts'
import {attackUpgrade, attackSpeedUpgrade, moveUpgrade, syncTraining} from './hero-upgrades.ts'
import {adjustVitals, durability, ruleAbilityScale, ruleArmorScale, ruleAttackSpeedScale, upgradeLevel} from './battle.ts'
import {talent, type Talent} from './abilities.ts'
import {unitAttackAura} from './unit-ranges.ts'
import {HeroSummons} from './hero-summons.ts'
import {Corpses} from './hero-corpses.ts'
import {recordImpact,spellImpact} from './combat-impact.ts'
import {SpellFlights} from './hero-flight.ts'
import {SpellWaves} from './impale.ts'
import {SpellChannels} from './hero-channels.ts'
import {Devour} from './hero-devour.ts'
import {abilityValue,lifeLost,matchesSpell,spellDuration,waveTargets} from './hero-targets.ts'
import {castFactionOrder} from './faction-orders.ts'
import {heroCue,heroStats,refreshHero, hasAbility, hasItem, isBiological, isMassive, isPresent, isSummoned, spawnPoint,
  squadTeleport, temporaryUnit, type HeroHost, type HeroState} from './hero-state.ts'

type Mark = 'stun' | 'sleep' | 'net' | 'resist' | 'curse' | 'immune' | 'silence' | 'armor' | 'boost' |
  'frost' | 'wind' | 'link' | 'rage' | 'defend' | 'conceal' | 'haste' | 'weaken' | 'slowAttack' | 'windSpeed' | 'banish' | 'club' | 'miss' | 'root' | 'armorBreak' | 'fury' | 'immolation' | 'possession' | 'rageSpeed' | 'manaFlare' | 'cyclone' | 'blood' | 'hex' | 'shield' | 'antiMagic' | 'polymorph' | 'avatar' | 'spin' | 'manaShield' | 'robot' | 'alcohol' | 'innerFire'
const visualMarks = new Set<Mark>([
  'stun','sleep','immune','armor','frost','conceal','haste','weaken','banish',
  'miss','armorBreak','cyclone','blood','hex','shield','boost','link',
])
type Status = {until: number, power: number, net?:HeroView['netted']}
type Field = {id:string, source:Actor, center:Pos, spell:Talent, pulse:number, end:number, follows?:Actor,period?:number}
type ActiveField = Field & {team:number,targetTeam?:number}
type Aura = {wcRecipient?:boolean,armor:number,attack:number,rate:number,leech:number,reflect:number,speed:number,hp:number,energy:number}

const FIXED_WC_UNIT_POWER = new Set([
  'hit','stun','slow','burn','heal','renew','shield','dispel','suicide','field','consume','coil','holy','chain','drain','frost','jump',
])
const forms = {
  Abu2: ['wc3_ucs2','wc3_ucsB'], Abu3: ['wc3_ucs3','wc3_ucsC'],
  Abur: ['wc3_ucry','wc3_ucrm'], Astn: ['wc3_ugar','wc3_ugrm'],
  Abrf: ['wc3_edoc','wc3_edcm'], Arav: ['wc3_edot','wc3_edtm'], Acpf: ['wc3_ospw','wc3_ospm'],
} as const
const attackValues: Record<string,number> = {rat3:3,rat6:4,rat9:8,ratc:12,ratf:15,
  ofr2:5,ocor:5,oli2:5,oven:5,cnob:2,ckng:5}
const defenseValues: Record<string,number> = {rde0:1,rde1:2,rde2:3,rde3:4,rde4:5,belv:2,rag1:1,ckng:2}
const auraKeys = [...WC_HERO_AURAS,'nurture','insight','refraction','thermal']
// Phoenix Fire has a separate targeting range and homing projectile.
// Keep the mixed-match damage budget of 10 per second on one target.
const phoenixRow=WC3_ABILITIES.Apxf.levelStats[0]
const phoenixPeriod=Math.max(1,Math.round(phoenixRow.cooldownSec*HZ))
const phoenixFire:Talent={
  name:WC3_ABILITIES.Apxf.name,description:'',aim:'passive',effect:'hit',record:phoenixRow,
  mana:0,cooldown:phoenixRow.cooldownSec,seconds:0,power:10*phoenixPeriod/HZ,
  range:phoenixRow.area*.375,radius:0,
}
function ordinaryTarget(a: Actor) {
  return !a.hero && !a.camp && !isMassive(a) && !a.harvester && !a.cargoIds.length &&
    !a.interceptorIds.length && !a.morphTarget && !a.factory && !D[a.kind].building && a.ready
}

function heal(a: Actor, amount: number) {
  if (amount > 0 && isPresent(a)) a.hp = Math.min(a.maxHp,a.hp + amount)
}

/** Target checks, spell timers and combat hooks share the same tick clock as regular weapons. */
export class HeroCombat {
  readonly campaign:CampaignHeroes
  private readonly w: HeroHost
  private readonly states: Map<number, HeroState>
  private readonly trees: TreeSpells
  private readonly flights = new SpellFlights()
  private readonly waves = new SpellWaves()
  private readonly infernals:{source:Actor,team:number,at:Pos,spell:Talent,due:number}[]=[]
  private readonly channels: SpellChannels
  private readonly devour: Devour
  private readonly effects = new Map<number,Map<Mark,Status>>()
  private readonly attackers = new Map<number,{team:number,until:number}>()
  private readonly auras = new Map<number,Aura>()
  private readonly corpses: Corpses
  private readonly summons:HeroSummons
  private readonly echoes = new Map<number,number>()
  private readonly faerieFire = new Map<number,number>()
  private readonly toggledFire = new Map<number,{caster:Actor,spell:Talent,next:number}>()
  private readonly fields: ActiveField[] = []
  private nextLink = 1
  private readonly deathSpawn = new Map<number, {kind:Kind,team:number,until:number,lifetime:number}>()
  private readonly ignited = new Map<number,{source:Actor,stacks:number,spell:Talent,until:number}>()

  constructor(w: HeroHost,states: Map<number, HeroState>) {
    this.w = w
    this.trees = new TreeSpells(w)
    this.corpses = new Corpses(w)
    this.summons = new HeroSummons(w,(source,target,amount,id)=>this.damage(source,target,amount,id,true))
    this.channels = new SpellChannels(w)
    this.devour = new Devour(w)
    this.states = states
    this.campaign=new CampaignHeroes(w,states,{
      channels:this.channels,magic:u=>this.magicAllowed(u),damage:(a,b,n,id)=>this.damage(a,b,n,id),
      stun:(u,time)=>this.disable(u,'stun',time),heal,immune:(u,d)=>this.immunity(u,d),
      blocked:u=>this.stunned(u)||this.silenced(u),shield:(u,n,d)=>this.protect(u,n,d),
      cleanse:u=>this.clearOwnershipEffects(u),
      slow:(u,s,m,r)=>{
        this.mark(u,'weaken',s,1-m)
        if(r)this.mark(u,'slowAttack',s,r)
        u.speedBonus=this.movementRate(u)
      },
    })
  }

  rank(a: Actor,id: string) { return this.states.get(a.id)?.ranks.get(id) ?? 0 }
  private status(a: Actor,id: Mark) { return this.effects.get(a.id)?.get(id)?.power ?? 0 }
  private mark(a: Actor,id: Mark,seconds: number,power = 1) {
    const states = this.effects.get(a.id) ?? new Map<Mark,Status>()
    const until = this.w.tick + Math.ceil(seconds * HZ)
    states.set(id,{until:Math.max(until,states.get(id)?.until ?? 0),power})
    this.effects.set(a.id,states)
  }

  destroyTrees(at:Pos,radius:number) { this.trees.destroyArea(at,radius) }
  baseForm(kind:Kind):Kind {
    if (kind === 'wc3_Edmm') return 'wc3_Edem'
    if (kind === 'wc3_Nrob') return 'wc3_Ntin'
    return kind
  }
  visibleForm(a:Actor):Partial<HeroView> | undefined {
    if (this.status(a,'polymorph')) {
      const hex = this.status(a,'polymorph') === 1
      return {polymorph:a.flying ? (hex ? 'wc3_nalb' : 'wc3_nshf') : hex ? 'wc3_npig' : 'wc3_nshe'}
    }
    const active:Partial<HeroView> = {}
    this.campaign.view(a,active)
    if (this.auras.get(a.id)?.wcRecipient) active.auraRecipient=true
    const states=this.effects.get(a.id)
    if(states)for(const key of states.keys()){
      if(visualMarks.has(key))(active.effectMarks??=[]).push(key)
    }
    const net=this.effects.get(a.id)?.get('net')?.net
    if (net) active.netted=net
    if (this.status(a,'rageSpeed')) active.chemicalRage=true
    if (this.status(a,'defend')) active.defending=true
    if (this.status(a,'avatar')) active.avatar=true
    if (this.status(a,'spin')) active.spinning=true
    if (this.wieldingTree(a)) active.wieldingTree=true
    if (this.status(a,'immolation')) active.immolation=true
    if (this.status(a,'manaShield')) active.manaShield=true
    const state=this.states.get(a.id)
    if (state && isWc3Kind(a.kind)) {
      const auraIds=auraKeys.filter(key=>state.ranks.has(key))
      if (state.ranks.has('AUts')) active.spikedCarapace=true
      if (auraIds.length) active.auraIds=auraIds
    } else if (!a.scIllusion) {
      const id=unitAttackAura(a.kind)
      if (id) active.auraIds=[id]
      else if (a.kind==='wc3_uabo' && this.w.upgrades[a.team]?.has('Rupc')) active.auraIds=['Aap1']
    }
    if(a.ready && !a.scIllusion && isWc3Kind(a.kind)){
      const tech=this.w.upgrades[a.team]
      if(hasAbility(a,'ANth'))(active.auraIds??=[]).push('ANth')
      if(hasAbility(a,'Asp1'))(active.auraIds??=[]).push('Asp1')
      if(hasAbility(a,'Asph'))(active.auraIds??=[]).push('Asph')
      if(a.morphTarget && hasAbility(a,'Atol'))(active.auraIds??=[]).push('Atol')
      if(hasAbility(a,'Apig'))(active.auraIds??=[]).push('Apig')
      if(tech?.has('Rhse') && hasAbility(a,'Adts'))(active.auraIds??=[]).push('Adts')
      if(tech?.has('Rosp') && hasAbility(a,'Aspi'))(active.auraIds??=[]).push('Aspi')
      if(tech?.has('Rorb') && hasAbility(a,'Arbr'))(active.auraIds??=[]).push('Arbr')
    }
    if (Object.keys(active).length) return active
  }
  wieldingTree(a:Actor) { return !!this.status(a,'club') }

  actorAdded(a: Actor) {
    this.corpses.actorAdded(a)
    if (a.kind === 'wc3_otot' || a.kind === 'wc3_oeye') a.cloaked = true
  }

  forCaster(a:Actor,id:string,rank:number):Talent|undefined {
    const sc=campaignSpell(id,rank)
    if(sc)return this.campaign.action(a,id,sc)
    let t = talent(id,rank)
    if (!t) return
    if (this.w.rules === 'starcraft' && isWc3Kind(a.kind) && !a.hero && id !== 'AUdd' && t.power > 0 && FIXED_WC_UNIT_POWER.has(t.effect)) {
      t = {...t, power: Math.max(1, Number((t.power * ruleAbilityScale(true, this.w.rules)).toFixed(2)))}
    }
    if (id === 'Amil' && a.kind === 'wc3_hmil') return {...t,name:'返回工作',description:'返回主基地解除武装，继续工作'}
    if (id === 'Amed' || id === 'Amel') {
      const count = this.corpses.stored(a)
      return {...t,name:t.name + ' ' + count + '/8'}
    }
    if ((id==='ANcs' || id==='ANsy') && this.rank(a,'ANeg')) {
      // Engineering changes the ability row, not the learned slot or rank.
      const prefix=id==='ANcs' ? 'ANc' : 'ANs'
      const row = WC3_ABILITIES[prefix + this.rank(a,'ANeg')].levelStats[rank-1]
      return {...t,record:row,range:row.castRange*.375,radius:row.area*.375}
    }
    if (id === 'ANrg' && a.kind === 'wc3_Nrob') return {...t,mana:0,name:'解除机械地精',description:'恢复普通形态'}
    if (id === 'AEim' && this.status(a,'immolation') || id === 'Adef' && this.status(a,'defend') ||
        id === 'ANms' && this.status(a,'manaShield')) {
      return {...t,mana:0,name:'关闭' + t.name}
    }
    return t
  }

  interrupt(a:Actor) { this.channels.end(a,false) }
  channeling(a:Actor) { return this.channels.has(a) }
  disarmed(a:Actor) {
    return this.campaign.disarmed(a) || this.stunned(a) || this.channeling(a) || !!this.status(a,'banish')
  }

  attackRate(a:Actor) {
    let rate = 1 + attackSpeedUpgrade(a,this.w.upgrades[a.team]) + this.campaign.rate(a,this.auras.get(a.id)?.rate ?? 0)
    const h = this.states.get(a.id)
    if (h) {
      const attrs = heroStats(a.kind)
      if (attrs) rate += .02 * (attrs.agi + h.bonuses.agi)
    }
    if (hasItem(h,'gcel')) rate += .15
    rate += this.status(a,'haste') - this.status(a,'slowAttack')
    const base = Math.max(.2,rate) / (a.stimTicks && this.status(a,'haste') ? 1.5 : 1)
    if(a.scForm==='brutalisk'||a.scForm==='leviathan')return Math.max(.2,base)
    return Math.max(.2, base * ruleAttackSpeedScale(a.kind, this.w.rules, a.hero))
  }

  private movementRate(a:Actor) {
    const aura = this.auras.get(a.id)
    const speed = this.campaign.move(a,aura?.speed ?? 0) + abilityValue('ANeg',this.rank(a,'ANeg'),'A') + (hasItem(this.states.get(a.id),'bspd') ? .16 : 0)
    const boost = this.status(a,'rageSpeed') + this.status(a,'windSpeed') + (this.status(a,'boost') && !this.status(a,'haste') ? .15 : 0)
    const move = this.status(a,'weaken') || 1
    const legacy = (a.stimTicks && this.status(a,'haste') ? 1.5 : 1) * (a.slowTicks > 0 && move !== 1 ? .5 : 1)
    const defend = this.status(a,'defend') ? .7 : 1
    const rate = Math.max(.1,1 + speed + boost + moveUpgrade(a,this.w.upgrades[a.team]))
    return this.status(a,'root') ? 0 : rate * defend * move / legacy * this.campaign.speed(a)
  }

  silenced(a: Actor) { return !!this.status(a,'silence') || this.deathSpawn.get(a.id)?.kind === 'wc3_nba2' }
  stunned(a: Actor) { return !!(this.status(a,'possession') || this.status(a,'stun') || this.status(a,'sleep') || this.status(a,'cyclone')) }
  castBlock(a: Actor,id: string) {
    const reason=this.campaign.blocked(a,id)
    if(reason)return reason
    if (this.silenced(a)) return '被沉默'
    if (a.harvester?.inEntangledMine) return '小精灵正在矿内采集'
    if (id === 'Aeat' && !a.uprooted) return '需先拔根'
    if (id === 'Aeat' && a.eatTreeTicks > 0) return '正在消化树木'
    if (id === 'Adev' && this.devour.active(a)) return '正在消化'
    if (id === 'Ambt' && a.energy < 1) return '月井能量不足'
    if (id === 'Ashm' && this.w.rules === 'warcraft' && !this.w.isNight()) return '夜间可用'
    if (id === 'Amed' && !this.corpses.stored(a)) return '没有可用尸体'
    if (id === 'Amel' && this.corpses.stored(a) >= 8) return '尸体已装满'
  }

  // Dedicated building shutdown effects suppress active defenses. They never
  // freeze construction or civilian production and have a recovery interval.
  private suppressDefense(a:Actor,seconds:number) {
    if (!a.ready || this.status(a,'resist') || (!D[a.kind].damage && !a.cargoIds.length)) return
    const duration = Math.min(4,seconds)
    this.mark(a,'stun',duration)
    this.mark(a,'resist',duration + 2)
    a.cooldown = a.cooldownAir = Math.ceil(duration * HZ)
    return duration
  }

  private disable(a: Actor,id: 'stun' | 'sleep' | 'net' | 'silence',seconds: number) {
    if (this.status(a,'resist') || !isPresent(a)) return 0
    if (D[a.kind].building || isMassive(a) || hasAbility(a,'ACsk') || hasAbility(a,'ACrk') ||
        (hasAbility(a,'Arsk') && this.w.upgrades[a.team].has('Rers'))) {
      a.slowTicks = Math.max(a.slowTicks,Math.round(Math.min(4,seconds * .5) * HZ))
      return 0
    }
    const duration = a.hero ? Math.min(6,seconds) : seconds
    this.mark(a,id,duration)
    if (id === 'net') {
      this.mark(a,'root',duration)
      a.speedBonus = 0
    } else this.interrupt(a)
    this.mark(a,'resist',duration + 1)
    if (id === 'net' && a.flying) {
      a.flying = false
      this.w.nav.constrain(a, D[a.kind].r)
    }
    if (id !== 'silence') a.moving = false
    if (id !== 'net') {
      a.castAbility = undefined
      a.castTicks = 0
    }
    return duration
  }

  protect(a: Actor, amount: number, duration: number) {
    this.mark(a,'shield',duration)
    a.barrierTicks = Math.max(a.barrierTicks,duration * HZ)
    a.barrierHp = Math.max(a.barrierHp,amount)
  }

  antiMagic(a: Actor, seconds: number) {
    this.mark(a,'antiMagic',seconds)
  }

  immunity(a: Actor, seconds: number) {
    if (a.invulnerable && !this.status(a,'immune') && !this.status(a,'cyclone')) return
    this.mark(a,'immune',seconds)
    a.invulnerable = true
  }

  attackBonus(a: Actor): number {
    const h = this.states.get(a.id)
    let bonus = (this.wieldingTree(a) ? 1 : 0) + this.status(a,'boost') + this.status(a,'rage') + (this.auras.get(a.id)?.attack ?? 0)
    bonus -= D[a.kind].damage * this.status(a,'curse')
    if (h) {
      const primary = heroStats(a.kind)?.primary
      bonus += primary ? (primary === 'STR' ? h.bonuses.str : primary === 'AGI' ? h.bonuses.agi : h.bonuses.int) :
        (h.level - 1) * 3 + h.agility
      bonus += this.rank(a,'barbs') * 4 + abilityValue('ANeg',this.rank(a,'ANeg'),'B')
      for (const {id} of h.items) {
        if (!primary || (id !== 'cnob' && id !== 'ckng')) bonus += attackValues[id] ?? 0
      }
    }
    if (this.echoes.has(a.id)) bonus -= D[a.kind].damage * .8
    return bonus + attackUpgrade(a,this.w.upgrades[a.team])
  }

  hasWcArmorDebuff(a: Actor): boolean {
    return this.faerieFire.has(a.id) || this.status(a,'armorBreak') !== 0
  }

  armorBonus(a: Actor): number {
    const h = this.states.get(a.id)
    const buffScale = this.w.rules === 'starcraft' ? .4 : 1
    let bonus = (this.status(a,'armor') + (this.auras.get(a.id)?.armor ?? 0)) * buffScale
    if (this.status(a,'rage')) bonus += 5 * buffScale
    if (h) {
      const wc = Boolean(heroStats(a.kind))
      bonus += wc ? .3 * h.bonuses.agi : Math.floor(((h.level - 1) * 2 + h.agility) / 3)
      bonus += this.rank(a,'hull') * 2 + abilityValue('AUts',this.rank(a,'AUts'),'C')
      for (const {id} of h.items) {
        if (!wc || id.startsWith('rde')) bonus += defenseValues[id] ?? 0
      }
    }
    if(a.scForm==='odin')bonus+=campaignSpell('scx_bastion_r')!.power
    return bonus + (this.status(a,'robot') + this.status(a,'manaFlare') - this.status(a,'armorBreak')) * buffScale
  }

  absorbSpell(target:Actor,damage:number):number {
    const efficiency = this.status(target,'manaShield')
    if (efficiency && target.energy > 0) {
      const absorbed = Math.min(damage,target.energy * efficiency)
      target.energy = Math.max(0,target.energy - absorbed / efficiency)
      damage -= absorbed
      if (!target.energy) this.effects.get(target.id)?.delete('manaShield')
    }
    const shell = this.effects.get(target.id)?.get('hex')
    if (!shell) return damage
    const absorbed = Math.min(damage,shell.power)
    shell.power -= absorbed
    if (shell.power <= 0) this.effects.get(target.id)?.delete('hex')
    return damage - absorbed
  }

  creditHit(source: Actor,target: Actor) {
    if (this.w.isEnemy(source.team,target.team)) {
      this.attackers.set(target.id,{team:source.team,until:this.w.tick + 10 * HZ})
    }
    this.effects.get(target.id)?.delete('sleep')
  }

  private consume(source:Actor,target:Actor,death:'remove'|'eat'|'blast') {
    const before = target.damage
    const cause = death === 'blast' ? 'explosive' : 'impact'
    target.noKillCredit = true
    target.accumulateDamage(target.hp + target.shields + target.barrierHp,cause,death)
    recordImpact(this.w,source,target,before,cause,death,undefined,false)
  }

  private damage(source: Actor, target: Actor, amount: number, id = '', fire = false) {
    if (amount <= 0 || !isPresent(target) || target.invulnerable) return
    if (this.status(target,'antiMagic')) return
    amount = this.absorbSpell(target,amount)
    if (amount <= 0) return
    if (hasItem(this.states.get(target.id),'brac')) amount *= .67
    if (hasAbility(target,'Aegr')) amount *= .8
    if (this.ethereal(target)) amount *= 1.66
    if (spellImpact(this.w,source,target,amount,id,fire)) this.creditHit(source,target)
  }

  private drain(a:Actor,b:Actor,power:number,id:string,ratio=1):number {
    const before = b.damage
    this.damage(a,b,power,id)
    const taken = lifeLost(b,before)
    heal(a,taken * ratio)
    return taken
  }

  onHit(a: Actor,victim: Actor,damage: number,attackType?:string,melee = D[a.kind].range < 90) {
    if (!this.w.rules || damage <= 0) return
    const tick = this.w.tick
    const before = Math.max(0,victim.damage-damage)
    const type = attackType ?? (D[a.kind].range < 85 ? 'normal' : 'pierce')
    if (type !== 'magic' && this.ethereal(victim)) {
      victim.damage = Math.max(0,victim.damage-damage)
      return
    }
    if (this.status(a,'miss') && deterministicUnitFloat(tick,a.id,victim.id) < this.status(a,'miss')) {
      victim.damage = Math.max(0,victim.damage-damage)
      return
    }
    if (type === 'pierce' && this.status(victim,'defend')) {
      if (this.w.rules === 'starcraft') {
        victim.damage = Math.max(0,victim.damage - damage * .3)
        return
      }
      const reflect = deterministicUnitFloat(tick,victim.id,a.id) < .3
      victim.damage = Math.max(0,victim.damage-damage*(reflect ? 1 : .65))
      if (reflect) this.damage(victim,a,damage)
      return
    }
    const dodge = abilityValue('AEev',this.rank(victim,'AEev'),'A') + abilityValue('ANdb',this.rank(victim,'ANdb'),'D') +
      (hasItem(this.states.get(victim.id),'evtl') ? .15 : 0)
    if (dodge && deterministicUnitFloat(tick,victim.id,a.id) < dodge) {
      this.w.emitSpell(victim,this.rank(victim,'ANdb')?'ANdb':'AEev',victim,.45,0,victim,'hit')
      victim.damage = Math.max(0,victim.damage - damage)
      return
    }
    if (type === 'magic' || isSummoned(a) || this.status(victim,'manaShield')) {
      const remaining = this.absorbSpell(victim,damage)
      victim.damage = Math.max(0,victim.damage - (damage-remaining))
      damage = remaining
      if (!damage) return
    }
    const club = this.effects.get(a.id)?.get('club')
    if (club && --club.power <= 0) this.effects.get(a.id)?.delete('club')
    this.summons.lavaStrike(a)
    if (a.hero) this.campaign.onStrike(a,victim)
    let landed = damage
    this.attackers.set(victim.id,{team:a.team,until:tick + 10 * HZ})
    this.effects.get(victim.id)?.delete('sleep')
    if (this.status(a,'wind')) this.damage(a,victim,this.status(a,'wind'))
    if (this.status(a,'wind') || this.status(a,'conceal')) {
      this.effects.get(a.id)?.delete('windSpeed')
      a.fieldCloakTicks = 0
      this.effects.get(a.id)?.delete('wind')
      this.effects.get(a.id)?.delete('conceal')
    }
    const group = this.status(victim,'link')
    if (group) {
      const others = this.w.actors.filter(b=>b !== victim && isPresent(b) && !b.invulnerable &&
        this.status(b,'link') === group && this.w.isAlly(victim.team,b.team))
      if (others.length) {
        const share = damage * .5 / others.length
        victim.damage = Math.max(before,victim.damage - damage * .5)
        landed *= .5
        for (const other of others) this.damage(a,other,share)
      }
    }
    if (this.status(victim,'fury')) this.damage(a,victim,damage * this.status(victim,'fury'))
    if (melee) {
      const shell=hasAbility(victim,'ANth')
      const reflect = (shell ? abilityValue('ANth',1,'A') : abilityValue('AUts',this.rank(victim,'AUts'),'A')) + this.rank(victim,'riposte') * .15 +
        (this.auras.get(victim.id)?.reflect ?? 0)
      if (reflect) {
        this.damage(victim,a,damage * reflect)
        this.w.emitSpell(victim,shell?'ANth':this.rank(victim,'AUts')?'AUts':'AEah',a,.35,0,a,'hit')
      }
      const leech = this.auras.get(a.id)?.leech
      const taken = leech && lifeLost(victim,before,before+landed)
      if (leech && taken && !D[victim.kind].building && a.hp<a.maxHp && isPresent(a)) {
        heal(a,taken*leech)
        this.w.emitSpell(a,'AUav',a,.4,0,a,'hit',victim)
      }
      if (this.status(victim,'frost')) {
        const length = this.status(victim,'frost')
        a.slowTicks = length * HZ
        this.mark(a,'slowAttack',length,.25)
        heroCue(this.w,victim,'AUfu',a,'recipient',.7)
      }
    }
    const upgrades = this.w.upgrades[a.team]
    const defense = this.w.upgrades[victim.team]
    if (melee && hasAbility(victim,'Aspi') && defense.has('Rosp')) {
      const flatSpike = 5 * ruleAbilityScale(true, this.w.rules)
      const before=a.damage
      this.damage(victim,a,flatSpike + damage * (upgradeLevel(defense,'Rosp') > 1 ? .5 : .2))
      if(a.damage>before)this.w.emitSpell(victim,'Aspi',a,.38,0,a,'hit',a)
    }
    if (hasAbility(a,'Asal') && upgrades.has('Ropg') && D[victim.kind].building) {
      const share = Math.min(1,damage / victim.maxHp) * .5
      const gold=Math.floor(D[victim.kind].cost * share)
      const lumber=Math.floor((D[victim.kind].gas ?? 0) * share)
      this.w.money[a.team] += gold
      this.w.gas[a.team] += lumber
      if(gold||lumber)this.w.emitSpell(a,'Asal',victim,.4,0,victim,'hit',victim)
    }
    if (D[victim.kind].building) {
      if (a.kind === 'wc3_Nrob') {
        const engineering = this.rank(a,'ANeg')
        const multiplier = abilityValue(engineering ? 'ANd'+engineering : 'ANde',1,'B')
        this.damage(a,victim,Math.max(0,damage * (multiplier-1)))
      }
      if (hasAbility(a,'Afrz') && upgrades.has('Rufb')){
        const seconds=this.suppressDefense(victim,4)
        if(seconds)this.w.emitSpell(a,'Afrz',victim,seconds,D[victim.kind].r,victim,'hit',victim)
      }
      if (hasAbility(a,'Aliq') && upgrades.has('Rolf')) this.suppressDefense(victim,2)
    }
    if (hasAbility(a,'Ahsb') && isWc3Kind(victim.kind) && WC3_UNIT_SPECS[victim.kind].armorType === 'medium') {
      this.damage(a,victim,damage * .1)
      heroCue(this.w,a,'Ahsb',a,'recipient',.5)
    }
    const bash = this.rank(a,'AHbh') || (hasAbility(a,'ACbh') || hasAbility(a,'ANbh') ? 1 : 0)
    const critical = this.rank(a,'AOcr') + this.rank(a,'ANdb') + (hasAbility(a,'ACct') ? 1 : 0)
    const roll = deterministicUnitFloat(tick,a.id,victim.id)
    if (bash && roll < abilityValue('AHbh',bash,'A') / 100 && !D[victim.kind].building) {
      this.damage(a,victim,abilityValue('AHbh',bash,'C'))
      const level = WC3_ABILITIES.AHbh.levelStats[bash-1]
      const stun=this.disable(victim,'stun',victim.hero ? level.heroDurationSec : level.durationSec)
      const skill=this.rank(a,'AHbh')?'AHbh':hasAbility(a,'ACbh')?'ACbh':'ANbh'
      this.w.emitSpell(a,skill,victim,stun,0,victim,'hit')
    }
    if (critical) {
      const skill = this.rank(a,'ANdb') ? 'ANdb' : 'AOcr'
      if (roll < abilityValue(skill,critical,'A') / 100) {
        this.damage(a,victim,damage * (abilityValue(skill,critical,'B')-1),skill)
        this.w.emitSpell(a,skill,victim,0,0,victim,'hit')
      }
    }
    const splash = this.rank(a,'crush') + this.rank(a,'ANca')
    if (splash) {
      const radius=this.rank(a,'ANca')?WC3_ABILITIES.ANca.levelStats[0].area*.375:90
      if (this.rank(a,'ANca')) this.w.emitSpell(a,'ANca',victim,.32,radius,victim,'hit')
      for (const other of this.w.actors) {
        if (other !== victim && isPresent(other) && this.w.isEnemy(a.team,other.team) &&
            other.flying === victim.flying && distance(other,victim) < radius) {
          this.damage(a,other,damage * (this.rank(a,'crush') ? .28 * splash : abilityValue('ANca',splash,'A')),this.rank(a,'crush') ? 'crush':'ANca')
        }
      }
    }
    const hero = this.states.get(a.id)
    if (this.rank(a,'barbs') || hasAbility(a,'Afrc') || hasAbility(a,'Afra') || hasAbility(a,'Afr2') ||
        hasItem(hero,'oli2')) victim.slowTicks = Math.max(victim.slowTicks,2 * HZ)
    const frost=hasAbility(a,'Afrc')?'Afrc':hasAbility(a,'Afra')?'Afra':hasAbility(a,'Afr2')?'Afr2':undefined
    if(frost)heroCue(this.w,a,frost,victim,'recipient',.7)
    if (hasItem(hero,'ocor')) victim.armorDebuffTicks = Math.max(victim.armorDebuffTicks,5 * HZ)
    if (hasAbility(a,'Aspo') && isBiological(victim)) {
      const seconds = victim.hero ? 1 : 5
      victim.slowTicks = Math.max(victim.slowTicks,seconds * HZ)
      this.mark(victim,'slowAttack',seconds,.25)
    }
    if (hasItem(hero,'oven')) {
      this.damage(a,victim,6)
    }
    if (hasAbility(a,'Afbk') || hasAbility(a,'Afbt')) {
      const data = WC3_ABILITIES[hasAbility(a,'Afbt') ? 'Afbt' : 'Afbk'].levelStats[0].data
      const burn = Math.min(victim.energy,Number(victim.hero ? data.C : data.A))
      victim.energy -= burn
      if(burn>0)this.w.emitSpell(a,hasAbility(a,'Afbt')?'Afbt':'Afbk',victim,.33,0,victim,'hit',victim)
      this.damage(a,victim,burn + (isSummoned(victim) ? Number(data.B) : 0))
    }
  }

  onDeath(a: Actor): number | undefined {
    this.interrupt(a)
    this.toggledFire.delete(a.id)
    if(this.echoes.has(a.id)) heroCue(this.w,a,'AOmi',a,'expire',.7)
    this.echoes.delete(a.id)
    this.faerieFire.delete(a.id)
    this.devour.release(a)
    const source = this.attackers.get(a.id)
    this.attackers.delete(a.id)
    this.effects.delete(a.id)
    this.auras.delete(a.id)
    const spawn = this.deathSpawn.get(a.id)
    this.campaign.onDeath(a,a.lastHitTick===this.w.tick?a.lastHitTeam:source&&source.until>=this.w.tick?source.team:undefined)
    const killed = !a.noKillCredit && !['remove','salvage','timeout'].includes(a.fatalDeathType)
    const died = killed && a.fatalDeathType !== 'eat'
    if (died && spawn && spawn.until >= this.w.tick && this.w.isEnemy(spawn.team,a.team)) {
      const servant=temporaryUnit(this.w,spawn.kind,spawn.team,a,spawn.lifetime)
      if (servant && spawn.kind==='wc3_'+WC3_ABILITIES.ANdo.levelStats[0].unitId)
        heroCue(this.w,servant,'ANdo',servant,'expire',1.4)
    }
    const ignition = this.ignited.get(a.id)
    if (died && ignition && ignition.until>=this.w.tick && this.w.isEnemy(ignition.source.team,a.team)) {
      const data = ignition.spell.record!.data
      const radius = Number(data.E)*.375
      for (const enemy of this.enemies(ignition.source,a,radius)) {
        this.damage(ignition.source,enemy,Number(distance(enemy,a)<=Number(data.C)*.375 ? data.B : data.D),'ANia')
      }
      this.w.emitSpell(ignition.source,'ANia',a,.3,radius,a,'hit')
    }
    this.ignited.delete(a.id)
    this.deathSpawn.delete(a.id)
    if (died && a.kind === 'wc3_hphx' && a.timedLifeTicks > HZ * 10) {
      const egg = temporaryUnit(this.w,'wc3_hpxe',a.team,a,a.timedLifeTicks / HZ)
      if (egg) egg.abilityCds.set('phoenix_hatch',7 * HZ)
    }
    this.summons.onDeath(a)
    this.corpses.onDeath(a)
    if (!killed) return
    if (a.lastHitTick === this.w.tick && a.lastHitTeam !== undefined) return a.lastHitTeam
    return source && source.until >= this.w.tick ? source.team : undefined
  }

  raiseSkeletons(a:Actor,p:Pos) { return this.corpses.raiseSkeletons(a,p) }

  corpsesFor(team:number) { return this.corpses.snapshot(team) }

  corpseTarget(a:Actor,id:string,t:Talent) {
    if (id === 'AUcb' && this.corpses.beetleCapacity(a,t) <= 0) return
    if (id === 'Avng' && !this.corpses.hasVengeanceSlot(a,t)) return
    return this.corpses.nearest(a,a,id === 'Amel' ? t.radius : t.range)
  }

  private morph(a: Actor,kind: Kind) {
    a.finish(true)
    a.morphKind(kind)
    adjustVitals(a,this.w.rules)
    syncTraining(this.w,a)
    this.w.updateSight(a)
  }

  private form(a: Actor,id: string,seconds: number): boolean {
    if (id === 'Aave') {
      if (a.kind !== 'wc3_uobs' || a.timedLifeMax) return false
      const {pop,cap} = this.w.population(a.team)
      if (pop + D.wc3_ubsp.pop - D[a.kind].pop > cap || this.w.money[a.team] < 100 || this.w.gas[a.team] < 50) return false
      this.w.money[a.team] -= 100
      this.w.gas[a.team] -= 50
      this.morph(a,'wc3_ubsp')
      a.maxEnergy = WC3_UNIT_SPECS.wc3_ubsp.energyMax
      a.energy = 0
      return true
    }
    if (!Object.hasOwn(forms,id)) return false
    const pair = forms[id as keyof typeof forms]
    this.morph(a,a.kind === pair[0] ? pair[1] : pair[0])
    if (id === 'Abur' || id === 'Abu2' || id === 'Abu3') a.burrowed = a.kind === pair[1]
    if (!a.flying) this.w.nav.constrain(a,D[a.kind].r)
    return true
  }

  private dispel(a: Actor, b: Actor, power: number, steal = false) {
    const marks = this.effects.get(b.id)
    const friendly = this.w.isAlly(a.team,b.team)
    this.channels.endOnTarget(b,friendly ? 'harmful' : 'beneficial')
    this.campaign.dispel(b,friendly)
    if (friendly) {
      const resist = marks?.get('resist')
      if (resist && (marks?.has('stun') || marks?.has('net') || marks?.has('sleep') || marks?.has('silence'))) {
        // Keep the short post-control grace period, not the remaining
        // lifetime of the removed debuff (Polymorph can last a minute).
        resist.until = Math.min(resist.until,this.w.tick+HZ)
      }
      const enemy = steal ? this.enemies(a,b,CAST_EXTENTS.Asps.transfer).find(other=>other.mobile) : undefined
      for (const key of ['stun','sleep','silence','curse','miss','slowAttack','weaken','banish','root','armorBreak','polymorph','alcohol'] as const) {
        const debuff = marks?.get(key)
        if (debuff && enemy) {
          const left = (debuff.until-this.w.tick)/HZ
          if (key==='stun' || key==='sleep' || key==='silence') this.disable(enemy,key,left)
          else if (key!=='polymorph' || this.status(enemy,'stun')) this.mark(enemy,key,left,debuff.power)
        }
        marks?.delete(key)
      }
      if (marks?.delete('net')) this.restorePlane(b)
      if (marks?.delete('cyclone')) {
        this.restorePlane(b)
        b.invulnerable = marks.has('immune')
      }
      b.armorDebuffTicks = 0
      b.antiArmorUntil = 0
      b.fungalUntil = 0
      b.empRevealTicks = 0
      this.faerieFire.delete(b.id)
      if (this.deathSpawn.get(b.id)?.kind !== 'wc3_nba2') this.deathSpawn.delete(b.id)
      if (enemy && b.slowTicks) enemy.slowTicks = Math.max(enemy.slowTicks,b.slowTicks)
      b.slowTicks = 0
    } else {
      if (marks?.has('haste')) b.stimTicks = 0
      for (const key of ['armor','boost','link','frost','blood','windSpeed','haste','hex','innerFire'] as const) {
        const buff = marks?.get(key)
        if (buff && steal) this.mark(a,key,(buff.until - this.w.tick) / HZ,buff.power)
        marks?.delete(key)
      }
      if (marks?.delete('conceal')) b.fieldCloakTicks = 0
      if (marks?.delete('shield')) {
        if (steal && b.barrierTicks>0 && b.barrierHp>0) this.protect(a,b.barrierHp,b.barrierTicks/HZ)
        b.barrierHp = b.barrierTicks = 0
      }
      if (isSummoned(b)) this.damage(a,b,power)
    }
    b.speedBonus = this.movementRate(b)
    for (let i=this.fields.length-1;i>=0;i--) {
      const field = this.fields[i]
      if (field.id !== 'ANdo' && field.follows === b && this.w.isAlly(a.team,b.team) !== this.w.isAlly(field.source.team,b.team)) {
        this.fields.splice(i,1)
        this.w.emitSpell(field.source,field.id,b,0,0,b,'end',b)
      }
    }
  }

  hasFrostArmor(a:Actor):boolean { return !!this.status(a,'frost') }
  hasRejuvenation(a:Actor):boolean { return this.fields.some(f=>f.id==='Arej' && f.follows===a) }
  hasAutoBuff(a:Actor,id:string):boolean {
    return !!this.status(a,id === 'Ainf' || id === 'ACif' ? 'innerFire' : id === 'Auhf' ? 'blood' : 'haste')
  }

  hasBeneficial(a:Actor):boolean {
    return !!(a.scControlOwner!==undefined || this.status(a,'armor') || this.status(a,'boost') || this.status(a,'haste') ||
      this.status(a,'hex') || this.status(a,'shield') || this.status(a,'link') ||
      this.status(a,'conceal') || this.fields.some(f=>f.follows===a && f.spell.effect==='renew'))
  }
  hasHarmful(a:Actor):boolean {
    return !!(this.status(a,'miss') || this.status(a,'curse') || this.status(a,'stun') ||
      this.status(a,'net') || this.status(a,'silence') || this.status(a,'root') ||
      this.status(a,'weaken') || this.status(a,'banish') || this.status(a,'sleep') ||
      this.status(a,'cyclone') || this.status(a,'possession') || a.slowTicks || a.armorDebuffTicks ||
      this.fields.some(f=>f.follows===a && f.id!=='ANdo' && this.w.isEnemy(f.team,a.team)))
  }

  private clearOwnershipEffects(b:Actor) {
    this.interrupt(b)
    this.channels.endOnTarget(b)
    this.attackers.delete(b.id)
    this.deathSpawn.delete(b.id)
    this.ignited.delete(b.id)
    this.faerieFire.delete(b.id)
    this.effects.get(b.id)?.delete('link')
  }

  private addField(f:Field) {
    this.fields.push({...f,team:f.source.team,targetTeam:f.follows?.team})
  }

  private restorePlane(a: Actor) {
    a.flying = this.w.spawnsFlying(a.kind,a.team)
  }

  ethereal(a:Actor):boolean { return !!this.status(a,'banish') || a.kind === 'wc3_ospm' }

  magicAllowed(a: Actor) {
    return !a.invulnerable && !this.status(a,'antiMagic') && !hasAbility(a,'ACmi') && !hasAbility(a,'Amim') && !this.status(a,'rage')
  }

  private enemies(a: Actor,p: Pos,radius: number,includeBody=false) {
    return this.w.actors.filter(b => isPresent(b) && this.w.isEnemy(a.team,b.team) &&
      distance(p,b) <= radius+(includeBody ? D[b.kind].r : 0) &&
      this.magicAllowed(b) && this.w.canTarget(a.team,b))
  }

  private allies(a: Actor,p: Pos,radius: number) {
    return this.w.actors.filter(b => isPresent(b) && b.mobile && this.w.isAlly(a.team,b.team) && distance(p,b) <= radius)
  }

  /** Validate the intended target before overriding an existing order. Do
   * this again on arrival, since ownership, flight and visibility can change. */
  validTarget(a:Actor,id:string,t:Talent,cmd:Command):boolean {
    const w = this.w
    if (!isPresent(a) || a.morphTarget || a.uncommandable || this.stunned(a) || this.silenced(a)) return false
    if (a.scControlOwner!==undefined||a.scIllusion||a.scForm==='leviathan'||a.scForm==='brutalisk')return false
    if(id.startsWith('scx_'))return this.campaign.valid(a,id,t,cmd)
    if ((['Adtn','Auco','Aps2'].includes(id) || WC3_ABILITIES[id]?.code === 'Asds') &&
        (a.invulnerable || a.godMode)) return false
    if (a.timedLifeMax && ['unsummon','shade','rider','dismount','wood'].includes(t.effect)) return false
    if (t.aim === 'point') {
      if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y) ||
          cmd.x!<0 || cmd.y!<0 || cmd.x!>w.nav.width || cmd.y!>w.nav.height) return false
      // A queued point may be measured from a different position when
      // resumed. Recheck it at wind-up and again at committed release.
      if (cmd.append && a.mobile && a.order && a.order.action!=='hold') return true
      const min=t.effect==='blink' ? wcBlinkMinimum(t.record) : WC_POINT_WAVES.includes(id) ? WC_WAVE_MIN_DISTANCE : 0
      return !min || distance(a,{x:cmd.x!,y:cmd.y!})>=min
    }
    if (t.aim === 'self') return true
    const b = w.find(cmd.target)
    if (!b || !isPresent(b)) return false
    const ally = w.isAlly(a.team,b.team)
    if ((b.scControlOwner!==undefined||b.scIllusion||b.scForm||b.kind.startsWith('scx_')&&b.timedLifeMax) &&
        ['sacrifice','convert','transmute','consume','rider','store','dismount'].includes(t.effect)) return false
    if (!matchesAbilityProfile(a,b,id,ally,t.record?.level)) return false
    if (ally ? !w.sees(a.team,b) : !w.isEnemy(a.team,b.team) || !w.canTarget(a.team,b) || !this.magicAllowed(b)) return false
    if ((t.aim === 'ally' && !ally) || (t.aim === 'enemy' && ally)) return false
    if (D[b.kind].building && !t.record?.targets.includes('structure') &&
        !['teleport','hit','shield','dispel','unsummon','shade'].includes(t.effect)) return false
    if (b.morphTarget && (t.effect === 'convert' || t.effect === 'rider')) return false
    if (t.effect === 'sacrifice' && b.godMode) return false
    // Healing restores life. Missing Protoss shields alone are not a wound.
    if (ally && b.hp>=b.maxHp && (t.effect==='holy' || t.effect==='coil' ||
        (t.effect==='heal' && id!=='Ambt' && id!=='AOhw'))) return false
    if (id === 'Acmg' && !isSummoned(b)) return false
    if (id === 'Asps' && !(ally ? this.hasHarmful(b) : this.hasBeneficial(b))) return false
    if (t.effect === 'transmute' && (b.godMode || isSummoned(b) || this.status(b,'hex') ||
        this.status(b,'manaShield') || (b.barrierTicks>0 && b.barrierHp>0))) return false
    // A pure control command has no fallback damage when immunity is
    // already active. Offensive spells with a damage component still land.
    if (this.status(b,'resist') && ['Aply','AOhx','AUsl','Aens','Aweb','ACen'].includes(id)) return false
    if ((t.effect === 'convert' || t.effect === 'transmute' || id === 'Aps2') && !ordinaryTarget(b)) return false
    return true
  }

  cast(a: Actor,id: string,t: Talent,cmd: Command): boolean {
    const w = this.w
    if (!this.validTarget(a,id,t,cmd)) return false
    const unitCast = t.aim === 'ally' || t.aim === 'enemy' || t.aim === 'either'
    const b = unitCast ? w.find(cmd.target)! : a
    const origin = {x:a.x,y:a.y}
    const at = t.aim === 'point' ? {x:cmd.x!, y:cmd.y!} : {x:b.x, y:b.y}
    if (distance(a,at) > heroCastReach(t.range,unitCast ? b : undefined,id)) return false
    const ally = w.isAlly(a.team,b.team)
    const targets = (friendly: boolean) => {
      if (t.radius <= 0) return [b]
      const units = friendly ? this.allies(a,at,t.radius) : this.enemies(a,at,t.radius)
      return units.filter(other=>matchesSpell(a,other,t))
    }
    const data = t.record?.data
    const power = t.power
    const seconds = (unitCast && id !== 'AUfu' ? spellDuration(t,b) : t.seconds) || 6
    if (id === 'Adev' && this.devour.active(a)) return false
    let mana = t.mana
    let replenished:{replenishLife:number,replenishMana:number} | undefined
    if (id === 'Acmg') {
      mana = Math.max(mana,Math.ceil(b.hp * Number(data?.B)))
      if (mana > a.energy && !(a.team===0 && w.cheats?.freeCast)) return false
    }
    const campaign=id.startsWith('scx_')
    const flight=unitCast && !campaign ? this.flights.launch(w,a,b,id,t) : undefined
    if(campaign){
      if(!this.campaign.cast(a,id,t as CampaignSpell,b,at))return false
      a.speedBonus=this.movementRate(a)
    }else if (flight) {
      // Release commits mana and cooldown below. Target effects belong to arrival.
    } else if (id === 'Adef') {
      if (this.status(a,'defend')) this.effects.get(a.id)?.delete('defend')
      else this.mark(a,'defend',Number.MAX_SAFE_INTEGER / HZ)
      a.speedBonus = this.movementRate(a)
    } else if (id === 'ANcr') {
      this.mark(a,'rageSpeed',seconds,Number(data?.E))
      this.mark(a,'haste',seconds,Number(data?.F))
      a.speedBonus = this.movementRate(a)
    } else if (id === 'AEim') {
      if (this.toggledFire.has(a.id)) {
        this.toggledFire.delete(a.id)
        this.effects.get(a.id)?.delete('immolation')
      } else {
        this.toggledFire.set(a.id,{caster:a,spell:t,next:w.tick + HZ/2})
        this.mark(a,'immolation',Number.MAX_SAFE_INTEGER / HZ)
      }
    } else if (id === 'Ambt') {
      const available = a.team === 0 && w.cheats?.freeCast ? 99999 : a.energy
      const hpRate = Number(data?.A) * ruleAbilityScale(true, w.rules)
      const manaRate = Number(data?.B)
      const lifeSpent = Math.min(available,(b.maxHp-b.hp)/hpRate)
      const energySpent = Math.min(available-lifeSpent,(b.maxEnergy-b.energy)/manaRate)
      if (lifeSpent + energySpent <= 0) return false
      const hp=b.hp, energy=b.energy
      heal(b,lifeSpent*hpRate)
      b.energy += energySpent * manaRate
      replenished={replenishLife:b.hp-hp,replenishMana:b.energy-energy}
      mana = lifeSpent + energySpent
    } else if (id === 'AHbn') {
      this.mark(b,'banish',seconds)
      this.mark(b,'weaken',seconds,1-Number(data?.A))
      b.speedBonus = this.movementRate(b)
    } else if (id === 'Acyc' || id === 'ACcy') {
      if (isMassive(b) || b.flying || b.invulnerable) return false
      b.flying = true
      this.mark(b,'cyclone',seconds)
      this.interrupt(b)
      b.invulnerable = true
    } else if (id === 'ANrg') {
      const state = this.states.get(a.id)
      if (!state) return false
      const release = a.kind === 'wc3_Nrob'
      const engineering = this.rank(a,'ANeg')
      const upgrade = engineering ? 'ANg' + engineering : 'ANrg'
      const previousRatio = a.hp/a.maxHp
      state.innateHp = D.wc3_Ntin.hp + (release ? 0 : abilityValue(upgrade,1,'E')*25)
      this.morph(a,release ? 'wc3_Ntin' : 'wc3_Nrob')
      refreshHero(a,state)
      a.hp = Math.max(1,a.maxHp * previousRatio)
      if (release) this.effects.get(a.id)?.delete('robot')
      else this.mark(a,'robot',Number.MAX_SAFE_INTEGER / HZ,abilityValue(upgrade,1,'F'))
    } else if (id === 'ANms') {
      if (this.status(a,'manaShield')) this.effects.get(a.id)?.delete('manaShield')
      else this.mark(a,'manaShield',Number.MAX_SAFE_INTEGER/HZ,power)
    } else if (id === 'ANcs') {
      const interval = Math.round(Number(data?.B) * HZ)
      this.channels.begin(a,id,Number(data?.F),{interval,pulse:()=>{
        let budget = Number(data?.D)
        for (const unit of targets(false)) {
          if (budget<=0) break
          const amount = Math.min(budget,Number(data?.A))
          this.damage(a,unit,amount,id)
          const stun=this.disable(unit,'stun',spellDuration(t,unit))
          if(stun)heroCue(w,a,id,unit,'recipient',stun)
          budget -= amount
        }
      }})
    } else if (id === 'ANdr') {
      const arrowRank = this.rank(a,'ANba')
      this.channels.begin(a,id,seconds,{target:b,tether:wcChannelReach(t.record!),valid:()=>matchesSpell(a,b,t),pulse:()=>{
        const taken = this.drain(a,b,power,id)
        if (arrowRank && taken>0) {
          const arrow = WC3_ABILITIES.ANba.levelStats[arrowRank-1]
          const kind = 'wc3_' + arrow.unitId
          if (isWc3Kind(kind)) this.deathSpawn.set(b.id,{kind,team:a.team,until:w.tick + HZ*arrow.durationSec,lifetime:Number(arrow.data.C)})
        }
      }})
    } else if (id === 'ANfl') {
      const wave=wcWaveProfile(id,t.record!)
      const enemies = this.enemies(a,a,detHypot(wave.reach,wave.far),true)
        .filter(unit=>matchesSpell(a,unit,t) && unit!==b)
      const victims = waveTargets(a,at,enemies,t,id).slice(0,Number(data?.B)-1)
      this.damage(a,b,power,id)
      for (const victim of victims) {
        this.damage(a,victim,power,id)
        w.emitSpell(a,id,victim,.4,0,victim,'hit')
      }
    } else if (id === 'AEmb') {
      const lost = Math.min(power,b.energy)
      if (lost <= 0) return false
      b.energy -= lost
      this.damage(a,b,lost,id)
    } else if (id === 'Aspl') {
      const group = this.nextLink++
      const units = targets(true).sort((l,r)=>distance(l,b)-distance(r,b) || l.id-r.id)
      for (const member of units.slice(0,Number(data?.B))) {
        this.mark(member,'link',seconds,group)
        heroCue(w,a,id,member,'recipient',seconds)
        if (member!==a && member!==b) w.emitSpell(a,id,member,1,0,member,'hit',b)
      }
    } else if (id === 'AOhw' || id === 'AOcl') {
      this.chain(a,b,id,t)
    } else if (WC_POINT_WAVES.includes(id)) {
      this.waves.launch(a,at,t,w.tick,id)
    } else if (id==='AUin') {
      if (!spawnPoint(w,'wc3_ninf',at))return false
      this.infernals.push({source:a,team:a.team,at,spell:t,due:w.tick+Math.round(Number(data?.C)*HZ)})
    } else if (id === 'AHdr') {
      const from = ally ? a : b
      const to = ally ? b : a
      const transfer = Number(ally ? data?.E : data?.B)
      if (from.energy <= 0 || to.energy >= to.maxEnergy) return false
      this.channels.begin(a,id,seconds,{target:b,tether:wcChannelReach(t.record!),valid:()=>matchesSpell(a,b,t),pulse:()=>{
        const amount = Math.min(transfer,from.energy,to.maxEnergy-to.energy)
        if (amount <= 0) return false
        from.energy -= amount
        to.energy += amount
        w.emitSpell(a,id,to,.8,0,to,'hit',from)
      }})
    } else if (id === 'Aps2' || id === 'Amls') {
      if (isMassive(b) || this.status(b,'possession')) return false
      const possession = id === 'Aps2'
      if (possession) {
        const {pop,cap} = w.population(a.team)
        if (pop - D[a.kind].pop + D[b.kind].pop > cap) return false
        this.mark(a,'fury',seconds,Number(data?.B)-1)
      }
      this.mark(b,'possession',seconds,a.id)
      this.interrupt(b)
      this.channels.begin(a,id,seconds,{target:b,tether:t.range + 80,
        valid:()=>matchesSpell(a,b,t) && this.status(b,'possession')===a.id && (!possession || ordinaryTarget(b)),
        pulse:possession ? undefined : ()=>this.damage(a,b,power,id),
        finish:(complete)=>{
          this.effects.get(a.id)?.delete('fury')
          if (this.status(b,'possession')===a.id) this.effects.get(b.id)?.delete('possession')
          if (!possession || !complete || !isPresent(b) || !w.isEnemy(a.team,b.team)) return
          const {pop,cap} = w.population(a.team)
          if (pop-D[a.kind].pop+D[b.kind].pop>cap) return
          b.finish(true)
          b.team = a.team
          w.invalidateIndex()
          this.clearOwnershipEffects(b)
          this.consume(a,a,'remove')
        },
      })
    } else switch (t.effect) {
      case 'passive': return false
      case 'militia':
      case 'shade':
      case 'unsummon':
        if (!castFactionOrder(w,a,b,id)) return false
        break
      case 'wood': {
        if (!this.trees.fell(a,at,t.range)) return false
        if (id === 'Agra') this.mark(a,'club',Number.MAX_SAFE_INTEGER / HZ,15)
        else a.eatTreeTicks = Math.round(seconds * HZ)
        break
      }
      case 'blink':
      case 'jump': {
        const p = t.effect==='jump' ? spawnPoint(w,a.kind,b,a) : spawnPoint(w,a.kind,at)
        if (!p || distance(p,at) > 80) return false
        a.finish(true)
        a.x = p.x
        a.y = p.y
        if (t.effect === 'jump') for (const enemy of targets(false)) {
          this.damage(a,enemy,power,id)
          this.disable(enemy,'stun',spellDuration(t,enemy))
        }
        break
      }
      case 'teleport': if (!squadTeleport(w,a,at,t.radius,power,id)) return false; break
      case 'reveal':
        if (id === 'Aesn') {
          if (!this.trees.perch(a,at,t.range)) return false
        } else w.sweeps.push({team:a.team,...at,r:t.radius,ticksLeft:seconds * HZ,spellId:id})
        break
      case 'invulnerable': this.immunity(a,seconds); break
      case 'shelter': {
        const pulse = () => {
          for (const friend of this.allies(a,a,t.radius)) if (friend !== a) {
            this.immunity(friend,.3)
            if (w.tick%HZ<5) heroCue(w,a,id,friend,'recipient',1)
          }
        }
        pulse()
        this.channels.begin(a,id,seconds,{interval:5,pulse})
        break
      }
      case 'form': if (!this.form(a,id,seconds)) return false; break
      case 'rider': {
        if (a.team !== b.team || b.timedLifeMax || a.burrowed || b.burrowed || distance(a,b) > CAST_EXTENTS.rider.limit || !((a.kind === 'wc3_earc' && b.kind === 'wc3_ehip') ||
          (a.kind === 'wc3_ehip' && b.kind === 'wc3_earc'))) return false
        const healthRatio = Math.min(1,(a.hp + b.hp - a.damage - b.damage) / (a.maxHp + b.maxHp))
        this.consume(a,b,'remove')
        this.morph(a,'wc3_ehpr')
        a.hp = Math.max(1,a.maxHp * healthRatio + a.damage)
        break
      }
      case 'dismount': {
        const p = spawnPoint(w,'wc3_earc',a)
        if (!p) return false
        const archer = w.add('wc3_earc',a.team,p)
        archer.hp = archer.maxHp * (a.hp / a.maxHp)
        this.morph(a,'wc3_ehip')
        break
      }
      case 'swarm': if (!this.summons.split(a,seconds)) return false; break
      case 'summon':
      case 'echo': {
        if (id === 'AEfn') {
          if (!this.trees.awaken(a,at,t.radius,power,seconds)) return false
          break
        }
        const kind = 'wc3_' + t.summon
        const count = power
        if (t.effect === 'echo') {
          for (const [echoId,owner] of this.echoes) {
            if (owner !== a.id) continue
            const old = w.findAny(echoId)
            if (old) {
              old.noKillCredit = true
              old.fatalDeathType = 'remove'
              old.hp = 0
            }
            this.echoes.delete(echoId)
          }
        }
        for (let i = 0; i < count; i++) {
          const spawnKind = t.effect === 'echo' ? a.kind :
            isWc3Kind(kind) || isSc2Kind(kind) ? kind : undefined
          const unit = spawnKind && temporaryUnit(w,spawnKind,a.team,at,seconds)
          if (!unit) {
            if (!i) return false
            break
          }
          if (id === 'ANsy') this.summons.addFactory(unit,this.rank(a,id),this.rank(a,'ANeg'))
          if (['AOsf','ANsg','ANsq','ANsw','ANlm','ANsy','AHpx','AEst','AOmi','AEsv'].includes(id))
            heroCue(w,a,id,unit,'spawn',1.2,origin,i)
          if (t.effect === 'echo') {
            this.echoes.set(unit.id,a.id)
            this.states.delete(unit.id)
            unit.hero = false
            unit.maxHp = unit.hp = Math.round(a.maxHp * .42)
            unit.shields = unit.maxShields = Math.round(a.maxShields * .42)
            unit.energy = unit.maxEnergy = 0
            unit.customName = D[a.kind].name + ' · 镜像'
          }
        }
        break
      }
      case 'raise':
      case 'recover': if (!this.corpses.resurrect(a,at,id,t)) return false; break
      case 'store':
      case 'consume': {
        if (id === 'Adev') {
          if (!this.devour.swallow(a,b)) return false
          this.interrupt(b)
          break
        }
        if (t.effect === 'store') {
          if (!this.corpses.store(a,t.radius)) return false
        } else {
          if (!this.corpses.consume(a,t.radius)) return false
          this.channels.begin(a,id,seconds,{pulse:()=>{
            heal(a,power)
            return a.hp < a.maxHp
          }})
        }
        break
      }
      case 'unload': this.corpses.unload(a); break
      case 'sacrifice': {
        if (id === 'AUdr') {
          if (a.energy === a.maxEnergy) return false
          a.energy = Math.min(a.maxEnergy,a.energy + b.hp * power)
        } else {
          if (a.hp === a.maxHp) return false
          heal(a,b.hp * power)
        }
        this.consume(a,b,'eat')
        break
      }
      case 'holy':
      case 'coil': {
        if (ally) heal(b,power)
        else this.damage(a,b,power / 2,id)
        break
      }
      case 'convert':
      case 'transmute': {
        if (t.effect === 'transmute') {
          this.damage(a,b,b.hp + b.shields + b.barrierHp,id)
          if (b.damage < b.hp + b.shields) return false
          w.money[a.team] += D[b.kind].cost
        } else {
          const {pop,cap} = w.population(a.team)
          if (!isSummoned(b) && pop + D[b.kind].pop > cap) return false
          b.finish(true)
          b.team = a.team
          this.clearOwnershipEffects(b)
          w.invalidateIndex()
        }
        break
      }
      case 'suicide':
        // Clockwerk Goblins already own their native detonation in
        // HeroSummons.onDeath. Manual and automatic orders only trigger it.
        if (id !== 'Asds' && WC3_ABILITIES[id]?.code === 'Asds') {
          this.consume(a,a,'blast')
          break
        }
        if (id === 'Adtn') {
          w.dispelBlight(at,t.radius)
          this.trees.dispel(a,at,t.radius)
          for (const friend of targets(true)) if (friend !== a) {
            if (this.hasHarmful(friend)) heroCue(w,a,id,friend,'recipient',.8)
            this.dispel(a,friend,power)
          }
        }
        if (id === 'Asds') this.trees.destroyArea(at,t.radius)
        for (const enemy of targets(false)) {
          if (id === 'Adtn') {
            if (this.hasBeneficial(enemy) || isSummoned(enemy) || enemy.energy>0) heroCue(w,a,id,enemy,'recipient',.8)
            this.dispel(a,enemy,power)
            enemy.energy = Math.max(0,enemy.energy - 40)
          } else if (id === 'Asds' && !enemy.flying) {
            const falloff=distance(at,enemy)<=Number(data?.A)*.375 ? 1 : Number(data?.D)/Number(data?.B)
            this.damage(a,enemy,power*falloff*(D[enemy.kind].building ? Number(data?.E) : 1),id)
          }
          else if (enemy.flying && id !== 'Asds') this.damage(a,enemy,enemy === b ? power : power * .4,id)
        }
        this.consume(a,a,'blast')
        break
      case 'taunt':
        for (const enemy of targets(false).slice(0,Number(data?.A ?? 10))) {
          if (enemy.hero || isMassive(enemy) || !enemy.mobile || !w.canTarget(enemy.team,a)) continue
          enemy.finish(true)
          enemy.enqueue({action:'attack',target:a.id})
        }
        break
      case 'dispel': {
        if (id==='Adis' || id==='Adcn') w.dispelBlight(at,t.radius)
        if (t.radius) this.trees.dispel(a,at,t.radius)
        const affected = t.radius > 0 ? [...targets(true),...targets(false)] : [b]
        for (const other of affected) {
          const beneficial = this.hasBeneficial(other)
          const harmful = this.hasHarmful(other)
          const friendly = w.isAlly(a.team,other.team)
          if (id === 'Advm' && (friendly ? harmful : beneficial || isSummoned(other))) {
            heal(a,50 * ruleAbilityScale(true, w.rules))
            a.energy = Math.min(a.maxEnergy,a.energy + 75)
          }
          if (t.radius>0 && (friendly ? harmful : beneficial || isSummoned(other))) {
            heroCue(w,a,id,other,'recipient',.85,id==='Advm'?a:other)
          }
          this.dispel(a,other,power,id === 'Asps')
        }
        if (!ally && (id === 'Apg2' || id === 'ACpu')) {
          const root = Number(b.hero ? data?.E : data?.D)
          if (root > 0 && !isMassive(b)) this.mark(b,'root',root)
          this.mark(b,'weaken',seconds,.2)
          b.speedBonus = this.movementRate(b)
        }
        break
      }
      case 'field':
      case 'renew': {
        if (['AHfs','AOeq','ANvc','AUdd'].includes(id)) this.trees.destroyArea(at,t.radius)
        const field:Field = {source:a,id,center:at,spell:t,pulse:w.tick,end:w.tick + Math.ceil(seconds * HZ),
          follows:t.aim === 'point' ? undefined : b}
        if (id === 'ANst') this.stampede(a,at,t)
        else if (id === 'Amfl') {
          this.mark(a,'manaFlare',seconds,Number(data?.E))
          this.channels.begin(a,id,seconds,{finish:()=>{ this.effects.get(a.id)?.delete('manaFlare') }})
        } else if (['AHbz','AEtq','AOeq','AUdd','AEsf','ANrf','ANvc'].includes(id)) {
          const interval = id === 'AEsf' ? Math.round(Number(data?.B) * HZ) : id === 'ANvc' ? Number(data?.C) * HZ : HZ
          this.channels.begin(a,id,seconds,{interval,pulse:()=>this.pulse(field)})
        } else {
          if (id === 'AOww') {
            this.mark(a,'spin',seconds)
            this.antiMagic(a,seconds)
          }
          if (id === 'Arej') {
            for (let i=this.fields.length-1;i>=0;i--) {
              if (this.fields[i].id===id && this.fields[i].follows===b) this.fields.splice(i,1)
            }
          }
          this.addField(field)
        }
        break
      }
      case 'chain': this.chain(a,b,id,t); break
      case 'drain':
        this.drain(a,b,power,id)
        break
      case 'siphon': {
        if (a === b || b.energy <= 0 || a.energy === a.maxEnergy || (id === 'Aabs' && b.team !== a.team)) return false
        const stolen = Math.min(power,b.energy,a.maxEnergy - a.energy)
        b.energy -= stolen
        a.energy = Math.min(a.maxEnergy,a.energy + stolen)
        break
      }
      case 'boost':
      case 'shield':
      case 'armor':
      case 'mana':
      case 'heal':
      case 'link':
      case 'rage':
      case 'cloak':
        for (const unit of targets(true)) {
          const hp=unit.hp, energy=unit.energy
          switch (t.effect) {
            case 'boost':
              if (id === 'Ainf' || id === 'ACif') {
                this.mark(unit,'innerFire',seconds)
                this.mark(unit,'armor',seconds,5)
                this.mark(unit,'boost',seconds,D[unit.kind].damage * .1)
              } else if (id === 'Aroa' || id === 'Ara2') this.mark(unit,'boost',seconds,D[unit.kind].damage * .25)
              else if (['Ablo','Auhf','Absk','ACbb','Afzy'].includes(id)) {
                const haste = id === 'Absk' ? Number(data?.B) : Number(data?.A ?? .4)
                if (id === 'Auhf') this.mark(unit,'blood',seconds,Number(data?.B))
                else this.mark(unit,'windSpeed',seconds,id === 'Absk' ? Number(data?.A) : Number(data?.B ?? .25))
                if (id === 'Absk') this.mark(unit,'fury',seconds,Number(data?.C))
                this.mark(unit,'haste',seconds,haste)
                unit.stimTicks = Math.ceil(seconds * HZ)
                unit.speedBonus = this.movementRate(unit)
              } else this.mark(unit,'boost',seconds,power)
              break
            case 'rage': {
              if (id === 'AHav') this.mark(unit,'avatar',seconds)
              if (id === 'AEme') {
                const state = this.states.get(unit.id)
                if (state && unit.kind === 'wc3_Edem') {
                  const hp = unit.hp
                  state.innateHp += Number(data?.E)
                  this.morph(unit,'wc3_Edmm')
                  refreshHero(unit,state)
                  unit.hp = hp + Number(data?.E)
                  this.mark(unit,'rage',seconds,1)
                }
              } else {
                this.mark(unit,'rage',seconds,power)
                this.protect(unit,500,seconds)
              }
              break
            }
            case 'shield':
              if (id === 'Aam2') this.mark(unit,'hex',seconds,power)
              else this.protect(unit,power,seconds)
              break
            case 'armor':
              this.mark(unit,'armor',seconds,power)
              if (id === 'AUfu') this.mark(unit,'frost',seconds,t.record?.durationSec ?? 3)
              break
            case 'mana': if (id !== 'Arpm' || unit !== a) unit.energy = Math.min(unit.maxEnergy,unit.energy + power); break
            case 'heal':
              if (id !== 'AOhw' || isBiological(unit)) heal(unit,unit === b || id !== 'AOhw' ? power : power * .6)
              break
            case 'link': this.mark(unit,'link',seconds); break
            case 'cloak':
              if (id === 'Ashm' && w.rules === 'warcraft') {
                unit.finish(true)
                unit.shadowHold = true
                break
              }
              this.mark(unit,'conceal',seconds,id === 'Ashm' ? 2 : 1)
              unit.fieldCloakTicks = Math.round(seconds * HZ)
              if (id === 'AOwk' || id === 'ANwk') {
                this.mark(unit,'wind',seconds,power)
                this.mark(unit,'windSpeed',seconds,Number(data?.B))
              }
              if (id === 'Ashm') {
                unit.finish(true)
                unit.shadowHold = true
              }
              break
          }
          if (id==='Aroa' || id==='Ara2') heroCue(w,a,id,unit,'recipient',seconds)
          if (id==='Arpl' && unit.hp>hp || id==='Arpm' && unit.energy>energy) heroCue(w,a,id,unit,'recipient',1)
        }
        break
      default:
        this.applyOffense(a,b,id,t,at,seconds,targets(false))
    }
    // Only a committed cast may interrupt the previous channel. Starting a
    // new channel already did so in SpellChannels.begin.
    if (!this.channels.has(a,id)) this.interrupt(a)
    this.commitSpellCost(a,id,mana,t.cooldown)
    a.spellAnim = a.kind.startsWith('wc3_') || campaign ? 'Spell:' + id : 'Spell'
    a.spellTicks = 14
    const duration = id==='ANcs' ? Number(t.record?.data.F) :
      this.channels.has(a,id) || t.record?.durationSec || !t.record ||
      ['field','renew','summon','swarm','echo','raise','armor','shield','rage','reveal'].includes(t.effect)
      ? seconds : 0
    const switchedOff = id === 'ANms' && !this.status(a,'manaShield') || id === 'Adef' && !this.status(a,'defend') || id === 'AEim' && !this.status(a,'immolation')
    const remote=id==='scx_shade_r'||id==='scx_matron_r'
    // A full-length wave can cross the screen edge into fog. Only shorten
    // its visible ray, never the range or the delayed impact captured by the cast.
    let endpoint=t.effect==='blink'||id==='scx_flicker_q' ? {x:a.x,y:a.y} : at
    if((id==='scx_marshal_q'||id==='scx_oracle_r')&&!w.sees(a.team,at))endpoint={x:cmd.x!,y:cmd.y!}
    w.emitSpell(a,id,endpoint,campaign ? t.seconds : duration,t.radius,unitCast ? b : undefined,
      switchedOff || campaign && t.name.startsWith('关闭') ? 'end' : 'cast',remote?at:origin,undefined,flight,false,
      replenished ?? (t.record && WC3_ABILITIES[id]?.isHeroAbility ? {spellLevel:t.record.level} : undefined))
    return true
  }

  commitSpellCost(a:Actor,id:string,mana:number,cooldown:number) {
    const w = this.w
    if (!(a.team === 0 && w.cheats?.freeCast)) {
      a.energy = Math.max(0,a.energy - mana)
      if (cooldown > 0 && id !== 'scx_shade_e') {
        a.abilityCds.set('hero:cast:' + slotId(id),Math.max(1,Math.round(cooldown * HZ)))
      }
    }
    if (mana <= 0) return
    for (const dragon of w.actors) {
      if (!this.channels.has(dragon,'Amfl') || !isPresent(dragon) || !w.isEnemy(dragon.team,a.team) ||
          distance(dragon,a)>CAST_EXTENTS.Amfl.trigger || !w.canTarget(dragon.team,a)) continue
      const flareScale = ruleAbilityScale(true,w.rules)
      this.damage(dragon,a,Math.min(a.hero ? 50 : 80,mana * 4) * flareScale,'Amfl')
      w.emitSpell(dragon,'Amfl',a,.4,0,a,'hit')
    }
  }

  private incinerate(a:Actor,b:Actor,t:Talent,seconds:number) {
    const old = this.ignited.get(b.id)
    const stacks = old && old.until >= this.w.tick && old.source === a ? old.stacks + 1 : 1
    this.ignited.set(b.id,{source:a,spell:t,until:this.w.tick + seconds * HZ,stacks})
    this.damage(a,b,t.power * stacks,'ANia')
    heroCue(this.w,a,'ANia',b,'recipient',seconds)
  }

  applyAttackSpell(a:Actor,b:Actor,id:string,t:Talent) {
    if (!this.magicAllowed(b) || !matchesAbilityProfile(a,b,id,false,t.record?.level)) return
    const seconds = spellDuration(t,b) || 6
    if (id === 'ANia') this.incinerate(a,b,t,seconds)
    else if (id === 'Afak') {
      // The primary was validated at release. Keep the splash centred on
      // its impact even if the ordinary hit already dealt lethal damage.
      const others=this.enemies(a,b,t.radius).filter(enemy=>enemy!==b && matchesSpell(a,enemy,t))
      this.applyOffense(a,b,id,t,b,seconds,[b,...others])
    }
    else this.applyOffense(a,b,id,t,b,seconds,[b])
  }

  private applyOffense(a:Actor,b:Actor,id:string,t:Talent,at:Pos,seconds:number,targets:Actor[]) {
    const w=this.w, power=t.power, data=t.record?.data
    for (const enemy of targets) {
      const duration = spellDuration(t,enemy) || seconds
      if (t.effect === 'emp') {
        enemy.energy = Math.max(0,enemy.energy - power)
        if (id !== 'AEmb') enemy.shields = Math.max(0,enemy.shields - power)
      }
      if (t.effect === 'stun') {
        const applied = this.disable(enemy,id === 'AUsl' ? 'sleep' : 'stun',duration)
        if (applied && (id==='AOws' || id==='AHtb' || id==='Awrs' || id==='ACtb'))heroCue(w,a,id,enemy,'recipient',applied)
        if ((id === 'AOhx' || id === 'Aply') && applied > 0) {
          this.mark(enemy,'polymorph',applied,id === 'AOhx' ? 1 : 2)
        }
      }
      if (t.effect === 'snare') {
        if (id === 'AEer') this.disable(enemy,'stun',duration)
        else if (this.disable(enemy,'net',duration)>0 && (id==='Aens' || id==='Aweb' || id==='ACen')) {
          this.effects.get(enemy.id)!.get('net')!.net=id
        }
      }
      if (t.effect === 'silence') {
        if (id === 'Aclf') {
          if (!enemy.mobile) this.suppressDefense(enemy,duration)
        } else this.disable(enemy,'silence',duration)
      }
      if (t.effect === 'poison' && id !== 'AEsh') {
        enemy.armorDebuffTicks = duration * HZ
        if (id === 'ANab') this.mark(enemy,'armorBreak',duration,Number(data?.C)-3)
        else enemy.empRevealTicks = duration * HZ
      }
      if (id === 'ANdh') {
        this.mark(enemy,'miss',duration,power)
        this.mark(enemy,'alcohol',duration)
      } else if (id === 'Acrs') this.mark(enemy,'miss',duration,power)
      else if (t.effect === 'curse') this.mark(enemy,'curse',duration,power || .35)
      if (id === 'Afae' || id === 'Afa2') {
        this.mark(enemy,'armorBreak',duration,1)
        this.faerieFire.set(enemy.id,a.team)
      }
      else if (id !== 'Acrs' && id !== 'ANab' && ['slow','frost','poison','curse'].includes(t.effect)) {
        const slow = id === 'Aslo' ? Number(data?.A) : id === 'Acri' ? .75 : id === 'ANdh' || id === 'ANfa' ? Number(data?.C) : .5
        enemy.slowTicks = Math.ceil(duration * HZ)
        this.mark(enemy,'weaken',duration,1-slow)
        if (id !== 'ANdh') this.mark(enemy,'slowAttack',duration,id === 'Acri' || id === 'AHtc' ? .5 : id === 'ANfa' ? Number(data?.B) : .25)
        enemy.speedBonus = this.movementRate(enemy)
      }
      if (id === 'AEsh') {
        const period = Number(data?.D) * HZ
        this.addField({source:a,id,center:at,spell:t,pulse:w.tick+period,period,end:w.tick + duration*HZ,follows:enemy})
      }
      if (id === 'ANso') this.mark(enemy,'curse',duration,Number(data?.C))
      if (['AEer','ANab','ANdo','ANso','flashover'].includes(id)) {
        const dot = id === 'ANab' && enemy !== b ? {...t,power:Number(data?.E)} : t
        this.addField({source:a,id,center:at,spell:dot,pulse:w.tick+HZ,
          end:id === 'ANdo' ? Number.MAX_SAFE_INTEGER : w.tick + (duration + 1) * HZ,follows:enemy})
      }
      if (id === 'ANba' || id === 'ANdo') {
        const kind = 'wc3_' + t.summon
        if (isWc3Kind(kind)) this.deathSpawn.set(enemy.id,{kind,team:a.team,lifetime:Number(data?.C),
          until:id === 'ANdo' ? Number.MAX_SAFE_INTEGER : w.tick + duration * HZ})
      }
      const percent = id==='Afak' ? (enemy===b || distance(at,enemy)<=Number(data?.D)*.375 ? 1 :
        distance(at,enemy)<=Number(data?.E)*.375 ? Number(data?.B) : Number(data?.C)) :
        t.effect === 'emp' && id !== 'AEmb' ? .35 : t.effect === 'frost' && enemy !== b ? .5 : 1
      if (['AHtc','ACtc','ANdh','ANht','AUfn','ANsi','ANso','ANdo','ANab','ANfa','AEsh'].includes(id))
        heroCue(w,a,id,enemy,'recipient',duration)
      if (id === 'AUfn') this.damage(a,enemy,power + (enemy === b ? Number(data?.B) : 0),id)
      else if (t.effect !== 'curse' && !['AEer','ANab','ANso','ANdo'].includes(id)) this.damage(a,enemy,power * percent,id,t.effect === 'burn')
    }
  }

  private resolveFlights() {
    const w=this.w
    for (let i=0;i<this.infernals.length;) {
      const {due,source,team,at,spell}=this.infernals[i]
      if (due>w.tick) {i++;continue}
      this.infernals.splice(i,1)
      if (source.team!==team || w.defeatedTeams.has(team))continue
      // Uin3 delays impact. Re-check occupancy at landing, keeping the
      // damage centre at the commanded point even when the summon shifts.
      temporaryUnit(w,'wc3_ninf',team,at,spell.seconds)
      for (const b of this.enemies(source,at,spell.radius)) {
        if (!matchesSpell(source,b,spell))continue
        this.damage(source,b,75,'AUin')
        const stun=this.disable(b,'stun',3)
        if(stun)heroCue(w,source,'AUin',b,'recipient',stun)
      }
    }
    if (this.waves.active) this.waves.step(w.tick,
      ({source,origin,spell,bounds})=>this.enemies(source,origin,bounds,true).filter(b=>matchesSpell(source,b,spell)),
      ({id,source,yaw,spell,aim},victim,amount)=>{
        this.damage(source,victim,amount,id)
        if (id!=='AUim') {
          if (id==='AUcs') heroCue(w,source,id,victim,'recipient',.8)
          if (id==='ANbf' && this.status(victim,'alcohol')) {
            this.addField({id,source,spell:{...spell,power:Number(spell.record!.data.E)},center:aim,
              pulse:w.tick+HZ,end:w.tick+(spell.seconds+1)*HZ,follows:victim})
            heroCue(w,source,id,victim,'recipient',spell.seconds)
          }
          return
        }
        const stun=this.disable(victim,'stun',spellDuration(spell,victim))
        // A resisted disable can still take damage, but cannot throw a
        // moving body into the air. Air time is visual, not a flight flag.
        const lift=Math.min(stun,Number(spell.record!.data.D))
        this.w.emitSpell(source,'AUim',victim,lift,spell.radius,victim,'hit',victim,
          undefined,undefined,false,{impaleYaw:yaw})
      })
    this.flights.step(this.w,({source:a,target:b,id,spell:t,friendly})=>{
      if (!friendly && !this.magicAllowed(b)) return
      if (id==='Apxf') {
        const before=b.damage
        this.damage(a,b,t.power*ruleAbilityScale(true,this.w.rules),id)
        if (b.damage>before) heroCue(this.w,a,id,b,'recipient',.45)
        return
      }
      if (id==='AUdc') {
        this.w.spellLanded(b,id,friendly)
        if (friendly) heal(b,t.power)
        else this.damage(a,b,t.power/2,id)
        return
      }
      if (id==='AHfa' || id==='ANba' || id==='ANia') {
        this.applyAttackSpell(a,b,id,t)
        this.w.spellLanded(b,id)
        return
      }
      const at={x:b.x,y:b.y}
      const targets=t.radius>0 ? this.enemies(a,at,t.radius).filter(u=>matchesSpell(a,u,t)) : [b]
      this.applyOffense(a,b,id,t,at,spellDuration(t,b)||6,targets)
      const snared=(id==='Aens'||id==='ACen'||id==='Aweb') && !!this.status(b,'net')
      this.w.spellLanded(b,id,snared)
    })
  }

  private chain(a:Actor,b:Actor,id:string,t:Talent) {
    const healWave = id === 'AOhw'
    const data = t.record?.data
    const limit = data ? Number(data.B) : 3 + this.rank(a,id)
    const visited = new Set<number>()
    let current = b
    let strength = t.power
    for (let n=0;n<limit;n++) {
      if (n>0) {
        const nearby = healWave ? this.allies(a,current,t.radius) : this.enemies(a,current,t.radius)
        const next = nearby.filter(unit=>!visited.has(unit.id) && !D[unit.kind].building &&
          matchesSpell(a,unit,t) && (!healWave || unit.hp<unit.maxHp && this.w.sees(a.team,unit)))
          .sort((l,r)=>distance(l,current)-distance(r,current) || l.id-r.id)[0]
        if (!next) break
        // Only draw a jump that will actually be resolved. Never emit an
        // extra link while searching beyond the maximum target count.
        this.w.emitSpell(a,id,next,.4,0,next,'hit',current)
        current = next
        strength = data ? strength * (1-Number(data.C)) : t.power * Math.max(.35,1-.15*n)
      }
      if (healWave) heal(current,strength)
      else this.damage(a,current,strength,id)
      visited.add(current.id)
    }
  }

  private stampede(a:Actor,at:Pos,t:Talent) {
    const w=this.w, start=w.tick, x=a.x, y=a.y, radius=t.radius
    const row=t.record!.data, impactRadius=Number(row.D)*.375
    const hit=new Set<number>()
    const origin={x:at.x,y:at.y}
    this.channels.begin(a,'ANst',t.seconds,{interval:1,signature:()=> {
      let h=hashMix(hashMix(0,Math.round(origin.x*16)),Math.round(origin.y*16))
      for(const i of hit) h=hashMix(h,i)
      return h
    },pulse:tick=>{
      const seconds=(tick-start)/HZ
      const last=Math.floor(seconds*Number(row.A))
      // The final contact tests include the victim's collision radius.
      // Do not discard a body touching the edge during the broad phase.
      const candidates=this.enemies(a,origin,radius+impactRadius,true).filter(b=>matchesSpell(a,b,t))
      if(!candidates.length)return
      for(let i=Math.max(0,last-9);i<=last;i++){
        if(hit.has(i))continue
        const p=stampedeAt(x,y,origin.x,origin.y,radius,seconds,i)
        if(!p || !candidates.some(b=>distance(b,p)<=D[b.kind].r+Number(row.B)*.375))continue
        hit.add(i)
        for(const target of candidates) if(distance(target,p)<=impactRadius+D[target.kind].r){
          this.damage(a,target,t.power,'ANst')
        }
        w.emitSpell(a,'ANst',p,.42,impactRadius,undefined,'hit',p,i)
      }
    }})
  }

  private pulse(field: Field) {
    const {source:a,id,center,spell:t,follows} = field
    const p = follows ?? center
    if (t.effect === 'renew') {
      for (const unit of follows && !t.radius ? [follows] : this.allies(a,p,t.radius)) {
        if (isBiological(unit)) {
          const before=unit.hp
          heal(unit,t.power)
          if (unit.hp>before && (id==='ANhs'||id==='AEtq')) heroCue(this.w,a,id,unit,'recipient')
        }
      }
      return
    }
    if (t.effect !== 'field') {
      if (follows && this.magicAllowed(follows)) this.damage(a,follows,id === 'AEsh' ? Number(t.record?.data.A) : id === 'flashover' ? t.power * .15 : t.power,id)
      return
    }
    let remaining = id === 'AHbz' ? Number(t.record?.data.F) : Infinity
    for (const b of this.enemies(a,p,t.radius)) {
      if (!matchesSpell(a,b,t)) continue
      if (id === 'AOeq' || id === 'ANto') b.slowTicks = 2 * HZ
      if (id === 'AOeq' && b.mobile) {
        heroCue(this.w,a,id,b,'pulse',1)
        continue
      }
      if (id === 'ANvc' && b.mobile) {
        const stun=this.disable(b,'stun',b.hero ? t.record?.heroDurationSec ?? 1 : t.record?.durationSec ?? 2)
        if (stun) heroCue(this.w,a,id,b,'recipient',stun)
      }
      let amount = id === 'AUdd' ? b.maxHp * t.power / 100 : t.power
      if (id === 'ANvc' && !b.mobile) amount *= Number(t.record?.data.D)
      if (id === 'AHfs' && field.end - this.w.tick <= 6 * HZ) amount = Number(t.record?.data.C)
      amount = Math.min(amount,remaining)
      remaining -= amount
      if (amount>0 && ['AEsf','AHbz','AHfs','ANrf','ACrf','AUdd','AUls','Alsh','ACls'].includes(id))
        heroCue(this.w,a,id,b,'pulse',1.15,id==='AUls'?a:b)
      if (id === 'AUls') this.drain(a,b,amount,id,.25)
      else this.damage(a,b,amount,id)
    }
  }

  private phoenixShots() {
    for (const source of this.w.actors) {
      if (source.kind!=='wc3_hphx' || !source.ready || source.paused || source.scIllusion ||
          !isCombatTeam(source.team) || !isPresent(source)) continue
      const target=this.enemies(source,source,phoenixFire.range).filter(b=>matchesSpell(source,b,phoenixFire))
        .sort((l,r)=>distance(source,l)-distance(source,r)||l.id-r.id)[0]
      if (!target) continue
      const travel=this.flights.launch(this.w,source,target,'Apxf',phoenixFire)
      if (travel) heroCue(this.w,source,'Apxf',target,'pulse',travel,source)
    }
  }

  private updateAuras() {
    this.auras.clear()
    for (const source of this.w.actors) {
      if (!source.ready || source.hidden || source.scIllusion || source.garrisonId !== undefined) continue
      if (isWc3Kind(source.kind) && isCombatTeam(source.team)) {
        syncTraining(this.w,source)
        if (source.kind === 'wc3_hpxe' && !source.abilityCds.has('phoenix_hatch')) this.morph(source,'wc3_hphx')
        if (source.kind === 'wc3_ugrm' || source.kind === 'wc3_ucrm') heal(source,8 * durability(source.kind, this.w.rules))
        if (source.kind === 'wc3_ntor') {
          const damage = WC3_ABILITIES.Atdg.levelStats[0]
          const spin = WC3_ABILITIES.Atsp.levelStats[0]
          const slow = WC3_ABILITIES.Aasl.levelStats[0]
          let spins = 0
          for (const target of this.enemies(source,source,damage.area*.375)) {
            const d = distance(source,target)
            if (D[target.kind].building) {
              this.damage(source,target,Number(d <= Number(damage.data.B)*.375 ? damage.data.C : damage.data.A))
            } else if (d <= slow.area*.375) {
              this.mark(target,'weaken',1.1,1+Number(slow.data.A))
              target.slowTicks = HZ
              heroCue(this.w,source,'Aasl',target,'recipient',1.1)
              if (target.flying || isMassive(target) || d > spin.area * .375 || spins >= Number(spin.data.B)) continue
              if (deterministicUnitFloat(this.w.tick,source.id,target.id) * 100 >= Number(spin.data.A)) continue
              this.interrupt(target)
              target.flying = true
              const duration = target.hero ? Math.min(4,spin.heroDurationSec) : spin.durationSec
              this.mark(target,'cyclone',duration)
              target.invulnerable = true
              heroCue(this.w,source,'Atsp',target,'recipient',duration)
              spins++
            }
          }
        }
        if (source.kind === 'wc3_ninf' || source.kind === 'wc3_npn1') {
          const id=source.kind==='wc3_ninf' ? 'ANpi' : 'Apig'
          const row=WC3_ABILITIES[id].levelStats[0]
          const burnDmg = Number(row.data.A) * ruleAbilityScale(true, this.w.rules)
          for (const target of this.enemies(source,source,row.area*.375)) {
            if (target.flying || D[target.kind].building || !isBiological(target)) continue
            const before=target.damage
            this.damage(source,target,burnDmg,id)
            if (target.damage>before) heroCue(this.w,source,id,target,'recipient',.6)
          }
        }
      }
      if (source.kind === 'wc3_nfoh' || source.kind === 'wc3_nmoo') {
        const row=WC3_ABILITIES[source.kind==='wc3_nfoh' ? 'ACnr' : 'ANre'].levelStats[0]
        for (const unit of this.w.actors) {
          if (!isPresent(unit) || !unit.mobile || distance(source,unit) > row.area*.375) continue
          if (source.kind === 'wc3_nfoh') heal(unit,unit.maxHp * .01)
          else unit.energy = Math.min(unit.maxEnergy,unit.energy + unit.maxEnergy * .01)
        }
        continue
      }
      if (source.kind === 'wc3_ohwd') {
        for (const ally of this.allies(source,source,CAST_EXTENTS.Ahwd.heal)) if (isBiological(ally)) {
          const hp=ally.hp
          heal(ally,ally.maxHp * .025)
          if(ally.hp>hp)heroCue(this.w,source,'Aoar',ally,'recipient',1)
        }
        continue
      }
      if (source.kind === 'wc3_otot') {
        const trap = WC3_ABILITIES.Asta.levelStats[0].data
        const enemies = this.enemies(source,source,Number(trap.C)*.375).filter(e=>e.mobile && !e.flying)
        if (enemies.some(e => distance(e,source) <= Number(trap.B) * .375)) {
          for(const enemy of enemies) {
            const stun=this.disable(enemy,'stun',enemy.hero ? 2.5 : Number(trap.D))
            if(stun)heroCue(this.w,source,'Asta',enemy,'recipient',stun)
          }
          for (const ward of this.w.actors) {
            if (ward.kind !== 'wc3_otot' || distance(source,ward) > Number(trap.C)*.375) continue
            ward.noKillCredit = true
            ward.accumulateDamage(ward.hp,'impact','timeout')
          }
        }
        continue
      }
      const state = this.states.get(source.id)
      if (state) {
        const attrs = heroStats(source.kind)
        const sc = isScHeroKind(source.kind)?SC_HERO_SPECS[source.kind]:undefined
        const base = attrs ? (attrs.int + state.bonuses.int) * .05 : 1 + state.level * .15
        const regen = base * (hasItem(state,'rwiz') ? 1.5 : 1)
        if (attrs) heal(source,(attrs.str + state.bonuses.str) * .05+(sc?.regen??0))
        source.energy = Math.min(source.maxEnergy,source.energy + regen + (sc ? .01 : 0))
        if (hasItem(state,'rlif')) heal(source,abilityValue('Arel',1,'A'))
      }
      const passive=unitAttackAura(source.kind)
      if (!passive && (!state || !auraKeys.some(key => state.ranks.has(key)))) continue
      const row=passive && WC3_ABILITIES[passive].levelStats[0]
      const strength=row ? (passive==='Aakb' && this.w.upgrades[source.team]?.has('Rwdm') ? .2 : Number(row.data.A)) : 0
      for (const ally of this.allies(source,source,row ? row.area*.375 : WC_HERO_AURA_RADIUS)) {
        const aura:Aura = this.auras.get(ally.id) ?? {armor:0,attack:0,rate:0,leech:0,reflect:0,speed:0,hp:0,energy:0}
        const ranged=D[ally.kind].range>85
        const bonus=row && Number(ranged ? row.data.C : row.data.B) ? strength : 0
        if (ally!==source && (bonus || state && WC_HERO_AURAS.some(id=>state.ranks.has(id) &&
            (id!=='AEar'||ranged)))) aura.wcRecipient=true
        const rank = (key:string) => this.rank(source,key)
        aura.armor = Math.max(aura.armor,abilityValue('AHad',rank('AHad'),'A'),rank('refraction') * 2)
        aura.leech = Math.max(aura.leech,abilityValue('AUav',rank('AUav'),'A'))
        aura.reflect = Math.max(aura.reflect,abilityValue('AEah',rank('AEah'),'A'))
        aura.speed = Math.max(aura.speed,abilityValue('AUau',rank('AUau'),'A'),abilityValue('AOae',rank('AOae'),'A'))
        aura.rate = Math.max(aura.rate,abilityValue('AOae',rank('AOae'),'B'))
        const archery = ranged ? abilityValue('AEar',rank('AEar'),'A') : 0
        aura.attack = Math.max(aura.attack,D[ally.kind].damage * Math.max(archery,bonus))
        aura.hp = Math.max(aura.hp,rank('nurture') * 3,rank('thermal') * 4,abilityValue('AUau',rank('AUau'),'B'))
        aura.energy = Math.max(aura.energy,rank('nurture') * .6,rank('insight'),abilityValue('AHab',rank('AHab'),'A'))
        this.auras.set(ally.id,aura)
      }
    }
    for (const a of this.w.actors) {
      if (!isPresent(a) || !a.mobile) continue
      const aura = this.auras.get(a.id)
      if (aura) {
        heal(a,aura.hp)
        a.energy = Math.min(a.maxEnergy,a.energy + aura.energy)
      }
      if (this.status(a,'blood')) a.accumulateDamage(2 * ruleAbilityScale(true, this.w.rules),'impact')
      a.speedBonus = this.movementRate(a)
    }
  }

  step() {
    this.resolveFlights()
    this.campaign.step()
    for(const id of this.states.keys()){
      const a=this.w.find(id)
      if(a&&isScHeroKind(a.kind))a.speedBonus=this.movementRate(a)
    }
    this.trees.step()
    for (const [id,team] of this.faerieFire) {
      const a = this.w.findAny(id)
      if (!a || a.armorDebuffTicks <= 0) this.faerieFire.delete(id)
      else if (isPresent(a)) this.w.visionRemnants.push({x:a.x,y:a.y,team,r:a.sight ?? D[a.kind].sight,ticksLeft:1})
    }
    for (const [id,fire] of this.toggledFire) {
      if (fire.next > this.w.tick) continue
      const a = fire.caster
      const cost = Number(fire.spell.record?.data.B) / 2
      if (!isPresent(a) || a.energy < cost || !this.rank(a,'AEim')) {
        this.toggledFire.delete(id)
        this.effects.get(id)?.delete('immolation')
        continue
      }
      a.energy -= cost
      fire.next += HZ / 2
      for (const b of this.enemies(a,a,fire.spell.radius)) {
        if (matchesSpell(a,b,fire.spell)) {
          this.damage(a,b,fire.spell.power,'AEim')
          heroCue(this.w,a,'AEim',b,'pulse',.5)
        }
      }
    }
    this.summons.step()
    this.corpses.step()
    this.channels.step(a=>this.stunned(a) || this.silenced(a),target=>this.magicAllowed(target))
    this.devour.step((a,b)=>this.attackers.set(b.id,{team:a.team,until:this.w.tick + HZ}))
    const tick = this.w.tick
    for (const [id,marks] of this.effects) {
      const actor = this.w.findAny(id)
      if (!actor) { this.effects.delete(id); continue }
      if (marks.get('conceal')?.power === 2 && (actor.moving || (this.w.rules === 'warcraft' && !this.w.isNight()))) {
        marks.delete('conceal')
        actor.fieldCloakTicks = 0
      }
      if (!actor.barrierTicks) marks.delete('shield')
      if (!marks.has('stun') || marks.get('stun')!.until <= tick) marks.delete('polymorph')
      for (const [key,mark] of marks) {
        if (mark.until > tick) continue
        if (key === 'net' || key === 'cyclone') this.restorePlane(actor)
        if (key === 'rage' && actor.kind === 'wc3_Edmm') {
          const state = this.states.get(actor.id)
          if (state) {
            const health = actor.hp / actor.maxHp
            state.innateHp = D.wc3_Edem.hp
            this.morph(actor,'wc3_Edem')
            refreshHero(actor,state)
            actor.hp = Math.max(1,actor.maxHp * health)
          }
        }
        marks.delete(key)
        if (key === 'immune' || key === 'cyclone') actor.invulnerable = marks.has('immune') || marks.has('cyclone')
      }
      actor.speedBonus = this.movementRate(actor)
      if (!marks.size) this.effects.delete(id)
    }
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i]
      // A spell already on the ground must not become a weapon of the
      // new owner. A converted unit cannot continue taking friendly DoT or
      // receiving regeneration from the team it just left.
      if (f.end <= tick || f.team !== f.source.team || (f.follows &&
          (f.follows.hp <= 0 || f.targetTeam !== f.follows.team))) {
        this.fields.splice(i,1)
      } else if (f.pulse <= tick) {
        if (!f.follows || isPresent(f.follows)) this.pulse(f)
        f.pulse += f.period ?? HZ
      }
    }
    if (tick%phoenixPeriod===0) this.phoenixShots()
    if (tick % HZ !== 0) return
    this.updateAuras()
  }

  stateHash(h: number) {
    h=this.campaign.stateHash(h)
    for (const [id,fire] of this.toggledFire) h = hashMix(hashMix(h,id),fire.next)
    for (const [id,team] of this.faerieFire) h = hashMix(hashMix(h,id),team)
    for (const [id,owner] of this.echoes) h = hashMix(hashMix(h,id),owner)
    h = hashMix(h,this.nextLink)
    h = this.flights.stateHash(this.summons.stateHash(this.corpses.stateHash(h)))
    h = this.waves.stateHash(h)
    for (const f of this.infernals) {
      h=hashMix(hashMix(hashMix(h,f.source.id),f.team),f.due)
      h=hashMix(hashMix(h,Math.round(f.at.x*256)),Math.round(f.at.y*256))
    }
    h = this.channels.stateHash(this.devour.stateHash(this.trees.stateHash(h)))
    for (const [id,marks] of this.effects) {
      h = hashMix(h,id)
      for (const [key,mark] of marks) h = hashMix(hashMix(hashStr(h,key),mark.until),Math.round(mark.power * 100))
    }
    for (const [id,caster] of this.attackers) h = hashMix(hashMix(hashMix(h,id),caster.team),caster.until)
    for (const f of this.fields) {
      h = hashMix(hashStr(h,f.id),f.pulse)
      h = hashMix(hashMix(hashMix(h,f.team),f.targetTeam ?? -1),f.end)
      h = hashMix(hashMix(h,f.source.id),f.follows?.id ?? 0)
      h = hashMix(hashMix(h,Math.round(f.center.x * 16)),Math.round(f.center.y * 16))
    }
    return h
  }
}
