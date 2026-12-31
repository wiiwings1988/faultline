import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  attribute,
  float,
  int,
  max,
  normalMap,
  select,
  step,
  texture,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {medicPaint, paintKey} from './paint.mjs'
import {prepareDeathSurface} from '../firebat/death-surface.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {setTslMeta, suitReliefFactor} from '../tsl-node-material.mjs'
import {MedicFall} from './fall.mjs'
import {RescueBeam} from './beam.mjs'
import {poseSampleDue} from '../field-pose.mjs'

const metres = 14
const {clamp, smoothstep} = T.MathUtils
const channels = Object.keys(medicPaint())

// Shared plates in one draw. Keep the transparent curved lens independent.
function batch(list, visor = false) {
  const total = list.reduce((n, {obj}) => n + obj.geometry.attributes.position.count, 0)
  const g = new T.BufferGeometry()
  function add(name, size, Data = Float32Array) {
    const data = new Data(total * size)
    g.setAttribute(name, new T.BufferAttribute(data, size))
    return data
  }
  const xyz = add('position', 3), norm = add('normal', 3), idx = add('skinIndex', 4, Uint16Array)
  const weight = add('skinWeight', 4), color = visor ? null : add('color', 3), surface = visor ? null : add('alloy', 4)
  const uvArr = visor ? null : add('uv', 2)
  const indices = []
  let base = 0
  for (const {obj, bone} of list) {
    const {material: m, geometry: geo} = obj, {position, normal, color: ao} = geo.attributes
    xyz.set(position.array, base * 3)
    norm.set(normal.array, base * 3)
    if (geo.index) for (const id of geo.index.array) indices.push(id + base)
    else for (let j = 0; j < position.count; j++) indices.push(base + j)
    const channel = channels.indexOf(paintKey(m.name, obj.name)) + 1
    const rgb = channel ? [1, 1, 1] : m.color.toArray()
    if (!visor) uvArr.set(geo.attributes.uv.array, base * 2)
    const paint = [m.roughness, m.metalness, channel, m.normalMap ? m.normalScale.x : 0]
    for (let j = 0; j < position.count; j++) {
      const i = base + j
      idx[4 * i] = bone
      weight[4 * i] = 1
      if (!visor) {
        for (let k = 0; k < 3; k++) color[3 * i + k] = rgb[k] * (ao?.array[3 * j + k] ?? 1)
        surface.set(paint, 4 * i)
      }
    }
    base += position.count
  }
  g.setIndex(indices)
  return g
}

function enamel(maps, team, spell = false) {
  const palette = medicPaint(team, spell)
  const m = new MeshStandardNodeMaterial({
    ...maps,
    vertexColors: false,
    roughness: 1,
    metalness: 1,
    envMapIntensity: 0.78,
    side: T.DoubleSide,
  })
  const uPaint = uniformArray(channels.map(key => palette[key][0]), 'vec3')
  const uGlow = uniformArray(channels.map(key => palette[key][1]), 'vec3')
  const vPanel = varying(attribute('alloy', 'vec4'), 'vMedicPanel')
  const hasMap = vPanel.w.greaterThan(0.0)
  const hasChannel = vPanel.z.greaterThan(0.5)
  const plateIndex = max(int(0), int(vPanel.z.add(0.5)).sub(1))

  const mapSample = maps.map ? texture(maps.map, uv()).rgb : vec3(1.0)
  const roughSample = maps.roughnessMap ? texture(maps.roughnessMap, uv()).g : float(1.0)
  const metalSample = maps.metalnessMap ? texture(maps.metalnessMap, uv()).b : float(1.0)

  m.colorNode = Fn(() => {
    let rgb = vertexColor().rgb
    rgb = select(hasMap, rgb.mul(mapSample), rgb)
    rgb = select(hasChannel, rgb.mul(uPaint.element(plateIndex)), rgb)
    return vec4(rgb, 1.0)
  })()

  m.emissiveNode = Fn(() => {
    return select(hasChannel, uGlow.element(plateIndex), vec3(0.0))
  })()

  m.roughnessNode = vPanel.x.mul(select(hasMap, roughSample, float(1.0)))
  m.metalnessNode = vPanel.y.mul(select(hasMap, metalSample.mul(0.72), float(1.0)))

  if (maps.normalMap) {
    m.normalNode = Fn(() => {
      const crisp = suitReliefFactor(0.16, 0.52, 0.32)
      return normalMap(texture(maps.normalMap, uv()), vec2(vPanel.w.mul(crisp)))
    })()
  }

  setTslMeta(m, {teamMaskNode: step(0.5, vPanel.z).mul(step(vPanel.z, 3.5))})
  return attachBattleWeatherCoat(m, {structure: false, snowWeight: 0.22, wetWeight: 1.0})
}

export class MedicAsset {
  constructor({scene, animations}) {
    this.clips = animations
    const root = this.rig = new T.Bone()
    root.name = 'MedicRig'
    const armour = [], visor = []
    let next = 0
    function visit(node, parent, index) {
      if (node.isMesh) {
        const list = node.material.name === 'visor' ? visor : armour
        list.push({obj: node, bone: index})
        return
      }
      const joint = new T.Bone().copy(node, false)
      parent.add(joint)
      const slot = next++
      for (const child of node.children) visit(child, joint, slot)
    }
    for (const node of scene.children) visit(node, root, -1)
    this.armour = batch(armour)
    this.window = batch(visor, true)
    this.visor = visor[0].obj.material
    this.visor.vertexColors = false
    this.visor.forceSinglePass = true
    this.visor.depthWrite = false
    const bones = []
    root.updateMatrixWorld(true)
    root.traverse(b => {if (b !== root) bones.push(b)})
    prepareDeathSurface(this.armour, bones)
    prepareDeathSurface(this.window, bones)
    const {map, normalMap: nMap, metalnessMap, roughnessMap} = armour.find(a => a.obj.material.map).obj.material
    const maps = this.maps = {map, normalMap: nMap, metalnessMap, roughnessMap}
    this.colors = [0, 1].map(side => enamel(maps, side))
    this.treating = [0, 1].map(side => enamel(maps, side, true))
    for (const {obj} of armour.concat(visor)) obj.geometry.dispose()
    for (const mat of new Set(armour.map(a => a.obj.material))) mat.dispose()
  }
  dispose() {
    for (const tex of new Set(Object.values(this.maps))) tex.dispose()
    this.armour.dispose(); this.window.dispose(); this.visor.dispose()
    for (const m of [...this.colors, ...this.treating]) m.dispose()
  }
}

export class MedicView {
  root = new T.Group()
  local = new T.Group()
  contactDecal = false
  gait = 0
  walking = 0
  casting = 0
  #lastPoseSample = -Infinity
  constructor(asset, team, studio = false) {
    this.root.name = 'medic.01C'
    this.local.scale.setScalar(studio ? 1 : metres)
    this.root.add(this.local)
    const rig = this.rig = asset.rig.clone(), bones = []
    rig.traverse(b => {if (b !== rig) bones.push(b)})
    const skin = this.skin = new T.Skeleton(bones, bones.map(() => new T.Matrix4()))
    const add = (geometry, material, name) => {
      const mesh = new T.SkinnedMesh(geometry, material)
      mesh.name = name
      mesh.bindMode = T.DetachedBindMode
      mesh.bind(skin, new T.Matrix4())
      mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0.05), 3.4)
      mesh.castShadow = mesh.receiveShadow = name === 'Medic'
      this.local.add(mesh)
      return mesh
    }
    const side = team === 1 ? 1 : 0
    this.idlePaint = asset.colors[side]
    this.emitter = skin.getBoneByName('HealEmitter')
    this.chest = skin.getBoneByName('Chest')
    this.activePaint = asset.treating[side]
    this.armour = add(asset.armour, this.idlePaint, 'Medic')
    this.window = add(asset.window, asset.visor, 'Visor')
    const mixer = this.mixer = new T.AnimationMixer(rig)
    this.actions = new Map(asset.clips.map(c => {
      const a = mixer.clipAction(c).setLoop(T.LoopOnce, 1)
      a.clampWhenFinished = true
      return [c.name, a.play()]
    }))
    this.sample('Stand', 0)
  }
  blend(stand, walk, weight, cast, spellTime) {
    for (const [key, action] of this.actions) {
      const w = key === 'Walk' ? weight * (1 - cast) : key === 'Stand' ? (1 - weight) * (1 - cast) : key === 'Spell' ? cast : 0
      action.setEffectiveWeight(w)
      if (w > 0) action.time = (key === 'Walk' ? walk : key === 'Spell' ? spellTime : stand) % action.getClip().duration
    }
    this.mixer.update(0); this.rig.updateMatrixWorld(true)
  }
  sample(name, seconds) {
    this.armour.material = name === 'Spell' ? this.activePaint : this.idlePaint
    for (const [key, action] of this.actions) {
      action.setEffectiveWeight(key === name ? 1 : 0)
      if (key === name) action.time = clamp(seconds, 0, action.getClip().duration)
    }
    this.mixer.update(0); this.rig.updateMatrixWorld(true)
  }
  update(e, time, _wind, _hasShield, inView = true) {
    const delta = Math.max(0, time - (this.last ?? time))
    this.last = time
    this.walking += clamp((e.moving ? 1 : 0) - this.walking, -delta * 9, delta * 9)
    if (e.moving) this.gait += delta * (e.moveRate ?? 1)
    const active = e.healingTarget != null
    const stateChanged = active !== (this.patient != null)
    if (active && this.patient == null) this.castStart = time
    this.patient = e.healingTarget
    this.casting += clamp((active ? 1 : 0) - this.casting, -delta * 8, delta * 8)
    this.armour.material = active ? this.activePaint : this.idlePaint
    if (!active && this.beam) this.beam.mesh.visible = false
    const offscreen = e.moving || active || this.walking > 0.01 ? 0.016 : 0.032
    if (stateChanged || poseSampleDue(time, this.#lastPoseSample, inView, offscreen)) {
      this.#lastPoseSample = time
      this.blend(time + e.id * 0.31, this.gait, smoothstep(this.walking, 0, 1),
        smoothstep(this.casting, 0, 1), time - (this.castStart ?? time))
    }
  }
  healingPoint(out) {
    return this.local.localToWorld(out.set(0, 0.15, 0).applyMatrix4(this.chest.matrixWorld))
  }
  link(point, radius, time) {
    if (!point) {
      if (this.beam) this.beam.mesh.visible = false
      return
    }
    this.beam ??= new RescueBeam(this.local)
    this.beam.link(this.emitter, point, radius, time)
  }
  fall(event, start, style) {
    this.beam?.dispose()
    this.beam = null
    this.armour.material = this.idlePaint
    return new MedicFall(this, event, start, style)
  }
  dispose() {
    this.beam?.dispose()
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.rig)
    this.skin.dispose()
    this.root.removeFromParent(); this.root.clear()
  }
}
