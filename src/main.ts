import {wc3ModelPacks, wc3WeaponPack, wc3FactionCues, wc3UgcBaseTexturesPack} from './presentation/models/wc3/assets.ts'
import {workCue,factionCue,withFactionFeedback} from './presentation/models/wc3/faction-cues.ts'
import {landingCues,warcraftCastCue,warcraftShotCue} from './presentation/models/wc3/weapon-cues.ts'
import {MenuMusic, TAVERN_BGM_PACK, type MenuWeatherId} from './platform/bgm.ts'
import type {BattleAudio, AmbienceWeatherId} from './platform/battle-audio.ts'
import {MenuBattleAudio} from './platform/menu-battle-audio.ts'
import {MenuDefenseMatch} from './platform/menu-defense-match.ts'
import {MultiplayerClient} from './platform/multiplayer-client.ts'
import {Sound} from './platform/sound.ts'
import type {UiCue} from './platform/ui-sound.ts'
import {isUiHover} from './presentation/ui/shared/audio.ts'
import {priority as voicePriority} from './presentation/voice/events.ts'
import type {ChatChannelScope, MultiplayerMatchStart} from './application/contracts.ts'
import {raceTitle, skinForRoster} from './presentation/roster.ts'
import {graphicsQuality} from './presentation/quality.ts'
import {NightPreview} from './presentation/stage/night-preview.mjs'
import {UIManager, type UIPageId, type UISoundCue} from './presentation/ui/index.ts'
import type {BattleLoaderOverlay, BattleLoaderView} from './presentation/ui/shared/battle-loader-overlay.ts'
import {whenV19FoundryReady, whenV19PlatesReady} from './presentation/ui/shared/v19-foundry.ts'
import {MULTIPLAYER_TARGETS, VERSUS_TARGETS} from './presentation/ui/registry.ts'
import {chunkLoader, runtimeAssetLoader, type PreloadSnapshot} from './platform/chunk-loader.ts'
import {
  BELSHIR_PACK,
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
  AiDebugAction, AiProfile, CampaignDifficulty, Entity, Frame, GmSceneCommand, HotkeyPreset, Kind, MapId, MatchRules, MatchSeatSpec, Pos,
  DamageKind, DeathType, RosterMode, Scenario, SkinMode, VoiceLang,
  Sc2Race, DebugInfantry,
} from './domain/shared.ts'
import {loadCampaignProgress, recordCampaignVictory, unpackCampaignMap, type RawPackedCampaignMap} from './platform/campaign-loader.ts'
import {campaignDlc} from './platform/campaign-dlc.ts'
import {findWolMission} from './domain/sc2-campaign/catalog.ts'
import type {LocalData} from './domain/field-layout.ts'
import type {ConsoleView} from './presentation/console.ts'

const HOTKEY_STORAGE_KEY = 'sc3.hotkeyPreset'
const TUTORIAL_STORAGE_KEY = 'sc3.tutorialDismissed'

const ROSTER_STORAGE_KEY = 'sc3.versus.terranRoster'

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
  const visual = new URLSearchParams(location.search)
  const sound = new Sound()
  let curMuted = visual.get('muted') === '1'
  if (curMuted) sound.mute(true)
  if (visual.get('mode') === 'frontier-defense') {
    const [{startFrontier}, {FrontierMatch}, frontier, {BattleAudio}] = await Promise.all([
      import('./presentation/stage/frontier-runtime.mjs'),
      import('./platform/frontier-match.ts'),
      import('./domain/frontier-economy.ts'),
      import('./platform/battle-audio.ts'),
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
      music: new BattleAudio(chunkLoader, id => runtimeAssetLoader.hasFile(id)),
      muted: curMuted,
      uiAudio: {
        unlock: () => sound.unlock(),
        play: (cue: UiCue) => sound.playUi(cue),
        mute: (value: boolean) => sound.mute(value),
        stop: () => sound.ui.stop(),
      },
    })
    return
  }
  const manual = visual.get('test') === '1'
  if (!manual) graphicsQuality.armBootGuard()
  const requestedScenario = visual.get('scenario')
  let curScenario: Scenario = requestedScenario === 'classic' || requestedScenario === 'training' || requestedScenario === 'sc2'
    ? requestedScenario
    : (manual ? 'training' : 'sc2')
  let curRoster: RosterMode = visual.get('roster') === 'sc2' ? 'sc2' : 'custom'
  let curSkin: SkinMode = visual.get('skin') === 'sc2' ? 'sc2' : (curRoster === 'sc2' ? 'sc2' : 'custom')
  let curLang: VoiceLang = visual.get('lang') === 'zh' ? 'zh' : 'en'
  let curHotkeyPreset: HotkeyPreset = readStoredHotkeyPreset(visual.get('hotkeys'))
  let curAssetLoadMode: AssetLoadMode = readStoredAssetLoadMode(visual.get('loadMode'))
  const reqRace = visual.get('race')
  let curPlayerRace: Sc2Race = reqRace === 'zerg' || reqRace === 'protoss' ? reqRace : 'terran'
  const reqAiRace = visual.get('ai')
  let curAiRace: Sc2Race = reqAiRace === 'zerg' || reqAiRace === 'protoss' ? reqAiRace : 'terran'
  let curAiProfile: AiProfile = reqAiRace === 'none' || visual.get('quick') === '1' ? 'none' : 'full'

  const requested = visual.get('map')
  let belShirArrival = requested === 'belshir' && visual.get('menu') !== '1'
  const nightPreview = visual.get('scene') === 'night-shift' && visual.get('menu') !== '1' && !visual.get('campaign')
  const foundryPreview = visual.get('scene') === 'storm-foundry' && visual.get('menu') !== '1' && !visual.get('campaign')
  let foundryArrival = foundryPreview
  let previewView: NightPreview | undefined
  function closePreviewView() {
    previewView?.dispose()
    previewView = undefined
  }
  const defaultMap: MapId = manual ? 'training' : 'ashes'
  const initialMap: MapId = foundryPreview ? 'storm' :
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
      battleLoader = new mod.BattleLoaderOverlay(document.body, setMusicLoading)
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

  const hasCrosscraftPacks = Boolean(wc3ModelPacks.wc3_hpea)
  const mpClient = new MultiplayerClient(hasCrosscraftPacks)
  let activeMpStart: MultiplayerMatchStart | null = null
  let activeMpLayout: LocalData | null = null
  let pendingInviteRoom: string | null = visual.get('room')?.trim().toUpperCase() || null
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

  let activeCampaignMissionId = ''
  let activeCampaignDifficulty: CampaignDifficulty = 'normal'
  let lastCampaignLaunch: {missionId: string, difficulty: CampaignDifficulty} | null = null
  const directKeys = ['map', 'scene', 'daytime', 'weather', 'creep', 'fog', 'maps', 'overview', 'direct', 'scenario', 'race', 'ai', 'quick', 'campaign']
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
  if (openMenu && !visual.has('roster')) {
    try {
      if (localStorage.getItem(ROSTER_STORAGE_KEY) === 'sc2') curRoster = 'sc2'
    } catch { /* private browsing */ }
    if (!visual.has('skin')) curSkin = curRoster
  }
  let lobbyRoster = curRoster
  const initialPage: UIPageId = openMenu ? 'main-menu' : 'battle'

  let lockTimer = 0
  sound.bindWarcraftFactions(wc3FactionCues)
  sound.bindSc2Sfx(chunkLoader)
  let battleAudio: BattleAudio | undefined
  let battleAudioJob: Promise<BattleAudio> | undefined
  let battleAudioUnlocked = false
  let musicLoading = false
  let combatUntil = 0
  let combatPulse = false
  let advisorUntil = 0
  const ensureBattleAudio = (): Promise<BattleAudio> => {
    if (battleAudio) return Promise.resolve(battleAudio)
    battleAudioJob ??= import('./platform/battle-audio.ts').then(mod => {
      const inst = new mod.BattleAudio(chunkLoader, id => runtimeAssetLoader.hasFile(id))
      inst.mute(battle ? battle.session.muted : curMuted)
      inst.setHidden(document.hidden)
      if (battleAudioUnlocked) inst.unlock()
      battleAudio = inst
      return inst
    })
    return battleAudioJob
  }
  const menuBattleAudio = new MenuBattleAudio(chunkLoader)
  sound.onAdvisorSpeak = seconds => {
    advisorUntil = Math.max(advisorUntil, performance.now() + seconds * 1000)
    battleAudio?.duckMusic(seconds)
  }
  sound.outcomeHandler = win => musicLoading || (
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
  }, !visual.has('legacyMenu') && runtimeAssetLoader.hasFile(TAVERN_BGM_PACK),
  pack => !visual.has('legacyMenu') && runtimeAssetLoader.hasFile(pack))
  function setMusicLoading(visible: boolean): void {
    musicLoading = visible
    bgm.setLoading(visible)
    if (visible) {
      combatUntil = advisorUntil = 0
      combatPulse = false
      battleAudio?.suspendBattlefield()
      battle?.hud.campaignHud.setMusicPlayback(false)
    }
  }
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
      battle.hud.campaignHud.setMusicPlayback(false)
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
  async function returnToOutOfGame(targetPage: 'main-menu' | 'versus' | 'multiplayer'): Promise<void> {
    if (transitioningRealm) return
    transitioningRealm = true
    const returnScenario: Scenario = battle?.session.scenario ?? curScenario
    const returnMap: MapId = battle?.session.mapId === 'lab' ? initialMap : battle?.session.mapId ?? initialMap
    curScenario = returnScenario

    const isVersus = targetPage === 'versus'
    const isMp = targetPage === 'multiplayer'
    const kind = isVersus || isMp ? ('hangar' as const) : ('boot' as const)
    const title = isMp
      ? '多人联机 · 联机大厅与整备室'
      : isVersus
        ? '战备机库 · 三族阵营整备大厅'
        : 'Craft Versus · 两界酒馆'
    const subtitle = isMp
      ? '正在返回联机房间整备室'
      : isVersus
        ? '正在切换至三族高模整备大厅'
        : '正在返回酒馆大厅'
    const outTargets = isMp
      ? MULTIPLAYER_TARGETS
      : isVersus
        ? [
            ...VERSUS_TARGETS,
            ...(battle ? [] : ['presentation/stage/hangar-host.js']),
          ]
        : [
            'presentation/ui/shared/chrome.css',
            'presentation/ui/pages/main-menu/index.js',
            'presentation/ui/pages/main-menu/style.css',
            'presentation/ui/pages/main-menu/tavern-page.css',
            'presentation/ui/pages/main-menu/tavern-ui.css',
            'presentation/ui/pages/main-menu/tavern-social.css',
            'presentation/ui/pages/main-menu/tavern-match.css',
            ...(visual.has('legacyMenu') ? [
              'presentation/ui/pages/main-menu/scene/packs/faultline-03-diorama.js',
              'presentation/stage/main-menu-defense.js',
            ] : []),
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
      if (battle?.match.isRemote) {
        if (mpClient.snapshot.inMatch) mpClient.leaveRoom()
        battle.match.useLocal()
      }
      hibernateInGameRealm()

      if (!alreadyInMem) {
        const loadPhase = isMp
          ? '正在装载多人联机大厅界面…'
          : isVersus
            ? '正在装载战备机库与阵营高模资产…'
            : '正在装载酒馆界面与三维场景…'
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

      if (isMp) {
        await uiManager?.open('multiplayer', {scenario: returnScenario, map: returnMap})
        window.clearTimeout(outShowTimer)
        if (loaderShown) {
          await outLoader?.finishAndHide('联机大厅就绪', outCached)
        }
        scheduleOutOfGamePrewarm(450)
      } else if (isVersus) {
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
          phaseText: '正在初始化酒馆首帧…',
          progressPct: 84,
        })
        await uiManager?.open('main-menu', {scenario: returnScenario, map: returnMap})
        if (loaderShown) {
          await uiManager?.whenCurrentPageSceneReady()
          updateOutLoader({
            kind,
            title,
            subtitle,
            phaseText: '酒馆画面合成完毕…',
            progressPct: 97,
          })
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
        }
        window.clearTimeout(outShowTimer)
        if (loaderShown) {
          await outLoader?.finishAndHide('酒馆就绪', outCached)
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

  function describeLocalMap(data: LocalData) {
    const warcraft = data.crosscraft?.source === 'warcraft'
    const cells = warcraft ? 3 : 4
    const sizeLabel = (data.columns ?? 512) / cells + '×' + (data.rows ?? 512) / cells
    const ugc = data.crosscraft?.mode === 'ugc_scripted' ? data.crosscraft.ugc : undefined
    if (ugc) {
      const summary = [
        sizeLabel,
        '魔兽 UGC 脚本场景',
        Object.keys(ugc.units).length + ' 单位',
        Object.keys(ugc.items).length + ' 装备',
        Object.keys(ugc.assets ?? {}).length + ' 随图资产',
      ].join(' · ')
      return {sizeLabel, summary}
    }
    const original = data.crosscraft?.originalStarts ?? data.starts.length
    const summary = [
      sizeLabel,
      data.starts.length + (original > 8 ? ' 个可用出生点（原图 ' + original + '）' : ' 个出生点'),
      data.minerals.length + (warcraft ? ' 棵树' : ' 处矿点'),
      data.vents.length + (warcraft ? ' 座金矿' : ' 处气井'),
    ].join(' · ')
    return {sizeLabel, summary}
  }

  async function inspectLocalFile(file: File) {
    if (!hasCrosscraftPacks && /\.w3[mx]$/i.test(file.name)) {
      throw Error('当前版本缺少 WC3 本地资源包，无法导入魔兽地图')
    }
    const [{readLocalMap}, {makeLocalRegion}, {terrainIndex}] = await Promise.all([
      import('./platform/local-map.ts'),
      import('./domain/field-layout.ts'),
      import('./presentation/map-logic.ts'),
    ])
    const data = await readLocalMap(file, terrainIndex)
    const region = makeLocalRegion(data)
    const ugcTitle = data.crosscraft?.ugc?.mapName
    pendingLayout = data
    pendingLocalName = ugcTitle || file.name
    const {sizeLabel, summary} = describeLocalMap(data)
    const loaded = {
      name: ugcTitle ? `${ugcTitle} (${file.name})` : file.name,
      summary,
      region,
      sizeLabel,
      starts: data.starts.length,
      minerals: data.minerals.length,
      vents: data.vents.length,
      era: ['荒原','太空平台','室内设施','熔岩','丛林','沙漠','冰原','暮光'][region.art?.era ?? -1] ?? '本地布局',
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
          {RemoteMatch},
          {LockstepMatch},
          {MatchRouter},
          {UnitVoices},
          {voiceBank},
          {createSound},
          {Stage},
          {BattlefieldInput},
          {Hud},
          {sc2AttackActorForWeapon, sc2DataActorForKind},
          {D, HZ, mapLayout, mapSize, hasRelief, viewerTeamOf, isDaytimePreset},
        ] = await Promise.all([
          import('./application/production.ts'),
          import('./presentation/console.ts'),
          import('./application/session.ts'),
          import('./platform/match.ts'),
          import('./platform/remote-match.ts'),
          import('./platform/lockstep-match.ts'),
          import('./platform/match-router.ts'),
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
        const requestedWeather = visual.get('weather') ?? ''
        const previewWeather = ['clear', 'rain', 'snow', 'sand', 'wind'].includes(requestedWeather) ? requestedWeather : undefined
        const requestedDaytime = visual.get('daytime') ?? ''
        const previewDaytime = isDaytimePreset(requestedDaytime) ? requestedDaytime : undefined
        stage.configureEnvironment({
          scene: whitebox ? 'whitebox' : 'terrain',
          daytime: previewDaytime,
          weather: previewWeather,
          creep: visual.get('creep') === '1',
          fogVisible: visual.get('fog') !== '0',
        })

        const exhaust = createSound()
        sound.bindSc2Sfx(chunkLoader)

        // Match attacks to the submitted animation frame, including on a
        // slow or variable-refresh display. Never replay a stale frame.
        const pendingSounds:Array<{name:string,point:Pos,time:number,queued:number}>=[]
        stage.setCombatAudioClock((at:number)=>{
          if(!pendingSounds.length)return
          if(!session?.running || session.muted || document.hidden){
            pendingSounds.length=0
            return
          }
          const now=performance.now(), view=stage.camera.bounds()
          let keep=0
          for(const cue of pendingSounds){
            if(now-cue.queued>250 || at-cue.time>.15)continue
            if(cue.time>at+1e-6){pendingSounds[keep++]=cue;continue}
            const {x,y}=cue.point
            if(x>=view.x && x<=view.x+view.w && y>=view.y && y<=view.y+view.h){
              sound.play(cue.name,(x-view.x)*2/view.w-1)
            }
          }
          pendingSounds.length=keep
        })
        function playAt(
          name: string,
          point: Pos,
          opts?: {rate?: number, delay?: number, offset?: number, ownerId?: number, fieldShooter?: boolean, maxDuration?: number},
        ) {
          const {x, y, w, h} = stage.camera.bounds()
          if (point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h) {
            if(name.startsWith('wc3:') && !opts && 'tick' in point && typeof point.tick==='number'){
              if(!document.hidden && session?.running && !session.muted && pendingSounds.length<300){
                pendingSounds.push({name,point,time:point.tick/HZ,queued:performance.now()})
              }
              return
            }
            sound.play(name, (point.x - x) * 2 / w - 1, opts)
          }
        }

        let session: any
        let desk: any
        let input: any
        let wcAudioRequested=false
        let awaitingMarauder = false
        let lastCampaignCamSeq = -1
        let labArrival: 'tree' | 'shift' | 'preview' = nightPreview ? 'preview' : 'tree'

        function accept(frame: Frame, now = performance.now()) {
          const fresh = desk.accept(frame)
          if(fresh || !frame.tick || !session.running)pendingSounds.length=0
          const selfTeam = viewerTeamOf(frame)
          if (fresh) { closePreviewView(); input.clear(); stage.camera.reset(); sound.resetWeatherAlert(); lastCampaignCamSeq = -1 }
          session.accept(frame)
          if (frame.rules && wc3WeaponPack && (fresh || !frame.tick || !wcAudioRequested)) {
            wcAudioRequested=true
            void sound.prepareWarcraftSounds(wc3WeaponPack)
          }else if(!frame.rules)wcAudioRequested=false
          stage.accept(frame, now, session.running ? playAt : undefined)
          if (fresh) {
            const home = frame.rules && frame.entities.find(e=>e.team===selfTeam &&
              ['wc3_unpl','wc3_etol','wc3_htow','wc3_ogre'].includes(e.kind))
            const miners = home && frame.entities.filter(e=>e.team===selfTeam && e.order==='harvest')
            const firstMine = miners && frame.entities.find(e=>e.team===selfTeam && (e.kind==='wc3_ugol'||e.kind==='wc3_egol'))
            const work = firstMine || (miners && miners[0])
            const focusFoundry = foundryArrival && frame.map === 'storm' && !match.isRemote
            foundryArrival = false
            if (focusFoundry) previewView = new NightPreview(stage, true)
            stage.beginMapAppearance(startsWhitebox(frame.map ?? 'training'), focusFoundry ? 'road' : requestedStyle, previewWeather, focusFoundry, previewDaytime)
            if (frame.campaign?.camera) {
              lastCampaignCamSeq = frame.campaign.camera.seq
              stage.camera.applyDirective(frame.campaign.camera)
            } else if (frame.map === 'lab') {
              // Select the requested site before the first battlefield shader warmup.
              if (labArrival === 'preview' && !match.isRemote) previewView = new NightPreview(stage)
              stage.focusLab(labArrival === 'preview' ? 'shift' : labArrival)
              labArrival = 'tree'
              stage.controls?.refresh()
            } else if (home && work) {
              // Keep the town, the workers and the initial ghoul together.
              stage.camera.look({x:home.x+(work.x-home.x)*.43,y:home.y+(work.y-home.y)*.43})
            } else if (frame.viewerTeam !== undefined) {
              const myBase = frame.entities.find(e => e.team === selfTeam && D[e.kind]?.building)
                ?? frame.entities.find(e => e.team === selfTeam)
              if (myBase) stage.camera.look(myBase)
              else if (frame.map === 'coastal') stage.camera.look(mapLayout('coastal').homes[0])
              else if (hasRelief(frame.map)) stage.focusStorm('base')
            } else {
              if (frame.map === 'coastal') stage.camera.look(mapLayout('coastal').homes[0])
              if (hasRelief(frame.map)) stage.focusStorm('base')
            }
          } else if (frame.campaign?.camera && (frame.campaign.camera.seq !== lastCampaignCamSeq || frame.campaign.camera.lockUnitId != null)) {
            lastCampaignCamSeq = frame.campaign.camera.seq
            stage.camera.applyDirective(frame.campaign.camera)
          }
          if (frame.campaign?.gameCacheSnapshot || frame.campaign?.preloadSaveFile) {
            try {
              const raw = localStorage.getItem('faultline:wc3-ugc-save:v1')
              const store = raw ? JSON.parse(raw) : {caches: {}, preloads: {}}
              if (frame.campaign.gameCacheSnapshot) {
                Object.assign(store.caches, frame.campaign.gameCacheSnapshot)
              }
              if (frame.campaign.preloadSaveFile) {
                const pf = frame.campaign.preloadSaveFile
                const norm = pf.filename.trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
                store.preloads[norm] = pf.content
              }
              localStorage.setItem('faultline:wc3-ugc-save:v1', JSON.stringify(store))
            } catch {
              // Ignore quota or sandboxed storage errors
            }
          }
          if (fresh && belShirArrival && frame.map === 'local' && !match.isRemote) {
            belShirArrival = false
            const focus = visual.get('view')
            if (visual.get('overview') === '1') stage.overview()
            else if (focus === 'temple' || focus === 'falls' || focus === 'ramp') {
              stage.configureEnvironment({fogVisible:false})
              stage.focusStorm(focus === 'temple' ? 'river' : focus === 'falls' ? 'ford' : 'pass')
            } else stage.focusStorm('base')
          } else if (fresh && frame.map === initialMap && frame.map !== 'training' && visual.get('overview') === '1') stage.overview()
          // Use the opening squad for the radio preview without spawning a unit.
          if (fresh && marinePortraitPreview) {
            const marine = frame.entities.find(e => e.team === 0 && e.kind === 'sc2_marine')
            if (marine) {
              marinePortraitPreview = false
              session.choose([marine])
              stage.camera.look(marine)
            } else {
              const scv = frame.entities.find(e => e.team === 0 && e.kind === 'sc2_scv')
              if (scv) {
                const at = {x: scv.x + Math.cos(scv.angle) * 52, y: scv.y + Math.sin(scv.angle) * 52}
                session.debugMarine(0, 'sc2_marine', at)
              } else {
                marinePortraitPreview = false
              }
            }
          } else if (marinePortraitPreview) {
            const marine = frame.entities.find(e => e.team === 0 && e.kind === 'sc2_marine')
            if (marine) {
              marinePortraitPreview = false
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
              ?? frame.entities.find(e => e.team === 0 && e.kind === 'sc2_scv')
            if (anchor) {
              const at = {x: anchor.x + Math.cos(anchor.angle) * 52, y: anchor.y + Math.sin(anchor.angle) * 52}
              stage.camera.look(at)
              awaitingMarauder = kind === 'sc2_marauder'
              session.debugMarine(0, kind, at)
              if (kind === 'sc2_reaper') stage.requestReaperPreview(visual.get('reaperDebug'))
            }
          }
          sound.syncRifleShooters(frame.entities, session.running && !session.muted)
          // Hold the music down across successive shots. Off-screen fights
          // must not make the score pump while the player is at their base.
          if (session.running && !musicLoading && !desk.shelled && frame.fx.length) {
            const view = stage.camera.bounds()
            if (frame.fx.some(fx =>
              (fx.type === 'shot' || fx.type === 'blast' || fx.type === 'hit' || fx.type === 'hurt') &&
              fx.x >= view.x && fx.x <= view.x + view.w && fx.y >= view.y && fx.y <= view.y + view.h)) {
              combatUntil = performance.now() + 650
              combatPulse = true
            }
          }
          const wcLandings=frame.rules && frame.fx.length ? landingCues(frame.fx) : undefined
          for (const event of frame.fx) {
            if (event.type==='delivery') continue
            if (event.type === 'ambush' || (frame.rules && (!session.running || session.muted))) continue
            if (event.type==='blast' && wc3WeaponPack && event.subject && wcLandings?.has(event.subject.id)) continue
            if(event.wcRace && (event.type==='ready'||event.type==='mine')){
              if(!session.running || session.muted)continue
              const own=event.team===selfTeam
              if(!own && (event.type==='ready' && !event.style?.startsWith('wc_build_')))continue
              const unit=event.readyUnitId==null?undefined:frame.entities.find(e=>e.id===event.readyUnitId)?.kind
              const cue=workCue(event,unit)
              if(cue){
                if(own && (event.style==='wc_build_end'||event.style==='wc_upgrade'||event.readyUnitId!=null))sound.play(cue)
                else playAt(cue,event)
              }
              continue
            }
            if(event.type==='blast' && event.subject?.kind.startsWith('wc3_')){
              // UnitVoice owns the actor's death line. Do not stack a Terran
              // explosion on each corpse. Buildings use a local collapse cue.
              if(event.wcRace && D[event.subject.kind].building && session.running && !session.muted){
                const cue=factionCue(event.wcRace,'buildingDeath')
                if(cue)playAt(cue,event)
              }
              continue
            }
            if (event.type === 'hurt') {
              if (event.cause === 'fire' && !event.wcRace) playAt('sc2:firebat_attack_impact', event)
              continue
            }
            if (event.type === 'blast' && event.subject?.kind === 'firebat') {
              playAt('sc2:firebat_explode', event)
              continue
            }
            if (event.type === 'blast' && event.subject?.kind === 'medic') continue
            const subjectSkin = skinForRoster(event.subject?.rosterMode, frame.rosterMode, session.skinMode)
            if (event.type === 'blast' && event.subject?.kind === 'sc2_reaper' && subjectSkin === 'custom') continue
            // 01A's casualty controller owns the explosion cue.
            if (event.type === 'blast' && event.subject?.kind === 'sc2_ghost' &&
                (event.subject.ghostKit || subjectSkin === 'custom')) continue
            if (event.type === 'blast' && session.scenario === 'sc2') {
              const dataActor = event.subject ? sc2DataActorForKind(event.subject.kind) : undefined
              if (dataActor) {
                if (event.cause === 'explosive') playAt('sc2:explode', event)
                continue
              }
              playAt('sc2:explode', event)
              continue
            }
            if (event.type==='spell' && wc3WeaponPack && frame.rules) {
              const cue=warcraftCastCue(event)
              if(cue && session.running && !session.muted){
                const at=event.phase==='hit' && event.tx!=null && event.ty!=null ? {...event,x:event.tx,y:event.ty} : event
                playAt('wc3:'+cue,at)
              }
              continue
            }
            if (event.type === 'shot' && wc3WeaponPack && frame.rules) {
              const cue = warcraftShotCue(event, event.sourceKind==='wc3_Edem' ?
                stage.actors.weaponClip(event.shooterId) : undefined)
              if (cue) {
                if (session.running && !session.muted) {
                  playAt('wc3:'+cue,event)
                  if (event.sourceKind==='wc3_Edem' && event.weaponSlot!==2) {
                    playAt(cue==='blade2'?'wc3:edem2':'wc3:edem1',event)
                  }
                }
                continue
              }
            }
            if (event.type==='shot' && event.sourceKind?.startsWith('wc3_')) continue
            if (event.type==='shot' && !event.sourceKind && event.style?.startsWith('wc_')) {
              // Safe styles survive projection but no longer identify an
              // actor. Do not synthesize a generic gunshot for an unknown cue.
              const sample = event.style==='wc_bullet'?'gauss':event.style==='wc_rocket'?'missile':
                event.style.startsWith('wc_arrow')?'wc_arrow':event.style==='wc_blight'?'wc_blight':
                event.style==='wc_artillery'||event.style==='wc_lob'?'wc_lob':undefined
              if(sample && session.running && !session.muted)playAt('sc2:'+sample,event)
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
            if (event.type === 'ready') { if (event.team === selfTeam) sound.play('ready'); continue }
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
              prewarmSc2Kind: (kind, team, skin, roster) => { stage.actors.sc2?.prewarmKind?.(kind, team, skin, roster) },
            }, session.rosterMode)
          }
        }

        const localMatch = new WorkerMatch(manual, accept, fail)
        const remoteMatch = new RemoteMatch(mpClient, accept, msg => {
          console.error('[Multiplayer]', msg)
          uiManager?.patchState({lobbyError: true, lobbyNotice: msg})
        })
        const lockstepMatch = new LockstepMatch(mpClient, accept, msg => {
          console.error('[Lockstep]', msg)
          uiManager?.patchState({lobbyError: true, lobbyNotice: msg})
        })
        const match = new MatchRouter(localMatch, remoteMatch, lockstepMatch)
        match.setRenderDriven(true)
        const voices = new UnitVoices(voiceBank, sound.voice, (point: Pos) => {
          const {x, y, w, h} = stage.camera.bounds()
          return point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h
        }, chunkLoader)
        voices.setLanguage(curLang)

        const feedback=withFactionFeedback(sound,()=>session?.playerRace??curPlayerRace)
        session = new Session(match, stage.camera, feedback, voices, curScenario)
        session.tutorialStartCollapsed = Boolean(belShirArrival || previewDrop || marinePortraitPreview || visual.get('overview') === '1')
        try { session.tutorialDismissed = localStorage.getItem(TUTORIAL_STORAGE_KEY) === '1' } catch { /* storage unavailable */ }
        session.onTutorialDismissed = () => {
          try { localStorage.setItem(TUTORIAL_STORAGE_KEY, '1') } catch { /* Session still remembers in this tab. */ }
        }
        session.onGmPanel = (visible: boolean) => stage.controls?.setGmVisible(visible)
        session.onSendRemoteChat = (text: string, scope: 'all' | 'allies' | 'whisper', targetTeam: number | undefined, matchTick: number) => {
          mpClient.sendChat(text, {scope, targetTeam, matchTick})
        }
        session.onSendRemotePing = (ping: {x: number; y: number; kind: 'alert' | 'attack' | 'defend'; label?: string; matchTick: number}) => {
          mpClient.sendTacticalPing(ping)
        }
        mpClient.onChat(entry => {
          if (!desk?.shelled && match.isRemote && session?.ready) {
            session.receiveRemoteChat(entry)
          }
        })
        mpClient.onTacticalPing(ping => {
          if (!desk?.shelled && match.isRemote && session?.ready) {
            session.receiveRemotePing(ping)
          }
        })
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
          syncActiveCampaignVoice(curLang)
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
                ? `美术预览 · ${WEATHER_LABELS[cmd.weather] ?? cmd.weather}，对战天气不变。可在 GM 面板恢复跟随。`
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
          (id: string, shift?: boolean) => {
            if (id === 'sync-switch:lockstep' || id === 'sync-switch:state') {
              const target = id === 'sync-switch:lockstep' ? 'lockstep' : 'state'
              playUi('uiAction')
              mpClient.requestSyncSwitch(target)
              return
            }
            if (id === 'skip-cinematic') { playUi('uiClose'); match.skipCinematic(); return }
            if (id === 'camp-save') { playUi('uiAction'); match.saveCheckpoint(); return }
            if (id === 'camp-load') { playUi('uiAction'); match.loadCheckpoint(); return }
            if (id.startsWith('camp-merc:')) { playUi('uiCmd'); match.callMercenary(id.slice('camp-merc:'.length)); return }
            if (id === 'campaign-lobby') {
              playUi('uiNav')
              hud.campaignHud.setMusicPlayback(false)
              activeCampaignMissionId = ''
              match.clearCampaign?.()
              desk.shelled = true
              hudHost.hidden = true
              stage.hibernateOutOfGame()
              void uiManager?.open('campaign')
              return
            }
            if (id === 'campaign-replay' && lastCampaignLaunch) {
              playUi('uiPlay')
              void preloadAndStartCampaign(lastCampaignLaunch.missionId, lastCampaignLaunch.difficulty)
              return
            }
            desk.use(id, Boolean(shift))
          },
          (p: Pos, right: boolean, append: boolean, alt?: boolean) => session.map(p, right, append, alt),
          playUi,
          {
            project: (entity: Entity) => stage.tutorialTarget(entity),
          },
          {loader: chunkLoader, speakingOwner: () => sound.voice.speakingOwner},
          (x: number, y: number, h = 0) => stage.camera.project(x, y, h),
          stage.clockLighting,
          sound.ui,
        )
        hudHost.hidden = desk.shelled
        desk.onOpenCheatBar = (forcedScope?: ChatChannelScope) => hud.openCheatBar(forcedScope)
        desk.onCloseCheatBar = () => hud.closeCheatBar()
        desk.navigate = (target: string) => {
          const isRemote = Boolean(battle?.match.isRemote)
          const launch = uiManager?.sharedState.tavernLaunch
          // Normal multiplayer settlement keeps the server room and its seats.
          // When the player came through the tavern, return to that table.
          const returnToTable = target === 'versus' && isRemote &&
            (launch === 'room' || launch === 'match') &&
            !mpClient.snapshot.inMatch && !!mpClient.snapshot.room
          const pageId: 'main-menu' | 'versus' | 'multiplayer' =
            returnToTable ? 'main-menu' :
            target === 'multiplayer' || (target === 'versus' && isRemote)
              ? 'multiplayer'
              : target === 'versus'
                ? 'versus'
                : 'main-menu'
          void returnToOutOfGame(pageId)
        }

        stage.mountEnvironmentControls(
          document.body,
          async (map: MapId | 'belshir', site: 'tree' | 'shift' = 'tree') => {
            labArrival = site
            try {
              const scriptedUgc = map === 'local' && pendingLayout?.crosscraft?.mode === 'ugc_scripted'
              const native = map === 'local' && pendingLayout?.crosscraft?.source === 'warcraft'
              const rules = map === 'lab' ? undefined : session.frame?.rules ?? (native ? 'starcraft' : undefined)
              const seats = session.exerciseSeats(rules)
              if (seats && !scriptedUgc) {
                const layout = map === 'local' || map === 'belshir' ? undefined : mapLayout(map)
                const capacity = map === 'belshir' ? 2 : layout ? layout.starts.length || layout.homes.length : pendingLayout?.starts.length
                if (capacity !== undefined && seats.length > capacity) {
                  throw Error('地图的出生点少于当前参战席位，请在整备页调整人数')
                }
              }
              await preloadAndStartMatch(map, rules ? 'sc2' : session.scenario, scriptedUgc, '', session.rosterMode,
                session.playerRace, session.aiRace, session.aiProfile, false, false, seats)
            } catch (error) {
              labArrival = 'tree'
              throw error
            }
          },
          (cause: DamageKind, deathType?: DeathType) => session.debugDeath(cause, deathType),
          async (file: File) => (await inspectLocalFile(file)).summary,
          {
            belShirAvailable: runtimeAssetLoader.hasFile(BELSHIR_PACK),
            state: () => ({
              skinMode: session.skinMode,
              voiceLang: session.voiceLang,
              scenario: session.scenario,
              rules: session.frame?.rules,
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
              syncActiveCampaignVoice(lang)
              uiManager?.syncPrefs(session.skinMode, lang, session.scenario, session.rosterMode, session.playerRace, session.aiRace)
            },
            onApplyRoster: async (
              scenario: Scenario,
              rosterMode: RosterMode,
              playerRace: Sc2Race = session.playerRace,
              aiChoice: Sc2Race | 'none' = session.aiRace,
              rules?: MatchRules,
            ) => {
              const nextAiProfile: AiProfile = aiChoice === 'none' ? 'none' : 'full'
              const nextAiRace: Sc2Race = aiChoice === 'none' ? session.aiRace : aiChoice
              const requiresRules = playerRace.startsWith('wc_') || nextAiRace.startsWith('wc_') ||
                (session.mapId === 'local' && activeLayout?.crosscraft?.source === 'warcraft')
              if (requiresRules && !rules) rules = 'starcraft'
              if (rules) scenario = 'sc2'
              const seats = session.exerciseSeats(rules, playerRace, nextAiRace, nextAiProfile, rosterMode)
              const nextSkin: SkinMode = scenario === 'sc2' && rosterMode === 'sc2' ? 'sc2' : 'custom'
              curSkin = nextSkin
              curScenario = scenario
              curRoster = rosterMode
              curPlayerRace = playerRace
              curAiRace = nextAiRace
              curAiProfile = nextAiProfile
              if (session.mapId === 'local' && activeLayout) {
                await match.prepareLocal(activeLayout, scenario, rosterMode, playerRace, nextAiRace, nextAiProfile, seats)
              }
              await hud.prepareRace(playerRace, rules)
              stage.setSkinMode(nextSkin)
              session.setSkinMode(nextSkin)
              uiManager?.syncPrefs(nextSkin, session.voiceLang, scenario, rosterMode, playerRace, nextAiRace)
              input.clear()
              desk.resetTab()
              session.playerRace = playerRace
              session.aiRace = nextAiRace
              session.aiProfile = nextAiProfile
              session.reset(scenario, session.mapId, rosterMode, false, playerRace, nextAiRace, nextAiProfile, seats)
            },
          },
          (team: 0 | 1, kind?: Kind, count?: number) => {
            desk.close()
            if (kind && !manual) {
              const roster = (team === 1 ? session.frame?.aiRosterMode : undefined) ?? session.rosterMode
              const skin = skinForRoster(roster, session.rosterMode, session.skinMode)
              techStreamDirector.notifyUrgentKind(kind, team, session.voiceLang, skin, roster, {
                ensureAuthored: key => { void stage.actors.ensureAuthored(key) },
                prewarmSc2Kind: (k, t, skin, roster) => { stage.actors.sc2?.prewarmKind?.(k, t, skin, roster) },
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
          gmRoot.addEventListener('pointerover', e => {
            if (isUiHover(e)) sound.play('uiHover')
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
          view.heroPreview=input.heroPreview(hud.hoveredHeroAbility)
          view.showOrderQueue=input.showOrderQueue
          if (previewView?.clean) view.tutorial = undefined
          view.tutorialBase = hud.prepareTutorial(view)
          if (match.isRemote) {
            const mp = mpClient.snapshot
            const isHost = Boolean(mp.room && mp.room.hostPlayerId === mp.playerId)
            view.syncMode = match.syncMode ?? mp.activeSyncMode
            view.transport = mp.transport
            view.canSwitchSyncMode = mp.transport === 'server' && isHost && view.frame.winner === null
            view.syncSwitching = Boolean(mp.syncSwitching)
            if (mp.desyncTick !== null && mp.desyncTick !== undefined) {
              view.desyncWarning = `检测到帧同步哈希偏差（tick ${mp.desyncTick}）`
            }
          }
          return view
        }
        if (manual) {
          Object.assign(window, {trainingProbe: {
            view: () => session.ready ? desk.view(input.cursor) : undefined,
            project: (x: number, y: number, h = 0) => stage.camera.project(x, y, h),
            environment: () => stage.environmentSnapshot(),
            step: (ticks: number) => match.step(ticks),
            // Local manual-clock playtests use the same selection, command
            // card and targeting paths as the mouse. No simulation access.
            select: (ids:number[]) => {
              if (!session.ready || match.isRemote) return
              const own:Entity[]=session.frame.entities.filter((e:Entity)=>e.team===session.viewerTeam && !e.unselectable)
              session.choose(ids.map(id=>own.find(e=>e.id===id)).filter((e):e is Entity=>!!e))
            },
            focus: (p:Pos) => {
              if (!match.isRemote && Number.isFinite(p.x) && Number.isFinite(p.y)) session.map(p,false,false)
            },
            action: (id:string,shift=false) => {
              if (match.isRemote || !session.ready || !desk.view(input.cursor).actions.some((c:{id:string})=>c.id===id)) return false
              desk.use(id,shift)
              return true
            },
            target: (p:Pos,id?:number,right=false,append=false) => {
              if (match.isRemote || !session.ready || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return
              const hit=session.frame.entities.find((e:Entity)=>e.id===id)
              if (id===undefined || hit) session.target(p,right,append,hit)
            },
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
    selection: MapId | 'belshir',
    scenario: Scenario,
    autoStart: boolean,
    mapName: string,
    rosterMode: RosterMode,
    playerRace: Sc2Race,
    aiRace: Sc2Race,
    aiProfile: AiProfile,
    quickSandbox: boolean,
    aiWasRandom = false,
    seats?: readonly MatchSeatSpec[],
  ): Promise<void> {
    const belShir = selection === 'belshir'
    const map: MapId = belShir ? 'local' : selection
    if (belShir) {
      if (!runtimeAssetLoader.hasFile(BELSHIR_PACK)) throw Error('本机未装配贝尔石场景包')
      mapName = '贝尔石 · 丛林欢迎你'
    }
    if (map === 'local' && !belShir && !pendingLayout) {
      throw Error('请先选择一张本地地图')
    }

    cancelOutOfGamePrewarm()
    techStreamDirector.reset()
    battleLoader?.hideStreamPill()
    if (!manual) graphicsQuality.armBootGuard()

    curScenario = scenario
    curRoster = rosterMode
    curPlayerRace = playerRace
    curAiRace = aiRace
    curAiProfile = aiProfile

    // A map selection in the browser is only a candidate. Keep visual
    // records on the main thread and commit the region once its worker opens.
    const pending = map === 'local' && !belShir ? pendingLayout : undefined
    const prepareLayout = async (rt: BattleRuntime) => {
      activeCampaignMissionId = ''
      activeMpStart = null
      activeMpLayout = null
      rt.match.useLocal()
      rt.match.clearCampaign?.()
      const {wc3UgcAssets} = await import('./presentation/wc3-ugc/asset-pool.ts')
      const study = belShir
        ? await (await import('./presentation/stage/environment/belshir/load.mjs')).loadBelShir(chunkLoader, BELSHIR_PACK)
        : undefined
      const selected: LocalData | undefined = study?.data ?? pending
      if (!selected) {
        wc3UgcAssets.clear()
        return
      }
      if (selected.crosscraft?.ugc && !wc3UgcAssets.hasBaseTextures && wc3UgcBaseTexturesPack && chunkLoader.loadModule) {
        const mod = await chunkLoader.loadModule<{default?: Record<string, string>} | Record<string, string>>(wc3UgcBaseTexturesPack).catch(() => undefined)
        const dict = (mod && 'default' in mod && mod.default ? mod.default : mod) as Record<string, string> | undefined
        if (dict) wc3UgcAssets.installBaseTextures(dict)
      }
      wc3UgcAssets.install(selected.crosscraft?.ugc?.assets)
      const [{makeLocalRegion}, {installLocalRegion}] = await Promise.all([
        import('./domain/field-layout.ts'),
        import('./domain/shared.ts'),
      ])
      const region = makeLocalRegion(selected)
      await rt.stage.prepareMapArt(region)
      const {art: _art, ...rest} = selected
      let savedUgcStore: {caches?: Record<string, never>, preloads?: Record<string, string>} = {}
      if (rest.crosscraft?.ugc) {
        try {
          const raw = localStorage.getItem('faultline:wc3-ugc-save:v1')
          if (raw) savedUgcStore = JSON.parse(raw)
        } catch {
          // Ignore storage parse failures
        }
      }
      const physics = rest.crosscraft?.ugc
        ? {
            ...rest,
            crosscraft: {
              ...rest.crosscraft,
              ugc: {
                ...rest.crosscraft.ugc,
                assets: undefined,
                savedGameCaches: savedUgcStore.caches,
                savedPreloadFiles: savedUgcStore.preloads,
              },
            },
          }
        : rest
      await rt.match.prepareLocal(physics, scenario, rosterMode, playerRace, aiRace, aiProfile, seats)
      installLocalRegion(study ? study.attach(region) : region)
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
      rt.session.reset(scenario, map, rosterMode, quickSandbox, playerRace, aiRace, aiProfile, seats)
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
      seats,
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
    const teamLabel = seats ? `${seats.filter(s => s.side === 0).length}v${seats.filter(s => s.side === 1).length}` : '1v1'
    const matchSubtitle = quickSandbox
      ? '快速训练模式 · 默认无电脑 AI，按 Enter 输入「显示GM面板」可指派对手'
      : isDefaultStream
      ? (aiProfile === 'none'
          ? '单人战术演练 · 开局首屏包就绪即进场，后续科技包后台流式补齐'
          : teamLabel + ' 标准对战 · 开局首屏包就绪即刻开战，二三本科技与阵亡包后台无感流式补齐')
      : aiProfile === 'none'
      ? '单人战术演练 · 全科技树与战场环境完整预载'
      : teamLabel + ' 标准对战 · 参战阵营完整科技树、界面底板与高清材质读满后同步开战'

    const foeRoster = seats?.find(s => s.side === 1)?.rosterMode ?? rosterMode
    const playerLabel = `指挥官 · ${raceTitle(playerRace, scenario === 'sc2' ? rosterMode : undefined)}`
    const foeRace = aiProfile === 'none' ? undefined : (aiWasRandom ? 'random' as const : aiRace)
    const foeLabel = aiProfile === 'none'
      ? undefined
      : `电脑 AI · ${aiWasRandom ? '随机阵营' : raceTitle(aiRace, scenario === 'sc2' ? foeRoster : undefined)}`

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
          Promise.all([sound.prepareBattlePacks(plan.playableTargets),
            sound.prepareWarcraftSounds(plan.races.some(race=>race.startsWith('wc_')) ? wc3WeaponPack : undefined)]),
          new Promise<void>(resolve => window.setTimeout(resolve, alreadyLocal ? 80 : 400)),
        ]),
      ])

      if (map === 'lab') {
        updateOverlay(makeView(null, '正在装配盘根抱石与工业基地干道…', 62))
        await rt.stage.prepareTerrainLab()
      }
      if (belShir) updateOverlay(makeView(null, '正在装配贝尔石八层地表、山崖与丛林地标…', 62))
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
        rt.desk.launch(scenario, map, label, rosterMode, playerRace, aiRace, aiProfile, seats)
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
        rt.hud.prepareRace(playerRace, seats?.find(seat => seat.rules)?.rules),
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

      // Stagger post-reveal background prewarm waves so VFX pack loads, PCM audio warming,
      // and tech-tree streaming never stack into one frame-time spike right after reveal.
      const baseDelay = battleWarm || alreadyLocal ? 350 : 650
      window.setTimeout(() => {
        if (battle !== rt) return
        rt.stage.flushPostRevealPrewarm?.(plan.races)
      }, baseDelay)
      window.setTimeout(() => {
        if (battle !== rt) return
        void sound.warmCombatSamples().catch(() => {})
        if (!softwareGl && deferAmbienceToPostReveal) {
          void ensureBattleAudio().then(ba => ba.prepareForMatch(scenario, playerRace, 0)).catch(() => {})
        }
      }, baseDelay + 500)
      if (enteredEarly) {
        window.setTimeout(() => {
          if (battle !== rt) return
          activePrefetchSig = ''
          techStreamDirector.startMatchWaves(plan, {
            ensureAuthored: key => { void rt.stage.actors.ensureAuthored(key) },
            preserveBackgroundQueue: fullCacheActive,
            onProgress: manualEarlyClick
              ? (loaded, total, done) => bl.updateStreamPill(loaded, total, done)
              : undefined,
          })
        }, baseDelay + 1100)
      }

      const revealNow = performance.now()
      rt.stage.received = revealNow
      last = revealNow
      transitioningRealm = false
      if (loaderShown) {
        await bl.finishAndHide('战场部署完毕', battleWarm || alreadyLocal)
      }
      if (rt.session.ready) rt.hud.revealWeather(rt.session.frame)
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

  async function preloadAndStartMultiplayerMatch(
    start: MultiplayerMatchStart,
    customLayout?: LocalData | null,
  ): Promise<void> {
    if (transitioningRealm) return
    cancelOutOfGamePrewarm()
    techStreamDirector.reset()
    battleLoader?.hideStreamPill()
    if (!manual) graphicsQuality.armBootGuard()

    const foeSeat = start.seats.find(s => s.side !== start.viewerSide)
    const foeRace: Sc2Race = foeSeat?.race ?? start.playerRace
    curScenario = start.scenario
    curRoster = start.rosterMode
    curSkin = start.rosterMode
    curPlayerRace = start.playerRace
    curAiRace = foeRace
    curAiProfile = 'full'

    const bl = await ensureBattleLoader()
    const softwareGl = detectSoftwareWebGl()
    const mapStartsWhitebox = startsWhitebox(start.mapId)
    await runtimeAssetLoader.initCache()
    const plan = resolveMatchAssetPlan({
      quickSandbox: false,
      softwareGl,
      map: start.mapId,
      scenario: start.scenario,
      rosterMode: start.rosterMode,
      skinMode: curSkin,
      voiceLang: curLang,
      playerRace: start.playerRace,
      aiRace: foeRace,
      seats: start.seats,
      aiProfile: 'full',
      whitebox: mapStartsWhitebox,
    })

    const isDefaultStream = curAssetLoadMode === 'stream'
    const battleWarm = Boolean(battle)
    const activeGoalTargets = isDefaultStream ? plan.playableTargets : plan.optimalTargets
    const releasePrefetchHold = runtimeAssetLoader.holdBlockingTargets(activeGoalTargets)
    const alreadyLocal = await runtimeAssetLoader.isGroupLocalOrCached(activeGoalTargets)
    const fastLocalEntry = isDefaultStream || alreadyLocal
    const cacheSummary = runtimeAssetLoader.getCacheSummary()
    const playInit = runtimeAssetLoader.inspectGroup(plan.playableTargets)
    const optInit = runtimeAssetLoader.inspectGroup(plan.optimalTargets)
    const playableGoalBytes = Math.max(1, playInit.totalBytes)
    const totalGoalBytes = fastLocalEntry ? playableGoalBytes : Math.max(playableGoalBytes, optInit.totalBytes)

    const side0Count = start.seats.filter(s => s.side === 0).length
    const side1Count = start.seats.filter(s => s.side === 1).length
    const matchTitle = `联机 · ${start.mapTitle || MAP_TITLES[start.mapId]}`
    const syncTag = start.transport === 'p2p'
      ? '无服 P2P 帧同步对局'
      : start.syncMode === 'lockstep'
        ? '帧同步联机对局（转发服·省算力）'
        : '权威服状态同步对局'
    const matchSubtitle = `${side0Count}V${side1Count} ${syncTag} · 房号 ${start.roomCode}`
    const playerLabel = `${mpClient.snapshot.playerName} · ${raceTitle(start.playerRace, start.rosterMode)}`
    const foeLabel = `${foeSeat?.name ?? '敌方阵营'} · ${raceTitle(foeRace, foeSeat?.rosterMode)}`

    let playableReady = playInit.doneFiles >= playInit.totalFiles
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
      playerRace: start.playerRace,
      playerLabel,
      foeRace,
      foeLabel,
      foeRoleText: foeSeat?.kind === 'human' ? '联机对手' : '敌方阵营',
    })

    const wasOutOfGame = Boolean(uiManager?.isOutOfGame)
    loading.hidden = true
    bl.show(makeView(inspectActiveGoal(), '正在连接联机战区并装载参战阵营…', battleWarm && playableReady ? 36 : 5))

    transitioningRealm = true
    try {
      if (wasOutOfGame) {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        await suspendOutOfGameRealm()
      }

      await runtimeAssetLoader.preloadGroup(plan.playableTargets, {
        priority: 'blocking',
        concurrency: 6,
        onProgress: snap => {
          const ratio = snap.totalBytes > 0 ? snap.loadedBytes / snap.totalBytes : 0
          bl.update(makeView(inspectActiveGoal(), '正在装载战场核心与开局兵种…', 5 + ratio * 38))
        },
      })
      playableReady = true

      if (!fastLocalEntry) {
        await runtimeAssetLoader.preloadGroup(plan.optimalTargets, {
          priority: 'blocking',
          concurrency: 6,
          onProgress: snap => {
            const ratio = snap.totalBytes > 0 ? snap.loadedBytes / snap.totalBytes : 1
            bl.update(makeView(snap, '正在装载参战阵营完整资产…', 43 + ratio * 15))
          },
        })
      }

      if (!fullCacheActive) runtimeAssetLoader.setBackgroundPrefetchPaused(true)
      releasePrefetchHold()

      bl.update(makeView(null, '正在组装三维战场舞台…', 58))
      const initialAuthored = [...(fastLocalEntry ? plan.playableAuthoredKeys : plan.optimalAuthoredKeys)]
      const [rt] = await Promise.all([
        ensureBattleRuntime(initialAuthored, plan.races, plan.playableSc2ModelKeys, mapStartsWhitebox),
        whenV19FoundryReady(),
        Promise.race([
          Promise.all([sound.prepareBattlePacks(plan.playableTargets),
            sound.prepareWarcraftSounds(plan.races.some(race=>race.startsWith('wc_')) ? wc3WeaponPack : undefined)]),
          new Promise<void>(resolve => window.setTimeout(resolve, alreadyLocal ? 80 : 350)),
        ]),
      ])

      if (start.mapId === 'local') {
        bl.update(makeView(null, '正在构建自定义地图地形…', 63))
        let region: any = null
        if (start.chunkFile && start.blobKey) {
          try {
            const decoded = await decodePackedCatalogBlob(start.chunkFile, start.blobKey)
            region = decoded.region
            activeLayout = decoded.data
          } catch { /* fallback to server physics layout */ }
        }
        if (!region && customLayout) {
          const {makeLocalRegion} = await import('./domain/field-layout.ts')
          region = makeLocalRegion(customLayout)
          activeLayout = customLayout
        }
        if (region) {
          const {installLocalRegion} = await import('./domain/shared.ts')
          await rt.stage.prepareMapArt(region)
          installLocalRegion(region)
        }
      }

      activeCampaignMissionId = ''
      activeMpStart = start
      activeMpLayout = start.mapId === 'local' ? (activeLayout ?? customLayout ?? null) : null
      rt.match.clearCampaign?.()
      if (start.syncMode === 'lockstep') {
        rt.match.lockstep.prepareMatch(start, activeMpLayout)
        rt.match.useLockstep()
      } else {
        rt.match.useRemote()
      }
      rt.stage.setSkinMode(curSkin)
      rt.session.setSkinMode(curSkin)
      rt.session.setVoiceLang(curLang)
      rt.input.clear()
      if (start.mapId !== 'training') rt.stage.configureEnvironment({creep: false})

      bl.update(makeView(null, '等待所有联机玩家就绪并同步第 0 帧…', 67))
      const waitFrame = new Promise<void>(resolve => {
        firstFrameWaiters.push(resolve)
        window.setTimeout(resolve, 20_000)
      })
      rt.desk.launch(
        start.scenario,
        start.mapId,
        start.mapTitle,
        start.rosterMode,
        start.playerRace,
        foeRace,
        'none',
        start.seats,
      )
      rt.stage.controls?.refresh?.()
      await Promise.all([rt.hud.prepareRace(start.playerRace, start.seats.find(seat => seat.rules)?.rules), waitFrame])
      await rt.stage.appearanceReady

      await uiManager?.open('battle')
      const ambienceCached = chunkLoader.isLocalOrCached?.('presentation/sc2/packs/sfx-ambience.js') ?? false
      const deferAmbienceToPostReveal = fastLocalEntry && !ambienceCached
      const audioPrep = softwareGl || deferAmbienceToPostReveal
        ? Promise.resolve()
        : ensureBattleAudio().then(ba => ba.prepareForMatch(start.scenario, start.playerRace, battleWarm || alreadyLocal ? 40 : 180))
      if (rt.session.ready) {
        const v0 = rt.state()
        rt.hud.render(v0)
        if (typeof rt.stage.settleBattlefieldBeforeReveal === 'function') {
          await Promise.all([
            audioPrep,
            rt.stage.settleBattlefieldBeforeReveal(
              v0,
              rt.session.ping,
              (phaseText: string, ratio: number) => bl.update(makeView(null, phaseText, 72 + ratio * 27)),
            ),
          ])
        } else {
          await Promise.all([audioPrep, rt.stage.flushLiveHdSwaps?.() ?? rt.stage.flushAllHdSwaps?.()])
          rt.stage.draw(v0, rt.session.ping, performance.now(), false, undefined, undefined)
        }
        rt.hud.render(rt.state())
      } else {
        await audioPrep
      }

      const baseDelay = battleWarm || alreadyLocal ? 350 : 650
      window.setTimeout(() => {
        if (battle !== rt) return
        rt.stage.flushPostRevealPrewarm?.(plan.races)
      }, baseDelay)
      window.setTimeout(() => {
        if (battle !== rt) return
        void sound.warmCombatSamples().catch(() => {})
        if (!softwareGl && deferAmbienceToPostReveal) {
          void ensureBattleAudio().then(ba => ba.prepareForMatch(start.scenario, start.playerRace, 0)).catch(() => {})
        }
      }, baseDelay + 500)
      if (fastLocalEntry) {
        window.setTimeout(() => {
          if (battle !== rt) return
          activePrefetchSig = ''
          techStreamDirector.startMatchWaves(plan, {
            ensureAuthored: key => { void rt.stage.actors.ensureAuthored(key) },
            preserveBackgroundQueue: fullCacheActive,
          })
        }, baseDelay + 1100)
      }

      const revealNow = performance.now()
      rt.stage.received = revealNow
      last = revealNow
      transitioningRealm = false
      await bl.finishAndHide('联机战区同步完毕', battleWarm || alreadyLocal)
      if (rt.session.ready) rt.hud.revealWeather(rt.session.frame)
    } catch (err) {
      bl.hide()
      battle?.match.useLocal()
      console.error('联机战区启动失败', err)
      await uiManager?.open('multiplayer').catch(() => {})
      uiManager?.patchState({
        busy: false,
        lobbyError: true,
        lobbyNotice: '联机战区启动失败：' + (err instanceof Error ? err.message : String(err)),
      })
    } finally {
      releasePrefetchHold()
      transitioningRealm = false
    }
  }

  mpClient.onMatchStart(({start, customLayout}) => {
    void preloadAndStartMultiplayerMatch(start, customLayout)
  })

  mpClient.onSyncModeSwitch(ev => {
    const rt = battle
    const start = activeMpStart
    if (!rt || !start || !rt.match.isRemote) return
    if (ev.toMode === 'state') {
      rt.match.useRemote()
      rt.session.notify('已热切换为「状态同步（权威服）」')
      return
    }
    rt.session.notify(
      ev.expectedHash === 0
        ? '正在对齐帧同步战区进度…'
        : '正在热切换至「帧同步（转发服）」，正在对齐状态…',
    )
    const syncedStart: MultiplayerMatchStart = {
      ...start,
      syncMode: 'lockstep',
      matchSeed: ev.matchSeed,
      turnStepTicks: ev.turnStepTicks,
    }
    activeMpStart = syncedStart
    void rt.match.lockstep.catchUpFromStateSync(
      syncedStart,
      activeMpLayout,
      ev.handoffTick,
      ev.actionLog ?? [],
      ev.turnStepTicks,
      ev.startTurn ?? 0,
    ).then(({hash}: {hash: number}) => {
      if (battle !== rt) return
      const hashOk = ev.expectedHash === 0 || (hash >>> 0) === (ev.expectedHash >>> 0)
      if (hashOk) {
        rt.match.useLockstep()
      } else {
        rt.match.lockstep.detach()
        rt.match.useRemote()
        rt.session.notify('帧同步状态哈希校验不一致，已自动保持「状态同步」')
      }
      mpClient.sendSyncSwitchReady(ev.handoffTick, hash)
    }).catch((err: unknown) => {
      console.error('[Lockstep hot-switch]', err)
      rt.match.lockstep.detach()
      rt.match.useRemote()
      rt.session.notify('切换帧同步失败，已保持「状态同步」')
      mpClient.sendSyncSwitchReady(ev.handoffTick, 0)
    })
  })

  mpClient.onSyncModeSwitched(activeMode => {
    const rt = battle
    if (!rt || !rt.match.isRemote) return
    if (activeMode === 'state' && rt.match.syncMode === 'lockstep') {
      rt.match.useRemote()
      rt.session.notify('已切回「状态同步（权威服）」继续对局')
    } else if (activeMode === 'lockstep' && rt.match.syncMode === 'lockstep') {
      rt.session.notify('已热切换为「帧同步（转发服 · 极省算力）」')
    }
  })

  mpClient.onDesync(ev => {
    battle?.session.notify(`警告：检测到帧同步偏差（tick ${ev.tick}），房主可在暂停菜单切回状态同步`)
  })

  const syncActiveCampaignVoice = (lang: VoiceLang) => {
    if (!activeCampaignMissionId || !battle) return
    const entry = findWolMission(activeCampaignMissionId)
    if (!entry) return
    const vp = lang === 'en' ? (entry.voicePackEn ?? entry.voicePackZh) : (entry.voicePackZh ?? entry.voicePackEn)
    void battle.hud.campaignHud.loadVoicePack(vp)
  }

  async function preloadAndStartCampaign(missionId: string, difficulty: CampaignDifficulty): Promise<void> {
    const entry = findWolMission(missionId)
    if (!entry || !entry.playable || !entry.mapPack) {
      throw Error(`关卡 ${missionId} 尚未导入`)
    }
    cancelOutOfGamePrewarm()
    techStreamDirector.reset()
    battleLoader?.hideStreamPill()
    if (!manual) graphicsQuality.armBootGuard()
    transitioningRealm = true
    const bl = await ensureBattleLoader()
    loading.hidden = true
    bl.show({
      kind: 'battle',
      title: `自由之翼 · ${entry.code} ${entry.titleZh}`,
      subtitle: `${entry.planetZh} · 正在载入战役地图、模型与双语通讯语音…`,
      mode: curAssetLoadMode,
      phaseText: '正在加载战役地图与触发器数据…',
      progressPct: 14,
      loadedBytes: 1,
      totalBytes: 100,
      playableBytes: 100,
      cachedBytes: 0,
      speedBps: 0,
      playableReady: false,
      persistentCache: false,
      playerRace: 'terran',
      playerLabel: '雷诺游骑兵 · 人类',
    })
    try {
      if (!chunkLoader.loadModule) throw Error('当前运行环境缺少模块加载器')
      const requiredPacks = entry.dlcPacks?.length
        ? entry.dlcPacks
        : ['campaign-core', 'wol-units', 'wol-doodads-marsara', `mission-${entry.id.toLowerCase()}`]
      await campaignDlc.ensurePacksDownloaded(requiredPacks, prog => {
        const mbLoaded = (prog.loadedBytes / (1024 * 1024)).toFixed(1)
        const mbTotal = (prog.totalBytes / (1024 * 1024)).toFixed(1)
        const pct = Math.max(4, Math.min(62, Math.round(prog.progressPct * 0.62)))
        bl.show({
          kind: 'battle',
          title: `自由之翼 · ${entry.code} ${entry.titleZh}`,
          subtitle: `${entry.planetZh} · 战役外置扩展包下载中（已缓存至本地，后续秒开）`,
          mode: curAssetLoadMode,
          phaseText: `正在下载扩展包：${prog.activeLabel}（${mbLoaded} / ${mbTotal} MB）`,
          progressPct: pct,
          loadedBytes: prog.loadedBytes,
          totalBytes: Math.max(1, prog.totalBytes),
          playableBytes: Math.max(1, prog.totalBytes),
          cachedBytes: prog.cachedBytes,
          speedBps: prog.speedBps,
          playableReady: false,
          persistentCache: prog.cachedBytes > 0,
          playerRace: 'terran',
          playerLabel: '雷诺游骑兵 · 人类',
        })
      })
      const rawMapMod = await chunkLoader.loadModule<{default?: RawPackedCampaignMap}>(entry.mapPack)
      const rawMap = rawMapMod?.default ?? (rawMapMod as unknown as RawPackedCampaignMap)
      const textLang: VoiceLang = visual.get('textLang') === 'en' ? 'en' : 'zh'
      const baseMapData = await unpackCampaignMap(rawMap, textLang)
      const progress = loadCampaignProgress()
      const mapData = progress.purchasedUpgrades.length
        ? {...baseMapData, purchasedUpgrades: progress.purchasedUpgrades}
        : baseMapData
      bl.show({
        kind: 'battle',
        title: `自由之翼 · ${entry.code} ${entry.titleZh}`,
        subtitle: `${entry.planetZh} · ${entry.primaryGoalZh}`,
        mode: curAssetLoadMode,
        phaseText: '正在组装三维战役舞台与角色模型…',
        progressPct: 74,
        loadedBytes: 74,
        totalBytes: 100,
        playableBytes: 100,
        cachedBytes: 0,
        speedBps: 0,
        playableReady: false,
        persistentCache: true,
        playerRace: 'terran',
        playerLabel: '雷诺游骑兵 · 人类',
      })
      const modelKeys = entry.modelKeys ? [...entry.modelKeys] : ['camp_raynor', 'marine']
      const [{makeCampaignRegion}, {installLocalRegion}, rt] = await Promise.all([
        import('./domain/field-layout.ts'),
        import('./domain/shared.ts'),
        ensureBattleRuntime(['firebat', 'marine', 'scv', 'medic', 'reaper', 'ghost'], ['terran'], modelKeys, false),
        whenV19FoundryReady(),
      ])
      const startCam = mapData.cameras['1660'] ?? mapData.cameras['1'] ?? Object.values(mapData.cameras)[0]
      const startPt = mapData.points['505'] ?? mapData.points['1037'] ?? mapData.points['1'] ?? Object.values(mapData.points)[0]
      const startFocus = startCam ? {x: startCam.x, y: startCam.y} : startPt ? {x: startPt.x, y: startPt.y} : undefined
      const region = makeCampaignRegion(mapData.terrain, startFocus)
      installLocalRegion(region)
      curScenario = 'sc2'
      curRoster = 'sc2'
      curSkin = 'sc2'
      curPlayerRace = 'terran'
      curAiRace = 'terran'
      curAiProfile = 'none'
      rt.stage.setSkinMode('sc2')
      rt.session.setSkinMode('sc2')
      await rt.match.prepareCampaign(entry.id, difficulty, mapData, 'terran')
      const voicePack = curLang === 'en' ? (entry.voicePackEn ?? entry.voicePackZh) : (entry.voicePackZh ?? entry.voicePackEn)
      void rt.hud.campaignHud.loadVoicePack(voicePack)
      rt.input.clear()
      rt.stage.configureEnvironment({scene: 'terrain', weather: 'clear', creep: false})
      const waitFrame = new Promise<void>(resolve => {
        firstFrameWaiters.push(resolve)
        window.setTimeout(resolve, 1500)
      })
      activeCampaignMissionId = entry.id
      activeCampaignDifficulty = difficulty
      lastCampaignLaunch = {missionId: entry.id, difficulty}
      // Load frame 0 with autoStart=false so the intro cutscene stays at 00:00 while shaders settle, then start on reveal.
      rt.desk.close()
      rt.session.mapName = `${entry.code} · ${entry.titleZh}`
      rt.session.reset('sc2', 'local', 'sc2', false, 'terran', 'terran', 'none')
      await Promise.all([rt.hud.prepareRace('terran'), waitFrame])
      void rt.stage.setCampaignDoodads?.(mapData.doodads)
      await rt.stage.appearanceReady
      await uiManager?.open('battle')
      if (rt.session.ready) {
        const initCam = rt.session.frame.campaign?.camera ?? startFocus
        if (initCam) rt.stage.camera.look({x: initCam.x, y: initCam.y})
        const v0 = rt.state()
        rt.hud.render(v0)
        if (typeof rt.stage.settleBattlefieldBeforeReveal === 'function') {
          await rt.stage.settleBattlefieldBeforeReveal(v0, rt.session.ping)
        } else {
          rt.stage.draw(v0, rt.session.ping, performance.now(), false, undefined, undefined)
        }
        rt.hud.render(rt.state())
      }
      bl.hide()
      rt.session.use('start')
    } catch (err) {
      bl.hide()
      activeCampaignMissionId = ''
      throw err
    } finally {
      transitioningRealm = false
    }
  }

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && battle && !battle.desk.shelled && battle.session.ready) {
      const f = battle.session.frame
      if (f.campaign?.cinematic && f.campaign.cinematicSkippable) {
        e.preventDefault()
        e.stopPropagation()
        battle.match.skipCinematic()
      }
    }
  }, true)

  const reqMenuWeather = visual.get('menuWeather')
  const initialMenuWeather: MenuWeatherId | undefined =
    reqMenuWeather === 'clear' || reqMenuWeather === 'rain' || reqMenuWeather === 'snow' ||
    reqMenuWeather === 'wind' || reqMenuWeather === 'sand'
      ? reqMenuWeather
      : undefined

  // The local avatar has no match entity. Never stop a live unit's radio.
  const tavernSpeaker = -1
  const cueMap: Record<UISoundCue, UiCue> = {
    click: 'click',
    error: 'error',
    hover: 'uiHover',
    nav: 'uiNav',
    play: 'uiPlay',
    popup: 'uiPopup',
    close: 'uiClose',
    tab: 'uiTab',
    confirm: 'uiAction',
    ready: 'uiReady',
    chat: 'uiChat',
    faction: 'uiFaction',
    door: 'uiDoor',
    preview: 'uiPreview',
  }

  uiManager = new UIManager({
    parent: document.body,
    initialMap,
    initialScenario: curScenario,
    initialRace: curPlayerRace,
    firstLobbyRace: openMenu && hasCrosscraftPacks && !reqRace && !pendingInviteRoom ? 'wc_nightelf' : undefined,
    initialAiRace: curAiRace,
    initialSkin: curSkin,
    initialRoster: curRoster,
    initialLang: curLang,
    initialHotkeyPreset: curHotkeyPreset,
    initialAssetLoadMode: curAssetLoadMode,
    initialMenuWeather,
    services: {
      chunkLoader,
      multiplayer: {
        tavern: mpClient.tavern,
        serverNow:()=>mpClient.serverNow(),
        getState: () => mpClient.snapshot,
        subscribe: listener => mpClient.onState(listener),
        connect: serverUrl => mpClient.connect(serverUrl),
        disconnect: () => mpClient.disconnect(),
        setServerUrl: serverUrl => mpClient.setServerUrl(serverUrl),
        setPlayerName: name => mpClient.setPlayerName(name),
        refreshRooms: () => mpClient.refreshRooms(),
        createRoom: opts => {
          let customLayout: LocalData | null | undefined
          if (opts?.syncLocalLayout && pendingLayout) {
            const {art: _art, ...physics} = pendingLayout
            customLayout = physics
          }
          mpClient.createRoom({
            mapBased: opts?.mapBased,
            setupSeats: opts?.setupSeats,
            name: opts?.name,
            teamSize: opts?.teamSize,
            map: opts?.map,
            ...(customLayout ? {customLayout} : {}),
            scenario: opts?.scenario,
            rules: opts?.rules,
            rosterMode: opts?.rosterMode,
            race: opts?.race,
            ...(opts?.password !== undefined ? {password: opts.password} : {}),
            ...(opts?.isPrivate !== undefined ? {isPrivate: opts.isPrivate} : {}),
            ...(opts?.fillCpu !== undefined ? {fillCpu: opts.fillCpu} : {}),
            ...(opts?.syncMode ? {syncMode: opts.syncMode} : {}),
          })
        },
        joinRoom: (code, race, rosterMode, password, invitation, team) => mpClient.joinRoom(code, race, rosterMode, password, invitation, team),
        leaveRoom: () => mpClient.leaveRoom(),
        updateRoom: patch => {
          let customLayout: LocalData | null | undefined
          if (patch.syncLocalLayout && pendingLayout) {
            const {art: _art, ...physics} = pendingLayout
            customLayout = physics
          } else if (patch.map && patch.map.mapId !== 'local') {
            customLayout = null
          }
          mpClient.updateRoom({
            name: patch.name,
            teamSize: patch.teamSize,
            map: patch.map,
            ...(customLayout !== undefined ? {customLayout} : {}),
            scenario: patch.scenario,
            rules: patch.rules,
            rosterMode: patch.rosterMode,
            ...(patch.password !== undefined ? {password: patch.password} : {}),
            ...(patch.isPrivate !== undefined ? {isPrivate: patch.isPrivate} : {}),
            ...(patch.syncMode ? {syncMode: patch.syncMode} : {}),
          })
        },
        updateSeat: patch => mpClient.updateSeat(patch),
        sendChat: text => mpClient.sendChat(text),
        startMatch: () => mpClient.startMatch(),
        cancelCountdown: () => mpClient.cancelCountdown(),
        shuffleTeams: () => mpClient.shuffleTeams(),
        quickJoin: opts => mpClient.quickJoin(opts),
        joinMatchmaking: opts => mpClient.joinMatchmaking(opts),
        leaveMatchmaking: () => mpClient.leaveMatchmaking(),
        acceptMatchmaking: id => mpClient.acceptMatchmaking(id),
        declineMatchmaking: id => mpClient.declineMatchmaking(id),
        getPendingInviteRoom: () => pendingInviteRoom,
        clearPendingInviteRoom: () => { pendingInviteRoom = null },
        applyRoomCustomLayout: async () => {
          const data = mpClient.currentCustomLayout
          if (!data) return null
          const {makeLocalRegion} = await import('./domain/field-layout.ts')
          const region = makeLocalRegion(data)
          pendingLayout = data
          const title = mpClient.snapshot.room?.map.title || '联机自定义地图'
          pendingLocalName = title
          const {sizeLabel, summary} = describeLocalMap(data)
          const loaded = {
            name: title,
            summary,
            region,
            sizeLabel,
            starts: data.starts.length,
            minerals: data.minerals.length,
            vents: data.vents.length,
            era: '联机同步',
            categoryLabel: '联机地图',
          }
          uiManager?.syncLocalMap(loaded)
          return loaded
        },
        requestSyncSwitch: toMode => mpClient.requestSyncSwitch(toMode),
        createP2pRoom: opts => {
          let customLayout: LocalData | null | undefined
          if (opts?.syncLocalLayout && pendingLayout) {
            const {art: _art, ...physics} = pendingLayout
            customLayout = physics
          }
          mpClient.createP2pRoom({
            name: opts?.name,
            teamSize: opts?.teamSize,
            map: opts?.map,
            ...(customLayout ? {customLayout} : {}),
            scenario: opts?.scenario,
            rules: opts?.rules,
            rosterMode: opts?.rosterMode,
            race: opts?.race,
            fillCpu: opts?.fillCpu,
          })
        },
        createP2pInviteOffer: () => mpClient.createP2pInviteOffer(),
        acceptP2pGuestAnswer: code => mpClient.acceptP2pGuestAnswer(code),
        joinP2pOffer: code => mpClient.joinP2pOffer(code),
        leaveP2p: () => mpClient.leaveP2p(),
      },
      async launchCampaignMission({missionId, difficulty}: {missionId: string, difficulty: CampaignDifficulty}) {
        await preloadAndStartCampaign(missionId, difficulty)
      },
      async inspectCampaignDlc(packIds: readonly string[]) {
        const res = await campaignDlc.inspectPacks(packIds)
        return {
          manifestReady: res.manifestReady,
          totalBytes: res.totalBytes,
          cachedBytes: res.cachedBytes,
          missingBytes: res.missingBytes,
          allReady: res.allReady,
          missingCount: res.missingPacks.length,
          packCount: res.allPacks.length,
          ...(res.error ? {error: res.error} : {}),
        }
      },
      async downloadCampaignDlc(packIds: readonly string[], onProgress) {
        await campaignDlc.ensurePacksDownloaded(packIds, prog => {
          onProgress?.({
            totalBytes: prog.totalBytes,
            loadedBytes: prog.loadedBytes,
            speedBps: prog.speedBps,
            activeLabel: prog.activeLabel,
            progressPct: prog.progressPct,
          })
        })
      },
      async clearCampaignDlc() {
        await campaignDlc.clearCache()
      },
      async launchMatch({map, scenario, rosterMode, playerRace, aiRace, aiProfile = 'full', skinMode, voiceLang, hotkeyPreset, mapName, seats}) {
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
          seats,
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
        syncActiveCampaignVoice(lang)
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
      tavernVoice: {
        play: clip => sound.voice.play(tavernSpeaker, clip, voicePriority.move),
        stop: () => sound.voice.stop(tavernSpeaker),
      },
      uiAudio: sound.ui,
      playSound: (cue, race) => sound.playUi(cueMap[cue], race),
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
        const page = uiManager?.activePageId
        if ((page === 'versus' || page === 'multiplayer') && state.rosterMode !== lobbyRoster) {
          lobbyRoster = state.rosterMode
          try { localStorage.setItem(ROSTER_STORAGE_KEY, state.rosterMode) } catch { /* private browsing */ }
        }
        curRoster = state.rosterMode
        curSkin = state.skinMode
        curLang = state.voiceLang
        scheduleOutOfGamePrewarm(180)
      },
      onPageChange: (pageId, isOutOfGame) => {
        sound.ui.setSurface(isOutOfGame ? (pageId === 'main-menu' ? 'tavern' : 'steel') : undefined)
        if (pageId !== 'main-menu' || !isOutOfGame) {
          menuBattleAudio.sync(null)
        }
        if (battle) {
          battle.desk.shelled = isOutOfGame
          hudHost.hidden = isOutOfGame
          if (isOutOfGame) {
            closePreviewView()
            battle.input.clear()
          }
          bgm.mute(battle.session.muted)
          battleAudio?.mute(battle.session.muted)
          menuBattleAudio.mute(battle.session.muted)
          if (isOutOfGame) {
            sound.stopWeatherAlert()
            battle.hud.campaignHud.setMusicPlayback(false)
            battleAudio?.suspendBattlefield()
          }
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
      jukebox: bgm,
      syncMenuMusic: (weather, outOfGame, onMainMenu, tavern) => {
        bgm.mute(battle ? battle.session.muted : curMuted)
        bgm.sync(weather, outOfGame, onMainMenu, tavern)
      },
      syncMenuBattleAudio: frame => {
        menuBattleAudio.mute(battle ? battle.session.muted : curMuted)
        menuBattleAudio.sync(frame)
      },
      syncTavernRift: (progress, duration) => menuBattleAudio.syncTavernRift(progress, duration),
      emitMenuBattleCue: (kind, pan) => {
        menuBattleAudio.emitCue(kind, pan)
      },
      createMenuDefenseSession: (handlers, attackFaction) => MenuDefenseMatch.create(handlers, attackFaction),
    },
  })

  // A direct map launch resets the frame clock during preload, before
  // the first render loop is registered.
  let last = performance.now()
  if (openMenu) {
    bgm.setLoading(true)
    // Open Main Menu (or Multiplayer Lobby directly when arriving via a ?room=CODE invite link)
    const bootPage: UIPageId = pendingInviteRoom ? 'multiplayer' : 'main-menu'
    if (pendingInviteRoom) {
      await runtimeAssetLoader.preloadGroup(
        MULTIPLAYER_TARGETS,
        {priority: 'blocking', concurrency: 6},
      )
    }
    await Promise.all([
      uiManager.open(bootPage),
      whenV19PlatesReady(),
    ])
    loading.hidden = true
    bgm.setLoading(false)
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
    // Direct battle deep link (?campaign=TRaynor01, ?test=1, ?map=storm, ?medic=1, etc.)
    const requestedCampaign = visual.get('campaign')
    if (requestedCampaign) {
      await preloadAndStartCampaign(requestedCampaign, 'normal')
      loading.hidden = true
    } else {
      await preloadAndStartMatch(
        nightPreview ? 'lab' : requested === 'belshir' && !foundryPreview ? 'belshir' : initialMap,
        curScenario,
        !manual,
        nightPreview ? '雨夜标杆 · 铸造厂' : foundryPreview ? '风暴矿脊 · 河岸铸造厂' : '',
        curRoster,
        curPlayerRace,
        curAiRace,
        nightPreview || foundryPreview ? 'none' : curAiProfile,
        visual.get('quick') === '1',
      )
      await uiManager.open('battle')
      if (visual.get('maps') === '1') battle?.stage.controls?.openMaps()
      if (!manual) loading.hidden = true
    }
  }

  const silence = () => {
    sound.ui.stop()
    battle?.voices?.silence()
    sound.stopWeatherAlert()
  }
  const onVisibility = () => {
    silence()
    bgm.setHidden(document.hidden)
    if (document.hidden) battle?.hud.campaignHud.setMusicPlayback(false)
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

  const onBeforeUnload = () => graphicsQuality.markBootHealthy()
  window.addEventListener('beforeunload', onBeforeUnload)

  const firebatsScratch: Array<{id: number, x: number, y: number, mode: string, heat: number}> = []
  let lastFirebatsTick = -1
  let bootHealthyMs = 0
  let id = 0
  function render(now: number) {
    const dt = Math.min(0.08, Math.max(0, (now - last) / 1000))
    lastRenderDtMs = dt * 1000
    last = now
    if (graphicsQuality.bootGuardArmed) {
      if (!document.hidden && dt > 0) {
        bootHealthyMs += lastRenderDtMs
        if (bootHealthyMs >= 3000) {
          bootHealthyMs = 0
          graphicsQuality.markBootHealthy()
        }
      }
    } else if (bootHealthyMs !== 0) {
      bootHealthyMs = 0
    }
    // Drain any queued 20 Hz Worker snapshot BEFORE state/draw in this single rAF,
    // preventing post-draw double-work frames and aligning interpolation with rAF `now`.
    battle?.match?.flush?.(now)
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
      if (v.frame.campaign?.outcome === 'victory' && activeCampaignMissionId) {
        const entry = findWolMission(activeCampaignMissionId)
        const achIds = v.frame.campaign.achievements?.map(a => a.id) ?? []
        recordCampaignVictory(activeCampaignMissionId, activeCampaignDifficulty, entry?.rewardCredits ?? 0, achIds)
        activeCampaignMissionId = ''
      }
      battle.stage.draw(v, battle.session.ping, now, !manual && battle.session.running, battle.session.running ? battle.playAt : undefined, battle.input.hoverId)
      uiManager?.tick(now, dt, v)
      const liveAudio = battle.session.running && !battle.session.muted
      sound.syncWeatherAlert(v.frame, liveAudio)
      if (!liveAudio) sound.syncRifleShooters([], false)
      if (v.frame.tick !== lastFirebatsTick) {
        lastFirebatsTick = v.frame.tick
        firebatsScratch.length = 0
        const ents = v.frame.entities
        for (let i = 0; i < ents.length; i++) {
          const e: any = ents[i]
          if (e.firebat && e.hp > 0) {
            firebatsScratch.push({id: e.id, x: e.x, y: e.y, mode: e.firebat.mode, heat: e.firebat.heat})
          }
        }
      }
      sound.updateFirebats(firebatsScratch, liveAudio, v.view)
      battle.exhaust.update(firebatsScratch, !liveAudio, battle.stage.ventTail)
      if (!manual && !musicLoading) {
        const envInst = battle.stage.environment
        const envState = battle.stage.environmentFrameSettings?.() ?? envInst?.state?.snapshot?.() ?? battle.stage.failedEnvironment
        const rawWeather = envState?.weatherVisible === false ? 'clear' : envState?.weather
        const ambWeather: AmbienceWeatherId =
          rawWeather === 'rain' || rawWeather === 'snow' || rawWeather === 'wind' || rawWeather === 'sand'
            ? rawWeather
            : 'clear'
        const combat = now < combatUntil
        const paused = Boolean(battle.session.modal && battle.session.modal !== 'end')
        battle.hud.campaignHud.setMusicPlayback(
          Boolean(v.frame.campaign && battle.session.playing && !document.hidden && !battle.session.muted),
          combat || paused || now < advisorUntil || !!v.frame.campaign?.transmission,
        )
        battleAudio?.update(now, {
          scenario: battle.session.scenario,
          playerRace: battle.session.playerRace,
          combat: combatPulse,
          campaignMusic: battle.hud.campaignHud.hasMusic,
          tick: v.frame.tick,
          playing: battle.session.playing,
          paused,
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
        combatPulse = false
      }
      loading.hidden = true
    }
    id = requestAnimationFrame(render)
  }

  window.addEventListener('pagehide', event => {
    graphicsQuality.markBootHealthy()
    silence()
    if (event.persisted) return
    cancelOutOfGamePrewarm()
    unbindPrefetchProgress()
    techStreamDirector.dispose()
    window.removeEventListener('beforeunload', onBeforeUnload)
    window.removeEventListener('blur', silence)
    window.removeEventListener('visibilitychange', onVisibility)
    bgm.dispose()
    battleAudio?.dispose()
    menuBattleAudio.dispose()
    sound.ui.stop()
    sound.voice.dispose()
    cancelAnimationFrame(id)
    battleLoader?.dispose()
    uiManager?.dispose()
    hangarHost?.dispose()
    battle?.input.dispose()
    battle?.match.dispose()
    battle?.hud.dispose()
    battle?.stage.dispose()
    mpClient.disconnect()
  })

  id = requestAnimationFrame(render)
}
export const loadMainMenuDefenseModule = () => import('./presentation/stage/main-menu-defense.mjs')

boot().catch(error => { console.error(error); fail(String(error)) })
