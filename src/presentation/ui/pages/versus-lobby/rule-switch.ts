import type {MatchRules} from '../../../../domain/shared.ts'
import type {UIServices} from '../../types.ts'

export const ruleMarkup = `
  <div class="vs-rules" role="group" aria-label="对战规则">
    <label for="vs-preset">对战规则</label>
    <div class="vs-rule-rail">
      <div class="vs-rule-track">
        <i class="vs-rule-thumb"></i>
        <span aria-hidden="true">魔兽</span>
        <span aria-hidden="true">星际</span>
        <input type="range" id="vs-preset" min="0" max="1" step="1" data-match-rules>
      </div>
    </div>
    <button type="button" class="vs-special-rule" hidden></button>
    <button type="button" class="vs-rule-help" aria-label="查看对战规则" aria-haspopup="dialog" aria-expanded="false" aria-controls="vs-rule-card">?</button>
    <section id="vs-rule-card" role="dialog" aria-labelledby="vs-rule-caption" tabindex="-1" hidden>
      <div class="vs-rule-sheet vs-frame v19-plate-box">
        <header><h3 id="vs-rule-caption">对战规则</h3><span>七族可选，双方共用同一套规则</span><button type="button" class="v19-btn" aria-label="关闭规则说明">×</button></header>
        <table>
          <thead><tr><th scope="col">对比项</th><th scope="col">魔兽</th><th scope="col">星际</th></tr></thead>
          <tbody>
            <tr><th scope="row">人口上限</th><td>100</td><td>200</td></tr>
            <tr><th scope="row">采集资源</th><td>黄金、木材</td><td>晶矿、瓦斯</td></tr>
            <tr><th scope="row">英雄与装备</th><td>开启</td><td>关闭</td></tr>
            <tr><th scope="row">野怪与掉落</th><td>开启</td><td>关闭</td></tr>
            <tr><th scope="row">维护费</th><td>按人口分档</td><td>无</td></tr>
          </tbody>
        </table>
        <div class="vs-upkeep">
          <h4>魔兽 · 采金到账比例<small>按已出场人口计算</small></h4>
          <p><span>0–50 人 <b>100%</b></span><span>51–80 人 <b>70%</b></span><span>81–100 人 <b>40%</b></span></p>
        </div>
        <button type="button" class="vs-training" hidden>使用星际三族训练开局</button>
      </div>
    </section>
  </div>`

// A drag previews a choice locally. Only a committed change is forwarded to
// the room. Keep the help available even when the host owns the slider.
export class RuleSwitch {
  private readonly group: HTMLElement
  private readonly input: HTMLInputElement
  private readonly rail: HTMLElement
  private readonly special: HTMLButtonElement
  private readonly help: HTMLButtonElement
  private readonly card: HTMLElement
  private readonly training: HTMLButtonElement
  private pinned=false
  private timer=0
  private editing=false

  constructor(root:HTMLElement, signal:AbortSignal, select:(value:MatchRules|'training')=>void,
              private readonly sound:UIServices['playSound']){
    const group=this.group=root.querySelector<HTMLElement>('.vs-rules')!
    const input=this.input=group.querySelector<HTMLInputElement>('[data-match-rules]')!
    this.rail=group.querySelector<HTMLElement>('.vs-rule-rail')!
    this.special=group.querySelector<HTMLButtonElement>('.vs-special-rule')!
    const help=this.help=group.querySelector<HTMLButtonElement>('.vs-rule-help')!
    const card=this.card=group.querySelector<HTMLElement>('#vs-rule-card')!
    this.training=group.querySelector<HTMLButtonElement>('.vs-training')!
    const close=card.querySelector<HTMLButtonElement>('header button')!
    const hover=(e:PointerEvent)=>{ if(e.pointerType!=='touch')this.show() }
    const leave=()=>{
      window.clearTimeout(this.timer)
      if(!this.pinned)this.timer=window.setTimeout(()=>this.hide(),180)
    }
    help.onpointerenter=hover
    help.onpointerleave=leave
    help.onfocus=()=>{if(help.matches(':focus-visible'))this.show()}
    help.onclick=()=>{
      if(this.pinned){this.sound('close');this.hide()}
      else{this.sound('click');this.show();this.pinned=true}
    }
    card.onpointerenter=()=>window.clearTimeout(this.timer)
    card.onpointerleave=leave
    close.onclick=()=>this.hide(true)
    group.addEventListener('focusout',e=>{if(!group.contains(e.relatedTarget as Node|null))this.hide()},{signal})
    document.addEventListener('pointerdown',e=>{
      if(!group.contains(e.target as Node))this.hide()
    },{signal,capture:true})
    signal.addEventListener('abort',()=>window.clearTimeout(this.timer),{once:true})
    const value=()=>input.value==='0'?'warcraft':'starcraft'
    input.oninput=()=>{this.editing=true;this.paint(value())}
    input.onchange=()=>{
      this.editing=false
      if(!input.disabled)select(value())
    }
    // If the pointer returns to the starting stop there is no change event.
    input.onpointerup=input.onpointercancel=input.onblur=()=>{this.editing=false}
    this.training.onclick=()=>{
      if(this.training.hidden||input.disabled)return
      this.hide()
      select('training')
      this.special.focus({preventScroll:true})
    }
    this.special.onclick=()=>{
      if(this.special.disabled)return
      select('starcraft')
      input.focus({preventScroll:true})
    }
  }

  get open(){return !this.card.hidden}
  private show(){
    window.clearTimeout(this.timer)
    this.card.hidden=false
    this.help.setAttribute('aria-expanded','true')
  }
  hide(restore=false){
    window.clearTimeout(this.timer)
    if(restore&&this.open)this.sound('close')
    if(restore && this.card.contains(document.activeElement))this.help.focus({preventScroll:true})
    this.card.hidden=true
    this.help.setAttribute('aria-expanded','false')
    this.pinned=false
  }
  private paint(value:MatchRules|'training'|'scripted'){
    this.group.dataset.rule=value
    this.input.setAttribute('aria-valuetext',value==='warcraft'?'魔兽':'星际')
  }
  sync(value:MatchRules|undefined,locked:boolean,scripted:boolean,allowTraining:boolean){
    const mode=scripted?'scripted':value??'training'
    const special=mode==='scripted'||mode==='training'
    this.rail.hidden=special
    this.special.hidden=!special
    this.special.disabled=locked||scripted
    this.special.textContent=scripted?'由地图脚本决定':this.special.disabled?'训练开局':'训练开局 · 切回星际'
    this.training.hidden=!allowTraining||special||locked
    this.input.disabled=locked||special
    this.help.hidden=scripted
    if(scripted)this.hide()
    if(this.editing && !this.input.disabled)return
    this.editing=false
    this.input.value=mode==='warcraft'?'0':'1'
    this.paint(mode)
  }
}
