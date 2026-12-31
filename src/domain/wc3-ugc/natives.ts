// PLACEHOLDER_WC3. Clean-room bindings for standard JASS common.j & Blizzard.j APIs.
import {DET_PI, detAtan2, detCos, detHypot, detSin} from '../../units/det-math.ts'
import {WC3_ABILITIES, WC3_ITEMS, WC3_UNIT_SPECS, isWc3Kind} from '../../units/wc3-catalog.ts'
import {D, HZ} from '../shared.ts'
import { spellDamage } from '../crosscraft/battle.ts'
import {JASS_EVENT, WC3_PLAYER_NEUTRAL_AGGRESSIVE, WC3_PLAYER_NEUTRAL_PASSIVE} from './constants.ts'
import {
  fourccToInt,
  intToFourcc,
  isJassCodeRef,
  isJassHandle,
  makeJassHandle,
  type JassHandle,
  type JassValue,
} from './jass-ast.ts'
import type {JassVm} from './jass-vm.ts'
import {parseJassSource} from './jass-parser.ts'
import {DEFAULT_SPELL_BUFF_CODES, type Wc3UgcRuntimeState} from './state.ts'

const WORLD_SCALE = 3 / 8

function num(v: JassValue, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function int(v: JassValue, fallback = 0): number {
  return Math.trunc(num(v, fallback))
}

function str(v: JassValue): string {
  return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v))
}

function bool(v: JassValue): boolean {
  return Boolean(v)
}

function hid(v: JassValue, kind?: string): number {
  return isJassHandle(v, kind) ? v.id : -1
}

function codeFn(v: JassValue): string {
  return isJassCodeRef(v) ? v.fnName : ''
}

const IDENTITY_CONVERTERS = [
  'ConvertRace', 'ConvertAllianceType', 'ConvertRacePref', 'ConvertIGameState', 'ConvertFGameState',
  'ConvertPlayerState', 'ConvertPlayerScore', 'ConvertPlayerGameResult', 'ConvertUnitState',
  'ConvertAIDifficulty', 'ConvertGameEvent', 'ConvertPlayerEvent', 'ConvertPlayerUnitEvent',
  'ConvertWidgetEvent', 'ConvertDialogEvent', 'ConvertUnitEvent', 'ConvertLimitOp', 'ConvertUnitType',
  'ConvertGameSpeed', 'ConvertPlacement', 'ConvertStartLocPrio', 'ConvertGameDifficulty',
  'ConvertGameType', 'ConvertMapFlag', 'ConvertMapVisibility', 'ConvertMapSetting', 'ConvertMapDensity',
  'ConvertMapControl', 'ConvertPlayerColor', 'ConvertPlayerSlotState', 'ConvertVolumeGroup',
  'ConvertCameraField', 'ConvertBlendMode', 'ConvertRarityControl', 'ConvertTexMapFlags',
  'ConvertFogState', 'ConvertEffectType', 'ConvertVersion', 'ConvertItemType', 'ConvertAttackType',
  'ConvertDamageType', 'ConvertWeaponType', 'ConvertSoundType', 'ConvertPathingType',
] as const

export function installWc3Natives(vm: JassVm, st: Wc3UgcRuntimeState): void {
  const reg = (name: string, fn: (args: readonly JassValue[]) => JassValue) => {
    vm.registerNative(name, args => fn(args))
  }

  for (const conv of IDENTITY_CONVERTERS) {
    reg(conv, a => int(a[0]))
  }

  // 1. Math, String, Type Conversions & Deterministic Random
  reg('I2R', a => num(a[0]))
  reg('R2I', a => int(a[0]))
  reg('I2S', a => String(int(a[0])))
  reg('R2S', a => num(a[0]).toFixed(3))
  reg('R2SW', a => num(a[0]).toFixed(Math.max(0, Math.min(8, int(a[2], 2)))))
  reg('S2I', a => parseInt(str(a[0]), 10) || 0)
  reg('S2R', a => parseFloat(str(a[0])) || 0)
  reg('SubString', a => {
    const s = str(a[0])
    const from = Math.max(0, int(a[1]))
    const to = Math.max(from, int(a[2]))
    return s.slice(from, to)
  })
  reg('SubStringBJ', a => {
    const s = str(a[0])
    const from = Math.max(0, int(a[1]) - 1)
    const to = Math.max(from, int(a[2]))
    return s.slice(from, to)
  })
  reg('StringLength', a => str(a[0]).length)
  reg('StringCase', a => bool(a[1]) ? str(a[0]).toUpperCase() : str(a[0]).toLowerCase())
  reg('Sin', a => detSin(num(a[0])))
  reg('Cos', a => detCos(num(a[0])))
  reg('Tan', a => {
    const c = detCos(num(a[0]))
    return Math.abs(c) < 1e-6 ? 0 : detSin(num(a[0])) / c
  })
  reg('Atan2', a => detAtan2(num(a[0]), num(a[1])))
  reg('SquareRoot', a => Math.sqrt(Math.max(0, num(a[0]))))
  reg('Pow', a => {
    const base = num(a[0]), exp = int(a[1])
    if (exp === 0) return 1
    let acc = 1
    const count = Math.min(32, Math.abs(exp))
    for (let i = 0; i < count; i++) acc *= base
    return exp < 0 ? (acc === 0 ? 0 : 1 / acc) : acc
  })
  reg('MathRound', a => Math.round(num(a[0])))
  reg('Deg2Rad', a => (num(a[0]) * DET_PI) / 180)
  reg('Rad2Deg', a => (num(a[0]) * 180) / DET_PI)
  reg('StringHash', a => {
    const s = str(a[0]).toUpperCase().replace(/\//g, '\\')
    if (!s) return 0
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 0x01000193)
    }
    return (h | 0) || 1
  })
  reg('SinBJ', a => detSin((num(a[0]) * DET_PI) / 180))
  reg('CosBJ', a => detCos((num(a[0]) * DET_PI) / 180))
  reg('Atan2BJ', a => (detAtan2(num(a[0]), num(a[1])) * 180) / DET_PI)
  reg('IAbsBJ', a => Math.abs(int(a[0])))
  reg('RAbsBJ', a => Math.abs(num(a[0])))
  reg('IMaxBJ', a => Math.max(int(a[0]), int(a[1])))
  reg('IMinBJ', a => Math.min(int(a[0]), int(a[1])))
  reg('RMaxBJ', a => Math.max(num(a[0]), num(a[1])))
  reg('RMinBJ', a => Math.min(num(a[0]), num(a[1])))
  reg('ModuloInteger', a => {
    const dividend = int(a[0]), divisor = int(a[1])
    if (divisor === 0) return 0
    const m = dividend % divisor
    return m < 0 ? m + Math.abs(divisor) : m
  })
  reg('ModuloReal', a => {
    const dividend = num(a[0]), divisor = num(a[1])
    if (divisor === 0) return 0
    const m = dividend % divisor
    return m < 0 ? m + Math.abs(divisor) : m
  })
  reg('GetBooleanAnd', a => bool(a[0]) && bool(a[1]))
  reg('GetBooleanOr', a => bool(a[0]) || bool(a[1]))
  reg('GetRandomInt', a => st.randInt(int(a[0]), int(a[1])))
  reg('GetRandomReal', a => st.randReal(num(a[0]), num(a[1])))
  reg('SetRandomSeed', a => { st.setSeed(int(a[0])); return null })
  reg('RandomDistReset', () => { st.randomDist.length = 0; return null })
  reg('RandomDistAddItem', a => { st.randomDist.push({id: int(a[0]), weight: Math.max(0, int(a[1]))}); return null })
  reg('RandomDistChoose', () => {
    const total = st.randomDist.reduce((s, e) => s + e.weight, 0)
    if (total <= 0) return st.randomDist[0]?.id ?? 0
    let pick = st.randInt(1, total)
    for (const entry of st.randomDist) {
      pick -= entry.weight
      if (pick <= 0) return entry.id
    }
    return st.randomDist[st.randomDist.length - 1]?.id ?? 0
  })
  reg('DoNothing', () => null)

  // 2. Players, Alliances & Resources
  reg('Player', a => {
    const raw = int(a[0])
    const norm = raw >= 24 && raw <= 27 ? raw - 12 : Math.max(0, Math.min(15, raw))
    return makeJassHandle('player', norm)
  })
  reg('GetLocalPlayer', () => makeJassHandle('player', st.humanWcPlayer))
  reg('GetPlayerId', a => Math.max(0, hid(a[0], 'player')))
  reg('GetConvertedPlayerId', a => Math.max(0, hid(a[0], 'player')) + 1)
  reg('ConvertedPlayer', a => makeJassHandle('player', Math.max(0, Math.min(15, int(a[0]) - 1))))
  reg('GetPlayerNeutralPassive', () => WC3_PLAYER_NEUTRAL_PASSIVE)
  reg('GetPlayerNeutralAggressive', () => WC3_PLAYER_NEUTRAL_AGGRESSIVE)
  reg('GetPlayerName', a => st.playerNames.get(hid(a[0], 'player')) ?? '玩家')
  reg('SetPlayerName', a => { st.playerNames.set(hid(a[0], 'player'), str(a[1])); return null })
  reg('GetPlayerController', a => st.playerControllers.get(hid(a[0], 'player')) ?? 1)
  reg('SetPlayerController', a => { st.playerControllers.set(hid(a[0], 'player'), int(a[1])); return null })
  reg('GetPlayerSlotState', a => st.playerSlotStates.get(hid(a[0], 'player')) ?? 0)
  reg('GetPlayerColor', a => Math.max(0, hid(a[0], 'player')))
  reg('SetPlayerColor', () => null)
  reg('SetPlayerTeam', a => { st.playerForces.set(hid(a[0], 'player'), int(a[1])); return null })
  reg('GetPlayerTeam', a => st.playerForces.get(hid(a[0], 'player')) ?? 0)
  reg('SetPlayerStartLocation', () => null)
  reg('ForcePlayerStartLocation', () => null)
  reg('SetPlayerRacePreference', () => null)
  reg('SetPlayerRaceSelectable', () => null)
  reg('DefineStartLocation', a => {
    st.playerStarts.set(int(a[0]), {wx: num(a[1]), wy: num(a[2])})
    return null
  })
  reg('GetPlayerState', a => st.readPlayerStateValue(hid(a[0], 'player'), int(a[1])))
  const setPlayerState = (p: number, stateId: number, val: number) => {
    const team = st.wc3ToTeam(p)
    if (stateId === 1) st.world.money[team] = Math.max(0, Math.trunc(val))
    else if (stateId === 2) st.world.gas[team] = Math.max(0, Math.trunc(val))
    else if (stateId === 4) st.playerFoodCaps.set(p, Math.max(0, Math.trunc(val)))
  }
  reg('SetPlayerState', a => { setPlayerState(hid(a[0], 'player'), int(a[1]), int(a[2])); return null })
  reg('SetPlayerStateBJ', a => { setPlayerState(hid(a[0], 'player'), int(a[1]), int(a[2])); return null })
  reg('AdjustPlayerStateBJ', a => {
    const delta = int(a[0]), p = hid(a[1], 'player'), stateId = int(a[2])
    const team = st.wc3ToTeam(p)
    if (stateId === 1) st.world.money[team] = Math.max(0, (st.world.money[team] ?? 0) + delta)
    else if (stateId === 2) st.world.gas[team] = Math.max(0, (st.world.gas[team] ?? 0) + delta)
    return null
  })
  reg('SetPlayerAlliance', a => {
    const p1 = hid(a[0], 'player'), p2 = hid(a[1], 'player')
    const kind = int(a[2]), flag = bool(a[3])
    if (p1 >= 0 && p2 >= 0 && p1 !== p2 && (kind === 0 || kind === 5)) {
      const t1 = st.wc3ToTeam(p1), t2 = st.wc3ToTeam(p2)
      if (kind === 0) st.world.setDiplomacy(t1, t2, flag ? 'ally' : 'enemy', flag)
    }
    return null
  })
  reg('SetPlayerAllianceStateAllyBJ', a => {
    const p1 = hid(a[0], 'player'), p2 = hid(a[1], 'player'), flag = bool(a[2])
    if (p1 >= 0 && p2 >= 0 && p1 !== p2) {
      st.world.setDiplomacy(st.wc3ToTeam(p1), st.wc3ToTeam(p2), flag ? 'ally' : 'enemy', flag)
    }
    return null
  })
  reg('SetPlayerAllianceStateBJ', a => {
    const p1 = hid(a[0], 'player'), p2 = hid(a[1], 'player'), state = int(a[2])
    if (p1 >= 0 && p2 >= 0 && p1 !== p2) {
      const ally = state !== 0 // bj_ALLIANCE_UNALLIED === 0
      st.world.setDiplomacy(st.wc3ToTeam(p1), st.wc3ToTeam(p2), ally ? 'ally' : 'enemy', ally)
    }
    return null
  })
  reg('SetPlayerAllianceStateVisionBJ', a => {
    const p1 = hid(a[0], 'player'), p2 = hid(a[1], 'player'), flag = bool(a[2])
    if (p1 >= 0 && p2 >= 0 && p1 !== p2) {
      const t1 = st.wc3ToTeam(p1), t2 = st.wc3ToTeam(p2)
      st.world.setDiplomacy(t1, t2, st.world.isAlly(t1, t2) ? 'ally' : 'enemy', flag)
    }
    return null
  })
  reg('ShareEverythingWithTeam', () => null)
  reg('GetPlayerAlliance', a => {
    const p1 = hid(a[0], 'player'), p2 = hid(a[1], 'player')
    return st.world.isAlly(st.wc3ToTeam(p1), st.wc3ToTeam(p2))
  })
  reg('IsPlayerAlly', a => st.world.isAlly(st.wc3ToTeam(hid(a[0], 'player')), st.wc3ToTeam(hid(a[1], 'player'))))
  reg('IsPlayerEnemy', a => st.world.isEnemy(st.wc3ToTeam(hid(a[0], 'player')), st.wc3ToTeam(hid(a[1], 'player'))))
  reg('SetPlayerHandicapXPBJ', a => { st.playerHandicapXp.set(hid(a[0], 'player'), num(a[1], 100)); return null })
  reg('SetPlayerHandicapBJ', a => { st.setPlayerHandicap(hid(a[0], 'player'), num(a[1], 100) / 100); return null })
  reg('SetPlayerHandicap', a => { st.setPlayerHandicap(hid(a[0], 'player'), num(a[1], 1)); return null })
  reg('GetPlayerHandicap', a => st.playerHandicapHp.get(hid(a[0], 'player')) ?? 1)
  reg('GetPlayerHandicapBJ', a => (st.playerHandicapHp.get(hid(a[0], 'player')) ?? 1) * 100)
  reg('SetPlayerHandicapXP', a => { st.playerHandicapXp.set(hid(a[0], 'player'), num(a[1], 1) * 100); return null })
  reg('GetPlayerHandicapXP', a => (st.playerHandicapXp.get(hid(a[0], 'player')) ?? 100) / 100)
  reg('GetPlayerHandicapXPBJ', a => st.playerHandicapXp.get(hid(a[0], 'player')) ?? 100)
  reg('SetPlayerAbilityAvailable', a => {
    st.setPlayerAbilityAvailable(hid(a[0], 'player'), st.decodeRawcode(a[1]), bool(a[2]))
    return null
  })
  reg('SetPlayerAbilityAvailableBJ', a => {
    st.setPlayerAbilityAvailable(hid(a[2], 'player'), st.decodeRawcode(a[1]), bool(a[0]))
    return null
  })
  reg('SetPlayerFlagBJ', () => null)
  reg('SetPlayerTechMaxAllowed', a => {
    const p = hid(a[0], 'player'), code = st.decodeRawcode(a[1]), max = int(a[2])
    if (p >= 0) st.setPlayerTechMax(p, code, max)
    return null
  })
  reg('SetPlayerTechMaxAllowedSwap', a => {
    const code = st.decodeRawcode(a[0]), max = int(a[1]), p = hid(a[2], 'player')
    if (p >= 0) st.setPlayerTechMax(p, code, max)
    return null
  })
  reg('GetPlayerTechMaxAllowed', a => st.getPlayerTechMax(hid(a[0], 'player'), st.decodeRawcode(a[1])))
  reg('GetPlayerTechMaxAllowedSwap', a => st.getPlayerTechMax(hid(a[1], 'player'), st.decodeRawcode(a[0])))
  reg('SetPlayerTechResearched', a => {
    st.setPlayerTechResearched(hid(a[0], 'player'), st.decodeRawcode(a[1]), int(a[2]))
    return null
  })
  reg('SetPlayerTechResearchedSwap', a => {
    st.setPlayerTechResearched(hid(a[2], 'player'), st.decodeRawcode(a[0]), int(a[1]))
    return null
  })
  reg('AddPlayerTechResearched', a => {
    st.addPlayerTechResearched(hid(a[0], 'player'), st.decodeRawcode(a[1]), int(a[2]))
    return null
  })
  reg('GetPlayerTechResearched', a => st.isPlayerTechResearched(hid(a[0], 'player'), st.decodeRawcode(a[1])))
  reg('GetPlayerTechResearchedSwap', a => st.isPlayerTechResearched(hid(a[1], 'player'), st.decodeRawcode(a[0])))
  reg('GetPlayerTechCount', a => st.getPlayerTechCount(hid(a[0], 'player'), st.decodeRawcode(a[1])))
  reg('GetPlayerTechCountSimple', a => st.getPlayerTechCount(hid(a[1], 'player'), st.decodeRawcode(a[0])))
  reg('GetPlayerScore', a => {
    const p = hid(a[0], 'player'), scoreType = int(a[1])
    const team = st.wc3ToTeam(p)
    if (scoreType === 10) return Math.floor(st.world.money[team] ?? 0)
    if (scoreType === 16) return Math.floor(st.world.gas[team] ?? 0)
    return st.world.kills[team] ?? 0
  })
  reg('GetAIDifficulty', () => 1)
  reg('GetGameSpeed', () => 3)
  reg('VersionGet', () => 1)

  // 3. Locations, Rects & Regions (all coordinates stored in WC3 native units for script fidelity!)
  const makeLoc = (wx: number, wy: number): JassHandle => {
    const id = st.allocId()
    st.locations.set(id, {x: wx, y: wy})
    return makeJassHandle('location', id)
  }
  reg('Location', a => makeLoc(num(a[0]), num(a[1])))
  reg('RemoveLocation', a => { st.locations.delete(hid(a[0], 'location')); return null })
  reg('GetLocationX', a => st.locations.get(hid(a[0], 'location'))?.x ?? 0)
  reg('GetLocationY', a => st.locations.get(hid(a[0], 'location'))?.y ?? 0)
  reg('GetLocationZ', () => 0)
  reg('MoveLocation', a => {
    const loc = st.locations.get(hid(a[0], 'location'))
    if (loc) { loc.x = num(a[1]); loc.y = num(a[2]) }
    return null
  })
  reg('DistanceBetweenPoints', a => {
    const l1 = st.locations.get(hid(a[0], 'location')), l2 = st.locations.get(hid(a[1], 'location'))
    if (!l1 || !l2) return 0
    return detHypot(l2.x - l1.x, l2.y - l1.y)
  })
  reg('AngleBetweenPoints', a => {
    const l1 = st.locations.get(hid(a[0], 'location')), l2 = st.locations.get(hid(a[1], 'location'))
    if (!l1 || !l2) return 0
    return (detAtan2(l2.y - l1.y, l2.x - l1.x) * 180) / DET_PI
  })
  reg('PolarProjectionBJ', a => {
    const l = st.locations.get(hid(a[0], 'location')) ?? {x: 0, y: 0}
    const dist = num(a[1]), rad = (num(a[2]) * DET_PI) / 180
    return makeLoc(l.x + dist * detCos(rad), l.y + dist * detSin(rad))
  })
  const makeRect = (minX: number, minY: number, maxX: number, maxY: number): JassHandle => {
    const id = st.allocId()
    st.rects.set(id, {
      id,
      minX: Math.min(minX, maxX),
      minY: Math.min(minY, maxY),
      maxX: Math.max(minX, maxX),
      maxY: Math.max(minY, maxY),
    })
    return makeJassHandle('rect', id)
  }
  reg('Rect', a => makeRect(num(a[0]), num(a[1]), num(a[2]), num(a[3])))
  reg('RectFromCenterSizeBJ', a => {
    const loc = st.locations.get(hid(a[0], 'location')) ?? {x: 0, y: 0}
    const hw = num(a[1]) * 0.5, hh = num(a[2]) * 0.5
    return makeRect(loc.x - hw, loc.y - hh, loc.x + hw, loc.y + hh)
  })
  reg('GetRectCenterX', a => { const r = st.rects.get(hid(a[0], 'rect')); return r ? (r.minX + r.maxX) * 0.5 : 0 })
  reg('GetRectCenterY', a => { const r = st.rects.get(hid(a[0], 'rect')); return r ? (r.minY + r.maxY) * 0.5 : 0 })
  reg('GetRectMinX', a => st.rects.get(hid(a[0], 'rect'))?.minX ?? 0)
  reg('GetRectMinY', a => st.rects.get(hid(a[0], 'rect'))?.minY ?? 0)
  reg('GetRectMaxX', a => st.rects.get(hid(a[0], 'rect'))?.maxX ?? 0)
  reg('GetRectMaxY', a => st.rects.get(hid(a[0], 'rect'))?.maxY ?? 0)
  reg('GetRectCenter', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    return r ? makeLoc((r.minX + r.maxX) * 0.5, (r.minY + r.maxY) * 0.5) : makeLoc(0, 0)
  })
  reg('GetRandomLocInRect', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    if (!r) return makeLoc(0, 0)
    return makeLoc(st.randReal(r.minX, r.maxX), st.randReal(r.minY, r.maxY))
  })
  reg('GetWorldBounds', () => {
    const b = st.wcBounds()
    return makeRect(b.minX, b.minY, b.maxX, b.maxY)
  })
  reg('GetEntireMapRect', () => {
    const b = st.wcBounds()
    return makeRect(b.minX, b.minY, b.maxX, b.maxY)
  })
  reg('GetPlayableMapRect', () => {
    const existing = vm.getGlobal('bj_mapInitialPlayableArea')
    if (isJassHandle(existing, 'rect')) return existing
    const b = st.wcBounds()
    const h = makeRect(b.minX + 256, b.minY + 256, b.maxX - 256, b.maxY - 256)
    vm.setGlobal('bj_mapInitialPlayableArea', h, 'rect')
    return h
  })
  reg('RectContainsCoords', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    const x = num(a[1]), y = num(a[2])
    return Boolean(r && x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY)
  })
  reg('RectContainsLoc', a => {
    const r = st.rects.get(hid(a[0], 'rect')), l = st.locations.get(hid(a[1], 'location'))
    return Boolean(r && l && l.x >= r.minX && l.x <= r.maxX && l.y >= r.minY && l.y <= r.maxY)
  })
  reg('RectContainsUnit', a => {
    const r = st.rects.get(hid(a[0], 'rect')), u = st.world.findAny(hid(a[1], 'unit'))
    return Boolean(r && u && st.rectContainsWorld(r, u.x, u.y))
  })
  reg('CreateRegion', () => {
    const id = st.allocId()
    st.regions.set(id, {id, rects: [], insideActors: new Set()})
    return makeJassHandle('region', id)
  })
  reg('RegionAddRect', a => {
    const regObj = st.regions.get(hid(a[0], 'region'))
    const rect = st.rects.get(hid(a[1], 'rect'))
    if (regObj && rect) regObj.rects.push(rect)
    return null
  })
  reg('IsTerrainPathable', a => st.isTerrainPathableAt(num(a[0]), num(a[1]), int(a[2])))
  reg('IsTerrainPathableBJ', a => {
    const loc = st.locations.get(hid(a[0], 'location'))
    if (!loc) return false
    return st.isTerrainPathableAt(loc.x, loc.y, int(a[1]))
  })
  reg('SetTerrainPathable', a => {
    st.setTerrainPathableAt(num(a[0]), num(a[1]), int(a[2]), bool(a[3]))
    return null
  })
  reg('SetTerrainPathableBJ', a => {
    const loc = st.locations.get(hid(a[0], 'location'))
    if (loc) st.setTerrainPathableAt(loc.x, loc.y, int(a[1]), bool(a[2]))
    return null
  })

  // 4. Units, Heroes, Abilities, Items, Orders & Damage
  const actorOf = (v: JassValue) => st.findActor(hid(v, 'unit'))
  const unitHandle = (actor?: {id: number} | null): JassHandle | null =>
    actor ? makeJassHandle('unit', actor.id) : null

  reg('CreateUnit', a => {
    st.scriptSpellEffects++
    const p = hid(a[0], 'player')
    const code = st.decodeRawcode(a[1])
    const actor = st.spawnUnit(p >= 0 ? p : 0, code, num(a[2]), num(a[3]), num(a[4], 270))
    const h = makeJassHandle('unit', actor.id)
    vm.setGlobal('bj_lastCreatedUnit', h, 'unit')
    return h
  })
  reg('CreateUnitAtLoc', a => {
    const p = hid(a[0], 'player')
    const code = st.decodeRawcode(a[1])
    const loc = st.locations.get(hid(a[2], 'location')) ?? {x: 0, y: 0}
    const actor = st.spawnUnit(p >= 0 ? p : 0, code, loc.x, loc.y, num(a[3], 270))
    const h = makeJassHandle('unit', actor.id)
    vm.setGlobal('bj_lastCreatedUnit', h, 'unit')
    return h
  })
  reg('CreateNUnitsAtLoc', a => {
    st.scriptSpellEffects++
    const count = Math.max(0, Math.min(32, int(a[0])))
    const code = st.decodeRawcode(a[1])
    const p = hid(a[2], 'player')
    const loc = st.locations.get(hid(a[3], 'location')) ?? {x: 0, y: 0}
    const facing = num(a[4], 270)
    const grpId = st.allocId()
    const members = new Set<number>()
    const liveNonTrees = st.actorRegistry.size - st.removedActorIds.size
    for (let i = 0; i < count; i++) {
      if (!vm.consumeOps(250) || liveNonTrees + i >= 2400) break
      const actor = st.spawnUnit(p >= 0 ? p : 0, code, loc.x + (i % 4) * 36, loc.y + Math.floor(i / 4) * 36, facing)
      members.add(actor.id)
      vm.setGlobal('bj_lastCreatedUnit', makeJassHandle('unit', actor.id), 'unit')
    }
    st.groups.set(grpId, members)
    const gh = makeJassHandle('group', grpId)
    vm.setGlobal('bj_lastCreatedGroup', gh, 'group')
    return gh
  })
  reg('CreateNUnitsAtLocFacingLocBJ', a => {
    const look = st.locations.get(hid(a[4], 'location')), loc = st.locations.get(hid(a[3], 'location'))
    const ang = loc && look ? (detAtan2(look.y - loc.y, look.x - loc.x) * 180) / DET_PI : 270
    return vm.natives.get('CreateNUnitsAtLoc')!([a[0], a[1], a[2], a[3], ang], vm)
  })
  reg('GetLastCreatedUnit', () => vm.getGlobal('bj_lastCreatedUnit'))
  reg('KillUnit', a => {
    st.scriptSpellEffects++
    const u = actorOf(a[0])
    if (u && u.hp > 0) {
      u.hp = 0
      st.world.emit('blast', u)
      st.notifyUnitKilled(u)
    }
    return null
  })
  reg('RemoveUnit', a => {
    const u = actorOf(a[0])
    if (u) {
      u.hp = 0
      u.hidden = true
      u.fatalDeathType = 'remove'
      st.removedActorIds.add(u.id)
    }
    return null
  })
  reg('ShowUnit', a => { const u = actorOf(a[0]); if (u) u.hidden = !bool(a[1]); return null })
  reg('ShowUnitHide', a => { const u = actorOf(a[0]); if (u) u.hidden = true; return null })
  reg('ShowUnitShow', a => { const u = actorOf(a[0]); if (u) u.hidden = false; return null })
  reg('IsUnitHidden', a => Boolean(actorOf(a[0])?.hidden))
  reg('PauseUnit', a => { const u = actorOf(a[0]); if (u) u.paused = bool(a[1]); return null })
  reg('PauseAllUnitsBJ', a => {
    const pause = bool(a[0])
    for (const u of st.world.actors) if (!u.resource) u.paused = pause
    return null
  })
  reg('SetUnitInvulnerable', a => { const u = actorOf(a[0]); if (u) u.invulnerable = bool(a[1]); return null })
  reg('SetUnitOwner', a => {
    st.scriptSpellEffects++
    const u = actorOf(a[0]), newP = hid(a[1], 'player')
    if (u && newP >= 0) {
      const prevOwner = st.teamToWc3(u.team)
      u.team = st.wc3ToTeam(newP)
      st.world.invalidateIndex()
      st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_CHANGE_OWNER, JASS_EVENT.UNIT_CHANGE_OWNER, {
        changingUnitId: u.id,
        prevOwnerPlayerId: prevOwner,
      })
    }
    return null
  })
  reg('GetOwningPlayer', a => {
    const u = actorOf(a[0])
    return makeJassHandle('player', u ? st.teamToWc3(u.team) : WC3_PLAYER_NEUTRAL_PASSIVE)
  })
  reg('GetUnitTypeId', a => { const u = actorOf(a[0]); return u ? st.rawcodeIntOf(u) : 0 })
  reg('GetUnitName', a => { const u = actorOf(a[0]); return u ? (u.customName ?? D[u.kind].name) : '' })
  reg('GetHeroProperName', a => {
    const u = actorOf(a[0])
    if (!u) return ''
    const sp = u.ugcRawcode ? st.payload.units[u.ugcRawcode] : undefined
    return sp?.properName ?? u.customName ?? D[u.kind].name
  })
  reg('GetObjectName', a => {
    const code = st.decodeRawcode(a[0])
    return st.payload.units[code]?.name ?? st.payload.items[code]?.name ?? st.payload.abilities[code]?.name ?? code
  })
  reg('GetAbilityName', a => {
    const code = st.decodeRawcode(a[0])
    return st.payload.abilities[code]?.name ?? WC3_ABILITIES[code]?.nameZh ?? code
  })
  reg('GetUnitX', a => { const u = actorOf(a[0]); return u ? st.toWc3X(u.x) : 0 })
  reg('GetUnitY', a => { const u = actorOf(a[0]); return u ? st.toWc3Y(u.y) : 0 })
  reg('GetWidgetX', a => {
    if (isJassHandle(a[0], 'item')) { const it = st.items.get(a[0].id); return it ? st.toWc3X(it.x) : 0 }
    if (isJassHandle(a[0], 'destructable')) return st.destructables.get(a[0].id)?.wx ?? 0
    const u = actorOf(a[0])
    return u ? st.toWc3X(u.x) : 0
  })
  reg('GetWidgetY', a => {
    if (isJassHandle(a[0], 'item')) { const it = st.items.get(a[0].id); return it ? st.toWc3Y(it.y) : 0 }
    if (isJassHandle(a[0], 'destructable')) return st.destructables.get(a[0].id)?.wy ?? 0
    const u = actorOf(a[0])
    return u ? st.toWc3Y(u.y) : 0
  })
  reg('GetUnitLoc', a => {
    const u = actorOf(a[0])
    return u ? makeLoc(st.toWc3X(u.x), st.toWc3Y(u.y)) : makeLoc(0, 0)
  })
  reg('SetUnitPosition', a => {
    const u = actorOf(a[0])
    if (u) { u.x = st.toWorldX(num(a[1])); u.y = st.toWorldY(num(a[2])); u.finish(true) }
    return null
  })
  reg('SetUnitX', a => { const u = actorOf(a[0]); if (u) u.x = st.toWorldX(num(a[1])); return null })
  reg('SetUnitY', a => { const u = actorOf(a[0]); if (u) u.y = st.toWorldY(num(a[1])); return null })
  reg('SetUnitPositionLoc', a => {
    const u = actorOf(a[0]), l = st.locations.get(hid(a[1], 'location'))
    if (u && l) { u.x = st.toWorldX(l.x); u.y = st.toWorldY(l.y); u.finish(true) }
    return null
  })
  reg('SetUnitPositionLocFacingBJ', a => {
    const u = actorOf(a[0]), l = st.locations.get(hid(a[1], 'location'))
    if (u && l) {
      u.x = st.toWorldX(l.x); u.y = st.toWorldY(l.y)
      u.angle = u.hullAngle = st.toWorldAngle(num(a[2]))
      u.finish(true)
    }
    return null
  })
  reg('SetUnitPositionLocFacingLocBJ', a => {
    const u = actorOf(a[0]), l = st.locations.get(hid(a[1], 'location')), look = st.locations.get(hid(a[2], 'location'))
    if (u && l) {
      u.x = st.toWorldX(l.x); u.y = st.toWorldY(l.y)
      if (look) {
        const angDeg = (detAtan2(look.y - l.y, look.x - l.x) * 180) / DET_PI
        u.angle = u.hullAngle = st.toWorldAngle(angDeg)
      }
      u.finish(true)
    }
    return null
  })
  reg('SetUnitFacingToFaceUnitTimed', a => {
    const u = actorOf(a[0]), target = actorOf(a[1])
    if (u && target) {
      const angDeg = (detAtan2(st.toWc3Y(target.y) - st.toWc3Y(u.y), st.toWc3X(target.x) - st.toWc3X(u.x)) * 180) / DET_PI
      u.angle = u.hullAngle = st.toWorldAngle(angDeg)
    }
    return null
  })
  reg('GetUnitFacing', a => { const u = actorOf(a[0]); return u ? st.toWc3AngleDeg(u.angle) : 270 })
  reg('SetUnitFacing', a => { const u = actorOf(a[0]); if (u) u.angle = u.hullAngle = st.toWorldAngle(num(a[1])); return null })
  reg('GetUnitState', a => {
    const u = actorOf(a[0]), s = int(a[1])
    if (!u) return 0
    if (s === 0) return u.hp
    if (s === 1) return u.maxHp
    if (s === 2) return u.energy
    if (s === 3) return u.maxEnergy
    return 0
  })
  reg('GetUnitStateSwap', a => vm.natives.get('GetUnitState')!([a[1], a[0]], vm))
  reg('GetWidgetLife', a => {
    if (isJassHandle(a[0], 'item')) return st.items.get(a[0].id)?.life ?? 0
    if (isJassHandle(a[0], 'destructable')) return st.destructables.get(a[0].id)?.life ?? 0
    return actorOf(a[0])?.hp ?? 0
  })
  reg('SetUnitState', a => {
    const u = actorOf(a[0]), s = int(a[1]), val = Math.max(0, num(a[2]))
    if (!u) return null
    if (s === 0) u.hp = Math.min(u.maxHp, val)
    else if (s === 1) { u.maxHp = Math.max(1, Math.round(val)); u.hp = Math.min(u.hp, u.maxHp) }
    else if (s === 2) u.energy = Math.min(u.maxEnergy, val)
    else if (s === 3) { u.maxEnergy = Math.round(val); u.energy = Math.min(u.energy, u.maxEnergy) }
    return null
  })
  reg('SetUnitLifeBJ', a => { const u = actorOf(a[0]); if (u) u.hp = Math.max(0, Math.min(u.maxHp, num(a[1]))); return null })
  reg('SetUnitManaBJ', a => { const u = actorOf(a[0]); if (u) u.energy = Math.max(0, Math.min(u.maxEnergy, num(a[1]))); return null })
  reg('GetUnitLifePercent', a => { const u = actorOf(a[0]); return u && u.maxHp > 0 ? (u.hp / u.maxHp) * 100 : 0 })
  reg('GetUnitManaPercent', a => { const u = actorOf(a[0]); return u && u.maxEnergy > 0 ? (u.energy / u.maxEnergy) * 100 : 0 })
  reg('SetUnitLifePercentBJ', a => { const u = actorOf(a[0]); if (u) u.hp = Math.max(1, (u.maxHp * num(a[1])) / 100); return null })
  reg('SetUnitManaPercentBJ', a => { const u = actorOf(a[0]); if (u) u.energy = Math.max(0, (u.maxEnergy * num(a[1])) / 100); return null })
  reg('UnitAlive', a => { const u = actorOf(a[0]); return Boolean(u && u.hp > 0) })
  reg('IsUnitAliveBJ', a => { const u = actorOf(a[0]); return Boolean(u && u.hp > 0) })
  reg('IsUnitDeadBJ', a => { const u = actorOf(a[0]); return !u || u.hp <= 0 })
  reg('IsUnitAlly', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    return Boolean(u && p >= 0 && st.world.isAlly(u.team, st.wc3ToTeam(p)))
  })
  reg('IsUnitEnemy', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    return Boolean(u && p >= 0 && st.world.isEnemy(u.team, st.wc3ToTeam(p)))
  })
  reg('IsUnitType', a => {
    const u = actorOf(a[0]), t = int(a[1])
    if (!u) return t === 1
    if (st.unitExtras.get(u.id)?.addedUnitTypes.has(t)) return true
    if (t === 0) return u.hero
    if (t === 1) return u.hp <= 0
    if (t === 2) return Boolean(D[u.kind].building || (u.ugcRawcode && st.payload.units[u.ugcRawcode]?.isBuilding))
    if (t === 3) return u.flying
    if (t === 4) return !u.flying
    if (t === 10 || t === 14) return u.timedLifeMax > 0
    if (t === 26) return st.isMagicImmune(u)
    return false
  })
  reg('IsUnitIdType', a => {
    const code = st.decodeRawcode(a[0]), t = int(a[1])
    const sp = st.payload.units[code]
    const bKind = st.resolveBaseWc3Kind(code)
    if (t === 0) return sp?.isHero ?? WC3_UNIT_SPECS[bKind].hero
    if (t === 2) return sp?.isBuilding ?? WC3_UNIT_SPECS[bKind].building
    return false
  })
  reg('UnitAddType', a => {
    const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined
    if (ext) ext.addedUnitTypes.add(int(a[1]))
    return true
  })
  reg('GetUnitLevel', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.level ?? 1) : 0 })
  reg('GetHeroLevel', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.level ?? 1) : 0 })
  reg('SetHeroLevel', a => { const u = actorOf(a[0]); if (u) st.setHeroLevel(u, int(a[1])); return null })
  reg('SetHeroLevelBJ', a => { const u = actorOf(a[0]); if (u) st.setHeroLevel(u, int(a[1])); return null })
  reg('UnitStripHeroLevel', a => {
    const u = actorOf(a[0])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (u && ext && ext.level > 1) {
      st.setHeroLevel(u, Math.max(1, ext.level - int(a[1], 1)))
      return true
    }
    return false
  })
  reg('AddHeroXP', a => { st.scriptSpellEffects++; const u = actorOf(a[0]); if (u) st.grantHeroXp(u, int(a[1])); return null })
  reg('AddHeroXPSwapped', a => { const u = actorOf(a[1]); if (u) st.grantHeroXp(u, int(a[0])); return null })
  reg('GetHeroStr', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.str ?? 18) : 0 })
  reg('GetHeroAgi', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.agi ?? 18) : 0 })
  reg('GetHeroInt', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.int ?? 18) : 0 })
  reg('SetHeroStr', a => { const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined; if (u && ext) { ext.str = Math.max(1, int(a[1])); st.recomputeUnitCombatDeltas(u, ext) } return null })
  reg('SetHeroAgi', a => { const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined; if (u && ext) { ext.agi = Math.max(1, int(a[1])); st.recomputeUnitCombatDeltas(u, ext) } return null })
  reg('SetHeroInt', a => { const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined; if (u && ext) { ext.int = Math.max(1, int(a[1])); st.recomputeUnitCombatDeltas(u, ext) } return null })
  reg('GetHeroStatBJ', a => {
    const which = int(a[0]), u = actorOf(a[1]), ext = u ? st.unitExtras.get(u.id) : undefined
    if (!ext) return 0
    return which === 1 ? ext.agi : which === 2 ? ext.int : ext.str
  })
  reg('ModifyHeroStat', a => {
    st.scriptSpellEffects++
    const which = int(a[0]), u = actorOf(a[1]), method = int(a[2]), val = int(a[3])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!u || !ext) return null
    const cur = which === 1 ? ext.agi : which === 2 ? ext.int : ext.str
    const next = Math.max(1, method === 0 ? cur + val : method === 1 ? cur - val : val)
    if (which === 1) ext.agi = next
    else if (which === 2) ext.int = next
    else ext.str = next
    st.recomputeUnitCombatDeltas(u, ext)
    return null
  })
  reg('ReviveHeroLoc', a => {
    const u = actorOf(a[0]), loc = st.locations.get(hid(a[1], 'location'))
    if (!u || !loc || st.removedActorIds.has(u.id)) return false
    u.x = st.toWorldX(loc.x)
    u.y = st.toWorldY(loc.y)
    u.damage = 0
    u.hp = u.maxHp
    u.energy = u.maxEnergy
    u.hidden = false
    u.paused = false
    u.corpseUntil = undefined
    u.fatalDeathType = 'blast'
    st.deathFiredIds.delete(u.id)
    st.bountyAwardedIds.delete(u.id)
    if (!st.world.actors.includes(u)) {
      st.world.actors.push(u)
      st.world.heroes.actorAdded(u)
    }
    st.world.invalidateIndex()
    if (bool(a[2])) st.world.emit('ready', u)
    return true
  })
  reg('ReviveHero', a => {
    const locId = st.allocId()
    st.locations.set(locId, {x: num(a[1]), y: num(a[2])})
    const res = vm.natives.get('ReviveHeroLoc')!([a[0], makeJassHandle('location', locId), a[3]], vm)
    st.locations.delete(locId)
    return res
  })
  reg('IsUnitIllusion', a => Boolean(actorOf(a[0])?.scIllusion))
  reg('IsUnitIllusionBJ', a => Boolean(actorOf(a[0])?.scIllusion))
  reg('GetUnitPointValue', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.pointValue ?? 100) : 0 })
  reg('GetUnitPointValueByType', a => st.payload.units[st.decodeRawcode(a[0])]?.pointValue ?? 100)
  reg('GetUnitAcquireRange', a => actorOf(a[0])?.ugcAcquireRange ?? 600)
  reg('SetUnitAcquireRange', a => { const u = actorOf(a[0]); if (u) u.ugcAcquireRange = Math.max(0, num(a[1], 600)); return null })
  reg('GetUnitPropWindow', () => DET_PI / 3)
  reg('GetUnitPropWindowBJ', () => 60)
  reg('SetUnitPropWindow', () => null)
  reg('SetUnitPropWindowBJ', () => null)
  reg('GetUnitDefaultMoveSpeed', a => {
    const u = actorOf(a[0])
    if (!u) return 270
    const sp = u.ugcRawcode ? st.payload.units[u.ugcRawcode]?.speed : undefined
    if (sp && sp > 0) return sp
    return isWc3Kind(u.kind) ? Math.round(WC3_UNIT_SPECS[u.kind].speed / WORLD_SCALE) : 270
  })
  reg('GetUnitMoveSpeed', a => {
    const u = actorOf(a[0])
    if (!u) return 0
    const baseSpd = isWc3Kind(u.kind) ? WC3_UNIT_SPECS[u.kind].speed : (D[u.kind].speed || 90)
    return Math.round((baseSpd * u.speedBonus) / WORLD_SCALE)
  })
  reg('SetUnitAnimation', a => { const u = actorOf(a[0]); if (u) u.scriptAnim = str(a[1]); return null })
  reg('SetUnitAnimationWithRarity', a => { const u = actorOf(a[0]); if (u) u.scriptAnim = str(a[1]); return null })
  reg('ResetUnitAnimation', a => { const u = actorOf(a[0]); if (u) u.scriptAnim = undefined; return null })
  reg('SetUnitTimeScale', a => {
    const u = actorOf(a[0])
    if (u) u.ugcTimeScale = Math.max(0.1, Math.min(4, num(a[1], 1)))
    return null
  })
  reg('SetUnitTimeScalePercent', a => {
    const u = actorOf(a[0])
    if (u) u.ugcTimeScale = Math.max(0.1, Math.min(4, num(a[1], 100) / 100))
    return null
  })
  reg('SetUnitColor', () => null)
  reg('GetUnitDefaultFlyHeight', a => (actorOf(a[0])?.flying ? 240 : 0))
  reg('GetUnitFlyHeight', a => actorOf(a[0])?.ugcFlyHeight ?? 0)
  reg('SetUnitFlyHeight', a => {
    const u = actorOf(a[0])
    if (u) u.ugcFlyHeight = Math.max(0, Math.min(1600, num(a[1], 0)))
    return null
  })
  reg('SetUnitVertexColor', a => {
    const u = actorOf(a[0])
    if (u) {
      const r = Math.max(0, Math.min(255, int(a[1], 255)))
      const g = Math.max(0, Math.min(255, int(a[2], 255)))
      const b = Math.max(0, Math.min(255, int(a[3], 255)))
      const alpha = Math.max(0, Math.min(255, int(a[4], 255)))
      u.ugcAlpha = alpha
      u.ugcTint = r === 255 && g === 255 && b === 255 ? undefined : [r, g, b]
    }
    return null
  })
  reg('SetUnitVertexColorBJ', a => {
    const r = Math.round((num(a[1], 100) * 255) / 100)
    const g = Math.round((num(a[2], 100) * 255) / 100)
    const b = Math.round((num(a[3], 100) * 255) / 100)
    const alpha = Math.round(((100 - num(a[4], 0)) * 255) / 100)
    return vm.natives.get('SetUnitVertexColor')!([a[0], r, g, b, alpha], vm)
  })
  reg('UnitSuspendDecay', () => null)
  reg('UnitApplyTimedLife', a => {
    const u = actorOf(a[0]), ticks = Math.max(1, Math.round(num(a[2]) * HZ))
    if (u) { u.timedLifeTicks = ticks; u.timedLifeMax = ticks }
    return null
  })
  reg('UnitApplyTimedLifeBJ', a => vm.natives.get('UnitApplyTimedLife')!([a[2], a[1], a[0]], vm))

  // Abilities on units
  reg('UnitAddAbility', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (u && ext) {
      if (!ext.abilities.has(code)) ext.abilities.set(code, 1)
      if (code === 'Aloc') { u.unselectable = true; u.invulnerable = true }
      if (code === 'Avul') u.invulnerable = true
      st.recomputeUnitCombatDeltas(u, ext)
      return true
    }
    return false
  })
  reg('UnitAddAbilityBJ', a => vm.natives.get('UnitAddAbility')!([a[1], a[0]], vm))
  reg('UnitRemoveAbility', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (u && ext) {
      if (code === 'Avul') u.invulnerable = false
      const hadBuff = ext.activeBuffs.delete(code)
      const ok = ext.abilities.delete(code) || hadBuff
      if (ok) st.recomputeUnitCombatDeltas(u, ext)
      return ok
    }
    return false
  })
  reg('UnitRemoveAbilityBJ', a => vm.natives.get('UnitRemoveAbility')!([a[1], a[0]], vm))
  reg('GetUnitAbilityLevel', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    return st.getAbilityLevel(u ? st.unitExtras.get(u.id) : undefined, code)
  })
  reg('GetUnitAbilityLevelSwapped', a => vm.natives.get('GetUnitAbilityLevel')!([a[1], a[0]], vm))
  reg('SetUnitAbilityLevel', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1]), lv = Math.max(1, int(a[2]))
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (u && ext) { ext.abilities.set(code, lv); st.recomputeUnitCombatDeltas(u, ext); return lv }
    return 0
  })
  reg('SetUnitAbilityLevelSwapped', a => vm.natives.get('SetUnitAbilityLevel')!([a[1], a[0], a[2]], vm))
  reg('IncUnitAbilityLevel', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!u || !ext) return 0
    const next = (ext.abilities.get(code) ?? 0) + 1
    ext.abilities.set(code, next)
    st.recomputeUnitCombatDeltas(u, ext)
    return next
  })
  reg('IncUnitAbilityLevelSwapped', a => vm.natives.get('IncUnitAbilityLevel')!([a[1], a[0]], vm))
  reg('SelectHeroSkill', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (u && ext) {
      const next = (ext.abilities.get(code) ?? 0) + 1
      ext.abilities.set(code, next)
      if (!ext.heroSkills.includes(code)) ext.heroSkills.push(code)
      if (ext.skillPoints > 0) ext.skillPoints--
      st.recomputeUnitCombatDeltas(u, ext)
    }
    return null
  })
  reg('UnitHasBuffBJ', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    return Boolean(u && (st.hasUnitBuff(u.id, code) || st.getAbilityLevel(st.unitExtras.get(u.id), code) > 0))
  })
  reg('UnitRemoveBuffs', a => {
    const u = actorOf(a[0])
    if (u) st.removeUnitBuffs(u, bool(a[1]), bool(a[2]))
    return null
  })
  reg('UnitRemoveBuffsBJ', a => {
    const buffType = int(a[0]), u = actorOf(a[1])
    if (u) st.removeUnitBuffs(u, buffType !== 1, buffType !== 0)
    return null
  })
  reg('UnitRemoveBuffsEx', a => {
    const u = actorOf(a[0])
    if (u) st.removeUnitBuffs(u, bool(a[1]), bool(a[2]))
    return null
  })
  reg('UnitCountBuffsEx', a => {
    const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined
    if (!ext) return 0
    const pos = bool(a[1]), neg = bool(a[2])
    let c = 0
    for (const [code, bf] of [...ext.activeBuffs.entries()]) {
      if (bf.untilTick <= st.world.tick) { ext.activeBuffs.delete(code); continue }
      if ((bf.negative && neg) || (!bf.negative && pos)) c++
    }
    return c
  })

  // Orders & Triggered Damage
  const orderNameToId = (ord: string): number => {
    if (ord === 'attack') return 851983
    if (ord === 'smart') return 851971
    if (ord === 'patrol') return 851990
    if (ord === 'holdposition') return 851993
    if (ord === 'stop') return 851972
    const spellOrders: Readonly<Record<string, number>> = {
      dispel: 852057, heal: 852063, innerfire: 852066, invisibility: 852069, polymorph: 852074,
      blizzard: 852089, holybolt: 852092, thunderbolt: 852095, thunderclap: 852096,
      bloodlust: 852101, ensnare: 852106, purge: 852111, chainlightning: 852119,
      shockwave: 852125, warstomp: 852127, cyclone: 852144, entanglingroots: 852171,
      possession: 852196, raisedead: 852197, web: 852211, animatedead: 852217,
      carrionswarm: 852218, deathanddecay: 852221, frostnova: 852226, sleep: 852227,
      spellsteal: 852483, flamestrike: 852488, hex: 852502, shadowstrike: 852527,
      impale: 852555, charm: 852581,
    }
    return spellOrders[ord] ?? 851986
  }
  const issuePoint = (u: ReturnType<typeof actorOf>, orderName: string, wx: number, wy: number, explicitOid?: number): boolean => {
    if (!u || u.hp <= 0) return false
    const x = st.toWorldX(wx), y = st.toWorldY(wy)
    const ord = orderName.toLowerCase()
    const oid = explicitOid ?? orderNameToId(ord)
    u.ugcLastOrderId = oid
    u.finish(true)
    if (ord === 'unloadall' || ord === 'unload') {
      st.unloadTransport(u, x, y)
    } else if (ord === 'attack' || ord === 'smart') u.enqueue({action: 'advance', x, y})
    else if (ord === 'patrol') u.enqueue({action: 'patrol', x, y, originX: u.x, originY: u.y})
    else u.enqueue({action: 'move', x, y})
    st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_ISSUED_POINT_ORDER, JASS_EVENT.UNIT_ISSUED_POINT_ORDER, {
      issuedOrderId: oid,
      orderPoint: {x, y},
    })
    return true
  }
  reg('OrderId', a => orderNameToId(str(a[0]).toLowerCase()))
  reg('OrderId2String', a => {
    const id = int(a[0])
    if (id === 851983) return 'attack'
    if (id === 851971) return 'smart'
    if (id === 851990) return 'patrol'
    if (id === 851993) return 'holdposition'
    if (id === 851972) return 'stop'
    return 'move'
  })
  reg('GetUnitCurrentOrder', a => {
    const u = actorOf(a[0])
    if (!u) return 0
    if (u.ugcLastOrderId && u.orders.length > 0) return u.ugcLastOrderId
    const head = u.orders[0]
    if (!head) return 0
    if (head.action === 'attack' || head.action === 'advance') return 851983
    if (head.action === 'patrol') return 851990
    if (head.action === 'hold') return 851993
    return 851986
  })
  reg('IssuePointOrder', a => {
    const oid = orderNameToId(str(a[1]).toLowerCase())
    if (oid >= 852000 && vm.natives.has('IssuePointOrderById')) {
      return vm.natives.get('IssuePointOrderById')!([a[0], oid, a[2], a[3]], vm)
    }
    return issuePoint(actorOf(a[0]), str(a[1]), num(a[2]), num(a[3]), oid)
  })
  reg('IssuePointOrderLoc', a => {
    const l = st.locations.get(hid(a[2], 'location'))
    if (!l) return false
    const oid = orderNameToId(str(a[1]).toLowerCase())
    if (oid >= 852000 && vm.natives.has('IssuePointOrderById')) {
      return vm.natives.get('IssuePointOrderById')!([a[0], oid, l.x, l.y], vm)
    }
    return issuePoint(actorOf(a[0]), str(a[1]), l.x, l.y, oid)
  })
  reg('IssueTargetOrder', a => {
    const u = actorOf(a[0]), ord = str(a[1]).toLowerCase(), t = actorOf(a[2])
    if (!u || !t || u.hp <= 0 || t.hp <= 0) return false
    const oid = orderNameToId(ord)
    if (oid >= 852000 && vm.natives.has('IssueTargetOrderById')) {
      return vm.natives.get('IssueTargetOrderById')!([a[0], oid, a[2]], vm)
    }
    u.ugcLastOrderId = oid
    u.finish(true)
    if (ord === 'load') {
      if (!st.loadUnitIntoTransport(u, t)) u.enqueue({action: 'move', x: t.x, y: t.y})
    } else if (ord === 'move' || ord === 'follow') u.enqueue({action: 'move', x: t.x, y: t.y})
    else u.enqueue({action: 'attack', target: t.id})
    st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_ISSUED_TARGET_ORDER, JASS_EVENT.UNIT_ISSUED_TARGET_ORDER, {
      issuedOrderId: oid,
      orderTargetUnitId: t.id,
    })
    return true
  })
  reg('IssueImmediateOrder', a => {
    const u = actorOf(a[0]), ord = str(a[1]).toLowerCase()
    if (!u || u.hp <= 0) return false
    const oid = orderNameToId(ord)
    u.ugcLastOrderId = oid
    u.finish(true)
    if (ord === 'unloadall') st.unloadTransport(u)
    else if (ord === 'cancel') st.cancelProductionTask(u.id)
    else if (ord === 'holdposition') u.enqueue({action: 'hold'})
    st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_ISSUED_ORDER, JASS_EVENT.UNIT_ISSUED_ORDER, {
      issuedOrderId: oid,
    })
    return true
  })
  const activeScriptDamageTargets = new Set<number>()
  reg('UnitDamageTarget', a => {
    st.scriptSpellEffects++
    const src = actorOf(a[0]), target = actorOf(a[1]), raw = num(a[2])
    if (!target || target.hp <= 0 || target.invulnerable || raw <= 0) return false
    // Respect Magic Immunity (Avatar AHav / Amim) against ATTACK_TYPE_NORMAL(0=Spell) & ATTACK_TYPE_MAGIC(4) unless Universal(26)/Normal(4)
    const atkType = a.length > 5 ? int(a[5], 0) : 0
    const dmgType = a.length > 6 ? int(a[6], 4) : 4
    if (st.isMagicImmune(target) && (atkType === 0 || atkType === 4) && dmgType !== 26 && dmgType !== 4) {
      return false
    }
    const rawDealt = Math.max(1, spellDamage(target, raw, 'warcraft'))
    const dealt = st.absorbWithManaShield(target, rawDealt)
    if (dealt > 0) target.hp = Math.max(0, target.hp - dealt)
    target.flash = 5
    if (src) {
      target.lastHitSourceId = src.id
      target.lastHitTeam = src.team
    }
    if (!activeScriptDamageTargets.has(target.id)) {
      activeScriptDamageTargets.add(target.id)
      try {
        st.fireUnitDamagedEvent(target, dealt, src ?? undefined)
      } finally {
        activeScriptDamageTargets.delete(target.id)
      }
    }
    if (target.hp <= 0) {
      if (st.tryTriggerReincarnation(target)) return true
      if (src) st.world.kills[src.team] = (st.world.kills[src.team] ?? 0) + 1
      st.world.emit('blast', target)
      st.notifyUnitKilled(target, src ?? undefined)
    }
    return true
  })
  reg('UnitDamageTargetBJ', a =>
    vm.natives.get('UnitDamageTarget')!([a[0], a[1], a[2], true, false, a[3], a[4], 0], vm),
  )
  reg('UnitDamagePointLoc', a => {
    const src = actorOf(a[0]), radius = num(a[2]) * WORLD_SCALE
    const loc = st.locations.get(hid(a[3], 'location')), dmg = num(a[4])
    if (!loc || radius <= 0 || dmg <= 0) return false
    const cx = st.toWorldX(loc.x), cy = st.toWorldY(loc.y)
    for (const u of st.world.actors.slice()) {
      if (u.hp <= 0 || u.resource || u.invulnerable || (src && st.world.isAlly(src.team, u.team))) continue
      if (detHypot(u.x - cx, u.y - cy) <= radius) {
        vm.natives.get('UnitDamageTarget')!([a[0], unitHandle(u), dmg], vm)
      }
    }
    return true
  })

  // Items & 6-Slot Inventory
  reg('CreateItem', a => {
    const inst = st.createItem(st.decodeRawcode(a[0]), num(a[1]), num(a[2]))
    const h = makeJassHandle('item', inst.id)
    vm.setGlobal('bj_lastCreatedItem', h, 'item')
    return h
  })
  reg('CreateItemLoc', a => {
    const loc = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    return vm.natives.get('CreateItem')!([a[0], loc.x, loc.y], vm)
  })
  reg('GetLastCreatedItem', () => vm.getGlobal('bj_lastCreatedItem'))
  reg('RemoveItem', a => { st.removeItemInstance(hid(a[0], 'item')); return null })
  reg('GetItemTypeId', a => { const it = st.items.get(hid(a[0], 'item')); return it ? fourccToInt(it.rawcode) : 0 })
  reg('GetItemName', a => st.items.get(hid(a[0], 'item'))?.name ?? '')
  reg('GetItemCharges', a => st.items.get(hid(a[0], 'item'))?.charges ?? 0)
  reg('SetItemCharges', a => { const it = st.items.get(hid(a[0], 'item')); if (it) it.charges = Math.max(0, int(a[1])); return null })
  reg('GetItemLevel', a => {
    const it = st.items.get(hid(a[0], 'item'))
    return it ? (st.payload.items[it.rawcode]?.level ?? 1) : 0
  })
  reg('GetItemType', () => 0)
  reg('GetItemLifeBJ', a => st.items.get(hid(a[0], 'item'))?.life ?? 75)
  reg('IsItemVisible', a => {
    const it = st.items.get(hid(a[0], 'item'))
    return Boolean(it && !it.removed && it.holderActorId === undefined)
  })
  reg('SetItemVisible', () => null)
  reg('UnitHasItem', a => {
    const u = actorOf(a[0]), itemId = hid(a[1], 'item')
    return Boolean(u && itemId > 0 && st.unitExtras.get(u.id)?.items.includes(itemId))
  })
  reg('GetItemX', a => { const it = st.items.get(hid(a[0], 'item')); return it ? st.toWc3X(it.x) : 0 })
  reg('GetItemY', a => { const it = st.items.get(hid(a[0], 'item')); return it ? st.toWc3Y(it.y) : 0 })
  reg('SetItemPosition', a => {
    const it = st.items.get(hid(a[0], 'item'))
    if (it) { it.x = st.toWorldX(num(a[1])); it.y = st.toWorldY(num(a[2])) }
    return null
  })
  reg('SetItemPositionLoc', a => {
    const loc = st.locations.get(hid(a[1], 'location'))
    return loc ? vm.natives.get('SetItemPosition')!([a[0], loc.x, loc.y], vm) : null
  })
  reg('SetItemDropID', () => null)
  reg('ChooseRandomItemEx', a => {
    const itemType = int(a[0]), targetLv = int(a[1])
    const matchType = (it: {itemClass?: string, powerup?: boolean, usable?: boolean, perishable?: boolean}) => {
      const cls = (it.itemClass ?? '').toLowerCase()
      if (itemType === 3) return Boolean(it.powerup || cls === 'powerup')
      if (itemType === 2) return Boolean((it.usable && it.perishable) || cls === 'charged')
      if (itemType === 0) return !it.powerup && cls !== 'powerup' && cls !== 'charged'
      return !it.powerup
    }
    let candidates = Object.values(st.payload.items).filter(it =>
      matchType(it) && (!targetLv || targetLv < 0 || (it.level ?? 1) === targetLv),
    )
    if (!candidates.length) {
      candidates = Object.values(st.payload.items).filter(matchType)
    }
    if (!candidates.length) return fourccToInt('manh')
    return fourccToInt(candidates[st.randInt(0, candidates.length - 1)].rawcode)
  })
  reg('ChooseRandomItemExBJ', a => vm.natives.get('ChooseRandomItemEx')!([a[1], a[0]], vm))
  reg('UnitAddItem', a => {
    const u = actorOf(a[0]), it = st.items.get(hid(a[1], 'item'))
    return Boolean(u && it && st.giveItemToActor(u, it))
  })
  reg('UnitAddItemSwapped', a => vm.natives.get('UnitAddItem')!([a[1], a[0]], vm))
  reg('UnitAddItemByIdSwapped', a => {
    const u = actorOf(a[1])
    if (!u) return null
    const inst = st.createItem(st.decodeRawcode(a[0]), st.toWc3X(u.x), st.toWc3Y(u.y))
    st.giveItemToActor(u, inst)
    const h = makeJassHandle('item', inst.id)
    vm.setGlobal('bj_lastCreatedItem', h, 'item')
    return h
  })
  reg('UnitAddItemToSlotById', a => {
    const u = actorOf(a[0])
    if (!u) return false
    const inst = st.createItem(st.decodeRawcode(a[1]), st.toWc3X(u.x), st.toWc3Y(u.y))
    const ok = st.giveItemToActor(u, inst, int(a[2]))
    const h = makeJassHandle('item', inst.id)
    vm.setGlobal('bj_lastCreatedItem', h, 'item')
    return ok
  })
  reg('UnitRemoveItem', a => {
    const u = actorOf(a[0]), it = st.items.get(hid(a[1], 'item'))
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (u && it && ext) {
      const idx = ext.items.indexOf(it.id)
      if (idx >= 0) {
        ext.items[idx] = null
        it.holderActorId = undefined
        it.x = u.x
        it.y = u.y
        st.recomputeUnitCombatDeltas(u, ext)
        st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_DROP_ITEM, JASS_EVENT.UNIT_DROP_ITEM, {
          triggerUnitId: u.id,
          manipulatedItemId: it.id,
        })
      }
    }
    return null
  })
  reg('UnitRemoveItemSwapped', a => vm.natives.get('UnitRemoveItem')!([a[1], a[0]], vm))
  reg('UnitRemoveItemFromSlotSwapped', a => {
    const slot = int(a[0]) - 1, u = actorOf(a[1])
    const itemId = u ? st.unitExtras.get(u.id)?.items[slot] : null
    if (u && itemId != null) {
      const h = makeJassHandle('item', itemId)
      vm.natives.get('UnitRemoveItem')!([a[1], h], vm)
      return h
    }
    return null
  })
  reg('UnitItemInSlot', a => {
    const u = actorOf(a[0]), slot = int(a[1])
    const id = u ? st.unitExtras.get(u.id)?.items[slot] : null
    return id != null && st.items.has(id) ? makeJassHandle('item', id) : null
  })
  reg('UnitItemInSlotBJ', a => vm.natives.get('UnitItemInSlot')!([a[0], int(a[1]) - 1], vm))
  reg('GetItemOfTypeFromUnitBJ', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!ext) return null
    for (const id of ext.items) {
      if (id != null && st.items.get(id)?.rawcode === code) return makeJassHandle('item', id)
    }
    return null
  })
  reg('UnitHasItemOfTypeBJ', a => vm.natives.get('GetItemOfTypeFromUnitBJ')!(a, vm) !== null)
  reg('WidgetDropItem', a => {
    const u = actorOf(a[0])
    if (!u) return null
    const inst = st.createItem(st.decodeRawcode(a[1]), st.toWc3X(u.x), st.toWc3Y(u.y))
    return makeJassHandle('item', inst.id)
  })
  reg('UnitDropItem', a => vm.natives.get('WidgetDropItem')!(a, vm))
  reg('AddItemToStock', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (ext && !ext.sellItems.includes(code)) ext.sellItems.push(code)
    return null
  })
  reg('AddItemToStockBJ', a => vm.natives.get('AddItemToStock')!([a[1], a[0], a[2], a[3]], vm))
  reg('RemoveItemFromStock', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (ext) {
      const idx = ext.sellItems.indexOf(code)
      if (idx >= 0) ext.sellItems.splice(idx, 1)
    }
    return null
  })
  reg('AddUnitToStockBJ', a => {
    const u = actorOf(a[1]), code = st.decodeRawcode(a[0])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (ext && !ext.sellUnits.includes(code)) ext.sellUnits.push(code)
    return null
  })
  reg('SetAllItemTypeSlots', () => null)
  reg('SetAllUnitTypeSlots', () => null)
  reg('IsItemIdSellable', () => true)

  // 5. Unit Groups, Player Forces & Enumerations
  const evalFilterUnit = (filterHandle: JassValue, actorId: number): boolean => {
    const fn = st.boolExprs.get(hid(filterHandle, 'boolexpr'))
    if (!fn) return true
    vm.filterUnitStack.push(actorId)
    try { return vm.evalCondition(fn) } finally { vm.filterUnitStack.pop() }
  }
  const evalFilterPlayer = (filterHandle: JassValue, playerId: number): boolean => {
    const fn = st.boolExprs.get(hid(filterHandle, 'boolexpr'))
    if (!fn) return true
    vm.filterPlayerStack.push(playerId)
    try { return vm.evalCondition(fn) } finally { vm.filterPlayerStack.pop() }
  }
  const evalFilterDestructable = (filterHandle: JassValue, destId: number): boolean => {
    const fn = st.boolExprs.get(hid(filterHandle, 'boolexpr'))
    if (!fn) return true
    vm.filterDestructableStack.push(destId)
    try { return vm.evalCondition(fn) } finally { vm.filterDestructableStack.pop() }
  }
  const evalFilterItem = (filterHandle: JassValue, itemId: number): boolean => {
    const fn = st.boolExprs.get(hid(filterHandle, 'boolexpr'))
    if (!fn) return true
    vm.filterItemStack.push(itemId)
    try { return vm.evalCondition(fn) } finally { vm.filterItemStack.pop() }
  }

  reg('CreateGroup', () => { const id = st.allocId(); st.groups.set(id, new Set()); return makeJassHandle('group', id) })
  reg('GetLastCreatedGroup', () => vm.getGlobal('bj_lastCreatedGroup'))
  reg('DestroyGroup', a => { st.groups.delete(hid(a[0], 'group')); return null })
  reg('GroupClear', a => { st.groups.get(hid(a[0], 'group'))?.clear(); return null })
  reg('GroupAddUnit', a => { st.groups.get(hid(a[0], 'group'))?.add(hid(a[1], 'unit')); return null })
  reg('GroupRemoveUnit', a => { st.groups.get(hid(a[0], 'group'))?.delete(hid(a[1], 'unit')); return null })
  reg('IsUnitInGroup', a => Boolean(st.groups.get(hid(a[1], 'group'))?.has(hid(a[0], 'unit'))))
  reg('FirstOfGroup', a => {
    const g = st.groups.get(hid(a[0], 'group'))
    if (!g) return null
    for (const id of g) {
      const u = st.world.findAny(id)
      if (u) return makeJassHandle('unit', u.id)
    }
    return null
  })
  reg('ForGroup', a => {
    const g = st.groups.get(hid(a[0], 'group')), fn = codeFn(a[1])
    if (!g || !fn) return null
    for (const uid of [...g]) {
      vm.enumUnitStack.push(uid)
      try { vm.runSync(fn) } finally { vm.enumUnitStack.pop() }
    }
    return null
  })
  reg('ForGroupBJ', a => {
    const wantDestroy = Boolean(vm.getGlobal('bj_wantDestroyGroup'))
    vm.setGlobal('bj_wantDestroyGroup', false, 'boolean')
    vm.natives.get('ForGroup')!(a, vm)
    if (wantDestroy) st.groups.delete(hid(a[0], 'group'))
    return null
  })
  reg('CountUnitsInGroup', a => {
    const wantDestroy = Boolean(vm.getGlobal('bj_wantDestroyGroup'))
    vm.setGlobal('bj_wantDestroyGroup', false, 'boolean')
    const n = st.groups.get(hid(a[0], 'group'))?.size ?? 0
    if (wantDestroy) st.groups.delete(hid(a[0], 'group'))
    return n
  })
  reg('IsUnitGroupEmptyBJ', a => (st.groups.get(hid(a[0], 'group'))?.size ?? 0) === 0)
  reg('GroupPickRandomUnit', a => {
    const g = st.groups.get(hid(a[0], 'group'))
    if (!g || !g.size) return null
    const arr = [...g]
    return makeJassHandle('unit', arr[st.randInt(0, arr.length - 1)])
  })
  reg('GroupEnumUnitsInRect', a => {
    const g = st.groups.get(hid(a[0], 'group')), r = st.rects.get(hid(a[1], 'rect'))
    if (!g || !r) return null
    g.clear()
    for (const u of st.world.actors) {
      if (u.resource || u.hp <= 0 || u.hidden) continue
      if (st.rectContainsWorld(r, u.x, u.y) && evalFilterUnit(a[2], u.id)) g.add(u.id)
    }
    return null
  })
  reg('GroupEnumUnitsInRange', a => {
    const g = st.groups.get(hid(a[0], 'group'))
    if (!g) return null
    g.clear()
    const cx = st.toWorldX(num(a[1])), cy = st.toWorldY(num(a[2])), rad = num(a[3]) * WORLD_SCALE
    for (const u of st.world.actors) {
      if (u.resource || u.hp <= 0 || u.hidden) continue
      if (detHypot(u.x - cx, u.y - cy) <= rad && evalFilterUnit(a[4], u.id)) g.add(u.id)
    }
    return null
  })
  reg('GroupEnumUnitsInRangeOfLoc', a => {
    const loc = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    return vm.natives.get('GroupEnumUnitsInRange')!([a[0], loc.x, loc.y, a[2], a[3]], vm)
  })
  reg('GroupEnumUnitsOfPlayer', a => {
    const g = st.groups.get(hid(a[0], 'group')), team = st.wc3ToTeam(hid(a[1], 'player'))
    if (!g) return null
    g.clear()
    for (const u of st.world.actorsForTeam(team)) {
      if (!u.resource && u.hp > 0 && !u.hidden && evalFilterUnit(a[2], u.id)) g.add(u.id)
    }
    return null
  })
  reg('GroupEnumUnitsOfType', a => {
    const g = st.groups.get(hid(a[0], 'group')), unitName = str(a[1]).trim()
    if (!g) return null
    g.clear()
    for (const u of st.world.actors) {
      if (u.resource || u.hp <= 0 || u.hidden) continue
      const uCode = u.ugcRawcode ?? (u.kind.startsWith('wc3_') ? u.kind.slice(4) : '')
      const uName = u.customName ?? st.payload.units[uCode]?.name ?? D[u.kind].name
      if ((uCode === unitName || uName === unitName) && evalFilterUnit(a[2], u.id)) g.add(u.id)
    }
    return null
  })
  reg('GroupEnumUnitsOfTypeCounted', a => {
    vm.natives.get('GroupEnumUnitsOfType')!([a[0], a[1], a[2]], vm)
    const g = st.groups.get(hid(a[0], 'group'))
    const limit = Math.max(0, int(a[3]))
    if (g && g.size > limit) {
      const keep = [...g].slice(0, limit)
      g.clear()
      for (const id of keep) g.add(id)
    }
    return null
  })
  const makeGroupMatching = (pred: (u: {id: number, x: number, y: number, team: number, hp: number, hidden?: boolean, resource?: unknown, ugcRawcode?: string, kind: string}) => boolean, filter: JassValue) => {
    const id = st.allocId(), set = new Set<number>()
    for (const u of st.world.actors) {
      if (!u.resource && u.hp > 0 && !u.hidden && pred(u) && evalFilterUnit(filter, u.id)) set.add(u.id)
    }
    st.groups.set(id, set)
    return makeJassHandle('group', id)
  }
  reg('GetUnitsInRectAll', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    return makeGroupMatching(u => Boolean(r && st.rectContainsWorld(r, u.x, u.y)), null)
  })
  reg('GetUnitsInRectMatching', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    return makeGroupMatching(u => Boolean(r && st.rectContainsWorld(r, u.x, u.y)), a[1])
  })
  reg('GetUnitsInRectOfPlayer', a => {
    const r = st.rects.get(hid(a[0], 'rect')), team = st.wc3ToTeam(hid(a[1], 'player'))
    return makeGroupMatching(u => Boolean(r && u.team === team && st.rectContainsWorld(r, u.x, u.y)), null)
  })
  reg('GetUnitsOfPlayerMatching', a => {
    const team = st.wc3ToTeam(hid(a[0], 'player'))
    return makeGroupMatching(u => u.team === team, a[1])
  })
  reg('GetUnitsOfPlayerAndTypeId', a => {
    const team = st.wc3ToTeam(hid(a[0], 'player')), typeId = int(a[1])
    return makeGroupMatching(u => u.team === team && st.rawcodeIntOf(u as Parameters<typeof st.rawcodeIntOf>[0]) === typeId, null)
  })
  reg('GetUnitsOfTypeIdAll', a => {
    const typeId = int(a[0])
    return makeGroupMatching(u => st.rawcodeIntOf(u as Parameters<typeof st.rawcodeIntOf>[0]) === typeId, null)
  })
  reg('GetUnitsInRangeOfLocMatching', a => {
    const rad = num(a[0]) * WORLD_SCALE, loc = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    const cx = st.toWorldX(loc.x), cy = st.toWorldY(loc.y)
    return makeGroupMatching(u => detHypot(u.x - cx, u.y - cy) <= rad, a[2])
  })
  reg('GetUnitsInRangeOfLocAll', a => {
    const rad = num(a[0]) * WORLD_SCALE, loc = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    const cx = st.toWorldX(loc.x), cy = st.toWorldY(loc.y)
    return makeGroupMatching(u => detHypot(u.x - cx, u.y - cy) <= rad, null)
  })
  reg('GetRandomSubGroup', a => {
    const count = Math.max(0, int(a[0]))
    const src = st.groups.get(hid(a[1], 'group'))
    const id = st.allocId()
    const pool = src ? [...src] : []
    const picked = new Set<number>()
    while (picked.size < count && pool.length > 0) {
      const idx = st.randInt(0, pool.length - 1)
      picked.add(pool[idx])
      pool.splice(idx, 1)
    }
    st.groups.set(id, picked)
    return makeJassHandle('group', id)
  })
  reg('CountLivingPlayerUnitsOfTypeId', a => {
    const typeId = int(a[0]), team = st.wc3ToTeam(hid(a[1], 'player'))
    let c = 0
    for (const u of st.world.actorsForTeam(team)) {
      if (u.hp > 0 && !u.hidden && !u.resource && st.rawcodeIntOf(u) === typeId) c++
    }
    return c
  })
  // Selection tracking & Destructable (tree) enumeration
  const ensurePlayerSel = (p: number) => {
    let s = st.playerSelections.get(p)
    if (!s) { s = new Set(); st.playerSelections.set(p, s) }
    return s
  }
  reg('ClearSelectionForPlayer', a => { ensurePlayerSel(hid(a[0], 'player')).clear(); return null })
  reg('SelectUnitAddForPlayer', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    if (u && p >= 0) ensurePlayerSel(p).add(u.id)
    return null
  })
  reg('SelectUnitRemoveForPlayer', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    if (u && p >= 0) ensurePlayerSel(p).delete(u.id)
    return null
  })
  reg('SelectUnitForPlayerSingle', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    if (u && p >= 0) {
      const sel = ensurePlayerSel(p)
      sel.clear()
      sel.add(u.id)
    }
    return null
  })
  reg('SelectUnitAdd', a => { const u = actorOf(a[0]); if (u) ensurePlayerSel(st.humanWcPlayer).add(u.id); return null })
  reg('SelectUnitRemove', a => { const u = actorOf(a[0]); if (u) ensurePlayerSel(st.humanWcPlayer).delete(u.id); return null })
  reg('GetUnitsSelectedAll', a => {
    const p = hid(a[0], 'player')
    const sel = st.playerSelections.get(p)
    const id = st.allocId()
    const out = new Set<number>()
    if (sel) {
      for (const uid of sel) {
        const u = st.world.findAny(uid)
        if (u && u.hp > 0 && !u.hidden) out.add(uid)
      }
    }
    st.groups.set(id, out)
    return makeJassHandle('group', id)
  })
  reg('EnumDestructablesInRect', a => {
    const r = st.rects.get(hid(a[0], 'rect')), fn = codeFn(a[2])
    if (!r || !fn) return null
    for (const d of [...st.destructables.values()]) {
      if (d.dead || d.life <= 0) continue
      if (d.wx >= r.minX - 16 && d.wx <= r.maxX + 16 && d.wy >= r.minY - 16 && d.wy <= r.maxY + 16) {
        if (!evalFilterDestructable(a[1], d.id)) continue
        vm.enumDestructableStack.push(d.id)
        try { vm.runSync(fn) } finally { vm.enumDestructableStack.pop() }
      }
    }
    return null
  })
  reg('EnumDestructablesInRectAll', a => vm.natives.get('EnumDestructablesInRect')!([a[0], null, a[1]], vm))
  reg('EnumDestructablesInCircleBJ', a => {
    const radWc3 = num(a[0])
    const loc = st.locations.get(hid(a[1], 'location'))
    const fn = codeFn(a[2])
    if (!loc || !fn || radWc3 <= 0) return null
    for (const d of [...st.destructables.values()]) {
      if (d.dead || d.life <= 0) continue
      if (detHypot(d.wx - loc.x, d.wy - loc.y) <= radWc3) {
        vm.enumDestructableStack.push(d.id)
        try { vm.runSync(fn) } finally { vm.enumDestructableStack.pop() }
      }
    }
    return null
  })
  reg('GetEnumDestructable', () => {
    const id = vm.enumDestructableStack[vm.enumDestructableStack.length - 1]
    return id ? makeJassHandle('destructable', id) : null
  })
  reg('GetFilterDestructable', () => {
    const id = vm.filterDestructableStack[vm.filterDestructableStack.length - 1]
    return id ? makeJassHandle('destructable', id) : null
  })
  reg('GetDyingDestructable', () => {
    const id = vm.currentContext.dyingDestructableId
    return id ? makeJassHandle('destructable', id) : null
  })
  reg('GetDestructableTypeId', a => {
    const d = st.destructables.get(hid(a[0], 'destructable'))
    return d ? fourccToInt(d.rawcode) : 0
  })
  reg('GetDestructableX', a => st.destructables.get(hid(a[0], 'destructable'))?.wx ?? 0)
  reg('GetDestructableY', a => st.destructables.get(hid(a[0], 'destructable'))?.wy ?? 0)
  reg('GetDestructableLoc', a => {
    const d = st.destructables.get(hid(a[0], 'destructable'))
    return makeLoc(d?.wx ?? 0, d?.wy ?? 0)
  })
  reg('GetDestructableLife', a => st.destructables.get(hid(a[0], 'destructable'))?.life ?? 0)
  reg('SetDestructableLife', a => {
    const id = hid(a[0], 'destructable'), val = Math.max(0, num(a[1]))
    if (val <= 0) st.killDestructable(id)
    else st.restoreDestructable(id, val)
    return null
  })
  reg('GetDestructableMaxLife', a => {
    const id = hid(a[0], 'destructable')
    return st.destructables.get(id)?.maxLife ?? st.world.findAny(id)?.maxHp ?? 100
  })
  reg('SetDestructableMaxLife', a => {
    const d = st.destructables.get(hid(a[0], 'destructable'))
    if (d) { d.maxLife = Math.max(1, num(a[1], 100)); d.life = Math.min(d.life, d.maxLife) }
    return null
  })
  reg('GetDestructableName', a => {
    const d = st.destructables.get(hid(a[0], 'destructable'))
    return d ? (st.payload.destructables?.[d.rawcode]?.name ?? d.rawcode) : ''
  })
  reg('ShowDestructable', a => {
    const d = st.destructables.get(hid(a[0], 'destructable')), show = bool(a[1])
    if (d) {
      d.hidden = !show
      if (d.actorId !== undefined) {
        const u = st.world.findAny(d.actorId)
        if (u) u.hidden = !show
      }
    }
    return null
  })
  reg('SetDestructableInvulnerable', a => {
    const d = st.destructables.get(hid(a[0], 'destructable'))
    if (d) d.invulnerable = bool(a[1])
    return null
  })
  reg('IsDestructableInvulnerable', a => Boolean(st.destructables.get(hid(a[0], 'destructable'))?.invulnerable))
  reg('SetDestructableAnimation', a => {
    const id = hid(a[0], 'destructable'), anim = str(a[1]).toLowerCase()
    if (anim.includes('death')) st.killDestructable(id)
    else if (anim.includes('stand') || anim.includes('birth')) {
      const d = st.destructables.get(id)
      if (d && d.dead) st.restoreDestructable(id, d.maxLife)
    }
    return null
  })
  reg('QueueDestructableAnimation', () => null)
  reg('ModifyGateBJ', a => {
    const op = int(a[0]), id = hid(a[1], 'destructable')
    // bj_GATEOPERATION_CLOSE = 0, bj_GATEOPERATION_OPEN = 1, bj_GATEOPERATION_DESTROY = 2
    if (op === 0) {
      const d = st.destructables.get(id)
      st.restoreDestructable(id, d?.maxLife ?? 250)
    } else {
      st.killDestructable(id)
    }
    return null
  })
  reg('EnumItemsInRect', a => {
    const r = st.rects.get(hid(a[0], 'rect')), fn = codeFn(a[2])
    if (!r || !fn) return null
    for (const it of [...st.items.values()]) {
      if (it.holderActorId !== undefined || it.removed) continue
      if (st.rectContainsWorld(r, it.x, it.y) && evalFilterItem(a[1], it.id)) {
        vm.enumItemStack.push(it.id)
        try { vm.runSync(fn) } finally { vm.enumItemStack.pop() }
      }
    }
    return null
  })
  reg('EnumItemsInRectBJ', a => vm.natives.get('EnumItemsInRect')!([a[0], null, a[1]], vm))

  // Forces
  reg('CreateForce', () => { const id = st.allocId(); st.forces.set(id, new Set()); return makeJassHandle('force', id) })
  reg('ForceAddPlayer', a => { const p = hid(a[1], 'player'); if (p >= 0) st.forces.get(hid(a[0], 'force'))?.add(p); return null })
  reg('IsPlayerInForce', a => Boolean(st.forces.get(hid(a[1], 'force'))?.has(hid(a[0], 'player'))))
  reg('CountPlayersInForceBJ', a => st.forces.get(hid(a[0], 'force'))?.size ?? 0)
  reg('ForceClear', a => { st.forces.get(hid(a[0], 'force'))?.clear(); return null })
  reg('DestroyForce', a => { st.forces.delete(hid(a[0], 'force')); return null })
  reg('ForcePickRandomPlayer', a => {
    const f = st.forces.get(hid(a[0], 'force'))
    if (!f || !f.size) return makeJassHandle('player', st.humanWcPlayer)
    const arr = [...f]
    return makeJassHandle('player', arr[st.randInt(0, arr.length - 1)])
  })
  reg('ForForce', a => {
    const f = st.forces.get(hid(a[0], 'force')), fn = codeFn(a[1])
    if (!f || !fn) return null
    for (const pid of [...f]) {
      vm.enumPlayerStack.push(pid)
      try { vm.runSync(fn) } finally { vm.enumPlayerStack.pop() }
    }
    return null
  })
  reg('GetPlayersAll', () => {
    const existing = vm.getGlobal('bj_FORCE_ALL_PLAYERS')
    if (isJassHandle(existing, 'force')) return existing
    const id = st.allocId()
    st.forces.set(id, new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]))
    const h = makeJassHandle('force', id)
    vm.setGlobal('bj_FORCE_ALL_PLAYERS', h, 'force')
    return h
  })
  reg('GetForceOfPlayer', a => {
    const p = Math.max(0, hid(a[0], 'player'))
    const id = st.allocId()
    st.forces.set(id, new Set([p]))
    return makeJassHandle('force', id)
  })
  reg('GetPlayersAllies', a => {
    const p = Math.max(0, hid(a[0], 'player')), id = st.allocId(), set = new Set<number>()
    for (let i = 0; i < 12; i++) {
      if (st.world.isAlly(st.wc3ToTeam(p), st.wc3ToTeam(i))) set.add(i)
    }
    st.forces.set(id, set)
    return makeJassHandle('force', id)
  })
  reg('GetPlayersMatching', a => {
    const id = st.allocId(), set = new Set<number>()
    for (let i = 0; i < 12; i++) if (evalFilterPlayer(a[0], i)) set.add(i)
    st.forces.set(id, set)
    return makeJassHandle('force', id)
  })

  // 6. Event Responses, Conditions, Triggers & Waits
  reg('Condition', a => {
    const id = st.allocId()
    st.boolExprs.set(id, codeFn(a[0]))
    return makeJassHandle('boolexpr', id)
  })
  reg('Filter', a => vm.natives.get('Condition')!(a, vm))
  reg('DestroyBoolExpr', a => { st.boolExprs.delete(hid(a[0], 'boolexpr')); return null })
  reg('CreateTrigger', () => {
    const id = st.allocId()
    st.triggers.set(id, {id, enabled: true, destroyed: false, evalCount: 0, execCount: 0, conditions: [], actions: [], bindings: []})
    return makeJassHandle('trigger', id)
  })
  reg('DestroyTrigger', a => {
    const t = st.triggers.get(hid(a[0], 'trigger'))
    if (t) { t.destroyed = true; t.enabled = false; st.triggers.delete(t.id) }
    return null
  })
  reg('EnableTrigger', a => { const t = st.triggers.get(hid(a[0], 'trigger')); if (t) t.enabled = true; return null })
  reg('DisableTrigger', a => { const t = st.triggers.get(hid(a[0], 'trigger')); if (t) t.enabled = false; return null })
  reg('IsTriggerEnabled', a => Boolean(st.triggers.get(hid(a[0], 'trigger'))?.enabled))
  reg('GetTriggerEvalCount', a => st.triggers.get(hid(a[0], 'trigger'))?.evalCount ?? 0)
  reg('GetTriggerExecCount', a => st.triggers.get(hid(a[0], 'trigger'))?.execCount ?? 0)
  reg('ResetTrigger', a => {
    const t = st.triggers.get(hid(a[0], 'trigger'))
    if (t) { t.evalCount = 0; t.execCount = 0 }
    return null
  })
  reg('TriggerAddCondition', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), fn = st.boolExprs.get(hid(a[1], 'boolexpr'))
    if (t && fn) t.conditions.push(fn)
    return makeJassHandle('triggercondition', st.allocId())
  })
  reg('TriggerRemoveCondition', () => null)
  reg('TriggerClearConditions', a => { const t = st.triggers.get(hid(a[0], 'trigger')); if (t) t.conditions.length = 0; return null })
  reg('TriggerAddAction', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), fn = codeFn(a[1])
    if (t && fn) t.actions.push(fn)
    return makeJassHandle('triggeraction', st.allocId())
  })
  reg('TriggerRemoveAction', () => null)
  reg('TriggerClearActions', a => { const t = st.triggers.get(hid(a[0], 'trigger')); if (t) t.actions.length = 0; return null })
  reg('TriggerEvaluate', a => {
    const t = st.triggers.get(hid(a[0], 'trigger'))
    if (!t || t.destroyed) return false
    t.evalCount++
    for (const c of t.conditions) if (!vm.evalCondition(c)) return false
    return true
  })
  reg('TriggerExecute', a => {
    const t = st.triggers.get(hid(a[0], 'trigger'))
    if (t && !t.destroyed) {
      t.execCount++
      for (const act of t.actions) vm.spawnAction(act, {...vm.currentContext, triggerId: t.id}, st.world.tick)
    }
    return null
  })
  reg('ConditionalTriggerExecute', a => {
    const t = st.triggers.get(hid(a[0], 'trigger'))
    if (t) st.fireTrigger(t, vm.currentContext)
    return null
  })
  reg('TriggerSleepAction', a => {
    const rawSec = num(a[0])
    // Preserve Warcraft III's ~0.35s scheduler sync floor on sub-second waits so double-click hero selection windows (0.30s) remain comfortable.
    const ticks = rawSec > 0 && rawSec <= 0.5
      ? Math.round(rawSec * HZ) + 8
      : Math.max(1, Math.round(Math.max(0.05, rawSec) * HZ))
    return vm.requestSleep(ticks)
  })
  reg('PolledWait', a => vm.natives.get('TriggerSleepAction')!(a, vm))
  reg('TriggerWaitForSound', () => null)

  // Trigger Event Registrars
  reg('TriggerRegisterPlayerUnitEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), p = hid(a[1], 'player'), ev = int(a[2])
    if (t && p >= 0) t.bindings.push({kind: 'player_unit', eventId: ev, wcPlayer: p})
    return null
  })
  reg('TriggerRegisterPlayerUnitEventSimple', a => vm.natives.get('TriggerRegisterPlayerUnitEvent')!([a[0], a[1], a[2], null], vm))
  reg('TriggerRegisterAnyUnitEventBJ', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), ev = int(a[1])
    if (t) for (let p = 0; p < 16; p++) t.bindings.push({kind: 'player_unit', eventId: ev, wcPlayer: p})
    return null
  })
  reg('TriggerRegisterPlayerSelectionEventBJ', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), p = hid(a[1], 'player')
    const ev = bool(a[2]) ? JASS_EVENT.PLAYER_UNIT_SELECTED : JASS_EVENT.PLAYER_UNIT_DESELECTED
    if (t && p >= 0) t.bindings.push({kind: 'player_unit', eventId: ev, wcPlayer: p})
    return null
  })
  reg('TriggerRegisterUnitEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), uid = hid(a[1], 'unit'), ev = int(a[2])
    if (t && uid > 0) t.bindings.push({kind: 'unit', eventId: ev, actorId: uid})
    return null
  })
  reg('TriggerRegisterTimerEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), sec = Math.max(0.05, num(a[1])), periodic = bool(a[2])
    const ticks = Math.max(1, Math.round(sec * HZ))
    if (t) {
      if (periodic) t.bindings.push({kind: 'timer_periodic', dueTick: st.world.tick + ticks, periodTicks: ticks})
      else t.bindings.push({kind: 'timer_single', dueTick: st.world.tick + ticks})
    }
    return null
  })
  reg('TriggerRegisterTimerEventPeriodic', a => vm.natives.get('TriggerRegisterTimerEvent')!([a[0], a[1], true], vm))
  reg('TriggerRegisterTimerEventSingle', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), ticks = Math.max(1, Math.round(Math.max(0, num(a[1])) * HZ))
    if (t) t.bindings.push({kind: 'timer_single', dueTick: st.world.tick + ticks})
    return null
  })
  reg('TriggerRegisterTimerExpireEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), tid = hid(a[1], 'timer')
    if (t && tid > 0) t.bindings.push({kind: 'timer_expire', timerId: tid})
    return null
  })
  reg('TriggerRegisterTimerExpireEventBJ', a => vm.natives.get('TriggerRegisterTimerExpireEvent')!(a, vm))
  const seedRegionActors = (regObj: {rects: {id: number, minX: number, minY: number, maxX: number, maxY: number}[], insideActors: Set<number>}) => {
    for (const u of st.world.actors) {
      if (u.hp > 0 && !u.resource && !u.hidden && regObj.rects.some(r => st.rectContainsWorld(r, u.x, u.y))) {
        regObj.insideActors.add(u.id)
      }
    }
  }
  reg('TriggerRegisterEnterRegion', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), rid = hid(a[1], 'region')
    const regObj = st.regions.get(rid)
    if (regObj) seedRegionActors(regObj)
    if (t && rid > 0) t.bindings.push({kind: 'enter_region', regionId: rid})
    return null
  })
  reg('TriggerRegisterEnterRectSimple', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), rect = st.rects.get(hid(a[1], 'rect'))
    if (t && rect) {
      const rid = st.allocId()
      const regObj = {id: rid, rects: [rect], insideActors: new Set<number>()}
      seedRegionActors(regObj)
      st.regions.set(rid, regObj)
      t.bindings.push({kind: 'enter_region', regionId: rid})
    }
    return null
  })
  reg('TriggerRegisterLeaveRegion', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), rid = hid(a[1], 'region')
    const regObj = st.regions.get(rid)
    if (regObj) seedRegionActors(regObj)
    if (t && rid > 0) t.bindings.push({kind: 'leave_region', regionId: rid})
    return null
  })
  reg('TriggerRegisterLeaveRectSimple', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), rect = st.rects.get(hid(a[1], 'rect'))
    if (t && rect) {
      const rid = st.allocId()
      const regObj = {id: rid, rects: [rect], insideActors: new Set<number>()}
      seedRegionActors(regObj)
      st.regions.set(rid, regObj)
      t.bindings.push({kind: 'leave_region', regionId: rid})
    }
    return null
  })
  reg('TriggerRegisterUnitInRange', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), uid = hid(a[1], 'unit'), rangeWorld = Math.max(24, num(a[2]) * WORLD_SCALE)
    if (t && uid > 0) {
      const center = st.world.findAny(uid)
      const insideActors = new Set<number>([uid])
      if (center) {
        for (const u of st.world.actors) {
          if (u.hp > 0 && !u.resource && !u.hidden && detHypot(u.x - center.x, u.y - center.y) <= rangeWorld) {
            insideActors.add(u.id)
          }
        }
      }
      t.bindings.push({kind: 'unit_in_range', centerActorId: uid, radiusWorld: rangeWorld, insideActors})
    }
    return null
  })
  reg('TriggerRegisterUnitInRangeSimple', a => vm.natives.get('TriggerRegisterUnitInRange')!([a[0], a[2], a[1], null], vm))
  reg('TriggerRegisterPlayerChatEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), p = hid(a[1], 'player')
    if (t && p >= 0) t.bindings.push({kind: 'chat', wcPlayer: p, match: str(a[2]), exact: bool(a[3])})
    return null
  })
  reg('TriggerRegisterDialogEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), did = hid(a[1], 'dialog')
    if (t && did > 0) t.bindings.push({kind: 'dialog', dialogId: did})
    return null
  })
  reg('TriggerRegisterDialogEventBJ', a => vm.natives.get('TriggerRegisterDialogEvent')!(a, vm))
  reg('TriggerRegisterDialogButtonEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), bid = hid(a[1], 'button')
    if (t && bid > 0) t.bindings.push({kind: 'dialog_button', buttonId: bid})
    return null
  })
  reg('TriggerRegisterPlayerEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), p = hid(a[1], 'player'), ev = int(a[2])
    if (t && p >= 0) t.bindings.push({kind: 'player_event', eventId: ev, wcPlayer: p})
    return null
  })
  reg('TriggerRegisterPlayerEventLeave', a => vm.natives.get('TriggerRegisterPlayerEvent')!([a[0], a[1], JASS_EVENT.PLAYER_LEAVE], vm))
  reg('TriggerRegisterPlayerEventEndCinematic', a => vm.natives.get('TriggerRegisterPlayerEvent')!([a[0], a[1], JASS_EVENT.PLAYER_END_CINEMATIC], vm))
  reg('TriggerRegisterPlayerKeyEventBJ', a => {
    const keType = int(a[2]), keKey = Math.max(0, Math.min(3, int(a[3])))
    const ev = JASS_EVENT.PLAYER_ARROW_LEFT_DOWN + keKey * 2 + (keType === 1 ? 1 : 0)
    return vm.natives.get('TriggerRegisterPlayerEvent')!([a[0], a[1], ev], vm)
  })
  reg('TriggerRegisterPlayerStateEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), p = hid(a[1], 'player')
    const stateId = int(a[2]), op = int(a[3]), limit = num(a[4])
    if (t && p >= 0) {
      const wasTrue = st.evalLimitOp(st.readPlayerStateValue(p, stateId), op, limit)
      t.bindings.push({kind: 'player_state', wcPlayer: p, stateId, op, limit, wasTrue})
    }
    return null
  })
  reg('TriggerRegisterUnitStateEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), uid = hid(a[1], 'unit')
    const stateId = int(a[2]), op = int(a[3]), limit = num(a[4])
    if (t && uid > 0) {
      const u = st.findActor(uid)
      const wasTrue = u ? st.evalLimitOp(st.readUnitStateValue(u, stateId), op, limit) : false
      t.bindings.push({kind: 'unit_state', actorId: uid, stateId, op, limit, wasTrue})
    }
    return null
  })
  reg('TriggerRegisterUnitLifeEvent', a =>
    vm.natives.get('TriggerRegisterUnitStateEvent')!([a[0], a[1], 0, a[2], a[3]], vm),
  )
  reg('TriggerRegisterUnitManaEvent', a =>
    vm.natives.get('TriggerRegisterUnitStateEvent')!([a[0], a[1], 2, a[2], a[3]], vm),
  )
  reg('TriggerRegisterDeathEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger'))
    if (!t) return null
    if (isJassHandle(a[1], 'destructable')) {
      t.bindings.push({kind: 'destructable_death', destructableId: a[1].id})
    } else if (isJassHandle(a[1], 'unit')) {
      t.bindings.push({kind: 'unit', eventId: JASS_EVENT.UNIT_DEATH, actorId: a[1].id})
    }
    return null
  })
  reg('TriggerRegisterGameStateEvent', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), stateId = int(a[1]), op = int(a[2]), limit = num(a[3])
    if (t && stateId === 2) {
      const eps = Math.max(0.05, 0.12 * Math.max(1, st.timeOfDayScale))
      const wasTrue = st.evalLimitOp(st.timeOfDay, op, limit, eps)
      t.bindings.push({kind: 'time_of_day', op, limit, wasTrue})
    }
    return null
  })
  reg('TriggerRegisterGameStateEventTimeOfDay', a =>
    vm.natives.get('TriggerRegisterGameStateEvent')!([a[0], 2, a[1], a[2]], vm),
  )

  // Event Getters
  reg('GetTriggeringTrigger', () => {
    const id = vm.currentContext.triggerId
    return id ? makeJassHandle('trigger', id) : null
  })
  reg('GetTriggerEventId', () => vm.currentContext.eventId ?? 0)
  reg('GetEventDamage', () => vm.currentContext.eventDamage ?? 0)
  reg('GetEventDamageSource', () => unitHandle(st.findActor(vm.currentContext.damageSourceId ?? vm.currentContext.attackerUnitId ?? -1)))
  reg('GetIssuedOrderId', () => vm.currentContext.issuedOrderId ?? 0)
  reg('GetIssuedOrderIdBJ', () => vm.currentContext.issuedOrderId ?? 0)
  reg('GetOrderPointX', () => {
    const pt = vm.currentContext.orderPoint
    return pt ? st.toWc3X(pt.x) : 0
  })
  reg('GetOrderPointY', () => {
    const pt = vm.currentContext.orderPoint
    return pt ? st.toWc3Y(pt.y) : 0
  })
  reg('GetOrderPointLoc', () => {
    const pt = vm.currentContext.orderPoint
    return pt ? makeLoc(st.toWc3X(pt.x), st.toWc3Y(pt.y)) : makeLoc(0, 0)
  })
  reg('GetOrderTargetUnit', () => unitHandle(st.findActor(vm.currentContext.orderTargetUnitId ?? -1)))
  reg('GetOrderTargetItem', () => {
    const id = vm.currentContext.orderTargetItemId
    return id && st.items.has(id) ? makeJassHandle('item', id) : null
  })
  reg('GetOrderTargetDestructable', () => {
    const id = vm.currentContext.orderTargetDestructableId
    return id && st.destructables.has(id) ? makeJassHandle('destructable', id) : null
  })
  reg('GetOrderTarget', () =>
    vm.natives.get('GetOrderTargetUnit')!([], vm) ??
    vm.natives.get('GetOrderTargetItem')!([], vm) ??
    vm.natives.get('GetOrderTargetDestructable')!([], vm),
  )
  reg('GetTriggerUnit', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetEnteringUnit', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetLeavingUnit', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetManipulatingUnit', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetSummonedUnit', () => unitHandle(st.findActor(vm.currentContext.summonedUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetSummoningUnit', () => unitHandle(st.findActor(vm.currentContext.summoningUnitId ?? -1)))
  reg('GetDyingUnit', () => unitHandle(st.findActor(vm.currentContext.dyingUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetKillingUnit', () => unitHandle(st.findActor(vm.currentContext.killingUnitId ?? -1)))
  reg('GetKillingUnitBJ', () => vm.natives.get('GetKillingUnit')!([], vm))
  reg('GetAttacker', () => unitHandle(st.findActor(vm.currentContext.attackerUnitId ?? -1)))
  reg('GetAttackedUnitBJ', () => unitHandle(st.findActor(vm.currentContext.attackedUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetSpellAbilityUnit', () => unitHandle(st.findActor(vm.currentContext.spellUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetSpellAbilityId', () => vm.currentContext.spellAbilityId ?? 0)
  reg('GetSpellTargetUnit', () => unitHandle(st.findActor(vm.currentContext.spellTargetUnitId ?? -1)))
  reg('GetSpellTargetItem', () => {
    const id = vm.currentContext.spellTargetItemId ?? vm.currentContext.manipulatedItemId
    return id && st.items.has(id) ? makeJassHandle('item', id) : null
  })
  reg('GetSpellTargetDestructable', () => {
    const id = vm.currentContext.spellTargetDestructableId
    return id && st.destructables.has(id) ? makeJassHandle('destructable', id) : null
  })
  reg('GetSpellTargetX', () => {
    const loc = vm.currentContext.spellTargetLoc
    return loc ? st.toWc3X(loc.x) : 0
  })
  reg('GetSpellTargetY', () => {
    const loc = vm.currentContext.spellTargetLoc
    return loc ? st.toWc3Y(loc.y) : 0
  })
  reg('GetSpellTargetLoc', () => {
    const loc = vm.currentContext.spellTargetLoc
    return loc ? makeLoc(st.toWc3X(loc.x), st.toWc3Y(loc.y)) : makeLoc(0, 0)
  })
  reg('GetLearningUnit', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetLearnedSkill', () => vm.currentContext.learnedSkillId ?? 0)
  reg('GetLearnedSkillBJ', () => vm.currentContext.learnedSkillId ?? 0)
  reg('GetLearnedSkillLevel', () => {
    const u = st.findActor(vm.currentContext.triggerUnitId ?? -1)
    const skillId = vm.currentContext.learnedSkillId ?? 0
    if (!u || !skillId) return 1
    return Math.max(1, st.getAbilityLevel(st.unitExtras.get(u.id), intToFourcc(skillId)))
  })
  reg('GetManipulatedItem', () => {
    const id = vm.currentContext.manipulatedItemId
    return id && st.items.has(id) ? makeJassHandle('item', id) : null
  })
  reg('GetSoldItem', () => {
    const id = vm.currentContext.soldItemId
    return id && st.items.has(id) ? makeJassHandle('item', id) : null
  })
  reg('GetSellingUnit', () => unitHandle(st.findActor(vm.currentContext.sellingUnitId ?? -1)))
  reg('GetSoldUnit', () => unitHandle(st.findActor(vm.currentContext.soldUnitId ?? -1)))
  reg('GetChangingUnit', () => unitHandle(st.findActor(vm.currentContext.changingUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetChangingUnitPrevOwner', () => makeJassHandle('player', vm.currentContext.prevOwnerPlayerId ?? 0))
  reg('GetTriggerPlayer', () => makeJassHandle('player', vm.currentContext.triggerPlayerId ?? vm.currentContext.chatPlayerId ?? 0))
  reg('GetEventPlayerChatString', () => vm.currentContext.chatString ?? '')
  reg('GetClickedButton', () => vm.currentContext.clickedButtonId ? makeJassHandle('button', vm.currentContext.clickedButtonId) : null)
  reg('GetClickedButtonBJ', () => vm.natives.get('GetClickedButton')!([], vm))
  reg('GetClickedDialog', () => vm.currentContext.clickedDialogId ? makeJassHandle('dialog', vm.currentContext.clickedDialogId) : null)
  reg('GetExpiredTimer', () => vm.currentContext.expiredTimerId ? makeJassHandle('timer', vm.currentContext.expiredTimerId) : null)
  reg('GetEnumUnit', () => unitHandle(st.findActor(vm.enumUnitStack[vm.enumUnitStack.length - 1] ?? -1)))
  reg('GetFilterUnit', () => unitHandle(st.findActor(vm.filterUnitStack[vm.filterUnitStack.length - 1] ?? -1)))
  reg('GetEnumPlayer', () => makeJassHandle('player', vm.enumPlayerStack[vm.enumPlayerStack.length - 1] ?? 0))
  reg('GetFilterPlayer', () => makeJassHandle('player', vm.filterPlayerStack[vm.filterPlayerStack.length - 1] ?? 0))
  reg('GetEnumItem', () => {
    const id = vm.enumItemStack[vm.enumItemStack.length - 1]
    return id && st.items.has(id) ? makeJassHandle('item', id) : null
  })
  reg('GetFilterItem', () => {
    const id = vm.filterItemStack[vm.filterItemStack.length - 1]
    return id && st.items.has(id) ? makeJassHandle('item', id) : null
  })
  reg('GetForLoopIndexA', () => int(vm.getGlobal('bj_forLoopAIndex')))
  reg('GetForLoopIndexB', () => int(vm.getGlobal('bj_forLoopBIndex')))

  // 7. Timers & TimerDialogs
  reg('CreateTimer', () => {
    const id = st.allocId()
    st.timers.set(id, {id, dueTick: 0, periodTicks: 0, periodic: false, running: false})
    return makeJassHandle('timer', id)
  })
  reg('DestroyTimer', a => { st.timers.delete(hid(a[0], 'timer')); return null })
  reg('PauseTimer', a => { const t = st.timers.get(hid(a[0], 'timer')); if (t) t.running = false; return null })
  reg('TimerStart', a => {
    const t = st.timers.get(hid(a[0], 'timer'))
    if (t) {
      const ticks = Math.max(1, Math.round(Math.max(0.05, num(a[1])) * HZ))
      t.periodTicks = ticks
      t.dueTick = st.world.tick + ticks
      t.periodic = bool(a[2])
      t.callbackFn = codeFn(a[3]) || undefined
      t.running = true
    }
    return null
  })
  reg('StartTimerBJ', a => {
    vm.natives.get('TimerStart')!([a[0], a[2], a[1], null], vm)
    vm.setGlobal('bj_lastStartedTimer', a[0] ?? null, 'timer')
    return a[0]
  })
  reg('GetLastCreatedTimerBJ', () => vm.getGlobal('bj_lastStartedTimer'))
  reg('PauseTimerBJ', a => {
    const t = st.timers.get(hid(a[1], 'timer'))
    if (t) t.running = !bool(a[0])
    return null
  })
  reg('TimerGetRemaining', a => {
    const t = st.timers.get(hid(a[0], 'timer'))
    return t && t.running ? Math.max(0, (t.dueTick - st.world.tick) / HZ) : 0
  })
  reg('TimerGetElapsed', a => {
    const t = st.timers.get(hid(a[0], 'timer'))
    if (!t || t.periodTicks <= 0) return 0
    if (!t.running) return t.periodTicks / HZ
    return Math.max(0, (t.periodTicks - Math.max(0, t.dueTick - st.world.tick)) / HZ)
  })
  reg('TimerGetTimeout', a => {
    const t = st.timers.get(hid(a[0], 'timer'))
    return t ? t.periodTicks / HZ : 0
  })
  reg('CreateTimerDialog', a => {
    const id = st.allocId(), tid = hid(a[0], 'timer')
    st.timerDialogs.set(id, {id, timerId: tid, title: '倒计时', displayed: false})
    const h = makeJassHandle('timerdialog', id)
    vm.setGlobal('bj_lastCreatedTimerDialog', h, 'timerdialog')
    return h
  })
  reg('CreateTimerDialogBJ', a => {
    const h = vm.natives.get('CreateTimerDialog')!([a[0]], vm)
    const td = st.timerDialogs.get(hid(h, 'timerdialog'))
    if (td) { td.title = str(a[1]); td.displayed = true }
    return h
  })
  reg('GetLastCreatedTimerDialogBJ', () => vm.getGlobal('bj_lastCreatedTimerDialog'))
  reg('TimerDialogSetTitle', a => { const td = st.timerDialogs.get(hid(a[0], 'timerdialog')); if (td) td.title = str(a[1]); return null })
  reg('TimerDialogDisplay', a => { const td = st.timerDialogs.get(hid(a[0], 'timerdialog')); if (td) td.displayed = bool(a[1]); return null })

  // 8. Dialogs, Multiboards, Quests, TextTags, Messages & Camera
  reg('DialogCreate', () => {
    const id = st.allocId()
    st.dialogs.set(id, {id, title: '', buttons: [], visibleTo: new Set()})
    return makeJassHandle('dialog', id)
  })
  reg('DialogClear', a => {
    const d = st.dialogs.get(hid(a[0], 'dialog'))
    if (d) { d.title = ''; d.buttons.length = 0 }
    return null
  })
  reg('DialogSetMessage', a => { const d = st.dialogs.get(hid(a[0], 'dialog')); if (d) d.title = str(a[1]); return null })
  reg('DialogAddButton', a => {
    const d = st.dialogs.get(hid(a[0], 'dialog')), bid = st.allocId()
    if (d) {
      d.buttons.push({id: bid, label: str(a[1]), hotkey: int(a[2]) || undefined})
      st.buttonToDialog.set(bid, d.id)
    }
    const h = makeJassHandle('button', bid)
    vm.setGlobal('bj_lastCreatedButton', h, 'button')
    return h
  })
  reg('DialogAddButtonBJ', a => vm.natives.get('DialogAddButton')!([a[0], a[1], 0], vm))
  reg('DialogAddButtonWithHotkeyBJ', a => vm.natives.get('DialogAddButton')!([a[0], a[1], a[2]], vm))
  reg('GetLastCreatedButtonBJ', () => vm.getGlobal('bj_lastCreatedButton'))
  reg('DialogDisplay', a => {
    const p = hid(a[0], 'player'), d = st.dialogs.get(hid(a[1], 'dialog')), show = bool(a[2])
    if (d && p >= 0) { if (show) d.visibleTo.add(p); else d.visibleTo.delete(p) }
    return null
  })
  reg('DialogDisplayBJ', a => vm.natives.get('DialogDisplay')!([a[2], a[1], a[0]], vm))

  // Multiboard
  reg('CreateMultiboard', () => {
    const id = st.allocId()
    st.multiboards.set(id, {id, title: '', rows: 1, cols: 1, displayed: false, minimized: false, cells: new Map()})
    const h = makeJassHandle('multiboard', id)
    vm.setGlobal('bj_lastCreatedMultiboard', h, 'multiboard')
    return h
  })
  reg('CreateMultiboardBJ', a => {
    const h = vm.natives.get('CreateMultiboard')!([], vm)
    const b = st.multiboards.get(hid(h, 'multiboard'))!
    b.cols = Math.max(1, int(a[0])); b.rows = Math.max(1, int(a[1])); b.title = str(a[2]); b.displayed = true
    return h
  })
  reg('GetLastCreatedMultiboard', () => vm.getGlobal('bj_lastCreatedMultiboard'))
  reg('MultiboardSetTitleText', a => { const b = st.multiboards.get(hid(a[0], 'multiboard')); if (b) b.title = str(a[1]); return null })
  reg('MultiboardSetRowCount', a => { const b = st.multiboards.get(hid(a[0], 'multiboard')); if (b) b.rows = Math.max(1, int(a[1])); return null })
  reg('MultiboardSetColumnCount', a => { const b = st.multiboards.get(hid(a[0], 'multiboard')); if (b) b.cols = Math.max(1, int(a[1])); return null })
  reg('MultiboardGetRowCount', a => st.multiboards.get(hid(a[0], 'multiboard'))?.rows ?? 0)
  reg('MultiboardGetColumnCount', a => st.multiboards.get(hid(a[0], 'multiboard'))?.cols ?? 0)
  reg('MultiboardDisplay', a => { const b = st.multiboards.get(hid(a[0], 'multiboard')); if (b) b.displayed = bool(a[1]); return null })
  reg('MultiboardDisplayBJ', a => vm.natives.get('MultiboardDisplay')!([a[1], a[0]], vm))
  reg('MultiboardMinimize', a => { const b = st.multiboards.get(hid(a[0], 'multiboard')); if (b) b.minimized = bool(a[1]); return null })
  reg('MultiboardMinimizeBJ', a => vm.natives.get('MultiboardMinimize')!([a[1], a[0]], vm))
  reg('MultiboardGetItem', a => {
    const bid = hid(a[0], 'multiboard'), row = int(a[1]), col = int(a[2])
    const id = st.allocId()
    st.multiboardItems.set(id, {boardId: bid, row, col})
    return makeJassHandle('multiboarditem', id)
  })
  reg('MultiboardReleaseItem', a => { st.multiboardItems.delete(hid(a[0], 'multiboarditem')); return null })
  reg('MultiboardSetItemValue', a => {
    const it = st.multiboardItems.get(hid(a[0], 'multiboarditem'))
    const b = it ? st.multiboards.get(it.boardId) : undefined
    if (it && b) {
      const k = `${it.row}:${it.col}`
      b.cells.set(k, {...(b.cells.get(k) ?? {text: ''}), text: str(a[1])})
    }
    return null
  })
  reg('MultiboardSetItemValueBJ', a => {
    const b = st.multiboards.get(hid(a[0], 'multiboard')), col = int(a[1]), row = int(a[2]), val = str(a[3])
    if (!b) return null
    const rStart = row === 0 ? 0 : row - 1, rEnd = row === 0 ? b.rows - 1 : row - 1
    const cStart = col === 0 ? 0 : col - 1, cEnd = col === 0 ? b.cols - 1 : col - 1
    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        const k = `${r}:${c}`
        b.cells.set(k, {...(b.cells.get(k) ?? {text: ''}), text: val})
      }
    }
    return null
  })
  reg('MultiboardSetItemStyle', () => null)
  reg('MultiboardSetItemStyleBJ', () => null)
  reg('MultiboardSetItemWidth', () => null)
  reg('MultiboardSetItemWidthBJ', () => null)
  reg('MultiboardSetItemValueColor', () => null)
  reg('MultiboardSetItemColorBJ', () => null)

  // Quests, TextTags, Messages
  reg('CreateQuest', () => {
    const id = st.allocId()
    st.quests.set(id, {id, title: '', description: '', required: true, completed: false, failed: false})
    const h = makeJassHandle('quest', id)
    vm.setGlobal('bj_lastCreatedQuest', h, 'quest')
    return h
  })
  reg('CreateQuestBJ', a => {
    const qtype = int(a[0]), h = vm.natives.get('CreateQuest')!([], vm)
    const q = st.quests.get(hid(h, 'quest'))!
    q.required = qtype === 0 || qtype === 1
    q.title = str(a[1])
    q.description = str(a[2])
    return h
  })
  reg('QuestSetTitle', a => { const q = st.quests.get(hid(a[0], 'quest')); if (q) q.title = str(a[1]); return null })
  reg('QuestSetDescription', a => { const q = st.quests.get(hid(a[0], 'quest')); if (q) q.description = str(a[1]); return null })
  reg('QuestSetRequired', a => { const q = st.quests.get(hid(a[0], 'quest')); if (q) q.required = bool(a[1]); return null })
  reg('QuestSetCompleted', a => { const q = st.quests.get(hid(a[0], 'quest')); if (q) q.completed = bool(a[1]); return null })
  reg('QuestSetDiscovered', () => null)
  reg('QuestSetIconPath', () => null)
  reg('FlashQuestDialogButton', () => null)
  reg('QuestMessageBJ', a => { st.postMessage(str(a[2])); return null })

  reg('CreateTextTag', () => {
    const id = st.allocId()
    st.textTags.set(id, {id, text: '', x: 0, y: 0, vx: 0, vy: 0, color: '#ffe38e', permanent: true, expireTick: 0, visible: true})
    const h = makeJassHandle('texttag', id)
    vm.setGlobal('bj_lastCreatedTextTag', h, 'texttag')
    return h
  })
  reg('CreateTextTagLocBJ', a => {
    const h = vm.natives.get('CreateTextTag')!([], vm)
    const tt = st.textTags.get(hid(h, 'texttag'))!, loc = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    tt.text = str(a[0]); tt.x = st.toWorldX(loc.x); tt.y = st.toWorldY(loc.y)
    return h
  })
  reg('CreateTextTagUnitBJ', a => {
    const h = vm.natives.get('CreateTextTag')!([], vm)
    const tt = st.textTags.get(hid(h, 'texttag'))!, u = actorOf(a[1])
    tt.text = str(a[0]); if (u) { tt.x = u.x; tt.y = u.y }
    return h
  })
  reg('GetLastCreatedTextTag', () => vm.getGlobal('bj_lastCreatedTextTag'))
  reg('SetTextTagText', a => { const tt = st.textTags.get(hid(a[0], 'texttag')); if (tt) tt.text = str(a[1]); return null })
  reg('SetTextTagTextBJ', a => vm.natives.get('SetTextTagText')!([a[0], a[1], 0.024], vm))
  reg('SetTextTagPos', a => { const tt = st.textTags.get(hid(a[0], 'texttag')); if (tt) { tt.x = st.toWorldX(num(a[1])); tt.y = st.toWorldY(num(a[2])) } return null })
  reg('SetTextTagVelocity', a => { const tt = st.textTags.get(hid(a[0], 'texttag')); if (tt) { tt.vx = num(a[1]) * 300; tt.vy = -num(a[2]) * 300 } return null })
  reg('SetTextTagVelocityBJ', a => {
    const tt = st.textTags.get(hid(a[0], 'texttag')), spd = num(a[1]) * 0.4, rad = (num(a[2]) * DET_PI) / 180
    if (tt) { tt.vx = detCos(rad) * spd; tt.vy = -detSin(rad) * spd }
    return null
  })
  reg('SetTextTagColor', a => {
    const tt = st.textTags.get(hid(a[0], 'texttag'))
    if (tt) tt.color = `rgb(${int(a[1], 255)},${int(a[2], 220)},${int(a[3], 120)})`
    return null
  })
  reg('SetTextTagColorBJ', a => vm.natives.get('SetTextTagColor')!(a, vm))
  reg('SetTextTagPermanent', a => { const tt = st.textTags.get(hid(a[0], 'texttag')); if (tt) tt.permanent = bool(a[1]); return null })
  reg('SetTextTagPermanentBJ', a => vm.natives.get('SetTextTagPermanent')!(a, vm))
  reg('SetTextTagLifespan', a => {
    const tt = st.textTags.get(hid(a[0], 'texttag'))
    if (tt) tt.expireTick = st.world.tick + Math.max(5, Math.round(num(a[1]) * HZ))
    return null
  })
  reg('SetTextTagLifespanBJ', a => vm.natives.get('SetTextTagLifespan')!(a, vm))
  reg('SetTextTagFadepointBJ', () => null)

  reg('DisplayTextToPlayer', a => { if (hid(a[0], 'player') === st.humanWcPlayer) st.postMessage(str(a[3])); return null })
  reg('DisplayTimedTextToPlayer', a => { if (hid(a[0], 'player') === st.humanWcPlayer) st.postMessage(str(a[4])); return null })
  reg('DisplayTimedTextFromPlayer', a => { st.postMessage(str(a[4])); return null })
  reg('DisplayTextToForce', a => { if (st.forces.get(hid(a[0], 'force'))?.has(st.humanWcPlayer)) st.postMessage(str(a[1])); return null })
  reg('DisplayTimedTextToForce', a => { if (st.forces.get(hid(a[0], 'force'))?.has(st.humanWcPlayer)) st.postMessage(str(a[2])); return null })
  reg('BJDebugMsg', a => { st.postMessage(str(a[0])); return null })
  reg('ClearTextMessages', () => null)
  reg('ClearTextMessagesBJ', () => null)
  reg('TransmissionFromUnitWithNameBJ', a => { st.postMessage(`${str(a[2])}: ${str(a[4])}`); return null })
  reg('TransmissionFromUnitTypeWithNameBJ', a => { st.postMessage(`${str(a[3])}: ${str(a[5])}`); return null })

  // Camera, Fog, Pings, Victory/Defeat & Audio
  reg('GetCameraMargin', () => 256)
  reg('SetCameraBounds', a => {
    const xs = [num(a[0]), num(a[2]), num(a[4]), num(a[6])]
    const ys = [num(a[1]), num(a[3]), num(a[5]), num(a[7])]
    st.cameraBounds = {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    }
    return null
  })
  reg('SetCameraBoundsToRectForPlayerBJ', a => {
    const r = st.rects.get(hid(a[1], 'rect'))
    if (r && hid(a[0], 'player') === st.humanWcPlayer) {
      st.cameraBounds = {minX: r.minX, minY: r.minY, maxX: r.maxX, maxY: r.maxY}
    }
    return null
  })
  reg('GetCameraBoundMinX', () => st.cameraBounds?.minX ?? (st.wcBounds().minX + 256))
  reg('GetCameraBoundMinY', () => st.cameraBounds?.minY ?? (st.wcBounds().minY + 256))
  reg('GetCameraBoundMaxX', () => st.cameraBounds?.maxX ?? (st.wcBounds().maxX - 256))
  reg('GetCameraBoundMaxY', () => st.cameraBounds?.maxY ?? (st.wcBounds().maxY - 256))
  reg('CreateCameraSetup', () => { const id = st.allocId(); st.cameraSetups.set(id, {wx: 0, wy: 0}); return makeJassHandle('camerasetup', id) })
  reg('CameraSetupSetDestPosition', a => { const c = st.cameraSetups.get(hid(a[0], 'camerasetup')); if (c) { c.wx = num(a[1]); c.wy = num(a[2]) } return null })
  reg('CameraSetupSetField', () => null)
  reg('CameraSetupApplyForPlayer', a => {
    const c = st.cameraSetups.get(hid(a[1], 'camerasetup')), p = hid(a[2], 'player')
    if (c) st.panPlayerCamera(p, c.wx, c.wy, num(a[3]))
    return null
  })
  reg('PanCameraToTimed', a => { st.panPlayerCamera(st.humanWcPlayer, num(a[0]), num(a[1]), num(a[2])); return null })
  reg('PanCameraToTimedForPlayer', a => { st.panPlayerCamera(hid(a[0], 'player'), num(a[1]), num(a[2]), num(a[3])); return null })
  reg('PanCameraToTimedLocForPlayer', a => {
    const l = st.locations.get(hid(a[1], 'location'))
    if (l) st.panPlayerCamera(hid(a[0], 'player'), l.x, l.y, num(a[2]))
    return null
  })
  reg('SetCameraPosition', a => { st.panPlayerCamera(st.humanWcPlayer, num(a[0]), num(a[1]), 0); return null })
  reg('SetCameraQuickPosition', () => null)
  reg('PingMinimap', a => {
    st.pings.push({id: st.allocId(), x: st.toWorldX(num(a[0])), y: st.toWorldY(num(a[1])), color: '#ffcf5c', untilTick: st.world.tick + Math.round(num(a[2], 3) * HZ)})
    return null
  })
  reg('PingMinimapEx', a => vm.natives.get('PingMinimap')!([a[0], a[1], a[2]], vm))
  reg('PingMinimapLocForForce', a => {
    const l = st.locations.get(hid(a[1], 'location'))
    if (l && st.forces.get(hid(a[0], 'force'))?.has(st.humanWcPlayer)) vm.natives.get('PingMinimap')!([l.x, l.y, a[2]], vm)
    return null
  })
  reg('PingMinimapLocForForceEx', a => vm.natives.get('PingMinimapLocForForce')!([a[0], a[1], a[2]], vm))
  reg('FogEnable', a => {
    st.fogEnabled = bool(a[0])
    st.world.cheats.mapRevealed = !st.fogEnabled
    return null
  })
  reg('FogEnableOff', () => { st.fogEnabled = false; st.world.cheats.mapRevealed = true; return null })
  reg('FogEnableOn', () => { st.fogEnabled = true; st.world.cheats.mapRevealed = false; return null })
  reg('IsFogEnabled', () => st.fogEnabled)
  reg('FogMaskEnable', a => {
    st.fogMaskEnabled = bool(a[0])
    if (!st.fogMaskEnabled && !st.fogEnabled) st.world.cheats.mapRevealed = true
    return null
  })
  reg('FogMaskEnableOff', () => { st.fogMaskEnabled = false; return null })
  reg('FogMaskEnableOn', () => { st.fogMaskEnabled = true; return null })
  reg('IsFogMaskEnabled', () => st.fogMaskEnabled)
  const makeFogModifier = (wcPlayer: number, fogState: number, wx: number, wy: number, radWc3: number, enabled: boolean): JassHandle => {
    const id = st.allocId()
    st.fogModifiers.set(id, {
      id,
      wcPlayer: Math.max(0, wcPlayer),
      fogState,
      x: st.toWorldX(wx),
      y: st.toWorldY(wy),
      r: Math.max(96, radWc3 * WORLD_SCALE),
      enabled,
    })
    st.syncFogModifiersToWorld()
    const h = makeJassHandle('fogmodifier', id)
    vm.setGlobal('bj_lastCreatedFogModifier', h, 'fogmodifier')
    return h
  }
  reg('CreateFogModifierRadius', a =>
    makeFogModifier(hid(a[0], 'player'), int(a[1]), num(a[2]), num(a[3]), num(a[4], 800), false),
  )
  reg('CreateFogModifierRadiusLoc', a => {
    const loc = st.locations.get(hid(a[2], 'location')) ?? {x: 0, y: 0}
    return makeFogModifier(hid(a[0], 'player'), int(a[1]), loc.x, loc.y, num(a[3], 800), false)
  })
  reg('CreateFogModifierRadiusLocBJ', a => {
    const loc = st.locations.get(hid(a[3], 'location')) ?? {x: 0, y: 0}
    return makeFogModifier(hid(a[1], 'player'), int(a[2]), loc.x, loc.y, num(a[4], 800), bool(a[0]))
  })
  reg('CreateFogModifierRect', a => {
    const r = st.rects.get(hid(a[2], 'rect'))
    const cx = r ? (r.minX + r.maxX) * 0.5 : 0
    const cy = r ? (r.minY + r.maxY) * 0.5 : 0
    const rad = r ? Math.max(256, detHypot(r.maxX - r.minX, r.maxY - r.minY) * 0.55) : 1024
    return makeFogModifier(hid(a[0], 'player'), int(a[1]), cx, cy, rad, false)
  })
  reg('CreateFogModifierRectBJ', a => {
    const r = st.rects.get(hid(a[3], 'rect'))
    const cx = r ? (r.minX + r.maxX) * 0.5 : 0
    const cy = r ? (r.minY + r.maxY) * 0.5 : 0
    const rad = r ? Math.max(256, detHypot(r.maxX - r.minX, r.maxY - r.minY) * 0.55) : 1024
    return makeFogModifier(hid(a[1], 'player'), int(a[2]), cx, cy, rad, bool(a[0]))
  })
  reg('GetLastCreatedFogModifier', () => vm.getGlobal('bj_lastCreatedFogModifier'))
  reg('FogModifierStart', a => {
    const fm = st.fogModifiers.get(hid(a[0], 'fogmodifier'))
    if (fm) { fm.enabled = true; st.syncFogModifiersToWorld() }
    return null
  })
  reg('FogModifierStop', a => {
    const fm = st.fogModifiers.get(hid(a[0], 'fogmodifier'))
    if (fm) { fm.enabled = false; st.syncFogModifiersToWorld() }
    return null
  })
  reg('DestroyFogModifier', a => {
    if (st.fogModifiers.delete(hid(a[0], 'fogmodifier'))) st.syncFogModifiersToWorld()
    return null
  })
  reg('CustomVictoryBJ', a => {
    if (hid(a[0], 'player') === st.humanWcPlayer) { st.outcome = 'victory'; st.world.winner = 0 }
    return null
  })
  reg('CustomDefeatBJ', a => {
    if (hid(a[0], 'player') === st.humanWcPlayer) {
      const msg = str(a[1])
      // Maps like 《真·三国无双 V3.9d》 call CustomDefeatBJ(Player(1), "蜀國勝利了！...") to show an immediate victory dialog!
      const isWin = /胜利|勝利|获胜|獲勝|通关|通關|victory|\bwin\b/i.test(msg)
      st.outcome = isWin ? 'victory' : 'defeat'
      st.world.winner = isWin ? 0 : 1
      st.postMessage(msg)
    }
    return null
  })
  reg('RemovePlayer', () => null)
  reg('EndGame', () => null)

  // 9. Hashtable (`InitHashtable` + `GetHandleId` + `Save*/Load*` for advanced RPGs like 纵横天下 2.5!)
  reg('InitHashtable', () => {
    const id = st.allocId()
    st.hashtables.set(id, new Map())
    return makeJassHandle('hashtable', id)
  })
  reg('GetHandleId', a => isJassHandle(a[0]) ? a[0].id : 0)
  const htPut = (a: readonly JassValue[]) => {
    const ht = st.hashtables.get(hid(a[0], 'hashtable'))
    if (ht) ht.set(`${int(a[1])}:${int(a[2])}`, a[3] ?? null)
    return true
  }
  const htGet = (a: readonly JassValue[], def: JassValue): JassValue => {
    const ht = st.hashtables.get(hid(a[0], 'hashtable'))
    const k = `${int(a[1])}:${int(a[2])}`
    return ht && ht.has(k) ? ht.get(k)! : def
  }
  for (const fn of ['SaveInteger', 'SaveReal', 'SaveBoolean', 'SaveStr']) reg(fn, htPut)
  for (const fn of [
    'SavePlayerHandle', 'SaveWidgetHandle', 'SaveDestructableHandle', 'SaveItemHandle', 'SaveUnitHandle',
    'SaveAbilityHandle', 'SaveTimerHandle', 'SaveTriggerHandle', 'SaveTriggerConditionHandle',
    'SaveTriggerActionHandle', 'SaveTriggerEventHandle', 'SaveForceHandle', 'SaveGroupHandle',
    'SaveLocationHandle', 'SaveRectHandle', 'SaveBooleanExprHandle', 'SaveSoundHandle', 'SaveEffectHandle',
    'SaveDialogHandle', 'SaveButtonHandle', 'SaveQuestHandle', 'SaveTimerDialogHandle', 'SaveMultiboardHandle',
    'SaveTextTagHandle', 'SaveLightningHandle', 'SaveRegionHandle', 'SaveFogModifierHandle', 'SaveAgentHandle',
    'SaveMultiboardItemHandle', 'SaveLeaderboardHandle', 'SaveTrackableHandle', 'SaveQuestItemHandle',
    'SaveImageHandle', 'SaveUbersplatHandle', 'SaveFogStateHandle', 'SaveHashtableHandle',
    'SaveUnitPoolHandle', 'SaveItemPoolHandle', 'SaveDefeatConditionHandle',
  ]) reg(fn, htPut)
  reg('LoadInteger', a => int(htGet(a, 0)))
  reg('LoadReal', a => num(htGet(a, 0)))
  reg('LoadBoolean', a => bool(htGet(a, false)))
  reg('LoadStr', a => str(htGet(a, '')))
  for (const fn of [
    'LoadPlayerHandle', 'LoadWidgetHandle', 'LoadDestructableHandle', 'LoadItemHandle', 'LoadUnitHandle',
    'LoadAbilityHandle', 'LoadTimerHandle', 'LoadTriggerHandle', 'LoadTriggerConditionHandle',
    'LoadTriggerActionHandle', 'LoadTriggerEventHandle', 'LoadForceHandle', 'LoadGroupHandle',
    'LoadLocationHandle', 'LoadRectHandle', 'LoadBooleanExprHandle', 'LoadSoundHandle', 'LoadEffectHandle',
    'LoadDialogHandle', 'LoadButtonHandle', 'LoadQuestHandle', 'LoadTimerDialogHandle', 'LoadMultiboardHandle',
    'LoadTextTagHandle', 'LoadLightningHandle', 'LoadRegionHandle', 'LoadFogModifierHandle',
    'LoadMultiboardItemHandle', 'LoadLeaderboardHandle', 'LoadTrackableHandle', 'LoadQuestItemHandle',
    'LoadImageHandle', 'LoadUbersplatHandle', 'LoadFogStateHandle', 'LoadHashtableHandle',
    'LoadUnitPoolHandle', 'LoadItemPoolHandle', 'LoadDefeatConditionHandle',
  ]) reg(fn, a => htGet(a, null))
  reg('InitHashtableBJ', () => {
    const h = vm.natives.get('InitHashtable')!([], vm)
    vm.setGlobal('bj_lastCreatedHashtable', h, 'hashtable')
    return h
  })
  reg('GetLastCreatedHashtableBJ', () => vm.getGlobal('bj_lastCreatedHashtable'))
  reg('GetHandleIdBJ', a => vm.natives.get('GetHandleId')!(a, vm))
  // Blizzard.j Save*BJ(value, childKey, parentKey, table) / Load*BJ(childKey, parentKey, table)
  reg('SaveIntegerBJ', a => htPut([a[3], a[2], a[1], int(a[0])]))
  reg('SaveRealBJ', a => htPut([a[3], a[2], a[1], num(a[0])]))
  reg('SaveBooleanBJ', a => htPut([a[3], a[2], a[1], bool(a[0])]))
  reg('SaveStringBJ', a => htPut([a[3], a[2], a[1], str(a[0])]))
  for (const fn of [
    'SavePlayerHandleBJ', 'SaveWidgetHandleBJ', 'SaveDestructableHandleBJ', 'SaveItemHandleBJ', 'SaveUnitHandleBJ',
    'SaveAbilityHandleBJ', 'SaveTimerHandleBJ', 'SaveTriggerHandleBJ', 'SaveTriggerConditionHandleBJ',
    'SaveTriggerActionHandleBJ', 'SaveTriggerEventHandleBJ', 'SaveForceHandleBJ', 'SaveGroupHandleBJ',
    'SaveLocationHandleBJ', 'SaveRectHandleBJ', 'SaveBooleanExprHandleBJ', 'SaveSoundHandleBJ', 'SaveEffectHandleBJ',
    'SaveDialogHandleBJ', 'SaveButtonHandleBJ', 'SaveQuestHandleBJ', 'SaveTimerDialogHandleBJ', 'SaveMultiboardHandleBJ',
    'SaveTextTagHandleBJ', 'SaveLightningHandleBJ', 'SaveRegionHandleBJ', 'SaveFogModifierHandleBJ',
    'SaveMultiboardItemHandleBJ', 'SaveLeaderboardHandleBJ', 'SaveTrackableHandleBJ', 'SaveQuestItemHandleBJ',
    'SaveImageHandleBJ', 'SaveUbersplatHandleBJ', 'SaveUnitPoolHandleBJ', 'SaveItemPoolHandleBJ', 'SaveDefeatConditionHandleBJ',
  ]) reg(fn, a => htPut([a[3], a[2], a[1], a[0]]))
  reg('LoadIntegerBJ', a => int(htGet([a[2], a[1], a[0]], 0)))
  reg('LoadRealBJ', a => num(htGet([a[2], a[1], a[0]], 0)))
  reg('LoadBooleanBJ', a => bool(htGet([a[2], a[1], a[0]], false)))
  reg('LoadStringBJ', a => str(htGet([a[2], a[1], a[0]], '')))
  for (const fn of [
    'LoadPlayerHandleBJ', 'LoadWidgetHandleBJ', 'LoadDestructableHandleBJ', 'LoadItemHandleBJ', 'LoadUnitHandleBJ',
    'LoadAbilityHandleBJ', 'LoadTimerHandleBJ', 'LoadTriggerHandleBJ', 'LoadTriggerConditionHandleBJ',
    'LoadTriggerActionHandleBJ', 'LoadTriggerEventHandleBJ', 'LoadForceHandleBJ', 'LoadGroupHandleBJ',
    'LoadLocationHandleBJ', 'LoadRectHandleBJ', 'LoadBooleanExprHandleBJ', 'LoadSoundHandleBJ', 'LoadEffectHandleBJ',
    'LoadDialogHandleBJ', 'LoadButtonHandleBJ', 'LoadQuestHandleBJ', 'LoadTimerDialogHandleBJ', 'LoadMultiboardHandleBJ',
    'LoadTextTagHandleBJ', 'LoadLightningHandleBJ', 'LoadRegionHandleBJ', 'LoadFogModifierHandleBJ',
    'LoadMultiboardItemHandleBJ', 'LoadLeaderboardHandleBJ', 'LoadTrackableHandleBJ', 'LoadQuestItemHandleBJ',
    'LoadImageHandleBJ', 'LoadUbersplatHandleBJ', 'LoadUnitPoolHandleBJ', 'LoadItemPoolHandleBJ', 'LoadDefeatConditionHandleBJ',
  ]) reg(fn, a => htGet([a[2], a[1], a[0]], null))
  reg('HaveSavedValue', a => vm.natives.get('HaveSavedInteger')!([a[3], a[2], a[0]], vm))
  reg('FlushChildHashtableBJ', a => vm.natives.get('FlushChildHashtable')!([a[1], a[0]], vm))
  reg('FlushParentHashtableBJ', a => vm.natives.get('FlushParentHashtable')!(a, vm))
  reg('HaveSavedInteger', a => Boolean(st.hashtables.get(hid(a[0], 'hashtable'))?.has(`${int(a[1])}:${int(a[2])}`)))
  reg('HaveSavedReal', a => vm.natives.get('HaveSavedInteger')!(a, vm))
  reg('HaveSavedBoolean', a => vm.natives.get('HaveSavedInteger')!(a, vm))
  reg('HaveSavedString', a => vm.natives.get('HaveSavedInteger')!(a, vm))
  reg('HaveSavedHandle', a => vm.natives.get('HaveSavedInteger')!(a, vm))
  reg('FlushChildHashtable', a => {
    const ht = st.hashtables.get(hid(a[0], 'hashtable')), prefix = `${int(a[1])}:`
    if (ht) for (const k of [...ht.keys()]) if (k.startsWith(prefix)) ht.delete(k)
    return null
  })
  reg('FlushParentHashtable', a => { st.hashtables.get(hid(a[0], 'hashtable'))?.clear(); return null })

  // 9b. GameCache (`InitGameCache`, `Store*`, `GetStored*`, `HaveStored*`, `RestoreUnit*`, `Flush*`) & UnitPool / ItemPool
  reg('InitGameCache', a => {
    const name = str(a[0]) || 'default.w3v'
    const existing = st.gameCacheByName.get(name)
    if (existing && st.gameCaches.has(existing)) {
      const h = makeJassHandle('gamecache', existing)
      vm.setGlobal('bj_lastCreatedGameCache', h, 'gamecache')
      return h
    }
    const id = st.allocId()
    st.gameCaches.set(id, {
      name,
      ints: new Map(),
      reals: new Map(),
      bools: new Map(),
      strings: new Map(),
      units: new Map(),
    })
    st.gameCacheByName.set(name, id)
    const h = makeJassHandle('gamecache', id)
    vm.setGlobal('bj_lastCreatedGameCache', h, 'gamecache')
    return h
  })
  reg('SaveGameCache', () => {
    st.gameCachesDirty = true
    return true
  })
  reg('ReloadGameCachesFromDisk', () => {
    st.hydrateSavedPersistence()
    return true
  })
  reg('GetLastCreatedGameCacheBJ', () => vm.getGlobal('bj_lastCreatedGameCache'))
  const gcKey = (mission: JassValue, key: JassValue) => `${str(mission)}\u0000${str(key)}`
  reg('StoreInteger', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.ints.set(gcKey(a[1], a[2]), int(a[3])); return null })
  reg('StoreIntegerBJ', a => vm.natives.get('StoreInteger')!([a[3], a[2], a[1], a[0]], vm))
  reg('StoreReal', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.reals.set(gcKey(a[1], a[2]), num(a[3])); return null })
  reg('StoreRealBJ', a => vm.natives.get('StoreReal')!([a[3], a[2], a[1], a[0]], vm))
  reg('StoreBoolean', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.bools.set(gcKey(a[1], a[2]), bool(a[3])); return null })
  reg('StoreBooleanBJ', a => vm.natives.get('StoreBoolean')!([a[3], a[2], a[1], a[0]], vm))
  reg('StoreString', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.strings.set(gcKey(a[1], a[2]), str(a[3])); return true })
  reg('StoreStringBJ', a => { vm.natives.get('StoreString')!([a[3], a[2], a[1], a[0]], vm); return null })
  reg('StoreUnit', a => {
    const gc = st.gameCaches.get(hid(a[0], 'gamecache')), u = actorOf(a[3])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!gc || !u || !ext) return false
    gc.units.set(gcKey(a[1], a[2]), {
      rawcode: ext.rawcode,
      level: ext.level,
      xp: ext.xp,
      str: ext.str,
      agi: ext.agi,
      int: ext.int,
      hpPct: u.maxHp > 0 ? u.hp / u.maxHp : 1,
      mpPct: u.maxEnergy > 0 ? u.energy / u.maxEnergy : 1,
      abilities: [...ext.abilities.entries()],
      items: ext.items.map(id => (id != null ? st.items.get(id)?.rawcode : undefined)).filter((x): x is string => Boolean(x)),
    })
    return true
  })
  reg('StoreUnitBJ', a => vm.natives.get('StoreUnit')!([a[3], a[2], a[1], a[0]], vm))
  reg('GetStoredInteger', a => st.gameCaches.get(hid(a[0], 'gamecache'))?.ints.get(gcKey(a[1], a[2])) ?? 0)
  reg('GetStoredIntegerBJ', a => vm.natives.get('GetStoredInteger')!([a[2], a[1], a[0]], vm))
  reg('GetStoredReal', a => st.gameCaches.get(hid(a[0], 'gamecache'))?.reals.get(gcKey(a[1], a[2])) ?? 0)
  reg('GetStoredRealBJ', a => vm.natives.get('GetStoredReal')!([a[2], a[1], a[0]], vm))
  reg('GetStoredBoolean', a => st.gameCaches.get(hid(a[0], 'gamecache'))?.bools.get(gcKey(a[1], a[2])) ?? false)
  reg('GetStoredBooleanBJ', a => vm.natives.get('GetStoredBoolean')!([a[2], a[1], a[0]], vm))
  reg('GetStoredString', a => st.gameCaches.get(hid(a[0], 'gamecache'))?.strings.get(gcKey(a[1], a[2])) ?? '')
  reg('GetStoredStringBJ', a => vm.natives.get('GetStoredString')!([a[2], a[1], a[0]], vm))
  reg('HaveStoredInteger', a => Boolean(st.gameCaches.get(hid(a[0], 'gamecache'))?.ints.has(gcKey(a[1], a[2]))))
  reg('HaveStoredReal', a => Boolean(st.gameCaches.get(hid(a[0], 'gamecache'))?.reals.has(gcKey(a[1], a[2]))))
  reg('HaveStoredBoolean', a => Boolean(st.gameCaches.get(hid(a[0], 'gamecache'))?.bools.has(gcKey(a[1], a[2]))))
  reg('HaveStoredString', a => Boolean(st.gameCaches.get(hid(a[0], 'gamecache'))?.strings.has(gcKey(a[1], a[2]))))
  reg('HaveStoredUnit', a => Boolean(st.gameCaches.get(hid(a[0], 'gamecache'))?.units.has(gcKey(a[1], a[2]))))
  reg('RestoreUnit', a => {
    const snap = st.gameCaches.get(hid(a[0], 'gamecache'))?.units.get(gcKey(a[1], a[2]))
    if (!snap) return null
    const p = hid(a[3], 'player')
    const u = st.spawnUnit(p >= 0 ? p : 0, snap.rawcode, num(a[4]), num(a[5]), num(a[6], 270))
    const ext = st.unitExtras.get(u.id)
    if (ext) {
      if (snap.level > ext.level) st.setHeroLevel(u, snap.level)
      ext.xp = snap.xp
      ext.str = snap.str; ext.agi = snap.agi; ext.int = snap.int
      for (const [ab, rk] of snap.abilities) ext.abilities.set(ab, rk)
      for (const itemCode of snap.items) {
        const it = st.createItem(itemCode, st.toWc3X(u.x), st.toWc3Y(u.y))
        st.giveItemToActor(u, it)
      }
      st.recomputeUnitCombatDeltas(u, ext)
      u.hp = Math.max(1, Math.round(u.maxHp * snap.hpPct))
      u.energy = Math.round(u.maxEnergy * snap.mpPct)
    }
    const h = makeJassHandle('unit', u.id)
    vm.setGlobal('bj_lastLoadedUnit', h, 'unit')
    return h
  })
  reg('RestoreUnitLocFacingAngleBJ', a => {
    const loc = st.locations.get(hid(a[4], 'location')) ?? {x: 0, y: 0}
    return vm.natives.get('RestoreUnit')!([a[2], a[1], a[0], a[3], loc.x, loc.y, a[5]], vm)
  })
  reg('FlushGameCache', a => {
    const gc = st.gameCaches.get(hid(a[0], 'gamecache'))
    if (gc) { gc.ints.clear(); gc.reals.clear(); gc.bools.clear(); gc.strings.clear(); gc.units.clear() }
    return null
  })
  reg('FlushStoredMission', a => {
    const gc = st.gameCaches.get(hid(a[0], 'gamecache')), prefix = `${str(a[1])}\u0000`
    if (gc) {
      for (const m of [gc.ints, gc.reals, gc.bools, gc.strings, gc.units]) {
        for (const k of [...m.keys()]) if (k.startsWith(prefix)) m.delete(k)
      }
    }
    return null
  })
  reg('FlushStoredInteger', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.ints.delete(gcKey(a[1], a[2])); return null })
  reg('FlushStoredReal', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.reals.delete(gcKey(a[1], a[2])); return null })
  reg('FlushStoredBoolean', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.bools.delete(gcKey(a[1], a[2])); return null })
  reg('FlushStoredString', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.strings.delete(gcKey(a[1], a[2])); return null })
  reg('FlushStoredUnit', a => { st.gameCaches.get(hid(a[0], 'gamecache'))?.units.delete(gcKey(a[1], a[2])); return null })

  // UnitPool & ItemPool
  const pickWeightedCode = (pool: {code: string, weight: number}[] | undefined): string | undefined => {
    if (!pool || !pool.length) return undefined
    const total = pool.reduce((s, e) => s + Math.max(0.01, e.weight), 0)
    let r = st.randReal(0, total)
    for (const e of pool) {
      r -= Math.max(0.01, e.weight)
      if (r <= 0) return e.code
    }
    return pool[pool.length - 1]?.code
  }
  reg('CreateUnitPool', () => { const id = st.allocId(); st.unitPools.set(id, []); return makeJassHandle('unitpool', id) })
  reg('DestroyUnitPool', a => { st.unitPools.delete(hid(a[0], 'unitpool')); return null })
  reg('UnitPoolAddUnitType', a => {
    st.unitPools.get(hid(a[0], 'unitpool'))?.push({code: st.decodeRawcode(a[1]), weight: Math.max(0.01, num(a[2], 1))})
    return null
  })
  reg('UnitPoolRemoveUnitType', a => {
    const p = st.unitPools.get(hid(a[0], 'unitpool')), code = st.decodeRawcode(a[1])
    if (p) for (let i = p.length - 1; i >= 0; i--) if (p[i].code === code) p.splice(i, 1)
    return null
  })
  reg('PlaceRandomUnit', a => {
    const code = pickWeightedCode(st.unitPools.get(hid(a[0], 'unitpool')))
    if (!code) return null
    const u = st.spawnUnit(Math.max(0, hid(a[1], 'player')), code, num(a[2]), num(a[3]), num(a[4], 270))
    return makeJassHandle('unit', u.id)
  })
  reg('CreateItemPool', () => { const id = st.allocId(); st.itemPools.set(id, []); return makeJassHandle('itempool', id) })
  reg('DestroyItemPool', a => { st.itemPools.delete(hid(a[0], 'itempool')); return null })
  reg('ItemPoolAddItemType', a => {
    st.itemPools.get(hid(a[0], 'itempool'))?.push({code: st.decodeRawcode(a[1]), weight: Math.max(0.01, num(a[2], 1))})
    return null
  })
  reg('ItemPoolRemoveItemType', a => {
    const p = st.itemPools.get(hid(a[0], 'itempool')), code = st.decodeRawcode(a[1])
    if (p) for (let i = p.length - 1; i >= 0; i--) if (p[i].code === code) p.splice(i, 1)
    return null
  })
  reg('PlaceRandomItem', a => {
    const code = pickWeightedCode(st.itemPools.get(hid(a[0], 'itempool')))
    if (!code) return null
    const it = st.createItem(code, num(a[1]), num(a[2]))
    return makeJassHandle('item', it.id)
  })

  // 10. Visual FX (`AddSpecialEffect*`), Lightning Beams (`AddLightning*`), Weather & Sound
  reg('AddSpecialEffect', a => {
    const fx = st.emitScriptSpecialEffect(str(a[0]), st.toWorldX(num(a[1])), st.toWorldY(num(a[2])))
    const h = makeJassHandle('effect', fx.id)
    vm.setGlobal('bj_lastCreatedEffect', h, 'effect')
    return h
  })
  reg('AddSpecialEffectLoc', a => {
    const loc = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    const fx = st.emitScriptSpecialEffect(str(a[0]), st.toWorldX(loc.x), st.toWorldY(loc.y))
    const h = makeJassHandle('effect', fx.id)
    vm.setGlobal('bj_lastCreatedEffect', h, 'effect')
    return h
  })
  reg('AddSpecialEffectLocBJ', a => vm.natives.get('AddSpecialEffectLoc')!([a[1], a[0]], vm))
  reg('AddSpecialEffectTarget', a => {
    const u = actorOf(a[1])
    const fx = st.emitScriptSpecialEffect(str(a[0]), u?.x ?? 0, u?.y ?? 0, u)
    const h = makeJassHandle('effect', fx.id)
    vm.setGlobal('bj_lastCreatedEffect', h, 'effect')
    return h
  })
  reg('AddSpecialEffectTargetUnitBJ', a => vm.natives.get('AddSpecialEffectTarget')!([a[2], a[1], a[0]], vm))
  reg('GetLastCreatedEffectBJ', () => vm.getGlobal('bj_lastCreatedEffect'))
  reg('DestroyEffect', a => {
    const id = hid(a[0], 'effect')
    const fx = st.specialEffects.get(id)
    if (fx) { fx.destroyed = true; st.specialEffects.delete(id) }
    return null
  })
  reg('DestroyEffectBJ', a => vm.natives.get('DestroyEffect')!(a, vm))
  const createLightning = (code: string, wx1: number, wy1: number, wz1: number, wx2: number, wy2: number, wz2: number): JassHandle => {
    const id = st.allocId()
    const ln = {
      id,
      code: code || 'CLPB',
      x1: st.toWorldX(wx1),
      y1: st.toWorldY(wy1),
      z1: wz1,
      x2: st.toWorldX(wx2),
      y2: st.toWorldY(wy2),
      z2: wz2,
      r: 1, g: 1, b: 1, a: 1,
    }
    st.lightnings.set(id, ln)
    st.emitLightningPulse(ln)
    const h = makeJassHandle('lightning', id)
    vm.setGlobal('bj_lastCreatedLightning', h, 'lightning')
    return h
  }
  reg('AddLightning', a => createLightning(str(a[0]), num(a[2]), num(a[3]), 0, num(a[4]), num(a[5]), 0))
  reg('AddLightningEx', a => createLightning(str(a[0]), num(a[2]), num(a[3]), num(a[4]), num(a[5]), num(a[6]), num(a[7])))
  reg('AddLightningLoc', a => {
    const l1 = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    const l2 = st.locations.get(hid(a[2], 'location')) ?? {x: 0, y: 0}
    return createLightning(str(a[0]), l1.x, l1.y, 0, l2.x, l2.y, 0)
  })
  reg('GetLastCreatedLightningBJ', () => vm.getGlobal('bj_lastCreatedLightning'))
  reg('MoveLightning', a => {
    const ln = st.lightnings.get(hid(a[0], 'lightning'))
    if (ln) {
      ln.x1 = st.toWorldX(num(a[2])); ln.y1 = st.toWorldY(num(a[3]))
      ln.x2 = st.toWorldX(num(a[4])); ln.y2 = st.toWorldY(num(a[5]))
    }
    return true
  })
  reg('MoveLightningEx', a => {
    const ln = st.lightnings.get(hid(a[0], 'lightning'))
    if (ln) {
      ln.x1 = st.toWorldX(num(a[2])); ln.y1 = st.toWorldY(num(a[3])); ln.z1 = num(a[4])
      ln.x2 = st.toWorldX(num(a[5])); ln.y2 = st.toWorldY(num(a[6])); ln.z2 = num(a[7])
    }
    return true
  })
  reg('MoveLightningLoc', a => {
    const l1 = st.locations.get(hid(a[1], 'location')), l2 = st.locations.get(hid(a[2], 'location'))
    if (!l1 || !l2) return false
    return vm.natives.get('MoveLightning')!([a[0], true, l1.x, l1.y, l2.x, l2.y], vm)
  })
  reg('SetLightningColor', a => {
    const ln = st.lightnings.get(hid(a[0], 'lightning'))
    if (ln) { ln.r = num(a[1], 1); ln.g = num(a[2], 1); ln.b = num(a[3], 1); ln.a = num(a[4], 1) }
    return true
  })
  reg('GetLightningColorR', a => st.lightnings.get(hid(a[0], 'lightning'))?.r ?? 1)
  reg('GetLightningColorG', a => st.lightnings.get(hid(a[0], 'lightning'))?.g ?? 1)
  reg('GetLightningColorB', a => st.lightnings.get(hid(a[0], 'lightning'))?.b ?? 1)
  reg('GetLightningColorA', a => st.lightnings.get(hid(a[0], 'lightning'))?.a ?? 1)
  reg('DestroyLightning', a => {
    const id = hid(a[0], 'lightning')
    const ln = st.lightnings.get(id)
    if (ln) { ln.destroyed = true; st.lightnings.delete(id) }
    return true
  })
  reg('DestroyLightningBJ', a => vm.natives.get('DestroyLightning')!(a, vm))
  reg('AddWeatherEffect', () => makeJassHandle('weathereffect', st.allocId()))
  reg('AddWeatherEffectSaveLast', () => {
    const h = makeJassHandle('weathereffect', st.allocId())
    vm.setGlobal('bj_lastCreatedWeatherEffect', h, 'weathereffect')
    return h
  })
  reg('GetLastCreatedWeatherEffect', () => vm.getGlobal('bj_lastCreatedWeatherEffect'))
  reg('RemoveWeatherEffectBJ', () => null)
  reg('EnableWeatherEffect', () => null)
  reg('CreateSound', a => {
    const id = st.allocId()
    st.sounds.set(id, {path: str(a[0]), durationMs: 1500, volume: 1, pitch: 1, playing: false})
    return makeJassHandle('sound', id)
  })
  reg('CreateSoundFromLabel', a => {
    const id = st.allocId()
    const lbl = str(a[0])
    const labelMap: Readonly<Record<string, string>> = {
      Rescue: 'Sound\\Interface\\Rescue.wav',
      QuestNew: 'Sound\\Interface\\QuestNew.wav',
      QuestUpdate: 'Sound\\Interface\\QuestLog.wav',
      QuestCompleted: 'Sound\\Interface\\QuestCompleted.wav',
      QuestFailed: 'Sound\\Interface\\QuestFailed.wav',
      Hint: 'Sound\\Interface\\Hint.wav',
      SecretFound: 'Sound\\Interface\\SecretFound.wav',
      ItemReward: 'Sound\\Interface\\ItemReceived.wav',
      Warning: 'Sound\\Interface\\Warning.wav',
    }
    st.sounds.set(id, {path: labelMap[lbl] ?? lbl, durationMs: 1500, volume: 1, pitch: 1, playing: false})
    return makeJassHandle('sound', id)
  })
  reg('CreateMIDISound', a => {
    const id = st.allocId()
    st.sounds.set(id, {path: str(a[0]), durationMs: 1500, volume: 1, pitch: 1, playing: false})
    return makeJassHandle('sound', id)
  })
  reg('GetSoundDuration', a => st.sounds.get(hid(a[0], 'sound'))?.durationMs ?? 1500)
  reg('GetSoundDurationBJ', a => (st.sounds.get(hid(a[0], 'sound'))?.durationMs ?? 1500) / 1000)
  reg('GetSoundFileDuration', () => 1500)
  reg('SetSoundDuration', a => {
    const s = st.sounds.get(hid(a[0], 'sound'))
    if (s) s.durationMs = Math.max(100, int(a[1], 1500))
    return null
  })
  reg('SetSoundVolume', a => {
    const s = st.sounds.get(hid(a[0], 'sound'))
    if (s) s.volume = Math.max(0, Math.min(1, int(a[1], 127) / 127))
    return null
  })
  reg('SetSoundVolumeBJ', a => {
    const s = st.sounds.get(hid(a[0], 'sound'))
    if (s) s.volume = Math.max(0, Math.min(1, num(a[1], 100) / 100))
    return null
  })
  reg('SetSoundPitch', a => {
    const s = st.sounds.get(hid(a[0], 'sound'))
    if (s) s.pitch = Math.max(0.5, Math.min(2.0, num(a[1], 1)))
    return null
  })
  reg('StartSound', a => {
    const s = st.sounds.get(hid(a[0], 'sound'))
    if (s) {
      s.playing = true
      st.emitUgcSound(s.path, s.volume, s.pitch)
    }
    vm.setGlobal('bj_lastPlayedSound', a[0] ?? null, 'sound')
    return null
  })
  reg('PlaySoundBJ', a => vm.natives.get('StartSound')!(a, vm))
  reg('PlaySound', a => {
    const p = str(a[0])
    if (p) st.emitUgcSound(p, 1, 1)
    return null
  })
  reg('PlaySoundOnUnitBJ', a => {
    const s = st.sounds.get(hid(a[0], 'sound')), u = actorOf(a[2])
    if (s) {
      s.volume = Math.max(0, Math.min(1, num(a[1], 100) / 100))
      s.playing = true
      st.emitUgcSound(s.path, s.volume, s.pitch, u ? st.toWc3X(u.x) : undefined, u ? st.toWc3Y(u.y) : undefined)
    }
    vm.setGlobal('bj_lastPlayedSound', a[0] ?? null, 'sound')
    return null
  })
  reg('PlaySoundAtPointBJ', a => {
    const s = st.sounds.get(hid(a[0], 'sound')), l = st.locations.get(hid(a[2], 'location'))
    if (s) {
      s.volume = Math.max(0, Math.min(1, num(a[1], 100) / 100))
      s.playing = true
      st.emitUgcSound(s.path, s.volume, s.pitch, l?.x, l?.y)
    }
    vm.setGlobal('bj_lastPlayedSound', a[0] ?? null, 'sound')
    return null
  })
  reg('StopSound', a => {
    const s = st.sounds.get(hid(a[0], 'sound'))
    if (s) s.playing = false
    return null
  })
  reg('StopSoundBJ', a => vm.natives.get('StopSound')!([a[0], false, a[1]], vm))
  reg('GetLastPlayedSound', () => vm.getGlobal('bj_lastPlayedSound'))
  const setUgcMusic = (raw: string): null => {
    const trimmed = raw.trim()
    if (trimmed) st.activeSoundtrack = trimmed
    return null
  }
  const stopUgcMusic = (): null => {
    if (st.activeSoundtrack !== undefined) st.activeSoundtrack = '__stop__'
    return null
  }
  reg('PlayMusic', a => setUgcMusic(str(a[0])))
  reg('PlayMusicBJ', a => setUgcMusic(str(a[0])))
  reg('PlayMusicEx', a => setUgcMusic(str(a[0])))
  reg('PlayMusicExBJ', a => setUgcMusic(str(a[0])))
  reg('PlayThematicMusic', a => setUgcMusic(str(a[0])))
  reg('PlayThematicMusicBJ', a => setUgcMusic(str(a[0])))
  reg('PlayThematicMusicEx', a => setUgcMusic(str(a[0])))
  reg('PlayThematicMusicExBJ', a => setUgcMusic(str(a[0])))
  reg('SetMapMusic', a => setUgcMusic(str(a[0])))
  reg('SetMapMusicBJ', a => setUgcMusic(str(a[0])))
  reg('SetMapMusicIndexedBJ', a => setUgcMusic(str(a[0])))
  reg('SetMapMusicRandomBJ', a => setUgcMusic(str(a[0])))
  reg('StopMusic', () => stopUgcMusic())
  reg('StopMusicBJ', () => stopUgcMusic())
  reg('ClearMapMusic', () => stopUgcMusic())
  reg('ClearMapMusicBJ', () => stopUgcMusic())
  reg('EndThematicMusic', () => stopUgcMusic())
  reg('EndThematicMusicBJ', () => stopUgcMusic())

  // Extended common.j & Blizzard.j APIs for advanced RPG maps (e.g. 守卫剑阁·纵横天下 2.5)
  reg('ExecuteFunc', a => { const fn = str(a[0]); if (fn) vm.spawnAction(fn, vm.currentContext, st.world.tick); return null })
  reg('SetUnitUserData', a => { const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined; if (ext) ext.userData = int(a[1]); return null })
  reg('GetUnitUserData', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.userData ?? 0) : 0 })
  reg('SetWidgetLife', a => {
    if (isJassHandle(a[0], 'item')) { const it = st.items.get(a[0].id); if (it) it.life = Math.max(0, num(a[1])); return null }
    if (isJassHandle(a[0], 'destructable')) { return vm.natives.get('SetDestructableLife')!(a, vm) }
    const u = actorOf(a[0])
    if (u) u.hp = Math.max(0, Math.min(u.maxHp, num(a[1])))
    return null
  })
  reg('UnitDamagePoint', a => {
    const locId = st.allocId()
    st.locations.set(locId, {x: num(a[3]), y: num(a[4])})
    const res = vm.natives.get('UnitDamagePointLoc')!([a[0], a[1], a[2], makeJassHandle('location', locId), a[5]], vm)
    st.locations.delete(locId)
    return res
  })
  const castDummySpell = (
    caster: ReturnType<typeof actorOf>,
    targetUnit?: ReturnType<typeof actorOf>,
    targetPos?: {x: number, y: number},
    oid = 0,
  ): boolean => {
    if (!caster || caster.hp <= 0) return false
    const ext = st.unitExtras.get(caster.id)
    if (!ext) return false
    let chosenCode = ''
    let chosenRank = 1
    for (const [code, rank] of ext.abilities) {
      if (code === 'Aloc' || code === 'Avul' || code === 'AInv' || rank <= 0) continue
      chosenCode = code
      chosenRank = rank
      break
    }
    if (!chosenCode) return false
    st.scriptSpellEffects++
    const lvStats = st.resolveAbilityStats(chosenCode, chosenRank)
    const baseCode = lvStats.baseCode
    const defBuff = DEFAULT_SPELL_BUFF_CODES[baseCode]
    const buffCode = lvStats.buffId || defBuff?.code
    const buffDur = lvStats.durationSec && lvStats.durationSec > 0 ? lvStats.durationSec : 8
    if (oid === 852069 || baseCode === 'Aivs') {
      const tgt = targetUnit ?? caster
      tgt.fieldCloakTicks = Math.max(tgt.fieldCloakTicks, Math.round(buffDur * HZ))
      st.applyUnitBuff(tgt, buffCode || 'Bivs', buffDur, false)
      st.world.emitSpell(caster, 'Aivs', tgt, buffDur, 36, tgt, 'cast', tgt)
      return true
    }
    if (oid === 852101 || baseCode === 'Ablo' || baseCode === 'ACbl') {
      const tgt = targetUnit ?? caster
      tgt.stimTicks = Math.max(tgt.stimTicks, Math.round(buffDur * HZ))
      st.addTempBuff(tgt, 'dummy:bloodlust', buffDur, {speedMul: 1.25, atkBonus: 12 * chosenRank}, buffCode || 'Bblo', false)
      st.world.emitSpell(caster, 'Ablo', tgt, buffDur, 36, tgt, 'cast', tgt)
      return true
    }
    if (oid === 852106 || oid === 852211 || baseCode === 'Aens' || baseCode === 'ACen' || baseCode === 'Aweb') {
      const tgt = targetUnit
      if (tgt && !D[tgt.kind].building) {
        st.applyAirGroundPull(tgt, buffDur > 0 ? buffDur : 8, buffCode || (baseCode === 'Aweb' ? 'Bweb' : 'Bens'))
        st.world.emitSpell(caster, 'Aens', tgt, 3, 32, tgt, 'cast', {x: caster.x, y: caster.y})
      }
      return true
    }
    if (oid === 852144 || baseCode === 'Acyc' || baseCode === 'ACcy' || baseCode === 'AIcy') {
      const tgt = targetUnit
      if (tgt && !D[tgt.kind].building) {
        st.applyCycloneLift(tgt, buffDur > 0 ? buffDur : 5, buffCode || 'Bcyc')
        st.world.emitSpell(caster, 'Acyc', tgt, 4, 36, tgt, 'cast', {x: caster.x, y: caster.y})
      }
      return true
    }
    if (oid === 852586 || baseCode === 'ANef') {
      st.addTempBuff(caster, 'dummy:ANef', 30, {hpBonus: 350 * chosenRank, atkBonus: 35 * chosenRank, armorBonus: 5}, buffCode, false)
      st.world.emitSpell(caster, 'AEme', caster, 1.2, 48, caster, 'cast', caster)
      return true
    }
    if (oid === 852221 || baseCode === 'AUdd') {
      const center = targetPos ?? {x: caster.x, y: caster.y}
      const rad = Math.max(135, Math.min(360, (lvStats.area ?? 300) * WORLD_SCALE))
      st.world.emitSpell(caster, 'AUdd', center, 25, rad, undefined, 'cast', center)
      st.onSpawnField?.({
        casterId: caster.id,
        x: center.x,
        y: center.y,
        radius: rad,
        dps: 25 * chosenRank,
        pctMaxHpPerSec: 0.04,
        untilTick: st.world.tick + 25 * HZ,
      })
      return true
    }
    if (baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw' || baseCode === 'AChv' || baseCode === 'Ainf' || baseCode === 'AUfu' || baseCode === 'Arej' || baseCode === 'ACrj') {
      const tgt = targetUnit && st.world.isAlly(caster.team, targetUnit.team) ? targetUnit : (targetUnit ?? caster)
      if (baseCode === 'Ainf' || baseCode === 'AUfu') {
        st.addTempBuff(tgt, 'dummy:' + baseCode, buffDur, {armorBonus: lvStats.dataB ?? (3 + 2 * chosenRank)}, buffCode || 'Binf', false)
      } else {
        tgt.hp = Math.min(tgt.maxHp, tgt.hp + (lvStats.dataA && lvStats.dataA > 5 ? lvStats.dataA : 100 * chosenRank))
        if (buffCode) st.applyUnitBuff(tgt, buffCode, buffDur, false)
      }
      st.world.emitSpell(caster, 'AHhb', tgt, 0.7, 36, tgt, 'hit', tgt)
      return true
    }
    // Generic custom buff carrier dummy (`abuf` defined on dummy's ability targeting an ally!)
    if (buffCode && targetUnit && st.world.isAlly(caster.team, targetUnit.team)) {
      st.applyUnitBuff(targetUnit, buffCode, buffDur, false)
      st.world.emitSpell(caster, 'AHds', targetUnit, 0.8, 36, targetUnit, 'cast', targetUnit)
      return true
    }

    // Directional wave / laser beam / impale dummy orders (852218 Carrion Swarm, 852125 Shockwave, 852555 Impale)
    const isWave = Boolean(
      targetPos && (
        oid === 852218 || oid === 852219 || oid === 852125 || oid === 852255 || oid === 852555 ||
        baseCode === 'AUcs' || baseCode === 'AOsh' || baseCode === 'AUim' || baseCode === 'ANbf'
      ),
    )
    if (isWave && targetPos) {
      const dx = targetPos.x - caster.x, dy = targetPos.y - caster.y
      const len = detHypot(dx, dy)
      const ux = len > 1 ? dx / len : 1, uy = len > 1 ? dy / len : 0
      const reach = 270
      const halfWidth = Math.max(48, Math.min(96, ((lvStats.area ?? 120) * WORLD_SCALE)))
      const endPt = {x: caster.x + ux * reach, y: caster.y + uy * reach}
      const waveDmg = Math.max(100 + 50 * (chosenRank - 1), lvStats.dataA && lvStats.dataA > 5 ? lvStats.dataA : 100)
      const isImpale = oid === 852555 || baseCode === 'AUim'
      const waveVfx = isImpale ? 'AUim' : baseCode === 'AUcs' ? 'AUcs' : 'AOsh'
      st.world.emitSpell(caster, waveVfx, endPt, 0.7, halfWidth, undefined, 'cast', {x: caster.x, y: caster.y})
      for (const foe of st.world.actors.slice()) {
        if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || !st.world.isEnemy(caster.team, foe.team)) continue
        const rx = foe.x - caster.x, ry = foe.y - caster.y
        const along = rx * ux + ry * uy
        if (along < -24 || along > reach + 24) continue
        const perp = Math.abs(rx * uy - ry * ux)
        if (perp <= halfWidth + D[foe.kind].r) {
          if (isImpale && !D[foe.kind].building) {
            foe.rootTicks = Math.max(foe.rootTicks, Math.round(1.8 * HZ))
            st.applyUnitBuff(foe, buffCode || 'BUim', 1.8, true)
          }
          vm.natives.get('UnitDamageTarget')!([makeJassHandle('unit', caster.id), makeJassHandle('unit', foe.id), waveDmg], vm)
        }
      }
      return true
    }

    const isStomp = oid === 852096 || oid === 852127 || oid === 852128 || baseCode === 'Awrg' || baseCode === 'Awrs' || baseCode === 'AHtc' || baseCode === 'AOws'
    const dmg = isStomp
      ? Math.max(70 + 55 * (chosenRank - 1), lvStats.dataA && lvStats.dataA > 5 ? lvStats.dataA : 70)
      : Math.max(80 * chosenRank, (lvStats.dataA && lvStats.dataA > 5 ? lvStats.dataA : 110 * chosenRank))
    if (targetUnit && st.world.isEnemy(caster.team, targetUnit.team) && !isStomp && (lvStats.area ?? 0) <= 0) {
      if (oid === 852095 || oid === 852252 || baseCode === 'AHtb' || baseCode === 'ACtb') {
        targetUnit.rootTicks = Math.max(targetUnit.rootTicks, Math.round(1.8 * HZ))
        st.applyUnitBuff(targetUnit, buffCode || 'BPSE', 1.8, true)
        st.world.emitSpell(caster, 'AHtb', targetUnit, 0.55, 28, targetUnit, 'cast', {x: caster.x, y: caster.y})
      } else if (oid === 852186 || baseCode === 'Acri' || baseCode === 'Acrs') {
        targetUnit.slowTicks = Math.max(targetUnit.slowTicks, 4 * HZ)
        st.applyUnitBuff(targetUnit, buffCode || 'Bcri', 4, true)
        st.world.emitSpell(caster, 'Acri', targetUnit, 0.7, 32, targetUnit, 'cast', {x: caster.x, y: caster.y})
      } else if (oid === 852226 || baseCode === 'AUfn') {
        targetUnit.slowTicks = Math.max(targetUnit.slowTicks, 3 * HZ)
        st.applyUnitBuff(targetUnit, buffCode || 'Bfro', 3, true)
        st.world.emitSpell(caster, 'AUfn', targetUnit, 0.65, 36, targetUnit, 'cast', {x: caster.x, y: caster.y})
      } else {
        if (buffCode) st.applyUnitBuff(targetUnit, buffCode, buffDur, true)
        st.world.emitSpell(caster, 'AOcl', targetUnit, 0.5, 32, targetUnit, 'cast', {x: caster.x, y: caster.y})
      }
      vm.natives.get('UnitDamageTarget')!([makeJassHandle('unit', caster.id), makeJassHandle('unit', targetUnit.id), dmg], vm)
      return true
    }
    const center = targetPos ?? (targetUnit ? {x: targetUnit.x, y: targetUnit.y} : {x: caster.x, y: caster.y})
    const rad = Math.max(96, Math.min(360, (lvStats.area ?? 220) * WORLD_SCALE))
    const aoeVfx = oid === 852200 ? 'Auco' : oid === 852588 ? 'ANht' : (baseCode === 'Awrg' || baseCode === 'AUfn' ? 'AUfn' : 'AHtc')
    st.world.emitSpell(caster, aoeVfx, center, 1.0, rad, undefined, 'cast', center)
    for (const foe of st.world.actors.slice()) {
      if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || !st.world.isEnemy(caster.team, foe.team)) continue
      if (detHypot(foe.x - center.x, foe.y - center.y) <= rad) {
        if (isStomp && !D[foe.kind].building) {
          foe.rootTicks = Math.max(foe.rootTicks, 2 * HZ)
          st.applyUnitBuff(foe, buffCode || 'BPSE', 2, true)
        } else if (buffCode) {
          st.applyUnitBuff(foe, buffCode, buffDur, true)
        }
        vm.natives.get('UnitDamageTarget')!([makeJassHandle('unit', caster.id), makeJassHandle('unit', foe.id), dmg], vm)
      }
    }
    return true
  }
  const orderIdToName = (oid: number): string => {
    if (oid === 851983 || oid === 851971) return 'attack'
    if (oid === 851990) return 'patrol'
    if (oid === 851993) return 'holdposition'
    if (oid === 851972) return 'stop'
    return 'move'
  }
  reg('IssueImmediateOrderById', a => {
    const oid = int(a[1])
    if (oid >= 852000) return castDummySpell(actorOf(a[0]), undefined, undefined, oid)
    return vm.natives.get('IssueImmediateOrder')!([a[0], orderIdToName(oid)], vm)
  })
  reg('IssuePointOrderById', a => {
    const oid = int(a[1]), u = actorOf(a[0]), wx = num(a[2]), wy = num(a[3])
    if (oid >= 852000) return castDummySpell(u, undefined, {x: st.toWorldX(wx), y: st.toWorldY(wy)}, oid)
    return issuePoint(u, orderIdToName(oid), wx, wy)
  })
  reg('IssuePointOrderByIdLoc', a => {
    const oid = int(a[1]), u = actorOf(a[0]), l = st.locations.get(hid(a[2], 'location'))
    if (!l) return false
    if (oid >= 852000) return castDummySpell(u, undefined, {x: st.toWorldX(l.x), y: st.toWorldY(l.y)}, oid)
    return issuePoint(u, orderIdToName(oid), l.x, l.y)
  })
  reg('IssueTargetOrderById', a => {
    const oid = int(a[1])
    if (oid >= 852000) return castDummySpell(actorOf(a[0]), actorOf(a[2]), undefined, oid)
    return vm.natives.get('IssueTargetOrder')!([a[0], orderIdToName(oid), a[2]], vm)
  })
  reg('UnitUseItem', a => {
    const u = actorOf(a[0]), it = st.items.get(hid(a[1], 'item'))
    if (u && it) {
      st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_USE_ITEM, JASS_EVENT.UNIT_USE_ITEM, {
        triggerUnitId: u.id,
        manipulatedItemId: it.id,
      })
      return true
    }
    return false
  })
  reg('UnitUseItemPoint', a => {
    const u = actorOf(a[0]), it = st.items.get(hid(a[1], 'item'))
    if (u && it) {
      const targetLoc = {x: st.toWorldX(num(a[2])), y: st.toWorldY(num(a[3]))}
      st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_USE_ITEM, JASS_EVENT.UNIT_USE_ITEM, {
        triggerUnitId: u.id,
        manipulatedItemId: it.id,
        spellTargetLoc: targetLoc,
      })
      return true
    }
    return false
  })
  reg('UnitUseItemPointLoc', a => {
    const loc = st.locations.get(hid(a[2], 'location')) ?? {x: 0, y: 0}
    return vm.natives.get('UnitUseItemPoint')!([a[0], a[1], loc.x, loc.y], vm)
  })
  reg('UnitUseItemTarget', a => {
    const u = actorOf(a[0]), it = st.items.get(hid(a[1], 'item'))
    if (u && it) {
      const tgtU = isJassHandle(a[2], 'unit') ? actorOf(a[2]) : undefined
      const tgtD = isJassHandle(a[2], 'destructable') ? a[2].id : undefined
      st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_USE_ITEM, JASS_EVENT.UNIT_USE_ITEM, {
        triggerUnitId: u.id,
        manipulatedItemId: it.id,
        spellTargetUnitId: tgtU?.id,
        spellTargetDestructableId: tgtD,
      })
      return true
    }
    return false
  })
  reg('UnitRemoveItemFromSlot', a => vm.natives.get('UnitRemoveItemFromSlotSwapped')!([int(a[1]) + 1, a[0]], vm))
  reg('UnitDropItemPointLoc', a => {
    const u = actorOf(a[0]), it = st.items.get(hid(a[1], 'item')), l = st.locations.get(hid(a[2], 'location'))
    if (u && it) {
      vm.natives.get('UnitRemoveItem')!([a[0], a[1]], vm)
      if (l) { it.x = st.toWorldX(l.x); it.y = st.toWorldY(l.y) }
      return true
    }
    return false
  })
  reg('UnitResetCooldown', a => { const u = actorOf(a[0]); if (u) u.abilityCds.clear(); return null })
  reg('RemoveSavedInteger', a => { st.hashtables.get(hid(a[0], 'hashtable'))?.delete(`${int(a[1])}:${int(a[2])}`); return null })
  reg('RemoveSavedReal', a => vm.natives.get('RemoveSavedInteger')!(a, vm))
  reg('RemoveSavedBoolean', a => vm.natives.get('RemoveSavedInteger')!(a, vm))
  reg('RemoveSavedString', a => vm.natives.get('RemoveSavedInteger')!(a, vm))
  reg('RemoveSavedHandle', a => vm.natives.get('RemoveSavedInteger')!(a, vm))
  reg('GroupAddGroup', a => {
    const src = st.groups.get(hid(a[0], 'group')), dst = st.groups.get(hid(a[1], 'group'))
    if (src && dst) for (const id of src) dst.add(id)
    return null
  })
  reg('ForceEnumPlayers', a => {
    const f = st.forces.get(hid(a[0], 'force'))
    if (f) {
      f.clear()
      for (let p = 0; p < 16; p++) if (evalFilterPlayer(a[1], p)) f.add(p)
    }
    return null
  })
  reg('ForceEnumAllies', a => {
    const f = st.forces.get(hid(a[0], 'force')), baseP = hid(a[1], 'player')
    if (f && baseP >= 0) {
      f.clear()
      const bt = st.wc3ToTeam(baseP)
      for (let p = 0; p < 16; p++) {
        if (st.world.isAlly(bt, st.wc3ToTeam(p)) && evalFilterPlayer(a[2], p)) f.add(p)
      }
    }
    return null
  })
  reg('ForceRemovePlayer', a => { st.forces.get(hid(a[0], 'force'))?.delete(hid(a[1], 'player')); return null })
  reg('CreateQuestItem', a => {
    const id = st.allocId()
    st.questItems.set(id, {questId: hid(a[0], 'quest'), description: '', completed: false})
    const h = makeJassHandle('questitem', id)
    vm.setGlobal('bj_lastCreatedQuestItem', h, 'questitem')
    return h
  })
  reg('CreateQuestItemBJ', a => {
    const id = st.allocId()
    st.questItems.set(id, {questId: hid(a[0], 'quest'), description: str(a[1]), completed: false})
    const h = makeJassHandle('questitem', id)
    vm.setGlobal('bj_lastCreatedQuestItem', h, 'questitem')
    return h
  })
  reg('QuestItemSetDescription', a => {
    const qi = st.questItems.get(hid(a[0], 'questitem'))
    if (qi) qi.description = str(a[1])
    return null
  })
  reg('QuestItemSetCompleted', a => {
    const qi = st.questItems.get(hid(a[0], 'questitem'))
    if (qi) qi.completed = bool(a[1])
    return null
  })
  reg('IsQuestItemCompleted', a => Boolean(st.questItems.get(hid(a[0], 'questitem'))?.completed))
  reg('IsQuestCompleted', a => Boolean(st.quests.get(hid(a[0], 'quest'))?.completed))
  reg('GetLastCreatedQuestBJ', () => vm.getGlobal('bj_lastCreatedQuest'))
  reg('GetLastCreatedQuestItemBJ', () => vm.getGlobal('bj_lastCreatedQuestItem'))
  reg('QuestSetFailed', a => { const q = st.quests.get(hid(a[0], 'quest')); if (q) q.failed = bool(a[1]); return null })
  reg('SetUnitFacingTimed', a => vm.natives.get('SetUnitFacing')!([a[0], a[1]], vm))
  reg('SetUnitScale', a => { const u = actorOf(a[0]); if (u) u.scale = Math.max(0.35, Math.min(3.5, num(a[1], 1))); return null })
  reg('SetUnitMoveSpeed', a => {
    const u = actorOf(a[0])
    if (u && isWc3Kind(u.kind)) {
      const baseSpd = WC3_UNIT_SPECS[u.kind].speed
      if (baseSpd > 0) u.speedBonus = Math.max(0.25, Math.min(3.0, (num(a[1], 270) * WORLD_SCALE) / baseSpd))
    }
    return null
  })
  reg('SetTextTagPosBJ', a => {
    const loc = st.locations.get(hid(a[1], 'location'))
    if (loc) vm.natives.get('SetTextTagPos')!([a[0], loc.x, loc.y, a[2]], vm)
    return null
  })
  reg('SetTextTagPosUnitBJ', a => {
    const u = actorOf(a[1])
    if (u) vm.natives.get('SetTextTagPos')!([a[0], st.toWc3X(u.x), st.toWc3Y(u.y), a[2]], vm)
    return null
  })
  reg('SetTextTagVisibility', a => { const tt = st.textTags.get(hid(a[0], 'texttag')); if (tt) tt.visible = bool(a[1]); return null })
  reg('DestroyTextTag', a => { st.textTags.delete(hid(a[0], 'texttag')); return null })
  reg('DestroyTimerDialog', a => { st.timerDialogs.delete(hid(a[0], 'timerdialog')); return null })
  reg('RemoveRect', a => { st.rects.delete(hid(a[0], 'rect')); return null })
  const makeDestructableHandle = (code: string, wx: number, wy: number, dead: boolean): JassHandle => {
    const inst = st.createDestructable(code, wx, wy, dead)
    const h = makeJassHandle('destructable', inst.id)
    vm.setGlobal('bj_lastCreatedDestructable', h, 'destructable')
    return h
  }
  reg('CreateDestructable', a => makeDestructableHandle(st.decodeRawcode(a[0]), num(a[1]), num(a[2]), false))
  reg('CreateDestructableZ', a => makeDestructableHandle(st.decodeRawcode(a[0]), num(a[1]), num(a[2]), false))
  reg('CreateDeadDestructable', a => makeDestructableHandle(st.decodeRawcode(a[0]), num(a[1]), num(a[2]), true))
  reg('CreateDeadDestructableZ', a => makeDestructableHandle(st.decodeRawcode(a[0]), num(a[1]), num(a[2]), true))
  reg('GetLastCreatedDestructable', () => vm.getGlobal('bj_lastCreatedDestructable'))
  reg('GetLocalizedHotkey', a => str(a[0]))

  reg('KillDestructable', a => { st.killDestructable(hid(a[0], 'destructable')); return null })
  reg('RemoveDestructable', a => { st.removeDestructable(hid(a[0], 'destructable')); return null })
  reg('DestructableRestoreLife', a => {
    st.restoreDestructable(hid(a[0], 'destructable'), num(a[1], 100))
    return null
  })
  reg('UnitRemoveType', a => {
    const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined
    if (ext) ext.addedUnitTypes.delete(int(a[1]))
    return true
  })

  reg('InitBlizzard', () => {
    initBlizzardGlobals(vm, st)
    return null
  })

  // 11. Reforged Skin Creators, Leaderboards, Waygates, Building/Tech Events & Complete Blizzard.j Wrappers
  reg('BlzCreateUnitWithSkin', a => vm.natives.get('CreateUnit')!([a[0], a[1], a[2], a[3], a[4]], vm))
  reg('BlzCreateItemWithSkin', a => vm.natives.get('CreateItem')!([a[0], a[1], a[2]], vm))
  reg('BlzCreateDestructableWithSkin', a => vm.natives.get('CreateDestructable')!([a[0], a[1], a[2], a[3], a[4], a[5]], vm))
  reg('BlzCreateDestructableZWithSkin', a => vm.natives.get('CreateDestructableZ')!([a[0], a[1], a[2], a[3], a[4], a[5], a[6]], vm))
  reg('BlzCreateDeadDestructableWithSkin', a => vm.natives.get('CreateDeadDestructable')!([a[0], a[1], a[2], a[3], a[4], a[5]], vm))
  reg('BlzCreateDeadDestructableZWithSkin', a => vm.natives.get('CreateDeadDestructableZ')!([a[0], a[1], a[2], a[3], a[4], a[5], a[6]], vm))
  reg('CreateDestructableLoc', a => {
    const loc = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    return vm.natives.get('CreateDestructable')!([a[0], loc.x, loc.y, a[2], a[3], a[4]], vm)
  })
  reg('CreateDeadDestructableLocBJ', a => {
    const loc = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    return vm.natives.get('CreateDeadDestructable')!([a[0], loc.x, loc.y, a[2], a[3], a[4]], vm)
  })
  reg('IsDestructableAliveBJ', a => {
    const d = st.destructables.get(hid(a[0], 'destructable'))
    return Boolean(d && !d.dead && d.life > 0)
  })
  reg('IsDestructableDeadBJ', a => !bool(vm.natives.get('IsDestructableAliveBJ')!(a, vm)))
  reg('ShowDestructableBJ', a => vm.natives.get('ShowDestructable')!([a[1], a[0]], vm))
  reg('SetDestructableInvulnerableBJ', a => vm.natives.get('SetDestructableInvulnerable')!([a[0], a[1]], vm))
  reg('SetDestructableAnimationBJ', a => vm.natives.get('SetDestructableAnimation')!([a[0], a[1]], vm))

  // ReplaceUnitBJ & Construction / Training / Upgrade / Research Event Getters
  reg('ReplaceUnitBJ', a => {
    const u = actorOf(a[0])
    if (!u) return null
    const next = st.replaceUnit(u, st.decodeRawcode(a[1]), int(a[2], 3))
    return makeJassHandle('unit', next.id)
  })
  reg('GetLastReplacedUnitBJ', () => vm.getGlobal('bj_lastReplacedUnit'))
  reg('GetLastRestoredUnitBJ', () => vm.getGlobal('bj_lastLoadedUnit'))
  reg('GetResearched', () => vm.currentContext.researchedTechId ?? 0)
  reg('GetConstructedStructure', () => unitHandle(st.findActor(vm.currentContext.constructedUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetConstructingStructure', () => unitHandle(st.findActor(vm.currentContext.constructedUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetCancelledStructure', () => unitHandle(st.findActor(vm.currentContext.constructedUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetTrainedUnit', () => unitHandle(st.findActor(vm.currentContext.trainedUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetTrainedUnitType', () => vm.currentContext.trainedUnitTypeId ?? 0)
  reg('GetBuyingUnit', () => unitHandle(st.findActor(vm.currentContext.buyingUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetOrderedUnit', () => unitHandle(st.findActor(vm.currentContext.orderedUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetEventTargetUnit', () => unitHandle(st.findActor(vm.currentContext.eventTargetUnitId ?? vm.currentContext.orderTargetUnitId ?? -1)))
  reg('GetTransportUnit', () => unitHandle(st.findActor(vm.currentContext.transportUnitId ?? -1)))
  reg('GetLoadedUnit', () => unitHandle(st.findActor(vm.currentContext.loadedUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetLoadedUnitBJ', () => vm.natives.get('GetLoadedUnit')!([], vm))
  reg('IsUnitLoaded', a => st.transportOf.has(hid(a[0], 'unit')))
  reg('IsUnitLoadedBJ', a => st.transportOf.has(hid(a[0], 'unit')))
  reg('IsUnitInTransport', a => {
    const uid = hid(a[0], 'unit'), tid = hid(a[1], 'unit')
    return uid > 0 && tid > 0 && st.transportOf.get(uid) === tid
  })
  reg('IsUnitInTransportBJ', a => vm.natives.get('IsUnitInTransport')!(a, vm))
  reg('UnitSetConstructionProgress', a => {
    const uid = hid(a[0], 'unit')
    if (uid > 0) st.setProductionTaskProgress(uid, 'construct', int(a[1]))
    return null
  })
  reg('UnitSetUpgradeProgress', a => {
    const uid = hid(a[0], 'unit')
    if (uid > 0) st.setProductionTaskProgress(uid, 'upgrade', int(a[1]))
    return null
  })
  reg('GetTimeOfDay', () => st.timeOfDay)
  reg('SetTimeOfDay', a => {
    st.timeOfDay = ((num(a[0]) % 24) + 24) % 24
    return null
  })
  reg('GetFloatGameState', a => int(a[0]) === 2 ? st.timeOfDay : 0)
  reg('SetFloatGameState', a => {
    if (int(a[0]) === 2) st.timeOfDay = ((num(a[1]) % 24) + 24) % 24
    return null
  })
  reg('GetTimeOfDayScale', () => st.timeOfDayScale)
  reg('SetTimeOfDayScale', a => {
    st.timeOfDayScale = Math.max(0, num(a[0], 1))
    return null
  })
  reg('GetTimeOfDayScalePercentBJ', () => st.timeOfDayScale * 100)
  reg('SetTimeOfDayScalePercentBJ', a => {
    st.timeOfDayScale = Math.max(0, num(a[0], 100) / 100)
    return null
  })
  reg('UseTimeOfDayBJ', a => {
    st.timeOfDayActive = bool(a[0])
    return null
  })
  reg('SuspendTimeOfDay', a => {
    st.timeOfDayActive = !bool(a[0])
    return null
  })
  reg('SuspendTimeOfDayBJ', a => vm.natives.get('SuspendTimeOfDay')!(a, vm))

  // Waygates
  reg('WaygateSetDestination', a => {
    const uid = hid(a[0], 'unit')
    if (uid > 0) {
      const prev = st.waygates.get(uid)
      st.waygates.set(uid, {wx: num(a[1]), wy: num(a[2]), active: prev?.active ?? true})
    }
    return null
  })
  reg('WaygateSetDestinationLocBJ', a => {
    const loc = st.locations.get(hid(a[1], 'location'))
    return loc ? vm.natives.get('WaygateSetDestination')!([a[0], loc.x, loc.y], vm) : null
  })
  reg('WaygateGetDestinationX', a => st.waygates.get(hid(a[0], 'unit'))?.wx ?? 0)
  reg('WaygateGetDestinationY', a => st.waygates.get(hid(a[0], 'unit'))?.wy ?? 0)
  reg('WaygateGetDestinationLocBJ', a => {
    const wg = st.waygates.get(hid(a[0], 'unit'))
    return makeLoc(wg?.wx ?? 0, wg?.wy ?? 0)
  })
  reg('WaygateActivate', a => {
    const uid = hid(a[0], 'unit'), act = bool(a[1])
    if (uid > 0) {
      const prev = st.waygates.get(uid)
      if (prev) prev.active = act
      else st.waygates.set(uid, {wx: 0, wy: 0, active: act})
    }
    return null
  })
  reg('WaygateActivateBJ', a => vm.natives.get('WaygateActivate')!([a[1], a[0]], vm))
  reg('WaygateIsActive', a => Boolean(st.waygates.get(hid(a[0], 'unit'))?.active))
  reg('WaygateIsActiveBJ', a => vm.natives.get('WaygateIsActive')!(a, vm))

  // Classic Leaderboard (`common.j` + `Blizzard.j`)
  reg('CreateLeaderboard', () => {
    const id = st.allocId()
    st.leaderboards.set(id, {id, title: '', displayed: false, items: []})
    return makeJassHandle('leaderboard', id)
  })
  reg('CreateLeaderboardBJ', a => {
    const h = vm.natives.get('CreateLeaderboard')!([], vm) as JassHandle
    const lb = st.leaderboards.get(h.id)!
    lb.title = str(a[1])
    lb.displayed = true
    const f = st.forces.get(hid(a[0], 'force'))
    if (f) {
      for (const pid of f) st.playerLeaderboards.set(pid, lb.id)
    } else {
      st.playerLeaderboards.set(st.humanWcPlayer, lb.id)
    }
    vm.setGlobal('bj_lastCreatedLeaderboard', h, 'leaderboard')
    return h
  })
  reg('GetLastCreatedLeaderboard', () => vm.getGlobal('bj_lastCreatedLeaderboard'))
  reg('DestroyLeaderboard', a => {
    const id = hid(a[0], 'leaderboard')
    st.leaderboards.delete(id)
    for (const [p, lid] of [...st.playerLeaderboards.entries()]) {
      if (lid === id) st.playerLeaderboards.delete(p)
    }
    return null
  })
  reg('DestroyLeaderboardBJ', a => vm.natives.get('DestroyLeaderboard')!(a, vm))
  reg('LeaderboardDisplay', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard'))
    if (lb) lb.displayed = bool(a[1])
    return null
  })
  reg('LeaderboardDisplayBJ', a => vm.natives.get('LeaderboardDisplay')!([a[1], a[0]], vm))
  reg('LeaderboardSetLabel', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard'))
    if (lb) lb.title = str(a[1])
    return null
  })
  reg('LeaderboardSetLabelBJ', a => vm.natives.get('LeaderboardSetLabel')!(a, vm))
  reg('LeaderboardSetLabelColor', () => null)
  reg('LeaderboardSetLabelColorBJ', () => null)
  reg('LeaderboardSetValueColor', () => null)
  reg('LeaderboardSetStyle', () => null)
  reg('LeaderboardClear', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard'))
    if (lb) lb.items.length = 0
    return null
  })
  reg('LeaderboardAddItem', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard'))
    const label = str(a[1]), val = int(a[2]), p = hid(a[3], 'player')
    if (lb && p >= 0) {
      const existing = lb.items.find(it => it.wcPlayer === p)
      if (existing) { existing.label = label; existing.value = val }
      else lb.items.push({wcPlayer: p, label, value: val, showLabel: true, showValue: true})
    }
    return null
  })
  reg('LeaderboardAddItemBJ', a => vm.natives.get('LeaderboardAddItem')!([a[1], a[2], a[3], a[0]], vm))
  reg('LeaderboardRemoveItem', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), idx = int(a[1])
    if (lb && idx >= 0 && idx < lb.items.length) lb.items.splice(idx, 1)
    return null
  })
  reg('LeaderboardRemovePlayerItem', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), p = hid(a[1], 'player')
    if (lb) {
      const idx = lb.items.findIndex(it => it.wcPlayer === p)
      if (idx >= 0) lb.items.splice(idx, 1)
    }
    return null
  })
  reg('LeaderboardRemovePlayerItemBJ', a => vm.natives.get('LeaderboardRemovePlayerItem')!([a[1], a[0]], vm))
  reg('LeaderboardGetPlayerIndex', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), p = hid(a[1], 'player')
    return lb ? lb.items.findIndex(it => it.wcPlayer === p) : -1
  })
  reg('LeaderboardGetPlayerIndexBJ', a => {
    const idx = int(vm.natives.get('LeaderboardGetPlayerIndex')!([a[1], a[0]], vm))
    return idx >= 0 ? idx + 1 : 0
  })
  reg('LeaderboardHasPlayerItem', a => int(vm.natives.get('LeaderboardGetPlayerIndex')!(a, vm)) >= 0)
  reg('LeaderboardHasPlayerItemBJ', a => vm.natives.get('LeaderboardHasPlayerItem')!([a[0], a[1]], vm))
  reg('LeaderboardGetItemCount', a => st.leaderboards.get(hid(a[0], 'leaderboard'))?.items.length ?? 0)
  reg('LeaderboardGetIndexedPlayerBJ', a => {
    const pos = int(a[0]) - 1, lb = st.leaderboards.get(hid(a[1], 'leaderboard'))
    const p = lb?.items[pos]?.wcPlayer ?? 0
    return makeJassHandle('player', Math.max(0, p))
  })
  reg('LeaderboardSetItemValue', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), idx = int(a[1])
    if (lb && lb.items[idx]) lb.items[idx].value = int(a[2])
    return null
  })
  reg('LeaderboardSetPlayerItemValueBJ', a => {
    const p = hid(a[0], 'player'), lb = st.leaderboards.get(hid(a[1], 'leaderboard'))
    const it = lb?.items.find(x => x.wcPlayer === p)
    if (it) it.value = int(a[2])
    return null
  })
  reg('LeaderboardSetItemLabel', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), idx = int(a[1])
    if (lb && lb.items[idx]) lb.items[idx].label = str(a[2])
    return null
  })
  reg('LeaderboardSetPlayerItemLabelBJ', a => {
    const p = hid(a[0], 'player'), lb = st.leaderboards.get(hid(a[1], 'leaderboard'))
    const it = lb?.items.find(x => x.wcPlayer === p)
    if (it) it.label = str(a[2])
    return null
  })
  reg('LeaderboardSetItemStyle', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), idx = int(a[1])
    if (lb && lb.items[idx]) {
      lb.items[idx].showLabel = bool(a[2])
      lb.items[idx].showValue = bool(a[3])
    }
    return null
  })
  reg('LeaderboardSetPlayerItemStyleBJ', a => {
    const p = hid(a[0], 'player'), lb = st.leaderboards.get(hid(a[1], 'leaderboard'))
    const it = lb?.items.find(x => x.wcPlayer === p)
    if (it) { it.showLabel = bool(a[2]); it.showValue = bool(a[3]) }
    return null
  })
  reg('LeaderboardSetItemLabelColor', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), idx = int(a[1])
    if (lb && lb.items[idx]) lb.items[idx].color = `rgb(${int(a[2], 255)},${int(a[3], 255)},${int(a[4], 255)})`
    return null
  })
  reg('LeaderboardSetPlayerItemLabelColorBJ', a => {
    const p = hid(a[0], 'player'), lb = st.leaderboards.get(hid(a[1], 'leaderboard'))
    const it = lb?.items.find(x => x.wcPlayer === p)
    if (it) {
      const r = Math.round((num(a[2], 100) * 255) / 100)
      const g = Math.round((num(a[3], 100) * 255) / 100)
      const b = Math.round((num(a[4], 100) * 255) / 100)
      it.color = `rgb(${r},${g},${b})`
    }
    return null
  })
  reg('LeaderboardSetItemValueColor', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), idx = int(a[1])
    if (lb && lb.items[idx]) lb.items[idx].valueColor = `rgb(${int(a[2], 255)},${int(a[3], 255)},${int(a[4], 255)})`
    return null
  })
  reg('LeaderboardSetPlayerItemValueColorBJ', a => {
    const p = hid(a[0], 'player'), lb = st.leaderboards.get(hid(a[1], 'leaderboard'))
    const it = lb?.items.find(x => x.wcPlayer === p)
    if (it) {
      const r = Math.round((num(a[2], 100) * 255) / 100)
      const g = Math.round((num(a[3], 100) * 255) / 100)
      const b = Math.round((num(a[4], 100) * 255) / 100)
      it.valueColor = `rgb(${r},${g},${b})`
    }
    return null
  })
  reg('LeaderboardSortItemsByValue', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), asc = bool(a[1])
    if (lb) lb.items.sort((x, y) => asc ? x.value - y.value : y.value - x.value)
    return null
  })
  reg('LeaderboardSortItemsByPlayer', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), asc = bool(a[1])
    if (lb) lb.items.sort((x, y) => asc ? x.wcPlayer - y.wcPlayer : y.wcPlayer - x.wcPlayer)
    return null
  })
  reg('LeaderboardSortItemsByLabel', a => {
    const lb = st.leaderboards.get(hid(a[0], 'leaderboard')), asc = bool(a[1])
    if (lb) lb.items.sort((x, y) => asc ? x.label.localeCompare(y.label) : y.label.localeCompare(x.label))
    return null
  })
  reg('LeaderboardSortItemsBJ', a => {
    const sortType = int(a[1])
    if (sortType === 1) return vm.natives.get('LeaderboardSortItemsByPlayer')!([a[0], a[2]], vm)
    if (sortType === 2) return vm.natives.get('LeaderboardSortItemsByLabel')!([a[0], a[2]], vm)
    return vm.natives.get('LeaderboardSortItemsByValue')!([a[0], a[2]], vm)
  })
  reg('PlayerSetLeaderboard', a => {
    const p = hid(a[0], 'player'), lbId = hid(a[1], 'leaderboard')
    if (p >= 0 && lbId > 0) st.playerLeaderboards.set(p, lbId)
    return null
  })
  reg('PlayerSetLeaderboardBJ', a => vm.natives.get('PlayerSetLeaderboard')!([a[1], a[0]], vm))
  reg('PlayerGetLeaderboard', a => {
    const id = st.playerLeaderboards.get(hid(a[0], 'player'))
    return id && st.leaderboards.has(id) ? makeJassHandle('leaderboard', id) : null
  })
  reg('PlayerGetLeaderboardBJ', a => vm.natives.get('PlayerGetLeaderboard')!(a, vm))

  // Rects, Locations, Tech, Group/Force Helpers & Cinematics
  reg('MoveRectTo', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    if (r) {
      const hw = (r.maxX - r.minX) * 0.5, hh = (r.maxY - r.minY) * 0.5
      const cx = num(a[1]), cy = num(a[2])
      r.minX = cx - hw; r.maxX = cx + hw
      r.minY = cy - hh; r.maxY = cy + hh
    }
    return null
  })
  reg('MoveRectToLoc', a => {
    const l = st.locations.get(hid(a[1], 'location'))
    return l ? vm.natives.get('MoveRectTo')!([a[0], l.x, l.y], vm) : null
  })
  reg('OffsetLocation', a => {
    const l = st.locations.get(hid(a[0], 'location')) ?? {x: 0, y: 0}
    return makeLoc(l.x + num(a[1]), l.y + num(a[2]))
  })
  reg('RectContainsItem', a => {
    const itemFirst = isJassHandle(a[0], 'item')
    const it = st.items.get(hid(itemFirst ? a[0] : a[1], 'item'))
    const r = st.rects.get(hid(itemFirst ? a[1] : a[0], 'rect'))
    return Boolean(it && r && it.holderActorId === undefined && !it.removed && st.rectContainsWorld(r, it.x, it.y))
  })
  reg('RandomItemInRectBJ', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    if (!r) return null
    const pool = [...st.items.values()].filter(it =>
      it.holderActorId === undefined && !it.removed && st.rectContainsWorld(r, it.x, it.y) && evalFilterItem(a[1], it.id),
    )
    if (!pool.length) return null
    return makeJassHandle('item', pool[st.randInt(0, pool.length - 1)].id)
  })
  reg('RandomItemInRectSimpleBJ', a => vm.natives.get('RandomItemInRectBJ')!([a[0], null], vm))
  reg('SetPlayerUnitAvailableBJ', a => {
    const code = st.decodeRawcode(a[0]), allowed = bool(a[1]), p = hid(a[2], 'player')
    if (p >= 0) st.setPlayerTechMax(p, code, allowed ? -1 : 0)
    return null
  })
  reg('ReducePlayerTechMaxAllowed', a => {
    const p = hid(a[0], 'player'), code = st.decodeRawcode(a[1]), limit = int(a[2])
    if (p >= 0) {
      const cur = st.getPlayerTechMax(p, code)
      if (cur < 0 || cur > limit) st.setPlayerTechMax(p, code, limit)
    }
    return null
  })
  reg('SetPlayerAllianceBJ', a => {
    const p1 = hid(a[0], 'player'), kind = int(a[1]), flag = bool(a[2]), p2 = hid(a[3], 'player')
    return vm.natives.get('SetPlayerAlliance')!([makeJassHandle('player', p1), makeJassHandle('player', p2), kind, flag], vm)
  })
  reg('GetPlayerRace', () => 1)
  reg('GetPlayerStartLocation', a => Math.max(0, hid(a[0], 'player')))
  reg('GetPlayerStartLocationLoc', a => {
    const s = st.playerStarts.get(hid(a[0], 'player')) ?? {wx: 0, wy: 0}
    return makeLoc(s.wx, s.wy)
  })
  reg('GetPlayerStructureCount', a => {
    const team = st.wc3ToTeam(hid(a[0], 'player'))
    let c = 0
    for (const u of st.world.actorsForTeam(team)) {
      if (u.hp > 0 && !u.hidden && !u.resource && (D[u.kind].building || (u.ugcRawcode && st.payload.units[u.ugcRawcode]?.isBuilding))) c++
    }
    return c
  })
  reg('GetPlayersByMapControl', a => {
    const ctrl = int(a[0]), id = st.allocId(), set = new Set<number>()
    for (let p = 0; p < 12; p++) {
      if ((st.playerControllers.get(p) ?? 1) === ctrl) set.add(p)
    }
    st.forces.set(id, set)
    return makeJassHandle('force', id)
  })
  reg('ForceAddPlayerSimple', a => vm.natives.get('ForceAddPlayer')!([a[1], a[0]], vm))
  reg('ForceRemovePlayerSimple', a => vm.natives.get('ForceRemovePlayer')!([a[1], a[0]], vm))
  reg('GroupAddUnitSimple', a => vm.natives.get('GroupAddUnit')!([a[1], a[0]], vm))
  reg('GroupRemoveUnitSimple', a => vm.natives.get('GroupRemoveUnit')!([a[1], a[0]], vm))
  reg('GetUnitsOfPlayerAll', a => {
    const team = st.wc3ToTeam(hid(a[0], 'player'))
    return makeGroupMatching(u => u.team === team, null)
  })
  reg('IsUnitGroupDeadBJ', a => {
    const wantDestroy = Boolean(vm.getGlobal('bj_wantDestroyGroup'))
    vm.setGlobal('bj_wantDestroyGroup', false, 'boolean')
    const g = st.groups.get(hid(a[0], 'group'))
    let allDead = true
    if (g) {
      for (const uid of g) {
        const u = st.findActor(uid)
        if (u && u.hp > 0) { allDead = false; break }
      }
    }
    if (wantDestroy) st.groups.delete(hid(a[0], 'group'))
    return allDead
  })
  reg('IssuePointOrderLocBJ', a => vm.natives.get('IssuePointOrderLoc')!(a, vm))
  reg('IssueTargetOrderBJ', a => vm.natives.get('IssueTargetOrder')!(a, vm))
  reg('IssueImmediateOrderBJ', a => vm.natives.get('IssueImmediateOrder')!(a, vm))
  reg('GroupPointOrder', a => {
    const g = st.groups.get(hid(a[0], 'group')), ord = str(a[1]), wx = num(a[2]), wy = num(a[3])
    if (!g) return false
    for (const uid of [...g]) issuePoint(st.findActor(uid), ord, wx, wy)
    return true
  })
  reg('GroupPointOrderLoc', a => {
    const l = st.locations.get(hid(a[2], 'location'))
    return l ? vm.natives.get('GroupPointOrder')!([a[0], a[1], l.x, l.y], vm) : false
  })
  reg('GroupPointOrderLocBJ', a => vm.natives.get('GroupPointOrderLoc')!(a, vm))
  reg('GroupTargetOrder', a => {
    const g = st.groups.get(hid(a[0], 'group')), ord = str(a[1])
    if (!g) return false
    for (const uid of [...g]) vm.natives.get('IssueTargetOrder')!([makeJassHandle('unit', uid), ord, a[2]], vm)
    return true
  })
  reg('GroupTargetOrderBJ', a => vm.natives.get('GroupTargetOrder')!(a, vm))
  reg('GroupImmediateOrder', a => {
    const g = st.groups.get(hid(a[0], 'group')), ord = str(a[1])
    if (!g) return false
    for (const uid of [...g]) vm.natives.get('IssueImmediateOrder')!([makeJassHandle('unit', uid), ord], vm)
    return true
  })
  reg('GroupImmediateOrderBJ', a => vm.natives.get('GroupImmediateOrder')!(a, vm))

  // Unit / Hero / Item / String / Camera / UI Helpers
  reg('StringIdentity', a => str(a[0]))
  reg('UnitId', a => {
    const s = str(a[0]).trim()
    if (s.length === 4) return fourccToInt(s)
    const lower = s.toLowerCase()
    for (const [code, sp] of Object.entries(st.payload.units)) {
      if (sp.name?.toLowerCase() === lower) return fourccToInt(code)
    }
    return 0
  })
  reg('String2UnitIdBJ', a => vm.natives.get('UnitId')!(a, vm))
  reg('String2OrderIdBJ', a => vm.natives.get('OrderId')!(a, vm))
  reg('OrderId2StringBJ', a => vm.natives.get('OrderId2String')!(a, vm))
  reg('GetRandomDirectionDeg', () => st.randReal(0, 360))
  reg('GetRandomPercentageBJ', () => st.randReal(0, 100))
  reg('PauseUnitBJ', a => vm.natives.get('PauseUnit')!([a[1], a[0]], vm))
  reg('IsUnitHiddenBJ', a => Boolean(actorOf(a[0])?.hidden))
  reg('SetUnitExploded', a => {
    const u = actorOf(a[0])
    if (u && bool(a[1])) u.fatalDeathType = 'blast'
    return null
  })
  reg('SetUnitExplodedBJ', a => vm.natives.get('SetUnitExploded')!(a, vm))
  reg('ExplodeUnitBJ', a => {
    vm.natives.get('SetUnitExploded')!([a[0], true], vm)
    return vm.natives.get('KillUnit')!([a[0]], vm)
  })
  reg('GetHeroXP', a => {
    const u = actorOf(a[0])
    return u ? (st.unitExtras.get(u.id)?.xp ?? 0) : 0
  })
  reg('SetHeroXP', a => {
    const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined
    if (u && ext && u.hero) {
      const targetXp = Math.max(0, int(a[1]))
      if (targetXp > ext.xp) st.grantHeroXp(u, targetXp - ext.xp)
      else ext.xp = targetXp
    }
    return null
  })
  reg('ModifyHeroSkillPoints', a => {
    const u = actorOf(a[0]), method = int(a[1]), val = int(a[2])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!ext) return false
    const next = method === 0 ? ext.skillPoints + val : method === 1 ? ext.skillPoints - val : val
    ext.skillPoints = Math.max(0, next)
    return true
  })
  reg('GetUnitFoodUsed', a => {
    const u = actorOf(a[0])
    if (!u) return 0
    return (u.ugcRawcode ? st.payload.units[u.ugcRawcode]?.foodCost : undefined) ?? (u.hero ? 5 : 0)
  })
  reg('GetUnitFoodMade', () => 0)
  reg('GetUnitTurnSpeed', () => 0.6)
  reg('GetUnitDefaultTurnSpeed', () => 0.6)
  reg('SetUnitTurnSpeed', () => null)
  reg('SetUnitTurnSpeedBJ', () => null)
  reg('GetUnitDefaultPropWindowBJ', () => 60)
  reg('SetUnitAcquireRangeBJ', a => vm.natives.get('SetUnitAcquireRange')!(a, vm))
  reg('SetUnitFlyHeightBJ', a => vm.natives.get('SetUnitFlyHeight')!(a, vm))
  reg('SetUnitScalePercent', a => vm.natives.get('SetUnitScale')!([a[0], num(a[1], 100) / 100], vm))
  reg('SetUnitFacingToFaceLocTimed', a => {
    const u = actorOf(a[0]), loc = st.locations.get(hid(a[1], 'location'))
    if (u && loc) {
      const angDeg = (detAtan2(loc.y - st.toWc3Y(u.y), loc.x - st.toWc3X(u.x)) * 180) / DET_PI
      u.angle = u.hullAngle = st.toWorldAngle(angDeg)
    }
    return null
  })
  reg('UnitRemoveBuffBJ', a => vm.natives.get('UnitRemoveAbility')!([a[1], a[0]], vm))
  reg('UnitRemoveBuffsExBJ', a => {
    const polarity = int(a[0]), u = actorOf(a[2])
    if (u) st.removeUnitBuffs(u, polarity !== 1, polarity !== 0)
    return null
  })
  reg('GetItemLoc', a => {
    const it = st.items.get(hid(a[0], 'item'))
    return it ? makeLoc(st.toWc3X(it.x), st.toWc3Y(it.y)) : makeLoc(0, 0)
  })
  reg('SetItemLifeBJ', a => {
    const id = hid(a[0], 'item'), it = st.items.get(id)
    if (it) {
      it.life = Math.max(0, num(a[1]))
      if (it.life <= 0) st.removeItemInstance(id)
    }
    return null
  })
  reg('SetItemUserData', a => { st.itemUserData.set(hid(a[0], 'item'), int(a[1])); return null })
  reg('GetItemUserData', a => st.itemUserData.get(hid(a[0], 'item')) ?? 0)
  reg('SetItemInvulnerable', a => {
    const id = hid(a[0], 'item')
    if (id > 0) { if (bool(a[1])) st.itemInvulnerable.add(id); else st.itemInvulnerable.delete(id) }
    return null
  })
  reg('SetItemInvulnerableBJ', a => vm.natives.get('SetItemInvulnerable')!(a, vm))
  reg('IsItemInvulnerable', a => st.itemInvulnerable.has(hid(a[0], 'item')))
  reg('SetItemDropOnDeath', () => null)
  reg('SetItemDropOnDeathBJ', () => null)
  reg('ChooseRandomItem', a => vm.natives.get('ChooseRandomItemEx')!([-1, a[0]], vm))
  reg('ChooseRandomItemBJ', a => vm.natives.get('ChooseRandomItemEx')!([-1, a[0]], vm))
  reg('RemoveItemFromStockBJ', a => vm.natives.get('RemoveItemFromStock')!([a[1], a[0]], vm))
  reg('ClearSelection', () => { ensurePlayerSel(st.humanWcPlayer).clear(); return null })
  reg('SelectUnitSingle', a => vm.natives.get('SelectUnitForPlayerSingle')!([a[0], makeJassHandle('player', st.humanWcPlayer)], vm))
  reg('CinematicModeBJ', a => {
    const flag = bool(a[0]), f = st.forces.get(hid(a[1], 'force'))
    if (!f || f.has(st.humanWcPlayer)) st.cinematicMode = flag
    return null
  })
  reg('GetCameraBoundsMapRect', () => {
    const cb = st.cameraBounds ?? st.wcBounds()
    return makeRect(cb.minX, cb.minY, cb.maxX, cb.maxY)
  })
  reg('GetCameraEyePositionX', () => st.resolveCameraEyeWc3().wx)
  reg('GetCameraEyePositionY', () => st.resolveCameraEyeWc3().wy)
  reg('GetCameraEyePositionZ', () => st.resolveCameraEyeWc3().wz)
  reg('GetCameraField', a => st.getCameraField(int(a[0])))
  reg('CameraSetupGetFieldSwap', () => 1650)
  reg('SetCameraPositionForPlayer', a => { st.panPlayerCamera(hid(a[0], 'player'), num(a[1]), num(a[2]), 0); return null })
  reg('SetCameraPositionLocForPlayer', a => {
    const l = st.locations.get(hid(a[1], 'location'))
    if (l) st.panPlayerCamera(hid(a[0], 'player'), l.x, l.y, 0)
    return null
  })
  reg('SmartCameraPanBJ', a => {
    const l = st.locations.get(hid(a[1], 'location'))
    if (l) st.panPlayerCamera(hid(a[0], 'player'), l.x, l.y, num(a[2]))
    return null
  })
  reg('GetTerrainCliffLevel', () => 2)
  reg('GetTerrainCliffLevelBJ', () => 2)
  reg('TextTagSize2Height', a => (num(a[0], 10) * 0.023) / 10)
  reg('SetTextTagPosUnit', a => {
    const u = actorOf(a[1])
    if (u) vm.natives.get('SetTextTagPos')!([a[0], st.toWc3X(u.x), st.toWc3Y(u.y), a[2]], vm)
    return null
  })
  reg('ShowTextTagForceBJ', a => {
    const show = bool(a[0]), tt = st.textTags.get(hid(a[1], 'texttag')), f = st.forces.get(hid(a[2], 'force'))
    if (tt && (!f || f.has(st.humanWcPlayer))) tt.visible = show
    return null
  })
  reg('DestroyTextTagBJ', a => vm.natives.get('DestroyTextTag')!(a, vm))
  reg('DestroyTimerDialogBJ', a => vm.natives.get('DestroyTimerDialog')!(a, vm))
  reg('TimerDialogDisplayBJ', a => vm.natives.get('TimerDialogDisplay')!([a[1], a[0]], vm))
  reg('TimerDialogDisplayForPlayerBJ', a => {
    if (hid(a[2], 'player') === st.humanWcPlayer) vm.natives.get('TimerDialogDisplay')!([a[1], a[0]], vm)
    return null
  })
  reg('TimerDialogSetTitleBJ', a => vm.natives.get('TimerDialogSetTitle')!(a, vm))
  reg('DialogClearBJ', a => vm.natives.get('DialogClear')!(a, vm))
  reg('DialogSetMessageBJ', a => vm.natives.get('DialogSetMessage')!(a, vm))
  reg('DestroyMultiboard', a => { st.multiboards.delete(hid(a[0], 'multiboard')); return null })
  reg('DestroyMultiboardBJ', a => vm.natives.get('DestroyMultiboard')!(a, vm))
  reg('DestroyQuest', a => { st.quests.delete(hid(a[0], 'quest')); return null })
  reg('DestroyQuestBJ', a => vm.natives.get('DestroyQuest')!(a, vm))
  reg('QuestSetCompletedBJ', a => vm.natives.get('QuestSetCompleted')!(a, vm))
  reg('QuestSetDescriptionBJ', a => vm.natives.get('QuestSetDescription')!(a, vm))
  reg('QuestItemSetDescriptionBJ', a => vm.natives.get('QuestItemSetDescription')!(a, vm))
  reg('InitGameCacheBJ', a => vm.natives.get('InitGameCache')!(a, vm))
  reg('SaveGameCacheBJ', a => vm.natives.get('SaveGameCache')!(a, vm))
  reg('CreateImage', () => {
    const h = makeJassHandle('image', st.allocId())
    vm.setGlobal('bj_lastCreatedImage', h, 'image')
    return h
  })
  reg('GetLastCreatedImage', () => vm.getGlobal('bj_lastCreatedImage'))
  reg('DestroyImage', () => null)
  reg('CreateUbersplat', () => {
    const h = makeJassHandle('ubersplat', st.allocId())
    vm.setGlobal('bj_lastCreatedUbersplat', h, 'ubersplat')
    return h
  })
  reg('CreateUbersplatBJ', () => vm.natives.get('CreateUbersplat')!([], vm))
  reg('FinishUbersplat', () => null)
  reg('GetLastCreatedUbersplat', () => vm.getGlobal('bj_lastCreatedUbersplat'))

  // 12. RPG Cross-Genre Completion Pack (14-RPG Audit: Range, Region, Stock, Inventory, Filters, Triggers & Deformations)
  reg('Asin', a => {
    const y = Math.max(-1, Math.min(1, num(a[0])))
    return detAtan2(y, Math.sqrt(Math.max(0, 1 - y * y)))
  })
  reg('Acos', a => {
    const x = Math.max(-1, Math.min(1, num(a[0])))
    return detAtan2(Math.sqrt(Math.max(0, 1 - x * x)), x)
  })
  reg('AsinBJ', a => (num(vm.natives.get('Asin')!(a, vm)) * 180) / DET_PI)
  reg('AcosBJ', a => (num(vm.natives.get('Acos')!(a, vm)) * 180) / DET_PI)
  reg('PercentToInt', a => Math.trunc(num(a[0]) * int(a[1]) * 0.01))
  reg('PercentTo255', a => Math.max(0, Math.min(255, Math.trunc(num(a[0]) * 2.55))))
  reg('UnitId2String', a => st.decodeRawcode(a[0]))
  reg('UnitId2StringBJ', a => st.decodeRawcode(a[0]))

  // Range, Rect, Region, Visibility & Terrain/Blight Queries
  reg('IsUnitInRange', a => {
    const u1 = actorOf(a[0]), u2 = actorOf(a[1])
    if (!u1 || !u2 || u1.hp <= 0 || u2.hp <= 0) return false
    return detHypot(st.toWc3X(u1.x) - st.toWc3X(u2.x), st.toWc3Y(u1.y) - st.toWc3Y(u2.y)) <= num(a[2])
  })
  reg('IsUnitInRangeXY', a => {
    const u = actorOf(a[0])
    if (!u || u.hp <= 0) return false
    return detHypot(st.toWc3X(u.x) - num(a[1]), st.toWc3Y(u.y) - num(a[2])) <= num(a[3])
  })
  reg('IsUnitInRangeLoc', a => {
    const u = actorOf(a[0]), l = st.locations.get(hid(a[1], 'location'))
    if (!u || !l || u.hp <= 0) return false
    return detHypot(st.toWc3X(u.x) - l.x, st.toWc3Y(u.y) - l.y) <= num(a[2])
  })
  reg('SetRect', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    if (r) {
      const x1 = num(a[1]), y1 = num(a[2]), x2 = num(a[3]), y2 = num(a[4])
      r.minX = Math.min(x1, x2); r.maxX = Math.max(x1, x2)
      r.minY = Math.min(y1, y2); r.maxY = Math.max(y1, y2)
    }
    return null
  })
  reg('SetRectFromLoc', a => {
    const l1 = st.locations.get(hid(a[1], 'location')), l2 = st.locations.get(hid(a[2], 'location'))
    return l1 && l2 ? vm.natives.get('SetRect')!([a[0], l1.x, l1.y, l2.x, l2.y], vm) : null
  })
  reg('IsUnitInRegion', a => {
    const regObj = st.regions.get(hid(a[0], 'region')), u = actorOf(a[1])
    return Boolean(regObj && u && regObj.rects.some(r => st.rectContainsWorld(r, u.x, u.y)))
  })
  reg('IsPointInRegion', a => {
    const regObj = st.regions.get(hid(a[0], 'region')), wx = num(a[1]), wy = num(a[2])
    return Boolean(regObj && regObj.rects.some(r => wx >= r.minX && wx <= r.maxX && wy >= r.minY && wy <= r.maxY))
  })
  reg('IsLocationInRegionBJ', a => {
    const l = st.locations.get(hid(a[1], 'location'))
    return l ? vm.natives.get('IsPointInRegion')!([a[0], l.x, l.y], vm) : false
  })
  reg('RemoveRegion', a => { st.regions.delete(hid(a[0], 'region')); return null })
  reg('IsUnitVisible', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    if (!u || u.hp <= 0 || u.hidden) return false
    if (u.cloaked && p >= 0 && !st.world.isAlly(st.wc3ToTeam(p), u.team)) return false
    return true
  })
  reg('IsUnitFogged', a => !bool(vm.natives.get('IsUnitVisible')!(a, vm)))
  reg('IsUnitMasked', () => false)
  reg('IsLocationVisibleToPlayer', () => true)
  reg('IsLocationFoggedToPlayer', () => false)
  reg('IsLocationMaskedToPlayer', () => false)
  reg('SetBlightRect', a => {
    const r = st.rects.get(hid(a[1], 'rect')), add = bool(a[2])
    if (r) {
      if (add) st.blightRects.push({minX: r.minX, minY: r.minY, maxX: r.maxX, maxY: r.maxY})
      else {
        for (let i = st.blightRects.length - 1; i >= 0; i--) {
          const b = st.blightRects[i]
          if (b.minX === r.minX && b.minY === r.minY && b.maxX === r.maxX && b.maxY === r.maxY) st.blightRects.splice(i, 1)
        }
      }
    }
    return null
  })
  reg('SetBlightRectBJ', a => vm.natives.get('SetBlightRect')!([a[1], a[2], a[0]], vm))
  reg('SetBlight', a => {
    const wx = num(a[1]), wy = num(a[2]), rad = Math.max(64, num(a[3], 256))
    if (bool(a[4])) st.blightRects.push({minX: wx - rad, minY: wy - rad, maxX: wx + rad, maxY: wy + rad})
    return null
  })
  reg('SetBlightLoc', a => {
    const l = st.locations.get(hid(a[1], 'location'))
    return l ? vm.natives.get('SetBlight')!([a[0], l.x, l.y, a[2], a[3]], vm) : null
  })
  reg('SetBlightPoint', a => vm.natives.get('SetBlight')!([a[0], a[1], a[2], 128, a[3]], vm))
  reg('IsPointBlighted', a => {
    const wx = num(a[0]), wy = num(a[1])
    return st.blightRects.some(r => wx >= r.minX && wx <= r.maxX && wy >= r.minY && wy <= r.maxY)
  })
  reg('IsLocationBlightedBJ', a => {
    const l = st.locations.get(hid(a[0], 'location'))
    return l ? vm.natives.get('IsPointBlighted')!([l.x, l.y], vm) : false
  })
  reg('GetTerrainType', a => fourccToInt(st.getTerrainTypeAt(num(a[0]), num(a[1]))))
  reg('GetTerrainTypeBJ', a => {
    const l = st.locations.get(hid(a[0], 'location'))
    return fourccToInt(l ? st.getTerrainTypeAt(l.x, l.y) : 'Ldrt')
  })
  reg('SetTerrainType', a => {
    st.setTerrainTypeAt(num(a[0]), num(a[1]), st.decodeRawcode(a[2]), int(a[4], 1), int(a[5], 0))
    return null
  })
  reg('SetTerrainTypeBJ', a => {
    const l = st.locations.get(hid(a[0], 'location'))
    if (l) st.setTerrainTypeAt(l.x, l.y, st.decodeRawcode(a[1]), int(a[3], 1), int(a[4], 0))
    return null
  })
  reg('GetElevatorHeight', a => st.destructables.get(hid(a[0], 'destructable'))?.elevatorHeight ?? 1)
  reg('ChangeElevatorHeight', a => {
    st.setElevatorHeight(hid(a[0], 'destructable'), int(a[1], 1))
    return null
  })
  reg('ChangeElevatorWalls', a => {
    st.setElevatorWalls(hid(a[2], 'destructable'), int(a[1], 0), bool(a[0]))
    return null
  })
  reg('GetTerrainVariance', () => 0)

  // Unit, Hero, Stock, Resource, Corpse & Pause Helpers
  reg('IsUnitOwnedByPlayer', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    return Boolean(u && p >= 0 && st.teamToWc3(u.team) === p)
  })
  reg('IsUnitInForce', a => {
    const u = actorOf(a[0]), f = st.forces.get(hid(a[1], 'force'))
    return Boolean(u && f && f.has(st.teamToWc3(u.team)))
  })
  reg('IsUnitPaused', a => Boolean(actorOf(a[0])?.paused))
  reg('IsUnitPausedBJ', a => Boolean(actorOf(a[0])?.paused))
  reg('IsUnitRace', a => {
    const u = actorOf(a[0]), race = int(a[1])
    if (!u) return false
    const code = u.ugcRawcode ?? (u.kind.startsWith('wc3_') ? u.kind.slice(4) : '')
    const ch = (code[0] ?? 'h').toLowerCase()
    const uRace = ch === 'h' ? 1 : ch === 'o' ? 2 : ch === 'u' ? 3 : ch === 'e' ? 4 : 7
    return uRace === race
  })
  reg('IsHeroUnitId', a => {
    const code = st.decodeRawcode(a[0])
    if (!code) return false
    if (st.payload.units[code]?.isHero !== undefined) return Boolean(st.payload.units[code].isHero)
    return code.charCodeAt(0) >= 65 && code.charCodeAt(0) <= 90
  })
  reg('GetHeroSkillPoints', a => {
    const u = actorOf(a[0])
    return u ? (st.unitExtras.get(u.id)?.skillPoints ?? 0) : 0
  })
  reg('GetLevelingUnit', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetDecayingUnit', () => unitHandle(st.findActor(vm.currentContext.dyingUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetUnitStatePercent', a => {
    const u = actorOf(a[0])
    if (!u) return 0
    const cur = st.readUnitStateValue(u, int(a[1]))
    const max = st.readUnitStateValue(u, int(a[2]))
    return max > 0 ? Math.max(0, (cur / max) * 100) : 0
  })
  reg('UnitCountBuffsExBJ', a => {
    const polarity = int(a[0]), u = actorOf(a[2])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!ext) return 0
    let c = 0
    for (const bf of ext.activeBuffs.values()) {
      if (polarity === 2 || (polarity === 0 && !bf.negative) || (polarity === 1 && bf.negative)) c++
    }
    return c
  })
  reg('AddUnitToStock', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (ext && code && !ext.sellUnits.includes(code)) ext.sellUnits.push(code)
    return null
  })
  reg('AddUnitToStockBJ', a => vm.natives.get('AddUnitToStock')!([a[1], a[0], a[2], a[3]], vm))
  reg('RemoveUnitFromStock', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (ext && code) {
      const idx = ext.sellUnits.indexOf(code)
      if (idx >= 0) ext.sellUnits.splice(idx, 1)
    }
    return null
  })
  reg('RemoveUnitFromStockBJ', a => vm.natives.get('RemoveUnitFromStock')!([a[1], a[0]], vm))
  reg('CreateBlightedGoldmine', a => {
    const h = vm.natives.get('CreateUnit')!([a[0], fourccToInt('ugol'), a[1], a[2], a[3]], vm) as JassHandle | null
    if (h) st.mineGoldAmounts.set(h.id, 12500)
    return h
  })
  reg('SetResourceAmount', a => {
    const uid = hid(a[0], 'unit')
    if (uid > 0) st.mineGoldAmounts.set(uid, Math.max(0, int(a[1])))
    return null
  })
  reg('AddResourceAmount', a => {
    const uid = hid(a[0], 'unit')
    if (uid > 0) st.mineGoldAmounts.set(uid, Math.max(0, (st.mineGoldAmounts.get(uid) ?? 12500) + int(a[1])))
    return null
  })
  reg('AddResourceAmountBJ', a => vm.natives.get('AddResourceAmount')!([a[1], a[0]], vm))
  reg('GetResourceAmount', a => st.mineGoldAmounts.get(hid(a[0], 'unit')) ?? 12500)
  const spawnInactiveCorpse = (wcPlayer: number, rawcode: string, wx: number, wy: number, face: number): JassHandle => {
    const actor = st.spawnUnit(wcPlayer, rawcode || 'hfoo', wx, wy, face)
    const origMaxHp = actor.maxHp
    actor.hp = 0
    actor.hidden = true
    actor.unselectable = true
    st.recordCorpse(actor.x, actor.y, rawcode || 'hfoo', origMaxHp, 3600, actor.id)
    const h = makeJassHandle('unit', actor.id)
    vm.setGlobal('bj_lastCreatedUnit', h, 'unit')
    return h
  }
  reg('CreateCorpse', a => spawnInactiveCorpse(hid(a[0], 'player'), st.decodeRawcode(a[1]), num(a[2]), num(a[3]), num(a[4])))
  reg('CreateCorpseLocBJ', a => {
    const l = st.locations.get(hid(a[2], 'location')) ?? {x: 0, y: 0}
    return spawnInactiveCorpse(hid(a[1], 'player'), st.decodeRawcode(a[0]), l.x, l.y, 270)
  })
  reg('CreatePermanentCorpse', a => spawnInactiveCorpse(hid(a[1], 'player'), st.decodeRawcode(a[2]), num(a[3]), num(a[4]), num(a[5])))
  reg('CreatePermanentCorpseLocBJ', a => {
    const l = st.locations.get(hid(a[3], 'location')) ?? {x: 0, y: 0}
    return spawnInactiveCorpse(hid(a[2], 'player'), st.decodeRawcode(a[1]), l.x, l.y, num(a[4], 270))
  })
  reg('RescueUnitBJ', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    if (u && p >= 0) {
      vm.natives.get('SetUnitOwner')!([a[0], a[1], a[2]], vm)
      st.fireUnitEvent(u, JASS_EVENT.PLAYER_UNIT_RESCUED, JASS_EVENT.UNIT_RESCUED, {triggerUnitId: u.id, triggerPlayerId: p})
    }
    return null
  })

  // Item & Inventory Operations
  reg('UnitAddItemById', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    if (!u || !code) return null
    const it = st.createItem(code, st.toWc3X(u.x), st.toWc3Y(u.y))
    it.ownerWcPlayer = st.teamToWc3(u.team)
    st.giveItemToActor(u, it)
    const h = makeJassHandle('item', it.id)
    vm.setGlobal('bj_lastCreatedItem', h, 'item')
    return h
  })
  reg('UnitInventoryCount', a => {
    const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined
    return ext ? ext.items.filter(s => s !== null).length : 0
  })
  reg('UnitInventorySize', a => {
    const u = actorOf(a[0])
    if (!u) return 0
    return u.hero || st.unitExtras.has(u.id) ? 6 : 0
  })
  reg('UnitInventorySizeBJ', a => vm.natives.get('UnitInventorySize')!(a, vm))
  reg('UnitDropItemSlot', a => {
    const u = actorOf(a[0]), itemId = hid(a[1], 'item'), slot = int(a[2])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!ext || itemId <= 0 || slot < 0 || slot >= 6) return false
    const curIdx = ext.items.indexOf(itemId)
    if (curIdx >= 0) {
      const other = ext.items[slot]
      ext.items[slot] = itemId
      ext.items[curIdx] = other
      return true
    }
    const it = st.items.get(itemId)
    if (it && ext.items[slot] === null) {
      ext.items[slot] = itemId
      it.holderActorId = u!.id
      return true
    }
    return false
  })
  reg('UnitDropItemSlotBJ', a => vm.natives.get('UnitDropItemSlot')!([a[0], a[1], int(a[2]) - 1], vm))
  reg('UnitDropItemPoint', a => {
    const u = actorOf(a[0]), itemId = hid(a[1], 'item')
    const it = st.items.get(itemId), ext = u ? st.unitExtras.get(u.id) : undefined
    if (!it) return false
    if (ext) {
      const idx = ext.items.indexOf(itemId)
      if (idx >= 0) ext.items[idx] = null
      if (u) st.recomputeUnitCombatDeltas(u, ext)
    }
    it.holderActorId = undefined
    it.x = st.toWorldX(num(a[2]))
    it.y = st.toWorldY(num(a[3]))
    return true
  })
  reg('UnitDropItemPointLoc', a => {
    const l = st.locations.get(hid(a[2], 'location'))
    return l ? vm.natives.get('UnitDropItemPoint')!([a[0], a[1], l.x, l.y], vm) : false
  })
  reg('UnitDropItemTarget', a => {
    const dst = actorOf(a[2]), it = st.items.get(hid(a[1], 'item'))
    if (dst && it) {
      vm.natives.get('UnitDropItemPoint')!([a[0], a[1], st.toWc3X(dst.x), st.toWc3Y(dst.y)], vm)
      st.giveItemToActor(dst, it)
      return true
    }
    return false
  })
  reg('UnitDropItemTargetBJ', a => vm.natives.get('UnitDropItemTarget')!(a, vm))
  reg('IsItemOwned', a => {
    const it = st.items.get(hid(a[0], 'item'))
    return Boolean(it && it.holderActorId !== undefined && !it.removed)
  })
  reg('GetItemPlayer', a => {
    const it = st.items.get(hid(a[0], 'item'))
    const holder = it?.holderActorId ? st.findActor(it.holderActorId) : undefined
    const p = it?.ownerWcPlayer ?? (holder ? st.teamToWc3(holder.team) : 15)
    return makeJassHandle('player', Math.max(0, p))
  })
  reg('SetItemPlayer', a => {
    const it = st.items.get(hid(a[0], 'item')), p = hid(a[1], 'player')
    if (it && p >= 0) it.ownerWcPlayer = p
    return null
  })
  reg('SetItemPlayerBJ', a => vm.natives.get('SetItemPlayer')!(a, vm))
  reg('SetItemVisible', a => {
    const it = st.items.get(hid(a[0], 'item'))
    if (it) it.hidden = !bool(a[1])
    return null
  })
  reg('SetItemVisibleBJ', a => vm.natives.get('SetItemVisible')!([a[1], a[0]], vm))
  reg('IsItemVisible', a => {
    const it = st.items.get(hid(a[0], 'item'))
    return Boolean(it && !it.hidden && !it.removed)
  })
  reg('SetItemDroppableBJ', a => vm.natives.get('SetItemDroppable')!(a, vm))
  reg('RemovePurchasedItem', () => {
    const soldId = vm.currentContext.soldItemId ?? vm.currentContext.manipulatedItemId
    if (soldId) {
      vm.setGlobal('bj_lastRemovedItem', makeJassHandle('item', soldId), 'item')
      st.removeItemInstance(soldId)
    }
    return null
  })

  // Group, Force, Blizzard.j Enum/Filter Callbacks, Selection & Neutral Orders
  reg('CountUnitsInGroupEnum', () => {
    vm.setGlobal('bj_groupCountUnits', int(vm.getGlobal('bj_groupCountUnits')) + 1, 'integer')
    return null
  })
  reg('ForceCountPlayersEnum', () => {
    vm.setGlobal('bj_forceCountPlayers', int(vm.getGlobal('bj_forceCountPlayers')) + 1, 'integer')
    return null
  })
  reg('GroupPickRandomUnitEnum', () => {
    const n = int(vm.getGlobal('bj_groupRandomConsidered')) + 1
    vm.setGlobal('bj_groupRandomConsidered', n, 'integer')
    if (st.randInt(1, n) === 1) {
      vm.setGlobal('bj_groupRandomCurrentPick', vm.natives.get('GetEnumUnit')!([], vm), 'unit')
    }
    return null
  })
  reg('GetRandomSubGroupEnum', () => {
    let want = int(vm.getGlobal('bj_randomSubGroupWant'))
    let total = int(vm.getGlobal('bj_randomSubGroupTotal'))
    const dst = vm.getGlobal('bj_randomSubGroupGroup')
    if (want > 0 && total > 0 && isJassHandle(dst, 'group')) {
      if (st.randReal(0, 1) < want / total) {
        st.groups.get(dst.id)?.add(hid(vm.natives.get('GetEnumUnit')!([], vm), 'unit'))
        want--
        vm.setGlobal('bj_randomSubGroupWant', want, 'integer')
      }
      total--
      vm.setGlobal('bj_randomSubGroupTotal', total, 'integer')
    }
    return null
  })
  reg('PauseAllUnitsBJEnum', () => {
    vm.natives.get('PauseUnit')!([vm.natives.get('GetEnumUnit')!([], vm), vm.getGlobal('bj_pauseAllUnitsFlag')], vm)
    return null
  })
  reg('UpdateEachStockBuildingEnum', () => null)
  reg('GetUnitsInRectOfPlayerFilter', () => {
    const u = actorOf(vm.natives.get('GetFilterUnit')!([], vm))
    const p = hid(vm.getGlobal('bj_groupEnumOwningPlayer'), 'player')
    return Boolean(u && p >= 0 && st.teamToWc3(u.team) === p)
  })
  reg('GetUnitsOfTypeIdAllFilter', () => {
    const u = actorOf(vm.natives.get('GetFilterUnit')!([], vm))
    return Boolean(u && int(vm.natives.get('GetUnitTypeId')!([makeJassHandle('unit', u.id)], vm)) === int(vm.getGlobal('bj_groupEnumTypeId')))
  })
  reg('GetUnitsOfPlayerAndTypeIdFilter', () => {
    return bool(vm.natives.get('GetUnitsInRectOfPlayerFilter')!([], vm)) &&
      bool(vm.natives.get('GetUnitsOfTypeIdAllFilter')!([], vm))
  })
  reg('LivingPlayerUnitsOfTypeIdFilter', () => {
    const u = actorOf(vm.natives.get('GetFilterUnit')!([], vm))
    return Boolean(u && u.hp > 0 && int(vm.natives.get('GetUnitTypeId')!([makeJassHandle('unit', u.id)], vm)) === int(vm.getGlobal('bj_livingPlayerUnitsTypeId')))
  })
  reg('MeleeTrainedUnitIsHeroBJFilter', () => {
    const tr = actorOf(vm.natives.get('GetTrainedUnit')!([], vm))
    return Boolean(tr?.hero)
  })
  reg('IssueHauntOrderAtLocBJFilter', () => {
    const u = actorOf(vm.natives.get('GetFilterUnit')!([], vm))
    return Boolean(u && u.ugcRawcode === 'ugol')
  })
  reg('DestroyFilter', () => null)
  reg('DestroyBoolExpr', () => null)
  reg('GroupRemoveGroup', a => {
    const src = st.groups.get(hid(a[0], 'group')), dst = st.groups.get(hid(a[1], 'group'))
    if (src && dst) for (const uid of src) dst.delete(uid)
    return null
  })
  reg('GroupEnumUnitsSelected', a => {
    const g = st.groups.get(hid(a[0], 'group')), p = hid(a[1], 'player')
    if (g && p >= 0) {
      g.clear()
      const sel = st.playerSelections.get(p)
      if (sel && sel.size > 0) {
        for (const uid of sel) {
          const u = st.findActor(uid)
          if (u && u.hp > 0 && evalFilterUnit(a[2], uid)) g.add(uid)
        }
      } else {
        const team = st.wc3ToTeam(p)
        const own = st.world.actorsForTeam(team).find(u => u.hero && u.hp > 0 && !u.hidden)
        if (own && evalFilterUnit(a[2], own.id)) g.add(own.id)
      }
    }
    return null
  })
  reg('SelectUnit', a => {
    const uid = hid(a[0], 'unit'), flag = bool(a[1])
    if (uid > 0) {
      const sel = ensurePlayerSel(st.humanWcPlayer)
      if (flag) sel.add(uid); else sel.delete(uid)
    }
    return null
  })
  reg('SelectGroupForPlayerBJ', a => {
    const g = st.groups.get(hid(a[0], 'group')), p = hid(a[1], 'player')
    if (g && p >= 0) {
      const sel = ensurePlayerSel(p)
      sel.clear()
      for (const uid of g) sel.add(uid)
    }
    return null
  })
  reg('SelectGroupBJ', a => vm.natives.get('SelectGroupForPlayerBJ')!([a[0], makeJassHandle('player', st.humanWcPlayer)], vm))
  reg('ForceEnumEnemies', a => {
    const f = st.forces.get(hid(a[0], 'force')), baseP = hid(a[1], 'player')
    if (f && baseP >= 0) {
      f.clear()
      const bt = st.wc3ToTeam(baseP)
      for (let p = 0; p < 12; p++) {
        if (p !== baseP && !st.world.isAlly(bt, st.wc3ToTeam(p)) && evalFilterPlayer(a[2], p)) f.add(p)
      }
    }
    return null
  })
  reg('GetPlayersEnemies', a => {
    const id = st.allocId()
    st.forces.set(id, new Set())
    const h = makeJassHandle('force', id)
    vm.natives.get('ForceEnumEnemies')!([h, a[0], null], vm)
    return h
  })
  reg('GroupImmediateOrderById', a => {
    const g = st.groups.get(hid(a[0], 'group'))
    if (!g) return false
    for (const uid of [...g]) vm.natives.get('IssueImmediateOrderById')!([makeJassHandle('unit', uid), a[1]], vm)
    return true
  })
  reg('GroupPointOrderById', a => {
    const g = st.groups.get(hid(a[0], 'group'))
    if (!g) return false
    for (const uid of [...g]) vm.natives.get('IssuePointOrderById')!([makeJassHandle('unit', uid), a[1], a[2], a[3]], vm)
    return true
  })
  reg('GroupPointOrderByIdLoc', a => {
    const l = st.locations.get(hid(a[2], 'location'))
    return l ? vm.natives.get('GroupPointOrderById')!([a[0], a[1], l.x, l.y], vm) : false
  })
  reg('GroupTargetOrderById', a => {
    const g = st.groups.get(hid(a[0], 'group'))
    if (!g) return false
    for (const uid of [...g]) vm.natives.get('IssueTargetOrderById')!([makeJassHandle('unit', uid), a[1], a[2]], vm)
    return true
  })
  reg('IssueNeutralImmediateOrder', a => vm.natives.get('IssueImmediateOrder')!([a[1], a[2]], vm))
  reg('IssueNeutralImmediateOrderById', a => vm.natives.get('IssueImmediateOrderById')!([a[1], a[2]], vm))
  reg('IssueNeutralPointOrder', a => vm.natives.get('IssuePointOrder')!([a[1], a[2], a[3], a[4]], vm))
  reg('IssueNeutralPointOrderById', a => vm.natives.get('IssuePointOrderById')!([a[1], a[2], a[3], a[4]], vm))
  reg('IssueNeutralTargetOrder', a => vm.natives.get('IssueTargetOrder')!([a[1], a[2], a[3]], vm))
  reg('IssueNeutralTargetOrderById', a => vm.natives.get('IssueTargetOrderById')!([a[1], a[2], a[3]], vm))

  // Timers, Dialogs, Triggers, Queued Triggers, Quests, Multiboards & Terrain Deformations
  reg('ResumeTimer', a => {
    const t = st.timers.get(hid(a[0], 'timer'))
    if (t) {
      t.running = true
      const now = st.world?.tick ?? 0
      if (t.dueTick <= now) t.dueTick = now + Math.max(1, t.periodTicks || 1)
    }
    return null
  })
  reg('ResumeTimerBJ', a => vm.natives.get('ResumeTimer')!(a, vm))
  reg('DialogDestroy', a => { st.dialogs.delete(hid(a[0], 'dialog')); return null })
  reg('GetClickedDialogBJ', () => vm.natives.get('GetClickedDialog')!([], vm))
  reg('GetEventPlayerChatStringMatched', () => vm.currentContext.chatMatched ?? vm.currentContext.chatString ?? '')
  reg('TriggerRegisterVariableEvent', a => {
    const tr = st.triggers.get(hid(a[0], 'trigger')), varName = str(a[1])
    if (tr && varName) {
      const op = int(a[2]), limit = num(a[3])
      const raw = vm.getGlobal(varName)
      const cur = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
      tr.bindings.push({kind: 'var_limit', varName, op, limit, wasTrue: st.evalLimitOp(cur, op, limit)})
    }
    return makeJassHandle('event', st.allocId())
  })
  reg('TriggerRegisterDestDeathInRegionEvent', a => {
    const tr = st.triggers.get(hid(a[0], 'trigger')), r = st.rects.get(hid(a[1], 'rect'))
    if (tr && r) {
      for (const d of st.destructables.values()) {
        if (d.wx >= r.minX && d.wx <= r.maxX && d.wy >= r.minY && d.wy <= r.maxY) {
          tr.bindings.push({kind: 'destructable_death', destructableId: d.id})
        }
      }
    }
    return makeJassHandle('event', st.allocId())
  })
  reg('TriggerRegisterPlayerAllianceChange', a => {
    const tr = st.triggers.get(hid(a[0], 'trigger'))
    if (tr) tr.bindings.push({kind: 'player_event', wcPlayer: hid(a[1], 'player'), eventId: JASS_EVENT.PLAYER_ALLIANCE_CHANGED})
    return makeJassHandle('event', st.allocId())
  })
  reg('TriggerRegisterPlayerEventVictory', a => {
    const tr = st.triggers.get(hid(a[0], 'trigger'))
    if (tr) tr.bindings.push({kind: 'player_event', wcPlayer: hid(a[1], 'player'), eventId: JASS_EVENT.PLAYER_VICTORY})
    return makeJassHandle('event', st.allocId())
  })
  reg('TriggerRegisterPlayerEventDefeat', a => {
    const tr = st.triggers.get(hid(a[0], 'trigger'))
    if (tr) tr.bindings.push({kind: 'player_event', wcPlayer: hid(a[1], 'player'), eventId: JASS_EVENT.PLAYER_DEFEAT})
    return makeJassHandle('event', st.allocId())
  })
  reg('TriggerRegisterGameLoadedEventBJ', a => {
    const tr = st.triggers.get(hid(a[0], 'trigger'))
    if (tr) tr.bindings.push({kind: 'game_event', eventId: 256})
    return makeJassHandle('event', st.allocId())
  })
  reg('TriggerRegisterGameSavedEventBJ', a => {
    const tr = st.triggers.get(hid(a[0], 'trigger'))
    if (tr) tr.bindings.push({kind: 'game_event', eventId: 259})
    return makeJassHandle('event', st.allocId())
  })
  reg('QueuedTriggerAddBJ', a => {
    const tr = st.triggers.get(hid(a[0], 'trigger')), checkCond = bool(a[1])
    if (!tr || !tr.enabled || tr.destroyed) return false
    if (checkCond) st.fireTrigger(tr, {})
    else {
      tr.execCount++
      const tick = st.world?.tick ?? 0
      for (const act of tr.actions) vm.spawnAction(act, {triggerId: tr.id}, tick)
    }
    return true
  })
  reg('QueuedTriggerRemoveBJ', () => true)
  reg('QueuedTriggerClearBJ', () => null)
  reg('QueuedTriggerCountBJ', () => 0)
  reg('IsTriggerQueueEmptyBJ', () => true)
  reg('TriggerSyncStart', () => null)
  reg('TriggerSyncReady', () => null)
  reg('SyncStoredInteger', () => null)
  reg('SyncStoredReal', () => null)
  reg('SyncStoredBoolean', () => null)
  reg('SyncStoredString', () => null)
  reg('SyncStoredUnit', () => null)
  reg('QuestSetDiscovered', a => {
    const q = st.quests.get(hid(a[0], 'quest'))
    if (q) q.discovered = bool(a[1])
    return null
  })
  reg('QuestSetDiscoveredBJ', a => vm.natives.get('QuestSetDiscovered')!(a, vm))
  reg('QuestItemSetCompletedBJ', a => vm.natives.get('QuestItemSetCompleted')!(a, vm))
  reg('MultiboardSetItemsValueColor', a => {
    const mb = st.multiboards.get(hid(a[0], 'multiboard'))
    if (mb) {
      const color = `rgb(${int(a[1], 255)},${int(a[2], 255)},${int(a[3], 255)})`
      for (const cell of mb.cells.values()) cell.color = color
    }
    return null
  })
  reg('RandomDestructableInRectBJ', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    if (!r) return null
    const pool = [...st.destructables.values()].filter(d =>
      !d.dead && d.life > 0 && d.wx >= r.minX && d.wx <= r.maxX && d.wy >= r.minY && d.wy <= r.maxY &&
      evalFilterDestructable(a[1], d.id),
    )
    if (!pool.length) return null
    return makeJassHandle('destructable', pool[st.randInt(0, pool.length - 1)].id)
  })
  reg('RandomDestructableInRectSimpleBJ', a => vm.natives.get('RandomDestructableInRectBJ')!([a[0], null], vm))
  reg('SaveDyingWidget', () => {
    const w = vm.currentContext.dyingUnitId
      ? makeJassHandle('unit', vm.currentContext.dyingUnitId)
      : vm.currentContext.dyingDestructableId
        ? makeJassHandle('destructable', vm.currentContext.dyingDestructableId)
        : vm.natives.get('GetTriggerUnit')!([], vm)
    vm.setGlobal('bj_lastDyingWidget', w, 'widget')
    return null
  })
  const makeTerrainDeformHandle = (): JassHandle => {
    const h = makeJassHandle('terraindeformation', st.allocId())
    vm.setGlobal('bj_lastCreatedTerrainDeformation', h, 'terraindeformation')
    return h
  }
  reg('TerrainDeformCrater', () => makeTerrainDeformHandle())
  reg('TerrainDeformationCraterBJ', () => makeTerrainDeformHandle())
  reg('TerrainDeformRipple', () => makeTerrainDeformHandle())
  reg('TerrainDeformWave', () => makeTerrainDeformHandle())
  reg('TerrainDeformRandom', () => makeTerrainDeformHandle())
  reg('TerrainDeformStop', () => null)
  reg('TerrainDeformStopAll', () => null)
  reg('TerrainDeformationStopBJ', () => null)
  reg('GetLastCreatedTerrainDeformation', () => vm.getGlobal('bj_lastCreatedTerrainDeformation'))
  reg('CameraSetupGetDestPositionLoc', a => {
    const cs = st.cameraSetups.get(hid(a[0], 'camerasetup')) ?? {wx: 0, wy: 0}
    return makeLoc(cs.wx, cs.wy)
  })
  reg('CameraSetupApplyForceDuration', a => {
    const cs = st.cameraSetups.get(hid(a[0], 'camerasetup'))
    if (cs && bool(a[1])) st.panPlayerCamera(st.humanWcPlayer, cs.wx, cs.wy, num(a[2]))
    return null
  })
  reg('GetCameraTargetPositionLoc', () => {
    const t = st.resolveCameraTargetWc3()
    return makeLoc(t.wx, t.wy)
  })
  reg('GetCameraEyePositionLoc', () => {
    const e = st.resolveCameraEyeWc3()
    return makeLoc(e.wx, e.wy)
  })
  reg('GetGameDifficulty', () => 1)
  reg('IsMapFlagSet', () => false)
  reg('IsPlayerObserver', () => false)
  reg('SaveGameExists', () => false)
  reg('GetSaveBasicFilename', a => str(a[0]))
  reg('CinematicModeExBJ', a => vm.natives.get('CinematicModeBJ')!([a[0], a[1]], vm))

  // 13. Extended Cross-Genre WC3 1.24–1.30 Standard JASS & Blizzard.j Natives (100-Map Corpus)
  const unitRallies = new Map<number, {x: number, y: number}>()
  reg('Atan', a => detAtan2(num(a[0]), 1))
  reg('RSignBJ', a => num(a[0]) < 0 ? -1.0 : 1.0)
  reg('IntegerTertiaryOp', a => bool(a[0]) ? int(a[1]) : int(a[2]))
  reg('StringHashBJ', a => vm.natives.get('StringHash')!(a, vm))
  reg('CommentString', () => null)
  reg('And', a => {
    const fnA = st.boolExprs.get(hid(a[0], 'boolexpr')) ?? ''
    const fnB = st.boolExprs.get(hid(a[1], 'boolexpr')) ?? ''
    const id = st.allocId()
    const syn = `__boolexpr_and_${id}`
    reg(syn, () => vm.evalCondition(fnA) && vm.evalCondition(fnB))
    st.boolExprs.set(id, syn)
    return makeJassHandle('boolexpr', id)
  })
  if (!vm.natives.has('Or')) {
    reg('Or', a => {
      const fnA = st.boolExprs.get(hid(a[0], 'boolexpr')) ?? ''
      const fnB = st.boolExprs.get(hid(a[1], 'boolexpr')) ?? ''
      const id = st.allocId()
      const syn = `__boolexpr_or_${id}`
      reg(syn, () => vm.evalCondition(fnA) || vm.evalCondition(fnB))
      st.boolExprs.set(id, syn)
      return makeJassHandle('boolexpr', id)
    })
  }
  if (!vm.natives.has('Not')) {
    reg('Not', a => {
      const fnA = st.boolExprs.get(hid(a[0], 'boolexpr')) ?? ''
      const id = st.allocId()
      const syn = `__boolexpr_not_${id}`
      reg(syn, () => !vm.evalCondition(fnA))
      st.boolExprs.set(id, syn)
      return makeJassHandle('boolexpr', id)
    })
  }
  reg('UnitId2OrderIdBJ', a => int(a[0]))
  reg('IssueTrainOrderByIdBJ', a => {
    const u = actorOf(a[0])
    if (!u) return false
    const code = st.decodeRawcode(a[1])
    if (code && st.payload.units[code] && !st.payload.units[code].isBuilding) {
      const rally = unitRallies.get(u.id)
      const wx = rally ? rally.x : st.toWc3X(u.x) + 64
      const wy = rally ? rally.y : st.toWc3Y(u.y) - 64
      st.spawnUnit(st.teamToWc3(u.team), code, wx, wy, 270)
      return true
    }
    return Boolean(vm.natives.get('IssueImmediateOrderById')!(a, vm))
  })
  reg('IssueUpgradeOrderByIdBJ', a => {
    const u = actorOf(a[0])
    if (!u) return false
    const code = st.decodeRawcode(a[1])
    if (code && st.payload.units[code]?.isBuilding) {
      st.replaceUnit(u, code, 1)
      return true
    }
    return Boolean(vm.natives.get('IssueImmediateOrderById')!(a, vm))
  })
  reg('IssueBuildOrder', a => {
    const u = actorOf(a[0]), code = str(a[1])
    if (!u) return false
    if (code.length === 4 && st.payload.units[code]) {
      st.spawnUnit(st.teamToWc3(u.team), code, num(a[2]), num(a[3]), 270)
      return true
    }
    return Boolean(vm.natives.get('IssuePointOrder')!([a[0], 'move', a[2], a[3]], vm))
  })
  reg('IssueBuildOrderById', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    if (!u) return false
    if (code && st.payload.units[code]) {
      st.spawnUnit(st.teamToWc3(u.team), code, num(a[2]), num(a[3]), 270)
      return true
    }
    return Boolean(vm.natives.get('IssuePointOrderById')!(a, vm))
  })
  reg('IssueBuildOrderByIdLocBJ', a => {
    const l = st.locations.get(hid(a[2], 'location'))
    return l ? vm.natives.get('IssueBuildOrderById')!([a[0], a[1], l.x, l.y], vm) : false
  })
  reg('IssueTargetDestructableOrder', a => {
    const d = st.destructables.get(hid(a[2], 'destructable'))
    return d ? vm.natives.get('IssuePointOrder')!([a[0], a[1], d.wx, d.wy], vm) : false
  })
  reg('IssueTargetItemOrder', a => {
    const it = st.items.get(hid(a[2], 'item'))
    return it ? vm.natives.get('IssuePointOrder')!([a[0], a[1], st.toWc3X(it.x), st.toWc3Y(it.y)], vm) : false
  })
  reg('IsUnitSelected', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    return Boolean(u && u.hp > 0 && st.teamToWc3(u.team) === p)
  })
  reg('SyncSelections', () => null)
  reg('GetUnitRallyPoint', a => {
    const u = actorOf(a[0])
    const r = u ? unitRallies.get(u.id) : undefined
    return r ? makeLoc(r.x, r.y) : (u ? makeLoc(st.toWc3X(u.x), st.toWc3Y(u.y)) : makeLoc(0, 0))
  })
  reg('SetUnitRallyPoint', a => {
    const u = actorOf(a[0]), l = st.locations.get(hid(a[1], 'location'))
    if (u && l) unitRallies.set(u.id, {x: l.x, y: l.y})
    return null
  })
  reg('SetUnitRallyDestructable', a => {
    const u = actorOf(a[0]), d = st.destructables.get(hid(a[1], 'destructable'))
    if (u && d) unitRallies.set(u.id, {x: d.wx, y: d.wy})
    return null
  })
  reg('DecUnitAbilityLevel', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!u || !ext) return 0
    const cur = ext.abilities.get(code) ?? 0
    if (cur <= 0) return 0
    const next = Math.max(1, cur - 1)
    ext.abilities.set(code, next)
    st.recomputeUnitCombatDeltas(u, ext)
    return next
  })
  reg('DecUnitAbilityLevelSwapped', a => vm.natives.get('DecUnitAbilityLevel')!([a[1], a[0]], vm))
  reg('UnitModifySkillPoints', a => {
    const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined
    if (!ext) return false
    ext.skillPoints = Math.max(0, ext.skillPoints + int(a[1]))
    return true
  })
  reg('UnitAddTypeBJ', a => vm.natives.get('UnitAddType')!([a[1], a[0]], vm))
  reg('UnitRemoveTypeBJ', a => vm.natives.get('UnitRemoveType')!([a[1], a[0]], vm))
  reg('GetUnitRace', a => {
    const u = actorOf(a[0])
    const code = u?.ugcRawcode ?? ''
    const ch = (code[0] ?? 'h').toLowerCase()
    return ch === 'h' ? 1 : ch === 'o' ? 2 : ch === 'u' ? 3 : ch === 'e' ? 4 : 7
  })
  reg('GetUnitDefaultAcquireRange', a => {
    const u = actorOf(a[0])
    return u ? Math.max(500, D[u.kind].sight * 32) : 500
  })
  reg('GetFoodMade', a => {
    const code = st.decodeRawcode(a[0])
    return (st.payload.units[code] as {foodMade?: number} | undefined)?.foodMade ?? 0
  })
  reg('GetPlayerUnitCount', a => {
    const p = hid(a[0], 'player')
    if (p < 0) return 0
    return st.world.actorsForTeam(st.wc3ToTeam(p)).filter(u => u.hp > 0 && st.teamToWc3(u.team) === p).length
  })
  reg('SetUnitUseFoodBJ', a => vm.natives.get('SetUnitUseFood')!([a[1], a[0]], vm))
  reg('UnitPauseTimedLife', () => null)
  reg('UnitPauseTimedLifeBJ', () => null)
  reg('UnitSuspendDecay', () => null)
  reg('UnitSuspendDecayBJ', () => null)
  reg('UnitAddSleep', () => null)
  reg('UnitAddSleepPerm', () => null)
  reg('UnitSetCanSleepBJ', () => null)
  reg('IsUnitInvisible', a => {
    const u = actorOf(a[0]), p = hid(a[1], 'player')
    return Boolean(u && (u.cloaked || u.fieldCloakTicks > 0) && !st.world.isAlly(u.team, st.wc3ToTeam(p)))
  })
  reg('IsSuspendedXP', () => false)
  reg('RemoveUnitFromAllStock', a => {
    const code = st.decodeRawcode(a[0])
    if (code) {
      for (const ext of st.unitExtras.values()) {
        const idx = ext.sellUnits.indexOf(code)
        if (idx >= 0) ext.sellUnits.splice(idx, 1)
      }
    }
    return null
  })
  reg('ChooseRandomCreepBJ', () => 0x6e676e6f) // 'ngno'
  reg('CreateUnitAtLocSaveLast', a => vm.natives.get('CreateUnitAtLoc')!(a, vm))
  reg('RestoreUnitLocFacingPointBJ', a => {
    const fn = vm.natives.get('RestoreUnitLocFacingAngleBJ') ?? vm.natives.get('RestoreUnit')
    return fn ? fn([a[0], a[1], a[2], a[3], 270], vm) : null
  })
  reg('GetRevivingUnit', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetRevivableUnit', () => unitHandle(st.findActor(vm.currentContext.dyingUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetResearchingUnit', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetRescuer', () => unitHandle(st.findActor(vm.currentContext.buyingUnitId ?? vm.currentContext.triggerUnitId ?? -1)))
  reg('GetTransportUnitBJ', () => vm.natives.get('GetTransportUnit')!([], vm))
  reg('GetTriggerWidget', () => unitHandle(st.findActor(vm.currentContext.triggerUnitId ?? -1)))
  reg('GetTriggeringRegion', () => {
    const rid = (vm.currentContext as {regionId?: number}).regionId
    return rid ? makeJassHandle('region', rid) : null
  })
  reg('GetLastRemovedItem', () => vm.getGlobal('bj_lastRemovedItem'))
  reg('GetInventoryIndexOfItemTypeBJ', a => {
    const u = actorOf(a[0]), code = st.decodeRawcode(a[1])
    const ext = u ? st.unitExtras.get(u.id) : undefined
    if (!ext || !code) return 0
    for (let i = 0; i < ext.items.length; i++) {
      const id = ext.items[i]
      if (id != null && st.items.get(id)?.rawcode === code) return i + 1
    }
    return 0
  })
  reg('IsItemPowerup', a => {
    const it = st.items.get(hid(a[0], 'item'))
    return Boolean(it && st.payload.items[it.rawcode]?.powerup)
  })
  reg('CheckItemStatus', a => {
    const it = st.items.get(hid(a[0], 'item')), status = int(a[1])
    if (!it) return false
    if (status === 0) return Boolean(it.removed)
    if (status === 1) return it.holderActorId !== undefined
    if (status === 3) return Boolean(st.payload.items[it.rawcode]?.powerup)
    return true
  })
  reg('SetForceAllianceStateBJ', a => {
    const f1 = st.forces.get(hid(a[0], 'force')), f2 = st.forces.get(hid(a[1], 'force')), state = int(a[2])
    if (f1 && f2) {
      for (const p1 of f1) {
        for (const p2 of f2) {
          if (p1 !== p2) {
            vm.natives.get('SetPlayerAllianceStateBJ')!([makeJassHandle('player', p1), makeJassHandle('player', p2), state], vm)
          }
        }
      }
    }
    return null
  })
  reg('SetPlayerAllianceStateControlBJ', a => vm.natives.get('SetPlayerAllianceStateVisionBJ')!(a, vm))
  reg('SetPlayerAllianceStateFullControlBJ', a => vm.natives.get('SetPlayerAllianceStateVisionBJ')!(a, vm))
  reg('SetPlayerColorBJEnum', () => null)
  reg('MakeUnitsPassiveForPlayer', () => null)
  reg('MakeUnitRescuableToForceBJ', () => null)
  reg('AdjustPlayerStateSimpleBJ', a => {
    const cur = int(vm.natives.get('GetPlayerState')!([a[0], a[1]], vm))
    return vm.natives.get('SetPlayerState')!([a[0], a[1], cur + int(a[2])], vm)
  })
  reg('GetPlayers', () => Math.max(1, st.payload.players?.length ?? 4))
  reg('GetPlayerStartLocationX', a => {
    const p = hid(a[0], 'player')
    const pl = st.payload.players?.find(x => x.id === p)
    return pl?.startX ?? 0
  })
  reg('GetPlayerStartLocationY', a => {
    const p = hid(a[0], 'player')
    const pl = st.payload.players?.find(x => x.id === p)
    return pl?.startY ?? 0
  })
  reg('GroupAddGroupEnum', () => {
    const eu = vm.natives.get('GetEnumUnit')!([], vm)
    const dst = vm.getGlobal('bj_groupAddGroupDest')
    if (eu && dst) vm.natives.get('GroupAddUnit')!([dst, eu], vm)
    return null
  })
  reg('IsUnitGroupEmptyBJEnum', () => {
    vm.setGlobal('bj_isUnitGroupEmptyResult', false, 'boolean')
    return null
  })
  reg('IsUnitGroupInRectBJ', a => {
    const g = st.groups.get(hid(a[0], 'group')), r = st.rects.get(hid(a[1], 'rect'))
    if (!g || !r) return false
    for (const uid of g) {
      const u = st.findActor(uid)
      if (u && u.hp > 0 && !st.rectContainsWorld(r, u.x, u.y)) return false
    }
    return true
  })
  reg('CreateTimerBJ', a => {
    const t = vm.natives.get('CreateTimer')!([], vm)
    vm.natives.get('TimerStart')!([t, num(a[1]), bool(a[0]), null], vm)
    vm.setGlobal('bj_lastStartedTimer', t, 'timer')
    return t
  })
  reg('TriggerRegisterEnterRegionSimple', a => vm.natives.get('TriggerRegisterEnterRegion')!([a[0], a[1], null], vm))
  reg('TriggerRegisterLeaveRegionSimple', a => vm.natives.get('TriggerRegisterLeaveRegion')!([a[0], a[1], null], vm))
  reg('TriggerRegisterGameEvent', () => makeJassHandle('event', st.allocId()))
  reg('TriggerRegisterTrackableHitEvent', () => makeJassHandle('event', st.allocId()))
  reg('TriggerRegisterTrackableTrackEvent', () => makeJassHandle('event', st.allocId()))
  reg('TriggerRegisterShowSkillEventBJ', () => makeJassHandle('event', st.allocId()))
  reg('LeaderboardSetValueColorBJ', () => null)
  reg('LeaderboardSetStyleBJ', () => null)
  reg('IsLeaderboardDisplayed', a => Boolean(st.leaderboards.get(hid(a[0], 'leaderboard'))?.displayed))
  reg('MultiboardClear', a => {
    const b = st.multiboards.get(hid(a[0], 'multiboard'))
    if (b) b.cells.clear()
    return null
  })
  reg('MultiboardGetTitleText', a => st.multiboards.get(hid(a[0], 'multiboard'))?.title ?? '')
  reg('IsMultiboardDisplayed', a => Boolean(st.multiboards.get(hid(a[0], 'multiboard'))?.displayed))
  reg('IsMultiboardMinimized', a => Boolean(st.multiboards.get(hid(a[0], 'multiboard'))?.minimized))
  reg('MultiboardSuppressDisplay', () => null)
  reg('QuestSetEnabledBJ', () => null)
  reg('QuestSetTitleBJ', a => {
    const q = st.quests.get(hid(a[1], 'quest'))
    if (q) q.title = str(a[0])
    return null
  })
  reg('QuestSetFailedBJ', a => {
    const q = st.quests.get(hid(a[1], 'quest'))
    if (q) q.failed = bool(a[0])
    return null
  })
  reg('IsQuestDiscovered', () => true)
  reg('DialogAddQuitButton', a => vm.natives.get('DialogAddButton')!([a[0], a[2], a[3]], vm))
  reg('SetTextTagAgeBJ', () => null)
  reg('SetTextTagSuspendedBJ', () => null)
  reg('RectFromLoc', a => {
    const l1 = st.locations.get(hid(a[0], 'location')) ?? {x: 0, y: 0}
    const l2 = st.locations.get(hid(a[1], 'location')) ?? {x: 0, y: 0}
    return makeRect(l1.x, l1.y, l2.x, l2.y)
  })
  reg('OffsetRectBJ', a => {
    const r = st.rects.get(hid(a[0], 'rect'))
    if (r) {
      const dx = num(a[1]), dy = num(a[2])
      r.minX += dx; r.maxX += dx
      r.minY += dy; r.maxY += dy
    }
    return a[0]
  })
  reg('GetCurrentCameraBoundsMapRectBJ', () => vm.natives.get('GetPlayableMapRect')!([], vm))
  reg('SetBlightRadiusLocBJ', a => {
    const l = st.locations.get(hid(a[2], 'location'))
    if (!l || !vm.natives.has('SetBlight')) return null
    return vm.natives.get('SetBlight')!([a[1], l.x, l.y, a[3], a[0]], vm)
  })
  reg('IsPointBlightedBJ', a => {
    const l = st.locations.get(hid(a[0], 'location'))
    if (!l || !vm.natives.has('IsPointBlighted')) return false
    return vm.natives.get('IsPointBlighted')!([l.x, l.y], vm)
  })
  reg('SetDestructableMaxLifeBJ', a => {
    const d = st.destructables.get(hid(a[0], 'destructable'))
    if (d) { d.maxLife = Math.max(1, num(a[1])); d.life = Math.min(d.life, d.maxLife) }
    return null
  })
  reg('SetDestructableLifePercentBJ', a => {
    const d = st.destructables.get(hid(a[0], 'destructable'))
    if (d) d.life = Math.max(0, Math.min(d.maxLife, (d.maxLife * num(a[1], 100)) / 100))
    return null
  })
  reg('IsDestructableInvulnerableBJ', a => Boolean(st.destructables.get(hid(a[0], 'destructable'))?.invulnerable))
  reg('TerrainDeformationWaveBJ', () => makeTerrainDeformHandle())
  reg('TerrainDeformationRandomBJ', () => makeTerrainDeformHandle())
  reg('GetAbilityEffectById', () => '')
  reg('AddSpellEffectById', a => vm.natives.get('AddSpecialEffect')!(['', a[2], a[3]], vm))
  reg('AddSpellEffectByIdLoc', a => vm.natives.get('AddSpecialEffectLoc')!(['', a[2]], vm))
  reg('AddSpellEffectTargetById', a => vm.natives.get('AddSpecialEffectTarget')!(['', a[2], a[3]], vm))
  reg('GetSoundIsPlaying', () => false)
  reg('GetSoundFileDurationBJ', () => 1.5)
  reg('PanCameraTo', a => { st.panPlayerCamera(st.humanWcPlayer, num(a[0]), num(a[1]), 0); return null })
  reg('PanCameraToTimedLocWithZForPlayer', a => {
    const p = hid(a[0], 'player'), l = st.locations.get(hid(a[1], 'location'))
    if (l) st.panPlayerCamera(p, l.x, l.y, num(a[3]))
    return null
  })
  reg('GetCameraTargetPositionX', () => st.resolveCameraTargetWc3().wx)
  reg('GetCameraTargetPositionY', () => st.resolveCameraTargetWc3().wy)
  reg('GetCameraTargetPositionZ', () => st.resolveCameraTargetWc3().wz)
  reg('SetCameraField', a => { st.setCameraField(int(a[0]), num(a[1]), num(a[2])); return null })
  reg('SetCameraFieldForPlayer', a => { st.setCameraField(int(a[1]), num(a[2]), num(a[3]), hid(a[0], 'player')); return null })
  reg('AdjustCameraFieldBJ', a => {
    const fid = int(a[0])
    st.setCameraField(fid, st.getCameraField(fid) + num(a[1]), num(a[2]))
    return null
  })
  reg('SetCameraTargetController', a => {
    const u = actorOf(a[0])
    st.setCameraLock(u ? u.id : null, num(a[1]), num(a[2]), bool(a[3]))
    return null
  })
  reg('SetCameraTargetControllerNoZForPlayer', a => {
    if (hid(a[0], 'player') === st.humanWcPlayer) {
      const u = actorOf(a[1])
      st.setCameraLock(u ? u.id : null, num(a[2]), num(a[3]), bool(a[4]))
    }
    return null
  })
  reg('SetCameraOrientController', a => {
    const u = actorOf(a[0])
    st.setCameraLock(u ? u.id : null, num(a[1]), num(a[2]), true)
    return null
  })
  reg('SetCameraOrientControllerForPlayerBJ', a => {
    if (hid(a[0], 'player') === st.humanWcPlayer) {
      const u = actorOf(a[1])
      st.setCameraLock(u ? u.id : null, num(a[2]), num(a[3]), true)
    }
    return null
  })
  reg('ResetToGameCamera', a => { st.resetGameCamera(num(a[0])); return null })
  reg('ResetToGameCameraBJ', a => { st.resetGameCamera(num(a[0])); return null })
  reg('ResetToGameCameraForPlayer', a => { st.resetGameCamera(num(a[1]), hid(a[0], 'player')); return null })
  reg('SetCineFilterTexture', a => { st.cineFilter.texture = str(a[0]); return null })
  reg('SetCineFilterBlendMode', a => { st.cineFilter.blendMode = int(a[0]); return null })
  reg('SetCineFilterDuration', a => { st.cineFilter.durationSec = Math.max(0, num(a[0])); return null })
  reg('SetCineFilterStartColor', a => {
    st.cineFilter.startR = int(a[0]); st.cineFilter.startG = int(a[1])
    st.cineFilter.startB = int(a[2]); st.cineFilter.startA = int(a[3], 255)
    return null
  })
  reg('SetCineFilterEndColor', a => {
    st.cineFilter.endR = int(a[0]); st.cineFilter.endG = int(a[1])
    st.cineFilter.endB = int(a[2]); st.cineFilter.endA = int(a[3], 255)
    return null
  })
  reg('DisplayCineFilter', a => { st.emitCineFilter(bool(a[0])); return null })
  reg('DisplayCineFilterBJ', a => { st.emitCineFilter(bool(a[0])); return null })
  reg('IsCineFilterDisplayed', () => st.cineFilter.displayed)
  reg('AbortCinematicFadeBJ', () => { st.emitCineFilter(false); return null })
  reg('CinematicFadeBJ', a => {
    st.emitCinematicFade(int(a[0]), num(a[1], 1), num(a[3], 0), num(a[4], 0), num(a[5], 0), num(a[6], 0))
    return null
  })
  reg('CinematicFadeCommonBJ', a => {
    // (red%, green%, blue%, duration, tex, startTrans%, endTrans%)
    st.cineFilter.texture = str(a[4])
    st.cineFilter.durationSec = Math.max(0, num(a[3]))
    const r = Math.round((num(a[0]) * 255) / 100)
    const g = Math.round((num(a[1]) * 255) / 100)
    const b = Math.round((num(a[2]) * 255) / 100)
    st.cineFilter.startR = r; st.cineFilter.startG = g; st.cineFilter.startB = b
    st.cineFilter.endR = r; st.cineFilter.endG = g; st.cineFilter.endB = b
    st.cineFilter.startA = Math.round(((100 - num(a[5])) * 255) / 100)
    st.cineFilter.endA = Math.round(((100 - num(a[6])) * 255) / 100)
    st.emitCineFilter(true)
    return null
  })
  reg('CinematicFilterGenericBJ', a => {
    // (duration, bmode, tex, r0%, g0%, b0%, trans0%, r1%, g1%, b1%, trans1%)
    st.cineFilter.durationSec = Math.max(0, num(a[0]))
    st.cineFilter.blendMode = int(a[1])
    st.cineFilter.texture = str(a[2])
    st.cineFilter.startR = Math.round((num(a[3]) * 255) / 100)
    st.cineFilter.startG = Math.round((num(a[4]) * 255) / 100)
    st.cineFilter.startB = Math.round((num(a[5]) * 255) / 100)
    st.cineFilter.startA = Math.round(((100 - num(a[6])) * 255) / 100)
    st.cineFilter.endR = Math.round((num(a[7]) * 255) / 100)
    st.cineFilter.endG = Math.round((num(a[8]) * 255) / 100)
    st.cineFilter.endB = Math.round((num(a[9]) * 255) / 100)
    st.cineFilter.endA = Math.round(((100 - num(a[10])) * 255) / 100)
    st.emitCineFilter(true)
    return null
  })
  reg('CameraSetupGetDestPositionX', a => st.cameraSetups.get(hid(a[0], 'camerasetup'))?.wx ?? 0)
  reg('CameraSetupGetDestPositionY', a => st.cameraSetups.get(hid(a[0], 'camerasetup'))?.wy ?? 0)
  reg('CameraSetupGetField', () => 0)
  reg('CameraSetupApply', a => vm.natives.get('CameraSetupApplyForceDuration')!([a[0], a[1], 0], vm))
  reg('CameraSetupApplyForceDurationWithZ', a => vm.natives.get('CameraSetupApplyForceDuration')!([a[0], a[1], a[3]], vm))
  reg('IsFoggedToPlayer', () => false)
  reg('IsMaskedToPlayer', () => false)
  reg('IsDawnDuskEnabled', () => true)
  reg('IsNoDefeatCheat', () => false)
  reg('PreloadGenClear', () => { st.preloadGenClear(); return null })
  reg('PreloadGenStart', () => null)
  reg('Preload', a => { st.preloadLine(str(a[0])); return null })
  reg('PreloadStart', () => null)
  reg('PreloadEnd', () => null)
  reg('PreloadGenEnd', a => { st.preloadGenEnd(str(a[0])); return null })
  reg('Preloader', a => {
    const key = st.normPreloadPath(str(a[0]))
    const script = st.preloadFiles.get(key)
    if (!script) return null
    try {
      const parsed = parseJassSource(script)
      for (const [fnName, fnAst] of parsed.functions) {
        vm.functions.set(fnName, fnAst)
      }
      if (vm.functions.has('PreloadFiles')) {
        vm.runSync('PreloadFiles', [])
      }
    } catch {
      // Ignore malformed third-party preload text fragments
    }
    return null
  })

  for (const noop of [
    'SetMapName', 'SetMapDescription', 'SetPlayers', 'SetTeams', 'SetGamePlacement',
    'SetStartLocPrioCount', 'SetStartLocPrio', 'SetDayNightModels', 'SetTerrainFogEx', 'SetTerrainFogExBJ', 'NewSoundEnvironment',
    'SetAmbientDaySound', 'SetAmbientNightSound', 'SetMapMusic', 'ClearMapMusic', 'ClearMapMusicBJ',
    'PlayMusic', 'PlayMusicBJ', 'StopMusicBJ', 'SetMusicVolume', 'SetMusicVolumeBJ',
    'PlayThematicMusic', 'PlayThematicMusicBJ', 'PlayThematicMusicEx', 'PlayThematicMusicExBJ',
    'EndThematicMusic', 'EndThematicMusicBJ', 'SetSoundChannel', 'SetSoundVolume',
    'SetSoundPitch', 'SetSoundPosition', 'RegisterStackedSound', 'AttachSoundToUnit',
    'PlaySoundOnUnitBJ', 'PlaySoundAtPointBJ', 'KillSoundWhenDone',
    'VolumeGroupSetVolume', 'VolumeGroupSetVolumeBJ', 'VolumeGroupReset', 'VolumeGroupResetBJ',
    'RemoveWeatherEffect', 'EnableDawnDusk',
    'CinematicFadeBJ', 'SetCinematicScene', 'EndCinematicScene', 'EnableUserControl',
    'SetUserControlForceOff', 'SetUserControlForceOn', 'EnableUserUI', 'ShowInterface',
    'ShowInterfaceForceOff', 'ShowInterfaceForceOn', 'PauseCompAI', 'SetMapFlag',
    'UnitMakeAbilityPermanent', 'SetItemDroppable', 'SetItemPawnable',
    'SetTextTagFadepoint', 'SetUnitAnimationByIndex', 'AddUnitAnimationProperties', 'AddUnitAnimationPropertiesBJ',
    'QueueUnitAnimationBJ', 'SetUnitLookAt', 'ResetUnitLookAt', 'SetUnitPathing', 'SetSoundParamsFromLabel',
    'RemoveAllGuardPositions', 'RemoveGuardPosition', 'RecycleGuardPosition',
    'PauseGameOn', 'PauseGame', 'PauseGameOff', 'SetGameDifficulty', 'SetGameSpeed',
    'LockGameSpeedBJ', 'UnlockGameSpeedBJ', 'SetResourceAmount', 'AddResourceAmount',
    'SetUnitUseFood', 'UpdateStockAvailability', 'SetPlayerColorBJ', 'SetPlayerOnScoreScreenBJ',
    'SetPlayerSlotAvailable', 'SetPlayerMaxHeroesAllowed', 'SetAllyColorFilterState',
    'SetCreepCampFilterState', 'ForceCinematicSubtitles', 'ForceCinematicSubtitlesBJ',
    'EnableOcclusion', 'EnableOcclusionBJ', 'FlashQuestDialogButtonBJ',
    'MultiboardAllowDisplay', 'MultiboardAllowDisplayBJ', 'MultiboardSetItemIcon', 'MultiboardSetItemIconBJ',
    'MultiboardSetTitleTextColor', 'MultiboardSetTitleTextColorBJ', 'MultiboardSetItemsStyle',
    'MultiboardSetItemsWidth', 'TimerDialogSetTimeColor', 'TimerDialogSetTimeColorBJ',
    'TimerDialogSetTitleColor', 'TimerDialogSetTitleColorBJ',
    'SetCameraField', 'SetCameraFieldForPlayer', 'SetCameraQuickPositionForPlayer', 'SetCameraQuickPositionLocForPlayer',
    'SetCameraTargetControllerNoZForPlayer', 'CameraSetEQNoiseForPlayer', 'CameraSetTargetNoiseForPlayer',
    'CameraClearNoiseForPlayer', 'CameraSetSmoothingFactor', 'CameraSetSmoothingFactorBJ', 'CameraResetSmoothingFactorBJ',
    'SetDoodadAnimation', 'SetDoodadAnimationBJ', 'SetDoodadAnimationRect', 'SetDoodadAnimationRectBJ',
    'SetImageColor', 'SetImageColorBJ', 'SetImageRender', 'SetImageRenderAlways', 'ShowImage', 'ShowImageBJ',
    'SetUbersplatRender', 'SetUbersplatRenderAlways', 'ShowUbersplat', 'ShowUbersplatBJ', 'ResetUbersplat', 'DestroyUbersplat',
    'SuspendHeroXP', 'SuspendHeroXPBJ', 'TerrainDeformationRipple', 'TerrainDeformationRippleBJ',
    'UnitAddIndicator', 'UnitAddIndicatorBJ',
    'UnitShareVision', 'UnitShareVisionBJ', 'UnitWakeUp', 'UnitWakeUpBJ',
    'InitCustomTeams', 'InitGenericPlayerSlots', 'MeleeStartingVisibility', 'MeleeStartingHeroLimit',
    'MeleeGrantHeroItems', 'MeleeStartingResources', 'MeleeStartingUnits', 'MeleeStartingUnitsForPlayer', 'StartMeleeAI',
    'ResetToGameCameraForPlayer', 'StopMusic', 'SetSkyModel', 'ResumeMusic', 'QueueUnitAnimation',
    'DestroyCondition', 'CommandAI', 'StartCampaignAI', 'DoNotSaveReplay', 'SetSoundDistances',
    'SetSoundDistanceCutoff', 'SetSoundConeAngles', 'SetSoundConeOrientation', 'ConfigureNeutralVictim',
    'DelayedSuspendDecayCreate', 'InitQueuedTriggers', 'InitRescuableBehaviorBJ', 'InitDNCSounds',
    'InitMapRects', 'InitSummonableCaps', 'DetectGameStarted',
    'Preload', 'PreloadEnd', 'PreloadStart', 'Preloader',
    'CameraSetSourceNoiseEx', 'CameraSetTargetNoiseEx', 'ResetToGameCamera', 'ResetToGameCameraBJ',
    'RotateCameraAroundLocBJ', 'SetCameraOrientController', 'SetCameraOrientControllerForPlayerBJ',
    'SetCameraTargetController', 'CinematicFilterGenericBJ', 'DisplayCineFilter',
    'ResetTerrainFog', 'ResetTerrainFogBJ', 'SetWaterBaseColor', 'SetWaterBaseColorBJ',
    'SetDestAnimationSpeedPercent', 'SetDestructableAnimationSpeed', 'SetUnitBlendTime',
    'UnitGenerateAlarms', 'UnitIgnoreAlarm', 'UnitIgnoreAlarmToggled', 'UnitCanSleep', 'UnitCanSleepPerm',
    'UnitSetUsesAltIcon', 'UnitSetUsesAltIconBJ', 'SetAltMinimapIcon', 'EnableCreepSleepBJ',
    'ForceUIKey', 'ForceUIKeyBJ', 'ForceUICancel', 'ForceUICancelBJ',
    'SetPlayerOnScoreScreen', 'SetPlayerTaxRate', 'SetPlayerTaxRateBJ', 'GetPlayerTaxRate',
    'ChangeLevel', 'SetNextLevel', 'SetNextLevelBJ', 'SetMissionAvailableBJ', 'SetCampaignAvailableBJ',
    'SetCinematicAvailableBJ', 'SetCampaignMenuRace', 'SetCampaignMenuRaceBJ', 'SetCampaignMenuRaceEx',
    'CopySaveGameBJ', 'RemoveSaveDirectoryBJ', 'SaveAndChangeLevelBJ', 'SaveAndLoadGameBJ',
    'ReloadGameCachesFromDisk', 'FlushStoredMissionBJ',
    'SetMapMusicIndexedBJ', 'SetSoundOffsetBJ', 'SetSoundPlayPosition', 'SetSoundVolumeBJ',
    'SetSpeechVolumeGroupsBJ', 'SetCineModeVolumeGroupsBJ', 'WaitForSoundBJ',
    'PlayDialogueFromSpeakerEx', 'PlayDialogueFromSpeakerTypeEx', 'SetDialogueSpeakerNameKey', 'SetDialogueTextKey',
    'SetSoundFacialAnimationGroupLabel', 'SetSoundFacialAnimationLabel', 'SetSoundFacialAnimationSetFilepath',
    'SetWaterDeforms',
    'EnableMinimapFilterButtons', 'PingMinimapForPlayer', 'PingMinimapForForce',
    'EnableSelect', 'EnableDragSelect', 'SetReservedLocalHeroButtons', 'LockGuardPosition',
    'ResumeMusicBJ', 'SetSoundPositionLocBJ', 'AttachSoundToUnitBJ', 'KillSoundWhenDoneBJ',
    'SetStackedSoundBJ', 'PlaySoundFromOffsetBJ',
    'DisplayCineFilterBJ', 'SetCineFilterTexture', 'SetCineFilterBlendMode', 'SetCineFilterTexMapFlags',
    'SetCineFilterStartUV', 'SetCineFilterEndUV', 'SetCineFilterStartColor', 'SetCineFilterEndColor',
    'SetCineFilterDuration', 'AbortCinematicFadeBJ', 'CinematicFadeCommonBJ', 'ContinueCinematicFadeAfterBJ',
    'FinishCinematicFadeAfterBJ', 'CancelCineSceneBJ', 'SetCineModeVolumeGroupsImmediateBJ', 'DoTransmissionBasicsXYBJ',
    'CameraSetSourceNoise', 'CameraSetTargetNoise', 'CameraSetSourceNoiseForPlayer',
    'SetCameraBoundsToRect', 'AdjustCameraBoundsForPlayerBJ',
    'SetFogStateRect', 'EnableWorldFogBoundary', 'EnableWorldFogBoundaryBJ',
    'PreloadGenClear', 'PreloadGenStart', 'PreloadGenEnd',
    'CachePlayerHeroData', 'Cheat', 'QueuedTriggerClearInactiveBJ',
    'MeleeStartingAI', 'MeleeInitVictoryDefeat', 'MeleeClearExcessUnits',
  ]) {
    if (!vm.natives.has(noop)) reg(noop, () => null)
  }

  initBlizzardGlobals(vm, st)
}

export function initBlizzardGlobals(vm: JassVm, st: Wc3UgcRuntimeState): void {
  vm.natives.get('GetPlayersAll')?.([], vm)
  for (let i = 0; i < 16; i++) {
    if (!isJassHandle(vm.getGlobalArray('bj_FORCE_PLAYER', i), 'force')) {
      const id = st.allocId()
      st.forces.set(id, new Set([i]))
      vm.setGlobalArray('bj_FORCE_PLAYER', i, makeJassHandle('force', id))
    }
  }
  const stdFilters: readonly [string, string][] = [
    ['filterIssueHauntOrderAtLocBJ', 'IssueHauntOrderAtLocBJFilter'],
    ['filterGetUnitsInRectOfPlayer', 'GetUnitsInRectOfPlayerFilter'],
    ['filterGetUnitsOfTypeIdAll', 'GetUnitsOfTypeIdAllFilter'],
    ['filterGetUnitsOfPlayerAndTypeId', 'GetUnitsOfPlayerAndTypeIdFilter'],
    ['filterMeleeTrainedUnitIsHeroBJ', 'MeleeTrainedUnitIsHeroBJFilter'],
    ['filterLivingPlayerUnitsOfTypeId', 'LivingPlayerUnitsOfTypeIdFilter'],
  ]
  for (const [globName, fnName] of stdFilters) {
    if (!isJassHandle(vm.getGlobal(globName), 'boolexpr')) {
      const id = st.allocId()
      st.boolExprs.set(id, fnName)
      vm.setGlobal(globName, makeJassHandle('boolexpr', id), 'boolexpr')
    }
  }
  const stdSounds: readonly [string, string][] = [
    ['bj_rescueSound', 'Sound\\Interface\\Rescue.wav'],
    ['bj_questDiscoveredSound', 'Sound\\Interface\\QuestNew.wav'],
    ['bj_questUpdatedSound', 'Sound\\Interface\\QuestLog.wav'],
    ['bj_questCompletedSound', 'Sound\\Interface\\QuestCompleted.wav'],
    ['bj_questFailedSound', 'Sound\\Interface\\QuestFailed.wav'],
    ['bj_questHintSound', 'Sound\\Interface\\Hint.wav'],
    ['bj_questSecretSound', 'Sound\\Interface\\SecretFound.wav'],
    ['bj_questItemAcquiredSound', 'Sound\\Interface\\ItemReceived.wav'],
    ['bj_questWarningSound', 'Sound\\Interface\\Warning.wav'],
    ['bj_victoryDialogSound', 'Sound\\Interface\\QuestCompleted.wav'],
    ['bj_defeatDialogSound', 'Sound\\Interface\\QuestFailed.wav'],
  ]
  for (const [globName, sndPath] of stdSounds) {
    if (!isJassHandle(vm.getGlobal(globName), 'sound')) {
      const id = st.allocId()
      st.sounds.set(id, {path: sndPath, durationMs: 1500, volume: 1, pitch: 1, playing: false})
      vm.setGlobal(globName, makeJassHandle('sound', id), 'sound')
    }
  }
  if (st.world) {
    const playRect = vm.natives.get('GetPlayableMapRect')?.([], vm)
    if (playRect && !isJassHandle(vm.getGlobal('bj_mapInitialCameraBounds'), 'rect')) {
      vm.setGlobal('bj_mapInitialCameraBounds', playRect, 'rect')
    }
  }
  for (const gName of ['bj_suspendDecayBoneGroup', 'bj_suspendDecayFleshGroup']) {
    if (!isJassHandle(vm.getGlobal(gName), 'group')) {
      const gid = st.allocId()
      st.groups.set(gid, new Set())
      vm.setGlobal(gName, makeJassHandle('group', gid), 'group')
    }
  }
}
