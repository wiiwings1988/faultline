import {cameraControls,resize} from './camera.mjs'
import {pressed,teamButtons} from './panel.mjs'
import {createMotionStage} from './motion-stage.mjs'

const icon=(action,label,path)=>'<button data-action="'+action+'" aria-label="'+label+'" title="'+label+'"><svg viewBox="0 0 24 24"><path d="'+path+'"/></svg></button>'
const driveSwitch=`<div class="switch motion-drive" role="group" aria-label="动作来源" hidden>
  <button data-drive="native" title="使用模型内置片段 (M)">原动作</button>
  <button data-drive="original" title="上一版步态试验，保留本作持枪动作">局部映射</button>
  <button data-drive="full" title="用本地参考驱动本作骨架 (M)">全身重绑</button>
</div>`
const side=(title,source,extra='')=>'<div><strong>'+title+'</strong><small>'+source+'</small>'+extra+'<span><b>0.00</b> / <i>—</i> s</span></div>'
const markup=`
<div class="motion-heading">
  <button class="motion-back" title="返回模型 (Esc)" autofocus><svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg>返回模型</button>
  <h2 id="motion-title"><span>机枪兵</span>动作对照</h2>
  <div class="switch motion-layout" role="group" aria-label="显示与同步方式">
    <button data-action="solo" title="独看本作或显示并排对照 (D)">独看 A3</button>
    <button data-guard="on" title="装上 11 的盾座和盾板 (S)" hidden>带盾</button>
    <button data-guard="off" title="卸下 11 的盾座和盾板 (S)" hidden>卸盾</button>
    <button data-sync="seconds" title="两边以各自的原始节奏播放，共用所选倍率">原速同秒</button>
    <button data-sync="phase" title="按较长片段的时长同步两边的动作百分比">同进度</button>
  </div>
</div>
<div class="motion-sources">
  ${side('星际争霸 II','本地参考')}${side('本作 A3','战场低模',driveSwitch+
    '<div class="team-swatches" role="group" aria-label="机枪兵 11 队色" hidden>'+teamButtons+'</div>')}
</div>
<div class="motion-stage"></div>
<div class="motion-status" role="status"></div>
<div class="motion-desk">
  <div class="motion-time">
    ${icon('zero','归零 (Home)','M5 5v14M19 5 8 12l11 7z')}
    ${icon('prev','上一帧  1/30 秒 (←)','M6 5v14M18 5l-8 7 8 7')}
    ${icon('toggle','暂停或播放 (空格)','M7 5v14M17 5v14')}
    ${icon('next','下一帧  1/30 秒 (→)','M18 5v14M6 5l8 7-8 7')}
    <input type="range" min="0" max="10000" step="1" value="0" aria-label="动作进度">
    <div class="switch" role="group" aria-label="播放速度">
      <button data-rate="0.25">0.25×</button><button data-rate="0.5">0.5×</button><button data-rate="1">1×</button>
    </div>
  </div>
  <div class="motion-bar">
    <div class="switch motion-tracks" role="group" aria-label="动作片段"></div>
    <span>拖动旋转　滚轮缩放　双击复位</span>
    <button class="motion-bones" data-action="bones" title="关节叠层 (B) · 左肢青色，右肢金色"><svg viewBox="0 0 24 24"><circle cx="12" cy="4" r="2"/><path d="M12 6v8m-8-2 4-4h8l4 4M6 21l2-5 4-2 4 2 2 5"/></svg>骨架</button>
    <div class="switch motion-views" role="group" aria-label="镜头角度">
      <button data-view="front">正面</button><button data-view="side">侧面</button>
      <button data-view="field" title="战场视角 (V)">战场</button>
      ${icon('reset','恢复默认视角 (0)','M4 10a8.5 8.5 0 1 1 .6 7M4 5v5h5M12 9v6m-3-3h6')}
    </div>
  </div>
</div>`

export function createMotion(bytes,onReturn,onTeam11){
  const dialog=document.createElement('dialog')
  dialog.className='motion-view'
  dialog.setAttribute('aria-labelledby','motion-title')
  dialog.innerHTML=markup
  document.body.append(dialog)
  const find=selector=>dialog.querySelector(selector)
  const host=find('.motion-stage'),status=find('.motion-status'),tracks=find('.motion-tracks')
  const clocks=dialog.querySelectorAll('.motion-sources b'),durations=dialog.querySelectorAll('.motion-sources i')
  const slider=find('input'),play=find('[data-action="toggle"]'),playIcon=play.querySelector('path')
  const drive=find('.motion-drive')
  const s={id:'marine',clip:1,zoom:1,spin:false,drive:'full',solo:false}
  let stage,loadId=0,last=0,dirty=true,time=0,playing=true,rate=.5,sync='phase',view=''
  function activeDrive(){
    if(s.id==='marine11')return 'full'
    return s.clip===1?s.drive:s.clip>1&&s.drive==='full'?'full':'native'
  }
  const rightDuration=()=>activeDrive()==='native'?stage.clips[s.clip].right:stage.clips[s.clip].left
  const duration=()=>s.solo?rightDuration():Math.max(stage.clips[s.clip].left,rightDuration())
  const independent=()=>!s.solo&&sync==='seconds'&&s.clip<2
  function refresh(){
    dirty=true
    const settings={track:s.clip,rate,sync,view,drive:activeDrive(),guard:s.bare?'off':'on',team:s.team}
    for(const key in settings){
      for(const b of dialog.querySelectorAll('[data-'+key+']'))pressed(b,b.dataset[key]===String(settings[key]))
    }
    pressed(find('.motion-bones'),s.bones)
    play.setAttribute('aria-label',playing?'暂停':'播放')
    playIcon.setAttribute('d',playing?'M7 5v14M17 5v14':'M6 4l13 8-13 8z')
  }
  const camera=cameraControls(host,s,()=>{view='';refresh()})
  function angle(name){
    if(name==='field')camera.orbit()
    else{
      const defaults=s.id==='marine11'?[.82,.18]:s.id==='marine09'?[-.96,.114]:[1.02,.2]
      s.angle=name==='front'?0:name==='side'?Math.PI/2:defaults[0]
      s.elevation=defaults[1];s.zoom=1;s.spin=false
    }
    view=name
    refresh()
  }
  host.ondblclick=()=>angle('')
  function seek(seconds,pause=true){
    time=Math.max(0,seconds)
    if(!independent())time=Math.min(duration(),time)
    if(pause)playing=false
    last=0
    refresh()
  }
  function choose(index){
    s.clip=index
    drive.hidden=s.id==='marine11'||index===0
    find('[data-drive="original"]').hidden=index!==1||s.id!=='marine'
    find('.motion-sources small').textContent=index===3?'本地参考 · 前 1.8 秒':'本地参考'
    durations[0].textContent=stage.clips[index].left.toFixed(2)
    durations[1].textContent=rightDuration().toFixed(2)
    seek(0,false)
  }
  function setDrive(mode){
    if(drive.hidden||mode===activeDrive())return
    const phase=time/duration()
    s.drive=mode
    if(mode!=='native')s.lastDrive=mode
    durations[1].textContent=rightDuration().toFixed(2)
    seek(phase*duration(),false)
  }
  function layout(solo){
    const phase=time/duration()
    s.solo=solo
    dialog.classList.toggle('solo',solo)
    const label=s.id==='marine11'?'11':s.id==='marine09'?'09':'A3'
    find('[data-action="solo"]').textContent=solo?'并排对照':'独看 '+label
    find('#motion-title').innerHTML=s.id==='marine11'?'<span>机枪兵 11</span>SC2 动画':
      '<span>机枪兵</span>'+(solo?'动作试放':'动作对照')
    stage.canvas.setAttribute('aria-label',solo?label+' 机枪兵动作试放':'左侧为本地参考，右侧为 '+label+' 机枪兵')
    seek(phase*duration(),false)
    fit()
  }
  function step(direction){
    const current=independent()?time:Math.min(time,duration())
    seek(current+direction/30)
  }
  const actions={
    bones(){s.bones=!s.bones;refresh()},
    shield(){s.bare=!s.bare;refresh()},
    drive:()=>setDrive(activeDrive()!=='native'?'native':s.clip===1?s.lastDrive:'full'),
    solo:()=>layout(!s.solo),
    toggle(){playing=!playing;last=0;refresh()},
    prev:()=>step(-1),next:()=>step(1),zero:()=>seek(0,false),reset:()=>angle(''),
    field:()=>angle('field'),spin:camera.spin,zoomIn:camera.zoomIn,zoomOut:camera.zoomOut
  }
  find('.motion-back').onclick=()=>dialog.close()
  dialog.onclick=event=>{
    const button=event.target.closest('button')
    if(!stage||!button)return
    const data=button.dataset
    if(data.action)actions[data.action]()
    if(s.id==='marine11'&&data.team!==undefined&&+data.team!==s.team){
      s.team=+data.team
      stage.setTeam(s.team)
      onTeam11?.(s.team)
      refresh()
    }
    if(s.id==='marine11'&&data.guard){s.bare=data.guard==='off';refresh()}
    if(data.drive)setDrive(data.drive)
    if(data.track!==undefined)choose(+data.track)
    if(data.view)angle(data.view)
    if(data.rate){rate=+data.rate;last=0;refresh()}
    if(s.id!=='marine11'&&data.sync&&data.sync!==sync){
      if(independent()&&time>duration())time%=duration()
      sync=data.sync
      refresh()
    }
  }
  slider.oninput=()=>seek(Number(slider.value)/10000*duration())
  dialog.onkeydown=event=>{
    if(!stage||event.altKey||event.metaKey||event.ctrlKey)return
    const key=event.key.toLowerCase()
    const bindings={' ':'toggle',home:'zero',arrowleft:'prev',arrowright:'next',
      '0':'reset',v:'field',b:'bones',d:'solo',r:'spin','+':'zoomIn','=':'zoomIn','-':'zoomOut'}
    if(s.id==='marine11')bindings.s='shield'
    else bindings.m='drive'
    if(/^[1-4]$/.test(key)){
      if(!event.repeat)choose(+key-1)
    }else if(Object.hasOwn(bindings,key)){
      if(!event.repeat||key.startsWith('arrow'))actions[bindings[key]]()
    }else return
    event.preventDefault()
  }
  function dispose(){
    stage?.dispose()
    stage=null
    host.replaceChildren()
  }
  function failure(error){
    console.error(error)
    status.hidden=false
    status.textContent='无法展示机枪兵动作对照\n'+(error?.message||String(error))
    dispose()
    lock(true)
  }
  function lock(value){
    for(const el of dialog.querySelectorAll('button:not(.motion-back),input'))el.disabled=value
  }
  function fit(){
    if(!stage||!dialog.open)return
    try{resize(stage,s);dirty=true}catch(error){failure(error)}
  }
  const observer=new ResizeObserver(fit)
  document.addEventListener('visibilitychange',()=>{last=0})
  dialog.onclose=()=>{
    loadId++
    observer.disconnect()
    dispose()
    if(location.hash==='#'+s.id+'-motion')location.replace('#'+s.id)
    onReturn()
  }
  async function show(id='marine',level='high',team=0){
    if(dialog.open)return
    s.id=id
    const nine=id==='marine09',eleven=id==='marine11'
    s.team=eleven?team:0
    find('.team-swatches').hidden=!eleven
    s.bare=false
    dialog.classList.toggle('motion-11',eleven)
    for(const b of dialog.querySelectorAll('[data-guard]'))b.hidden=!eleven
    for(const b of dialog.querySelectorAll('[data-sync]'))b.hidden=eleven
    find('.motion-layout').setAttribute('aria-label',eleven?'显示方式和左臂护盾':'显示与同步方式')
    find('.motion-sources>div+div strong').textContent=eleven?'机枪兵 11':nine?'机枪兵 09':'本作 A3'
    find('[data-drive="native"]').textContent=nine?'自制动作':'原动作'
    find('[data-drive="full"]').textContent=nine?'原版驱动':'全身重绑'
    const token=++loadId
    drive.hidden=true
    for(const label of [...clocks,...durations])label.textContent='—'
    slider.value='0'
    slider.style.setProperty('--v','0%')
    tracks.replaceChildren()
    status.textContent='正在装载两组动作…'
    status.hidden=false
    lock(true)
    dialog.showModal()
    if(location.hash!=='#'+id+'-motion')location.replace('#'+id+'-motion')
    try{
      const params=new URLSearchParams(location.search)
      const full=eleven||nine||params.get('rig')==='full'
      const quality=eleven?'high':nine?(level==='high'?'high':'low'):full?'high':'low'
      const next=await createMotionStage(bytes,quality,id)
      if(token!==loadId||!dialog.open){next.dispose();return}
      stage=next
      if(eleven)stage.setTeam(s.team)
      host.append(stage.canvas,stage.guides.canvas)
      for(const [i,clip] of stage.clips.entries()){
        const button=document.createElement('button')
        button.dataset.track=i
        button.innerHTML='<kbd>'+(i+1)+'</kbd>'
        button.append(i===1?'持枪跑动':i===3?'中弹倒地':clip.name)
        tracks.append(button)
      }
      rate=full?1:.5;playing=true;sync='phase';s.bones=false
      s.lastDrive=s.drive=!full&&params.get('gait')==='original'?'original':'full'
      find('.motion-sources>div+div small').textContent=eleven?'高模 · SC2 动画':
        quality==='high'?(nine?'高模':'08 高模'):'战场低模'
      const requested=full?params.get('clip'):null
      choose(requested==='fall'?3:requested==='shot'?2:eleven&&requested==='stand'?0:1)
      layout(nine?params.get('view')==='solo':full&&params.get('view')!=='pair')
      angle('')
      lock(false)
      status.hidden=true
      observer.observe(host)
      fit()
    }catch(error){if(token===loadId&&dialog.open)failure(error)}
  }
  function draw(now){
    if(!stage||(!playing&&!dirty&&!s.spin))return
    try{
      const dt=last?Math.min(.1,(now-last)/1000):0
      last=now
      if(s.spin)s.angle+=dt*.43
      const clip=s.clip,span=duration(),length=stage.clips[clip]
      if(playing){
        time+=dt*rate
        // Let both bodies settle on the floor for a beat at every speed.
        if(!independent())time%=span+(clip===3 ? .55*rate : 0)
      }
      const at=seconds=>time<=seconds?time:time%seconds
      const position=independent()?at(span):Math.min(span,time)
      const phase=position/span
      const sample=seconds=>s.solo||sync==='phase'?phase*seconds:independent()?at(seconds):Math.min(position,seconds)
      const left=sample(length.left),right=sample(rightDuration())
      stage.draw({clip,left,right,drive:activeDrive(),bare:s.bare,solo:s.solo,bones:s.bones,
        angle:s.angle,elevation:s.elevation,zoom:s.zoom})
      clocks[0].textContent=left.toFixed(2)
      clocks[1].textContent=right.toFixed(2)
      slider.value=String(Math.round(phase*10000))
      slider.style.setProperty('--v',100*phase+'%')
      slider.setAttribute('aria-valuetext',Math.round(phase*100)+'%')
      dirty=false
    }catch(error){failure(error)}
  }
  return {show,draw,get open(){return dialog.open}}
}
