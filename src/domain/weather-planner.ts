import {stormRegion, type FieldBiome, type MapId, type WeatherKind, type WeatherTerrain} from './shared.ts'

export type WeatherFront = {
  kind: WeatherKind, seconds: number, strength: number, direction: number,
  intensity: number, thunder: number,
}
export type WeatherWeights = Record<WeatherKind, number>

// Relative weights before accounting for terrain and the current front.
// Ashes opens as the jungle training ground. Changing its GM skin is cosmetic.
const climates: Record<FieldBiome | 'coastal' | 'storm' | 'training', WeatherWeights> = {
  training: {clear: 30, rain: 22, snow: 12, sand: 16, wind: 20},
  coastal:  {clear: 26, rain: 42, snow:  6, sand:  0, wind: 26},
  storm:    {clear: 18, rain: 27, snow: 20, sand:  0, wind: 35},
  badlands: {clear: 31, rain: 14, snow:  3, sand: 29, wind: 23},
  orbital:  {clear: 72, rain:  0, snow:  0, sand:  0, wind: 28},
  facility: {clear: 84, rain:  0, snow:  0, sand:  0, wind: 16},
  volcanic: {clear: 30, rain:  4, snow:  0, sand: 38, wind: 28},
  jungle:   {clear: 29, rain: 51, snow:  0, sand:  0, wind: 20},
  desert:   {clear: 32, rain:  3, snow:  0, sand: 46, wind: 19},
  glacier:  {clear: 25, rain:  6, snow: 48, sand:  0, wind: 21},
  twilight: {clear: 25, rain: 28, snow: 18, sand:  5, wind: 24},
}

export function weatherWeights(map: MapId, terrain?: WeatherTerrain): WeatherWeights {
  if (map !== 'local') return {...climates[map === 'ashes' ? 'jungle' : map === 'lab' ? 'training' : map]}
  const biome = terrain && Object.hasOwn(climates, terrain.biome) ? terrain.biome : 'badlands'
  const weights = {...climates[biome]}
  if (!terrain || biome === 'facility' || biome === 'orbital') return weights
  // Count real water, not lava or tar. Zero-weight weather stays impossible.
  const wet = biome === 'volcanic' || biome === 'desert' ? 0 : Math.min(1, terrain.water * 4)
  weights.rain *= 1 + .65 * wet
  weights.sand *= 1 - .65 * wet
  weights.wind *= 1 + .5 * terrain.highland
  weights.snow *= 1 + .75 * terrain.highland
  return weights
}

const kinds: readonly WeatherKind[] = ['clear', 'rain', 'snow', 'sand', 'wind']
const ranges = {
  // Match seconds, wind in hundredths, precipitation or dust in percent.
  // Even at 2×, allow at least 75 real seconds between shifts.
  clear: [150, 240,  30,  90,  0,   0],
  rain:  [150, 210,  70, 245, 35, 100],
  snow:  [165, 225,  60, 240, 35, 100],
  sand:  [150, 195, 150, 290, 40, 100],
  wind:  [150, 180, 180, 300,  0,   0],
} as const

/** Seed once per match. Preview, pause, network traffic and other simulation RNG
 * never draw from this stream. */
export class WeatherPlanner {
  private state: number
  private readonly weights: WeatherWeights
  private readonly sheltered: boolean

  constructor(map: MapId, seed = 0x51a7, terrain = map === 'local' ? stormRegion('local').weatherTerrain : undefined) {
    this.state = seed >>> 0
    this.weights = weatherWeights(map, terrain)
    this.sheltered = terrain?.biome === 'orbital' || terrain?.biome === 'facility'
  }

  // Mulberry32, in [0, 1), including a valid stream for seed zero.
  private random(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let n = Math.imul(this.state ^ (this.state >>> 15), this.state | 1)
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61)
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }

  private integer(min: number, max: number): number {
    return min + Math.floor(this.random() * (max - min + 1))
  }

  private choose(current?: WeatherKind): WeatherKind {
    // Outdoors, draw a different kind each time. Sheltered maps can keep
    // the same sky while the wind shifts, avoiding a forced clear/wind loop.
    const eligible = kinds.filter(k => this.weights[k] > 0 && (this.sheltered || k !== current))
    let draw = this.random() * eligible.reduce((sum, k) => sum + this.weights[k], 0)
    for (const k of eligible) {
      draw -= this.weights[k]
      if (draw < 0) return k
    }
    return eligible[eligible.length - 1]
  }

  next(current?: WeatherFront): WeatherFront {
    // At kickoff there is no previous kind to exclude from the map's weights.
    const kind = this.choose(current?.kind)
    const [short, long, weak, strong, low, high] = ranges[kind]
    // Common local conditions have a higher chance of a strong opening,
    // while retaining the full range of light through severe weather.
    const strongerOpening = !current && this.random() < this.weights[kind] / kinds.reduce((sum, k) => sum + this.weights[k], 0)
    const intensity = Math.max(this.integer(low, high), strongerOpening && high ? this.integer(low, high) : 0) / 100
    const strength = Math.max(this.integer(weak, strong), strongerOpening && !high ? this.integer(weak, strong) : 0)
    const direction = current
      ? ((current.direction + this.integer(30, 330) + 180) % 360) - 180
      : this.integer(-180, 179)
    return {
      kind, seconds: this.integer(short, long), direction, intensity,
      strength: strength / 100 * (this.sheltered ? .4 : 1),
      thunder: kind === 'rain' && intensity >= .78 ? this.integer(25, 90) / 100 : 0,
    }
  }
}
