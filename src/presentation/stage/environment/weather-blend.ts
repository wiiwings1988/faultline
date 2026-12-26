import {HZ, type BattleWeather, type WeatherKind} from '../../../domain/shared.ts'
import type {EnvironmentSettings} from './state.ts'

export type WeatherWeights = {
  clear: number
  rain: number
  snow: number
  sand: number
  wind: number
}

export type BlendedWeather = {
  readonly weights: Readonly<WeatherWeights>
  readonly rain: number
  readonly snow: number
  readonly sand: number
  readonly thunder: number
  readonly surfaceWet: number
  readonly arid: number
  readonly windStrength: number
  readonly windDirection: number
  readonly transitioning: boolean
}

const KINDS: readonly WeatherKind[] = ['clear', 'rain', 'snow', 'sand', 'wind']

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

const smooth01 = (x: number): number => {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}

function wrapAngle(deg: number): number {
  const w = ((((deg + 180) % 360) + 360) % 360) - 180
  return w === -180 && deg > 0 ? 180 : w
}

function approach(current: number, target: number, tau: number, linear: number, dt: number): number {
  const diff = target - current
  if (Math.abs(diff) <= 1e-4) return target
  const expStep = diff * (1 - Math.exp(-dt / Math.max(1e-3, tau)))
  const linStep = Math.sign(diff) * linear * dt
  const move = Math.abs(expStep) >= Math.abs(linStep) ? expStep : linStep
  if (Math.abs(move) >= Math.abs(diff)) return target
  return current + move
}

function approachAngle(current: number, target: number, tau: number, linearDeg: number, dt: number): number {
  const diff = wrapAngle(target - current)
  if (Math.abs(diff) <= 1e-3) return wrapAngle(target)
  const expStep = diff * (1 - Math.exp(-dt / Math.max(1e-3, tau)))
  const linStep = Math.sign(diff) * linearDeg * dt
  const move = Math.abs(expStep) >= Math.abs(linStep) ? expStep : linStep
  if (Math.abs(move) >= Math.abs(diff)) return wrapAngle(target)
  return wrapAngle(current + move)
}

/**
 * Pure presentation-layer weather crossfader driven strictly by simulation seconds.
 * Eliminates abrupt visual jumps across lighting, skybox, atmosphere, IBL, wind,
 * airborne precipitation, volumetric sand/blizzard, and surface wetness without
 * altering deterministic gameplay rules or animating while paused.
 */
export class WeatherBlend {
  private initialized = false
  private snapPending = true
  private lastTime: number | null = null
  private lastKind: WeatherKind = 'clear'
  private weights: WeatherWeights = {clear: 1, rain: 0, snow: 0, sand: 0, wind: 0}
  private rain = 0
  private snow = 0
  private sand = 0
  private thunder = 0
  private surfaceWet = 0
  private arid = 0
  private windStrength = 0.75
  private windDirection = -18
  private cached: BlendedWeather = this.buildSnapshot(false)

  reset(): void {
    this.initialized = false
    this.snapPending = true
    this.lastTime = null
  }

  /** Force the next update to apply target settings immediately (e.g. paused GM edit or scene init). */
  snap(): void {
    this.snapPending = true
  }

  copyFrom(other: WeatherBlend): void {
    if (!other.initialized) return
    this.initialized = true
    this.snapPending = other.snapPending
    this.lastTime = other.lastTime
    this.lastKind = other.lastKind
    this.weights = {...other.weights}
    this.rain = other.rain
    this.snow = other.snow
    this.sand = other.sand
    this.thunder = other.thunder
    this.surfaceWet = other.surfaceWet
    this.arid = other.arid
    this.windStrength = other.windStrength
    this.windDirection = other.windDirection
    this.cached = this.buildSnapshot(other.cached.transitioning)
  }

  snapshot(): BlendedWeather {
    return this.cached
  }

  update(
    time: number,
    settings: Pick<EnvironmentSettings, 'weather' | 'intensity' | 'windStrength' | 'windDirection' | 'thunder'>,
    conditions?: BattleWeather,
  ): BlendedWeather {
    const targetWeights: WeatherWeights = {clear: 0, rain: 0, snow: 0, sand: 0, wind: 0}
    let kind: WeatherKind
    let targetRain = 0
    let targetSnow = 0
    let targetSand = 0
    let targetThunder = 0
    let targetWindStrength: number
    let targetWindDirection: number

    if (conditions) {
      kind = conditions.kind
      const next = conditions.next
      const startSec = conditions.startTick / HZ
      const endSec = conditions.endTick / HZ
      const elapsed = Math.max(0, time - startSec)
      const remain = Math.max(0, endSec - time)
      const sameKind = kind === next
      // Opening front starts at full drawn intensity; subsequent fronts ease from 0 -> peak over 6s
      // and subside smoothly to 0 over the final 6s before the incoming front arrives.
      const inRamp = conditions.startTick === 0 ? 1 : smooth01(elapsed / 6)
      const outRamp = sameKind ? 1 : smooth01(remain / 6)
      const envelope = Math.min(inRamp, outRamp)
      const visualAmount = clamp(conditions.peak, 0, 1) * envelope
      targetRain = kind === 'rain' ? visualAmount : 0
      targetSnow = kind === 'snow' ? visualAmount : 0
      targetSand = kind === 'sand' ? visualAmount : 0
      const baseThunder = conditions.intensity > 1e-5
        ? clamp(conditions.thunder / conditions.intensity, 0, 1)
        : 0
      targetThunder = kind === 'rain' ? baseThunder * visualAmount : 0

      // Gather or break clouds slightly ahead of the front boundary so lighting leads precipitation naturally.
      const preShift = sameKind ? 0 : 0.42 * (1 - smooth01(remain / 4.5))
      targetWeights[kind] = 1 - preShift
      targetWeights[next] += preShift
      targetWindStrength = clamp(conditions.windStrength, 0, 3)
      targetWindDirection = conditions.windDirection
    } else {
      kind = settings.weather
      const intensity = clamp(settings.intensity ?? 0.75, 0, 1)
      targetWeights[kind] = 1
      targetRain = kind === 'rain' ? intensity : 0
      targetSnow = kind === 'snow' ? intensity : 0
      targetSand = kind === 'sand' ? intensity : 0
      targetThunder = kind === 'rain' ? clamp(settings.thunder ?? 0, 0, 1) : 0
      targetWindStrength = clamp(settings.windStrength ?? 0.75, 0, 3)
      targetWindDirection = settings.windDirection ?? -18
    }

    const rewound = this.lastTime !== null && time < this.lastTime
    if (!this.initialized || this.snapPending || rewound) {
      this.initialized = true
      this.snapPending = false
      this.lastTime = time
      this.lastKind = kind
      this.weights = {...targetWeights}
      this.rain = targetRain
      this.snow = targetSnow
      this.sand = targetSand
      this.thunder = targetThunder
      this.surfaceWet = targetRain
      this.arid = targetWeights.sand
      this.windStrength = targetWindStrength
      this.windDirection = wrapAngle(targetWindDirection)
      this.cached = this.buildSnapshot(false)
      return this.cached
    }

    const dt = this.lastTime === null ? 0 : time - this.lastTime
    if (dt <= 0) {
      return this.cached
    }
    this.lastTime = time

    // Fast response when tuning sliders inside an already-settled GM preview weather;
    // full multi-second meteorological crossfade when switching weather kinds or following match fronts.
    const samePreviewSlider = !conditions && kind === this.lastKind && this.weights[kind] > 0.995
    const weightTau = 1.45
    const mediaTau = samePreviewSlider ? 0.20 : (conditions ? 0.80 : 1.15)
    const windTau = samePreviewSlider ? 0.20 : 1.50
    const windLin = samePreviewSlider ? 0.80 : 0.14
    const angleLin = samePreviewSlider ? 90 : 14

    let weightSum = 0
    for (const k of KINDS) {
      const v = clamp(approach(this.weights[k], targetWeights[k], weightTau, 0.11, dt), 0, 1)
      this.weights[k] = v
      weightSum += v
    }
    if (weightSum > 1e-6) {
      for (const k of KINDS) this.weights[k] /= weightSum
    } else {
      this.weights = {...targetWeights}
    }

    this.rain = clamp(approach(this.rain, targetRain, mediaTau, 0.13, dt), 0, 1)
    this.snow = clamp(approach(this.snow, targetSnow, mediaTau, 0.13, dt), 0, 1)
    this.sand = clamp(approach(this.sand, targetSand, mediaTau, 0.13, dt), 0, 1)
    this.thunder = clamp(approach(this.thunder, targetThunder, mediaTau, 0.15, dt), 0, 1)

    if (samePreviewSlider) {
      this.surfaceWet = clamp(approach(this.surfaceWet, this.rain, 0.25, 0.40, dt), 0, 1)
    } else if (this.rain >= this.surfaceWet) {
      this.surfaceWet = clamp(approach(this.surfaceWet, this.rain, 1.15, 0.12, dt), 0, 1)
    } else {
      const dryTau = (this.sand > 0.1 || this.windStrength > 1.8) ? 1.85 : 2.85
      this.surfaceWet = clamp(approach(this.surfaceWet, this.rain, dryTau, 0.055, dt), 0, 1)
    }

    this.arid = clamp(approach(this.arid, this.weights.sand, 1.50, 0.11, dt), 0, 1)
    this.windStrength = clamp(approach(this.windStrength, targetWindStrength, windTau, windLin, dt), 0, 3)
    this.windDirection = approachAngle(this.windDirection, targetWindDirection, windTau, angleLin, dt)
    this.lastKind = kind

    const transitioning =
      this.weights[kind] < 0.999 ||
      Math.abs(this.rain - targetRain) > 1e-3 ||
      Math.abs(this.snow - targetSnow) > 1e-3 ||
      Math.abs(this.sand - targetSand) > 1e-3 ||
      Math.abs(this.surfaceWet - targetRain) > 1e-3 ||
      Math.abs(this.windStrength - targetWindStrength) > 1e-3 ||
      Math.abs(wrapAngle(this.windDirection - targetWindDirection)) > 0.05

    this.cached = this.buildSnapshot(transitioning)
    return this.cached
  }

  private buildSnapshot(transitioning: boolean): BlendedWeather {
    return {
      weights: {...this.weights},
      rain: this.rain,
      snow: this.snow,
      sand: this.sand,
      thunder: this.thunder,
      surfaceWet: this.surfaceWet,
      arid: this.arid,
      windStrength: this.windStrength,
      windDirection: this.windDirection,
      transitioning,
    }
  }
}
