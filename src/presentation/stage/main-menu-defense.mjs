import * as T from 'three'
import {WebGPURenderer} from 'three/webgpu'
import {D, HZ} from '../../domain/shared.ts'
import {ActorLayer} from './actors.mjs'
import {loadCreepImages} from './environment/index.mjs'
export {loadCreepImages}
import {BattlefieldIBL} from './ibl.mjs'
import {Effects} from './feedback.mjs'
import {BattlefieldLightPool} from '../effects/battle-lights.mjs'
import {CrispCombatVfx} from '../effects/crisp-combat-vfx.mjs'
import {VolumeAsset} from '../effects/volume-asset.mjs'
import {RecoveryAura} from '../models/medic/recovery.mjs'
import {Remains} from '../effects/remains.mjs'
import {DeathAccent, deathArtProfile} from '../models/wc3/death-art.mjs'
import {updateBattleWeather} from '../models/weather-coat.mjs'
import {syncStageHemiLight} from '../models/tsl-node-material.mjs'
import {pumpHdTextureSwaps, setDeferHdTexturePacks, setLowVramMode} from '../sc2/shared-textures.ts'
import {graphicsQuality} from '../quality.ts'
import {createRenderTarget, safeCompile, setCompileHooks} from './renderer.mjs'

const EMPTY_SELECTION = new Set()
// PLACEHOLDER_WC3. Only the local cross-faction menu selects this roster.
const UNDEAD_ATTACKERS = ['wc3_uske', 'wc3_ugho', 'wc3_uabo', 'wc3_uskm']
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

export async function createMainMenuDefenseDirector({
  gl,
  glCanvas,
  battle3,
  chunkLoader,
  createMenuDefenseSession,
  attackFaction = 'zerg',
  initialWeather = 'rain',
  emitBattleCue,
  isDisposed,
}) {
  const undead = attackFaction === 'undead'
  // Detect GPU hardware tier using the live WebGL2 context before creating targets or pools
  graphicsQuality.detectDevice({gl})
  let activeQuality = graphicsQuality.profile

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

  // Both rosters start with the mining base. The Worker holds tick zero
  // until the host presents the scene, independent of shader warmup time.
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
  const iblWeatherFor = w => (w === 'wind' ? 'clear' : w)
  gl.bindVertexArray(null)
  renderer.resetState()
  // Pre-bake all 4 distinct weather PMREMs upfront behind the curtain ('wind' shares 'clear')
  // and attach ONE persistent PMREMNode via `ibl.apply()` so runtime weather switches swap
  // only the texture binding without changing `environmentNode.getCacheKey()` or recompiling shaders.
  for (const w of ['clear', 'rain', 'snow', 'sand']) {
    ibl.update(renderer, {scene: 'terrain', style: 'default', weather: w})
  }
  ibl.apply(renderer, scene, {scene: 'terrain', style: 'default', weather: iblWeatherFor(startWeather)})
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
  keyLight.castShadow = Boolean(activeQuality.menuShadows)
  const initShadowSize = Math.max(256, Math.round(activeQuality.menuShadowSize || 1024))
  keyLight.shadow.mapSize.set(initShadowSize, initShadowSize)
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
  actors.sc2?.setPoolLimits?.(activeQuality.livePoolPerKey, activeQuality.livePoolMax)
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
  const pinnedDummies = []
  const applyMenuQuality = snap => {
    if (disposed || !snap) return
    activeQuality = snap.profile
    setLowVramMode(Boolean(activeQuality.lowVram))
    actors.sc2?.setPoolLimits?.(activeQuality.livePoolPerKey, activeQuality.livePoolMax)
    keyLight.castShadow = Boolean(activeQuality.menuShadows)
    const sz = Math.max(256, Math.round(activeQuality.menuShadowSize || 1024))
    if (keyLight.shadow.mapSize.x !== sz || keyLight.shadow.mapSize.y !== sz) {
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose()
        keyLight.shadow.map = null
      }
      keyLight.shadow.mapSize.set(sz, sz)
    }
    if (keyLight.castShadow) keyLight.shadow.needsUpdate = true
  }
  const unsubQuality = graphicsQuality.subscribe(applyMenuQuality)
  const abortLoad = async () => {
    if (!isDisposed?.()) return false
    disposed = true
    unsubQuality?.()
    ;(await sessionPromise)?.dispose()
    for (const d of pinnedDummies) d.dispose?.()
    pinnedDummies.length = 0
    effects.reset()
    crispVfx.dispose()
    battleLights.dispose()
    actors.dispose()
    ibl.dispose()
    scene.environment = null
    scene.environmentNode = null
    threeTarget?.depthTexture?.dispose()
    threeTarget?.dispose()
    threeTarget = null
    keyLight.shadow.dispose()
    renderer.dispose()
    restoreBattleGlState(gl)
    return true
  }

  // Load ALL base economy props (minerals, carry_mineral, bunkers, building-splats, SCVs), HD textures (when not lowVram),
  // AND all combat unit + death models upfront behind the curtain so Frame 1 reveals 100% complete with zero pop-in!
  setLowVramMode(Boolean(activeQuality.lowVram))
  setDeferHdTexturePacks(false)

  const vfxJob = actors.sc2.vfx.ensureMenuLoaded
    ? actors.sc2.vfx.ensureMenuLoaded()
    : actors.sc2.vfx.ensureLoaded()
  const splatJob = actors.sc2.loadBuildingSplats?.() ?? Promise.resolve()
  const economy = ['mineral_field', 'carry_mineral', 'bunker']
  const sc2AllJob = actors.sc2.preloadModels(undead ? economy : [
    ...economy, 'zergling', 'zergling_death', 'zergling_death_fire', 'baneling', 'baneling_ex1_death',
  ])
  if (undead) actors.wcEffects.prepare(UNDEAD_ATTACKERS.map(kind => ({kind})))

  await Promise.all([
    vfxJob,
    splatJob,
    sc2AllJob,
    ...(undead ? UNDEAD_ATTACKERS.map(kind => actors.wc3.load(kind)) : []),
    actors.ensureAuthored('scv'),
    actors.ensureAuthored('firebat'),
    actors.ensureAuthored('medic'),
    actors.ensureAuthored('marine'),
  ])
  await actors.awaitPendingLoads()
  await nextFrame(gl)
  if (await abortLoad()) return null

  if (!undead) {
    actors.sc2.enqueueDeathPrewarm?.('zergling_death', 1, 'sc2_zergling')
    actors.sc2.enqueueDeathPrewarm?.('zergling_death_fire', 1, 'sc2_zergling')
    actors.sc2.enqueueDeathPrewarm?.('baneling_ex1_death', 1, 'sc2_baneling')
  }

  session = await sessionPromise
  if (await abortLoad()) return null

  // --- Real 20 Hz Worker `Frame` Consumer & 60 FPS Pose Interpolator ---
  let previous = new Map()
  let previousNext = new Map()
  let current = []
  let currentTick = 0
  let progressTick = -1
  let frameProgress = 0
  let receivedAt = performance.now()
  let activeWeather = startWeather
  let paused = false
  let prewarmTrickleFrame = 0
  let lastStepDtMs = 16
  let audioLive = false
  let lastViewCx = 468
  let currentBoltFlash = 0
  let liveFlames = 0
  let liveVents = 0
  const posesScratch = []
  const posePool = []
  const terranProxies = []
  const attackerProxies = []
  const minerProxies = []
  const terranProxyPool = []
  const attackerProxyPool = []
  const minerProxyPool = []
  const entitiesScratch = []
  const fxScratch = []
  const prevFirebatModes = new Map()
  const preparedFlames = new WeakSet()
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
    // `rawFrame` is freshly cloned from the Worker; shift coordinates in-place to avoid per-tick GC.
    entitiesScratch.length = 0
    for (let i = 0; i < rawFrame.entities.length; i++) {
      const e = rawFrame.entities[i]
      if (e.kind === 'sc2_command_center') continue
      e.y -= Z_OFFSET
      if (e.liberatorZone) e.liberatorZone.y -= Z_OFFSET
      entitiesScratch.push(e)
    }
    fxScratch.length = 0
    for (let i = 0; i < rawFrame.fx.length; i++) {
      const f = rawFrame.fx[i]
      if (f.y !== undefined) f.y -= Z_OFFSET
      if (f.ty !== undefined) f.ty -= Z_OFFSET
      if (f.subject && f.subject.y !== undefined) f.subject.y -= Z_OFFSET
      fxScratch.push(f)
    }
    const entities = entitiesScratch
    const fx = fxScratch

    // The WC3 corpse and spell layers use the same projected snapshot as
    // living entities, including the peninsula's offset from simulation Y.
    if (undead && rawFrame.corpses) {
      for (const record of rawFrame.corpses) record.y -= Z_OFFSET
    }
    actors.respond(fx, tickTime, undefined, false)
    actors.sync(entities, rawFrame.upgrades, tickTime, undead ? rawFrame : undefined)

    // The two nozzles carry per-suit node uniforms. Prepare each new
    // pair as its owner leaves the base, before several suits ignite
    // together. A detached proxy never changes the actor's visible pose.
    if (threeTarget && !paused) {
      for (const e of entities) {
        if (e.kind !== 'firebat') continue
        const body = actors.actors.get(e.id)?.body
        if (!body || preparedFlames.has(body)) continue
        preparedFlames.add(body)
        const pair = new T.Group()
        body.root.traverse(mesh => {
          if (!mesh.isMesh || !mesh.name.startsWith('Plume_')) return
          const proxy = new T.Mesh(mesh.geometry, mesh.material)
          proxy.frustumCulled = false
          pair.add(proxy)
        })
        if (pair.children.length) void safeCompile(renderer, pair, camera, scene, threeTarget)
      }
    }

    for (const f of fx) {
      if (f.type === 'spell') {
        actors.emitSpell(f, tickTime)
        continue
      }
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
        } else if (f.team === 1 && !undead && audioLive && emitBattleCue) {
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
            if (isExplosive && !undead) {
              emitBattleCue('baneling_burst', worldToPan(f.x))
            } else if (f.cause === 'fire' || f.deathType === 'fire') {
              if (!undead) emitBattleCue('zerg_death', worldToPan(f.x))
              emitBattleCue('death_fire', worldToPan(f.x))
              emitBattleCue('flame_impact', worldToPan(f.x))
            } else if (!undead) {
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
          if (undead) continue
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

    previousNext.clear()
    for (let i = 0; i < current.length; i++) {
      const e = current[i]
      previousNext.set(e.id, e)
    }
    const swapPrev = previous
    previous = previousNext
    previousNext = swapPrev
    current = entities.slice()
    currentTick = rawFrame.tick
    if (rawFrame.tick !== progressTick || rawFrame.tick === 0) {
      frameProgress = 0
    }
    progressTick = rawFrame.tick
    receivedAt = nowMs
  }

  // Warm the opening base and miners. Reinforcements are prepared offscreen below.
  acceptFrame = applyWorkerFrame
  if (pendingFrames.length > 0) {
    const latest = pendingFrames[pendingFrames.length - 1]
    pendingFrames = []
    applyWorkerFrame(latest)
    if (undead) await actors.wc3.awaitLivePendingLoads()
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

    // Align keyLight to real diagonal battle sun so both color AND shadow passes warm accurately.
    keyLight.target.position.set(670, 0, -5)
    keyLight.position.set(670 - 0.52 * 1650, 0.78 * 1650, -5 - 0.34 * 1650)
    keyLight.updateMatrixWorld(true)
    keyLight.target.updateMatrixWorld(true)

    // Prewarm volumetric Rupture shaders + aggressive batch SC2 texture/live/death prewarm behind the curtain
    gl.bindVertexArray(null)
    renderer.resetState()
    await actors.prewarmVolume?.(renderer, camera, warmTarget)
    await nextFrame(gl)
    if (await abortLoad()) return null

    for (let slice = 0; slice < 24 && actors.sc2?.hasPendingGpuPrewarm?.(); slice++) {
      gl.bindVertexArray(null)
      renderer.resetState()
      actors.sc2.pumpGpuPrewarm(renderer, scene, camera, 0, warmTarget, true)
      await nextFrame(gl)
      if (await abortLoad()) return null
    }

    // Drain ALL remaining authored ability (`firebat`, `medic`, `marine`), `Remains`, and SC2 death prewarms behind the curtain
    for (let slice = 0; slice < 48 && actors.hasPendingGpuPrewarm(); slice++) {
      gl.bindVertexArray(null)
      renderer.resetState()
      actors.pumpGpuPrewarm(renderer, camera, 6, warmTarget, false)
      await nextFrame(gl)
      if (await abortLoad()) return null
    }

    // Warm both passes for the reinforcements before they reach the ramp.
    const holder = new T.Group()
    holder.position.set(625, 0, 0)
    const recycleSc2Dummies = []
    const undeadDummies = []
    if (undead) {
      for (const [index, kind] of UNDEAD_ATTACKERS.entries()) {
        // Always use an isolated rig: the live force may already include
        // this kind when its two casualty material variants are prepared.
        const body = actors.wc3.create(kind, 1, {id: 990010 + index, kind, team: 1, moving: true, x: 625, y: 0})
        holder.add(body.root)
        undeadDummies.push(body)
        pinnedDummies.push(body)
      }
      // Wc3Body mounts a skeleton in a resolved load() callback even on
      // cache hits. Let those callbacks run before traversal and compilation.
      await actors.wc3.awaitLivePendingLoads()
      if (await abortLoad()) return null
    } else {
      const zDummy = actors.sc2.create('zergling', 'sc2_zergling', 1, 990001)
      if (zDummy) { recycleSc2Dummies.push(zDummy); holder.add(zDummy.root) }
      const baneDummy = actors.sc2.create('baneling', 'sc2_baneling', 1, 990004)
      if (baneDummy) { recycleSc2Dummies.push(baneDummy); holder.add(baneDummy.root) }
    }
    const carryDummy = actors.sc2.create('carry_mineral', 'sc2_mineral', 0, 990005)
    if (carryDummy) { pinnedDummies.push(carryDummy); holder.add(carryDummy.root) }
    const warmAura = new RecoveryAura()
    warmAura.root.visible = true
    warmAura.update(0.25, 34, 14)
    pinnedDummies.push(warmAura)
    holder.add(warmAura.root)
    const fbDummy = actors.firebat?.create('firebat', 0)
    if (fbDummy) {
      renderer.initTexture(actors.volume.field)
      fbDummy.update({id: 990002, x: 0, y: 0, moving: false, firebat: {mode: 'push', heat: 0.65, yaw: 0, timer: 0}}, 0.24)
      fbDummy.update(
        {id: 990002, x: 0, y: 0, moving: false, firebat: {mode: 'vent', heat: 0.85, yaw: 0, timer: 1.5}},
        0.34,
        () => ({x: 1, z: 0, gust: 0.85}),
      )
      pinnedDummies.push(fbDummy)
      holder.add(fbDummy.root)
    }
    // Also mount a walking Firebat so `FirebatForefeet` (+2 toe bone skeleton variant) compiles upfront!
    const fbWalkDummy = actors.firebat?.create('firebat', 0)
    if (fbWalkDummy) {
      fbWalkDummy.update({id: 990006, x: 0, y: 0, moving: true, firebat: {mode: 'idle', heat: 0, yaw: 0, timer: 0}}, 0.1)
      fbWalkDummy.update({id: 990006, x: 10, y: 0, moving: true, firebat: {mode: 'idle', heat: 0, yaw: 0, timer: 0}}, 0.25)
      pinnedDummies.push(fbWalkDummy)
      holder.add(fbWalkDummy.root)
    }
    const medDummy = actors.medic?.create(0)
    if (medDummy) {
      medDummy.update({id: 990003, x: 0, y: 0, moving: false, healingTarget: 2}, 0.25)
      medDummy.link(new T.Vector3(18, 16, 0), 10, 0.25)
      pinnedDummies.push(medDummy)
      holder.add(medDummy.root)
    }
    const marDummy = actors.marine?.create('marine', 0)
    if (marDummy) {
      const flashMesh = marDummy.root.getObjectByName('RifleFlash')
      if (flashMesh) flashMesh.visible = true
      pinnedDummies.push(marDummy)
      holder.add(marDummy.root)
    }
    // Temporarily mount one pre-built death root per Zerg death rig so BOTH dissolve color AND
    // alpha-tested shadow depth shaders compile behind the curtain instead of at first kill!
    const warmDeathRoots = actors.sc2.peekReadyDeathRoots?.() ?? []
    for (const dr of warmDeathRoots) {
      dr.visible = true
      holder.add(dr)
    }
    if (undead) {
      // These effects normally appear only when the first wave reaches
      // the ramp. Draw them on the private target, never on the live field.
      const skeleton = undeadDummies[0]
      const accent = new DeathAccent(skeleton, {subject: skeleton.entity},
        deathArtProfile(skeleton.spec, 'normal', false), new T.Vector3(0, 16, 0), 0)
      accent.update(.08)
      pinnedDummies.push(accent)
      const impact = {type:'hit', x:625, y:0, subject:skeleton.entity, hitElement:'death'}
      actors.wcEffects.contact(impact, 0, 32)
      actors.wcEffects.draw(.08)
      actors.impacts.emit('sparks', impact, 14, 32, 1, 0, 0)
      actors.impacts.emit('ichor', impact, 14, 32, 2, 0, 0)
      actors.impacts.draw(.05)
    }
    holder.traverse(n => {
      if (n.isMesh) n.frustumCulled = false
    })
    scene.add(holder)

    // Emit 1 sample Gauss ribbon + CrispCombatVfx detonation + SC2 explosion into `scene` for the
    // behind-the-curtain warmup render so combat VFX & instanced spark/wave shaders compile upfront!
    effects.add({type: 'shot', team: 0, style: 'gauss', x: 600, y: 0, tx: 720, ty: 0}, 0)
    // Exercise the live muzzle, textured tracer and brass casing path as
    // well as the generic gauss ribbon. No audio callback is active here.
    effects.add({type:'shot', team:0, weaponEffect:'GuassRifle', x:600, y:0, tx:720, ty:0}, .05)
    effects.draw(0.02)
    crispVfx.emitDetonation(625, 2, 0, 1.0, 'orange', 1, 0.05)
    crispVfx.draw(0.10)
    actors.sc2.vfx.emitHeroExplosion(scene, 625, 4, 0, 1.0, 'orange', 1, 0.05)
    actors.sc2.vfx.draw(0.10)

    gl.bindVertexArray(null)
    renderer.resetState()
    await safeCompile(renderer, scene, camera, scene, warmTarget)

    // Execute one real color + keyLight.shadow render pass into warmTarget so WebGL2 compiles & links
    // EVERY shadow-pass depth shader + dissolve/VFX shader before Frame 1.
    gl.bindVertexArray(null)
    renderer.resetState()
    renderer.setRenderTarget(warmTarget)
    renderer.clear(true, true, false)
    actors.withImpactMaterials(simTime, () => {
      renderer.render(scene, camera)
    })

    // Warm both WC3 casualty variants in the same lighting, shadow and
    // target format as the field. Keep the offscreen materials pinned:
    // returning them immediately to the reuse pool changes their node keys
    // before the first live death. Only detached replicas are modified.
    async function warmLosses(losses) {
      if (!losses.length) return
      try {
        if (undead) await safeCompile(renderer, holder, camera, scene, warmTarget)
        if (isDisposed?.()) return
        gl.bindVertexArray(null)
        renderer.resetState()
        renderer.setRenderTarget(warmTarget)
        renderer.clear(true, true, false)
        renderer.render(scene, camera)
      } finally {
        for (const loss of losses) {
          for (const {mesh, live, depth} of loss.bindings) {
            mesh.material = live
            mesh.customDepthMaterial = depth
          }
          loss.bindings.length = 0
          pinnedDummies.push(loss)
        }
      }
    }
    if (undead) {
      await warmLosses(undeadDummies.map(body => new Remains(body.rig ?? body.root, false, undefined, true)))
      if (await abortLoad()) return null
    }
    const fallen = [fbDummy, medDummy, marDummy].filter(body => body?.root)
      .map(body => new Remains(body.root, false, undefined, false))
    for (const body of undeadDummies) fallen.push(new Remains(body.rig ?? body.root, true))
    await warmLosses(fallen)
    if (await abortLoad()) return null

    renderer.setRenderTarget(warmTarget)
    renderer.clear(true, true, false)
    renderer.setRenderTarget(null)

    effects.reset()
    crispVfx.reset()
    battleLights.reset()
    if (undead) {
      actors.impacts.reset()
      actors.wcEffects.reset()
    }
    // Retire the offscreen explosion before the first peaceful mining frame.
    actors.sc2.vfx.reset()
    for (const dr of warmDeathRoots) holder.remove(dr)
    scene.remove(holder)
    holder.clear()
    // Recycling `zDummy` & `baneDummy` via `.dispose()` returns them directly into `actors.sc2.#liveActorPool`;
    // `pinnedDummies` (Firebat/Medic/Marine) stay alive offscreen until director teardown so WebGL2 never evicts their programs.
    for (const d of recycleSc2Dummies) d.dispose?.()
    // Pre-seed live SC2 unit pool so endless Zerg waves spawn in O(1) with zero SkeletonUtils.clone hitches!
    if (!undead) {
      actors.sc2.prewarmLivePool?.('zergling', 'sc2_zergling', 1, activeQuality.menuZerglingPool)
      actors.sc2.prewarmLivePool?.('baneling', 'sc2_baneling', 1, activeQuality.menuBanelingPool)
    }

    await nextFrame(gl)
    if (await abortLoad()) return null
  }

  let clockReleased = false

  const tmpBlend = new T.Color()
  const tmpBaseSky = new T.Color()
  const tmpBaseGround = new T.Color()
  const tmpBaseKey = new T.Color()
  const tmpSkyAcc = new T.Color()
  const tmpGroundAcc = new T.Color()
  const tmpKeyAcc = new T.Color()
  const tmpInvVp = new T.Matrix4()
  const shadowTint = [0.36, 0.41, 0.50]
  function syncThreeLighting(v) {
    const weather = activeWeather
    const mw = v.menuWeatherBlend
    const wRain = mw ? mw.rain : (weather === 'rain' ? 1 : 0)
    const wSnow = mw ? mw.snow : (weather === 'snow' ? 1 : 0)
    const wSand = mw ? mw.sand : (weather === 'sand' ? 1 : 0)
    const wClear = Math.max(0, 1 - wRain - wSnow - wSand)
    const transitioning = Boolean(mw?.transitioning)
    const weatherBlend = {
      weights: {clear: wClear, rain: wRain, snow: wSnow, sand: wSand, wind: 0},
      rain: wRain,
      snow: wSnow,
      sand: wSand,
      thunder: v.thunderIntensity ?? 0,
      surfaceWet: mw ? mw.wet : wRain,
      arid: wSand,
      windStrength: v.envWind?.[2] ?? 2.0,
      windDirection: 164,
      transitioning,
    }
    ibl.apply(renderer, scene, {scene: 'terrain', style: 'default', weather: iblWeatherFor(weather), weatherBlend})
    updateBattleWeather({scene: 'terrain', weather, weatherBlend}, (mw ? mw.snowCover : wSnow) * 0.85)

    const lx = v.light[0], ly = v.light[1], lz = v.light[2]
    const focusX = 670, focusZ = -5
    keyLight.target.position.set(focusX, 0, focusZ)
    keyLight.position.set(focusX + lx * 1650, ly * 1650, focusZ + lz * 1650)
    keyLight.updateMatrixWorld(true)
    keyLight.target.updateMatrixWorld(true)

    let boltFlash = 0
    const thunderAmt = v.thunderIntensity ?? (wRain * 0.92)
    if (thunderAmt > 0.005) {
      if (typeof battle3.stormFlash === 'function') {
        boltFlash = battle3.stormFlash(v.t ?? simTime, thunderAmt)
      } else {
        const phase = ((simTime + 16.166667) % 12) - 6
        if (phase > -0.085 && phase < 0.37) {
          const s0 = T.MathUtils.smoothstep(phase, -0.085, 0)
          const s1 = 1 - T.MathUtils.smoothstep(phase, 0.008, 0.37)
          boltFlash = s0 * s1 * thunderAmt
        }
      }
    }
    currentBoltFlash = boltFlash

    tmpBaseSky.setHex(0xaec8e2)
    tmpBaseGround.setHex(0x5c6058)
    tmpBaseKey.setHex(0xffe2ba)
    rimLight.color.setHex(0xbadfff)

    tmpSkyAcc.copy(tmpBaseSky).multiplyScalar(wClear)
    tmpGroundAcc.copy(tmpBaseGround).multiplyScalar(wClear)
    tmpKeyAcc.copy(tmpBaseKey).multiplyScalar(wClear)
    let st0 = 0.36 * wClear, st1 = 0.41 * wClear, st2 = 0.50 * wClear

    if (wSnow > 0) {
      tmpSkyAcc.add(tmpBlend.copy(tmpBaseSky).lerp(skyLight.color.setHex(0xd4eaff), 0.58).multiplyScalar(wSnow))
      tmpGroundAcc.add(tmpBlend.copy(tmpBaseGround).lerp(skyLight.groundColor.setHex(0x95aac0), 0.62).multiplyScalar(wSnow))
      tmpKeyAcc.add(tmpBlend.copy(tmpBaseKey).lerp(keyLight.color.setHex(0xfff4e7), 0.50).multiplyScalar(wSnow))
      st0 += 0.42 * wSnow; st1 += 0.49 * wSnow; st2 += 0.60 * wSnow
    }
    if (wRain > 0) {
      tmpSkyAcc.add(tmpBlend.copy(tmpBaseSky).lerp(skyLight.color.setHex(0x819bad), 0.68).multiplyScalar(wRain))
      tmpGroundAcc.add(tmpBlend.copy(tmpBaseGround).multiplyScalar(0.82 * wRain))
      tmpKeyAcc.add(tmpBlend.copy(tmpBaseKey).lerp(keyLight.color.setHex(0xd9e8f2), 0.70).multiplyScalar(wRain))
      const flashK = Math.min(1, boltFlash * 0.85)
      st0 += (0.54 - 0.24 * flashK) * wRain
      st1 += (0.58 - 0.22 * flashK) * wRain
      st2 += (0.65 - 0.19 * flashK) * wRain
    }
    if (wSand > 0) {
      tmpSkyAcc.add(tmpBlend.copy(tmpBaseSky).lerp(skyLight.color.setHex(0xcab08c), 0.48).multiplyScalar(wSand))
      tmpGroundAcc.add(tmpBlend.copy(tmpBaseGround).lerp(skyLight.groundColor.setHex(0x8b6742), 0.55).multiplyScalar(wSand))
      tmpKeyAcc.add(tmpBlend.copy(tmpBaseKey).lerp(keyLight.color.setHex(0xffd7a0), 0.50).multiplyScalar(wSand))
      st0 += 0.48 * wSand; st1 += 0.45 * wSand; st2 += 0.42 * wSand
    }
    skyLight.color.copy(tmpSkyAcc)
    skyLight.groundColor.copy(tmpGroundAcc)
    keyLight.color.copy(tmpKeyAcc)
    shadowTint[0] = st0; shadowTint[1] = st1; shadowTint[2] = st2

    skyLight.intensity = 1.44 * (wClear + wSand) + 1.36 * wRain + 1.64 * wSnow
    keyLight.intensity = (2.48 * (1 - wRain) + 1.74 * wRain) + boltFlash * 3.8
    rimLight.intensity = 0.90 * (1 - wRain) + 0.58 * wRain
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
    bioLevel: undead ? 0 : 0.90,
    bioLive: !undead,
    bioHealth: undead ? 0 : 1,
  }

  function updateSceneBridge(poses) {
    for (let i = bridgeFx.length - 1; i >= 0; i--) {
      const f = bridgeFx[i]
      f.age = simTime - f.bornAt
      if (f.age > f.life + 0.4) bridgeFx.splice(i, 1)
    }

    terranProxies.length = 0
    attackerProxies.length = 0
    minerProxies.length = 0
    let tIdx = 0, zIdx = 0, mIdx = 0
    for (let i = 0; i < poses.length; i++) {
      const e = poses[i]
      if (e.hp <= 0) continue
      if (e.kind === 'sc2_scv') {
        let m = minerProxyPool[mIdx]
        if (!m) minerProxyPool[mIdx] = m = {id: 0, x: 0, z: 0}
        m.id = e.id; m.x = e.x; m.z = e.y
        minerProxies.push(m)
        mIdx++
      } else if (e.team === 0 && !D[e.kind]?.building) {
        let p = terranProxyPool[tIdx]
        if (!p) terranProxyPool[tIdx] = p = {id: 0, x: 0, y: 0, hp: 0, max: 0, kind: 8}
        p.id = e.id; p.x = e.x; p.y = battle3.backY(e.y)
        p.hp = e.hp; p.max = e.maxHp; p.kind = e.kind === 'sc2_siege_tank_sieged' ? 1 : 8
        terranProxies.push(p)
        tIdx++
      } else if (e.team === 1 && !D[e.kind]?.building) {
        let p = attackerProxyPool[zIdx]
        if (!p) attackerProxyPool[zIdx] = p = {id: 0, x: 0, y: 0, hp: 0, max: 0, kind: null}
        p.id = e.id; p.x = e.x; p.y = battle3.backY(e.y)
        p.hp = e.hp; p.max = e.maxHp; p.kind = null
        attackerProxies.push(p)
        zIdx++
      }
    }

    sceneBridge.t = simTime
    sceneBridge.squads[0] = terranProxies
    sceneBridge.foes = attackerProxies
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
    // Only the detached opening view uses this path. Retire its skeletons
    // in small groups without pausing or disposing the table's worker.
    releaseActorsSlice() {
      if (disposed || !paused) return true
      const until = performance.now() + 2
      for (const id of actors.actors.keys()) {
        actors.remove(id)
        if (performance.now() >= until) return false
      }
      while (pinnedDummies.length) {
        pinnedDummies.pop().dispose?.()
        if (performance.now() >= until) return false
      }
      return true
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

      posesScratch.length = 0
      let poolIdx = 0
      for (let i = 0; i < current.length; i++) {
        const e = current[i]
        const prev = previous.get(e.id)
        if (!prev || !e.moving || t >= 1) {
          posesScratch.push(e)
        } else {
          let dst = posePool[poolIdx]
          if (!dst) posePool[poolIdx] = dst = {}
          Object.assign(dst, e)
          dst.x = prev.x + (e.x - prev.x) * t
          dst.y = prev.y + (e.y - prev.y) * t
          posesScratch.push(dst)
          poolIdx++
        }
      }
      const poses = posesScratch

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
        const needsTargetResize = !threeTarget || targetW !== Math.max(2, w | 0) || targetH !== Math.max(2, h | 0)
        const needsPrewarmTick = lastStepDtMs <= 12 && actors.hasPendingGpuPrewarm() && ++prewarmTrickleFrame >= 6
        if (needsTargetResize || needsPrewarmTick) {
          gl.bindVertexArray(null)
          renderer.resetState()
        }
        const target = ensureTarget(w, h)
        syncThreeLighting(v)
        syncThreeCamera(v)

        if (needsPrewarmTick) {
          prewarmTrickleFrame = 0
          actors.pumpGpuPrewarm(renderer, camera, lastStepDtMs, target, false)
        }

        let targetFbo = getTargetFbo(target)
        if (!targetFbo) {
          gl.bindVertexArray(null)
          renderer.resetState()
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
        pumpHdTextureSwaps(renderer, lastStepDtMs, 1)
        renderer.setRenderTarget(target)
        actors.withImpactMaterials(simTime, () => {
          renderer.render(scene, camera)
        })

        const colorGlTex = renderer.backend?.get?.(target.texture)?.textureGPU ?? null
        const depthGlTex = renderer.backend?.get?.(target.depthTexture)?.textureGPU ?? null
        const shadowDepthTex = keyLight.castShadow ? (keyLight.shadow.map?.depthTexture ?? null) : null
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
      unsubQuality?.()
      setDeferHdTexturePacks(false)
      session?.dispose()
      session = null
      for (const d of pinnedDummies) d.dispose?.()
      pinnedDummies.length = 0
      effects.reset()
      crispVfx.dispose()
      battleLights.dispose()
      actors.dispose()
      ibl.dispose()
      scene.environment = null
      scene.environmentNode = null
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
