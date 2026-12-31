import * as T from 'three'
import type {DecodedUgcImage} from './blp.ts'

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

type MdxTrack<V> = {
  readonly interp: number
  readonly globalSeqId: number
  readonly keys: {readonly tMs: number, readonly val: V}[]
}

type MdxNodeDef = {
  readonly name: string
  readonly objectId: number
  readonly parentId: number
  readonly kgtr?: MdxTrack<readonly [number, number, number]>
  readonly kgrt?: MdxTrack<readonly [number, number, number, number]>
  readonly kgsc?: MdxTrack<readonly [number, number, number]>
}

export type UgcImageLookup = (path: string) => DecodedUgcImage | undefined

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

let cachedPureTeamAlbedo: T.DataTexture | undefined
let cachedPureTeamOrm: T.DataTexture | undefined
function getPureTeamColorPair(): {map: T.DataTexture, orm: T.DataTexture} {
  if (!cachedPureTeamAlbedo || !cachedPureTeamOrm) {
    const alb = new Uint8Array(4 * 4)
    const orm = new Uint8Array(4 * 4)
    for (let i = 0; i < 4; i++) {
      alb[i * 4] = 185; alb[i * 4 + 1] = 185; alb[i * 4 + 2] = 185; alb[i * 4 + 3] = 255
      orm[i * 4] = 255; orm[i * 4 + 1] = 200; orm[i * 4 + 2] = 12; orm[i * 4 + 3] = 255
    }
    cachedPureTeamAlbedo = new T.DataTexture(alb, 2, 2, T.RGBAFormat)
    cachedPureTeamAlbedo.colorSpace = T.SRGBColorSpace
    cachedPureTeamAlbedo.needsUpdate = true
    cachedPureTeamOrm = new T.DataTexture(orm, 2, 2, T.RGBAFormat)
    cachedPureTeamOrm.needsUpdate = true
  }
  return {map: cachedPureTeamAlbedo, orm: cachedPureTeamOrm}
}

function buildTeamColorPairFromImage(img: DecodedUgcImage): {map: T.DataTexture, orm: T.DataTexture} {
  const total = img.width * img.height
  const alb = new Uint8Array(total * 4)
  const orm = new Uint8Array(total * 4)
  const src = img.rgba
  for (let i = 0; i < total; i++) {
    const o = i * 4
    const a = src[o + 3]
    // Where alpha == 0 (team-color cape/shoulder regions), set neutral luminance ~155 so field.mjs dye.mul(light) renders crisp saturated team color!
    const w = a / 255
    alb[o] = Math.round(src[o] * w + 155 * (1 - w))
    alb[o + 1] = Math.round(src[o + 1] * w + 155 * (1 - w))
    alb[o + 2] = Math.round(src[o + 2] * w + 155 * (1 - w))
    alb[o + 3] = 255
    orm[o] = 255
    orm[o + 1] = 205
    orm[o + 2] = 12
    orm[o + 3] = 255 - a
  }
  const map = new T.DataTexture(alb, img.width, img.height, T.RGBAFormat)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.RepeatWrapping
  map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true

  const ormTex = new T.DataTexture(orm, img.width, img.height, T.RGBAFormat)
  ormTex.wrapS = T.RepeatWrapping
  ormTex.wrapT = T.RepeatWrapping
  ormTex.magFilter = T.LinearFilter
  ormTex.minFilter = T.LinearFilter
  ormTex.needsUpdate = true
  return {map, orm: ormTex}
}

function readFixedCString(bytes: Uint8Array, start: number, maxLen: number): string {
  let end = start
  const limit = Math.min(bytes.byteLength, start + maxLen)
  while (end < limit && bytes[end] !== 0) end++
  return utf8.decode(bytes.subarray(start, end)).trim()
}

function readAsciiTag(bytes: Uint8Array, pos: number): string {
  if (pos + 4 > bytes.byteLength) return ''
  return String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3])
}

function wc3Vec3ToThree(x: number, y: number, z: number, scale = WC3_UNIT_SCALE): [number, number, number] {
  return [y * scale, z * scale, x * scale]
}

function wc3QuatToThree(qx: number, qy: number, qz: number, qw: number): [number, number, number, number] {
  const x = qy, y = qz, z = qx, w = qw
  const n = Math.hypot(x, y, z, w)
  return n > 1e-10 ? [x / n, y / n, z / n, w / n] : [0, 0, 0, 1]
}

function parseAnimTrack3(view: DataView, pos: number, endLimit: number): {track: MdxTrack<readonly [number, number, number]>, next: number} {
  const numKeys = view.getUint32(pos + 4, true)
  const interp = view.getUint32(pos + 8, true)
  const globalSeqId = view.getInt32(pos + 12, true)
  let p = pos + 16
  const tanSkip = interp > 1 ? 24 : 0
  const keys: {tMs: number, val: readonly [number, number, number]}[] = []
  for (let i = 0; i < numKeys && p + 16 + tanSkip <= endLimit; i++) {
    const tMs = view.getInt32(p, true)
    const v0 = view.getFloat32(p + 4, true)
    const v1 = view.getFloat32(p + 8, true)
    const v2 = view.getFloat32(p + 12, true)
    keys.push({tMs, val: [v0, v1, v2]})
    p += 16 + tanSkip
  }
  return {track: {interp, globalSeqId, keys}, next: Math.min(endLimit, p)}
}

function parseAnimTrack4(view: DataView, pos: number, endLimit: number): {track: MdxTrack<readonly [number, number, number, number]>, next: number} {
  const numKeys = view.getUint32(pos + 4, true)
  const interp = view.getUint32(pos + 8, true)
  const globalSeqId = view.getInt32(pos + 12, true)
  let p = pos + 16
  const tanSkip = interp > 1 ? 32 : 0
  const keys: {tMs: number, val: readonly [number, number, number, number]}[] = []
  for (let i = 0; i < numKeys && p + 20 + tanSkip <= endLimit; i++) {
    const tMs = view.getInt32(p, true)
    const v0 = view.getFloat32(p + 4, true)
    const v1 = view.getFloat32(p + 8, true)
    const v2 = view.getFloat32(p + 12, true)
    const v3 = view.getFloat32(p + 16, true)
    keys.push({tMs, val: [v0, v1, v2, v3]})
    p += 20 + tanSkip
  }
  return {track: {interp, globalSeqId, keys}, next: Math.min(endLimit, p)}
}

function parseAnimTrack1(view: DataView, pos: number, endLimit: number): {keys: {tMs: number, val: number}[], next: number} {
  const numKeys = view.getUint32(pos + 4, true)
  const interp = view.getUint32(pos + 8, true)
  let p = pos + 16
  const tanSkip = interp > 1 ? 8 : 0
  const keys: {tMs: number, val: number}[] = []
  for (let i = 0; i < numKeys && p + 8 + tanSkip <= endLimit; i++) {
    keys.push({tMs: view.getInt32(p, true), val: view.getFloat32(p + 4, true)})
    p += 8 + tanSkip
  }
  return {keys, next: Math.min(endLimit, p)}
}

function parseMdxNode(bytes: Uint8Array, view: DataView, offset: number, chunkEnd: number): {node: MdxNodeDef, next: number} | null {
  if (offset + 96 > chunkEnd) return null
  const incSize = view.getUint32(offset, true)
  if (incSize < 96 || offset + incSize > chunkEnd) return null
  const nodeEnd = offset + incSize
  const name = readFixedCString(bytes, offset + 4, 80)
  const objectId = view.getInt32(offset + 84, true)
  const parentId = view.getInt32(offset + 88, true)
  let p = offset + 96
  let kgtr: MdxNodeDef['kgtr']
  let kgrt: MdxNodeDef['kgrt']
  let kgsc: MdxNodeDef['kgsc']

  while (p + 16 <= nodeEnd) {
    const tag = readAsciiTag(bytes, p)
    if (tag === 'KGTR') {
      const r = parseAnimTrack3(view, p, nodeEnd)
      kgtr = r.track; p = r.next
    } else if (tag === 'KGRT') {
      const r = parseAnimTrack4(view, p, nodeEnd)
      kgrt = r.track; p = r.next
    } else if (tag === 'KGSC') {
      const r = parseAnimTrack3(view, p, nodeEnd)
      kgsc = r.track; p = r.next
    } else {
      break
    }
  }
  return {
    node: {name: name || `Node_${objectId}`, objectId, parentId, kgtr, kgrt, kgsc},
    next: nodeEnd,
  }
}

function evalStepAlphaAt(staticAlpha: number, keys: readonly {tMs: number, val: number}[] | undefined, tMs: number): number {
  if (!keys?.length) return staticAlpha
  let cur = staticAlpha
  for (const k of keys) {
    if (k.tMs <= tMs) cur = k.val
    else break
  }
  return cur
}

function clipTrackVec(
  keys: readonly {tMs: number, val: readonly number[]}[],
  startMs: number,
  endMs: number,
  conv: (v: readonly number[]) => number[],
  restVal: readonly number[],
  isQuat: boolean,
): {times: Float32Array, values: Float32Array} | null {
  if (!keys.length || endMs <= startMs) return null
  const durS = Math.max(0.001, (endMs - startMs) / 1000)
  const inside = keys.filter(k => k.tMs >= startMs && k.tMs <= endMs).map(k => ({t: k.tMs, v: conv(k.val)}))
  if (!inside.length) return null
  const dim = restVal.length

  const out: {t: number, v: number[]}[] = []
  if (inside[0].t > startMs) out.push({t: 0, v: [...inside[0].v]})
  for (const p of inside) {
    const ts = Math.max(0, (p.t - startMs) / 1000)
    if (out.length && Math.abs(out[out.length - 1].t - ts) < 1e-5) out[out.length - 1] = {t: ts, v: [...p.v]}
    else out.push({t: ts, v: [...p.v]})
  }
  if (inside[inside.length - 1].t < endMs) out.push({t: durS, v: [...inside[inside.length - 1].v]})

  if (isQuat) {
    for (let i = 1; i < out.length; i++) {
      const prev = out[i - 1].v, cur = out[i].v
      if (prev[0] * cur[0] + prev[1] * cur[1] + prev[2] * cur[2] + prev[3] * cur[3] < 0) {
        out[i] = {t: out[i].t, v: [-cur[0], -cur[1], -cur[2], -cur[3]]}
      }
    }
  }

  const times = new Float32Array(out.length)
  const values = new Float32Array(out.length * dim)
  for (let i = 0; i < out.length; i++) {
    times[i] = out[i].t
    for (let c = 0; c < dim; c++) values[i * dim + c] = out[i].v[c]
  }
  return {times, values}
}

/**
 * Runtime Warcraft III `MDLX v800..1000` reader producing a full skeletally-animated
 * Three.js `{scene, animations}` rig (`SkinnedMesh` + `Skeleton` + `SEQS` keyframe tracks
 * + `GEOA` corpse-hiding + Classic 2-layer `ReplaceableId=1` team-color ORM masks).
 */
export function parseWc3MdxRig(
  bytes: Uint8Array,
  resolveImage: UgcImageLookup,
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
  const nodesByOid = new Map<number, MdxNodeDef>()
  const geosetAlpha = new Map<number, {staticAlpha: number, keys?: {tMs: number, val: number}[]}>()
  let pivots: Float32Array = new Float32Array(0)
  let geosChunk: {start: number, end: number} | undefined

  let pos = 4
  while (pos + 8 <= bytes.byteLength) {
    const tag = readAsciiTag(bytes, pos)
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
        let hdr = mp + 12
        if (version > 800 && hdr + 80 <= matEnd) hdr += 80
        if (hdr + 8 <= matEnd && readAsciiTag(bytes, hdr) === 'LAYS') {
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
    } else if (tag === 'GEOA') {
      let ap = pos
      while (ap + 28 <= chunkEnd) {
        const incSize = view.getUint32(ap, true)
        if (incSize < 28 || ap + incSize > chunkEnd) break
        const aEnd = ap + incSize
        const staticAlpha = view.getFloat32(ap + 4, true)
        const geosetId = view.getUint32(ap + 24, true)
        let keys: {tMs: number, val: number}[] | undefined
        let sp = ap + 28
        while (sp + 16 <= aEnd) {
          const subTag = readAsciiTag(bytes, sp)
          if (subTag === 'KGAO') {
            const r = parseAnimTrack1(view, sp, aEnd)
            keys = r.keys
            break
          }
          if (subTag === 'KGAC') {
            const n = view.getUint32(sp + 4, true)
            const itp = view.getUint32(sp + 8, true)
            sp += 16 + n * (4 + 12 * (itp > 1 ? 3 : 1))
          } else break
        }
        geosetAlpha.set(geosetId, {staticAlpha, keys})
        ap = aEnd
      }
    } else if (tag === 'BONE') {
      let bp = pos
      while (bp + 104 <= chunkEnd) {
        const parsed = parseMdxNode(bytes, view, bp, chunkEnd)
        if (!parsed || parsed.next + 8 > chunkEnd) break
        nodesByOid.set(parsed.node.objectId, parsed.node)
        bp = parsed.next + 8 // skip geosetId(4) + geosetAnimId(4)
      }
    } else if (tag === 'HELP') {
      let hp = pos
      while (hp + 96 <= chunkEnd) {
        const parsed = parseMdxNode(bytes, view, hp, chunkEnd)
        if (!parsed) break
        nodesByOid.set(parsed.node.objectId, parsed.node)
        hp = parsed.next
      }
    } else if (tag === 'ATCH') {
      let atp = pos
      while (atp + 100 <= chunkEnd) {
        const incSize = view.getUint32(atp, true)
        if (incSize < 100 || atp + incSize > chunkEnd) break
        const parsed = parseMdxNode(bytes, view, atp + 4, atp + incSize)
        if (parsed) nodesByOid.set(parsed.node.objectId, parsed.node)
        atp += incSize
      }
    } else if (tag === 'PIVT' && size >= 12) {
      const nFloats = Math.floor(size / 12) * 3
      pivots = new Float32Array(nFloats)
      for (let i = 0; i < nFloats; i++) pivots[i] = view.getFloat32(pos + i * 4, true)
    }

    pos = chunkEnd
  }

  if (!geosChunk) return null

  const scene = new T.Group()
  scene.name = 'Wc3UgcMdxRig'

  // Build THREE.Bone hierarchy & Skeleton when BONE/HELP nodes exist
  const allOids = [...nodesByOid.keys()].sort((a, b) => a - b)
  const hasSkeleton = allOids.length > 0
  const oidToJointIdx = new Map<number, number>()
  const bones: T.Bone[] = []
  const boneInverses: T.Matrix4[] = []
  const restLocalWc3 = new Map<number, [number, number, number]>()

  const pivotOf = (oid: number): [number, number, number] => {
    const base = oid * 3
    if (oid >= 0 && base + 2 < pivots.length) return [pivots[base], pivots[base + 1], pivots[base + 2]]
    return [0, 0, 0]
  }

  if (hasSkeleton) {
    const usedBoneNames = new Set<string>()
    for (let i = 0; i < allOids.length; i++) {
      const oid = allOids[i]
      oidToJointIdx.set(oid, i)
      const nd = nodesByOid.get(oid)!
      const rawName = nd.name.replace(/[.\s/\\[\]:]+/g, '_') || `Bone_${oid}`
      let unique = rawName
      let suf = 1
      while (usedBoneNames.has(unique)) unique = `${rawName}_${suf++}`
      usedBoneNames.add(unique)

      const b = new T.Bone()
      b.name = unique
      bones.push(b)

      const pv = pivotOf(oid)
      const pvThree = wc3Vec3ToThree(pv[0], pv[1], pv[2])
      boneInverses.push(new T.Matrix4().makeTranslation(-pvThree[0], -pvThree[1], -pvThree[2]))
    }

    for (let i = 0; i < allOids.length; i++) {
      const oid = allOids[i]
      const nd = nodesByOid.get(oid)!
      const pv = pivotOf(oid)
      const pJoint = oidToJointIdx.get(nd.parentId)
      if (pJoint !== undefined && nd.parentId !== oid) {
        const ppv = pivotOf(nd.parentId)
        const loc: [number, number, number] = [pv[0] - ppv[0], pv[1] - ppv[1], pv[2] - ppv[2]]
        restLocalWc3.set(oid, loc)
        const locThree = wc3Vec3ToThree(loc[0], loc[1], loc[2])
        bones[i].position.set(locThree[0], locThree[1], locThree[2])
        bones[pJoint].add(bones[i])
      } else {
        restLocalWc3.set(oid, pv)
        const locThree = wc3Vec3ToThree(pv[0], pv[1], pv[2])
        bones[i].position.set(locThree[0], locThree[1], locThree[2])
        scene.add(bones[i])
      }
    }
  }

  const standSeq = sequences.find(s => s.name.toLowerCase().startsWith('stand'))
  const standMs = standSeq ? standSeq.startMs : 0
  const teamTexCache = new Map<string, {map: T.DataTexture, orm: T.DataTexture}>()

  let gp = geosChunk.start
  let geosetIdx = 0
  let meshCount = 0
  const geosetMeshes = new Map<number, T.Mesh>()

  while (gp + 12 <= geosChunk.end) {
    const gSize = view.getUint32(gp, true)
    if (gSize < 32 || gp + gSize > geosChunk.end) break
    const gEnd = gp + gSize
    const curGeosetId = geosetIdx++
    let p = gp + 4

    try {
      if (readAsciiTag(bytes, p) !== 'VRTX') { gp = gEnd; continue }
      const nVerts = view.getUint32(p + 4, true)
      p += 8
      if (nVerts <= 0 || nVerts > 65535 || p + nVerts * 12 > gEnd) { gp = gEnd; continue }
      const positions = new Float32Array(nVerts * 3)
      for (let i = 0; i < nVerts; i++) {
        const vx = view.getFloat32(p + i * 12, true)
        const vy = view.getFloat32(p + i * 12 + 4, true)
        const vz = view.getFloat32(p + i * 12 + 8, true)
        positions[i * 3] = vy * WC3_UNIT_SCALE
        positions[i * 3 + 1] = vz * WC3_UNIT_SCALE
        positions[i * 3 + 2] = vx * WC3_UNIT_SCALE
      }
      p += nVerts * 12

      let normals: Float32Array | undefined
      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'NRMS') {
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

      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'PTYP') {
        const n = view.getUint32(p + 4, true); p += 8 + n * 4
      }
      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'PCNT') {
        const n = view.getUint32(p + 4, true); p += 8 + n * 4
      }
      if (p + 8 > gEnd || readAsciiTag(bytes, p) !== 'PVTX') { gp = gEnd; continue }
      const nIdx = view.getUint32(p + 4, true)
      p += 8
      if (nIdx < 3 || p + nIdx * 2 > gEnd) { gp = gEnd; continue }
      const indices = new Uint16Array(nIdx)
      for (let i = 0; i < nIdx; i++) indices[i] = view.getUint16(p + i * 2, true)
      p += nIdx * 2

      let gndx: Uint8Array | undefined
      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'GNDX') {
        const n = view.getUint32(p + 4, true)
        gndx = bytes.subarray(p + 8, Math.min(gEnd, p + 8 + n))
        p += 8 + n
      }
      let mtgc: Uint32Array | undefined
      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'MTGC') {
        const n = view.getUint32(p + 4, true)
        mtgc = new Uint32Array(n)
        for (let i = 0; i < n && p + 8 + (i + 1) * 4 <= gEnd; i++) mtgc[i] = view.getUint32(p + 8 + i * 4, true)
        p += 8 + n * 4
      }
      let mats: Uint32Array | undefined
      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'MATS') {
        const n = view.getUint32(p + 4, true)
        mats = new Uint32Array(n)
        for (let i = 0; i < n && p + 8 + (i + 1) * 4 <= gEnd; i++) mats[i] = view.getUint32(p + 8 + i * 4, true)
        p += 8 + n * 4
      }

      const materialId = p + 12 <= gEnd ? view.getUint32(p, true) : 0
      p += 12
      let lod = 0
      if (version > 800 && p + 84 <= gEnd) {
        lod = view.getUint32(p, true)
        p += 84
      }
      if (lod > 0) { gp = gEnd; continue }
      p += 28
      if (p + 4 <= gEnd) {
        const nSeqExt = view.getUint32(p, true)
        p += 4 + nSeqExt * 28
      }
      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'TANG') {
        const n = view.getUint32(p + 4, true); p += 8 + n * 16
      }
      let hdSkin: Uint8Array | undefined
      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'SKIN') {
        const n = view.getUint32(p + 4, true)
        if (n === nVerts * 8 && p + 8 + n <= gEnd) hdSkin = bytes.subarray(p + 8, p + 8 + n)
        p += 8 + n
      }

      let uvs: Float32Array | undefined
      if (p + 8 <= gEnd && readAsciiTag(bytes, p) === 'UVAS') {
        const nSets = view.getUint32(p + 4, true)
        p += 8
        if (nSets > 0 && p + 8 <= gEnd && readAsciiTag(bytes, p) === 'UVBS') {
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

      // Resolve material layers (supporting Classic 2-layer ReplaceableId=1 team color + diffuse blend!)
      const matLayers = materials[materialId] ?? []
      const hasTeamUnderlay = matLayers.length >= 2 && (textures[matLayers[0]?.textureId]?.replaceableId === 1)
      const chosenLayer = matLayers.find(l => {
        const t = textures[l.textureId]
        return t && t.replaceableId === 0 && t.path
      }) ?? matLayers[0]
      const texDef = chosenLayer ? textures[chosenLayer.textureId] : undefined
      const fMode = chosenLayer?.filterMode ?? 0
      const repId = texDef?.replaceableId ?? 0
      const isHeroGlow = repId === 2 || /teamglow|heroglow/i.test(texDef?.path ?? '')
      const decodedImg = (!isHeroGlow && texDef?.path) ? resolveImage(texDef.path) : undefined

      // Skip untextured blend/additive particle ribbon cards whose base WC3 particle sprite isn't needed
      if (!decodedImg && !isHeroGlow && repId !== 1 && (fMode >= 2 || repId > 2)) {
        gp = gEnd
        continue
      }

      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.BufferAttribute(positions, 3))
      if (normals) geo.setAttribute('normal', new T.BufferAttribute(normals, 3))
      else geo.computeVertexNormals()
      if (uvs) geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
      geo.setIndex(new T.BufferAttribute(indices, 1))

      if (hasSkeleton) {
        const skinIndex = new Uint16Array(nVerts * 4)
        const skinWeight = new Float32Array(nVerts * 4)
        if (hdSkin) {
          for (let v = 0; v < nVerts; v++) {
            const so = v * 8, vo = v * 4
            let wSum = 0
            for (let c = 0; c < 4; c++) {
              const w = hdSkin[so + 4 + c]
              skinIndex[vo + c] = w > 0 ? (oidToJointIdx.get(hdSkin[so + c]) ?? 0) : 0
              skinWeight[vo + c] = w
              wSum += w
            }
            if (wSum > 0) {
              for (let c = 0; c < 4; c++) skinWeight[vo + c] /= wSum
            } else {
              skinWeight[vo] = 1
            }
          }
        } else {
          const groups: number[][] = []
          if (mtgc && mats) {
            let mOff = 0
            for (let gi = 0; gi < mtgc.length; gi++) {
              const cnt = mtgc[gi]
              const grp: number[] = []
              for (let k = 0; k < cnt && mOff + k < mats.length; k++) {
                grp.push(oidToJointIdx.get(mats[mOff + k]) ?? 0)
              }
              groups.push(grp.length ? grp.slice(0, 4) : [0])
              mOff += cnt
            }
          }
          if (!groups.length) groups.push([0])
          for (let v = 0; v < nVerts; v++) {
            const gIdx = gndx && v < gndx.length ? gndx[v] : 0
            const grp = groups[gIdx] ?? groups[0]
            const wEach = 1 / grp.length
            const vo = v * 4
            for (let c = 0; c < grp.length; c++) {
              skinIndex[vo + c] = grp[c]
              skinWeight[vo + c] = wEach
            }
          }
        }
        geo.setAttribute('skinIndex', new T.BufferAttribute(skinIndex, 4))
        geo.setAttribute('skinWeight', new T.BufferAttribute(skinWeight, 4))
      }

      geo.computeBoundingSphere()
      geo.computeBoundingBox()

      const twoSided = isHeroGlow || matLayers.some(l => Boolean(l.shadingFlags & 0x10))
      let map: T.Texture | undefined
      let ormMap: T.Texture | undefined
      let isTransparent = false
      let alphaTest = 0

      if (isHeroGlow) {
        map = getProceduralHeroGlowTexture()
        isTransparent = true
      } else if (hasTeamUnderlay && decodedImg) {
        const key = texDef!.path.toUpperCase()
        let pair = teamTexCache.get(key)
        if (!pair) {
          pair = buildTeamColorPairFromImage(decodedImg)
          teamTexCache.set(key, pair)
        }
        map = pair.map
        ormMap = pair.orm
      } else if (repId === 1 && !decodedImg) {
        const pair = getPureTeamColorPair()
        map = pair.map
        ormMap = pair.orm
      } else if (decodedImg) {
        map = decodedImg.texture
        if (fMode === 1) alphaTest = 0.45
        else if (fMode >= 2) isTransparent = true
      }

      const mat = new T.MeshStandardMaterial({
        color: isHeroGlow ? 0x60a5fa : map ? 0xffffff : 0xd8dee9,
        ...(map ? {map} : {}),
        ...(ormMap ? {metalnessMap: ormMap} : {}),
        roughness: 0.8,
        metalness: 0.06,
        side: twoSided ? T.DoubleSide : T.FrontSide,
        alphaTest,
        transparent: isTransparent,
        depthWrite: !isTransparent,
        opacity: isHeroGlow ? 0.45 : isTransparent ? Math.max(0.4, chosenLayer?.alpha ?? 0.85) : 1,
        blending: isHeroGlow || fMode === 3 || fMode === 4 ? T.AdditiveBlending : T.NormalBlending,
      })

      let mesh: T.Mesh
      if (hasSkeleton) {
        const skMesh = new T.SkinnedMesh(geo, mat)
        const skeleton = new T.Skeleton(bones, boneInverses.map(m => m.clone()))
        skMesh.bind(skeleton, new T.Matrix4())
        mesh = skMesh
      } else {
        mesh = new T.Mesh(geo, mat)
      }
      mesh.name = `Geoset_${curGeosetId}`

      // Hide corpse/gore/spell-flash geosets whose GEOA/KGAO alpha is 0 in Stand rest pose!
      const alphaInfo = geosetAlpha.get(curGeosetId)
      if (alphaInfo && evalStepAlphaAt(alphaInfo.staticAlpha, alphaInfo.keys, standMs) <= 0.02) {
        mesh.scale.set(0, 0, 0)
      }

      scene.add(mesh)
      geosetMeshes.set(curGeosetId, mesh)
      meshCount++
    } catch {
      // Skip malformed geoset cleanly
    }

    gp = gEnd
  }

  if (meshCount === 0) return null

  // Build real skeletal + visibility AnimationClips for every SEQS sequence
  const animations: T.AnimationClip[] = []
  const restQuat = [0, 0, 0, 1] as const
  const restScale = [1, 1, 1] as const

  for (const seq of sequences) {
    const sMs = seq.startMs, eMs = seq.endMs
    const durSec = Math.max(0.1, (eMs - sMs) / 1000)
    const tracks: T.KeyframeTrack[] = []

    if (hasSkeleton) {
      for (let i = 0; i < allOids.length; i++) {
        const oid = allOids[i]
        const nd = nodesByOid.get(oid)!
        const boneName = bones[i].name
        const baseLoc = restLocalWc3.get(oid) ?? [0, 0, 0]
        const baseThree = wc3Vec3ToThree(baseLoc[0], baseLoc[1], baseLoc[2])

        if (nd.kgtr && nd.kgtr.globalSeqId < 0) {
          const clipped = clipTrackVec(
            nd.kgtr.keys,
            sMs,
            eMs,
            v => wc3Vec3ToThree(baseLoc[0] + v[0], baseLoc[1] + v[1], baseLoc[2] + v[2]),
            baseThree,
            false,
          )
          if (clipped) {
            const tr = new T.VectorKeyframeTrack(`${boneName}.position`, clipped.times, clipped.values)
            if (nd.kgtr.interp === 0) tr.setInterpolation(T.InterpolateDiscrete)
            tracks.push(tr)
          }
        }

        if (nd.kgrt && nd.kgrt.globalSeqId < 0) {
          const clipped = clipTrackVec(
            nd.kgrt.keys,
            sMs,
            eMs,
            v => wc3QuatToThree(v[0], v[1], v[2], v[3]),
            restQuat,
            true,
          )
          if (clipped) {
            const tr = new T.QuaternionKeyframeTrack(`${boneName}.quaternion`, clipped.times, clipped.values)
            if (nd.kgrt.interp === 0) tr.setInterpolation(T.InterpolateDiscrete)
            tracks.push(tr)
          }
        }

        if (nd.kgsc && nd.kgsc.globalSeqId < 0) {
          const clipped = clipTrackVec(
            nd.kgsc.keys,
            sMs,
            eMs,
            v => [v[1], v[2], v[0]],
            restScale,
            false,
          )
          if (clipped) {
            const tr = new T.VectorKeyframeTrack(`${boneName}.scale`, clipped.times, clipped.values)
            if (nd.kgsc.interp === 0) tr.setInterpolation(T.InterpolateDiscrete)
            tracks.push(tr)
          }
        }
      }
    }

    // STEP visibility scale tracks for GEOA/KGAO geosets (e.g. hiding living body & showing skeleton on Decay Bone)
    for (const [gid, mesh] of geosetMeshes) {
      const info = geosetAlpha.get(gid)
      if (!info?.keys?.length) continue
      const stepPts: {t: number, vis: number}[] = [
        {t: 0, vis: evalStepAlphaAt(info.staticAlpha, info.keys, sMs) > 0.02 ? 1 : 0},
      ]
      for (const k of info.keys) {
        if (k.tMs > sMs && k.tMs <= eMs) {
          const ts = (k.tMs - sMs) / 1000
          const vis = k.val > 0.02 ? 1 : 0
          if (Math.abs(stepPts[stepPts.length - 1].t - ts) < 1e-5) stepPts[stepPts.length - 1].vis = vis
          else stepPts.push({t: ts, vis})
        }
      }
      const restVis = evalStepAlphaAt(info.staticAlpha, info.keys, standMs) > 0.02 ? 1 : 0
      if (stepPts.some(pt => pt.vis !== restVis)) {
        if (stepPts[stepPts.length - 1].t < durSec) {
          stepPts.push({t: durSec, vis: stepPts[stepPts.length - 1].vis})
        }
        const times = new Float32Array(stepPts.length)
        const vals = new Float32Array(stepPts.length * 3)
        for (let i = 0; i < stepPts.length; i++) {
          times[i] = stepPts[i].t
          vals[i * 3] = vals[i * 3 + 1] = vals[i * 3 + 2] = stepPts[i].vis
        }
        tracks.push(new T.VectorKeyframeTrack(`${mesh.name}.scale`, times, vals, T.InterpolateDiscrete))
      }
    }

    animations.push(new T.AnimationClip(seq.name, durSec, tracks))
  }

  if (!animations.length) {
    animations.push(new T.AnimationClip('Stand', 1.5, []))
  }

  scene.updateMatrixWorld(true)
  return {scene, animations}
}
