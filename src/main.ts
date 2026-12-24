import {MenuMusic, type MenuWeatherId} from './platform/bgm.ts'
import type {BattleAudio, AmbienceWeatherId} from './platform/battle-audio.ts'
import {MenuBattleAudio} from './platform/menu-battle-audio.ts'
import {MenuDefenseMatch} from './platform/menu-defense-match.ts'
import {Sound} from './platform/sound.ts'
import {UIManager, type UIPageId, type UISoundCue} from './presentation/ui/index.ts'
import type {BattleLoaderOverlay, BattleLoaderView} from './presentation/ui/shared/battle-loader-overlay.ts'
import {whenV19FoundryReady, whenV19PlatesReady} from './presentation/ui/shared/v19-foundry.ts'
import {VERSUS_TARGETS} from './presentation/ui/registry.ts'
import {chunkLoader, runtimeAssetLoader, type PreloadSnapshot} from './platform/chunk-loader.ts'
import {
  TechTreeStreamDirector,
  readStoredAssetLoadMode,
  resolveFullClientTargets,
  resolveMatchAssetPlan,
  resolveSilentBackgroundQueue,
  writeStoredAssetLoadMode,
  type AssetLoadMode,
  type AuthoredUnitKey,
} from './platform/asset-packs.ts'
import type {
  AiDebugAction, AiProfile, Entity, Frame, GmSceneCommand, HotkeyPreset, Kind, MapId, Pos,
  DamageKind, DeathType, RosterMode, Scenario, SkinMode, VoiceLang,
  Sc2Race, DebugInfantry,
} from './domain/shared.ts'
import type {LocalData} from './domain/field-layout.ts'
import type {ConsoleView} from './presentation/console.ts'

const HOTKEY_STORAGE_KEY = 'sc3.hotkeyPreset'
const TUTORIAL_STORAGE_KEY = 'sc3.tutorialDismissed'

const RACE_NAMES: Record<Sc2Race, string> = {
  terran: '人类',
  zerg: '异虫',
  protoss: '星灵',
}

const MAP_TITLES: Record<MapId, string> = {
  lab: '地貌测试 · 丛林与工业区',
  ashes: '灰烬之地 · 战术训练场',
  coastal: '断潮矿湾 · 海岸演练',
  storm: '风暴矿脊 · 四高台',
  training: '断层前线 · 原训练矿区',
  local: '本地自定义地图',
}

function readStoredHotkeyPreset(urlOverride: string | null): HotkeyPreset {
  if (urlOverride === 'standard' || urlOverride === 'grid') return urlOverride
  try {
    const saved = localStorage.getItem(HOTKEY_STORAGE_KEY)
    if (saved === 'standard' || saved === 'grid') return saved
  } catch { /* sandboxed browser storage */ }
  return 'grid'
}

function writeStoredHotkeyPreset(preset: HotkeyPreset): void {
  try { localStorage.setItem(HOTKEY_STORAGE_KEY, preset) } catch { /* sandboxed browser storage */ }
}

let _cachedSoftwareGl: boolean | undefined
function detectSoftwareWebGl(): boolean {
  if (_cachedSoftwareGl !== undefined) return _cachedSoftwareGl
  try {
    const probe = document.createElement('canvas')
    probe.width = 1
    probe.height = 1
    const gl = probe.getContext('webgl2') || probe.getContext('webgl')
    if (!gl) {
      _cachedSoftwareGl = false
      return false
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    _cachedSoftwareGl = /swiftshader|llvmpipe|software/i.test(name)
  } catch {
    _cachedSoftwareGl = false
  }
  return _cachedSoftwareGl
}

const loading = document.getElementById('loading')!
function fail(message: string) {
  loading.hidden = false
  loading.textContent = '训练场加载失败，请使用支持 WebGPU 或 WebGL 2 的桌面浏览器。' + message
}

type HangarHostLike = {
  resize(): void
  draw(args: unknown): void
  prepareRace(playerRace: Sc2Race): Promise<void>
  takeHangar?(): any
  takeRenderer(): any
  dispose(): void
}

type BattleRuntime = {
  stage: any
  match: any
  voices: any
  session: any
  desk: any
  input: any
  hud: any
  exhaust: {unlock(): void, update(units: unknown[], muted: boolean, tail?: number): void}
  playAt: (name: string, point: Pos, opts?: {rate?: number, delay?: number, offset?: number, ownerId?: number, fieldShooter?: boolean, maxDuration?: number}) => void
  state: () => ConsoleView
}

async function boot() {
  document.title = '星际争霸：灰潮回响 · StarCraft: Ashen Echoes'
  const visual = new URLSearchParams(location.search)
  if (visual.get('mode') === 'frontier-defense') {
    const [{startFrontier}, {FrontierMatch}, frontier] = await Promise.all([
      import('./presentation/stage/frontier-runtime.mjs'),
      import('./platform/frontier-match.ts'),
      import('./domain/frontier-economy.ts'),
    ])
    await startFrontier({
      arena: document.querySelector<HTMLCanvasElement>('#arena')!,
      labels: document.querySelector<HTMLCanvasElement>('#labels')!,
      host: document.getElementById('hud')!,
      loading,
      chunkLoader,
      defs: frontier.BUILD_DEFS,
      previewPlacement: frontier.canPlaceFrontier,
      snapBuildPoint: frontier.snapBuildPoint,
      wallLinePoints: frontier.wallLinePoints,
      map: frontier.FRONTIER_TERRAIN_MAP,
      origin: frontier.FRONTIER_TERRAIN_ORIGIN,
      mapWidth: frontier.FRONTIER_MAP_WIDTH,
      mapHeight: frontier.FRONTIER_MAP_HEIGHT,
      createMatch: FrontierMatch.create,
    })
    return
  }
  const manual = visual.get('test') === '1'
  const requestedScenario = visual.get('scenario')
  let curScenario: Scenario = requestedScenario === 'classic' || requestedScenario === 'training' || requestedScenario === 'sc2'
    ? requestedScenario
    : (manual ? 'training' : 'sc2')
  let curRoster: RosterMode = visual.get('roster') === 'sc2' ? 'sc2' : 'custom'
  let curSkin: SkinMode = visual.get('skin') === 'sc2' ? 'sc2' : (curRoster === 'sc2' ? 'sc2' : 'custom')
  let curLang: VoiceLang = visual.get('lang') === 'en' ? 'en' : 'zh'
  let curHotkeyPreset: HotkeyPreset = readStoredHotkeyPreset(visual.get('hotkeys'))
  let curAssetLoadMode: AssetLoadMode = readStoredAssetLoadMode(visual.get('loadMode'))
  const reqRace = visual.get('race')
  let curPlayerRace: Sc2Race = reqRace === 'zerg' || reqRace === 'protoss' ? reqRace : 'terran'
  const reqAiRace = visual.get('ai')
  let curAiRace: Sc2Race = reqAiRace === 'zerg' || reqAiRace === 'protoss' ? reqAiRace : 'terran'
  let curAiProfile: AiProfile = reqAiRace === 'none' || visual.get('quick') === '1' ? 'none' : 'full'
  let curMuted = false

  const requested = visual.get('map')
  const defaultMap: MapId = manual ? 'training' : 'ashes'
  const initialMap: MapId =
    requested === 'storm' || requested === 'coastal' || requested === 'ashes' || requested === 'training'
      ? requested
      : defaultMap
  const startsWhitebox = (m: MapId) => visual.get('scene') === 'whitebox' ||
    (manual && m === 'training' && visual.get('scene') !== 'terrain')
  const requestedStyle = (() => {
    const s = visual.get('style')
    return s && ['original', 'tree', 'road', 'jungle', 'badlands', 'orbital', 'facility', 'volcanic', 'desert', 'glacier', 'twilight'].includes(s)
      ? s
      : undefined
  })()

  const arena = document.querySelector<HTMLCanvasElement>('#arena')!
  const hudHost = document.getElementById('hud')!
  let battleLoader: BattleLoaderOverlay | undefined
  let battleLoaderJob: Promise<BattleLoaderOverlay> | undefined
  const ensureBattleLoader = (): Promise<BattleLoaderOverlay> => {
    if (battleLoader) return Promise.resolve(battleLoader)
    battleLoaderJob ??= import('./presentation/ui/shared/battle-loader-overlay.ts').then(mod => {
      battleLoader = new mod.BattleLoaderOverlay(document.body)
      return battleLoader
    })
    return battleLoaderJob
  }

  let uiManager: UIManager | undefined
  let battle: BattleRuntime | undefined
  let battleInitJob: Promise<BattleRuntime> | undefined
  let hangarHost: HangarHostLike | undefined
  let hangarInitJob: Promise<HangarHostLike> | undefined
  let transitioningRealm = false

  let idleWarmTimer = 0
  let lastRenderDtMs = 16
  let outOfGameBootSettled = false
  let activePrefetchSig = ''
  const techStreamDirector = new TechTreeStreamDirector()
  let fullCacheActive = false
  let fullCachePct = 0

  let pendingLayout: LocalData | undefined
  let activeLayout: LocalData | undefined
  let pendingLocalName = ''
  // Optional single-match sparring pair in the existing training field.
  const marauderPreview = visual.get('marauder')
  const erosionSolo = marauderPreview === 'erosion-solo'
  const podPair = erosionSolo || marauderPreview === 'erosion' || marauderPreview === 'adjacency' || marauderPreview === 'duel'
  const missileDuel = (podPair || visual.get('anvil') === 'duel') && curRoster === 'custom' &&
    curScenario === 'sc2' && curPlayerRace === 'terran' && visual.get('map') === 'training'
  let previewDrop: DebugInfantry | undefined
  let firstFrameWaiters: Array<() => void> = []

  const directKeys = ['map', 'scene', 'weather', 'creep', 'fog', 'maps', 'overview', 'direct', 'scenario', 'race', 'ai', 'quick']
  if (!manual && visual.get('menu') !== '1' && visual.get('overview') !== '1') {
    if (visual.get('medic') === '1') previewDrop = 'medic'
    else if (visual.get('ghost') === '1' && curScenario === 'sc2' && curPlayerRace === 'terran') previewDrop = 'sc2_ghost'
    else if (visual.get('reaper') === '1' && curScenario === 'sc2' && curPlayerRace === 'terran') previewDrop = 'sc2_reaper'
    else if (curScenario === 'sc2' && curPlayerRace === 'terran' &&
      (missileDuel || marauderPreview === '1' || marauderPreview === 'mirror')) previewDrop = 'sc2_marauder'
  }
  let marinePortraitPreview = !manual && !previewDrop && curScenario === 'sc2' && curPlayerRace === 'terran' &&
    visual.get('portrait') === 'marine' && visual.get('menu') !== '1' && visual.get('overview') !== '1'
  const openMenu = visual.get('menu') === '1' || (!manual && !previewDrop && !marinePortraitPreview && !directKeys.some(k => visual.has(k)))
  const initialPage: UIPageId = openMenu ? 'main-menu' : 'battle'

  let lockTimer = 0
  const sound = new Sound()
  sound.bindSc2Sfx(chunkLoader)
  let battleAudio: BattleAudio | undefined
  let battleAudioJob: Promise<BattleAudio> | undefined
  let battleAudioUnlocked = false
  const ensureBattleAudio = (): Promise<BattleAudio> => {
    if (battleAudio) return Promise.resolve(battleAudio)
    battleAudioJob ??= import('./platform/battle-audio.ts').then(mod => {
      const inst = new mod.BattleAudio(chunkLoader)
      inst.mute(battle ? battle.session.muted : curMuted)
      inst.setHidden(document.hidden)
      if (battleAudioUnlocked) inst.unlock()
      battleAudio = inst
      return inst
    })
    return battleAudioJob
  }
  const menuBattleAudio = new MenuBattleAudio(chunkLoader)
  sound.onAdvisorSpeak = () => battleAudio?.duckMusic(2.4)
  sound.outcomeHandler = win => (
    battle?.session.scenario === 'sc2' && battleAudio
      ? battleAudio.playOutcomeStinger(battle.session.playerRace, win)
      : false
  )
  const bgm = new MenuMusic(chunkLoader, locked => {
    window.clearTimeout(lockTimer)
    if (locked) {
      uiManager?.patchState({bgmLocked: true})
    } else {
      lockTimer = window.setTimeout(() => uiManager?.patchState({bgmLocked: false}), 50)
    }
  })
  const unlock = () => {
    battleAudioUnlocked = true
    sound.unlock()
    battle?.exhaust.unlock()
    bgm.unlock()
    battleAudio?.unlock()
    menuBattleAudio.unlock()
  }
  for (const evt of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'keydown'] as const) {
    window.addEventListener(evt, unlock, true)
  }

  function isNetworkSaveDataEnabled(): boolean {
    if (!/^https?:$/i.test(location.protocol)) return false
    const conn = (navigator as {connection?: {saveData?: boolean}}).connection
    return Boolean(conn?.saveData)
  }

  function cancelOutOfGamePrewarm(): void {
    window.clearTimeout(idleWarmTimer)
    idleWarmTimer = 0
  }

  const unbindPrefetchProgress = runtimeAssetLoader.onPrefetchProgress(snap => {
    if (fullCacheActive) {
      if (snap.totalBytes > 0) {
        fullCachePct = Math.min(100, Math.round((snap.cachedBytes / snap.totalBytes) * 100))
      }
      if (!snap.paused && snap.totalFiles > 0 && snap.remainingFiles === 0 && snap.inFlightFiles === 0) {
        fullCacheActive = false
        fullCachePct = 100
      }
    }
    if (uiManager?.sharedState.settingsOpen) {
      uiManager.patchState({})
    }
  })

  /**
   * Dedicated Background-Worker Silent Prefetch Director:
   * Starts right after Main Menu renders its first 3D frame and keeps streaming assets
   * off-main-thread straight into CacheStorage across Main Menu, Campaign, and Versus Lobby
   * (zero <script> execution, zero ImageBitmap RAM inflation, automatic re-prioritization on race/map change,
   * and instant handoff / yield when a blocking match load begins).
   */
  function scheduleOutOfGamePrewarm(delayMs = 160): void {
    if (manual || !outOfGameBootSettled) return
    cancelOutOfGamePrewarm()
    if (transitioningRealm || (battle && !battle.desk.shelled)) return
    idleWarmTimer = window.setTimeout(() => {
      idleWarmTimer = 0
      if (transitioningRealm || !uiManager?.isOutOfGame || (battle && !battle.desk.shelled)) return
      syncOutOfGameBackgroundWorker()
    }, delayMs)
  }

  function syncOutOfGameBackgroundWorker(): void {
    if (manual || fullCacheActive) return
    const isHttp = /^https?:$/i.test(location.protocol)
    if (!isHttp) return

    const lobbyTargets = [
      ...VERSUS_TARGETS,
      ...(battle ? [] : ['presentation/stage/hangar-host.js']),
    ]
    if (isNetworkSaveDataEnabled()) {
      const saveSig = `savedata:${lobbyTargets.length}`
      runtimeAssetLoader.setBackgroundPrefetchPaused(false)
      if (activePrefetchSig !== saveSig) {
        activePrefetchSig = saveSig
        void runtimeAssetLoader.setBackgroundPrefetchQueue(lobbyTargets, {concurrency: 2, paused: false})
      }
      return
    }

    const shared = uiManager?.sharedState
    const onVersus = uiManager?.activePageId === 'versus'
    const predPlayerRace: Sc2Race = shared?.playerRace ?? curPlayerRace
    const predAiChoice: Sc2Race | 'random' = shared?.aiRace ?? curAiRace
    const predScenario: Scenario = onVersus ? (shared?.scenario ?? curScenario) : 'sc2'
    const predRoster: RosterMode = shared?.rosterMode ?? curRoster
    const predSkin: SkinMode = shared?.skinMode ?? curSkin
    const predLang: VoiceLang = shared?.voiceLang ?? curLang
    const predMap: MapId = onVersus ? (shared?.selectedMap ?? initialMap) : 'ashes'
    const predWhitebox = startsWhitebox(predMap)
    const softwareGl = detectSoftwareWebGl()

    const sig = `${predMap}:${predScenario}:${predRoster}:${predSkin}:${predLang}:${predPlayerRace}:${predAiChoice}:${predWhitebox ? 1 : 0}`
    runtimeAssetLoader.setBackgroundPrefetchPaused(false)
    if (activePrefetchSig === sig) return
    activePrefetchSig = sig

    const queue = resolveSilentBackgroundQueue({
      outOfGameTargets: lobbyTargets,
      map: predMap,
      scenario: predScenario,
      rosterMode: predRoster,
      skinMode: predSkin,
      voiceLang: predLang,
      playerRace: predPlayerRace,
      aiRace: predAiChoice,
      softwareGl,
      whitebox: predWhitebox,
    })
    void runtimeAssetLoader.setBackgroundPrefetchQueue(queue, {concurrency: 3, paused: false})
  }

  /** Pauses Out-of-Game 3D diorama & menu music while keeping parsed diorama, hangar & UI modules hot for instant return. */
  async function suspendOutOfGameRealm(): Promise<void> {
    cancelOutOfGamePrewarm()
    bgm.sync(uiManager?.sharedState.mainMenuWeather ?? 'rain', false, false)
    uiManager?.suspendOutOfGamePages()
  }

  /** Hibernates active battlefield entities & loops while keeping parsed GLTFs, HD textures, shaders & audio buffers hot in memory. */
  function hibernateInGameRealm(): void {
    cancelOutOfGamePrewarm()
    techStreamDirector.reset()
    battleLoader?.hideStreamPill()
    firstFrameWaiters = []
    if (battle) {
      battle.desk.shelled = true
      battle.input.clear()
      battle.voices?.silence?.()
      battle.exhaust.update([], true, 0)
      sound.suspendBattlefield()
      battleAudio?.suspendBattlefield()
      battle.stage.hibernateOutOfGame?.()
    }
    hudHost.hidden = true
  }

  /** Transition B (`局内 -> 局外`): Hibernates active match instances without destroying parsed caches, and restores Out-of-Game. */
  async function returnToOutOfGame(targetPage: 'main-menu' | 'versus'): Promise<void> {
    if (transitioningRealm) return
    transitioningRealm = true
    const returnScenario: Scenario = battle?.session.scenario ?? curScenario
    const returnMap: MapId = battle?.session.mapId === 'lab' ? initialMap : battle?.session.mapId ?? initialMap
    curScenario = returnScenario

    const isVersus = targetPage === 'versus'
    const kind = isVersus ? ('hangar' as const) : ('boot' as const)
    const title = isVersus ? '战备机库 · 三族阵营整备大厅' : '星际争霸：灰潮回响'
    const subtitle = isVersus
      ? '正在切换至三族高模整备大厅'
      : '正在切换至主界面双军态势'
    const outTargets = isVersus
      ? [
          ...VERSUS_TARGETS,
          ...(battle ? [] : ['presentation/stage/hangar-host.js']),
        ]
      : [
          'presentation/ui/shared/chrome.css',
          'presentation/ui/pages/main-menu/index.js',
          'presentation/ui/pages/main-menu/style.css',
          'presentation/ui/pages/main-menu/scene/packs/faultline-03-diorama.js',
          'presentation/stage/main-menu-defense.js',
        ]

    const outCached = await runtimeAssetLoader.isGroupLocalOrCached(outTargets)
    const initSnap = runtimeAssetLoader.inspectGroup(outTargets)
    const alreadyInMem = initSnap.doneFiles >= initSnap.totalFiles
    loading.hidden = true

    const outLoader = alreadyInMem ? battleLoader : await ensureBattleLoader()
    let loaderShown = false
    let outShowTimer = 0
    const showOutLoader = () => {
      if (loaderShown || !outLoader) return
      loaderShown = true
      outLoader.show({
        kind,
        title,
        subtitle,
        phaseText: '正在挂起战场实例并切换指挥界面…',
        progressPct: 12,
      })
    }
    const updateOutLoader = (patch: Partial<BattleLoaderView>) => {
      if (loaderShown) outLoader?.update(patch as BattleLoaderView)
    }
    if (!alreadyInMem) {
      if (outCached) {
        outShowTimer = window.setTimeout(showOutLoader, 120)
      } else {
        showOutLoader()
      }
    }

    try {
      if (loaderShown) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      }
      hibernateInGameRealm()

      if (!alreadyInMem) {
        const loadPhase = isVersus ? '正在装载战备机库与阵营高模资产…' : '正在装载主界面与实时双军态势场景…'
        updateOutLoader({
          kind,
          title,
          subtitle,
          phaseText: loadPhase,
          progressPct: 28,
          loadedBytes: initSnap.loadedBytes,
          totalBytes: initSnap.totalBytes,
        })

        await runtimeAssetLoader.preloadGroup(outTargets, {
          priority: 'blocking',
          concurrency: 6,
          onProgress: snap => {
            const ratio = snap.totalBytes > 0 ? snap.loadedBytes / snap.totalBytes : 1
            updateOutLoader({
              kind,
              title,
              subtitle,
              phaseText: loadPhase,
              progressPct: 28 + ratio * 48,
              loadedBytes: snap.loadedBytes,
              totalBytes: snap.totalBytes,
              speedBps: snap.speedBps,
            })
          },
        })
      }
      await whenV19FoundryReady()

      if (isVersus) {
        updateOutLoader({
          kind,
          title,
          subtitle,
          phaseText: '正在预热机库高模与灯光…',
          progressPct: 80,
        })
        if (!battle) await ensureHangarHost()
        updateOutLoader({
          kind,
          title,
          subtitle,
          phaseText: '正在合成战备机库首帧画面…',
          progressPct: 94,
        })
        await uiManager?.open('versus', {scenario: returnScenario, map: returnMap})
        if (loaderShown) {
          await uiManager?.whenCurrentPageSceneReady()
        }
        window.clearTimeout(outShowTimer)
        if (loaderShown) {
          await outLoader?.finishAndHide('整备机库就绪', outCached)
        }
        scheduleOutOfGamePrewarm(450)
      } else {
        updateOutLoader({
          kind,
          title,
          subtitle,
          phaseText: '正在初始化主界面双军半岛态势首帧…',
          progressPct: 84,
        })
        await uiManager?.open('main-menu', {scenario: returnScenario, map: returnMap})
        if (loaderShown) {
          await uiManager?.whenCurrentPageSceneReady()
          updateOutLoader({
            kind,
            title,
            subtitle,
            phaseText: '主界面画面合成完毕…',
            progressPct: 97,
          })
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
        }
        window.clearTimeout(outShowTimer)
        if (loaderShown) {
          await outLoader?.finishAndHide('指挥终端就绪', outCached)
        }
        scheduleOutOfGamePrewarm(550)
      }
    } catch (err) {
      window.clearTimeout(outShowTimer)
      outLoader?.hide()
      console.error(err)
      await uiManager?.open(targetPage, {scenario: returnScenario, map: returnMap}).catch(() => {})
    } finally {
      window.clearTimeout(outShowTimer)
      transitioningRealm = false
    }
  }

  function triggerFullClientCache(): void {
    if (fullCacheActive) return
    fullCacheActive = true
    fullCachePct = 0
    activePrefetchSig = ''
    const targets = resolveFullClientTargets(curLang)
    if (/^https?:$/i.test(location.protocol)) {
      void runtimeAssetLoader.setBackgroundPrefetchQueue(targets, {concurrency: 4, paused: false}).then(() => {
        const snap = runtimeAssetLoader.getPrefetchStatus()
        if (snap.totalFiles === 0 || (snap.remainingFiles === 0 && snap.inFlightFiles === 0)) {
          fullCacheActive = false
          fullCachePct = 100
        } else if (snap.totalBytes > 0) {
          fullCachePct = Math.min(100, Math.round((snap.cachedBytes / snap.totalBytes) * 100))
        }
        if (uiManager?.sharedState.settingsOpen) uiManager.patchState({})
      }).catch(() => {
        fullCacheActive = false
        if (uiManager?.sharedState.settingsOpen) uiManager.patchState({})
      })
      return
    }
    void runtimeAssetLoader.preloadGroup(targets, {
      priority: 'predictive',
      concurrency: 3,
      onProgress: snap => {
        if (snap.totalBytes > 0) {
          fullCachePct = Math.min(100, Math.round((snap.loadedBytes / snap.totalBytes) * 100))
        }
        if (uiManager?.sharedState.settingsOpen) uiManager.patchState({})
      },
    }).finally(() => {
      fullCacheActive = false
      fullCachePct = 100
      if (uiManager?.sharedState.settingsOpen) uiManager.patchState({})
    })
  }

  async function ensureHangarHost(): Promise<HangarHostLike> {
    if (hangarHost) return hangarHost
    if (!hangarInitJob) {
      hangarInitJob = import('./presentation/stage/hangar-host.mjs').then(async mod => {
        const inst = await mod.OutOfGameHangarHost.create(arena, chunkLoader) as HangarHostLike
        hangarHost = inst
        return inst
      })
    }
    return hangarInitJob
  }

  async function inspectLocalFile(file: File) {
    const [{readLocalMap}, {makeLocalRegion}, {terrainIndex}] = await Promise.all([
      import('./platform/local-map.ts'),
      import('./domain/field-layout.ts'),
      import('./presentation/map-logic.ts'),
    ])
    const data = await readLocalMap(file, terrainIndex)
    const region = makeLocalRegion(data)
    pendingLayout = data
    pendingLocalName = file.name
    const sizeLabel = (data.columns ?? 512) / 4 + '×' + (data.rows ?? 512) / 4
    const summary = [
      sizeLabel,
      data.starts.length + ' 个出生点',
      data.minerals.length + ' 处矿点',
      data.vents.length + ' 处气井',
    ].join(' · ')
    const loaded = {
      name: file.name,
      summary,
      region,
      sizeLabel,
      starts: data.starts.length,
      minerals: data.minerals.length,
      vents: data.vents.length,
      era: ['荒原','太空平台','室内设施','熔岩','丛林','沙漠','冰原','暮光'][data.art?.era ?? -1] ?? '本地布局',
      categoryLabel: '本地导入',
    }
    uiManager?.syncLocalMap(loaded)
    return loaded
  }

  async function decodePackedCatalogBlob(chunkFile: string, blobKey: string) {
    if (!chunkLoader.loadModule) throw new Error('当前加载器不支持按需地图分块')
    const rawMod = await chunkLoader.loadModule<{default?: Record<string, string>} | Record<string, string>>(chunkFile)
    const dict = (rawMod && 'default' in rawMod && rawMod.default ? rawMod.default : rawMod) as Record<string, string>
    const b64 = dict?.[blobKey]
    if (!b64) throw new Error(`地图分块 ${chunkFile} 未找到布局 ${blobKey}`)
    const bin = atob(b64)
    const compressed = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) compressed[i] = bin.charCodeAt(i)
    const [{readPackedScenarioMap}, {makeLocalRegion}, {terrainIndex}] = await Promise.all([
      import('./platform/local-map.ts'),
      import('./domain/field-layout.ts'),
      import('./presentation/map-logic.ts'),
    ])
    const data = await readPackedScenarioMap(compressed, terrainIndex)
    const region = makeLocalRegion(data)
    return {data, region}
  }

  async function ensureBattleRuntime(
    authoredKeys?: readonly AuthoredUnitKey[],
    races?: readonly Sc2Race[],
    sc2ModelKeys?: readonly string[],
    whitebox = true,
  ): Promise<BattleRuntime> {
    if (battle) {
      battle.stage.actors.sc2?.setDeferPrewarm?.(true)
      if (!whitebox) {
        battle.stage.ensureEnvironment?.()
      }
      await Promise.all([
        ...(authoredKeys?.length ? authoredKeys.map(k => battle!.stage.actors.ensureAuthored(k)) : []),
        races?.length ? battle.stage.actors.sc2.preloadBuildRigs(races) : Promise.resolve(),
        sc2ModelKeys?.length ? battle.stage.actors.sc2.preloadModels(sc2ModelKeys) : Promise.resolve(),
        whitebox ? Promise.resolve() : (battle.stage.environmentReady ?? Promise.resolve()),
      ])
      return battle
    }
    if (!battleInitJob) {
      battleInitJob = (async () => {
        const [
          {ProductionOrders},
          {ConsoleInput},
          {Session},
          {WorkerMatch},
          {UnitVoices},
          {voiceBank},
          {createSound},
          {Stage},
          {BattlefieldInput},
          {Hud},
          {sc2AttackActorForWeapon, sc2DataActorForKind},
          {mapLayout, mapSize, hasRelief},
        ] = await Promise.all([
          import('./application/production.ts'),
          import('./presentation/console.ts'),
          import('./application/session.ts'),
          import('./platform/match.ts'),
          import('./presentation/voice/index.ts'),
          import('./presentation/voice/bank.ts'),
          import('./platform/heat.mjs'),
          import('./presentation/stage/index.mjs'),
          import('./presentation/input.ts'),
          import('./presentation/hud/index.ts'),
          import('./units/sc2-gamedata.generated.ts'),
          import('./domain/shared.ts'),
          ensureBattleAudio(),
        ])

        if (hangarInitJob && !hangarHost) {
          await hangarInitJob.catch(() => {})
        }
        let inheritedRenderer: any = null
        let inheritedHangar: any = null
        if (hangarHost) {
          inheritedHangar = hangarHost.takeHangar?.() ?? null
          inheritedRenderer = hangarHost.takeRenderer()
          hangarHost = undefined
          hangarInitJob = undefined
        }

        const stage = await Stage.create(arena, document.querySelector<HTMLCanvasElement>('#labels')!, chunkLoader, inheritedRenderer)
        if (inheritedHangar) {
          stage.adoptLobbyHangar?.(inheritedHangar)
        }
        stage.setSkinMode(curSkin)
        await stage.load({authoredKeys, races, sc2ModelKeys, whitebox, rosterMode:curRoster})
        stage.configureEnvironment({
          scene: whitebox ? 'whitebox' : 'terrain',
          weather: ['clear', 'rain', 'snow', 'sand', 'wind'].includes(visual.get('weather') ?? '') ? visual.get('weather') : 'clear',
          creep: visual.get('creep') === '1',
          fogVisible: visual.get('fog') !== '0',
        })

        const exhaust = createSound()
        sound.bindSc2Sfx(chunkLoader)

        function playAt(
          name: string,
          point: Pos,
          opts?: {rate?: number, delay?: number, offset?: number, ownerId?: number, fieldShooter?: boolean, maxDuration?: number},
        ) {
          const {x, y, w, h} = stage.camera.bounds()
          if (point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h) {
            sound.play(name, (point.x - x) * 2 / w - 1, opts)
          }
        }

        let session: any
        let desk: any
        let input: any
        let awaitingMarauder = false

        function accept(frame: Frame) {
          const fresh = desk.accept(frame)
          if (fresh) { input.clear(); stage.camera.reset() }
          session.accept(frame)
          stage.accept(frame, performance.now(), session.running ? playAt : undefined)
          if (fresh) stage.beginMapAppearance(startsWhitebox(frame.map ?? 'training'), requestedStyle)
          if (fresh && frame.map === 'coastal') stage.camera.look(mapLayout('coastal').homes[0])
          if (fresh && frame.map === 'lab') {
            stage.focusLab('tree')
            stage.controls?.refresh()
          } else if (fresh && hasRelief(frame.map)) stage.focusStorm('base')
          if (fresh && frame.map === initialMap && frame.map !== 'training' && visual.get('overview') === '1') stage.overview()
          // Use the opening squad for the radio preview without spawning a unit.
          if (fresh && marinePortraitPreview) {
            marinePortraitPreview = false
            const marine = frame.entities.find(e => e.team === 0 && e.kind === 'sc2_marine')
            if (marine) {
              session.choose([marine])
              stage.camera.look(marine)
            }
          }
          // The worker deploys the selected unit on the next tick.
          if (awaitingMarauder) {
            const unit = frame.entities.find(e => e.team === 0 && e.kind === 'sc2_marauder')
            if (fresh || unit || frame.note) awaitingMarauder = false
            if (!fresh && unit) {
              if (missileDuel && unit.podOpen != null) {
                const offset = unit.x > mapSize('training').width/2 ? -276 : 276
                stage.camera.look({x:unit.x+offset/2,y:unit.y})
                session.debugMarine(1, erosionSolo ? 'medic' : 'sc2_marauder', {x:unit.x+offset,y:unit.y})
              } else stage.camera.look(unit)
            }
          }
          if (fresh && previewDrop) {
            const kind = previewDrop
            previewDrop = undefined
            const anchor = frame.entities.find(e => e.team === 0 && (e.kind === 'firebat' || e.kind === 'sc2_firebat'))
              ?? frame.entities.find(e => e.team === 0 && (e.kind === 'sc2_marine' || e.kind === 'striker'))
              ?? (kind === 'sc2_reaper' || kind === 'sc2_marauder' || kind === 'sc2_ghost'
                ? frame.entities.find(e => e.team === 0 && e.kind === 'sc2_scv') : undefined)
            if (anchor) {
              const at = {x: anchor.x + Math.cos(anchor.angle) * 52, y: anchor.y + Math.sin(anchor.angle) * 52}
              stage.camera.look(at)
              awaitingMarauder = kind === 'sc2_marauder'
              session.debugMarine(0, kind, at)
              if (kind === 'sc2_reaper') stage.requestReaperPreview(visual.get('reaperDebug'))
            }
          }
          sound.syncRifleShooters(frame.entities, session.running && !session.muted)
          for (const event of frame.fx) {
            if (event.type === 'ambush') continue
            if (event.type === 'hurt') {
              if (event.cause === 'fire') playAt('sc2:firebat_attack_impact', event)
              continue
            }
            if (event.type === 'blast' && event.subject?.kind === 'firebat') {
              playAt('sc2:firebat_explode', event)
              continue
            }
            if (event.type === 'blast' && event.subject?.kind === 'medic') continue
            if (event.type === 'blast' && event.subject?.kind === 'sc2_reaper' && session.skinMode === 'custom') continue
            // 01A's casualty controller owns the explosion cue.
            if (event.type === 'blast' && event.subject?.kind === 'sc2_ghost' &&
                (event.subject.ghostKit || session.skinMode === 'custom')) continue
            if (event.type === 'blast' && session.scenario === 'sc2') {
              const dataActor = event.subject ? sc2DataActorForKind(event.subject.kind) : undefined
              if (dataActor) {
                if (event.cause === 'explosive') playAt('sc2:explode', event)
                continue
              }
              playAt('sc2:explode', event)
              continue
            }
            if (event.type === 'shot' && event.anvilSide) {
              playAt('anvilHit', event)
              continue
            }
            if (event.weaponEffect === 'ThermalLances') {
              playAt(event.type === 'hit' ? 'sc2:colossus_attack_impact' : 'sc2:colossus_attack_launch', event)
              continue
            }
            if (event.weaponEffect) {
              const atkActor = sc2AttackActorForWeapon(event.weaponEffect)
              if (event.type === 'shot' && atkActor?.launchSoundKey) {
                if (event.weaponEffect !== 'GuassRifle') {
                  playAt(atkActor.launchSoundKey, event)
                }
                continue
              }
              if (event.type === 'hit' && atkActor?.impactSoundKey) {
                playAt(
                  atkActor.impactSoundKey,
                  event,
                  event.weaponEffect === 'GuassRifle'
                    ? {delay: 0.075 / Math.max(0.5, Math.min(2, session.speed || 1))}
                    : undefined,
                )
                continue
              }
            }
            if (event.subject) continue
            if (event.type === 'shot' && !event.style && event.shooterId !== undefined) {
              const shooter = frame.entities.find(e => e.id === event.shooterId)
              if (shooter?.kind === 'marine' || shooter?.kind === 'sc2_marine') {
                continue
              }
            }
            if (event.style) {
              playAt('sc2:' + event.style, event)
              continue
            }
            if (event.type === 'ready') { if (event.team === 0) sound.play('ready'); continue }
            playAt(event.type, event)
          }

          if (firstFrameWaiters.length) {
            const waiters = firstFrameWaiters
            firstFrameWaiters = []
            for (const w of waiters) w()
          }

          if (!manual) {
            techStreamDirector.observeFrame(frame, session.voiceLang, session.skinMode, {
              ensureAuthored: key => { void stage.actors.ensureAuthored(key) },
              prewarmSc2Kind: (kind, team) => { stage.actors.sc2?.prewarmKind?.(kind, team, session.skinMode, session.rosterMode) },
            }, session.rosterMode)
          }
        }

        const match = new WorkerMatch(manual, accept, fail)
        const voices = new UnitVoices(voiceBank, sound.voice, (point: Pos) => {
          const {x, y, w, h} = stage.camera.bounds()
          return point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h
        }, chunkLoader)
        voices.setLanguage(curLang)

        session = new Session(match, stage.camera, sound, voices, curScenario)
        session.tutorialStartCollapsed = Boolean(previewDrop || marinePortraitPreview || visual.get('overview') === '1')
        try { session.tutorialDismissed = localStorage.getItem(TUTORIAL_STORAGE_KEY) === '1' } catch { /* storage unavailable */ }
        session.onTutorialDismissed = () => {
          try { localStorage.setItem(TUTORIAL_STORAGE_KEY, '1') } catch { /* Session still remembers in this tab. */ }
        }
        session.onGmPanel = (visible: boolean) => stage.controls?.setGmVisible(visible)
        session.rosterMode = curRoster
        session.playerRace = curPlayerRace
        session.aiRace = curAiRace
        session.aiProfile = curAiProfile
        session.setSkinMode(curSkin)
        session.setVoiceLang(curLang)
        session.setHotkeyPreset(curHotkeyPreset)
        if (curMuted !== session.muted) session.use('mute')

        session.onPrefsChange = () => {
          const preset = session.hotkeyPreset ?? 'grid'
          curHotkeyPreset = preset
          curSkin = session.skinMode
          curLang = session.voiceLang
          curScenario = session.scenario
          curRoster = session.rosterMode
          curPlayerRace = session.playerRace
          curAiRace = session.aiRace
          curMuted = session.muted
          writeStoredHotkeyPreset(preset)
          bgm.mute(session.muted)
          battleAudio?.mute(session.muted)
          stage.controls?.refresh?.()
          uiManager?.syncPrefs(
            session.skinMode,
            session.voiceLang,
            session.scenario,
            session.rosterMode,
            session.playerRace,
            session.aiRace,
            preset,
          )
        }

        const WEATHER_LABELS: Record<string, string> = {
          clear: '晴天',
          rain: '降雨',
          snow: '降雪',
          sand: '沙尘暴',
          wind: '阵风',
        }
        session.onSceneCheat = (cmd: GmSceneCommand) => {
          const cur = stage.environmentSnapshot()
          if (cmd.kind === 'weather') {
            const next = stage.configureEnvironment({...(cur.scene === 'terrain' ? {} : {scene:'terrain'}), weather: cmd.weather, weatherVisible: true})
            stage.controls?.refresh?.()
            const ok = next?.scene === 'terrain'
            return {
              enabled: ok,
              note: ok
                ? `Cheat Enabled · 美术场景（已切换至三维地表 · ${WEATHER_LABELS[cmd.weather] ?? cmd.weather}）`
                : '正式地表加载失败，当前保留坐标白盒',
            }
          }
          const wantTerrain = cmd.target === 'toggle' ? cur.scene === 'whitebox' : cmd.target === 'terrain'
          const next = stage.configureEnvironment({scene: wantTerrain ? 'terrain' : 'whitebox'})
          stage.controls?.refresh?.()
          const inTerrain = next?.scene === 'terrain'
          if (wantTerrain && !inTerrain) {
            return {enabled: false, note: '正式地表加载失败，当前保留坐标白盒'}
          }
          return inTerrain
            ? {
                enabled: true,
                note: `Cheat Enabled · 美术场景（已切换至三维地表 · ${WEATHER_LABELS[next.weather] ?? '晴天'}）`,
              }
            : {
                enabled: false,
                note: 'Cheat Disabled · 已切回坐标白盒场景',
              }
        }

        const playUi = (cue: string) => sound.play(cue)
        desk = new ConsoleInput(session, new ProductionOrders(session, match), playUi)
        desk.shelled = uiManager?.isOutOfGame ?? false
        input = new BattlefieldInput(arena, desk, stage.camera, (p: Pos) => stage.pick(p), document.getElementById('marquee')!)
        const hud = new Hud(
          hudHost,
          (id: string, shift?: boolean) => desk.use(id, Boolean(shift)),
          (p: Pos, right: boolean, append: boolean) => session.map(p, right, append),
          playUi,
          {
            project: (entity: Entity) => stage.tutorialTarget(entity),
          },
          {loader: chunkLoader, speakingOwner: () => sound.voice.speakingOwner},
        )
        hudHost.hidden = desk.shelled
        desk.onOpenCheatBar = () => hud.openCheatBar()
        desk.onCloseCheatBar = () => hud.closeCheatBar()
        desk.navigate = (target: string) => {
          const pageId: 'main-menu' | 'versus' = target === 'versus' ? 'versus' : 'main-menu'
          void returnToOutOfGame(pageId)
        }

        stage.mountEnvironmentControls(
          document.body,
          async (map: MapId) => {
            await preloadAndStartMatch(map, session.scenario, false, '', session.rosterMode, session.playerRace, session.aiRace, session.aiProfile, false)
          },
          (cause: DamageKind, deathType?: DeathType) => session.debugDeath(cause, deathType),
          async (file: File) => (await inspectLocalFile(file)).summary,
          {
            state: () => ({
              skinMode: session.skinMode,
              voiceLang: session.voiceLang,
              scenario: session.scenario,
              rosterMode: session.rosterMode,
              playerRace: session.playerRace,
              aiRace: session.aiRace,
              aiProfile: session.aiProfile,
            }),
            onSkinMode: (mode: SkinMode) => {
              curSkin = mode
              stage.setSkinMode(mode)
              session.setSkinMode(mode)
              uiManager?.syncPrefs(mode, session.voiceLang, session.scenario, session.rosterMode, session.playerRace, session.aiRace)
            },
            onVoiceLang: (lang: VoiceLang) => {
              curLang = lang
              session.setVoiceLang(lang)
              uiManager?.syncPrefs(session.skinMode, lang, session.scenario, session.rosterMode, session.playerRace, session.aiRace)
            },
            onApplyRoster: async (
              scenario: Scenario,
              rosterMode: RosterMode,
              playerRace: Sc2Race = session.playerRace,
              aiChoice: Sc2Race | 'none' = session.aiRace,
            ) => {
              const nextAiProfile: AiProfile = aiChoice === 'none' ? 'none' : 'full'
              const nextAiRace: Sc2Race = aiChoice === 'none' ? session.aiRace : aiChoice
              const nextSkin: SkinMode = scenario === 'sc2' && rosterMode === 'sc2' ? 'sc2' : 'custom'
              curSkin = nextSkin
              curScenario = scenario
              curRoster = rosterMode
              curPlayerRace = playerRace
              curAiRace = nextAiRace
              curAiProfile = nextAiProfile
              if (session.mapId === 'local' && activeLayout) {
                await match.prepareLocal(activeLayout, scenario, rosterMode, playerRace, nextAiRace, nextAiProfile)
              }
              stage.setSkinMode(nextSkin)
              session.setSkinMode(nextSkin)
              uiManager?.syncPrefs(nextSkin, session.voiceLang, scenario, rosterMode, playerRace, nextAiRace)
              input.clear()
              desk.resetTab()
              session.playerRace = playerRace
              session.aiRace = nextAiRace
              session.aiProfile = nextAiProfile
              session.applyRosterMode(rosterMode, scenario)
            },
          },
          (team: 0 | 1, kind?: Kind, count?: number) => {
            desk.close()
            if (kind && !manual) {
              techStreamDirector.notifyUrgentKind(kind, team, session.voiceLang, session.skinMode, session.rosterMode, {
                ensureAuthored: key => { void stage.actors.ensureAuthored(key) },
                prewarmSc2Kind: (k, t) => { stage.actors.sc2?.prewarmKind?.(k, t, session.skinMode, session.rosterMode) },
              })
            }
            session.debugMarine(team, kind, undefined, count)
          },
          (action: AiDebugAction) => {
            desk.close()
            session.debugAi(action)
          },
          (code: string) => {
            desk.close()
            session.debugCheat(code)
          },
        )
        stage.setOutOfGame(desk.shelled)

        const gmRoot = document.getElementById('environment-controls')
        if (gmRoot) {
          let gmHover: Element | null = null
          gmRoot.addEventListener('pointerover', e => {
            const el = (e.target as Element).closest('button:not(:disabled), summary')
            if (el && el !== gmHover) {
              gmHover = el
              sound.play('uiHover')
            }
          })
          gmRoot.addEventListener('pointerout', e => {
            const el = (e.target as Element).closest('button, summary')
            if (el && el === gmHover && (!e.relatedTarget || !el.contains(e.relatedTarget as Node))) gmHover = null
          })
          gmRoot.addEventListener('click', e => {
            const el = (e.target as Element).closest<HTMLElement>('button:not(:disabled), summary')
            if (!el) return
            if (el.id === 'gm-toggle') sound.play(el.getAttribute('aria-expanded') === 'true' ? 'uiPopup' : 'uiClose')
            else if (el.id === 'gm-close') sound.play('uiClose')
            else if (el.tagName === 'SUMMARY') sound.play('uiTab')
            else if (el.id === 'gm-roster-enter' || el.id === 'environment-map-enter' || el.id === 'gm-ai-assign-btn') sound.play('uiNav')
            else sound.play('click')
          })
          gmRoot.addEventListener('change', e => {
            const el = e.target as HTMLElement
            if (el.matches('select, input[type="checkbox"]')) sound.play('click')
          })
        }

        const state = () => {
          const view = desk.view(input.cursor)
          view.tutorialBase = hud.prepareTutorial(view)
          return view
        }
        if (manual) {
          Object.assign(window, {trainingProbe: {
            view: () => session.ready ? desk.view(input.cursor) : undefined,
            project: (x: number, y: number, h = 0) => stage.camera.project(x, y, h),
            environment: () => stage.environmentSnapshot(),
            step: (ticks: number) => match.step(ticks),
          }})
        }

        const rt: BattleRuntime = {stage, match, voices, session, desk, input, hud, exhaust, playAt, state}
        battle = rt
        return rt
      })().catch(err => {
        battleInitJob = undefined
        throw err
      })
    }
    const resolved = await battleInitJob
    if (!whitebox) {
      resolved.stage.ensureEnvironment?.()
    }
    await Promise.all([
      ...(authoredKeys?.length ? authoredKeys.map(k => resolved.stage.actors.ensureAuthored(k)) : []),
      races?.length ? resolved.stage.actors.sc2.preloadBuildRigs(races) : Promise.resolve(),
      sc2ModelKeys?.length ? resolved.stage.actors.sc2.preloadModels(sc2ModelKeys) : Promise.resolve(),
      whitebox ? Promise.resolve() : (resolved.stage.environmentReady ?? Promise.resolve()),
    ])
    return resolved
  }

  async function preloadAndStartMatch(
    map: MapId,
    scenario: Scenario,
    autoStart: boolean,
    mapName: string,
    rosterMode: RosterMode,
    playerRace: Sc2Race,
    aiRace: Sc2Race,
    aiProfile: AiProfile,
    quickSandbox: boolean,
    aiWasRandom = false,
  ): Promise<void> {
    if (map === 'local' && !pendingLayout) {
      throw Error('请先选择一张本地地图')
    }

    cancelOutOfGamePrewarm()
    techStreamDirector.reset()
    battleLoader?.hideStreamPill()

    curScenario = scenario
    curRoster = rosterMode
    curPlayerRace = playerRace
    curAiRace = aiRace
    curAiProfile = aiProfile

    // A map selection in the browser is only a candidate. Keep visual
    // records on the main thread and commit the region once its worker opens.
    const selected = map === 'local' ? pendingLayout : undefined
    const prepareLayout = async (rt: BattleRuntime) => {
      if (!selected) return
      const [{makeLocalRegion}, {installLocalRegion}] = await Promise.all([
        import('./domain/field-layout.ts'),
        import('./domain/shared.ts'),
      ])
      const region = makeLocalRegion(selected)
      const {art: _art, ...physics} = selected
      await rt.match.prepareLocal(physics, scenario, rosterMode, playerRace, aiRace, aiProfile)
      installLocalRegion(region)
      activeLayout = physics
    }

    if (manual) {
      const rt = await ensureBattleRuntime(['firebat', 'marine', 'scv', 'medic', 'reaper', 'ghost'])
      await prepareLayout(rt)
      if (map === 'lab') {
        await rt.stage.prepareTerrainLab()
        rt.stage.configureEnvironment({scene:'terrain'})
      }
      rt.desk.resetTab()
      rt.session.reset(scenario, map, rosterMode, quickSandbox, playerRace, aiRace, aiProfile)
      return
    }

    const bl = await ensureBattleLoader()

    const softwareGl = detectSoftwareWebGl()
    const mapStartsWhitebox = startsWhitebox(map)
    await runtimeAssetLoader.initCache()
    const plan = resolveMatchAssetPlan({
      quickSandbox,
      softwareGl,
      map,
      scenario,
      rosterMode,
      skinMode: curSkin,
      voiceLang: curLang,
      playerRace,
      aiRace,
      aiProfile,
      previewDrop,
      whitebox: mapStartsWhitebox,
    })

    const isDefaultStream = curAssetLoadMode === 'stream'
    const battleWarm = Boolean(battle)
    const activeGoalTargets = isDefaultStream ? plan.playableTargets : plan.optimalTargets
    const releasePrefetchHold = runtimeAssetLoader.holdBlockingTargets(activeGoalTargets)
    const alreadyLocal = await runtimeAssetLoader.isGroupLocalOrCached(activeGoalTargets)
    // When the full faction tech-tree is ALREADY cached on local disk (or in stream mode), only block reveal
    // on Frame-0 opening assets (`playableTargets`) and stream Tier-2/3 tech-tree packs from local cache post-reveal.
    const fastLocalEntry = isDefaultStream || alreadyLocal

    const cacheSummary = runtimeAssetLoader.getCacheSummary()
    const playInit = runtimeAssetLoader.inspectGroup(plan.playableTargets)
    const optInit = runtimeAssetLoader.inspectGroup(plan.optimalTargets)
    const playableGoalBytes = Math.max(1, playInit.totalBytes)
    const totalGoalBytes = fastLocalEntry ? playableGoalBytes : Math.max(playableGoalBytes, optInit.totalBytes)

    const matchTitle = mapName || (map === 'local' && pendingLocalName ? '本地 · ' + pendingLocalName : MAP_TITLES[map])
    const matchSubtitle = quickSandbox
      ? '快速训练模式 · 默认无电脑 AI，按 Enter 输入「显示GM面板」可指派对手'
      : isDefaultStream
      ? (aiProfile === 'none'
          ? '单人战术演练 · 开局首屏包就绪即进场，后续科技包后台流式补齐'
          : '1v1 标准对战 · 开局首屏包就绪即刻开战，二三本科技与阵亡包后台无感流式补齐')
      : aiProfile === 'none'
      ? '单人战术演练 · 全科技树与战场环境完整预载'
      : '1v1 标准对战 · 参战阵营完整科技树、界面底板与高清材质读满后同步开战'

    const playerLabel = `指挥官 · ${RACE_NAMES[playerRace]}`
    const foeRace = aiProfile === 'none' ? undefined : (aiWasRandom ? 'random' as const : aiRace)
    const foeLabel = aiProfile === 'none'
      ? undefined
      : `电脑 AI · ${aiWasRandom ? '随机阵营' : RACE_NAMES[aiRace]}`

    let playableReady = playInit.doneFiles >= playInit.totalFiles
    let enteredEarly = fastLocalEntry
    let manualEarlyClick = false
    let triggerEarly: (() => void) | undefined

    const inspectActiveGoal = () => runtimeAssetLoader.inspectGroup(
      fastLocalEntry ? plan.playableTargets : plan.optimalTargets,
    )

    const makeView = (snap: PreloadSnapshot | null, phaseText: string, progressPct: number) => ({
      kind: 'battle' as const,
      title: matchTitle,
      subtitle: matchSubtitle,
      mode: curAssetLoadMode,
      phaseText,
      progressPct,
      loadedBytes: snap?.loadedBytes ?? totalGoalBytes,
      totalBytes: totalGoalBytes,
      playableBytes: playableGoalBytes,
      cachedBytes: snap?.cachedBytes ?? 0,
      speedBps: snap?.speedBps ?? 0,
      playableReady,
      persistentCache: cacheSummary.persistentSupported,
      playerRace,
      playerLabel,
      foeRace,
      foeLabel,
    })

    const wasOutOfGame = Boolean(uiManager?.isOutOfGame)
    const enteringFromOutOfGame = wasOutOfGame || !battle
    const fallbackOutOfGamePage: UIPageId =
      uiManager?.activePageId && wasOutOfGame ? uiManager.activePageId : 'main-menu'

    loading.hidden = true
    let loaderShown = false
    let warmShowTimer = 0
    const showOverlayNow = () => {
      if (loaderShown) return
      loaderShown = true
      bl.show(
        makeView(
          inspectActiveGoal(),
          battleWarm && playableReady
            ? '已命中内存热驻留缓存，正在瞬间切入战场…'
            : enteringFromOutOfGame
            ? '正在切换战场显存与装载开局基地…'
            : '正在装载战场核心、地形与开局基地…',
          battleWarm && playableReady ? 42 : 3,
        ),
        !alreadyLocal && !isDefaultStream ? () => triggerEarly?.() : undefined,
      )
    }
    const updateOverlay = (view: ReturnType<typeof makeView>) => {
      if (loaderShown) bl.update(view)
    }
    if (!wasOutOfGame && ((battleWarm && playableReady) || alreadyLocal)) {
      warmShowTimer = window.setTimeout(showOverlayNow, battleWarm && playableReady ? 180 : 120)
    } else {
      showOverlayNow()
    }

    transitioningRealm = true
    try {
      if (enteringFromOutOfGame) {
        if (loaderShown && wasOutOfGame) {
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        }
        await suspendOutOfGameRealm()
      }

      // Stage 1 (3% -> 46%): Load Frame-0 opening rigs & core modules
      const stage1Span = fastLocalEntry ? 43 : 21
      await runtimeAssetLoader.preloadGroup(plan.playableTargets, {
        priority: 'blocking',
        concurrency: 6,
        onProgress: snap => {
          const ratio = snap.totalBytes > 0 ? snap.loadedBytes / snap.totalBytes : 0
          updateOverlay(makeView(inspectActiveGoal(), '正在装载战场核心、地形与开局基地…', 3 + ratio * stage1Span))
        },
      })
      playableReady = true

      if (!fastLocalEntry) {
        const remainCheck = runtimeAssetLoader.inspectGroup(plan.optimalTargets)
        if (remainCheck.doneFiles < remainCheck.totalFiles) {
          showOverlayNow()
          const fullAbort = new AbortController()
          const earlyPromise = new Promise<'early'>(resolve => {
            triggerEarly = () => {
              enteredEarly = true
              manualEarlyClick = true
              fullAbort.abort()
              resolve('early')
            }
          })
          updateOverlay(makeView(remainCheck, '正在装载本局参战阵营完整科技树与配音…', 24))
          const fullPromise = runtimeAssetLoader.preloadGroup(plan.optimalTargets, {
            priority: 'blocking',
            concurrency: 6,
            signal: fullAbort.signal,
            onProgress: snap => {
              if (!fullAbort.signal.aborted) {
                const ratio = snap.totalBytes > 0 ? snap.loadedBytes / snap.totalBytes : 1
                updateOverlay(makeView(snap, '正在装载本局参战阵营完整科技树与配音…', 24 + ratio * 22))
              }
            },
          }).then(() => 'full' as const)

          await Promise.race([fullPromise, earlyPromise])
        }
      }

      // Once active match packs have loaded/handed off, pause non-participating 3rd-race background crawling
      // during live 60 FPS gameplay (unless the user explicitly triggered full-client caching in Settings).
      if (!fullCacheActive) {
        runtimeAssetLoader.setBackgroundPrefetchPaused(true)
      }
      releasePrefetchHold()

      // Stage 2 (46% -> 64%): Assemble 3D Stage, parse opening rigs & warm UI SFX in parallel
      updateOverlay(makeView(null, '正在组装三维战场舞台与参战兵种模型…', 49))
      const initialAuthored = [...(enteredEarly ? plan.playableAuthoredKeys : plan.optimalAuthoredKeys)]
      // The opening asset plan only knows about the first (blue) drop.
      if (erosionSolo && previewDrop === 'sc2_marauder' && !initialAuthored.includes('medic')) initialAuthored.push('medic')
      const [rt] = await Promise.all([
        ensureBattleRuntime(initialAuthored, plan.races, plan.playableSc2ModelKeys, mapStartsWhitebox),
        whenV19FoundryReady(),
        Promise.race([
          sound.prepareBattlePacks(plan.playableTargets),
          new Promise<void>(resolve => window.setTimeout(resolve, alreadyLocal ? 80 : 400)),
        ]),
      ])

      if (map === 'lab') {
        updateOverlay(makeView(null, '正在装配盘根抱石与工业基地干道…', 62))
        await rt.stage.prepareTerrainLab()
      }
      await prepareLayout(rt)

      // Stage 3 (64% -> 72%): Bake racial HUD plates IN PARALLEL with Simulation Frame 0 sync!
      updateOverlay(makeView(null, '正在同步模拟线程首帧与烘焙战术控制台…', 65))
      rt.input.clear()
      if (map !== 'training') rt.stage.configureEnvironment({creep: false})
      const label = mapName || (map === 'local' && pendingLocalName ? '本地 · ' + pendingLocalName : '')

      const waitFrame = new Promise<void>(resolve => {
        firstFrameWaiters.push(resolve)
        window.setTimeout(resolve, 1500)
      })

      if (autoStart) {
        rt.desk.launch(scenario, map, label, rosterMode, playerRace, aiRace, aiProfile)
      } else {
        rt.session.mapName = label
        rt.session.rosterMode = rosterMode
        rt.session.playerRace = playerRace
        rt.session.aiRace = aiRace
        rt.session.aiProfile = aiProfile
        rt.desk.selectMap(map)
      }
      rt.stage.controls?.refresh?.()
      await Promise.all([
        rt.hud.prepareRace(playerRace),
        waitFrame,
      ])
      updateOverlay(makeView(null, '正在装配战场风貌与三维地标…', 71))
      await rt.stage.appearanceReady

      // Stage 4 (72% -> 99%): Mount HUD, await live Frame-0 rigs, HD swaps & batched GPU shaders
      await uiManager?.open('battle')
      const ambienceCached = chunkLoader.isLocalOrCached?.('presentation/sc2/packs/sfx-ambience.js') ?? false
      const deferAmbienceToPostReveal = enteredEarly && !ambienceCached
      const audioPrep = softwareGl || deferAmbienceToPostReveal
        ? Promise.resolve()
        : ensureBattleAudio().then(ba => ba.prepareForMatch(scenario, playerRace, battleWarm || alreadyLocal ? 40 : 180))
      if (rt.session.ready) {
        const v0 = rt.state()
        rt.hud.render(v0)
        if (typeof rt.stage.settleBattlefieldBeforeReveal === 'function') {
          await Promise.all([
            audioPrep,
            rt.stage.settleBattlefieldBeforeReveal(
              v0,
              rt.session.ping,
              (phaseText: string, ratio: number) => {
                updateOverlay(makeView(null, phaseText, 72 + ratio * 27))
              },
            ),
          ])
        } else {
          await Promise.all([
            audioPrep,
            rt.stage.flushLiveHdSwaps?.() ?? rt.stage.flushAllHdSwaps?.(),
          ])
          rt.stage.draw(v0, rt.session.ping, performance.now(), false, undefined, undefined)
        }
        rt.hud.render(rt.state())
      } else {
        await audioPrep
      }
      window.clearTimeout(warmShowTimer)
      if (loaderShown) {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      }

      window.setTimeout(() => {
        if (battle !== rt) return
        rt.stage.flushPostRevealPrewarm?.(plan.races)
        void sound.warmCombatSamples().catch(() => {})
        if (!softwareGl && deferAmbienceToPostReveal) {
          void ensureBattleAudio().then(ba => ba.prepareForMatch(scenario, playerRace, 0)).catch(() => {})
        }
        if (enteredEarly) {
          activePrefetchSig = ''
          techStreamDirector.startMatchWaves(plan, {
            ensureAuthored: key => { void rt.stage.actors.ensureAuthored(key) },
            preserveBackgroundQueue: fullCacheActive,
            onProgress: manualEarlyClick
              ? (loaded, total, done) => bl.updateStreamPill(loaded, total, done)
              : undefined,
          })
        }
      }, battleWarm || alreadyLocal ? 250 : 650)

      const revealNow = performance.now()
      rt.stage.received = revealNow
      last = revealNow
      transitioningRealm = false
      if (loaderShown) {
        await bl.finishAndHide('战场部署完毕', battleWarm || alreadyLocal)
      }
    } catch (err) {
      window.clearTimeout(warmShowTimer)
      bl.hide()
      // A prewarmed runtime can exist even though the suspended lobby was
      // never replaced by a playable page. Restore the originating screen.
      if (enteringFromOutOfGame && !uiManager?.activePageId) {
        await uiManager?.open(fallbackOutOfGamePage).catch(error => {
          console.error('恢复局外页面失败', error)
          fail('无法恢复局外页面，请重新打开入口。')
        })
      }
      throw err
    } finally {
      releasePrefetchHold()
      window.clearTimeout(warmShowTimer)
      transitioningRealm = false
    }
  }

  const reqMenuWeather = visual.get('menuWeather')
  const initialMenuWeather: MenuWeatherId | undefined =
    reqMenuWeather === 'clear' || reqMenuWeather === 'rain' || reqMenuWeather === 'snow' ||
    reqMenuWeather === 'wind' || reqMenuWeather === 'sand'
      ? reqMenuWeather
      : undefined

  const cueMap: Record<UISoundCue, string> = {
    click: 'click',
    error: 'error',
    hover: 'uiHover',
    nav: 'uiNav',
    play: 'uiPlay',
    popup: 'uiPopup',
  }

  uiManager = new UIManager({
    parent: document.body,
    initialMap,
    initialScenario: curScenario,
    initialRace: curPlayerRace,
    initialAiRace: curAiRace,
    initialSkin: curSkin,
    initialRoster: curRoster,
    initialLang: curLang,
    initialHotkeyPreset: curHotkeyPreset,
    initialAssetLoadMode: curAssetLoadMode,
    initialMenuWeather,
    services: {
      chunkLoader,
      async launchMatch({map, scenario, rosterMode, playerRace, aiRace, aiProfile = 'full', skinMode, voiceLang, hotkeyPreset, mapName}) {
        curSkin = skinMode
        curLang = voiceLang
        if (hotkeyPreset) {
          curHotkeyPreset = hotkeyPreset
          writeStoredHotkeyPreset(hotkeyPreset)
        }
        if (battle) {
          battle.stage.setSkinMode(skinMode)
          battle.session.setSkinMode(skinMode)
          battle.session.setVoiceLang(voiceLang)
          if (hotkeyPreset) battle.session.setHotkeyPreset(hotkeyPreset)
        }
        const aiWasRandom = uiManager?.sharedState.aiRace === 'random'
        await preloadAndStartMatch(
          map,
          scenario,
          true,
          mapName ?? '',
          rosterMode,
          playerRace ?? curPlayerRace,
          aiRace ?? curAiRace,
          aiProfile,
          false,
          aiWasRandom,
        )
      },
      async quickStart() {
        await preloadAndStartMatch(
          'ashes',
          'sc2',
          true,
          '',
          curRoster,
          curPlayerRace,
          curAiRace,
          'none',
          true,
        )
      },
      loadLocalMap: inspectLocalFile,
      previewCatalogMap: async (chunkFile, blobKey) => {
        const {region} = await decodePackedCatalogBlob(chunkFile, blobKey)
        return region
      },
      selectCatalogMap: async (chunkFile, blobKey, meta) => {
        const {data, region} = await decodePackedCatalogBlob(chunkFile, blobKey)
        pendingLayout = data
        pendingLocalName = meta.name
        const summary = {...meta, region}
        uiManager?.syncLocalMap(summary)
        return summary
      },
      downloadMapChunks: async (chunkFiles, onProgress) => {
        await runtimeAssetLoader.preloadGroup(chunkFiles, {
          priority: 'blocking',
          concurrency: 4,
          onProgress: snap => {
            const pct = snap.totalBytes > 0
              ? Math.min(99, Math.max(2, Math.round((snap.loadedBytes / snap.totalBytes) * 100)))
              : Math.min(99, Math.round((snap.doneFiles / Math.max(1, snap.totalFiles)) * 100))
            onProgress?.(pct, snap.loadedBytes, snap.totalBytes)
          },
        })
      },
      areMapChunksCached: chunkFiles => runtimeAssetLoader.isGroupLocalOrCached(chunkFiles),
      setSkinMode: (mode: SkinMode) => {
        curSkin = mode
        if (battle) {
          battle.stage.setSkinMode(mode)
          battle.session.setSkinMode(mode)
        }
        if (uiManager?.isOutOfGame) scheduleOutOfGamePrewarm(120)
      },
      setVoiceLang: (lang: VoiceLang) => {
        curLang = lang
        battle?.session.setVoiceLang(lang)
        if (uiManager?.isOutOfGame) scheduleOutOfGamePrewarm(120)
      },
      setHotkeyPreset: (preset: HotkeyPreset) => {
        curHotkeyPreset = preset
        battle?.session.setHotkeyPreset(preset)
        writeStoredHotkeyPreset(preset)
      },
      setAssetLoadMode: (mode: AssetLoadMode) => {
        curAssetLoadMode = mode
        writeStoredAssetLoadMode(mode)
      },
      getCacheStatus: () => {
        const s = runtimeAssetLoader.getCacheSummary()
        const bg = runtimeAssetLoader.getPrefetchStatus()
        return {
          cachedBytes: s.cachedBytes,
          totalBytes: s.totalRuntimeBytes,
          persistent: s.persistentSupported,
          fullCaching: fullCacheActive,
          fullCachePct,
          backgroundActive: bg.active,
          speedBps: bg.speedBps,
        }
      },
      requestFullClientCache: () => {
        triggerFullClientCache()
      },
      toggleMute: () => {
        if (battle) {
          battle.session.use('mute')
          curMuted = battle.session.muted
        } else {
          curMuted = !curMuted
          sound.mute(curMuted)
        }
        bgm.mute(curMuted)
        battleAudio?.mute(curMuted)
        menuBattleAudio.mute(curMuted)
      },
      isMuted: () => battle ? battle.session.muted : curMuted,
      playSound: (cue: UISoundCue) => sound.play(cueMap[cue]),
      renderBattleHud: (view, dt) => battle?.hud.render(view, manual ? undefined : dt),
      setBattleHudVisible: visible => { hudHost.hidden = !visible },
      drawLobbyHangar: args => {
        const failed = (error: unknown) => {
          if (args.room?.signal.aborted) return
          if (args.room) args.room.onReady(error)
          else console.error('机库场景载入失败', error)
        }
        if (battle) {
          battle.stage.drawLobbyHangar(args)
        } else if (battleInitJob) {
          void battleInitJob.then(rt => {
            if (uiManager?.activePageId === 'versus') rt.stage.drawLobbyHangar(args)
          }).catch(failed)
        } else {
          void ensureHangarHost().then(host => {
            if (uiManager?.activePageId === 'versus') host.draw(args)
          }).catch(failed)
        }
        if (args.playerRace !== curPlayerRace) {
          curPlayerRace = args.playerRace
          scheduleOutOfGamePrewarm(200)
        }
      },
      onOutOfGameStateChange: state => {
        curPlayerRace = state.playerRace
        if (state.aiRace !== 'random') curAiRace = state.aiRace
        curSkin = state.skinMode
        curLang = state.voiceLang
        scheduleOutOfGamePrewarm(180)
      },
      onPageChange: (pageId, isOutOfGame) => {
        if (pageId !== 'main-menu' || !isOutOfGame) {
          menuBattleAudio.sync(null)
        }
        if (battle) {
          battle.desk.shelled = isOutOfGame
          hudHost.hidden = isOutOfGame
          if (isOutOfGame) battle.input.clear()
          bgm.mute(battle.session.muted)
          battleAudio?.mute(battle.session.muted)
          menuBattleAudio.mute(battle.session.muted)
          if (isOutOfGame) battleAudio?.suspendBattlefield()
          battle.stage.setOutOfGame(isOutOfGame)
          battle.stage.resize()
        } else {
          hudHost.hidden = true
          bgm.mute(curMuted)
          menuBattleAudio.mute(curMuted)
          hangarHost?.resize()
        }
        if (isOutOfGame) {
          if (!outOfGameBootSettled && pageId !== 'main-menu') {
            outOfGameBootSettled = true
          }
          scheduleOutOfGamePrewarm(180)
        } else if (!fullCacheActive) {
          cancelOutOfGamePrewarm()
          runtimeAssetLoader.setBackgroundPrefetchPaused(true)
        }
      },
      syncMenuMusic: (weather, outOfGame, onMainMenu) => {
        bgm.mute(battle ? battle.session.muted : curMuted)
        bgm.sync(weather, outOfGame, onMainMenu)
      },
      syncMenuBattleAudio: frame => {
        menuBattleAudio.mute(battle ? battle.session.muted : curMuted)
        menuBattleAudio.sync(frame)
      },
      emitMenuBattleCue: (kind, pan) => {
        menuBattleAudio.emitCue(kind, pan)
      },
      createMenuDefenseSession: handlers => MenuDefenseMatch.create(handlers),
    },
  })

  // A direct map launch resets the frame clock during preload, before
  // the first render loop is registered.
  let last = performance.now()
  if (openMenu) {
    // Open Main Menu & V19 cast-iron plates in parallel behind zero-request HTML CRT indicator,
    // then start silent lobby/match prewarm strictly AFTER the full Main Menu 3D defense scene settles.
    await Promise.all([
      uiManager.open('main-menu'),
      whenV19PlatesReady(),
    ])
    loading.hidden = true
    void runtimeAssetLoader.initCache()
    void uiManager.whenCurrentPageSceneReady()
      .catch(() => {})
      .then(() => {
        outOfGameBootSettled = true
        if (uiManager?.isOutOfGame && !transitioningRealm) {
          scheduleOutOfGamePrewarm(180)
        }
      })
  } else {
    // Direct battle deep link (?test=1, ?map=storm, ?medic=1, etc.)
    await preloadAndStartMatch(
      initialMap,
      curScenario,
      !manual,
      '',
      curRoster,
      curPlayerRace,
      curAiRace,
      curAiProfile,
      visual.get('quick') === '1',
    )
    await uiManager.open('battle')
    if (visual.get('maps') === '1') battle?.stage.controls?.openMaps()
    if (!manual) loading.hidden = true
  }

  const silence = () => battle?.voices?.silence()
  const onVisibility = () => {
    silence()
    bgm.setHidden(document.hidden)
    battleAudio?.setHidden(document.hidden)
    menuBattleAudio.setHidden(document.hidden)
  }
  window.addEventListener('blur', silence)
  window.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('resize', () => {
    battle?.stage.resize()
    hangarHost?.resize()
    uiManager?.resize()
  })
  arena.addEventListener('webglcontextlost', () => fail('图形上下文已丢失，请重新打开页面。'))

  let id = 0
  function render(now: number) {
    const dt = Math.min(0.08, Math.max(0, (now - last) / 1000))
    lastRenderDtMs = dt * 1000
    last = now
    if (!battle) {
      uiManager?.tick(now, dt)
    } else if (transitioningRealm) {
      uiManager?.tick(now, dt)
    } else if (battle.desk.shelled) {
      uiManager?.tick(now, dt)
      if (uiManager?.activePageId === 'main-menu') battle.stage.pumpIdleOutOfGamePrewarm?.(lastRenderDtMs)
      sound.updateFirebats([], false, {x: 0, y: 0, w: 1, h: 1})
      sound.syncRifleShooters([], false)
      battle.exhaust.update([], true, 0)
      battleAudio?.suspendBattlefield()
    } else if (battle.session.ready) {
      battle.input.update(dt)
      battle.session.advance(dt)
      const v = battle.state()
      battle.stage.draw(v, battle.session.ping, now, !manual && battle.session.running, battle.session.running ? battle.playAt : undefined, battle.input.hoverId)
      uiManager?.tick(now, dt, v)
      const liveAudio = battle.session.running && !battle.session.muted
      if (!liveAudio) sound.syncRifleShooters([], false)
      const firebats = v.frame.entities.flatMap((e: any) => e.firebat && e.hp > 0
        ? [{id: e.id, x: e.x, y: e.y, mode: e.firebat.mode, heat: e.firebat.heat}]
        : [])
      sound.updateFirebats(firebats, liveAudio, v.view)
      battle.exhaust.update(firebats, !liveAudio, battle.stage.ventTail)
      if (!manual) {
        const envInst = battle.stage.environment
        const envState = envInst?.state?.snapshot?.() ?? battle.stage.environmentSnapshot?.() ?? battle.stage.failedEnvironment
        const rawWeather = envState?.weatherVisible === false ? 'clear' : envState?.weather
        const ambWeather: AmbienceWeatherId =
          rawWeather === 'rain' || rawWeather === 'snow' || rawWeather === 'wind' || rawWeather === 'sand'
            ? rawWeather
            : 'clear'
        battleAudio?.update(now, {
          scenario: battle.session.scenario,
          playerRace: battle.session.playerRace,
          tick: v.frame.tick,
          playing: battle.session.playing,
          paused: Boolean(battle.session.modal && battle.session.modal !== 'end'),
          muted: battle.session.muted,
          winner: v.frame.winner,
          entities: v.frame.entities,
          view: v.view,
          env: {
            map: battle.stage.map ?? battle.session.mapId,
            scene: envState?.scene === 'terrain' ? 'terrain' : 'whitebox',
            weather: ambWeather,
            flash: envInst?.flash ?? 0,
            creepActive: Boolean(battle.stage.creepActive ?? envInst?.creepActive),
          },
        })
      }
      loading.hidden = true
    }
    id = requestAnimationFrame(render)
  }

  window.addEventListener('pagehide', event => {
    silence()
    if (event.persisted) return
    cancelOutOfGamePrewarm()
    unbindPrefetchProgress()
    techStreamDirector.dispose()
    window.removeEventListener('blur', silence)
    window.removeEventListener('visibilitychange', onVisibility)
    bgm.dispose()
    battleAudio?.dispose()
    menuBattleAudio.dispose()
    sound.voice.dispose()
    cancelAnimationFrame(id)
    battleLoader?.dispose()
    uiManager?.dispose()
    hangarHost?.dispose()
    battle?.input.dispose()
    battle?.match.dispose()
    battle?.hud.dispose()
    battle?.stage.dispose()
  })

  id = requestAnimationFrame(render)
}
export const loadMainMenuDefenseModule = () => import('./presentation/stage/main-menu-defense.mjs')

boot().catch(error => { console.error(error); fail(String(error)) })
