import test from 'node:test'
import assert from 'node:assert/strict'
import {controls} from '../src/application/actions.ts'
import {
  SC2_TERRAN_KINDS, SC2_TERRAN_STATS, SC2_UPGRADES,
  sc2BuildList, sc2ResearchList, sc2TrainList,
} from '../src/units/sc2-terran.ts'

const fullTech = Object.keys(SC2_UPGRADES)
const tactical = new Set(['move','stop','hold','patrol','advance','rally','cancel','clear'])
const workers = {terran:'sc2_scv', zerg:'sc2_drone', protoss:'sc2_probe'}
const hatcheries = new Set(['sc2_hatchery','sc2_lair','sc2_hive'])
const producers = ['sc2_barracks','sc2_factory','sc2_starport']

function entity(kind, state = {}) {
  return {
    id:1, kind, team:0, hp:100, energy:200, x:200, y:200, build:1,
    flying:SC2_TERRAN_STATS[kind]?.flying ?? false, ...state,
  }
}

// Both panels share a keyboard. Only the left-hand card consumes the 5 x 3 grid.
function checkCard(items, label) {
  const keys = new Map(), slots = new Map()
  const ids = new Set()
  let count = 0
  for (const {id,key,slot} of items) {
    assert.ok(!ids.has(id), `${label} duplicates ${id}`)
    ids.add(id)
    assert.ok(typeof key === 'string' && key.trim(), `${label} missing key for ${id}`)
    const chord = key.toUpperCase()
    assert.ok(!keys.has(chord), `${label} ${key} shared by ${keys.get(chord)} and ${id}`)
    keys.set(chord, id)
    if (tactical.has(id)) continue
    count++
    assert.ok(Number.isInteger(slot) && slot >= 0 && slot < 15, `${label} ${id} in slot ${slot}`)
    assert.ok(!slots.has(slot), `${label} slot ${slot} shared by ${slots.get(slot)} and ${id}`)
    slots.set(slot, id)
  }
  assert.ok(count <= 15, `${label} overflows the card`)
}

// Each pair is [left-hand, standard]. These expectations are independent of
// the runtime key allocator and of the order in which units get selected.
const base = {
  sc2_marine: {stimpack:['Q','T']},
  sc2_firebat: {stimpack:['Q','T']},
  sc2_marauder: {stimpack:['Q','T']},
  sc2_reaper: {kd8_charge:['Q','E']},
  sc2_hellion: {morph_hellbat:['Q','E']},
  sc2_hellbat: {morph_hellion:['Q','E']},
  sc2_siege_tank: {siege_mode:['Q','E']},
  sc2_siege_tank_sieged: {tank_mode:['Q','D']},
  sc2_cyclone: {lock_on:['Q','C']},
  sc2_viking_fighter: {assault_mode:['Q','D']},
  sc2_viking_assault: {fighter_mode:['Q','E']},
  sc2_liberator: {liberator_ag_mode:['Q','E']},
  sc2_liberator_ag: {liberator_aa_mode:['Q','D']},
  sc2_raven: {auto_turret:['Q','T'], anti_armor_missile:['W','R']},
  sc2_battlecruiser: {yamato_cannon:['Q','Y'], tactical_jump:['W','J']},
  sc2_zergling: {morph_baneling:['Q','E']},
  sc2_roach: {morph_ravager:['Q','V']},
  sc2_ravager: {corrosive_bile:['Q','C']},
  sc2_hydralisk: {morph_lurker:['Q','E']},
  sc2_lurker: {burrow_lurker:['Q','R']},
  sc2_lurker_burrowed: {unburrow_lurker:['Q','D']},
  sc2_corruptor: {morph_brood_lord:['Q','B']},
  sc2_queen: {spawn_larva:['Q','V'], build_creep_tumor:['W','C'], transfusion:['E','T']},
  sc2_swarm_host: {spawn_locusts:['Q','C']},
  sc2_infestor: {fungal_growth:['Q','F']},
  sc2_viper: {abduct:['Q','D'], blinding_cloud:['W','B']},
  sc2_sentry: {guardian_shield:['Q','G']},
  sc2_adept: {psionic_transfer:['Q','F']},
  sc2_dark_templar: {archon_warp:['E','C']},
  sc2_disruptor: {purification_nova:['Q','V']},
  sc2_void_ray: {prismatic_alignment:['Q','E']},
}

for (const roster of ['sc2','custom']) for (const preset of ['grid','standard']) {
  const name = `${roster} / ${preset}`
  const grid = preset === 'grid'
  const card = (selection, {mode='', upgrades=[], extra=[], focus, cheats} = {}) => {
    if (typeof selection === 'string') selection = [entity(selection)]
    const items = controls(selection, 'sc2', roster, mode, [...selection,...extra], upgrades, preset, focus, cheats)
    checkCard(items, `${name} ${selection.map(e=>e.kind)} ${mode} [${upgrades}]`)
    return items
  }
  const checkSkills = (selection, expected, opts) => {
    const chosen = typeof selection === 'string' ? [entity(selection)] : selection
    const label = `${name} ${chosen.map(e=>e.kind)}`
    const items = card(chosen, opts)
    const skills = items.filter(a=>a.id.startsWith('ability:') || a.id === 'heal' || a.id === 'push')
    assert.deepEqual(skills.map(a=>a.id.replace(/^ability:/,'')).sort(), Object.keys(expected).sort(), label)
    for (const item of skills) {
      const [left,classic] = expected[item.id.replace(/^ability:/,'')]
      assert.equal(item.key, grid ? left : classic, `${label} ${item.id}`)
      if (grid) {
        const col = 'QWER'.indexOf(left.at(-1))
        assert.ok(col >= 0, label)
        assert.equal(item.slot, col + (left.startsWith('Shift+') ? 5 : 0), `${label} ${item.id}`)
      }
    }
  }
  const bothOrders = (a,b,expected,opts) => {
    checkSkills([a,b], expected, opts)
    checkSkills([b,a], expected, opts)
  }

  test(`${name} · all three races, combat orders and fixed ability slots`, () => {
    for (const kind of SC2_TERRAN_KINDS) {
      if (kind === 'sc2_mineral' || kind === 'sc2_geyser') continue
      card(kind)
      card(kind, {upgrades:fullTech})
    }
    const orders = grid
      ? {advance:'A', stop:'S', hold:'D', patrol:'F', move:'G'}
      : {advance:'A', stop:'S', hold:'H', patrol:'P', move:'M'}
    for (const [kind,skills] of Object.entries(base)) {
      checkSkills(kind, skills)
      checkSkills(kind, skills, {upgrades:fullTech})
      const actions = card(kind)
      for (const [id,key] of Object.entries(orders)) {
        assert.equal(actions.find(a=>a.id===id)?.key, key, `${kind} ${id}`)
      }
    }
    for (const kind of ['sc2_siege_tank','sc2_roach','sc2_warp_prism']) {
      const transforming = card([entity(kind,{order:'morph'})])
      assert.ok(transforming.some(a=>a.id==='cancel'), kind)
    }
    if (roster === 'custom') {
      for (const mode of ['idle','push']) checkSkills([entity('firebat',{firebat:{mode}})], {push:['Q','Q']})
      checkSkills('medic', {heal:['Q','E']})
    }
    const mixed = [entity('sc2_marine'),entity('sc2_raven',{id:2})]
    for (const {kind} of mixed) bothOrders(...mixed, base[kind], {focus:kind})
  })

  test(`${name} · research, deployment, and standing plus prone Ghosts`, () => {
    const idle = entity('sc2_ghost', {ghostKit:roster==='custom'})
    const available = {snipe:['Q','R'],emp_round:['W','E']}
    if (roster==='custom') available.ghost_deploy = ['R','V']
    const trained = {...available,cloak_toggle:['E','C']}
    const researched = {upgrades:['personal_cloaking']}
    checkSkills([idle], available)
    checkSkills([idle], trained, researched)
    checkSkills([idle], trained, {cheats:{freeTech:true}})
    if (roster==='custom') {
      for (const phase of ['deploy','prone']) {
        const post = entity('sc2_ghost', {id:2,ghostKit:true,ghost:{phase}})
        checkSkills([post], {ghost_pack:['R','V']})
        bothOrders(idle,post,{...available,ghost_pack:['Shift+R','Z']})
        bothOrders(idle,post,{...trained,ghost_pack:['Shift+R','Z']},researched)
      }
      const packing = entity('sc2_ghost', {id:2,ghostKit:true,ghost:{phase:'pack'}})
      checkSkills([packing], {})
      bothOrders(idle,packing,available)
    }
    for (const [kind,tech,locked,unlocked] of [
      ['sc2_stalker','blink_tech',{}, {blink:['Q','B']}],
      ['sc2_banshee','cloaking_field',{}, {cloak_toggle:['Q','C']}],
      ['sc2_high_templar','psi_storm_tech',
        {feedback:['W','F'],archon_warp:['E','C']},
        {psi_storm:['Q','T'],feedback:['W','F'],archon_warp:['E','C']}],
    ]) {
      checkSkills(kind,locked)
      checkSkills(kind,unlocked,{upgrades:[tech]})
      checkSkills(kind,unlocked,{cheats:{freeTech:true}})
    }
  })

  test(`${name} · mixed forms, cargo, and creep generation keep stable bindings`, () => {
    for (const [kind,state,forward,reverse,primary,classic,classicReverse,mixed] of [
      ['sc2_widow_mine','burrowed','burrow_mine','unburrow_mine','Q','E','D','D'],
      ['sc2_overseer','generatingCreep','generate_creep','stop_generate_creep','Q','B','B','Shift+B'],
      ['sc2_spine_crawler','uprooted','uproot_crawler','root_crawler','Q','R','R','Shift+R'],
      ['sc2_spore_crawler','uprooted','uproot_crawler','root_crawler','Q','R','R','Shift+R'],
    ]) {
      const off=entity(kind), on=entity(kind,{id:2,[state]:true})
      checkSkills([off],{[forward]:[primary,classic]})
      checkSkills([on],{[reverse]:[primary,classicReverse]})
      bothOrders(off,on,{[forward]:[primary,classic],[reverse]:['Shift+'+primary,mixed]})
    }
    const unload_all=['R','D']
    for (const [kind,skill,standard] of [
      ['sc2_medivac','afterburners','B'],
      ['sc2_warp_prism','warp_prism_phasing_mode','E'],
      ['sc2_warp_prism_phasing','warp_prism_transport_mode','E'],
    ]) {
      const empty=entity(kind), loaded=entity(kind,{id:2,cargoCount:2})
      const basic={[skill]:['Q',standard]}
      checkSkills([empty],basic)
      checkSkills([loaded],{...basic,unload_all})
      bothOrders(empty,loaded,{...basic,unload_all})
    }
    const off=entity('sc2_overlord'), on=entity('sc2_overlord',{id:2,generatingCreep:true,cargoCount:1})
    const morph={morph_overseer:['Q','V']}
    checkSkills([off],morph)
    checkSkills([{...off,cargoCount:1}],{...morph,unload_all})
    for (const extra of [[entity('sc2_lair',{id:3})],[entity('sc2_hive',{id:3})]]) {
      const basic={...morph,generate_creep:['W','B']}
      checkSkills([off],basic,{extra})
      checkSkills([on],{...morph,stop_generate_creep:['W','B'],unload_all},{extra})
      bothOrders(off,on,{...basic,stop_generate_creep:['Shift+W','Shift+B'],unload_all},{extra})
    }
  })

  test(`${name} · workers, construction pages, training and all research tiers`, () => {
    for (const [race,worker] of Object.entries(workers)) {
      for (const state of [{},{cargo:5},{gasCargo:4,order:'build'}]) {
        const actions=card([entity(worker,state)])
        for (const menu of ['menu:basic','menu:advanced']) assert.ok(actions.some(a=>a.id===menu),worker)
      }
      for (const page of ['basic','advanced']) {
        const items=card(worker,{mode:'menu:'+page})
        assert.deepEqual(items.filter(a=>a.kind).map(a=>a.kind).sort(),sc2BuildList(page,race).map(a=>a.kind).sort())
        assert.ok(items.some(a=>a.id==='clear'))
      }
    }
    const sites=SC2_TERRAN_KINDS.filter(k=>SC2_TERRAN_STATS[k].building || k==='sc2_larva')
    for (const kind of sites) {
      const trains=hatcheries.has(kind) ? ['sc2_queen'] : sc2TrainList(kind,roster).map(a=>a.kind)
      const actions=card(kind)
      assert.deepEqual(actions.filter(a=>a.id.startsWith('train:')).map(a=>a.kind).sort(),trains.sort(),kind)
      if (hatcheries.has(kind)) assert.ok(actions.some(a=>a.id==='select_larva'))
      if (trains.length && kind!=='sc2_larva') card([entity(kind,{queue:trains.slice(0,1)})])
      if (SC2_TERRAN_STATS[kind].canLift) card([entity(kind,{flying:true})])
      if (SC2_TERRAN_STATS[kind].cargoCap) card([entity(kind,{cargoCount:1})])
      if (producers.includes(kind)) {
        for (const addon of ['sc2_tech_lab','sc2_reactor']) {
          card([entity(kind,{addonId:2})],{extra:[entity(addon,{id:2,parentId:1})]})
        }
      }
      // Walk every reachable combination, including one branch finishing
      // before its neighbours. Read expected IDs from the production data.
      for (const parent of kind==='sc2_tech_lab' ? producers : [undefined]) {
        const selected=[entity(kind,parent ? {parentId:2} : {})]
        const extra=parent ? [entity(parent,{id:2,addonId:1})] : []
        const seen=new Set(), families=new Map()
        function visit(upgrades) {
          const signature=[...upgrades].sort().join(',')
          if (seen.has(signature)) return
          seen.add(signature)
          const research=sc2ResearchList(kind,parent,new Set(upgrades),roster).map(a=>a.id)
          const actions=card(selected,{extra,upgrades})
          const active=actions.filter(a=>a.id.startsWith('research:'))
          assert.deepEqual(active.map(a=>a.id.slice(9)).sort(), research.sort(),`${kind} / ${parent} [${signature}]`)
          for (const {id,key,slot} of active) {
            const family=id.replace(/_[123]$/, '')
            if (!families.has(family)) families.set(family,[key,slot])
            assert.deepEqual([key,slot],families.get(family),`${kind} ${id} moved after [${signature}]`)
          }
          for (const id of research) visit([...upgrades,id])
        }
        visit([])
      }
    }
    const larva=entity('sc2_larva'),egg=entity('sc2_egg',{id:2,order:'morph'})
    for (const mixed of [[larva,egg],[egg,larva]]) {
      const items=card(mixed,{focus:'sc2_larva'})
      assert.ok(items.some(a=>a.id==='cancel'))
      assert.equal(items.filter(a=>a.id.startsWith('train:')).length,sc2TrainList('sc2_larva',roster).length)
    }
  })
}
