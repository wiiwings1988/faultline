import type {ConsoleView as HudView} from '../console.ts'
import {D, HZ, type Kind} from '../../domain/shared.ts'
import {isSc2TerranBuilding, isSc2TerranUnit} from '../../units/sc2-terran.ts'
import {Housing} from './housing.mjs'
import {Communications} from './communications.ts'
import {CommandDeck, key} from './controls.ts'
import {icon} from './icons.ts'
import {ProductionPanel} from './production.ts'
import {dispatchStatus} from './dispatch.ts'
import {glyph, stamps} from './glyphs.ts'
import {Inspector} from './inspector.ts'
import {Radar, type MapInput} from './radar.ts'
// PLACEHOLDER_SC2: Authentic SC2 Terran victory splash, category icons & skin variables
import {installSc2UiSkin, sc2UiArt} from '../sc2/ui-art.ts'

function timer(tick: number): string {
  const seconds = Math.floor(tick / HZ)
  return [Math.floor(seconds / 60), seconds % 60].map(v => String(v).padStart(2, '0')).join(':')
}

const shell = `${stamps}
<header class="hud-top">
  <div class="logo">${glyph('logo')}<b>断层前线</b><span>训练场 01</span></div>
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
      this.root.innerHTML = `<section role="dialog" aria-modal="true" aria-label="指挥手册">
        <h2>指挥手册</h2><dl>${manualHtml}</dl>
        <div>${key('scenario', swap, '更改阵容会重开本局', swap + ' · 重开')}
        ${key('close', '返回战场', 'Esc　返回战场', '返回战场')}</div>
      </section>`
      return
    }
    const resLabel = frame.gas !== undefined
      ? `晶矿　${Math.floor(frame.money)}　　 瓦斯　${Math.floor(frame.gas)}`
      : `辉晶　${Math.floor(frame.money)}`
    if (modal === 'pause') {
      const stats = `用时　${timer(frame.tick)}　　 歼敌　${frame.kills}　　 ${resLabel}　　 人口　${frame.pop}/${frame.cap}`
      this.root.innerHTML = `<section role="dialog" aria-modal="true" class="pause-dialog sc2-frame-box" aria-label="演练暂停">
        <h2>战术菜单 · 暂停</h2>
        <p class="pause-stats">${stats}</p>
        <div class="pause-grid">
          ${key('close', '返回战场', 'Esc / P　继续当前对局', '返回战场', 'pause-primary')}
          ${key('restart', '重开本局', '按当前地图与编制重新开始', glyph('restart') + '重开本局')}
          ${key('scenario', swap, '更改阵容会重开本局', swap + ' · 重开')}
          ${frame.winner === null ? key('surrender', '投降', '主动结束本局并进入战绩结算', '投降并结算', 'pause-danger') : ''}
          ${key('lobby', '返回对战大厅', '退出当前对局，返回选族与选图大厅', '返回对战大厅')}
          ${key('menu', '返回主菜单', '退出当前对局，回到开始画面', '返回主菜单')}
        </div>
      </section>`
      return
    }

    const win = frame.winner === 0
    const title = win ? '战区胜利' : '中枢陷落'
    const subtitle = win
      ? '敌方指挥中枢与战区设施已全部摧毁 · 控制权确立'
      : v.surrendered
      ? '指挥官主动下令撤离 · 本局按投降结算'
      : '己方基地全部失守 · 前线防线崩溃'
    const allies = frame.entities.filter(e => e.team === 0 && e.hp > 0 && e.started !== false)
    const liveCount = (k: Kind) => allies.filter(e => e.kind === k).length
    const peakCount = (k: Kind) => Math.max(liveCount(k), v.peaks?.[k] ?? 0)

    let units: Kind[]
    let facilities: Kind[]
    if (scenario === 'sc2') {
      const seenKeys = new Set<Kind>([
        ...(Object.keys(v.peaks ?? {}) as Kind[]),
        ...allies.map(e => e.kind),
      ])
      units = [...seenKeys].filter(k => isSc2TerranUnit(k) || k === 'firebat' || k === 'marine')
      if (!units.length) units = ['sc2_scv', 'sc2_marine', 'firebat']
      facilities = [...seenKeys].filter(k => isSc2TerranBuilding(k))
      if (!facilities.length) facilities = ['sc2_command_center', 'sc2_supply_depot', 'sc2_barracks']
    } else {
      units = (v.peaks?.marine || liveCount('marine')) ? [...legacyUnitRoster, 'marine'] : [...legacyUnitRoster]
      facilities = [...legacyFacilityRoster]
    }

    const isWorkerKind = (k: Kind) => k === 'worker' || k === 'sc2_scv' || k === 'sc2_mule'
    const workerKind: Kind = scenario === 'sc2' ? 'sc2_scv' : 'worker'
    const combatLive = units.filter(k => !isWorkerKind(k)).reduce((s, k) => s + liveCount(k), 0)
    const combatPeak = units.filter(k => !isWorkerKind(k)).reduce((s, k) => s + peakCount(k), 0)
    const structLive = facilities.reduce((s, k) => s + liveCount(k), 0)
    const structPeak = facilities.reduce((s, k) => s + peakCount(k), 0)

    const renderRows = (list: readonly Kind[]) => list.map(k => {
      const live = liveCount(k), peak = peakCount(k)
      const ratio = peak > 0 ? Math.round((live / peak) * 100) : 0
      return `<li>
        <span class="score-unit">${icon(k, skinMode) || glyph(k)}<b>${D[k].name}</b></span>
        <span class="score-bar"><i style="width:${ratio}%"></i></span>
        <span class="score-num"><b>${live}</b><i>／峰值 ${peak}</i></span>
      </li>`
    }).join('')

    const resSummary = frame.gas !== undefined
      ? `${Math.floor(frame.money)} 矿 / ${Math.floor(frame.gas)} 气`
      : String(Math.floor(frame.money))
    const factionLabel = scenario === 'sc2'
      ? (v.rosterMode === 'custom' ? '星际 II 人族 · 融合自研兵种' : '星际 II 人族 · 纯原版编制')
      : (scenario === 'training' ? '人类 · 火蝠训练编制' : '人类 · 标准对战开局')

    const summaryBody = `<div class="score-kpis">
        <div><span>战场用时</span><b>${timer(frame.tick)}</b></div>
        <div><span>确认歼敌</span><b>${frame.kills}</b></div>
        <div><span>剩余资源</span><b>${resSummary}</b></div>
        <div><span>终局人口</span><b>${frame.pop} / ${frame.cap}</b></div>
      </div>
      <div class="score-matchup">
        <div class="matchup-row ${win ? 'winner' : 'loser'}">
          <span class="team-pill team-0">队伍 1</span>
          <b>指挥官（玩家）</b>
          <span>${factionLabel}</span>
          <em class="outcome-tag">${win ? '胜利' : v.surrendered ? '投降' : '战败'}</em>
        </div>
        <div class="matchup-row ${!win ? 'winner' : 'loser'}">
          <span class="team-pill team-1">队伍 2</span>
          <b>战术电脑（AI）</b>
          <span>${scenario === 'sc2' ? '星际 II 人族 · 全科技运营 AI' : '人类 · 标准运营波次 AI'}</span>
          <em class="outcome-tag">${!win ? '胜利' : '战败'}</em>
        </div>
      </div>
      <div class="score-highlights">
        <div><img class="score-cat-icon" alt="" src="${sc2UiArt.score_cat_unit}"><span>现存作战部队 / 峰值</span><b>${combatLive} / ${combatPeak}</b></div>
        <div><img class="score-cat-icon" alt="" src="${sc2UiArt.score_cat_resource}"><span>现存工程单位 / 峰值</span><b>${liveCount(workerKind)} / ${peakCount(workerKind)}</b></div>
        <div><img class="score-cat-icon" alt="" src="${sc2UiArt.score_cat_building}"><span>现存战区设施 / 峰值</span><b>${structLive} / ${structPeak}</b></div>
      </div>`

    const unitsBody = `<div class="score-breakdown">
        <div class="score-col">
          <h3>作战与工程部队（现存 / 本局峰值）</h3>
          <ul>${renderRows(units)}</ul>
        </div>
        <div class="score-col">
          <h3>战区建筑设施（现存 / 本局峰值）</h3>
          <ul>${renderRows(facilities)}</ul>
        </div>
      </div>`

    this.root.innerHTML = `<section role="dialog" aria-modal="true" class="score-dialog sc2-frame-box" data-outcome="${win ? 'victory' : 'defeat'}" aria-label="${title}">
      <header class="score-banner">
        <img class="score-splash-bg" alt="" src="${win ? sc2UiArt.score_splash_victory : sc2UiArt.score_splash_defeat}">
        <span class="score-splash-scrim" aria-hidden="true"></span>
        <div class="score-crest"><img class="sc2-crest-img" alt="" src="${sc2UiArt.victory_terran}"></div>
        <div class="score-banner-copy">
          <small>${win ? 'VICTORY · 作战目标达成' : 'DEFEAT · 作战行动终止'}</small>
          <h2>${title}</h2>
          <img class="score-ornament" alt="" src="${sc2UiArt.score_ornament}">
          <p>${subtitle}</p>
        </div>
        <div class="score-meta">
          <b>${escapeText(mapTitle(frame.map ?? v.map, v.mapName))}</b>
          <span>用时 ${timer(frame.tick)} · 20 Hz 权威结算</span>
        </div>
      </header>
      <nav class="score-tabs" aria-label="战绩分页">
        ${key('score-tab:summary', '战绩总览', '查看对局核心指标与双方结果', '战绩总览', this.tab === 'summary' ? 'active' : '')}
        ${key('score-tab:units', '部队与设施', '查看各兵种与建筑现存及峰值统计', '部队与设施明细', this.tab === 'units' ? 'active' : '')}
      </nav>
      ${this.tab === 'summary' ? summaryBody : unitsBody}
      <div class="score-actions">
        ${key('restart', '再战一局', 'Enter　同地图与编制立即重开一局', glyph('restart') + '再战一局', 'score-primary')}
        ${key('close', '查看战场', 'Esc　返回冻结战场自由移动镜头观察残局', '查看战场')}
        ${key('lobby', '返回对战大厅', '回到选族与选图大厅重新配置', '返回对战大厅')}
        ${key('menu', '返回主菜单', '回到断层前线开始画面', '返回主菜单')}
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
  private head = ''

  constructor(host: HTMLElement, use: (id: string, shift?: boolean) => void, map: MapInput) {
    installSc2UiSkin()
    this.root = host
    host.innerHTML = shell
    this.housing = new Housing(host)
    this.radio = new Communications(host.querySelector('.radio canvas')!)
    this.production = new ProductionPanel(host)
    this.radar = new Radar(host.querySelector('#minimap')!, map)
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
        this.dialog.setTab(id.slice(10) === 'units' ? 'units' : 'summary')
        return
      }
      if ((e.ctrlKey || e.metaKey) && id.startsWith('group:') && host.dataset.panel === 'combat') use('save:' + id.slice(6))
      else use(id, e.shiftKey)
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
