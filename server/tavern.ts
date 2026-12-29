import type {
  TavernAction, TavernContact, TavernEvent, TavernIdentity, TavernLine, TavernPose, TavernSnapshot,
} from '../src/application/tavern.ts'
import type {ServerMessage} from '../src/platform/net-protocol.ts'
import type {GameRoom} from './room.ts'
import type {WsConnection} from './ws.ts'
import {TavernAccounts, type Friendship} from './tavern-accounts.ts'
import {TavernParties} from './tavern-parties.ts'
import {TavernTables, TABLES} from './tavern-tables.ts'
import {TavernRegulars,regularProfiles} from '../src/application/tavern-regulars.ts'

const SOFT_LIMIT = 16
const HARD_LIMIT = 24
const CHAT_LIMIT = 4
const CHAT_WINDOW_MS = 5000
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
  walkingFrom?: string
  chatted: number[]
  actions: number[]
  lastState?: string
}

function clean(raw: string, limit: number): string {
  if (typeof raw !== 'string') return ''
  const plain = raw.slice(0, limit*3).replace(/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]+/gu,' ').trim()
  return Array.from(plain).slice(0,limit).join('').trim()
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

// The WS room owns admission, seats and match state. This service owns only
// the authenticated lobby presence and the social view of those public rooms.
export class Tavern {
  private readonly rooms: ReadonlyMap<string,GameRoom>
  private readonly visitors = new Map<string,Guest>() // room playerId -> guest
  private readonly online = new Map<string,Guest>() // account id -> guest
  private readonly floors = new Map<number,Set<Guest>>() // physically present
  private readonly regulars = new Map<number,TavernRegulars>()
  private readonly parties = new TavernParties()
  private readonly tables = new TavernTables()
  private readonly pendingMoves = new Map<Guest,TavernPose>()
  private moveTimer?: ReturnType<typeof setTimeout>
  private lastFlush = -Infinity
  private accounts?: TavernAccounts
  private sentChat = 0
  private limitedChat = 0

  constructor(rooms: ReadonlyMap<string,GameRoom>) {
    this.rooms = rooms
  }

  present(playerId:string): boolean {
    return !!this.visitors.get(playerId)?.active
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
        const room=this.rooms.get(table.code)
        const seats=table.seats.map(seat=>{
          const guest=this.online.get(seat.id)
          return guest?.active && guest.walkingFrom===table.code ? {...seat,roaming:true} : seat
        })
        return {...table,seats,mapId:room?.map.mapId,status:room?.status}
      }),
      friends:[], incoming:[], outgoing:[], invites:[],
      party:members.length ? {leader:members[0].id,members,...(roomCode ? {roomCode} : {})} : null,
    }
    state.people.push(...(this.regulars.get(me.line)?.people ?? []))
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

  roomsChanged(created?:GameRoom): void {
    if (!this.visitors.size && !this.tables.lines().next().value) {
      this.regulars.clear()
      return
    }
    const host = created && this.visitors.get(created.hostPlayerId)
    const preference = created && host?.preferred !== undefined ? {code:created.code,slot:host.preferred} : undefined
    if (host) host.preferred = undefined
    this.tables.reconcile(this.rooms,this.visitors,preference)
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
    const payload = packet({event:'chat',entry:{id,scope,text,time,from:me.profile.id,name:me.profile.name}})
    if (scope === 'party') {
      for (const member of members) this.online.get(member.id)?.client.ws?.sendText(payload)
    } else {
      for (const peer of this.floors.get(me.line) ?? []) peer.client.ws?.sendText(payload)
    }
  }

  private social(me: Guest, request: Extract<TavernAction,{id:string}>): void {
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
          this.hide(me)
          this.notify()
        }
        return
      }
      if (!me.active && msg.action !== 'profile') return
      if (msg.action === 'move') return this.queueMove(me,msg)
      if (msg.action === 'say') return this.say(me,msg)
      if (!within(me.actions,24,5000)) return notice(client,'操作过快，请稍后再试')
      switch (msg.action) {
        case 'profile': return this.profile(me,msg.name,msg.avatar)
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
    if (this.parties.sweep(now)) this.notify()
  }

  dispose(): void {
    if (this.moveTimer) clearTimeout(this.moveTimer)
    this.moveTimer = undefined
    this.pendingMoves.clear()
    this.parties.clear()
    this.tables.clear()
    this.regulars.clear()
    this.floors.clear()
    this.online.clear()
    this.visitors.clear()
    this.accounts?.close()
    this.accounts = undefined
  }
}
