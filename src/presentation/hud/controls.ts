import {D, isFactionBase, trainingCost, trainingFood, trainingGas, type Entity, type Frame, type Kind, type Sc2Race, type SkinMode} from '../../domain/shared.ts'
import {wc3PkbButton} from '../models/wc3/assets.ts'
import {isWc3Kind, isWc3Race, WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {
  missingResearch, wcEvolutionCost, SC2_ABILITIES, SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, isSc2ProtossKind, isSc2ZergKind, sc2PrereqMet,
} from '../../units/sc2-terran.ts'
import type {Control, HudView} from '../../application/contracts.ts'
import {icon} from './icons.ts'
import {glyph} from './glyphs.ts'
import {commandMark, commandPictureKey, itemSlot} from './wc-command-art.ts'
import {secondsToFull} from '../firebat-heat.ts'
import wcAutocast from '../../../assets/hud/autocast/wc3.webp'
import scAutocast from '../../../assets/hud/autocast/sc2.webp'

function escapeHtmlAttr(s: string): string {
  return s.replace(/[&<>"']/g, ch =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}

export function key(id: string, name: string, tip: string, content: string, style = '', disabled = false): string {
  return '<button data-action="' + escapeHtmlAttr(id) + '" aria-label="' + escapeHtmlAttr(name) +
    '" data-tip="' + escapeHtmlAttr(tip) + '" class="' + style + '"' +
    (disabled ? ' disabled' : '') + '>' + content + '</button>'
}

type FrameControlIndex = {
  owned: Set<string>
  ups: Set<string>
  byId: Map<number, Entity>
}
const frameControlCache = new WeakMap<Frame, FrameControlIndex>()

function controlIndexFor(frame: Frame): FrameControlIndex {
  let cached = frameControlCache.get(frame)
  if (cached) return cached
  const owned = new Set<string>()
  if (frame.rules) owned.add('rule:' + frame.rules)
  const byId = new Map<number, Entity>()
  for (let i = 0; i < frame.entities.length; i++) {
    const e = frame.entities[i]
    byId.set(e.id, e)
    if (e.team === (frame.viewerTeam ?? 0) && (e.build ?? 1) >= 1) owned.add(e.kind)
  }
  const ups = new Set<string>(frame.upgrades ?? [])
  cached = {owned, ups, byId}
  frameControlCache.set(frame, cached)
  return cached
}

export function reason(a: Control, frame: Frame, selection: readonly Entity[] = []): string {
  const primary = frame.rules === 'warcraft' ? '黄金不足' : '晶矿不足'
  const secondary = frame.rules === 'warcraft' ? '木材不足' : '瓦斯不足'
  if (a.disabledReason) return a.disabledReason
  const {owned, ups, byId} = controlIndexFor(frame)
  const freeTech = Boolean(frame.cheats?.freeTech)
  const ignoreSupply = Boolean(frame.cheats?.ignoreSupply)
  const freeCast = Boolean(frame.cheats?.freeCast)

  if (a.id.startsWith('research:')) {
    const up = SC2_UPGRADES[a.id.slice(9)]
    if (!up) return ''
    const requirement = missingResearch(up,owned,ups)
    if (!freeTech && requirement) return requirement
    if (up.cost > frame.money) return primary
    if (up.gas > (frame.gas ?? 0)) return secondary
    return ''
  }

  if (a.id.startsWith('ability:evolve:') && selection.length) {
    const next = a.id.slice('ability:evolve:'.length)
    const from = selection[0]
    const price = wcEvolutionCost(from.kind,next,frame.rules)
    if (!price || !isSc2Kind(next)) return '无法升级'
    if (from.research || from.queue?.length || from.morphTarget) return '建筑正忙'
    const required = SC2_TERRAN_STATS[next].prereq ?? []
    const missing = required.filter(k=>!sc2PrereqMet([k],owned))
    if (missing.length) return '需要' + missing.map(k=>D[k].name).join('、')
    if (price.cost > frame.money) return primary
    if (price.gas > (frame.gas ?? 0)) return secondary
    return ''
  }
  if (a.id.startsWith('ability:')) {
    const abId = a.id.slice(8)
    const ab = SC2_ABILITIES[abId]
    if (!ab) return ''
    if (!freeTech && ab.reqUpgrade && !ups.has(ab.reqUpgrade)) return '需研发' + (SC2_UPGRADES[ab.reqUpgrade]?.name ?? ab.reqUpgrade)
    if (!freeTech && ab.reqBuilding && !sc2PrereqMet([ab.reqBuilding], owned)) return '需' + D[ab.reqBuilding].name
    if (!freeCast && a.cooldownSeconds) return '冷却 ' + a.cooldownSeconds + 's'
    if (!freeCast && a.energyShortfall) return '能量不足'
    if (ab.id === 'morph_orbital' && frame.money < 150) return primary
    if (ab.id === 'morph_planetary' && (frame.money < 150 || (frame.gas ?? 0) < 150)) return '资源不足'
    if (ab.id === 'build_tech_lab' && (frame.money < 50 || (frame.gas ?? 0) < 25)) return '资源不足'
    if (ab.id === 'build_reactor' && (frame.money < 50 || (frame.gas ?? 0) < 50)) return '资源不足'
    return ''
  }

  if (!a.kind) return ''
  if (!freeTech && a.kind === 'ranger' && !owned.has('relay')) return '需供能塔'
  const d = D[a.kind]
  if (isSc2Kind(a.kind)) {
    const spec = SC2_TERRAN_STATS[a.kind]
    if (!freeTech && !sc2PrereqMet(spec.prereq, owned)) {
      const missing = (spec.prereq ?? []).filter(req => !sc2PrereqMet([req], owned))
      return missing.length ? '需' + missing.map(k => D[k]?.name ?? k).join(' / ') : '缺少前置建筑'
    }
    if (!freeTech && spec.needsTechLab && (a.id.startsWith('train:') || a.id.startsWith('production:train:'))) {
      const hasTl = selection.some(b => {
        if (b.addonId === undefined) return false
        const ad = byId.get(b.addonId)
        return ad?.kind === 'sc2_tech_lab' && (ad.build ?? 1) >= 1
      })
      if (!hasTl) return '需加挂科技实验室'
    }
    if (!ignoreSupply && frame.pop + trainingFood(a.kind) > frame.cap && d.pop) return frame.rules === 'warcraft' ? '食物不足' : '补给不足'
    if (frame.rules === 'warcraft' && (a.id.startsWith('train:') || a.id.startsWith('production:train:')) && selection[0]?.firstHeroFree) return ''
    if (trainingCost(a.kind,frame.rules) > frame.money) return primary
    if (trainingGas(a.kind,frame.rules) > (frame.gas ?? 0)) return secondary
    return ''
  }
  if (frame.gas !== undefined && trainingGas(a.kind,frame.rules) > frame.gas) return secondary
  if (!ignoreSupply && frame.pop + d.pop > frame.cap && d.pop) return frame.rules === 'warcraft' ? '食物不足' : '人口不足'
  return trainingCost(a.kind,frame.rules) > frame.money ? (frame.gas !== undefined ? primary : '辉晶不足') : ''
}

const heroLabels: Record<string,string> = {
  use:'使用', drop:'放下', give:'转交', sell:'出售', buy:'购买', loot:'拾取', learn:'学习',
  revive:'复活', awaken:'酒馆复活', auto:'自动',
}

function priceLabel(a: Control, frame: Frame, selection: readonly Entity[] = []): string {
  const isSc2 = frame.gas !== undefined
  if (a.id.startsWith('ability:hero:')) {
    const operation = a.id.split(':')[2]
    const label = heroLabels[operation]
    if (label) return '<small class="count-tag">' + label + (itemSlot(a) ?? '') + '</small>'
  }
  if (a.id.startsWith('menu:hero:')) return '<small class="count-tag">翻页</small>'
  if (a.badge !== undefined) {
    return `<small class="count-tag">${a.badge}</small>`
  }
  if (a.id.startsWith('ability:evolve:') && selection.length) {
    const next = a.id.slice('ability:evolve:'.length)
    const price = wcEvolutionCost(selection[0].kind, next, frame.rules)
    if (price) return price.gas > 0 ? `<small>${price.cost}/${price.gas}</small>` : `<small>${price.cost}</small>`
  }
  if (a.kind) {
    const m = trainingCost(a.kind,frame.rules)
    const g = isSc2 ? trainingGas(a.kind,frame.rules) : D[a.kind].gas ?? 0
    return g > 0 ? `<small>${m}/${g}</small>` : `<small>${m}</small>`
  }
  if (a.id.startsWith('research:')) {
    const up = SC2_UPGRADES[a.id.slice(9)]
    if (up) return up.gas > 0 ? `<small>${up.cost}/${up.gas}</small>` : `<small>${up.cost}</small>`
  }
  if (a.id === 'ability:morph_orbital') return '<small>150</small>'
  if (a.id === 'ability:morph_planetary') return '<small>150/150</small>'
  if (a.id === 'ability:morph_lair') return '<small>150/100</small>'
  if (a.id === 'ability:morph_hive') return '<small>200/150</small>'
  if (a.id === 'ability:morph_greater_spire') return '<small>100/150</small>'
  if (a.id === 'ability:build_tech_lab') return '<small>50/25</small>'
  if (a.id === 'ability:build_reactor') return '<small>50/50</small>'
  return ''
}

export function tile(
  a: Control,
  frame: Frame,
  active = false,
  skinMode: SkinMode = 'custom',
  selection: readonly Entity[] = [],
  extraBadge = '',
): string {
  const lock = reason(a, frame, selection)
  const slot = itemSlot(a)
  const title = a.key + '　' + a.label + (slot ? '（背包 ' + slot + '）' : '') + '　' + a.tip + (lock ? '　[' + lock + ']' : '')
  const cdSec = a.cooldownSeconds
  const cdBadge = cdSec ? `<em class="cd-tag">${cdSec}s</em>` : extraBadge
  const price = priceLabel(a, frame, selection)
  const picKey = commandPictureKey(a,frame)
  const fallback = a.id.startsWith('ability:hero:loot:') ? 'satchel' : a.kind ?? a.id
  const picture = a.id === 'heal'
    ? (a.autocastFamily === 'starcraft' ? icon('medivac_heal',skinMode,frame.rosterMode) : glyph('heal'))
    : icon(picKey, skinMode, frame.rosterMode) || glyph(fallback)
  const status = a.autocast === undefined ? '' : a.autocast ? '，自动施法已开启' : '，自动施法已关闭'
  const autoArt = a.autocast && a.autocastFamily
    ? '<img class="autocast-art ' + a.autocastFamily + '" alt="" aria-hidden="true" src="' +
      (a.autocastFamily === 'warcraft' ? wcAutocast : scAutocast) + '">' : ''
  return key(
    a.id,
    a.label + status,
    title,
    '<i>' + picture + autoArt + '<kbd>' + a.key.replace('Shift+', '⇧') + '</kbd>' + price + cdBadge + commandMark(a) + '</i><span>' + escapeHtmlAttr(a.label) + '</span>',
    'tile' + (lock ? ' locked' : '') + (active ? ' active' : ''),
  )
}

const legacyOrders = [
  ['move', 'M', '移动'], ['stop', 'S', '停止'], ['advance', 'A', '攻击移动'],
  ['hold', 'D', '坚守'], ['army', 'F2', '全军'], ['workers', 'F3', '工程车'],
  ['firebat', 'F1', '火蝠'], ['bay', 'F4', '兵营/产线'], ['clear', 'Esc', '取消瞄准'],
] as const

const SC2_TACTICAL_ORDER_IDS = new Set(['move', 'stop', 'hold', 'patrol', 'advance', 'rally', 'cancel', 'clear'])

// Session publishes the controls for exactly one page, already projected to
// this match's grid. The legacy unpositioned cards can fill vacant cells.
function cardGrid(actions: readonly Control[], cols: 4 | 5) {
  const cells = new Array<Control | undefined>(cols * 3).fill(undefined)
  const unplaced: Control[] = []
  for (const action of actions) {
    const slot = action.slot ?? ((action.id === 'clear' || action.id === 'cancel') ? cells.length - 1 : -1)
    if (slot >= 0 && slot < cells.length && !cells[slot]) cells[slot] = action
    else unplaced.push(action)
  }
  for (const action of unplaced) {
    const slot = cells.indexOf(undefined)
    if (slot < 0) throw Error('Unpaged command card')
    cells[slot] = action
  }
  return cells
}

export class CommandDeck {
  private signature = ''
  private root: HTMLElement
  private heatClock: HTMLElement | null = null
  constructor(root: HTMLElement) {
    this.root = root
    const art=wc3PkbButton
    if (!art || root.ownerDocument.getElementById('wc-pkb-command')) return
    const style=root.ownerDocument.createElement('style')
    style.id='wc-pkb-command'
    const keys=art.opacity.map((alpha,i)=>`${100*i/art.opacity.length}%{opacity:${alpha}}`).join('')
    style.textContent=`@keyframes wc-pkb-pulse{${keys}100%{opacity:0}}
      #hud .wc3-card-grid .tile.active:not(.locked) > i::after {
        content:"";position:absolute;inset:0;pointer-events:none;
        background:center/100% 100% no-repeat url("data:image/png;base64,${art.png}");
        animation:wc-pkb-pulse ${art.opacity.length/art.fps}s linear infinite;
        mix-blend-mode:screen;filter:brightness(${art.brightness});
      }`
    root.ownerDocument.head.appendChild(style)
  }

  private showTime(bats: HudView['selection']): void {
    if (!this.heatClock) return
    const times = bats.flatMap(e => e.firebat?.mode === 'push' ? [secondsToFull(e.firebat.heat)] : [])
    if (!times.length) return
    const first = Math.min(...times), last = Math.max(...times)
    const compact = this.heatClock.classList.contains('cd-tag')
    const text = compact
      ? first.toFixed(1) + 's'
      : first === last
        ? '距满热 ' + first.toFixed(1) + ' 秒'
        : '距满热 ' + first.toFixed(1) + '–' + last.toFixed(1) + ' 秒'
    if (this.heatClock.textContent !== text) this.heatClock.textContent = text
  }

  render({
    actions, mode, frame, selection, skinMode, scenario, playerRace, hotkeyPreset, activeSubgroup, subgroupCount, commandCard,
  }: HudView, status: string): void {
    const isSc2 = scenario === 'sc2'
    const preset = hotkeyPreset ?? 'grid'
    const selfTeam = frame.viewerTeam ?? 0
    const allies = isSc2 ? frame.entities.filter(e => e.team === selfTeam) : []
    const baseHall = allies.find(e => isFactionBase(e.kind))
    const hallWcRace = baseHall && isWc3Kind(baseHall.kind) ? WC3_UNIT_SPECS[baseHall.kind].race : undefined
    const race: Sc2Race = isSc2
      ? (frame.playerRace ?? playerRace ?? hallWcRace ?? (allies.some(e => isSc2ZergKind(e.kind)) ? 'zerg' : allies.some(e => isSc2ProtossKind(e.kind)) ? 'protoss' : 'terran'))
      : 'terran'
    const wcRace = isWc3Race(race) ? race : undefined
    const bats = selection.filter(e => e.firebat)
    const vent = !!bats.length && bats.every(e => e.firebat?.mode === 'vent')
    const lead = selection.find(e => e.kind === activeSubgroup) ?? selection[0]
    const leadPassives = lead?.heroView?.passives
    const next = [
      race, frame.rules, isSc2, preset, activeSubgroup, subgroupCount, mode, vent, status, skinMode, frame.rosterMode,
      lead?.kind, lead?.team, lead?.ugcRawcode,
      ...(leadPassives?.map(p => `${p.id}:${p.level}`) ?? []),
      ...actions.map(a => [a.id, a.key, a.label, a.slot, a.badge, commandPictureKey(a,frame), a.cooldownSeconds, a.autocast, reason(a, frame, selection)]),
    ].join()
    if (next === this.signature) return this.showTime(bats)
    this.signature = next

    // Unified single Command Card at the bottom-right corner (4x3=12 for Warcraft, 5x3=15 for StarCraft)
    if (isSc2) {
      const cols = commandCard?.columns ?? (frame.rules === 'warcraft' ? 4 : 5)
      const grid = cardGrid(actions, cols)
      const passiveBySlot = new Map<number, NonNullable<typeof leadPassives>[number]>()
      if (!mode && leadPassives?.length && lead?.team===selfTeam && !lead.ugcRawcode) {
        // Respect the fixed command slots first. Learned passives with no
        // native Buttonpos can use remaining cells, never active orders.
        const spare:NonNullable<typeof leadPassives>=[]
        for (const [i,p] of leadPassives.entries()) {
          const slot=commandCard?.passiveSlots?.[i] ?? -1
          if (slot>=0 && slot<grid.length && !grid[slot] && !passiveBySlot.has(slot))
            passiveBySlot.set(slot,p)
          else spare.push(p)
        }
        for(let i=0;i<grid.length && spare.length;i++)
          if(!grid[i] && !passiveBySlot.has(i))passiveBySlot.set(i,spare.shift()!)
      }
      const pushingFirebat = bats.some(e => e.firebat?.mode === 'push')
      const gridHtml = grid.map((cell, slotIdx) => {
        if (!cell) {
          const pas = passiveBySlot.get(slotIdx)
          if (pas) {
            const pPic = icon(pas.icon ?? pas.id, skinMode, frame.rosterMode) || glyph('champion')
            const pTip = pas.level>0 ? `${pas.name}（等级 ${pas.level} · 被动）　${pas.description}` :
              `${pas.name}（被动）　${pas.description}`
            return '<span class="tile passive-tile" data-passive="' + escapeHtmlAttr(pas.id) + '" data-tip="' + escapeHtmlAttr(pTip) +
              '" aria-label="' + escapeHtmlAttr(pas.name) + '"><i>' + pPic +
              '<small class="count-tag">被动</small></i><span>' + escapeHtmlAttr(pas.name) + '</span></span>'
          }
          return '<span class="card-slot-empty" aria-hidden="true"></span>'
        }
        if (SC2_TACTICAL_ORDER_IDS.has(cell.id)) {
          const baseAction = cell.id === 'clear' ? 'cancel' : cell.id
          const wcIconId = wcRace
            ? (baseAction === 'rally' ? `wc_action:rally-${wcRace}` : `wc_action:${baseAction}`)
            : undefined
          const fallbackIconId = cell.iconKey ?? baseAction
          const picture = (wcIconId && icon(wcIconId, skinMode, frame.rosterMode)) ||
            icon(fallbackIconId, skinMode, frame.rosterMode) ||
            glyph(baseAction)
          const tip = cell.key + '　' + cell.label + (cell.tip ? '　' + cell.tip : '')
          return key(
            cell.id,
            cell.label,
            tip,
            '<i>' + picture + '<kbd>' + cell.key.replace('Shift+', '⇧') + '</kbd></i><span>' + escapeHtmlAttr(cell.label) + '</span>',
            'tile' + (cell.id === mode ? ' active' : ''),
          )
        }
        const heatBadge = cell.id === 'push' && pushingFirebat ? '<em class="cd-tag" data-heat-clock></em>' : ''
        return tile(cell, frame, mode === cell.id, skinMode, selection, heatBadge)
      }).join('')

      const fnCls = cols === 4 ? 'functions sc2-functions wc3-functions' : 'functions sc2-functions'
      const gridCls = cols === 4 ? 'sc2-card-grid wc3-card-grid' : 'sc2-card-grid'
      this.root.innerHTML = '<div class="' + fnCls + '"><div class="' + gridCls + '">' +
        gridHtml + '</div></div>'
      this.heatClock = this.root.querySelector<HTMLElement>('[data-heat-clock]')
      this.showTime(bats)
      return
    }

    // Legacy Faultline Training / Classic HUD branch (kept untouched for regression suites)
    const choices = actions.filter(
      a => a.kind || a.id === 'push' || a.id === 'heal' || a.id === 'rally' ||
        a.id.startsWith('ability:') || a.id.startsWith('research:') || a.id.startsWith('menu:') ||
        (a.id === 'clear' && (mode === 'menu:basic' || mode === 'menu:advanced')),
    )
    const dense = choices.length > 4
    let special = choices.map(a => tile(a, frame, mode === a.id, skinMode, selection)).join('')
    const ability = choices.find(a => a.id === 'push')
    const cmdTitle = '战斗指挥'
    const holdKey = actions.find(a => a.id === 'hold')?.key ?? 'D'
    if (ability && choices.length <= 2) {
      const title = vent ? '强制散热' : ability.label === '停火' ? `平推中 · ${ability.key} 停火` : `定向平推 · ${ability.key}`
      const hint = ability.label === '停火' ? '<span data-heat-clock></span>' : `<span>${ability.key} 停火　满热强制散热</span>`
      special += '<div class="hud-guide"><b>' + title + '</b><span>左键锁向　右键移动</span>' + hint + '</div>'
    } else if (choices.length === 1 && choices[0].id === 'heal') {
      special += '<div class="hud-guide"><b>自动治疗</b><span>右键友军优先救治</span><span>' + holdKey + ' 坚守　原地治疗</span></div>'
    } else if (!choices.length) {
      special = '<div class="hud-guide"><b>' + cmdTitle + '</b><span>' + (actions.length ? '右键下令　Shift 追加' : '点选或框选己方部队') + '</span></div>'
    }
    const workerLabel = '工程车'
    const workerIconKey = frame.gas !== undefined ? 'scv' : 'worker'
    const bayLabel = '兵营/产线'
    const prodBtnLabel = '生产调度'
    const hqBtnLabel = '基地'

    const keys = legacyOrders.map(([id, k, label], index) => {
      let a = actions.find(item => item.id === id)
      if (index === 2 && !a) a = actions.find(item => item.id === 'harvest')
      if (index === 7 && actions.some(item => item.id === 'patrol')) a = actions.find(item => item.id === 'patrol')
      if (index === 8 && !mode) a = actions.find(item => item.id === 'cancel')
      const fallbackLabel = id === 'workers' ? workerLabel : id === 'bay' ? bayLabel : label
      const action = a?.id ?? id, letter = a?.key ?? k, title = a?.label ?? fallbackLabel
      const disabled = !a && (index < 4 || id === 'clear' && !mode)
      const iconId = a?.iconKey ?? (action === 'workers' ? workerIconKey : action)
      return key(
        action,
        title,
        letter + '　' + title + (a ? '　' + a.tip : ''),
        '<i>' + (icon(iconId, skinMode) || glyph(action)) + '</i><kbd>' + letter + '</kbd>',
        'order' + (a?.id === mode ? ' active' : ''),
        disabled,
      )
    }).join('')

    const hint = actions.find(a => a.id === mode)?.label
    const line = hint ? hint + '　左键指定 · 右键取消' : status || `${cmdTitle}　／　数字键选编队`
    const prodButton = key('production', prodBtnLabel, '轻按 B 打开' + prodBtnLabel + '面板，按住 B 临时加造', prodBtnLabel + ' <kbd>B</kbd>')
    const hqButton = key('hq', '返回' + hqBtnLabel, '空格　返回指挥中心', hqBtnLabel + ' <kbd>空格</kbd>')

    this.root.innerHTML = '<div class="functions"><div class="special' + (dense ? ' dense' : '') + '">' + special + '</div><nav>' +
      prodButton + hqButton + '</nav><div class="readout">' + line +
      '</div></div><div class="orders">' + keys + '</div>'
    this.heatClock = this.root.querySelector<HTMLElement>('[data-heat-clock]')
    this.showTime(bats)
  }
}
