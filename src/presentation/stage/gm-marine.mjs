// GM drops are separate from death previews and training orders.
export class MarineControl {
  constructor(panel,deploy,options) {
    const row=document.createElement('section')
    row.id='gm-marine'
    row.setAttribute('aria-label','单位投放')
    row.innerHTML=`<style>
#gm-marine{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px}
#gm-marine button{flex:auto;padding:6px 3px;border:1px solid #618197;background:#263f50;color:#d7ecf6}
#gm-marine #gm-firebat-blue{flex-basis:100%}
#gm-marine #gm-marine-red{border-color:#a26c59;background:#543831;color:#ffdfcf}
#gm-marine button:hover:enabled{filter:brightness(1.24)}
#gm-marine button:disabled{cursor:default;opacity:.5}
</style>
<button type="button" id="gm-marine-blue" disabled title="在镜头中央的可见空地投放并选中己方机枪兵，开始演练">投放机枪兵（持盾）</button>
<button type="button" id="gm-marine-red" disabled title="在镜头中央偏左上投放敌方机枪兵，本局真实交战">投放红队陪练</button>
<button type="button" id="gm-firebat-blue" disabled title="在镜头中央的可见空地投放并选中一名己方火蝠，沿用当前外观设置">投放己方火蝠</button>`
    this.buttons=row.querySelectorAll('button')
    row.querySelector('#gm-marine-blue').addEventListener('click',()=>deploy(0),options)
    row.querySelector('#gm-marine-red').addEventListener('click',()=>deploy(1),options)
    row.querySelector('#gm-firebat-blue').addEventListener('click',()=>deploy(0,'firebat'),options)
    panel.querySelector('header').after(row)
  }
  render(view) {
    for(const button of this.buttons) button.disabled=!!view.modal
  }
}
