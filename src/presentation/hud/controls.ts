import {D, type Frame} from '../../domain/shared.ts'
import type {Control,HudView} from '../../application/contracts.ts'
import {icon} from './icons.ts'
import {glyph} from './glyphs.ts'
import {secondsToFull} from '../firebat-heat.ts'

export function key(id:string,name:string,tip:string,content:string,style='',disabled=false):string {
  return '<button data-action="'+id+'" aria-label="'+name+'" data-tip="'+tip+'" class="'+style+'"'+
    (disabled?' disabled':'')+'>'+content+'</button>'
}

export function reason(a:Control,frame:Frame):string {
  if (!a.kind) return ''
  if (a.kind==='ranger' && !frame.entities.some(e=>e.team===0 && e.kind==='relay' && (e.build??1)>=1)) return '需供能塔'
  const d=D[a.kind]
  if (frame.pop+d.pop>frame.cap && d.pop) return '人口不足'
  return d.cost>frame.money?'辉晶不足':''
}

export function tile(a:Control,frame:Frame,active=false):string {
  const lock=reason(a,frame)
  const title=a.key+'　'+a.label+'　'+a.tip+(lock?'　'+lock:'')
  const price=a.kind?'<small>'+D[a.kind].cost+'</small>':''
  const picture=icon(a.kind??a.id)||glyph(a.kind??a.id)
  return key(a.id,a.label,title,'<i>'+picture+'<kbd>'+a.key+'</kbd>'+price+'</i><span>'+a.label+'</span>',
    'tile'+(lock?' locked':'')+(active?' active':''))
}

const orders=[
  ['move','M','移动'],['stop','S','停止'],['advance','A','攻击移动'],
  ['hold','D','坚守'],['army','F2','全军'],['workers','F3','采掘车'],
  ['firebat','F1','火蝠'],['bay','F4','铸造厂'],['clear','Esc','取消瞄准']
]

export class CommandDeck {
  private signature=''
  private root:HTMLElement
  private heatClock:HTMLElement|null=null
  constructor(root:HTMLElement) { this.root=root }

  // Keep the command buttons mounted while the countdown is changing.
  private showTime(bats:HudView['selection']):void {
    if (!this.heatClock) return
    const times=bats.flatMap(e=>e.firebat?.mode==='push' ? [secondsToFull(e.firebat.heat)] : [])
    if (!times.length) return
    const first=Math.min(...times),last=Math.max(...times)
    const text=first===last ? '距满热 '+first.toFixed(1)+' 秒'
      : '距满热 '+first.toFixed(1)+'–'+last.toFixed(1)+' 秒'
    if (this.heatClock.textContent!==text) this.heatClock.textContent=text
  }

  render({actions,mode,frame,selection}:HudView,status:string):void {
    const bats=selection.filter(e=>e.firebat)
    const vent=!!bats.length && bats.every(e=>e.firebat?.mode==='vent')
    const next=[mode,vent,status,...actions.map(a=>[a.id,a.label,reason(a,frame)])].join()
    if (next===this.signature)return this.showTime(bats)
    this.signature=next
    const choices=actions.filter(a=>a.kind||a.id==='push'||a.id==='rally')
    let special=choices.map(a=>tile(a,frame,mode===a.id)).join('')
    const ability=choices.find(a=>a.id==='push')
    if (ability) {
      const title=vent?'强制散热':ability.label==='停火'?'平推中 · Q 停火':'定向平推 · Q'
      const hint=ability.label==='停火' ? '<span data-heat-clock></span>' : '<span>Q 停火　满热强制散热</span>'
      special+='<div class="hud-guide"><b>'+title+'</b><span>左键锁向　右键移动</span>'+hint+'</div>'
    } else if (!choices.length) {
      special='<div class="hud-guide"><b>战斗指挥</b><span>'+(actions.length?'右键下令　Shift 追加':'点选或框选己方部队')+'</span></div>'
    }
    const keys=orders.map(([id,k,label],index)=>{
      let a=actions.find(item=>item.id===id)
      if (index===2 && !a) a=actions.find(item=>item.id==='harvest')
      if (index===8 && !mode) a=actions.find(item=>item.id==='cancel')
      const action=a?.id??id,letter=a?.key??k,title=a?.label??label
      const disabled=!a&&(index<4||id==='clear'&&!mode)
      return key(action,title,letter+'　'+title+(a?'　'+a.tip:''),
        '<i>'+(icon(action==='workers'?'worker':action)||glyph(action))+'</i><kbd>'+letter+'</kbd>',
        'order'+(a?.id===mode?' active':''),disabled)
    }).join('')
    const hint=actions.find(a=>a.id===mode)?.label
    const line=hint?hint+'　左键指定 · 右键取消':status||'战斗指挥　／　数字键选编队'
    this.root.innerHTML='<div class="functions"><div class="special">'+special+'</div><nav>'+
      key('production','生产调度','轻按 B 打开生产面板，按住 B 临时加造','生产调度 <kbd>B</kbd>')+
      key('hq','返回中枢','空格　返回指挥中枢','中枢 <kbd>空格</kbd>')+'</nav><div class="readout">'+line+
      '</div></div><div class="orders">'+keys+'</div>'
    this.heatClock=this.root.querySelector<HTMLElement>('[data-heat-clock]')
    this.showTime(bats)
  }
}
