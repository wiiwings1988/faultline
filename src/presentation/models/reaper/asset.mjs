import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  attribute,
  clamp,
  float,
  normalMap,
  select,
  step,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {prepareDeathSurface} from '../firebat/death-surface.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {setTslMeta, suitReliefFactor} from '../tsl-node-material.mjs'
import {closeUnsharedBitmap} from '../../sc2/shared-textures.ts'
import {optimizedClip, polishedNames} from './optimized.mjs'
import {makeGlide} from './glide.mjs'
import {ThrusterKit} from './thrusters.mjs'

// Static hardware has already been expressed in its parent bone's coordinates.
// Both skeletons drive the same vertex/index buffers. A separate mesh copy for
// every nut and feather would dominate draw calls at battlefield scale.
function batch(parts) {
  const g = new T.BufferGeometry()
  const count = parts.reduce((n, p) => n + p.mesh.geometry.attributes.position.count, 0)
  function add(name, n, ArrayType = Float32Array) {
    const data = new ArrayType(n * count)
    g.setAttribute(name, new T.BufferAttribute(data, n))
    return data
  }
  const position = add('position', 3), normal = add('normal', 3), uvArr = add('uv', 2), color = add('color', 3)
  const coat = add('reaperCoat', 4), joint = add('skinIndex', 4, Uint16Array), weight = add('skinWeight', 4)
  const indices = []
  let base = 0
  for (const {mesh, slot} of parts) {
    const {geometry, material: m} = mesh
    const a = geometry.attributes
    const group = {team: 1, teamDark: 2, amber: 3}[m.name] ?? 0
    const pigment = group === 1 || group === 2 ? [1, 1, 1] : m.color.toArray()
    const metal = [m.roughness, m.metalness, group, ({iron: 1, steel: 0.52, team: 0.8, teamDark: 0.8, white: 0.28})[m.name] ?? 0.54]
    position.set(a.position.array, base * 3)
    normal.set(a.normal.array, base * 3)
    uvArr.set(a.uv.array, base * 2)
    for (const i of geometry.index.array) indices.push(base + i)
    for (let i = 0; i < a.position.count; i++) {
      const v = base + i
      joint[4 * v] = slot; weight[4 * v] = 1
      for (let k = 0; k < 3; k++) color[3 * v + k] = pigment[k] * (0.24 + 0.76 * a.color.array[i * 3 + k])
      coat.set(metal, 4 * v)
    }
    base += a.position.count
  }
  g.setIndex(indices)
  return g
}

const tints = [0x1265ff, 0xff3419]
function enamel(maps, team) {
  const paint = new MeshStandardNodeMaterial({
    ...maps,
    vertexColors: false,
    roughness: 1,
    metalness: 1,
    envMapIntensity: 0.78,
    side: T.DoubleSide,
  })
  const uTint = uniform(new T.Color(tints[team]))
  const uDeep = uniform(new T.Color(team === 1 ? 0xa3190c : 0x123699))
  const vCoat = varying(attribute('reaperCoat', 'vec4'), 'vReaperCoat')

  const mapSample = maps.map ? texture(maps.map, uv()).rgb : vec3(1.0)
  const roughSample = maps.roughnessMap ? texture(maps.roughnessMap, uv()).g : float(1.0)
  const metalSample = maps.metalnessMap ? texture(maps.metalnessMap, uv()).b : float(1.0)

  const tintCol = select(vCoat.z.greaterThan(1.5), uDeep, uTint)
  const isTeam = vCoat.z.greaterThan(0.5).and(vCoat.z.lessThanEqual(2.5))

  paint.colorNode = Fn(() => {
    const base = vertexColor().rgb.mul(mapSample)
    return vec4(select(isTeam, base.mul(tintCol), base), 1.0)
  })()

  paint.emissiveNode = Fn(() => {
    return select(
      vCoat.z.greaterThan(2.5),
      vec3(2.3, 0.61, 0.028),
      select(vCoat.z.greaterThan(0.5), tintCol.mul(0.16), vec3(0.0)),
    )
  })()

  paint.roughnessNode = clamp(roughSample.mul(vCoat.x), 0.15, 0.95)
  paint.metalnessNode = metalSample.mul(vCoat.y).mul(0.72)

  if (maps.normalMap) {
    paint.normalNode = Fn(() => {
      const crisp = suitReliefFactor(0.16, 0.52, 0.32)
      return normalMap(texture(maps.normalMap, uv()), vec2(vCoat.w.mul(crisp)))
    })()
  }

  setTslMeta(paint, {teamMaskNode: step(0.5, vCoat.z).mul(step(vCoat.z, 2.5))})
  return attachBattleWeatherCoat(paint, {structure: false, snowWeight: 0.20, wetWeight: 1.0})
}

// Contact support samples on the authored hard surfaces, shared across teams.
// Directional extrema avoid rotating a large axis-aligned box around a wrist.
function supports(parts, names) {
  const dirs = Array.from({length: 48}, (_, i) => {
    const y = 1 - 2 * (i + 0.5) / 48, r = Math.sqrt(1 - y * y), a = i * 2.39996323
    return new T.Vector3(r * Math.cos(a), y, r * Math.sin(a))
  })
  const p = new T.Vector3()
  return names.map((name, slot) => {
    const scores = dirs.map(() => -Infinity), points = dirs.map(() => new T.Vector3())
    for (const part of parts) if (part.slot === slot) {
      const a = part.mesh.geometry.attributes.position
      for (let k = 0; k < a.count; k++) {
        p.fromBufferAttribute(a, k)
        for (let j = 0; j < dirs.length; j++) {
          const d = dirs[j].dot(p)
          if (d > scores[j]) {points[j].copy(p); scores[j] = d}
        }
      }
    }
    return {slot, sole: name.startsWith('Live_Bone_Foot'), points}
  })
}

export class ReaperAsset {
  constructor({scene, animations}) {
    const parts = [], slots = new Map(), rig = this.rig = new T.Bone()
    rig.name = 'ReaperField'
    function visit(o, parent) {
      if (o.isMesh) {
        if (!slots.has(parent.name)) slots.set(parent.name, slots.size)
        parts.push({mesh: o, slot: slots.get(parent.name)})
        return
      }
      const joint = new T.Bone().copy(o, false)
      parent.add(joint)
      for (const c of o.children) visit(c, joint)
    }
    const body = scene.getObjectByName('Reaper01M')
    for (const node of body.children) visit(node, rig)
    this.clips = animations
    const rest = animations.find(c => c.name === 'Stand')
    const glide = makeGlide(rig, rest)
    this.turns = glide.turns
    this.optimized = animations.filter(c => polishedNames.has(c.name)).map(c =>
      [c.name, c.name === 'Walk' ? glide.clip : optimizedClip(rig, c)])
    this.thrusters = new ThrusterKit()
    this.tints = tints
    this.names = [...slots.keys()]
    this.geometry = batch(parts)
    this.supports = supports(parts, this.names)
    const {map, normalMap: nMap, roughnessMap, metalnessMap} = parts.find(p => p.mesh.material.map).mesh.material
    this.maps = {map, normalMap: nMap, roughnessMap, metalnessMap}
    this.paint = [0, 1].map(team => enamel(this.maps, team))
    rig.updateMatrixWorld(true)
    prepareDeathSurface(this.geometry, this.names.map(n => rig.getObjectByName(n)))
    for (const m of new Set(parts.map(p => p.mesh.material))) m.dispose()
    for (const {mesh} of parts) mesh.geometry.dispose()
  }
  dispose() {
    this.thrusters.dispose()
    this.geometry.dispose()
    for (const paint of this.paint) paint.dispose()
    for (const t of new Set(Object.values(this.maps))) {t.dispose(); closeUnsharedBitmap(t.source?.data ?? t.image)}
  }
}
