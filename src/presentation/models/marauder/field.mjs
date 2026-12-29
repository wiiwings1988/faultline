import {marauderSlots} from './rig.mjs'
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
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {upgradeHumanEnamelMaps} from '../../sc2/shared-textures.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {attachMuzzle} from './sockets.mjs'
import {attachMirrorPlate} from './mirror-plate.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {safeCloneMaterial, setTslMeta, suitReliefFactor} from '../tsl-node-material.mjs'
import {MissileRack} from './pod-rig.mjs'
import {prepareThorWalk} from './thor-walk.mjs'

const tint = [0x145de0, 0xe33921, 0x4bbed9].map(c => new T.Color(c))

function castEnamel(textures, team, environment, cloaked) {
  const material = new MeshStandardNodeMaterial({
    ...textures,
    name: 'Marauder 02D • armour',
    vertexColors: false,
    metalness: 1,
    roughness: 1,
    normalScale: new T.Vector2(0.58, 0.58),
    envMap: environment ?? null,
    envMapIntensity: 0.74,
    transparent: cloaked,
    depthWrite: !cloaked,
    opacity: cloaked ? 0.36 : 1,
  })

  const uTeam = uniform(tint[team] ?? tint[2])
  const vFinish = varying(attribute('suitPanel', 'vec4'), 'vSuitFinish')
  const isTeam = vFinish.z.greaterThan(0.5).and(vFinish.z.lessThan(1.5))

  const mapSample = textures.map ? texture(textures.map, uv()).rgb : vec3(1.0)
  const roughSample = textures.roughnessMap ? texture(textures.roughnessMap, uv()).g : float(1.0)
  const metalSample = textures.metalnessMap ? texture(textures.metalnessMap, uv()).b : float(1.0)

  material.colorNode = Fn(() => {
    const vCol = vertexColor().rgb
    // Discard the DCC preview's baked blue only on team paint.
    const baseRgb = select(isTeam, uTeam.mul(vFinish.w), vCol)
    return vec4(baseRgb.mul(mapSample), 1.0)
  })()

  material.emissiveNode = Fn(() => {
    const vCol = vertexColor().rgb
    return select(
      vFinish.z.greaterThan(2.5),
      vCol.mul(0.63).add(vec3(0.018, 0.004, 0.001)),
      select(
        vFinish.z.greaterThan(1.5),
        vec3(1.35, 0.43, 0.022),
        select(isTeam, uTeam.mul(vFinish.w.mul(0.14)), vec3(0.0)),
      ),
    )
  })()

  material.roughnessNode = clamp(roughSample.mul(vFinish.x), 0.20, 0.92)
  material.metalnessNode = metalSample.mul(vFinish.y).mul(0.75)

  if (textures.normalMap) {
    material.normalNode = Fn(() => {
      const relief = suitReliefFactor(0.14, 0.45, 0.25)
      return normalMap(texture(textures.normalMap, uv()), vec2(0.58, 0.58).mul(vFinish.w).mul(relief))
    })()
  }

  setTslMeta(material, {
    teamMaskNode: step(0.5, vFinish.z).mul(step(vFinish.z, 1.5)),
    suitEnamel: {suitTeam: uTeam, attribute: 'suitPanel'},
  })
  return cloaked ? material : attachBattleWeatherCoat(material, {structure: false, snowWeight: 0.22, wetWeight: 1.0})
}

function bindKit(source, rig, split) {
  const {geometry, userData} = source
  const slots = marauderSlots(rig.bones, userData.bindings, split)
  const ids = geometry.attributes._bind
  const joints = new Uint16Array(4 * ids.count), weights = new Float32Array(4 * ids.count)
  for (let k = 0; k < ids.count; k++) {
    const j = 4 * k, w = ids.getZ(k)
    joints[j] = slots[ids.getX(k)]
    joints[j + 1] = slots[ids.getY(k)]
    weights[j] = 1 - w; weights[j + 1] = w
  }
  const g = new T.BufferGeometry()
  g.name = source.name
  for (const key of ['position', 'normal', 'uv', 'color']) g.setAttribute(key, geometry.attributes[key])
  g.setAttribute('suitPanel', geometry.attributes._panel)
  g.setAttribute('skinIndex', new T.BufferAttribute(joints, 4))
  g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
  g.setIndex(geometry.index)
  g.computeBoundingBox()
  g.computeBoundingSphere()
  // The 04A shell is always painted enamel. Its reflective lids belong to
  // the launchers, so the archived shoulder mask never reaches the GPU.
  if (userData.mechanism) return {ordinary: g}
  // One shared draw per version, never edit a live neighbour's index range.
  // Only the brass tabs and stowed slivers retract, not the shoulder shell.
  g.setAttribute('mirrorPanel', geometry.attributes._mirror)
  const plated = new T.BufferGeometry()
  plated.name = source.name + '.Mirror'
  for (const [name, attr] of Object.entries(g.attributes)) plated.setAttribute(name, attr)
  plated.setIndex(g.index)
  plated.setDrawRange(0, userData.platedCount)
  plated.boundingBox = g.boundingBox
  plated.boundingSphere = g.boundingSphere
  return {ordinary: g, plated}
}

function armourControl(body, ordinary, plated, rack, unitId, prepared) {
  // Old snapshots can still request armour or report an absorption. Keep
  // the existing live/death cleanup path without attaching a plate shader.
  if (rack) return {equip() {}, absorb() {}, update() {}, dispose() {rack.dispose()}}
  const finish = prepared ?? attachMirrorPlate(body.material, unitId)
  return {
    equip(enabled) {
      body.geometry = enabled ? plated : ordinary
      finish.equip(enabled)
    },
    absorb: finish.absorb, update: finish.update, dispose() {},
  }
}

function asBuffer(bytes) {
  return bytes.byteOffset || bytes.byteLength !== bytes.buffer.byteLength ? bytes.slice().buffer : bytes.buffer
}

// PLACEHOLDER_SC2. Share the existing Thor pack. If that unit isn't already
// loaded, parse only its node transforms and Walk, without loading textures.
async function loadThorWalk(loader, thorPack, loaded) {
  if (loaded) return prepareThorWalk(await loaded)
  const bytes = await loader.loadBinary(thorPack)
  const gltf = await new GLTFLoader().register(parser => ({
    name: 'MarauderMotion',
    beforeRoot() {
      for (const n of parser.json.nodes) delete n.mesh
      parser.json.animations = parser.json.animations.filter(clip => clip.name === 'Walk')
    },
  })).parseAsync(asBuffer(bytes), '')
  return prepareThorWalk(gltf)
}

export class MarauderField {
  #bound = new Map()
  #enamel = new Map()
  #fallPaint = new Map()
  #source
  #maps
  static async load(loader, onUpgraded, thorPack, thor, version = '02D') {
    const [motion, {scene}] = await Promise.all([
      version === '02D' ? loadThorWalk(loader, thorPack, thor) : null,
      loader.loadBinary('presentation/sc2/packs/model-marauder-' + version.toLowerCase() + '.js')
        .then(bytes => new GLTFLoader().parseAsync(asBuffer(bytes), '')),
    ])
    const mesh = scene.getObjectByName('Marauder' + version)
    const data = mesh?.userData, g = mesh?.geometry
    const complete = version === '04A'
      ? data?.mechanism?.guide && data.mechanism.pod && data.mechanism.tracks
      : g?.attributes._mirror?.itemSize === 4 && data.platedCount > 0 && data.platedCount < g.index?.count
    if (!complete || data.variant !== 'Marauder-' + version || !data.bindings || !g?.index || !g.attributes._bind || !g.attributes._panel)
      throw Error('Incomplete Marauder field assembly ' + version)
    return new MarauderField(mesh, loader, onUpgraded, motion)
  }

  constructor(source, loader, onUpgraded, motion) {
    this.#source = source
    this.thorWalk = motion
    const {map, metalnessMap, roughnessMap, normalMap: nMap} = source.material
    this.#maps = {map, metalnessMap, roughnessMap, normalMap: nMap}
    upgradeHumanEnamelMaps(this.#maps, loader, onUpgraded)
  }

  // Work only on the cloned rig. Cache index and weight buffers separately for
  // each original layout, never replace the factory's shared source meshes.
  mount(root, environment, team, cloaked = false, fallen = false, unitId = 0, prime = false) {
    let body
    root.traverse(o => {
      if (o.isSkinnedMesh && o.skeleton.getBoneByName('BoneArmR') &&
        (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o
    })
    if (!body) throw Error(this.#source.name + ' needs a complete armature')
    const data = this.#source.userData.mechanism
    const rack = data ? new MissileRack(body.skeleton, data) : null
    if (rack) {
      body.bind(rack.rig, body.bindMatrix)
      body.userData.podProfile = true
    }
    const key = body.geometry
    if (!this.#bound.has(key)) {
      const split = !!body.skeleton.getBoneByName('tanks')
      this.#bound.set(key, bindKit(this.#source, body.skeleton, split))
    }
    const {ordinary, plated} = this.#bound.get(key)
    body.geometry = ordinary
    // The previous surface here may be a shared compiled SC2 material; only dispose unshared instances.
    for (const m of [body.material].flat()) {
      if (m && !m.userData?.sc2Shared) m.dispose()
    }
    body.customDepthMaterial?.dispose()
    body.customDepthMaterial = undefined
    let finish
    // A 02D/03 material owns private mirror uniforms. Reserve one unused
    // one per team during loading and transfer ownership on the first fall.
    // Its identity also keeps Remains' compiled graph valid.
    if (!rack && fallen && !environment && !cloaked && (prime || this.#fallPaint.has(team))) {
      let paint = this.#fallPaint.get(team)
      if (!paint) {
        const material = castEnamel(this.#maps, team, null, false)
        paint = {material, finish: attachMirrorPlate(material)}
        this.#fallPaint.set(team, paint)
      }
      body.material = paint.material
      finish = paint.finish
      if (!prime) {
        this.#fallPaint.delete(team)
        finish.bindWearer(unitId)
      }
    } else if (rack && !environment && !cloaked) {
      // 04A's moving lids are separate meshes. Only its paint graph is
      // invariant across a squad. Keep opacity and disposal per wearer.
      const key = team === 0 || team === 1 ? team : 2
      let template = this.#enamel.get(key)
      if (!template) {
        template = castEnamel(this.#maps, key, null, false)
        template.name = 'Marauder 04A • enamel'
        this.#enamel.set(key, template)
      }
      body.material = safeCloneMaterial(template)
      body.material.bwParams = template.bwParams.clone()
      setTslMeta(body.material, {templateSource: template})
    } else {
      body.material = castEnamel(this.#maps, team, environment, cloaked)
      if (rack) body.material.name = 'Marauder 04A • enamel'
    }
    body.castShadow = !cloaked
    body.receiveShadow = true
    body.renderOrder = cloaked ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
    body.frustumCulled = false
    const mirror = armourControl(body, ordinary, plated, rack, unitId, finish)
    const sockets = {}
    if (!fallen) for (const {side, joint, tip} of this.#source.userData.ports)
      sockets[side] = attachMuzzle(body.skeleton, joint, ...tip)
    return {body, sockets, mirror, rack}
  }

  dispose() {
    for (const material of this.#enamel.values()) material.dispose()
    this.#enamel.clear()
    for (const paint of this.#fallPaint.values()) paint.material.dispose()
    this.#fallPaint.clear()
    for (const {ordinary, plated} of this.#bound.values()) {
      ordinary.dispose()
      plated?.dispose()
    }
    this.#bound.clear()
    this.#source.geometry.dispose()
    this.#source.material.dispose()
    for (const t of new Set(Object.values(this.#maps))) t?.dispose()
  }
}
