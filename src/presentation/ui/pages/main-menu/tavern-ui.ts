import type {MultiplayerStateSnapshot, RoomSummary} from '../../../../application/contracts.ts'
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
const canJoin = (r:RoomSummary) => r.status === 'lobby' && r.humanCount < r.maxHumans
const action = (id:string, label:string, primary=false, disabled=false) =>
  `<button type="button" class="v19-btn${primary?' amber':''}" data-tavern="${id}" ${disabled?'disabled':''}>${label}</button>`
const shortcuts = [
  ['data-ui-nav="versus"', '单机对战','选地图，与电脑对战','amber',v19MenuArt.menuCardVersus],
  ['data-ui-nav="multiplayer"', '联机对战','自动匹配 · 房间列表 · 房号','net',victory],
  ['data-action="start"', '快速训练','直接进入训练场','steel',v19MenuArt.menuCardQuick],
  ['data-ui-nav="campaign"', '剧情战役','选择章节与任务','bronze',v19MenuArt.menuCardCampaign],
  ['data-action="frontier"', '边境防线','剧情 · 无尽 · 读取存档','crt',v19MenuArt.menuCardManual],
  ['data-tavern="ugc"', 'UGC 地图','真·三国无双 · 创作工坊','net',mapArt],
]

type Launch = 'room' | 'solo' | 'match'
type Mode = 'classic' | 'story' | 'ugc'
type Panel = 'jukebox' | 'avatar' | 'table' | 'join' | 'workshop' | 'room' | 'queue'
type Visit = {
  named: boolean
  avatar: string
  table: number
  launch: Launch
  mode: Mode
  back?: 'table' | 'workshop'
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
  const visit: Visit = {named,avatar:storedAppearance(saved)?.id ?? '', table:0, launch:'solo', mode:'classic'}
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
  private seatedCode = ''
  private focusedSeat = -1
  private joining = false
  private joinTimer = 0
  private busy = false
  private error = ''
  private lastPanelHtml = ''
  private workshopFromTable = false
  private returnedFromSetup = false
  private readonly touchHints = matchMedia('(hover: none)')
  private readonly tableRooms = new Map<number,string>()

  constructor(private readonly container: HTMLElement, private readonly callbacks: {
    context: () => UIPageContext
    onTableFocus?: (index:number|null) => void
    onAvatarChange?: (avatar:string) => void
    onKeeper: (cue:KeeperCue|null) => void
  }) {
    this.visit = visitFor(callbacks.context().services)
  }
  private get ctx() { return this.callbacks.context() }
  private get mp() { return this.ctx.services.multiplayer }
  get modalOpen() { return this.dialog.open || !!this.welcome?.open }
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
    service.send({action:'enter',name:mp.getState().playerName,avatar:this.visit.avatar||defaultAvatar.id})
  }
  private meetKeeper(){
    const state=this.mp?.getState()
    if(!this.readyForWelcome||this.modalOpen||this.visit.back||state?.room||state?.inMatch||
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
    },()=>this.ctx.services.playSound('click'),suggested,!this.visit.named&&hasMetKeeper())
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
  toggleMenu():void { this.setFolded(!this.root.classList.contains('tv-folded')) }

  /** Render the actual controls in the space opening up on the left.
   * Inputs, room subscriptions and dialogs wait for the final camera pose. */
  prepareDock():void {
    if (this.root.parentNode === this.container) return
    this.markup.clear()
    this.root.inert = true
    this.root.className = 'tavern-ui tv-folded'
    this.root.innerHTML = `
      <div class="tv-dock">
        <header class="tv-head"><img src="${v19MenuArt.starcraftLogo}" alt="Craft Chronicles" draggable="false"><button type="button" data-tavern="fold" class="v19-btn" aria-expanded="false" title="收展菜单 (H)">展开菜单 ›</button></header>
        <aside class="home-command-mount v19-boiler-box" aria-label="酒馆指令台">
          <div class="tv-shortcuts">
            <div class="v19-hazard-collar">${action('sit','<b>落座</b><small>找桌 · 开桌</small>',true)}</div>
            <div class="v19-hazard-collar">${action('quick','<b>快速开局</b><small>星际规则 · 匹配</small>',true)}</div>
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
    this.unsubscribe = this.mp?.subscribe(()=>this.update())
    const state = this.mp?.getState()
    if (state?.status==='connected' && state.transport==='server') this.mp?.refreshRooms()
    this.callbacks.onAvatarChange?.(this.visit.avatar || defaultAvatar.id)
    const back = this.visit.back
    this.returnedFromSetup=!!back
    if (back && !state?.room) this.callbacks.onTableFocus?.(this.visit.table)
    this.visit.back = undefined
    if (state?.room && this.visit.named && state.transport==='server' && !state.room.isPrivate) {
      this.seatedCode=state.room.code
      this.update()
    }
    else if (state?.room) {
      this.show('room')
      this.callbacks.onTableFocus?.(this.visit.table)
    }
    else if (state?.matchmaking.ticket || state?.matchmaking.proposal) this.show('queue')
    else if (back) {
      this.workshopFromTable = back==='workshop'
      this.show(back)
    } else {
      this.update()
    }
  }

  dispose():void {
    this.detachTavern?.()
    this.detachTavern=undefined
    if(this.entered)this.mp?.tavern?.send({action:'leave'})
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

  private show(panel:Panel) {
    this.error = ''
    this.panel = panel
    this.update()
    if (!this.modalOpen) this.dialog.showModal()
  }
  closePanel():void {
    if (!this.panel || this.busy || this.joining) return
    if (this.panel==='avatar' && !this.visit.avatar) this.setAvatar(defaultAvatar.id)
    if (this.panel==='workshop' && this.workshopFromTable) {
      this.show('table')
      return
    }
    const keepCamera=this.panel==='jukebox'||!!this.seatedCode
    this.panel = undefined
    if(!keepCamera)this.callbacks.onTableFocus?.(null)
    this.dialog.close()
    this.dialog.replaceChildren()
    this.lastPanelHtml = ''
    this.update()
    if(!this.visit.named)this.meetKeeper()
  }

  leaveTableView(){
    this.seatedCode=''
    this.focusedSeat=-1
    this.callbacks.onTableFocus?.(null)
    this.update()
  }

  // Camera focus alone may just be a join/password preview. Only the
  // local seated flow or an admitted room may turn on our own projector.
  localDisplay(slot:number|null) {
    if(slot===null || slot>=tableCount || this.visit.table!==slot)return null
    if(this.panel==='room'||this.seatedCode){
      const room=this.mp?.getState().room
      if(!room)return null
      const region=room.map.mapId==='local'&&room.map.title===this.ctx.state.localMap?.name
        ?this.ctx.state.localMap?.region:undefined
      return {mapId:room.map.mapId,status:room.status,region}
    }
    if(this.panel!=='table' && !(this.panel==='workshop'&&this.workshopFromTable))return null
    const {selectedMap,localMap}=this.ctx.state
    const mapId=this.visit.mode==='ugc'&&localMap ? 'local' as const :
      this.returnedFromSetup&&this.visit.mode==='classic'?selectedMap:undefined
    return {mapId,region:mapId==='local'?localMap?.region:undefined}
  }

  emptySlot(slot:number|null){
    if(slot===null||slot<0||slot>=tableCount||this.tableRooms.has(slot))return null
    const state=this.mp?.getState()
    return state?.room||state?.matchmaking.ticket||state?.matchmaking.proposal?null:slot
  }

  // Everyone on the same line sees the same physical slots. A room
  // outside this line can still be found on the global notice board.
  private syncTables(state?:MultiplayerStateSnapshot) {
    const rooms = state?.transport==='server' && state.status==='connected'
      ? state.rooms.filter(r=>!r.isPrivate && canJoin(r)) : []
    const live=this.mp?.tavern?.snapshot().state
    if(live){
      this.tableRooms.clear()
      for(const table of live.tables){
        this.tableRooms.set(table.slot,table.code)
        if(state?.room?.code===table.code && this.visit.table!==table.slot){
          this.visit.table=table.slot
          if(this.panel==='room')this.callbacks.onTableFocus?.(table.slot)
        }
      }
      return rooms
    }
    const known = new Set(rooms.map(r=>r.code))
    for (const [index,code] of this.tableRooms) {
      if (!known.has(code) || (this.panel==='table' && index===this.visit.table)) this.tableRooms.delete(index)
    }
    const assigned = new Set(this.tableRooms.values())
    for (const room of rooms) {
      if (this.tableRooms.size >= tableCount-1) break
      if (assigned.has(room.code)) continue
      for (let i=0; i<tableCount; i++) {
        if (this.tableRooms.has(i) || (this.panel==='table' && i===this.visit.table)) continue
        this.tableRooms.set(i,room.code)
        break
      }
    }
    return rooms
  }

  update():void {
    if (!this.controller) return
    const state = this.mp?.getState()
    const online = state?.status==='connected' && state.transport==='server'
    const room = state?.room
    const queue = state?.matchmaking
    if(this.welcome&&(room||state?.inMatch||queue?.ticket||queue?.proposal)){
      this.endWelcome()
      if(!state?.inMatch){
        this.panel=room?'room':'queue'
        if(!this.dialog.open)this.dialog.showModal()
      }
    }
    const rooms = this.syncTables(state)
    if (this.joining && (room || state?.error || !online)) {
      this.resetJoin()
      if (room?.code === this.selectedCode) {
        this.visit.roomCode = room.code
        if (!this.mp?.tavern?.snapshot().state || room.isPrivate){
          this.navigate('multiplayer','room')
          return
        }
        // Keep the shared table visible, including remote seats. The
        // player can open the original preparation page from the dock.
        this.seatedCode=room.code
        this.panel=undefined
        this.dialog.close()
        this.dialog.replaceChildren()
        this.lastPanelHtml=''
      } else this.error = state?.error || '未能入座，请检查连接和剩余席位。'
    }
    if(this.seatedCode){
      if(!room||room.code!==this.seatedCode||room.isPrivate)this.seatedCode=''
      const table=this.mp?.tavern?.snapshot().state?.tables.find(t=>t.code===this.seatedCode)
      const slot=table?.slot??-1
      if(slot!==this.focusedSeat){
        this.focusedSeat=slot
        this.callbacks.onTableFocus?.(slot===-1?null:slot)
      }
    }
    if (room && room.code!==this.visit.roomCode) {
      const slot = [...this.tableRooms].find(([,code])=>code===room.code)
      if (slot) this.visit.table = slot[0]
      this.visit.roomCode = room.code
    }
    if (room && this.panel && this.panel!=='avatar' && this.panel!=='jukebox') this.panel='room'
    if (!room && this.panel==='room') this.panel='table'
    if (!room && (queue?.ticket || queue?.proposal) && this.panel && this.panel!=='avatar' && this.panel!=='jukebox') this.panel='queue'
    if (this.panel==='queue' && !queue?.ticket && !queue?.proposal) this.panel='table'
    this.updateAvatar()
    const nearby=rooms.find(r=>Array.from(this.tableRooms.values()).includes(r.code))
    const dock = room && this.seatedCode
      ? action('aisle','返回全景')+action('network',`进入整备 · #${esc(room.code)}`,true)
      : room ? action('sit',`回原房间 · #${esc(room.code)}`,true)
      : queue?.ticket || queue?.proposal ? action('network',queue.proposal?'确认匹配':'查看匹配',true)
      : nearby ? action('seat:'+esc(nearby.code),`经典对战　${nearby.teamSize}v${nearby.teamSize}　${nearby.humanCount}/${nearby.maxHumans}　＋`,true)
      : online && this.tableRooms.size>=tableCount ? action('network','查找房间',true)
      : action('sit',online?'空桌 · 落座':'本机桌 · 自己玩',true)
    this.fill('.tv-tables',(!room&&!queue?.ticket&&!queue?.proposal?action('quick','快速开局'):'')+dock)
    const pins = [...this.tableRooms].slice(0,4).map(([slot,code])=>{
      const r=rooms.find(entry=>entry.code===code)
      if(!r)return ''
      return `<button class="tv-pin" data-slot="${slot}" data-tavern="seat:${esc(code)}" hidden>经典对战 · ${r.teamSize}v${r.teamSize}　<b>${r.humanCount}/${r.maxHumans} ＋</b></button>`
    })
    for (let i=0; i<tableCount; i++) {
      if (!this.tableRooms.has(i)) pins.push(`<button class="tv-pin" data-slot="${i}" data-tavern="empty:${i}" hidden>落座</button>`)
    }
    this.fill('.tv-pins',room||queue?.ticket||queue?.proposal?'':pins.join(''))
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
    for (const button of Array.from(this.root.querySelectorAll<HTMLButtonElement>('.tv-owner,.tv-bookshelf,.tv-pin'))) {
      const isHost=button.dataset.tavern==='workshop'
      const isShelf=button.dataset.tavern==='bookshelf'
      const isEmpty=button.dataset.tavern?.startsWith('empty:')
      const prompt=isEmpty && Number(button.dataset.slot)===hover
      if (!prompt && (placed.length>=6 || (isEmpty&&(!touchHint||emptyShown)))) {
        if (!button.hidden) button.hidden=true
        continue
      }
      const p=getAnchor(isHost?'host':isShelf?'bookshelf':Number(button.dataset.slot))
      const w=isEmpty?38:isShelf?66:116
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
    if (!this.controller || this.busy || this.joining || !Number.isInteger(index) || index<0 || index>=tableCount) return
    const state = this.mp?.getState()
    if (state?.room) {
      this.callbacks.onTableFocus?.(this.visit.table)
      this.show('room')
      return
    }
    if (state?.matchmaking.ticket || state?.matchmaking.proposal) { this.show('queue'); return }
    this.returnedFromSetup=false
    this.visit.table=index
    this.callbacks.onTableFocus?.(index)
    this.selectedCode=this.tableRooms.get(index) ?? ''
    this.show(this.selectedCode?'join':'table')
  }

  openPublicRoom(code:string):void {
    if(!this.controller||this.busy||this.joining||this.modalOpen)return
    const state=this.mp?.getState()
    if(state?.room || state?.matchmaking.ticket || state?.matchmaking.proposal){
      this.show(state.room?'room':'queue')
      return
    }
    const slot=[...this.tableRooms].find(([,room])=>code===room)
    if(slot){
      this.visit.table=slot[0]
      this.callbacks.onTableFocus?.(slot[0])
    }
    this.selectedCode=code
    this.show('join')
  }

  openCampaign():void {
    if (!this.controller || this.busy || this.joining || this.ctx.state.busy || this.modalOpen) return
    const state=this.mp?.getState()
    if (state?.room || state?.matchmaking.ticket || state?.matchmaking.proposal) {
      this.show(state?.room?'room':'queue')
      return
    }
    this.ctx.services.playSound('nav')
    this.navigate('campaign')
  }

  openWorkshop():void {
    if (!this.controller || this.busy || this.joining) return
    this.workshopFromTable=false
    this.show('workshop')
    if (!this.ctx.state.localMap) {
      const first=getBuiltinScriptedUgcMaps()[0]
      if (first) void this.selectBuiltinUgc(first.id,false)
    }
  }

  private renderPanel(state:MultiplayerStateSnapshot|undefined, rooms:RoomSummary[]) {
    const seat = this.visit
    const online = state?.status==='connected' && state.transport==='server'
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
      content=`<p>#${esc(room.code)}　·　${esc(room.map.title)}　·　${room.teamSize}v${room.teamSize}</p>
        <div class="tv-players">${humans.map(player=>`<span>${esc(player.name)}<small>${!player.connected?'断线':player.isHost?'房主':player.ready?'已准备':'未准备'}</small></span>`).join('')}</div>
        <p>${state.status==='connected'?'返回酒馆仍保留席位。离桌后释放席位。':'正在恢复联机。重连成功后可返回原房间。'}</p>`
      primary=action('leave','离桌',false,state.status!=='connected')+action('network','回原房间',true)
    } else if (this.panel==='queue') {
      title=state?.matchmaking.proposal?'已找到对局':'正在匹配'
      content='<p>到联机大厅确认对局或取消排队。</p>'
      primary=action('network','查看匹配',true)
    } else if (this.panel==='join') {
      const room=rooms.find(r=>r.code===this.selectedCode)
      title=this.tableRooms.get(seat.table)===this.selectedCode?'加入 '+tableLabel(seat.table):'加入公开桌'
      content=room?`<p>${esc(room.name)}　·　房主 ${esc(room.hostName)}　·　#${esc(room.code)}</p>
        <div class="tv-info">经典对战　${room.teamSize}v${room.teamSize}　·　${esc(room.mapTitle)}　·　${room.humanCount}/${room.maxHumans}</div>
        ${room.hasPassword?'<label>房间密码 <input type="password" autocomplete="off" maxlength="48"></label>':''}`:
        '<p>该桌已满、已开战或暂时无法连接。请重新选桌。</p>'
      primary=action('confirm-join',this.joining?'正在申请…':'加入空位',true,!room||this.joining)
    } else if (this.panel==='workshop') {
      const builtins=getBuiltinScriptedUgcMaps()
      const map=this.ctx.state.localMap
      const scripted=map?.region.crosscraft?.mode==='ugc_scripted'
      const canRoom=online && !scripted
      const activeId=map?.catalogId ?? ''
      title=this.workshopFromTable?'UGC 地图':keeperTitle+' · 创作工坊'
      const builtinHtml=builtins.length
        ? `<h3>随端内置经典作品（直接入版本 · 即点即玩）</h3>
          <div class="tv-list">${builtins.map(b=>`<button type="button" data-tavern="ugc-pick:${esc(b.id)}" ${this.busy?'disabled':''}><b>${esc(b.title)}</b><span>5v5 蜀魏三路推塔 · ${b.vents} 武将 · 树木 ${b.minerals}</span><em>${activeId===b.id?'✓ 当前已选':'随端内置'}</em></button>`).join('')}</div>`
        : ''
      content=`<p>直接选用版本内置的经典 UGC 作品开战，或从本机导入自定义地图。</p>
        ${builtinHtml}
        <h3>当前备战作品</h3>
        <div class="tv-info">${map?'<b>'+esc(map.name)+'</b><small>'+esc(map.summary)+'</small>':(this.busy?'<b>正在装载内置 UGC 作品…</b>':'尚未选择地图')}${action('browse',this.busy?'正在读取…':'导入本机地图（可选）',false,this.busy)}</div>
        <small>内置 UGC 作品随版本直接集成；亦支持额外导入 SCM、SCX、${wcMaps?'W3M、W3X、':''}项目 JSON。</small>`
      cancel=this.workshopFromTable?'返回桌边':'返回酒馆'
      if (map) {
        if (scripted) {
          primary=action('map:solo','单机整备',false,this.busy)+action('ugc-play','直接开战',true,this.busy)
        } else {
          primary=this.workshopFromTable
            ? action('map:'+(seat.launch==='room'&&canRoom?'room':'solo'),seat.launch==='room'&&canRoom?'开房整备':'单机整备',true,this.busy)
            : action('map:room','开房整备',false,this.busy||!canRoom)+action('map:solo','单机整备',true,this.busy)
        }
      }
    } else {
      title=(online?'':'本机桌 · ')+tableLabel(seat.table)
      const option=(key:string,text:string,active:boolean,disabled=false)=>
        `<button class="v19-btn${active?' amber':''}" data-tavern="${key}" aria-pressed="${active}" ${disabled?'disabled':''}>${text}</button>`
      const summary=seat.mode==='story'?'剧情战役仅限自己玩。'
        :seat.mode==='ugc'?'可直接选用随端内置的《真·三国无双 V3.9d》开战，或导入本机地图。'
        :seat.launch==='match'?'匹配采用星际规则。按人数排队，系统分队和选图。'
        :seat.launch==='room'?'房主选择规则和地图，其他玩家选择自己的阵营。'
        :'选择规则、阵营、地图和电脑对手。'
      content=`<h3>和谁玩</h3><div class="tv-options">
        ${option('launch:room','开房间',seat.launch==='room',!this.mp)}
        ${option('launch:solo','自己玩',seat.launch==='solo')}
        ${option('launch:match','匹配',seat.launch==='match',!this.mp)}
        </div><h3>玩什么</h3><div class="tv-options">
        ${option('mode:story','剧情战役',seat.mode==='story',seat.launch!=='solo')}
        ${option('mode:classic','经典对战',seat.mode==='classic')}
        ${option('mode:ugc','UGC 地图',seat.mode==='ugc',seat.launch==='match')}
        </div><p>${summary}</p>`
      if (this.mp) content+=`<div class="tv-public"><strong>${online?'公开桌':state?.status==='connecting'?'正在连接…':state?.status==='reconnecting'?'重连中 · 可单机游玩':'未连接 · 可单机游玩'}</strong>
        ${action('refresh',online?'刷新':'查看公开桌',false,!!state && !online && state.status!=='disconnected')}
        ${action('network','房间列表 / 房号')}</div>
        ${online?`<div class="tv-list">${rooms.map(r=>`<button data-tavern="seat:${esc(r.code)}"><b>${esc(r.name)}</b><span>${r.teamSize}v${r.teamSize} · ${esc(r.mapTitle)}</span><em>${r.humanCount}/${r.maxHumans}　${r.hasPassword?'需密码':'入座'}</em></button>`).join('')||'暂无可加入的公开桌'}</div>`:''}`
      const next=seat.mode==='story'?'选择战役':seat.mode==='ugc'?'选择 UGC 作品':seat.launch==='match'?'匹配整备':seat.launch==='room'?'开房整备':'单机整备'
      primary=action('next',next,true)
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

  private click(e:MouseEvent) {
    const btn=(e.target as Element).closest<HTMLButtonElement>('button:not(:disabled)')
    if (!btn || this.busy || this.joining || this.ctx.state.busy || btn.dataset.uiCmd) return
    const state=this.mp?.getState()
    const [cmd,arg]=(btn.dataset.tavern??'').split(':')
    const occupied=state?.room || state?.matchmaking.ticket || state?.matchmaking.proposal
    const networkLaunch=state?.room?'room':occupied?'match':undefined
    if (btn.dataset.uiNav || btn.dataset.action) {
      if (occupied && btn.dataset.uiNav!=='multiplayer') {
        e.stopPropagation()
        this.show(state?.room?'room':'queue')
        return
      }
      this.visit.back=undefined
      this.ctx.patchState({tavernLaunch:btn.dataset.uiNav==='versus'?'solo':networkLaunch})
      return // handled by the main menu host or the UI manager
    }
    if (!cmd) return
    e.stopPropagation()
    if (cmd==='bookshelf') { this.openCampaign(); return }
    this.ctx.services.playSound('click')
    switch (cmd) {
      case 'jukebox': this.openJukebox(); return
      case 'sleeve': showSleeve(this.dialog,arg); return
      case 'record':
      case 'skip':
      case 'record-mute':
      case 'pause': {
        const music=this.ctx.services.jukebox
        if (!music?.records.length || this.panel!=='jukebox') return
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
      case 'choose': this.setAvatar(arg); this.closePanel(); return
      case 'close': this.closePanel(); return
      case 'aisle': this.leaveTableView();return
      case 'sit': {
        if(state?.room || this.tableRooms.size>=tableCount){
          if(state?.room)this.selectTable(this.visit.table)
          else this.navigate('multiplayer')
          return
        }
        let index=this.visit.table
        while (this.tableRooms.has(index)) index=(index+1)%tableCount
        this.selectTable(index)
        return
      }
      case 'empty': this.selectTable(Number(arg)); return
      case 'seat': {
        if(this.panel==='table'){
          this.selectedCode=arg
          this.show('join')
        }else this.openPublicRoom(arg)
        return
      }
      case 'confirm-join': this.join(state); return
      case 'leave':
        if (state?.room && state.status==='connected') {
          this.visit.roomCode=undefined
          this.mp?.leaveRoom()
          this.closePanel()
        }
        return
      case 'refresh':
        if (state?.status==='connected') this.mp?.refreshRooms()
        else if (state?.status==='disconnected') this.mp?.connect()
        return
      case 'network': this.navigate('multiplayer',networkLaunch); return
      case 'quick':
        if (occupied) this.show(state?.room?'room':'queue')
        else this.navigate('versus','match')
        return
      case 'ugc':
      case 'workshop': this.openWorkshop(); return
      case 'ugc-pick': if (arg) void this.selectBuiltinUgc(arg,false); return
      case 'ugc-play': void this.launchSelectedUgc(); return
      case 'browse': this.root.querySelector<HTMLInputElement>('[type=file]')?.click(); return
      case 'map':
        if (this.ctx.state.localMap && (arg==='solo'||arg==='room')) {
          this.ctx.patchState({selectedMap:'local'})
          this.navigate('versus',arg)
        }
        return
      case 'launch':
        if (arg==='solo'||arg==='room'||arg==='match') this.visit.launch=arg
        if ((arg!=='solo' && this.visit.mode==='story') || (arg==='match' && this.visit.mode==='ugc')) this.visit.mode='classic'
        this.update()
        return
      case 'mode':
        if (arg==='classic'||arg==='story'||arg==='ugc') this.visit.mode=arg
        this.update()
        return
      case 'next':
        if (this.visit.mode==='story') this.navigate('campaign')
        else if (this.visit.mode==='classic') this.navigate('versus',this.visit.launch)
        else {
          this.workshopFromTable=true
          this.show('workshop')
          if (!this.ctx.state.localMap) {
            const first=getBuiltinScriptedUgcMaps()[0]
            if (first) void this.selectBuiltinUgc(first.id,false)
          }
        }
        return
    }
  }

  private navigate(page:'multiplayer'|'versus'|'campaign', launch?:Launch) {
    this.visit.back=this.panel==='table'?'table':this.panel==='workshop' && this.workshopFromTable?'workshop':undefined
    const ctx=this.ctx
    if(launch==='room' && (this.panel==='table'||this.workshopFromTable))
      this.mp?.tavern?.send({action:'prefer_table',slot:this.visit.table})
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
    const password=this.dialog.querySelector<HTMLInputElement>('input[type=password]')?.value
    this.error=''
    this.joining=true
    this.joinTimer=window.setTimeout(()=>{
      this.joining=false
      this.error='未收到入房确认。请查看房间列表。'
      this.update()
    },10000)
    this.mp.joinRoom(room.code,this.ctx.state.playerRace,this.ctx.state.rosterMode,password)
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
      this.error=error instanceof Error ? error.message : String(error)
    } finally {
      this.busy=false
      this.update()
    }
  }
}
