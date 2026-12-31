import type {
  TavernAction, TavernConnection, TavernEvent, TavernIdentity, TavernService,
} from '../application/contracts.ts'

type Link = {
  endpoint:()=>string
  ready:()=>boolean
  direct:()=>boolean
  connect:()=>void
  push:(action:TavernAction)=>boolean
  identify:(name:string)=>void
}

// One connection, two lifetimes: the room can outlive a visit to the
// tavern. Never use a room session token, nickname or display ID as proof
// of ownership of a persistent visitor.
export class TavernClient implements TavernService {
  private readonly link:Link
  private readonly observers=new Set<(data:TavernConnection)=>void>()
  private view:TavernConnection={status:'offline',state:null,chat:[],notice:'',error:false}
  private visit?:Pick<TavernIdentity,'name'|'avatar'>
  private readonly tickets=new Map<string,string>()
  private lastEndpoint=''
  private queuedProfile?:Pick<TavernIdentity,'name'|'avatar'>
  private preparation?:Extract<TavernAction,{action:'prepare'}>
  private inspecting?:string
  private timer?:number

  constructor(link:Link){ this.link=link }
  snapshot(){return this.view}
  subscribe(cb:(data:TavernConnection)=>void){
    this.observers.add(cb)
    return ()=>{this.observers.delete(cb)}
  }
  private publish(patch:Partial<TavernConnection>){
    this.view={...this.view,...patch}
    for(const cb of this.observers)cb(this.view)
  }
  private get key(){return 'wc-sc.tavern.guest.v1:'+this.link.endpoint()}
  private ticket(){
    try{return localStorage.getItem(this.key) || this.tickets.get(this.key)}
    catch{return this.tickets.get(this.key)}
  }
  private offline(message:string,error=false){
    window.clearTimeout(this.timer)
    this.inspecting=undefined
    this.publish({status:'offline',state:null,card:undefined,chat:[],notice:message,error})
  }
  onDisconnect(){
    if(this.visit && this.view.status!=='offline')this.offline('联机暂不可用，可继续单机游玩')
  }
  renameLocal(name:string){
    if(!this.visit)return
    this.visit={...this.visit,name}
    if(!this.view.state)this.queuedProfile=this.visit
  }
  onConnected(){
    const visit=this.visit
    if(!visit || !this.link.ready())return
    const endpoint=this.link.endpoint()
    if(endpoint!==this.lastEndpoint){
      if(this.lastEndpoint){
        this.queuedProfile=undefined
        this.preparation=undefined
      }
      this.lastEndpoint=endpoint
    }
    const ticket=this.ticket()
    this.publish({status:'connecting',notice:'',error:false,state:null,card:undefined,chat:[]})
    if(!this.link.push({action:'enter',...visit,ticket})){
      this.onDisconnect()
      return
    }
    window.clearTimeout(this.timer)
    this.timer=window.setTimeout(()=>{
      if(this.visit && !this.view.state)this.offline('房间服尚未响应酒馆请求，可继续单机游玩')
    },8500)
  }
  reconnect(){
    if(!this.visit)return
    if(this.link.direct())return this.offline('直连房间中，暂不接入公共酒馆')
    if(this.link.ready())this.onConnected()
    else{
      this.publish({status:'connecting',notice:'',error:false})
      this.link.connect()
    }
  }
  send(action:TavernAction){
    switch(action.action){
      case 'enter':
        this.visit={name:action.name,avatar:action.avatar}
        this.reconnect()
        return
      case 'leave':
        if(this.visit && this.link.ready())this.link.push(action)
        this.visit=undefined
        this.preparation=undefined
        this.offline('')
        return
      case 'prepare':
        this.preparation=action
        break
      case 'end_prepare':
        this.preparation=undefined
        break
      case 'profile':
        this.visit={name:action.name,avatar:action.avatar}
        if(!this.view.state){this.queuedProfile=this.visit;return}
        break
      case 'card': this.inspecting=action.id;break
      case 'signature': this.inspecting=this.view.state?.self.id;break
    }
    if(!this.visit || !this.view.state || !this.link.ready())return
    if(!this.link.push(action) && action.action!=='move')this.onDisconnect()
  }

  receive(msg:TavernEvent){
    if(msg.event==='registered'){
      // A player may have left for setup while the initial save was in flight.
      this.tickets.set(this.key,msg.ticket)
      try{localStorage.setItem(this.key,msg.ticket)}
      catch{this.publish({error:true,notice:'本机无法保存访客凭据，关闭页面后可能无法恢复账号'})}
      if(this.visit){
        if(this.queuedProfile){
          const pending=this.queuedProfile
          this.queuedProfile=undefined
          this.link.push({action:'profile',...pending})
        }else this.visit={name:msg.self.name,avatar:msg.self.avatar}
        this.link.identify(this.visit.name)
      }
      return
    }
    if(!this.visit)return
    switch(msg.event){
      case 'state': {
        window.clearTimeout(this.timer)
        const old=this.view.state
        const state=msg.state
        this.visit={name:state.self.name,avatar:state.self.avatar}
        this.link.identify(state.self.name)
        const own=state.tables.find(t=>t.seats.some(s=>s.id===state.self.id))
        if(own?.code)this.preparation=undefined
        // Only replay the most recent draft after the account has rejoined
        // its line. Never queue invitations or replay them after a disconnect.
        if(!old && this.preparation && !this.link.push(this.preparation)){
          this.onDisconnect()
          return
        }
        // Preserve miniature identity across unrelated lobby traffic: the
        // lens rebuilds its geometry only if the map object actually changes.
        if(old)for(const table of state.tables){
          if(!table.preview)continue
          const prev=old.tables.find(t=>t.slot===table.slot)?.preview
          if(prev && JSON.stringify(prev)===JSON.stringify(table.preview))table.preview=prev
        }
        const chat=this.view.chat.filter(entry=>entry.scope==='line' ? old?.line===state.line :
          !!state.party && old?.party?.leader===state.party.leader)
        this.publish({state,status:'online',chat})
        return
      }
      case 'card':
        if(this.view.state && msg.card.id===this.inspecting)this.publish({card:msg.card})
        return
      case 'positions': {
        const state=this.view.state
        if(!state || state.line!==msg.line)return
        const changes=new Map(msg.moves.map(m=>[m.id,m]))
        const people=state.people.map(p=>{
          const m=changes.get(p.id)
          return m ? {...p,x:m.x,z:m.z,yaw:m.yaw} : p
        })
        // Consumed by the existing animation clock. A position packet
        // must not re-render dialogs, matchmaking panels or the room list.
        this.view={...this.view,state:{...state,people}}
        return
      }
      case 'chat':
        this.publish({chat:[...this.view.chat.slice(-59),msg.entry]})
        return
      case 'notice':
        if(!this.view.state && msg.error) this.offline(msg.message,true)
        else this.publish({notice:msg.message,error:!!msg.error})
    }
  }
}
