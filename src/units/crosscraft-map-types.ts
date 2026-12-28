import type {Wc3UgcPayload} from './wc3-ugc-types.ts'

/** Plain values shared by the local file reader, worker and player snapshots. */
type Point = {x: number, y: number}
type ResourcePoint = Point & {radius: number, capacity: number, kindId: string}
type Drop = {itemId: string, chance: number}

export type CrosscraftMapSource = {
  source: 'starcraft' | 'warcraft'
  mode?: 'melee' | 'ugc_scripted'
  originalStarts?: number
  ground?: {era: number, labels: string[], cells: number[]}
  trees: ResourcePoint[]
  goldMines: ResourcePoint[]
  neutrals: (Point & {kindId: string, role: 'creep' | 'service', drops?: readonly Drop[]})[]
  ugc?: Wc3UgcPayload
}

export type MapResource = Point & {
  id: number
  shape: 'scatter' | 'deposit'
  role: 'primary' | 'secondary' | 'none'
  appearance: 'tree' | 'mineral' | 'geyser' | 'goldMine'
  treeStyle?: 'xeno' | 'classic'
  capacity: number
  radius: number
  /** The unique starting deposit reserved for this seat at map setup. */
  openingFor?: number
  converted?: boolean
  /** Micro-island / sealed-pocket fallback exempt from the 272/192 hall ring. */
  tightSite?: boolean
}

export type CampState = {
  campId: number
  home: Point
  tier: 1 | 2 | 3
  drops?: readonly Drop[]
  alertUntil: number
  returning: boolean
}
