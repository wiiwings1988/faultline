import {D, mapLayout, mapSize, type Kind, type MapId, type Scenario, type TerrainRegion} from '../../domain/shared.ts'
import {humanCrest} from '../human-crest.mjs'
import {glyph} from '../hud/glyphs.ts'
import {icon} from '../hud/icons.ts'
import {drawMapPreview} from './map-preview.ts'

export type ShellScreen = 'home' | 'campaign' | 'versus' | 'battle'
export type RaceId = 'terran' | 'zerg' | 'protoss'
export type LocalMapSummary = {
  name: string
  summary: string
  region: TerrainRegion
}
export type DioramaState = {
  screen: Exclude<ShellScreen, 'battle'>
  scenario: Scenario
  campaignRace: RaceId
  pointerX: number
  pointerY: number
  turntableYaw: number
  wideCamera: boolean
}
export type ShellCallbacks = {
  launch(config: {map: MapId, scenario: Scenario, mapName?: string}): Promise<void>
  quickTest(): Promise<void>
  loadLocal(file: File): Promise<LocalMapSummary>
  toggleMute(): void
  isMuted(): boolean
  playClick(error?: boolean): void
  onScreenChange(screen: ShellScreen): void
}

type MapPreset = {
  id: Exclude<MapId, 'local'>
  name: string
  tag: string
  players: string
  brief: string
}

const mapPresets: readonly MapPreset[] = [
  {
    id: 'training',
    name: '原训练矿区',
    tag: '1v1 标准对抗',
    players: '2 出生点（西南 vs 东北）',
    brief: '对称双矿盆地，主矿紧贴指挥中枢，中路与侧翼分布辉晶分矿与环形岩障。'
  },
  {
    id: 'coastal',
    name: '断潮矿湾',
    tag: '双基地海岸演练',
    players: '4 出生点（两队各合控双基地）',
    brief: '中央潟湖阻断直线推进，围绕北侧陆廊、中路跨海桥与南侧海堤展开三路攻防。'
  },
  {
    id: 'storm',
    name: '风暴矿脊',
    tag: '四高台立体战场',
    players: '4 高台起点（两队各合控双高台）',
    brief: '8192 × 8192 立体河谷高地，四座主矿高台经窄坡口连接低地矿带与三条石堤浅滩。'
  }
]

const campaigns: Record<RaceId, {
  act: string, en: string, title: string, faction: string, summary: string, detail: string
}> = {
  terran: {
    act: '第一卷 · 人类战役',
    en: 'TERRAN CAMPAIGN',
    title: '断层余烬',
    faction: '断层工业远征军（Terran Directorate）',
    summary: '在崩裂的辉晶矿带建立工业防线，率领采掘车队、铁卫机甲、游隼战车与重装火蝠死守前哨。',
    detail: '规划包含前哨基地建设、火蝠高温定向平推突击与风暴矿脊高地防御等章节任务。单人剧情脚本正在制作中，当前版本暂未开放。'
  },
  zerg: {
    act: '第二卷 · 异虫战役',
    en: 'ZERG CAMPAIGN',
    title: '深渊菌潮',
    faction: '裂谷深渊巢群（Abyssal Swarm）',
    summary: '顺地壳断层苏醒的有机虫群，以活性菌毯消融积雪冻土，演化高速甲壳军团席卷矿区。',
    detail: '规划包含菌毯扩张演进、深渊孵化巢群与断层矿脉吞噬等章节任务。异虫兵种与战役剧情正在制作中，当前版本暂未开放。'
  },
  protoss: {
    act: '第三卷 · 星灵战役',
    en: 'PROTOSS CAMPAIGN',
    title: '裂界星轨',
    faction: '星轨方尖碑议会（Astral Conclave）',
    summary: '远古轨道舰队响应辉晶共鸣重返断层星域，借折跃能量矩阵投送精锐部队净化战区。',
    detail: '规划包含折跃供能网络、护盾阵列协同与远古星轨遗迹争夺等章节任务。星灵兵种与战役剧情正在制作中，当前版本暂未开放。'
  }
}

const factionEmblems: Record<RaceId, string> = {
  terran: `<svg viewBox="0 0 24 24" class="shell-emblem" aria-hidden="true">${humanCrest.hud}</svg>`,
  zerg: `<svg viewBox="0 0 24 24" class="shell-emblem" aria-hidden="true">
    <path fill="currentColor" d="M12 2C6.8 2 3 5.7 3 10.6c0 3.7 2.2 6.8 5.6 8.3l-1.4 3.1 4.4-2.1c4.9-.2 9.4-3.7 9.4-8.8 0-3-1.7-5.6-4.4-6.9l1.1 3.3c1 .9 1.5 2.1 1.5 3.5 0 3.1-2.7 5.5-6.2 5.5-2.9 0-5.1-1.8-5.1-4.3 0-2.1 1.6-3.7 3.8-3.7 1.7 0 3 1.1 3 2.5 0 1-.7 1.8-1.8 1.9l.8 1.8c2-.3 3.4-1.8 3.4-3.8 0-2.7-2.4-4.7-5.5-4.7-3.6 0-6.3 2.5-6.3 5.8 0 .8.2 1.6.5 2.3C4.9 12.8 4.4 11.4 4.4 10c0-3.7 3.2-6.4 7.6-6.4 1.5 0 2.9.4 4.1 1.1L14.8 2.4C13.9 2.1 13 2 12 2Z"/>
  </svg>`,
  protoss: `<svg viewBox="0 0 24 24" class="shell-emblem" aria-hidden="true">
    <path fill="currentColor" d="M12 2 6.5 9.5 9.2 22h1.9l-1-9.5L12 9.8l1.9 2.7-1 9.5h1.9L17.5 9.5 12 2Zm0 3.6 2.8 3.9L12 12.2 9.2 9.5 12 5.6ZM3 10.5l3.2 7.8-.7-5.1-2.5-2.7Zm18 0-2.5 2.7-.7 5.1 3.2-7.8Z"/>
  </svg>`
}

const lockSvg = `<svg viewBox="0 0 16 16" class="shell-lock" aria-hidden="true"><path fill="currentColor" d="M5 7V5a3 3 0 0 1 6 0v2h1.5c.8 0 1.5.7 1.5 1.5v5c0 .8-.7 1.5-1.5 1.5h-9A1.5 1.5 0 0 1 2 13.5v-5C2 7.7 2.7 7 3.5 7H5Zm1.8 0h2.4V5a1.2 1.2 0 1 0-2.4 0v2Z"/></svg>`

const guideItems: readonly [string, string][] = [
  ['胜负规则', '保住至少一座己方指挥中枢，摧毁敌方全部已开工中枢；暂停菜单内可主动投降并进入战绩结算。'],
  ['选取与编队', '左键点选/框选，双击选同屏同类单位，Shift 增选，Ctrl + 数字存编队，按数字选组、双按定位。'],
  ['行军与作战', '右键移动、攻击或采矿，Shift 队列追加；A 攻击移动，M 移动，S 停止，D 原地坚守。'],
  ['基建与训练', 'F3 选采掘车（Q 供能塔 / W 铸造厂 / E 哨戒塔 / R 指挥中枢）；F4 选铸造厂（Q 铁卫 / W 游隼 / E 火蝠）。'],
  ['火蝠平推', 'F1 选火蝠，Q 后左键锁定共同喷射方向（可空地预热），平推中右键保持朝向走位，满热强制散热 2 秒。'],
  ['生产调度台', '轻按 B 展开右侧调度台配置自动补员目标与辉晶预留；按住 B + 1~4 + Q/W/E 可不切屏快速加造。'],
  ['镜头与时间', '中键拖拽或方向键/屏幕边缘平移，滚轮缩放，空格回中枢，V 看敌营，J 跳交战区；Tab 切倍速，P / Esc 暂停。'],
]

export class GameShell {
  readonly root: HTMLElement
  private screen: ShellScreen = 'home'
  private campaignRace: RaceId = 'terran'
  private hoverCampaign?: RaceId
  private selectedMap: MapId = 'training'
  private scenario: Scenario = 'training'
  private localMap?: LocalMapSummary
  private lobbyNotice = '支持导入星际原版 SCM / SCX 与 JSON 地图（64–256 格，2–8 个出生点）'
  private lobbyError = false
  private busy = false
  private guideOpen = false
  private wideCamera = false
  private pointerX = 0
  private pointerY = 0
  private turntableYaw = 0
  private draggingStage?: {x: number, yaw: number, id: number}
  private readonly callbacks: ShellCallbacks
  private readonly fileInput: HTMLInputElement
  private readonly abort = new AbortController()

  constructor(parent: HTMLElement, callbacks: ShellCallbacks, initialScreen: ShellScreen = 'home',
              initialMap: MapId = 'training', initialScenario: Scenario = 'training') {
    this.callbacks = callbacks
    this.selectedMap = initialMap
    this.scenario = initialScenario
    this.root = document.createElement('div')
    this.root.id = 'game-shell'
    this.root.setAttribute('role', 'region')
    this.root.setAttribute('aria-label', '断层前线主界面')
    parent.append(this.root)

    this.fileInput = document.createElement('input')
    this.fileInput.type = 'file'
    this.fileInput.accept = '.scm,.scx,.json,application/json'
    this.fileInput.hidden = true
    parent.append(this.fileInput)

    const options = {signal: this.abort.signal}
    this.fileInput.addEventListener('change', () => void this.handleFile(), options)
    this.root.addEventListener('click', e => void this.handleClick(e), options)
    this.root.addEventListener('pointerover', e => {
      const pillar = (e.target as Element).closest<HTMLElement>('[data-shell^="campaign:"]')
      if (pillar) {
        const next = pillar.dataset.shell!.slice(9) as RaceId
        this.hoverCampaign = next
      }
    }, options)
    this.root.addEventListener('pointerout', e => {
      const pillar = (e.target as Element).closest<HTMLElement>('[data-shell^="campaign:"]')
      if (pillar && (!e.relatedTarget || !pillar.contains(e.relatedTarget as Node))) {
        this.hoverCampaign = undefined
      }
    }, options)

    // Interactive 3D podium drag-to-rotate on the open Versus center stage
    this.root.addEventListener('pointerdown', e => {
      const stage = (e.target as Element).closest<HTMLElement>('.versus-stage')
      if (!stage || (e.target as Element).closest('button')) return
      e.preventDefault()
      stage.setPointerCapture(e.pointerId)
      stage.dataset.dragging = 'true'
      this.draggingStage = {x: e.clientX, yaw: this.turntableYaw, id: e.pointerId}
    }, options)
    this.root.addEventListener('pointermove', e => {
      this.pointerX = Math.max(-1, Math.min(1, (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1))
      this.pointerY = Math.max(-1, Math.min(1, 1 - (e.clientY / Math.max(1, window.innerHeight)) * 2))
      if (this.draggingStage && e.pointerId === this.draggingStage.id) {
        this.turntableYaw = this.draggingStage.yaw + (e.clientX - this.draggingStage.x) * .011
      }
    }, options)
    const endDrag = (e: PointerEvent) => {
      if (!this.draggingStage || e.pointerId !== this.draggingStage.id) return
      this.draggingStage = undefined
      const stage = this.root.querySelector<HTMLElement>('.versus-stage')
      if (stage) delete stage.dataset.dragging
    }
    this.root.addEventListener('pointerup', endDrag, options)
    this.root.addEventListener('pointercancel', endDrag, options)

    window.addEventListener('keydown', e => {
      if (this.screen === 'battle' || e.isComposing) return
      if (e.key === 'Escape') {
        if (this.guideOpen) {
          e.preventDefault()
          this.guideOpen = false
          this.callbacks.playClick()
          this.render()
        } else if (this.screen !== 'home' && !this.busy) {
          e.preventDefault()
          this.callbacks.playClick()
          this.open('home')
        }
      }
    }, options)

    this.open(initialScreen)
  }

  get active(): boolean {
    return this.screen !== 'battle'
  }

  get dioramaState(): DioramaState {
    return {
      screen: this.screen === 'battle' ? 'home' : this.screen,
      scenario: this.scenario,
      campaignRace: this.hoverCampaign ?? this.campaignRace,
      pointerX: this.pointerX,
      pointerY: this.pointerY,
      turntableYaw: this.turntableYaw,
      wideCamera: this.wideCamera
    }
  }

  syncLocal(local: LocalMapSummary): void {
    this.localMap = local
    this.lobbyNotice = local.summary
    this.lobbyError = false
    if (this.active) this.render()
  }

  open(screen: ShellScreen, syncScenario?: Scenario, syncMap?: MapId): void {
    if (syncScenario) this.scenario = syncScenario
    if (syncMap && (syncMap !== 'local' || this.localMap)) this.selectedMap = syncMap
    this.screen = screen
    this.hoverCampaign = undefined
    this.draggingStage = undefined
    this.guideOpen = false
    this.busy = false
    if (screen === 'versus') this.turntableYaw = 0
    this.root.hidden = screen === 'battle'
    this.root.dataset.screen = screen
    document.documentElement.classList.toggle('shell-active', screen !== 'battle')
    this.callbacks.onScreenChange(screen)
    if (screen !== 'battle') this.render()
    else this.root.replaceChildren()
  }

  dispose(): void {
    document.documentElement.classList.remove('shell-active')
    this.abort.abort()
    this.fileInput.remove()
    this.root.remove()
  }

  private async handleFile(): Promise<void> {
    const file = this.fileInput.files?.[0]
    this.fileInput.value = ''
    if (!file || this.busy) return
    this.busy = true
    this.lobbyError = false
    this.lobbyNotice = '正在解析本地地图 ' + file.name + '…'
    this.render()
    try {
      const loaded = await this.callbacks.loadLocal(file)
      this.localMap = loaded
      this.selectedMap = 'local'
      this.lobbyNotice = loaded.summary
      this.lobbyError = false
      this.callbacks.playClick()
    } catch (error) {
      this.lobbyError = true
      this.lobbyNotice = '本地地图未能载入：' + (error instanceof Error ? error.message : String(error))
      this.callbacks.playClick(true)
    } finally {
      this.busy = false
      if (this.active) this.render()
    }
  }

  private async handleClick(e: MouseEvent): Promise<void> {
    const button = (e.target as Element).closest<HTMLButtonElement>('button')
    if (!button || button.disabled || this.busy) return
    if (button.dataset.action === 'start') {
      this.busy = true
      this.callbacks.playClick()
      try {
        await this.callbacks.quickTest()
        this.open('battle')
      } finally {
        this.busy = false
      }
      return
    }
    const cmd = button.dataset.shell
    if (!cmd) return
    if (cmd.startsWith('nav:')) {
      this.callbacks.playClick()
      this.open(cmd.slice(4) as ShellScreen)
      return
    }
    if (cmd === 'toggle-camera') {
      this.wideCamera = !this.wideCamera
      this.callbacks.playClick()
      this.render()
      return
    }
    if (cmd === 'reset-yaw') {
      this.turntableYaw = 0
      this.callbacks.playClick()
      return
    }
    if (cmd === 'toggle-mute') {
      this.callbacks.toggleMute()
      this.callbacks.playClick()
      this.render()
      return
    }
    if (cmd === 'toggle-guide') {
      this.guideOpen = !this.guideOpen
      this.callbacks.playClick()
      this.render()
      return
    }
    if (cmd.startsWith('campaign:')) {
      this.campaignRace = cmd.slice(9) as RaceId
      this.callbacks.playClick()
      this.render()
      return
    }
    if (cmd.startsWith('map:')) {
      const next = cmd.slice(4) as MapId
      if (next === 'local' && !this.localMap) return
      this.selectedMap = next
      this.lobbyError = false
      this.callbacks.playClick()
      this.render()
      return
    }
    if (cmd.startsWith('scenario:')) {
      this.scenario = cmd.slice(9) as Scenario
      this.callbacks.playClick()
      this.render()
      return
    }
    if (cmd === 'load-map') {
      this.callbacks.playClick()
      this.fileInput.click()
      return
    }
    if (cmd === 'launch-match') {
      if (this.selectedMap === 'local' && !this.localMap) {
        this.lobbyError = true
        this.lobbyNotice = '请先导入一张有效的本地 SCM、SCX 或 JSON 地图'
        this.callbacks.playClick(true)
        this.render()
        return
      }
      this.busy = true
      this.lobbyError = false
      this.render()
      try {
        await this.callbacks.launch({
          map: this.selectedMap,
          scenario: this.scenario,
          mapName: this.selectedMap === 'local' && this.localMap ? '本地 · ' + this.localMap.name : undefined
        })
        this.open('battle')
      } catch (error) {
        this.busy = false
        this.lobbyError = true
        this.lobbyNotice = error instanceof Error ? error.message : String(error)
        this.callbacks.playClick(true)
        this.render()
      }
    }
  }

  private renderTopBar(): string {
    const tab = (id: ShellScreen, label: string, en: string) =>
      `<button type="button" class="shell-tab${this.screen === id ? ' active' : ''}" data-shell="nav:${id}" aria-current="${this.screen === id ? 'page' : 'false'}">
        <b>${label}</b><small>${en}</small>
      </button>`
    const muted = this.callbacks.isMuted()
    const camToggle = this.screen === 'home'
      ? `<button type="button" class="shell-util" data-shell="toggle-camera" title="切换主界面 3D 镜头景别">
          <span>3D 机位：${this.wideCamera ? '轨道全景' : '前哨特写'}</span>
        </button>`
      : ''
    return `<header class="shell-header">
      <div class="shell-brand">
        ${factionEmblems.terran}
        <div><b>断层前线</b><small>FAULTLINE FRONT</small></div>
      </div>
      <nav class="shell-nav" aria-label="主导航">
        ${tab('home', '主页', 'HOME')}
        ${tab('campaign', '战役', 'CAMPAIGN')}
        ${tab('versus', '对战', 'VERSUS')}
      </nav>
      <div class="shell-tools">
        ${camToggle}
        <button type="button" class="shell-util" data-shell="toggle-guide" aria-expanded="${this.guideOpen}">
          ${glyph('help')}<span>指挥手册</span>
        </button>
        <button type="button" class="shell-util" data-shell="toggle-mute" aria-label="音效开关">
          ${glyph(muted ? 'mute' : 'sound')}<span>${muted ? '已静音' : '音效'}</span>
        </button>
        <div class="shell-profile" aria-label="当前玩家状态">
          <span class="profile-avatar">${factionEmblems.terran}</span>
          <div><b>指挥官</b><small>单机战术终端</small></div>
        </div>
      </div>
    </header>`
  }

  private renderHome(): string {
    return `<main class="shell-stage-home">
      <aside class="home-dock">
        <div class="home-spotlight">
          <span class="shell-kicker">KOPRULU TACTICAL CLIENT · 20 HZ</span>
          <h1>断层前线</h1>
          <p>实时三维即时战略对抗。采集辉晶、扩张前哨产线，率领铁卫机甲、游隼战车与重装火蝠编队摧毁敌军中枢。</p>
          <div class="home-cta-row">
            <button type="button" class="sc2-play-btn" data-shell="nav:versus">
              ${glyph('advance')}<span><b>进入对战</b><small>种族与地图大厅</small></span>
            </button>
            <button type="button" class="sc2-quick-btn" data-action="start">
              ${glyph('start')}<span><b>快速测试</b><small>默认训练场直开</small></span>
            </button>
          </div>
        </div>

        <section class="home-tiles" aria-label="模式快捷入口">
          <button type="button" class="home-tile" data-shell="nav:campaign">
            <span class="tile-tag locked">剧情暂未开放</span>
            <b>战役 · 断层三部曲</b>
            <small>检阅三族剧情篇章与世界观档案</small>
          </button>
          <button type="button" class="home-tile active-tile" data-shell="nav:versus">
            <span class="tile-tag live">1v1 遭遇战</span>
            <b>对战 · 选族与地图</b>
            <small>3D 兵种检视 · 内置三图与 SCM/SCX 导入</small>
          </button>
        </section>
      </aside>
      <div class="home-scene-caption" aria-hidden="true">
        <span>实时 3D 渲染舞台　·　火蝠 07 ＆ 机枪兵 08 前哨编队</span>
      </div>
    </main>`
  }

  private renderCampaign(): string {
    const active = campaigns[this.campaignRace]
    const pillars = (['terran', 'zerg', 'protoss'] as const).map(id => {
      const item = campaigns[id]
      const current = this.campaignRace === id
      return `<button type="button" class="campaign-pillar race-${id}${current ? ' active' : ''}" data-shell="campaign:${id}" aria-pressed="${current}">
        <div class="pillar-header">
          <small>${item.en}</small>
          <span class="shell-badge locked">${lockSvg}剧情暂未开放</span>
        </div>
        <div class="pillar-emblem">${factionEmblems[id]}</div>
        <div class="pillar-body">
          <span class="pillar-act">${item.act}</span>
          <h2>${item.title}</h2>
          <p>${item.summary}</p>
        </div>
      </button>`
    }).join('')

    return `<main class="shell-stage-campaign">
      <div class="campaign-triptych" role="group" aria-label="三部曲战役选择">${pillars}</div>
      <footer class="campaign-dock" aria-live="polite">
        <div class="campaign-dock-info">
          <small>${active.act}　·　${active.faction}</small>
          <h3>《${active.title}》<span>剧情暂未开放</span></h3>
          <p>${active.detail}</p>
        </div>
        <div class="campaign-dock-actions">
          <button type="button" class="sc2-play-btn" disabled>${lockSvg}<span><b>开始战役</b><small>剧情暂未开放</small></span></button>
          <button type="button" class="sc2-sub-btn" data-shell="nav:versus">前往对战大厅</button>
          <button type="button" data-shell="nav:home">返回主页</button>
        </div>
      </footer>
    </main>`
  }

  private renderVersus(): string {
    const mapCards = mapPresets.map(m => {
      const size = mapSize(m.id)
      const layout = mapLayout(m.id)
      const selected = this.selectedMap === m.id
      return `<button type="button" class="lobby-map-item${selected ? ' active' : ''}" data-shell="map:${m.id}" aria-pressed="${selected}">
        <div><b>${m.name}</b><small>${m.tag}</small></div>
        <span>${size.width}×${size.height} · ${layout.ores.length}矿</span>
      </button>`
    }).join('')

    const localCard = this.localMap ? `<button type="button" class="lobby-map-item${this.selectedMap === 'local' ? ' active' : ''}" data-shell="map:local" aria-pressed="${this.selectedMap === 'local'}">
      <div><b>本地 · ${escapeHtml(this.localMap.name)}</b><small>外部导入布局 · 风暴矿脊风貌</small></div>
      <span>${escapeHtml(this.localMap.summary)}</span>
    </button>` : ''

    const activePreset = mapPresets.find(m => m.id === this.selectedMap)
    const activeSize = this.selectedMap === 'local' && this.localMap ? this.localMap.region.size : mapSize(this.selectedMap)
    const activeLayout = this.selectedMap === 'local' && this.localMap ? this.localMap.region.layout : mapLayout(this.selectedMap)
    const mapTitle = this.selectedMap === 'local' && this.localMap ? '本地 · ' + escapeHtml(this.localMap.name) : activePreset?.name ?? '原训练矿区'
    const mapPlayers = this.selectedMap === 'local' && this.localMap
      ? `${activeLayout.starts.length} 个出生点（两队合控）`
      : activePreset?.players ?? ''
    const mapBrief = this.selectedMap === 'local' && this.localMap
      ? '解析本地地图真实通行网格、高地层级、坡道与矿点，共享风暴矿脊三维地貌渲染。'
      : activePreset?.brief ?? ''

    const rosterKinds: readonly Kind[] = this.scenario === 'training'
      ? ['firebat', 'striker', 'ranger', 'worker']
      : ['striker', 'ranger', 'worker']
    const unitsHtml = rosterKinds.map(kind =>
      `<span class="unit-chip">${icon(kind) || glyph(kind)}<b>${D[kind].name}</b></span>`
    ).join('')

    return `<main class="shell-stage-versus">
      <aside class="versus-left" aria-label="种族与开局编制">
        <header class="versus-panel-head">
          <small>SELECT RACE</small>
          <h2>选择阵营种族</h2>
        </header>

        <div class="sc2-race-list" role="group" aria-label="阵营种族">
          <button type="button" class="sc2-race-plate active" aria-pressed="true">
            <span class="race-icon">${factionEmblems.terran}</span>
            <span class="race-text"><b>人类　TERRAN</b><small>断层工业远征军 · 已开放</small></span>
          </button>
          <button type="button" class="sc2-race-plate locked" disabled title="异虫尚未制作完成，暂不开放">
            <span class="race-icon">${factionEmblems.zerg}</span>
            <span class="race-text"><b>异虫　ZERG</b><small>${lockSvg}暂未开放</small></span>
          </button>
          <button type="button" class="sc2-race-plate locked" disabled title="星灵尚未制作完成，暂不开放">
            <span class="race-icon">${factionEmblems.protoss}</span>
            <span class="race-text"><b>星灵　PROTOSS</b><small>${lockSvg}暂未开放</small></span>
          </button>
        </div>

        <div class="versus-block">
          <label class="block-label">开局部署编制（实时切换中央 3D 站台）</label>
          <div class="roster-toggle" role="group" aria-label="开局编制">
            <button type="button" class="${this.scenario === 'training' ? 'active' : ''}" data-shell="scenario:training" aria-pressed="${this.scenario === 'training'}">
              <b>火蝠训练编制</b><small>17 人口 · 增配 3 名火蝠</small>
            </button>
            <button type="button" class="${this.scenario === 'classic' ? 'active' : ''}" data-shell="scenario:classic" aria-pressed="${this.scenario === 'classic'}">
              <b>标准对战开局</b><small>11 人口 · 经典基础部队</small>
            </button>
          </div>
        </div>

        <div class="versus-block opponent-box">
          <label class="block-label">对手席位（队伍 2 · 红方）</label>
          <div class="opponent-row">
            ${factionEmblems.terran}
            <div><b>电脑 AI · 人类（断层工业）</b><small>标准运营进攻 · 75 秒起周期波次推进</small></div>
          </div>
        </div>

        <div class="versus-launch-dock">
          <button type="button" class="sc2-play-btn full" data-shell="launch-match" ${this.busy ? 'disabled' : ''}>
            ${glyph('start')}<span><b>${this.busy ? '正在部署战区…' : '开始游戏'}</b><small>进入单局后立即开战</small></span>
          </button>
          <div class="versus-sub-actions">
            <button type="button" data-action="start" ${this.busy ? 'disabled' : ''}>快速测试默认图</button>
            <button type="button" data-shell="nav:home" ${this.busy ? 'disabled' : ''}>返回主页</button>
          </div>
        </div>
      </aside>

      <section class="versus-stage" aria-label="3D 种族兵种检视台">
        <div class="podium-hud">
          <div class="podium-title">
            <b>人类 · ${this.scenario === 'training' ? '重装火蝠前线编队' : '标准装甲机动编队'}</b>
            <small>左右拖动中央舞台可 360° 旋转检视 3D 单位</small>
          </div>
          <div class="podium-units">${unitsHtml}</div>
        </div>
      </section>

      <aside class="versus-right" aria-label="地图选择与战术预览">
        <header class="versus-panel-head">
          <div><small>MAP POOL</small><h2>战场地图</h2></div>
          <button type="button" class="lobby-upload" data-shell="load-map" ${this.busy ? 'disabled' : ''}>导入本地地图…</button>
        </header>

        <div class="radar-card">
          <canvas class="shell-map-canvas" width="304" height="184" aria-label="所选地图战术雷达预览"></canvas>
          <div class="radar-specs">
            <div class="radar-title-row"><h3>${mapTitle}</h3><span>${activeSize.width} × ${activeSize.height}</span></div>
            <div class="radar-pills"><span>${mapPlayers}</span><span>${activeLayout.ores.length} 处辉晶矿</span></div>
            <p>${mapBrief}</p>
          </div>
        </div>

        <div class="lobby-map-list">${mapCards}${localCard}</div>
        <p class="lobby-map-note" data-error="${this.lobbyError}">${escapeHtml(this.lobbyNotice)}</p>
      </aside>
    </main>`
  }

  private renderGuideModal(): string {
    if (!this.guideOpen) return ''
    const rows = guideItems.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')
    return `<div class="shell-guide-backdrop" role="dialog" aria-modal="true" aria-label="指挥手册">
      <section class="shell-guide-dialog">
        <header><h2>指挥手册</h2><button type="button" data-shell="toggle-guide">关闭 (Esc)</button></header>
        <dl>${rows}</dl>
      </section>
    </div>`
  }

  render(): void {
    if (this.screen === 'battle') return
    const body = this.screen === 'campaign' ? this.renderCampaign()
      : this.screen === 'versus' ? this.renderVersus()
      : this.renderHome()
    this.root.innerHTML = this.renderTopBar() + body + this.renderGuideModal()
    if (this.screen === 'versus') {
      const canvas = this.root.querySelector<HTMLCanvasElement>('.shell-map-canvas')
      if (canvas) drawMapPreview(canvas, this.selectedMap, this.localMap?.region)
    }
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}
