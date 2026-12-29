import type {
  MultiplayerStateSnapshot,
  RoomSeatView,
  RoomStateSnapshot,
  SyncMode,
} from '../../../../application/contracts.ts'
import type {MatchRules, RosterMode} from '../../../../domain/shared.ts'
import {getCatalogMapById} from '../../../maps/map-library.ts'
import type {LocalMapSummary, RaceId} from '../../types.ts'
import {drawRadar} from '../versus-lobby/tactical.mjs'
import {
  BRAINS,
  RACES, RACE_TITLE, hasCrosscraftPacks, RULES, RULE_TITLE, RULE_DESC,
  ROSTER_SHORT,
  ROSTER_TITLE,
  SIDES,
  el,
  formatChatTime,
  mkBtn,
  plainMapTitle,
  radarSeatsFromRoom,
  roomMapMetaText,
  raceBadge,
  rttTone,
  seatRoleSummary,
} from './helpers.ts'

export type RoomViewCallbacks = {
  onCopyInvite: (room: RoomStateSnapshot) => void
  onOpenP2pInvite: () => void
  onSetRules: (rules: MatchRules) => void
  onToggleSyncMode: (nextMode: SyncMode) => void
  onOpenSettings: (room: RoomStateSnapshot) => void
  onShuffleTeams: () => void
  onLeave: () => void
  onChangeTeamSize: (size: 1 | 2 | 3 | 4) => void
  onOpenMapVault: () => void
  onImportLocalMap: () => void
  onFillSideCpu: (side: 0 | 1) => void
  onClearSideCpu: (side: 0 | 1) => void
  onTakeSeat: (seat: RoomSeatView) => void
  onEditSeat: (seat: RoomSeatView, isMe: boolean) => void
  onPickMyRace: (seat: RoomSeatView, race: RaceId | 'random') => void
  onPickMyRoster: (seat: RoomSeatView, rosterMode: RosterMode) => void
  onToggleReady: (seat: RoomSeatView) => void
  onStartMatch: () => void
  onCancelCountdown: () => void
  onSendChat: (text: string) => void
}

/**
 * Wide 3-column V19 room staging bay:
 * - Left: 2D CRT Tactical Radar synced with room map & live seats
 * - Center: Spacious 1V1–4V4 dual-faction seat banks + quick self race/roster controls
 * - Right: Dedicated room chat terminal with non-disruptive auto-scroll
 * - Updates RTT pill strictly in-place so 3s pings never tear down inputs, buttons, or scroll.
 */
export class MultiplayerRoomView {
  readonly root: HTMLElement
  private readonly headTitle: HTMLElement
  private readonly headCode: HTMLElement
  private readonly headBadges: HTMLElement
  private readonly rttBadge: HTMLElement
  private readonly sizeButtons = new Map<1 | 2 | 3 | 4, HTMLButtonElement>()
  private readonly syncToggleBtn: HTMLButtonElement
  private readonly settingsBtn: HTMLButtonElement
  private readonly shuffleBtn: HTMLButtonElement
  private readonly copyBtn: HTMLButtonElement
  private readonly leaveBtn: HTMLButtonElement

  private readonly legend = el('div', 'mp-radar-legend')
  private readonly rulesBtns = new Map<MatchRules, HTMLButtonElement>()
  private readonly mapTitleEl: HTMLElement
  private readonly mapMetaEl: HTMLElement
  private readonly mapSubEl: HTMLElement
  private readonly mapCanvas: HTMLCanvasElement
  private readonly mapEmptyEl: HTMLElement
  private readonly mapWarnEl: HTMLElement
  private readonly mapActionsEl: HTMLElement
  private readonly mapGuestHintEl: HTMLElement

  private readonly teamsHost: HTMLElement
  private readonly myStrip: HTMLElement

  private readonly chatLog: HTMLElement
  private readonly chatCount: HTMLElement
  private readonly chatInput: HTMLInputElement
  private readonly chatSendBtn: HTMLButtonElement

  private readonly summaryEl: HTMLElement
  private readonly errorEl: HTMLElement
  private readonly ignitionWrap: HTMLElement

  private lastRoom?: RoomStateSnapshot
  private lastState?: MultiplayerStateSnapshot
  private lastLocalMap?: LocalMapSummary
  private lastHeaderSig = ''
  private lastSeatsSig = ''
  private lastMapMetaSig = ''
  private lastRadarSig = ''
  private lastChatSig = ''
  private lastFooterSig = ''
  private countdownTimerId = 0
  private readonly resizeObs: ResizeObserver

  constructor(private readonly cb: RoomViewCallbacks) {
    this.root = el('section', 'mp-room')
    this.root.setAttribute('aria-label', '多人联机房间整备室')

    // 1. Room Header Strip
    const head = el('header', 'mp-room-header v19-plate-box')
    const titleGroup = el('div', 'mp-room-title-group')
    this.headTitle = el('h2', 'mp-room-name', '')
    this.headCode = el('span', 'mp-code-pill', '')
    this.headBadges = el('div', 'mp-room-badges')
    this.rttBadge = el('span', 'mp-rtt-pill idle', '在线')
    titleGroup.append(this.headTitle, this.headCode, this.headBadges, this.rttBadge)

    const sizeNav = el('nav', 'mp-room-sizes')
    sizeNav.setAttribute('aria-label', '调整对战规模')
    for (const sz of [1, 2, 3, 4] as const) {
      const b = mkBtn(`${sz}V${sz}`, 'v19-btn mp-sz-btn')
      b.onclick = () => this.cb.onChangeTeamSize(sz)
      this.sizeButtons.set(sz, b)
      sizeNav.append(b)
    }

    const headTools = el('div', 'mp-room-head-tools')
    this.syncToggleBtn = mkBtn('切为帧同步', 'v19-btn mp-head-btn', '在状态同步（权威服）与帧同步（转发服·省算力）之间切换')
    this.syncToggleBtn.onclick = () => {
      if (!this.lastRoom) return
      const next: SyncMode = this.lastRoom.syncMode === 'lockstep' ? 'state' : 'lockstep'
      this.cb.onToggleSyncMode(next)
    }
    this.shuffleBtn = mkBtn('⇄ 随机分队', 'v19-btn mp-head-btn', '将当前双方参战席位随机打乱均匀分队')
    this.shuffleBtn.onclick = () => this.cb.onShuffleTeams()
    this.settingsBtn = mkBtn('房间设置', 'v19-btn mp-head-btn')
    this.settingsBtn.onclick = () => { if (this.lastRoom) this.cb.onOpenSettings(this.lastRoom) }
    this.copyBtn = mkBtn('复制邀请链接', 'v19-btn amber mp-head-btn')
    this.copyBtn.onclick = () => {
      if (!this.lastRoom) return
      if (this.lastRoom.transport === 'p2p') this.cb.onOpenP2pInvite()
      else this.cb.onCopyInvite(this.lastRoom)
    }
    this.leaveBtn = mkBtn('退出房间', 'v19-btn mp-head-btn mp-leave-btn')
    this.leaveBtn.onclick = () => this.cb.onLeave()
    headTools.append(this.syncToggleBtn, this.shuffleBtn, this.settingsBtn, this.copyBtn, this.leaveBtn)
    head.append(titleGroup, sizeNav, headTools)

    // 2. Spacious 3-Column Body
    const body = el('div', 'mp-room-body')

    // Left: Tactical Map Radar Column
    const mapCol = el('aside', 'mp-map-panel v19-plate-box')
    mapCol.setAttribute('aria-label', '房间地图与战术雷达')
    const mapHead = el('div', 'mp-panel-head')
    mapHead.append(el('h3', '', '战区地图'))
    this.mapMetaEl = el('span', 'mp-panel-meta', '')
    mapHead.append(this.mapMetaEl)

    this.mapTitleEl = el('div', 'mp-map-title', '')
    this.mapSubEl = el('div', 'mp-map-sub', '')

    const radarFrame = el('div', 'mp-radar-frame v19-radar-box')
    const radarScreen = el('div', 'mp-radar-screen')
    this.mapCanvas = document.createElement('canvas')
    this.mapCanvas.className = 'mp-radar-canvas'
    this.mapCanvas.setAttribute('aria-label', '房间 2D 战术雷达预览')
    this.mapEmptyEl = el('span', 'mp-radar-empty', '正在同步房主地图地形…')
    radarScreen.append(this.mapCanvas, this.mapEmptyEl)
    radarFrame.append(radarScreen)

    const legend = this.legend
    for (const [cls, txt] of [['ally', '我方'], ['enemy', '敌方'], ['ore', '晶矿'], ['gas', '瓦斯']] as const) {
      const item = el('span', '')
      item.append(el('i', cls), document.createTextNode(txt))
      legend.append(item)
    }

    const rulesGroup = el('div', 'mp-btn-group mp-room-rules')
    rulesGroup.setAttribute('aria-label', '全场对战规则')
    for (const rule of RULES) {
      const button = mkBtn(RULE_TITLE[rule], 'v19-btn mp-seg-btn', RULE_DESC[rule])
      button.onclick = () => this.cb.onSetRules(rule)
      this.rulesBtns.set(rule, button)
      rulesGroup.append(button)
    }
    this.mapWarnEl = el('div', 'mp-map-warn', '')
    this.mapWarnEl.hidden = true

    this.mapActionsEl = el('div', 'mp-map-actions')
    const vaultBtn = mkBtn('浏览地图库', 'v19-btn amber mp-map-btn')
    vaultBtn.onclick = () => this.cb.onOpenMapVault()
    const importBtn = mkBtn('导入本地', 'v19-btn mp-map-btn')
    importBtn.onclick = () => this.cb.onImportLocalMap()
    this.mapActionsEl.append(vaultBtn, importBtn)

    this.mapGuestHintEl = el('div', 'mp-map-guest-hint', '房主更换地图后，全员雷达与地形将自动同步')

    mapCol.append(
      mapHead,
      this.mapTitleEl,
      this.mapSubEl,
      radarFrame,
      legend,
      ...(hasCrosscraftPacks ? [rulesGroup] : []),
      this.mapWarnEl,
      this.mapActionsEl,
      this.mapGuestHintEl,
    )

    // Center: Spacious Dual-Faction Seat Banks
    const seatsCol = el('section', 'mp-seats-panel v19-boiler-box')
    seatsCol.setAttribute('aria-label', '对战席位整备')
    this.teamsHost = el('div', 'mp-teams-grid')
    this.myStrip = el('div', 'mp-my-loadout')
    seatsCol.append(this.teamsHost, this.myStrip)

    // Right: Dedicated Room Chat Terminal
    const chatCol = el('aside', 'mp-chat-panel v19-plate-box')
    chatCol.setAttribute('aria-label', '房间聊天室')
    const chatHead = el('div', 'mp-panel-head')
    chatHead.append(el('h3', '', '战区通讯'))
    this.chatCount = el('span', 'mp-panel-meta', '0 条')
    chatHead.append(this.chatCount)

    const chatWell = el('div', 'mp-chat-well v19-crt')
    this.chatLog = el('div', 'mp-chat-log')
    chatWell.append(this.chatLog)

    const chatForm = el('div', 'mp-chat-form')
    this.chatInput = document.createElement('input')
    this.chatInput.type = 'text'
    this.chatInput.maxLength = 180
    this.chatInput.placeholder = '输入战术消息（Enter 发送）'
    this.chatInput.setAttribute('aria-label', '发送房间聊天')
    this.chatSendBtn = mkBtn('发送', 'v19-btn amber mp-chat-send')
    const submitChat = () => {
      const txt = this.chatInput.value.trim()
      if (!txt) return
      this.chatInput.value = ''
      this.cb.onSendChat(txt)
    }
    this.chatSendBtn.onclick = submitChat
    this.chatInput.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        submitChat()
      }
    }
    chatForm.append(this.chatInput, this.chatSendBtn)
    chatCol.append(chatHead, chatWell, chatForm)

    body.append(mapCol, seatsCol, chatCol)

    // 3. Bottom Ignition / Ready Bar
    const footer = el('footer', 'mp-room-footer v19-plate-box')
    const statusBox = el('div', 'mp-footer-status')
    this.summaryEl = el('div', 'mp-footer-summary', '')
    this.errorEl = el('div', 'mp-footer-error', '')
    this.errorEl.setAttribute('role', 'alert')
    this.errorEl.hidden = true
    statusBox.append(this.summaryEl, this.errorEl)

    this.ignitionWrap = el('div', 'mp-footer-ignition')
    footer.append(statusBox, this.ignitionWrap)

    this.root.append(head, body, footer)

    this.resizeObs = new ResizeObserver(() => this.redrawRadar())
    this.resizeObs.observe(radarScreen)
  }

  dispose(): void {
    this.stopCountdownTick()
    this.resizeObs.disconnect()
  }

  private startCountdownTick(): void {
    if (this.countdownTimerId) return
    this.countdownTimerId = window.setInterval(() => this.updateCountdownText(), 120)
  }

  private stopCountdownTick(): void {
    if (!this.countdownTimerId) return
    window.clearInterval(this.countdownTimerId)
    this.countdownTimerId = 0
  }

  private updateCountdownText(): void {
    const endsAt = this.lastRoom?.countdownEndsAt
    if (!endsAt) {
      this.stopCountdownTick()
      return
    }
    const leftSec = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
    this.summaryEl.textContent = leftSec > 0
      ? `战区点火倒计时：${leftSec} 秒后全员部署…`
      : '倒计时结束，正在部署战区…'
    const cancelBtn = this.ignitionWrap.querySelector<HTMLButtonElement>('[data-mp-countdown-cancel]')
    if (cancelBtn) {
      cancelBtn.textContent = leftSec > 0 ? `取消倒计时（${leftSec}s）` : '正在部署…'
    }
  }

  update(state: MultiplayerStateSnapshot, room: RoomStateSnapshot, localMap?: LocalMapSummary): void {
    this.lastState = state
    this.lastRoom = room
    this.lastLocalMap = localMap
    const isHost = room.hostPlayerId === state.playerId
    const mySeat = room.seats.find(s => s.role === 'human' && s.playerId === state.playerId)

    // Always update RTT pill in-place (zero subtree teardown)
    const isP2p = room.transport === 'p2p'
    if (isP2p && isHost) {
      this.rttBadge.textContent = 'P2P 本机主控'
      this.rttBadge.className = 'mp-rtt-pill good'
    } else {
      this.rttBadge.textContent = state.rttMs > 0 ? `${state.rttMs} ms` : '在线'
      this.rttBadge.className = 'mp-rtt-pill ' + rttTone(state.rttMs)
    }

    // Header
    const combatantsCount = room.seats.filter(s => s.role === 'human' || s.role === 'cpu').length
    const syncMode: SyncMode = room.syncMode ?? 'state'
    for (const [rule, button] of this.rulesBtns) {
      const selected = rule === (room.rules ?? 'starcraft')
      button.classList.toggle('amber', selected)
      button.setAttribute('aria-pressed', String(selected))
      button.disabled = !isHost || room.status !== 'lobby' || selected
    }
    const headSig = `${room.code}|${room.name}|${room.teamSize}|${syncMode}|${room.transport ?? 'server'}|${room.hasPassword ? 1 : 0}|${room.isPrivate ? 1 : 0}|${isHost ? 1 : 0}|${room.status}|${combatantsCount}`
    if (headSig !== this.lastHeaderSig) {
      this.lastHeaderSig = headSig
      this.headTitle.textContent = room.name
      this.headCode.textContent = isP2p ? `直连 #${room.code}` : `房号 #${room.code}`
      this.headBadges.replaceChildren()
      if (isP2p) {
        this.headBadges.append(el('span', 'mp-flag-pill p2p', '无服 P2P · 帧同步'))
      } else if (syncMode === 'lockstep') {
        this.headBadges.append(el('span', 'mp-flag-pill lockstep', '帧同步 · 极省算力'))
      } else {
        this.headBadges.append(el('span', 'mp-flag-pill state', '状态同步 · 权威服'))
      }
      if (!isP2p && room.isPrivate) this.headBadges.append(el('span', 'mp-flag-pill private', '私密房'))
      if (!isP2p && room.hasPassword) this.headBadges.append(el('span', 'mp-flag-pill locked', '🔒 已加密'))
      if (room.status === 'playing') this.headBadges.append(el('span', 'mp-flag-pill playing', '部署/对局中'))
      for (const [sz, b] of this.sizeButtons) {
        const active = room.teamSize === sz
        b.classList.toggle('amber', active)
        b.setAttribute('aria-pressed', String(active))
        b.disabled = !isHost || room.status !== 'lobby'
      }
      this.syncToggleBtn.hidden = !isHost || isP2p
      this.syncToggleBtn.disabled = room.status !== 'lobby'
      this.syncToggleBtn.textContent = syncMode === 'lockstep' ? '⇄ 切回状态同步' : '⇄ 切为帧同步'
      this.shuffleBtn.hidden = !isHost
      this.shuffleBtn.disabled = room.status !== 'lobby' || combatantsCount < 2
      this.settingsBtn.hidden = !isHost
      this.settingsBtn.disabled = room.status !== 'lobby'
      this.copyBtn.hidden = isP2p && !isHost
      this.copyBtn.textContent = isP2p ? '⚡ 邀请直连（P2P）' : '复制邀请链接'
    }

    // Map Panel Metadata
    const combatants = room.seats.filter(s => s.role === 'human' || s.role === 'cpu').length
    const lacking = combatants > room.map.starts
    const meta = roomMapMetaText(room, localMap)
    const mapMetaSig = `${room.map.mapId}|${room.map.title}|${room.map.starts}|${room.map.catalogId ?? ''}|${combatants}|${isHost ? 1 : 0}|${meta.sizeLabel}|${meta.resourcesLabel}`
    if (mapMetaSig !== this.lastMapMetaSig) {
      this.lastMapMetaSig = mapMetaSig
      this.mapTitleEl.textContent = plainMapTitle(room.map.title)
      this.mapTitleEl.title = room.map.title
      this.mapMetaEl.textContent = `${meta.sizeLabel} · ${room.map.starts} 出生点`
      this.mapSubEl.textContent = `${meta.eraLabel} · ${meta.resourcesLabel}`
      const forest = room.map.mapId === 'local' && localMap?.region.crosscraft?.source === 'warcraft'
      this.legend.querySelector('i.ore')!.nextSibling!.textContent = forest ? '林木' : '晶矿'
      this.legend.querySelector('i.gas')!.nextSibling!.textContent = forest ? '金矿' : '瓦斯'
      this.legend.classList.toggle('forest', forest)
      this.mapActionsEl.hidden = !isHost
      this.mapGuestHintEl.hidden = isHost
      this.mapWarnEl.hidden = !lacking
      this.mapWarnEl.textContent = lacking
        ? `出生点不足：当前地图仅 ${room.map.starts} 点，需至少 ${combatants} 点`
        : ''
    }

    // Tactical Radar Canvas
    const radarSig = `${room.code}|${room.map.mapId}|${room.map.catalogId ?? ''}|${localMap?.catalogId ?? ''}|${localMap?.name ?? ''}|${localMap?.region ? 1 : 0}|${mySeat?.race ?? 'terran'}|${room.seats.map(s => `${s.team}:${s.role}:${s.race}`).join(',')}`
    if (radarSig !== this.lastRadarSig) {
      this.lastRadarSig = radarSig
      this.redrawRadar()
    }

    // Seat Banks & Self Loadout Strip
    const seatsSig = JSON.stringify({
      playerId: state.playerId,
      isHost,
      teamSize: room.teamSize,
      status: room.status,
      rosterMode: room.rosterMode,
      seats: room.seats,
    })
    if (seatsSig !== this.lastSeatsSig) {
      this.lastSeatsSig = seatsSig
      this.renderSeats(state, room, isHost, mySeat)
    }

    // Chat Log (preserve scroll if user scrolled up reading history)
    const chatSig = `${room.code}|${room.chat.length}|${room.chat[room.chat.length - 1]?.id ?? 0}`
    if (chatSig !== this.lastChatSig) {
      const wasNearBottom = this.chatLog.scrollHeight - this.chatLog.scrollTop - this.chatLog.clientHeight < 36
      this.lastChatSig = chatSig
      this.chatCount.textContent = `${room.chat.length} 条`
      const frag = document.createDocumentFragment()
      for (const entry of room.chat) {
        const line = el('div', 'mp-chat-entry' + (entry.system ? ' sys' : entry.side === 0 ? ' ally' : entry.side === 1 ? ' enemy' : ''))
        const time = el('time', '', formatChatTime(entry.time))
        if (entry.system) {
          line.append(time, el('span', 'mp-chat-text', `[系统] ${entry.text}`))
        } else {
          line.append(
            time,
            el('b', 'mp-chat-sender', entry.sender + '：'),
            el('span', 'mp-chat-text', entry.text),
          )
        }
        frag.append(line)
      }
      this.chatLog.replaceChildren(frag)
      if (wasNearBottom || !this.chatLog.scrollTop) {
        this.chatLog.scrollTop = this.chatLog.scrollHeight
      }
    }

    // Footer status & ignition button
    const side0 = room.seats.filter(s => s.side === 0 && (s.role === 'human' || s.role === 'cpu')).length
    const side1 = room.seats.filter(s => s.side === 1 && (s.role === 'human' || s.role === 'cpu')).length
    const unready = room.seats.filter(s => s.role === 'human' && !s.isHost && !s.ready)
    const countingDown = Boolean(room.countdownEndsAt && room.status === 'lobby')
    const footerSig = `${isHost ? 1 : 0}|${room.status}|${room.countdownEndsAt ?? 0}|${side0}|${side1}|${room.map.starts}|${unready.map(u => u.name).join(',')}|${mySeat?.ready ? 1 : 0}|${state.error}`
    if (footerSig !== this.lastFooterSig) {
      this.lastFooterSig = footerSig
      this.errorEl.hidden = !state.error
      this.errorEl.textContent = state.error

      const canStart = room.status === 'lobby' && side0 > 0 && side1 > 0 && !lacking && unready.length === 0
      this.summaryEl.classList.toggle('countdown', countingDown)
      if (room.status === 'playing') {
        this.summaryEl.textContent = '战区正在部署或激战中，请等待服务端同步…'
      } else if (countingDown) {
        this.updateCountdownText()
      } else if (side0 === 0 || side1 === 0) {
        this.summaryEl.textContent = '双方阵营至少各需 1 名真人或电脑 AI 才可开战'
      } else if (lacking) {
        this.summaryEl.textContent = `地图「${plainMapTitle(room.map.title)}」仅 ${room.map.starts} 个出生点，需至少 ${combatants} 点`
      } else if (unready.length > 0) {
        this.summaryEl.textContent = `等待准备：${unready.map(u => u.name).join('、')}`
      } else {
        this.summaryEl.textContent = `就绪 · ${side0}V${side1} · ${plainMapTitle(room.map.title)}`
      }

      this.ignitionWrap.replaceChildren()
      const collar = el('div', 'v19-hazard-collar mp-ignition-collar')
      if (isHost) {
        if (countingDown) {
          const leftSec = Math.max(1, Math.ceil(((room.countdownEndsAt ?? 0) - Date.now()) / 1000))
          const cancelBtn = mkBtn(`取消倒计时（${leftSec}s）`, 'v19-btn mp-ignition-btn mp-danger-btn')
          cancelBtn.dataset.mpCountdownCancel = '1'
          cancelBtn.onclick = () => this.cb.onCancelCountdown()
          collar.append(cancelBtn)
        } else {
          const startBtn = mkBtn(room.status === 'playing' ? '战局启动中…' : '开战点火 · 开始对局', 'v19-btn amber mp-ignition-btn')
          startBtn.disabled = !canStart
          startBtn.onclick = () => this.cb.onStartMatch()
          collar.append(startBtn)
        }
      } else if (mySeat) {
        const readyBtn = mkBtn(
          mySeat.ready ? (countingDown ? '取消准备（中止倒计时）' : '取消准备') : '准备出战',
          'v19-btn mp-ignition-btn' + (mySeat.ready ? '' : ' amber'),
        )
        readyBtn.disabled = room.status !== 'lobby'
        readyBtn.onclick = () => this.cb.onToggleReady(mySeat)
        collar.append(readyBtn)
      }
      this.ignitionWrap.append(collar)

      if (countingDown) this.startCountdownTick()
      else this.stopCountdownTick()
    }
  }

  redrawRadar(): void {
    const room = this.lastRoom
    const state = this.lastState
    if (!room || !state) return
    const localMap = this.lastLocalMap
    const mySeat = room.seats.find(s => s.role === 'human' && s.playerId === state.playerId)
    const accent = mySeat && mySeat.race !== 'random' ? mySeat.race : 'terran'
    const seats = radarSeatsFromRoom(room, state.playerId)

    if (room.map.mapId !== 'local') {
      const preset = getCatalogMapById(room.map.mapId)
      if (preset?.officialMapId) {
        this.mapEmptyEl.hidden = true
        this.mapCanvas.hidden = false
        drawRadar(this.mapCanvas, {entry: preset}, seats, accent)
        return
      }
    }
    if (localMap?.region) {
      this.mapEmptyEl.hidden = true
      this.mapCanvas.hidden = false
      drawRadar(
        this.mapCanvas,
        {
          entry: {
            kind: 'local',
            id: 'local',
            title: localMap.name,
            starts: localMap.starts ?? localMap.region.layout.starts.length,
          },
          region: localMap.region,
        },
        seats,
        accent,
      )
      return
    }
    this.mapCanvas.hidden = true
    this.mapEmptyEl.hidden = false
    this.mapEmptyEl.textContent = room.map.mapId === 'local' ? '正在同步房主自定义地图…' : '暂无地图雷达预览'
  }

  private renderSeats(
    state: MultiplayerStateSnapshot,
    room: RoomStateSnapshot,
    isHost: boolean,
    mySeat?: RoomSeatView,
  ): void {
    this.teamsHost.replaceChildren()
    this.teamsHost.dataset.size = String(room.teamSize)

    for (const side of [0, 1] as const) {
      const bank = el('section', `mp-team-bank ${side === 0 ? 'ally' : 'enemy'}`)
      const head = el('header', 'mp-team-head')
      const title = el('h3', '', SIDES[side])
      const count = room.seats.filter(s => s.side === side && (s.role === 'human' || s.role === 'cpu')).length
      title.append(el('small', '', `${count} / ${room.teamSize}`))
      head.append(title)

      if (isHost && room.status === 'lobby') {
        const tools = el('div', 'mp-team-tools')
        const hasOpen = room.seats.some(s => s.side === side && (s.role === 'open' || s.role === 'empty'))
        const hasCpu = room.seats.some(s => s.side === side && s.role === 'cpu')
        const fillBtn = mkBtn('＋ 补电脑', 'v19-btn mp-mini-btn')
        fillBtn.disabled = !hasOpen
        fillBtn.onclick = () => this.cb.onFillSideCpu(side)
        const clearBtn = mkBtn('清电脑', 'v19-btn mp-mini-btn')
        clearBtn.disabled = !hasCpu
        clearBtn.onclick = () => this.cb.onClearSideCpu(side)
        tools.append(fillBtn, clearBtn)
        head.append(tools)
      }

      const list = el('div', 'mp-seat-list')
      for (const seat of room.seats.filter(s => s.side === side)) {
        const isMe = seat.role === 'human' && seat.playerId === state.playerId
        const card = el('div', `mp-seat-card ${seat.role}${isMe ? ' self' : ''}${seat.isHost ? ' host' : ''}`)

        const idx = el('span', 'mp-seat-num', String(seat.slotIndex))
        idx.style.borderColor = seat.color
        if (isMe) idx.style.background = seat.color

        const who = el('div', 'mp-seat-who')
        const nameLine = el('div', 'mp-seat-name-line')
        if (seat.role === 'human') {
          const onlineDot = el('i', 'mp-seat-conn ' + (seat.connected ? 'on' : 'off'))
          onlineDot.title = seat.connected ? '在线' : '断线'
          nameLine.append(onlineDot)
          if (seat.isHost) nameLine.append(el('span', 'mp-crown', '★'))
          nameLine.append(el('b', '', seat.name))
          if (isMe) nameLine.append(el('em', 'mp-me-tag', '你'))
        } else if (seat.role === 'cpu') {
          nameLine.append(el('b', '', '电脑 AI'))
        } else if (seat.role === 'open') {
          nameLine.append(el('b', 'muted', '等待玩家加入'))
        } else {
          nameLine.append(el('b', 'muted', '席位已关闭'))
        }
        who.append(nameLine)

        // Race + Terran Roster pill
        const raceCol = el('div', 'mp-seat-race')
        if (seat.role === 'human' || seat.role === 'cpu') {
          raceCol.append(raceBadge(seat.race))
          const rText = el('div', 'mp-seat-race-text')
          rText.append(el('span', '', RACE_TITLE[seat.race]))
          if (seat.race === 'terran' || seat.race === 'random') {
            const rm = seat.rosterMode ?? room.rosterMode
            rText.append(el('small', 'mp-roster-chip', ROSTER_SHORT[rm]))
          }
          raceCol.append(rText)
        } else {
          raceCol.append(el('span', 'muted', seat.role === 'open' ? '可入座' : '—'))
        }

        // State badge
        const stateCol = el('div', 'mp-seat-state')
        const stCls = seat.role === 'human'
          ? (seat.isHost ? 'host' : seat.ready ? 'ready' : 'wait')
          : seat.role === 'cpu'
            ? 'cpu'
            : 'empty'
        stateCol.append(el('span', `mp-seat-pill ${stCls}`, seatRoleSummary(seat)))

        // Actions
        const actCol = el('div', 'mp-seat-acts')
        if (room.status === 'lobby') {
          if (isMe) {
            const cfgBtn = mkBtn('改族 / 编制', 'v19-btn mp-slot-btn')
            cfgBtn.onclick = () => this.cb.onEditSeat(seat, true)
            actCol.append(cfgBtn)
          } else if (seat.role === 'open' || seat.role === 'empty') {
            if (mySeat) {
              const sitBtn = mkBtn('换到此席', 'v19-btn mp-slot-btn')
              sitBtn.onclick = () => this.cb.onTakeSeat(seat)
              actCol.append(sitBtn)
            }
            if (isHost) {
              const cfgBtn = mkBtn('设置', 'v19-btn mp-slot-btn')
              cfgBtn.onclick = () => this.cb.onEditSeat(seat, false)
              actCol.append(cfgBtn)
            }
          } else if (isHost) {
            const cfgBtn = mkBtn(seat.role === 'human' ? '管理' : '设置', 'v19-btn mp-slot-btn')
            cfgBtn.onclick = () => this.cb.onEditSeat(seat, false)
            actCol.append(cfgBtn)
          }
        }

        card.append(idx, who, raceCol, stateCol, actCol)
        list.append(card)
      }

      bank.append(head, list)
      this.teamsHost.append(bank)
    }

    // Quick Self Race & Roster Bar right underneath the two seat banks
    this.myStrip.replaceChildren()
    if (!mySeat) return
    const raceGroup = el('div', 'mp-loadout-group')
    raceGroup.append(el('span', 'mp-loadout-label', '我的出战种族'))
    const raceBtns = el('div', 'mp-loadout-pills')
    for (const r of [...RACES, 'random'] as const) {
      const b = mkBtn(RACE_TITLE[r], 'v19-btn mp-loadout-btn' + (mySeat.race === r ? ' amber' : ''))
      b.prepend(raceBadge(r))
      b.disabled = room.status !== 'lobby'
      b.setAttribute('aria-pressed', String(mySeat.race === r))
      b.onclick = () => this.cb.onPickMyRace(mySeat, r)
      raceBtns.append(b)
    }
    raceGroup.append(raceBtns)
    this.myStrip.append(raceGroup)

    if (mySeat.race === 'terran' || mySeat.race === 'random') {
      const curRoster: RosterMode = mySeat.rosterMode ?? room.rosterMode
      const rosterGroup = el('div', 'mp-loadout-group')
      const rosterLabel = mySeat.race === 'random' ? `抽到${RACE_TITLE.terran}时使用` : '我的人族编制'
      rosterGroup.append(el('span', 'mp-loadout-label', mySeat.rosterMode ? rosterLabel : '旧版房间服仅支持统一编制'))
      const rBtns = el('div', 'mp-loadout-pills')
      for (const mode of ['sc2', 'custom'] as const) {
        const b = mkBtn(ROSTER_TITLE[mode], 'v19-btn mp-loadout-btn' + (curRoster === mode ? ' amber' : ''))
        b.disabled = room.status !== 'lobby' || !mySeat.rosterMode
        b.setAttribute('aria-pressed', String(curRoster === mode))
        b.onclick = () => this.cb.onPickMyRoster(mySeat, mode)
        rBtns.append(b)
      }
      rosterGroup.append(rBtns)
      this.myStrip.append(rosterGroup)
    }
  }
}
