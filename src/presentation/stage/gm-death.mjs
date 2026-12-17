import {D} from '../../domain/shared.ts'

// Clicking a button is the only path that sends an action. Two sample
// surfaces let an artist preview organic losses before those models ship.
const actions=[
  ['死亡','impact',null,'按兵种播放普通阵亡'],
  ['烧死','fire',null,'直接变成焦炭'],
  ['爆炸','explosive','explode','爆炸和扬尘'],
  ['人体爆裂','explosive','rupture','预览肢体、头盔和武器碎片飞散'],
  ['虫壳崩解','explosive','shatter','预览镰爪、颚钳、甲壳和体液飞散']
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
#gm-unit .gm-deaths button:nth-child(n+4){grid-column:span 3}
#gm-unit #gm-death{border-color:#bb7c5e;background:linear-gradient(#734032,#47251f);color:#ffdcba;font-weight:600}
#gm-unit .gm-deaths button:hover:enabled{border-color:#f5b582;background:#804431}
#gm-unit .gm-deaths button:disabled{cursor:default;filter:grayscale(.75);opacity:.5}
</style>
<div class="gm-caption"><span>单位调试</span><output id="gm-death-target" aria-live="polite">请先选中单位</output></div>
<div class="gm-deaths"></div>`
    this.status=row.querySelector('output')
    this.buttons=actions.map(([label,cause,preview,description])=>{
      const button=document.createElement('button')
      button.type='button'
      button.id=cause==='impact'?'gm-death':'gm-death-'+(preview??cause)
      button.textContent=label
      button.title=description+'，目标将在本局阵亡'
      button.setAttribute('aria-describedby','gm-death-target')
      button.disabled=true
      button.addEventListener('click',()=>trigger(cause,preview),options)
      row.querySelector('.gm-deaths').append(button)
      return button
    })
    panel.querySelector('header').after(row)
  }
  render(view) {
    const targets=view.selection.filter(e=>e.team!==2 && e.hp>0)
    const n=targets.length, hq=targets.some(e=>e.kind==='hq')
    const subject=n && targets.every(e=>e.kind===targets[0].kind) ? D[targets[0].kind].name : '单位'
    const message=view.modal ? '返回对局后可调试' : !n ? '请先选中单位或建筑' :
      subject+' × '+n+(hq?' · 可能结束对局':' · 本局生效')
    if(this.status.textContent===message) return
    for(const button of this.buttons) button.disabled=!!view.modal || !n
    this.status.dataset.hq=String(hq)
    this.status.textContent=message
  }
}
