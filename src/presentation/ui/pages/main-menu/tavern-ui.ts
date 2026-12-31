import {TavernMatch} from './tavern-match.ts'
import {TavernInspector} from './tavern-inspector.ts'
import {currentDesk,prepareDesk,releaseDesk} from '../../shared/preparation.ts'
import type {MultiplayerStateSnapshot, RoomSummary, TavernTable} from '../../../../application/contracts.ts'
import type {UIPageContext, UIServices} from '../../types.ts'
import {recordPanel,showSleeve,syncRecordPanel} from './tavern-jukebox.ts'
import {TavernWelcome, hasMetKeeper, keeperTitle, welcomeKey, type KeeperCue} from './tavern-welcome.ts'
import {escapeHtml as esc} from '../../shared/top-bar.ts'
import {v19MenuArt} from '../../shared/v19-menu-art.ts'
import victory from '../../../../../assets/ui/v19/victory-crest.webp'
import mapArt from '../../../../../assets/ui/campaign/02/human.webp'
import {applyClassicCatalogMap, getBuiltinScriptedUgcMaps, getCatalogMapById} from '../../../maps/map-library.ts'
import {wc3ModelPacks} from '../../../models/wc3/assets.ts'
import {avatars,avatarCard,defaultAvatar,storedAppearance} from './tavern-avatars.ts'

const avatarKey = 'wc-sc.tavern.avatar'
const signedKey = 'wc-sc.tavern.named.v1'
export function needsWelcome(services:UIServices): boolean {
  return !visitFor(services).named
}
const wcMaps = !!wc3ModelPacks.wc3_hpea
const tableCount = 14
const tableLabel = (n:number) => String(n+1).padStart(2,'0') + ' 号桌'
const isOnline = (state?:MultiplayerStateSnapshot) => state?.status==='connected' && state.transport==='server'
const capacityLabel = (r:RoomSummary) => r.mapBased ? (r.starts??r.maxHumans)+' 人图' : r.teamSize+'v'+r.teamSize
const canJoin = (r:RoomSummary) => r.status === 'lobby' && !r.countdownEndsAt && r.humanCount < r.maxHumans
const action = (id:string, label:string, primary=false, disabled=false) =>
  `<button type="button" class="v19-btn${primary?' amber':''}" data-tavern="${id}" ${disabled?'disabled':''}>${label}</button>`
const shortcuts = [
  ['data-ui-nav="versus"', '对战备战','选地图 · 对战电脑或邀请好友','amber',v19MenuArt.menuCardVersus],
  ['data-ui-nav="multiplayer"', '查找房间','公开招募 · 房号 · 直连','net',victory],
  ['data-action="start"', '快速训练','直接进入训练场','steel',v19MenuArt.menuCardQuick],
  ['data-ui-nav="campaign"', '剧情战役','选择章节与任务','bronze',v19MenuArt.menuCardCampaign],
  ['data-action="frontier"', '边境防线','剧情 · 无尽 · 读取存档','crt',v19MenuArt.menuCardManual],
  ['data-tavern="ugc"', 'UGC 地图','真·三国无双 · 创作工坊','net',mapArt],
]

type Launch = 'room' | 'solo' | 'match'
type Panel = 'jukebox' | 'avatar' | 'join' | 'workshop' | 'room'
type Visit = {
  named: boolean
  avatar: string
  table: number
  roomCode?: string
}
// Keep the table context across page remounts, never persist a network reservation.
const visits = new WeakMap<UIServices, Visit>()
function visitFor(services: UIServices): Visit {
  const existing = visits.get(services)
  if (existing) return existing
  let saved = '', named=false
  try {
    saved = localStorage.getItem(avatarKey) ?? ''
    named = localStorage.getItem(signedKey)==='yes'
  } catch { /* Optional on file://. */ }
  const visit: Visit = {named,avatar:storedAppearance(saved)?.id ?? '', table:0}
  visits.set(services, visit)
  return visit
}

export function currentAvatar(services:UIServices) {
  return visitFor(services).avatar || defaultAvatar.id
}

export class TavernUI {
  private welcome?: TavernWelcome
  private readyForWelcome=false
  private entered=false
  get socialMount(){return this.root}
  get registered(){return this.entered}
  private detachTavern?:()=>void
  private readonly root = document.createElement('div')
  private readonly dialog = document.createElement('dialog')
  private readonly visit: Visit
  private panel?: Panel
  private controller?: AbortController
  private unsubscribe?: () => void
  private selectedCode = ''
  private selectedTeam?:number
  private quick?:TavernMatch
  private inspector?:TavernInspector
  private watching?:TavernTable
  private wasMatching=false
  private followMatch=false
  private countdown=0
  private countdownTimer=0
  private seatedCode = ''
  private focusedSeat = -1
  private joining = false
  private joinTimer = 0
  private busy = false
  private error = ''
  private lastPanelHtml = ''
  private readonly touchHints = matchMedia('(hover: none)')
  private readonly tableRooms = new Map<number,string>()

  constructor(private readonly container: HTMLElement, private readonly callbacks: {
    context: () => UIPageContext
    onTableFocus?: (index:number|null) => void
    onPerson:(id:string)=>void
    onAvatarChange?: (avatar:string) => void
    onKeeper: (cue:KeeperCue|null) => void
  }) {
    this.visit = visitFor(callbacks.context().services)
  }
  private get ctx() { return this.callbacks.context() }
  private get mp() { return this.ctx.services.multiplayer }
  get modalOpen() { return this.dialog.open || !!this.welcome?.open || !!this.quick?.modalOpen }
  hallReady(){
    this.readyForWelcome=true
    if(!this.controller)return
    if(this.visit.named)this.enterSocial()
    else if(!this.panel)this.meetKeeper()
  }
  private enterSocial(){
    if(this.entered || !this.visit.named || !this.readyForWelcome)return
    this.entered=true
    const mp=this.mp
    if(!mp?.tavern)return
    const service=mp.tavern
    this.detachTavern=service.subscribe(({state})=>{
      if(state && state.self.avatar!==this.visit.avatar && storedAppearance(state.self.avatar))
        this.setAvatar(state.self.avatar,false)
      this.update()
    })
    if (!service.snapshot().state) service.send({action:'enter',name:mp.getState().playerName,avatar:this.visit.avatar||defaultAvatar.id})
    else this.update()
  }
  private meetKeeper(){
    const state=this.mp?.getState()
    if(!this.readyForWelcome||this.modalOpen||state?.room||state?.inMatch||
      state?.matchmaking.ticket||state?.matchmaking.proposal)return
    this.root.classList.add('tv-welcoming')
    const name=state?.playerName??''
    const suggested=this.visit.named||!/^指挥官\s*\d+$/u.test(name)?name:''
    this.welcome=new TavernWelcome(this.root,avatars,this.visit.avatar,this.callbacks.onKeeper,(id,nextName)=>{
      if(nextName!==this.mp?.getState().playerName)this.mp?.setPlayerName(nextName)
      if(this.visit.avatar!==id)this.setAvatar(id)
      this.visit.named=true
      try{
        localStorage.setItem(welcomeKey,'done')
        localStorage.setItem(signedKey,'yes')
      }catch{ /* The visit retains the choice. */ }
      this.endWelcome()
      this.enterSocial()
      this.update()
    },cue=>this.ctx.services.playSound(cue),suggested,!this.visit.named&&hasMetKeeper())
  }
  private endWelcome(){
    this.welcome?.dispose()
    this.welcome=undefined
    this.root.classList.remove('tv-welcoming')
  }
  setFolded(folded:boolean):void {
    this.root.classList.toggle('tv-folded',folded)
    const button=this.root.querySelector<HTMLButtonElement>('[data-tavern=fold]')!
    button.textContent=folded?'展开菜单 ›':'‹ 收起菜单'
    button.setAttribute('aria-expanded',String(!folded))
  }
  toggleMenu():void {
    const fold=!this.root.classList.contains('tv-folded')
    this.ctx.services.playSound(fold?'close':'popup')
    this.setFolded(fold)
  }

  /** Render the actual controls in the space opening up on the left.
   * Inputs, room subscriptions and dialogs wait for the final camera pose. */
  prepareDock():void {
    if (this.root.parentNode === this.container) return
    this.markup.clear()
    this.root.inert = true
    this.root.className = 'tavern-ui tv-folded'
    this.root.innerHTML = `
      <div class="tv-dock">
        <header class="tv-head"><img src="${v19MenuArt.compactLogo}" alt="Craft Versus" draggable="false"><button type="button" data-tavern="fold" class="v19-btn" aria-expanded="false" title="收展菜单 (H)">展开菜单 ›</button></header>
        <aside class="home-command-mount v19-boiler-box" aria-label="酒馆指令台">
          <div class="tv-shortcuts">
            <div class="v19-hazard-collar">${action('quick','<b>快速匹配</b><small>寻找真人对手</small>',true)}</div>
          </div>
          ${shortcuts.map(([attrs,title,caption,tone,art])=>`
            <button type="button" class="home-hero-btn tone-${tone}" ${attrs}>
              <span class="hero-btn-art"><img alt="" src="${art}" draggable="false"></span>
              <span class="hero-btn-copy"><b>${title}</b><small>${caption}</small></span>
            </button>`).join('')}
          <div class="home-tactical-divider"></div>
          <footer><button type="button" data-tavern="avatar"></button>
            <button type="button" class="v19-btn" data-ui-cmd="toggle-settings">⚙ 设置</button>
          </footer>
        </aside>
      </div>
      <div class="tv-profile">
        <button type="button" data-tavern="avatar" class="tv-portrait" title="更换酒馆形象"></button>
        <span class="tv-move-hint">WASD 或点击地板移动 · 滚轮缩放</span>
      </div>
      <div class="tv-tools">
        <button type="button" class="v19-btn" data-hall-fullscreen title="全屏 (F)" aria-label="全屏" aria-pressed="false">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15"/></svg>
        </button>
      </div>
      <div class="tv-player" aria-hidden="true" hidden></div>
      <button type="button" data-tavern="workshop" class="tv-owner" aria-label="${keeperTitle} · 创作工坊">${keeperTitle} <small>创作工坊</small></button>
      <button type="button" data-tavern="bookshelf" class="tv-bookshelf tv-anchored" hidden>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
          <path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>
          <path d="M5 9q2-.5 4 .4M15 9.4q2-.9 4-.4M5 13q2-.5 4 .4M15 13.4q2-.9 4-.4"/>
        </svg>经典战役
      </button>
      <button type="button" class="tv-record-pin" data-tavern="jukebox" aria-label="酒馆点唱机" title="酒馆点唱机" hidden>
        <svg viewBox="0 0 24 24" width="23" height="23" fill="currentColor" aria-hidden="true"><path d="M8 5 21 2v14a4 3.3-16 1 1-2-2.8V7L10 9v9a4 3.3-16 1 1-2-2.8Z"/></svg>
      </button>
      <div class="tv-tables"></div><div class="tv-pins"></div>
      <div class="tv-start-clock v19-plate-box" role="status" hidden></div>
      <input type="file" hidden accept=".scm,.scx,${wcMaps?'.w3m,.w3x,':''}.json,application/json">`
    this.dialog.className = 'tv-dialog v19-boiler-box'
    this.dialog.setAttribute('aria-labelledby','tv-heading')
    this.root.append(this.dialog)
    this.container.append(this.root)
    this.updateAvatar()
  }

  mount():void {
    if (this.controller) return
    this.prepareDock()
    this.root.inert = false
    this.controller = new AbortController()
    const opts = {signal:this.controller.signal}
    this.root.addEventListener('click', e => this.click(e), opts)
    this.root.querySelector('input[type=file]')!.addEventListener('change', e => {
      const input = e.currentTarget as HTMLInputElement
      const file = input.files?.[0]
      input.value = ''
      if (file) void this.importMap(file)
    }, opts)
    this.dialog.addEventListener('cancel', e => { e.preventDefault(); this.closePanel() }, opts)
    this.dialog.addEventListener('input', e => {
      if (this.panel!=='jukebox' || !(e.target instanceof HTMLInputElement) || !e.target.hasAttribute('data-record-volume')) return
      const music=this.ctx.services.jukebox
      if (!music) return
      music.setRecordVolume(e.target.valueAsNumber)
      syncRecordPanel(this.dialog,music,this.ctx.services.isMuted())
    },opts)
    this.dialog.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type==='password') {
        e.preventDefault()
        this.dialog.querySelector<HTMLButtonElement>('[data-tavern=confirm-join]')?.click()
      }
    },opts)
    this.inspector=new TavernInspector(this.root,{
      context:this.callbacks.context,
      back:()=>this.leaveTableView(),
      leave:()=>{
        const room=this.mp?.getState().room
        if(!room || room.isPrivate || room.status!=='lobby' || room.code!==this.watching?.code)return
        this.leaveTableView()
        this.mp?.leaveRoom()
      },
      person:this.callbacks.onPerson,
      join:(code,team)=>this.openPublicRoom(code,team),
      resume:()=>{
        const room=this.mp?.getState().room
        if(room)this.navigate('multiplayer','room')
        else if(currentDesk(this.ctx.services))this.startSetup(this.availableTable(),true)
      },
    })
    this.quick=new TavernMatch(this.root,this.callbacks.context,()=>{
      releaseDesk(this.ctx.services)
      this.clearInspection()
      this.callbacks.onTableFocus?.(null)
      this.setFolded(true)
    },()=>{
      if(this.panel)this.dismissPanel()
      this.endWelcome()
      this.clearInspection()
      this.callbacks.onTableFocus?.(null)
      this.setFolded(true)
      if(this.ctx.state.settingsOpen || this.ctx.state.guideOpen)this.ctx.patchState({settingsOpen:false,guideOpen:false})
    })
    this.unsubscribe = this.mp?.subscribe(()=>this.update())
    const state = this.mp?.getState()
    if (isOnline(state)) this.mp?.refreshRooms()
    this.callbacks.onAvatarChange?.(this.visit.avatar || defaultAvatar.id)
    const desk=currentDesk(this.ctx.services)
    if (!state?.room && desk && !state?.matchmaking.ticket && !state?.matchmaking.proposal) {
      if(desk.slot<0 && !isOnline(state))desk.slot=0
      if(desk.slot>=0){
        this.visit.table=desk.slot
        this.callbacks.onTableFocus?.(desk.slot)
      }
      this.update()
    }
    else if (state?.room && (state.room.mapBased || (this.visit.named && state.transport==='server' && !state.room.isPrivate))) {
      this.seatedCode=state.room.code
      this.followMatch=!!state.room.mapBased && !state.room.isPrivate
      this.update()
    }
    else if (state?.room) {
      this.show('room',false)
      this.callbacks.onTableFocus?.(this.visit.table)
    }
    else this.update()
  }

  dispose():void {
    window.clearInterval(this.countdownTimer)
    this.quick?.dispose()
    this.quick=undefined
    this.inspector?.dispose()
    this.inspector=undefined
    this.watching=undefined
    this.detachTavern?.()
    this.detachTavern=undefined
    if(this.entered && !currentDesk(this.ctx.services))this.mp?.tavern?.send({action:'leave'})
    this.entered=false
    this.endWelcome()
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.controller?.abort()
    this.controller = undefined
    this.resetJoin()
    this.dialog.close()
    this.dialog.replaceChildren()
    this.lastPanelHtml = ''
    this.panel = undefined
    this.root.remove()
  }

  private updateAvatar() {
    const state = this.mp?.getState()
    const avatar = storedAppearance(this.visit.avatar) ?? defaultAvatar
    const profile=`<img alt="" data-face="${avatar.id}" src="${avatar.art}"><span><b>${esc(state?.playerName||'指挥官')}</b><small>${avatar.title} · 更换形象</small></span>`
    this.fill('footer [data-tavern=avatar]',profile)
    this.fill('.tv-portrait',profile)
  }

  private setAvatar(id:string,publish=true) {
    const avatar = storedAppearance(id) ?? defaultAvatar
    this.visit.avatar = avatar.id
    try { localStorage.setItem(avatarKey,avatar.id) } catch { /* The in-memory visit still remembers it. */ }
    this.callbacks.onAvatarChange?.(avatar.id)
    if(publish && this.entered && this.mp)
      this.mp.tavern?.send({action:'profile',name:this.mp.getState().playerName,avatar:avatar.id})
  }

  // Table pins and direct scene picks share the same panel transition.
  // Restoring an existing panel on mount is silent.
  private show(panel:Panel, audible=true) {
    if (audible) this.ctx.services.playSound(this.modalOpen?'tab':'popup')
    this.error = ''
    this.panel = panel
    this.update()
    if (this.panel && !this.modalOpen) this.dialog.showModal()
  }
  closePanel(confirmed=false):void {
    if (!this.panel || this.busy || this.joining) return
    this.ctx.services.playSound(confirmed?'confirm':'close')
    if (this.panel==='avatar' && !this.visit.avatar) this.setAvatar(defaultAvatar.id)
    this.dismissPanel()
    this.update()
    if(!this.visit.named)this.meetKeeper()
  }

  private dismissPanel() {
    const keepCamera=this.panel==='jukebox'||!!this.seatedCode||!!this.watching
    this.panel = undefined
    if(!keepCamera){
      const desk=currentDesk(this.ctx.services)
      if(desk && desk.slot>=0)this.visit.table=desk.slot
      this.callbacks.onTableFocus?.(desk && desk.slot>=0?desk.slot:null)
    }
    this.dialog.close()
    this.dialog.replaceChildren()
    this.lastPanelHtml = ''
  }

  clearInspection(){
    this.watching=undefined
    this.inspector?.update(null)
  }

  private inspect(table:TavernTable) {
    this.quick?.close()
    this.setFolded(true)
    this.watching=table
    this.callbacks.onTableFocus?.(table.slot)
    this.inspector?.update(table)
  }

  leaveTableView(){
    this.ctx.services.playSound('close')
    this.followMatch=false
    const watching=this.watching
    this.clearInspection()
    const own=currentDesk(this.ctx.services)
    if(!watching || own?.slot===watching.slot)releaseDesk(this.ctx.services)
    this.seatedCode=''
    this.focusedSeat=-1
    this.callbacks.onTableFocus?.(null)
    this.update()
  }

  private updateCountdown(until:number) {
    if(until===this.countdown)return
    window.clearInterval(this.countdownTimer)
    this.countdown=until
    const el=this.root.querySelector<HTMLElement>('.tv-start-clock')!
    el.hidden=!until
    if(!until)return
    const tick=()=>{
      const n=Math.max(0,Math.ceil((until-(this.mp?.serverNow?.()??Date.now()))/1000))
      const text=n?'开战倒计时 · '+n+' 秒':'正在进入战场…'
      if(el.textContent!==text)el.textContent=text
      if(!n)window.clearInterval(this.countdownTimer)
    }
    this.countdownTimer=window.setInterval(tick,200)
    tick()
  }

  // Focusing a table to preview a room does not grant a seat.
  localDisplay(slot:number|null) {
    if(slot===null || slot>=tableCount || this.visit.table!==slot)return null
    if(this.watching && this.watching.slot!==slot)return null
    if(currentDesk(this.ctx.services)?.slot===slot && !this.mp?.getState().room) {
      const {selectedMap,localMap}=this.ctx.state
      return {mapId:selectedMap,region:selectedMap==='local'?localMap?.region:undefined}
    }
    if(this.panel!=='room' && !this.seatedCode)return null
    const room=this.mp?.getState().room
    if(!room)return null
    const region=room.map.mapId==='local'&&room.map.title===this.ctx.state.localMap?.name
      ?this.ctx.state.localMap?.region:undefined
    return {mapId:room.map.mapId,status:room.status,region}
  }

  emptySlot(slot:number|null){
    if(slot===null||slot<0||slot>=tableCount||this.tableRooms.has(slot))return null
    const state=this.mp?.getState()
    return state?.room||state?.matchmaking.ticket||state?.matchmaking.proposal?null:slot
  }

  // Everyone on the same line sees the same physical slots. A room
  // outside this line can still be found on the global notice board.
  private syncTables(state?:MultiplayerStateSnapshot) {
    if(!state || !isOnline(state)){
      this.tableRooms.clear()
      return []
    }
    const rooms = state.rooms.filter(r=>!r.isPrivate && canJoin(r))
    const live=this.mp?.tavern?.snapshot().state
    if(live){
      this.tableRooms.clear()
      const desk=currentDesk(this.ctx.services)
      if (desk && !state.room) {
        const mine=live.tables.find(t=>t.seats.some(s=>s.id===live.self.id))
        if (mine && (desk.slot!==mine.slot || this.visit.table!==mine.slot) && this.panel!=='join' && !this.watching) {
          desk.slot=this.visit.table=mine.slot
          this.callbacks.onTableFocus?.(mine.slot)
        }else if(!mine && live.tables.some(t=>t.slot===desk.slot)){
          // A line can fill up between clicking the last seat and admission.
          desk.slot=-1
          this.callbacks.onTableFocus?.(null)
        }
      }
      for(const table of live.tables){
        const mine=table.seats.some(s=>s.id===live.self.id)
        this.tableRooms.set(table.slot,table.locked&&!mine?'':table.code)
        if(state?.room?.code===table.code && this.visit.table!==table.slot){
          this.visit.table=table.slot
          if(this.panel==='room')this.callbacks.onTableFocus?.(table.slot)
        }
      }
      return rooms
    }
    const known = new Set(rooms.map(r=>r.code))
    for (const [index,code] of this.tableRooms) {
      if (!known.has(code)) this.tableRooms.delete(index)
    }
    const assigned = new Set(this.tableRooms.values())
    for (const room of rooms) {
      if (this.tableRooms.size >= tableCount-1) break
      if (assigned.has(room.code)) continue
      for (let i=0; i<tableCount; i++) {
        if (this.tableRooms.has(i)) continue
        this.tableRooms.set(i,room.code)
        break
      }
    }
    return rooms
  }

  update():void {
    if (!this.controller) return
    const state = this.mp?.getState()
    const online = isOnline(state)
    const room = state?.room
    const queue = state?.matchmaking
    if(this.welcome&&(room||state?.inMatch||queue?.ticket||queue?.proposal))this.endWelcome()
    if(room?.mapBased && this.wasMatching){
      this.wasMatching=false
      this.followMatch=true
      this.seatedCode=room.code
      this.focusedSeat=-1
      this.clearInspection()
      this.ctx.services.playSound('confirm')
      if(this.ctx.state.tavernLaunch!=='match')this.ctx.patchState({tavernLaunch:'match'})
    }
    this.wasMatching=!!(queue?.ticket||queue?.proposal)
    if(!room)this.followMatch=false
    this.updateCountdown(room?.countdownEndsAt??0)
    const rooms = this.syncTables(state)
    if (this.joining && (room || state?.error || !online)) {
      this.resetJoin()
      if (room?.code === this.selectedCode) {
        this.visit.roomCode = room.code
        if (room.mapBased || !this.mp?.tavern?.snapshot().state || room.isPrivate){
          this.navigate('multiplayer','room')
          return
        }
        // Keep the shared table visible, including remote seats. The
        // player can open the original preparation page from the dock.
        this.ctx.services.playSound('confirm')
        this.seatedCode=room.code
        this.dismissPanel()
      } else {
        this.ctx.services.playSound('error')
        this.error = state?.error || '未能入座，请检查连接和剩余席位。'
      }
    }
    const tables=this.mp?.tavern?.snapshot().state?.tables??[]
    if(this.watching){
      const previous=this.watching
      const current=tables.find(t=>previous.tableId?t.tableId===previous.tableId:t.slot===previous.slot&&t.code===previous.code)
      if(current){
        this.watching=current
        if(current.slot!==previous.slot)this.callbacks.onTableFocus?.(current.slot)
        this.inspector?.update(current)
      }else{
        this.clearInspection()
        this.callbacks.onTableFocus?.(null)
        this.focusedSeat=-1
      }
    }
    if(this.seatedCode){
      if(!room||room.code!==this.seatedCode||(room.isPrivate&&!room.mapBased))this.seatedCode=''
      const table=tables.find(t=>t.code && t.code===this.seatedCode && t.seats.some(p=>p.id===this.mp?.tavern?.snapshot().state?.self.id))
      const slot=table?.slot??-1
      if(table && this.followMatch){
        this.visit.table=slot
        this.focusedSeat=slot
        this.followMatch=false
        this.inspect(table)
      }else if(!this.watching && slot!==this.focusedSeat){
        this.focusedSeat=slot
        this.callbacks.onTableFocus?.(slot===-1?null:slot)
      }
    }
    if (room && room.code!==this.visit.roomCode) {
      const slot = [...this.tableRooms].find(([,code])=>code===room.code)
      if (slot) this.visit.table = slot[0]
      this.visit.roomCode = room.code
    }
    if(!room && currentDesk(this.ctx.services)?.room)releaseDesk(this.ctx.services)
    if (this.panel && this.panel!=='avatar' && this.panel!=='jukebox') {
      if (room) this.panel='room'
      else if (this.panel==='room') {
        this.dismissPanel()
        if (!this.visit.named) this.meetKeeper()
      }
    }
    this.updateAvatar()
    const preparing=!room && !!currentDesk(this.ctx.services) && !this.wasMatching
    const dock = preparing ? action('aisle','离桌')+action('resume','继续备战',true)
      : room && this.seatedCode
      ? action('aisle','返回全景')+action('network',`继续备战 · #${esc(room.code)}`,true)
      : room ? action('sit',`回原房间 · #${esc(room.code)}`,true)
      : this.wasMatching ? '' : action('quick','快速匹配')+action('sit','对战备战',true)
    this.fill('.tv-tables',dock)
    const pins:string[]=[]
    for (let i=0; i<tableCount; i++) {
      const table=tables.find(t=>t.slot===i)
      if(table){
        const label=table.status==='playing'?'对战中':table.countdownEndsAt?'即将开战':
          table.proposalId?'匹配集结':table.locked?'备战中':'公开招募'
        const vacant=table.lineup?.filter(s=>s.joinable).length??0
        const suffix=vacant?`<b>余 ${vacant} 席 ＋</b>`:''
        pins.push(`<button class="tv-pin" data-slot="${i}" data-tavern="inspect:${i}" hidden>${label} ${suffix}</button>`)
      }else if(this.tableRooms.has(i)){
        pins.push(`<button class="tv-pin" data-slot="${i}" data-tavern="inspect:${i}" hidden>查看对战</button>`)
      }else if(!room && !this.wasMatching){
        pins.push(`<button class="tv-pin" data-slot="${i}" data-tavern="empty:${i}" hidden>备战</button>`)
      }
    }
    this.fill('.tv-pins',pins.join(''))
    const settings = this.root.querySelector<HTMLButtonElement>('[data-ui-cmd=toggle-settings]')!
    settings.setAttribute('aria-expanded',String(this.ctx.state.settingsOpen))
    if (this.panel) this.renderPanel(state, rooms)
  }

  private readonly markup = new Map<string,string>()
  private fill(selector:string, html:string) {
    if (this.markup.get(selector)===html) return
    this.markup.set(selector,html)
    this.root.querySelector(selector)!.innerHTML=html
  }

  openJukebox():void {
    if(!this.controller || this.modalOpen || this.busy || this.joining || this.ctx.state.busy ||
      !this.ctx.services.jukebox?.records.length)return
    this.show('jukebox')
  }

  /** Anchors are projected by the same camera used to pick the 3D tables. */
  updateAnchors(getAnchor:(target:number|'host'|'player'|'bookshelf'|'gramophone')=>{x:number,y:number,feet?:number,visible:boolean}|null|undefined,hover:number|null):void {
    if (!this.controller) return
    const music=this.ctx.services.jukebox
    if (this.modalOpen) {
      if (this.panel==='jukebox' && music) syncRecordPanel(this.dialog,music,this.ctx.services.isMuted())
      return
    }
    const player=getAnchor('player')
    const marker=this.root.querySelector<HTMLElement>('.tv-player')!
    marker.toggleAttribute('hidden',!player?.visible)
    const low=!!player?.visible && (player.feet??0)>innerHeight-108
    this.root.classList.toggle('tv-clear-left',low && player.x<(innerWidth<=820?100:275))
    this.root.classList.toggle('tv-clear-right',low && player.x>innerWidth-(innerWidth<=650?164:374))
    if(player?.visible){
      const position='translate3d('+Math.round(player.x)+'px,'+Math.round(player.y)+'px,0)'
      if(marker.style.transform!==position)marker.style.transform=position
    }
    const left = this.root.classList.contains('tv-folded') ? 6 : this.root.querySelector<HTMLElement>('.tv-dock')!.getBoundingClientRect().right + 10
    const pin=this.root.querySelector<HTMLButtonElement>('.tv-record-pin')!
    const quiet=!!music?.recordMuted
    if(pin.hasAttribute('data-muted')!==quiet){
      pin.toggleAttribute('data-muted',quiet)
      pin.title=quiet?'酒馆点唱机 · 留声机已静音':'酒馆点唱机'
      pin.setAttribute('aria-label',pin.title)
    }
    const deck=getAnchor('gramophone')
    // Keep the horn and the sign behind it clear. When the cabinet leaves
    // the viewport the same control sits beside the fullscreen button.
    const onCabinet=!!deck?.visible && deck.x>left+24 && deck.x<innerWidth-78 && deck.y>66 && deck.y<innerHeight-136
    pin.toggleAttribute('hidden',!music?.records.length)
    if(onCabinet && deck){
      const x=Math.round(deck.x+45)+'px', y=Math.round(deck.y+34)+'px'
      if(pin.style.left!==x)pin.style.left=x
      if(pin.style.top!==y)pin.style.top=y
    }else if(pin.style.left){
      pin.style.left=''; pin.style.top=''
    }
    const placed: {x:number,y:number,w:number}[]=[]
    if(!pin.hidden && onCabinet && deck)placed.push({x:deck.x+45,y:deck.y+34,w:24})
    const touchHint=hover===null&&this.touchHints.matches
    let emptyShown=false
    const anchors=Array.from(this.root.querySelectorAll<HTMLButtonElement>('.tv-owner,.tv-bookshelf,.tv-pin'))
    if(hover!==null)anchors.sort((a,b)=>Number(Number(b.dataset.slot)===hover)-Number(Number(a.dataset.slot)===hover))
    for (const button of anchors) {
      const isHost=button.dataset.tavern==='workshop'
      const isShelf=button.dataset.tavern==='bookshelf'
      const isEmpty=button.dataset.tavern?.startsWith('empty:')
      const prompt=Number(button.dataset.slot)===hover
      if (!prompt && (placed.length>=6 || (isEmpty&&(!touchHint||emptyShown)))) {
        if (!button.hidden) button.hidden=true
        continue
      }
      const p=getAnchor(isHost?'host':isShelf?'bookshelf':Number(button.dataset.slot))
      const w=isEmpty?38:isShelf?66:button.classList.contains('tv-pin')?88:116
      const y=(p?.y??0)-(isEmpty?12:isShelf?27:45)
      const inFront=player?.visible&&p&&Math.abs(p.x-player.x)<w+20&&y>=player.y-34&&y<=(player.feet??player.y)+40
      const show=!!p?.visible && !inFront &&
        p.x>left+w && p.x<innerWidth-w-8 && y>58 && y<innerHeight-112 &&
        !placed.some(prev=>Math.abs(prev.x-p.x)<prev.w+w && Math.abs(prev.y-y)<62)
      if (!show || !p) {
        if (!isHost && !button.hidden) button.hidden=true
        if (isHost) {
          if(button.style.left){button.style.left='';button.style.top='';button.classList.remove('tv-anchored')}
          // The boss button docks at the right when the counter is out of
          // view. Reserve its space before placing any of the table pins.
          placed.push({x:innerWidth*.98-89,y:Math.max(innerHeight*.12,82)+20,w:94})
        }
        continue
      }
      if (isEmpty) emptyShown=true
      if (button.hidden) button.hidden=false
      if (!button.style.left) button.classList.add('tv-anchored')
      const xPos=Math.round(p.x)+'px', yPos=Math.round(y)+'px'
      if (button.style.left!==xPos) button.style.left=xPos
      if (button.style.top!==yPos) button.style.top=yPos
      placed.push({x:p.x,y,w})
    }
  }

  selectTable(index:number):void {
    if (!this.controller || this.busy || this.joining || this.modalOpen || this.ctx.state.busy) return
    if (!Number.isInteger(index) || index<0 || index>=tableCount) return
    const state = this.mp?.getState()
    const table=this.mp?.tavern?.snapshot().state?.tables.find(t=>t.slot===index)
    if(table){
      this.ctx.services.playSound('popup')
      this.inspect(table)
      return
    }
    if (state?.room?.mapBased) { this.navigate('versus','room');return }
    if (state?.room) {
      this.callbacks.onTableFocus?.(this.visit.table)
      this.show('room')
      return
    }
    if (state?.matchmaking.ticket || state?.matchmaking.proposal) { this.quick?.open(); return }
    const code=this.tableRooms.get(index)
    if (code) { this.openPublicRoom(code); return }
    if(code==='')return
    this.startSetup(index)
  }

  private startSetup(index:number,workshop=false) {
    const ctx=this.ctx
    this.clearInspection()
    if (!workshop && ctx.state.selectedMap==='local' && ctx.state.localMap?.region.crosscraft?.mode==='ugc_scripted') {
      ctx.patchState({selectedMap:'ashes'})
    }
    this.visit.table=Math.max(0,index)
    this.callbacks.onTableFocus?.(index<0?null:index)
    prepareDesk(ctx,index,this.visit.avatar||defaultAvatar.id)
    this.navigate('versus','solo')
  }

  openPublicRoom(code:string,team?:number):void {
    if(!this.controller||this.busy||this.joining||this.modalOpen)return
    const state=this.mp?.getState()
    if(state?.room || state?.matchmaking.ticket || state?.matchmaking.proposal){
      state.room?this.show('room'):this.quick?.open()
      return
    }
    const slot=[...this.tableRooms].find(([,room])=>code===room)
    if(slot){
      this.visit.table=slot[0]
      this.callbacks.onTableFocus?.(slot[0])
    }
    this.selectedCode=code
    this.selectedTeam=team
    this.show('join')
  }

  openCampaign():void {
    if (!this.controller || this.busy || this.joining || this.ctx.state.busy || this.modalOpen) return
    const state=this.mp?.getState()
    if (state?.room || state?.matchmaking.ticket || state?.matchmaking.proposal) {
      state?.room?this.show('room'):this.quick?.open()
      return
    }
    this.navigate('campaign')
  }

  openWorkshop():void {
    if (!this.controller || this.busy || this.joining || this.ctx.state.busy || this.modalOpen) return
    const state=this.mp?.getState()
    if (state?.room || state?.matchmaking.ticket || state?.matchmaking.proposal) {
      state.room?this.show('room'):this.quick?.open()
      return
    }
    this.show('workshop')
    if (!this.ctx.state.localMap) {
      const first=getBuiltinScriptedUgcMaps()[0]
      if (first) void this.selectBuiltinUgc(first.id,false)
    }
  }

  private renderPanel(state:MultiplayerStateSnapshot|undefined, rooms:RoomSummary[]) {
    const seat = this.visit
    let title='', content='', primary='', cancel='返回酒馆'
    if (this.panel==='jukebox' && this.ctx.services.jukebox) {
      const music=this.ctx.services.jukebox
      const html=recordPanel(music)
      if (html!==this.lastPanelHtml){
        this.dialog.innerHTML=html
        this.lastPanelHtml=html
      }
      syncRecordPanel(this.dialog,music,this.ctx.services.isMuted())
      return
    }
    if (this.panel==='avatar') {
      title='选择酒馆形象'
      const old=!avatars.some(a=>a.id===seat.avatar)&&storedAppearance(seat.avatar)
      content=`<p>形象只在酒馆里使用。出战阵营在整备时选择。</p>
        <div class="tv-avatars keeper-cards">${avatars.map(a=>`<button data-tavern="choose:${a.id}" aria-pressed="${seat.avatar===a.id}">${avatarCard(a)}</button>`).join('')}</div>
        ${old?'<p>你现在用的是'+old.title+'。换成新形象后，暂时无法换回。</p>':''}`
      if (!seat.avatar) cancel='使用默认形象 · '+defaultAvatar.title
      if(this.readyForWelcome&&!state?.room&&!state?.matchmaking.ticket&&!state?.matchmaking.proposal)
        primary=action('welcome','重听酒馆介绍')
    } else if (this.panel==='room' && state?.room) {
      const room=state.room
      title='原桌 · '+esc(room.name)
      const humans=room.seats.filter(s=>s.role==='human')
      content=`<p>#${esc(room.code)}　·　${esc(room.map.title)}　·　${room.seats.length} 席</p>
        <div class="tv-players">${humans.map(player=>`<span>${esc(player.name)}<small>${!player.connected?'断线':player.isHost?'房主':player.ready?'已准备':'未准备'}</small></span>`).join('')}</div>
        <p>${state.status==='connected'?'返回酒馆仍保留席位。离桌后释放席位。':'正在恢复联机。重连成功后可返回原房间。'}</p>`
      primary=action('leave','离桌',false,state.status!=='connected')+action('network','回原房间',true)
    } else if (this.panel==='join') {
      const room=rooms.find(r=>r.code===this.selectedCode)
      title=this.tableRooms.get(seat.table)===this.selectedCode?'加入 '+tableLabel(seat.table):'加入公开桌'
      content=room?`<p>${esc(room.name)}　·　房主 ${esc(room.hostName)}　·　#${esc(room.code)}</p>
        <div class="tv-info">经典对战　${capacityLabel(room)}　·　${esc(room.mapTitle)}　·　${room.humanCount}/${room.maxHumans}</div>
        ${room.hasPassword?'<label>房间密码 <input type="password" autocomplete="off" maxlength="48"></label>':''}`:
        '<p>该桌已满、已开战或暂时无法连接。请重新选桌。</p>'
      const target=this.selectedTeam===undefined?undefined:this.watching?.lineup?.find(s=>s.team===this.selectedTeam)
      if(this.selectedTeam!==undefined){
        content+=target?.joinable?`<p>入座${target.side?'橙方':'蓝方'} · ${target.slotIndex} 号席，真人到齐后自动开战。</p>`:'<p>该席位已不可用，请重新选择。</p>'
      }
      primary=action('confirm-join',this.joining?'正在申请…':'加入对战',true,!room||this.joining||(this.selectedTeam!==undefined&&!target?.joinable))
    } else if (this.panel==='workshop') {
      const builtins=getBuiltinScriptedUgcMaps()
      const map=this.ctx.state.localMap
      const scripted=map?.region.crosscraft?.mode==='ugc_scripted'
      const activeId=map?.catalogId ?? ''
      title=keeperTitle+' · 创作工坊'
      const ugcSubtitle=(b:typeof builtins[number])=>b.id==='wc3_ugc_zhensan_39d'
        ? `5v5 蜀魏三路推塔 · ${b.vents} 武将 · 树木 ${b.minerals}`
        : b.id==='wc3_ugc_jiange_25'
          ? `蜀汉剑阁协同防守 · ${b.vents} 武将 · 守护孔明`
          : b.id==='wc3_ugc_blizzard_td'
            ? `6 人迷宫筑塔防守 · ${b.vents} 种箭塔科技 · 50 波越狱怪物`
            : `${esc(b.era)} · ${b.starts} 人战局 · ${b.vents} 单位`
      const builtinHtml=builtins.length
        ? `<h3>随端内置经典作品（直接入版本 · 即点即玩）</h3>
          <div class="tv-list">${builtins.map(b=>`<button type="button" data-tavern="ugc-pick:${esc(b.id)}" ${this.busy?'disabled':''}><b>${esc(b.title)}</b><span>${ugcSubtitle(b)}</span><em>${activeId===b.id?'✓ 当前已选':'随端内置'}</em></button>`).join('')}</div>`
        : ''
      content=`<p>直接选用版本内置的经典 UGC 作品开战，或从本机导入自定义地图。</p>
        ${builtinHtml}
        <h3>当前备战作品</h3>
        <div class="tv-info">${map?'<b>'+esc(map.name)+'</b><small>'+esc(map.summary)+'</small>':(this.busy?'<b>正在装载内置 UGC 作品…</b>':'尚未选择地图')}${action('browse',this.busy?'正在读取…':'导入本机地图（可选）',false,this.busy)}</div>
        <small>内置 UGC 作品随版本直接集成；亦支持额外导入 SCM、SCX、${wcMaps?'W3M、W3X、':''}项目 JSON。</small>`
      if (map) {
        if (scripted) {
          primary=action('map','进入备战',false,this.busy)+action('ugc-play','直接开战',true,this.busy)
        } else {
          primary=action('map','进入备战',true,this.busy)
        }
      }
    }
    const html=`<h2 id="tv-heading">${title}</h2>${content}<p role="alert" class="tv-error">${esc(this.error)}</p>
      <div class="tv-actions">${action('close',cancel,false,this.busy||this.joining)}${primary}</div>`
    // Ping and lobby traffic must not clear a password field or reset focus.
    if (html===this.lastPanelHtml) return
    const active = this.dialog.querySelector<HTMLButtonElement>('button:focus')?.dataset.tavern
    this.dialog.innerHTML = html
    this.lastPanelHtml=html
    if (active) Array.from(this.dialog.querySelectorAll('button')).find(b=>b.dataset.tavern===active)?.focus({preventScroll:true})
  }

  private availableTable() {
    const current=currentDesk(this.ctx.services)
    if (current && current.slot>=0) return current.slot
    for(let i=0;i<tableCount;i++) {
      const slot=(this.visit.table+i)%tableCount
      if(!this.tableRooms.has(slot))return slot
    }
    return -1
  }

  private click(e:MouseEvent) {
    const btn=(e.target as Element).closest<HTMLButtonElement>('button:not(:disabled)')
    if (!btn || this.busy || this.joining || this.ctx.state.busy || btn.dataset.uiCmd) return
    const state=this.mp?.getState()
    const [cmd,arg]=(btn.dataset.tavern??'').split(':')
    const occupied=state?.room || state?.matchmaking.ticket || state?.matchmaking.proposal
    const networkLaunch=state?.room?'room':occupied?'match':undefined
    if (btn.dataset.uiNav==='versus' && (!occupied || state?.room?.mapBased)) {
      e.stopPropagation()
      if(state?.room) this.navigate('versus','room')
      else this.startSetup(this.availableTable())
      return
    }
    if (btn.dataset.uiNav || btn.dataset.action) {
      if (occupied && btn.dataset.uiNav!=='multiplayer') {
        e.stopPropagation()
        state?.room?this.show('room'):this.quick?.open()
        return
      }
      this.ctx.patchState({tavernLaunch:networkLaunch})
      return // handled by the main menu host or the UI manager
    }
    if (!cmd) return
    e.stopPropagation()
    if (cmd==='bookshelf') { this.openCampaign(); return }
    switch (cmd) {
      case 'jukebox': this.openJukebox(); return
      case 'sleeve': this.ctx.services.playSound('click'); showSleeve(this.dialog,arg); return
      case 'record':
      case 'skip':
      case 'record-mute':
      case 'pause': {
        const music=this.ctx.services.jukebox
        if (!music?.records.length || this.panel!=='jukebox') return
        this.ctx.services.playSound(cmd==='record'||cmd==='skip'?'tab':'click')
        if (cmd==='record-mute') music.setRecordMuted(!music.recordMuted)
        else if (cmd==='pause') music.pauseRecord()
        else if (cmd==='record') music.selectRecord(arg)
        else {
          const list=music.records
          const at=list.findIndex(r=>r.id===music.recordId)
          music.selectRecord(list[(at+(arg==='prev'?-1:1)+list.length)%list.length].id)
        }
        syncRecordPanel(this.dialog,music,this.ctx.services.isMuted())
        return
      }
      case 'fold': {
        this.toggleMenu()
        return
      }
      case 'avatar': this.show('avatar'); return
      case 'welcome': this.closePanel(); this.meetKeeper(); return
      case 'choose': this.setAvatar(arg); this.closePanel(true); return
      case 'close': this.closePanel(); return
      case 'aisle': this.leaveTableView();return
      case 'resume': this.startSetup(this.availableTable(),true);return
      case 'sit':
        if (state?.room?.mapBased) this.navigate('versus','room')
        else if (occupied) this.selectTable(this.visit.table)
        else this.startSetup(this.availableTable())
        return
      case 'inspect':
      case 'empty': this.selectTable(Number(arg)); return
      case 'confirm-join': this.join(state); return
      case 'leave':
        if (state?.room && state.status==='connected') {
          this.visit.roomCode=undefined
          releaseDesk(this.ctx.services)
          this.mp?.leaveRoom()
          this.closePanel()
        }
        return
      case 'network': this.navigate('multiplayer',networkLaunch); return
      case 'quick':
        if (state?.room) this.show('room')
        else {this.setFolded(true);this.quick?.open()}
        return
      case 'ugc':
      case 'workshop': this.openWorkshop(); return
      case 'ugc-pick':
        if (arg) {
          this.ctx.services.playSound('click')
          void this.selectBuiltinUgc(arg,false)
        }
        return
      case 'ugc-play': void this.launchSelectedUgc(); return
      case 'browse': this.ctx.services.playSound('popup'); this.root.querySelector<HTMLInputElement>('[type=file]')?.click(); return
      case 'map':
        if (this.ctx.state.localMap) {
          this.ctx.patchState({selectedMap:'local'})
          this.startSetup(this.availableTable(),true)
        }
        return
    }
  }

  private navigate(page:'multiplayer'|'versus'|'campaign', launch?:Launch) {
    this.ctx.services.playSound('nav')
    const ctx=this.ctx
    if(page==='multiplayer' && this.mp?.getState().room?.mapBased)page='versus'
    if(page==='versus' && launch==='room'){
      prepareDesk(ctx)
    }
    // A native workshop/join dialog would otherwise stay above both doors.
    if(page==='versus' && this.panel)this.dismissPanel()
    ctx.patchState({tavernLaunch:launch})
    void ctx.navigate(page)
  }

  private resetJoin() {
    window.clearTimeout(this.joinTimer)
    this.joining=false
  }
  private join(state?:MultiplayerStateSnapshot) {
    const room=state?.rooms.find(r=>r.code===this.selectedCode)
    if (!room || !canJoin(room) || state?.status!=='connected' || state.room || !this.mp) return
    if (this.selectedTeam!==undefined && (this.watching?.code!==room.code ||
      !this.watching.lineup?.some(s=>s.team===this.selectedTeam&&s.joinable)))return
    const password=this.dialog.querySelector<HTMLInputElement>('input[type=password]')?.value
    this.error=''
    this.ctx.services.playSound('click')
    this.joining=true
    this.joinTimer=window.setTimeout(()=>{
      this.joining=false
      this.ctx.services.playSound('error')
      this.error='未收到入房确认。请查看房间列表。'
      this.update()
    },10000)
    this.mp.joinRoom(room.code,this.ctx.state.playerRace,this.ctx.state.rosterMode,password,undefined,room.mapBased?this.selectedTeam:undefined)
    this.update()
  }
  private async selectBuiltinUgc(id:string, autoLaunch:boolean) {
    if (this.busy || this.ctx.state.busy) return
    const entry=getCatalogMapById(id)
    if (!entry) return
    const ctx=this.ctx
    this.busy=true
    this.error=''
    this.update()
    try {
      const localMap=await applyClassicCatalogMap(ctx.services,entry)
      if (!this.controller) return
      ctx.patchState({localMap,selectedMap:'local',lobbyNotice:localMap.summary,lobbyError:false})
      if (autoLaunch) {
        this.busy=false
        await this.launchSelectedUgc()
        return
      }
    } catch(error) {
      if(this.controller)ctx.services.playSound('error')
      this.error=error instanceof Error ? error.message : String(error)
    } finally {
      this.busy=false
      this.update()
    }
  }
  private async launchSelectedUgc() {
    if (this.busy || this.ctx.state.busy) return
    const ctx=this.ctx
    const map=ctx.state.localMap
    if (!map) return
    this.busy=true
    this.error=''
    this.update()
    try {
      ctx.patchState({selectedMap:'local',lobbyError:false})
      ctx.services.playSound('play')
      this.closePanel()
      await ctx.services.launchMatch({
        map:'local',
        scenario:'sc2',
        rosterMode:ctx.state.rosterMode,
        playerRace:ctx.state.playerRace,
        aiRace:ctx.state.aiRace==='random'?'zerg':ctx.state.aiRace,
        skinMode:ctx.state.skinMode,
        voiceLang:ctx.state.voiceLang,
        hotkeyPreset:ctx.state.hotkeyPreset,
        mapName:map.name,
      })
    } catch(error) {
      if(this.controller)ctx.services.playSound('error')
      this.error=error instanceof Error ? error.message : String(error)
    } finally {
      this.busy=false
      this.update()
    }
  }
  private async importMap(file:File) {
    if (this.busy || this.ctx.state.busy) return
    const ctx=this.ctx
    this.busy=true
    this.error=''
    this.update()
    try {
      const localMap=await ctx.services.loadLocalMap(file)
      if (!this.controller) return
      ctx.patchState({localMap,selectedMap:'local',lobbyNotice:localMap.summary,lobbyError:false})
    } catch(error) {
      if(this.controller)ctx.services.playSound('error')
      this.error=error instanceof Error ? error.message : String(error)
    } finally {
      this.busy=false
      this.update()
    }
  }
}
