import {
  regularProfiles, TavernRegulars, type TavernAction, type TavernConnection, type TavernIdentity,
  type TavernPose, type TavernService, type TavernSnapshot,
} from '../../../../application/contracts.ts'

const storageKey='wc-sc.tavern.local-regulars.v1'
function savedFriends(){
  try{
    const ids:unknown=JSON.parse(localStorage.getItem(storageKey)??'[]')
    if(Array.isArray(ids))return new Set<string>(ids.filter(id=>regularProfiles.has(id)))
  }catch{ /* Storage can be disabled for a local file. */ }
  return new Set<string>()
}

// Keep the offline social view private to the menu. The room service must
// never mistake a local visitor list for a server connection or a public room.
export class TavernPresence implements TavernService {
  private readonly localFriends=savedFriends()
  private readonly listeners=new Set<(data:TavernConnection)=>void>()
  private readonly detach:()=>void
  private readonly network:TavernService
  private readonly identity:()=>TavernIdentity
  private group?:TavernRegulars
  private local?:TavernSnapshot
  private next=0
  private storageError=false

  constructor(network:TavernService,identity:()=>TavernIdentity){
    this.network=network
    this.identity=identity
    this.detach=network.subscribe(data=>{
      if(data.state){
        this.local=undefined
        this.group=undefined
        this.next=0
      }
      this.publish()
    })
  }
  dispose(){this.detach();this.listeners.clear()}
  subscribe(fn:(data:TavernConnection)=>void){
    this.listeners.add(fn)
    return ()=>{this.listeners.delete(fn)}
  }
  private publish(){
    const view=this.snapshot()
    for(const fn of this.listeners)fn(view)
  }
  private rebuild(){
    const people=this.group?.people??[]
    const friends=[...this.localFriends].map(id=>({
      ...regularProfiles.get(id)!,online:people.some(p=>p.id===id),line:null,
    }))
    this.local={self:this.identity(),line:0,lines:[],people,tables:[],friends,
      incoming:[],outgoing:[],invites:[],party:null}
  }
  snapshot():TavernConnection {
    const view=this.network.snapshot()
    if(view.state)return view
    if(!this.local)this.rebuild()
    const local=this.local!
    const me=this.identity()
    if(me.name!==local.self.name || me.avatar!==local.self.avatar)this.local={...local,self:me}
    return {...view,state:this.local!,...(this.storageError?
      {notice:'本机无法保存模拟好友，本次离开酒馆后更改会丢失。',error:true}:{})}
  }
  reconnect(){this.network.reconnect()}
  send(action:TavernAction){
    if(this.network.snapshot().state)return this.network.send(action)
    if(action.action==='friend' && this.local?.people.some(p=>p.id===action.id))this.localFriends.add(action.id)
    else if(action.action==='remove' && this.localFriends.has(action.id))this.localFriends.delete(action.id)
    else return
    try{
      localStorage.setItem(storageKey,JSON.stringify([...this.localFriends]))
      this.storageError=false
    }catch{this.storageError=true}
    this.rebuild()
    this.publish()
  }
  tick(now:number,pose:TavernPose){
    const view=this.network.snapshot()
    if(view.state || now<this.next)return
    // Let the first server roster arrive before loading local replacement rigs.
    if(view.status==='connecting' && !this.group)return
    this.next=now+100
    if(!this.group || this.group.refillDue(now)){
      const group=this.group??=new TavernRegulars(Math.random)
      group.reconcile(now,1,[pose],new Set(group.people.map(p=>p.id)))
      this.rebuild()
      this.publish()
    }
    if(this.group.step(now,[pose]).length && this.local){
      // Pose-only changes are consumed on the next scene tick.
      this.local={...this.local,people:this.group.people}
    }
  }
}
