// Offline collector & indexer for Warcraft III (.w3m / .w3x) melee maps into local `map/wc3/`.
// Combines official Warcraft III: Reforged (1.36.1.21015) CASC melee maps (`参考/wc3-casc`)
// with W3Champions competitive ladder/tournament/FFA/ATR maps, deduplicating by SHA-256 and
// filtering redundant W3C script-injected `output/` rebuilds whose layout fingerprint already exists.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename, dirname, extname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {crosscraftMapPlan} from '../../src/domain/crosscraft/map-rules.ts'
import {makeLocalRegion} from '../../src/domain/field-layout.ts'
import {installLocalRegion, type FieldBiome} from '../../src/domain/shared.ts'
import {readWarcraftLayout} from '../../src/platform/wc3-map.ts'

const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)))
const REF_DIR = resolve(ROOT, '参考')
const CASC_DIR = join(REF_DIR, 'wc3-casc')
const MAPS_IDX_JSON = join(REF_DIR, 'wc3-placeholder/data/maps_index.json')
const CASC_TOOL = join(REF_DIR, 'tools/casc_tool')
const MPQ_TOOL = join(REF_DIR, 'tools/mpq_tool')
const OUT_ROOT = resolve(ROOT, 'map/wc3')

const BIOME_ZH: Record<FieldBiome, string> = {
  badlands: '荒原',
  orbital: '太空平台',
  facility: '城邦设施',
  volcanic: '熔岩深渊',
  jungle: '丛林绿野',
  desert: '贫瘠荒漠',
  glacier: '冰封雪原',
  twilight: '外域暮光',
}

const TILESET_ZH: Record<string, string> = {
  A: '灰谷', B: '贫瘠之地', C: '费伍德', D: '地牢', F: '洛丹伦秋',
  G: '地下城', I: '冰冠冰川', J: '达拉然废墟', K: '黑暗城堡', L: '洛丹伦夏',
  N: '诺森德', O: '外域', Q: '村庄秋', V: '村庄', W: '洛丹伦冬',
  X: '达拉然', Y: '城邦', Z: '沉没遗迹',
}

function stripWc3Formatting(s: string): string {
  return s
    .replace(/\|c[0-9a-fA-F]{8}/g, '')
    .replace(/\|r/gi, '')
    .replace(/\|n/gi, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function parseWts(buf: Buffer | null): Map<string, string> {
  const out = new Map<string, string>()
  if (!buf || !buf.length) return out
  const txt = buf.toString('utf8').replace(/^\uFEFF/, '')
  const re = /STRING\s+(\d+)\s*(?:\/\/[^\n]*)?\r?\n\{\r?\n([\s\S]*?)\r?\n\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(txt)) !== null) {
    const num = Number(m[1])
    const val = stripWc3Formatting(m[2].trim())
    out.set(`TRIGSTR_${String(num).padStart(3, '0')}`, val)
    out.set(`TRIGSTR_${num}`, val)
  }
  return out
}

function extractMpqMemberWithTool(mpqFile: string, member: string, scratchDir: string): Buffer | null {
  const outFile = join(scratchDir, 'ext_' + member.replace(/[^A-Za-z0-9._-]/g, '_'))
  rmSync(outFile, {force: true})
  try {
    execFileSync(MPQ_TOOL, ['extract', mpqFile, member, outFile], {stdio: 'ignore'})
    if (existsSync(outFile)) return readFileSync(outFile)
  } catch { /* member absent */ }
  return null
}

function readMapStringsAndTileset(rawBytes: Buffer, scratchDir: string): {
  titleZh: string
  titleEn: string
  tilesetCode: string
} {
  const mpqOff = rawBytes.indexOf(Buffer.from('MPQ\x1a', 'ascii'))
  let hm3wName = ''
  if (rawBytes.subarray(0, 4).toString('ascii') === 'HM3W') {
    const zero = rawBytes.indexOf(0, 8)
    if (zero > 8 && zero < 256) hm3wName = stripWc3Formatting(rawBytes.subarray(8, zero).toString('utf8'))
  }
  if (mpqOff < 0) return {titleZh: hm3wName, titleEn: hm3wName, tilesetCode: ''}
  const mpqFile = join(scratchDir, '_cur.mpq')
  writeFileSync(mpqFile, mpqOff === 0 ? rawBytes : rawBytes.subarray(mpqOff))

  const w3e = extractMpqMemberWithTool(mpqFile, 'war3map.w3e', scratchDir)
  const tilesetCode = w3e && w3e.length > 9 && w3e.subarray(0, 4).toString('ascii') === 'W3E!'
    ? String.fromCharCode(w3e[8])
    : ''

  const w3i = extractMpqMemberWithTool(mpqFile, 'war3map.w3i', scratchDir)
  let rawTitle = hm3wName
  if (w3i && w3i.length >= 20) {
    const ver = w3i.readUInt32LE(0)
    const p = 12 + (ver >= 28 ? 16 : 0)
    if (p < w3i.length) {
      const end = w3i.indexOf(0, p)
      if (end > p) rawTitle = w3i.subarray(p, end).toString('utf8').trim()
    }
  }
  const wtsEn = parseWts(extractMpqMemberWithTool(mpqFile, 'war3map.wts', scratchDir))
  const wtsZh = parseWts(extractMpqMemberWithTool(mpqFile, '_Locales\\zhCN.w3mod\\war3map.wts', scratchDir))

  const resolveKey = (k: string, dict: Map<string, string>) => {
    if (!k) return ''
    if (dict.has(k)) return dict.get(k)!
    const m = /^TRIGSTR_0*(\d+)$/i.exec(k)
    if (m) {
      const n = Number(m[1])
      return dict.get(`TRIGSTR_${String(n).padStart(3, '0')}`) ?? dict.get(`TRIGSTR_${n}`) ?? ''
    }
    return stripWc3Formatting(k)
  }
  const titleZh = resolveKey(rawTitle, wtsZh)
  const titleEn = resolveKey(rawTitle, wtsEn) || (!/^TRIGSTR_/i.test(rawTitle) ? stripWc3Formatting(rawTitle) : '')
  return {titleZh, titleEn, tilesetCode}
}

function cleanFileStem(rawFileName: string): string {
  let s = rawFileName.replace(/\.(w3m|w3x)$/i, '')
  s = s.replace(/@\d+$/, '')
  s = s.replace(/^w3c_\d{6}_\d{4}_/i, '')
  s = s.replace(/^w3c_/i, '')
  s = s.replace(/^(?:1v1_2v2|1v1|2v2|3v3|4v4|FFA)_/i, '')
  s = s.replace(/^\(\d+\)\s*[_-]?\s*/, '')
  s = s.replace(/_/g, ' ').replace(/\s{2,}/g, ' ').trim()
  // Insert space in CamelCase classic names like EchoIsles -> Echo Isles if no spaces exist
  if (!s.includes(' ') && /[a-z][A-Z]/.test(s)) {
    s = s.replace(/([a-z])([A-Z])/g, '$1 $2')
  }
  return s || rawFileName.replace(/\.(w3m|w3x)$/i, '')
}

function computeLayoutFingerprint(data: Awaited<ReturnType<typeof readWarcraftLayout>>): string {
  const h = createHash('sha256')
  h.update(`${data.columns}x${data.rows};${data.biome};`)
  h.update(data.walk)
  h.update(data.elevation)
  h.update(data.ramps)
  h.update(data.water)
  const pts = (arr: readonly {x: number, y: number}[]) =>
    arr.map(p => `${p.x},${p.y}`).sort().join(';')
  h.update('|S:' + pts(data.starts))
  h.update('|T:' + pts(data.minerals))
  h.update('|G:' + pts(data.vents))
  h.update('|N:' + (data.crosscraft?.neutrals ?? []).map(n => `${n.kindId}@${n.x},${n.y}`).sort().join(';'))
  return h.digest('hex')
}

function inferModeTag(originPath: string, starts: number): string {
  const lower = originPath.toLowerCase()
  if (lower.includes('/ffa/') || lower.includes('_ffa_') || lower.startsWith('ffa_')) return 'FFA'
  if (lower.includes('/atr/') || lower.includes('_atr')) return 'ATR'
  if (lower.includes('/tournament/')) return '赛事'
  if (/(?:^|\/|_)1v1_2v2_/.test(lower)) return '1v1/2v2'
  if (/(?:^|\/|_)1v1_/.test(lower)) return '1v1'
  if (/(?:^|\/|_)2v2_/.test(lower)) return '2v2'
  if (/(?:^|\/|_)4v4_/.test(lower)) return '4v4'
  if (starts === 2) return '1v1'
  if (starts === 4) return '2v2/4P'
  if (starts >= 5 && starts <= 8) return `${starts}P混战`
  return `${starts}P大型`
}

interface CandidateSource {
  sourceName: string
  originPath: string
  sourceUrl: string
  bytes: Buffer
  sha256: string
  isW3cOutput: boolean
  bucketHint: '01-混乱之治官方' | '02-冰封王座官方' | '03-官方社区天梯' | '04-W3C赛事与天梯' | '05-混战与特殊对战'
}

function collectCascCandidates(scratchDir: string, preExtractedDir?: string): CandidateSource[] {
  if (!existsSync(MAPS_IDX_JSON)) throw new Error('缺少 ' + MAPS_IDX_JSON)
  const idx = JSON.parse(readFileSync(MAPS_IDX_JSON, 'utf8')) as {
    maps: {cascPath: string, sizeBytes: number, isCampaign: boolean}[]
  }
  const nonCamp = idx.maps.filter(m => !m.isCampaign).map(m => m.cascPath)
  const extractBase = preExtractedDir && existsSync(preExtractedDir) ? preExtractedDir : join(scratchDir, 'casc_dump')
  const missing = nonCamp.filter(cp => !existsSync(join(extractBase, cp)))
  if (missing.length) {
    mkdirSync(extractBase, {recursive: true})
    const reqFile = join(scratchDir, 'casc_req.txt')
    writeFileSync(reqFile, missing.join('\n') + '\n', 'utf8')
    execFileSync(CASC_TOOL, ['batch', CASC_DIR, reqFile, extractBase], {stdio: 'inherit'})
  }

  const out: CandidateSource[] = []
  for (const cp of nonCamp) {
    const f = join(extractBase, cp)
    if (!existsSync(f) || !statSync(f).isFile()) continue
    const bytes = readFileSync(f)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    let bucketHint: CandidateSource['bucketHint'] = '02-冰封王座官方'
    if (cp.startsWith('war3.w3mod:maps/frozenthrone/community/')) bucketHint = '03-官方社区天梯'
    else if (!cp.includes('/frozenthrone/')) bucketHint = '01-混乱之治官方'
    out.push({
      sourceName: 'Reforged-1.36.1',
      originPath: cp,
      sourceUrl: `casc://${cp}`,
      bytes,
      sha256,
      isW3cOutput: false,
      bucketHint,
    })
  }
  return out
}

function collectW3cCandidates(w3cRepoDir: string): CandidateSource[] {
  if (!existsSync(join(w3cRepoDir, '.git'))) return []
  const revOut = execFileSync('git', ['-C', w3cRepoDir, 'rev-list', '--objects', '--all'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  const entries: {isOut: number, path: string, blobSha: string}[] = []
  for (const line of revOut.split(/\r?\n/)) {
    const sp = line.indexOf(' ')
    if (sp <= 0) continue
    const blobSha = line.slice(0, sp)
    const path = line.slice(sp + 1)
    if (!/\.(w3m|w3x)$/i.test(path) || path === 'maps/map.w3x') continue
    const isOut = path.includes('/output/') || path.startsWith('output/') ? 1 : 0
    entries.push({isOut, path, blobSha})
  }
  entries.sort((a, b) => a.isOut - b.isOut || a.path.localeCompare(b.path))

  const seenBlob = new Set<string>()
  const out: CandidateSource[] = []
  for (const {isOut, path, blobSha} of entries) {
    if (seenBlob.has(blobSha)) continue
    seenBlob.add(blobSha)
    const bytes = execFileSync('git', ['-C', w3cRepoDir, 'cat-file', '-p', blobSha], {maxBuffer: 64 * 1024 * 1024})
    if (bytes.length < 512 || bytes.indexOf(Buffer.from('MPQ\x1a', 'ascii')) < 0) continue
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const lower = path.toLowerCase()
    const isFfaOrAtr = lower.includes('/ffa/') || lower.includes('_ffa_') || lower.includes('/atr/') || lower.includes('_atr')
    out.push({
      sourceName: isFfaOrAtr ? 'W3Champions-FFA/ATR' : 'W3Champions',
      originPath: path,
      sourceUrl: `https://github.com/w3champions/map-updater-scripts/blob/${blobSha}/${encodeURI(path)}`,
      bytes,
      sha256,
      isW3cOutput: isOut === 1,
      bucketHint: isFfaOrAtr ? '05-混战与特殊对战' : '04-W3C赛事与天梯',
    })
  }
  return out
}

function csvCell(v: unknown): string {
  return '"' + String(v ?? '').replaceAll('"', '""') + '"'
}

async function main() {
  const args = process.argv.slice(2)
  const getArg = (flag: string) => {
    const i = args.indexOf(flag)
    return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined
  }
  const w3cRepoArg = getArg('--w3c-repo')
  const cascCacheArg = getArg('--casc-cache')

  const scratch = mkdtempSync(join(tmpdir(), 'wc3-collect-'))
  try {
    let w3cRepo = w3cRepoArg
    if (!w3cRepo || !existsSync(join(w3cRepo, '.git'))) {
      w3cRepo = join(scratch, 'w3c_repo')
      console.log('Cloning w3champions/map-updater-scripts...')
      execFileSync('git', ['clone', '--quiet', 'https://github.com/w3champions/map-updater-scripts.git', w3cRepo], {
        stdio: 'inherit',
      })
    }

    const cascCandidates = collectCascCandidates(scratch, cascCacheArg)
    const w3cCandidates = collectW3cCandidates(w3cRepo)
    console.log(`Candidates loaded: CASC=${cascCandidates.length}, W3C=${w3cCandidates.length}`)

    // Group all provenance records by SHA-256 (CASC first, then clean W3C, then W3C output/)
    const bySha = new Map<string, {primary: CandidateSource, all: CandidateSource[]}>()
    for (const c of [...cascCandidates, ...w3cCandidates]) {
      const hit = bySha.get(c.sha256)
      if (!hit) bySha.set(c.sha256, {primary: c, all: [c]})
      else hit.all.push(c)
    }

    // Wipe previous generated subfolders under map/wc3/ cleanly before writing fresh deduplicated files
    if (existsSync(OUT_ROOT)) {
      for (const entry of readdirSync(OUT_ROOT)) {
        rmSync(join(OUT_ROOT, entry), {recursive: true, force: true})
      }
    }
    mkdirSync(OUT_ROOT, {recursive: true})

    const seenCleanLayouts = new Set<string>()
    const usedRelPaths = new Set<string>()
    const indexRows: unknown[][] = [[
      '相对路径', '地图名', '中文名', '英文名', '格式', '尺寸', '出生点', '有效出生点',
      '树木', '金矿', '中立野怪', '中立设施', '地貌代码', '进入战场风貌', '解析状态',
      '对战模式', '来源', '来源路径', '文件字节', 'SHA-256', '逻辑布局指纹',
    ]]
    const sourceRows: unknown[][] = [[
      '相对路径', '来源', '原始路径', '来源链接', 'SHA-256',
    ]]

    let skippedOutputDupLayouts = 0
    let playableCount = 0
    let incompatibleCount = 0
    const bucketCounts = new Map<string, number>()

    for (const {primary, all} of bySha.values()) {
      const rawName = basename(primary.originPath)
      const ext = extname(rawName).toLowerCase().replace(/^\./, '') || 'w3x'
      const {titleZh, titleEn, tilesetCode} = readMapStringsAndTileset(primary.bytes, scratch)
      const stemName = cleanFileStem(rawName)
      const displayTitle = titleZh && titleEn && titleZh !== titleEn && !/^[A-Za-z0-9\s'._-]+$/.test(titleZh)
        ? `${titleZh} (${titleEn})`
        : (titleEn || titleZh || stemName)

      let status = '布局可读'
      let widthTiles = 0
      let heightTiles = 0
      let rawStarts = 0
      let activeStarts = 0
      let trees = 0
      let mines = 0
      let creeps = 0
      let services = 0
      let biomeLabel = ''
      let layoutSha = ''

      try {
        const data = await readWarcraftLayout(new Uint8Array(primary.bytes))
        const region = makeLocalRegion(data)
        installLocalRegion(region)
        crosscraftMapPlan('local', 'starcraft')
        crosscraftMapPlan('local', 'warcraft')

        widthTiles = Math.round(data.columns / 3)
        heightTiles = Math.round(data.rows / 3)
        rawStarts = data.crosscraft?.originalStarts ?? data.starts.length
        activeStarts = data.starts.length
        trees = data.minerals.length
        mines = data.vents.length
        const neutrals = data.crosscraft?.neutrals ?? []
        creeps = neutrals.filter(n => n.role === 'creep').length
        services = neutrals.filter(n => n.role === 'service').length
        biomeLabel = BIOME_ZH[data.biome ?? 'jungle'] ?? '丛林绿野'
        layoutSha = computeLayoutFingerprint(data)

        if (primary.isW3cOutput) {
          if (seenCleanLayouts.has(layoutSha)) {
            skippedOutputDupLayouts++
            continue
          }
        }
        seenCleanLayouts.add(layoutSha)
        playableCount++
      } catch (err) {
        if (primary.isW3cOutput) continue
        status = '暂不兼容：' + (err instanceof Error ? err.message : String(err))
        incompatibleCount++
      }

      const folder = status === '布局可读' ? primary.bucketHint : '90-暂不兼容'
      let fileName = rawName.replace(/[<>:"/\\|?*]/g, '_')
      let relPath = `${folder}/${fileName}`
      if (usedRelPaths.has(relPath.toLowerCase())) {
        const base = fileName.slice(0, fileName.length - ext.length - 1)
        fileName = `${base}_${primary.sha256.slice(0, 8)}.${ext}`
        relPath = `${folder}/${fileName}`
      }
      usedRelPaths.add(relPath.toLowerCase())

      const absOut = join(OUT_ROOT, relPath)
      mkdirSync(dirname(absOut), {recursive: true})
      writeFileSync(absOut, primary.bytes)
      bucketCounts.set(folder, (bucketCounts.get(folder) ?? 0) + 1)

      const tilesetDesc = tilesetCode
        ? `${tilesetCode}·${TILESET_ZH[tilesetCode] ?? '未知'}`
        : ''
      const modeTag = status === '布局可读' ? inferModeTag(primary.originPath, rawStarts) : '特殊场景'

      indexRows.push([
        relPath,
        displayTitle,
        titleZh || stemName,
        titleEn || stemName,
        ext,
        widthTiles && heightTiles ? `${widthTiles}×${heightTiles}` : '',
        rawStarts || '',
        activeStarts || '',
        trees || '',
        mines || '',
        creeps || '',
        services || '',
        tilesetDesc,
        biomeLabel,
        status,
        modeTag,
        primary.sourceName,
        primary.originPath,
        primary.bytes.length,
        primary.sha256,
        layoutSha,
      ])

      for (const src of all) {
        sourceRows.push([
          relPath,
          src.sourceName,
          src.originPath,
          src.sourceUrl,
          src.sha256,
        ])
      }
    }

    writeFileSync(
      join(OUT_ROOT, '魔兽地图索引.csv'),
      '\uFEFF' + indexRows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n',
      'utf8',
    )
    writeFileSync(
      join(OUT_ROOT, '下载来源.csv'),
      '\uFEFF' + sourceRows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n',
      'utf8',
    )

    console.log(`Collected ${playableCount + incompatibleCount} WC3 maps into map/wc3/ ` +
      `(playable=${playableCount}, incompatible=${incompatibleCount},uniqueLayouts=${seenCleanLayouts.size}, ` +
      `skippedRedundantW3cOutputs=${skippedOutputDupLayouts})`)
    for (const [k, v] of [...bucketCounts.entries()].sort()) {
      console.log(`  ${k}: ${v}`)
    }
  } finally {
    rmSync(scratch, {recursive: true, force: true})
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
