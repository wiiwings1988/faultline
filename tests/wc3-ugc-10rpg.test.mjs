import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {installLocalRegion} from '../src/domain/shared.ts'
import {parseJassSource} from '../src/domain/wc3-ugc/jass-parser.ts'
import {JassVm} from '../src/domain/wc3-ugc/jass-vm.ts'
import {installJassConstants} from '../src/domain/wc3-ugc/constants.ts'
import {initBlizzardGlobals, installWc3Natives} from '../src/domain/wc3-ugc/natives.ts'
import {Wc3UgcRuntimeState} from '../src/domain/wc3-ugc/state.ts'
import {Wc3UgcDriver} from '../src/domain/wc3-ugc/driver.ts'
import {Sim} from '../src/domain/sim.ts'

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
      if (
        !locals.has(e.name) &&
        !globalNames.has(e.name) &&
        !vm.globals.has(e.name) &&
        !vm.globalArrays.has(e.name)
      ) {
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
        if (
          !locals.has(s.name) &&
          !globalNames.has(s.name) &&
          !vm.globals.has(s.name) &&
          !vm.globalArrays.has(s.name)
        ) {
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
    funcCount: prog.functions.size,
    missingCalls: [...missingCalls],
    missingVars: [...missingVars],
  }
}

test('WC3 RPG Cross-Genre Mechanisms: JASS integer division, multi-page DialogClear wizard, debounced 0.03s hero pick, VariableEvent & Hashtable BJ', () => {
  const scriptJ = `
globals
  integer g_modResult = -1
  real g_realDiv = 0.0
  real g_score = 0.0
  integer g_varHit = 0
  integer g_wizardStep = 0
  integer g_htLoaded = 0
  boolean g_inRange = false
  dialog g_dlg = null
  button g_btn1 = null
  button g_btn2 = null
  trigger g_wiz2 = null
  trigger g_pickB = null
  unit g_stageHero = null
endglobals

function OnVarCross takes nothing returns nothing
  set g_varHit = g_varHit + 1
endfunction

function OnWizPage2 takes nothing returns nothing
  if GetClickedButtonBJ() == g_btn2 then
    set g_wizardStep = 2
  endif
endfunction

function OnWizPage1 takes nothing returns nothing
  if GetClickedButtonBJ() == g_btn1 then
    set g_wizardStep = 1
    call DisableTrigger(GetTriggeringTrigger())
    call DialogClear(g_dlg)
    call DialogSetMessage(g_dlg, "第二页")
    set g_btn2 = DialogAddButton(g_dlg, "确认二页", 0)
    call EnableTrigger(g_wiz2)
    call DialogDisplay(Player(0), g_dlg, true)
  endif
endfunction

function OnPick1aCond takes nothing returns boolean
  return GetOwningPlayer(GetTriggerUnit()) == Player(8) and IsUnitType(GetTriggerUnit(), UNIT_TYPE_HERO)
endfunction

function OnPick1aAct takes nothing returns nothing
  call DisableTrigger(GetTriggeringTrigger())
  call TriggerSleepAction(0.03)
  call EnableTrigger(g_pickB)
  call TriggerSleepAction(0.30)
  call DisableTrigger(g_pickB)
endfunction

function OnPick1bAct takes nothing returns nothing
  call DisableTrigger(GetTriggeringTrigger())
  call CreateUnit(Player(0), 'Hpal', 0.0, 0.0, 270.0)
endfunction

function main takes nothing returns nothing
  local integer x = 23
  local integer n = 5
  local hashtable ht = InitHashtableBJ()
  local rect r = Rect(-100.0, -100.0, 100.0, 100.0)
  local unit u2 = CreateUnit(Player(8), 'hfoo', 300.0, 0.0, 270.0)
  local trigger tv = CreateTrigger()
  local trigger tw1 = CreateTrigger()
  local trigger tp1 = CreateTrigger()

  set g_modResult = x - (x / n) * n
  set g_realDiv = I2R(x) / n

  call SaveIntegerBJ(777, 2, 1, GetLastCreatedHashtableBJ())
  set g_htLoaded = LoadIntegerBJ(2, 1, ht)

  set g_stageHero = CreateUnit(Player(8), 'Hpal', 260.0, 0.0, 270.0)
  call SetRect(r, 200.0, -80.0, 350.0, 80.0)
  set g_inRange = IsUnitInRange(g_stageHero, u2, 60.0) and RectContainsUnit(r, g_stageHero)

  call TriggerRegisterVariableEvent(tv, "g_score", GREATER_THAN_OR_EQUAL, 10.0)
  call TriggerAddAction(tv, function OnVarCross)

  set g_dlg = DialogCreate()
  call DialogSetMessage(g_dlg, "第一页")
  set g_btn1 = DialogAddButton(g_dlg, "进入下页", 0)
  call TriggerRegisterDialogEvent(tw1, g_dlg)
  call TriggerAddAction(tw1, function OnWizPage1)
  set g_wiz2 = CreateTrigger()
  call DisableTrigger(g_wiz2)
  call TriggerRegisterDialogEvent(g_wiz2, g_dlg)
  call TriggerAddAction(g_wiz2, function OnWizPage2)
  call DialogDisplay(Player(0), g_dlg, true)

  call TriggerRegisterPlayerSelectionEventBJ(tp1, Player(0), true)
  call TriggerAddCondition(tp1, Condition(function OnPick1aCond))
  call TriggerAddAction(tp1, function OnPick1aAct)
  set g_pickB = CreateTrigger()
  call DisableTrigger(g_pickB)
  call TriggerRegisterPlayerSelectionEventBJ(g_pickB, Player(0), true)
  call TriggerAddAction(g_pickB, function OnPick1bAct)
endfunction
`
  const payload = {
    mapName: 'RPG Cross-Genre Unit Suite',
    mapDescription: '',
    author: 'Faultline',
    transform: {ox: -2048, oy: -2048, columns: 256, rows: 256},
    players: [
      {id: 0, name: '玩家 1', controller: 1, race: 1, force: 0, startX: 2048, startY: 2048},
      {id: 8, name: '选将台', controller: 2, race: 1, force: 0, startX: 2248, startY: 2048},
    ],
    maxHeroLevel: 10,
    blizzardJ: '',
    scriptJ,
    preplacedUnits: [],
    units: {},
    items: {},
    abilities: {},
  }

  const driver = new Wc3UgcDriver(payload, 0x1010)
  const sim = new Sim('sc2', 'training', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', 0x1010)
  const vm = driver['vm']
  const st = driver['state']

  assert.equal(vm.getGlobal('g_modResult'), 3, 'JASS integer / integer must truncate so x - (x / n) * n equals 23 % 5 = 3')
  assert.ok(Math.abs(Number(vm.getGlobal('g_realDiv')) - 4.6) < 1e-6, 'real / integer must remain floating-point')
  assert.equal(vm.getGlobal('g_htLoaded'), 777, 'SaveIntegerBJ / LoadIntegerBJ parameter order must round-trip')
  assert.equal(vm.getGlobal('g_inRange'), true, 'SetRect + IsUnitInRange must evaluate updated coordinates')

  // Multi-page DialogClear wizard must NOT cascade-fire page 2 on page 1 click
  let dlg = sim.frame().campaign?.dialog
  assert.equal(dlg?.title, '第一页')
  driver.onCallMercenary(`ugc:dialog:${dlg.id}:${dlg.buttons[0].id}`)
  sim.step()
  assert.equal(vm.getGlobal('g_wizardStep'), 1, 'Page 1 click must advance only to page 1')
  dlg = sim.frame().campaign?.dialog
  assert.equal(dlg?.title, '第二页', 'Page 2 dialog reusing same handle must remain open for second click')
  driver.onCallMercenary(`ugc:dialog:${dlg.id}:${dlg.buttons[0].id}`)
  sim.step()
  assert.equal(vm.getGlobal('g_wizardStep'), 2, 'Page 2 click must fire page 2 handler')

  // Variable threshold trigger
  vm.setGlobal('g_score', 12.5, 'real')
  for (let i = 0; i < 4; i++) sim.step()
  assert.equal(vm.getGlobal('g_varHit'), 1, 'TriggerRegisterVariableEvent must fire on crossing >= 10.0')

  // Non-Neutral-Passive Player(8) showcase hero + TriggerSleepAction(0.03) debounced 2-trigger pick
  const stageHeroH = vm.getGlobal('g_stageHero')
  const stageHero = st.findActor(stageHeroH.id)
  assert.ok(st.describeHeroView(stageHero, 0)?.actions.some(a => a.id === `ugc:pickhero:${stageHero.id}`))
  sim.command({ids: [stageHero.id], action: 'ability', ability: `ugc:pickhero:${stageHero.id}`}, 0)
  for (let i = 0; i < 15; i++) sim.step()
  assert.ok(
    sim.world.actorsForTeam(0).some(a => a.hp > 0 && a.hero && a.ugcRawcode === 'Hpal'),
    'Debounced 0.03s 2-trigger hero selection must recruit Hpal to Team 0 in one ugc:pickhero command',
  )
  assert.deepEqual(vm.runtimeErrors, [])
})

const RPG_VERIFY_DIR = 'map/wc3/ugc/rpg-verify'

const TEN_DISTINCT_RPG_SPECS = [
  {file: '03_XianZhiXiaDao.w3x', label: '仙之侠道 1.8 终结版', ticks: 320, mode: 'showcase', minQuests: 20},
  {file: '04_TianDiJie.w3x', label: '天地劫-魂之融合 1.01 修正版', ticks: 160, mode: 'showcase', minBoards: 1},
  {file: '05_ShenZhiMuDi.w3x', label: '神之墓地 2.6D', ticks: 160, mode: 'tavern', minGold: 30000, minQuests: 8, minBoards: 1},
  {file: '06_XiFangShiJieDeJieNan.w3x', label: '西方世界的劫难 II', ticks: 160, mode: 'showcase', minGold: 2000, minQuests: 8, minBoards: 1},
  {file: '07_ChengHai3C.w3x', label: '澄海 3C', ticks: 160, mode: 'cop', minTimers: 40},
  {file: '13_HuoYingLuanDou.w3x', label: '火影乱斗之忍界大战 V5.0', ticks: 260, mode: 'showcase', minBoards: 1},
  {file: '11_TwilightsEveORPG.w3x', label: "Twilight's Eve ORPG Final", ticks: 140, mode: 'tavern', minQuests: 20, minBoards: 1},
  {file: '08_XHeroSiege.w3x', label: 'X Hero Siege 3.26', ticks: 80, mode: 'showcase_p8', minQuests: 6, minBoards: 1},
  {file: '09_EnfosTeamSurvival.w3x', label: "Enfo's Team Survival v3.8", ticks: 280, mode: 'cop', minBoards: 1},
  {file: '02_FoundingOfDurotar_RexxarORPG.w3x', label: '杜隆塔尔的建立·雷克萨开放世界 RPG', ticks: 160, mode: 'direct'},
]

test('10 Distinct Warcraft III RPG Maps: 2-Gate static full-archive/JASS audit & dynamic 20Hz hero-recruitment gameplay verification', async t => {
  if (!existsSync(RPG_VERIFY_DIR)) {
    t.skip(`${RPG_VERIFY_DIR} local verification corpus not present in CI`)
    return
  }

  const verifiedHeroes = []
  for (const spec of TEN_DISTINCT_RPG_SPECS) {
    const mapPath = join(RPG_VERIFY_DIR, spec.file)
    assert.ok(existsSync(mapPath), `Missing RPG map archive: ${mapPath}`)
    const bytes = new Uint8Array(readFileSync(mapPath))
    const layout = await readWarcraftLayout(bytes)
    assert.equal(layout.crosscraft?.mode, 'ugc_scripted', `${spec.label} must parse as ugc_scripted`)
    const ugc = layout.crosscraft.ugc

    // Gate 1: Full JASS AST walk -> 0 missing natives/BJ functions & 0 missing constants/globals
    const staticAudit = auditZeroMissingJass(ugc)
    assert.ok(staticAudit.funcCount >= 500, `${spec.label} expected >=500 JASS functions, got ${staticAudit.funcCount}`)
    assert.deepEqual(staticAudit.missingCalls, [], `${spec.label} missing JASS calls: ${staticAudit.missingCalls.join(', ')}`)
    assert.deepEqual(staticAudit.missingVars, [], `${spec.label} missing JASS vars: ${staticAudit.missingVars.join(', ')}`)

    // Gate 2: Dynamic 20Hz simulation, opening dialogs, hero recruitment & 0 runtime VM errors
    installLocalRegion(makeLocalRegion(layout))
    const driver = new Wc3UgcDriver(ugc, 0x5eed1234)
    const sim = new Sim('sc2', 'local', 'sc2', 'wc_human', 'wc_orc', 'none', driver, undefined, 'dynamic', 0x5eed1234)
    const st = driver['state']
    const vm = driver['vm']

    for (let tick = 0; tick < spec.ticks; tick++) {
      sim.step()
      if (tick === 5 && sim.frame().campaign?.cinematic) driver.onSkipCinematic()
      if (tick % 10 === 9) {
        const dlg = sim.frame().campaign?.dialog
        if (dlg && dlg.buttons.length > 0) {
          const btn = dlg.buttons.find(b => /跳过/.test(b.label)) ?? dlg.buttons[0]
          driver.onCallMercenary(`ugc:dialog:${dlg.id}:${btn.id}`)
        }
      }
    }

    if (spec.mode === 'showcase' || spec.mode === 'showcase_p8') {
      const candidates = sim.world.actors.filter(a =>
        a.team !== 0 && a.hp > 0 && !a.hidden && a.hero &&
        (spec.mode !== 'showcase_p8' || st.teamToWc3(a.team) === 8) &&
        st.describeHeroView(a, 0)?.actions.some(ac => ac.id.startsWith('ugc:pickhero:')),
      )
      assert.ok(candidates.length > 0, `${spec.label} must expose selectable showcase heroes`)
      for (const cand of candidates) {
        sim.command({ids: [cand.id], action: 'ability', ability: `ugc:pickhero:${cand.id}`}, 0)
        for (let k = 0; k < 18; k++) sim.step()
        if (sim.world.actorsForTeam(0).some(a => a.hp > 0 && !a.hidden && a.hero)) break
      }
    } else if (spec.mode === 'tavern') {
      const own = sim.world.actorsForTeam(0).filter(a => a.hp > 0 && !a.hidden && !a.resource)
      const shops = sim.world.actors.filter(a => a.hp > 0 && (st.unitExtras.get(a.id)?.sellUnits.length ?? 0) > 0)
      const shop = shops.find(s => (st.unitExtras.get(s.id)?.sellUnits ?? []).some(c => ugc.units[c]?.isHero || /^[A-Z]/.test(c))) ?? shops[0]
      assert.ok(shop, `${spec.label} must have a hero tavern/altar`)
      const heroCode = st.unitExtras.get(shop.id).sellUnits[0]
      if (own[0]) { own[0].x = shop.x + 24; own[0].y = shop.y + 24 }
      sim.command({ids: [shop.id], action: 'ability', ability: `ugc:buyunit:${shop.id}:${heroCode}`}, 0)
      for (let k = 0; k < 18; k++) sim.step()
    } else if (spec.mode === 'cop') {
      const own = sim.world.actorsForTeam(0).filter(a => a.hp > 0 && !a.hidden && !a.resource)
      const selector = own.find(u => u.ugcRawcode === 'ushd' || u.ugcRawcode === 'ewsp' || u.ugcRawcode === 'nshe' || /selector/i.test(u.customName ?? '')) ?? own[0]
      assert.ok(selector, `${spec.label} must spawn a player hero selector`)
      for (const cop of sim.world.actors.filter(a => a.hp > 0 && a.ugcRawcode === 'ncop')) {
        selector.x = cop.x
        selector.y = cop.y
        for (let k = 0; k < 10; k++) sim.step()
        if (sim.world.actorsForTeam(0).some(a => a.hp > 0 && !a.hidden && a.hero)) break
      }
    }

    const myHero = sim.world.actorsForTeam(0).find(a => a.hp > 0 && !a.hidden && a.hero)
    assert.ok(myHero, `${spec.label} must recruit/control an active player hero on Team 0`)
    assert.deepEqual(vm.runtimeErrors, [], `${spec.label} must run with 0 JASS VM runtime errors`)

    const frame = sim.frame()
    if (spec.minGold !== undefined) assert.ok(frame.money >= spec.minGold, `${spec.label} expected gold >= ${spec.minGold}, got ${frame.money}`)
    if (spec.minQuests !== undefined) assert.ok(st.quests.size >= spec.minQuests, `${spec.label} expected quests >= ${spec.minQuests}, got ${st.quests.size}`)
    if (spec.minBoards !== undefined) assert.ok(st.multiboards.size + st.leaderboards.size >= spec.minBoards, `${spec.label} expected active board`)
    if (spec.minTimers !== undefined) assert.ok(st.timers.size >= spec.minTimers, `${spec.label} expected timers >= ${spec.minTimers}`)

    verifiedHeroes.push(`${spec.label} -> ${myHero.ugcRawcode}(${myHero.customName || 'Hero'})`)
  }

  assert.equal(verifiedHeroes.length, 10)
})
