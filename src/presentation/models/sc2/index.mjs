// PLACEHOLDER_SC2: Lazy GLTF 2.0 Three.js model factory for SC2 Terran units & structures.
// Supports dynamic RGBA team-color shader tinting, compound M3 variant/build/spell/death clips,
// independent Ref_TurretZ / Bone_Torso turret aiming, Ref_Weapon muzzle sockets, and Ref_Damage fire/smoke.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import {D, isGasExtractorKind} from '../../../domain/shared.ts'
import {
  SC2_SCALE, SC2_TERRAN_STATS, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind,
} from '../../../units/sc2-terran.ts'
import {
  sc2AttackActorForWeapon, sc2DataActorForKind, sc2DataUnitForKind,
} from '../../../units/sc2-gamedata.generated.ts'
import {SC2_MODEL_PACKS, SC2_PLACEMENT_MODELS} from '../../sc2/manifest.ts'
import {Sc2VfxRuntime} from '../../sc2/vfx-runtime.mjs'

const TEAM_COLORS = [
  new T.Color(0x1465ff), // Team 0 Blue
  new T.Color(0xff3419), // Team 1 Red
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

export function sc2ChassisHeading(e) {
  if (e.kind === 'ore' || e.kind === 'sc2_mineral') return e.id * 1.725
  if (e.kind === 'sc2_geyser') return 0
  if (D[e.kind]?.building && e.kind !== 'turret') return 0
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

function compileResourceMaterial(sourceMat, kind) {
  const mat = sourceMat.clone()
  if (kind === 'sc2_mineral' || kind === 'carry_mineral') {
    mat.transparent = false
    mat.opacity = 1
    mat.depthWrite = true
    mat.roughness = 0.16
    mat.metalness = 0.12
    if (mat.emissive) {
      mat.emissive.setHex(0x0b3d8c)
      mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 0, 0.42)
    }
    return mat
  }
  if (kind === 'sc2_geyser') {
    if (sourceMat.transparent) {
      mat.transparent = true
      mat.depthWrite = false
      mat.blending = T.NormalBlending
      mat.side = T.DoubleSide
    }
    return mat
  }
  return mat
}

function compileTeamMaterial(sourceMat, team, cloaked = false, kind = '') {
  if (kind === 'sc2_mineral' || kind === 'sc2_geyser' || kind === 'carry_mineral') {
    return compileResourceMaterial(sourceMat, kind)
  }
  const mat = sourceMat.clone()
  const tint = TEAM_COLORS[team] ?? TEAM_COLORS[0]
  if (cloaked) {
    mat.transparent = true
    mat.opacity = 0.36
    mat.depthWrite = false
  }
  if (!sourceMat.transparent && !(sourceMat.alphaTest > 0) && mat.map) {
    mat.onBeforeCompile = shader => {
      shader.uniforms.uSc2TeamColor = {value: tint}
      shader.fragmentShader = 'uniform vec3 uSc2TeamColor;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float sc2TeamMask = clamp(1.0 - diffuseColor.a, 0.0, 1.0);
        float sc2Lum = max(dot(diffuseColor.rgb, vec3(0.3333)), 0.18);
        diffuseColor.rgb = mix(diffuseColor.rgb, sc2Lum * uSc2TeamColor * 1.38, sc2TeamMask);
        diffuseColor.a = opacity;`,
      )
    }
    mat.customProgramCacheKey = () => `sc2-team-${team}`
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
    const depthMat = new T.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      side: T.FrontSide,
    })
    ownedMaterials.push(depthMat)
    node.material = depthMat
    node.renderOrder = 14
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
    holoMesh.renderOrder = 15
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

function selectClipCandidates(modelKey, entity) {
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
    !!entity.research || (entity.queue?.length ?? 0) > 0

  switch (modelKey) {
    case 'orbital_command':
      if (entity.flying) return entity.moving
        ? {key: 'oc_fly_walk', names: ['Fly Walk A', 'Fly Stand A', 'Fly Walk']}
        : {key: 'oc_fly_stand', names: ['Fly Stand A', 'Stand A']}
      return working
        ? {key: 'oc_work', names: ['Stand Work A', 'Stand A']}
        : {key: 'oc_stand', names: ['Stand A', 'Stand']}
    case 'planetary_fortress':
      if (entity.firing) return {key: 'pf_atk', names: ['Attack', 'Stand B']}
      return working
        ? {key: 'pf_work', names: ['Stand Work B', 'Stand B']}
        : {key: 'pf_stand', names: ['Stand B', 'Stand']}
    case 'command_center':
      if (entity.flying) return entity.moving
        ? {key: 'cc_fly_walk', names: ['Fly Walk', 'Fly Stand']}
        : {key: 'cc_fly_stand', names: ['Fly Stand', 'Stand']}
      return working
        ? {key: 'cc_work', names: ['Stand Work', 'Stand']}
        : {key: 'cc_stand', names: ['Stand']}
    case 'tech_lab':
    case 'reactor':
      return working
        ? {key: 'addon_work', names: ['Stand Attached Work', 'Stand Attached']}
        : {key: 'addon_stand', names: ['Stand Attached', 'Stand Attached Start']}
    case 'supply_depot_lowered':
      return {key: 'depot_low', names: ['Stand Burrow', 'Burrow', 'Stand']}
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
      return entity.firing
        ? {key: 'crawler_atk', names: ['Attack', 'Attack Burrow 01', 'Stand Burrow']}
        : {key: 'crawler_stand', names: ['Stand Burrow', 'Stand']}
    case 'egg':
      return {key: 'egg_work', names: ['Stand Work', 'Stand']}
    // Protoss compound morphs & power state
    case 'gateway':
      if (entity.powered === false) return {key: 'gw_unpow', names: ['Stand Unpowered', 'Stand']}
      return working
        ? {key: 'gw_work', names: ['Stand Work', 'Stand']}
        : {key: 'gw_stand', names: ['Stand']}
    case 'warpgate':
      if (entity.powered === false) return {key: 'wg_unpow', names: ['Stand Unpowered', 'Stand Superior']}
      return working
        ? {key: 'wg_work', names: ['Stand Superior Work', 'Stand Superior']}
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

  if (D[entity.kind]?.building && entity.flying) {
    return entity.moving
      ? {key: 'fly_walk', names: ['Fly Walk', 'Fly Stand', 'Walk', 'Stand']}
      : {key: 'fly_stand', names: ['Fly Stand', 'Stand']}
  }
  // Stutter-step right-click Move immediately cuts Backswing into Walk (zero skating!)
  if (entity.moving && modelKey !== 'battlecruiser') {
    return {key: 'walk', names: ['Walk', 'Walk A', 'Fly Walk']}
  }
  if (entity.firing) {
    if (entity.aimAir) {
      return {key: 'attack_air', names: ['Attack Superior', 'Attack', 'Attack 01', 'Attack A']}
    }
    return {key: 'attack', names: ['Attack', 'Attack 01', 'Attack Right', 'Attack A', 'Spell']}
  }
  if (entity.moving) return {key: 'walk', names: ['Walk', 'Walk A', 'Fly Walk']}
  if (working) return {key: 'work', names: ['Stand Gather', 'Work', 'Stand Work', 'Gather', 'Stand']}
  // CActorUnit Abil.attack.ReadyStart -> holds rifle aimed at shoulder during weapon cooldown!
  if (entity.combatReady) return {key: 'stand_ready', names: ['Stand Ready', 'Stand 01', 'Stand']}
  return {key: 'stand', names: ['Stand', 'Stand 01', 'Stand Ready', 'GLstand']}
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
  contactDecal = true
  #modelKey
  #kind
  #mixer = null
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
  #buildRigAction = null
  #buildRigClips = []
  #buildRigLoopClip = null
  #buildRigLoopRemain = 0
  #placementRig = null
  #placementRigKey = ''
  #workToolNodes = []
  #workToolCursor = 0
  #smokeBones = []
  #smokeCursor = 0
  #nextSmokeAt = 0

  constructor(modelKey, kind, team, resolvedGltf, assetPromise, factory, onReady, initialEntity = null) {
    this.#modelKey = modelKey
    this.#kind = kind
    this.#team = team
    this.#factory = factory
    this.#lastEntity = initialEntity
    // SC2 ActorData.xml MineralField: <UnitFlags index="ShowBlobShadow" value="0" />
    this.contactDecal = kind !== 'sc2_mineral'
    this.root.name = 'sc2.' + modelKey

    if (resolvedGltf) {
      this.#mount(modelKey, kind, resolvedGltf)
      return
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
    } else {
      const r = D[kind]?.r ?? 18
      const h = isSc2Kind(kind) && SC2_TERRAN_STATS[kind].building ? r * 0.9 : r * 1.3
      const geo = new T.CylinderGeometry(r * 0.62, r * 0.72, Math.max(10, h), 10)
      geo.translate(0, Math.max(5, h * 0.5), 0)
      const mat = new T.MeshStandardMaterial({
        color: team === 1 ? 0x8f3326 : team === 2 ? 0x3b8ea8 : 0x2b579a,
        roughness: 0.65,
        metalness: 0.25,
      })
      this.#fallback = new T.Mesh(geo, mat)
      this.#fallback.castShadow = true
      this.#fallback.receiveShadow = true
      this.root.add(this.#fallback)
    }

    assetPromise.then(gltf => {
      if (this.#disposed || !gltf || this.#modelRoot) return
      this.#mount(modelKey, kind, gltf)
      onReady?.()
    }).catch(() => {})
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
    if (info && info.minY < -0.08 && (!isSc2Kind(kind) || !SC2_TERRAN_STATS[kind].flying)) {
      this.#baseY = Math.min(8, -info.minY * SC2_SCALE * 0.35)
      cloned.position.y = this.#baseY
    }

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
      this.#sourceMaterials.set(node, orig)
      node.material = Array.isArray(orig)
        ? orig.map(m => compileTeamMaterial(m, this.#team, this.#cloaked, kind))
        : compileTeamMaterial(orig, this.#team, this.#cloaked, kind)
      node.castShadow = !node.material.transparent
      node.receiveShadow = true
      node.frustumCulled = false
    })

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
    this.#clips = gltf.animations ?? []
    if (this.#clips.length) {
      this.#mixer = new T.AnimationMixer(cloned)
      if (modelKey === 'marine') {
        const coverClip = chooseClip(this.#clips, ['Cover'])
        if (coverClip) {
          this.#coverAction = this.#mixer.clipAction(coverClip)
          this.#coverAction.play()
        }
      }
      // Immediately evaluate the entity's exact current clip (construction / ghost / variant / idle)
      // so compound M3 models & under-construction structures NEVER flash Stand on frame 0!
      const seedEntity = this.#lastEntity ?? {id: 0, kind, build: 1, started: true, hp: D[kind]?.hp, maxHp: D[kind]?.hp}
      this.#applyPrimaryClip(seedEntity, 0, 0, false, true)
    }
    const seedForRig = this.#lastEntity ?? {id: 0, kind, build: 1, started: true, hp: D[kind]?.hp, maxHp: D[kind]?.hp}
    this.#syncBuildRig(seedForRig, 0, 0)
    this.#tryMountMuzzleLaunch()
  }

  #tryMountMuzzleLaunch() {
    if (this.#muzzleHolder || !this.#weaponNodes.length || !this.#factory) return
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
      const makeAdditive = m => {
        const c = m.clone()
        c.transparent = true
        c.depthWrite = false
        c.toneMapped = false
        c.blending = T.AdditiveBlending
        c.side = T.DoubleSide
        if (c.emissiveMap && !c.map) c.map = c.emissiveMap
        return c
      }
      node.material = Array.isArray(orig) ? orig.map(makeAdditive) : makeAdditive(orig)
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

  fire() {
    this.#weaponCursor++
    // Pulse recoil animation back to DamagePoint frame on every actual bullet discharge
    if (this.#activeAction && this.#activeKey.startsWith('attack')) {
      this.#activeAction.time = 0
    }
    this.#tryMountMuzzleLaunch()
    if (this.#muzzleHolder) {
      if (this.#weaponNodes.length > 1) {
        const host = this.#weaponNodes[this.#weaponCursor % this.#weaponNodes.length]
        if (this.#muzzleHolder.parent !== host) host.add(this.#muzzleHolder)
      }
      this.#muzzleHolder.visible = true
      this.#muzzleTimer = 0.11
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
    if (this.#weaponNodes.length > 0) {
      const node = this.#weaponNodes[this.#weaponCursor % this.#weaponNodes.length]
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

  fall(event) {
    const cause = event?.cause ?? 'impact'
    const deathType = event?.deathType ?? (cause === 'fire' ? 'fire' : cause === 'explosive' ? 'blast' : 'normal')

    // 0. Non-combat lifecycle dismantle (Timeout: MULE/Auto-Turret expire; Salvage: Bunker recycle)
    //    & UnderConstruction unfinished building scaffolding collapse!
    if (deathType === 'timeout' || deathType === 'salvage' || deathType === 'under_construction') {
      this.#dying = true
      this.#disposeCarryPod()
      this.#disposePlacementRig()
      if (this.#muzzleHolder) this.#muzzleHolder.visible = false
      if (this.#mixer && deathType === 'under_construction') {
        // Freeze scaffolding at its exact unfinished Build A-D stage while collapsing into dust
        if (this.#activeAction) this.#activeAction.paused = true
        if (this.#buildRigAction) this.#buildRigAction.paused = true
      } else {
        this.#disposeBuildRig()
        this.#mixer?.stopAllAction()
      }
      const startY = this.#modelRoot ? this.#modelRoot.position.y : 0
      const r = D[this.#kind]?.r ?? 22
      const dur = deathType === 'under_construction' ? 1.15 : 0.85
      return {
        skin: this.root,
        fullSequence: true,
        keepColors: true,
        noRupture: deathType !== 'under_construction',
        duration: dur,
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
          if (this.#buildRigHolder) {
            this.#buildRigHolder.position.y = -sink
          }
        },
      }
    }

    // 1. Data-driven CActorUnit.DeathArray independent death .m3 model swap
    //    (Normal / Blast / Fire / Disintegrate / Eviscerate / Silentkill / Electrocute / Eat / Squish)
    const actorData = sc2DataActorForKind(this.#kind)
    if (actorData?.deaths && this.#factory) {
      const deathKey = DEATH_TYPE_TO_ACTOR_KEY[deathType] ?? 'Normal'
      const deathSpec = actorData.deaths[deathKey] ?? actorData.deaths.Normal
      const varKeys = deathSpec?.variationModelKeys?.length
        ? deathSpec.variationModelKeys
        : (deathSpec?.modelKey ? [deathSpec.modelKey] : [])
      const pickedModelKey = varKeys.length
        ? varKeys[(event?.subject?.id ?? 0) % varKeys.length]
        : null
      const deathGltf = (pickedModelKey && this.#factory.getResolvedGltf(pickedModelKey))
        || (deathSpec?.modelKey ? this.#factory.getResolvedGltf(deathSpec.modelKey) : null)
      if (deathGltf) {
        this.#dying = true
        this.#disposeCarryPod()
        this.#disposePlacementRig()
        this.#disposeBuildRig()
        this.#mixer?.stopAllAction()
        if (this.#muzzleHolder) this.#muzzleHolder.visible = false
        if (this.#modelRoot) this.#modelRoot.visible = false
        if (this.#fallback) this.#fallback.visible = false

        const deathRoot = SkeletonUtils.clone(deathGltf.scene)
        deathRoot.scale.setScalar(SC2_SCALE)
        deathRoot.position.y = this.#baseY
        deathRoot.traverse(node => {
          if (!node.isMesh) return
          const orig = node.material
          node.material = Array.isArray(orig)
            ? orig.map(m => compileTeamMaterial(m, this.#team, false))
            : compileTeamMaterial(orig, this.#team, false)
          node.castShadow = !node.material.transparent
          node.receiveShadow = true
          node.frustumCulled = false
        })
        this.root.add(deathRoot)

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

        let chosen = null
        if (deathType === 'silentkill') {
          chosen = chooseClip(dClips, ['Death Silentkill'])
        }
        if (!chosen) {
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

        // SC2 Faster plays M3 death sequences at 1.4x game speed
        const playbackRate = 1.4
        const maxActive = (deathType === 'fire' || deathType === 'disintegrate') ? 3.8 : 2.8
        const activeCollapseSec = Math.min(clipDur / playbackRate, maxActive)
        const totalLife = activeCollapseSec + 1.5
        if (deathType === 'fire') {
          this.#deathExtra = this.#factory.vfx.createFireDeathRig(this.root)
        } else if (deathType === 'disintegrate') {
          this.#deathExtra = this.#factory.vfx.createAcidDeathRig(this.root)
        } else if (deathType === 'electrocute') {
          this.#deathExtra = this.#factory.vfx.createElectrocuteDeathRig(this.root)
        }

        const keepColors = deathType === 'fire' || deathType === 'disintegrate' || deathType === 'electrocute'
        return {
          skin: this.root,
          fullSequence: true,
          keepColors,
          noRupture: true,
          duration: totalLife,
          failureSound: deathSpec.soundKey || (deathType === 'blast' ? 'sc2:explode' : undefined),
          scale: Math.max(8, (D[this.#kind]?.r ?? 18) * 0.55),
          impact: Math.min(0.75, (clipDur / playbackRate) * 0.35),
          origin: new T.Vector3(0, 1.15, 0),
          contact: new T.Vector3(0, 0.05, 0),
          update: age => {
            if (act) act.time = Math.min(age * playbackRate, clipDur)
            dMixer.update(0)
            this.#deathExtra?.update(age, totalLife)
          },
        }
      }
    }

    // 2. Fallback: embedded Death clip inside the primary unit GLB
    if (!this.#mixer || !this.#clips.length) return null
    const deathClip = chooseClip(this.#clips, ['Death', 'Death Silentkill', 'Flail'])
    if (!deathClip) return null
    this.#dying = true
    this.#mixer.stopAllAction()
    const act = this.#mixer.clipAction(deathClip)
    act.reset()
    act.setLoop(T.LoopOnce, 1)
    act.clampWhenFinished = true
    act.play()
    const dur = Math.max(0.1, deathClip.duration)
    return {
      skin: this.root,
      fullSequence: true,
      noRupture: true,
      scale: Math.max(8, (D[this.#kind]?.r ?? 18) * 0.55),
      impact: Math.min(0.75, dur * 0.65),
      origin: new T.Vector3(0, 1.2, 0),
      contact: new T.Vector3(0, 0.05, 0),
      update: age => {
        act.time = Math.min(age, dur)
        this.#mixer.update(0)
      },
    }
  }

  #setCloaked(cloaked) {
    if (this.#cloaked === cloaked || !this.#modelRoot) return
    this.#cloaked = cloaked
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
          const c = m.clone()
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
    this.#buildRigMixer?.stopAllAction()
    this.#buildRigMixer = null
    this.#buildRigAction = null
    this.#buildRigClips = []
    this.#buildRigLoopClip = null
    this.#buildRigLoopRemain = 0
    this.#buildRigHolder.traverse(node => {
      if (!node.isMesh) return
      if (Array.isArray(node.material)) node.material.forEach(m => m?.dispose())
      else node.material?.dispose()
    })
    this.#buildRigHolder.removeFromParent()
    this.#buildRigHolder = null
    this.#buildRigKey = ''
    this.#buildRigClipKey = ''
  }

  #syncBuildRig(entity, dt, timeSeconds = 0) {
    if (!D[this.#kind]?.building || this.#kind === 'sc2_mineral' || this.#kind === 'sc2_geyser' || !this.#factory) {
      return
    }
    const build = entity.build ?? 1
    const unstarted = build < 0.999 && entity.started === false

    if (unstarted) {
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
      if (build < 0.15) {
        if (this.#placementRig) this.#disposePlacementRig()
        if (this.#modelRoot) this.#modelRoot.visible = false
      } else {
        const warpProgress = T.MathUtils.clamp((build - 0.15) / 0.85, 0, 1)
        const holo = this.#ensurePlacementRig()
        if (holo) {
          if (this.#modelRoot) this.#modelRoot.visible = false
          holo.update({
            timeSeconds,
            dt,
            opacity: 0.28 + 0.66 * warpProgress,
            invalid: false,
            scaleRatio: 0.44 + 0.56 * warpProgress,
          })
        } else {
          this.#setGhostMode('protoss_warp', 0.18 + 0.70 * warpProgress)
          if (this.#modelRoot) {
            this.#modelRoot.visible = true
            this.#modelRoot.scale.setScalar(SC2_SCALE * (0.42 + 0.58 * warpProgress))
          }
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
      const refR = wantedRig === 'protoss_build' ? 40 : 56
      rig.scale.setScalar(SC2_SCALE * Math.max(0.48, r / refR))
      rig.traverse(node => {
        if (!node.isMesh) return
        const orig = node.material
        const cloneMat = m => {
          const c = compileTeamMaterial(m, this.#team, false, this.#kind)
          if (wantedRig === 'protoss_build') {
            c.transparent = true
            c.depthWrite = false
            c.blending = T.AdditiveBlending
            c.side = T.DoubleSide
            if (c.emissiveMap && !c.map) c.map = c.emissiveMap
          }
          return c
        }
        node.material = Array.isArray(orig) ? orig.map(cloneMat) : cloneMat(orig)
        node.castShadow = wantedRig !== 'protoss_build' && !node.material.transparent
        node.receiveShadow = wantedRig !== 'protoss_build'
        node.frustumCulled = false
      })
      this.root.add(rig)
      this.#buildRigHolder = rig
      this.#buildRigKey = wantedRig
      this.#buildRigClips = gltf.animations ?? []
      if (this.#buildRigClips.length) {
        this.#buildRigMixer = new T.AnimationMixer(rig)
      }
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
    }
  }

  #applyPrimaryClip(entity, dt, timeSeconds, hasCombatShield = false, forceInstant = false) {
    if (!this.#mixer || !this.#clips.length) return
    const shielded = entity.shielded !== undefined ? entity.shielded : hasCombatShield
    this.#lastShielded = shielded
    if (this.#coverAction) {
      this.#coverAction.setEffectiveWeight(shielded ? 0 : 1)
    }
    let wanted = selectClipCandidates(this.#modelKey, entity)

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
      const clip = wanted.names.length ? chooseClip(this.#clips, wanted.names) : null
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
          }
          this.#mixer.update(0)
        } else {
          const nextAction = this.#mixer.clipAction(clip)
          nextAction.paused = false
          nextAction.setLoop(T.LoopRepeat, Infinity)
          nextAction.clampWhenFinished = false
          if (nextAction !== this.#activeAction) {
            // Crisp 55ms blend on Walk <-> Attack transitions for razor-sharp stutter-step visual snap
            const blend = (wanted.key === 'walk' || wanted.key.startsWith('attack')) ? 0.055 : 0.14
            nextAction.reset().fadeIn(blend).play()
            if (wanted.key === 'stand' && !D[entity.kind]?.building && clip.duration > 0.2) {
              nextAction.time = ((entity.id * 0.73) % clip.duration)
              this.#idleSeeded = true
            }
            if (this.#activeAction) this.#activeAction.fadeOut(blend)
            this.#activeAction = nextAction
          }
          if (wanted.freezeStart) {
            nextAction.time = 0
            nextAction.paused = true
          }
        }
      } else if (this.#activeAction && entity.kind === 'sc2_mineral') {
        this.#mixer.stopAllAction()
        this.#activeAction = null
      }
    } else if (wanted.freezeStart && this.#activeAction) {
      this.#activeAction.time = 0
      this.#activeAction.paused = true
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

    const defaultStimRate = entity.stimTicks || entity.stimmed ? 1.5 : 1
    const rate = entity.halted
      ? 0
      : this.#activeKey === 'walk' || this.#activeKey === 'walk_gather'
        ? (entity.moveRate ?? defaultStimRate)
        : this.#activeKey.startsWith('attack')
          ? (entity.attackRate ?? defaultStimRate)
          : defaultStimRate
    if (dt > 0) this.#mixer.update(dt * rate)
  }

  update(entity, timeSeconds, _windAt, hasCombatShield = false) {
    if (this.#dying) return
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

    this.#syncCarryPod(entity, dt, timeSeconds)
    // Pose #modelRoot atomically BEFORE #syncBuildRig toggles visibility/ghost state!
    this.#applyPrimaryClip(entity, dt, timeSeconds, hasCombatShield, false)
    this.#syncBuildRig(entity, dt, timeSeconds)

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
    this.#disposeCarryPod()
    this.#disposePlacementRig()
    this.#disposeBuildRig()
    this.#mixer?.stopAllAction()
    this.#muzzleMixer?.stopAllAction()
    this.#deathExtra?.dispose()
    this.#deathExtra = null
    if (this.#fallback) {
      this.#fallback.geometry.dispose()
      this.#fallback.material.dispose()
      this.#fallback = null
    }
    this.root.traverse(node => {
      if (!node.isMesh) return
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
  #cache = new Map()
  #resolved = new Map()

  constructor(chunkLoader) {
    this.#loader = chunkLoader
    this.vfx = new Sc2VfxRuntime(chunkLoader, this)
  }

  getResolvedGltf(modelKey) {
    return this.#resolved.get(modelKey) ?? null
  }

  loadGltf(modelKey) {
    if (this.#cache.has(modelKey)) return this.#cache.get(modelKey)
    const info = SC2_MODEL_PACKS[modelKey]
    if (!info || !this.#loader) return Promise.resolve(null)
    const promise = this.#loader.loadBinary(info.pack).then(bytes => {
      const copy = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer
        : bytes.slice().buffer
      return this.#gltfLoader.parseAsync(copy, '')
    }).then(gltf => {
      if (gltf) this.#resolved.set(modelKey, gltf)
      return gltf
    })
    this.#cache.set(modelKey, promise)
    return promise
  }

  #prewarmActorAssets(kind) {
    this.vfx.ensureLoaded()
    if (isSc2WorkerKind(kind) || kind === 'sc2_mule') {
      for (const ck of ['carry_mineral', 'carry_gas_terran', 'carry_gas_protoss', 'carry_gas_zerg']) {
        if (SC2_MODEL_PACKS[ck]) this.loadGltf(ck).catch(() => {})
      }
    }
    if (D[kind]?.building && kind !== 'sc2_mineral' && kind !== 'sc2_geyser') {
      const bk = isSc2ZergKind(kind) ? 'zerg_build' : isSc2ProtossKind(kind) ? 'protoss_build' : 'terran_build'
      if (SC2_MODEL_PACKS[bk]) this.loadGltf(bk).catch(() => {})
      const plKey = SC2_PLACEMENT_MODELS[kind]?.modelKey
      if (plKey && SC2_MODEL_PACKS[plKey]) this.loadGltf(plKey).catch(() => {})
    }
    const actorData = sc2DataActorForKind(kind)
    if (actorData?.deaths) {
      for (const entry of Object.values(actorData.deaths)) {
        const keys = entry?.variationModelKeys?.length
          ? entry.variationModelKeys
          : (entry?.modelKey ? [entry.modelKey] : [])
        for (const mk of keys) {
          if (mk && SC2_MODEL_PACKS[mk]) {
            this.loadGltf(mk).catch(() => {})
          }
        }
      }
    }
    const unitData = sc2DataUnitForKind(kind)
    if (unitData?.weapons) {
      for (const w of unitData.weapons) {
        const atk = sc2AttackActorForWeapon(w.weapon)
        if (atk?.launchModelKey && SC2_MODEL_PACKS[atk.launchModelKey]) {
          this.loadGltf(atk.launchModelKey).catch(() => {})
        }
      }
    }
  }

  hasPlacementModel(kind) {
    const plKey = SC2_PLACEMENT_MODELS[kind]?.modelKey
    return Boolean(plKey && SC2_MODEL_PACKS[plKey])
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

  preloadBuildRigs() {
    return Promise.all(
      ['terran_build', 'zerg_build', 'protoss_build']
        .filter(k => Boolean(SC2_MODEL_PACKS[k]))
        .map(k => this.loadGltf(k).catch(() => null)),
    )
  }

  create(modelKey, kind, team, entityId = 0, initialEntity = null) {
    this.#prewarmActorAssets(kind)
    let resolvedKey = modelKey
    if (kind === 'sc2_mineral' && modelKey === 'mineral_field') {
      const variants = ['mineral_field', 'mineral_field_alt1', 'mineral_field_alt2', 'mineral_field_alt3', 'mineral_field_alt4']
      const pick = variants[Math.abs(entityId) % variants.length]
      if (SC2_MODEL_PACKS[pick]) resolvedKey = pick
    }
    return new Sc2ActorView(
      resolvedKey,
      kind,
      team,
      this.getResolvedGltf(resolvedKey),
      this.loadGltf(resolvedKey),
      this,
      () => { this.revision++ },
      initialEntity,
    )
  }

  dispose() {
    this.vfx.dispose()
    for (const p of this.#cache.values()) {
      p.then(gltf => {
        gltf?.scene?.traverse(node => {
          if (!node.isMesh) return
          node.geometry?.dispose()
          const mats = Array.isArray(node.material) ? node.material : [node.material]
          for (const m of mats) {
            if (!m) continue
            m.map?.dispose()
            m.normalMap?.dispose()
            m.metalnessMap?.dispose()
            m.roughnessMap?.dispose()
            m.emissiveMap?.dispose()
            m.dispose()
          }
        })
      }).catch(() => {})
    }
    this.#cache.clear()
    this.#resolved.clear()
  }
}
