import {ProductionOrders} from './application/production.ts'
import {ConsoleInput} from './presentation/console.ts'
import {Session} from './application/session.ts'
import {WorkerMatch} from './platform/match.ts'
import {MenuMusic, type MenuWeatherId} from './platform/bgm.ts'
import {Sound} from './platform/sound.ts'
import {UnitVoices} from './presentation/voice/index.ts'
import {voiceBank} from './presentation/voice/bank.ts'
import {createSound} from './platform/heat.mjs'
import {Stage} from './presentation/stage/index.mjs'
import {BattlefieldInput} from './presentation/input.ts'
import {Hud} from './presentation/hud/index.ts'
import {UIManager, type UIPageId, type UISoundCue} from './presentation/ui/index.ts'
import {chunkLoader} from './platform/chunk-loader.ts'
import {
  mapLayout, installLocalRegion, hasRelief,
  type Frame, type MapId, type Pos, type DamageKind, type DeathType, type RosterMode, type Scenario, type SkinMode, type VoiceLang, type Sc2Race,
} from './domain/shared.ts'
import {makeLocalRegion, type LocalData} from './domain/field-layout.ts'
import {sc2AttackActorForWeapon, sc2DataActorForKind} from './units/sc2-gamedata.generated.ts'
import {readLocalMap} from './platform/local-map.ts'
import {terrainIndex} from './presentation/map-logic.ts'

const loading = document.getElementById('loading')!
function fail(message: string) {
  loading.hidden = false
  loading.textContent = '训练场加载失败，请使用支持 WebGL 2 的桌面浏览器。' + message
}

async function boot() {
  document.title = '星际争霸：灰潮回响 · StarCraft: Ashen Echoes'
  const visual = new URLSearchParams(location.search)
  const manual = visual.get('test') === '1'
  const requestedScenario = visual.get('scenario')
  const initialScenario: Scenario = requestedScenario === 'classic' || requestedScenario === 'training' || requestedScenario === 'sc2'
    ? requestedScenario
    : (manual ? 'training' : 'sc2')
  const initialRoster: RosterMode = visual.get('roster') === 'sc2' ? 'sc2' : 'custom'
  const initialSkin: SkinMode = visual.get('skin') === 'sc2' ? 'sc2' : (initialRoster === 'sc2' ? 'sc2' : 'custom')
  const initialLang: VoiceLang = visual.get('lang') === 'en' ? 'en' : 'zh'
  const reqRace = visual.get('race')
  const initialRace: Sc2Race = reqRace === 'zerg' || reqRace === 'protoss' ? reqRace : 'terran'
  const reqAiRace = visual.get('ai')
  const initialAiRace: Sc2Race = reqAiRace === 'zerg' || reqAiRace === 'protoss' ? reqAiRace : 'terran'

  const arena = document.querySelector<HTMLCanvasElement>('#arena')!
  const stage = new Stage(arena, document.querySelector<HTMLCanvasElement>('#labels')!, chunkLoader)
  stage.setSkinMode(initialSkin)
  await stage.load()
  const requested = visual.get('map')
  const initialMap: MapId = requested === 'storm' || requested === 'coastal' ? requested : 'training'
  stage.configureEnvironment({
    scene: visual.get('scene') === 'terrain' || initialMap !== 'training' && visual.get('scene') !== 'whitebox' ? 'terrain' : 'whitebox',
    weather: ['clear', 'rain', 'snow', 'sand', 'wind'].includes(visual.get('weather') ?? '') ? visual.get('weather') : 'clear',
    creep: visual.get('creep') === '1',
    fogVisible: visual.get('fog') !== '0',
  })

  let uiManager: UIManager | undefined
  let lockTimer = 0
  const sound = new Sound(), exhaust = createSound()
  const bgm = new MenuMusic(chunkLoader, locked => {
    window.clearTimeout(lockTimer)
    if (locked) {
      uiManager?.patchState({bgmLocked: true})
    } else {
      // Short 50ms defer lets the gate's own click/keydown handler play the wake chime first
      lockTimer = window.setTimeout(() => uiManager?.patchState({bgmLocked: false}), 50)
    }
  })
  sound.bindSc2Sfx(chunkLoader)
  const unlock = () => { sound.unlock(); exhaust.unlock(); bgm.unlock() }
  for (const evt of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'keydown'] as const) {
    window.addEventListener(evt, unlock, true)
  }
  const match = new WorkerMatch(manual, accept, fail)
  const voices = new UnitVoices(voiceBank, sound.voice, point => {
    const {x, y, w, h} = stage.camera.bounds()
    return point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h
  }, chunkLoader)
  voices.setLanguage(initialLang)

  const session = new Session(match, stage.camera, sound, voices, initialScenario)
  session.rosterMode = initialRoster
  session.playerRace = initialRace
  session.aiRace = initialAiRace
  session.setSkinMode(initialSkin)
  session.setVoiceLang(initialLang)

  const playUi = (cue: string) => sound.play(cue)
  const desk = new ConsoleInput(session, new ProductionOrders(session, match), playUi)
  const input = new BattlefieldInput(arena, desk, stage.camera, p => stage.pick(p), document.getElementById('marquee')!)
  const hudHost = document.getElementById('hud')!
  const hud = new Hud(
    hudHost,
    (id, shift) => desk.use(id, shift),
    (p, right, append) => session.map(p, right, append),
    playUi,
  )

  let pendingLayout: LocalData | undefined
  let pendingLocalName = ''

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

  async function startMatch(
    map: MapId,
    scenario: Scenario,
    autoStart: boolean,
    mapName = '',
    rosterMode: RosterMode = session.rosterMode,
    playerRace: Sc2Race = session.playerRace,
    aiRace: Sc2Race = session.aiRace,
  ) {
    if (map === 'local') {
      if (!pendingLayout) throw Error('请先选择一张本地地图')
      const data = pendingLayout
      const region = makeLocalRegion(data)
      await match.prepareLocal(data, scenario, rosterMode, playerRace, aiRace)
      installLocalRegion(region)
    }
    input.clear()
    if (map !== 'training') stage.configureEnvironment({scene: 'terrain', creep: false})
    const label = mapName || (map === 'local' && pendingLocalName ? '本地 · ' + pendingLocalName : '')
    if (autoStart) desk.launch(scenario, map, label, rosterMode, playerRace, aiRace)
    else {
      session.mapName = label
      session.rosterMode = rosterMode
      session.playerRace = playerRace
      session.aiRace = aiRace
      desk.selectMap(map)
    }
  }

  stage.mountEnvironmentControls(
    document.body,
    async (map: MapId) => {
      await startMatch(map, session.scenario, false)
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
      }),
      onSkinMode: (mode: SkinMode) => {
        stage.setSkinMode(mode)
        session.setSkinMode(mode)
        uiManager?.syncPrefs(mode, session.voiceLang, session.scenario, session.rosterMode, session.playerRace, session.aiRace)
      },
      onVoiceLang: (lang: VoiceLang) => {
        session.setVoiceLang(lang)
        uiManager?.syncPrefs(session.skinMode, lang, session.scenario, session.rosterMode, session.playerRace, session.aiRace)
      },
      onApplyRoster: async (
        scenario: Scenario,
        rosterMode: RosterMode,
        playerRace: Sc2Race = session.playerRace,
        aiRace: Sc2Race = session.aiRace,
      ) => {
        if (session.mapId === 'local' && pendingLayout) {
          await match.prepareLocal(pendingLayout, scenario, rosterMode, playerRace, aiRace)
        }
        const nextSkin: SkinMode = scenario === 'sc2' && rosterMode === 'sc2' ? 'sc2' : 'custom'
        stage.setSkinMode(nextSkin)
        session.setSkinMode(nextSkin)
        uiManager?.syncPrefs(nextSkin, session.voiceLang, scenario, rosterMode, playerRace, aiRace)
        input.clear()
        desk.resetTab()
        session.playerRace = playerRace
        session.aiRace = aiRace
        session.applyRosterMode(rosterMode, scenario)
      },
    },
    (team: 0 | 1, kind?: 'firebat') => {
      desk.close()
      session.debugMarine(team, kind)
    },
  )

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
      else if (el.id === 'gm-roster-enter' || el.id === 'environment-map-enter') sound.play('uiNav')
      else sound.play('click')
    })
    gmRoot.addEventListener('change', e => {
      const el = e.target as HTMLElement
      if (el.matches('select, input[type="checkbox"]')) sound.play('click')
    })
  }

  const directKeys = ['map', 'scene', 'weather', 'creep', 'fog', 'maps', 'overview', 'direct', 'scenario', 'race']
  const openMenu = visual.get('menu') === '1' || (!manual && !directKeys.some(k => visual.has(k)))
  const initialPage: UIPageId = openMenu ? 'main-menu' : 'battle'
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
    initialScenario: session.scenario,
    initialRace,
    initialAiRace,
    initialSkin,
    initialLang,
    initialMenuWeather,
    services: {
      chunkLoader,
      async launchMatch({map, scenario, rosterMode, playerRace, aiRace, skinMode, voiceLang, mapName}) {
        stage.setSkinMode(skinMode)
        session.setSkinMode(skinMode)
        session.setVoiceLang(voiceLang)
        await startMatch(
          map,
          scenario,
          true,
          mapName,
          rosterMode,
          playerRace ?? session.playerRace,
          aiRace ?? session.aiRace,
        )
      },
      async quickStart() {
        await startMatch('training', 'sc2', true, '', session.rosterMode, session.playerRace, session.aiRace)
      },
      loadLocalMap: inspectLocalFile,
      setSkinMode: (mode: SkinMode) => {
        stage.setSkinMode(mode)
        session.setSkinMode(mode)
      },
      setVoiceLang: (lang: VoiceLang) => {
        session.setVoiceLang(lang)
      },
      toggleMute: () => {
        session.use('mute')
        bgm.mute(session.muted)
      },
      isMuted: () => session.muted,
      playSound: (cue: UISoundCue) => sound.play(cueMap[cue]),
      renderBattleHud: view => hud.render(view),
      setBattleHudVisible: visible => { hudHost.hidden = !visible },
      drawLobbyHangar: args => stage.drawLobbyHangar(args),
      onPageChange: (_pageId, isOutOfGame) => {
        desk.shelled = isOutOfGame
        hudHost.hidden = isOutOfGame
        if (isOutOfGame) input.clear()
        bgm.mute(session.muted)
        stage.setOutOfGame(isOutOfGame)
        stage.resize()
      },
      syncMenuMusic: (weather, outOfGame, onMainMenu) => {
        bgm.mute(session.muted)
        bgm.sync(weather, outOfGame, onMainMenu)
      },
    },
  })
  await uiManager.open(initialPage)

  desk.navigate = target => {
    const pageId: UIPageId = target === 'versus' ? 'versus' : 'main-menu'
    void uiManager?.open(pageId, {scenario: session.scenario, map: session.mapId})
  }
  if (!openMenu && visual.get('maps') === '1') stage.controls.openMaps()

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

  function accept(frame: Frame) {
    const fresh = desk.accept(frame)
    if (fresh) { input.clear(); stage.camera.reset() }
    session.accept(frame)
    stage.accept(frame, performance.now(), session.running ? playAt : undefined)
    if (fresh && frame.map === 'coastal') stage.camera.look(mapLayout('coastal').homes[0])
    if (fresh && hasRelief(frame.map)) stage.focusStorm('base')
    if (fresh && frame.map === initialMap && frame.map !== 'training' && visual.get('overview') === '1') stage.overview()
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
      if (event.type === 'blast' && session.scenario === 'sc2') {
        const dataActor = event.subject ? sc2DataActorForKind(event.subject.kind) : undefined
        if (dataActor) {
          if (event.cause === 'explosive') playAt('sc2:explode', event)
          continue
        }
        playAt('sc2:explode', event)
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
  }

  const silence = () => voices?.silence()
  const onVisibility = () => { silence(); bgm.setHidden(document.hidden) }
  window.addEventListener('blur', silence)
  window.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('resize', () => { stage.resize(); uiManager?.resize() })
  arena.addEventListener('webglcontextlost', () => fail('图形上下文已丢失，请重新打开页面。'))

  let last = performance.now(), id = 0
  const state = () => desk.view(input.cursor)
  function render(now: number) {
    const dt = Math.min(0.08, Math.max(0, (now - last) / 1000))
    last = now
    if (session.ready) {
      input.update(dt)
      session.advance(dt)
      if (desk.shelled) {
        uiManager?.tick(now, dt)
        sound.updateFirebats([], false, {x: 0, y: 0, w: 1, h: 1})
        sound.syncRifleShooters([], false)
        exhaust.update([], true, 0)
      } else {
        const v = state()
        stage.draw(v, session.ping, now, !manual && session.running, session.running ? playAt : undefined)
        uiManager?.tick(now, dt, v)
        const liveAudio = session.running && !session.muted
        if (!liveAudio) sound.syncRifleShooters([], false)
        const firebats = v.frame.entities.flatMap(e => e.firebat && e.hp > 0
          ? [{id: e.id, x: e.x, y: e.y, mode: e.firebat.mode, heat: e.firebat.heat}]
          : [])
        sound.updateFirebats(firebats, liveAudio, v.view)
        exhaust.update(firebats, !liveAudio, stage.ventTail)
      }
      loading.hidden = true
    }
    id = requestAnimationFrame(render)
  }

  if (manual) Object.assign(window, {trainingProbe: {
    view: () => session.ready ? state() : undefined,
    project: (x: number, y: number, h = 0) => stage.camera.project(x, y, h),
    environment: () => stage.environmentSnapshot(),
    step: (ticks: number) => match.step(ticks),
  }})

  window.addEventListener('pagehide', event => {
    silence()
    if (event.persisted) return
    window.removeEventListener('blur', silence)
    window.removeEventListener('visibilitychange', onVisibility)
    bgm.dispose()
    sound.voice.dispose()
    cancelAnimationFrame(id)
    uiManager?.dispose()
    input.dispose()
    match.dispose()
    stage.dispose()
  })

  if (initialMap !== 'training') desk.selectMap(initialMap)
  else session.reset(initialScenario, 'training', initialRoster, false, initialRace, initialAiRace)
  id = requestAnimationFrame(render)
}
boot().catch(error => { console.error(error); fail(String(error)) })
