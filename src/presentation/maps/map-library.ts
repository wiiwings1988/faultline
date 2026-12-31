// PLACEHOLDER_SC1: In-game Map Pool catalog, on-demand Map Pack state manager, LRU terrain preview cache,
// and reserved Multiplayer Room Auto-Download pipeline (`ensureMapReadyForRoom`) via hexagonal `UIServices`.
import {
  hasRelief, mapLayout, mapSize, stormRegion,
  type MapId, type TerrainRegion,
} from '../../domain/shared.ts'
import type {LocalMapSummary, UIServices} from '../ui/types.ts'

const MAP_PRESETS: readonly {
  readonly id: Exclude<MapId, 'local'>
  readonly name: string
  readonly tag: string
  readonly players: string
  readonly brief: string
}[] = [
  {
    id: 'ashes',
    name: '训练场 · 灰烬之地',
    tag: '64×64 双人雨林遗址战场',
    players: '2 出生点（东南 vs 西北）',
    brief: '默认装配丛林·雨林遗址风貌（石拱神庙祭坛、苔岩陡崖与密林湿地），双主矿连接中央高台、对称坡口与可越崖岩壁。可在 GM 中切换其他风貌、原图熔岩或坐标白盒。',
  },
  {
    id: 'coastal',
    name: '断潮矿湾',
    tag: '双基地海岸演练',
    players: '4 出生点（两队各合控双基地）',
    brief: '中央潟湖阻断直线推进，围绕北侧陆廊、中路跨海桥与南侧海堤展开海陆空攻防。',
  },
  {
    id: 'storm',
    name: '风暴矿脊',
    tag: '四高台立体战场',
    players: '4 高台起点（高地单向视野遮挡）',
    brief: '8192 × 8192 立体河谷高地，四座主矿高台经窄坡口连接低地矿带，具备完整高地视野遮挡。',
  },
]
import {
  CLASSIC_MAP_ROWS,
  MAP_PACK_SPECS,
  type ClassicMapCategory,
  type ClassicMapSubtag,
  type MapPackSpec,
} from './catalog.generated.ts'

export type {ClassicMapCategory, ClassicMapSubtag, MapPackSpec}

export type MapGameSource = 'official' | 'sc1' | 'wc3'
export type GameSourceFilter = 'all' | 'sc1' | 'wc3'
export type MapDomain = 'starcraft' | 'warcraft'
export type MapTrack = 'competitive' | 'ugc'
export type MapSubFilter =
  | 'all'
  | 'featured'
  | 'esports'
  | 'lt'
  | 'melee'
  | 'observer'
  | 'wc3_w3c'
  | 'wc3_official'
  | 'wc3_ffa'
  | 'wc3_ugc'
  | 'comm_rich'
  | 'comm_island'
  | 'comm_rush'
  | 'comm_macro'
export type MapPoolCategory = 'builtin' | ClassicMapCategory
export type CompetitiveSubFilter = 'all' | 'esports' | 'wc3_w3c' | 'wc3_official' | 'lt' | 'melee' | 'observer'

export const MAP_DOMAIN_META: readonly {
  readonly id: MapDomain
  readonly label: string
  readonly subtitle: string
}[] = [
  {id: 'starcraft', label: '星际地图', subtitle: '内置三维战场 · 职业赛事天梯 · 社区玩家 UGC'},
  {id: 'warcraft', label: '魔兽地图', subtitle: '暴雪官方经典 · W3C 赛事天梯 · 社区混战与 UGC'},
]

export const MAP_TRACK_META: readonly {
  readonly id: MapTrack
  readonly label: string
  readonly subtitle: string
}[] = [
  {id: 'competitive', label: '对战赛事', subtitle: '官方经典 · 职业天梯 · 锦标赛标准图'},
  {id: 'ugc', label: '用户 UGC', subtitle: '社区玩家创作 · 趣味改装 · 本地工坊导入'},
]

export function getMapDomain(entry: Pick<CatalogMapEntry, 'game'>): MapDomain {
  return entry.game === 'wc3' ? 'warcraft' : 'starcraft'
}

export function getMapTrack(entry: Pick<CatalogMapEntry, 'category'>): MapTrack {
  return entry.category === 'official' || entry.category === 'competitive' ? 'competitive' : 'ugc'
}

export function getSubFiltersFor(
  domain: MapDomain,
  track: MapTrack,
): readonly {readonly id: MapSubFilter; readonly label: string}[] {
  if (domain === 'starcraft' && track === 'competitive') {
    return [
      {id: 'all', label: '全部对战赛事'},
      {id: 'featured', label: '内置与精选'},
      {id: 'esports', label: '职业赛事天梯'},
      {id: 'lt', label: '失落神庙 LT'},
      {id: 'melee', label: '标准竞技对战'},
      {id: 'observer', label: '赛事观战 OB'},
    ]
  }
  if (domain === 'starcraft' && track === 'ugc') {
    return [
      {id: 'all', label: '全部用户 UGC'},
      {id: 'featured', label: '精选代表图'},
      {id: 'comm_rich', label: '富矿爽图'},
      {id: 'comm_island', label: '空投岛战'},
      {id: 'comm_rush', label: '快攻与特殊对抗'},
      {id: 'comm_macro', label: '社区运营与团战'},
    ]
  }
  if (domain === 'warcraft' && track === 'competitive') {
    return [
      {id: 'all', label: '全部对战赛事'},
      {id: 'featured', label: '精选名图'},
      {id: 'wc3_w3c', label: 'W3C 赛事天梯'},
      {id: 'wc3_official', label: '官方经典对战'},
    ]
  }
  return [
    {id: 'all', label: '全部用户 UGC'},
    {id: 'wc3_ugc', label: '内置对抗 · RPG · 塔防'},
    {id: 'wc3_ffa', label: '社区混战与 ATR 改装'},
  ]
}

export function matchesSubFilter(entry: CatalogMapEntry, sub: MapSubFilter): boolean {
  switch (sub) {
    case 'all': return true
    case 'featured': return entry.kind === 'official' || entry.featured
    case 'comm_rich':
    case 'comm_island':
    case 'comm_rush':
    case 'comm_macro':
      return entry.category === sub
    default:
      return entry.subtag === sub
  }
}

export interface CatalogMapEntry {
  readonly id: string
  readonly kind: 'official' | 'classic'
  readonly game: MapGameSource
  readonly officialMapId?: Exclude<MapId, 'local' | 'training'>
  readonly title: string
  readonly rawName: string
  readonly category: 'official' | ClassicMapCategory
  readonly subtag: 'official' | ClassicMapSubtag
  readonly subtagLabel: string
  readonly packId: string
  readonly chunkFile?: string
  readonly blobKey?: string
  readonly widthTiles: number
  readonly heightTiles: number
  readonly sizeLabel: string
  readonly starts: number
  readonly minerals: number
  readonly vents: number
  readonly era: string
  readonly format: string
  readonly source: string
  readonly brief: string
  readonly sha12: string
  readonly layout12: string
  readonly featured: boolean
  readonly isObserver: boolean
  readonly isScriptedUgc: boolean
  readonly searchKey: string
}

export interface RoomMapDescriptor {
  readonly mapId?: string
  readonly sha12?: string
  readonly layout12?: string
  readonly title?: string
}

const INSTALLED_PACKS_KEY = 'sc3.installedMapPacks.v2'

export const MAP_CATEGORY_META: readonly {
  readonly id: MapPoolCategory
  readonly label: string
}[] = [
  {id: 'builtin', label: '默认自带'},
  {id: 'competitive', label: '赛事与对战'},
  {id: 'comm_rich', label: '社区·富矿爽图'},
  {id: 'comm_island', label: '社区·空投岛战'},
  {id: 'comm_rush', label: '社区·快攻竞技'},
  {id: 'comm_macro', label: '社区·常规团战'},
]

export const COMPETITIVE_SUBFILTERS: readonly {
  readonly id: CompetitiveSubFilter
  readonly label: string
}[] = [
  {id: 'all', label: '全部赛事对战'},
  {id: 'esports', label: '星际赛事天梯'},
  {id: 'wc3_w3c', label: 'W3C 赛事天梯'},
  {id: 'wc3_official', label: '魔兽官方对战'},
  {id: 'lt', label: '失落神庙 LT'},
  {id: 'melee', label: '星际常规对战'},
  {id: 'observer', label: '赛事观战 OB'},
]

const CATEGORY_NAMES: Record<'official' | ClassicMapCategory, string> = {
  official: '官方原创（默认自带）',
  competitive: '赛事与竞技对战',
  comm_rich: '社区 · 富矿爽图',
  comm_island: '社区 · 空投岛战',
  comm_rush: '社区 · 快攻与特殊对抗',
  comm_macro: '社区 · 常规运营与团战',
}

const SUBTAG_LABELS: Record<string, string> = {
  official: '官方自带',
  esports: '赛事天梯',
  wc3_w3c: 'W3C 赛事天梯',
  wc3_official: '魔兽官方对战',
  wc3_ffa: '魔兽混战 FFA',
  wc3_ugc: '内置经典对抗',
  lt: '失落神庙 LT',
  melee: '标准对战',
  observer: '赛事观战 OB',
  rich: '富矿爽图',
  island: '空投岛战',
  rush: '快攻狭路',
  arena: '特殊对抗',
  macro: '常规运营',
  team: '多人团战',
}

function readStoredInstalledPacks(): Set<string> {
  const out = new Set<string>()
  const isLocalFile = typeof location !== 'undefined' && location.protocol === 'file:'
  for (const p of MAP_PACK_SPECS) {
    if (p.builtin || isLocalFile) out.add(p.id)
  }
  try {
    const raw = localStorage.getItem(INSTALLED_PACKS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        for (const id of parsed) if (typeof id === 'string') out.add(id)
      }
    }
  } catch { /* sandboxed storage */ }
  return out
}

function writeStoredInstalledPacks(set: ReadonlySet<string>): void {
  try {
    const list = [...set].filter(id => {
      const spec = MAP_PACK_SPECS.find(p => p.id === id)
      return spec && !spec.builtin
    })
    localStorage.setItem(INSTALLED_PACKS_KEY, JSON.stringify(list))
  } catch { /* sandboxed storage */ }
}

function buildOfficialEntries(): CatalogMapEntry[] {
  return MAP_PRESETS.map(preset => {
    const id = preset.id as Exclude<MapId, 'local' | 'training'>
    const sz = mapSize(id)
    const layout = mapLayout(id)
    const region = hasRelief(id) ? stormRegion(id) : undefined
    const wTiles = Math.round(sz.width / 32)
    const hTiles = Math.round(sz.height / 32)
    const starts = layout.starts.length || layout.homes.length || 2
    const minerals = layout.ores.length
    const vents = region?.vents.length ?? 0
    const era = id === 'ashes' ? '雨林遗址' : id === 'coastal' ? '断潮海岸' : '风暴河谷'
    const sizeLabel = `${wTiles}×${hTiles}`
    return {
      id,
      kind: 'official' as const,
      game: 'official' as const,
      officialMapId: id,
      title: preset.name,
      rawName: `${preset.id}.faultline`,
      category: 'official' as const,
      subtag: 'official' as const,
      subtagLabel: SUBTAG_LABELS.official,
      packId: 'official',
      widthTiles: wTiles,
      heightTiles: hTiles,
      sizeLabel,
      starts,
      minerals,
      vents,
      era,
      format: '内置三维',
      source: '断层前线官方',
      brief: preset.brief,
      sha12: `official-${id}`,
      layout12: `official-${id}`,
      featured: true,
      isObserver: false,
      isScriptedUgc: false,
      searchKey: `${preset.name} ${preset.tag} ${era} ${sizeLabel} official 官方自带`.toLowerCase(),
    }
  })
}

let cachedCatalog: readonly CatalogMapEntry[] | null = null
const packMap = new Map<string, MapPackSpec>(MAP_PACK_SPECS.map(p => [p.id, p]))
const installedPacks = readStoredInstalledPacks()
const loadedSingleShards = new Set<string>()
const previewRegionLru = new Map<string, TerrainRegion>()
const inflightPreviews = new Map<string, Promise<TerrainRegion>>()
const inflightPackDownloads = new Map<string, Promise<void>>()

export function getCatalogMaps(): readonly CatalogMapEntry[] {
  if (cachedCatalog) return cachedCatalog
  const official = buildOfficialEntries()
  const classic: CatalogMapEntry[] = CLASSIC_MAP_ROWS.map(r => {
    const [
      id, title, rawName, category, subtag, packId, chunkFile, blobKey,
      widthTiles, heightTiles, starts, minerals, vents, era, format, source, sha12, layout12, flags,
    ] = r
    const featured = (flags & 1) !== 0
    const isObserver = (flags & 2) !== 0
    const isWc3 = (flags & 4) !== 0 || id.startsWith('wc3_')
    const isScriptedUgc = (flags & 8) !== 0 || subtag === 'wc3_ugc'
    const game: MapGameSource = isWc3 ? 'wc3' : 'sc1'
    const sizeLabel = `${widthTiles}×${heightTiles}`
    const subtagLabel = SUBTAG_LABELS[subtag] ?? subtag
    const catName = CATEGORY_NAMES[category]
    const obsHint = isObserver ? '（附带裁判观战位）' : ''
    const isTdUgc = id === 'wc3_ugc_blizzard_td' || /塔防|\bTD\b|\bTW\b/i.test(`${title} ${era}`)
    const is3kUgc = id === 'wc3_ugc_zhensan_39d' || id === 'wc3_ugc_jiange_25' || /三国|蜀|魏/.test(`${title} ${era}`)
    const ugcTagline = id === 'wc3_ugc_jiange_25'
      ? '蜀汉剑阁协同防守 · 守护孔明'
      : id === 'wc3_ugc_zhensan_39d'
        ? '5v5 蜀魏三路推塔对抗'
        : id === 'wc3_ugc_blizzard_td'
          ? '6 人迷宫筑塔防守 · 50 波越狱怪物'
          : `${era} · ${starts} 人自定义战局`
    const unitNoun = isTdUgc
      ? `${vents} 种自定义箭塔与科技建筑`
      : is3kUgc
        ? `${vents} 位名将`
        : `${vents} 类自定义英雄与单位`
    const brief = isScriptedUgc
      ? `随端内置魔兽 UGC 经典名作 [${subtagLabel}] · ${era}（${sizeLabel} 格），${ugcTagline}（${starts} 个席位、${unitNoun}、${minerals} 处场景物），内置完整 JASS 脚本与自定义资产，无需导入本地地图。来源：${source}。`
      : isWc3
        ? `${catName} [${subtagLabel}] · 魔兽争霸Ⅲ ${era}地貌（${sizeLabel} 格），共 ${starts} 处起始基地点位、${minerals} 棵可采伐林木与 ${vents} 座黄金矿洞。来源：${source}。`
        : `${catName} [${subtagLabel}]${obsHint} · ${era}地貌（${sizeLabel} 格），共 ${starts} 处起始基地点位、${minerals} 簇晶矿与 ${vents} 座高能瓦斯井。来源：${source}。`
    const gameTokens = isScriptedUgc
      ? '魔兽 wc3 warcraft w3x w3m ugc moba aos rpg orpg td 塔防 防守 对抗 乱斗 竞技 生存 闯关 blizzard 真三国无双 真三 守卫剑阁 纵横天下 孔明 三国 蜀魏 暴雪官方塔防 内置'
      : isWc3 ? '魔兽 wc3 warcraft w3x w3m' : '星际 sc1 starcraft scm scx'
    return {
      id,
      kind: 'classic',
      game,
      title,
      rawName,
      category,
      subtag,
      subtagLabel,
      packId,
      chunkFile,
      blobKey,
      widthTiles,
      heightTiles,
      sizeLabel,
      starts,
      minerals,
      vents,
      era,
      format: format.toUpperCase(),
      source,
      brief,
      sha12,
      layout12,
      featured,
      isObserver,
      isScriptedUgc,
      searchKey: `${title} ${rawName} ${era} ${source} ${sizeLabel} ${catName} ${subtagLabel} ${gameTokens}`.toLowerCase(),
    }
  })
  cachedCatalog = [...official, ...classic]
  return cachedCatalog
}

export function getCatalogMapById(id: string): CatalogMapEntry | undefined {
  return getCatalogMaps().find(m => m.id === id)
}

export function getBuiltinScriptedUgcMaps(): readonly CatalogMapEntry[] {
  return getCatalogMaps().filter(m => m.isScriptedUgc && isPackInstalled(m.packId))
}

export function getCategoryDisplayName(cat: 'official' | ClassicMapCategory): string {
  return CATEGORY_NAMES[cat]
}

export function getMapPacks(): readonly MapPackSpec[] {
  return MAP_PACK_SPECS
}

export function getMapPackById(packId: string): MapPackSpec | undefined {
  return packMap.get(packId)
}

export function isPackInstalled(packId: string): boolean {
  if (packId === 'official') return true
  const spec = packMap.get(packId)
  if (!spec) return false
  if (spec.builtin) return true
  return installedPacks.has(packId)
}

export function isMapReadyLocal(entry: CatalogMapEntry): boolean {
  if (entry.kind === 'official') return true
  if (isPackInstalled(entry.packId)) return true
  if (entry.chunkFile && loadedSingleShards.has(entry.chunkFile)) return true
  return false
}

/** Syncs stored pack flags with local disk (`file://`) or browser CacheStorage (`http(s):`). */
export async function reconcileInstalledMapPacks(services: UIServices): Promise<void> {
  if (!services.areMapChunksCached) return
  const isLocalFile = typeof location !== 'undefined' && location.protocol === 'file:'
  let changed = false
  for (const spec of MAP_PACK_SPECS) {
    if (spec.builtin) continue
    const cached = await services.areMapChunksCached(spec.chunkFiles)
    if (cached && !installedPacks.has(spec.id)) {
      installedPacks.add(spec.id)
      changed = true
    } else if (!cached && !isLocalFile && installedPacks.has(spec.id)) {
      installedPacks.delete(spec.id)
      changed = true
    }
  }
  if (changed && !isLocalFile) writeStoredInstalledPacks(installedPacks)
}

export function downloadMapPack(
  services: UIServices,
  packId: string,
  onProgress?: (pct: number, loadedBytes: number, totalBytes: number) => void,
): Promise<void> {
  const spec = packMap.get(packId)
  if (!spec) return Promise.reject(new Error('未知地图扩展包：' + packId))
  if (!services.downloadMapChunks) {
    installedPacks.add(packId)
    return Promise.resolve()
  }
  const existing = inflightPackDownloads.get(packId)
  if (existing && !onProgress) return existing

  const job = services.downloadMapChunks(spec.chunkFiles, (pct, loaded, total) => {
    onProgress?.(pct, loaded, total || spec.approxBytes)
  }).then(() => {
    installedPacks.add(packId)
    writeStoredInstalledPacks(installedPacks)
  }).finally(() => {
    inflightPackDownloads.delete(packId)
  })

  inflightPackDownloads.set(packId, job)
  return job
}

export function formatMapSummary(entry: CatalogMapEntry): string {
  if (entry.isScriptedUgc) {
    const isTd = entry.id === 'wc3_ugc_blizzard_td' || /塔防|\bTD\b|\bTW\b/i.test(`${entry.title} ${entry.era}`)
    const is3k = entry.id === 'wc3_ugc_zhensan_39d' || entry.id === 'wc3_ugc_jiange_25' || /三国|蜀|魏/.test(`${entry.title} ${entry.era}`)
    const modeLabel = entry.id === 'wc3_ugc_jiange_25'
      ? '蜀汉剑阁协同防守'
      : entry.id === 'wc3_ugc_zhensan_39d'
        ? '5v5 蜀魏三路对抗'
        : entry.id === 'wc3_ugc_blizzard_td'
          ? '50 波迷宫筑塔防守'
          : entry.era
    const unitLabel = isTd
      ? `${entry.vents} 种箭塔建筑`
      : is3k
        ? `${entry.vents} 位三国武将`
        : `${entry.vents} 类英雄单位`
    return [
      `${entry.sizeLabel}`,
      modeLabel,
      unitLabel,
      `树木 ${entry.minerals}`,
      `随端内置 UGC`,
    ].join(' · ')
  }
  if (entry.game === 'wc3') {
    return [
      `${entry.sizeLabel}`,
      `${entry.starts} 个出生点`,
      `树木 ${entry.minerals}`,
      `金矿 ${entry.vents}`,
      `${entry.era}地貌`,
    ].join(' · ')
  }
  return [
    `${entry.sizeLabel}`,
    `${entry.starts} 个出生点`,
    `${entry.minerals} 处矿点`,
    `${entry.vents} 处气井`,
    `${entry.era}地貌`,
  ].join(' · ')
}

export function getCachedClassicPreview(mapId: string): TerrainRegion | undefined {
  return previewRegionLru.get(mapId)
}

export async function loadClassicPreviewRegion(services: UIServices, entry: CatalogMapEntry): Promise<TerrainRegion> {
  if (entry.kind !== 'classic' || !entry.chunkFile || !entry.blobKey) {
    throw new Error('非扩展经典地图条目：' + entry.id)
  }
  const hit = previewRegionLru.get(entry.id)
  if (hit) {
    previewRegionLru.delete(entry.id)
    previewRegionLru.set(entry.id, hit)
    return hit
  }
  const pending = inflightPreviews.get(entry.id)
  if (pending) return pending

  const task = (async () => {
    if (!services.previewCatalogMap) throw new Error('当前终端未接入地图分块预览适配器')
    const region = await services.previewCatalogMap(entry.chunkFile!, entry.blobKey!)
    loadedSingleShards.add(entry.chunkFile!)
    if (previewRegionLru.size >= 18) {
      const oldest = previewRegionLru.keys().next().value
      if (oldest) previewRegionLru.delete(oldest)
    }
    previewRegionLru.set(entry.id, region)
    return region
  })().finally(() => {
    inflightPreviews.delete(entry.id)
  })

  inflightPreviews.set(entry.id, task)
  return task
}

export async function applyClassicCatalogMap(services: UIServices, entry: CatalogMapEntry): Promise<LocalMapSummary> {
  if (entry.kind !== 'classic' || !entry.chunkFile || !entry.blobKey || !services.selectCatalogMap) {
    throw new Error('无法装载所选经典地图：' + entry.id)
  }
  const summary = await services.selectCatalogMap(entry.chunkFile, entry.blobKey, {
    name: entry.title,
    summary: formatMapSummary(entry),
    catalogId: entry.id,
    sizeLabel: entry.sizeLabel,
    starts: entry.starts,
    minerals: entry.minerals,
    vents: entry.vents,
    era: entry.era,
    categoryLabel: entry.subtagLabel,
  })
  loadedSingleShards.add(entry.chunkFile)
  previewRegionLru.set(entry.id, summary.region)
  return summary
}

export function clearClassicMapPreviewCache(): void {
  previewRegionLru.clear()
}

/**
 * Reserved Multiplayer Room Auto-Sync Pipeline:
 * Resolves the room host's map by ID / SHA-256 prefix / layout fingerprint, automatically downloads
 * the missing map shard via `services.downloadMapChunks`, and stages it as the active room map.
 */
export async function ensureMapReadyForRoom(
  services: UIServices,
  roomMap: RoomMapDescriptor,
  onProgress?: (phaseText: string, pct: number) => void,
): Promise<CatalogMapEntry | LocalMapSummary> {
  const all = getCatalogMaps()
  const target = all.find(m =>
    (roomMap.mapId && m.id === roomMap.mapId) ||
    (roomMap.sha12 && m.sha12 === roomMap.sha12) ||
    (roomMap.layout12 && m.layout12 === roomMap.layout12) ||
    (roomMap.title && m.title.toLowerCase() === roomMap.title.toLowerCase()),
  )
  if (!target) {
    throw new Error('未在在线地图库中找到房主所选地图，需向房主请求点对点传输')
  }
  if (target.kind === 'official') {
    onProgress?.(`已就绪：官方地图 ${target.title}`, 100)
    return target
  }
  if (!isMapReadyLocal(target) && target.chunkFile && services.downloadMapChunks) {
    onProgress?.(`正在自动同步房间地图：${target.title}…`, 5)
    await services.downloadMapChunks([target.chunkFile], pct => {
      const scaled = Math.min(92, Math.max(8, Math.round(pct * 0.9)))
      onProgress?.(`正在下载房间地图分块：${target.title} (${scaled}%)`, scaled)
    })
    loadedSingleShards.add(target.chunkFile)
  }
  onProgress?.(`正在解析房间地形与资源点位：${target.title}…`, 95)
  const summary = await applyClassicCatalogMap(services, target)
  onProgress?.(`房间地图同步完成：${target.title}`, 100)
  return summary
}

export function formatByteSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  return Math.max(1, Math.round(bytes / 1024)) + ' KB'
}
