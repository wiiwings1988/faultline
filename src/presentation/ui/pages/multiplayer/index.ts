import type {MultiplayerStateSnapshot, RoomSeatView, RoomStateSnapshot, RoomSummary} from '../../../../application/contracts.ts'
import {applyClassicCatalogMap, getCatalogMapById, isMapReadyLocal} from '../../../maps/map-library.ts'
import {renderTopBar} from '../../shared/top-bar.ts'
import {v19UiArt} from '../../shared/v19-art.ts'
import type {LocalMapSummary, UIPage, UIPageContext} from '../../types.ts'
import {VersusMapVaultController, type MapVaultOpenOptions} from '../versus-lobby/map-browser.ts'
import {MultiplayerBrowserView} from './browser-view.ts'
import {
  CreateRoomDialog,
  MatchProposalDialog,
  P2pHandshakeDialog,
  PasswordJoinDialog,
  RoomSettingsDialog,
  SeatEditorDialog,
} from './dialogs.ts'
import {buildInviteUrl, hasCrosscraftPacks, resolveMapRef} from './helpers.ts'
import {MultiplayerRoomView} from './room-view.ts'

export class MultiplayerPage implements UIPage {
  readonly id = 'multiplayer' as const
  private root?: HTMLElement
  private ctx?: UIPageContext
  private abort?: AbortController
  private unbindMp?: () => void
  private browser?: MultiplayerBrowserView
  private roomView?: MultiplayerRoomView
  private toastEl?: HTMLElement
  private toastTimer = 0
  private createDialog?: CreateRoomDialog
  private proposalDialog?: MatchProposalDialog
  private p2pDialog?: P2pHandshakeDialog
  private settingsDialog?: RoomSettingsDialog
  private pwDialog?: PasswordJoinDialog
  private seatDialog?: SeatEditorDialog
  private readonly mapVault = new VersusMapVaultController()
  private vaultHost?: HTMLElement
  private fileInput?: HTMLInputElement
  private mapPickTarget: 'create' | 'room' = 'room'
  private draftLocalMap?: LocalMapSummary
  private draftSelectedMap = 'storm'
  private lastJoinCode = ''
  private lastRoomMapSig = ''

  mount(container: HTMLElement, ctx: UIPageContext): void {
    this.unmount()
    this.ctx = ctx
    const controller = this.abort = new AbortController()

    const root = this.root = document.createElement('div')
    root.className = 'mp-page'
    root.style.setProperty('--mp-backdrop', `url("${v19UiArt.hangarBackdrop}")`)
    root.innerHTML = renderTopBar(ctx)

    const shell = document.createElement('main')
    shell.className = 'mp-shell'

    const mp = ctx.services.multiplayer
    if (!mp) {
      const box = document.createElement('div')
      box.className = 'mp-empty-state v19-crt mp-unavailable'
      box.innerHTML = '<strong>当前运行环境未启用多人联机服务</strong><p>请通过 npm run server 或正式构建入口 StarCraft3.html 启动。</p>'
      shell.append(box)
      root.append(shell)
      container.replaceChildren(root)
      return
    }

    this.browser = new MultiplayerBrowserView({
      onConnectToggle: url => {
        ctx.services.playSound('click')
        const st = mp.getState()
        if (st.status === 'connected' || st.status === 'connecting' || st.status === 'reconnecting') {
          mp.disconnect()
        } else {
          if (url) mp.setServerUrl(url)
          mp.connect(url || st.serverUrl)
        }
      },
      onRetryConnect: url => {
        ctx.services.playSound('click')
        const target = url || mp.getState().serverUrl
        mp.disconnect()
        mp.connect(target)
      },
      onSetPlayerName: name => mp.setPlayerName(name),
      onSetServerUrl: url => mp.setServerUrl(url),
      onRefresh: () => {
        ctx.services.playSound('click')
        mp.refreshRooms()
      },
      onOpenCreate: () => {
        ctx.services.playSound('popup')
        const curState = this.ctx?.state ?? ctx.state
        this.draftSelectedMap = curState.selectedMap === 'lab' || curState.selectedMap === 'training'
          ? 'ashes'
          : curState.selectedMap
        this.draftLocalMap = curState.localMap
        this.createDialog?.show({
          playerName: mp.getState().playerName,
          selectedMap: this.draftSelectedMap,
          localMap: this.draftLocalMap,
          playerRace: curState.playerRace,
          rosterMode: curState.rosterMode,
        })
      },
      onCreateP2p: () => {
        ctx.services.playSound('play')
        const curState = this.ctx?.state ?? ctx.state
        const mapId = curState.selectedMap === 'lab' || curState.selectedMap === 'training'
          ? 'storm'
          : curState.selectedMap
        const mapRef = resolveMapRef(mapId, curState.localMap)
        const teamSize: 1 | 2 | 3 | 4 = mapRef.starts >= 4 ? 2 : 1
        mp.createP2pRoom({
          teamSize,
          map: mapRef,
          syncLocalLayout: mapRef.mapId === 'local',
          scenario: 'sc2',
          rosterMode: curState.rosterMode,
          race: curState.playerRace,
          ...(hasCrosscraftPacks ? {rules: mapRef.mapId === 'local' && curState.localMap?.region.crosscraft?.source === 'warcraft'
            ? 'warcraft' : 'starcraft'} : {}),
          fillCpu: false,
        })
        this.toast('已建立无服 P2P 帧同步房，点击右上角「邀请直连（P2P）」即可邀友对战')
      },
      onJoinP2p: () => {
        ctx.services.playSound('popup')
        this.p2pDialog?.showGuest()
      },
      onQuickJoin: teamSize => {
        ctx.services.playSound('play')
        const st = this.ctx?.state ?? ctx.state
        mp.quickJoin({teamSize, race: st.playerRace, rosterMode: st.rosterMode})
      },
      onJoinMatchmaking: opts => {
        ctx.services.playSound('play')
        if (opts.race !== 'random') {
          this.ctx?.patchState({playerRace: opts.race, rosterMode: opts.rosterMode, skinMode: opts.rosterMode})
        } else {
          this.ctx?.patchState({rosterMode: opts.rosterMode, skinMode: opts.rosterMode})
        }
        mp.joinMatchmaking(opts)
      },
      onLeaveMatchmaking: () => {
        ctx.services.playSound('click')
        mp.leaveMatchmaking()
      },
      onJoinByCode: code => this.attemptJoin(code),
      onJoinRoom: room => this.handleJoinFromList(room),
      onFilterChange: () => {},
    }, {race: ctx.state.playerRace, rosterMode: ctx.state.rosterMode})

    this.roomView = new MultiplayerRoomView({
      onCopyInvite: room => {
        ctx.services.playSound('click')
        const url = buildInviteUrl(room.code)
        navigator.clipboard?.writeText(url).then(
          () => this.toast(`已复制邀请链接（房号 ${room.code}）`),
          () => this.toast(`无法自动复制，请分享房号：${room.code}`, true),
        )
      },
      onOpenP2pInvite: () => {
        ctx.services.playSound('popup')
        const p2p = mp.getState().p2p
        this.p2pDialog?.showHost(p2p?.connectedPeers ?? 0, p2p?.localCode ?? '')
      },
      onSetRules: rules => {
        ctx.services.playSound('click')
        mp.updateRoom({rules})
      },
      onToggleSyncMode: nextMode => {
        ctx.services.playSound('click')
        mp.updateRoom({syncMode: nextMode})
      },
      onOpenSettings: room => {
        ctx.services.playSound('popup')
        this.settingsDialog?.show(room, patch => {
          mp.updateRoom(patch)
          this.toast('房间设置已更新')
        })
      },
      onShuffleTeams: () => {
        ctx.services.playSound('click')
        mp.shuffleTeams()
      },
      onLeave: () => {
        ctx.services.playSound('click')
        mp.leaveRoom()
      },
      onChangeTeamSize: size => {
        const room = mp.getState().room
        if (!room || room.teamSize === size) return
        ctx.services.playSound('click')
        mp.updateRoom({teamSize: size})
      },
      onOpenMapVault: () => this.openMapVault('room'),
      onImportLocalMap: () => {
        this.mapPickTarget = 'room'
        this.fileInput?.click()
      },
      onFillSideCpu: side => {
        const room = mp.getState().room
        if (!room) return
        ctx.services.playSound('click')
        for (const s of room.seats) {
          if (s.side === side && (s.role === 'open' || s.role === 'empty')) {
            mp.updateSeat({team: s.team, role: 'cpu', aiProfile: 'full'})
          }
        }
      },
      onClearSideCpu: side => {
        const room = mp.getState().room
        if (!room) return
        ctx.services.playSound('click')
        for (const s of room.seats) {
          if (s.side === side && s.role === 'cpu') {
            mp.updateSeat({team: s.team, role: 'open'})
          }
        }
      },
      onTakeSeat: seat => {
        ctx.services.playSound('click')
        mp.updateSeat({team: seat.team, takeSeat: true})
      },
      onEditSeat: (seat, isMe) => {
        const st = mp.getState()
        if (!st.room) return
        ctx.services.playSound('popup')
        const isHost = st.room.hostPlayerId === st.playerId
        this.seatDialog?.show(seat, st.room, isMe, isHost, {
          onUpdate: patch => mp.updateSeat(patch),
        })
      },
      onPickMyRace: (seat, race) => {
        if (seat.race === race) return
        ctx.services.playSound('click')
        mp.updateSeat({team: seat.team, race})
      },
      onPickMyRoster: (seat, rosterMode) => {
        if (seat.rosterMode === rosterMode) return
        ctx.services.playSound('click')
        mp.updateSeat({team: seat.team, rosterMode})
      },
      onToggleReady: seat => {
        ctx.services.playSound('click')
        mp.updateSeat({team: seat.team, ready: !seat.ready})
      },
      onStartMatch: () => {
        ctx.services.playSound('play')
        mp.startMatch()
      },
      onCancelCountdown: () => {
        ctx.services.playSound('click')
        mp.cancelCountdown()
      },
      onSendChat: text => mp.sendChat(text),
    })

    this.createDialog = new CreateRoomDialog({
      onOpenMapVault: opts => this.openMapVault('create', opts),
      onImportLocalMap: () => {
        this.mapPickTarget = 'create'
        this.fileInput?.click()
      },
      onConfirm: draft => {
        ctx.services.playSound('play')
        const mapRef = resolveMapRef(draft.selectedMap, draft.localMap)
        this.ctx?.patchState({
          selectedMap: draft.selectedMap === 'local' ? 'local' : mapRef.mapId,
          ...(draft.localMap && draft.selectedMap === 'local' ? {localMap: draft.localMap} : {}),
          playerRace: draft.race,
          rosterMode: draft.rosterMode,
          skinMode: draft.rosterMode,
        })
        mp.createRoom({
          name: draft.name || undefined,
          teamSize: draft.teamSize,
          map: mapRef,
          syncLocalLayout: mapRef.mapId === 'local',
          scenario: 'sc2',
          rosterMode: draft.rosterMode,
          race: draft.race,
          rules: hasCrosscraftPacks ? draft.rules : undefined,
          syncMode: draft.syncMode,
          fillCpu: draft.fillCpu,
          isPrivate: draft.isPrivate,
          ...(draft.password ? {password: draft.password} : {}),
        })
      },
    })

    this.proposalDialog = new MatchProposalDialog({
      onAccept: id => {
        ctx.services.playSound('play')
        mp.acceptMatchmaking(id)
      },
      onDecline: id => {
        ctx.services.playSound('click')
        mp.declineMatchmaking(id)
      },
    })
    this.p2pDialog = new P2pHandshakeDialog({
      onCreateOffer: () => mp.createP2pInviteOffer(),
      onAcceptAnswer: code => mp.acceptP2pGuestAnswer(code),
      onJoinOffer: code => mp.joinP2pOffer(code),
      onCopy: (text, label) => {
        ctx.services.playSound('click')
        navigator.clipboard?.writeText(text).then(
          () => this.toast(`已复制${label}，可直接发给好友`),
          () => this.toast(`无法自动复制，请手动全选文本框复制${label}`, true),
        )
      },
    })
    this.settingsDialog = new RoomSettingsDialog()
    this.pwDialog = new PasswordJoinDialog()
    this.seatDialog = new SeatEditorDialog()

    this.vaultHost = document.createElement('div')
    this.vaultHost.className = 'mp-map-vault-host'
    this.vaultHost.hidden = true

    this.fileInput = document.createElement('input')
    this.fileInput.type = 'file'
    this.fileInput.accept = hasCrosscraftPacks ? '.scm,.scx,.w3m,.w3x,.json,application/json' : '.scm,.scx,.json,application/json'
    this.fileInput.hidden = true
    this.fileInput.addEventListener('change', () => void this.handleFileSelect(), {signal: controller.signal})

    this.toastEl = document.createElement('div')
    this.toastEl.className = 'mp-toast v19-crt'
    this.toastEl.setAttribute('role', 'status')
    this.toastEl.hidden = true

    shell.append(this.browser.root, this.roomView.root)
    root.append(
      shell,
      this.createDialog.dialog,
      this.proposalDialog.dialog,
      this.p2pDialog.dialog,
      this.settingsDialog.dialog,
      this.pwDialog.dialog,
      this.seatDialog.dialog,
      this.vaultHost,
      this.fileInput,
      this.toastEl,
    )
    container.replaceChildren(root)

    this.mapVault.attach(this.vaultHost, this.makeVaultProxyContext(ctx), () => this.fileInput?.click())

    this.unbindMp = mp.subscribe(st => this.onMpState(st))

    // Handle ?room=CODE invite deep links immediately
    const pendingInvite = mp.getPendingInviteRoom()
    if (pendingInvite) {
      mp.clearPendingInviteRoom()
      this.attemptJoin(pendingInvite)
    } else if (mp.getState().status === 'disconnected') {
      mp.connect()
    } else if (mp.getState().status === 'connected' && !mp.getState().room) {
      mp.refreshRooms()
    }

    this.onMpState(mp.getState())
    this.bindKeys(controller.signal)
    if (ctx.state.lobbyError && ctx.state.lobbyNotice) {
      this.toast(ctx.state.lobbyNotice, true)
    }
  }

  onStateChange(ctx: UIPageContext): void {
    this.ctx = ctx
    if (!this.root) return
    const settingsBtn = this.root.querySelector<HTMLButtonElement>('.shell-settings-trigger')
    if (settingsBtn) {
      settingsBtn.setAttribute('aria-expanded', String(ctx.state.settingsOpen))
      settingsBtn.classList.toggle('amber', ctx.state.settingsOpen)
      const b = settingsBtn.querySelector('b')
      if (b) b.textContent = ctx.state.hotkeyPreset === 'standard' ? '星际标准' : '左手分区'
    }
    this.mapVault.updateContext(this.makeVaultProxyContext(ctx))
    const mpState = ctx.services.multiplayer?.getState()
    if (mpState?.room) {
      this.roomView?.update(mpState, mpState.room, ctx.state.localMap)
    }
  }

  resize(): void {
    this.roomView?.redrawRadar()
    if (this.mapVault.isOpen) this.mapVault.refreshBody()
  }

  unmount(): void {
    this.abort?.abort()
    this.abort = undefined
    window.clearTimeout(this.toastTimer)
    this.toastTimer = 0
    this.mapVault.closeModal()
    this.unbindMp?.()
    this.unbindMp = undefined
    this.roomView?.dispose()
    this.roomView = undefined
    this.browser?.dispose()
    this.browser = undefined
    this.createDialog?.close()
    this.proposalDialog?.close()
    this.p2pDialog?.close()
    this.settingsDialog?.close()
    this.pwDialog?.close()
    this.seatDialog?.close()
    this.root?.remove()
    this.root = undefined
    this.ctx = undefined
    this.vaultHost = undefined
    this.fileInput = undefined
    this.toastEl = undefined
    this.lastRoomMapSig = ''
  }

  dispose(): void {
    this.unmount()
  }

  private onMpState(state: MultiplayerStateSnapshot): void {
    if (!this.browser || !this.roomView || !this.ctx) return

    if (state.room) {
      this.browser.root.hidden = true
      this.roomView.root.hidden = false
      if (this.createDialog?.open) this.createDialog.close()
      if (this.pwDialog?.open) this.pwDialog.close()
      if (this.p2pDialog?.open && state.p2p?.role === 'guest') this.p2pDialog.close()
      this.proposalDialog?.sync(null)
      // Both editors, seat moves and reconnects use the server-confirmed pick.
      // The race rolled for an individual match must not overwrite a preference.
      const mine = state.room.seats.find(s => s.role === 'human' && s.playerId === state.playerId)
      if (mine && state.room.status === 'lobby') {
        const prefs = this.ctx.state
        const playerRace = mine.race === 'random' ? prefs.playerRace : mine.race
        const rosterMode = mine.rosterMode ?? prefs.rosterMode
        if (playerRace !== prefs.playerRace || rosterMode !== prefs.rosterMode || rosterMode !== prefs.skinMode) {
          this.ctx.patchState({playerRace, rosterMode, skinMode: rosterMode})
        }
      }
      this.roomView.update(state, state.room, this.ctx.state.localMap)
      const isHost = state.room.hostPlayerId === state.playerId
      if (!isHost) void this.syncGuestRoomMap(state.room)
      return
    }

    this.roomView.root.hidden = true
    this.browser.root.hidden = false
    this.lastRoomMapSig = ''
    this.browser.update(state)
    this.proposalDialog?.sync(state.matchmaking.proposal)

    // Auto-open password prompt if server reports password required / wrong password
    if (
      (state.errorCode === 'PASSWORD_REQUIRED' || state.errorCode === 'WRONG_PASSWORD') &&
      this.lastJoinCode &&
      !this.pwDialog?.open
    ) {
      const code = this.lastJoinCode
      const roomMeta = state.rooms.find(r => r.code === code)
      this.pwDialog?.show(code, roomMeta?.name ?? '加密房间', state.error, (targetCode, pw) => {
        this.attemptJoin(targetCode, pw)
      })
    }
  }

  private handleJoinFromList(room: RoomSummary): void {
    this.ctx?.services.playSound('click')
    if (room.rules && !hasCrosscraftPacks) {
      this.toast('当前版本缺少 WC3 本地资源包，无法加入七族对战房间', true)
      return
    }
    if (room.hasPassword) {
      this.lastJoinCode = room.code
      this.pwDialog?.show(room.code, room.name, '', (code, pw) => {
        this.attemptJoin(code, pw)
      })
      return
    }
    this.attemptJoin(room.code)
  }

  private attemptJoin(code: string, password?: string): void {
    const mp = this.ctx?.services.multiplayer
    if (!mp || !this.ctx) return
    const clean = code.trim().toUpperCase()
    if (!clean) return
    this.lastJoinCode = clean
    mp.joinRoom(clean, this.ctx.state.playerRace, this.ctx.state.rosterMode, password)
  }

  private makeVaultProxyContext(base: UIPageContext): UIPageContext {
    return {
      ...base,
      patchState: patch => {
        const hasMapChange = patch.selectedMap !== undefined || patch.localMap !== undefined
        if (!hasMapChange) {
          base.patchState(patch)
          return
        }
        const nextMap = patch.selectedMap ?? base.state.selectedMap
        const nextLocal = patch.localMap ?? base.state.localMap
        if (this.mapPickTarget === 'create') {
          this.draftSelectedMap = nextMap
          if (patch.localMap) this.draftLocalMap = patch.localMap
          this.createDialog?.applyPickedMap(nextMap, patch.localMap)
          this.toast('已为新房间选定地图')
          return
        }
        // In-room host map switch -> propagate to room immediately
        base.patchState(patch)
        const mp = base.services.multiplayer
        const st = mp?.getState()
        if (mp && st?.room && st.room.hostPlayerId === st.playerId) {
          const ref = resolveMapRef(nextMap, nextLocal)
          mp.updateRoom({map: ref, syncLocalLayout: ref.mapId === 'local'})
          this.toast(`已切换房间地图为「${ref.title}」并同步全员`)
        }
      },
    }
  }

  private openMapVault(target: 'create' | 'room', opts?: MapVaultOpenOptions): void {
    if (!this.ctx) return
    this.mapPickTarget = target
    this.ctx.services.playSound('popup')
    this.mapVault.updateContext(this.makeVaultProxyContext(this.ctx))
    this.mapVault.openModal(opts)
  }

  private async handleFileSelect(): Promise<void> {
    const file = this.fileInput?.files?.[0]
    if (this.fileInput) this.fileInput.value = ''
    const ctx = this.ctx
    if (!file || !ctx) return
    try {
      this.toast(`正在解析本地地图 ${file.name}…`)
      const loaded = await ctx.services.loadLocalMap(file)
      ctx.services.playSound('click')
      this.mapVault.closeModal()
      if (this.mapPickTarget === 'create') {
        this.draftSelectedMap = 'local'
        this.draftLocalMap = loaded
        this.createDialog?.applyPickedMap('local', loaded)
        this.toast(`已载入本地地图：${loaded.name}`)
      } else {
        ctx.patchState({localMap: loaded, selectedMap: 'local', lobbyError: false})
        const mp = ctx.services.multiplayer
        const st = mp?.getState()
        if (mp && st?.room && st.room.hostPlayerId === st.playerId) {
          const ref = resolveMapRef('local', loaded)
          mp.updateRoom({map: ref, syncLocalLayout: true})
          this.toast(`已同步本地地图「${loaded.name}」到房间`)
        }
      }
    } catch (err) {
      ctx.services.playSound('error')
      this.toast('本地地图载入失败：' + (err instanceof Error ? err.message : String(err)), true)
    }
  }

  private async syncGuestRoomMap(room: RoomStateSnapshot): Promise<void> {
    const ctx = this.ctx
    if (!ctx) return
    const sig = `${room.code}:${room.map.mapId}:${room.map.catalogId ?? ''}:${room.map.title}:${room.map.hasCustomLayout ? 1 : 0}`
    if (sig === this.lastRoomMapSig) return
    this.lastRoomMapSig = sig

    if (room.map.mapId !== 'local') {
      if (ctx.state.selectedMap !== room.map.mapId) {
        ctx.patchState({selectedMap: room.map.mapId, lobbyError: false})
      }
      return
    }
    const cat = room.map.catalogId ? getCatalogMapById(room.map.catalogId) : undefined
    if (cat && isMapReadyLocal(cat)) {
      try {
        const res = await applyClassicCatalogMap(ctx.services, cat)
        if (this.ctx === ctx) ctx.patchState({localMap: res, selectedMap: 'local', lobbyError: false})
        return
      } catch { /* fallback to server layout */ }
    }
    if (ctx.services.multiplayer?.applyRoomCustomLayout) {
      const loaded = await ctx.services.multiplayer.applyRoomCustomLayout()
      if (loaded && this.ctx === ctx) {
        ctx.patchState({localMap: loaded, selectedMap: 'local', lobbyError: false})
      }
    }
  }

  private bindKeys(signal: AbortSignal): void {
    window.addEventListener('keydown', e => {
      if (e.isComposing || e.key !== 'Escape') return
      const stop = () => {
        e.preventDefault()
        e.stopImmediatePropagation()
        this.ctx?.services.playSound('click')
      }
      if (this.mapVault.isOpen) { stop(); this.mapVault.closeModal(); return }
      if (this.proposalDialog?.open) { stop(); return }
      if (this.pwDialog?.open) { stop(); this.pwDialog.close(); return }
      if (this.p2pDialog?.open) { stop(); this.p2pDialog.close(); return }
      if (this.seatDialog?.open) { stop(); this.seatDialog.close(); return }
      if (this.settingsDialog?.open) { stop(); this.settingsDialog.close(); return }
      if (this.createDialog?.open) { stop(); this.createDialog.close(); return }
    }, {signal, capture: true})
  }

  private toast(msg: string, isError = false): void {
    const el = this.toastEl
    if (!el) return
    window.clearTimeout(this.toastTimer)
    el.hidden = !msg
    el.textContent = msg
    el.classList.toggle('error', isError)
    if (msg) {
      this.toastTimer = window.setTimeout(() => { el.hidden = true }, isError ? 5200 : 3200)
    }
  }
}

export function createPage(): UIPage {
  return new MultiplayerPage()
}

export default {createPage}
