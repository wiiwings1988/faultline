// PLACEHOLDER_SC2: Lazy GLTF 2.0 Three.js model factory for SC2 Terran units & structures.
// Supports dynamic RGBA team-color shader tinting, compound M3 variant/build/spell/death clips,
// independent Ref_TurretZ / Bone_Torso turret aiming, Ref_Weapon muzzle sockets, and Ref_Damage fire/smoke.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import {ANVIL} from '../../../units/anvil.ts'
import {D, isGasExtractorKind} from '../../../domain/shared.ts'
import {
  SC2_SCALE, SC2_TERRAN_STATS, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind,
} from '../../../units/sc2-terran.ts'
import {
  sc2AttackActorForWeapon, sc2DataActorForKind, sc2DataUnitForKind,
} from '../../../units/sc2-gamedata.generated.ts'
import {SC2_MODEL_PACKS, SC2_PLACEMENT_MODELS} from '../../sc2/manifest.ts'
import {parseSc2Gltf, pumpHdTextureSwaps} from '../../sc2/shared-textures.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {Remains} from '../../effects/remains.mjs'
import {Sc2VfxRuntime, isBiologicalKind} from '../../sc2/vfx-runtime.mjs'
import {
  disposeAuthenticShrapnelCache,
  extractAuthenticShrapnelSpec,
  hasCachedShrapnelSpec,
  measureDeathClipBurstSec,
  mountAuthenticDeathShrapnel,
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
import {attachBattleWeatherCoat} from '../weather-coat.mjs'

const TEAM_COLORS = [
  new T.Color().setRGB(0.015, 0.082, 0.52, T.LinearSRGBColorSpace), // Team 0 Deep Royal Cobalt (matches Marine-12-B2)
  new T.Color().setRGB(0.76, 0.036, 0.016, T.LinearSRGBColorSpace), // Team 1 Deep Crimson (matches Marine-12-B2 0xe43724)
  new T.Color(0x4fd4ff), // Team 2 Neutral
]

const TURRET_BONES = {
  siege_tank: 'Ref_TurretZ',
  siege_tank_sieged: 'Ref_TurretZ',
  cyclone: 'Ref_TurretZ',
  missile_turret: 'Ref_TurretZ',
  auto_turret: 'Ref_TurretZ',
  planetary_fortress: 'Ref_TurretZ',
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

export function sc2BuildingFacingYaw(kind) {
  const deg = SC2_BUILDING_FACING_DEG[kind] ?? 0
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
    e.kind === 'sc2_cyclone' || e.kind === 'sc2_thor' || e.kind === 'sc2_liberator_ag'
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
  terran: {value: _dummyTransparentDecal},
  protoss: {value: _dummyTransparentDecal},
}

const _sc2SharedTimeUniform = {value: 0}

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
  mat.onBeforeCompile = shader => {
    if (evioLayer) {
      shader.uniforms.uSc2EvioMap = {value: evioLayer.tex}
      shader.uniforms.uSc2EvioBright = {value: evioLayer.bright}
    }
    if (groundSeam) {
      shader.vertexShader =
        'varying float vSc2GroundY;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          'vSc2GroundY = length(modelMatrix[0].xyz) * transformed.y;\n#include <project_vertex>',
        )
    }
    let header = evioLayer
      ? 'uniform sampler2D uSc2EvioMap;\nuniform float uSc2EvioBright;\n'
      : ''
    if (groundSeam) header += 'varying float vSc2GroundY;\n'
    const evioLogic = evioLayer
      ? `vec3 sc2ReflV = reflect(-normalize(vViewPosition), normal);
         vec2 sc2EvioUv = clamp(sc2ReflV.xy * vec2(0.5, -0.5) + vec2(0.5), vec2(0.02), vec2(0.98));
         vec3 sc2EvioCol = texture2D(uSc2EvioMap, sc2EvioUv).rgb;
         float sc2EvioMask = 1.0;
         #ifdef USE_SPECULAR_COLORMAP
           sc2EvioMask = texture2D(specularColorMap, vSpecularColorMapUv).a;
         #endif
         totalEmissiveRadiance += sc2EvioCol * (sc2EvioMask * uSc2EvioBright * 0.85);`
      : ''
    let frag = header + shader.fragmentShader
    if (groundSeam) {
      frag = frag.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Keep translucent crystal facets pure sapphire-cobalt near the ground root (no muddy grey-black soot stain)
        float sc2MinSeam = smoothstep(-0.20, 1.35, vSc2GroundY);
        diffuseColor.rgb *= mix(vec3(0.44, 0.58, 0.80), vec3(1.0), sc2MinSeam);`,
      )
    }
    const emisSeam = groundSeam ? ' * mix(0.62, 1.0, smoothstep(-0.20, 1.35, vSc2GroundY))' : ''
    shader.fragmentShader = frag.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      ${evioLogic}
      float sc2CrysFres = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.5);
      totalEmissiveRadiance += vec3(0.18, 0.76, 1.0) * (sc2CrysFres * ${rimStrength.toFixed(3)});
      totalEmissiveRadiance = totalEmissiveRadiance${emisSeam};`,
    )
  }
  mat.customProgramCacheKey = () => `sc2-crystal-v5-${cacheTag}-${evioLayer ? 'ev' : 'noev'}`
}

function compileResourceMaterial(sourceMat, kind) {
  const mat = sourceMat.clone()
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
    mat.onBeforeCompile = shader => {
      shader.vertexShader =
        'varying float vSc2GeyserY;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          'vSc2GeyserY = length(modelMatrix[0].xyz) * transformed.y;\n#include <project_vertex>',
        )
      shader.fragmentShader =
        'varying float vSc2GeyserY;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float sc2GeyserSeam = smoothstep(-0.3, 4.5, vSc2GeyserY);
          diffuseColor.rgb *= mix(0.18, 1.0, sc2GeyserSeam);`,
        )
    }
    mat.customProgramCacheKey = () => 'sc2-geyser-seam-v1'
    return attachBattleWeatherCoat(mat, {structure: true, snowWeight: 0.52, wetWeight: 0.9, groundDust: 0.25})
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

function buildDissolveUvSnippets(spec) {
  const tx = (spec.uvTiling?.[0] ?? 1).toFixed(4)
  const ty = (spec.uvTiling?.[1] ?? 1).toFixed(4)
  const ox = (spec.uvOffset?.[0] ?? 0).toFixed(4)
  const oy = (spec.uvOffset?.[1] ?? 0).toFixed(4)
  const rz = spec.uvRotZ ?? 0
  const cosR = Math.cos(rz).toFixed(5)
  const sinR = Math.sin(rz).toFixed(5)
  const srcAttr = spec.uvSource === 1 ? 'sc2BaseUv1' : 'uv'
  const decl = spec.uvSource === 1
    ? 'varying vec2 vSc2DissolveUv;\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\n'
    : 'varying vec2 vSc2DissolveUv;\n'
  const calc = spec.uvSource === 1
    ? `vec2 sc2BaseUv1 = uv1;\nvec2 sc2CenteredUv = (${srcAttr} - vec2(0.5)) * vec2(${tx}, ${ty});\nvSc2DissolveUv = vec2(sc2CenteredUv.x * ${cosR} - sc2CenteredUv.y * ${sinR}, sc2CenteredUv.x * ${sinR} + sc2CenteredUv.y * ${cosR}) + vec2(0.5) + vec2(${ox}, ${oy});`
    : `vec2 sc2CenteredUv = (uv - vec2(0.5)) * vec2(${tx}, ${ty});\nvSc2DissolveUv = vec2(sc2CenteredUv.x * ${cosR} - sc2CenteredUv.y * ${sinR}, sc2CenteredUv.x * ${sinR} + sc2CenteredUv.y * ${cosR}) + vec2(0.5) + vec2(${ox}, ${oy});`
  return {decl, calc, key: `${spec.uvSource}:${tx}:${ty}:${ox}:${oy}:${rz.toFixed(3)}:${spec.blend ?? 0}`}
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

function createSc2DissolveDepthMaterial(dissolveState) {
  const {spec, params, tex} = dissolveState
  const uvSnip = buildDissolveUvSnippets(spec)
  const wreckCoverage = {value: 1}
  const depth = new T.MeshDepthMaterial({depthPacking: T.RGBADepthPacking, alphaHash: true})
  depth.userData.wreckCoverage = wreckCoverage
  depth.onBeforeCompile = shader => {
    shader.uniforms.uSc2DissolveMap = {value: tex}
    shader.uniforms.uSc2DissolveParams = params
    shader.uniforms.wreckCoverage = wreckCoverage
    shader.vertexShader = uvSnip.decl + shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>\n${uvSnip.calc}`,
    )
    shader.fragmentShader =
      'uniform sampler2D uSc2DissolveMap;\nuniform vec3 uSc2DissolveParams;\nuniform float wreckCoverage;\nvarying vec2 vSc2DissolveUv;\n' +
      shader.fragmentShader
        .replace(
          'void main() {',
          `void main() {
        float sc2DMask = texture2D(uSc2DissolveMap, vSc2DissolveUv).r;
        float sc2DA = sc2DMask * uSc2DissolveParams.y + uSc2DissolveParams.x;
        if (sc2DA < uSc2DissolveParams.z) discard;`,
        )
        .replace(
          '#include <alphahash_fragment>',
          'diffuseColor.a *= wreckCoverage;\n#include <alphahash_fragment>',
        )
  }
  depth.customProgramCacheKey = () => `sc2-dissolve-depth-v2-${uvSnip.key}`
  return depth
}

const SC2_MICRO_NOISE_GLSL = `
float sc2Hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float sc2Noise21(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(sc2Hash21(i), sc2Hash21(i + vec2(1.0, 0.0)), f.x),
    mix(sc2Hash21(i + vec2(0.0, 1.0)), sc2Hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float sc2Fbm21(vec2 p) {
  return 0.56 * sc2Noise21(p) + 0.30 * sc2Noise21(p * 2.37) + 0.14 * sc2Noise21(p * 5.71);
}
`

const SC2_ZERG_FLESH_GLSL = `
float zergTissueField(vec3 p, float t) {
  vec2 uvA = vec2(p.x * 1.15 + 0.58 * p.y, p.z * 1.15 - 0.47 * p.y);
  vec2 uvB = vec2(p.z * 0.92 - 0.61 * p.y, p.x * 0.92 + 0.53 * p.y);
  float w1 = sc2Noise21(uvA + vec2(0.0, t * 0.045));
  float w2 = sc2Noise21(uvB * 2.15 + vec2(w1 * 1.55, -w1 * 1.25));
  float ridge = 1.0 - abs(w2 * 2.0 - 1.0);
  float cell = sc2Noise21(uvA * 3.75 + vec2(w2 * 1.05, w1 * 0.95));
  return clamp(0.56 * ridge * ridge + 0.44 * cell, 0.0, 1.0);
}
`

function upgradeZergToPhysicalMaterial(mat) {
  if (!mat || 'clearcoat' in mat || !mat.isMeshStandardMaterial) return mat
  const phys = new T.MeshPhysicalMaterial({
    name: mat.name,
    color: mat.color ? mat.color.clone() : new T.Color(0xffffff),
    map: mat.map ?? null,
    normalMap: mat.normalMap ?? null,
    normalScale: mat.normalScale ? mat.normalScale.clone() : new T.Vector2(1, 1),
    roughness: mat.roughness,
    roughnessMap: mat.roughnessMap ?? null,
    metalness: mat.metalness,
    metalnessMap: mat.metalnessMap ?? null,
    aoMap: mat.aoMap ?? null,
    aoMapIntensity: mat.aoMapIntensity,
    emissive: mat.emissive ? mat.emissive.clone() : new T.Color(0x000000),
    emissiveMap: mat.emissiveMap ?? null,
    emissiveIntensity: mat.emissiveIntensity,
    alphaMap: mat.alphaMap ?? null,
    alphaTest: mat.alphaTest,
    transparent: mat.transparent,
    opacity: mat.opacity,
    depthWrite: mat.depthWrite,
    depthTest: mat.depthTest,
    side: mat.side,
    vertexColors: mat.vertexColors,
    flatShading: mat.flatShading,
    envMapIntensity: mat.envMapIntensity,
  })
  phys.userData = {...mat.userData}
  mat.dispose()
  return phys
}

function compileAdditiveMaterial(sourceMat, team = 0, kind = '') {
  if (kind === 'sc2_probe') {
    return new T.MeshBasicMaterial({
      map: sourceMat.emissiveMap ?? sourceMat.map ?? null,
      color: 0x38b8ff,
      transparent: true,
      opacity: 0.92,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: T.DoubleSide,
    })
  }
  const baseMap = sourceMat.map ?? null
  const emisMap = sourceMat.emissiveMap ?? null
  const isTeamEmissive = Boolean(sourceMat.userData?.sc2TeamEmissive)
  const tint = TEAM_COLORS[team] ?? TEAM_COLORS[0]
  const nm = (sourceMat.name || '').toLowerCase()
  const mapName = (baseMap?.name || emisMap?.name || '').toLowerCase()
  // High-pass hex grids (e.g. Stargate tronhex1_blue min alpha 0.53) so background quads never wash out bright floors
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

  const mat = new T.MeshBasicMaterial({
    map: chosenMap,
    color: baseCol,
    transparent: true,
    opacity: sourceMat.opacity ?? 1,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide,
  })

  if (hasDualMaps || isHexPortal) {
    mat.onBeforeCompile = shader => {
      let header = ''
      let body = '#include <map_fragment>\n'
      if (hasDualMaps) {
        shader.uniforms.uSc2AddEmisMap = {value: emisMap}
        shader.uniforms.uSc2AddEmisCol = {value: emisCol}
        header += 'uniform sampler2D uSc2AddEmisMap;\nuniform vec3 uSc2AddEmisCol;\n'
        body += `
          #ifdef USE_MAP
            vec4 sc2AddEmis = texture2D(uSc2AddEmisMap, vMapUv);
            diffuseColor.rgb += sc2AddEmis.rgb * uSc2AddEmisCol;
          #endif
        `
      }
      if (isHexPortal) {
        body += `
          float sc2HexPeak = max(diffuseColor.b, max(diffuseColor.g, diffuseColor.r));
          float sc2HexGate = smoothstep(0.42, 0.88, sc2HexPeak);
          diffuseColor.rgb *= vec3(0.18, 0.78, 1.0) * (0.72 * sc2HexGate);
          diffuseColor.a *= sc2HexGate;
        `
      }
      shader.fragmentShader = header + shader.fragmentShader.replace('#include <map_fragment>', body)
    }
    mat.customProgramCacheKey = () => `sc2-unlit-additive-v1-${hasDualMaps ? 'dual' : 'single'}-${isHexPortal ? 'hex' : 'std'}`
  }
  return mat
}

function compileWarpgateSingularityMaterial() {
  const mat = new T.MeshStandardMaterial({
    color: 0x05163a,
    roughness: 1,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: T.NormalBlending,
    side: T.FrontSide,
  })
  mat.onBeforeCompile = shader => {
    shader.uniforms.uSc2WgTime = _sc2SharedTimeUniform
    shader.vertexShader =
      'varying vec3 vSc2WgLocal;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        'vSc2WgLocal = transformed;\n#include <project_vertex>',
      )
    shader.fragmentShader =
      'uniform float uSc2WgTime;\nvarying vec3 vSc2WgLocal;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{
          float ndv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
          float voidAlpha = pow(ndv, 1.15) * 0.94 * opacity;
          float az = atan(vSc2WgLocal.z, vSc2WgLocal.x);
          float sw1 = sin(vSc2WgLocal.y * 28.0 - uSc2WgTime * 4.2 + az * 3.0) * 0.5 + 0.5;
          float sw2 = sin(vSc2WgLocal.y * 36.0 + uSc2WgTime * 3.4 - az * 2.0) * 0.5 + 0.5;
          float plasma = pow(sw1 * sw2, 2.1);
          float rFw = max(fwidth(ndv) * 1.6, 0.045);
          float horizon = 1.0 - smoothstep(0.0, rFw * 2.2, abs(ndv - 0.38));
          float inner = 1.0 - smoothstep(0.0, rFw * 2.0, abs(ndv - 0.76));
          vec3 deepVoid = vec3(0.006, 0.030, 0.125);
          vec3 cobaltMid = vec3(0.020, 0.18, 0.62);
          vec3 electricCyan = vec3(0.14, 0.80, 1.0);
          vec3 brightCyan = vec3(0.72, 0.97, 1.0);
          vec3 wgCol = mix(cobaltMid, deepVoid, smoothstep(0.20, 0.74, ndv));
          wgCol += electricCyan * (plasma * 0.65 * smoothstep(0.14, 0.86, ndv));
          wgCol = mix(wgCol, electricCyan * 1.15, horizon * 0.82);
          wgCol = mix(wgCol, brightCyan, inner * (0.52 + 0.24 * sin(uSc2WgTime * 6.0)));
          outgoingLight = wgCol;
          diffuseColor.a = clamp(voidAlpha + horizon * 0.38 * opacity, 0.0, 0.96);
        }
        #include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'sc2-warpgate-singularity-v1'
  return mat
}

function enablePaddedCulling(node) {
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

function compileTeamMaterial(sourceMat, team, cloaked = false, kind = '') {
  if (kind === 'sc2_mineral' || kind === 'sc2_geyser' || kind === 'carry_mineral') {
    return compileResourceMaterial(sourceMat, kind)
  }
  if (
    !cloaked &&
    !sourceMat.map &&
    !sourceMat.emissiveMap &&
    !sourceMat.normalMap &&
    /^Material\s*#0$/i.test((sourceMat.name || '').trim())
  ) {
    return compileWarpgateSingularityMaterial()
  }
  const isAdditive = Boolean(sourceMat.userData?.sc2Additive)
  const hasDissolve = Boolean(sourceMat.userData?.sc2Dissolve && sourceMat.aoMap)
  if (isAdditive && !cloaked && !hasDissolve) {
    return compileAdditiveMaterial(sourceMat, team, kind)
  }
  let mat = sourceMat.clone()
  const rawEvioLayer = extractEvioSphereLayer(mat, sourceMat)
  const tint = TEAM_COLORS[team] ?? TEAM_COLORS[0]
  const isZerg = isSc2ZergKind(kind)
  const isProtoss = isSc2ProtossKind(kind)
  const isTerran = !isZerg && !isProtoss
  const isStructure = Boolean(D[kind]?.building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser')
  const isCrystal = Boolean(sourceMat.userData?.sc2Crystal)
  // Ensure every non-additive Zerg organic mesh uses MeshPhysicalMaterial so dual-lobe wet mucus clearcoat runs everywhere
  if (isZerg && !isAdditive && !isCrystal && !('clearcoat' in mat)) {
    mat = upgradeZergToPhysicalMaterial(mat)
  }
  // Restrict legacy M3 sphere-map self-emission to crystals; opaque metals reflect the stage's real HDR PMREM IBL.
  const evioLayer = isCrystal ? rawEvioLayer : null
  const isTeamEmissive = Boolean(sourceMat.userData?.sc2TeamEmissive)
  const decalKind = sourceMat.userData?.sc2Decal ?? ''
  const decalUniform = decalKind === 'terran'
    ? _sc2DecalUniforms.terran
    : (decalKind === 'protoss' ? _sc2DecalUniforms.protoss : null)
  const teamMetal = isZerg ? 0.01 : (isProtoss ? 0.26 : 0.24)

  if (isAdditive && !cloaked) {
    mat.transparent = true
    mat.blending = T.AdditiveBlending
    mat.depthWrite = false
    mat.toneMapped = false
  } else {
    // Inherit the stage's unified biome+weather HDR PMREM (`scene.environment`)
    // calibrated to match authored Firebat 07 / Marine 12 B2 (0.78) so all units share one physical light field.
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
    // Enforce physical dielectric F0 ceiling even if any fallback GLB carries legacy KHR_materials_specular factors.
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
      // M3 emisBlendType=4 (TeamColorEmissiveAdd): tint crane indicator LEDs & team-colored bioluminescent sacs by player color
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
    const params = {
      value: new T.Vector3(
        dissolveSpec.initMid ?? 0,
        dissolveSpec.initBright ?? 1,
        dissolveSpec.cutout ?? 0.015,
      ),
    }
    dissolveState = {spec: dissolveSpec, params, tex: dissolveTex}
    mat.userData.sc2DissolveState = dissolveState
    if ((dissolveSpec.blend ?? 0) >= 1) {
      mat.transparent = true
      mat.depthWrite = false
    }
  }

  const isOpaqueBody = !isAdditive && !sourceMat.transparent && !(sourceMat.alphaTest > 0) && ((dissolveSpec?.blend ?? 0) === 0)
  // Wet translucent Zerg organs (Overlord/Corruptor Sacs, Spawning Pool Surface, Baneling Nest Top Sac & Webbing, Birth Membrane)
  const isZergWetSac = isZerg && !isAdditive && !isCrystal && Boolean(sourceMat.transparent) && Boolean(mat.normalMap) && ('clearcoat' in mat)
  const useZergFleshShader = isZerg && !isCrystal && (isOpaqueBody || isZergWetSac)
  if (isOpaqueBody && !isCrystal) {
    if (mat.aoMap && !dissolveState) {
      mat.aoMapIntensity = 0.85
    }
    // Dual-lobe wet biological mucus clearcoat (per-pixel modulated in fragment shader by flesh/chitin/bone mask)
    if (isZerg && 'clearcoat' in mat) {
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
  const applyTeamTint = !isCrystal && isOpaqueBody && Boolean(mat.map)
  if (isOpaqueBody || applyTeamTint || isZergWetSac || dissolveState || isCrystal || evioLayer) {
    const uvSnip = dissolveState ? buildDissolveUvSnippets(dissolveState.spec) : null
    const isBlendDissolve = Boolean(dissolveState && (dissolveState.spec.blend ?? 0) >= 1)
    const needUv1Attr = Boolean(decalUniform && (!uvSnip || dissolveState?.spec.uvSource !== 1))

    mat.onBeforeCompile = shader => {
      if (applyTeamTint) {
        shader.uniforms.uSc2TeamColor = {value: tint}
        shader.uniforms.uSc2TeamMetal = {value: teamMetal}
      }
      if (useZergFleshShader) {
        shader.uniforms.uSc2Time = _sc2SharedTimeUniform
      }
      if (decalUniform) {
        shader.uniforms.uSc2DecalMap = decalUniform
      }
      if (evioLayer) {
        shader.uniforms.uSc2EvioMap = {value: evioLayer.tex}
        shader.uniforms.uSc2EvioBright = {value: evioLayer.bright}
      }
      if (dissolveState && uvSnip) {
        shader.uniforms.uSc2DissolveMap = {value: dissolveState.tex}
        shader.uniforms.uSc2DissolveParams = dissolveState.params
      }

      let vertHeader = 'varying vec3 vSc2LocalPos;\n'
      if (decalUniform) {
        vertHeader += 'varying vec2 vSc2DecalUv1;\n'
        if (needUv1Attr) vertHeader += '#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\n'
      }
      if (uvSnip) vertHeader += uvSnip.decl

      let vert = vertHeader + shader.vertexShader.replace(
        '#include <project_vertex>',
        'vSc2LocalPos = transformed;\n#include <project_vertex>',
      )
      if (uvSnip || decalUniform) {
        const uvExtras = [
          uvSnip ? uvSnip.calc : '',
          decalUniform ? 'vSc2DecalUv1 = uv1;' : '',
        ].filter(Boolean).join('\n')
        vert = vert.replace('#include <uv_vertex>', `#include <uv_vertex>\n${uvExtras}`)
      }
      shader.vertexShader = vert

      let fragHeader = 'varying vec3 vSc2LocalPos;\n' + SC2_MICRO_NOISE_GLSL
      if (useZergFleshShader) fragHeader += 'uniform float uSc2Time;\n' + SC2_ZERG_FLESH_GLSL
      if (applyTeamTint) fragHeader += 'uniform vec3 uSc2TeamColor;\nuniform float uSc2TeamMetal;\n'
      if (decalUniform) fragHeader += 'varying vec2 vSc2DecalUv1;\nuniform sampler2D uSc2DecalMap;\n'
      if (evioLayer) fragHeader += 'uniform sampler2D uSc2EvioMap;\nuniform float uSc2EvioBright;\n'
      if (dissolveState) fragHeader += 'uniform sampler2D uSc2DissolveMap;\nuniform vec3 uSc2DissolveParams;\nvarying vec2 vSc2DissolveUv;\n'

      let frag = fragHeader + shader.fragmentShader
      const microScale = isStructure ? '22.0' : '38.0'
      const zergTissueScale = isStructure ? '9.5' : '18.5'
      const zergPulseAmp = (isStructure || isZergWetSac) ? '0.075' : '0.045'
      const teamSat = isZerg ? '0.84' : '0.78'

      const zergBioPreamble = useZergFleshShader
        ? `float zTissue = zergTissueField(vSc2LocalPos * ${zergTissueScale}, uSc2Time);
           float zPulse = 1.0 + ${zergPulseAmp} * sin(uSc2Time * 2.5 + vSc2LocalPos.y * 4.2 + vSc2LocalPos.x * 2.1 + zTissue * 2.4);
           float zBaseLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
           float zAcidMask = smoothstep(0.018, 0.095, diffuseColor.g - max(diffuseColor.r * 1.02, diffuseColor.b * 1.10));
           float zRedDom = smoothstep(0.012, 0.075, diffuseColor.r - diffuseColor.g * 1.12);
           float zBoneLike = smoothstep(0.19, 0.36, zBaseLum) * (1.0 - zRedDom * 0.75) * (1.0 - zAcidMask);
           float zFleshWet = ${isZergWetSac ? '0.94' : 'clamp(mix(0.88, 0.10, zBoneLike), 0.08, 1.0)'};
           #ifdef USE_SPECULAR_COLORMAP
             zFleshWet = texture2D(specularColorMap, vSpecularColorMapUv).a;
           #endif`
        : ''

      if (applyTeamTint) {
        const roughTarget = isZerg
          ? 'clamp(roughnessFactor * 0.90, 0.24, 0.44)'
          : (isProtoss ? 'clamp(roughnessFactor * 0.90, 0.28, 0.44)' : 'clamp(roughnessFactor * 0.94, 0.38, 0.54)')
        const decalSnippet = decalUniform
          ? `if (vSc2DecalUv1.x > 0.015 && vSc2DecalUv1.x < 0.985 && vSc2DecalUv1.y > 0.015 && vSc2DecalUv1.y < 0.985) {
               vec4 sc2Dec = texture2D(uSc2DecalMap, vSc2DecalUv1);
               float sc2DecLum = dot(sc2Dec.rgb, vec3(0.3333));
               vec3 sc2DecTint = mix(sc2TeamDye * 1.12, vec3(0.50, 0.47, 0.41), smoothstep(0.05, 0.28, sc2DecLum));
               diffuseColor.rgb = mix(diffuseColor.rgb, sc2DecTint, sc2Dec.a * 0.68 * (1.0 - sc2Chip * 0.7));
             }`
          : ''
        const structGroundSnippet = isStructure
          ? (isZerg
            ? `float sc2TopW = smoothstep(0.02, 1.10, vSc2LocalPos.y);
               float sc2SoilW = (1.0 - smoothstep(0.02, 0.48, vSc2LocalPos.y)) * (0.32 + 0.44 * (1.0 - zTissue));
               // Zerg structures root into wet arterial Creep flesh rather than dry brown dirt
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.052, 0.014, 0.036), sc2SoilW * 0.48);
               diffuseColor.rgb *= mix(0.76, 1.0, sc2TopW);`
            : `float sc2TopW = smoothstep(0.02, 1.10, vSc2LocalPos.y);
               float sc2SoilW = (1.0 - smoothstep(0.02, 0.44, vSc2LocalPos.y)) * (0.30 + 0.44 * (1.0 - sc2Grain));
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.042, 0.031, 0.024), sc2SoilW * 0.40);
               diffuseColor.rgb *= mix(0.74, 1.0, sc2TopW);`)
          : ''
        const microModSnippet = useZergFleshShader
          ? `float zPaintMask = sc2PaintCover;
             float zFleshMask = smoothstep(0.24, 0.88, zFleshWet) * (1.0 - zPaintMask * 0.68);
             // Organic vascular sinew/capillary micro-mottling on exposed living flesh (restrained bruised tone, never neon red)
             vec3 zVeinMod = mix(vec3(0.88, 0.80, 0.84), vec3(1.07, 1.03, 1.04), zTissue);
             diffuseColor.rgb *= mix(vec3(0.965 + 0.07 * sc2Grain), zVeinMod, zFleshMask * (1.0 - zAcidMask) * 0.52);`
          : `diffuseColor.rgb *= 0.965 + 0.07 * sc2Grain;`
        frag = frag
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            vec2 sc2MicroUv = vec2(vSc2LocalPos.x + 0.51 * vSc2LocalPos.y, vSc2LocalPos.z - 0.413 * vSc2LocalPos.y) * ${microScale};
            float sc2Grain = sc2Fbm21(sc2MicroUv);
            float sc2Wear = sc2Fbm21(sc2MicroUv * 2.13 + vec2(4.7, 9.1));
            ${zergBioPreamble}
            float sc2RawMask = clamp(1.0 - diffuseColor.a, 0.0, 1.0);
            float sc2PaintCover = smoothstep(0.06, 0.19, sc2RawMask);
            float sc2RawLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            float sc2PanelTone = clamp(sc2RawLum * (0.68 + 0.92 * sc2RawMask), 0.0, 1.0);
            // Aligned to Marine 12 B2 / Firebat 07 military enamel & chipped bare-steel breaks
            vec3 sc2TeamDye = mix(vec3(0.052, 0.056, 0.062), uSc2TeamColor, ${teamSat});
            float sc2PaintShade = clamp(0.045 + pow(sc2PanelTone, 0.82) * 1.10, 0.045, 1.04);
            vec3 sc2TeamPaint = sc2PaintShade * sc2TeamDye;
            float sc2Chip = ${isTerran ? '1.0' : (isProtoss ? '0.32' : '0.0')} * sc2PaintCover * smoothstep(0.70, 0.87, sc2Wear) * smoothstep(0.32, 0.74, sc2PanelTone);
            diffuseColor.rgb = mix(diffuseColor.rgb, sc2TeamPaint, sc2PaintCover);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.445, 0.397, 0.323) * (0.68 + 0.48 * sc2PanelTone), sc2Chip * 0.84);
            ${microModSnippet}
            ${decalSnippet}
            ${structGroundSnippet}
            diffuseColor.a = opacity;`,
          )
          .replace(
            '#include <metalnessmap_fragment>',
            `#include <metalnessmap_fragment>
            roughnessFactor = clamp(roughnessFactor + (${useZergFleshShader ? 'zTissue' : 'sc2Grain'} - 0.5) * 0.055, 0.14, 0.94);
            roughnessFactor = mix(roughnessFactor, ${roughTarget}, sc2PaintCover);
            roughnessFactor = mix(roughnessFactor, 0.28, sc2Chip);
            metalnessFactor = mix(metalnessFactor, uSc2TeamMetal, sc2PaintCover);
            metalnessFactor = mix(metalnessFactor, 0.84, sc2Chip);`,
          )
      } else if ((isOpaqueBody || isZergWetSac) && !isCrystal) {
        const structGroundOnly = isStructure && !isZergWetSac
          ? `float sc2TopW = smoothstep(0.02, 1.10, vSc2LocalPos.y);
             diffuseColor.rgb *= mix(0.76, 1.0, sc2TopW);`
          : ''
        const zergFallbackTail = useZergFleshShader
          ? `float zPaintMask = 0.0;
             float zFleshMask = smoothstep(0.24, 0.88, zFleshWet);
             vec3 zVeinMod = mix(vec3(0.88, 0.80, 0.84), vec3(1.07, 1.03, 1.04), zTissue);
             diffuseColor.rgb *= mix(vec3(1.0), zVeinMod, zFleshMask * (1.0 - zAcidMask) * 0.48);`
          : `diffuseColor.rgb *= 0.97 + 0.06 * sc2Grain;`
        frag = frag.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 sc2MicroUv = vec2(vSc2LocalPos.x + 0.51 * vSc2LocalPos.y, vSc2LocalPos.z - 0.413 * vSc2LocalPos.y) * ${microScale};
          float sc2Grain = sc2Fbm21(sc2MicroUv);
          ${zergBioPreamble}
          ${zergFallbackTail}
          ${structGroundOnly}`,
        )
      }

      // Pixel-footprint normal anti-shimmer + Zerg organic micro-sinew/pore relief bump
      if ((isOpaqueBody || isZergWetSac) && !isCrystal) {
        const zergMicroBump = useZergFleshShader
          ? `vec3 zPosDx = dFdx(vViewPosition);
             vec3 zPosDy = dFdy(vViewPosition);
             float zHdx = dFdx(zTissue);
             float zHdy = dFdy(zTissue);
             vec3 zR1 = cross(zPosDy, normal);
             vec3 zR2 = cross(normal, zPosDx);
             float zDet = dot(zPosDx, zR1);
             float zAbsDet = abs(zDet);
             float zBumpW = zFleshWet * (1.0 - zPaintMask * 0.72) * mix(0.24, 0.02, smoothstep(0.12, 0.44, sc2Px));
             if (zAbsDet > 1e-6 && zBumpW > 0.005) {
               vec3 zGrad = (sign(zDet) * (zHdx * zR1 + zHdy * zR2)) / max(zAbsDet, 1e-5);
               float zGradLen = length(zGrad);
               zGrad *= min(1.0, 1.45 / max(zGradLen, 1e-4));
               normal = normalize(normal - zGrad * zBumpW);
             }`
          : ''
        frag = frag.replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            float sc2Px = max(abs(dFdx(vViewPosition.x)), abs(dFdy(vViewPosition.y)));
            float sc2Relief = mix(1.0, 0.34, smoothstep(0.18, 0.56, sc2Px));
            normal = normalize(mix(nonPerturbedNormal, normal, sc2Relief));
            ${zergMicroBump}
          }`,
        )
      }

      // Zerg V4 Living Flesh Optics:
      //  1) Mucus-conformant clearcoatNormal (follows muscle ribs, tendons & veins instead of flat plastic wrap)
      //  2) Per-pixel dual-lobe wet serous clearcoat (razor-sharp 0.065..0.13 liquid highlight over soft dermis; dry on bone)
      //  3) Pre-integrated hemoglobin shadow-terminator SSS + backlit forward-scatter translucency + colored fold AO
      if (useZergFleshShader) {
        frag = frag
          .replace(
            '#include <clearcoat_normal_fragment_maps>',
            `#include <clearcoat_normal_fragment_maps>
            #ifdef USE_CLEARCOAT
              clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, ${isZergWetSac ? '0.90' : '0.86'}));
            #endif`,
          )
          .replace(
            '#include <lights_physical_fragment>',
            `#include <lights_physical_fragment>
            #ifdef USE_CLEARCOAT
              {
                // Suppress wet mucus where battlefield snow frost has coated top faces
                float zFrostDamp = 1.0 - smoothstep(0.78, 0.87, roughnessFactor) * smoothstep(0.32, 0.58, diffuseColor.b) * 0.88;
                float zWetPool = clamp(zFleshWet * (0.76 + 0.34 * zTissue) + zAcidMask * 0.18, 0.0, 1.0);
                float zCoatAmt = clamp(mix(0.05, ${isZergWetSac ? '0.96' : '0.94'}, smoothstep(0.12, 0.84, zWetPool)) * zFrostDamp, 0.04, 0.96);
                float zCoatRough = mix(0.44, mix(0.165, ${isZergWetSac ? '0.062' : '0.068'}, smoothstep(0.46, 0.94, zWetPool)), smoothstep(0.14, 0.72, zFleshWet));
                zCoatRough = clamp(zCoatRough - (zTissue - 0.5) * 0.036 + geometryRoughness * 0.65, 0.06, 0.56);
                material.clearcoat = zCoatAmt;
                material.clearcoatRoughness = zCoatRough;
                // Wet serous-mucus F0 with cool lavender sky tint matching Main-Menu Zerg & Live Creep
                material.clearcoatF0 = mix(vec3(0.038), vec3(0.044, 0.040, 0.054), smoothstep(0.38, 0.88, zWetPool));
              }
            #endif`,
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
            #if NUM_DIR_LIGHTS > 0
              {
                vec3 zSunDir = directionalLights[0].direction;
                vec3 zSunCol = directionalLights[0].color;
                float zNdl = dot(geometryNormal, zSunDir);
                float zLit = clamp(zNdl, 0.0, 1.0);
                float zWrap = clamp((zNdl + 0.52) / 1.52, 0.0, 1.0);
                // Restrained warm fleshy subsurface wrap across the shadow terminator (subtle living tissue warmth, never bright red)
                float zTerm = clamp(zWrap - zLit, 0.0, 1.0) * smoothstep(-0.52, -0.02, zNdl);
                vec3 zSssCol = mix(vec3(0.46, 0.145, 0.125), vec3(0.38, 0.72, 0.08), zAcidMask);
                float zSssAmp = mix(0.14, 0.36, sqrt(clamp(zBaseLum, 0.015, 1.0))) * zFleshMask * zPulse;
                reflectedLight.directDiffuse += zSssCol * zSunCol * (zTerm * zSssAmp * ${isZergWetSac ? '0.32' : '0.24'});

                // Subtle backlit & grazing thin-membrane translucency (strictly warm amber-flesh rim, never washing domes red)
                vec3 zBackVec = normalize(zSunDir + geometryNormal * 0.42);
                float zBackFwd = pow(clamp(dot(geometryViewDir, -zBackVec), 0.0, 1.0), 3.6);
                float zRimThin = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), 2.8);
                float zTrans = (zBackFwd * 0.72 + zRimThin * clamp(zNdl * 0.5 + 0.5, 0.0, 1.0) * 0.28) * zFleshMask;
                vec3 zTransCol = mix(vec3(0.45, 0.165, 0.110), vec3(0.42, 0.80, 0.10), zAcidMask);
                reflectedLight.directDiffuse += zTransCol * zSunCol * (zTrans * ${isZergWetSac ? '0.22' : '0.13'} * zPulse);
              }
            #endif
            // Subtle bruised plum-flesh ambient bounce matching dark Live Creep beneath structures
            reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.05, 0.90, 0.97), zFleshMask * (1.0 - zAcidMask) * 0.32);`,
          )
          .replace(
            '#include <aomap_fragment>',
            `#include <aomap_fragment>
            #ifdef USE_AOMAP
              {
                // Subtle warm-venous multi-bounce darkening inside deep skin folds
                float zAoSafe = max(ambientOcclusion, 0.02);
                vec3 zColoredAo = pow(vec3(zAoSafe), vec3(0.86, 1.12, 1.02)) / zAoSafe;
                reflectedLight.indirectDiffuse *= mix(vec3(1.0), clamp(zColoredAo, 0.75, 1.22), zFleshMask * (1.0 - zAcidMask) * 0.48);
              }
            #endif`,
          )
      }

      // Restrained team paint fill + crystalline refraction (legacy opaque `sc2SilRim` blue-white self-emission removed
      // so grazing rim response comes purely from GGX Fresnel + unified HDR PMREM `BattlefieldIBL` like Firebat/Marine)
      const emisExtras = []
      if (applyTeamTint) {
        emisExtras.push('totalEmissiveRadiance += sc2TeamDye * (0.025 * sc2PaintCover * smoothstep(0.08, 0.30, sc2PanelTone));')
      }
      if (evioLayer) {
        emisExtras.push(
          `vec3 sc2ReflV = reflect(-normalize(vViewPosition), normal);
           vec2 sc2EvioUv = clamp(sc2ReflV.xy * vec2(0.5, -0.5) + vec2(0.5), vec2(0.02), vec2(0.98));
           vec3 sc2EvioCol = texture2D(uSc2EvioMap, sc2EvioUv).rgb;
           float sc2EvioMask = 1.0;
           #ifdef USE_SPECULAR_COLORMAP
             sc2EvioMask = texture2D(specularColorMap, vSpecularColorMapUv).a;
           #endif
           totalEmissiveRadiance += sc2EvioCol * (sc2EvioMask * uSc2EvioBright * 0.72);`,
        )
      }
      if (isCrystal) {
        emisExtras.push(
          `float sc2CrysFres = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.5);
           totalEmissiveRadiance += vec3(0.18, 0.76, 1.0) * (sc2CrysFres * 0.48);`,
        )
      }
      if (emisExtras.length) {
        frag = frag.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>\n${emisExtras.join('\n')}`,
        )
      }

      if (dissolveState) {
        const dissolveLogic = isBlendDissolve
          ? `float sc2DMask = texture2D(uSc2DissolveMap, vSc2DissolveUv).r;
             float sc2DA = clamp(sc2DMask * uSc2DissolveParams.y + uSc2DissolveParams.x, 0.0, 1.0);
             if (sc2DA < uSc2DissolveParams.z) discard;
             diffuseColor.a *= sc2DA;`
          : `float sc2DMask = texture2D(uSc2DissolveMap, vSc2DissolveUv).r;
             float sc2DA = sc2DMask * uSc2DissolveParams.y + uSc2DissolveParams.x;
             if (sc2DA < uSc2DissolveParams.z) discard;`
        frag = frag.replace('#include <map_fragment>', `#include <map_fragment>\n${dissolveLogic}`)
      }
      if (isAdditive) {
        frag = frag.replace(
          '#include <opaque_fragment>',
          'outgoingLight = totalEmissiveRadiance + diffuseColor.rgb * 0.45;\n#include <opaque_fragment>',
        )
      }
      shader.fragmentShader = frag
    }
    mat.customProgramCacheKey = () =>
      `sc2-team-pbr8-${isAdditive ? 'add' : 'std'}-${applyTeamTint ? 'tm' : 'nt'}-${isZerg ? 'z' : (isProtoss ? 'p' : 't')}-${isStructure ? 'st' : 'u'}-${isZergWetSac ? 'zs' : 'ns'}-${isCrystal ? 'cr' : 'nc'}-${decalKind || 'nd'}-${evioLayer ? 'ev' : 'noev'}-${uvSnip ? uvSnip.key : 'nodis'}`
  }
  if (isOpaqueBody && !cloaked && !isCrystal) {
    attachBattleWeatherCoat(mat, {
      structure: isStructure,
      snowWeight: isStructure ? (isZerg ? 0.42 : 0.72) : (isZerg ? 0.16 : 0.24),
      wetWeight: isZerg ? 0.72 : 1.0,
      groundDust: isStructure ? (isZerg ? 0.12 : 0.36) : 0.0,
    })
  }
  return mat
}

function compileHologramMaterial(origMat, kind) {
  const isZerg = isSc2ZergKind(kind)
  const isProtoss = isSc2ProtossKind(kind)
  // Authentic static SC2 Placement PBR material:
  // - Uses the *Placement.m3's own diffuse (Terran dark military holo green, Protoss blue-cyan holo, Zerg natural organic diffuse)
  // - Uses the *Placement.m3's own normalMap + scene lighting for crisp 3D architectural bevels & creases
  // - Strips UV1 scanline emissiveMap so no sideways/flowing stripes ever appear!
  const validEmissive = isProtoss ? 0x09203d : isZerg ? 0x120d0c : 0x0b1410
  const baseOpacity = isProtoss ? 0.58 : 0.56
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: origMat?.map ?? null,
    normalMap: origMat?.normalMap ?? null,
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
  return mat
}

function createSc2HologramRig(gltf, kind, packKey) {
  const holder = new T.Group()
  const cloned = SkeletonUtils.clone(gltf.scene)
  cloned.scale.setScalar(SC2_SCALE)
  const info = SC2_MODEL_PACKS[packKey]
  if (info && info.minY < -0.08) {
    cloned.position.y = Math.min(8, -info.minY * SC2_SCALE * 0.35)
  }
  holder.add(cloned)

  const ownedMaterials = []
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
    const depthMat = new T.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      side: T.FrontSide,
    })
    ownedMaterials.push(depthMat)
    node.material = depthMat
    node.renderOrder = RENDER_ORDER.HOLO_DEPTH_PREPASS
    node.castShadow = false
    node.receiveShadow = false
    node.frustumCulled = false

    const holoMat = compileHologramMaterial(origMat, kind)
    ownedMaterials.push(holoMat)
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
      for (const m of ownedMaterials) m.dispose()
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
    if (entity.gathering) {
      return {key: 'worker_active', names: ['Work', 'Stand Work', 'Stand Work 01', 'Attack', 'Stand Gather']}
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
      const pumping = !!entity.activeGas || (entity.workers ?? 0) > 0
      if (!hasGas) return {key: 'gas_depleted', names: ['Stand B', 'Stand D', 'GLstand']}
      return pumping
        ? {key: 'gas_work', names: ['Work D', 'Work D 01', 'Work B', 'Stand D']}
        : {key: 'gas_stand', names: ['Stand D', 'Stand B', 'GLstand']}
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
      if (transition?.morphedFrom === 'gateway') {
        return {key: 'wg_stand', names: ['Morph', 'Morph End', 'Stand Superior'], loopNames: ['Stand Superior', 'Morph End', 'Stand']}
      }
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
    return {key: 'walk', names: ['Walk', 'Walk A', 'Fly Walk']}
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
  if (entity.moving) return {key: 'walk', names: ['Walk', 'Walk A', 'Fly Walk']}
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
  #coverAction = null
  #lastTime = null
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
  #damageNodes = []
  #nextDamageFireAt = 0
  #dying = false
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
  #carryKey = ''
  #carryHolder = null
  #carryMixer = null
  #buildRigKey = ''
  #buildRigClipKey = ''
  #buildRigHolder = null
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
  #lastFireAt = -Infinity
  #lastTimeSeconds = 0

  constructor(modelKey, kind, team, resolvedGltf, assetPromise, factory, onReady, initialEntity = null, lowBack = false) {
    this.#lowBack = lowBack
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
      if (this.#disposed || !gltf || this.#modelRoot || (this.#dying && kind === 'sc2_marauder')) return
      this.#mount(modelKey, kind, gltf)
      onReady?.()
    }).catch(err => {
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
    const cloned = SkeletonUtils.clone(gltf.scene)
    const info = SC2_MODEL_PACKS[modelKey]
    cloned.scale.setScalar(SC2_SCALE)
    if (kind === 'sc2_mineral') {
      // Plant >68% of the crystal perimeter directly into bare soil (zero floating skirt / zero encirclement),
      // while staggered split boulders & diagonal cracked slabs interlock across the natural crystal clefts.
      this.#baseY = 0.45
      cloned.position.y = this.#baseY
    } else if (
      info && info.minY < -0.08 &&
      modelKey !== 'viking_morph' &&
      (!isSc2Kind(kind) || !SC2_TERRAN_STATS[kind].flying)
    ) {
      this.#baseY = Math.min(8, -info.minY * SC2_SCALE * 0.35)
      cloned.position.y = this.#baseY
    }

    let primaryCrystalMat = null
    const damageNodes = []
    cloned.traverse(node => {
      const nm = node.name || ''
      if (nm.startsWith('Ref_Weapon')) {
        if (modelKey === 'thor' && !/^Ref_Weapon 0[5678]$/.test(nm)) {
          // Keep Thor primary forward arm cannons (05..08); skip vertical back AA pods (01..04)
        } else if (modelKey === 'viking_assault' && nm !== 'Ref_Weapon Left' && nm !== 'Ref_Weapon Right') {
          // Keep Viking Assault forward Gatling barrels; skip folded fighter torpedo pods (01..15)
        } else {
          this.#weaponNodes.push(node)
        }
      }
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
      node.material = Array.isArray(orig)
        ? orig.map(m => compileTeamMaterial(m, this.#team, this.#cloaked, kind))
        : compileTeamMaterial(orig, this.#team, this.#cloaked, kind)
      const firstMat = Array.isArray(node.material) ? node.material[0] : node.material
      if (kind === 'sc2_mineral' && !primaryCrystalMat && firstMat) {
        primaryCrystalMat = firstMat
      }
      node.renderOrder = firstMat?.transparent ? RENDER_ORDER.MODEL_TRANSPARENT : RENDER_ORDER.OPAQUE_WORLD
      node.castShadow = !firstMat?.transparent
      node.receiveShadow = true
      enablePaddedCulling(node)
    })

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
    if (this.#version === '04A') this.#clips = infantryClips(this.#clips, this.#suitBody.skeleton)
    if (this.#clips.length) {
      this.#mixer = new T.AnimationMixer(cloned)
      if (modelKey === 'marine') {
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
    const atkActor = wId ? sc2AttackActorForWeapon(wId) : null
    if (!atkActor?.launchModelKey) return
    const launchGltf = this.#factory.getResolvedGltf(atkActor.launchModelKey)
    if (!launchGltf) {
      this.#factory.loadGltf(atkActor.launchModelKey).catch(() => {})
      return
    }

    const mClone = SkeletonUtils.clone(launchGltf.scene)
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
    return this.#mirrorPlate?.muzzles?.[this.#marauderSide] ??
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

  fire(time) {
    if (this.#anvil || this.#version === '04A') return
    if ((this.#lowBack || this.#mirrorEquipped) && this.#dying) return
    this.#weaponCursor++
    this.#lastFireAt = typeof time === 'number' ? time : this.#lastTimeSeconds
    // Pulse recoil animation back to DamagePoint frame on every actual bullet discharge
    if (this.#activeAction && this.#activeKey.startsWith('attack')) {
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

  workToolWorld() {
    if (this.#workToolNodes.length > 0) {
      const node = this.#workToolNodes[(this.#workToolCursor++) % this.#workToolNodes.length]
      node.updateWorldMatrix(true, false)
      node.getWorldPosition(tmpVec)
      return {x: tmpVec.x, y: tmpVec.y, z: tmpVec.z}
    }
    return this.muzzleWorld()
  }

  muzzleWorld() {
    if ((this.#lowBack || this.#mirrorEquipped) && this.#dying) return null
    const node = this.#weaponSocket()
    if (node) {
      node.updateWorldMatrix(true, false)
      node.getWorldPosition(tmpVec)
      return {x: tmpVec.x, y: tmpVec.y, z: tmpVec.z}
    }
    if (this.#modelRoot) {
      this.root.updateWorldMatrix(true, false)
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
      this.root.remove(this.#groundSplat)
      this.#groundSplat = null
      this.#lastGroundFit = null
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
    const cause = event?.cause ?? 'impact'
    const deathType = event?.deathType ?? (cause === 'fire' ? 'fire' : cause === 'explosive' ? 'blast' : 'normal')
    const actorData = sc2DataActorForKind(this.#kind)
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
      this.#dying = true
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
          if (this.#groundSplat) {
            this.#groundSplat.material.opacity = Math.max(0, 1 - u)
          }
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
        this.#dying = true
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
        deathRoot.position.y = this.#baseY
        this.root.add(deathRoot)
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
            pooledShrapnel.attach(this.root, event?.subject?.id ?? 1, effectiveBurst)
            shrapnelRig = pooledShrapnel
          } else {
            const shrapnelSpec = extractAuthenticShrapnelSpec(resolvedDeathKey, deathGltf, chosen, isSc2HiddenPassMaterial)
            shrapnelRig = shrapnelSpec
              ? mountAuthenticDeathShrapnel({
                  parentRoot: this.root,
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
          skin: this.root,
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
            if (act) act.time = animTime
            dMixer.update(0)
            alignArms?.(age)
            if (activeDissolves.length) syncDissolves(animTime)
            shrapnelRig?.update(age)
            this.#deathExtra?.update(age, totalLife)
            if (this.#groundSplat) {
              this.#groundSplat.visible = true
              this.#groundSplat.material.opacity = Math.max(0, 1 - age / Math.max(0.5, totalLife))
            }
          },
        }
      }
    }

    // 1b. Under-construction collapse when race UC death M3 is particle-only
    //     (Terran scaffolding buckle inside `bdeath_terran_uc_*` or Protoss warp-sphere shatter inside `bdeath_protoss_uc`)
    if (deathType === 'under_construction') {
      this.#dying = true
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
          if (this.#groundSplat) {
            this.#groundSplat.material.opacity = Math.max(0, 1 - u)
          }
        },
      }
    }

    // 2. Fallback: embedded Death clip inside the primary unit/structure GLB (e.g. SpineCrawler)
    if (!this.#mixer || !this.#clips.length) return null
    const deathClip = chooseClip(this.#clips, ['Death', 'Death Silentkill', 'Flail'])
    if (!deathClip) return null
    this.#dying = true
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
        act.time = Math.min(age, deathClip.duration)
        this.#mixer.update(0)
        if (this.#groundSplat) {
          this.#groundSplat.visible = true
          this.#groundSplat.material.opacity = Math.max(0, 1 - age / Math.max(0.5, totalLife))
        }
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
      if (Array.isArray(node.material)) node.material.forEach(m => m.dispose())
      else node.material?.dispose()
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
      if (Array.isArray(node.material)) node.material.forEach(m => m?.dispose())
      else node.material?.dispose()

      const buildMat = src => {
        const compiled = compileTeamMaterial(src, this.#team, this.#cloaked, this.#kind)
        if (mode === 'placement') {
          compiled.transparent = true
          compiled.opacity = opacity
          compiled.depthWrite = false
          if (compiled.color) compiled.color.lerp(new T.Color(0x28f0a0), 0.55)
          if (compiled.emissive) {
            compiled.emissive.setHex(0x16b878)
            compiled.emissiveIntensity = 0.55
          }
        } else if (mode === 'protoss_warp') {
          compiled.transparent = true
          compiled.opacity = opacity
          compiled.depthWrite = false
          if (compiled.color) compiled.color.lerp(new T.Color(0x52d4ff), 0.45)
          if (compiled.emissive) {
            compiled.emissive.setHex(0x28a8ff)
            compiled.emissiveIntensity = 0.75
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
    this.#carryMixer = null
    this.#carryHolder.traverse(node => {
      if (!node.isMesh) return
      if (Array.isArray(node.material)) node.material.forEach(m => m?.dispose())
      else node.material?.dispose()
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
      spec = this.#factory.getBuildingSplat(this.#kind)
      if (!spec) {
        this.#factory.loadBuildingSplats()
        return
      }
    }
    const geo = new T.PlaneGeometry(spec.w, spec.d, 10, 10).rotateX(-Math.PI / 2)
    const pos = geo.attributes.position
    const restXZ = new Float32Array(pos.count * 2)
    for (let i = 0; i < pos.count; i++) {
      restXZ[i * 2] = pos.getX(i)
      restXZ[i * 2 + 1] = pos.getZ(i)
      pos.setY(i, 0.36)
    }
    geo.userData.restXZ = restXZ
    const mat = new T.MeshBasicMaterial({
      map: spec.tex,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
    const mesh = new T.Mesh(geo, mat)
    mesh.name = 'sc2.splat.' + this.#modelKey
    mesh.renderOrder = RENDER_ORDER.GROUND_DECAL
    mesh.frustumCulled = false
    const splatAlpha = computeGroundSplatOpacity(this.#kind, entity?.build ?? 1)
    const show = !this.#dying && entity?.started !== false && !entity?.flying && !entity?.uprooted && splatAlpha > 0.004
    mesh.visible = show
    if (show) {
      mat.opacity = splatAlpha
    }
    this.root.add(mesh)
    this.#groundSplat = mesh
    if (this.#lastGroundFit) {
      const {x, baseY, z, yaw, sample} = this.#lastGroundFit
      this.fitGround(x, baseY, z, yaw, sample)
    }
  }

  fitGround(x, baseY, z, yaw, sample) {
    if (!sample) return
    this.#lastGroundFit = {x, baseY, z, yaw, sample}
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    if (this.#groundSplat) {
      const geo = this.#groundSplat.geometry
      const restXZ = geo.userData.restXZ
      if (restXZ) {
        const pos = geo.attributes.position
        for (let i = 0; i < pos.count; i++) {
          const lx = restXZ[i * 2]
          const lz = restXZ[i * 2 + 1]
          const wx = x + lx * c + lz * s
          const wz = z - lx * s + lz * c
          pos.setY(i, sample(wx, wz) - baseY + 0.36)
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
        this.#factory.loadGltf(wanted).catch(() => {})
        return
      }
      this.#disposeCarryPod()
      const pod = SkeletonUtils.clone(gltf.scene)
      pod.scale.setScalar(1.18)
      pod.traverse(node => {
        if (!node.isMesh) return
        const orig = node.material
        const tune = m => {
          if (wanted === 'carry_mineral') return compileResourceMaterial(m, 'carry_mineral')
          if (m.userData?.sc2Additive) return compileAdditiveMaterial(m, this.#team, wanted)
          const c = m.clone()
          c.envMap = null
          c.envMapIntensity = 0.82
          if (wanted === 'carry_gas_protoss' && c.emissive) {
            c.emissive.setHex(0x2eff75)
            c.emissiveIntensity = 0.85
          }
          return c
        }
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
    const info = SC2_PLACEMENT_MODELS[this.#kind]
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
      this.#protossWarpCtrl.dispose()
      this.#protossWarpCtrl = null
    }
    this.#buildRigMixer?.stopAllAction()
    this.#buildRigMixer = null
    this.#buildRigGlMixer?.stopAllAction()
    this.#buildRigGlMixer = null
    this.#buildRigAction = null
    this.#buildRigClips = []
    this.#buildRigDissolves = []
    this.#buildRigLoopClip = null
    this.#buildRigLoopRemain = 0
    if (this.#buildRigKey !== 'protoss_build') {
      this.#buildRigHolder.traverse(node => {
        if (!node.isMesh) return
        if (Array.isArray(node.material)) node.material.forEach(m => m?.dispose())
        else node.material?.dispose()
        node.customDepthMaterial?.dispose()
      })
    }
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
      const rig = SkeletonUtils.clone(gltf.scene)
      const r = D[this.#kind]?.r ?? 48
      const refR = wantedRig === 'protoss_build' ? 38 : 56
      rig.scale.setScalar(SC2_SCALE * Math.max(0.52, r / refR))
      if (wantedRig === 'protoss_build') {
        this.#protossWarpCtrl = buildProtossWarpRig(rig, gltf.animations ?? [])
        this.root.add(rig)
        this.#buildRigHolder = rig
        this.#buildRigKey = wantedRig
        this.#buildRigClips = []
        this.#buildRigMixer = null
      } else {
        const rigDissolves = []
        rig.traverse(node => {
          if (!node.isMesh) return
          const orig = node.material
          if (isSc2HiddenPassMaterial(orig)) {
            node.visible = false
            node.castShadow = false
            node.receiveShadow = false
            return
          }
          const cloneMat = m => compileTeamMaterial(m, this.#team, false, this.#kind)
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
        })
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
      this.#coverAction.setEffectiveWeight(shielded ? 0 : 1)
    }
    const nowFlying = Boolean(entity.flying)
    const nowWorking = entity.order === 'harvest' || entity.order === 'build' || entity.order === 'repair' ||
      !!entity.research || (entity.queue?.length ?? 0) > 0 ||
      (this.#modelKey === 'bunker' && (entity.cargoCount ?? 0) > 0)
    const transition = forceInstant
      ? null
      : {
          morphedFrom: this.#justMorphedFrom,
          liftOff: this.#wasFlying === false && nowFlying,
          landed: this.#wasFlying === true && !nowFlying,
          workStopped: this.#wasWorking === true && !nowWorking,
        }
    this.#wasFlying = nowFlying
    this.#wasWorking = nowWorking
    if (!forceInstant) this.#justMorphedFrom = ''

    const mirrorSide = this.#modelKey === 'marauder' && (this.#lowBack || entity.mirrorArmor) ? this.#marauderSide : null
    let wanted = selectClipCandidates(this.#modelKey, entity, transition, mirrorSide)
    // 02D applies Thor.Walk after the mixer. Sample a
    // neutral pose for the untouched joints, never the legacy running legs.
    if (this.#version === '04A') {
      // Marine legs share the wearer's stride phase. Firing, sight and
      // deployment remain independent of the walk / stand transition.
      wanted = entity.moving ? {key:'walk',names:['Walk']} : {key:'pod_stand',names:['Stand']}
    } else if (this.#anvil) {
      // Walk supplies only the wearer's leg motion. Never play the
      // ranged fire/ready clips or emit launch effects on a punch.
      wanted = entity.moving && !entity.anvilSwing
        ? {key:'walk', names:['Walk']}
        : {key:'anvil_guard', names:['Stand']}
    } else if (this.#marauderWeight && wanted.key === 'walk') {
      wanted = {key:'walk', names:['Stand'], freezeStart:true}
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
        wanted = {key: 'fidget', names: useAlt ? ['Stand 01', 'Fidget', 'Stand'] : ['Fidget', 'Stand 01', 'Stand']}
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
            this.#coverAction.setEffectiveWeight(shielded ? 0 : 1)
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
      } else if (this.#activeAction && entity.kind === 'sc2_mineral') {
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
    const rate = entity.halted
      ? 0
      : morphClipDur > 0.05
        ? (morphClipDur / wanted.morphDuration)
        : this.#activeKey === 'walk' || this.#activeKey === 'walk_gather'
          ? (this.#version === '04A' ? (entity.marauderWalkRate ?? defaultStimRate) * MISSILE_PODS.speed / RUN_SPEED
            : this.#anvil ? (entity.marauderWalkRate ?? defaultStimRate) * ANVIL.speed / ANVIL.walkClipSpeed
            : (entity.moveRate ?? defaultStimRate))
          : this.#activeKey.startsWith('attack')
            ? (entity.attackRate ?? defaultStimRate)
            : defaultStimRate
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

  update(entity, timeSeconds, _windAt, hasCombatShield = false) {
    if (this.#dying) return
    _sc2SharedTimeUniform.value = timeSeconds
    this.#lastTimeSeconds = timeSeconds
    this.#lastEntity = entity
    this.#setCloaked(!!entity.cloaked)
    if (this.#modelRoot) {
      this.#modelRoot.position.y = (entity.burrowed && this.#modelKey !== 'widow_mine') ? -12 : this.#baseY
    }

    // Authentic SC2 Ref_Damage building low-HP fire / psionic arcs / bio-smoke
    if (this.#damageNodes.length > 0 && this.#factory) {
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
            dn.updateWorldMatrix(true, false)
            dn.getWorldPosition(tmpVec)
            this.#factory.vfx.emitBuildingDamageFire(
              sceneRoot, tmpVec.x, tmpVec.y, tmpVec.z, this.#kind, entity.id * 17 + i, timeSeconds,
            )
          }
        }
      }
    }

    const dt = this.#lastTime === null ? 0.016 : Math.max(0, Math.min(0.1, timeSeconds - this.#lastTime))
    this.#lastTime = timeSeconds

    // Authentic Star2Part* chimney Vespene smoke (SmokeWispy9Green.dds / geysersteam_diffuse.dds)
    if (this.#smokeBones.length > 0 && this.#factory && (entity.build ?? 1) >= 1 && (entity.reserve ?? 2250) > 0) {
      const pumping = this.#kind === 'sc2_geyser' || !!entity.activeGas || (entity.workers ?? 0) > 0
      const interval = this.#kind === 'sc2_geyser' ? 0.26 : (pumping ? 0.20 : 0.46)
      if (timeSeconds >= this.#nextSmokeAt) {
        this.#nextSmokeAt = timeSeconds + interval
        const sceneRoot = this.root.parent?.parent
        if (sceneRoot) {
          const bone = this.#smokeBones[(this.#smokeCursor++) % this.#smokeBones.length]
          bone.updateWorldMatrix(true, false)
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

    this.#ensureGroundSplat(entity)
    if (this.#groundSplat) {
      const splatAlpha = computeGroundSplatOpacity(this.#kind, entity.build ?? 1)
      const showSplat = !this.#dying && entity.started !== false && !entity.flying && !entity.uprooted && splatAlpha > 0.004
      this.#groundSplat.visible = showSplat
      if (showSplat) {
        this.#groundSplat.material.opacity = splatAlpha
      }
    }

    this.#syncCarryPod(entity, dt, timeSeconds)
    // Pose #modelRoot atomically BEFORE #syncBuildRig toggles visibility/ghost state!
    this.#applyPrimaryClip(entity, dt, timeSeconds, hasCombatShield, false)
    this.#syncBuildRig(entity, dt, timeSeconds)
    this.#syncUnitWarpRig(entity, dt, timeSeconds)

    // Continuous Probe `Star2Part03gather01` pulsing blue plasma orb between opened front pincers during mining & warp-build
    if (
      this.#kind === 'sc2_probe' &&
      !this.#dying &&
      this.#factory &&
      (entity.gathering || entity.spell === 'Work') &&
      timeSeconds >= this.#nextProbeOrbAt
    ) {
      this.#nextProbeOrbAt = timeSeconds + 0.11
      const sceneRoot = this.root.parent?.parent
      if (sceneRoot) {
        const socket = this.#workToolNodes[0] ?? this.root
        socket.updateWorldMatrix(true, false)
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
  }

  dispose() {
    this.#disposed = true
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
    this.#glStandMixer?.stopAllAction()
    this.#glStandMixer = null
    this.#muzzleMixer?.stopAllAction()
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
    this.root.traverse(node => {
      if (!node.isMesh) return
      if (node.userData.podProfile) node.skeleton.dispose()
      if (Array.isArray(node.material)) node.material.forEach(m => m?.dispose())
      else node.material?.dispose()
    })
    this.#modelRoot = null
    this.#muzzleHolder = null
    this.#hardpointNode = null
    this.#workToolNodes.length = 0
    this.#smokeBones.length = 0
    this.#damageNodes.length = 0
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
  #lruOrder = new Map()
  #useSeq = 0
  #splatPack = null
  #splatPromise = null
  #splatTextures = new Map()
  #gpuTexQueue = []
  #gpuUploadedTex = new Set()
  #queuedTexModels = new Set()
  #deathCompileQueue = []
  #queuedDeathJobs = new Set()
  #compilingDeathJob = false
  #liveShaderQueue = []
  #fieldJobs = new Map()
  #suits = new Map()
  #queuedLiveShaders = new Set()
  #compilingLiveShader = false
  #readyDeathPool = new Map()
  #pinnedDeathRemains = new Map()
  #pinnedProtossWarp = null
  #pinnedProtossUnitWarp = null
  #deferPrewarm = false
  #deferredActorPrewarm = new Map()

  constructor(chunkLoader, surfaceHeightAt = null) {
    this.#loader = chunkLoader
    this.surfaceHeightAt = surfaceHeightAt
    this.vfx = new Sc2VfxRuntime(chunkLoader, this)
  }

  /** Return the 1.0x M3 shatter delay (seconds) for a unit's death clip so VFX & model shatter fire as one single wave. */
  getUnitDeathBurstDelay(kind, seed = 0, deathType = 'normal') {
    const actorData = sc2DataActorForKind(kind)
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
    this.#splatPromise = this.#loader.loadModule('presentation/sc2/packs/building-splats.js').then(mod => {
      this.#splatPack = mod?.SC2_BUILDING_SPLATS ?? mod?.default ?? null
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
      if (this.#splatPack) this.revision++
      return this.#splatPack
    }).catch(() => {
      this.#splatPromise = null
      return null
    })
    return this.#splatPromise
  }

  getBuildingSplat(kind) {
    const entry = this.#splatPack?.[kind]
    if (!entry) return null
    let tex = this.#splatTextures.get(entry.tex)
    if (!tex) {
      tex = this.#texLoader.load(entry.tex)
      tex.colorSpace = T.SRGBColorSpace
      tex.anisotropy = 4
      this.#splatTextures.set(entry.tex, tex)
    }
    return {tex, w: entry.w, d: entry.d}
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

  loadGltf(modelKey, lane = 'live') {
    this.#lruOrder.set(modelKey, ++this.#useSeq)
    if (this.#cache.has(modelKey)) {
      const existing = this.#cache.get(modelKey)
      if (lane !== 'idle' && !this.#resolved.has(modelKey) && !this.#livePending.has(existing)) {
        this.#livePending.add(existing)
        existing.finally(() => { this.#livePending.delete(existing) })
      }
      return existing
    }
    const info = SC2_MODEL_PACKS[modelKey]
    if (!info || !this.#loader) return Promise.resolve(null)
    const isIdle = lane === 'idle'
    const loadBytes = isIdle && this.#loader.loadLowPriorityBinary
      ? this.#loader.loadLowPriorityBinary(info.pack)
      : this.#loader.loadBinary(info.pack)
    const promise = loadBytes
      .then(bytes => parseSc2Gltf(bytes, this.#loader, () => { this.revision++ }, isIdle ? 'idle' : 'live'))
      .then(gltf => {
        if (gltf) {
          this.#resolved.set(modelKey, gltf)
          this.#enqueueGltfTextures(modelKey, gltf)
          if (!isIdle && !modelKey.includes('_death') && !this.#queuedLiveShaders.has(modelKey)) {
            this.#queuedLiveShaders.add(modelKey)
            this.#liveShaderQueue.push(modelKey)
          }
        }
        return gltf
      })
    if (!isIdle) {
      this.#livePending.add(promise)
      promise.finally(() => { this.#livePending.delete(promise) })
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
    const deathRoot = SkeletonUtils.clone(deathGltf.scene)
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
    return {deathRoot, activeDissolves, shrapnelRig}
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

  #enqueueDeathPrecompile(modelKey, team, kind, allowRefill = false) {
    const jobKey = `${modelKey}:${team}:${kind}`
    const pool = this.#readyDeathPool.get(jobKey)
    if (pool && pool.length > 0) return
    if (!allowRefill && this.#queuedDeathJobs.has(jobKey)) return
    this.#queuedDeathJobs.add(jobKey)
    this.#deathCompileQueue.push({modelKey, team, kind, jobKey})
  }

  enqueueDeathPrewarm(modelKey, team, kind) {
    this.#enqueueDeathPrecompile(modelKey, team === 1 ? 1 : 0, kind)
  }

  acquireDeathRig(modelKey, deathGltf, team, kind) {
    const jobKey = `${modelKey}:${team}:${kind}`
    const pool = this.#readyDeathPool.get(jobKey)
    if (pool && pool.length > 0) {
      const rig = pool.pop()
      // Replenish 1 pre-cloned rig in the background for subsequent deaths of this unit kind
      this.#enqueueDeathPrecompile(modelKey, team, kind, true)
      return rig
    }
    return this.#buildCompiledDeathRig(modelKey, deathGltf, team, kind)
  }

  setDeferPrewarm(defer) {
    this.#deferPrewarm = Boolean(defer)
    this.vfx.setDeferLoad?.(this.#deferPrewarm)
  }

  flushDeferredPrewarm(races = null) {
    this.setDeferPrewarm(false)
    void this.vfx.ensureLoaded()
    void this.vfx.ensureCombatFlipbooks?.(races)
    if (this.#deferredActorPrewarm.size > 0) {
      const queued = [...this.#deferredActorPrewarm.values()]
      this.#deferredActorPrewarm.clear()
      for (const item of queued) {
        this.#prewarmActorAssets(item.kind, item.team)
      }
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

  /** Amortized idle GPU texture upload + parallel KHR_parallel_shader_compile prewarming for live, VFX & death models. */
  pumpGpuPrewarm(renderer, stageScene, stageCamera, frameDtMs = 16, fieldTarget = null, aggressive = false, liveOnly = false) {
    if (!renderer) return
    // 1. Frame-budgeted Mip-0 -> HD WebP texture swap (4 HD ImageBitmap uploads/frame when <=18ms, 32 during loading screen)
    pumpHdTextureSwaps(renderer, aggressive ? 0 : frameDtMs, aggressive ? 32 : (frameDtMs <= 18 ? 4 : 1))

    this.vfx.pumpGpuPrewarm(renderer, aggressive ? 24 : (frameDtMs > 22 ? 1 : 2), fieldTarget)

    let texUploaded = 0
    const texBudget = aggressive ? 24 : (frameDtMs > 22 ? 1 : 2)
    while (texUploaded < texBudget && this.#gpuTexQueue.length > 0) {
      const tex = this.#gpuTexQueue.shift()
      if (!tex || this.#gpuUploadedTex.has(tex)) continue
      if (!tex.image) continue
      this.#gpuUploadedTex.add(tex)
      renderer.initTexture(tex)
      texUploaded++
    }

    // 2. Parallel KHR_parallel_shader_compile pre-warm for newly streamed live unit materials before they spawn.
    // Behind the loading screen (`aggressive === true`), batch up to 24 live models into ONE compileAsync pass
    // so ANGLE/Metal GPU shader disk cache resolves all programs in parallel (~10-25 ms) instead of 24 serial frames.
    if (!this.#compilingLiveShader && (aggressive || !this.#compilingDeathJob) && this.#liveShaderQueue.length > 0 && stageScene && stageCamera) {
      const maxBatch = aggressive ? 24 : 1
      const batchHolder = new T.Group()
      const tempMats = []
      const tempRacks = []
      let mountedCount = 0
      while (mountedCount < maxBatch && this.#liveShaderQueue.length > 0) {
        const modelKey = this.#liveShaderQueue.shift()
        const gltf = modelKey ? this.getResolvedGltf(modelKey) : null
        if (!gltf?.scene || !gltfHasVisibleMesh(gltf.scene)) continue
        const clone = SkeletonUtils.clone(gltf.scene)
        if (modelKey === 'protoss_build') {
          const warpCtrl = buildProtossWarpRig(clone, gltf.animations ?? [])
          if (!this.#pinnedProtossWarp) {
            this.#pinnedProtossWarp = warpCtrl
          } else {
            tempMats.push(...warpCtrl.ownedMats)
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
              : ('sc2_' + modelKey)
          clone.traverse(node => {
            if (!node.isMesh) return
            if (isSc2HiddenPassMaterial(node.material)) {
              node.visible = false
              return
            }
            const compiled = Array.isArray(node.material)
              ? node.material.map(m => compileTeamMaterial(m, 0, false, inferredKind))
              : compileTeamMaterial(node.material, 0, false, inferredKind)
            node.material = compiled
            if (Array.isArray(compiled)) tempMats.push(...compiled)
            else if (compiled) tempMats.push(compiled)
          })
          const suit = modelKey === 'marauder' && (this.suitField('04A') ?? this.suitField('02D') ?? this.suitField('03'))
          if (suit) {
            const {body,rack} = suit.mount(clone, null, 0)
            tempMats.push(body.material)
            if (rack) tempRacks.push(rack)
          }
        }
        batchHolder.add(clone)
        mountedCount++
      }
      if (mountedCount > 0) {
        this.#compilingLiveShader = true
        const doneLive = () => {
          batchHolder.clear()
          for (const rack of tempRacks) {
            rack.dispose()
            rack.rig.dispose()
          }
          for (const m of tempMats) m?.dispose()
          this.#compilingLiveShader = false
        }
        // Field shaders render into the linear composite (`fieldTarget`, workingColorSpace = srgb-linear).
        // Binding `fieldTarget` during `compileAsync` guarantees an exact WebGLProgram cache hit on Frame 0!
        const prevTarget = fieldTarget ? renderer.getRenderTarget() : null
        try {
          if (fieldTarget) renderer.setRenderTarget(fieldTarget)
          if (typeof renderer.compileAsync === 'function') {
            renderer.compileAsync(batchHolder, stageCamera, stageScene).then(doneLive, doneLive)
          } else {
            renderer.compile(batchHolder, stageCamera, stageScene)
            doneLive()
          }
        } finally {
          if (fieldTarget) renderer.setRenderTarget(prevTarget)
        }
        if (!aggressive) return
      }
    }

    // Defer death-shrapnel slicing & death Remains shader precompilation to amortized post-reveal idle frames
    if (aggressive || liveOnly) return

    if (!this.#compilingDeathJob && this.#deathCompileQueue.length > 0 && stageScene && stageCamera) {
      const head = this.#deathCompileQueue[0]
      const gltf = this.getResolvedGltf(head.modelKey)
      if (!gltf || !gltfHasVisibleMesh(gltf.scene)) {
        this.#deathCompileQueue.shift()
        return
      }
      const existingPool = this.#readyDeathPool.get(head.jobKey)
      if (existingPool && existingPool.length > 0) {
        this.#deathCompileQueue.shift()
        return
      }

      for (const tex of collectGltfTextures(gltf.scene)) {
        if (tex.image && !this.#gpuUploadedTex.has(tex)) {
          this.#gpuUploadedTex.add(tex)
          renderer.initTexture(tex)
        }
      }

      // Stage A (amortized idle frame): pre-slice & cache authentic shrapnel sub-meshes before building/compiling rig
      if (this.#kindCanBurstShrapnel(head.kind)) {
        const defaultClip = this.#pickDefaultDeathClip(gltf)
        if (!hasCachedShrapnelSpec(head.modelKey, defaultClip)) {
          extractAuthenticShrapnelSpec(head.modelKey, gltf, defaultClip, isSc2HiddenPassMaterial)
          if (!aggressive) return
        }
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
        if (list.length === 0) list.push(rig)
        return
      }

      const isStructure = Boolean(D[job.kind]?.building && job.kind !== 'sc2_mineral' && job.kind !== 'sc2_geyser')
      const compileHolder = new T.Group()
      compileHolder.add(rig.deathRoot)
      if (rig.shrapnelRig) {
        rig.shrapnelRig.setPrewarmVisible(true)
        compileHolder.add(rig.shrapnelRig.holder)
      }

      const savedMeshes = []
      compileHolder.traverse(node => {
        if (node.isMesh && node.visible) {
          savedMeshes.push({node, liveMat: node.material, dissolveDepth: node.customDepthMaterial})
        }
      })
      const tempRemains = new Remains(compileHolder, false, undefined, isStructure)
      for (const item of savedMeshes) {
        const mats = Array.isArray(item.node.material) ? [...item.node.material] : [item.node.material]
        if (item.dissolveDepth) mats.push(item.dissolveDepth)
        if (tempRemains.depth) mats.push(tempRemains.depth)
        item.node.material = mats
      }

      this.#compilingDeathJob = true
      const finalize = () => {
        // Detach tempRemains without disposing it; keep it pinned for the match so WebGLProgram refcount never drops to 0
        tempRemains.bindings.length = 0
        for (const item of savedMeshes) {
          item.node.material = item.liveMat
          item.node.customDepthMaterial = item.dissolveDepth
        }
        rig.shrapnelRig?.setPrewarmVisible(false)
        compileHolder.clear()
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
        if (list.length === 0) {
          list.push(rig)
        }
        this.#compilingDeathJob = false
      }

      const prevTarget = fieldTarget ? renderer.getRenderTarget() : null
      try {
        if (fieldTarget) renderer.setRenderTarget(fieldTarget)
        if (typeof renderer.compileAsync === 'function') {
          renderer.compileAsync(compileHolder, stageCamera, stageScene).then(finalize, finalize)
        } else {
          renderer.compile(compileHolder, stageCamera, stageScene)
          finalize()
        }
      } finally {
        if (fieldTarget) renderer.setRenderTarget(prevTarget)
      }
    }
  }

  prewarmKind(kind, team = 0, skinMode = 'sc2', rosterMode = 'sc2') {
    const modelKey = kind.startsWith('sc2_') ? kind.slice(4) : kind
    if (modelKey === 'marauder' && (skinMode === 'custom' || rosterMode === 'custom')) {
      void this.loadMarauderField(rosterMode === 'custom' ? '04A' : '02D').catch(err => console.warn('Suit preload failed, retry on spawn', err))
    }
    if (SC2_MODEL_PACKS[modelKey]) this.loadGltf(modelKey, 'live').catch(() => {})
    this.#prewarmActorAssets(kind, team)
  }

  #prewarmActorAssets(kind, team = 0, includeMorphPeers = true) {
    this.vfx.ensureLoaded()
    if (!includeMorphPeers) {
      const peerModelKey = kind.startsWith('sc2_') ? kind.slice(4) : kind
      if (SC2_MODEL_PACKS[peerModelKey]) this.loadGltf(peerModelKey, 'idle').catch(() => {})
    }
    if (isSc2WorkerKind(kind) || kind === 'sc2_mule') {
      for (const ck of ['carry_mineral', 'carry_gas_terran', 'carry_gas_protoss', 'carry_gas_zerg']) {
        if (SC2_MODEL_PACKS[ck]) this.loadGltf(ck, 'idle').catch(() => {})
      }
    }
    if (D[kind]?.building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser') {
      const bk = isSc2ZergKind(kind) ? 'zerg_build' : isSc2ProtossKind(kind) ? 'protoss_build' : 'terran_build'
      if (SC2_MODEL_PACKS[bk]) this.loadGltf(bk, 'live').catch(() => {})
      const plKey = SC2_PLACEMENT_MODELS[kind]?.modelKey
      if (plKey && SC2_MODEL_PACKS[plKey]) this.loadGltf(plKey, 'idle').catch(() => {})
    }
    const actorData = sc2DataActorForKind(kind)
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
                  dType === 'Fire' ||
                  dType === 'Disintegrate' ||
                  dType === 'Electrocute' ||
                  dType === 'UnderConstruction')
              ) {
                this.#enqueueDeathPrecompile(mk, tSlot, kind)
              }
            }).catch(() => {})
          }
        }
      }
    }
    const unitData = sc2DataUnitForKind(kind)
    if (unitData?.weapons) {
      for (const w of unitData.weapons) {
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

  hasPlacementModel(kind) {
    const plKey = SC2_PLACEMENT_MODELS[kind]?.modelKey
    return Boolean(plKey && SC2_MODEL_PACKS[plKey])
  }

  buildingFacingYaw(kind) {
    return sc2BuildingFacingYaw(kind)
  }

  createPlacementHologram(kind, onReady) {
    const info = SC2_PLACEMENT_MODELS[kind]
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
    return createSc2HologramRig(gltf, kind, info.modelKey, info.dedicated)
  }

  preloadBuildRigs(races) {
    void this.loadBuildingSplats()
    const wanted = Array.isArray(races) && races.length
      ? races.map(r => `${r}_build`)
      : ['terran_build', 'zerg_build', 'protoss_build']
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

  create(modelKey, kind, team, entityId = 0, initialEntity = null, lowBack = false) {
    if (this.#deferPrewarm) {
      this.#deferredActorPrewarm.set(`${kind}:${team}`, {kind, team})
    } else {
      this.#prewarmActorAssets(kind, team)
    }
    let resolvedKey = modelKey
    if (kind === 'sc2_mineral' && modelKey === 'mineral_field') {
      const variants = ['mineral_field', 'mineral_field_alt1', 'mineral_field_alt2', 'mineral_field_alt3', 'mineral_field_alt4']
      const pick = variants[Math.abs(entityId) % variants.length]
      if (SC2_MODEL_PACKS[pick]) resolvedKey = pick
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
      this.#resolved.delete(key)
      this.#cache.delete(key)
      this.#lruOrder.delete(key)
      this.#queuedTexModels.delete(key)
      this.#queuedLiveShaders.delete(key)
      gltf?.scene?.traverse(node => {
        if (!node.isMesh) return
        node.geometry?.dispose()
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (const m of mats) m?.dispose()
      })
      evicted++
    }
    return evicted
  }

  dispose() {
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
            const img = tex.source?.data ?? tex.image
            if (img && typeof img.close === 'function') {
              try { img.close() } catch { /* ignore */ }
            }
            tex.dispose?.()
          }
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
        rig.deathRoot?.traverse(node => {
          if (!node.isMesh) return
          const mats = Array.isArray(node.material) ? node.material : [node.material]
          for (const m of mats) m?.dispose()
          node.customDepthMaterial?.dispose()
        })
      }
    }
    this.#readyDeathPool.clear()
    for (const wr of this.#pinnedDeathRemains.values()) wr?.dispose()
    this.#pinnedDeathRemains.clear()
    this.#pinnedProtossWarp?.dispose()
    this.#pinnedProtossWarp = null
    this.#pinnedProtossUnitWarp?.dispose()
    this.#pinnedProtossUnitWarp = null
    this.#deathCompileQueue.length = 0
    this.#queuedDeathJobs.clear()
    this.#gpuTexQueue.length = 0
    this.#gpuUploadedTex.clear()
    this.#queuedTexModels.clear()
    this.#compilingDeathJob = false
    for (const tex of this.#splatTextures.values()) {
      tex.dispose()
    }
    this.#splatTextures.clear()
    this.#splatPack = null
    this.#splatPromise = null
    this.#cache.clear()
    this.#resolved.clear()
  }
}
