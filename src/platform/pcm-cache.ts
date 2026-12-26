// Persistent IndexedDB 16-bit PCM cache for decoded WebAudio packs (`sfx-*`, `sfx-ambience`, `advisor-*`, `music-*`).
// Eliminates repeated `atob` + 300x `AudioContext.decodeAudioData` MP3 decompression across page reloads,
// restoring ready-to-play `AudioBuffer` pools in ~15-30 ms while auto-invalidating via SHA-256 pack revisions.
import type {ChunkLoaderPort} from '../application/contracts.ts'

export type RawAudioClip = string | Uint8Array

function resolvePcmDbName(): string {
  if (typeof location === 'undefined' || !/^https?:$/i.test(location.protocol)) {
    return 'faultline-decoded-pcm-v1'
  }
  const dir = location.pathname.replace(/\/[^/]*\.html?$/i, '/').replace(/\/+$/, '')
  return dir && dir !== '/faultline' ? `faultline-decoded-pcm-v1:${dir}` : 'faultline-decoded-pcm-v1'
}

const DB_NAME = resolvePcmDbName()
const DB_VERSION = 2
const STORE_NAME = 'packs'
const UPDATED_AT_INDEX = 'byUpdatedAt'
const MAX_PACK_PCM_BYTES = 38 * 1024 * 1024
const MAX_CACHED_PACKS = 24

type StoredClipDesc = {
  readonly sr: number
  readonly len: number
  readonly chOffsets: readonly number[] // sample offsets inside Int16Array
}

type StoredPackRecord = {
  readonly packId: string
  readonly revKey: string
  readonly updatedAt: number
  readonly cues: Record<string, readonly StoredClipDesc[]>
  readonly pcm16: ArrayBuffer
}

interface LoaderWithRev {
  getFileRevision?(file: string): string
}

function getPackRevKey(packId: string, sampleRate: number): string {
  const loader = (globalThis as {__FAULTLINE_LOADER__?: LoaderWithRev}).__FAULTLINE_LOADER__
  const rev = loader?.getFileRevision?.(packId) || 'local'
  return `${rev}:${sampleRate}`
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function openPcmDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase | null>(resolve => {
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
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

export async function loadAudioClipRecord(
  loader: ChunkLoaderPort,
  packId: string,
): Promise<Partial<Record<string, readonly RawAudioClip[]>>> {
  if (loader.loadModule) {
    const mod = await loader.loadModule<{default?: Record<string, readonly RawAudioClip[]>} | Record<string, readonly RawAudioClip[]>>(packId)
    const data = mod && typeof mod === 'object' && 'default' in mod && mod.default ? mod.default : mod
    if (data && typeof data === 'object') {
      return data as Partial<Record<string, readonly RawAudioClip[]>>
    }
  }
  return loader.loadVoiceSet(packId)
}

export function clipToArrayBufferCopy(clip: RawAudioClip): ArrayBuffer {
  if (clip instanceof Uint8Array) {
    const copy = new Uint8Array(clip.byteLength)
    copy.set(clip)
    return copy.buffer
  }
  const comma = clip.indexOf(',')
  const b64 = comma >= 0 ? clip.slice(comma + 1) : clip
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
  const db = await openPcmDb()
  if (!db) return null
  const expectedRevKey = getPackRevKey(packId, ctx.sampleRate)
  const rec = await new Promise<StoredPackRecord | null>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(packId)
      req.onsuccess = () => resolve((req.result as StoredPackRecord | undefined) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  if (!rec || rec.revKey !== expectedRevKey || !(rec.pcm16 instanceof ArrayBuffer)) return null

  const pcm = new Int16Array(rec.pcm16)
  const inv = 1 / 32767
  const out: Record<string, AudioBuffer[]> = {}
  let sliceStart = performance.now()
  for (const [cueKey, list] of Object.entries(rec.cues)) {
    if ((ctx.state as AudioContextState) === 'closed') return null
    const buffers: AudioBuffer[] = []
    for (const desc of list) {
      const numCh = desc.chOffsets.length
      if (numCh <= 0 || desc.len <= 0) continue
      const ab = ctx.createBuffer(numCh, desc.len, desc.sr)
      for (let ch = 0; ch < numCh; ch++) {
        const dst = ab.getChannelData(ch)
        const base = desc.chOffsets[ch]
        if (base + desc.len > pcm.length) break
        for (let i = 0; i < desc.len; i++) {
          dst[i] = pcm[base + i] * inv
        }
      }
      buffers.push(ab)
    }
    if (buffers.length) out[cueKey] = buffers
    if (performance.now() - sliceStart >= 2.0) {
      await new Promise<void>(resolve => setTimeout(resolve, 0))
      sliceStart = performance.now()
    }
  }
  return Object.keys(out).length ? out : null
}

export function writeCachedPackAudioBuffers(
  packId: string,
  sampleRate: number,
  decodedByCue: ReadonlyMap<string, readonly AudioBuffer[]> | Record<string, readonly AudioBuffer[]>,
): void {
  void (async () => {
    const entries: Array<[string, readonly AudioBuffer[]]> = decodedByCue instanceof Map
      ? [...decodedByCue.entries()]
      : Object.entries(decodedByCue)
    if (!entries.length) return

    let totalSamples = 0
    for (const [, list] of entries) {
      for (const buf of list) {
        totalSamples += buf.length * buf.numberOfChannels
      }
    }
    if (totalSamples <= 0 || totalSamples * 2 > MAX_PACK_PCM_BYTES) return

    const db = await openPcmDb()
    if (!db) return

    // Yield one task before quantizing Float32 -> Int16 so caching never stacks onto an active frame.
    await new Promise<void>(resolve => setTimeout(resolve, 0))

    const pcm = new Int16Array(totalSamples)
    const cues: Record<string, StoredClipDesc[]> = {}
    let cursor = 0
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
            pcm[cursor + i] = s >= 1 ? 32767 : s <= -1 ? -32768 : (s * 32767) | 0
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

    const record: StoredPackRecord = {
      packId,
      revKey: getPackRevKey(packId, sampleRate),
      updatedAt: Date.now(),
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
