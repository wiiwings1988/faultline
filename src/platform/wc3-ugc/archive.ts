import type {Wc3UgcCoordTransform, Wc3UgcPayload, Wc3UgcPlacedUnit} from '../../domain/shared.ts'
import {MpqArchiveReader, normalizeMpqPath} from '../mpq.ts'
import {buildMatchObjectCatalog} from './object-data.ts'
import {parseMapHeader, parseMaxHeroLevel} from './w3i.ts'
import {decodeWc3Text, parseWts, resolveScriptTrigStrings} from './wts.ts'

const MAX_EMBEDDED_ASSET_BYTES = 4 * 1024 * 1024
const MAX_TOTAL_EMBEDDED_ASSETS_BYTES = 24 * 1024 * 1024

const PRIVATE_PLUGIN_MARKERS: readonly [RegExp, string][] = [
  [/\bDzAPI_[A-Za-z0-9_]+\b/, '网易对战平台私有外挂接口 (DzAPI)'],
  [/\bEXSet[A-Za-z0-9_]+\b|\bEXGet[A-Za-z0-9_]+\b/, 'YDWE 私有内存外挂接口 (JAPI/EX*)'],
  [/\bKKApi[A-Za-z0-9_]+\b/, 'KK 平台私有外挂接口 (KKApi)'],
]

const UNIT_TXT_PATHS = [
  'Units\\CampaignUnitFunc.txt',
  'Units\\CampaignUnitStrings.txt',
  'Units\\HumanUnitFunc.txt',
  'Units\\HumanUnitStrings.txt',
  'Units\\OrcUnitFunc.txt',
  'Units\\OrcUnitStrings.txt',
  'Units\\UndeadUnitFunc.txt',
  'Units\\UndeadUnitStrings.txt',
  'Units\\NightElfUnitFunc.txt',
  'Units\\NightElfUnitStrings.txt',
  'Units\\NeutralUnitFunc.txt',
  'Units\\NeutralUnitStrings.txt',
] as const

const ITEM_TXT_PATHS = [
  'Units\\ItemFunc.txt',
  'Units\\ItemStrings.txt',
] as const

const ABILITY_TXT_PATHS = [
  'Units\\CampaignAbilityFunc.txt',
  'Units\\CampaignAbilityStrings.txt',
  'Units\\CommonAbilityFunc.txt',
  'Units\\CommonAbilityStrings.txt',
  'Units\\HumanAbilityFunc.txt',
  'Units\\HumanAbilityStrings.txt',
  'Units\\OrcAbilityFunc.txt',
  'Units\\OrcAbilityStrings.txt',
  'Units\\UndeadAbilityFunc.txt',
  'Units\\UndeadAbilityStrings.txt',
  'Units\\NightElfAbilityFunc.txt',
  'Units\\NightElfAbilityStrings.txt',
  'Units\\NeutralAbilityFunc.txt',
  'Units\\NeutralAbilityStrings.txt',
  'Units\\ItemAbilityFunc.txt',
  'Units\\ItemAbilityStrings.txt',
] as const

/** Scan JASS string literals for candidate `.mdx / .mdl / .blp / .tga` paths. */
function collectScriptAssetPaths(scriptJ: string, out: Set<string>): void {
  const strRe = /"((?:[^"\\]|\\.)*)"/g
  let m: RegExpExecArray | null
  while ((m = strRe.exec(scriptJ)) !== null) {
    const raw = m[1].replace(/\\\\/g, '\\').trim()
    if (!raw || raw.length > 180) continue
    if (/\.(mdx|mdl|blp|tga)$/i.test(raw)) {
      out.add(raw)
      if (/\.mdl$/i.test(raw)) out.add(raw.replace(/\.mdl$/i, '.mdx'))
    }
  }
}

/** Also scan raw `.mdx` texture table paths so custom models' custom `.blp` skins get extracted! */
function collectMdxTexturePaths(mdxBytes: Uint8Array, out: Set<string>): void {
  if (mdxBytes.byteLength < 20) return
  if (
    mdxBytes[0] !== 0x4d || mdxBytes[1] !== 0x44 ||
    mdxBytes[2] !== 0x4c || mdxBytes[3] !== 0x58
  ) return
  const view = new DataView(mdxBytes.buffer, mdxBytes.byteOffset, mdxBytes.byteLength)
  let pos = 4
  const td = new TextDecoder('utf-8', {fatal: false})
  while (pos + 8 <= mdxBytes.byteLength) {
    const tag = String.fromCharCode(mdxBytes[pos], mdxBytes[pos + 1], mdxBytes[pos + 2], mdxBytes[pos + 3])
    const size = view.getUint32(pos + 4, true)
    pos += 8
    if (pos + size > mdxBytes.byteLength) break
    if (tag === 'TEXS') {
      // Each MDLX texture entry is 268 bytes: replaceableId (u32) + fileName (char[260]) + flags (u32)
      for (let off = pos; off + 268 <= pos + size; off += 268) {
        let end = off + 4
        while (end < off + 264 && mdxBytes[end] !== 0) end++
        if (end > off + 4) {
          const texPath = td.decode(mdxBytes.subarray(off + 4, end)).trim()
          if (texPath) out.add(texPath)
        }
      }
      break
    }
    pos += size
  }
}

export async function extractWarcraftUgcPayload(
  archiveBytes: Uint8Array,
  transform: Wc3UgcCoordTransform,
  preplacedUnits: readonly Wc3UgcPlacedUnit[],
): Promise<Wc3UgcPayload> {
  const mpq = new MpqArchiveReader(archiveBytes)

  const scriptBytes =
    (await mpq.tryRead('scripts\\war3map.j')) ??
    (await mpq.tryRead('war3map.j'))
  if (!scriptBytes) {
    const hasLua = mpq.has('war3map.lua') || mpq.has('scripts\\war3map.lua')
    if (hasLua) throw Error('该魔兽自定义地图使用 Reforged Lua 脚本，当前兼容层仅支持标准 JASS (.w3x)')
    throw Error('该魔兽地图未包含可读取的 war3map.j 脚本，可能已被第三方工具深度加密')
  }

  const wts = parseWts(await mpq.tryRead('war3map.wts'))
  const rawScript = decodeWc3Text(scriptBytes)

  for (const [pattern, label] of PRIVATE_PLUGIN_MARKERS) {
    if (pattern.test(rawScript)) {
      throw Error(`该地图依赖第三方私有 C++ 外挂：${label}，无法在纯标准 JASS 沙盒中运行`)
    }
  }

  const scriptJ = resolveScriptTrigStrings(rawScript, wts)
  const [w3iBytes, miscBytes, w3u, w3t, w3a, unitData, unitBalance, unitWeapons, unitUi, unitAbilities, itemData, abilityData] =
    await Promise.all([
      mpq.tryRead('war3map.w3i'),
      mpq.tryRead('war3mapMisc.txt'),
      mpq.tryRead('war3map.w3u'),
      mpq.tryRead('war3map.w3t'),
      mpq.tryRead('war3map.w3a'),
      mpq.tryRead('Units\\UnitData.slk'),
      mpq.tryRead('Units\\UnitBalance.slk'),
      mpq.tryRead('Units\\UnitWeapons.slk'),
      mpq.tryRead('Units\\UnitUI.slk'),
      mpq.tryRead('Units\\UnitAbilities.slk'),
      mpq.tryRead('Units\\ItemData.slk'),
      mpq.tryRead('Units\\AbilityData.slk'),
    ])

  const [unitTexts, itemTexts, abilityTexts] = await Promise.all([
    Promise.all(UNIT_TXT_PATHS.map(p => mpq.tryRead(p))),
    Promise.all(ITEM_TXT_PATHS.map(p => mpq.tryRead(p))),
    Promise.all(ABILITY_TXT_PATHS.map(p => mpq.tryRead(p))),
  ])

  const header = parseMapHeader(w3iBytes, scriptJ, wts, transform)
  const maxHeroLevel = parseMaxHeroLevel(miscBytes)
  const catalog = buildMatchObjectCatalog({
    unitData, unitBalance, unitWeapons, unitUi, unitAbilities, unitTexts,
    itemData, itemTexts,
    abilityData, abilityTexts,
    w3u, w3t, w3a,
  }, wts)

  collectScriptAssetPaths(scriptJ, catalog.assetPaths)
  catalog.assetPaths.add('war3mapMap.blp')
  catalog.assetPaths.add('war3mapPreview.tga')
  catalog.assetPaths.add('war3mapPreview.blp')

  // Probe MPQ hash table in O(1) for embedded custom models (.mdx) and textures/icons (.blp / .tga)
  const assets: Record<string, Uint8Array> = {}
  let totalAssetBytes = 0
  const mdxTextureFollowups = new Set<string>()

  const tryExtractAsset = async (candidate: string, scanMdxTextures: boolean) => {
    if (totalAssetBytes >= MAX_TOTAL_EMBEDDED_ASSETS_BYTES) return
    const key = normalizeMpqPath(candidate)
    if (!key || Object.hasOwn(assets, key)) return
    const data = await mpq.tryRead(key, MAX_EMBEDDED_ASSET_BYTES)
    if (!data || totalAssetBytes + data.byteLength > MAX_TOTAL_EMBEDDED_ASSETS_BYTES) return
    assets[key] = data
    totalAssetBytes += data.byteLength
    if (scanMdxTextures && key.endsWith('.MDX')) {
      collectMdxTexturePaths(data, mdxTextureFollowups)
    }
  }

  for (const path of catalog.assetPaths) {
    await tryExtractAsset(path, true)
    // Optimizer tools frequently place imported icons/models under war3mapImported\<basename> or <basename>
    const base = path.replace(/\//g, '\\').split('\\').pop()
    if (base && !path.includes('\\')) {
      await tryExtractAsset('war3mapImported\\' + base, true)
    }
  }

  for (const texPath of mdxTextureFollowups) {
    await tryExtractAsset(texPath, false)
    const base = texPath.replace(/\//g, '\\').split('\\').pop()
    if (base) await tryExtractAsset('war3mapImported\\' + base, false)
  }

  return {
    mapName: header.mapName,
    mapDescription: header.mapDescription,
    author: header.author,
    transform,
    players: header.players,
    maxHeroLevel,
    blizzardJ: '',
    scriptJ,
    preplacedUnits,
    units: catalog.units,
    items: catalog.items,
    abilities: catalog.abilities,
    assets,
  }
}
