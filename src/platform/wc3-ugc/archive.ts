import type {Wc3UgcCoordTransform, Wc3UgcPayload, Wc3UgcPlacedDestructable, Wc3UgcPlacedUnit, Wc3UgcTerrainGrid} from '../../domain/shared.ts'
import {MpqArchiveReader, normalizeMpqPath} from '../mpq.ts'
import {buildMatchObjectCatalog} from './object-data.ts'
import {parseMapHeader, parseMaxHeroLevel} from './w3i.ts'
import {decodeWc3Text, parseWts, resolveScriptTrigStrings} from './wts.ts'

const MAX_EMBEDDED_ASSET_BYTES = 8 * 1024 * 1024
const MAX_TOTAL_EMBEDDED_ASSETS_BYTES = 36 * 1024 * 1024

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

/** Scan JASS string literals for candidate `.mdx / .mdl / .blp / .tga / .mp3 / .wav` paths. */
function collectScriptAssetPaths(scriptJ: string, out: Set<string>): void {
  const strRe = /"((?:[^"\\]|\\.)*)"/g
  let m: RegExpExecArray | null
  while ((m = strRe.exec(scriptJ)) !== null) {
    const raw = m[1].replace(/\\\\/g, '\\').trim()
    if (!raw || raw.length > 220) continue
    for (const part of raw.split(';')) {
      const seg = part.trim()
      if (!seg) continue
      if (/\.(mdx|mdl|blp|tga|mp3|wav)$/i.test(seg)) {
        out.add(seg)
        if (/\.mdl$/i.test(seg)) out.add(seg.replace(/\.mdl$/i, '.mdx'))
      }
    }
  }
}

/** Scan binary `war3map.w3s` Sound Editor table for null-terminated `.mp3 / .wav` file paths. */
function collectW3sSoundPaths(w3sBytes: Uint8Array | undefined, out: Set<string>): void {
  if (!w3sBytes || w3sBytes.byteLength < 12) return
  const td = new TextDecoder('utf-8', {fatal: false})
  let start = -1
  for (let i = 0; i < w3sBytes.byteLength; i++) {
    const b = w3sBytes[i]
    if (b >= 32 && b < 127) {
      if (start < 0) start = i
    } else {
      if (start >= 0 && b === 0 && i - start >= 5 && i - start <= 180) {
        const s = td.decode(w3sBytes.subarray(start, i)).trim()
        if (/\.(mp3|wav)$/i.test(s)) out.add(s)
      }
      start = -1
    }
  }
}

/** Decode `war3map.w3e` ground tile palette & per-vertex tile index grid for `GetTerrainType` / `SetTerrainType`. */
function parseW3eTerrainGrid(w3e: Uint8Array | undefined): Wc3UgcTerrainGrid | undefined {
  if (!w3e || w3e.byteLength < 32) return undefined
  if (w3e[0] !== 0x57 || w3e[1] !== 0x33 || w3e[2] !== 0x45 || w3e[3] !== 0x21) return undefined
  const dv = new DataView(w3e.buffer, w3e.byteOffset, w3e.byteLength)
  let pos = 4
  const version = dv.getUint32(pos, true); pos += 4
  if (version !== 11 && version !== 12) return undefined
  const pointStride = version === 12 ? 8 : 7
  const texMask = version === 12 ? 63 : 15
  pos += 1 + 4 // tileset char + customTileset u32
  if (pos + 4 > w3e.byteLength) return undefined
  const tileCount = dv.getUint32(pos, true); pos += 4
  if (tileCount > 64 || pos + tileCount * 4 + 4 > w3e.byteLength) return undefined
  const palette: string[] = []
  for (let i = 0; i < tileCount; i++) {
    palette.push(String.fromCharCode(w3e[pos], w3e[pos + 1], w3e[pos + 2], w3e[pos + 3]))
    pos += 4
  }
  const cliffCount = dv.getUint32(pos, true); pos += 4
  if (cliffCount > 64 || pos + cliffCount * 4 + 16 > w3e.byteLength) return undefined
  pos += cliffCount * 4
  const pointCols = dv.getUint32(pos, true); pos += 4
  const pointRows = dv.getUint32(pos, true); pos += 4
  pos += 8 // ox, oy (f32, f32)
  const pointCount = pointCols * pointRows
  if (pointCols < 2 || pointRows < 2 || pointCols > 513 || pointRows > 513) return undefined
  if (pos + pointCount * pointStride > w3e.byteLength) return undefined
  const tiles = new Uint8Array(pointCount)
  const maxIdx = Math.max(0, palette.length - 1)
  for (let i = 0; i < pointCount; i++) {
    const raw = w3e[pos + i * pointStride + 4] & texMask
    tiles[i] = raw <= maxIdx ? raw : 0
  }
  return {pointCols, pointRows, palette, tiles}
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
  preplacedDestructables?: readonly Wc3UgcPlacedDestructable[],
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
  const [
    w3iBytes, miscBytes,
    w3u, w3uSkin, w3t, w3tSkin, w3a, w3aSkin, w3h, w3hSkin, w3q, w3qSkin, w3b, w3bSkin,
    unitData, unitBalance, unitWeapons, unitUi, unitAbilities,
    itemData, abilityData, destructableData,
  ] =
    await Promise.all([
      mpq.tryRead('war3map.w3i'),
      mpq.tryRead('war3mapMisc.txt'),
      mpq.tryRead('war3map.w3u'),
      mpq.tryRead('war3mapSkin.w3u'),
      mpq.tryRead('war3map.w3t'),
      mpq.tryRead('war3mapSkin.w3t'),
      mpq.tryRead('war3map.w3a'),
      mpq.tryRead('war3mapSkin.w3a'),
      mpq.tryRead('war3map.w3h'),
      mpq.tryRead('war3mapSkin.w3h'),
      mpq.tryRead('war3map.w3q'),
      mpq.tryRead('war3mapSkin.w3q'),
      mpq.tryRead('war3map.w3b'),
      mpq.tryRead('war3mapSkin.w3b'),
      mpq.tryRead('Units\\UnitData.slk'),
      mpq.tryRead('Units\\UnitBalance.slk'),
      mpq.tryRead('Units\\UnitWeapons.slk'),
      mpq.tryRead('Units\\UnitUI.slk'),
      mpq.tryRead('Units\\UnitAbilities.slk'),
      mpq.tryRead('Units\\ItemData.slk'),
      mpq.tryRead('Units\\AbilityData.slk'),
      mpq.tryRead('Units\\DestructableData.slk'),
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
    destructableData,
    w3u, w3uSkin, w3t, w3tSkin, w3a, w3aSkin, w3h, w3hSkin, w3q, w3qSkin, w3b, w3bSkin,
  }, wts)

  collectScriptAssetPaths(scriptJ, catalog.assetPaths)
  catalog.assetPaths.add('war3mapMap.blp')
  catalog.assetPaths.add('war3mapPreview.tga')
  catalog.assetPaths.add('war3mapPreview.blp')

  const [w3eBytes, w3sBytes, listfileBytes] = await Promise.all([
    mpq.tryRead('war3map.w3e'),
    mpq.tryRead('war3map.w3s'),
    mpq.tryRead('(listfile)'),
  ])
  const terrainGrid = parseW3eTerrainGrid(w3eBytes)
  collectW3sSoundPaths(w3sBytes, catalog.assetPaths)
  if (listfileBytes) {
    for (const line of decodeWc3Text(listfileBytes).split(/\r?\n/)) {
      const entry = line.trim()
      if (entry && /\.(mdx|blp|tga|mp3|wav)$/i.test(entry)) catalog.assetPaths.add(entry)
    }
  }

  // Probe MPQ hash table in O(1) for embedded custom models (.mdx) and textures/icons (.blp / .tga)
  const assets: Record<string, Uint8Array> = {}
  let totalAssetBytes = 0
  const mdxTextureFollowups = new Set<string>()

  const tryExtractAsset = async (candidate: string, scanMdxTextures: boolean) => {
    if (totalAssetBytes >= MAX_TOTAL_EMBEDDED_ASSETS_BYTES) return
    let key = normalizeMpqPath(candidate)
    if (!key) return
    if (key.endsWith('.MDL')) key = key.slice(0, -4) + '.MDX'
    if (Object.hasOwn(assets, key)) return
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
    terrainGrid,
    players: header.players,
    maxHeroLevel,
    blizzardJ: '',
    scriptJ,
    preplacedUnits,
    preplacedDestructables: preplacedDestructables?.length ? preplacedDestructables : undefined,
    units: catalog.units,
    items: catalog.items,
    abilities: catalog.abilities,
    buffs: Object.keys(catalog.buffs).length ? catalog.buffs : undefined,
    upgrades: Object.keys(catalog.upgrades).length ? catalog.upgrades : undefined,
    destructables: Object.keys(catalog.destructables).length ? catalog.destructables : undefined,
    assets,
  }
}
