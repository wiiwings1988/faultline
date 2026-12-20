const markup=`<summary>死神动画<span id="gm-reaper-mode"></span></summary>
<div class="reaper-tools">
  <div class="reaper-choice" role="group" aria-label="全局死神地面动作">
    <span>全局地面动作</span>
    <button type="button" id="gm-reaper-enhanced">悬浮版 01X</button>
    <button type="button" id="gm-reaper-original">SC2 原轨</button>
  </div>
  <div id="gm-reaper-target" role="status"></div>
  <select id="gm-reaper-clip" aria-label="选择动作并立即预览" aria-describedby="gm-reaper-target"></select>
  <div class="reaper-bar">
    <input type="range" id="gm-reaper-time" aria-label="动作进度（秒）" value="0" min="0" max="1" step="any">
    <output id="gm-reaper-clock" for="gm-reaper-time" aria-live="off"></output>
  </div>
  <div class="reaper-buttons">
    <button type="button" id="gm-reaper-prev" title="后退 1/60 秒并暂停">上一帧</button>
    <button type="button" id="gm-reaper-play">播放</button>
    <button type="button" id="gm-reaper-next" title="前进 1/60 秒并暂停">下一帧</button>
    <button type="button" id="gm-reaper-replay">重播</button>
  </div>
  <div class="reaper-options">
    <select id="gm-reaper-rate" aria-label="预览速度">
      <option value="0.25">0.25×</option><option value="0.5">0.5×</option>
      <option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option>
    </select>
    <label><input type="checkbox" id="gm-reaper-loop">循环</label>
    <button type="button" id="gm-reaper-stop">恢复实战</button>
  </div>
  <div class="reaper-hint">预览期间战斗照常。恢复实战后，在兵营科技实验室研究「飞羽系统」即可永久升空并对空。研究需要星港。</div>
</div>
<style>
#gm-reaper{border-bottom:1px solid #556157;margin:0 0 11px;padding-bottom:8px}
#gm-reaper summary{cursor:pointer;min-height:23px;color:#d8c395}
#gm-reaper-mode{float:right;font-size:11px;color:#aab7a8}
#gm-reaper .reaper-tools{display:grid;gap:7px;margin:7px 0 3px}
#gm-reaper .reaper-tools>div{min-width:0}
#gm-reaper .reaper-choice,#gm-reaper .reaper-buttons,#gm-reaper .reaper-options,#gm-reaper .reaper-bar{display:grid;gap:5px;align-items:center}
#gm-reaper .reaper-choice{grid-template-columns:1.35fr 1fr 1fr}
#gm-reaper .reaper-buttons{grid-template-columns:repeat(4,minmax(0,1fr))}
#gm-reaper .reaper-bar{grid-template-columns:minmax(0,1fr) auto}
#gm-reaper .reaper-options{grid-template-columns:1fr 1fr 1.3fr}
#gm-reaper .reaper-options label{display:flex;gap:5px;align-items:center;justify-content:center;cursor:pointer}
#gm-reaper button{padding:3px 1px;min-height:28px;border:1px solid #52645f;background:#253a3e}
#gm-reaper button[aria-pressed=true],#gm-reaper #gm-reaper-play{border-color:#bea86d;color:#f8e0a7;background:#423c2b}
#gm-reaper button:hover:enabled{filter:brightness(1.23)}
#gm-reaper :disabled{cursor:default;opacity:.48}
#gm-reaper select{min-width:0}
#gm-reaper input[type=range]{height:20px;touch-action:none}
#gm-reaper-target,#gm-reaper .reaper-hint{font-size:11px;color:#b8c8c0;overflow-wrap:anywhere}
#gm-reaper-target[data-error=true]{color:#ffc3a4}
#gm-reaper .reaper-hint{color:#aab7a8}
</style>`

function text(node,value){
  if(node.textContent!==value)node.textContent=value
}
function disable(node,value){
  if(node.disabled!==value)node.disabled=value
}

// No match references or input commands. The containing GM handles Escape,
// keydown and pointer boundaries. Let keyup release held battle controls.
export class ReaperControl {
  constructor(panel,desk,options){
    this.desk=desk
    const root=this.root=document.createElement('details')
    root.id='gm-reaper'
    root.innerHTML=markup
    const el=id=>root.querySelector('#gm-reaper-'+id)
    const clip=this.clip=el('clip'),slider=this.slider=el('time')
    this.mode=el('mode');this.target=el('target');this.clock=el('clock')
    this.rate=el('rate');this.loop=el('loop');this.play=el('play');this.replay=el('replay')
    this.versions=['enhanced','original'].map(id=>{
      const button=el(id)
      button.addEventListener('click',()=>desk.setVariant(id),options)
      return {button,id}
    })
    this.transport=[slider,el('prev'),el('next'),this.play]
    const groups=new Map()
    for(const {group,key,name} of desk.clips){
      if(!groups.has(group)){
        const section=document.createElement('optgroup')
        section.label=group
        groups.set(group,section)
        clip.append(section)
      }
      groups.get(group).append(new Option(name,key))
    }
    const start=()=>desk.play(clip.value)
    clip.addEventListener('change',start,options)
    this.replay.addEventListener('click',start,options)
    this.play.addEventListener('click',()=>{
      const s=desk.status()
      if(!s.active||(!s.playing&&s.time>=s.duration))start()
      else if(s.playing)desk.pause()
      else desk.resume()
    },options)
    el('prev').addEventListener('click',()=>desk.step(-1),options)
    el('next').addEventListener('click',()=>desk.step(1),options)
    this.rate.addEventListener('change',()=>desk.setRate(Number(this.rate.value)),options)
    this.loop.addEventListener('change',()=>desk.setLoop(this.loop.checked),options)
    el('stop').addEventListener('click',()=>this.stop(),options)
    slider.addEventListener('pointerdown',event=>{
      if(event.button!==0)return
      this.scrubbing=true
      if(desk.status().playing)desk.pause()
    },options)
    slider.addEventListener('input',()=>desk.seek(slider.valueAsNumber),options)
    const release=()=>{this.scrubbing=false}
    for(const event of ['pointerup','pointercancel','lostpointercapture','change']){
      slider.addEventListener(event,release,options)
    }
    window.addEventListener('blur',release,options)
    root.addEventListener('toggle',()=>{
      if(root.open)this.render()
      else this.stop()
    },options)
    const after=panel.querySelector('#gm-marine')??panel.querySelector('header')
    after.after(root)
    this.render()
  }

  stop(){
    this.scrubbing=false
    const s=this.desk.status()
    if(s.active||s.error)this.desk.stop()
  }
  close(){
    this.root.open=false
    this.stop()
  }

  render(){
    const s=this.desk.status()
    const enhanced=s.variant==='enhanced'
    text(this.mode,(enhanced?'悬浮版':'SC2 原轨')+(s.active?' · 预览中':''))
    text(this.clip.querySelector('option[value="Walk"]'),enhanced?'贴地悬浮 · 起浮至收势':'地面移动 · 原轨')
    text(this.clip.querySelector('option[value="vault"]'),enhanced?'短时展翼 · '+this.desk.previewSpan+' 单位示例':'越崖全程 · 原轨')
    if(!this.root.open)return
    for(const {button,id} of this.versions){
      const pressed=String(s.variant===id)
      if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed)
    }
    const enabled=s.skin==='custom'&&s.count>0
    const ready=enabled&&s.active&&!s.loading&&!s.error
    const status=s.skin!=='custom'?'请在兵种版本中选择「新做兵种优先」。':
      !s.count?'选中己方死神，或用上方按钮投放一名。':
      s.error?String(s.error.message??s.error):
      s.loading?'正在载入动画…':
      '已选 '+s.count+' 名死神 · '+(s.active?(s.playing?'预览中':'已暂停'):'实战 · '+(s.liveName||'选动作即可预览'))
    text(this.target,status)
    const error=String(enabled&&!!s.error)
    if(this.target.dataset.error!==error)this.target.dataset.error=error
    if(s.key&&this.clip.value!==s.key)this.clip.value=s.key
    disable(this.clip,!enabled)
    disable(this.replay,!ready)
    for(const control of this.transport)disable(control,!enabled||s.loading)
    text(this.play,!ready?'播放':s.playing?'暂停':s.time>=s.duration?'重播':'继续')
    if(this.rate.value!==String(s.rate))this.rate.value=String(s.rate)
    if(this.loop.checked!==s.loop)this.loop.checked=s.loop
    if(!enabled||s.loading||s.error)this.scrubbing=false
    if(!this.scrubbing){
      const cap=String(s.duration||1)
      if(this.slider.max!==cap)this.slider.max=cap
      const time=ready?s.time:0
      if(this.slider.valueAsNumber!==time)this.slider.value=String(time)
    }
    const t=this.scrubbing?this.slider.valueAsNumber:ready?s.time:0
    text(this.clock,t.toFixed(3)+' / '+(s.duration||0).toFixed(3)+' 秒')
  }
}
