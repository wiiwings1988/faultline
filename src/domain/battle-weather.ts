import { detCos, detSin } from '../units/det-math.ts'
import {isSc2WorkerKind} from '../units/sc2-terran.ts'
import {advanceSnowCover, HZ, type BattleWeather, type Kind, type Pos} from './shared.ts'
import type {CreepGrid} from './creep-grid.ts'
import type {WeatherFront, WeatherPlanner} from './weather-planner.ts'

const snowPenalty = .02
const stormPenalty = .01
const airLimit = .01

/** One instance per match. Only Sim advances it, even for multiple observers. */
export class MatchWeather {
  private readonly planner: Pick<WeatherPlanner, 'next'>
  private current: WeatherFront
  private upcoming: WeatherFront
  private start = 0
  private end: number
  private snow = 0
  private windX = 0
  private windY = 0
  private readonly creep: Pick<CreepGrid, 'ignoresSnowSlowAt'>
  private conditions: BattleWeather

  constructor(creep: Pick<CreepGrid, 'ignoresSnowSlowAt'>, planner: Pick<WeatherPlanner, 'next'>) {
    this.creep = creep
    this.planner = planner
    this.current = planner.next()
    this.upcoming = planner.next(this.current)
    this.end = this.current.seconds * HZ
    this.conditions = this.sample(0)
  }

  step(tick: number): void {
    const previous = this.conditions
    this.snow = advanceSnowCover(this.snow, (tick - 1) / HZ, tick / HZ,
      previous.kind === 'snow' ? previous.intensity : 0)
    if (tick === this.end) {
      // Promote exactly the front that players saw in the forecast.
      this.current = this.upcoming
      this.upcoming = this.planner.next(this.current)
      this.start = tick
      this.end = tick + this.current.seconds * HZ
    }
    this.conditions = this.sample(tick)
  }

  private sample(tick: number): BattleWeather {
    const front = this.current
    // The first front is already in progress. Snow on the ground still starts at zero.
    const onset = this.start === 0 ? 1 : (tick - this.start) / (6 * HZ)
    const ramp = Math.min(1, onset, (this.end - tick) / (6 * HZ))
    const intensity = front.intensity * (.4 + .6 * ramp)
    const storm = front.kind === 'rain' ? Math.max(0, (intensity - .6) / .4)
      : front.kind === 'sand' ? intensity : 0
    const windDirection = front.direction
    const angle = windDirection * Math.PI / 180
    this.windX = detCos(angle)
    this.windY = detSin(angle)
    return {
      kind: front.kind, startTick: this.start, endTick: this.end, next: this.upcoming.kind,
      peak: front.intensity, nextPeak: this.upcoming.intensity,
      intensity, thunder: front.thunder * intensity, windDirection, windStrength: front.strength,
      snowCover: this.snow, groundSlow: storm * stormPenalty + this.snow * snowPenalty,
      airBonus: airLimit * front.strength / 3,
    }
  }

  snapshot(): BattleWeather { return {...this.conditions} }

  groundFactor(unit: Pos & {kind: Kind}): number {
    let slow = this.conditions.groundSlow
    const kind = unit.kind
    if (!slow || kind === 'worker' || kind === 'sc2_mule' || isSc2WorkerKind(kind)) return 1
    if (this.snow && this.creep.ignoresSnowSlowAt(unit.x, unit.y)) slow -= this.snow * snowPenalty
    if (kind === 'sc2_siege_tank' || kind === 'sc2_cyclone') slow *= .5
    return 1 - slow
  }

  airFactor(from: Pos, to: Pos, distance: number): number {
    if (!distance) return 1
    const along = ((to.x - from.x) * this.windX + (to.y - from.y) * this.windY) / distance
    return 1 + this.conditions.airBonus * along
  }
}
