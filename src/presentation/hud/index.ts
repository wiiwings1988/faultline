import type {ConsoleView as HudView} from '../console.ts'
import {D, HZ, type Kind} from '../../domain/shared.ts'
import {
  isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind,
} from '../../units/sc2-terran.ts'
import {Housing} from './housing.mjs'
import {Communications} from './communications.ts'
import {CommandDeck, key} from './controls.ts'
import {icon} from './icons.ts'
import {ProductionPanel} from './production.ts'
import {dispatchStatus} from './dispatch.ts'
import {glyph, stamps} from './glyphs.ts'
import {Inspector} from './inspector.ts'
import {Radar, type MapInput} from './radar.ts'
import {v19UiArt} from '../ui/shared/v19-art.ts'
import {installV19Foundry} from '../ui/shared/v19-foundry.ts'

function timer(tick: number): string {
  const seconds = Math.floor(tick / HZ)
  return [Math.floor(seconds / 60), seconds % 60].map(v => String(v).padStart(2, '0')).join(':')
}

const shell = `${stamps}
<header class="hud-top">
  <div class="logo">${glyph('logo')}<b>星际争霸</b><span>灰潮回响</span></div>
  ${key('enemy', '定位敌营', 'V　查看敌方出生点', glyph('advance') + '摧毁敌方中枢')}
  ${key('alarm', '交战区', 'J　定位最近遇袭位置', '交战区 <kbd>J</kbd>')}
  ${key('send', '全军进攻敌营', '全军向敌营攻击移动', glyph('advance') + '全军进攻')}
  <div class="coordinates"><span>X <b></b></span><span>Z <b></b></span></div>
  <div class="telemetry">
    <span data-tip="晶矿 / 辉晶储量">${glyph('ore')}<b id="hud-money"></b></span>
    <span id="hud-gas-box" data-tip="高能瓦斯储量" hidden>${glyph('gas')}<b id="hud-gas">0</b></span>
    <span data-tip="已用人口 / 上限">${glyph('pop')}<b id="hud-pop"></b></span>
    <span data-tip="歼敌数">${glyph('kills')}<b id="hud-kills"></b></span>
    <span data-tip="战场时间">${glyph('clock')}<b id="hud-time"></b></span>
  </div>
  ${key('speed', '切换倍速', 'Tab　切换倍速', '1×')}
  ${key('mute', '音效', '音效开关', glyph('sound'))}
  ${key('help', '帮助', 'H　指挥手册', glyph('help'))}
  ${key('restart', '重开', '重新开始本局', glyph('restart'))}
  ${key('start', '开始演练', 'Enter　开始演练', glyph('start') + '开始演练')}
  ${key('pause', '暂停', 'P　暂停', glyph('pause') + '暂停')}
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

const legacyHelp = [
  ['目标', '保住至少一座己方中枢，摧毁东北方敌军中枢。'],
  ['选取', '左键点选或框选，Shift 增选，Alt 框选保留采掘车。'],
  ['下令', '右键移动、攻击或采矿，Shift 追加，A 攻击移动，S 停步，D 坚守。'],
  ['编队', 'Ctrl + 数字保存，按数字选组，再按一次定位。'],
  ['建造', 'F3 选采掘车，Q 供能塔，W 铸造厂，E 哨戒塔，R 指挥中枢。'],
  ['生产', 'F4 选铸造厂，Q 铁卫，W 游隼，E 火蝠。游隼需要供能塔。'],
  ['调度', '轻按 B 开关面板。按住 B，1–4 选建筑，Q/W/E 加造，松开返回战斗。'],
  ['火蝠', 'F1 选火蝠，Q 后左键锁向，右键移动，再按 Q 停火。满热强制散热。'],
  ['镜头', '中键拖动或方向键平移，滚轮缩放。V 到敌营，J 到交战区。'],
  ['时间', 'Tab 切换倍速，P 暂停。发出首条命令也可启动演练。'],
].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')

const sc2Help = [
  ['胜负目标', '采集晶矿与高能瓦斯扩张基地，摧毁敌方全部建筑即可获胜。'],
  ['SCV 基建', 'F3 选空闲 SCV：Q 基础建筑（基地/补给站/精炼厂/兵营/工程站/地堡/防空塔），W 高级建筑（重工/军械库/星港/聚变核心/幽灵军校），F 或右键维修机械与建筑。'],
  ['挂件与起降', '兵营/重工厂/星港按 Z 加挂科技实验室、C 加挂反应炉（双倍并发训练），按 L 起飞互换挂件。'],
  ['基地升级', '指挥中心按 W 升星轨总部（E 空投矿骡 / C 雷达扫描反隐 / F 额外补给），按 E 升行星要塞。'],
  ['特色技能', '自研火蝠 07 按 Q 定向平推；陆战队员/劫掠者研发后按 T 兴奋剂；坦克/维京/恶火/解放者/寡妇雷按 E 变形架设；战列舰 E 大和炮 / T 战术折跃。'],
  ['宏观调度', '按 B 打开生产调度台，1–4 快速切换兵营 / 重工厂 / 星港 / 指挥中心集中补兵。'],
  ['GM 切换', '右上角 GM 面板可同局实时切换「新做兵种优先（火蝠07 + 机枪兵08） ↔ 星际 II 原版模型」及「中/英配音」。'],
].map(([title, text]) => '<dt>' + title + '</dt><dd>' + text + '</dd>').join('')

const legacyUnitRoster: readonly Kind[] = ['worker', 'striker', 'ranger', 'firebat']
const legacyFacilityRoster: readonly Kind[] = ['hq', 'bay', 'relay', 'turret']

function mapTitle(map: HudView['frame']['map'], custom?: string): string {
  if (custom) return custom
  return map === 'local' ? '本地导入地图' : map === 'storm' ? '风暴矿脊' : map === 'coastal' ? '断潮矿湾' : '原训练矿区'
}

class Dialog {
  private root: HTMLElement
  private current = ''
  private tab: 'summary' | 'units' = 'summary'
  private lastView?: HudView
  constructor(root: HTMLElement) { this.root = root }
  setTab(next: 'summary' | 'units'): void {
    if (this.tab === next) return
    this.tab = next
    this.current = ''
    if (this.lastView) this.render(this.lastView)
  }
  render(v: HudView): void {
    this.lastView = v
    const {modal, frame, scenario, skinMode} = v
    if (!modal) this.tab = 'summary'
    const sig = modal ? [modal, this.tab, frame.winner, frame.tick, scenario, skinMode, !!v.surrendered, v.mapName].join(':') : ''
    if (sig === this.current) return
    this.current = sig
    this.root.hidden = !modal
    if (!modal) { this.root.replaceChildren(); return }
    const swap = scenario === 'training' ? '切换至标准开局' : scenario === 'classic' ? '切换至星际 II 人族' : '切换至训练场 01'
    if (modal === 'help') {
      const manualHtml = scenario === 'sc2' ? sc2Help : legacyHelp
      this.root.innerHTML = `<section role="dialog" aria-modal="true" class="pause-dialog v19-boiler-hazard" aria-label="指挥手册">
        <div class="v19-modal-titleplate v19-plate-box"><h2>战地指挥手册</h2></div>
        <div class="pause-crt v19-crt"><dl class="hud-help-dl">${manualHtml}</dl></div>
        <div class="pause-grid">
          <div class="v19-hazard-collar">
            ${key('close', '返回战场', 'Esc　返回战场', '返回战场', 'v19-btn amber')}
          </div>
          ${key('scenario', swap, '更改阵容会重开本局', swap, 'v19-btn')}
        </div>
      </section>`
      return
    }
    if (modal === 'pause') {
      return void (this.root.innerHTML = `<section role="dialog" aria-modal="true" class="pause-dialog v19-boiler-hazard" aria-label="演练暂停">
        <div class="v19-modal-titleplate v19-plate-box"><h2>战术终端 · 暂停</h2></div>
        <div class="pause-crt v19-crt">
          <div class="crt-kpis">
            <div><span>用时</span><b>${timer(frame.tick)}</b></div>
            <div><span>歼敌</span><b>${frame.kills}</b></div>
            <div><span>${frame.gas !== undefined ? '晶矿' : '辉晶'}</span><b>${Math.floor(frame.money)}</b></div>
            <div><span>人口</span><b>${frame.pop}/${frame.cap}</b></div>
          </div>
        </div>
        <div class="pause-grid">
          <div class="v19-hazard-collar pause-primary-span">
            ${key('close', '返回战场', 'Esc / P　继续当前对局', '返回战场', 'v19-btn amber pause-primary')}
          </div>
          ${key('restart', '重开本局', '按当前地图与编制重新开始', '重开本局', 'v19-btn')}
          ${key('scenario', swap, '更改阵容会重开本局', swap, 'v19-btn')}
          ${frame.winner === null ? key('surrender', '投降', '主动结束本局并进入战绩结算', '投降并结算', 'v19-btn pause-danger') : ''}
          ${key('lobby', '返回对战大厅', '退出当前对局，返回选族与选图大厅', '返回大厅', 'v19-btn')}
          ${key('menu', '返回主菜单', '退出当前对局，回到开始画面', '返回主页', 'v19-btn')}
        </div>
      </section>`)
    }

    const win = frame.winner === 0
    const title = win ? '战区胜利' : '中枢陷落'
    const allies = frame.entities.filter(e => e.team === 0 && e.hp > 0 && e.started !== false)
    const enemies = frame.entities.filter(e => e.team === 1)
    const liveCount = (k: Kind) => allies.filter(e => e.kind === k).length
    const peakCount = (k: Kind) => Math.max(liveCount(k), v.peaks?.[k] ?? 0)

    const playerRace = scenario === 'sc2'
      ? (frame.playerRace ?? (allies.some(e => isSc2ZergKind(e.kind)) ? 'zerg' : allies.some(e => isSc2ProtossKind(e.kind)) ? 'protoss' : 'terran'))
      : 'terran'
    const playerRaceCn = playerRace === 'zerg' ? '异虫' : playerRace === 'protoss' ? '星灵' : '人类'

    let units: Kind[]
    let facilities: Kind[]
    if (scenario === 'sc2') {
      const seenKeys = [...new Set<Kind>([
        ...(Object.keys(v.peaks ?? {}) as Kind[]),
        ...allies.map(e => e.kind),
      ])].filter(k =>
        k !== 'ore' && k !== 'sc2_mineral' && k !== 'sc2_geyser' && k !== 'sc2_larva' && k !== 'sc2_egg' &&
        (isSc2Kind(k) || k === 'firebat' || k === 'marine'),
      )
      units = seenKeys.filter(k => !D[k]?.building)
      facilities = seenKeys.filter(k => !!D[k]?.building)
      if (!units.length) {
        units = playerRace === 'zerg'
          ? ['sc2_drone', 'sc2_zergling', 'sc2_hydralisk']
          : playerRace === 'protoss'
            ? ['sc2_probe', 'sc2_zealot', 'sc2_stalker']
            : ['sc2_scv', 'sc2_marine', 'firebat']
      }
      if (!facilities.length) {
        facilities = playerRace === 'zerg'
          ? ['sc2_hatchery', 'sc2_spawning_pool']
          : playerRace === 'protoss'
            ? ['sc2_nexus', 'sc2_pylon', 'sc2_gateway']
            : ['sc2_command_center', 'sc2_supply_depot', 'sc2_barracks']
      }
    } else {
      units = (v.peaks?.marine || liveCount('marine')) ? [...legacyUnitRoster, 'marine'] : [...legacyUnitRoster]
      facilities = [...legacyFacilityRoster]
    }

    const isWorkerKind = (k: Kind) => k === 'worker' || isSc2WorkerKind(k) || k === 'sc2_mule'
    const workerKinds: readonly Kind[] = scenario === 'sc2'
      ? (playerRace === 'zerg' ? ['sc2_drone'] : playerRace === 'protoss' ? ['sc2_probe'] : ['sc2_scv'])
      : ['worker']
    const combatLive = units.filter(k => !isWorkerKind(k)).reduce((s, k) => s + liveCount(k), 0)
    const combatPeak = units.filter(k => !isWorkerKind(k)).reduce((s, k) => s + peakCount(k), 0)
    const workerLive = workerKinds.reduce((s, k) => s + liveCount(k), 0)
    const workerPeak = workerKinds.reduce((s, k) => s + peakCount(k), 0)
    const structLive = facilities.reduce((s, k) => s + liveCount(k), 0)
    const structPeak = facilities.reduce((s, k) => s + peakCount(k), 0)

    const aiRaceCn = enemies.some(e => isSc2ZergKind(e.kind))
      ? '异虫'
      : enemies.some(e => isSc2ProtossKind(e.kind))
        ? '星灵'
        : '人类'

    const renderSegBar = (live: number, peak: number, cells = 16) => {
      const lit = peak > 0 ? Math.max(live > 0 ? 1 : 0, Math.min(cells, Math.round((live / peak) * cells))) : 0
      let html = ''
      for (let i = 0; i < cells; i++) html += `<i${i < lit ? ' class="lit"' : ''}></i>`
      return `<span class="v19-seg-bar" aria-hidden="true">${html}</span>`
    }

    const renderRows = (list: readonly Kind[]) => list.map(k => {
      const live = liveCount(k), peak = peakCount(k)
      return `<li>
        <span class="score-unit">${icon(k, skinMode) || glyph(k)}<b>${D[k].name}</b></span>
        ${renderSegBar(live, peak, 10)}
        <span class="score-num"><b>${live}</b><i>/${peak}</i></span>
      </li>`
    }).join('')

    const playerOutcome = win ? '胜利' : v.surrendered ? '投降' : '战败'
    const summaryCrt = `<div class="crt-kpis">
        <div><span>用时</span><b>${timer(frame.tick)}</b></div>
        <div><span>歼敌</span><b>${frame.kills}</b></div>
        <div><span>${frame.gas !== undefined ? '晶矿' : '辉晶'}</span><b>${Math.floor(frame.money)}</b></div>
        <div><span>人口</span><b>${frame.pop}/${frame.cap}</b></div>
      </div>
      <div class="crt-matchup" aria-label="${escapeText(mapTitle(frame.map ?? v.map, v.mapName))}">
        <div class="crt-side-row ${win ? 'winner' : 'loser'}">
          <b>指挥官 · ${playerRaceCn}</b>
          <em class="crt-outcome">${win ? '❖ ' : ''}${playerOutcome}</em>
        </div>
        <div class="crt-side-row ${!win ? 'winner' : 'loser'}">
          <b>电脑 AI · ${aiRaceCn}</b>
          <em class="crt-outcome">${!win ? '❖ 胜利' : '战败'}</em>
        </div>
      </div>
      <div class="crt-meters">
        <div class="crt-meter-row"><span>作战部队</span>${renderSegBar(combatLive, combatPeak, 16)}<b>${combatLive}/${combatPeak}</b></div>
        <div class="crt-meter-row"><span>工程单位</span>${renderSegBar(workerLive, workerPeak, 16)}<b>${workerLive}/${workerPeak}</b></div>
        <div class="crt-meter-row"><span>战区设施</span>${renderSegBar(structLive, structPeak, 16)}<b>${structLive}/${structPeak}</b></div>
      </div>`

    const unitsCrt = `<div class="score-breakdown">
        <div class="score-col">
          <h3>作战与工程部队（现存/峰值）</h3>
          <ul>${renderRows(units)}</ul>
        </div>
        <div class="score-col">
          <h3>战区建筑设施（现存/峰值）</h3>
          <ul>${renderRows(facilities)}</ul>
        </div>
      </div>`

    this.root.innerHTML = `<section role="dialog" aria-modal="true" class="score-dialog v19-boiler-hazard" data-outcome="${win ? 'victory' : 'defeat'}" aria-label="${title}">
      <div class="score-crown" aria-hidden="true">
        <img class="v19-crest-img" alt="" src="${v19UiArt.victoryCrest}">
      </div>
      <div class="v19-modal-titleplate v19-plate-box">
        <h2>${title}</h2>
      </div>
      <nav class="score-tabs" aria-label="战绩分页">
        ${key('score-tab:summary', '战绩总览', '查看对局核心指标与双方结果', '战绩总览', 'v19-btn' + (this.tab === 'summary' ? ' active amber' : ''))}
        ${key('score-tab:units', '部队明细', '查看各兵种与建筑现存及峰值统计', '部队明细', 'v19-btn' + (this.tab === 'units' ? ' active amber' : ''))}
      </nav>
      <div class="score-crt-well v19-crt">
        ${this.tab === 'summary' ? summaryCrt : unitsCrt}
      </div>
      <div class="score-actions">
        <div class="v19-hazard-collar">
          ${key('restart', '再战一局', 'Enter　同地图与编制立即重开一局', '再战一局', 'v19-btn amber score-primary')}
        </div>
        ${key('close', '查看战场', 'Esc　返回冻结战场自由移动镜头观察残局', '查看战场', 'v19-btn')}
        ${key('lobby', '返回大厅', '回到选族与选图大厅重新配置', '返回大厅', 'v19-btn')}
        ${key('menu', '返回主页', '回到断层前线主菜单画面', '返回主页', 'v19-btn')}
      </div>
    </section>`
  }
}

function escapeText(text: string): string {
  return text.replace(/[&<>"']/g, ch =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}

/** Read-only HUD adapter. Every action is routed through the same command port as the keyboard. */
export class Hud {
  private housing: Housing
  private radio: Communications
  private production: ProductionPanel
  private inspector: Inspector
  private radar: Radar
  private commands: CommandDeck
  private dialog: Dialog
  private root: HTMLElement
  private groups: HTMLElement
  private groupKey = ''
  private tip: HTMLElement
  private activeTip?: HTMLElement
  private hoverButton?: HTMLButtonElement
  private currentMode = ''
  private head = ''

  constructor(
    host: HTMLElement,
    use: (id: string, shift?: boolean) => void,
    map: MapInput,
    uiSound?: (cue: string) => void,
  ) {
    installV19Foundry()
    this.root = host
    host.innerHTML = shell
    this.housing = new Housing(host)
    this.radio = new Communications(host.querySelector('.radio canvas')!)
    this.production = new ProductionPanel(host)
    this.radar = new Radar(host.querySelector('#minimap')!, map, () => {
      if (!this.currentMode || this.currentMode.startsWith('build:') || this.currentMode.startsWith('menu:')) {
        uiSound?.('uiMinimap')
      }
    })
    this.inspector = new Inspector(host.querySelector('.inspector')!)
    this.commands = new CommandDeck(host.querySelector('.hud-actions')!)
    this.dialog = new Dialog(host.querySelector('.hud-modal')!)
    this.groups = host.querySelector('.hud-groups')!
    this.tip = host.querySelector('.hud-tip')!
    let timerId = 0, repeated = false
    const release = () => window.clearTimeout(timerId)
    host.onpointerdown = e => {
      const button = (e.target as Element).closest('button')
      if (!button) return
      e.preventDefault()
      release()
      repeated = false
      const id = button.dataset.action
      if (e.button !== 0 || !id || !/^plan:(inc|dec):/.test(id)) return
      button.setPointerCapture(e.pointerId)
      const repeat = () => {
        if (!button.hasPointerCapture(e.pointerId) || !button.isConnected || !button.getClientRects().length ||
            !button.contains(document.elementFromPoint(e.clientX, e.clientY))) return
        repeated = true
        use(id, e.shiftKey)
        timerId = window.setTimeout(repeat, 100)
      }
      timerId = window.setTimeout(repeat, 420)
    }
    host.onpointerup = host.onpointercancel = host.onlostpointercapture = release
    host.onpointermove = e => {
      if (e.buttons !== 1) return
      const button = (e.target as Element).closest('button')
      if (!button?.contains(document.elementFromPoint(e.clientX, e.clientY))) release()
    }
    host.onclick = e => {
      const id = (e.target as Element).closest('button')?.dataset.action
      if (!id || (repeated && e.detail && /^plan:(inc|dec):/.test(id))) return
      this.tooltip()
      if (id.startsWith('score-tab:')) {
        uiSound?.('uiTab')
        this.dialog.setTab(id.slice(10) === 'units' ? 'units' : 'summary')
        return
      }
      if ((e.ctrlKey || e.metaKey) && id.startsWith('group:') && host.dataset.panel === 'combat') use('save:' + id.slice(6))
      else use(id, e.shiftKey)
    }
    host.oncontextmenu = e => e.preventDefault()
    host.onpointerover = e => {
      const target = e.target as Element
      const btn = target.closest<HTMLButtonElement>('button:not(:disabled)')
      if (btn && btn !== this.hoverButton) {
        this.hoverButton = btn
        uiSound?.('uiHover')
      }
      this.tooltip(target.closest<HTMLElement>('[data-tip]') ?? undefined)
    }
    host.onpointerout = e => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('button')
      if (btn && btn === this.hoverButton && (!e.relatedTarget || !btn.contains(e.relatedTarget as Node))) {
        this.hoverButton = undefined
      }
      if (!e.relatedTarget || !host.contains(e.relatedTarget as Node)) this.tooltip()
    }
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
    this.tip.style.left = Math.max(5, Math.min(innerWidth - width - 5, r.x + (r.width - width) / 2)) + 'px'
  }

  private header(v: HudView): void {
    const f = v.frame
    const ended = f.winner !== null
    const clock = timer(f.tick)
    const money = Math.floor(f.money)
    const gas = f.gas !== undefined ? Math.floor(f.gas) : undefined
    const head = [f.map, v.mapName, money, gas, f.pop, f.cap, f.kills, clock, v.muted, v.speed, v.playing, ended, v.alarm?.x, v.scenario, v.rosterMode].join()
    if (head === this.head) return
    this.head = head
    const text = (selector: string, value: string | number) => {
      const el = this.root.querySelector(selector)!
      if (el.textContent !== String(value)) el.textContent = String(value)
    }
    text('#hud-money', money)
    const gasBox = this.root.querySelector<HTMLElement>('#hud-gas-box')!
    gasBox.hidden = gas === undefined
    if (gas !== undefined) text('#hud-gas', gas)
    text('#hud-pop', f.pop + '/' + f.cap)
    text('#hud-kills', f.kills)
    text('#hud-time', clock)
    text('[data-action="speed"]', v.speed + '×')
    const modeLabel = v.mapName || (v.scenario === 'sc2'
      ? (v.rosterMode === 'custom' ? '星际 II · 融合自研' : '星际 II · 原版规则')
      : (f.map === 'local' ? '本地地图' : f.map === 'storm' ? '风暴矿脊' : f.map === 'coastal' ? '断潮矿湾' : v.scenario === 'training' ? '训练场 01' : '标准开局'))
    text('.logo span', modeLabel)
    this.root.querySelector('#hud-pop')!.classList.toggle('low', f.pop >= f.cap)
    this.root.querySelector('[data-action="mute"]')!.innerHTML = glyph(v.muted ? 'mute' : 'sound')
    const pauseBtn = this.root.querySelector<HTMLElement>('[data-action="pause"]')!
    pauseBtn.hidden = !v.playing && !ended
    pauseBtn.innerHTML = ended ? glyph('kills') + '战绩结算' : glyph('pause') + '暂停'
    this.root.querySelector<HTMLElement>('[data-action="start"]')!.hidden = v.playing || ended
    this.root.querySelector<HTMLButtonElement>('[data-action="alarm"]')!.disabled = !v.alarm
  }

  private shortcuts(v: HudView): void {
    const selected = v.selection.map(e => e.id)
    const current = new Set(v.frame.entities.filter(e => !e.team).map(e => e.id))
    const groups = [...v.groups].map(([n, ids]) => [n, ids.filter(id => current.has(id)).length] as const).filter(([, n]) => n)
    const signature = JSON.stringify([groups, selected, ...v.groups.values()])
    if (signature !== this.groupKey) {
      this.groupKey = signature
      this.groups.innerHTML = ['1', '2', '3', '4'].map(n => {
        const ids = v.groups.get(n) ?? []
        const live = ids.length > 0
        const active = live && ids.length === selected.length && selected.every(id => ids.includes(id))
        return key((live ? 'group:' : 'save:') + n, '编队 ' + n, live ? '选择编队，再按一次定位 · Ctrl + ' + n + ' 覆盖' :
          '点击或 Ctrl + ' + n + ' 保存当前编队', '<kbd>' + n + '</kbd><span>' + (live ? '编队' : '未编组') + '</span><b>' +
          (live ? ids.length : '−') + '</b>', active ? 'active' : '', !live && !v.selection.some(e => e.team === 0))
      }).join('')
      this.root.querySelector('.extra-groups')!.innerHTML = groups.filter(([n]) => !/[1-4]/.test(n)).map(([n, count]) =>
        key('group:' + n, '编队 ' + n, '选择编队，再按一次定位', '<kbd>' + n + '</kbd>' + glyph('army') + count)).join('')
    }
  }

  render(v: HudView): void {
    this.currentMode = v.mode
    this.housing.render(!!v.production, v.production?.quick)
    this.header(v)
    this.radar.render(v)
    this.inspector.render(v)
    this.production.render(v)
    if (!v.production) {
      this.commands.render(v, dispatchStatus(v.plan, v.frame))
      this.radio.render(v)
    }
    this.dialog.render(v)
    this.shortcuts(v)
    const position = v.cursor ?? {x: v.view.x + v.view.w / 2, y: v.view.y + v.view.h / 2}
    const coords = [position.x, position.y]
    this.root.querySelectorAll('.coordinates b').forEach((label, i) => {
      const s = String(Math.round(coords[i])).padStart(4, '0')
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
