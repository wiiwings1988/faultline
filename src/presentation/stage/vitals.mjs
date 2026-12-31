import {AdditiveBlending, DetachedBindMode, Matrix4, Vector3} from 'three'
import {D, isEnemyOfViewer, isOwnedByViewer} from '../../domain/shared.ts'
import {healthColor} from '../health.ts'
import {paintHeroBar} from './hero-recognition/bar.mjs'
import {heroSignature} from './hero-recognition/signatures.mjs'
import {heatBar, isRedHot} from '../firebat-heat.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {elevation} from './camera.mjs'
import {ResourceIncome} from './resource-income.mjs'

const point = new Vector3(), view = new Matrix4()
const profiles = new WeakMap()
const roofs = new WeakMap()
const supportCache = new WeakMap()
const suitTop = new Set(['Chassis', 'Helmet', 'Cobalt_shell', 'Cast_iron_shell', 'Shoulder_L', 'Shoulder_R'])

const PROFILE_DIRS = Array.from({length: 24}, (_, i) => {
  const a = i * Math.PI / 12
  return new Vector3(Math.cos(a), 1 / Math.tan(elevation), Math.sin(a))
})

// 64 Fibonacci-sphere directions + cardinal axes so static meshes of any local rotation
// or non-uniform construction squash match exact vertex roofs to <0.1 px at any yaw/zoom.
const SUPPORT_DIRS = (() => {
  const dirs = []
  const n = 64
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = golden * i
    dirs.push(Math.cos(theta) * r, y, Math.sin(theta) * r)
  }
  dirs.push(1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1)
  return dirs
})()

function staticSupportVerts(geo) {
  let verts = supportCache.get(geo)
  if (verts !== undefined) return verts
  const pos = geo?.attributes?.position
  if (!pos || pos.count === 0) {
    supportCache.set(geo, null)
    return null
  }
  if (pos.count <= 48) {
    verts = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      verts[i * 3] = pos.getX(i)
      verts[i * 3 + 1] = pos.getY(i)
      verts[i * 3 + 2] = pos.getZ(i)
    }
    supportCache.set(geo, verts)
    return verts
  }
  const picked = new Set()
  for (let d = 0; d < SUPPORT_DIRS.length; d += 3) {
    const dx = SUPPORT_DIRS[d], dy = SUPPORT_DIRS[d + 1], dz = SUPPORT_DIRS[d + 2]
    let best = -Infinity, bestIdx = 0
    for (let i = 0; i < pos.count; i++) {
      const s = pos.getX(i) * dx + pos.getY(i) * dy + pos.getZ(i) * dz
      if (s > best) { best = s; bestIdx = i }
    }
    picked.add(bestIdx)
  }
  verts = new Float32Array(picked.size * 3)
  let o = 0
  for (const idx of picked) {
    verts[o++] = pos.getX(idx)
    verts[o++] = pos.getY(idx)
    verts[o++] = pos.getZ(idx)
  }
  supportCache.set(geo, verts)
  return verts
}

function roof(mesh, m) {
  const last = roofs.get(mesh)
  if (last && last.geometry === mesh.geometry && last.x === m[1] && last.y === m[5] && last.z === m[9]) return m[13] + last.top
  const verts = staticSupportVerts(mesh.geometry)
  if (!verts) return -Infinity
  const m1 = m[1], m5 = m[5], m9 = m[9]
  let top = -Infinity
  for (let i = 0; i < verts.length; i += 3) {
    const y = m1 * verts[i] + m5 * verts[i + 1] + m9 * verts[i + 2]
    if (y > top) top = y
  }
  roofs.set(mesh, {geometry: mesh.geometry, x: m1, y: m5, z: m9, top})
  return m[13] + top
}

const bestScratch = new Float64Array(PROFILE_DIRS.length)
const idScratch = new Int32Array(PROFILE_DIRS.length)

function profile(mesh) {
  const {geometry} = mesh
  const cached = profiles.get(geometry)
  if (cached !== undefined) return cached
  const {position, skinIndex} = geometry.attributes
  if (!position || position.count === 0) {
    const empty = new Uint32Array(0)
    profiles.set(geometry, empty)
    return empty
  }
  const suit = Boolean(mesh.skeleton?.getBoneByName('Helmet'))
  bestScratch.fill(-Infinity)
  idScratch.fill(-1)
  for (let i = 0; i < position.count; i++) {
    if (suit && skinIndex && !suitTop.has(mesh.skeleton.bones[skinIndex.getX(i)]?.name)) continue
    mesh.getVertexPosition(i, point)
    for (let j = 0; j < PROFILE_DIRS.length; j++) {
      const d = point.dot(PROFILE_DIRS[j])
      if (d > bestScratch[j]) {
        bestScratch[j] = d
        idScratch[j] = i
      }
    }
  }
  const picked = new Set()
  for (let j = 0; j < PROFILE_DIRS.length; j++) {
    if (idScratch[j] >= 0) picked.add(idScratch[j])
  }
  // A folded silhouette cannot predict which corner of the extended
  // launchers will be highest. Keep the eight extrema per moving part,
  // without skinning the four complete meshes for every health bar.
  if (mesh.userData.podProfile && skinIndex && mesh.skeleton) {
    const parts = mesh.skeleton.bones.map(b => /^(Pod|Lid)[RL]$/.test(b.name)
      ? Array.from({length: 8}, () => ({value: -Infinity, index: -1})) : null)
    for (let i = 0; i < position.count; i++) {
      const corners = parts[skinIndex.getX(i)]
      if (!corners) continue
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      for (let k = 0; k < 8; k++) {
        const value = (k & 1 ? x : -x) + (k & 2 ? y : -y) + (k & 4 ? z : -z)
        if (value > corners[k].value) { corners[k].index = i; corners[k].value = value }
      }
    }
    for (const corners of parts) if (corners) {
      for (const corner of corners) if (corner.index >= 0) picked.add(corner.index)
    }
  }
  const indices = Uint32Array.from(picked)
  profiles.set(geometry, indices)
  return indices
}

function isOverheadHullMesh(mesh) {
  // The cloth streams new vertices every frame. Only the helmet should
  // determine 01A's bar height, even with the hem lifted during a turn.
  if (!mesh.isMesh || mesh.name === 'GhostHalfCape') return false
  const ro = mesh.renderOrder ?? 0
  if ((ro >= RENDER_ORDER.GROUND_SURFACE && ro <= RENDER_ORDER.PLACEMENT_PAD) || ro >= RENDER_ORDER.VFX_SMOKE) {
    return false
  }
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  if (!mat || mat.colorWrite === false) return false
  if (mat.transparent) {
    if (mat.isShaderMaterial || (mat.isNodeMaterial && mat.depthWrite === false) || mat.blending === AdditiveBlending || mat.opacity < 0.25) return false
  }
  return true
}

// A fixed orthographic orientation lets the guide reuse the silhouette
// through zoom and pan. Do not reskin a building on a timer. Until a site is
// complete the HUD uses its footprint, independent of animated scaffolding.
const buildingHulls = new WeakMap()
let projected = new Float32Array(0)

function measureBuilding(root, inverse, x, y) {
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity
  let used = 0
  root.traverseVisible(mesh => {
    if (!isOverheadHullMesh(mesh) || mesh.material.visible === false) return
    view.multiplyMatrices(inverse, mesh.matrixWorld)
    const count = mesh.geometry.attributes.position.count
    if (used + count * 2 > projected.length) {
      const buffer = new Float32Array(Math.max(used + count * 2, projected.length * 2))
      buffer.set(projected.subarray(0, used))
      projected = buffer
    }
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(view)
      const u = point.x - x, v = point.y - y
      projected[used++] = u
      projected[used++] = v
      left = Math.min(left, u)
      right = Math.max(right, u)
      bottom = Math.min(bottom, v)
      top = Math.max(top, v)
    }
  })
  if (!(right > left && top > bottom)) return
  const cx = (left + right) / 2, cy = (bottom + top) / 2
  // Fit in normalized ellipse space so even the roof corners stay inside.
  const ratio = Math.max(Math.sin(elevation), Math.min(.82, (top - bottom) / (right - left)))
  let r2 = 0
  for (let i = 0; i < used; i += 2) {
    const dx = projected[i] - cx, dy = (projected[i + 1] - cy) / ratio
    r2 = Math.max(r2, dx * dx + dy * dy)
  }
  const rx = Math.sqrt(r2)
  if (Number.isFinite(rx) && rx > 0) return {cx, cy, rx, ry: rx * ratio}
}

export function buildingEllipse(camera, actor, frame = undefined) {
  if (!actor || !isOwnedByViewer(actor.e.team, frame) || !D[actor.e.kind].building || (actor.e.build ?? 1) < 1) return
  const world = actor.base.matrixWorld.elements
  if (world[12] !== actor.base.position.x || world[14] !== actor.base.position.z) return
  const {root} = actor.body
  const inverse = camera.camera.matrixWorldInverse
  const {x, y} = point.setFromMatrixPosition(root.matrixWorld).applyMatrix4(inverse)
  let cached = buildingHulls.get(root)
  const count = root.children.length, last = count > 0 ? root.children[count - 1] : null
  if (!cached || cached.count !== count || cached.last !== last || cached.kind !== actor.e.kind) {
    cached = {count, last, kind: actor.e.kind, hull: measureBuilding(root, inverse, x, y)}
    buildingHulls.set(root, cached)
  }
  const {hull} = cached
  if (!hull) return
  const {rect, scale} = camera
  return {
    x: rect.left + rect.width / 2 + (x + hull.cx) * scale,
    y: rect.top + rect.height / 2 - (y + hull.cy) * scale,
    rx: hull.rx * scale, ry: hull.ry * scale,
  }
}

// Three dispatches child changes on the immediate parent. Listen throughout
// the rig so attaching a part even to a previously empty bone invalidates all
// enclosing lists. The shared handler retains no root after a reparent.
const hullLists = new WeakMap()
function invalidateHull() {
  for (let n = this; n; n = n.parent) hullLists.delete(n)
}

function hullMeshes(root) {
  let meshes = hullLists.get(root)
  if (!meshes) {
    meshes = []
    root.traverse(node => {
      node.addEventListener('childadded', invalidateHull)
      if (!node.isMesh) return
      meshes.push(node)
      // Removing a joint-only branch cannot change the list. Watch only
      // paths to actual meshes for removals, not every bone in a skin.
      if (node !== root) {
        for (let p = node.parent; p; p = p.parent) {
          p.addEventListener('childremoved', invalidateHull)
          if (p === root) break
        }
      }
    })
    hullLists.set(root, meshes)
  }
  return meshes
}

function visibleInRoot(mesh, root) {
  for (let node = mesh; node; node = node.parent) {
    if (node.visible === false) return false
    if (node === root) return true
  }
  return false
}

// The padded SC2 skeleton has a fixed joint table after normalization.
// Retain references only. Both transforms and the animated surface stay live.
const rigJoints = new WeakMap()
function labelJoints(skeleton) {
  const bones = skeleton.bones
  let result = rigJoints.get(skeleton)
  if (!result || result.bones !== bones || result.count !== bones.length) {
    result = {bones, count: bones.length, head: skeleton.getBoneByName('B1_Head'), helmet: skeleton.getBoneByName('Helmet')}
    rigJoints.set(skeleton, result)
  }
  return result
}

export function overhead(camera, root) {
  const {width, height} = camera.rect
  const inv = camera.camera.matrixWorldInverse
  let center = point.setFromMatrixPosition(root.matrixWorld).applyMatrix4(inv).x
  let top = -Infinity
  let sampledHelmet = false
  const meshes = hullMeshes(root)
  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i]
    if (!visibleInRoot(mesh, root) || !isOverheadHullMesh(mesh)) continue
    view.multiplyMatrices(inv, mesh.matrixWorld)
    if (!mesh.isSkinnedMesh) {
      top = Math.max(top, roof(mesh, view.elements))
      continue
    }
    const detached = mesh.bindMode === DetachedBindMode
    const boneToView = detached ? view : inv
    const joints = mesh.skeleton?.__sc2Padded ? labelJoints(mesh.skeleton) : null
    const head = joints ? joints.head : mesh.skeleton?.getBoneByName('B1_Head')
    if (head) {
      // Detached 01A joints are in model space. A standing hull profile
      // cannot predict the top of the lowered helmet or the spread feet.
      const p = point.setFromMatrixPosition(head.matrixWorld).applyMatrix4(boneToView)
      center = p.x
      const ve = boneToView.elements
      top = Math.max(top, p.y + 0.15 * Math.hypot(ve[1], ve[5], ve[9]))
      continue
    }
    if (!sampledHelmet) {
      const helmet = joints ? joints.helmet : mesh.skeleton?.getBoneByName('Helmet')
      if (helmet) {
        center = point.setFromMatrixPosition(helmet.matrixWorld).applyMatrix4(boneToView).x
        sampledHelmet = true
      }
    }
    const indices = profile(mesh)
    for (let k = 0; k < indices.length; k++) {
      const y = mesh.getVertexPosition(indices[k], point).applyMatrix4(view).y
      if (y > top) top = y
    }
  }
  if (!Number.isFinite(top)) {
    top = point.setFromMatrixPosition(root.matrixWorld).applyMatrix4(inv).y + 24
  }
  return {x: width / 2 + center * camera.scale, y: height / 2 - top * camera.scale}
}

// The actor's placement includes interpolated travel, ground and flight
// height. Animated joints, weapons and local jump poses are below this root.
function heroOverhead(camera, body, e) {
  const {width, height} = camera.rect
  const origin = point.setFromMatrixPosition(body.root.matrixWorld).applyMatrix4(camera.camera.matrixWorldInverse)
  const profile = !e.ugcModel && !e.heroView?.polymorph ? heroSignature(e.kind, e.heroView) : null
  // Tavern and custom heroes use the rig's stored standing bounds, never
  // a sample from whichever animation happened to be playing on first sight.
  const bounds = body.bounds
  const rise = profile?.barRise ?? (bounds
    ? bounds.maxY * Math.cos(elevation) + (bounds.radius ?? 0) * Math.sin(elevation)
    : 24)
  return {
    x: width / 2 + origin.x * camera.scale,
    y: height / 2 - (origin.y + rise * (e.scale ?? 1)) * camera.scale,
  }
}

function fillRect(g, color, x, y, w, h) {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}

export class Vitals {
  income=new ResourceIncome()
  constructor(canvas) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')
    this.marks = []
    this.placed = []
    this.pillWidths = new Map()
    this.pillFont = ''
    this.hadContent = true
    this.lastPaintSig = ''
  }
  resize({width, height}, ratio) {
    this.canvas.width = Math.max(1, Math.round(width * ratio))
    this.canvas.height = Math.max(1, Math.round(height * ratio))
    this.pillWidths.clear()
    this.pillFont = ''
    this.hadContent = true
    this.lastPaintSig = ''
  }
  draw(camera, actors, selection, frame = undefined, heroRecognition = null, time=0) {
    const {width, height} = this.canvas
    const sx = width / camera.rect.width, sy = height / camera.rect.height
    const px = Math.max(1, Math.round(sx))
    const bar = Math.round(sy * (camera.scale < 1 ? 3 : camera.scale < 2.5 ? 4 : 5))
    const gap = Math.round(sy * Math.min(5, Math.max(2, camera.scale * 1.65)))
    const second = px + Math.round(2 * sy)
    const vb = camera.bounds()
    const minX = vb.x - 240, maxX = vb.x + vb.w + 240
    // High-ground terrain (+256) and air elevation (+62) shift world Z southward in the 40° orthographic projection.
    const minY = vb.y - 260, maxY = vb.y + vb.h + 520
    const marks = this.marks
    marks.length = 0
    const pills = []
    for (const {body, e} of actors) {
      if (e.hp <= 0) continue
      if (Number.isFinite(e.x) && Number.isFinite(e.y) && (e.x < minX || e.x > maxX || e.y < minY || e.y > maxY)) continue
      const owned = isOwnedByViewer(e.team, frame)
      const pill = owned && e.workers !== undefined && e.workersMax !== undefined ? {body, e, anchor: null} : null
      if (pill) pills.push(pill)
      if (e.kind === 'ore' || e.kind === 'sc2_mineral' || e.kind === 'sc2_geyser') continue
      const stat = D[e.kind], selected = selection.has(e.id)
      const fullHp = e.maxHp ?? stat.hp
      const fullShields = e.maxShields ?? 0
      const shieldsDamaged = fullShields > 0 && (e.shields ?? fullShields) < fullShields
      if (!selected && !e.heroView?.level && owned && e.hp >= fullHp && !shieldsDamaged && !e.firing && !e.queue?.length && !e.research && e.firebat?.mode !== 'vent') continue
      const p = e.hero || e.heroView?.level ? heroOverhead(camera, body, e) : overhead(camera, body.root)
      if (pill) pill.anchor = p
      const recognition = e.heroView?.level && heroRecognition?.live.get(e.id)
      if (recognition) {
        const {tier} = recognition
        const w = Math.round(sx*tier.bar), badge = Math.round(sy*tier.badge)
        const h = badge + 4*px
        const x = Math.round(p.x*sx-(w-badge)/2), y = Math.round(p.y*sy)-gap-h
        if (y+h<=0 || y>=height || x+w<=0 || x-badge>=width) continue
        // The new frame already includes the badge height. Do not reserve
        // another full badge and knock neighbouring health bars off screen.
        marks.push({x,y,w,h,rank:e.heroView.level,badge,padY:0,e,recognition,hostile:recognition.hostile,
          life:Math.max(0,Math.min(1,e.hp/Math.max(1,fullHp))),
          shieldFrac:fullShields>0?(e.shields??fullShields)/fullShields:0,
          value:e.maxEnergy?(e.energy??0)/e.maxEnergy:0,priority:4+Number(selected)+Number(owned)*.5})
        continue
      }
      const w = Math.round(sx * Math.min(96, Math.max(24, stat.r * 1.45 * camera.scale)))
      const shieldH = fullShields > 0 ? Math.max(2 * px, Math.round(bar * 0.72)) + px : 0
      const shieldFrac = fullShields > 0 ? Math.max(0, Math.min(1, (e.shields ?? 0) / fullShields)) : 0
      const energyFrac = selected && e.maxEnergy ? (e.energy ?? 0) / e.maxEnergy : 0
      const lifeFrac = e.lifeRatio ?? 0
      const value = e.firebat
        ? heatBar(e.firebat)
        : (((e.build ?? 1) < 1 ? e.build : e.progress) || lifeFrac || energyFrac || 0)
      const isTimedLife = !e.firebat && !((e.build ?? 1) < 1) && !e.progress && lifeFrac > 0
      const isEnergy = !e.firebat && !((e.build ?? 1) < 1) && !e.progress && !isTimedLife && energyFrac > 0
      const reserve = e.firebat || stat.building || e.maxEnergy || lifeFrac > 0 ? second : 0
      const h = shieldH + bar + 2 * px + (value ? second : 0)
      const x = Math.round(p.x * sx - w / 2), y = Math.round(p.y * sy) - gap - bar - 2 * px - reserve - shieldH
      if (y + h <= 0 || y >= height || x + w <= 0 || x >= width) continue
      const life = Math.max(0, Math.min(1, e.hp / Math.max(1, fullHp)))
      const cells = Math.min(16, Math.max(4, Math.ceil(fullHp / 30)), Math.floor(w / (4 * sx)))
      const hostile = frame ? isEnemyOfViewer(e.team, frame) : Boolean(e.team)
      const rank = e.camp ? e.camp.tier * 2 - 1 : e.heroView?.level
      const badge = rank ? Math.round(15 * sy) : 0
      marks.push({x, y, w, h, life, shieldH, shieldFrac, cells, value, isEnergy, isTimedLife, hostile, e, rank, badge, padY:badge*.5,
        priority: (selected ? 2 : 0) + (rank ? .5 : 0) + 1 - life * 0.7 - (fullShields > 0 ? shieldFrac * 0.3 : 0.3)})
    }
    const income=this.income.layout(camera,time)
    if (!marks.length && !pills.length && !income) {
      if (this.hadContent) {
        this.g.clearRect(0, 0, width, height)
        this.hadContent = false
        this.lastPaintSig = ''
      }
      return
    }
    const placed = this.placed
    placed.length = 0
    if (marks.length > 1) marks.sort((a, b) => b.priority - a.priority)
    let sig = `${width}x${height}:${px}:${bar}:${marks.length}:${pills.length}`
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i]
      let overlaps = false
      for (let j = 0; j < placed.length; j++) {
        const b = placed[j]
        if (m.x - m.badge < b.x + b.w + px && b.x - b.badge < m.x + m.w + px &&
          m.y - m.padY < b.y + b.h + px + b.padY && b.y - b.padY < m.y + m.h + px + m.padY) {
          overlaps = true
          break
        }
      }
      if (overlaps) continue
      placed.push(m)
      if (m.recognition) sig += '@hero'+m.e.kind+'/'+m.recognition.tier.level
      if (m.rank) sig += '@' + m.rank + '/' + (m.e.camp?.tier ?? 0)
      sig += `|${m.x},${m.y},${m.w},${m.h},${Math.round(m.life * 100)},${Math.round(m.shieldFrac * 100)},${Math.round(m.value * 100)},${m.hostile ? 1 : 0}`
    }
    let pillCoords = null
    const yOff = gap + bar + 2 * px + Math.round(14 * sy)
    if (pills.length) {
      pillCoords = []
      for (let i = 0; i < pills.length; i++) {
        const {body, e, anchor} = pills[i]
        const p = anchor ?? overhead(camera, body.root)
        const cx = Math.round(p.x * sx), cy = Math.round(p.y * sy) - yOff
        if (cy < 4 || cy >= height || cx < 10 || cx >= width - 10) continue
        pillCoords.push({cx, cy, workers: e.workers, workersMax: e.workersMax})
        sig += `^${cx},${cy},${e.workers}/${e.workersMax}`
      }
    }
    if (!income && sig === this.lastPaintSig) return
    this.lastPaintSig = income ? '' : sig
    this.g.clearRect(0, 0, width, height)
    this.hadContent = true
    for (let i = 0; i < placed.length; i++) {
      if (placed[i].recognition) paintHeroBar(this.g,placed[i])
      else this.paint(placed[i], px, bar)
    }
    if (pillCoords?.length) {
      const font = `700 ${Math.max(10, Math.round(11 * sy))}px "DIN Alternate",system-ui,sans-serif`
      if (this.pillFont !== font) {
        this.pillFont = font
        this.pillWidths.clear()
      }
      const g = this.g
      g.font = font
      g.lineWidth = px
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const th = Math.round(14 * sy)
      const padW = Math.round(8 * sx)
      for (let i = 0; i < pillCoords.length; i++) {
        const {cx, cy, workers, workersMax} = pillCoords[i]
        const over = workers > workersMax
        const label = `${workers}/${workersMax}`
        let tw = this.pillWidths.get(label)
        if (tw === undefined) {
          tw = Math.ceil(g.measureText(label).width) + padW
          this.pillWidths.set(label, tw)
        }
        g.fillStyle = over ? '#4d1814d9' : '#0b1822d9'
        g.fillRect(cx - tw / 2, cy - th, tw, th)
        g.strokeStyle = over ? '#ff6e52' : '#4fa8d6'
        g.strokeRect(cx - tw / 2, cy - th, tw, th)
        g.fillStyle = over ? '#ff9f88' : '#d9f4ff'
        g.fillText(label, cx, cy - th / 2)
      }
    }
    if (income) this.income.paint(this.g,sx,sy)
  }
  paint({x, y, w, h, life, shieldH, shieldFrac, cells, value, isEnergy, isTimedLife, hostile, e, rank, badge}, px, bar) {
    const g = this.g
    if (rank) {
      const top = Math.round(y + (h-badge)/2)
      const accent = e.camp ? ['','#8de976','#ffd05f','#ff8062'][e.camp.tier] : '#ffe7ab'
      fillRect(g, accent, x-badge, top, badge, badge)
      fillRect(g, '#151819', x-badge+px, top+px, badge-2*px, badge-2*px)
      g.font = '700 ' + Math.round(.73*badge) + 'px system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = accent
      g.fillText(String(rank), x-badge/2, top+badge/2)
    }
    const edge = '#040605', inner = w - 2 * px
    fillRect(g, edge, x, y, w, h)
    x += px; y += px
    if (shieldH > 0) {
      const shBar = shieldH - px
      fillRect(g, '#122636', x, y, inner, shBar)
      const shW = shieldFrac > 0 ? Math.max(1, Math.round(inner * shieldFrac)) : 0
      if (shW > 0) {
        fillRect(g, '#34d2ff', x, y, shW, shBar)
        fillRect(g, '#aef2ff99', x, y, shW, px)
      }
      for (let i = 1; i < cells; i++) fillRect(g, edge, x + Math.round((inner + px) * i / cells) - px, y, px, shBar)
      y += shieldH
    }
    fillRect(g, '#29312b', x, y, inner, bar)
    const hp = Math.max(1, Math.round(inner * life))
    fillRect(g, healthColor(life), x, y, hp, bar)
    fillRect(g, '#ffffff47', x, y, hp, px)
    fillRect(g, '#00200044', x, y + bar - px, hp, px)
    for (let i = 1; i < cells; i++) fillRect(g, edge, x + Math.round((inner + px) * i / cells) - px, y, px, bar)
    if (hostile) {
      fillRect(g, '#ff4322', x - 2 * px, y - shieldH, px, bar + shieldH)
      fillRect(g, '#ff4322', x + inner + px, y - shieldH, px, bar + shieldH)
    }
    if (value) {
      const color = isTimedLife ? '#e8f0f6' : isEnergy ? '#b86bff' : !e.firebat ? '#65cbff' : isRedHot(e.firebat.heat) ? '#ff3928'
        : e.firebat.mode === 'vent' ? '#ff572a' : '#ffb51d'
      fillRect(g, '#242d36', x, y + bar + px, inner, h - shieldH - bar - 3 * px)
      fillRect(g, color, x, y + bar + px, Math.round(inner * value), h - shieldH - bar - 3 * px)
    }
  }
}
