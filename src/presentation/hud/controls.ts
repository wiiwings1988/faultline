import {D, type Entity, type Frame, type SkinMode} from '../../domain/shared.ts'
import {
  SC2_ABILITIES, SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, sc2PrereqMet,
} from '../../units/sc2-terran.ts'
import type {Control, HudView} from '../../application/contracts.ts'
import {icon} from './icons.ts'
import {glyph} from './glyphs.ts'
import {secondsToFull} from '../firebat-heat.ts'

export function key(id: string, name: string, tip: string, content: string, style = '', disabled = false): string {
  return '<button data-action="' + id + '" aria-label="' + name + '" data-tip="' + tip + '" class="' + style + '"' +
    (disabled ? ' disabled' : '') + '>' + content + '</button>'
}

export function reason(a: Control, frame: Frame, selection: readonly Entity[] = []): string {
  const owned = new Set(frame.entities.filter(e => e.team === 0 && (e.build ?? 1) >= 1).map(e => e.kind))
  const ups = new Set(frame.upgrades ?? [])

  if (a.id.startsWith('research:')) {
    const up = SC2_UPGRADES[a.id.slice(9)]
    if (!up) return ''
    if (up.prereqBuilding && !sc2PrereqMet([up.prereqBuilding], owned)) return '需' + D[up.prereqBuilding].name
    if (up.cost > frame.money) return '晶矿不足'
    if (up.gas > (frame.gas ?? 0)) return '瓦斯不足'
    return ''
  }

  if (a.id.startsWith('ability:')) {
    const abId = a.id.slice(8)
    const ab = SC2_ABILITIES[abId]
    if (!ab) return ''
    if (ab.reqUpgrade && !ups.has(ab.reqUpgrade)) return '需研发' + (SC2_UPGRADES[ab.reqUpgrade]?.name ?? ab.reqUpgrade)
    if (ab.reqBuilding && !sc2PrereqMet([ab.reqBuilding], owned)) return '需' + D[ab.reqBuilding].name
    if (selection.length > 0 && selection.every(u => (u.cooldowns?.[abId] ?? 0) > 0)) {
      return '冷却 ' + selection[0].cooldowns![abId] + 's'
    }
    if (ab.energy && selection.length > 0 && !selection.some(u => (u.energy ?? 0) >= ab.energy!)) return '能量不足'
    if (ab.id === 'morph_orbital' && frame.money < 150) return '晶矿不足'
    if (ab.id === 'morph_planetary' && (frame.money < 150 || (frame.gas ?? 0) < 150)) return '资源不足'
    if (ab.id === 'build_tech_lab' && (frame.money < 50 || (frame.gas ?? 0) < 25)) return '资源不足'
    if (ab.id === 'build_reactor' && (frame.money < 50 || (frame.gas ?? 0) < 50)) return '资源不足'
    return ''
  }

  if (!a.kind) return ''
  if (a.kind === 'ranger' && !owned.has('relay')) return '需供能塔'
  const d = D[a.kind]
  if (isSc2Kind(a.kind)) {
    const spec = SC2_TERRAN_STATS[a.kind]
    if (!sc2PrereqMet(spec.prereq, owned)) return '缺少前置建筑'
    if (spec.needsTechLab && a.id.startsWith('train:')) {
      const hasTl = selection.some(b => {
        if (b.addonId === undefined) return false
        const ad = frame.entities.find(x => x.id === b.addonId)
        return ad?.kind === 'sc2_tech_lab' && (ad.build ?? 1) >= 1
      })
      if (!hasTl) return '需科技实验室'
    }
    if (frame.pop + d.pop > frame.cap && d.pop) return '补给不足'
    if (d.cost > frame.money) return '晶矿不足'
    if (spec.gas > (frame.gas ?? 0)) return '瓦斯不足'
    return ''
  }
  if (a.kind === 'firebat' && frame.gas !== undefined && 25 > frame.gas) return '瓦斯不足'
  if (frame.pop + d.pop > frame.cap && d.pop) return '人口不足'
  return d.cost > frame.money ? (frame.gas !== undefined ? '晶矿不足' : '辉晶不足') : ''
}

function priceLabel(a: Control, isSc2: boolean): string {
  if (a.kind) {
    const m = D[a.kind].cost
    const g = isSc2Kind(a.kind) ? SC2_TERRAN_STATS[a.kind].gas : (isSc2 && a.kind === 'firebat' ? 25 : 0)
    return g > 0 ? `<small>${m}/${g}</small>` : `<small>${m}</small>`
  }
  if (a.id.startsWith('research:')) {
    const up = SC2_UPGRADES[a.id.slice(9)]
    if (up) return `<small>${up.cost}/${up.gas}</small>`
  }
  if (a.id === 'ability:morph_orbital') return '<small>150</small>'
  if (a.id === 'ability:morph_planetary') return '<small>150/150</small>'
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
): string {
  const lock = reason(a, frame, selection)
  const title = a.key + '　' + a.label + '　' + a.tip + (lock ? '　' + lock : '')
  const cdSec = a.id.startsWith('ability:') && selection.length > 0 ? selection[0]?.cooldowns?.[a.id.slice(8)] : undefined
  const cdBadge = cdSec ? `<em class="cd-tag">${cdSec}s</em>` : ''
  const price = priceLabel(a, frame.gas !== undefined)
  const picKey = (a.kind === 'sc2_marine' || a.kind === 'marine') ? a.kind : (a.kind ?? a.iconKey ?? a.id)
  const picture = icon(picKey, skinMode) || glyph(a.kind ?? a.id)
  return key(
    a.id,
    a.label,
    title,
    '<i>' + picture + '<kbd>' + a.key + '</kbd>' + price + cdBadge + '</i><span>' + a.label + '</span>',
    'tile' + (lock ? ' locked' : '') + (active ? ' active' : ''),
  )
}

const orders = [
  ['move', 'M', '移动'], ['stop', 'S', '停止'], ['advance', 'A', '攻击移动'],
  ['hold', 'D', '坚守'], ['army', 'F2', '全军'], ['workers', 'F3', '工程车'],
  ['firebat', 'F1', '火蝠'], ['bay', 'F4', '兵营/产线'], ['clear', 'Esc', '取消瞄准'],
]

export class CommandDeck {
  private signature = ''
  private root: HTMLElement
  private heatClock: HTMLElement | null = null
  constructor(root: HTMLElement) { this.root = root }

  private showTime(bats: HudView['selection']): void {
    if (!this.heatClock) return
    const times = bats.flatMap(e => e.firebat?.mode === 'push' ? [secondsToFull(e.firebat.heat)] : [])
    if (!times.length) return
    const first = Math.min(...times), last = Math.max(...times)
    const text = first === last ? '距满热 ' + first.toFixed(1) + ' 秒'
      : '距满热 ' + first.toFixed(1) + '–' + last.toFixed(1) + ' 秒'
    if (this.heatClock.textContent !== text) this.heatClock.textContent = text
  }

  render({actions, mode, frame, selection, skinMode}: HudView, status: string): void {
    const bats = selection.filter(e => e.firebat)
    const vent = !!bats.length && bats.every(e => e.firebat?.mode === 'vent')
    const next = [mode, vent, status, skinMode, ...actions.map(a => [a.id, a.label, reason(a, frame, selection)])].join()
    if (next === this.signature) return this.showTime(bats)
    this.signature = next
    const choices = actions.filter(
      a => a.kind || a.id === 'push' || a.id === 'rally' ||
        a.id.startsWith('ability:') || a.id.startsWith('research:') || a.id.startsWith('menu:') ||
        (a.id === 'clear' && (mode === 'menu:basic' || mode === 'menu:advanced')),
    )
    const dense = choices.length > 4
    let special = choices.map(a => tile(a, frame, mode === a.id, skinMode, selection)).join('')
    const ability = choices.find(a => a.id === 'push')
    if (ability && choices.length <= 2) {
      const title = vent ? '强制散热' : ability.label === '停火' ? '平推中 · Q 停火' : '定向平推 · Q'
      const hint = ability.label === '停火' ? '<span data-heat-clock></span>' : '<span>Q 停火　满热强制散热</span>'
      special += '<div class="hud-guide"><b>' + title + '</b><span>左键锁向　右键移动</span>' + hint + '</div>'
    } else if (!choices.length) {
      special = '<div class="hud-guide"><b>战斗指挥</b><span>' + (actions.length ? '右键下令　Shift 追加' : '点选或框选己方部队') + '</span></div>'
    }
    const keys = orders.map(([id, k, label], index) => {
      let a = actions.find(item => item.id === id)
      if (index === 2 && !a) a = actions.find(item => item.id === 'harvest')
      if (index === 7 && actions.some(item => item.id === 'patrol')) a = actions.find(item => item.id === 'patrol')
      if (index === 8 && !mode) a = actions.find(item => item.id === 'cancel')
      const action = a?.id ?? id, letter = a?.key ?? k, title = a?.label ?? label
      const disabled = !a && (index < 4 || id === 'clear' && !mode)
      const iconId = a?.iconKey ?? (action === 'workers' ? (frame.gas !== undefined ? 'scv' : 'worker') : action)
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
    const line = hint ? hint + '　左键指定 · 右键取消' : status || '战斗指挥　／　数字键选编队'
    this.root.innerHTML = '<div class="functions"><div class="special' + (dense ? ' dense' : '') + '">' + special + '</div><nav>' +
      key('production', '生产调度', '轻按 B 打开生产面板，按住 B 临时加造', '生产调度 <kbd>B</kbd>') +
      key('hq', '返回中枢', '空格　返回指挥中心', '基地 <kbd>空格</kbd>') + '</nav><div class="readout">' + line +
      '</div></div><div class="orders">' + keys + '</div>'
    this.heatClock = this.root.querySelector<HTMLElement>('[data-heat-clock]')
    this.showTime(bats)
  }
}
