import {units} from './catalog.mjs'
import {mount,identity,reflect,byId} from './panel.mjs'
import {cameraControls,resetCamera,resize} from './camera.mjs'
import {createStage} from './studio.mjs'
import {createComms} from './comms.mjs'

export async function showcase(bytes){
  mount()
  const s={id:'marine',clip:0,level:'high',field:false,team:0,phase:0,stride:0,classic:false,
    rate:1,spin:false,time:0,playing:true,effects:true,tour:false,reference:false}
  const host=byId('stage'),status=byId('status'),slider=document.querySelector('.clipinfo input')
  let stage,loadId=0,dirty=true,last=0,frames=0,start=0,cycles=0,prior='high'
  const refresh=()=>{reflect(s,stage);dirty=true}
  const fit=()=>{if(stage)resize(stage,s);dirty=true}
  const clipInfo=()=>units[s.id].clips[s.clip]
  function error(e){
    console.error(e)
    status.hidden=false
    status.classList.add('error')
    status.textContent='无法展示'+units[s.id].title+' · '+e.message
  }
  async function load(){
    const token=++loadId
    stage?.dispose();stage=null
    host.replaceChildren()
    status.textContent='正在装载'+units[s.id].title+'…'
    status.hidden=false
    status.classList.remove('error')
    refresh()
    try{
      const buffer=await bytes(s.id,s.level)
      if(token!==loadId)return
      const next=await createStage({...s},buffer)
      if(token!==loadId){next.dispose();return}
      stage=next
      host.append(stage.canvas)
      if(stage.overlay)host.append(stage.overlay)
      stage.canvas.addEventListener('webglcontextlost',event=>{
        if(stage!==next)return
        event.preventDefault()
        error(Error('图形上下文已中断，正在恢复'))
      })
      stage.canvas.addEventListener('webglcontextrestored',()=>{if(stage===next)load()})
      start=frames=last=0
      refresh();fit()
      status.hidden=true
    }catch(e){if(token===loadId)error(e)}
  }
  function change(id){
    s.id=id;s.clip=id==='crown'?2:0
    s.classic=s.reference=s.tour=false
    s.phase=s.stride=cycles=0;s.playing=true
    s.transition=null
    identity(id)
    resetCamera(s)
    return load()
  }
  function mode(value){
    const field=value==='squad',level=field?'low':value
    if(field===s.field&&level===s.level)return
    if(field!==s.field){
      if(field)prior=s.level
      s.field=field
      resetCamera(s)
    }
    s.level=level
    return load()
  }
  function motion(index,auto=false){
    if(!units[s.id].clips[index])return
    const prev=s.clip,wasSpinning=s.spin
    s.transition=auto&&s.id==='anvil'?{clip:prev,age:0}:null
    s.clip=index;s.phase=cycles=s.stride=0
    if(!auto)s.tour=false
    s.playing=true
    if(!s.field&&((s.id==='firebat'&&(index>=2||prev>=2))||
        (s.id==='marine'&&(index===2||prev===2)))){
      resetCamera(s);s.spin=wasSpinning
    }
    refresh()
  }
  function impact(){
    if(!stage)return
    motion(s.id==='firebat'?3:2)
    s.phase=(clipInfo().peak??stage.duration(s)*.5)/stage.duration(s)
    s.playing=false
    refresh()
  }
  function compare(old){
    if(s.id!=='crown')return
    s.classic=old
    if(s.clip!==2)motion(2)
    refresh()
  }
  function reference(){
    if(s.id!=='marine')return
    s.reference=!s.reference
    refresh();fit()
  }
  function scrub(phase){
    if(!stage)return
    if(s.clip===1)s.stride+=units[s.id].stride*(phase-s.phase)
    s.phase=phase;s.playing=s.tour=false;s.transition=null
    refresh()
  }
  function tick(elapsed){
    const step=elapsed/stage.duration(s)
    if(s.transition&&(s.transition.age+=elapsed)>=.12)s.transition=null
    s.time+=elapsed
    if(s.clip===1)s.stride+=step*units[s.id].stride
    s.phase+=step
    if(s.phase<1)return
    s.phase%=1
    if(s.tour&&++cycles>=clipInfo().repeat)motion((s.clip+1)%units[s.id].clips.length,true)
  }
  const camera=cameraControls(host,s,refresh)
  const portrait=createComms(()=>{
    last=start=frames=0
    if(!stage||s.id!=='marine')change('marine')
    else fit()
  })
  function comms(){
    if(s.id==='marine')portrait.show(s.team)
  }
  const controls={
    ...camera,impact,reference,closeArt:reference,comms,
    effects(){if(!byId('effects').disabled)s.effects=!s.effects;refresh()},
    tour(){s.tour=!s.tour;cycles=0;if(s.tour)s.playing=true;refresh()},
    play(){s.playing=!s.playing;refresh()},
    speed(){const rates=[1,.5,.25,1.5];s.rate=rates[(rates.indexOf(s.rate)+1)%rates.length];refresh()}
  }
  for(const [id,run] of Object.entries(controls))byId(id).onclick=run
  byId('shell').addEventListener('click',event=>{
    const b=event.target.closest('button')
    if(!b)return
    const {unit,mode:view,team,clip,cut}=b.dataset
    if(unit&&(unit!==s.id||!stage))change(unit)
    if(view)mode(view)
    if(team!==undefined&&s.team!==+team){s.team=+team;load()}
    if(clip!==undefined)motion(+clip)
    if(cut)compare(cut==='old')
  })
  slider.oninput=()=>scrub(+slider.value/1000)
  window.addEventListener('keydown',e=>{
    if(portrait.open||e.metaKey||e.ctrlKey||e.altKey||!stage)return
    const key=e.key.toLowerCase()
    if(e.target===slider&&key.startsWith('arrow'))return
    const binding={' ':controls.play,'0':camera.reset,r:camera.spin,v:camera.orbit,
      t:controls.tour,e:controls.effects,f:impact,c:()=>compare(!s.classic),a:reference,h:comms,
      g:()=>mode(s.field?prior:'squad'),l:()=>mode(s.level==='high'?'low':'high'),
      '+':camera.zoomIn,'=':camera.zoomIn,'-':camera.zoomOut,
      arrowright:()=>{s.angle+=.1;s.spin=false;refresh()},
      arrowleft:()=>{s.angle-=.1;s.spin=false;refresh()},
      escape:()=>{if(s.reference)reference()}}
    if(/^[1-6]$/.test(key))motion(+key-1)
    else if(Object.hasOwn(binding,key)){
      if(!e.repeat||key.startsWith('arrow'))binding[key]()
    }else return
    e.preventDefault()
  })
  window.addEventListener('resize',fit)
  document.addEventListener('visibilitychange',()=>{last=start=frames=0;dirty=true})
  function frame(now){
    requestAnimationFrame(frame)
    if(portrait.open){portrait.draw(now);return}
    if(!stage||(!dirty&&!s.playing&&!s.spin)){last=0;return}
    try{
      const dt=last?Math.min(.10,(now-last)/1000):0
      last=now
      if(s.spin)s.angle+=dt*.43
      if(s.playing)tick(dt*s.rate)
      stage.draw(s)
      dirty=false
      slider.value=String(Math.round(s.phase*1000))
      slider.style.setProperty('--v',s.phase*100+'%')
      byId('elapsed').textContent=(s.phase*stage.duration(s)).toFixed(2)
      if(!s.playing&&!s.spin){byId('fps').textContent='已暂停';start=frames=0}
      else if(!start){start=now;frames=0}
      else if(++frames&&now-start>=850){
        byId('fps').textContent=Math.round(1000*frames/(now-start))+' FPS'
        start=now;frames=0
      }
    }catch(e){stage.dispose();stage=null;error(e)}
  }
  requestAnimationFrame(frame)
  const id=location.hash.slice(1)
  if(id==='marine-comms'){status.hidden=true;comms();return}
  await change(Object.hasOwn(units,id)?id:'marine')
}
