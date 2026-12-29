import type {MapId} from '../domain/shared.ts'

// Lobby-only data. A durable account id is distinct from the connection's
// room playerId. Credentials never appear in the shared presence snapshot.
export type TavernPose = {x:number; z:number; yaw:number}
export type TavernIdentity = {id:string; name:string; avatar:string; simulated?:boolean}
export type TavernPerson = TavernIdentity & TavernPose & {roaming?:boolean}
export type TavernContact = TavernIdentity & {line:number|null; online:boolean; roomCode?:string}
export type TavernLine = {id:number; count:number; capacity:number; openLimit:number}
export type TavernTable = {
  slot:number; code:string
  seats:(TavernIdentity & {line:number; roaming?:boolean})[]
  mapId?:MapId; status?:'lobby'|'playing'
}
export type TavernParty = {leader:string; members:TavernContact[]; roomCode?:string}
export type TavernChat = {id:string; from:string; name:string; text:string; scope:'line'|'party'; time:number}

export type TavernSnapshot = {
  self:TavernIdentity
  line:number
  lines:TavernLine[]
  people:TavernPerson[]
  tables:TavernTable[]
  friends:TavernContact[]
  incoming:TavernContact[]
  outgoing:TavernContact[]
  party:TavernParty|null
  invites:TavernContact[]
}
export type TavernAction =
  | {action:'enter'; name:string; avatar:string; ticket?:string}
  | {action:'leave'}
  | {action:'profile'; name:string; avatar:string}
  | ({action:'move'} & TavernPose)
  | {action:'line'; line:number}
  | {action:'roam'; active:boolean}
  | {action:'say'; scope:'line'|'party'; text:string}
  | {action:'friend'|'accept'|'decline'|'remove'|'invite'|'join_party'|'decline_party'; id:string}
  | {action:'leave_party'}
  | {action:'prefer_table'; slot:number}
export type TavernEvent =
  | {event:'registered'; ticket:string; self:TavernIdentity}
  | {event:'state'; state:TavernSnapshot}
  | {event:'positions'; line:number; moves:(TavernPose & {id:string})[]}
  | {event:'chat'; entry:TavernChat}
  | {event:'notice'; message:string; error?:boolean; invalidTicket?:boolean}

export type TavernConnection = {
  status:'offline'|'connecting'|'online'
  state:TavernSnapshot|null
  chat:TavernChat[]
  notice:string
  error:boolean
}

export interface TavernService {
  snapshot():TavernConnection
  subscribe(cb:(data:TavernConnection)=>void):()=>void
  send(action:TavernAction):void
  reconnect():void
}
