// PLACEHOLDER_SC1: Offline builder that extracts lossless terrain/resource CHK sections from local `map/`
// into compact on-demand chunk packs under `src/presentation/maps/packs/` + `catalog.generated.ts`.
// Category taxonomy:
//  - `competitive`: Merged Esports/Ladder (`02`) + Lost Temple (`01` + root) + Standard Melee (`03`) + Observer (`05`),
//                   tagged with `subtag`: `'esports' | 'lt' | 'melee' | 'observer'`
//  - Community (`04-社区地图`), split mechanically by gameplay style:
//      * `comm_rich`   — 富矿爽图（叠矿无限矿 / $$$ / Fastest / BGH 高资源爆兵）
//      * `comm_island` — 空投岛战（BFS 验证出生点陆路隔绝，需空投/空军决战）
//      * `comm_rush`   — 快攻竞技（64格袖珍快攻、独木桥狭路对抗、预设部队微操/特殊对抗）
//      * `comm_macro`  — 常规团战（社区均衡运营对战与 5–8 人大型团战混战）
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir, readdir, readFile, rm, writeFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import {join} from 'node:path'
import {deflateRawSync} from 'node:zlib'
import {readLayoutMember, readScenario} from '../src/platform/mpq.ts'
import {parsePackedWarcraftBlob, parseWarcraftSections, readWarcraftCustomTrees, readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {parseScenario} from '../src/platform/scenario.ts'
import {decorations} from '../src/platform/field-art.ts'
import {inflateBounded} from '../src/platform/unpack-sector.ts'

const assetHook = registerHooks({
  load(url, context, next) {
    if (/\.(?:png|webp|jpe?g|glb|bin)$/i.test(url)) {
      return {format: 'module', shortCircuit: true, source: 'export default ' + JSON.stringify(url)}
    }
    return next(url, context)
  },
})
const [{originalInfo, resolveSource}, {surfaceIds}] = await Promise.all([
  import('../src/presentation/stage/environment/source-layout.mjs'),
  import('../src/presentation/stage/environment/atlas-materials.mjs'),
])
assetHook.deregister()

const CSV_PATH = 'map/地图索引.csv'
const WC3_CSV_PATH = 'map/wc3/魔兽地图索引.csv'
const OUT_DIR = 'src/presentation/maps'
const PACKS_DIR = join(OUT_DIR, 'packs')
// The sharding budget uses the original layout payload so a new scenery
// layer will not move older entries between downloadable modules.
const LAYOUT_SHARD_TEXT_BYTES = 2_200_000

// Explicit iconic representatives for `competitive` (covers esports, lt, melee, observer)
const COMPETITIVE_FEATURED = [
  '02-赛事与天梯/ShieldBattery/Fighting Spirit 1.4.scx',
  '02-赛事与天梯/SSCAIT/(4)CircuitBreaker.scx',
  '02-赛事与天梯/SSCAIT/(4)Python.scx',
  '02-赛事与天梯/SSCAIT/(4)Andromeda.scx',
  '02-赛事与天梯/AIIDE2024/(4)Polypoid_1.65.scx',
  '02-赛事与天梯/SSCAIT/(2)Destination.scx',
  '02-赛事与天梯/SSCAIT/(2)HeartbreakRidge.scx',
  '02-赛事与天梯/ShieldBattery/Big Game Hunters.scm',
  'Lost-Temple.scm',
  '01-LT变体/(4)Lost Temple Speed.scx',
  '01-LT变体/(2)Ancient Lost Temple.scm',
  '03-对战合集/2起点/Ar3sgice/(2)Indian Lament V2.10.scx',
  '03-对战合集/2起点/Ar3sgice/(2)Neo Bifrost2.0.scx',
  '03-对战合集/4起点/Ar3sgice/(4)Avant Garde II.scx',
  '05-观战版/Ar3sgice/(2)Spring Of Green(OB).scx',
  '05-观战版/Ar3sgice/(4)GoodNight(OB).scx',
]

// Curated iconic Warcraft III melee representatives pre-bundled in `pack-featured`
const WC3_FEATURED = [
  '02-冰封王座官方/(2)echoisles.w3x',
  '02-冰封王座官方/(4)twistedmeadows.w3x',
  '02-冰封王座官方/(2)terenasstand_lv.w3x',
  '04-W3C赛事与天梯/1v1_2v2_TurtleRock_v2.0.w3x',
  '03-官方社区天梯/(2)amazonia.w3x',
  '03-官方社区天梯/(2)lastrefuge_s2_v1.5.w3x',
  '03-官方社区天梯/(2)autumnleaves_s2_v2.0.w3x',
  '03-官方社区天梯/(2)concealedhill.w3x',
  '03-官方社区天梯/(2)northernisles.w3x',
  '03-官方社区天梯/(2)shallowgrave_s2_v1.5.w3x',
  '02-冰封王座官方/(4)losttemple.w3x',
  '02-冰封王座官方/(6)gnollwood.w3x',
  '01-混乱之治官方/(2)bootybay.w3m',
  '02-冰封王座官方/(8)marketsquare.w3x',
]

// Built-in Warcraft III scripted UGC masterpieces shipped directly in the build (`pack-wc3-ugc`, builtin: true)
const WC3_UGC_FLAGSHIP = [
  {
    explicitId: 'wc3_ugc_zhensan_39d',
    relPath: 'ugc/真三国无双-V3.9d经典版.w3x',
    title: '真·三国无双 V3.9d',
    era: '三国古战场',
    source: 'Lovemoon03 (V3.9d 经典原版)',
    starts: 10,
    flagshipShard0: true,
  },
  {
    explicitId: 'wc3_ugc_jiange_25',
    relPath: 'ugc/守卫剑阁-纵横天下2.5.w3x',
    title: '守卫剑阁·纵横天下 2.5',
    era: '蜀汉剑阁关',
    source: '纵横天下 2.5 经典防守版',
    starts: 8,
    flagshipShard0: true,
  },
  {
    explicitId: 'wc3_ugc_blizzard_td',
    relPath: '90-暂不兼容/(6)blizzardtd.w3x',
    title: '暴雪官方塔防（Blizzard TD）',
    era: '星际监狱迷宫',
    source: 'Blizzard Entertainment (TFT 官方经典塔防)',
    starts: 6,
    flagshipShard0: true,
  },
]
const WC3_UGC_EXTRA_PATH = 'scripts/wc3-ugc-100.json'
const WC3_UGC_EXTRA = existsSync(WC3_UGC_EXTRA_PATH)
  ? JSON.parse(await readFile(WC3_UGC_EXTRA_PATH, 'utf8'))
  : []
const WC3_UGC_BUILTIN = [...WC3_UGC_FLAGSHIP, ...WC3_UGC_EXTRA]
const WC3_UGC_SHARD_TEXT_BYTES = 4_800_000

const PACK_META = [
  {
    id: 'pack-featured',
    name: '各玩法精选代表图（随端预置 · 星际 & 魔兽）',
    category: 'featured',
    desc: '覆盖星际与魔兽Ⅲ赛事天梯（含 Echo Isles、Twisted Meadows、Turtle Rock、Fighting Spirit、LT）及社区四大玩法类型的代表名图，随端预置无需下载即可直接预览与开战。',
    builtin: true,
  },
  {
    id: 'pack-wc3-ugc',
    name: '魔兽争霸Ⅲ · 经典 UGC 百图名作合集（随端内置）',
    category: 'comm_macro',
    desc: '随端直接内置《真·三国无双》《守卫剑阁》《暴雪官方塔防》《澄海 3C》《DotA》《仙之侠道》《天地劫》《神之墓地》《元素塔防》《宝石塔防》《军团战争》等百余张经典魔兽 UGC 名作，按需分片即点即玩。',
    builtin: true,
  },
  {
    id: 'pack-wc3-official',
    name: '魔兽争霸Ⅲ · 官方经典与天梯地图包',
    category: 'competitive',
    desc: '收录《混乱之治》《冰封王座》及官方天梯赛季内置经典对战地图（1v1 / 2v2 / 3v3 / 4v4 / 6–12 人大图）。',
    builtin: false,
  },
  {
    id: 'pack-wc3-w3c',
    name: '魔兽争霸Ⅲ · W3Champions 赛事天梯包',
    category: 'competitive',
    desc: '收录 W3Champions 历届赛季与锦标赛标准竞技对战地图（1v1 / 2v2 / 4v4 / Tournament）。',
    builtin: false,
  },
  {
    id: 'pack-wc3-ffa',
    name: '魔兽争霸Ⅲ · 混战 FFA 与特殊对抗包',
    category: 'comm_macro',
    desc: '收录 W3Champions 多人混战（FFA）与全随机（ATR）竞技地图，适合多人混战与跨族大乱斗。',
    builtin: false,
  },
  {
    id: 'pack-competitive-pro',
    name: '赛事天梯 · LT · 观战版地图包',
    category: 'competitive',
    desc: '收录职业联赛天梯（ASL / KeSPA / ShieldBattery / SSCAIT）、失落神庙全变体及赛事裁判观战版（OB）地图。',
    builtin: false,
  },
  {
    id: 'pack-competitive-melee',
    name: '标准对战合集扩展包',
    category: 'competitive',
    desc: '收录 580 余张经典常规对战地图，覆盖双人单挑、三人鼎立、四人对称及八人混战布局。',
    builtin: false,
  },
  {
    id: 'pack-comm-rich',
    name: '社区 · 富矿爽图扩展包',
    category: 'comm_rich',
    desc: '收录叠矿无限矿（Fastest）、$$$ 富矿与 BGH 高资源爽快爆兵社区地图。',
    builtin: false,
  },
  {
    id: 'pack-comm-island',
    name: '社区 · 空投岛战扩展包',
    category: 'comm_island',
    desc: '收录出生基地陆路隔绝的孤岛、浮空平台与跨海空投决战地图。',
    builtin: false,
  },
  {
    id: 'pack-comm-rush',
    name: '社区 · 快攻与特殊对抗包',
    category: 'comm_rush',
    desc: '收录 64 格袖珍短兵快攻图、独木桥峡谷狭路图及预设阵地微操/特殊对抗地图。',
    builtin: false,
  },
  {
    id: 'pack-comm-macro',
    name: '社区 · 常规运营与多人团战包',
    category: 'comm_macro',
    desc: '收录玩家社区创作的均衡多矿运营图与 5–8 人大型团战混战地图。',
    builtin: false,
  },
]

function parseCsvLine(line) {
  const out = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out
}

function makeSection(tag4, payload) {
  const buf = Buffer.allocUnsafe(8 + payload.length)
  buf.write(tag4, 0, 4, 'ascii')
  buf.writeInt32LE(payload.length, 4)
  Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).copy(buf, 8)
  return buf
}

function makeLengthSlice(payload) {
  const buf = Buffer.allocUnsafe(4 + payload.byteLength)
  buf.writeUInt32LE(payload.byteLength, 0)
  Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).copy(buf, 4)
  return buf
}

/** Strips non-tree decorations and trailing special doodads from war3map.doo into compact W3do v8.9 records. */
function stripWarcraftDoodads(doodads, treeCodes) {
  const dv = new DataView(doodads.buffer, doodads.byteOffset, doodads.byteLength)
  const sig = String.fromCharCode(doodads[0], doodads[1], doodads[2], doodads[3])
  if (sig !== 'W3do') throw new Error('Invalid war3map.doo signature')
  const ver = dv.getUint32(4, true)
  const subver = dv.getUint32(8, true)
  const count = dv.getUint32(12, true)
  let p = 16
  const kept = []
  const hasAsciiSkin = off => {
    if (off + 4 > doodads.byteLength) return false
    for (let k = 0; k < 4; k++) {
      const b = doodads[off + k]
      if (b < 48 || b > 122) return false
    }
    return true
  }
  for (let i = 0; i < count; i++) {
    const code = String.fromCharCode(doodads[p], doodads[p + 1], doodads[p + 2], doodads[p + 3])
    const geomSlice = doodads.subarray(p + 4, p + 36) // variation(4) + x,y,z,angle,sx,sy,sz(28)
    p += 36
    if (subver >= 11 || hasAsciiSkin(p)) p += 4
    const flags = doodads[p++]
    const life = doodads[p++]
    if (ver >= 8) {
      p += 4
      const sets = dv.getUint32(p, true); p += 4
      for (let s = 0; s < sets; s++) {
        const sz = dv.getUint32(p, true); p += 4 + sz * 8
      }
    }
    const creationId = dv.getUint32(p, true); p += 4
    if (flags && life && treeCodes.has(code)) {
      const rec = Buffer.alloc(50)
      // Normalize any custom w3b tree rawcode to standard LTlt so runtime needs no war3map.w3b
      const stdCode = /^[A-Z][Tts][a-z0-9]{2}$/.test(code) ? code : 'LTlt'
      rec.write(stdCode, 0, 4, 'latin1')
      Buffer.from(geomSlice.buffer, geomSlice.byteOffset, 32).copy(rec, 4)
      rec[36] = flags
      rec[37] = life
      rec.writeInt32LE(-1, 38)
      rec.writeUInt32LE(0, 42)
      rec.writeUInt32LE(creationId, 46)
      kept.push(rec)
    }
  }
  const hdr = Buffer.alloc(16)
  hdr.write('W3do', 0, 4, 'ascii')
  hdr.writeUInt32LE(8, 4)
  hdr.writeUInt32LE(9, 8)
  hdr.writeUInt32LE(kept.length, 12)
  return Buffer.concat([hdr, ...kept], 16 + kept.length * 50)
}

function stripWarcraftTerrainEntropy(land) {
  const out = Buffer.from(land.buffer, land.byteOffset, land.byteLength)
  const dv = new DataView(out.buffer, out.byteOffset, out.byteLength)
  const ver = dv.getUint32(4, true)
  const stride = ver === 12 ? 8 : 7
  let p = 13
  const ng = dv.getUint32(p, true); p += 4 + ng * 4
  const nc = dv.getUint32(p, true); p += 4 + nc * 4
  const mx = dv.getUint32(p, true), my = dv.getUint32(p + 4, true); p += 16
  const pts = mx * my
  for (let i = 0; i < pts; i++) {
    const off = p + i * stride
    // Zero unused waterAndEdge(2..3), random tile variation, and cliff texture upper nibble
    out[off + 2] = 0
    out[off + 3] = 0
    if (ver === 12) {
      out[off + 4] &= 0x7f
      out[off + 5] = 0
      out[off + 6] = 0
      out[off + 7] &= 0x0f
    } else {
      out[off + 4] &= 0x1f
      out[off + 5] = 0
      out[off + 6] &= 0x0f
    }
  }
  return out
}

async function analyzeAndStripWc3(rawBytes) {
  const [land, path, doodads, units, w3b] = await Promise.all([
    readLayoutMember(rawBytes, 'WAR3MAP.W3E'),
    readLayoutMember(rawBytes, 'WAR3MAP.WPM'),
    readLayoutMember(rawBytes, 'WAR3MAP.DOO'),
    readLayoutMember(rawBytes, 'WAR3MAPUNITS.DOO'),
    readLayoutMember(rawBytes, 'WAR3MAP.W3B').catch(() => undefined),
  ])
  const treeCodes = readWarcraftCustomTrees(w3b)
  const minLand = stripWarcraftTerrainEntropy(land)
  const minDoo = stripWarcraftDoodads(doodads, treeCodes)
  const packed = Buffer.concat([
    Buffer.from('WC3L', 'ascii'),
    makeLengthSlice(minLand),
    makeLengthSlice(path),
    makeLengthSlice(minDoo),
    makeLengthSlice(units),
  ])
  const parsed = parsePackedWarcraftBlob(new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength))
  return {packed, parsed}
}

/** Extracts minimal CHK sections + counts active-player preplaced combat units (`owner <= 7`). */
function analyzeAndStripChk(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const found = new Map()
  let p = 0
  while (p + 8 <= bytes.length) {
    const tag = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3])
    const len = view.getInt32(p + 4, true)
    p += 8
    if (len < 0 || len > bytes.length - p) throw new Error('Invalid CHK section')
    if (tag === 'DIM ' || tag === 'ERA ' || tag === 'MTXM' || tag === 'UNIT' || tag === 'DD2 ' || tag === 'THG2') {
      let arr = found.get(tag)
      if (!arr) { arr = []; found.set(tag, arr) }
      arr.push(bytes.subarray(p, p + len))
    }
    p += len
  }

  const dimRaw = found.get('DIM ')?.at(-1)
  const eraRaw = found.get('ERA ')?.at(-1)
  if (!dimRaw || dimRaw.length < 4 || !eraRaw || eraRaw.length < 2) {
    throw new Error('Missing DIM or ERA')
  }
  const dimDv = new DataView(dimRaw.buffer, dimRaw.byteOffset, 4)
  const width = dimDv.getUint16(0, true)
  const height = dimDv.getUint16(2, true)
  const dimPayload = new Uint8Array(dimRaw.buffer, dimRaw.byteOffset, 4)
  const eraPayload = new Uint8Array(eraRaw.buffer, eraRaw.byteOffset, 2)

  const grid = new Uint8Array(width * height * 2)
  for (const layer of found.get('MTXM') ?? []) {
    grid.set(layer.subarray(0, grid.length))
  }

  const keptUnits = []
  let playerCombatUnits = 0
  for (const entries of found.get('UNIT') ?? []) {
    const uDv = new DataView(entries.buffer, entries.byteOffset, entries.byteLength)
    for (let off = 0; off + 36 <= entries.length; off += 36) {
      const type = uDv.getUint16(off + 8, true)
      const owner = entries[off + 16]
      if (type === 214 || type === 188 || (type >= 176 && type <= 178)) {
        keptUnits.push(entries.subarray(off, off + 36))
      } else if (owner <= 7 && ![89, 90, 93, 94, 95, 96, 101, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213].includes(type)) {
        playerCombatUnits++
      }
    }
  }
  const unitPayload = new Uint8Array(keptUnits.length * 36)
  keptUnits.forEach((u, idx) => unitPayload.set(u, idx * 36))

  const minChk = Buffer.concat([
    makeSection('DIM ', dimPayload),
    makeSection('ERA ', eraPayload),
    makeSection('MTXM', grid),
    makeSection('UNIT', unitPayload),
  ])
  // Keep just the visual anchors. Owner, trap/door state, unit sprites,
  // triggers, strings, external media and scripts never enter this layer.
  const marks = decorations(width, height, found.get('DD2 ') ?? [], found.get('THG2') ?? [])
  const sections = [minChk]
  for (const [tag, stride] of [['DD2 ', 8], ['THG2', 10]]) {
    const sprite = tag === 'THG2'
    const list = marks.filter(entry => entry.sprite === sprite)
    if (!list.length) continue
    const records = Buffer.alloc(list.length * stride)
    list.forEach(({code, x, z}, i) => {
      const offset = i * stride
      records.writeUInt16LE(code, offset)
      records.writeUInt16LE(x / 2, offset + 2)
      records.writeUInt16LE(z / 2, offset + 4)
      if (sprite) records.writeUInt16LE(0x1000, offset + 8)
    })
    sections.push(makeSection(tag, records))
  }
  const fullLayout = sections.length === 1 ? minChk : Buffer.concat(sections)
  return {minChk, fullLayout, playerCombatUnits}
}

/** BFS walkability check: returns false if `starts[0]` has zero walkable ground path to any other start. */
function areStartsGroundConnected(d) {
  if (d.starts.length < 2) return true
  const cols = d.columns, rows = d.rows
  const sx = Math.max(0, Math.min(cols - 1, Math.floor(d.starts[0].x / 16)))
  const sy = Math.max(0, Math.min(rows - 1, Math.floor(d.starts[0].y / 16)))
  const vis = new Uint8Array(cols * rows)
  const q = new Int32Array(cols * rows)
  let head = 0, tail = 0
  for (let dy = -10; dy <= 10; dy++) {
    for (let dx = -10; dx <= 10; dx++) {
      const nx = sx + dx, ny = sy + dy
      if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && d.walk[ny * cols + nx]) {
        const idx = ny * cols + nx
        if (!vis[idx]) { vis[idx] = 1; q[tail++] = idx }
      }
    }
  }
  if (tail === 0) return false
  while (head < tail) {
    const cur = q[head++]
    const cx = cur % cols, cy = (cur / cols) | 0
    if (cx > 0 && d.walk[cur - 1] && !vis[cur - 1]) { vis[cur - 1] = 1; q[tail++] = cur - 1 }
    if (cx + 1 < cols && d.walk[cur + 1] && !vis[cur + 1]) { vis[cur + 1] = 1; q[tail++] = cur + 1 }
    if (cy > 0 && d.walk[cur - cols] && !vis[cur - cols]) { vis[cur - cols] = 1; q[tail++] = cur - cols }
    if (cy + 1 < rows && d.walk[cur + cols] && !vis[cur + cols]) { vis[cur + cols] = 1; q[tail++] = cur + cols }
  }
  for (let s = 1; s < d.starts.length; s++) {
    const tx = Math.floor(d.starts[s].x / 16), ty = Math.floor(d.starts[s].y / 16)
    for (let dy = -10; dy <= 10; dy++) {
      for (let dx = -10; dx <= 10; dx++) {
        const nx = tx + dx, ny = ty + dy
        if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && vis[ny * cols + nx]) return true
      }
    }
  }
  return false
}

function hasStackedOrDenseMinerals(d) {
  let stackedPairs = 0
  for (let i = 0; i < d.minerals.length; i++) {
    let localCluster = 1
    for (let j = i + 1; j < d.minerals.length; j++) {
      const dx = Math.abs(d.minerals[i].x - d.minerals[j].x)
      const dy = Math.abs(d.minerals[i].y - d.minerals[j].y)
      if (dx <= 20 && dy <= 20) {
        stackedPairs++
        if (stackedPairs >= 6) return true
      }
      if (dx <= 112 && dy <= 112) {
        localCluster++
        if (localCluster >= 15) return true
      }
    }
  }
  return false
}

function classifyCommunityGameplay(rawName, width, height, starts, minerals, parsedData, playerCombatUnits) {
  const isRich =
    hasStackedOrDenseMinerals(parsedData) ||
    minerals >= 180 ||
    minerals / Math.max(2, starts) >= 58 ||
    /(\$\$|fastest|bgh|big\s*game|money|rich|million|billion|zero\s*clutter|nr\s*20|unlimited|infinite|빠무|무한)/i.test(rawName)
  if (isRich) return {category: 'comm_rich', subtag: 'rich'}

  const isSpecialOrRush =
    playerCombatUnits >= 2 ||
    /(rpg|defense|defence|arena|wars\b|survival|blood\s*bath|sniper|madness|bound|escape|micro\b|turret|bunker|zombie|matrix|jail|trench|choke|alley|bridge\s*war)/i.test(rawName) ||
    width * height <= 64 * 96 ||
    Math.min(width, height) <= 64
  if (isSpecialOrRush) return {category: 'comm_rush', subtag: playerCombatUnits >= 2 ? 'arena' : 'rush'}

  const isIsland = !areStartsGroundConnected(parsedData)
  if (isIsland) return {category: 'comm_island', subtag: 'island'}

  return {category: 'comm_macro', subtag: starts >= 5 ? 'team' : 'macro'}
}

function cleanDisplayName(rawName) {
  let s = rawName.replace(/\.(scm|scx)$/i, '').trim()
  s = s.replace(/^\(\d\)\s*[_-]?\s*/, '').trim()
  s = s.replace(/_/g, ' ').replace(/\s{2,}/g, ' ').trim()
  return s || rawName.replace(/\.(scm|scx)$/i, '')
}

async function main() {
  const terrainBin = new Uint8Array(await readFile('assets/environment/map-logic/01/terrain.bin'))
  const lookup = await inflateBounded(terrainBin, 8 * 32768 * 16)

  const csvRaw = (await readFile(CSV_PATH, 'utf8')).replace(/^\uFEFF/, '')
  const lines = csvRaw.split(/\r?\n/).filter(Boolean)
  const headers = parseCsvLine(lines[0])
  const col = name => headers.indexOf(name)

  const iPath = col('相对路径')
  const iName = col('地图名')
  const iFmt = col('格式')
  const iSize = col('尺寸')
  const iStarts = col('出生点')
  const iMin = col('矿点')
  const iGas = col('气井')
  const iStatus = col('解析状态')
  const iObs = col('观战标记')
  const iSrc = col('来源')
  const iSha = col('SHA-256')
  const iLayout = col('逻辑布局指纹')

  await mkdir(PACKS_DIR, {recursive: true})
  for (const existing of await readdir(PACKS_DIR)) {
    if (/^pack-.*\.ts$/.test(existing)) await rm(join(PACKS_DIR, existing), {force: true})
  }

  const allItems = []
  const associations = [['地图编号','地图相对路径','原图地貌编号','进入战场的风貌','地块数','直接匹配地块',
    '主面及过渡材质','去重装饰位置','装饰款号','未识别装饰','按约定略过的工业铺装件',
    '半格坐标校正','未扩展为整件的残片','合并的重复记录']]
  const blobId = payload => createHash('sha1').update(payload).digest('hex').slice(0, 12)
  let skipped = 0

  for (let li = 1; li < lines.length; li++) {
    const row = parseCsvLine(lines[li])
    if (row[iStatus] !== '布局可读') continue
    const relPath = row[iPath]
    const rawFile = join('map', relPath)
    try {
      const rawBytes = new Uint8Array(await readFile(rawFile))
      const fullChk = await readScenario(rawBytes)
      const {minChk, fullLayout, playerCombatUnits} = analyzeAndStripChk(fullChk)
      const parsed = parseScenario(fullLayout, lookup)
      const visual = originalInfo('local',parsed)
      const {stats,slots,secondary,anchors} = resolveSource(parsed.art)
      const surfaces = new Set(slots)
      for(const id of secondary)surfaces.add(id)
      const materials = [...surfaces].map(i=>surfaceIds[i]).filter(Boolean).sort().join(' ')
      const props = [...new Set(anchors.map(p=>p.id))].sort().join(' ')
      const layout = deflateRawSync(minChk, {level: 9})
      const deflated = fullLayout === minChk ? layout : deflateRawSync(fullLayout, {level: 9})
      const b64 = deflated.toString('base64')
      const layoutKey = blobId(layout)

      const [wStr, hStr] = (row[iSize] || '128×128').split('×')
      const width = Number(wStr) || 128
      const height = Number(hStr) || 128
      const starts = Number(row[iStarts]) || 2
      const minerals = Number(row[iMin]) || 0
      const vents = Number(row[iGas]) || 0
      const isObsFlag = row[iObs] === '是' || relPath.startsWith('05-观战版/')

      let category
      let subtag
      if (relPath.startsWith('04-社区地图/')) {
        const res = classifyCommunityGameplay(row[iName], width, height, starts, minerals, parsed, playerCombatUnits)
        category = res.category
        subtag = res.subtag
      } else {
        category = 'competitive'
        if (isObsFlag) subtag = 'observer'
        else if (relPath === 'Lost-Temple.scm' || relPath.startsWith('01-LT变体/')) subtag = 'lt'
        else if (relPath.startsWith('02-赛事与天梯/')) subtag = 'esports'
        else subtag = 'melee'
      }

      allItems.push({
        game: 'sc1',
        relPath,
        rawName: row[iName],
        title: cleanDisplayName(row[iName]),
        category,
        subtag,
        format: row[iFmt] || 'scx',
        width,
        height,
        starts,
        minerals,
        vents,
        era: visual.name.split('·')[0],
        art: [relPath,parsed.art.era,visual.name,stats.tiles,stats.mapped,materials,
          stats.props,props,stats.unknown,stats.restricted,stats.realigned,stats.fragments,stats.duplicates],
        isObs: isObsFlag,
        source: row[iSrc] || 'Classic',
        sha12: (row[iSha] || '').slice(0, 12),
        layout12: (row[iLayout] || '').slice(0, 12),
        featured: false,
        packId: '',
        blobKey: layoutKey,
        layoutKey,
        layoutBytes: 4 * Math.ceil(layout.byteLength / 3) + 24,
        b64,
      })
    } catch (err) {
      skipped++
      console.warn('Skipped unparseable map:', relPath, err?.message ?? err)
    }
  }

  // Pick curated featured representatives:
  // 1) Explicit competitive classics
  const compFeatSet = new Set(COMPETITIVE_FEATURED)
  for (const item of allItems) {
    if (item.game === 'sc1' && compFeatSet.has(item.relPath)) item.featured = true
  }
  // 2) Pick 4 diverse representatives (clean ASCII/readable names, diverse eras/player counts) from each of the 4 community gameplay buckets
  for (const commCat of ['comm_rich', 'comm_island', 'comm_rush', 'comm_macro']) {
    const candidates = allItems
      .filter(m => m.game === 'sc1' && m.category === commCat && /^[\x20-\x7e\u4e00-\u9fa5]+$/.test(m.title))
      .sort((a, b) => a.starts - b.starts || a.title.localeCompare(b.title))
    const pickedEras = new Set()
    let count = 0
    for (const c of candidates) {
      if (count >= 4) break
      if (!pickedEras.has(c.era) || candidates.length <= 8) {
        c.featured = true
        pickedEras.add(c.era)
        count++
      }
    }
    for (const c of candidates) {
      if (count >= 4) break
      if (!c.featured) { c.featured = true; count++ }
    }
  }

  // Load and strip WC3 melee maps from `map/wc3/魔兽地图索引.csv` if present
  let wc3CsvRaw = ''
  try {
    wc3CsvRaw = (await readFile(WC3_CSV_PATH, 'utf8')).replace(/^\uFEFF/, '')
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err
  }
  if (wc3CsvRaw) {
    const wLines = wc3CsvRaw.split(/\r?\n/).filter(Boolean)
    const wHeaders = parseCsvLine(wLines[0])
    const wCol = name => wHeaders.indexOf(name)
    const wPath = wCol('相对路径')
    const wTitle = wCol('地图名')
    const wFmt = wCol('格式')
    const wSize = wCol('尺寸')
    const wBiome = wCol('进入战场风貌')
    const wStatus = wCol('解析状态')
    const wSrc = wCol('来源')
    const wSha = wCol('SHA-256')
    const wLayout = wCol('逻辑布局指纹')

    const wc3FeatSet = new Set(WC3_FEATURED)
    const seenWc3LayoutsInCatalog = new Set()

    for (let li = 1; li < wLines.length; li++) {
      const row = parseCsvLine(wLines[li])
      if (row[wStatus] !== '布局可读') continue
      const relPath = row[wPath]
      const layoutFull = row[wLayout] || ''
      // Keep all featured maps and all distinct logical layouts (avoiding duplicate-layout version spam in packs)
      const isExplicitFeat = wc3FeatSet.has(relPath)
      if (!isExplicitFeat && layoutFull && seenWc3LayoutsInCatalog.has(layoutFull)) continue
      const rawFile = join('map/wc3', relPath)
      try {
        const rawBytes = new Uint8Array(await readFile(rawFile))
        const {packed, parsed} = await analyzeAndStripWc3(rawBytes)
        if (layoutFull) seenWc3LayoutsInCatalog.add(layoutFull)
        const deflated = deflateRawSync(packed, {level: 9})
        const b64 = deflated.toString('base64')
        const layoutKey = blobId(deflated)
        const [wStr, hStr] = (row[wSize] || '128×128').split('×')
        const width = Number(wStr) || Math.round(parsed.columns / 3)
        const height = Number(hStr) || Math.round(parsed.rows / 3)
        const isFfaFolder = relPath.startsWith('05-混战与特殊对战/')
        const isW3cFolder = relPath.startsWith('04-W3C赛事与天梯/')
        const category = isFfaFolder ? 'comm_macro' : 'competitive'
        const subtag = isFfaFolder ? 'wc3_ffa' : isW3cFolder ? 'wc3_w3c' : 'wc3_official'
        const rawFileName = relPath.split('/').pop() || relPath

        allItems.push({
          game: 'wc3',
          relPath,
          rawName: rawFileName,
          title: row[wTitle] || cleanDisplayName(rawFileName),
          category,
          subtag,
          format: row[wFmt] || 'w3x',
          width,
          height,
          starts: parsed.starts.length,
          minerals: parsed.minerals.length,
          vents: parsed.vents.length,
          era: row[wBiome] || '丛林绿野',
          art: null,
          isObs: false,
          source: row[wSrc] || 'Reforged-1.36.1',
          sha12: (row[wSha] || '').slice(0, 12),
          layout12: layoutFull.slice(0, 12) || layoutKey,
          featured: isExplicitFeat,
          packId: '',
          blobKey: layoutKey,
          layoutKey,
          layoutBytes: 4 * Math.ceil(deflated.byteLength / 3) + 24,
          b64,
        })
      } catch (err) {
        skipped++
        console.warn('Skipped unparseable WC3 map:', relPath, err?.message ?? err)
      }
    }
  }

  // Load built-in scripted Warcraft III UGC maps (`WC3_UGC_BUILTIN`) preserving full archive (terrain + W3O + JASS + custom MDX/BLP)
  for (const spec of WC3_UGC_BUILTIN) {
    const rawFile = join('map/wc3', spec.relPath)
    const rawBytes = new Uint8Array(await readFile(rawFile))
    const parsed = await readWarcraftLayout(rawBytes)
    if (parsed.crosscraft?.mode !== 'ugc_scripted' || !parsed.crosscraft.ugc) {
      throw new Error(`Expected ugc_scripted map for ${spec.relPath}`)
    }
    const shaFull = createHash('sha256').update(rawBytes).digest('hex')
    const deflated = deflateRawSync(rawBytes, {level: 9})
    const b64 = deflated.toString('base64')
    const layoutKey = blobId(deflated)
    const width = Math.round(parsed.columns / 3)
    const height = Math.round(parsed.rows / 3)
    const rawFileName = spec.relPath.split('/').pop() || spec.relPath
    allItems.push({
      explicitId: spec.explicitId,
      isScriptedUgc: true,
      game: 'wc3',
      relPath: spec.relPath,
      rawName: rawFileName,
      title: spec.title,
      category: 'comm_macro',
      subtag: 'wc3_ugc',
      format: 'w3x',
      width,
      height,
      starts: spec.starts,
      minerals: parsed.minerals.length || (parsed.crosscraft.ugc.scriptJ.match(/CreateDestructable/g)?.length ?? 0),
      vents: (() => {
        const uList = Object.values(parsed.crosscraft.ugc.units)
        const heroes = uList.filter(u => u.isHero).length
        const towers = uList.filter(u => u.isBuilding).length
        return heroes >= 10 ? heroes : (towers || heroes)
      })(),
      era: spec.era,
      art: null,
      isObs: false,
      source: spec.source,
      sha12: shaFull.slice(0, 12),
      layout12: layoutKey,
      featured: true,
      flagshipShard0: Boolean(spec.flagshipShard0),
      packId: 'pack-wc3-ugc',
      blobKey: layoutKey,
      layoutKey,
      layoutBytes: 4 * Math.ceil(deflated.byteLength / 3) + 24,
      b64,
    })
  }

  // Assign packId
  const packBuckets = new Map(PACK_META.map(p => [p.id, []]))
  for (const item of allItems) {
    if (item.packId) {
      packBuckets.get(item.packId).push(item)
      continue
    }
    if (item.featured) {
      item.packId = 'pack-featured'
    } else if (item.game === 'wc3') {
      item.packId = item.subtag === 'wc3_ffa'
        ? 'pack-wc3-ffa'
        : item.subtag === 'wc3_w3c'
          ? 'pack-wc3-w3c'
          : 'pack-wc3-official'
    } else if (item.category === 'competitive') {
      item.packId = item.subtag === 'melee' ? 'pack-competitive-melee' : 'pack-competitive-pro'
    } else if (item.category === 'comm_rich') {
      item.packId = 'pack-comm-rich'
    } else if (item.category === 'comm_island') {
      item.packId = 'pack-comm-island'
    } else if (item.category === 'comm_rush') {
      item.packId = 'pack-comm-rush'
    } else {
      item.packId = 'pack-comm-macro'
    }
    packBuckets.get(item.packId).push(item)
  }

  // Sort items deterministically: SC1 featured first (preserving sc1_0001..sc1_0032 IDs!), then WC3 featured, others by subtag/starts/title
  const subtagRank = {
    esports: 0, wc3_w3c: 0, wc3_official: 1, lt: 1, melee: 2, observer: 3,
    rich: 0, island: 0, rush: 0, arena: 1, macro: 0, team: 1, wc3_ffa: 2,
  }
  packBuckets.get('pack-featured').sort((a, b) => {
    if (a.game !== b.game) return a.game === 'sc1' ? -1 : 1
    if (a.game === 'wc3') {
      const wa = WC3_FEATURED.indexOf(a.relPath)
      const wb = WC3_FEATURED.indexOf(b.relPath)
      return (wa >= 0 ? wa : 999) - (wb >= 0 ? wb : 999)
    }
    const ia = COMPETITIVE_FEATURED.indexOf(a.relPath)
    const ib = COMPETITIVE_FEATURED.indexOf(b.relPath)
    if (ia >= 0 && ib >= 0) return ia - ib
    if (ia >= 0) return -1
    if (ib >= 0) return 1
    return a.category.localeCompare(b.category) || a.starts - b.starts
  })
  for (const [pid, list] of packBuckets) {
    if (pid === 'pack-featured' || pid === 'pack-wc3-ugc') continue
    list.sort((a, b) =>
      (subtagRank[a.subtag] ?? 9) - (subtagRank[b.subtag] ?? 9) ||
      a.starts - b.starts ||
      a.title.localeCompare(b.title, 'zh-CN'),
    )
  }

  const catalogRows = []
  const packSpecsOut = []
  let sc1Seq = 1
  let wc3Seq = 1
  let totalShardBytes = 0

  for (const meta of PACK_META) {
    const items = packBuckets.get(meta.id) || []
    const shards = []
    let curBlobs = new Map()
    let curBytes = 0
    const flushShard = () => {
      if (!curBlobs.size) return
      shards.push(curBlobs)
      curBlobs = new Map()
      curBytes = 0
    }

    const isUgcPack = meta.id === 'pack-wc3-ugc'
    const shardBudget = isUgcPack
      ? WC3_UGC_SHARD_TEXT_BYTES
      : (meta.builtin ? Infinity : LAYOUT_SHARD_TEXT_BYTES)
    const layoutShardIdx = new Map()
    let flushedFlagship = false
    for (const item of items) {
      if (isUgcPack && !item.flagshipShard0 && !flushedFlagship) {
        flushShard()
        flushedFlagship = true
      }
      let si = layoutShardIdx.get(item.layoutKey)
      if (si === undefined) {
        const activeBudget = (isUgcPack && item.flagshipShard0) ? Infinity : shardBudget
        if (curBytes + item.layoutBytes > activeBudget) flushShard()
        si = shards.length
        layoutShardIdx.set(item.layoutKey, si)
        curBytes += item.layoutBytes
      }
      const shard = shards[si] ?? curBlobs
      // Keep the existing lookup key for each layout's first variant.
      // Even a later variant with no anchors must not overwrite the first.
      if (shard.has(item.layoutKey) && shard.get(item.layoutKey) !== item.b64) {
        item.blobKey = blobId('art:' + item.b64)
      }
      shard.set(item.blobKey, item.b64)
    }
    flushShard()

    const chunkFiles = []
    const expectedTsFiles = new Set()
    let packBytes = 0
    for (let si = 0; si < shards.length; si++) {
      const shardMap = shards[si]
      const suffix = (shards.length === 1 || (isUgcPack && si === 0))
        ? ''
        : `-${String(si + 1).padStart(2, '0')}`
      const fileBase = `${meta.id}${suffix}`
      const tsName = `${fileBase}.ts`
      expectedTsFiles.add(tsName)
      const tsPath = join(PACKS_DIR, tsName)
      const runtimeChunk = `presentation/maps/packs/${fileBase}.js`
      const isWc3Pack = meta.id.startsWith('pack-wc3-')
      const linesOut = [
        isWc3Pack
          ? '// PLACEHOLDER_WC3: Auto-generated lossless Warcraft III melee layout pack (deflateRaw WC3L sections).'
          : '// PLACEHOLDER_SC1: Auto-generated lossless classic map layout pack (deflateRaw minimal scenario.chk).',
        'const blobs: Record<string, string> = {',
      ]
      for (const [k, v] of shardMap) {
        linesOut.push(`  ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
      }
      linesOut.push('}', 'export default blobs', '')
      const content = linesOut.join('\n')
      const prevContent = existsSync(tsPath) ? await readFile(tsPath, 'utf8') : null
      if (prevContent !== content) {
        await writeFile(tsPath, content, 'utf8')
      }
      chunkFiles.push(runtimeChunk)
      packBytes += Buffer.byteLength(content, 'utf8')
    }
    if (existsSync(PACKS_DIR)) {
      for (const f of await readdir(PACKS_DIR)) {
        if ((f === `${meta.id}.ts` || f.startsWith(`${meta.id}-`)) && f.endsWith('.ts') && !expectedTsFiles.has(f)) {
          await rm(join(PACKS_DIR, f), {force: true})
        }
      }
    }
    totalShardBytes += packBytes

    for (const item of items) {
      const si = layoutShardIdx.get(item.layoutKey)
      const chunkFile = chunkFiles[si]
      const isWc3 = item.game === 'wc3'
      const id = item.explicitId
        ? item.explicitId
        : isWc3
          ? `wc3_${String(wc3Seq++).padStart(4, '0')}`
          : `sc1_${String(sc1Seq++).padStart(4, '0')}`
      if (!isWc3 && item.art) associations.push([id,...item.art])
      const flags = (item.featured ? 1 : 0) | (item.isObs ? 2 : 0) | (isWc3 ? 4 : 0) | (item.isScriptedUgc ? 8 : 0)
      catalogRows.push([
        id,
        item.title,
        item.rawName,
        item.category,
        item.subtag,
        item.packId,
        chunkFile,
        item.blobKey,
        item.width,
        item.height,
        item.starts,
        item.minerals,
        item.vents,
        item.era,
        item.format,
        item.source,
        item.sha12,
        item.layout12,
        flags,
      ])
    }

    packSpecsOut.push({
      id: meta.id,
      name: meta.name,
      category: meta.category,
      desc: meta.desc,
      builtin: meta.builtin,
      mapCount: items.length,
      approxBytes: packBytes,
      chunkFiles,
    })
    console.log(
      `[${meta.id}] ${items.length} maps -> ${chunkFiles.length} chunk(s), ${(packBytes / 1024).toFixed(1)} KB`,
    )
  }

  // Print category summary
  const byCat = {}
  for (const item of allItems) {
    byCat[item.category] = (byCat[item.category] || 0) + 1
  }
  console.log('Category totals:', byCat)

  const catalogTs = [
    '// PLACEHOLDER_SC1 & PLACEHOLDER_WC3: Auto-generated classic map library index & on-demand pack manifest.',
    '// Generated by `npm run build:maps` — do not edit manually.',
    '',
    "export type ClassicMapCategory = 'competitive' | 'comm_rich' | 'comm_island' | 'comm_rush' | 'comm_macro'",
    "export type ClassicMapSubtag = 'esports' | 'wc3_w3c' | 'wc3_official' | 'wc3_ffa' | 'wc3_ugc' | 'lt' | 'melee' | 'observer' | 'rich' | 'island' | 'rush' | 'arena' | 'macro' | 'team'",
    '',
    'export interface MapPackSpec {',
    '  readonly id: string',
    '  readonly name: string',
    "  readonly category: ClassicMapCategory | 'featured'",
    '  readonly desc: string',
    '  readonly builtin: boolean',
    '  readonly mapCount: number',
    '  readonly approxBytes: number',
    '  readonly chunkFiles: readonly string[]',
    '}',
    '',
    'export type ClassicMapRow = readonly [',
    '  id: string,',
    '  title: string,',
    '  rawName: string,',
    '  category: ClassicMapCategory,',
    '  subtag: ClassicMapSubtag,',
    '  packId: string,',
    '  chunkFile: string,',
    '  blobKey: string,',
    '  width: number,',
    '  height: number,',
    '  starts: number,',
    '  minerals: number,',
    '  vents: number,',
    '  era: string,',
    '  format: string,',
    '  source: string,',
    '  sha12: string,',
    '  layout12: string,',
    '  flags: number,',
    ']',
    '',
    `export const MAP_PACK_SPECS: readonly MapPackSpec[] = ${JSON.stringify(packSpecsOut, null, 2)}`,
    '',
    'export const CLASSIC_MAP_ROWS: readonly ClassicMapRow[] = [',
    ...catalogRows.map(r => '  ' + JSON.stringify(r) + ','),
    ']',
    '',
  ].join('\n')

  const catalogPath = join(OUT_DIR, 'catalog.generated.ts')
  await writeFile(catalogPath, catalogTs, 'utf8')
  const csvCell = v => '"'+String(v).replaceAll('"','""')+'"'
  await writeFile('docs/maps/terrain-art/atlas-01/地图风貌关联.csv',
    '\uFEFF'+associations.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n')
  const catBytes = Buffer.byteLength(catalogTs, 'utf8')
  console.log(
    `Done! Packed ${catalogRows.length} playable maps (skipped ${skipped}). Total packs: ${(totalShardBytes / 1024 / 1024).toFixed(2)} MB, catalog: ${(catBytes / 1024).toFixed(1)} KB.`,
  )
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
