import {D, type Kind, type Entity} from '../domain/shared.ts'
import type {Control} from './contracts.ts'

const orders: Control[] = [
  {key:'A', id:'advance', label:'攻击移动', tip:'向目标前进，沿途迎敌'},
  {key:'M', id:'move', label:'移动', tip:'直接前往目的地'},
  {key:'S', id:'stop', label:'停止', tip:'停止移动，保留正在进行的定向平推'},
  {key:'D', id:'hold', label:'坚守', tip:'原地迎敌，不追击'}
]
const cancel = {key:'X',id:'cancel',label:'撤销',tip:'取消施工或撤回队列中的末项'}
const rally = {key:'R',id:'rally',label:'集结点',tip:'设置新单位的集合位置'}
function product(key:string, kind:Kind, info:string):Control {
  const spec = D[kind]
  return {key, kind, label:spec.name, id:(spec.building?'build:':'train:')+kind,
          tip:[info,spec.cost+' 辉晶',spec.time+' 秒',spec.pop && spec.pop+' 人口'].filter(Boolean).join(' · ')}
}

// Both keyboard and HUD consume the same action list.
export function controls(selection:Entity[]):Control[] {
  const first = selection[0]
  if (!first || first.team!==0) return []
  if ((first.build??1)<1) return [cancel]
  if (first.kind==='bay' || first.kind==='hq') {
    const products = first.kind==='hq' ? [product('Q','worker','采集和建造')] :
      [product('Q','striker','近战前排'), product('W','ranger','需供能塔'), product('E','firebat','定向平推')]
    return [...products,rally,...(selection.some(e=>e.queue?.length)?[cancel]:[])]
  }
  if (D[first.kind].building) return []
  if (selection.some(e=>e.firebat)) {
    const active = selection.some(e=>e.firebat?.mode==='push')
    return [{key:'Q',id:'push',label:active?'停火':'定向平推',
             tip:active?'提前停火，避免过热':'左键确定方向，可空喷预热。右键移动时保持方向'},...orders]
  }
  if (first.kind==='worker') return [
    product('Q','relay','增加人口上限，解锁游隼'),product('W','bay','训练作战部队'),
    product('E','turret','自动迎击来敌'),product('R','hq','建立新基地'),
    {key:'G',id:'harvest',label:'采集',tip:'左键指定辉晶矿'},...orders.slice(1)]
  return orders
}
