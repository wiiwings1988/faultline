import {randomBytes} from 'node:crypto'
import type {MatchmakingStateSnapshot, MatchmakingProposalState} from '../src/application/contracts.ts'
import {SIDE_TEAM_IDS,sideOfTeam,type MatchRules,type RosterMode,type Sc2Race} from '../src/domain/shared.ts'
import type {ClientSession,GameRoom} from './room.ts'
import type {TavernMatchView} from './tavern-tables.ts'
import {pickMatchmakingMap,type MatchmakingMapPick} from './match-maps.ts'

type Size = 1|2|3|4
type Entry = {
  playerId:string; rules:MatchRules; race:Sc2Race|'random'; rosterMode:RosterMode
  startedAt:number; teamSize:Size
}
type Group = Entry[]
type Sides = [Entry[],Entry[]]
type Pick = Entry & {team:number}
type Proposal = {
  id:string; rules:MatchRules; size:Size; picks:Pick[]; accepted:Set<string>
  map:MatchmakingMapPick; room?:GameRoom; signature?:string; expiresAt:number
  timer:ReturnType<typeof setTimeout>
}
type Options = {
  rooms:ReadonlyMap<string,GameRoom>
  client:(id:string)=>ClientSession|undefined
  party:(id:string)=>string[]
  publish:(created?:GameRoom)=>void
  create:(map:MatchmakingMapPick,rules:MatchRules,players:Pick[])=>GameRoom|undefined
  notify:(id:string,text:string)=>void
}
const count=([a,b]:Sides)=>a.length+b.length
const ordered=(a:Entry,b:Entry)=>a.startedAt-b.startedAt

// At most 25 pairs of free-seat counts. Keep the earliest equivalent fit
// and only ever place a whole party on one side of a table.
function allocate(groups:Group[],a:number,b:number,balanced:boolean):Sides {
  const fits=new Map<number,Sides>([[0,[[],[]]]])
  for(const party of groups){
    for(const [left,right] of Array.from(fits.values())){
      const alternatives:Sides[]=[[[...left,...party],right],[left,[...right,...party]]]
      if(a-left.length<b-right.length)alternatives.reverse()
      for(const option of alternatives){
        const [x,y]=option
        if(x.length>a || y.length>b)continue
        const key=x.length*5+y.length
        if(!fits.has(key))fits.set(key,option)
      }
    }
    if(fits.has(a*5+b))break
  }
  let best:Sides=[[],[]]
  for(const fit of fits.values()){
    if(balanced && fit[0].length!==fit[1].length)continue
    const gap=([x,y]:Sides)=>Math.abs(a-x.length-(b-y.length))
    if(count(fit)>count(best) || (count(fit)===count(best)&&gap(fit)<gap(best)))best=fit
  }
  return best
}

function signature(room:GameRoom){
  const r=room.snapshot()
  return JSON.stringify([r.hostPlayerId,r.rules,r.mapRevision,r.syncMode,r.isPrivate,r.hasPassword,
    r.seats.map(s=>[s.team,s.role,s.playerId,s.fixedCpu,s.race,s.rosterMode,s.connected])])
}
function eligible(room:GameRoom) {
  return room.mapBased && room.status==='lobby' && !room.isPrivate && !room.countdownEndsAt &&
    !room.summary().hasPassword && room.humanSeats().some(s=>s.connected) &&
    ([0,1] as const).every(side=>room.activeSeats().some(s=>s.side===side && s.role!=='empty'))
}

export class QuickMatchPool {
  private readonly waiting=new Map<string,Entry>()
  private readonly proposals=new Map<string,Proposal>()
  private readonly maps=new Map<Size,MatchmakingMapPick>()
  private readonly loading=new Set<Size>()
  private lastParties=''
  private disposed=false
  private scheduled=false
  private readonly options:Options

  constructor(options:Options){this.options=options}
  get size(){return this.waiting.size}
  get active(){return !!(this.waiting.size||this.proposals.size)}
  private offered(id:string){
    return Array.from(this.proposals.values()).find(p=>p.picks.some(e=>e.playerId===id))
  }
  has(id:string){return this.waiting.has(id)||!!this.offered(id)}
  private available(id:string){
    const c=this.options.client(id)
    return !!c?.ws?.isOpen&&!c.roomCode
  }
  private schedule(){
    if(this.scheduled||this.disposed)return
    this.scheduled=true
    queueMicrotask(()=>{
      this.scheduled=false
      if(!this.disposed)this.options.publish()
    })
  }
  join(entry:Entry){
    if(!this.available(entry.playerId)||this.has(entry.playerId))return
    if(this.options.party(entry.playerId).length>4){
      this.options.notify(entry.playerId,'同队最多 4 人，请缩小队伍或自行开桌。')
      return
    }
    this.waiting.set(entry.playerId,entry)
    this.schedule()
  }
  leave(id:string){
    const p=this.offered(id)
    if(p)this.cancel(p,new Set([id]))
    else if(!this.waiting.delete(id))return
    this.schedule()
  }
  decline(id:string,key:string){
    if(this.offered(id)?.id===key)this.leave(id)
  }
  private release(p:Proposal){
    this.proposals.delete(p.id)
    clearTimeout(p.timer)
    if(p.room){
      for(const pick of p.picks)p.room.pendingTeams.delete(pick.team)
    }
  }
  private requeue(p:Proposal,skip:Set<string>){
    for(const entry of p.picks){
      if(skip.has(entry.playerId)||!this.available(entry.playerId))continue
      this.waiting.set(entry.playerId,entry)
    }
  }
  private cancel(p:Proposal,skip=new Set<string>()){
    this.release(p)
    this.requeue(p,skip)
    p.room?.broadcastState()
  }
  private expire(p:Proposal){
    if(!this.proposals.has(p.id))return
    this.cancel(p,new Set(p.picks.filter(e=>!p.accepted.has(e.playerId)).map(e=>e.playerId)))
    this.schedule()
  }
  private valid(p:Proposal){
    const room=p.room
    if(room && (this.options.rooms.get(room.code)!==room || !eligible(room) || signature(room)!==p.signature))return false
    return p.picks.every(e=>{
      const party=this.options.party(e.playerId)
      return this.available(e.playerId)&&party.length>0&&party.every(id=>
        p.picks.some(peer=>peer.playerId===id&&sideOfTeam(peer.team)===sideOfTeam(e.team)))
    })
  }
  accept(id:string,key:string){
    const p=this.proposals.get(key)
    if(!p||!p.picks.some(e=>e.playerId===id)||p.accepted.has(id))return
    if(Date.now()>=p.expiresAt){this.expire(p);return}
    if(!this.valid(p)){this.cancel(p);this.schedule();return}
    p.accepted.add(id)
    if(p.accepted.size!==p.picks.length){this.schedule();return}
    // There is no yield between revalidation and installing all confirmed players.
    this.release(p)
    let room=p.room
    if(room){
      if(!room.admitMatched(p.picks.map(e=>({...e,client:this.options.client(e.playerId)!})))){
        room.broadcastState()
        room=undefined
      }
    }else{
      try { room=this.options.create(p.map,p.rules,p.picks) }
      catch (error) {
        console.error('创建匹配桌失败',error)
        for(const pick of p.picks)this.options.notify(pick.playerId,'建桌失败，保留原排队时间。')
      }
    }
    if(!room)this.requeue(p,new Set())
    this.options.publish(p.room?undefined:room)
  }

  private loadMap(size:Size){
    if(this.loading.has(size))return
    this.loading.add(size)
    // Entries stay cancellable and eligible for public tables during I/O.
    void pickMatchmakingMap(size).then(map=>{
      this.loading.delete(size)
      if(this.disposed)return
      this.maps.set(size,map)
      this.schedule()
    },error=>{
      console.warn('匹配地图未能载入',error)
      if(this.disposed)return
      for(const entry of this.waiting.values())this.options.notify(entry.playerId,'匹配地图暂不可用，保留排队顺序并重试。')
      setTimeout(()=>{this.loading.delete(size);this.schedule()},5000).unref?.()
    })
  }

  private offer(sides:Sides,slots:readonly (readonly number[])[],map:MatchmakingMapPick,room?:GameRoom){
    const picks=sides.flatMap((players,i)=>players.map((e,j)=>({...e,team:slots[i][j]})))
    const id='mm_'+randomBytes(8).toString('hex')
    const proposal:Proposal={id,rules:picks[0].rules,picks,room,map,signature:room&&signature(room),
      size:room?.teamSize??sides[0].length as Size,expiresAt:Date.now()+10000,accepted:new Set(),
      timer:setTimeout(()=>this.expire(proposal),10000)}
    this.proposals.set(id,proposal)
    for(const pick of picks){
      this.waiting.delete(pick.playerId)
      room?.pendingTeams.add(pick.team)
    }
    room?.broadcastState()
  }

  private groups(rules:MatchRules):Group[]{
    const groups:Group[]=[],seen=new Set<string>()
    for(const e of Array.from(this.waiting.values()).sort(ordered)){
      if(e.rules!==rules||seen.has(e.playerId))continue
      const ids=this.options.party(e.playerId)
      if(!ids.length || ids.length>4 || !ids.every(id=>this.waiting.get(id)?.rules===rules))continue
      for(const id of ids)seen.add(id)
      groups.push(ids.map(id=>this.waiting.get(id)!).sort(ordered))
    }
    return groups
  }

  private assign(rules:MatchRules){
    let groups=this.groups(rules)
    if(!groups.length)return
    const rooms=Array.from(this.options.rooms.values()).filter(r=>eligible(r)&&r.rules===rules)
      .sort((a,b)=>a.recruitingSince-b.recruitingSince)
    const vacancies=(r:GameRoom)=>[0,1].map(side=>r.activeSeats().filter(s=>s.side===side&&r.canRecruit(s)).map(s=>s.team))
    const remaining=()=>groups.filter(g=>this.waiting.has(g[0].playerId))
    // First complete one-seat gaps, then any other complete fits. Allocate
    // partial groups only after every completable table has had its turn.
    for(const phase of ['last','full','partial'] as const){
      for(const room of rooms){
        if(!groups.length)return
        if(room.pendingTeams.size)continue
        const slots=vacancies(room)
        const [a,b]=slots.map(x=>x.length)
        if(!a&&!b || phase==='last'&&a+b!==1)continue
        const plan=allocate(groups,a,b,false)
        if(!count(plan) || phase!=='partial'&&count(plan)!==a+b)continue
        this.offer(plan,slots,{map:room.map,customLayout:null},room)
        groups=remaining()
      }
    }
    // A partially reserved table may have additional vacancies. Wait for
    // its pending responses before putting those players at a different table.
    for(const room of rooms){
      if(!groups.length)return
      if(!room.pendingTeams.size)continue
      const [a,b]=vacancies(room).map(s=>s.length)
      if(!a&&!b)continue
      const hold=new Set(allocate(groups,a,b,false).flat())
      groups=groups.filter(g=>!hold.has(g[0]))
    }
    while(groups.length>=2){
      const plan=allocate(groups,4,4,true)
      const size=plan[0].length as Size
      if(!size)return
      const map=this.maps.get(size)
      if(!map){this.loadMap(size);return}
      this.maps.delete(size)
      this.offer(plan,SIDE_TEAM_IDS,map)
      groups=remaining()
    }
  }

  private partyKey(){
    return JSON.stringify(Array.from(this.waiting.keys(),id=>this.options.party(id)))
  }
  sweep(){
    if(this.partyKey()!==this.lastParties)this.schedule()
  }
  refresh(){
    for(const [id] of this.waiting){
      if(!this.available(id))this.waiting.delete(id)
      else if(this.options.party(id).length>4){
        this.waiting.delete(id)
        this.options.notify(id,'队伍已超过 4 人，请调整队伍后重新匹配。')
      }
    }
    for(const p of this.proposals.values()){
      if(!this.valid(p))this.cancel(p)
      else if(Date.now()>=p.expiresAt)this.expire(p)
    }
    this.assign('starcraft')
    this.assign('warcraft')
    this.lastParties=this.partyKey()
  }

  private lineup(p:Proposal):NonNullable<MatchmakingProposalState['lineup']>{
    const sides=p.room?.activeSeats().filter(s=>s.role!=='empty')??[]
    const keys=sides.length?sides.map(s=>s.team):p.picks.map(e=>e.team)
    return keys.map(team=>{
      const pick=p.picks.find(e=>e.team===team)
      if(pick)return {side:sideOfTeam(team),name:this.options.client(pick.playerId)?.name??'玩家',race:pick.race,
        role:'human',accepted:p.accepted.has(pick.playerId)}
      const seat=sides.find(s=>s.team===team)!
      return {side:seat.side,name:seat.name,race:seat.race,accepted:seat.role==='human',fixedCpu:seat.fixedCpu,
        role:seat.role==='human'?'human':seat.role==='cpu'?'cpu':'open'}
    })
  }
  views():TavernMatchView[]{
    return Array.from(this.proposals.values(),p=>({
      id:p.id,preview:p.map.preview,code:p.room?.code,mapTitle:p.map.map.title,mapId:p.map.map.mapId,rules:p.rules,expiresAt:p.expiresAt,
      players:p.picks.map(e=>({team:e.team,playerId:e.playerId,race:e.race,accepted:p.accepted.has(e.playerId)}))
    }))
  }
  snapshot(playerId:string):MatchmakingStateSnapshot{
    const counts={1:0,2:0,3:0,4:0}
    for(const e of this.waiting.values())counts[e.teamSize]++
    const entry=this.waiting.get(playerId),p=this.offered(playerId)
    const party=entry?this.options.party(playerId):[]
    const waitingForParty=party.filter(id=>this.waiting.get(id)?.rules!==entry?.rules).length
    return {counts,ticket:entry?{
      teamSize:entry.teamSize,rules:entry.rules,race:entry.race,rosterMode:entry.rosterMode,
      fillCpuOnTimeout:false,timeoutSec:0,startedAt:entry.startedAt,partySize:party.length,
      waitingForParty:party.length?waitingForParty:1,queuedCount:Array.from(this.waiting.values()).filter(e=>e.rules===entry.rules).length,
      neededCount:Math.max(2,party.length*2)
    }:null,proposal:p?{
      proposalId:p.id,rules:p.rules,teamSize:p.size,mapTitle:p.map.map.title,fromPublic:!!p.room,
      expiresAt:p.expiresAt,acceptedByMe:p.accepted.has(playerId),acceptedCount:p.accepted.size,
      totalHumans:p.picks.length,cpuFillCount:0,lineup:this.lineup(p)
    }:null}
  }
  dispose(){
    this.disposed=true
    for(const p of this.proposals.values())this.release(p)
    this.waiting.clear()
    this.maps.clear()
  }
}
