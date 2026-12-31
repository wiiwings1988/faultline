import type {TavernAction,TavernIdentity,TavernMapPreview,TavernTable,TavernTableSeat} from '../src/application/tavern.ts'
import {SIDE_TEAM_IDS,sideOfTeam,type MapId,type MatchRules,type Sc2Race} from '../src/domain/shared.ts'
import type {GameRoom} from './room.ts'

export const TABLES = 14
export type TavernMatchView = {
  id:string; code?:string; mapTitle:string; mapId:MapId; rules:MatchRules; expiresAt:number
  players:readonly {playerId:string; team:number; race:Sc2Race|'random'; accepted:boolean}[]
  preview?:TavernMapPreview
}
type Visitor = {
  profile:TavernIdentity; line:number; active:boolean; client:{roomCode:string|null}
  preparing?:Extract<TavernAction,{action:'prepare'}>
}
type Projection = Omit<TavernTable,'slot'>
const draftId=(guest:Visitor)=>'draft:'+guest.profile.id
const matchId=(id:string)=>'match:'+id
const visible=(room:GameRoom)=>room.mapBased || !room.isPrivate
// Presence can be hidden when a player enters combat. Keep the public card
// handle without copying a session, an actual room id or an off-line pose.
export function publicIdentity(guest:Visitor):TavernIdentity {
  const {id,name,avatar}=guest.profile
  return {id,name,avatar}
}
const address=(team:number)=>{
  const side=sideOfTeam(team)
  return {team,side,slotIndex:SIDE_TEAM_IDS[side].indexOf(team)+1}
}

function pendingSeat(team:number,match:TavernMatchView|undefined,guests:ReadonlyMap<string,Visitor>):TavernTableSeat {
  const player=match?.players.find(p=>p.team===team)
  const guest=player && guests.get(player.playerId)
  const identity=guest && publicIdentity(guest)
  return {...address(team),role:'pending',name:identity?.name??'匹配玩家',identity,
    race:player?.race??'random',ready:!!player?.accepted}
}

function draftSeats(guest:Visitor):TavernTableSeat[] {
  const draft=guest.preparing?.draft
  const owner:TavernTableSeat={...address(0),role:'human',identity:publicIdentity(guest),name:guest.profile.name,
    isHost:true,race:draft?.race??'random',connected:true,ready:true}
  if(!draft || draft.scripted)return [owner]
  return [owner,...draft.seats.map(s=>({...s,...address(s.team),name:''}))]
}

// A projection has no admission rights. Draft ids and private room codes
// remain internal and are redacted at the per-recipient snapshot boundary.
export class TavernTables {
  private readonly homes = new Map<string,number>()
  private readonly views = new Map<number,TavernTable[]>()
  private nextId=0
  private previous:readonly TavernMatchView[]=[]

  forLine(line:number): TavernTable[] { return this.views.get(line) ?? [] }
  lines(): IterableIterator<number> { return this.views.keys() }

  // Only an explicit pick may move an existing draft. A freed slot must
  // never pull another guest's projector back after a collision.
  moveDraft(guest:Visitor,slot:number):void {
    const view=this.forLine(guest.line)
    if(slot<0 || view.some(t=>t.slot===slot))return
    const table=view.find(t=>t.code===draftId(guest))
    if(table)table.slot=slot
  }

  reconcile(rooms: ReadonlyMap<string,GameRoom>, visitors: ReadonlyMap<string,Visitor>,
    preference?: {code:string; slot:number}, proposals:readonly TavernMatchView[]=[]): void {
    const wanted = new Map<number,Map<string,Projection>>()
    const add=(line:number,projection:Projection)=>{
      const desired=wanted.get(line)??new Map<string,Projection>()
      desired.set(projection.code,projection)
      wanted.set(line,desired)
    }
    const promoted=new Map<string,string>()
    const choices=new Map<string,number>()
    const matching=new Set<string>()
    // Preserve the lens and camera when a proposed table becomes a room.
    // Use admission, never acceptance alone, as proof that seating completed.
    for(const match of this.previous){
      if(match.code)continue
      const code=match.players.map(p=>visitors.get(p.playerId)?.client.roomCode).find(Boolean)
      const room=code && rooms.get(code)
      if(room && match.players.every(p=>room.seatOfPlayer(p.playerId)))
        promoted.set(matchId(match.id),room.code)
    }
    this.previous=proposals
    if(preference)choices.set(preference.code,preference.slot)
    for (const code of this.homes.keys()) {
      const room = rooms.get(code)
      if (!room || !visible(room)) this.homes.delete(code)
    }

    for (const room of rooms.values()) {
      if (!visible(room)) continue
      const host = visitors.get(room.hostPlayerId)
      if (host?.client.roomCode === room.code && !this.homes.has(room.code)) {
        this.homes.set(room.code,host.line)
        if (room.mapBased) promoted.set(draftId(host),room.code)
      }
      const home = this.homes.get(room.code)
      const lines = new Set<number>()
      if (home !== undefined) lines.add(home)
      const seats: TavernTable['seats'] = []
      for (const seat of room.humanSeats()) {
        const visitor = seat.playerId && visitors.get(seat.playerId)
        if (!visitor || visitor.client.roomCode !== room.code || !seat.connected) continue
        seats.push({...publicIdentity(visitor),line:visitor.line})
        lines.add(visitor.line)
      }
      // One key across public/private toggles, one mirror per participant line.
      if(!seats.length && room.mapBased)continue
      const preview=room.mapBased ? room.tablePreview : undefined
      const matches=proposals.filter(m=>m.code===room.code && room.status==='lobby')
      for(const match of matches)for(const player of match.players){
        const peer=visitors.get(player.playerId)
        if(peer)lines.add(peer.line)
        matching.add(player.playerId)
      }
      const lineup=room.activeSeats().map((s):TavernTableSeat=>{
        if(s.role!=='human' && room.pendingTeams.has(s.team)){
          const match=matches.find(m=>m.players.some(p=>p.team===s.team))
          return pendingSeat(s.team,match,visitors)
        }
        const visitor=s.role==='human' && s.playerId ? visitors.get(s.playerId) : undefined
        const identity=visitor && publicIdentity(visitor)
        return {team:s.team,side:s.side,slotIndex:s.slotIndex,role:s.role,race:s.race,
          name:identity?.name??s.name,identity,ready:s.ready,connected:s.connected,
          fixedCpu:s.fixedCpu,isHost:s.role==='human' && s.playerId===room.hostPlayerId,
          joinable:!room.isPrivate && !room.countdownEndsAt && room.canRecruit(s)}
      })
      for (const line of lines) {
        add(line,{code:room.code,seats,lineup,mapId:room.map.mapId,mapTitle:room.map.title,
          status:room.status,rules:room.rules,countdownEndsAt:room.countdownEndsAt??undefined,
          ...(matches.length ? {proposalId:matches[0].id,expiresAt:matches[0].expiresAt} : {}),
          ...(room.isPrivate?{locked:true}:{}),...(preview?{preview}:{})})
      }
    }
    for(const match of proposals){
      const code=matchId(match.id)
      if(match.code || promoted.has(code))continue
      const lines=new Set<number>()
      const lineup=match.players.map(p=>{
        const peer=visitors.get(p.playerId)
        if(peer)lines.add(peer.line)
        matching.add(p.playerId)
        return pendingSeat(p.team,match,visitors)
      })
      for(const line of lines)add(line,{code,proposalId:match.id,expiresAt:match.expiresAt,
        seats:[],lineup,mapId:match.mapId,mapTitle:match.mapTitle,rules:match.rules,
        locked:true,status:'lobby',preview:match.preview})
    }
    for(const [playerId,guest] of visitors){
      if(!guest.active || guest.client.roomCode || !guest.preparing || matching.has(playerId))continue
      const {slot,mapId,preview,draft}=guest.preparing
      const code=draftId(guest)
      if(slot>=0)choices.set(code,slot)
      add(guest.line,{code,seats:[{...publicIdentity(guest),line:guest.line}],locked:true,
        mapId,status:'lobby',lineup:draftSeats(guest),mapTitle:draft?.title,
        rules:draft?.rules,scripted:draft?.scripted,...(preview?{preview}:{})})
    }

    for (const line of this.views.keys()) if (!wanted.has(line)) this.views.delete(line)
    for (const [line,desired] of wanted) {
      const view: TavernTable[] = []
      const taken = new Set<number>()
      for (const {slot,code:previous,tableId} of this.forLine(line)) {
        const code = promoted.get(previous) ?? previous
        const projection = desired.get(code)
        if (!projection) continue
        view.push({slot,...projection,tableId})
        taken.add(slot)
        desired.delete(code)
      }
      for (const [code,projection] of desired) {
        if (taken.size >= TABLES) break // The global room browser still includes it.
        let slot = choices.get(code) ?? 0
        if (taken.has(slot)) slot = 0
        while (taken.has(slot)) slot++
        view.push({slot,...projection,tableId:'t'+(++this.nextId).toString(36)})
        taken.add(slot)
      }
      this.views.set(line,view.sort((a,b) => a.slot-b.slot))
    }
  }

  clear(): void {
    this.previous=[]
    this.views.clear()
    this.homes.clear()
  }
}
