import type {
  MultiplayerStateSnapshot,
  RoomSummary,
} from '../../../../application/contracts.ts'
import {
  RULE_TITLE,
  connStatusLabel,
  el,
  mkBtn,
  rttTone,
} from './helpers.ts'

export type BrowserFilterState = {
  query: string
  teamSize: 0 | 1 | 2 | 3 | 4
  onlyOpen: boolean
}

export type BrowserViewCallbacks = {
  onConnectToggle: (serverUrl: string) => void
  onRetryConnect: (serverUrl: string) => void
  onSetPlayerName: (name: string) => void
  onSetServerUrl: (url: string) => void
  onRefresh: () => void
  onOpenCreate: () => void
  onCreateP2p: () => void
  onJoinP2p: () => void
  onQuickJoin: (teamSize?: 1 | 2 | 3 | 4) => void
  onJoinByCode: (code: string) => void
  onJoinRoom: (room: RoomSummary) => void
  onFilterChange: (next: BrowserFilterState) => void
}

export class MultiplayerBrowserView {
  readonly root: HTMLElement
  private readonly dot: HTMLElement
  private readonly connLabel: HTMLElement
  private readonly rttBadge: HTMLElement
  private readonly connBtn: HTMLButtonElement
  private readonly nameInput: HTMLInputElement
  private readonly urlInput: HTMLInputElement

  readonly matchmaking = el('section','mp-mm-panel')

  // Room action controls
  private readonly quickJoinBtn: HTMLButtonElement
  private readonly createBtn: HTMLButtonElement
  private readonly codeInput: HTMLInputElement
  private readonly joinBtn: HTMLButtonElement
  private readonly refreshBtn: HTMLButtonElement
  private readonly searchInput: HTMLInputElement
  private readonly openOnlyBtn: HTMLButtonElement
  private readonly sizeButtons = new Map<0 | 1 | 2 | 3 | 4, HTMLButtonElement>()
  private readonly statsEl: HTMLElement
  private readonly errorBanner: HTMLElement
  private readonly listBody: HTMLElement

  private filter: BrowserFilterState = {query: '', teamSize: 0, onlyOpen: false}
  private lastState?: MultiplayerStateSnapshot
  private lastListSig = ''
  private lastIdentitySig = ''
  private lastStatus = ''
  private readonly p2pBar:HTMLElement

  constructor(private readonly cb: BrowserViewCallbacks) {
    this.root = el('section', 'mp-browser')
    this.root.setAttribute('aria-label', '多人联机大厅')

    // 1. Server Connection & Commander Identity Bar
    const connBar = el('header', 'mp-conn-bar v19-plate-box')
    const statusCluster = el('div', 'mp-conn-status')
    this.dot = el('span', 'mp-conn-dot disconnected')
    this.connLabel = el('strong', 'mp-conn-label', '未连接')
    this.rttBadge = el('span', 'mp-rtt-pill idle', '—')
    statusCluster.append(this.dot, this.connLabel, this.rttBadge)

    const identityCluster = el('div', 'mp-conn-fields')
    const nameField = el('label', 'mp-field-inline')
    nameField.append(el('span', '', '指挥官'))
    this.nameInput = document.createElement('input')
    this.nameInput.type = 'text'
    this.nameInput.maxLength = 18
    this.nameInput.placeholder = '输入昵称'
    this.nameInput.setAttribute('aria-label', '指挥官昵称')
    this.nameInput.onchange = () => {
      const v = this.nameInput.value.trim()
      if (v) this.cb.onSetPlayerName(v)
    }
    this.nameInput.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        this.nameInput.blur()
      }
    }
    nameField.append(this.nameInput)

    const urlField = el('label', 'mp-field-inline mp-field-server')
    urlField.append(el('span', '', '服务器'))
    this.urlInput = document.createElement('input')
    this.urlInput.type = 'text'
    this.urlInput.placeholder = 'ws://localhost:8787/ws'
    this.urlInput.setAttribute('aria-label', '联机服务器地址')
    this.urlInput.onchange = () => {
      const v = this.urlInput.value.trim()
      if (v) this.cb.onSetServerUrl(v)
    }
    this.urlInput.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        const v = this.urlInput.value.trim()
        if (v) this.cb.onSetServerUrl(v)
        this.cb.onConnectToggle(v)
      }
    }
    urlField.append(this.urlInput)
    identityCluster.append(nameField, urlField)

    this.connBtn = mkBtn('连接服务器', 'v19-btn amber mp-conn-btn')
    this.connBtn.onclick = () => this.cb.onConnectToggle(this.urlInput.value.trim())
    connBar.append(statusCluster, identityCluster, this.connBtn)

    // 3. Room Action Strip (Quick Join + Create Room + 6-char Code Join + Refresh)
    const actionBar = el('div', 'mp-action-bar v19-plate-box')
    const leftActs = el('div', 'mp-action-left')
    this.createBtn = mkBtn('进入对战备战', 'v19-btn amber mp-create-btn')
    this.createBtn.onclick = () => this.cb.onOpenCreate()
    this.quickJoinBtn = mkBtn('⚡ 快速加入公开房', 'v19-btn mp-quick-btn', '优先加入人数最多、未满且无密码的公开房间')
    this.quickJoinBtn.onclick = () => this.cb.onQuickJoin(this.filter.teamSize || undefined)
    leftActs.append(this.createBtn, this.quickJoinBtn)

    const directJoin = el('div', 'mp-direct-join')
    directJoin.append(el('span', 'mp-direct-label', '房号直连'))
    this.codeInput = document.createElement('input')
    this.codeInput.type = 'text'
    this.codeInput.maxLength = 8
    this.codeInput.placeholder = '输入 6 位房号'
    this.codeInput.setAttribute('aria-label', '房号直连')
    this.codeInput.oninput = () => {
      const pos = this.codeInput.selectionStart
      const up = this.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
      if (this.codeInput.value !== up) {
        this.codeInput.value = up
        if (pos !== null) {
          try { this.codeInput.setSelectionRange(pos, pos) } catch { /* ignore */ }
        }
      }
    }
    this.codeInput.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        this.submitCodeJoin()
      }
    }
    this.joinBtn = mkBtn('加入', 'v19-btn mp-act-btn')
    this.joinBtn.onclick = () => this.submitCodeJoin()
    this.refreshBtn = mkBtn('↻ 刷新', 'v19-btn mp-act-btn')
    this.refreshBtn.onclick = () => this.cb.onRefresh()
    directJoin.append(this.codeInput, this.joinBtn, this.refreshBtn)
    actionBar.append(leftActs, directJoin)

    // 3.5 Serverless P2P Frame-Sync Bar (always available even with zero server)
    const p2pBar = this.p2pBar = el('section', 'mp-p2p-bar v19-plate-box')
    p2pBar.setAttribute('aria-label', '无服 P2P 帧同步直连')
    const p2pCopy = el('div', 'mp-p2p-copy')
    p2pCopy.append(
      el('strong', '', '无服 P2P 直连（确定性帧同步 · 零服务器可玩）'),
      el('small', '', '无服务器或服务器算力受限时，浏览器之间通过 WebRTC 直连组局（支持 1V1–4V4 与电脑 AI）'),
    )
    const p2pBtns = el('div', 'mp-p2p-actions')
    const p2pHostBtn = mkBtn('⚡ 创建无服 P2P 房', 'v19-btn amber mp-p2p-btn')
    p2pHostBtn.onclick = () => this.cb.onCreateP2p()
    const p2pJoinBtn = mkBtn('粘贴 P2P 邀请码加入', 'v19-btn mp-p2p-btn')
    p2pJoinBtn.onclick = () => this.cb.onJoinP2p()
    p2pBtns.append(p2pHostBtn, p2pJoinBtn)
    p2pBar.append(p2pCopy, p2pBtns)

    // 4. Error / Notice Banner
    this.errorBanner = el('div', 'mp-error-banner', '')
    this.errorBanner.setAttribute('role', 'alert')
    this.errorBanner.hidden = true

    // 5. Filter & Room Directory Panel
    const hall = el('section', 'mp-hall-panel v19-boiler-box')
    const filterRow = el('div', 'mp-filter-row')
    const sizeTabs = el('div', 'mp-size-tabs')
    sizeTabs.setAttribute('role', 'group')
    sizeTabs.setAttribute('aria-label', '按地图可容纳人数筛选')
    for (const sz of [0, 1, 2, 3, 4] as const) {
      const label = ['全部地图','2 人','3–4 人','5–6 人','7–8 人'][sz]
      const b = mkBtn(label, 'mp-pill' + (sz === 0 ? ' active' : ''))
      b.setAttribute('aria-pressed', String(sz === 0))
      b.onclick = () => {
        this.filter = {...this.filter, teamSize: sz}
        this.syncFilterUI()
        this.cb.onFilterChange(this.filter)
        this.rebuildRoomList(true)
      }
      this.sizeButtons.set(sz, b)
      sizeTabs.append(b)
    }

    this.openOnlyBtn = mkBtn('仅看等待中', 'mp-pill')
    this.openOnlyBtn.setAttribute('aria-pressed', 'false')
    this.openOnlyBtn.onclick = () => {
      this.filter = {...this.filter, onlyOpen: !this.filter.onlyOpen}
      this.syncFilterUI()
      this.cb.onFilterChange(this.filter)
      this.rebuildRoomList(true)
    }

    const searchWrap = el('label', 'mp-search-box')
    searchWrap.append(el('span', 'mp-search-icon', '⌕'))
    this.searchInput = document.createElement('input')
    this.searchInput.type = 'search'
    this.searchInput.placeholder = '搜索房名、房号、房主或地图…'
    this.searchInput.setAttribute('aria-label', '搜索房间')
    this.searchInput.oninput = () => {
      this.filter = {...this.filter, query: this.searchInput.value}
      this.cb.onFilterChange(this.filter)
      this.rebuildRoomList(true)
    }
    searchWrap.append(this.searchInput)

    this.statsEl = el('span', 'mp-hall-stats', '0 个公开房间')
    filterRow.append(sizeTabs, this.openOnlyBtn, searchWrap, this.statsEl)

    const colHead = el('div', 'mp-room-table-head')
    for (const h of ['房间名称 / 房号', '房主', '规模', '当前地图', '人数', '状态', '操作']) {
      colHead.append(el('span', '', h))
    }

    this.listBody = el('div', 'mp-room-list')
    hall.append(filterRow, colHead, this.listBody)

    this.root.append(connBar, this.matchmaking, actionBar, p2pBar, this.errorBanner, hall)
  }

  private submitCodeJoin(): void {
    if(this.joinBtn.disabled)return
    const code = this.codeInput.value.trim().toUpperCase()
    if (!code) {
      this.codeInput.focus()
      return
    }
    this.cb.onJoinByCode(code)
  }

  private syncFilterUI(): void {
    for (const [sz, b] of this.sizeButtons) {
      const active = this.filter.teamSize === sz
      b.classList.toggle('active', active)
      b.setAttribute('aria-pressed', String(active))
    }
    this.openOnlyBtn.classList.toggle('active', this.filter.onlyOpen)
    this.openOnlyBtn.setAttribute('aria-pressed', String(this.filter.onlyOpen))
  }

  update(state: MultiplayerStateSnapshot): void {
    this.lastState = state

    // Strictly in-place connection & RTT updates
    this.dot.className = 'mp-conn-dot ' + state.status
    this.connLabel.textContent = connStatusLabel(state.status, state.rttMs)
    if (state.status === 'connected') {
      this.rttBadge.textContent = state.rttMs > 0 ? `${state.rttMs} ms` : '在线'
      this.rttBadge.className = 'mp-rtt-pill ' + rttTone(state.rttMs)
    } else {
      this.rttBadge.textContent = state.status === 'connecting' || state.status === 'reconnecting' ? '握手' : '离线'
      this.rttBadge.className = 'mp-rtt-pill idle'
    }

    const connected = state.status === 'connected'
    if (this.lastStatus !== state.status) {
      this.lastStatus = state.status
      const busyConn = state.status === 'connecting' || state.status === 'reconnecting'
      this.connBtn.textContent = connected ? '断开连接' : busyConn ? '停止重连' : '连接服务器'
      this.connBtn.classList.toggle('amber', !connected && !busyConn)
      this.refreshBtn.disabled = !connected
      this.rebuildRoomList(true)
    }

    const matching=!!state.matchmaking.ticket || !!state.matchmaking.proposal
    this.createBtn.disabled = matching
    this.p2pBar.inert = matching
    this.quickJoinBtn.disabled = this.joinBtn.disabled = !connected || matching

    const identitySig = `${state.playerName}|${state.serverUrl}`
    if (identitySig !== this.lastIdentitySig) {
      this.lastIdentitySig = identitySig
      if (document.activeElement !== this.nameInput) this.nameInput.value = state.playerName
      if (document.activeElement !== this.urlInput) this.urlInput.value = state.serverUrl
    }

    const showErr = Boolean(state.error) && connected
    this.errorBanner.hidden = !showErr
    this.errorBanner.textContent = showErr ? state.error : ''

    this.rebuildRoomList(false)
  }

  private rebuildRoomList(force: boolean): void {
    const state = this.lastState
    if (!state) return
    const sig = JSON.stringify({
      status: state.status,
      error: state.error,
      rooms: state.rooms,
      filter: this.filter,
      matching: !!state.matchmaking.ticket || !!state.matchmaking.proposal,
    })
    if (!force && sig === this.lastListSig) return
    this.lastListSig = sig

    if (state.status !== 'connected') {
      this.statsEl.textContent = state.status === 'reconnecting' ? '重连中' : '等待连接'
      const empty = el('div', 'mp-empty-state v19-crt')
      const heading = state.status === 'connecting'
        ? '正在接入权威联机服…'
        : state.status === 'reconnecting'
          ? '联机服连接中断，正在自动重试…'
          : '尚未连接联机服务器'
      empty.append(
        el('strong', '', heading),
        el('p', '', state.error || '请点击右上角「连接服务器」，或在本机启动联机服。'),
      )
      const tips = el('div', 'mp-empty-tips')
      tips.append(
        el('code', '', 'npm run server'),
        el('span', '', '默认 8787 端口；若端口冲突可用 PORT=8797 npm run server 并在上方修改地址'),
      )
      const ctaRow = el('div', 'mp-empty-actions')
      const retryBtn = mkBtn('↻ 立即重新连接', 'v19-btn amber mp-empty-cta')
      retryBtn.onclick = () => this.cb.onRetryConnect(this.urlInput.value.trim())
      const p2pCta = mkBtn('⚡ 无服务器直接建 P2P 房', 'v19-btn mp-empty-cta')
      p2pCta.onclick = () => this.cb.onCreateP2p()
      const p2pJoinCta = mkBtn('粘贴 P2P 邀请码加入', 'v19-btn mp-empty-cta')
      p2pJoinCta.onclick = () => this.cb.onJoinP2p()
      ctaRow.append(retryBtn, p2pCta, p2pJoinCta)
      empty.append(tips, ctaRow)
      this.listBody.replaceChildren(empty)
      return
    }

    const q = this.filter.query.trim().toLowerCase()
    const filtered = state.rooms.filter(r => {
      const capacityGroup = r.mapBased && r.starts ? Math.ceil(r.starts/2) : r.teamSize
      if (this.filter.teamSize && capacityGroup !== this.filter.teamSize) return false
      if (this.filter.onlyOpen && r.status !== 'lobby') return false
      if (q) {
        const hay = `${r.name} ${r.code} ${r.hostName} ${r.mapTitle}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    const lobbyCount = filtered.filter(r => r.status === 'lobby').length
    this.statsEl.textContent = `显示 ${filtered.length} / ${state.rooms.length} 房（${lobbyCount} 待开战）`

    if (!filtered.length) {
      const empty = el('div', 'mp-empty-state v19-crt')
      empty.append(
        el('strong', '', state.rooms.length ? '没有匹配筛选条件的房间' : '当前暂无公开房间'),
        el('p', '', state.rooms.length
          ? '可清空搜索词、放宽规模筛选，或用上方 6 位房号加入公开桌。'
          : '可直接点上方「开始匹配」快速开局，或点「进入对战备战」自定义地图与席位。'),
      )
      if (!state.rooms.length) {
        const cta = mkBtn('进入对战备战', 'v19-btn amber mp-empty-cta')
        cta.disabled = !!state.matchmaking.ticket || !!state.matchmaking.proposal
        cta.onclick = () => this.cb.onOpenCreate()
        empty.append(cta)
      }
      this.listBody.replaceChildren(empty)
      return
    }

    const prevScroll = this.listBody.scrollTop
    const frag = document.createDocumentFragment()
    for (const r of filtered) {
      const full = r.humanCount >= r.maxHumans
      const canJoin = r.status === 'lobby' && !full && !r.countdownEndsAt && !state.matchmaking.ticket && !state.matchmaking.proposal
      const row = el('article', `mp-room-row ${r.status}${full && r.status === 'lobby' ? ' full' : ''}`)

      const nameCell = el('div', 'mp-col-name')
      const titleLine = el('div', 'mp-room-title-line')
      if (r.hasPassword) {
        const lock = el('span', 'mp-lock-badge', '🔒')
        lock.title = '此房间需要密码'
        titleLine.append(lock)
      }
      titleLine.append(el('b', 'mp-room-title', r.name))
      const codeLine = el('div', 'mp-room-sub-line')
      codeLine.append(el('small', 'mp-room-code', `#${r.code}`))
      codeLine.append(el(
        'span',
        `mp-sync-pill ${r.syncMode === 'lockstep' ? 'lockstep' : 'state'}`,
        r.syncMode === 'lockstep' ? '帧同步' : '状态同步',
      ))
      if (r.rules) codeLine.append(el('small', 'mp-room-code', RULE_TITLE[r.rules]))
      nameCell.append(titleLine, codeLine)

      const hostCell = el('div', 'mp-col-host', r.hostName)
      const sizeCell = el('div', 'mp-col-size')
      sizeCell.append(el('span', 'mp-size-chip', r.mapBased ? (r.starts??r.maxHumans)+' 人图' : `${r.teamSize}V${r.teamSize}`))
      const mapCell = el('div', 'mp-col-map', r.mapTitle)
      mapCell.title = r.mapTitle

      const countCell = el('div', 'mp-col-count', `${r.humanCount} / ${r.maxHumans}`)
      const statusCell = el('div', 'mp-col-status')
      statusCell.append(el(
        'span',
        `mp-status-pill ${r.status === 'playing' ? 'playing' : full ? 'full' : 'lobby'}`,
        r.status === 'playing' ? '激战中' : r.countdownEndsAt ? '即将开战' : full ? '已满员' : r.pendingTeams?.length ? '等待确认' : '等待中',
      ))

      const actCell = el('div', 'mp-col-act')
      const joinLabel = r.status === 'playing' ? '激战中' : r.countdownEndsAt ? '即将开战' : full ? '已满员' : r.hasPassword ? '输入密码加入' : '加入'
      const btn = mkBtn(joinLabel, 'v19-btn mp-row-join' + (canJoin ? ' amber' : ''))
      btn.disabled = !canJoin
      btn.onclick = () => this.cb.onJoinRoom(r)
      actCell.append(btn)

      row.append(nameCell, hostCell, sizeCell, mapCell, countCell, statusCell, actCell)
      frag.append(row)
    }
    this.listBody.replaceChildren(frag)
    if (prevScroll > 0) this.listBody.scrollTop = prevScroll
  }
}
