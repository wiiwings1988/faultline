import {DAY_PHASE_PRESETS, dayCycleAt, HZ, type DayCycleState} from '../../../domain/shared.ts'
import type {DaytimeMode} from './state.ts'

// Manual preview has a UI clock so it also works with the match paused.
// Automatic lighting and Moonstone use interpolated match time only.
const fadeSeconds = 1.2

export class DaytimePreview {
  private natural = {...DAY_PHASE_PRESETS.day}
  private from = {...DAY_PHASE_PRESETS.day}
  private mixed = {...DAY_PHASE_PRESETS.day}
  private shown: DayCycleState | null = null
  private mode?: DaytimeMode
  private forced = false
  private start = -Infinity
  private lastBounce = -Infinity
  interactive = false
  refreshBounce = false
  preview: DayCycleState | null = null

  get blending(): boolean { return this.start !== -Infinity }

  reset(): void {
    this.shown = this.preview = null
    this.mode = undefined
    this.forced = this.interactive = this.refreshBounce = false
    this.start = this.lastBounce = -Infinity
  }

  update(mode: DaytimeMode, tick: number, moonUntil: number, now: number, campaign: boolean, live: boolean) {
    const forced = mode === 'follow' && !campaign && moonUntil > tick
    const changed = mode !== this.mode
    if (this.mode !== undefined && (changed || forced !== this.forced)) {
      // Take a value copy before reusing either scratch sample. A quick
      // second selection continues from the last frame actually displayed.
      Object.assign(this.from, this.shown ?? DAY_PHASE_PRESETS.day)
      this.interactive = changed || this.interactive
      this.start = this.interactive ? now : tick / HZ
      this.lastBounce = now
    }
    this.mode = mode
    this.forced = forced
    this.preview = mode === 'follow' ? null : DAY_PHASE_PRESETS[mode]
    const target = this.preview ?? (campaign ? null : dayCycleAt(tick, moonUntil, this.natural))
    this.refreshBounce = false
    if (!this.blending) return this.shown = target

    const t = ((this.interactive ? now : tick / HZ) - this.start) / fadeSeconds
    if (t >= 1 || t < 0) {
      this.start = -Infinity
      this.interactive = false
      this.refreshBounce = true
      return this.shown = target
    }
    // A paused local-light grid normally sleeps. Only refresh its lamp
    // contribution at 10 Hz during a preview fade and once at the end.
    if (this.interactive && !live && now - this.lastBounce >= .1) {
      this.refreshBounce = true
      this.lastBounce = now
    }
    const a = this.from, b = target ?? DAY_PHASE_PRESETS.day
    const u = t * t * (3 - 2 * t), v = 1 - u
    const out = this.mixed
    Object.assign(out, b)
    out.morning = v * a.morning + u * b.morning
    out.day = v * a.day + u * b.day
    out.dusk = v * a.dusk + u * b.dusk
    out.night = v * a.night + u * b.night
    // The inactive orbit resets at noon or midnight. Weight by visibility
    // so a hidden reset cannot swing the shadow while returning to live time.
    const sunA = v * (1 - a.night), sunB = u * (1 - b.night)
    out.sunArc = (sunA * a.sunArc + sunB * b.sunArc) / (sunA + sunB || 1)
    out.moonArc = (v * a.night * a.moonArc + u * b.night * b.moonArc) / (out.night || 1)
    return this.shown = out
  }
}
