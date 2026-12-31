import {hashMix, hashStr} from '../../units/det-math.ts'
import {isScFacilityKind, SC_HERO_FACILITIES, type HeroAction, type HeroLoot} from '../../units/sc-hero-catalog.ts'
import {WC3_ABILITIES, WC3_DEPENDENCIES, WC3_ITEMS, WC3_UNIT_SPECS, isWc3Kind, type Wc3Kind} from '../../units/wc3-catalog.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {D, HZ, NEUTRAL_TEAM, wallRadius, type Command, type Kind, type Pos} from '../shared.ts'
import {heroCue, isPresent, hasAbility, isAltar, isHero, hasSpace, recruitPoint, grantExperience, refreshHero,
  temporaryUnit, type HeroState, type HeroHost} from './hero-state.ts'
import {ItemEffects,itemCooldown,useTargets} from './hero-items.ts'
import type {HeroCombat} from './hero-combat.ts'

const consumables = new Set([...Object.keys(useTargets),'phea','pman','stwp','dust','shea','spro','shas','pinv','pams','plcl','hslv',
  'sreg','rnec','mcri','spre','ssan','tret','pnvl','pghe','pgma','stel','sman','ritd','pnvu','pdiv','pdi2'])
const equipment = new Set(['bspd','cnob','prvt','rat3','rat6','rat9','ratc','ratf','rde0','rde1','rde2',
  'rde3','rde4','ckng','ankh','bgst','belv','ciri','rst1','rag1','rin1','penr','pmna','rhth','rlif',
  'ofr2','ocor','oli2','oven','brac','gcel','evtl','rwiz'])
const pickups = new Set(['texp','tgxp','tkno','tstr','tst2','tdex','tdx2','tint','tin2','tpow','gold','lmbr'])
const supplies = ['phea','pman','stwp','dust','shea','spro','bspd','prvt']
const cacheTiers = ['phea','cnob','rat9','ckng']
const range = 205
type Item = HeroState['items'][number]
type Loot = HeroLoot & {charges: number}
const bags = [['Rhpm','Aihn'],['Ropm','Aion'],['Rupm','Aiun'],['Repm','Aien']] as const
function bagSlots(a:Actor,w:HeroHost):number {
  if (a.timedLifeMax || !isWc3Kind(a.kind)) return 0
  const id = hasAbility(a,'Apak') && w.upgrades[a.team].has('Ropm') ? 'Apak' :
    bags.find(([tech,ability])=>w.upgrades[a.team].has(tech) && hasAbility(a,ability))?.[1]
  return id ? Number(WC3_ABILITIES[id].levelStats[0].data.A) : 0
}

function shop(kind: Kind) {
  if (isScFacilityKind(kind)) return SC_HERO_FACILITIES[kind].role === 'supply'
  if (!isWc3Kind(kind)) return false
  const data = WC3_DEPENDENCIES[kind]
  return !!(data.sellUnits.length || data.makeItems.length || data.sellItems.length || kind === 'wc3_nmrk')
}

function stockItems(kind: Kind) {
  if (!isWc3Kind(kind) || kind === 'wc3_nmrk') return supplies
  const data = WC3_DEPENDENCIES[kind]
  return [...data.makeItems,...data.sellItems].filter(id => consumables.has(id) || equipment.has(id))
}

function stockUnits(kind: Kind): readonly Wc3Kind[] {
  return isWc3Kind(kind) ? WC3_DEPENDENCIES[kind].sellUnits : []
}

export function canUseVendor(a: Actor, vendor: Actor, w: HeroHost) {
  return vendor.ready && !vendor.uprooted && (vendor.team === NEUTRAL_TEAM || w.isAlly(a.team,vendor.team)) &&
    distance(a,vendor) <= range + wallRadius(vendor.kind) && w.sees(a.team,vendor)
}

function itemLabel(id: string) { return WC3_ITEMS[id]?.name ?? id }
function price(cost: number, gas: number) {
  return cost + ' 主资源' + (gas ? '、' + gas + ' 副资源' : '')
}

export class HeroMarket {
  private readonly w: HeroHost
  private readonly combat: HeroCombat
  private readonly hasHero: (team:number) => boolean
  private readonly canTrain: (team: number, kind: Kind) => boolean
  private readonly itemEffects: ItemEffects
  private readonly restocks = new Map<string,number[]>()
  private readonly ground = new Map<number,Loot>()
  private readonly satchels = new Map<number,Item[]>()
  private readonly heroes: ReadonlyMap<number,HeroState>
  private nextDrop = 1
  private lastTick = -1
  private lastCount = -1
  private vendors: Actor[] = []

  constructor(w: HeroHost, combat: HeroCombat, heroes: ReadonlyMap<number,HeroState>, canTrain: (team:number,kind:Kind) => boolean,
      hasHero: (team:number) => boolean) {
    this.w = w
    this.combat = combat
    this.itemEffects = new ItemEffects(w)
    this.heroes = heroes
    this.canTrain = canTrain
    this.hasHero = hasHero
  }

  lootFor(team:number): HeroLoot[] {
    const items: HeroLoot[] = []
    for (const drop of this.ground.values()) {
      if (!this.w.sees(team,drop)) continue
      const {id,x,y,item,name,expires} = drop
      items.push({id,x,y,item,name,expires})
    }
    return items
  }

  private place(item: Item, at: Pos) {
    const id = this.nextDrop++
    this.ground.set(id,{id,item:item.id,charges:item.charges,name:itemLabel(item.id),
      x:at.x,y:at.y,expires:this.w.tick + 120 * HZ})
  }

  onDeath(a: Actor) {
    for (const item of this.satchels.get(a.id) ?? []) this.place(item,a)
    this.satchels.delete(a.id)
  }

  bagView(a: Actor, h?: HeroState) {
    if (this.w.rules !== 'warcraft') return
    const capacity = h ? 6 : bagSlots(a,this.w)
    if (!capacity) return
    const items = h?.items ?? this.satchels.get(a.id) ?? []
    return {capacity, slots:items.map(({id,charges})=>({id,charges}))}
  }

  inventory(a: Actor) {
    return this.satchels.get(a.id)?.map(i=>itemLabel(i.id))
  }

  private receive(a: Actor,h: HeroState | undefined,id: string,charges = WC3_ITEMS[id].uses): boolean {
    if (!h) {
      if (pickups.has(id)) return false
      const bag = this.satchels.get(a.id) ?? []
      if (bag.length >= bagSlots(a,this.w)) return false
      bag.push({id,charges})
      this.satchels.set(a.id,bag)
      return true
    }
    if (pickups.has(id)) {
      if (id === 'gold') this.w.money[a.team] += 150
      else if (id === 'lmbr') this.w.gas[a.team] += 150
      else if (id === 'texp' || id === 'tgxp' || id === 'tkno') {
        const before = h.level
        grantExperience(a,h,id === 'texp' ? 100 : id === 'tgxp' ? 200 : h.level * 100 + 100)
        if (before !== h.level) this.w.emit('ready',a,undefined,'impact','level_up')
      } else {
        if (id === 'tstr' || id === 'tst2' || id === 'tpow') h.strength += id === 'tst2' ? 2 : 1
        if (id === 'tdex' || id === 'tdx2' || id === 'tpow') h.agility += id === 'tdx2' ? 2 : 1
        if (id === 'tint' || id === 'tin2' || id === 'tpow') h.intellect += id === 'tin2' ? 2 : 1
      }
    } else {
      if (h.items.length >= 6 || !Object.hasOwn(WC3_ITEMS,id)) return false
      h.items.push({id,charges})
    }
    if (pickups.has(id)) {
      const ability=WC3_ITEMS[id].abilities[0]
      if (ability) heroCue(this.w,a,ability,a,'recipient',1.3)
    }
    refreshHero(a,h)
    this.w.setNote(a.team,'获得 ' + itemLabel(id))
    return true
  }

  drop(raw: string, at: Pos, candidates: Actor[], team: number) {
    // Map-specific items without a supported action use a level-equivalent melee drop.
    const id = consumables.has(raw) || equipment.has(raw) || pickups.has(raw) ? raw :
      cacheTiers[Math.min(3,Math.floor((WC3_ITEMS[raw]?.level ?? (Number(raw.slice(-1)) || 1)) / 2))]
    for (const a of candidates) if (distance(a,at) <= 185 && this.receive(a,this.heroes.get(a.id),id)) return
    this.place({id,charges:WC3_ITEMS[id].uses},at)
    if (this.w.sees(team,at)) this.w.setNote(team,'靠近战利品拾取 ' + itemLabel(id))
  }

  private nearby(a: Actor): Actor[] {
    if (this.lastTick !== this.w.tick || this.lastCount !== this.w.actors.length) {
      this.lastCount = this.w.actors.length
      this.vendors = this.w.actors.filter(b => shop(b.kind))
      this.lastTick = this.w.tick
    }
    return this.vendors.filter(b => canUseVendor(a,b,this.w))
  }

  actions(a: Actor,h: HeroState | undefined,out: HeroAction[]) {
    const w = this.w
    if (!isPresent(a) || a.timedLifeMax || a.burrowed) return
    const vendors = this.nearby(a)
    const add = (id:string, name:string, description:string, disabled?:string, cd = 0) =>
      out.push({id:'hero:' + id,name,description,disabled,cd,cost:0,targeting:'instant'})
    if (w.rules !== 'warcraft') {
      for (const v of vendors) if (v.team === NEUTRAL_TEAM && v.kind === 'wc3_ngad') {
        this.offerUnit(a,v,'wc3_nzep',add)
      }
      return
    }
    const shopOpen = vendors.some(v => stockItems(v.kind).length)
    const bag = h?.items ?? this.satchels.get(a.id) ?? []
    const slots = h ? 6 : bagSlots(a,w)
    const carry = slots > 0
    const full = bag.length >= slots
    if (carry || bag.length) {
      for (const drop of this.ground.values()) {
        if (!h && pickups.has(drop.item)) continue
        if (distance(a,drop) <= 185 && w.sees(a.team,drop)) {
          add('loot:'+drop.id,'拾取 '+ drop.name,'放入背包',full && !pickups.has(drop.item) ? '背包已满' : undefined)
        }
      }
      bag.forEach(({id,charges},index) => {
        const label = itemLabel(id)
        if (h && consumables.has(id)) {
          const cd = (a.abilityCds.get('item:' + id) ?? 0) / HZ
          const action = useTargets[id]
          const count = charges ? '剩余 ' + charges + ' 次' : '可反复使用'
          out.push({
            id:'hero:use:' + index + ':' + id, name:'使用 ' + label, ...action, targeting:action?.targeting ?? 'instant',
            description:action ? action.description + ' · ' + count : count,
            cost:0, cd, disabled:cd ? '冷却中' : undefined,
          })
        }
        out.push({id:'hero:give:' + index + ':' + id,name:'转交 ' + label,
          description:'选择附近的己方英雄或已研究背包的士兵',targeting:'unit',aim:'ally',range:185,cost:0,cd:0})
        add('drop:' + index + ':' + id,'放下 ' + label,'将物品放在脚下，其他部队也能拾取')
        if (shopOpen) add('sell:' + index + ':' + id, '出售 ' + label,'回收 ' + this.sellPrice(id,charges) + ' 主资源')
      })
    }
    if (!w.campaignHooks?.describeHeroView) {
      for (const v of vendors) {
        const offer = (id: string, name: string, cost: number, gas: number, problem?: string) => {
          const cooldown = this.stockWait(v.id,id)
          const reason = problem ?? (cooldown > 0 ? '等待到货' :
            w.money[a.team] < cost || w.gas[a.team] < gas ? '资源不足' : undefined)
          add('buy:' + v.id + ':' + id, name, price(cost,gas) + ' · ' + D[v.kind].name, reason,cooldown)
        }
        if (carry) {
          for (const id of stockItems(v.kind)) {
            const item = WC3_ITEMS[id]
            offer(id,'购买 ' + item.name,item.cost,item.gas,full ? '背包已满' : undefined)
          }
        }
        for (const kind of stockUnits(v.kind)) this.offerUnit(a,v,kind,add)
        if (v.team===NEUTRAL_TEAM && hasAbility(v,'Andt')) {
          const row=WC3_ABILITIES.Andt.levelStats[0]
          const gold=Number(row.data.A),radius=row.area*.375
          out.push({id:'hero:reveal:'+v.id+':Andt',indicatorId:'Andt',name:WC3_ABILITIES.Andt.name,
            description:price(gold,0)+' · 侦察指定区域 '+row.durationSec+' 秒，揭露隐形目标',
            cd:0,cost:0,targeting:'point',aim:'point',radius,disabled:w.money[a.team]<gold?'资源不足':undefined})
        }
      }
    }
  }

  private offerUnit(a:Actor,v:Actor,kind:Wc3Kind,
    add:(id:string,name:string,description:string,disabled?:string,cd?:number)=>void) {
    const w = this.w
    const spec = D[kind]
    const free = isHero(kind) && !this.hasHero(a.team)
    const cost = free ? 0 : spec.cost, gas = free ? 0 : spec.gas ?? 0
    const cooldown = this.stockWait(v.id,kind)
    const problem = !this.canTrain(a.team,kind) ? '已招募或需要升级主基地' :
      isHero(kind) && !w.actorsForTeam(a.team).some(b => b.ready && isAltar(b.kind)) ? '需要征召设施' :
      !hasSpace(w,a.team,kind) ? '人口不足' : cooldown > 0 ? '等待到货' :
      w.money[a.team] < cost || w.gas[a.team] < gas ? '资源不足' : undefined
    add('buy:' + v.id + ':' + kind,'雇佣 ' + spec.name,price(cost,gas) + ' · ' + D[v.kind].name,problem,cooldown)
  }

  private sellPrice(id: string,charges: number) {
    const item = WC3_ITEMS[id]
    const fraction = item.uses > 0 ? charges / item.uses : 1
    return Math.floor(item.cost * .5 * fraction)
  }

  private availability(vendor:number,id:string) {
    const queue = this.restocks.get(vendor + ':' + id)
    if (queue) return queue.filter(tick=>tick > this.w.tick)
    if (!isWc3Kind(id)) return []
    const stock = WC3_UNIT_SPECS[id]
    // Some neutral shops initially have only one of several potential hires.
    const pending:number[] = []
    for (let i=1;i<=stock.stockMax-stock.stockInitial;i++) {
      const tick = (stock.stockStartSec + stock.stockRegenSec*i) * HZ
      if (tick > this.w.tick) pending.push(tick)
    }
    return pending
  }

  private stockWait(vendor:number,id:string):number {
    const spec = isWc3Kind(id) ? WC3_UNIT_SPECS[id] : WC3_ITEMS[id]
    if (!spec) return Infinity
    const start = spec.stockStartSec * HZ
    if (start > this.w.tick) return Math.ceil((start-this.w.tick)/HZ)
    const pending = this.availability(vendor,id)
    if (pending.length < Math.max(1,spec.stockMax)) return 0
    return Math.ceil((pending[0]-this.w.tick)/HZ)
  }

  issue(a: Actor,h: HeroState | undefined,cmd: Command): boolean {
    const [,action,val,id] = cmd.ability!.split(':')
    const index = Number(val)
    const w = this.w
    if (w.rules !== 'warcraft') {
      const lab = w.find(index)
      if (action !== 'buy' || id !== 'wc3_nzep' || lab?.kind !== 'wc3_ngad' || lab.team !== NEUTRAL_TEAM) return false
    }
    if (action==='reveal' && id==='Andt') {
      const vendor=w.find(index)
      const row=WC3_ABILITIES.Andt.levelStats[0],gold=Number(row.data.A)
      if (!vendor || vendor.team!==NEUTRAL_TEAM || !hasAbility(vendor,id) || !canUseVendor(a,vendor,w) ||
          w.money[a.team]<gold || !Number.isFinite(cmd.x) || !Number.isFinite(cmd.y) ||
          cmd.x!<0 || cmd.y!<0 || cmd.x!>w.nav.width || cmd.y!>w.nav.height) return false
      w.money[a.team]-=gold
      const at={x:cmd.x!,y:cmd.y!},r=row.area*.375
      w.sweeps.push({...at,team:a.team,r,ticksLeft:row.durationSec*HZ,spellId:id})
      w.emitSpell(a,id,at,row.durationSec,r,undefined,'cast',at)
      return true
    }
    if (action === 'buy') {
      const vendor = w.find(index)
      if (!vendor || !canUseVendor(a,vendor,w) || this.stockWait(index,id)) return false
      let cost: number, gas: number, seconds: number
      if (isWc3Kind(id) && stockUnits(vendor.kind).includes(id)) {
        const at = recruitPoint(w,id,a.team,vendor,a)
        if (!at || !this.canTrain(a.team,id) || !hasSpace(w,a.team,id)) return false
        const free = isHero(id) && !this.hasHero(a.team)
        cost = free ? 0 : D[id].cost
        gas = free ? 0 : D[id].gas ?? 0
        seconds = WC3_UNIT_SPECS[id].stockRegenSec
        if (w.money[a.team] < cost || w.gas[a.team] < gas) return false
        const unit = w.add(id,a.team,at)
        w.emit('ready',unit)
      } else {
        if (!stockItems(vendor.kind).includes(id)) return false
        const item = WC3_ITEMS[id]
        cost = item.cost
        gas = item.gas
        seconds = item.stockRegenSec
        if (w.money[a.team] < cost || w.gas[a.team] < gas || !this.receive(a,h,id)) return false
      }
      w.money[a.team] -= cost
      w.gas[a.team] -= gas
      const selector=['Aneu','Ane2','Aall'].find(key=>hasAbility(vendor,key))
      if(selector)heroCue(w,vendor,selector,a,'recipient',.9,vendor)
      // Tavern heroes have no stock regeneration. Their per-player one-copy
      // constraint is already held by canTrain, including fallen heroes.
      if (seconds > 0) {
        const pending = this.availability(index,id)
        const next = (pending.at(-1) ?? w.tick) + HZ * seconds
        this.restocks.set(index + ':' + id,[...pending,next])
      }
      return true
    }
    if (action === 'loot') {
      const drop = this.ground.get(index)
      if (!drop || distance(a,drop) > 185 || !w.sees(a.team,drop) || !this.receive(a,h,drop.item,drop.charges)) return false
      this.ground.delete(index)
      return true
    }
    const bag = h?.items ?? this.satchels.get(a.id)
    if (!bag) return false
    const slot = bag[index]
    if (!slot || slot.id !== id) return false
    if (action === 'give' || action === 'drop') {
      if (action === 'give') {
        const other = w.find(cmd.target)
        if (!other || !other.ready || other.team !== a.team || other === a || !isPresent(other) ||
            distance(a,other) > 185 || !this.receive(other,this.heroes.get(other.id),id,slot.charges)) return false
      } else this.place(slot,a)
      bag.splice(index,1)
      if (h) refreshHero(a,h)
      return true
    }
    if (action === 'sell') {
      if (!this.nearby(a).some(v => stockItems(v.kind).length)) return false
      w.money[a.team] += this.sellPrice(id,slot.charges)
      bag.splice(index,1)
      if (h) refreshHero(a,h)
      return true
    }
    if (!h || action !== 'use' || !consumables.has(id) || a.abilityCds.has('item:' + id)) return false
    if (!this.use(a,h,id,cmd)) return false
    // Emit the catalogue ability only on successful use. The normal
    // visibility filter owns both endpoints, including for targeted items.
    const ability=WC3_ITEMS[id].abilities[0]
    const recipient=useTargets[id]?.targeting==='unit' && id!=='stel' ? w.find(cmd.target) : a
    if (ability && recipient && id!=='skul') heroCue(w,a,ability,recipient,id==='ritd'?'expire':'recipient',1.5)
    if (slot.charges > 0 && --slot.charges === 0) h.items.splice(index,1)
    a.abilityCds.set('item:' + id, HZ * itemCooldown(id))
    return true
  }

  private use(a: Actor, h: HeroState, id: string, cmd: Command) {
    if (useTargets[id] || id === 'sreg') return this.itemEffects.apply(a,id,cmd)
    const w = this.w
    const nearby = w.actors.filter(b => isPresent(b) && b.mobile && w.isAlly(a.team,b.team) && distance(a,b) < 220)
    switch (id) {
      case 'phea': case 'pghe':
        if (a.hp === a.maxHp) return false
        a.hp = Math.min(a.maxHp,a.hp + (id === 'pghe' ? 500 : 250))
        break
      case 'pman': case 'pgma':
        if (a.energy === a.maxEnergy) return false
        a.energy = Math.min(a.maxEnergy,a.energy + (id === 'pgma' ? 300 : 125))
        break
      case 'tret': h.ranks.clear(); h.points = h.level; break
      case 'shea':
        if (!nearby.some(b=>b.hp < b.maxHp)) return false
        for (const b of nearby) b.hp = Math.min(b.maxHp,b.hp + 150)
        break
      case 'sman': for (const b of nearby) b.energy = Math.min(b.maxEnergy,b.energy + 100); break
      case 'spro': for (const b of nearby) this.combat.protect(b,120,12); break
      case 'shas': for (const b of nearby) b.afterburnerTicks = 8 * HZ; break
      case 'pinv': a.fieldCloakTicks = 20 * HZ; break
      case 'pams': this.combat.antiMagic(a,15); break
      case 'pdiv': case 'pdi2': case 'pnvl': case 'pnvu': this.combat.immunity(a,id === 'pnvl' ? 5 : 10); break
      case 'mcri': return !!temporaryUnit(w,'sc2_observer',a.team,a,40)
      case 'rnec': return this.combat.raiseSkeletons(a,a)
      case 'dust': w.sweeps.push({team:a.team,x:a.x,y:a.y,r:315,ticksLeft:15 * HZ,spellId:'dust'}); break
      default: return false
    }
    w.emit('ready',a,undefined,'impact','heal')
    return true
  }

  step() {
    this.itemEffects.step()
    for (const [id,drop] of this.ground) if (drop.expires <= this.w.tick) this.ground.delete(id)
    for (const [key,stock] of this.restocks) {
      while (stock.length && stock[0] <= this.w.tick) stock.shift()
      if (!stock.length) this.restocks.delete(key)
    }
  }

  stateHash(h: number) {
    h = this.itemEffects.stateHash(hashMix(h,this.nextDrop))
    for (const [id,drop] of this.ground) {
      h = hashStr(hashMix(h,id),drop.item)
      h = hashMix(hashMix(h,drop.charges),drop.expires)
      h = hashMix(hashMix(h,Math.round(drop.x * 16)),Math.round(drop.y * 16))
    }
    for (const [id,bag] of this.satchels) {
      h = hashMix(h,id)
      for (const slot of bag) h = hashMix(hashStr(h,slot.id),slot.charges)
    }
    for (const [key,stock] of this.restocks) {
      h = hashStr(h,key)
      for (const t of stock) h = hashMix(h,t)
    }
    return h
  }
}
