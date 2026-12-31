import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dirname, join} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {inflateRawSync} from 'node:zlib'
import {getBuiltinScriptedUgcMaps, formatMapSummary, isPackInstalled} from '../src/presentation/maps/map-library.ts'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {D, installLocalRegion} from '../src/domain/shared.ts'
import {parseJassSource} from '../src/domain/wc3-ugc/jass-parser.ts'
import {JassVm} from '../src/domain/wc3-ugc/jass-vm.ts'
import {installJassConstants} from '../src/domain/wc3-ugc/constants.ts'
import {initBlizzardGlobals, installWc3Natives} from '../src/domain/wc3-ugc/natives.ts'
import {Wc3UgcRuntimeState} from '../src/domain/wc3-ugc/state.ts'
import {Wc3UgcDriver} from '../src/domain/wc3-ugc/driver.ts'
import {Sim} from '../src/domain/sim.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function auditZeroMissingJass(ugc) {
  const prog = parseJassSource(ugc.scriptJ)
  const vm = new JassVm()
  installJassConstants(vm)
  const st = new Wc3UgcRuntimeState(ugc, vm)
  installWc3Natives(vm, st)
  initBlizzardGlobals(vm, st)
  for (const pd of ugc.preplacedDestructables ?? []) {
    if (pd.creationNumber !== undefined && pd.creationNumber >= 0) {
      vm.setGlobal(`gg_dest_${pd.rawcode}_${String(pd.creationNumber).padStart(4, '0')}`, null, 'destructable')
    }
  }
  for (const u of ugc.preplacedUnits ?? []) {
    if (u.creationNumber !== undefined && u.creationNumber >= 0) {
      vm.setGlobal(`gg_unit_${u.rawcode}_${String(u.creationNumber).padStart(4, '0')}`, null, 'unit')
    }
  }
  vm.resetOpBudget(10_000_000)
  vm.loadProgram(prog)

  const globalNames = new Set(prog.globals.map(g => g.name))
  const missingCalls = new Set()
  const missingVars = new Set()

  const walkExpr = (e, locals) => {
    if (!e) return
    if (e.op === 'call') {
      if (!prog.functions.has(e.name) && !vm.natives.has(e.name)) missingCalls.add(e.name)
      for (const a of e.args) walkExpr(a, locals)
    } else if (e.op === 'code') {
      if (!prog.functions.has(e.fnName) && !vm.natives.has(e.fnName)) missingCalls.add(e.fnName)
    } else if (e.op === 'var' || e.op === 'index') {
      if (!locals.has(e.name) && !globalNames.has(e.name) && !vm.globals.has(e.name) && !vm.globalArrays.has(e.name)) {
        missingVars.add(e.name)
      }
      if (e.op === 'index') walkExpr(e.index, locals)
    } else if (e.op === 'unary') {
      walkExpr(e.arg, locals)
    } else if (e.op === 'binary') {
      walkExpr(e.left, locals)
      walkExpr(e.right, locals)
    }
  }

  const walkStmts = (list, locals) => {
    for (const s of list ?? []) {
      if (s.kind === 'local') {
        locals.add(s.name)
        walkExpr(s.init, locals)
      } else if (s.kind === 'set' || s.kind === 'set_index') {
        if (!locals.has(s.name) && !globalNames.has(s.name) && !vm.globals.has(s.name) && !vm.globalArrays.has(s.name)) {
          missingVars.add(s.name)
        }
        if (s.kind === 'set_index') walkExpr(s.index, locals)
        walkExpr(s.value, locals)
      } else if (s.kind === 'call') {
        if (!prog.functions.has(s.name) && !vm.natives.has(s.name)) missingCalls.add(s.name)
        for (const a of s.args) walkExpr(a, locals)
      } else if (s.kind === 'if') {
        for (const b of s.branches) {
          walkExpr(b.cond, locals)
          walkStmts(b.body, locals)
        }
        if (s.elseBody) walkStmts(s.elseBody, locals)
      } else if (s.kind === 'loop') {
        walkStmts(s.body, locals)
      } else if (s.kind === 'exitwhen') {
        walkExpr(s.cond, locals)
      } else if (s.kind === 'return') {
        walkExpr(s.value, locals)
      }
    }
  }

  for (const g of prog.globals) walkExpr(g.init, new Set())
  for (const fn of prog.functions.values()) {
    walkStmts(fn.body, new Set(fn.params.map(p => p.name)))
  }

  return {
    missingCalls: [...missingCalls],
    missingVars: [...missingVars],
  }
}

test('100+ Built-in WC3 UGC Maps: sharded pack registration, zero missing JASS symbols across all 104 maps, and cross-genre 20Hz live boot', async () => {
  const builtins = getBuiltinScriptedUgcMaps()
  assert.ok(
    builtins.length >= 104,
    `expected at least 104 built-in scripted UGC maps (3 flagship + 101 newly integrated), got ${builtins.length}`,
  )

  const seenIds = new Set()
  const seenShas = new Set()
  const shardCache = new Map()

  const loadShard = async chunkFile => {
    let mod = shardCache.get(chunkFile)
    if (!mod) {
      const tsRel = chunkFile.replace(/\.js$/, '.ts')
      const absTs = join(ROOT, 'src', tsRel)
      mod = (await import(pathToFileURL(absTs).href)).default
      shardCache.set(chunkFile, mod)
    }
    return mod
  }

  // Verify flagship 3 remain in Shard 0 (`presentation/maps/packs/pack-wc3-ugc.js`)
  for (const flagshipId of ['wc3_ugc_zhensan_39d', 'wc3_ugc_jiange_25', 'wc3_ugc_blizzard_td']) {
    const fEntry = builtins.find(m => m.id === flagshipId)
    assert.ok(fEntry, `missing flagship built-in UGC map ${flagshipId}`)
    assert.equal(fEntry.chunkFile, 'presentation/maps/packs/pack-wc3-ugc.js')
  }

  // Gate 1 across ALL 103+ built-in UGC maps + Gate 2 across sampled shards
  let dynamicChecked = 0
  const sampledShards = new Set()

  for (const entry of builtins) {
    assert.equal(entry.isScriptedUgc, true)
    assert.equal(isPackInstalled(entry.packId), true)
    assert.ok(!seenIds.has(entry.id), `duplicate built-in UGC map id: ${entry.id}`)
    assert.ok(!seenShas.has(entry.sha12), `duplicate built-in UGC map sha12 on ${entry.id}: ${entry.sha12}`)
    seenIds.add(entry.id)
    seenShas.add(entry.sha12)

    const summary = formatMapSummary(entry)
    assert.ok(summary.includes('随端内置 UGC'), `unexpected summary for ${entry.id}: ${summary}`)
    if (!/三国|蜀|魏/.test(`${entry.title} ${entry.era}`)) {
      assert.ok(!summary.includes('三国武将'), `non-3K map ${entry.id} summary must not say 三国武将: ${summary}`)
    }

    const shard = await loadShard(entry.chunkFile)
    const b64 = shard[entry.blobKey]
    assert.ok(b64 && b64.length > 5_000, `missing deflated payload for ${entry.id} in ${entry.chunkFile}`)

    const rawBytes = new Uint8Array(inflateRawSync(Buffer.from(b64, 'base64')))
    const layout = await readWarcraftLayout(rawBytes)
    assert.equal(layout.crosscraft?.mode, 'ugc_scripted', `${entry.id} must decode as ugc_scripted`)
    const ugc = layout.crosscraft.ugc
    assert.ok(ugc?.scriptJ?.length > 100, `${entry.id} missing war3map.j`)

    const audit = auditZeroMissingJass(ugc)
    assert.deepEqual(audit.missingCalls, [], `${entry.id} (${entry.title}) has missing JASS calls`)
    assert.deepEqual(audit.missingVars, [], `${entry.id} (${entry.title}) has missing JASS vars`)

    // Run 60-tick 20Hz live simulation on at least one map from every lazy shard (>= 25 maps across all genres)
    if (!sampledShards.has(entry.chunkFile) && entry.chunkFile !== 'presentation/maps/packs/pack-wc3-ugc.js') {
      sampledShards.add(entry.chunkFile)
      installLocalRegion(makeLocalRegion(layout))
      const driver = new Wc3UgcDriver(ugc, 0x5eed1234)
      const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', 0x5eed1234)
      for (let t = 0; t < 60; t++) sim.step()
      assert.deepEqual(driver['vm'].runtimeErrors, [], `${entry.id} emitted JASS VM runtime errors`)
      dynamicChecked++
    }
  }

  assert.ok(shardCache.size >= 15, `expected sharded pack-wc3-ugc chunks, got ${shardCache.size}`)
  assert.ok(dynamicChecked >= 14, `expected dynamic 20Hz simulation across all new shards, ran ${dynamicChecked}`)
})

test('Built-in 《华理小偷 TD》 (wc3_ugc_101_huali_td): end-to-end 小学训练强盗、助教多重箭掠夺偷钱、点金术、升阶华东理工大学与清波自动进关', async () => {
  const entry = getBuiltinScriptedUgcMaps().find(m => m.id === 'wc3_ugc_101_huali_td')
  assert.ok(entry, 'wc3_ugc_101_huali_td must be registered in built-in scripted UGC catalog')

  const shardPath = join(ROOT, 'src', entry.chunkFile.replace(/\.js$/, '.ts'))
  const shard = (await import(pathToFileURL(shardPath).href)).default
  const rawBytes = new Uint8Array(inflateRawSync(Buffer.from(shard[entry.blobKey], 'base64')))
  const layout = await readWarcraftLayout(rawBytes)
  const ugc = layout.crosscraft.ugc
  assert.ok(ugc)

  installLocalRegion(makeLocalRegion(layout))
  const driver = new Wc3UgcDriver(ugc, 0x5eed1234)
  const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', 0x5eed1234)
  const st = driver['state']
  const vm = driver['vm']

  for (let i = 0; i < 60; i++) sim.step()
  const school = sim.world.actorsForTeam(0).find(u => u.hp > 0 && u.ugcRawcode === 'net1')
  assert.ok(school, 'Player 0 must start with preplaced 小学 (net1)')
  assert.equal(D[school.kind].building, true, '小学 (net1) must be a stationary building tower')
  assert.equal(school.ugcRangeOverride, 1875, '小学 (net1) must apply custom 5000 WC3 attack range (1875 world units)')

  // 1. Train 强盗 (h00I) for 30 Gold
  sim.command({action: 'ability', ids: [school.id], ability: 'ugc:train:h00I'}, 0)
  for (let i = 0; i < 90; i++) sim.step()
  const bandit = sim.world.actorsForTeam(0).find(u => u.hp > 0 && u.ugcRawcode === 'h00I')
  assert.ok(bandit, '小学 must train 强盗 (h00I)')

  // 2. Advance past 30s timer so Wave 0 spawns (20 x nC59), verify invulnerable Lives kids & wave progression
  while (sim.world.tick < 610) sim.step()
  const livesKids = sim.world.actors.filter(a => a.hp > 0 && st.teamToWc3(a.team) === 10)
  assert.equal(livesKids.length, 20, '20 Lives Villager Kids must stand intact in gg_rct_Lives')
  assert.equal(livesKids[0].invulnerable, true, 'Lives Villager Kids must be invulnerable')
  const wave0 = sim.world.actors.filter(a => a.hp > 0 && st.teamToWc3(a.team) === 11)
  assert.equal(wave0.length, 20, 'Wave 0 must spawn 20 monsters')

  // 3. Build 助教 (n001) & 扒手 (h00U), verify Barrage multi-shot + Pillage gold-stealing + 点金术 (ANtm)
  sim.world.money[0] = 2500
  sim.command({action: 'ability', ids: [bandit.id], ability: 'ugc:build:n001', x: school.x + 80, y: school.y}, 0)
  for (let i = 0; i < 80; i++) sim.step()
  const ta = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === 'n001')
  assert.ok(ta && ta.build === 1, '强盗 must construct 助教 (n001)')

  const cluster = [0, 1, 2, 3].map(k => st.spawnUnit(12, 'nC57', st.toWc3X(ta.x + 60 + k * 14), st.toWc3Y(ta.y + 36), 270))
  const goldBeforeBarrage = sim.world.money[0]
  for (let i = 0; i < 40; i++) sim.step()
  assert.ok(cluster.filter(c => c.hp < c.maxHp || c.hp <= 0).length >= 3, '助教 Aroc 多重箭 must hit multiple creeps')
  assert.ok(sim.world.money[0] > goldBeforeBarrage, '助教 Asal 掠夺 must steal gold on hit')

  const transmuteCreep = st.spawnUnit(12, 'nC57', st.toWc3X(bandit.x + 28), st.toWc3Y(bandit.y), 270)
  const goldBeforeTransmute = sim.world.money[0]
  sim.command({action: 'ability', ids: [bandit.id], ability: 'ugc:cast:A009', target: transmuteCreep.id, x: transmuteCreep.x, y: transmuteCreep.y}, 0)
  for (let i = 0; i < 5; i++) sim.step()
  assert.ok(transmuteCreep.hp <= 0 && sim.world.money[0] > goldBeforeTransmute, '强盗 点金术 (ANtm) must slay creep and convert to gold')

  // 4. Upgrade 小学 (net1) -> 初中 (net2) -> 高中 (nbt2) -> 华东理工大学 (ntx2) and check tech equivalence
  sim.world.money[0] = 20000
  sim.world.gas[0] = 2000
  let curSchool = school
  for (const nextCode of ['net2', 'nbt2', 'ntx2']) {
    sim.command({action: 'ability', ids: [curSchool.id], ability: 'ugc:upgrade:' + nextCode}, 0)
    for (let i = 0; i < 80; i++) sim.step()
    curSchool = sim.world.actorsForTeam(0).find(a => a.hp > 0 && a.ugcRawcode === nextCode)
    assert.ok(curSchool, `school must upgrade in-place to ${nextCode}`)
  }
  assert.equal(curSchool.customName, '华东理工大学')
  const taAction = st.describeHeroView(bandit, 0)?.actions?.find(a => a.id === 'ugc:build:n001')
  assert.equal(taAction?.disabled, undefined, '助教 (ureq: net1) must stay unlocked after 小学 upgrades to 华东理工大学')

  // 5. Clear Wave 0 -> verify automatic round transition to Wave 1 (nC57)
  for (const m of sim.world.actors) {
    if (m.hp > 0 && st.teamToWc3(m.team) === 11) {
      m.hp = 0
      st.notifyUnitKilled(m, curSchool, 0)
    }
  }
  sim.world.refresh()
  for (let i = 0; i < 30; i++) sim.step()
  assert.equal(vm.getGlobal('udg_pointer'), 1, 'clearing Wave 0 must advance udg_pointer to Level 1')
  assert.equal(
    sim.world.actors.filter(a => a.hp > 0 && st.teamToWc3(a.team) === 11 && a.ugcRawcode === 'nC57').length,
    20,
    'Wave 1 must spawn 20 nC57 creeps automatically',
  )
  assert.deepEqual(vm.runtimeErrors, [])
})
