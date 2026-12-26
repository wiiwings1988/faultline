import {D,type Frame,type Kind} from '../../domain/shared.ts'
import type {PlanView} from '../production-settings.ts'
import {key} from './controls.ts'
import {glyph} from './glyphs.ts'

type Product=keyof PlanView['targets']

export function stepper(field:Product|'reserve'):string {
  const name=field==='reserve'?'辉晶预留':D[field].name+'目标'
  const step=field==='reserve'?50:1
  const tip='　按住连续调节 · Shift ±'+step*5
  return '<div class="stepper">'+key('plan:dec:'+field,'下调'+name,name+' −'+step+tip,'−')+
    '<output data-count="'+field+'"></output>'+key('plan:inc:'+field,'上调'+name,name+' +'+step+tip,'+')+'</div>'
}

export function priority(kind:Product):string {
  const title='优先生产'+D[kind].name
  return key('plan:priority:'+kind,title,title+'　再次点击取消',
    '<svg width="18" height="20" viewBox="0 0 18 20" aria-hidden="true"><path d="M2 10L9 3L16 10M2 17L9 10L16 17" fill="none" stroke="currentColor" stroke-width="2.3"/></svg>','priority')
}

export const planControls='<div class="plan-controls">'+
  '<div class="plan-presets"></div>'+
  '<div class="budget"><span>计划人口 <b></b></span><span data-tip="只限制自动生产，手动下单仍可使用预留的辉晶">'+
  glyph('ore')+'辉晶预留</span>'+stepper('reserve')+'</div>'+
  key('plan:toggle','自动生产','仅控制后续自动下单，已排队的订单会继续生产','','plan-switch')+
  '<div class="plan-summary"><span role="status"></span>'+key('plan:undo','撤回方案','恢复之前的目标、优先级和预留，保留已下订单','撤回方案')+'</div></div>'

function presetButtons(plan:PlanView):string {
  if (plan.confirm) return '<span>覆盖本机自定方案？</span>'+key('plan:confirm','确认覆盖','保存当前全局生产方案','覆盖')+
    key('plan:discard','取消覆盖','保留原自定方案','取消')
  const active=(slot:string)=>plan.slot===slot?'active':''
  return key('plan:balanced','均衡编队','铁卫 3 · 游隼 1 · 火蝠 3 · 采掘车 7 优先 · 预留 100','均衡编队',active('balanced'))+
    key('plan:mechanized','机械推进','铁卫 4 · 游隼 2 优先 · 火蝠 1 · 采掘车 6 · 预留 100','机械推进',active('mechanized'))+
    key('plan:custom','自定方案',plan.saved?'载入已保存的全局方案':'先点保存，记录所有目标、优先和预留','自定方案',active('custom'),!plan.saved)+
    key('plan:save','保存方案','将所有目标、优先和预留存为本机自定方案','保存')
}

export function renderPlan(root:HTMLElement,plan:PlanView,frame:Frame):void {
  const presets=root.querySelector<HTMLElement>('.plan-presets')!
  const name=[plan.slot,plan.confirm,plan.saved].join()
  if (presets.dataset.state!==name) {
    presets.dataset.state=name
    presets.innerHTML=presetButtons(plan)
  }
  root.querySelectorAll<HTMLElement>('[data-count]').forEach(el=>{
    const field=el.dataset.count as Product|'reserve'
    el.textContent=String(field==='reserve'?plan.reserve:plan.targets[field])
  })
  root.querySelectorAll<HTMLButtonElement>('.priority').forEach(button=>{
    const kind=button.dataset.action!.split(':')[2] as Product
    const active=plan.priority.includes(kind)
    button.classList.toggle('active',active)
    button.setAttribute('aria-pressed',String(active))
  })
  const pop=root.querySelector<HTMLElement>('.budget b')!
  pop.textContent=plan.population+' / '+frame.cap
  pop.classList.toggle('low',plan.population>frame.cap)
  const toggle=root.querySelector<HTMLButtonElement>('.plan-switch')!
  toggle.textContent=plan.enabled?'Ⅱ　暂停自动生产':'▶　开启自动生产'
  toggle.setAttribute('aria-pressed',String(plan.enabled))
  root.querySelector('.factory-panel header span')!.textContent=plan.enabled?'自动运行':'手动下单'
  root.querySelector<HTMLElement>('.plan-summary button')!.hidden=!plan.undo
  root.querySelector('.plan-summary span')!.textContent=plan.notice||(plan.undo?'已切换方案，保留现役和在造':
    plan.population>frame.cap?'计划超出人口上限，可建造供能塔':
    plan.enabled?'自动补足缺额，手动加造不改目标':'点击头像加造　·　按住连续调节　·　Shift ±5')
}

export function dispatchStatus(plan:PlanView,frame:Frame):string {
  if (!plan.enabled) return ''
  const selfTeam = frame.viewerTeam ?? 0
  const allies=frame.entities.filter(e=>e.team===selfTeam)
  const ready=(kind:Kind)=>allies.some(e=>e.kind===kind&&(e.build??1)>=1)
  const units=Object.keys(plan.targets) as Product[]
  const queue=allies.flatMap(e=>e.queue??[])
  const wanted=units.filter(k=>plan.targets[k]>allies.filter(e=>e.kind===k).length+queue.filter(q=>q===k).length)
  if (!wanted.length) return queue.length?'自动补员 · 生产中':'自动补员 · 已达标'
  const available=wanted.filter(k=>ready(k==='worker'?'hq':'bay')&&(k!=='ranger'||ready('relay')))
  if (!available.length) return '自动补员 · 缺少建筑'
  const space=available.filter(k=>D[k].pop+frame.pop<=frame.cap)
  if (!space.length) return '自动补员 · 人口不足'
  if (space.every(k=>D[k].cost+plan.reserve>frame.money)) return '自动补员 · 等待辉晶'
  return '自动补员 · 运行中'
}
