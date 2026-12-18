import {drawComms,COMMS_DURATIONS,commsMode} from '../../src/presentation/hud/comms-painter.mjs'
import {pressed} from './panel.mjs'

const modes={demo:'自动演示',idle:'待命',select:'选中',ack:'应答',fire:'开火',stim:'兴奋剂',critical:'重伤',lost:'断线'}
const markup=`
<div class="radio">
  <div class="radio-heading">
    <div><div class="index">MARINE　/　047</div><h2 id="radio-name">机枪兵通讯头像</h2></div>
    <button class="radio-back" title="返回模型 (Esc)"><svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg>返回模型</button>
  </div>
  <div class="radio-deck">
    <div class="radio-monitor">
      <div class="radio-tube"><canvas width="384" height="384" aria-label="机枪兵通讯特写"></canvas><div role="status"></div></div>
      <div class="radio-grille" aria-hidden="true"></div>
    </div>
    <div class="radio-inputs">
      <div class="radio-preview">
        <div class="radio-monitor"><div class="radio-tube"><canvas width="128" height="128" aria-hidden="true"></canvas></div></div>
        <div class="radio-scale">HUD 原寸<small>95 × 95 px</small>
          <div class="radio-team" role="group" aria-label="面罩队色">
            <button data-color="blue" aria-label="蓝队" title="蓝队"></button>
            <button data-color="red" aria-label="红队" title="红队"></button>
          </div>
        </div>
      </div>
      <nav class="radio-clips" aria-label="通讯状态">${Object.entries(modes).map(([key,name])=>`<button data-state="${key}">${name}</button>`).join('')}</nav>
    </div>
  </div>
  <div class="radio-controls">
    <button class="radio-play" title="暂停或继续（空格）"><svg viewBox="0 0 24 24"><path stroke-width="3.5"/></svg></button>
    <input type="range" min="0" max="1000" value="0" aria-label="通讯进度">
    <output></output>
  </div>
</div>`

export function createComms(onReturn){
  const dialog=document.createElement('dialog')
  dialog.className='radio-view'
  dialog.setAttribute('aria-labelledby','radio-name')
  dialog.innerHTML=markup
  document.body.append(dialog)
  const find=selector=>dialog.querySelector(selector)
  const [large,small]=Array.from(dialog.querySelectorAll('canvas'),el=>el.getContext('2d'))
  const slider=find('input'),clock=find('output'),play=find('.radio-play'),status=find('[role="status"]')
  const image=new Image(),clips=find('.radio-clips')
  let current
  let mode='demo',team='blue',time=0,last=0,playing=true,ready=false,dirty=true
  image.onload=()=>{ready=true;status.hidden=true}
  image.onerror=()=>{status.textContent='通讯头像载入失败'}
  function playback(on){
    playing=on
    dirty=true
    last=0
    play.setAttribute('aria-label',on?'暂停':'播放')
    play.querySelector('path').setAttribute('d',on?'M7 5v14M17 5v14':'M7 4l12 8-12 8z')
  }
  function choose(key){
    mode=key
    time=0
    playback(true)
    for(const button of clips.children)pressed(button,button.dataset.state===mode)
  }
  function tint(color){
    team=color
    dirty=true
    for(const button of find('.radio-team').children)pressed(button,button.dataset.color===team)
  }
  dialog.onclick=event=>{
    const button=event.target.closest('button')
    if(!button)return
    if(button.dataset.color)tint(button.dataset.color)
    if(button.dataset.state)choose(button.dataset.state)
    if(button===play)playback(!playing)
    if(button.classList.contains('radio-back'))dialog.close()
  }
  slider.oninput=()=>{
    playback(false)
    time=Number(slider.value)/1000*COMMS_DURATIONS[mode]
  }
  dialog.onkeydown=event=>{
    if(event.key===' '&&!event.altKey&&!event.metaKey&&!event.ctrlKey){
      event.preventDefault()
      if(!event.repeat)playback(!playing)
    }
  }
  dialog.onclose=()=>{
    if(location.hash==='#marine-comms')location.replace('#marine')
    onReturn()
  }
  return {
    get open(){return dialog.open},
    show(teamIndex){
      tint(teamIndex===1?'red':'blue')
      choose('demo')
      if(!ready){
        status.textContent='正在接通…'
        image.src='assets/units/marine/08/comms.webp'
      }
      dialog.showModal()
      if(location.hash!=='#marine-comms')location.replace('#marine-comms')
    },
    draw(now){
      if(!ready||(!playing&&!dirty))return
      const duration=COMMS_DURATIONS[mode]
      if(last&&playing)time=(time+Math.min(.1,(now-last)/1000))%duration
      last=now
      drawComms(large,image,{time,mode,team})
      const active=mode==='demo'?commsMode(time):null
      if(current!==active){
        current=active
        for(const button of clips.children)button.classList.toggle('on-air',button.dataset.state===active)
      }
      small.drawImage(large.canvas,0,0,128,128)
      slider.value=String(Math.round(1000*time/duration))
      slider.style.setProperty('--v',100*time/duration+'%')
      clock.value=time.toFixed(2)+' / '+duration.toFixed(2)+' s'
      dirty=false
    }
  }
}
