import {ANVIL} from '../../units/anvil.ts'
import {MISSILE_PODS} from '../../units/missile-pods.ts'
import {D} from '../../domain/shared.ts'

// Nine combat death types, followed by two GM-only fragment previews.
// Clicking a button is the only path that sends an action.
const actions=[
  ['死亡','impact',null,'normal','标准枪击/近战阵亡（Normal）'],
  ['烧死','fire',null,'fire','烈焰焚烧倒地 / 碳化焦炭（Fire）'],
  ['爆炸','explosive','explode','blast','重炮破片炸飞与扬尘（Blast）'],
  ['酸液溶解','impact',null,'disintegrate','毒爆/强酸腐蚀融化（Disintegrate）'],
  ['利刃腰斩','impact',null,'eviscerate','光刃/镰爪劈斩断肢（Eviscerate）'],
  ['无声狙杀','impact',null,'silentkill','幽灵狙击闷声毙命、抑制惨叫（Silentkill）'],
  ['电击过载','impact',null,'electrocute','高能电弧麻痹倒地（Electrocute）'],
  ['吞噬残骸','impact',null,'eat','异虫吞噬残骸（Eat）'],
  ['碾压','impact',null,'squish','重物碾压致死（Squish）'],
  ['人体爆裂','explosive','rupture','blast','预览肢体、头盔和武器碎片飞散'],
  ['虫壳崩解','explosive','shatter','blast','预览镰爪、颚钳、甲壳和体液飞散']
]

export class DeathControl {
  constructor(panel,trigger,options) {
    const row=document.createElement('section')
    row.id='gm-unit'
    row.setAttribute('aria-label','单位调试')
    row.innerHTML=`<style>
#gm-unit{border-bottom:1px solid #556157;padding-bottom:10px;margin-bottom:10px}
#gm-unit .gm-caption{display:flex;align-items:center;justify-content:space-between;gap:5px;color:#d8c395}
#gm-unit #gm-death-target{color:#b8c8c0;white-space:normal}
#gm-unit #gm-death-target[data-hq=true]{color:#f3bb88}
#gm-unit .gm-deaths{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;margin-top:7px}
#gm-unit .gm-deaths button{grid-column:span 2;min-height:27px;padding:2px 4px;border:1px solid #987356;color:#f3d7ab;background:linear-gradient(#544337,#322b25)}
#gm-unit .gm-deaths button:nth-last-child(-n+2){grid-column:span 3}
#gm-unit #gm-death{border-color:#bb7c5e;background:linear-gradient(#734032,#47251f);color:#ffdcba;font-weight:600}
#gm-unit .gm-deaths button:hover:enabled{border-color:#f5b582;background:#804431}
#gm-unit .gm-deaths button:disabled{cursor:default;filter:grayscale(.75);opacity:.5}
</style>
<div class="gm-caption"><span>单位调试</span><output id="gm-death-target" aria-live="polite">请先选中单位</output></div>
<div class="gm-deaths"></div>`
    this.status=row.querySelector('output')
    this.buttons=actions.map(([label,cause,preview,deathType,description])=>{
      const button=document.createElement('button')
      button.type='button'
      button.id=deathType==='normal'?'gm-death':'gm-death-'+(preview??(deathType===cause?cause:deathType))
      button.textContent=label
      button.title=description+'，目标将在本局阵亡'
      button.setAttribute('aria-describedby','gm-death-target')
      button.disabled=true
      button.addEventListener('click',()=>trigger(cause,preview,deathType),options)
      row.querySelector('.gm-deaths').append(button)
      return button
    })
    panel.querySelector('header').after(row)
  }
  render(view) {
    const targets=view.selection.filter(e=>e.team!==2 && e.hp>0)
    const n=targets.length, hq=targets.some(e=>e.kind==='hq')
    const first=targets[0]
    const subject=n && targets.every(e=>e.kind===first.kind)
      ? first.podOpen!=null ? `${MISSILE_PODS.name} 04A` : first.anvil ? ANVIL.name : D[first.kind].name
      : '单位'
    const message=view.modal ? '返回对局后可调试' : !n ? '请先选中单位或建筑' :
      subject+' × '+n+(hq?' · 可能结束对局':' · 本局生效')
    if(this.status.textContent===message) return
    for(const button of this.buttons) button.disabled=!!view.modal || !n
    this.status.dataset.hq=String(hq)
    this.status.textContent=message
  }
}
