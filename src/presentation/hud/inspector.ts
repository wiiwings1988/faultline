import {D, HZ, type Entity, type Kind} from '../../domain/shared.ts'
import type {HudView} from '../../application/contracts.ts'
import firebatReel from '../../../assets/units/firebat/07/portrait.webp'
import {MarinePortrait} from './marine-portrait.ts'
import {glyph} from './glyphs.ts'
import {icon} from './icons.ts'
import {wire} from './scanner.mjs'
import {healthColor} from '../health.ts'
import {heatBar, heatPercent, isRedHot} from '../firebat-heat.ts'

const descriptions: Record<Kind,string> = {
  hq:'生产采掘车，接收辉晶', bay:'生产作战单位', turret:'自动拦截进入射程的敌军',
  relay:'增加人口上限，解锁游隼战车', ore:'选中采掘车后右键采集',
  worker:'采集辉晶或建造设施', ranger:'后排远程支援', striker:'前排近战拦截',
  firebat:'普攻移动即停，平推可移动',
  marine:'已装备战斗护盾，机枪远程射击',
}
const orders: Record<string,string> = {
  harvest:'采矿', build:'建造', hold:'坚守', advance:'推进', attack:'交战', move:'移动',
}
const bands = {
  idle:[0,24], basic:[24,8], push:[32,12], vent:[44,24],
} as const
const percent = (value: number) => Math.round(Math.max(0,Math.min(1,value))*100) + '%'
const status = (e: Entity) => {
  if (e.team !== 0) return e.team === 1 ? '敌方' : '中立'
  if ((e.build ?? 1) < 1) return '施工'
  if (e.queue?.length) return '生产'
  if (e.firebat?.mode === 'vent') return '散热'
  if (e.firebat?.mode === 'push') return '平推'
  if (e.firebat?.mode === 'basic') return '连喷'
  return orders[e.order ?? ''] ?? '就绪'
}

/** The firebat, Marine comms and striker scanner share a single console. */
class Portrait {
  private readonly firebat = new Image()
  private readonly marine: MarinePortrait
  private screen: HTMLElement
  private canvas: HTMLCanvasElement
  private mode = ''
  private born = 0
  private index = -1
  private identity = ''

  constructor(screen: HTMLElement) {
    this.screen = screen
    this.canvas = screen.querySelector('canvas')!
    this.marine = new MarinePortrait(this.canvas.getContext('2d')!)
    this.firebat.onload = () => this.paint()
    this.firebat.src = firebatReel
  }
  private paint(): void {
    const n = this.index
    if (!this.mode || n < 0 || !this.firebat.naturalWidth) return
    this.canvas.getContext('2d')!.drawImage(this.firebat,n%16*128,Math.floor(n/16)*128,128,128,0,0,128,128)
  }
  render(e: Entity | undefined, frame: HudView['frame']): void {
    const {tick} = frame
    const comms = this.marine.render(e,frame)
    const identity = comms && !e ? 'signal-loss' : e?.id + ':' + e?.kind + ':' + e?.team
    if (identity !== this.identity) {
      this.identity = identity
      this.screen.dataset.team = String(e?.team ?? 0)
      this.canvas.hidden = !comms && e?.kind !== 'firebat' && e?.kind !== 'striker'
      this.screen.querySelector('i')!.innerHTML = this.canvas.hidden ? ((e?.team===0 && icon(e.kind))||glyph(e?.kind ?? 'logo')) : ''
      this.index = -1
      this.mode = ''
    }
    if (this.canvas.hidden || comms) return
    if (e?.kind==='striker') {
      if (this.index!==tick) {
        wire(this.canvas.getContext('2d'),0,0,128,128,e.hp/D[e.kind].hp,tick/HZ)
        this.index=tick
      }
      return
    }
    const mode = e?.firebat?.mode ?? 'idle'
    if (mode !== this.mode || this.born > tick) {
      this.mode = mode
      this.born = tick
    }
    const [start, count] = bands[mode]
    const step = Math.floor((tick-this.born)*12/HZ)
    // Idle recovery frames of the old Basic clip would show a lowered arm mid-attack.
    const pose = mode === 'basic' ? [0,1,2,1][step%4] : mode === 'vent' ? Math.min(count-1,step) : step%count
    const index = (e?.team === 1 ? 68 : 0) + start + pose
    if (this.index === index) return
    this.index = index
    this.paint()
  }
}

function readout(e: Entity): string {
  const d = D[e.kind]
  if (e.firebat) {
    const timer = e.firebat.mode === 'vent' ? ' · ' + e.firebat.timer.toFixed(1) + 's' : ''
    if (heatBar(e.firebat) === 1) return '满热 100%' + timer
    const label = isRedHot(e.firebat.heat) ? '红温 ' : '热量 '
    return label + heatPercent(e.firebat.heat) + '%' + timer
  }
  if (e.kind === 'worker') return '载矿 ' + (e.cargo ?? 0)
  if (d.damage) return '伤害 ' + d.damage + '　射程 ' + d.range
  if (e.kind === 'hq' || e.kind === 'bay') return '右键地面设置集结点'
  return e.kind === 'relay' ? '人口上限 +' + d.cap : '剩余矿量 ' + e.hp
}

function detail(e: Entity): string {
  const pct = e.build ?? 1
  const queue = e.queue ?? []
  if (pct < 1 || queue.length) {
    const value = pct < 1 ? pct : e.progress ?? 0
    const label = pct < 1 ? '建造' : D[queue[0]].name + '　×' + queue.length
    const icons = queue.map(k => icon(k)).join('')
    return '<div class="build-label">' + label + '<span>' + icons + '</span>' + percent(value) +
      '</div><div class="meter heat"><i style="width:' + percent(value) + '"></i></div>'
  }
  if (e.firebat) {
    const hot = isRedHot(e.firebat.heat) ? 'red-hot' : ''
    return '<strong class="' + hot + '">' + readout(e) + '</strong>' +
      '<div class="meter heat ' + hot + '"><i style="width:' + heatPercent(heatBar(e.firebat)) + '%"></i></div>'
  }
  return '<strong>' + readout(e) + '</strong><small>' + descriptions[e.kind] + '</small>'
}

function unitButton(e: Entity, i: number, detailed:boolean): string {
  const name = D[e.kind].name + ' ' + (i + 1)
  const readout = detailed ? '<span>0' + (i+1) + '</span><b></b><small></small>' : ''
  return '<button data-action="focus:' + e.id + '" aria-label="' + name + '">' +
    (icon(e.kind)||glyph(e.kind)) + readout + '<i class="life"></i><i class="temp"></i></button>'
}

/** Caches the group controls so that damage or heat cannot interrupt a click. */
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

  render({selection,frame}: HudView): void {
    const e = selection.find(s => s.kind === 'firebat') ?? selection[0]
    this.portrait.render(e,frame)
    const signature = selection.map(s => s.id+':'+s.kind).join(',') || '-'
    if (this.lastSelection !== signature) {
      this.lastSelection = signature
      this.lastDetail = ''
      const squad = selection.length > 1
      this.stats.classList.toggle('squad',squad)
      const detailed = squad && selection.length <= 3 && selection.every(u => u.firebat)
      this.stats.classList.toggle('fireteam',detailed)
      this.stats.innerHTML = squad ? selection.map((u,i) => unitButton(u,i,detailed)).join('') : ''
      this.buttons = Array.from(this.stats.querySelectorAll('button'))
      this.bars.hidden = !e
      const mixed = e && selection.some(s => s.kind !== e.kind)
      this.title.textContent = !e ? '战区待命' : (mixed ? '混合编队' : D[e.kind].name) + (squad ? ' × ' + selection.length : '')
    }
    const next = !e ? '' : selection.length > 1 && selection.some(s => status(s) !== status(e)) ? '编队' : status(e)
    if (this.state.textContent !== next) this.state.textContent = next
    if (e) {
      const hp = selection.reduce((sum,u)=>sum+Math.ceil(u.hp),0)
      const full = selection.reduce((sum,u)=>sum+D[u.kind].hp,0)
      const label = hp+' / '+full
      if (this.health.textContent !== label) this.health.textContent = label
      this.healthFill.style.width = percent(hp/full)
      this.healthFill.style.backgroundColor = healthColor(hp/full)
    }
    if (this.buttons.length) {
      this.buttons.forEach((button,i) => {
        const u = selection[i]
        const hp = percent(u.hp / D[u.kind].hp)
        const heat = u.firebat ? heatPercent(heatBar(u.firebat)) + '%' : '0%'
        const tag = Math.ceil(u.hp) + '/' + heat
        if (button.dataset.reading !== tag) {
          button.dataset.reading = tag
          button.style.setProperty('--hp',hp)
          button.style.setProperty('--life',healthColor(u.hp / D[u.kind].hp))
          button.querySelector<HTMLElement>('.temp')!.hidden=!u.firebat
          button.classList.toggle('red-hot', !!u.firebat && isRedHot(u.firebat.heat))
          button.style.setProperty('--heat',heat)
          const value = button.querySelector('b')
          if (value) value.textContent = String(Math.ceil(u.hp))
        }
        const temp=button.querySelector('small')
        if (temp && u.firebat) {
          const energy=u.firebat.mode==='vent' && heat!=='100%' ? u.firebat.timer.toFixed(1)+'s' : heat
          if (temp.textContent!==energy) temp.textContent=energy
        }
        const tip = [D[u.kind].name, status(u), Math.ceil(u.hp) + ' / ' + D[u.kind].hp,
          u.firebat ? readout(u) : ''].join('　')
        if (button.dataset.tip !== tip) button.dataset.tip = tip
      })
      return
    }
    const info = e ? detail(e) : '<strong>左键点选或框选部队</strong><small>H　查看指挥手册</small>'
    if (info !== this.lastDetail) {
      this.lastDetail = info
      this.stats.innerHTML = info
    }
  }
}
