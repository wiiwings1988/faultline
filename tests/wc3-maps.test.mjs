import assert from 'node:assert/strict'
import test from 'node:test'
import {deflateRawSync} from 'node:zlib'
import {crosscraftMapPlan} from '../src/domain/crosscraft/map-rules.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {installLocalRegion} from '../src/domain/shared.ts'
import {Sim} from '../src/domain/sim.ts'
import {readPackedScenarioMap} from '../src/platform/local-map.ts'
import {encodeRoomMessage, decodeRoomMessage} from '../src/platform/room-layout.ts'
import {isPackedWarcraftBlob, parsePackedWarcraftBlob, parseWarcraftSections} from '../src/platform/wc3-map.ts'

function makeSyntheticW3e(version, width = 64, height = 64, withRiverTrench = false) {
  const stride = version === 12 ? 8 : 7
  const gtiles = version === 12
    ? Array.from({length: 20}, (_, i) => `L${String(i).padStart(3, '0')}`)
    : ['Ldrt', 'Lgrs', 'Lrok', 'Lsno']
  const ctiles = ['CLdi', 'CLgr']
  const pts = (width + 1) * (height + 1)
  const headerLen = 13 + 4 + gtiles.length * 4 + 4 + ctiles.length * 4 + 16
  const buf = Buffer.alloc(headerLen + pts * stride)
  let p = 0
  buf.write('W3E!', p, 4, 'ascii'); p += 4
  buf.writeUInt32LE(version, p); p += 4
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

  for (let y = 0; y <= height; y++) {
    for (let x = 0; x <= width; x++) {
      const inRiver = withRiverTrench && x >= 30 && x <= 34
      const layer = inRiver ? 0 : 2
      const tex = (x + y) % gtiles.length
      buf.writeUInt16LE(8192, p)
      buf.writeUInt16LE(8192, p + 2)
      if (version === 12) {
        buf[p + 4] = tex & 0x3f
        buf[p + 5] = inRiver ? 0x01 : 0x00
        buf[p + 6] = 0
        buf[p + 7] = 0x10 | layer
      } else {
        buf[p + 4] = (inRiver ? 0x40 : 0x00) | (tex & 0x0f)
        buf[p + 5] = 0
        buf[p + 6] = 0x10 | layer
      }
      p += stride
    }
  }
  return new Uint8Array(buf)
}

function makeSyntheticWpm(width = 64, height = 64, withBridge = false) {
  const pw = width * 4, ph = height * 4
  const buf = Buffer.alloc(16 + pw * ph)
  buf.write('MP3W', 0, 4, 'ascii')
  buf.writeUInt32LE(0, 4)
  buf.writeUInt32LE(pw, 8)
  buf.writeUInt32LE(ph, 12)
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const inRiver = withBridge && x >= 120 && x < 136
      const onBridgeDeck = inRiver && y >= 124 && y < 132
      // 0x40 = NoWater (dry), 0x02 = NoWalk, 0x08 = NoBuild
      let flags = 0x40
      if (onBridgeDeck) flags = 0x08 // walkable over water (bridge deck, unbuildable)
      else if (inRiver) flags = 0x02 | 0x08 // unwalkable deep water
      buf[16 + y * pw + x] = flags
    }
  }
  return new Uint8Array(buf)
}

function makeSyntheticDoodads(entries) {
  const buf = Buffer.alloc(16 + entries.length * 54)
  let p = 0
  buf.write('W3do', p, 4, 'ascii'); p += 4
  buf.writeUInt32LE(8, p); p += 4
  buf.writeUInt32LE(11, p); p += 4
  buf.writeUInt32LE(entries.length, p); p += 4
  for (const [i, e] of entries.entries()) {
    buf.write(e.code, p, 4, 'ascii'); p += 4
    buf.writeUInt32LE(0, p); p += 4
    buf.writeFloatLE(e.x, p); buf.writeFloatLE(e.y, p + 4); buf.writeFloatLE(0, p + 8); p += 12
    buf.writeFloatLE(0, p); buf.writeFloatLE(1, p + 4); buf.writeFloatLE(1, p + 8); buf.writeFloatLE(1, p + 12); p += 16
    // Exercise null 4-byte skin ID on subversion 11
    buf.writeUInt32LE(0, p); p += 4
    buf[p++] = 2
    buf[p++] = 100
    buf.writeInt32LE(-1, p); p += 4
    buf.writeUInt32LE(0, p); p += 4
    buf.writeUInt32LE(i + 1, p); p += 4
  }
  return new Uint8Array(buf.subarray(0, p))
}

function makeSyntheticUnits(entries) {
  const chunks = []
  const hdr = Buffer.alloc(16)
  hdr.write('W3do', 0, 4, 'ascii')
  hdr.writeUInt32LE(8, 4)
  hdr.writeUInt32LE(11, 8)
  hdr.writeUInt32LE(entries.length, 12)
  chunks.push(hdr)
  for (const [i, e] of entries.entries()) {
    const b = Buffer.alloc(140)
    let p = 0
    b.write(e.code, p, 4, 'ascii'); p += 4
    b.writeUInt32LE(0, p); p += 4
    b.writeFloatLE(e.x, p); b.writeFloatLE(e.y, p + 4); b.writeFloatLE(0, p + 8); p += 12
    b.writeFloatLE(0, p); b.writeFloatLE(1, p + 4); b.writeFloatLE(1, p + 8); b.writeFloatLE(1, p + 12); p += 16
    // Null skin ID on some entries, ASCII skin on others
    if (i % 2 === 0) { b.writeUInt32LE(0, p); p += 4 }
    else { b.write(e.code, p, 4, 'ascii'); p += 4 }
    b[p++] = 2
    b.writeUInt32LE(e.player ?? 27, p); p += 4
    b.writeUInt16LE(0, p); p += 2
    b.writeInt32LE(-1, p); b.writeInt32LE(-1, p + 4); p += 8
    b.writeInt32LE(-1, p); p += 4
    b.writeUInt32LE(0, p); p += 4 // 0 item sets
    b.writeInt32LE(e.gold ?? 12500, p); p += 4
    b.writeFloatLE(-1, p); p += 4
    b.writeUInt32LE(1, p); p += 16 // hero level + attrs
    b.writeUInt32LE(0, p); p += 4 // inv
    b.writeUInt32LE(0, p); p += 4 // abil
    // Exercise non-0/1/2 randomFlag (like 0x0281 in (4)roundabout.w3x) AND randomMode=2 table
    if (e.randomTable) {
      b.writeUInt32LE(2, p); p += 4
      b.writeUInt32LE(e.randomTable.length, p); p += 4
      for (const [cid, wt] of e.randomTable) {
        b.write(cid, p, 4, 'ascii'); p += 4
        b.writeUInt32LE(wt, p); p += 4
      }
    } else {
      b.writeUInt32LE(0x0281, p); p += 4
    }
    b.writeInt32LE(-1, p); b.writeInt32LE(-1, p + 4); b.writeInt32LE(i + 1, p + 8); p += 12
    chunks.push(b.subarray(0, p))
  }
  return new Uint8Array(Buffer.concat(chunks))
}

function packWc3l(w3e, wpm, doo, units) {
  const slice = arr => {
    const b = Buffer.alloc(4 + arr.byteLength)
    b.writeUInt32LE(arr.byteLength, 0)
    Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength).copy(b, 4)
    return b
  }
  return new Uint8Array(Buffer.concat([
    Buffer.from('WC3L', 'ascii'),
    slice(w3e), slice(wpm), slice(doo), slice(units),
  ]))
}

test('W3E v12, W3do v8.11 null skins, bridge decks, tree filtering and WC3L packed blobs work end-to-end', async () => {
  const w3e = makeSyntheticW3e(12, 64, 64, true)
  const wpm = makeSyntheticWpm(64, 64, true)
  // Include real trees (LTlt, Yts1) plus false-positive `code[1]==="T"` bridge & blocker codes (LT10, YTpb)
  const doo = makeSyntheticDoodads([
    {code: 'LTlt', x: -3200, y: -3200},
    {code: 'Yts1', x: 3200, y: 3200},
    {code: 'LT10', x: 0, y: 0},
    {code: 'YTpb', x: -2400, y: -2400},
  ])
  // Include duplicate start marker + random creep table uDNR
  const units = makeSyntheticUnits([
    {code: 'sloc', x: -2400, y: -2400, player: 0},
    {code: 'sloc', x: -2400, y: -2400, player: 2},
    {code: 'sloc', x: 2400, y: 2400, player: 1},
    {code: 'ngol', x: -2400, y: -1760, player: 27, gold: 15000},
    {code: 'ngol', x: 2400, y: 1760, player: 27, gold: 15000},
    {code: 'uDNR', x: -800, y: 800, player: 24, randomTable: [['nogr', 60], ['ngno', 40]]},
  ])

  const parsed = parseWarcraftSections(w3e, wpm, doo, units)
  assert.equal(parsed.starts.length, 2, 'overlapping sloc markers are deduplicated')
  assert.equal(parsed.minerals.length, 2, 'only real trees are imported; LT10 bridge and YTpb blocker are excluded')
  assert.equal(parsed.vents.length, 2)
  assert.equal(parsed.crosscraft?.neutrals[0]?.kindId, 'wc3_nogr', 'uDNR randomMode=2 resolves highest-weight creep code')
  assert.equal(parsed.crosscraft?.ground?.labels.length, 20, 'W3E v12 >16 ground tile brushes preserved')

  const region = makeLocalRegion(parsed)
  assert.equal(region.art?.elevation, undefined, 'authored heights skip terrace*72 relief spikes')
  // Bridge centre at world (1536, 1536) stays near bank level (0) while unwalkable river at (1536, 600) is submerged (< -36)
  assert.ok(region.heightAt(1536, 1536) >= -5, `bridge deck should match bank height, got ${region.heightAt(1536, 1536)}`)
  assert.ok(region.fieldAt(1536, 600).bed <= -40, 'unwalkable river trench remains submerged')

  // Round-trip through WC3L raw-DEFLATE shard and multiplayer room wire codec
  const wc3l = packWc3l(w3e, wpm, doo, units)
  assert.equal(isPackedWarcraftBlob(wc3l), true)
  assert.deepEqual(parsePackedWarcraftBlob(wc3l).starts, parsed.starts)
  const deflated = new Uint8Array(deflateRawSync(wc3l))
  const unpacked = await readPackedScenarioMap(deflated, new Uint8Array(0))
  assert.deepEqual(unpacked.starts, parsed.starts)
  assert.equal(unpacked.minerals.length, 2)

  const wire = encodeRoomMessage({type: 'set_map', customLayout: unpacked})
  const decoded = decodeRoomMessage(wire)
  assert.equal(decoded.customLayout.crosscraft.ground.labels.length, 20)

  installLocalRegion(region)
  assert.ok(crosscraftMapPlan('local', 'starcraft').resources.length >= 4)
  assert.ok(crosscraftMapPlan('local', 'warcraft').camps.length >= 1)
})

test('rejects non-melee Warcraft layouts missing gold mines or trees', () => {
  const w3e = makeSyntheticW3e(11, 64, 64, false)
  const wpm = makeSyntheticWpm(64, 64, false)
  const emptyDoo = makeSyntheticDoodads([{code: 'LT10', x: 0, y: 0}])
  const units = makeSyntheticUnits([
    {code: 'sloc', x: -1600, y: -1600, player: 0},
    {code: 'sloc', x: 1600, y: 1600, player: 1},
    {code: 'ngol', x: -1600, y: -1000, player: 27},
  ])
  assert.throws(() => parseWarcraftSections(w3e, wpm, emptyDoo, units), /标准对战地图/)
})

test('StarCraft maps plant alien xeno-trees under Warcraft rules or with Night Elf, and omit extra trees otherwise', () => {
  const makeSeats = (races, rules) => races.map((race, team) => ({
    race, team, side: team, slotIndex: 1, kind: 'human', rules, name: race, aiProfile: 'none',
  }))

  // 1) Warcraft rules on a StarCraft map (even pure StarCraft factions) -> plants xeno-trees
  const wcRulesSim = new Sim('sc2', 'ashes', 'sc2', 'terran', 'zerg', 'none', undefined,
    makeSeats(['terran', 'zerg'], 'warcraft'), 'legacy', 11)
  const wcTrees = wcRulesSim.world.actors.filter(a => a.resource?.appearance === 'tree')
  assert.ok(wcTrees.length >= 40, `expected multi-layer xeno groves under warcraft rules, got ${wcTrees.length}`)
  assert.ok(wcTrees.every(a => a.resource?.treeStyle === 'xeno' && a.customName === '异星林木'))

  // 2) StarCraft rules WITH Night Elf on a StarCraft map -> plants xeno-trees
  const neSim = new Sim('sc2', 'ashes', 'sc2', 'wc_nightelf', 'protoss', 'none', undefined,
    makeSeats(['wc_nightelf', 'protoss'], 'starcraft'), 'legacy', 11)
  const neTrees = neSim.world.actors.filter(a => a.resource?.appearance === 'tree')
  assert.ok(neTrees.length >= 30, `expected tactical xeno groves when Night Elf is present, got ${neTrees.length}`)
  assert.ok(neTrees.every(a => a.resource?.treeStyle === 'xeno'))

  // 3) StarCraft rules WITHOUT Night Elf on a StarCraft map -> 0 planted trees
  for (const pair of [['terran', 'zerg'], ['wc_orc', 'protoss']]) {
    const noNeSim = new Sim('sc2', 'ashes', 'sc2', pair[0], pair[1], 'none', undefined,
      makeSeats(pair, 'starcraft'), 'legacy', 11)
    const planted = noNeSim.world.actors.filter(a => a.resource?.appearance === 'tree')
    assert.equal(planted.length, 0, `${pair.join(' vs ')} under StarCraft rules should not plant extra trees`)
  }
})
