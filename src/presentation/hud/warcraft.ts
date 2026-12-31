import {D, isOwnedByViewer, type Entity, type Frame, type HotkeyPreset, type RosterMode, type SkinMode} from '../../domain/shared.ts'
import {isWc3Race, WC3_ROSTERS} from '../../units/wc3-catalog.ts'
import type {Sc2Race} from '../../units/sc2-terran.ts'
import {healthColor} from '../health.ts'
import {icon} from './icons.ts'
import {glyph} from './glyphs.ts'

const lore = {
  wc_human:   {hall:'城镇大厅', production:'王国征召', title:'王国议事厅', worker:'农夫', craft:'农夫建造和维修，多名农夫可以协助施工。'},
  wc_orc:     {hall:'大厅', production:'氏族集结', title:'氏族议会', worker:'苦工', craft:'苦工施工时进入建筑，完工后再离开。'},
  wc_undead:  {hall:'大墓地', production:'亡者召唤', title:'幽冥议会', worker:'侍僧', craft:'侍僧召唤建筑后可以离开，普通建筑需要腐地。'},
  wc_nightelf:{hall:'生命之树', production:'古树唤醒', title:'月林议会', worker:'小精灵', craft:'小精灵建造古树会被消耗，部分古树可以拔根移动。'},
} as const

export function factionHud(race: Sc2Race) {
  return isWc3Race(race) ? lore[race] : undefined
}

function safe(text:string) {
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}

export function crosscraftHelp(race: Sc2Race, warcraft: boolean, preset: HotkeyPreset = 'grid') {
  const faction = factionHud(race)
  const common = [
    ['本局经济',warcraft ? '采集黄金和木材。已出场人口超过 50、80 时，采金分别保留 70%、40%。' :
      '采集晶矿和瓦斯，没有维护费、英雄和英雄物品。'],
    ['指令卡',warcraft ? '每页 4 列 3 行。技能与物品分开显示，点「更多」翻页。' :
      '每页 5 列 3 行，肖像在信息窗右侧。点「更多」翻页。'],
    ['常用键位',preset === 'standard' ? 'M 移动 / S 停止 / H 坚守 / P 巡逻 / A 攻击。' : warcraft
      ? 'Q 移动 / W 停止 / E 坚守 / R 攻击 / A 巡逻。下两排为 A S D F、Z C V B。'
      : 'Q 移动 / W 停止 / E 坚守 / R 巡逻 / T 攻击。下两排为 A S D F G、Z C V B N。'],
    ['英雄与物品',warcraft ? '点左侧英雄头像查看属性和经验。点「英雄技能」学习技能。左键使用物品，右键拿起后点地面放下、点友军转交或点商店出售。' : ''],
  ]
  if (faction) common.push([faction.worker, faction.craft])
  common.push(
    ['建造与生产','点选工人后打开建造菜单。按 ~ 进入生产调度，Backspace 切回主基地。'],
    ['选中与编队','左键点选或框选，右键下令。Ctrl + 数字保存编队，Shift + 数字增编，Tab 切换混编兵种。'],
    ['战斗指令','按卡片左上角键位施放技能，Esc 取消瞄准。空格定位战斗警报。F10 打开菜单，F12 查看手册。'],
    ['战术小地图','小地图右侧依次为战术信号、地形显示和敌我颜色。Alt 点击地图也能发信号。'],
  )
  return common.filter(([,text])=>text).map(([k,text])=>'<dt>'+k+'</dt><dd>'+text+'</dd>').join('')
}

function ratio(n:number,max:number) {
  return Math.max(0, Math.min(100, 100*n/Math.max(1,max))).toFixed(1)+'%'
}

function meter(kind:string,n:number,max:number) {
  return '<span class="wc-fill '+kind+'"><i style="width:'+ratio(n,max)+'"></i></span>'
}

// Keep the original button art independent of the condition colour.
export function wcPortrait(id:string,skin:SkinMode,roster?:RosterMode) {
  return '<span class="wc-portrait">'+(icon(id,skin,roster)||glyph('army'))+'</span>'
}

export function updateGroupHealth(rail:HTMLElement,groups:readonly {health:number}[]) {
  if (!groups.length) return
  rail.querySelectorAll<HTMLElement>('.wc-group-life').forEach((bar,index)=>{
    const {health}=groups[index]
    const width=ratio(health,1)
    const color=healthColor(health)
    if (bar.style.getPropertyValue('--hp')!==width) bar.style.setProperty('--hp',width)
    if (bar.style.getPropertyValue('--life')!==color) bar.style.setProperty('--life',color)
  })
}

export function heroRail(heroes:readonly Entity[],selected:Set<number>,frame:Frame,skin:SkinMode) {
  return heroes.map(e=>{
    const h=e.heroView!
    const name=safe(e.customName || D[e.kind].name)
    const status=h.points ? '<b>+'+h.points+'</b>' : ''
    return '<button class="rail-btn champion'+(selected.has(e.id)?' active':'')+'" data-action="focus:'+e.id+
      '" aria-label="选中'+name+'"><i>'+(icon(e.ugcIcon ?? e.kind,skin,frame.rosterMode)||icon(e.kind,skin,frame.rosterMode)||glyph('champion'))+
      '</i><kbd>'+h.level+'</kbd>'+status+meter('hp',e.hp,e.maxHp??D[e.kind].hp)+meter('mp',e.energy??0,e.maxEnergy??0)+'</button>'
  }).join('')
}

// Do not replace the button under the pointer on every mana regeneration tick.
export function updateHeroRail(rail:HTMLElement,heroes:readonly Entity[]) {
  if (!heroes.length) return
  rail.querySelectorAll<HTMLElement>('.champion').forEach((button,index)=>{
    const e=heroes[index]
    if (!e) return
    const hp=ratio(e.hp,e.maxHp??D[e.kind].hp), mp=ratio(e.energy??0,e.maxEnergy??0)
    if (button.dataset.hp!==hp) {
      button.dataset.hp=hp
      button.querySelector<HTMLElement>('.wc-fill.hp i')!.style.width=hp
    }
    if (button.dataset.mp!==mp) {
      button.dataset.mp=mp
      button.querySelector<HTMLElement>('.wc-fill.mp i')!.style.width=mp
    }
    const tip=(e.customName||D[e.kind].name)+' · '+e.heroView!.level+' 级　生命 '+Math.ceil(e.hp)+'　法力 '+Math.floor(e.energy??0)
    if (button.dataset.tip!==tip) button.dataset.tip=tip
  })
}

export function renderBagSlots(e:Entity | undefined,frame:Frame,skin:SkinMode,mode:string):string | undefined {
  const h=e?.heroView
  if (!e || frame.rules!=='warcraft' || !isOwnedByViewer(e.team,frame) || !h?.bag) return
  const bag=h.bag
  return Array.from({length:bag.capacity},(_,index)=>{
    const item=bag.slots[index]
    if (!item) return '<span class="bag-slot vacant" aria-label="空格"></span>'
    const use=h.actions.find(action=>action.id==='hero:use:'+index+':'+item.id)
    const carrying=mode==='bag:carry:'+index
    const label=safe(h.inventory?.[index] || item.id)
    const cd=use?.cd ? '<em>'+Math.ceil(use.cd)+'s</em>' : ''
    const stack=item.charges>1 ? '<b>'+item.charges+'</b>' : ''
    const inner=(icon(item.id,skin,frame.rosterMode)||glyph('satchel'))+stack+cd
    const carryHint=' · 右键拿起（点地面放下 / 点友军转交 / 点商店出售）'
    if (!use) {
      const tip=label+(h.level?' · 被动装备':'')+carryHint
      return '<span class="bag-slot'+(carrying?' carrying active':'')+'" data-bag-slot="'+index+'" data-tip="'+tip+'">'+inner+'</span>'
    }
    const action=carrying ? ('bag:carry:'+index) : ('ability:'+use.id)
    const tip=safe(use.name+'　'+(use.disabled||use.description))+carryHint
    return '<button class="bag-slot'+(mode==='ability:'+use.id?' active':'')+(carrying?' carrying active':'')+
      '" data-bag-slot="'+index+'" data-action="'+action+
      '" data-tip="'+tip+'" aria-label="'+safe(use.name)+'"'+(use.disabled && !carrying?' disabled':'')+'>'+inner+'</button>'
  }).join('')
}

// HUD controls are derived solely from the owner's current snapshot.
// Passive items and items carried by ordinary units have no use action.
export function heroDetails(
  e:Entity,frame:Frame,skin:SkinMode,mode:string,normal:string,externalBag=false,
):string | undefined {
  const h=e.heroView
  if (frame.rules!=='warcraft' || !isOwnedByViewer(e.team,frame) || !h || (!h.level && !h.bag)) return
  if (externalBag && !h.level) return
  const a=h.attributes
  const start=h.levelStartXp??0, xp=h.xp??0
  const progress=h.nextXp ? meter('xp',xp-start,h.nextXp-start) : ''
  const stats=a ? '<div class="wc-attributes"><span>力 '+a.strength+'</span><span>敏 '+a.agility+'</span><span>智 '+a.intellect+'</span></div>' : ''
  const mana=e.maxEnergy ? '<div>法力 '+Math.floor(e.energy??0)+' / '+e.maxEnergy+'</div>'+meter('mp',e.energy??0,e.maxEnergy) : ''
  const details=h.level ? '<strong>'+h.level+' 级　技能点 '+(h.points??0)+'</strong><div>经验 '+
    (h.nextXp ? xp+' / '+h.nextXp : '已满级')+'</div>'+progress+mana+stats :
    '<strong>随身背包</strong><div>'+safe(normal)+'</div>'+mana
  const items=!externalBag ? renderBagSlots(e,frame,skin,mode) : undefined
  return '<div class="hero-sheet"><div class="hero-lines">'+details+'</div>'+
    (items ? '<div class="wc-inventory" aria-label="背包">'+items+'</div>' : '')+'</div>'
}

export function defaultWcIcon(race:Sc2Race) {
  return isWc3Race(race) ? WC3_ROSTERS[race].base : undefined
}
