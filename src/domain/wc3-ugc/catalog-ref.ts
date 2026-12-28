import {WC3_ABILITIES, WC3_ITEMS, WC3_UNIT_SPECS, isWc3Kind} from '../../units/wc3-catalog.ts'

const KNOWN_BASE_RAWCODES: ReadonlySet<string> = new Set(
  Object.values(WC3_UNIT_SPECS).map(s => s.rawcode),
)

const MODEL_TO_BASE_RAWCODE = new Map<string, string>()
for (const spec of Object.values(WC3_UNIT_SPECS)) {
  if (spec.modelKey && !MODEL_TO_BASE_RAWCODE.has(spec.modelKey.toLowerCase())) {
    MODEL_TO_BASE_RAWCODE.set(spec.modelKey.toLowerCase(), spec.rawcode)
  }
}

function normalizeModelStem(path?: string): string {
  if (!path) return ''
  const norm = path.replace(/\//g, '\\').toLowerCase().replace(/\.(mdx|mdl)$/i, '')
  const slash = norm.lastIndexOf('\\')
  return slash >= 0 ? norm.slice(slash + 1) : norm
}

export function getBaseWc3UnitFlags(rawcode: string): {hero: boolean, building: boolean} | undefined {
  const key = 'wc3_' + rawcode
  if (!isWc3Kind(key)) return undefined
  const spec = WC3_UNIT_SPECS[key]
  return {hero: spec.hero, building: spec.building}
}

export function isKnownWc3ItemCode(rawcode: string): boolean {
  return Object.hasOwn(WC3_ITEMS, rawcode)
}

export function isKnownWc3AbilityCode(rawcode: string): boolean {
  return Object.hasOwn(WC3_ABILITIES, rawcode)
}

export function inferWc3BaseUnitRawcode(
  rawcode: string,
  explicitParent: string | undefined,
  modelPath: string | undefined,
  isBuilding: boolean | undefined,
  isHero: boolean | undefined,
  raceHint?: string,
  attackRange?: number,
): string {
  const wantRanged = (attackRange ?? 0) >= 220
  if (explicitParent && KNOWN_BASE_RAWCODES.has(explicitParent)) {
    const pSpec = WC3_UNIT_SPECS[('wc3_' + explicitParent) as keyof typeof WC3_UNIT_SPECS]
    const pRanged = (pSpec?.weapons[0]?.range ?? 0) >= 80
    if (!attackRange || wantRanged === pRanged || isBuilding) return explicitParent
  }
  if (KNOWN_BASE_RAWCODES.has(rawcode)) {
    const rSpec = WC3_UNIT_SPECS[('wc3_' + rawcode) as keyof typeof WC3_UNIT_SPECS]
    const rRanged = (rSpec?.weapons[0]?.range ?? 0) >= 80
    if (!attackRange || wantRanged === rRanged || isBuilding) return rawcode
  }
  const stem = normalizeModelStem(modelPath)
  if (stem) {
    for (const [key, raw] of MODEL_TO_BASE_RAWCODE) {
      if (key.endsWith(stem) || stem.includes(key)) {
        const candidate = WC3_UNIT_SPECS[('wc3_' + raw) as keyof typeof WC3_UNIT_SPECS]
        const cRanged = (candidate?.weapons[0]?.range ?? 0) >= 80
        if (
          candidate &&
          Boolean(isHero) === candidate.hero &&
          Boolean(isBuilding) === candidate.building &&
          (!attackRange || wantRanged === cRanged || isBuilding)
        ) {
          return raw
        }
      }
    }
  }
  const lead = rawcode[0] ?? 'h'
  const hero = isHero ?? (lead >= 'A' && lead <= 'Z')
  const race = (raceHint ?? '').toLowerCase()
  if (isBuilding) {
    if (race.includes('orc') || lead === 'o') return 'owtw'
    if (race.includes('undead') || lead === 'u') return 'uzg1'
    if (race.includes('night') || lead === 'e') return 'etrp'
    return 'hwtw'
  }
  if (hero) {
    if (wantRanged) {
      if (race.includes('orc') || lead === 'O') return 'Ofar'
      if (race.includes('undead') || lead === 'U') return 'Ulic'
      if (race.includes('night') || lead === 'E') return 'Emoo'
      if (lead === 'N') return 'Nngs'
      return 'Hamg'
    }
    if (race.includes('orc') || lead === 'O') return 'Obla'
    if (race.includes('undead') || lead === 'U') return 'Udea'
    if (race.includes('night') || lead === 'E') return 'Edem'
    if (lead === 'N') return 'Nbst'
    return 'Hpal'
  }
  if (wantRanged) {
    if (race.includes('orc') || lead === 'o') return 'ohun'
    if (race.includes('undead') || lead === 'u') return 'ucry'
    if (race.includes('night') || lead === 'e') return 'earc'
    return 'hrif'
  }
  if (race.includes('orc') || lead === 'o') return 'ogru'
  if (race.includes('undead') || lead === 'u') return 'ugho'
  if (race.includes('night') || lead === 'e') return 'edry'
  return 'hfoo'
}
