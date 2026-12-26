import {applyClassicCatalogMap,clearClassicMapPreviewCache,getCatalogMapById,getCatalogMaps,isMapReadyLocal} from '../../../maps/map-library.ts'
import type {RaceId, UIPage, UIPageContext} from '../../types.ts'
import {VersusMapVaultController} from './map-browser.ts'
import {createMapConsole} from './map-console.mjs'
import {LobbySkin} from './foundry.mjs'
import {createSound} from './sound.mjs'
import {HangarView} from './hangar-view.ts'
import {Lineup,RACES,raceForLaunch,type Seat} from './lineup.ts'
import {SeatPanel} from './seats.ts'
import {addRoomTools,renderVersusLobbyView,syncControls} from './view.ts'

const aiCycleOrder: readonly (RaceId | 'random')[] = ['random', 'terran', 'zerg', 'protoss']
type FullPage=HTMLElement & {webkitRequestFullscreen?:()=>Promise<void>}
type FullDocument=Document & {webkitFullscreenEnabled?:boolean,webkitFullscreenElement?:Element,webkitExitFullscreen?:()=>Promise<void>}

export class VersusLobbyPage implements UIPage {
  readonly id = 'versus' as const
  private readonly mapVault = new VersusMapVaultController()
  private readonly lineup = new Lineup()
  private readonly bySize = new Map<number,string>()
  private root?: HTMLElement
  private ctx?: UIPageContext
  private maps?: ReturnType<typeof createMapConsole>
  private readonly skin = new LobbySkin()
  private sound?: ReturnType<typeof createSound>
  private seats?: SeatPanel
  private scene?: HangarView
  private fileInput?: HTMLInputElement
  private abort?: AbortController
  private preview?: HTMLDialogElement
  private launchAt?:number
  private race?: RaceId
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
    input.accept='.scm,.scx,.json,application/json'
    input.hidden=true
    root.append(input,vault)
    container.replaceChildren(root)
    this.mapVault.attach(vault,ctx,()=>input.click())
    this.preview=root.querySelector<HTMLDialogElement>('.vs-plan')!
    this.skin.mount(root)
    this.sound=createSound()
    this.scene=new HangarView(root,controller.signal)
    this.maps=createMapConsole(root.querySelector('.vs-map')!,()=>this.openVault())
    this.seats=new SeatPanel(root,this.lineup,kind=>this.edited(kind))
    if (!ctx.services.multiplayer) {
      const mpNav = root.querySelector<HTMLElement>('.vs-net-tabs [data-ui-nav="multiplayer"]')
      if (mpNav) mpNav.hidden = true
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

  onStateChange(ctx:UIPageContext){
    const root=this.root
    if(!root)return
    this.ctx=ctx
    this.mapVault.updateContext(ctx)
    const {playerRace,scenario,lobbyError,lobbyNotice,busy}=ctx.state
    this.lineup.sync(ctx.state)
    if(!busy && !lobbyError && this.starts>=2*this.lineup.size){
      const key=ctx.state.selectedMap==='local'?ctx.state.localMap?.catalogId??'local':ctx.state.selectedMap
      this.bySize.set(this.lineup.size,key)
    }
    if(this.race!==playerRace){
      this.race=playerRace
      this.casting=this.skin.set(playerRace).catch(error=>{
        if(this.root!==root)return
        console.error('大厅材质载入失败',error)
        this.notice('种族面板加载失败，保留当前外壳。')
      })
    }
    this.sound?.enable(!ctx.services.isMuted())
    syncControls(root,ctx)
    this.seats?.render(scenario==='sc2'||playerRace!=='terran')
    this.maps?.sync(ctx, this.lineup.config)
    this.updateLaunch()
    if(lobbyError||busy)this.notice(lobbyNotice,lobbyError)
    else if(root.querySelector('.vs-lobby-notice')?.classList.contains('error'))this.notice('')
    if(this.mapVault.isOpen)this.mapVault.refreshBody()
  }

  private notice(message:string,error=false){
    const box=this.root?.querySelector<HTMLElement>('.vs-lobby-notice')
    if(!box)return
    window.clearTimeout(this.hintTimer)
    box.hidden=!message
    box.textContent=message
    box.classList.toggle('error',error)
    if(message)this.hintTimer=window.setTimeout(()=>{box.hidden=true},error?6800:3400)
  }
  private get starts(){
    const state=this.ctx!.state
    if(state.selectedMap==='local')return state.localMap?.starts??state.localMap?.region.layout.starts.length??0
    return getCatalogMapById(state.selectedMap)?.starts??2
  }

  private updateLaunch(){
    if(!this.root||!this.ctx)return
    const panel=this.root.querySelector<HTMLElement>('.vs-offline-body')!
    const text=panel.querySelector<HTMLElement>('[data-vs-status]')!
    const play=panel.querySelector<HTMLButtonElement>('[data-lobby-cmd="launch-match"]')!
    const preview=panel.querySelector<HTMLButtonElement>('[data-vs="preview"]')!
    const {busy}=this.ctx.state
    const live=this.lineup.canPlay,missing=this.starts<this.lineup.size*2
    const vacant=this.lineup.current.some(s=>s.role==='empty')
    play.parentElement!.hidden=!live
    play.disabled=busy||missing||!live
    play.textContent=busy?'部署中…':'开始游戏'
    preview.classList.toggle('amber',!live)
    preview.disabled=busy
    preview.textContent=missing?'匹配地图':vacant?'填补空位':'出战预演'
    panel.classList.toggle('vs-planning',!live)
    text.textContent=missing?'需要 '+this.lineup.size*2+' 个出生点':live?(this.lineup.size>1?this.lineup.size+'V'+this.lineup.size+' 离线对抗电脑':''):'含本地占位玩家 · 请前往联机大厅'
    text.title=live?'':'离线模式支持 1V1～4V4 对抗电脑；真人联机请点击上方「联机大厅 ↗」或顶部导航「联机」。'
  }

  resize(){
    this.scene?.resize()
    this.maps?.resize()
    if(this.mapVault.isOpen)this.mapVault.refreshBody()
  }
  tick(now:number) {
    if(!this.ctx||!this.scene||this.preview?.open||this.mapVault.isOpen||this.maps?.active)return
    this.scene.draw(this.ctx,now,this.launchAt!==undefined)
    if(this.launchAt!==undefined && now-this.launchAt>=1150 && this.preview){
      this.launchAt=undefined
      this.preview.showModal()
      this.maps?.drawPlan(this.preview.querySelector('canvas')!)
    }
  }
  unmount(){
    this.abort?.abort()
    this.abort=undefined
    window.clearTimeout(this.hintTimer)
    this.mapVault.closeModal()
    this.seats?.dispose()
    this.maps?.dispose()
    this.skin.unmount()
    this.sound?.dispose()
    this.preview?.close()
    this.root?.remove()
    this.seats=undefined
    this.maps=undefined
    this.sound=undefined
    this.scene=undefined
    this.preview=undefined
    this.ctx=undefined
    this.root=undefined
    this.fileInput=undefined
    this.launchAt=undefined
    this.race=undefined
  }
  dispose(){this.unmount();this.skin.dispose();clearClassicMapPreviewCache()}

  private openVault(){
    if(!this.ctx||this.ctx.state.busy||this.mapVault.isOpen)return
    this.ctx.services.playSound('popup')
    this.mapVault.openModal()
  }
  private edited(kind:'self'|'mode'|'seats'){
    const ctx=this.ctx
    if(!ctx||ctx.state.busy)return
    const foe=this.lineup.opponent
    if(kind==='self'){
      const {race,rosterMode}=this.lineup.self
      if(race!=='random')this.chooseRace(race,rosterMode)
      return
    }
    ctx.services.playSound('click')
    const saved=kind==='mode'?this.bySize.get(this.lineup.size):undefined
    if(foe.role==='cpu'&&foe.race!==ctx.state.aiRace)ctx.patchState({aiRace:foe.race})
    else this.onStateChange(ctx)
    if(kind==='mode'){
      const selected=ctx.state.selectedMap==='local'?ctx.state.localMap?.catalogId??'local':ctx.state.selectedMap
      if(saved===selected)return
      if(saved==='local' && ctx.state.localMap && !ctx.state.localMap.catalogId){
        ctx.patchState({selectedMap:'local',lobbyError:false})
      }else if(saved || this.starts<2*this.lineup.size){
        void this.matchMap(saved,true)
      }
    }
  }
  private chooseRace(race:RaceId, rosterMode?:Seat['rosterMode']){
    const ctx=this.ctx
    if(!ctx||ctx.state.busy||!RACES.includes(race))return
    const nextRoster=rosterMode??ctx.state.rosterMode
    if(ctx.state.playerRace!==race){
      this.scene?.resetSelection()
      this.sound?.play('switch',race)
    }else if(nextRoster!==ctx.state.rosterMode)ctx.services.playSound('click')
    else if(!rosterMode)this.scene?.resetSelection()
    ctx.patchState({playerRace:race,scenario:'sc2',rosterMode:nextRoster,skinMode:nextRoster})
  }
  private async matchMap(preferred?:string,automatic=false){
    const ctx=this.ctx
    if(!ctx||ctx.state.busy)return
    const count=this.lineup.size*2
    const options=getCatalogMaps().filter(entry=>entry.starts>=count&&!entry.isObserver&&isMapReadyLocal(entry))
    const remembered=options.find(e=>e.id===preferred)
    if(!remembered&&this.starts>=count)return
    let candidate=remembered??options.find(e=>e.starts===count)??options[0]
    if(!candidate){if(!automatic)this.openVault();return}
    if(candidate.officialMapId){
      ctx.patchState({selectedMap:candidate.officialMapId,lobbyError:false})
    }else{
      // Do not replace a user-imported pending layout without a specific choice.
      if(ctx.state.localMap&&!ctx.state.localMap.catalogId){
        if(!automatic)this.openVault()
        return
      }
      ctx.patchState({busy:true,lobbyNotice:'正在匹配地图…',lobbyError:false})
      // Still honour the game's base-footprint checks. Only retry other ready,
      // featured layouts for automatic matches, never a manual selection.
      const choices=[candidate,...options.filter(e=>e!==candidate&&e.kind==='classic'&&e.featured)]
      let result
      for(const entry of choices){
        try{
          result=await applyClassicCatalogMap(ctx.services,entry)
          candidate=entry
          break
        }catch(error){
          console.warn('无法使用推荐地图',entry.title,error)
        }
      }
      if(!result){
        ctx.patchState({busy:false,lobbyError:true,lobbyNotice:'推荐地图未能载入，请到地图库手动选图。'})
        return
      }
      ctx.patchState({busy:false,localMap:result,selectedMap:'local',lobbyError:false})
    }
    this.notice((candidate===remembered?'已恢复 ':'已匹配 ')+candidate.title+' · '+candidate.starts+' 个出生点')
  }
  private previewMatch(){
    const ctx=this.ctx
    if(!ctx||!this.root||!this.preview||ctx.state.busy||this.launchAt!==undefined)return
    if(this.starts<2*this.lineup.size){void this.matchMap();return}
    const vacant=this.lineup.current.filter(s=>s.role==='empty')
    if(vacant.length){
      for(const s of vacant)s.role='cpu'
      this.edited('seats')
      return
    }
    const name=ctx.state.selectedMap==='local'?ctx.state.localMap?.name:getCatalogMapById(ctx.state.selectedMap)?.title
    this.preview.querySelector('h2')!.textContent=this.lineup.size+'V'+this.lineup.size+' · '+(name??'训练场')+' · 出战预演'
    this.seats?.summary(this.preview)
    this.launchAt=performance.now()
    this.sound?.play('launch')
    this.hidePanel(true)
  }
  private hidePanel(hidden:boolean){
    this.root?.classList.toggle('vs-deploy',hidden)
    this.root?.querySelectorAll<HTMLElement>('.vs-instruments,.shell-header,.vs-unit-dock').forEach(el=>{el.inert=hidden})
  }
  private closePreview(){
    this.launchAt=undefined
    this.preview?.close()
    this.hidePanel(false)
    this.root?.querySelector<HTMLButtonElement>('[data-vs="preview"]')?.focus({preventScroll:true})
  }
  private async fullscreen(){
    const doc=document as FullDocument
    const element=doc.documentElement as FullPage
    try{
      if(doc.fullscreenElement||doc.webkitFullscreenElement)await (doc.exitFullscreen||doc.webkitExitFullscreen)!.call(doc)
      else await (element.requestFullscreen||element.webkitRequestFullscreen)!.call(element)
    }catch{this.notice('当前窗口未允许全屏。')}
  }

  private bindEvents(root:HTMLElement,signal:AbortSignal) {
    const opts={signal}
    const full=root.querySelector<HTMLButtonElement>('[data-vs="fullscreen"]')!
    full.hidden=!(document.fullscreenEnabled||(document as FullDocument).webkitFullscreenEnabled)
    this.preview!.addEventListener('cancel',e=>{e.preventDefault();this.closePreview()},opts)
    this.preview!.addEventListener('click',e=>{if(e.target===this.preview)this.closePreview()},opts)
    this.fileInput!.addEventListener('change',()=>void this.handleFileSelect(),opts)
    window.addEventListener('keydown',e=>{
      const ctx=this.ctx
      if(!ctx||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||ctx.state.busy||ctx.state.settingsOpen||ctx.state.guideOpen)return
      const key=e.key.toLowerCase()
      const escape=()=>{
        e.preventDefault();e.stopImmediatePropagation()
        if(!e.repeat)ctx.services.playSound('click')
      }
      if(this.maps?.active)return
      if(this.mapVault.isOpen){if(key==='escape'){escape();this.mapVault.closeModal()}return}
      if(this.seats?.editing){if(key==='escape'){escape();this.seats.close()}return}
      if(this.preview?.open||this.launchAt!==undefined){if(key==='escape'){escape();this.closePreview()}return}
      if((e.target as Element)?.closest?.('select,input,textarea,[contenteditable=true]')||e.repeat)return
      if(key==='escape'&&this.scene?.expanded){escape();this.scene.setView('normal');return}
      if(key==='h')this.scene?.setView(this.scene.expanded?'normal':'cinema')
      else if(key==='f'&&!full.hidden)void this.fullscreen()
      else if(key==='m')root.querySelector<HTMLButtonElement>('[data-vs="mute"]')?.click()
      else if(key==='g'&&!this.scene?.expanded)this.openVault()
      else if(/^[123]$/.test(key))this.chooseRace(RACES[Number(key)-1])
      else if(key===' '&&!this.scene?.expanded&&!(e.target as Element)?.closest?.('button'))this.previewMatch()
      else return
      e.preventDefault()
    },{signal,capture:true})

    root.addEventListener('click',e=>{
      const target=e.target as Element
      const btn=target.closest<HTMLButtonElement>('button:not(:disabled)')
      const ctx=this.ctx
      if(!btn||!ctx||ctx.state.busy)return
      const {services,state}=ctx
      const race=btn.dataset.lobbyRace as RaceId|undefined
      if(race){this.chooseRace(race);return}
      const roster=btn.dataset.lobbyRoster
      if(roster==='sc2'||roster==='custom'){this.chooseRace(state.playerRace,roster);return}
      switch(btn.dataset.vs){
        case 'return': this.closePreview();return
        case 'preview': this.previewMatch();return
        case 'cinema': this.scene?.setView('cinema');return
        case 'classic': this.scene?.setView('classic');return
        case 'fullscreen': void this.fullscreen();return
      }
      switch(btn.dataset.lobbyCmd){
        case 'cycle-ai': {
          const next=aiCycleOrder[(aiCycleOrder.indexOf(state.aiRace)+1)%aiCycleOrder.length]
          services.playSound('click')
          ctx.patchState({aiRace:next})
          return
        }
        case 'open-map-vault': this.openVault();return
        case 'load-map': this.fileInput?.click();return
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
      const loaded=await ctx.services.loadLocalMap(file)
      ctx.services.playSound('click')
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
    if(!ctx||ctx.state.busy||!this.lineup.canPlay)return
    const {state,services}=ctx
    if(state.selectedMap==='local'&&!state.localMap){
      services.playSound('error')
      ctx.patchState({lobbyError:true,lobbyNotice:'请先导入一张有效的 SCM / SCX / JSON 地图'})
      return
    }
    const seats=this.lineup.toOfflineSeats()
    const scenario=(seats||state.playerRace!=='terran')?'sc2':state.scenario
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
