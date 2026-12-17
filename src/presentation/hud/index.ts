import type {ConsoleView as HudView} from '../console.ts'
import {D, HZ, type Kind} from '../../domain/shared.ts'
import {Housing} from './housing.mjs'
import {Communications} from './communications.ts'
import {CommandDeck,key} from './controls.ts'
import {ProductionPanel} from './production.ts'
import {dispatchStatus} from './dispatch.ts'
import {glyph,stamps} from './glyphs.ts'
import {Inspector} from './inspector.ts'
import {Radar,type MapInput} from './radar.ts'

function timer(tick: number): string {
  const seconds = Math.floor(tick/HZ)
  return [Math.floor(seconds/60),seconds%60].map(v => String(v).padStart(2,'0')).join(':')
}

const shell = `${stamps}
<header class="hud-top">
  <div class="logo">${glyph('logo')}<b>断层前线</b><span>训练场 01</span></div>
  ${key('enemy','定位敌营','V　查看敌方出生点',glyph('advance') + '摧毁敌方中枢')}
  ${key('alarm','交战区','J　定位最近遇袭位置','交战区 <kbd>J</kbd>')}
  ${key('send','全军进攻敌营','全军向敌营攻击移动',glyph('advance') + '全军进攻')}
  <div class="coordinates"><span>X <b></b></span><span>Z <b></b></span></div>
  <div class="telemetry">
    <span data-tip="辉晶储量">${glyph('ore')}<b id="hud-money"></b></span>
    <span data-tip="已用人口 / 上限">${glyph('pop')}<b id="hud-pop"></b></span>
    <span data-tip="歼敌数">${glyph('kills')}<b id="hud-kills"></b></span>
    <span data-tip="战场时间">${glyph('clock')}<b id="hud-time"></b></span>
  </div>
  ${key('speed','切换倍速','Tab　切换倍速','1×')}
  ${key('mute','音效','音效开关',glyph('sound'))}
  ${key('help','帮助','H　指挥手册',glyph('help'))}
  ${key('restart','重开','重新开始本局',glyph('restart'))}
  ${key('start','开始演练','Enter　开始演练',glyph('start') + '开始演练')}
  ${key('pause','暂停','P　暂停',glyph('pause') + '暂停')}
</header>
<aside class="hud-message" role="status"></aside>
<nav class="extra-groups"></nav>
<footer class="hud-deck">
  <canvas class="housing" aria-hidden="true"></canvas>
  <div class="radar glass"><canvas id="minimap" aria-label="战术小地图" data-tip="左键定位镜头　右键下令"></canvas></div>
  <nav class="hud-groups"></nav>
  <div class="inspector"></div>
  <div class="radio">
    <div class="glass"><canvas aria-label="前线通讯员"></canvas></div>
    <span class="pilot-light"></span><div class="readout">前线通讯</div>
  </div>
  <div class="hud-actions"></div>
  <div class="quick-queue"></div>
  <div class="factory-dock"></div>
</footer>
<aside class="factory-panel" aria-label="生产调度"></aside>
<div class="hud-tip" role="tooltip" hidden></div>
<div class="hud-modal" hidden></div>`

const help = [
  ['目标','保住至少一座己方中枢，摧毁东北方敌军中枢。'],
  ['选取','左键点选或框选，Shift 增选，Alt 框选保留采掘车。'],
  ['下令','右键移动、攻击或采矿，Shift 追加，A 攻击移动，S 停步，D 坚守。'],
  ['编队','Ctrl + 数字保存，按数字选组，再按一次定位。'],
  ['建造','F3 选采掘车，Q 供能塔，W 铸造厂，E 哨戒塔，R 指挥中枢。'],
  ['生产','F4 选铸造厂，Q 铁卫，W 游隼，E 火蝠。游隼需要供能塔。'],
  ['调度','轻按 B 开关面板。按住 B，1–4 选建筑，Q/W/E 加造，松开返回战斗。'],
  ['补员','点击头像手动加造。用 ± 调目标，Shift 每次调 5。自动生产只用预留以外的辉晶。'],
  ['运营','空格回中枢，Q 生产采掘车。生产建筑右键设集结点，X 撤销。'],
  ['火蝠','F1 选火蝠，Q 后左键锁向，右键移动，再按 Q 停火。满热强制散热。'],
  ['镜头','中键拖动或方向键平移，滚轮缩放。V 到敌营，J 到交战区。'],
  ['时间','Tab 切换倍速，P 暂停。发出首条命令也可启动演练。'],
].map(([title,text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')

class Dialog {
  private root: HTMLElement
  private current = ''
  constructor(root: HTMLElement) { this.root = root }
  render({modal,frame,scenario}: HudView): void {
    if (modal === this.current) return
    this.current = modal
    this.root.hidden = !modal
    if (!modal) { this.root.replaceChildren(); return }
    const end = modal === 'end'
    const title = end ? (frame.winner === 0 ? '战区胜利' : '中枢陷落') : modal === 'help' ? '指挥手册' : '演练暂停'
    const stats = '用时　' + timer(frame.tick) + '　　 歼敌　' + frame.kills + '　　 辉晶　' + frame.money
    const swap = scenario === 'training' ? '切换至标准开局' : '增援三名火蝠'
    this.root.innerHTML = `<section role="dialog" aria-modal="true" aria-label="${title}">
      <h2>${title}</h2>${modal === 'help' ? '<dl>' + help + '</dl>' : '<p>' + stats + '</p>'}
      <div>${end ? '' : key('scenario',swap,'更改阵容会重开本局',swap + ' · 重开')}
      ${end ? key('restart','再战一局','Enter　再战一局','再战一局') : key('close','返回战场','Esc　返回战场','返回战场')}</div>
    </section>`
  }
}

/** Read-only HUD adapter. Every action is routed through the same command port as the keyboard. */
export class Hud {
  private housing:Housing
  private radio:Communications
  private production:ProductionPanel
  private inspector: Inspector
  private radar: Radar
  private commands: CommandDeck
  private dialog: Dialog
  private root: HTMLElement
  private groups: HTMLElement
  private groupKey = ''
  private tip: HTMLElement
  private activeTip?: HTMLElement
  private head = ''

  constructor(host: HTMLElement, use: (id:string,shift?:boolean) => void, map: MapInput) {
    this.root = host
    host.innerHTML = shell
    this.housing=new Housing(host)
    this.radio=new Communications(host.querySelector('.radio canvas')!)
    this.production=new ProductionPanel(host)
    this.radar = new Radar(host.querySelector('#minimap')!,map)
    this.inspector = new Inspector(host.querySelector('.inspector')!)
    this.commands = new CommandDeck(host.querySelector('.hud-actions')!)
    this.dialog = new Dialog(host.querySelector('.hud-modal')!)
    this.groups = host.querySelector('.hud-groups')!
    this.tip = host.querySelector('.hud-tip')!
    // Keep a held stepper on its original tab and stop when it disappears or loses capture.
    let timer=0, repeated=false
    const release=()=>window.clearTimeout(timer)
    host.onpointerdown=e=>{
      const button=(e.target as Element).closest('button')
      if (!button) return
      e.preventDefault()
      release()
      repeated=false
      const id=button.dataset.action
      if (e.button!==0||!id||!/^plan:(inc|dec):/.test(id)) return
      button.setPointerCapture(e.pointerId)
      const repeat=()=>{
        if (!button.hasPointerCapture(e.pointerId)||!button.isConnected||!button.getClientRects().length||
            !button.contains(document.elementFromPoint(e.clientX,e.clientY))) return
        repeated=true
        use(id,e.shiftKey)
        timer=window.setTimeout(repeat,100)
      }
      timer=window.setTimeout(repeat,420)
    }
    host.onpointerup=host.onpointercancel=host.onlostpointercapture=release
    host.onpointermove=e=>{
      if (e.buttons!==1) return
      const button=(e.target as Element).closest('button')
      if (!button?.contains(document.elementFromPoint(e.clientX,e.clientY))) release()
    }
    host.onclick = e => {
      const id = (e.target as Element).closest('button')?.dataset.action
      if (!id || (repeated && e.detail && /^plan:(inc|dec):/.test(id))) return
      this.tooltip()
      if ((e.ctrlKey||e.metaKey) && id.startsWith('group:') && host.dataset.panel==='combat') use('save:'+id.slice(6))
      else use(id,e.shiftKey)
    }
    host.oncontextmenu = e => e.preventDefault()
    host.onpointerover = e => this.tooltip((e.target as Element).closest<HTMLElement>('[data-tip]') ?? undefined)
    host.onpointerout = e => { if (!e.relatedTarget || !host.contains(e.relatedTarget as Node)) this.tooltip() }
  }

  private tooltip(el?: HTMLElement): void {
    this.activeTip = el
    this.tip.hidden = !el
    if (!el) return
    const r = el.getBoundingClientRect()
    const top = r.top < innerHeight / 2
    this.tip.textContent = el.dataset.tip ?? ''
    this.tip.style.top = top ? r.bottom + 10 + 'px' : 'auto'
    this.tip.style.bottom = top ? 'auto' : innerHeight - r.top + 10 + 'px'
    const width = this.tip.offsetWidth
    this.tip.style.left = Math.max(5,Math.min(innerWidth-width-5,r.x+(r.width-width)/2)) + 'px'
  }

  private header(v: HudView): void {
    const f = v.frame
    const clock = timer(f.tick)
    const head = [f.map,f.money,f.pop,f.cap,f.kills,clock,v.muted,v.speed,v.playing,v.alarm?.x,v.scenario].join()
    if (head === this.head) return
    this.head = head
    const text = (selector:string,value:string|number) => {
      const el = this.root.querySelector(selector)!
      if (el.textContent !== String(value)) el.textContent = String(value)
    }
    text('#hud-money',f.money)
    text('#hud-pop',f.pop + '/' + f.cap)
    text('#hud-kills',f.kills)
    text('#hud-time',clock)
    text('[data-action="speed"]',v.speed + '×')
    text('.logo span',f.map==='local'?'本地地图':f.map==='storm'?'风暴矿脊':v.scenario === 'training' ? '训练场 01' : '标准开局')
    this.root.querySelector('#hud-pop')!.classList.toggle('low',f.pop >= f.cap)
    this.root.querySelector('[data-action="mute"]')!.innerHTML = glyph(v.muted ? 'mute' : 'sound')
    this.root.querySelector<HTMLElement>('[data-action="pause"]')!.hidden = !v.playing
    this.root.querySelector<HTMLElement>('[data-action="start"]')!.hidden = v.playing
    this.root.querySelector<HTMLButtonElement>('[data-action="alarm"]')!.disabled = !v.alarm
  }

  private shortcuts(v: HudView): void {
    const selected=v.selection.map(e=>e.id)
    const current = new Set(v.frame.entities.filter(e => !e.team).map(e => e.id))
    const groups = [...v.groups].map(([n,ids]) => [n,ids.filter(id => current.has(id)).length] as const).filter(([,n]) => n)
    const signature = JSON.stringify([groups,selected,...v.groups.values()])
    if (signature !== this.groupKey) {
      this.groupKey = signature
      this.groups.innerHTML=['1','2','3','4'].map(n=>{
        const ids=v.groups.get(n)??[]
        const live=ids.length>0
        const active=live && ids.length===selected.length && selected.every(id=>ids.includes(id))
        return key((live?'group:':'save:')+n,'编队 '+n,live?'选择编队，再按一次定位 · Ctrl + '+n+' 覆盖':
          '点击或 Ctrl + '+n+' 保存当前编队','<kbd>'+n+'</kbd><span>'+(live?'编队':'未编组')+'</span><b>'+
          (live?ids.length:'−')+'</b>',active?'active':'',!live&&!v.selection.some(e=>e.team===0))
      }).join('')
      this.root.querySelector('.extra-groups')!.innerHTML=groups.filter(([n])=>!/[1-4]/.test(n)).map(([n,count])=>
        key('group:'+n,'编队 '+n,'选择编队，再按一次定位','<kbd>'+n+'</kbd>'+glyph('army')+count)).join('')
    }
  }

  render(v: HudView): void {
    this.housing.render(!!v.production,v.production?.quick)
    this.header(v)
    this.radar.render(v)
    this.inspector.render(v)
    this.production.render(v)
    if (!v.production) {
      this.commands.render(v,dispatchStatus(v.plan,v.frame))
      this.radio.render(v)
    }
    this.dialog.render(v)
    this.shortcuts(v)
    const position = v.cursor ?? {x:v.view.x+v.view.w/2,y:v.view.y+v.view.h/2}
    const coords = [position.x,position.y]
    this.root.querySelectorAll('.coordinates b').forEach((label,i) => {
      const s = String(Math.round(coords[i])).padStart(4,'0')
      if (label.textContent !== s) label.textContent = s
    })
    const msg = this.root.querySelector<HTMLElement>('.hud-message')!
    const aim = v.actions.find(a => a.id === v.mode)
    const label = aim ? aim.label : v.mode.startsWith('build:') ? D[v.mode.slice(6) as Kind]?.name : ''
    const line = v.message || (label ? label + '　左键指定位置 · 右键取消' : '')
    if (msg.textContent !== line) msg.textContent = line
    if (this.activeTip && (!this.activeTip.isConnected || !this.activeTip.getClientRects().length)) this.tooltip()
    if (this.activeTip && this.activeTip.dataset.tip !== this.tip.textContent) this.tooltip(this.activeTip)
  }
}
