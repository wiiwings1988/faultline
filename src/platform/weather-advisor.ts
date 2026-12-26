import {HZ, type BattleWeather, type Frame} from '../domain/shared.ts'

export const WEATHER_ALERT_PACK = 'presentation/sc2/packs/sfx-weather.js'

export function weatherCue(w: BattleWeather, previous?: BattleWeather['kind']): string {
  if (previous === w.kind) return 'weather_shift'
  if (w.kind === 'clear' && w.snowCover > 0) return 'weather_thaw'
  if (w.kind === 'rain') {
    if (w.peak > .60) return 'weather_rain'
    return w.snowCover > 0 ? 'weather_sleet' : 'weather_drizzle'
  }
  return 'weather_' + w.kind
}

/** Derived from public match time, never the local GM preview. The pending
 * notice survives a busy channel or a loading audio bank, not a later front. */
export class WeatherAnnouncements {
  private phase = -1
  private lastTick = -1
  private lastKind?: BattleWeather['kind']
  private pending?: string
  private expires = 0

  reset(): void {
    this.phase = -1
    this.lastTick = -1
    this.lastKind = undefined
    this.pending = undefined
  }

  update({weather, tick, winner}: Pick<Frame, 'weather' | 'tick' | 'winner'>, muted: boolean): string | undefined {
    if (!weather || winner !== null) {
      this.reset()
      return
    }
    if (tick < this.lastTick) this.reset()
    this.lastTick = tick
    if (this.phase !== weather.startTick) {
      this.pending = weatherCue(weather, this.phase < weather.startTick ? this.lastKind : undefined)
      this.lastKind = weather.kind
      this.phase = weather.startTick
      this.expires = Math.min(weather.endTick, tick + 10 * HZ)
    }
    if (muted || tick >= this.expires) this.pending = undefined
    return this.pending
  }

  consume(): void { this.pending = undefined }
}
