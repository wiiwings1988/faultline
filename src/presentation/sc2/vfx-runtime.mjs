// PLACEHOLDER_SC2: Universal data-driven StarCraft II CASC 3D Missile, RIB_ Beam & PAR_ Flipbook VFX Runtime.
// Consumes 135 parsed M3 PAR_/RIB_ emitter groups, 120 official CASC DDS->PNG sprite atlases, and 20+ 3D .m3->.glb projectiles.
// Never uses untextured primitive spheres, cones, cylinders, or icosahedrons for SC2 effects.
import {prepareBeamFaces} from './ordered-beams.mjs'
import {Sc2AbilityArt} from './ability-art.mjs'
import {confirmedRound,lurkerWave,visibleContact,weaponBeams,weaponTravel} from './weapon-art.mjs'
import * as T from 'three'
import {SpriteNodeMaterial} from 'three/webgpu'
import {
  Fn,
  If,
  diffuseColor,
  float,
  materialOpacity,
  materialReference,
  max,
  mix,
  select,
  smoothstep,
  texture,
  uniform,
  varying,
  uv,
  vec4,
} from 'three/tsl'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import {D} from '../../domain/shared.ts'
import {SC2_SCALE, SC2_TERRAN_STATS, isSc2Kind, isSc2ProtossKind, isSc2ZergKind} from '../../units/sc2-terran.ts'
import {SC2_GAMEDATA, sc2AttackActorForWeapon, sc2DataActorForKind, sc2DataUnitForKind} from '../../units/sc2-gamedata.generated.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {MARINE_BURST_PULSES, MARINE_CLIP_FASTER} from '../models/marine/flash.mjs'
import {SC2_MODEL_PACKS} from './manifest.ts'
import {AdjacencyFlight, adjacencyDart} from './adjacency-flight.mjs'
import {safeCompile, safeInitTexture} from '../stage/renderer.mjs'
import {SpriteBatches, instanceFields} from './sprite-batch.mjs'
import {FLIGHT_LIGHTS} from '../effects/field-light-catalog.mjs'

export function isBiologicalKind(kind) {
  const dataUnit = sc2DataUnitForKind(kind)
  if (dataUnit) return dataUnit.attributes.includes('Biological')
  if (isSc2Kind(kind)) return SC2_TERRAN_STATS[kind].attributes.includes('Biological')
  return kind === 'firebat' || kind === 'marine' || kind === 'medic'
}

const FIRE_SMOKE_TEX_SET = new Set([
  'explosiona1_orange',
  'fireboom1',
  'blueboom1',
  'greenboom1',
  'newboom1',
  'newboom1_blue',
  'void_fireexplosion01',
  'fireblast09anim',
  'plasmaburn_blue_orange1',
  'plasmaburn_blue_orange1blur',
])

// Low-res 64~128px legacy glow/shockwave blobs skipped on detonations when CrispCombatVfx provides
// razor-sharp `fwidth()` 1.5px Mach shockwaves, 3D terrain-bouncing sparks, and real 3D PointLight illumination.
const LEGACY_BLUR_OVERLAY_TEX = new Set([
  'glow_orange1',
  'glow_yellow1',
  'glow_haze1',
  'glow_haze1grey',
  'shockwave1_burn1',
  'shockwave1_burn1blue1',
  'shockwave_blur1',
])

// Static multi-piece 3D-sculpted PBR debris atlases (pick random variant cell + tumble + bounce on ground, NOT time-morphed flipbooks!)
const DEBRIS_CHUNK_TEX_SET = new Set([
  'terrandebrissculpted_diffuse',
  'terrandebrissculpted_specular',
  'falling_junk_diffuse',
  'protossdebrissculpted_diffuse',
  'protossdebrisbits1',
  'crystalsculpted_diffuse',
  'crystal_debrisr1',
  'glasssculpted_diffuse',
  'zergsculptedcarapacered_diffuse',
  'zergsculptedcarapaceyellow_diffuse',
  'dirtdebris1',
  'zerg_guts2',
])

const PRIORITY_VFX_TEX_KEYS = [
  'explosiona1_orange',
  'fireboom1',
  'largesmoke1',
  'largesmoke1b',
  'largesmoke2',
  'smokelit',
  'smoke1',
  'smoke2',
  'smoke4',
  'newsmoke01',
  'smokewetalpha',
  'sparks4',
  'glow_orange1',
  'glow_yellow1',
  'glow_haze1',
  'glow_haze1grey',
  'shockwave1_burn1',
  'shockwave_blur1',
  'terrandebrissculpted_diffuse',
  'dirtdebris1',
  'flame4',
  'flare2',
  'dustdots2',
  'lightcone4',
  'glow_emmisivesam',
  'glow_emmisivesamtca',
  'glow_hot_yellow1',
  'animfireghost4_2',
  'fireblast09anim',
  'firestreak7',
  'gunflash1',
  'blueboom1',
  'newboom1_blue',
]

const HD_FLIPBOOK_PACK_MODULES = [
  'presentation/effects/packs/flipbooks-explosion-01.js',
  'presentation/effects/packs/flipbooks-flame-01.js',
  'presentation/effects/packs/flipbooks-singles-01.js',
  'presentation/effects/packs/flipbooks-glows-01.js',
  'presentation/effects/packs/flipbooks-wisps-01.js',
  'presentation/effects/packs/flipbooks-bio-01.js',
  'presentation/effects/packs/flipbooks-plasma-01.js',
]

/** Build lightweight UV sub-rect descriptors sharing ONE single GPU `T.Texture` (zero `Texture.clone()` uploads).
 *  Applies a 1.2% half-texel / mipmap safety inset on multi-cell grids so trilinear filtering never bleeds neighboring cells. */
function buildAtlasQuadrants(baseTex, cols, rows, texKey = '') {
  if (!baseTex) return []
  const cMax = Math.max(1, cols | 0)
  const rMax = Math.max(1, rows | 0)
  if (cMax === 1 && rMax === 1) {
    return [Object.freeze({tex: baseTex, key: texKey, rx: 1, ry: 1, ox: 0, oy: 0})]
  }
  const rx = 1 / cMax
  const ry = 1 / rMax
  const padX = rx * 0.012
  const padY = ry * 0.012
  const irx = rx - padX * 2
  const iry = ry - padY * 2
  const out = []
  for (let r = 0; r < rMax; r++) {
    for (let c = 0; c < cMax; c++) {
      out.push(Object.freeze({
        tex: baseTex,
        key: texKey,
        rx: irx,
        ry: iry,
        ox: c * rx + padX,
        oy: 1 - (r + 1) * ry + padY,
      }))
    }
  }
  return out
}

const _dummyVfxTex = (() => {
  const t = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, T.RGBAFormat)
  t.generateMipmaps = false
  t.minFilter = T.LinearFilter
  t.magFilter = T.LinearFilter
  t.needsUpdate = true
  return t
})()

function configureVfxBillboardTexture(tex) {
  if (!tex) return tex
  // Billboard flipbooks never need full mipmap chains; disabling mipmaps skips
  // 10-12 WebGPU mipmap render passes per upload (incl. 4096x2048 sheets), saves 33% VRAM,
  // and keeps identical sampler state across all pooled sprites for 100% pipeline reuse.
  tex.generateMipmaps = false
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.anisotropy = 1
  return tex
}

// Local packs contain compressed image data URLs. Decode directly from the
// compressed bytes: creating a flipped bitmap from an HTMLImageElement can
// synchronously rasterize a 4K atlas in the middle of a battle frame.
async function decodeInlineFlipbook(url) {
  const encoded = /^data:(image\/[\w.+-]+);base64,/i.exec(url)
  if (!encoded || typeof createImageBitmap !== 'function') return null
  const blob = typeof Uint8Array.fromBase64 === 'function'
    ? new Blob([Uint8Array.fromBase64(url.slice(encoded[0].length))], {type: encoded[1]})
    : await (await fetch(url)).blob()
  return createImageBitmap(blob, {imageOrientation: 'flipY', premultiplyAlpha: 'none'})
}

// Shared module-level TSL nodes backed by object-typed materialReference properties
// (never raw numbers, which Three.js RenderObject.getMaterialCacheKey hashes as '0'/'1')
// so every sprite of the same blend mode hits 100% nodeBuilderCache (4 shaders total).
const _vfxSubUvRef = materialReference('vfxSubUv', 'vec4')
const _vfxSubUvNextRef = materialReference('vfxSubUvNext', 'vec4')
const _vfxParamsRef = materialReference('vfxParams', 'vec4')
const _vfxColorRef = materialReference('color', 'color')
const _vfxMapRef = materialReference('map', 'texture')

// Both single and batched sprites use the same shading and alpha equations.
// Batched UV rectangles, tint and opacity are constant across each quad.
function spriteNodes(instanced) {
  const flat = field => varying(field).setInterpolation('flat')
  const uv0 = instanced ? flat(instanceFields.uv) : _vfxSubUvRef
  const uv1 = instanced ? flat(instanceFields.next) : _vfxSubUvNextRef
  const frameMix = instanced ? flat(instanceFields.shape.w) : _vfxParamsRef.x
  const tint = instanced ? flat(instanceFields.tint) : _vfxColorRef
  const opacity = instanced ? tint.w : materialOpacity
  const color = Fn(() => {
    const baseUv = uv()
    const uvCur = baseUv.mul(uv0.xy).add(uv0.zw)
    const uvNext = baseUv.mul(uv1.xy).add(uv1.zw)
    const s0 = _vfxMapRef.context({getUV: () => uvCur})
    const sampled = s0.toVar()
    If(frameMix.greaterThan(0.001), () => {
      // The atlas has only level zero. The frame blend is per instance,
      // so the second texture read must not require uniform derivatives.
      const context = instanced ? {getUV: () => uvNext, getTextureLevel: () => float(0)} : {getUV: () => uvNext}
      sampled.assign(mix(s0, _vfxMapRef.context(context), frameMix))
    })
    return vec4(tint.rgb.mul(sampled.rgb), sampled.a)
  })()
  const fireSmoke = Fn(() => {
    const edgeGate = smoothstep(0.0, 0.015, diffuseColor.a)
    const firePeak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)).mul(edgeGate)
    const fireEmis = mix(float(1.0), float(1.85), smoothstep(0.035, 0.26, firePeak))
    return vec4(diffuseColor.rgb.mul(opacity).mul(fireEmis).mul(edgeGate), diffuseColor.a)
  })()
  const premult = Fn(() => {
    const edgeGate = smoothstep(0.0, 0.015, diffuseColor.a)
    return vec4(diffuseColor.rgb.mul(opacity).mul(edgeGate), diffuseColor.a)
  })()
  return {color, opacity, fireSmoke, premult}
}

const singleSprite = spriteNodes(false)
const batchSprite = spriteNodes(true)

function createVfxSpriteMaterial(mode = 'normal', initialFrame = null, colorHex = 0xffffff, opacity = 1, instanced = false) {
  const isAdd = mode === 'additive'
  const isFireSmoke = mode === 'firesmoke'
  const isPremult = mode === 'premult'
  const useAssocBlend = isFireSmoke || isPremult
  const initTex = initialFrame ? (initialFrame.tex ?? initialFrame) : null

  const mat = new SpriteNodeMaterial({
    map: initTex ?? _dummyVfxTex,
    color: colorHex,
    opacity,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: useAssocBlend ? T.CustomBlending : (isAdd ? T.AdditiveBlending : T.NormalBlending),
  })
  if (useAssocBlend) {
    mat.blendEquation = T.AddEquation
    mat.blendSrc = T.OneFactor
    mat.blendDst = T.OneMinusSrcAlphaFactor
    mat.blendSrcAlpha = T.OneFactor
    mat.blendDstAlpha = T.OneMinusSrcAlphaFactor
  }
  mat.vfxSubUv = new T.Vector4(
    initialFrame?.rx ?? 1,
    initialFrame?.ry ?? 1,
    initialFrame?.ox ?? 0,
    initialFrame?.oy ?? 0,
  )
  mat.vfxSubUvNext = mat.vfxSubUv.clone()
  mat.vfxParams = new T.Vector4(0, 0, 0, 0)
  mat.rotation = 1e-5
  mat.userData.vfxMode = mode
  const nodes = instanced ? batchSprite : singleSprite
  if (instanced) {
    mat.positionNode = instanceFields.position
    mat.scaleNode = instanceFields.shape.xy
    mat.rotationNode = instanceFields.shape.z
    mat.opacityNode = nodes.opacity
  }
  mat.colorNode = nodes.color
  if (isFireSmoke) mat.outputNode = nodes.fireSmoke
  else if (isPremult) mat.outputNode = nodes.premult
  return mat
}

function applySpriteFrame(mat, frame, nextFrame = null, mixVal = 0) {
  if (!mat || !frame) return
  const tex = frame.tex ?? frame
  if (mat.map !== tex) mat.map = tex
  mat.vfxSubUv?.set(frame.rx ?? 1, frame.ry ?? 1, frame.ox ?? 0, frame.oy ?? 0)
  if (nextFrame && mixVal > 0.001) {
    mat.vfxSubUvNext?.set(nextFrame.rx ?? 1, nextFrame.ry ?? 1, nextFrame.ox ?? 0, nextFrame.oy ?? 0)
    if (mat.vfxParams) mat.vfxParams.x = mixVal
  } else if (mat.vfxParams) {
    mat.vfxParams.x = 0
  }
}

const AXIS_Z = new T.Vector3(0, 0, 1)

/** Build a crossed 2-plane (XZ horizontal + YZ vertical) geometry whose long axis runs along +Z [zMin..zMax]
 *  and maps texture V (0..1, the 128px/256px long axis of SC2 CASC gunflash1 / firestreak7 / lazerbeam1 / lazerbolt1)
 *  along +Z, and texture U (0..1, width) across X and Y. Visible from all 360° camera azimuths & pitches. */
function createAxialCrossGeometry(zMin = -0.5, zMax = 0.5) {
  const positions = new Float32Array([
    // Plane 1: Horizontal XZ sheet
    -0.5, 0, zMin,   0.5, 0, zMin,   0.5, 0, zMax,
    -0.5, 0, zMin,   0.5, 0, zMax,  -0.5, 0, zMax,
    // Plane 2: Vertical YZ fin
    0, -0.5, zMin,   0, 0.5, zMin,   0, 0.5, zMax,
    0, -0.5, zMin,   0, 0.5, zMax,   0, -0.5, zMax,
  ])
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ])
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geo.computeBoundingSphere()
  return prepareBeamFaces(geo)
}

// Weapon effectId -> 3D .glb missile key (or textured CASC bolt spec)
const WEAPON_MISSILE_SPECS = {
  PunisherGrenadesLaunchSet: {glb: 'missile_marauder', scale: 1.5, speed: 460, arc: 14, impact: 'impact:PunisherGrenadesLaunchSet', trail: 'smokelit', wakeHex: 0xff8c24, wakeLen: 26},
  BacklashRockets: {glb: 'missile_banshee', scale: 2.2, speed: 520, arc: 8, impact: 'impact:BacklashRockets', trail: 'smokelit', wakeHex: 0xff6e1a, wakeLen: 30},
  LanzerTorpedoes: {glb: 'missile_viking', scale: 1.9, speed: 540, arc: 6, impact: 'impact:LanzerTorpedoes', trail: 'smoke2', wakeHex: 0xff9d2e, wakeLen: 28},
  LongboltMissile: {glb: 'LongboltMissileWeapon', scale: 2.2, speed: 600, arc: 10, impact: 'impact:LongboltMissile', trail: 'smoke4', wakeHex: 0xff821c, wakeLen: 30},
  JavelinMissileLaunchersPersistent: {glb: 'missile_thor_aa', scale: 2.1, speed: 560, arc: 16, impact: 'impact:JavelinMissileLaunchersPersistent', trail: 'smokelit', wakeHex: 0xff8a24, wakeLen: 28},
  CycloneAttackWeaponLaunchMissileSwitch: {glb: 'missile_cyclone', scale: 2.1, speed: 560, arc: 10, impact: 'impact:CycloneAttackWeaponLaunchMissileSwitch', trail: 'smoke4', wakeHex: 0xff7b1c, wakeLen: 28},
  LiberatorMissileBurstPersistent: {glb: 'missile_liberator', scale: 1.9, speed: 560, arc: 8, impact: 'impact:LiberatorMissileBurstPersistent', trail: 'smoketile4', wakeHex: 0xff9c38, wakeLen: 26},
  NeedleSpinesLaunchMissile: {glb: 'missile_hydralisk', scale: 2.7, speed: 600, arc: 4, impact: 'impact:NeedleSpinesLaunchMissile', wakeTex: 'firestreak7', wakeHex: 0xa6e22e, wakeLen: 26, wakeNormal: true},
  AcidSpinesLM: {glb: 'missile_hydralisk', scale: 2.5, speed: 540, arc: 5, impact: 'impact:AcidSpinesLM', wakeTex: 'firestreak7', wakeHex: 0x8cf028, wakeLen: 24, wakeNormal: true},
  TalonsMissileBurst: {glb: 'missile_hydralisk', scale: 2.5, speed: 560, arc: 5, impact: 'impact:TalonsMissileBurst', wakeTex: 'firestreak7', wakeHex: 0x9cf534, wakeLen: 24, wakeNormal: true},
  GlaiveWurm: {glb: 'missile_mutalisk', scale: 1.85, speed: 470, arc: 3, spinY: 18, impact: 'impact:GlaiveWurm', trail: 'gooball_1'},
  ParasiteSporeLaunchMissile: {glb: 'missile_corruptor', scale: 1.6, speed: 480, arc: 6, impact: 'impact:ParasiteSporeLaunchMissile', trail: 'gooball_1', wakeHex: 0x7be032, wakeLen: 24, wakeNormal: true},
  RavagerWeaponLM: {glb: 'missile_ravager', scale: 1.6, speed: 480, arc: 12, impact: 'impact:RavagerWeaponLM', trail: 'glow_orange1', wakeHex: 0xff6e18, wakeLen: 28},
  LocustMPLM: {glb: 'missile_locust', scale: 1.5, speed: 450, arc: 10, impact: 'impact:LocustMPLM', wakeHex: 0x94eb2c, wakeLen: 22, wakeNormal: true},
  AdeptLM: {glb: 'missile_adept', scale: 1.75, speed: 470, arc: 2, spinY: 16, impact: 'impact:AdeptLM', trail: 'flare1_blue'},
  TempestLaunchMissile: {glb: 'missile_tempest_air', scale: 1.15, speed: 520, arc: 4, impact: 'impact:TempestLaunchMissile', trail: 'flare1_blue'},
  TempestLaunchMissileGround: {glb: 'missile_tempest_ground', scale: 1.15, speed: 520, arc: 4, impact: 'impact:TempestLaunchMissileGround', trail: 'flare1_blue'},
  // CASC Ribbon / Energy Bolt Projectiles (dual-layer high-contrast axial bolts)
  ParticleDisruptors: {boltTex: 'lazerbolt1_blue_lines1', boltHex: 0x26b4ff, coreHex: 0xdff8ff, width: 12, len: 42, speed: 660, impact: 'impact:ParticleDisruptors'},
  PhotonCannonLM: {boltTex: 'lazerbolt1_blue_lines1', boltHex: 0x2ec4ff, coreHex: 0xe8fbff, width: 16, len: 34, speed: 560, impact: 'impact:PhotonCannonLM'},
  IonCannons: {boltTex: 'lazerbolt1_blue_lines1', boltHex: 0x2cbfff, coreHex: 0xe2f9ff, width: 13, len: 36, speed: 680, impact: 'impact:IonCannons'},
  InterceptorBeamPersistent: {boltTex: 'lazerbolt1_blue_lines1', boltHex: 0x38ccff, coreHex: 0xeafbff, width: 10, len: 32, speed: 720, impact: 'impact:InterceptorBeamPersistent'},
  ATALaserBatteryLM: {boltTex: 'firestreak7', boltHex: 0xff3b14, coreHex: 0xffe6a8, width: 13, len: 44, speed: 720, impact: 'impact:ATALaserBatteryLM'},
  ATSLaserBatteryLM: {boltTex: 'firestreak7', boltHex: 0xff4e18, coreHex: 0xffe9b0, width: 14, len: 44, speed: 700, impact: 'impact:ATSLaserBatteryLM'},
  AcidSalivaLM: {boltTex: 'newgoosculpted_diffuse', boltHex: 0x76db18, coreHex: 0xd8ff6e, additive: false, width: 15, len: 28, speed: 510, arc: 8, impact: 'impact:AcidSalivaLM'},
  SporeCrawler: {boltTex: 'gooball_1_yellow', boltHex: 0x86e61c, coreHex: 0xe6ff7a, additive: false, width: 16, len: 26, speed: 530, arc: 10, impact: 'impact:SporeCrawler'},
  BroodlingEscortDamage: {glb:'BroodLordWeapon', scale:1, boltTex: 'smokelit', boltHex: 0x7a5c3c, additive: false, width: 14, len: 24, speed: 520, impact: 'impact:BroodlingEscortDamage'},
}

const STYLE_MISSILE_SPECS = {
  wc_arrow: {boltTex: 'firestreak7', boltHex: 0xc2a47a, coreHex: 0xffefd2, width: 3, len: 21, speed: 540, arc: 11},
  wc_lob: {boltTex: 'smokelit', boltHex: 0x76574a, additive: false, width: 15, len: 16, speed: 355, arc: 74, trail: 'smokelit', impact: 'impact:SiegeTankAttack'},
  wc_blight: {boltTex: 'flare1_blue', boltHex: 0x80ea75, coreHex: 0xcaffe4, width: 12, len: 19, speed: 390, arc: 15, trail: 'glow_haze1'},
  grenade: {glb: 'missile_marauder', scale: 1.55, speed: 430, arc: 18, impact: 'impact:PunisherGrenadesLaunchSet', trail: 'smokelit', wakeHex: 0xff8c24, wakeLen: 26},
  kd8: {glb: 'missile_marauder', scale: 1.65, speed: 340, arc: 36, impact: 'impact:SiegeTankAttack', trail: 'glow_orange1', wakeHex: 0xff7018, wakeLen: 26},
  missile: {glb: 'missile_viking', scale: 1.95, speed: 520, arc: 10, impact: 'impact:LanzerTorpedoes', trail: 'smokelit', wakeHex: 0xff9428, wakeLen: 28},
  anti_armor: {glb: 'missile_widow_mine', scale: 2.5, speed: 480, arc: 18, impact: 'impact:BansheeAttack', trail: 'glow_orange1', wakeHex: 0xff4814, wakeLen: 32},
  emp: {glb: 'missile_emp', scale: 1.85, speed: 560, arc: 14, impact: 'emp_impact', trail: 'flare1_blue', wakeTex: 'lazerbolt1_blue_lines1', wakeHex: 0x38d0ff, wakeLen: 30},
  yamato: {glb: 'missile_yamato', scale: 1.55, speed: 580, arc: 0, impact: 'yamato_impact', trail: 'glow_orange1', wakeHex: 0xff7b18, wakeLen: 46},
  glaive: {glb: 'missile_adept', scale: 1.75, speed: 470, arc: 2, spinY: 16, impact: 'impact:AdeptLM', trail: 'flare1_blue'},
  plasma: {boltTex: 'lazerbolt1_blue_lines1', boltHex: 0x26beff, coreHex: 0xe6fbff, width: 13, len: 36, speed: 620, impact: 'impact:ParticleDisruptors'},
}

function makeRng(seed, time) {
  let state = (Math.imul((seed || 1) | 0, 2654435761) ^ Math.round(time * 1000)) >>> 0
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
}

const MAX_ACTIVE_PARTICLES = 320
const MAX_ACTIVE_CASINGS = 120
const MAX_ACTIVE_MISSILES = 96
const _vfxTmpCur = new T.Vector3()
const _vfxTmpNxt = new T.Vector3()
const _vfxBurstStart = new T.Vector3()
const _vfxBurstEnd = new T.Vector3()

function disposeMissileModel(model) {
  if (!model) return
  model.traverse(n => {
    if (n.isSkinnedMesh && n.skeleton) n.skeleton.dispose()
  })
}

function releaseMissile(m, missilePools = null) {
  m.root.removeFromParent()
  if (m.pooledModel && m.poolKey && missilePools) {
    m.pooledModel.removeFromParent()
    let pool = missilePools.get(m.poolKey)
    if (!pool) {
      pool = []
      missilePools.set(m.poolKey, pool)
    }
    if (pool.length < 16) {
      m.pooledModel.rotation.set(0, 0, 0)
      pool.push(m.pooledModel)
    } else {
      disposeMissileModel(m.pooledModel)
    }
  } else if (m.pooledModel) {
    disposeMissileModel(m.pooledModel)
  }
  for (const mt of m.matsToDispose ?? []) mt.dispose()
}

export class Sc2VfxRuntime {
  #loader
  #abilityArt
  #disposed = false
  #modelFactory
  #crispVfx = null
  #flightLights = false
  #litShots = new WeakSet()
  #loading = false
  #ready = false
  #loadPromise = null
  #textures = {}
  #hdOverrideKeys = new Set()
  #hdGridSpecs = {}
  #quadrants = {}
  #emitters = {}
  #buildingDeaths = null
  #particles = []
  #spritePools = {normal: [], premult: [], additive: [], firesmoke: []}
  #spritePoolMinted = {normal: 0, additive: 0, firesmoke: 0, premult: 0}
  #casingPool = []
  #beamPool = []
  #conePool = []
  #tracerPool = []
  #missileBoltPool = []
  #missileWakePool = []
  #missileGlbPools = new Map()
  #gpuTexQueue = []
  #gpuQueued = new Set()
  #gpuUploaded = new Set()
  #shadersPrewarmed = false
  #pinnedBeamMats = []
  #tracers = []
  #beams = []
  #missiles = []
  #casings = []
  #marineBursts = []
  #texLoader = new T.TextureLoader()
  #casingGeo = new T.BoxGeometry(0.85, 0.85, 2.4)
  #casingMat = new T.MeshStandardMaterial({
    color: 0xffcf56,
    roughness: 0.28,
    metalness: 0.85,
    emissive: 0x6e4408,
  })
  #adjacencyDart
  #axialCenterGeo = createAxialCrossGeometry(-0.5, 0.5)
  #axialForwardGeo = createAxialCrossGeometry(0.0, 1.0)
  #batches = new SpriteBatches(
    mode => createVfxSpriteMaterial(mode, null, 0xffffff, 1, true),
    this.#casingGeo, this.#casingMat,
  )

  constructor(chunkLoader, modelFactory = null) {
    this.#loader = chunkLoader
    this.#modelFactory = modelFactory
    this.#abilityArt = new Sc2AbilityArt(chunkLoader)
  }

  prepareAbilities(scene) { return this.#abilityArt.prepare(scene) }
  prepareWeapon(weapon) {
    const key=WEAPON_MISSILE_SPECS[SC2_GAMEDATA.weapons[weapon]?.effect]?.glb
    if(key && this.#modelFactory && SC2_MODEL_PACKS[key]){
      void this.#modelFactory.loadGltf(key,'live').catch(error=>console.warn('武器弹体预载失败',key,error))
    }
  }
  prewarmAbilities(renderer, camera, scene, fieldTarget) {
    return this.#abilityArt.warm(renderer, camera, scene, fieldTarget)
  }
  syncAbilities(scene, frame, time, actors, heightAt) {
    this.#abilityArt.sync(scene, frame, time, actors, heightAt)
  }
  emitAbilityArt(scene, id, start, end, time, options = {}) {
    if (id === 'emp_round' || id === 'yamato_cannon') {
      if (!this.#ready) { this.ensureLoaded(); return false }
      const style = id === 'emp_round' ? 'emp' : 'yamato'
      const event = {...options, type:'shot', style, x:start.x, y:start.z, tx:end.x, ty:end.z}
      return this.#spawnTravellingMissile(scene, STYLE_MISSILE_SPECS[style], start, end,
        (options.shooterId ?? 1) ^ Math.round(end.x * 7 + end.z * 13), time, false, null, event)
    }
    return this.#abilityArt.cast(scene,id,start,end,time,options)
  }

  setCrispVfx(crispVfx) {
    this.#crispVfx = crispVfx
  }

  setFlightLights(enabled) {
    if (this.#flightLights && !enabled) {
      for (const item of this.#missiles) item.flightLight = null
      for (const item of this.#beams) item.flightLight = null
    }
    this.#flightLights = Boolean(enabled)
  }

  // Resolve the public launch only after a visible beam/round was created.
  // Ordinary SC shots have a shooterId but usually no sourceKind or victim.
  #flightLight(f, shooter, template) {
    if (!this.#flightLights || f?.type !== 'shot' || this.#litShots.has(f)) return null
    const e = shooter?.e, tag = shooter?.modelTag
    if (!e || f.shooterId == null || e.id !== f.shooterId || e.hp <= 0 || e.hidden || e.cloaked || e.burrowed || e.started === false ||
        e.morphTarget || shooter.base?.visible === false || shooter.body?.root?.visible === false) return null
    if (f.podAdjacency || f.podFlight != null || f.podSide != null || f.anvilSide ||
        e.podOpen != null || e.anvil) return null
    const kind = e.kind === 'ghost' || e.kind === 'reaper' ? 'sc2_' + e.kind : e.kind
    if (f.sourceKind && f.sourceKind !== kind && f.sourceKind !== e.kind) return null
    // The immortal's real shot uses a style-only bolt mesh, but the
    // PhaseDisruptors effect remains mandatory to match the catalog.
    const key = f.weaponEffect === 'PhaseDisruptors' && f.style === 'plasma'
      ? 'shot.plasma' : f.weaponEffect || 'shot.' + f.style
    const rule = FLIGHT_LIGHTS[key]
    if (rule?.template !== template || !rule.keys.includes(kind)) return null
    if (key === 'shot.plasma' && f.weaponEffect !== 'PhaseDisruptors') return null
    if (template === 'beam' && f.style !== (key === 'ThermalLances' ? 'thermal_lance' : 'void_beam')) return null
    if (tag !== 'sc2:' + kind.slice(4) && !rule.tags?.includes(tag)) return null
    if (tag === 'sc2:marauder:02d' && (!rule.allow02D || e.cloaked)) return null
    this.#litShots.add(f)
    const pointShot = f.style === 'kd8' || f.style === 'emp'
    return {
      rule, target: pointShot ? undefined : f.targetId ?? f.mirrorTargetId ?? e.target,
      source: template === 'beam' ? e.id : undefined, tag,
    }
  }

  #offerFlight(item, position, getActor, gain) {
    const light = item.flightLight
    if (!this.#flightLights || !light) return
    if (light.source != null && getActor) {
      const shooter = getActor(light.source)
      if (shooter?.modelTag !== light.tag || shooter.e?.hp <= 0 || shooter.e?.hidden || shooter.e?.cloaked || shooter.e?.burrowed ||
          shooter.e?.morphTarget || shooter.base?.visible === false || shooter.body?.root?.visible === false) {
        item.flightLight = null
        return
      }
    }
    if (light.target != null && getActor) {
      const target = getActor(light.target)
      if (!target || target.e?.hp <= 0 || target.e?.hidden || target.e?.cloaked || target.e?.burrowed || target.base?.visible === false) {
        item.flightLight = null
        return
      }
    }
    if (gain <= .01) return
    const {template, color} = light.rule
    const peak = template === 'beam' ? 2.1 : template === 'bolt' ? 2.4 : 1.85
    const radius = template === 'beam' ? 88 : template === 'bolt' ? 73 : 66
    this.#crispVfx?.pulseFlightLight(position.x, position.y, position.z, color, peak * gain, radius, light)
  }

  /** Emit a 512px Mantaflow fluid detonation + 3D bouncing sparks + `fwidth` Mach shockwave + 3D PointLight (shared by SC2 & Default Training Range). */
  emitHeroExplosion(scene, x, y, z, scale = 1.0, palette = 'orange', seed = 1, time = 0) {
    this.ensureLoaded()
    this.#crispVfx?.emitDetonation(x, y, z, scale, palette, seed, time)
    const texKey = palette === 'blue'
      ? 'blueboom1'
      : palette === 'dual'
        ? 'plasmaburn_blue_orange1'
        : ((Math.abs(seed | 0) & 1) === 0 ? 'explosiona1_orange' : 'fireboom1')
    const boom = this.getFrames(texKey, 8, 4) ?? this.getFrames('explosiona1_orange', 8, 4)
    if (!boom?.length || !scene) return Boolean(this.#crispVfx)
    const next = makeRng(seed, time)
    const s = Math.max(0.55, Math.min(3.2, scale))
    this.#spawnSpriteParticle(scene, {
      frames: boom,
      flipbook: boom.length > 1,
      additive: false,
      fireSmoke: true,
      colorHex: 0xffffff,
      x,
      y: y + 4 * s,
      z,
      vy: 10,
      size0: 32 * s,
      sizeMid: 62 * s,
      size1: 76 * s,
      alpha0: 0.98,
      rotation: (next() - 0.5) * 0.55,
      born: time,
      life: Math.min(1.22, 0.86 + 0.14 * s),
    })
    return true
  }

  #flipbooksLoaded = new Set()
  #deferLoad = false
  #menuOnly = false
  #menuReady = false
  #menuLoadPromise = null

  setDeferLoad(defer) {
    this.#deferLoad = Boolean(defer)
  }

  /** Restrict on-demand VFX fetches to the lightweight Main Menu combat pack (`vfx-menu-battle.js`, ~0.6 MB raw vs 6.07 MB `vfx-terran.js`). */
  setMenuOnlyMode(enabled) {
    this.#menuOnly = Boolean(enabled)
  }

  get ready() {
    return this.#ready || (this.#menuOnly && this.#menuReady)
  }

  hasPendingGpuPrewarm() {
    return (this.ready && !this.#shadersPrewarmed) || this.#gpuTexQueue.length > 0
  }

  async #loadHdSheet(url) {
    let bitmap
    try {
      bitmap = await decodeInlineFlipbook(url)
    } catch (error) {
      console.warn('战斗特效图集解码失败，改用浏览器图片加载器', error)
    }
    if (bitmap) {
      const tex = new T.Texture(bitmap)
      tex.flipY = false
      tex.needsUpdate = true
      return tex
    }
    // External URLs and browsers without bitmap support retain the normal
    // TextureLoader upload orientation. Never flip a decoded DOM image twice.
    return this.#texLoader.loadAsync(url)
  }

  /** Stream 4K combat flipbook sheets & 3D missiles post-reveal (skipping Zerg/Protoss 24 MB packs when absent). */
  ensureCombatFlipbooks(races = null) {
    if (this.#disposed || !this.#loader) return Promise.resolve()
    const raceSet = Array.isArray(races) && races.length ? new Set(races) : null
    const wanted = HD_FLIPBOOK_PACK_MODULES.filter(p => {
      if (this.#flipbooksLoaded.has(p)) return false
      if (raceSet && p.includes('flipbooks-bio-') && !raceSet.has('zerg')) return false
      if (raceSet && p.includes('flipbooks-plasma-') && !raceSet.has('protoss')) return false
      return true
    })
    const isBitmapLike = val =>
      Boolean(val && typeof val === 'object' && typeof val.close === 'function' && 'width' in val)

    // Stream combat flipbook packs sequentially with yields so multi-megabyte script evaluation
    // and Image decode never stack into a single 500-800ms post-reveal hitch.
    const loadPacksSequentially = async () => {
      for (const packPath of wanted) {
        if (this.#disposed) return
        if (this.#flipbooksLoaded.has(packPath)) continue
        this.#flipbooksLoaded.add(packPath)
        try {
          const mod = await this.#loader.loadModule(packPath)
          if (this.#disposed) return
          const hd = mod?.default ?? Object.values(mod ?? {}).find(v => v?.textures)
          if (!hd?.textures) continue
          const entries = Object.entries(hd.textures)
          for (let i = 0; i < entries.length; i += 2) {
            if (this.#disposed) return
            const batch = entries.slice(i, i + 2)
            const texDecodes = []
            for (const [key, entry] of batch) {
              const directBmp = entry && typeof entry === 'object' && isBitmapLike(entry.bitmap) ? entry.bitmap : null
              const url = directBmp ? null : (typeof entry === 'string' ? entry : entry?.url)
              if (!directBmp && !url) continue
              const installHdTex = tex => {
                if (this.#disposed) {
                  if (!tex.userData?.sharedBitmap) tex.image?.close?.()
                  tex.dispose()
                  return
                }
                // The standard sheet can arrive during decode. Switch its
                // texture, grid and any live particles together, only on success.
                const prevTex = this.#textures[key]
                this.#hdOverrideKeys.add(key)
                tex.colorSpace = T.SRGBColorSpace
                configureVfxBillboardTexture(tex)
                tex.userData.premultipliedHd = entry?.premultiplied !== false
                this.#textures[key] = tex
                if (prevTex && prevTex !== tex) {
                  this.#gpuQueued.delete(prevTex)
                  this.#gpuUploaded.delete(prevTex)
                  this.#gpuTexQueue = this.#gpuTexQueue.filter(item => item !== prevTex)
                  prevTex.dispose()
                }
                for (const qk of Object.keys(this.#quadrants)) {
                  if (qk === key || qk.startsWith(`${key}:`)) delete this.#quadrants[qk]
                }
                if (entry?.cols && entry?.rows) {
                  this.#hdGridSpecs[key] = {cols: entry.cols | 0, rows: entry.rows | 0}
                  // Preserve eager staging of the web pack's ready bitmaps.
                  let fresh = directBmp ? this.getFrames(key, entry.cols, entry.rows) : null
                  for (const p of this.#particles) {
                    if (p.frames?.[0]?.key !== key) continue
                    fresh ??= this.getFrames(key, entry.cols, entry.rows)
                    p.frames = fresh
                  }
                }
                if (!entry?.prewarm || this.#gpuUploaded.has(tex) || this.#gpuQueued.has(tex)) return
                this.#gpuQueued.add(tex)
                this.#gpuTexQueue.push(tex)
              }
              if (directBmp) {
                const tex = new T.Texture(directBmp)
                tex.userData.sharedBitmap = true
                tex.flipY = false
                tex.needsUpdate = true
                installHdTex(tex)
              } else {
                texDecodes.push(this.#loadHdSheet(url).then(installHdTex))
              }
            }
            if (texDecodes.length) {
              const results = await Promise.allSettled(texDecodes)
              for (const r of results) if (r.status === 'rejected') {
                this.#flipbooksLoaded.delete(packPath)
                console.warn('无法载入战斗特效图集，保留现有纹理', packPath, r.reason)
              }
            }
            await new Promise(resolve => setTimeout(resolve, 16))
          }
        } catch {
          this.#flipbooksLoaded.delete(packPath)
        }
        await new Promise(resolve => setTimeout(resolve, 32))
      }
    }

    if (this.#modelFactory) {
      const shotModels=new Set(['marine_attack_launch','tank_attack_launch'])
      for(const table of [WEAPON_MISSILE_SPECS,STYLE_MISSILE_SPECS]){
        for(const spec of Object.values(table))if(spec.glb)shotModels.add(spec.glb)
      }
      for (const mk of shotModels) {
        if (SC2_MODEL_PACKS[mk]) this.#modelFactory.loadGltf(mk, 'idle').catch(() => null)
      }
    }
    return loadPacksSequentially()
  }

  async #ingestVfxPack(pack) {
    if (!pack?.textures || this.#disposed) return
    const isBitmapLike = val =>
      Boolean(val && typeof val === 'object' && typeof val.close === 'function' && 'width' in val)
    this.#emitters = {...this.#emitters, ...(pack.emitters ?? {})}
    const prioritySet = new Set(PRIORITY_VFX_TEX_KEYS)
    const entries = Object.entries(pack.textures)
    // Decode textures in small paced batches so 90+ Image/createObjectURL calls never stall rAF.
    for (let i = 0; i < entries.length; i += 6) {
      if (this.#disposed) return
      const batch = entries.slice(i, i + 6)
      const texDecodes = []
      for (const [key, val] of batch) {
        if (this.#hdOverrideKeys.has(key) || this.#textures[key]) {
          continue
        }
        if (isBitmapLike(val)) {
          const tex = new T.Texture(val)
          tex.userData.sharedBitmap = true
          tex.flipY = false
          tex.colorSpace = T.SRGBColorSpace
          configureVfxBillboardTexture(tex)
          tex.needsUpdate = true
          this.#textures[key] = tex
          if (!this.#gpuUploaded.has(tex)) {
            if (prioritySet.has(key)) this.#gpuTexQueue.unshift(tex)
            else this.#gpuTexQueue.push(tex)
          }
          continue
        }
        if (typeof val !== 'string') continue
        texDecodes.push(new Promise(resolve => {
          const tex = this.#texLoader.load(val, loaded => {
            resolve(loaded)
            if (this.#disposed || this.#textures[key] !== loaded || this.#gpuUploaded.has(loaded)) return
            if (prioritySet.has(key)) this.#gpuTexQueue.unshift(tex)
            else this.#gpuTexQueue.push(tex)
          }, undefined, () => resolve(null))
          tex.colorSpace = T.SRGBColorSpace
          configureVfxBillboardTexture(tex)
          this.#textures[key] = tex
        }))
      }
      if (texDecodes.length) await Promise.allSettled(texDecodes)
      if (i + 6 < entries.length) await new Promise(resolve => setTimeout(resolve, 4))
    }
    this.getFrames('sparks4', 2, 2)
    this.getFrames('bloodsquirtrandom_r1', 2, 2)
    this.getFrames('flame3_r1', 2, 2)
    this.getFrames('explosiona1_orange', 8, 8)
    this.getFrames('fireboom1', 8, 8)
    this.getFrames('blueboom1', 8, 8)
  }

  ensureMenuLoaded() {
    if (this.#disposed || this.#ready || this.#menuReady) return Promise.resolve()
    if (this.#deferLoad) return Promise.resolve()
    if (this.#menuLoadPromise) return this.#menuLoadPromise
    if (!this.#loader) return Promise.resolve()
    this.#menuLoadPromise = this.#loader
      .loadModule('presentation/sc2/packs/vfx-menu-battle.js')
      .then(async mod => {
        if (this.#disposed) return
        const pack = mod?.default ?? mod
        this.#menuReady = true
        await this.#ingestVfxPack(pack)
      })
      .catch(() => {
        this.#menuReady = false
        this.#menuLoadPromise = null
      })
    return this.#menuLoadPromise
  }

  ensureLoaded() {
    if (this.#disposed) return Promise.resolve()
    if (this.#menuOnly) return this.ensureMenuLoaded()
    if (this.#ready) return Promise.resolve()
    if (this.#deferLoad) return Promise.resolve()
    if (this.#loadPromise) return this.#loadPromise
    if (!this.#loader) return Promise.resolve()
    this.#loading = true

    const jobs = []

    jobs.push(
      this.#loader.loadModule('presentation/sc2/packs/building-death-vfx.js').then(mod => {
        if (this.#disposed) return
        this.#buildingDeaths = mod?.SC2_BUILDING_DEATH_TIMELINES ?? mod?.default ?? null
      }).catch(() => {}),
    )

    jobs.push(
      this.#loader.loadModule('presentation/sc2/packs/vfx-terran.js').then(async mod => {
        if (this.#disposed) return
        const pack = mod?.default ?? mod
        this.#ready = true
        await this.#ingestVfxPack(pack)
      }).catch(() => {
        this.#loading = false
        this.#loadPromise = null
      }),
    )

    this.#loadPromise = Promise.allSettled(jobs).then(() => {})
    return this.#loadPromise
  }

  getFrames(texKey, cols = 1, rows = 1) {
    this.ensureLoaded()
    const base = this.#textures[texKey]
    if (!base) return null
    if (base.image && !this.#gpuUploaded.has(base) && !this.#gpuQueued.has(base)) {
      this.#gpuQueued.add(base)
      this.#gpuTexQueue.push(base)
    }
    const hdGrid = this.#hdGridSpecs[texKey]
    const c = hdGrid ? hdGrid.cols : Math.max(1, cols | 0)
    const r = hdGrid ? hdGrid.rows : Math.max(1, rows | 0)
    const cacheKey = `${texKey}:${c}x${r}`
    if (!this.#quadrants[cacheKey]) {
      this.#quadrants[cacheKey] = buildAtlasQuadrants(base, c, r, texKey)
      if (c === 1 && r === 1) this.#quadrants[texKey] = this.#quadrants[cacheKey]
    }
    return this.#quadrants[cacheKey]
  }

  /** Amortized idle GPU texture pre-upload + 4-mode sprite & beam/tracer/casing shader pre-compile so first shots/explosions never stall. */
  pumpGpuPrewarm(renderer, budget = 4, fieldTarget = null, stageScene = null, stageCamera = null) {
    if (!renderer || this.#disposed) return 0
    if (!this.#menuOnly) this.#batches.attach(renderer, fieldTarget)
    let work = 0
    if (!this.#shadersPrewarmed && this.ready) {
      const dummyFrame = this.getFrames('explosiona1_orange', 8, 8)?.[0] ?? this.getFrames('sparks4', 2, 2)?.[0]
      if (dummyFrame?.tex?.image) {
        this.#shadersPrewarmed = true
        // r187 caches by the source Scene if given one. Use a detached Group
        // so the actual field's lights, environment and camera define the key.
        const field = !this.#menuOnly && fieldTarget && stageScene?.isScene && stageCamera?.isOrthographicCamera
        const holder = field ? new T.Group() : new T.Scene()
        const camera = field ? stageCamera : new T.PerspectiveCamera(45, 1, 0.1, 100)
        if (!field) camera.position.set(0, 0, 10)
        const tempSprites = []
        for (const mode of ['normal', 'premult', 'additive', 'firesmoke']) {
          const item = this.#acquireSprite(mode, dummyFrame, 0xffffff)
          item.sprite.position.set(0, 0, 0)
          tempSprites.push({mode, ...item, culled: item.sprite.frustumCulled})
          item.sprite.frustumCulled = false
          holder.add(item.sprite)
          if (this.#batches.renderer) holder.add(this.#batches.warm(mode, dummyFrame.tex))
        }
        const tracerTex = this.#textures.firestreak7 ?? dummyFrame.tex
        if (tracerTex?.image && !this.#gpuUploaded.has(tracerTex)) {
          safeInitTexture(renderer, tracerTex)
          this.#gpuUploaded.add(tracerTex)
        }
        const coneTex = this.#textures.gunflash1 ?? tracerTex
        if (coneTex?.image && !this.#gpuUploaded.has(coneTex)) {
          safeInitTexture(renderer, coneTex)
          this.#gpuUploaded.add(coneTex)
        }
        const normalBeamMat = new T.MeshBasicMaterial({
          map: tracerTex,
          color: 0xffffff,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          blending: T.NormalBlending,
          side: T.DoubleSide,
        })
        const addBeamMat = new T.MeshBasicMaterial({
          map: coneTex,
          color: 0xffffff,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          blending: T.AdditiveBlending,
          side: T.DoubleSide,
        })
        this.#pinnedBeamMats.push(normalBeamMat, addBeamMat)
        const warmMeshes = [
          new T.Mesh(this.#axialCenterGeo, normalBeamMat),
          new T.Mesh(this.#axialForwardGeo, addBeamMat),
          new T.Mesh(this.#casingGeo, this.#casingMat),
        ]
        for (const wm of warmMeshes) {
          wm.frustumCulled = false
          holder.add(wm)
        }
        if (this.#batches.renderer) holder.add(this.#batches.warmCasings())

        safeInitTexture(renderer, dummyFrame.tex)
        this.#gpuUploaded.add(dummyFrame.tex)
        const finalize = () => {
          for (const ts of tempSprites) {
            ts.sprite.removeFromParent()
            ts.sprite.frustumCulled = ts.culled
            if (this.#disposed) ts.mat.dispose()
            else this.#spritePools[ts.mode].push({sprite: ts.sprite, mat: ts.mat})
          }
          this.#batches.releaseWarm()
          for (const wm of warmMeshes) wm.removeFromParent()
        }
        safeCompile(renderer, holder, camera, field ? stageScene : holder, fieldTarget).then(finalize, finalize)
        work += 2
      }
    }
    while (work < budget && this.#gpuTexQueue.length > 0) {
      const tex = this.#gpuTexQueue.shift()
      if (!tex || this.#gpuUploaded.has(tex)) continue
      if (!tex.image) continue
      this.#gpuUploaded.add(tex)
      safeInitTexture(renderer, tex)
      work++
    }
    // Pre-allocate pooled VFX SpriteNodeMaterials once during idle frames so 100+ particle building
    // detonations reuse warm pool slots instead of constructing 100 SpriteNodeMaterials in 1 frame.
    if (work === 0 && this.#shadersPrewarmed) {
      const poolTargets = [
        ['normal', 36],
        ['additive', 24],
        ['firesmoke', 12],
        ['premult', 8],
      ]
      let minted = 0
      for (let i = 0; i < poolTargets.length && minted < 6; i++) {
        const [mode, targetCount] = poolTargets[i]
        const pool = this.#spritePools[mode]
        while (this.#spritePoolMinted[mode] < targetCount && pool.length < targetCount && minted < 6) {
          const mat = createVfxSpriteMaterial(mode, null, 0xffffff, 1)
          const sprite = new T.Sprite(mat)
          sprite.visible = false
          pool.push({sprite, mat})
          this.#spritePoolMinted[mode]++
          minted++
        }
      }
      if (minted > 0) work += 1
    }
    return work
  }

  #acquireSprite(mode, firstFrame, colorHex = 0xffffff) {
    const pool = this.#spritePools[mode]
    if (pool && pool.length > 0) {
      const item = pool.pop()
      applySpriteFrame(item.mat, firstFrame)
      item.mat.color.setHex(colorHex)
      item.mat.opacity = 1
      item.mat.rotation = 1e-5
      item.sprite.visible = true
      return item
    }
    const mat = createVfxSpriteMaterial(mode, firstFrame, colorHex, 1)
    const sprite = new T.Sprite(mat)
    return {sprite, mat}
  }

  #releaseParticle(p) {
    this.#batches.untrack(p.sprite)
    p.sprite.removeFromParent()
    const pool = this.#spritePools[p.mode]
    if (pool && pool.length < 320) {
      pool.push({sprite: p.sprite, mat: p.mat})
    } else {
      p.mat.dispose()
    }
  }

  quadrantsFor(texKey) {
    return this.getFrames(texKey, texKey === 'sparks4' || texKey === 'flame3_r1' || texKey === 'bloodsquirtrandom_r1' ? 2 : 1, texKey === 'sparks4' || texKey === 'flame3_r1' || texKey === 'bloodsquirtrandom_r1' ? 2 : 1)
  }

  #lastDrawTime = 0

  #acquireCasing() {
    if (this.#casingPool.length > 0) {
      const m = this.#casingPool.pop()
      m.visible = true
      return m
    }
    return new T.Mesh(this.#casingGeo, this.#casingMat)
  }

  #releaseCasing(mesh) {
    if (!mesh) return
    mesh.removeFromParent()
    if (this.#casingPool.length < MAX_ACTIVE_CASINGS) {
      this.#casingPool.push(mesh)
    }
  }

  #spawnSpriteParticle(scene, cfg) {
    if (this.#particles.length >= MAX_ACTIVE_PARTICLES) {
      const oldest = this.#particles.shift()
      if (oldest) this.#releaseParticle(oldest)
    }
    const firstFrame = cfg.frames[cfg.frame0 ?? 0]
    const isFireSmoke = Boolean(
      cfg.fireSmoke || (!cfg.additive && firstFrame?.key && FIRE_SMOKE_TEX_SET.has(firstFrame.key))
    )
    const isPremultHd = Boolean(!isFireSmoke && !cfg.additive && firstFrame?.tex?.userData?.premultipliedHd)
    const mode = isFireSmoke ? 'firesmoke' : (cfg.additive ? 'additive' : (isPremultHd ? 'premult' : 'normal'))
    const {sprite: sp, mat} = this.#acquireSprite(mode, firstFrame, cfg.colorHex ?? 0xffffff)
    const rotInit = cfg.rotation ?? 0
    mat.rotation = rotInit === 0 ? 1e-5 : rotInit
    sp.renderOrder = cfg.renderOrder ?? (isFireSmoke ? RENDER_ORDER.VFX_FLAME : (cfg.additive ? RENDER_ORDER.VFX_GLOW : RENDER_ORDER.VFX_SMOKE))
    sp.position.set(cfg.x, cfg.y, cfg.z)
    sp.scale.set(cfg.size0, cfg.size0, 1)
    if (this.#lastDrawTime > 0 && cfg.born > this.#lastDrawTime + 1e-4) {
      sp.visible = false
    }
    this.#batches.mount(scene, sp)
    const hasAlphaCurve = cfg.a0 !== undefined && cfg.a1 !== undefined
    this.#particles.push({
      sprite: sp,
      mat,
      mode,
      frames: cfg.frames,
      flipbook: Boolean(cfg.flipbook && cfg.frames.length > 1),
      x: cfg.x,
      y: cfg.y,
      z: cfg.z,
      vx: cfg.vx ?? 0,
      vy: cfg.vy ?? 0,
      vz: cfg.vz ?? 0,
      gravity: cfg.gravity ?? 0,
      bounceFloor: cfg.bounceFloor,
      size0: cfg.size0,
      sizeMid: cfg.sizeMid ?? ((cfg.size0 + cfg.size1) * 0.5),
      size1: cfg.size1,
      alpha0: cfg.alpha0 ?? 0.9,
      hasAlphaCurve,
      a0: hasAlphaCurve ? cfg.a0 : 0,
      a1: hasAlphaCurve ? cfg.a1 : 0,
      a2: hasAlphaCurve ? (cfg.a2 ?? 0) : 0,
      rot0: cfg.rotation ?? 0,
      rotSpeed: cfg.rotSpeed ?? 0,
      c0: cfg.c0 ?? null,
      c1: cfg.c1 ?? null,
      c2: cfg.c2 ?? null,
      born: cfg.born,
      life: Math.max(0.05, cfg.life),
    })
  }

  /** Execute any parsed SC2 M3 PAR_/RIB_ emitter group from `vfx-terran.ts`. */
  emitM3Group(scene, groupKey, x, y, z, seed, time, scaleMul = 1, endVec = null, maxSpecs = 7) {
    this.ensureLoaded()
    if (!this.#ready) return false
    const specs = this.#emitters[groupKey]
    if (!specs?.length) return false
    const next = makeRng(seed, time)
    let emitted = false
    let hasNormalContrast = false
    const isDetonationGroup = Boolean(
      this.#crispVfx && (
        groupKey.startsWith('impact:') || groupKey.startsWith('udeath:') ||
        groupKey.startsWith('bdeath_') || groupKey === 'yamato_impact' ||
        groupKey === 'emp_impact' || groupKey === 'purification_nova_impact' ||
        groupKey === 'corrosive_bile_impact'
      )
    )
    const canStripBlurOverlays = isDetonationGroup &&
      specs.some(s => s.kind !== 'rib' && !LEGACY_BLUR_OVERLAY_TEX.has(s.texture))

    for (let sIdx = 0; sIdx < Math.min(specs.length, maxSpecs); sIdx++) {
      const sp = specs[sIdx]
      if (canStripBlurOverlays && sp.kind !== 'rib' && LEGACY_BLUR_OVERLAY_TEX.has(sp.texture)) continue
      if (sp.kind === 'rib') {
        if (endVec) {
          this.#spawnTexturedBeam(
            scene,
            new T.Vector3(x, y, z),
            endVec,
            sp.texture,
            0xffffff,
            Math.max(9.0, (sp.width ?? 0.25) * SC2_SCALE * 2.2),
            0.22,
            time,
            sp.additive !== false,
          )
          emitted = true
        }
        continue
      }

      const cols = sp.cols ?? 1
      const rows = sp.rows ?? 1
      const frames = this.getFrames(sp.texture, cols, rows)
      if (!frames?.length) continue
      const isDebrisAtlas = DEBRIS_CHUNK_TEX_SET.has(sp.texture)
      const isFlipbook = !isDebrisAtlas && cols * rows >= 8
      const isFireSmoke = Boolean(sp.fireSmoke || FIRE_SMOKE_TEX_SET.has(sp.texture))
      if (!sp.additive) hasNormalContrast = true
      const count = isFlipbook
        ? 1
        : Math.min(5, Math.max(2, Math.round((sp.maxParticles ?? 10) * 0.25)))
      const szArr = sp.sizes ?? [0.28, 0.42, 0.20]
      const cs = sp.colorStart ?? [255, 255, 255, 240]
      const cm = sp.colorMid ?? cs
      const ce = sp.colorEnd ?? cm
      // Boost dim STC-animated initial colors so additive glows read vividly without washing out neutral grey smoke
      const boostRgb = c => {
        const peak = Math.max(c[0], c[1], c[2])
        if (peak > 0 && peak < 150 && sp.additive) {
          const k = 220 / peak
          return new T.Color(Math.min(1, (c[0] * k) / 255), Math.min(1, (c[1] * k) / 255), Math.min(1, (c[2] * k) / 255))
        }
        return new T.Color(c[0] / 255, c[1] / 255, c[2] / 255)
      }
      const c0 = boostRgb(cs)
      const c1 = boostRgb(cm)
      const c2 = sp.additive ? c1 : boostRgb(ce)

      // Authentic M3 3-point alpha envelope (colorStart.a -> colorMid.a -> colorEnd.a)
      const rawA0 = (cs[3] ?? 240) / 255
      const rawA1 = (cm[3] ?? 200) / 255
      const rawA2 = (ce[3] ?? 0) / 255
      const peakA = Math.max(rawA0, rawA1, rawA2)
      const alphaGain = sp.additive || isFireSmoke ? 1.0 : 0.78
      const a0 = peakA > 0.02 ? rawA0 * alphaGain : 0.0
      const a1 = peakA > 0.02 ? Math.max(rawA1, rawA0 * 0.42) * alphaGain : (sp.additive ? 0.84 : 0.46)
      const a2 = peakA > 0.02 ? rawA2 * 0.18 * alphaGain : 0.0

      for (let i = 0; i < count; i++) {
        const ang = next() * Math.PI * 2
        const spdM3 = isFlipbook
          ? 0.12
          : ((sp.speedMin ?? (isDebrisAtlas ? 1.1 : 0.6)) + next() * Math.max(0.3, (sp.speedMax ?? (isDebrisAtlas ? 2.8 : 1.6)) - (sp.speedMin ?? 0.6)))
        const spd = Math.min(220, spdM3 * SC2_SCALE * (isDebrisAtlas ? 0.95 : 0.72))
        const maxLife = isFlipbook ? 1.45 : isDebrisAtlas ? 2.6 : (sp.additive ? 1.05 : 1.95)
        const life = Math.min(
          maxLife,
          Math.max(0.24, (sp.lifeMin ?? 0.35) + next() * Math.max(0, (sp.lifeMax ?? 0.65) - (sp.lifeMin ?? 0.35))),
        )
        // SC2 M3 particleSizes1 is half-extent (radius); multiply by 2.2 * SC2_SCALE for full diameter at 40° RTS camera
        const sMul = SC2_SCALE * 2.2 * scaleMul * (isFlipbook ? 1.35 : isDebrisAtlas ? 0.85 : 1.0)
        const minBase = isFlipbook ? 34 * scaleMul : isDebrisAtlas ? 9.5 * Math.min(1.4, scaleMul) : 12 * Math.min(1.3, scaleMul)
        const size0 = Math.max(minBase, Math.min(155, szArr[0] * sMul * (0.84 + next() * 0.34)))
        const sizeMid = isDebrisAtlas ? size0 : Math.max(minBase * 1.25, Math.min(175, szArr[1] * sMul))
        const size1 = isDebrisAtlas ? size0 : Math.max(isFlipbook ? minBase * 1.1 : 5.0, Math.min(185, szArr[2] * sMul))

        this.#spawnSpriteParticle(scene, {
          frames,
          frame0: isFlipbook ? 0 : ((i + Math.floor(next() * frames.length)) % frames.length),
          flipbook: isFlipbook,
          additive: Boolean(sp.additive),
          fireSmoke: isFireSmoke,
          x: x + (next() - 0.5) * (isDebrisAtlas ? 10 : 5),
          y: y + (isFlipbook ? 5 : (next() - 0.2) * 8),
          z: z + (next() - 0.5) * (isDebrisAtlas ? 10 : 5),
          vx: Math.cos(ang) * spd,
          vy: isDebrisAtlas ? (42 + next() * 78) : ((0.25 + next() * 0.75) * spd + (sp.additive ? 8 : 14)),
          vz: Math.sin(ang) * spd,
          gravity: isDebrisAtlas ? 290 : Math.max(-18, Math.min(260, (sp.gravity ?? 0) * SC2_SCALE)),
          bounceFloor: isDebrisAtlas ? Math.max(0, y - 12) : undefined,
          size0,
          sizeMid,
          size1,
          a0: isDebrisAtlas ? 0.98 : a0,
          a1: isDebrisAtlas ? 0.98 : a1,
          a2: isDebrisAtlas ? 0.92 : a2,
          rotation: next() * Math.PI * 2,
          rotSpeed: isFlipbook ? 0 : isDebrisAtlas ? ((next() < 0.5 ? -1 : 1) * (5.5 + next() * 6.5)) : (next() - 0.5) * 2.1,
          c0,
          c1,
          c2,
          born: time,
          life,
        })
        emitted = true
      }
    }

    // Add a subtle NormalBlending dark smoke/scorch backing behind pure-additive blasts so they pop on bright whitebox floors
    if (emitted && !hasNormalContrast && (groupKey.startsWith('impact:') || groupKey.includes('_impact') || groupKey === 'psistorm')) {
      const smokeFrames = this.getFrames('smokelit', 1, 1)
      if (smokeFrames?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: smokeFrames,
          additive: false,
          colorHex: groupKey.includes('psi') || groupKey.includes('emp') || groupKey.includes('blink') ? 0x1b4c80 : 0x3b2c22,
          x,
          y: y + 2,
          z,
          vy: 14,
          size0: 18 * scaleMul,
          sizeMid: 28 * scaleMul,
          size1: 34 * scaleMul,
          alpha0: 0.48,
          rotation: next() * Math.PI * 2,
          born: time,
          life: 0.34,
        })
      }
    }
    return emitted
  }

  #releaseBeam(b) {
    b.group.removeFromParent()
    b.group.visible = false
    b.flightLight = null
    b.sourceOwner = b.sourceSocket = null
    const pool = b.isCone ? this.#conePool : this.#beamPool
    if (pool.length < 48) {
      pool.push(b)
    } else {
      for (const mt of b.mats ?? []) mt.dispose()
    }
  }

  #releaseTracer(tr) {
    tr.mesh.removeFromParent()
    tr.mesh.visible = false
    if (this.#tracerPool.length < 64) {
      this.#tracerPool.push(tr)
    } else {
      for (const mt of tr.mats ?? []) mt.dispose()
    }
  }

  #acquireTracer(streakTex, segLen, dir, startVec, endVec, lerpT, dist, born, life) {
    let tr = this.#tracerPool.pop()
    if (!tr) {
      const group = new T.Group()
      const outerMat = new T.MeshBasicMaterial({
        map: streakTex,
        color: 0xff8c18,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: T.NormalBlending,
        side: T.DoubleSide,
      })
      const outerMesh = new T.Mesh(this.#axialCenterGeo, outerMat)
      outerMesh.renderOrder = RENDER_ORDER.VFX_PROJECTILE
      const coreMat = new T.MeshBasicMaterial({
        map: streakTex,
        color: 0xfff8d6,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
      })
      const coreMesh = new T.Mesh(this.#axialCenterGeo, coreMat)
      coreMesh.renderOrder = RENDER_ORDER.VFX_GLOW
      group.add(outerMesh, coreMesh)
      tr = {
        mesh: group,
        outerMesh,
        coreMesh,
        mats: [outerMat, coreMat],
        start: new T.Vector3(),
        end: new T.Vector3(),
        dir: new T.Vector3(),
        dist: 0,
        segLen: 0,
        born: 0,
        life: 0,
      }
    } else {
      if (tr.mats[0].map !== streakTex) {
        tr.mats[0].map = streakTex
        tr.mats[0].needsUpdate = true
      }
      if (tr.mats[1].map !== streakTex) {
        tr.mats[1].map = streakTex
        tr.mats[1].needsUpdate = true
      }
      tr.mats[0].opacity = 1
      tr.mats[1].opacity = 1
    }
    tr.outerMesh.scale.set(9.5, 9.5, segLen)
    tr.coreMesh.scale.set(5.2, 5.2, segLen * 0.92)
    tr.mesh.quaternion.setFromUnitVectors(AXIS_Z, dir)
    tr.mesh.position.lerpVectors(startVec, endVec, lerpT)
    tr.mesh.visible = true
    tr.start.copy(startVec)
    tr.end.copy(endVec)
    tr.dir.copy(dir)
    tr.dist = dist
    tr.segLen = segLen
    tr.born = born
    tr.life = life
    return tr
  }

  #spawnTexturedBeam(scene, startVec, endVec, texKey, colorHex, width, life, time, additive = true, coreHex = 0xffffff, event = null, shooter = null) {
    const tex = texKey?.isTexture ? texKey : this.#textures[texKey] ?? this.#textures.lazerbeam1_blue1_blend7b ?? this.#textures.lazerbolt1_blue_lines1 ?? this.#textures.glow_yellow1
    if (!tex) return false
    const delta = _vfxTmpNxt.subVectors(endVec, startVec)
    const len = delta.length()
    if (len < 1) return false
    const dir = _vfxTmpCur.copy(delta).multiplyScalar(1 / len)

    let b = this.#beamPool.pop()
    if (!b) {
      const group = new T.Group()
      const outerMat = new T.MeshBasicMaterial({
        map: tex,
        color: colorHex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: T.NormalBlending,
        side: T.DoubleSide,
      })
      const outerMesh = new T.Mesh(this.#axialCenterGeo, outerMat)
      outerMesh.renderOrder = RENDER_ORDER.VFX_PROJECTILE

      const coreMat = new T.MeshBasicMaterial({
        map: tex,
        color: coreHex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
      })
      const coreMesh = new T.Mesh(this.#axialCenterGeo, coreMat)
      coreMesh.renderOrder = RENDER_ORDER.VFX_GLOW

      const razorMat = new T.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
      })
      const razorMesh = new T.Mesh(this.#axialCenterGeo, razorMat)
      razorMesh.renderOrder = RENDER_ORDER.VFX_GLOW + 1
      group.add(outerMesh, coreMesh, razorMesh)
      b = {group, outerMesh, coreMesh, razorMesh, mats: [outerMat, coreMat, razorMat], born: 0, life: 0, width: 0, len: 0, isCone: false}
    } else {
      const [outerMat, coreMat, razorMat] = b.mats
      if (outerMat.map !== tex) { outerMat.map = tex; outerMat.needsUpdate = true }
      outerMat.color.setHex(colorHex)
      outerMat.opacity = 1
      if (coreMat.map !== tex) { coreMat.map = tex; coreMat.needsUpdate = true }
      coreMat.color.setHex(coreHex)
      coreMat.opacity = 1
      razorMat.opacity = 1
    }

    b.group.position.copy(startVec).addScaledVector(delta, 0.5)
    b.group.quaternion.setFromUnitVectors(AXIS_Z, dir)
    b.group.visible = true
    b.outerMesh.scale.set(width * 1.25, width * 1.25, len)
    b.coreMesh.visible = additive
    b.razorMesh.visible = additive
    if (additive) {
      b.coreMesh.scale.set(width * 0.62, width * 0.62, len)
      b.razorMesh.scale.set(Math.max(1.1, width * 0.16), Math.max(1.1, width * 0.16), len * 0.98)
    }
    b.born = time
    b.life = life
    b.width = width
    b.len = len
    b.flightLight = this.#flightLight(event, shooter, 'beam')
    b.targetId = confirmedRound(event) ? event.targetId : undefined
    if (b.targetId!=null) {
      (b.origin??=new T.Vector3()).copy(startVec)
      b.sourceOwner=shooter
      b.sourceSocket=shooter?.body?.releaseWeapon
    }

    scene.add(b.group)
    this.#beams.push(b)
    return true
  }

  /** Spawn a directional muzzle flash cone anchored at `startVec` and pointing strictly along `dir` toward the target. */
  #spawnDirectionalMuzzleCone(scene, startVec, dir, colorHex, width, length, life, time) {
    const tex = this.#textures.gunflash1 ?? this.#textures.gunflash1_r1 ?? this.#textures.firestreak7
    if (!tex) return
    let b = this.#conePool.pop()
    if (!b) {
      const group = new T.Group()
      const outerMat = new T.MeshBasicMaterial({
        map: tex,
        color: colorHex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: T.NormalBlending,
        side: T.DoubleSide,
      })
      const outerMesh = new T.Mesh(this.#axialForwardGeo, outerMat)
      outerMesh.renderOrder = RENDER_ORDER.VFX_PROJECTILE

      const coreMat = new T.MeshBasicMaterial({
        map: tex,
        color: 0xfff8dc,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
      })
      const coreMesh = new T.Mesh(this.#axialForwardGeo, coreMat)
      coreMesh.renderOrder = RENDER_ORDER.VFX_GLOW
      group.add(outerMesh, coreMesh)
      b = {group, outerMesh, coreMesh, razorMesh: null, mats: [outerMat, coreMat], born: 0, life: 0, width: 0, len: 0, isCone: true}
    } else {
      const [outerMat, coreMat] = b.mats
      if (outerMat.map !== tex) { outerMat.map = tex; outerMat.needsUpdate = true }
      outerMat.color.setHex(colorHex)
      outerMat.opacity = 1
      if (coreMat.map !== tex) { coreMat.map = tex; coreMat.needsUpdate = true }
      coreMat.opacity = 1
    }

    b.group.position.copy(startVec)
    b.group.quaternion.setFromUnitVectors(AXIS_Z, dir)
    b.group.visible = true
    b.outerMesh.scale.set(width, width, length)
    b.coreMesh.scale.set(width * 0.62, width * 0.62, length * 0.85)
    b.born = time
    b.life = life
    b.width = width
    b.len = length

    scene.add(b.group)
    this.#beams.push(b)
  }

  // 04A launches one round per shot. Both paths use the observed flight
  // time and the same visibility check, and never emit a second impact.
  #launchPodMissile(scene, f, start, end, seed, time, groundHeightAt) {
    const spec = WEAPON_MISSILE_SPECS.PunisherGrenadesLaunchSet
    const dx = f.tx - f.x, dz = f.ty - f.y
    const distance = Math.hypot(dx, dz)
    const x = distance > .001 ? dx / distance : 0
    const z = distance > .001 ? dz / distance : 1
    const side = f.podSide === 'left' ? 1 : -1
    const height = groundHeightAt ? end.y - groundHeightAt(end.x, end.z) : 16
    const lead = T.MathUtils.clamp(distance * .36, 17, 94)
    const spread = side * T.MathUtils.clamp(distance * .14, 9, 33)
    const climb = T.MathUtils.clamp(distance * .46, 33, 124)
    const out = new T.Vector3(x, Math.tan(20 * Math.PI / 180), z)
    const first = start.clone().addScaledVector(out, lead)
    const offset = new T.Vector3(z * spread - dx * .10, 0, -x * spread - dz * .10)
    const last = end.clone().add(offset)
    last.y = Math.max(start.y, end.y) + climb
    const pod = {
      curve: new T.CubicBezierCurve3(start.clone(), first, last, end.clone()),
      target: f.podTargetId,
      offset,
      climb,
      height,
      duration: f.podFlight,
    }
    if (f.podAdjacency) {
      // Same arc and tracking as a standard round. The short jet is part
      // of the mesh. Only a combat event may produce a contact effect.
      this.#adjacencyDart ??= adjacencyDart()
      const dart = new AdjacencyFlight(this.#adjacencyDart)
      dart.position.copy(start)
      dart.lookAt(first)
      pod.dart = dart
      scene.add(dart)
      this.#missiles.push({
        scene, root: dart, pod, matsToDispose: [dart.material],
        start: pod.curve.v0, end: pod.curve.v3, born: time, life: pod.duration,
      })
      return true
    }
    this.#crispVfx?.emitMuzzleFlashLight(start.x, start.y, start.z, spec.wakeHex, 3.4, 48, time, .078)
    const smoke = this.getFrames(spec.trail, 1, 1)
    if (smoke?.length) {
      this.#spawnSpriteParticle(scene, {
        frames: smoke, colorHex: 0xc5b59d,
        x: start.x, y: start.y, z: start.z,
        vx: x * 15, vy: 25, vz: z * 15,
        size0: 5, size1: 19, alpha0: .59,
        rotation: (f.podCell ?? 0) * 2.4 + side, born: time, life: .20,
      })
    }
    // The authoritative hit or mirror event is the sole impact emitter.
    return this.#spawnTravellingMissile(scene, spec, start, end, seed, time, true, pod)
  }

  #spawnTravellingMissile(scene, spec, startVec, endVec, seed, time, impactByEvent = false, pod = null, event = null, shooter = null) {
    const dist = Math.max(8, startVec.distanceTo(endVec))
    const speed = spec.speed ?? 520
    const life = pod?.duration ?? weaponTravel(event) ?? Math.max(0.11, Math.min(0.90, dist / speed))

    let root = null
    let pooledModel = null
    let poolKey = ''
    let pooledWake = null
    let pooledBolt = null
    const matsToDispose = []
    if (spec.glb && this.#modelFactory) {
      const gltf = this.#abilityArt.art?.projectile(spec.glb) ?? this.#modelFactory.getResolvedGltf(spec.glb)
      if (gltf) {
        root = new T.Group()
        const sVal = spec.scale ?? 1.5
        poolKey = `${spec.glb}|${sVal}`
        const pool = this.#missileGlbPools.get(poolKey)
        let model = pool && pool.length > 0 ? pool.pop() : null
        if (!model) {
          model = SkeletonUtils.clone(gltf.scene)
          model.scale.setScalar(SC2_SCALE * sVal)
          model.traverse(n => {
            if (!n.isMesh) return
            n.castShadow = false
            n.receiveShadow = false
            n.frustumCulled = false
          })
        }
        pooledModel = model
        root.add(model)

        // Attach axial rocket flame / spine wake extending backward along -Z behind the 3D warhead
        if (spec.wakeHex || spec.wakeLen) {
          const wakeTex = this.#textures[spec.wakeTex || 'firestreak7'] ?? this.#textures.lazerbolt1_blue_lines1
          if (wakeTex) {
            const wLen = spec.wakeLen ?? 26
            const wWidth = Math.max(10, wLen * 0.42)
            let wakeItem = this.#missileWakePool.pop()
            if (!wakeItem) {
              const wakeMat = new T.MeshBasicMaterial({
                map: wakeTex,
                color: spec.wakeHex ?? 0xff8a24,
                transparent: true,
                depthWrite: false,
                toneMapped: false,
                blending: T.NormalBlending,
                side: T.DoubleSide,
              })
              const wakeMesh = new T.Mesh(this.#axialForwardGeo, wakeMat)
              wakeMesh.renderOrder = RENDER_ORDER.VFX_PROJECTILE
              wakeItem = {mesh: wakeMesh, mat: wakeMat}
            } else {
              if (wakeItem.mat.map !== wakeTex) wakeItem.mat.map = wakeTex
              wakeItem.mat.color.setHex(spec.wakeHex ?? 0xff8a24)
            }
            // Place tail at -wLen..0 so v=0 (tapered tail) is at -wLen and v=1 (bright head) meets the warhead at z=0
            wakeItem.mesh.position.set(0, 0, -wLen * 0.92)
            wakeItem.mesh.scale.set(wWidth, wWidth, wLen)
            root.add(wakeItem.mesh)
            pooledWake = wakeItem
          }
        }
      } else if (SC2_MODEL_PACKS[spec.glb]) {
        this.#modelFactory.loadGltf(spec.glb).catch(() => {})
      }
    }

    if (!root) {
      const texKey = spec.boltTex || 'firestreak7'
      const tex = this.#textures[texKey] ?? this.#textures.lazerbolt1_blue_lines1 ?? this.#textures.glow_yellow1
      if (!tex) return false
      const w = spec.width ?? 13
      const l = spec.len ?? 34
      let boltItem = this.#missileBoltPool.pop()
      if (!boltItem) {
        const g = new T.Group()
        const outerMat = new T.MeshBasicMaterial({
          map: tex,
          color: spec.boltHex ?? 0xff7b1c,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          blending: T.NormalBlending,
          side: T.DoubleSide,
        })
        const outerBolt = new T.Mesh(this.#axialCenterGeo, outerMat)
        outerBolt.renderOrder = RENDER_ORDER.VFX_PROJECTILE
        g.add(outerBolt)
        const coreMat = new T.MeshBasicMaterial({
          map: tex,
          color: spec.coreHex ?? 0xffffff,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          blending: T.AdditiveBlending,
          side: T.DoubleSide,
        })
        const coreBolt = new T.Mesh(this.#axialCenterGeo, coreMat)
        coreBolt.renderOrder = RENDER_ORDER.VFX_GLOW
        g.add(coreBolt)
        boltItem = {root: g, outerBolt, outerMat, coreBolt, coreMat}
      } else {
        if (boltItem.outerMat.map !== tex) boltItem.outerMat.map = tex
        boltItem.outerMat.color.setHex(spec.boltHex ?? 0xff7b1c)
        if (boltItem.coreMat.map !== tex) boltItem.coreMat.map = tex
        boltItem.coreMat.color.setHex(spec.coreHex ?? 0xffffff)
      }
      boltItem.outerBolt.scale.set(w, w, l)
      const showCore = spec.additive !== false
      boltItem.coreBolt.visible = showCore
      if (showCore) boltItem.coreBolt.scale.set(w * 0.58, w * 0.58, l * 0.92)
      root = boltItem.root
      pooledBolt = boltItem
    }

    if (this.#missiles.length >= MAX_ACTIVE_MISSILES) {
      const oldest = this.#missiles.shift()
      if (oldest) this.#releaseMissileItem(oldest)
    }
    root.position.copy(startVec)
    root.lookAt(pod ? pod.curve.v1 : endVec)
    scene.add(root)
    this.#missiles.push({
      scene,
      root,
      pooledModel,
      poolKey,
      pooledWake,
      pooledBolt,
      flightLight: this.#flightLight(event, shooter, spec.boltTex ? 'bolt' : 'missile'),
      pod,
      matsToDispose,
      start: pod?.curve.v0 ?? startVec.clone(),
      end: pod?.curve.v3 ?? endVec.clone(),
      arc: spec.arc ?? 0,
      spinY: spec.spinY ?? 0,
      trail: spec.trail ?? null,
      nextTrailAt: time + 0.03,
      targetId: !pod && (confirmedRound(event) || event?.scAbility==='yamato_cannon') ? event.targetId : undefined,
      impact: impactByEvent || confirmedRound(event) ? null : spec.impact ?? null,
      seed,
      born: time,
      life,
    })
    return true
  }

  /** Emit authentic Star2Part* chimney Vespene gas smoke (SmokeWispy9Green.dds / geysersteam_diffuse.dds). */
  emitVespeneSmoke(scene, x, y, z, kind, seed, time, pumping = true) {
    this.ensureLoaded()
    if (!this.#ready || !scene) return false
    const isGeyser = kind === 'sc2_geyser'
    const texKey = isGeyser ? 'geysersteam_diffuse' : 'smokewispy9green'
    const frames = this.getFrames(texKey, 1, 1) ?? this.getFrames('smokelit', 1, 1)
    if (!frames?.length) return false
    const next = makeRng(seed, time)
    const isAssimilator = kind === 'sc2_assimilator'
    // Raw CASC `geysersteam_diffuse` / `smokewispy9green` store dark olive sRGB (~0.35..0.49 = ~0.10..0.20 linear)
    // because M3 pairs `diffuseLayer + emissiveLayer` with `emisMult`. Use HDR linear `c0 -> c1 -> c2` so Vespene
    // gas reads as luminous emerald vapor on BOTH bright Whitebox and dark volcanic/soil terrain!
    const c0 = isAssimilator
      ? new T.Color(0.36, 2.35, 1.25)
      : (isGeyser ? new T.Color(0.56, 2.30, 0.40) : new T.Color(0.52, 2.55, 0.56))
    const c1 = isAssimilator
      ? new T.Color(0.26, 1.80, 0.96)
      : (isGeyser ? new T.Color(0.42, 1.82, 0.30) : new T.Color(0.40, 2.00, 0.44))
    const c2 = isAssimilator
      ? new T.Color(0.18, 1.15, 0.64)
      : (isGeyser ? new T.Color(0.28, 1.20, 0.22) : new T.Color(0.26, 1.30, 0.30))

    if (isGeyser || pumping) {
      // Pressurized additive emerald glow right at the crater/chimney throat
      this.#spawnSpriteParticle(scene, {
        frames,
        frame0: 0,
        additive: true,
        colorHex: isAssimilator ? 0x38f29e : 0x52eb34,
        x: x + (next() - 0.5) * 3.5,
        y: y + 1.5,
        z: z + (next() - 0.5) * 3.5,
        vx: (next() - 0.5) * 5,
        vy: 10 + next() * 6,
        vz: (next() - 0.5) * 5,
        size0: isGeyser ? 14 : 16,
        sizeMid: isGeyser ? 21 : 24,
        size1: isGeyser ? 26 : 30,
        alpha0: isGeyser ? 0.44 : 0.38,
        rotation: next() * Math.PI * 2,
        rotSpeed: (next() - 0.5) * 0.7,
        born: time,
        life: 0.75 + next() * 0.25,
      })
    }

    const puffs = pumping ? 2 : 1
    for (let i = 0; i < puffs; i++) {
      this.#spawnSpriteParticle(scene, {
        frames,
        frame0: 0,
        additive: false,
        colorHex: 0xffffff,
        c0,
        c1,
        c2,
        x: x + (next() - 0.5) * 5,
        y: y + 2 + i * 4,
        z: z + (next() - 0.5) * 5,
        vx: (next() - 0.5) * 9,
        vy: (pumping ? 19 : 13) + next() * 8,
        vz: (next() - 0.5) * 9,
        gravity: -4,
        size0: isGeyser ? 17 + next() * 5 : 19 + next() * 5,
        sizeMid: isGeyser ? 31 : 35,
        size1: isGeyser ? 44 : 48,
        alpha0: pumping ? 0.92 : 0.78,
        rotation: next() * Math.PI * 2,
        rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.4 + next() * 0.5),
        born: time + i * 0.05,
        life: 1.55 + next() * 0.45,
      })
    }
    return true
  }

  /**
   * Emit authentic Probe `Star2Part03gather01` (`Glow_Blue3` + `Flare1_Purple2`) pulsing blue psionic plasma orb
   * floating between the Probe's opened front pincers during mineral/gas gathering and warp-build ignition.
   */
  emitProbeGatherOrb(scene, x, y, z, dirX, dirZ, seed, time, isDischarge = false) {
    this.ensureLoaded()
    if (!this.#ready || !scene) return false
    const next = makeRng(seed, time)
    const s = isDischarge ? 1.32 : 1.0
    const ox = x + dirX * (isDischarge ? 15 : 11.5)
    const oy = y + 1.5
    const oz = z + dirZ * (isDischarge ? 15 : 11.5)

    this.#crispVfx?.pulseContinuousLight(ox, oy + 4, oz, 0x24b8ff, isDischarge ? 3.1 : 2.1, 64)

    const flareFrames = this.getFrames('flare1_blue', 1, 1)
    const orbFrames =
      this.getFrames('photonenergyanim1', 8, 8) ??
      this.getFrames('plasmaanimx1__blue_blend', 8, 4) ??
      flareFrames
    const wispFrames = this.getFrames('photonwisps_anim1', 8, 4) ?? orbFrames

    // 1. Royal-sapphire NormalBlending contrast halo so the blue plasma ball stays vividly saturated even on bright Whitebox floors
    if (flareFrames?.length) {
      this.#spawnSpriteParticle(scene, {
        frames: flareFrames,
        frame0: 0,
        additive: false,
        colorHex: 0x0a4ce6,
        x: ox + (next() - 0.5) * 1.6,
        y: oy,
        z: oz + (next() - 0.5) * 1.6,
        vx: dirX * (isDischarge ? 14 : 3),
        vy: 2 + (next() - 0.5) * 3,
        vz: dirZ * (isDischarge ? 14 : 3),
        size0: 21 * s,
        sizeMid: 26 * s,
        size1: 18 * s,
        alpha0: isDischarge ? 0.72 : 0.58,
        rotation: next() * Math.PI * 2,
        rotSpeed: (next() - 0.5) * 2.4,
        born: time,
        life: isDischarge ? 0.36 : 0.24,
      })
    }

    // 2. Swirling HD blue-cyan photon plasma orb core (`photonenergyanim1` / `Glow_Blue3`)
    if (orbFrames?.length) {
      this.#spawnSpriteParticle(scene, {
        frames: orbFrames,
        frame0: orbFrames.length > 1 ? Math.floor(next() * orbFrames.length) : 0,
        flipbook: orbFrames.length > 1,
        additive: true,
        colorHex: 0x2ec4ff,
        x: ox + (next() - 0.5) * 1.8,
        y: oy + (next() - 0.5) * 1.4,
        z: oz + (next() - 0.5) * 1.8,
        vx: dirX * (isDischarge ? 18 : 4),
        vy: (next() - 0.4) * 4,
        vz: dirZ * (isDischarge ? 18 : 4),
        size0: 17 * s,
        sizeMid: 23 * s,
        size1: 14 * s,
        alpha0: 0.94,
        rotation: next() * Math.PI * 2,
        rotSpeed: (next() < 0.5 ? -1 : 1) * 3.2,
        born: time,
        life: isDischarge ? 0.38 : 0.25,
      })
    }

    // 3. Hot electric-cyan inner plasma nucleus + subtle swirling wisps (`Flare1_Purple2` / `photonwisps_anim1`)
    if (wispFrames?.length) {
      this.#spawnSpriteParticle(scene, {
        frames: wispFrames,
        frame0: wispFrames.length > 1 ? Math.floor(next() * wispFrames.length) : 0,
        flipbook: wispFrames.length > 1,
        additive: true,
        colorHex: isDischarge ? 0x9cf6ff : 0x6ce4ff,
        x: ox + dirX * 2.2,
        y: oy,
        z: oz + dirZ * 2.2,
        vx: dirX * (isDischarge ? 22 : 5) + (next() - 0.5) * 6,
        vy: 3 + next() * 5,
        vz: dirZ * (isDischarge ? 22 : 5) + (next() - 0.5) * 6,
        size0: 11.5 * s,
        sizeMid: 15.5 * s,
        size1: 7.5 * s,
        alpha0: 0.92,
        rotation: next() * Math.PI * 2,
        rotSpeed: (next() - 0.5) * 4.5,
        born: time,
        life: isDischarge ? 0.34 : 0.22,
      })
    }

    if (isDischarge) {
      const zapFrames = this.getFrames('lightningzap4_r1cyan', 2, 1)
      if (zapFrames?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: zapFrames,
          frame0: Math.floor(next() * zapFrames.length),
          additive: true,
          colorHex: 0x84ecff,
          x: ox + dirX * 4,
          y: oy + 1,
          z: oz + dirZ * 4,
          size0: 14 * s,
          size1: 22 * s,
          alpha0: 0.90,
          rotation: next() * Math.PI * 2,
          rotSpeed: (next() - 0.5) * 6,
          born: time,
          life: 0.18,
        })
      }
    }
    return true
  }

  /** Emit authentic SCV/MULE fusion-cutter sparks, Probe `Star2Part03gather01` blue plasma orb, and Drone crystal chips. */
  emitWorkEffect(scene, f, startVec, endFloor, time) {
    this.ensureLoaded()
    if (!this.#ready) return false
    const style = f.style || 'scv_mine'
    const next = makeRng((f.shooterId || 3) ^ Math.round(f.x), time)

    // Probe mining & warp-build ignition: `probe.m3` `Star2Part03gather01` pulsing blue plasma orb (NO thin laser beam!)
    if (style === 'probe_mine' && f.tx !== undefined) {
      const dx = f.tx - f.x
      const dz = f.ty - f.y
      const len = Math.max(1, Math.hypot(dx, dz))
      const dirX = dx / len
      const dirZ = dz / len
      this.emitProbeGatherOrb(scene, startVec.x, Math.max(endFloor + 11, startVec.y), startVec.z, dirX, dirZ, f.shooterId || 5, time, true)
      return true
    }

    // Drone mining: melee mandible chomp -> vivid sapphire crystal chips (NO beam!)
    if (style === 'drone_mine' && f.tx !== undefined) {
      const cx = f.x + (f.tx - f.x) * 0.60
      const cz = f.y + (f.ty - f.y) * 0.60
      const cy = endFloor + 13
      const backAng = Math.atan2(f.y - f.ty, f.x - f.tx)
      const sparkFrames = this.getFrames('sparks4', 2, 2)
      if (sparkFrames?.length) {
        for (let i = 0; i < 6; i++) {
          const ang = backAng + (next() - 0.5) * 2.1
          this.#spawnSpriteParticle(scene, {
            frames: sparkFrames,
            frame0: i % sparkFrames.length,
            additive: false,
            colorHex: i % 2 === 0 ? 0x0e78ff : 0x52c8ff,
            x: cx,
            y: cy,
            z: cz,
            vx: Math.cos(ang) * (26 + next() * 32),
            vy: 24 + next() * 26,
            vz: Math.sin(ang) * (26 + next() * 32),
            gravity: 240,
            size0: 12.5,
            size1: 4.5,
            alpha0: 0.96,
            rotation: next() * Math.PI * 2,
            born: time,
            life: 0.26,
          })
        }
      }
      return true
    }

    // Terran SCV / MULE mining & construction welding: SCVWorkAttachment.m3 right at drill-crystal contact face!
    const isWeld = style === 'scv_weld'
    const isMule = style === 'mule_mine'
    const dx = f.tx !== undefined ? f.tx - f.x : 0
    const dz = f.ty !== undefined ? f.ty - f.y : 0
    const dLen = Math.hypot(dx, dz) || 1
    // Step slightly forward from the drill tip onto the crystal/hull contact point
    const wx = startVec.x + (dx / dLen) * 5
    const wy = Math.max(endFloor + 12, startVec.y)
    const wz = startVec.z + (dz / dLen) * 5

    const flashFrames = this.getFrames('flare1_orange4', 1, 1) ?? this.getFrames('glow_orange1', 1, 1)
    if (flashFrames?.length) {
      this.#spawnSpriteParticle(scene, {
        frames: flashFrames,
        frame0: 0,
        additive: false,
        colorHex: isWeld ? 0xff9a1f : 0xff8414,
        x: wx,
        y: wy,
        z: wz,
        size0: isMule ? 20 : 16,
        size1: 6.0,
        alpha0: 0.95,
        rotation: next() * Math.PI * 2,
        born: time,
        life: 0.16,
      })
    }

    const sparkFrames = this.getFrames('sparks4', 2, 2)
    if (sparkFrames?.length) {
      const count = isMule ? 8 : 6
      const backAng = Math.atan2(-dz / dLen, -dx / dLen)
      for (let i = 0; i < count; i++) {
        const ang = backAng + (next() - 0.5) * 1.9
        const spd = 34 + next() * 52
        const isCrystalChip = !isWeld && i % 3 === 2
        this.#spawnSpriteParticle(scene, {
          frames: sparkFrames,
          frame0: (i + Math.floor(next() * 4)) % sparkFrames.length,
          additive: false,
          colorHex: isCrystalChip ? 0x1482ff : (i % 2 === 0 ? 0xff9e18 : 0xff5a08),
          x: wx,
          y: wy,
          z: wz,
          vx: Math.cos(ang) * spd,
          vy: 24 + next() * 36,
          vz: Math.sin(ang) * spd,
          gravity: 260,
          size0: isCrystalChip ? 11.5 : (13.0 + next() * 4.5),
          size1: 4.0,
          alpha0: 0.98,
          rotation: next() * Math.PI * 2,
          born: time,
          life: 0.22 + next() * 0.10,
        })
      }
    }
    return true
  }

  /** Unified stage entry point for ALL SC2 field events (`shot`, `mine`, `ready`). */
  emitFieldEvent(scene, f, startVec, endVec, time, groundHeightAt, shooter = null) {
    this.ensureLoaded()
    // Style is also used by the audio mixer. The explicit command separates
    // Feedback from Storm, Transfusion from healing, and three kinds of acid.
    // EMP and Yamato retain the existing native flying models and light hooks.
    const id = f.scAbility ?? (f.type === 'ready' && (
      f.style === 'archon_warp' || f.style === 'guardian_shield' || f.style === 'warp_in' ||
      f.style === 'prismatic_alignment' || f.style === 'stimpack'
    ) ? f.style : null)
    if (id && id !== 'emp_round' && id !== 'yamato_cannon' &&
        this.#abilityArt.cast(scene,id,startVec,endVec,time,f)) return true
    const seed = (f.shooterId || 1) ^ Math.round((f.tx ?? f.x) * 7 + (f.ty ?? f.y) * 13)
    if (f.type === 'shot' && f.podSide && f.podFlight > 0 && f.tx !== undefined && f.ty !== undefined) {
      return this.#launchPodMissile(scene, f, startVec, endVec, seed, time, groundHeightAt)
    }
    if (f.tx !== undefined && (f.weaponEffect === 'GuassRifle' || f.isMarineBurst)) {
      return this.#scheduleMarineBurst(scene, f, startVec, endVec, seed, time, groundHeightAt)
    }
    if (!this.#ready) return false
    const style = f.style || ''
    const floor = groundHeightAt ? groundHeightAt(f.x, f.y) : 0
    const endFloor = f.tx !== undefined && groundHeightAt ? groundHeightAt(f.tx, f.ty) : floor

    // Resolve a specific basic weapon before interpreting shared legacy
    // sound keys such as psionic_shock, acid_burst, spine and void_beam.
    if(f.type==='shot' && f.weaponEffect && f.tx!=null){
      const key=f.weaponEffect
      if(style==='melee' || key==='FusionCutter' || key==='VolatileBurst'){
        // The existing bite, drill or self-destruction animation and the
        // confirmed damage reaction own the contact. No bullet or bile.
        return true
      }
      if(key==='ImpalerTentacleLM'){
        shooter?.body?.extendTentacle?.(endVec,time)
        return true
      }
      if(key==='LurkerMP' && this.#abilityArt.art){
        return lurkerWave(f,(x,z,delay,yaw)=>{
          const p=_vfxTmpCur.set(x,0,z)
          this.#abilityArt.cast(scene,'lurker_spike',p,p,time,{delay,yaw})
        })
      }
      const beam=weaponBeams[key]
      if(beam){
        const [model,tint,width,duration]=beam
        const fallback=key==='ThermalLances'?'lazerbolt1_orange_lines1':'lazerbeam1_blue1_blend7b'
        const ribbon=this.#abilityArt.art?.ribbons.get(model)??fallback
        return this.#spawnTexturedBeam(scene,startVec,endVec,ribbon,tint,width,duration,time,true,
          key==='ThermalLances'||key==='LiberatorAGMissileLMSet'?0xffefc6:0xe5f7ff,f,shooter)
      }
    }

    // 1. Worker mining & SCV construction/repair welding
    if (f.type === 'mine') {
      if (
        style === 'scv_mine' || style === 'mule_mine' || style === 'probe_mine' ||
        style === 'drone_mine' || style === 'scv_weld'
      ) {
        return this.emitWorkEffect(scene, f, startVec, endFloor, time)
      }
      return false
    }

    // 2. Gas worker exit puff: subtle single smokewispy9green wisp at top chimney (not belly spheres!)
    if (style === 'gas_terran' || style === 'gas_zerg' || style === 'gas_protoss') {
      const kind = style === 'gas_zerg' ? 'sc2_extractor' : style === 'gas_protoss' ? 'sc2_assimilator' : 'sc2_refinery'
      return this.emitVespeneSmoke(scene, f.x, floor + 62, f.y, kind, seed, time, true)
    }

    // 3. 3-Race Construction Start, Stage & Finish CASC sprite bursts
    if (
      style === 'terran_build_start' || style === 'terran_build_stage' || style === 'terran_build_end' ||
      style === 'zerg_build_start' || style === 'zerg_build_end' ||
      style === 'protoss_build_start' || style === 'protoss_build_end'
    ) {
      const r = f.radius ?? 46
      const next = makeRng(seed, time)
      if (style.startsWith('protoss_')) {
        this.emitM3Group(scene, 'blink_in', f.x, floor + 14, f.y, seed, time, Math.max(0.9, r / 36))
      } else if (style.startsWith('zerg_')) {
        const gooFrames = this.getFrames('gooball_1', 1, 1) ?? this.getFrames('goosplat_3', 1, 1)
        const smokeFrames = this.getFrames('smokewispy9green', 1, 1) ?? this.getFrames('smokelit', 1, 1)
        if (gooFrames?.length) {
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2 + next() * 0.5
            this.#spawnSpriteParticle(scene, {
              frames: gooFrames,
              additive: false,
              colorHex: i % 2 === 0 ? 0x8fd934 : 0x8f2d4f,
              x: f.x + Math.cos(ang) * r * 0.35,
              y: floor + 10,
              z: f.y + Math.sin(ang) * r * 0.35,
              vx: Math.cos(ang) * (24 + next() * 24),
              vy: 22 + next() * 22,
              vz: Math.sin(ang) * (24 + next() * 24),
              gravity: 190,
              size0: 9,
              size1: 4,
              alpha0: 0.78,
              rotation: next() * Math.PI * 2,
              born: time,
              life: 0.38,
            })
          }
        }
        if (smokeFrames?.length) {
          this.#spawnSpriteParticle(scene, {
            frames: smokeFrames,
            additive: false,
            colorHex: 0x72b84a,
            x: f.x,
            y: floor + 14,
            z: f.y,
            vy: 16,
            size0: r * 0.5,
            size1: r * 0.95,
            alpha0: 0.42,
            born: time,
            life: 0.55,
          })
        }
      } else {
        const sparkFrames = this.getFrames('sparks4', 2, 2)
        const smokeFrames = this.getFrames('smokelit', 1, 1)
        if (sparkFrames?.length) {
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2 + next() * 0.4
            this.#spawnSpriteParticle(scene, {
              frames: sparkFrames,
              frame0: i % sparkFrames.length,
              additive: true,
              colorHex: 0xffc862,
              x: f.x + Math.cos(ang) * r * 0.55,
              y: floor + 12,
              z: f.y + Math.sin(ang) * r * 0.55,
              vx: Math.cos(ang) * 28,
              vy: 24 + next() * 18,
              vz: Math.sin(ang) * 28,
              gravity: 240,
              size0: 8,
              size1: 2,
              alpha0: 0.9,
              rotation: next() * Math.PI * 2,
              born: time,
              life: 0.25,
            })
          }
        }
        if (smokeFrames?.length) {
          this.#spawnSpriteParticle(scene, {
            frames: smokeFrames,
            additive: false,
            colorHex: 0xb8c0c8,
            x: f.x,
            y: floor + 8,
            z: f.y,
            vy: 14,
            size0: r * 0.45,
            size1: r * 0.85,
            alpha0: 0.34,
            born: time,
            life: 0.48,
          })
        }
      }
      return true
    }

    // 4. Active Abilities & Ready FX (`psi_storm`, `blink`, `purification_nova`, `psionic_shock`, `acid_burst`, `stimpack`, `pod`, `jump`, `scanner`)
    if (style === 'stimpack' || style === 'stimpack_end') {
      return this.emitStimpackImpact(scene, f.x, floor, f.y, style === 'stimpack_end', time)
    }
    if (style === 'blink' || style === 'adept_transfer' || style === 'warp_in' || style === 'chrono_boost' || style === 'guardian_shield') {
      if (style === 'chrono_boost' || style === 'guardian_shield') {
        this.#crispVfx?.emitDetonation(f.x, floor + 10, f.y, style === 'guardian_shield' ? 1.35 : 1.15, 'blue', seed, time)
      }
      if (style === 'blink' || style === 'adept_transfer') {
        this.emitM3Group(scene, 'blink_out', f.x, floor + 14, f.y, seed, time, 1.0)
      }
      if (f.tx !== undefined) {
        this.emitM3Group(scene, 'blink_in', f.tx, endFloor + 14, f.ty, seed + 7, time, 1.0)
      } else if (style !== 'blink' && style !== 'adept_transfer') {
        this.emitM3Group(scene, 'blink_in', f.x, floor + 14, f.y, seed, time, style === 'guardian_shield' ? 1.3 : 1.0)
      }
      return true
    }
    if (style === 'psi_storm' || style === 'archon_warp') {
      const px = f.tx ?? f.x, pz = f.ty ?? f.y, pf = f.tx !== undefined ? endFloor : floor
      if (style === 'archon_warp') {
        this.#crispVfx?.emitDetonation(px, pf + 12, pz, 1.18, 'blue', seed, time)
        return this.emitM3Group(scene, 'psistorm', px, pf + 18, pz, seed, time, 1.2)
      }
      // Crisp forked HD Lichtenberg arcs inside the 3D `TacticalFieldVfx` dark-indigo storm vortex (NormalBlending RGBA so bolts stay saturated on bright Whitebox & blazing on dark terrain)
      const boltFrames = this.getFrames('lightning_7', 1, 1) ?? this.getFrames('lightningzap4_r1cyan', 2, 1)
      if (boltFrames?.length) {
        const next = makeRng(seed, time)
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2 + next() * 0.9
          const rr = (8 + next() * 36)
          const bx = px + Math.cos(ang) * rr
          const by = pf + 24 + next() * 22
          const bz = pz + Math.sin(ang) * rr
          const rot = (next() - 0.5) * 0.75
          const s0 = 32 + next() * 16
          const s1 = 44 + next() * 16
          const life = 0.20 + next() * 0.08
          this.#spawnSpriteParticle(scene, {
            frames: boltFrames,
            frame0: i % boltFrames.length,
            additive: false,
            colorHex: 0x0b3fb8,
            x: bx,
            y: by,
            z: bz,
            vy: -14,
            size0: s0 * 1.16,
            size1: s1 * 1.16,
            alpha0: 0.86,
            rotation: rot,
            born: time,
            life,
          })
          this.#spawnSpriteParticle(scene, {
            frames: boltFrames,
            frame0: i % boltFrames.length,
            additive: false,
            colorHex: 0x42c4ff,
            x: bx,
            y: by + 0.5,
            z: bz,
            vy: -14,
            size0: s0 * 0.92,
            size1: s1 * 0.92,
            alpha0: 0.96,
            rotation: rot,
            born: time,
            life,
          })
        }
      }
      this.#crispVfx?.emitSparkSpray(px, pf + 8, pz, 0, 0, 6, 'blue', seed, time, 2.2)
      return true
    }
    if (style === 'purification_nova' || style === 'psionic_shock') {
      const px = f.tx ?? f.x, pz = f.ty ?? f.y, pf = f.tx !== undefined ? endFloor : floor
      this.#crispVfx?.emitDetonation(px, pf + 12, pz, 1.35, 'dual', seed, time)
      return this.emitM3Group(scene, 'purification_nova_impact', px, pf + 12, pz, seed, time, 1.3)
    }
    if (style === 'acid_burst' || style === 'corrosive_bile_impact' || style === 'fungal_growth') {
      const px = f.tx ?? f.x, pz = f.ty ?? f.y, pf = f.tx !== undefined ? endFloor : floor
      const pal = style === 'corrosive_bile_impact' ? 'orange' : 'green'
      this.#crispVfx?.emitDetonation(px, pf + 10, pz, 1.15, pal, seed, time)
      return this.emitM3Group(scene, 'corrosive_bile_impact', px, pf + 10, pz, seed, time, 1.25) ||
        this.emitM3Group(scene, 'fungal_growth_impact', px, pf + 10, pz, seed, time, 1.2)
    }
    if (style === 'pod' || style === 'jump' || style === 'scanner') {
      const px = f.tx ?? f.x, pz = f.ty ?? f.y, pf = f.tx !== undefined ? endFloor : floor
      if (style === 'pod') {
        const smokeFrames = this.getFrames('smokelit', 1, 1)
        const sparkFrames = this.getFrames('sparks4', 2, 2)
        if (smokeFrames?.length) {
          for (let i = 0; i < 3; i++) {
            this.#spawnSpriteParticle(scene, {
              frames: smokeFrames,
              additive: false,
              colorHex: 0xc2cbd4,
              x: px + (i - 1) * 7,
              y: pf + 8,
              z: pz,
              vy: 18,
              size0: 14,
              size1: 30,
              alpha0: 0.45,
              born: time,
              life: 0.52,
            })
          }
        }
        if (sparkFrames?.length) {
          this.#spawnSpriteParticle(scene, {
            frames: sparkFrames,
            additive: true,
            colorHex: 0xffd175,
            x: px,
            y: pf + 10,
            z: pz,
            vy: 15,
            size0: 16,
            size1: 4,
            alpha0: 0.9,
            born: time,
            life: 0.22,
          })
        }
        return true
      }
      return this.emitM3Group(scene, 'blink_in', px, pf + 16, pz, seed, time, style === 'scanner' ? 1.5 : 1.2)
    }

    // 5. Continuous / Instant Textured Beams & Flamethrowers
    if ((style === 'void_beam' || style === 'thermal_lance') && f.tx !== undefined) {
      const isThermal = style === 'thermal_lance'
      this.#spawnTexturedBeam(
        scene,
        startVec,
        endVec,
        isThermal ? 'lazerbolt1_orange_lines1' : 'lazerbeam1_blue1_blend7b',
        isThermal ? 0xff4e14 : 0x18b4ff,
        isThermal ? 16.0 : 14.5,
        isThermal ? 0.34 : 0.28,
        time,
        true,
        isThermal ? 0xfff0c2 : 0xe8fbff,
        f, shooter,
      )
      this.emitM3Group(
        scene,
        isThermal ? 'colossus_beam_impact' : 'voidray_beam',
        endVec.x,
        endVec.y,
        endVec.z,
        seed,
        time,
        1.25,
      )
      return true
    }

    if (style === 'heal' && f.tx !== undefined) {
      this.#spawnTexturedBeam(scene, startVec, endVec, 'lazerbeam1_blue1_blend7b', 0x18d96e, 11.0, 0.26, time, true, 0xd8ffea)
      const boltFrames = this.getFrames('stimboltgreen', 1, 1) ?? this.getFrames('glow_yellow1', 1, 1)
      if (boltFrames?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: boltFrames,
          additive: false,
          colorHex: 0x26e878,
          x: endVec.x,
          y: endVec.y + 4,
          z: endVec.z,
          vy: 22,
          size0: 18,
          size1: 26,
          alpha0: 0.92,
          born: time,
          life: 0.36,
        })
      }
      return true
    }

    if ((style === 'flame' || style === 'blue_flame') && f.tx !== undefined) {
      const isBlue = style === 'blue_flame'
      // Lift & bias flame endpoint slightly toward the camera (+Y, +Z) so flamethrowers engulfing tall 3/4 structures
      // wash visibly across the building face instead of plunging into the opaque center at y=16
      const flameEnd = endVec.clone()
      flameEnd.y += 14
      flameEnd.z += 12
      this.#crispVfx?.emitMuzzleFlashLight(
        (startVec.x + flameEnd.x) * 0.5,
        startVec.y + 10,
        (startVec.z + flameEnd.z) * 0.5,
        isBlue ? 0x28a4ff : 0xff7818,
        8.6,
        136,
        time,
        0.24,
      )
      // Directional flame tongue stretching cleanly from nozzle startVec straight along dir to flameEnd
      this.#spawnTexturedBeam(
        scene,
        startVec,
        flameEnd,
        isBlue ? 'firestreak7blue' : 'lazerbolt1_orange_lines1',
        isBlue ? 0x1478ff : 0xff5410,
        18.0,
        0.26,
        time,
        true,
        isBlue ? 0xdcf6ff : 0xffe8a6,
      )
      const frames = isBlue
        ? (this.getFrames('fireball_6_blue', 1, 1) ?? this.getFrames('flame3blue_r1', 2, 2) ?? this.getFrames('flame3_r1', 2, 2))
        : (this.getFrames('flame4saturated', 2, 2) ?? this.getFrames('flame3_r1', 2, 2))
      const smokeFrames = this.getFrames('smokelit', 1, 1)
      if (!frames?.length) return true
      const delta = flameEnd.clone().sub(startVec)
      const next = makeRng(seed, time)
      for (let i = 0; i < 8; i++) {
        const frac = (i + 1) / 8
        const life = 0.22 + frac * 0.12
        // Travel smoothly from nozzle to target along delta without overshooting
        const travel = 0.72 / life
        this.#spawnSpriteParticle(scene, {
          frames,
          frame0: i % frames.length,
          additive: false,
          renderOrder: RENDER_ORDER.VFX_FLAME,
          colorHex: isBlue ? (i < 4 ? 0x3eb8ff : 0x1468ff) : (i < 4 ? 0xff9d24 : 0xff420e),
          x: startVec.x + delta.x * frac * 0.28,
          y: startVec.y + frac * 6,
          z: startVec.z + delta.z * frac * 0.28 + frac * 8,
          vx: delta.x * frac * travel + (next() - 0.5) * 14,
          vy: 8 + i * 2.2,
          vz: delta.z * frac * travel + (next() - 0.5) * 14,
          size0: 14 + i * 2.2,
          sizeMid: 24 + i * 3.6,
          size1: 30 + i * 4.0,
          alpha0: 0.92,
          rotation: next() * Math.PI * 2,
          rotSpeed: (next() - 0.5) * 3.2,
          born: time,
          life,
        })
      }
      if (smokeFrames?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: smokeFrames,
          additive: false,
          colorHex: 0x342c28,
          x: endVec.x,
          y: endVec.y + 4,
          z: endVec.z,
          vy: 20,
          size0: 18,
          size1: 34,
          alpha0: 0.45,
          rotation: next() * Math.PI * 2,
          born: time,
          life: 0.42,
        })
      }
      return true
    }

    if (style === 'snipe' && f.tx !== undefined) {
      this.#spawnTexturedBeam(scene, startVec, endVec, 'firestreak8red', 0xe61938, 10.5, 0.24, time, true, 0xffe0e6)
      this.emitM3Group(scene, 'impact:C10CanisterRifle', endVec.x, endVec.y, endVec.z, seed, time, 1.35)
      return true
    }

    if (style === 'spine' && f.tx !== undefined) {
      // Lurker subterranean Seismic Spines cascading dust & chitin bursts along line
      const dirtFrames = this.getFrames('dirtdebris1', 1, 1) ?? this.getFrames('smokelit', 1, 1)
      const sparkFrames = this.getFrames('sparks4', 2, 2)
      const next = makeRng(seed, time)
      ;[0.28, 0.52, 0.76, 1.0].forEach((frac, idx) => {
        const px = f.x + (f.tx - f.x) * frac
        const pz = f.y + (f.ty - f.y) * frac
        const pf = groundHeightAt ? groundHeightAt(px, pz) : floor
        const delay = idx * 0.045
        this.emitM3Group(scene, 'impact:SeismicSpinesDamage', px, pf + 6, pz, seed + idx * 13, time + delay, 0.95)
        if (dirtFrames?.length) {
          this.#spawnSpriteParticle(scene, {
            frames: dirtFrames,
            frame0: idx % dirtFrames.length,
            additive: false,
            colorHex: 0x9c8262,
            x: px,
            y: pf + 5,
            z: pz,
            vy: 28 + next() * 14,
            gravity: 160,
            size0: 10,
            sizeMid: 18,
            size1: 22,
            alpha0: 0.75,
            rotation: next() * Math.PI * 2,
            born: time + delay,
            life: 0.28,
          })
        }
        if (sparkFrames?.length) {
          this.#spawnSpriteParticle(scene, {
            frames: sparkFrames,
            frame0: idx % sparkFrames.length,
            additive: true,
            colorHex: 0xe6c48a,
            x: px,
            y: pf + 8,
            z: pz,
            vy: 38,
            gravity: 260,
            size0: 11,
            size1: 4,
            alpha0: 0.88,
            rotation: next() * Math.PI * 2,
            born: time + delay,
            life: 0.22,
          })
        }
      })
      return true
    }

    // 6. Heavy Direct-Fire Artillery (`siege`, `cannon`)
    if ((style === 'siege' || style === 'cannon') && f.tx !== undefined) {
      const isSiege = style === 'siege'
      const wKey = f.weaponEffect || (isSiege ? 'CrucioShockCannonSwitch' : '90mmCannons')
      const dir = endVec.clone().sub(startVec)
      if (dir.lengthSq() > 1) {
        dir.normalize()
        this.#spawnDirectionalMuzzleCone(scene, startVec, dir, 0xff8a1c, isSiege ? 24 : 18, isSiege ? 38 : 28, 0.14, time)
      }
      this.emitM3Group(scene, `launch:${wKey}`, startVec.x, startVec.y, startVec.z, seed, time, isSiege ? 1.2 : 1.0)
      this.#crispVfx?.emitMuzzleFlashLight(startVec.x, startVec.y + 4, startVec.z, 0xff8e24, isSiege ? 8.8 : 5.6, isSiege ? 118 : 86, time, 0.11)
      this.#spawnTexturedBeam(scene, startVec, endVec, 'firestreak7', 0xff8e20, isSiege ? 13.0 : 9.5, 0.13, time, true, 0xfff3c4)
      if (confirmedRound(f)) return true
      this.emitM3Group(scene, `impact:${wKey}`, endVec.x, endFloor + 8, endVec.z, seed + 11, time, isSiege ? 1.45 : 1.15)
      this.#crispVfx?.emitDetonation(endVec.x, endFloor + 12, endVec.z, isSiege ? 1.45 : 0.95, 'orange', seed + 11, time)
      // High-visibility 512px Mantaflow ExplosionA1_Orange fireball for Siege Tank / Thor / Planetary shells
      const boomFrames = this.getFrames('explosiona1_orange', 8, 8) ?? this.getFrames('fireblast09anim', 8, 4)
      if (boomFrames?.length) {
        const blastD = isSiege ? 72 : 46
        this.#spawnSpriteParticle(scene, {
          frames: boomFrames,
          flipbook: boomFrames.length > 1,
          additive: false,
          fireSmoke: true,
          colorHex: 0xffffff,
          x: endVec.x,
          y: endFloor + 14,
          z: endVec.z,
          vy: 10,
          size0: blastD * 0.58,
          sizeMid: blastD,
          size1: blastD * 1.16,
          alpha0: 0.98,
          born: time,
          life: isSiege ? 0.54 : 0.42,
        })
      }
      return true
    }

    // 7. 3D `.m3 -> .glb` Travelling Missiles & CASC Energy Bolts (driven by weaponEffect OR style!)
    if (f.tx !== undefined) {
      if (f.weaponEffect && WEAPON_MISSILE_SPECS[f.weaponEffect]) {
        const mSpec = WEAPON_MISSILE_SPECS[f.weaponEffect]
        const dir = endVec.clone().sub(startVec)
        // Reserve a combustion muzzle flash for actual rocket weapons.
        if (dir.lengthSq() > 1 && (style==='missile' || style==='grenade')) {
          dir.normalize()
          this.#spawnDirectionalMuzzleCone(scene, startVec, dir, mSpec.wakeHex ?? 0xff9428, 14, 22, 0.11, time)
        }
        this.emitM3Group(scene, `launch:${f.weaponEffect}`, startVec.x, startVec.y, startVec.z, seed, time, 1.0)
        return this.#spawnTravellingMissile(scene, mSpec, startVec, endVec, seed, time, f.mirrorTargetId !== undefined, null, f, shooter)
      }
      if (style === 'acid' && f.type === 'shot') {
        const bile = (f.radius ?? 0) >= 30
        return this.#spawnTravellingMissile(
          scene,
          bile
            ? {glb: 'missile_bile', scale: 1.55, speed: 340, arc: 46, impact: 'corrosive_bile_impact', trail: 'glow_orange1', wakeHex: 0xff7b1c, wakeLen: 30}
            : WEAPON_MISSILE_SPECS.AcidSalivaLM,
          startVec,
          endVec,
          seed,
          time,
          !bile && f.mirrorTargetId !== undefined,
        )
      }
      if (STYLE_MISSILE_SPECS[style]) {
        return this.#spawnTravellingMissile(scene, STYLE_MISSILE_SPECS[style], startVec, endVec, seed, time, f.mirrorTargetId !== undefined, null, f, shooter)
      }
      if (f.weaponEffect === 'GuassRifle' || f.isMarineBurst) {
        return this.#scheduleMarineBurst(scene, f, startVec, endVec, seed, time, groundHeightAt)
      }
      if (f.weaponEffect) {
        return this.emitLaunch(scene, startVec, endVec, f.weaponEffect, f.shooterId, time, groundHeightAt)
      }
      if (style === 'gauss' || style === 'laser') {
        return this.#spawnTexturedBeam(
          scene,
          startVec,
          endVec,
          'firestreak7',
          style === 'laser' ? 0xff4818 : 0xff9820,
          style === 'laser' ? 11.0 : 8.5,
          0.13,
          time,
          true,
          0xfff6d0,
        )
      }
    }

    return false
  }

  #scheduleMarineBurst(scene, f, startVec, endVec, seed, time, groundHeightAt) {
    if (f.shooterId !== undefined && !f.isMultiShooterContainer) {
      for (let i = this.#marineBursts.length - 1; i >= 0; i--) {
        if (this.#marineBursts[i].shooterId === f.shooterId) {
          this.#marineBursts.splice(i, 1)
        }
      }
    }
    this.#marineBursts.push({
      scene,
      shooterId: f.shooterId,
      targetId: f.targetId,
      hadFieldShooter: Boolean(f.hadFieldShooter && !f.isMultiShooterContainer),
      fixedPort: Boolean(f.isMultiShooterContainer),
      victimKind: f.victimKind ?? null,
      impactByEvent: f.mirrorTargetId !== undefined || confirmedRound(f),
      emitFirstImpact: Boolean(f.emitFirstImpact),
      fallbackStart: startVec.clone(),
      fallbackEnd: endVec.clone(),
      shotTime: time,
      clipAge: 0,
      clock: time,
      nextPulse: 0,
      seed: seed || 1,
      groundHeightAt,
    })
    return true
  }

  #emitMarineBurstRound(burst, pulseIdx, startVec, endVec, victimKind, rawAtkRate, time, playAt, simSpeed = 1) {
    const {scene, seed, groundHeightAt} = burst
    const roundSeed = (seed ^ Math.imul(pulseIdx + 1, 2246822519)) >>> 0
    const next = makeRng(roundSeed, time)
    const jitter = pulseIdx === 0 ? 0 : 1.6
    const targetPt = jitter > 0
      ? new T.Vector3(
          endVec.x + (next() - 0.5) * jitter * 2,
          endVec.y + (next() - 0.5) * jitter * 1.4,
          endVec.z + (next() - 0.5) * jitter * 2,
        )
      : endVec
    const dir = targetPt.clone().sub(startVec)
    const dist = Math.max(1, dir.length())
    dir.normalize()

    // 0. 1:1 per-round heavy single Gauss rifle shot report fired on the exact visual discharge frame
    if (playAt) {
      const safeSim = Math.max(0.5, Math.min(2, simSpeed || 1))
      const playbackRate = Math.min(1.55, (1 + (Math.max(1, rawAtkRate) - 1) * 0.16) * safeSim)
      playAt(
        'sc2:gauss',
        {x: startVec.x, y: startVec.z},
        {
          offset: 0.012,
          rate: playbackRate,
          maxDuration: 0.086 / playbackRate,
          ownerId: burst.hadFieldShooter ? burst.shooterId : undefined,
          fieldShooter: burst.hadFieldShooter,
        },
      )
    }

    // 1. Original CASC directional gunflash1 cone + MarineAttackLaunch M3 particles aligned on the shouldered muzzle
    if (pulseIdx === 0 || pulseIdx === 2) {
      this.#crispVfx?.emitMuzzleFlashLight(startVec.x, startVec.y + 3, startVec.z, 0xff962c, 3.8, 70, time, 0.055)
    }
    if (this.#ready) {
      this.#spawnDirectionalMuzzleCone(scene, startVec, dir, 0xff941c, 14.5, 24, 0.095, time)
      const act = sc2AttackActorForWeapon('GuassRifle')
      this.emitM3Group(scene, act?.launchModelKey || 'launch:GuassRifle', startVec.x, startVec.y, startVec.z, roundSeed, time, 1.0)
    }

    // 2. Original thick, high-contrast crossed-plane supersonic Gauss tracer (`firestreak7`)
    const streakTex = this.#textures.firestreak7 ?? this.#textures.lazerbolt1_orange_lines1 ?? this.#textures.glow_yellow1
    const flightLife = 0.115 / Math.sqrt(Math.max(1, rawAtkRate))
    if (streakTex) {
      const segLen = Math.min(dist * 0.72, 96)
      const tr = this.#acquireTracer(streakTex, segLen, dir, startVec, targetPt, 0.18, dist, time, flightLife)
      scene.add(tr.mesh)
      this.#tracers.push(tr)
    }

    // 3. Ejecting brass shell casing per thick tracer bolt (pooled & capped)
    if (this.#casings.length >= MAX_ACTIVE_CASINGS) {
      const oldest = this.#casings.shift()
      if (oldest) this.#releaseCasing(oldest.mesh)
    }
    const rightX = -dir.z
    const rightZ = dir.x
    const casing = this.#acquireCasing()
    casing.position.copy(startVec)
    this.#batches.mount(scene, casing)
    const groundY = groundHeightAt ? groundHeightAt(startVec.x, startVec.z) : 0
    this.#casings.push({
      mesh: casing,
      x: startVec.x + rightX * 2.2,
      y: startVec.y - 1.5,
      z: startVec.z + rightZ * 2.2,
      vx: rightX * (22 + next() * 18) - dir.x * (6 + next() * 8),
      vy: 34 + next() * 18,
      vz: rightZ * (22 + next() * 18) - dir.z * (6 + next() * 8),
      rx: next() * 6,
      ry: next() * 6,
      spinX: (next() - 0.5) * 26,
      spinY: (next() - 0.5) * 26,
      groundY,
      born: time,
      life: 0.68,
    })

    // The extra visual rounds must not play blood, sparks or impact audio
    // for a shot already resolved by a hit / absorption snapshot.
    if (this.#ready && !burst.impactByEvent && (pulseIdx > 0 || burst.emitFirstImpact)) {
      const arrivalDelay = Math.min(0.044, dist / 2400)
      const impactAt = time + arrivalDelay
      if (pulseIdx > 0 && playAt) {
        const safeSim = Math.max(0.5, Math.min(2, simSpeed || 1))
        playAt('sc2:bullet_impact', {x: targetPt.x, y: targetPt.z}, {delay: arrivalDelay / safeSim})
      }
      const radius = victimKind ? (D[victimKind]?.r ?? 14) : 14
      const isFlesh = victimKind ? isBiologicalKind(victimKind) : false
      const isLarge = Boolean(victimKind && D[victimKind]?.building) || radius >= 30
      const hitAng = isLarge
        ? Math.PI * 0.5 + (next() - 0.5) * Math.PI * 0.85
        : Math.atan2(startVec.z - targetPt.z, startVec.x - targetPt.x) + (next() - 0.5) * 1.15
      const reach = isLarge ? radius * 0.72 : radius * 0.45
      const hx = targetPt.x + Math.cos(hitAng) * reach
      const hz = targetPt.z + Math.sin(hitAng) * reach
      const hy = targetPt.y + (next() - 0.5) * 5
      if (isFlesh) {
        this.emitBloodSquirt(scene, hx, hy, hz, roundSeed, impactAt, 3)
      } else {
        const isProtoss = Boolean(victimKind && isSc2ProtossKind(victimKind))
        this.#crispVfx?.emitSparkSpray(hx, hy, hz, Math.cos(hitAng), Math.sin(hitAng), 4, isProtoss ? 'blue' : 'orange', roundSeed, impactAt, pulseIdx === 0 ? 2.2 : 0)
        const sparkFrames = this.getFrames('sparks4', 2, 2)
        if (sparkFrames?.length) {
          for (let s = 0; s < 3; s++) {
            const sAng = hitAng + (next() - 0.5) * 1.9
            const spd = 26 + next() * 38
            this.#spawnSpriteParticle(scene, {
              frames: sparkFrames,
              frame0: (pulseIdx + s) % sparkFrames.length,
              additive: false,
              colorHex: isProtoss ? 0x2ec8ff : (s % 2 === 0 ? 0xffa61c : 0xff5a0c),
              x: hx,
              y: hy,
              z: hz,
              vx: Math.cos(sAng) * spd,
              vy: 18 + next() * 24,
              vz: Math.sin(sAng) * spd,
              gravity: 240,
              size0: 12,
              size1: 4,
              alpha0: 0.95,
              rotation: next() * Math.PI * 2,
              born: impactAt,
              life: 0.19,
            })
          }
        }
      }
    }
  }

  #stepMarineBursts(time, getActor, playAt = null, simSpeed = 1) {
    if (!this.#marineBursts.length) return
    const liveStart = _vfxBurstStart
    const liveEnd = _vfxBurstEnd
    for (let i = this.#marineBursts.length - 1; i >= 0; i--) {
      const b = this.#marineBursts[i]
      const shooter = b.shooterId !== undefined ? getActor?.(b.shooterId) : null
      if (b.hadFieldShooter && (!shooter || shooter.e.moving)) {
        this.#marineBursts.splice(i, 1)
        continue
      }
      if (time < b.shotTime) {
        b.clipAge = 0
        b.clock = b.shotTime
        continue
      }
      const rawAtkRate = shooter?.e.attackRate ?? (shooter?.e.stimmed ? 1.5 : 1)
      const clipRate = MARINE_CLIP_FASTER * Math.max(1, rawAtkRate)
      const step = Math.min(0.15, Math.max(0, time - Math.max(b.clock, b.shotTime)))
      b.clipAge += step * clipRate
      b.clock = time

      while (b.nextPulse < MARINE_BURST_PULSES.length && b.clipAge >= MARINE_BURST_PULSES[b.nextPulse]) {
        const pulseIdx = b.nextPulse++
        if (!b.fixedPort && shooter && shooter.modelTag !== 'native:marine' && pulseIdx > 0) {
          shooter.body.pulseMuzzle?.()
        }
        const m = b.fixedPort ? null : shooter?.body.muzzleWorld?.()
        if (m) liveStart.set(m.x, m.y, m.z)
        else liveStart.copy(b.fallbackStart)

        const victim = b.targetId !== undefined ? getActor?.(b.targetId) : null
        let vKind = b.victimKind
        if (visibleContact(victim,liveEnd)) {
          b.fallbackEnd.copy(liveEnd)
          vKind = victim.e.kind
          b.victimKind = vKind
        } else {
          liveEnd.copy(b.fallbackEnd)
        }

        this.#emitMarineBurstRound(b, pulseIdx, liveStart, liveEnd, vKind, rawAtkRate, time, playAt, simSpeed)
      }

      if (b.nextPulse >= MARINE_BURST_PULSES.length) {
        this.#marineBursts.splice(i, 1)
      }
    }
  }

  /** Emit CActorAction weapon launch streaks, directional muzzle cone, supersonic tracer & ejecting brass shell casing. */
  emitLaunch(scene, startVec, endVec, weaponEffect, seed, time, groundHeightAt) {
    this.ensureLoaded()
    if (!this.#ready) return false
    const act = sc2AttackActorForWeapon(weaponEffect)
    if (!act) return false

    if (WEAPON_MISSILE_SPECS[weaponEffect]) {
      this.emitM3Group(scene, `launch:${weaponEffect}`, startVec.x, startVec.y, startVec.z, seed, time, 1.0)
      return this.#spawnTravellingMissile(scene, WEAPON_MISSILE_SPECS[weaponEffect], startVec, endVec, seed || 1, time)
    }

    const next = makeRng(seed || 1, time)
    const dir = endVec.clone().sub(startVec)
    const dist = Math.max(1, dir.length())
    dir.normalize()

    // 1. Crisp directional CASC gunflash1 muzzle flash cone pointing straight along `dir` toward the enemy!
    this.#crispVfx?.emitMuzzleFlashLight(startVec.x, startVec.y + 3, startVec.z, 0xff962c, 4.2, 74, time, 0.065)
    this.#spawnDirectionalMuzzleCone(scene, startVec, dir, 0xff941c, 14.5, 24, 0.10, time)

    // 2. High-contrast crossed-plane supersonic rifle tracer (`firestreak7`, v=0 tail -> v=1 bright leading head)
    const streakTex = this.#textures.firestreak7 ?? this.#textures.lazerbolt1_orange_lines1 ?? this.#textures.glow_yellow1
    if (streakTex) {
      const segLen = Math.min(dist * 0.72, 96)
      const tr = this.#acquireTracer(streakTex, segLen, dir, startVec, endVec, 0.3, dist, time, 0.125)
      scene.add(tr.mesh)
      this.#tracers.push(tr)
    }

    this.emitM3Group(scene, act.launchModelKey || `launch:${weaponEffect}`, startVec.x, startVec.y, startVec.z, seed, time, 1.0)

    // Eject spinning brass shell casing for Terran ballistic firearms
    if (
      weaponEffect === 'GuassRifle' || weaponEffect === 'AutoTurret' ||
      weaponEffect === 'TwinGatlingCannons' || weaponEffect === 'P38ScytheGuassPistolBurst'
    ) {
      if (this.#casings.length >= MAX_ACTIVE_CASINGS) {
        const oldest = this.#casings.shift()
        if (oldest) this.#releaseCasing(oldest.mesh)
      }
      const rightX = -dir.z
      const rightZ = dir.x
      const casing = this.#acquireCasing()
      casing.position.copy(startVec)
      this.#batches.mount(scene, casing)
      const groundY = groundHeightAt ? groundHeightAt(startVec.x, startVec.z) : 0
      this.#casings.push({
        mesh: casing,
        x: startVec.x + rightX * 2.2,
        y: startVec.y - 1.5,
        z: startVec.z + rightZ * 2.2,
        vx: rightX * (22 + next() * 18) - dir.x * (6 + next() * 8),
        vy: 34 + next() * 18,
        vz: rightZ * (22 + next() * 18) - dir.z * (6 + next() * 8),
        rx: next() * 6,
        ry: next() * 6,
        spinX: (next() - 0.5) * 26,
        spinY: (next() - 0.5) * 26,
        groundY,
        born: time,
        life: 0.72,
      })
    }

    return true
  }

  /** Emit CActorAction ImpactMap[None] (parsed M3 PAR_ flipbooks/sparks) and ImpactMap[Flesh] (BloodSquirtRandom_R1). */
  emitImpact(scene, f, time, groundY = 0, surface = null, actor = null) {
    this.ensureLoaded()
    if (!this.#ready || !f.subject) return false
    const weaponEffect = f.weaponEffect
    const act = weaponEffect ? sc2AttackActorForWeapon(weaponEffect) : null

    const victimKind = f.subject.kind
    const radius = D[victimKind]?.r ?? 14
    const isFlesh = (surface ? surface==='blood' : isBiologicalKind(victimKind)) &&
      (!act || !!act.fleshModelKey || f.cause === 'impact')

    const next = makeRng(f.subject.id || 1, time)
    const isLargeHull = Boolean(D[victimKind]?.building) || radius >= 30
    // Bias structure impacts onto the camera-facing front/outer shell (+Z South, +Y upper armor)
    // so the building's own opaque 3D hull never occludes bullet sparks or scorching fire bursts
    const hitAngle = isLargeHull
      ? Math.PI * 0.5 + (next() - 0.5) * Math.PI * 0.85
      : (next() - 0.5) * Math.PI * 1.4
    const shellReach = isLargeHull ? radius * 0.72 : radius * 0.45
    // A socket is already in field coordinates, including flight. Use the
    // hull estimate only for legacy models without an authored attachment.
    const socket = actor?.body?.impactWorld?.(_vfxTmpCur)
    const hitX = socket?.x ?? f.x + Math.cos(hitAngle) * shellReach
    const hitZ = socket?.z ?? f.y + Math.sin(hitAngle) * shellReach
    const hitY = socket?.y ?? groundY + (isLargeHull ? Math.max(22, radius * 0.74) : Math.max(11, radius * 0.85)) + (next() - 0.5) * 6

    let handled = false
    if (weaponEffect==='LurkerMP') {
      const at=_vfxTmpNxt.set(hitX,hitY,hitZ)
      handled=this.#abilityArt.cast(scene,'lurker_contact',at,at,time)
    } else if (weaponEffect) {
      handled = this.emitM3Group(
        scene,
        weaponEffect==='ThermalLances' ? 'colossus_beam_impact' :
          act?.impactModelKey || `impact:${weaponEffect}`,
        hitX,
        hitY,
        hitZ,
        f.subject.id,
        time,
        1.0,
      )
    }

    // Ability and zone contacts carry no weaponEffect. Their original
    // release/impact art is already in flight. Keep only the surface response.
    if (weaponEffect && weaponEffect!=='VolatileBurst' && f.cause === 'explosive') {
      this.#crispVfx?.emitDetonation(hitX, hitY, hitZ, isLargeHull ? 1.15 : 0.82, isSc2ProtossKind(victimKind) ? 'blue' : 'orange', f.subject.id, time)
    }
    // Opaque, undead and magical WC bodies get their material fragments
    // from the shared impact batches. No additional human blood or hot metal.
    if (surface && surface!=='blood' && surface!=='metal') return false
    if (isFlesh && f.cause !== 'fire') {
      this.emitBloodSquirt(scene, hitX, hitY, hitZ, f.subject.id, time, 5)
    } else if (f.cause !== 'fire') {
      const isProtoss = isSc2ProtossKind(victimKind)
      if (f.cause !== 'explosive') {
        this.#crispVfx?.emitSparkSpray(hitX, hitY, hitZ, Math.cos(hitAngle), Math.sin(hitAngle), isLargeHull ? 8 : 5, isProtoss ? 'blue' : 'orange', f.subject.id, time, 2.5)
      }
      // Crisp high-contrast radial metal sparks on armored/mechanical/shielded targets
      const sparkFrames = this.getFrames('sparks4', 2, 2)
      if (sparkFrames?.length) {
        for (let i = 0; i < 4; i++) {
          const ang = hitAngle + (next() - 0.5) * 2.0
          const spd = 28 + next() * 44
          this.#spawnSpriteParticle(scene, {
            frames: sparkFrames,
            frame0: i % sparkFrames.length,
            additive: false,
            colorHex: isProtoss ? 0x2ec8ff : (i % 2 === 0 ? 0xffa61c : 0xff5a0c),
            x: hitX,
            y: hitY,
            z: hitZ,
            vx: Math.cos(ang) * spd,
            vy: 20 + next() * 28,
            vz: Math.sin(ang) * spd,
            gravity: 240,
            size0: 14,
            size1: 5,
            alpha0: 0.96,
            rotation: next() * Math.PI * 2,
            born: time,
            life: 0.22,
          })
        }
      }
    }
    return handled || isFlesh || f.cause !== 'fire'
  }

  /** Continuous dynamic cyan PointLight + `Star2Part01lightningzaps` psionic arcs for warping-in Protoss buildings. */
  pulseProtossWarpLight(x, y, z, radius = 32, collapseT = 0, timeSeconds = 0) {
    const active = this.#flightLights && timeSeconds > 0
    const peak = active ? 5 * (1 + .14 * Math.sin(timeSeconds * 4.8)) : 3.2
    const reach = active ? Math.max(116, radius * 3.2) : Math.max(85, radius * 2.6)
    this.#crispVfx?.pulseContinuousLight(x, y, z, 0x24c6ff, peak * (1 - collapseT * .45), reach)
  }

  emitProtossWarpPulse(scene, x, groundY, z, radius, openT, collapseT, seed, time) {
    this.ensureLoaded()
    if (!this.#ready || !scene) return
    const next = makeRng(seed, time)
    const rScale = Math.max(0.65, radius / 36)
    const fieldR = radius * (0.36 + 0.42 * openT) * (1.0 - collapseT * 0.55)
    const centerY = groundY + Math.max(14, radius * 0.56) * (0.45 + 0.55 * openT)

    // 1. Crackling cyan psionic lightning arc across the warp sphere (`Star2Part01lightningzaps`)
    const zapFrames =
      this.getFrames('lightningzap4_r1cyan', 2, 1) ??
      this.getFrames('lightningzap4_r1', 2, 1) ??
      this.getFrames('flare1_blue', 1, 1)
    if (zapFrames?.length) {
      const theta = next() * Math.PI * 2
      const elev = (next() - 0.38) * 1.15
      const cr = fieldR * (0.72 + 0.34 * next())
      this.#spawnSpriteParticle(scene, {
        frames: zapFrames,
        frame0: Math.floor(next() * zapFrames.length),
        additive: true,
        colorHex: 0x6ce8ff,
        x: x + Math.cos(theta) * Math.cos(elev) * cr,
        y: Math.max(groundY + 5, centerY + Math.sin(elev) * cr),
        z: z + Math.sin(theta) * Math.cos(elev) * cr,
        vy: 6 + next() * 8,
        size0: (14 + 8 * next()) * rScale,
        size1: (24 + 10 * next()) * rScale,
        alpha0: 0.92 * (1.0 - collapseT * 0.5),
        rotation: next() * Math.PI * 2,
        rotSpeed: (next() - 0.5) * 5.5,
        born: time,
        life: 0.16 + next() * 0.08,
      })
    }

    // 2. Inward-spiraling psionic energy mote drawn into the singularity (`Star2Part01troncubesin`)
    const flareFrames = this.getFrames('flare1_blue', 1, 1) ?? this.getFrames('sparks4', 2, 2)
    if (flareFrames?.length && collapseT < 0.85) {
      const ang = next() * Math.PI * 2
      const spawnR = Math.max(14, radius * (0.88 + 0.28 * next()))
      const sy = groundY + 4 + next() * Math.max(18, radius * 0.85)
      const inLife = 0.28 + next() * 0.12
      this.#spawnSpriteParticle(scene, {
        frames: flareFrames,
        frame0: 0,
        additive: true,
        colorHex: 0x3ad4ff,
        x: x + Math.cos(ang) * spawnR,
        y: sy,
        z: z + Math.sin(ang) * spawnR,
        vx: (-Math.cos(ang) * spawnR * 0.82) / inLife,
        vy: (centerY - sy) * 1.4,
        vz: (-Math.sin(ang) * spawnR * 0.82) / inLife,
        size0: 9.5 * rScale,
        sizeMid: 13 * rScale,
        size1: 3.5 * rScale,
        alpha0: 0.86,
        rotation: next() * Math.PI * 2,
        born: time,
        life: inLife,
      })
    }
  }

  emitProtossWarpComplete(scene, x, groundY, z, radius, seed, time) {
    this.ensureLoaded()
    const scale = Math.max(0.82, Math.min(2.2, (radius || 32) / 34))
    this.#crispVfx?.emitDetonation(x, groundY + 14, z, scale, 'blue', seed, time)
    if (!this.#ready || !scene) return
    const next = makeRng(seed ^ 0x2f91a3, time)
    const zapFrames = this.getFrames('lightningzap4_r1cyan', 2, 1) ?? this.getFrames('flare1_blue', 1, 1)
    if (zapFrames?.length) {
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + next() * 0.6
        const rr = radius * 0.48
        this.#spawnSpriteParticle(scene, {
          frames: zapFrames,
          frame0: i % zapFrames.length,
          additive: true,
          colorHex: 0x9cf2ff,
          x: x + Math.cos(ang) * rr,
          y: groundY + 14 + next() * 14,
          z: z + Math.sin(ang) * rr,
          vy: 16,
          size0: 18 * scale,
          size1: 32 * scale,
          alpha0: 0.95,
          rotation: next() * Math.PI * 2,
          rotSpeed: (next() - 0.5) * 6,
          born: time,
          life: 0.22,
        })
      }
    }
  }

  /** Emit authentic SC2 Ref_Damage building fire / psionic plasma / bio smoke (replaces ConeGeometry). */
  emitBuildingDamageFire(scene, x, y, z, kind, seed, time) {
    this.ensureLoaded()
    if (!this.#ready) return
    const next = makeRng(seed, time)
    if (isSc2ProtossKind(kind)) {
      const zapFrames = this.getFrames('lightningzap4_r1cyan', 2, 1) ?? this.getFrames('flare1_blue', 1, 1)
      if (zapFrames?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: zapFrames,
          frame0: Math.floor(next() * zapFrames.length),
          additive: true,
          colorHex: 0x62e2ff,
          x: x + (next() - 0.5) * 4,
          y: y + 2,
          z: z + (next() - 0.5) * 4,
          vy: 14 + next() * 10,
          size0: 10,
          size1: 18,
          alpha0: 0.85,
          rotation: next() * Math.PI * 2,
          born: time,
          life: 0.26,
        })
      }
      return
    }
    if (isSc2ZergKind(kind)) {
      const gooFrames = this.getFrames('bloodsquirtrandom_r1', 2, 2) ?? this.getFrames('smokelit', 1, 1)
      if (gooFrames?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: gooFrames,
          frame0: Math.floor(next() * gooFrames.length),
          additive: false,
          colorHex: 0x7a1f1b,
          x,
          y: y + 2,
          z,
          vx: (next() - 0.5) * 14,
          vy: 16 + next() * 12,
          vz: (next() - 0.5) * 14,
          gravity: 95,
          size0: 8,
          size1: 15,
          alpha0: 0.72,
          rotation: next() * Math.PI * 2,
          born: time,
          life: 0.34,
        })
      }
      return
    }
    if (!this.emitM3Group(scene, 'terran_building_fire', x, y, z, seed, time, 0.85)) {
      const fireFrames = this.getFrames('flame4saturated', 2, 2) ?? this.getFrames('flame3_r1', 2, 2)
      const smokeFrames = this.getFrames('smokelit', 1, 1)
      if (fireFrames?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: fireFrames,
          frame0: Math.floor(next() * fireFrames.length),
          additive: true,
          colorHex: 0xff8a2b,
          x: x + (next() - 0.5) * 3,
          y: y + 2,
          z: z + (next() - 0.5) * 3,
          vy: 18 + next() * 10,
          size0: 9,
          sizeMid: 14,
          size1: 6,
          alpha0: 0.88,
          rotation: next() * Math.PI * 2,
          born: time,
          life: 0.32,
        })
      }
      if (smokeFrames?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: smokeFrames,
          additive: false,
          colorHex: 0x2c3036,
          x,
          y: y + 7,
          z,
          vx: 5 + (next() - 0.5) * 6,
          vy: 22 + next() * 8,
          vz: (next() - 0.5) * 6,
          size0: 10,
          size1: 24,
          alpha0: 0.42,
          rotation: next() * Math.PI * 2,
          born: time,
          life: 0.65,
        })
      }
    }
  }

  /** Return the 1.0x M3 `main` detonation timestamp (seconds) for a building death model, if defined. */
  getBuildingMainDetonationSec(deathModelKey) {
    const entry = deathModelKey ? this.#buildingDeaths?.[deathModelKey] : null
    const mainCue = entry?.sounds?.find(s => s[1] === 'main')
    return mainCue ? mainCue[0] : undefined
  }

  /** Emit authentic SC2 CASC explosion flipbook when a mechanical unit or structure is destroyed. */
  getBuildingDeathSoundTimeline(deathModelKey, kind, mainSoundKey, playbackRate = 1.0) {
    const entry = deathModelKey ? this.#buildingDeaths?.[deathModelKey] : null
    if (!entry?.sounds?.length) return null
    const preCue = isSc2ZergKind(kind)
      ? 'sc2:death_blood'
      : isSc2ProtossKind(kind)
        ? 'sc2:probe_explode'
        : 'sc2:terran_explosion_small'
    const mainCue = mainSoundKey || 'sc2:explode'
    return entry.sounds.map(([tM3, role]) => [
      Math.max(0, tM3 / Math.max(0.5, playbackRate)),
      role === 'pre' ? preCue : mainCue,
    ])
  }

  emitUnitDeathExplosion(scene, kind, x, groundY, z, seed, time, deathType, yaw = 0) {
    const isBuilding = Boolean(D[kind]?.building)
    if (
      deathType === 'salvage' || deathType === 'timeout' || deathType === 'silentkill' ||
      (deathType === 'under_construction' && !isBuilding)
    ) {
      return
    }
    this.ensureLoaded()
    if (!this.#ready) return
    const r = D[kind]?.r ?? 22
    if (isBuilding) {
      this.#emitStructureDeathExplosion(scene, kind, r, x, groundY, z, seed, time, deathType === 'under_construction', yaw)
      return
    }
    const scale = Math.max(0.85, Math.min(2.2, r / 26))
    if (isSc2ZergKind(kind)) {
      this.emitBloodSquirt(scene, x, groundY + 14, z, seed, time, 8)
      return
    }
    const usedAuthenticUnitDeath = this.emitM3Group(scene, `udeath:${kind}`, x, groundY + 12, z, seed, time, scale, null, 11)
    if (isSc2ProtossKind(kind)) {
      this.#crispVfx?.emitDetonation(x, groundY + 14, z, scale, 'blue', seed, time)
      if (!usedAuthenticUnitDeath) {
        this.emitM3Group(scene, 'impact:TempestLaunchMissile', x, groundY + 14, z, seed, time, scale)
      }
      const boom = this.getFrames('blueboom1', 8, 8) ?? this.getFrames('newboom1_blue', 8, 4) ?? this.getFrames('flare1_blue', 1, 1)
      if (boom?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: boom,
          flipbook: boom.length > 1,
          additive: boom.length <= 1,
          fireSmoke: boom.length > 1,
          colorHex: 0xffffff,
          x,
          y: groundY + 16,
          z,
          vy: 8,
          size0: 22 * scale,
          sizeMid: 44 * scale,
          size1: 52 * scale,
          alpha0: 0.98,
          born: time,
          life: 0.96,
        })
      }
      return
    }
    this.#crispVfx?.emitDetonation(x, groundY + 14, z, scale, 'orange', seed, time)
    if (!usedAuthenticUnitDeath) {
      this.emitM3Group(scene, 'impact:CrucioShockCannonSwitch', x, groundY + 14, z, seed, time, scale)
    }
    const boom = this.getFrames('explosiona1_orange', 8, 8) ?? this.getFrames('fireblast09anim', 8, 4)
    if (boom?.length) {
      this.#spawnSpriteParticle(scene, {
        frames: boom,
        flipbook: boom.length > 1,
        additive: false,
        fireSmoke: true,
        colorHex: 0xffffff,
        x,
        y: groundY + 16,
        z,
        vy: 10,
        size0: 24 * scale,
        sizeMid: 48 * scale,
        size1: 60 * scale,
        alpha0: 0.98,
        born: time,
        life: 1.06,
      })
    }
  }

  #emitStructureDeathExplosion(scene, kind, r, x, groundY, z, seed, time, isUc, yaw = 0) {
    const actorData = sc2DataActorForKind(kind)
    const deathSpec = actorData?.deaths?.[isUc ? 'UnderConstruction' : 'Normal'] ?? actorData?.deaths?.Normal
    const varKeys = deathSpec?.variationModelKeys?.length
      ? deathSpec.variationModelKeys
      : (deathSpec?.modelKey ? [deathSpec.modelKey] : [])
    const pickedKey = varKeys.length ? varKeys[Math.abs(seed | 0) % varKeys.length] : deathSpec?.modelKey
    const m3Timeline = (pickedKey && this.#buildingDeaths?.[pickedKey])
      || (deathSpec?.modelKey && this.#buildingDeaths?.[deathSpec.modelKey])
      || null

    if (m3Timeline?.emitters?.length) {
      this.#emitAuthenticM3BuildingDeath(scene, kind, r, x, groundY, z, seed, time, isUc, yaw, m3Timeline)
      return
    }

    const next = makeRng(seed ^ 0x5bd1e995, time)
    const bScale = Math.max(1.15, Math.min(3.4, r / 24))
    const waves = isUc ? 2 : (r >= 64 ? 4 : r >= 42 ? 3 : 2)
    const spread = r * 0.56

    if (isSc2ProtossKind(kind)) {
      const m3Key = isUc ? 'bdeath_protoss_uc' : (r >= 58 ? 'bdeath_protoss_hq' : 'bdeath_protoss_med')
      this.emitM3Group(scene, m3Key, x, groundY + 18, z, seed, time, bScale * 0.95)
      const boom = this.getFrames('blueboom1', 8, 8) ?? this.getFrames('newboom1_blue', 8, 4) ?? this.getFrames('flare1_blue', 1, 1)
      const shock = this.getFrames('shockwave1_burn1blue1', 1, 1) ?? this.getFrames('flare1_blue', 1, 1)
      const zap = this.getFrames('lightningzap4_r1', 2, 1) ?? this.getFrames('flame3blue_r1', 2, 2)
      const smoke = this.getFrames('largesmoke1', 1, 1) ?? this.getFrames('smokelit', 1, 1)
      for (let w = 0; w < waves; w++) {
        const isFinal = w === waves - 1
        const t0 = time + (isUc ? w * 0.12 : w * 0.22)
        const ox = isFinal ? 0 : (next() - 0.5) * spread * 1.25
        const oz = isFinal ? 0 : (next() - 0.5) * spread * 1.25
        const oy = groundY + 16 + (isFinal ? r * 0.26 : next() * r * 0.35)
        const wMul = isFinal ? bScale * 1.22 : bScale * (0.72 + next() * 0.25)
        if (w > 0) this.emitM3Group(scene, m3Key, x + ox, oy, z + oz, seed + w * 31, t0, wMul * 0.72)
        if (boom?.length) {
          this.#spawnSpriteParticle(scene, {
            frames: boom,
            flipbook: boom.length > 1,
            additive: boom.length <= 1,
            fireSmoke: boom.length > 1,
            colorHex: isFinal ? 0xb4f4ff : 0x7cdeff,
            x: x + ox,
            y: oy,
            z: z + oz,
            vy: 10,
            size0: 26 * wMul,
            sizeMid: 56 * wMul,
            size1: 72 * wMul,
            alpha0: 0.96,
            rotation: next() * Math.PI * 2,
            born: t0,
            life: isFinal ? 0.58 : 0.44,
          })
        }
        if (zap?.length) {
          for (let j = 0; j < 2; j++) {
            this.#spawnSpriteParticle(scene, {
              frames: zap,
              frame0: (w + j) % zap.length,
              additive: true,
              colorHex: 0x84ebff,
              x: x + ox + (next() - 0.5) * r * 0.4,
              y: oy + (next() - 0.5) * 12,
              z: z + oz + (next() - 0.5) * r * 0.4,
              size0: 22 * wMul,
              size1: 38 * wMul,
              alpha0: 0.92,
              rotation: next() * Math.PI * 2,
              rotSpeed: (next() - 0.5) * 6,
              born: t0 + j * 0.05,
              life: 0.26,
            })
          }
        }
        if (smoke?.length && !isUc) {
          this.#spawnSpriteParticle(scene, {
            frames: smoke,
            additive: false,
            colorHex: 0x26384d,
            x: x + ox * 0.7,
            y: oy + 6,
            z: z + oz * 0.7,
            vx: (next() - 0.5) * 12,
            vy: 18 + next() * 10,
            vz: (next() - 0.5) * 12,
            size0: 26 * wMul,
            sizeMid: 52 * wMul,
            size1: 76 * wMul,
            alpha0: 0.52,
            rotation: next() * Math.PI * 2,
            rotSpeed: (next() - 0.5) * 0.8,
            born: t0 + 0.06,
            life: 1.25 + next() * 0.4,
          })
        }
      }
      const finalBorn = time + (waves - 1) * (isUc ? 0.14 : 0.28)
      this.#crispVfx?.emitDetonation(x, groundY + 18, z, bScale * 1.15, 'blue', seed, finalBorn)
      if (!this.#crispVfx && shock?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: shock,
          additive: true,
          colorHex: 0x7ce6ff,
          x,
          y: groundY + 14,
          z,
          size0: r * 0.65,
          sizeMid: r * 1.85,
          size1: r * 2.35,
          alpha0: 0.88,
          born: time + (waves - 1) * (isUc ? 0.12 : 0.22),
          life: 0.38,
        })
      }
      return
    }

    if (isSc2ZergKind(kind)) {
      const m3Key = isUc
        ? (r >= 52 ? 'bdeath_zerg_uc_lg' : 'bdeath_zerg_uc_sm')
        : (r >= 58 ? 'bdeath_zerg_hq' : 'bdeath_zerg_med')
      this.emitM3Group(scene, m3Key, x, groundY + 18, z, seed, time, bScale)
      const blood = this.getFrames('bloodsquirtrandom_r1', 2, 2) ?? this.getFrames('goosplat_3', 1, 1)
      const goo = this.getFrames('goosplat_3', 1, 1) ?? blood
      const mist = this.getFrames('smokewetalpha', 1, 1) ?? this.getFrames('largesmoke1', 1, 1) ?? this.getFrames('smokelit', 1, 1)
      const burstCount = Math.round(14 + bScale * 7)
      for (let i = 0; i < burstCount; i++) {
        const ang = (i / burstCount) * Math.PI * 2 + (next() - 0.5) * 0.45
        const spd = (36 + next() * 68) * Math.min(1.65, 0.75 + bScale * 0.32)
        const waveDelay = (i % waves) * (isUc ? 0.08 : 0.16)
        const isIchor = i % 4 === 0
        const frames = isIchor ? goo : blood
        if (frames?.length) {
          this.#spawnSpriteParticle(scene, {
            frames,
            frame0: i % frames.length,
            additive: false,
            colorHex: isIchor ? 0x7aa828 : (i % 2 === 0 ? 0x8f181c : 0x5c1114),
            x: x + Math.cos(ang) * r * 0.28 * next(),
            y: groundY + 12 + next() * r * 0.32,
            z: z + Math.sin(ang) * r * 0.28 * next(),
            vx: Math.cos(ang) * spd,
            vy: 38 + next() * 54,
            vz: Math.sin(ang) * spd,
            gravity: 210,
            size0: (13 + next() * 9) * Math.min(1.9, 0.8 + bScale * 0.38),
            sizeMid: (24 + next() * 12) * Math.min(1.9, 0.8 + bScale * 0.38),
            size1: (18 + next() * 10) * Math.min(1.9, 0.8 + bScale * 0.38),
            alpha0: 0.94,
            rotation: next() * Math.PI * 2,
            rotSpeed: (next() - 0.5) * 4.5,
            born: time + waveDelay,
            life: 0.48 + next() * 0.26,
          })
        }
      }
      if (mist?.length) {
        for (let w = 0; w < waves + 1; w++) {
          const ang = next() * Math.PI * 2
          const dist = w === waves ? 0 : next() * spread * 0.7
          this.#spawnSpriteParticle(scene, {
            frames: mist,
            additive: false,
            colorHex: w % 3 === 1 ? 0x4b5e1f : 0x631619,
            x: x + Math.cos(ang) * dist,
            y: groundY + 16 + w * 4,
            z: z + Math.sin(ang) * dist,
            vx: Math.cos(ang) * 14,
            vy: 16 + next() * 12,
            vz: Math.sin(ang) * 14,
            size0: 26 * bScale,
            sizeMid: 52 * bScale,
            size1: 74 * bScale,
            alpha0: 0.68,
            rotation: next() * Math.PI * 2,
            rotSpeed: (next() - 0.5) * 0.9,
            born: time + w * 0.14,
            life: 1.05 + next() * 0.38,
          })
        }
      }
      return
    }

    // Terran Structures: Multi-wave secondary hull detonations + engulfing fireball + dark billowing smoke plumes
    const m3Key = isUc
      ? (r >= 52 ? 'bdeath_terran_uc_lg' : 'bdeath_terran_uc_sm')
      : (r >= 58 ? 'bdeath_terran_hq' : 'bdeath_terran_med')
    this.emitM3Group(scene, m3Key, x, groundY + 18, z, seed, time, bScale * 0.95)
    const boom = this.getFrames('explosiona1_orange', 8, 8) ?? this.getFrames('fireblast09anim', 8, 4)
    const smoke = this.getFrames('largesmoke1', 1, 1) ?? this.getFrames('largesmoke2', 1, 1) ?? this.getFrames('smokelit', 1, 1)
    const shock = this.getFrames('shockwave1_burn1', 1, 1)
    const sparks = this.getFrames('sparks4', 2, 2)

    for (let w = 0; w < waves; w++) {
      const isFinal = w === waves - 1
      const t0 = time + (isUc ? w * 0.14 : w * 0.24)
      const ox = isFinal ? 0 : (next() - 0.5) * spread * 1.3
      const oz = isFinal ? 0 : (next() - 0.5) * spread * 1.3
      const oy = groundY + 15 + (isFinal ? r * 0.28 : next() * r * 0.38)
      const wMul = isFinal ? bScale * 1.28 : bScale * (0.74 + next() * 0.26)
      if (w > 0) this.emitM3Group(scene, m3Key, x + ox, oy, z + oz, seed + w * 37, t0, wMul * 0.72)

      if (boom?.length && (!isUc || w === 0)) {
        this.#spawnSpriteParticle(scene, {
          frames: boom,
          flipbook: boom.length > 1,
          additive: false,
          fireSmoke: true,
          colorHex: isFinal ? 0xffddb0 : 0xffbe7a,
          x: x + ox,
          y: oy,
          z: z + oz,
          vy: 12,
          size0: 26 * wMul,
          sizeMid: 58 * wMul,
          size1: 74 * wMul,
          alpha0: 0.96,
          rotation: next() * Math.PI * 2,
          born: t0,
          life: isFinal ? 1.12 : 0.78,
        })
      }
      if (smoke?.length) {
        const smokeCount = isFinal ? 2 : 1
        for (let s = 0; s < smokeCount; s++) {
          this.#spawnSpriteParticle(scene, {
            frames: smoke,
            additive: false,
            colorHex: isUc ? 0x6b655c : (s === 0 ? 0x24282e : 0x383c42),
            x: x + ox + (next() - 0.5) * r * 0.3,
            y: oy + 6,
            z: z + oz + (next() - 0.5) * r * 0.3,
            vx: 6 + (next() - 0.5) * 14,
            vy: 20 + next() * 14,
            vz: (next() - 0.5) * 14,
            size0: 28 * wMul,
            sizeMid: 58 * wMul,
            size1: 86 * wMul,
            alpha0: isUc ? 0.62 : 0.72,
            rotation: next() * Math.PI * 2,
            rotSpeed: (next() - 0.5) * 0.85,
            born: t0 + 0.05 + s * 0.08,
            life: 1.45 + next() * 0.55,
          })
        }
      }
      if (sparks?.length) {
        for (let k = 0; k < 4; k++) {
          const ang = next() * Math.PI * 2
          const spd = 45 + next() * 75
          this.#spawnSpriteParticle(scene, {
            frames: sparks,
            frame0: (w + k) % sparks.length,
            additive: true,
            colorHex: 0xffc668,
            x: x + ox,
            y: oy,
            z: z + oz,
            vx: Math.cos(ang) * spd,
            vy: 42 + next() * 48,
            vz: Math.sin(ang) * spd,
            gravity: 230,
            size0: 11 * Math.min(1.6, bScale * 0.7),
            size1: 3,
            alpha0: 0.95,
            rotation: next() * Math.PI * 2,
            born: t0,
            life: 0.36 + next() * 0.18,
          })
        }
      }
    }
    const finalBorn = time + (waves - 1) * (isUc ? 0.14 : 0.24)
    this.#crispVfx?.emitDetonation(x, groundY + 18, z, bScale * 1.2, 'orange', seed, finalBorn)
    if (!this.#crispVfx && shock?.length && !isUc) {
      this.#spawnSpriteParticle(scene, {
        frames: shock,
        additive: true,
        colorHex: 0xffae52,
        x,
        y: groundY + 12,
        z,
        size0: r * 0.7,
        sizeMid: r * 1.9,
        size1: r * 2.45,
        alpha0: 0.84,
        born: time + (waves - 1) * 0.24,
        life: 0.38,
      })
    }
  }

  #emitAuthenticM3BuildingDeath(scene, kind, r, x, groundY, z, seed, time, isUc, yaw, timeline) {
    const next = makeRng(seed ^ 0x6c8e9cf5, time)
    const playbackRate = 1.0
    const cosY = Math.cos(yaw)
    const sinY = Math.sin(yaw)
    const isProt = isSc2ProtossKind(kind)
    const isZerg = isSc2ZergKind(kind)

    const boostRgb = (c, additive) => {
      const peak = Math.max(c[0], c[1], c[2])
      if (peak > 0 && peak < 155 && additive) {
        const k = 230 / peak
        return new T.Color(Math.min(1, (c[0] * k) / 255), Math.min(1, (c[1] * k) / 255), Math.min(1, (c[2] * k) / 255))
      }
      return new T.Color(c[0] / 255, c[1] / 255, c[2] / 255)
    }

    for (let eIdx = 0; eIdx < timeline.emitters.length; eIdx++) {
      const em = timeline.emitters[eIdx]
      if (this.#crispVfx && !isZerg && LEGACY_BLUR_OVERLAY_TEX.has(em.tex)) continue
      const cols = em.cols ?? 1
      const rows = em.rows ?? 1
      const frames = this.getFrames(em.tex, cols, rows)
      if (!frames?.length) continue
      const isDebrisAtlas = DEBRIS_CHUNK_TEX_SET.has(em.tex)
      const isFlipbook = !isDebrisAtlas && cols * rows >= 8
      const isFireSmoke = Boolean(em.fs || FIRE_SMOKE_TEX_SET.has(em.tex))
      const c0 = boostRgb(em.c0 ?? [255, 255, 255, 240], em.add)
      const c1 = boostRgb(em.c1 ?? em.c0 ?? [255, 255, 255, 220], em.add)
      const c2 = em.add ? c1 : boostRgb(em.c2 ?? em.c1 ?? [255, 255, 255, 0], false)
      const szArr = em.sz ?? [0.35, 0.55, 0.25]
      const spdMin = em.spd?.[0] ?? 0.6
      const spdSpan = Math.max(0, (em.spd?.[1] ?? 1.6) - spdMin)
      const lifeMin = em.life?.[0] ?? 0.32
      const lifeSpan = Math.max(0, (em.life?.[1] ?? 0.68) - lifeMin)
      const grav = (em.grav ?? 0) * SC2_SCALE * 0.42
      const rawA0 = (em.c0?.[3] ?? 220) / 255
      const rawA1 = (em.c1?.[3] ?? 200) / 255
      const rawA2 = (em.c2?.[3] ?? 0) / 255
      const peakA = Math.max(rawA0, rawA1, rawA2)
      const alphaGain = em.add || isFireSmoke ? 0.96 : 0.78
      const a0 = peakA > 0.02 ? rawA0 * alphaGain : 0.0
      const a1 = peakA > 0.02 ? Math.max(rawA1, rawA0 * 0.42) * alphaGain : (em.add ? 0.88 : 0.50)
      const a2 = peakA > 0.02 ? rawA2 * 0.18 * alphaGain : 0.0

      for (let bIdx = 0; bIdx < em.bursts.length; bIdx++) {
        const [tM3, count, bPos] = em.bursts[bIdx]
        const born = time + tM3 / playbackRate
        const lx = (bPos?.[0] ?? 0) * SC2_SCALE
        const ly = Math.max(6, (bPos?.[1] ?? 0.4) * SC2_SCALE)
        const lz = (bPos?.[2] ?? 0) * SC2_SCALE
        const wx = x + cosY * lx + sinY * lz
        const wy = groundY + ly
        const wz = z - sinY * lx + cosY * lz

        for (let i = 0; i < count; i++) {
          const ang = next() * Math.PI * 2
          const elev = (next() - 0.18) * 0.95
          const spdM3 = isFlipbook ? 0.15 : (spdMin + next() * spdSpan)
          const spd = Math.min(210, Math.max(0, spdM3) * SC2_SCALE * 0.68)
          const rawLife = lifeMin + next() * lifeSpan
          const life = isDebrisAtlas
            ? Math.max(1.8, rawLife)
            : Math.max(0.26, Math.min(isFlipbook ? 1.65 : 3.4, rawLife))
          const sMul = SC2_SCALE * 2.15 * (isFlipbook ? 1.28 : isDebrisAtlas ? 0.86 : 1.0)
          const minSz = isFlipbook ? 38 : isDebrisAtlas ? 9.5 : 12
          const size0 = Math.max(minSz, Math.min(185, szArr[0] * sMul * (0.86 + next() * 0.28)))
          const sizeMid = isDebrisAtlas ? size0 : Math.max(minSz * 1.2, Math.min(215, szArr[1] * sMul))
          const size1 = isDebrisAtlas ? size0 : Math.max(6, Math.min(225, szArr[2] * sMul))

          this.#spawnSpriteParticle(scene, {
            frames,
            frame0: isFlipbook ? 0 : Math.floor(next() * frames.length),
            flipbook: isFlipbook,
            additive: Boolean(em.add),
            fireSmoke: isFireSmoke,
            c0,
            c1,
            c2,
            x: wx + (next() - 0.5) * (isFlipbook ? 8 : 14),
            y: wy + (next() - 0.5) * 6,
            z: wz + (next() - 0.5) * (isFlipbook ? 8 : 14),
            vx: Math.cos(ang) * Math.cos(elev) * spd,
            vy: isDebrisAtlas ? (46 + next() * 82) : Math.max(6, Math.sin(elev) * spd + (em.add ? 10 : 18)),
            vz: Math.sin(ang) * Math.cos(elev) * spd,
            gravity: isDebrisAtlas ? 300 : grav,
            bounceFloor: isDebrisAtlas ? groundY : undefined,
            size0,
            sizeMid,
            size1,
            a0: isDebrisAtlas ? 0.98 : a0,
            a1: isDebrisAtlas ? 0.98 : a1,
            a2: isDebrisAtlas ? 0.92 : a2,
            rotation: next() * Math.PI * 2,
            rotSpeed: isFlipbook ? 0 : isDebrisAtlas ? ((next() < 0.5 ? -1 : 1) * (6.0 + next() * 7.0)) : (next() - 0.5) * 1.8,
            born,
            life,
          })
        }
      }
    }

    // Anchor main detonation moment (`main` sound event timestamp, e.g. 0.933s on Barracks, 1.63s on CommandCenter)
    // with a crisp flipbook core + NormalBlending smoke/ichor contrast plume so additive glows read vividly on whitebox terrain.
    const mainCue = timeline.sounds?.find(s => s[1] === 'main')
    const mainM3Sec = mainCue ? mainCue[0] : 0.0
    const mainBorn = time + mainM3Sec / playbackRate
    const bScale = Math.max(1.1, Math.min(3.2, r / 26))

    if (isZerg) {
      const blood = this.getFrames('bloodsquirtrandom_r1', 2, 2) ?? this.getFrames('goosplat_3', 1, 1)
      const mist = this.getFrames('smokewetalpha', 1, 1) ?? this.getFrames('largesmoke1', 1, 1)
      if (blood?.length) {
        const cnt = Math.round(10 + bScale * 5)
        for (let i = 0; i < cnt; i++) {
          const ang = (i / cnt) * Math.PI * 2 + (next() - 0.5) * 0.4
          const spd = 38 + next() * 64
          this.#spawnSpriteParticle(scene, {
            frames: blood,
            frame0: i % blood.length,
            additive: false,
            colorHex: i % 3 === 0 ? 0x6f9624 : 0x7c1519,
            x: x + Math.cos(ang) * r * 0.24,
            y: groundY + 14 + next() * r * 0.25,
            z: z + Math.sin(ang) * r * 0.24,
            vx: Math.cos(ang) * spd,
            vy: 36 + next() * 48,
            vz: Math.sin(ang) * spd,
            gravity: 210,
            size0: 14 * Math.min(1.8, 0.8 + bScale * 0.35),
            size1: 20 * Math.min(1.8, 0.8 + bScale * 0.35),
            alpha0: 0.92,
            rotation: next() * Math.PI * 2,
            born: mainBorn + (i % 3) * 0.05,
            life: 0.48 + next() * 0.22,
          })
        }
      }
      if (mist?.length) {
        this.#spawnSpriteParticle(scene, {
          frames: mist,
          additive: false,
          colorHex: 0x5c1417,
          x,
          y: groundY + 18,
          z,
          vy: 18,
          size0: 28 * bScale,
          sizeMid: 54 * bScale,
          size1: 76 * bScale,
          alpha0: 0.65,
          rotation: next() * Math.PI * 2,
          born: mainBorn,
          life: 1.25,
        })
      }
      return
    }

    if (!isZerg) {
      this.#crispVfx?.emitDetonation(x, groundY + 20, z, bScale * 1.25, isProt ? 'blue' : 'orange', seed ^ 0x9e37, mainBorn)
    }
    const smoke = this.getFrames('largesmoke1', 1, 1) ?? this.getFrames('smokelit', 1, 1)
    const boom = isProt
      ? (this.getFrames('blueboom1', 8, 8) ?? this.getFrames('newboom1_blue', 8, 4))
      : (this.getFrames('explosiona1_orange', 8, 8) ?? this.getFrames('fireblast09anim', 8, 4))
    if (smoke?.length && !isUc) {
      for (let s = 0; s < 2; s++) {
        this.#spawnSpriteParticle(scene, {
          frames: smoke,
          additive: false,
          colorHex: isProt ? 0x24364a : (s === 0 ? 0x22262c : 0x363a40),
          x: x + (next() - 0.5) * r * 0.35,
          y: groundY + 18 + s * 8,
          z: z + (next() - 0.5) * r * 0.35,
          vx: 5 + (next() - 0.5) * 12,
          vy: 22 + s * 6,
          vz: (next() - 0.5) * 12,
          size0: 28 * bScale,
          sizeMid: 58 * bScale,
          size1: 88 * bScale,
          alpha0: isProt ? 0.52 : 0.68,
          rotation: next() * Math.PI * 2,
          rotSpeed: (s === 0 ? 1 : -1) * 0.45,
          born: mainBorn + 0.04 + s * 0.14,
          life: 1.65 + s * 0.35,
        })
      }
    }
    if (boom?.length) {
      this.#spawnSpriteParticle(scene, {
        frames: boom,
        flipbook: boom.length > 1,
        additive: false,
        fireSmoke: true,
        colorHex: 0xffffff,
        x,
        y: groundY + 18 + r * 0.22,
        z,
        vy: 10,
        size0: 34 * bScale,
        sizeMid: 72 * bScale,
        size1: 90 * bScale,
        alpha0: 0.98,
        rotation: next() * Math.PI * 2,
        born: mainBorn,
        life: 1.18,
      })
    }
  }

  /** Emit authentic SC2 BloodSquirtRandom_R1.dds 2x2 blood burst (used on biological hit & gunshot death). */
  emitBloodSquirt(scene, x, y, z, seed, time, count = 6) {
    this.ensureLoaded()
    const bloodFrames = this.getFrames('bloodsquirtrandom_r1', 2, 2)
    if (!bloodFrames?.length) return
    const next = makeRng(seed || 7, time)

    for (let i = 0; i < count; i++) {
      const ang = next() * Math.PI * 2
      const spd = 22 + next() * 46
      this.#spawnSpriteParticle(scene, {
        frames: bloodFrames,
        frame0: (i + Math.floor(next() * 4)) % bloodFrames.length,
        additive: false,
        colorHex: i % 2 === 0 ? 0xe01922 : 0x960910,
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: 18 + next() * 38,
        vz: Math.sin(ang) * spd,
        gravity: 220,
        size0: 13.5 + next() * 6.5,
        size1: 22.0 + next() * 6.5,
        alpha0: 0.96,
        rotation: next() * Math.PI * 2,
        born: time,
        life: 0.32 + next() * 0.16,
      })
    }
  }

  /** Emit authentic SC2 StimpackStartImpact.m3 (StimBoltGreen.dds) / StimpackEndImpact.m3 (StimBoltOrange.dds). */
  emitStimpackImpact(scene, x, groundY, z, isEnd, time) {
    this.ensureLoaded()
    const texKey = isEnd ? 'stimboltorange' : 'stimboltgreen'
    const boltFrames = this.getFrames(texKey, 1, 1) ?? this.getFrames('glow_yellow1', 1, 1)
    if (!boltFrames?.length) return false

    const tint = isEnd ? 0xff7b18 : 0x1ee65a
    this.#spawnSpriteParticle(scene, {
      frames: boltFrames,
      additive: false,
      colorHex: tint,
      x,
      y: groundY + 26,
      z,
      vy: isEnd ? -12 : 24,
      size0: 22,
      size1: 32,
      alpha0: 0.98,
      born: time,
      life: 0.56,
    })
    return true
  }

  /** Create GooSplat_3.dds + green corrosive vapor rig for Disintegrate (MarineDeathAcid.m3). */
  createAcidDeathRig(parentGroup, anchor) {
    this.ensureLoaded()
    const gooFrames = this.getFrames('goosplat_3', 1, 1) ?? this.getFrames('bloodsquirtrandom_r1', 2, 2)
    const smokeFrames = this.getFrames('smokewispy9green', 1, 1) ?? this.getFrames('smokelit', 1, 1)
    if (!gooFrames?.length && !smokeFrames?.length) return null

    const holder = new T.Group()
    parentGroup.add(holder)
    const blobs = []
    const mount = new T.Vector3()
    if (gooFrames?.length) {
      for (let i = 0; i < 4; i++) {
        const item = this.#acquireSprite('additive', gooFrames[i % gooFrames.length], i % 2 === 0 ? 0x7aff2b : 0x35c918)
        item.sprite.renderOrder = RENDER_ORDER.VFX_GLOW
        holder.add(item.sprite)
        blobs.push({sp: item.sprite, mat: item.mat, phase: i * 1.57})
      }
    }
    let vapor = null
    if (smokeFrames?.length) {
      const item = this.#acquireSprite('normal', smokeFrames[0], 0x5ce62e)
      item.mat.opacity = 0.45
      vapor = item.sprite
      vapor.renderOrder = RENDER_ORDER.VFX_SMOKE
      holder.add(vapor)
    }

    return {
      update: (age, totalLife) => {
        const fade = 1 - T.MathUtils.smoothstep(age, totalLife * 0.55, totalLife)
        const bodyY = T.MathUtils.lerp(15, 3.0, T.MathUtils.clamp(age / 1.4, 0, 1))
        for (let i = 0; i < blobs.length; i++) {
          const b = blobs[i]
          const cyc = (age * 1.9 + i * 0.25) % 1
          const rad = 3.5 + age * 2.2
          b.sp.position.set(
            Math.cos(b.phase + age * 2.4) * rad,
            bodyY + (1 - cyc) * 6,
            Math.sin(b.phase + age * 2.4) * rad,
          )
          if (anchor) {
            b.sp.position.y -= bodyY
            b.sp.position.add(anchor(mount, i))
          }
          const sc = (10 + cyc * 9) * (0.65 + 0.35 * fade)
          b.sp.scale.set(sc, sc * 0.9, 1)
          b.mat.opacity = Math.max(0, (1 - cyc * 0.65) * fade * 0.85)
        }
        if (vapor) {
          const vcyc = (age * 1.05) % 1
          vapor.position.set(Math.sin(age * 2.5) * 3, bodyY + 6 + vcyc * 18, 0)
          if (anchor) {
            vapor.position.y -= bodyY
            vapor.position.add(anchor(mount, 2))
          }
          const vsc = 14 + vcyc * 16
          vapor.scale.set(vsc, vsc, 1)
          vapor.material.opacity = (1 - vcyc) * fade * 0.44
        }
      },
      dispose: () => {
        holder.removeFromParent()
        for (const b of blobs) this.#releaseParticle({sprite: b.sp, mat: b.mat, mode: 'additive'})
        if (vapor) this.#releaseParticle({sprite: vapor, mat: vapor.material, mode: 'normal'})
      },
    }
  }

  /** Create high-voltage cyan electric arc rig for Electrocute deaths. */
  createElectrocuteDeathRig(parentGroup, anchor) {
    this.ensureLoaded()
    const sparkFrames = this.getFrames('sparks4', 2, 2) ?? this.getFrames('glow_yellow1', 1, 1)
    if (!sparkFrames?.length) return null

    const holder = new T.Group()
    parentGroup.add(holder)
    const arcs = []
    const mount = new T.Vector3()
    for (let i = 0; i < 4; i++) {
      const item = this.#acquireSprite('additive', sparkFrames[i % sparkFrames.length], i % 2 === 0 ? 0xd9fbff : 0x2fd8ff)
      item.sprite.renderOrder = RENDER_ORDER.VFX_GLOW
      holder.add(item.sprite)
      arcs.push({sp: item.sprite, mat: item.mat, phase: i * 1.61})
    }

    return {
      update: (age, totalLife) => {
        const active = 1 - T.MathUtils.smoothstep(age, 0.45, Math.min(1.6, totalLife * 0.6))
        const bodyY = T.MathUtils.lerp(17, 5, T.MathUtils.clamp(age / 0.95, 0, 1))
        for (let i = 0; i < arcs.length; i++) {
          const a = arcs[i]
          applySpriteFrame(a.mat, sparkFrames[(Math.floor(age * 28) + i) % sparkFrames.length])
          a.mat.rotation = (age * 19 + a.phase) % (Math.PI * 2)
          a.sp.position.set(
            Math.sin(age * 31 + a.phase) * 5,
            bodyY + Math.cos(age * 23 + a.phase) * 5,
            Math.cos(age * 27 + a.phase) * 5,
          )
          if (anchor) {
            a.sp.position.y -= bodyY
            a.sp.position.add(anchor(mount, i))
          }
          const sc = (12 + 7 * Math.sin(age * 38 + i)) * active
          a.sp.scale.set(sc, sc, 1)
          a.mat.opacity = active * 0.95
        }
      },
      dispose: () => {
        holder.removeFromParent()
        for (const a of arcs) this.#releaseParticle({sprite: a.sp, mat: a.mat, mode: 'additive'})
      },
    }
  }

  /** Create animated Flame3_R1.dds + smokeLit.dds burning attachment for MarineDeathFire.m3. */
  createFireDeathRig(parentGroup) {
    this.ensureLoaded()
    const flameFrames = this.getFrames('flame3_r1', 2, 2)
    const smokeFrames = this.getFrames('smokelit', 1, 1)
    if (!flameFrames?.length) return null

    const holder = new T.Group()
    parentGroup.add(holder)
    const flames = []
    for (let i = 0; i < 4; i++) {
      const item = this.#acquireSprite('additive', flameFrames[i % flameFrames.length], i < 2 ? 0xffc46b : 0xff5e19)
      item.sprite.renderOrder = RENDER_ORDER.VFX_FLAME
      holder.add(item.sprite)
      flames.push({sp: item.sprite, mat: item.mat, phase: i * 1.57})
    }
    let smoke = null
    if (smokeFrames?.length) {
      const item = this.#acquireSprite('normal', smokeFrames[0], 0x2a2625)
      item.mat.opacity = 0.5
      smoke = item.sprite
      smoke.renderOrder = RENDER_ORDER.VFX_SMOKE
      holder.add(smoke)
    }

    return {
      update: (age, totalLife) => {
        const fade = 1 - T.MathUtils.smoothstep(age, totalLife * 0.55, totalLife)
        const bodyY = T.MathUtils.lerp(18, 5.5, T.MathUtils.clamp(age / 1.35, 0, 1))
        for (let i = 0; i < flames.length; i++) {
          const fl = flames[i]
          const frameIdx = (Math.floor(age * 16) + i) % flameFrames.length
          applySpriteFrame(fl.mat, flameFrames[frameIdx])
          const cyc = (age * 2.6 + i * 0.25) % 1
          const wob = Math.sin(age * 14 + fl.phase) * 3.5
          fl.sp.position.set(wob, bodyY + cyc * 11, Math.cos(age * 11 + fl.phase) * 3.5)
          const sc = (14 + 7 * Math.sin(cyc * Math.PI)) * (0.7 + 0.3 * fade)
          fl.sp.scale.set(sc, sc * 1.25, 1)
          fl.mat.opacity = Math.max(0, (1 - cyc * 0.7) * fade * 0.92)
        }
        if (smoke) {
          const scyc = (age * 1.1) % 1
          smoke.position.set(Math.sin(age * 3) * 4, bodyY + 10 + scyc * 22, 0)
          const ssc = 15 + scyc * 18
          smoke.scale.set(ssc, ssc, 1)
          smoke.material.opacity = (1 - scyc) * fade * 0.48
        }
      },
      dispose: () => {
        holder.removeFromParent()
        for (const fl of flames) this.#releaseParticle({sprite: fl.sp, mat: fl.mat, mode: 'additive'})
        if (smoke) this.#releaseParticle({sprite: smoke, mat: smoke.material, mode: 'normal'})
      },
    }
  }

  draw(time, getActor = null, playAt = null, simSpeed = 1) {
    this.#lastDrawTime = time
    this.#stepMarineBursts(time, getActor, playAt, simSpeed)
    const tmpCur = _vfxTmpCur
    const tmpNxt = _vfxTmpNxt

    // 1. 3D `.m3 -> .glb` Travelling Missiles & Textured Energy Bolts
    for (let i = this.#missiles.length - 1; i >= 0; i--) {
      const m = this.#missiles[i]
      const u = (time - m.born) / m.life
      if (u < 0) {
        m.root.visible = false
        continue
      }
      if (!m.root.visible) m.root.visible = true
      if (u >= 1) {
        if (m.impact) {
          this.emitM3Group(m.scene, m.impact, m.end.x, m.end.y, m.end.z, m.seed, time, 1.15)
          const imp = m.impact
          const isBlueImp = imp.includes('emp') || imp.includes('Photon') || imp.includes('Particle') ||
            imp.includes('Tempest') || imp.includes('Adept') || imp.includes('Ion') || imp.includes('Interceptor')
          const isGreenImp = imp.includes('Acid') || imp.includes('Spore') || imp.includes('Needle') ||
            imp.includes('Glaive') || imp.includes('Parasite') || imp.includes('Locust')
          if (isGreenImp) {
            this.#crispVfx?.emitSparkSpray(m.end.x, m.end.y, m.end.z, 0, 0, 7, 'green', m.seed, time, 2.4)
          } else {
            this.#crispVfx?.emitDetonation(
              m.end.x,
              m.end.y,
              m.end.z,
              imp === 'yamato_impact' ? 1.85 : (imp === 'emp_impact' ? 1.4 : 0.92),
              isBlueImp ? 'blue' : 'orange',
              m.seed,
              time,
            )
          }
        }
        this.#releaseMissileItem(m)
        this.#missiles.splice(i, 1)
        continue
      }
      const pod = m.pod
      if (pod) {
        // ActorLayer only contains the visible snapshot. If a victim
        // leaves sight, freeze the last visible endpoint, including height.
        if (pod.target !== undefined) {
          const visible = getActor?.(pod.target)
          if (visible) {
            m.end.copy(visible.base.position)
            m.end.y += pod.height
            pod.curve.v2.copy(m.end).add(pod.offset)
            pod.curve.v2.y = Math.max(m.start.y, m.end.y) + pod.climb
          } else pod.target = undefined
        }
        pod.curve.getPoint(u, tmpCur)
        pod.dart?.eject(u, tmpCur.distanceTo(m.start))
      } else {
        if (m.targetId!=null && getActor && !visibleContact(getActor(m.targetId),m.end)) {
          // Losing vision never redirects a missile to the current order.
          m.targetId=undefined
        }
        tmpCur.lerpVectors(m.start, m.end, u)
        if (m.arc > 0) tmpCur.y += Math.sin(u * Math.PI) * m.arc
      }
      m.root.position.copy(tmpCur)
      if (m.flightLight) {
        // Leave ignition and impact to their existing instantaneous lights.
        const gain = T.MathUtils.smoothstep(u, 0, .14) * (1 - T.MathUtils.smoothstep(u, .80, 1))
        this.#offerFlight(m, tmpCur, getActor, gain)
      }

      if (m.spinY) {
        m.root.rotation.y = (time - m.born) * m.spinY
      } else {
        const u2 = Math.min(1, u + (pod ? .012 : .05))
        if (pod) pod.curve.getPoint(u2, tmpNxt)
        else {
          tmpNxt.lerpVectors(m.start, m.end, u2)
          if (m.arc > 0) tmpNxt.y += Math.sin(u2 * Math.PI) * m.arc
        }
        if (tmpNxt.distanceToSquared(tmpCur) > 0.01) m.root.lookAt(tmpNxt)
      }

      if (m.trail && time >= m.nextTrailAt) {
        m.nextTrailAt = time + 0.035
        const tFrames = this.getFrames(m.trail, 1, 1) ?? this.getFrames('smokelit', 1, 1)
        if (tFrames?.length) {
          const isGlow = m.trail.startsWith('glow_') || m.trail.startsWith('flare')
          this.#spawnSpriteParticle(m.scene, {
            frames: tFrames,
            additive: false,
            colorHex: isGlow ? (m.trail.includes('blue') ? 0x38c8ff : 0xff9424) : 0x606670,
            x: tmpCur.x,
            y: tmpCur.y,
            z: tmpCur.z,
            size0: 11,
            size1: 20,
            alpha0: isGlow ? 0.85 : 0.55,
            born: time,
            life: 0.28,
          })
        }
      }
    }

    // 2. Crossed Textured CASC Beams & Directional Muzzle Cones
    for (let i = this.#beams.length - 1; i >= 0; i--) {
      const b = this.#beams[i]
      const u = (time - b.born) / b.life
      if (u < 0) {
        b.group.visible = false
        continue
      }
      if (!b.group.visible) b.group.visible = true
      if (u >= 1) {
        this.#releaseBeam(b)
        this.#beams.splice(i, 1)
        continue
      }
      const pulse = 1 - u * u
      if(b.targetId!=null && getActor){
        if(visibleContact(getActor(b.targetId),tmpNxt)){
          if (b.sourceSocket && getActor(b.sourceOwner?.e?.id)===b.sourceOwner) {
            b.sourceSocket.getWorldPosition(b.origin)
          }
          tmpCur.subVectors(tmpNxt,b.origin)
          b.len=Math.max(.01,tmpCur.length())
          b.group.position.copy(b.origin).lerp(tmpNxt,.5)
          b.group.quaternion.setFromUnitVectors(AXIS_Z,tmpCur.normalize())
        }else b.targetId=undefined
      }
      if (b.flightLight) this.#offerFlight(b, b.group.position, getActor, pulse)
      for (const mt of b.mats ?? []) mt.opacity = pulse * 0.96
      const w = b.width * (b.isCone ? (1.05 - 0.35 * u) : (0.82 + 0.32 * Math.sin(u * Math.PI)))
      if (b.outerMesh) b.outerMesh.scale.set(b.isCone ? w : w * 1.25, b.isCone ? w : w * 1.25, b.len)
      if (b.coreMesh) b.coreMesh.scale.set(w * 0.62, w * 0.62, b.isCone ? b.len * 0.85 : b.len)
      if (b.razorMesh) b.razorMesh.scale.set(Math.max(1.0, w * 0.16), Math.max(1.0, w * 0.16), b.len * 0.98)
    }

    // 3. Crossed Axial Supersonic Rifle Tracers
    for (let i = this.#tracers.length - 1; i >= 0; i--) {
      const tr = this.#tracers[i]
      const u = (time - tr.born) / tr.life
      if (u < 0) {
        tr.mesh.visible = false
        continue
      }
      if (!tr.mesh.visible) tr.mesh.visible = true
      if (u >= 1) {
        this.#releaseTracer(tr)
        this.#tracers.splice(i, 1)
        continue
      }
      const travel = Math.min(1, u * 1.25)
      tr.mesh.position.lerpVectors(tr.start, tr.end, 0.18 + travel * 0.68)
      const op = (1 - u * u) * 0.98
      for (const mt of tr.mats ?? []) mt.opacity = op
    }

    // 4. M3 PAR_ Flipbook & Sprite Particles
    for (let i = this.#particles.length - 1; i >= 0; i--) {
      const p = this.#particles[i]
      const age = time - p.born
      if (age < 0) {
        p.sprite.visible = false
        continue
      }
      if (!p.sprite.visible) p.sprite.visible = true
      if (age >= p.life) {
        this.#releaseParticle(p)
        this.#particles.splice(i, 1)
        continue
      }
      const u = age / p.life
      if (p.flipbook && p.frames.length > 1) {
        const maxIdx = p.frames.length - 1
        const fPos = Math.max(0, Math.min(maxIdx, u * maxIdx))
        const i0 = fPos | 0
        if (p.frames.length >= 24) {
          // Keep ignition & flame tearing (u < 0.34) 100% unblended razor-sharp; smoothly crossfade late smoke drift
          const i1 = i0 < maxIdx ? i0 + 1 : maxIdx
          const smokeBlend = u < 0.34 ? 0 : (fPos - i0) * 0.72
          applySpriteFrame(p.mat, p.frames[i0], p.frames[i1], smokeBlend)
        } else {
          const i1 = i0 < maxIdx ? i0 + 1 : maxIdx
          applySpriteFrame(p.mat, p.frames[i0], p.frames[i1], fPos - i0)
        }
      }
      if (p.c0 && p.c1 && p.c2) {
        if (u < 0.5) p.mat.color.copy(p.c0).lerp(p.c1, u * 2)
        else p.mat.color.copy(p.c1).lerp(p.c2, (u - 0.5) * 2)
      }
      if (p.bounceFloor !== undefined) {
        const g = Math.max(180, p.gravity)
        const h0 = Math.max(2, p.y - p.bounceFloor)
        const vImp = Math.sqrt(p.vy * p.vy + 2 * g * h0)
        const tHit1 = (p.vy + vImp) / g
        const vy1 = vImp * 0.34
        const tBounce = (2 * vy1) / g
        const tHit2 = tHit1 + tBounce
        if (age < tHit1) {
          p.sprite.position.set(p.x + p.vx * age, p.y + p.vy * age - 0.5 * g * age * age, p.z + p.vz * age)
          if (p.rotSpeed) p.mat.rotation = p.rot0 + p.rotSpeed * age
        } else if (age < tHit2) {
          const dt = age - tHit1
          p.sprite.position.set(
            p.x + p.vx * tHit1 + p.vx * 0.52 * dt,
            p.bounceFloor + 2.2 + Math.max(0, vy1 * dt - 0.5 * g * dt * dt),
            p.z + p.vz * tHit1 + p.vz * 0.52 * dt,
          )
          if (p.rotSpeed) p.mat.rotation = p.rot0 + p.rotSpeed * (tHit1 + 0.45 * dt)
        } else {
          const dtB = tHit2 - tHit1
          const skid = (1 - Math.exp(-9 * (age - tHit2))) / 9
          p.sprite.position.set(
            p.x + p.vx * (tHit1 + 0.52 * dtB + 0.24 * skid),
            p.bounceFloor + 2.2,
            p.z + p.vz * (tHit1 + 0.52 * dtB + 0.24 * skid),
          )
          if (p.rotSpeed) p.mat.rotation = p.rot0 + p.rotSpeed * (tHit1 + 0.45 * dtB + 0.14 * skid)
        }
        p.sprite.scale.set(p.size0, p.size0, 1)
        p.mat.opacity = p.alpha0 * (1 - T.MathUtils.smoothstep(u, 0.78, 1.0))
        continue
      }
      if (p.rotSpeed) {
        p.mat.rotation = p.rot0 + p.rotSpeed * age
      }
      p.sprite.position.set(
        p.x + p.vx * age,
        p.y + p.vy * age - 0.5 * p.gravity * age * age,
        p.z + p.vz * age,
      )
      const sz = u < 0.5
        ? p.size0 + (p.sizeMid - p.size0) * (u * 2)
        : p.sizeMid + (p.size1 - p.sizeMid) * ((u - 0.5) * 2)
      p.sprite.scale.set(sz, sz, 1)
      if (p.hasAlphaCurve) {
        const tailFade = 1 - T.MathUtils.smoothstep(u, 0.82, 1.0)
        const curveA = u < 0.5
          ? p.a0 + (p.a1 - p.a0) * (u * 2)
          : p.a1 + (p.a2 - p.a1) * ((u - 0.5) * 2)
        p.mat.opacity = curveA * tailFade
      } else {
        p.mat.opacity = p.alpha0 * (1 - u * u)
      }
    }

    // 5. Ejecting Rifle Shell Casings
    for (let i = this.#casings.length - 1; i >= 0; i--) {
      const c = this.#casings[i]
      const age = time - c.born
      if (age < 0) {
        c.mesh.visible = false
        continue
      }
      if (!c.mesh.visible) c.mesh.visible = true
      if (age >= c.life) {
        this.#releaseCasing(c.mesh)
        this.#casings.splice(i, 1)
        continue
      }
      const y = c.y + c.vy * age - 0.5 * 240 * age * age
      if (y <= c.groundY + 0.5) {
        c.mesh.position.set(c.x + c.vx * 0.28, c.groundY + 0.5, c.z + c.vz * 0.28)
        c.mesh.rotation.set(0, c.ry, Math.PI * 0.5)
      } else {
        c.mesh.position.set(c.x + c.vx * age, y, c.z + c.vz * age)
        c.mesh.rotation.set(c.rx + c.spinX * age, c.ry + c.spinY * age, age * 12)
      }
    }
  }

  #releaseMissileItem(m) {
    if (m.pooledWake) {
      m.pooledWake.mesh.removeFromParent()
      if (this.#missileWakePool.length < 48) this.#missileWakePool.push(m.pooledWake)
      else m.pooledWake.mat.dispose()
      m.pooledWake = null
    }
    if (m.pooledBolt) {
      m.pooledBolt.root.removeFromParent()
      if (this.#missileBoltPool.length < 64) {
        this.#missileBoltPool.push(m.pooledBolt)
      } else {
        m.pooledBolt.outerMat.dispose()
        m.pooledBolt.coreMat.dispose()
      }
      m.pooledBolt = null
      return
    }
    releaseMissile(m, this.#missileGlbPools)
  }

  reset() {
    this.#abilityArt.reset()
    this.#batches.reset()
    this.#litShots = new WeakSet()
    for (const m of this.#missiles) this.#releaseMissileItem(m)
    this.#missiles.length = 0
    for (const b of this.#beams) this.#releaseBeam(b)
    this.#beams.length = 0
    for (const tr of this.#tracers) this.#releaseTracer(tr)
    this.#tracers.length = 0
    for (const p of this.#particles) {
      this.#releaseParticle(p)
    }
    this.#particles.length = 0
    for (const c of this.#casings) {
      this.#releaseCasing(c.mesh)
    }
    this.#casings.length = 0
    this.#marineBursts.length = 0
  }

  dispose() {
    this.#disposed = true
    this.#batches.dispose()
    this.reset()
    this.#abilityArt.dispose()
    for (const pool of Object.values(this.#spritePools)) {
      for (const item of pool) item.mat.dispose()
      pool.length = 0
    }
    for (const b of this.#beamPool) for (const mt of b.mats ?? []) mt.dispose()
    this.#beamPool.length = 0
    for (const c of this.#conePool) for (const mt of c.mats ?? []) mt.dispose()
    this.#conePool.length = 0
    for (const tr of this.#tracerPool) for (const mt of tr.mats ?? []) mt.dispose()
    this.#tracerPool.length = 0
    for (const w of this.#missileWakePool) w.mat.dispose()
    this.#missileWakePool.length = 0
    for (const b of this.#missileBoltPool) { b.outerMat.dispose(); b.coreMat.dispose() }
    this.#missileBoltPool.length = 0
    this.#casingPool.length = 0
    for (const pool of this.#missileGlbPools.values()) {
      for (const model of pool) disposeMissileModel(model)
    }
    this.#missileGlbPools.clear()
    this.#gpuTexQueue.length = 0
    this.#gpuQueued.clear()
    this.#gpuUploaded.clear()
    this.#hdOverrideKeys.clear()
    this.#hdGridSpecs = {}
    this.#shadersPrewarmed = false
    for (const m of this.#pinnedBeamMats) m.dispose()
    this.#pinnedBeamMats.length = 0
    this.#casingGeo.dispose()
    this.#casingMat.dispose()
    this.#adjacencyDart?.dispose()
    this.#adjacencyDart = undefined
    this.#axialCenterGeo.dispose()
    this.#axialForwardGeo.dispose()
    for (const tex of Object.values(this.#textures)) {
      if (!tex) continue
      if (!tex.userData?.sharedBitmap) {
        const img = tex.source?.data ?? tex.image
        if (img && typeof img.close === 'function') {
          try { img.close() } catch { /* ignore */ }
        }
      }
      tex.dispose()
    }
    this.#quadrants = {}
    this.#textures = {}
    this.#loading = false
    this.#ready = false
    this.#loadPromise = null
  }
}
