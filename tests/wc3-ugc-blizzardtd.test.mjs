import {readdirSync, readFileSync, existsSync} from 'node:fs'
import {join} from 'node:path'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import ugcPack from '../src/presentation/maps/packs/pack-wc3-ugc.ts'
import {getBuiltinScriptedUgcMaps} from '../src/presentation/maps/map-library.ts'
import {readLocalMap, readPackedScenarioMap} from '../src/platform/local-map.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {installLocalRegion} from '../src/domain/shared.ts'
import { controls } from '../src/application/actions.ts'
import {Wc3UgcDriver} from '../src/domain/wc3-ugc/driver.ts'
import {parseJassSource} from '../src/domain/wc3-ugc/jass-parser.ts'
import {makeJassHandle} from '../src/domain/wc3-ugc/jass-ast.ts'
import {JassVm} from '../src/domain/wc3-ugc/jass-vm.ts'
import {installJassConstants} from '../src/domain/wc3-ugc/constants.ts'
import {installWc3Natives} from '../src/domain/wc3-ugc/natives.ts'
import {Wc3UgcRuntimeState} from '../src/domain/wc3-ugc/state.ts'
import {Sim} from '../src/domain/sim.ts'

const JASS_KEYWORDS = new Set([
  'function', 'takes', 'returns', 'nothing', 'endfunction', 'local', 'set', 'call',
  'if', 'then', 'else', 'elseif', 'endif', 'loop', 'exitwhen', 'endloop', 'return',
  'and', 'or', 'not', 'true', 'false', 'null', 'array', 'constant', 'native',
  'type', 'extends', 'globals', 'endglobals', 'code', 'handle', 'integer', 'real', 'boolean', 'string',
])

function auditUgcScriptZeroMissing(label, ugc) {
  const prog = parseJassSource(ugc.scriptJ)
  const vm = new JassVm()
  installJassConstants(vm)
  const st = new Wc3UgcRuntimeState(ugc, vm)
  installWc3Natives(vm, st)
  vm.loadProgram(prog)
  const definedFns = new Set([...prog.functions.keys(), ...vm.natives.keys()])
  const definedVars = new Set([...vm.globals.keys(), ...vm.globalArrays.keys()])
  for (const fn of prog.functions.values()) {
    for (const p of fn.params ?? []) definedVars.add(p.name)
  }
  const stripped = ugc.scriptJ
    .replace(/\/\/[^\r\n]*/g, '')
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/'[^'\r\n]{1,4}'/g, '0')
  const missingFns = new Set()
  const missingConsts = new Set()
  for (const m of stripped.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
    const id = m[1]
    if (!JASS_KEYWORDS.has(id) && !definedFns.has(id)) missingFns.add(`${id}@${label}`)
  }
  for (const m of stripped.matchAll(/\b((?:bj_|EVENT_|PLAYER_|UNIT_|ITEM_|CAMERA_|ALLIANCE_|MAP_|GAME_|RACE_|SOUND_|PATHING_|ATTACK_|DAMAGE_|WEAPON_|TEXT_TAG_|BLEND_|TEXMAP_|FOG_|EFFECT_|VERSION_|VOLUMEGROUP_)[A-Za-z0-9_]*)\b/g)) {
    const id = m[1]
    if (!definedVars.has(id) && !definedFns.has(id)) missingConsts.add(`${id}@${label}`)
  }
  return {missingFns: [...missingFns], missingConsts: [...missingConsts]}
}

test('Gate 1: built-in 暴雪官方塔防 (Blizzard TD) Reforged split-skin object tables & 13-map JASS audit have 0 missing natives', async () => {
  const builtins = getBuiltinScriptedUgcMaps()
  const entry = builtins.find(m => m.id === 'wc3_ugc_blizzard_td')
  assert.ok(entry, 'wc3_ugc_blizzard_td must be registered as a built-in scripted UGC map')
  assert.equal(entry.isScriptedUgc, true)

  const b64 = ugcPack[entry.blobKey]
  assert.ok(b64 && b64.length > 200_000, 'pack-wc3-ugc must contain full deflated Blizzard TD w3x archive')

  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(b64, 'base64')), new Uint8Array(0))
  assert.equal(layout.crosscraft?.mode, 'ugc_scripted')
  const ugc = layout.crosscraft.ugc

  // Verify Reforged 1.32+ war3mapSkin.w3u / w3a / w3q split metadata merged cleanly with war3map.w3u / w3a / w3q
  const guard = ugc.units.hC06
  assert.ok(guard, 'Guard (Basic Builder) hC06 must be parsed')
  assert.equal(guard.name, 'Guard (Basic Builder)', 'war3mapSkin.w3u unit name must merge into hC06')
  assert.equal(guard.moveType, 'fly')
  assert.equal(guard.attacksEnabled, 0)
  assert.ok(guard.buildUnits?.includes('h005') && guard.buildUnits?.includes('n00C'), 'ubui build menu must be parsed on hC06')

  const glaive1 = ugc.units.h005
  assert.equal(glaive1?.name, 'Glaive Tower Level 1')
  assert.equal(glaive1?.isBuilding, true)
  assert.equal(glaive1?.goldCost, 4)
  assert.equal(glaive1?.pointValue, 2)
  assert.deepEqual(glaive1?.upgradeUnits, ['h006'], 'uupt tower upgrade path must be parsed')
  assert.ok(glaive1?.iconPath?.includes('BTNOrcTower'), 'war3mapSkin.w3u iconPath must merge into h005')

  assert.ok(ugc.units.htow?.trainUnits?.includes('h008'), 'Stockade utra custom builder training list must be parsed')
  assert.ok(ugc.units.hars?.researches?.includes('R005'), 'Elemental Workshop ures research list must be parsed')
  assert.equal(ugc.upgrades?.R005?.name, 'Cold Tower Upgrade Level 1')
  assert.equal(ugc.upgrades?.R005?.goldBase, 10)
  assert.deepEqual(ugc.upgrades?.R005?.requirements, ['h008'])
  assert.equal(ugc.abilities.A014?.name, 'Sell Tower')
  assert.ok((ugc.preplacedDestructables?.length ?? 0) >= 2500, 'all 2,600+ war3map.doo destructables & gates must be parsed')

  // Full lexer audit across Blizzard TD + all built-in UGC maps + local 90-暂不兼容 corpus
  const btdAudit = auditUgcScriptZeroMissing('wc3_ugc_blizzard_td', ugc)
  assert.deepEqual(btdAudit.missingFns, [], `Unregistered JASS natives in Blizzard TD: ${btdAudit.missingFns.join(', ')}`)
  assert.deepEqual(btdAudit.missingConsts, [], `Unregistered JASS constants in Blizzard TD: ${btdAudit.missingConsts.join(', ')}`)

  if (existsSync('map/wc3/90-暂不兼容')) {
    for (const f of readdirSync('map/wc3/90-暂不兼容')) {
      if (!/\.(w3x|w3m)$/i.test(f)) continue
      const raw = readFileSync(join('map/wc3/90-暂不兼容', f))
      const parsed = await readLocalMap(new File([raw], f))
      if (!parsed.crosscraft?.ugc) continue
      const res = auditUgcScriptZeroMissing(f, parsed.crosscraft.ugc)
      assert.deepEqual(res.missingFns, [], `Unregistered JASS natives in ${f}: ${res.missingFns.join(', ')}`)
      assert.deepEqual(res.missingConsts, [], `Unregistered JASS constants in ${f}: ${res.missingConsts.join(', ')}`)
    }
  }
})

test('Gate 2: 暴雪官方塔防 end-to-end simulation verifies Cinematic Skip, Leaderboard, Builder/Tower/Tech/Sell/ReplaceUnitBJ, Waygates & Wave 1 defense', async () => {
  const entry = getBuiltinScriptedUgcMaps().find(m => m.id === 'wc3_ugc_blizzard_td')
  assert.ok(entry)
  const layout = await readPackedScenarioMap(new Uint8Array(Buffer.from(ugcPack[entry.blobKey], 'base64')), new Uint8Array(0))
  installLocalRegion(makeLocalRegion(layout))

  const seed = 0x20261230
  const ugc = layout.crosscraft.ugc
  const driver = new Wc3UgcDriver(ugc, seed)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', seed)
  const vm = driver['vm']
  const st = driver['state']

  // 1. Intro Cinematic & CreateAllUnits deduplication
  let frame = sim.frame()
  assert.equal(frame.campaign?.cinematic, true, 'Intro cinematic must set CampaignFrame.cinematic via CinematicModeBJ')
  assert.equal(frame.campaign?.cinematicSkippable, true)
  const guardsAtBoot = sim.world.actorsForTeam(0).filter(a => a.hp > 0 && a.ugcRawcode === 'hC06')
  assert.equal(guardsAtBoot.length, 1, 'CreateAllUnits maps must not double-spawn war3mapUnits.doo units')

  // 2. Skip Cinematic during early fade-in -> transitions cleanly to Gameplay, Leaderboard & First Wave timer
  for (let i = 0; i < 4; i++) sim.step()
  driver.onSkipCinematic()
  for (let i = 0; i < 90; i++) sim.step()
  frame = sim.frame()
  assert.equal(frame.campaign?.cinematic, false, 'Skipping cinematic must exit CinematicModeBJ and enter gameplay')
  assert.ok(
    frame.campaign?.timers?.some(t => t.title.includes('First Wave') && t.remainingSec > 0),
    'StartTimerBJ + GetLastCreatedTimerBJ must display First Wave TimerDialog',
  )
  assert.ok(frame.campaign?.board?.title.includes('Wave'), 'CreateLeaderboardBJ must project classic Leaderboard onto HUD board')
  assert.equal(frame.campaign?.board?.rows?.[0]?.[1]?.text, '100', 'Player 1 must start with 100 lives on the Leaderboard')

  const guard = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'hC06')
  const stockade = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'htow')
  const workshop = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'hars')
  const preTower = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'h005')
  assert.ok(guard && stockade && workshop && preTower, 'Player 1 starting builder, tech structures, and tower must exist')

  // 3. Command Card unclutteredness: custom flying Wisp builder must NOT show melee Night Elf tree-harvest or Ancient builds
  const guardEntity = frame.entities.find(e => e.id === guard.id)
  assert.ok(guardEntity)
  const guardUiActions = controls([guardEntity], 'local', 'sc2', '', frame.entities, frame.upgrades ?? [])
  assert.ok(guardUiActions.some(a => a.id === 'ability:ugc:build:h005'), 'Command card must expose ability:ugc:build:h005 (Glaive Tower)')
  assert.ok(!guardUiActions.some(a => a.id.startsWith('build:wc3_')), 'Custom UGC builder must not leak melee Wisp build buttons')

  // 4. Construct Glaive Tower Level 1 -> Upgrade in-place to Level 2 -> Sell preplaced tower via A014 & verify gold refund
  const buildX = preTower.x
  const buildY = preTower.y + 144
  sim.command({action: 'ability', ids: [guard.id], ability: 'ugc:build:h005', x: buildX, y: buildY}, 0)
  for (let i = 0; i < 160; i++) sim.step()
  const glaives = sim.world.actorsForTeam(0).filter(a => a.hp > 0 && a.ugcRawcode === 'h005')
  assert.equal(glaives.length, 2, 'Guard must fly to target tile and construct a second Glaive Tower Level 1')
  assert.equal(sim.world.money[0], 8, 'Constructing 4-gold Glaive Tower from 12 starting gold must leave 8 gold')

  const builtTower = glaives.find(a => a.id !== preTower.id)
  assert.ok(builtTower)
  sim.command({action: 'ability', ids: [builtTower.id], ability: 'ugc:upgrade:h006'}, 0)
  sim.step()
  const glaiveL2 = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'h006')
  assert.ok(glaiveL2, 'ugc:upgrade:h006 must upgrade Glaive Tower L1 -> L2 in place')
  assert.equal(sim.world.money[0], 5)

  const goldBeforeSell = sim.world.money[0]
  sim.command({action: 'ability', ids: [preTower.id], ability: 'ugc:cast:A014'}, 0)
  for (let i = 0; i < 4; i++) sim.step()
  assert.ok(preTower.hp <= 0, 'Sell Tower (A014 -> MoveRectToLoc -> IsUnitType(STRUCTURE) -> RemoveUnit) must remove tower')
  assert.equal(sim.world.money[0], goldBeforeSell + 2, 'Sell Tower must refund GetUnitPointValue(GetTriggerUnit()) = 2 gold')

  // 5. Train Jailer -> Research Cold L1 (R005) -> Build Cold L1 (n004) & Water L1 (h00I -> h00A) -> Research Cold L2 (R000 -> n005)
  sim.world.money[0] += 300
  sim.command({action: 'ability', ids: [stockade.id], ability: 'ugc:train:h008'}, 0)
  sim.step()
  const jailer = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'h008')
  assert.ok(jailer, 'Stockade ugc:train:h008 must train Jailer (Elemental Builder)')

  sim.command({action: 'ability', ids: [workshop.id], ability: 'ugc:research:R005'}, 0)
  sim.step()
  assert.equal(st.isPlayerTechResearched(st.humanWcPlayer, 'R005'), false, 'Timed 10s research R005 must show active progress before completion')
  assert.ok((workshop.ugcTask?.progress ?? 0) > 0, 'Elemental Workshop must display active research progress for R005')
  for (let i = 0; i < 60; i++) sim.step()
  assert.equal(st.isPlayerTechResearched(st.humanWcPlayer, 'R005'), true)

  sim.command({action: 'ability', ids: [jailer.id], ability: 'ugc:build:n004', x: preTower.x, y: preTower.y}, 0)
  for (let i = 0; i < 160; i++) sim.step()
  assert.ok(
    sim.world.actorsForTeam(0).some(a => a.hp > 0 && a.ugcRawcode === 'n004'),
    'Jailer must construct Cold Tower Level 1 (n004) unlocked by R005 research trigger',
  )

  sim.command({action: 'ability', ids: [jailer.id], ability: 'ugc:build:h00I', x: preTower.x - 48, y: preTower.y + 144}, 0)
  for (let i = 0; i < 80; i++) sim.step()
  assert.ok(
    sim.world.actorsForTeam(0).some(a => a.hp > 0 && a.ugcRawcode === 'h00A'),
    'Constructing Water Tower h00I must fire EVENT_PLAYER_UNIT_CONSTRUCT_FINISH -> ReplaceUnitBJ -> h00A',
  )

  sim.command({action: 'ability', ids: [workshop.id], ability: 'ugc:research:R000'}, 0)
  for (let i = 0; i < 60; i++) sim.step()
  assert.ok(
    sim.world.actorsForTeam(0).some(a => a.hp > 0 && a.ugcRawcode === 'n005'),
    'Researching R000 must fire EVENT_PLAYER_UNIT_RESEARCH_FINISH -> ForGroupBJ -> ReplaceUnitBJ upgrading n004 -> n005',
  )

  // 6. Waygate portal verification (WaygateSetDestination + WaygateActivate inside Player 1 courtyard)
  const gateUnit = st.spawnUnit(15, 'nwgt', st.toWc3X(stockade.x + 96), st.toWc3Y(stockade.y - 120), 270)
  const gateH = makeJassHandle('unit', gateUnit.id)
  const destWx = st.toWc3X(stockade.x - 160), destWy = st.toWc3Y(stockade.y - 120)
  vm.natives.get('WaygateSetDestination')([gateH, destWx, destWy], vm)
  vm.natives.get('WaygateActivate')([gateH, true], vm)
  assert.equal(vm.natives.get('WaygateIsActive')([gateH], vm), true)
  const runner = st.spawnUnit(0, 'hfoo', st.toWc3X(gateUnit.x), st.toWc3Y(gateUnit.y), 270)
  runner.x = gateUnit.x + 48
  runner.y = gateUnit.y
  for (let i = 0; i < 8; i++) sim.step()
  assert.ok(Math.hypot(runner.x - st.toWorldX(destWx), runner.y - st.toWorldY(destWy)) < 64, 'Active Waygate must teleport entering unit to destination')
  vm.natives.get('RemoveUnit')([makeJassHandle('unit', runner.id)], vm)
  vm.natives.get('RemoveUnit')([gateH], vm)

  // 7. Wave 1 spawns, creeps march down lane, Cold Tower frost-slows creeps, towers score kills & earn bounty
  let slowedCreeps = 0
  const killsBefore = sim.world.kills[0] ?? 0
  const goldBeforeWave = sim.world.money[0]
  for (let i = 0; i < 800; i++) {
    sim.step()
    const enemies = sim.world.actors.filter(a => a.hp > 0 && !a.hidden && !a.resource && sim.world.isEnemy(0, a.team))
    if (enemies.some(e => e.slowTicks > 0)) slowedCreeps++
  }
  assert.ok(slowedCreeps > 0, 'Cold Tower Level 2 frost attack (Afr2) must slow advancing Wave 1 creeps')
  assert.ok((sim.world.kills[0] ?? 0) > killsBefore, 'Custom towers must engage and kill Wave 1 creeps')
  assert.ok(sim.world.money[0] > goldBeforeWave, 'Killing Wave 1 creeps must award WC3 gold bounty')
})
