import type { Actor } from './actor.ts'
import { Combat } from './combat.ts'
import { Movement } from './movement.ts'
import { Observer } from './observer.ts'
import { distance } from './path.ts'
import { Sc2Combat } from './sc2-combat.ts'
import { Sc2Engine } from './sc2-economy.ts'
import {
  D,
  DEATH_VISION_TICKS,
  HZ,
  installLocalRegion,
  type Frame,
  type MapLayout,
  type Pos,
  type StormPoint,
  type TerrainRegion,
} from './shared.ts'
import { World } from './world.ts'

/** Shifts Three.js peninsula Z (`[-256..+256]`) into non-negative domain `Pos.y` (`[0..512]`). */
export const MENU_DEFENSE_Z_OFFSET = 256
const REGION_WIDTH = 1472
const REGION_HEIGHT = 512

const MINERAL_SPOTS: readonly (readonly [number, number])[] = [
  [168, -155],
  [114, -108],
  [82, -46],
  [74, 22],
  [96, 88],
  [138, 140],
  [192, 172],
]

// Domain drop-off anchor aligned so its west delivery edge (`285 - 78 = 207`) matches the west cargo hatch
// of the original Main Menu showcase Command Center `makeBase` rendered at `[333, 25]` (`333 - 126 = 207`).
const COMMAND_CENTER_POS: readonly [number, number] = [285, 25]

// Rear base flank Bunkers positioned cleanly outside `makeBase`'s circular landing apron (`r = 136` around `[333, 25]`)
const BUNKER_SLOTS: readonly (readonly [number, number])[] = [
  [476, -150],
  [474, 152],
]

// --- Spacious 3-Rank Terran Bio Defense Formation (`火蝠前排 -> 医生居中 -> 机枪兵最后`) ---
// Positioned in front of the Command Center (`[333, 25]`) right along the Creep frontier (`x ≈ 735`) so the
// Command Center, SCVs, Bunkers, 3 infantry ranks, and uphill Zerg canyon ramp all fit in one 1.0x frame!
// Rank 1 (Front): 4 Firebats spaced across the ramp throat (`x = 730..748`, `z = -114..+114`)
const FIREBAT_SLOTS: readonly (readonly [number, number])[] = [
  [734, -114],
  [748, -36],
  [744, 40],
  [730, 114],
]

// Rank 2 (Middle): 3 Medics centered behind the Firebats (`~60..70 wu` center-to-center, strictly inside `MEDIC.range = 80`)
const MEDIC_SLOTS: readonly (readonly [number, number])[] = [
  [678, -74],
  [688, 2],
  [676, 76],
]

// Rank 3 (Rear): 10 Combat-Shield Marines in an asymmetric, staggered multi-depth skirmish scatter (`x = 544..610`, `z = -150..+142`)
// Every pair is >= 45.6 wu apart so silhouettes stay open while reading as an organic, non-grid battlefield firing line.
const MARINE_SLOTS: readonly (readonly [number, number])[] = [
  [568, -150],
  [604, -116],
  [574, -78],
  [610, -44],
  [544, -22],
  [594, 6],
  [558, 34],
  [606, 64],
  [570, 102],
  [598, 142],
]

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothRamp(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function lump(seed: number, ix: number, iz: number): number {
  let n = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function wave(seed: number, x: number, z = 0): number {
  const a = Math.floor(x)
  const b = Math.floor(z)
  let u = x - a
  let v = z - b
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  const r0 = lump(seed, a, b) * (1 - u) + lump(seed, a + 1, b) * u
  const r1 = lump(seed, a, b + 1) * (1 - u) + lump(seed, a + 1, b + 1) * u
  return r0 * (1 - v) + r1 * v
}

function lip(x: number): number {
  return 194 + wave(1, x / 68) * 26 + wave(7, x / 20) * 14 + wave(11, x / 5) * 7
}

function wall(x: number): number {
  return -236 - wave(3, x / 70) * 36 - wave(2, x / 17) * 11
}

export function menuRampCenterZ(x: number): number {
  return -8 - 0.115 * clamp(x - 890, 0, 520)
}

export function menuRampHalfW(x: number): number {
  return 82 + 24 * smoothRamp(1105, 1340, x)
}

export function menuRampFloorY(x: number, z = 0): number {
  const u1 = smoothRamp(885, 1210, x)
  const u2 = smoothRamp(1210, 1410, x)
  const ripple = u1 * 1.25 * (wave(19, x / 28, z / 26) - 0.48)
  return -0.17 + 72 * u1 + 10 * u2 + ripple
}

function peninsulaGrotto(x: number, z: number): number {
  const f = z - lip(x)
  const r = wall(x) - z
  const shoulder = Math.min(x - 965, Math.abs(z - menuRampCenterZ(x)) - menuRampHalfW(x))
  const off = Math.max(-x + 6, shoulder, x - 1445)
  const d = Math.max(f, r, off)
  const floorY = menuRampFloorY(x, z)
  if (d < -12) return floorY
  const a = wave(12, x / 95, z / 72)
  const b = wave(69, x / 40, z / 41)
  const c = wave(6, x / 13, z / 19)
  const e = wave(7, x / 4, z / 5)
  const base = clamp((d + 12) / 33, 0, 1)
  const rockRise = floorY + base * (4 + (a - 0.35) * 21 + b * 20 + c * 17 + e * 9 + Math.min(Math.max(0, d) * 0.44, 82) * (0.45 + b * 1.45))
  if (f > 0) {
    const seaDrop = -0.17 - clamp(f / 10, 0, 1) * (4.5 + f * (1.1 + a) + 7 * b + 25 * c + 8 * e)
    return seaDrop + (rockRise - seaDrop) * smoothRamp(-12, 24, Math.max(off, r))
  }
  return rockRise
}

function peninsulaWalkableAt(x: number, simY: number, padding = 0): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(simY) || !Number.isFinite(padding) || padding < 0) return false
  const pad = Math.min(20, Math.max(0, padding))
  if (x < 24 + pad || x > REGION_WIDTH - 24 - pad) return false
  if (simY < 24 + pad || simY > REGION_HEIGHT - 24 - pad) return false
  const z = simY - MENU_DEFENSE_Z_OFFSET
  const southMargin = lip(x) - 10 - pad - z
  const northMargin = z - (wall(x) + 14 + pad)
  if (southMargin < 0 || northMargin < 0) return false
  if (x > 910) {
    const half = menuRampHalfW(x) - 6 - pad * 0.75
    if (Math.abs(z - menuRampCenterZ(x)) > half) return false
  }
  return true
}

function buildMenuPeninsulaRegion(): TerrainRegion {
  const size = Object.freeze({ width: REGION_WIDTH, height: REGION_HEIGHT })
  const toSim = ([x, z]: readonly [number, number]): Pos => Object.freeze({ x, y: z + MENU_DEFENSE_Z_OFFSET })
  const starts = Object.freeze([
    Object.freeze({ id: 'terran-base', team: 0, x: COMMAND_CENTER_POS[0], y: COMMAND_CENTER_POS[1] + MENU_DEFENSE_Z_OFFSET }),
    Object.freeze({ id: 'zerg-ramp', team: 1, x: 1380, y: Math.round(menuRampCenterZ(1380) + MENU_DEFENSE_Z_OFFSET) }),
  ])
  const ores = Object.freeze(MINERAL_SPOTS.map(toSim))
  const bays = Object.freeze([
    Object.freeze({ x: 520, y: MENU_DEFENSE_Z_OFFSET }),
    Object.freeze({ x: 1320, y: Math.round(menuRampCenterZ(1320) + MENU_DEFENSE_Z_OFFSET) }),
  ])
  const layout: MapLayout = Object.freeze({
    id: 'local',
    starts,
    homes: starts,
    bays,
    ores,
    rocks: Object.freeze([]),
    relaySpots: Object.freeze([toSim([548, -148]), toSim([544, 142])]),
    turret: toSim([548, -148]),
    workerRally: Object.freeze([ores[3], ores[0]]),
    patrol: Object.freeze([toSim([836, 0]), starts[0]]),
  })
  const heightAt = (x: number, simY: number): number => peninsulaGrotto(x, simY - MENU_DEFENSE_Z_OFFSET)
  const walkable = (p: Pos, padding = 0): boolean => peninsulaWalkableAt(p.x, p.y, padding)
  const buildable = (p: Pos, r: number): boolean => p.x < 920 && peninsulaWalkableAt(p.x, p.y, Math.min(20, r * 0.5))
  const fieldAt = (x: number, simY: number): StormPoint => {
    const z = simY - MENU_DEFENSE_Z_OFFSET
    const bed = peninsulaGrotto(x, z)
    const walk = peninsulaWalkableAt(x, simY, 0)
    const ramp = walk && x >= 940 && x <= 1435
    return {
      bed,
      water: -12,
      flooded: bed <= -12,
      flowX: -1,
      flowZ: 0,
      grass: walk && x < 760 ? 0.35 : 0.05,
      rock: walk ? (ramp ? 0.45 : 0.18) : 0.92,
      walk,
      ramp,
    }
  }
  return Object.freeze({
    size,
    layout,
    flags: Object.freeze([toSim([954, 84])]),
    vents: Object.freeze([]),
    fieldAt,
    heightAt,
    walkable,
    buildable,
    views: Object.freeze({
      base: starts[0],
      pass: toSim([960, -8]),
      ford: toSim([830, 0]),
    }),
  })
}

type DefenderSlot = {
  readonly kind: 'firebat' | 'medic' | 'sc2_marine'
  readonly x: number
  readonly y: number
  actorId: number
  settled: boolean
}

/**
 * Authentic 20 Hz domain simulation driving the Main Menu Terran-vs-Zerg uphill-ramp defense.
 * Runs inside the background Web Worker (`MenuDefenseClock`) using the real `World`, `Movement`,
 * `Sc2Engine`, `Sc2Combat`, `FirebatCycle`, `stepMedic`, and `Observer` rule pipeline.
 */
export class MenuDefenseSimulation {
  readonly world: World
  private readonly movement: Movement
  private readonly combat: Combat
  private readonly sc2Engine: Sc2Engine
  private readonly sc2Combat: Sc2Combat
  private readonly observer = new Observer()

  private rngState = 0x20261223
  private waveIndex = 0
  private nextWaveTick = 12
  private nextFrontCasualtyTick = 110

  private commandCenter!: Actor
  private readonly bunkers: Actor[] = []
  private readonly minerals: Actor[] = []
  private readonly scvs: Actor[] = []
  private readonly slots: DefenderSlot[] = []

  constructor(warmupTicks = 64) {
    installLocalRegion(buildMenuPeninsulaRegion())
    this.world = new World('local', 'sc2', 'custom', 'terran', 'zerg')
    this.movement = new Movement(this.world)
    this.combat = new Combat(this.world, this.movement)
    this.sc2Engine = new Sc2Engine(this.world, this.movement)
    this.sc2Combat = new Sc2Combat(this.world, this.movement)

    this.setupBattlefield()
    for (let i = 0; i < warmupTicks; i++) {
      this.step()
      this.world.events.length = 0
    }
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0
    return this.rngState / 4294967296
  }

  private toSimPos(x: number, z: number): Pos {
    return { x, y: z + MENU_DEFENSE_Z_OFFSET }
  }

  private setupBattlefield(): void {
    const w = this.world
    w.cheats.stayingAlive = true
    w.cheats.freeCast = true
    w.cheats.ignoreSupply = true
    w.money[0] = 5000
    w.gas[0] = 2500
    w.money[1] = 5000
    w.gas[1] = 2500

    // Authentic upgrades:
    // - Team 0: Combat Shield (+10 Marine HP & visible shield)
    // - Team 1: NO speed upgrades (`metabolic_boost` / `CentrificalHooks` kept OFF, and no domain Creep speed multiplier)
    //   so Zerglings & Banelings march down the ramp at a clearly readable ~115 / ~88 wu/s pace!
    //   Unlock Lv.3 Zerg Ground Carapace (+3 armor) + Lv.1 Melee Attacks (+1 claw dmg) so Zerglings survive
    //   rifle chip damage and trade 2..4 melee claw blows toe-to-toe with the Front-Rank Firebats!
    this.sc2Engine.unlockUpgradeById(0, 'combat_shield')
    this.sc2Engine.unlockUpgradeById(1, 'zerg_carapace_2')
    this.sc2Engine.unlockUpgradeById(1, 'zerg_melee_1')

    // 1. Left-side mineral crystal line, Command Center & 4 real harvesting SCVs
    for (const [mx, mz] of MINERAL_SPOTS) {
      const patch = w.add('sc2_mineral', 2, this.toSimPos(mx, mz))
      this.minerals.push(patch)
    }
    this.commandCenter = w.add('sc2_command_center', 0, this.toSimPos(COMMAND_CENTER_POS[0], COMMAND_CENTER_POS[1]))

    for (let i = 0; i < 4; i++) {
      const patch = this.minerals[(i * 2) % this.minerals.length]
      const startReturning = i % 2 === 1
      const pos = startReturning
        ? { x: (patch.x + this.commandCenter.x) * 0.5, y: (patch.y + this.commandCenter.y) * 0.5 }
        : { x: patch.x + 28, y: patch.y }
      const scv = w.add('sc2_scv', 0, pos)
      this.sc2Engine.assignHarvest(scv, patch)
      if (startReturning && scv.harvester) {
        scv.harvester.cargo = 5
      }
      this.scvs.push(scv)
    }

    // 2. Two rear base Bunkers (1 garrisoned Marine each) guarding the outer rear flanks
    for (const [bx, bz] of BUNKER_SLOTS) {
      const bunker = w.add('sc2_bunker', 0, this.toSimPos(bx, bz))
      const passenger = w.add('sc2_marine', 0, this.toSimPos(bx, bz))
      passenger.garrisonId = bunker.id
      bunker.cargoIds.push(passenger.id)
      this.bunkers.push(bunker)
    }

    // 3. Spacious 3-Rank Bio Defense: Front Firebats -> Middle Medics -> Rear Staggered Marines
    // Stagger initial heat (`0.08, 0.34, 0.60, 0.84`) across the 4 Firebats so their 6s two-handed `push` -> 2s `vent`
    // cycles naturally alternate (2..3 roaring twin flames forward while 1..2 vent chest steam!).
    const initialHeats = [0.08, 0.34, 0.60, 0.84]
    for (let i = 0; i < FIREBAT_SLOTS.length; i++) {
      const [fx, fz] = FIREBAT_SLOTS[i]
      const unit = this.registerDefenderSlot('firebat', fx, fz)
      if (unit.firebat) {
        this.sc2Engine.issue({ action: 'push', ids: [unit.id], x: unit.x + 160, y: unit.y }, 0)
        // Advance internal heat cycle deterministically by stepping with dt so initial heat phases are staggered
        unit.firebat.step(initialHeats[i] * 6.0, null)
      }
    }
    for (const [mx, mz] of MEDIC_SLOTS) {
      this.registerDefenderSlot('medic', mx, mz)
    }
    for (const [rx, rz] of MARINE_SLOTS) {
      this.registerDefenderSlot('sc2_marine', rx, rz)
    }

    w.refresh()

    // Pre-chip 2 Front-Rank Firebats so Middle-Rank Medics are already projecting green healing streams on Frame 0
    const fb1 = w.find(this.slots[1]?.actorId)
    const fb2 = w.find(this.slots[2]?.actorId)
    if (fb1) fb1.hp = Math.round(fb1.maxHp * 0.72)
    if (fb2) fb2.hp = Math.round(fb2.maxHp * 0.78)

    // 4. Dense opening Zergling swarm (with occasional Baneling accent) spread continuously down the entire uphill ramp
    const openingPacks: readonly (readonly ['sc2_zergling' | 'sc2_baneling', number, number])[] = [
      ['sc2_zergling', 768, -0.72],
      ['sc2_zergling', 774, -0.26],
      ['sc2_zergling', 772, 0.24],
      ['sc2_zergling', 766, 0.70],
      ['sc2_zergling', 804, -0.50],
      ['sc2_zergling', 810, -0.04],
      ['sc2_zergling', 806, 0.48],
      ['sc2_zergling', 854, -0.62],
      ['sc2_zergling', 866, -0.18],
      ['sc2_baneling', 876, 0.16],
      ['sc2_zergling', 884, 0.58],
      ['sc2_zergling', 932, -0.48],
      ['sc2_zergling', 948, -0.08],
      ['sc2_zergling', 960, 0.34],
      ['sc2_zergling', 976, 0.68],
      ['sc2_zergling', 1024, -0.64],
      ['sc2_zergling', 1040, -0.22],
      ['sc2_zergling', 1054, 0.22],
      ['sc2_zergling', 1070, 0.60],
      ['sc2_zergling', 1120, -0.52],
      ['sc2_zergling', 1138, -0.12],
      ['sc2_baneling', 1154, 0.28],
      ['sc2_zergling', 1170, 0.62],
      ['sc2_zergling', 1218, -0.44],
      ['sc2_zergling', 1236, 0.04],
      ['sc2_zergling', 1254, 0.48],
    ]
    this.issueDistributedRampAdvance(openingPacks)
  }

  /**
   * Spawn Zerg units on the uphill ramp and aim each lane toward its corresponding Front-Rank Firebat
   * so the swarm fans out evenly across all 4 Firebats instead of funneling into a single point!
   */
  private issueDistributedRampAdvance(
    packs: readonly (readonly ['sc2_zergling' | 'sc2_baneling', number, number])[],
  ): void {
    const laneBuckets: [number[], number[], number[], number[]] = [[], [], [], []]
    for (const [kind, x, laneFrac] of packs) {
      const unit = this.spawnRampZerg(kind, x, laneFrac)
      if (!unit) continue
      const bucketIdx = laneFrac < -0.38 ? 0 : laneFrac < 0 ? 1 : laneFrac < 0.38 ? 2 : 3
      laneBuckets[bucketIdx].push(unit.id)
    }
    for (let b = 0; b < 4; b++) {
      if (laneBuckets[b].length === 0) continue
      const [, fz] = FIREBAT_SLOTS[b]
      this.sc2Engine.issue(
        { action: 'advance', ids: laneBuckets[b], x: 576, y: MENU_DEFENSE_Z_OFFSET + fz },
        1,
      )
    }
  }

  private registerDefenderSlot(
    kind: DefenderSlot['kind'],
    worldX: number,
    worldZ: number,
  ): Actor {
    const pos = this.toSimPos(worldX, worldZ)
    const unit = this.world.add(kind, 0, pos)
    unit.angle = unit.hullAngle = 0
    if (kind !== 'medic') {
      unit.enqueue({ action: 'hold' })
    }
    this.slots.push({
      kind,
      x: pos.x,
      y: pos.y,
      actorId: unit.id,
      settled: true,
    })
    return unit
  }

  private spawnRampZerg(kind: 'sc2_zergling' | 'sc2_baneling', rawX: number, laneFrac: number): Actor | null {
    const rc = menuRampCenterZ(rawX)
    const rw = Math.max(46, menuRampHalfW(rawX) - 18)
    const rawZ = rawX > 890 ? rc + laneFrac * rw : laneFrac * 124
    const desired = this.toSimPos(rawX, rawZ)
    const pos = this.movement.spawn(kind, 1, desired)
    const unit = this.world.add(kind, 1, pos)
    unit.angle = unit.hullAngle = Math.PI
    // Give Main Menu Zerglings resilient HP (`92 HP`) matched against 100% two-handed Firebat `push` (40..50 DPS) + 10 Rear Marines
    // so Zerglings survive long enough to close into melee and claw the Front-Rank Firebats ~2..3 times before burning!
    if (kind === 'sc2_zergling') {
      unit.maxHp = 92
      unit.hp = 92
    } else {
      unit.maxHp = 64
      unit.hp = 64
    }
    return unit
  }

  private maintainRampVisionAndResources(): void {
    const w = this.world
    if (w.tick % 20 === 1 || w.visionRemnants.length === 0) {
      w.visionRemnants.push({
        x: 1140,
        y: Math.round(menuRampCenterZ(1140) + MENU_DEFENSE_Z_OFFSET),
        r: 380,
        team: 0,
        ticksLeft: 26,
      })
    }
    if (w.tick % (10 * HZ) === 0) {
      w.money[0] = 5000
      w.gas[0] = 2500
      for (const patch of this.minerals) {
        if (patch.hp < 1200) patch.hp = 1500
      }
    }
    for (const anchor of [this.commandCenter, ...this.bunkers]) {
      if (anchor.hp > 0 && anchor.hp < anchor.maxHp * 0.55) {
        anchor.hp = Math.round(anchor.maxHp * 0.88)
      }
    }
    if (w.tick % 20 === 0) {
      for (let i = 0; i < this.scvs.length; i++) {
        const scv = this.scvs[i]
        if (scv.hp <= 0) {
          const patch = this.minerals[(i * 2) % this.minerals.length]
          const replacement = w.add('sc2_scv', 0, { x: this.commandCenter.x - 64, y: this.commandCenter.y + (i - 1.5) * 24 })
          this.sc2Engine.assignHarvest(replacement, patch)
          this.scvs[i] = replacement
        } else if (scv.hp < scv.maxHp) {
          scv.hp = scv.maxHp
        }
      }
    }
  }

  private directWavesAndTactics(): void {
    const w = this.world
    const enemySwarm: Actor[] = []
    for (const a of w.actors) {
      if (a.team === 1 && a.hp > 0) {
        enemySwarm.push(a)
      }
    }

    // 1. Continuous, dense uphill-ramp Zergling swarm (up to 44 visible Zerg on screen; ~94% Zerglings + ~6% Baneling accent)
    if (w.tick >= this.nextWaveTick && enemySwarm.length < 44) {
      const waveNo = this.waveIndex++
      const count = Math.min(9, 45 - enemySwarm.length)
      const packs: Array<readonly ['sc2_zergling' | 'sc2_baneling', number, number]> = []
      for (let i = 0; i < count; i++) {
        // Mostly Zerglings so they brawl toe-to-toe with the Firebats; 1 Baneling every 3rd wave for acid splash variety
        const isBaneling = waveNo % 3 === 1 && i === 4
        const lane = clamp(((i + 0.5) / count) * 1.68 - 0.84 + (this.rand() - 0.5) * 0.20, -0.88, 0.88)
        const spawnX = 1270 + (i % 4) * 18 + this.rand() * 14
        packs.push([isBaneling ? 'sc2_baneling' : 'sc2_zergling', spawnX, lane])
      }
      this.issueDistributedRampAdvance(packs)
      this.nextWaveTick = w.tick + 17 + Math.floor(this.rand() * 5)
    }

    // Keep stragglers advancing across all 4 lanes
    if (w.tick % 16 === 0) {
      for (const z of enemySwarm) {
        if (!z.order && !z.focus) {
          const laneIdx = Math.abs(z.id) % 4
          const [, fz] = FIREBAT_SLOTS[laneIdx]
          this.sc2Engine.issue({ action: 'advance', ids: [z.id], x: 576, y: MENU_DEFENSE_Z_OFFSET + fz }, 1)
        }
      }
    }

    // Count settled Front-Rank Firebats and identify the single most battered one so at least 3 of 4 Firebats
    // always anchor the front line while allowing 1 organic frontline sacrifice + rear reinforcement every ~8.5s!
    let settledFirebatCount = 0
    let lowestFirebatId = -1
    let lowestFirebatHp = Infinity
    for (const s of this.slots) {
      if (s.kind !== 'firebat' || !s.settled) continue
      const u = w.find(s.actorId)
      if (!u || u.hp <= 0) continue
      settledFirebatCount++
      if (u.hp < lowestFirebatHp) {
        lowestFirebatHp = u.hp
        lowestFirebatId = u.id
      }
    }

    // 2. Maintain spacious 3-rank Terran formation & strict forward two-handed Firebat `push` -> overheat `vent` loop
    //    (`火蝠只向前进攻，统一用双手，过热了就散热，散热不要单手攻击`)
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]
      const unit = w.find(slot.actorId)
      if (!unit || unit.hp <= 0) {
        if (slot.kind === 'firebat') {
          this.nextFrontCasualtyTick = Math.max(this.nextFrontCasualtyTick, w.tick + 170)
        }
        const rearZ = (slot.y - MENU_DEFENSE_Z_OFFSET) * 0.6
        const spawnPos = this.movement.spawn(slot.kind, 0, this.toSimPos(416 - this.rand() * 16, rearZ))
        const fresh = w.add(slot.kind, 0, spawnPos)
        fresh.angle = fresh.hullAngle = 0
        slot.actorId = fresh.id
        slot.settled = false
        this.sc2Engine.issue(
          { action: slot.kind === 'medic' ? 'move' : 'advance', ids: [fresh.id], x: slot.x, y: slot.y },
          0,
        )
        continue
      }

      const distToSlot = distance(unit, slot)
      if (!slot.settled) {
        if (distToSlot <= 18) {
          slot.settled = true
          if (slot.kind !== 'medic') {
            this.sc2Engine.issue({ action: 'hold', ids: [unit.id] }, 0)
          }
        } else if (!unit.order && slot.kind !== 'medic') {
          this.sc2Engine.issue({ action: 'advance', ids: [unit.id], x: slot.x, y: slot.y }, 0)
        }
        continue
      }

      if (slot.kind === 'medic') {
        if (unit.healingTarget === undefined && distToSlot > 26 && !unit.order) {
          this.sc2Engine.issue({ action: 'move', ids: [unit.id], x: slot.x, y: slot.y }, 0)
        }
      } else if (slot.kind === 'firebat') {
        const allowHeroicFall =
          settledFirebatCount >= 4 &&
          w.tick >= this.nextFrontCasualtyTick &&
          unit.id === lowestFirebatId
        if (!allowHeroicFall && unit.hp < unit.maxHp * 0.28) {
          unit.hp = Math.round(unit.maxHp * 0.42)
        }
        if (distToSlot > 22) {
          slot.settled = false
          this.sc2Engine.issue({ action: 'move', ids: [unit.id], x: slot.x, y: slot.y }, 0)
          continue
        }
        const fb = unit.firebat
        if (!fb) continue
        // Never use single-hand `basic`:
        // - During `vent` (overheat cooling), face strictly forward (`+X`) and vent steam without attacking.
        // - Whenever `idle` (cooling finished) and enemies are ahead (`dx >= -10 && dx <= 185`), immediately trigger
        //   two-handed forward `push` (clamped within ±11° of `+X` so Firebats ONLY attack forward!) and let it run
        //   all the way to 100% overheat -> automatic `vent`!
        if (fb.mode === 'vent') {
          unit.angle = unit.hullAngle = 0
        } else if (fb.mode === 'idle') {
          let closeCount = 0
          let sumDy = 0
          for (const foe of enemySwarm) {
            const dx = foe.x - unit.x
            const dy = foe.y - unit.y
            if (dx >= -10 && dx <= 185 && Math.abs(dy) <= 84) {
              closeCount++
              sumDy += dy
            }
          }
          if (closeCount > 0) {
            // Aim strictly forward (+X), allowing at most a subtle ±11° (`±32 wu` at `160 wu` reach) forward lane bias
            const forwardBiasY = clamp(sumDy / closeCount, -32, 32)
            this.sc2Engine.issue(
              { action: 'push', ids: [unit.id], x: unit.x + 160, y: unit.y + forwardBiasY },
              0,
            )
          } else {
            unit.angle = unit.hullAngle = 0
          }
        }
      } else if (slot.kind === 'sc2_marine' && distToSlot > 20 && unit.order?.action !== 'hold') {
        slot.settled = false
        this.sc2Engine.issue({ action: 'advance', ids: [unit.id], x: slot.x, y: slot.y }, 0)
      }
    }
  }

  step(): void {
    const w = this.world
    w.tick++
    for (let i = w.visionRemnants.length - 1; i >= 0; i--) {
      if (--w.visionRemnants[i].ticksLeft <= 0) {
        w.visionRemnants.splice(i, 1)
      }
    }

    this.maintainRampVisionAndResources()
    this.directWavesAndTactics()

    w.creep.step(w.actors)
    this.sc2Engine.stepTimers()
    const stepCombat = (a: Actor) => {
      if (a.firebat) {
        // Enforce two-handed `push` & pure `vent` only: never allow `engageCustomFirebat` to enter single-hand `basic`
        // or turn backward when `idle`!
        if (a.firebat.mode === 'push' || a.firebat.mode === 'vent') {
          this.sc2Combat.engage(a)
          if (a.firebat.mode === 'vent') a.angle = a.hullAngle = 0
        } else {
          a.firebat.step(1 / HZ, null)
          a.angle = a.hullAngle = 0
        }
      } else if (a.kind === 'marine' || a.kind === 'striker' || a.kind === 'ranger') {
        this.combat.engage(a)
      } else {
        this.sc2Combat.engage(a)
      }
    }
    const stepPassives = (a: Actor) => this.sc2Combat.stepSpecialPassives(a)
    for (const e of w.actors.slice()) {
      if (e.hp > 0 && e.garrisonId === undefined) {
        this.sc2Engine.stepActor(e, stepCombat, stepPassives)
      }
    }
    this.movement.separate()
    this.resolveDeaths()
  }

  private resolveDeaths(): void {
    const w = this.world
    let refresh = false
    for (const e of w.actors) {
      if (e.damage > 0) {
        if (e.godMode) {
          e.damage = 0
          continue
        }
        if (e.shields > 0) {
          const absorbed = Math.min(e.shields, e.damage)
          e.shields -= absorbed
          e.damage -= absorbed
        }
        e.hp -= e.damage
        e.damage = 0
      }
      if (e.hp > 0) continue
      if (e.sc2Data?.cliffJumpTicks) e.sc2Data.clearCliffJump()
      if (!e.mobile) refresh = true
      if (e.team === 2) continue
      if (
        (e.team === 0 || e.team === 1) &&
        e.started &&
        e.garrisonId === undefined &&
        e.fatalDeathType !== 'remove'
      ) {
        const deadSight = e.build >= 1 ? D[e.kind].sight : 110
        if (deadSight > 0) {
          w.visionRemnants.push({
            x: e.x,
            y: e.y,
            r: deadSight,
            team: e.team,
            ...(e.flying ? { flying: true } : {}),
            ticksLeft: DEATH_VISION_TICKS,
          })
        }
      }
      if (e.fatalDeathType !== 'remove') {
        if (!e.noKillCredit && e.fatalDeathType !== 'timeout' && e.fatalDeathType !== 'salvage') {
          w.kills[1 - e.team]++
        }
        w.emit('blast', e)
      }
    }
    const fallen = w.actors.filter(e => e.hp <= 0 && e.team !== 2)
    for (const dead of fallen) {
      this.sc2Engine.onActorDestroyed(dead)
    }
    w.actors = w.actors.filter(e => e.hp > 0)
    if (refresh) w.refresh()
  }

  frame(): Frame {
    return this.observer.frame(this.world, 0)
  }
}
