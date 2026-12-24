import {constants as zlibConstants, gzip as gzipCb} from 'node:zlib'
import {readdir, readFile, rm, stat, utimes, writeFile} from 'node:fs/promises'
import {cpus} from 'node:os'
import {join, relative, resolve, sep} from 'node:path'
import {promisify} from 'node:util'

const gzip = promisify(gzipCb)

const siteDir = resolve(process.argv[2] || '.work/lan-site')
const cacheMetaFile = resolve(process.argv[3] || '.work/lan-gz-index.json')
const MIN_BYTES = 1024
const KEEP_RATIO = 0.95
const CONCURRENCY = Math.min(16, Math.max(4, cpus().length))

function shouldConsider(relPath) {
  if (relPath.endsWith('.gz') || relPath.endsWith('.txt')) return false
  return (
    relPath.endsWith('.bin') ||
    relPath.endsWith('.js') ||
    relPath.endsWith('.css') ||
    relPath.endsWith('.html') ||
    relPath.endsWith('.json')
  )
}

async function walkFiles(dir, out = []) {
  const entries = await readdir(dir, {withFileTypes: true})
  for (const e of entries) {
    const full = join(dir, e.name)
    if (e.isDirectory()) await walkFiles(full, out)
    else if (e.isFile()) out.push(full)
  }
  return out
}

let prevIndex = {}
try {
  prevIndex = JSON.parse(await readFile(cacheMetaFile, 'utf8'))
} catch {
  prevIndex = {}
}

const allFiles = await walkFiles(siteDir)
const fileSet = new Set(allFiles)

// Remove orphan .gz files whose source file was deleted
let removedOrphans = 0
for (const f of allFiles) {
  if (f.endsWith('.gz')) {
    const base = f.slice(0, -3)
    if (!fileSet.has(base)) {
      await rm(f, {force: true})
      removedOrphans++
    }
  }
}

const candidates = []
for (const full of allFiles) {
  if (full.endsWith('.gz')) continue
  const rel = relative(siteDir, full).split(sep).join('/')
  if (shouldConsider(rel)) candidates.push({full, rel})
}

const nextIndex = {}
let cursor = 0
let compressedCount = 0
let reusedCount = 0
let skippedCount = 0
let totalRawBytes = 0
let totalWireBytes = 0

async function worker() {
  while (cursor < candidates.length) {
    const item = candidates[cursor++]
    if (!item) continue
    const st = await stat(item.full)
    if (st.size < MIN_BYTES) {
      totalRawBytes += st.size
      totalWireBytes += st.size
      continue
    }
    const sig = `${st.size}:${Math.trunc(st.mtimeMs)}`
    const gzPath = item.full + '.gz'
    const prev = prevIndex[item.rel]

    if (prev && prev.sig === sig) {
      if (prev.mode === 'skip') {
        nextIndex[item.rel] = prev
        totalRawBytes += st.size
        totalWireBytes += st.size
        skippedCount++
        continue
      }
      if (prev.mode === 'gz' && fileSet.has(gzPath)) {
        const gzSt = await stat(gzPath).catch(() => null)
        if (gzSt && gzSt.size > 0) {
          nextIndex[item.rel] = prev
          totalRawBytes += st.size
          totalWireBytes += gzSt.size
          reusedCount++
          continue
        }
      }
    }

    const raw = await readFile(item.full)
    const gz = await gzip(raw, {
      level: 6,
      strategy: zlibConstants.Z_DEFAULT_STRATEGY,
    })

    if (gz.byteLength < raw.byteLength * KEEP_RATIO) {
      await writeFile(gzPath, gz)
      await utimes(gzPath, st.atime, st.mtime)
      nextIndex[item.rel] = {sig, mode: 'gz', gzSize: gz.byteLength}
      totalRawBytes += raw.byteLength
      totalWireBytes += gz.byteLength
      compressedCount++
    } else {
      if (fileSet.has(gzPath)) await rm(gzPath, {force: true})
      nextIndex[item.rel] = {sig, mode: 'skip', gzSize: raw.byteLength}
      totalRawBytes += raw.byteLength
      totalWireBytes += raw.byteLength
      skippedCount++
    }
  }
}

const t0 = performance.now()
await Promise.all(Array.from({length: Math.min(CONCURRENCY, Math.max(1, candidates.length))}, () => worker()))
await writeFile(cacheMetaFile, JSON.stringify(nextIndex))
const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2)
const savedMb = ((totalRawBytes - totalWireBytes) / 1048576).toFixed(1)
const rawMb = (totalRawBytes / 1048576).toFixed(1)
const wireMb = (totalWireBytes / 1048576).toFixed(1)

console.log(
  `[gzip_static] ${compressedCount} built, ${reusedCount} reused, ${skippedCount} already-compact skipped, ${removedOrphans} orphans cleaned in ${elapsedSec}s (${rawMb} MB -> ${wireMb} MB wire, saved ${savedMb} MB)`,
)
