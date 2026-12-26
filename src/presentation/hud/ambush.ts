import {HZ} from '../../domain/shared.ts'
import type {HudView} from '../../application/contracts.ts'

// 01E. The viewport receives only a bearing, never a projected firing position.
// Keep the crescent tangent to its edge and rotate the chevrons within it.
export class AmbushEdges {
  private readonly svg: SVGSVGElement
  private readonly rail: HTMLElement
  private signature = ''
  private cachedW = 0
  private cachedH = 0
  private cachedRailRight = 0
  private readonly resizeObs?: ResizeObserver

  constructor(host: HTMLElement) {
    this.rail = host.querySelector('.hud-left-rail')!
    this.svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
    this.svg.setAttribute('class','ambush-edges')
    this.svg.setAttribute('aria-hidden','true')
    host.append(this.svg)
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => {
        this.cachedW = this.svg.clientWidth
        this.cachedH = this.svg.clientHeight
        this.cachedRailRight = this.rail.hidden ? 0 : this.rail.offsetLeft + this.rail.offsetWidth
      })
      this.resizeObs.observe(this.svg)
      this.resizeObs.observe(this.rail)
    }
  }

  render({frame, view, ambush}: HudView): void {
    if (!ambush?.bearings.length) {
      if (this.signature) this.svg.replaceChildren()
      this.signature = ''
      return
    }
    if (!this.cachedW || !this.cachedH) {
      this.cachedW = this.svg.clientWidth
      this.cachedH = this.svg.clientHeight
      this.cachedRailRight = this.rail.hidden ? 0 : this.rail.offsetLeft + this.rail.offsetWidth
    }
    const w = this.cachedW, h = this.cachedH
    if (!w || !h) return
    const left = this.rail.hidden ? 0 : this.cachedRailRight
    const next = [w,h,left,view.w,view.h,frame.tick,...ambush.bearings.map(b => [b.angle,b.level,b.until])].join()
    if (this.signature === next) return
    this.signature = next
    const scale = Math.max(.55, Math.min(1.28, h / 650))
    const span = 79 * scale
    const groups: string[] = []
    for (const b of ambush.bearings) {
      const dx = Math.cos(b.angle) / view.w, dy = Math.sin(b.angle) / view.h
      const angle = Math.atan2(dy*h, dx*w) * 180 / Math.PI
      const vertical = Math.abs(dx) >= Math.abs(dy)
      const t = .5 / Math.max(Math.abs(dx), Math.abs(dy))
      const edge = vertical ? dx > 0 ? 0 : 180 : dy > 0 ? 90 : -90
      const x = vertical ? (dx > 0 ? w-10 : left+10) : Math.max(span+left, Math.min(w-span, w*(.5+t*dx)))
      const y = vertical ? Math.max(span, Math.min(h-span, h*(.5+t*dy))) : (dy > 0 ? h-10 : 10)
      const alpha = Math.min(1, (b.until-frame.tick) / (.45*HZ))
      const color = b.level === 3 ? '#ff3838' : '#ffae21'
      groups.push(
        `<g transform="translate(${x} ${y}) rotate(${edge}) scale(${scale})" opacity="${alpha}" color="${color}">` +
        '<path fill="currentColor" d="M-23 -78 Q19 0 -23 78 Q9 0 -23 -78Z"/>' +
        `<path transform="translate(-17 0) rotate(${angle-edge})" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="5" d="M-5 -10 5 0 -5 10${b.level >= 2 ? ' M-17 -10 -7 0 -17 10' : ''}"/></g>`,
      )
    }
    this.svg.innerHTML = groups.join('')
  }
}
