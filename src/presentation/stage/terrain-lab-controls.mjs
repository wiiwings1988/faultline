import {industrialSets} from './environment/index.mjs'

/** The two landmarks share one match. Only the explicit entry button starts it. */
export class TerrainLabControls {
  constructor(panel,{configure,focusLab,refresh},options){
    const root=this.root=document.createElement('details')
    root.id='gm-terrain-lab'
    root.innerHTML=`<summary>地貌测试<span></span></summary>
<style>
#gm-terrain-lab{border-bottom:1px solid #556157;padding-bottom:8px;margin-bottom:10px}
#gm-terrain-lab summary{cursor:pointer;color:#d8c395;min-height:23px}
#gm-terrain-lab summary span{float:right;color:#aab7a8;font-size:11px}
#gm-terrain-lab[open] summary{margin-bottom:7px}
#gm-terrain-lab button{min-height:29px;border:1px solid #52645f;background:#253a3e;padding:4px}
#gm-terrain-lab button:hover:enabled{filter:brightness(1.18)}
#gm-terrain-lab button[aria-pressed=true],#gm-terrain-lab #gm-lab-enter{border-color:#a48c58;background:#3b3d2b;color:#f2dfa2}
#gm-lab-enter{width:100%}
#gm-lab-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;align-items:center}
#gm-lab-tools label{display:flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap}
#gm-lab-tools select{min-width:0}
#gm-lab-tools .lab-assembly{grid-column:1/-1;display:flex;align-items:center;gap:6px}
#gm-lab-assembly{flex:1}
#gm-terrain-lab p,#gm-terrain-lab output{grid-column:1/-1;margin:0;font-size:11px;line-height:1.55;color:#b8c8c0;white-space:normal;text-align:left;overflow-wrap:anywhere}
#gm-terrain-lab #gm-lab-hint{margin-bottom:7px}
#gm-terrain-lab output:not(:empty){display:block;margin-top:6px}
#gm-terrain-lab output[data-error=true]{color:#ffc3a4}
</style>
<p id="gm-lab-hint">普通地图可同局切换风貌。铺装干道与四种厂区组合仅在双区样场的工业区出现，进入样场会另开一局。</p>
<button type="button" id="gm-lab-enter">进入双区测试（新局）</button>
<div id="gm-lab-tools" hidden>
  <button type="button" data-lab-focus="tree">丛林·盘根抱石</button>
  <button type="button" data-lab-focus="road">工业·基地干道</button>
  <div class="lab-assembly"><label for="gm-lab-assembly">厂区组合</label>
    <select id="gm-lab-assembly"><option value="foundry">原厂墙与格栅</option></select>
    <button type="button" data-lab-focus="factory">定位厂区</button></div>
  <button type="button" data-lab-focus="normal">战场视距</button>
  <button type="button" data-lab-focus="near">近景</button>
  <button type="button" data-lab-scene="whitebox">坐标白盒</button>
  <button type="button" data-lab-scene="terrain">正式地貌</button>
  <label>光照<select id="gm-lab-light"><option value="day">白天</option><option value="dusk">黄昏</option><option value="cloud">阴天</option></select></label>
  <label><input type="checkbox" id="gm-lab-decor">显示装饰物</label>
  <label>天气<select id="gm-lab-weather"></select></label>
  <label><input type="checkbox" id="gm-lab-effects">天气特效</label>
  <p>定位后用「快速部署兵种」在岩脚或车道投兵。移开镜头后按视野中心投放，需有己方视野。</p>
</div>
<output aria-live="polite"></output>`
    this.enter=root.querySelector('#gm-lab-enter')
    this.hint=root.querySelector('#gm-lab-hint')
    this.tools=root.querySelector('#gm-lab-tools')
    this.badge=root.querySelector('summary span')
    this.status=root.querySelector('output')
    this.light=root.querySelector('#gm-lab-light')
    this.assembly=root.querySelector('#gm-lab-assembly')
    for(const [key,name] of Object.entries(industrialSets)){
      const option=document.createElement('option')
      option.value=key
      option.textContent=name
      this.assembly.append(option)
    }
    this.decor=root.querySelector('#gm-lab-decor')
    this.weather=root.querySelector('#gm-lab-weather')
    this.effects=root.querySelector('#gm-lab-effects')
    for(const option of panel.querySelector('#environment-weather').options){
      this.weather.append(option.cloneNode(true))
    }
    this.scenes=root.querySelectorAll('[data-lab-scene]')
    for(const button of root.querySelectorAll('[data-lab-focus]')){
      button.disabled=!focusLab
      button.addEventListener('click',()=>{focusLab(button.dataset.labFocus);refresh()},options)
    }
    const apply=patch=>{configure(patch);refresh()}
    for(const button of this.scenes){
      button.addEventListener('click',()=>apply({scene:button.dataset.labScene}),options)
    }
    this.light.addEventListener('change',()=>apply({labLight:this.light.value}),options)
    this.assembly.addEventListener('change',()=>apply({labAssembly:this.assembly.value,scene:'terrain'}),options)
    this.decor.addEventListener('change',()=>apply({labDecor:this.decor.checked}),options)
    this.weather.addEventListener('change',()=>apply({weather:this.weather.value}),options)
    this.effects.addEventListener('change',()=>apply({weatherVisible:this.effects.checked}),options)
    panel.querySelector('header').after(root)
  }
  message(text,error=false){
    this.status.textContent=text
    this.status.dataset.error=String(error)
  }
  refresh(state){
    const active=state.map==='lab'
    if(active&&this.tools.hidden)this.root.open=true
    this.hint.hidden=this.enter.hidden=active
    this.tools.hidden=!active
    this.badge.textContent=active?'同局定位与对照':'盘根抱石 · 基地干道'
    if(!active)return
    for(const button of this.scenes){
      button.setAttribute('aria-pressed',String(state.scene===button.dataset.labScene))
    }
    this.light.value=state.labLight??'day'
    this.assembly.value=state.labAssembly??'foundry'
    this.decor.checked=state.labDecor!==false
    this.weather.value=state.weather??'clear'
    this.effects.checked=state.weatherVisible!==false
  }
}
