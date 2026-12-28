import * as T from 'three'

const WC3_UNIT_SCALE = 0.375
const utf8 = new TextDecoder('utf-8', {fatal: false})

type MdxTextureDef = {
  readonly replaceableId: number
  readonly path: string
  readonly flags: number
}

type MdxLayerDef = {
  readonly filterMode: number
  readonly shadingFlags: number
  readonly textureId: number
  readonly alpha: number
}

type MdxSequenceDef = {
  readonly name: string
  readonly startMs: number
  readonly endMs: number
  readonly nonLooping: boolean
}

export type UgcTextureLookup = (path: string) => T.Texture | undefined

let cachedHeroGlowTex: T.DataTexture | undefined
function getProceduralHeroGlowTexture(): T.DataTexture {
  if (cachedHeroGlowTex) return cachedHeroGlowTex
  const size = 64
  const rgba = new Uint8Array(size * size * 4)
  const half = (size - 1) * 0.5
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half
      const dy = (y - half) / half
      const d = Math.min(1, Math.hypot(dx, dy))
      const a = Math.round(((1 - d) ** 2.2) * 255)
      const o = (y * size + x) * 4
      rgba[o] = 255
      rgba[o + 1] = 255
      rgba[o + 2] = 255
      rgba[o + 3] = a
    }
  }
  const tex = new T.DataTexture(rgba, size, size, T.RGBAFormat)
  tex.colorSpace = T.SRGBColorSpace
  tex.needsUpdate = true
  cachedHeroGlowTex = tex
  return tex
}

function readFixedCString(bytes: Uint8Array, start: number, maxLen: number): string {
  let end = start
  const limit = Math.min(bytes.byteLength, start + maxLen)
  while (end < limit && bytes[end] !== 0) end++
  return utf8.decode(bytes.subarray(start, end)).trim()
}

function skipMdxTrack(view: DataView, pos: number, valueFloats: number, endLimit: number): number {
  if (pos + 16 > endLimit) return endLimit
  const keys = view.getUint32(pos + 4, true)
  const lineType = view.getUint32(pos + 8, true)
  const perKeyFloats = 1 + valueFloats * (lineType > 1 ? 3 : 1)
  return Math.min(endLimit, pos + 16 + keys * perKeyFloats * 4)
}

/**
 * Runtime Warcraft III `MDLX v800..1000` reader producing a Three.js `{scene, animations}` rig
 * matching Faultline's `WC3 (x, y, z) -> Three.js (y, z, x) * 0.375` coordinate standard.
 */
export function parseWc3MdxRig(
  bytes: Uint8Array,
  resolveTexture: UgcTextureLookup,
): {scene: T.Group, animations: T.AnimationClip[]} | null {
  if (bytes.byteLength < 24) return null
  if (
    bytes[0] !== 0x4d || bytes[1] !== 0x44 ||
    bytes[2] !== 0x4c || bytes[3] !== 0x58
  ) return null

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let version = 800
  const sequences: MdxSequenceDef[] = []
  const textures: MdxTextureDef[] = []
  const materials: MdxLayerDef[][] = []
  let geosChunk: {start: number, end: number} | undefined

  let pos = 4
  while (pos + 8 <= bytes.byteLength) {
    const tag = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3])
    const size = view.getUint32(pos + 4, true)
    pos += 8
    const chunkEnd = pos + size
    if (chunkEnd > bytes.byteLength) break

    if (tag === 'VERS' && size >= 4) {
      version = view.getUint32(pos, true)
    } else if (tag === 'SEQS') {
      for (let off = pos; off + 132 <= chunkEnd; off += 132) {
        const name = readFixedCString(bytes, off, 80)
        const startMs = view.getUint32(off + 80, true)
        const endMs = view.getUint32(off + 84, true)
        const flags = view.getUint32(off + 92, true)
        if (name && endMs > startMs) {
          sequences.push({name, startMs, endMs, nonLooping: Boolean(flags & 1)})
        }
      }
    } else if (tag === 'TEXS') {
      for (let off = pos; off + 268 <= chunkEnd; off += 268) {
        const replaceableId = view.getUint32(off, true)
        const path = readFixedCString(bytes, off + 4, 260)
        const flags = view.getUint32(off + 264, true)
        textures.push({replaceableId, path, flags})
      }
    } else if (tag === 'MTLS') {
      let mp = pos
      while (mp + 20 <= chunkEnd) {
        const incSize = view.getUint32(mp, true)
        if (incSize < 20 || mp + incSize > chunkEnd) break
        const matEnd = mp + incSize
        let hdr = mp + 12 // inclusiveSize(4) + priorityPlane(4) + flags(4)
        if (version > 800 && hdr + 80 <= matEnd) hdr += 80 // Shader_HD string
        if (hdr + 8 <= matEnd && readFixedCString(bytes, hdr, 4) === 'LAYS') {
          const layerCount = view.getUint32(hdr + 4, true)
          let lp = hdr + 8
          const layers: MdxLayerDef[] = []
          for (let l = 0; l < layerCount && lp + 28 <= matEnd; l++) {
            const lSize = view.getUint32(lp, true)
            if (lSize < 28 || lp + lSize > matEnd) break
            const filterMode = view.getUint32(lp + 4, true)
            const shadingFlags = view.getUint32(lp + 8, true)
            const textureId = view.getUint32(lp + 12, true)
            const alpha = view.getFloat32(lp + 24, true)
            layers.push({filterMode, shadingFlags, textureId, alpha})
            lp += lSize
          }
          materials.push(layers)
        } else {
          materials.push([])
        }
        mp = matEnd
      }
    } else if (tag === 'GEOS') {
      geosChunk = {start: pos, end: chunkEnd}
    }

    pos = chunkEnd
  }

  if (!geosChunk) return null

  const scene = new T.Group()
  scene.name = 'Wc3UgcMdxRig'
  let gp = geosChunk.start
  let meshCount = 0

  while (gp + 12 <= geosChunk.end) {
    const gSize = view.getUint32(gp, true)
    if (gSize < 32 || gp + gSize > geosChunk.end) break
    const gEnd = gp + gSize
    let p = gp + 4

    try {
      if (readFixedCString(bytes, p, 4) !== 'VRTX') { gp = gEnd; continue }
      const nVerts = view.getUint32(p + 4, true)
      p += 8
      if (nVerts <= 0 || nVerts > 65535 || p + nVerts * 12 > gEnd) { gp = gEnd; continue }
      const positions = new Float32Array(nVerts * 3)
      for (let i = 0; i < nVerts; i++) {
        const vx = view.getFloat32(p + i * 12, true)
        const vy = view.getFloat32(p + i * 12 + 4, true)
        const vz = view.getFloat32(p + i * 12 + 8, true)
        // WC3 (x, y, z) -> Faultline Three.js (y, z, x) * 0.375
        positions[i * 3] = vy * WC3_UNIT_SCALE
        positions[i * 3 + 1] = vz * WC3_UNIT_SCALE
        positions[i * 3 + 2] = vx * WC3_UNIT_SCALE
      }
      p += nVerts * 12

      let normals: Float32Array | undefined
      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'NRMS') {
        const nNorms = view.getUint32(p + 4, true)
        p += 8
        if (nNorms === nVerts && p + nNorms * 12 <= gEnd) {
          normals = new Float32Array(nNorms * 3)
          for (let i = 0; i < nNorms; i++) {
            const nx = view.getFloat32(p + i * 12, true)
            const ny = view.getFloat32(p + i * 12 + 4, true)
            const nz = view.getFloat32(p + i * 12 + 8, true)
            normals[i * 3] = ny
            normals[i * 3 + 1] = nz
            normals[i * 3 + 2] = nx
          }
        }
        p += nNorms * 12
      }

      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'PTYP') {
        const n = view.getUint32(p + 4, true); p += 8 + n * 4
      }
      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'PCNT') {
        const n = view.getUint32(p + 4, true); p += 8 + n * 4
      }
      if (p + 8 > gEnd || readFixedCString(bytes, p, 4) !== 'PVTX') { gp = gEnd; continue }
      const nIdx = view.getUint32(p + 4, true)
      p += 8
      if (nIdx < 3 || p + nIdx * 2 > gEnd) { gp = gEnd; continue }
      const indices = new Uint16Array(nIdx)
      for (let i = 0; i < nIdx; i++) indices[i] = view.getUint16(p + i * 2, true)
      p += nIdx * 2

      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'GNDX') {
        const n = view.getUint32(p + 4, true); p += 8 + n
      }
      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'MTGC') {
        const n = view.getUint32(p + 4, true); p += 8 + n * 4
      }
      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'MATS') {
        const n = view.getUint32(p + 4, true); p += 8 + n * 4
      }

      const materialId = p + 12 <= gEnd ? view.getUint32(p, true) : 0
      p += 12 // materialId + selectionGroup + selectionFlags
      if (version > 800 && p + 84 <= gEnd) p += 84 // lod(4) + lodName(80)
      p += 28 // bounds extent (7 floats)
      if (p + 4 <= gEnd) {
        const nSeqExt = view.getUint32(p, true)
        p += 4 + nSeqExt * 28
      }
      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'TANG') {
        const n = view.getUint32(p + 4, true); p += 8 + n * 16
      }
      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'SKIN') {
        const n = view.getUint32(p + 4, true); p += 8 + n
      }

      let uvs: Float32Array | undefined
      if (p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'UVAS') {
        const nSets = view.getUint32(p + 4, true)
        p += 8
        if (nSets > 0 && p + 8 <= gEnd && readFixedCString(bytes, p, 4) === 'UVBS') {
          const nUv = view.getUint32(p + 4, true)
          p += 8
          if (nUv === nVerts && p + nUv * 8 <= gEnd) {
            uvs = new Float32Array(nUv * 2)
            for (let i = 0; i < nUv; i++) {
              uvs[i * 2] = view.getFloat32(p + i * 8, true)
              uvs[i * 2 + 1] = view.getFloat32(p + i * 8 + 4, true)
            }
          }
        }
      }

      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.BufferAttribute(positions, 3))
      if (normals) geo.setAttribute('normal', new T.BufferAttribute(normals, 3))
      else geo.computeVertexNormals()
      if (uvs) geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
      geo.setIndex(new T.BufferAttribute(indices, 1))
      geo.computeBoundingSphere()
      geo.computeBoundingBox()

      // Resolve primary visible layer texture
      const matLayers = materials[materialId] ?? []
      let chosenLayer = matLayers.find(l => {
        const t = textures[l.textureId]
        return t && t.replaceableId === 0 && t.path
      }) ?? matLayers[0]
      const texDef = chosenLayer ? textures[chosenLayer.textureId] : undefined
      const fMode = chosenLayer?.filterMode ?? 0
      const repId = texDef?.replaceableId ?? 0
      const isHeroGlow = repId === 2 || /teamglow|heroglow/i.test(texDef?.path ?? '')
      const map = isHeroGlow
        ? getProceduralHeroGlowTexture()
        : (texDef?.path ? resolveTexture(texDef.path) : undefined)

      // Skip untextured transparent / additive FX planes (e.g. built-in war3.mpq particle ribbons)
      // so they never render as solid white rectangles under custom heroes!
      if (!map && !isHeroGlow && repId !== 1 && (fMode >= 1 || repId > 2)) {
        geo.dispose()
        gp = gEnd
        continue
      }

      // FilterMode: 0=None, 1=Transparent(cutout), 2=Blend, 3=Additive, 4=AddAlpha
      const twoSided = isHeroGlow || Boolean((chosenLayer?.shadingFlags ?? 0) & 0x10)
      const isTransparent = isHeroGlow || fMode >= 2
      const mat = new T.MeshStandardMaterial({
        color: isHeroGlow ? 0x60a5fa : repId === 1 ? 0x3b82f6 : 0xd8dee9,
        ...(map && !isHeroGlow ? {map, color: 0xffffff} : {}),
        ...(isHeroGlow && map ? {map} : {}),
        roughness: 0.78,
        metalness: 0.08,
        side: twoSided ? T.DoubleSide : T.FrontSide,
        alphaTest: !isHeroGlow && fMode === 1 ? 0.45 : 0,
        transparent: isTransparent,
        depthWrite: !isTransparent,
        opacity: isHeroGlow ? 0.48 : fMode >= 2 ? Math.max(0.35, chosenLayer?.alpha ?? 0.85) : 1,
        blending: isHeroGlow || fMode === 3 || fMode === 4 ? T.AdditiveBlending : T.NormalBlending,
      })

      const mesh = new T.Mesh(geo, mat)
      mesh.name = `Geoset_${meshCount++}`
      scene.add(mesh)
    } catch {
      // Skip malformed geoset cleanly
    }

    gp = gEnd
  }

  if (meshCount === 0) return null
  void skipMdxTrack

  // Synthesize named AnimationClips matching WC3 sequence durations so Wc3Body mixer timing works cleanly
  const animations: T.AnimationClip[] = sequences.map(seq => {
    const durSec = Math.max(0.1, (seq.endMs - seq.startMs) / 1000)
    return new T.AnimationClip(seq.name, durSec, [])
  })
  if (!animations.length) {
    animations.push(new T.AnimationClip('Stand', 1.5, []))
  }

  scene.updateMatrixWorld(true)
  return {scene, animations}
}
