import {
  getBaseWc3ItemAbilityBonus,
  getBaseWc3ItemMeta,
  getBaseWc3UnitFlags,
  inferWc3BaseUnitRawcode,
  isKnownWc3AbilityCode,
  isKnownWc3ItemCode,
  listBaseWc3ItemCodes,
} from '../../domain/wc3-ugc/catalog-ref.ts'
import type {Wc3UgcAbilitySpec, Wc3UgcItemSpec, Wc3UgcUnitSpec} from '../../domain/shared.ts'
import {decodeWc3Text, resolveTrigStr, stripWc3Colors} from './wts.ts'

const utf8 = new TextDecoder('utf-8', {fatal: false})

type MutableUnit = {
  -readonly [K in keyof Wc3UgcUnitSpec]: Wc3UgcUnitSpec[K]
}
type MutableItem = {
  -readonly [K in keyof Wc3UgcItemSpec]: Wc3UgcItemSpec[K]
}
type MutableAbility = {
  -readonly [K in keyof Wc3UgcAbilitySpec]: Wc3UgcAbilitySpec[K]
}

/** Parse standard SYLK (`.slk`) spreadsheet text into row records keyed by column 1 ID. */
export function parseSlkTable(bytes?: Uint8Array): Map<string, Record<string, string>> {
  const rows = new Map<string, Record<string, string>>()
  if (!bytes || !bytes.byteLength) return rows
  const text = decodeWc3Text(bytes)
  const colNames = new Map<number, string>()
  const grid = new Map<number, Record<string, string>>()
  let curY = 1
  let curX = 1
  for (const rawLine of text.split(/\r?\n/)) {
    if (!rawLine.startsWith('C;')) continue
    const parts = rawLine.slice(2).split(';')
    let val: string | undefined
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      if (!part) continue
      const tag = part[0]
      if (tag === 'Y') curY = Number(part.slice(1)) || curY
      else if (tag === 'X') curX = Number(part.slice(1)) || curX
      else if (tag === 'K') {
        // Rejoin if string literal contained ';'
        const rawVal = parts.slice(i).join(';').slice(1)
        val = rawVal.startsWith('"') && rawVal.endsWith('"')
          ? rawVal.slice(1, -1)
          : rawVal
        break
      }
    }
    if (val === undefined) continue
    if (curY === 1) {
      colNames.set(curX, val)
    } else {
      const col = colNames.get(curX)
      if (!col) continue
      let rec = grid.get(curY)
      if (!rec) {
        rec = {}
        grid.set(curY, rec)
      }
      rec[col] = val
    }
  }
  const firstCol = colNames.get(1)
  if (!firstCol) return rows
  for (const rec of grid.values()) {
    const id = rec[firstCol]
    if (id && id.length === 4) rows.set(id, rec)
  }
  return rows
}

/** Unwrap Warcraft III INI multi-level CSV strings (`"Lv1 text","Lv2 text"`) into a clean display string. */
function unwrapWc3IniValue(raw: string): string {
  const s = raw.trim()
  if (!s.startsWith('"')) return s
  const parts: string[] = []
  let i = 0
  while (i < s.length) {
    while (i < s.length && (s[i] === ' ' || s[i] === ',' || s[i] === '\t')) i++
    if (i >= s.length) break
    if (s[i] === '"') {
      i++
      const end = s.indexOf('"', i)
      if (end < 0) {
        parts.push(s.slice(i))
        break
      }
      parts.push(s.slice(i, end))
      i = end + 1
    } else {
      const end = s.indexOf(',', i)
      if (end < 0) {
        parts.push(s.slice(i))
        break
      }
      parts.push(s.slice(i, end))
      i = end + 1
    }
  }
  return (parts[0] ?? s.replace(/^"+|"+$/g, '')).trim()
}

/** Parse Warcraft III `[rawcode]` INI files (`*UnitFunc.txt`, `*Strings.txt`, `ItemFunc.txt`), including multi-line quoted values. */
export function parseIniSections(bytesList: readonly (Uint8Array | undefined)[]): Map<string, Record<string, string>> {
  const sections = new Map<string, Record<string, string>>()
  for (const bytes of bytesList) {
    if (!bytes || !bytes.byteLength) continue
    const text = decodeWc3Text(bytes)
    const lines = text.split(/\r?\n/)
    let current: Record<string, string> | undefined
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].trim()
      if (!line || line.startsWith('//')) continue
      if (line.startsWith('[') && line.endsWith(']')) {
        const id = line.slice(1, -1).trim()
        if (id.length === 4) {
          current = sections.get(id)
          if (!current) {
            current = {}
            sections.set(id, current)
          }
        } else {
          current = undefined
        }
        continue
      }
      if (!current) continue
      const eq = line.indexOf('=')
      if (eq <= 0) continue
      const key = line.slice(0, eq).trim().toLowerCase()
      let val = line.slice(eq + 1).trim()
      if (val.startsWith('"')) {
        let quoteCount = 0
        for (let c = 0; c < val.length; c++) if (val[c] === '"') quoteCount++
        let extraLines = 0
        while (quoteCount % 2 === 1 && li + 1 < lines.length && extraLines < 6) {
          const peek = lines[li + 1].trim()
          if (peek.startsWith('[') || /^[A-Za-z][A-Za-z0-9_]*\s*=/.test(peek)) break
          li++
          extraLines++
          for (let c = 0; c < peek.length; c++) if (peek[c] === '"') quoteCount++
          val += ' ' + peek
        }
        val = unwrapWc3IniValue(val)
      }
      if (val) current[key] = val
    }
  }
  return sections
}

function splitCodeList(raw?: string): string[] {
  if (!raw || raw === '_' || raw === '-') return []
  return raw.split(',').map(s => s.trim()).filter(s => s.length === 4)
}

function numOrUndef(raw?: string): number | undefined {
  if (raw === undefined || raw === '' || raw === '_' || raw === '-') return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? n : undefined
}

class W3oReader {
  private readonly view: DataView
  private readonly bytes: Uint8Array
  offset = 0

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  get eof(): boolean { return this.offset >= this.bytes.byteLength }

  take(n: number): number {
    if (n < 0 || this.offset + n > this.bytes.byteLength) throw Error('w3o eof')
    const at = this.offset
    this.offset += n
    return at
  }

  i32(): number { return this.view.getInt32(this.take(4), true) }
  u32(): number { return this.view.getUint32(this.take(4), true) }
  f32(): number { return this.view.getFloat32(this.take(4), true) }
  id(): string {
    const p = this.take(4)
    if (this.bytes[p] === 0 && this.bytes[p + 1] === 0) return ''
    return String.fromCharCode(this.bytes[p], this.bytes[p + 1], this.bytes[p + 2], this.bytes[p + 3])
  }

  cstring(): string {
    let end = this.offset
    while (end < this.bytes.byteLength && this.bytes[end] !== 0) end++
    if (end >= this.bytes.byteLength) throw Error('w3o cstring eof')
    const s = utf8.decode(this.bytes.subarray(this.offset, end))
    this.offset = end + 1
    return s
  }
}

type W3oEntry = {
  rawcode: string
  baseRawcode: string
  mods: {id: string, level: number, value: number | string}[]
}

/**
 * Parse binary Warcraft III Object Editor file (`w3u`, `w3t`, `w3a`), versions 1..3.
 * `hasLevelAndColumn` is false for `w3u` / `w3t` and true for `w3a` / `w3d` / `w3h` / `w3q`.
 */
export function parseW3oBinary(
  bytes: Uint8Array | undefined,
  hasLevelAndColumn: boolean,
  wts: ReadonlyMap<number, string>,
): W3oEntry[] {
  if (!bytes || bytes.byteLength < 12) return []
  const out: W3oEntry[] = []
  try {
    const r = new W3oReader(bytes)
    const version = r.u32()
    if (version < 1 || version > 3) return []
    for (let table = 0; table < 2; table++) {
      if (r.offset + 4 > bytes.byteLength) break
      const count = r.u32()
      if (count > 32768) break
      for (let i = 0; i < count; i++) {
        const origId = r.id()
        const newId = r.id()
        const rawcode = newId || origId
        const sets = version >= 3 ? r.u32() : 1
        const mods: W3oEntry['mods'] = []
        for (let s = 0; s < sets; s++) {
          if (version >= 3) r.take(8)
          const modCount = r.u32()
          if (modCount > 4096) return out
          for (let m = 0; m < modCount; m++) {
            const modId = r.id()
            const vtype = r.u32()
            const level = hasLevelAndColumn ? r.i32() : 0
            if (hasLevelAndColumn) r.i32() // data pointer / column
            let value: number | string = 0
            if (vtype === 0) value = r.i32()
            else if (vtype === 1 || vtype === 2) value = r.f32()
            else if (vtype === 3) value = resolveTrigStr(r.cstring(), wts)
            else return out
            r.take(4) // trailing end marker (0 or object ID)
            mods.push({id: modId, level, value})
          }
        }
        if (rawcode.length === 4) {
          out.push({rawcode, baseRawcode: origId || rawcode, mods})
        }
      }
    }
  } catch {
    // Return entries decoded up to any trailing optimizer truncation.
  }
  return out
}

export type SlkObjectInputs = {
  unitData?: Uint8Array
  unitBalance?: Uint8Array
  unitWeapons?: Uint8Array
  unitUi?: Uint8Array
  unitAbilities?: Uint8Array
  unitTexts: readonly (Uint8Array | undefined)[]
  itemData?: Uint8Array
  itemTexts: readonly (Uint8Array | undefined)[]
  abilityData?: Uint8Array
  abilityTexts: readonly (Uint8Array | undefined)[]
  w3u?: Uint8Array
  w3t?: Uint8Array
  w3a?: Uint8Array
}

export function buildMatchObjectCatalog(
  inputs: SlkObjectInputs,
  wts: ReadonlyMap<number, string>,
): {
  units: Record<string, Wc3UgcUnitSpec>
  items: Record<string, Wc3UgcItemSpec>
  abilities: Record<string, Wc3UgcAbilitySpec>
  assetPaths: Set<string>
} {
  const units = new Map<string, MutableUnit>()
  const items = new Map<string, MutableItem>()
  const abilities = new Map<string, MutableAbility>()
  const assetPaths = new Set<string>()
  const cleanText = (s?: string) => s ? stripWc3Colors(resolveTrigStr(s, wts)) : undefined
  const trackAsset = (p?: string) => {
    if (!p || p === '_' || p === '-') return
    const trimmed = p.trim()
    if (!trimmed) return
    assetPaths.add(trimmed)
    if (/\.(mdl|mdx)$/i.test(trimmed)) {
      assetPaths.add(trimmed.replace(/\.(mdl|mdx)$/i, '.mdx'))
    } else if (!/\.[a-z0-9]{2,4}$/i.test(trimmed) && (trimmed.includes('\\') || trimmed.includes('/'))) {
      assetPaths.add(trimmed + '.mdx')
    }
  }

  // 1. Merge Widgetized SLK + INI tables when present (e.g. 守卫剑阁 V1.2A8)
  const uData = parseSlkTable(inputs.unitData)
  const uBal = parseSlkTable(inputs.unitBalance)
  const uWeap = parseSlkTable(inputs.unitWeapons)
  const uUi = parseSlkTable(inputs.unitUi)
  const uAbil = parseSlkTable(inputs.unitAbilities)
  const uIni = parseIniSections(inputs.unitTexts)

  const slkUnitIds = new Set<string>([
    ...uData.keys(), ...uBal.keys(), ...uWeap.keys(), ...uUi.keys(), ...uAbil.keys(), ...uIni.keys(),
  ])
  for (const id of slkUnitIds) {
    const d = uData.get(id) ?? {}
    const b = uBal.get(id) ?? {}
    const w = uWeap.get(id) ?? {}
    const ui = uUi.get(id) ?? {}
    const ab = uAbil.get(id) ?? {}
    const ini = uIni.get(id) ?? {}

    const isBldg = b.isbldg === '1'
    const primary = (b.Primary && b.Primary !== '_' ? b.Primary.toUpperCase() : undefined) as 'STR' | 'AGI' | 'INT' | undefined
    const isHero = Boolean(primary || (id[0] >= 'A' && id[0] <= 'Z' && !isBldg))
    const modelPath = ui.file || ini.file
    const iconPath = ini.art || ini.scoreScreenIcon
    trackAsset(modelPath)
    trackAsset(iconPath)
    const abilList = splitCodeList(ab.abilList || ini.abillist)
    const heroAbilList = splitCodeList(ab.heroAbilList || ini.heroabillist)
    const atkRange = numOrUndef(w.rangeN1)
    const baseRawcode = inferWc3BaseUnitRawcode(id, undefined, modelPath, isBldg, isHero, d.race, atkRange)
    const proper = cleanText(ini.propernames)?.split(',')[0]?.trim()
    const displayName = cleanText(ini.name || ui.name)
    units.set(id, {
      rawcode: id,
      baseRawcode,
      name: proper && isHero ? proper : displayName,
      properName: proper,
      modelPath,
      iconPath,
      hp: numOrUndef(b.HP ?? b.realHP),
      hpRegen: numOrUndef(b.regenHP),
      mana: numOrUndef(b.manaN ?? b.realM),
      manaInitial: numOrUndef(b.mana0),
      armor: numOrUndef(b.def ?? b.realdef),
      speed: numOrUndef(b.spd),
      scale: numOrUndef(ui.modelScale),
      sight: numOrUndef(b.sight),
      goldCost: numOrUndef(b.goldcost),
      lumberCost: numOrUndef(b.lumbercost),
      foodCost: numOrUndef(b.fused),
      bountyBase: numOrUndef(b.bountyplus),
      bountyDice: numOrUndef(b.bountydice),
      bountySides: numOrUndef(b.bountysides),
      lumberBounty: numOrUndef(b.lumberbountyplus),
      attackBase: numOrUndef(w.dmgplus1),
      attackDice: numOrUndef(w.dice1),
      attackSides: numOrUndef(w.sides1),
      attackRange: numOrUndef(w.rangeN1),
      attackCooldown: numOrUndef(w.cool1),
      primaryAttr: primary,
      str: numOrUndef(b.STR),
      agi: numOrUndef(b.AGI),
      int: numOrUndef(b.INT),
      strPlus: numOrUndef(b.STRplus),
      agiPlus: numOrUndef(b.AGIplus),
      intPlus: numOrUndef(b.INTplus),
      abilities: abilList,
      heroAbilities: heroAbilList,
      sellItems: [...new Set([...splitCodeList(ini.sellitems || ab.sellitems), ...splitCodeList(ini.makeitems || ab.makeitems)])],
      sellUnits: splitCodeList(ini.sellunits || ab.sellunits),
      pointValue: numOrUndef(d.points),
      level: numOrUndef(b.level),
      isHero,
      isBuilding: isBldg,
      invulnerable: abilList.includes('Avul'),
      locust: abilList.includes('Aloc'),
    })
  }

  const iData = parseSlkTable(inputs.itemData)
  const iIni = parseIniSections(inputs.itemTexts)
  for (const id of new Set<string>([...iData.keys(), ...iIni.keys()])) {
    const d = iData.get(id) ?? {}
    const ini = iIni.get(id) ?? {}
    const iconPath = ini.art
    const modelPath = d.file
    trackAsset(iconPath)
    trackAsset(modelPath)
    items.set(id, {
      rawcode: id,
      baseRawcode: isKnownWc3ItemCode(id) ? id : 'ratf',
      name: cleanText(ini.name || d.comment),
      description: cleanText(ini.ubertip || ini.description || ini.tip),
      iconPath,
      modelPath,
      goldCost: numOrUndef(d.goldcost),
      lumberCost: numOrUndef(d.lumbercost),
      charges: numOrUndef(d.uses),
      level: numOrUndef(d.Level ?? d.oldLevel),
      itemClass: d.class,
      abilities: splitCodeList(d.abilList),
      powerup: d.powerup === '1',
      usable: d.usable === '1',
      perishable: d.perishable === '1',
    })
  }

  const aData = parseSlkTable(inputs.abilityData)
  const aIni = parseIniSections(inputs.abilityTexts)
  for (const id of new Set<string>([...aData.keys(), ...aIni.keys()])) {
    const d = aData.get(id) ?? {}
    const ini = aIni.get(id) ?? {}
    const iconPath = ini.art || ini.researchart
    trackAsset(iconPath)
    const tipText = cleanText(ini.tip || ini.researchtip)
    const rawName = cleanText(ini.name || d.comments)
    abilities.set(id, {
      rawcode: id,
      baseRawcode: d.code && isKnownWc3AbilityCode(d.code) ? d.code : (d.code?.length === 4 ? d.code : (isKnownWc3AbilityCode(id) ? id : 'AHhb')),
      name: rawName || deriveAbilityNameFromTip(tipText),
      tip: tipText,
      uberTip: cleanText(ini.ubertip || ini.researchubertip),
      iconPath,
      hotkey: ini.hotkey || ini.researchhotkey,
      hero: d.hero === '1',
      item: d.item === '1',
      levels: numOrUndef(d.levels),
      reqLevel: numOrUndef(d.reqLevel),
      manaCost: numOrUndef(d.Cost1),
      cooldownSec: numOrUndef(d.Cool1),
      castRange: numOrUndef(d.Rng1),
      area: numOrUndef(d.Area1),
      dataA: numOrUndef(d.DataA1),
      dataB: numOrUndef(d.DataB1),
      dataC: numOrUndef(d.DataC1),
      spellList: d.code === 'Aspb' && d.DataA1 ? splitCodeList(d.DataA1) : undefined,
      summonUnit: d.UnitID1 ? splitCodeList(d.UnitID1)[0] : undefined,
    })
  }

  // 2. Overlay W3O binary modifications (e.g. 守卫剑阁·纵横天下 2.5 and V1.2A8 war3map.w3a)
  for (const entry of parseW3oBinary(inputs.w3u, false, wts)) {
    const baseFlags = getBaseWc3UnitFlags(entry.baseRawcode)
    const cur: MutableUnit = units.get(entry.rawcode) ?? {
      rawcode: entry.rawcode,
      baseRawcode: inferWc3BaseUnitRawcode(
        entry.rawcode,
        entry.baseRawcode,
        undefined,
        baseFlags?.building,
        baseFlags?.hero ?? (entry.rawcode[0] >= 'A' && entry.rawcode[0] <= 'Z'),
      ),
      isHero: baseFlags?.hero ?? (entry.rawcode[0] >= 'A' && entry.rawcode[0] <= 'Z'),
      isBuilding: baseFlags?.building ?? false,
    }
    for (const mod of entry.mods) {
      const s = typeof mod.value === 'string' ? mod.value : undefined
      const n = typeof mod.value === 'number' ? mod.value : Number(mod.value)
      switch (mod.id) {
        case 'unam': {
          const nm = cleanText(s)
          if (nm && !(cur.isHero && cur.properName)) cur.name = nm
          break
        }
        case 'upro': {
          const p = cleanText(s)?.split(',')[0]?.trim()
          if (p) { cur.properName = p; if (cur.isHero) cur.name = p }
          break
        }
        case 'umdl': if (s) { cur.modelPath = s; trackAsset(s) } break
        case 'uico': if (s) { cur.iconPath = s; trackAsset(s) } break
        case 'uhpm': if (Number.isFinite(n) && n > 0) cur.hp = n; break
        case 'uhpr': if (Number.isFinite(n)) cur.hpRegen = n; break
        case 'umpi': if (Number.isFinite(n)) cur.manaInitial = n; break
        case 'umpm': if (Number.isFinite(n)) cur.mana = n; break
        case 'udef': if (Number.isFinite(n)) cur.armor = n; break
        case 'ugol': if (Number.isFinite(n)) cur.goldCost = n; break
        case 'ulum': if (Number.isFinite(n)) cur.lumberCost = n; break
        case 'ufoo': if (Number.isFinite(n)) cur.foodCost = n; break
        case 'ubba': if (Number.isFinite(n)) cur.bountyBase = n; break
        case 'ubdi': if (Number.isFinite(n)) cur.bountyDice = n; break
        case 'ubsi': if (Number.isFinite(n)) cur.bountySides = n; break
        case 'ulba': if (Number.isFinite(n)) cur.lumberBounty = n; break
        case 'umvs': if (Number.isFinite(n)) cur.speed = n; break
        case 'usca': if (Number.isFinite(n) && n > 0) cur.scale = n; break
        case 'usid': if (Number.isFinite(n) && n > 0) cur.sight = n; break
        case 'ua1b': if (Number.isFinite(n)) cur.attackBase = n; break
        case 'ua1d': if (Number.isFinite(n)) cur.attackDice = n; break
        case 'ua1s': if (Number.isFinite(n)) cur.attackSides = n; break
        case 'ua1r': if (Number.isFinite(n)) cur.attackRange = n; break
        case 'ua1c': if (Number.isFinite(n) && n > 0) cur.attackCooldown = n; break
        case 'upra': if (s && /^(STR|AGI|INT)$/i.test(s)) cur.primaryAttr = s.toUpperCase() as 'STR' | 'AGI' | 'INT'; break
        case 'ustr': if (Number.isFinite(n)) cur.str = n; break
        case 'uagi': if (Number.isFinite(n)) cur.agi = n; break
        case 'uint': if (Number.isFinite(n)) cur.int = n; break
        case 'ustp': if (Number.isFinite(n)) cur.strPlus = n; break
        case 'uagp': if (Number.isFinite(n)) cur.agiPlus = n; break
        case 'uinp': if (Number.isFinite(n)) cur.intPlus = n; break
        case 'uabi': if (s !== undefined) {
          const list = splitCodeList(s)
          cur.abilities = list
          cur.invulnerable = list.includes('Avul')
          cur.locust = list.includes('Aloc')
        } break
        case 'uhab': if (s !== undefined) cur.heroAbilities = splitCodeList(s); break
        case 'umki':
        case 'usei': if (s !== undefined) {
          cur.sellItems = [...new Set([...(cur.sellItems ?? []), ...splitCodeList(s)])]
        } break
        case 'useu': if (s !== undefined) cur.sellUnits = splitCodeList(s); break
        case 'upoi': if (Number.isFinite(n)) cur.pointValue = n; break
        case 'ulev': if (Number.isFinite(n)) cur.level = n; break
        case 'ubdg': cur.isBuilding = Boolean(n); break
      }
    }
    cur.baseRawcode = inferWc3BaseUnitRawcode(
      cur.rawcode,
      entry.baseRawcode,
      cur.modelPath,
      cur.isBuilding,
      cur.isHero,
      undefined,
      cur.attackRange,
    )
    units.set(entry.rawcode, cur)
  }

  for (const entry of parseW3oBinary(inputs.w3t, false, wts)) {
    const baseMeta = getBaseWc3ItemMeta(entry.baseRawcode) ?? getBaseWc3ItemMeta(entry.rawcode)
    const cur: MutableItem = items.get(entry.rawcode) ?? {
      rawcode: entry.rawcode,
      baseRawcode: isKnownWc3ItemCode(entry.baseRawcode) ? entry.baseRawcode : (baseMeta ? entry.baseRawcode : 'ratf'),
      ...(baseMeta ? {
        name: baseMeta.name,
        goldCost: baseMeta.goldCost,
        charges: baseMeta.charges || undefined,
        usable: baseMeta.usable,
        perishable: baseMeta.perishable,
        powerup: baseMeta.powerup,
        abilities: [...baseMeta.abilities],
      } : {}),
    }
    for (const mod of entry.mods) {
      const s = typeof mod.value === 'string' ? mod.value : undefined
      const n = typeof mod.value === 'number' ? mod.value : Number(mod.value)
      switch (mod.id) {
        case 'unam': cur.name = cleanText(s) || cur.name; break
        case 'utub':
        case 'ides':
        case 'utip': cur.description = cleanText(s) || cur.description; break
        case 'iico': if (s) { cur.iconPath = s; trackAsset(s) } break
        case 'ifil': if (s) { cur.modelPath = s; trackAsset(s) } break
        case 'igol': if (Number.isFinite(n)) cur.goldCost = n; break
        case 'ilum': if (Number.isFinite(n)) cur.lumberCost = n; break
        case 'iuse': if (Number.isFinite(n)) cur.charges = n; break
        case 'ilev': if (Number.isFinite(n)) cur.level = n; break
        case 'icla': if (s) cur.itemClass = s; break
        case 'iabi': if (s !== undefined) cur.abilities = splitCodeList(s); break
        case 'ipow': cur.powerup = Boolean(n); break
        case 'iusa': cur.usable = Boolean(n); break
        case 'iper': cur.perishable = Boolean(n); break
      }
    }
    items.set(entry.rawcode, cur)
  }

  // Seed unmodified stock WC3 items so shops & JASS triggers referencing standard rawcodes (e.g. 'rst1', 'rde1', 'sor2', 'bspd') resolve full metadata & bonuses
  for (const rawcode of listBaseWc3ItemCodes()) {
    if (items.has(rawcode)) continue
    const baseMeta = getBaseWc3ItemMeta(rawcode)
    if (!baseMeta) continue
    items.set(rawcode, {
      rawcode,
      baseRawcode: isKnownWc3ItemCode(rawcode) ? rawcode : 'ratf',
      name: baseMeta.name,
      goldCost: baseMeta.goldCost,
      charges: baseMeta.charges || undefined,
      usable: baseMeta.usable,
      perishable: baseMeta.perishable,
      powerup: baseMeta.powerup,
      abilities: [...baseMeta.abilities],
    })
  }

  for (const entry of parseW3oBinary(inputs.w3a, true, wts)) {
    const cur: MutableAbility = abilities.get(entry.rawcode) ?? {
      rawcode: entry.rawcode,
      baseRawcode: isKnownWc3AbilityCode(entry.baseRawcode) ? entry.baseRawcode : 'AHhb',
    }
    for (const mod of entry.mods) {
      const s = typeof mod.value === 'string' ? mod.value : undefined
      const n = typeof mod.value === 'number' ? mod.value : Number(mod.value)
      switch (mod.id) {
        case 'anam': cur.name = cleanText(s) || cur.name; break
        case 'atp1':
        case 'aret': if (mod.level <= 1 && s) cur.tip = cleanText(s) || cur.tip; break
        case 'aub1':
        case 'arut': if (mod.level <= 1 && s) cur.uberTip = cleanText(s) || cur.uberTip; break
        case 'aart':
        case 'arar': if (s) { cur.iconPath = s; trackAsset(s) } break
        case 'ahky':
        case 'arhk': if (s) cur.hotkey = s; break
        case 'aher': cur.hero = Boolean(n); break
        case 'aite': cur.item = Boolean(n); break
        case 'alev': if (Number.isFinite(n)) cur.levels = n; break
        case 'arlv': if (Number.isFinite(n)) cur.reqLevel = n; break
        case 'amcs': if (mod.level <= 1 && Number.isFinite(n)) cur.manaCost = n; break
        case 'acdn': if (mod.level <= 1 && Number.isFinite(n)) cur.cooldownSec = n; break
        case 'aran': if (mod.level <= 1 && Number.isFinite(n)) cur.castRange = n; break
        case 'aare': if (mod.level <= 1 && Number.isFinite(n)) cur.area = n; break
        case 'Iatt':
        case 'Idef':
        case 'Ilif':
        case 'Iman':
        case 'Iagi':
        case 'Ocr1':
        case 'Rel1':
        case 'Ocl1':
        case 'Htb1':
        case 'Ctb1':
        case 'Udc1':
        case 'Ufn1':
        case 'Ucs1':
        case 'Osh1':
        case 'Uim1':
        case 'Wrs1':
        case 'Htc1':
        case 'Hhb1':
        case 'Ohw1':
        case 'Efk1':
        case 'Hfs1':
        case 'Hbz2':
          if (mod.level <= 1 && Number.isFinite(n)) cur.dataA = n
          break
        case 'spb1':
          if (mod.level <= 1 && s) cur.spellList = splitCodeList(s)
          break
        case 'Unit':
        case 'Swu1':
        case 'Hwe1':
        case 'Sfu1':
        case 'hwdu':
          if (mod.level <= 1 && s) cur.summonUnit = splitCodeList(s)[0]
          break
        case 'Neg3':
        case 'Neg4':
        case 'Neg5':
        case 'Neg6': {
          if (mod.level === 1 && s) {
            const pair = splitCodeList(s)
            if (pair.length === 2 && pair[0] !== pair[1]) {
              const nextMap = {...(cur.upgradeMap ?? {})}
              nextMap[pair[0]] = pair[1]
              cur.upgradeMap = nextMap
            }
          }
          break
        }
        case 'Iint':
        case 'Ocr2':
          if (mod.level <= 1 && Number.isFinite(n)) cur.dataB = n
          break
        case 'Istr':
          if (mod.level <= 1 && Number.isFinite(n)) cur.dataC = n
          break
      }
    }
    if (!cur.name && cur.tip) cur.name = deriveAbilityNameFromTip(cur.tip)
    abilities.set(entry.rawcode, cur)
  }

  // 3. Synthesize authentic item combat bonuses from each item's ability list (`AIat`, `AIde`, `AIml`, `AImm`, `AIab`, `Arel`, `AOcr`)
  for (const it of items.values()) {
    if (!it.abilities?.length) continue
    let atk = 0, arm = 0, hp = 0, mp = 0, str = 0, agi = 0, int = 0, regen = 0, critC = 0, critM = 0
    for (const abId of it.abilities) {
      const ab = abilities.get(abId)
      const fallback = !ab ? getBaseWc3ItemAbilityBonus(abId) : undefined
      if (!ab && !fallback) continue
      const code = ab?.baseRawcode ?? fallback!.code
      const a = ab?.dataA ?? fallback?.a ?? 0
      const b = ab?.dataB ?? fallback?.b ?? 0
      const c = ab?.dataC ?? fallback?.c ?? 0
      if (code === 'AIat') atk += a
      else if (code === 'AIde') arm += a
      else if (code === 'AIml') hp += a
      else if (code === 'AImm') mp += a
      else if (code === 'AIab') { agi += a; int += b; str += c }
      else if (code === 'Arel') regen += a
      else if ((code === 'AOcr' || code === 'ACct') && a > 0 && b > 1) { critC = Math.max(critC, a); critM = Math.max(critM, b) }
    }
    if (atk) it.attackBonus = (it.attackBonus ?? 0) + atk
    if (arm) it.armorBonus = (it.armorBonus ?? 0) + arm
    if (hp) it.hpBonus = (it.hpBonus ?? 0) + hp
    if (mp) it.manaBonus = (it.manaBonus ?? 0) + mp
    if (str) it.strBonus = (it.strBonus ?? 0) + str
    if (agi) it.agiBonus = (it.agiBonus ?? 0) + agi
    if (int) it.intBonus = (it.intBonus ?? 0) + int
    if (regen) it.hpRegenBonus = (it.hpRegenBonus ?? 0) + regen
    if (critC > 0 && critM > 1) { it.critChance = critC; it.critMult = critM }
  }

  return {
    units: Object.fromEntries(units),
    items: Object.fromEntries(items),
    abilities: Object.fromEntries(abilities),
    assetPaths,
  }
}

function deriveAbilityNameFromTip(tip?: string): string | undefined {
  if (!tip) return undefined
  const s = tip
    .replace(/^学习\s*/, '')
    .replace(/\s*[-—]\s*\[.*$/, '')
    .replace(/\s*\[等级.*$/, '')
    .replace(/\([A-Za-z0-9]\)\s*$/, '')
    .replace(/（[A-Za-z0-9]）\s*$/, '')
    .trim()
  return s || undefined
}
