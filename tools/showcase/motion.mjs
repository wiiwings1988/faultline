import {referenceOnly,edition} from './catalog.mjs'
import {cameraControls,resize} from './camera.mjs'
import {pressed,teamButtons,versionSwitch} from './panel.mjs'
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
    <button data-action="solo" title="独看右侧或显示并排对照 (D)">独看 A3</button>
    <button data-guard="on" title="装上 盾座和盾板 (S)" hidden>带盾</button>
    <button data-guard="off" title="卸下 盾座和盾板 (S)" hidden>卸盾</button>
    <button data-sync="seconds" title="两边以各自的原始节奏播放，共用所选倍率">原速同秒</button>
    <button data-sync="phase" title="按较长片段的时长同步两边的动作百分比">同进度</button>
  </div>
</div>
<div class="motion-sources">
  ${side('星际争霸 II','本地参考')}${side('本作 A3','战场低模',driveSwitch+versionSwitch+
    '<div class="team-swatches" role="group" aria-label="队色" hidden>'+teamButtons+'</div>')}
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
    <div class="switch motion-feet" role="group" aria-label="靴子试装与近景" hidden>
      <button data-action="toe" aria-keyshortcuts="T" title="切换原脚与实时前掌 (T)"><kbd>T</kbd>实时前掌</button>
      <button data-action="feet" aria-keyshortcuts="F" title="切换靴子近景与全身 (F)"><kbd>F</kbd><span>靴子近景</span></button>
      <small title="角色左右前掌转角"></small>
    </div>
    <span>拖动旋转　滚轮缩放　双击复位</span>
    <button class="motion-bones" data-action="bones" title="关节叠层 (B) · 左肢青色，右肢金色"><svg viewBox="0 0 24 24"><circle cx="12" cy="4" r="2"/><path d="M12 6v8m-8-2 4-4h8l4 4M6 21l2-5 4-2 4 2 2 5"/></svg>骨架</button>
    <div class="switch motion-views" role="group" aria-label="镜头角度">
      <button data-view="front">正面</button><button data-view="side">侧面</button>
      <button data-view="field" title="战场视角 (V)">战场</button>
      ${icon('reset','恢复默认视角 (0)','M4 10a8.5 8.5 0 1 1 .6 7M4 5v5h5M12 9v6m-3-3h6')}
    </div>
  </div>
</div>`

export function createMotion(bytes,onReturn,onReviewTeam){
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
  const versions=find('.marine-version')
  const footTools=find('.motion-feet'),toe=find('[data-action="toe"]'),feet=find('[data-action="feet"]')
  const angles=footTools.querySelector('small')
  let switching=false
  const s={id:'marine',clip:1,zoom:1,spin:false,drive:'full',solo:false}
  const isB2=()=>s.id==='marine12'&&s.variant==='b2'
  const isFirebat=()=>s.id==='firebat'
  const hasToes=()=>isFirebat()||isB2()
  let stage,loadId=0,last=0,dirty=true,time=0,playing=true,rate=.5,sync='phase',view=''
  function activeDrive(){
    if(isFirebat()||referenceOnly(s.id))return 'full'
    return s.clip===1?s.drive:s.clip>1&&s.drive==='full'?'full':'native'
  }
  const rightDuration=()=>isFirebat()||activeDrive()==='native'?stage.clips[s.clip].right:stage.clips[s.clip].left
  const duration=()=>s.solo?rightDuration():Math.max(stage.clips[s.clip].left,rightDuration())
  const independent=()=>sync==='seconds'&&s.clip<2&&(!s.solo||isFirebat())
  function refresh(){
    dirty=true
    const settings={track:s.clip,rate,sync,view,drive:activeDrive(),guard:s.bare?'off':'on',team:s.team,variant:s.variant}
    for(const key in settings){
      for(const b of dialog.querySelectorAll('[data-'+key+']'))pressed(b,b.dataset[key]===String(settings[key]))
    }
    pressed(find('.motion-bones'),s.bones)
    pressed(toe,hasToes()&&s.toe)
    pressed(feet,s.feet)
    play.setAttribute('aria-label',playing?'暂停':'播放')
    playIcon.setAttribute('d',playing?'M7 5v14M17 5v14':'M6 4l13 8-13 8z')
  }
  function footControls(){
    // B keeps B2's framing and a way back to the full shot.
    footTools.hidden=!hasToes()&&!s.feet
    toe.hidden=angles.hidden=!hasToes()
    toe.title=isFirebat()?'换骨侧行走时切换原脚与实时前掌 (T)':'切换原脚与实时前掌 (T)'
    angles.title=isFirebat()?'换骨侧角色的左右前掌转角':'角色左右前掌转角'
    feet.querySelector('span').textContent=s.feet?'返回全身':'靴子近景'
  }
  const camera=cameraControls(host,s,()=>{view='';refresh()})
  function angle(name){
    s.feet=name==='feet'
    footControls()
    if(name==='field')camera.orbit()
    else{
      const defaults=s.feet?[-1.28,.14]:isFirebat()?[-.52,.18]:s.id==='marine12'?[.39,.135]:referenceOnly(s.id)?[.82,.18]:s.id==='marine09'?[-.96,.114]:[1.02,.2]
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
    drive.hidden=isFirebat()||referenceOnly(s.id)||index===0
    find('[data-drive="original"]').hidden=index!==1||s.id!=='marine'
    if(!isFirebat())find('.motion-sources small').textContent=index!==3?'本地参考':s.id==='marine12'?'本地参考 · 完整片段':'本地参考 · 前 1.8 秒'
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
  function captions(){
    const {solo,id,variant}=s,unit=edition(id,variant)
    find('.motion-sources strong').textContent=isFirebat()?'07 旧动作':'星际争霸 II'
    if(isFirebat()){
      find('.motion-sources>div+div strong').textContent='SC2 原骨架映射'
      find('[data-action="solo"]').textContent=solo?'并排对照':'独看换骨'
      find('#motion-title').innerHTML='<span>火蝠 07</span>换骨对照'
      stage?.canvas.setAttribute('aria-label',solo?'火蝠 07 原骨架映射':'两侧为火蝠 07，左侧为旧动作，右侧为 SC2 原骨架映射')
      return
    }
    const label=id==='marine'?'A3':unit.serial
    find('.motion-sources>div+div strong').textContent=id==='marine'?'本作 A3':unit.title
    find('[data-action="solo"]').textContent=solo?'并排对照':'独看 '+label
    find('#motion-title').innerHTML=referenceOnly(id)?'<span>'+unit.title+'</span>SC2 动画':
      '<span>机枪兵</span>'+(solo?'动作试放':'动作对照')
    stage?.canvas.setAttribute('aria-label',solo?label+' 机枪兵动作试放':'左侧为本地参考，右侧为 '+label+' 机枪兵')
  }
  function layout(solo){
    const phase=time/duration()
    s.solo=solo
    dialog.classList.toggle('solo',solo)
    captions()
    // Neither Firebat clock should jump when hiding or restoring the left half.
    seek(isFirebat()&&independent()?time:phase*duration(),false)
    fit()
  }
  async function changeVersion(variant){
    if(s.id!=='marine12'||switching||s.variant===variant)return
    const token=loadId
    switching=true
    lock(true)
    status.textContent='正在装载'+edition(s.id,variant).title+'…'
    status.hidden=false
    try{
      await stage.changeVersion(bytes,variant)
      if(token!==loadId||!dialog.open)return
      s.variant=variant
      footControls()
      stage.setTeam(s.team)
      captions()
      last=0
      refresh()
      lock(false)
      status.hidden=true
    }catch(error){
      if(token===loadId&&dialog.open)failure(error)
    }finally{
      if(token===loadId)switching=false
    }
  }
  function step(direction){
    const current=independent()?time:Math.min(time,duration())
    seek(current+direction/30)
  }
  const actions={
    bones(){s.bones=!s.bones;refresh()},
    shield(){s.bare=!s.bare;refresh()},
    toe(){if(hasToes()){s.toe=!s.toe;last=0;refresh()}},
    feet:()=>angle(s.feet?'':'feet'),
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
    if(data.variant)return changeVersion(data.variant)
    if(data.action)actions[data.action]()
    if((isFirebat()||referenceOnly(s.id))&&data.team!==undefined&&+data.team!==s.team){
      s.team=+data.team
      stage.setTeam(s.team)
      if(!isFirebat())onReviewTeam?.(s.team)
      refresh()
    }
    if(referenceOnly(s.id)&&data.guard){s.bare=data.guard==='off';refresh()}
    if(data.drive)setDrive(data.drive)
    if(data.track!==undefined)choose(+data.track)
    if(data.view)angle(data.view)
    if(data.rate){rate=+data.rate;last=0;refresh()}
    if(!referenceOnly(s.id)&&data.sync&&data.sync!==sync){
      if(isFirebat()){
        // Anchor the visible suit when changing clocks, including in solo.
        const anchor=s.solo?rightDuration():stage.clips[s.clip].left
        const span=independent()?anchor:duration()
        const phase=(time>span?time%span:time)/span
        sync=data.sync
        return seek(phase*(independent()?anchor:duration()),false)
      }
      if(independent()&&time>duration())time%=duration()
      sync=data.sync
      refresh()
    }
  }
  slider.oninput=()=>seek(Number(slider.value)/10000*duration())
  dialog.onkeydown=event=>{
    if(!stage||switching||event.altKey||event.metaKey||event.ctrlKey)return
    const key=event.key.toLowerCase()
    const bindings={' ':'toggle',home:'zero',arrowleft:'prev',arrowright:'next',
      '0':'reset',v:'field',b:'bones',d:'solo',r:'spin','+':'zoomIn','=':'zoomIn','-':'zoomOut'}
    if(referenceOnly(s.id))bindings.s='shield'
    else if(!isFirebat())bindings.m='drive'
    if(hasToes())bindings.t='toe'
    if(!footTools.hidden)bindings.f='feet'
    if(/^[1-4]$/.test(key)&&stage.clips[+key-1]){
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
    status.textContent=(isFirebat()?'无法展示火蝠换骨对照':'无法展示机枪兵动作对照')+'\n'+(error?.message||String(error))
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
    onReturn(s.id==='marine12'?s.variant:undefined,isFirebat()?s.team:undefined)
  }
  async function show(id='marine',level='high',team=0,variant='b',pose=null){
    if(dialog.open)return
    s.id=id
    s.variant=variant
    s.feet=s.toe=false
    footTools.hidden=true
    angles.textContent=''
    switching=false
    versions.hidden=id!=='marine12'
    const nine=id==='marine09',study=referenceOnly(id),fire=isFirebat()
    const params=new URLSearchParams(location.search)
    const full=fire||study||nine||params.get('rig')==='full'
    const quality=study?'high':fire||nine?(level==='high'?'high':'low'):full?'high':'low'
    const solo=fire||nine?params.get('view')==='solo':full&&params.get('view')!=='pair'
    s.solo=solo
    s.team=study||fire?team:0
    find('.team-swatches').hidden=!study&&!fire
    s.bare=false
    dialog.classList.toggle('motion-11',study)
    dialog.classList.toggle('motion-firebat',fire)
    dialog.classList.toggle('solo',solo)
    for(const b of dialog.querySelectorAll('[data-guard]'))b.hidden=!study
    for(const b of dialog.querySelectorAll('[data-sync]'))b.hidden=study
    find('.motion-layout').setAttribute('aria-label',study?'显示方式和左臂护盾':'显示与同步方式')
    captions()
    const model='火蝠 07 · '+(quality==='high'?'高模':'战场低模')
    find('.motion-sources small').textContent=fire?model:'本地参考'
    find('.motion-sources>div+div small').textContent=fire?model:id==='marine12'?'基础模型 · 原骨架直驱':study?'高模 · SC2 动画':
      quality==='high'?(nine?'高模':'08 高模'):'战场低模'
    find('[data-drive="native"]').textContent=nine?'自制动作':'原动作'
    find('[data-drive="full"]').textContent=nine?'原版驱动':'全身重绑'
    const token=++loadId
    drive.hidden=true
    for(const label of [...clocks,...durations])label.textContent='—'
    slider.value='0'
    slider.style.setProperty('--v','0%')
    tracks.replaceChildren()
    status.textContent=id==='marine12'?'正在装载'+edition(id,variant).title+' 和本地动作…':'正在装载两组动作…'
    status.hidden=false
    lock(true)
    dialog.showModal()
    if(location.hash!=='#'+id+'-motion')location.replace('#'+id+'-motion')
    try{
      const next=await createMotionStage(bytes,quality,id,variant)
      if(token!==loadId||!dialog.open){next.dispose();return}
      stage=next
      if(study||fire)stage.setTeam(s.team)
      host.append(stage.canvas,stage.guides.canvas)
      for(const [i,clip] of stage.clips.entries()){
        const button=document.createElement('button')
        button.dataset.track=i
        button.innerHTML='<kbd>'+(i+1)+'</kbd>'
        button.append(fire?clip.name:i===1?'持枪跑动':i===3?'中弹倒地':clip.name)
        tracks.append(button)
      }
      rate=full?1:.5;playing=true;s.bones=false
      sync=fire&&params.get('sync')!=='phase'?'seconds':'phase'
      s.toe=fire?params.get('toe')!=='0':isB2()&&params.get('toe')==='1'
      s.lastDrive=s.drive=!full&&params.get('gait')==='original'?'original':'full'
      const requested=full?params.get('clip'):null
      if(fire)choose(pose?.clip??(requested==='stand'?0:1))
      else choose(requested==='fall'?3:requested==='shot'?2:study&&requested==='stand'?0:1)
      captions()
      const cameraName=id==='marine12'||fire?params.get('camera'):null
      angle(['front','side','field'].includes(cameraName)||(hasToes()&&cameraName==='feet')?cameraName:'')
      // poseFrame uses a 60 Hz design clock, independent of browser playback.
      const frame=params.get('poseFrame')
      if(fire&&pose){
        const period=stage.clips[s.clip].left
        const t=pose.seconds>period?pose.seconds%period:pose.seconds
        seek(independent()?pose.seconds:t/period*duration())
      }else if((id==='marine12'||fire)&&/^\d{1,4}$/.test(frame??''))seek(Number(frame)/60)
      lock(false)
      status.hidden=true
      observer.observe(host)
      fit()
    }catch(error){if(token===loadId&&dialog.open)failure(error)}
  }
  function draw(now){
    if(!stage||switching||(!playing&&!dirty&&!s.spin))return
    try{
      const dt=last?Math.min(.1,(now-last)/1000):0
      last=now
      if(s.spin)s.angle+=dt*.43
      const clip=s.clip,span=duration(),length=stage.clips[clip]
      if(playing){
        time+=dt*rate
        // The 12 B desk already plays the source hold in full.
        if(!independent())time%=span+(clip===3&&s.id!=='marine12' ? .55*rate : 0)
      }
      const at=seconds=>time<=seconds?time:time%seconds
      const position=independent()?at(span):Math.min(span,time)
      const phase=position/span
      const sample=seconds=>independent()?at(seconds):s.solo||sync==='phase'?phase*seconds:Math.min(position,seconds)
      const left=sample(length.left),right=sample(rightDuration())
      const info=stage.draw({clip,left,right,drive:activeDrive(),bare:s.bare,solo:s.solo,bones:s.bones,
        feet:s.feet,toe:hasToes()&&s.toe&&(!isFirebat()||clip===1),
        angle:s.angle,elevation:s.elevation,zoom:s.zoom})
      if(hasToes()){
        const label=info?'左 '+info.L.angle.toFixed(1)+'°  右 '+info.R.angle.toFixed(1)+'°':
          !s.toe?'原脚':isFirebat()&&clip===0?'待机 · 前掌回正':'左 —  右 —'
        if(angles.textContent!==label)angles.textContent=label
      }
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
