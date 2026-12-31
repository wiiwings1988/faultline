import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import type {RoomMapRef} from '../src/application/contracts.ts'
import {makeLocalRegion,type LocalData} from '../src/domain/field-layout.ts'
import {tavernMapPreview,type TavernMapPreview} from '../src/application/tavern.ts'
import {readPackedScenarioMap} from '../src/platform/local-map.ts'

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const FEATURED_CHUNK = 'presentation/maps/packs/pack-featured.js'

export type MatchmakingMapPick = {
  readonly map: RoomMapRef
  readonly customLayout: LocalData | null
  readonly preview?:TavernMapPreview
}

type PoolEntry =
  | {readonly kind: 'official'; readonly map: RoomMapRef}
  | {
      readonly kind: 'featured'
      readonly map: RoomMapRef
      readonly blobKey: string
    }

const OFFICIAL_ASHES: PoolEntry = {
  kind: 'official',
  map: {mapId: 'ashes', title: '灰烬之地 · 战术训练场', starts: 2},
}
const OFFICIAL_STORM: PoolEntry = {
  kind: 'official',
  map: {mapId: 'storm', title: '风暴矿脊 · 四高台', starts: 4},
}
const OFFICIAL_COASTAL: PoolEntry = {
  kind: 'official',
  map: {mapId: 'coastal', title: '断潮矿湾 · 海岸演练', starts: 4},
}
const FEATURED_FS: PoolEntry = {
  kind: 'featured',
  blobKey: 'cf243c33f03b',
  map: {
    mapId: 'local',
    title: 'Fighting Spirit 1.4',
    starts: 4,
    catalogId: 'sc1_0001',
    chunkFile: FEATURED_CHUNK,
    blobKey: 'cf243c33f03b',
    hasCustomLayout: true,
  },
}
const FEATURED_LT: PoolEntry = {
  kind: 'featured',
  blobKey: '971716d66421',
  map: {
    mapId: 'local',
    title: 'Lost-Temple',
    starts: 4,
    catalogId: 'sc1_0009',
    chunkFile: FEATURED_CHUNK,
    blobKey: '971716d66421',
    hasCustomLayout: true,
  },
}
const FEATURED_BGH: PoolEntry = {
  kind: 'featured',
  blobKey: 'bb8b230710b4',
  map: {
    mapId: 'local',
    title: 'Big Game Hunters',
    starts: 8,
    catalogId: 'sc1_0008',
    chunkFile: FEATURED_CHUNK,
    blobKey: 'bb8b230710b4',
    hasCustomLayout: true,
  },
}

const featured = (id:string,title:string,blobKey:string,starts:number):PoolEntry=>({
  kind:'featured',blobKey,
  map:{mapId:'local',title,starts,catalogId:id,chunkFile:FEATURED_CHUNK,blobKey,hasCustomLayout:true},
})
// Unused spawn points must never turn into extra computer players.
const POOLS: Record<1 | 2 | 3 | 4, readonly PoolEntry[]> = {
  1: [OFFICIAL_ASHES, featured('sc1_0006','Destination','2c6ff5cf4b56',2)],
  2: [OFFICIAL_STORM, OFFICIAL_COASTAL, FEATURED_FS, FEATURED_LT],
  3: [featured('wc3_0012','豺狼人森林','63468ebe59c8',6)],
  4: [FEATURED_BGH],
}

let terrainIdxCache: Uint8Array | null = null
let featuredPackCache: Record<string, string> | null = null
const layoutCache = new Map<string, LocalData>()

async function decodeFeaturedLayout(blobKey: string): Promise<LocalData> {
  const hit = layoutCache.get(blobKey)
  if (hit) return hit
  if (!terrainIdxCache) {
    terrainIdxCache = new Uint8Array(
      readFileSync(resolve(ROOT_DIR, 'assets/environment/map-logic/01/terrain.bin')),
    )
  }
  if (!featuredPackCache) {
    const mod = await import('../src/presentation/maps/packs/pack-featured.ts')
    featuredPackCache = (mod.default ?? mod) as Record<string, string>
  }
  const b64 = featuredPackCache[blobKey]
  if (!b64) throw new Error('missing featured map blob: ' + blobKey)
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'))
  const raw = await readPackedScenarioMap(bytes, terrainIdxCache)
  const {art: _art, ...physics} = raw
  layoutCache.set(blobKey, physics)
  return physics
}

export async function pickMatchmakingMap(teamSize: 1 | 2 | 3 | 4): Promise<MatchmakingMapPick> {
  const pool = POOLS[teamSize]
  const picked = pool[randomBytes(1)[0] % pool.length] ?? OFFICIAL_STORM
  if (picked.kind === 'official') {
    return {map: {...picked.map}, customLayout: null}
  }
  try {
    const layout = await decodeFeaturedLayout(picked.blobKey)
    if (layout.starts.length !== teamSize*2) throw Error('地图容量与排队人数不符')
    return {
      map: {...picked.map, starts: layout.starts.length, hasCustomLayout: true},
      customLayout: layout,
      // Use the same footprint/terrain validation as game-room admission
      // before announcing a map, while the entries are still cancellable.
      preview:tavernMapPreview(makeLocalRegion(layout)),
    }
  } catch (err) {
    if(teamSize>2)throw err
    console.warn('[Faultline MP] Failed to decode featured matchmaking map, falling back:', picked.map.title, err)
    return {
      map: teamSize === 1 ? {...OFFICIAL_ASHES.map} : {...OFFICIAL_STORM.map},
      customLayout: null,
    }
  }
}
