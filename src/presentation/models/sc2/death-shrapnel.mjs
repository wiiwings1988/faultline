// PLACEHOLDER_SC2: Extracts & spawns extra authentic 3D rigid sub-mesh fragments directly from each
// unit or building's own original `*_death.glb` (preserving 100% original textures, UVs, normals,
// team-color materials, shadows & M3 dissolve curves), synchronized to the exact M3 shatter timestamp.
import * as T from 'three'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import {SC2_SCALE} from '../../../units/sc2-terran.ts'

const HELPER_NODE_RE = /^(Torus|Star2|Omni|Ref_|Evt_|fx |Distortion|SC2SplRbn|Blinkie|Splat|Shadow)/i
const shrapnelSpecCache = new Map()
const burstTimeCache = new Map()
// Both the team material and Remains key their node graphs by source
// identity. Keep one clean copy across *all* bursts from the same GLB.
const cleanSources = new WeakMap()

function getShrapnelCleanSource(origMat) {
  let clean = cleanSources.get(origMat)
  if (!clean) {
    clean = origMat.clone()
    if (clean.userData?.sc2Dissolve) {
      clean.userData = {...origMat.userData}
      delete clean.userData.sc2Dissolve
    }
    clean.aoMap = null
    cleanSources.set(origMat, clean)
  }
  return clean
}

export function releaseShrapnelSource(source, evict) {
  const clean = cleanSources.get(source)
  if (!clean) return
  cleanSources.delete(source)
  evict(clean)
  clean.dispose()
}

function makeRng(seed) {
  let state = (Math.imul((seed || 1) | 0, 2654435761) ^ 0x9e3779b9) >>> 0
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
}

function parseTrackMotion(clip) {
  const byTarget = new Map()
  if (!clip?.tracks?.length) return {byTarget, mainBurstSec: 0}

  const burstSamples = []
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.position')) continue
    const rawTarget = track.name.slice(0, -9)
    const shortName = rawTarget.includes('/') ? rawTarget.split('/').pop() : rawTarget
    if (HELPER_NODE_RE.test(shortName)) continue
    const vals = track.values
    const times = track.times
    if (!vals || vals.length < 6 || !times?.length) continue

    const x0 = vals[0], y0 = vals[1], z0 = vals[2]
    let maxDist = 0
    for (let k = 3; k < vals.length; k += 3) {
      const d = Math.hypot(vals[k] - x0, vals[k + 1] - y0, vals[k + 2] - z0)
      if (d > maxDist) maxDist = d
    }
    if (maxDist < 0.05) continue

    const thresh = Math.max(0.07, Math.min(0.22, maxDist * 0.14))
    let tStart = 0
    for (let i = 0; i < times.length; i++) {
      const b = i * 3
      const d = Math.hypot(vals[b] - x0, vals[b + 1] - y0, vals[b + 2] - z0)
      if (d >= thresh) {
        tStart = times[i]
        break
      }
    }
    const info = {maxDist, tStart}
    byTarget.set(rawTarget, info)
    byTarget.set(shortName, info)
    if (maxDist >= 0.32 && tStart <= 2.5) {
      burstSamples.push({tStart, weight: maxDist})
    }
  }

  let mainBurstSec = 0
  if (burstSamples.length > 0) {
    burstSamples.sort((a, b) => a.tStart - b.tStart)
    const totalW = burstSamples.reduce((acc, s) => acc + s.weight, 0)
    let accW = 0
    for (const s of burstSamples) {
      accW += s.weight
      if (accW >= totalW * 0.45) {
        mainBurstSec = s.tStart
        break
      }
    }
  }
  return {byTarget, mainBurstSec: Math.max(0, Math.min(2.4, mainBurstSec))}
}

/** Fast cached lookup of the main bone-shatter timestamp (seconds, 1.0x M3 clock) for a death GLTF clip. */
export function measureDeathClipBurstSec(modelKey, clip) {
  if (!clip) return 0
  const key = `${modelKey}|${clip.name || '0'}`
  if (burstTimeCache.has(key)) return burstTimeCache.get(key)
  const {mainBurstSec} = parseTrackMotion(clip)
  burstTimeCache.set(key, mainBurstSec)
  return mainBurstSec
}

function buildPieceGeometry(srcGeo, triVertexIndices, xformMat, normMat) {
  const posAttr = srcGeo.attributes.position
  const normAttr = srcGeo.attributes.normal
  const uvAttr = srcGeo.attributes.uv
  const uv1Attr = srcGeo.attributes.uv1
  const colAttr = srcGeo.attributes.color

  const remap = new Map()
  const newIndices = []
  const pts = []
  const norms = normAttr ? [] : null
  const uvs = uvAttr ? [] : null
  const uv1s = uv1Attr ? [] : null
  const cols = colAttr ? [] : null

  const v = new T.Vector3()
  const n = new T.Vector3()
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity

  for (let i = 0; i < triVertexIndices.length; i++) {
    const oldIdx = triVertexIndices[i]
    let nextIdx = remap.get(oldIdx)
    if (nextIdx === undefined) {
      nextIdx = pts.length / 3
      remap.set(oldIdx, nextIdx)
      v.fromBufferAttribute(posAttr, oldIdx).applyMatrix4(xformMat)
      if (v.x < minX) minX = v.x
      if (v.y < minY) minY = v.y
      if (v.z < minZ) minZ = v.z
      if (v.x > maxX) maxX = v.x
      if (v.y > maxY) maxY = v.y
      if (v.z > maxZ) maxZ = v.z
      pts.push(v.x, v.y, v.z)

      if (norms) {
        n.fromBufferAttribute(normAttr, oldIdx).applyMatrix3(normMat).normalize()
        norms.push(n.x, n.y, n.z)
      }
      if (uvs) uvs.push(uvAttr.getX(oldIdx), uvAttr.getY(oldIdx))
      if (uv1s) uv1s.push(uv1Attr.getX(oldIdx), uv1Attr.getY(oldIdx))
      if (cols) {
        if (colAttr.itemSize === 4) {
          cols.push(colAttr.getX(oldIdx), colAttr.getY(oldIdx), colAttr.getZ(oldIdx), colAttr.getW(oldIdx))
        } else {
          cols.push(colAttr.getX(oldIdx), colAttr.getY(oldIdx), colAttr.getZ(oldIdx))
        }
      }
    }
    newIndices.push(nextIdx)
  }

  const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ
  const diag = Math.hypot(dx, dy, dz)
  if (!Number.isFinite(diag) || diag < 0.04) return null

  const cx = (minX + maxX) * 0.5
  const cy = (minY + maxY) * 0.5
  const cz = (minZ + maxZ) * 0.5
  for (let i = 0; i < pts.length; i += 3) {
    pts[i] -= cx
    pts[i + 1] -= cy
    pts[i + 2] -= cz
  }

  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  if (norms) out.setAttribute('normal', new T.Float32BufferAttribute(norms, 3))
  if (uvs) out.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  if (uv1s) out.setAttribute('uv1', new T.Float32BufferAttribute(uv1s, 2))
  if (cols) out.setAttribute('color', new T.Float32BufferAttribute(cols, colAttr.itemSize))
  out.setIndex(newIndices)
  if (!norms) out.computeVertexNormals()
  out.computeBoundingBox()
  out.computeBoundingSphere()

  return {
    geo: out,
    cx,
    cy,
    cz,
    dx,
    dy,
    dz,
    diag,
    halfH: Math.max(0.03, dy * 0.48),
    halfSpan: Math.max(0.05, Math.max(dx, dz) * 0.42),
  }
}

/** Fast check whether `extractAuthenticShrapnelSpec` has already sliced & cached this death clip. */
export function hasCachedShrapnelSpec(modelKey, clip) {
  return shrapnelSpecCache.has(`${modelKey}|${clip?.name || '0'}`)
}

/** Extract & cache genuine rigid-bone 3D sub-meshes directly from an original SC2 `*_death.glb`. */
export function extractAuthenticShrapnelSpec(modelKey, deathGltf, clip, isHiddenMat) {
  const cacheKey = `${modelKey}|${clip?.name || '0'}`
  if (shrapnelSpecCache.has(cacheKey)) return shrapnelSpecCache.get(cacheKey)

  const {byTarget, mainBurstSec} = parseTrackMotion(clip)
  burstTimeCache.set(cacheKey, mainBurstSec)

  const clone = SkeletonUtils.clone(deathGltf.scene)
  if (clip) {
    const tmpMixer = new T.AnimationMixer(clone)
    const act = tmpMixer.clipAction(clip)
    act.play()
    act.time = 0
    tmpMixer.update(0)
    tmpMixer.stopAllAction()
  }
  clone.updateMatrixWorld(true)
  const rootInv = clone.matrixWorld.clone().invert()

  // Measure overall visible model span in root metres
  const gBox = new T.Box3()
  const tmpV = new T.Vector3()
  const meshMat = new T.Matrix4()
  clone.traverse(node => {
    if (!node.isMesh || isHiddenMat(node.material)) return
    const m0 = Array.isArray(node.material) ? node.material[0] : node.material
    if (!m0 || (m0.transparent && m0.blending === T.AdditiveBlending)) return
    const pos = node.geometry?.attributes?.position
    if (!pos) return
    meshMat.copy(rootInv).multiply(node.matrixWorld)
    const step = Math.max(1, Math.floor(pos.count / 120))
    for (let i = 0; i < pos.count; i += step) {
      tmpV.fromBufferAttribute(pos, i).applyMatrix4(meshMat)
      gBox.expandByPoint(tmpV)
    }
  })
  const gSize = new T.Vector3()
  gBox.getSize(gSize)
  const modelSpan = Math.max(0.5, gSize.x, gSize.y, gSize.z)

  const candidates = []

  clone.traverse(node => {
    if (!node.isMesh || isHiddenMat(node.material)) return
    const origMat = Array.isArray(node.material) ? node.material[0] : node.material
    if (!origMat || (origMat.transparent && origMat.blending === T.AdditiveBlending)) return
    if (/glow|flash|flare|smoke|shock|beam|halo|omni/i.test(origMat.name || '')) return

    const geo = node.geometry
    const posAttr = geo?.attributes?.position
    if (!posAttr || posAttr.count < 4) return
    const idxAttr = geo.index

    if (node.isSkinnedMesh && node.skeleton?.bones?.length && geo.attributes.skinIndex && geo.attributes.skinWeight) {
      const bones = node.skeleton.bones
      const boneInvs = node.skeleton.boneInverses
      const skinIdx = geo.attributes.skinIndex
      const skinW = geo.attributes.skinWeight

      const domJoint = new Uint16Array(posAttr.count)
      for (let v = 0; v < posAttr.count; v++) {
        let bestJ = skinIdx.getX(v), bestW = skinW.getX(v)
        const wY = skinW.getY(v); if (wY > bestW) { bestW = wY; bestJ = skinIdx.getY(v) }
        const wZ = skinW.getZ(v); if (wZ > bestW) { bestW = wZ; bestJ = skinIdx.getZ(v) }
        const wW = skinW.getW(v); if (wW > bestW) { bestJ = skinIdx.getW(v) }
        domJoint[v] = bestJ
      }

      const trisByBone = new Map()
      const triTotal = idxAttr ? idxAttr.count : posAttr.count
      for (let t = 0; t + 2 < triTotal; t += 3) {
        const a = idxAttr ? idxAttr.getX(t) : t
        const b = idxAttr ? idxAttr.getX(t + 1) : t + 1
        const c = idxAttr ? idxAttr.getX(t + 2) : t + 2
        const ja = domJoint[a]
        if (ja !== domJoint[b] || ja !== domJoint[c]) continue
        let list = trisByBone.get(ja)
        if (!list) {
          list = []
          trisByBone.set(ja, list)
        }
        list.push(a, b, c)
      }

      for (const [jIdx, triList] of trisByBone) {
        if (triList.length < 12) continue
        const bone = bones[jIdx]
        if (!bone) continue
        const bName = bone.name || ''
        if (HELPER_NODE_RE.test(bName)) continue

        const mot = byTarget.get(bName) ?? byTarget.get(bone.uuid)
        const flyDist = mot?.maxDist ?? 0
        const xform = new T.Matrix4()
          .copy(rootInv)
          .multiply(bone.matrixWorld)
          .multiply(boneInvs[jIdx])
          .multiply(node.bindMatrix)
        const nMat = new T.Matrix3().getNormalMatrix(xform)
        const built = buildPieceGeometry(geo, triList, xform, nMat)
        if (!built) continue

        // Exclude stationary whole-building foundations / whole-torso hulls
        if (built.diag > modelSpan * 0.60) {
          built.geo.dispose()
          continue
        }
        if (flyDist < 0.22 && built.diag > modelSpan * 0.42) {
          built.geo.dispose()
          continue
        }
        candidates.push({
          ...built,
          origMat,
          flyDist,
          burstSec: flyDist >= 0.22 ? mot.tStart : mainBurstSec,
          triCount: triList.length / 3,
        })
      }
    } else {
      // Rigid non-skinned child mesh
      if (HELPER_NODE_RE.test(node.name || '')) return
      let cur = node, mot = null
      while (cur && cur !== clone) {
        mot = byTarget.get(cur.name) ?? byTarget.get(cur.uuid)
        if (mot) break
        cur = cur.parent
      }
      const flyDist = mot?.maxDist ?? 0
      const triTotal = idxAttr ? idxAttr.count : posAttr.count
      if (triTotal < 12) return
      const triList = new Array(triTotal)
      for (let i = 0; i < triTotal; i++) triList[i] = idxAttr ? idxAttr.getX(i) : i
      const xform = new T.Matrix4().copy(rootInv).multiply(node.matrixWorld)
      const nMat = new T.Matrix3().getNormalMatrix(xform)
      const built = buildPieceGeometry(geo, triList, xform, nMat)
      if (!built) return
      if (built.diag > modelSpan * 0.58 || (flyDist < 0.22 && built.diag > modelSpan * 0.40)) {
        built.geo.dispose()
        return
      }
      candidates.push({
        ...built,
        origMat,
        flyDist,
        burstSec: flyDist >= 0.22 ? mot.tStart : mainBurstSec,
        triCount: triTotal / 3,
      })
    }
  })

  // Prefer detached armor/component pieces (`<= 0.48 * modelSpan`) over half-chassis shells (`0.48..0.60`),
  // falling back to larger pieces only when a model has fewer than 4 medium fragments.
  const mediumPieces = candidates.filter(c => c.diag <= modelSpan * 0.48)
  if (mediumPieces.length >= 4) {
    for (const c of candidates) {
      if (c.diag > modelSpan * 0.48) c.geo.dispose()
    }
    candidates.length = 0
    candidates.push(...mediumPieces)
  }

  // Count original persistent vs early-dissolving flying pieces so `mountAuthenticDeathShrapnel`
  // adds +1x extra pieces (`1x original deathRoot + 1x extra = 2x original` total).
  const seqName = clip?.name || 'Death'
  let persistentFlyCount = 0
  let totalFlyCount = 0
  for (const c of candidates) {
    if (c.flyDist < 0.22) continue
    totalFlyCount++
    const dis = c.origMat?.userData?.sc2Dissolve
    const curve = dis?.seqs?.[seqName]?.mid ?? dis?.seqs?.Death?.mid ?? null
    const dissolvesEarly = Array.isArray(curve) && curve.some(pt => pt[0] <= 2.5 && pt[1] <= -0.9)
    if (!dissolvesEarly) persistentFlyCount++
  }

  // Prioritize genuine flying shrapnel pieces from the M3 animation, largest recognizable parts first
  candidates.sort((a, b) => {
    const aFly = a.flyDist >= 0.22 ? 1 : 0
    const bFly = b.flyDist >= 0.22 ? 1 : 0
    if (aFly !== bFly) return bFly - aFly
    return b.diag - a.diag
  })

  const MAX_TEMPLATES = 16
  const templates = candidates.slice(0, MAX_TEMPLATES)
  for (let i = MAX_TEMPLATES; i < candidates.length; i++) {
    candidates[i].geo.dispose()
  }

  const spec = {templates, mainBurstSec, persistentFlyCount, totalFlyCount}
  shrapnelSpecCache.set(cacheKey, spec)
  return spec
}

/**
 * Mount extra authentic 3D sub-mesh pieces (using the exact same `compileTeamMaterial` & dissolve shader
 * as `deathRoot`) inside `parentRoot`, hidden until `burstAge` so everything detonates in one single wave.
 */
export function mountAuthenticDeathShrapnel({
  parentRoot = null,
  spec,
  team,
  kind,
  radius,
  isStructure,
  seed = 1,
  overrideBurstSec,
  compileMaterial,
  surfaceHeightAt,
}) {
  if (!spec?.templates?.length) return null
  let activeParent = parentRoot
  // `deathRoot` already renders 1x original fragments; add +1x extra so total visible debris = 2x original.
  const count = isStructure
    ? Math.min(
        8,
        Math.max(
          4,
          spec.persistentFlyCount >= 3
            ? Math.max(spec.persistentFlyCount, Math.round(radius * 0.10))
            : Math.round(radius * 0.12),
        ),
      )
    : Math.min(
        6,
        Math.max(
          2,
          spec.persistentFlyCount >= 2
            ? Math.max(spec.persistentFlyCount + 1, Math.round(radius * 0.14))
            : Math.round(radius * 0.15),
        ),
      )

  const holder = new T.Group()
  holder.name = 'sc2.authentic-shrapnel'
  if (activeParent) activeParent.add(holder)

  // Strip M3's early pre-shatter hull `sc2Dissolve` cutout (`Early Dissolve` / `Siege_TANK` / `Standard_9`)
  // so sliced physical fragments never vanish in mid-air while casting orphan `Remains.depth` shadows;
  // end-of-life fade-out is handled uniformly for both color and shadow by `Casualty`'s `Remains` (`wreckCoverage`).
  let activeTeam = team === 1 ? 1 : 0
  const matMap = new Map()
  const getMat = (origMat, forTeam = activeTeam) => {
    const key = `${forTeam}`
    let perTeam = matMap.get(origMat)
    if (!perTeam) {
      perTeam = new Map()
      matMap.set(origMat, perTeam)
    }
    let mat = perTeam.get(key)
    if (!mat) {
      const cleanSrc = getShrapnelCleanSource(origMat)
      mat = compileMaterial(cleanSrc, forTeam, false, kind)
      if (mat && mat.side !== T.DoubleSide) mat.side = T.DoubleSide
      perTeam.set(key, mat)
    }
    return mat
  }

  const minWorldDiag = isStructure ? 13 : 9.5
  const tplOffset = Math.abs(seed | 0) % spec.templates.length
  const pieces = []
  const worldPos = new T.Vector3()

  const applyPieceKinematics = (p, i, tpl, baseBurst, next) => {
    const rawWorldDiag = tpl.diag * SC2_SCALE
    const floorMul = rawWorldDiag > 0.1 && rawWorldDiag < minWorldDiag
      ? Math.min(1.32, minWorldDiag / rawWorldDiag)
      : 1.0
    const sizeMul = (0.86 + 0.18 * next()) * floorMul
    p.mesh.scale.setScalar(SC2_SCALE * sizeMul)

    const phi = (i / count) * Math.PI * 2 + (next() - 0.5) * 0.52
    const rFactor = Math.min(1.38, 0.80 + radius / 96)
    const horizSpd = (64 + 98 * next()) * rFactor
    const vy0 = (56 + 88 * next()) * Math.min(1.32, 0.84 + radius / 120)
    const g = 275 + 34 * next()

    const x0 = tpl.cx * SC2_SCALE + Math.cos(phi) * radius * 0.18 * next()
    const z0 = tpl.cz * SC2_SCALE + Math.sin(phi) * radius * 0.18 * next()
    const supportH = Math.max(1.4, tpl.halfH * SC2_SCALE * sizeMul)
    const y0 = Math.max(supportH + 4, tpl.cy * SC2_SCALE)
    const fallH = Math.max(2, y0 - supportH)

    const vImp1 = Math.sqrt(vy0 * vy0 + 2 * g * fallH)
    const tHit1 = (vy0 + vImp1) / g
    const vy1 = vImp1 * (0.31 + 0.13 * next())
    const tBounce1 = (2 * vy1) / g
    const vy2 = vy1 * 0.44
    const tBounce2 = (2 * vy2) / g

    p.burstAge = Math.max(0, baseBurst + (next() - 0.2) * 0.055)
    p.x0 = x0
    p.y0 = y0
    p.z0 = z0
    p.supportH = supportH
    p.halfSpan = tpl.halfSpan * SC2_SCALE * sizeMul
    p.vx = Math.cos(phi) * horizSpd
    p.vz = Math.sin(phi) * horizSpd
    p.vy0 = vy0
    p.vy1 = vy1
    p.vy2 = vy2
    p.g = g
    p.tHit1 = tHit1
    p.tHit2 = tHit1 + tBounce1
    p.tHit3 = tHit1 + tBounce1 + tBounce2
    p.rx0 = (next() - 0.5) * 0.5
    p.ry0 = next() * Math.PI * 2
    p.rz0 = (next() - 0.5) * 0.5
    p.spinX = (next() < 0.5 ? -1 : 1) * (6.5 + 7.5 * next())
    p.spinY = (next() - 0.5) * 8.5
    p.spinZ = (next() < 0.5 ? -1 : 1) * (5.5 + 7.0 * next())
    p.restTiltX = (next() - 0.5) * 0.22
    p.restTiltZ = (next() < 0.5 ? 0 : Math.PI) + (next() - 0.5) * 0.22
  }

  const initNext = makeRng(seed)
  const initBurst = overrideBurstSec !== undefined ? overrideBurstSec : spec.mainBurstSec
  for (let i = 0; i < count; i++) {
    const tpl = spec.templates[(i + tplOffset) % spec.templates.length]
    const mat = getMat(tpl.origMat)
    const mesh = new T.Mesh(tpl.geo, mat)
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.visible = false
    holder.add(mesh)

    const piece = {mesh, tpl}
    applyPieceKinematics(piece, i, tpl, initBurst, initNext)
    pieces.push(piece)
  }

  return {
    holder,
    setTeam(nextTeam) {
      const tSlot = nextTeam === 1 ? 1 : 0
      if (tSlot === activeTeam) return
      activeTeam = tSlot
      for (let i = 0; i < pieces.length; i++) {
        pieces[i].mesh.material = getMat(pieces[i].tpl.origMat, tSlot)
      }
    },
    setPrewarmVisible(vis) {
      for (let i = 0; i < pieces.length; i++) pieces[i].mesh.visible = vis
    },
    // A burst takes a seeded subset. Include a temporary representative
    // for each other original finish without adding any visible fragments.
    addPrewarmVariants(group) {
      const seen = new Set(pieces.map(piece => piece.tpl.origMat))
      for (const tpl of spec.templates) {
        if (seen.has(tpl.origMat)) continue
        seen.add(tpl.origMat)
        const mesh = new T.Mesh(tpl.geo, getMat(tpl.origMat))
        mesh.receiveShadow = true
        group.add(mesh)
      }
    },
    attach(targetRoot, nextSeed = 1, nextOverrideBurstSec = undefined) {
      activeParent = targetRoot
      if (targetRoot && holder.parent !== targetRoot) targetRoot.add(holder)
      const rng = makeRng(nextSeed)
      const bSec = nextOverrideBurstSec !== undefined ? nextOverrideBurstSec : spec.mainBurstSec
      for (let i = 0; i < pieces.length; i++) {
        pieces[i].mesh.visible = false
        applyPieceKinematics(pieces[i], i, pieces[i].tpl, bSec, rng)
      }
    },
    dispose() {
      holder.removeFromParent()
      holder.clear()
      for (const perTeam of matMap.values()) {
        for (const m of perTeam.values()) {
          if (m && !m.userData?.sc2Shared) m.dispose()
        }
      }
      matMap.clear()
    },
    update(age) {
      const refRoot = activeParent ?? holder.parent
      if (!refRoot) return
      refRoot.getWorldPosition(worldPos)
      const rootWorldY = worldPos.y
      const rootYaw = (refRoot.rotation.y || refRoot.parent?.rotation.y) || 0
      const cosY = Math.cos(rootYaw)
      const sinY = Math.sin(rootYaw)

      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i]
        const dt = age - p.burstAge
        if (dt < 0) {
          if (p.mesh.visible) p.mesh.visible = false
          continue
        }
        if (!p.mesh.visible) p.mesh.visible = true

        const DRAG = 0.88
        let lx, lz, arcY, rx, ry, rz
        if (dt < p.tHit1) {
          const dragT = (1 - Math.exp(-DRAG * dt)) / DRAG
          lx = p.x0 + p.vx * dragT
          lz = p.z0 + p.vz * dragT
          arcY = p.y0 + p.vy0 * dt - 0.5 * p.g * dt * dt
          rx = p.rx0 + p.spinX * dt
          ry = p.ry0 + p.spinY * dt
          rz = p.rz0 + p.spinZ * dt
        } else if (dt < p.tHit2) {
          const dragT1 = (1 - Math.exp(-DRAG * p.tHit1)) / DRAG
          const vx1 = p.vx * Math.exp(-DRAG * p.tHit1) * 0.56
          const vz1 = p.vz * Math.exp(-DRAG * p.tHit1) * 0.56
          const b1 = dt - p.tHit1
          const u1 = b1 / Math.max(0.01, p.tHit2 - p.tHit1)
          lx = p.x0 + p.vx * dragT1 + vx1 * b1
          lz = p.z0 + p.vz * dragT1 + vz1 * b1
          arcY = p.supportH + Math.max(0, p.vy1 * b1 - 0.5 * p.g * b1 * b1)
          rx = T.MathUtils.lerp(p.rx0 + p.spinX * p.tHit1, p.restTiltX, u1 * 0.7)
          ry = p.ry0 + p.spinY * (p.tHit1 + 0.42 * b1)
          rz = T.MathUtils.lerp(p.rz0 + p.spinZ * p.tHit1, p.restTiltZ, u1 * 0.7)
        } else if (dt < p.tHit3) {
          const dragT1 = (1 - Math.exp(-DRAG * p.tHit1)) / DRAG
          const vx1 = p.vx * Math.exp(-DRAG * p.tHit1) * 0.56
          const vz1 = p.vz * Math.exp(-DRAG * p.tHit1) * 0.56
          const dur1 = p.tHit2 - p.tHit1
          const b2 = dt - p.tHit2
          const u2 = b2 / Math.max(0.01, p.tHit3 - p.tHit2)
          lx = p.x0 + p.vx * dragT1 + vx1 * dur1 + vx1 * 0.45 * b2
          lz = p.z0 + p.vz * dragT1 + vz1 * dur1 + vz1 * 0.45 * b2
          arcY = p.supportH + Math.max(0, p.vy2 * b2 - 0.5 * p.g * b2 * b2)
          rx = T.MathUtils.lerp(p.restTiltX * 1.2, p.restTiltX, u2)
          ry = p.ry0 + p.spinY * (p.tHit1 + 0.42 * dur1 + 0.18 * b2)
          rz = T.MathUtils.lerp(p.restTiltZ, p.restTiltZ, u2)
        } else {
          // Ground friction skid to full stationary rest on terrain surface
          const dragT1 = (1 - Math.exp(-DRAG * p.tHit1)) / DRAG
          const vx1 = p.vx * Math.exp(-DRAG * p.tHit1) * 0.56
          const vz1 = p.vz * Math.exp(-DRAG * p.tHit1) * 0.56
          const dur1 = p.tHit2 - p.tHit1
          const dur2 = p.tHit3 - p.tHit2
          const skid = (1 - Math.exp(-8.5 * (dt - p.tHit3))) / 8.5
          lx = p.x0 + p.vx * dragT1 + vx1 * (dur1 + 0.45 * dur2 + 0.25 * skid)
          lz = p.z0 + p.vz * dragT1 + vz1 * (dur1 + 0.45 * dur2 + 0.25 * skid)
          arcY = p.supportH
          rx = p.restTiltX
          ry = p.ry0 + p.spinY * (p.tHit1 + 0.42 * dur1 + 0.18 * dur2 + 0.08 * skid)
          rz = p.restTiltZ
        }

        let groundDelta = 0
        if (surfaceHeightAt && dt > p.tHit1 * 0.5) {
          const wx = worldPos.x + lx * cosY + lz * sinY
          const wz = worldPos.z - lx * sinY + lz * cosY
          const targetDelta = surfaceHeightAt(wx, wz) - rootWorldY
          const blend = T.MathUtils.smoothstep(dt, p.tHit1 * 0.5, p.tHit1)
          groundDelta = targetDelta * blend
        }

        p.mesh.position.set(lx, Math.max(groundDelta + p.supportH, groundDelta + arcY), lz)
        p.mesh.rotation.set(rx, ry, rz, 'YXZ')
      }
    },
  }
}

export function disposeAuthenticShrapnelCache() {
  for (const spec of shrapnelSpecCache.values()) {
    for (const tpl of spec.templates) tpl.geo.dispose()
  }
  shrapnelSpecCache.clear()
  burstTimeCache.clear()
}
