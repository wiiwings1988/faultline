import * as T from 'three'
import {
  Fn,
  abs,
  cameraViewMatrix,
  clamp,
  diffuseColor,
  dot,
  float,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalize,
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
  transformNormalByInverseViewMatrix,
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

function coat(material, uniforms, foliage) {
  // Each GLB primitive already carries its own ORM and normal maps. The
  // gunmetal batch includes rubber, paint, rust and polished hardware.
  const name = material.name
  const metal = name === 'Gunmetal & enamel' || name === 'Nature_iron'
  const bone = name === 'Nature_ivory'
  const leaf = /^Nature_(leaf|stem)$/.test(name) || (foliage && !name.startsWith('Nature_'))
  const stone = name === 'Votive sandstone & canvas' || /^Nature_(rock|reef|shale|cinder|soil|bark)$/.test(name)
  if (metal || bone || leaf || stone) {
    const finish = {metal, bone, leaf}
    return wetDeck(material, uniforms, (mat, film) => coatSurface(mat, uniforms, film, finish))
  }
  const mat = wetDeck(material, uniforms)
  return coatSurface(mat, uniforms, getEnvMeta(mat))
}

function coatSurface(mat, uniforms, film, finish) {
  const {wetNoise} = film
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
  const snow = evalSnow()
  let wetCoat = film.wetDeckCoat ?? float(0)
  let rough = film.baseRough ?? getEnvBaseRoughness(mat)
  if (finish) {
    const {metal, bone, leaf} = finish
    const {wet, shadowMask, prevOut} = film
    const n = normalWorld
    // Slant the old two coverage samples up the face of the prop. A
    // vertical panel sheds water faster than its rolled shoulder.
    const p = positionWorld.xz.add(positionWorld.y.mul(vec2(0.17, -0.29)))
    const bead = wetNoise(p.mul(.27))
    const patch = smoothstep(.28, .76, wetNoise(p.mul(.052)).add(bead.mul(.17)))
    const sky = smoothstep(-.34, .78, n.y)
    const coverage = wet.mul(float(1.46).sub(wet.mul(.46)))
      .mul(patch.mul(.62).add(.38)).mul(sky.mul(.62).add(.38))
    wetCoat = coverage.mul(bone ? .61 : leaf ? .76 : 1)
    // Preserve the contrast between the ribs, paint and oxide rather
    // than moving the entire batch to the same mirror finish.
    // The same ORM sheet has nearly black seals at the bottom end,
    // weathered enamel and oxide in the middle, and copper/steel above.
    const shell = metal ? smoothstep(.066, .173, baseMetal) : float(0)
    const polish = metal ? smoothstep(.22, .68, baseMetal) : float(0)
    const grain = rough
    const clean = grain.mul(float(1).sub(polish.mul(.14)))
    const damp = grain.mul(bone ? .66 : leaf ? .36 : metal ? .30 : .41)
      .add(metal ? .18 : .14).sub(shell.mul(.077)).sub(polish.mul(.042))
    rough = mix(clean, min(damp, clean), coverage)
    const {sunDir, sunColor, sunIntensity, rimDir, rimColor, rimIntensity} = STAGE_LIGHT_UNIFORMS
    const skyGain = uniforms.deckSkyGain ?? float(1)
    mat.outputNode = Fn(() => {
      const base = prevOut
      const eye = transformNormalByInverseViewMatrix(vec3(0, 0, 1), cameraViewMatrix)
      const nv = clamp(dot(n, eye), 0, 1)
      const grazing = nv.oneMinus().pow(3)
      // Broken highlights follow the actual normal-mapped bevels and the
      // battlefield key/rim directions. Preserve shadowed recesses.
      const key = smoothstep(.926, .997, dot(n, normalize(eye.add(sunDir))))
      const rim = smoothstep(.929, .996, dot(n, normalize(eye.add(rimDir))))
      const glint = sunColor.mul(sunIntensity).mul(key.mul(key)).mul(shadowMask).mul(.49)
        .add(rimColor.mul(rimIntensity).mul(rim.mul(rim)).mul(.86))
      const reflectivity = metal ? polish.mul(.44).add(shell.mul(.61)).add(.085)
        : float(bone ? .095 : leaf ? .40 : .23)
      const clear = metal ? polish.mul(.10).add(.026) : float(leaf ? .014 : .005)
      const highlight = glint.mul(clear.add(coverage.mul(.17))).mul(reflectivity)
      // Height of the reflected ray above the horizon. Catch the narrow
      // band of sky on a sloped edge, without washing out flat panels.
      const rayY = nv.mul(n.y).mul(2).sub(eye.y)
      const band = smoothstep(-.18,.19,rayY).mul(smoothstep(.22,.62,rayY).oneMinus())
      const sheen = band.mul(.117).add(grazing.mul(.135)).add(sky.mul(.031))
        .mul(coverage).mul(bead.mul(.54).add(.72)).mul(reflectivity)
        .mul(shadowMask.mul(.64).add(.36))
      let light = highlight.add(vec3(.52,.74,.97).mul(sheen))
      if (metal) {
        // A narrow sky opening in the water film, broken by the same
        // droplet field as the roughness. Restrict it to the sky-facing
        // facet of rolled pipe and slanted panels, away from dark seals.
        const ray = n.mul(nv.mul(2)).sub(eye)
        const opening = normalize(vec3(sunDir.x.mul(.43),.65,-.74))
        const glimmer = smoothstep(.974,.999,dot(ray,opening))
        const beads = smoothstep(.32,.79,bead)
        const catchSky = glimmer.mul(coverage).mul(beads.mul(.15).add(.029))
          .mul(shadowMask.mul(.68).add(.32))
        // Chamfers catch light from the key and the cooler opposite
        // rim even where the broad face of the cabinet is in shadow.
        const facet = smoothstep(.14,.53,n.y).mul(smoothstep(.78,.96,n.y).oneMinus())
        const cut = facet.mul(coverage.mul(.137).add(.036)).mul(polish.mul(.68).add(.32))
        const keySide = max(0,dot(n,sunDir)).mul(sunIntensity).mul(shadowMask).mul(.53)
        const rimSide = max(0,dot(n,rimDir)).mul(rimIntensity)
        const bevel = sunColor.mul(keySide).add(rimColor.mul(rimSide)).mul(cut)
        light = light.add(bevel.add(vec3(.55,.78,.98).mul(catchSky)).mul(shell))
      }
      const exposed = smoothstep(.002,metal ? .026 : .043,max(base.r,max(base.g,base.b)))
      return vec4(base.rgb.add(light.mul(exposed).mul(snow.oneMinus()).mul(skyGain)), base.a)
    })()
  }

  mat.colorNode = Fn(() => {
    let rgb = baseColor.rgb.mul(float(1.0).sub(wetCoat.mul(0.19)))
    rgb = mix(rgb, vec3(0.71, 0.80, 0.88), snow)
    return vec4(rgb, baseColor.a)
  })()

  mat.metalnessNode = Fn(() => baseMetal.mul(snow.oneMinus()))()
  mat.roughnessNode = Fn(() => mix(rough, float(0.86), snow))()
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
  const leaf = mat.name === 'Nature_leaf'
  mat.outputNode = Fn(() => {
    const base = prevOut
    const leafV = positionViewDirection
    const leafL = transformNormalByViewMatrix(STAGE_LIGHT_UNIFORMS.sunDir, cameraViewMatrix)
    const back = pow(clamp(dot(leafV, leafL.negate()), 0.0, 1.0), 2.2)
    const wrap = clamp(dot(normalView, leafL).add(0.55).div(1.55), 0.0, 1.0)
    const tissue = leaf ? smoothstep(.016,.24,diffuseColor.g) : smoothstep(.08,.55,diffuseColor.g)
    const sss = wrap.mul(0.14).add(back.mul(0.26)).mul(tissue)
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
      mat = coat(mat, uniforms, isFoliage)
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
