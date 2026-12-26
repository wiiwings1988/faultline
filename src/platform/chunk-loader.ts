// Platform adapter for file:// and https:// on-demand script chunks + persistent CacheStorage scheduler.
import type {ChunkLoaderPort, RawVoiceClip, StyleHandle} from '../application/contracts.ts'
import {campaignDlc} from './campaign-dlc.ts'

export type PreloadPriority = 'blocking' | 'predictive' | 'idle'

export type PreloadSnapshot = {
  readonly totalFiles: number
  readonly doneFiles: number
  readonly totalBytes: number
  readonly loadedBytes: number
  readonly cachedBytes: number
  readonly speedBps: number
  readonly activeFile: string
}

export type PreloadOptions = {
  readonly priority?: PreloadPriority
  readonly concurrency?: number
  readonly onProgress?: (snap: PreloadSnapshot) => void
  readonly signal?: AbortSignal
}

export type RuntimeCacheSummary = {
  readonly totalRuntimeBytes: number
  readonly cachedBytes: number
  readonly loadedBytes: number
  readonly persistentSupported: boolean
  readonly allLazyFiles: readonly string[]
}

export type BackgroundPrefetchStatus = {
  readonly active: boolean
  readonly paused: boolean
  readonly inFlightFiles: number
  readonly remainingFiles: number
  readonly doneFiles: number
  readonly totalFiles: number
  readonly cachedBytes: number
  readonly totalBytes: number
  readonly speedBps: number
}

export type BackgroundPrefetchOptions = {
  readonly concurrency?: number
  readonly paused?: boolean
}

interface GlobalFaultlineLoader {
  hasFile(file: string): boolean
  isLoaded(file: string): boolean
  isFileLocalOrCached?(file: string): boolean
  isGroupLocalOrCached?(targets: readonly string[]): boolean
  inspectGroup(targets: readonly string[]): PreloadSnapshot
  preloadGroup(targets: readonly string[], options?: PreloadOptions): Promise<void>
  getCacheSummary(): RuntimeCacheSummary
  initCache(): Promise<unknown>
  decodeDataUrlsToBitmaps?(record: Record<string, unknown>): Promise<Record<string, TexImageSource>>
  unloadModules?(matchFn: (file: string) => boolean): number
  setBackgroundPrefetchQueue?(targets: readonly string[], options?: BackgroundPrefetchOptions): Promise<void>
  setBackgroundPrefetchPaused?(paused: boolean): void
  holdBlockingTargets?(targets: readonly string[]): () => void
  getPrefetchStatus?(): BackgroundPrefetchStatus
  onPrefetchProgress?(fn: (status: BackgroundPrefetchStatus) => void): () => void
}

function getNativeLoader(): GlobalFaultlineLoader | undefined {
  return (globalThis as {__FAULTLINE_LOADER__?: GlobalFaultlineLoader}).__FAULTLINE_LOADER__
}

export const chunkLoader: ChunkLoaderPort = {
  async loadBinary(packId: string): Promise<Uint8Array> {
    if (packId.startsWith('campaign-dlc:')) {
      return campaignDlc.resolveBinary(packId)
    }
    const mod = await LOAD_CHUNK(packId)
    const data = mod?.default
    if (!(data instanceof Uint8Array)) throw new Error('无效三维资源包 ' + packId)
    return data
  },
  async loadLowPriorityBinary(packId: string): Promise<Uint8Array> {
    if (packId.startsWith('campaign-dlc:')) {
      return campaignDlc.resolveBinary(packId)
    }
    const loader = getNativeLoader()
    if (loader) {
      await loader.preloadGroup([packId], {priority: 'idle', concurrency: 1})
    }
    const mod = await LOAD_CHUNK(packId)
    const data = mod?.default
    if (!(data instanceof Uint8Array)) throw new Error('无效三维资源包 ' + packId)
    return data
  },
  async loadVoiceSet(packId: string): Promise<Partial<Record<string, readonly RawVoiceClip[]>>> {
    const mod = await LOAD_CHUNK(packId)
    const data = mod?.default
    if (!data || typeof data !== 'object') throw new Error('无效语音资源包 ' + packId)
    return data as Partial<Record<string, readonly RawVoiceClip[]>>
  },
  async loadModule<T = unknown>(packId: string): Promise<T> {
    if (packId.startsWith('campaign-dlc:')) {
      return campaignDlc.resolveModule<T>(packId)
    }
    return (await LOAD_CHUNK(packId)) as T
  },
  async loadStyle(styleId: string): Promise<StyleHandle> {
    const link = await LOAD_CHUNK(styleId)
    if (!(link instanceof HTMLLinkElement)) throw new Error('无效样式资源包 ' + styleId)
    return link
  },
  async decodeTextures(record: Record<string, unknown>): Promise<Record<string, TexImageSource>> {
    const loader = getNativeLoader()
    if (loader?.decodeDataUrlsToBitmaps) {
      return loader.decodeDataUrlsToBitmaps(record)
    }
    const out: Record<string, TexImageSource> = {}
    await Promise.all(Object.entries(record).map(async ([k, val]) => {
      if (typeof val !== 'string') {
        if (val) out[k] = val as TexImageSource
        return
      }
      await new Promise<void>(resolve => {
        const img = new Image()
        img.onload = () => { out[k] = img; resolve() }
        img.onerror = () => resolve()
        img.src = val
      })
    }))
    return out
  },
  isLocalOrCached(packId: string): boolean {
    if (packId.startsWith('campaign-dlc:')) {
      return campaignDlc.isVirtualReady(packId)
    }
    const loader = getNativeLoader()
    if (loader?.isFileLocalOrCached) return loader.isFileLocalOrCached(packId)
    return typeof location !== 'undefined' && location.protocol === 'file:'
  },
}

export const runtimeAssetLoader = {
  hasFile(file: string): boolean {
    return getNativeLoader()?.hasFile(file) ?? false
  },
  isLoaded(file: string): boolean {
    return getNativeLoader()?.isLoaded(file) ?? false
  },
  async isGroupLocalOrCached(targets: readonly string[]): Promise<boolean> {
    const loader = getNativeLoader()
    if (!loader) return true
    await loader.initCache()
    if (loader.isGroupLocalOrCached) return loader.isGroupLocalOrCached(targets)
    const snap = loader.inspectGroup(targets)
    return snap.doneFiles >= snap.totalFiles || (snap.totalBytes > 0 && snap.cachedBytes >= snap.totalBytes)
  },
  inspectGroup(targets: readonly string[]): PreloadSnapshot {
    const loader = getNativeLoader()
    if (!loader) {
      return {totalFiles: 0, doneFiles: 0, totalBytes: 0, loadedBytes: 0, cachedBytes: 0, speedBps: 0, activeFile: ''}
    }
    return loader.inspectGroup(targets)
  },
  async preloadGroup(targets: readonly string[], options?: PreloadOptions): Promise<void> {
    const loader = getNativeLoader()
    if (!loader) {
      await Promise.all(targets.map(t => LOAD_CHUNK(t)))
      return
    }
    await loader.preloadGroup(targets, options)
  },
  async initCache(): Promise<void> {
    await getNativeLoader()?.initCache()
  },
  getCacheSummary(): RuntimeCacheSummary {
    const loader = getNativeLoader()
    if (!loader) {
      return {totalRuntimeBytes: 0, cachedBytes: 0, loadedBytes: 0, persistentSupported: false, allLazyFiles: []}
    }
    return loader.getCacheSummary()
  },
  async setBackgroundPrefetchQueue(targets: readonly string[], options?: BackgroundPrefetchOptions): Promise<void> {
    await getNativeLoader()?.setBackgroundPrefetchQueue?.(targets, options)
  },
  setBackgroundPrefetchPaused(paused: boolean): void {
    getNativeLoader()?.setBackgroundPrefetchPaused?.(paused)
  },
  holdBlockingTargets(targets: readonly string[]): () => void {
    return getNativeLoader()?.holdBlockingTargets?.(targets) ?? (() => {})
  },
  getPrefetchStatus(): BackgroundPrefetchStatus {
    return getNativeLoader()?.getPrefetchStatus?.() ?? {
      active: false,
      paused: false,
      inFlightFiles: 0,
      remainingFiles: 0,
      doneFiles: 0,
      totalFiles: 0,
      cachedBytes: 0,
      totalBytes: 0,
      speedBps: 0,
    }
  },
  onPrefetchProgress(fn: (status: BackgroundPrefetchStatus) => void): () => void {
    return getNativeLoader()?.onPrefetchProgress?.(fn) ?? (() => {})
  },
  unloadModules(matchFn: (file: string) => boolean): number {
    return getNativeLoader()?.unloadModules?.(matchFn) ?? 0
  },
  unloadOutOfGameModules(): number {
    return getNativeLoader()?.unloadModules?.(file =>
      file.startsWith('presentation/ui/pages/main-menu/scene/packs/') ||
      file.startsWith('presentation/sc2/packs/model-sm') ||
      file.startsWith('presentation/sc2/packs/bgm-'),
    ) ?? 0
  },
  unloadInGameModules(): number {
    return getNativeLoader()?.unloadModules?.(file =>
      file === 'platform/worker.js' ||
      file === 'platform/match.js' ||
      file.startsWith('presentation/ui/pages/battle-hud/') ||
      (file.startsWith('presentation/stage/') &&
        file !== 'presentation/stage/hangar-host.js' &&
        file !== 'presentation/stage/lobby-hangar.js') ||
      file.startsWith('presentation/hud/') ||
      file.startsWith('presentation/models/') ||
      file.startsWith('presentation/effects/') ||
      file.startsWith('presentation/voice/') ||
      (file.startsWith('presentation/sc2/packs/') &&
        file !== 'presentation/sc2/packs/sfx-interaction.js' &&
        !file.startsWith('presentation/sc2/packs/bgm-') &&
        !file.startsWith('presentation/sc2/packs/model-sm')),
    ) ?? 0
  },
}
