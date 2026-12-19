// The simulation plane has two world axes. No camera or pixel scale enters a rule.
import { FIREBAT, type FirebatState } from '../units/firebat.ts'
import {
  SC2_TERRAN_KINDS, SC2_TERRAN_STATS, isSc2Kind, isSc2ProtossKind, isSc2ZergKind,
  type Sc2Race, type Sc2TerranKind,
} from '../units/sc2-terran.ts'

export type { Sc2Race }

export const W = 2560, H = 1664, HZ = 20, CREEP_CELL = 32
export type Scenario = 'classic' | 'training' | 'sc2'
export type RosterMode = 'custom' | 'sc2'
export type SkinMode = 'custom' | 'sc2'
export type VoiceLang = 'zh' | 'en'
export type MapId = 'training' | 'coastal' | 'storm' | 'local'
export function hasRelief(map?:MapId):map is 'storm'|'local'{return map==='storm'||map==='local'}
const standardSize=Object.freeze({width:W,height:H})
const stormSize=Object.freeze({width:128*64,height:128*64})
export function mapSize(map:MapId='training'){return map==='local'?localRegion().size:map==='storm'?stormSize:standardSize}
export type LegacyKind = 'worker' | 'striker' | 'ranger' | 'firebat' | 'marine' | 'hq' | 'bay' | 'relay' | 'turret' | 'ore'
export type Kind = LegacyKind | Sc2TerranKind
export type Pos = { x: number, y: number }
export type Rock = Pos & { r: number }
export const rocks: Rock[] = [
  [220,560,100], [345,540,80], [433,476,55], [729,514,84], [838,515,59],
  [878,788,61], [990,805,78], [1064,875,47], [1040,1400,83], [1150,1480,83], [1290,1560,88],
  [160,1470,85], [290,1530,72], [360,1590,65], [70,840,68],
].flatMap(([x,y,r]) => [{x,y,r}, {x:W-x, y:H-y, r}])
export const homes = [{x:510, y:1130}, {x:2050, y:534}]
export const bays = [{x:746, y:1050}, {x:1814, y:614}]
export const ores: Pos[] = [
  [304,970], [229,1038], [217,1135], [274,1218], [359,1280],
  [632,225], [714,188], [779,245], [1215,792], [1248,885],
].flatMap(([x,y]) => [{x,y}, {x:W-x, y:H-y}])

// Time and cooldown in seconds. Range measures distance to the target's edge.
export type Stat = {
  name: string, r: number, hp: number, cost: number, gas?: number, time: number, pop: number, cap: number,
  speed: number, range: number, damage: number, cd: number, sight: number, building: boolean
}
type Stats = Pick<Stat, 'r' | 'hp'> & Partial<Omit<Stat, 'name' | 'building' | 'r' | 'hp'>>

function stat(name: string, spec: Stats): Stat {
  return {
    name, building:!spec.speed, cost:0, time:0, pop:0, cap:0, speed:0,
    range:0, damage:0, cd:0, sight:0, ...spec
  }
}
const sc2StatEntries = Object.fromEntries(
  SC2_TERRAN_KINDS.map(k => {
    const s = SC2_TERRAN_STATS[k]
    const w = s.weapons[0]
    return [k, {
      name: s.name, r: s.r, hp: s.hp, cost: s.cost, gas: s.gas, time: s.time,
      pop: s.pop, cap: s.cap, speed: s.speed,
      range: w ? w.range : 0, damage: w ? w.damage * w.attacks : 0, cd: w ? w.cd : 0,
      sight: s.sight, building: s.building,
    } satisfies Stat]
  }),
) as Record<Sc2TerranKind, Stat>

export const D: Record<Kind, Stat> = {
  worker: stat('采掘车', {
    r:15, hp:70, cost:50, time:5, pop:1, speed:94, range:25, damage:4, cd:1, sight:270
  }),
  striker: stat('铁卫机甲', {
    r:19, hp:195, cost:65, time:5, pop:2, speed:98, range:30, damage:24, cd:.75, sight:290
  }),
  ranger: stat('游隼战车', {
    r:17, hp:108, cost:95, time:7, pop:2, speed:87, range:178, damage:18, cd:.9, sight:325
  }),
  firebat: stat('火蝠 07', {
    r:22, hp:240, cost:100, time:8, pop:2, speed:86, sight:290, range:FIREBAT.basicReach,
    // One second of continuous fire for the shared stats display.
    damage:FIREBAT.basicDps, cd:1
  }),
  // Shield-equipped GM sample. No production slot or supply reservation.
  marine: stat('机枪兵', {
    r:14, hp:55, speed:100, sight:300, range:160, damage:6, cd:.85
  }),
  hq: stat('指挥中枢', {r:82, hp:1350, cost:300, time:20, cap:22, sight:520}),
  bay: stat('铸造厂', {r:65, hp:710, cost:140, time:12, sight:375}),
  relay: stat('供能塔', {r:39, hp:370, cost:85, time:7, cap:16, sight:290}),
  turret: stat('哨戒塔', {r:36, hp:455, cost:130, time:11, range:215, damage:19, cd:.65, sight:340}),
  ore: stat('辉晶矿', {r:32, hp:6000}),
  ...sc2StatEntries,
}

export type Action = 'move' | 'attack' | 'advance' | 'harvest' | 'return_cargo' | 'build' | 'halt_build' | 'train' |
  'stop' | 'hold' | 'rally' | 'cancel' | 'push' | 'cease' |
  'patrol' | 'research' | 'ability' | 'repair' | 'load'
export type Command = {
  ids: number[], action: Action, x?: number, y?: number, target?: number,
  kind?: Kind, append?: boolean, ability?: string, upgrade?: string
}
// Detached snapshot. Build and progress are 0..1. Angle in radians from +x toward +y.
export type Entity = Pos & {
  id: number, kind: Kind, team: number, hp: number, maxHp?: number, angle: number, hullAngle?: number, moving?: boolean,
  cargo?: number, gasCargo?: number, reserve?: number, activeGas?: boolean, halted?: boolean, gathering?: boolean,
  firing?: boolean, order?: string, target?: number, build?: number,
  queue?: Kind[], progress?: number, reactorJob?: Kind, reactorProgress?: number, rally?: Pos, firebat?: FirebatState, started?: boolean,
  energy?: number, maxEnergy?: number, shields?: number, maxShields?: number, powered?: boolean, armor?: number, flying?: boolean,
  cloaked?: boolean, detected?: boolean, burrowed?: boolean, stimmed?: boolean,
  combatReady?: boolean, aimAir?: boolean, shielded?: boolean, wireframeKey?: string,
  moveRate?: number, attackRate?: number,
  cargoCount?: number, cargoCap?: number, passengers?: Kind[], addonId?: number, parentId?: number,
  research?: string, morphTarget?: Kind, morphProgress?: number, liberatorZone?: {x: number, y: number, r: number},
  spell?: string, lifeRatio?: number, cooldowns?: Record<string, number>,
  workers?: number, workersMax?: number,
  tumorSpent?: boolean, generatingCreep?: boolean, uprooted?: boolean
}
export type DamageKind = 'impact' | 'fire' | 'explosive'
export type DeathType =
  | 'normal'
  | 'blast'
  | 'fire'
  | 'disintegrate'
  | 'eviscerate'
  | 'silentkill'
  | 'electrocute'
  | 'eat'
  | 'squish'
  | 'timeout'
  | 'under_construction'
  | 'salvage'
  | 'remove'

export const ALL_DEATH_TYPES: readonly DeathType[] = [
  'normal', 'blast', 'fire', 'disintegrate', 'eviscerate', 'silentkill',
  'electrocute', 'eat', 'squish', 'timeout', 'under_construction', 'salvage', 'remove',
]

export function defaultDeathTypeForCause(cause: DamageKind): DeathType {
  if (cause === 'fire') return 'fire'
  if (cause === 'explosive') return 'blast'
  return 'normal'
}

export type FX = Pos & {
  type: 'shot' | 'hit' | 'blast' | 'mine' | 'ready' | 'hurt', tx?: number, ty?: number, team: number
  shooterId?: number, style?: string, radius?: number, weaponEffect?: string
  // Hit and loss snapshots identify only the victim. A blast reports a
  // confirmed loss independently of the damage that caused it.
  subject?: Pick<Entity,'id'|'kind'|'angle'|'shielded'|'build'>
  cause?: DamageKind
  deathType?: DeathType
}
export type ScannerZone = { x: number, y: number, r: number, team: number }
export type CreepSnapshot = {
  cols: number
  rows: number
  cell: number
  revision: number
  runs: number[]
}
export type CreepFieldLike =
  | CreepSnapshot
  | {
      hasCreepAt(x: number, y: number): boolean
      footprintTouchesCreep(p: Pos, radius: number): boolean
    }
export type Frame = {
  tick: number, entities: Entity[], money: number, gas?: number, pop: number, cap: number,
  winner: number | null, fx: FX[], note?: string, kills: number, map?:MapId,
  upgrades?: string[], rosterMode?: RosterMode, sweeps?: ScannerZone[],
  playerRace?: Sc2Race, aiRace?: Sc2Race,
  creep?: CreepSnapshot
}

export function military(e: Pick<Entity, 'kind'>): boolean {
  return !D[e.kind].building &&
    e.kind !== 'worker' && e.kind !== 'sc2_scv' && e.kind !== 'sc2_mule' &&
    e.kind !== 'sc2_drone' && e.kind !== 'sc2_probe' &&
    e.kind !== 'sc2_larva' && e.kind !== 'sc2_egg' &&
    e.kind !== 'sc2_overlord' && e.kind !== 'sc2_queen' && e.kind !== 'sc2_interceptor'
}

type Footprint = Pick<Entity, 'kind' | 'x' | 'y' | 'team' | 'hp' | 'started' | 'build' | 'flying'>
export function sightRadius(e: Footprint): number {
  if (e.hp <= 0 || e.started === false) return 0
  return (e.build ?? 1) >= 1 ? D[e.kind].sight : 110
}
export function visibleTo(
  team: number,
  p: Pos,
  entities: readonly Footprint[],
  map?: MapId,
  sweeps?: readonly ScannerZone[],
): boolean {
  if (sweeps?.some(s => s.team === team && (s.x - p.x) ** 2 + (s.y - p.y) ** 2 <= s.r ** 2)) return true
  const checkElevation = map && hasRelief(map) && entities.some(e => isSc2Kind(e.kind))
  const targetH = checkElevation ? stormRegion(map).heightAt(p.x, p.y) : 0
  return entities.some(e => {
    if (e.team !== team) return false
    const radius = sightRadius(e)
    if (radius <= 0 || (e.x - p.x) ** 2 + (e.y - p.y) ** 2 > radius ** 2) return false
    if (!checkElevation) return true
    const flying = e.flying ?? (isSc2Kind(e.kind) ? SC2_TERRAN_STATS[e.kind].flying : false)
    if (flying) return true
    const viewerH = stormRegion(map).heightAt(e.x, e.y)
    return targetH <= viewerH + 24
  })
}

export function isGasExtractorKind(kind: Kind): boolean {
  return kind === 'sc2_refinery' || kind === 'sc2_extractor' || kind === 'sc2_assimilator'
}

export function sampleCreepSnapshotPacked(creep: CreepSnapshot, cx: number, cy: number): number {
  if (cx < 0 || cy < 0 || cx >= creep.cols || cy >= creep.rows) return 0
  const target = cy * creep.cols + cx
  const runs = creep.runs
  let i = 0
  while (i < runs.length) {
    const start = runs[i]
    const len = runs[i + 1]
    if (target < start) return 0
    if (target < start + len) return runs[i + 2 + (target - start)]
    i += 2 + len
  }
  return 0
}

export function isOnSc2Creep(p: Pos, entities: readonly Footprint[], creep?: CreepFieldLike): boolean {
  if (creep) {
    if ('hasCreepAt' in creep) return creep.hasCreepAt(p.x, p.y)
    const cx = Math.floor(p.x / creep.cell)
    const cy = Math.floor(p.y / creep.cell)
    return (sampleCreepSnapshotPacked(creep, cx, cy) & 63) >= 16
  }
  for (const e of entities) {
    if (e.hp <= 0 || e.started === false || (e.build ?? 1) < 1) continue
    if (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive') {
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 336 ** 2) return true
    } else if (e.kind === 'sc2_creep_tumor') {
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 296 ** 2) return true
    }
  }
  return false
}

export function footprintTouchesSc2Creep(
  p: Pos,
  radius: number,
  entities: readonly Footprint[],
  creep?: CreepFieldLike,
): boolean {
  if (creep) {
    if ('footprintTouchesCreep' in creep) return creep.footprintTouchesCreep(p, radius)
    const pad = Math.max(12, radius - 6)
    const minCx = Math.max(0, Math.floor((p.x - pad) / creep.cell))
    const maxCx = Math.min(creep.cols - 1, Math.floor((p.x + pad) / creep.cell))
    const minCy = Math.max(0, Math.floor((p.y - pad) / creep.cell))
    const maxCy = Math.min(creep.rows - 1, Math.floor((p.y + pad) / creep.cell))
    const r2 = (pad + creep.cell * 0.35) ** 2
    for (let cy = minCy; cy <= maxCy; cy++) {
      const y = (cy + 0.5) * creep.cell
      for (let cx = minCx; cx <= maxCx; cx++) {
        const x = (cx + 0.5) * creep.cell
        if ((x - p.x) ** 2 + (y - p.y) ** 2 <= r2) {
          if ((sampleCreepSnapshotPacked(creep, cx, cy) & 63) >= 16) return true
        }
      }
    }
    return false
  }
  return isOnSc2Creep(p, entities)
}

export function isInSc2PowerMatrix(p: Pos, entities: readonly Footprint[], team: number): boolean {
  for (const e of entities) {
    if (e.team !== team || e.hp <= 0 || e.started === false || (e.build ?? 1) < 1) continue
    if (e.kind === 'sc2_pylon') {
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 212 ** 2) return true
    } else if (e.kind === 'sc2_warp_prism_phasing') {
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 132 ** 2) return true
    }
  }
  return false
}

export function findOpenGeyser(p: Pos, entities: readonly Footprint[], maxDist = 76): Footprint | undefined {
  let best: Footprint | undefined
  let bestD = maxDist
  for (const e of entities) {
    if (e.kind !== 'sc2_geyser' || e.hp <= 0) continue
    const d = Math.hypot(e.x - p.x, e.y - p.y)
    if (d > bestD) continue
    const taken = entities.some(
      b => isGasExtractorKind(b.kind) && b.hp > 0 && Math.hypot(b.x - e.x, b.y - e.y) < 32,
    )
    if (!taken) { best = e; bestD = d }
  }
  return best
}

// The preview sees only known entities. The authoritative check also sees hidden blockers.
export function siteAllowed(
  kind: Kind,
  p: Pos,
  entities: readonly Footprint[],
  team = 0,
  map: MapId = 'training',
  creep?: CreepFieldLike,
): boolean {
  if (!D[kind]?.building || kind === 'ore' || kind === 'sc2_mineral' || kind === 'sc2_geyser') return false
  const r = D[kind].r
  if (isGasExtractorKind(kind)) {
    const geyser = findOpenGeyser(p, entities)
    return !!geyser && visibleTo(team, geyser, entities, map)
  }
  if (
    isSc2ZergKind(kind) &&
    kind !== 'sc2_hatchery' && kind !== 'sc2_extractor' && kind !== 'sc2_creep_tumor' &&
    !isOnSc2Creep(p, entities, creep)
  ) {
    return false
  }
  // SC2 CFootprint default Negative=Creep: non-Zerg structures (except gas extractors) cannot be built or landed on creep
  if (
    isSc2Kind(kind) &&
    !isSc2ZergKind(kind as string) &&
    !isGasExtractorKind(kind) &&
    creep !== undefined &&
    footprintTouchesSc2Creep(p, r, entities, creep)
  ) {
    return false
  }
  if (
    isSc2ProtossKind(kind) &&
    kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && kind !== 'sc2_assimilator' &&
    !isInSc2PowerMatrix(p, entities, team)
  ) {
    return false
  }
  const blocked = (q: Pos, radius: number) => Math.hypot(q.x - p.x, q.y - p.y) < r + radius + 12
  const {width,height}=mapSize(map)
  const sc2Mode = isSc2Kind(kind)
  const rocksToCheck = sc2Mode && map === 'local'
    ? mapLayout(map).rocks.filter(rk => !localRegion().vents.some(v => Math.hypot(v.x - rk.x, v.y - rk.y) < 16))
    : mapLayout(map).rocks
  return p.x >= r + 16 && p.y >= r + 16 && p.x <= width - r - 16 && p.y <= height - r - 16
    && visibleTo(team, p, entities, map)
    && (map !== 'storm' || stormBuildable(p,r+12))
    && (map !== 'local' || localRegion().buildable(p,r+12))
    && (map !== 'coastal' || coastalWalkable(p,r+12))
    && !rocksToCheck.some(b => blocked(b, b.r))
    && !entities.some(e => e.hp > 0 && !(e.flying) && D[e.kind].building && blocked(e, D[e.kind].r))
}


// Coastal first-play map data. All rendering and terrain clearance read these
// same immutable design coordinates. Match dimensions and gameplay stats stay
// in the established world-unit scale; no art geometry determines collision.
type CoastalRect = Readonly<{x:number,y:number,w:number,h:number}>
const coastPoint=(x:number,y:number):Readonly<Pos>=>Object.freeze({x,y})
const coastPolygon=(p:number[][]):readonly Readonly<Pos>[]=>Object.freeze(p.map(([x,y])=>coastPoint(x,y)))
export function coastalToWorld(x:number,y:number):Pos{return {x:x*W/1000,y:y*H/800}}
export const coastalTerrain=Object.freeze({
  width:1000,height:800,
  island:coastPolygon([[110,45],[205,25],[280,42],[350,25],[405,45],[470,23],[530,23],[595,45],[650,25],[720,42],[795,25],[890,45],[945,120],[930,200],[950,280],[930,350],[950,430],[930,500],[945,575],[925,650],[880,715],[795,740],[720,730],[650,750],[595,730],[550,750],[450,750],[405,730],[350,750],[280,730],[205,740],[120,715],[75,650],[55,575],[70,500],[50,430],[70,350],[50,280],[70,200],[55,120]]),
  lagoon:coastPolygon([[500,365],[555,380],[580,430],[590,500],[578,555],[555,600],[525,625],[475,625],[445,600],[422,555],[410,500],[420,430],[445,380]]),
  outlet:Object.freeze({x:475,y:625,w:50,h:175}),
  bridge:Object.freeze({x:380,y:400,w:240,h:100}),
  dyke:Object.freeze({x:260,y:645,w:480,h:70}),
  bases:Object.freeze([
    Object.freeze({id:'A1',team:0,x:170,y:225}),Object.freeze({id:'A2',team:0,x:170,y:575}),
    Object.freeze({id:'B1',team:1,x:830,y:225}),Object.freeze({id:'B2',team:1,x:830,y:575})
  ]),
  startOreOffsets:coastPolygon([[-50,-78],[-17,-94],[20,-94],[52,-80]]),
  naturals:coastPolygon([[300,280],[300,520],[700,280],[700,520]]),
  expansions:coastPolygon([[360,625],[640,625]]),
  boss:Object.freeze({x:500,y:180,r:84}),
  camps:coastPolygon([[325,160],[675,160],[190,455],[810,455]]),
  pump:coastPoint(560,650),shoal:coastPoint(500,375)
})
function clippedCoast(p:readonly Readonly<Pos>[],y:number,above:boolean):readonly Pos[]{
  const out:Pos[]=[]
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length],insideA=above?a.y<=y:a.y>=y,insideB=above?b.y<=y:b.y>=y
    if(insideA)out.push({...a})
    if(insideA!==insideB){const q=(y-a.y)/(b.y-a.y);out.push({x:a.x+(b.x-a.x)*q,y})}
  }
  return out
}
const rectangleCoast=(r:CoastalRect):readonly Pos[]=>[{x:r.x,y:r.y},{x:r.x+r.w,y:r.y},{x:r.x+r.w,y:r.y+r.h},{x:r.x,y:r.y+r.h}]
// Actual blocking water excludes the deck/dyke bands. The full water shape is
// retained above for drawing water underneath those crossings.
const coastWater=[
  clippedCoast(coastalTerrain.lagoon,coastalTerrain.bridge.y,true),
  clippedCoast(coastalTerrain.lagoon,coastalTerrain.bridge.y+coastalTerrain.bridge.h,false),
  rectangleCoast({x:475,y:625,w:50,h:20}),rectangleCoast({x:475,y:715,w:50,h:85})
].map(p=>p.map(q=>coastalToWorld(q.x,q.y)))
const coastIsland=coastalTerrain.island.map(q=>coastalToWorld(q.x,q.y))
function signedCoastDistance(p:Pos,polygon:readonly Readonly<Pos>[]):number{
  let inside=false,distance=Infinity
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[j],b=polygon[i],dx=b.x-a.x,dy=b.y-a.y
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)))
    distance=Math.min(distance,Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t))
  }
  return inside?distance:-distance
}
export function coastalWalkable(p:Pos,clearance=0):boolean{
  if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(clearance))return false
  const gap=Math.max(0,clearance)
  return signedCoastDistance(p,coastIsland)>=gap&&coastWater.every(poly=>signedCoastDistance(p,poly)<=-gap)
}
export type MapLayout=Readonly<{
  id:MapId,rocks:readonly Rock[],homes:readonly Pos[],bays:readonly Pos[],ores:readonly Pos[],
  starts:readonly Readonly<{id:string,team:number,x:number,y:number}>[],
  relaySpots:readonly Pos[],turret:Pos,patrol:readonly Pos[],workerRally:readonly Pos[]
}>
const coastalStarts=coastalTerrain.bases.map(p=>Object.freeze({...coastalToWorld(p.x,p.y),id:p.id,team:p.team}))
const coastalRocks:Rock[]=[]
for(const [x,y,r]of [[100,125,19],[330,80,22],[425,104,38],[468,94,30],[104,365,16],[362,583,16],[304,711,17],[235,410,50],[235,385,30]]){
  for(const px of [x,1000-x])coastalRocks.push({...coastalToWorld(px,y),r:r*H/800})
}
const coastalOres:Pos[]=[]
for(const base of coastalTerrain.bases){
  for(const {x:dx,y:dy}of coastalTerrain.startOreOffsets)coastalOres.push(coastalToWorld(base.x+(base.team?-dx:dx),base.y+dy))
}
for(const q of [...coastalTerrain.naturals,...coastalTerrain.expansions]){
  for(const [dx,dy]of [[-28,-10],[0,-18],[28,-10]])coastalOres.push(coastalToWorld(q.x+dx,q.y+dy))
}
const coastHomes=[coastalToWorld(170,575),coastalToWorld(830,225)]
const coastBays=[coastalToWorld(265,550),coastalToWorld(735,250)]
const coastRelay=[coastalToWorld(740,322),coastalToWorld(770,355),coastalToWorld(865,340),coastalToWorld(755,420)]
const coastPatrol=[coastalToWorld(300,520),coastalToWorld(300,280),coastalToWorld(360,625),coastalToWorld(350,330),coastHomes[0]]
const coastalLayout:MapLayout=Object.freeze({id:'coastal',rocks:Object.freeze(coastalRocks),homes:Object.freeze(coastHomes),bays:Object.freeze(coastBays),ores:Object.freeze(coastalOres),starts:Object.freeze(coastalStarts),relaySpots:Object.freeze(coastRelay),turret:coastalToWorld(700,350),patrol:Object.freeze(coastPatrol),workerRally:Object.freeze([coastalOres[4],coastalOres[8]])})
const trainingLayout:MapLayout=Object.freeze({id:'training',rocks,homes,bays,ores,starts:[],relaySpots:[[1965,385],[2170,651],[1906,746],[2020,785],[2115,365],[1790,380]].map(([x,y])=>({x,y})),turret:{x:1845,y:487},patrol:[ores[16],ores[10],ores[11],homes[0],{x:460,y:741},{x:1580,y:1250}],workerRally:[ores[4],ores[5]]})
export function mapLayout(id:MapId='training'):MapLayout{
  if(id==='local')return localRegion().layout
  return id==='storm'?stormLayout:id==='coastal'?coastalLayout:trainingLayout
}

// Storm Ridge. Two pairs of opposing headlands face a braided channel.
// World units, public to both the fixed-step world and the Three.js stage.
const span=stormSize.width, pitch=16, edge=span/pitch, stride=edge+1, tide=-36
const westSites=[{x:1536,y:6592},{x:1120,y:2048}]
const opposite=(p:Pos)=>({x:span-p.x,y:span-p.y})
const paired=(points:Pos[])=>points.flatMap(p=>[p,opposite(p)])
const stormStarts=paired(westSites).map((p,i)=>Object.freeze({...p,team:i%2,id:'headland-'+i}))
const stormBays=stormStarts.map(p=>({x:p.x+(p.team?-234:234),y:p.y+(p.team?18:-18)}))
const mineArc=[[-205,-56],[-163,-129],[-99,-181],[-20,-198],[60,-188],[133,-169],[200,-128]]
const stormOres=stormStarts.flatMap(p=>mineArc.map(([dx,dy])=>({
  x:p.x+(p.team?-dx:dx),y:p.y+(p.team?-dy:dy)
})))
const stormExpansions=paired([{x:2660,y:6350},{x:2272,y:1888},{x:1060,y:3360},{x:2980,y:4080},{x:2340,y:786}])
stormExpansions.forEach((p,i)=>{
  for(const [dx,dy] of mineArc.slice(1,6))stormOres.push({x:p.x+dx,y:p.y+(i%2?-dy:dy)})
})
const stormLayout:MapLayout=Object.freeze({
  id:'storm',starts:Object.freeze(stormStarts),homes:Object.freeze(stormStarts.slice(0,2)),rocks:Object.freeze([]),
  bays:Object.freeze(stormBays),ores:Object.freeze(stormOres),
  relaySpots:Object.freeze([[0,186],[126,172],[-134,165],[232,171],[-248,148]].map(([x,y])=>opposite({x:1536+x,y:6592+y}))),
  turret:opposite({x:1940,y:6688}),workerRally:[stormOres[3],stormOres[10]],
  patrol:paired([{x:2720,y:6430},{x:3000,y:4070},{x:2250,y:2010}]).concat(stormStarts[0])
})
export const stormLandmarks=Object.freeze({
  flags:paired([{x:1240,y:6760},{x:1910,y:6728},{x:2048,y:6336},{x:2350,y:6616},
    {x:1090,y:1590},{x:1620,y:2050},{x:1790,y:2310},{x:1360,y:2440},
    {x:2296,y:3120},{x:3070,y:1690},{x:3396,y:3856},{x:3640,y:4250},
    {x:3480,y:6260},{x:2980,y:5070},{x:520,y:4910}])
})

function fade(a:number,b:number,d:number){
  const t=Math.max(0,Math.min(1,(d-a)/(b-a)))
  return t*t*(3-2*t)
}
function stoneNoise(x:number,z:number,scale:number,seed:number){
  x/=scale;z/=scale
  const i=Math.floor(x),j=Math.floor(z),u=fade(0,1,x-i),v=fade(0,1,z-j)
  const at=(a:number,b:number)=>{
    let n=Math.imul(a,0x45d9f3b)^Math.imul(b,0x27d4eb2d)^seed
    n=Math.imul(n^(n>>>16),0x7feb352d)
    n=Math.imul(n^(n>>>15),0x846ca68b)
    return ((n^(n>>>16))>>>0)/4294967296-.5
  }
  return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v
}
export type StormPoint=Readonly<{bed:number,water:number,flowX:number,flowZ:number,grass:number,rock:number,walk:boolean,ramp:boolean}>
export type TerrainRegion=Readonly<{
  size:Readonly<{width:number,height:number}>,
  layout:MapLayout,flags:readonly Pos[],vents:readonly Pos[],
  fieldAt:(x:number,z:number)=>StormPoint,heightAt:(x:number,z:number)=>number,
  walkable:(p:Pos,padding?:number)=>boolean,buildable:(p:Pos,r:number)=>boolean,
  views:Readonly<{base:Pos,pass?:Pos,river?:Pos,ford:Pos}>
}>
const ridge:TerrainRegion=Object.freeze({
  size:stormSize,layout:stormLayout,flags:stormLandmarks.flags,vents:[],fieldAt:stormFieldAt,heightAt:stormHeightAt,
  walkable:stormWalkable,buildable:stormBuildable,
  views:{base:{x:1642,y:6607},pass:{x:2072,y:6517},river:{x:4240,y:5320},ford:{x:4096,y:4096}}
})
// A page and each match worker own separate copies. A new selection becomes
// current only when the application explicitly starts its new match.
let activeRegion:TerrainRegion|undefined
export function installLocalRegion(region:TerrainRegion){activeRegion=region}
function localRegion(){
  if(!activeRegion)throw Error('请先选择本地地图文件')
  return activeRegion
}
export function stormRegion(map:'storm'|'local'):TerrainRegion{return map==='local'?localRegion():ridge}
export function localHeightAt(x:number,z:number){return localRegion().heightAt(x,z)}
export function localWalkable(p:Pos,padding=0){return localRegion().walkable(p,padding)}
// The ridges flank the approaches and split the high and low routes. The two
// slopes of each shelf are cut into its rim, never added over a blocked cell.
const buttresses=[
  [1050,6200,470,122,-.33],[1630,6150,240,95,.14],[560,7140,314,122,.62],
  [630,1660,290,138,-.92],[1480,1520,385,132,.2],[760,2480,254,82,.45],
  [2670,2750,614,168,-.52],[3190,3250,280,145,.73],[1820,3860,464,153,.32],
  [1680,5300,640,161,-.22],[2900,5700,384,115,.62],[3220,7190,648,205,-.76],
  [3260,900,368,206,.54],[560,860,390,190,-.36],[520,5690,460,224,1.13],
  [3310,4570,386,106,.77],[3450,3610,242,112,-.45],[2160,996,245,88,.12]
].map(([x,z,a,b,t])=>({x,z,a,b,c:Math.cos(t),s:Math.sin(t)}))
function stormVertex(x:number,z:number):StormPoint {
  // Opposite sides share broad clearances. Erosion, scree and foliage vary
  // independently in world space, so moving between bases reveals new ground.
  const east=x>span/2,u=east?span-x:x,v=east?span-z:z
  const coarse=stoneNoise(x,z,185,173),mid=stoneNoise(x,z,57,618),chips=stoneNoise(x,z,21,408)
  const fracture=coarse*98+mid*46+chips*22
  const bend=(z-span*.5)
  const channel=span*.5+392*Math.sin(bend*.00185)-106*Math.sin(bend*.0047)
  const slope=.7252*Math.cos(bend*.00185)-.4982*Math.cos(bend*.0047)
  const breadth=312+117*Math.cos(bend*.0028)+76*Math.sin(bend*.0062)+coarse*106
  // Three natural stone causeways. Their dry tops and their gaps come from
  // the very same signed shoreline as navigation and the river mesh.
  const causeway=Math.min(Math.abs(z-1792)-146,Math.abs(z-4096)-250,Math.abs(z-6400)-146)
  const river=Math.max(Math.abs(x-channel)-breadth+mid*52+chips*20, -causeway+fracture*.38)
  const inlet=6896+108*Math.sin((u-1536)*.0032)+49*Math.sin((u-1536)*.009)
  const estuary=Math.max(inlet-v+fracture, u-2680+Math.sin(v*.005)*116+fracture)
  const sideBranch=4300+227*Math.sin(u*.0026)+120*Math.sin(u*.005)
  const branch=Math.max(Math.abs(v-sideBranch)-Math.max(95,434-.171*u)+fracture, u-2112+fracture)
  const sea=Math.min(river,estuary,branch)
  let fx=slope,fz=1
  if(sea!==river){
    fx=east?1:-1
    fz=fx*(sea===branch?.59*Math.cos(u*.0026)+.60*Math.cos(u*.005):.35*Math.cos((u-1536)*.0032))
  }
  const velocity=Math.hypot(fx,fz)
  const home=v>4096?westSites[0]:westSites[1]
  const dx=u-home.x,dz=v-home.y
  // The exits lead east to the nearby ore field, and along the other flank
  // toward the transverse inlet. Ramp grade is independent of surface noise.
  const south=home===westSites[0],lateral=dz-(south?-68:128)
  const longitudinal=(south?-1:1)*dz,secondAxis=dx-(south?-268:94)
  const radius=Math.hypot(dx, dz*1.07)
  const lip=radius-608+fracture+49*Math.sin((dx+dz)*.008)
  const rampA=Math.max(Math.abs(lateral)-112,342-dx,dx-825)
  const rampB=Math.max(Math.abs(secondAxis)-83,298-longitudinal,longitudinal-830)
  const cut=Math.min(rampA,rampB)
  const shoulder=1-fade(-4,63,cut)
  const t=rampA<rampB?fade(386,775,dx):fade(334,766,longitudinal)
  const shelf=1-fade(-65,48,lip)
  const lift=shelf*(1-shoulder)+(1-t)*shoulder
  const cliff=(1-fade(46,92,Math.abs(lip+10)))*(1-shoulder)
  let spine=Math.min(x,z,span-x,span-z)-88+fracture*.48
  for(const r of buttresses){
    const a=u-r.x,b=v-r.z
    if(Math.abs(a)>r.a+125||Math.abs(b)>r.a+125)continue
    const d=Math.hypot((a*r.c+b*r.s)/r.a,(b*r.c-a*r.s)/r.b)
    spine=Math.min(spine,(d-1)*r.b+fracture*.64)
  }
  // Carve through the ridge at the ramp rather than leaving an invisible
  // obstacle or a rock slab in its path. Keep the industrial pads level.
  spine=Math.max(spine,62-cut,342-radius)
  const crag=1-fade(-126,29,spine)
  const rock=Math.max(1-fade(6,98,spine),cliff,1-fade(24,78,sea))
  const ramp=cut<=0&&t>.001&&t<.999
  const baseDistance=Math.min(radius-294,Math.hypot(dx-234,dz+18)-103)
  const detail=fade(0,124,baseDistance)*(1-shoulder)
  const ripple=(coarse*7+mid*3+chips*.92)*detail
  const peak=crag*(80+coarse*46+mid*55+chips*42)
  const weathering=cliff*(coarse*15+mid*30+chips*22)*detail
  const land=Math.min(200,88*lift+ripple+peak+weathering)
  const depth=fade(-62,48,sea)
  const bed=land*depth+(-67+mid*13+chips*8)*(1-depth)
  const walk=sea>52&&spine>24&&(Math.abs(lip+10)>77||cut<0)&&
    (shoulder<.04||cut<0||Math.abs(t-(1-shelf))<.07)
  const soil=.43*stoneNoise(x,z,372,913)+.36*stoneNoise(x,z,126,701)+.21*stoneNoise(x,z,34,191)
  const grass=fade(-.038,.062,soil+.07*coarse+.045*chips+.06*(1-fade(62,206,sea)))*
    (1-rock)*(1-shoulder*.9)*fade(-58,82,baseDistance)
  return {bed,water:tide,flowX:fx/velocity,flowZ:fz/velocity,grass,rock,walk,ramp}
}

// Lazily materialise the survey only for this map. Each query reads the
// same triangle as the stage, including along a ramp and at a shoreline.
class StormSurvey {
  readonly vertices:StormPoint[]=[]
  readonly clearance=new Float32Array(stride*stride)
  constructor(){
    const gap=this.clearance
    for(let j=0;j<=edge;j++) for(let i=0;i<=edge;i++){
      const v=stormVertex(i*pitch,j*pitch)
      this.vertices.push(v)
      gap[j*stride+i]=v.walk?Infinity:0
    }
    // Chamfer distances are conservative after subtracting the cell radius.
    for(const step of [1,-1]){
      for(let z=step>0?1:edge-1;z>0&&z<edge;z+=step){
        for(let x=step>0?1:edge-1;x>0&&x<edge;x+=step){
          const i=z*stride+x,k=i-stride*step
          gap[i]=Math.min(gap[i],gap[i-step]+pitch,gap[k]+pitch,gap[k-1]+22.62,gap[k+1]+22.62)
        }
      }
    }
  }
  sample(x:number,z:number,field:'bed'|'rock'|'grass'|'flowX'|'flowZ'|'clearance'){
    const u=Math.max(0,Math.min(edge,x/pitch)),v=Math.max(0,Math.min(edge,z/pitch))
    const col=Math.min(edge-1,Math.floor(u)),row=Math.min(edge-1,Math.floor(v))
    const i=row*stride+col,s=u-col,t=v-row
    const a=(index:number)=>field==='clearance'?this.clearance[index]:this.vertices[index][field]
    return s+t<=1?a(i)*(1-s-t)+a(i+1)*s+a(i+stride)*t:
      a(i+stride+1)*(s+t-1)+a(i+1)*(1-t)+a(i+stride)*(1-s)
  }
}
let survey:StormSurvey|undefined
const stormSurvey=()=>survey??=new StormSurvey()
export function stormHeightAt(x:number,z:number){
  return Math.max(tide,stormSurvey().sample(x,z,'bed'))
}
export function stormFieldAt(x:number,z:number):StormPoint {
  const grid=stormSurvey()
  const ix=Math.max(0,Math.min(edge,Math.round(x/pitch))),iz=Math.max(0,Math.min(edge,Math.round(z/pitch)))
  const point=grid.vertices[iz*stride+ix]
  if(x===ix*pitch&&z===iz*pitch)return point
  return {bed:grid.sample(x,z,'bed'),water:tide,rock:grid.sample(x,z,'rock'),grass:grid.sample(x,z,'grass'),
    flowX:grid.sample(x,z,'flowX'),flowZ:grid.sample(x,z,'flowZ'),walk:grid.sample(x,z,'clearance')>8,ramp:point.ramp}
}
export function stormWalkable(p:Pos,padding=0){
  return p.x>=padding&&p.y>=padding&&p.x<=span-padding&&p.y<=span-padding&&
    stormSurvey().sample(p.x,p.y,'clearance')>=Math.max(8,padding+8)
}
function stormBuildable(p:Pos,r:number){
  if(!stormWalkable(p,r)||stormFieldAt(p.x,p.y).ramp)return false
  const h=stormHeightAt(p.x,p.y)
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,x=p.x+r*Math.cos(a),z=p.y+r*Math.sin(a)
    if(stormFieldAt(x,z).ramp||Math.abs(stormHeightAt(x,z)-h)>4)return false
  }
  return true
}
