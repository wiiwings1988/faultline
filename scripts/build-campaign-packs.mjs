#!/usr/bin/env node
// PLACEHOLDER_SC2: External Campaign DLC Packager (.cpk binary archives + manifest.json).
// Packages all SC2 campaign assets (models, doodads, maps, portraits, SFX, music, bilingual voices)
// strictly OUTSIDE `out/runtime/` into `out/campaign-dlc/` so the core game stays lean and
// campaign packs are downloaded on demand with progress before launching a mission.
import {createHash} from 'node:crypto'
import {mkdir, readdir, readFile, rm, stat, writeFile} from 'node:fs/promises'
import {basename, extname, join, resolve} from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const ASSETS_ROOT = join(ROOT, 'assets/placeholder-sc2/campaign')
const OUT_BASE = resolve(ROOT, process.env.FAULTLINE_OUT_DIR || 'out')
const DLC_OUT = join(OUT_BASE, 'campaign-dlc')

const MIME_BY_EXT = {
  '.glb': 'model/gltf-binary',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
}

async function listFiles(dir) {
  try {
    const entries = await readdir(dir, {withFileTypes: true})
    return entries.filter(e => e.isFile() && !e.name.startsWith('.')).map(e => join(dir, e.name)).sort()
  } catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
}

async function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'))
  } catch {
    return fallback
  }
}

/**
 * Pack an array of `{ key, absPath, alias? }` items into a compact CPK1 binary archive:
 *   [0..3]  ASCII "CPK1"
 *   [4..7]  uint32 LE headerLen
 *   [8..8+headerLen-1] UTF-8 JSON header { packId, entries: Record<key, [off, len, mime]> }
 *   [8+headerLen..] concatenated raw binary payloads (0% base64 bloat)
 */
async function buildCpk(packId, items) {
  const blobs = []
  const entries = {}
  let offset = 0
  for (const item of items) {
    const buf = await readFile(item.absPath)
    const mime = MIME_BY_EXT[extname(item.absPath).toLowerCase()] || 'application/octet-stream'
    entries[item.key] = [offset, buf.byteLength, mime]
    blobs.push(buf)
    offset += buf.byteLength
  }
  const headerJson = JSON.stringify({packId, entries})
  const headerBuf = Buffer.from(headerJson, 'utf8')
  const pad = (4 - (headerBuf.byteLength % 4)) % 4
  const paddedHeader = pad ? Buffer.concat([headerBuf, Buffer.alloc(pad, 0x20)]) : headerBuf
  const prefix = Buffer.alloc(8)
  prefix.write('CPK1', 0, 'ascii')
  prefix.writeUInt32LE(paddedHeader.byteLength, 4)
  const full = Buffer.concat([prefix, paddedHeader, ...blobs])
  const sha256 = createHash('sha256').update(full).digest('hex')
  return {buffer: full, sha256, fileCount: items.length}
}

async function main() {
  await mkdir(DLC_OUT, {recursive: true})

  // Optional key-case lookup maps emitted by offline Python exporters
  const sfxNames = await readJsonSafe(join(ASSETS_ROOT, 'sfx/_index.json'), {})
  const packSpecs = []

  // 1. Shared campaign media pack: portraits + event SFX + Terran soundtrack
  const coreItems = []
  for (const p of await listFiles(join(ASSETS_ROOT, 'portraits'))) {
    const stem = basename(p, extname(p))
    coreItems.push({key: `portraits/${stem}`, absPath: p})
  }
  for (const p of await listFiles(join(ASSETS_ROOT, 'sfx'))) {
    if (p.endsWith('.json')) continue
    const stem = basename(p, extname(p))
    const exactKey = sfxNames[stem] || stem
    coreItems.push({key: `sfx/${exactKey}`, absPath: p})
  }
  for (const p of await listFiles(join(ASSETS_ROOT, 'music'))) {
    const stem = basename(p, extname(p))
    coreItems.push({key: `music/${stem}`, absPath: p})
  }
  if (coreItems.length) {
    packSpecs.push({id: 'campaign-core', labelZh: '战役公共影音包（头像 / 音效 / 配乐）', items: coreItems})
  }

  // 2. WoL campaign-exclusive unit & hero 3D models
  const unitItems = (await listFiles(join(ASSETS_ROOT, 'models')))
    .filter(p => p.endsWith('.glb'))
    .map(p => ({key: `models/${basename(p, '.glb')}`, absPath: p}))
  if (unitItems.length) {
    packSpecs.push({id: 'wol-units', labelZh: '《自由之翼》战役单位模型包', items: unitItems})
  }

  // 3. Mar Sara terrain & town doodad 3D models
  const doodItems = (await listFiles(join(ASSETS_ROOT, 'doodads')))
    .filter(p => p.endsWith('.glb'))
    .map(p => ({key: `doodads/${basename(p, '.glb')}`, absPath: p}))
  if (doodItems.length) {
    packSpecs.push({id: 'wol-doodads-marsara', labelZh: '玛尔·萨拉城镇与地表装饰包', items: doodItems})
  }

  // 4. Per-mission packs (map JSON + zh/en voice OGGs)
  const mapJsonFiles = (await listFiles(join(ASSETS_ROOT, 'maps'))).filter(p => p.endsWith('.json'))
  for (const mj of mapJsonFiles) {
    const mid = basename(mj, '.json').toLowerCase()
    const items = [{key: `maps/${mid}`, absPath: mj}]
    const voiceMeta = await readJsonSafe(join(ASSETS_ROOT, mid, 'voices/_index.json'), {})
    for (const loc of ['zh', 'en']) {
      const vfiles = await listFiles(join(ASSETS_ROOT, mid, 'voices', loc))
      for (const vf of vfiles) {
        if (!vf.endsWith('.ogg')) continue
        const stem = basename(vf, '.ogg')
        const exactKey = voiceMeta[stem] || stem
        items.push({key: `voices/${mid}/${loc}/${exactKey}`, absPath: vf})
      }
    }
    packSpecs.push({
      id: `mission-${mid}`,
      labelZh: `关卡数据包 · ${mid.toUpperCase()}（地图与双语通讯语音）`,
      items,
    })
  }

  const keepFiles = new Set(['manifest.json'])
  const manifestPacks = {}
  let totalBytes = 0

  for (const spec of packSpecs) {
    const {buffer, sha256, fileCount} = await buildCpk(spec.id, spec.items)
    const file = `${spec.id}.${sha256.slice(0, 10)}.cpk`
    keepFiles.add(file)
    const dst = join(DLC_OUT, file)
    let skipWrite = false
    try {
      const st = await stat(dst)
      if (st.size === buffer.byteLength) skipWrite = true
    } catch { /* write new */ }
    if (!skipWrite) {
      await writeFile(dst, buffer)
    }
    manifestPacks[spec.id] = {
      id: spec.id,
      file,
      bytes: buffer.byteLength,
      sha256: sha256.slice(0, 16),
      labelZh: spec.labelZh,
      fileCount,
    }
    totalBytes += buffer.byteLength
    console.log(`  [DLC] ${file.padEnd(42)} ${(buffer.byteLength / 1024 / 1024).toFixed(2)} MB (${fileCount} entries)`)
  }

  // Clean up old superseded .cpk files
  for (const existing of await listFiles(DLC_OUT)) {
    const name = basename(existing)
    if (!keepFiles.has(name) && name.endsWith('.cpk')) {
      await rm(existing, {force: true})
    }
  }

  const manifest = {
    format: 'cpk1',
    version: 1,
    totalBytes,
    packs: manifestPacks,
  }
  await writeFile(join(DLC_OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  console.log(`Campaign DLC built -> ${DLC_OUT} (${Object.keys(manifestPacks).length} packs, ${(totalBytes / 1024 / 1024).toFixed(2)} MB total)`)
}

await main()
