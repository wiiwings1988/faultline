import {NEUTRAL_TEAM, colorForTeam, isAllyOfViewer, isEnemyOfViewer, type Frame} from '../domain/shared.ts'

/**
 * 0 = 标准玩家队色（小地图与 3D 战场均显示各玩家独立队色）
 * 1 = 全场 + 小地图敌我色（3D 单位/建筑/肖像与小地图同步为 己方青绿 / 盟友金黄 / 敌军鲜红）
 * 2 = 仅小地图敌我色（小地图为敌我高对比色，3D 战场恢复各玩家独立队色）
 */
export type AllyColorMode = 0 | 1 | 2

let currentMode: AllyColorMode = 0
let currentViewerTeam = 0
let currentAllySet = new Set<number>([0])
let paletteRevision = 0
const listeners = new Set<() => void>()

function notify(): void {
  paletteRevision++
  for (const fn of listeners) fn()
}

export function onTeamPaletteChange(fn: () => void): () => boolean {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getAllyColorMode(): AllyColorMode {
  return currentMode
}

export function getTeamPaletteRevision(): number {
  return paletteRevision
}

export function minimapAllyColorsActive(): boolean {
  return currentMode === 1 || currentMode === 2
}

export function fieldAllyColorsActive(): boolean {
  return currentMode === 1
}

export function cycleAllyColorMode(): AllyColorMode {
  currentMode = ((currentMode + 1) % 3) as AllyColorMode
  notify()
  return currentMode
}

export function allyColorModeNotice(mode: AllyColorMode = currentMode): string {
  if (mode === 1) return '敌我颜色：全场 + 小地图（己方青绿 · 盟友金黄 · 敌军鲜红）'
  if (mode === 2) return '敌我颜色：仅小地图（3D 战场恢复各玩家队色）'
  return '敌我颜色：标准玩家队色'
}

export function allyColorModeTip(mode: AllyColorMode = currentMode): string {
  const status = mode === 1 ? '全场 + 小地图' : mode === 2 ? '仅小地图' : '标准玩家队色'
  return `切换敌我高对比颜色（Alt+A / Alt+F）· 当前：${status}`
}

export function syncTeamPaletteFrame(frame?: Pick<Frame, 'viewerTeam' | 'allyTeams'>): void {
  if (!frame) return
  const vt = frame.viewerTeam ?? 0
  const allies = frame.allyTeams ?? []
  let same = vt === currentViewerTeam && currentAllySet.size === allies.length + (allies.includes(vt) ? 0 : 1)
  if (same) {
    if (!currentAllySet.has(vt)) same = false
    for (let i = 0; same && i < allies.length; i++) {
      if (!currentAllySet.has(allies[i])) same = false
    }
  }
  if (same) return
  currentViewerTeam = vt
  currentAllySet = new Set<number>([vt, ...allies])
  if (currentMode !== 0) notify()
}

export function relationForTeam(team: number): 'neutral' | 'self' | 'ally' | 'enemy' {
  if (team === NEUTRAL_TEAM) return 'neutral'
  if (team === currentViewerTeam) return 'self'
  if (currentAllySet.has(team)) return 'ally'
  return 'enemy'
}

export function displayColorForTeam(team: number, explicitPlayerColor?: string): string {
  if (currentMode === 1) {
    const rel = relationForTeam(team)
    if (rel === 'neutral') return '#c6953c'
    if (rel === 'self') return '#10d998'
    if (rel === 'ally') return '#f5b81d'
    return '#e62419'
  }
  return explicitPlayerColor || colorForTeam(team)
}

export function minimapAllyHexForTeam(team: number, frame: Frame): string {
  const selfTeam = frame.viewerTeam ?? 0
  if (team === NEUTRAL_TEAM) return '#52d9f7'
  if (team === selfTeam) return '#10e8b2'
  if (isAllyOfViewer(team, frame) && !isEnemyOfViewer(team, frame)) return '#facc15'
  return '#ff3b30'
}
