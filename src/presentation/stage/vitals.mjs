import {AdditiveBlending, Matrix4, Vector3} from 'three'
import {D} from '../../domain/shared.ts'
import {healthColor} from '../health.ts'
import {heatBar, isRedHot} from '../firebat-heat.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {elevation} from './camera.mjs'

const point = new Vector3(), view = new Matrix4()
const profiles = new WeakMap()
const roofs = new WeakMap()
const suitTop = new Set(['Chassis', 'Helmet', 'Cobalt_shell', 'Cast_iron_shell', 'Shoulder_L', 'Shoulder_R'])

function roof(mesh, m) {
  const last = roofs.get(mesh)
  if (last && last.x === m[1] && last.y === m[5] && last.z === m[9]) return m[13] + last.top
  const a = mesh.geometry.attributes.position.array
  let top = -Infinity
  for (let i = 0; i < a.length; i += 3) top = Math.max(top, m[1] * a[i] + m[5] * a[i + 1] + m[9] * a[i + 2])
  roofs.set(mesh, {x: m[1], y: m[5], z: m[9], top})
  return m[13] + top
}

function profile(mesh) {
  const {geometry} = mesh
  if (profiles.has(geometry)) return profiles.get(geometry)
  const {position, skinIndex} = geometry.attributes
  const suit = mesh.skeleton?.getBoneByName('Helmet')
  const directions = Array.from({length: 24}, (_, i) => {
    const a = i * Math.PI / 12
    return new Vector3(Math.cos(a), 1 / Math.tan(elevation), Math.sin(a))
  })
  const best = directions.map(() => -Infinity), ids = []
  for (let i = 0; i < position.count; i++) {
    if (suit && !suitTop.has(mesh.skeleton.bones[skinIndex.getX(i)]?.name)) continue
    mesh.getVertexPosition(i, point)
    for (let j = 0; j < directions.length; j++) {
      const d = point.dot(directions[j])
      if (d > best[j]) { best[j] = d; ids[j] = i }
    }
  }
  // A folded silhouette cannot predict which corner of the extended
  // launchers will be highest. Keep the eight extrema per moving part,
  // without skinning the four complete meshes for every health bar.
  if (mesh.userData.podProfile) {
    const parts = mesh.skeleton.bones.map(b=>/^(Pod|Lid)[RL]$/.test(b.name)
      ? Array.from({length:8},()=>({value:-Infinity,index:-1})) : null)
    for(let i=0;i<position.count;i++){
      const corners=parts[skinIndex.getX(i)]
      if(!corners)continue
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
      for(let k=0;k<8;k++){
        const value=(k&1?x:-x)+(k&2?y:-y)+(k&4?z:-z)
        if(value>corners[k].value){corners[k].index=i;corners[k].value=value}
      }
    }
    for (const corners of parts) if(corners)
      for (const corner of corners) if(corner.index>=0) ids.push(corner.index)
  }
  const indices = [...new Set(ids)]
  profiles.set(geometry, indices)
  return indices
}

function isOverheadHullMesh(mesh) {
  if (!mesh.isMesh) return false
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

export function overhead(camera, root) {
  const {width, height} = camera.rect
  let center = point.setFromMatrixPosition(root.matrixWorld).applyMatrix4(camera.camera.matrixWorldInverse).x
  let top = -Infinity
  root.traverseVisible(mesh => {
    if (!isOverheadHullMesh(mesh)) return
    view.multiplyMatrices(camera.camera.matrixWorldInverse, mesh.matrixWorld)
    if (!mesh.isSkinnedMesh) {
      top = Math.max(top, roof(mesh, view.elements))
      return
    }
    const helmet = mesh.skeleton?.getBoneByName('Helmet')
    if (helmet) center = point.setFromMatrixPosition(helmet.matrixWorld).applyMatrix4(view).x
    for (const i of profile(mesh)) {
      top = Math.max(top, mesh.getVertexPosition(i, point).applyMatrix4(view).y)
    }
  })
  if (!Number.isFinite(top)) {
    top = point.setFromMatrixPosition(root.matrixWorld).applyMatrix4(camera.camera.matrixWorldInverse).y + 24
  }
  return {x: width / 2 + center * camera.scale, y: height / 2 - top * camera.scale}
}

export class Vitals {
  constructor(canvas) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')
  }
  resize({width, height}, ratio) {
    this.canvas.width = Math.round(width * ratio)
    this.canvas.height = Math.round(height * ratio)
  }
  draw(camera, actors, selection) {
    const {width, height} = this.canvas
    const sx = width / camera.rect.width, sy = height / camera.rect.height
    const px = Math.max(1, Math.round(sx))
    const bar = Math.round(sy * (camera.scale < 1 ? 3 : camera.scale < 2.5 ? 4 : 5))
    const gap = Math.round(sy * Math.min(5, Math.max(2, camera.scale * 1.65)))
    const second = px + Math.round(2 * sy)
    this.g.clearRect(0, 0, width, height)
    const marks = []
    for (const {body, e} of actors) {
      if (e.kind === 'ore' || e.kind === 'sc2_mineral' || e.kind === 'sc2_geyser' || e.hp <= 0) continue
      const stat = D[e.kind], selected = selection.has(e.id)
      const fullHp = e.maxHp ?? stat.hp
      const fullShields = e.maxShields ?? 0
      const shieldsDamaged = fullShields > 0 && (e.shields ?? fullShields) < fullShields
      if (!selected && !e.team && e.hp >= fullHp && !shieldsDamaged && !e.firing && !e.queue?.length && !e.research && e.firebat?.mode !== 'vent') continue
      const p = overhead(camera, body.root)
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
      marks.push({x, y, w, h, life, shieldH, shieldFrac, cells, value, isEnergy, isTimedLife, e, priority: (selected ? 2 : 0) + 1 - life * 0.7 - (fullShields > 0 ? shieldFrac * 0.3 : 0.3)})
    }
    const placed = []
    for (const m of marks.sort((a, b) => b.priority - a.priority)) {
      if (placed.some(b => m.x < b.x + b.w + px && b.x < m.x + m.w + px && m.y < b.y + b.h + px && b.y < m.y + m.h + px)) continue
      placed.push(m)
      this.paint(m, px, bar, sy)
    }
    // Draw SCV worker saturation pills (e.g. 8/16, 3/3) above player bases & refineries
    for (const {body, e} of actors) {
      if (e.team !== 0 || e.workers === undefined || e.workersMax === undefined || e.hp <= 0) continue
      const p = overhead(camera, body.root)
      const cx = Math.round(p.x * sx), cy = Math.round(p.y * sy) - gap - bar - 2 * px - Math.round(14 * sy)
      if (cy < 4 || cy >= height || cx < 10 || cx >= width - 10) continue
      const over = e.workers > e.workersMax
      const label = `${e.workers}/${e.workersMax}`
      this.g.font = `700 ${Math.max(10, Math.round(11 * sy))}px "DIN Alternate",system-ui,sans-serif`
      const tw = Math.ceil(this.g.measureText(label).width) + Math.round(8 * sx)
      const th = Math.round(14 * sy)
      this.g.fillStyle = over ? '#4d1814d9' : '#0b1822d9'
      this.g.fillRect(cx - tw / 2, cy - th, tw, th)
      this.g.strokeStyle = over ? '#ff6e52' : '#4fa8d6'
      this.g.lineWidth = px
      this.g.strokeRect(cx - tw / 2, cy - th, tw, th)
      this.g.fillStyle = over ? '#ff9f88' : '#d9f4ff'
      this.g.textAlign = 'center'
      this.g.textBaseline = 'middle'
      this.g.fillText(label, cx, cy - th / 2)
    }
  }
  paint({x, y, w, h, life, shieldH, shieldFrac, cells, value, isEnergy, isTimedLife, e}, px, bar) {
    const g = this.g
    const fill = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h) }
    const edge = '#040605', inner = w - 2 * px
    fill(edge, x, y, w, h)
    x += px; y += px
    if (shieldH > 0) {
      const shBar = shieldH - px
      fill('#122636', x, y, inner, shBar)
      const shW = shieldFrac > 0 ? Math.max(1, Math.round(inner * shieldFrac)) : 0
      if (shW > 0) {
        fill('#34d2ff', x, y, shW, shBar)
        fill('#aef2ff99', x, y, shW, px)
      }
      for (let i = 1; i < cells; i++) fill(edge, x + Math.round((inner + px) * i / cells) - px, y, px, shBar)
      y += shieldH
    }
    fill('#29312b', x, y, inner, bar)
    const hp = Math.max(1, Math.round(inner * life))
    fill(healthColor(life), x, y, hp, bar)
    fill('#ffffff47', x, y, hp, px)
    fill('#00200044', x, y + bar - px, hp, px)
    for (let i = 1; i < cells; i++) fill(edge, x + Math.round((inner + px) * i / cells) - px, y, px, bar)
    if (e.team) {
      fill('#ff4322', x - 2 * px, y - shieldH, px, bar + shieldH)
      fill('#ff4322', x + inner + px, y - shieldH, px, bar + shieldH)
    }
    if (value) {
      const color = isTimedLife ? '#e8f0f6' : isEnergy ? '#b86bff' : !e.firebat ? '#65cbff' : isRedHot(e.firebat.heat) ? '#ff3928'
        : e.firebat.mode === 'vent' ? '#ff572a' : '#ffb51d'
      fill('#242d36', x, y + bar + px, inner, h - shieldH - bar - 3 * px)
      fill(color, x, y + bar + px, Math.round(inner * value), h - shieldH - bar - 3 * px)
    }
  }
}
