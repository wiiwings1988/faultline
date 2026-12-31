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

// Each pair is [grid (authentic SC2 5x3 physical Row 2: Z C V B), standard].
// These expectations are independent of the runtime key allocator and of selection order.
const base = {
  sc2_marine: {stimpack:['Z','T']},
  sc2_firebat: {stimpack:['Z','T']},
  sc2_marauder: {stimpack:['Z','T']},
  sc2_reaper: {kd8_charge:['Z','E']},
  sc2_hellion: {morph_hellbat:['C','E']},
  sc2_hellbat: {morph_hellion:['Z','E']},
  sc2_siege_tank: {siege_mode:['Z','E']},
  sc2_siege_tank_sieged: {tank_mode:['C','D']},
  sc2_cyclone: {lock_on:['Z','C']},
  sc2_viking_fighter: {assault_mode:['C','D']},
  sc2_viking_assault: {fighter_mode:['Z','E']},
  sc2_liberator: {liberator_ag_mode:['Z','E']},
  sc2_liberator_ag: {liberator_aa_mode:['C','D']},
  sc2_raven: {auto_turret:['Z','T'], anti_armor_missile:['V','R']},
  sc2_battlecruiser: {yamato_cannon:['Z','Y'], tactical_jump:['C','J']},
  sc2_zergling: {morph_baneling:['Z','E']},
  sc2_roach: {morph_ravager:['Z','V']},
  sc2_ravager: {corrosive_bile:['Z','C']},
  sc2_hydralisk: {morph_lurker:['Z','E']},
  sc2_lurker: {burrow_lurker:['C','R']},
  sc2_lurker_burrowed: {unburrow_lurker:['V','D']},
  sc2_corruptor: {morph_brood_lord:['C','B']},
  sc2_queen: {build_creep_tumor:['Z','C'], spawn_larva:['C','V'], transfusion:['V','T']},
  sc2_swarm_host: {spawn_locusts:['Z','C']},
  sc2_infestor: {fungal_growth:['C','F']},
  sc2_viper: {abduct:['C','D'], blinding_cloud:['V','B']},
  sc2_sentry: {guardian_shield:['C','G']},
  sc2_adept: {psionic_transfer:['Z','F']},
  sc2_dark_templar: {archon_warp:['B','C']},
  sc2_disruptor: {purification_nova:['Z','V']},
  sc2_void_ray: {prismatic_alignment:['Z','E']},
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
        const col = 'ZCVB'.indexOf(left.at(-1))
        assert.ok(col >= 0, label)
        assert.equal(item.slot, (left.startsWith('Shift+') ? 5 : 10) + col, `${label} ${item.id}`)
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
      ? {move:'Q', stop:'W', hold:'E', patrol:'R', advance:'T'}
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
      for (const mode of ['idle','push']) checkSkills([entity('firebat',{firebat:{mode}})], {push:['Z','Q']})
      checkSkills('medic', {heal:['Z','E']})
    }
    const mixed = [entity('sc2_marine'),entity('sc2_raven',{id:2})]
    for (const {kind} of mixed) bothOrders(...mixed, base[kind], {focus:kind})
  })

  test(`${name} · research, deployment, and standing plus prone Ghosts`, () => {
    const idle = entity('sc2_ghost', {ghostKit:roster==='custom'})
    const available = {snipe:['Z','R'],emp_round:['C','E']}
    if (roster==='custom') available.ghost_deploy = ['B','V']
    const trained = {...available,cloak_toggle:['V','C']}
    const researched = {upgrades:['personal_cloaking']}
    checkSkills([idle], available)
    checkSkills([idle], trained, researched)
    checkSkills([idle], trained, {cheats:{freeTech:true}})
    if (roster==='custom') {
      for (const phase of ['deploy','prone']) {
        const post = entity('sc2_ghost', {id:2,ghostKit:true,ghost:{phase}})
        checkSkills([post], {ghost_pack:['B','V']})
        bothOrders(idle,post,{...available,ghost_pack:['Shift+B','Z']})
        bothOrders(idle,post,{...trained,ghost_pack:['Shift+B','Z']},researched)
      }
      const packing = entity('sc2_ghost', {id:2,ghostKit:true,ghost:{phase:'pack'}})
      checkSkills([packing], {})
      bothOrders(idle,packing,available)
    }
    for (const [kind,tech,locked,unlocked] of [
      ['sc2_stalker','blink_tech',{}, {blink:['Z','B']}],
      ['sc2_banshee','cloaking_field',{}, {cloak_toggle:['Z','C']}],
      ['sc2_high_templar','psi_storm_tech',
        {feedback:['Z','F'],archon_warp:['B','C']},
        {feedback:['Z','F'],psi_storm:['C','T'],archon_warp:['B','C']}],
    ]) {
      checkSkills(kind,locked)
      checkSkills(kind,unlocked,{upgrades:[tech]})
      checkSkills(kind,unlocked,{cheats:{freeTech:true}})
    }
  })

  test(`${name} · mixed forms, cargo, and creep generation keep stable bindings`, () => {
    // Widow Mine burrow (2,1) and unburrow (2,2) occupy distinct SC2 slots in both solo and mixed selections.
    {
      const off=entity('sc2_widow_mine'), on=entity('sc2_widow_mine',{id:2,burrowed:true})
      checkSkills([off],{burrow_mine:['C','E']})
      checkSkills([on],{unburrow_mine:['V','D']})
      bothOrders(off,on,{burrow_mine:['C','E'],unburrow_mine:['V','D']})
    }
    for (const [kind,state,forward,reverse,primary,classic,classicReverse,mixed] of [
      ['sc2_overseer','generatingCreep','generate_creep','stop_generate_creep','C','B','B','Shift+B'],
      ['sc2_spine_crawler','uprooted','uproot_crawler','root_crawler','Z','R','R','Shift+R'],
      ['sc2_spore_crawler','uprooted','uproot_crawler','root_crawler','Z','R','R','Shift+R'],
    ]) {
      const off=entity(kind), on=entity(kind,{id:2,[state]:true})
      checkSkills([off],{[forward]:[primary,classic]})
      checkSkills([on],{[reverse]:[primary,classicReverse]})
      bothOrders(off,on,{[forward]:[primary,classic],[reverse]:['Shift+'+primary,mixed]})
    }
    const unload_all=['B','D']
    for (const [kind,skill,gridKey,standard] of [
      ['sc2_medivac','afterburners','C','B'],
      ['sc2_warp_prism','warp_prism_phasing_mode','Z','E'],
      ['sc2_warp_prism_phasing','warp_prism_transport_mode','C','E'],
    ]) {
      const empty=entity(kind), loaded=entity(kind,{id:2,cargoCount:2})
      const basic={[skill]:[gridKey,standard]}
      checkSkills([empty],basic)
      checkSkills([loaded],{...basic,unload_all})
      bothOrders(empty,loaded,{...basic,unload_all})
    }
    const off=entity('sc2_overlord'), on=entity('sc2_overlord',{id:2,generatingCreep:true,cargoCount:1})
    const morph={morph_overseer:['Z','V']}
    checkSkills([off],morph)
    checkSkills([{...off,cargoCount:1}],{...morph,unload_all})
    for (const extra of [[entity('sc2_lair',{id:3})],[entity('sc2_hive',{id:3})]]) {
      const basic={...morph,generate_creep:['C','B']}
      checkSkills([off],basic,{extra})
      checkSkills([on],{...morph,stop_generate_creep:['C','B'],unload_all},{extra})
      bothOrders(off,on,{...basic,stop_generate_creep:['Shift+C','Shift+B'],unload_all},{extra})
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
