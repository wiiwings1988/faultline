import {D, HZ, isGasExtractorKind, type Entity, type SkinMode} from '../../domain/shared.ts'
import {SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind} from '../../units/sc2-terran.ts'
import type {HudView} from '../../application/contracts.ts'
import firebatReel from '../../../assets/units/firebat/07/portrait.webp'
import marineReel from '../../../assets/units/marine/08/portrait.webp'
import {glyph} from './glyphs.ts'
import {icon, resolveWireframeUrl} from './icons.ts'
import {wire} from './scanner.mjs'
import {healthColor} from '../health.ts'
import {heatBar, heatPercent, isRedHot} from '../firebat-heat.ts'

const descriptions: Record<string, string> = {
  hq: '生产采掘车，接收辉晶', bay: '生产作战单位', turret: '自动拦截进入射程的敌军',
  relay: '增加人口上限，解锁游隼战车', ore: '选中采掘车后右键采集',
  worker: '采集辉晶或建造设施', ranger: '后排远程支援', striker: '前排近战拦截',
  firebat: '普攻移动即停，平推可移动',
  marine: '已装备战斗护盾，机枪远程射击',
}
const orders: Record<string, string> = {
  harvest: '采集', return_cargo: '送回资源', build: '施工', hold: '坚守', advance: '推进', attack: '交战', move: '移动',
  patrol: '巡逻', repair: '维修', load: '装载', morph: '变形/升级', research: '研发',
}
const bands = {
  idle: [0, 24], basic: [24, 8], push: [32, 12], vent: [44, 24],
  ready: [0, 32], march: [32, 8], salvo: [40, 12],
} as const
const percent = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 100) + '%'

const status = (e: Entity) => {
  if (e.team !== 0) return e.team === 1 ? '敌方' : '中立'
  if ((e.build ?? 1) < 1) {
    if (e.started === false) return '待建'
    if (e.halted) return '暂停'
    return isSc2ProtossKind(e.kind) ? '折跃' : isSc2ZergKind(e.kind) ? '变异' : '施工'
  }
  if (e.powered === false) return '断电'
  if (e.order === 'morph') return '改造'
  if (e.research) return '研发'
  if (e.queue?.length) return '生产'
  if (e.cloaked) return '隐形'
  if (e.burrowed) return '潜地'
  if (e.stimmed) return '兴奋剂'
  if (e.firebat?.mode === 'vent') return '散热'
  if (e.firebat?.mode === 'push') return '平推'
  if (e.firebat?.mode === 'basic') return '连喷'
  return orders[e.order ?? ''] ?? '就绪'
}

/** Supports Firebat 07 & Marine 08 baked 16-column atlases, Striker wireframe, and SC2 dynamic wireframes. */
class Portrait {
  private readonly firebatImg = new Image()
  private readonly marineImg = new Image()
  private image = this.firebatImg
  private screen: HTMLElement
  private canvas: HTMLCanvasElement
  private mode = ''
  private born = 0
  private index = -1
  private identity = ''

  constructor(screen: HTMLElement) {
    this.screen = screen
    this.canvas = screen.querySelector('canvas')!
    this.firebatImg.onload = this.marineImg.onload = () => this.paint()
    this.firebatImg.src = firebatReel
    this.marineImg.src = marineReel
  }
  private paint(): void {
    const n = this.index
    if (!this.mode || n < 0 || !this.image.complete || !this.image.naturalWidth) return
    const ctx = this.canvas.getContext('2d')!
    ctx.clearRect(0, 0, 128, 128)
    ctx.drawImage(this.image, n % 16 * 128, Math.floor(n / 16) * 128, 128, 128, 0, 0, 128, 128)
  }
  render(e: Entity | undefined, tick: number, skinMode: SkinMode): void {
    const useCustomFirebatAtlas = (e?.kind === 'firebat' || e?.kind === 'sc2_firebat') && skinMode === 'custom'
    const useCustomMarineAtlas = (e?.kind === 'marine' || e?.kind === 'sc2_marine') && skinMode === 'custom'
    const wfUrl = e ? resolveWireframeUrl(e.kind, skinMode, e.wireframeKey) : undefined
    const identity = `${e?.id}:${e?.kind}:${e?.team}:${skinMode}:${e?.wireframeKey ?? ''}`
    if (identity !== this.identity) {
      this.identity = identity
      this.screen.dataset.team = String(e?.team ?? 0)
      this.canvas.hidden = !useCustomFirebatAtlas && !useCustomMarineAtlas && e?.kind !== 'striker'
      this.image = useCustomMarineAtlas ? this.marineImg : this.firebatImg
      const slot = this.screen.querySelector('i')!
      if (this.canvas.hidden) {
        if (wfUrl) {
          slot.innerHTML = `<img class="tile-art sc2-wireframe" alt="" src="${wfUrl}">`
        } else {
          slot.innerHTML = (e?.team === 0 && icon(e.kind, skinMode)) || glyph(e?.kind ?? 'logo')
        }
      } else {
        slot.innerHTML = ''
      }
      this.index = -1
      this.mode = ''
    }
    if (this.canvas.hidden) {
      if (e && wfUrl) {
        const wfImg = this.screen.querySelector<HTMLElement>('.sc2-wireframe')
        if (wfImg) {
          const full = e.maxHp ?? D[e.kind].hp
          wfImg.style.filter = `drop-shadow(0 0 4px ${healthColor(e.hp / Math.max(1, full))})`
        }
      }
      return
    }
    if (e?.kind === 'striker') {
      if (this.index !== tick) {
        wire(this.canvas.getContext('2d'), 0, 0, 128, 128, e.hp / D[e.kind].hp, tick / HZ)
        this.index = tick
      }
      return
    }
    const isMarine = useCustomMarineAtlas
    const burstActive = this.mode === 'salvo' && tick >= this.born && tick - this.born < bands.salvo[1] * HZ / 20
    const mode = isMarine
      ? (e?.firing || (!e?.moving && burstActive) ? 'salvo' : e?.moving ? 'march' : 'ready')
      : (e?.firebat?.mode ?? (e?.firing ? 'basic' : 'idle'))
    if (mode !== this.mode || this.born > tick) {
      this.mode = mode
      this.born = tick
    }
    const [start, count] = bands[mode]
    const step = Math.floor((tick - this.born) * (mode === 'salvo' ? 20 : 12) / HZ)
    const pose = mode === 'basic' ? [0, 1, 2, 1][step % 4] : mode === 'vent' ? Math.min(count - 1, step) : step % count
    const perTeam = isMarine ? 52 : 68
    const index = (e?.team === 1 ? perTeam : 0) + start + pose
    if (this.index === index) return
    this.index = index
    this.paint()
  }
}

function unitDescription(e: Entity): string {
  if (descriptions[e.kind]) return descriptions[e.kind]
  if (!isSc2Kind(e.kind)) return ''
  const spec = SC2_TERRAN_STATS[e.kind]
  const tags: string[] = []
  if (spec.attributes.length) tags.push(spec.attributes.join(' · '))
  if (e.maxShields) tags.push(`护盾 ${e.shields ?? 0}/${e.maxShields}`)
  if (e.armor !== undefined) tags.push('护甲 ' + e.armor)
  if (e.maxEnergy) tags.push(`能量 ${e.energy ?? 0}/${e.maxEnergy}`)
  if (e.cargoCap) tags.push(`载员 ${e.cargoCount ?? 0}/${e.cargoCap}`)
  return tags.join('　')
}

function readout(e: Entity): string {
  const d = D[e.kind]
  if (e.firebat) {
    const timer = e.firebat.mode === 'vent' ? ' · ' + e.firebat.timer.toFixed(1) + 's' : ''
    if (heatBar(e.firebat) === 1) return '满热 100%' + timer
    const label = isRedHot(e.firebat.heat) ? '红温 ' : '热量 '
    return label + heatPercent(e.firebat.heat) + '%' + timer
  }
  if (e.kind === 'worker' || isSc2WorkerKind(e.kind) || e.kind === 'sc2_mule') {
    if (e.gasCargo) return '载气 ' + e.gasCargo
    return '载矿 ' + (e.cargo ?? 0)
  }
  if (e.kind === 'sc2_mineral' || e.kind === 'ore') return '剩余晶矿 ' + e.hp
  if (e.kind === 'sc2_geyser') return `高能瓦斯泉 · 剩余瓦斯 ${e.reserve ?? 2250}`
  if (isGasExtractorKind(e.kind)) return `剩余高能瓦斯 ${e.reserve ?? 2250}`
  if (d.damage) return '伤害 ' + d.damage + '　射程 ' + d.range + (e.armor !== undefined ? '　护甲 ' + e.armor : '')
  if (e.maxEnergy) return `能量 ${e.energy ?? 0} / ${e.maxEnergy}`
  if (d.cap) return '补给上限 +' + d.cap
  if (e.cargoCap) return `驻军/载员 ${e.cargoCount ?? 0} / ${e.cargoCap}`
  if (d.building) {
    return isSc2ProtossKind(e.kind) ? '星际 II 星灵设施' : isSc2ZergKind(e.kind) ? '星际 II 异虫建筑' : '星际 II 人族设施'
  }
  return '战术待命'
}

function detail(e: Entity, skinMode: SkinMode): string {
  const pct = e.build ?? 1
  const queue = e.queue ?? []
  if (pct < 1) {
    const label = e.started === false
      ? '等待工人就位'
      : e.halted
        ? '施工已暂停 ' + percent(pct) + ' · 派 SCV 右键继续'
        : (isSc2ProtossKind(e.kind) ? '正在折跃 ' : isSc2ZergKind(e.kind) ? '正在变异 ' : '正在施工 ') + percent(pct)
    return '<div class="build-label">' + label +
      '</div><div class="meter heat"><i style="width:' + percent(pct) + '"></i></div>'
  }
  if (e.order === 'morph' && (e.progress ?? 0) > 0) {
    const val = e.progress ?? 0
    return '<div class="build-label">变形改造中 ' + percent(val) +
      '</div><div class="meter heat"><i style="width:' + percent(val) + '"></i></div>'
  }
  if (e.research) {
    const val = e.progress ?? 0
    const upName = SC2_UPGRADES[e.research]?.name ?? e.research
    return '<div class="build-label">研发 ' + upName + ' ' + percent(val) +
      '</div><div class="meter heat"><i style="width:' + percent(val) + '"></i></div>'
  }
  if (queue.length) {
    const value = e.progress ?? 0
    if (e.reactorJob) {
      const rVal = e.reactorProgress ?? 0
      const icons = queue.map(k => icon(k, skinMode)).join('')
      return '<div class="build-label">双槽 ' + D[queue[0]].name + ' ' + percent(value) + ' · ' + percent(rVal) +
        '<span>' + icons + '</span></div>' +
        '<div class="reactor-dual"><div class="meter heat"><i style="width:' + percent(value) + '"></i></div>' +
        '<div class="meter heat"><i style="width:' + percent(rVal) + '"></i></div></div>'
    }
    const label = D[queue[0]].name + '　×' + queue.length
    const icons = queue.map(k => icon(k, skinMode)).join('')
    return '<div class="build-label">' + label + '<span>' + icons + '</span>' + percent(value) +
      '</div><div class="meter heat"><i style="width:' + percent(value) + '"></i></div>'
  }
  if (e.passengers?.length) {
    const pIcons = e.passengers.map(k => icon(k, skinMode)).join('')
    return '<strong>' + readout(e) + '</strong><div class="passenger-strip">' + pIcons + '</div>'
  }
  if (e.firebat) {
    const hot = isRedHot(e.firebat.heat) ? 'red-hot' : ''
    return '<strong class="' + hot + '">' + readout(e) + '</strong>' +
      '<div class="meter heat ' + hot + '"><i style="width:' + heatPercent(heatBar(e.firebat)) + '%"></i></div>'
  }
  return '<strong>' + readout(e) + '</strong><small>' + unitDescription(e) + '</small>'
}

function unitButton(e: Entity, i: number, detailed: boolean, skinMode: SkinMode): string {
  const name = D[e.kind].name + ' ' + (i + 1)
  const text = detailed ? '<span>0' + (i + 1) + '</span><b></b><small></small>' : ''
  return '<button data-action="focus:' + e.id + '" aria-label="' + name + '">' +
    (icon(e.kind, skinMode) || glyph(e.kind)) + text + '<i class="life"></i><i class="temp"></i></button>'
}

export class Inspector {
  private portrait: Portrait
  private title: HTMLElement
  private state: HTMLElement
  private stats: HTMLElement
  private lastSelection = ''
  private lastDetail = ''
  private buttons: HTMLButtonElement[] = []
  private bars: HTMLElement
  private health: HTMLElement
  private healthFill: HTMLElement

  constructor(host: HTMLElement) {
    host.innerHTML = '<div class="console-screen glass"><canvas width="128" height="128"></canvas><i></i></div>' +
      '<section><div class="hud-title"><b></b><span></span></div><div class="totals"><label></label>' +
      '<div class="meter"><i></i></div></div><div class="inspector-body"></div></section>'
    this.portrait = new Portrait(host.querySelector('.console-screen')!)
    this.title = host.querySelector('b')!
    this.state = host.querySelector('span')!
    this.stats = host.querySelector('.inspector-body')!
    this.bars = host.querySelector('.totals')!
    this.health = this.bars.querySelector('label')!
    this.healthFill = this.bars.querySelector('i')!
  }

  render({selection, frame, skinMode}: HudView): void {
    const e = selection.find(s => s.kind === 'firebat' || s.kind === 'sc2_firebat') ?? selection[0]
    this.portrait.render(e, frame.tick, skinMode)
    const signature = skinMode + '|' + (selection.map(s => s.id + ':' + s.kind).join(',') || '-')
    if (this.lastSelection !== signature) {
      this.lastSelection = signature
      this.lastDetail = ''
      const squad = selection.length > 1
      this.stats.classList.toggle('squad', squad)
      const detailed = squad && selection.length <= 3 && selection.every(u => u.firebat)
      this.stats.classList.toggle('fireteam', detailed)
      this.stats.innerHTML = squad ? selection.map((u, i) => unitButton(u, i, detailed, skinMode)).join('') : ''
      this.buttons = Array.from(this.stats.querySelectorAll('button'))
      this.bars.hidden = !e
      const mixed = e && selection.some(s => s.kind !== e.kind)
      const unitTitle = !e ? '战区待命' : (e.kind === 'firebat' && skinMode === 'sc2' ? '火蝠（原版外观）' : D[e.kind].name)
      this.title.textContent = !e ? '战区待命' : (mixed ? '混合编队' : unitTitle) + (squad ? ' × ' + selection.length : '')
    }
    const next = !e ? '' : selection.length > 1 && selection.some(s => status(s) !== status(e)) ? '编队' : status(e)
    if (this.state.textContent !== next) this.state.textContent = next
    if (e) {
      const hp = selection.reduce((sum, u) => sum + Math.ceil(u.hp), 0)
      const full = selection.reduce((sum, u) => sum + (u.maxHp ?? D[u.kind].hp), 0)
      const sh = selection.reduce((sum, u) => sum + Math.ceil(u.shields ?? 0), 0)
      const fullSh = selection.reduce((sum, u) => sum + (u.maxShields ?? 0), 0)
      const label = fullSh > 0 ? `护盾 ${sh}/${fullSh} · 生命 ${hp}/${full}` : `${hp} / ${full}`
      if (this.health.textContent !== label) this.health.textContent = label
      const ratio = (hp + sh) / Math.max(1, full + fullSh)
      this.healthFill.style.width = percent(ratio)
      this.healthFill.style.backgroundColor = fullSh > 0 && sh > 0 ? '#34d2ff' : healthColor(hp / Math.max(1, full))
    }
    if (this.buttons.length) {
      this.buttons.forEach((button, i) => {
        const u = selection[i]
        const maxU = u.maxHp ?? D[u.kind].hp
        const hp = percent(u.hp / Math.max(1, maxU))
        const heat = u.firebat ? heatPercent(heatBar(u.firebat)) + '%' : '0%'
        const tag = Math.ceil(u.hp) + '/' + maxU + '/' + heat
        if (button.dataset.reading !== tag) {
          button.dataset.reading = tag
          button.style.setProperty('--hp', hp)
          button.style.setProperty('--life', healthColor(u.hp / Math.max(1, maxU)))
          button.querySelector<HTMLElement>('.temp')!.hidden = !u.firebat
          button.classList.toggle('red-hot', !!u.firebat && isRedHot(u.firebat.heat))
          button.style.setProperty('--heat', heat)
          const value = button.querySelector('b')
          if (value) value.textContent = String(Math.ceil(u.hp))
        }
        const temp = button.querySelector('small')
        if (temp && u.firebat) {
          const energy = u.firebat.mode === 'vent' && heat !== '100%' ? u.firebat.timer.toFixed(1) + 's' : heat
          if (temp.textContent !== energy) temp.textContent = energy
        }
        const tip = [D[u.kind].name, status(u), Math.ceil(u.hp) + ' / ' + maxU,
          u.firebat ? readout(u) : ''].join('　')
        if (button.dataset.tip !== tip) button.dataset.tip = tip
      })
      return
    }
    const info = e ? detail(e, skinMode) : '<strong>左键点选或框选部队</strong><small>H　查看指挥手册</small>'
    if (info !== this.lastDetail) {
      this.lastDetail = info
      this.stats.innerHTML = info
    }
  }
}
