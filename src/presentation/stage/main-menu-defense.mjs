import * as T from 'three'
import {WebGPURenderer} from 'three/webgpu'
import {D, HZ} from '../../domain/shared.ts'
import {ActorLayer} from './actors.mjs'
import {BattlefieldIBL} from './ibl.mjs'
import {Effects} from './feedback.mjs'
import {BattlefieldLightPool} from '../effects/battle-lights.mjs'
import {CrispCombatVfx} from '../effects/crisp-combat-vfx.mjs'
import {VolumeAsset} from '../effects/volume-asset.mjs'
import {updateBattleWeather} from '../models/weather-coat.mjs'
import {syncStageHemiLight} from '../models/tsl-node-material.mjs'
import {pumpHdTextureSwaps, setDeferHdTexturePacks} from '../sc2/shared-textures.ts'
import {createRenderTarget, safeCompile, setCompileHooks} from './renderer.mjs'

const EMPTY_SELECTION = new Set()
/** Matches `MENU_DEFENSE_Z_OFFSET = 256` in `src/domain/menu-defense.ts` (`worldZ = simY - 256`). */
const Z_OFFSET = 256

const STATIC_SNOW_CONTACTS = [
  [476, -150, 56, 0.90],
  [474, 152, 56, 0.90],
  [168, -155, 34, 0.82],
  [114, -108, 34, 0.82],
  [82, -46, 34, 0.82],
  [74, 22, 34, 0.82],
  [96, 88, 34, 0.82],
  [138, 140, 34, 0.82],
  [192, 172, 34, 0.82],
]

// Lightweight no-op selection ring kit for Main Menu diorama: avoids baking 6x 512^2 SDF ring
// DataTextures on entry and avoids per-frame PlaneGeometry deformation on unselected actors.
function createHiddenRingKit() {
  const sharedGeo = new T.BufferGeometry()
  sharedGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(9), 3))
  const sharedMat = new T.MeshBasicMaterial({visible: false})
  return {
    ringScaleFor(kind) {
      return (D[kind]?.r ?? 18) * 1.35
    },
    createMesh() {
      const m = new T.Mesh(sharedGeo, sharedMat)
      m.visible = false
      return m
    },
    fitRelief() {},
    beginFrame() {},
    updateActorRing(a) {
      if (a.ring) a.ring.visible = false
    },
    hasActivePulses() {
      return false
    },
    dispose() {
      sharedGeo.dispose()
      sharedMat.dispose()
    },
  }
}

function restoreBattleGlState(gl) {
  gl.bindVertexArray(null)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.activeTexture(gl.TEXTURE0)
  gl.disable(gl.CULL_FACE)
  gl.frontFace(gl.CCW)
  gl.cullFace(gl.BACK)
  gl.disable(gl.SCISSOR_TEST)
  gl.disable(gl.STENCIL_TEST)
  gl.disable(gl.POLYGON_OFFSET_FILL)
  gl.disable(gl.BLEND)
  gl.colorMask(true, true, true, true)
  gl.depthMask(true)
  gl.depthFunc(gl.LEQUAL)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
}

function nextFrame(gl) {
  restoreBattleGlState(gl)
  return new Promise(resolve => requestAnimationFrame(() => resolve()))
}

function shiftEntityToPeninsula(e) {
  return {
    ...e,
    y: e.y - Z_OFFSET,
    ...(e.liberatorZone
      ? {liberatorZone: {...e.liberatorZone, y: e.liberatorZone.y - Z_OFFSET}}
      : {}),
  }
}

function shiftFxToPeninsula(f) {
  return {
    ...f,
    y: f.y !== undefined ? f.y - Z_OFFSET : f.y,
    ...(f.ty !== undefined ? {ty: f.ty - Z_OFFSET} : {}),
    ...(f.subject
      ? {subject: {...f.subject, y: f.subject.y !== undefined ? f.subject.y - Z_OFFSET : f.subject.y}}
      : {}),
  }
}

export async function createMainMenuDefenseDirector({
  gl,
  glCanvas,
  battle3,
  chunkLoader,
  createMenuDefenseSession,
  initialWeather = 'rain',
  emitBattleCue,
  isDisposed,
}) {
  // Use WebGPURenderer in WebGL2 mode sharing battle3's WebGL2 context so all TSL NodeMaterials
  // (ActorLayer, Effects, CrispCombatVfx, BattlefieldIBL) render natively into the diorama target.
  const renderer = new WebGPURenderer({
    canvas: glCanvas,
    context: gl,
    forceWebGL: true,
    alpha: true,
    antialias: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
  })
  gl.bindVertexArray(null)
  await renderer.init()
  if (isDisposed?.()) {
    renderer.dispose()
    restoreBattleGlState(gl)
    return null
  }
  renderer.setPixelRatio(1)
  renderer.autoClear = false
  renderer.outputColorSpace = T.LinearSRGBColorSpace
  renderer.toneMapping = T.NoToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  setCompileHooks(
    renderer,
    () => {
      gl.bindVertexArray(null)
      renderer.resetState()
    },
    () => {
      restoreBattleGlState(gl)
    },
  )
  await nextFrame(gl)
  if (isDisposed?.()) {
    setCompileHooks(renderer, null, null)
    renderer.dispose()
    restoreBattleGlState(gl)
    return null
  }

  const canHalfFloat = Boolean(
    gl.getExtension('EXT_color_buffer_float') ||
    gl.getExtension('EXT_color_buffer_half_float'),
  )
  let targetW = 0
  let targetH = 0
  let threeTarget = null

  function getTargetFbo(rt) {
    const rtData = renderer.backend?.get?.(rt)
    const fbs = rtData?.framebuffers
    if (!fbs) return null
    for (const k in fbs) {
      if (fbs[k]) return fbs[k]
    }
    return null
  }

  function ensureTarget(w, h) {
    const safeW = Math.max(2, w | 0)
    const safeH = Math.max(2, h | 0)
    if (threeTarget && targetW === safeW && targetH === safeH) return threeTarget
    threeTarget?.dispose()
    threeTarget?.depthTexture?.dispose()
    const depthTex = new T.DepthTexture(safeW, safeH)
    depthTex.format = T.DepthFormat
    depthTex.type = T.UnsignedIntType
    depthTex.minFilter = T.NearestFilter
    depthTex.magFilter = T.NearestFilter
    threeTarget = createRenderTarget(safeW, safeH, {
      type: canHalfFloat ? T.HalfFloatType : T.UnsignedByteType,
      format: T.RGBAFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
      samples: 0,
    })
    threeTarget.texture.colorSpace = T.NoColorSpace
    targetW = safeW
    targetH = safeH

    // Allocate the underlying WebGLFramebuffer + color/depth textures immediately without resizing glCanvas
    gl.bindVertexArray(null)
    renderer.resetState()
    renderer.initRenderTarget(threeTarget)
    const prev = renderer.getRenderTarget()
    renderer.setRenderTarget(threeTarget)
    renderer.clear(true, true, false)
    renderer.setRenderTarget(prev)
    // Mark depth as initialized so autoClear=false never wipes battle3's seeded depth on Frame 0
    const texData = renderer._textures?.get?.(threeTarget)
    if (texData) texData.depthInitialized = true
    return threeTarget
  }

  // Start the dedicated 20 Hz real `Sim` Web Worker at Tick 0 (complete base + 7 minerals + 4 actively mining SCVs +
  // 2 flank Bunkers, 0 combat units) and hold its clock paused until Frame 1 reveals so the user ALWAYS witnesses
  // the exact T=0 calm base -> 1.0s Zerg canyon rush -> Terran scramble defense sequence from the very beginning!
  let pendingFrames = []
  let acceptFrame = rawFrame => {
    pendingFrames.push(rawFrame)
    if (pendingFrames.length > 4) pendingFrames.shift()
  }
  const sessionPromise = typeof createMenuDefenseSession === 'function'
    ? createMenuDefenseSession({
        frame(rawFrame) {
          acceptFrame(rawFrame)
        },
        error(msg) {
          console.error('Main menu defense worker error:', msg)
        },
      })
        .then(inst => {
          inst?.setPaused(true)
          return inst
        })
        .catch(err => {
          console.error('Failed to start main menu defense worker:', err)
          return null
        })
    : Promise.resolve(null)

  // Compute 64^3 3D flame/vapor volume noise in a short-lived background Worker alongside the 20 Hz Sim Worker
  // so 0.00ms of 3D FBM voxel math touches the main UI thread.
  const volumePromise = VolumeAsset.createAsync(64)

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(30, 16 / 9, 10, 12000)
  camera.matrixAutoUpdate = false
  camera.matrixWorldAutoUpdate = false

  const ibl = new BattlefieldIBL()
  const startWeather = ['clear', 'rain', 'snow', 'sand', 'wind'].includes(initialWeather) ? initialWeather : 'rain'
  const pendingIblWeathers = ['clear', 'rain', 'snow', 'sand', 'wind'].filter(w => w !== startWeather)
  gl.bindVertexArray(null)
  renderer.resetState()
  // Bake ONLY the active initial weather PMREM on startup (80% faster); remaining 4 presets trickle-bake
  // 1 every 10 idle frames after reveal inside a clean resetState() guard.
  scene.environment = ibl.update(renderer, {scene: 'terrain', style: 'default', weather: startWeather})
  await nextFrame(gl)
  if (isDisposed?.()) {
    ;(await sessionPromise)?.dispose()
    ;(await volumePromise)?.dispose()
    ibl.dispose()
    renderer.dispose()
    restoreBattleGlState(gl)
    return null
  }

  const skyLight = new T.HemisphereLight(0xaec8e2, 0x5c6058, 1.44)
  const keyLight = new T.DirectionalLight(0xffe2ba, 2.48)
  keyLight.castShadow = true
  keyLight.shadow.mapSize.set(2048, 2048)
  Object.assign(keyLight.shadow.camera, {
    left: -650,
    right: 650,
    top: 380,
    bottom: -380,
    near: 900,
    far: 2400,
  })
  keyLight.shadow.camera.updateProjectionMatrix()
  keyLight.shadow.bias = -0.00018
  keyLight.shadow.normalBias = 0.62
  const rimLight = new T.DirectionalLight(0xbadfff, 0.92)
  rimLight.position.set(110, 95, -180)
  const frontLight = new T.DirectionalLight(0xe4f0ff, 0.30)
  frontLight.position.set(0, 85, 210)
  scene.add(skyLight, keyLight, keyLight.target, rimLight, frontLight)

  // Await background Worker 64^3 volume texture (already finished or finishing in parallel)
  const sharedVolume = await volumePromise
  await nextFrame(gl)

  let simTime = 0
  const groundHeightAt = (x, z) => battle3.grotto(x, z)
  const battleLights = new BattlefieldLightPool(scene)
  const crispVfx = new CrispCombatVfx(scene, groundHeightAt, battleLights)
  const actors = new ActorLayer(
    scene,
    (x, z, t) => battle3.sharedWind(t ?? simTime, [x, z]),
    groundHeightAt,
    chunkLoader,
    crispVfx,
    sharedVolume,
  )
  actors.rings.dispose()
  actors.rings = createHiddenRingKit()
  actors.groundHeightAt = groundHeightAt
  actors.setSkinMode('custom')
  actors.upgrades = new Set(['combat_shield'])

  // Defer tech-tree crawl & restrict VFX to lightweight Main Menu combat pack (`vfx-menu-battle`, ~0.6 MB vs 6.07 MB)
  actors.sc2?.setDeferPrewarm?.(true)
  actors.sc2?.vfx?.setDeferLoad?.(false)
  actors.sc2?.vfx?.setMenuOnlyMode?.(true)

  const effects = new Effects(
    scene,
    groundHeightAt,
    (f, startVec, endVec, t) => actors.emitFieldEvent(f, startVec, endVec, t, groundHeightAt),
    (x, y, z, scale, t) => actors.sc2.vfx.emitHeroExplosion(scene, x, y, z, scale, 'orange', Math.round(x * 7 + z * 13), t),
  )

  let disposed = false
  let session = null
  const abortLoad = async () => {
    if (!isDisposed?.()) return false
    disposed = true
    ;(await sessionPromise)?.dispose()
    effects.reset()
    crispVfx.dispose()
    battleLights.dispose()
    actors.dispose()
    ibl.dispose()
    threeTarget?.depthTexture?.dispose()
    threeTarget?.dispose()
    threeTarget = null
    keyLight.shadow.dispose()
    renderer.dispose()
    restoreBattleGlState(gl)
    return true
  }

  // Load ALL base economy props (minerals, carry_mineral, bunkers, building-splats, SCVs), HD textures, AND all
  // combat unit models upfront behind the curtain so Frame 1 reveals 100% complete with zero piece-by-piece pop-in!
  setDeferHdTexturePacks(false)

  const vfxJob = actors.sc2.vfx.ensureMenuLoaded
    ? actors.sc2.vfx.ensureMenuLoaded()
    : actors.sc2.vfx.ensureLoaded()
  const splatJob = actors.sc2.loadBuildingSplats?.() ?? Promise.resolve()
  const sc2AllJob = actors.sc2.preloadModels([
    'mineral_field',
    'carry_mineral',
    'bunker',
    'zergling',
    'zergling_death_fire',
    'baneling',
    'baneling_ex1_death',
  ])

  await Promise.all([
    vfxJob,
    splatJob,
    sc2AllJob,
    actors.ensureAuthored('scv'),
    actors.ensureAuthored('firebat'),
    actors.ensureAuthored('medic'),
    actors.ensureAuthored('marine'),
  ])
  await actors.awaitPendingLoads()
  await nextFrame(gl)
  if (await abortLoad()) return null

  actors.sc2.enqueueDeathPrewarm?.('zergling_death_fire', 1, 'sc2_zergling')
  actors.sc2.enqueueDeathPrewarm?.('baneling_ex1_death', 1, 'sc2_baneling')

  // Stream secondary Zergling death variants quietly in the background
  void actors.sc2.preloadModels(['zergling_death', 'zergling_death_eviscerate']).then(() => {
    if (!disposed) actors.sc2.enqueueDeathPrewarm?.('zergling_death', 1, 'sc2_zergling')
  }).catch(() => {})

  session = await sessionPromise
  if (await abortLoad()) return null

  // --- Real 20 Hz Worker `Frame` Consumer & 60 FPS Pose Interpolator ---
  let previous = new Map()
  let current = []
  let currentTick = 0
  let progressTick = -1
  let frameProgress = 0
  let receivedAt = performance.now()
  let activeWeather = startWeather
  let paused = false
  let iblTrickleFrame = 0
  let prewarmTrickleFrame = 0
  let lastStepDtMs = 16
  let audioLive = false
  let lastViewCx = 468
  let currentBoltFlash = 0
  let liveFlames = 0
  let liveVents = 0
  const prevFirebatModes = new Map()
  const hurtAnnouncedIds = new Set()
  const announcedBanelingIds = new Set()
  let commRoundRobin = 0
  let zergClawCounter = 0
  let nextDeployCommTick = 6
  let nextSwarmSpawnCueTick = 4
  const bridgeFx = []

  function worldToPan(x) {
    return Math.max(-0.85, Math.min(0.85, (x - lastViewCx) / 520))
  }

  function pushBridgeFx(kind, x, z, x2, z2, life, r = 42, lightOnly = true) {
    bridgeFx.push({
      lightOnly,
      kind,
      x,
      y: battle3.backY(z),
      x2: x2 ?? x,
      y2: battle3.backY(z2 ?? z),
      r,
      age: 0,
      life,
      bornAt: simTime,
    })
  }

  function applyWorkerFrame(rawFrame) {
    if (disposed || !rawFrame) return
    const nowMs = performance.now()
    const tickTime = rawFrame.tick / HZ
    simTime = tickTime
    // `makeBase` in `battle3` renders the original Main Menu showcase Command Center at `[333, 25]`;
    // `sc2_command_center` only serves as the invisible Worker domain mineral drop-off hub for SCVs.
    const entities = rawFrame.entities
      .filter(e => e.kind !== 'sc2_command_center')
      .map(shiftEntityToPeninsula)
    const fx = rawFrame.fx.map(shiftFxToPeninsula)

    actors.respond(fx, tickTime, undefined, false)
    actors.sync(entities, rawFrame.upgrades, tickTime)

    for (const f of fx) {
      if (f.type === 'mirror') {
        if (f.subject) actors.absorb(f.subject.id, tickTime, f.style)
        continue
      }
      if (f.style === 'heal' && f.healTargetId !== undefined) continue
      let muzzle = null
      if (f.type === 'shot' && f.shooterId !== undefined) {
        muzzle = actors.fire(f.shooterId, tickTime, f.style, f.targetAir, f.anvilSide, f)
      } else if (f.type === 'mine' && f.shooterId !== undefined) {
        muzzle = actors.muzzle(f.shooterId)
      }
      if (!f.subject) effects.add(f, tickTime, muzzle)

      // Bridge real domain shots & blasts into `battle3` terrain illumination, wind shockwaves & distant SFX
      if (f.type === 'shot') {
        if (f.style === 'siege' || f.weaponEffect === 'CrucioShockCannon') {
          const tx = f.tx ?? f.x
          const tz = f.ty ?? f.y
          pushBridgeFx('beam', f.x + 26, f.y, tx, tz, 0.16, 36, true)
          pushBridgeFx('death', tx, tz, tx, tz, 0.44, 78, true)
        } else if (f.team === 0 && (f.style === 'gauss' || f.weaponEffect === 'GuassRifle')) {
          pushBridgeFx('beam', f.x, f.y, f.tx ?? f.x + 90, f.ty ?? f.y, 0.09, 28, true)
          if (audioLive && emitBattleCue) {
            emitBattleCue('rifle', worldToPan(f.x))
            // Occasional tactical English radio comm from firing Marines
            if ((++commRoundRobin % 22) === 5) {
              emitBattleCue('voice_marine_comm', worldToPan(f.x))
            }
          }
        } else if (f.team === 1 && audioLive && emitBattleCue) {
          emitBattleCue('zerg_claw', worldToPan(f.x))
          if ((zergClawCounter++ % 3) === 0) {
            emitBattleCue('zerg_shriek', worldToPan(f.x))
          }
        }
      } else if (f.type === 'blast' || f.type === 'fall') {
        const isExplosive = f.cause === 'explosive' || f.deathType === 'blast' || f.subject?.kind === 'sc2_baneling'
        if (f.type === 'blast' && isExplosive) {
          pushBridgeFx('death', f.x, f.y, f.x, f.y, 0.42, f.subject?.kind === 'sc2_baneling' ? 76 : 56, true)
        }
        if (audioLive && emitBattleCue && f.subject) {
          if (f.team === 0) {
            // Real English death scream for fallen Terran defenders!
            const kind = f.subject.kind
            if (kind === 'firebat' || kind === 'sc2_firebat') {
              emitBattleCue('voice_firebat_death', worldToPan(f.x))
            } else if (kind === 'medic') {
              emitBattleCue('voice_medic_death', worldToPan(f.x))
            } else if (kind === 'marine' || kind === 'sc2_marine') {
              emitBattleCue('voice_marine_death', worldToPan(f.x))
            }
          } else if (f.team === 1) {
            if (isExplosive) {
              emitBattleCue('baneling_burst', worldToPan(f.x))
            } else if (f.cause === 'fire' || f.deathType === 'fire') {
              emitBattleCue('zerg_death', worldToPan(f.x))
              emitBattleCue('death_fire', worldToPan(f.x))
              emitBattleCue('flame_impact', worldToPan(f.x))
            } else {
              emitBattleCue('zerg_death', worldToPan(f.x))
              emitBattleCue('death_gore', worldToPan(f.x))
            }
          }
        }
      }
    }

    // Track real Terran hurt thresholds, Firebat two-handed `push` re-ignitions, reinforcements & Zerg swarm
    // ramp charges / approaching Banelings!
    if (audioLive && emitBattleCue) {
      let rampZergX = 0
      let rampZergCount = 0
      for (const e of entities) {
        if (e.hp <= 0) continue
        if (e.team === 1) {
          const prev = previous.get(e.id)
          if (e.x >= 740 && e.x <= 1080) {
            rampZergCount++
            rampZergX += e.x
          }
          // Fresh wave pouring into the visible canyon ramp throat (throttled to 1 cue per emerging wave)
          if (!prev && e.kind === 'sc2_zergling' && currentTick >= nextSwarmSpawnCueTick) {
            nextSwarmSpawnCueTick = currentTick + 28
            emitBattleCue('zerg_swarm', worldToPan(Math.min(e.x, 960)))
          }
          // Approaching Baneling rolling into the ramp mouth -> volatile acid-sac gurgle & shriek
          if (e.kind === 'sc2_baneling' && e.x <= 950 && !announcedBanelingIds.has(e.id)) {
            announcedBanelingIds.add(e.id)
            emitBattleCue('baneling_vocal', worldToPan(e.x))
          }
          continue
        }
        if (e.team !== 0) continue
        const prev = previous.get(e.id)
        // Newly deployed squad leader or reinforcement marching out from `makeBase` (throttled to 1 crisp call per squad)
        if (!prev && currentTick >= nextDeployCommTick) {
          if (e.kind === 'firebat') {
            nextDeployCommTick = currentTick + 54
            emitBattleCue('voice_firebat_comm', worldToPan(e.x))
          } else if (e.kind === 'medic') {
            nextDeployCommTick = currentTick + 54
            emitBattleCue('voice_medic_comm', worldToPan(e.x))
          } else if (e.kind === 'sc2_marine' || e.kind === 'marine') {
            nextDeployCommTick = currentTick + 54
            emitBattleCue('voice_marine_comm', worldToPan(e.x))
          }
        }
        // Heavy combat hit crossing distress threshold -> English `hurt` cry (which triggers Medic radio reply!)
        const hpRatio = e.maxHp > 0 ? e.hp / e.maxHp : 1
        if (hpRatio > 0.76) {
          hurtAnnouncedIds.delete(e.id)
        } else if (prev && e.hp < prev.hp && hpRatio <= 0.54 && !hurtAnnouncedIds.has(e.id)) {
          hurtAnnouncedIds.add(e.id)
          if (e.kind === 'firebat') emitBattleCue('voice_firebat_hurt', worldToPan(e.x))
          else if (e.kind === 'medic') emitBattleCue('voice_medic_hurt', worldToPan(e.x))
          else if (e.kind === 'sc2_marine' || e.kind === 'marine') emitBattleCue('voice_marine_hurt', worldToPan(e.x))
        }
        // Firebat igniting two-handed `push` after cooling/idle -> English Firebat attack comm
        if (e.kind === 'firebat' && e.firebat) {
          const prevMode = prevFirebatModes.get(e.id)
          const curMode = e.firebat.mode
          if (curMode === 'push' && prevMode && prevMode !== 'push') {
            emitBattleCue('voice_firebat_comm', worldToPan(e.x))
          }
          prevFirebatModes.set(e.id, curMode)
        }
      }
      // Steady chittering tide from active Zerg swarm rushing down the right canyon
      if (rampZergCount >= 8 && (currentTick % 18) === 0) {
        emitBattleCue('zerg_swarm', worldToPan(rampZergX / rampZergCount))
      }
    }

    previous = new Map(current.map(e => [e.id, e]))
    current = entities
    currentTick = rawFrame.tick
    if (rawFrame.tick !== progressTick || rawFrame.tick === 0) {
      frameProgress = 0
    }
    progressTick = rawFrame.tick
    receivedAt = nowMs
  }

  // Drain Tick-0 frame (7 minerals + 4 actively mining SCVs + 2 flank Bunkers, 0 combat units)
  // and pre-upload all HD textures + pre-compile all combat unit & ability shaders BEFORE Frame 1 reveals!
  acceptFrame = applyWorkerFrame
  if (pendingFrames.length > 0) {
    const latest = pendingFrames[pendingFrames.length - 1]
    pendingFrames = []
    applyWorkerFrame(latest)
    actors.animate(current, simTime, EMPTY_SELECTION, false, simTime)
    actors.finish(simTime, undefined, false, undefined, 1)
  }

  const warmW = Math.max(320, glCanvas.width || 960)
  const warmH = Math.max(180, glCanvas.height || 540)
  {
    const warmTarget = ensureTarget(warmW, warmH)
    camera.position.set(625, 2900, 3500)
    camera.lookAt(625, 0, 0)
    camera.updateMatrix()
    camera.matrixWorld.copy(camera.matrix)
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
    camera.aspect = warmW / warmH
    camera.updateProjectionMatrix()

    // Upload all decoded HD textures onto GPU upfront so minerals, SCVs, Bunkers & troops never pop in resolution
    for (let k = 0; k < 48; k++) {
      gl.bindVertexArray(null)
      renderer.resetState()
      if (pumpHdTextureSwaps(renderer, 2, 6) === 0) break
      await nextFrame(gl)
      if (await abortLoad()) return null
    }

    gl.bindVertexArray(null)
    renderer.resetState()
    crispVfx.prewarm(renderer, camera, scene, warmTarget)
    await nextFrame(gl)
    if (await abortLoad()) return null

    gl.bindVertexArray(null)
    renderer.resetState()
    actors.impacts.prewarm(renderer, camera, scene, warmTarget)
    await nextFrame(gl)
    if (await abortLoad()) return null

    // Pre-compile all combat unit meshes & ability shaders (Zergling, Baneling, Firebat push+vent, Medic beam, Marine flash)
    // offscreen behind the curtain so zero shader compilation stutters occur when Zerg rush in at T=0.15s or Terran scrambles at T=1.15s!
    const holder = new T.Group()
    holder.position.set(625, -900, 0)
    const dummies = []
    const zDummy = actors.sc2.create('zergling', 'sc2_zergling', 1, 990001)
    if (zDummy) { dummies.push(zDummy); holder.add(zDummy.root) }
    const baneDummy = actors.sc2.create('baneling', 'sc2_baneling', 1, 990004)
    if (baneDummy) { dummies.push(baneDummy); holder.add(baneDummy.root) }
    const fbDummy = actors.firebat?.create('firebat', 0)
    if (fbDummy) {
      renderer.initTexture(actors.volume.field)
      fbDummy.update({id: 990002, x: 0, y: 0, moving: false, firebat: {mode: 'push', heat: 0.65, yaw: 0, timer: 0}}, 0.24)
      fbDummy.update(
        {id: 990002, x: 0, y: 0, moving: false, firebat: {mode: 'vent', heat: 0.85, yaw: 0, timer: 1.5}},
        0.34,
        () => ({x: 1, z: 0, gust: 0.85}),
      )
      dummies.push(fbDummy)
      holder.add(fbDummy.root)
    }
    const medDummy = actors.medic?.create(0)
    if (medDummy) {
      medDummy.update({id: 990003, x: 0, y: 0, moving: false, healingTarget: 2}, 0.25)
      medDummy.link(new T.Vector3(18, 16, 0), 10, 0.25)
      dummies.push(medDummy)
      holder.add(medDummy.root)
    }
    const marDummy = actors.marine?.create('marine', 0)
    if (marDummy) {
      const flashMesh = marDummy.root.getObjectByName('RifleFlash')
      if (flashMesh) flashMesh.visible = true
      dummies.push(marDummy)
      holder.add(marDummy.root)
    }
    holder.traverse(n => {
      if (n.isMesh) n.frustumCulled = false
    })
    scene.add(holder)

    for (let slice = 0; slice < 14 && actors.hasPendingGpuPrewarm(); slice++) {
      gl.bindVertexArray(null)
      renderer.resetState()
      actors.pumpGpuPrewarm(renderer, camera, 8, warmTarget, false)
      await nextFrame(gl)
      if (await abortLoad()) {
        scene.remove(holder)
        for (const d of dummies) d.dispose?.()
        return null
      }
    }

    gl.bindVertexArray(null)
    renderer.resetState()
    await safeCompile(renderer, scene, camera, scene, warmTarget)
    scene.remove(holder)
    holder.clear()
    for (const d of dummies) d.dispose?.()
    await nextFrame(gl)
    if (await abortLoad()) return null
  }

  let clockReleased = false

  const tmpBlend = new T.Color()
  const tmpInvVp = new T.Matrix4()
  const shadowTint = [0.36, 0.41, 0.50]
  function syncThreeLighting(v) {
    const weather = activeWeather
    const rain = weather === 'rain'
    const snow = weather === 'snow'
    const sand = weather === 'sand'
    scene.environment = ibl.update(renderer, {scene: 'terrain', style: 'default', weather})
    updateBattleWeather({scene: 'terrain', weather}, snow ? 0.85 : 0)

    const lx = v.light[0], ly = v.light[1], lz = v.light[2]
    const focusX = 670, focusZ = -5
    keyLight.target.position.set(focusX, 0, focusZ)
    keyLight.position.set(focusX + lx * 1650, ly * 1650, focusZ + lz * 1650)
    keyLight.updateMatrixWorld(true)
    keyLight.target.updateMatrixWorld(true)

    let boltFlash = 0
    if (rain) {
      if (typeof battle3.stormFlash === 'function') {
        boltFlash = battle3.stormFlash(v.t ?? simTime, v.thunderIntensity ?? 0.92)
      } else {
        const phase = ((simTime + 16.166667) % 12) - 6
        if (phase > -0.085 && phase < 0.37) {
          const s0 = T.MathUtils.smoothstep(phase, -0.085, 0)
          const s1 = 1 - T.MathUtils.smoothstep(phase, 0.008, 0.37)
          boltFlash = s0 * s1
        }
      }
    }
    currentBoltFlash = boltFlash

    skyLight.color.setHex(0xaec8e2)
    skyLight.groundColor.setHex(0x5c6058)
    keyLight.color.setHex(0xffe2ba)
    rimLight.color.setHex(0xbadfff)
    if (snow) {
      skyLight.color.lerp(tmpBlend.setHex(0xd4eaff), 0.58)
      skyLight.groundColor.lerp(tmpBlend.setHex(0x95aac0), 0.62)
      keyLight.color.lerp(tmpBlend.setHex(0xfff4e7), 0.50)
      shadowTint[0] = 0.42
      shadowTint[1] = 0.49
      shadowTint[2] = 0.60
    } else if (rain) {
      skyLight.color.lerp(tmpBlend.setHex(0x819bad), 0.68)
      skyLight.groundColor.multiplyScalar(0.82)
      keyLight.color.lerp(tmpBlend.setHex(0xd9e8f2), 0.70)
      const flashK = Math.min(1, boltFlash * 0.85)
      shadowTint[0] = 0.54 - 0.24 * flashK
      shadowTint[1] = 0.58 - 0.22 * flashK
      shadowTint[2] = 0.65 - 0.19 * flashK
    } else if (sand) {
      skyLight.color.lerp(tmpBlend.setHex(0xcab08c), 0.48)
      skyLight.groundColor.lerp(tmpBlend.setHex(0x8b6742), 0.55)
      keyLight.color.lerp(tmpBlend.setHex(0xffd7a0), 0.50)
      shadowTint[0] = 0.48
      shadowTint[1] = 0.45
      shadowTint[2] = 0.42
    } else {
      shadowTint[0] = 0.36
      shadowTint[1] = 0.41
      shadowTint[2] = 0.50
    }
    skyLight.intensity = rain ? 1.36 : snow ? 1.64 : 1.44
    keyLight.intensity = (rain ? 1.74 : 2.48) + boltFlash * 3.8
    rimLight.intensity = rain ? 0.58 : 0.90
    syncStageHemiLight(skyLight)
  }

  function syncThreeCamera(v) {
    const {w, h, k, cx, cy, angle, slope, distance, eye} = v
    lastViewCx = cx
    const centerZ = battle3.toZ(cy)
    const c = Math.cos(angle), s = Math.sin(angle)
    const sv = Math.sin(slope), cu = Math.cos(slope)
    const rx = c, ry = 0, rz = -s
    const ux = -s * sv, uy = cu, uz = -c * sv
    const ex = eye[0], ey = eye[1], ez = eye[2]
    const camX = cx + ex * distance
    const camY = ey * distance
    const camZ = centerZ + ez * distance

    camera.matrixWorld.set(
      rx, ux, ex, camX,
      ry, uy, ey, camY,
      rz, uz, ez, camZ,
      0, 0, 0, 1,
    )
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
    camera.projectionMatrix.set(
      (2 * distance * k) / w, 0, 0, 0,
      0, (2 * distance * k) / h, 0, 0,
      0, 0, -1.14, -0.64 * distance,
      0, 0, -1.0, 0,
    )
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }

  const sceneBridge = {
    t: 0,
    baseOwnerId: 0,
    chosen: EMPTY_SELECTION,
    hero: null,
    squads: [[]],
    foes: [],
    miners: [],
    snowContacts: STATIC_SNOW_CONTACTS,
    fx: [],
    bioLevel: 0.90,
    bioLive: true,
    bioHealth: 1,
  }

  function updateSceneBridge(poses) {
    for (let i = bridgeFx.length - 1; i >= 0; i--) {
      const f = bridgeFx[i]
      f.age = simTime - f.bornAt
      if (f.age > f.life + 0.4) bridgeFx.splice(i, 1)
    }

    const terranProxies = []
    const zergProxies = []
    const minerProxies = []
    for (const e of poses) {
      if (e.hp <= 0) continue
      if (e.kind === 'sc2_scv') {
        minerProxies.push({id: e.id, x: e.x, z: e.y})
      } else if (e.team === 0 && !D[e.kind]?.building) {
        terranProxies.push({
          id: e.id,
          x: e.x,
          y: battle3.backY(e.y),
          hp: e.hp,
          max: e.maxHp,
          kind: e.kind === 'sc2_siege_tank_sieged' ? 1 : 8,
        })
      } else if (e.team === 1 && !D[e.kind]?.building) {
        zergProxies.push({
          id: e.id,
          x: e.x,
          y: battle3.backY(e.y),
          hp: e.hp,
          max: e.maxHp,
          kind: null,
        })
      }
    }

    sceneBridge.t = simTime
    sceneBridge.squads[0] = terranProxies
    sceneBridge.foes = zergProxies
    sceneBridge.miners = minerProxies
    sceneBridge.snowContacts = STATIC_SNOW_CONTACTS
    sceneBridge.fx = bridgeFx
  }

  updateSceneBridge(current)
  restoreBattleGlState(gl)

  return {
    whenFrontlineReady() {
      return Promise.resolve()
    },
    setPaused(nextPaused) {
      paused = Boolean(nextPaused)
      if (!paused) receivedAt = performance.now()
      if (clockReleased) session?.setPaused(paused)
    },
    step(dt, weather = 'clear') {
      if (disposed) return
      lastStepDtMs = Math.max(1, dt * 1000)
      activeWeather = weather

      const nowMs = performance.now()
      const t = paused || currentTick === 0
        ? frameProgress
        : Math.max(frameProgress, Math.min(1, ((nowMs - receivedAt) * HZ) / 1000))
      frameProgress = t
      if (currentTick > 0) {
        simTime = Math.max(0, (currentTick - 1 + t) / HZ)
      } else {
        simTime += Math.min(0.05, Math.max(0, dt))
      }

      const poses = current.map(e => {
        const prev = previous.get(e.id)
        if (!prev || !e.moving || t >= 1) return e
        return {
          ...e,
          x: prev.x + (e.x - prev.x) * t,
          y: prev.y + (e.y - prev.y) * t,
        }
      })

      let flames = 0
      let vents = 0
      let flameSumX = 0
      for (const e of poses) {
        if (e.kind === 'firebat' && e.hp > 0) {
          const mode = e.firebat?.mode
          if (mode === 'basic' || mode === 'push') {
            flames++
            flameSumX += e.x
            const yaw = e.firebat.yaw ?? e.angle ?? 0
            const reach = mode === 'push' ? 76 : 56
            pushBridgeFx(
              'beam',
              e.x + Math.cos(yaw) * 18,
              e.y + Math.sin(yaw) * 18,
              e.x + Math.cos(yaw) * reach,
              e.y + Math.sin(yaw) * reach,
              0.08,
              mode === 'push' ? 56 : 42,
              true,
            )
          } else if (mode === 'vent') {
            vents++
          }
        }
      }
      liveFlames = flames
      liveVents = vents
      if (audioLive && !paused && flames > 0 && emitBattleCue) {
        emitBattleCue('flame_launch', worldToPan(flameSumX / flames))
      }

      const snowActive = weather === 'snow'
      actors.animate(poses, simTime, EMPTY_SELECTION, snowActive, simTime)
      actors.finish(simTime, undefined, false, undefined, 1)
      effects.draw(simTime)
      crispVfx.draw(simTime)
      battleLights.update(simTime)
      updateSceneBridge(poses)
    },
    getSceneBridge() {
      return sceneBridge
    },
    getAudioTelemetry() {
      return {
        flash: currentBoltFlash,
        activeFlames: liveFlames,
        activeVents: liveVents,
      }
    },
    renderOverlay(bridge, v) {
      if (disposed) return false
      if (!clockReleased && !paused) {
        clockReleased = true
        receivedAt = performance.now()
        session?.setPaused(false)
      }
      audioLive = true
      try {
        const w = v.w, h = v.h
        // Reset WebGL2 VAO & Three.js state cache BEFORE any Three.js call (ensureTarget / IBL / texture swaps)
        // so battle3's bound R8/R32F textures and empty quad VAO never leak into Three.js render targets.
        gl.bindVertexArray(null)
        renderer.resetState()
        const target = ensureTarget(w, h)
        syncThreeLighting(v)
        syncThreeCamera(v)

        // Gentle 1-item-per-frame trickle so HD texture, remaining weather IBLs & background prewarms never drop a frame
        if (pendingIblWeathers.length > 0 && ++iblTrickleFrame >= 10) {
          iblTrickleFrame = 0
          const warmPreset = pendingIblWeathers.shift()
          if (warmPreset) {
            ibl.update(renderer, {scene: 'terrain', style: 'default', weather: warmPreset})
            scene.environment = ibl.update(renderer, {scene: 'terrain', style: 'default', weather: activeWeather})
          }
        }
        pumpHdTextureSwaps(renderer, lastStepDtMs, 1)
        if (lastStepDtMs <= 18.5 && actors.hasPendingGpuPrewarm() && ++prewarmTrickleFrame >= 6) {
          prewarmTrickleFrame = 0
          actors.pumpGpuPrewarm(renderer, camera, lastStepDtMs, target, false)
        }

        let targetFbo = getTargetFbo(target)
        if (!targetFbo) {
          renderer.initRenderTarget(target)
          targetFbo = getTargetFbo(target)
        }
        if (!targetFbo) {
          restoreBattleGlState(gl)
          return false
        }

        gl.bindVertexArray(null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo)
        bridge.seedThreeTarget(w, h)

        gl.bindVertexArray(null)
        renderer.resetState()
        renderer.setRenderTarget(target)
        actors.withImpactMaterials(simTime, () => {
          renderer.render(scene, camera)
        })

        const colorGlTex = renderer.backend?.get?.(target.texture)?.textureGPU ?? null
        const depthGlTex = renderer.backend?.get?.(target.depthTexture)?.textureGPU ?? null
        const shadowDepthTex = keyLight.shadow.map?.depthTexture ?? null
        const shadowGlTex = shadowDepthTex
          ? renderer.backend?.get?.(shadowDepthTex)?.textureGPU ?? null
          : null
        restoreBattleGlState(gl)
        if (!colorGlTex || !depthGlTex) return false
        tmpInvVp.fromArray(v.matrix).invert()
        if (shadowGlTex) {
          // WebGPURenderer ShadowNode configures hardware compare + LINEAR on depthTexture;
          // temporarily disable compare and switch to NEAREST so WebGL2 sampler2D reads raw [0..1] depth.
          gl.activeTexture(gl.TEXTURE4)
          gl.bindTexture(gl.TEXTURE_2D, shadowGlTex)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
        }
        try {
          bridge.mergeThreeTarget(
            colorGlTex,
            depthGlTex,
            shadowGlTex,
            keyLight.shadow.matrix.elements,
            tmpInvVp.elements,
            shadowTint[0],
            shadowTint[1],
            shadowTint[2],
            w,
            h,
            true,
          )
        } finally {
          if (shadowGlTex) {
            gl.activeTexture(gl.TEXTURE4)
            gl.bindTexture(gl.TEXTURE_2D, shadowGlTex)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
            gl.bindTexture(gl.TEXTURE_2D, null)
            gl.activeTexture(gl.TEXTURE0)
          }
        }
        return true
      } catch (err) {
        console.error('Main menu defense renderOverlay error:', err)
        restoreBattleGlState(gl)
        return false
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      setDeferHdTexturePacks(false)
      session?.dispose()
      session = null
      effects.reset()
      crispVfx.dispose()
      battleLights.dispose()
      actors.dispose()
      ibl.dispose()
      scene.environment = null
      threeTarget?.depthTexture?.dispose()
      threeTarget?.dispose()
      threeTarget = null
      setCompileHooks(renderer, null, null)
      keyLight.shadow.dispose()
      renderer.dispose()
      restoreBattleGlState(gl)
    },
  }
}

export default {createMainMenuDefenseDirector}
