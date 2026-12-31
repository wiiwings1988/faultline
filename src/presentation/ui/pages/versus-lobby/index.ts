import type {RoomStateSnapshot,MultiplayerStateSnapshot} from '../../../../application/contracts.ts'
import type {MatchRules} from '../../../../domain/shared.ts'
import {updateDeskLineup} from '../../shared/preparation.ts'
import {resolveMapRef} from '../multiplayer/helpers.ts'
import {RuleSwitch} from './rule-switch.ts'
import {TableControls} from './table-controls.ts'
import {clearClassicMapPreviewCache,getCatalogMapById} from '../../../maps/map-library.ts'
import type {RaceId, UIPage, UIPageContext, UISharedState} from '../../types.ts'
import {VersusMapVaultController} from './map-browser.ts'
import {createMapConsole} from './map-console.mjs'
import {LobbySkin} from './foundry.mjs'
import {HangarView} from './hangar-view.ts'
import {Lineup,raceForLaunch,type Seat} from './lineup.ts'
import {SeatPanel} from './seats.ts'
import {addRoomTools,availableRaces,hasWcAssets,renderVersusLobbyView,syncControls} from './view.ts'

const aiCycleOrder: readonly (RaceId | 'random')[] = [...availableRaces, 'random']
type FullPage=HTMLElement & {webkitRequestFullscreen?:()=>Promise<void>}
type FullDocument=Document & {webkitFullscreenEnabled?:boolean,webkitFullscreenElement?:Element,webkitExitFullscreen?:()=>Promise<void>}

export class VersusLobbyPage implements UIPage {
  readonly id = 'versus' as const
  private readonly mapVault = new VersusMapVaultController()
  private readonly lineup = new Lineup()
  private lastMap=''
  private previousSnapshot?:RoomStateSnapshot
  private previousConnection=''
  private lastNetworkError=''
  private selectedRules?:MatchRules|'training'
  private rules?:RuleSwitch
  private table?:TableControls
  private lastCountdown=0
  private publicCountdown=false
  private waitingForMap=false
  private get room(){
    const room=this.ctx?.services.multiplayer?.getState().room
    return room?.mapBased?room:undefined
  }
  private get canChangeMap(){
    const state=this.ctx?.services.multiplayer?.getState()
    return !state?.room || !!state.room.mapBased && state.room.hostPlayerId===state.playerId &&
      state.status==='connected' && state.room.status==='lobby' && !state.room.countdownEndsAt
  }
  private root?: HTMLElement
  private ctx?: UIPageContext
  private maps?: ReturnType<typeof createMapConsole>
  private readonly skin = new LobbySkin()
  private seats?: SeatPanel
  private scene?: HangarView
  private fileInput?: HTMLInputElement
  private abort?: AbortController
  private casting:Promise<void>=Promise.resolve()
  private hintTimer=0

  mount(container:HTMLElement,ctx:UIPageContext) {
    this.unmount()
    this.ctx=ctx
    const controller=this.abort=new AbortController()
    const root=this.root=document.createElement('div')
    root.className='vs-room versus-lobby-stage-wrap'
    root.innerHTML=renderVersusLobbyView(ctx)
    addRoomTools(root)
    const vault=document.createElement('div')
    vault.className='versus-map-vault-host'
    vault.hidden=true
    const input=this.fileInput=document.createElement('input')
    input.type='file'
    input.accept=hasWcAssets?'.scm,.scx,.w3m,.w3x,.json,application/json':'.scm,.scx,.json,application/json'
    input.hidden=true
    root.append(input,vault)
    container.replaceChildren(root)
    this.mapVault.attach(vault,this.vaultContext(ctx),()=>input.click())
    this.casting=this.skin.mount(root).catch(error=>{
      if(this.root!==root)return
      console.error('对战面板材质载入失败',error)
      this.notice('对战面板加载失败，保留当前外壳。')
    })
    this.scene=new HangarView(root,controller.signal,ctx.services.playSound)
    this.maps=createMapConsole(root.querySelector('.vs-map')!,()=>this.openVault())
    const mp=ctx.services.multiplayer
    if(hasWcAssets)this.rules=new RuleSwitch(root,controller.signal,value=>{
      if(ctx.state.busy || !this.canChangeMap)return
      ctx.services.playSound('tab')
      if(this.room){
        if(value!=='training')mp?.updateRoom({rules:value})
      } else {
        this.selectedRules=value
        this.onStateChange(ctx)
      }
    },ctx.services.playSound)
    this.table=new TableControls(root,ctx,this.lineup,controller.signal,()=>this.preset(),(msg,err)=>this.notice(msg,err))
    this.seats=new SeatPanel(root,this.lineup,kind=>this.edited(kind),ctx.services.playSound,{
      invite:(side,team)=>this.table?.invite(side,team),
      updateSeat:patch=>mp?.updateSeat(patch),
    })
    if(mp){
      const off=mp.subscribe(st=>this.network(st))
      controller.signal.addEventListener('abort',off,{once:true})
      this.network(mp.getState())
    }
    this.bindEvents(root,controller.signal)
    this.onStateChange(ctx)
    this.resize()
  }

  async whenReady(){
    this.resize()
    this.tick(performance.now())
    await this.casting
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
  }

  async whenSceneReady(){await this.scene?.ready}

  private preset():MatchRules|undefined{
    // A room can outlive this page. Never launch with a stale local slider.
    const room=this.room
    if(room)return room.rules
    return !hasWcAssets || this.isScriptedUgc || this.selectedRules==='training' ? undefined : this.selectedRules
  }

  private network(st:MultiplayerStateSnapshot){
    const ctx=this.ctx
    if(!ctx || !this.root)return
    if(st.error && st.error!==this.lastNetworkError)this.notice(st.error,true)
    this.lastNetworkError=st.error
    const room=st.room
    if(room?.mapBased && room===this.previousSnapshot && st.status===this.previousConnection)return
    this.previousSnapshot=room??undefined
    this.previousConnection=st.status
    if(!room?.mapBased){
      if(this.lastMap){
        this.lastMap=''
        this.publicCountdown=false
        this.waitingForMap=false
        ctx.patchState({tavernLaunch:'solo'})
      }else if(this.lineup.self.name!==st.playerName){
        this.onStateChange(ctx)
        return
      }else this.updateLaunch()
      this.table?.sync(st,this.isScriptedUgc)
      return
    }
    const mine=room.seats.find(s=>s.role==='human' && s.playerId===st.playerId)
    const race=mine?.race && mine.race!=='random'?mine.race:ctx.state.playerRace
    const roster=mine?.rosterMode??ctx.state.rosterMode
    const sig=room.code+'@'+room.mapRevision
    const changed=sig!==this.lastMap
    this.lastMap=sig
    const patch:Partial<UISharedState>={}
    if(ctx.state.tavernLaunch!=='room')patch.tavernLaunch='room'
    if(race!==ctx.state.playerRace)patch.playerRace=race
    if(roster!==ctx.state.rosterMode || roster!==ctx.state.skinMode)patch.rosterMode=patch.skinMode=roster
    if(room.countdownEndsAt && !room.isPrivate && !this.publicCountdown){
      this.publicCountdown=true
      this.rules?.hide()
      if(this.table?.open)this.table.close()
    }
    if(!room.countdownEndsAt)this.publicCountdown=false
    if(changed){
      this.rules?.hide()
      if(this.mapVault.isOpen)this.mapVault.closeModal()
      this.waitingForMap=room.map.mapId==='local'
      if(!this.waitingForMap)patch.selectedMap=room.map.mapId
      else void this.syncRoomMap(sig,room)
    }
    if(!this.canChangeMap && this.mapVault.isOpen)this.mapVault.closeModal()
    if(Object.keys(patch).length)ctx.patchState(patch)
    else this.onStateChange(ctx)
  }

  private async syncRoomMap(sig:string,room:RoomStateSnapshot){
    const ctx=this.ctx!, signal=this.abort!.signal
    try{
      const loaded=await ctx.services.multiplayer?.applyRoomCustomLayout?.()
      if(signal.aborted || this.lastMap!==sig)return
      if(!loaded)throw Error('未收到地图布局，请等待房主同步。')
      this.waitingForMap=false
      ctx.patchState({selectedMap:'local',localMap:{...loaded,catalogId:room.map.catalogId},lobbyError:false})
    }catch(error){
      if(!signal.aborted && this.lastMap===sig)this.notice(error instanceof Error?error.message:String(error),true)
    }
  }

  private vaultContext(ctx:UIPageContext):UIPageContext {
    return {...ctx,patchState:patch=>this.selectMap(ctx,patch)}
  }
  private selectMap(ctx:UIPageContext,patch:Partial<UISharedState>){
    const room=this.room
    if(!this.ctx || !this.canChangeMap){
      if(this.ctx && ctx.state.busy)ctx.patchState({busy:false})
      return
    }
    if(!room||!patch.selectedMap){ctx.patchState(patch);return}
    const local=patch.localMap??ctx.state.localMap
    const map=resolveMapRef(patch.selectedMap,local)
    const counts=[0,0]
    for(const seat of room.seats)if(seat.role==='human')counts[seat.side]++
    const error=map.mapId==='local'&&local?.region.crosscraft?.mode==='ugc_scripted'
      ?'脚本地图只支持单人游玩，请先离桌。'
      :counts[0]>Math.ceil(map.starts/2)||counts[1]>Math.floor(map.starts/2)
      ?'新地图容不下当前两队的真人，请先换位或选择更大的地图。':''
    if(ctx.state.busy)ctx.patchState({busy:false})
    if(error){
      if(room.map.mapId==='local')void this.syncRoomMap(this.lastMap,room)
      this.notice(error,true)
      return
    }
    ctx.services.multiplayer?.updateRoom({map,syncLocalLayout:map.mapId==='local'})
  }

  onStateChange(ctx:UIPageContext){
    const root=this.root
    if(!root)return
    this.ctx=ctx
    this.mapVault.updateContext(this.vaultContext(ctx))
    const {playerRace,scenario,lobbyError,lobbyNotice,busy}=ctx.state
    const st=ctx.services.multiplayer?.getState(),room=this.room
    const scripted=!room && this.isScriptedUgc
    if(room && st)this.lineup.loadRoom(room,st.playerId)
    else {
      this.lineup.setCapacity(this.starts)
      this.lineup.sync(ctx.state,st?.playerName)
    }
    const cross=this.lineup.current.some(s=>(s.role==='self'||s.role==='cpu')&&s.race.startsWith('wc_')) ||
      (ctx.state.selectedMap==='local'&&!!ctx.state.localMap?.region.crosscraft)
    if(!room && hasWcAssets && !scripted && (!this.selectedRules || (cross && this.selectedRules==='training'))){
      this.selectedRules=playerRace.startsWith('wc_')?'warcraft':'starcraft'
    }
    this.rules?.sync(this.preset(),busy||!this.canChangeMap,scripted,!cross&&!room)
    if(busy||ctx.state.guideOpen||ctx.state.settingsOpen)this.rules?.hide()
    syncControls(root,ctx)
    this.seats?.render(scenario==='sc2'||playerRace!=='terran',room,st?.playerId,scripted)
    this.maps?.sync(ctx,this.lineup.previewConfig(this.preset()))
    root.querySelector<HTMLElement>('.vs-teams')!.inert=!!room&&st?.status!=='connected'
    root.querySelectorAll<HTMLButtonElement>('[data-lobby-cmd="open-map-vault"],[data-vm="vault"]').forEach(b=>{
      b.disabled=busy||!this.canChangeMap
      b.title=room&&!this.canChangeMap?'由房主选择地图':'切换地图'
    })
    if(this.table){
      this.table.sync(st,scripted)
      if(!busy && !this.waitingForMap)updateDeskLineup(ctx,this.preset(),this.lineup.setupSeats())
    }
    this.updateLaunch()
    if(lobbyError||busy)this.notice(lobbyNotice,lobbyError)
  }

  private notice(message:string,error=false){
    const box=this.root?.querySelector<HTMLElement>('.vs-lobby-notice')
    if(!box)return
    window.clearTimeout(this.hintTimer)
    box.hidden=!message
    box.textContent=message
    box.title=message
    box.classList.toggle('error',error)
    if(message)this.hintTimer=window.setTimeout(()=>{box.hidden=true},error?6800:3400)
  }
  private get starts(){
    const state=this.ctx!.state
    if(state.selectedMap==='local')return state.localMap?.region.layout.starts.length??state.localMap?.starts??0
    return getCatalogMapById(state.selectedMap)?.starts??2
  }
  private get isScriptedUgc(){
    const state=this.ctx?.state
    return Boolean(state?.selectedMap==='local'&&state.localMap?.region.crosscraft?.mode==='ugc_scripted')
  }

  private updateLaunch(){
    if(!this.root||!this.ctx)return
    const panel=this.root.querySelector<HTMLElement>('.vs-offline-body')!
    const text=panel.querySelector<HTMLElement>('[data-vs-status]')!
    const play=panel.querySelector<HTMLButtonElement>('[data-lobby-cmd="launch-match"]')!
    const label=play.querySelector<HTMLElement>('.vs-inscription b')!
    const {busy}=this.ctx.state
    const mp=this.ctx.services.multiplayer,st=mp?.getState(),room=this.room
    const active=st?.room?'返回房间':st?.matchmaking.ticket||st?.matchmaking.proposal?'查看匹配':''
    if(!room && active){
      play.disabled=busy||!mp
      label.textContent=active
      text.textContent='已有房间或匹配，继续原进度'
      return
    }
    if(room && st){
      const host=room.hostPlayerId===st.playerId
      const mine=room.seats.find(s=>s.role==='human' && s.playerId===st.playerId)
      const live=room.seats.filter(s=>s.role==='human'||s.role==='cpu')
      const balanced=live.some(s=>s.side===0)&&live.some(s=>s.side===1)
      const wait=live.filter(s=>s.role==='human'&&s.playerId!==room.hostPlayerId&&(!s.ready||!s.connected))
      const countdown=room.countdownEndsAt
      const loading=room.status!=='lobby'||this.waitingForMap
      const connected=st.status==='connected'
      if(!room.isPrivate){
        const required=room.seats.filter(s=>s.role!=='empty' && !(s.role==='cpu' && s.fixedCpu)).length
        const missing=required-room.seats.filter(s=>s.role==='human'&&s.connected).length
        const pending=room.pendingTeams?.length??0
        play.disabled=true
        label.textContent=loading?'同步中…':countdown?'即将开战':pending?'等待确认':'公开招募中'
        text.textContent=!connected?'正在恢复连接':loading?'同步地图与席位…':countdown?
          '开战倒计时 '+Math.max(0,Math.ceil((countdown-(mp?.serverNow?.()??Date.now()))/1000))+' 秒':
          required<2?'请开放至少 2 个真人席位':!balanced&&!missing?'双方都需要参战者':
          '还差 '+missing+' 人'+(pending?' · '+pending+' 人确认中':' · 人齐自动开战')
        text.title=text.textContent
        return
      }
      play.disabled=busy||loading||!connected||!mine||host&&!countdown&&(!balanced||!!wait.length)
      label.textContent=loading?'同步中…':host?countdown?'取消倒计时':'开始游戏':mine?.ready?'取消准备':'准备出战'
      text.textContent=!connected?'正在恢复连接':loading?'同步地图与席位…':countdown?
        '开战倒计时 '+Math.max(0,Math.ceil((countdown-(mp?.serverNow?.()??Date.now()))/1000))+' 秒':
        !balanced?'双方至少各需一名玩家或电脑':wait.length?'等待准备 · '+wait.map(s=>s.name).join('、'):'全员就绪'
      text.title=text.textContent
      return
    }
    const scripted=this.isScriptedUgc
    const invalid=!scripted && (this.starts<2 || this.starts>8)
    play.disabled=busy||invalid||(!scripted&&!this.lineup.canPlay)
    label.textContent=busy?'部署中…':'开始游戏'
    text.textContent=scripted?'阵容由地图脚本决定':invalid?'请选择 2 至 8 个出生点的地图':
      !this.lineup.canPlay?'请为'+this.lineup.sideLabel(1)+'添加电脑或邀请玩家':this.lineup.capacity+' 席 · '+this.lineup.current.filter(s=>s.role==='cpu').length+' 台电脑'
    text.title=text.textContent
  }

  resize(){
    this.scene?.resize()
    this.maps?.resize()
    if(this.mapVault.isOpen)this.mapVault.refreshBody()
  }
  tick(now:number) {
    if(this.previousSnapshot?.countdownEndsAt && now-this.lastCountdown>=250){this.lastCountdown=now;this.updateLaunch()}
    if(!this.ctx||!this.scene||this.mapVault.isOpen||this.maps?.active)return
    this.scene.draw(this.ctx,now,false)
  }
  unmount(){
    this.abort?.abort()
    this.abort=undefined
    this.rules=undefined
    this.table=undefined
    this.previousSnapshot=undefined
    this.publicCountdown=false
    this.lastMap=''
    this.waitingForMap=false
    this.lastNetworkError=''
    window.clearTimeout(this.hintTimer)
    this.mapVault.closeModal()
    this.seats?.dispose()
    this.maps?.dispose()
    this.skin.unmount()
    this.root?.remove()
    this.seats=undefined
    this.maps=undefined
    this.scene=undefined
    this.ctx=undefined
    this.root=undefined
    this.fileInput=undefined
  }
  dispose(){this.unmount();this.skin.dispose();clearClassicMapPreviewCache()}

  private openVault(){
    if(!this.ctx||this.ctx.state.busy||this.mapVault.isOpen||!this.canChangeMap)return
    this.rules?.hide()
    this.ctx.services.playSound('popup')
    this.mapVault.openModal()
  }
  private edited(kind:'self'|'seats'){
    const ctx=this.ctx
    if(!ctx||ctx.state.busy)return
    const foe=this.lineup.opponent
    if(kind==='self'){
      const {race,rosterMode}=this.lineup.self
      if(race!=='random')this.chooseRace(race,rosterMode)
      return
    }
    ctx.services.playSound('confirm')
    if(foe.role==='cpu'&&foe.race!==ctx.state.aiRace)ctx.patchState({aiRace:foe.race})
    else this.onStateChange(ctx)
  }
  private stepRace(delta:number){
    if(!this.ctx || this.scene?.expanded)return
    const index=availableRaces.indexOf(this.ctx.state.playerRace)
    this.chooseRace(availableRaces[(index+delta+availableRaces.length)%availableRaces.length])
  }
  private chooseRace(race:RaceId, rosterMode?:Seat['rosterMode']){
    const ctx=this.ctx
    if(!ctx||ctx.state.busy||!availableRaces.includes(race))return
    const nextRoster=rosterMode??ctx.state.rosterMode
    if(ctx.state.playerRace!==race){
      this.scene?.resetSelection()
      ctx.services.playSound('faction',race)
    }else if(nextRoster!==ctx.state.rosterMode)ctx.services.playSound('tab')
    else if(rosterMode)ctx.services.playSound('confirm')
    else this.scene?.resetSelection()
    if(this.room){
      const mp=ctx.services.multiplayer!
      const mine=this.room.seats.find(s=>s.role==='human'&&s.playerId===mp.getState().playerId)
      if(mine && mp.getState().status==='connected' && !this.room.countdownEndsAt)mp.updateSeat({team:mine.team,race,rosterMode:nextRoster})
      return
    }
    ctx.patchState({playerRace:race,scenario:'sc2',rosterMode:nextRoster,skinMode:nextRoster})
  }
  private async fullscreen(){
    const doc=document as FullDocument
    const element=doc.documentElement as FullPage
    try{
      if(doc.fullscreenElement||doc.webkitFullscreenElement)await (doc.exitFullscreen||doc.webkitExitFullscreen)!.call(doc)
      else await (element.requestFullscreen||element.webkitRequestFullscreen)!.call(element)
      this.ctx?.services.playSound('click')
    }catch{this.ctx?.services.playSound('error');this.notice('当前窗口未允许全屏。')}
  }

  private bindEvents(root:HTMLElement,signal:AbortSignal) {
    const opts={signal}
    const full=root.querySelector<HTMLButtonElement>('[data-vs="fullscreen"]')!
    full.hidden=!(document.fullscreenEnabled||(document as FullDocument).webkitFullscreenEnabled)
    this.fileInput!.addEventListener('change',()=>void this.handleFileSelect(),opts)
    window.addEventListener('keydown',e=>{
      const ctx=this.ctx
      if(!ctx||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||ctx.state.busy||ctx.state.settingsOpen||ctx.state.guideOpen)return
      const key=e.key.toLowerCase()
      const escape=()=>{
        e.preventDefault();e.stopImmediatePropagation()
      }
      if(key==='escape'&&this.rules?.open){escape();this.rules.hide(true);return}
      if(this.table?.open){if(key==='escape'){escape();this.table.close()}return}
      if(this.maps?.active)return
      if(this.mapVault.isOpen){if(key==='escape'){escape();ctx.services.playSound('close');this.mapVault.closeModal()}return}
      if(this.seats?.editing){if(key==='escape'){escape();ctx.services.playSound('close');this.seats.close()}return}
      const target=e.target as Element
      if(target?.closest?.('select,textarea,[contenteditable=true],input:not([data-match-rules])')||e.repeat)return
      if(target?.matches?.('[data-match-rules]') && key.startsWith('arrow'))return
      if(key==='h')this.rules?.hide()
      if(key==='escape'&&this.scene?.expanded){escape();this.scene.setView('normal');return}
      if((key==='arrowleft'||key==='arrowright')&&!this.scene?.expanded){
        this.stepRace(key==='arrowleft'?-1:1)
        e.stopImmediatePropagation()
      }
      else if(key==='h')this.scene?.setView(this.scene.expanded?'normal':'cinema')
      else if(key==='f'&&!full.hidden)void this.fullscreen()
      else if(key==='m')root.querySelector<HTMLButtonElement>('[data-vs="mute"]')?.click()
      else if(key==='g'&&!this.scene?.expanded)this.openVault()
      else if(/^[1-7]$/.test(key)&&Number(key)<=availableRaces.length)this.chooseRace(availableRaces[Number(key)-1])
      else return
      e.preventDefault()
    },{signal,capture:true})

    root.addEventListener('click',e=>{
      const target=e.target as Element
      const btn=target.closest<HTMLButtonElement>('button:not(:disabled)')
      const ctx=this.ctx
      if(!btn||!ctx||ctx.state.busy)return
      const {services,state}=ctx
      if(btn.dataset.vsRace){
        const next=availableRaces.find(r=>r===btn.dataset.vsRace)
        if(next)this.chooseRace(next)
        return
      }
      const roster=btn.dataset.lobbyRoster
      if(roster==='sc2'||roster==='custom'){this.chooseRace(state.playerRace,roster);return}
      switch(btn.dataset.vs){
        case 'race-prev': this.stepRace(-1);return
        case 'race-next': this.stepRace(1);return
        case 'cinema': this.scene?.setView('cinema');return
        case 'classic': this.scene?.setView('classic');return
        case 'fullscreen': void this.fullscreen();return
      }
      switch(btn.dataset.lobbyCmd){
        case 'cycle-ai': {
          const next=aiCycleOrder[(aiCycleOrder.indexOf(state.aiRace)+1)%aiCycleOrder.length]
          if(next==='random')services.playSound('tab')
          else services.playSound('faction',next)
          if(!this.room)ctx.patchState({aiRace:next})
          return
        }
        case 'open-map-vault': this.openVault();return
        case 'load-map': services.playSound('popup');this.fileInput?.click();return
        case 'launch-match': void this.handleLaunch();return
      }
    },opts)
  }

  private async handleFileSelect(){
    const file=this.fileInput?.files?.[0],ctx=this.ctx
    if(this.fileInput)this.fileInput.value=''
    if(!file||!ctx||ctx.state.busy)return
    ctx.patchState({busy:true,lobbyError:false,lobbyNotice:'正在解析本地地图 '+file.name+'…'})
    try{
      if (!hasWcAssets && /\.w3[xm]$/i.test(file.name)) throw Error('此版本缺少魔兽本地开发资源包')
      const loaded=await ctx.services.loadLocalMap(file)
      ctx.services.playSound('confirm')
      this.mapVault.closeModal()
      ctx.patchState({busy:false,localMap:loaded,selectedMap:'local',lobbyNotice:loaded.summary,lobbyError:false})
      this.notice(loaded.summary)
    }catch(error){
      ctx.services.playSound('error')
      ctx.patchState({busy:false,lobbyError:true,lobbyNotice:'本地地图载入失败：'+(error instanceof Error?error.message:String(error))})
    }
  }

  private async handleLaunch(){
    const ctx=this.ctx
    if(!ctx||ctx.state.busy)return
    const {state,services}=ctx
    const mp=services.multiplayer,st=mp?.getState(),room=this.room
    if(room && mp && st){
      if(!room.isPrivate||st.status!=='connected'||this.waitingForMap||room.status!=='lobby')return
      if(room.hostPlayerId===st.playerId){
        services.playSound(room.countdownEndsAt?'close':'play')
        if(room.countdownEndsAt)mp.cancelCountdown()
        else mp.startMatch()
      }else{
        const mine=room.seats.find(s=>s.role==='human' && s.playerId===st.playerId)
        if(mine){
          services.playSound(mine.ready?'close':'ready')
          mp.updateSeat({team:mine.team,ready:!mine.ready})
        }
      }
      return
    }
    if(st?.room||st?.matchmaking.ticket||st?.matchmaking.proposal){await ctx.navigate('multiplayer');return}
    if(!this.isScriptedUgc&&!this.lineup.canPlay)return
    if(state.selectedMap==='local'&&!state.localMap){
      services.playSound('error')
      ctx.patchState({lobbyError:true,lobbyNotice:'请先导入一张有效的 SCM / SCX / W3M / W3X / JSON 地图'})
      return
    }
    const preset=this.preset()
    const seats=this.isScriptedUgc?undefined:this.lineup.toOfflineSeats(preset)
    const scenario=(this.isScriptedUgc||seats||state.playerRace!=='terran')?'sc2':state.scenario
    const foe=seats?.find(s=>s.side===1)
    const aiRace=foe?.race??raceForLaunch(this.lineup.opponent)
    services.playSound('play')
    ctx.patchState({busy:true,lobbyError:false,lobbyNotice:'正在部署战区…'})
    try{
      await services.launchMatch({
        map:state.selectedMap,scenario,playerRace:state.playerRace,aiRace,
        aiProfile:scenario==='sc2'?(foe&&foe.aiProfile!=='none'?foe.aiProfile:this.lineup.opponent.profile):'full',
        rosterMode:state.rosterMode,
        skinMode:scenario==='sc2'?state.rosterMode:state.skinMode,
        voiceLang:state.voiceLang,hotkeyPreset:state.hotkeyPreset,
        mapName:state.selectedMap==='local'&&state.localMap
          ?(state.localMap.catalogId?'':'本地 · ')+state.localMap.name:undefined,
        ...(seats ? {seats} : {}),
      })
      // The normal launcher already navigates when it suspends the lobby.
      if(this.ctx)await ctx.navigate('battle')
    }catch(error){
      services.playSound('error')
      ctx.patchState({busy:false,lobbyError:true,lobbyNotice:error instanceof Error?error.message:String(error)})
    }
  }
}
export function createPage(): UIPage {return new VersusLobbyPage()}
export default {createPage}
