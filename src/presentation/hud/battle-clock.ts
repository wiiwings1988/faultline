import {DAY_PHASE_PRESETS, HZ, dayCycleAt, nightAt, type DayCycleState, type Frame} from '../../domain/shared.ts'
import {glyph} from './glyphs.ts'
import {periodAt} from '../day-periods.ts'

type LightColor = Readonly<{r: number, g: number, b: number}>
export type ClockLighting = Readonly<{
  sky: LightColor
  key: LightColor
  preview: DayCycleState | null
  transition?: DayCycleState | null
}>

export function timer(tick: number): string {
  const seconds = Math.floor(tick / HZ)
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
}

export const battleClockMarkup = `
  <span id="hud-clock-box" tabindex="0" role="group" aria-labelledby="hud-day-phase" aria-describedby="hud-clock-tip">
    ${glyph('dawn')}<b id="hud-day-phase">黎明</b>
    <span id="hud-clock-tip" role="tooltip">
      <small class="clock-preview" hidden></small>
      <span>战场时刻</span><time id="hud-world-time"></time>
      <span>对局用时</span><time id="hud-time"></time>
      <small class="clock-sight" hidden></small>
    </span>
  </span>`

// Quantize only at the display boundary. Keep an emissive floor for the
// small glyph and strokes instead of multiplying them by night exposure.
function clockInk(cycle: DayCycleState, lights?: ClockLighting): number {
  const {morning, dusk, night} = cycle
  const amber = dusk * (1 - night)
  const sky = lights?.sky, key = lights?.key
  const r = Math.min(255, Math.round(229 - 66 * night + 14 * amber + 12 * (sky?.r ?? .5) + 20 * (key?.r ?? 1)))
  const g = Math.min(255, Math.round(205 - 13 * morning - 55 * amber - 12 * night + 18 * (sky?.g ?? .6) + 14 * (key?.g ?? .8)))
  const b = Math.min(255, Math.round(119 + 42 * morning - 57 * amber + 102 * night + 27 * (sky?.b ?? .8) + 21 * (key?.b ?? .5)))
  return (r << 16) | (g << 8) | b
}

export class BattleClock {
  private readonly sample = {...DAY_PHASE_PRESETS.day}
  private readonly label: HTMLElement
  private readonly icon: SVGUseElement
  private readonly world: HTMLTimeElement
  private readonly elapsed: HTMLTimeElement
  private readonly preview: HTMLElement
  private readonly sight: HTMLElement
  private second = -1
  private ink = -1

  constructor(private readonly box: HTMLElement, private readonly lights?: ClockLighting) {
    this.label = box.querySelector('#hud-day-phase')!
    this.icon = box.querySelector('use')!
    this.world = box.querySelector('#hud-world-time')!
    this.elapsed = box.querySelector('#hud-time')!
    this.preview = box.querySelector('.clock-preview')!
    this.sight = box.querySelector('.clock-sight')!
  }

  render(frame: Frame): void {
    const wc = frame.rules === 'warcraft'
    const until = wc ? frame.moonUntil ?? 0 : 0
    const forced = until > frame.tick
    const actual = dayCycleAt(frame.tick, until, this.sample)
    const preview = this.lights?.preview
    const display = preview ?? actual
    const period = periodAt(display, !preview && forced)
    if (this.box.dataset.phase !== period.icon) {
      this.box.dataset.phase = period.icon
      this.label.textContent = period.name
      this.icon.setAttribute('href', '#stamp-' + period.icon)
    }
    const ink = clockInk(this.lights?.transition ?? display, this.lights)
    if (this.ink !== ink) {
      this.ink = ink
      this.box.style.color = '#' + ink.toString(16).padStart(6, '0')
    }
    // Keep the real clock live while the pointer rests here, also in GM
    // preview and under Moonstone. No per-minute tooltip remeasurement.
    if (this.world.textContent !== actual.clock24) this.world.textContent = actual.clock24
    const second = Math.floor(frame.tick / HZ)
    if (this.second !== second) {
      this.second = second
      this.elapsed.textContent = timer(frame.tick)
    }
    const sample = preview ? '光照预览 ' + preview.clock24 : ''
    if (this.preview.textContent !== sample) {
      this.preview.hidden = !sample
      this.preview.textContent = sample
    }
    const sight = !wc ? '' : forced ? '月亮石生效 · 夜间视野' : nightAt(frame.tick) ? '夜间视野' : '白昼视野'
    if (this.sight.textContent !== sight) {
      this.sight.hidden = !sight
      this.sight.textContent = sight
    }
  }
}
