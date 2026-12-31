import {TableDefense} from './table-defense.ts'
import {MainMenuSceneHost} from './scene/scene-host.ts'
import {gamepadDuel} from './gamepad-duel.ts'
import orcWatcher from '../../../../../assets/ui/tavern/opening/orc-play.webp'
import marineWatcher from '../../../../../assets/ui/tavern/opening/marine-play.webp'
import hallArt from '../../../../../assets/ui/tavern/hall.webp'
import {v19MenuArt} from '../../shared/v19-menu-art.ts'
import type {UIPage, UIPageContext, UIPageId} from '../../types.ts'
import {currentDesk} from '../../shared/preparation.ts'
import {TavernDeparture} from './tavern-departure.ts'
import {TavernUI, currentAvatar, needsWelcome} from './tavern-ui.ts'
import type {TavernSnapshot,TavernPose} from '../../../../application/contracts.ts'
import {TavernPresence} from './tavern-presence.ts'
import {TavernSocial} from './tavern-social.ts'
import {TavernVoice} from './tavern-voice.ts'
import {renderMainMenuBootGate} from './view.ts'

type TavernScene = Awaited<ReturnType<typeof import('./tavern-scene/index.mjs')['createTavernScene']>>
type Phase = 'title' | 'intro' | 'preparing' | 'lifting' | 'failed' | 'hall'
// An audio gesture belongs to this document. In-game returns bypass both
// screens, but reloading the document must ask for a new gesture.
let openedOnce = false
let requestedEntranceUsed = false

/** One input and frame clock for the menu battle, crane move and hall. */
export class TavernMainMenuPage implements UIPage {
  readonly id = 'main-menu' as const
  private ctx?: UIPageContext
  private root?: HTMLElement
  private canvas?: HTMLCanvasElement
  private ui?: TavernUI
  private social?:TavernSocial
  private presence?:TavernPresence
  private lastTavern:TavernSnapshot|null=null
  private lastMove?:TavernPose
  private walkingFrom=''
  private nextMoveAt=0
  private battlefield?: MainMenuSceneHost
  private retired?: MainMenuSceneHost
  private defense?: TableDefense
  private players?: ReturnType<typeof gamepadDuel>
  private scene?: TavernScene
  private sceneJob?: Promise<TavernScene>
  private preloadStarted = false
  private mountAbort?: AbortController
  private stageAbort?: AbortController
  private gateJob?: Promise<void>
  private hallMounted = false
  private phase: Phase = 'title'
  // Only the full-screen battle follows generic weather music changes.
  get deferMenuMusic() { return this.phase !== 'intro' && this.phase !== 'preparing' }
  private avatar = ''
  private readonly voice = new TavernVoice()
  private tableFocus: number | null = null
  private hoverSlot: number | null = null
  private pointerDown?: {x: number, y: number, id: number}
  private readonly movement = new Set<string>()

  mount(container: HTMLElement, ctx: UIPageContext) {
    this.unmount()
    this.ctx = ctx
    this.avatar = currentAvatar(ctx.services)
    const controller = this.mountAbort = new AbortController()
    const defense = this.defense = new TableDefense(ctx.services, {
      frame: frame => {
        this.scene?.acceptBattleFrame(frame)
      },
      error: message => this.reportTableError(message),
    })
    document.addEventListener('visibilitychange', defense.syncVisibility, {signal: controller.signal})
    // Review the entrance again after it has been seen in this tab. The
    // review query is consumed once per page load; battle returns still skip it.
    const reviewEntrance = !requestedEntranceUsed &&
      new URLSearchParams(location.search).get('tavernEntrance') === '1'
    if (reviewEntrance) requestedEntranceUsed = true
    const seen = !reviewEntrance &&
      (openedOnce || !!ctx.services.multiplayer?.getState().room)
    const root = this.root = document.createElement('main')
    root.className = 'craft-home'
    root.innerHTML = `
      <div class="craft-home-stage">
        <canvas class="craft-home-canvas" aria-label="三维酒馆"></canvas>
      </div>
      ${seen ? '' : renderMainMenuBootGate(ctx.state.mainMenuWeather)}
      <section class="craft-home-welcome" role="button" tabindex="0" data-craft-enter aria-label="点击进入酒馆大厅">
        <img class="craft-home-logo craft-corner-logo" src="${v19MenuArt.compactLogo}" alt="Craft Versus" draggable="false">
        ${seen ? '' : `
        <div class="craft-watcher craft-orc" aria-hidden="true"><canvas hidden></canvas><img src="${orcWatcher}" alt="" draggable="false"></div>
        <div class="craft-watcher craft-marine" aria-hidden="true"><canvas hidden></canvas><img src="${marineWatcher}" alt="" draggable="false"></div>`}
        <span class="craft-home-enter">— 点击任意位置继续 —</span>
      </section>
      <div class="craft-gate" hidden>
        <div class="craft-gate-status" role="status">
          <span>正在准备酒馆</span>
          <small class="craft-gate-detail" hidden></small>
          <div class="craft-gate-actions" hidden>
            <button type="button" class="v19-btn amber" data-craft-retry>重试</button>
            <button type="button" class="v19-btn" data-craft-fallback>查看大厅菜单</button>
          </div>
        </div>
      </div>
      <div class="craft-home-interface"></div>
      <div class="craft-home-notice v19-crt" role="status" hidden></div>`
    const canvas = this.canvas = root.querySelector<HTMLCanvasElement>('.craft-home-canvas')!
    this.setPhase(seen ? 'hall' : 'title')
    container.replaceChildren(root)
    this.bindEvents(root, canvas, controller.signal)

    // Direct returns need only the table, without the full-screen renderer.
    if (seen) {
      openedOnce = true
      this.mountHall()
      this.notice('正在准备三维酒馆…')
      void this.loadScene().then(scene => {
        if (this.root !== root || controller.signal.aborted) return
        this.finishHallView(root, scene)
        this.notice('')
      }, err => {
        if (this.root === root && !controller.signal.aborted) this.showStageFailure(err)
      })
    } else {
      this.players = gamepadDuel(root)
      this.prepareBattlefield(root, ctx, defense)
    }
  }

  private prepareBattlefield(root: HTMLElement, ctx: UIPageContext, defense: TableDefense) {
    const current = () => this.root === root && (this.phase === 'intro' || this.phase === 'preparing' || this.phase === 'lifting')
    // The detached host prepares the terrain and rigs but stays paused.
    this.battlefield = new MainMenuSceneHost(
      ctx.services.chunkLoader,
      defense.openScreen,
      ctx.state.mainMenuWeather,
      frame => {
        if (!current()) return
        ctx.services.syncMenuBattleAudio?.(frame)
        const flash = Math.min(1, frame.flash + Math.min(3, frame.activeFlames) * .048)
        root.style.setProperty('--battle-flash', flash.toFixed(2))
      },
      (kind, pan) => { if (current()) ctx.services.emitMenuBattleCue?.(kind, pan) },
      {
        attackFaction: defense.faction,
        onFailure: error => {
          if (this.root !== root) return
          console.error('开场战场载入失败', error)
          root.dataset.battlefieldFailed = 'true'
          if (current()) this.notice('战场暂时无法载入，点击任意位置仍可继续。')
        },
      },
    )
  }

  private advanceWelcome() {
    const {root, ctx, battlefield} = this
    if (!root || !ctx || ctx.state.settingsOpen || ctx.state.guideOpen) return
    if (this.phase === 'title') {
      // main.ts unlocks the audio contexts in the capture phase. Activate
      // both buses synchronously, even if the first WebGL frame is pending.
      this.setPhase('intro')
      const {mainMenuWeather: weather, mainMenuCloseup: closeup} = ctx.state
      ctx.services.syncMenuBattleAudio?.({weather, closeup, flash: 0, activeFlames: 0, activeVents: 0})
      ctx.services.playSound('nav')
      root.dataset.weather = weather
      battlefield?.attach(root)
      if (root.dataset.battlefieldFailed) this.notice('战场暂时无法载入，点击任意位置仍可继续。')
      return
    }
    if (this.phase === 'intro') void this.enter()
  }

  private stopBattlefield() {
    const host = this.battlefield
    if (!host) return
    this.battlefield = undefined
    this.ctx?.services.syncMenuBattleAudio?.(null)
    if (this.phase !== 'lifting' || !this.scene) {
      host.dispose()
      return
    }
    // Retire the old render context only after the hall and its controls
    // have been presented. Navigation still releases it synchronously.
    host.pauseAndDetach()
    this.retired = host
    const release = () => {
      if (this.retired !== host) return
      if (!host.releaseDetachedActors()) {
        requestAnimationFrame(() => setTimeout(release, 0))
        return
      }
      this.retired = undefined
      host.dispose()
    }
    requestAnimationFrame(() => setTimeout(release, 0))
  }

  async whenSceneReady(): Promise<void> {
    if (this.battlefield) return this.battlefield.ready
    await this.sceneJob?.catch(() => {})
  }

  onStateChange(ctx: UIPageContext) {
    this.voice.sync(ctx)
    this.ctx = ctx
    this.ui?.update()
  }

  tick(now: number) {
    if ((this.phase === 'intro' || this.phase === 'preparing') && this.battlefield && this.ctx) {
      this.battlefield.tick(this.battleFrame(now))
      if (this.phase === 'intro' && this.battlefield.element.dataset.ready === 'true') this.players?.tick(now)
      // Warm the furnished room behind the first live field, never behind
      // the title. Preloading does not claim input or replace the view.
      if (this.phase === 'intro' && !this.preloadStarted &&
          this.battlefield.element.dataset.ready === 'true') {
        this.preloadStarted = true
        const signal = this.mountAbort?.signal
        void this.loadScene().catch(error => {
          if (!signal?.aborted && this.phase === 'intro') {
            console.warn('酒馆预载失败，进入时会重试', error)
            this.resetStage()
          }
        })
      }
      return
    }
    if (this.phase === 'failed') return
    if (this.phase === 'hall' && !this.canWalk()) this.stopWalking()
    const jukebox=this.ctx?.services.jukebox
    this.scene?.setRecordPlaying(!!jukebox?.recordPlaying,jukebox?.loadedRecordId)
    if(!this.canWalk())this.hoverSlot=null
    const hover=this.ui?.emptySlot(this.hoverSlot)??null
    if(this.phase==='hall'&&this.scene&&this.ui){
      if(this.ui.registered)this.syncHall(now,this.scene)
      this.scene.setLocalTable(this.tableFocus,this.ui.localDisplay(this.tableFocus))
      this.scene.highlightTable(hover)
    }
    this.scene?.tick(now)
    if (this.phase === 'lifting' && this.scene && this.root) {
      // Drive the dock from the lens, not a separate wall-clock animation.
      const progress=this.scene.liftProgress
      this.ctx?.services.syncTavernRift?.(progress,this.scene.liftDuration)
      const u = Math.max(0, Math.min(1, (progress - .87) / .12))
      this.root.style.setProperty('--dock-reveal', String(u * u * (3 - 2 * u)))
    }
    if (this.phase === 'hall' && this.scene && this.ui) {
      this.ui.updateAnchors(target => this.scene?.getAnchor(target),this.hoverSlot)
      const plates=this.scene.getNameplates()
      if(!this.lastTavern){
        const p=this.scene.getAnchor('player')
        if(p?.visible)plates.push({id:'local',x:p.x,y:p.y,feet:p.feet??p.y,projected:false})
      }
      this.social?.tick(plates)
    }
  }

  private syncHall(now:number,scene:TavernScene){
    const service=this.presence
    service?.tick(now,scene.getHallPose())
    const state=service?.snapshot().state??null
    if(state!==this.lastTavern){
      const arrived=!!state && (!this.lastTavern || this.lastTavern.self.id!==state.self.id ||
        this.lastTavern.line!==state.line)
      scene.setTavern(state)
      this.lastTavern=state
      if(arrived && state){
        this.walkingFrom=''
        this.stopWalking()
        const me=state.people.find(p=>p.id===state.self.id)
        if(me)scene.placeGuest(me.x,me.z,me.yaw)
        this.lastMove=undefined
        this.nextMoveAt=0
      }
    }
    if(!state || !service || state.self.id==='local'||this.root?.parentElement?.inert)return
    const room=this.ctx?.services.multiplayer?.getState().room
    const ownTable=room && state.tables.find(t=>t.code===room.code)
    const roaming=room && ownTable && this.tableFocus!==ownTable.slot?room.code:''
    if(this.walkingFrom!==roaming){
      this.walkingFrom=roaming
      if(room)service.send({action:'roam',active:!!roaming})
    }
    if(this.tableFocus!==null || now<this.nextMoveAt || document.hidden)return
    this.nextMoveAt=now+96
    const pose=scene.getHallPose()
    const x=Math.round(pose.x*100)/100, z=Math.round(pose.z*100)/100
    const yaw=Math.round(Math.atan2(Math.sin(pose.yaw),Math.cos(pose.yaw))*100)/100
    const old=this.lastMove
    if(old && old.x===x && old.z===z && old.yaw===yaw)return
    this.lastMove={x,z,yaw}
    service.send({action:'move',x,z,yaw})
  }

  private battleFrame(now: number) {
    const {mainMenuWeather: weather, mainMenuCloseup: closeup} = this.ctx!.state
    return {weather, closeup, now, pointerX: 0, pointerY: 0, panYaw: 0}
  }

  resize() { this.scene?.resize(); this.players?.resize() }

  beginTransition(target: UIPageId, host: HTMLElement) {
    const {root,ctx,scene}=this
    if(target!=='versus'||!ctx||!root||this.phase!=='hall'||document.hidden||
       matchMedia('(prefers-reduced-motion: reduce)').matches||typeof root.animate!=='function')return
    const room=ctx.services.multiplayer?.getState().room
    if(room && (room.status!=='lobby'||room.countdownEndsAt))return
    const slot=room ? ctx.services.multiplayer?.tavern?.snapshot().state?.tables.find(t=>t.code===room.code)?.slot :
      currentDesk(ctx.services)?.slot
    const visible=slot!=null && slot>=0 && !!scene?.getAnchor(slot)?.visible
    this.stopWalking()
    this.pointerDown=undefined
    const transition=new TavernDeparture(host,root,visible,()=>ctx.services.playSound('door'))
    if(visible)scene?.approachTable(slot,transition.progress)
    return transition
  }

  unmount() {
    this.stopWalking()
    this.stopBattlefield()
    this.retired?.dispose()
    this.retired = undefined
    this.defense?.dispose()
    this.defense = undefined
    this.players = undefined
    this.phase = 'title'
    this.mountAbort?.abort()
    this.stageAbort?.abort()
    this.social?.dispose()
    this.social=undefined
    this.presence?.dispose()
    this.presence=undefined
    this.lastTavern=null
    this.lastMove=undefined
    this.ui?.dispose()
    this.scene?.dispose()
    this.root?.remove()
    this.mountAbort = this.stageAbort = undefined
    this.ctx = undefined
    this.root = undefined
    this.canvas = undefined
    this.ui = undefined
    this.scene = undefined
    this.sceneJob = this.gateJob = undefined
    this.preloadStarted = false
    this.hallMounted = false
    this.tableFocus = null
    this.hoverSlot = null
    this.pointerDown = undefined
  }

  dispose() { this.unmount() }

  private ensureCurrent(root: HTMLElement, signal: AbortSignal) {
    if (signal.aborted || root !== this.root) throw new DOMException('酒馆页面已关闭', 'AbortError')
  }

  private loadScene(): Promise<TavernScene> {
    if (this.scene) return Promise.resolve(this.scene)
    if (this.sceneJob) return this.sceneJob
    const root = this.root
    const canvas = this.canvas
    const ctx = this.ctx
    if (!root || !canvas || !ctx) return Promise.reject(new Error('酒馆界面尚未挂载'))
    const controller = this.stageAbort = new AbortController()
    const job = (async () => {
      const {createTavernScene} = await import('./tavern-scene/index.mjs')
      this.ensureCurrent(root, controller.signal)
      const scene = await createTavernScene(canvas, ctx.services, {
        signal: controller.signal,
        entering: () => this.phase==='preparing',
        avatar: this.avatar,
        onMove: () => {
          if (this.ctx && this.canWalk()) void this.voice.move(this.ctx, this.avatar)
        },
        firstVisit: needsWelcome(ctx.services),
        undead: this.defense?.faction === 'undead',
      })
      if (controller.signal.aborted || this.root !== root) {
        scene.dispose()
        this.ensureCurrent(root, controller.signal)
      }
      this.scene = scene
      scene.resize()
      return scene
    })()
    this.sceneJob = job
    // Only evict the promise that actually failed. Retrying must create a
    // fresh renderer, rather than re-use a failed preparation.
    void job.catch(() => {
      if (this.sceneJob === job) this.sceneJob = undefined
    })
    return job
  }

  private finishHallView(root: HTMLElement, scene: TavernScene) {
    scene.enterHall()
    // Continue the original encounter, or start one for a direct return.
    void this.defense?.showTable().catch(error => {
      if (this.root === root) this.reportTableError(error)
    })
    // The last lift frame has already submitted the hall with the avatar.
    if (this.phase !== 'lifting') {
      scene.setAvatar(this.avatar)
      if (this.tableFocus !== null) scene.focusTable(this.tableFocus)
      scene.resize()
      scene.tick(performance.now())
    }
    root.dataset.scene = 'ready'
    this.ui?.hallReady()
  }

  private reportTableError(error: unknown) {
    console.error('中央观战模拟中断', error)
    this.notice('中央沙盘暂时无法播放，其他桌位仍可使用。')
  }

  private setPhase(phase: Phase) {
    const previous = this.phase
    this.phase = phase
    if (!this.root) return
    this.root.dataset.phase = phase
    // Preparing may last several seconds. Wait for liftFromTable's first
    // rendered frame, or start directly in the hall on a skipped lift.
    const ctx = this.ctx
    if (ctx && (phase === 'intro' || phase === 'lifting' || (phase === 'hall' && previous !== 'lifting'))) {
      ctx.services.syncMenuMusic?.(ctx.state.mainMenuWeather, true, true, phase)
    }
    if (phase === 'title') {
      ctx?.services.syncMenuMusic?.(ctx.state.mainMenuWeather, false, true)
      this.root.dataset.bootGate = 'locked'
    } else if (this.root.dataset.bootGate) {
      this.root.querySelector('.home-boot-gate')?.remove()
      delete this.root.dataset.bootGate
    }
    this.root.querySelector<HTMLElement>('.craft-home-welcome')!.hidden = phase === 'hall' || phase === 'failed' || phase === 'title'
    this.root.querySelector<HTMLElement>('.craft-gate')!.hidden = phase !== 'preparing' && phase !== 'failed'
  }

  private async enter(): Promise<void> {
    if (!this.root || !this.mountAbort || this.gateJob || this.phase === 'hall') return
    const root = this.root
    const signal = this.mountAbort.signal
    this.ctx?.services.playSound('nav')
    this.notice('')
    this.setPhase('preparing')
    const status = root.querySelector<HTMLElement>('.craft-gate-status')!
    status.classList.remove('failed')
    status.querySelector('span')!.textContent = '正在载入酒馆'
    status.querySelector<HTMLElement>('.craft-gate-actions')!.hidden = true
    const detail = status.querySelector<HTMLElement>('.craft-gate-detail')!
    detail.hidden = true
    detail.textContent = ''
    const show = (async () => {
      let failedStage = '准备酒馆场景'
      try {
        const scene = await this.loadScene()
        this.ensureCurrent(root, signal)
        const host = this.battlefield
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        // Keep the current live view right up to the first table frame.
        if (host && !reduced && !root.dataset.battlefieldFailed) {
          await host.firstFrame
          this.ensureCurrent(root, signal)
          if (!root.dataset.battlefieldFailed) {
            failedStage = '从战场抬升至酒馆'
            this.prepareDock()
            const flight = scene.liftFromTable(host.element, (scale, pitch, center) => {
              if (root.dataset.battlefieldFailed) return false
              host.tick({...this.battleFrame(performance.now()),
                // The miniature raises the landing pad and the command
                // centre. Frame 22 units south of its (710, 256) origin.
                panYaw: (468 - 710) * center / 165, pointerY: (290 - 278) * center / 10,
                tableView: {scale, pitch}})
              return true
            })
            this.setPhase('lifting')
            root.dataset.scene = 'ready'
            const services=this.ctx?.services
            try { await flight }
            finally { services?.syncTavernRift?.(null,scene.liftDuration) }
            this.ensureCurrent(root, signal)
          }
        }
        failedStage = '显示大厅菜单'
        this.stopBattlefield()
        this.finishHallView(root, scene)
        this.setPhase('hall')
        openedOnce = true
        this.mountHall()
      } catch (error) {
        if (signal.aborted || this.root !== root) return
        this.resetStage()
        this.stopBattlefield()
        this.setPhase('failed')
        status.classList.add('failed')
        status.querySelector('span')!.textContent = '酒馆载入失败，重试或打开菜单'
        const message = error instanceof Error ? error.message : String(error)
        detail.textContent = failedStage + ' · ' + message.slice(0, 240)
        detail.hidden = false
        status.querySelector<HTMLElement>('.craft-gate-actions')!.hidden = false
        console.error('酒馆载入失败 · ' + failedStage, error)
      }
    })()
    this.gateJob = show
    try { await show } finally {
      if (this.gateJob === show) this.gateJob = undefined
    }
  }

  private resetStage() {
    this.stageAbort?.abort()
    this.scene?.dispose()
    this.scene = undefined
    this.sceneJob = undefined
    delete this.root?.dataset.scene
    // A WebGL context may still be associated with the old canvas. A
    // retry uses a new canvas with the same lifecycle and hit handler.
    if (this.canvas && this.root && this.mountAbort) {
      const old = this.canvas
      const replacement = this.canvas = document.createElement('canvas')
      replacement.className = old.className
      replacement.setAttribute('aria-label', '三维酒馆')
      old.replaceWith(replacement)
      this.bindCanvas(replacement, this.mountAbort.signal)
    }
  }

  private showStageFailure(error: unknown) {
    console.error('酒馆三维场景载入失败', error)
    this.useFallback()
  }

  private useFallback() {
    if (!this.root) return
    this.resetStage()
    this.defense?.dispose()
    // Only show a still after an actual failure. Normal entry keeps the
    // live battle on screen until the renderer has the full hall ready.
    const fallback = new Image()
    fallback.className = 'craft-home-fallback'
    fallback.alt = ''
    fallback.src = hallArt
    this.canvas?.before(fallback)
    this.setPhase('hall')
    openedOnce = true
    this.mountHall()
    this.ui?.setFolded(false)
    this.notice('当前显示酒馆概念图，菜单功能仍可使用。')
  }

  private prepareDock() {
    if (!this.root || !this.ctx || this.ui) return
    const container = this.root.querySelector<HTMLElement>('.craft-home-interface')!
    this.ui = new TavernUI(container, {
      context: () => this.ctx!,
      onPerson:id=>this.social?.openPerson(id),
      onTableFocus: index => {
        if (this.tableFocus === 14) this.notice('')
        this.tableFocus = index
        this.scene?.focusTable(index)
      },
      onAvatarChange: avatar => {
        if (avatar !== this.avatar) this.stopWalking()
        this.avatar = avatar
        this.scene?.setAvatar(avatar)
      },
      onKeeper: cue => {
        this.stopWalking()
        this.scene?.welcome(cue)
      },
    })
    this.ui.prepareDock()
    this.syncFullscreen()
  }

  private mountHall() {
    if (!this.root || !this.ctx || this.hallMounted) return
    this.prepareDock()
    this.hallMounted = true
    this.ui?.mount()
    if(this.ui && this.ctx.services.multiplayer?.tavern){
      const mp=this.ctx.services.multiplayer
      this.presence=new TavernPresence(mp.tavern!,()=>({
        id:'local',name:mp.getState().playerName||'指挥官',avatar:this.avatar,
      }))
      this.social=new TavernSocial(this.ui.socialMount,{
        tavern:this.presence,
        context:()=>this.ctx!,
        blocked:()=>this.phase!=='hall'||!!this.root?.parentElement?.inert||!this.ui?.registered||!!this.ui?.modalOpen||
          !!this.ctx?.state.settingsOpen||!!this.ctx?.state.guideOpen||!!this.ctx?.state.busy,
        stopWalking:()=>this.stopWalking(),
        joinRoom:code=>this.ui?.openPublicRoom(code),
      })
    }
    if(this.scene&&this.root.dataset.scene==='ready')this.ui?.hallReady()
  }

  private notice(message: string) {
    const status = this.root?.querySelector<HTMLElement>('.craft-home-notice')
    if (!status) return
    status.textContent = message
    status.hidden = !message
  }

  private canWalk() {
    return this.phase === 'hall' && !this.root?.parentElement?.inert && !!this.scene && this.tableFocus === null &&
      !this.ui?.modalOpen && !this.social?.modalOpen && !this.ctx?.state.settingsOpen && !this.ctx?.state.guideOpen &&
      !this.ctx?.state.busy && !document.hidden
  }

  private stopWalking() {
    this.movement.clear()
    this.scene?.stopMoving()
    this.voice.stop()
  }

  private steer() {
    const key = (a:string, b:string) => Number(this.movement.has(a) || this.movement.has(b))
    this.scene?.steer(key('KeyD','ArrowRight') - key('KeyA','ArrowLeft'),
      key('KeyS','ArrowDown') - key('KeyW','ArrowUp'))
  }

  private startWalking() {
    if (this.root) this.root.dataset.stepped = 'true'
    this.ui?.setFolded(true)
  }

  private syncFullscreen() {
    const btn = this.root?.querySelector<HTMLButtonElement>('[data-hall-fullscreen]')
    if (!btn) return
    btn.hidden = !document.fullscreenEnabled
    btn.setAttribute('aria-pressed',String(!!document.fullscreenElement))
    const name = document.fullscreenElement ? '退出全屏' : '全屏'
    btn.setAttribute('aria-label',name)
    btn.title = name + ' (F)'
    this.scene?.resize()
  }

  private async toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
      this.ctx?.services.playSound('click')
    } catch {
      this.ctx?.services.playSound('error')
      this.notice('当前窗口未允许全屏。')
    }
  }

  private bindEvents(root: HTMLElement, canvas: HTMLCanvasElement, signal: AbortSignal) {
    this.bindCanvas(canvas, signal)
    const highlight = (target?:string,slot:number|null=null) => {
      this.hoverSlot=slot
      const shelf=target==='bookshelf'
      root.toggleAttribute('data-shelf-hover',shelf)
      this.scene?.highlightShelf(shelf)
      const deck=target==='gramophone'
      root.toggleAttribute('data-record-hover',deck)
      this.scene?.highlightGramophone(deck)
    }
    root.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return
      const target=e.target as Element
      if(!this.canWalk())return highlight()
      const hit=target===this.canvas?this.scene?.hitTest(e.clientX,e.clientY):null
      const pin=target.closest<HTMLElement>('.tv-pin[data-slot]')
      highlight(hit?.kind??(target.closest('.tv-bookshelf')?'bookshelf':target.closest('.tv-record-pin')?'gramophone':undefined),
        hit?.kind==='table'?hit.index:pin?Number(pin.dataset.slot):null)
    }, {signal})
    root.addEventListener('pointerleave', () => highlight(), {signal})
    window.addEventListener('blur', () => {highlight();this.stopWalking()}, {signal})
    document.addEventListener('visibilitychange', () => this.stopWalking(), {signal})
    document.addEventListener('fullscreenchange', () => this.syncFullscreen(), {signal})
    window.addEventListener('keyup', e => {
      if (this.movement.delete(e.code)) this.steer()
    }, {signal})
    root.addEventListener('click', event => {
      if (this.phase === 'title' || this.phase === 'intro') {
        event.preventDefault()
        this.advanceWelcome()
        return
      }
      const button = (event.target as Element).closest<HTMLButtonElement>('button:not(:disabled)')
      const ctx = this.ctx
      if (!button || !ctx) return
      if (button.hasAttribute('data-craft-retry')) {
        void this.enter()
        return
      }
      if (button.hasAttribute('data-craft-fallback')) {
        this.useFallback()
        return
      }
      if (ctx.state.busy || this.phase !== 'hall') return
      if (button.hasAttribute('data-hall-fullscreen')) void this.toggleFullscreen()
      if (button.dataset.action === 'start') void this.quickStart(ctx)
      if (button.dataset.action === 'frontier') {
        const url = new URL(location.href)
        ctx.services.playSound('nav')
        url.search = '?mode=frontier-defense'
        if (ctx.services.isMuted()) url.searchParams.set('muted','1')
        location.href = url.href
      }
    }, {signal})
    window.addEventListener('keydown', e => {
      if (!this.ctx || e.isComposing || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (this.ctx.state.settingsOpen || this.ctx.state.guideOpen || this.social?.modalOpen) return
      if (this.phase === 'hall' && !this.ui?.modalOpen && !this.ctx.state.busy &&
          !(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable=true]')) {
        if (this.canWalk() && /^(Key[WASD]|Arrow(Up|Left|Down|Right))$/.test(e.code)) {
          e.preventDefault()
          if (!e.repeat) {
            this.startWalking()
            this.movement.add(e.code)
            this.steer()
          }
          return
        }
        if (!e.repeat && e.code === 'KeyF' && document.fullscreenEnabled) void this.toggleFullscreen()
        if (!e.repeat && e.code === 'KeyH') this.ui?.toggleMenu()
        if (!e.repeat && e.key === 'Escape') this.stopWalking()
      }
      if (e.repeat) return
      if (this.phase === 'title') {
        if (/^F\d+$/i.test(e.key) || ['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        this.advanceWelcome()
      } else if (this.phase === 'intro' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        this.advanceWelcome()
      } else if (this.phase === 'hall' && e.key === 'Escape' && !this.ui?.modalOpen && this.tableFocus !== null) {
        if (this.tableFocus === 14) this.notice('')
        this.ui?.leaveTableView()
      }
    }, {signal})
  }

  private bindCanvas(canvas: HTMLCanvasElement, signal: AbortSignal) {
    canvas.addEventListener('wheel', e => {
      if (!this.canWalk() || e.ctrlKey || e.metaKey) return
      this.hoverSlot=null
      e.preventDefault()
      this.scene?.zoomBy(e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? canvas.clientHeight : 1))
    }, {signal,passive:false})
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || this.phase !== 'hall') return
      this.pointerDown = {x: e.clientX, y: e.clientY, id: e.pointerId}
    }, {signal})
    canvas.addEventListener('pointercancel', () => { this.pointerDown = undefined }, {signal})
    canvas.addEventListener('pointerup', e => {
      const press = this.pointerDown
      this.pointerDown = undefined
      if (!press || press.id !== e.pointerId || Math.hypot(e.clientX-press.x,e.clientY-press.y)>8 ||
          this.phase !== 'hall' || this.ui?.modalOpen || this.social?.modalOpen || this.ctx?.state.settingsOpen || this.ctx?.state.guideOpen) return
      const hit = this.scene?.hitTest(e.clientX, e.clientY)
      if (hit?.kind === 'person')this.social?.openPerson(hit.id)
      else if (hit?.kind === 'floor' && this.canWalk()) {
        this.movement.clear()
        this.startWalking()
        this.scene?.walkTo(hit)
      } else if (hit?.kind === 'bookshelf') this.ui?.openCampaign()
      else if (hit?.kind === 'gramophone') this.ui?.openJukebox()
      else if (hit?.kind === 'host') this.ui?.openWorkshop()
      else if (hit?.kind === 'table') {
        if (hit.index === 14) {
          this.ctx?.services.playSound('popup')
          this.ui?.clearInspection()
          this.tableFocus = 14
          this.scene?.focusTable(14)
          const foe = this.defense?.faction === 'undead' ? '亡灵' : '虫群'
          this.notice('星际人族 vs ' + foe + ' · Esc 返回全景')
        } else this.ui?.selectTable(hit.index)
      }
    }, {signal})
  }

  private async quickStart(ctx: UIPageContext) {
    ctx.patchState({busy: true})
    ctx.services.playSound('play')
    try {
      await ctx.services.quickStart()
      await ctx.navigate('battle')
    } catch (error) {
      ctx.services.playSound('error')
      this.notice('快速训练未能开始：' + (error instanceof Error ? error.message : String(error)))
    } finally {
      ctx.patchState({busy: false})
    }
  }
}
