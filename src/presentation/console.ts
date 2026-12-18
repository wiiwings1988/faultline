import type {Control,HudView,InputPort} from '../application/contracts.ts'
import type {Kind,Entity,Pos,Frame,MapId,Scenario} from '../domain/shared.ts'
import {ProductionSettings,type Plan,type PlanView} from './production-settings.ts'

type Orders = {actions(tab:Kind):Control[], dispatch(tab:Kind,id:string):void, configure(value:Plan):void}
type Production = {quick:boolean,tab:Kind,tabs:Kind[],sites:Entity[],actions:Control[]}
export type ConsoleView = HudView & {production?:Production,plan:PlanView}

const tabs:Kind[]=['bay','hq','relay','turret']

/** Routes both keyboard and button gestures according to the visible panel. */
export class ConsoleInput {
  shelled=false
  navigate?:(target:'home'|'versus')=>void
  private tab?:Kind
  private settings=new ProductionSettings()
  private opening=true
  private quick?:{since:number,used:boolean}
  private orders:Orders
  readonly port:InputPort
  constructor(port:InputPort,orders:Orders) {
    this.port=port
    this.orders=orders
    if (port.ready) this.accept(port.frame)
  }
  accept(frame:Frame):boolean {
    if (!this.opening) return false
    this.settings.reset(frame)
    this.opening=false
    this.close()
    return true
  }
  get open():boolean { return !!this.tab }
  close():void { this.tab=undefined; this.quick=undefined; this.settings.confirm=false }
  selectMap(map:MapId):void {this.close();this.opening=true;this.port.selectMap(map)}
  launch(scenario:Scenario,map:MapId,mapName=''):void {
    this.close()
    this.opening=true
    if (this.port.launch) this.port.launch(scenario,map,mapName)
    else this.port.selectMap(map)
  }
  leave():void {
    this.close()
    this.port.leave?.()
  }

  // A tap pins the full panel. A held B chord only borrows the bottom command deck.
  pressProduction(time:number):void {
    this.use('production')
    if (this.tab) this.quick={since:time,used:false}
  }
  releaseProduction(time?:number):void {
    if (!this.quick) return
    if (time===undefined || time-this.quick.since>=400 || this.quick.used) this.close()
    this.quick=undefined
  }
  view(cursor:Pos|null):ConsoleView {
    const view={...this.port.view(cursor),plan:this.settings.view(this.port.frame.tick)}
    const tab=this.tab
    if (!tab)return view
    const sites=view.frame.entities.filter(e=>e.team===0&&e.kind===tab)
    const actions=this.orders.actions(tab)
    return {...view,actions,production:{quick:!!this.quick,tab,tabs,sites,actions}}
  }
  group(n:string,save:boolean,twice:boolean):void {
    if (this.tab && !save && /^[1-4]$/.test(n)) {
      if (this.quick) this.quick.used=true
      this.settings.confirm=false
      this.tab=tabs[Number(n)-1]
      return
    }
    if (!save) this.close()
    this.port.group(n,save,twice)
  }
  use(id:string,shift=false):void {
    if (id==='menu') { this.leave(); this.navigate?.('home'); return }
    if (id==='lobby') { this.leave(); this.navigate?.('versus'); return }
    if (id==='restart'||id==='scenario') { this.close(); this.opening=true }
    if (this.port.modal) return this.port.use(id)
    if (id==='production') {
      this.port.use('clear')
      if (this.tab) return this.close()
      const e=this.port.chosen[0]
      this.tab=tabs.find(k=>e?.team===0&&e.kind===k)??'bay'
      return
    }
    if (this.tab && id.startsWith('plan:')) {
      const plan=this.settings.edit(id,this.tab,this.port.frame.tick,shift)
      if (plan) this.orders.configure(plan)
      return
    }
    if (this.tab && id.startsWith('production:')) {
      if (this.quick) this.quick.used=true
      this.orders.dispatch(this.tab,id)
      if (this.port.mode)this.close()
      return
    }
    if (id.startsWith('save:')) return this.group(id.slice(5),true,false)
    if (this.tab && id.startsWith('group:')) return this.group(id.slice(6),false,false)
    if (['army','firebat','workers','bay','hq','send'].includes(id)||id.startsWith('focus:'))this.close()
    this.port.use(id)
  }
}
