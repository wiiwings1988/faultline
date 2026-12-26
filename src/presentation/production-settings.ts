import {D, HZ, type Frame, type Kind} from '../domain/shared.ts'

const roster = ['striker','ranger','firebat','worker'] as const
type Unit = typeof roster[number]
type Template = {targets:Record<Unit,number>,priority:Unit[],reserve:number}
export type Plan = Template & {enabled:boolean}
export type PlanView = Plan & {
  slot:string, saved:boolean, confirm:boolean, undo:boolean, population:number, notice:string
}
const templates:Record<string,Template> = {
  balanced:{targets:{striker:3,ranger:1,firebat:3,worker:7},priority:['worker'],reserve:100},
  mechanized:{targets:{striker:4,ranger:2,firebat:1,worker:6},priority:['ranger'],reserve:100}
}
const storageKey='faultline.training.dispatch.01'
const clamp=(v:number,max:number)=>Math.max(0,Math.min(v,max))
const unit=(k:string):k is Unit=>roster.some(item=>item===k)
const valid=(n:number,limit:number)=>Number.isInteger(n)&&n>=0&&n<=limit

function loadTemplate():Template|undefined {
  if (typeof window==='undefined') return
  try {
    const data=JSON.parse(localStorage.getItem(storageKey)??'null')
    if (!data || !valid(data.reserve,2000) || !Array.isArray(data.priority) ||
      !data.priority.every(unit) || !roster.every(k=>valid(data.targets?.[k],99))) return
    const {striker,ranger,firebat,worker}=data.targets
    return {targets:{striker,ranger,firebat,worker},priority:[...new Set<Unit>(data.priority)],reserve:data.reserve}
  } catch { return } // A file URL may have no persistent browser storage.
}

/** Edits user preferences only. The worker owns all production decisions. */
export class ProductionSettings {
  private custom=loadTemplate()
  private current:Template={targets:{striker:0,ranger:0,firebat:0,worker:0},priority:[],reserve:0}
  private previous?:{template:Template,slot:string,until:number}
  private slot=''
  private enabled=false
  private notice=''
  confirm=false

  reset(frame:Frame):void {
    const targets={striker:0,ranger:0,firebat:0,worker:0}
    const selfTeam = frame.viewerTeam ?? 0
    for (const e of frame.entities) if (e.team===selfTeam&&unit(e.kind)) targets[e.kind]++
    this.current={targets,priority:[],reserve:0}
    this.previous=undefined
    this.slot=this.notice=''
    this.enabled=this.confirm=false
  }

  view(tick:number):PlanView {
    const population=roster.reduce((sum,k)=>sum+D[k].pop*this.current.targets[k],0)
    return {...this.current,enabled:this.enabled,slot:this.slot,saved:!!this.custom,confirm:this.confirm,
      undo:!!this.previous&&this.previous.until>tick,population,notice:this.notice}
  }

  private save():void {
    this.custom=this.current
    this.slot='custom'
    this.confirm=false
    this.previous=undefined
    try {
      localStorage.setItem(storageKey,JSON.stringify(this.custom))
      this.notice='自定方案已保存到本机'
    } catch { this.notice='本机存储不可用，方案仅在本页保留' }
  }

  edit(action:string,tab:Kind,tick:number,shift:boolean):Plan|undefined {
    const [,op,field]=action.split(':')
    this.notice=''
    if (op==='discard') { this.confirm=false; return }
    if (op==='save'||op==='confirm') {
      if (op==='confirm'&&!this.confirm) return
      if (op==='save'&&this.custom) this.confirm=true
      else this.save()
      return
    }
    this.confirm=false
    if (op==='toggle') this.enabled=!this.enabled
    else if (op==='undo') {
      if (!this.previous || tick>=this.previous.until) return
      this.current=this.previous.template
      this.slot=this.previous.slot
      this.previous=undefined
    } else if (op==='custom'||Object.hasOwn(templates,op)) {
      const next=op==='custom'?this.custom:templates[op]
      if (!next||this.slot===op) return
      this.previous={template:this.current,slot:this.slot,until:tick+7*HZ}
      this.current=next
      this.slot=op
    } else {
      const {targets,priority,reserve}=this.current
      const amount=(op==='inc'?1:op==='dec'?-1:0)*(shift?5:1)
      if (field==='reserve'&&amount) {
        this.current={...this.current,reserve:clamp(reserve+50*amount,2000)}
      } else {
        if (!unit(field) || tab!==(field==='worker'?'hq':'bay')) return
        if (op==='priority') this.current={...this.current,priority:priority.includes(field)?
          priority.filter(k=>k!==field):[...priority,field]}
        else if (amount) this.current={...this.current,targets:{...targets,[field]:clamp(targets[field]+amount,99)}}
        else return
      }
      this.slot=''
      this.previous=undefined
    }
    return {...this.current,enabled:this.enabled}
  }
}
