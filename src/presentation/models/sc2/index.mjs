// PLACEHOLDER_SC2: Lazy GLTF 2.0 Three.js model factory for SC2 Terran units & structures.
// Supports dynamic RGBA team-color shader tinting, compound M3 variant/build/spell/death clips,
// independent Ref_TurretZ / Bone_Torso turret aiming, Ref_Weapon muzzle sockets, and Ref_Damage fire/smoke.
import * as T from 'three'
import {MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  abs,
  atan,
  clamp,
  cross,
  dFdx,
  dFdy,
  diffuseColor,
  dot,
  emissive,
  float,
  fwidth,
  length,
  materialReference,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalView,
  normalViewGeometry,
  normalWorld,
  normalize,
  output,
  positionGeometry,
  positionLocal,
  positionView,
  positionViewDirection,
  pow,
  reflect,
  select,
  sign,
  sin,
  smoothstep,
  sqrt,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import {ANVIL} from '../../../units/anvil.ts'
import {SC_HERO_ALL_SPECS} from '../../../units/sc-hero-catalog.ts'
import {sc2HasAmbushBurrow} from '../../../units/sc2-autocast.ts'
import {D, isGasExtractorKind} from '../../../domain/shared.ts'
import {fieldAllyColorsActive, relationForTeam} from '../../team-palette.ts'
import {
  SC2_SCALE, SC2_TERRAN_STATS, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind,
} from '../../../units/sc2-terran.ts'
import {
  sc2AttackActorForWeapon, sc2DataActorForKind, sc2DataUnitForKind,
} from '../../../units/sc2-gamedata.generated.ts'
import {SC2_MODEL_PACKS as BASE_SC2_MODEL_PACKS, SC2_PLACEMENT_MODELS} from '../../sc2/manifest.ts'
import {SC2_CAMPAIGN_MODEL_PACKS} from '../../sc2/campaign-manifest.ts'
import {HERO_RIGS} from '../../sc2/hero-rigs.generated.ts'
import {ALTAR_SPLATS} from '../../sc2/altar-splats.generated.ts'
import {GroundSplats, createGroundSplat} from './ground-splats.mjs'
import {weaponSelector} from './weapon-sockets.mjs'
import {campaignPrototype, campaignScale, fieldActorData, heroAttachments, heroMuzzle, heroShaderKind} from './hero-rigs.mjs'
import {CampaignMotion} from './hero-motion.mjs'
import {abathurClips} from './abathur-motion.mjs'
import {mechanicalClips} from './mechanical-walk.mjs'
const SC2_MODEL_PACKS = {...BASE_SC2_MODEL_PACKS, ...SC2_CAMPAIGN_MODEL_PACKS, ...HERO_RIGS}
import {FieldModelQueue} from './field-model-queue.mjs'
import {closeUnsharedBitmap, parseSc2Gltf, pumpHdTextureSwaps} from '../../sc2/shared-textures.ts'
import {safeCompile, safeInitTexture} from '../../stage/renderer.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'
import {Remains} from '../../effects/remains.mjs'
import {WEAPON_SOCKETS} from '../../effects/field-light-catalog.mjs'
import {LightSockets, barrelOrder} from './light-sockets.mjs'
import {cloneActorRig} from './actor-rig.mjs'
import {Sc2VfxRuntime, isBiologicalKind} from '../../sc2/vfx-runtime.mjs'
import {
  disposeAuthenticShrapnelCache,
  extractAuthenticShrapnelSpec,
  hasCachedShrapnelSpec,
  measureDeathClipBurstSec,
  mountAuthenticDeathShrapnel,
  releaseShrapnelSource,
} from './death-shrapnel.mjs'
import {marineRecoilPoseAge} from '../marine/flash.mjs'
import {ReferencePlates} from '../marauder/reference-plate.mjs'
import {suitVersion} from '../marauder/rig.mjs'
import {MissilePose} from '../marauder/pod-rig.mjs'
import {infantryClips,RUN_SPEED} from '../marauder/infantry-run.mjs'
import {Designator} from '../marauder/designator.mjs'
import {MISSILE_PODS} from '../../../units/missile-pods.ts'
import {AnvilPose} from '../marauder/anvil-pose.mjs'
import {MarauderField} from '../marauder/field.mjs'
import {MarauderWeight, alignFallArms} from '../marauder/weight-02d.mjs'
import {selectMarauderDeath} from '../marauder/death.mjs'
import {buildMineralHostRockOutcrop} from './mineral-outcrop.mjs'
import {buildProtossUnitWarpRig, buildProtossWarpRig} from './protoss-warp.mjs'
import {attachBattleWeatherCoat, BATTLE_WEATHER_UNIFORMS} from '../weather-coat.mjs'
import {
  chainMaskNode,
  ensureNodeMaterial,
  getTslMeta,
  safeCloneMaterial,
  safeMaterialColor,
  safeMaterialEmissive,
  safeMaterialMetalness,
  safeMaterialNormal,
  safeMaterialOpacity,
  safeMaterialRoughness,
  sc2Fbm21Tsl,
  sc2Noise21Tsl,
  setTslMeta,
  suitReliefFactor,
} from '../tsl-node-material.mjs'

const TEAM_COLORS = [
  new T.Color().setRGB(0.015, 0.082, 0.52, T.LinearSRGBColorSpace), // Team 0 Deep Royal Cobalt (Player 1 / Raynor)
  new T.Color().setRGB(0.76, 0.036, 0.016, T.LinearSRGBColorSpace), // Team 1 Deep Crimson (Player 2 / Dominion)
  new T.Color(0x4fd4ff), // Team 2 Neutral Cyan
  new T.Color(0xeab308), // Team 3 Golden Yellow (Mar Sara Colonists)
  new T.Color(0x14b8a6), // Team 4 Teal (Allied Raiders / Actors)
  new T.Color(0xf97316), // Team 5 Amber Orange (Civilians)
  new T.Color(0xa855f7), // Team 6 Violet
  new T.Color(0xec4899), // Team 7 Pink
  new T.Color(0x22c55e), // Team 8 Emerald
  new T.Color(0x94a3b8), // Team 9 Light Grey
  new T.Color(0x15803d), // Team 10 Dark Green
  new T.Color(0x92400e), // Team 11 Brown
]

const TURRET_BONES = {
  scx_hero_cinder: 'Ref_TurretZ',
  siege_tank: 'Ref_TurretZ',
  siege_tank_sieged: 'Ref_TurretZ',
  cyclone: 'Ref_TurretZ',
  missile_turret: 'Ref_TurretZ',
  auto_turret: 'Ref_TurretZ',
  planetary_fortress: 'Ref_TurretZ',
  spine_crawler: 'Ref_TurretZ',
  thor: 'Bone_Torso',
}

const SHARED_MORPH_FAMILIES = [
  new Set(['command_center', 'orbital_command', 'planetary_fortress']),
  new Set(['supply_depot', 'supply_depot_lowered']),
  new Set(['hatchery', 'lair', 'hive']),
  new Set(['gateway', 'warpgate']),
  new Set(['liberator', 'liberator_ag']),
  new Set(['warp_prism', 'warp_prism_phasing']),
]

const MORPH_DEDICATED_MODEL_FOR_KIND = {
  sc2_siege_tank: 'siege_tank_morph',
  sc2_siege_tank_sieged: 'siege_tank_morph',
  sc2_viking_fighter: 'viking_morph',
  sc2_viking_assault: 'viking_morph',
  sc2_hellion: 'hellion_morph',
  sc2_hellbat: 'hellion_morph',
}

export function sc2MorphModelKeyForTarget(morphTarget) {
  switch (morphTarget) {
    case 'sc2_siege_tank_sieged':
    case 'sc2_siege_tank':
      return 'siege_tank_morph'
    case 'sc2_viking_assault':
    case 'sc2_viking_fighter':
      return 'viking_morph'
    case 'sc2_hellbat':
    case 'sc2_hellion':
      return 'hellion_morph'
    default:
      return null
  }
}

const MORPH_PREWARM_PEERS = {
  sc2_siege_tank: ['sc2_siege_tank_sieged'],
  sc2_siege_tank_sieged: ['sc2_siege_tank'],
  sc2_hellion: ['sc2_hellbat'],
  sc2_hellbat: ['sc2_hellion'],
  sc2_viking_fighter: ['sc2_viking_assault'],
  sc2_viking_assault: ['sc2_viking_fighter'],
  sc2_liberator: ['sc2_liberator_ag'],
  sc2_liberator_ag: ['sc2_liberator'],
  sc2_warp_prism: ['sc2_warp_prism_phasing'],
  sc2_warp_prism_phasing: ['sc2_warp_prism'],
}

function sharesCompoundMorphMesh(a, b) {
  return a === b || SHARED_MORPH_FAMILIES.some(fam => fam.has(a) && fam.has(b))
}

function gltfHasVisibleMesh(scene) {
  let found = false
  scene?.traverse(node => {
    if (node.isMesh && !isSc2HiddenPassMaterial(node.material)) found = true
  })
  return found
}

// Authentic SC2 LotV 3.1.4 `UnitData.xml` <Facing> degrees for structures (0 = authored M3 pose; 315 = -45° isometric 3/4 placement)
const SC2_BUILDING_FACING_DEG = {
  // Terran
  sc2_command_center: 315,
  sc2_orbital_command: 315,
  sc2_planetary_fortress: 315,
  sc2_supply_depot: 315,
  sc2_supply_depot_lowered: 315,
  sc2_barracks: 315,
  sc2_refinery: 315,
  sc2_bunker: 315,
  sc2_engineering_bay: 315,
  sc2_sensor_tower: 315,
  sc2_ghost_academy: 315,
  sc2_factory: 315,
  sc2_starport: 315,
  sc2_fusion_core: 315,
  sc2_tech_lab: 315,
  sc2_reactor: 315,
  // Protoss
  sc2_nexus: 315,
  sc2_gateway: 315,
  sc2_warpgate: 315,
  sc2_assimilator: 315,
  sc2_forge: 315,
  sc2_cybernetics_core: 315,
  sc2_photon_cannon: 45,
  sc2_robotics_facility: 315,
  sc2_stargate: 315,
  sc2_twilight_council: 315,
  sc2_templar_archive: 45,
  sc2_fleet_beacon: 315,
  // Zerg
  sc2_baneling_nest: 315,
  sc2_evolution_chamber: 330,
  sc2_extractor: 330,
  sc2_greater_spire: 340,
  sc2_hydralisk_den: 333,
  sc2_infestation_pit: 330,
  sc2_lurker_den: 30,
  sc2_nydus_network: 345,
  sc2_roach_warren: 327,
  sc2_spine_crawler: 315,
  sc2_spire: 315,
  sc2_spore_crawler: 315,
  sc2_ultralisk_cavern: 30,
}

function placementFor(kind) {
  if (ALTAR_SPLATS[kind]) return {modelKey:kind, dedicated:false}
  return SC2_PLACEMENT_MODELS[SC_HERO_ALL_SPECS[kind]?.prototype ?? kind]
}

export function sc2BuildingFacingYaw(kind) {
  if (ALTAR_SPLATS[kind]) return kind === 'scx_memory_spire' ? Math.PI/4 : -Math.PI/4
  const deg = SC2_BUILDING_FACING_DEG[SC_HERO_ALL_SPECS[kind]?.prototype ?? campaignPrototype(kind) ?? kind] ?? 0
  return deg === 0 ? 0 : normalizeAngle((deg * Math.PI) / 180)
}

function computeGroundSplatOpacity(kind, build) {
  if (kind === 'sc2_mineral' || kind === 'sc2_geyser') return 1
  const b = T.MathUtils.clamp(build ?? 1, 0, 1)
  if (isSc2ProtossKind(kind)) return b < 0.86 ? 0 : T.MathUtils.smoothstep(b, 0.86, 1.0)
  if (isSc2ZergKind(kind)) return b < 0.82 ? 0 : T.MathUtils.smoothstep(b, 0.82, 1.0)
  return b < 0.48 ? 0 : T.MathUtils.smoothstep(b, 0.48, 0.96)
}

export function sc2ChassisHeading(e) {
  if (e.kind === 'ore' || e.kind === 'sc2_mineral') return e.id * 1.725
  if (e.kind === 'sc2_geyser') return 0
  if (D[e.kind]?.building && e.kind !== 'turret' && !e.uprooted) return sc2BuildingFacingYaw(e.kind)
  if (
    e.kind === 'sc2_siege_tank' || e.kind === 'sc2_siege_tank_sieged' ||
    e.kind === 'sc2_cyclone' || e.kind === 'sc2_thor' || e.kind === 'sc2_liberator_ag' || e.kind === 'scx_hero_cinder'
  ) {
    return Math.PI / 2 - (e.hullAngle ?? e.angle)
  }
  return Math.PI / 2 - e.angle
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

function isSc2HiddenPassMaterial(mat) {
  const m = Array.isArray(mat) ? mat[0] : mat
  if (!m) return false
  const nm = m.name || ''
  // M3 non-standard engine passes (DIS_ heat-refraction distortion pancakes under CommandCenter/Barracks/Factory/Starport,
  // VOL_ volume spheres, CREP/STBM terrain bakes) export without maps as synthetic `Material_<mrefIdx>`.
  if (!m.map && !m.emissiveMap && /^Material_\d+$/.test(nm)) return true
  // Untextured M3 helper additive/dissolve shells (`ghost.glb` Standard_7, `medivac.glb` Standard_16, `warpgate_death.glb` Material #0)
  if (
    !m.map &&
    !m.emissiveMap &&
    !m.normalMap &&
    (m.userData?.sc2Additive || (m.userData?.sc2Dissolve && /^Material\s*#\d+/i.test(nm)))
  ) {
    return true
  }
  // Flat baked terrain splat cards (`Splat_Reactor` on `terran_build`, etc.) & shadow-only helper shells
  if (/^(splat_|shadowonly)/i.test(nm)) return true
  return false
}

const _dummyTransparentDecal = (() => {
  const t = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, T.RGBAFormat)
  t.wrapS = T.ClampToEdgeWrapping
  t.wrapT = T.ClampToEdgeWrapping
  t.flipY = false
  t.needsUpdate = true
  return t
})()

const _sc2DecalUniforms = {
  terran: Object.assign(texture(_dummyTransparentDecal), {mergeable: false}),
  protoss: Object.assign(texture(_dummyTransparentDecal), {mergeable: false}),
}

const _sc2SharedTimeUniform = uniform(0)

function scaleNormalMap(mat, s) {
  if (!mat.normalMap) return
  const signY = (mat.normalScale?.y ?? 1) < 0 ? -1 : 1
  mat.normalScale = new T.Vector2(s, s * signY)
}

function extractEvioSphereLayer(mat, sourceMat) {
  const evioBright = Number(sourceMat.userData?.sc2Evio ?? 0)
  const evioTex = evioBright > 0.01 ? (mat.sheenColorMap ?? null) : null
  if (mat.sheenColorMap !== undefined) mat.sheenColorMap = null
  if (mat.sheen !== undefined) mat.sheen = 0
  return evioTex ? {tex: evioTex, bright: evioBright} : null
}

function attachCrystalShader(mat, evioLayer = null, rimStrength = 0.48, cacheTag = 'res') {
  const groundSeam = cacheTag === 'mineral'
  const specMap = mat.specularColorMap ?? null
  const vGroundY = groundSeam ? varying(positionLocal.y.mul(length(modelWorldMatrix[0].xyz)), 'vSc2GroundY') : null

  if (groundSeam) {
    mat.colorNode = Fn((_, builder) => {
      if (builder.material?.isShadowPassMaterial) return vec4(1.0)
      const c = safeMaterialColor()
      const minSeam = smoothstep(-0.20, 1.35, vGroundY)
      return vec4(c.rgb.mul(mix(vec3(0.44, 0.58, 0.80), vec3(1.0), minSeam)), c.a)
    })()
  }

  mat.emissiveNode = Fn(() => {
    let e = safeMaterialEmissive()
    if (evioLayer) {
      const reflV = reflect(positionViewDirection.negate(), normalView)
      const evioUv = clamp(reflV.xy.mul(vec2(0.5, -0.5)).add(0.5), vec2(0.02), vec2(0.98))
      const evioCol = texture(evioLayer.tex, evioUv).rgb
      const evioMask = specMap ? texture(specMap, uv()).a : float(1.0)
      e = e.add(evioCol.mul(evioMask.mul(evioLayer.bright * 0.85)))
    }
    const crysFres = pow(float(1.0).sub(clamp(abs(dot(normalView, positionViewDirection)), 0.0, 1.0)), 2.5)
    e = e.add(vec3(0.18, 0.76, 1.0).mul(crysFres.mul(rimStrength)))
    if (groundSeam) {
      e = e.mul(mix(float(0.62), float(1.0), smoothstep(-0.20, 1.35, vGroundY)))
    }
    return e
  })()
}

function compileResourceMaterial(sourceMat, kind) {
  const mat = safeCloneMaterial(sourceMat)
  const evioLayer = extractEvioSphereLayer(mat, sourceMat)
  if (kind === 'sc2_mineral' || kind === 'carry_mineral') {
    mat.transparent = false
    mat.opacity = 1
    mat.depthWrite = true
    mat.roughness = mat.roughnessMap ? 1.0 : 0.14
    mat.metalness = mat.metalnessMap ? 1.0 : 0.08
    mat.envMap = null
    mat.envMapIntensity = 1.35
    scaleNormalMap(mat, 1.65)
    if (mat.emissiveMap) {
      mat.emissive.setHex(0xffffff)
      mat.emissiveIntensity = 0.64
    } else if (mat.emissive) {
      mat.emissive.setHex(0x0a3882)
      mat.emissiveIntensity = 0.32
    }
    attachCrystalShader(mat, evioLayer, 0.46, kind === 'carry_mineral' ? 'carry' : 'mineral')
    return mat
  }
  if (kind === 'sc2_geyser') {
    if (sourceMat.userData?.sc2Additive) {
      mat.transparent = true
      mat.depthWrite = false
      mat.blending = T.AdditiveBlending
      mat.opacity = 0.68
      mat.toneMapped = false
      mat.side = T.DoubleSide
      return mat
    }
    if (sourceMat.transparent) {
      mat.transparent = true
      mat.depthWrite = false
      mat.blending = T.NormalBlending
      mat.side = T.DoubleSide
      return mat
    }
    mat.envMap = null
    mat.envMapIntensity = 0.62
    scaleNormalMap(mat, 1.18)
    if (typeof mat.specularIntensity === 'number') {
      mat.specularIntensity = Math.min(mat.specularIntensity, 1.05)
    }
    if (mat.specularColor) {
      mat.specularColor.setRGB(
        Math.min(mat.specularColor.r, 1.05),
        Math.min(mat.specularColor.g, 1.05),
        Math.min(mat.specularColor.b, 1.05),
      )
    }
    if (mat.emissiveMap) {
      mat.emissive.setHex(0xffffff)
      mat.emissiveIntensity = 1.15
    }
    // Building-style black ground-seam contact occlusion crease on the bottom 0..4.5 world units of geyser cones & rocks
    const vGeyserY = varying(positionLocal.y.mul(length(modelWorldMatrix[0].xyz)), 'vSc2GeyserY')
    mat.colorNode = Fn((_, builder) => {
      if (builder.material?.isShadowPassMaterial) return vec4(1.0)
      const c = safeMaterialColor()
      const geyserSeam = smoothstep(-0.3, 4.5, vGeyserY)
      return vec4(c.rgb.mul(mix(float(0.18), float(1.0), geyserSeam)), c.a)
    })()
    return attachBattleWeatherCoat(mat, {structure: true, scenery: true, snowWeight: 0.52, wetWeight: 0.9, groundDust: 0.25})
  }
  return mat
}

function evalPiecewiseCurve(pts, t, fallback) {
  if (!pts?.length) return fallback
  if (t <= pts[0][0]) return pts[0][1]
  const last = pts[pts.length - 1]
  if (t >= last[0]) return last[1]
  for (let i = 1; i < pts.length; i++) {
    const [t0, v0] = pts[i - 1]
    const [t1, v1] = pts[i]
    if (t <= t1 + 1e-5) {
      const u = t1 <= t0 + 1e-5 ? 0 : (t - t0) / (t1 - t0)
      return v0 + (v1 - v0) * u
    }
  }
  return last[1]
}

function buildDissolveUvTsl(spec) {
  const tx = spec.uvTiling?.[0] ?? 1
  const ty = spec.uvTiling?.[1] ?? 1
  const ox = spec.uvOffset?.[0] ?? 0
  const oy = spec.uvOffset?.[1] ?? 0
  const rz = spec.uvRotZ ?? 0
  const cosR = Math.cos(rz)
  const sinR = Math.sin(rz)
  const baseUv = uv(spec.uvSource === 1 ? 1 : 0)
  const centered = baseUv.sub(0.5).mul(vec2(tx, ty))
  return vec2(
    centered.x.mul(cosR).sub(centered.y.mul(sinR)),
    centered.x.mul(sinR).add(centered.y.mul(cosR)),
  ).add(vec2(0.5 + ox, 0.5 + oy))
}

function collectGltfTextures(scene) {
  const out = []
  const seen = new Set()
  const addTex = (t, isDissolve = false) => {
    if (!t || !t.isTexture || seen.has(t)) return
    seen.add(t)
    if (isDissolve) {
      t.wrapS = T.RepeatWrapping
      t.wrapT = T.RepeatWrapping
    }
    out.push(t)
  }
  scene?.traverse(node => {
    if (!node.isMesh) return
    const mats = Array.isArray(node.material) ? node.material : [node.material]
    for (const m of mats) {
      if (!m) continue
      const hasDis = Boolean(m.userData?.sc2Dissolve)
      addTex(m.map)
      addTex(m.normalMap)
      addTex(m.metalnessMap)
      addTex(m.roughnessMap)
      addTex(m.emissiveMap)
      addTex(m.aoMap, hasDis)
      addTex(m.specularColorMap)
      addTex(m.sheenColorMap)
    }
  })
  return out
}

// WebGPURenderer reads `material.maskNode` directly for both shadow maps and depth prepass,
// so no separate GLSL `MeshDepthMaterial` is needed for dissolve cutouts.
function createSc2DissolveDepthMaterial() {
  return null
}

const zergTissueFieldTsl = Fn(([p, t]) => {
  const uvA = vec2(p.x.mul(1.15).add(p.y.mul(0.58)), p.z.mul(1.15).sub(p.y.mul(0.47)))
  const uvB = vec2(p.z.mul(0.92).sub(p.y.mul(0.61)), p.x.mul(0.92).add(p.y.mul(0.53)))
  const w1 = sc2Noise21Tsl(uvA.add(vec2(0.0, t.mul(0.045))))
  const w2 = sc2Noise21Tsl(uvB.mul(2.15).add(vec2(w1.mul(1.55), w1.mul(-1.25))))
  const ridge = float(1.0).sub(abs(w2.mul(2.0).sub(1.0)))
  const cell = sc2Noise21Tsl(uvA.mul(3.75).add(vec2(w2.mul(1.05), w1.mul(0.95))))
  return clamp(ridge.mul(ridge).mul(0.56).add(cell.mul(0.44)), 0.0, 1.0)
})

function upgradeZergToPhysicalMaterial(mat) {
  return ensureNodeMaterial(mat, 'physical')
}

const _sc2AddEmisColorRef = uniform(new T.Color(1, 1, 1)).onObjectUpdate(({material}, self) => {
  if (material?.sc2AddEmisColor) self.value.copy(material.sc2AddEmisColor)
  else self.value.setRGB(1, 1, 1)
})
const _sc2AdditiveNodeCache = new Map()

function applyHeroProjection(mat,map,projection) {
  // Campaign texture stores the hologram's contrast in the green channel.
  // The unmodified cutscene material was nearly black above the field truck.
  const signal = map ? texture(map).g.max(0).pow(.36) : float(.3)
  const rim = float(1).sub(abs(normalView.z)).pow(2)
  const lines = sin(positionLocal.y.mul(150)).mul(.18).add(.82)
  const key = dot(normalView,vec3(-.37,.56,.74)).max(0).pow(1.4)
  mat.colorNode = vec3(projection.r,projection.g,projection.b)
    .mul(signal.mul(.92).add(rim.mul(.20)).add(key.mul(.72)).add(.055)).mul(lines)
}

function compileAdditiveMaterial(sourceMat, team = 0, kind = '') {
  // Unlit, strictly additive emission has no directional face shading or
  // depth writes. Keep both faces in a single draw. Normal-alpha surfaces,
  // refraction, cloaks and layered streaks retain their ordered passes.
  if (kind === 'sc2_probe') {
    return new MeshBasicNodeMaterial({
      map: sourceMat.emissiveMap ?? sourceMat.map ?? null,
      color: 0x38b8ff,
      transparent: true,
      opacity: 0.92,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: T.DoubleSide, forceSinglePass: true,
    })
  }
  const baseMap = sourceMat.map ?? null
  const emisMap = sourceMat.emissiveMap ?? null
  const isTeamEmissive = Boolean(sourceMat.userData?.sc2TeamEmissive)
  const tint = TEAM_COLORS[team] ?? TEAM_COLORS[0]
  const nm = (sourceMat.name || '').toLowerCase()
  const mapName = (baseMap?.name || emisMap?.name || '').toLowerCase()
  const isHexPortal = nm === 'material #022' || nm.startsWith('technohex') || mapName.includes('tronhex')

  const emisCol = isTeamEmissive
    ? tint.clone().lerp(new T.Color(0xffffff), 0.22).multiplyScalar(0.95)
    : (sourceMat.emissive ? sourceMat.emissive.clone() : new T.Color(1, 1, 1))
        .multiplyScalar(sourceMat.emissiveIntensity ?? 1.0)
  const hasDualMaps = Boolean(baseMap && emisMap && baseMap !== emisMap)
  const chosenMap = baseMap ?? emisMap ?? null
  const baseCol = baseMap
    ? (sourceMat.color ? sourceMat.color.clone() : new T.Color(1, 1, 1)).multiplyScalar(hasDualMaps ? 0.48 : 0.88)
    : emisCol

  const mat = new MeshBasicNodeMaterial({
    map: chosenMap,
    color: baseCol,
    transparent: true,
    opacity: sourceMat.opacity ?? 1,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide, forceSinglePass: true,
  })

  if (hasDualMaps || isHexPortal) {
    if (hasDualMaps) {
      mat.sc2AddEmisMap = emisMap
      mat.sc2AddEmisColor = emisCol
    }
    const addKey = `${hasDualMaps ? 1 : 0}|${isHexPortal ? 1 : 0}`
    let cNode = _sc2AdditiveNodeCache.get(addKey)
    if (!cNode) {
      cNode = Fn((_, builder) => {
        if (builder.material?.isShadowPassMaterial) return vec4(1.0)
        const c = safeMaterialColor()
        let col = c.rgb
        let alpha = c.a
        if (hasDualMaps) {
          col = col.add(materialReference('sc2AddEmisMap', 'texture').rgb.mul(_sc2AddEmisColorRef))
        }
        if (isHexPortal) {
          const hexPeak = max(col.b, max(col.g, col.r))
          const hexGate = smoothstep(0.42, 0.88, hexPeak)
          col = col.mul(vec3(0.18, 0.78, 1.0)).mul(hexGate.mul(0.72))
          alpha = alpha.mul(hexGate)
        }
        return vec4(col, alpha)
      })()
      _sc2AdditiveNodeCache.set(addKey, cNode)
    }
    mat.colorNode = cNode
  }
  return mat
}

function compileWarpgateSingularityMaterial() {
  const mat = new MeshBasicNodeMaterial({
    color: 0x05163a,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.FrontSide,
  })
  const vLocal = varying(positionGeometry, 'vSc2WgLocal')
  mat.outputNode = Fn(() => {
    const ndv = clamp(dot(normalViewGeometry, positionViewDirection), 0.0, 1.0)
    const voidAlpha = pow(ndv, 1.15).mul(0.94).mul(safeMaterialOpacity())
    const az = atan(vLocal.z, vLocal.x)
    const sw1 = sin(vLocal.y.mul(28.0).sub(_sc2SharedTimeUniform.mul(4.2)).add(az.mul(3.0))).mul(0.5).add(0.5)
    const sw2 = sin(vLocal.y.mul(36.0).add(_sc2SharedTimeUniform.mul(3.4)).sub(az.mul(2.0))).mul(0.5).add(0.5)
    const plasma = pow(sw1.mul(sw2), 2.1)
    const rFw = max(fwidth(ndv).mul(1.6), float(0.045))
    const horizon = float(1.0).sub(smoothstep(0.0, rFw.mul(2.2), abs(ndv.sub(0.38))))
    const inner = float(1.0).sub(smoothstep(0.0, rFw.mul(2.0), abs(ndv.sub(0.76))))
    const deepVoid = vec3(0.006, 0.030, 0.125)
    const cobaltMid = vec3(0.020, 0.18, 0.62)
    const electricCyan = vec3(0.14, 0.80, 1.0)
    const brightCyan = vec3(0.72, 0.97, 1.0)
    let wgCol = mix(cobaltMid, deepVoid, smoothstep(0.20, 0.74, ndv))
    wgCol = wgCol.add(electricCyan.mul(plasma.mul(0.65).mul(smoothstep(0.14, 0.86, ndv))))
    wgCol = mix(wgCol, electricCyan.mul(1.15), horizon.mul(0.82))
    wgCol = mix(wgCol, brightCyan, inner.mul(float(0.52).add(sin(_sc2SharedTimeUniform.mul(6.0)).mul(0.24))))
    const alpha = clamp(voidAlpha.add(horizon.mul(0.38).mul(safeMaterialOpacity())), 0.0, 0.96)
    return vec4(wgCol, alpha)
  })()
  return mat
}

// Three.js r187 WebGPU `skinning()` emits a fixed-length WGSL uniform array
// `array<mat4x4<f32>, skeleton.bones.length>`. Without bucketed padding, every SC2 unit,
// building, and hologram with a distinct bone count compiles a brand-new 55-76 KB Metal PSO
// (plus a separate shadow-pass PSO), causing 100-3500 ms first-appearance freezes.
// 266/267 live SC2 models have <= 160 bones; padding cloned skeletons to [160, 256, 512]
// collapses all SC2 units/buildings/holograms onto a single shared vertex bone-array size
// with zero extra CPU matrix math (override `update()` only evaluates the real bones).
const _SHARED_PAD_BONE = (() => {
  const b = new T.Bone()
  b.name = '__sc2_pad_bone'
  return b
})()
const _SHARED_PAD_INV = new T.Matrix4()
const _SC2_SKEL_OFFSET_MAT = new T.Matrix4()

function padSkeletonForSharing(skeleton) {
  if (!skeleton || skeleton.__sc2Padded) return skeleton
  const realCount = skeleton.bones?.length ?? 0
  if (realCount === 0) return skeleton
  // 208/267 live SC2 models have <= 64 bones (4 KB UBO vs 10 KB for 160); 266/267 have <= 160.
  const bucket = realCount <= 64 ? 64 : realCount <= 160 ? 160 : realCount <= 256 ? 256 : realCount <= 512 ? 512 : realCount
  if (bucket > realCount) {
    const paddedBones = skeleton.bones.slice()
    const paddedInverses = skeleton.boneInverses.slice()
    for (let i = realCount; i < bucket; i++) {
      paddedBones.push(_SHARED_PAD_BONE)
      paddedInverses.push(_SHARED_PAD_INV)
    }
    skeleton.bones = paddedBones
    skeleton.boneInverses = paddedInverses
    const matrices = new Float32Array(bucket * 16)
    for (let i = realCount; i < bucket; i++) {
      const o = i * 16
      matrices[o] = 1
      matrices[o + 5] = 1
      matrices[o + 10] = 1
      matrices[o + 15] = 1
    }
    skeleton.boneMatrices = matrices
    if (skeleton.boneTexture) {
      skeleton.boneTexture.dispose()
      skeleton.boneTexture = null
    }
    skeleton.update = function updatePaddedSkeleton() {
      const bones = this.bones
      const boneInverses = this.boneInverses
      const boneMatrices = this.boneMatrices
      for (let i = 0; i < realCount; i++) {
        const matrix = bones[i] ? bones[i].matrixWorld : _SHARED_PAD_INV
        _SC2_SKEL_OFFSET_MAT.multiplyMatrices(matrix, boneInverses[i])
        _SC2_SKEL_OFFSET_MAT.toArray(boneMatrices, i * 16)
      }
      if (this.boneTexture !== null) {
        this.boneTexture.needsUpdate = true
      }
    }
    skeleton.update()
  }
  skeleton.__sc2Padded = true
  return skeleton
}

// The missile turret is a building. The remaining missile packs are
// rendered as raw GLTFs with the projectile's original skeleton layout.
function isProjectilePack(key) {
  return key.startsWith('missile_') && key !== 'missile_turret' && !key.startsWith('missile_turret_')
}

export function normalizeSkinnedRigs(root) {
  if (!root) return
  // SkeletonUtils.clone creates one skeleton per primitive, even for
  // a single GLTF skin. Only share a palette inside this clone, with
  // identical bone references in the exact same inverse-bind order.
  // Do this before padding, which replaces the inverse array.
  const palettes = []
  root.traverse(node => {
    const skin = node.skeleton
    if (!node.isSkinnedMesh || !skin || skin.__sc2Padded || !skin.bones.length) return
    for (const existing of palettes) {
      if (existing === skin) return
      if (existing.boneInverses !== skin.boneInverses || existing.bones.length !== skin.bones.length) continue
      if (skin.bones.every((bone, i) => bone && bone === existing.bones[i])) {
        node.skeleton = existing
        return
      }
    }
    palettes.push(skin)
  })
  for (const palette of palettes) padSkeletonForSharing(palette)
}

function cloneFieldRig(source, usePlan) {
  const planned = usePlan && cloneActorRig(source, padSkeletonForSharing)
  if (planned) return planned
  const clone = SkeletonUtils.clone(source)
  normalizeSkinnedRigs(clone)
  return clone
}

function releaseSkin(node, released) {
  const skin = node.skeleton
  if (!node.isSkinnedMesh || !skin || released.has(skin)) return
  released.add(skin)
  skin.dispose()
}

export function enablePaddedCulling(node) {
  const geo = node.geometry
  if (!geo) {
    node.frustumCulled = false
    return
  }
  if (!geo.boundingSphere) geo.computeBoundingSphere()
  const bs = geo.boundingSphere
  if (!bs || !Number.isFinite(bs.radius)) {
    node.frustumCulled = false
    return
  }
  if (node.isSkinnedMesh) {
    const padded = bs.clone()
    padded.radius = Math.max(bs.radius * 2.2, bs.radius + 3.5)
    node.boundingSphere = padded
  }
  node.frustumCulled = true
}

// Shared compiled material cache keyed by (sourceMat -> Map<cacheKey, Material>).
// Non-dissolve, non-ghost SC2 unit/building/resource materials are shared across instances
// so spawning 100 units reuses compiled WebGPU/TSL pipelines instead of cloning per entity.
const _compiledMaterialCache = new WeakMap()

// Shadow-pass-safe per-object dissolve parameters: vec3(mid, bright, cutout).
// Lets every SC2 death/build dissolve rig reuse one cached TSL node bundle per
// (sourceMat, team, cloaked, kind) and pool its materials without ever evicting nodeBuilderCache.
function resolveSc2DissolveParams(object, material) {
  if (material?.sc2DissolveParams) return material.sc2DissolveParams
  const objMat = object?.material
  if (Array.isArray(objMat)) {
    for (let i = 0; i < objMat.length; i++) {
      if (objMat[i]?.sc2DissolveParams) return objMat[i].sc2DissolveParams
    }
  } else if (objMat?.sc2DissolveParams) {
    return objMat.sc2DissolveParams
  }
  return null
}

const _sc2DissolveParamsRef = uniform(new T.Vector3(0, 1, 0.015)).onObjectUpdate(({object, material}, self) => {
  const src = resolveSc2DissolveParams(object, material)
  if (src) self.value.copy(src)
  else self.value.set(0, 1, 0.015)
})

const _sc2AllySelfColor = new T.Color().setRGB(0.014, 0.56, 0.34, T.LinearSRGBColorSpace)
const _sc2AllyFriendColor = new T.Color(0xeab308)
const _sc2AllyFoeColor = new T.Color().setRGB(0.78, 0.032, 0.015, T.LinearSRGBColorSpace)

function resolveSc2TeamColor(object, material) {
  let mat = material?.sc2TeamColor ? material : null
  if (!mat) {
    const objMat = object?.material
    if (Array.isArray(objMat)) {
      for (let i = 0; i < objMat.length; i++) {
        if (objMat[i]?.sc2TeamColor) { mat = objMat[i]; break }
      }
    } else if (objMat?.sc2TeamColor) {
      mat = objMat
    }
  }
  if (!mat) return null
  if (fieldAllyColorsActive() && typeof mat.sc2TeamIdx === 'number' && mat.sc2TeamIdx !== 2) {
    const rel = relationForTeam(mat.sc2TeamIdx)
    return rel === 'self' ? _sc2AllySelfColor : rel === 'ally' ? _sc2AllyFriendColor : _sc2AllyFoeColor
  }
  return mat.sc2TeamColor
}

// Materials can be shared by many bases, but each crystal has its own
// match-clock pulse. Unlit objects and non-field previews keep zero gain.
const _nexusRadiance = uniform(0).onObjectUpdate(({object}, self) => {
  self.value = object?.nexusRadiance ?? 0
})

// Liberty ActorData SetTintColor 255,170,170 on Deplete, white on Restore.
// Reservoir state belongs to each instance, including two wells on one team.
const _gasTint = uniform(1).onObjectUpdate(({object}, self) => {
  self.value = object?.sc2GasDepleted ? 170 / 255 : 1
})

const _sc2TeamColorRef = uniform(new T.Color(0x041585)).onObjectUpdate(({object, material}, self) => {
  const src = resolveSc2TeamColor(object, material)
  if (src) self.value.copy(src)
  else self.value.setHex(0x041585)
})

// Shared TSL archetype cache across ALL 80+ SC2 units & structures (non-dissolve, non-evio).
// Collapses ~150 unique 55-76 KB Metal PSOs down to ~10 shared archetype pipelines so building
// a Refinery, Supply Depot, Barracks, Factory, or training new units never stalls WebGPU!
const _sc2ArchetypeNodeCache = new Map()
const _dissolveNodeCache = new WeakMap()
const _instanceMaterialPool = new WeakMap()
const _instancePoolMeta = new WeakMap()
const _teamWhiteScratch = new T.Color(0xffffff)

function disposeSc2Material(m) {
  if (!m || m.userData?.sc2Shared) return
  const poolMeta = _instancePoolMeta.get(m)
  if (poolMeta) {
    let buckets = _instanceMaterialPool.get(poolMeta.sourceMat)
    if (!buckets) {
      buckets = new Map()
      _instanceMaterialPool.set(poolMeta.sourceMat, buckets)
    }
    let list = buckets.get(poolMeta.cacheKey)
    if (!list) {
      list = []
      buckets.set(poolMeta.cacheKey, list)
    }
    if (list.length < (poolMeta.limit ?? 16)) {
      if (!list.includes(m)) list.push(m)
      return
    }
  }
  m.dispose()
}

function evictCompiledMaterialsForSource(sourceMat) {
  if (!sourceMat) return
  releaseShrapnelSource(sourceMat, evictCompiledMaterialsForSource)
  const map = _compiledMaterialCache.get(sourceMat)
  if (map) {
    for (const m of map.values()) m.dispose()
    map.clear()
    _compiledMaterialCache.delete(sourceMat)
  }
  const poolBuckets = _instanceMaterialPool.get(sourceMat)
  if (poolBuckets) {
    for (const list of poolBuckets.values()) {
      for (const m of list) m.dispose()
    }
    poolBuckets.clear()
    _instanceMaterialPool.delete(sourceMat)
  }
  _dissolveNodeCache.delete(sourceMat)
}

function teamLivery(team, kind) {
  const base = TEAM_COLORS[team] ?? TEAM_COLORS[0]
  const hero = SC_HERO_ALL_SPECS[kind]
  return hero?.tint ? base.clone().lerp(new T.Color(hero.tint), hero.hero ? .16 : .37) : base
}

function compileTeamMaterial(sourceMat, team, cloaked = false, kind = '', unique = false) {
  const hasDissolve = Boolean(sourceMat.userData?.sc2Dissolve && sourceMat.aoMap)
  const shareable = !unique && !hasDissolve
  const variantKey = `${team}|${cloaked ? 1 : 0}|${kind}`
  // Team color only flows through uniforms (`_sc2TeamColorRef` / `materialEmissive`), never baked
  // into TSL/WGSL source, so `team=0` and `team=1` share 100% identical node graphs & WebGPU PSOs.
  const nodeKey = `${cloaked ? 1 : 0}|${kind}`
  const cacheKey = shareable ? variantKey : ''
  if (shareable) {
    const bucket = _compiledMaterialCache.get(sourceMat)
    const hit = bucket?.get(cacheKey)
    if (hit) return hit
  }
  const poolableDissolve = hasDissolve && !unique
  if (poolableDissolve) {
    const poolList = _instanceMaterialPool.get(sourceMat)?.get(nodeKey)
    if (poolList?.length) {
      const recycled = poolList.pop()
      const spec = sourceMat.userData.sc2Dissolve
      recycled.sc2DissolveParams.set(spec.initMid ?? 0, spec.initBright ?? 1, spec.cutout ?? 0.015)
      recycled.opacity = cloaked ? 0.36 : (sourceMat.opacity ?? 1)
      const tint = teamLivery(team, kind)
      recycled.sc2TeamColor = tint
      recycled.sc2TeamIdx = team
      if (sourceMat.userData?.sc2TeamEmissive && recycled.emissiveMap && recycled.emissive) {
        recycled.emissive.copy(tint).lerp(_teamWhiteScratch, 0.16)
      }
      return recycled
    }
  }
  const cacheAndReturn = mat => {
    if (mat) {
      setTslMeta(mat, {templateSource: sourceMat, templateVariant: nodeKey})
      if (isGasExtractorKind(kind)) {
        // Wrap after the common surface bundle is cached. All depletion
        // states use the same pipeline and the same compiled node graph.
        mat.outputNode = (mat.outputNode ?? output).mul(vec4(1, _gasTint, _gasTint, 1))
      }
    }
    if (shareable && mat) {
      mat.userData.sc2Shared = true
      let bucket = _compiledMaterialCache.get(sourceMat)
      if (!bucket) {
        bucket = new Map()
        _compiledMaterialCache.set(sourceMat, bucket)
      }
      bucket.set(cacheKey, mat)
    }
    return mat
  }
  if (kind === 'sc2_mineral' || kind === 'sc2_geyser' || kind === 'carry_mineral') {
    return cacheAndReturn(compileResourceMaterial(sourceMat, kind))
  }
  if (kind.startsWith('carry_gas_')) {
    if (sourceMat.userData?.sc2Additive) return cacheAndReturn(compileAdditiveMaterial(sourceMat, team, kind))
    const c = safeCloneMaterial(sourceMat)
    c.envMap = null
    c.envMapIntensity = 0.82
    if (kind === 'carry_gas_protoss' && c.emissive) {
      c.emissive.setHex(0x2eff75)
      c.emissiveIntensity = 0.85
    }
    return cacheAndReturn(c)
  }
  if (
    !cloaked &&
    !sourceMat.map &&
    !sourceMat.emissiveMap &&
    !sourceMat.normalMap &&
    /^Material\s*#0$/i.test((sourceMat.name || '').trim())
  ) {
    return cacheAndReturn(compileWarpgateSingularityMaterial())
  }
  const isAdditive = Boolean(sourceMat.userData?.sc2Additive)
  if (isAdditive && !cloaked && !hasDissolve) {
    return cacheAndReturn(compileAdditiveMaterial(sourceMat, team, kind))
  }
  const isZerg = isSc2ZergKind(kind)
  const isProtoss = isSc2ProtossKind(kind)
  const isTerran = !isZerg && !isProtoss
  const isStructure = Boolean(D[kind]?.building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser')
  const isCrystal = Boolean(sourceMat.userData?.sc2Crystal)
  const nexusCrystal = isCrystal && kind === 'sc2_nexus'

  let mat = safeCloneMaterial(sourceMat)
  const rawEvioLayer = extractEvioSphereLayer(mat, sourceMat)
  const tint = teamLivery(team, kind)
  const hero = SC_HERO_ALL_SPECS[kind]
  if (hero?.tint && mat.color) mat.color.lerp(new T.Color(hero.tint), hero.hero ? .09 : .32)
  if (isZerg && !isAdditive && !isCrystal) {
    mat = upgradeZergToPhysicalMaterial(mat)
  }
  mat.sc2TeamColor = tint
  mat.sc2TeamIdx = team
  const evioLayer = isCrystal ? rawEvioLayer : null
  const isTeamEmissive = Boolean(sourceMat.userData?.sc2TeamEmissive)
  const decalKind = sourceMat.userData?.sc2Decal ?? ''
  const decalNode = decalKind === 'terran'
    ? _sc2DecalUniforms.terran
    : (decalKind === 'protoss' ? _sc2DecalUniforms.protoss : null)
  const teamMetal = isZerg ? 0.01 : (isProtoss ? 0.26 : 0.24)

  if (isAdditive && !cloaked) {
    mat.transparent = true
    mat.blending = T.AdditiveBlending
    mat.depthWrite = false
    mat.toneMapped = false
  } else {
    mat.envMap = null
    if (isCrystal) {
      mat.envMapIntensity = 1.25
      scaleNormalMap(mat, 1.45)
      if (mat.emissiveMap) {
        mat.emissive.setHex(0xffffff)
        mat.emissiveIntensity = 1.25
      }
    } else if (isProtoss) {
      mat.envMapIntensity = 1.08
      scaleNormalMap(mat, 1.08)
      if (mat.emissiveMap) {
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 1.0, 1.35)
      }
    } else if (isZerg) {
      mat.envMapIntensity = 0.86
      scaleNormalMap(mat, 1.28)
      if (mat.emissiveMap) {
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 1.0, 1.25)
      }
    } else {
      mat.envMapIntensity = 0.78
      scaleNormalMap(mat, 1.12)
    }
    if (!isCrystal) {
      if (typeof mat.specularIntensity === 'number') {
        mat.specularIntensity = Math.min(mat.specularIntensity, isZerg ? 1.15 : 1.08)
      }
      if (mat.specularColor) {
        mat.specularColor.setRGB(
          Math.min(mat.specularColor.r, 1.12),
          Math.min(mat.specularColor.g, 1.12),
          Math.min(mat.specularColor.b, 1.12),
        )
      }
    }
    if (isTeamEmissive && mat.emissiveMap) {
      mat.emissive.copy(tint).lerp(new T.Color(0xffffff), 0.16)
      mat.emissiveIntensity = isZerg ? 0.45 : 0.85
    }
  }

  if (cloaked) {
    mat.transparent = true
    mat.opacity = 0.36
    mat.depthWrite = false
  }

  const dissolveSpec = sourceMat.userData?.sc2Dissolve ?? null
  let dissolveState = null
  if (dissolveSpec && mat.aoMap) {
    const dissolveTex = mat.aoMap
    dissolveTex.wrapS = T.RepeatWrapping
    dissolveTex.wrapT = T.RepeatWrapping
    mat.aoMap = null
    const paramsVec = new T.Vector3(
      dissolveSpec.initMid ?? 0,
      dissolveSpec.initBright ?? 1,
      dissolveSpec.cutout ?? 0.015,
    )
    mat.sc2DissolveParams = paramsVec
    dissolveState = {spec: dissolveSpec, params: {value: paramsVec}, tex: dissolveTex}
    mat.userData.sc2DissolveState = dissolveState
    if (poolableDissolve) {
      _instancePoolMeta.set(mat, {sourceMat, cacheKey: nodeKey})
      setTslMeta(mat, {templateSource: sourceMat, templateVariant: nodeKey})
    }
    if ((dissolveSpec.blend ?? 0) >= 1) {
      mat.transparent = true
      mat.depthWrite = false
    }
  }

  const isOpaqueBody = !isAdditive && !sourceMat.transparent && !(sourceMat.alphaTest > 0) && ((dissolveSpec?.blend ?? 0) === 0)
  const isZergWetSac = isZerg && !isAdditive && !isCrystal && Boolean(sourceMat.transparent) && Boolean(mat.normalMap) && mat.isMeshPhysicalNodeMaterial
  const useZergFleshShader = isZerg && !isCrystal && (isOpaqueBody || isZergWetSac)
  if (isOpaqueBody && !isCrystal) {
    if (mat.aoMap && !dissolveState) {
      mat.aoMapIntensity = 0.85
    }
    if (isZerg && mat.isMeshPhysicalNodeMaterial) {
      mat.clearcoat = 0.92
      mat.clearcoatRoughness = 0.10
      mat.ior = 1.46
    }
  } else if (isZergWetSac) {
    mat.roughness = 0.18
    mat.metalness = 0.0
    mat.clearcoat = 0.94
    mat.clearcoatRoughness = 0.068
    mat.ior = 1.44
    mat.envMapIntensity = 0.94
  }

  const cachedDissolveNodes = poolableDissolve
    ? _dissolveNodeCache.get(sourceMat)?.get(nodeKey) ?? null
    : null
  const applyTeamTint = !isCrystal && isOpaqueBody && Boolean(mat.map)
  const canShareArchetype = !dissolveState && !evioLayer && !nexusCrystal
  const bwSnowWeight = isStructure ? (isZerg ? 0.42 : 0.72) : (isZerg ? 0.16 : 0.24)
  const bwWetWeight = isZerg ? 0.72 : 1.0
  const bwGroundDust = isStructure ? (isZerg ? 0.12 : 0.36) : 0.0
  const wantsWeatherCoat = isOpaqueBody && !cloaked && !isCrystal
  const archetypeKey = canShareArchetype
    ? `${isZerg ? 'Z' : isProtoss ? 'P' : 'T'}|${isStructure ? 1 : 0}|${isOpaqueBody ? 1 : 0}|${applyTeamTint ? 1 : 0}|${isZergWetSac ? 1 : 0}|${isCrystal ? 1 : 0}|${isAdditive ? 1 : 0}|${cloaked ? 1 : 0}|${decalKind}|${mat.isMeshPhysicalNodeMaterial ? 1 : 0}|${(useZergFleshShader && mat.specularColorMap) ? 1 : 0}|${(mat.transparent || mat.alphaTest > 0 || mat.alphaMap) ? 1 : 0}|${wantsWeatherCoat ? 1 : 0}`
    : ''
  const cachedNodes = cachedDissolveNodes ?? (archetypeKey ? _sc2ArchetypeNodeCache.get(archetypeKey) ?? null : null)
  if (cachedNodes) {
    mat.colorNode = cachedNodes.colorNode
    mat.roughnessNode = cachedNodes.roughnessNode
    mat.metalnessNode = cachedNodes.metalnessNode
    mat.normalNode = cachedNodes.normalNode
    if (mat.isMeshPhysicalNodeMaterial) {
      mat.clearcoatNormalNode = cachedNodes.clearcoatNormalNode
      mat.clearcoatNode = cachedNodes.clearcoatNode
      mat.clearcoatRoughnessNode = cachedNodes.clearcoatRoughnessNode
    }
    mat.emissiveNode = cachedNodes.emissiveNode
    if (cachedNodes.maskNode) mat.maskNode = cachedNodes.maskNode
    if (cachedNodes.maskShadowNode) mat.maskShadowNode = cachedNodes.maskShadowNode
    if (cachedNodes.opacityNode) mat.opacityNode = cachedNodes.opacityNode
    mat.outputNode = cachedNodes.outputNode
    if (cachedNodes.teamMaskNode) setTslMeta(mat, {teamMaskNode: cachedNodes.teamMaskNode})
    if (cachedNodes.battleWeatherAttached) {
      if (mat.vertexColors) mat.vertexColors = false
      mat.bwParams = new T.Vector4(bwSnowWeight, bwWetWeight, bwGroundDust, isStructure ? 1.0 : 0.0)
      mat.userData.__battleWeatherAttached = true
      setTslMeta(mat, {battleWeatherAttached: true})
    }
    return cacheAndReturn(mat)
  }

  const vLocalPos = varying(positionGeometry, 'vSc2LocalPos')
  if (isOpaqueBody || applyTeamTint || isZergWetSac || dissolveState || isCrystal || evioLayer) {
    const isBlendDissolve = Boolean(dissolveState && (dissolveState.spec.blend ?? 0) >= 1)
    const vDecalUv1 = decalNode ? varying(uv(1), 'vSc2DecalUv1') : null
    const vDissolveUv = dissolveState ? varying(buildDissolveUvTsl(dissolveState.spec), 'vSc2DissolveUv') : null
    const specColorMap = mat.specularColorMap ?? null

    const uTeamColor = applyTeamTint ? _sc2TeamColorRef : null
    const microScale = isStructure ? 22.0 : 38.0
    const zergTissueScale = isStructure ? 9.5 : 18.5
    const zergPulseAmp = (isStructure || isZergWetSac) ? 0.075 : 0.045
    const teamSat = isZerg ? 0.84 : 0.78
    const chipMul = isTerran ? 1.0 : (isProtoss ? 0.32 : 0.0)

    // Shared per-fragment VarNodes so diffuse, fBM micro-grain, paint-wear, and Zerg flesh
    // fields evaluate ONCE per fragment instead of 4x (Terran/Protoss) to 8x (Zerg) across
    // colorNode/roughnessNode/metalnessNode/normalNode/clearcoat/emissiveNode/outputNode.
    const baseSampleVar = safeMaterialColor().toVar('sc2BaseSample')
    const microUv = vec2(vLocalPos.x.add(vLocalPos.y.mul(0.51)), vLocalPos.z.sub(vLocalPos.y.mul(0.413))).mul(microScale)
    const grainVar = sc2Fbm21Tsl(microUv).toVar('sc2Grain')
    const teamDyeConst = applyTeamTint
      ? mix(vec3(0.052, 0.056, 0.062), uTeamColor, teamSat)
      : vec3(0.052, 0.056, 0.062)
    const paintVar = applyTeamTint
      ? Fn(() => {
        const wear = sc2Fbm21Tsl(microUv.mul(2.13).add(vec2(4.7, 9.1)))
        const rawMask = clamp(float(1.0).sub(baseSampleVar.a), 0.0, 1.0)
        const paintCover = smoothstep(0.06, 0.19, rawMask)
        const rawLum = dot(baseSampleVar.rgb, vec3(0.2126, 0.7152, 0.0722))
        const panelTone = clamp(rawLum.mul(float(0.68).add(rawMask.mul(0.92))), 0.0, 1.0)
        const chip = float(chipMul)
          .mul(paintCover)
          .mul(smoothstep(0.70, 0.87, wear))
          .mul(smoothstep(0.32, 0.74, panelTone))
        return vec4(paintCover, panelTone, chip, rawLum)
      })().toVar('sc2Paint')
      : null
    const zergVarA = useZergFleshShader
      ? Fn(() => {
        const zTissue = zergTissueFieldTsl(vLocalPos.mul(zergTissueScale), _sc2SharedTimeUniform)
        const zPulse = float(1.0).add(
          sin(_sc2SharedTimeUniform.mul(2.5).add(vLocalPos.y.mul(4.2)).add(vLocalPos.x.mul(2.1)).add(zTissue.mul(2.4))).mul(zergPulseAmp),
        )
        const zBaseLum = paintVar ? paintVar.w : dot(baseSampleVar.rgb, vec3(0.2126, 0.7152, 0.0722))
        const zAcidMask = smoothstep(0.018, 0.095, baseSampleVar.g.sub(max(baseSampleVar.r.mul(1.02), baseSampleVar.b.mul(1.10))))
        return vec4(zTissue, zPulse, zBaseLum, zAcidMask)
      })().toVar('sc2ZergA')
      : null
    const zergVarB = useZergFleshShader
      ? Fn(() => {
        const zBaseLum = zergVarA.z
        const zAcidMask = zergVarA.w
        let zFleshWet
        if (specColorMap) {
          zFleshWet = materialReference('specularColorMap', 'texture').a
        } else {
          const zRedDom = smoothstep(0.012, 0.075, baseSampleVar.r.sub(baseSampleVar.g.mul(1.12)))
          const zBoneLike = smoothstep(0.19, 0.36, zBaseLum).mul(float(1.0).sub(zRedDom.mul(0.75))).mul(zAcidMask.oneMinus())
          zFleshWet = isZergWetSac ? float(0.94) : clamp(mix(float(0.88), float(0.10), zBoneLike), 0.08, 1.0)
        }
        const zFleshMask = smoothstep(0.24, 0.88, zFleshWet).mul(
          paintVar ? float(1.0).sub(paintVar.x.mul(0.68)) : float(1.0),
        )
        return vec2(zFleshWet, zFleshMask)
      })().toVar('sc2ZergB')
      : null

    const evalSc2Fields = () => ({
      baseSample: baseSampleVar,
      grain: grainVar,
      zTissue: zergVarA ? zergVarA.x : float(0.5),
      zPulse: zergVarA ? zergVarA.y : float(1.0),
      zBaseLum: zergVarA ? zergVarA.z : float(0.2),
      zAcidMask: zergVarA ? zergVarA.w : float(0.0),
      zFleshWet: zergVarB ? zergVarB.x : float(0.0),
      zFleshMask: zergVarB ? zergVarB.y : float(0.0),
      paintCover: paintVar ? paintVar.x : float(0.0),
      panelTone: paintVar ? paintVar.y : float(0.5),
      chip: paintVar ? paintVar.z : float(0.0),
      teamDye: teamDyeConst,
    })

    if (dissolveState) {
      const dMask = texture(dissolveState.tex, vDissolveUv).r
      const dA = dMask.mul(_sc2DissolveParamsRef.y).add(_sc2DissolveParamsRef.x)
      chainMaskNode(mat, dA.greaterThanEqual(_sc2DissolveParamsRef.z))
      if (isBlendDissolve) {
        mat.opacityNode = safeMaterialOpacity().mul(clamp(dA, 0.0, 1.0))
      }
    }

    if (applyTeamTint) {
      setTslMeta(mat, {teamMaskNode: paintVar.x})

      mat.colorNode = Fn((_, builder) => {
        if (builder.material?.isShadowPassMaterial) return vec4(1.0)
        const {baseSample, grain, zTissue, zAcidMask, zFleshMask, paintCover, panelTone, chip, teamDye} = evalSc2Fields()
        const paintShade = clamp(float(0.045).add(pow(panelTone.max(1e-5), 0.82).mul(1.10)), 0.045, 1.04)
        const teamPaint = teamDye.mul(paintShade)
        let rgb = mix(baseSample.rgb, teamPaint, paintCover)
        rgb = mix(rgb, vec3(0.445, 0.397, 0.323).mul(float(0.68).add(panelTone.mul(0.48))), chip.mul(0.84))

        if (useZergFleshShader) {
          const zVeinMod = mix(vec3(0.88, 0.80, 0.84), vec3(1.07, 1.03, 1.04), zTissue)
          rgb = rgb.mul(mix(vec3(float(0.965).add(grain.mul(0.07))), zVeinMod, zFleshMask.mul(zAcidMask.oneMinus()).mul(0.52)))
        } else {
          rgb = rgb.mul(float(0.965).add(grain.mul(0.07)))
        }

        if (decalNode) {
          const inDecal = vDecalUv1.x.greaterThan(0.015)
            .and(vDecalUv1.x.lessThan(0.985))
            .and(vDecalUv1.y.greaterThan(0.015))
            .and(vDecalUv1.y.lessThan(0.985))
          const dec = decalNode.sample(vDecalUv1).level(0)
          const decLum = dot(dec.rgb, vec3(0.3333))
          const decTint = mix(teamDye.mul(1.12), vec3(0.50, 0.47, 0.41), smoothstep(0.05, 0.28, decLum))
          rgb = select(inDecal, mix(rgb, decTint, dec.a.mul(0.68).mul(float(1.0).sub(chip.mul(0.7)))), rgb)
        }

        if (isStructure) {
          const topW = smoothstep(0.02, 1.10, vLocalPos.y)
          if (isZerg) {
            const soilW = float(1.0).sub(smoothstep(0.02, 0.48, vLocalPos.y)).mul(float(0.32).add(zTissue.oneMinus().mul(0.44)))
            rgb = mix(rgb, vec3(0.052, 0.014, 0.036), soilW.mul(0.48))
            rgb = rgb.mul(mix(float(0.76), float(1.0), topW))
          } else {
            const soilW = float(1.0).sub(smoothstep(0.02, 0.44, vLocalPos.y)).mul(float(0.30).add(grain.oneMinus().mul(0.44)))
            rgb = mix(rgb, vec3(0.042, 0.031, 0.024), soilW.mul(0.40))
            rgb = rgb.mul(mix(float(0.74), float(1.0), topW))
          }
        }
        return vec4(rgb, 1.0)
      })()

      mat.roughnessNode = Fn(() => {
        const {grain, zTissue, paintCover, chip} = evalSc2Fields()
        const microR = clamp(safeMaterialRoughness().add((useZergFleshShader ? zTissue : grain).sub(0.5).mul(0.055)), 0.14, 0.94)
        const roughTarget = isZerg
          ? clamp(microR.mul(0.90), 0.24, 0.44)
          : (isProtoss ? clamp(microR.mul(0.90), 0.28, 0.44) : clamp(microR.mul(0.94), 0.38, 0.54))
        return mix(mix(microR, roughTarget, paintCover), float(0.28), chip)
      })()

      mat.metalnessNode = Fn(() => {
        const {paintCover, chip} = evalSc2Fields()
        return mix(mix(safeMaterialMetalness(), float(teamMetal), paintCover), float(0.84), chip)
      })()
    } else if ((isOpaqueBody || isZergWetSac) && !isCrystal) {
      mat.colorNode = Fn((_, builder) => {
        if (builder.material?.isShadowPassMaterial) return vec4(1.0)
        const {baseSample, grain, zTissue, zAcidMask, zFleshMask} = evalSc2Fields()
        let rgb = baseSample.rgb
        if (useZergFleshShader) {
          const zVeinMod = mix(vec3(0.88, 0.80, 0.84), vec3(1.07, 1.03, 1.04), zTissue)
          rgb = rgb.mul(mix(vec3(1.0), zVeinMod, zFleshMask.mul(zAcidMask.oneMinus()).mul(0.48)))
        } else {
          rgb = rgb.mul(float(0.97).add(grain.mul(0.06)))
        }
        if (isStructure && !isZergWetSac) {
          rgb = rgb.mul(mix(float(0.76), float(1.0), smoothstep(0.02, 1.10, vLocalPos.y)))
        }
        return vec4(rgb, baseSample.a)
      })()
    }

    if ((isOpaqueBody || isZergWetSac) && !isCrystal) {
      const computeSurfaceNormal = () => {
        const sc2Px = max(abs(dFdx(positionView.x)), abs(dFdy(positionView.y)))
        const sc2Relief = mix(float(1.0), float(0.34), smoothstep(0.18, 0.56, sc2Px))
        let n = normalize(mix(normalViewGeometry, safeMaterialNormal(), sc2Relief))
        if (useZergFleshShader) {
          const {zTissue, zFleshWet, paintCover} = evalSc2Fields()
          const posDx = dFdx(positionView)
          const posDy = dFdy(positionView)
          const hDx = dFdx(zTissue)
          const hDy = dFdy(zTissue)
          const r1 = cross(posDy, n)
          const r2 = cross(n, posDx)
          const det = dot(posDx, r1)
          const absDet = abs(det)
          const bumpW = zFleshWet
            .mul(float(1.0).sub(paintCover.mul(0.72)))
            .mul(mix(float(0.24), float(0.02), smoothstep(0.12, 0.44, sc2Px)))
          const gradRaw = sign(det).mul(r1.mul(hDx).add(r2.mul(hDy))).div(max(absDet, float(1e-5)))
          const gradLen = length(gradRaw)
          const grad = gradRaw.mul(min(float(1.0), float(1.45).div(max(gradLen, float(1e-4)))))
          const valid = absDet.greaterThan(1e-6).and(bumpW.greaterThan(0.005))
          n = select(valid, normalize(n.sub(grad.mul(bumpW))), n)
        }
        return n
      }
      mat.normalNode = Fn(() => computeSurfaceNormal())()

      if (useZergFleshShader && mat.isMeshPhysicalNodeMaterial) {
        mat.clearcoatNormalNode = Fn(() =>
          normalize(mix(normalViewGeometry, normalView, isZergWetSac ? 0.90 : 0.86)),
        )()

        mat.clearcoatNode = Fn(() => {
          const {zTissue, zAcidMask, zFleshWet} = evalSc2Fields()
          const frostDamp = float(1.0).sub(
            BATTLE_WEATHER_UNIFORMS.uBattleSnow.mul(smoothstep(0.45, 0.88, normalWorld.y)).mul(0.75),
          )
          const wetPool = clamp(zFleshWet.mul(float(0.76).add(zTissue.mul(0.34))).add(zAcidMask.mul(0.18)), 0.0, 1.0)
          return clamp(
            mix(float(0.05), float(isZergWetSac ? 0.96 : 0.94), smoothstep(0.12, 0.84, wetPool)).mul(frostDamp),
            0.04,
            0.96,
          )
        })()

        mat.clearcoatRoughnessNode = Fn(() => {
          const {zTissue, zAcidMask, zFleshWet} = evalSc2Fields()
          const wetPool = clamp(zFleshWet.mul(float(0.76).add(zTissue.mul(0.34))).add(zAcidMask.mul(0.18)), 0.0, 1.0)
          const coatRough = mix(
            float(0.44),
            mix(float(0.165), float(isZergWetSac ? 0.062 : 0.068), smoothstep(0.46, 0.94, wetPool)),
            smoothstep(0.14, 0.72, zFleshWet),
          )
          return clamp(coatRough.sub(zTissue.sub(0.5).mul(0.036)), 0.06, 0.56)
        })()
      }
    }

    if (applyTeamTint || evioLayer || isCrystal) {
      mat.emissiveNode = Fn(() => {
        let e = safeMaterialEmissive()
        if (applyTeamTint) {
          const {paintCover, panelTone, teamDye} = evalSc2Fields()
          e = e.add(teamDye.mul(paintCover.mul(smoothstep(0.08, 0.30, panelTone)).mul(0.025)))
        }
        if (evioLayer) {
          const reflV = reflect(positionViewDirection.negate(), normalView)
          const evioUv = clamp(reflV.xy.mul(vec2(0.5, -0.5)).add(0.5), vec2(0.02), vec2(0.98))
          const evioCol = texture(evioLayer.tex, evioUv).rgb
          const evioMask = specColorMap ? texture(specColorMap, uv()).a : float(1.0)
          e = e.add(evioCol.mul(evioMask.mul(evioLayer.bright * 0.72)))
        }
        if (isCrystal) {
          const crysFres = pow(float(1.0).sub(clamp(abs(dot(normalView, positionViewDirection)), 0.0, 1.0)), 2.5)
          e = e.add(vec3(0.18, 0.76, 1.0).mul(crysFres.mul(0.48)))
          if (nexusCrystal) {
            // Give the crystal itself a luminous core. Retain its normal
            // response and brighter Fresnel edges rather than flattening it.
            const radiance = _nexusRadiance.mul(crysFres.mul(.45).add(.72))
            e = e.add(vec3(.065,.69,1.46).mul(radiance))
          }
        }
        return e
      })()
    }

    if (useZergFleshShader) {
      const sunWorld = normalize(vec3(0.46, 0.78, 0.42))
      mat.outputNode = Fn(() => {
        const base = output
        const {zPulse, zBaseLum, zAcidMask, zFleshMask} = evalSc2Fields()
        const ndl = dot(normalWorld, sunWorld)
        const lit = clamp(ndl, 0.0, 1.0)
        const wrap = clamp(ndl.add(0.52).div(1.52), 0.0, 1.0)
        const term = clamp(wrap.sub(lit), 0.0, 1.0).mul(smoothstep(-0.52, -0.02, ndl))
        const sssCol = mix(vec3(0.46, 0.145, 0.125), vec3(0.38, 0.72, 0.08), zAcidMask)
        const sssAmp = mix(float(0.14), float(0.36), sqrt(clamp(zBaseLum, 0.015, 1.0))).mul(zFleshMask).mul(zPulse)
        const sssAdd = sssCol.mul(term.mul(sssAmp).mul(isZergWetSac ? 0.36 : 0.28))

        const rimThin = pow(float(1.0).sub(clamp(dot(normalView, positionViewDirection), 0.0, 1.0)), 2.8)
        const trans = rimThin.mul(clamp(ndl.mul(0.5).add(0.5), 0.0, 1.0)).mul(zFleshMask).mul(zPulse)
        const transCol = mix(vec3(0.45, 0.165, 0.110), vec3(0.42, 0.80, 0.10), zAcidMask)
        const transAdd = transCol.mul(trans.mul(isZergWetSac ? 0.20 : 0.12))

        const col = base.rgb
          .mul(mix(vec3(1.0), vec3(1.03, 0.94, 0.98), zFleshMask.mul(zAcidMask.oneMinus()).mul(0.24)))
          .add(sssAdd)
          .add(transAdd)
        return vec4(col, base.a)
      })()
    } else if (isAdditive) {
      mat.outputNode = Fn(() => vec4(emissive.add(diffuseColor.rgb.mul(0.45)), diffuseColor.a))()
    }
  }
  if (wantsWeatherCoat) {
    attachBattleWeatherCoat(mat, {
      structure: isStructure,
      snowWeight: bwSnowWeight,
      restPosition: vLocalPos,
      wetWeight: bwWetWeight,
      groundDust: bwGroundDust,
      archetypeKey: archetypeKey ? `sc2:${archetypeKey}` : '',
    })
  }
  const builtBundle = (poolableDissolve || archetypeKey) ? {
    colorNode: mat.colorNode,
    roughnessNode: mat.roughnessNode,
    metalnessNode: mat.metalnessNode,
    normalNode: mat.normalNode,
    clearcoatNormalNode: mat.clearcoatNormalNode ?? null,
    clearcoatNode: mat.clearcoatNode ?? null,
    clearcoatRoughnessNode: mat.clearcoatRoughnessNode ?? null,
    emissiveNode: mat.emissiveNode,
    maskNode: mat.maskNode,
    maskShadowNode: mat.maskShadowNode,
    opacityNode: mat.opacityNode,
    outputNode: mat.outputNode,
    teamMaskNode: getTslMeta(mat).teamMaskNode ?? null,
    battleWeatherAttached: Boolean(mat.userData?.__battleWeatherAttached),
  } : null
  if (archetypeKey && builtBundle) {
    _sc2ArchetypeNodeCache.set(archetypeKey, builtBundle)
  }
  if (poolableDissolve && builtBundle) {
    let nodeBuckets = _dissolveNodeCache.get(sourceMat)
    if (!nodeBuckets) {
      nodeBuckets = new Map()
      _dissolveNodeCache.set(sourceMat, nodeBuckets)
    }
    nodeBuckets.set(nodeKey, builtBundle)
  }
  return cacheAndReturn(mat)
}

// The last few percent of construction use a tinted, transparent version of
// the real building. Keep that pipeline alive between builds, but never share
// its animated opacity between two sites, or tint the finished material.
function acquireWarpSurface(src, team, cloaked, kind, opacity) {
  const cacheKey = `warp|${team}|${cloaked ? 1 : 0}|${kind}`
  const pooled = D[kind]?.building && isSc2ProtossKind(kind)
  const recycled = pooled && _instanceMaterialPool.get(src)?.get(cacheKey)?.pop()
  if (recycled) {
    recycled.opacity = opacity
    const spec = src.userData?.sc2Dissolve
    if (spec && recycled.sc2DissolveParams) {
      recycled.sc2DissolveParams.set(spec.initMid ?? 0, spec.initBright ?? 1, spec.cutout ?? 0.015)
    }
    return recycled
  }
  const mat = compileTeamMaterial(src, team, cloaked, kind, true)
  mat.transparent = true
  mat.opacity = opacity
  mat.depthWrite = false
  if (mat.color) mat.color.lerp(new T.Color(0x52d4ff), 0.45)
  if (mat.emissive) {
    mat.emissive.setHex(0x28a8ff)
    mat.emissiveIntensity = 0.75
  }
  if (pooled) _instancePoolMeta.set(mat, {sourceMat: src, cacheKey, limit: 4})
  return mat
}

// Permanent shared hologram depth-prepass material & pooled hologram shell materials
// so hovering Refinery / Supply Depot / Barracks / Factory never recompiles 31.7 KB PBR PSOs
// or evicts nodeBuilderCache on placement teardown.
const _sharedHoloDepthMat = new MeshBasicNodeMaterial({
  colorWrite: false,
  depthWrite: true,
  depthTest: true,
  side: T.FrontSide,
})
const _holoMatPool = new Map()
const _holoMatPoolKey = new WeakMap()

function compileHologramMaterial(origMat, kind) {
  const isZerg = isSc2ZergKind(kind)
  const isProtoss = isSc2ProtossKind(kind)
  const validEmissive = isProtoss ? 0x09203d : isZerg ? 0x120d0c : 0x0b1410
  const baseOpacity = isProtoss ? 0.58 : 0.56
  const map = origMat?.map ?? null
  const normalMap = origMat?.normalMap ?? null
  const poolKey = `${map ? 1 : 0}|${normalMap ? 1 : 0}`
  const pool = _holoMatPool.get(poolKey)
  let mat = pool?.length ? pool.pop() : null
  if (mat) {
    mat.map = map
    mat.normalMap = normalMap
    mat.color.setHex(0xffffff)
    mat.emissive.setHex(validEmissive)
    mat.emissiveIntensity = 0.16
    mat.opacity = baseOpacity
    mat.userData.validEmissive = validEmissive
    mat.userData.baseOpacity = baseOpacity
    return mat
  }
  // Authentic static SC2 Placement PBR material:
  // - Uses the *Placement.m3's own diffuse (Terran dark military holo green, Protoss blue-cyan holo, Zerg natural organic diffuse)
  // - Uses the *Placement.m3's own normalMap + scene lighting for crisp 3D architectural bevels & creases
  // - Strips UV1 scanline emissiveMap so no sideways/flowing stripes ever appear!
  mat = new MeshStandardNodeMaterial({
    color: 0xffffff,
    map,
    normalMap,
    roughness: 0.52,
    metalness: 0.14,
    envMapIntensity: 0.32,
    emissive: new T.Color(validEmissive),
    emissiveIntensity: 0.16,
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
    depthTest: true,
    depthFunc: T.LessEqualDepth,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: T.FrontSide,
  })
  mat.userData.validEmissive = validEmissive
  mat.userData.baseOpacity = baseOpacity
  _holoMatPoolKey.set(mat, poolKey)
  return mat
}

function releaseHoloMaterial(mat) {
  if (!mat || mat === _sharedHoloDepthMat) return
  const key = _holoMatPoolKey.get(mat)
  if (key) {
    let pool = _holoMatPool.get(key)
    if (!pool) {
      pool = []
      _holoMatPool.set(key, pool)
    }
    if (pool.length < 16) {
      if (!pool.includes(mat)) pool.push(mat)
      return
    }
  }
  mat.dispose()
}

function createSc2HologramRig(gltf, kind, packKey) {
  const holder = new T.Group()
  const cloned = SkeletonUtils.clone(gltf.scene)
  normalizeSkinnedRigs(cloned)
  cloned.scale.setScalar(SC2_SCALE)
  const info = SC2_MODEL_PACKS[packKey]
  if (ALTAR_SPLATS[kind]) {
    cloned.position.y = Math.min(0,-info.minY * SC2_SCALE)
  } else if (info && info.minY < -0.08) {
    cloned.position.y = Math.min(8, -info.minY * SC2_SCALE * 0.35)
  }
  holder.add(cloned)

  const holoMaterials = []
  const meshNodes = []
  cloned.traverse(node => {
    if (node.isMesh) meshNodes.push(node)
  })

  for (const node of meshNodes) {
    const origMat = Array.isArray(node.material) ? node.material[0] : node.material
    if (isSc2HiddenPassMaterial(origMat)) {
      node.visible = false
      node.castShadow = false
      node.receiveShadow = false
      continue
    }
    node.material = _sharedHoloDepthMat
    node.renderOrder = RENDER_ORDER.HOLO_DEPTH_PREPASS
    node.castShadow = false
    node.receiveShadow = false
    node.frustumCulled = false

    const holoMat = compileHologramMaterial(origMat, kind)
    holoMaterials.push(holoMat)

    let holoMesh
    if (node.isSkinnedMesh) {
      holoMesh = new T.SkinnedMesh(node.geometry, holoMat)
      holoMesh.bindMode = node.bindMode
      holoMesh.bind(node.skeleton, node.bindMatrix)
    } else {
      holoMesh = new T.Mesh(node.geometry, holoMat)
    }
    holoMesh.position.copy(node.position)
    holoMesh.quaternion.copy(node.quaternion)
    holoMesh.scale.copy(node.scale)
    holoMesh.renderOrder = RENDER_ORDER.HOLO_SHELL
    holoMesh.castShadow = false
    holoMesh.receiveShadow = false
    holoMesh.frustumCulled = false
    ;(node.parent ?? cloned).add(holoMesh)
  }

  let mixer = null
  const clips = gltf.animations ?? []
  if (clips.length) {
    mixer = new T.AnimationMixer(cloned)
    const stand = chooseClip(clips, ['Stand Placement', 'Stand', 'Stand D', 'Stand Attached', 'Stand Work']) ?? clips[0]
    if (stand) {
      mixer.clipAction(stand).play()
      mixer.update(0)
    }
  }

  let lastInvalid = false
  return {
    root: holder,
    modelRoot: cloned,
    update({dt = 0, opacity = null, invalid = false, scaleRatio = 1}) {
      cloned.scale.setScalar(SC2_SCALE * scaleRatio)
      const invalidChanged = invalid !== lastInvalid
      lastInvalid = invalid
      for (const m of holoMaterials) {
        if (invalidChanged) {
          if (invalid) {
            m.color.setHex(0xff3b2f)
            m.emissive.setHex(0x9e140c)
            m.emissiveIntensity = 0.65
          } else {
            m.color.setHex(0xffffff)
            m.emissive.setHex(m.userData.validEmissive)
            m.emissiveIntensity = 0.16
          }
        }
        m.opacity = opacity !== null ? opacity : m.userData.baseOpacity
      }
      if (mixer && dt > 0) mixer.update(dt)
    },
    dispose() {
      mixer?.stopAllAction()
      for (const m of holoMaterials) releaseHoloMaterial(m)
      holder.removeFromParent()
      holder.clear()
    },
  }
}

function chooseClip(clips, names) {
  for (const exact of names) {
    const hit = clips.find(c => c.name.toLowerCase() === exact.toLowerCase())
    if (hit) return hit
  }
  for (const prefix of names) {
    const hit = clips.find(c => c.name.toLowerCase().startsWith(prefix.toLowerCase()))
    if (hit) return hit
  }
  return null
}

const _glStandOverlayCache = new WeakMap()

function trackMaxDelta(track) {
  const vals = track?.values
  const itemSize = typeof track?.getValueSize === 'function' ? track.getValueSize() : 1
  if (!vals || vals.length <= itemSize) return 0
  let maxD = 0
  for (let i = itemSize; i < vals.length; i++) {
    const d = Math.abs(vals[i] - vals[i % itemSize])
    if (d > maxD) maxD = d
  }
  return maxD
}

function getOrthogonalGlStandClip(modelKey, clips) {
  if (!clips?.length || modelKey === 'marine') return null
  if (_glStandOverlayCache.has(clips)) return _glStandOverlayCache.get(clips)
  const rawGl = clips.find(c => /^glstand(\s+a)?$/i.test((c.name || '').trim()))
  if (!rawGl) {
    _glStandOverlayCache.set(clips, null)
    return null
  }
  const liveOthers = clips.filter(c => {
    if (c === rawGl) return false
    const low = (c.name || '').trim().toLowerCase()
    return !low.startsWith('glstand') &&
      !low.startsWith('glbirth') &&
      !low.startsWith('birth') &&
      !low.startsWith('build') &&
      !low.startsWith('death')
  })
  if (liveOthers.length === 0) {
    _glStandOverlayCache.set(clips, null)
    return null
  }
  const claimed = new Set()
  for (const oc of liveOthers) {
    for (const tr of oc.tracks) {
      if (trackMaxDelta(tr) > 0.65) claimed.add(tr.name)
    }
  }
  const kept = rawGl.tracks.filter(tr => trackMaxDelta(tr) > 0.02 && !claimed.has(tr.name))
  if (!kept.length) {
    _glStandOverlayCache.set(clips, null)
    return null
  }
  const overlay = new T.AnimationClip(`${rawGl.name}__overlay`, rawGl.duration, kept)
  const entry = {clip: overlay, rawName: rawGl.name}
  _glStandOverlayCache.set(clips, entry)
  return entry
}

// Marauder's side-specific ready clips only contain the waist and legs.
// Match the upper-body breathing cycle to the side stance period. Never
// rescale the source tracks shared with the ordinary suit.
const marauderReady = new WeakMap()
function marauderReadyClip(stance, clips) {
  if (marauderReady.has(stance)) return marauderReady.get(stance)
  const base = clips.find(c => c.name === 'Stand Ready')
  if (!base || base === stance) return stance
  const used = new Set(stance.tracks.map(t => t.name))
  const upper = base.tracks.filter(t => !used.has(t.name))
    .map(t => t.clone().scale(stance.duration / base.duration))
  const ready = new T.AnimationClip(stance.name, stance.duration, [...stance.tracks, ...upper])
  marauderReady.set(stance, ready)
  return ready
}

function selectClipCandidates(modelKey, entity, transition = null, mirrorSide = null) {
  const build = entity.build ?? 1
  if (build < 0.999 && D[entity.kind]?.building && entity.kind !== 'sc2_mineral' && entity.kind !== 'sc2_geyser') {
    if (entity.started === false) {
      const full = selectClipCandidates(modelKey, {
        ...entity,
        build: 1,
        started: true,
        order: 'idle',
        queue: undefined,
        activeGas: false,
        activeWorkers: 0,
        workers: 0,
        powered: true,
      })
      return {key: 'ghost:' + full.key, names: ['Stand Placement', ...full.names], instant: true}
    }
    if (isSc2ProtossKind(entity.kind)) {
      const full = selectClipCandidates(modelKey, {
        ...entity,
        build: 1,
        started: true,
        order: 'idle',
        queue: undefined,
        activeGas: false,
        activeWorkers: 0,
        workers: 0,
        powered: true,
      })
      return {key: 'protoss_warp:' + full.key, names: full.names, instant: true}
    }
    if (build < 0.25) {
      return {key: 'build_a', names: ['Build A Start', 'Build A Stand', 'Stand'], loopNames: ['Build A Stand', 'Stand'], instant: true}
    }
    if (build < 0.50) {
      return {key: 'build_b', names: ['Build B Start', 'Build B Stand', 'Stand'], loopNames: ['Build B Stand', 'Stand'], instant: true}
    }
    if (build < 0.75) {
      return {key: 'build_c', names: ['Build C Start', 'Build C Stand', 'Stand'], loopNames: ['Build C Stand', 'Stand'], instant: true}
    }
    return {key: 'build_d', names: ['Build D Stand Jump', 'Build D Start', 'Build C Stand', 'Stand'], loopNames: null, once: true, instant: true}
  }
  if (build < 0.999 && !D[entity.kind]?.building && isSc2ProtossKind(entity.kind)) {
    return {
      key: 'unit_warp_stand',
      names: ['Stand', 'Stand 01', 'Stand Ready', 'GLstand', 'GLstand A'],
      freezeStart: true,
      instant: true,
    }
  }
  if (modelKey === 'zealot' && entity.spell === 'Charge') {
    return {key:'zealot_charge',names:['Walk Spell','Walk']}
  }
  if (modelKey === 'medivac' && entity.afterburning) {
    return {key:'medivac_turbo',names:['Spell B','Walk'],loopNames:[entity.moving?'Walk':'Stand']}
  }
  if (modelKey === 'medivac' && entity.healingTarget != null) {
    return {key:'medivac_heal',names:['Stand Work Start','Stand Work'],loopNames:['Stand Work']}
  }
  if (sc2HasAmbushBurrow(entity.kind)) {
    if (entity.spell === 'Burrow' || entity.spell === 'Unburrow') {
      return {key:'ambush_'+entity.spell,names:[entity.spell,entity.spell+' 01'],once:true,instant:true,asDuration:.7}
    }
    if (entity.burrowed) {
      // Zergling, Hydralisk and Queen end Burrow in their underground
      // pose, without a separate Stand Burrow clip.
      return modelKey==='baneling' || modelKey==='ravager' || modelKey==='roach' || modelKey==='ultralisk'
        ? {key:'ambush_idle',names:['Stand Burrow'],instant:true}
        : {key:'ambush_hold',names:['Burrow'],scrubProgress:.999,instant:true}
    }
  }
  if (modelKey === 'void_ray' && entity.prismatic && !entity.firing && !entity.moving) {
    return {key:'void_ray_powered',names:['Stand Channel','Stand']}
  }
  if (entity.spell) {
    return {key: 'spell:' + entity.spell, names: [entity.spell, 'Spell A', 'Spell', 'Attack']}
  }

  if (entity.kind === 'sc2_mineral') {
    // SC2 ActorData.xml: Level 3 (full 100%) = Stand D (or bind pose); Level 2 = Stand C; Level 1 = Stand B; Level 0 (depleted stubs) = Stand A!
    const maxHp = entity.maxHp ?? D.sc2_mineral.hp
    const frac = (entity.hp ?? maxHp) / Math.max(1, maxHp)
    if (frac > 0.75) return {key: 'min_d', names: ['Stand D', 'Stand D 01', 'Stand']}
    if (frac > 0.50) return {key: 'min_c', names: ['Stand C', 'Stand C 01']}
    if (frac > 0.25) return {key: 'min_b', names: ['Stand B', 'Stand B 01']}
    return {key: 'min_a', names: ['Stand A']}
  }
  if (entity.kind === 'sc2_geyser') {
    // Open uncovered Vespene Geyser stays in its full-height twin-chimney bind pose (NEVER play Cover!)
    return {key: 'geyser_open', names: []}
  }

  const isWorker = isSc2WorkerKind(entity.kind) || entity.kind === 'sc2_mule'
  if (isWorker) {
    const carrying = (entity.cargo ?? 0) > 0 || (entity.gasCargo ?? 0) > 0
    if (entity.spell) {
      return {key: 'spell:' + entity.spell, names: [entity.spell, 'Work', 'Attack']}
    }
    if (entity.moving) {
      return carrying
        ? {key: 'walk_gather', names: ['Walk Gather', 'Walk']}
        : {key: 'walk', names: ['Walk', 'Walk 01']}
    }
    if (entity.firing) {
      return {key: 'attack', names: ['Attack', 'Work']}
    }
    if (entity.work || entity.gathering) {
      if (entity.kind === 'sc2_mule') {
        return {key:'worker_active', names:['Stand Work Start','Stand Work'], loopNames:['Stand Work']}
      }
      return {key: 'worker_active', names: ['Work', 'Stand Work', 'Stand Work 01', 'Attack', 'Stand Gather']}
    }
    if (entity.kind === 'sc2_mule' && transition?.workStopped) {
      return {key:carrying?'stand_gather':'stand', names:['Stand Work End','Stand'], loopNames:['Stand']}
    }
    if (carrying) {
      return {key: 'stand_gather', names: ['Stand Gather', 'Stand']}
    }
    return {key: 'stand', names: ['Stand', 'Stand 01']}
  }

  const working = entity.order === 'harvest' || entity.order === 'build' || entity.order === 'repair' ||
    !!entity.research || (entity.queue?.length ?? 0) > 0 ||
    (modelKey === 'bunker' && (entity.cargoCount ?? 0) > 0)

  // Active timed unit & building transformations (Siege Tank, Viking, Hellion/Hellbat, Liberator, Warp Prism, CC, Hatchery, Spire)
  if (entity.morphTarget) {
    const mp = entity.morphProgress ?? 0
    switch (entity.morphTarget) {
      case 'sc2_siege_tank_sieged':
        return {key: 'tank_morph_to_siege', names: ['Morph Start'], morphDuration: 2.2, morphProgress: mp, once: true, instant: true}
      case 'sc2_siege_tank':
        return {key: 'tank_morph_to_tank', names: ['Morph End'], morphDuration: 2.0, morphProgress: mp, once: true, instant: true}
      case 'sc2_viking_assault':
        return {key: 'viking_morph_to_assault', names: ['Morph Start'], morphDuration: 1.8, morphProgress: mp, once: true, instant: true}
      case 'sc2_viking_fighter':
        return {key: 'viking_morph_to_fighter', names: ['Morph End'], morphDuration: 1.8, morphProgress: mp, once: true, instant: true}
      case 'sc2_hellbat':
        return {key: 'hellion_morph_to_bat', names: ['Stand Morph Start', 'Morph Start'], morphDuration: 2.0, morphProgress: mp, once: true, instant: true}
      case 'sc2_hellion':
        return {key: 'hellbat_morph_to_hellion', names: ['Stand Morph End', 'Morph End'], morphDuration: 2.0, morphProgress: mp, once: true, instant: true}
      case 'sc2_liberator_ag':
        return {key: 'lib_morph_to_ag', names: ['Stand Work Start', 'Cover Start'], morphDuration: 2.0, morphProgress: mp, once: true, instant: true}
      case 'sc2_liberator':
        return {key: 'lib_morph_to_aa', names: ['Stand Work End', 'Cover End'], morphDuration: 1.5, morphProgress: mp, once: true, instant: true}
      case 'sc2_warp_prism_phasing':
        return {key: 'wp_morph_to_phase', names: ['Stand Work Start'], morphDuration: 1.1, morphProgress: mp, once: true, instant: true}
      case 'sc2_warp_prism':
        return {key: 'wp_morph_to_trans', names: ['Stand Work End'], morphDuration: 1.1, morphProgress: mp, once: true, instant: true}
      case 'sc2_orbital_command':
        return {key: 'cc_morph_oc', names: ['Morph B', 'Stand B'], scrubProgress: mp}
      case 'sc2_planetary_fortress':
        return {key: 'cc_morph_pf', names: ['Morph A', 'Stand A'], scrubProgress: mp}
      // Both gates share the full rig. ActorData starts Morph / Morph End
      // when the order starts and clears it at the completion tick.
      case 'sc2_warpgate':
        return {key: 'gateway_to_warp', names: ['Morph','Stand Superior'], scrubProgress: mp, instant: true}
      case 'sc2_gateway':
        return {key: 'warp_to_gateway', names: ['Morph End','Stand'], scrubProgress: mp, instant: true}
      case 'sc2_lair':
        return mp >= 0.84
          ? {key: 'hatch_morph_lair_end', names: ['Morph End A', 'Stand B'], loopNames: ['Stand B']}
          : {key: 'hatch_morph_lair', names: ['Morph Start A', 'Stand Morph A'], loopNames: ['Stand Morph A', 'Stand B']}
      case 'sc2_hive':
        return mp >= 0.84
          ? {key: 'lair_morph_hive_end', names: ['Morph End B', 'Stand C'], loopNames: ['Stand C']}
          : {key: 'lair_morph_hive', names: ['Morph Start B', 'Stand Morph B'], loopNames: ['Stand Morph B', 'Stand C']}
      case 'sc2_greater_spire':
        return {key: 'spire_morph_gs', names: ['Morph', 'Stand Work'], scrubProgress: mp}
    }
  }

  switch (modelKey) {
    // CASC ActorData.xml: OrbitalCommand = AnimGroup B (Comsat dish); PlanetaryFortress = AnimGroup A (Ibiks cannons)
    case 'orbital_command':
      if (entity.flying) {
        if (entity.moving) return {key: 'oc_fly_walk', names: ['Fly Walk B', 'Fly Stand B', 'Fly Walk']}
        return transition?.liftOff
          ? {key: 'oc_fly_stand', names: ['Fly Start B', 'Fly Stand B'], loopNames: ['Fly Stand B', 'Stand B']}
          : {key: 'oc_fly_stand', names: ['Fly Stand B', 'Stand B']}
      }
      if (working) return {key: 'oc_work', names: ['Stand Work B', 'Stand B']}
      return transition?.landed
        ? {key: 'oc_stand', names: ['Fly End B', 'Stand B'], loopNames: ['Stand B', 'Stand']}
        : {key: 'oc_stand', names: ['Stand B', 'Stand']}
    case 'planetary_fortress':
      if (entity.firing) return {key: 'pf_atk', names: ['Attack', 'Stand A']}
      return working
        ? {key: 'pf_work', names: ['Stand Work A', 'Stand A']}
        : {key: 'pf_stand', names: ['Stand A', 'Stand']}
    case 'command_center':
      if (entity.flying) {
        if (entity.moving) return {key: 'cc_fly_walk', names: ['Fly Walk', 'Fly Stand']}
        return transition?.liftOff
          ? {key: 'cc_fly_stand', names: ['Fly Start', 'Fly Stand'], loopNames: ['Fly Stand', 'Stand']}
          : {key: 'cc_fly_stand', names: ['Fly Stand', 'Stand']}
      }
      if (working) return {key: 'cc_work', names: ['Stand Work', 'Stand']}
      return transition?.landed
        ? {key: 'cc_stand', names: ['Fly End', 'Stand'], loopNames: ['Stand']}
        : {key: 'cc_stand', names: ['Stand']}
    case 'tech_lab':
    case 'reactor':
      return working
        ? {key: 'addon_work', names: ['Stand Attached Work', 'Stand Attached']}
        : {key: 'addon_stand', names: ['Stand Attached', 'Stand Attached Start']}
    case 'supply_depot':
      return transition?.morphedFrom === 'supply_depot_lowered'
        ? {key: 'depot_up', names: ['Unburrow', 'Stand'], loopNames: ['Stand', 'Stand 01']}
        : {key: 'depot_up', names: ['Stand', 'Stand 01']}
    case 'supply_depot_lowered':
      return transition?.morphedFrom === 'supply_depot'
        ? {key: 'depot_low', names: ['Burrow', 'Stand Burrow'], loopNames: ['Stand Burrow', 'Stand']}
        : {key: 'depot_low', names: ['Stand Burrow', 'Burrow', 'Stand']}
    case 'refinery':
    case 'extractor':
    case 'assimilator': {
      const hasGas = (entity.reserve ?? 2250) > 0
      const pumping = !!entity.activeGas || (entity.activeWorkers ?? entity.workers ?? 0) > 0
      if (!hasGas) return {key: 'gas_depleted', names: ['Stand B', 'Stand D', 'GLstand']}
      // ExtractAnim retimes each Work to 1.981s. Assimilator Stand D has
      // no skeletal keys in the source, so its idle pose is the bind pose.
      return pumping
        ? {key:'gas_work', names:['Work D','Work D 01','Stand D'], asDuration:1.981}
        : {key:'gas_stand', names:['Stand D','GLstand'], bindPose:true}
    }
    case 'engineering_bay':
      return {key: 'ebay', names: ['Stand Work', 'Fly Stand']}
    case 'bunker':
      if (working) return {key: 'bunker_occupied', names: ['Stand Work Start', 'Stand'], once: true}
      return transition?.workStopped
        ? {key: 'bunker_stand', names: ['Stand Work End', 'Stand'], loopNames: ['Stand']}
        : {key: 'bunker_stand', names: ['Stand']}
    case 'liberator_ag':
      return entity.firing
        ? {key: 'lib_ag_atk', names: ['Attack A', 'Stand Work']}
        : {key: 'lib_ag_stand', names: ['Stand Work', 'Cover']}
    case 'widow_mine':
      if (entity.burrowed) {
        return entity.firing
          ? {key: 'wm_fire', names: ['Spell A', 'Burrow Stand']}
          : {key: 'wm_burrow', names: ['Burrow Stand', 'Burrow 01']}
      }
      break
    case 'siege_tank_sieged':
      return entity.firing
        ? {key: 'sieged_fire', names: ['Attack']}
        : {key: 'sieged_idle', names: ['Attack'], freezeStart: true}
    case 'siege_tank':
      if (entity.firing) return {key: 'tank_atk', names: ['Attack']}
      if (entity.moving) return {key: 'tank_walk', names: ['Walk']}
      return {key: 'tank_stand', names: ['Stand Start', 'Stand Left', 'Stand Right']}
    case 'viking_assault':
      if (entity.firing) return {key: 'va_atk', names: ['Attack']}
      if (entity.moving) return {key: 'va_walk', names: ['Walk']}
      return {key: 'va_stand', names: ['Stand 01', 'Stand Ready', 'Stand Start']}
    // Zerg compound morphs & burrowers
    case 'hatchery':
      return working
        ? {key: 'hatch_work', names: ['Stand Work', 'Stand']}
        : {key: 'hatch_stand', names: ['Stand']}
    case 'lair':
      return working
        ? {key: 'lair_work', names: ['Stand Work B', 'Stand B', 'Stand']}
        : {key: 'lair_stand', names: ['Stand B', 'Stand']}
    case 'hive':
      return working
        ? {key: 'hive_work', names: ['Stand Work C', 'Stand C', 'Stand B']}
        : {key: 'hive_stand', names: ['Stand C', 'Stand B']}
    case 'lurker_burrowed':
      return entity.firing
        ? {key: 'lk_atk', names: ['Attack Burrow', 'Burrow']}
        : {key: 'lk_idle', names: ['Attack Burrow', 'Burrow'], freezeStart: true}
    case 'spine_crawler':
    case 'spore_crawler':
      if (entity.uprooted) {
        return entity.moving
          ? {key: 'crawler_walk', names: ['Walk', 'Walk A', 'Stand']}
          : {key: 'crawler_up_stand', names: ['Stand']}
      }
      return entity.firing
        ? {key: 'crawler_atk', names: ['Attack', 'Attack Burrow 01', 'Stand Burrow']}
        : {key: 'crawler_stand', names: ['Stand Burrow', 'Stand']}
    case 'creep_tumor':
      return entity.tumorSpent
        ? {key: 'tumor_spent', names: ['Cover', 'Stand']}
        : {key: 'tumor_active', names: ['Stand', 'Cover']}
    case 'overlord':
      if (entity.generatingCreep && !entity.moving) {
        return {key: 'ov_creep', names: ['Stand Work', 'Stand']}
      }
      break
    case 'egg':
      return {key: 'egg_work', names: ['Stand Work', 'Stand']}
    // Protoss compound morphs & power state
    case 'gateway':
      if (entity.powered === false) return {key: 'gw_unpow', names: ['Stand Unpowered', 'Stand']}
      if (working) return {key: 'gw_work', names: ['Stand Work Start', 'Stand Work'], loopNames: ['Stand Work', 'Stand']}
      return transition?.workStopped
        ? {key: 'gw_stand', names: ['Stand Work End', 'Stand'], loopNames: ['Stand']}
        : {key: 'gw_stand', names: ['Stand']}
    case 'warpgate':
      if (entity.powered === false) return {key: 'wg_unpow', names: ['Stand Unpowered', 'Stand Superior']}
      if (working) {
        return {
          key: 'wg_work',
          names: ['Stand Superior Work Start', 'Stand Superior Work'],
          loopNames: ['Stand Superior Work', 'Stand Superior'],
        }
      }
      return transition?.workStopped
        ? {key: 'wg_stand', names: ['Stand Superior Work End', 'Stand Superior'], loopNames: ['Stand Superior', 'Morph End', 'Stand']}
        : {key: 'wg_stand', names: ['Stand Superior', 'Morph End', 'Stand']}
    case 'warp_prism':
      return entity.moving
        ? {key: 'wp_walk', names: ['Walk', 'Stand']}
        : {key: 'wp_stand', names: ['Stand']}
    case 'warp_prism_phasing':
      return {key: 'wp_phase', names: ['Stand Work', 'Stand']}
    default:
      if (entity.powered === false && D[entity.kind]?.building) {
        return {key: 'prot_unpow', names: ['Stand Unpowered', 'Stand']}
      }
      break
  }

  if (D[entity.kind]?.building) {
    if (entity.flying) {
      if (entity.moving) return {key: 'fly_walk', names: ['Fly Walk', 'Fly Stand', 'Walk', 'Stand']}
      return transition?.liftOff
        ? {key: 'fly_stand', names: ['Fly Start', 'Fly Stand'], loopNames: ['Fly Stand', 'Stand']}
        : {key: 'fly_stand', names: ['Fly Stand', 'Stand']}
    }
    if (entity.firing) {
      return {key: 'attack', names: ['Attack', 'Attack 01', 'Attack Superior', 'Stand']}
    }
    if (working) {
      return {key: 'bldg_work', names: ['Stand Work Start', 'Stand Work', 'Work', 'Stand'], loopNames: ['Stand Work', 'Work', 'Stand']}
    }
    if (transition?.landed) {
      return {key: 'stand', names: ['Fly End', 'Stand'], loopNames: ['Stand', 'Stand 01', 'GLstand']}
    }
    if (transition?.workStopped) {
      return {key: 'stand', names: ['Stand Work End', 'Stand', 'Stand 01', 'GLstand'], loopNames: ['Stand', 'Stand 01', 'GLstand']}
    }
    return {key: 'stand', names: ['Stand', 'Stand 01', 'GLstand']}
  }
  // Stutter-step right-click Move immediately cuts Backswing into Walk (zero skating!)
  if (entity.moving && modelKey !== 'battlecruiser') {
    if ((modelKey === 'camp_civilian' || modelKey === 'camp_civilian_female') && (entity.moveRate ?? 1) > 1.2) {
      return {key: 'walk_fast', names: ['Walk Fast', 'Walk', 'Walk Slow']}
    }
    return {key: 'walk', names: ['Walk', 'Walk A', 'Walk Slow', 'Fly Walk']}
  }
  if (entity.firing) {
    if (mirrorSide) {
      return {key: 'attack_mirror_' + mirrorSide, names: [mirrorSide === 'left' ? 'Attack Left' : 'Attack Right']}
    }
    if (entity.aimAir) {
      return {key: 'attack_air', names: ['Attack Superior', 'Attack', 'Attack 01', 'Attack A']}
    }
    return {key: 'attack', names: ['Attack', 'Attack 01', 'Attack Right', 'Attack A', 'Spell']}
  }
  if (entity.moving) return {key: 'walk', names: ['Walk', 'Walk A', 'Walk Slow', 'Fly Walk']}
  if (entity.scriptAnim) {
    const sa = entity.scriptAnim
    const base = sa.split(/\s+/)[0]
    return {key: 'script:' + sa, names: [sa, base, 'Fidget 01', 'Fidget', 'Stand Work', 'Stand']}
  }
  if (working) return {key: 'work', names: ['Stand Gather', 'Work', 'Stand Work', 'Gather', 'Stand']}
  // CActorUnit Abil.attack.ReadyStart -> holds rifle aimed at shoulder during weapon cooldown!
  if (entity.combatReady && mirrorSide) {
    const ready = mirrorSide === 'left' ? 'Stand Left Ready' : 'Stand Right Ready'
    return {key: 'stand_mirror_' + mirrorSide, names: [ready, 'Stand Ready', 'Stand'], sideReady: true}
  }
  if (entity.combatReady) return {key: 'stand_ready', names: ['Stand Ready', 'Stand 01', 'Stand', 'GLstand', 'GLstand A']}
  return {key: 'stand', names: ['Stand', 'Stand 01', 'Stand Ready', 'GLstand', 'GLstand A']}
}

const DEATH_TYPE_TO_ACTOR_KEY = {
  normal: 'Normal',
  blast: 'Blast',
  fire: 'Fire',
  disintegrate: 'Disintegrate',
  eviscerate: 'Eviscerate',
  silentkill: 'Silentkill',
  electrocute: 'Electrocute',
  eat: 'Eat',
  squish: 'Squish',
  under_construction: 'UnderConstruction',
  timeout: 'Timeout',
  salvage: 'Salvage',
}

const tmpVec = new T.Vector3()
const _CLIP_04A_WALK = Object.freeze({key: 'walk', names: ['Walk']})
const _CLIP_04A_STAND = Object.freeze({key: 'pod_stand', names: ['Stand']})
const _CLIP_ANVIL_WALK = Object.freeze({key: 'walk', names: ['Walk']})
const _CLIP_ANVIL_GUARD = Object.freeze({key: 'anvil_guard', names: ['Stand']})
const _CLIP_MARAUDER_FREEZE = Object.freeze({key: 'walk', names: ['Stand'], freezeStart: true})
const _CLIP_FIDGET_A = Object.freeze({key: 'fidget', names: ['Stand 01', 'Fidget', 'Stand']})
const _CLIP_FIDGET_B = Object.freeze({key: 'fidget', names: ['Fidget', 'Stand 01', 'Stand']})
const _sc2TransitionScratch = {morphedFrom: '', liftOff: false, landed: false, workStopped: false}

class Sc2ActorView {
  root = new T.Group()
  contactDecal = false
  #modelKey
  #kind
  #mixer = null
  #glStandMixer = null
  #glStandRawName = ''
  #clips = []
  #activeAction = null
  #activeKey = ''
  #preparedMorph = null
  #coverAction = null
  #lastTime = null
  #offscreenDt = 0
  #wasInView = true
  #cloaked = false
  #team = 0
  #baseY = 0
  #modelRoot = null
  #fallback = null
  #disposed = false
  #sourceMaterials = new WeakMap()
  #turretBone = null
  #turretYaw = 0
  #weaponNodes = []
  #weaponCursor = 0
  #barrels = null
  #lightSockets = null
  #damageNodes = []
  #nextDamageFireAt = 0
  #dying = false
  #activeDeathRoot = null
  #modelRootTouchedByDeath = false
  #pooled = false
  #factory = null
  #lastShielded = false
  #mirrorPlate = null
  #mirrorEquipped = false
  #lowBack = false
  #anvil = false
  #version
  #laser = null
  #suitBody = null
  #marauderWeight = null
  #pendingAbsorb = null
  #muzzleHolder = null
  #muzzleMixer = null
  #muzzleClips = []
  #muzzleTimer = 0
  #deathExtra = null
  #idleSeeded = false
  #idleSeconds = 0
  #fidgetUntil = 0
  #fidgetCount = 0
  #ghostMode = 'none'
  #ghostOpacity = 1
  #lastEntity = null
  #stageLoopClip = null
  #stageLoopRemain = 0
  #hardpointNode = null
  #targetSocket = null
  #selectWeapon = null
  #releaseWeapon = null
  #tentacle = null
  #carryKey = ''
  #carryHolder = null
  #carryMixer = null
  #buildRigKey = ''
  #buildRigClipKey = ''
  #buildRigHolder = null
  #buildLightSockets = null
  #buildRigMixer = null
  #buildRigGlMixer = null
  #buildRigAction = null
  #buildRigClips = []
  #buildRigDissolves = []
  #buildRigLoopClip = null
  #buildRigLoopRemain = 0
  #protossWarpCtrl = null
  #wasWarpingIn = false
  #unitWarpCtrl = null
  #wasUnitWarpingIn = false
  #placementRig = null
  #placementRigKey = ''
  #workToolNodes = []
  #workToolCursor = 0
  #smokeBones = []
  #smokeCursor = 0
  #nextSmokeAt = 0
  #nextProbeOrbAt = 0
  #groundSplat = null
  #lastGroundFit = null
  #mineralRockMesh = null
  #mineralRockSharedGeo = true
  #mineralSpurMesh = null
  #mineralSpurSharedGeo = true
  #justMorphedFrom = ''
  #wasFlying = null
  #wasWorking = null
  #campaign = null
  #lastFireAt = -Infinity
  #lastTimeSeconds = 0

  constructor(modelKey, kind, team, resolvedGltf, assetPromise, factory, onReady, initialEntity = null, lowBack = false) {
    this.#lowBack = lowBack
    if (HERO_RIGS[modelKey] && !D[kind]?.building) this.#campaign = new CampaignMotion(modelKey)
    if (this.#campaign || campaignPrototype(kind)) {
      const scale = campaignScale(kind,'sc2:'+modelKey)
      const height = (SC2_MODEL_PACKS[modelKey]?.maxY ?? 1) * SC2_SCALE * scale
      this.bounds = {maxY:Math.max(14,height),radius:D[kind]?.r ?? 16}
    }
    this.#version = suitVersion(initialEntity)
    this.#anvil = this.#version === '03'
    if (lowBack) this.soles = () => this.#marauderWeight?.soles() ?? []
    this.#modelKey = modelKey
    this.#kind = kind
    this.#team = team
    this.#factory = factory
    this.#lastEntity = initialEntity
    // Align with FirebatView & MarineView: rely on real 2048² directional shadows, no fake dark circular blob pad
    this.contactDecal = false
    this.root.name = 'sc2.' + modelKey
    this.#ensureGroundSplat(initialEntity)

    if (resolvedGltf) {
      this.#mount(modelKey, kind, resolvedGltf)
      return
    }

    if (initialEntity && !D[kind]?.building && isSc2ProtossKind(kind) && (initialEntity.build ?? 1) < 0.999) {
      this.#syncUnitWarpRig(initialEntity, 0, 0)
    }

    const isBuildingUnderConstruction = Boolean(D[kind]?.building) &&
      kind !== 'sc2_mineral' &&
      kind !== 'sc2_geyser' &&
      (initialEntity?.build ?? 1) < 0.999

    if (isBuildingUnderConstruction) {
      if (initialEntity) {
        // Mount preloaded race foundation OR cached CASC *Placement.m3 hologram on Frame 0!
        this.#syncBuildRig(initialEntity, 0, 0)
      }
      if (!this.#placementRig && !this.#buildRigHolder && initialEntity?.started === false) {
        // Flat translucent placement footprint pad only while first-time placement GLB streams in
        const r = D[kind]?.r ?? 28
        const geo = new T.CylinderGeometry(r * 0.78, r * 0.78, 1.2, 24)
        geo.translate(0, 0.65, 0)
        const mat = new T.MeshBasicMaterial({
          color: 0x24e098,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        })
        this.#fallback = new T.Mesh(geo, mat)
        this.root.add(this.#fallback)
      }
    }

    assetPromise.then(gltf => {
      if (this.#disposed || this.#dying || !gltf || this.#modelRoot) return
      this.#mount(modelKey, kind, gltf)
      onReady?.()
    }).catch(err => {
      if (this.#campaign) console.error('战役英雄模型加载失败', modelKey, err)
      if (this.#lowBack) console.error('Marauder field suit mount failed', err)
    })
  }

  #mount(modelKey, kind, gltf) {
    if (this.#fallback) {
      this.root.remove(this.#fallback)
      this.#fallback.geometry.dispose()
      this.#fallback.material.dispose()
      this.#fallback = null
    }
    const cloned = cloneFieldRig(gltf.scene, !this.#lowBack && !D[kind]?.building)
    const info = SC2_MODEL_PACKS[modelKey]
    cloned.scale.setScalar(SC2_SCALE)
    if (kind === 'sc2_mineral') {
      // Plant >68% of the crystal perimeter directly into bare soil (zero floating skirt / zero encirclement),
      // while staggered split boulders & diagonal cracked slabs interlock across the natural crystal clefts.
      this.#baseY = 0.45
      cloned.position.y = this.#baseY
    } else if (
      ALTAR_SPLATS[kind] && info
    ) {
      this.#baseY = Math.min(0, -info.minY * SC2_SCALE)
      cloned.position.y = this.#baseY
    } else if (
      !this.#campaign && info && info.minY < -0.08 &&
      modelKey !== 'viking_morph' &&
      (!isSc2Kind(kind) || !SC2_TERRAN_STATS[kind].flying)
    ) {
      this.#baseY = Math.min(8, -info.minY * SC2_SCALE * 0.35)
      cloned.position.y = this.#baseY
    }

    let primaryCrystalMat = null
    const damageNodes = []
    this.#lightSockets = new LightSockets(gltf, cloned, node => {
      const nm = node.name || ''
      if (nm === 'Ref_Target' || (nm === 'Ref_Center' && this.#targetSocket?.name !== 'Ref_Target') ||
          (!this.#targetSocket && (nm === 'Ref_Harness' || nm.startsWith('Ref_Target_')))) {
        this.#targetSocket = node
      }
      if (kind === 'sc2_spine_crawler' && nm === 'Attacher' && node.parent?.name === 'Ref_Weapon') {
        this.#tentacle = {node, rest:node.position.clone(), to:new T.Vector3(), born:-Infinity}
      }
      if (nm.startsWith('Ref_Weapon')) this.#weaponNodes.push(node)
      else if (nm === 'Ref_Hardpoint' && !this.#hardpointNode) this.#hardpointNode = node
      else if (nm.startsWith('Ref_Damage') && damageNodes.length < 4) damageNodes.push(node)
      if (
        (kind === 'sc2_scv' || kind === 'sc2_mule') &&
        (nm.startsWith('Star2Part02sparks') || nm === 'Star2Part01glows')
      ) {
        this.#workToolNodes.push(node)
      } else if (kind === 'sc2_probe' && nm === 'Star2Part03gather01') {
        this.#workToolNodes.push(node)
      }
      if (
        (kind === 'sc2_refinery' && nm === 'Star2Part03') ||
        (kind === 'sc2_extractor' && (nm === 'Star2Part03' || nm === 'Star2Part04')) ||
        (kind === 'sc2_assimilator' && nm.startsWith('Star2Part01exhaust')) ||
        (kind === 'sc2_geyser' && (nm === 'Star2Part10big' || nm === 'Star2Part10big02' || nm === 'Star2Part10big03'))
      ) {
        this.#smokeBones.push(node)
      }
      if (!node.isMesh) return
      const orig = node.material
      if (isSc2HiddenPassMaterial(orig)) {
        node.visible = false
        node.castShadow = false
        node.receiveShadow = false
        return
      }
      this.#sourceMaterials.set(node, orig)
      this.#campaign?.tracks?.bind(node,orig.name)
      node.material = Array.isArray(orig)
        ? orig.map(m => compileTeamMaterial(m, this.#team, this.#cloaked, kind))
        : compileTeamMaterial(orig, this.#team, this.#cloaked, kind)
      const firstMat = Array.isArray(node.material) ? node.material[0] : node.material
      if (node.isSkinnedMesh && !this.#lowBack && !D[kind]?.building && firstMat?.userData.sc2Shared && !firstMat.transparent) {
        node.fieldPackable = firstMat
      }
      if (kind === 'sc2_mineral' && !primaryCrystalMat && firstMat) {
        primaryCrystalMat = firstMat
      }
      node.renderOrder = firstMat?.transparent ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
      node.castShadow = !firstMat?.transparent
      node.receiveShadow = true
      enablePaddedCulling(node)
    })

    this.#selectWeapon = weaponSelector(cloned,modelKey,this.#weaponNodes)
    const banks = WEAPON_SOCKETS[modelKey]
    if (banks) {
      this.#barrels = {
        ground: barrelOrder(banks.ground, this.#weaponNodes),
        air: banks.air ? barrelOrder(banks.air, this.#weaponNodes) : null,
        nextGround: 0, nextAir: 0,
      }
      this.#weaponNodes = this.#barrels.ground
    }

    if (this.#lowBack) {
      const field = this.#factory.suitField(this.#version)
      const {body, sockets, mirror, rack} = field.mount(cloned, null, this.#team, this.#cloaked, false, this.#lastEntity?.id)
      this.#sourceMaterials.delete(body)
      this.#suitBody = body
      this.#mirrorPlate = mirror
      this.#marauderWeight = rack ? new MissilePose(rack, SC2_SCALE) : this.#anvil
        ? new AnvilPose(body.skeleton, SC2_SCALE)
        : new MarauderWeight(body.skeleton, SC2_SCALE, field.thorWalk)
      this.#weaponNodes = [sockets.right, sockets.left]
    }

    if (!this.#hardpointNode && (isSc2WorkerKind(kind) || kind === 'sc2_mule')) {
      const fallbackHp = new T.Group()
      fallbackHp.position.set(0, 0.42, 0.38)
      cloned.add(fallbackHp)
      this.#hardpointNode = fallbackHp
    }

    const turretBoneName = TURRET_BONES[modelKey]
    if (turretBoneName) {
      this.#turretBone = cloned.getObjectByName(turretBoneName) ?? null
    }

    if (D[kind]?.building && damageNodes.length > 0 && kind !== 'sc2_mineral' && kind !== 'sc2_geyser') {
      this.#damageNodes = damageNodes
    }

    this.#modelRoot = cloned
    this.root.add(cloned)
    if (kind === 'sc2_mineral') {
      const outcrop = buildMineralHostRockOutcrop(modelKey, null, cloned)
      const rockMesh = new T.Mesh(outcrop.geo, outcrop.mat)
      rockMesh.name = 'sc2.mineral.outcrop'
      rockMesh.renderOrder = RENDER_ORDER.OPAQUE_WORLD
      rockMesh.castShadow = true
      rockMesh.receiveShadow = true
      this.root.add(rockMesh)
      this.#mineralRockMesh = rockMesh
      this.#mineralRockSharedGeo = true

      if (primaryCrystalMat && outcrop.spurGeo) {
        const spurMesh = new T.Mesh(outcrop.spurGeo, primaryCrystalMat)
        spurMesh.name = 'sc2.mineral.spurs'
        spurMesh.renderOrder = RENDER_ORDER.OPAQUE_WORLD
        spurMesh.castShadow = !primaryCrystalMat.transparent
        spurMesh.receiveShadow = true
        this.root.add(spurMesh)
        this.#mineralSpurMesh = spurMesh
        this.#mineralSpurSharedGeo = true
      }

      if (this.#lastGroundFit) {
        const {x, baseY, z, yaw, sample} = this.#lastGroundFit
        this.fitGround(x, baseY, z, yaw, sample)
      }
    }
    this.#clips = gltf.animations ?? []
    if (modelKey === 'scx_hero_mind') this.#clips = abathurClips(this.#clips)
    if (modelKey === 'scx_hero_weaver' || modelKey === 'scx_odin') {
      this.#clips = mechanicalClips(modelKey, this.#clips, gltf.scene)
    }
    if (this.#version === '04A') this.#clips = infantryClips(this.#clips, this.#suitBody.skeleton)
    if (this.#clips.length) {
      this.#mixer = new T.AnimationMixer(cloned)
      if (modelKey === 'marine' || modelKey === 'scx_hero_vow') {
        const coverClip = chooseClip(this.#clips, ['Cover'])
        if (coverClip) {
          this.#coverAction = this.#mixer.clipAction(coverClip)
          this.#coverAction.play()
        }
      }
      const glOverlay = getOrthogonalGlStandClip(modelKey, this.#clips)
      if (glOverlay) {
        this.#glStandMixer = new T.AnimationMixer(cloned)
        this.#glStandRawName = glOverlay.rawName
        const glAct = this.#glStandMixer.clipAction(glOverlay.clip)
        glAct.setLoop(T.LoopRepeat, Infinity)
        glAct.play()
        if (glOverlay.clip.duration > 0.2) {
          glAct.time = ((this.#lastEntity?.id ?? 0) * 0.61) % glOverlay.clip.duration
        }
      }
      // Immediately evaluate the entity's exact current clip (construction / ghost / variant / idle)
      // so compound M3 models & under-construction structures NEVER flash Stand on frame 0!
      const seedEntity = this.#lastEntity ?? {id: 0, kind, build: 1, started: true, hp: D[kind]?.hp, maxHp: D[kind]?.hp}
      this.#applyPrimaryClip(seedEntity, 0, 0, false, true)
      this.#glStandMixer?.update(0)
    }
    const seedForRig = this.#lastEntity ?? {id: 0, kind, build: 1, started: true, hp: D[kind]?.hp, maxHp: D[kind]?.hp}
    this.#syncBuildRig(seedForRig, 0, 0)
    this.#syncUnitWarpRig(seedForRig, 0, 0)
    if (kind === 'sc2_marauder') this.syncMirror(seedForRig.mirrorArmor)
    this.#tryMountMuzzleLaunch()
  }

  #tryMountMuzzleLaunch() {
    if (this.#version === '04A' || this.#anvil || this.#muzzleHolder || !this.#weaponNodes.length || !this.#factory) return
    const dataUnit = sc2DataUnitForKind(this.#kind)
    const wId = dataUnit?.weapons?.[0]?.weapon
    const heroLaunch = heroMuzzle(this.#modelKey)
    const atkActor = heroLaunch ? {launchModelKey:heroLaunch} : wId && !this.#campaign ? sc2AttackActorForWeapon(wId) : null
    if (!atkActor?.launchModelKey) return
    const launchGltf = this.#factory.getResolvedGltf(atkActor.launchModelKey)
    if (!launchGltf) {
      this.#factory.loadGltf(atkActor.launchModelKey).catch(() => {})
      return
    }

    const mClone = SkeletonUtils.clone(launchGltf.scene)
    normalizeSkinnedRigs(mClone)
    if (atkActor.launchModelKey === 'auto_turret_attack_launch') {
      mClone.rotation.y = Math.PI
    }
    mClone.traverse(node => {
      if (!node.isMesh) return
      const orig = node.material
      const makeAdditive = m => compileAdditiveMaterial(m, this.#team, this.#kind)
      node.material = Array.isArray(orig) ? orig.map(makeAdditive) : makeAdditive(orig)
      node.renderOrder = RENDER_ORDER.VFX_PROJECTILE
      node.castShadow = false
      node.receiveShadow = false
      node.frustumCulled = false
    })
    mClone.visible = false
    this.#weaponNodes[0].add(mClone)
    this.#muzzleHolder = mClone
    this.#muzzleClips = launchGltf.animations ?? []
    if (this.#muzzleClips.length) {
      this.#muzzleMixer = new T.AnimationMixer(mClone)
    }
  }

  // Only fire() advances this cursor. Posing, launch VFX and projectile
  // origin must all query the same side, even when read more than once.
  get #marauderSide() { return this.#weaponCursor % 2 ? 'left' : 'right' }

  #weaponSocket() {
    return this.#releaseWeapon ?? this.#mirrorPlate?.muzzles?.[this.#marauderSide] ??
      (this.#weaponNodes.length ? this.#weaponNodes[this.#weaponCursor % this.#weaponNodes.length] : null)
  }

  pulseMuzzle() {
    this.#tryMountMuzzleLaunch()
    if (this.#muzzleHolder) {
      const host = this.#weaponSocket()
      if (host && this.#muzzleHolder.parent !== host) host.add(this.#muzzleHolder)
      this.#muzzleHolder.visible = true
      this.#muzzleTimer = 0.095
      if (this.#muzzleMixer && this.#muzzleClips.length) {
        this.#muzzleMixer.stopAllAction()
        const clip = this.#muzzleClips[this.#weaponCursor % this.#muzzleClips.length]
        const act = this.#muzzleMixer.clipAction(clip)
        act.reset()
        act.setLoop(T.LoopOnce, 1)
        act.clampWhenFinished = true
        act.play()
        this.#muzzleMixer.update(0)
      }
    }
  }

  launchCell(time, event, entity) {
    const rack = this.#marauderWeight?.rack
    if (!rack || !this.#mixer || this.#dying || this.#disposed) return null
    this.#applyPrimaryClip({...entity, podOpen:1, moving:false}, 0, time, false, true)
    return rack.launch(event.podSide, event.podCell, time)
  }

  designate(target, time) {
    const rack = this.#marauderWeight?.rack
    if (!rack || this.#dying || this.#disposed) return
    if (target && !this.#laser) this.#laser = new Designator(this.root)
    this.#laser?.update(rack, target, time)
  }

  // Only a confirmed strike can sample contact and emit sparks. Pose the
  // actual knuckle socket before the first interpolated recovery frame.
  strike(time, side, entity) {
    if (!this.#anvil || this.#dying || !this.#mixer || !this.#marauderWeight) return null
    this.#weaponCursor = side === 'left' ? 1 : 0
    this.#applyPrimaryClip({...entity, moving:false, firing:true,
      anvilSwing:{side,phase:'recovery',progress:0}}, 0, time, false, true)
    return this.muzzleWorld()
  }

  spellRelease(id, time) {
    this.#campaign?.release(id, time)
  }

  fire(time, event) {
    if (this.#anvil || this.#version === '04A') return
    if ((this.#lowBack || this.#mirrorEquipped) && this.#dying) return
    const banks = this.#barrels
    if (banks) {
      // The shot effect, not the target's current pose, determines which
      // weapon actually fired. The legacy style is used only without an ID.
      const air = banks.air && (event?.weaponEffect === 'JavelinMissileLaunchersPersistent' ||
        (!event?.weaponEffect && event?.style === 'missile'))
      this.#weaponNodes = air ? banks.air : banks.ground
      this.#weaponCursor = air ? banks.nextAir++ : banks.nextGround++
    } else {
      this.#weaponCursor++
    }
    this.#releaseWeapon = this.#selectWeapon?.(event,Math.max(0,this.#weaponCursor-1)) ?? null
    this.#lastFireAt = typeof time === 'number' ? time : this.#lastTimeSeconds
    // Pulse recoil animation back to DamagePoint frame on every actual bullet discharge
    if (this.#activeAction && this.#activeKey.startsWith('attack') && !this.#campaign) {
      this.#activeAction.time = 0
    }
    // Shot events precede interpolation. Evaluate the firing forearm at
    // release before the stage samples its moving launch socket.
    if ((this.#lowBack || this.#mirrorEquipped) && this.#mixer) {
      this.#marauderWeight?.fire(this.#marauderSide, this.#lastFireAt)
      this.#applyPrimaryClip({...this.#lastEntity, kind:this.#kind, mirrorArmor:this.#mirrorEquipped,
        firing:true, moving:false, spell:undefined}, 0, this.#lastFireAt, false, true)
      if (!this.#marauderWeight) this.#mixer.update(0)
    }
    this.pulseMuzzle()
  }

  get hasPortStructure() {
    return !this.#dying && !this.#disposed && !this.#pooled && (!this.#cloaked || this.#kind === 'sc2_creep_tumor') &&
      this.#ghostMode === 'none' && !!(this.#modelRoot?.visible || this.#buildRigHolder?.visible)
  }

  get nexusCrystal() {
    if (this.#kind !== 'sc2_nexus' || !this.hasPortStructure) return null
    // Only the crystal primitive of the visible hull, never its team panels.
    return this.#lightSockets?.visiblePart(1, 0, 4) ?? null
  }

  tumorSurface(anchor, out) {
    return this.#kind === 'sc2_creep_tumor' && this.hasPortStructure &&
      this.#lightSockets?.surface(anchor, out)
  }

  // Scaffolding and the finished hull have independent node indices.
  constructionLight(anchor, out) {
    if (!this.#buildLightSockets || !this.hasPortStructure) return false
    return anchor.kind === 'triangle'
      ? this.#buildLightSockets.surface(anchor, out)
      : this.#buildLightSockets.centroid(anchor, out)
  }

  lightAnchor(indices, out) {
    if (!this.#lightSockets || this.#dying || this.#pooled || this.#disposed || this.#cloaked || this.#ghostMode !== 'none') return false
    return this.#lightSockets.centroid(indices, out)
  }

  lightSurface(anchor, out) {
    if (!this.#lightSockets || this.#dying || this.#pooled || this.#disposed || this.#cloaked || this.#ghostMode !== 'none') return false
    return this.#lightSockets.surface(anchor, out)
  }

  get workerRig() { return this.#modelRoot }
  get releaseWeapon() { return this.#weaponSocket() }
  impactWorld(out = new T.Vector3()) {
    if (!this.#targetSocket || this.#dying || this.#disposed || this.#pooled || !this.#modelRoot?.visible) return null
    // Socket matrices already include the entity's fly height and current pose.
    return this.#targetSocket.getWorldPosition(out)
  }
  extendTentacle(point, time) {
    if (!this.#tentacle || this.#dying || this.#disposed || this.#pooled) return
    this.#tentacle.to.copy(point)
    this.#tentacle.born = time
  }
  get abilityRig() { return this.#dying || this.#disposed || this.#pooled ? null : this.#modelRoot }
  get workerAction() { return this.#activeAction }
  get workerBuildRig() { return this.#buildRigHolder }
  get workerBuildKey() { return this.#buildRigKey }
  get workerBuildAction() { return this.#buildRigAction ?? this.#protossWarpCtrl?.phaseAction }
  get workerCargoRig() { return this.#carryHolder?.visible ? this.#carryHolder : null }
  workerCargoPoint(out, rotation) {
    const anchor = this.workerCargoRig ?? this.#hardpointNode
    if (!anchor) return null
    if (rotation) anchor.getWorldQuaternion(rotation)
    return anchor.getWorldPosition(out)
  }

  workToolWorld() {
    if (this.#workToolNodes.length > 0) {
      const node = this.#workToolNodes[(this.#workToolCursor++) % this.#workToolNodes.length]
      node.getWorldPosition(tmpVec)
      return {x: tmpVec.x, y: tmpVec.y, z: tmpVec.z}
    }
    return this.muzzleWorld()
  }

  muzzleWorld() {
    if ((this.#lowBack || this.#mirrorEquipped) && this.#dying) return null
    const node = this.#weaponSocket()
    if (node) {
      node.getWorldPosition(tmpVec)
      return {x: tmpVec.x, y: tmpVec.y, z: tmpVec.z}
    }
    if (this.#modelRoot) {
      this.root.getWorldPosition(tmpVec)
      return {x: tmpVec.x, y: tmpVec.y + (D[this.#kind]?.r ?? 18) * 0.85, z: tmpVec.z}
    }
    return null
  }

  retargetMorph(nextModelKey, nextKind) {
    if (this.#dying || !sharesCompoundMorphMesh(this.#modelKey, nextModelKey)) return false
    this.#justMorphedFrom = this.#modelKey
    this.#modelKey = nextModelKey
    this.#kind = nextKind
    this.#releaseWeapon = null
    if (this.#modelRoot) this.#selectWeapon = weaponSelector(this.#modelRoot,nextModelKey,this.#weaponNodes)
    this.#activeKey = ''
    this.root.name = 'sc2.' + nextModelKey
    this.#factory?.prewarmKind?.(nextKind)
    if (this.#modelRoot) {
      const tb = TURRET_BONES[nextModelKey]
      this.#turretBone = tb ? (this.#modelRoot.getObjectByName(tb) ?? null) : null
      this.#tryMountMuzzleLaunch()
    }
    if (this.#groundSplat) {
      this.#groundSplat.geometry.dispose()
      this.#groundSplat.material.dispose()
      this.root.remove(this.#groundSplat)
      this.#groundSplat = null
      // The replacement projection needs the last terrain fit even if the
      // upgraded building keeps its position, orientation and actor id.
    }
    return true
  }

  absorb(time, side) {
    if (this.#version === '04A' || this.#dying || this.#disposed) return
    if (this.#mirrorPlate && this.#mirrorEquipped) this.#mirrorPlate.absorb(time, side)
    else this.#pendingAbsorb = {time, side}
  }

  syncMirror(equipped) {
    if (this.#kind !== 'sc2_marauder' || this.#version === '04A' || !this.#modelRoot || this.#dying || this.#disposed) return
    if (equipped && !this.#mirrorPlate) {
      this.#mirrorPlate = new ReferencePlates(this.#modelRoot, this.#lastEntity?.id)
    }
    if (this.#mirrorEquipped !== !!equipped) {
      this.#mirrorEquipped = !!equipped
      this.#mirrorPlate?.equip(this.#mirrorEquipped)
    }
    if (equipped && this.#pendingAbsorb) {
      this.#mirrorPlate.absorb(this.#pendingAbsorb.time, this.#pendingAbsorb.side)
    }
    this.#pendingAbsorb = null
  }

  #releaseMirror() {
    this.#pendingAbsorb = null
    const {left, right} = this.#mirrorPlate?.muzzles ?? {}
    if (left && this.#muzzleHolder && (this.#muzzleHolder.parent === left || this.#muzzleHolder.parent === right)) {
      this.#muzzleHolder.visible = false
      this.#muzzleTimer = 0
      this.#muzzleMixer?.stopAllAction()
      this.#weaponNodes[0].add(this.#muzzleHolder)
    }
    this.#mirrorPlate?.dispose?.()
    this.#mirrorPlate = null
  }

  fall(event) {
    this.#laser?.dispose()
    this.#laser = null
    if (event?.subject?.mirrorArmor) this.syncMirror(true)
    // A late live model must not appear over a death rig or a fallback effect.
    this.#dying = true
    const contact = this.#groundSplat
    const contactOpacity = contact?.visible ? contact.material.opacity : 0
    const fadeContact = progress => {
      if (!contact) return
      contact.material.opacity = contactOpacity * Math.max(0, 1 - progress)
      contact.visible = contact.material.opacity > .002
    }
    const cause = event?.cause ?? 'impact'
    const deathType = event?.deathType ?? (cause === 'fire' ? 'fire' : cause === 'explosive' ? 'blast' : 'normal')
    if (this.#campaign) {
      this.#campaign.reset()
      if (this.#modelRoot) {
        this.#modelRoot.position.y = this.#baseY
        this.#modelRoot.rotation.x = 0
      }
    }
    const actorData = fieldActorData(this.#kind, this.#modelKey)
    const deathKey = DEATH_TYPE_TO_ACTOR_KEY[deathType] ?? 'Normal'
    const deathSpec = actorData?.deaths?.[deathKey] ?? actorData?.deaths?.Normal
    const isStructure = Boolean(D[this.#kind]?.building)
    const r = D[this.#kind]?.r ?? 22
    const resolvedFailureSound = deathSpec?.soundKey || (deathType === 'blast' || isStructure ? 'sc2:explode' : undefined)
    const secondaryCollapseSound = (isStructure && r >= 44 && deathType !== 'under_construction' && deathType !== 'salvage')
      ? (isSc2ZergKind(this.#kind) ? 'sc2:zerg_explosion_medium' : isSc2ProtossKind(this.#kind) ? 'sc2:pylon_explode' : 'sc2:terran_explosion_small')
      : undefined

    // 0. Non-combat lifecycle dismantle (Timeout: MULE/Auto-Turret expire; Salvage: Bunker recycle)
    if (deathType === 'timeout' || deathType === 'salvage') {
      this.#disposeCarryPod()
      this.#disposePlacementRig()
      this.#disposeBuildRig()
      this.#disposeUnitWarpRig()
      if (this.#muzzleHolder) this.#muzzleHolder.visible = false
      this.#mixer?.stopAllAction()
      this.#glStandMixer?.stopAllAction()
      const startY = this.#modelRoot ? this.#modelRoot.position.y : 0
      const dur = 0.85
      return {
        skin: this.root,
        fullSequence: true,
        keepColors: true,
        noRupture: true,
        duration: dur,
        failureSound: deathType === 'salvage' ? deathSpec?.soundKey : undefined,
        scale: Math.max(8, r * 0.45),
        impact: 0,
        origin: new T.Vector3(0, 0.8, 0),
        contact: new T.Vector3(0, 0.05, 0),
        update: age => {
          const u = T.MathUtils.clamp(age / dur, 0, 1)
          const sink = u * u * Math.max(12, r * 0.72)
          if (this.#modelRoot) {
            this.#modelRoot.position.y = startY - sink
            const shrink = 1 - u * 0.18
            this.#modelRoot.scale.setScalar(SC2_SCALE * shrink)
          }
          fadeContact(u)
        },
      }
    }

    // 1. Data-driven CActorUnit.DeathArray independent death .m3 model swap
    //    (Normal / Blast / Fire / Disintegrate / Eviscerate / Silentkill / Electrocute / Eat / Squish / UnderConstruction)
    if (actorData?.deaths && this.#factory) {
      const varKeys = deathSpec?.variationModelKeys?.length
        ? deathSpec.variationModelKeys
        : (deathSpec?.modelKey ? [deathSpec.modelKey] : [])
      const pickedModelKey = varKeys.length
        ? varKeys[(event?.subject?.id ?? 0) % varKeys.length]
        : null
      const resolvedDeathKey = (pickedModelKey && this.#factory.getResolvedGltf(pickedModelKey))
        ? pickedModelKey
        : (deathSpec?.modelKey ?? null)
      const deathGltf = resolvedDeathKey ? this.#factory.getResolvedGltf(resolvedDeathKey) : null
      if (deathGltf && gltfHasVisibleMesh(deathGltf.scene)) {
        this.#disposeCarryPod()
        this.#disposePlacementRig()
        this.#disposeBuildRig()
        this.#disposeUnitWarpRig()
        this.#mixer?.stopAllAction()
        this.#glStandMixer?.stopAllAction()
        if (this.#muzzleHolder) this.#muzzleHolder.visible = false
        if (this.#modelRoot) this.#modelRoot.visible = false
        if (this.#fallback) this.#fallback.visible = false

        const {deathRoot, activeDissolves, shrapnelRig: pooledShrapnel} = this.#factory.acquireDeathRig(
          resolvedDeathKey,
          deathGltf,
          this.#team,
          this.#kind,
        )
        // Isolate `deathRoot` + `shrapnelRig` in a dedicated subgroup so `Remains` only wraps
        // the exact precompiled death meshes (skipping hidden `#modelRoot` and `#groundSplat`).
        const deathGroup = new T.Group()
        deathGroup.name = 'sc2.death-group'
        deathRoot.position.y = this.#baseY
        deathGroup.add(deathRoot)
        // Recycled views must also lose the wrapper, not only its contents.
        this.#activeDeathRoot = deathGroup
        this.root.add(deathGroup)
        // Both live mixers have stopped and the wreck owns its own bones.
        // Keep the old tree attached for sockets, cleanup and actor recycling.
        if (!isStructure && !this.#lowBack && !this.#mirrorPlate && !this.#wasUnitWarpingIn &&
            !this.#lastEntity?.morphTarget && !event?.subject?.morphTarget && !this.#justMorphedFrom &&
            this.#modelRoot?.isGroup && this.#modelRoot.parent === this.root) {
          this.#modelRoot.fieldRetiredRig = true
        }
        const useSuit = this.#lowBack && this.#factory.suitField(this.#version)
        let alignArms = null
        if (this.#kind === 'sc2_marauder') {
          const id = event?.subject?.id ?? this.#lastEntity?.id
          const equipped = this.#version !== '04A' && !!(event?.subject?.mirrorArmor ?? this.#mirrorEquipped)
          this.#releaseMirror()
          if (useSuit) {
            const suit = useSuit.mount(deathRoot, null, this.#team, false, true, id)
            this.#mirrorPlate = suit.mirror
            if (suit.rack) {
              const opening = event?.subject?.podOpen ?? this.#marauderWeight?.rack?.opening ?? 0
              const split = deathType === 'eviscerate' || deathType === 'blast'
              // Preserve the pose at impact; let the unpowered struts settle.
              alignArms = (age=0) => suit.rack.update(opening*(1-T.MathUtils.smoothstep(age,.08,.74)), age, !split)
            } else if (deathType !== 'blast' && deathType !== 'eviscerate') alignArms = alignFallArms(suit.body.skeleton)
          } else if (equipped) this.#mirrorPlate = new ReferencePlates(deathRoot, id, true)
          this.#mirrorPlate?.equip(equipped)
          this.#mirrorPlate?.update(this.#lastTimeSeconds)
        }

        const dClips = deathGltf.animations ?? []
        const dMixer = new T.AnimationMixer(deathRoot)
        // Inherit pre-death Combat Shield Cover state (CActorUnit: UnitDeath.Marine; AnimPlaying Cover -> _DeathModel Cover)
        const shielded = event?.subject?.shielded !== undefined ? event.subject.shielded : this.#lastShielded
        const coverClip = chooseClip(dClips, ['Cover'])
        if (coverClip) {
          const covAct = dMixer.clipAction(coverClip)
          covAct.play()
          covAct.setEffectiveWeight(shielded ? 0 : 1)
        }

        let chosen = useSuit ? selectMarauderDeath(dClips, deathType, event?.subject?.id) : null
        if (!useSuit && deathType === 'silentkill') {
          chosen = chooseClip(dClips, ['Death Silentkill'])
        }
        if (!useSuit && !chosen) {
          const variants = dClips.filter(c => {
            const low = c.name.toLowerCase()
            return low !== 'cover' && (deathType === 'silentkill' || low !== 'death silentkill')
          })
          chosen = variants.length
            ? variants[(event?.subject?.id ?? 0) % variants.length]
            : (dClips.find(c => c.name.toLowerCase() !== 'cover') ?? null)
        }
        let act = null
        let clipDur = 1.6
        if (chosen) {
          act = dMixer.clipAction(chosen)
          act.reset()
          act.setLoop(T.LoopOnce, 1)
          act.clampWhenFinished = true
          act.play()
          clipDur = Math.max(0.4, chosen.duration)
        }
        dMixer.update(0)
        alignArms?.()

        // Play authored M3 rigid-body death sequences at 1.0x real-time physics speed (3ds Max 30fps g=9.8m/s^2)
        const playbackRate = 1.0
        const maxActive = isStructure ? 6.2 : ((deathType === 'fire' || deathType === 'disintegrate') ? 4.4 : 4.2)
        const activeCollapseSec = Math.min(clipDur / playbackRate, maxActive)
        const totalLife = activeCollapseSec + 1.5
        const seqName = chosen?.name || 'Death'
        const isResource = this.#kind === 'sc2_mineral' || this.#kind === 'sc2_geyser'
        const shouldBurstShrapnel = !isResource &&
          deathType !== 'silentkill' && deathType !== 'fire' && deathType !== 'disintegrate' &&
          deathType !== 'electrocute' && deathType !== 'eat' && deathType !== 'squish' &&
          deathType !== 'under_construction' &&
          (isStructure || !isBiologicalKind(this.#kind) || deathType === 'blast' || deathType === 'eviscerate' || this.#kind === 'sc2_baneling')
        const buildingMainSec = isStructure
          ? this.#factory.vfx.getBuildingMainDetonationSec(pickedModelKey || deathSpec?.modelKey)
          : undefined
        let shrapnelRig = null
        if (shouldBurstShrapnel) {
          if (pooledShrapnel) {
            const effectiveBurst = buildingMainSec !== undefined
              ? buildingMainSec
              : measureDeathClipBurstSec(resolvedDeathKey, chosen)
            pooledShrapnel.attach(deathGroup, event?.subject?.id ?? 1, effectiveBurst)
            shrapnelRig = pooledShrapnel
          } else {
            const shrapnelSpec = extractAuthenticShrapnelSpec(resolvedDeathKey, deathGltf, chosen, isSc2HiddenPassMaterial)
            shrapnelRig = shrapnelSpec
              ? mountAuthenticDeathShrapnel({
                  parentRoot: deathGroup,
                  spec: shrapnelSpec,
                  team: this.#team,
                  kind: this.#kind,
                  radius: r,
                  isStructure,
                  seed: event?.subject?.id ?? 1,
                  overrideBurstSec: buildingMainSec,
                  compileMaterial: compileTeamMaterial,
                  surfaceHeightAt: this.#factory.surfaceHeightAt,
                })
              : null
          }
        } else if (pooledShrapnel) {
          pooledShrapnel.dispose()
        }
        const syncDissolves = animTime => {
          for (let i = 0; i < activeDissolves.length; i++) {
            const ds = activeDissolves[i]
            const curve = ds.spec.seqs?.[seqName] ?? ds.spec.seqs?.Death ?? null
            const mid = evalPiecewiseCurve(curve?.mid, animTime, ds.spec.initMid ?? 0)
            const br = evalPiecewiseCurve(curve?.bright, animTime, ds.spec.initBright ?? 1)
            ds.params.value.set(mid, br, ds.spec.cutout ?? 0.015)
          }
        }
        syncDissolves(0)
        let sampledDeathTime = 0

        if (deathType === 'fire') {
          this.#deathExtra = this.#factory.vfx.createFireDeathRig(this.root)
        } else if (deathType === 'disintegrate') {
          this.#deathExtra = this.#factory.vfx.createAcidDeathRig(this.root)
        } else if (deathType === 'electrocute') {
          this.#deathExtra = this.#factory.vfx.createElectrocuteDeathRig(this.root)
        }

        const soundTimeline = isStructure
          ? this.#factory.vfx.getBuildingDeathSoundTimeline(
              pickedModelKey || deathSpec?.modelKey,
              this.#kind,
              resolvedFailureSound,
              playbackRate,
            )
          : null

        const keepColors = (!useSuit && deathType === 'fire') || deathType === 'disintegrate' || deathType === 'electrocute'
        return {
          skin: deathGroup,
          fullSequence: true,
          keepColors,
          keepLighting: isStructure,
          noRupture: true,
          duration: totalLife,
          soundTimeline,
          failureSound: resolvedFailureSound,
          landingSound: secondaryCollapseSound,
          scale: Math.max(8, r * 0.55),
          impact: Math.min(0.75, (clipDur / playbackRate) * 0.42),
          origin: new T.Vector3(0, 1.15, 0),
          contact: new T.Vector3(0, 0.05, 0),
          update: age => {
            const animTime = Math.min(age * playbackRate, clipDur)
            // The last pose persists while debris settles and the body
            // fades. Only resample bones and curves if clip time changed.
            if (animTime !== sampledDeathTime) {
              if (act) act.time = animTime
              dMixer.update(0)
              if (activeDissolves.length) syncDissolves(animTime)
              sampledDeathTime = animTime
            }
            alignArms?.(age)
            shrapnelRig?.update(age)
            this.#deathExtra?.update(age, totalLife)
            fadeContact(age / Math.max(0.5, totalLife))
          },
          dispose: () => {
            dMixer.stopAllAction()
            dMixer.uncacheRoot(deathRoot)
            shrapnelRig?.dispose()
            this.#deathExtra?.dispose()
            this.#deathExtra = null
          },
        }
      }
    }

    // 1b. Under-construction collapse when race UC death M3 is particle-only
    //     (Terran scaffolding buckle inside `bdeath_terran_uc_*` or Protoss warp-sphere shatter inside `bdeath_protoss_uc`)
    if (deathType === 'under_construction') {
      this.#modelRootTouchedByDeath = true
      this.#disposeCarryPod()
      this.#disposePlacementRig()
      if (this.#muzzleHolder) this.#muzzleHolder.visible = false
      if (this.#activeAction) this.#activeAction.paused = true
      if (this.#buildRigAction) this.#buildRigAction.paused = true
      const isProtossUc = isSc2ProtossKind(this.#kind)
      const dur = isProtossUc ? 0.52 : 0.78
      const startY = this.#modelRoot ? this.#modelRoot.position.y : 0
      const tiltSign = ((event?.subject?.id ?? 1) % 2 === 0) ? 1 : -1
      return {
        skin: this.root,
        fullSequence: true,
        keepColors: true,
        noRupture: true,
        duration: dur,
        failureSound: resolvedFailureSound,
        scale: Math.max(8, r * 0.5),
        impact: 0,
        origin: new T.Vector3(0, 0.8, 0),
        contact: new T.Vector3(0, 0.05, 0),
        update: age => {
          const u = T.MathUtils.clamp(age / dur, 0, 1)
          const collapse = u * u
          if (isProtossUc) {
            const shrink = Math.max(0.05, 1 - collapse * 0.88)
            if (this.#modelRoot) this.#modelRoot.scale.setScalar(SC2_SCALE * shrink)
            if (this.#buildRigHolder) this.#buildRigHolder.scale.setScalar(SC2_SCALE * (1 + u * 0.35) * (1 - collapse * 0.85))
          } else {
            const sink = collapse * Math.max(16, r * 0.85)
            if (this.#modelRoot) {
              this.#modelRoot.position.y = startY - sink
              this.#modelRoot.rotation.z = tiltSign * collapse * 0.22
              this.#modelRoot.scale.setScalar(SC2_SCALE * (1 - collapse * 0.24))
            }
            if (this.#buildRigHolder) {
              this.#buildRigHolder.position.y = -sink * 0.92
              this.#buildRigHolder.rotation.z = -tiltSign * collapse * 0.18
            }
          }
          fadeContact(u)
        },
      }
    }

    // 2. Fallback: embedded Death clip inside the primary unit/structure GLB (e.g. SpineCrawler)
    if (!this.#mixer || !this.#clips.length) return null
    const specific = deathType === 'fire' ? 'Death Fire' : deathType === 'silentkill' ? 'Death Silentkill' : 'Death'
    const deathClip = chooseClip(this.#clips, [specific,'Death', 'Death Silentkill', 'Flail'])
    if (!deathClip) return null
    this.#modelRootTouchedByDeath = true
    this.#disposeCarryPod()
    this.#disposePlacementRig()
    this.#disposeBuildRig()
    this.#mixer.stopAllAction()
    const act = this.#mixer.clipAction(deathClip)
    act.reset()
    act.setLoop(T.LoopOnce, 1)
    act.clampWhenFinished = true
    act.play()
    const dur = Math.max(0.2, deathClip.duration)
    const totalLife = dur + 1.4
    if (this.#campaign) {
      if (deathType === 'fire' && !/^death fire/i.test(deathClip.name)) this.#deathExtra = this.#factory.vfx.createFireDeathRig(this.root)
      if (deathType === 'disintegrate') this.#deathExtra = this.#factory.vfx.createAcidDeathRig(this.root)
      if (deathType === 'electrocute') this.#deathExtra = this.#factory.vfx.createElectrocuteDeathRig(this.root)
    }
    return {
      skin: this.root,
      fullSequence: true,
      noRupture: true,
      duration: totalLife,
      failureSound: resolvedFailureSound,
      landingSound: secondaryCollapseSound,
      scale: Math.max(8, r * 0.55),
      impact: Math.min(0.75, dur * 0.45),
      origin: new T.Vector3(0, 1.2, 0),
      contact: new T.Vector3(0, 0.05, 0),
      update: age => {
        this.#deathExtra?.update(age, totalLife)
        act.time = Math.min(age, deathClip.duration)
        this.#mixer.update(0)
        fadeContact(age / Math.max(0.5, totalLife))
      },
    }
  }

  #setCloaked(cloaked) {
    if (this.#cloaked === cloaked || !this.#modelRoot) return
    this.#cloaked = cloaked
    if (this.#suitBody) {
      const body = this.#suitBody
      body.material.transparent = cloaked
      body.material.opacity = cloaked ? .36 : 1
      body.material.depthWrite = !cloaked
      body.material.needsUpdate = true
      body.castShadow = !cloaked
      body.renderOrder = cloaked ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
    }
    this.#modelRoot.traverse(node => {
      if (!node.isMesh) return
      const orig = this.#sourceMaterials.get(node)
      if (!orig) return
      if (Array.isArray(node.material)) node.material.forEach(disposeSc2Material)
      else disposeSc2Material(node.material)
      node.material = Array.isArray(orig)
        ? orig.map(m => compileTeamMaterial(m, this.#team, cloaked, this.#kind))
        : compileTeamMaterial(orig, this.#team, cloaked, this.#kind)
      node.castShadow = !cloaked && !node.material.transparent
    })
  }

  #setGhostMode(mode, opacity = 1) {
    if (!this.#modelRoot) return
    if (this.#ghostMode === mode) {
      if (mode !== 'none' && Math.abs(this.#ghostOpacity - opacity) > 0.008) {
        this.#ghostOpacity = opacity
        this.#modelRoot.traverse(node => {
          if (!node.isMesh || !this.#sourceMaterials.has(node)) return
          const mats = Array.isArray(node.material) ? node.material : [node.material]
          for (const m of mats) {
            if (m) m.opacity = opacity
          }
        })
      }
      return
    }
    this.#ghostMode = mode
    this.#ghostOpacity = opacity
    this.#modelRoot.traverse(node => {
      if (!node.isMesh) return
      const orig = this.#sourceMaterials.get(node)
      if (!orig) return
      if (Array.isArray(node.material)) node.material.forEach(disposeSc2Material)
      else disposeSc2Material(node.material)

      const buildMat = src => {
        if (mode === 'protoss_warp') return acquireWarpSurface(src, this.#team, this.#cloaked, this.#kind, opacity)
        const compiled = compileTeamMaterial(src, this.#team, this.#cloaked, this.#kind, mode !== 'none')
        if (mode === 'placement') {
          compiled.transparent = true
          compiled.opacity = opacity
          compiled.depthWrite = false
          if (compiled.color) compiled.color.lerp(new T.Color(0x28f0a0), 0.55)
          if (compiled.emissive) {
            compiled.emissive.setHex(0x16b878)
            compiled.emissiveIntensity = 0.55
          }
        }
        return compiled
      }

      node.material = Array.isArray(orig) ? orig.map(buildMat) : buildMat(orig)
      const firstMat = Array.isArray(node.material) ? node.material[0] : node.material
      node.renderOrder = firstMat?.transparent ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
      node.castShadow = mode === 'none' && !this.#cloaked && !firstMat?.transparent
    })
  }

  #disposeCarryPod() {
    if (!this.#carryHolder) return
    this.#carryMixer?.stopAllAction()
    this.#carryMixer?.uncacheRoot(this.#carryHolder)
    this.#carryMixer = null
    const released = new Set()
    this.#carryHolder.traverse(node => {
      if (!node.isMesh) return
      releaseSkin(node, released)
      if (Array.isArray(node.material)) node.material.forEach(disposeSc2Material)
      else disposeSc2Material(node.material)
    })
    this.#carryHolder.removeFromParent()
    this.#carryHolder = null
    this.#carryKey = ''
  }

  #ensureGroundSplat(entity = null) {
    if (this.#groundSplat || this.#disposed || !this.#factory) return
    if (!D[this.#kind]?.building) return
    let spec
    if (this.#kind === 'sc2_mineral') {
      const outcrop = buildMineralHostRockOutcrop(this.#modelKey, null)
      spec = {tex: outcrop.splatTex, w: outcrop.splatW, d: outcrop.splatD}
    } else {
      spec = this.#factory.getBuildingSplat(this.#kind, entity?.id)
      if (!spec) {
        this.#factory.loadBuildingSplats()
        return
      }
    }
    const mesh = createGroundSplat(spec, this.#modelKey)
    this.root.add(mesh)
    this.#groundSplat = mesh
    if (this.#lastGroundFit) {
      const {x, baseY, z, yaw, sample} = this.#lastGroundFit
      this.fitGround(x, baseY, z, yaw, sample)
    }
    this.#syncGroundContact(entity)
  }

  #syncGroundContact(entity) {
    const mesh = this.#groundSplat
    // Flying clears on touchdown orders before the animated root has
    // descended. Keep the projection on the ground through the last metres.
    const lift = this.root.position.y
    const alpha = computeGroundSplatOpacity(this.#kind, entity?.build ?? 1) *
      (1 - T.MathUtils.smoothstep(lift, 0, 8))
    mesh.visible = !this.#dying && entity?.started !== false && !entity?.flying && !entity?.uprooted && alpha > .004
    if (!mesh.visible) return
    const scale = this.root.scale
    mesh.position.y = -lift / Math.max(.001, scale.y)
    mesh.material.opacity = mesh.groundStrength * alpha
    const fit = this.#lastGroundFit
    if (fit && (fit.sx !== scale.x || fit.sy !== scale.y || fit.sz !== scale.z || fit.yaw !== this.root.rotation.y)) {
      this.fitGround(fit.x, fit.baseY, fit.z, this.root.rotation.y, fit.sample)
    }
  }

  fitGround(x, baseY, z, yaw, sample) {
    if (!sample) return
    const {x:sx,y:sy,z:sz} = this.root.scale
    this.#lastGroundFit = {x, baseY, z, yaw, sample, sx, sy, sz}
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    if (this.#groundSplat) {
      const geo = this.#groundSplat.geometry
      const restXZ = geo.userData.restXZ
      if (restXZ) {
        const pos = geo.attributes.position
        for (let i = 0; i < pos.count; i++) {
          const lx = restXZ[i * 2] * sx
          const lz = restXZ[i * 2 + 1] * sz
          const wx = x + lx * c + lz * s
          const wz = z - lx * s + lz * c
          pos.setY(i, (sample(wx, wz) - baseY + 0.36) / Math.max(.001, sy))
        }
        pos.needsUpdate = true
        geo.computeBoundingSphere()
      }
    }
    const conformTerrainMesh = (mesh, isShared) => {
      if (!mesh) return isShared
      let shared = isShared
      if (shared) {
        const clonedGeo = mesh.geometry.clone()
        clonedGeo.userData.restPos = mesh.geometry.userData.restPos
        mesh.geometry = clonedGeo
        shared = false
      }
      const mGeo = mesh.geometry
      const restPos = mGeo.userData.restPos
      if (restPos) {
        const pos = mGeo.attributes.position
        for (let i = 0; i < pos.count; i++) {
          const lx = restPos[i * 3]
          const ly = restPos[i * 3 + 1]
          const lz = restPos[i * 3 + 2]
          const wx = x + lx * c + lz * s
          const wz = z - lx * s + lz * c
          pos.setY(i, ly + (sample(wx, wz) - baseY))
        }
        pos.needsUpdate = true
        mGeo.computeBoundingSphere()
      }
      return shared
    }
    this.#mineralRockSharedGeo = conformTerrainMesh(this.#mineralRockMesh, this.#mineralRockSharedGeo)
    this.#mineralSpurSharedGeo = conformTerrainMesh(this.#mineralSpurMesh, this.#mineralSpurSharedGeo)
  }

  #syncCarryPod(entity, dt, timeSeconds) {
    if (!this.#hardpointNode || !this.#factory) return
    const wanted = (entity.cargo ?? 0) > 0
      ? 'carry_mineral'
      : (entity.gasCargo ?? 0) > 0
        ? (this.#kind === 'sc2_drone'
          ? 'carry_gas_zerg'
          : this.#kind === 'sc2_probe'
            ? 'carry_gas_protoss'
            : 'carry_gas_terran')
        : ''
    if (!wanted) {
      if (this.#carryHolder) this.#carryHolder.visible = false
      return
    }
    if (this.#carryKey !== wanted) {
      const gltf = this.#factory.getResolvedGltf(wanted)
      if (!gltf) {
        if (this.#carryHolder) this.#carryHolder.visible = false
        this.#factory.loadGltf(wanted).catch(() => {})
        return
      }
      this.#disposeCarryPod()
      const pod = SkeletonUtils.clone(gltf.scene)
      normalizeSkinnedRigs(pod)
      pod.scale.setScalar(1.18)
      pod.traverse(node => {
        if (!node.isMesh) return
        const orig = node.material
        const tune = m => compileTeamMaterial(m, this.#team, false, wanted)
        node.material = Array.isArray(orig) ? orig.map(tune) : tune(orig)
        node.castShadow = !node.material.transparent
        node.receiveShadow = true
        node.frustumCulled = false
      })
      this.#hardpointNode.add(pod)
      this.#carryHolder = pod
      this.#carryKey = wanted
      const clips = gltf.animations ?? []
      if (clips.length) {
        this.#carryMixer = new T.AnimationMixer(pod)
        const stand = chooseClip(clips, ['Stand']) ?? clips[0]
        if (stand) this.#carryMixer.clipAction(stand).play()
      }
    }
    if (this.#carryHolder) {
      this.#carryHolder.visible = true
      if (this.#carryMixer) this.#carryMixer.update(dt)
      if (this.#carryKey === 'carry_gas_protoss') {
        this.#carryHolder.rotation.y = timeSeconds * 2.2
      }
    }
  }

  #disposePlacementRig() {
    if (!this.#placementRig) return
    this.#placementRig.dispose()
    this.#placementRig = null
    this.#placementRigKey = ''
  }

  #ensurePlacementRig() {
    if (!this.#factory) return null
    const info = placementFor(this.#kind)
    const plKey = info?.modelKey ?? this.#modelKey
    const dedicated = info?.dedicated ?? false
    if (this.#placementRig && this.#placementRigKey === plKey) return this.#placementRig
    const gltf = this.#factory.getResolvedGltf(plKey)
    if (!gltf) {
      this.#factory.loadGltf(plKey).catch(() => {})
      return null
    }
    if (this.#fallback) {
      this.root.remove(this.#fallback)
      this.#fallback.geometry.dispose()
      this.#fallback.material.dispose()
      this.#fallback = null
    }
    this.#disposePlacementRig()
    this.#placementRig = createSc2HologramRig(gltf, this.#kind, plKey, dedicated)
    this.#placementRigKey = plKey
    this.root.add(this.#placementRig.root)
    return this.#placementRig
  }

  #disposeBuildRig() {
    if (!this.#buildRigHolder) return
    if (this.#protossWarpCtrl) {
      this.#factory.releaseProtossWarp(this.#protossWarpCtrl)
      this.#protossWarpCtrl = null
    }
    this.#buildRigMixer?.stopAllAction()
    this.#buildRigMixer?.uncacheRoot(this.#buildRigHolder)
    this.#buildRigMixer = null
    this.#buildRigGlMixer?.stopAllAction()
    this.#buildRigGlMixer?.uncacheRoot(this.#buildRigHolder)
    this.#buildRigGlMixer = null
    this.#buildRigAction = null
    this.#buildRigClips = []
    this.#buildRigDissolves = []
    this.#buildRigLoopClip = null
    this.#buildRigLoopRemain = 0
    if (this.#buildRigKey !== 'protoss_build') {
      const released = new Set()
      this.#buildRigHolder.traverse(node => {
        if (!node.isMesh) return
        releaseSkin(node, released)
        if (Array.isArray(node.material)) node.material.forEach(disposeSc2Material)
        else disposeSc2Material(node.material)
        node.customDepthMaterial?.dispose()
      })
    }
    this.#buildLightSockets = null
    this.#buildRigHolder.removeFromParent()
    this.#buildRigHolder = null
    this.#buildRigKey = ''
    this.#buildRigClipKey = ''
  }

  #disposeUnitWarpRig() {
    if (!this.#unitWarpCtrl) return
    this.#unitWarpCtrl.dispose()
    this.#unitWarpCtrl = null
  }

  #syncUnitWarpRig(entity, dt, timeSeconds = 0) {
    if (D[this.#kind]?.building || !isSc2ProtossKind(this.#kind) || !this.#factory) return
    const build = entity.build ?? 1
    if (build >= 0.999) {
      if (this.#wasUnitWarpingIn) {
        this.#wasUnitWarpingIn = false
        const sceneRoot = this.root.parent?.parent
        if (sceneRoot) {
          const wx = this.root.parent?.position?.x ?? this.root.position.x
          const wy = (this.root.parent?.position?.y ?? 0) + this.root.position.y
          const wz = this.root.parent?.position?.z ?? this.root.position.z
          this.#factory.vfx.emitProtossWarpComplete(
            sceneRoot,
            wx,
            wy,
            wz,
            Math.max(20, (D[this.#kind]?.r ?? 18) * 1.15),
            entity.id || 1,
            timeSeconds,
          )
        }
        this.#disposeUnitWarpRig()
        this.#setGhostMode('none', 1)
      }
      return
    }

    this.#wasUnitWarpingIn = true
    if (!this.#unitWarpCtrl) {
      this.#unitWarpCtrl = buildProtossUnitWarpRig(D[this.#kind]?.r ?? 18)
      this.root.add(this.#unitWarpCtrl.holder)
    }
    const u = T.MathUtils.clamp((build - 0.2) / 0.8, 0, 1)
    if (u < 0.92) {
      this.#setGhostMode('protoss_warp', 0.22 + 0.72 * u)
    } else {
      this.#setGhostMode('none', 1)
    }
    this.#unitWarpCtrl.update({
      build,
      dt: entity.halted ? 0 : dt,
      timeSeconds,
      entityId: entity.id,
      root: this.root,
      vfx: this.#factory.vfx,
      radius: D[this.#kind]?.r ?? 18,
    })
  }

  #syncBuildRig(entity, dt, timeSeconds = 0) {
    if (!D[this.#kind]?.building || this.#kind === 'sc2_mineral' || this.#kind === 'sc2_geyser' || !this.#factory) {
      return
    }
    const build = entity.build ?? 1
    const unstarted = build < 0.999 && entity.started === false

    if (unstarted) {
      this.#wasWarpingIn = false
      if (this.#buildRigHolder) this.#disposeBuildRig()
      const holo = this.#ensurePlacementRig()
      if (holo) {
        if (this.#modelRoot) this.#modelRoot.visible = false
        holo.update({dt, opacity: null, invalid: false, scaleRatio: 1})
      } else {
        this.#setGhostMode('placement', 0.28)
        if (this.#modelRoot) {
          this.#modelRoot.visible = true
          this.#modelRoot.scale.setScalar(SC2_SCALE)
        }
      }
      return
    }

    if (build >= 0.999) {
      if (this.#wasWarpingIn && isSc2ProtossKind(this.#kind)) {
        this.#wasWarpingIn = false
        const sceneRoot = this.root.parent?.parent
        if (sceneRoot) {
          const wx = this.root.parent?.position?.x ?? this.root.position.x
          const wy = (this.root.parent?.position?.y ?? 0) + this.root.position.y
          const wz = this.root.parent?.position?.z ?? this.root.position.z
          this.#factory.vfx.emitProtossWarpComplete(sceneRoot, wx, wy, wz, D[this.#kind]?.r ?? 32, entity.id || 1, timeSeconds)
        }
      }
      if (this.#placementRig) this.#disposePlacementRig()
      if (this.#buildRigHolder) this.#disposeBuildRig()
      this.#setGhostMode('none', 1)
      if (this.#modelRoot) {
        this.#modelRoot.visible = true
        this.#modelRoot.scale.setScalar(SC2_SCALE)
      }
      return
    }

    const wantedRig = isSc2ZergKind(this.#kind)
      ? 'zerg_build'
      : isSc2ProtossKind(this.#kind)
        ? 'protoss_build'
        : 'terran_build'

    // Apply #modelRoot visibility, scale, and CASC warp hologram BEFORE any async rig check
    // so an unfinished building can NEVER flash at full opaque Stand pose!
    if (wantedRig === 'terran_build') {
      if (this.#placementRig) this.#disposePlacementRig()
      this.#setGhostMode('none', 1)
      if (this.#modelRoot) {
        // Terran Stages A & B (0..50%) show only TerranBuild excavation & lower crane scaffolding;
        // at Stage C (50%), Build C Start smoothly raises Bone_Link_Object out of the foundation!
        this.#modelRoot.visible = build >= 0.50
        this.#modelRoot.scale.setScalar(SC2_SCALE)
      }
    } else if (wantedRig === 'zerg_build') {
      if (this.#placementRig) this.#disposePlacementRig()
      this.#setGhostMode('none', 1)
      if (this.#modelRoot) {
        // Zerg structures morph inside the pulsating biological cocoon until bursting forth at 85%..100%!
        this.#modelRoot.visible = build >= 0.85
        this.#modelRoot.scale.setScalar(SC2_SCALE)
      }
    } else if (wantedRig === 'protoss_build') {
      this.#wasWarpingIn = true
      // Authentic SC2 Protoss warp-in: pure psionic singularity & warp sphere during 0..86% (no miniature building inside!);
      // during 86..100% (`Stand Build End` collapse), materialize the finished structure at 100% full architectural scale!
      if (build < 0.86) {
        if (this.#placementRig) this.#disposePlacementRig()
        this.#setGhostMode('none', 1)
        if (this.#modelRoot) this.#modelRoot.visible = false
      } else if (build < 0.945) {
        const matProgress = T.MathUtils.clamp((build - 0.86) / 0.085, 0, 1)
        const holo = this.#ensurePlacementRig()
        if (holo) {
          if (this.#modelRoot) this.#modelRoot.visible = false
          holo.update({
            timeSeconds,
            dt,
            opacity: 0.24 + 0.72 * matProgress,
            invalid: false,
            scaleRatio: 1.0,
          })
        } else {
          this.#setGhostMode('protoss_warp', 0.28 + 0.62 * matProgress)
          if (this.#modelRoot) {
            this.#modelRoot.visible = true
            this.#modelRoot.scale.setScalar(SC2_SCALE)
          }
        }
      } else {
        if (this.#placementRig) this.#disposePlacementRig()
        const settle = T.MathUtils.clamp((build - 0.945) / 0.054, 0, 1)
        if (settle < 0.85) {
          this.#setGhostMode('protoss_warp', 0.76 + 0.24 * settle)
        } else {
          this.#setGhostMode('none', 1)
        }
        if (this.#modelRoot) {
          this.#modelRoot.visible = true
          this.#modelRoot.scale.setScalar(SC2_SCALE)
        }
      }
    }

    if (this.#buildRigKey !== wantedRig) {
      const gltf = this.#factory.getResolvedGltf(wantedRig)
      if (!gltf) {
        this.#factory.loadGltf(wantedRig).catch(() => {})
        return
      }
      this.#disposeBuildRig()
      const r = D[this.#kind]?.r ?? 48
      if (wantedRig === 'protoss_build') {
        this.#protossWarpCtrl = this.#factory.acquireProtossWarp(gltf)
        const rig = this.#protossWarpCtrl.holder
        rig.scale.setScalar(SC2_SCALE * Math.max(0.52, r / 38))
        this.root.add(rig)
        this.#buildRigHolder = rig
        this.#buildRigKey = wantedRig
        this.#buildRigClips = []
        this.#buildRigMixer = null
      } else {
        const rig = SkeletonUtils.clone(gltf.scene)
        normalizeSkinnedRigs(rig)
        rig.scale.setScalar(SC2_SCALE * Math.max(0.52, r / 56))
        const rigDissolves = []
        const bindRigPart = node => {
          if (!node.isMesh) return
          const orig = node.material
          if (isSc2HiddenPassMaterial(orig)) {
            node.visible = false
            node.castShadow = false
            node.receiveShadow = false
            return
          }
          const rigKind = wantedRig === 'terran_build'
            ? 'sc2_barracks'
            : wantedRig === 'zerg_build'
              ? 'sc2_hatchery'
              : this.#kind
          const cloneMat = m => compileTeamMaterial(m, this.#team, false, rigKind)
          const compiled = Array.isArray(orig) ? orig.map(cloneMat) : cloneMat(orig)
          node.material = compiled
          const primaryMat = Array.isArray(compiled) ? compiled[0] : compiled
          node.castShadow = Boolean(primaryMat && !primaryMat.transparent)
          node.receiveShadow = true
          node.frustumCulled = false
          const mats = Array.isArray(compiled) ? compiled : [compiled]
          for (const cm of mats) {
            if (cm?.userData?.sc2DissolveState) {
              rigDissolves.push(cm.userData.sc2DissolveState)
              if (node.castShadow && !node.customDepthMaterial) {
                node.customDepthMaterial = createSc2DissolveDepthMaterial(cm.userData.sc2DissolveState)
              }
            }
          }
        }
        if (wantedRig === 'terran_build' || wantedRig === 'zerg_build') {
          this.#buildLightSockets = new LightSockets(gltf, rig, bindRigPart)
        } else {
          rig.traverse(bindRigPart)
        }
        this.root.add(rig)
        this.#buildRigHolder = rig
        this.#buildRigKey = wantedRig
        this.#buildRigClips = gltf.animations ?? []
        this.#buildRigDissolves = rigDissolves
        if (this.#buildRigClips.length) {
          this.#buildRigMixer = new T.AnimationMixer(rig)
          const glOverlay = getOrthogonalGlStandClip(wantedRig, this.#buildRigClips)
          if (glOverlay) {
            this.#buildRigGlMixer = new T.AnimationMixer(rig)
            const glAct = this.#buildRigGlMixer.clipAction(glOverlay.clip)
            glAct.setLoop(T.LoopRepeat, Infinity)
            glAct.play()
            this.#buildRigGlMixer.update(0)
          }
        }
      }
    }

    if (wantedRig === 'protoss_build' && this.#protossWarpCtrl) {
      this.#protossWarpCtrl.update({
        build,
        dt: entity.halted ? 0 : dt,
        timeSeconds,
        entityId: entity.id,
        root: this.root,
        vfx: this.#factory.vfx,
        radius: D[this.#kind]?.r ?? 36,
      })
      return
    }

    if (this.#buildRigMixer && this.#buildRigClips.length) {
      let stageChoice
      if (wantedRig === 'terran_build') {
        stageChoice = build < 0.25
          ? {key: 'tb_a', startNames: ['Birth A Start'], loopNames: ['Birth A Stand']}
          : build < 0.50
            ? {key: 'tb_b', startNames: ['Birth B Start'], loopNames: ['Birth B Stand']}
            : build < 0.75
              ? {key: 'tb_c', startNames: ['Birth C Start'], loopNames: ['Birth C Stand']}
              : {key: 'tb_d', startNames: ['Birth D Start'], loopNames: null, once: true}
      } else if (wantedRig === 'zerg_build') {
        stageChoice = build < 0.28
          ? {key: 'zb_a', startNames: ['Build A Start'], loopNames: ['Build A Stand']}
          : build < 0.58
            ? {key: 'zb_b', startNames: ['Build B Start'], loopNames: ['Build B Stand']}
            : build < 0.85
              ? {key: 'zb_c', startNames: ['Build C Start'], loopNames: ['Build C Stand']}
              : {key: 'zb_d', startNames: ['Build D Start'], loopNames: null, once: true}
      } else {
        stageChoice = build < 0.18
          ? {key: 'pb_a', startNames: ['Stand Build Start'], loopNames: ['Stand Build']}
          : build < 0.86
            ? {key: 'pb_b', startNames: null, loopNames: ['Stand Build']}
            : {key: 'pb_c', startNames: ['Stand Build End'], loopNames: null, once: true}
      }

      const rigDt = entity.halted ? 0 : dt
      if (stageChoice.key !== this.#buildRigClipKey) {
        this.#buildRigClipKey = stageChoice.key
        const startClip = stageChoice.startNames ? chooseClip(this.#buildRigClips, stageChoice.startNames) : null
        const loopClip = stageChoice.loopNames ? chooseClip(this.#buildRigClips, stageChoice.loopNames) : null
        const initialClip = startClip ?? loopClip
        if (initialClip) {
          this.#buildRigMixer.stopAllAction()
          const next = this.#buildRigMixer.clipAction(initialClip)
          next.reset()
          if (stageChoice.once || (startClip && loopClip && startClip !== loopClip)) {
            next.setLoop(T.LoopOnce, 1)
            next.clampWhenFinished = true
            this.#buildRigLoopClip = stageChoice.once ? null : loopClip
            this.#buildRigLoopRemain = initialClip.duration
          } else {
            next.setLoop(T.LoopRepeat, Infinity)
            next.clampWhenFinished = false
            this.#buildRigLoopClip = null
            this.#buildRigLoopRemain = 0
          }
          next.play()
          this.#buildRigAction = next
          this.#buildRigMixer.update(0)
        }
      } else if (this.#buildRigLoopClip && this.#buildRigLoopRemain > 0) {
        this.#buildRigLoopRemain -= rigDt
        if (this.#buildRigLoopRemain <= 0) {
          const loopAct = this.#buildRigMixer.clipAction(this.#buildRigLoopClip)
          this.#buildRigMixer.stopAllAction()
          loopAct.reset()
          loopAct.setLoop(T.LoopRepeat, Infinity)
          loopAct.clampWhenFinished = false
          loopAct.play()
          this.#buildRigAction = loopAct
          this.#buildRigLoopClip = null
          this.#buildRigMixer.update(0)
        }
      }
      this.#buildRigMixer.update(rigDt)
      if (stageChoice.once && this.#buildRigAction) {
        const dStart = wantedRig === 'zerg_build' ? 0.85 : 0.75
        const dSpan = Math.max(0.02, 0.996 - dStart)
        const minProgress = T.MathUtils.clamp((build - dStart) / dSpan, 0, 1)
        const clipDur = Math.max(0.1, this.#buildRigAction.getClip()?.duration ?? 1.1)
        const targetT = minProgress * clipDur
        if (this.#buildRigAction.time < targetT) {
          this.#buildRigAction.time = targetT
          this.#buildRigMixer.update(0)
        }
      }
      if (this.#buildRigGlMixer && rigDt > 0) {
        this.#buildRigGlMixer.update(rigDt)
      }
      if (this.#buildRigDissolves.length && this.#buildRigAction) {
        const seqName = this.#buildRigAction.getClip()?.name || ''
        const animTime = this.#buildRigAction.time
        for (let i = 0; i < this.#buildRigDissolves.length; i++) {
          const ds = this.#buildRigDissolves[i]
          const curve = ds.spec.seqs?.[seqName] ?? null
          const mid = evalPiecewiseCurve(curve?.mid, animTime, ds.spec.initMid ?? 0)
          const br = evalPiecewiseCurve(curve?.bright, animTime, ds.spec.initBright ?? 1)
          ds.params.value.set(mid, br, ds.spec.cutout ?? 0.015)
        }
      }
    }
  }

  #applyPrimaryClip(entity, dt, timeSeconds, hasCombatShield = false, forceInstant = false) {
    if (!this.#mixer || !this.#clips.length) return
    this.#marauderWeight?.restore()
    const shielded = entity.shielded !== undefined ? entity.shielded : hasCombatShield
    this.#lastShielded = shielded
    if (this.#coverAction) {
      this.#coverAction.setEffectiveWeight(this.#modelKey !== 'scx_hero_vow' && shielded ? 0 : 1)
    }
    const nowFlying = Boolean(entity.flying)
    const nowWorking = isSc2WorkerKind(entity.kind) || entity.kind === 'sc2_mule'
      ? !!(entity.work || entity.gathering)
      : entity.order === 'harvest' || entity.order === 'build' || entity.order === 'repair' ||
      !!entity.research || (entity.queue?.length ?? 0) > 0 ||
      (this.#modelKey === 'bunker' && (entity.cargoCount ?? 0) > 0)
    let transition = null
    if (!forceInstant) {
      _sc2TransitionScratch.morphedFrom = this.#justMorphedFrom
      _sc2TransitionScratch.liftOff = this.#wasFlying === false && nowFlying
      _sc2TransitionScratch.landed = this.#wasFlying === true && !nowFlying
      _sc2TransitionScratch.workStopped = this.#wasWorking === true && !nowWorking
      transition = _sc2TransitionScratch
    }
    this.#wasFlying = nowFlying
    this.#wasWorking = nowWorking
    if (!forceInstant) this.#justMorphedFrom = ''

    const mirrorSide = this.#modelKey === 'marauder' && (this.#lowBack || entity.mirrorArmor) ? this.#marauderSide : null
    let wanted = this.#campaign?.select(entity,timeSeconds,this.#lastFireAt,this.#weaponCursor) ??
      selectClipCandidates(this.#modelKey, entity, transition, mirrorSide)
    // 02D applies Thor.Walk after the mixer. Sample a
    // neutral pose for the untouched joints, never the legacy running legs.
    if (this.#version === '04A') {
      // Marine legs share the wearer's stride phase. Firing, sight and
      // deployment remain independent of the walk / stand transition.
      wanted = entity.moving ? _CLIP_04A_WALK : _CLIP_04A_STAND
    } else if (this.#anvil) {
      // Walk supplies only the wearer's leg motion. Never play the
      // ranged fire/ready clips or emit launch effects on a punch.
      wanted = entity.moving && !entity.anvilSwing ? _CLIP_ANVIL_WALK : _CLIP_ANVIL_GUARD
    } else if (this.#marauderWeight && wanted.key === 'walk') {
      wanted = _CLIP_MARAUDER_FREEZE
    }

    // Out-of-combat CUnit.Fidget: desynchronize Stand breathing across squads and periodically play Fidget / Stand 01
    if (wanted.key === 'stand' && !D[entity.kind]?.building) {
      if (!this.#idleSeeded && this.#activeAction && this.#activeKey === 'stand') {
        this.#idleSeeded = true
        const dur = this.#activeAction.getClip()?.duration ?? 2.0
        if (dur > 0.2) this.#activeAction.time = ((entity.id * 0.73) % dur)
      }
      if (timeSeconds < this.#fidgetUntil) {
        const useAlt = (this.#fidgetCount + entity.id) % 2 === 1
        wanted = useAlt ? _CLIP_FIDGET_A : _CLIP_FIDGET_B
      } else {
        this.#idleSeconds += dt
        const dataUnit = sc2DataUnitForKind(entity.kind)
        const minD = (dataUnit?.fidgetDelayMin ?? 10) / 1.4
        const spanD = Math.max(4, ((dataUnit?.fidgetDelayMax ?? 26) - (dataUnit?.fidgetDelayMin ?? 10)) / 1.4)
        const nextFidgetAt = minD + ((entity.id * 7 + this.#fidgetCount * 13) % Math.round(spanD))
        if (this.#idleSeconds >= nextFidgetAt) {
          this.#idleSeconds = 0
          this.#fidgetCount++
          const useAlt = (this.#fidgetCount + entity.id) % 2 === 1
          const fClip = chooseClip(this.#clips, useAlt ? ['Stand 01', 'Fidget'] : ['Fidget', 'Stand 01'])
          if (fClip) {
            this.#fidgetUntil = timeSeconds + Math.max(1.2, fClip.duration)
            wanted = {key: 'fidget', names: [fClip.name]}
          }
        }
      }
    } else {
      this.#idleSeconds = 0
      this.#fidgetUntil = 0
    }

    const prevKey = this.#activeKey
    const snapInstant = forceInstant ||
      Boolean(wanted.instant) ||
      prevKey.startsWith('build_') ||
      prevKey.startsWith('ghost:') ||
      prevKey.startsWith('protoss_warp:')

    if (wanted.key !== prevKey) {
      this.#activeKey = wanted.key
      this.#stageLoopClip = null
      this.#stageLoopRemain = 0
      let clip = wanted.names.length ? chooseClip(this.#clips, wanted.names) : null
      if (clip && wanted.sideReady) clip = marauderReadyClip(clip, this.#clips)
      if (clip) {
        const loopClip = wanted.loopNames ? chooseClip(this.#clips, wanted.loopNames) : null
        const playOnce = Boolean(wanted.once) || Boolean(loopClip && loopClip !== clip)
        if (snapInstant) {
          this.#mixer.stopAllAction()
          if (this.#coverAction) {
            this.#coverAction.play()
            this.#coverAction.setEffectiveWeight(this.#modelKey !== 'scx_hero_vow' && shielded ? 0 : 1)
          }
          const nextAction = this.#mixer.clipAction(clip)
          nextAction.reset()
          if (this.#version === '04A' && wanted.key === 'walk') this.#marauderWeight.beginWalk(nextAction, entity.id)
          nextAction.paused = false
          if (playOnce) {
            nextAction.setLoop(T.LoopOnce, 1)
            nextAction.clampWhenFinished = true
            this.#stageLoopClip = wanted.once ? null : loopClip
            this.#stageLoopRemain = clip.duration
          } else {
            nextAction.setLoop(T.LoopRepeat, Infinity)
            nextAction.clampWhenFinished = false
          }
          nextAction.play()
          this.#activeAction = nextAction
          if (wanted.freezeStart) {
            nextAction.time = 0
            nextAction.paused = true
          } else if (wanted.scrubProgress !== undefined) {
            nextAction.time = T.MathUtils.clamp(wanted.scrubProgress, 0, 0.999) * clip.duration
            nextAction.paused = true
          } else if (wanted.morphDuration > 0) {
            nextAction.time = T.MathUtils.clamp(wanted.morphProgress ?? 0, 0, 0.995) * clip.duration
            nextAction.paused = false
          }
          this.#mixer.update(0)
        } else {
          const nextAction = this.#mixer.clipAction(clip)
          nextAction.paused = false
          if (playOnce) {
            nextAction.setLoop(T.LoopOnce, 1)
            nextAction.clampWhenFinished = true
            this.#stageLoopClip = wanted.once ? null : loopClip
            this.#stageLoopRemain = clip.duration
          } else {
            nextAction.setLoop(T.LoopRepeat, Infinity)
            nextAction.clampWhenFinished = false
          }
          if (nextAction !== this.#activeAction) {
            // Crisp 55ms blend on Walk <-> Attack transitions for razor-sharp stutter-step visual snap
            const blend = (wanted.key === 'walk' || wanted.key.startsWith('attack')) ? 0.055 : 0.14
            nextAction.reset().fadeIn(blend).play()
            if (this.#version === '04A' && wanted.key === 'walk') this.#marauderWeight.beginWalk(nextAction, entity.id)
            if (wanted.key === 'stand' && !D[entity.kind]?.building && clip.duration > 0.2) {
              nextAction.time = ((entity.id * 0.73) % clip.duration)
              this.#idleSeeded = true
            }
            if (this.#activeAction) this.#activeAction.fadeOut(blend)
            this.#activeAction = nextAction
          } else if (playOnce) {
            nextAction.reset().play()
          }
          if (wanted.freezeStart) {
            nextAction.time = 0
            nextAction.paused = true
          } else if (wanted.scrubProgress !== undefined) {
            nextAction.time = T.MathUtils.clamp(wanted.scrubProgress, 0, 0.999) * clip.duration
            nextAction.paused = true
          } else if (wanted.morphDuration > 0) {
            nextAction.time = T.MathUtils.clamp(wanted.morphProgress ?? 0, 0, 0.995) * clip.duration
            nextAction.paused = false
          }
        }
      } else if (this.#activeAction && (entity.kind === 'sc2_mineral' || wanted.bindPose)) {
        this.#mixer.stopAllAction()
        this.#activeAction = null
      }
    } else if (wanted.freezeStart && this.#activeAction) {
      this.#activeAction.time = 0
      this.#activeAction.paused = true
    } else if (wanted.scrubProgress !== undefined && this.#activeAction) {
      const dur = this.#activeAction.getClip()?.duration ?? 1
      this.#activeAction.time = T.MathUtils.clamp(wanted.scrubProgress, 0, 0.999) * dur
      this.#activeAction.paused = true
    } else if (wanted.morphDuration > 0 && this.#activeAction) {
      const dur = this.#activeAction.getClip()?.duration ?? 1
      const targetProgress = T.MathUtils.clamp(wanted.morphProgress ?? 0, 0, 0.999)
      if (Math.abs(this.#activeAction.time / Math.max(0.01, dur) - targetProgress) > 0.16) {
        this.#activeAction.time = targetProgress * dur
      }
      this.#activeAction.paused = false
    } else if (this.#stageLoopClip && this.#stageLoopRemain > 0) {
      const stageDt = entity.halted ? 0 : dt
      this.#stageLoopRemain -= stageDt
      if (this.#stageLoopRemain <= 0) {
        const loopAct = this.#mixer.clipAction(this.#stageLoopClip)
        this.#mixer.stopAllAction()
        loopAct.reset()
        loopAct.setLoop(T.LoopRepeat, Infinity)
        loopAct.clampWhenFinished = false
        loopAct.play()
        this.#activeAction = loopAct
        this.#stageLoopClip = null
        this.#mixer.update(0)
      }
    }

    const morphClipDur = wanted.morphDuration > 0 ? (this.#activeAction?.getClip()?.duration ?? 0) : 0
    const defaultStimRate = entity.stimTicks || entity.stimmed ? 1.5 : 1
    const rate = entity.halted ? 0 : wanted.asDuration && this.#activeAction
      ? this.#activeAction.getClip().duration / wanted.asDuration
      : wanted.clipRate ?? (morphClipDur > 0.05
        ? (morphClipDur / wanted.morphDuration)
        : this.#activeKey === 'walk' || this.#activeKey === 'walk_gather'
          ? (this.#version === '04A' ? (entity.marauderWalkRate ?? defaultStimRate) * MISSILE_PODS.speed / RUN_SPEED
            : this.#anvil ? (entity.marauderWalkRate ?? defaultStimRate) * ANVIL.speed / ANVIL.walkClipSpeed
            : (entity.moveRate ?? defaultStimRate))
          : this.#activeKey.startsWith('attack')
            ? (entity.attackRate ?? defaultStimRate)
            : defaultStimRate)
    if (this.#modelKey === 'marine' && this.#activeKey === 'attack' && this.#activeAction) {
      const clipRate = Math.max(1, rate)
      const shotAge = this.#lastFireAt === -Infinity
        ? 1
        : Math.max(0, timeSeconds - this.#lastFireAt) * clipRate
      this.#activeAction.time = marineRecoilPoseAge(shotAge)
      this.#mixer.update(0)
    } else if (dt > 0) {
      this.#mixer.update(dt * rate)
    } else if (this.#marauderWeight && forceInstant) {
      // Sample the actual launch frame before applying the two-gun brace.
      this.#mixer.update(0)
    }
    if (
      this.#glStandMixer &&
      dt > 0 &&
      !entity.halted &&
      entity.powered !== false &&
      (entity.build ?? 1) >= 0.999 &&
      this.#activeAction?.getClip()?.name !== this.#glStandRawName
    ) {
      this.#glStandMixer.update(dt * defaultStimRate)
    }
    this.#marauderWeight?.apply(entity, timeSeconds, this.#activeKey, this.#activeAction, forceInstant)
  }

  update(entity, timeSeconds, _windAt, hasCombatShield = false, inView = true) {
    if (this.#dying) return
    _sc2SharedTimeUniform.value = timeSeconds
    this.#lastTimeSeconds = timeSeconds
    this.#lastEntity = entity
    const morph = entity.morphTarget ?? null
    if (morph !== this.#preparedMorph) {
      this.#preparedMorph = morph
      // The view already has a public, timed transformation. Prepare the
      // finished body while its cocoon or intermediate mode is visible.
      if (morph?.startsWith('sc2_')) this.#factory?.prewarmKind?.(morph, this.#team)
    }
    this.#setCloaked(!!entity.cloaked)
    if (this.#modelRoot && !this.#campaign) {
      const authoredBurrow = this.#modelKey === 'widow_mine' || sc2HasAmbushBurrow(entity.kind)
      this.#modelRoot.position.y = entity.burrowed && !authoredBurrow ? -12 : this.#baseY
    }

    // Authentic SC2 Ref_Damage building low-HP fire / psionic arcs / bio-smoke (skip off-screen)
    if (inView && this.#damageNodes.length > 0 && this.#factory) {
      const maxHp = entity.maxHp ?? D[entity.kind]?.hp ?? 400
      const ratio = entity.hp / Math.max(1, maxHp)
      const burningCount = (entity.build ?? 1) < 1 || ratio >= 0.58
        ? 0
        : Math.min(this.#damageNodes.length, Math.ceil((0.62 - ratio) / 0.14))
      if (burningCount > 0 && timeSeconds >= this.#nextDamageFireAt) {
        this.#nextDamageFireAt = timeSeconds + 0.16
        const sceneRoot = this.root.parent?.parent
        if (sceneRoot) {
          for (let i = 0; i < burningCount; i++) {
            const dn = this.#damageNodes[i]
            dn.getWorldPosition(tmpVec)
            this.#factory.vfx.emitBuildingDamageFire(
              sceneRoot, tmpVec.x, tmpVec.y, tmpVec.z, this.#kind, entity.id * 17 + i, timeSeconds,
            )
          }
        }
      }
    }

    const rawDt = this.#lastTime === null ? 0.016 : Math.max(0, Math.min(0.1, timeSeconds - this.#lastTime))
    this.#lastTime = timeSeconds

    if (this.#modelRoot && isGasExtractorKind(this.#kind)) {
      const depleted = (entity.build ?? 1) >= .999 && (entity.reserve ?? 2250) <= 0
      if (this.#modelRoot.sc2GasDepleted !== depleted) {
        this.#modelRoot.sc2GasDepleted = depleted
        this.#modelRoot.traverse(node => {
          if (node.isMesh && this.#sourceMaterials.has(node)) node.sc2GasDepleted = depleted
        })
      }
    }
    // Authentic Star2Part* chimney Vespene smoke (skip off-screen)
    if (inView && this.#smokeBones.length > 0 && this.#factory && (entity.build ?? 1) >= 1 && (entity.reserve ?? 2250) > 0) {
      const pumping = this.#kind === 'sc2_geyser' || !!entity.activeGas || (entity.activeWorkers ?? entity.workers ?? 0) > 0
      const interval = this.#kind === 'sc2_geyser' ? 0.26 : (pumping ? 0.20 : 0.46)
      if (timeSeconds >= this.#nextSmokeAt) {
        this.#nextSmokeAt = timeSeconds + interval
        const sceneRoot = this.root.parent?.parent
        if (sceneRoot) {
          const bone = this.#smokeBones[(this.#smokeCursor++) % this.#smokeBones.length]
          bone.getWorldPosition(tmpVec)
          this.#factory.vfx.emitVespeneSmoke(sceneRoot, tmpVec.x, tmpVec.y, tmpVec.z, this.#kind, entity.id + this.#smokeCursor, timeSeconds, pumping)
        }
      }
    }

    if (this.#mineralSpurMesh && entity.kind === 'sc2_mineral') {
      const maxHp = entity.maxHp ?? D.sc2_mineral.hp
      const frac = T.MathUtils.clamp((entity.hp ?? maxHp) / Math.max(1, maxHp), 0, 1)
      this.#mineralSpurMesh.visible = !this.#dying && frac > 0.14
      this.#mineralSpurMesh.scale.y = 0.36 + 0.64 * frac
    }

    if (this.#groundSplat) this.#syncGroundContact(entity)
    else this.#ensureGroundSplat(entity)

    // Visible rigs sample every display frame, including Stand, Work and
    // construction. Only fully built actors outside the camera accumulate dt.
    let dt = rawDt
    let forcePose = false
    if (!inView && !entity.firing && (entity.build ?? 1) >= 1) {
      this.#offscreenDt += rawDt
      this.#wasInView = false
      if (this.#offscreenDt < 0.25) {
        if (this.#kind === 'sc2_marauder') this.syncMirror(entity.mirrorArmor)
        return
      }
      dt = Math.min(0.25, this.#offscreenDt)
      this.#offscreenDt = 0
    } else if (!this.#wasInView) {
      dt = Math.min(0.25, rawDt + this.#offscreenDt)
      this.#offscreenDt = 0
      this.#wasInView = true
      forcePose = true
    }

    if (this.#campaign && this.#modelRoot) {
      this.#campaign.update(this.root,this.#modelRoot,this.#factory,cloneFieldRig,entity,entity.halted ? 0 : dt,timeSeconds,TEAM_COLORS[this.#team] ?? TEAM_COLORS[0],applyHeroProjection)
    }
    this.#syncCarryPod(entity, dt, timeSeconds)
    // Pose #modelRoot atomically BEFORE #syncBuildRig toggles visibility/ghost state!
    this.#applyPrimaryClip(entity, dt, timeSeconds, hasCombatShield, forcePose)
    this.#syncBuildRig(entity, dt, timeSeconds)
    this.#syncUnitWarpRig(entity, dt, timeSeconds)

    // Continuous Probe `Star2Part03gather01` pulsing blue plasma orb (skip off-screen)
    if (
      inView &&
      this.#kind === 'sc2_probe' &&
      !this.#dying &&
      this.#factory &&
      (entity.work || entity.gathering || entity.spell === 'Work') &&
      timeSeconds >= this.#nextProbeOrbAt
    ) {
      this.#nextProbeOrbAt = timeSeconds + 0.11
      const sceneRoot = this.root.parent?.parent
      if (sceneRoot) {
        const socket = this.#workToolNodes[0] ?? this.root
        socket.getWorldPosition(tmpVec)
        const ang = entity.angle ?? 0
        this.#factory.vfx.emitProbeGatherOrb(
          sceneRoot,
          tmpVec.x,
          this.#workToolNodes[0] ? tmpVec.y : tmpVec.y + 11,
          tmpVec.z,
          Math.cos(ang),
          Math.sin(ang),
          entity.id || 1,
          timeSeconds,
          false,
        )
      }
    }
    if (this.#kind === 'sc2_marauder') {
      this.syncMirror(entity.mirrorArmor)
      this.#mirrorPlate?.update(timeSeconds)
    }

    if (this.#muzzleHolder && this.#muzzleTimer > 0) {
      this.#muzzleTimer -= dt
      if (this.#muzzleTimer <= 0) {
        this.#muzzleHolder.visible = false
      } else if (this.#muzzleMixer) {
        this.#muzzleMixer.update(dt * 4.2)
      }
    }

    // Independent upper-turret bone rotation after skeletal clip update
    if (this.#turretBone) {
      const bodyYaw = sc2ChassisHeading(entity)
      const aimYaw = this.#modelKey === 'missile_turret' && !entity.firing
        ? timeSeconds * 0.85 + entity.id * 1.37
        : Math.PI / 2 - entity.angle
      const targetRelYaw = normalizeAngle(aimYaw - bodyYaw)
      const delta = normalizeAngle(targetRelYaw - this.#turretYaw)
      const step = 1 - Math.exp(-dt * 14)
      this.#turretYaw = normalizeAngle(this.#turretYaw + delta * step)
      this.#turretBone.rotation.set(0, this.#turretYaw, 0)
    }
    // ImpalerTentacleLM has an invisible missile. The skin is weighted
    // to the original Attacher child of Ref_Weapon, which reaches out and
    // retracts towards the animated weapon socket after contact.
    if (this.#tentacle) {
      const {node,rest,born,to}=this.#tentacle
      const age=timeSeconds-born
      node.position.copy(rest)
      if (age>=0 && age<.32 && !entity.uprooted) {
        const reach=T.MathUtils.smoothstep(age,0,.05)*(1-T.MathUtils.smoothstep(age,.075,.32))
        node.position.lerp(node.parent.worldToLocal(tmpVec.copy(to)),reach)
      }
    }
  }

  reinitForPool(entityId = 0, initialEntity = null) {
    this.#pooled = false
    this.#releaseWeapon = null
    if (this.#barrels) {
      this.#barrels.nextGround = this.#barrels.nextAir = this.#weaponCursor = 0
      this.#weaponNodes = this.#barrels.ground
    }
    this.#disposed = false
    this.#dying = false
    this.#cloaked = false
    this.#ghostMode = 'none'
    this.#ghostOpacity = 1
    this.#activeKey = ''
    this.#activeAction = null
    this.#lastTime = null
    this.#offscreenDt = 0
    this.#wasInView = true
    this.#idleSeeded = false
    this.#idleSeconds = 0
    this.#fidgetUntil = 0
    this.#fidgetCount = 0
    this.#turretYaw = 0
    this.#lastFireAt = -Infinity
    this.#lastTimeSeconds = 0
    this.#lastEntity = initialEntity
    this.#campaign?.reset()
    this.#stageLoopClip = null
    this.#stageLoopRemain = 0
    this.#wasFlying = null
    this.#wasWorking = null
    this.#justMorphedFrom = ''
    this.#muzzleTimer = 0
    this.#lastGroundFit = null
    this.root.position.set(0, 0, 0)
    this.root.rotation.set(0, 0, 0)
    this.root.scale.set(1, 1, 1)
    this.root.visible = true
    if (this.#muzzleHolder) this.#muzzleHolder.visible = false
    if (this.#modelRoot) {
      this.#modelRoot.visible = true
      this.#modelRoot.position.set(0, this.#baseY, 0)
      this.#modelRoot.rotation.set(0, 0, 0)
      this.#modelRoot.scale.setScalar(SC2_SCALE)
    }
    this.#mixer?.stopAllAction()
    if (this.#coverAction) {
      this.#coverAction.play()
      this.#coverAction.setEffectiveWeight(initialEntity?.shielded ? 0 : 1)
    }
    if (this.#clips.length) {
      const seedEntity = initialEntity ?? {id: entityId, kind: this.#kind, build: 1, started: true, hp: D[this.#kind]?.hp, maxHp: D[this.#kind]?.hp}
      this.#applyPrimaryClip(seedEntity, 0, 0, Boolean(initialEntity?.shielded), true)
      this.#glStandMixer?.update(0)
    }
    return this
  }

  get poolKey() {
    return `${this.#modelKey}:${this.#kind}:${this.#team}`
  }

  #disposeActiveDeathRoot() {
    const dr = this.#activeDeathRoot
    if (!dr) return
    this.#activeDeathRoot = null
    if (this.#modelRoot?.fieldRetiredRig) this.#modelRoot.fieldRetiredRig = false
    dr.removeFromParent()
    const released = new Set()
    dr.traverse(node => {
      if (!node.isMesh) return
      releaseSkin(node, released)
      if (Array.isArray(node.material)) node.material.forEach(disposeSc2Material)
      else disposeSc2Material(node.material)
      if (node.customDepthMaterial) node.customDepthMaterial.dispose()
    })
  }

  #canRecycleToPool() {
    return Boolean(
      !this.#disposed &&
      !this.#pooled &&
      this.#factory &&
      !this.#factory.isDisposed &&
      this.#modelRoot &&
      !this.#modelRootTouchedByDeath &&
      !this.#lowBack &&
      !this.#cloaked &&
      !D[this.#kind]?.building &&
      this.#kind !== 'sc2_mineral' &&
      this.#kind !== 'sc2_geyser' &&
      !this.#groundSplat &&
      !this.#mineralRockMesh &&
      !this.#mirrorPlate,
    )
  }

  dispose() {
    if (this.#pooled) return
    this.#disposeActiveDeathRoot()
    if (this.#canRecycleToPool() && this.#factory.releaseLiveView(this)) {
      this.#pooled = true
      this.#laser?.dispose()
      this.#laser = null
      this.#disposeCarryPod()
      this.#disposePlacementRig()
      this.#disposeBuildRig()
      this.#disposeUnitWarpRig()
      this.#deathExtra?.dispose()
      this.#deathExtra = null
      if (this.#muzzleHolder) this.#muzzleHolder.visible = false
      this.#mixer?.stopAllAction()
      this.#activeAction = null
      this.#activeKey = ''
      this.#dying = false
      this.#lastEntity = null
      this.root.removeFromParent()
      this.root.visible = false
      return
    }
    this.hardDispose()
  }

  hardDispose() {
    if (this.#disposed) return
    this.#pooled = false
    this.#disposed = true
    this.#campaign?.dispose()
    this.#disposeActiveDeathRoot()
    this.#laser?.dispose()
    this.#laser = null
    this.#marauderWeight?.dispose()
    this.#marauderWeight = null
    this.#releaseMirror()
    this.#disposeCarryPod()
    this.#disposePlacementRig()
    this.#disposeBuildRig()
    this.#disposeUnitWarpRig()
    this.#mixer?.stopAllAction()
    if (this.#modelRoot) {
      this.#mixer?.uncacheRoot(this.#modelRoot)
      this.#glStandMixer?.uncacheRoot(this.#modelRoot)
    }
    this.#glStandMixer?.stopAllAction()
    this.#glStandMixer = null
    this.#muzzleMixer?.stopAllAction()
    if (this.#muzzleHolder) this.#muzzleMixer?.uncacheRoot(this.#muzzleHolder)
    this.#deathExtra?.dispose()
    this.#deathExtra = null
    if (this.#fallback) {
      this.#fallback.geometry.dispose()
      this.#fallback.material.dispose()
      this.#fallback = null
    }
    if (this.#groundSplat) {
      this.#groundSplat.geometry.dispose()
      this.#groundSplat.material.dispose()
      this.#groundSplat.removeFromParent()
      this.#groundSplat = null
    }
    if (this.#mineralRockMesh) {
      if (!this.#mineralRockSharedGeo) {
        this.#mineralRockMesh.geometry.dispose()
      }
      this.#mineralRockMesh.removeFromParent()
      this.#mineralRockMesh = null
      this.#mineralRockSharedGeo = true
    }
    if (this.#mineralSpurMesh) {
      if (!this.#mineralSpurSharedGeo) {
        this.#mineralSpurMesh.geometry.dispose()
      }
      // Remove before root.traverse so primaryCrystalMat (owned by #modelRoot) is disposed exactly once
      this.#mineralSpurMesh.removeFromParent()
      this.#mineralSpurMesh = null
      this.#mineralSpurSharedGeo = true
    }
    this.#lastGroundFit = null
    const released = new Set()
    this.root.traverse(node => {
      if (!node.isMesh) return
      releaseSkin(node, released)
      if (Array.isArray(node.material)) node.material.forEach(disposeSc2Material)
      else disposeSc2Material(node.material)
    })
    this.#modelRoot = null
    this.#muzzleHolder = null
    this.#hardpointNode = null
    this.#targetSocket = this.#tentacle = null
    this.#selectWeapon = this.#releaseWeapon = null
    this.#workToolNodes.length = 0
    this.#smokeBones.length = 0
    this.#damageNodes.length = 0
    this.#lightSockets = null
    this.#barrels = null
    this.#weaponNodes.length = 0
    this.#turretBone = null
    this.root.removeFromParent()
    this.root.clear()
  }
}

export class Sc2ModelFactory {
  revision = 0
  vfx
  #loader
  #gltfLoader = new GLTFLoader()
  #texLoader = new T.TextureLoader()
  #cache = new Map()
  #resolved = new Map()
  #livePending = new Set()
  #fieldQueue = new FieldModelQueue(() => this.#livePending.size > 1)
  #fieldActive = false
  #batchPrewarm = new Set()
  #lruOrder = new Map()
  #useSeq = 0
  #splatPromise = null
  #groundTiles = new GroundSplats()
  #gpuTexQueue = []
  #gpuUploadedTex = new Set()
  #queuedTexModels = new Set()
  #deathCompileQueue = []
  #queuedDeathJobs = new Set()
  #compilingDeathJob = false
  #deathStage = null
  #deathIdle = null
  #liveShaderQueue = []
  #fieldJobs = new Map()
  #suits = new Map()
  #queuedLiveShaders = new Set()
  #compilingLiveShader = false
  #readyDeathPool = new Map()
  #liveActorPool = new Map()
  #trainingSeen = new Set()
  #trainingQueue = new Map()
  #trainingBusy = false
  #liveActorPoolTotal = 0
  #livePoolPerKey = 24
  #livePoolMax = 96
  isDisposed = false
  #pinnedDeathRemains = new Map()
  #idleProtossWarps = []
  #activeProtossWarps = new Set()
  #pinnedProtossUnitWarp = null
  #deferPrewarm = false
  #deferredActorPrewarm = new Map()

  constructor(chunkLoader, surfaceHeightAt = null, wc3 = null) {
    this.wc3 = wc3
    this.#loader = chunkLoader
    this.surfaceHeightAt = surfaceHeightAt
    this.vfx = new Sc2VfxRuntime(chunkLoader, this)
  }

  /** Return the 1.0x M3 shatter delay (seconds) for a unit's death clip so VFX & model shatter fire as one single wave. */
  getUnitDeathBurstDelay(kind, seed = 0, deathType = 'normal', modelKey = kind) {
    const actorData = fieldActorData(kind,modelKey)
    if (!actorData?.deaths) return 0
    const deathKey = DEATH_TYPE_TO_ACTOR_KEY[deathType] ?? 'Normal'
    const deathSpec = actorData.deaths[deathKey] ?? actorData.deaths.Normal
    const varKeys = deathSpec?.variationModelKeys?.length
      ? deathSpec.variationModelKeys
      : (deathSpec?.modelKey ? [deathSpec.modelKey] : [])
    const pickedModelKey = varKeys.length ? varKeys[Math.abs(seed | 0) % varKeys.length] : null
    const resolvedDeathKey = (pickedModelKey && this.getResolvedGltf(pickedModelKey))
      ? pickedModelKey
      : (deathSpec?.modelKey ?? null)
    const deathGltf = resolvedDeathKey ? this.getResolvedGltf(resolvedDeathKey) : null
    if (!deathGltf?.animations?.length) return 0
    const dClips = deathGltf.animations
    const variants = dClips.filter(c => {
      const low = c.name.toLowerCase()
      return low !== 'cover' && (deathType === 'silentkill' || low !== 'death silentkill')
    })
    const chosen = variants.length
      ? variants[Math.abs(seed | 0) % variants.length]
      : (dClips.find(c => c.name.toLowerCase() !== 'cover') ?? null)
    return measureDeathClipBurstSec(resolvedDeathKey, chosen)
  }

  loadBuildingSplats() {
    if (this.#splatPromise) return this.#splatPromise
    if (!this.#loader) return Promise.resolve(null)
    this.#splatPromise = this.#loader.loadModule('presentation/sc2/packs/building-splats.js').then(async mod => {
      if (this.isDisposed) return null
      const pack = mod?.SC2_BUILDING_SPLATS ?? mod?.default ?? null
      if (mod?.SC2_HULL_DECALS) {
        for (const raceKey of ['terran', 'protoss']) {
          const url = mod.SC2_HULL_DECALS[raceKey]
          if (url && _sc2DecalUniforms[raceKey].value === _dummyTransparentDecal) {
            const dt = this.#texLoader.load(url)
            dt.colorSpace = T.SRGBColorSpace
            dt.wrapS = T.ClampToEdgeWrapping
            dt.wrapT = T.ClampToEdgeWrapping
            dt.flipY = false
            dt.anisotropy = 4
            _sc2DecalUniforms[raceKey].value = dt
          }
        }
      }
      await this.#groundTiles.prepare(pack, this.#texLoader, tex => {
        this.#gpuTexQueue.push(tex)
        this.revision++
      })
      return pack
    }).catch(error => {
      console.warn('星际建筑地贴包加载失败，保留实时投影', error)
      this.#splatPromise = null
      return null
    })
    return this.#splatPromise
  }

  getBuildingSplat(kind, id) {
    const key = ALTAR_SPLATS[kind] ? kind : SC_HERO_ALL_SPECS[kind]?.prototype ?? campaignPrototype(kind) ?? kind
    return this.#groundTiles.find(key, id, ALTAR_SPLATS[kind])
  }

  getResolvedGltf(modelKey) {
    return this.#resolved.get(modelKey) ?? null
  }

  suitField(version='02D') {
    return this.#suits.get(version)
  }

  loadMarauderField(version='02D') {
    if (this.#fieldJobs.has(version)) return this.#fieldJobs.get(version)
    const job = MarauderField.load(this.#loader, () => { this.revision++ },
      SC2_MODEL_PACKS.thor.pack, this.#cache.get('thor'), version).then(field => {
      if (this.#fieldJobs.get(version) === job) this.#suits.set(version, field)
      this.revision++
      return field
    }).catch(err => {
      if (this.#fieldJobs.get(version) === job) this.#fieldJobs.delete(version)
      throw err
    })
    this.#fieldJobs.set(version,job)
    return job
  }

  // A building owns the full rig while constructing, including its own
  // skeleton, mixer, arc timing and shader uniforms. Only detached rigs
  // are reusable. The retained protoss_build source lives for this factory.
  acquireProtossWarp(gltf, warmedClone = null) {
    let ctrl = warmedClone ? null : this.#idleProtossWarps.pop()
    if (!ctrl) {
      const rig = warmedClone ?? SkeletonUtils.clone(gltf.scene)
      if (!warmedClone) normalizeSkinnedRigs(rig)
      ctrl = buildProtossWarpRig(rig, gltf.animations ?? [])
    }
    this.#activeProtossWarps.add(ctrl)
    return ctrl
  }

  releaseProtossWarp(ctrl) {
    if (!this.#activeProtossWarps.delete(ctrl)) return
    if (this.isDisposed || this.#idleProtossWarps.length >= 4) {
      ctrl.dispose()
      return
    }
    ctrl.reset()
    this.#idleProtossWarps.push(ctrl)
  }

  #queueLiveShader(modelKey) {
    if (this.isDisposed || modelKey.includes('_death') || this.#queuedLiveShaders.has(modelKey)) return
    this.#queuedLiveShaders.add(modelKey)
    // Give an already requested projectile a chance to warm while actors
    // are moving into range. Never load a pack just for this queue.
    if (isProjectilePack(modelKey)) {
      this.#liveShaderQueue.unshift(modelKey)
      this.#scheduleFieldWarm()
    } else this.#liveShaderQueue.push(modelKey)
  }

  loadGltf(modelKey, lane = 'live') {
    this.#lruOrder.set(modelKey, ++this.#useSeq)
    if (this.#cache.has(modelKey)) {
      const existing = this.#cache.get(modelKey)
      if (lane !== 'idle') {
        // An idle morph/peer download can be promoted before or after decode.
        if (this.#resolved.has(modelKey)) this.#queueLiveShader(modelKey)
        else if (!this.#livePending.has(existing)) {
          this.#fieldQueue.promote(modelKey)
          this.#livePending.add(existing)
          existing.then(() => this.#livePending.delete(existing), () => this.#livePending.delete(existing))
        }
      }
      return existing
    }
    const info = SC2_MODEL_PACKS[modelKey]
    if (!info || !this.#loader) return Promise.resolve(null)
    const isIdle = lane === 'idle'
    const start = (background = isIdle) => background && this.#loader.loadLowPriorityBinary
      ? this.#loader.loadLowPriorityBinary(info.pack)
      : this.#loader.loadBinary(info.pack)
    const loadBytes = this.#fieldActive && !this.#deferPrewarm
      ? this.#fieldQueue.enqueue(modelKey, isIdle, start)
      : start()
    const promise = loadBytes
      .then(bytes => {
        if (!bytes || this.isDisposed) return null
        const priority = isIdle && !this.#livePending.has(promise) ? 'idle' : 'live'
        return parseSc2Gltf(bytes, this.#loader, () => { this.revision++ }, priority)
      })
      .then(gltf => {
        if (gltf) {
          this.#resolved.set(modelKey, gltf)
          this.#enqueueGltfTextures(modelKey, gltf)
          // This shared projectile is already streamed with the combat pack.
          // The first KD8 otherwise compiles five draws on the firing frame.
          if (!isIdle || this.#livePending.has(promise) || isProjectilePack(modelKey)) this.#queueLiveShader(modelKey)
        }
        return gltf
      })
    if (!isIdle) {
      this.#livePending.add(promise)
      promise.then(() => this.#livePending.delete(promise), () => this.#livePending.delete(promise))
    }
    this.#cache.set(modelKey, promise)
    return promise
  }

  #pickDefaultDeathClip(deathGltf) {
    const dClips = deathGltf?.animations ?? []
    return (
      dClips.find(c => {
        const low = c.name.toLowerCase()
        return low !== 'cover' && low !== 'death silentkill'
      }) ??
      dClips.find(c => c.name.toLowerCase() !== 'cover') ??
      null
    )
  }

  #kindCanBurstShrapnel(kind) {
    const isResource = kind === 'sc2_mineral' || kind === 'sc2_geyser'
    if (isResource) return false
    const isStructure = Boolean(D[kind]?.building)
    if (isStructure || !isBiologicalKind(kind) || kind === 'sc2_baneling') return true
    return Boolean(sc2DataActorForKind(kind)?.deaths?.Blast)
  }

  #buildCompiledDeathRig(modelKey, deathGltf, team, kind) {
    const deathRoot = cloneFieldRig(deathGltf.scene, !D[kind]?.building)
    deathRoot.scale.setScalar(SC2_SCALE)
    const activeDissolves = []
    deathRoot.traverse(node => {
      if (!node.isMesh) return
      const orig = node.material
      if (isSc2HiddenPassMaterial(orig)) {
        node.visible = false
        node.castShadow = false
        node.receiveShadow = false
        return
      }
      const compiled = Array.isArray(orig)
        ? orig.map(m => compileTeamMaterial(m, team, false, kind))
        : compileTeamMaterial(orig, team, false, kind)
      node.material = compiled
      const primaryMat = Array.isArray(compiled) ? compiled[0] : compiled
      node.castShadow = Boolean(primaryMat && !primaryMat.transparent)
      node.receiveShadow = true
      enablePaddedCulling(node)
      const mats = Array.isArray(compiled) ? compiled : [compiled]
      for (const cm of mats) {
        if (cm?.userData?.sc2DissolveState) {
          activeDissolves.push(cm.userData.sc2DissolveState)
          if (node.castShadow && !node.customDepthMaterial) {
            node.customDepthMaterial = createSc2DissolveDepthMaterial(cm.userData.sc2DissolveState)
          }
        }
      }
    })

    let shrapnelRig = null
    if (modelKey && this.#kindCanBurstShrapnel(kind)) {
      const defaultClip = this.#pickDefaultDeathClip(deathGltf)
      const spec = extractAuthenticShrapnelSpec(modelKey, deathGltf, defaultClip, isSc2HiddenPassMaterial)
      if (spec?.templates?.length) {
        const isStructure = Boolean(D[kind]?.building)
        shrapnelRig = mountAuthenticDeathShrapnel({
          parentRoot: null,
          spec,
          team,
          kind,
          radius: D[kind]?.r ?? 22,
          isStructure,
          seed: 1,
          compileMaterial: compileTeamMaterial,
          surfaceHeightAt: this.surfaceHeightAt,
        })
      }
    }
    return {deathRoot, activeDissolves, shrapnelRig, team: team === 1 ? 1 : 0}
  }

  #applyDeathRigTeam(rig, team, kind) {
    const tSlot = team === 1 ? 1 : 0
    if (!rig || rig.team === tSlot) return rig
    rig.team = tSlot
    const tint = TEAM_COLORS[tSlot] ?? TEAM_COLORS[0]
    const rebindMat = cm => {
      if (!cm) return cm
      if (cm.userData?.sc2DissolveState) {
        cm.sc2TeamColor = tint
        if (cm.userData?.sc2TeamEmissive && cm.emissiveMap && cm.emissive) {
          cm.emissive.copy(tint).lerp(_teamWhiteScratch, 0.16)
        }
        return cm
      }
      if (cm.userData?.sc2Shared) {
        const src = getTslMeta(cm).templateSource
        if (src) return compileTeamMaterial(src, tSlot, false, kind)
      }
      return cm
    }
    rig.deathRoot?.traverse(node => {
      if (!node.isMesh || !node.visible) return
      if (Array.isArray(node.material)) node.material = node.material.map(rebindMat)
      else node.material = rebindMat(node.material)
    })
    rig.shrapnelRig?.setTeam?.(tSlot)
    return rig
  }

  #enqueueGltfTextures(modelKey, gltf) {
    if (!gltf?.scene || this.#queuedTexModels.has(modelKey)) return
    this.#queuedTexModels.add(modelKey)
    for (const tex of collectGltfTextures(gltf.scene)) {
      if (!this.#gpuUploadedTex.has(tex)) {
        this.#gpuTexQueue.push(tex)
      }
    }
  }

  #enqueueDeathPrecompile(modelKey, team, kind, allowRefill = false, common = false) {
    if (this.isDisposed) return
    const isStruct = Boolean(D[kind]?.building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser')
    const maxPool = isStruct ? 2 : 3
    // Team-agnostic pool key: matches `pinKey = ${modelKey}:${kind}` so prewarming player buildings
    // immediately stocks pre-cloned, pre-sliced, shader-compiled death rigs for enemy buildings too.
    const jobKey = `${modelKey}:${kind}`
    const pool = this.#readyDeathPool.get(jobKey)
    if (pool && pool.length >= maxPool) return
    if (!allowRefill && this.#queuedDeathJobs.has(jobKey)) return
    if (allowRefill && this.#deathCompileQueue.some(q => q.jobKey === jobKey)) return
    this.#queuedDeathJobs.add(jobKey)
    this.#deathCompileQueue.push({modelKey, team: team === 1 ? 1 : 0, kind, jobKey,
      mobileRefill: allowRefill && !D[kind]?.building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser',
      priority: allowRefill || isStruct ? 0 : common ? 2 : 1})
    this.#scheduleFieldWarm()
  }

  #idleRefillIndex() {
    if (!this.#fieldActive || typeof requestIdleCallback !== 'function') return -1
    return this.#deathCompileQueue.findIndex(job => job.mobileRefill && this.#pinnedDeathRemains.has(job.jobKey))
  }

  // The general prewarm pump only runs on very light frames. In a crowded
  // match even the approach can exceed that budget. Prime cold mobile-unit
  // variants separately, one texture, slice or async compile per idle turn.
  // Pinned mobile refills may use spare idle time, without a forced timeout.
  #scheduleFieldWarm() {
    if (!this.#deathStage || this.isDisposed || this.#deferPrewarm ||
        this.#compilingDeathJob || this.#compilingLiveShader) return
    const refillOnly = !isProjectilePack(this.#liveShaderQueue[0] ?? '') && !this.#deathCompileQueue.some(job => job.priority)
    if (this.#deathIdle) {
      if (refillOnly || !this.#deathIdle.refillOnly) return
      // A newly visible variant must not wait behind an untimed refill.
      this.#deathIdle.cancel()
      this.#deathIdle = null
    }
    if (refillOnly && this.#idleRefillIndex() < 0) return
    const run = deadline => {
      if (this.#deathIdle?.run !== run) return
      this.#deathIdle = null
      if (this.isDisposed || this.#deferPrewarm || this.#compilingLiveShader || this.#compilingDeathJob) return
      const {renderer,scene,camera,target} = this.#deathStage
      if (isProjectilePack(this.#liveShaderQueue[0] ?? '')) {
        this.#warmModels(renderer,scene,camera,target,false)
        this.#scheduleFieldWarm()
        return
      }
      const queue = this.#deathCompileQueue
      let index = queue.findIndex(job => job.priority === 2)
      if (index < 0) index = queue.findIndex(job => job.priority === 1)
      if (index < 0) {
        index = this.#idleRefillIndex()
        if (index < 0) return
        // A RAF timestamp or timeout is not evidence of idle budget.
        if (deadline?.didTimeout || !(deadline?.timeRemaining?.() >= 2)) {
          this.#scheduleFieldWarm()
          return
        }
      }
      if (index > 0) queue.unshift(queue.splice(index,1)[0])
      this.#pumpDeathPrewarm(renderer,scene,camera,target)
      this.#scheduleFieldWarm()
    }
    if (typeof requestIdleCallback === 'function') {
      const id = refillOnly ? requestIdleCallback(run) : requestIdleCallback(run, {timeout:32})
      this.#deathIdle = {run, refillOnly, cancel: () => cancelIdleCallback(id)}
    } else if (typeof requestAnimationFrame === 'function') {
      const id = requestAnimationFrame(run)
      this.#deathIdle = {run, refillOnly, cancel: () => cancelAnimationFrame(id)}
    }
  }

  #rememberDeathStage(renderer, scene, camera, target) {
    if (!renderer?.isWebGPURenderer || !scene || !camera || !target || this.isDisposed) return
    const previous = this.#deathStage
    if (previous?.renderer !== renderer || previous.scene !== scene || previous.camera !== camera || previous.target !== target) {
      this.#deathStage = {renderer,scene,camera,target}
    }
    this.#scheduleFieldWarm()
  }

  enqueueDeathPrewarm(modelKey, team, kind) {
    this.#enqueueDeathPrecompile(modelKey, team === 1 ? 1 : 0, kind)
  }

  acquireDeathRig(modelKey, deathGltf, team, kind) {
    const jobKey = `${modelKey}:${kind}`
    const pool = this.#readyDeathPool.get(jobKey)
    if (pool && pool.length > 0) {
      const rig = this.#applyDeathRigTeam(pool.pop(), team, kind)
      // Replenish 1 pre-cloned rig in the background for subsequent deaths of this unit kind
      this.#enqueueDeathPrecompile(modelKey, team, kind, true)
      return rig
    }
    return this.#buildCompiledDeathRig(modelKey, deathGltf, team, kind)
  }

  setDeferPrewarm(defer) {
    this.#deferPrewarm = Boolean(defer)
    if (this.#deferPrewarm && this.#deathIdle?.refillOnly) {
      this.#deathIdle.cancel()
      this.#deathIdle = null
    }
    this.vfx.setDeferLoad?.(this.#deferPrewarm)
    if (!this.#deferPrewarm) this.#scheduleFieldWarm()
  }

  flushDeferredPrewarm(races = null) {
    this.#fieldActive = typeof requestAnimationFrame === 'function'
    this.setDeferPrewarm(false)
    // Stagger VFX pack load, HD flipbook streaming, and deferred actor GLB prewarms across
    // separate idle ticks so post-reveal never stacks 90+ decodes + GLB parses into one 800ms block.
    void this.vfx.ensureLoaded()
    setTimeout(() => {
      if (!this.isDisposed && !this.#deferPrewarm) void this.vfx.ensureCombatFlipbooks?.(races)
    }, 480)
    // Tanks often start deploying as soon as they enter sight. Decode the
    // three poses separately from the existing Terran background pack wave.
    if (races?.includes('terran')) {
      const poses = ['siege_tank', 'siege_tank_morph', 'siege_tank_sieged']
      poses.forEach((key, i) => setTimeout(() => {
        if (this.isDisposed || this.#deferPrewarm) return
        this.loadGltf(key, 'idle').then(gltf => {
          if (gltf && this.#resolved.get(key) === gltf) this.#queueLiveShader(key)
        }).catch(err => console.warn('Tank prewarm failed', key, err))
      }, 900 + i * 320))
    }
    if (this.#deferredActorPrewarm.size > 0) {
      const queued = [...this.#deferredActorPrewarm.values()]
      this.#deferredActorPrewarm.clear()
      let idx = 0
      const step = () => {
        if (this.isDisposed || this.#deferPrewarm || idx >= queued.length) return
        const item = queued[idx++]
        this.#prewarmActorAssets(item.kind, item.team, true, item.modelKey)
        if (idx < queued.length) setTimeout(step, 90)
      }
      setTimeout(step, 160)
    }
  }

  async awaitLivePendingLoads() {
    for (let pass = 0; pass < 3; pass++) {
      const liveBatch = [...this.#livePending]
      await Promise.allSettled([
        this.#splatPromise ?? Promise.resolve(),
        ...this.#fieldJobs.values(),
        ...liveBatch,
      ])
      if (this.#livePending.size === 0) break
    }
  }

  async awaitPendingLoads() {
    for (let pass = 0; pass < 4; pass++) {
      const before = this.#cache.size
      await Promise.allSettled([
        this.vfx.ensureLoaded(),
        this.#splatPromise ?? Promise.resolve(),
        ...this.#fieldJobs.values(),
        ...this.#cache.values(),
      ])
      if (this.#cache.size === before) break
    }
  }

  hasPendingLiveGpuPrewarm() {
    return Boolean(
      this.#gpuTexQueue.length > 0 ||
      this.#liveShaderQueue.length > 0 ||
      this.#compilingLiveShader
    )
  }

  hasPendingGpuPrewarm() {
    return Boolean(
      this.vfx.hasPendingGpuPrewarm?.() ||
      this.#gpuTexQueue.length > 0 ||
      this.#liveShaderQueue.length > 0 ||
      this.#deathCompileQueue.length > 0 ||
      this.#compilingLiveShader ||
      this.#compilingDeathJob
    )
  }

  #preferPipeline = false

  /** Amortized idle GPU texture upload + parallel KHR_parallel_shader_compile prewarming for live, VFX & death models. */
  pumpGpuPrewarm(renderer, stageScene, stageCamera, frameDtMs = 16, fieldTarget = null, aggressive = false, liveOnly = false) {
    if (!renderer) return
    if (!liveOnly) this.#rememberDeathStage(renderer,stageScene,stageCamera,fieldTarget)
    // In live gameplay, `frameDtMs` is actual CPU draw work time (or caller-gated idle budget);
    // back off above 8.5 ms so prewarming drains smoothly on 60/75/90/120 Hz displays without frame spikes.
    if (!aggressive) {
      if (frameDtMs > 8.5) return
      if (pumpHdTextureSwaps(renderer, frameDtMs, 1) > 0) return
      // A large flipbook/texture backlog used to defer every live and death
      // pipeline until after first contact. Alternate within the same budget.
      const canCompile = !this.#compilingLiveShader && !this.#compilingDeathJob &&
        (this.#liveShaderQueue.length || (!liveOnly && this.#deathCompileQueue.length))
      this.#preferPipeline = Boolean(canCompile && !this.#preferPipeline)
      if (!this.#preferPipeline) {
        if (this.vfx.pumpGpuPrewarm(renderer, 1, fieldTarget, stageScene, stageCamera)) return
        while (this.#gpuTexQueue.length > 0) {
          const tex = this.#gpuTexQueue.shift()
          if (!tex || this.#gpuUploadedTex.has(tex) || !tex.image) continue
          this.#gpuUploadedTex.add(tex)
          safeInitTexture(renderer, tex)
          return
        }
      }
    } else {
      pumpHdTextureSwaps(renderer, 0, 32)
      this.vfx.pumpGpuPrewarm(renderer, 24, fieldTarget, stageScene, stageCamera)
      let texUploaded = 0
      while (texUploaded < 24 && this.#gpuTexQueue.length > 0) {
        const tex = this.#gpuTexQueue.shift()
        if (!tex || this.#gpuUploadedTex.has(tex) || !tex.image) continue
        this.#gpuUploadedTex.add(tex)
        safeInitTexture(renderer, tex)
        texUploaded++
      }
    }

    if (this.#warmModels(renderer,stageScene,stageCamera,fieldTarget,aggressive)) return
    // Defer death-shrapnel slicing & death Remains shader precompilation to amortized post-reveal idle frames
    if (aggressive || liveOnly) return
    this.#pumpDeathPrewarm(renderer,stageScene,stageCamera,fieldTarget)
  }

  #warmModels(renderer,stageScene,stageCamera,fieldTarget,aggressive) {
    // 2. Parallel KHR_parallel_shader_compile pre-warm for newly streamed live unit materials before they spawn.
    // Behind the loading screen (`aggressive === true`), batch up to 24 live models into ONE compileAsync pass
    // so ANGLE/Metal GPU shader disk cache resolves all programs in parallel (~10-25 ms) instead of 24 serial frames.
    if (!this.#compilingLiveShader && (aggressive || !this.#compilingDeathJob) && this.#liveShaderQueue.length > 0 && stageScene && stageCamera) {
      const maxBatch = aggressive ? 24 : 1
      const batchHolder = new T.Group()
      const tempMats = []
      const tempRacks = []
      const warmingWarps = []
      let fieldPalette
      let mountedCount = 0
      while (mountedCount < maxBatch && this.#liveShaderQueue.length > 0) {
        const modelKey = this.#liveShaderQueue.shift()
        const gltf = modelKey ? this.getResolvedGltf(modelKey) : null
        if (!gltf?.scene || !gltfHasVisibleMesh(gltf.scene)) continue
        const clone = SkeletonUtils.clone(gltf.scene)
        // Projectile clones in Sc2VfxRuntime retain their original bone count.
        // Padding here changes the vertex shader and misses the live pipeline.
        if (!isProjectilePack(modelKey)) normalizeSkinnedRigs(clone)
        if (isProjectilePack(modelKey)) {
          // Use the unmodified projectile surfaces and the same lighting flags
          // as Sc2VfxRuntime. Unit team-paint shaders cannot warm this path.
          clone.traverse(node => {
            if (!node.isMesh) return
            node.castShadow = node.receiveShadow = node.frustumCulled = false
          })
        } else if (modelKey === 'protoss_build') {
          // Do not let a live start reparent meshes during compileAsync.
          // Warm a second independent site only behind the loading curtain.
          warmingWarps.push(this.acquireProtossWarp(gltf, clone))
          if (aggressive && this.#idleProtossWarps.length === 0) {
            const spare = this.acquireProtossWarp(gltf)
            warmingWarps.push(spare)
            batchHolder.add(spare.holder)
          }
          const unitWarp = buildProtossUnitWarpRig(18)
          batchHolder.add(unitWarp.holder)
          if (!this.#pinnedProtossUnitWarp) {
            this.#pinnedProtossUnitWarp = unitWarp
          } else {
            tempMats.push(...unitWarp.ownedMats)
          }
        } else {
          const inferredKind = modelKey === 'zerg_build'
            ? 'sc2_hatchery'
            : modelKey === 'terran_build'
              ? 'sc2_barracks'
              : HERO_RIGS[modelKey] ? heroShaderKind(modelKey) : ('sc2_' + modelKey)
          clone.traverse(node => {
            if (!node.isMesh) return
            if (isSc2HiddenPassMaterial(node.material)) {
              node.visible = false
              return
            }
            // Carry minerals use the crystal pipeline. Keep preview and live keys identical.
            const compilePrewarmMat = m => compileTeamMaterial(m, 0, false,
              modelKey.startsWith('carry_') ? modelKey : inferredKind)
            if (D[inferredKind]?.building && isSc2ProtossKind(inferredKind)) {
              // Match the actual skinned geometry, field lighting and blend state.
              // The sibling belongs only to this batch, never to the live scene.
              const shell = node.clone(false)
              const warm = src => acquireWarpSurface(src, 0, false, inferredKind, 0.76)
              shell.material = Array.isArray(node.material) ? node.material.map(warm) : warm(node.material)
              shell.castShadow = false
              shell.receiveShadow = true
              shell.frustumCulled = false
              shell.renderOrder = RENDER_ORDER.MODEL_TRANSPARENT
              batchHolder.add(shell)
              if (Array.isArray(shell.material)) tempMats.push(...shell.material)
              else tempMats.push(shell.material)
            }
            const compiled = Array.isArray(node.material)
              ? node.material.map(compilePrewarmMat)
              : compilePrewarmMat(node.material)
            node.material = compiled
            const firstMat = Array.isArray(compiled) ? compiled[0] : compiled
            node.castShadow = Boolean(firstMat && !firstMat.transparent)
            node.receiveShadow = true
            node.frustumCulled = false
            // The packed field draw binds 160 joints even if a single unit
            // uses the smaller bucket. Compile that layout alongside the
            // opening mobile models using the very same geometry/material.
            if (node.isSkinnedMesh && node.skeleton.bones.length === 64 &&
                D[inferredKind] && !D[inferredKind].building && compiled?.userData?.sc2Shared &&
                !compiled.transparent && node.geometry.attributes.skinIndex?.array instanceof Uint16Array) {
              fieldPalette ??= new T.Skeleton(Array(160).fill(_SHARED_PAD_BONE), Array(160).fill(_SHARED_PAD_INV))
              const packed = new T.SkinnedMesh(node.geometry, compiled)
              packed.bind(fieldPalette, node.bindMatrix)
              packed.castShadow = node.castShadow
              packed.receiveShadow = true
              packed.frustumCulled = false
              batchHolder.add(packed)
            }
            if (Array.isArray(compiled)) tempMats.push(...compiled)
            else if (compiled) tempMats.push(compiled)
          })
          const suit = modelKey === 'marauder' && (this.suitField('04A') ?? this.suitField('02D') ?? this.suitField('03'))
          if (suit) {
            const {body,rack} = suit.mount(clone, null, 0)
            tempMats.push(body.material)
            if (rack) {
              tempRacks.push(rack)
              // The launcher covers were added after the live mesh traversal.
              for (const {mesh} of rack.lids?.parts ?? []) mesh.frustumCulled = false
            }
          }
        }
        batchHolder.add(clone)
        mountedCount++
      }
      if (mountedCount > 0) {
        this.#compilingLiveShader = true
        const doneLive = () => {
          batchHolder.clear()
          fieldPalette?.dispose()
          for (const ctrl of warmingWarps) this.releaseProtossWarp(ctrl)
          for (const rack of tempRacks) {
            rack.dispose()
            rack.rig.dispose()
          }
          for (const m of tempMats) disposeSc2Material(m)
          this.#compilingLiveShader = false
          this.#scheduleFieldWarm()
        }
        // Field shaders render into the linear composite (`fieldTarget`, workingColorSpace = srgb-linear).
        // Serializing `compileAsync` via `safeCompile` prevents concurrent precompiles from clobbering
        // Three.js WebGPURenderer's shared `_precompilationState` and `_callDepth`.
        safeCompile(renderer, batchHolder, stageCamera, stageScene, fieldTarget).then(doneLive, doneLive)
        return true
      }
    }
    return false
  }

  #pumpDeathPrewarm(renderer, stageScene, stageCamera, fieldTarget) {
    if (!this.#compilingDeathJob && this.#deathCompileQueue.length > 0 && stageScene && stageCamera) {
      const head = this.#deathCompileQueue[0]
      const gltf = this.getResolvedGltf(head.modelKey)
      if (!gltf || !gltfHasVisibleMesh(gltf.scene)) {
        this.#deathCompileQueue.shift()
        return
      }
      const isStructHead = Boolean(D[head.kind]?.building && head.kind !== 'sc2_mineral' && head.kind !== 'sc2_geyser')
      const maxPool = isStructHead ? 2 : 3
      const existingPool = this.#readyDeathPool.get(head.jobKey)
      if (existingPool && existingPool.length >= maxPool) {
        this.#deathCompileQueue.shift()
        return
      }

      // Upload at most one original texture per turn.
      for (const tex of collectGltfTextures(gltf.scene)) {
        if (tex.image && !this.#gpuUploadedTex.has(tex)) {
          this.#gpuUploadedTex.add(tex)
          safeInitTexture(renderer, tex)
          return
        }
      }

      // A biological unit without a Blast model can still burst from its
      // Normal death (or Eviscerate). Prime the real fragment shaders but
      // leave selection of the actual clip and seeded pieces to fall().
      const pooledBurst = this.#kindCanBurstShrapnel(head.kind)
      const deaths = !pooledBurst && !this.#pinnedDeathRemains.has(head.jobKey)
        ? fieldActorData(head.kind,head.modelKey.replace(/_death$/, ''))?.deaths : null
      const warmBurst = deaths && [deaths.Normal, deaths.Eviscerate].some(entry =>
        entry?.modelKey === head.modelKey || entry?.variationModelKeys?.includes(head.modelKey))
      let warmSpec = null
      if (pooledBurst || warmBurst) {
        const defaultClip = this.#pickDefaultDeathClip(gltf)
        if (!hasCachedShrapnelSpec(head.modelKey, defaultClip)) {
          extractAuthenticShrapnelSpec(head.modelKey, gltf, defaultClip, isSc2HiddenPassMaterial)
          return
        }
        if (warmBurst) warmSpec = extractAuthenticShrapnelSpec(head.modelKey, gltf, defaultClip, isSc2HiddenPassMaterial)
      }

      const job = this.#deathCompileQueue.shift()
      const rig = this.#buildCompiledDeathRig(job.modelKey, gltf, job.team, job.kind)
      const pinKey = `${job.modelKey}:${job.kind}`

      // Fast path for refills: shaders for this `modelKey:kind` are already compiled & pinned for the whole match!
      if (this.#pinnedDeathRemains.has(pinKey)) {
        let list = this.#readyDeathPool.get(job.jobKey)
        if (!list) {
          list = []
          this.#readyDeathPool.set(job.jobKey, list)
        }
        if (list.length < maxPool) list.push(rig)
        if (list.length < maxPool) {
          this.#enqueueDeathPrecompile(job.modelKey, job.team, job.kind, true)
        }
        return
      }

      const isStructure = Boolean(D[job.kind]?.building && job.kind !== 'sc2_mineral' && job.kind !== 'sc2_geyser')
      const compileHolder = new T.Group()
      compileHolder.add(rig.deathRoot)
      const warmOnly = warmSpec && mountAuthenticDeathShrapnel({
        spec: warmSpec, team: job.team, kind: job.kind, radius: D[job.kind]?.r ?? 22,
        isStructure, compileMaterial: compileTeamMaterial,
      })
      const fragments = rig.shrapnelRig ?? warmOnly
      if (fragments) {
        fragments.setPrewarmVisible(true)
        compileHolder.add(fragments.holder)
        fragments.addPrewarmVariants(compileHolder)
      }

      const savedMeshes = []
      compileHolder.traverse(node => {
        if (node.isMesh) {
          // The warm rig sits at the origin, outside the battlefield camera.
          // Remains also binds hidden children; restore every one before pooling.
          savedMeshes.push({node, liveMat: node.material, dissolveDepth: node.customDepthMaterial, cull: node.frustumCulled})
          node.frustumCulled = false
        }
      })
      const tempRemains = new Remains(compileHolder, false, undefined, isStructure)
      for (const item of savedMeshes) {
        if (item.dissolveDepth || tempRemains.depth) {
          const mats = Array.isArray(item.node.material) ? [...item.node.material] : [item.node.material]
          if (item.dissolveDepth) mats.push(item.dissolveDepth)
          if (tempRemains.depth) mats.push(tempRemains.depth)
          item.node.material = mats
        }
      }

      this.#compilingDeathJob = true
      const finalize = () => {
        // Detach tempRemains without disposing it; keep it pinned for the match so WebGLProgram refcount never drops to 0
        tempRemains.bindings.length = 0
        for (const item of savedMeshes) {
          item.node.material = item.liveMat
          item.node.customDepthMaterial = item.dissolveDepth
          item.node.frustumCulled = item.cull
        }
        rig.shrapnelRig?.setPrewarmVisible(false)
        compileHolder.clear()
        warmOnly?.dispose()
        if (this.isDisposed) {
          tempRemains.dispose()
          rig.shrapnelRig?.dispose()
          const released = new Set()
          rig.deathRoot.traverse(node => releaseSkin(node, released))
          this.#compilingDeathJob = false
          return
        }
        if (!this.#pinnedDeathRemains.has(pinKey)) {
          this.#pinnedDeathRemains.set(pinKey, tempRemains)
        } else {
          tempRemains.dispose()
        }
        let list = this.#readyDeathPool.get(job.jobKey)
        if (!list) {
          list = []
          this.#readyDeathPool.set(job.jobKey, list)
        }
        if (list.length < maxPool) {
          list.push(rig)
        }
        if (list.length < maxPool) {
          this.#enqueueDeathPrecompile(job.modelKey, job.team, job.kind, true)
        }
        this.#compilingDeathJob = false
        this.#scheduleFieldWarm()
      }

      safeCompile(renderer, compileHolder, stageCamera, stageScene, fieldTarget).then(finalize, finalize)
    }
  }

  prewarmKind(kind, team = 0, skinMode = 'sc2', rosterMode = 'sc2') {
    // The predictive queue prefixes all unit stems, including SCX packs.
    if (kind.startsWith('sc2_scx_')) kind = kind.slice(4)
    const modelKey = SC_HERO_ALL_SPECS[kind]?.modelKey ?? (kind.startsWith('sc2_') ? kind.slice(4) : kind)
    if (modelKey === 'marauder' && (skinMode === 'custom' || rosterMode === 'custom')) {
      void this.loadMarauderField(rosterMode === 'custom' ? '04A' : '02D').catch(err => console.warn('Suit preload failed, retry on spawn', err))
    }
    if (SC2_MODEL_PACKS[modelKey]) this.loadGltf(modelKey, 'live').catch(() => {})
    this.#prewarmActorAssets(kind, team)
  }

  #prewarmActorAssets(kind, team = 0, includeMorphPeers = true, liveKey = kind) {
    this.vfx.ensureLoaded()
    for (const key of heroAttachments[liveKey] ?? []) {
      this.loadGltf(key,'idle').catch(error => console.warn('英雄关联模型预载失败',key,error))
      if (HERO_RIGS[key + '_death']) {
        this.loadGltf(key + '_death','idle').catch(error => console.warn('英雄形态阵亡模型预载失败',key,error))
      }
    }
    if (!includeMorphPeers) {
      const peerModelKey = kind.startsWith('sc2_') ? kind.slice(4) : kind
      if (SC2_MODEL_PACKS[peerModelKey]) this.loadGltf(peerModelKey, 'idle').catch(() => {})
    }
    if (isSc2WorkerKind(kind) || kind === 'sc2_mule') {
      const gas = kind === 'sc2_probe' ? 'carry_gas_protoss' : kind === 'sc2_drone' ? 'carry_gas_zerg' : 'carry_gas_terran'
      for (const ck of ['carry_mineral', gas]) {
        if (SC2_MODEL_PACKS[ck]) this.loadGltf(ck, 'live').catch(() => {})
      }
    }
    if (D[kind]?.building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser') {
      const bk = isSc2ZergKind(kind) ? 'zerg_build' : isSc2ProtossKind(kind) ? 'protoss_build' : 'terran_build'
      if (SC2_MODEL_PACKS[bk]) this.loadGltf(bk, 'live').catch(() => {})
      const plKey = placementFor(kind)?.modelKey
      if (plKey && SC2_MODEL_PACKS[plKey]) this.loadGltf(plKey, 'idle').catch(() => {})
    }
    const actorData = fieldActorData(kind, liveKey)
    if (actorData?.deaths) {
      const tSlot = team === 1 ? 1 : 0
      for (const [dType, entry] of Object.entries(actorData.deaths)) {
        const keys = entry?.variationModelKeys?.length
          ? entry.variationModelKeys
          : (entry?.modelKey ? [entry.modelKey] : [])
        for (const mk of keys) {
          if (mk && SC2_MODEL_PACKS[mk]) {
            this.loadGltf(mk, 'idle').then(gltf => {
              if (
                gltf &&
                (dType === 'Normal' ||
                  dType === 'Blast' ||
                  dType === 'Eviscerate' ||
                  dType === 'Fire' ||
                  dType === 'Disintegrate' ||
                  dType === 'Electrocute' ||
                  dType === 'UnderConstruction')
              ) {
                this.#enqueueDeathPrecompile(mk, tSlot, kind, false, dType === 'Normal' || dType === 'Blast')
              }
            }).catch(() => {})
          }
        }
      }
    }
    const unitData = sc2DataUnitForKind(kind)
    if (unitData?.weapons) {
      for (const w of unitData.weapons) {
        this.vfx.prepareWeapon(w.weapon)
        const atk = sc2AttackActorForWeapon(w.weapon)
        if (atk?.launchModelKey && SC2_MODEL_PACKS[atk.launchModelKey]) {
          this.loadGltf(atk.launchModelKey, 'idle').catch(() => {})
        }
      }
    }
    const dedicatedMorphKey = MORPH_DEDICATED_MODEL_FOR_KIND[kind]
    if (dedicatedMorphKey && SC2_MODEL_PACKS[dedicatedMorphKey]) {
      this.loadGltf(dedicatedMorphKey, 'idle').catch(() => {})
    }
    if (includeMorphPeers && MORPH_PREWARM_PEERS[kind]) {
      for (const peerKind of MORPH_PREWARM_PEERS[kind]) {
        this.#prewarmActorAssets(peerKind, team, false)
      }
    }
  }

  #holoPrewarmed = false
  #pinnedHoloMats = []
  #fieldWarmResources = []

  /** Pre-compile shared static & 160-bone skinned hologram, additive, and decal pipelines behind the loading screen. */
  async prewarmHologramPipelines(renderer, camera, scene, fieldTarget = null) {
    this.#rememberDeathStage(renderer,scene,camera,fieldTarget)
    if (this.#holoPrewarmed || !renderer || !camera || !scene) return
    this.#holoPrewarmed = true
    await this.#splatPromise
    if (this.isDisposed) return
    const dummyMap = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, T.RGBAFormat)
    dummyMap.colorSpace = T.SRGBColorSpace
    dummyMap.needsUpdate = true
    const dummyMap2 = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, T.RGBAFormat)
    dummyMap2.colorSpace = T.SRGBColorSpace
    dummyMap2.needsUpdate = true
    const dummyNorm = new T.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, T.RGBAFormat)
    dummyNorm.needsUpdate = true
    const holder = new T.Group()
    const makeSkinnedGeo = (withTangent = false, withUv1 = false) => {
      const g = new T.BoxGeometry(1, 1, 1)
      const vc = g.attributes.position.count
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(vc * 4), 4))
      const w = new Float32Array(vc * 4)
      for (let i = 0; i < vc; i++) w[i * 4] = 1
      g.setAttribute('skinWeight', new T.Float32BufferAttribute(w, 4))
      if (withTangent) {
        const t = new Float32Array(vc * 4)
        for (let i = 0; i < vc; i++) { t[i * 4] = 1; t[i * 4 + 3] = 1 }
        g.setAttribute('tangent', new T.Float32BufferAttribute(t, 4))
      }
      if (withUv1) {
        g.setAttribute('uv1', new T.Float32BufferAttribute(new Float32Array(vc * 2), 2))
      }
      return g
    }
    const staticGeo = new T.BoxGeometry(1, 1, 1)
    this.#groundTiles.warm(renderer,holder,staticGeo,this.#gpuUploadedTex)
    const skinnedGeo = makeSkinnedGeo(false, false)
    const skinnedTanGeo = makeSkinnedGeo(true, false)
    const skinnedDecalGeo = makeSkinnedGeo(true, true)
    const bone64 = new T.Bone()
    const skel64 = padSkeletonForSharing(new T.Skeleton([bone64]))
    const bones160 = Array.from({length: 65}, () => new T.Bone())
    const skel160 = padSkeletonForSharing(new T.Skeleton(bones160))
    holder.add(bone64, bones160[0])

    const holoSpecs = [
      {map: dummyMap, normalMap: dummyNorm},
      {map: dummyMap, normalMap: null},
    ]
    const createdMats = []
    const makeTriad = (mat, recvShadow = false) => {
      const m1 = new T.Mesh(staticGeo, mat)
      m1.frustumCulled = false
      m1.receiveShadow = recvShadow
      holder.add(m1)
      for (const sk of [skel64, skel160]) {
        const m2 = new T.SkinnedMesh(skinnedGeo, mat)
        m2.frustumCulled = false
        m2.receiveShadow = recvShadow
        m2.bind(sk)
        const m3 = new T.SkinnedMesh(skinnedTanGeo, mat)
        m3.frustumCulled = false
        m3.receiveShadow = recvShadow
        m3.bind(sk)
        holder.add(m2, m3)
      }
    }
    makeTriad(_sharedHoloDepthMat)
    for (const spec of holoSpecs) {
      const hm = compileHologramMaterial(spec, 'sc2_refinery')
      createdMats.push(hm)
      makeTriad(hm)
    }
    // Prewarm shared 1-map & 2-map additive glow materials (Factory, Starport, Barracks, VFX)
    const addSingle = compileAdditiveMaterial({map: dummyMap, color: new T.Color(1, 1, 1), opacity: 1}, 0, 'sc2_factory')
    const addDual = compileAdditiveMaterial({map: dummyMap, emissiveMap: dummyMap2, color: new T.Color(1, 1, 1), emissive: new T.Color(1, 1, 1), opacity: 1}, 0, 'sc2_factory')
    createdMats.push(addSingle, addDual)
    makeTriad(addSingle, true)
    makeTriad(addDual, true)
    // Prewarm Terran decal building archetype (uv1 + tangent + 64/160 bones, used by Factory / Starport / etc.)
    const decalSrc = new T.MeshStandardMaterial({
      map: dummyMap,
      normalMap: dummyNorm,
      roughnessMap: dummyMap,
      metalnessMap: dummyMap,
      emissiveMap: dummyMap2,
      emissive: new T.Color(0xffffff),
    })
    decalSrc.userData = {sc2Decal: 'terran'}
    const decalMat = compileTeamMaterial(decalSrc, 0, false, 'sc2_factory')
    createdMats.push(decalMat)
    for (const sk of [skel64, skel160]) {
      const mDecal = new T.SkinnedMesh(skinnedDecalGeo, decalMat)
      mDecal.frustumCulled = false
      mDecal.castShadow = true
      mDecal.receiveShadow = true
      mDecal.bind(sk)
      holder.add(mDecal)
    }

    // Mixed squads can arrive without any opening actors of their faction.
    // Warm the shared opaque body graph for both vertex layouts. Match the
    // GLB samplers as well as the 160-joint field palette: WebGPU includes
    // sampler state and the optional second UV set in the program key.
    // No extra faction assets, actor creation or changes to live materials.
    if (renderer.isWebGPURenderer) {
      const swatch = srgb => {
        const tex = new T.DataTexture(new Uint8Array([255,255,255,255]),1,1)
        tex.wrapS = tex.wrapT = T.RepeatWrapping
        tex.magFilter = T.LinearFilter
        tex.minFilter = T.LinearMipmapLinearFilter
        tex.generateMipmaps = true
        if (srgb) tex.colorSpace = T.SRGBColorSpace
        tex.needsUpdate = true
        return tex
      }
      // WebGPU merges identical texture bindings during graph construction.
      // Only AO, roughness and metalness share the packed ORM source on GLB.
      // Sharing the normal or specular input would silently alter lighting.
      const base = swatch(true), linear = swatch(false), glow = swatch(true)
      const normal = swatch(false), specular = swatch(true)
      this.#fieldWarmResources.push(base,linear,glow,normal,specular)
      for (const [kind, emission] of [['sc2_zealot',true], ['sc2_zergling',true], ['sc2_zergling',false]]) {
        const src = new T.MeshPhysicalMaterial({
          map:base, metalness:1, roughness:1, metalnessMap:linear, roughnessMap:linear,
          normalMap:normal, aoMap:linear, specularColorMap:specular, emissiveMap:emission ? glow : null,
          emissive:emission ? 0xffffff : 0,
        })
        const surface = compileTeamMaterial(src, 0, false, kind)
        this.#fieldWarmResources.push(src, surface)
        for (const geo of [skinnedTanGeo,skinnedDecalGeo]) {
          const mesh = new T.SkinnedMesh(geo, surface)
          mesh.bind(skel160)
          mesh.frustumCulled = false
          mesh.receiveShadow = mesh.castShadow = true
          holder.add(mesh)
        }
      }
    }

    // Also precompile one real placement hologram rig (if preloaded) and recycle its materials
    // straight into `_holoMatPool` so the very first Refinery / Depot hover compiles 0 pipelines.
    let realHoloRig = null
    const refHoloGltf = this.getResolvedGltf('placement_refinery') ?? this.getResolvedGltf('placement_supply_depot')
    if (refHoloGltf) {
      realHoloRig = createSc2HologramRig(refHoloGltf, 'sc2_refinery', 'placement_refinery')
      holder.add(realHoloRig.root)
    }

    await safeCompile(renderer, holder, camera, scene, fieldTarget)
    realHoloRig?.dispose()
    holder.clear()
    staticGeo.dispose()
    skinnedGeo.dispose()
    skinnedTanGeo.dispose()
    skinnedDecalGeo.dispose()
    decalSrc.dispose()
    skel64.dispose()
    skel160.dispose()
    // Keep one pinned reference per variant so nodeBuilderCache never evicts on teardown.
    for (const hm of createdMats) {
      this.#pinnedHoloMats.push(hm)
    }
  }

  hasPlacementModel(kind) {
    if (this.wc3?.hasPlacementModel(kind)) return true
    const plKey = placementFor(kind)?.modelKey
    return Boolean(plKey && SC2_MODEL_PACKS[plKey])
  }

  buildingFacingYaw(kind) {
    if (this.wc3?.hasPlacementModel(kind)) return -Math.PI/4
    return sc2BuildingFacingYaw(kind)
  }

  createPlacementHologram(kind, onReady) {
    if (this.wc3?.hasPlacementModel(kind)) return this.wc3.createPlacementHologram(kind,onReady)
    const hero = SC_HERO_ALL_SPECS[kind]
    const info = placementFor(kind)
    if (!info || !SC2_MODEL_PACKS[info.modelKey]) return null
    const gltf = this.getResolvedGltf(info.modelKey)
    if (!gltf) {
      this.loadGltf(info.modelKey).then(loaded => {
        if (loaded) {
          this.revision++
          onReady?.()
        }
      }).catch(() => {})
      return null
    }
    const rig = createSc2HologramRig(gltf, ALTAR_SPLATS[kind] ? kind : hero?.prototype ?? kind, info.modelKey, info.dedicated)
    if (hero) rig.root.scale.setScalar(hero.modelScale)
    return rig
  }

  preloadBuildRigs(races) {
    void this.loadBuildingSplats()
    const active = Array.isArray(races) && races.length ? races : ['terran', 'zerg', 'protoss']
    const wanted = active.flatMap(r => [`${r}_build`, `carry_gas_${r}`])
    if (active.some(r => ['terran','zerg','protoss'].includes(r))) wanted.push('carry_mineral')
    return Promise.all(
      wanted
        .filter(k => Boolean(SC2_MODEL_PACKS[k]))
        .map(k => this.loadGltf(k, 'live').catch(() => null)),
    )
  }

  preloadModels(modelKeys) {
    if (!Array.isArray(modelKeys) || !modelKeys.length) return Promise.resolve([])
    return Promise.all(
      modelKeys
        .filter(k => Boolean(SC2_MODEL_PACKS[k]))
        .map(k => this.loadGltf(k, 'live').catch(() => null)),
    )
  }

  setPoolLimits(perKey = 24, maxTotal = 96) {
    this.#livePoolPerKey = Math.max(2, Math.round(Number(perKey) || 24))
    this.#livePoolMax = Math.max(this.#livePoolPerKey, Math.round(Number(maxTotal) || 96))
    for (const [key, list] of this.#liveActorPool) {
      while (list.length > this.#livePoolPerKey) {
        const v = list.pop()
        v?.hardDispose()
        this.#liveActorPoolTotal = Math.max(0, this.#liveActorPoolTotal - 1)
      }
      if (list.length === 0) this.#liveActorPool.delete(key)
    }
    if (this.#liveActorPoolTotal > this.#livePoolMax) {
      for (const [key, list] of this.#liveActorPool) {
        while (list.length > 0 && this.#liveActorPoolTotal > this.#livePoolMax) {
          const v = list.pop()
          v?.hardDispose()
          this.#liveActorPoolTotal = Math.max(0, this.#liveActorPoolTotal - 1)
        }
        if (list.length === 0) this.#liveActorPool.delete(key)
        if (this.#liveActorPoolTotal <= this.#livePoolMax) break
      }
    }
  }

  releaseLiveView(view) {
    if (this.isDisposed || !view || this.#liveActorPoolTotal >= this.#livePoolMax) return false
    const key = view.poolKey
    let list = this.#liveActorPool.get(key)
    if (!list) {
      list = []
      this.#liveActorPool.set(key, list)
    }
    if (list.length >= this.#livePoolPerKey) return false
    list.push(view)
    this.#liveActorPoolTotal++
    return true
  }

  // An owned queue gives us time to bind the first skeleton before the
  // trained unit exists. Use the normal loader, shaders and bounded pool.
  prepareTraining(modelKey,kind) {
    if (!modelKey || !SC2_MODEL_PACKS[modelKey] || !D[kind] || D[kind].building || this.isDisposed) return
    const key=modelKey+':'+kind+':0'
    if (this.#trainingSeen.has(key)) return
    this.#trainingSeen.add(key)
    if (this.#liveActorPool.get(key)?.length) return
    this.#trainingQueue.set(key,{modelKey,kind})
    this.#warmNextTraining()
  }

  #warmNextTraining() {
    if (this.#trainingBusy || this.isDisposed || !this.#trainingQueue.size) return
    const [key,{modelKey,kind}]=this.#trainingQueue.entries().next().value
    this.#trainingQueue.delete(key)
    this.#trainingBusy=true
    const seen=this.#trainingSeen
    this.loadGltf(modelKey,'live').then(gltf=>{
      if (!gltf || this.isDisposed || seen!==this.#trainingSeen) return
      return new Promise(resolve=>{
        if (globalThis.requestIdleCallback) globalThis.requestIdleCallback(resolve,{timeout:300})
        else setTimeout(resolve,16)
      }).then(()=>{
        if (this.isDisposed || seen!==this.#trainingSeen || this.#liveActorPoolTotal>=this.#livePoolMax) return
        this.prewarmLivePool(modelKey,kind,0,1)
      })
    }).catch(error=>console.warn('训练模型预装失败，保留正常出场路径',kind,error)).finally(()=>{
      this.#trainingBusy=false
      this.#warmNextTraining()
    })
  }

  resetTraining() {
    this.#trainingSeen=new Set()
    this.#trainingQueue.clear()
  }

  prewarmLivePool(modelKey, kind, team, count = 4) {
    const gltf = this.getResolvedGltf(modelKey)
    if (!gltf || this.isDisposed) return 0
    const key = `${modelKey}:${kind}:${team}`
    const existing = this.#liveActorPool.get(key)?.length ?? 0
    const toMake = Math.max(0, count - existing)
    let created = 0
    for (let i = 0; i < toMake; i++) {
      const v = new Sc2ActorView(modelKey, kind, team, gltf, Promise.resolve(gltf), this, () => { this.revision++ }, null, false)
      v.dispose()
      created++
    }
    return created
  }

  /** Returns one pre-built `deathRoot` per cached `#readyDeathPool` key for offscreen shadow+color pre-rendering. */
  peekReadyDeathRoots() {
    const roots = []
    for (const list of this.#readyDeathPool.values()) {
      const rig = list?.[0]
      if (rig?.deathRoot) roots.push(rig.deathRoot)
    }
    return roots
  }

  create(modelKey, kind, team, entityId = 0, initialEntity = null, lowBack = false) {
    if (this.#deferPrewarm) {
      this.#deferredActorPrewarm.set(`${kind}:${modelKey}:${team}`, {kind, team, modelKey})
    } else {
      // A single snapshot often contains a whole squad. Process the death,
      // weapon and morph graph once per kind/team, including mixed squads.
      const key = `${kind}:${modelKey}:${team}`
      if (!this.#batchPrewarm.has(key)) {
        if (!this.#batchPrewarm.size) queueMicrotask(() => this.#batchPrewarm.clear())
        this.#batchPrewarm.add(key)
        this.#prewarmActorAssets(kind, team, true, modelKey)
      }
    }
    let resolvedKey = modelKey
    if (kind === 'sc2_mineral' && modelKey === 'mineral_field') {
      const variants = ['mineral_field', 'mineral_field_alt1', 'mineral_field_alt2', 'mineral_field_alt3', 'mineral_field_alt4']
      const pick = variants[Math.abs(entityId) % variants.length]
      if (SC2_MODEL_PACKS[pick]) resolvedKey = pick
    }
    if (!lowBack && !D[kind]?.building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser') {
      const poolKey = `${resolvedKey}:${kind}:${team}`
      const pool = this.#liveActorPool.get(poolKey)
      if (pool && pool.length > 0) {
        const recycled = pool.pop()
        this.#liveActorPoolTotal = Math.max(0, this.#liveActorPoolTotal - 1)
        return recycled.reinitForPool(entityId, initialEntity)
      }
    }
    const version = suitVersion(initialEntity)
    const needsField = lowBack && !this.suitField(version)
    const motion = this.loadGltf(resolvedKey)
    return new Sc2ActorView(
      resolvedKey,
      kind,
      team,
      needsField ? null : this.getResolvedGltf(resolvedKey),
      needsField ? Promise.all([motion, this.loadMarauderField(version)]).then(([rig]) => rig) : motion,
      this,
      () => { this.revision++ },
      initialEntity,
      lowBack,
    )
  }

  /** Bounded LRU eviction between matches so multi-faction sessions retain hot models without unbounded VRAM growth. */
  pruneCacheIfOverLimit(maxModels = 116) {
    if (this.#resolved.size <= maxModels) return 0
    const keepAlways = new Set([
      'mineral_field', 'mineral_field_alt1', 'mineral_field_alt2', 'mineral_field_alt3', 'mineral_field_alt4',
      'vespene_geyser', 'carry_mineral', 'carry_gas_terran', 'carry_gas_zerg', 'carry_gas_protoss',
      'terran_build', 'zerg_build', 'protoss_build', 'thor',
    ])
    const candidates = [...this.#resolved.keys()]
      .filter(k => !keepAlways.has(k))
      .sort((a, b) => (this.#lruOrder.get(a) ?? 0) - (this.#lruOrder.get(b) ?? 0))
    const targetEvict = this.#resolved.size - maxModels
    let evicted = 0
    for (const key of candidates) {
      if (evicted >= targetEvict) break
      const gltf = this.#resolved.get(key)
      for (const [pk, list] of this.#liveActorPool) {
        if (pk.startsWith(key + ':')) {
          for (const v of list) v.hardDispose()
          this.#liveActorPoolTotal = Math.max(0, this.#liveActorPoolTotal - list.length)
          this.#liveActorPool.delete(pk)
        }
      }
      this.#resolved.delete(key)
      this.#cache.delete(key)
      this.#lruOrder.delete(key)
      this.#queuedTexModels.delete(key)
      this.#queuedLiveShaders.delete(key)
      gltf?.scene?.traverse(node => {
        if (!node.isMesh) return
        node.geometry?.dispose()
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (const m of mats) {
          evictCompiledMaterialsForSource(m)
          m?.dispose()
        }
      })
      evicted++
    }
    return evicted
  }

  dispose() {
    this.isDisposed = true
    this.resetTraining()
    this.#fieldQueue.dispose()
    for (const resource of this.#fieldWarmResources) resource.dispose()
    this.#fieldWarmResources.length = 0
    this.#deathIdle?.cancel()
    this.#deathIdle = null
    this.#deathStage = null
    for (const list of this.#liveActorPool.values()) {
      for (const v of list) v.hardDispose()
    }
    this.#liveActorPool.clear()
    this.#liveActorPoolTotal = 0
    disposeAuthenticShrapnelCache()
    for (const job of this.#fieldJobs.values()) job.then(asset => asset.dispose(), () => {})
    this.#fieldJobs.clear()
    this.#suits.clear()
    this.vfx.dispose()
    const disposedGltfs = new Set()
    const disposeGltfAsset = gltf => {
      if (!gltf || disposedGltfs.has(gltf)) return
      disposedGltfs.add(gltf)
      gltf.scene?.traverse(node => {
        if (!node.isMesh) return
        node.geometry?.dispose()
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (const m of mats) {
          if (!m) continue
          for (const k of ['map', 'normalMap', 'metalnessMap', 'roughnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
            const tex = m[k]
            if (!tex) continue
            closeUnsharedBitmap(tex.source?.data ?? tex.image)
            tex.dispose?.()
          }
          evictCompiledMaterialsForSource(m)
          m.dispose()
        }
      })
    }
    for (const gltf of this.#resolved.values()) {
      disposeGltfAsset(gltf)
    }
    for (const p of this.#cache.values()) {
      p.then(disposeGltfAsset).catch(() => {})
    }
    for (const list of this.#readyDeathPool.values()) {
      for (const rig of list) {
        rig.shrapnelRig?.dispose()
        const released = new Set()
        rig.deathRoot?.traverse(node => {
          if (!node.isMesh) return
          releaseSkin(node, released)
          const mats = Array.isArray(node.material) ? node.material : [node.material]
          for (const m of mats) m?.dispose()
          node.customDepthMaterial?.dispose()
        })
      }
    }
    this.#readyDeathPool.clear()
    for (const wr of this.#pinnedDeathRemains.values()) wr?.dispose()
    this.#pinnedDeathRemains.clear()
    for (const ctrl of this.#idleProtossWarps) ctrl.dispose()
    for (const ctrl of this.#activeProtossWarps) ctrl.dispose()
    this.#idleProtossWarps.length = 0
    this.#activeProtossWarps.clear()
    this.#pinnedProtossUnitWarp?.dispose()
    this.#pinnedProtossUnitWarp = null
    this.#deathCompileQueue.length = 0
    this.#queuedDeathJobs.clear()
    this.#gpuTexQueue.length = 0
    this.#gpuUploadedTex.clear()
    this.#queuedTexModels.clear()
    this.#compilingDeathJob = false
    this.#groundTiles.dispose()
    this.#splatPromise = null
    this.#cache.clear()
    this.#resolved.clear()
  }
}
