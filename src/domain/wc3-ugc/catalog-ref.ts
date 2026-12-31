import {WC3_ABILITIES, WC3_ITEMS, WC3_UNIT_SPECS, isWc3Kind} from '../../units/wc3-catalog.ts'

// Official destructables with targType="tree" in war3.w3mod:units/destructabledata.slk.
export const WC3_BASE_TREES: ReadonlySet<string> = new Set([
  'ATtc', 'ATtr', 'BTtc', 'BTtw', 'CTtc', 'CTtr', 'DTsh', 'FTtw', 'GTsh', 'ITtc',
  'ITtw', 'JTct', 'JTtw', 'KTtw', 'LTlt', 'NTiw', 'NTtc', 'NTtw', 'OTtw', 'VTlt',
  'WTst', 'WTtw', 'YTct', 'YTft', 'YTst', 'YTwt', 'Yts1', 'Ytsc', 'ZTtc', 'ZTtw',
])

const KNOWN_BASE_RAWCODES: ReadonlySet<string> = new Set(
  Object.values(WC3_UNIT_SPECS).map(s => s.rawcode),
)

const MPQ_STEM_TO_WC3_RAWCODE: Readonly<Record<string, string>> = {
  // Human heroes & units
  heropaladin: 'Hpal', arthas: 'Hpal', arthaswithsword: 'Hpal', proudmoore: 'Hpal', uther: 'Hpal',
  heroarchmage: 'Hamg', antonidas: 'Hamg', jaina: 'Hamg',
  heromountainking: 'Hmkg', muradin: 'Hmkg',
  herobloodelf: 'Hblm', kael: 'Hblm',
  footman: 'hfoo', thecaptain: 'hfoo', militia: 'hmil',
  knight: 'hkni', lordgarithos: 'hkni', chaoswarlord: 'hkni', banditlord: 'hkni',
  rifleman: 'hrif', priest: 'hmpr', humanmage: 'hmpr', sorceress: 'hsor',
  bloodelfspellthief: 'hspt', spellbreaker: 'hspt',
  mortarteam: 'hmtm', flyingmachine: 'hgyr', gyrocopter: 'hgyr', gryphonrider: 'hgry',
  dragonhawk: 'hdhw', siegetank: 'hmtt', steamtank: 'hmtt', peasant: 'hpea', highelfpeasant: 'hmil',
  waterelemental: 'hwat', phoenix: 'hphx',
  // Orc heroes & units
  heroblademaster: 'Obla', chaosblademaster: 'Obla', gromhellscream: 'Obla',
  herofarseer: 'Ofar', thrall: 'Ofar',
  herotaurenchieftain: 'Otch', cairne: 'Otch',
  heroshadowhunter: 'Oshd', rokhan: 'Oshd',
  grunt: 'ogru', chaosgrunt: 'ogru',
  headhunter: 'ohun', berserker: 'otbk',
  shaman: 'oshm', witchdoctor: 'odoc', spiritwalker: 'ospw',
  raider: 'orai', wolfrider: 'orai', chaoswolfrider: 'orai',
  kodobeast: 'okod', kotobeast: 'okod', chaoskotobeast: 'okod',
  windrider: 'owyv', wyvernrider: 'owyv', trollbatrider: 'otbr',
  tauren: 'otau', catapult: 'ocat', demolisher: 'ocat', peon: 'opeo',
  // Undead heroes & units
  herodeathknight: 'Udea', evilSYLVANAS: 'Nbrn',
  herolich: 'Ulic', kelthuzad: 'Ulic',
  herodreadlord: 'Udre', tichondrius: 'Udre', malganis: 'Udre',
  herocryptlord: 'Ucrl',
  ghoul: 'ugho', cryptfiend: 'ucry', gargoyle: 'ugar', abomination: 'uabo',
  meatwagon: 'umtw', necromancer: 'unec', banshee: 'uban', FrostWyrm: 'ufro', frostwyrm: 'ufro',
  obsidianstatue: 'uobs', shade: 'ushd', skeletonwarrior: 'uske', skeletalarcher: 'uskm',
  // Night Elf heroes & units
  herodemonhunter: 'Edem', illidanevil: 'Edem', illidanmorphed: 'Edem',
  herokeeperofthegrove: 'Ekee', herokeeperofthegroveghost: 'Ekee', furion: 'Ekee', malfurion: 'Ekee', malfurionnostag: 'Ekee',
  heromoonpriestess: 'Emoo', heroarcher: 'Emoo', tyrande: 'Emoo', shandris: 'earc',
  herowarden: 'Ewar', maiev: 'Ewar', assassin: 'Ewar', ninja: 'Ewar', vengeance: 'even',
  wisp: 'ewsp', archer: 'earc', runner: 'earc', huntress: 'esen', dryad: 'edry',
  druidoftheclaw: 'edoc', druidofthetalon: 'edot', mountaingiant: 'emtg',
  hippogryph: 'ehip', chimaera: 'echm', faeriedragon: 'efdr', glaivethrower: 'ebal', treant: 'efon',
  treeoflife: 'etol', ancientprotector: 'etrp',
  // Neutral Tavern heroes, buildings & creeps in WC3_UNIT_SPECS
  beastmaster: 'Nbst', rexxar: 'Nbst',
  pandarenbrewmaster: 'Npbm', stormpandarenbrewmaster: 'npn2', earthpandarenbrewmaster: 'npn3', firepandarenbrewmaster: 'npn1',
  darkranger: 'Nbrn', nagaseawitch: 'Nngs', heronagaseawitch: 'Nngs',
  pitlord: 'Nplh', heropitlord: 'Nplh', mannoroth: 'Nplh', kiljaeden: 'Nplh', archimonde: 'Nplh',
  firelord: 'Nfir', heroflamelord: 'Nfir', HeroTinker: 'Ntin', herotinker: 'Ntin',
  goblinchemist: 'Nalc', herogoblinalchemist: 'Nalc',
  darktrollshadowpriest: 'nfsp', foresttrollshadowpriest: 'nfsp', icetrollshadowpriest: 'nfsp', foresttroll: 'nftr',
  ogre: 'nogr', ogremagi: 'nomg', ogrelord: 'nogm', infernal: 'ninf', tornado: 'ntor',
  goblinzeppelin: 'nzep', goblinsapper: 'ngsp',
  // Melee structures & workers referenced by custom units
  workshop: 'harm', watchtower: 'owtw', voodoolounge: 'ovln', ziggurat: 'uzig',
  acolyte: 'uaco', skeleton: 'uske', skeletonmage: 'uskm', battroll: 'otbr',
}

// Stems whose 3D model is an exact 1-to-1 match with a stock melee pack in wc3ModelPacks
// (excluding Campaign/Creep/Doodad variants like Arthas, Proudmoore, Furion, Tent, etc.).
const EXACT_MELEE_MODEL_STEMS: Readonly<Record<string, string>> = {
  heropaladin: 'Hpal', heroarchmage: 'Hamg', heromountainking: 'Hmkg', herobloodelf: 'Hblm',
  footman: 'hfoo', militia: 'hmil', knight: 'hkni', rifleman: 'hrif', priest: 'hmpr',
  sorceress: 'hsor', bloodelfspellthief: 'hspt', spellbreaker: 'hspt', mortarteam: 'hmtm',
  flyingmachine: 'hgyr', gyrocopter: 'hgyr', gryphonrider: 'hgry', dragonhawk: 'hdhw',
  siegetank: 'hmtt', steamtank: 'hmtt', peasant: 'hpea', waterelemental: 'hwat', phoenix: 'hphx',
  workshop: 'harm',
  heroblademaster: 'Obla', herofarseer: 'Ofar', herotaurenchieftain: 'Otch', heroshadowhunter: 'Oshd',
  grunt: 'ogru', headhunter: 'ohun', berserker: 'otbk', shaman: 'oshm', witchdoctor: 'odoc',
  spiritwalker: 'ospw', raider: 'orai', wolfrider: 'orai', kodobeast: 'okod', kotobeast: 'okod',
  windrider: 'owyv', wyvernrider: 'owyv', trollbatrider: 'otbr', battroll: 'otbr',
  tauren: 'otau', catapult: 'ocat', demolisher: 'ocat', peon: 'opeo',
  watchtower: 'owtw', voodoolounge: 'ovln',
  herodeathknight: 'Udea', herolich: 'Ulic', herodreadlord: 'Udre', herocryptlord: 'Ucrl',
  acolyte: 'uaco', ghoul: 'ugho', cryptfiend: 'ucry', gargoyle: 'ugar', abomination: 'uabo',
  meatwagon: 'umtw', necromancer: 'unec', banshee: 'uban', frostwyrm: 'ufro',
  obsidianstatue: 'uobs', shade: 'ushd', skeletonwarrior: 'uske', skeleton: 'uske',
  skeletalarcher: 'uskm', skeletonmage: 'uskm', ziggurat: 'uzig',
  herodemonhunter: 'Edem', herokeeperofthegrove: 'Ekee', heromoonpriestess: 'Emoo', herowarden: 'Ewar',
  wisp: 'ewsp', archer: 'earc', huntress: 'esen', dryad: 'edry', druidoftheclaw: 'edoc',
  druidofthetalon: 'edot', mountaingiant: 'emtg', hippogryph: 'ehip', chimaera: 'echm',
  faeriedragon: 'efdr', glaivethrower: 'ebal', treant: 'efon', vengeance: 'even',
  treeoflife: 'etol', ancientprotector: 'etrp',
  beastmaster: 'Nbst', pandarenbrewmaster: 'Npbm', stormpandarenbrewmaster: 'npn2',
  earthpandarenbrewmaster: 'npn3', firepandarenbrewmaster: 'npn1', darkranger: 'Nbrn',
  nagaseawitch: 'Nngs', heronagaseawitch: 'Nngs', pitlord: 'Nplh', heropitlord: 'Nplh',
  firelord: 'Nfir', heroflamelord: 'Nfir', herotinker: 'Ntin', goblinchemist: 'Nalc',
  herogoblinalchemist: 'Nalc', darktrollshadowpriest: 'nfsp', foresttrollshadowpriest: 'nfsp',
  infernal: 'ninf', tornado: 'ntor', goblinzeppelin: 'nzep', goblinsapper: 'ngsp',
}

function lookupStemTable(table: Readonly<Record<string, string>>, stem: string): string | undefined {
  if (!stem) return undefined
  if (Object.hasOwn(table, stem)) return table[stem]
  const stripped = stem.replace(/_v\d+$/, '')
  if (stripped !== stem && Object.hasOwn(table, stripped)) return table[stripped]
  return undefined
}

export function resolveExactMeleeModelKind(modelPath: string | undefined): string | undefined {
  const stem = normalizeModelStem(modelPath)
  const hit = lookupStemTable(EXACT_MELEE_MODEL_STEMS, stem)
  if (!hit || !KNOWN_BASE_RAWCODES.has(hit)) return undefined
  return 'wc3_' + hit
}

export function resolveWc3RawcodeFromModelPath(
  modelPath: string | undefined,
  isBuilding?: boolean,
  isHero?: boolean,
): string | undefined {
  const stem = normalizeModelStem(modelPath)
  if (!stem) return undefined
  const hit = lookupStemTable(MPQ_STEM_TO_WC3_RAWCODE, stem)
  if (hit && KNOWN_BASE_RAWCODES.has(hit)) {
    const spec = WC3_UNIT_SPECS[('wc3_' + hit) as keyof typeof WC3_UNIT_SPECS]
    if (spec && Boolean(isBuilding) === spec.building && (!isHero || !spec.worker)) {
      return hit
    }
  }
  return undefined
}

function normalizeModelStem(path?: string): string {
  if (!path) return ''
  const norm = path.replace(/\//g, '\\').toLowerCase().replace(/\.(mdx|mdl)$/i, '')
  const slash = norm.lastIndexOf('\\')
  return slash >= 0 ? norm.slice(slash + 1) : norm
}

const EXTRA_STOCK_BUILDINGS: ReadonlySet<string> = new Set([
  'net1', 'net2', 'nbt1', 'nbt2', 'nft1', 'nft2', 'ndt1', 'ndt2', 'ntt1', 'ntx2',
  'hctw', 'hgtw', 'hwtw', 'hatw', 'owtw', 'uzg1', 'uzg2', 'etrp',
  'ngme', 'ntav', 'nmrk', 'nmer', 'nfoh', 'nmoo', 'nwgt', 'ngol', 'nshp', 'ngad',
])

export function getBaseWc3UnitFlags(rawcode: string): {hero: boolean, building: boolean} | undefined {
  const key = 'wc3_' + rawcode
  if (isWc3Kind(key)) {
    const spec = WC3_UNIT_SPECS[key]
    return {hero: spec.hero, building: spec.building}
  }
  if (EXTRA_STOCK_BUILDINGS.has(rawcode)) {
    return {hero: false, building: true}
  }
  return undefined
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
  const byModel = resolveWc3RawcodeFromModelPath(modelPath, isBuilding, isHero)
  if (byModel) return byModel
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

export type Wc3BaseItemMeta = {
  readonly name: string
  readonly goldCost: number
  readonly charges: number
  readonly usable: boolean
  readonly perishable: boolean
  readonly powerup: boolean
  readonly abilities: readonly string[]
}

// PLACEHOLDER_WC3: Compact standard WC3 item & passive item-ability metadata table for W3T inheritance.
const WC3_BASE_ITEMS_FALLBACK: Readonly<Record<string, readonly [string, number, number, number, string]>> = {"afac": ["奥蕾莉亚的精准长笛", 400, 0, 0, "AIar"], "ajen": ["远古坚韧杖鼓", 500, 0, 0, "AIae"], "amrc": ["召回护符", 250, 1, 3, "AIrt"], "anfg": ["远古雕像", 150, 0, 0, "AIi1"], "ankh": ["重生十字章", 450, 1, 2, "AIrc"], "arsc": ["奥术卷轴", 1000, 1, 3, "AIdb"], "arsh": ["奥金护盾", 3500, 0, 0, "AId5,AIdd"], "asbl": ["刺客之刃", 2000, 0, 0, "AIsz,AItj"], "axas": ["先祖法杖", 3000, 0, 1, "AIsh,AIae"], "azhr": ["艾苏恩之心", 200, 0, 0, ""], "belv": ["奎尔萨拉斯之靴+6", 400, 0, 0, "AIa6"], "bfhr": ["血羽之心", 2500, 0, 0, "AIaz"], "bgst": ["巨人力量腰带+6", 400, 0, 0, "AIs6"], "blba": ["折刃护甲", 3500, 0, 0, "AId7,AIad"], "brac": ["符文护腕", 400, 0, 0, "AIsr"], "brag": ["敏捷护腕", 50, 0, 0, "AIa1"], "bspd": ["速度之靴", 250, 0, 0, "AIms"], "btst": ["战旗", 1000, 0, 0, "AIfx"], "bzbe": ["空瓶子", 200, 0, 0, ""], "bzbf": ["装满的瓶子", 200, 0, 0, ""], "ccmd": ["主宰权杖", 700, 1, 3, "AIco"], "ches": ["奶酪", 250, 0, 0, ""], "ciri": ["法师长袍+6", 400, 0, 0, "AIi6"], "ckng": ["列王之冠+5", 1000, 0, 0, "AIx5"], "clfm": ["烈焰披风", 500, 0, 0, "AIcf"], "clsd": ["暗影斗篷", 100, 0, 0, "AIhm"], "cnhn": ["塞纳留斯之角", 200, 0, 0, "Arel,AIl1"], "cnob": ["贵族头环", 175, 0, 0, "AIx2"], "cosl": ["天界灵魂宝珠", 10000, 0, 1, "AIrx"], "crdt": ["死亡领主之冠", 6400, 0, 1, "AIfz,AIlf,AImz"], "crys": ["水晶球", 150, 3, 3, "AIta"], "desc": ["凯伦的逃脱匕首", 800, 0, 1, "AIbk"], "dkfw": ["一桶雷酒", 200, 0, 4, ""], "dphe": ["雷霆凤凰蛋", 200, 0, 4, ""], "drph": ["德鲁伊布袋", 50, 0, 0, "AIi1"], "dsum": ["召唤钻石", 400, 0, 3, "AUds"], "dthb": ["雷霆花的鳞茎", 200, 0, 4, ""], "dtsb": ["德雷克塔尔的法术书", 3350, 0, 1, "AItp,AImv,AIsr"], "dust": ["显影之尘", 75, 2, 3, "AItb"], "engr": ["雕饰鳞片", 700, 1, 3, "AIes"], "engs": ["附魔宝石", 200, 0, 0, ""], "envl": ["附魔小瓶", 450, 5, 3, "AIp3"], "esaz": ["艾苏恩的精华", 600, 0, 1, "AIh3"], "evtl": ["闪避护符", 300, 0, 0, "AIev"], "fgbd": ["蓝色幼龙蛋", 550, 1, 3, "AIbd"], "fgdg": ["恶魔雕像", 700, 1, 3, "AIfu"], "fgfh": ["尖刺项圈", 550, 1, 3, "AIfh"], "fgrd": ["红色幼龙蛋", 550, 1, 3, "AIfd"], "fgrg": ["岩石徽记", 550, 1, 3, "AIfr"], "fgsk": ["亡者之书", 450, 1, 3, "AIfs"], "fgun": ["信号枪", 125, 3, 3, "AIfa"], "flag": ["人类旗帜", 1000, 0, 0, "AIfm"], "frgd": ["寒冰护卫者", 1400, 0, 0, "AIft,AId5"], "frhg": ["火拳护手", 3500, 0, 0, "AId5,AIs2"], "fwss": ["冰龙颅骨盾", 750, 0, 0, "AId2,AIsr"], "gcel": ["急速手套", 125, 0, 0, "AIsx"], "gemt": ["真视宝石", 200, 0, 0, "Adt1"], "gfor": ["强固雕文", 200, 1, 7, "AIgf"], "gldo": ["基尔加丹宝珠", 450, 0, 0, "AIgd"], "glsk": ["古尔丹之颅", 200, 0, 0, ""], "gmfr": ["宝石碎片", 200, 0, 0, ""], "gobm": ["地精地雷", 225, 3, 3, "AIpm"], "gold": ["金币", 150, 1, 7, "AIgo"], "gomn": ["全知雕文", 300, 1, 7, "AIrv"], "gopr": ["净化雕文", 250, 0, 0, ""], "grsl": ["灵魂魔典", 1350, 10, 3, "AIpx"], "gsou": ["灵魂宝石", 1000, 1, 3, "AIso"], "guvi": ["夜视雕文", 125, 1, 7, "AIgu"], "gvsm": ["法术掌握手套", 1400, 0, 1, "AIcm,AIi6"], "hbth": ["好战头盔", 4200, 0, 1, "AIxk,AIa4,AIs4"], "hcun": ["灵巧头巾", 500, 0, 0, "AIa5,AIi5"], "hlst": ["生命石", 450, 1, 3, "AIh2,Arll"], "horl": ["古老圣物", 950, 0, 0, "AIae"], "hslv": ["治疗药膏", 100, 3, 3, "AIrl"], "hval": ["勇气头盔", 500, 0, 0, "AIs5,AIa5"], "infs": ["地狱火之石", 800, 1, 3, "AIin"], "iotw": ["野性神像", 550, 1, 3, "AIut"], "iwbr": ["铁树枝干", 50, 0, 0, "AIs1"], "jdrn": ["青玉戒指", 50, 0, 0, "AIa1"], "jpnt": ["给吉安娜·普罗德摩尔的便条", 200, 0, 0, ""], "k3m1": ["月亮水晶", 200, 0, 0, ""], "k3m2": ["不完整的三合月匙", 200, 0, 0, ""], "k3m3": ["三合月匙", 200, 0, 0, ""], "kgal": ["一桶麦酒", 850, 0, 0, "AIrm,Arel"], "klmm": ["血杀斧", 7500, 0, 0, "AItx,AIva"], "kpin": ["卡德加的洞察烟斗", 500, 0, 0, "AIba"], "ktrm": ["泰瑞纳斯国王的骨灰罐", 200, 0, 0, ""], "kybl": ["鲜血钥匙", 200, 0, 0, ""], "kygh": ["幽灵钥匙", 200, 0, 0, ""], "kymn": ["月亮钥匙", 200, 0, 0, ""], "kysn": ["太阳钥匙", 200, 0, 0, ""], "ledg": ["杰拉德丢失的帐本", 200, 0, 0, ""], "lgdh": ["军团末日号角", 500, 0, 0, "AIau"], "lhst": ["暴风雄狮号角", 400, 0, 0, "AIad"], "lmbr": ["一捆木材", 150, 1, 7, "AIlu"], "lnrn": ["雄狮之戒", 50, 0, 0, "AIa1"], "lure": ["怪兽诱饵", 200, 1, 3, "AImo"], "manh": ["生命手册", 200, 1, 7, "AImh"], "mcou": ["勇气勋章", 500, 0, 0, "AIs5,AIi5"], "mcri": ["机械小动物", 50, 1, 3, "Amec"], "mgtk": ["魔法钥匙串", 200, 0, 0, ""], "mlst": ["力量之锤", 50, 0, 0, "AIs1"], "mnsf": ["心灵法杖", 1800, 0, 0, "AI2m,AIba"], "mnst": ["魔法石", 450, 1, 3, "AIm2,AIrn"], "modt": ["死亡面具", 1000, 0, 0, "AIva"], "moon": ["月亮石", 50, 1, 3, "AIct"], "mort": ["莫戈林的报告", 200, 0, 0, ""], "nflg": ["暗夜精灵旗帜", 1000, 0, 0, "AIfn"], "nspi": ["法术免疫项链", 1000, 0, 0, "AImx"], "ocor": ["腐蚀宝珠", 375, 0, 0, "AIcb"], "odef": ["黑暗宝珠", 600, 0, 0, "AIdf"], "ofir": ["火焰宝珠", 250, 0, 0, "AIfb"], "oflg": ["兽人旗帜", 1000, 0, 0, "AIfo"], "ofr2": ["火焰宝珠", 250, 0, 0, "AIf2"], "ofro": ["冰霜宝珠", 800, 0, 0, "AIob"], "oli2": ["闪电宝珠", 375, 0, 0, "AIll"], "olig": ["闪电宝珠", 450, 0, 0, "AIlb,AIlp"], "oslo": ["减速宝珠", 550, 0, 0, "AIsb"], "oven": ["毒液宝珠", 325, 0, 0, "AIpb,Apo2"], "pams": ["反魔法药剂", 100, 1, 3, "AIxs"], "pclr": ["明澈药水", 160, 1, 3, "AIpr"], "pdi2": ["神圣药水", 550, 1, 3, "AIvg"], "pdiv": ["神圣药水", 550, 1, 3, "AIdv"], "penr": ["能量垂饰", 300, 0, 0, "AImb"], "pghe": ["强效治疗药水", 400, 1, 3, "AIh2"], "pgin": ["强效隐形药水", 200, 1, 3, "AIv2"], "pgma": ["强效法力药水", 400, 1, 3, "AIm2"], "phea": ["治疗药水", 150, 1, 3, "AIh1"], "phlt": ["好东西", 500, 0, 0, ""], "pinv": ["隐形药水", 100, 1, 3, "AIv1"], "plcl": ["次级明澈药水", 70, 1, 3, "AIpl"], "pman": ["法力药水", 150, 1, 3, "AIm1"], "pmna": ["法力垂饰", 600, 0, 0, "AIbm"], "pnvl": ["次级无敌药水", 150, 1, 3, "AIvl"], "pnvu": ["无敌药水", 400, 1, 3, "AIvu"], "pomn": ["全知药水", 400, 1, 3, "AIrv"], "pres": ["复原药水", 550, 1, 3, "AIre"], "prvt": ["活力护身符", 300, 0, 0, "AIlf"], "pspd": ["速度药水", 75, 1, 3, "AIsp"], "rag1": ["敏捷便鞋+3", 100, 0, 0, "AIa3"], "ram1": ["大法师之戒", 125, 0, 0, "AIx1"], "ram2": ["大法师之戒", 300, 0, 0, "AIx2"], "ram3": ["大法师之戒", 400, 0, 0, "AIx3"], "ram4": ["大法师之戒", 750, 0, 0, "AIx3,AIba"], "rat3": ["攻击之爪+3", 50, 0, 0, "AIat"], "rat6": ["攻击之爪+4", 125, 0, 0, "AItj"], "rat9": ["攻击之爪+8", 300, 0, 0, "AIt9"], "ratc": ["攻击之爪+12", 500, 0, 0, "AItc"], "ratf": ["攻击之爪+15", 800, 0, 0, "AItf"], "rde0": ["防护之戒+1", 50, 0, 0, "AId1"], "rde1": ["防护之戒+2", 125, 0, 0, "AId2"], "rde2": ["防护之戒+3", 100, 0, 0, "AId3"], "rde3": ["防护之戒+4", 125, 0, 0, "AId4"], "rde4": ["防护之戒+5", 300, 0, 0, "AId5"], "rdis": ["驱魔符文", 75, 1, 7, "APdi"], "rej1": ["初级恢复药水", 100, 1, 3, "AIp1"], "rej2": ["次级恢复药水", 150, 1, 3, "AIp2"], "rej3": ["恢复药水", 150, 1, 3, "AIp3"], "rej4": ["强效恢复药水", 450, 1, 3, "AIp4"], "rej5": ["次级恢复卷轴", 400, 1, 3, "AIp5"], "rej6": ["大型恢复卷轴", 500, 1, 3, "AIp6"], "rhe1": ["次级治疗符文", 100, 1, 7, "APh1"], "rhe2": ["治疗符文", 200, 1, 7, "APh2"], "rhe3": ["强效治疗符文", 300, 1, 7, "APh3"], "rhth": ["卡德加的生命宝石", 600, 0, 0, "AIl2"], "rin1": ["智力斗篷+3", 100, 0, 0, "AIi3"], "ritd": ["仪式匕首", 100, 2, 3, "AIg2"], "rlif": ["再生之戒", 300, 0, 0, "Arel"], "rma2": ["强效法力符文", 300, 1, 7, "APmg"], "rman": ["法力符文", 100, 1, 7, "APmr"], "rnec": ["通灵魔棒", 150, 4, 3, "AIrd"], "rnsp": ["优越之戒", 100, 0, 0, "AIx1"], "rots": ["海洋权杖", 1000, 5, 3, "AIwm,AIx2"], "rre1": ["次级复活符文", 100, 1, 7, "APrl"], "rre2": ["强效复活符文", 300, 1, 7, "APrr"], "rreb": ["重生符文", 250, 1, 7, "AIrb"], "rres": ["复原符文", 250, 1, 7, "APra"], "rspd": ["速度符文", 200, 1, 7, "APsa"], "rspl": ["灵魂链接符文", 150, 1, 7, "Aspp"], "rsps": ["护盾符文", 300, 1, 7, "ANse"], "rst1": ["食人魔力量护手+3", 100, 0, 0, "AIs3"], "rugt": ["符文护手", 725, 0, 0, "AId3,AIs3"], "rump": ["生锈的矿镐", 300, 0, 0, "AItg,AIbx"], "rwat": ["监视符文", 75, 1, 7, "APwt"], "rwiz": ["艺人面罩", 400, 0, 0, "AIrm"], "sand": ["亡者再临卷轴", 700, 1, 3, "AIan"], "sbch": ["天灾骨风铃", 400, 0, 0, "AIav"], "sbok": ["法术书", 325, 0, 1, "Aspb"], "scav": ["嗜财权杖", 700, 1, 3, "AIts"], "schl": ["治疗权杖", 4200, 0, 1, "AIhl,AIgx"], "sclp": ["隐藏关卡道具", 75, 1, 6, ""], "scul": ["邪恶军团卷轴", 950, 1, 3, "AIan"], "sehr": ["希雷诺斯之心", 200, 0, 0, ""], "sfog": ["乌云号角", 200, 0, 1, "AIfg"], "shar": ["寒冰碎片", 700, 1, 3, "AIir"], "shas": ["速度卷轴", 70, 1, 3, "AIsa"], "shcw": ["萨满利爪", 950, 0, 0, "AIlx"], "shdt": ["死亡领主之盾", 9000, 0, 0, "AIlf,AImz,AId0,AIcf"], "shea": ["治疗卷轴", 250, 1, 3, "AIha"], "shen": ["附魔盾牌", 650, 0, 0, "AId2,AIlz"], "shhn": ["荣誉护盾", 3350, 0, 0, "AId8,AIcd"], "shrs": ["微光烤肉", 150, 6, 3, "AIhx"], "shtm": ["萨满图腾", 600, 0, 1, "AIps"], "shwd": ["微光草", 200, 0, 4, ""], "silk": ["蛛丝胸针", 50, 4, 3, "AIwb"], "skrt": ["骸骨法器", 250, 0, 0, ""], "sksh": ["颅骨盾", 200, 0, 0, "AIs1"], "skul": ["献祭之颅", 50, 1, 3, "Ablp"], "sman": ["法力卷轴", 150, 1, 3, "AImr"], "sneg": ["虚无法杖", 200, 0, 1, "AIds"], "sor1": ["暗影宝珠+1", 50, 0, 0, "AItg,AIdn"], "sor2": ["暗影宝珠+2", 100, 0, 0, "AIth,AIdn"], "sor3": ["暗影宝珠+3", 200, 0, 0, "AIat,AIdn"], "sor4": ["暗影宝珠+4", 300, 0, 0, "AIti,AId1,AIdn"], "sor5": ["暗影宝珠+5", 350, 0, 0, "AItj,AId1,AIdn"], "sor6": ["暗影宝珠+6", 400, 0, 0, "AIt6,AId1,AIdn"], "sor7": ["暗影宝珠+7", 550, 0, 0, "AItk,AId2,AIdn"], "sor8": ["暗影宝珠+8", 700, 0, 0, "AItl,AId2,AIdn"], "sor9": ["暗影宝珠+9", 900, 0, 0, "AIt9,AId2,Arel,AIdn"], "sora": ["暗影宝珠+10", 1250, 0, 0, "AItn,AId3,Arel,AIdn"], "sorf": ["暗影宝珠碎片", 200, 0, 4, ""], "soul": ["灵魂", 1000, 0, 0, ""], "spre": ["保存法杖", 150, 0, 1, "ANpr"], "sprn": ["蜘蛛戒指", 50, 0, 0, "AIa1"], "spro": ["保护卷轴", 150, 1, 3, "AIda"], "spsh": ["法盾护符", 600, 0, 0, "ANss"], "srbd": ["灼热之刃", 1650, 0, 0, "AIfw,AIcs"], "sreg": ["恢复卷轴", 100, 1, 3, "AIsl"], "sres": ["复原卷轴", 550, 1, 3, "AIra"], "sror": ["野兽卷轴", 400, 1, 3, "AIrr"], "srrc": ["复活卷轴", 700, 1, 3, "AIrs"], "srtl": ["塞拉希尔", 5500, 0, 0, "AIsx,AItf"], "ssan": ["庇护法杖", 200, 0, 1, "ANsa"], "ssil": ["沉默法杖", 600, 0, 1, "AIse"], "stel": ["传送法杖", 150, 0, 1, "AImt"], "stpg": ["发条企鹅", 450, 0, 1, "AIpz"], "stre": ["复生法杖", 200, 0, 1, "AInd"], "stwa": ["结实的战斧", 600, 0, 0, "AItj"], "stwp": ["城镇传送卷轴", 325, 1, 3, "AItp"], "sxpl": ["驱魔种子", 200, 0, 0, ""], "tbak": ["迷你列王祭坛", 180, 1, 3, "AIbh"], "tbar": ["迷你兵营", 160, 1, 3, "AIbs"], "tbsm": ["迷你铁匠铺", 200, 1, 3, "AIbb"], "tcas": ["迷你城堡", 800, 1, 3, "AIbl"], "tdex": ["敏捷之书", 150, 1, 7, "AIam"], "tdx2": ["敏捷之书+2", 300, 1, 7, "AIgm"], "tels": ["地精夜视镜", 200, 0, 0, "AIuv"], "texp": ["经验之书", 500, 1, 7, "AIem"], "tfar": ["迷你农场", 75, 1, 3, "AIbf"], "tgrh": ["迷你大厅", 600, 1, 3, "AIbg"], "tgxp": ["强效经验之书", 1000, 1, 7, "AIe2"], "thdm": ["雷蜥钻石", 1190, 0, 1, "AIcl"], "thle": ["雷霆蜥蜴蛋", 200, 0, 4, ""], "tin2": ["智力之书+2", 300, 1, 7, "AItm"], "tint": ["智力之书", 150, 1, 7, "AIim"], "tkno": ["威能之书", 1250, 1, 7, "AIlm"], "tlum": ["迷你伐木场", 150, 1, 3, "AIbr"], "tmmt": ["巨力图腾", 50, 0, 0, "AIs1"], "tmsc": ["献祭之书", 1250, 0, 1, "AIdp,AImz"], "totw": ["野性咒符", 550, 3, 3, "AIff"], "tpow": ["知识之书", 300, 1, 7, "AIxm"], "tret": ["重修之书", 200, 1, 3, "Aret"], "tsct": ["象牙塔", 40, 1, 3, "AIbt"], "tst2": ["力量之书+2", 300, 1, 7, "AInm"], "tstr": ["力量之书", 150, 1, 7, "AIsm"], "uflg": ["亡灵旗帜", 1000, 0, 0, "AIfe"], "vamp": ["吸血药水", 75, 1, 3, "AIpv"], "vddl": ["巫毒娃娃", 50, 0, 0, "AIi1"], "vpur": ["净化藤蔓", 200, 0, 0, ""], "war2": ["战歌军鼓", 500, 0, 0, "AIwd"], "ward": ["战歌军鼓", 500, 0, 0, "AIcd"], "wcyc": ["飓风魔杖", 450, 2, 3, "AIcy"], "whwd": ["治疗结界", 450, 3, 3, "AIhw"], "wild": ["野性护符", 700, 1, 3, "AIuw"], "will": ["幻象魔杖", 150, 2, 3, "AIil"], "wlsd": ["闪电之盾魔杖", 150, 2, 3, "AIls"], "wneg": ["虚无魔杖", 200, 3, 3, "AIdi"], "wneu": ["中和魔杖", 150, 4, 3, "AIdc"], "wolg": ["怀特的另一条腿", 200, 0, 0, ""], "woms": ["法力窃取魔杖", 400, 2, 3, "Aste"], "wshs": ["影眼魔杖", 150, 2, 3, "Ashs"], "wswd": ["警戒结界", 150, 2, 3, "AIsw"], "wtlg": ["怀特的腿", 200, 0, 0, ""]}

const WC3_BASE_ITEM_ABIL_BONUSES: Readonly<Record<string, readonly [string, number, number, number]>> = {"AOcr": ["AOcr", 15, 2, 0], "ACct": ["AOcr", 20, 2, 0], "AIa1": ["AIab", 1, 0, 0], "AIa2": ["AIab", 2, 0, 0], "AIa3": ["AIab", 3, 0, 0], "AIa4": ["AIab", 4, 0, 0], "AIa5": ["AIab", 5, 0, 0], "AIa6": ["AIab", 6, 0, 0], "AIx5": ["AIab", 5, 5, 5], "AIx1": ["AIab", 1, 1, 1], "AIx2": ["AIab", 2, 2, 2], "AIs1": ["AIab", 0, 0, 1], "AIs2": ["AIab", 0, 0, 2], "AIs3": ["AIab", 0, 0, 3], "AIs4": ["AIab", 0, 0, 4], "AIs5": ["AIab", 0, 0, 5], "AIs6": ["AIab", 0, 0, 6], "AIi1": ["AIab", 0, 1, 0], "AIi3": ["AIab", 0, 3, 0], "AIi4": ["AIab", 0, 4, 0], "AIi5": ["AIab", 0, 5, 0], "AIi6": ["AIab", 0, 6, 0], "AIat": ["AIat", 3, 0, 0], "AIt6": ["AIat", 6, 0, 0], "AIt9": ["AIat", 8, 0, 0], "AItc": ["AIat", 12, 0, 0], "AItf": ["AIat", 15, 0, 0], "AItg": ["AIat", 1, 0, 0], "AIth": ["AIat", 2, 0, 0], "AIti": ["AIat", 4, 0, 0], "AItj": ["AIat", 5, 0, 0], "AItk": ["AIat", 7, 0, 0], "AItl": ["AIat", 8, 0, 0], "AItn": ["AIat", 10, 0, 0], "AId1": ["AIde", 1, 0, 0], "AId2": ["AIde", 2, 0, 0], "AId3": ["AIde", 3, 0, 0], "AId4": ["AIde", 4, 0, 0], "AId5": ["AIde", 5, 0, 0], "AIlf": ["AIml", 150, 0, 0], "AIl1": ["AIml", 200, 0, 0], "AIl2": ["AIml", 300, 0, 0], "Arel": ["Arel", 2, 0, 0], "Arll": ["Arel", 1, 0, 0], "AImb": ["AImm", 100, 0, 0], "AIbm": ["AImm", 250, 0, 0], "AId0": ["AIde", 10, 0, 0], "AImz": ["AImm", 100, 0, 0], "AImv": ["AImm", 75, 0, 0], "AId8": ["AIde", 8, 0, 0], "AId7": ["AIde", 7, 0, 0], "AIlz": ["AIml", 50, 0, 0], "AIaz": ["AIab", 10, 0, 0], "AItx": ["AIat", 20, 0, 0], "AI2m": ["AImm", 200, 0, 0], "AIcs": ["AOcr", 20, 2, 0], "AIx3": ["AIab", 3, 3, 3], "AIx4": ["AIab", 4, 4, 4]}

export function listBaseWc3ItemCodes(): readonly string[] {
  return Object.keys(WC3_BASE_ITEMS_FALLBACK)
}

export function getBaseWc3ItemMeta(rawcode: string): Wc3BaseItemMeta | undefined {
  const row = Object.hasOwn(WC3_BASE_ITEMS_FALLBACK, rawcode) ? WC3_BASE_ITEMS_FALLBACK[rawcode] : undefined
  if (!row) return undefined
  const [name, goldCost, charges, flags, abilCsv] = row
  return {
    name,
    goldCost,
    charges,
    usable: (flags & 1) !== 0,
    perishable: (flags & 2) !== 0,
    powerup: (flags & 4) !== 0,
    abilities: abilCsv ? abilCsv.split(',') : [],
  }
}

export function getBaseWc3ItemAbilityBonus(rawcode: string): {code: string, a: number, b: number, c: number} | undefined {
  const row = Object.hasOwn(WC3_BASE_ITEM_ABIL_BONUSES, rawcode) ? WC3_BASE_ITEM_ABIL_BONUSES[rawcode] : undefined
  if (!row) return undefined
  return {code: row[0], a: row[1], b: row[2], c: row[3]}
}
