import * as T from 'three'
import {
  Fn,
  abs,
  cameraViewMatrix,
  clamp,
  diffuseColor,
  dot,
  float,
  mix,
  modelWorldMatrix,
  normalView,
  normalWorld,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  select,
  smoothstep,
  textureSize,
  transformNormalByViewMatrix,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {terrainLab} from '../../../domain/shared.ts'
import {wetDeck} from './wet-film.mjs'
import {NightShift} from './night-shift/site.mjs'
import {createWindTsl, createWindUniforms} from './weather/wind-shader.mjs'
import {AmbientLayer} from './decoration-motion.mjs'
import {buildIndustrialAssembly, industrialSets} from './industrial-assemblies.mjs'
import {addAnchoringRoots, blendLabEnds, tintCliffPart} from './rooted-cliff.mjs'
import {
  STAGE_LIGHT_UNIFORMS,
  asTextureNode,
  asUniformNode,
  consumeEnvBaseColor,
  ensureEnvNodeMaterial,
  getEnvBaseMetalness,
  getEnvBaseOutput,
  getEnvBaseRoughness,
  getEnvMeta,
  safeCloneEnvMaterial,
} from './tsl-material.mjs'

const optional = new Set(['C_Rootlets', 'C_Anchors', 'D1_Ferns', 'D2_Understory', 'D3_Scree', 'D4_Creepers',
  'D52_Crown', 'E03_Sprays', 'E03_Stones', 'Fasteners', 'Gravel', 'Fittings', 'Jib'])
const leaves = new Set(['D1_Ferns', 'D2_Understory', 'D4_Creepers', 'D52_Crown', 'E03_Sprays'])
const pieces = {
  tree: ['A_Slate', 'B_Buttress', 'D52_UpperBoughs', 'D52_Crown'],
  wings: ['E03_East', 'E03_West'],
  road: ['Road', 'Apron', 'Wind', 'Foundry', 'Shaft'],
}
const upperBoughs = [93, 188]
function windRange(node) {
  if (/^D0[1-7]-/.test(node.name)) return [0, 65]
  if (/^D52-01_(bark|leaf)$/.test(node.name)) return [64, 113]
  if (node.name === 'D52_Crown' || node.name === 'D52_UpperBoughs') return upperBoughs
  return null
}

// Both passes bend from the same branch height and receive the stage's
// local blast springs. The roots and rock interfaces stay anchored.
function sway(material, wind, [lo, hi]) {
  const mat = ensureEnvNodeMaterial(material)
  const {envBase, envSpring} = createWindTsl(wind)
  const uWind = wind.envWind
  const basePos = mat.positionNode ? vec3(mat.positionNode) : positionLocal
  mat.positionNode = Fn(() => {
    const treePoint = modelWorldMatrix.mul(vec4(positionGeometry, 1.0)).xyz
    const leverage = smoothstep(float(lo), float(hi), positionGeometry.y)
    const drift = uWind.xy.mul(envBase(treePoint.xz)).add(envSpring(treePoint.xz, float(0.55)).mul(4.0))
    const offset = drift.mul(leverage.mul(1.42))
    return basePos.add(vec3(offset.x, 0.0, offset.y))
  })()
  return mat
}

function coat(material, uniforms) {
  const mat = wetDeck(material, uniforms)
  const meta = getEnvMeta(mat)
  const wetCoat = meta.wetDeckCoat ?? float(0.0)
  const wetNoise = meta.wetNoise
  const uCoastalSnow = asUniformNode(uniforms.coastalSnow)
  const uStormTracks = asTextureNode(uniforms.stormTracks)
  const uSnowArea = asUniformNode(uniforms.stormSnowArea)

  const evalSnow = () => {
    const wp = positionWorld
    const uvTrack = wp.xz.sub(uSnowArea.xy).div(uSnowArea.zw)
    const inArea = abs(wp.y).lessThan(7.0)
      .and(uvTrack.x.greaterThanEqual(0.0)).and(uvTrack.x.lessThan(1.0))
      .and(uvTrack.y.greaterThanEqual(0.0)).and(uvTrack.y.lessThan(1.0))
    const texelHalf = vec2(0.5).div(vec2(textureSize(uStormTracks)))
    const treadSample = uStormTracks.sample(clamp(uvTrack.add(texelHalf), vec2(0.0), vec2(1.0))).level(0).r
    const tread = select(inArea, treadSample, float(0.0))
    const top = normalWorld.y
    const patch = wetNoise ? wetNoise(wp.xz.mul(0.061)) : float(0.5)
    return uCoastalSnow
      .mul(smoothstep(0.33, 0.92, top))
      .mul(smoothstep(-8.0, -0.8, wp.y))
      .mul(float(0.44).add(patch.mul(0.53)))
      .mul(float(1.0).sub(tread.mul(0.86)))
  }

  const baseColor = consumeEnvBaseColor(mat)
  const baseMetal = getEnvBaseMetalness(mat)
  const baseRough = getEnvBaseRoughness(mat)

  mat.colorNode = Fn(() => {
    const snow = evalSnow()
    let rgb = baseColor.rgb.mul(float(1.0).sub(wetCoat.mul(0.19)))
    rgb = mix(rgb, vec3(0.71, 0.80, 0.88), snow)
    return vec4(rgb, baseColor.a)
  })()

  mat.metalnessNode = Fn(() => baseMetal.mul(evalSnow().oneMinus()))()
  mat.roughnessNode = Fn(() => mix(baseRough, float(0.86), evalSnow()))()
  return mat
}

export function releaseTerrainPieces(root) {
  const resources = new Set(), images = new Set()
  root.traverse(node => {
    if (!node.isMesh) return
    resources.add(node.geometry)
    if (node.customDepthMaterial) resources.add(node.customDepthMaterial)
    for (const material of [node.material].flat()) {
      resources.add(material)
      for (const tex of Object.values(material)) if (tex?.isTexture) {
        resources.add(tex)
        images.add(tex.image)
      }
    }
  })
  root.removeFromParent()
  for (const resource of resources) resource.dispose()
  for (const image of images) image?.close?.()
  root.clear()
}

export async function loadTerrainPiece(loader, id) {
  const bytes = await loader.loadBinary('presentation/maps/packs/terrain-lab-' + id + '.js')
  const buffer = bytes.byteOffset || bytes.byteLength !== bytes.buffer.byteLength ? bytes.slice().buffer : bytes.buffer
  const {scene} = await new GLTFLoader().parseAsync(buffer, '')
  for (const name of pieces[id]) if (!scene.getObjectByName(name)) {
    releaseTerrainPieces(scene)
    throw Error('地貌资源缺少部件 ' + name)
  }
  if (id !== 'road') scene.traverse(node => {if (node.isMesh) tintCliffPart(node)})
  if (id === 'tree') addAnchoringRoots(scene)
  if (id === 'road') for (let slot = 0; slot < 3; slot++) {
    const exhaust = new T.Object3D()
    exhaust.name = 'FoundryVent' + slot
    exhaust.position.set(-136, 44.6, 1 - 30 * slot)
    exhaust.userData.ambient = {kind: 'vent', axis: [0, 1, 0], amount: 0.72, slot}
    scene.getObjectByName('Foundry').add(exhaust)
  }
  return scene
}

function foliageTranslucency(material) {
  const mat = ensureEnvNodeMaterial(material)
  const prevOut = getEnvBaseOutput(mat)
  mat.outputNode = Fn(() => {
    const base = prevOut
    const leafV = positionViewDirection
    const leafL = transformNormalByViewMatrix(STAGE_LIGHT_UNIFORMS.sunDir, cameraViewMatrix)
    const back = pow(clamp(dot(leafV, leafL.negate()), 0.0, 1.0), 2.2)
    const wrap = clamp(dot(normalView, leafL).add(0.55).div(1.55), 0.0, 1.0)
    const sss = wrap.mul(0.14).add(back.mul(0.26)).mul(smoothstep(0.08, 0.55, diffuseColor.g))
    const sunCol = STAGE_LIGHT_UNIFORMS.sunColor.mul(STAGE_LIGHT_UNIFORMS.sunIntensity)
    return vec4(base.rgb.add(diffuseColor.rgb.mul(vec3(1.08, 1.22, 0.56)).mul(sunCol).mul(sss.mul(0.42))), base.a)
  })()
  return mat
}

export function finishTerrainPiece(root, uniforms, wind) {
  const coated = new Map(), growing = new Map()
  root.traverse(node => {
    if (!node.isMesh) return
    node.castShadow = node.receiveShadow = true
    const range = windRange(node)
    const isFoliage = Boolean(leaves.has(node.name) || /leaf|Crown/i.test(node.name) || (range && !/bark/i.test(node.name)))
    if (range && range !== upperBoughs) {
      if (!growing.has(node.material)) growing.set(node.material, safeCloneEnvMaterial(node.material))
      node.material = growing.get(node.material)
    }
    const processMat = orig => {
      if (coated.has(orig)) return coated.get(orig)
      if (!orig || (!orig.isMeshStandardMaterial && !orig.isMeshStandardNodeMaterial)) return orig
      let mat = ensureEnvNodeMaterial(orig)
      mat.envMapIntensity = isFoliage ? 0.32 : 0.82
      mat = coat(mat, uniforms)
      if (isFoliage) mat = foliageTranslucency(mat)
      if (range && wind) mat = sway(mat, wind, range)
      coated.set(orig, mat)
      coated.set(mat, mat)
      return mat
    }
    node.material = Array.isArray(node.material) ? node.material.map(processMat) : processMat(node.material)
  })
}

// The isolated catalog doesn't run the battlefield weather pass. Give its
// foliage a single breeze, never mutating the shared model bank.
export function previewDecoration(sample) {
  const layer = new AmbientLayer(sample, null, true)
  const foliage = [], air = createWindUniforms()
  sample.traverse(node => {
    const range = windRange(node)
    if (!node.isMesh || !range) return
    const source = node.material
    node.material = sway(safeCloneEnvMaterial(source), air, range)
    foliage.push({node, source})
  })
  if (!foliage.length) return layer
  return {
    active: true, hasParticles: layer.hasParticles, hasSpores: layer.hasSpores,
    update(time) {
      const t = time % 5.8
      air.envTime.value = t
      air.envWind.value.z = 1.48 * Math.sin(Math.min(1, t / 3) * Math.PI) ** 2
      const moving = layer.update(time)
      return moving || t <= 3.08
    },
    reset() {air.envWind.value.z = 0; layer.reset()},
    dispose() {
      layer.dispose()
      for (const {node, source} of foliage) {node.material.dispose(); node.material = source}
    },
  }
}

export class TerrainLab {
  root = new T.Group()
  annex = new T.Group()
  assemblies = new Map()
  settings = {labDecor: true, labLight: 'day', labAssembly: 'foundry'}
  details = []
  static async load(loader, assets) {
    const lab = new TerrainLab()
    lab.assets = assets
    const tasks = Object.keys(pieces).map(async id => {
      const scene = await loadTerrainPiece(loader, id)
      lab.root.add(scene)
      if (id === 'wings') blendLabEnds(scene)
      const site = id === 'road' ? terrainLab.road : terrainLab.tree
      scene.name = 'lab.' + id
      scene.position.set(site.x, id === 'road' ? 0.08 : 0, site.y)
      scene.rotation.y = -(site.angle ?? 0)
      scene.scale.setScalar(site.scale)
    })
    tasks.push(Promise.all([assets.surfaces(), assets.models('nature'), assets.models('structures'), assets.models('edges')]))
    const result = await Promise.allSettled(tasks)
    const failure = result.find(r => r.status === 'rejected')
    try {
      if (failure) throw failure.reason
      const road = lab.root.getObjectByName('lab.road')
      road.updateMatrix()
      const p = new T.Vector3(-115, 20, -21).applyMatrix4(road.matrix)
      lab.factoryFocus = {x: p.x, y: p.z - p.y / Math.tan(0.7), depth: 580}
      lab.locations = new Map([['D52-02', [{...terrainLab.tree.focus, depth: 615}]]])
      lab.foundry = road.getObjectByName('Foundry')
      lab.fittings = road.getObjectByName('Fittings')
      for (const key of Object.keys(industrialSets)) {
        const group = buildIndustrialAssembly(key, assets)
        lab.annex.add(group)
        const locations = new Map(lab.locations), structural = new Map(lab.locations)
        lab.assemblies.set(key, {group, locations, structural})
        for (const part of group.children) {
          part.applyMatrix4(road.matrix)
          const {id} = part.userData
          if (!id) continue
          const center = new T.Box3().setFromObject(part).getCenter(new T.Vector3())
          const point = {x: center.x, y: center.z - center.y / Math.tan(0.7), depth: 355}
          if (!locations.has(id)) locations.set(id, [])
          locations.get(id).push(point)
          if (/^D(19|31|36|37|38|39|41|44|45|49)-/.test(id)) lab.details.push(part)
          else structural.set(id, locations.get(id))
        }
        group.visible = false
      }
    } catch (error) {
      lab.dispose()
      throw Error('地貌资源加载失败，保留当前对局。' + (error?.message ?? error))
    }
    return lab
  }
  attach(storm) {
    this.root.name = 'environment.lab.pieces'
    this.surface = storm.uniforms
    this.weather = storm.weather
    this.surface.deckSkyGain = uniform(1)
    finishTerrainPiece(this.root, storm.uniforms, storm.props.uniforms)
    this.root.traverse(node => {if (optional.has(node.name)) this.details.push(node)})
    this.ambient = new AmbientLayer(this.root, storm.props.wind)
    finishTerrainPiece(this.annex, storm.uniforms, storm.props.uniforms)
    for (const kit of this.assemblies.values()) kit.ambient = new AmbientLayer(kit.group, storm.props.wind)
    this.root.add(this.annex)
    storm.root.add(this.root)
  }
  configure(patch) {
    if (patch.labDecor !== undefined) this.settings.labDecor = !!patch.labDecor
    if (['day', 'cloud', 'dusk', 'night'].includes(patch.labLight)) this.settings.labLight = patch.labLight
    const key = patch.labLight === 'night' ? 'foundry' : patch.labAssembly
    if (key !== this.settings.labAssembly && (key === 'foundry' || this.assemblies.has(key))) {
      this.activeMotion()?.reset()
      this.settings.labAssembly = key
      if (key !== 'foundry' && this.settings.labLight === 'night') this.settings.labLight = 'day'
    }
  }
  activeMotion() {
    return this.assemblies.get(this.settings.labAssembly)?.ambient ?? this.ambient
  }
  catalogLocations() {
    const kit = this.assemblies.get(this.settings.labAssembly)
    return kit ? (this.settings.labDecor ? kit.locations : kit.structural) : this.locations
  }
  show(vegetation) {
    for (const node of this.details) node.visible = this.settings.labDecor && (!leaves.has(node.name) || vegetation)
    const {labAssembly, labDecor} = this.settings
    this.foundry.visible = labAssembly === 'foundry'
    if (this.fittings) this.fittings.visible = this.foundry.visible && labDecor
    for (const [key, {group}] of this.assemblies) group.visible = key === labAssembly
    const night = this.settings.labLight === 'night'
    this.surface.deckSkyGain.value = night ? .16 : 1
    if (night) this.shift ??= new NightShift(this.root.getObjectByName('lab.road'), this.surface, this.weather)
    this.shift?.show(night, labDecor, vegetation)
  }
  update(time, flash, shadows, poses) {
    if (this.shift?.root.visible) this.shift.update(time, flash, shadows, poses)
    if (this.settings.labDecor) this.activeMotion().update(time)
    else this.activeMotion().reset()
  }
  dispose() {
    this.shift?.dispose()
    this.ambient?.dispose()
    this.annex.removeFromParent()
    for (const {group, ambient} of this.assemblies.values()) {
      ambient?.dispose()
      group.userData.dispose()
    }
    this.assemblies.clear()
    this.annex.clear()
    this.assets?.dispose()
    releaseTerrainPieces(this.root)
    this.details.length = 0
  }
}
