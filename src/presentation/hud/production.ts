import {D, type Entity, type Kind, type Sc2Race} from '../../domain/shared.ts'
import {isSc2ProtossKind, isSc2ZergKind} from '../../units/sc2-terran.ts'
import type {ConsoleView as HudView} from '../console.ts'
import {key,reason,tile} from './controls.ts'
import {icon,unitName} from './icons.ts'
import {glyph} from './glyphs.ts'
import {stepper,priority,planControls,renderPlan} from './dispatch.ts'

const percent=(p:number)=>Math.min(100,Math.floor(100*p))+'%'
const operating=(e:Entity)=>(e.build??1)>=1

/** The pane lists the actual orders on each producer. Only the simulation picks the shortest queue. */
export class ProductionPanel {
  private panel:HTMLElement
  private dock:HTMLElement
  private strip:HTMLElement
  private structure=''
  private readings=''
  constructor(host:HTMLElement) {
    this.panel=host.querySelector('.factory-panel')!
    this.dock=host.querySelector('.factory-dock')!
    this.strip=host.querySelector('.quick-queue')!
  }
  render({production,frame,plan,scenario,skinMode,playerRace,hotkeyPreset}:HudView):void {
    if (!production) {
      if (this.structure) {
        this.structure=''
        this.strip.replaceChildren()
        this.panel.replaceChildren()
        this.dock.replaceChildren()
      }
      return
    }
    const {tab,tabs,sites,actions,quick}=production
    const hasPlan=scenario!=='sc2'
    const skin=skinMode??'custom'
    const allies=frame.entities.filter(e=>e.team===0)
    const race: Sc2Race = scenario==='sc2'
      ?(frame.playerRace??playerRace??(allies.some(e=>isSc2ZergKind(e.kind))?'zerg':allies.some(e=>isSc2ProtossKind(e.kind))?'protoss':'terran'))
      :'terran'
    const units=actions.filter(a=>a.kind && !D[a.kind].building)
    const build=actions.find(a=>a.kind && D[a.kind].building)
    const cancel=actions.find(a=>a.id==='production:cancel')
    const summary=tabs.map(k=>{
      const items=allies.filter(e=>k==='sc2_command_center'
        ?(e.kind==='sc2_command_center'||e.kind==='sc2_orbital_command'||e.kind==='sc2_planetary_fortress')
        :e.kind===k)
      return [items.filter(operating).length,items.length]
    })
    const counts=(kind:Kind)=>allies.filter(e=>e.kind===kind).length
    const queued=(kind:Kind)=>sites.reduce((sum,e)=>sum+(e.queue??[]).filter(k=>k===kind).length,0)
    const sig=JSON.stringify([race,quick,hasPlan,skin,frame.rosterMode,hotkeyPreset,tab,summary,sites.map(e=>[e.id,e.kind,e.queue,operating(e)]),
      actions.map(a=>[a.id,a.key,reason(a,frame,sites),a.kind&&counts(a.kind)])])
    if (sig!==this.structure) {
      this.structure=sig
      this.readings=''
      const tabsHtml=tabs.map((kind,i)=>{
        const [ready,total]=summary[i]
        return key('group:'+(i+1),D[kind].name,(i+1)+'　切换到'+D[kind].name,
          '<kbd>'+(i+1)+'</kbd>'+D[kind].name+'<small>'+ready+' / '+total+' 就绪</small>',kind===tab?'active':'')
      }).join('')
      const cards=units.map(a=>{
        const kind=a.kind!
        const spec=D[kind],lock=reason(a,frame,sites)
        const costBadge=spec.gas?`${spec.cost}/${spec.gas}`:String(spec.cost)
        const manual=key(a.id,a.label,a.key+'　手动加造一名　'+a.tip,
          '<i>'+icon(a.iconKey??kind,skin,frame.rosterMode)+'<kbd>'+a.key+'</kbd><small>'+costBadge+'</small></i><span><b>'+a.label+
          '</b><small></small></span>','product'+(lock?' locked':''))
        if (!hasPlan) {
          const price=spec.cost+'矿'+(spec.gas?' '+spec.gas+'气':'')
          return '<div class="product-row">'+manual+'<b>'+counts(kind)+'</b><span>'+price+'</span><span>'+spec.pop+' 人口</span></div>'
        }
        const planKind=kind as keyof typeof plan.targets
        return '<div class="product-row">'+manual+'<b>'+counts(kind)+'</b>'+stepper(planKind)+priority(planKind)+'</div>'
      }).join('')
      const list=sites.map((site,i)=>{
        const job=site.queue?.[0]
        const order=job?unitName(job,frame.rosterMode):operating(site)?'就绪':'施工'
        const icons=site.queue?.map(k=>icon(k,skin,frame.rosterMode)).join('')??''
        return key('focus:'+site.id,'选中'+D[site.kind].name+(i+1),'收起面板，选中这座'+D[site.kind].name,
          '<b>'+D[site.kind].name+' '+(i+1)+'</b><span>'+order+'</span><i>'+icons+
          '</i><small></small><div class="meter"><i></i></div>','facility')
      }).join('')
      const description=tab==='relay'?'每座增加 '+D.relay.cap+' 人口上限，解锁游隼战车。':
        tab==='turret'?'自动迎敌，射程 '+D.turret.range+'。':'建成后可以训练部队。'
      const panelTitle=race==='zerg'?'虫群孵化':race==='protoss'?'折跃调度':'生产调度'
      const backLabel=race==='zerg'?'虫群意志':race==='protoss'?'卡拉指挥':'战斗指挥'
      const workerNeed=race==='zerg'?'需要工蜂才能变异建筑':race==='protoss'?'需要探机才能折跃建筑':'需要工程车/SCV才能建造'
      const prodKey=scenario==='sc2'?'~':'B'
      const back=key('production','返回战斗',prodKey+' / Esc　收起'+panelTitle,backLabel+' <kbd>'+prodKey+'</kbd>')
      const gasCost=D[tab].gas?' '+glyph('gas')+D[tab].gas:''
      const addition=build?key(build.id,build.label,build.key+'　'+build.tip,'<kbd>'+build.key+'</kbd> '+build.label+
        '　'+glyph('ore')+D[tab].cost+gasCost,'add-site'):'<span>'+workerNeed+'</span>'
      const facilities='<div class="facilities">'+(list||'<p>尚未建造'+D[tab].name+'</p>')+'</div>'
      const cols=hasPlan
        ?'<div class="columns"><span>兵种 / 进度</span><span>现役</span><span>目标数量</span><span>优先</span></div>'
        :'<div class="columns"><span>兵种 / 进度</span><span>现役</span><span>造价</span><span>占人口</span></div>'
      this.strip.innerHTML=quick?'<header><b>'+D[tab].name+'</b><span>'+
        (cancel?'X　撤销末项':'就绪 '+sites.filter(operating).length+' / '+sites.length)+'</span></header>'+facilities:''
      this.panel.innerHTML=quick?'':'<header><b>'+panelTitle+'</b><i></i><span>手动下单</span>'+back+'</header>'+
        '<nav>'+tabsHtml+'</nav><div class="catalog">'+(cards?cols+cards:'<p>'+description+'</p>')+
        '</div><h3>'+D[tab].name+'　／　'+(units.length?'生产队列':'建筑状态')+'</h3>'+
        facilities+'<footer>'+
        (cancel?key(cancel.id,'撤销末项','X　撤销首座有订单的建筑末项。','撤销末项 <kbd>X</kbd>'):'')+
        addition+'</footer>'+(hasPlan?planControls:'')
      this.dock.innerHTML='<header>'+back+'<div class="readout">'+panelTitle+'　／　'+D[tab].name+'</div></header><nav>'+
        tabsHtml+'</nav><div class="special">'+(units.map(a=>tile(a,frame)).join('')||addition)+
        '<span>1–4 切换建筑<br>'+(quick?'松开 '+prodKey+' 返回':'Esc 返回战斗')+'</span></div>'
    }
    const values=sites.map(e=>!operating(e)?percent(e.build!):e.queue?.length?percent(e.progress??0):Math.ceil(e.hp)+' / '+D[e.kind].hp)
    const next=JSON.stringify([hasPlan?plan:null,frame.pop,frame.cap,frame.money,frame.gas,values])
    if (this.readings===next)return
    this.readings=next
    if (!quick && hasPlan) renderPlan(this.panel,plan,frame)
    this.panel.querySelectorAll<HTMLElement>('.product span small').forEach((el,i)=>{
      const a=units[i],kind=a.kind!
      const active=sites.filter(s=>s.queue?.[0]===kind)
      const waiting=queued(kind)-active.length
      const seconds=Math.ceil(D[kind].time*(1-Math.max(0,...active.map(e=>e.progress??0))))
      const lock=reason(a,frame)
      let status=lock||D[kind].time+' 秒 · '+D[kind].pop+' 人口'
      if (active.length) status='在造 '+active.length+(waiting?' · 排队 '+waiting:' · '+seconds+' 秒')
      else if (waiting) status='排队 '+waiting
      else if (hasPlan) {
        const planKind=kind as keyof typeof plan.targets
        const need=plan.targets[planKind]-counts(kind)
        const gated=lock==='需供能塔'
        if (gated) status=need>0?'已预设 · 需供能塔':lock
        else if (plan.enabled) {
          status=need<=0?(need<0?'保留现役':'已达标'):lock||
            (frame.money<D[kind].cost+plan.reserve?'为预留停产':sites.every(e=>!operating(e)||e.queue?.length)?'等待空位':'等待调度')
        }
      }
      el.textContent=status
    })
    const container=quick?this.strip:this.panel
    container.querySelectorAll('.facility').forEach((el,i)=>{
      const site=sites[i]
      el.querySelector('small')!.textContent=values[i]
      el.querySelector<HTMLElement>('.meter i')!.style.width=percent(!operating(site)?site.build!:
        site.queue?.length?(site.progress??0):site.hp/D[site.kind].hp)
    })
  }
}
