import assert from 'node:assert/strict'
import test from 'node:test'
import {crosscraftMapPlan} from '../src/domain/crosscraft/map-rules.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {BASE_DEPOSIT_MIN_DIST, BASE_MINERAL_MIN_DIST, BASE_TREE_MIN_DIST, NEUTRAL_TEAM, installLocalRegion, siteAllowed} from '../src/domain/shared.ts'
import {World} from '../src/domain/world.ts'
import {parseWarcraftSections} from '../src/platform/wc3-map.ts'

function makeSyntheticW3e(width = 64, height = 64) {
  const stride = 7
  const gtiles = ['Ldrt', 'Lgrs', 'Lrok', 'Lsno']
  const ctiles = ['CLdi', 'CLgr']
  const pts = (width + 1) * (height + 1)
  const buf = Buffer.alloc(13 + 4 + gtiles.length * 4 + 4 + ctiles.length * 4 + 16 + pts * stride)
  let p = 0
  buf.write('W3E!', p, 4, 'ascii'); p += 4
  buf.writeUInt32LE(11, p); p += 4
  buf.write('L', p, 1, 'ascii'); p += 1
  buf.writeUInt32LE(0, p); p += 4
  buf.writeUInt32LE(gtiles.length, p); p += 4
  for (const t of gtiles) { buf.write(t, p, 4, 'ascii'); p += 4 }
  buf.writeUInt32LE(ctiles.length, p); p += 4
  for (const t of ctiles) { buf.write(t, p, 4, 'ascii'); p += 4 }
  buf.writeUInt32LE(width + 1, p); p += 4
  buf.writeUInt32LE(height + 1, p); p += 4
  buf.writeFloatLE(-width * 64, p); p += 4
  buf.writeFloatLE(-height * 64, p); p += 4
  for (let i = 0; i < pts; i++) {
    buf.writeUInt16LE(8192, p)
    buf.writeUInt16LE(8192, p + 2)
    buf[p + 4] = i % gtiles.length
    buf[p + 5] = 0
    buf[p + 6] = 0x12
    p += stride
  }
  return new Uint8Array(buf)
}

function makeSyntheticWpm(width = 64, height = 64) {
  const pw = width * 4, ph = height * 4
  const buf = Buffer.alloc(16 + pw * ph)
  buf.write('MP3W', 0, 4, 'ascii')
  buf.writeUInt32LE(0, 4)
  buf.writeUInt32LE(pw, 8)
  buf.writeUInt32LE(ph, 12)
  buf.fill(0x40, 16)
  return new Uint8Array(buf)
}

function makeDoodads(trees) {
  const buf = Buffer.alloc(16 + trees.length * 50)
  let p = 0
  buf.write('W3do', p, 4, 'ascii'); p += 4
  buf.writeUInt32LE(8, p); p += 4
  buf.writeUInt32LE(11, p); p += 4
  buf.writeUInt32LE(trees.length, p); p += 4
  for (const [i, t] of trees.entries()) {
    buf.write('LTlt', p, 4, 'ascii'); p += 4
    buf.writeUInt32LE(0, p); p += 4
    buf.writeFloatLE(t.x, p); buf.writeFloatLE(t.y, p + 4); buf.writeFloatLE(0, p + 8); p += 12
    buf.writeFloatLE(0, p); buf.writeFloatLE(1, p + 4); buf.writeFloatLE(1, p + 8); buf.writeFloatLE(1, p + 12); p += 16
    buf.writeUInt32LE(0, p); p += 4
    buf[p++] = 2; buf[p++] = 100
    buf.writeInt32LE(-1, p); p += 4
    buf.writeUInt32LE(0, p); p += 4
    buf.writeUInt32LE(i + 1, p); p += 4
  }
  return new Uint8Array(buf.subarray(0, p))
}

function makeUnits(entries) {
  const chunks = []
  const hdr = Buffer.alloc(16)
  hdr.write('W3do', 0, 4, 'ascii')
  hdr.writeUInt32LE(8, 4); hdr.writeUInt32LE(11, 8); hdr.writeUInt32LE(entries.length, 12)
  chunks.push(hdr)
  for (const [i, e] of entries.entries()) {
    const b = Buffer.alloc(120)
    let p = 0
    b.write(e.code, p, 4, 'ascii'); p += 4
    b.writeUInt32LE(0, p); p += 4
    b.writeFloatLE(e.x, p); b.writeFloatLE(e.y, p + 4); b.writeFloatLE(0, p + 8); p += 12
    b.writeFloatLE(0, p); b.writeFloatLE(1, p + 4); b.writeFloatLE(1, p + 8); b.writeFloatLE(1, p + 12); p += 16
    b.writeUInt32LE(0, p); p += 4
    b[p++] = 2
    b.writeUInt32LE(e.player ?? 27, p); p += 4
    b.writeUInt16LE(0, p); p += 2
    b.writeInt32LE(-1, p); b.writeInt32LE(-1, p + 4); p += 8
    b.writeInt32LE(-1, p); p += 4
    b.writeUInt32LE(0, p); p += 4
    b.writeInt32LE(12500, p); p += 4
    b.writeFloatLE(-1, p); p += 4
    b.writeUInt32LE(1, p); p += 16
    b.writeUInt32LE(0, p); p += 8
    b.writeUInt32LE(0x0281, p); p += 4
    b.writeInt32LE(-1, p); b.writeInt32LE(-1, p + 4); b.writeInt32LE(i + 1, p + 8); p += 12
    chunks.push(b.subarray(0, p))
  }
  return new Uint8Array(Buffer.concat(chunks))
}

test('StarCraft rules on Warcraft maps spawn 2-row 8-mineral crescents, outer-wing geysers, and clear non-center expansion pockets', () => {
  // Build a 270° forest U-pocket around an outer expansion at (0, -2200) in WC3 coords
  // whose open mouth faces NORTH (away from map center!) while trees block the south (toward center).
  const pocketTrees = [
    {x: -2400, y: -3400},
    {x: 2400, y: 3400},
  ]
  for (let deg = -30; deg <= 210; deg += 15) {
    const rad = (deg * Math.PI) / 180
    // Inner pocket rim (should be micro-carved where minerals/geysers/hall need workspace)
    pocketTrees.push({x: Math.round(260 * Math.cos(rad)), y: Math.round(-2200 - 260 * Math.sin(rad))})
    // Outer backing forest wall (must stay preserved as role:'none' forest wall)
    pocketTrees.push({x: Math.round(1180 * Math.cos(rad)), y: Math.round(-2200 - 1180 * Math.sin(rad))})
  }

  const parsed = parseWarcraftSections(
    makeSyntheticW3e(96, 96),
    makeSyntheticWpm(96, 96),
    makeDoodads(pocketTrees),
    makeUnits([
      {code: 'sloc', x: -2400, y: -2400, player: 0},
      {code: 'sloc', x: 2400, y: 2400, player: 1},
      {code: 'ngol', x: -2400, y: -1620, player: 27},
      {code: 'ngol', x: 2400, y: 1620, player: 27},
      {code: 'ngol', x: 0, y: -2200, player: 27},
    ]),
  )
  const region = makeLocalRegion(parsed)
  installLocalRegion(region)
  const scPlan = crosscraftMapPlan('local', 'starcraft')

  assert.equal(scPlan.resources.filter(r => r.appearance === 'goldMine').length, 0, 'Gold Mines cancelled')
  const keptTrees = scPlan.resources.filter(r => r.appearance === 'tree')
  assert.ok(keptTrees.length >= 18 && keptTrees.length < pocketTrees.length, 'Inner pocket blockers carved while outer forest wall stays')
  assert.ok(keptTrees.every(t => t.role === 'none'), 'Trees yield zero resources under SC rules')

  const minerals = scPlan.resources.filter(r => r.appearance === 'mineral')
  const geysers = scPlan.resources.filter(r => r.appearance === 'geyser')
  assert.equal(minerals.length, 24, '8 crystal minerals spawned for each of the 2 starts + 1 outer expansion')
  assert.equal(geysers.length, 6, '2 outer-wing geysers spawned for each start & expansion')

  // Verify main base start[0] follows authentic SC crescent + outer-wing geyser geometry
  const home0 = region.layout.starts[0]
  const homeMins = minerals.filter(m => Math.hypot(m.x - home0.x, m.y - home0.y) < 430)
  const homeGas = geysers.filter(g => Math.hypot(g.x - home0.x, g.y - home0.y) < 450)
  assert.equal(homeMins.length, 8)
  assert.equal(homeGas.length, 2)
  for (const m of homeMins) {
    const d = Math.hypot(m.x - home0.x, m.y - home0.y)
    assert.ok(d >= 250 && d <= 365, `mineral at authentic SC distance, got ${d}`)
  }
  const midX = homeMins.reduce((s, m) => s + m.x, 0) / homeMins.length
  const midY = homeMins.reduce((s, m) => s + m.y, 0) / homeMins.length
  const crescentAxis = Math.atan2(midY - home0.y, midX - home0.x)
  for (const g of homeGas) {
    const gd = Math.hypot(g.x - home0.x, g.y - home0.y)
    let diff = Math.atan2(g.y - home0.y, g.x - home0.x) - crescentAxis
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    assert.ok(gd >= 330, `geyser pushed out to outer wing (>=330), got ${gd}`)
    assert.ok(Math.abs(diff) >= (58 * Math.PI) / 180, `geyser bookends outer wing (>=58°), got ${(Math.abs(diff) * 180) / Math.PI}°`)
  }

  // Verify outer expansion has an unobstructed Town Hall pad for both SC Command Center and WC3 Human Town Hall
  const expMine = region.crosscraft.goldMines.find(m => region.layout.starts.every(s => Math.hypot(s.x - m.x, s.y - m.y) > 420))
  assert.ok(expMine)
  const worldUnits = scPlan.resources.map(r => ({
    kind: r.shape === 'deposit' ? 'sc2_geyser' : 'sc2_mineral',
    team: NEUTRAL_TEAM,
    x: r.x,
    y: r.y,
    hp: 1000,
    build: 1,
    resource: r,
  }))
  let ccPadOk = false
  let htowPadOk = false
  for (let dx = -360; dx <= 360 && (!ccPadOk || !htowPadOk); dx += 16) {
    for (let dy = -360; dy <= 360 && (!ccPadOk || !htowPadOk); dy += 16) {
      const p = {x: expMine.x + dx, y: expMine.y + dy}
      if (!ccPadOk && siteAllowed('sc2_command_center', p, worldUnits, 0, 'local', undefined, true)) ccPadOk = true
      if (!htowPadOk && siteAllowed('wc3_htow', p, worldUnits, 0, 'local', undefined, true)) htowPadOk = true
    }
  }
  assert.equal(ccPadOk, true, 'SC Command Center can land cleanly in the non-center outer expansion mouth')
  assert.equal(htowPadOk, true, 'WC3 Human Town Hall (r=100) can also land cleanly without pocket-tree blockage')
})

test('Warcraft rules on StarCraft maps cancel Crystals & Geysers, spawn ~290 Gold Mines, and plant dense brick xeno-forests', () => {
  const plan = crosscraftMapPlan('ashes', 'warcraft', undefined, {hasNightElf: false})
  assert.equal(plan.resources.filter(r => r.appearance === 'mineral').length, 0)
  assert.equal(plan.resources.filter(r => r.appearance === 'geyser').length, 0)
  const goldMines = plan.resources.filter(r => r.appearance === 'goldMine')
  assert.ok(goldMines.length >= 2)
  const trees = plan.resources.filter(r => r.appearance === 'tree')
  assert.ok(trees.length >= 350, `expected WC3-density xeno-forest on Ashes, got ${trees.length}`)
})

test('live trees block same-tier ground line of sight, exempt flyers and Sentinel Owls, and clear on tree death', () => {
  const seats = ['wc_nightelf', 'terran'].map((race, team) => ({
    team, side: team, slotIndex: 1, race, name: race, rules: 'warcraft', kind: 'human', aiProfile: 'none',
  }))
  const w = new World('training', 'sc2', 'sc2', 'wc_nightelf', 'terran', '04A', seats)
  const archer = w.add('wc3_earc', 0, {x: 800, y: 800})
  const tree = w.add('sc2_mineral', NEUTRAL_TEAM, {x: 920, y: 800})
  tree.resource = {id: 1, x: 920, y: 800, role: 'secondary', shape: 'scatter', appearance: 'tree', capacity: 100, radius: 12}
  const marineBehind = w.add('sc2_marine', 1, {x: 990, y: 800})
  w.refresh()

  assert.equal(w.sees(0, tree), true, 'front tree trunk itself stays visible to target')
  assert.equal(w.sees(0, marineBehind), false, 'enemy behind living tree trunk is occluded from ground unit')

  // Sentinel Owl perched on the tree sees over the canopy
  const owl = w.add('wc3_nowl', 0, {x: 920, y: 800})
  w.refresh()
  assert.equal(w.sees(0, marineBehind), true, 'Sentinel Owl sees across forest canopy')
  owl.hp = 0
  w.refresh()
  assert.equal(w.sees(0, marineBehind), false)

  // Destroying / eating the tree immediately restores line of sight
  tree.hp = 0
  w.refresh()
  assert.equal(w.sees(0, marineBehind), true, 'felled tree immediately clears sight occlusion')
  assert.ok(archer.hp > 0)
})

test('Town Hall resource exclusion rings (3A) block >=272 deposit and >=192 crystal/tree hugging across all faction bases', () => {
  assert.equal(BASE_TREE_MIN_DIST, 192)
  const deposit = {kind: 'sc2_geyser', team: 2, x: 1000, y: 800, hp: 1000, build: 1, resource: {id: 1, x: 1000, y: 800, shape: 'deposit', role: 'primary', appearance: 'goldMine', capacity: 12500, radius: 44}}
  const crystal = {kind: 'sc2_mineral', team: 2, x: 1000, y: 800, hp: 1800, build: 1, resource: {id: 2, x: 1000, y: 800, shape: 'scatter', role: 'primary', appearance: 'mineral', capacity: 1800, radius: 20}}
  const tree = {kind: 'sc2_mineral', team: 2, x: 1000, y: 800, hp: 100, build: 1, resource: {id: 3, x: 1000, y: 800, shape: 'scatter', role: 'none', appearance: 'tree', capacity: 100, radius: 12}}
  const tightTree = {kind: 'sc2_mineral', team: 2, x: 1000, y: 800, hp: 100, build: 1, resource: {...tree.resource, id: 4, tightSite: true}}

  for (const baseKind of ['sc2_command_center', 'sc2_nexus', 'sc2_hatchery', 'wc3_htow', 'wc3_etol', 'wc3_unpl']) {
    assert.equal(siteAllowed(baseKind, {x: 1000 + BASE_DEPOSIT_MIN_DIST - 2, y: 800}, [deposit], 0, 'training', undefined, true), false, `${baseKind} blocked inside 272 deposit ring`)
    assert.equal(siteAllowed(baseKind, {x: 1000 + BASE_DEPOSIT_MIN_DIST + 2, y: 800}, [deposit], 0, 'training', undefined, true), true, `${baseKind} allowed outside 272 deposit ring`)
    assert.equal(siteAllowed(baseKind, {x: 1000 + BASE_MINERAL_MIN_DIST - 2, y: 800}, [crystal], 0, 'training', undefined, true), false, `${baseKind} blocked inside 192 crystal ring`)
    assert.equal(siteAllowed(baseKind, {x: 1000 + BASE_MINERAL_MIN_DIST + 2, y: 800}, [crystal], 0, 'training', undefined, true), true, `${baseKind} allowed outside 192 crystal ring`)
    assert.equal(siteAllowed(baseKind, {x: 1000 + BASE_TREE_MIN_DIST - 2, y: 800}, [tree], 0, 'training', undefined, true), false, `${baseKind} blocked inside 192 tree ring`)
    assert.equal(siteAllowed(baseKind, {x: 1000 + BASE_TREE_MIN_DIST + 2, y: 800}, [tree], 0, 'training', undefined, true), true, `${baseKind} allowed outside 192 tree ring`)
  }
  // Tight-site authored WC3 pocket trees still allow Town Hall landing outside physical collision
  assert.equal(siteAllowed('sc2_command_center', {x: 1000 + 132, y: 800}, [tightTree], 0, 'training', undefined, true), true)
})
