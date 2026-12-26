// PLACEHOLDER_SC2: Lazy loader & zlib decompressor for exported SC2 campaign map and voice packs.
import type {
  CampaignDifficulty,
  CampaignMapPayload,
  VoiceLang,
} from '../domain/shared.ts'

export interface RawPackedCampaignMap {
  readonly id: string
  readonly titleZh: string
  readonly titleEn: string
  readonly terrain: {
    readonly sc2Width: number
    readonly sc2Height: number
    readonly columns: number
    readonly rows: number
    readonly worldWidth: number
    readonly worldHeight: number
    readonly tileset: string
    readonly biome: string
    readonly walkB64: string
    readonly elevationB64: string
    readonly rampsB64: string
    readonly waterB64: string
    readonly heightsQ4B64?: string
  }
  readonly units: CampaignMapPayload['units']
  readonly doodads?: CampaignMapPayload['doodads']
  readonly points: CampaignMapPayload['points']
  readonly cameras: CampaignMapPayload['cameras']
  readonly regions: CampaignMapPayload['regions']
  readonly stringsZh: CampaignMapPayload['stringsZh']
  readonly stringsEn: CampaignMapPayload['stringsEn']
  readonly voicePackZh?: string
  readonly voicePackEn?: string
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function inflateZlib(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate')
  const copy = new Uint8Array(compressed.byteLength)
  copy.set(compressed)
  const stream = new Blob([copy]).stream().pipeThrough(ds)
  const buf = await new Response(stream).arrayBuffer()
  return new Uint8Array(buf)
}

export async function unpackCampaignMap(
  raw: RawPackedCampaignMap,
  lang: VoiceLang = 'zh',
): Promise<CampaignMapPayload> {
  const t = raw.terrain
  const [walk, elevation, ramps, water, heightsBytes] = await Promise.all([
    inflateZlib(decodeBase64(t.walkB64)),
    inflateZlib(decodeBase64(t.elevationB64)),
    inflateZlib(decodeBase64(t.rampsB64)),
    inflateZlib(decodeBase64(t.waterB64)),
    t.heightsQ4B64 ? inflateZlib(decodeBase64(t.heightsQ4B64)) : Promise.resolve(undefined),
  ])
  let heights: Float32Array | undefined
  if (heightsBytes && heightsBytes.byteLength >= 2) {
    const view = new DataView(heightsBytes.buffer, heightsBytes.byteOffset, heightsBytes.byteLength)
    const count = Math.floor(heightsBytes.byteLength / 2)
    heights = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      heights[i] = view.getUint16(i * 2, true) * 0.25
    }
  }
  return {
    id: raw.id,
    titleZh: raw.titleZh,
    titleEn: raw.titleEn,
    terrain: {
      sc2Width: t.sc2Width,
      sc2Height: t.sc2Height,
      columns: t.columns,
      rows: t.rows,
      worldWidth: t.worldWidth,
      worldHeight: t.worldHeight,
      tileset: t.tileset,
      biome: t.biome,
      walk,
      elevation,
      ramps,
      water,
      ...(heights ? {heights} : {}),
    },
    units: raw.units,
    ...(raw.doodads ? {doodads: raw.doodads} : {}),
    points: raw.points,
    cameras: raw.cameras,
    regions: raw.regions,
    stringsZh: raw.stringsZh,
    stringsEn: raw.stringsEn,
    voicePackZh: raw.voicePackZh,
    voicePackEn: raw.voicePackEn,
    lang,
  }
}

const PROGRESS_KEY = 'sc3.sc2CampaignProgress.v1'

export interface CampaignProgressBank {
  completed: Record<string, {difficulty: CampaignDifficulty, clearedAt: number}>
  credits: number
  achievements: string[]
  purchasedUpgrades: string[]
  zergResearch: number
  protossResearch: number
}

export function loadCampaignProgress(): CampaignProgressBank {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CampaignProgressBank>
      return {
        completed: parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {},
        credits: typeof parsed.credits === 'number' ? parsed.credits : 0,
        achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
        purchasedUpgrades: Array.isArray(parsed.purchasedUpgrades) ? parsed.purchasedUpgrades : [],
        zergResearch: typeof parsed.zergResearch === 'number' ? parsed.zergResearch : 0,
        protossResearch: typeof parsed.protossResearch === 'number' ? parsed.protossResearch : 0,
      }
    }
  } catch { /* sandboxed storage */ }
  return {completed: {}, credits: 0, achievements: [], purchasedUpgrades: [], zergResearch: 0, protossResearch: 0}
}

function saveCampaignProgress(bank: CampaignProgressBank): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(bank))
  } catch { /* sandboxed storage */ }
}

export function recordCampaignVictory(
  missionId: string,
  difficulty: CampaignDifficulty,
  rewardCredits = 0,
  achievements: readonly string[] = [],
): CampaignProgressBank {
  const bank = loadCampaignProgress()
  const firstClear = !bank.completed[missionId]
  bank.completed[missionId] = {difficulty, clearedAt: Date.now()}
  if (firstClear && rewardCredits > 0) bank.credits += rewardCredits
  if (firstClear) {
    if (missionId === 'TRaynor02') bank.protossResearch = Math.min(25, bank.protossResearch + 3)
    if (missionId === 'TRaynor03') bank.zergResearch = Math.min(25, bank.zergResearch + 4)
  }
  for (const a of achievements) {
    if (a && !bank.achievements.includes(a)) bank.achievements.push(a)
  }
  saveCampaignProgress(bank)
  return bank
}

export function purchaseCampaignUpgrade(upgradeId: string, cost: number): CampaignProgressBank {
  const bank = loadCampaignProgress()
  if (bank.purchasedUpgrades.includes(upgradeId)) return bank
  if (bank.credits < cost) return bank
  bank.credits -= cost
  bank.purchasedUpgrades.push(upgradeId)
  saveCampaignProgress(bank)
  return bank
}
