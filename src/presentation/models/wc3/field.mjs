// PLACEHOLDER_WC3. All rigs share the main stage clock, camera, shadows and lighting.
import * as T from 'three'
import {attackPoint, attackWeapon, CastPose, clipRate, fieldAction, poseRemaining, selectWc3Clip, selectWc3HitClip, isChannelLoop, swingPoseTime} from './animation.mjs'
import {EntangledMine, WispLight} from './channel.mjs'
import {MoonWell,MoonWellAssets} from './moon-well.mjs'
import {ConstructionSection} from './construction.mjs'
import {BuildingBirthAssets,BuildingBirth} from './building-birth.mjs'
import {BuildingGround,updateGround} from './foundations.mjs'
import {OrcConstructionAssets, OrcConstructionRig, isOrcBuildingSpec} from './orc-construction.mjs'
import {battleRigScale, fieldModelScale} from './scale.mjs'
import {altarGait} from './hero-gait.mjs'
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
import {loadWc3Rig, loadWc3Pack, disposeRig} from './load.mjs'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {Fn, atan, diffuseColor, dot, max, materialReference, mix, positionGeometry, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4} from 'three/tsl'
import {WC3_UNIT_SPECS, isWc3Kind, isWispBuilding} from '../../../units/wc3-catalog.ts'
import {wc3ModelPacks, wc3UgcBaseModels} from './assets.ts'
import {wc3UgcAssets} from '../../wc3-ugc/asset-pool.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {consumeBaseColor, ensureNodeMaterial, getBaseEmissive, getBaseNormal, setTslMeta} from '../tsl-node-material.mjs'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {normalizeSkinnedRigs, enablePaddedCulling} from '../sc2/index.mjs'

import {fieldAllyColorsActive, onTeamPaletteChange, relationForTeam} from '../../team-palette.ts'

const BASE_WC3_TEAM_HEX = [
  0x266cff, 0xe22c18, 0xc6953c, 0xeab308, 0x14b8a6, 0xf97316,
  0xa855f7, 0xec4899, 0x22c55e, 0x94a3b8, 0x15803d, 0x92400e,
]
const colors = BASE_WC3_TEAM_HEX.map(hex => new T.Color(hex))
function refreshWc3TeamColors() {
  const allyOn = fieldAllyColorsActive()
  for (let t = 0; t < colors.length; t++) {
    if (!allyOn || t === 2) {
      colors[t].setHex(BASE_WC3_TEAM_HEX[t])
      continue
    }
    const rel = relationForTeam(t)
    colors[t].setHex(rel === 'self' ? 0x0fd498 : rel === 'ally' ? 0xf5b81d : 0xe62419)
  }
}
onTeamPaletteChange(refreshWc3TeamColors)
const wispEntrySeconds = .85
const tmp = new T.Vector3()
// Team materials are shared across all live clones. Read the flash from
// the drawn object so a hit never brightens its entire squad.
const flash = uniform(new T.Vector3()).onObjectUpdate(({object},self)=>{
  if (object?.wcImpact) self.value.copy(object.wcImpact)
  else self.value.set(0,0,0)
})

// All three Necropolis tiers share this sheet. The GLB keeps the two layers
// of water geometry but drops MDX TXAN: +7 V over 6 2/3 s in Stand and Work.
// V decreases from lip to ground, so a positive sampling offset flows down.
const waterfallMap = 'undead_blackcitadel_waterfall_diffuse'
const waterfallV = uniform(0).onObjectUpdate(({object}) => object.wcWaterfallV ?? 0)
const waterfallUv = uv().add(vec2(0,waterfallV))
const waterfallContext = {getUV: () => waterfallUv}

export function fieldKind(entity) {
  if (entity.resource?.appearance === 'goldMine') return 'wc3_ngol'
  if (entity.heroView?.polymorph) return entity.heroView.polymorph
  return isWc3Kind(entity.kind) ? entity.kind : undefined
}

const EXACT_MELEE_MODEL_STEMS = {
  heropaladin: 'Hpal', heroarchmage: 'Hamg', heromountainking: 'Hmkg', herobloodelf: 'Hblm',
  footman: 'hfoo', militia: 'hmil', knight: 'hkni', rifleman: 'hrif', priest: 'hmpr',
  sorceress: 'hsor', bloodelfspellthief: 'hspt', spellbreaker: 'hspt', mortarteam: 'hmtm',
  flyingmachine: 'hgyr', gyrocopter: 'hgyr', gryphonrider: 'hgry', dragonhawk: 'hdhw',
  siegetank: 'hmtt', steamtank: 'hmtt', peasant: 'hpea', waterelemental: 'hwat', phoenix: 'hphx',
  workshop: 'harm',
  heroblademaster: 'Obla', herofarseer: 'Ofar', herotaurenchieftain: 'Otch', heroshadowhunter: 'Oshd',
  grunt: 'ogru', headhunter: 'ohun', berserker: 'otbk', shaman: 'oshm', witchdoctor: 'odoc',
  spiritwalker: 'ospw', raider: 'orai', wolfrider: 'orai', kodobeast: 'okod', kotobeast: 'okod',
  windrider: 'owyv', wyvernrider: 'owyv', trollbatrider: 'otbr', battroll: 'otbr',
  tauren: 'otau', catapult: 'ocat', demolisher: 'ocat', peon: 'opeo',
  watchtower: 'owtw', voodoolounge: 'ovln',
  herodeathknight: 'Udea', herolich: 'Ulic', herodreadlord: 'Udre', herocryptlord: 'Ucrl',
  acolyte: 'uaco', ghoul: 'ugho', cryptfiend: 'ucry', gargoyle: 'ugar', abomination: 'uabo',
  meatwagon: 'umtw', necromancer: 'unec', banshee: 'uban', frostwyrm: 'ufro',
  obsidianstatue: 'uobs', shade: 'ushd', skeletonwarrior: 'uske', skeleton: 'uske',
  skeletalarcher: 'uskm', skeletonmage: 'uskm', ziggurat: 'uzig',
  herodemonhunter: 'Edem', herokeeperofthegrove: 'Ekee', heromoonpriestess: 'Emoo', herowarden: 'Ewar',
  wisp: 'ewsp', archer: 'earc', huntress: 'esen', dryad: 'edry', druidoftheclaw: 'edoc',
  druidofthetalon: 'edot', mountaingiant: 'emtg', hippogryph: 'ehip', chimaera: 'echm',
  faeriedragon: 'efdr', glaivethrower: 'ebal', treant: 'efon', vengeance: 'even',
  treeoflife: 'etol', ancientprotector: 'etrp',
  beastmaster: 'Nbst', pandarenbrewmaster: 'Npbm', stormpandarenbrewmaster: 'npn2',
  earthpandarenbrewmaster: 'npn3', firepandarenbrewmaster: 'npn1', darkranger: 'Nbrn',
  nagaseawitch: 'Nngs', heronagaseawitch: 'Nngs', pitlord: 'Nplh', heropitlord: 'Nplh',
  firelord: 'Nfir', heroflamelord: 'Nfir', herotinker: 'Ntin', goblinchemist: 'Nalc',
  herogoblinalchemist: 'Nalc', darktrollshadowpriest: 'nfsp', foresttrollshadowpriest: 'nfsp',
  infernal: 'ninf', tornado: 'ntor', goblinzeppelin: 'nzep', goblinsapper: 'ngsp',
}

function resolveUgcOverride(kind, ugcModelPath) {
  if (!ugcModelPath) return null
  const norm = ugcModelPath.trim().replace(/\//g, '\\').replace(/^\\+/, '').toLowerCase().replace(/\.(mdx|mdl)$/i, '')
  if (!norm || norm === '_' || norm === 'none' || norm === '.') return null
  if (wc3UgcAssets.hasModel(ugcModelPath)) {
    return {type: 'mdx', key: 'mdx:' + norm}
  }
  const slash = norm.lastIndexOf('\\')
  const stem = slash >= 0 ? norm.slice(slash + 1) : norm
  const stripped = stem.replace(/_v\d+$/, '')
  const basePack = wc3UgcBaseModels[norm] ?? wc3UgcBaseModels[stem] ?? wc3UgcBaseModels[stripped]
  if (basePack) {
    return {type: 'pack', pack: basePack, key: basePack}
  }
  const rawHit = EXACT_MELEE_MODEL_STEMS[stem] ?? EXACT_MELEE_MODEL_STEMS[stripped]
  const meleeKind = rawHit && isWc3Kind('wc3_' + rawHit) ? 'wc3_' + rawHit : undefined
  if (meleeKind && meleeKind !== kind && wc3ModelPacks[meleeKind]) {
    return {type: 'pack', pack: wc3ModelPacks[meleeKind], key: wc3ModelPacks[meleeKind], meleeKind}
  }
  return null
}

// Only share the graph for stock, opaque/cutout GLBs with default UVs.
// The ORM texture remains a material reference, never the first model's map.
// Each team has its own constant dye. Impact flashes stay object uniforms.
const stockEmission = new Map()
function materialFor(source, team, building, stock = false) {
  const mat = ensureNodeMaterial(source)
  if (building && mat.map?.name === waterfallMap) {
    // Offset the liquid channels together, leaving the shared GLB textures
    // untouched for placement previews. The packed ORM is constant black.
    mat.colorNode = consumeBaseColor(mat).context(waterfallContext)
    mat.emissiveNode = getBaseEmissive(mat).context(waterfallContext)
    mat.normalNode = getBaseNormal(mat).context(waterfallContext)
  }
  const orm = mat.metalnessMap
  const share = stock && source.type==='MeshStandardMaterial' && mat.map && orm &&
    !mat.colorNode && !mat.emissiveNode && !mat.positionNode && !mat.transparent &&
    !orm.channel && !orm.rotation && !orm.offset.x && !orm.offset.y &&
    orm.repeat.x===1 && orm.repeat.y===1 && orm.matrixAutoUpdate
  const key = share
    ? ['wc3-field',Number(building),team,mat.side,+!!mat.vertexColors,+!!mat.emissiveMap,+!!mat.normalMap,+!!mat.alphaMap,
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
  siteMaterials = new Map()
  siteProbes = new Map()
  placementPool = new Map()
  preparedBuildings = new Map()
  warmSites = new Set()
  siteLayouts = new Map()
  bounds = new Map()
  liveBodies = new Set()
  orcTransients = new Set()
  lossWarmup = new LossWarmup()
  birthAssets = new BuildingBirthAssets(this)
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
    this.ground = new BuildingGround(loader)
    this.onBladeSweep = options.onBladeSweep ?? options.glaive ?? null
  }

  setBladeSweep(callback) {
    this.onBladeSweep = callback ?? null
    return this
  }

  load(kind, ugcModelPath) {
    const ugcOverride = resolveUgcOverride(kind, ugcModelPath)
    if (ugcOverride?.type === 'mdx') {
      const ugcRig = wc3UgcAssets.resolveMdxRig(ugcModelPath)
      if (ugcRig) return Promise.resolve(ugcRig)
    }
    if (ugcOverride?.type === 'pack') {
      const ugcKey = ugcOverride.pack
      if (this.rigs.has(ugcKey)) return Promise.resolve(this.rigs.get(ugcKey))
      if (this.jobs.has(ugcKey)) return this.jobs.get(ugcKey)
      const ugcJob = loadWc3Pack(this.loader, ugcKey).then(gltf => {
        if (this.disposed) {
          disposeRig(gltf)
          return null
        }
        this.rigs.set(ugcKey, gltf)
        this.revision++
        return gltf
      }).finally(() => this.jobs.delete(ugcKey))
      this.jobs.set(ugcKey, ugcJob)
      return ugcJob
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

  beginGround(frame,tileset='L') {
    if(this.ground.tile!==tileset) {
      // A prepared instance keeps its old terrain material between matches.
      // Release it before retiring that tileset, but keep the cached GLBs.
      for(const body of this.preparedBuildings.values())body.dispose()
      this.preparedBuildings.clear()
      this.warmSites.clear()
      this.ground.dispose()
      this.ground=new BuildingGround(this.loader)
      this.ground.tile=tileset
    }
    this.ground.begin(frame)
  }

  prepareMoonWell() {
    if (this.disposed) return
    return (this.moonWellAssets ??= new MoonWellAssets(this.loader)).prepare()
  }

  awaitLivePendingLoads() {
    const work=[...this.jobs.values(),...this.birthAssets.pending.values()]
    if (this.moonWellAssets?.pending) work.push(this.moonWellAssets.pending)
    if (this.ground.opening) work.push(this.ground.opening)
    return Promise.all(work)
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
    if (team===0 && entity?.id!=null && !entity.ugcModel && !entity.heroView?.polymorph) {
      const prepared=this.preparedBuildings.get(kind)
      if (prepared) {
        this.preparedBuildings.delete(kind)
        this.liveBodies.add(prepared)
        prepared.entity=entity
        prepared.lastTime=0
        prepared.update(entity,0,null,false,true)
        return prepared
      }
    }
    return new Wc3Body(this, kind, team, entity)
  }

  getOrcAssets() {
    return this.orcAssets ??= new OrcConstructionAssets()
  }

  tickOrcTransients(time, wind = null) {
    if (this.lastClock >= 0 && time < this.lastClock - .05) {
      this.clearOrcTransients()
    }
    this.lastClock = time
    for (const item of this.orcTransients) {
      if (item.step(time, wind)) {
        item.dispose()
        this.orcTransients.delete(item)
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
    this.liveBodies.clear()
    this.packets?.dispose()
    this.lossWarmup.dispose()
    for (const body of this.preparedBuildings.values()) body.dispose()
    this.preparedBuildings.clear()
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
    const released=new Set()
    this.birthAssets.dispose(released)
    this.moonWellAssets?.dispose()
    this.orcAssets?.dispose()
    this.orcAssets = null
    for (const gltf of this.rigs.values()) disposeRig(gltf,released)
    for (const mat of this.materials.values()) mat.dispose()
    this.ground.dispose()
    this.rigs.clear()
    this.materials.clear()
    this.bounds.clear()
  }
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
    this.pkbTint=colors[team] ?? colors[2]
    this.factory = factory
    this.root.name = kind
    if (kind === 'wc3_ewsp') this.wisp = new WispLight(this.root, colors[team])
    if (kind === 'wc3_egol') this.mine = new EntangledMine(this.root)
    if (kind === 'wc3_uplg') return
    const ugcOverride = resolveUgcOverride(kind, entity?.ugcModel)
    const customRig = Boolean(ugcOverride)
    if(ugcOverride?.type==='pack'){
      const route=entity.ugcModel.trim().replace(/\//g,'\\').replace(/^\\+/,'').toLowerCase().replace(/\.(mdx|mdl)$/,'')
      if(wc3UgcBaseModels[route]===ugcOverride.pack)this.pkbHost='ugc:'+route
      else if(ugcOverride.meleeKind)this.pkbHost=ugcOverride.meleeKind
    }
    this.batchEligible = !customRig && !this.spec.building && kind!=='wc3_Edem'
    this.isOrcSite = isOrcBuildingSpec(this.spec) && !customRig
    if (!customRig && this.spec.building && !this.spec.neutral) {
      if (!factory.siteProbes.has(kind)) factory.siteProbes.set(kind,new Map())
      this.birthProbes = factory.siteProbes.get(kind)
      this.siteMaterials = factory.siteMaterials
    }
    factory.liveBodies.add(this)
    const camp = !!entity?.camp
    if (!customRig && !camp && !entity?.ugcModel) this.gait=altarGait(this.spec)
    const rigBoundKey = customRig ? 'ugc:' + kind + ':' + ugcOverride.key : camp ? 'camp:' + kind : kind
    const modelScale = ugcOverride?.meleeKind
      ? battleRigScale(WC3_UNIT_SPECS[ugcOverride.meleeKind], false)
      : battleRigScale(this.spec, customRig || camp) * (customRig && entity?.hero && !this.spec.building ? 1.15 : 1)
    const stockBuilding = !customRig && this.spec.building && !this.spec.neutral
    const model = factory.load(kind, entity?.ugcModel)
    if (stockBuilding && kind==='wc3_emow') {
      this.moonWell = new MoonWell(factory.moonWellAssets ??= new MoonWellAssets(factory.loader))
    }
    const baseKind=this.spec.building && (customRig ? ugcOverride.meleeKind : kind)
    const ready = this.spec.building ? Promise.all([model,
      stockBuilding && factory.birthAssets.prepare(this.spec,model),
      this.moonWell?.ready,baseKind && factory.ground.prepare(baseKind)]).then(([gltf])=>gltf) : model
    this.ready = ready.then(gltf => {
      if (!gltf || this.disposed || factory.disposed) return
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
        if (!customRig && this.spec.building && mat.map?.name === waterfallMap) node.wcWaterfallV = 0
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
      if (stockBuilding) this.birth=new BuildingBirth(this,factory.birthAssets,colors[team] ?? colors[2])
      // Mouse bounds always use the finished form, even when its
      // Birth clip would hide every standing geoset.
      const mountainKing = kind === 'wc3_Hmkg' && !customRig && !camp
      const stand = selectWc3Clip(this.clips,this.spec,'stand',this.spec.ancient || mountainKing ? {} : this.entity)
      this.pose(stand, false)
      this.sample(.01)
      if (!factory.bounds.has(rigBoundKey)) factory.bounds.set(rigBoundKey, visibleBounds(this.rig, this.meshes))
      this.bounds = factory.bounds.get(rigBoundKey)
      if (mountainKing) {
        // A cached or revived body can switch form without a new model tag.
        // Never modify the cached normal bounds shared by the other players.
        const scale = battleRigScale(this.spec, false, true)
        const bounds = {...this.bounds}
        for (const key of Object.keys(bounds)) bounds[key] *= scale / modelScale
        this.avatarForms = {normal:{scale:modelScale,bounds:this.bounds}, large:{scale,bounds}}
      }
      if (baseKind) this.#mountContact(baseKind)
      if(!this.dead && this.batchEligible)this.batch=attachWc3BodyBatch(this,gltf)
      if(!customRig)this.compactPalettes=compactBodyPalettes(this)
      // Mark the exact stock material, including same-rig geoset proxies.
      // Phase, death and per-object replacement materials cannot opt in.
      if(this.batchEligible && !this.dead){
        for(const mesh of this.meshes)mesh.wcCrowdPackable=mesh.material
      }
      if (this.dead) this.loss.attach()
      else {
        this.moonWell?.mount(this.rig)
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

  #mountContact(kind) {
    if (this.contact) {
      this.contact.removeFromParent()
      this.contact.geometry.dispose()
    }
    this.contact=kind ? this.factory.ground.create(kind) : null
    if (!this.contact)return
    this.root.add(this.contact)
    if (this.lastFit) this.fitGround(...this.lastFit)
  }

  // A same-pack hall or tower upgrade keeps its rig, sockets, bound actions
  // and team materials. Only switch to a prepared footprint for the new tier.
  retargetBuilding(kind,entity) {
    const spec=WC3_UNIT_SPECS[kind]
    if (!this.birth || this.dead || entity.ugcModel || !spec?.building ||
        !wc3ModelPacks[kind] || wc3ModelPacks[kind]!==wc3ModelPacks[this.kind] ||
        !this.factory.bounds.has(kind) || (this.contact && !this.factory.ground.templates.has(kind))) return false
    this.birth.clear()
    this.kind=this.root.name=kind
    this.entity=entity
    this.spec=spec
    this.bounds=this.factory.bounds.get(kind)
    this.rig.scale.setScalar(fieldModelScale(spec))
    this.#mountContact(kind)
    this.pose(selectWc3Clip(this.clips,spec,'stand',entity),false)
    this.sample(0)
    return true
  }

  lightAnchor(anchor, out) {
    if (!this.hasPortStructure || this.section) return false
    // The well's central lamp follows the actual water. Lanterns and
    // decorative runes keep their separate triangle anchors.
    if (this.moonWell && anchor.local && anchor.node==null) return this.moonWell.lightAnchor(out)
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
    const {x:sx,y:sy,z:sz}=this.root.scale
    this.contactScale ??= new T.Vector3()
    this.contactScale.copy(this.root.scale)
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i)*sx, dz = p.getZ(i)*sz
      p.setY(i, (sample(x + c*dx + s*dz, z + c*dz - s*dx) - y)/Math.max(.001,sy))
    }
    p.needsUpdate = true
    this.contact.geometry.computeVertexNormals()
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
    if(this.gait)this.gait.ignoreFlash=false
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
      if (mesh.visible && mesh.wcWaterfallV !== undefined) {
        // During construction the MDX has its own water visibility and UV keys.
        mesh.visible = !this.dead && (this.entity?.build ?? 1) >= 1
        // Use battle time so switching between idle and training never rewinds the stream.
        mesh.wcWaterfallV = (this.lastTime * 1.05) % 1
      }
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

  // Only the pre-work survey and explicit cancellation still use the peg
  // layout. Warm those materials with the real site before first placement.
  warmSurvey(time) {
    if (this.isOrcSite) this.#ensureOrcSite()?.updateSurvey(time)
  }

  // A real placement can reuse this entire offline binding, not only the
  // cached geometry. Give the reusable attachment back its own idle slot.
  reserveForPlacement() {
    if (!this.birth?.code || this.dead || this.disposed || this.factory.disposed ||
        this.team!==0 || this.entity.id!=null || this.factory.preparedBuildings.has(this.kind)) return false
    this.birth.clear()
    this.#clearOrcSite()
    this.root.removeFromParent()
    this.factory.liveBodies.delete(this)
    this.factory.preparedBuildings.set(this.kind,this)
    return true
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
    site.lastProgress=this.entity?.build ?? 0
    const item = site.detachCancelToScene(scene,this.root.getWorldPosition(new T.Vector3()),
      this.root.rotation.y,this.root.getWorldScale(new T.Vector3()),time)
    if (item) this.factory.orcTransients.add(item)
    return Boolean(item)
  }

  constructionPose(spec,e,progress,ruin=false) {
    if (this.sectionSpec !== spec) this.clearSection()
    if (!this.section) {
      const bounds = spec === this.spec ? this.bounds : visibleBounds(this.rig,this.meshes)
      this.section = new ConstructionSection(this,spec,bounds,ruin,{
        // Only ordinary stock builds have invariant, cached standing bounds.
        shared: !ruin && !e.morphTarget ? this.siteMaterials : null,
      })
      this.sectionSpec = spec
    }
    this.section.update(progress,!!e.morphTarget)
  }

  holdConstruction(e,progress) {
    const spec = e.morphTarget && WC3_UNIT_SPECS[e.morphTarget] || this.spec
    const native=this.birth?.clip(spec)
    const birth = native ?? selectWc3Clip(this.clips,spec,'birth',e)
    const section = !this.birth && (!birth || !/birth/i.test(birth.name) || this.needsSection(birth))
    const clip = section || (this.birth && !native) ? selectWc3Clip(this.clips,spec,'stand',e) : birth
    if (!section) this.clearSection()
    const anim = this.pose(clip,true)
    if (anim) anim.time = section ? .01 : Math.max(0,Math.min(clip.duration-.001,progress*clip.duration))
    this.sample(0)
    if (native) this.birth.update(spec,progress,this.lastTime)
    if (section) this.constructionPose(spec,e,progress)
    return spec
  }

  update(e, time, wind, shield, inView) {
    const build = e.build ?? 1
    const siteStateShift = this.birth && (
      this.entity?.started !== e.started ||
      ((this.entity?.build ?? 1)<1) !== (build<1) ||
      this.entity?.morphTarget !== e.morphTarget
    )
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
    this.moonWell?.update(e,time,inView)
    if (!this.rig) {
      if(this.isOrcSite && inView && !this.dead && build<1 && !this.factory.warmSites.has(this.kind)){
        this.root.visible=true
        this.#ensureOrcSite()?.updateSurvey(time)
      }
      this.lastTime = time
      return
    }
    if (this.avatarForms && !this.dead) {
      const form = e.heroView?.avatar ? this.avatarForms.large : this.avatarForms.normal
      if (this.bounds !== form.bounds) {
        this.rig.scale.setScalar(form.scale)
        this.bounds = form.bounds
      }
    }
    if (this.isOrcSite && e.started === false) {
      this.birth?.clear()
      this.clearSection()
      this.rig.visible = false
      if (this.contact) this.contact.visible = false
      this.root.visible = true
      this.#ensureOrcSite()?.updateSurvey(time)
      this.lastTime = time
      return
    }
    if (this.isOrcSite && !this.dead && !this.rig.visible) this.rig.visible = true
    if (!inView && this.active && dt < .25 && !siteStateShift) {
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
      this.birth?.clear()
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
    if(this.gait){
      this.gait.update(e,dt,Math.abs(this.rig.scale.z*this.root.scale.z))
      // A confirmed release may arrive one interpolated frame early. Once
      // pursuit starts, a quick halt must not resurrect that old attack.
      if(e.moving && (!this.release || time>=this.release.time)){
        this.fireUntil=-1
        this.release=undefined
        this.gait.ignoreFlash=!!e.firing
      }else if(!e.firing)this.gait.ignoreFlash=false
    }
    const firing=time < this.fireUntil || (e.firing && !this.gait?.ignoreFlash)
    let action = fieldAction(this.spec,e,firing,this.harvestTree)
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
    const buildingBirth = action==='birth' && spec.building
    const native = buildingBirth && this.birth?.clip(spec)
    if (!native) this.birth?.clear()
    // A hidden main shell is intentional while its BirthLink is playing.
    const section = buildingBirth && !this.birth && (!clip || !/birth/i.test(clip.name) || this.needsSection(clip))
    if (this.section && (!section || this.sectionSpec !== spec)) this.clearSection()
    if (native) clip=native
    else if (section || (buildingBirth && this.birth)) clip = selectWc3Clip(this.clips,spec,'stand',e)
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
      if (native) this.birth.update(spec,progress,time)
      if (section) this.constructionPose(spec,e,progress)
    } else if (anim && action === 'birth') {
      anim.time = Math.max(.02,e.morphProgress ?? build)*clip.duration
      this.sample(0)
    } else {
      // Advance the mixer on the battle clock. Per-clip speed must not
      // accelerate crossfades or a spell immediately following a sprint.
      if (anim && !(action==='walk' && this.gait?.sample(anim,clip))) {
        anim.timeScale = clipRate(spec,e,action,clip.name)
      }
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
    // The authored assembly already includes the scaffold, crane and crew.
    if (this.orcSite) this.#clearOrcSite()
    // The blade follows the prepared clip, including cancelled wind-ups,
    // never a simulated hit. The orb's ranged slot has a different cue.
    this.glaive?.updateBody(this, inView && view.attackSlot!==2 && !view.heroView?.polymorph)
    this.#weaponTrail?.updateBody(this, time, inView)
    if (this.contact) {
      if (this.lastFit && (this.lastFit[3]!==this.root.rotation.y || !this.contactScale?.equals(this.root.scale))) {
        const [x,y,z,,sample]=this.lastFit
        this.fitGround(x,y,z,this.root.rotation.y,sample)
      }
      updateGround(this.contact,e,this.spec,rooting,rootProgress)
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
    this.birth?.clear()
    if (this.moonWell) {
      this.moonWell.dispose()
      this.moonWell=undefined
    }
    this.dead = true
    this.factory.liveBodies.delete(this)
    for(const mesh of this.meshes)mesh.wcCrowdPackable=false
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
    this.birth?.clear()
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
    this.moonWell?.dispose()
    this.wisp?.dispose()
    this.foundationEntry?.dispose()
    this.#mountContact(null)
  }
}
