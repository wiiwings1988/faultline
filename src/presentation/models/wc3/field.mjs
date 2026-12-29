// PLACEHOLDER_WC3. All rigs share the main stage clock, camera, shadows and lighting.
import * as T from 'three'
import {attackPoint, attackWeapon, CastPose, clipRate, fieldAction, poseRemaining, selectWc3Clip, selectWc3HitClip, isChannelLoop, swingPoseTime} from './animation.mjs'
import {EntangledMine, WispLight} from './channel.mjs'
import {ConstructionSection} from './construction.mjs'
import {OrcConstructionAssets, OrcConstructionRig, isOrcBuildingSpec} from './orc-construction.mjs'
import {fieldModelScale} from './scale.mjs'
import {MovingCast} from './moving-cast.mjs'
import {applyCastGesture,Wc3PoseOffsets} from './pose-offsets.mjs'
import {Wc3Sockets} from './sockets.mjs'
import {LossWarmup} from './loss-warmup.mjs'
import {compactBodyPalettes} from './compact-palette.mjs'
import {createWc3ClipMixer} from './clip-playback.mjs'
import {WcCrowdBatches} from './crowd-batches.mjs'
import {attachWc3BodyBatch,canonicalWc3MaterialKey} from './field-batching.mjs'
import {GlaiveTrail,hasGlaiveRig} from './glaive-trail.mjs'
import {createWeaponTrail} from './weapon-trails.mjs'
import {LightSockets} from '../sc2/light-sockets.mjs'
import {applyContact, newContact, Wc3Loss} from './casualty.mjs'
import {loadWc3Rig, disposeRig} from './load.mjs'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {Fn, atan, diffuseColor, dot, max, materialReference, mix, positionGeometry, sin, smoothstep, texture, uniform, vec3, vec4} from 'three/tsl'
import {WC3_UNIT_SPECS, isWc3Kind, isWispBuilding} from '../../../units/wc3-catalog.ts'
import {wc3ModelPacks} from './assets.ts'
import {wc3UgcAssets} from '../../wc3-ugc/asset-pool.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {consumeBaseColor, ensureNodeMaterial, getBaseEmissive, setTslMeta} from '../tsl-node-material.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {normalizeSkinnedRigs, enablePaddedCulling} from '../sc2/index.mjs'

const colors = [new T.Color(0x266cff), new T.Color(0xe22c18), new T.Color(0xc6953c)]
const wispEntrySeconds = .85
const tmp = new T.Vector3()
// Team materials are shared across all live clones. Read the flash from
// the drawn object so a hit never brightens its entire squad.
const flash = uniform(new T.Vector3()).onObjectUpdate(({object},self)=>{
  if (object?.wcImpact) self.value.copy(object.wcImpact)
  else self.value.set(0,0,0)
})

export function fieldKind(entity) {
  if (entity.resource?.appearance === 'goldMine') return 'wc3_ngol'
  if (entity.heroView?.polymorph) return entity.heroView.polymorph
  return isWc3Kind(entity.kind) ? entity.kind : undefined
}

// Only share the graph for stock, opaque/cutout GLBs with default UVs.
// The ORM texture remains a material reference, never the first model's map.
// Each team has its own constant dye. Impact flashes stay object uniforms.
const stockEmission = new Map()
function materialFor(source, team, building, stock = false) {
  const mat = ensureNodeMaterial(source)
  const orm = mat.metalnessMap
  const share = stock && source.type==='MeshStandardMaterial' && mat.map && orm &&
    !mat.colorNode && !mat.emissiveNode && !mat.positionNode && !mat.transparent &&
    !orm.channel && !orm.rotation && !orm.offset.x && !orm.offset.y &&
    orm.repeat.x===1 && orm.repeat.y===1 && orm.matrixAutoUpdate
  const key = share
    ? ['wc3-field',team,mat.side,+!!mat.vertexColors,+!!mat.emissiveMap,+!!mat.normalMap,+!!mat.alphaMap,
       +!!mat.roughnessMap,+!!mat.aoMap,mat.alphaTest].join(':') : ''
  if (orm && mat.map) {
    const base = consumeBaseColor(mat)
    const dye = uniform(colors[team] ?? colors[2])
    const tint = share ? materialReference('metalnessMap','texture') : texture(orm)
    setTslMeta(mat, {teamMaskNode: tint.a})
    mat.colorNode = Fn((_, builder) => {
      if (builder.material?.isShadowPassMaterial) return vec4(1, 1, 1, base.a)
      const light = max(.14, dot(base.rgb, vec3(.32, .52, .16)).mul(1.72))
      return vec4(mix(base.rgb, dye.mul(light), tint.a), base.a)
    })()
  }
  if (mat.transparent) mat.depthWrite = false
  if (mat.aoMap) mat.aoMapIntensity = .76
  const weather = attachBattleWeatherCoat(mat, {structure:building,archetypeKey:key})
  if(key && stockEmission.has(key)){
    weather.emissiveNode=stockEmission.get(key)
    return weather
  }
  if (weather.emissive) {
    // Let wood grain, armor and team paint show through even on a direct hit.
    // The small floor keeps contact readable on black fabrics at night.
    const response = diffuseColor.rgb.mul(.7).add(.12).mul(building ? .55 : 1)
    weather.emissiveNode = getBaseEmissive(weather).add(flash.mul(response))
    if(key)stockEmission.set(key,weather.emissiveNode)
  }
  return weather
}

export class Wc3ModelFactory {
  rigs = new Map()
  jobs = new Map()
  materials = new Map()
  splats = new Map()
  siteMaterials = new Map()
  siteProbes = new Map()
  placementPool = new Map()
  warmSites = new Set()
  siteLayouts = new Map()
  bounds = new Map()
  liveBodies = new Set()
  orcTransients = new Set()
  recentOrcUpgrades = new Map()
  lossWarmup = new LossWarmup()
  get crowdBatches() {
    if (this.liveBodies.size < 2) return null
    return this.packets ??= new WcCrowdBatches()
  }

  prepareLosses(holder) {
    return this.lossWarmup.stage(this.liveBodies,holder)
  }
  orcAssets = null
  lastClock = -1
  disposed = false
  revision = 0

  constructor(loader, options = {}) {
    this.loader = loader
    this.onBladeSweep = options.onBladeSweep ?? options.glaive ?? null
  }

  setBladeSweep(callback) {
    this.onBladeSweep = callback ?? null
    return this
  }

  load(kind, ugcModelPath) {
    if (ugcModelPath && wc3UgcAssets.hasModel(ugcModelPath)) {
      const ugcRig = wc3UgcAssets.resolveMdxRig(ugcModelPath)
      if (ugcRig) return Promise.resolve(ugcRig)
    }
    const key = wc3ModelPacks[kind]
    if (this.rigs.has(key)) return Promise.resolve(this.rigs.get(key))
    if (this.jobs.has(key)) return this.jobs.get(key)
    const job = loadWc3Rig(this.loader, kind).then(gltf => {
      if (this.disposed) {
        disposeRig(gltf)
        return null
      }
      this.rigs.set(key, gltf)
      this.revision++
      return gltf
    }).finally(() => this.jobs.delete(key))
    this.jobs.set(key, job)
    return job
  }

  awaitLivePendingLoads() {
    return Promise.all(this.jobs.values())
  }

  material(source, team, building, phase = '', stock=false) {
    const id=stock ? canonicalWc3MaterialKey(source) : source.uuid
    const key = id + ':' + team + ':' + phase + ':' + Number(building)
    if (!this.materials.has(key)) {
      const mat = materialFor(source, team, building,stock && !phase)
      if (phase) {
        mat.transparent = true
        mat.depthWrite = false
        mat.opacity = phase === 'ethereal' ? .68 : .4
        if (phase === 'ethereal') mat.emissive?.setHex(0x326575)
        mat.alphaTest = Math.min(mat.alphaTest,.19)
        if (phase === 'vortex') {
          // The original volume survives conversion without its emitter
          // or animated UVs. Taper the foot and shear the upper wind bands.
          const p = positionGeometry
          const angle = atan(p.x,p.z)
          const spiral = sin(angle.mul(3).add(p.y.mul(.41)).add(sin(p.y.mul(.16))))
          const crest = smoothstep(-.25,1,spiral)
          const width = smoothstep(3,117,p.y).mul(2.05).add(.29)
          const lean = sin(p.y.mul(.06)).mul(p.y).mul(.09)
          mat.positionNode = vec3(p.x.mul(width).add(lean),p.y,p.z.mul(width))
          mat.colorNode = mix(vec3(.19,.32,.48),vec3(.78,.92,1),crest)
          mat.opacityNode = crest.mul(.54).add(.15).mul(smoothstep(106,128,p.y).oneMinus())
          mat.side = T.DoubleSide
          mat.alphaTest = 0
        }
      }
      this.materials.set(key,mat)
    }
    return this.materials.get(key)
  }

  create(kind, team, entity) {
    return new Wc3Body(this, kind, team, entity)
  }

  getOrcAssets() {
    return this.orcAssets ??= new OrcConstructionAssets()
  }

  tickOrcTransients(time, wind = null) {
    if (this.lastClock >= 0 && time < this.lastClock - .05) {
      this.clearOrcTransients()
      this.recentOrcUpgrades.clear()
    }
    this.lastClock = time
    for (const item of this.orcTransients) {
      if (item.step(time, wind)) {
        item.dispose()
        this.orcTransients.delete(item)
      }
    }
    if (this.recentOrcUpgrades.size) {
      for (const [id, rec] of this.recentOrcUpgrades) {
        if (time - rec.time > 3) this.recentOrcUpgrades.delete(id)
      }
    }
  }

  clearOrcTransients() {
    for (const item of this.orcTransients) item.dispose()
    this.orcTransients.clear()
  }

  emitOrcCancel(target, time = Math.max(0, this.lastClock)) {
    const body = target?.cancelConstruction ? target : target?.body
    return Boolean(body?.cancelConstruction?.(time))
  }

  hasPlacementModel(kind) {
    return !!wc3ModelPacks[kind] && WC3_UNIT_SPECS[kind]?.building
  }

  createPlacementHologram(kind, onReady) {
    const cached = this.placementPool.get(kind)
    if (cached) {
      this.placementPool.delete(kind)
      return cached
    }
    const gltf = this.rigs.get(wc3ModelPacks[kind])
    if (!gltf) {
      if (!this.jobs.has(wc3ModelPacks[kind])) {
        this.load(kind).then(() => onReady?.()).catch(error => console.error('WC3 建筑预览加载失败',kind,error))
      }
      return null
    }
    const root = cloneRig(gltf.scene)
    const spec = WC3_UNIT_SPECS[kind]
    const modelScale = fieldModelScale(spec)
    normalizeSkinnedRigs(root)
    const mixer = new T.AnimationMixer(root)
    const clips = new Map(gltf.animations.map(c => [c.name.toLowerCase().replace(/\s+/g,' '),c]))
    const clip = selectWc3Clip(clips,spec,'stand',{})
    if (clip) mixer.clipAction(clip).play()
    mixer.update(.03)
    const materials = new Map()
    const skeletons = new Set()
    root.traverse(node => {
      if (!node.isMesh) return
      node.visible = node.scale.x > .001
      if (node.skeleton) skeletons.add(node.skeleton)
      if (!node.visible) return
      const source = node.material
      if (!materials.has(source)) {
        materials.set(source,new T.MeshBasicMaterial({map:source.map, color:0x3fffb6,
          alphaTest:source.alphaTest, transparent:true, depthWrite:false, opacity:.63, toneMapped:false}))
      }
      node.material = materials.get(source)
      node.renderOrder = RENDER_ORDER.HOLO_SHELL
      node.castShadow = node.receiveShadow = false
    })
    const factory = this
    return {
      root,
      update({invalid,scaleRatio=1,opacity}) {
        root.scale.setScalar(modelScale*scaleRatio)
        for (const mat of materials.values()) {
          mat.color.setHex(invalid ? 0xff4226 : 0x5affe2)
          mat.opacity = opacity ?? .67
        }
      },
      dispose() {
        root.removeFromParent()
        if (!factory.disposed && !factory.placementPool.has(kind)) {
          factory.placementPool.set(kind,this)
          return
        }
        mixer.stopAllAction()
        mixer.uncacheRoot(root)
        for (const mat of materials.values()) mat.dispose()
        for (const skeleton of skeletons) skeleton.dispose()
      },
    }
  }

  dispose() {
    this.disposed = true
    this.clearOrcTransients()
    this.recentOrcUpgrades.clear()
    this.liveBodies.clear()
    this.packets?.dispose()
    this.lossWarmup.dispose()
    for (const preview of this.placementPool.values()) preview.dispose()
    this.placementPool.clear()
    for (const group of this.siteMaterials.values()) {
      for (const material of group.values()) material.dispose()
    }
    this.siteMaterials.clear()
    this.siteProbes.clear()
    this.warmSites.clear()
    for (const layout of this.siteLayouts.values()) layout.dispose()
    this.siteLayouts.clear()
    this.orcAssets?.dispose()
    this.orcAssets = null
    for (const gltf of this.rigs.values()) disposeRig(gltf)
    for (const mat of this.materials.values()) mat.dispose()
    for (const splat of this.splats.values()) splat?.tex.dispose()
    this.rigs.clear()
    this.materials.clear()
    this.splats.clear()
    this.bounds.clear()
  }
}

// Project low ground-contact triangles of the actual posed standing geosets.
// Skinned HD structures carry root bone offsets, so sample posed space rather
// than raw bind attributes; Orc bases add scorched earth and trampled mud.
function baseSplat(rig, meshes, race = '') {
  if (typeof document === 'undefined') return null
  if (rig?.parent) rig.parent.updateWorldMatrix(true, false)
  rig?.updateMatrixWorld(true)
  const inverse = rig?.parent ? rig.parent.matrixWorld.clone().invert() : new T.Matrix4()
  const unscale = 1 / Math.max(.001, rig?.scale?.x ?? 1)
  const local = new T.Matrix4()
  const va = new T.Vector3(), vb = new T.Vector3(), vc = new T.Vector3()
  const triangles = [], fallback = []
  let radius = 1, fallbackRadius = 1
  for (const mesh of meshes) {
    if (!mesh.visible || !mesh.geometry.index || mesh.material.transparent) continue
    local.multiplyMatrices(inverse, mesh.matrixWorld)
    const idx = mesh.geometry.index.array
    for (let i = 0; i < idx.length; i += 3) {
      mesh.getVertexPosition(idx[i], va).applyMatrix4(local).multiplyScalar(unscale)
      mesh.getVertexPosition(idx[i + 1], vb).applyMatrix4(local).multiplyScalar(unscale)
      mesh.getVertexPosition(idx[i + 2], vc).applyMatrix4(local).multiplyScalar(unscale)
      const minY = Math.min(va.y, vb.y, vc.y)
      const maxY = Math.max(va.y, vb.y, vc.y)
      if (minY > 8) continue
      for (const v of [va, vb, vc]) {
        fallback.push(v.x, v.z)
        fallbackRadius = Math.max(fallbackRadius, Math.abs(v.x), Math.abs(v.z))
      }
      if (maxY < -14) continue
      for (const v of [va, vb, vc]) {
        triangles.push(v.x, v.z)
        radius = Math.max(radius, Math.abs(v.x), Math.abs(v.z))
      }
    }
  }
  const pts = triangles.length ? triangles : fallback
  const spanRadius = triangles.length ? radius : fallbackRadius
  if (!pts.length) return null
  const isOrc = race === 'wc_orc'
  const size = 256, width = spanRadius * (isOrc ? 2.74 : 2.6)
  const mask = document.createElement('canvas')
  mask.width = mask.height = size
  const g = mask.getContext('2d')
  g.translate(size / 2, size / 2)
  g.scale(size / width, size / width)
  for (let i = 0; i < pts.length; i += 6) {
    g.beginPath()
    g.moveTo(pts[i], pts[i + 1])
    g.lineTo(pts[i + 2], pts[i + 3])
    g.lineTo(pts[i + 4], pts[i + 5])
    g.fill()
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (isOrc) {
    // Three-pass Horde grounding: scorched earth feather, packed mud skirt,
    // and deep timber/stone wall contact occlusion, strictly zeroed at UV rim.
    const tintPass = (hex, blurPx, alpha, scale = 1) => {
      const layer = document.createElement('canvas')
      layer.width = layer.height = size
      const lg = layer.getContext('2d')
      lg.translate(size / 2, size / 2)
      lg.scale(scale, scale)
      lg.drawImage(mask, -size / 2, -size / 2)
      lg.globalCompositeOperation = 'source-in'
      lg.fillStyle = hex
      lg.fillRect(-size / 2, -size / 2, size, size)
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.filter = `blur(${blurPx}px)`
      ctx.drawImage(layer, 0, 0)
      ctx.restore()
    }
    tintPass('#4b2f1b', 14, .56, 1.08)
    tintPass('#28180e', 6, .74, 1.02)
    tintPass('#0a0705', 2.5, .88, .98)
    ctx.globalCompositeOperation = 'destination-in'
    const rim = ctx.createRadialGradient(size / 2, size / 2, size * .30, size / 2, size / 2, size * .485)
    rim.addColorStop(0, 'rgba(255,255,255,1)')
    rim.addColorStop(.82, 'rgba(255,255,255,.88)')
    rim.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = rim
    ctx.fillRect(0, 0, size, size)
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, size, 3)
    ctx.clearRect(0, size - 3, size, 3)
    ctx.clearRect(0, 0, 3, size)
    ctx.clearRect(size - 3, 0, 3, size)
  } else {
    ctx.globalAlpha = .55
    ctx.filter = 'blur(9px)'
    ctx.drawImage(mask, 0, 0)
    ctx.globalAlpha = .83
    ctx.filter = 'blur(3px)'
    ctx.drawImage(mask, 0, 0)
    ctx.clearRect(0, 0, size, 2)
    ctx.clearRect(0, size-2, size, 2)
    ctx.clearRect(0, 0, 2, size)
    ctx.clearRect(size-2, 0, 2, size)
  }
  const tex = new T.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  return {width, tex}
}

function contactMesh(spec, race = '') {
  const segs = race === 'wc_orc' ? 18 : 12
  const geometry = new T.PlaneGeometry(spec.width, spec.width, segs, segs).rotateX(-Math.PI / 2)
  const material = new T.MeshBasicMaterial({
    map:spec.tex, transparent:true, depthWrite:false, polygonOffset:true,
    polygonOffsetFactor:-1, polygonOffsetUnits:-2,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.renderOrder = RENDER_ORDER.GROUND_DECAL
  mesh.userData.skipRemains = true
  mesh.position.y = .32
  return mesh
}

function visibleBounds(root, meshes, fallback = true) {
  // Before mounting the clone, remove the actor's translation and heading.
  // Otherwise a unit first seen on high ground has a permanently shifted box.
  root.parent.updateWorldMatrix(true,false)
  root.updateMatrixWorld(true)
  const inverse = root.parent.matrixWorld.clone().invert()
  const local = new T.Matrix4()
  const bounds = new T.Box3()
  for (const mesh of meshes) {
    if (!mesh.visible || mesh.material.transparent) continue
    local.multiplyMatrices(inverse,mesh.matrixWorld)
    const count = mesh.geometry.attributes.position.count
    const stride = Math.max(1,Math.floor(count/1500))
    for (let i=0;i<count;i+=stride) bounds.expandByPoint(mesh.getVertexPosition(i,tmp).applyMatrix4(local))
  }
  if (bounds.isEmpty()) return fallback ? {minY:0,maxY:32,radius:12,halfX:12,halfZ:12} : null
  const size = bounds.getSize(tmp)
  return {minY:bounds.min.y,maxY:bounds.max.y,radius:Math.min(size.x,size.z)*.42,
    halfX:size.x*.5,halfZ:size.z*.5,centerX:(bounds.min.x+bounds.max.x)*.5,centerZ:(bounds.min.z+bounds.max.z)*.5}
}

class Wc3Body {
  root = new T.Group()
  flash = new T.Vector3()
  contactDecal = false
  clips = new Map()
  meshes = []
  sources = []
  fireUntil = -1
  attackCycle = 0
  casting = new CastPose()
  sockets = new Wc3Sockets()
  poseOffsets = new Wc3PoseOffsets()
  dead = false
  disposed = false
  lastTime = 0
  meleeSweep = null
  orcSite = null
  #weaponTrail = null
  #upgradeMeshSets = null
  #cancelEmitted = false

  get weaponTrail() {
    return this.#weaponTrail?.supportsCurrentForm(this) ? this.#weaponTrail : null
  }

  hasMeleeTrail(slot) {
    const activeSlot = slot ?? this.release?.slot ?? this.winding?.slot ?? this.entity?.attackSlot
    if (this.glaive) return activeSlot !== 2 && !this.entity?.heroView?.polymorph
    return Boolean(this.#weaponTrail?.supportsCurrentForm(this, activeSlot))
  }

  constructor(factory, kind, team, entity) {
    this.spec = WC3_UNIT_SPECS[kind]
    this.kind = kind
    this.entity = entity
    this.team = team
    this.factory = factory
    this.root.name = kind
    if (kind === 'wc3_ewsp') this.wisp = new WispLight(this.root, colors[team])
    if (kind === 'wc3_egol') this.mine = new EntangledMine(this.root)
    if (kind === 'wc3_uplg') return
    const customRig = !!entity?.ugcModel && wc3UgcAssets.hasModel(entity.ugcModel)
    this.batchEligible = !customRig && !this.spec.building && kind!=='wc3_Edem'
    this.isOrcSite = isOrcBuildingSpec(this.spec) && !customRig
    if (!customRig && this.spec.building && !this.spec.neutral) {
      if (!factory.siteProbes.has(kind)) factory.siteProbes.set(kind,new Map())
      this.birthProbes = factory.siteProbes.get(kind)
      this.siteMaterials = factory.siteMaterials
    }
    this.prevStarted = entity?.started
    this.prevBuild = entity?.build ?? 1
    this.prevMorphTarget = entity?.morphTarget ?? ''
    this.prevMorphProgress = entity?.morphProgress ?? 0
    if (this.isOrcSite && entity?.started !== false && this.prevBuild < .12 && !entity?.morphTarget) {
      this.pendingOrcEntry = true
    }
    if (this.isOrcSite && this.prevBuild >= 1 && entity?.id != null) {
      const recent = factory.recentOrcUpgrades.get(entity.id)
      if (recent && recent.toKind === kind) {
        factory.recentOrcUpgrades.delete(entity.id)
        this.pendingOrcUpgradeFinish = true
      }
    }
    factory.liveBodies.add(this)
    const rigBoundKey = customRig ? 'ugc:' + kind + ':' + entity.ugcModel : kind
    const modelScale = fieldModelScale(this.spec, customRig)
    this.ready = factory.load(kind, entity?.ugcModel).then(gltf => {
      if (!gltf || this.disposed) return
      // Replace the early survey pegs with the final measured footprint.
      if(this.orcSite && !this.rig)this.#clearOrcSite()
      this.rig = cloneRig(gltf.scene)
      this.rig.scale.setScalar(modelScale)
      this.rig.position.y = this.spec.hoverHeight
      normalizeSkinnedRigs(this.rig)
      const bindPart = node => {
        this.sockets.bind(node)
        if (!node.isMesh) return
        const mat = factory.material(node.material, team, this.spec.building,'',this.batchEligible)
        this.meshes.push(node)
        this.sources.push(node.material)
        if (node.skeleton && this.skeleton && node.skeleton.bones[0] === this.skeleton.bones[0]) {
          node.skeleton = this.skeleton
        } else if (node.skeleton) this.skeleton = node.skeleton
        node.material = mat
        node.wcImpact = this.flash
        node.castShadow = !mat.transparent
        node.receiveShadow = true
        node.renderOrder = mat.transparent ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
        enablePaddedCulling(node)
      }
      if (this.spec.building && !this.spec.neutral && !customRig) {
        this.lightSockets = new LightSockets(gltf, this.rig, bindPart)
      } else {
        this.rig.traverse(bindPart)
      }
      this.root.add(this.rig)
      this.mixer = this.batchEligible ? createWc3ClipMixer(this.rig,gltf) : new T.AnimationMixer(this.rig)
      for (const clip of gltf.animations) this.clips.set(clip.name.toLowerCase().replace(/\s+/g, ' '), clip)
      // Ground contacts and mouse bounds must come from the finished form,
      // including buildings whose birth pose has all final geosets hidden.
      // An ancient first revealed on the move still needs the correct
      // foundation when it later takes root. Cache only the rooted footprint.
      const stand = selectWc3Clip(this.clips,this.spec,'stand',this.spec.ancient ? {} : this.entity)
      this.pose(stand, false)
      this.sample(.01)
      if (!factory.bounds.has(rigBoundKey)) factory.bounds.set(rigBoundKey, visibleBounds(this.rig, this.meshes))
      this.bounds = factory.bounds.get(rigBoundKey)
      if (this.spec.building) {
        if (!factory.splats.has(rigBoundKey)) factory.splats.set(rigBoundKey, baseSplat(this.rig, this.meshes, this.spec.race))
        const splat = factory.splats.get(rigBoundKey)
        if (splat) {
          this.contact = contactMesh({...splat, width:splat.width * modelScale}, this.spec.race)
          this.root.add(this.contact)
          if (this.lastFit) this.fitGround(...this.lastFit)
        }
      }
      if(!this.dead && this.batchEligible)this.batch=attachWc3BodyBatch(this,gltf)
      if(!customRig)this.compactPalettes=compactBodyPalettes(this)
      // Mark the exact stock material, including same-rig geoset proxies.
      // Phase, death and per-object replacement materials cannot opt in.
      if(this.batchEligible && !this.dead){
        for(const mesh of this.meshes)mesh.wcCrowdPackable=mesh.material
      }
      if (this.dead) this.loss.attach()
      else {
        if (kind==='wc3_Edem' && !customRig && hasGlaiveRig(this.rig)) {
          this.glaive = new GlaiveTrail(this.rig,{parent:this.root})
        } else if (!customRig) {
          this.#weaponTrail = createWeaponTrail(kind,this.rig)
        }
        this.update(this.entity, this.lastTime, null, false, true)
      }
    }).catch(error => console.error('WC3 模型装配失败', kind, error))
  }

  get hasPortStructure() {
    return !!this.lightSockets && !this.dead && !this.disposed &&
      this.rig.visible && this.root.visible && !this.entity?.uprooted
  }

  lightAnchor(anchor, out) {
    if (!this.hasPortStructure || this.section) return false
    return anchor.local ? this.lightSockets.local(anchor, out) : this.lightSockets.centroid(anchor, out)
  }

  lightSurface(anchor, out) {
    return this.hasPortStructure && !this.section && this.lightSockets.surface(anchor, out)
  }

  constructionLight(fixtures, out) {
    if (!this.hasPortStructure) return false
    if (this.orcSite?.lightAnchor(out)) return true
    if (this.section) {
      // The visible brace is already fitted to ground and follows the
      // construction frontier. It retracts along with the actual scaffold.
      const details = this.section.details
      const post = details?.sites[0]?.post
      if (!details?.group.visible || !post?.visible || post.scale.y < 1) return false
      details.group.localToWorld(out.set(0, .46, 0).applyMatrix4(post.matrix))
      return true
    }
    // Native Birth clips animate their own geosets. Never use a static
    // finished-window coordinate before the wall has actually appeared.
    for (const f of fixtures) {
      if (f.workOnly || (f.anchor.local && f.anchor.node == null)) continue
      if (f.anchor.kind === 'triangle' ? this.lightSurface(f.anchor,out) : this.lightAnchor(f.anchor,out)) return true
    }
    return false
  }

  fitGround(x, y, z, yaw, sample) {
    this.lastFit = [x,y,z,yaw,sample]
    this.orcSite?.fitGround()
    if (!this.contact) return
    const p = this.contact.geometry.attributes.position
    const c = Math.cos(yaw), s = Math.sin(yaw)
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i), dz = p.getZ(i)
      p.setY(i, sample(x + c*dx + s*dz, z + c*dz - s*dx) - y)
    }
    p.needsUpdate = true
    this.contact.geometry.computeBoundingSphere()
  }

  fire(time,air=false,slot=this.winding?.slot) {
    if ((this.kind==='wc3_hrtt' || this.kind==='wc3_hmtt') && (slot===2 || (slot==null && air))) {
      this.podSide = ((this.podSide ?? -1) + 1) & 1
    }
    if (time===this.lastFire && (slot ?? this.release?.slot)===this.release?.slot &&
        Boolean(air)===Boolean(this.release?.air)) return
    const weapon=attackWeapon(this.spec,air,slot,this.entity?.uprooted)
    const rate=this.winding?.rate ?? 1
    this.fireUntil = time + Math.min(1.1, (weapon?.cd ?? 1) * .88/rate)
    if (!this.winding && this.lastFire != null) this.attackCycle++
    this.lastFire = time
    this.release = {time,air,slot:weapon?.slot,rate}
    // ActorLayer samples the muzzle immediately after fire(), before the
    // next draw. Seek the real release frame even if a snapshot was skipped.
    if (this.rig && this.entity && !this.dead && !this.entity.heroView?.polymorph) {
      const view={...this.entity,aimAir:air,attackSlot:weapon?.slot}
      const clip=selectWc3Clip(this.clips,this.spec,'attack',view,this.attackCycle)
      if (clip) {
        this.poseOffsets.restore()
        this.movingCast?.restore()
        const anim=this.pose(clip,true)
        anim.time=swingPoseTime(weapon?.damagePoint ?? 0,1,0,clip.duration)
        this.sample(0)
      }
    }
  }

  hit(event,time) {
    const reaction=newContact(event,this.spec,time)
    if (reaction) this.reaction=reaction
  }

  muzzleWorld(slot) {
    return this.sockets.world(this,'weapon',slot)
  }

  castWorld() {return this.sockets.world(this,'cast')}
  impactWorld() {return this.sockets.world(this,'impact')}
  spellRelease(id,time,missile) {this.casting.commit(id,time,missile)}

  pose(clip, once, blend = false) {
    if (!clip) return
    if (this.active !== clip || this.once !== once) {
      const previous = this.anim
      // Scale tracks encode visibility. Blending between different mesh
      // sets briefly reveals both forms, e.g. peasant with two loads.
      const fade = blend && previous && previous.getClip() !== clip &&
        !/birth|death|alternate|upgrade|morph|defend|lumber|gold/i.test(previous.getClip().name + ' ' + clip.name)
        ? Math.min(this.spec.blendTime,.16) : 0
      if (!fade) this.mixer.stopAllAction()
      this.active = clip
      this.once = once
      this.anim = this.mixer.clipAction(clip).reset()
      this.anim.clampWhenFinished = true
      this.anim.setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity)
      this.anim.play()
      if (fade) this.anim.crossFadeFrom(previous,fade,false)
    }
    return this.anim
  }

  sample(dt) {
    this.mixer.update(dt)
    // GEOA visibility is encoded as scale tracks. Explicit visibility also
    // excludes hidden variants from health-bar bounds and shadow submission.
    for (const mesh of this.meshes) {
      // Blade Storm's spin pose keeps its animated joints but hides the
      // entire body in favour of a separate effect. Retain those joints.
      if (this.action === 'spin' && !this.dead) mesh.scale.setScalar(1)
      mesh.visible = mesh.scale.x > .001
    }
    this.batch?.sync()
  }

  clearSection() {
    this.section?.dispose()
    this.section = null
    this.sectionSpec = null
  }

  needsSection(clip) {
    if (!clip) return true
    // A native Death may fairly lose pieces in its final frames. Birth
    // should maintain a grounded visible form throughout its middle stages.
    const birth = /birth/i.test(clip.name)
    const probes = birth && this.birthProbes || (this.probes ??= new Map())
    if (!probes.has(clip)) {
      const samples = birth ? [.18,.45,.76] : [.23,.45]
      const anim = this.pose(clip,true)
      const hidden = samples.some(time => {
        anim.time = time * clip.duration
        this.sample(0)
        const size = visibleBounds(this.rig,this.meshes,false)
        if (!size) return true
        const h = size.maxY-size.minY
        if (size.radius < 1 && h < 1) return true
        const height = Math.max(4,this.bounds.maxY-this.bounds.minY)
        const raised = size.minY-this.bounds.minY > height*.32 && h < height*.28
        return raised && (birth || size.radius < this.bounds.radius*.24)
      })
      probes.set(clip,hidden)
    }
    return probes.get(clip)
  }

  #ensureOrcSite() {
    if (!this.isOrcSite || this.dead || this.disposed) return null
    return this.orcSite ??= new OrcConstructionRig(this, this.factory.getOrcAssets(), this.spec, this.bounds, this.team)
  }

  #clearOrcSite() {
    this.orcSite?.dispose()
    this.orcSite = null
  }

  #orcUpgradeBaseMeshes(targetSpec) {
    if (!this.isOrcSite || !targetSpec || targetSpec === this.spec) return null
    this.#upgradeMeshSets ??= new Map()
    if (!this.#upgradeMeshSets.has(targetSpec.id)) {
      const baseStand = selectWc3Clip(this.clips, this.spec, 'stand', {})
      if (baseStand) {
        const a0 = this.pose(baseStand, true)
        if (a0) a0.time = .01
        this.sample(0)
      }
      const baseVisible = this.meshes.filter(m => m.visible)
      const nextStand = selectWc3Clip(this.clips, targetSpec, 'stand', {})
      if (nextStand) {
        const a1 = this.pose(nextStand, true)
        if (a1) a1.time = .01
        this.sample(0)
      }
      const nextSet = new Set(this.meshes.filter(m => m.visible))
      const baseOnly = new Set(baseVisible.filter(m => !nextSet.has(m)))
      this.#upgradeMeshSets.set(targetSpec.id, baseOnly.size && nextSet.size ? baseOnly : null)
    } else {
      const nextStand = selectWc3Clip(this.clips, targetSpec, 'stand', {})
      if (nextStand) {
        const a1 = this.pose(nextStand, true)
        if (a1) a1.time = .01
        this.sample(0)
      }
    }
    return this.#upgradeMeshSets.get(targetSpec.id)
  }

  cancelConstruction(time = this.lastTime) {
    if (!this.isOrcSite || this.dead || this.#cancelEmitted) return false
    this.#cancelEmitted = true
    const base = this.root.parent
    const scene = base?.parent
    if (!scene) return false
    const site = this.orcSite ?? this.#ensureOrcSite()
    if (!site) return false
    this.orcSite = null
    const item = site.detachCancelToScene(scene,this.root.getWorldPosition(new T.Vector3()),
      this.root.rotation.y,this.root.getWorldScale(new T.Vector3()),time)
    if (item) this.factory.orcTransients.add(item)
    return Boolean(item)
  }

  constructionPose(spec,e,progress,ruin=false) {
    if (this.sectionSpec !== spec) this.clearSection()
    if (!this.section) {
      const baseMeshes = !ruin && e.morphTarget ? this.#orcUpgradeBaseMeshes(spec) : null
      const bounds = spec === this.spec ? this.bounds : visibleBounds(this.rig,this.meshes)
      this.section = new ConstructionSection(this,spec,bounds,ruin,{
        baseMeshes,
        suppressDetails: Boolean(this.isOrcSite && !ruin),
        // Only ordinary stock builds have invariant, cached standing bounds.
        shared: !ruin && !e.morphTarget ? this.siteMaterials : null,
      })
      this.sectionSpec = spec
    }
    this.section.update(progress,!!e.morphTarget)
  }

  holdConstruction(e,progress) {
    const spec = e.morphTarget && WC3_UNIT_SPECS[e.morphTarget] || this.spec
    const birth = selectWc3Clip(this.clips,spec,'birth',e)
    const section = !birth || !/birth/i.test(birth.name) || this.needsSection(birth)
    const clip = section ? selectWc3Clip(this.clips,spec,'stand',e) : birth
    if (!section) this.clearSection()
    const anim = this.pose(clip,true)
    if (anim) anim.time = section ? .01 : Math.max(0,Math.min(clip.duration-.001,progress*clip.duration))
    this.sample(0)
    if (section) this.constructionPose(spec,e,progress)
    return spec
  }

  update(e, time, wind, shield, inView) {
    const build = e.build ?? 1
    if (this.isOrcSite) {
      if ((this.prevStarted === false && e.started !== false && build < 1 && !e.morphTarget) || this.pendingOrcEntry) {
        this.orcEntryAt = time
        this.pendingOrcEntry = false
      }
      if (e.morphTarget && e.started !== false && e.id != null) {
        this.factory.recentOrcUpgrades.set(e.id, {fromKind: this.kind, toKind: e.morphTarget, time})
      }
    }
    if (this.entity?.started === false && e.started !== false && isWispBuilding(this.kind) &&
        build < 1 && !e.morphTarget) {
      this.foundationEntry = new WispLight(this.root, colors[this.team])
      this.foundationEntryAt = time
      this.root.visible = true
    }
    if (this.foundationEntry) {
      const progress = (time-this.foundationEntryAt)/wispEntrySeconds
      if (progress >= 1 || build >= 1 || e.started === false || e.morphTarget) {
        this.foundationEntry.dispose()
        this.foundationEntry = undefined
      } else {
        this.foundationEntry.enterFoundation(e,time,T.MathUtils.clamp(progress,0,1))
      }
    }
    this.entity = e
    const dt = Math.max(0, time - this.lastTime)
    this.wisp?.update(e,time)
    this.mine?.update(e,time)
    if (!this.rig) {
      if(this.isOrcSite && inView && !this.dead && build<1 && !this.factory.warmSites.has(this.kind)){
        this.root.visible=true
        this.#ensureOrcSite()?.updateSurvey(time)
      }
      this.prevStarted = e.started
      this.prevBuild = build
      this.prevMorphTarget = e.morphTarget ?? ''
      this.prevMorphProgress = e.morphProgress ?? 0
      this.lastTime = time
      return
    }
    if (this.isOrcSite && e.started === false) {
      this.clearSection()
      this.rig.visible = false
      if (this.contact) this.contact.visible = false
      this.root.visible = true
      this.#ensureOrcSite()?.updateSurvey(time)
      this.prevStarted = false
      this.prevBuild = build
      this.prevMorphTarget = ''
      this.prevMorphProgress = 0
      this.lastTime = time
      return
    }
    if (this.isOrcSite && !this.dead && !this.rig.visible) this.rig.visible = true
    const orcStateShift = this.isOrcSite && (
      this.prevStarted !== e.started ||
      (this.prevBuild < 1) !== (build < 1) ||
      this.prevMorphTarget !== (e.morphTarget ?? '')
    )
    if (!inView && this.active && dt < .25 && !orcStateShift) {
      this.glaive?.clear()
      this.#weaponTrail?.clear(this,time)
      return
    }
    this.lastTime = time
    this.poseOffsets.restore()
    this.movingCast?.restore()
    // The Spirit Walker's two kinds have an identical mesh and animation set.
    const phase = e.cloaked || e.burrowed ? 'cloaked' : this.kind === 'wc3_ospm' ? 'ethereal' :
      this.kind === 'wc3_ntor' ? 'vortex' : ''
    if (phase === 'vortex') this.rig.rotation.y = time*5.4
    if (phase !== (this.phase ?? '')) {
      this.clearSection()
      this.phase = phase
      this.meshes.forEach((node,index) => {
        const mat = this.factory.material(this.sources[index],this.team,this.spec.building,phase,this.batchEligible)
        node.material = mat
        node.castShadow = !mat.transparent
        node.renderOrder = mat.transparent ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
      })
      this.batch?.sync()
    }
    let action = fieldAction(this.spec,e,time < this.fireUntil || e.firing,this.harvestTree)
    const contact=this.reaction
    const hitClip=contact && time>=contact.at && time<contact.at+contact.duration && action==='stand' ?
      selectWc3HitClip(this.clips,this.spec,e) : undefined
    if (hitClip) action='stand hit'
    if (this.kind === 'wc3_Nalc') {
      const rage = !!e.heroView?.chemicalRage
      if (this.rage !== undefined && this.rage !== rage) {
        this.rageUntil = time + (selectWc3Clip(this.clips,this.spec,'morph',e)?.duration ?? 0)
      }
      this.rage = rage
      if (time < this.rageUntil) action = 'morph'
    }
    const spec = e.morphTarget && WC3_UNIT_SPECS[e.morphTarget] || this.spec
    const channelStart=action==='channel' && this.action==='spell' &&
      this.casting.spell==='Spell:'+e.spell.slice(8) && this.casting.prepared
    this.casting.update(e,time)
    if (action.startsWith('walk') && e.spell?.startsWith('Spell:')) this.movingCast ??= new MovingCast(this.rig)
    this.movingCast?.prepare(spec,this.clips,action,e)
    const prepare = action==='attack' && e.attackWindup>0
    if (prepare) {
      if (!this.winding && this.lastFire!=null) this.attackCycle++
      const remaining=poseRemaining(e.attackWindup,this.winding?.remaining,dt)
      this.winding = {rate:e.attackRate ?? 1,slot:e.attackSlot,remaining}
      this.fireUntil = -1
      this.release = undefined
    } else {
      this.winding = undefined
      if (e.castWindup>0) {
        this.fireUntil=-1
        this.release=undefined
      }
    }
    // A target can disappear on the impact tick. Preserve the firing
    // weapon's air/ground slot for the remainder of the follow-through.
    const strike = action==='attack' && this.release
    const view = strike ? {...e,aimAir:strike.air,attackSlot:strike.slot} : e
    let clip = action==='stand hit' && hitClip ? hitClip : selectWc3Clip(this.clips, spec, action, view, this.attackCycle)
    const section = action === 'birth' && spec.building && (!clip || !/birth/i.test(clip.name) || this.needsSection(clip))
    if (this.section && (!section || this.sectionSpec !== spec)) this.clearSection()
    if (section) clip = selectWc3Clip(this.clips,spec,'stand',e)
    const rooting = action === 'morph' && spec.ancient
    const cast=action==='spell' && this.casting.spell
    const resumeChannel=channelStart && clip===this.active
    const holdChannel=action==='channel' && !isChannelLoop(clip,e.spell?.slice(8))
    const anim = this.pose(clip, action === 'birth' || action === 'attack' || action === 'spell' ||
      action === 'morph' || action==='stand hit' || holdChannel,
      this.action != null && !this.spec.building && !prepare && !strike && !cast && action!=='stand hit')
    if (action==='spell' && this.action==='spell' && this.lastSpell!==e.spell) anim?.reset().play()
    this.lastSpell=e.spell
    if (action === 'spin') {
      this.spinStart ??= time
      this.rig.rotation.y = (time-this.spinStart)*Math.PI*4/clip.duration
    } else if (this.action === 'spin') {
      this.rig.rotation.y = 0
      this.spinStart = undefined
    }
    this.action = action
    const rootProgress = e.morphProgress ?? e.progress ?? 0
    if (anim && (cast || resumeChannel)) {
      anim.time=resumeChannel ? spec.castPointSec%Math.max(.001,clip.duration) :
        this.casting.position(spec.castPointSec,clip.duration)
      this.sample(0)
    } else if (anim && action==='stand hit' && contact) {
      const progress=T.MathUtils.clamp((time-contact.at)/contact.duration,0,1)
      anim.time=Math.min(Math.max(0,clip.duration-.001),Math.min(clip.duration,.72)*progress)
      this.sample(0)
    } else if (anim && holdChannel) {
      // Without a native looping channel, hold the cast pose instead of
      // repeatedly throwing the physical spell or restarting the gesture.
      anim.time=Math.min(Math.max(0,clip.duration-.001),spec.castPointSec || clip.duration*.36)
      this.sample(0)
    } else if (anim && (prepare || strike)) {
      const rate = prepare ? this.winding.rate : strike.rate
      const offset = prepare ? -this.winding.remaining : Math.max(0,time-strike.time)
      anim.time = swingPoseTime(attackPoint(spec,view.aimAir,view.attackSlot,view.uprooted),rate,offset,clip.duration)
      this.sample(0)
    } else if (anim && rooting) {
      anim.time = rootProgress * clip.duration
      this.sample(0)
    } else if (action === 'birth' && spec.building) {
      const progress = T.MathUtils.clamp(e.morphProgress ?? build,0,1)
      if (anim) anim.time = section ? .01 : Math.max(0,Math.min(clip.duration-.001,progress*clip.duration))
      this.sample(0)
      if (section) this.constructionPose(spec,e,progress)
    } else if (anim && action === 'birth') {
      anim.time = Math.max(.02,e.morphProgress ?? build)*clip.duration
      this.sample(0)
    } else {
      // Advance the mixer on the battle clock. Per-clip speed must not
      // accelerate crossfades or a spell immediately following a sprint.
      if (anim) anim.timeScale = clipRate(spec,e,action,clip.name)
      this.sample(Math.min(dt,.25))
      this.movingCast?.sample(this.casting,spec.castPointSec)
    }
    if (this.spec.flying) {
      const ground = Math.max(0,-this.bounds.minY)
      this.rig.position.y = e.flying ? Math.max(0,ground-42) : ground
    }
    // Compose contact and last-resort gestures after authored tracks. The
    // simulation clock still determines all attack/cast and queue timings.
    applyCastGesture(this,e,this.casting)
    if (this.reaction) applyContact(this,time,action==='stand hit')
    this.root.visible = e.started !== false
    if (this.isOrcSite) {
      const upgrading = Boolean(e.morphTarget && spec.building)
      const constructing = build < 1 && !upgrading
      if (constructing || upgrading) {
        const site = this.#ensureOrcSite()
        if (site) {
          if (this.orcEntryAt != null) {
            site.triggerEntry(this.orcEntryAt)
            this.orcEntryAt = null
          }
          const progress = T.MathUtils.clamp(upgrading ? (e.morphProgress ?? 0) : build, 0, 1)
          site.updateWorking(progress, time, wind, upgrading, Boolean(e.halted))
        }
      } else if ((this.prevBuild < 1 && build >= 1) || (this.pendingOrcUpgradeFinish && build >= 1)) {
        const fromUpgrade = Boolean(this.pendingOrcUpgradeFinish)
        this.pendingOrcUpgradeFinish = false
        if (inView) {
          const site = this.#ensureOrcSite()
          site?.startCompletion(time, fromUpgrade)
          if (site?.updateTransition(time, wind)) this.#clearOrcSite()
        } else {
          this.#clearOrcSite()
        }
      } else if (this.prevMorphTarget && !e.morphTarget && e.kind === this.kind) {
        if (e.id != null) this.factory.recentOrcUpgrades.delete(e.id)
        if (inView) {
          const site = this.#ensureOrcSite()
          site?.startCancel(time, this.prevMorphProgress || .25, true)
          if (site?.updateTransition(time, wind)) this.#clearOrcSite()
        } else {
          this.#clearOrcSite()
        }
      } else if (this.orcSite && (this.orcSite.mode === 'finishing' || this.orcSite.mode === 'cancelling')) {
        if (!inView || this.orcSite.updateTransition(time, wind)) this.#clearOrcSite()
      } else if (this.orcSite) {
        this.#clearOrcSite()
      }
      this.prevStarted = e.started
      this.prevBuild = build
      this.prevMorphTarget = e.morphTarget ?? ''
      this.prevMorphProgress = e.morphProgress ?? 0
    }
    // The blade follows the prepared clip, including cancelled wind-ups,
    // never a simulated hit. The orb's ranged slot has a different cue.
    this.glaive?.updateBody(this, inView && view.attackSlot!==2 && !view.heroView?.polymorph)
    this.#weaponTrail?.updateBody(this, time, inView)
    if (this.contact) {
      if (this.isOrcSite) {
        const upgrading = Boolean(e.morphTarget && spec.building)
        const p = upgrading ? T.MathUtils.clamp(e.morphProgress ?? 0, 0, 1) : build
        this.contact.visible = !e.flying && e.started !== false
        this.contact.material.opacity = upgrading ? 1 : Math.max(.26, T.MathUtils.smoothstep(p, 0, .76))
        // Ground vertices are sampled in place. Fade the footprint without sliding it uphill.
      } else {
        const contact = rooting ? (e.uprooted ? rootProgress : 1-rootProgress) : e.uprooted ? 0 : build
        this.contact.visible = !e.flying && contact > .08
        this.contact.material.opacity = T.MathUtils.smoothstep(contact, .08, .9)
      }
    }
  }

  releaseBatch() {
    if(!this.batch)return
    // Remains and the original GEOA tracks must see only native meshes.
    const count=this.batch.proxies.length
    this.batch.dispose()
    this.meshes.length-=count
    this.sources.length-=count
    this.batch=null
  }

  fall(event, start, style) {
    this.releaseBatch()
    this.dead = true
    this.factory.liveBodies.delete(this)
    for(const mesh of this.meshes)mesh.wcCrowdPackable=false
    if (this.entity?.id != null) this.factory.recentOrcUpgrades.delete(this.entity.id)
    this.glaive?.dispose()
    this.glaive=undefined
    this.#weaponTrail?.dispose(this,start)
    this.#weaponTrail=undefined
    this.poseOffsets.restore()
    this.movingCast?.dispose()
    this.movingCast=undefined
    this.flash.set(0,0,0)
    this.reaction = undefined
    if (this.wisp) this.wisp.root.visible = false
    this.foundationEntry?.dispose()
    this.foundationEntry = undefined
    if (this.orcSite && (this.orcSite.mode === 'finishing' || this.orcSite.mode === 'cancelling' || this.orcSite.mode === 'survey')) {
      this.#clearOrcSite()
    }
    this.loss = new Wc3Loss(this,event,start)
    return this.loss
  }

  dispose() {
    this.factory.liveBodies.delete(this)
    this.releaseBatch()
    this.disposed = true
    this.#clearOrcSite()
    if (this.factory.liveBodies.size === 0) this.factory.clearOrcTransients()
    this.glaive?.dispose()
    this.#weaponTrail?.dispose(this,this.lastTime)
    this.#weaponTrail = null
    this.clearSection()
    this.poseOffsets.restore()
    this.movingCast?.dispose()
    this.root.removeFromParent()
    this.mixer?.stopAllAction()
    if (this.rig) this.mixer.uncacheRoot(this.rig)
    this.compactPalettes?.dispose()
    this.skeleton?.dispose()
    this.mine?.dispose()
    this.wisp?.dispose()
    this.foundationEntry?.dispose()
    if (this.contact) {
      this.contact.material.dispose()
      this.contact.geometry.dispose()
    }
  }
}
