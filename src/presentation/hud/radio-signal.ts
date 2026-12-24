import type {WebGLRenderer} from 'three'
import type {Sc2Race} from '../../domain/shared.ts'
import {RadioGlass} from './radio-glass.mjs'

type Contact = {
  readonly id: number
  readonly key: string
  readonly team: number
  readonly race: Sc2Race
  readonly speaking: boolean
  readonly time: number
}

// One receiver on the existing portrait canvas. Start the connection when
// the selected rig is first painted, never while its pack is still loading.
export class RadioSignal {
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  private readonly resize: ResizeObserver
  private glass?: RadioGlass
  private previous?: Contact
  private connected = 0
  private answered = 0
  private aspect = .8
  private disabled = false
  private needsLayout = true
  private minimal = false

  constructor(private readonly host: HTMLElement) {
    this.resize = new ResizeObserver(() => { this.needsLayout = true })
    this.resize.observe(host)
  }

  get dirty(): boolean {
    return !this.disabled && (this.needsLayout || this.minimal !== this.reduced.matches)
  }

  clear(): void {
    if (this.previous) delete this.host.dataset.receiver
    this.previous = undefined
  }

  present(renderer: WebGLRenderer, contact: Contact, paint: () => void): void {
    if (this.disabled) return paint()
    const {id, key, team, race, time, speaking} = contact
    const prev = this.previous
    const changed = !prev || id !== prev.id || key !== prev.key ||
      team !== prev.team || race !== prev.race || time < prev.time
    if (changed) {
      this.connected = time
      this.host.dataset.receiver = race
    }
    if (changed || (speaking && !prev?.speaking)) this.answered = time
    this.previous = contact
    if (this.needsLayout) {
      // Use the visible glass, not the full 4:5 texture. Object-fit crops
      // the sides of the taller Zerg socket and the top of the square one.
      const {clientWidth, clientHeight} = this.host
      if (clientWidth && clientHeight) this.aspect = clientWidth / clientHeight
      this.needsLayout = false
    }
    this.minimal = this.reduced.matches
    const clock = this.minimal ? 0 : time
    const age = this.minimal ? 1 : time - this.connected
    const speech = this.minimal ? 0 : time - this.answered
    let drawingUnit = false
    try {
      const glass = this.glass ??= new RadioGlass(renderer)
      glass.present(renderer, () => {
        drawingUnit = true
        paint()
        drawingUnit = false
      }, race, this.aspect, clock, age, speaking, speech)
    } catch (error) {
      // A failed model belongs to the existing per-unit fallback.
      if (drawingUnit) throw error
      this.disabled = true
      this.clear()
      this.glass?.dispose()
      this.glass = undefined
      console.warn('通讯玻璃效果不可用，恢复原头像', error)
      paint()
    }
  }

  dispose(): void {
    this.clear()
    this.resize.disconnect()
    this.glass?.dispose()
  }
}
