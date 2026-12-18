// Explicitly separate the two GM drops from death previews and training orders.
export class MarineControl {
  constructor(panel,deploy,options) {
    const row=document.createElement('section')
    row.id='gm-marine'
    row.setAttribute('aria-label','机枪兵演练')
    row.innerHTML=`<style>
#gm-marine{display:flex;gap:5px;margin-bottom:10px}
#gm-marine button{flex:auto;padding:6px 3px;border:1px solid #618197;background:#263f50;color:#d7ecf6}
#gm-marine #gm-marine-red{border-color:#a26c59;background:#543831;color:#ffdfcf}
#gm-marine button:hover:enabled{filter:brightness(1.24)}
#gm-marine button:disabled{cursor:default;opacity:.5}
</style>
<button type="button" id="gm-marine-blue" disabled title="在镜头中央的可见空地投放并选中己方机枪兵，开始演练">投放机枪兵（持盾）</button>
<button type="button" id="gm-marine-red" disabled title="在镜头中央偏左上投放敌方机枪兵，本局真实交战">投放红队陪练</button>`
    this.buttons=row.querySelectorAll('button')
    this.buttons.forEach((button,team)=>button.addEventListener('click',()=>deploy(team),options))
    panel.querySelector('header').after(row)
  }
  render(view) {
    for(const button of this.buttons) button.disabled=!!view.modal
  }
}
