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
import type {Wc3UgcRuntimeState} from './state.ts'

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
  reg('Player', a => makeJassHandle('player', Math.max(0, Math.min(15, int(a[0])))))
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
  reg('GetPlayerState', a => {
    const p = hid(a[0], 'player'), stateId = int(a[1])
    const team = st.wc3ToTeam(p)
    if (stateId === 1) return Math.floor(st.world.money[team] ?? 0)
    if (stateId === 2) return Math.floor(st.world.gas[team] ?? 0)
    if (stateId === 4) return st.playerFoodCaps.get(p) ?? 100
    if (stateId === 5) return st.getPlayerFoodUsed(p)
    if (stateId === 6) return 100
    return 0
  })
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
  reg('SetPlayerHandicapXP', () => null)
  reg('SetPlayerAbilityAvailable', () => null)
  reg('SetPlayerAbilityAvailableBJ', () => null)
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
  reg('SetPlayerTechResearched', () => null)
  reg('SetPlayerTechResearchedSwap', () => null)
  reg('GetPlayerTechResearched', () => true)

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
  reg('IsTerrainPathableBJ', a => {
    const loc = st.locations.get(hid(a[0], 'location'))
    if (!loc) return false
    const p = {x: st.toWorldX(loc.x), y: st.toWorldY(loc.y)}
    return !st.world.nav.clear(p, p, [], 8)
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
    for (let i = 0; i < count; i++) {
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
    const u = actorOf(a[0])
    return u ? st.toWc3X(u.x) : 0
  })
  reg('GetWidgetY', a => {
    if (isJassHandle(a[0], 'item')) { const it = st.items.get(a[0].id); return it ? st.toWc3Y(it.y) : 0 }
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
    if (t === 2) return D[u.kind].building
    if (t === 3) return u.flying
    if (t === 4) return !u.flying
    if (t === 10 || t === 14) return u.timedLifeMax > 0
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
    if (!u || !loc) return false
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
  reg('GetUnitPointValue', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.pointValue ?? 100) : 0 })
  reg('SetUnitAcquireRange', () => null)
  reg('SetUnitAnimation', a => { const u = actorOf(a[0]); if (u) u.scriptAnim = str(a[1]); return null })
  reg('SetUnitAnimationWithRarity', a => { const u = actorOf(a[0]); if (u) u.scriptAnim = str(a[1]); return null })
  reg('ResetUnitAnimation', a => { const u = actorOf(a[0]); if (u) u.scriptAnim = undefined; return null })
  reg('SetUnitTimeScale', () => null)
  reg('SetUnitTimeScalePercent', () => null)
  reg('SetUnitColor', () => null)
  reg('GetUnitDefaultFlyHeight', () => 0)
  reg('SetUnitVertexColor', () => null)
  reg('SetUnitVertexColorBJ', () => null)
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
      const ok = ext.abilities.delete(code)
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
  reg('UnitHasBuffBJ', () => false)

  // Orders & Triggered Damage
  const issuePoint = (u: ReturnType<typeof actorOf>, orderName: string, wx: number, wy: number): boolean => {
    if (!u || u.hp <= 0) return false
    const x = st.toWorldX(wx), y = st.toWorldY(wy)
    const ord = orderName.toLowerCase()
    u.finish(true)
    if (ord === 'attack' || ord === 'smart') u.enqueue({action: 'advance', x, y})
    else if (ord === 'patrol') u.enqueue({action: 'patrol', x, y, originX: u.x, originY: u.y})
    else u.enqueue({action: 'move', x, y})
    return true
  }
  reg('IssuePointOrder', a => issuePoint(actorOf(a[0]), str(a[1]), num(a[2]), num(a[3])))
  reg('IssuePointOrderLoc', a => {
    const l = st.locations.get(hid(a[2], 'location'))
    return l ? issuePoint(actorOf(a[0]), str(a[1]), l.x, l.y) : false
  })
  reg('IssueTargetOrder', a => {
    const u = actorOf(a[0]), ord = str(a[1]).toLowerCase(), t = actorOf(a[2])
    if (!u || !t || u.hp <= 0 || t.hp <= 0) return false
    u.finish(true)
    if (ord === 'move' || ord === 'follow') u.enqueue({action: 'move', x: t.x, y: t.y})
    else u.enqueue({action: 'attack', target: t.id})
    return true
  })
  reg('IssueImmediateOrder', a => {
    const u = actorOf(a[0]), ord = str(a[1]).toLowerCase()
    if (!u || u.hp <= 0) return false
    u.finish(true)
    if (ord === 'holdposition') u.enqueue({action: 'hold'})
    return true
  })
  reg('UnitDamageTarget', a => {
    st.scriptSpellEffects++
    const src = actorOf(a[0]), target = actorOf(a[1]), raw = num(a[2])
    if (!target || target.hp <= 0 || target.invulnerable || raw <= 0) return false
    const dealt = Math.max(1, spellDamage(target, raw, 'warcraft'))
    target.hp = Math.max(0, target.hp - dealt)
    target.flash = 5
    if (src) {
      target.lastHitSourceId = src.id
      target.lastHitTeam = src.team
    }
    if (target.hp <= 0) {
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

  reg('CreateGroup', () => { const id = st.allocId(); st.groups.set(id, new Set()); return makeJassHandle('group', id) })
  reg('DestroyGroup', a => { st.groups.delete(hid(a[0], 'group')); return null })
  reg('GroupClear', a => { st.groups.get(hid(a[0], 'group'))?.clear(); return null })
  reg('GroupAddUnit', a => { st.groups.get(hid(a[0], 'group'))?.add(hid(a[1], 'unit')); return null })
  reg('GroupRemoveUnit', a => { st.groups.get(hid(a[0], 'group'))?.delete(hid(a[1], 'unit')); return null })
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
  reg('GroupEnumUnitsOfType', () => null)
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
  reg('EnumDestructablesInCircleBJ', a => {
    const rad = num(a[0]) * WORLD_SCALE
    const loc = st.locations.get(hid(a[1], 'location'))
    const fn = codeFn(a[2])
    if (!loc || !fn || rad <= 0) return null
    const cx = st.toWorldX(loc.x), cy = st.toWorldY(loc.y)
    for (const u of [...st.world.actors]) {
      if (u.hp <= 0 || u.resource?.appearance !== 'tree') continue
      if (detHypot(u.x - cx, u.y - cy) <= rad) {
        vm.enumDestructableStack.push(u.id)
        try { vm.runSync(fn) } finally { vm.enumDestructableStack.pop() }
      }
    }
    return null
  })
  reg('GetEnumDestructable', () => {
    const id = vm.enumDestructableStack[vm.enumDestructableStack.length - 1]
    return id ? makeJassHandle('destructable', id) : null
  })
  reg('GetDestructableMaxLife', a => {
    const u = st.world.findAny(hid(a[0], 'destructable'))
    return u?.maxHp ?? 100
  })
  reg('EnumItemsInRect', a => {
    const r = st.rects.get(hid(a[0], 'rect')), fn = codeFn(a[2])
    if (!r || !fn) return null
    for (const it of [...st.items.values()]) {
      if (it.holderActorId !== undefined || it.removed) continue
      if (st.rectContainsWorld(r, it.x, it.y)) {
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
    st.triggers.set(id, {id, enabled: true, destroyed: false, execCount: 0, conditions: [], actions: [], bindings: []})
    return makeJassHandle('trigger', id)
  })
  reg('DestroyTrigger', a => {
    const t = st.triggers.get(hid(a[0], 'trigger'))
    if (t) { t.destroyed = true; t.enabled = false; st.triggers.delete(t.id) }
    return null
  })
  reg('EnableTrigger', a => { const t = st.triggers.get(hid(a[0], 'trigger')); if (t) t.enabled = true; return null })
  reg('DisableTrigger', a => { const t = st.triggers.get(hid(a[0], 'trigger')); if (t) t.enabled = false; return null })
  reg('TriggerAddCondition', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), fn = st.boolExprs.get(hid(a[1], 'boolexpr'))
    if (t && fn) t.conditions.push(fn)
    return makeJassHandle('triggercondition', st.allocId())
  })
  reg('TriggerAddAction', a => {
    const t = st.triggers.get(hid(a[0], 'trigger')), fn = codeFn(a[1])
    if (t && fn) t.actions.push(fn)
    return makeJassHandle('triggeraction', st.allocId())
  })
  reg('TriggerEvaluate', a => {
    const t = st.triggers.get(hid(a[0], 'trigger'))
    if (!t || t.destroyed) return false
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
  reg('TriggerRegisterGameStateEvent', () => null)

  // Event Getters
  reg('GetTriggeringTrigger', () => {
    const id = vm.currentContext.triggerId
    return id ? makeJassHandle('trigger', id) : null
  })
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
  reg('GetSpellTargetLoc', () => {
    const loc = vm.currentContext.spellTargetLoc
    return loc ? makeLoc(st.toWc3X(loc.x), st.toWc3Y(loc.y)) : makeLoc(0, 0)
  })
  reg('GetLearnedSkill', () => vm.currentContext.learnedSkillId ?? 0)
  reg('GetLearnedSkillBJ', () => vm.currentContext.learnedSkillId ?? 0)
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
    return a[0]
  })
  reg('TimerGetRemaining', a => {
    const t = st.timers.get(hid(a[0], 'timer'))
    return t && t.running ? Math.max(0, (t.dueTick - st.world.tick) / HZ) : 0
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

  // Camera, Fog, Pings, Victory/Defeat & Audio stubs
  reg('GetCameraMargin', () => 256)
  reg('SetCameraBounds', () => null)
  reg('SetCameraBoundsToRectForPlayerBJ', () => null)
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
  reg('FogEnable', a => { if (!bool(a[0])) st.world.cheats.mapRevealed = true; return null })
  reg('FogEnableOff', () => { st.world.cheats.mapRevealed = true; return null })
  reg('FogEnableOn', () => { st.world.cheats.mapRevealed = false; return null })
  reg('FogMaskEnable', a => { if (!bool(a[0])) st.world.cheats.mapRevealed = true; return null })
  reg('CreateFogModifierRadiusLoc', a => {
    if (int(a[1]) === 4) st.world.cheats.mapRevealed = true
    return makeJassHandle('fogmodifier', st.allocId())
  })
  reg('CreateFogModifierRadiusLocBJ', a => {
    if (bool(a[0]) && int(a[2]) === 4) st.world.cheats.mapRevealed = true
    return makeJassHandle('fogmodifier', st.allocId())
  })
  reg('CreateFogModifierRectBJ', a => {
    if (bool(a[0]) && int(a[2]) === 4) st.world.cheats.mapRevealed = true
    return makeJassHandle('fogmodifier', st.allocId())
  })
  reg('FogModifierStart', () => { st.world.cheats.mapRevealed = true; return null })
  reg('FogModifierStop', () => null)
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
  ]) reg(fn, a => htGet(a, null))
  reg('HaveSavedInteger', a => Boolean(st.hashtables.get(hid(a[0], 'hashtable'))?.has(`${int(a[1])}:${int(a[2])}`)))
  reg('HaveSavedReal', a => vm.natives.get('HaveSavedInteger')!(a, vm))
  reg('HaveSavedHandle', a => vm.natives.get('HaveSavedInteger')!(a, vm))
  reg('FlushChildHashtable', a => {
    const ht = st.hashtables.get(hid(a[0], 'hashtable')), prefix = `${int(a[1])}:`
    if (ht) for (const k of [...ht.keys()]) if (k.startsWith(prefix)) ht.delete(k)
    return null
  })
  reg('FlushParentHashtable', a => { st.hashtables.get(hid(a[0], 'hashtable'))?.clear(); return null })

  // 10. Visual FX, Weather, Sound & Config No-Ops
  reg('AddSpecialEffect', () => makeJassHandle('effect', st.allocId()))
  reg('AddSpecialEffectLoc', () => makeJassHandle('effect', st.allocId()))
  reg('AddSpecialEffectLocBJ', () => makeJassHandle('effect', st.allocId()))
  reg('AddSpecialEffectTarget', a => {
    const u = actorOf(a[1])
    if (u) st.world.emit('ready', u)
    return makeJassHandle('effect', st.allocId())
  })
  reg('AddSpecialEffectTargetUnitBJ', a => vm.natives.get('AddSpecialEffectTarget')!([a[2], a[1], a[0]], vm))
  reg('GetLastCreatedEffectBJ', () => vm.getGlobal('bj_lastCreatedEffect'))
  reg('DestroyEffect', () => null)
  reg('AddWeatherEffect', () => makeJassHandle('weathereffect', st.allocId()))
  reg('AddWeatherEffectSaveLast', () => makeJassHandle('weathereffect', st.allocId()))
  reg('EnableWeatherEffect', () => null)
  reg('CreateSound', () => makeJassHandle('sound', st.allocId()))
  reg('CreateSoundFromLabel', () => makeJassHandle('sound', st.allocId()))
  reg('CreateMIDISound', () => makeJassHandle('sound', st.allocId()))

  // Extended common.j & Blizzard.j APIs for advanced RPG maps (e.g. 守卫剑阁·纵横天下 2.5)
  reg('ExecuteFunc', a => { const fn = str(a[0]); if (fn) vm.spawnAction(fn, vm.currentContext, st.world.tick); return null })
  reg('SetUnitUserData', a => { const u = actorOf(a[0]), ext = u ? st.unitExtras.get(u.id) : undefined; if (ext) ext.userData = int(a[1]); return null })
  reg('GetUnitUserData', a => { const u = actorOf(a[0]); return u ? (st.unitExtras.get(u.id)?.userData ?? 0) : 0 })
  reg('SetWidgetLife', a => {
    if (isJassHandle(a[0], 'item')) { const it = st.items.get(a[0].id); if (it) it.life = Math.max(0, num(a[1])); return null }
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
    const aSpec = st.payload.abilities[chosenCode]
    const baseCode = aSpec?.baseRawcode ?? chosenCode
    if (oid === 852069 || baseCode === 'Aivs') {
      const tgt = targetUnit ?? caster
      tgt.fieldCloakTicks = Math.max(tgt.fieldCloakTicks, 10 * HZ)
      st.world.emitSpell(caster, 'Aivs', tgt, 10, 36, tgt, 'cast', tgt)
      return true
    }
    if (baseCode === 'AHhb' || baseCode === 'AOhw' || baseCode === 'ANhw' || baseCode === 'AChv' || baseCode === 'Ablo' || baseCode === 'Ainf') {
      const tgt = targetUnit && st.world.isAlly(caster.team, targetUnit.team) ? targetUnit : caster
      tgt.hp = Math.min(tgt.maxHp, tgt.hp + (aSpec?.dataA && aSpec.dataA > 5 ? aSpec.dataA : 100 * chosenRank))
      st.world.emitSpell(caster, 'AHhb', tgt, 0.7, 36, tgt, 'hit', tgt)
      return true
    }

    // Directional wave / laser beam dummy orders (e.g. 852218 Carrion Swarm / Shockwave in 诸葛亮-卧龙光线)
    const isWave = Boolean(
      targetPos && (
        oid === 852218 || oid === 852219 || oid === 852255 ||
        baseCode === 'AUcs' || baseCode === 'AOsh' || baseCode === 'AUim' || baseCode === 'ANbf'
      ),
    )
    if (isWave && targetPos) {
      const dx = targetPos.x - caster.x, dy = targetPos.y - caster.y
      const len = detHypot(dx, dy)
      const ux = len > 1 ? dx / len : 1, uy = len > 1 ? dy / len : 0
      const reach = 270
      const halfWidth = Math.max(48, Math.min(96, ((aSpec?.area ?? 120) * WORLD_SCALE)))
      const endPt = {x: caster.x + ux * reach, y: caster.y + uy * reach}
      const waveDmg = Math.max(100 + 50 * (chosenRank - 1), aSpec?.dataA && aSpec.dataA > 5 ? aSpec.dataA : 100)
      st.world.emitSpell(caster, baseCode === 'AUcs' ? 'AUcs' : 'AOsh', endPt, 0.7, halfWidth, undefined, 'cast', {x: caster.x, y: caster.y})
      for (const foe of st.world.actors.slice()) {
        if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || !st.world.isEnemy(caster.team, foe.team)) continue
        const rx = foe.x - caster.x, ry = foe.y - caster.y
        const along = rx * ux + ry * uy
        if (along < -24 || along > reach + 24) continue
        const perp = Math.abs(rx * uy - ry * ux)
        if (perp <= halfWidth + D[foe.kind].r) {
          vm.natives.get('UnitDamageTarget')!([makeJassHandle('unit', caster.id), makeJassHandle('unit', foe.id), waveDmg], vm)
        }
      }
      return true
    }

    const isStomp = oid === 852127 || oid === 852128 || baseCode === 'Awrg' || baseCode === 'Awrs' || baseCode === 'AHtc' || baseCode === 'AOws'
    const dmg = isStomp
      ? Math.max(70 + 55 * (chosenRank - 1), aSpec?.dataA && aSpec.dataA > 5 ? aSpec.dataA : 70)
      : Math.max(80 * chosenRank, (aSpec?.dataA && aSpec.dataA > 5 ? aSpec.dataA : 110 * chosenRank))
    if (targetUnit && st.world.isEnemy(caster.team, targetUnit.team) && !isStomp && (aSpec?.area ?? 0) <= 0) {
      if (oid === 852095 || baseCode === 'AHtb' || baseCode === 'ACtb') {
        targetUnit.rootTicks = Math.max(targetUnit.rootTicks, Math.round(1.6 * HZ))
        st.world.emitSpell(caster, 'AHtb', targetUnit, 0.55, 28, targetUnit, 'cast', {x: caster.x, y: caster.y})
      } else {
        st.world.emitSpell(caster, baseCode === 'AUfn' ? 'AUfn' : 'AOcl', targetUnit, 0.5, 32, targetUnit, 'hit', {x: caster.x, y: caster.y})
      }
      vm.natives.get('UnitDamageTarget')!([makeJassHandle('unit', caster.id), makeJassHandle('unit', targetUnit.id), dmg], vm)
      return true
    }
    const center = targetPos ?? (targetUnit ? {x: targetUnit.x, y: targetUnit.y} : {x: caster.x, y: caster.y})
    const rad = Math.max(96, Math.min(360, (aSpec?.area ?? 220) * WORLD_SCALE))
    st.world.emitSpell(caster, baseCode === 'Awrg' || baseCode === 'AUfn' ? 'AUfn' : 'AHtc', center, 1.0, rad, undefined, 'cast', center)
    for (const foe of st.world.actors.slice()) {
      if (foe.hp <= 0 || foe.hidden || foe.resource || foe.invulnerable || !st.world.isEnemy(caster.team, foe.team)) continue
      if (detHypot(foe.x - center.x, foe.y - center.y) <= rad) {
        if (isStomp && !D[foe.kind].building) {
          foe.rootTicks = Math.max(foe.rootTicks, 2 * HZ)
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
  reg('CreateQuestItemBJ', a => {
    const h = makeJassHandle('questitem', st.allocId())
    vm.setGlobal('bj_lastCreatedQuestItem', h, 'questitem')
    void a
    return h
  })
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
  reg('CreateDestructableZ', () => makeJassHandle('destructable', st.allocId()))
  reg('CreateDeadDestructableZ', () => makeJassHandle('destructable', st.allocId()))
  reg('GetLocalizedHotkey', a => str(a[0]))

  reg('KillDestructable', a => {
    const u = st.world.findAny(hid(a[0], 'destructable'))
    if (u && u.resource?.appearance === 'tree' && u.hp > 0) u.hp = 0
    return null
  })
  reg('DestructableRestoreLife', a => {
    const u = st.world.findAny(hid(a[0], 'destructable'))
    if (u && u.resource?.appearance === 'tree') u.hp = Math.max(1, Math.min(u.maxHp, num(a[1], 100)))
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

  for (const noop of [
    'SetMapName', 'SetMapDescription', 'SetPlayers', 'SetTeams', 'SetGamePlacement',
    'SetStartLocPrioCount', 'SetStartLocPrio', 'SetDayNightModels', 'SetTerrainFogEx', 'NewSoundEnvironment',
    'SetAmbientDaySound', 'SetAmbientNightSound', 'SetMapMusic', 'SetSoundChannel', 'SetSoundVolume',
    'SetSoundPitch', 'SetSoundDuration', 'AttachSoundToUnit', 'StartSound', 'StopSound', 'PlaySoundBJ',
    'PlaySoundOnUnitBJ', 'PlaySoundAtPointBJ', 'KillSoundWhenDone', 'StopSoundBJ', 'EndThematicMusic',
    'VolumeGroupSetVolume', 'VolumeGroupReset', 'RemoveWeatherEffect', 'SetTimeOfDay',
    'CinematicModeBJ', 'CinematicFadeBJ', 'SetCinematicScene', 'EndCinematicScene', 'EnableUserControl',
    'EnableUserUI', 'ShowInterface', 'PauseCompAI', 'SetMapFlag',
    'UnitMakeAbilityPermanent', 'TriggerRegisterPlayerKeyEventBJ', 'SetItemDroppable', 'SetItemPawnable',
    'SetTextTagFadepoint', 'SetUnitFlyHeight', 'SetUnitAnimationByIndex', 'QuestItemSetCompleted',
    'QuestItemSetDescription', 'SetUnitPathing', 'SetSoundParamsFromLabel',
    'TriggerRegisterPlayerStateEvent', 'RemoveAllGuardPositions', 'UnitRemoveBuffsEx',
    'UnitRemoveBuffs', 'PauseGameOn', 'StoreInteger', 'DestroyLightning',
    'SetUnitUseFood', 'UpdateStockAvailability', 'EnumDestructablesInRect', 'EnumDestructablesInRectAll',
    'SetTimeOfDayScale', 'SetCreepCampFilterState', 'ForceCinematicSubtitles', 'MultiboardSetItemsStyle',
    'MultiboardSetItemsWidth', 'FlushStoredMission', 'FlushGameCache', 'TriggerRegisterDeathEvent',
    'ResetToGameCameraForPlayer', 'StopMusic', 'SetSkyModel', 'ResumeMusic', 'QueueUnitAnimation',
    'DestroyCondition', 'CommandAI', 'StartCampaignAI', 'DoNotSaveReplay', 'SetSoundDistances',
    'SetSoundDistanceCutoff', 'SetSoundConeAngles', 'SetSoundConeOrientation', 'ConfigureNeutralVictim',
    'DelayedSuspendDecayCreate', 'InitQueuedTriggers', 'InitRescuableBehaviorBJ', 'InitDNCSounds',
    'InitMapRects', 'InitSummonableCaps', 'DetectGameStarted', 'TriggerRegisterUnitLifeEvent',
    'TriggerRegisterGameStateEventTimeOfDay',
  ]) reg(noop, () => null)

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
  if (st.world) {
    vm.natives.get('GetPlayableMapRect')?.([], vm)
  }
}
