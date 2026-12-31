import {randomBytes} from 'node:crypto'
import type {
  TavernAction, TavernContact, TavernDraft, TavernEvent, TavernIdentity, TavernLine, TavernPose, TavernSeatInvite, TavernSnapshot,
} from '../src/application/tavern.ts'
import {tavernMapPreview} from '../src/application/tavern.ts'
import type {RoomSeatView} from '../src/application/contracts.ts'
import type {MatchSeatSpec, RosterMode, Sc2Race} from '../src/domain/shared.ts'
import {isMatchRules,ROOM_RACES,type ServerMessage} from '../src/platform/net-protocol.ts'
import type {GameRoom} from './room.ts'
import type {WsConnection} from './ws.ts'
import {TavernAccounts, type FriendAction, type Friendship} from './tavern-accounts.ts'
import {TavernParties} from './tavern-parties.ts'
import {TavernTables, TABLES,publicIdentity,type TavernMatchView} from './tavern-tables.ts'
import {TavernRegulars,regularProfiles} from '../src/application/tavern-regulars.ts'

const SOFT_LIMIT = 16
const HARD_LIMIT = 24
const CHAT_LIMIT = 4
const CHAT_WINDOW_MS = 5000
const DUEL_MS = 60_000
const SEAT_INVITE_MS = 60_000
const MOVE_MS = 100
const avatars = new Set([
  'hrif', 'opeo', 'ugho', 'esen', 'marine', 'zergling', 'reaver',
  'high_templar', 'zealot', 'Obla', 'hfoo', 'ogru', 'earc', 'edry',
])

type Session = {
  readonly playerId: string
  name: string
  tavernName?: string
  roomCode: string|null
  ws: WsConnection|null
}

type Guest = {
  client: Session
  profile: TavernIdentity
  links: Friendship[]
  line: number
  active: boolean
  pose: TavernPose
  preferred?: number
  preparing?: Extract<TavernAction,{action:'prepare'}>
  walkingFrom?: string
  chatted: number[]
  actions: number[]
  lastState?: string
}

type DuelAction = Extract<TavernAction,{action:'challenge'|'accept_duel'|'decline_duel'|'cancel_duel'}>
export type DuelSeat = {playerId:string; race:Sc2Race; rosterMode:RosterMode}
type Duel = {code:string; from:Guest; to:Guest; host:DuelSeat; expiresAt:number}
type SeatOffer = {host:Guest; ticket:TavernSeatInvite; credential:string}
type DuelRooms = {
  available:(playerId:string)=>boolean
  valid:(race:unknown,rosterMode:unknown)=>boolean
  open:(host:DuelSeat, guest:DuelSeat)=>GameRoom|undefined
}

function clean(raw: string, limit: number): string {
  if (typeof raw !== 'string') return ''
  const plain = raw.slice(0, limit*3).replace(/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]+/gu,' ').trim()
  return Array.from(plain).slice(0,limit).join('').trim()
}

// A draft may describe computers and open slots, never other people. All
// names, team sides, admission rights and confirmations come from the server.
function cleanDraft(draft?:TavernDraft):TavernDraft|undefined {
  if(!draft || !ROOM_RACES.includes(draft.race) || !Array.isArray(draft.seats))return
  const seats:TavernDraft['seats']=[]
  for(const seat of draft.seats.slice(0,7)){
    if(!seat || !Number.isInteger(seat.team) || seat.team<1 || seat.team>8 || seat.team===2 ||
       seats.some(s=>s.team===seat.team) || !['cpu','open','empty'].includes(seat.role) ||
       (seat.race!=='random' && !ROOM_RACES.includes(seat.race)))continue
    seats.push({team:seat.team,role:seat.role,race:seat.race,
      ...(seat.role==='cpu' && seat.fixedCpu===true?{fixedCpu:true}:{})})
  }
  return {title:clean(draft.title,64),rules:isMatchRules(draft.rules)?draft.rules:undefined,
    race:draft.race,seats,...(draft.scripted===true?{scripted:true}:{})}
}

function within(times:number[], max:number, windowMs:number): boolean {
  const now = Date.now()
  while (times.length && times[0] <= now-windowMs) times.shift()
  if (times.length >= max) return false
  times.push(now)
  return true
}

function packet(event:TavernEvent): string {
  return JSON.stringify({type:'tavern', ...event} satisfies ServerMessage)
}

function notice(client:Session, message:string, invalidTicket = false): void {
  client.ws?.sendText(packet({event:'notice',error:true,message,...(invalidTicket ? {invalidTicket:true} : {})}))
}

// Welcome the first player at the compass. Spread later arrivals across
// the central aisle, stairs, bar and side tables. Each client resolves
// the final step against its own furniture, then reports the settled pose.
const arrivals = [
  [0,8.89],[-2.42,5.63],[2.32,5.54],[-4.4,-3.75],[4.45,-4.73],
  [-9.64,1.47],[10.87,2.15],[.03,-5.13],[-10.01,6.24],[9.48,6.96],
  [-6.9,-5.62],[8.74,-5.18],[-.04,6.33],[11.34,-3.13],[-11.98,3.64],
  [-5.05,2.57],[5.51,4.86],[-1.39,-8.8],[1.96,-6.6],[-2.25,10.25],
  [2.32,10.38],[-10.53,9.18],[10.54,9.65],[-12.38,-4.27],
  [-8.96,3.67],[11.6,5.25],[-1.34,7.54],[1.34,7.54],
]
function spawn(members:Set<Guest>): TavernPose {
  let best = {x:0,z:8.89,yaw:Math.PI}, bestDistance = -1
  for (const [x,z] of arrivals) {
    let distance = Infinity
    for (const {pose} of members) distance = Math.min(distance,Math.hypot(pose.x-x,pose.z-z))
    if (distance > bestDistance) {
      best = {x,z,yaw:Math.atan2(-x,1.5-z)}
      bestDistance = distance
    }
    if (distance >= 1.7) break
  }
  return best
}

// The WS room owns admission, seats and match state. The tavern owns
// authenticated presence, invitations and the social view of public rooms.
export class Tavern {
  private readonly rooms: ReadonlyMap<string,GameRoom>
  private readonly visitors = new Map<string,Guest>() // room playerId -> guest
  private readonly online = new Map<string,Guest>() // account id -> guest
  private readonly floors = new Map<number,Set<Guest>>() // physically present
  private readonly regulars = new Map<number,TavernRegulars>()
  private readonly parties = new TavernParties()
  private readonly duelRooms: DuelRooms
  private readonly duels = new Map<Guest,Duel>()
  private readonly offers = new Map<Guest,SeatOffer>()
  private readonly tables = new TavernTables()
  private proposals:readonly TavernMatchView[]=[]
  private readonly pendingMoves = new Map<Guest,TavernPose>()
  private moveTimer?: ReturnType<typeof setTimeout>
  private lastFlush = -Infinity
  private accounts?: TavernAccounts
  private sentChat = 0
  private limitedChat = 0

  constructor(rooms: ReadonlyMap<string,GameRoom>, duelRooms:DuelRooms) {
    this.rooms = rooms
    this.duelRooms = duelRooms
  }

  present(playerId:string): boolean {
    return !!this.visitors.get(playerId)?.active
  }

  matchIdentity(playerId:string):TavernIdentity|undefined {
    const guest=this.visitors.get(playerId)
    return guest && publicIdentity(guest)
  }

  matchParty(playerId:string):string[] {
    const me=this.visitors.get(playerId)
    const party=me && this.parties.members(me.profile.id)
    if(!party?.length)return [playerId]
    const ids:string[]=[]
    for(const member of party){
      const client=this.online.get(member.id)?.client
      // During reconnect grace the whole group waits, never just a subset.
      if(!client?.ws?.isOpen)return []
      ids.push(client.playerId)
    }
    return ids
  }

  trackMatch(seats:readonly MatchSeatSpec[], combatants:readonly RoomSeatView[]) {
    // Leaving the floor for preparation hides a guest, but keeps the binding.
    return this.accounts?.stats.track(seats,team => {
      const playerId = combatants.find(s => s.team === team)?.playerId
      return playerId ? this.visitors.get(playerId)?.profile.id : undefined
    })
  }

  // A party can span multiple rooms. Prefer a free spot on the leader's
  // side (or another member's side) only when that player is already here.
  teammateSide(playerId:string,room:GameRoom) {
    const me=this.visitors.get(playerId)
    if(!me)return
    for(const contact of this.parties.members(me.profile.id)){
      const client=this.online.get(contact.id)?.client
      if(client?.roomCode!==room.code)continue
      const seat=room.seatOfPlayer(client.playerId)
      if(seat?.connected)return seat.side
    }
  }

  private lines(): TavernLine[] {
    const ids = new Set([...this.floors.keys(), ...this.tables.lines()])
    return [...ids].sort((a,b) => a-b).map(id => ({
      id, count:this.floors.get(id)?.size ?? 0, capacity:HARD_LIMIT, openLimit:SOFT_LIMIT,
    }))
  }

  healthSnapshot() {
    const lines = this.lines()
    return {
      online:this.online.size, present:lines.reduce((n,l) => n+l.count,0),
      lines, softLimit:SOFT_LIMIT, hardLimit:HARD_LIMIT,
      tables:lines.reduce((n,l) => n+this.tables.forLine(l.id).length,0),
      chat:{sent:this.sentChat, limited:this.limitedChat, limit:CHAT_LIMIT, windowMs:CHAT_WINDOW_MS},
    }
  }

  private chooseLine(): number {
    const lines = this.lines()
    let best: TavernLine | undefined
    for (const line of lines) {
      if (line.count < SOFT_LIMIT && (!best || line.count > best.count)) best = line
    }
    if (best) return best.id
    let id = 1
    for (const line of lines) {
      if (line.id !== id) break
      id++
    }
    return id
  }

  private hide(guest: Guest): void {
    this.pendingMoves.delete(guest)
    const members = this.floors.get(guest.line)
    members?.delete(guest)
    if (!members?.size) this.floors.delete(guest.line)
    guest.active = false
    guest.lastState = undefined
  }

  private show(guest: Guest, line:number): void {
    if (guest.active && guest.line === line) return
    if (guest.active) this.hide(guest)
    const members = this.floors.get(line) ?? new Set<Guest>()
    if (line !== guest.line) {
      guest.pose = spawn(members)
      guest.preferred = undefined
    } else if ([...members].some(g => Math.hypot(g.pose.x-guest.pose.x,g.pose.z-guest.pose.z)<1)) {
      guest.pose = spawn(members)
    }
    guest.active = true
    guest.walkingFrom = undefined
    guest.line = line
    members.add(guest)
    this.floors.set(line,members)
  }

  private changeLine(me: Guest, id:number): void {
    if (me.line === id) return
    const target = this.lines().find(l => l.id === id)
    if (!target) return notice(me.client,'这条分线已关闭')
    if (target.count >= HARD_LIMIT) return notice(me.client,'这条分线已满')
    if (target.count >= SOFT_LIMIT) {
      const there = (p:TavernIdentity) => this.online.get(p.id)?.line === id
      const gathering = me.links.some(p => p.kind === 'friends' && there(p)) ||
        this.parties.members(me.profile.id).some(there)
      if (!gathering) return notice(me.client,'本线余位留给前来汇合的好友和队友')
    }
    this.show(me,id)
    this.roomsChanged()
  }

  private enter(client:Session, request:Extract<TavernAction,{action:'enter'}>): void {
    let guest = this.visitors.get(client.playerId)
    const store = this.accounts ??= new TavernAccounts()
    let ticket = request.ticket
    const saved = ticket !== undefined ? store.authenticate(ticket) : undefined
    if (ticket !== undefined && !saved) return notice(client,'访客凭据失效，请核对联机服务器',true)
    if (guest && saved && saved.id !== guest.profile.id) return notice(client,'当前连接已绑定另一位客人，请重新连接')
    if (!guest) {
      let profile: TavernIdentity
      if (saved) {
        if (this.online.has(saved.id)) return notice(client,'该角色已在另一窗口在线，请先关闭原窗口')
        profile = saved
      } else {
        const name = clean(request.name,18)
        if (!name || !avatars.has(request.avatar)) return notice(client,'请输入昵称并选择有效的酒馆形象')
        const registered = store.register(name,request.avatar)
        profile = registered.profile
        ticket = registered.ticket
      }
      guest = {
        client, profile, links:store.links(profile.id),
        active:false, line:0, pose:{x:0,z:0,yaw:0}, chatted:[], actions:[],
      }
      this.parties.connected(profile)
      this.visitors.set(client.playerId,guest)
      this.online.set(profile.id,guest)
    }
    // Re-entering after preparation should keep the previous line and location.
    // If more friends have gathered there meanwhile, never exceed the hard cap.
    const former = guest.line
    const count = this.floors.get(former)?.size ?? 0
    this.show(guest, former && (guest.active || count < HARD_LIMIT) ? former : this.chooseLine())
    client.name = client.tavernName = guest.profile.name
    guest.lastState = undefined
    if (ticket) client.ws?.sendText(packet({event:'registered',ticket,self:guest.profile}))
    this.roomsChanged()
  }

  private publicRoom(guest?:Guest): string | undefined {
    const code = guest?.client.roomCode
    if (!code) return
    const room = this.rooms.get(code)
    if (room && !room.isPrivate) return room.code
  }

  private snapshot(me:Guest, lines:TavernLine[]): TavernSnapshot {
    const contact = (p:TavernIdentity, shareRoom=true):TavernContact => {
      if(p.simulated){
        const here = this.regulars.get(me.line)?.people.some(g=>g.id===p.id) ?? false
        return {id:p.id,name:p.name,avatar:p.avatar,simulated:true,line:here?me.line:null,online:here}
      }
      const online = this.online.get(p.id)
      const {id,name,avatar} = online?.profile ?? p
      const line = online && lines.some(l => l.id === online.line) ? online.line : null
      const roomCode = shareRoom && this.publicRoom(online)
      return {id,name,avatar,line,online:!!online,...(roomCode ? {roomCode} : {})}
    }
    const id = me.profile.id
    const members = this.parties.members(id).map(p => contact(p))
    const host = members.find(p => p.roomCode && this.rooms.get(p.roomCode)?.hostPlayerId === this.online.get(p.id)?.client.playerId)
    const roomCode = host?.roomCode ?? members.find(p => p.roomCode)?.roomCode
    const state: TavernSnapshot = {
      self:me.profile, line:me.line, lines,
      people:Array.from(this.floors.get(me.line) ?? [], g => ({
        ...g.profile,...g.pose,
        ...(g.walkingFrom && g.walkingFrom===g.client.roomCode ? {roaming:true} : {}),
      })),
      // A room reservation can outlive a visit to the table. Mirror the
      // same seated/roaming distinction across lines, without floor poses.
      tables:this.tables.forLine(me.line).map(table=>{
        const seats=table.seats.map(seat=>{
          const guest=this.online.get(seat.id)
          return guest?.active && guest.walkingFrom===table.code ? {...seat,roaming:true} : seat
        })
        const code=table.locked && me.client.roomCode!==table.code ? '' : table.code
        return {...table,seats,code}
      }),
      friends:[], incoming:[], outgoing:[], invites:[],
      party:members.length ? {leader:members[0].id,members,...(roomCode ? {roomCode} : {})} : null,
    }
    state.people.push(...(this.regulars.get(me.line)?.people ?? []))
    const offer=this.offers.get(me)
    if(offer)state.seatInvite=offer.ticket
    const duel = this.duels.get(me)
    if (duel) {
      const incoming = duel.to === me
      state.duel = {code:duel.code, peer:(incoming ? duel.from : duel.to).profile, incoming}
    }
    for (const link of me.links) state[link.kind].push(contact(link,link.kind === 'friends'))
    for (const from of this.parties.invites(id)) {
      const inviter = this.online.get(from)
      if (inviter) state.invites.push(contact(inviter.profile,false))
    }
    return state
  }

  private syncRegulars(now:number):void {
    const taken=new Set<string>()
    for(const [line,group] of this.regulars){
      if(!this.floors.has(line))this.regulars.delete(line)
      else for(const p of group.people)taken.add(p.id)
    }
    for(const [line,floor] of this.floors){
      const group=this.regulars.get(line)??new TavernRegulars(Math.random)
      this.regulars.set(line,group)
      // One body per human. Count a cross-line table projection only once.
      const humans=new Set(Array.from(floor,g=>g.profile.id))
      for(const table of this.tables.forLine(line))for(const p of table.seats)humans.add(p.id)
      group.reconcile(now,humans.size,Array.from(floor,g=>g.pose),taken)
    }
    this.scheduleMoves()
  }

  private notify(): void {
    this.pruneDuels(Date.now())
    this.pruneOffers(Date.now())
    this.syncRegulars(performance.now())
    const lines = this.lines()
    for (const me of this.online.values()) {
      if (!me.active) continue
      const payload = packet({event:'state',state:this.snapshot(me,lines)})
      if (me.lastState === payload) continue
      me.lastState = payload
      me.client.ws?.sendText(payload)
    }
  }

  roomsChanged(created?:GameRoom,proposals?:readonly TavernMatchView[]): void {
    if(proposals)this.proposals=proposals
    if (!this.visitors.size && !this.tables.lines().next().value) {
      this.regulars.clear()
      return
    }
    const host = created && this.visitors.get(created.hostPlayerId)
    const preference = created && host?.preferred !== undefined ? {code:created.code,slot:host.preferred} : undefined
    if (host) host.preferred = undefined
    // A room owns its projection after admission. Leaving it must not
    // resurrect a local draft abandoned on the way into someone else's room.
    for (const guest of this.visitors.values()) if (guest.client.roomCode) guest.preparing=undefined
    this.tables.reconcile(this.rooms,this.visitors,preference,this.proposals)
    this.notify()
  }

  private queueMove(me:Guest, pose:TavernPose): void {
    const {x,z,yaw} = pose
    if (![x,z,yaw].every(Number.isFinite)) return
    this.pendingMoves.set(me,{
      x:Math.min(18.43, Math.max(-18.43,x)),
      z:Math.min(11.05, Math.max(-12.15,z)),
      yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),
    })
    this.scheduleMoves()
  }

  private scheduleMoves():void {
    if (this.moveTimer || (!this.pendingMoves.size && ![...this.regulars.values()].some(r=>r.active))) return
    // The first move after idle can go out immediately. Subsequent arrivals
    // fill the remainder of this interval rather than starting a fresh 100 ms.
    const wait = Math.max(0, Math.ceil(this.lastFlush + MOVE_MS - performance.now()))
    this.moveTimer = setTimeout(() => this.flushMoves(),wait)
    this.moveTimer.unref?.()
  }

  private flushMoves(): void {
    this.moveTimer = undefined
    this.lastFlush = performance.now()
    const byLine = new Map<number,(TavernPose & {id:string})[]>()
    for (const [guest,pose] of this.pendingMoves) {
      if (!guest.active) continue
      const last = guest.pose
      if (last.x === pose.x && last.z === pose.z && last.yaw === pose.yaw) continue
      guest.pose = pose
      const moves = byLine.get(guest.line) ?? []
      moves.push({id:guest.profile.id,...pose})
      byLine.set(guest.line,moves)
    }
    this.pendingMoves.clear()
    if([...this.regulars.values()].some(r=>r.refillDue(this.lastFlush)))this.notify()
    for(const [line,group] of this.regulars){
      const floor=this.floors.get(line)
      if(!floor || !group.active)continue
      const moved=group.step(this.lastFlush,Array.from(floor,g=>g.pose))
      if(!moved.length)continue
      const moves=byLine.get(line)??[]
      for(const {id,x,z,yaw} of moved)moves.push({id,x,z,yaw})
      byLine.set(line,moves)
    }
    this.scheduleMoves()
    for (const [line,moves] of byLine) {
      const payload = packet({event:'positions',line,moves})
      for (const recipient of this.floors.get(line) ?? []) {
        const ws = recipient.client.ws
        if (ws && ws.bufferedAmount < 1024*1024) ws.sendText(payload)
      }
    }
  }

  private say(me: Guest, msg: Extract<TavernAction,{action:'say'}>): void {
    const {scope} = msg
    const text = clean(msg.text,120)
    if (!text || (scope !== 'line' && scope !== 'party')) return notice(me.client,'请输入聊天内容')
    const members = this.parties.members(me.profile.id)
    if (scope === 'party' && !members.length) return notice(me.client,'请先加入队伍')
    if (!within(me.chatted,CHAT_LIMIT,CHAT_WINDOW_MS)) {
      this.limitedChat++
      return notice(me.client,'发言太快，请稍后再试')
    }
    const time = Date.now()
    const id = time.toString(36)+'-'+(++this.sentChat).toString(36)
    const payload = packet({event:'chat',entry:{id,scope,text,time,from:me.profile.id,name:me.profile.name,avatar:me.profile.avatar}})
    if (scope === 'party') {
      for (const member of members) this.online.get(member.id)?.client.ws?.sendText(payload)
    } else {
      for (const peer of this.floors.get(me.line) ?? []) peer.client.ws?.sendText(payload)
    }
  }

  private card(me:Guest, id:string): void {
    // A previous chat sender or friend may be offline. Reply to the viewer
    // alone because rivalry is relative to that viewer.
    const card = typeof id === 'string' && /^[a-f0-9]{24}$/.test(id) &&
      this.accounts!.stats.card(me.profile.id,id)
    if (!card) return notice(me.client,'未找到这位客人的名片')
    me.client.ws?.sendText(packet({event:'card',card}))
  }

  private canDuel(from:Guest, to:Guest): boolean {
    return from !== to && from.active && to.active &&
      !from.preparing && !to.preparing && !this.offers.has(from) && !this.offers.has(to) &&
      (from.line === to.line || from.links.some(l => l.kind === 'friends' && l.id === to.profile.id) ||
        this.parties.members(from.profile.id).some(p => p.id === to.profile.id)) &&
      this.duelRooms.available(from.client.playerId) && this.duelRooms.available(to.client.playerId)
  }

  private prepare(me:Guest,msg:Extract<TavernAction,{action:'prepare'}>) {
    if(!Number.isInteger(msg.slot) || msg.slot < -1 || msg.slot >= TABLES ||
      !['ashes','storm','coastal','training','lab','local'].includes(msg.mapId))
      return notice(me.client,'请选择有效的桌位和地图')
    me.walkingFrom=undefined
    if(me.client.roomCode){
      // Never let a guest supply the map shown for an admitted room.
      this.notify()
      return
    }
    const preview=msg.mapId==='local' ? tavernMapPreview(msg.preview) : undefined
    const newTable=me.preparing?.slot!==msg.slot
    if(newTable && me.preparing)this.tables.moveDraft(me,msg.slot)
    me.preparing={action:'prepare',slot:msg.slot,mapId:msg.mapId,preview,draft:cleanDraft(msg.draft)}
    this.roomsChanged()
    if(!newTable)return
    const table=this.tables.forLine(me.line).find(t=>t.seats.some(s=>s.id===me.profile.id))
    if(!table)me.client.ws?.sendText(packet({event:'notice',message:'本线桌位已满，仍可继续备战。'}))
    else if(msg.slot!==-1 && table.slot!==msg.slot)
      me.client.ws?.sendText(packet({event:'notice',message:'原桌已有人，已移至 '+(table.slot+1)+' 号桌。'}))
  }

  private canInvite(host:Guest,peer:Guest) {
    return host!==peer && host.active && peer.active && !this.duels.has(peer) &&
      (host.links.some(l=>l.kind==='friends' && l.id===peer.profile.id) ||
        this.parties.members(host.profile.id).some(p=>p.id===peer.profile.id)) &&
      this.duelRooms.available(peer.client.playerId)
  }

  private inviteSeat(host:Guest,id:string,team:number) {
    const code=host.client.roomCode
    const room=code && this.rooms.get(code)
    if(!room || !room.mapBased || room.hostPlayerId!==host.client.playerId)
      return notice(host.client,'只有备战房主可以邀请入座')
    const peer=this.online.get(id)
    if(!peer || !this.canInvite(host,peer))return notice(host.client,'请选择在线且空闲的好友或队友')
    const seat=room.activeSeats().find(s=>s.team===team)
    const credential=seat && room.inviteFor(team)
    if(!seat || !credential)return notice(host.client,'这席暂时无法邀请，请重新选座')
    const now=Date.now()
    if(this.pruneOffers(now))this.notify()
    if(this.offers.has(peer))return notice(host.client,'对方已有待处理的入座邀请')
    for(const offer of this.offers.values()){
      if(offer.host===host && offer.ticket.team===team)return notice(host.client,'这席已发出邀请，正在等待回应')
    }
    const ticket:TavernSeatInvite={
      from:host.profile,code:room.code,team,side:seat.side,slotIndex:seat.slotIndex,
      allied:seat.side===room.seatOfPlayer(host.client.playerId)?.side,
      hasPassword:room.summary().hasPassword,mapTitle:room.map.title,invitation:randomBytes(18).toString('hex'),expiresAt:now+SEAT_INVITE_MS,
    }
    this.offers.set(peer,{host,ticket,credential})
    this.notify()
    host.client.ws?.sendText(packet({event:'notice',message:'已邀请 '+peer.profile.name+' 入座，60 秒内有效。'}))
  }

  private pruneOffers(now:number):boolean {
    let changed=false
    for(const [peer,{host,ticket,credential}] of this.offers){
      const room=this.rooms.get(ticket.code)
      if(now<ticket.expiresAt && host.client.roomCode===ticket.code && room?.hostPlayerId===host.client.playerId &&
        ticket.allied===(ticket.side===room.seatOfPlayer(host.client.playerId)?.side) &&
        this.canInvite(host,peer) && room.inviteFor(ticket.team)===credential)continue
      this.offers.delete(peer)
      if(host.active)host.client.ws?.sendText(packet({event:'notice',message:peer.profile.name+
        (now>=ticket.expiresAt?' 的入座邀请已超时':' 的入座邀请已失效')}))
      changed=true
    }
    return changed
  }

  // An in-app offer is bound to one visitor. Never send the shareable
  // invitation-link credential to a recipient who might decline or forward it.
  resolveInvite(playerId:string,code:string,invitation:string):string|undefined {
    const peer=this.visitors.get(playerId)
    if(!peer)return
    if(this.pruneOffers(Date.now()))this.notify()
    const offer=this.offers.get(peer)
    if(!offer || offer.ticket.code!==code || offer.ticket.invitation!==invitation)return
    return offer.credential
  }

  // Keep the invitation live if the player needs to retry a room password.
  completeInvite(playerId:string,invitation:string) {
    const peer=this.visitors.get(playerId)
    if(peer && this.offers.get(peer)?.ticket.invitation===invitation)this.offers.delete(peer)
  }

  private declineSeat(peer:Guest,invitation:string) {
    const offer=this.offers.get(peer)
    if(!offer || offer.ticket.invitation!==invitation)return
    this.offers.delete(peer)
    this.notify()
    offer.host.client.ws?.sendText(packet({event:'notice',message:peer.profile.name+' 婉拒了入座邀请。'}))
  }

  private clearDuel(duel:Duel): void {
    this.duels.delete(duel.from)
    this.duels.delete(duel.to)
  }

  private pruneDuels(now:number): boolean {
    let changed = false
    for (const [sender,duel] of this.duels) {
      if (sender !== duel.from) continue
      if (duel.expiresAt > now && this.canDuel(duel.from,duel.to)) continue
      this.clearDuel(duel)
      const message = duel.expiresAt <= now ? '对战邀请已超时' : '对战邀请已失效'
      for (const g of [duel.from,duel.to]) {
        if (g.active) g.client.ws?.sendText(packet({event:'notice',message}))
      }
      changed = true
    }
    return changed
  }

  private duel(me:Guest, msg:DuelAction): void {
    // A reply may arrive after the deadline but before the next periodic sweep.
    if (this.pruneDuels(Date.now())) this.notify()
    if ((msg.action === 'challenge' || msg.action === 'accept_duel') &&
        !this.duelRooms.valid(msg.race,msg.rosterMode)) return notice(me.client,'请选择有效的种族与编制')
    if (msg.action === 'challenge') {
      const peer = this.online.get(msg.id)
      if (!peer || !this.canDuel(me,peer)) return notice(me.client,'仅可邀请酒馆中空闲的同线玩家、好友或队友')
      if (this.duels.has(me) || this.duels.has(peer)) return notice(me.client,'已有待处理的对战邀请')
      const duel:Duel = {
        code:randomBytes(12).toString('hex'), from:me, to:peer, expiresAt:Date.now()+DUEL_MS,
        host:{playerId:me.client.playerId,race:msg.race,rosterMode:msg.rosterMode},
      }
      this.duels.set(me,duel)
      this.duels.set(peer,duel)
      this.notify()
      return
    }
    const duel = this.duels.get(me)
    if (!duel || duel.code !== msg.code ||
        (msg.action === 'cancel_duel' ? duel.from : duel.to) !== me) {
      return notice(me.client,'对战邀请已失效或不可操作')
    }
    this.clearDuel(duel)
    if (msg.action !== 'accept_duel') {
      const peer = me === duel.to ? duel.from : duel.to
      this.notify()
      peer.client.ws?.sendText(packet({event:'notice',message:me === duel.to ? '对方已婉拒对战' : '对方已撤回对战邀请'}))
      return
    }
    const room = this.duelRooms.open(duel.host,{playerId:me.client.playerId,race:msg.race,rosterMode:msg.rosterMode})
    this.roomsChanged(room)
    for (const g of [duel.from,duel.to]) {
      if (!room) notice(g.client,'对战房间创建失败，请重新邀请')
      else g.client.ws?.sendText(packet({event:'notice',message:'已创建私密 1V1 房间，点击「回原房间」进入整备'}))
    }
  }

  private social(me: Guest, request: Extract<TavernAction,{action:FriendAction|'invite'|'join_party'|'decline_party'}>): void {
    const {id,action} = request
    const self = me.profile.id
    const regular=regularProfiles.get(id)
    if(regular){
      if(action!=='friend' && action!=='remove')return notice(me.client,'模拟酒客仅支持好友操作')
      if(action==='friend' && !this.regulars.get(me.line)?.people.some(p=>p.id===id))
        return notice(me.client,'这位模拟酒客已离开本线')
      const store=this.accounts!
      if(!store.changeRegular(self,id,action==='friend'))return notice(me.client,'好友关系未变，请核对好友列表')
      me.links=store.links(self)
      this.notify()
      return
    }
    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id) || id === self) {
      return notice(me.client,'请选择另一位客人')
    }
    const peer = this.online.get(id)
    if (action === 'invite' || action === 'join_party' || action === 'decline_party') {
      if (!peer) return notice(me.client,'对方已离线')
      const error = action === 'invite' ? this.parties.invite(self,id) :
        this.parties.respond(me.profile,peer.profile,action === 'join_party')
      if (error) notice(me.client,error)
      else if (action === 'invite') me.client.ws?.sendText(packet({event:'notice',message:'已发送组队邀请'}))
    } else {
      const store = this.accounts!
      if (!store.change(action,self,id)) return notice(me.client,'好友关系未变，请核对好友列表与申请')
      me.links = store.links(self)
      if (peer) peer.links = store.links(id)
    }
    this.notify()
  }

  private profile(me:Guest, raw:string, avatar:string): void {
    const name = clean(raw,18)
    if (!name || !avatars.has(avatar)) return notice(me.client,'请输入昵称并选择有效的酒馆形象')
    const profile = me.profile
    if (profile.name === name && profile.avatar === avatar) return
    this.accounts!.update({id:profile.id,name,avatar})
    me.client.name = me.client.tavernName = profile.name = name
    profile.avatar = avatar
    // Keep offline fallbacks current for contacts already connected.
    for (const guest of this.online.values()) {
      const link = guest.links.find(l => l.id === profile.id)
      if (link) Object.assign(link,profile)
    }
    this.roomsChanged()
  }

  // Preserve the existing set_name command for the room UI.
  rename(client:Session, name:string): boolean {
    const guest = this.visitors.get(client.playerId)
    if (!guest) return false
    this.handle(client,{action:'profile',name,avatar:guest.profile.avatar})
    return true
  }

  handle(client:Session, msg:TavernAction): void {
    try {
      if (msg.action === 'enter') return this.enter(client,msg)
      const me = this.visitors.get(client.playerId)
      if (!me) return notice(client,'请先进入酒馆')
      if (msg.action === 'leave') {
        if (me.active) {
          me.preparing=undefined
          this.hide(me)
          this.roomsChanged()
        }
        return
      }
      if (!me.active && msg.action !== 'profile' && msg.action !== 'card' && msg.action !== 'signature') return
      if (msg.action === 'move') return this.queueMove(me,msg)
      if (msg.action === 'say') return this.say(me,msg)
      if (msg.action === 'end_prepare') {
        if(me.preparing){
          me.preparing=undefined
          this.roomsChanged()
        }
        return
      }
      if (!within(me.actions,24,5000)) return notice(client,'操作过快，请稍后再试')
      switch (msg.action) {
        case 'prepare': return this.prepare(me,msg)
        case 'invite_seat': return this.inviteSeat(me,msg.id,msg.team)
        case 'decline_seat': return this.declineSeat(me,msg.invitation)
        case 'profile': return this.profile(me,msg.name,msg.avatar)
        case 'card': return this.card(me,msg.id)
        case 'challenge': case 'accept_duel': case 'decline_duel': case 'cancel_duel':
          return this.duel(me,msg)
        case 'signature':
          if (typeof msg.text !== 'string') return notice(client,'无效的个人签名')
          this.accounts!.stats.setSignature(me.profile.id,clean(msg.text,32))
          return this.card(me,me.profile.id)
        case 'line': return this.changeLine(me,msg.line)
        case 'roam':
          if(client.roomCode && typeof msg.active==='boolean'){
            me.walkingFrom=msg.active ? client.roomCode : undefined
            this.notify()
          }
          return
        case 'prefer_table':
          if (!Number.isInteger(msg.slot) || msg.slot < 0 || msg.slot >= TABLES) {
            return notice(client,'无效的桌位')
          }
          me.preferred = msg.slot
          return
        case 'leave_party':
          this.parties.leave(me.profile.id)
          this.notify()
          return
        case 'friend': case 'accept': case 'decline': case 'remove':
        case 'invite': case 'join_party': case 'decline_party':
          return this.social(me,msg)
        default:
          return notice(client,'未知的酒馆操作')
      }
    } catch (err) {
      // Avoid recording request bodies, credential material or SQL parameters.
      console.error('[Tavern] Request failed', err instanceof Error ? err.name : 'unknown')
      notice(client,'酒馆服务暂不可用，请稍后重新连接')
    }
  }

  disconnect(playerId:string): void {
    const me = this.visitors.get(playerId)
    if (!me) return
    this.hide(me)
    this.visitors.delete(playerId)
    this.online.delete(me.profile.id)
    this.parties.disconnected(me.profile.id)
    this.roomsChanged()
  }

  sweep(now:number): void {
    const partiesChanged = this.parties.sweep(now)
    if (this.pruneOffers(now) || this.pruneDuels(now) || partiesChanged) this.notify()
  }

  dispose(): void {
    if (this.moveTimer) clearTimeout(this.moveTimer)
    this.moveTimer = undefined
    this.pendingMoves.clear()
    this.parties.clear()
    this.duels.clear()
    this.offers.clear()
    this.proposals=[]
    this.tables.clear()
    this.regulars.clear()
    this.floors.clear()
    this.online.clear()
    this.visitors.clear()
    this.accounts?.close()
    this.accounts = undefined
  }
}
