import * as T from 'three'
import type {Wc3UgcAssetMap} from '../../domain/shared.ts'
import {decodeWc3Image, type DecodedUgcImage} from './blp.ts'
import {parseWc3MdxRig} from './mdx.ts'

export type UgcRigBundle = {
  readonly scene: T.Group
  readonly animations: T.AnimationClip[]
}

function normKey(raw: string): string {
  return raw.trim().replace(/\//g, '\\').replace(/^\\+/, '').toUpperCase()
}

function baseNameOf(norm: string): string {
  const idx = norm.lastIndexOf('\\')
  return idx >= 0 ? norm.slice(idx + 1) : norm
}

function stripExt(name: string): string {
  return name.replace(/\.[A-Z0-9]{2,4}$/, '')
}

/**
 * Match-scoped registry for custom `.blp` / `.tga` icons & textures and `.mdx` models
 * extracted from an imported Warcraft III UGC `.w3x` archive.
 * Deterministically revokes Blob URLs and disposes WebGL resources on match exit/reset.
 */
class Wc3UgcAssetPool {
  private readonly rawByPath = new Map<string, Uint8Array>()
  private readonly rawByBase = new Map<string, Uint8Array>()
  private readonly rawByStem = new Map<string, Uint8Array>()

  private readonly baseByPath = new Map<string, Uint8Array>()
  private readonly baseByBase = new Map<string, Uint8Array>()
  private readonly baseByStem = new Map<string, Uint8Array>()

  private readonly decodedImages = new Map<string, DecodedUgcImage | null>()
  private readonly decodedRigs = new Map<string, UgcRigBundle | null>()
  private readonly audioUrls = new Map<string, string | null>()

  get active(): boolean {
    return this.rawByPath.size > 0
  }

  get hasBaseTextures(): boolean {
    return this.baseByPath.size > 0
  }

  installBaseTextures(encodedMap?: Readonly<Record<string, string>>): void {
    if (!encodedMap || this.baseByPath.size > 0) return
    for (const [rawPath, b64] of Object.entries(encodedMap)) {
      if (!b64) continue
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const norm = normKey(rawPath)
      const base = baseNameOf(norm)
      const stem = stripExt(base)
      this.baseByPath.set(norm, bytes)
      if (!this.baseByBase.has(base)) this.baseByBase.set(base, bytes)
      if (!this.baseByStem.has(stem)) this.baseByStem.set(stem, bytes)
    }
  }

  clear(): void {
    for (const img of this.decodedImages.values()) {
      if (!img) continue
      img.texture.dispose()
      if (img.revokeOnDispose && img.url && typeof URL !== 'undefined') {
        try { URL.revokeObjectURL(img.url) } catch { /* ignore */ }
      }
    }
    for (const rig of this.decodedRigs.values()) {
      if (!rig) continue
      rig.scene.traverse(obj => {
        const mesh = obj as T.Mesh
        if (!mesh.isMesh) return
        mesh.geometry?.dispose()
        for (const m of [mesh.material].flat()) m?.dispose()
      })
    }
    for (const url of this.audioUrls.values()) {
      if (url && typeof URL !== 'undefined') {
        try { URL.revokeObjectURL(url) } catch { /* ignore */ }
      }
    }
    this.decodedImages.clear()
    this.decodedRigs.clear()
    this.audioUrls.clear()
    this.rawByPath.clear()
    this.rawByBase.clear()
    this.rawByStem.clear()
  }

  install(assets?: Wc3UgcAssetMap): void {
    this.clear()
    if (!assets) return
    for (const [rawPath, bytes] of Object.entries(assets)) {
      if (!bytes || !bytes.byteLength) continue
      const norm = normKey(rawPath)
      const base = baseNameOf(norm)
      const stem = stripExt(base)
      this.rawByPath.set(norm, bytes)
      if (!this.rawByBase.has(base)) this.rawByBase.set(base, bytes)
      if ((base.endsWith('.BLP') || base.endsWith('.TGA')) && !this.rawByStem.has(stem)) {
        this.rawByStem.set(stem, bytes)
        if (stem.startsWith('BTN') && !this.rawByStem.has(stem.slice(3))) {
          this.rawByStem.set(stem.slice(3), bytes)
        }
      }
    }
  }

  private lookupBytes(query: string, wantMdx: boolean): {key: string, bytes: Uint8Array} | undefined {
    if (!query || (!this.rawByPath.size && (wantMdx || !this.baseByPath.size))) return undefined
    let norm = normKey(query)
    if (wantMdx && norm.endsWith('.MDL')) norm = norm.slice(0, -4) + '.MDX'
    if (wantMdx && !/\.[A-Z0-9]{2,4}$/.test(norm)) norm += '.MDX'

    const direct = this.rawByPath.get(norm)
    if (direct) return {key: norm, bytes: direct}

    const base = baseNameOf(norm)
    const byBase = this.rawByBase.get(base)
    if (byBase) return {key: base, bytes: byBase}

    if (!wantMdx) {
      const stem = stripExt(base)
      const byStem = this.rawByStem.get(stem) ?? this.rawByBase.get(stem + '.BLP') ?? this.rawByBase.get('BTN' + stem + '.BLP')
      if (byStem) return {key: 'STEM:' + stem, bytes: byStem}

      if (this.baseByPath.size) {
        const bHit = this.baseByPath.get(norm) ?? this.baseByBase.get(base) ?? this.baseByStem.get(stem)
        if (bHit) return {key: 'BASE:' + norm, bytes: bHit}
      }
    }
    return undefined
  }

  resolveImage(query: string): DecodedUgcImage | undefined {
    const hit = this.lookupBytes(query, false)
    if (!hit) return undefined
    if (this.decodedImages.has(hit.key)) return this.decodedImages.get(hit.key) ?? undefined
    const ext = query.toLowerCase().endsWith('.tga') ? 'tga' : 'blp'
    const decoded = decodeWc3Image(hit.bytes, ext)
    this.decodedImages.set(hit.key, decoded)
    return decoded ?? undefined
  }

  resolveIconUrl(query?: string): string | undefined {
    if (!query || !this.rawByPath.size) return undefined
    const url = this.resolveImage(query)?.url
    return url || undefined
  }

  hasModel(modelPath?: string): boolean {
    if (!modelPath || !this.rawByPath.size) return false
    return Boolean(this.lookupBytes(modelPath, true))
  }

  resolveMdxRig(modelPath?: string): UgcRigBundle | undefined {
    if (!modelPath || !this.rawByPath.size) return undefined
    const hit = this.lookupBytes(modelPath, true)
    if (!hit) return undefined
    if (this.decodedRigs.has(hit.key)) return this.decodedRigs.get(hit.key) ?? undefined
    const rig = parseWc3MdxRig(hit.bytes, texPath => this.resolveImage(texPath))
    this.decodedRigs.set(hit.key, rig)
    return rig ?? undefined
  }

  hasAudio(audioPath?: string): boolean {
    if (!audioPath || !this.rawByPath.size) return false
    for (const rawSeg of audioPath.split(';')) {
      const seg = rawSeg.trim()
      if (!seg) continue
      const norm = normKey(seg)
      const base = baseNameOf(norm)
      if (this.rawByPath.has(norm) || this.rawByBase.has(base)) return true
    }
    return false
  }

  resolveAudioUrl(audioPath?: string): string | undefined {
    if (!audioPath || !this.rawByPath.size || typeof URL === 'undefined' || typeof Blob === 'undefined') return undefined
    for (const rawSeg of audioPath.split(';')) {
      const seg = rawSeg.trim()
      if (!seg) continue
      const norm = normKey(seg)
      const base = baseNameOf(norm)
      const bytes = this.rawByPath.get(norm) ?? this.rawByBase.get(base)
      if (!bytes || bytes.byteLength < 16) continue
      const cacheKey = this.rawByPath.has(norm) ? norm : base
      if (this.audioUrls.has(cacheKey)) return this.audioUrls.get(cacheKey) ?? undefined
      const isMp3 = cacheKey.endsWith('.MP3') || (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
      const copy = new Uint8Array(bytes.byteLength)
      copy.set(bytes)
      const blob = new Blob([copy.buffer], {type: isMp3 ? 'audio/mpeg' : 'audio/wav'})
      const url = URL.createObjectURL(blob)
      this.audioUrls.set(cacheKey, url)
      return url
    }
    return undefined
  }
}

export const wc3UgcAssets = new Wc3UgcAssetPool()
