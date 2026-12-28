import type {
  MultiplayerStateSnapshot,
  RoomMapRef,
  RoomSeatRole,
  RoomSeatView,
  RoomStateSnapshot,
} from '../../../../application/contracts.ts'
import {wc3Icons} from '../../../models/wc3/assets.ts'
import {v19UiArt} from '../../shared/v19-art.ts'
import type {RaceId, UIMultiplayerService} from '../../types.ts'
import {BRAINS, RACE_TITLE, ROSTER_TITLE, raceLabel, type Seat} from './lineup.ts'

const crests: Record<RaceId, string> = {
  wc_human:wc3Icons.Hpal,wc_orc:wc3Icons.Obla,wc_undead:wc3Icons.Udea,wc_nightelf:wc3Icons.Edem,
  terran: v19UiArt.crestTerran,
  zerg: v19UiArt.crestZerg,
  protoss: v19UiArt.crestProtoss,
}
const SIDES = ['我方阵营', '敌方阵营'] as const

function el(tag: string, cls: string, text = ''): HTMLElement {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}

function btn(label: string, cls = 'v19-btn'): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  b.textContent = label
  return b
}

function raceBadge(race: RaceId | 'random'): HTMLElement {
  if (race === 'random') return el('i', 'vs-unknown', '?')
  const img = document.createElement('img')
  img.src = crests[race]
  img.alt = ''
  img.draggable = false
  return img
}

export type OnlinePanelHooks = {
  getCurrentMapRef: () => RoomMapRef
  getCurrentTeamSize: () => 1 | 2 | 3 | 4
  getPlayerRace: () => RaceId
  getRosterMode: () => Seat['rosterMode']
  onNotice: (msg: string, isError?: boolean) => void
  onPlayClick: () => void
}

export class OnlineRoomPanel {
  private readonly host: HTMLElement
  private readonly editor: HTMLDialogElement
  private readonly editorBody: HTMLElement
  private readonly editorTitle: HTMLElement
  private readonly editorOptions: HTMLElement
  private readonly editorApply: HTMLButtonElement
  private lastSig = ''
  private roomCodeInputVal = ''

  constructor(
    private readonly root: HTMLElement,
    private readonly mp: UIMultiplayerService,
    private readonly hooks: OnlinePanelHooks,
  ) {
    this.host = root.querySelector<HTMLElement>('.vs-mp-body')!
    this.editor = document.createElement('dialog')
    this.editor.className = 'vs-seat-editor'
    this.editor.setAttribute('aria-label', '联机席位配置')
    this.editorBody = el('section', 'vs-editor-body v19-boiler-box')
    const header = el('header', 'vs-editor-title')
    this.editorTitle = el('h3', '')
    const close = btn('×', 'v19-btn vs-editor-close')
    close.setAttribute('aria-label', '关闭')
    const cancel = btn('取消')
    close.onclick = cancel.onclick = () => this.editor.close()
    header.append(this.editorTitle, close)
    this.editorOptions = el('div', 'vs-options')
    const footer = el('footer', '')
    this.editorApply = btn('确定', 'v19-btn amber')
    footer.append(cancel, this.editorApply)
    this.editorBody.append(header, this.editorOptions, footer)
    this.editor.append(this.editorBody)
    this.editor.onclick = e => { if (e.target === this.editor) this.editor.close() }
    root.append(this.editor)
  }

  get editing(): boolean { return this.editor.open }
  close(): void { if (this.editor.open) this.editor.close() }
  dispose(): void { this.close(); this.editor.remove() }

  render(state: MultiplayerStateSnapshot): void {
    // Update RTT badge in-place so 3-second ping jitter never tears down buttons, focus, or scroll!
    const rttEl = this.host.querySelector<HTMLElement>('.vs-mp-rtt')
    if (rttEl) rttEl.textContent = state.rttMs ? `${state.rttMs}ms` : '在线'
    const statusEl = this.host.querySelector<HTMLElement>('.vs-mp-status-text')
    if (statusEl && state.status === 'connected') {
      statusEl.textContent = `在线 · ${state.rttMs ? state.rttMs + 'ms' : '已连接'}`
    }

    const sig = JSON.stringify({
      status: state.status,
      serverUrl: state.serverUrl,
      playerId: state.playerId,
      playerName: state.playerName,
      error: state.error,
      rooms: state.rooms,
      room: state.room,
    })
    if (sig === this.lastSig) return
    this.lastSig = sig

    // Preserve active input focus/value if user is typing in server/name/code/chat
    const activeEl = document.activeElement as HTMLInputElement | null
    const activeRole = activeEl?.dataset?.mpInput
    const activeVal = activeEl?.value ?? ''
    const selStart = activeEl?.selectionStart ?? null

    if (state.room) {
      this.renderRoom(state, state.room)
    } else {
      this.renderBrowser(state)
    }

    if (activeRole) {
      const restored = this.host.querySelector<HTMLInputElement>(`[data-mp-input="${activeRole}"]`)
      if (restored) {
        if (activeRole !== 'chat' || activeVal) restored.value = activeVal
        restored.focus({preventScroll: true})
        if (selStart !== null) {
          try { restored.setSelectionRange(selStart, selStart) } catch { /* ignore */ }
        }
      }
    }
  }

  private renderBrowser(state: MultiplayerStateSnapshot): void {
    const wrap = el('div', 'vs-mp-browser')

    // Connection & identity strip
    const bar = el('div', 'vs-mp-conn')
    const dot = el('span', 'vs-mp-dot ' + state.status)
    const label = state.status === 'connected'
      ? `在线 · ${state.rttMs ? state.rttMs + 'ms' : '已连接'}`
      : state.status === 'connecting'
        ? '正在连接…'
        : state.status === 'reconnecting'
          ? '断线重连中…'
          : '未连接'
    const statusText = el('span', 'vs-mp-status-text', label)
    const connBtn = btn(state.status === 'connected' ? '断开' : '连接', 'v19-btn vs-mp-sm')
    connBtn.onclick = () => {
      this.hooks.onPlayClick()
      if (state.status === 'connected' || state.status === 'connecting' || state.status === 'reconnecting') {
        this.mp.disconnect()
      } else {
        const urlInput = wrap.querySelector<HTMLInputElement>('[data-mp-input="server"]')
        this.mp.connect(urlInput?.value.trim() || state.serverUrl)
      }
    }
    bar.append(dot, statusText, connBtn)

    const fields = el('div', 'vs-mp-fields')
    const nameInput = document.createElement('input')
    nameInput.type = 'text'
    nameInput.maxLength = 18
    nameInput.placeholder = '你的指挥官昵称'
    nameInput.value = state.playerName
    nameInput.dataset.mpInput = 'name'
    nameInput.onchange = () => this.mp.setPlayerName(nameInput.value)

    const urlInput = document.createElement('input')
    urlInput.type = 'text'
    urlInput.placeholder = 'ws://localhost:8787/ws'
    urlInput.value = state.serverUrl
    urlInput.dataset.mpInput = 'server'
    urlInput.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault()
        this.mp.setServerUrl(urlInput.value)
        this.mp.connect(urlInput.value)
      }
    }
    urlInput.onchange = () => this.mp.setServerUrl(urlInput.value)
    fields.append(nameInput, urlInput)

    // Create / Join controls
    const actions = el('div', 'vs-mp-actions')
    const createBtn = btn('＋ 创建多人房间', 'v19-btn amber vs-mp-create')
    createBtn.disabled = state.status !== 'connected'
    createBtn.onclick = () => {
      this.hooks.onPlayClick()
      const mapRef = this.hooks.getCurrentMapRef()
      this.mp.createRoom({
        teamSize: this.hooks.getCurrentTeamSize(),
        map: mapRef,
        syncLocalLayout: mapRef.mapId === 'local',
        scenario: 'sc2',
        rosterMode: this.hooks.getRosterMode(),
        race: this.hooks.getPlayerRace(),
      })
    }

    const joinRow = el('div', 'vs-mp-join-row')
    const codeInput = document.createElement('input')
    codeInput.type = 'text'
    codeInput.maxLength = 8
    codeInput.placeholder = '输入房号加入'
    codeInput.value = this.roomCodeInputVal
    codeInput.dataset.mpInput = 'code'
    codeInput.oninput = () => { this.roomCodeInputVal = codeInput.value.toUpperCase() }
    const joinBtn = btn('加入', 'v19-btn vs-mp-sm')
    joinBtn.disabled = state.status !== 'connected'
    joinBtn.onclick = () => {
      const code = codeInput.value.trim().toUpperCase()
      if (!code) return this.hooks.onNotice('请输入房间号', true)
      this.hooks.onPlayClick()
      this.mp.joinRoom(code, this.hooks.getPlayerRace(), this.hooks.getRosterMode())
    }
    codeInput.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); joinBtn.click() } }
    const refreshBtn = btn('刷新', 'v19-btn vs-mp-sm')
    refreshBtn.disabled = state.status !== 'connected'
    refreshBtn.onclick = () => { this.hooks.onPlayClick(); this.mp.refreshRooms() }
    joinRow.append(codeInput, joinBtn, refreshBtn)
    actions.append(createBtn, joinRow)

    // Room list
    const listWrap = el('div', 'vs-mp-room-list')
    if (state.status !== 'connected') {
      listWrap.append(el('p', 'vs-mp-empty', state.error || '点击「连接」接入联机服（本机运行 npm run server 或使用内网服）。'))
    } else if (!state.rooms.length) {
      listWrap.append(el('p', 'vs-mp-empty', '当前暂无公开房间，点上方「创建多人房间」开一局，支持 1V1～4V4。'))
    } else {
      for (const r of state.rooms) {
        const card = el('div', 'vs-mp-room-card ' + r.status)
        const info = el('div', 'vs-mp-room-info')
        const title = el('b', '', `${r.name}`)
        const meta = el('small', '', `${r.teamSize}V${r.teamSize} · ${r.mapTitle} · ${r.humanCount}/${r.maxHumans}人 · #${r.code}`)
        info.append(title, meta)
        const enter = btn(r.status === 'playing' ? '激战中' : '加入', 'v19-btn vs-mp-sm' + (r.status === 'lobby' ? ' amber' : ''))
        enter.disabled = r.status !== 'lobby'
        enter.onclick = () => {
          this.hooks.onPlayClick()
          this.mp.joinRoom(r.code, this.hooks.getPlayerRace(), this.hooks.getRosterMode())
        }
        card.append(info, enter)
        listWrap.append(card)
      }
    }

    if (state.error && state.status === 'connected') {
      wrap.append(bar, fields, actions, el('div', 'vs-mp-err', state.error), listWrap)
    } else {
      wrap.append(bar, fields, actions, listWrap)
    }
    this.host.replaceChildren(wrap)
  }

  private renderRoom(state: MultiplayerStateSnapshot, room: RoomStateSnapshot): void {
    const roster = this.root.querySelector<HTMLElement>('.vs-roster')
    if (roster) roster.dataset.size = String(room.teamSize)
    const isHost = room.hostPlayerId === state.playerId
    const mySeat = room.seats.find(s => s.role === 'human' && s.playerId === state.playerId)
    const wrap = el('div', 'vs-mp-room')

    // Room header bar
    const head = el('div', 'vs-mp-room-head')
    const badge = el('span', 'vs-mp-code', `房号 ${room.code}`)
    const rtt = el('span', 'vs-mp-rtt', state.rttMs ? `${state.rttMs}ms` : '在线')
    const copyBtn = btn('复制邀请', 'v19-btn vs-mp-sm')
    copyBtn.onclick = () => {
      this.hooks.onPlayClick()
      const url = new URL(location.href)
      url.searchParams.set('room', room.code)
      url.searchParams.delete('map')
      url.searchParams.delete('test')
      const text = url.toString()
      navigator.clipboard?.writeText(text).then(
        () => this.hooks.onNotice(`已复制邀请链接（房号 ${room.code}）`),
        () => this.hooks.onNotice(`请分享房号：${room.code}`),
      )
    }
    const leaveBtn = btn('退房', 'v19-btn vs-mp-sm')
    leaveBtn.onclick = () => {
      this.hooks.onPlayClick()
      this.mp.leaveRoom()
    }
    head.append(badge, rtt, copyBtn, leaveBtn)

    // Mode size selector (1V1..4V4)
    const modes = el('nav', 'vs-modes')
    modes.setAttribute('aria-label', '联机人数')
    for (const n of [1, 2, 3, 4] as const) {
      const b = btn(`${n}V${n}`)
      const sel = room.teamSize === n
      b.setAttribute('aria-pressed', String(sel))
      b.classList.toggle('amber', sel)
      b.disabled = !isHost
      b.onclick = () => {
        if (!isHost || room.teamSize === n) return
        this.hooks.onPlayClick()
        this.mp.updateRoom({teamSize: n})
      }
      modes.append(b)
    }

    // Two sides seat banks
    const teams = el('div', 'vs-teams')
    for (const side of [0, 1] as const) {
      const tray = el('section', 'vs-team ' + (side ? 'vs-enemy' : 'vs-ally'))
      const header = el('header', 'vs-team-header')
      header.append(el('h3', '', SIDES[side]))
      if (isHost) {
        const fillCpu = btn('补电脑', 'v19-btn vs-add')
        fillCpu.onclick = () => {
          this.hooks.onPlayClick()
          for (const s of room.seats) {
            if (s.side === side && (s.role === 'open' || s.role === 'empty')) {
              this.mp.updateSeat({team: s.team, role: 'cpu', aiProfile: 'full', rosterMode: 'custom'})
            }
          }
        }
        header.append(fillCpu)
      }
      const cols = el('div', 'vs-columns')
      for (const lbl of ['席位', '种族', '状态']) cols.append(el('span', '', lbl))
      tray.append(header, cols)

      for (const seat of room.seats.filter(s => s.side === side)) {
        const isMe = seat.role === 'human' && seat.playerId === state.playerId
        const row = el('div', `vs-slot ${isMe ? 'self' : seat.role}`)
        const who = el('span', 'vs-who')
        const num = el('i', 'vs-slot-number', String(seat.slotIndex))
        num.style.borderColor = seat.color
        const displayName = seat.role === 'human'
          ? (seat.isHost ? `★ ${seat.name}` : seat.name)
          : seat.role === 'cpu'
            ? '电脑 AI'
            : seat.role === 'open'
              ? '等待加入'
              : '关闭'
        who.append(num, el('b', 'vs-player-name', displayName))

        const species = el('span', 'vs-species')
        const rosterMode = seat.rosterMode ?? room.rosterMode
        if (seat.role !== 'empty' && seat.role !== 'open') {
          species.append(raceBadge(seat.race), el('span', '', raceLabel(seat.race, rosterMode, true)))
          species.title = raceLabel(seat.race, rosterMode)
        } else {
          species.textContent = seat.role === 'open' ? '点击入座' : '—'
        }

        const stateLabel = seat.role === 'human'
          ? (seat.isHost ? '房主' : seat.ready ? '已准备' : '未准备')
          : seat.role === 'cpu'
            ? BRAINS[seat.aiProfile]
            : '—'
        const brain = el('span', 'vs-brain' + (seat.role === 'human' && seat.ready ? ' vs-mp-ready' : ''), stateLabel)
        row.append(who, species, brain)

        const canClick = room.status === 'lobby' && (isMe || isHost || seat.role === 'open' || seat.role === 'empty')
        if (canClick) {
          const hit = btn('', 'vs-edit-slot')
          const action = isMe
            ? '修改我的种族与编制'
            : (seat.role === 'open' || seat.role === 'empty') && !isHost
              ? '换到此席位'
              : seat.role === 'human' ? '管理玩家' : '编辑此席位'
          hit.title = species.title ? action + ' · ' + species.title : action
          hit.setAttribute('aria-label', [displayName, hit.title].join('，'))
          hit.onclick = () => {
            if (!isHost && (seat.role === 'open' || seat.role === 'empty')) {
              this.hooks.onPlayClick()
              this.mp.updateSeat({team: seat.team, takeSeat: true})
              return
            }
            this.openSeatEditor(seat, isMe, isHost, rosterMode)
          }
          row.append(hit)
        }
        tray.append(row)
      }
      teams.append(tray)
    }

    // Compact chat box
    const chatBox = el('div', 'vs-mp-chat')
    const log = el('div', 'vs-mp-chat-log')
    for (const c of room.chat.slice(-14)) {
      const line = el('div', 'vs-mp-chat-line' + (c.system ? ' sys' : ''))
      line.textContent = c.system ? c.text : `${c.sender}: ${c.text}`
      log.append(line)
    }
    const chatForm = el('div', 'vs-mp-chat-form')
    const chatInput = document.createElement('input')
    chatInput.type = 'text'
    chatInput.maxLength = 160
    chatInput.placeholder = '房间聊天（Enter 发送）'
    chatInput.dataset.mpInput = 'chat'
    const sendBtn = btn('发', 'v19-btn vs-mp-sm')
    const send = () => {
      const v = chatInput.value.trim()
      if (!v) return
      chatInput.value = ''
      this.mp.sendChat(v)
    }
    sendBtn.onclick = send
    chatInput.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send() } }
    chatForm.append(chatInput, sendBtn)
    chatBox.append(log, chatForm)

    // Bottom launch / ready bar
    const bottom = el('footer', 'vs-bottom')
    const mapNote = el('div', 'vs-summary')
    const side0Count = room.seats.filter(s => s.side === 0 && (s.role === 'human' || s.role === 'cpu')).length
    const side1Count = room.seats.filter(s => s.side === 1 && (s.role === 'human' || s.role === 'cpu')).length
    const totalCombatants = side0Count + side1Count
    const lackingStarts = totalCombatants > room.map.starts
    const unreadyCount = room.seats.filter(s => s.role === 'human' && !s.isHost && !s.ready).length
    const statusMsg = state.error
      ? state.error
      : side0Count === 0 || side1Count === 0
        ? '双方至少各需 1 席（真人或电脑）'
        : lackingStarts
          ? `当前地图仅 ${room.map.starts} 个出生点，需至少 ${totalCombatants} 点（请在左侧换图）`
          : unreadyCount > 0
            ? `等待 ${unreadyCount} 名玩家准备…`
            : `地图：${room.map.title} · 已就绪`
    mapNote.append(el('span', '', statusMsg))

    const ignition = el('div', 'vs-ignition')
    if (isHost) {
      const collar = el('div', 'v19-hazard-collar')
      const startBtn = btn('开始联机对局', 'versus-start-trigger v19-btn amber')
      startBtn.disabled = side0Count === 0 || side1Count === 0 || lackingStarts || unreadyCount > 0
      startBtn.onclick = () => {
        this.hooks.onPlayClick()
        this.mp.startMatch()
      }
      collar.append(startBtn)
      ignition.append(collar)
    } else if (mySeat) {
      const collar = el('div', 'v19-hazard-collar')
      const readyBtn = btn(mySeat.ready ? '取消准备' : '准备出战', 'versus-start-trigger v19-btn' + (mySeat.ready ? '' : ' amber'))
      readyBtn.onclick = () => {
        this.hooks.onPlayClick()
        this.mp.updateSeat({team: mySeat.team, ready: !mySeat.ready})
      }
      collar.append(readyBtn)
      ignition.append(collar)
    }
    bottom.append(mapNote, ignition)

    wrap.append(head, modes, teams, chatBox, bottom)
    this.host.replaceChildren(wrap)
    log.scrollTop = log.scrollHeight
  }

  private openSeatEditor(seat: RoomSeatView, isMe: boolean, isHost: boolean, rosterMode: Seat['rosterMode']): void {
    this.editorOptions.replaceChildren()
    this.editorTitle.textContent = `${SIDES[seat.side]} · ${seat.slotIndex}号席`
    let draftRole: RoomSeatRole = seat.role
    let draftRace: RaceId | 'random' = seat.race
    let draftRoster: Seat['rosterMode'] = seat.role === 'cpu' || seat.role === 'human' ? rosterMode : 'custom'
    let draftProfile = seat.aiProfile

    const addGroup = <T extends string>(
      label: string,
      map: Partial<Record<T, string>>,
      selected: T,
      onPick: (k: T) => void,
      badges = false,
    ) => {
      const sec = el('section', 'vs-option-row')
      const grp = el('div', 'vs-radio')
      grp.setAttribute('role', 'group')
      grp.setAttribute('aria-label', label)
      sec.append(el('h4', '', label), grp)
      for (const k of Object.keys(map) as T[]) {
        const b = btn(map[k]!)
        if (badges) b.prepend(raceBadge(k as RaceId | 'random'))
        b.classList.toggle('amber', k === selected)
        b.setAttribute('aria-pressed', String(k === selected))
        b.onclick = () => {
          for (const p of Array.from(grp.children)) {
            p.classList.toggle('amber', p === b)
            p.setAttribute('aria-pressed', String(p === b))
          }
          onPick(k)
        }
        grp.append(b)
      }
      this.editorOptions.append(sec)
      return sec
    }

    const addRaceAndRoster = (label: string) => {
      const raceRow = addGroup<RaceId | 'random'>(label, RACE_TITLE, draftRace, k => {
        draftRace = k
        sync()
      }, true)
      const rosterRow = addGroup<Seat['rosterMode']>('人族编制', ROSTER_TITLE, draftRoster, k => { draftRoster = k })
      const sync = () => {
        raceRow.hidden = !isMe && draftRole !== 'cpu'
        rosterRow.hidden = raceRow.hidden || (draftRace !== 'terran' && draftRace !== 'random')
        rosterRow.querySelector('h4')!.textContent = draftRace === 'random' ? '抽到人类时使用' : '人族编制'
      }
      sync()
      return sync
    }

    if (isMe) {
      addRaceAndRoster('出战种族')
      this.editorApply.textContent = '确定'
      this.editorApply.onclick = () => {
        this.editor.close()
        if (seat.race !== draftRace || rosterMode !== draftRoster) {
          this.mp.updateSeat({team: seat.team, race: draftRace, rosterMode: draftRoster})
        }
      }
      this.editor.showModal()
      return
    }

    if (isHost && seat.role === 'human') {
      const note = el('p', 'vs-editor-note', `${seat.name} · ${raceLabel(seat.race, rosterMode)}。种族与编制由玩家本人选择。`)
      this.editorOptions.append(note)
      this.editorApply.textContent = '移出房间'
      this.editorApply.onclick = () => {
        this.editor.close()
        this.mp.updateSeat({team: seat.team, kick: true})
      }
      this.editor.showModal()
      return
    }

    // Host editing open / empty / cpu seat
    if (isHost) {
      addGroup<'open' | 'cpu' | 'empty'>('席位类型', {open: '等待玩家', cpu: '电脑 AI', empty: '关闭'}, draftRole as 'open' | 'cpu' | 'empty', k => {
        draftRole = k
        syncVis()
        aiRow.hidden = draftRole !== 'cpu'
      })
      const syncVis = addRaceAndRoster('电脑种族')
      const aiRow = addGroup<keyof typeof BRAINS>('电脑策略', BRAINS, draftProfile, k => { draftProfile = k })
      aiRow.hidden = draftRole !== 'cpu'
      const moveRow = el('div', 'vs-option-row')
      const moveMeBtn = btn('我自己换到此席', 'v19-btn')
      moveMeBtn.onclick = () => {
        this.editor.close()
        this.mp.updateSeat({team: seat.team, takeSeat: true})
      }
      moveRow.append(moveMeBtn)
      this.editorOptions.append(moveRow)
      this.editorApply.textContent = '确定'
      this.editorApply.onclick = () => {
        this.editor.close()
        this.mp.updateSeat({
          team: seat.team,
          role: draftRole,
          ...(draftRole === 'cpu' ? {race: draftRace, rosterMode: draftRoster, aiProfile: draftProfile} : {}),
        })
      }
      this.editor.showModal()
    }
  }
}
