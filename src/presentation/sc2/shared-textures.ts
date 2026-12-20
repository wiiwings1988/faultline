// PLACEHOLDER_SC2: Shared WebP texture bank resolver for deduplicated SC2 placeholder GLBs.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import type {ChunkLoaderPort} from '../../application/contracts.ts'

const sharedUrlMap = new Map<string, string>()
const loadedPackPromises = new Map<string, Promise<void>>()

const sharedManager = new T.LoadingManager()
sharedManager.setURLModifier((url: string) => {
  const clean = url.replace(/^(?:\.\/)+/, '')
  return sharedUrlMap.get(clean) ?? url
})

const sharedGltfLoader = new GLTFLoader(sharedManager)
const utf8Decoder = new TextDecoder()

function readRequiredTexPacks(bytes: Uint8Array): readonly string[] {
  if (bytes.byteLength < 28) return []
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) return []
  const jsonLen = dv.getUint32(12, true)
  if (20 + jsonLen > bytes.byteLength || dv.getUint32(16, true) !== 0x4e4f534a) return []
  const jsonText = utf8Decoder.decode(bytes.subarray(20, 20 + jsonLen))
  if (!jsonText.includes('"sc2SharedTexPacks"')) return []
  try {
    const parsed = JSON.parse(jsonText) as {extras?: {sc2SharedTexPacks?: unknown}}
    const packs = parsed?.extras?.sc2SharedTexPacks
    if (Array.isArray(packs)) {
      return packs.filter((p): p is string => typeof p === 'string' && p.length > 0)
    }
  } catch {
    // Let GLTFLoader surface any malformed JSON diagnostics.
  }
  return []
}

async function ensureSharedTexPacks(
  packs: readonly string[],
  chunkLoader?: ChunkLoaderPort | null,
): Promise<void> {
  if (!packs.length || !chunkLoader?.loadModule) return
  await Promise.all(packs.map(packId => {
    let job = loadedPackPromises.get(packId)
    if (!job) {
      job = chunkLoader.loadModule<{default?: Record<string, string>} | Record<string, string>>(packId).then(mod => {
        const record = (mod && typeof mod === 'object' && 'default' in mod && mod.default && typeof mod.default === 'object')
          ? mod.default
          : (mod as Record<string, string> | undefined)
        if (record && typeof record === 'object') {
          for (const [uri, dataUrl] of Object.entries(record)) {
            if (typeof dataUrl === 'string') sharedUrlMap.set(uri, dataUrl)
          }
        }
      }).catch(err => {
        loadedPackPromises.delete(packId)
        throw err
      })
      loadedPackPromises.set(packId, job)
    }
    return job
  }))
}

export async function parseSc2Gltf(
  bytes: Uint8Array,
  chunkLoader?: ChunkLoaderPort | null,
): Promise<GLTF> {
  const packs = readRequiredTexPacks(bytes)
  if (packs.length) await ensureSharedTexPacks(packs, chunkLoader)
  const ab = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? (bytes.buffer as ArrayBuffer)
    : (bytes.slice().buffer as ArrayBuffer)
  return sharedGltfLoader.parseAsync(ab, '')
}
