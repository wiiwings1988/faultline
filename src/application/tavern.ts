import type {MapId, MatchRules, Pos, Rock, RosterMode, Sc2Race, TerrainRegion} from '../domain/shared.ts'

// Lobby-only data. A durable account id is distinct from the connection's
// room playerId. Credentials never appear in the shared presence snapshot.
export type TavernPose = {x:number; z:number; yaw:number}
export type TavernIdentity = {id:string; name:string; avatar:string; simulated?:boolean}
export type TavernPerson = TavernIdentity & TavernPose & {roaming?:boolean}
export type TavernContact = TavernIdentity & {line:number|null; online:boolean; roomCode?:string}
export type TavernLine = {id:number; count:number; capacity:number; openLimit:number}
/** Geometry for the table lens only. A tavern draft never uploads a map file. */
export type TavernMapPreview = {
  size:{width:number; height:number}
  layout:{starts:Pos[]; ores:Pos[]; rocks:Rock[]}
}
// Use this same allow-list at the producer and server trust boundary. No map
// name, scripts, art, paths, terrain grid or other client-supplied keys pass.
export function tavernMapPreview(region?:TerrainRegion|TavernMapPreview):TavernMapPreview|undefined {
  if (!region?.size || !region.layout) return
  const {width,height}=region.size
  if (![width,height].every(v=>Number.isInteger(v)&&v>0&&v<=65536)) return
  const {starts,ores,rocks}=region.layout
  if (!Array.isArray(starts)||!Array.isArray(ores)||!Array.isArray(rocks)) return
  const valid=(p:Pos)=>!!p && Number.isFinite(p.x) && p.x>=0 && p.x<=width &&
    Number.isFinite(p.y) && p.y>=0 && p.y<=height
  const point=({x,y}:Pos)=>({x:Math.round(x),y:Math.round(y)})
  const sample=<T>(items:readonly T[],limit:number)=>{
    const count=Math.min(items.length,limit)
    return Array.from({length:count},(_,i)=>items[Math.floor(i*items.length/count)])
  }
  const source=starts.length || !('homes' in region.layout) || !Array.isArray(region.layout.homes)
    ? starts : region.layout.homes
  const sites=sample<Pos>(source,12).filter(valid).map(point)
  if (!sites.length) return
  return {size:{width,height},layout:{
    starts:sites,
    ores:sample<Pos>(ores,48).filter(valid).map(point),
    rocks:sample<Rock>(rocks,24).filter(p=>valid(p)&&Number.isFinite(p.r)&&p.r>0)
      .map(p=>({...point(p),r:Math.min(1024,Math.round(p.r))})),
  }}
}
export type TavernDraft = {
  title:string; rules?:MatchRules; race:Sc2Race; scripted?:boolean
  seats:{team:number; role:'cpu'|'empty'|'open'; race:Sc2Race|'random'; fixedCpu?:boolean}[]
}
/** Only lobby information. Identity uses the public tavern account, never a
 * room player id, and a tentative assignment does not occupy a physical seat. */
export type TavernTableSeat = {
  team:number; side:0|1; slotIndex:number
  role:'human'|'pending'|'cpu'|'open'|'empty'
  race:Sc2Race|'random'; name:string; identity?:TavernIdentity
  ready?:boolean; connected?:boolean; isHost?:boolean; fixedCpu?:boolean; joinable?:boolean
}
export type TavernTable = {
  slot:number; code:string
  tableId?:string; proposalId?:string
  seats:(TavernIdentity & {line:number; roaming?:boolean})[]
  lineup?:TavernTableSeat[]
  rules?:MatchRules; mapTitle?:string; scripted?:boolean
  countdownEndsAt?:number; expiresAt?:number
  mapId?:MapId; status?:'lobby'|'playing'
  /** Closed projections expose no room code to observers. */
  locked?:boolean
  preview?:TavernMapPreview
}
export type TavernSeatInvite = {
  from:TavernIdentity; code:string; team:number; side:0|1; slotIndex:number; allied:boolean
  mapTitle:string; invitation:string; expiresAt:number; hasPassword?:boolean
}
export type TavernParty = {leader:string; members:TavernContact[]; roomCode?:string}
export type TavernChat = {id:string; from:string; name:string; avatar?:string; text:string; scope:'line'|'party'; time:number}
/** A private reply to the inspecting player. Rivalry is relative to that viewer. */
export type TavernCard = TavernIdentity & {
  signature:string
  level:number
  races:{race:Sc2Race; games:number}[]
  modes:{teamSize:number; games:number; wins:number; streak:number}[]
  rivalry:{games:number; wins:number; together:number}
}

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
  duel?:{code:string; peer:TavernIdentity; incoming:boolean}
  /** A single recipient-bound invitation, included only for its addressee. */
  seatInvite?:TavernSeatInvite
}
export type TavernAction =
  | {action:'enter'; name:string; avatar:string; ticket?:string}
  | {action:'leave'}
  | {action:'profile'; name:string; avatar:string}
  | {action:'card'; id:string}
  | {action:'signature'; text:string}
  | {action:'challenge'; id:string; race:Sc2Race; rosterMode:RosterMode}
  | {action:'accept_duel'; code:string; race:Sc2Race; rosterMode:RosterMode}
  | {action:'decline_duel'|'cancel_duel'; code:string}
  | ({action:'move'} & TavernPose)
  | {action:'line'; line:number}
  | {action:'roam'; active:boolean}
  | {action:'say'; scope:'line'|'party'; text:string}
  | {action:'friend'|'accept'|'decline'|'remove'|'invite'|'join_party'|'decline_party'; id:string}
  | {action:'leave_party'}
  | {action:'prefer_table'; slot:number}
  | {action:'prepare'; slot:number; mapId:MapId; preview?:TavernMapPreview; draft?:TavernDraft}
  | {action:'end_prepare'}
  | {action:'invite_seat'; id:string; team:number}
  | {action:'decline_seat'; invitation:string}
export type TavernEvent =
  | {event:'registered'; ticket:string; self:TavernIdentity}
  | {event:'state'; state:TavernSnapshot}
  | {event:'card'; card:TavernCard}
  | {event:'positions'; line:number; moves:(TavernPose & {id:string})[]}
  | {event:'chat'; entry:TavernChat}
  | {event:'notice'; message:string; error?:boolean; invalidTicket?:boolean}

export type TavernConnection = {
  status:'offline'|'connecting'|'online'
  state:TavernSnapshot|null
  card?:TavernCard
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
