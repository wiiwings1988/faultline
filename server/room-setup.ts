import {randomBytes} from 'node:crypto'
import type {RoomMapRef, RoomSeatView, RoomSetupSeat} from '../src/application/contracts.ts'
import {makeLocalRegion, type LocalData} from '../src/domain/field-layout.ts'
import {mapLayout, type PlayerSide, type TerrainRegion} from '../src/domain/shared.ts'

type Layout = {map: RoomMapRef; customLayout: LocalData | null; region: TerrainRegion | null}

/** Derive capacity from the layout that the simulator will actually use. */
export function prepareRoomMap(ref: RoomMapRef, layout?: LocalData | null): Layout {
  const mapId = ref.mapId
  if (mapId !== 'ashes' && mapId !== 'storm' && mapId !== 'coastal' && mapId !== 'training' && mapId !== 'local') {
    throw Error('当前地图无法联机')
  }
  const customLayout = mapId === 'local' ? layout ?? null : null
  if (mapId === 'local' && !customLayout) throw Error('请先同步自定义地图')
  if (customLayout?.crosscraft?.mode === 'ugc_scripted') throw Error('脚本地图仅支持本地开局')
  const region = customLayout && makeLocalRegion(customLayout)
  const actual = region?.layout ?? mapLayout(mapId)
  const starts = actual.starts.length || actual.homes.length
  if (starts < 2 || starts > 8) throw Error('联机地图需要 2 至 8 个出生点')
  const map: RoomMapRef = {
    mapId, title: String(ref.title ?? mapId).slice(0, 64), starts,
    ...(customLayout && typeof ref.catalogId === 'string' ? {catalogId: ref.catalogId} : {}),
    ...(customLayout && typeof ref.chunkFile === 'string' ? {chunkFile: ref.chunkFile} : {}),
    ...(customLayout && typeof ref.blobKey === 'string' ? {blobKey: ref.blobKey} : {}),
  }
  return {map, customLayout, region}
}

export function slotsOnSide(starts: number, side: PlayerSide): 1 | 2 | 3 | 4 {
  return Math.floor((starts + 1 - side) / 2) as 1 | 2 | 3 | 4
}

export function recruitable(seat: RoomSeatView, mapBased: boolean): boolean {
  return seat.role === 'open' || (mapBased && seat.role === 'cpu' && !seat.fixedCpu)
}

/** Invitations identify a particular seat and never travel in public room lists. */
export class SeatInvitations {
  private readonly tokens = new Map<number, string>()

  token(team: number): string {
    let value = this.tokens.get(team)
    if (!value) {
      value = randomBytes(24).toString('base64url')
      this.tokens.set(team, value)
    }
    return value
  }

  find(token: string, active: RoomSeatView[]): RoomSeatView | undefined {
    if (!token) return
    return active.find(s => recruitable(s, true) && this.tokens.get(s.team) === token)
  }

  revoke(team: number): void { this.tokens.delete(team) }
  reset(): void { this.tokens.clear() }
}

/** Preserve this exact computer when a human takes its place and later leaves. */
export function backupSlot(seat: RoomSeatView): RoomSetupSeat {
  return {
    team: seat.team,
    role: seat.role === 'human' ? 'cpu' : seat.role,
    race: seat.race,
    rosterMode: seat.rosterMode ?? 'custom',
    aiProfile: seat.aiProfile,
    ...(seat.role === 'cpu' && seat.fixedCpu ? {fixedCpu: true} : {}),
  }
}
