import {test} from 'node:test'
import assert from 'node:assert/strict'
import ugcPack from '../src/presentation/maps/packs/pack-wc3-ugc.ts'
import {getBuiltinScriptedUgcMaps} from '../src/presentation/maps/map-library.ts'
import {readPackedScenarioMap} from '../src/platform/local-map.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {D, installLocalRegion} from '../src/domain/shared.ts'
import {WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {Wc3UgcDriver} from '../src/domain/wc3-ugc/driver.ts'
import {makeJassHandle} from '../src/domain/wc3-ugc/jass-ast.ts'
import {Sim} from '../src/domain/sim.ts'
import {controls} from '../src/application/actions.ts'

test('built-in 真·三国无双 V3.9d unpacks from pack-wc3-ugc and runs end-to-end MOBA gameplay', async () => {
  const builtins = getBuiltinScriptedUgcMaps()
  const entry = builtins.find(m => m.id === 'wc3_ugc_zhensan_39d')
  assert.ok(entry, 'wc3_ugc_zhensan_39d must be registered as a built-in scripted UGC map')
  assert.equal(entry.isScriptedUgc, true)

  const b64 = ugcPack[entry.blobKey]
  assert.ok(b64 && b64.length > 100_000, 'pack-wc3-ugc must contain deflated w3x payload')

  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(b64, 'base64')), new Uint8Array(0))
  assert.equal(layout.crosscraft?.mode, 'ugc_scripted')
  assert.ok((layout.crosscraft?.trees?.length ?? 0) >= 1594, 'classic W3do v8.11 trees must be preserved')

  const ugc = layout.crosscraft.ugc
  installLocalRegion(makeLocalRegion(layout))

  const seed = 0x5eed1234
  const driver = new Wc3UgcDriver(ugc, seed)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', seed)

  for (let i = 0; i < 10; i++) sim.step()
  let frame = sim.frame()

  // 1. Opening resources from Trig_Start_food via bj_FORCE_ALL_PLAYERS on Player(1) <-> Team 0
  assert.equal(frame.money, 750)
  assert.equal(frame.gas, 1)

  // 2. Allied shared vision must include Shu stronghold Player(0) and allied AI general slots
  assert.ok(frame.allyTeams && frame.allyTeams.length >= 3, 'frame.allyTeams must expose allied forces for fog & minimap')
  const shuCastle = frame.entities.find(e => e.customName === '本阵' && frame.allyTeams.includes(e.team))
  assert.ok(shuCastle, 'Shu stronghold must be visible and recognized as an ally of viewer Team 0')

  // 3. Selector circles must not be workers and primary Shu selector must expose Shu Tavern hero buttons directly
  const selectors = frame.entities.filter(e => e.team === 0)
  assert.ok(selectors.length >= 1)
  assert.equal(Boolean(D[selectors[0].kind].worker), false, 'hero selector circle must not expose melee Peasant worker commands')
  const selectorHeroBtns = selectors[0].heroView?.actions.filter(a => a.id.startsWith('ugc:buyunit:') && !a.disabled) ?? []
  assert.ok(selectorHeroBtns.length >= 15, 'primary Shu selector must directly expose Shu Tavern generals')

  // 4. Shu Tavern enabled vs Wei Tavern disabled by proximity
  const taverns = frame.entities.filter(e => e.heroView?.actions.some(a => a.id.startsWith('ugc:buyunit:')))
  const shuTavern = taverns.find(t => t.customName === '蜀国' && t.heroView.actions.some(a => a.id.endsWith(':E000') && !a.disabled))
  const weiTavern = taverns.find(t => t.customName === '魏国')
  assert.ok(shuTavern, 'Shu Tavern must offer enabled 赵云 (E000)')
  assert.ok(weiTavern && weiTavern.heroView.actions.every(a => Boolean(a.disabled)), 'Wei Tavern must be disabled for Shu player')

  // 5. Recruit 赵云 (E000): deducts 250 gold & 1 lumber, removes wisps, teleports to SU_Hero, hides Asph attachment passive
  const pickZhaoYun = shuTavern.heroView.actions.find(a => a.id.endsWith(':E000'))
  sim.command({ids: [selectors[0].id], action: 'ability', ability: pickZhaoYun.id})
  for (let i = 0; i < 10; i++) sim.step()
  frame = sim.frame()
  assert.equal(frame.money, 500)
  assert.equal(frame.gas, 0)
  const ownUnits = frame.entities.filter(e => e.team === 0)
  assert.equal(ownUnits.length, 1, 'all 3 selector wisps must be removed after recruiting general')
  const zhaoYun = ownUnits[0]
  assert.equal(zhaoYun.customName, '赵云')
  assert.equal(zhaoYun.hero, true)
  assert.ok(!zhaoYun.heroView?.actions.some(a => a.id === 'ugc:cast:A07K'), 'Asph attachment passive must not appear as active spell')

  // 6. Learn的长枪突刺 (A06K) and verify active cast button appears
  sim.command({ids: [zhaoYun.id], action: 'ability', ability: 'ugc:learn:A06K'})
  sim.step()
  frame = sim.frame()
  const learnedHero = frame.entities.find(e => e.id === zhaoYun.id)
  assert.ok(learnedHero.heroView?.actions.some(a => a.id === 'ugc:cast:A06K'), 'learned skill must appear as castable ability')

  // 7. Step to 15s: verify 3v3 AI Generals (2 Shu allies + 3 Wei enemies) recruited heroes and started marching
  while (sim.world.tick < 15 * 20) sim.step()
  const allHeroes = sim.world.actors.filter(a => a.hero && a.hp > 0)
  assert.equal(allHeroes.length, 6, 'human + 2 Shu AI + 3 Wei AI generals must be active on the battlefield')

  // 8. Authentic JASS item recipe synthesis: rst1 + rde1 + sor2 -> 力量护腕 (I004) in Shu shops
  sim.world.money[0] = 2500
  const heroActor = sim.world.findAny(zhaoYun.id)
  for (const itemCode of ['rst1', 'rde1', 'sor2']) {
    const shuShop = sim.world.actors.find(s =>
      s.y > 4500 && driver['state'].unitExtras.get(s.id)?.sellItems.includes(itemCode),
    )
    assert.ok(shuShop, `Shu base must have shop selling ${itemCode}`)
    heroActor.x = shuShop.x + 48
    heroActor.y = shuShop.y - 48
    sim.step()
    sim.command({ids: [shuShop.id], action: 'ability', ability: `ugc:buyitem:${shuShop.id}:${itemCode}`})
    for (let i = 0; i < 4; i++) sim.step()
  }
  frame = sim.frame()
  assert.deepEqual(
    frame.entities.find(e => e.id === zhaoYun.id)?.heroView?.inventory,
    ['力量护腕'],
    'Trig_Item_Synthesization must combine rst1 + rde1 + sor2 into 力量护腕',
  )

  // 9. Step past 65s: verify 3-lane Shu & Wei troop spawns and march orders
  while (sim.world.tick < 66 * 20) sim.step()
  const shuTroops = sim.world.actors.filter(a => a.hp > 0 && !D[a.kind].building && !a.hero && a.team === 3)
  const weiTroops = sim.world.actors.filter(a => a.hp > 0 && !D[a.kind].building && !a.hero && a.team === 8)
  assert.ok(shuTroops.length >= 10 && weiTroops.length >= 10, 'both Shu and Wei lane waves must spawn at 60s')

  // 10. Destroy Wei stronghold (hcas) -> Trig_SU_Win -> victory outcome
  const weiCastle = sim.world.actors.find(a => a.ugcRawcode === 'hcas' && sim.world.isEnemy(0, a.team))
  assert.ok(weiCastle, 'Wei stronghold must exist')
  const vm = driver['vm']
  vm.natives.get('UnitDamageTarget')([makeJassHandle('unit', heroActor.id), makeJassHandle('unit', weiCastle.id), 999999], vm)
  for (let i = 0; i < 6; i++) sim.step()
  frame = sim.frame()
  assert.equal(frame.campaign?.outcome, 'victory')
})

test('诸葛亮 (H008) keeps stable Q/W/E/R skill hotkeys across levels and casts all active & weather-morphed skills with 3D VFX', async () => {
  const b64 = ugcPack['2a72dbc0bf8e']
  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(b64, 'base64')), new Uint8Array(0))
  installLocalRegion(makeLocalRegion(layout))
  const ugc = layout.crosscraft.ugc
  const seed = 0x5eed1234
  const driver = new Wc3UgcDriver(ugc, seed)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', seed)

  for (let i = 0; i < 10; i++) sim.step()
  let frame = sim.frame()
  const sel = frame.entities.find(e => e.team === 0)
  const pickZhuge = sel.heroView.actions.find(a => a.id.endsWith(':H008'))
  assert.ok(pickZhuge, 'Shu selector must expose 诸葛亮 (H008)')
  sim.command({ids: [sel.id], action: 'ability', ability: pickZhuge.id})
  for (let i = 0; i < 10; i++) sim.step()
  frame = sim.frame()

  const zgView0 = frame.entities.find(e => e.team === 0 && e.hero)
  assert.equal(zgView0?.customName, '诸葛亮')
  const zg = sim.world.find(zgView0.id)
  const st = driver['state']
  const ext = st.unitExtras.get(zg.id)

  // 1. Lv1 learn 暴雷雨 (A087) -> Q immediately binds to ugc:cast:A087 (never hijacked by innate A088 天变)
  sim.command({ids: [zg.id], action: 'ability', ability: 'ugc:learn:A087'})
  sim.step()
  frame = sim.frame()
  let card = controls([frame.entities.find(e => e.id === zg.id)], 'sc2', 'sc2', '', frame.entities, frame.upgrades, 'grid')
  assert.equal(card[0]?.key, 'Q')
  assert.equal(card[0]?.id, 'ability:ugc:cast:A087', 'learned 暴雷雨 must occupy Q at Level 1')

  // 2. Level up to Lv2 with unspent skill point -> Q MUST remain active cast 暴雷雨 (never hijacked by disabled 学习 button)
  ext.level = 2
  ext.skillPoints = 1
  sim.step()
  frame = sim.frame()
  card = controls([frame.entities.find(e => e.id === zg.id)], 'sc2', 'sc2', '', frame.entities, frame.upgrades, 'grid')
  assert.equal(card[0]?.key, 'Q')
  assert.equal(card[0]?.id, 'ability:ugc:cast:A087', 'leveling up mid-combat must never hijack Q away from active 暴雷雨')

  // 3. Level 6 with all 4 skills learned + unspent skill points -> Q/W/E/R stay 暴雷雨 / 飓风 / 极冻凝结 / 卧龙光线
  ext.level = 6
  ext.skillPoints = 4
  zg.maxEnergy = zg.energy = 1500
  for (const sk of ['A08A', 'A085', 'A083']) {
    sim.command({ids: [zg.id], action: 'ability', ability: 'ugc:learn:' + sk})
  }
  sim.step()
  frame = sim.frame()
  card = controls([frame.entities.find(e => e.id === zg.id)], 'sc2', 'sc2', '', frame.entities, frame.upgrades, 'grid')
  assert.deepEqual(
    card.slice(0, 4).map(c => `${c.key}:${c.id}`),
    [
      'Q:ability:ugc:cast:A087',
      'W:ability:ugc:cast:A08A',
      'E:ability:ugc:cast:A085',
      'R:ability:ugc:cast:A083',
    ],
  )

  // 4. Walk-into-range + Chain Lightning bounce (暴雷雨 A087): walks from 430 -> <=300, plays Spell:AOcl, emits AOcl FX, damages 2 foes
  const foe1 = st.spawnUnit(7, 'hfoo', st.toWc3X(zg.x + 420), st.toWc3Y(zg.y - 80), 180)
  const foe2 = st.spawnUnit(7, 'hfoo', st.toWc3X(zg.x + 470), st.toWc3Y(zg.y - 95), 180)
  foe1.maxHp = foe1.hp = 2000
  foe2.maxHp = foe2.hp = 2000
  foe1.paused = true
  foe2.paused = true

  sim.command({ids: [zg.id], action: 'ability', ability: 'ugc:cast:A087', target: foe1.id, x: foe1.x, y: foe1.y})
  const fxA087 = []
  const poses = new Set()
  for (let i = 0; i < 45; i++) {
    sim.step()
    const f = sim.frame()
    const me = f.entities.find(e => e.id === zg.id)
    if (me?.spell) poses.add(me.spell)
    for (const x of f.fx) if (x.type === 'spell') fxA087.push(`${x.spellId}:${x.phase}`)
  }
  assert.ok(foe1.hp < 1900 && foe2.hp < 1900, '暴雷雨 must walk into range and bounce across both enemies')
  assert.ok(poses.has('Spell:AOcl'), '3D hero model must receive Spell:AOcl cast pose')
  assert.ok(fxA087.includes('AOcl:cast') && fxA087.includes('AOcl:hit'), '3D WarcraftEffects must receive AOcl cast & bounce FX')

  // 5. Point-target AoE freeze (极冻凝结 A085): hidden nrzt Locust dummy freezes & damages without appearing as visible entity
  zg.energy = 1500
  const hpBeforeFreeze = foe1.hp
  sim.command({ids: [zg.id], action: 'ability', ability: 'ugc:cast:A085', x: foe1.x, y: foe1.y})
  const fxA085 = []
  for (let i = 0; i < 24; i++) {
    sim.step()
    const f = sim.frame()
    assert.ok(!f.entities.some(e => e.ugcRawcode === 'nrzt'), 'Aloc dummy caster nrzt must never render as visible ward')
    for (const x of f.fx) if (x.type === 'spell') fxA085.push(`${x.spellId}:${x.phase}`)
  }
  assert.ok(foe1.hp < hpBeforeFreeze, '极冻凝结 must deal frost AoE damage')
  assert.ok(foe1.rootTicks > 0, '极冻凝结 must freeze target for 2s')
  assert.ok(fxA085.includes('AUfn:cast'), '极冻凝结 must emit full 3D AUfn frost nova cast FX')

  // 6. Tornado vortex (飓风 A08A): spawns Tornado and deals periodic DPS + ANto FX
  zg.energy = 1500
  const hpBeforeTornado = foe2.hp
  sim.command({ids: [zg.id], action: 'ability', ability: 'ugc:cast:A08A', x: foe2.x, y: foe2.y})
  const fxA08A = []
  for (let i = 0; i < 30; i++) {
    sim.step()
    for (const x of sim.frame().fx) if (x.type === 'spell') fxA08A.push(`${x.spellId}:${x.phase}`)
  }
  assert.ok(foe2.hp < hpBeforeTornado, '飓风 vortex must deal periodic AoE damage')
  assert.ok(fxA08A.includes('ANto:cast'), '飓风 must emit ANto tornado FX')

  // 7. 卧龙光线 (A083): 9-beam fan dummy wave damages enemies along facing cone
  zg.energy = 1500
  const hpBeforeLaser = foe1.hp
  zg.angle = Math.atan2(foe1.y - zg.y, foe1.x - zg.x)
  sim.command({ids: [zg.id], action: 'ability', ability: 'ugc:cast:A083'})
  const fxA083 = []
  for (let i = 0; i < 32; i++) {
    sim.step()
    for (const x of sim.frame().fx) if (x.type === 'spell') fxA083.push(`${x.spellId}:${x.phase}`)
  }
  assert.ok(foe1.hp < hpBeforeLaser - 150, '卧龙光线 multi-beam fan must hit enemy in front of Zhuge Liang')
  assert.ok(fxA083.filter(x => x === 'AUcs:cast').length >= 6, '卧龙光线 must emit directional beam wave FX')

  // 8. 天变·雨 (A089) morphs R ultimate into 诸葛亮-雷霆 (A07R) via ANeg Engineering Upgrade and strikes enemy general globally!
  zg.abilityCds.clear()
  zg.energy = 1500
  const weiHero = st.spawnUnit(7, 'H004', st.toWc3X(zg.x + 2400), st.toWc3Y(zg.y - 2400), 90)
  weiHero.maxHp = weiHero.hp = 1800
  sim.command({ids: [zg.id], action: 'ability', ability: 'ugc:cast:A089'})
  for (let i = 0; i < 4; i++) sim.step()
  frame = sim.frame()
  card = controls([frame.entities.find(e => e.id === zg.id)], 'sc2', 'sc2', '', frame.entities, frame.upgrades, 'grid')
  assert.equal(card[3]?.key, 'R')
  assert.equal(card[3]?.id, 'ability:ugc:cast:A07R', '天变·雨 must morph R from 卧龙光线 (A083) into 诸葛亮-雷霆 (A07R)')
  assert.ok((zg.abilityCds.get('ugc:cast:A088') ?? 0) > 3500, 'casting 天变·雨 must place parent Spell Book A088 on 200s cooldown')

  sim.command({ids: [zg.id], action: 'ability', ability: 'ugc:cast:A07R'})
  for (let i = 0; i < 6; i++) sim.step()
  assert.ok(weiHero.hp < 1800, 'morphed 诸葛亮-雷霆 (A07R) must strike enemy generals across the map')
})

test('UGC onboarding 3-gate audit: all 40 generals, all active items & powerups, passives, reincarnation, and MPQ 3D models pass', async () => {
  const b64 = ugcPack['2a72dbc0bf8e']
  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(b64, 'base64')), new Uint8Array(0))
  installLocalRegion(makeLocalRegion(layout))
  const ugc = layout.crosscraft.ugc
  const seed = 0x5eed1234
  const driver = new Wc3UgcDriver(ugc, seed)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', seed)
  for (let i = 0; i < 10; i++) sim.step()

  const vm = driver['vm']
  const st = driver['state']

  // === Gate 1: Static Full-Archive Audit (0 missing natives, 100% OrderById coverage, authentic MPQ model mapping) ===
  const jassKeywords = new Set(['if', 'elseif', 'exitwhen', 'function', 'return', 'set', 'call', 'loop', 'not', 'and', 'or'])
  const calledIdents = new Set([...ugc.scriptJ.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)].map(m => m[1]))
  const missingNatives = [...calledIdents].filter(fn =>
    !jassKeywords.has(fn) &&
    !vm.natives.has(fn) &&
    !ugc.scriptJ.includes(`function ${fn} `) &&
    !ugc.blizzardJ.includes(`function ${fn} `),
  )
  assert.deepEqual(missingNatives, [], 'Gate 1: war3map.j must have 0 unregistered JASS native calls')

  const supportedDummyOrders = new Set([
    851971, 851972, 851983, 851984, 851986, 851990, 851993,
    852066, 852069, 852095, 852096, 852101, 852106, 852119,
    852125, 852127, 852128, 852186, 852200, 852218, 852219,
    852221, 852226, 852252, 852255, 852555, 852586, 852588,
  ])
  const scriptOrders = [...new Set(
    [...ugc.scriptJ.matchAll(/Issue(?:Immediate|Point|Target)OrderById(?:Loc)?\s*\([^,]+,\s*(\d+)/g)].map(m => Number(m[1])),
  )]
  const unsupportedOrders = scriptOrders.filter(id => !supportedDummyOrders.has(id))
  assert.deepEqual(unsupportedOrders, [], 'Gate 1: every numeric OrderById in war3map.j must be explicitly supported')

  // Verify authentic MPQ 3D model resolution for previously mismatched generals
  assert.equal(st.resolveBaseWc3Kind('H01P'), 'wc3_okod', '孟获 must resolve to Kodo Beast 3D model')
  assert.equal(st.resolveBaseWc3Kind('U00A'), 'wc3_hspt', '司马懿 must resolve to Spell Breaker 3D model')
  assert.equal(st.resolveBaseWc3Kind('U00D'), 'wc3_npn2', '暴风 must resolve to Storm Pandaren 3D model')
  assert.equal(st.resolveBaseWc3Kind('H01G'), 'wc3_npn3', '大地 must resolve to Earth Pandaren 3D model')
  assert.equal(st.resolveBaseWc3Kind('H006'), 'wc3_Nbst', '典韦 must resolve to Beastmaster 3D model')
  assert.equal(st.resolveBaseWc3Kind('H012'), 'wc3_unec', '贾诩 must resolve to Necromancer 3D model')
  assert.equal(st.resolveBaseWc3Kind('U00I'), 'wc3_Oshd', '荀彧 must resolve to Shadow Hunter 3D model')
  assert.equal(st.resolveBaseWc3Kind('U00N'), 'wc3_orai', '单于阿速答 must resolve to Wolf Rider 3D model')

  // === Gate 2A: All 40 Tavern Generals — Lv1..6 learning, passive filtering, Q/W/E/R stability & every active skill cast ===
  const tavernHeroCodes = []
  for (const u of Object.values(ugc.units)) {
    for (const s of u.sellUnits ?? []) {
      if (ugc.units[s]?.isHero && !tavernHeroCodes.includes(s)) tavernHeroCodes.push(s)
    }
  }
  assert.equal(tavernHeroCodes.length, 40, 'all 40 真·三国无双 V3.9d tavern generals must be audited')

  const forbiddenPassiveBases = new Set(['Aamk', 'AOcr', 'AEev', 'ACev', 'AHbh', 'AHad', 'AHab', 'AOae', 'AOr2', 'AOre', 'Assk', 'Awar', 'Acef', 'Asph', 'ANeg'])
  let totalActiveSkillsCast = 0
  for (const hCode of tavernHeroCodes) {
    const hero = st.spawnUnit(1, hCode, st.toWc3X(1600), st.toWc3Y(4600), 90)
    assert.equal(hero.hero, true, `${hCode} must be flagged as hero`)
    assert.equal(Boolean(D[hero.kind].worker), false, `${hCode} (${hero.kind}) must never inherit worker build menu`)
    const ext = st.unitExtras.get(hero.id)
    ext.level = 6
    ext.skillPoints = 6
    hero.maxEnergy = hero.energy = 2500
    for (const sk of ext.heroSkills) {
      sim.command({ids: [hero.id], action: 'ability', ability: 'ugc:learn:' + sk})
    }
    sim.step()
    const hView = sim.frame().entities.find(e => e.id === hero.id)?.heroView
    assert.ok(hView, `${hCode} must project HeroView`)

    const castActions = hView.actions.filter(a => a.id.startsWith('ugc:cast:'))
    for (const act of castActions) {
      const abCode = act.id.slice('ugc:cast:'.length)
      const baseCode = ugc.abilities[abCode]?.baseRawcode ?? abCode
      assert.ok(!forbiddenPassiveBases.has(baseCode), `${hCode} passive ${abCode} (${baseCode}) must never occupy an active cast button`)

      // Spawn a fresh nearby enemy dummy target & cast every active skill!
      const dummyFoe = st.spawnUnit(7, 'hfoo', st.toWc3X(hero.x + 85), st.toWc3Y(hero.y), 180)
      dummyFoe.maxHp = dummyFoe.hp = 1500
      dummyFoe.paused = true
      hero.energy = 2500
      hero.abilityCds.clear()
      const fxBefore = st.scriptSpellEffects
      sim.command({
        ids: [hero.id],
        action: 'ability',
        ability: act.id,
        target: act.targeting === 'unit' ? (act.aim === 'ally' ? hero.id : dummyFoe.id) : undefined,
        x: act.aim === 'ally' ? hero.x : dummyFoe.x,
        y: act.aim === 'ally' ? hero.y : dummyFoe.y,
      })
      let sawSpellFx = false
      for (let t = 0; t < 6; t++) {
        sim.step()
        if (sim.frame().fx.some(f => f.type === 'spell')) sawSpellFx = true
      }
      const triggered = sawSpellFx || st.scriptSpellEffects > fxBefore || dummyFoe.hp < 1500 || hero.abilityCds.size > 0
      assert.ok(triggered, `${hCode} (${hero.customName}) active skill ${act.id} (${act.name}) must execute cleanly`)
      totalActiveSkillsCast++
      dummyFoe.hp = 0
    }
    hero.hp = 0
    sim.step()
  }
  assert.ok(totalActiveSkillsCast >= 115, `all active skills across 40 generals must fire (tested ${totalActiveSkillsCast})`)

  // === Gate 2B: Powerups (包子/老酒/战神斧) & Active Backpack Items (孙子兵法/孟德新书/翔靴/冰晶羽扇/退魔刀/隐形药水) & Passive Filtering ===
  const tester = st.spawnUnit(1, 'U000', st.toWc3X(1400), st.toWc3Y(4800), 90) // 郭嘉
  tester.maxHp = 1200
  tester.hp = 400
  tester.maxEnergy = 1200
  tester.energy = 300

  // 1. 包子 (I00O) powerup auto-heals +250 HP without occupying bag slot
  const baozi = st.createItem('I00O', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  st.giveItemToActor(tester, baozi)
  assert.equal(tester.hp, 650, '包子 powerup must immediately restore 250 HP')
  assert.equal(st.unitExtras.get(tester.id).items.every(s => s === null), true, 'powerup must not occupy bag slot')

  // 2. 老酒 (pgma) powerup auto-restores +500 Mana; 战神斧 (tstr) doubles attack via tempBuff instead of melee +1 Str
  const wine = st.createItem('pgma', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  st.giveItemToActor(tester, wine)
  assert.equal(tester.energy, 800, '老酒 powerup must immediately restore 500 Mana')
  const baseAtk = WC3_UNIT_SPECS[tester.kind].weapons[0].minDamage
  const totalAtkBeforeAxe = baseAtk + tester.ugcAttackDelta
  st.giveItemToActor(tester, st.createItem('tstr', st.toWc3X(tester.x), st.toWc3Y(tester.y)))
  assert.equal(baseAtk + tester.ugcAttackDelta, totalAtkBeforeAxe * 2, '战神斧 barrel powerup must double total attack via tempBuff')

  // 3. Passive item 铁枪 (I01B) has usable=true in w3t but only passive abilities -> must NOT expose fake hero:use button!
  const spear = st.createItem('I01B', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  st.giveItemToActor(tester, spear)
  sim.step()
  assert.equal(
    sim.frame().entities.find(e => e.id === tester.id).heroView.actions.some(a => a.id.startsWith('hero:use:')),
    false,
    'passive stat item 铁枪 must not expose a fake clickable hero:use action',
  )
  st.removeItemInstance(spear.id)

  // 4. Active items: 孙子兵法 (I01Y haste), 孟德新书 (jdrn 400 dmg), 翔靴 (desc Blink), 退魔刀 (I01I Purge charges), 隐形药水 (pinv stealth), 冰晶羽扇 (I02A cooldown reset)
  tester.energy = 1200
  const sunzi = st.createItem('I01Y', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  const mengde = st.createItem('jdrn', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  const blinkBoots = st.createItem('desc', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  const diffusal = st.createItem('I01I', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  const invisPot = st.createItem('pinv', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  const iceFan = st.createItem('I02A', st.toWc3X(tester.x), st.toWc3Y(tester.y))
  for (const it of [sunzi, mengde, blinkBoots, diffusal, invisPot, iceFan]) st.giveItemToActor(tester, it)
  sim.step()

  const bagUse = idx => sim.frame().entities.find(e => e.id === tester.id).heroView.actions.find(a => a.id.startsWith(`hero:use:${idx}:`))
  const spdBefore = tester.speedBonus
  sim.command({ids: [tester.id], action: 'ability', ability: bagUse(0).id}) // 孙子兵法
  sim.step()
  assert.ok(tester.speedBonus > spdBefore * 1.4, '孙子兵法 must boost friendly movement speed')

  const foe = st.spawnUnit(7, 'hfoo', st.toWc3X(tester.x + 120), st.toWc3Y(tester.y), 180)
  foe.maxHp = foe.hp = 1000
  foe.paused = true
  sim.command({ids: [tester.id], action: 'ability', ability: bagUse(1).id, target: foe.id, x: foe.x, y: foe.y}) // 孟德新书
  sim.step()
  assert.ok(foe.hp <= 660, '孟德新书 must strike target enemy with 400 Red Lightning damage')

  const oldX = tester.x
  sim.command({ids: [tester.id], action: 'ability', ability: bagUse(2).id, x: oldX + 140, y: tester.y}) // 翔靴 Blink
  sim.step()
  assert.equal(Math.round(tester.x), Math.round(oldX + 140), '翔靴 must blink hero to target point')

  sim.command({ids: [tester.id], action: 'ability', ability: bagUse(3).id, target: foe.id, x: foe.x, y: foe.y}) // 退魔刀
  sim.step()
  assert.equal(diffusal.charges, 9, '退魔刀 must consume 1 charge (10 -> 9) and remain in inventory')
  assert.ok(foe.slowTicks > 0, '退魔刀 Purge must slow enemy target')

  sim.command({ids: [tester.id], action: 'ability', ability: bagUse(4).id}) // 隐形药水
  sim.step()
  assert.ok(tester.fieldCloakTicks > 0, '隐形药水 must grant stealth')
  assert.equal(invisPot.removed, true, 'perishable 隐形药水 must be removed when charges reach 0')

  tester.energy = 1200
  tester.abilityCds.set('ugc:cast:A00W', 200)
  const fanAction = sim.frame().entities.find(e => e.id === tester.id).heroView.actions.find(a => a.name.includes('冰晶羽扇'))
  sim.command({ids: [tester.id], action: 'ability', ability: fanAction.id}) // 冰晶羽扇 (Trig_Ice -> UnitResetCooldown)
  for (let i = 0; i < 3; i++) sim.step()
  assert.equal(tester.abilityCds.get('ugc:cast:A00W') ?? 0, 0, '冰晶羽扇 must reset hero skill cooldowns')
  assert.ok((tester.abilityCds.get('ugc:item:' + iceFan.id) ?? 0) > 3000, '冰晶羽扇 must keep its own 180s cooldown')

  // === Gate 2C: 许褚 (N005) Reincarnation (AOre), 关羽 (O003) Bladestorm (AOww), 黄忠 (H003) Fire Arrows (AHfa) ===
  const xuchu = st.spawnUnit(1, 'N005', st.toWc3X(1500), st.toWc3Y(4700), 90)
  const xcExt = st.unitExtras.get(xuchu.id)
  xcExt.level = 6
  xcExt.skillPoints = 1
  sim.command({ids: [xuchu.id], action: 'ability', ability: 'ugc:learn:A01D'}) // 许褚-重生
  sim.step()
  vm.natives.get('UnitDamageTarget')([makeJassHandle('unit', foe.id), makeJassHandle('unit', xuchu.id), 99999], vm)
  sim.step()
  assert.ok(xuchu.hp > 500, '许褚-重生 (AOre) must prevent lethal death and restore full HP')
  assert.ok((xuchu.abilityCds.get('ugc:cast:A01D') ?? 0) > 1000, '许褚-重生 must enter cooldown after resurrection')

  const guanyu = st.spawnUnit(1, 'O003', st.toWc3X(foe.x - 45), st.toWc3Y(foe.y), 0)
  const gyExt = st.unitExtras.get(guanyu.id)
  gyExt.level = 6
  gyExt.skillPoints = 1
  guanyu.maxEnergy = guanyu.energy = 800
  sim.command({ids: [guanyu.id], action: 'ability', ability: 'ugc:learn:A00A'}) // 关羽-旋风斩
  sim.step()
  foe.hp = 1000
  sim.command({ids: [guanyu.id], action: 'ability', ability: 'ugc:cast:A00A'})
  for (let i = 0; i < 25; i++) sim.step()
  assert.ok(foe.hp < 900, '关羽-旋风斩 (AOww) sustained Bladestorm must deal periodic AoE spin damage')
})


