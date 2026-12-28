// Persistent IndexedDB 16-bit PCM cache for decoded WebAudio packs (`sfx-*`, `sfx-ambience`, `advisor-*`, `music-*`).
// Eliminates repeated `atob` + 300x `AudioContext.decodeAudioData` MP3 decompression across page reloads,
// restoring ready-to-play `AudioBuffer` pools in ~15-30 ms while auto-invalidating via SHA-256 pack revisions.
import type {ChunkLoaderPort} from '../application/contracts.ts'

export type RawAudioClip = string | Uint8Array

function resolvePcmDbName(): string {
  if (typeof location === 'undefined') {
    return 'faultline-decoded-pcm-v2'
  }
  if (/^https?:$/i.test(location.protocol)) {
    const dir = location.pathname.replace(/\/[^/]*\.html?$/i, '/').replace(/\/+$/, '')
    return dir && dir !== '/faultline' ? `faultline-decoded-pcm-v2:${dir}` : 'faultline-decoded-pcm-v2'
  }
  if (location.protocol === 'file:') {
    const dir = decodeURIComponent(location.pathname)
      .replace(/\/[^/]*\.html?$/i, '')
      .replace(/\/out$/i, '')
      .replace(/\/+$/, '')
    return dir ? `faultline-decoded-pcm-v2:${dir}` : 'faultline-decoded-pcm-v2'
  }
  return 'faultline-decoded-pcm-v2'
}

const DB_NAME = resolvePcmDbName()
const DB_VERSION = 2
const STORE_NAME = 'packs'
const UPDATED_AT_INDEX = 'byUpdatedAt'
const MAX_PACK_PCM_BYTES = 38 * 1024 * 1024
const MAX_CACHED_PACKS = 24
const IDB_OP_TIMEOUT_MS = 320

type StoredClipDesc = {
  readonly sr: number
  readonly len: number
  readonly chOffsets: readonly number[] // sample offsets inside Int16Array
}

type StoredPackRecord = {
  readonly packId: string
  readonly revKey: string
  readonly updatedAt: number
  readonly cueCount?: number
  readonly cues: Record<string, readonly StoredClipDesc[]>
  readonly pcm16: ArrayBuffer
}

interface LoaderWithRev {
  getFileRevision?(file: string): string
}

function normalizePackId(packId: string): string {
  return packId.replace(/^\.\//, '').split('?')[0]
}

function getPackRevKey(packId: string, sampleRate: number): string | null {
  const loader = (globalThis as {__FAULTLINE_LOADER__?: LoaderWithRev}).__FAULTLINE_LOADER__
  const cleanId = normalizePackId(packId)
  const rev = loader?.getFileRevision?.(cleanId) || loader?.getFileRevision?.(packId) || ''
  if (!rev) return null
  return `v2:${rev}:${sampleRate}`
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function openPcmDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (dbPromise) return dbPromise
  let settled = false
  const opening = new Promise<IDBDatabase | null>(resolve => {
    const finish = (db: IDBDatabase | null) => {
      if (settled) {
        // A blocked open may succeed after the deadline. Do not keep a
        // connection alive that nobody will use.
        db?.close()
        return
      }
      settled = true
      resolve(db)
    }
    const timer = setTimeout(() => finish(null), IDB_OP_TIMEOUT_MS)
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        const store = db.objectStoreNames.contains(STORE_NAME)
          ? req.transaction!.objectStore(STORE_NAME)
          : db.createObjectStore(STORE_NAME, {keyPath: 'packId'})
        if (!store.indexNames.contains(UPDATED_AT_INDEX)) {
          store.createIndex(UPDATED_AT_INDEX, 'updatedAt', {unique: false})
        }
      }
      req.onsuccess = () => {
        clearTimeout(timer)
        const db = req.result
        db.onversionchange = () => {
          try { db.close() } catch { /* ignore */ }
          if (dbPromise === opening) dbPromise = null
        }
        finish(db)
      }
      req.onerror = () => { clearTimeout(timer); finish(null) }
      req.onblocked = () => { clearTimeout(timer); finish(null) }
    } catch {
      clearTimeout(timer)
      finish(null)
    }
  })
  dbPromise = opening
  // indexedDB.open may throw synchronously in a restricted file context.
  // Do not read the opening promise from its own constructor.
  void opening.then(db=>{if(!db && dbPromise===opening)dbPromise=null})
  return opening
}

function isRawAudioClip(val: unknown): val is RawAudioClip {
  if (typeof val === 'string') return val.length > 0
  if (val instanceof Uint8Array) return val.byteLength > 0
  if (ArrayBuffer.isView(val)) return val.byteLength > 0
  if (val instanceof ArrayBuffer) return val.byteLength > 0
  return false
}

function toRawAudioClip(val: unknown): RawAudioClip | null {
  if (typeof val === 'string') return val.length > 0 ? val : null
  if (val instanceof Uint8Array) return val.byteLength > 0 ? val : null
  if (ArrayBuffer.isView(val) && val.byteLength > 0) {
    return new Uint8Array(val.buffer, val.byteOffset, val.byteLength)
  }
  if (val instanceof ArrayBuffer && val.byteLength > 0) {
    return new Uint8Array(val)
  }
  return null
}

function extractAudioClipRecord(
  raw: unknown,
): {record: Partial<Record<string, readonly RawAudioClip[]>>, count: number} {
  if (!raw || typeof raw !== 'object') return {record: {}, count: 0}
  const obj = raw as Record<string, unknown>
  const unwrapped = 'default' in obj && obj.default && typeof obj.default === 'object'
    ? (obj.default as Record<string, unknown>)
    : obj
  const candidate =
    'sounds' in unwrapped &&
    unwrapped.sounds &&
    typeof unwrapped.sounds === 'object' &&
    !Array.isArray(unwrapped.sounds)
      ? (unwrapped.sounds as Record<string, unknown>)
      : unwrapped

  const collectFrom = (src: Record<string, unknown>) => {
    const out: Partial<Record<string, readonly RawAudioClip[]>> = {}
    let count = 0
    for (const [key, val] of Object.entries(src)) {
      if (key === '__esModule' || key === 'default') continue
      if (Array.isArray(val)) {
        const clips: RawAudioClip[] = []
        for (const item of val) {
          const c = toRawAudioClip(item)
          if (c) clips.push(c)
        }
        if (clips.length > 0) {
          out[key] = clips
          count++
        }
      } else if (isRawAudioClip(val)) {
        const c = toRawAudioClip(val)
        if (c) {
          out[key] = [c]
          count++
        }
      }
    }
    return {record: out, count}
  }

  const primary = collectFrom(candidate)
  if (primary.count > 0) return primary
  if (candidate !== unwrapped) {
    const second = collectFrom(unwrapped)
    if (second.count > 0) return second
  }
  if (unwrapped !== obj) {
    const outer = collectFrom(obj)
    if (outer.count > 0) return outer
  }
  return primary
}

export async function loadAudioClipRecord(
  loader: ChunkLoaderPort,
  packId: string,
): Promise<Partial<Record<string, readonly RawAudioClip[]>>> {
  let modErr: unknown
  if (loader.loadModule) {
    try {
      const mod = await loader.loadModule<unknown>(packId)
      const parsed = extractAudioClipRecord(mod)
      if (parsed.count > 0) return parsed.record
    } catch (err) {
      modErr = err
    }
  }
  if (typeof loader.loadVoiceSet === 'function') {
    const fallback = await loader.loadVoiceSet(packId)
    const parsed = extractAudioClipRecord(fallback)
    return parsed.count > 0 ? parsed.record : fallback
  }
  if (modErr) throw modErr
  return {}
}

export function clipToArrayBufferCopy(clip: RawAudioClip): ArrayBuffer {
  const anyClip = clip as unknown
  if (anyClip instanceof Uint8Array) {
    const copy = new Uint8Array(anyClip.byteLength)
    copy.set(anyClip)
    return copy.buffer
  }
  if (ArrayBuffer.isView(anyClip)) {
    const view = new Uint8Array(anyClip.buffer, anyClip.byteOffset, anyClip.byteLength)
    const copy = new Uint8Array(view.byteLength)
    copy.set(view)
    return copy.buffer
  }
  if (anyClip instanceof ArrayBuffer) {
    return anyClip.slice(0)
  }
  const str = String(clip)
  const comma = str.indexOf(',')
  let b64 = (comma >= 0 ? str.slice(comma + 1) : str).replace(/\s+/g, '')
  if (b64.includes('-') || b64.includes('_')) {
    b64 = b64.replace(/-/g, '+').replace(/_/g, '/')
    const pad = b64.length % 4
    if (pad) b64 += '='.repeat(4 - pad)
  }
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

export async function readCachedPackAudioBuffers(
  ctx: AudioContext,
  packId: string,
): Promise<Record<string, AudioBuffer[]> | null> {
  if (ctx.state === 'closed') return null
  const expectedRevKey = getPackRevKey(packId, ctx.sampleRate)
  if (!expectedRevKey) return null
  const db = await openPcmDb()
  if (!db) return null
  const rec = await new Promise<StoredPackRecord | null>(resolve => {
    let done = false
    const finish = (val: StoredPackRecord | null) => {
      if (done) return
      done = true
      resolve(val)
    }
    const timer = setTimeout(() => finish(null), IDB_OP_TIMEOUT_MS)
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(packId)
      req.onsuccess = () => {
        clearTimeout(timer)
        finish((req.result as StoredPackRecord | undefined) ?? null)
      }
      req.onerror = () => { clearTimeout(timer); finish(null) }
      tx.onabort = () => { clearTimeout(timer); finish(null) }
    } catch {
      clearTimeout(timer)
      finish(null)
    }
  })
  if (!rec || rec.revKey !== expectedRevKey || !rec.cues) return null

  let pcm: Int16Array
  if (rec.pcm16 instanceof ArrayBuffer) {
    pcm = new Int16Array(rec.pcm16)
  } else if (ArrayBuffer.isView(rec.pcm16)) {
    const view = rec.pcm16 as ArrayBufferView
    if (view.byteLength % 2 !== 0) return null
    pcm = new Int16Array(view.buffer, view.byteOffset, view.byteLength / 2)
  } else {
    return null
  }
  if (pcm.length <= 0) return null

  const cueEntries = Object.entries(rec.cues)
  if (!cueEntries.length || (rec.cueCount !== undefined && cueEntries.length < rec.cueCount)) {
    return null
  }

  const inv = 1 / 32767
  const out: Record<string, AudioBuffer[]> = {}
  let hasNonZero = false
  let sliceStart = performance.now()
  for (const [cueKey, list] of cueEntries) {
    if ((ctx.state as AudioContextState) === 'closed') return null
    if (!Array.isArray(list) || !list.length) return null
    const buffers: AudioBuffer[] = []
    for (const desc of list) {
      const numCh = desc?.chOffsets?.length ?? 0
      if (numCh <= 0 || desc.len <= 0 || desc.sr <= 0) return null
      for (let ch = 0; ch < numCh; ch++) {
        const base = desc.chOffsets[ch]
        if (!Number.isInteger(base) || base < 0 || base + desc.len > pcm.length) return null
      }
      const ab = ctx.createBuffer(numCh, desc.len, desc.sr)
      for (let ch = 0; ch < numCh; ch++) {
        const dst = ab.getChannelData(ch)
        const base = desc.chOffsets[ch]
        for (let i = 0; i < desc.len; i++) {
          const sample = pcm[base + i]
          if (sample !== 0) hasNonZero = true
          dst[i] = sample * inv
        }
      }
      buffers.push(ab)
    }
    if (!buffers.length) return null
    out[cueKey] = buffers
    if (performance.now() - sliceStart >= 2.0) {
      await new Promise<void>(resolve => setTimeout(resolve, 0))
      sliceStart = performance.now()
    }
  }
  if (!hasNonZero) return null
  return Object.keys(out).length ? out : null
}

export function writeCachedPackAudioBuffers(
  packId: string,
  sampleRate: number,
  decodedByCue: ReadonlyMap<string, readonly AudioBuffer[]> | Record<string, readonly AudioBuffer[]>,
): void {
  void (async () => {
    const revKey = getPackRevKey(packId, sampleRate)
    if (!revKey) return
    const entries: Array<[string, readonly AudioBuffer[]]> = decodedByCue instanceof Map
      ? [...decodedByCue.entries()]
      : Object.entries(decodedByCue)
    if (!entries.length) return

    let totalSamples = 0
    let validCueCount = 0
    for (const [, list] of entries) {
      if (!list.length) continue
      validCueCount++
      for (const buf of list) {
        totalSamples += buf.length * buf.numberOfChannels
      }
    }
    if (validCueCount <= 0 || totalSamples <= 0 || totalSamples * 2 > MAX_PACK_PCM_BYTES) return

    const db = await openPcmDb()
    if (!db) return

    // Yield one task before quantizing Float32 -> Int16 so caching never stacks onto an active frame.
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const pcm = new Int16Array(totalSamples)
    const cues: Record<string, StoredClipDesc[]> = {}
    let cursor = 0
    let hasNonZero = false
    let sliceStart = performance.now()
    for (const [cueKey, list] of entries) {
      if (!list.length) continue
      const descs: StoredClipDesc[] = []
      for (const buf of list) {
        const len = buf.length
        const numCh = buf.numberOfChannels
        const chOffsets: number[] = []
        for (let ch = 0; ch < numCh; ch++) {
          chOffsets.push(cursor)
          const src = buf.getChannelData(ch)
          for (let i = 0; i < len; i++) {
            const s = src[i]
            const q = s >= 1 ? 32767 : s <= -1 ? -32768 : (s * 32767) | 0
            if (q !== 0) hasNonZero = true
            pcm[cursor + i] = q
          }
          cursor += len
        }
        descs.push({sr: buf.sampleRate, len, chOffsets})
      }
      cues[cueKey] = descs
      if (performance.now() - sliceStart >= 2.0) {
        await new Promise<void>(resolve => setTimeout(resolve, 0))
        sliceStart = performance.now()
      }
    }
    if (!hasNonZero) return

    const record: StoredPackRecord = {
      packId,
      revKey,
      updatedAt: Date.now(),
      cueCount: validCueCount,
      cues,
      pcm16: pcm.buffer,
    }

    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.put(record)
      const countReq = store.count()
      countReq.onsuccess = () => {
        let excess = (countReq.result ?? 0) - MAX_CACHED_PACKS
        if (excess <= 0) return
        if (store.indexNames.contains(UPDATED_AT_INDEX)) {
          // Key-only cursor reads zero PCM ArrayBuffers while evicting oldest records in O(excess).
          const curReq = store.index(UPDATED_AT_INDEX).openKeyCursor(null, 'next')
          curReq.onsuccess = () => {
            const cur = curReq.result
            if (!cur || excess <= 0) return
            store.delete(cur.primaryKey)
            excess--
            if (excess > 0) cur.continue()
          }
        }
      }
    } catch { /* ignore quota / private-mode errors */ }
  })()
}
