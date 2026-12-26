import type {RoomMapRef, RoomSeatView, RoomStateSnapshot} from '../../../../application/contracts.ts'
import type {RosterMode} from '../../../../domain/shared.ts'
import {getCatalogMapById} from '../../../maps/map-library.ts'
import {v19UiArt} from '../../shared/v19-art.ts'
import type {LocalMapSummary, RaceId} from '../../types.ts'
import {BRAINS, RACE_TITLE, ROSTER_HINT, ROSTER_TITLE} from '../versus-lobby/lineup.ts'

export {BRAINS, RACE_TITLE, ROSTER_HINT, ROSTER_TITLE}
export const SIDES = ['我方阵营', '敌方阵营'] as const
export const RACES: readonly RaceId[] = ['terran', 'zerg', 'protoss']
export const ROSTER_SHORT: Record<RosterMode, string> = {
  custom: '新人类',
  sc2: '经典人族',
}

export const RACE_CRESTS: Record<RaceId, string> = {
  terran: v19UiArt.crestTerran,
  zerg: v19UiArt.crestZerg,
  protoss: v19UiArt.crestProtoss,
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text) node.textContent = text
  return node
}

export function mkBtn(label: string, cls = 'v19-btn', title = ''): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  b.textContent = label
  if (title) b.title = title
  return b
}

export function raceBadge(race: RaceId | 'random'): HTMLElement {
  if (race === 'random') return el('i', 'mp-race-unknown', '?')
  const img = document.createElement('img')
  img.className = 'mp-race-crest'
  img.src = RACE_CRESTS[race]
  img.alt = ''
  img.draggable = false
  return img
}

export function formatChatTime(ms: number): string {
  const d = new Date(ms)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function buildInviteUrl(code: string): string {
  const url = new URL(location.href)
  url.searchParams.set('room', code)
  url.searchParams.delete('map')
  url.searchParams.delete('test')
  url.searchParams.delete('menu')
  url.searchParams.delete('direct')
  url.searchParams.delete('campaign')
  return url.toString()
}

export function resolveMapRef(selectedMap: string, localMap?: LocalMapSummary): RoomMapRef {
  if (selectedMap === 'local' && localMap) {
    const cat = localMap.catalogId ? getCatalogMapById(localMap.catalogId) : undefined
    const starts = localMap.starts ?? localMap.region.layout.starts.length ?? cat?.starts ?? 2
    return {
      mapId: 'local',
      title: localMap.name || cat?.title || '本地地图',
      starts,
      ...(cat?.id ? {catalogId: cat.id} : {}),
      ...(cat?.chunkFile ? {chunkFile: cat.chunkFile} : {}),
      ...(cat?.blobKey ? {blobKey: cat.blobKey} : {}),
    }
  }
  const preset = getCatalogMapById(selectedMap)
  const mapId = (selectedMap === 'lab' || selectedMap === 'training' ? 'ashes' : selectedMap) as RoomMapRef['mapId']
  return {
    mapId,
    title: preset?.title ?? mapId,
    starts: preset?.starts ?? 2,
  }
}

export function radarSeatsFromRoom(room: RoomStateSnapshot, playerId: string) {
  return room.seats
    .filter(s => s.role !== 'empty')
    .map(s => ({
      team: s.side,
      index: s.slotIndex,
      role: s.role === 'human' && s.playerId === playerId ? 'self' : s.role === 'human' ? 'player' : s.role,
      race: s.race,
    }))
}

export function seatRoleSummary(seat: RoomSeatView): string {
  if (seat.role === 'human') {
    if (seat.isHost) return '房主'
    return seat.ready ? '已准备' : '未准备'
  }
  if (seat.role === 'cpu') return `AI · ${BRAINS[seat.aiProfile]}`
  if (seat.role === 'open') return '空位'
  return '关闭'
}

export function connStatusLabel(status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting', rttMs: number): string {
  if (status === 'connected') return rttMs > 0 ? `已连接 · ${rttMs}ms` : '已连接'
  if (status === 'connecting') return '连接中…'
  if (status === 'reconnecting') return '重连中…'
  return '未连接'
}

export function rttTone(rttMs: number): 'good' | 'warn' | 'bad' | 'idle' {
  if (rttMs <= 0) return 'idle'
  if (rttMs <= 60) return 'good'
  if (rttMs <= 140) return 'warn'
  return 'bad'
}

export function makeDefaultRoomName(playerName: string): string {
  const base = playerName.trim() || '指挥官'
  return `${base} 的战区`.slice(0, 18)
}

export function roomMapMetaText(room: RoomStateSnapshot, localMap?: LocalMapSummary): {
  sizeLabel: string
  resourcesLabel: string
  eraLabel: string
} {
  if (room.map.mapId === 'local') {
    const cat = room.map.catalogId ? getCatalogMapById(room.map.catalogId) : undefined
    const lm = localMap && (!room.map.catalogId || localMap.catalogId === room.map.catalogId) ? localMap : undefined
    const sizeLabel = lm?.sizeLabel ?? cat?.sizeLabel ?? (lm?.region ? `${lm.region.size.width / 64}×${lm.region.size.height / 64}` : '自定义')
    const ores = lm?.minerals ?? cat?.minerals ?? lm?.region?.layout.ores.length
    const vents = lm?.vents ?? cat?.vents ?? lm?.region?.vents.length
    const resourcesLabel = ores !== undefined ? `${ores}矿 · ${vents ?? 0}气` : '随房主同步'
    const eraLabel = lm?.era ?? cat?.era ?? '联机自定义'
    return {sizeLabel, resourcesLabel, eraLabel}
  }
  const preset = getCatalogMapById(room.map.mapId)
  return {
    sizeLabel: preset?.sizeLabel ?? '标准',
    resourcesLabel: preset ? `${preset.minerals}矿 · ${preset.vents}气` : '标准资源',
    eraLabel: preset?.era ?? '官方战场',
  }
}

export function plainMapTitle(title: string): string {
  return title.replace(/^训练场\s*·\s*/, '').replace(/\.(scm|scx|json)$/i, '')
}
