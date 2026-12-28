// PLACEHOLDER_SC2: Progressive Mip-0 -> HD WebP texture streaming & frame-budgeted GPU hot-swap.
// Models parse and render on Frame 0 using embedded 64px/128px micro-WebP mips; full-res HD
// bitmaps decode off-main-thread in AssetDecodeWorker and swap 1 texture/frame via initTexture().
import * as T from 'three'
import {embeddedImages} from './embedded-images.mjs'
import {denseAnimationAccessors} from './dense-animation.mjs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import type {ChunkLoaderPort} from '../../application/contracts.ts'

type HdImageSpec = {
  readonly hdUri: string
  readonly hdPack: string
}

type SwapJob = {
  readonly tex: T.Texture
  readonly bitmap: TexImageSource
  readonly onDone?: () => void
}

const gltfLoader = new GLTFLoader() as GLTFLoader & {
  register(plugin: typeof embeddedImages | typeof denseAnimationAccessors): GLTFLoader
}
gltfLoader.register(embeddedImages)
gltfLoader.register(denseAnimationAccessors)

const hdBitmapCache = new Map<string, TexImageSource>()
const sharedBitmaps = new WeakSet<object>()
const waitingByUri = new Map<string, Array<{tex: T.Texture, onDone?: () => void}>>()
const packJobs = new Map<string, Promise<void>>()
const localFastJobs = new Set<Promise<unknown>>()
const liveHdJobs = new Set<Promise<unknown>>()
const activeHdJobs = new Set<Promise<unknown>>()
const upgradedTextures = new WeakSet<T.Texture>()
const queuedTextures = new WeakSet<T.Texture>()
const hdSwapQueue: SwapJob[] = []
let skippedHeavyFrames = 0
let cacheGeneration = 0

let humanEnamelJob: Promise<Record<string, TexImageSource> | null> | null = null
let humanEnamelResolved: Record<string, TexImageSource> | null = null
let deferHdPackLoads = false
let lowVramMode = false
const deferredSc2Packs = new Map<string, {chunkLoader: ChunkLoaderPort, priority: 'live' | 'idle'}>()
const deferredHumanEnamelArgs: Array<{
  maps: {
    map?: T.Texture | null
    roughnessMap?: T.Texture | null
    metalnessMap?: T.Texture | null
    normalMap?: T.Texture | null
  }
  chunkLoader: ChunkLoaderPort
  onUpgraded?: () => void
}> = []

/** Permanently suppresses HD texture pack upgrades on low-VRAM / low-quality tier (saves ~40-60% VRAM). */
export function setLowVramMode(enabled: boolean): void {
  const next = Boolean(enabled)
  if (lowVramMode === next) return
  lowVramMode = next
  if (next) {
    deferHdPackLoads = true
  } else if (!deferHdPackLoads) {
    flushDeferredHdTexturePacks()
  } else {
    deferHdPackLoads = false
    flushDeferredHdTexturePacks()
  }
}

export function setDeferHdTexturePacks(defer: boolean): void {
  if (lowVramMode) {
    deferHdPackLoads = true
    return
  }
  deferHdPackLoads = defer
  if (!defer) flushDeferredHdTexturePacks()
}

export function flushDeferredHdTexturePacks(): void {
  if (lowVramMode) return
  deferHdPackLoads = false
  if (deferredSc2Packs.size > 0) {
    const sc2Batch = [...deferredSc2Packs.entries()]
    deferredSc2Packs.clear()
    for (const [packId, item] of sc2Batch) {
      ensureHdPackLoaded(packId, item.chunkLoader, item.priority)
    }
  }
  if (deferredHumanEnamelArgs.length > 0) {
    const enamelBatch = deferredHumanEnamelArgs.splice(0)
    for (const item of enamelBatch) {
      upgradeHumanEnamelMaps(item.maps, item.chunkLoader, item.onUpgraded)
    }
  }
}

function closeBitmapLike(bmp: unknown): void {
  if (bmp && typeof bmp === 'object' && typeof (bmp as {close?: unknown}).close === 'function') {
    try { (bmp as {close(): void}).close() } catch {}
  }
}

// A model owns its preview image. Decoded HD images can outlive the scene
// and are still needed by the tavern when returning from the campaign page.
export function closeUnsharedBitmap(bmp: unknown): void {
  if (bmp && typeof bmp === 'object' && !sharedBitmaps.has(bmp)) closeBitmapLike(bmp)
}

export function purgeHdTextureCache(): void {
  cacheGeneration++
  for (const bmp of hdBitmapCache.values()) {
    closeBitmapLike(bmp)
  }
  if (humanEnamelResolved) {
    for (const bmp of Object.values(humanEnamelResolved)) {
      closeBitmapLike(bmp)
    }
    humanEnamelResolved = null
  }
  for (const job of hdSwapQueue) {
    closeBitmapLike(job.bitmap)
  }
  hdBitmapCache.clear()
  waitingByUri.clear()
  packJobs.clear()
  localFastJobs.clear()
  liveHdJobs.clear()
  activeHdJobs.clear()
  hdSwapQueue.length = 0
  humanEnamelJob = null
  deferHdPackLoads = lowVramMode
  deferredSc2Packs.clear()
  deferredHumanEnamelArgs.length = 0
}

function trackLocalFastJob(job: Promise<unknown>, packId: string, chunkLoader?: ChunkLoaderPort | null): void {
  if (!chunkLoader?.isLocalOrCached?.(packId)) return
  localFastJobs.add(job)
  void job.finally(() => {
    localFastJobs.delete(job)
  })
}

function trackActiveHdJob(job: Promise<unknown>, priority: 'live' | 'idle' = 'live'): void {
  activeHdJobs.add(job)
  if (priority === 'live') {
    liveHdJobs.add(job)
    void job.finally(() => {
      liveHdJobs.delete(job)
    })
  }
  void job.finally(() => {
    activeHdJobs.delete(job)
  })
}

export async function awaitLivePendingHdPacks(
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  flushDeferredHdTexturePacks()
  let done = 0
  while (liveHdJobs.size > 0) {
    const batch = [...liveHdJobs]
    const total = done + batch.length
    onProgress?.(done, total)
    await Promise.allSettled(
      batch.map(p => p.finally(() => {
        done++
        onProgress?.(done, Math.max(total, done + liveHdJobs.size))
      })),
    )
  }
}

export async function awaitPendingLocalHdPacks(): Promise<void> {
  flushDeferredHdTexturePacks()
  while (localFastJobs.size > 0) {
    const batch = [...localFastJobs]
    await Promise.allSettled(batch)
  }
}

export async function awaitAllPendingHdPacks(
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  flushDeferredHdTexturePacks()
  let done = 0
  while (activeHdJobs.size > 0) {
    const batch = [...activeHdJobs]
    const total = done + batch.length
    onProgress?.(done, total)
    await Promise.allSettled(
      batch.map(p => p.finally(() => {
        done++
        onProgress?.(done, Math.max(total, done + activeHdJobs.size))
      })),
    )
  }
}

const MATERIAL_TEX_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'specularIntensityMap',
  'specularColorMap',
  'sheenColorMap',
  'sheenRoughnessMap',
] as const

function enqueueSwap(tex: T.Texture, bitmap: TexImageSource, onDone?: () => void): void {
  if (upgradedTextures.has(tex) || queuedTextures.has(tex)) return
  queuedTextures.add(tex)
  hdSwapQueue.push({tex, bitmap, onDone})
}

type FieldParser = {
  json?: {
    images?: Array<{extras?: {hdUri?: unknown, hdPack?: unknown}}>
    textures?: Array<{source?: unknown}>
  }
  extensions?: {KHR_binary_glTF?: {header?: {version?: number}}}
  associations?: Map<unknown, {textures?: number}>
}

function glbHdImages(parser: FieldParser): ReadonlyMap<number, HdImageSpec> | null {
  // Use the GLB document Three already decoded, including the original
  // texture indices. The parser can also read plain JSON, which has no HD pack.
  if (parser.extensions?.KHR_binary_glTF?.header?.version !== 2) return null
  const images = parser.json?.images
  if (!Array.isArray(images)) return null
  const specs = new Map<number, HdImageSpec>()
  images.forEach((image, idx) => {
    const hdUri = image?.extras?.hdUri
    const hdPack = image?.extras?.hdPack
    if (typeof hdUri === 'string' && typeof hdPack === 'string') specs.set(idx, {hdUri, hdPack})
  })
  return specs.size ? specs : null
}

function ensureHdPackLoaded(
  packId: string,
  chunkLoader: ChunkLoaderPort,
  priority: 'live' | 'idle' = 'live',
): void {
  const loadModule = chunkLoader.loadModule
  const existing = packJobs.get(packId)
  if (existing) {
    if (priority === 'live' && !liveHdJobs.has(existing)) {
      liveHdJobs.add(existing)
      void existing.finally(() => {
        liveHdJobs.delete(existing)
      })
    }
    return
  }
  if (!loadModule) return
  if (deferHdPackLoads) {
    const prev = deferredSc2Packs.get(packId)
    if (!prev || priority === 'live') {
      deferredSc2Packs.set(packId, {chunkLoader, priority})
    }
    return
  }
  const gen = cacheGeneration
  const job = (async () => {
    const mod = await loadModule<{default?: Record<string, unknown>} | Record<string, unknown>>(packId)
    const rawRecord: Record<string, unknown> | undefined =
      (mod && typeof mod === 'object' && 'default' in mod && mod.default && typeof mod.default === 'object')
        ? (mod.default as Record<string, unknown>)
        : (mod as Record<string, unknown> | undefined)
    if (!rawRecord || typeof rawRecord !== 'object') return

    const decoded = chunkLoader.decodeTextures
      ? await chunkLoader.decodeTextures(rawRecord)
      : (rawRecord as Record<string, TexImageSource>)

    if (gen !== cacheGeneration) {
      for (const bmp of Object.values(decoded)) closeBitmapLike(bmp)
      return
    }

    for (const [uri, bmp] of Object.entries(decoded)) {
      if (!bmp) continue
      if (typeof bmp === 'object') sharedBitmaps.add(bmp as object)
      hdBitmapCache.set(uri, bmp)
      const waiters = waitingByUri.get(uri)
      if (waiters) {
        waitingByUri.delete(uri)
        for (const w of waiters) enqueueSwap(w.tex, bmp, w.onDone)
      }
    }
  })().catch(() => {
    packJobs.delete(packId)
  })
  packJobs.set(packId, job)
  trackActiveHdJob(job, priority)
  trackLocalFastJob(job, packId, chunkLoader)
}

export async function parseSc2Gltf(
  bytes: Uint8Array,
  chunkLoader?: ChunkLoaderPort | null,
  onTextureUpgraded?: () => void,
  priority: 'live' | 'idle' = 'live',
): Promise<GLTF> {
  const ab = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? (bytes.buffer as ArrayBuffer)
    : (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)

  // Instant Frame-0 parse using embedded 64px micro-WebP mips (zero network wait)
  const gltf = await gltfLoader.parseAsync(ab, '')

  const parser = gltf.parser as FieldParser
  const imageSpecs = chunkLoader?.loadModule ? glbHdImages(parser) : null
  if (imageSpecs && chunkLoader?.loadModule) {
    const {associations, json} = parser
    const seenTex = new Set<T.Texture>()
    const neededPacks = new Set<string>()

    gltf.scene.traverse((node: {isMesh?: boolean; material?: unknown}) => {
      if (!node.isMesh || !node.material) return
      const mats = Array.isArray(node.material) ? node.material : [node.material]
      for (const mat of mats) {
        const rec = mat as Record<string, unknown>
        for (const key of MATERIAL_TEX_KEYS) {
          const tex = rec[key]
          if (!(tex instanceof T.Texture) || seenTex.has(tex)) continue
          seenTex.add(tex)
          const gltfTexIdx = associations?.get(tex)?.textures
          const imgIdx = gltfTexIdx === undefined ? undefined : json?.textures?.[gltfTexIdx]?.source
          let spec = typeof imgIdx === 'number' ? imageSpecs.get(imgIdx) : undefined
          // GLTFLoader r170 clones textures that use another UV set, without
          // copying the parser association. The clone retains the image extras.
          // Resolve only entries declared by this GLB, including the zealot's
          // UV1 emissive mask, which would otherwise stay at preview resolution.
          if (!spec && tex.channel > 0 && tex.userData.hdUri) {
            for (const image of imageSpecs.values()) {
              if (image.hdUri === tex.userData.hdUri && image.hdPack === tex.userData.hdPack) {
                spec = image
                break
              }
            }
          }
          if (!spec) continue

          const readyBmp = hdBitmapCache.get(spec.hdUri)
          if (readyBmp) {
            enqueueSwap(tex, readyBmp, onTextureUpgraded)
          } else {
            const list = waitingByUri.get(spec.hdUri) ?? []
            list.push({tex, onDone: onTextureUpgraded})
            waitingByUri.set(spec.hdUri, list)
            neededPacks.add(spec.hdPack)
          }
        }
      }
    })

    for (const packId of neededPacks) {
      ensureHdPackLoaded(packId, chunkLoader, priority)
    }
  }

  return gltf
}

export function upgradeHumanEnamelMaps(
  maps: {
    map?: T.Texture | null
    roughnessMap?: T.Texture | null
    metalnessMap?: T.Texture | null
    normalMap?: T.Texture | null
  } | null | undefined,
  chunkLoader?: ChunkLoaderPort | null,
  onUpgraded?: () => void,
): void {
  const loadModule = chunkLoader?.loadModule
  if (!maps || !loadModule || !chunkLoader) return
  if (
    humanEnamelResolved &&
    Object.values(humanEnamelResolved).some(
      bmp => bmp && typeof bmp === 'object' && 'width' in bmp && (bmp as {width: number}).width === 0,
    )
  ) {
    humanEnamelResolved = null
    humanEnamelJob = null
  }
  if (deferHdPackLoads && !humanEnamelResolved && !humanEnamelJob) {
    deferredHumanEnamelArgs.push({maps, chunkLoader, onUpgraded})
    return
  }
  if (!humanEnamelJob) {
    const gen = cacheGeneration
    humanEnamelJob = (async () => {
      const mod = await loadModule<{default?: Record<string, unknown>} | Record<string, unknown>>(
        'presentation/models/human-enamel-hd.js',
      )
      const rawRecord: Record<string, unknown> | undefined =
        (mod && typeof mod === 'object' && 'default' in mod && mod.default && typeof mod.default === 'object')
          ? (mod.default as Record<string, unknown>)
          : (mod as Record<string, unknown> | undefined)
      if (!rawRecord) return null
      const decoded = chunkLoader.decodeTextures
        ? await chunkLoader.decodeTextures(rawRecord)
        : (rawRecord as Record<string, TexImageSource>)
      if (gen !== cacheGeneration) {
        for (const bmp of Object.values(decoded)) closeBitmapLike(bmp)
        return null
      }
      for (const bmp of Object.values(decoded)) {
        if (bmp && typeof bmp === 'object') sharedBitmaps.add(bmp as object)
      }
      humanEnamelResolved = decoded
      return decoded
    })().catch(() => {
      humanEnamelJob = null
      return null
    })
    trackActiveHdJob(humanEnamelJob)
    trackLocalFastJob(humanEnamelJob, 'presentation/models/human-enamel-hd.js', chunkLoader)
  }

  void humanEnamelJob.then(decoded => {
    if (!decoded) return
    if (maps.map && decoded.base) enqueueSwap(maps.map, decoded.base, onUpgraded)
    if (maps.roughnessMap && decoded.mr) enqueueSwap(maps.roughnessMap, decoded.mr, onUpgraded)
    if (maps.metalnessMap && maps.metalnessMap !== maps.roughnessMap && decoded.mr) {
      enqueueSwap(maps.metalnessMap, decoded.mr, onUpgraded)
    }
    if (maps.normalMap && decoded.normal) enqueueSwap(maps.normalMap, decoded.normal, onUpgraded)
  })
}

/**
 * Frame-budgeted GPU texture hot-swapper:
 * Deallocates old 64px/128px immutable texStorage2D handle via `tex.dispose()`,
 * swaps in a fresh `THREE.Source(hdBitmap)`, and pre-initializes on GPU (max 1/frame in combat).
 */
export function hasPendingHdTextureSwaps(): boolean {
  return hdSwapQueue.length > 0
}

export function pumpHdTextureSwaps(
  renderer: { initTexture?(texture: T.Texture): void; hasInitialized?(): boolean; isWebGPURenderer?: boolean } | null | undefined,
  frameDtMs = 16,
  maxUploads = 1,
): number {
  if (!renderer || hdSwapQueue.length === 0) return 0
  if (renderer.isWebGPURenderer && typeof renderer.hasInitialized === 'function' && !renderer.hasInitialized()) return 0
  if (frameDtMs > 13.5 && skippedHeavyFrames < 4) {
    skippedHeavyFrames++
    return 0
  }
  skippedHeavyFrames = 0

  let uploaded = 0
  while (uploaded < maxUploads && hdSwapQueue.length > 0) {
    const job = hdSwapQueue.shift()!
    const {tex, bitmap, onDone} = job
    if (upgradedTextures.has(tex)) continue
    upgradedTextures.add(tex)

    const prevData = tex.source?.data as {close?: () => void} | undefined
    tex.dispose()
    tex.source = new T.Source(bitmap)
    tex.needsUpdate = true
    try { renderer.initTexture?.(tex) } catch {}

    if (prevData !== bitmap) closeUnsharedBitmap(prevData)
    onDone?.()
    uploaded++
  }
  return uploaded
}
