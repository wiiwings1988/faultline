import {MenuMusic, type MenuWeatherId} from './platform/bgm.ts'
import {BattleAudio, type AmbienceWeatherId} from './platform/battle-audio.ts'
import {Sound} from './platform/sound.ts'
import {UIManager, type UIPageId, type UISoundCue} from './presentation/ui/index.ts'
import {BattleLoaderOverlay} from './presentation/ui/shared/battle-loader-overlay.ts'
import {whenV19FoundryReady} from './presentation/ui/shared/v19-foundry.ts'
import {STORYMODE_UI_HEROES} from './presentation/sc2/storymode-ui-manifest.ts'
import {chunkLoader, runtimeAssetLoader, type PreloadSnapshot} from './platform/chunk-loader.ts'
import {
  TechTreeStreamDirector,
  readStoredAssetLoadMode,
  resolveFullClientTargets,
  resolveMatchAssetPlan,
  writeStoredAssetLoadMode,
  type AssetLoadMode,
  type AuthoredUnitKey,
} from './platform/asset-packs.ts'
import {
  mapLayout, installLocalRegion, hasRelief,
  type AiDebugAction, type AiProfile, type Frame, type HotkeyPreset, type Kind, type MapId, type Pos,
  type DamageKind, type DeathType, type RosterMode, type Scenario, type SkinMode, type VoiceLang,
  type Sc2Race, type DebugInfantry,
} from './domain/shared.ts'
import {makeLocalRegion, type LocalData} from './domain/field-layout.ts'
import {readLocalMap} from './platform/local-map.ts'
import {terrainIndex} from './presentation/map-logic.ts'
import type {ConsoleView} from './presentation/console.ts'

const HOTKEY_STORAGE_KEY = 'sc3.hotkeyPreset'

const RACE_NAMES: Record<Sc2Race, string> = {
  terran: '人类',
  zerg: '异虫',
  protoss: '星灵',
}

const MAP_TITLES: Record<MapId, string> = {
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

const loading = document.getElementById('loading')!
function fail(message: string) {
  loading.hidden = false
  loading.textContent = '训练场加载失败，请使用支持 WebGL 2 的桌面浏览器。' + message
}

type HangarHostLike = {
  resize(): void
  draw(args: unknown): void
  prepareRace(playerRace: Sc2Race): Promise<void>
  takeRenderer(): unknown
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
  const isWhiteboxMap = (m: MapId) => m === 'training' || m === 'ashes'

  const arena = document.querySelector<HTMLCanvasElement>('#arena')!
  const hudHost = document.getElementById('hud')!
  const battleLoader = new BattleLoaderOverlay(document.body)

  let uiManager: UIManager | undefined
  let battle: BattleRuntime | undefined
  let battleInitJob: Promise<BattleRuntime> | undefined
  let hangarHost: HangarHostLike | undefined
  let hangarInitJob: Promise<HangarHostLike> | undefined
  let transitioningRealm = false

  let idleAbort: AbortController | undefined
  const techStreamDirector = new TechTreeStreamDirector()
  let fullCacheActive = false
  let fullCachePct = 0

  let pendingLayout: LocalData | undefined
  let pendingLocalName = ''
  let previewDrop: DebugInfantry | undefined
  let firstFrameWaiters: Array<() => void> = []

  const directKeys = ['map', 'scene', 'weather', 'creep', 'fog', 'maps', 'overview', 'direct', 'scenario', 'race', 'ai', 'quick']
  if (!manual && visual.get('menu') !== '1' && visual.get('overview') !== '1') {
    if (visual.get('medic') === '1') previewDrop = 'medic'
    else if (visual.get('reaper') === '1' && curScenario === 'sc2' && curPlayerRace === 'terran') previewDrop = 'sc2_reaper'
    else if (curScenario === 'sc2' && curPlayerRace === 'terran' &&
      (visual.get('marauder') === '1' || visual.get('marauder') === 'mirror')) previewDrop = 'sc2_marauder'
  }
  const openMenu = visual.get('menu') === '1' || (!manual && !previewDrop && !directKeys.some(k => visual.has(k)))
  const initialPage: UIPageId = openMenu ? 'main-menu' : 'battle'

  let lockTimer = 0
  const sound = new Sound()
  const battleAudio = new BattleAudio(chunkLoader)
  sound.onAdvisorSpeak = () => battleAudio.duckMusic(2.4)
  sound.outcomeHandler = win => (
    battle?.session.scenario === 'sc2'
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
  const unlock = () => { sound.unlock(); battle?.exhaust.unlock(); bgm.unlock(); battleAudio.unlock() }
  for (const evt of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'keydown'] as const) {
    window.addEventListener(evt, unlock, true)
  }

  /** Lightweight Out-of-Game idle warm-up: ONLY preloads the active race's 2 hangar heroes, never In-Game battle packs. */
  function warmOutOfGameHangar(): void {
    idleAbort?.abort()
    if (battle || transitioningRealm) return
    const ctrl = new AbortController()
    idleAbort = ctrl
    const heroPair = STORYMODE_UI_HEROES[curPlayerRace]
    const targets = ['presentation/stage/hangar-host.js', heroPair.left.packPath, heroPair.right.packPath]
    void runtimeAssetLoader.preloadGroup(targets, {priority: 'idle', concurrency: 1, signal: ctrl.signal}).catch(() => {})
  }

  async function purgeSharedHdTextures(): Promise<void> {
    if (runtimeAssetLoader.isLoaded('presentation/sc2/shared-textures.js')) {
      const st = await import('./presentation/sc2/shared-textures.ts')
      st.purgeHdTextureCache()
    }
  }

  /** Completely unloads all Out-of-Game 3D scenes, WebGL resources, StoryMode hero bitmaps, BGM PCM buffers & module caches. */
  async function unloadOutOfGameRealm(): Promise<void> {
    idleAbort?.abort()
    bgm.unloadAssets()
    uiManager?.unloadOutOfGamePages()
    if (hangarHost) {
      hangarHost.dispose()
      hangarHost = undefined
      hangarInitJob = undefined
    }
    await purgeSharedHdTextures()
    runtimeAssetLoader.unloadOutOfGameModules()
  }

  /** Completely unloads all In-Game simulation Worker, Stage 3D VRAM, HUD WebGL/2D canvases, HD bitmaps, SFX/Voice PCM & module caches. */
  async function unloadInGameRealm(): Promise<void> {
    idleAbort?.abort()
    techStreamDirector.reset()
    battleLoader.hideStreamPill()
    firstFrameWaiters = []
    const rt = battle
    battle = undefined
    battleInitJob = undefined
    uiManager?.unloadInGamePages()
    if (rt) {
      rt.voices?.dispose?.()
      rt.exhaust.update([], true, 0)
      sound.unloadBattleAssets()
      battleAudio.unloadAssets()
      rt.input.dispose()
      rt.match.dispose()
      rt.hud.dispose()
      rt.stage.dispose()
    }
    hudHost.hidden = true
    hudHost.replaceChildren()
    await purgeSharedHdTextures()
    runtimeAssetLoader.unloadInGameModules()
  }

  /** Transition B (`局内 -> 局外`): Shows full-screen Return Loading Screen, tears down 100% of In-Game assets, and reloads Out-of-Game. */
  async function returnToOutOfGame(targetPage: 'main-menu' | 'versus'): Promise<void> {
    if (transitioningRealm) return
    transitioningRealm = true
    const returnScenario: Scenario = battle?.session.scenario ?? curScenario
    const returnMap: MapId = battle?.session.mapId ?? initialMap
    curScenario = returnScenario

    const isVersus = targetPage === 'versus'
    const kind = isVersus ? ('hangar' as const) : ('boot' as const)
    const title = isVersus ? '战备机库 · 三族阵营整备大厅' : '星际争霸：灰潮回响'
    const subtitle = isVersus
      ? '正在彻底卸载战场显存并恢复三族高模整备大厅'
      : '正在彻底卸载战场显存并恢复主界面双军态势'
    const heroPair = STORYMODE_UI_HEROES[curPlayerRace]
    const outTargets = isVersus
      ? [
          'presentation/ui/shared/chrome.css',
          'presentation/ui/pages/versus-lobby/index.js',
          'presentation/ui/pages/versus-lobby/style.css',
          'presentation/stage/hangar-host.js',
          heroPair.left.packPath,
          heroPair.right.packPath,
        ]
      : [
          'presentation/ui/shared/chrome.css',
          'presentation/ui/pages/main-menu/index.js',
          'presentation/ui/pages/main-menu/style.css',
          'presentation/ui/pages/main-menu/scene/packs/faultline-03-diorama.js',
        ]

    loading.hidden = true
    battleLoader.show({
      kind,
      title,
      subtitle,
      phaseText: '正在卸载战场三维显存、高清贴图与模拟线程…',
      progressPct: 5,
    })

    try {
      // Paint the loading screen curtain before tearing down the battlefield underneath
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      await unloadInGameRealm()

      const loadPhase = isVersus ? '正在装载战备机库与阵营高模资产…' : '正在装载主界面与实时双军态势场景…'
      const initSnap = runtimeAssetLoader.inspectGroup(outTargets)
      battleLoader.update({
        kind,
        title,
        subtitle,
        phaseText: loadPhase,
        progressPct: 24,
        loadedBytes: initSnap.loadedBytes,
        totalBytes: initSnap.totalBytes,
      })

      await runtimeAssetLoader.preloadGroup(outTargets, {
        priority: 'blocking',
        concurrency: 6,
        onProgress: snap => {
          const ratio = snap.totalBytes > 0 ? snap.loadedBytes / snap.totalBytes : 1
          battleLoader.update({
            kind,
            title,
            subtitle,
            phaseText: loadPhase,
            progressPct: 24 + ratio * 50,
            loadedBytes: snap.loadedBytes,
            totalBytes: snap.totalBytes,
            speedBps: snap.speedBps,
          })
        },
      })
      await whenV19FoundryReady()

      if (isVersus) {
        battleLoader.update({
          kind,
          title,
          subtitle,
          phaseText: '正在解码高模高清贴图与预热机库灯光…',
          progressPct: 78,
        })
        const host = await ensureHangarHost()
        await host.prepareRace(curPlayerRace)
        battleLoader.update({
          kind,
          title,
          subtitle,
          phaseText: '正在合成战备机库首帧画面…',
          progressPct: 93,
        })
        await uiManager?.open('versus', {scenario: returnScenario, map: returnMap})
        await uiManager?.whenCurrentPageSceneReady()
        await battleLoader.finishAndHide('整备机库就绪')
      } else {
        battleLoader.update({
          kind,
          title,
          subtitle,
          phaseText: '正在初始化主界面双军半岛态势首帧…',
          progressPct: 82,
        })
        await uiManager?.open('main-menu', {scenario: returnScenario, map: returnMap})
        await uiManager?.whenCurrentPageSceneReady()
        battleLoader.update({
          kind,
          title,
          subtitle,
          phaseText: '主界面画面合成完毕…',
          progressPct: 97,
        })
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
        await battleLoader.finishAndHide('指挥终端就绪')
        window.setTimeout(() => {
          if (!battle) warmOutOfGameHangar()
        }, 600)
      }
    } catch (err) {
      battleLoader.hide()
      console.error(err)
      await uiManager?.open(targetPage, {scenario: returnScenario, map: returnMap}).catch(() => {})
    } finally {
      transitioningRealm = false
    }
  }

  function triggerFullClientCache(): void {
    if (fullCacheActive) return
    fullCacheActive = true
    fullCachePct = 0
    const targets = resolveFullClientTargets(curLang)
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
      hangarInitJob = import('./presentation/stage/hangar-host.mjs').then(mod => {
        const inst = new mod.OutOfGameHangarHost(arena, chunkLoader) as HangarHostLike
        hangarHost = inst
        return inst
      })
    }
    return hangarInitJob
  }

  async function inspectLocalFile(file: File) {
    const data = await readLocalMap(file, terrainIndex)
    const region = makeLocalRegion(data)
    pendingLayout = data
    pendingLocalName = file.name
    const summary = [
      (data.columns ?? 512) / 4 + ' × ' + (data.rows ?? 512) / 4,
      data.starts.length + ' 个出生点',
      data.minerals.length + ' 处矿点',
      data.vents.length + ' 处气井',
    ].join(' · ')
    const loaded = {name: file.name, summary, region}
    uiManager?.syncLocalMap(loaded)
    return loaded
  }

  async function ensureBattleRuntime(
    authoredKeys?: readonly AuthoredUnitKey[],
    races?: readonly Sc2Race[],
    sc2ModelKeys?: readonly string[],
  ): Promise<BattleRuntime> {
    if (battle) {
      await Promise.all([
        ...(authoredKeys?.length ? authoredKeys.map(k => battle!.stage.actors.ensureAuthored(k)) : []),
        races?.length ? battle.stage.actors.sc2.preloadBuildRigs(races) : Promise.resolve(),
        sc2ModelKeys?.length ? battle.stage.actors.sc2.preloadModels(sc2ModelKeys) : Promise.resolve(),
      ])
      await battle.stage.flushLocalHdSwaps?.()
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
        ])

        if (hangarHost) {
          hangarHost.dispose()
          hangarHost = undefined
          hangarInitJob = undefined
        }

        const stage = new Stage(arena, document.querySelector<HTMLCanvasElement>('#labels')!, chunkLoader)
        stage.setSkinMode(curSkin)
        await stage.load({authoredKeys, races, sc2ModelKeys})
        stage.configureEnvironment({
          scene: visual.get('scene') === 'terrain' || (!isWhiteboxMap(initialMap) && visual.get('scene') !== 'whitebox') ? 'terrain' : 'whitebox',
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
          if (fresh && frame.map === 'coastal') stage.camera.look(mapLayout('coastal').homes[0])
          if (fresh && hasRelief(frame.map)) stage.focusStorm('base')
          if (fresh && frame.map === initialMap && frame.map !== 'training' && visual.get('overview') === '1') stage.overview()
          // The worker acknowledges a cheat immediately but deploys a unit
          // on the next tick. Wait for the selected unit to exist first.
          if (awaitingMarauder) {
            const unit = frame.entities.find(e => e.team === 0 && e.kind === 'sc2_marauder')
            if (fresh || unit || frame.note) awaitingMarauder = false
            if (!fresh && unit) {
              stage.camera.look(unit)
              if (visual.get('marauder') === 'mirror') session.debugCheat('tech:upgrade:marauder_mirror_armor')
            }
          }
          if (fresh && previewDrop) {
            const kind = previewDrop
            previewDrop = undefined
            const anchor = frame.entities.find(e => e.team === 0 && (e.kind === 'firebat' || e.kind === 'sc2_firebat'))
              ?? frame.entities.find(e => e.team === 0 && (e.kind === 'sc2_marine' || e.kind === 'striker'))
              ?? (kind === 'sc2_reaper' || kind === 'sc2_marauder'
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
            if (event.type === 'blast' && session.scenario === 'sc2') {
              const dataActor = event.subject ? sc2DataActorForKind(event.subject.kind) : undefined
              if (dataActor) {
                if (event.cause === 'explosive') playAt('sc2:explode', event)
                continue
              }
              playAt('sc2:explode', event)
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
              prewarmSc2Kind: (kind, team) => { stage.actors.sc2?.prewarmKind?.(kind, team, session.skinMode) },
            })
          }
        }

        const match = new WorkerMatch(manual, accept, fail)
        const voices = new UnitVoices(voiceBank, sound.voice, (point: Pos) => {
          const {x, y, w, h} = stage.camera.bounds()
          return point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h
        }, chunkLoader)
        voices.setLanguage(curLang)

        session = new Session(match, stage.camera, sound, voices, curScenario)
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
          battleAudio.mute(session.muted)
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

        const playUi = (cue: string) => sound.play(cue)
        desk = new ConsoleInput(session, new ProductionOrders(session, match), playUi)
        desk.shelled = uiManager?.isOutOfGame ?? false
        input = new BattlefieldInput(arena, desk, stage.camera, (p: Pos) => stage.pick(p), document.getElementById('marquee')!)
        const hud = new Hud(
          hudHost,
          (id: string, shift?: boolean) => desk.use(id, Boolean(shift)),
          (p: Pos, right: boolean, append: boolean) => session.map(p, right, append),
          playUi,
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
              if (session.mapId === 'local' && pendingLayout) {
                await match.prepareLocal(pendingLayout, scenario, rosterMode, playerRace, nextAiRace, nextAiProfile)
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

        const state = () => desk.view(input.cursor)
        if (manual) {
          Object.assign(window, {trainingProbe: {
            view: () => session.ready ? state() : undefined,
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
    await Promise.all([
      ...(authoredKeys?.length ? authoredKeys.map(k => resolved.stage.actors.ensureAuthored(k)) : []),
      races?.length ? resolved.stage.actors.sc2.preloadBuildRigs(races) : Promise.resolve(),
      sc2ModelKeys?.length ? resolved.stage.actors.sc2.preloadModels(sc2ModelKeys) : Promise.resolve(),
    ])
    await resolved.stage.flushLocalHdSwaps?.()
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

    idleAbort?.abort()
    techStreamDirector.reset()
    battleLoader.hideStreamPill()

    curScenario = scenario
    curRoster = rosterMode
    curPlayerRace = playerRace
    curAiRace = aiRace
    curAiProfile = aiProfile

    if (manual) {
      const rt = await ensureBattleRuntime(['firebat', 'marine', 'scv', 'medic', 'reaper'])
      rt.session.reset(scenario, map, rosterMode, quickSandbox, playerRace, aiRace, aiProfile)
      return
    }

    await runtimeAssetLoader.initCache()
    const plan = resolveMatchAssetPlan({
      quickSandbox,
      map,
      scenario,
      rosterMode,
      skinMode: curSkin,
      voiceLang: curLang,
      playerRace,
      aiRace,
      aiProfile,
      previewDrop,
    })

    const isDefaultStream = curAssetLoadMode === 'stream'
    const activeGoalTargets = isDefaultStream ? plan.playableTargets : plan.optimalTargets
    const alreadyLocal = await runtimeAssetLoader.isGroupLocalOrCached(activeGoalTargets)

    const cacheSummary = runtimeAssetLoader.getCacheSummary()
    const playInit = runtimeAssetLoader.inspectGroup(plan.playableTargets)
    const optInit = runtimeAssetLoader.inspectGroup(plan.optimalTargets)
    const playableGoalBytes = Math.max(1, playInit.totalBytes)
    const totalGoalBytes = isDefaultStream ? playableGoalBytes : Math.max(playableGoalBytes, optInit.totalBytes)

    const matchTitle = mapName || (map === 'local' && pendingLocalName ? '本地 · ' + pendingLocalName : MAP_TITLES[map])
    const matchSubtitle = quickSandbox
      ? '快速训练模式 · 默认无电脑 AI（可在右上角 GM 面板随时指派对手）'
      : aiProfile === 'none'
      ? '单人战术演练 · 全科技树与战场环境完整预载'
      : '1v1 标准对战 · 参战阵营完整科技树、界面底板与高清材质读满后同步开战'

    const playerLabel = `指挥官 · ${RACE_NAMES[playerRace]}`
    const foeRace = aiProfile === 'none' ? undefined : (aiWasRandom ? 'random' as const : aiRace)
    const foeLabel = aiProfile === 'none'
      ? undefined
      : `电脑 AI · ${aiWasRandom ? '随机阵营' : RACE_NAMES[aiRace]}`

    let playableReady = playInit.doneFiles >= playInit.totalFiles
    let enteredEarly = isDefaultStream
    let manualEarlyClick = false
    let triggerEarly: (() => void) | undefined

    const inspectActiveGoal = () => runtimeAssetLoader.inspectGroup(
      isDefaultStream ? plan.playableTargets : plan.optimalTargets,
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

    const enteringFromOutOfGame = !battle
    const fallbackOutOfGamePage: UIPageId =
      uiManager?.activePageId && uiManager.isOutOfGame ? uiManager.activePageId : 'main-menu'

    loading.hidden = true
    battleLoader.show(
      makeView(
        inspectActiveGoal(),
        enteringFromOutOfGame ? '正在卸载局外场景显存与音频缓存…' : '正在装载战场核心、地形与开局基地…',
        3,
      ),
      !alreadyLocal && !isDefaultStream ? () => triggerEarly?.() : undefined,
    )

    transitioningRealm = true
    try {
      if (enteringFromOutOfGame) {
        // Paint the Battle Loading Screen before tearing down Out-of-Game DOM & WebGL contexts
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
        await unloadOutOfGameRealm()
      }

      // Stage 1 (3% -> 58%): Load participating-faction modules & opening rigs into memory
      const stage1Span = isDefaultStream ? 55 : 25
      await runtimeAssetLoader.preloadGroup(plan.playableTargets, {
        priority: 'blocking',
        concurrency: 6,
        onProgress: snap => {
          const ratio = snap.totalBytes > 0 ? snap.loadedBytes / snap.totalBytes : 0
          battleLoader.update(makeView(inspectActiveGoal(), '正在装载战场核心、地形与开局基地…', 3 + ratio * stage1Span))
        },
      })
      playableReady = true

      if (!isDefaultStream) {
        const remainCheck = runtimeAssetLoader.inspectGroup(plan.optimalTargets)
        if (remainCheck.doneFiles < remainCheck.totalFiles) {
          const fullAbort = new AbortController()
          const earlyPromise = new Promise<'early'>(resolve => {
            triggerEarly = () => {
              enteredEarly = true
              manualEarlyClick = true
              fullAbort.abort()
              resolve('early')
            }
          })
          battleLoader.update(makeView(remainCheck, '正在装载本局参战阵营完整科技树与配音…', 28))
          const fullPromise = runtimeAssetLoader.preloadGroup(plan.optimalTargets, {
            priority: 'blocking',
            concurrency: 6,
            signal: fullAbort.signal,
            onProgress: snap => {
              if (!fullAbort.signal.aborted) {
                const ratio = snap.totalBytes > 0 ? snap.loadedBytes / snap.totalBytes : 1
                battleLoader.update(makeView(snap, '正在装载本局参战阵营完整科技树与配音…', 28 + ratio * 30))
              }
            },
          }).then(() => 'full' as const)

          await Promise.race([fullPromise, earlyPromise])
        }
      }

      // Stage 2 (58% -> 78%): Assemble 3D Stage, parse unit rigs, and bake racial HUD 9-slice plates
      battleLoader.update(makeView(null, '正在组装三维战场舞台与参战兵种模型…', 62))
      const initialAuthored = enteredEarly ? plan.playableAuthoredKeys : plan.optimalAuthoredKeys
      const [rt] = await Promise.all([
        ensureBattleRuntime(initialAuthored, plan.races, plan.playableSc2ModelKeys),
        whenV19FoundryReady(),
      ])
      sound.prepareBattlePacks(activeGoalTargets)

      battleLoader.update(makeView(null, `正在烘焙${RACE_NAMES[playerRace]}战术控制台材质…`, 74))
      await rt.hud.prepareRace(playerRace)

      if (map === 'local' && pendingLayout) {
        const data = pendingLayout
        const region = makeLocalRegion(data)
        await rt.match.prepareLocal(data, scenario, rosterMode, playerRace, aiRace, aiProfile)
        installLocalRegion(region)
      }

      // Stage 3 (78% -> 92%): Decode & upload all pending HD unit/building textures to GPU
      battleLoader.update(makeView(null, '正在解码高清单位贴图并上传显存…', 80))
      await rt.stage.flushAllHdSwaps?.((done: number, total: number) => {
        const ratio = total > 0 ? done / total : 1
        battleLoader.update(makeView(null, '正在解码高清单位贴图并上传显存…', 80 + ratio * 12))
      })

      // Stage 4 (92% -> 100%): Wait for Sim Frame 0, mount Battle HUD, and render Frame #1 behind the curtain
      battleLoader.update(makeView(null, '正在同步模拟线程首帧与预热战场画面…', 94))
      rt.input.clear()
      if (map === 'ashes') rt.stage.configureEnvironment({scene: 'whitebox'})
      else if (map !== 'training') rt.stage.configureEnvironment({scene: 'terrain', creep: false})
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
      await waitFrame

      await uiManager?.open('battle')
      if (rt.session.ready) {
        const v0 = rt.state()
        rt.stage.draw(v0, rt.session.ping, performance.now(), false, undefined, undefined)
        rt.hud.render(v0)
      }
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))

      if (enteredEarly) {
        techStreamDirector.startMatchWaves(plan, {
          ensureAuthored: key => { void rt.stage.actors.ensureAuthored(key) },
          onProgress: manualEarlyClick
            ? (loaded, total, done) => battleLoader.updateStreamPill(loaded, total, done)
            : undefined,
        })
      }
      await battleLoader.finishAndHide('战场部署完毕')
    } catch (err) {
      battleLoader.hide()
      if (enteringFromOutOfGame && !battle) {
        await uiManager?.open(fallbackOutOfGamePage).catch(() => {})
      }
      throw err
    } finally {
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
      async launchMatch({map, scenario, rosterMode, playerRace, aiRace, skinMode, voiceLang, hotkeyPreset, mapName}) {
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
          'full',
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
      setSkinMode: (mode: SkinMode) => {
        curSkin = mode
        if (battle) {
          battle.stage.setSkinMode(mode)
          battle.session.setSkinMode(mode)
        }
      },
      setVoiceLang: (lang: VoiceLang) => {
        curLang = lang
        battle?.session.setVoiceLang(lang)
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
        return {
          cachedBytes: s.cachedBytes,
          totalBytes: s.totalRuntimeBytes,
          persistent: s.persistentSupported,
          fullCaching: fullCacheActive,
          fullCachePct,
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
        battleAudio.mute(curMuted)
      },
      isMuted: () => battle ? battle.session.muted : curMuted,
      playSound: (cue: UISoundCue) => sound.play(cueMap[cue]),
      renderBattleHud: view => battle?.hud.render(view),
      setBattleHudVisible: visible => { hudHost.hidden = !visible },
      drawLobbyHangar: args => {
        if (battle) {
          battle.stage.drawLobbyHangar(args)
        } else {
          void ensureHangarHost().then(host => host.draw(args)).catch(() => {})
        }
        if (args.playerRace !== curPlayerRace) {
          curPlayerRace = args.playerRace
          warmOutOfGameHangar()
        }
      },
      onPageChange: (pageId, isOutOfGame) => {
        if (battle) {
          battle.desk.shelled = isOutOfGame
          hudHost.hidden = isOutOfGame
          if (isOutOfGame) battle.input.clear()
          bgm.mute(battle.session.muted)
          battleAudio.mute(battle.session.muted)
          if (isOutOfGame) battleAudio.suspendBattlefield()
          battle.stage.setOutOfGame(isOutOfGame)
          battle.stage.resize()
        } else {
          hudHost.hidden = true
          bgm.mute(curMuted)
          hangarHost?.resize()
        }
        if (pageId === 'versus' && !battle) {
          warmOutOfGameHangar()
        }
      },
      syncMenuMusic: (weather, outOfGame, onMainMenu) => {
        bgm.mute(battle ? battle.session.muted : curMuted)
        bgm.sync(weather, outOfGame, onMainMenu)
      },
    },
  })

  if (openMenu) {
    // Open Main Menu immediately with zero boot loading bar
    await uiManager.open('main-menu')
    loading.hidden = true
    void runtimeAssetLoader.initCache()
    window.setTimeout(() => {
      if (!battle) warmOutOfGameHangar()
    }, 600)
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
    battleAudio.setHidden(document.hidden)
  }
  window.addEventListener('blur', silence)
  window.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('resize', () => {
    battle?.stage.resize()
    hangarHost?.resize()
    uiManager?.resize()
  })
  arena.addEventListener('webglcontextlost', () => fail('图形上下文已丢失，请重新打开页面。'))

  let last = performance.now(), id = 0
  function render(now: number) {
    const dt = Math.min(0.08, Math.max(0, (now - last) / 1000))
    last = now
    if (!battle) {
      uiManager?.tick(now, dt)
    } else if (battle.session.ready) {
      battle.input.update(dt)
      battle.session.advance(dt)
      if (battle.desk.shelled) {
        uiManager?.tick(now, dt)
        sound.updateFirebats([], false, {x: 0, y: 0, w: 1, h: 1})
        sound.syncRifleShooters([], false)
        battle.exhaust.update([], true, 0)
        battleAudio.suspendBattlefield()
      } else {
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
          const envState = envInst?.state?.snapshot?.() ?? battle.stage.failedEnvironment
          const rawWeather = envState?.weatherVisible === false ? 'clear' : envState?.weather
          const ambWeather: AmbienceWeatherId =
            rawWeather === 'rain' || rawWeather === 'snow' || rawWeather === 'wind' || rawWeather === 'sand'
              ? rawWeather
              : 'clear'
          battleAudio.update(now, {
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
              creepActive: Boolean(envInst?.creepActive),
            },
          })
        }
      }
      loading.hidden = true
    }
    id = requestAnimationFrame(render)
  }

  window.addEventListener('pagehide', event => {
    silence()
    if (event.persisted) return
    idleAbort?.abort()
    techStreamDirector.dispose()
    window.removeEventListener('blur', silence)
    window.removeEventListener('visibilitychange', onVisibility)
    bgm.dispose()
    battleAudio.dispose()
    sound.voice.dispose()
    cancelAnimationFrame(id)
    battleLoader.dispose()
    uiManager?.dispose()
    hangarHost?.dispose()
    battle?.input.dispose()
    battle?.match.dispose()
    battle?.hud.dispose()
    battle?.stage.dispose()
  })

  id = requestAnimationFrame(render)
}
boot().catch(error => { console.error(error); fail(String(error)) })
