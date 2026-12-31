import {isSc2ProtossKind, isSc2ZergKind, SC2_ABILITIES} from '../units/sc2-terran.ts'
import {sc2AbilityCaster,sc2CastState} from './models/sc2-cast/preview.ts'
import {WC3_UNIT_SPECS, isWc3Kind} from '../units/wc3-catalog.ts'
import {D, HZ, isFactionBase, viewerTeamOf, type Entity, type Pos, type Sc2Race} from '../domain/shared.ts'
import {castPointer} from './models/wc3/cast-art.ts'
import {campaignSkillRace,castSkillId,pointTarget,previewSkill,usableSpellTarget} from './models/wc3/cast-preview.ts'
import type {GroupAction} from '../application/contracts.ts'
import type {ConsoleInput} from './console.ts'
import type {FieldCamera} from './stage/camera.mjs'
import {
  getCursorAtlasRevision,
  getCursorCss,
  installHdCursors,
  isTargetingMode,
  resolveBattlefieldCursorKey,
  setEdgeScrollCursor,
  syncBattleCursorTheme,
  type CursorKey,
} from './ui/shared/cursors.ts'

type Picking = (p: Pos) => Entity | undefined
const legacyBindings: Record<string, string> = {
  ' ': 'hq', f1: 'firebat', f2: 'army', f3: 'workers', f4: 'bay', h: 'help', p: 'pause', enter: 'start',
  j: 'alarm', v: 'enemy', b: 'production',
}
const sc2PreventKeys = new Set([
  ' ', 'tab', 'backspace', 'escape', 'enter', 'pause',
  'f1', 'f2', 'f3', 'f4', 'f5', 'f10', 'f11', 'f12', '/', '?',
])
const point = (e: MouseEvent) => ({x: e.clientX, y: e.clientY})
const isBackquoteKey = (e: KeyboardEvent) =>
  e.code === 'Backquote' || e.key === '`' || e.key === '~' || e.key === '·'
const digitFromEvent = (e: KeyboardEvent): string => {
  if (/^\d$/.test(e.key)) return e.key
  const m = /^Digit(\d)$/.exec(e.code)
  return m ? m[1] : ''
}
const UGC_ARROW_EVENTS: Readonly<Record<string, readonly [number, number]>> = {
  arrowleft: [261, 262],
  arrowright: [263, 264],
  arrowdown: [265, 266],
  arrowup: [267, 268],
}

/** Turns device events into selections, camera gestures or typed orders. */
export class BattlefieldInput {
  private pointer: Pos | null = null
  private edgePointer: Pos | null = null
  private edgeOutside = false
  private overBlockedUi = false
  private overTopBarButton = false
  private prevClient: Pos | null = null
  private lastClient: Pos | null = null
  private lastMoveAt = 0
  private pointerDirty = false
  private hoverHit?: Entity
  private hoverTick = -1
  private lastCursorKey?: CursorKey
  private lastCastPointer?: string
  private lastCursorRev = -1
  private pressingButton = -1
  private clickPulseUntil = 0
  private drag?: Pos
  private pan?: Pos
  private lastKey = ''
  private lastTime = 0
  private held = new Set<string>()
  private abort = new AbortController()

  private get port() { return this.desk.port }
  constructor(
    private arena: HTMLCanvasElement,
    private desk: ConsoleInput,
    private camera: FieldCamera,
    private pick: Picking,
    private marquee: HTMLElement,
  ) {
    installHdCursors()
    const options = {signal: this.abort.signal}
    arena.addEventListener('contextmenu', e => e.preventDefault(), options)
    arena.addEventListener('pointerdown', e => this.down(e), options)
    arena.addEventListener('pointermove', e => this.move(e), options)
    arena.addEventListener('pointerup', e => this.up(e), options)
    arena.addEventListener('pointercancel', () => this.clear(), options)
    arena.addEventListener('pointerleave', () => { this.pointer = null; this.hoverHit = undefined }, options)
    window.addEventListener('pointermove', e => this.trackViewportPointer(e), {...options, capture: true})
    window.addEventListener('mousemove', e => this.trackViewportPointer(e), {...options, capture: true})
    document.documentElement.addEventListener('pointerenter', e => this.trackViewportPointer(e), options)
    document.documentElement.addEventListener('mouseenter', e => this.trackViewportPointer(e), options)
    window.addEventListener('pointerdown', e => {
      if (!(e.target as Element | null)?.closest?.('#arena')) {
        this.edgePointer = null
        this.edgeOutside = false
      }
    }, options)
    document.documentElement.addEventListener('pointerleave', e => this.handleViewportLeave(e), options)
    document.documentElement.addEventListener('mouseleave', e => this.handleViewportLeave(e), options)
    window.addEventListener('mouseout', e => {
      if (e.relatedTarget || (e as MouseEvent & {toElement?: Node | null}).toElement) return
      if (e.target instanceof Node && !e.target.isConnected) return
      const vw = window.innerWidth, vh = window.innerHeight
      if (e.clientX <= 28 || e.clientX >= vw - 28 || e.clientY <= 28 || e.clientY >= vh - 28) {
        this.handleViewportLeave(e)
      }
    }, options)
    window.addEventListener('resize', () => this.dropOutsideEdge(), options)
    arena.addEventListener('wheel', e => {
      e.preventDefault()
      if (!this.desk.shelled && !this.port.modal) camera.zoom(point(e), e.deltaY)
    }, {...options, passive: false})
    // Intercept Enter in capture phase during active play so a focused #gm-toggle or
    // stray toolbar button never hijacks Enter to pop open the GM menu instead of the cheat bar.
    window.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing || this.desk.shelled || !this.port.ready) return
      // Keep plain Enter as Start while waiting for the first order.
      if ((!this.port.playing && !e.shiftKey && !e.ctrlKey && !e.metaKey) || this.port.modal || this.port.frame.winner !== null) return
      const active = (e.target as Element | null) ?? document.activeElement
      if (active?.matches?.('input,select,textarea')) return
      if (active?.closest?.('#gm-panel:not([hidden]),.hud-modal:not([hidden]),.hud-guard-host:not([hidden]),.hud-cheat-bar:not([hidden]),.match-tutorial button')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      const forcedScope = (e.ctrlKey || e.metaKey)
        ? 'allies'
        : (e.shiftKey && this.port.playing)
          ? 'all'
          : undefined
      if (!e.repeat) this.desk.openCheatBar(forcedScope)
    }, {...options, capture: true})
    window.addEventListener('keydown', e => this.key(e), options)
    window.addEventListener('keyup', e => {
      const key = e.key.toLowerCase()
      if (key==='shift' && e.shiftKey) return
      if (key==='shift') this.port.releaseQueuedTarget?.()
      const wasHeld = this.held.delete(key)
      if (wasHeld && Object.hasOwn(UGC_ARROW_EVENTS, key) && this.port.frame?.campaign?.missionId.startsWith('wc3_ugc:')) {
        this.port.callMercenary?.('ugc:key:' + UGC_ARROW_EVENTS[key][1])
      }
      if (this.port.scenario === 'sc2' ? isBackquoteKey(e) : key === 'b') this.desk.releaseProduction(e.timeStamp)
    }, options)
    window.addEventListener('blur', () => this.clear(), options)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.clear(); this.port.pause() }
    }, options)
  }
  private get activeRace(): Sc2Race {
    if (this.port.scenario !== 'sc2') return 'terran'
    const frame = this.port.frame
    if (frame?.playerRace) return frame.playerRace
    if (this.port.playerRace) return this.port.playerRace
    if (frame?.entities) {
      const selfTeam = viewerTeamOf(frame)
      const allies = frame.entities.filter(e => e.team === selfTeam)
      const base = allies.find(e => isFactionBase(e.kind))
      if (base && isWc3Kind(base.kind)) {
        const race = WC3_UNIT_SPECS[base.kind].race
        if (race) return race
      }
      if (allies.some(e => isSc2ZergKind(e.kind))) return 'zerg'
      if (allies.some(e => isSc2ProtossKind(e.kind))) return 'protoss'
    }
    return 'terran'
  }
  get hoverId(): number | undefined {
    return !this.pan && !this.drag ? this.hoverHit?.id : undefined
  }
  get showOrderQueue(): boolean {
    return this.held.has('shift') && !this.desk.open && this.port.scenario==='sc2' && this.port.ready &&
      !this.desk.shelled && !this.port.modal && this.port.frame.winner==null
  }
  private commandCaster(id:string) {
    const group=this.port.activeCastGroup
    const units=this.port.chosen
    return sc2AbilityCaster(group ? units.filter(e=>e.kind===group) : units,id,this.port.frame)
  }
  heroPreview(hovered?:string) {
    if (this.desk.shelled || !this.port.ready || this.port.modal || this.pan) return
    const mode=this.port.mode
    const hover=!isTargetingMode(mode)
    const actionId=hover ? hovered : mode.startsWith('ability:') ? mode.slice(8) : undefined
    if (!actionId) return
    if (Object.hasOwn(SC2_ABILITIES,actionId)) {
      const caster=this.commandCaster(actionId)
      if (caster)return {casterId:caster.id,actionId,hover}
      return
    }
    const caster=this.port.abilityCaster?.(actionId,this.held.has('shift'))
    if (caster && castSkillId(actionId)) return {casterId:caster.id,actionId,hover}
  }
  private cursorCacheKey = ''
  private cursorCacheVal: Pos | null = null

  get cursor(): Pos | null {
    const p = this.pointer
    if (!p) return null
    const cam = this.camera as unknown as {center?: Pos; scale?: number; fit?: boolean; rect?: {left: number; top: number; width: number; height: number}}
    const key = `${p.x}|${p.y}|${cam.center?.x ?? 0}|${cam.center?.y ?? 0}|${cam.scale ?? 0}|${cam.fit ? 1 : 0}|${cam.rect?.width ?? 0}|${cam.rect?.height ?? 0}`
    if (key === this.cursorCacheKey && this.cursorCacheVal) return this.cursorCacheVal
    this.cursorCacheKey = key
    this.cursorCacheVal = this.camera.ground(p)
    return this.cursorCacheVal
  }
  dispose() {
    this.clear()
    this.arena.style.cursor = ''
    this.abort.abort()
  }
  clear() {
    this.port.releaseQueuedTarget?.()
    this.desk.releaseProduction()
    if (this.held.size && this.port.frame?.campaign?.missionId.startsWith('wc3_ugc:')) {
      for (const k of this.held) {
        if (Object.hasOwn(UGC_ARROW_EVENTS, k)) {
          this.port.callMercenary?.('ugc:key:' + UGC_ARROW_EVENTS[k][1])
        }
      }
    }
    this.held.clear()
    this.pointer = null
    this.cursorCacheKey = ''
    this.cursorCacheVal = null
    this.edgePointer = null
    this.edgeOutside = false
    this.overBlockedUi = false
    this.overTopBarButton = false
    this.hoverHit = undefined
    this.pressingButton = -1
    this.clickPulseUntil = 0
    this.pan = this.drag = undefined
    this.marquee.hidden = true
    setEdgeScrollCursor(this.activeRace, 0, 0)
  }
  private dropOutsideEdge() {
    if (!this.edgeOutside) return
    this.edgePointer = null
    this.edgeOutside = false
  }
  private trackViewportPointer(e: MouseEvent) {
    const p = point(e)
    const now = performance.now()
    if (this.lastClient && Math.hypot(p.x - this.lastClient.x, p.y - this.lastClient.y) >= 2) {
      this.prevClient = this.lastClient
      this.lastMoveAt = now
    } else if (!this.lastClient) {
      this.lastMoveAt = now
    }
    this.lastClient = p
    this.edgeOutside = false
    const el = e.target instanceof Element ? e.target : null
    const blockedUi = Boolean(el?.closest('#environment-controls,#gm-panel,.hud-modal,.hud-guard-host,.hud-cheat-bar'))
    this.overBlockedUi = blockedUi
    this.overTopBarButton = Boolean(el?.closest('.hud-top button'))
    if (this.desk.shelled || this.port.modal || this.drag || this.pan || e.buttons !== 0) {
      this.edgePointer = null
      return
    }
    if (blockedUi || el?.closest('.hud-left-rail,.radar-rail')) {
      this.edgePointer = null
      return
    }
    this.edgePointer = p
  }
  private handleViewportLeave(e: MouseEvent) {
    if (e.target instanceof Node && !e.target.isConnected) return
    const targetEl = e.target instanceof Element ? e.target : null
    if (
      this.desk.shelled ||
      this.port.modal ||
      this.drag ||
      this.pan ||
      e.buttons !== 0 ||
      document.hidden ||
      this.overBlockedUi ||
      targetEl?.closest('#environment-controls,#gm-panel,.hud-modal,.hud-guard-host,.hud-cheat-bar')
    ) {
      this.edgePointer = null
      this.edgeOutside = false
      return
    }
    const vw = window.innerWidth, vh = window.innerHeight
    if (vw <= 0 || vh <= 0) return
    const raw = point(e)
    let p = raw.x === 0 && raw.y === 0 && this.lastClient && Math.hypot(this.lastClient.x, this.lastClient.y) > 96
      ? this.lastClient
      : raw
    const rawMinDist = Math.min(p.x, vw - p.x, p.y, vh - p.y)
    // Only project along cursor velocity when the last in-window sample was still deep inside (> 36px from every border)
    // during a fresh fast flick across the 234px bottom HUD or 48px top bar. Never project near-border samples,
    // otherwise slight horizontal hand jitter near the top/bottom border shoots the ray sideways and kills vertical panning.
    if (rawMinDist > 36 && this.prevClient && performance.now() - this.lastMoveAt <= 140) {
      const vx = p.x - this.prevClient.x, vy = p.y - this.prevClient.y
      if (Math.hypot(vx, vy) >= 6) {
        const tx = vx > 0 ? (vw - p.x) / vx : vx < 0 ? -p.x / vx : Infinity
        const ty = vy > 0 ? (vh - p.y) / vy : vy < 0 ? -p.y / vy : Infinity
        const t = Math.min(tx, ty)
        if (Number.isFinite(t) && t > 0 && t <= 28) {
          p = {x: p.x + vx * t, y: p.y + vy * t}
        }
      }
    }
    const dLeft = p.x, dRight = vw - p.x, dTop = p.y, dBottom = vh - p.y
    const minDist = Math.min(dLeft, dRight, dTop, dBottom)
    if (minDist > 96) return
    const safeInset = 20, cornerSnap = 32
    const outLeft = dLeft <= dRight && (dLeft <= cornerSnap || dLeft === minDist)
    const outRight = dRight < dLeft && (dRight <= cornerSnap || dRight === minDist)
    const outTop = dTop <= dBottom && (dTop <= cornerSnap || dTop === minDist)
    const outBottom = dBottom < dTop && (dBottom <= cornerSnap || dBottom === minDist)
    this.edgePointer = {
      x: outLeft ? 0 : outRight ? vw : Math.max(safeInset, Math.min(vw - safeInset, p.x)),
      y: outTop ? 0 : outBottom ? vh : Math.max(safeInset, Math.min(vh - safeInset, p.y)),
    }
    this.overTopBarButton = false
    this.edgeOutside = true
  }
  update(dt: number) {
    const race = this.activeRace
    syncBattleCursorTheme(race)
    if (this.desk.shelled || this.port.modal) {
      this.clear()
      this.applyArenaCursor(`arrow-${race}`)
      return
    }
    if (this.edgeOutside && document.hidden) this.dropOutsideEdge()
    const draggingBox = !!this.drag && !!this.pointer && Math.hypot(this.drag.x - this.pointer.x, this.drag.y - this.pointer.y) >= 6
    let dx = 0, dy = 0
    if (!this.drag && !this.pan) {
      // Edge-scroll strictly at the outer browser viewport perimeter (never at `#arena`'s inner boundary against `.hud-deck`).
      // Top/bottom bands sit inside button-free outer rims so macOS Dock / Menu Bar / window-resize borders never starve dy.
      const vw = window.innerWidth, vh = window.innerHeight
      const p = this.edgePointer ?? this.pointer, keys = this.held
      const mX = 10, mTop = this.overTopBarButton ? 4 : 14, mBottom = 16
      dx = +(keys.has('arrowright') || (!!p && p.x >= vw - mX)) - +(keys.has('arrowleft') || (!!p && p.x <= mX))
      dy = +(keys.has('arrowdown') || (!!p && p.y >= vh - mBottom)) - +(keys.has('arrowup') || (!!p && p.y <= mTop))
    }
    setEdgeScrollCursor(race, dx, dy)

    if (this.pointer && !this.pan && !draggingBox && !dx && !dy) {
      const tick = this.port.frame?.tick ?? -1
      if (this.pointerDirty || tick !== this.hoverTick) {
        this.hoverHit = this.pick(this.pointer)
        this.pointerDirty = false
        this.hoverTick = tick
      }
    } else if (!this.pointer) {
      this.hoverHit = undefined
    }

    const pressed =
      this.pressingButton === 0 ||
      this.pressingButton === 2 ||
      performance.now() < this.clickPulseUntil
    const cursorKey = resolveBattlefieldCursorKey({
      race,
      panning: !!this.pan,
      draggingBox,
      pressed,
      edgeDx: dx,
      edgeDy: dy,
      mode: this.port.mode,
      ground: this.cursor,
      hit: this.hoverHit,
      chosen: this.port.chosen,
      frame: this.port.frame,
    })
    this.applyArenaCursor(cursorKey,this.spellPointer(cursorKey,race))

    if (!this.drag && !this.pan && (dx || dy)) this.camera.pan(dx * dt * 680, dy * dt * 550)
  }
  private spellPointer(key:CursorKey,race:Sc2Race) {
    if (!key.startsWith('target-') || !this.port.mode.startsWith('ability:')) return
    const actionId=this.port.mode.slice(8)
    if (Object.hasOwn(SC2_ABILITIES,actionId)) {
      const caster=this.commandCaster(actionId)
      const state=caster && sc2CastState(caster,actionId,this.port.frame,this.cursor,this.hoverHit)
      if (state)return castPointer(state.race,state.invalid,state.locked,this.port.frame.tick*1000/HZ,state.friendly)
      return
    }
    if (!actionId.startsWith('hero:cast:') && !actionId.startsWith('hero:reveal:'))return
    const caster=this.port.abilityCaster?.(actionId,this.held.has('shift'))
    const skill=caster?.heroView?.actions.find(a=>a.id===actionId)
    const frame=this.port.frame
    const id=caster && skill && previewSkill(caster,skill,frame)
    if (!caster || !skill || !id) return
    const hit=this.hoverHit
    const unit=skill.targeting==='unit'
    const point=unit ? undefined : pointTarget(caster,id,this.cursor,frame,hit,skill.minRange)
    const locked=unit ? usableSpellTarget(caster,skill,id,frame,hit) : !!point && 'resource' in point
    const invalid=unit ? !!hit && !locked : !point
    const friendly=!unit || !!hit && (hit.team===caster.team || !!frame.allyTeams?.includes(hit.team))
    return castPointer(campaignSkillRace(id)??race,invalid,locked,frame.tick*1000/HZ,friendly)
  }
  private applyArenaCursor(key: CursorKey, pointer?:string) {
    const rev = getCursorAtlasRevision()
    if (key === this.lastCursorKey && rev === this.lastCursorRev && pointer===this.lastCastPointer) return
    this.lastCastPointer=pointer
    this.lastCursorKey = key
    this.lastCursorRev = rev
    this.arena.style.cursor = pointer ?? getCursorCss(key)
  }
  private twice(key: string) {
    const now = performance.now(), repeat = key === this.lastKey && now - this.lastTime < 380
    this.lastKey = key
    this.lastTime = now
    return repeat
  }
  private down(e: PointerEvent) {
    if (this.desk.shelled || !this.port.ready || this.port.modal) return
    this.desk.closeCheatBar()
    if (document.activeElement instanceof HTMLElement && !document.activeElement.matches('input,select,textarea')) {
      document.activeElement.blur()
    }
    if (this.desk.open && e.button !== 1) {
      this.desk.close()
      if (e.button === 2) return
    }
    const p = this.pointer = point(e)
    this.pointerDirty = true
    this.arena.setPointerCapture(e.pointerId)
    if (e.button === 1) { e.preventDefault(); this.pan = p; this.applyArenaCursor(`grip-closed-${this.activeRace}`); return }
    if (e.button === 0 || e.button === 2) {
      const wasTargeting = isTargetingMode(this.port.mode)
      this.pressingButton = e.button
      this.clickPulseUntil = performance.now() + 115
      if (!wasTargeting) this.applyArenaCursor(`arrow-click-${this.activeRace}`)
    }
    if (e.altKey && e.button === 2 && !this.port.mode) {
      e.preventDefault()
      this.desk.sendTacticalPing(this.camera.ground(p), 'attack', this.pick(p))
      return
    }
    if (e.button === 2 || this.port.mode) {
      this.port.target(this.camera.ground(p), e.button === 2, e.shiftKey, this.pick(p))
      if (!isTargetingMode(this.port.mode)) this.applyArenaCursor(`arrow-click-${this.activeRace}`)
      return
    }
    this.drag = p
  }
  private move(e: PointerEvent) {
    const end = this.pointer = point(e)
    this.pointerDirty = true
    if (this.pan) {
      this.camera.pan(this.pan.x - end.x, this.pan.y - end.y)
      this.pan = end
    }
    if (this.drag) {
      const a = this.drag, w = Math.abs(a.x - end.x), h = Math.abs(a.y - end.y)
      this.marquee.hidden = w + h < 6
      Object.assign(this.marquee.style, {left: Math.min(end.x, a.x) + 'px', top: Math.min(end.y, a.y) + 'px', width: w + 'px', height: h + 'px'})
    }
  }
  private up(e: PointerEvent) {
    if ((e.buttons & 5) === 0) this.pressingButton = -1
    this.pan = undefined
    this.marquee.hidden = true
    const start = this.drag, end = point(e)
    this.drag = undefined
    if (!start || this.port.modal) return
    const inside = (a: Pos, b: Pos, item: Entity) => {
      const p = this.camera.project(item.x, item.y, 10)
      return (p.x - a.x) * (p.x - b.x) <= 0 && (p.y - a.y) * (p.y - b.y) <= 0
    }
    if (Math.hypot(start.x - end.x, start.y - end.y) > 6) {
      this.port.box(this.port.frame.entities.filter(item => inside(start, end, item)), e.shiftKey, e.altKey)
      return
    }
    const hit = this.pick(end)
    if (e.altKey && !e.shiftKey) {
      this.desk.sendTacticalPing(this.camera.ground(end), 'alert', hit)
      return
    }
    if (!hit) { if (!e.shiftKey) this.port.choose([], false); return }
    const {left, top, right, bottom} = this.camera.rect
    const selfTeam = this.port.frame?.viewerTeam ?? 0
    const same = this.twice('entity' + hit.id) && hit.team === selfTeam && !D[hit.kind].building
    const items = same ? this.port.frame.entities.filter(item => item.team === selfTeam && item.kind === hit.kind &&
      inside({x: left, y: top}, {x: right, y: bottom}, item)) : [hit]
    this.port.choose(items, e.shiftKey)
  }
  private key(e: KeyboardEvent) {
    if (this.desk.shelled || e.isComposing || !this.port.ready) return
    const target = e.target as Element | null
    if (target?.matches?.('input,select,textarea')) return
    if (target?.closest?.('.hud-guard-host:not([hidden])') || document.querySelector('.hud-guard-host:not([hidden])')) return
    if (e.key==='Shift') this.held.add('shift')
    if (target?.closest?.('.match-tutorial button') && ['Enter', ' ', 'Tab'].includes(e.key)) return
    if (this.port.scenario === 'sc2') {
      this.sc2Key(e)
      return
    }
    const key = e.key.toLowerCase(), digit = digitFromEvent(e)
    if ((e.ctrlKey || e.metaKey) && !digit) return
    if (e.altKey && (key === 'a' || key === 'f')) {
      e.preventDefault()
      if (!e.repeat && !this.port.modal) {
        this.desk.use('radar:allies')
      }
      return
    }
    if (e.altKey && key === 'g') {
      e.preventDefault()
      if (!e.repeat && !this.port.modal && this.cursor) {
        this.desk.sendTacticalPing(this.cursor, 'alert', this.hoverHit)
      }
      return
    }
    if (legacyBindings[key] || key.startsWith('arrow') || digit || key === 'escape' || key === 'f11') e.preventDefault()
    if (e.repeat) return
    const use = (id: string) => this.desk.use(id,e.shiftKey)
    if (this.port.modal === 'end') {
      if (key === 'enter') use('restart')
      else if (key === 'f11') use('chat-log')
      else if (key === 'escape') use('close')
      return
    }
    if (this.port.frame.winner !== null && ['escape', 'enter', 'p', 'f11'].includes(key)) {
      use(key === 'enter' ? 'restart' : key === 'f11' ? 'chat-log' : 'score')
      return
    }
    if (this.port.modal) {
      if (key === 'f11' && this.port.modal === 'pause') { use('chat-log'); return }
      if (['escape', 'enter', 'p', 'h', 'f11', ' '].includes(key)) use('close')
      return
    }
    if (key === 'f11') { use('chat-log'); return }
    if (key === 'b') { this.desk.pressProduction(e.timeStamp); return }
    if (key === 'escape') { use(this.desk.open ? 'production' : this.port.mode ? 'clear' : 'pause'); return }
    if (digit) {
      const grpMode: GroupAction = (e.ctrlKey || e.metaKey) ? true : e.shiftKey ? 'append' : false
      const focus = grpMode === false && this.twice(digit)
      if (focus) this.dropOutsideEdge()
      this.desk.group(digit, grpMode, focus)
      return
    }
    if (key.startsWith('arrow')) {
      this.dropOutsideEdge()
      if (!this.held.has(key) && Object.hasOwn(UGC_ARROW_EVENTS, key) && this.port.frame?.campaign?.missionId.startsWith('wc3_ugc:')) {
        this.port.callMercenary?.('ugc:key:' + UGC_ARROW_EVENTS[key][0])
      }
      this.held.add(key)
      return
    }
    if (key === 'enter' && this.port.playing && !this.port.modal && this.port.frame.winner === null) {
      if (this.desk.openCheatBar()) return
    }
    const id = legacyBindings[key] ?? this.desk.view(null).actions.find(item => item.key === key.toUpperCase())?.id
    if (id) use(id)
  }

  private sc2Key(e: KeyboardEvent) {
    const key = e.key.toLowerCase()
    const digit = digitFromEvent(e)
    const hasCtrl = e.ctrlKey || e.metaKey
    const backquote = isBackquoteKey(e)
    const space = key === ' ' || e.code === 'Space'
    if (hasCtrl && !digit && key !== 'f1') return
    if (e.altKey && (key === 'a' || key === 'f')) {
      e.preventDefault()
      if (!e.repeat && !this.port.modal) {
        this.desk.use('radar:allies')
      }
      return
    }
    if (e.altKey && key === 'g') {
      e.preventDefault()
      if (!e.repeat && !this.port.modal && this.cursor) {
        this.desk.sendTacticalPing(this.cursor, 'alert', this.hoverHit)
      }
      return
    }
    if (e.altKey && !digit && !space) return
    if (sc2PreventKeys.has(key) || backquote || space || key.startsWith('arrow') || digit) {
      e.preventDefault()
    }
    if (e.repeat) return
    const use = (id: string) => this.desk.use(id,e.shiftKey)

    if (this.port.modal === 'end') {
      if (key === 'enter') use('restart')
      else if (key === 'f11') use('chat-log')
      else if (key === 'escape' || key === 'f10') use('close')
      return
    }
    if (this.port.frame.winner !== null && (key === 'escape' || key === 'enter' || key === 'f10' || key === 'f11' || key === 'pause')) {
      use(key === 'enter' ? 'restart' : key === 'f11' ? 'chat-log' : 'score')
      return
    }
    if (this.port.modal) {
      if (key === 'f12' && this.port.modal === 'pause') { use('help'); return }
      if (key === 'f11' && this.port.modal === 'pause') { use('chat-log'); return }
      if (this.port.modal === 'chat-log' && (key === 'f11' || key === 'escape')) { use('close'); return }
      if (this.port.modal === 'chat-log' && key === 'f10') { use('battle-menu'); return }
      if (['escape', 'f10', 'pause'].includes(key)) { use('close'); return }
      if (this.port.modal === 'help' && (key === 'f12' || key === 'enter' || space || key === '/' || key === '?')) {
        use('close')
      }
      return
    }

    if (backquote) { this.desk.pressProduction(e.timeStamp); return }
    if (key === 'escape') {
      use(this.port.mode ? 'clear' : this.desk.open ? 'production' : 'pause')
      return
    }
    if (digit) {
      const grpMode: GroupAction = hasCtrl ? 'save' : e.altKey ? 'steal' : e.shiftKey ? 'append' : 'select'
      const focus = grpMode === 'select' && this.twice('digit' + digit)
      if (focus) this.dropOutsideEdge()
      this.desk.group(digit, grpMode, focus)
      return
    }
    if (key.startsWith('arrow')) {
      this.dropOutsideEdge()
      if (!this.held.has(key) && Object.hasOwn(UGC_ARROW_EVENTS, key) && this.port.frame?.campaign?.missionId.startsWith('wc3_ugc:')) {
        this.port.callMercenary?.('ugc:key:' + UGC_ARROW_EVENTS[key][0])
      }
      this.held.add(key)
      return
    }
    if (key === 'tab') { this.dropOutsideEdge(); this.desk.cycleTabOrSubgroup(e.shiftKey); return }
    if (key === 'f1') { this.dropOutsideEdge(); use(hasCtrl ? 'all_idle_workers' : 'idle_worker'); return }
    if (key === 'f2') {
      const focus = this.twice('f2')
      if (focus) this.dropOutsideEdge()
      use(focus ? 'army_focus' : 'army')
      return
    }
    if (key === 'f3') { this.dropOutsideEdge(); use('workers'); return }
    if (key === 'f4') { this.dropOutsideEdge(); use('bay'); return }
    if (key === 'f5') { this.dropOutsideEdge(); use('enemy'); return }
    if (key === 'f10' || key === 'pause') { use('pause'); return }
    if (key === 'f11') { use('chat-log'); return }
    if (key === 'f12' || key === '?' || key === '/') { use('help'); return }
    if (key === 'backspace') { this.dropOutsideEdge(); use('hq'); return }
    if (space) { this.dropOutsideEdge(); use(e.altKey ? 'hq' : 'space_jump'); return }
    if (key === 'enter') {
      if (this.port.playing && !this.port.modal && this.port.frame.winner === null && this.desk.openCheatBar()) return
      use('start')
      return
    }

    // Cancel the targeting cursor before considering a building's queue.
    if (key === 'x' && this.port.mode) { use('clear'); return }
    const actions = this.desk.view(null).actions
    const letter = key.toUpperCase()
    // Only consume Shift as a modifier when the current card binds the chord.
    const shifted = e.shiftKey ? actions.find(item => item.key === 'Shift+' + letter) : undefined
    let id = shifted?.id ?? actions.find(item => item.key === letter)?.id
    if (!id && key === 'm') id = actions.find(item => item.id === 'move')?.id
    if (id) use(id)
  }
}
