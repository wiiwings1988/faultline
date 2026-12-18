import type {Command, DamageKind, Frame, Scenario, MapId, Pos} from '../domain/shared.ts'
import type {ProductionPlanValue} from '../domain/production-plan.ts'
import type {Request, Reply, MatchPort} from '../application/contracts.ts'
import type {LocalData} from '../domain/field-layout.ts'

export type MatchRequest = (Request & {layout?:LocalData}) | {type:'plan',value:ProductionPlanValue}

export class WorkerMatch implements MatchPort {
  private worker?:Worker
  private layout?:LocalData
  private candidate?:{worker:Worker,cancel:()=>void,initial?:Frame,layout:LocalData,scenario:Scenario}
  private sequence=0
  private pending=new Map<number,()=>void>()
  private readonly source=URL.createObjectURL(new Blob([WORKER_CODE],{type:'text/javascript'}))
  constructor(private manual:boolean, private accept:(frame:Frame)=>void,private error:(message:string)=>void){}
  private send(r:MatchRequest) { this.worker?.postMessage(r) }
  // Do not stop the live match until the candidate has a usable opening.
  prepareLocal(layout:LocalData,scenario:Scenario):Promise<void>{
    this.candidate?.cancel()
    const worker=new Worker(this.source)
    return new Promise((resolve,reject)=>{
      const cancel=(message='已取消打开本地地图')=>{
        worker.terminate()
        if(this.candidate?.worker===worker)this.candidate=undefined
        reject(new Error(message))
      }
      this.candidate={worker,cancel,layout,scenario}
      worker.onerror=e=>{e.preventDefault();cancel(e.message||'地图无法开局')}
      worker.onmessage=({data}:MessageEvent<Reply>)=>{
        if(this.candidate?.worker!==worker)return
        this.candidate.initial=data.frame
        resolve()
      }
      this.sendOpening(worker,scenario,'local',layout)
    })
  }
  private sendOpening(worker:Worker,scenario:Scenario,map?:MapId,layout?:LocalData){
    worker.postMessage({type:'reset',scenario,manual:this.manual,...(map?{map}:{}),...(layout?{layout}:{})} satisfies MatchRequest)
  }
  reset(scenario:Scenario,map?:MapId) {
    const next=map==='local'&&this.candidate?.scenario===scenario&&this.candidate.initial?this.candidate:undefined
    if(!next)this.candidate?.cancel()
    if(next)this.layout=next.layout
    this.candidate=undefined
    this.worker?.terminate()
    for (const resolve of this.pending.values()) resolve()
    this.pending.clear()
    const current=this.worker=next?.worker??new Worker(this.source)
    current.onmessage=({data}:MessageEvent<Reply>)=>{
      if (current!==this.worker) return
      this.accept(data.frame)
      if (data.request!==undefined) {
        this.pending.get(data.request)?.()
        this.pending.delete(data.request)
      }
    }
    current.onerror=e=>this.error(e.message)
    if(next?.initial)this.accept(next.initial)
    else this.sendOpening(current,scenario,map,map==='local'?this.layout:undefined)
  }
  rate(speed:number) { this.send({type:'rate',speed}) }
  command(command:Command) { this.send({type:'command',command}) }
  debugDeath(ids:number[],cause:DamageKind) { this.send({type:'debug-death',ids,cause}) }
  debugMarine(team:0|1,at:Pos) { this.send({type:'debug-marine',team,at}) }
  surrender() { this.send({type:'surrender'}) }
  plan(value:ProductionPlanValue) { this.send({type:'plan',value}) }
  step(ticks:number) {
    return new Promise<void>(resolve=>{
      const request=++this.sequence
      this.pending.set(request,resolve)
      this.send({type:'step',ticks,request})
    })
  }
  dispose(){ this.candidate?.cancel();this.worker?.terminate(); URL.revokeObjectURL(this.source) }
}
