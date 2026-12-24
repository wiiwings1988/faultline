import {D, mapSize, type Entity, type Pos} from '../../domain/shared.ts'
import type {ConsoleView} from '../console.ts'
import {glyph} from './glyphs.ts'
import {tutorialCue} from './tutorial-cue.ts'

export type TutorialOptions = {
  project(entity: Entity): Pos & {ellipse?: Pos & {rx: number, ry: number, onPad?: boolean}}
}
type Cue = ReturnType<typeof tutorialCue>

function keycaps(element: HTMLElement, text: string): void {
  const parts = text.split(/\[([^\]]+)\]/g)
  element.replaceChildren(...parts.map((part, i) => {
    if (i % 2 === 0) return part
    const key = document.createElement('kbd')
    if (part === '左键' || part === '右键') key.dataset.mouse = part === '左键' ? 'left' : 'right'
    key.textContent = part
    return key
  }))
}

export class TutorialPanel {
  private readonly root = document.createElement('aside')
  private readonly marker = document.createElement('div')
  private readonly card: HTMLElement
  private readonly open: HTMLButtonElement
  private readonly radar: HTMLCanvasElement
  private highlight?: HTMLElement
  private counter?: HTMLElement
  private signature = ''
  private markerKey = ''
  private viewport = ''
  private fieldBottom = 0
  private anchor?: {node: HTMLElement, box: DOMRect}
  private lastFrame?: ConsoleView['frame']
  private lastLesson?: ConsoleView['tutorial']
  private lastInput = ''
  private cue?: Cue
  private renderedCue?: Cue
  private lastX = NaN
  private lastY = NaN

  constructor(private host: HTMLElement, private options?: TutorialOptions) {
    this.radar = host.querySelector('#minimap')!
    this.root.className = 'match-tutorial'
    this.root.hidden = true
    this.root.setAttribute('aria-label', '新手引导')
    this.root.innerHTML = `
      <button class="lesson-open" data-action="tutorial:toggle" aria-label="展开新手引导" hidden>${glyph('help')}新手引导</button>
      <section>
        <div class="lesson-tools">
          ${glyph('army')}新手引导 <b></b>
          <button data-action="tutorial:skip" title="结束教学，以后不再显示">跳过引导</button>
          <button data-action="tutorial:toggle" aria-label="收起新手引导">收起</button>
        </div>
        <div class="lesson-track" aria-hidden="true"></div>
        <div role="status" aria-atomic="true"><strong></strong><small></small><p></p></div>
      </section>`
    this.card = this.root.querySelector('section')!
    this.open = this.root.querySelector('.lesson-open')!
    this.marker.className = 'lesson-marker'
    this.marker.setAttribute('aria-hidden', 'true')
    this.marker.hidden = true
    this.marker.innerHTML = `<i></i><span><b></b><em></em></span>
      <svg viewBox="0 0 24 30"><path d="M2 2 L21 15 L13 16 L18 26 L13 28 L8 18 L2 24 Z"/></svg>`
    host.append(this.marker, this.root)
  }

  private point(action?: string): void {
    // The command deck and group rail rebuild their buttons independently.
    if (this.highlight?.isConnected && this.highlight.dataset.action === action) return
    this.highlight?.classList.remove('lesson-focus')
    this.highlight = action ? this.host.querySelector<HTMLElement>(
      `:is(.hud-actions,.hud-left-rail,.hud-groups,.extra-groups) [data-action="${action}"]`,
    ) ?? undefined : undefined
    this.highlight?.classList.add('lesson-focus')
  }

  private resource(v: ConsoleView, cue?: Cue): void {
    const id = cue?.resource
    if (this.counter && this.counter.id !== 'hud-' + id + '-box') {
      delete this.counter.dataset.lessonResource
      this.counter = undefined
    }
    if (!id) return
    this.counter ??= this.host.querySelector<HTMLElement>('#hud-' + id + '-box')!
    const name = id === 'gas' ? '瓦斯' : id === 'pop' ? '已用人口 / 上限' : v.scenario === 'sc2' ? '晶矿' : '辉晶'
    const text = cue?.receipt ? name + ' +' + cue.receipt : name
    if (this.counter.dataset.lessonResource !== text) this.counter.dataset.lessonResource = text
  }

  private bounds(node: HTMLElement): DOMRect {
    if (this.anchor?.node !== node || !this.anchor.box.width) {
      this.anchor = {node, box: node.getBoundingClientRect()}
    }
    return this.anchor.box
  }

  private mark(v: ConsoleView, cue: Cue): void {
    const e = cue.target
    const projection = e && this.options?.project(e)
    let point: Pos | undefined = projection
    let radar = cue.radar
    let label = cue.label ?? (e ? D[e.kind].name : '')
    let click = cue.mouse
    let kind = 'field'
    const viewport = innerWidth + '/' + innerHeight + '/' + this.host.dataset.relief + '/' + v.frame.map
    if (!this.fieldBottom || viewport !== this.viewport) {
      this.viewport = viewport
      this.anchor = undefined
      this.fieldBottom = this.host.querySelector('.hud-deck')!.getBoundingClientRect().top
    }
    // The same spot can be off screen after a pan. A minimap click recentres
    // the view without selecting anything or sending an order in neutral mode.
    if (point && e && (point.x < 20 || point.x > innerWidth - 20 || point.y < 60 || point.y > this.fieldBottom)) {
      if (!v.mode || v.mode.startsWith('menu:') || v.mode.startsWith('build:')) {
        radar = e
        label = '查看' + label
        click = 'left'
      }
      point = undefined
    }
    if (radar) {
      const box = this.bounds(this.radar)
      const size = mapSize(v.frame.map)
      point = {x: box.left + box.width * radar.x / size.width, y: box.top + box.height * radar.y / size.height}
      kind = 'radar'
    } else if (!e && this.highlight) {
      const box = this.bounds(this.highlight)
      if (box.width && box.height) point = {x: box.right - 7, y: box.bottom - 8}
      kind = 'button'
      click = 'left'
    }
    if (!point) {
      this.root.classList.remove('lesson-right')
      if (!this.marker.hidden) this.marker.hidden = true
      return
    }
    let rx = 15, ry = 15, aimX = 0, aimY = 0
    if (kind === 'field' && e?.team === 0 && D[e.kind].building && this.options) {
      // The cursor stays on the original pick point, even for asymmetric roofs.
      const ellipse = projection?.ellipse
      const footprint = D[e.kind].r * innerWidth / v.view.w
      rx = ellipse?.onPad ? Math.ceil(ellipse.rx) : Math.ceil(Math.max(24, footprint * 1.22, (ellipse?.rx ?? 0) * 1.05) + 8)
      ry = ellipse?.onPad ? Math.ceil(ellipse.ry) : Math.ceil(Math.max(16, footprint * .85, (ellipse?.ry ?? 0) * 1.05) + 8)
      const center = ellipse ?? {x: point.x, y: point.y - footprint * .4}
      aimX = Math.round(point.x - center.x)
      aimY = Math.round(point.y - center.y)
      point = center
      kind = ellipse?.onPad ? 'pad' : 'building'
    }
    const margin = this.root.classList.contains('lesson-right') ? 48 : 0
    this.root.classList.toggle('lesson-right', (kind === 'field' || kind === 'building' || kind === 'pad') &&
      point.x - rx < 405 + margin && point.y - ry < 345 + margin && point.x < innerWidth / 2 + margin)
    // The rear edge of the apron can sit behind the roof. Point the label
    // at a visible side edge instead, leaving the front access ramp clear.
    const side = kind !== 'pad' ? '' : point.x + rx + 176 < innerWidth ? 'right' : point.x - rx > 176 ? 'left' : ''
    const below = !side && (kind === 'pad' || point.y - ry < 120) && point.y + ry + 52 < this.fieldBottom
    const key = [kind, label, click, point.x > innerWidth - 175, side, below, rx, ry, aimX, aimY].join('|')
    if (key !== this.markerKey) {
      this.markerKey = key
      this.marker.dataset.kind = kind
      this.marker.dataset.mouse = click ?? ''
      this.marker.dataset.side = side
      this.marker.classList.toggle('face-left', point.x > innerWidth - 175)
      this.marker.classList.toggle('below', below)
      this.marker.style.setProperty('--lesson-rx', rx + 'px')
      this.marker.style.setProperty('--lesson-ry', ry + 'px')
      this.marker.style.setProperty('--aim-x', aimX + 'px')
      this.marker.style.setProperty('--aim-y', aimY + 'px')
      this.marker.querySelector('b')!.textContent = !click ? '' : click === 'left' ? '左键' : '右键'
      this.marker.querySelector('em')!.textContent = label
    }
    // Keep subpixel travel at low speeds. Do not add a CSS transition here:
    // the stage has already interpolated the pose against the simulation clock.
    if (point.x !== this.lastX || point.y !== this.lastY) {
      this.lastX = point.x
      this.lastY = point.y
      this.marker.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`
    }
    if (this.marker.hidden) this.marker.hidden = false
  }

  // Resolve the target once before the 3D pass. The HUD positions its
  // pointer after that pass using the very same target and interpolated pose.
  prepare(v: ConsoleView, typing: boolean): Entity | undefined {
    const t = v.tutorial
    if (!t?.current || t.collapsed || v.modal || v.frame.winner !== null || v.production || typing) {
      this.cue = undefined
      this.renderedCue = undefined
      this.lastFrame = undefined
      this.lastLesson = undefined
      this.anchor = undefined
      return
    }
    const input = [v.selectSeq, v.mode, v.hotkeyPreset, v.activeSubgroup, ...v.selection.map(e => e.id)].join('|')
    if (!this.cue || this.lastFrame !== v.frame || this.lastLesson !== t || this.lastInput !== input) {
      if (t.steps !== this.lastLesson?.steps) this.anchor = undefined
      this.lastInput = input
      this.lastFrame = v.frame
      this.lastLesson = t
      this.cue = tutorialCue(v, t)
    }
    const target = this.cue.target
    if (target?.team === 0 && !target.flying && t.bases.includes(target.kind)) return target
  }

  render(v: ConsoleView, typing: boolean): void {
    const t = v.tutorial
    const hidden = !t?.current || !!v.modal || v.frame.winner !== null || !!v.production || typing
    if (this.root.hidden !== hidden) this.root.hidden = hidden
    if (t && this.card.hidden !== t.collapsed) {
      this.card.hidden = t.collapsed
      this.open.hidden = !t.collapsed
    }
    const cue = this.cue
    if (!t?.current || hidden || t.collapsed || !cue) {
      if (!this.highlight && !this.counter && this.marker.hidden) return
      this.point()
      this.resource(v)
      this.root.classList.remove('lesson-right')
      this.marker.hidden = true
      return
    }
    if (this.renderedCue === cue) {
      if (this.highlight && !this.highlight.isConnected) this.point(cue.action)
      this.mark(v, cue)
      return
    }
    this.renderedCue = cue
    const states = t.steps.map(s => t.status[s] ?? (s === t.current ? 'current' : 'pending'))
    const signature = [states, cue.title, cue.instruction, cue.hint].join('|')
    if (signature !== this.signature) {
      this.signature = signature
      const n = t.steps.indexOf(t.current) + 1
      this.card.querySelector('b')!.textContent = n + ' / ' + t.steps.length
      this.card.querySelector('.lesson-track')!.innerHTML = states.map(s => '<i class="' + s + '"></i>').join('')
      this.card.querySelector('strong')!.textContent = cue.title
      keycaps(this.card.querySelector('small')!, cue.hint)
      keycaps(this.card.querySelector('p')!, cue.instruction)
    }
    this.point(cue.action)
    this.resource(v, cue)
    this.mark(v, cue)
  }
}
