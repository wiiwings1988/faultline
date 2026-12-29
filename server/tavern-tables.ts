import type {TavernIdentity,TavernTable} from '../src/application/tavern.ts'
import type {GameRoom} from './room.ts'

export const TABLES = 14
type Visitor = {profile:TavernIdentity; line:number; client:{roomCode:string|null}}

// A scene slot is not a reservation. Allocate only after RoomManager has
// admitted someone, and keep each occupied line/slot stable across list updates.
export class TavernTables {
  private readonly homes = new Map<string,number>()
  private readonly views = new Map<number,TavernTable[]>()

  forLine(line:number): TavernTable[] { return this.views.get(line) ?? [] }
  lines(): IterableIterator<number> { return this.views.keys() }

  reconcile(rooms: ReadonlyMap<string,GameRoom>, visitors: ReadonlyMap<string,Visitor>,
    preference?: {code:string; slot:number}): void {
    const wanted = new Map<number,Map<string,TavernTable['seats']>>()
    for (const code of this.homes.keys()) {
      const room = rooms.get(code)
      if (!room || room.isPrivate) this.homes.delete(code)
    }

    for (const room of rooms.values()) {
      if (room.isPrivate) continue
      const host = visitors.get(room.hostPlayerId)
      if (host?.client.roomCode === room.code && !this.homes.has(room.code)) {
        this.homes.set(room.code,host.line)
      }
      const home = this.homes.get(room.code)
      const lines = new Set<number>()
      if (home !== undefined) lines.add(home)
      const seats: TavernTable['seats'] = []
      for (const seat of room.humanSeats()) {
        const visitor = seat.playerId && visitors.get(seat.playerId)
        if (!visitor || visitor.client.roomCode !== room.code || !seat.connected) continue
        seats.push({...visitor.profile,line:visitor.line})
        lines.add(visitor.line)
      }
      // Keep the original table when the host changes or walks to another line.
      // Each remote line gets at most one mirror of the same public room.
      for (const line of lines) {
        const desired = wanted.get(line) ?? new Map<string,TavernTable['seats']>()
        desired.set(room.code,seats)
        wanted.set(line,desired)
      }
    }

    for (const line of this.views.keys()) if (!wanted.has(line)) this.views.delete(line)
    for (const [line,desired] of wanted) {
      const view: TavernTable[] = []
      const taken = new Set<number>()
      for (const {slot,code} of this.forLine(line)) {
        const seats = desired.get(code)
        if (!seats) continue
        view.push({slot,code,seats})
        taken.add(slot)
        desired.delete(code)
      }
      for (const [code,seats] of desired) {
        if (taken.size >= TABLES) break // The global room browser still includes it.
        let slot = preference?.code === code ? preference.slot : 0
        if (taken.has(slot)) slot = 0
        while (taken.has(slot)) slot++
        view.push({slot,code,seats})
        taken.add(slot)
      }
      this.views.set(line,view.sort((a,b) => a.slot-b.slot))
    }
  }

  clear(): void {
    this.views.clear()
    this.homes.clear()
  }
}
