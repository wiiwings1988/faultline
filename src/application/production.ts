import {D,type Entity,type Kind} from '../domain/shared.ts'
import type {Control,InputPort,MatchPort} from './contracts.ts'
import {controls} from './actions.ts'

type DispatchPort = MatchPort & {
  plan(value:{enabled:boolean,targets:Partial<Record<Kind,number>>,priority:Kind[],reserve:number}):void
}

/** The production desk targets owned sites independently of the field selection. */
export class ProductionOrders {
  private port:InputPort
  private match:DispatchPort
  constructor(port:InputPort,match:DispatchPort) {
    this.port=port
    this.match=match
  }
  configure(value:Parameters<DispatchPort['plan']>[0]):void {
    if (!this.port.ready || this.port.modal) return
    this.match.plan(value)
    if (value.enabled) this.port.use('start')
  }
  private sites(tab:Kind):Entity[] {
    return this.port.frame.entities.filter(e=>e.team===0 && e.kind===tab && (e.build??1)>=1)
  }
  actions(tab:Kind):Control[] {
    const actions=controls(this.sites(tab)).filter(a=>a.id.startsWith('train:')||a.id==='cancel')
    const worker=this.port.frame.entities.find(e=>e.team===0 && e.kind==='worker')
    const build=worker && controls([worker]).find(a=>a.kind===tab)
    // The worker shortcut can coincide with a product key at a completed factory.
    if (build) actions.push({...build,key:actions.length?'G':build.key,label:'建造'+D[tab].name})
    return actions.map(a=>({...a,id:'production:'+a.id}))
  }
  dispatch(tab:Kind,id:string):void {
    if (this.port.modal || !this.port.ready) return
    const a=this.actions(tab).find(item=>item.id===id)
    if (!a)return
    if (id.startsWith('production:build:')) {
      if (this.port.frame.money>=D[tab].cost)this.port.use('workers')
      this.port.use('build:'+tab)
      return
    }
    const cancel=id==='production:cancel'
    const ids=this.sites(tab).filter(e=>!cancel||e.queue?.length).map(e=>e.id)
    if (!ids.length)return
    this.port.use('start')
    this.match.command(cancel?{action:'cancel',ids}:{action:'train',kind:a.kind,ids})
  }
}
