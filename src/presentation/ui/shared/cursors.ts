import {presentationRace} from '../../../units/sc2-terran.ts'
import cursorAtlasUrl from '../../../../assets/ui/v19/cursors-hd-atlas.png'
import {
  D,
  canMedicHeal, canRepairKind, matchesAbilityProfile,
  isGasExtractorKind,
  siteAllowed,
  type Entity,
  type Frame,
  type Kind,
  type Pos,
  type Sc2Race,
} from '../../../domain/shared.ts'
import {
  SC2_ABILITIES,
  isSc2WorkerKind,
} from '../../../units/sc2-terran.ts'

export type ScrollDir = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'

export type CursorKey =
  | 'arrow-lobby'
  | 'arrow-terran'
  | 'arrow-zerg'
  | 'arrow-protoss'
  | 'context-lobby'
  | 'select-allied'
  | 'select-neutral'
  | 'select-enemy'
  | 'target-allied'
  | 'target-neutral'
  | 'target-enemy'
  | 'target-invalid'
  | 'target-invalid-void'
  | 'hyperlink-lobby'
  | 'grip-open-lobby'
  | 'grip-closed-lobby'
  | 'hyperlink-terran'
  | 'grip-open-terran'
  | 'grip-closed-terran'
  | 'hyperlink-zerg'
  | 'grip-closed-zerg'
  | 'hyperlink-protoss'
  | 'grip-closed-protoss'
  | 'ibeam'
  | `scroll-${ScrollDir}-${Sc2Race}`

interface CursorSlot {
  readonly col: number
  readonly row: number
  readonly hx: number
  readonly hy: number
  readonly fallback: string
}

const SCROLL_DIRS: readonly {readonly dir: ScrollDir, readonly hx: number, readonly hy: number, readonly fallback: string}[] = [
  {dir: 'n', hx: 16, hy: 2, fallback: 'n-resize'},
  {dir: 'ne', hx: 30, hy: 2, fallback: 'ne-resize'},
  {dir: 'e', hx: 30, hy: 16, fallback: 'e-resize'},
  {dir: 'se', hx: 30, hy: 30, fallback: 'se-resize'},
  {dir: 's', hx: 16, hy: 30, fallback: 's-resize'},
  {dir: 'sw', hx: 2, hy: 30, fallback: 'sw-resize'},
  {dir: 'w', hx: 2, hy: 16, fallback: 'w-resize'},
  {dir: 'nw', hx: 2, hy: 2, fallback: 'nw-resize'},
]

const SLOTS: Record<CursorKey, CursorSlot> = (() => {
  const base: Partial<Record<CursorKey, CursorSlot>> = {
    // Row 0: 4 Main Pointers + Context Pointer + 3 Hover Select Brackets
    'arrow-lobby': {col: 0, row: 0, hx: 2, hy: 2, fallback: 'default'},
    'arrow-terran': {col: 1, row: 0, hx: 2, hy: 2, fallback: 'default'},
    'arrow-zerg': {col: 2, row: 0, hx: 2, hy: 2, fallback: 'default'},
    'arrow-protoss': {col: 3, row: 0, hx: 2, hy: 2, fallback: 'default'},
    'context-lobby': {col: 4, row: 0, hx: 2, hy: 2, fallback: 'help'},
    'select-allied': {col: 5, row: 0, hx: 16, hy: 16, fallback: 'pointer'},
    'select-neutral': {col: 6, row: 0, hx: 16, hy: 16, fallback: 'pointer'},
    'select-enemy': {col: 7, row: 0, hx: 16, hy: 16, fallback: 'pointer'},

    // Row 1: 5 Command Target Reticles + 3 Lobby Gauntlet Hands
    'target-allied': {col: 0, row: 1, hx: 16, hy: 16, fallback: 'crosshair'},
    'target-neutral': {col: 1, row: 1, hx: 16, hy: 16, fallback: 'crosshair'},
    'target-enemy': {col: 2, row: 1, hx: 16, hy: 16, fallback: 'crosshair'},
    'target-invalid': {col: 3, row: 1, hx: 16, hy: 16, fallback: 'crosshair'},
    'target-invalid-void': {col: 4, row: 1, hx: 16, hy: 16, fallback: 'not-allowed'},
    'hyperlink-lobby': {col: 5, row: 1, hx: 14, hy: 2, fallback: 'pointer'},
    'grip-open-lobby': {col: 6, row: 1, hx: 16, hy: 16, fallback: 'grab'},
    'grip-closed-lobby': {col: 7, row: 1, hx: 16, hy: 16, fallback: 'grabbing'},

    // Row 2: Racial Hands & Grips + Tactical I-Beam
    'hyperlink-terran': {col: 0, row: 2, hx: 14, hy: 2, fallback: 'pointer'},
    'grip-open-terran': {col: 1, row: 2, hx: 16, hy: 16, fallback: 'grab'},
    'grip-closed-terran': {col: 2, row: 2, hx: 16, hy: 16, fallback: 'grabbing'},
    'hyperlink-zerg': {col: 3, row: 2, hx: 14, hy: 2, fallback: 'pointer'},
    'grip-closed-zerg': {col: 4, row: 2, hx: 16, hy: 16, fallback: 'grabbing'},
    'hyperlink-protoss': {col: 5, row: 2, hx: 14, hy: 2, fallback: 'pointer'},
    'grip-closed-protoss': {col: 6, row: 2, hx: 16, hy: 16, fallback: 'grabbing'},
    'ibeam': {col: 7, row: 2, hx: 16, hy: 16, fallback: 'text'},
  }

  const races: readonly {readonly race: Sc2Race, readonly row: number}[] = [
    {race: 'terran', row: 3},
    {race: 'zerg', row: 4},
    {race: 'protoss', row: 5},
  ]
  for (const {race, row} of races) {
    SCROLL_DIRS.forEach((s, col) => {
      base[`scroll-${s.dir}-${presentationRace(race)}`] = {col, row, hx: s.hx, hy: s.hy, fallback: s.fallback}
    })
  }
  return base as Record<CursorKey, CursorSlot>
})()

const cursorCssMap = new Map<CursorKey, string>()
let installed = false
let cursorReadyPromise: Promise<void> | null = null
let atlasRevision = 0
let currentThemeRace: Sc2Race = 'terran'
let lastEdgeScrollSig = ''

type ImageSetMode = 'standard' | 'webkit' | 'single'

function detectImageSetSupport(): ImageSetMode {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return 'single'
  const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIAAAUAAeImBZsAAAAASUVORK5CYII='
  if (CSS.supports('cursor', `image-set(url("${px}") 1x, url("${px}") 2x) 0 0, default`)) return 'standard'
  if (CSS.supports('cursor', `-webkit-image-set(url("${px}") 1x, url("${px}") 2x) 0 0, default`)) return 'webkit'
  return 'single'
}

function formatCursorCss(url1x: string, url2x: string, hx: number, hy: number, fallback: string, mode: ImageSetMode): string {
  if (mode === 'standard') {
    return `image-set(url("${url1x}") 1x, url("${url2x}") 2x) ${hx} ${hy}, ${fallback}`
  }
  if (mode === 'webkit') {
    return `-webkit-image-set(url("${url1x}") 1x, url("${url2x}") 2x) ${hx} ${hy}, ${fallback}`
  }
  return `url("${url1x}") ${hx} ${hy}, ${fallback}`
}

function publishRootVars(): void {
  if (typeof document === 'undefined') return
  const rootStyle = document.documentElement.style
  rootStyle.setProperty('--v19-cursor', getCursorCss('arrow-lobby'))
  rootStyle.setProperty('--v19-cursor-hi', getCursorCss('hyperlink-lobby'))
  rootStyle.setProperty('--v19-cursor-context', getCursorCss('context-lobby'))
  rootStyle.setProperty('--v19-cursor-grip-open', getCursorCss('grip-open-lobby'))
  rootStyle.setProperty('--v19-cursor-grip-closed', getCursorCss('grip-closed-lobby'))
  rootStyle.setProperty('--v19-cursor-ibeam', getCursorCss('ibeam'))
  applyRaceRootVars(currentThemeRace)
}

function applyRaceRootVars(race: Sc2Race): void {
  if (typeof document === 'undefined') return
  const rootStyle = document.documentElement.style
  rootStyle.setProperty('--sc-cursor-arrow', getCursorCss(`arrow-${presentationRace(race)}`))
  rootStyle.setProperty('--sc-cursor-hand', getCursorCss(`hyperlink-${presentationRace(race)}`))
  rootStyle.setProperty('--sc-cursor-grip-open', getCursorCss('grip-open-terran'))
  rootStyle.setProperty('--sc-cursor-grip-closed', getCursorCss(`grip-closed-${presentationRace(race)}`))
  rootStyle.setProperty('--sc-cursor-target-neutral', getCursorCss('target-neutral'))
  rootStyle.setProperty('--sc-cursor-target-enemy', getCursorCss('target-enemy'))
  rootStyle.setProperty('--sc-cursor-ibeam', getCursorCss('ibeam'))
}

/** Decode `assets/ui/v19/cursors-hd-atlas.png` once and publish Retina 1x/2x hardware cursors. */
export function installHdCursors(): void {
  if (installed || typeof document === 'undefined') return
  installed = true
  publishRootVars()

  const img = new Image()
  img.onload = () => {
    const mode = detectImageSetSupport()
    const c64 = document.createElement('canvas')
    c64.width = 64
    c64.height = 64
    const ctx64 = c64.getContext('2d')!

    const c32 = document.createElement('canvas')
    c32.width = 32
    c32.height = 32
    const ctx32 = c32.getContext('2d')!
    ctx32.imageSmoothingEnabled = true
    ctx32.imageSmoothingQuality = 'high'

    for (const [key, slot] of Object.entries(SLOTS) as [CursorKey, CursorSlot][]) {
      ctx64.clearRect(0, 0, 64, 64)
      ctx64.drawImage(img, slot.col * 64, slot.row * 64, 64, 64, 0, 0, 64, 64)
      const url2x = c64.toDataURL('image/png')

      ctx32.clearRect(0, 0, 32, 32)
      ctx32.drawImage(c64, 0, 0, 64, 64, 0, 0, 32, 32)
      const url1x = c32.toDataURL('image/png')

      cursorCssMap.set(key, formatCursorCss(url1x, url2x, slot.hx, slot.hy, slot.fallback, mode))
    }

    atlasRevision++
    publishRootVars()
    lastEdgeScrollSig = ''
    resolveReady()
  }
  img.onerror = () => resolveReady()
  let resolveReady!: () => void
  cursorReadyPromise = new Promise<void>(resolve => { resolveReady = resolve })
  img.src = cursorAtlasUrl
}

export function whenHdCursorsReady(): Promise<void> {
  installHdCursors()
  return cursorReadyPromise ?? Promise.resolve()
}

export function getCursorAtlasRevision(): number {
  return atlasRevision
}

export function getCursorCss(key: CursorKey): string {
  return cursorCssMap.get(key) ?? SLOTS[key].fallback
}

export function syncBattleCursorTheme(race: Sc2Race): void {
  if (race === currentThemeRace && atlasRevision > 0) return
  currentThemeRace = race
  applyRaceRootVars(race)
}

function scrollDirFromDelta(dx: number, dy: number): ScrollDir | null {
  if (dx === 0 && dy < 0) return 'n'
  if (dx > 0 && dy < 0) return 'ne'
  if (dx > 0 && dy === 0) return 'e'
  if (dx > 0 && dy > 0) return 'se'
  if (dx === 0 && dy > 0) return 's'
  if (dx < 0 && dy > 0) return 'sw'
  if (dx < 0 && dy === 0) return 'w'
  if (dx < 0 && dy < 0) return 'nw'
  return null
}

/** Toggle global 8-way screen-edge scroll chevron cursor across `#arena` and `#hud` perimeter. */
export function setEdgeScrollCursor(race: Sc2Race, dx: number, dy: number): void {
  if (typeof document === 'undefined') return
  const dir = scrollDirFromDelta(dx, dy)
  const sig = dir ? `${race}:${dir}:${atlasRevision}` : ''
  if (sig === lastEdgeScrollSig) return
  lastEdgeScrollSig = sig

  const html = document.documentElement
  if (!dir) {
    delete html.dataset.edgeScroll
    return
  }
  html.style.setProperty('--sc-cursor-edge-scroll', getCursorCss(`scroll-${dir}-${presentationRace(race)}`))
  html.dataset.edgeScroll = '1'
}

export function isTargetingMode(mode: string): boolean {
  return !!mode && !mode.startsWith('menu:')
}

export function resolveMinimapCursorKey(race: Sc2Race, mode: string, dragging: boolean): CursorKey {
  if (dragging) return `grip-closed-${presentationRace(race)}`
  if (isTargetingMode(mode)) {
    if (mode.startsWith('build:') || mode === 'heal') return 'target-invalid-void'
    if (mode === 'attack' || mode === 'advance' || mode === 'push') return 'target-enemy'
    return 'target-neutral'
  }
  return `arrow-${presentationRace(race)}`
}

export interface BattlefieldCursorState {
  readonly race: Sc2Race
  readonly panning: boolean
  readonly draggingBox: boolean
  readonly edgeDx: number
  readonly edgeDy: number
  readonly mode: string
  readonly ground: Pos | null
  readonly hit?: Entity
  readonly chosen: readonly Entity[]
  readonly frame: Frame
}

const FRIENDLY_ONLY_UNIT_ABILITIES = new Set([
  'repair_target',
  'spawn_larva',
  'transfusion',
  'chrono_boost',
])

const OFFENSIVE_UNIT_ABILITIES = new Set([
  'snipe',
  'lock_on',
  'yamato_cannon',
  'feedback',
])

function resolveAbilityCursor(
  abilityId: string,
  ground: Pos | null,
  hit: Entity | undefined,
  chosen: readonly Entity[],
  frame: Frame,
): CursorKey {
  if (abilityId === 'land_building') {
    const first = chosen[0]
    if (!first || !ground) return 'target-invalid-void'
    const ok = siteAllowed(first.kind, ground, frame.entities.filter(e => e.id !== first.id), 0, frame.map)
    return ok ? 'target-allied' : 'target-invalid-void'
  }

  const spec = SC2_ABILITIES[abilityId]
  if (!spec) {
    const caster = chosen.find(e=>e.heroView?.actions.some(a=>a.id===abilityId && !a.disabled)) ??
      chosen.find(e=>e.heroView?.actions.some(a=>a.id===abilityId))
    const action = caster?.heroView?.actions.find(a=>a.id===abilityId)
    if (!action) return 'target-neutral'
    if (['hero:cast:Aeat','hero:cast:Agra','hero:cast:Aesn'].includes(abilityId)) {
      return hit?.resource?.appearance==='tree' ? 'target-allied' : 'target-invalid-void'
    }
    if (abilityId==='hero:cast:Aent') return hit?.kind==='sc2_geyser' ? 'target-allied' : 'target-invalid-void'
    if (action.targeting !== 'unit') return ground ? 'target-neutral' : 'target-invalid-void'
    if (!hit) return 'target-invalid'
    const friendly = hit.team === (frame.viewerTeam ?? 0) || frame.allyTeams?.includes(hit.team)
    if (action.aim === 'ally' && !friendly || action.aim === 'enemy' && (friendly || hit.team===2)) return 'target-invalid-void'
    if (caster && abilityId.startsWith('hero:cast:') &&
        !matchesAbilityProfile(caster,hit,abilityId.slice(10),!!friendly,action.level)) return 'target-invalid-void'
    return friendly ? 'target-allied' : hit.team===2 ? 'target-neutral' : 'target-enemy'
  }

  if (spec.targeting === 'unit') {
    if (!hit) return 'target-invalid'
    const isAlly = hit.team === (frame.viewerTeam ?? 0) || Boolean(frame.allyTeams?.includes(hit.team))
    const isEnemy = hit.team !== 2 && !isAlly
    if (frame.rules && !chosen.some(e=>matchesAbilityProfile(e,hit,abilityId,isAlly))) return 'target-invalid-void'
    if (FRIENDLY_ONLY_UNIT_ABILITIES.has(abilityId)) {
      if (!isAlly) return 'target-invalid-void'
      if (abilityId === 'repair_target') {
        const mech = chosen.some(worker=>canRepairKind(worker.kind,hit.kind))
        return mech && (hit.build ?? 1) >= 1 && hit.maxHp && hit.hp < hit.maxHp ? 'target-allied' : 'target-invalid-void'
      }
      if (abilityId === 'spawn_larva') {
        return hit.kind === 'sc2_hatchery' || hit.kind === 'sc2_lair' || hit.kind === 'sc2_hive'
          ? 'target-allied'
          : 'target-invalid-void'
      }
      return 'target-allied'
    }
    if (OFFENSIVE_UNIT_ABILITIES.has(abilityId)) {
      return isEnemy ? 'target-enemy' : 'target-invalid-void'
    }
    // Dual friendly/enemy unit abilities (e.g. Viper Abduct)
    if (isAlly) return 'target-allied'
    if (isEnemy) return 'target-enemy'
    return 'target-invalid-void'
  }

  // Point / AoE abilities
  if (abilityId === 'calldown_mule') {
    if (hit?.resource?.role === 'none') return 'target-invalid-void'
    if (hit?.kind === 'ore' || hit?.kind === 'sc2_mineral') return 'target-allied'
  }
  const hitAlly = Boolean(hit && (hit.team === (frame.viewerTeam ?? 0) || frame.allyTeams?.includes(hit.team)))
  const hitEnemy = Boolean(hit && hit.team !== 2 && !hitAlly)
  if (hitEnemy) return 'target-enemy'
  if (hitAlly) return 'target-allied'
  return 'target-neutral'
}

/** Full StarCraft II 6-priority battlefield mouse cursor state resolver. */
export function resolveBattlefieldCursorKey(state: BattlefieldCursorState): CursorKey {
  const {race, panning, draggingBox, edgeDx, edgeDy, mode, ground, hit, chosen, frame} = state
  const selfTeam = frame.viewerTeam ?? 0
  const hitOwn = Boolean(hit && hit.team === selfTeam)
  const hitAlly = Boolean(hit && (hit.team === selfTeam || frame.allyTeams?.includes(hit.team)))
  const hitEnemy = Boolean(hit && hit.team !== 2 && !hitAlly)

  // 1. Middle-mouse camera drag-panning
  if (panning) return `grip-closed-${presentationRace(race)}`

  // 2. 8-direction screen-edge camera scrolling
  const scrollDir = scrollDirFromDelta(edgeDx, edgeDy)
  if (scrollDir && !draggingBox) return `scroll-${scrollDir}-${presentationRace(race)}`

  // 3. Left-mouse marquee selection box dragging keeps steady racial arrow
  if (draggingBox) return `arrow-${presentationRace(race)}`

  // 4. Active command / placement / ability targeting mode
  if (isTargetingMode(mode)) {
    if (mode.startsWith('build:')) {
      const kind = mode.slice(6) as Kind
      if (!ground || !D[kind]) return 'target-invalid-void'
      return siteAllowed(kind, ground, frame.entities, selfTeam, frame.map, frame.creep, Boolean(frame.cheats?.mapRevealed), frame.lingeringSight, frame.allyTeams, frame.blightZones, frame.blight) ? 'target-allied' : 'target-invalid-void'
    }

    if (mode.startsWith('ability:')) {
      return resolveAbilityCursor(mode.slice(8), ground, hit, chosen, frame)
    }

    if (mode === 'heal') {
      if (!hit) return 'target-invalid'
      return chosen.some(e => canMedicHeal(e, hit,!!frame.rules && hitAlly)) ? 'target-allied' : 'target-invalid-void'
    }

    if (mode === 'harvest') {
      if (!hit || hit.resource?.role === 'none') return hit ? 'target-invalid-void' : 'target-invalid'
      if (hit.kind === 'sc2_geyser') {
        const gather = frame.rules && chosen.some(e=>['wc3_ewsp','wc3_hpea','wc3_opeo'].includes(e.kind))
        return gather ? 'target-allied' : 'target-invalid-void'
      }
      if (frame.rules === 'warcraft' && hit.kind === 'sc2_mineral' && chosen.every(e=>e.kind==='wc3_uaco')) return 'target-invalid-void'
      if (
        hit.kind === 'ore' ||
        hit.kind === 'sc2_mineral' ||
        (isGasExtractorKind(hit.kind) && hitOwn && (hit.build ?? 1) >= 1) ||
        (hitOwn && (hit.build ?? 1) < 1 && D[hit.kind]?.building)
      ) {
        return 'target-allied'
      }
      return 'target-invalid-void'
    }

    if (mode === 'attack' || mode === 'advance' || mode === 'push') {
      if (mode !== 'push' && hit?.resource?.appearance === 'tree') {
        return chosen.some(e=>e.canTargetTrees) ? 'target-enemy' : 'target-invalid-void'
      }
      if (hitEnemy) return 'target-enemy'
      if (hitAlly) {
        if (mode !== 'push' && chosen.length > 0 && chosen.every(e => e.id === hit!.id)) {
          return 'target-invalid-void'
        }
        return mode === 'push' ? 'target-allied' : 'target-enemy'
      }
      return 'target-neutral'
    }

    // move, patrol, rally, etc.
    if (hitEnemy) return 'target-enemy'
    if (hitAlly) return 'target-allied'
    return 'target-neutral'
  }

  // 5. Idle hover over selectable battlefield entity (friendly / neutral mineral-geyser / enemy)
  if (hit && hit.hp > 0) {
    if (hitAlly) return 'select-allied'
    if (hitEnemy) return 'select-enemy'
    return 'select-neutral'
  }

  // Auto-hint when worker hovers raw open geyser while selected? Keep standard select-neutral bracket
  void isSc2WorkerKind

  // 6. Default racial tactical pointer
  return `arrow-${presentationRace(race)}`
}
