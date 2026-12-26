// PLACEHOLDER_SC2: External Campaign DLC Pack Downloader & Persistent CacheStorage Manager.
// Downloads standalone `.cpk` binary archives from `campaign-dlc/` on demand before a campaign
// mission starts, reporting real-time byte progress and caching offline in CacheStorage.

function resolveDlcCacheName(): string {
  if (typeof location === 'undefined' || !/^https?:$/i.test(location.protocol)) {
    return 'faultline-campaign-dlc-v1'
  }
  const dir = location.pathname.replace(/\/[^/]*\.html?$/i, '/').replace(/\/+$/, '')
  return dir && dir !== '/faultline' ? `faultline-campaign-dlc-v1:${dir}` : 'faultline-campaign-dlc-v1'
}

const CACHE_NAME = resolveDlcCacheName()

export interface CampaignDlcPackMeta {
  readonly id: string
  readonly file: string
  readonly bytes: number
  readonly sha256: string
  readonly labelZh: string
  readonly fileCount: number
}

export interface CampaignDlcManifest {
  readonly format: 'cpk1'
  readonly version: number
  readonly totalBytes: number
  readonly packs: Readonly<Record<string, CampaignDlcPackMeta>>
}

export interface CampaignDlcInspectResult {
  readonly manifestReady: boolean
  readonly totalBytes: number
  readonly cachedBytes: number
  readonly missingBytes: number
  readonly missingPacks: readonly CampaignDlcPackMeta[]
  readonly allPacks: readonly CampaignDlcPackMeta[]
  readonly allReady: boolean
  readonly error?: string
}

export interface CampaignDlcProgress {
  readonly totalBytes: number
  readonly loadedBytes: number
  readonly cachedBytes: number
  readonly speedBps: number
  readonly activePackId: string
  readonly activeLabel: string
  readonly progressPct: number
}

interface ParsedEntry {
  readonly bytes: Uint8Array
  readonly mime: string
  objectUrl?: string
}

function resolveDlcBaseUrl(): string {
  if (typeof location === 'undefined') return 'out/campaign-dlc/'
  try {
    const params = new URLSearchParams(location.search)
    const custom = params.get('dlcBase')
    if (custom) return custom.endsWith('/') ? custom : custom + '/'
  } catch { /* ignore */ }
  const isRoot = /\/StarCraft3\.html$/i.test(location.pathname)
  return (isRoot ? 'out/' : '') + 'campaign-dlc/'
}

function supportsCacheStorage(): boolean {
  return typeof caches !== 'undefined' && typeof location !== 'undefined' && location.protocol !== 'file:'
}

class CampaignDlcManager {
  private manifestPromise: Promise<CampaignDlcManifest> | null = null
  private manifestCache: CampaignDlcManifest | null = null
  private mountedPacks = new Set<string>()
  private entries = new Map<string, ParsedEntry>()
  private pendingMounts = new Map<string, Promise<void>>()

  getBaseUrl(): string {
    return resolveDlcBaseUrl()
  }

  async fetchManifest(force = false): Promise<CampaignDlcManifest> {
    if (!force && this.manifestCache) return this.manifestCache
    if (!force && this.manifestPromise) return this.manifestPromise
    const url = `${this.getBaseUrl()}manifest.json?v=${Date.now()}`
    this.manifestPromise = fetch(url, {cache: 'no-store'})
      .then(async res => {
        if (!res.ok) throw new Error(`战役扩展包清单加载失败 (${res.status})`)
        const data = (await res.json()) as CampaignDlcManifest
        if (data.format !== 'cpk1' || !data.packs) throw new Error('战役扩展包清单格式无效')
        this.manifestCache = data
        return data
      })
      .catch(err => {
        this.manifestPromise = null
        throw err
      })
    return this.manifestPromise
  }

  private packUrl(meta: CampaignDlcPackMeta): string {
    return `${this.getBaseUrl()}${meta.file}`
  }

  private async isPackCached(meta: CampaignDlcPackMeta): Promise<boolean> {
    if (this.mountedPacks.has(meta.id)) return true
    if (!supportsCacheStorage()) return false
    try {
      const cache = await caches.open(CACHE_NAME)
      const hit = await cache.match(this.packUrl(meta))
      return Boolean(hit)
    } catch {
      return false
    }
  }

  async inspectPacks(packIds: readonly string[]): Promise<CampaignDlcInspectResult> {
    try {
      const manifest = await this.fetchManifest()
      const allPacks: CampaignDlcPackMeta[] = []
      for (const id of packIds) {
        const meta = manifest.packs[id]
        if (meta) allPacks.push(meta)
      }
      let totalBytes = 0
      let cachedBytes = 0
      const missingPacks: CampaignDlcPackMeta[] = []
      for (const meta of allPacks) {
        totalBytes += meta.bytes
        if (await this.isPackCached(meta)) {
          cachedBytes += meta.bytes
        } else {
          missingPacks.push(meta)
        }
      }
      return {
        manifestReady: true,
        totalBytes,
        cachedBytes,
        missingBytes: Math.max(0, totalBytes - cachedBytes),
        missingPacks,
        allPacks,
        allReady: missingPacks.length === 0 && allPacks.length > 0,
      }
    } catch (err) {
      return {
        manifestReady: false,
        totalBytes: 0,
        cachedBytes: 0,
        missingBytes: 0,
        missingPacks: [],
        allPacks: [],
        allReady: false,
        error: String(err instanceof Error ? err.message : err),
      }
    }
  }

  private parseCpkIntoStore(packId: string, buf: ArrayBuffer): void {
    const view = new DataView(buf)
    if (buf.byteLength < 8) throw new Error(`扩展包 ${packId} 已损坏`)
    const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
    if (magic !== 'CPK1') throw new Error(`扩展包 ${packId} 魔数无效: ${magic}`)
    const headerLen = view.getUint32(4, true)
    const headerBytes = new Uint8Array(buf, 8, headerLen)
    const header = JSON.parse(new TextDecoder('utf-8').decode(headerBytes)) as {
      packId: string
      entries: Record<string, [number, number, string]>
    }
    const payloadBase = 8 + headerLen
    for (const [key, [off, len, mime]] of Object.entries(header.entries)) {
      const slice = new Uint8Array(buf, payloadBase + off, len)
      this.entries.set(key, {bytes: slice, mime})
    }
    this.mountedPacks.add(packId)
  }

  private async mountSinglePack(
    meta: CampaignDlcPackMeta,
    onChunkBytes: (deltaBytes: number) => void,
  ): Promise<void> {
    if (this.mountedPacks.has(meta.id)) {
      onChunkBytes(meta.bytes)
      return
    }
    const inflight = this.pendingMounts.get(meta.id)
    if (inflight) {
      await inflight
      return
    }
    const task = (async () => {
      const url = this.packUrl(meta)
      let cache: Cache | null = null
      if (supportsCacheStorage()) {
        try {
          cache = await caches.open(CACHE_NAME)
          const cachedRes = await cache.match(url)
          if (cachedRes) {
            const buf = await cachedRes.arrayBuffer()
            if (buf.byteLength === meta.bytes) {
              this.parseCpkIntoStore(meta.id, buf)
              onChunkBytes(meta.bytes)
              return
            }
          }
        } catch { /* fall through to network */ }
      }

      const res = await fetch(url)
      if (!res.ok) throw new Error(`下载战役扩展包 ${meta.file} 失败 (${res.status})`)
      let arrayBuf: ArrayBuffer
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader()
        const chunks: Uint8Array[] = []
        let received = 0
        while (true) {
          const {done, value} = await reader.read()
          if (done) break
          if (value && value.byteLength > 0) {
            chunks.push(value)
            received += value.byteLength
            onChunkBytes(value.byteLength)
          }
        }
        const merged = new Uint8Array(received)
        let pos = 0
        for (const c of chunks) {
          merged.set(c, pos)
          pos += c.byteLength
        }
        arrayBuf = merged.buffer
      } else {
        arrayBuf = await res.arrayBuffer()
        onChunkBytes(arrayBuf.byteLength)
      }

      if (cache) {
        try {
          await cache.put(
            url,
            new Response(arrayBuf.slice(0), {
              headers: {
                'Content-Type': 'application/octet-stream',
                'Content-Length': String(arrayBuf.byteLength),
              },
            }),
          )
        } catch { /* quota exceeded - keep in memory */ }
      }
      this.parseCpkIntoStore(meta.id, arrayBuf)
    })().finally(() => {
      this.pendingMounts.delete(meta.id)
    })
    this.pendingMounts.set(meta.id, task)
    await task
  }

  async ensurePacksDownloaded(
    packIds: readonly string[],
    onProgress?: (progress: CampaignDlcProgress) => void,
  ): Promise<void> {
    const manifest = await this.fetchManifest()
    const list: CampaignDlcPackMeta[] = []
    for (const id of packIds) {
      const m = manifest.packs[id]
      if (m) list.push(m)
    }
    const totalBytes = list.reduce((s, m) => s + m.bytes, 0)
    let loadedBytes = 0
    let cachedBytes = 0
    for (const m of list) {
      if (await this.isPackCached(m)) cachedBytes += m.bytes
    }
    const startedAt = performance.now()
    let netBytes = 0

    const emit = (meta: CampaignDlcPackMeta) => {
      const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000)
      onProgress?.({
        totalBytes,
        loadedBytes: Math.min(totalBytes, loadedBytes),
        cachedBytes,
        speedBps: netBytes > 0 ? netBytes / elapsedSec : 0,
        activePackId: meta.id,
        activeLabel: meta.labelZh,
        progressPct: totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 100,
      })
    }

    for (const meta of list) {
      const wasCached = await this.isPackCached(meta)
      emit(meta)
      await this.mountSinglePack(meta, delta => {
        loadedBytes += delta
        if (!wasCached) netBytes += delta
        emit(meta)
      })
    }
  }

  private getObjectUrl(entry: ParsedEntry): string {
    if (!entry.objectUrl) {
      const copy = new Uint8Array(entry.bytes.byteLength)
      copy.set(entry.bytes)
      entry.objectUrl = URL.createObjectURL(new Blob([copy], {type: entry.mime}))
    }
    return entry.objectUrl
  }

  private collectUrlMap(prefix: string): Record<string, string> {
    const out: Record<string, string> = {}
    for (const [k, entry] of this.entries) {
      if (k.startsWith(prefix)) {
        out[k.slice(prefix.length)] = this.getObjectUrl(entry)
      }
    }
    return out
  }

  isVirtualReady(virtualId: string): boolean {
    if (!virtualId.startsWith('campaign-dlc:')) return false
    const path = virtualId.slice('campaign-dlc:'.length)
    if (path === 'portraits' || path === 'sfx' || path === 'music') {
      return this.mountedPacks.has('campaign-core')
    }
    if (path.startsWith('voices/')) {
      const mid = path.split('/')[1]
      return this.mountedPacks.has(`mission-${mid}`)
    }
    return this.entries.has(path)
  }

  resolveBinary(virtualId: string): Uint8Array {
    const path = virtualId.slice('campaign-dlc:'.length)
    const entry = this.entries.get(path)
    if (!entry) throw new Error(`战役扩展包资源尚未下载：${virtualId}`)
    return entry.bytes
  }

  resolveModule<T = unknown>(virtualId: string): T {
    const path = virtualId.slice('campaign-dlc:'.length)
    if (path === 'portraits') return {default: this.collectUrlMap('portraits/')} as T
    if (path === 'sfx') return {default: this.collectUrlMap('sfx/')} as T
    if (path === 'music') return {default: this.collectUrlMap('music/')} as T
    if (path.startsWith('voices/')) {
      // campaign-dlc:voices/traynor01/zh
      return {default: this.collectUrlMap(path + '/')} as T
    }
    if (path.startsWith('maps/')) {
      const entry = this.entries.get(path)
      if (!entry) throw new Error(`战役关卡包尚未下载：${virtualId}`)
      const json = JSON.parse(new TextDecoder('utf-8').decode(entry.bytes))
      return {default: json} as T
    }
    if (path.startsWith('models/') || path.startsWith('doodads/')) {
      return {default: this.resolveBinary(virtualId)} as T
    }
    throw new Error(`未知战役扩展包路径：${virtualId}`)
  }

  async clearCache(): Promise<void> {
    for (const entry of this.entries.values()) {
      if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl)
    }
    this.entries.clear()
    this.mountedPacks.clear()
    this.manifestCache = null
    this.manifestPromise = null
    if (supportsCacheStorage()) {
      try {
        await caches.delete(CACHE_NAME)
      } catch { /* ignore */ }
    }
  }
}

export const campaignDlc = new CampaignDlcManager()
