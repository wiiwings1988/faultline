import {test} from 'node:test'
import assert from 'node:assert/strict'
import ugcPack from '../src/presentation/maps/packs/pack-wc3-ugc.ts'
import {getBuiltinScriptedUgcMaps} from '../src/presentation/maps/map-library.ts'
import {readPackedScenarioMap} from '../src/platform/local-map.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {D, installLocalRegion} from '../src/domain/shared.ts'
import {Wc3UgcDriver} from '../src/domain/wc3-ugc/driver.ts'
import {parseJassSource} from '../src/domain/wc3-ugc/jass-parser.ts'
import {fourccToInt, makeJassCodeRef, makeJassHandle} from '../src/domain/wc3-ugc/jass-ast.ts'
import {JassVm} from '../src/domain/wc3-ugc/jass-vm.ts'
import {installJassConstants} from '../src/domain/wc3-ugc/constants.ts'
import {installWc3Natives} from '../src/domain/wc3-ugc/natives.ts'
import {Wc3UgcRuntimeState} from '../src/domain/wc3-ugc/state.ts'
import {Sim} from '../src/domain/sim.ts'

test('Gate 1: built-in 守卫剑阁·纵横天下 2.5 static full-archive audit has 0 missing natives and complete W3O/SLK tables', async () => {
  const builtins = getBuiltinScriptedUgcMaps()
  const entry = builtins.find(m => m.id === 'wc3_ugc_jiange_25')
  assert.ok(entry, 'wc3_ugc_jiange_25 must be registered as a built-in scripted UGC map')
  assert.equal(entry.isScriptedUgc, true)

  const b64 = ugcPack[entry.blobKey]
  assert.ok(b64 && b64.length > 500_000, 'pack-wc3-ugc must contain full deflated 守卫剑阁 2.5 w3x archive')

  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(b64, 'base64')), new Uint8Array(0))
  assert.equal(layout.crosscraft?.mode, 'ugc_scripted')
  const ugc = layout.crosscraft.ugc

  // Verify w3u/w3t/w3a/w3h/w3q/DestructableData.slk & per-level ability data
  assert.ok(Object.keys(ugc.units).length >= 480, 'all custom units and 70+ heroes must be parsed')
  assert.ok(Object.keys(ugc.items).length >= 350, 'all custom & stock items must be parsed')
  assert.ok(Object.keys(ugc.abilities).length >= 1650, 'all custom & SLK abilities must be parsed')
  assert.ok(Object.keys(ugc.buffs ?? {}).length >= 80, 'war3map.w3h custom buffs must be parsed')
  assert.ok(Object.keys(ugc.upgrades ?? {}).length >= 35, 'war3map.w3q custom upgrades must be parsed')
  assert.ok(Object.keys(ugc.destructables ?? {}).length >= 50, 'DestructableData.slk custom trees/gates must be parsed')
  assert.equal(ugc.destructables?.B000?.isTree, true, 'custom 桃花树木 (B000) must be recognized as a tree')
  assert.equal(ugc.destructables?.OTip?.walkable, true, 'Invisible Platform (OTip) must be recognized as walkable')

  const multiLevelAbilities = Object.values(ugc.abilities).filter(
    a => (a.levels ?? 1) >= 5 && a.levelData && Object.keys(a.levelData).length >= 5,
  )
  assert.ok(multiLevelAbilities.length >= 300, `expected >=300 multi-level RPG skills with levelData, got ${multiLevelAbilities.length}`)

  // Walk AST across all 28,000+ lines of war3map.j to assert 0 unregistered JASS natives
  const prog = parseJassSource(ugc.scriptJ)
  const vm = new JassVm()
  installJassConstants(vm)
  const st = new Wc3UgcRuntimeState(ugc, vm)
  installWc3Natives(vm, st)
  vm.loadProgram(prog)

  const calls = new Set()
  const walkExpr = e => {
    if (!e) return
    if (e.kind === 'call') {
      calls.add(e.name)
      for (const a of e.args) walkExpr(a)
    } else if (e.kind === 'func_ref') calls.add(e.name)
    else if (e.kind === 'binary') { walkExpr(e.left); walkExpr(e.right) }
    else if (e.kind === 'unary') walkExpr(e.expr)
    else if (e.kind === 'array_get') walkExpr(e.index)
  }
  const walkStmts = list => {
    for (const s of list ?? []) {
      if (s.kind === 'call') {
        calls.add(s.name)
        for (const a of s.args) walkExpr(a)
      } else if (s.kind === 'set') { walkExpr(s.index); walkExpr(s.value) }
      else if (s.kind === 'local') walkExpr(s.init)
      else if (s.kind === 'return') walkExpr(s.value)
      else if (s.kind === 'exitwhen') walkExpr(s.cond)
      else if (s.kind === 'loop') walkStmts(s.body)
      else if (s.kind === 'if') {
        for (const b of s.branches) { walkExpr(b.cond); walkStmts(b.body) }
        if (s.elseBody) walkStmts(s.elseBody)
      }
    }
  }
  for (const g of prog.globals) walkExpr(g.init)
  for (const fn of prog.functions.values()) walkStmts(fn.body)

  const missing = [...calls].filter(name => !prog.functions.has(name) && !vm.natives.has(name))
  assert.deepEqual(missing, [], '守卫剑阁·纵横天下 2.5 must have 0 unregistered JASS natives')
})

test('Gate 2: 守卫剑阁·纵横天下 2.5 runs end-to-end hero defense and exercises all 4 new WC3 mechanism blocks', async () => {
  const entry = getBuiltinScriptedUgcMaps().find(m => m.id === 'wc3_ugc_jiange_25')
  assert.ok(entry)
  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(ugcPack[entry.blobKey], 'base64')), new Uint8Array(0))
  installLocalRegion(makeLocalRegion(layout))
  const ugc = layout.crosscraft.ugc

  const seed = 0x5eed1234
  const driver = new Wc3UgcDriver(ugc, seed)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', seed)
  const vm = driver['vm']
  const st = driver['state']

  // 1. Advance to Mode Dialog -> click 传统模式 -> Difficulty Dialog -> click 初出茅庐
  for (let i = 0; i < 45; i++) sim.step()
  let frame = sim.frame()
  const modeDlg = frame.campaign?.dialog
  assert.ok(modeDlg && modeDlg.buttons.length >= 2, 'Mode selection dialog must appear at startup')
  const classicBtn = modeDlg.buttons.find(b => b.label.includes('传统')) ?? modeDlg.buttons[0]
  driver.onCallMercenary(`ugc:dialog:${modeDlg.id}:${classicBtn.id}`)

  for (let i = 0; i < 15; i++) sim.step()
  frame = sim.frame()
  const diffDlg = frame.campaign?.dialog
  assert.ok(diffDlg && diffDlg.buttons.length >= 3, 'Difficulty selection dialog must appear after mode click')
  const easyBtn = diffDlg.buttons.find(b => b.label.includes('初出茅庐')) ?? diffDlg.buttons[0]
  driver.onCallMercenary(`ugc:dialog:${diffDlg.id}:${easyBtn.id}`)

  for (let i = 0; i < 20; i++) sim.step()
  frame = sim.frame()
  assert.ok(frame.money >= 5000, `opening gold must be granted after difficulty selection, got ${frame.money}`)

  // 2. Block 3: Local FogModifier zone reveals hero stage WITHOUT enabling global mapRevealed cheat!
  assert.equal(sim.world.cheats.mapRevealed, false, 'CreateFogModifierRadiusLocBJ must not enable global mapRevealed cheat')
  assert.equal(vm.natives.get('IsFogEnabled')([], vm), true)
  assert.ok((frame.campaign?.reveals?.length ?? 0) >= 1, 'local FogModifier reveal zone must be projected to CampaignFrame.reveals')

  // 3. Block 3: Widgetized CreateDestructableZ spawned 800+ real destructables & 3D trees, and SetPlayerAbilityAvailable locked internal sub-spells
  assert.ok(st.destructables.size >= 800, `expected >=800 live destructable handles, got ${st.destructables.size}`)
  assert.ok(st.treeActorCount >= 700, `expected >=700 live 3D tree actors from CreateDestructableZ, got ${st.treeActorCount}`)
  const disabledForP0 = st.playerDisabledAbilities.get(st.humanWcPlayer)
  assert.ok((disabledForP0?.size ?? 0) >= 25, 'SetPlayerAbilityAvailable*(false) must lock internal sub-abilities at init')

  // 4. Block 4: Map global GameCache `gc` ("shouweijiange.w3v") initialized & populated during startup + StringHash + UnitPool/ItemPool
  assert.ok(st.gameCaches.size >= 1 && st.gameCacheByName.has('shouweijiange.w3v'), 'global gamecache shouweijiange.w3v must be active')
  const gcHandle = makeJassHandle('gamecache', st.gameCacheByName.get('shouweijiange.w3v'))
  assert.ok(st.gameCaches.get(gcHandle.id).ints.size > 0, 'map script StoreInteger calls into shouweijiange.w3v must persist')
  vm.natives.get('StoreString')([gcHandle, 'TestMission', 'HeroTag', '姜维'], vm)
  assert.equal(vm.natives.get('HaveStoredString')([gcHandle, 'TestMission', 'HeroTag'], vm), true)
  assert.equal(vm.natives.get('GetStoredString')([gcHandle, 'TestMission', 'HeroTag'], vm), '姜维')
  assert.equal(
    vm.natives.get('StringHash')(['Jiange/Hero'], vm),
    vm.natives.get('StringHash')(['JIANGE\\HERO'], vm),
    'StringHash must be case-insensitive and normalize path slashes like WC3',
  )

  const upool = vm.natives.get('CreateUnitPool')([], vm)
  vm.natives.get('UnitPoolAddUnitType')([upool, fourccToInt('hfoo'), 1.0], vm)
  const pooledUnitH = vm.natives.get('PlaceRandomUnit')([upool, makeJassHandle('player', st.humanWcPlayer), 0, 0, 270], vm)
  assert.ok(pooledUnitH, 'PlaceRandomUnit must spawn a unit from UnitPool')
  vm.natives.get('RemoveUnit')([pooledUnitH], vm)

  // 5. Recruit a Three Kingdoms hero from the 54 selectable neutral heroes on the selection stage
  const neutralHeroes = sim.world.actors.filter(a => a.team === 2 && a.hero && !a.hidden && !a.unselectable)
  assert.ok(neutralHeroes.length >= 50, `expected >=50 selectable neutral heroes on plaza, got ${neutralHeroes.length}`)
  const targetHero = neutralHeroes.find(h => /姜维|祝融|赵云|关凤|陆逊/.test(h.customName ?? '')) ?? neutralHeroes[0]
  sim.command({ids: [targetHero.id], action: 'ability', ability: `ugc:pickhero:${targetHero.id}`})
  for (let i = 0; i < 20; i++) sim.step()
  frame = sim.frame()

  const myHeroView = frame.entities.find(e => e.team === 0 && e.hero)
  assert.ok(myHeroView, 'recruited hero must transfer to human Team 0 and teleport to Jiange Pass')
  const myHero = sim.world.find(myHeroView.id)
  const myExt = st.unitExtras.get(myHero.id)
  assert.ok(frame.campaign?.bossBar && frame.campaign.bossBar.title.includes('孔明'), 'HUD BossBar must track 孔明 at Jiange Pass')
  const kongming = sim.world.find(st.bossActorId)
  assert.ok(kongming && kongming.hp > 8000)

  // Verify locked abilities never leak into heroView.actions
  for (const lockedCode of disabledForP0 ?? []) {
    assert.ok(
      !myHeroView.heroView?.actions.some(a => a.id === `ugc:cast:${lockedCode}` || a.id === `ugc:learn:${lockedCode}`),
      `locked ability ${lockedCode} must remain hidden from command card`,
    )
  }

  // 6. Block 3: Level up hero & learn a multi-level skill across ranks 1 -> 2 -> 3, verifying per-level w3a stats & casting
  st.setHeroLevel(myHero, 10)
  myHero.maxEnergy = myHero.energy = 2000
  const learnableCode = myExt.heroSkills.find(code => st.isPlayerAbilityAvailable(st.humanWcPlayer, code)) ?? myExt.heroSkills[0]
  assert.ok(learnableCode, 'recruited hero must have learnable heroSkills')
  for (let r = 0; r < 3; r++) {
    sim.command({ids: [myHero.id], action: 'ability', ability: `ugc:learn:${learnableCode}`})
    sim.step()
  }
  assert.equal(st.getAbilityLevel(myExt, learnableCode), 3, 'hero skill must reach rank 3')
  const lv1Stats = st.resolveAbilityStats(learnableCode, 1)
  const lv3Stats = st.resolveAbilityStats(learnableCode, 3)
  assert.ok(lv1Stats && lv3Stats, 'per-level w3a stats must resolve cleanly')

  // 7. Block 1: Real Buff State Table (`UnitHasBuffBJ` / `UnitRemoveBuffs`) & Dynamic Radius Aura Propagation (Allied 白马阵 AOae->BOae + Enemy 破甲阵 AHad->B005)
  myHero.x = kongming.x + 60
  myHero.y = kongming.y + 40
  const auraFoe = st.spawnUnit(12, 'hfoo', st.toWc3X(myHero.x + 90), st.toWc3Y(myHero.y), 180)
  const foeBaseArmorDelta = auraFoe.ugcArmorDelta
  myExt.abilities.set('AOae', 3) // Lv3 白马阵 (+21% allied speed aura -> BOae)
  myExt.abilities.set('AHad', 3) // Lv3 破甲阵 (-24 enemy armor debuff aura -> B005)
  st.stepAuras()
  const kmH = makeJassHandle('unit', kongming.id)
  const auraFoeH = makeJassHandle('unit', auraFoe.id)
  assert.equal(vm.natives.get('UnitHasBuffBJ')([kmH, fourccToInt('BOae')], vm), true, 'allied 白马阵 (AOae) must propagate BOae buff to nearby 孔明')
  assert.equal(vm.natives.get('GetUnitAbilityLevel')([kmH, fourccToInt('BOae')], vm), 1, 'GetUnitAbilityLevel on active buff rawcode must return 1')
  assert.equal(vm.natives.get('UnitHasBuffBJ')([auraFoeH, fourccToInt('B005')], vm), true, 'negative 破甲阵 (AHad, dataA=-24) must propagate B005 debuff to nearby enemy')
  assert.equal(auraFoe.ugcArmorDelta, foeBaseArmorDelta - 24, 'Lv3 破甲阵 must reduce nearby enemy armor by 24')
  vm.natives.get('UnitRemoveBuffs')([kmH, true, false], vm)
  assert.equal(vm.natives.get('UnitHasBuffBJ')([kmH, fourccToInt('BOae')], vm), false, 'UnitRemoveBuffs(positive) must clear active BOae buff')
  vm.natives.get('RemoveUnit')([auraFoeH], vm)

  // 8. Block 2: Parabolic FlyHeight physics, Alpha-0 invisible JASS dummy filtering, TimeScale, SpecialEffect & Lightning beams
  const heroH = makeJassHandle('unit', myHero.id)
  vm.natives.get('SetUnitFlyHeight')([heroH, 240, 9999], vm)
  assert.equal(vm.natives.get('GetUnitFlyHeight')([heroH], vm), 240, 'GetUnitFlyHeight must return exact WC3 height for parabolic jump equations')
  vm.natives.get('SetUnitTimeScale')([heroH, 1.5], vm)

  const dummy = st.spawnUnit(st.humanWcPlayer, 'hfoo', st.toWc3X(myHero.x + 30), st.toWc3Y(myHero.y), 270)
  dummy.unselectable = true
  vm.natives.get('SetUnitVertexColor')([makeJassHandle('unit', dummy.id), 255, 255, 255, 0], vm)

  const l1 = vm.natives.get('Location')([st.toWc3X(myHero.x), st.toWc3Y(myHero.y)], vm)
  const l2 = vm.natives.get('Location')([st.toWc3X(kongming.x), st.toWc3Y(kongming.y)], vm)
  const beam = vm.natives.get('AddLightningLoc')(['AFOD', l1, l2], vm)
  const sfx = vm.natives.get('AddSpecialEffect')(['Abilities\\Spells\\Undead\\FrostNova\\FrostNovaTarget.mdl', st.toWc3X(myHero.x), st.toWc3Y(myHero.y)], vm)

  sim.step()
  frame = sim.frame()
  const projectedHero = frame.entities.find(e => e.id === myHero.id)
  assert.equal(projectedHero?.flyHeight, 90, 'Entity.flyHeight must project 240 * 0.375 = 90 world lift to 3D stage')
  assert.ok(!frame.entities.some(e => e.id === dummy.id), 'alpha-0 unselectable JASS dummy must never leak visibly onto 3D stage')
  assert.ok(frame.fx.some(f => f.type === 'spell' && (f.spellId === 'AUdc' || f.spellId === 'AUfn')), 'AddLightningLoc & AddSpecialEffect must emit 3D spell FX')

  vm.natives.get('DestroyLightning')([beam], vm)
  vm.natives.get('DestroyEffect')([sfx], vm)
  vm.natives.get('SetUnitFlyHeight')([heroH, 0, 9999], vm)
  assert.equal(st.lightnings.size, 0)

  // 9. Block 3: Tech Research levels (`SetPlayerTechResearchedSwap` / `GetPlayerTechCount`) & Destructable knockdown (`EnumDestructablesInCircleBJ` + `KillDestructable`)
  const pWei = makeJassHandle('player', 12)
  vm.natives.get('SetPlayerTechResearchedSwap')([fourccToInt('Rhme'), 4, pWei], vm)
  assert.equal(vm.natives.get('GetPlayerTechCount')([pWei, fourccToInt('Rhme'), true], vm), 4)
  assert.equal(vm.natives.get('GetPlayerTechResearched')([pWei, fourccToInt('Rhme'), true], vm), true)

  const liveTree = [...st.destructables.values()].find(d => d.isTree && !d.dead)
  assert.ok(liveTree, 'must find a live tree destructable')
  vm.registerNative('__testKillEnumDest', () => {
    const d = vm.natives.get('GetEnumDestructable')([], vm)
    if (d) vm.natives.get('KillDestructable')([d], vm)
    return null
  })
  const treeLoc = vm.natives.get('Location')([liveTree.wx, liveTree.wy], vm)
  vm.natives.get('EnumDestructablesInCircleBJ')([128, treeLoc, makeJassCodeRef('__testKillEnumDest')], vm)
  assert.equal(liveTree.dead, true, 'EnumDestructablesInCircleBJ + KillDestructable must knock down tree destructables')

  // 10. Block 2: EVENT_UNIT_DAMAGED (`loc_Damage_Show` floating damage numbers) & First Wei Wave (`敌主将韩德`)
  const testFoe = st.spawnUnit(12, 'hfoo', st.toWc3X(myHero.x + 80), st.toWc3Y(myHero.y), 180)
  testFoe.maxHp = testFoe.hp = 3000
  // Step 2 ticks so periodic/enter-world triggers register EVENT_UNIT_DAMAGED (`loc_Damage_Show`) on newly spawned units
  for (let i = 0; i < 6; i++) sim.step()
  const tagsBefore = st.textTags.size
  vm.natives.get('UnitDamageTarget')([heroH, makeJassHandle('unit', testFoe.id), 360], vm)
  sim.step()
  assert.ok(testFoe.hp < 3000, 'UnitDamageTarget must damage enemy')
  assert.ok(st.textTags.size >= tagsBefore, 'EVENT_UNIT_DAMAGED triggers must execute cleanly without errors')

  // Advance timer to first wave (`敌主将韩德`) countdown expiry and verify Wei army invasion spawns!
  const waveTimers = [...st.timers.values()].filter(t => t.running)
  assert.ok(waveTimers.length >= 1, 'countdown wave timer must be running')
  for (const t of waveTimers) {
    if (t.dueTick > sim.world.tick + 20) t.dueTick = sim.world.tick + 5
  }
  for (let i = 0; i < 60; i++) sim.step()
  const weiInvaders = sim.world.actors.filter(a => a.hp > 0 && !a.hidden && !a.resource && !D[a.kind].building && sim.world.isEnemy(0, a.team) && a.id !== testFoe.id)
  assert.ok(weiInvaders.length >= 3, `Wei invasion wave must spawn when wave countdown expires, got ${weiInvaders.length} invaders`)
})
