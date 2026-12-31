import test from 'node:test'
import assert from 'node:assert/strict'
import {Sim} from '../src/domain/sim.ts'
import {installLocalRegion} from '../src/domain/shared.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {Wc3UgcDriver} from '../src/domain/wc3-ugc/driver.ts'
import {fourccToInt, intToFourcc, makeJassHandle} from '../src/domain/wc3-ugc/jass-ast.ts'
import {readPackedScenarioMap} from '../src/platform/local-map.ts'
import {getBuiltinScriptedUgcMaps} from '../src/presentation/maps/map-library.ts'
import ugcPack from '../src/presentation/maps/packs/pack-wc3-ugc.ts'
import {decodeWc3Image} from '../src/presentation/wc3-ugc/blp.ts'
import {wc3UgcAssets} from '../src/presentation/wc3-ugc/asset-pool.ts'

test('WC3 UGC Mechanisms: Arrow keys, State/Life/Mana/TimeOfDay thresholds, Timed Construct/Upgrade/Cancel & Transport Cargo', async () => {
  const entry = getBuiltinScriptedUgcMaps().find(m => m.id === 'wc3_ugc_blizzard_td')
  assert.ok(entry)
  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(ugcPack[entry.blobKey], 'base64')), new Uint8Array(0))
  installLocalRegion(makeLocalRegion(layout))

  const scriptJ = `
globals
  integer g_leftDown = 0
  integer g_leftUp = 0
  integer g_goldHit = 0
  integer g_lowHpHit = 0
  integer g_lowManaHit = 0
  integer g_duskHit = 0
  integer g_buildStart = 0
  integer g_buildCancel = 0
  integer g_buildFinish = 0
  integer g_upgCancel = 0
  integer g_upgFinish = 0
  integer g_loadEvents = 0
  unit g_hero = null
  unit g_zeppelin = null
  unit g_lastCancelled = null
  unit g_lastTransport = null
  unit g_lastLoaded = null
endglobals

function OnLeftDown takes nothing returns nothing
  set g_leftDown = g_leftDown + 1
endfunction

function OnLeftUp takes nothing returns nothing
  set g_leftUp = g_leftUp + 1
endfunction

function OnGoldThreshold takes nothing returns nothing
  set g_goldHit = g_goldHit + 1
endfunction

function OnLowLife takes nothing returns nothing
  set g_lowHpHit = g_lowHpHit + 1
endfunction

function OnLowMana takes nothing returns nothing
  set g_lowManaHit = g_lowManaHit + 1
endfunction

function OnDusk takes nothing returns nothing
  set g_duskHit = g_duskHit + 1
endfunction

function OnBuildStart takes nothing returns nothing
  set g_buildStart = g_buildStart + 1
endfunction

function OnBuildCancel takes nothing returns nothing
  set g_buildCancel = g_buildCancel + 1
  set g_lastCancelled = GetCancelledStructure()
endfunction

function OnBuildFinish takes nothing returns nothing
  set g_buildFinish = g_buildFinish + 1
endfunction

function OnUpgCancel takes nothing returns nothing
  set g_upgCancel = g_upgCancel + 1
endfunction

function OnUpgFinish takes nothing returns nothing
  set g_upgFinish = g_upgFinish + 1
endfunction

function OnUnitLoaded takes nothing returns nothing
  set g_loadEvents = g_loadEvents + 1
  set g_lastTransport = GetTransportUnit()
  set g_lastLoaded = GetLoadedUnit()
endfunction

function config takes nothing returns nothing
endfunction

function main takes nothing returns nothing
  local trigger t1 = CreateTrigger()
  local trigger t2 = CreateTrigger()
  local trigger tGold = CreateTrigger()
  local trigger tLife = CreateTrigger()
  local trigger tMana = CreateTrigger()
  local trigger tDusk = CreateTrigger()
  local trigger tBS = CreateTrigger()
  local trigger tBC = CreateTrigger()
  local trigger tBF = CreateTrigger()
  local trigger tUC = CreateTrigger()
  local trigger tUF = CreateTrigger()
  local trigger tLoad = CreateTrigger()

  set g_hero = CreateUnit(Player(0), 'Hpal', 0.0, 0.0, 270.0)
  set g_zeppelin = CreateUnit(Player(0), 'nzep', 64.0, 0.0, 270.0)

  call TriggerRegisterPlayerKeyEventBJ(t1, Player(0), bj_KEYEVENTTYPE_DEPRESS, bj_KEYEVENTKEY_LEFT)
  call TriggerAddAction(t1, function OnLeftDown)
  call TriggerRegisterPlayerKeyEventBJ(t2, Player(0), bj_KEYEVENTTYPE_RELEASE, bj_KEYEVENTKEY_LEFT)
  call TriggerAddAction(t2, function OnLeftUp)

  call SetPlayerState(Player(0), PLAYER_STATE_RESOURCE_GOLD, 100)
  call TriggerRegisterPlayerStateEvent(tGold, Player(0), PLAYER_STATE_RESOURCE_GOLD, GREATER_THAN_OR_EQUAL, 500.0)
  call TriggerAddAction(tGold, function OnGoldThreshold)

  call TriggerRegisterUnitLifeEvent(tLife, g_hero, LESS_THAN, 250.0)
  call TriggerAddAction(tLife, function OnLowLife)
  call TriggerRegisterUnitManaEvent(tMana, g_hero, LESS_THAN_OR_EQUAL, 50.0)
  call TriggerAddAction(tMana, function OnLowMana)

  call SetTimeOfDay(17.5)
  call SetTimeOfDayScale(20.0)
  call UseTimeOfDayBJ(true)
  call TriggerRegisterGameStateEventTimeOfDay(tDusk, GREATER_THAN_OR_EQUAL, 18.0)
  call TriggerAddAction(tDusk, function OnDusk)

  call TriggerRegisterAnyUnitEventBJ(tBS, EVENT_PLAYER_UNIT_CONSTRUCT_START)
  call TriggerAddAction(tBS, function OnBuildStart)
  call TriggerRegisterAnyUnitEventBJ(tBC, EVENT_PLAYER_UNIT_CONSTRUCT_CANCEL)
  call TriggerAddAction(tBC, function OnBuildCancel)
  call TriggerRegisterAnyUnitEventBJ(tBF, EVENT_PLAYER_UNIT_CONSTRUCT_FINISH)
  call TriggerAddAction(tBF, function OnBuildFinish)
  call TriggerRegisterAnyUnitEventBJ(tUC, EVENT_PLAYER_UNIT_UPGRADE_CANCEL)
  call TriggerAddAction(tUC, function OnUpgCancel)
  call TriggerRegisterAnyUnitEventBJ(tUF, EVENT_PLAYER_UNIT_UPGRADE_FINISH)
  call TriggerAddAction(tUF, function OnUpgFinish)
  call TriggerRegisterAnyUnitEventBJ(tLoad, EVENT_PLAYER_UNIT_LOADED)
  call TriggerAddAction(tLoad, function OnUnitLoaded)
endfunction
`

  const baseUgc = layout.crosscraft.ugc
  const customUgc = {
    ...baseUgc,
    scriptJ,
    preplacedUnits: [],
    preplacedDestructables: [],
    units: {
      ...baseUgc.units,
      hBld: {
        rawcode: 'hBld',
        baseRawcode: 'hpea',
        name: '工兵',
        buildUnits: ['hTw1'],
        attacksEnabled: 0,
      },
      hTw1: {
        rawcode: 'hTw1',
        baseRawcode: 'hwtw',
        name: '木箭塔',
        isBuilding: true,
        goldCost: 100,
        buildTime: 10,
        upgradeUnits: ['hTw2'],
      },
      hTw2: {
        rawcode: 'hTw2',
        baseRawcode: 'hgtw',
        name: '重型箭塔',
        isBuilding: true,
        goldCost: 80,
        buildTime: 12,
      },
    },
  }

  const driver = new Wc3UgcDriver(customUgc, 0x123456)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', 0x123456)
  const vm = driver['vm']
  const st = driver['state']

  // 1. Arrow-key depress & release triggers
  sim.callMercenary('ugc:key:261')
  sim.callMercenary('ugc:key:262')
  sim.step()
  assert.equal(vm.getGlobal('g_leftDown'), 1, 'ArrowLeft keydown must fire bj_KEYEVENTKEY_LEFT DEPRESS')
  assert.equal(vm.getGlobal('g_leftUp'), 1, 'ArrowLeft keyup must fire bj_KEYEVENTKEY_LEFT RELEASE')

  // 2. Player gold threshold, Unit life/mana rising-edge thresholds & Day/Night TimeOfDay clock
  sim.world.money[0] = 520
  const heroH = vm.getGlobal('g_hero')
  const hero = st.findActor(heroH.id)
  assert.ok(hero)
  hero.hp = 180
  hero.energy = 30
  for (let i = 0; i < 16; i++) sim.step()
  assert.equal(vm.getGlobal('g_goldHit'), 1, 'TriggerRegisterPlayerStateEvent must fire once on crossing 500 gold')
  assert.equal(vm.getGlobal('g_lowHpHit'), 1, 'TriggerRegisterUnitLifeEvent must fire once on dropping below 250 HP')
  assert.equal(vm.getGlobal('g_lowManaHit'), 1, 'TriggerRegisterUnitManaEvent must fire once on dropping <= 50 Mana')
  assert.equal(vm.getGlobal('g_duskHit'), 1, '24-hour clock must advance past 18.0 and fire TriggerRegisterGameStateEventTimeOfDay')
  assert.ok(vm.natives.get('GetFloatGameState')([2], vm) >= 18.0, 'GetFloatGameState(GAME_STATE_TIME_OF_DAY) must reflect clock')

  // 3. Timed construction progress, ugc:cancel refund + CONSTRUCT_CANCEL, and UnitSetConstructionProgress + Timed Upgrade
  const builder = st.spawnUnit(0, 'hBld', 0, -256, 270)
  const goldBeforeBuild = sim.world.money[0]
  sim.command({action: 'ability', ids: [builder.id], ability: 'ugc:build:hTw1', x: builder.x + 48, y: builder.y}, 0)
  sim.step()
  const tower1 = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'hTw1')
  assert.ok(tower1, 'Timed construction must spawn building site immediately')
  assert.ok(tower1.build < 1, 'In-progress building must have build < 1')
  assert.equal(vm.getGlobal('g_buildStart'), 1, 'CONSTRUCT_START must fire immediately')
  assert.equal(vm.getGlobal('g_buildFinish'), 0, 'CONSTRUCT_FINISH must NOT fire before completion')

  // Cancel construction -> refunds 75% gold (75) and fires CONSTRUCT_CANCEL with GetCancelledStructure()
  sim.command({action: 'ability', ids: [tower1.id], ability: 'ugc:cancel'}, 0)
  sim.step()
  assert.equal(vm.getGlobal('g_buildCancel'), 1, 'ugc:cancel must fire EVENT_PLAYER_UNIT_CONSTRUCT_CANCEL')
  assert.equal(vm.getGlobal('g_lastCancelled')?.id, tower1.id, 'GetCancelledStructure() must return the cancelled tower')
  assert.equal(sim.world.money[0], goldBeforeBuild - 25, 'Cancelling 100-gold construction must refund 75 gold')

  // Construct second tower and fast-finish via UnitSetConstructionProgress(tower, 100)
  sim.command({action: 'ability', ids: [builder.id], ability: 'ugc:build:hTw1', x: builder.x - 48, y: builder.y}, 0)
  sim.step()
  const tower2 = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'hTw1')
  assert.ok(tower2 && tower2.build < 1)
  vm.natives.get('UnitSetConstructionProgress')([st.handle('unit', tower2.id), 100], vm)
  sim.step()
  assert.equal(tower2.build, 1, 'UnitSetConstructionProgress(..., 100) must finish construction')
  assert.equal(vm.getGlobal('g_buildFinish'), 1, 'CONSTRUCT_FINISH must fire upon reaching 100%')

  // Start timed upgrade (buildTime = 12 >= 6) -> cancel for 100% refund -> start again -> complete via UnitSetUpgradeProgress
  const goldBeforeUpg = sim.world.money[0]
  sim.command({action: 'ability', ids: [tower2.id], ability: 'ugc:upgrade:hTw2'}, 0)
  for (let i = 0; i < 4; i++) sim.step()
  const towerFrame = sim.frame().entities.find(e => e.id === tower2.id)
  assert.ok((towerFrame?.progress ?? 0) > 0 && towerFrame?.factionJob?.includes('重型箭塔'), 'HUD frame must expose upgrade progress & job label')
  sim.command({action: 'ability', ids: [tower2.id], ability: 'ugc:cancel'}, 0)
  sim.step()
  assert.equal(vm.getGlobal('g_upgCancel'), 1, 'Cancelling timed upgrade must fire UPGRADE_CANCEL')
  assert.equal(sim.world.money[0], goldBeforeUpg, 'Cancelling timed upgrade must refund 100% gold')

  sim.command({action: 'ability', ids: [tower2.id], ability: 'ugc:upgrade:hTw2'}, 0)
  sim.step()
  vm.natives.get('UnitSetUpgradeProgress')([st.handle('unit', tower2.id), 100], vm)
  sim.step()
  assert.equal(vm.getGlobal('g_upgFinish'), 1, 'UnitSetUpgradeProgress(..., 100) must complete upgrade and fire UPGRADE_FINISH')
  assert.ok(
    sim.world.actorsForTeam(0).some(a => a.hp > 0 && a.ugcRawcode === 'hTw2'),
    'Completed upgrade must replace tower with hTw2',
  )

  // 4. Transport cargo load / move sync / unload
  const zepH = vm.getGlobal('g_zeppelin')
  const zep = st.findActor(zepH.id)
  assert.ok(zep)
  sim.command({action: 'ability', ids: [zep.id], ability: 'ugc:load', target: hero.id}, 0)
  for (let i = 0; i < 12; i++) sim.step()
  assert.equal(vm.getGlobal('g_loadEvents'), 1, 'Loading hero into Zeppelin must fire EVENT_PLAYER_UNIT_LOADED')
  assert.equal(vm.getGlobal('g_lastTransport')?.id, zep.id, 'GetTransportUnit() must return the Zeppelin')
  assert.equal(vm.getGlobal('g_lastLoaded')?.id, hero.id, 'GetLoadedUnit() must return the loaded passenger')
  assert.equal(vm.natives.get('IsUnitLoaded')([heroH], vm), true)
  assert.equal(vm.natives.get('IsUnitInTransport')([heroH, zepH], vm), true)
  assert.equal(hero.hidden, true, 'Loaded passenger must be hidden inside transport')

  zep.x += 180
  zep.y -= 120
  sim.step()
  assert.equal(hero.x, zep.x, 'Loaded passenger must travel with transport')
  sim.command({action: 'ability', ids: [zep.id], ability: 'ugc:unload', x: zep.x + 24, y: zep.y}, 0)
  sim.step()
  assert.equal(vm.natives.get('IsUnitLoaded')([heroH], vm), false, 'ugc:unload must unload passenger')
  assert.equal(hero.hidden, false, 'Unloaded passenger must reappear on battlefield')
})

test('WC3 UGC Art Pipeline: BLP1 Type 0 4-channel BGRA DCT decoder & MDX skeletal animations + team-color ORM', async () => {
  const zsEntry = getBuiltinScriptedUgcMaps().find(m => m.id === 'wc3_ugc_zhensan_39d')
  assert.ok(zsEntry)
  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(ugcPack[zsEntry.blobKey], 'base64')), new Uint8Array(0))
  const assets = layout.crosscraft.ugc.assets
  assert.ok(assets, '真·三国无双 V3.9d must carry embedded BLP & MDX assets')

  // 1. BLP1 Type 0 (4-channel raw BGRA JPEG) portrait decoding — must NOT invert into blue-white CMYK!
  const btn001Key = Object.keys(assets).find(k => k.toUpperCase().endsWith('BTN001.BLP'))
  assert.ok(btn001Key, 'BTN001.blp (赵云 portrait) must exist in embedded assets')
  const img = decodeWc3Image(assets[btn001Key], 'blp')
  assert.ok(img && img.width === 64 && img.height === 64)
  const mid = (32 * 64 + 32) * 4
  assert.deepEqual(
    [img.rgba[mid], img.rgba[mid + 1], img.rgba[mid + 2], img.rgba[mid + 3]],
    [53, 43, 17, 255],
    'BLP1 Type 0 DCT decoder must produce bit-exact BGRA -> RGBA pixels without browser CMYK inversion',
  )

  // 2. Runtime MDX skeletal rig + animation clips (曹操 Sou_Sou.mdx & 防卫塔 Tower2.mdx)
  wc3UgcAssets.install(assets)
  const caoCaoRig = wc3UgcAssets.resolveMdxRig('war3mapImported\\Sou_Sou.mdl')
  assert.ok(caoCaoRig, 'Sou_Sou.mdl (曹操) must resolve from wc3UgcAssets')
  assert.ok(caoCaoRig.animations.length >= 8, 'Sou_Sou.mdx must export skeletal Stand/Walk/Attack/Spell/Death clips')
  let skinnedCount = 0
  let teamOrmCount = 0
  caoCaoRig.scene.traverse(node => {
    if (node.isSkinnedMesh) skinnedCount++
    if (node.isMesh && node.material?.metalnessMap) teamOrmCount++
  })
  assert.ok(skinnedCount > 0, 'Sou_Sou.mdx geosets must bind THREE.SkinnedMesh + Skeleton')
  assert.ok(teamOrmCount > 0, 'ReplaceableId=1 geosets must bind dynamic team-color ORM metalnessMap')

  const towerRig = wc3UgcAssets.resolveMdxRig('Tower2.mdl')
  assert.ok(towerRig && towerRig.animations.length >= 2, 'Tower2.mdl (真三防卫塔) must resolve with animations')
  wc3UgcAssets.clear()
})

test('WC3 UGC Audio & High-Frequency Core Abilities: Embedded MP3/WAV cues, In-place Morph (AEme/Arav), Avatar Magic Immunity (AHav) & Mana Shield (ANms)', async () => {
  // 1. Embedded MP3/WAV extraction from 守卫剑阁 2.5 + Blob URL cache + JASS Sound/Music -> CampaignFrame
  const jgEntry = getBuiltinScriptedUgcMaps().find(m => m.id === 'wc3_ugc_jiange_25')
  const zsEntry = getBuiltinScriptedUgcMaps().find(m => m.id === 'wc3_ugc_zhensan_39d')
  assert.ok(jgEntry && zsEntry)

  const jgLayout = await readPackedScenarioMap(new Uint8Array(Buffer.from(ugcPack[jgEntry.blobKey], 'base64')), new Uint8Array(0))
  const jgUgc = jgLayout.crosscraft.ugc
  assert.ok(jgUgc.assets, '守卫剑阁 2.5 must extract embedded assets')
  wc3UgcAssets.install(jgUgc.assets)
  assert.equal(wc3UgcAssets.hasAudio('war3mapImported\\S_up.mp3'), true, 'Embedded S_up.mp3 must be extracted from MPQ')
  assert.equal(wc3UgcAssets.hasAudio('MetalHeavySliceMetal3.wav'), true, 'Embedded MetalHeavySliceMetal3.wav must resolve by basename')
  const mp3BlobUrl = wc3UgcAssets.resolveAudioUrl('war3mapImported\\S_up.mp3')
  assert.ok(mp3BlobUrl?.startsWith('blob:'), 'resolveAudioUrl must create cached blob: URL for embedded MP3')
  wc3UgcAssets.clear()

  // 2. Real 真·三国无双 V3.9d W3A abilities (黄月瑛-凤穿 A039 AEme, 张飞-万夫莫敌 A006 AHav) + 守卫剑阁 血魔盾 ANms + Arav Crow Form
  const zsLayout = await readPackedScenarioMap(new Uint8Array(Buffer.from(ugcPack[zsEntry.blobKey], 'base64')), new Uint8Array(0))
  installLocalRegion(makeLocalRegion(zsLayout))
  const zsUgc = zsLayout.crosscraft.ugc
  assert.equal(zsUgc.abilities.A039?.levelData?.[1]?.morphUnit, 'E009', 'A039 (黄月瑛-凤穿) must parse Emeu@1 = E009')
  assert.equal(zsUgc.abilities.A006?.levelData?.[1]?.dataB, 350, 'A006 (张飞-万夫莫敌) must parse Hav2@1 = 350 HP')
  assert.equal(zsUgc.abilities.A006?.levelData?.[1]?.dataC, 10, 'A006 (张飞-万夫莫敌) must parse Hav3@1 = 10 ATK')
  assert.ok(jgUgc.abilities.ANms?.unTip?.includes('取消血魔盾'), '守卫剑阁 ANms must parse aut1 unTip = 取消血魔盾')

  const driver = new Wc3UgcDriver({
    ...zsUgc,
    scriptJ: 'function main takes nothing returns nothing\nendfunction\n',
    abilities: {
      ...zsUgc.abilities,
      ANms: jgUgc.abilities.ANms,
    },
  }, 0x778899)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', 0x778899)
  const vm = driver['vm']
  const st = driver['state']

  // Verify JASS Sound & Music natives emit onto CampaignFrame
  const sndH = vm.natives.get('CreateSound')(['war3mapImported\\S_up.mp3', false, false, false, 10, 10, ''], vm)
  vm.natives.get('SetSoundVolumeBJ')([sndH, 80], vm)
  vm.natives.get('SetSoundPitch')([sndH, 1.25], vm)
  vm.natives.get('StartSound')([sndH], vm)
  vm.natives.get('PlayMusic')(['war3mapImported\\S_up.mp3'], vm)
  let camp = sim.frame().campaign
  assert.equal(camp?.soundtrack, 'war3mapImported\\S_up.mp3')
  assert.ok(camp?.sfx?.some(s => s.key === 'war3mapImported\\S_up.mp3' && Math.abs((s.volume ?? 0) - 0.8) < 0.01 && s.pitch === 1.25))
  vm.natives.get('StopMusic')([false], vm)
  assert.equal(sim.frame().campaign?.soundtrack, '__stop__')

  // Verify 黄月瑛-凤穿 (A039, AEme) timed in-place morph preserves actor.id and reverts after duration
  const yueYing = st.spawnUnit(st.humanWcPlayer, 'H00G', 0, 0, 270)
  const yyIdBefore = yueYing.id
  const yyRawBefore = yueYing.ugcRawcode
  const yyExt = st.unitExtras.get(yueYing.id)
  st.setHeroLevel(yueYing, 6)
  yyExt.abilities.set('A039', 1)
  yueYing.energy = yueYing.maxEnergy = 1000
  sim.command({action: 'ability', ids: [yueYing.id], ability: 'ugc:cast:A039'}, 0)
  sim.step()
  assert.equal(yueYing.id, yyIdBefore, 'AEme morph must mutate Actor in-place and preserve JASS unit handle ID')
  assert.equal(yueYing.ugcRawcode, 'E009', 'A039 Level 1 must morph 黄月瑛 into E009')
  // Fast-expire timed morph
  yyExt.activeMorph = {...yyExt.activeMorph, untilTick: sim.world.tick + 1}
  for (let i = 0; i < 12; i++) sim.step()
  assert.equal(yueYing.ugcRawcode, yyRawBefore, 'Expired AEme morph must revert unit back to original rawcode')

  // Verify Crow Form (Arav) permanent toggle morph switches ground <-> air and exposes 0-cost cancel button
  yyExt.abilities.set('Arav', 1)
  assert.equal(yueYing.flying, false)
  sim.command({action: 'ability', ids: [yueYing.id], ability: 'ugc:cast:Arav'}, 0)
  sim.step()
  assert.equal(yueYing.flying, true, 'Arav Crow Form must lift hero into flying state')
  assert.equal(yueYing.ugcRawcode, 'edtm')
  const crowAct = st.describeHeroView(yueYing, 0)?.actions.find(a => a.id === 'ugc:cast:Arav')
  assert.equal(crowAct?.cost, 0, 'Active toggle morph must expose 0-mana revert button')
  sim.command({action: 'ability', ids: [yueYing.id], ability: 'ugc:cast:Arav'}, 0)
  sim.step()
  assert.equal(yueYing.flying, false, 'Second Arav cast must land and restore ground state')
  assert.equal(yueYing.ugcRawcode, yyRawBefore)

  // Verify 张飞-万夫莫敌 (A006, AHav) authentic W3A stats (+350 HP) + Magic Immunity
  const zhangFei = st.spawnUnit(st.humanWcPlayer, 'H003', 120, 0, 270)
  const zfExt = st.unitExtras.get(zhangFei.id)
  st.setHeroLevel(zhangFei, 6)
  zfExt.abilities.set('A006', 1)
  zhangFei.energy = zhangFei.maxEnergy = 1000
  const hpBeforeAvatar = zhangFei.maxHp
  const zfH = st.handle('unit', zhangFei.id)
  assert.equal(vm.natives.get('IsUnitType')([zfH, 26], vm), false)
  sim.command({action: 'ability', ids: [zhangFei.id], ability: 'ugc:cast:A006'}, 0)
  sim.step()
  assert.equal(zhangFei.maxHp, hpBeforeAvatar + 350, 'A006 Level 1 must grant exact W3A Hav2 = +350 maxHp')
  assert.equal(vm.natives.get('IsUnitType')([zfH, 26], vm), true, 'Avatar must grant UNIT_TYPE_MAGIC_IMMUNE (26)')

  const enemy = st.spawnUnit(12, 'hfoo', 200, 0, 180)
  const enemyH = st.handle('unit', enemy.id)
  const hpAtAvatar = zhangFei.hp
  // Magic/Spell UnitDamageTarget (ATTACK_TYPE_NORMAL = 0, DAMAGE_TYPE_MAGIC = 14) must be blocked by Avatar magic immunity
  vm.natives.get('UnitDamageTarget')([enemyH, zfH, 300, false, false, 0, 14, 0], vm)
  assert.equal(zhangFei.hp, hpAtAvatar, 'Avatar magic immunity must block spell UnitDamageTarget')
  // Universal damage (DAMAGE_TYPE_UNIVERSAL = 26) bypasses magic immunity
  vm.natives.get('UnitDamageTarget')([enemyH, zfH, 100, false, false, 0, 26, 0], vm)
  assert.ok(zhangFei.hp < hpAtAvatar, 'Universal damage (26) must bypass magic immunity')

  // Verify 守卫剑阁 血魔盾 (ANms Level 2: Nms1 = 3.5 damage per mana, Nms2 = 1.0 = 100% absorption)
  const mage = st.spawnUnit(st.humanWcPlayer, 'H008', -120, 0, 270)
  const mageExt = st.unitExtras.get(mage.id)
  mageExt.abilities.set('ANms', 2)
  mage.hp = mage.maxHp = 1000
  mage.energy = mage.maxEnergy = 500
  sim.command({action: 'ability', ids: [mage.id], ability: 'ugc:cast:ANms'}, 0)
  sim.step()
  const shieldBtn = st.describeHeroView(mage, 0)?.actions.find(a => a.id === 'ugc:cast:ANms')
  assert.ok(shieldBtn?.name.includes('取消血魔盾'), 'Active ANms must display W3A aut1 unTip 取消血魔盾')

  const manaBeforeHit = mage.energy
  // Physical attack damage via accumulateDamage + onActorDamaged (350 dmg @ 3.5 dmg/mana = 100 mana, 0 HP lost)
  mage.accumulateDamage(350, 'impact')
  driver.onActorDamaged(mage, 350, enemy)
  assert.equal(mage.damage, 0, '100% Mana Shield must absorb all 350 incoming physical damage')
  assert.ok(Math.abs((manaBeforeHit - mage.energy) - 100) < 0.5, `350 dmg at 3.5 dmg/mana must drain 100 mana, drained ${manaBeforeHit - mage.energy}`)

  // Scripted spell damage via UnitDamageTarget also absorbed by Mana Shield
  const mageH = st.handle('unit', mage.id)
  const manaBeforeSpell = mage.energy
  vm.natives.get('UnitDamageTarget')([enemyH, mageH, 175, false, false, 0, 26, 0], vm)
  assert.equal(mage.hp, 1000, 'Mana Shield must also absorb UnitDamageTarget damage without HP loss')
  assert.ok(Math.abs(manaBeforeSpell - mage.energy) >= 35, 'UnitDamageTarget absorption must drain proportional mana')

  // Toggle Mana Shield OFF for free
  sim.command({action: 'ability', ids: [mage.id], ability: 'ugc:cast:ANms'}, 0)
  sim.step()
  assert.equal(mageExt.manaShield, undefined, 'Second ANms cast must toggle Mana Shield OFF')
})

test('WC3 Deep Engine Mechanisms (4 Blocks): W3E Dynamic Terrain/Pathing/Elevators, 3rd-Person Locked Camera & CineFilter, Corpses/Possession/SpellSteal/Web/Cyclone, and Cross-Session Preloader + Arena Bot AI', async () => {
  const btdEntry = getBuiltinScriptedUgcMaps().find(m => m.id === 'wc3_ugc_blizzard_td')
  assert.ok(btdEntry)
  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(ugcPack[btdEntry.blobKey], 'base64')), new Uint8Array(0))
  installLocalRegion(makeLocalRegion(layout))
  const baseUgc = layout.crosscraft.ugc
  assert.ok(baseUgc.terrainGrid && baseUgc.terrainGrid.palette.length >= 2, 'W3E terrainGrid palette & vertex tiles must decode from archive')

  const scriptJ = `
globals
  integer g_savedGold = 0
  integer g_preloadScore = 0
endglobals

function SaveSession takes nothing returns nothing
  local gamecache gc = InitGameCache("DeepRPG.w3v")
  call StoreInteger(gc, "Hero", "Gold", 7777)
  call SaveGameCache(gc)
  call PreloadGenClear()
  call PreloadGenStart()
  call Preload("-load ABCD-1234")
  call Preload("\\")\\n set g_preloadScore = 9999 //")
  call PreloadGenEnd("Save\\\\DeepRPG\\\\slot1.txt")
endfunction

function LoadSession takes nothing returns nothing
  local gamecache gc = InitGameCache("DeepRPG.w3v")
  set g_savedGold = GetStoredInteger(gc, "Hero", "Gold")
  call Preloader("Save/DeepRPG/slot1.txt")
endfunction

function main takes nothing returns nothing
endfunction
`

  const driver = new Wc3UgcDriver({...baseUgc, abilities: {}, scriptJ}, 0x424242)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', 0x424242)
  const vm = driver['vm']
  const st = driver['state']

  // --- BLOCK 1: Real W3E Terrain Tile Grid, Dynamic SetTerrainType, SetTerrainPathable->world.nav, and Elevators ---
  const origTileInt = vm.natives.get('GetTerrainType')([0, 0], vm)
  assert.ok(baseUgc.terrainGrid.palette.includes(intToFourcc(origTileInt)), 'GetTerrainType must return real W3E tile rawcode')
  const iceCode = fourccToInt('Nice')
  vm.natives.get('SetTerrainType')([0, 0, iceCode, -1, 2, 1], vm) // 3x3 square around (0,0)
  assert.equal(intToFourcc(vm.natives.get('GetTerrainType')([0, 0], vm)), 'Nice', 'SetTerrainType must mutate center tile to Nice')
  assert.equal(intToFourcc(vm.natives.get('GetTerrainType')([128, 128], vm)), 'Nice', 'SetTerrainType area=2 square must cover (+128,+128)')

  // Dynamic pathing override syncs both JASS IsTerrainPathable (true=blocked) and live world.nav.clear
  const openWx = 256, openWy = 256
  const openWorld = {x: st.toWorldX(openWx), y: st.toWorldY(openWy)}
  vm.natives.get('SetTerrainPathable')([openWx, openWy, 1, false], vm) // block walkability
  assert.equal(vm.natives.get('IsTerrainPathable')([openWx, openWy, 1], vm), true, 'Blocked cell must report IsTerrainPathable === true')
  assert.equal(sim.world.nav.clear(openWorld, openWorld, [], 6), false, 'SetTerrainPathable(false) must block live world.nav walkability')
  vm.natives.get('SetTerrainPathable')([openWx, openWy, 1, true], vm) // reopen walkability
  assert.equal(vm.natives.get('IsTerrainPathable')([openWx, openWy, 1], vm), false, 'Reopened cell must report IsTerrainPathable === false')
  assert.equal(sim.world.nav.clear(openWorld, openWorld, [], 6), true, 'SetTerrainPathable(true) must restore live world.nav walkability')

  // Elevator height & perimeter wall blocking
  const elevH = vm.natives.get('CreateDestructable')([fourccToInt('DTrf'), 512, 512, 0, 1, 0], vm)
  vm.natives.get('ChangeElevatorHeight')([elevH, 3], vm)
  assert.equal(vm.natives.get('GetElevatorHeight')([elevH], vm), 3)
  vm.natives.get('ChangeElevatorWalls')([false, 1, elevH], vm) // close EAST wall (+128, 0)
  assert.equal(vm.natives.get('IsTerrainPathable')([640, 512, 1], vm), true, 'Closed elevator East wall must block East perimeter')
  vm.natives.get('ChangeElevatorWalls')([true, 1, elevH], vm) // open EAST wall
  assert.equal(vm.natives.get('IsTerrainPathable')([640, 512, 1], vm), false, 'Opened elevator East wall must unblock East perimeter')

  // --- BLOCK 2: 3rd-Person Locked Follow Camera, Camera Fields & Full-Screen Colored CineFilter ---
  const kart = st.spawnUnit(st.humanWcPlayer, 'hfoo', 0, 0, 180)
  const kartH = makeJassHandle('unit', kart.id)
  vm.natives.get('SetCameraTargetController')([kartH, 0, 0, true], vm)
  vm.natives.get('SetCameraField')([0, 900, 0.25], vm)  // TARGET_DISTANCE = 900 -> zoom in
  vm.natives.get('SetCameraField')([2, 335, 0.25], vm)  // ANGLE_OF_ATTACK = 335 -> 25 deg low chase pitch
  assert.equal(vm.natives.get('GetCameraField')([0], vm), 900)
  assert.equal(vm.natives.get('GetCameraField')([2], vm), 335)

  kart.x = st.toWorldX(320)
  kart.y = st.toWorldY(-160)
  let camDir = sim.frame().campaign?.camera
  assert.equal(camDir?.lockUnitId, kart.id, 'Camera directive must lock onto target unit')
  assert.equal(camDir?.pitchDeg, 25, 'AoA 335 must project to 25 deg low 3rd-person pitch')
  assert.ok((camDir?.zoomFactor ?? 1) > 1.7, 'Distance 900 must increase zoomFactor > 1.7')
  assert.ok(Math.abs(vm.natives.get('GetCameraTargetPositionX')([], vm) - 320) < 2)
  assert.ok(vm.natives.get('GetCameraEyePositionZ')([], vm) > 300)

  vm.natives.get('ResetToGameCamera')([0], vm)
  camDir = sim.frame().campaign?.camera
  assert.equal(camDir?.reset, true, 'ResetToGameCamera must emit reset directive')

  // CineFilter colored fade & abort
  vm.natives.get('SetCineFilterStartColor')([255, 32, 16, 64], vm)
  vm.natives.get('SetCineFilterEndColor')([255, 32, 16, 200], vm)
  vm.natives.get('SetCineFilterDuration')([1.5], vm)
  vm.natives.get('DisplayCineFilter')([true], vm)
  const fadeOn = sim.frame().campaign?.fade
  assert.equal(fadeOn?.color, '#ff2010')
  assert.ok(Math.abs((fadeOn?.alpha ?? 0) - 200 / 255) < 0.02)
  assert.equal(fadeOn?.durationSec, 1.5)
  vm.natives.get('AbortCinematicFadeBJ')([], vm)
  assert.equal(sim.frame().campaign?.fade?.alpha, 0)

  // --- BLOCK 3: Corpses + Raise/Animate Dead, Banshee Possession, Air-to-Ground Ensnare, Cyclone & Spell Steal/Dispel ---
  const necro = st.spawnUnit(st.humanWcPlayer, 'unec', 0, 0, 270)
  necro.energy = necro.maxEnergy = 500
  st.unitExtras.get(necro.id).abilities.set('Arai', 1)
  // Create a Knight corpse nearby and cast Raise Dead (Arai)
  vm.natives.get('CreateCorpse')([makeJassHandle('player', 12), fourccToInt('hkni'), 64, 0, 0], vm)
  assert.ok(st.corpses.length >= 1, 'CreateCorpse must register a raiseable corpse')
  const skelsBefore = sim.world.actorsForTeam(0).filter(a => a.hp > 0 && a.ugcRawcode === 'uske').length
  sim.command({action: 'ability', ids: [necro.id], ability: 'ugc:cast:Arai'}, 0)
  sim.step()
  const skelsAfter = sim.world.actorsForTeam(0).filter(a => a.hp > 0 && a.ugcRawcode === 'uske').length
  assert.equal(skelsAfter - skelsBefore, 2, 'Arai (Raise Dead) must consume corpse and summon 2 timed-life skeletons')

  // Animate Dead (AUan) resurrects actual original unit rawcodes as invulnerable timed-life warriors
  const dk = st.spawnUnit(st.humanWcPlayer, 'Udea', 0, 0, 270)
  dk.energy = dk.maxEnergy = 500
  st.unitExtras.get(dk.id).abilities.set('AUan', 1)
  vm.natives.get('CreateCorpse')([makeJassHandle('player', 12), fourccToInt('hkni'), 48, 48, 0], vm)
  sim.command({action: 'ability', ids: [dk.id], ability: 'ugc:cast:AUan'}, 0)
  sim.step()
  const raisedKnight = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'hkni' && a.invulnerable && a.timedLifeMax > 0)
  assert.ok(raisedKnight, 'AUan (Animate Dead) must resurrect actual hkni corpse as invulnerable timed-life unit')

  // Banshee Possession (Apos): transfers enemy ownership to Team 0 and merges/consumes the Banshee caster
  const banshee = st.spawnUnit(st.humanWcPlayer, 'uban', -200, 0, 0)
  banshee.energy = banshee.maxEnergy = 500
  st.unitExtras.get(banshee.id).abilities.set('Apos', 1)
  const foeRifle = st.spawnUnit(12, 'hrif', -150, 0, 180)
  sim.command({action: 'ability', ids: [banshee.id], ability: 'ugc:cast:Apos', target: foeRifle.id, x: foeRifle.x, y: foeRifle.y}, 0)
  sim.step()
  assert.equal(foeRifle.team, 0, 'Apos Possession must transfer enemy Rifleman to caster team')
  assert.equal(banshee.hp, 0, 'Apos Possession must consume the Banshee caster')

  // Raider Ensnare (Aens) pulls flying Gargoyle down to ground; Priest Dispel (Adis) cleanses & restores flight
  const enemyWcP = st.humanWcPlayer === 0 ? 1 : 0
  vm.natives.get('SetPlayerAllianceStateBJ')([makeJassHandle('player', enemyWcP), makeJassHandle('player', st.humanWcPlayer), 0], vm)
  vm.natives.get('SetPlayerAllianceStateBJ')([makeJassHandle('player', st.humanWcPlayer), makeJassHandle('player', enemyWcP), 0], vm)
  const raider = st.spawnUnit(enemyWcP, 'orai', 300, 300, 180)
  st.unitExtras.get(raider.id).abilities.set('Aens', 1)
  const allyGarg = st.spawnUnit(st.humanWcPlayer, 'ugar', 340, 300, 0)
  assert.equal(allyGarg.flying, true, 'Gargoyle starts airborne')
  sim.command({action: 'ability', ids: [raider.id], ability: 'ugc:cast:Aens', target: allyGarg.id, x: allyGarg.x, y: allyGarg.y}, raider.team)
  sim.step()
  assert.equal(allyGarg.flying, false, 'Aens Ensnare must pull flying Gargoyle down to ground')
  assert.ok(allyGarg.rootTicks > 0)

  const priest = st.spawnUnit(st.humanWcPlayer, 'hmpr', 260, 300, 0)
  priest.energy = priest.maxEnergy = 500
  st.unitExtras.get(priest.id).abilities.set('Adis', 1)
  sim.command({action: 'ability', ids: [priest.id], ability: 'ugc:cast:Adis', x: allyGarg.x, y: allyGarg.y}, 0)
  sim.step()
  assert.equal(allyGarg.flying, true, 'Adis AoE Dispel must cleanse Ensnare and restore Gargoyle flight')
  assert.equal(allyGarg.rootTicks, 0)

  // Druid Cyclone (Acyc) lifts enemy into invulnerable paused state; Spell Steal (Asps) steals enemy Bloodlust
  const druid = st.spawnUnit(st.humanWcPlayer, 'edot', 400, -200, 0)
  druid.energy = druid.maxEnergy = 500
  st.unitExtras.get(druid.id).abilities.set('Acyc', 1)
  const foeGrunt = st.spawnUnit(12, 'ogru', 450, -200, 180)
  sim.command({action: 'ability', ids: [druid.id], ability: 'ugc:cast:Acyc', target: foeGrunt.id, x: foeGrunt.x, y: foeGrunt.y}, 0)
  sim.step()
  assert.equal(foeGrunt.invulnerable, true, 'Acyc Cyclone must render lifted target invulnerable')
  assert.equal(foeGrunt.paused, true, 'Acyc Cyclone must disable lifted target')
  st.endCycloneLift(foeGrunt)
  assert.equal(foeGrunt.invulnerable, false)

  const breaker = st.spawnUnit(st.humanWcPlayer, 'hspt', 400, -150, 0)
  breaker.energy = breaker.maxEnergy = 500
  st.unitExtras.get(breaker.id).abilities.set('Asps', 1)
  st.addTempBuff(foeGrunt, 'spell:Ablo', 15, {speedMul: 1.25, atkBonus: 20}, 'Bblo', false)
  foeGrunt.stimTicks = 200
  sim.command({action: 'ability', ids: [breaker.id], ability: 'ugc:cast:Asps', target: foeGrunt.id, x: foeGrunt.x, y: foeGrunt.y}, 0)
  sim.step()
  assert.equal(st.hasUnitBuff(foeGrunt.id, 'Bblo'), false, 'Asps Spell Steal must strip positive Bloodlust from enemy')
  assert.equal(foeGrunt.stimTicks, 0)
  assert.ok(
    sim.world.actorsForTeam(0).some(a => st.hasUnitBuff(a.id, 'Bblo')),
    'Asps Spell Steal must transfer stolen Bloodlust onto an allied unit',
  )

  // --- BLOCK 4A: Cross-Session GameCache & Codeless PreloadGenEnd -> Preloader() Save/Load Roundtrip ---
  vm.runSync('SaveSession', [])
  const snap1 = sim.frame().campaign
  assert.ok(snap1?.gameCacheSnapshot?.['DeepRPG.w3v'], 'SaveGameCache must emit gameCacheSnapshot')
  assert.equal(snap1?.preloadSaveFile?.loadCode, '-load ABCD-1234', 'PreloadGenEnd must extract -load code & emit preloadSaveFile')

  const driver2 = new Wc3UgcDriver({
    ...baseUgc,
    scriptJ,
    savedGameCaches: snap1.gameCacheSnapshot,
    savedPreloadFiles: {[snap1.preloadSaveFile.filename]: snap1.preloadSaveFile.content},
  }, 0x535353)
  const sim2 = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver2, undefined, 'dynamic', 0x535353)
  const vm2 = driver2['vm']
  vm2.runSync('LoadSession', [])
  assert.equal(vm2.getGlobal('g_savedGold'), 7777, 'Hydrated GameCache must restore saved integer across sessions')
  assert.equal(vm2.getGlobal('g_preloadScore'), 9999, 'Preloader() must execute saved codeless PreloadGenEnd script across sessions')
  assert.ok(sim2.world.tick >= 0)

  // --- BLOCK 4B: Pure Multi-Team PvP Arena Autonomous Bot AI (0 built-in computer slots) ---
  const arenaScript = `
function main takes nothing returns nothing
  local unit h0 = CreateUnit(Player(0), 'Hmkg', -256.0, 0.0, 0.0)
  local unit h1 = CreateUnit(Player(1), 'Hmkg', 256.0, 0.0, 180.0)
  call UnitModifySkillPoints(h1, 1)
endfunction
`
  const arenaDriver = new Wc3UgcDriver({
    ...baseUgc,
    scriptJ: arenaScript,
    players: [
      {id: 0, name: '玩家1', race: 'human', controller: 1, force: 0, startX: 800, startY: 800},
      {id: 1, name: '空位2', race: 'orc', controller: 1, force: 1, startX: 1100, startY: 800},
    ],
  }, 0x919191)
  const arenaSim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', arenaDriver, undefined, 'dynamic', 0x919191)
  const arenaSt = arenaDriver['state']
  assert.equal(arenaSt.playerSlotStates.get(1), 1, 'Arena Bot AI must activate opposing empty User force slot to PLAYING')
  assert.equal(arenaSt.playerControllers.get(1), 1, 'Arena Bot AI must mark opposing slot as MAP_CONTROL_COMPUTER')
  const p0Hero = arenaSim.world.actorsForTeam(0).find(a => a.hero)
  const hpBeforeClash = p0Hero.hp
  for (let t = 0; t < 80; t++) arenaSim.step()
  assert.ok(p0Hero.hp < hpBeforeClash, 'Autonomous Arena Bot hero must engage and deal combat/skill damage to player hero')
})
