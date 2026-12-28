import {units,referenceOnly,assetKey,edition,clipKeys} from './catalog.mjs'
import {mount,identity,showTracks,reflect,byId} from './panel.mjs'
import {cameraControls,resetCamera,resize} from './camera.mjs'
import {createStage} from './studio.mjs'
import {HunterAudio} from './hunter-audio.mjs'
import {readDemonHunter} from './units/demon-hunter.mjs'
import {createComms} from './comms.mjs'
import {createMotion} from './motion.mjs'
import {maxGlbBytes} from '../art/generation/glb.mjs'

export async function showcase(bytes,newerAsset){
  mount()
  const params=new URLSearchParams(location.search)
  const s={id:'marine',clip:0,level:'high',field:false,team:0,phase:0,stride:0,classic:false,
    variant:params.get('variant')==='b2'?'b2':'b',
    reviewTeam:Number(params.get('team')==='red'),
    rate:1,spin:false,time:0,playing:true,effects:true,tour:false,reference:false}
  const host=byId('stage'),status=byId('status'),slider=document.querySelector('.clipinfo input')
  let stage,loadId=0,dirty=true,last=0,frames=0,start=0,cycles=0,prior='high'
  const artUrls=new Map()
  const audioButton=byId('hunterAudio')
  let hunterAudio
  function showLevel(peak){
    audioButton.style.setProperty('--hunter-level',peak+'%')
  }
  function updateAudio(text){
    audioButton.setAttribute('aria-pressed',String(!!hunterAudio?.enabled))
    audioButton.querySelector('span').textContent=text??(hunterAudio?.enabled?'音效开':'音效关')
  }
  async function toggleHunterSound(){
    if(s.id!=='demon-hunter'||audioButton.disabled||!stage)return
    const player=hunterAudio??=new HunterAudio(bytes,showLevel)
    if(player.enabled){player.disable();updateAudio();return}
    audioButton.disabled=true
    updateAudio('载入中')
    try{
      await player.enable()
      if(hunterAudio!==player){player.dispose();return}
      audioButton.title='挥刀音效 (S)'
      updateAudio()
    }catch(e){
      if(hunterAudio===player){
        audioButton.title=e.message
        updateAudio('重试音效')
        console.error('恶魔猎手音效未能载入',e)
      }
    }finally{if(hunterAudio===player)audioButton.disabled=false}
  }
  audioButton.onclick=toggleHunterSound
  window.addEventListener('pagehide',()=>hunterAudio?.stop())
  const refresh=()=>{reflect(s,stage);dirty=true}
  const fit=()=>{if(stage)resize(stage,s);dirty=true}
  const clips=()=>s.id==='demon-hunter'&&stage?stage.asset.pairs:units[s.id].clips
  const clipInfo=()=>clips()[s.clip]
  const updateButton=byId('reaperUpdate')
  async function checkReaper(){
    if(!newerAsset||document.hidden||s.id!=='reaper')return
    const token=loadId
    try{
      const revision=await newerAsset('reaper','low')
      if(token!==loadId||s.id!=='reaper')return
      updateButton.hidden=!revision
      updateButton.dataset.rev=revision??''
    }catch(e){
      // A failed freshness lookup should not destroy an already loaded model.
      console.warn('无法读取展示台更新信息',e)
    }
  }
  updateButton.onclick=()=>{
    const url=new URL(location.href)
    url.hash='reaper'
    url.search=new URLSearchParams({rev:updateButton.dataset.rev,clip:clipInfo().key,
      team:s.team?'red':'blue',view:s.field?'squad':'solo'}).toString()
    if(!s.playing&&stage)url.searchParams.set('poseFrame',Math.round(s.phase*stage.duration(s)*60))
    location.assign(url.href)
  }
  const treating=()=>s.id==='medic'&&!s.field&&clipInfo()?.key==='heal'
  // A paired preview is the only medic shot that needs a second asset.
  // An old load may finish after changing team, track or unit.
  async function preparePatient(){
    const owner=stage
    if(!owner||!treating()||owner.asset.patient)return
    status.hidden=false
    status.classList.remove('error')
    status.textContent='正在装载火蝠…'
    try{
      await owner.asset.loadPatient(bytes)
      if(stage!==owner||!treating())return
      status.hidden=true
      refresh()
    }catch(e){
      if(stage===owner&&treating())error(e)
    }
  }
  function error(e){
    console.error(e)
    status.hidden=false
    status.classList.add('error')
    status.textContent='无法展示'+edition(s.id,s.variant).title+' · '+e.message
  }
  async function load(){
    const token=++loadId
    hunterAudio?.stop()
    stage?.dispose();stage=null
    host.replaceChildren()
    status.textContent='正在装载'+edition(s.id,s.variant).title+'…'
    status.hidden=false
    status.classList.remove('error')
    refresh()
    try{
      const file=s.preview?.items[s.preview.index]
      if(file&&(!/\.glb$/i.test(file.name)||file.size>maxGlbBytes))throw Error('请选择不超过 128 MB 的 GLB')
      const level=s.level
      const buffer=file?new Uint8Array(await file.arrayBuffer()):
        s.id==='demon-hunter'?await readDemonHunter(bytes):await bytes(assetKey(s.id,s.variant),level)
      if(token!==loadId)return
      const next=await createStage({...s},buffer)
      if(token!==loadId){next.dispose();return}
      stage=next
      if(s.id==='demon-hunter')showTracks(s.id,clips())
      if(s.id==='marine12')stage.canvas.setAttribute('aria-label',edition(s.id,s.variant).title+'三维模型，拖动旋转，滚轮缩放')
      if(referenceOnly(s.id))stage.setTeam(s.reviewTeam)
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
      preparePatient()
    }catch(e){if(token===loadId)error(e)}
  }
  function change(id){
    if(s.id==='demon-hunter'){
      hunterAudio?.dispose()
      hunterAudio=undefined
      audioButton.disabled=false
      updateAudio()
      s.effects=s.otherEffects
    }
    if(id==='demon-hunter'){
      s.otherEffects=s.effects
      s.effects=params.get('effects')!=='0'
    }
    s.preview=null
    s.id=id;s.clip=units[id].defaultClip??(id==='crown'?2:0)
    s.part=units[id].parts?'all':null
    s.inspection=0
    s.classic=id==='demon-hunter'
    s.reference=s.tour=false
    s.phase=s.stride=cycles=0;s.playing=!units[id].still
    if(!units[id].models.low){s.field=false;s.level='high'}
    else if(!units[id].models.high){s.level='low';prior='low'}
    s.death='normal'
    s.transition=null
    identity(id,s.variant)
    resetCamera(s)
    return load()
  }
  function mode(value){
    const field=value==='squad',level=field||!units[s.id].models.high?'low':value
    if(!units[s.id].models[level])return
    if(field===s.field&&level===s.level)return
    if(field!==s.field){
      if(field)prior=s.level
      if(field&&treating()){s.clip=units.medic.impactClip;s.phase=0}
      s.field=field
      resetCamera(s)
    }
    s.level=level
    return load()
  }
  function motion(index,auto=false){
    if(!clips()[index])return
    hunterAudio?.stop()
    if(s.id==='medic'&&s.field&&units.medic.clips[index].key==='heal'){
      index=auto?0:units.medic.impactClip
    }
    const paired=treating()
    const prev=s.clip,wasSpinning=s.spin
    // Comparing the Ghost's strides should keep the same foot in front.
    // Preserve the deck and a paused pose when switching between run takes.
    const compareRun=!auto&&s.id==='ghost'&&prev!==index&&
      units.ghost.clips[prev].stride&&units.ghost.clips[index].stride
    s.transition=auto&&s.id==='anvil'?{clip:prev,age:0}:null
    s.clip=index;cycles=0
    if(!compareRun){s.phase=s.stride=0;s.playing=true}
    if(!auto)s.tour=false
    if(paired!==treating()){
      s.zoom=1
      if(paired&&stage)status.hidden=true
    }
    if(treating())preparePatient()
    if(!s.field&&((s.id==='firebat'&&(index>=2||prev>=2))||
        (s.id==='marine'&&(index===2||prev===2)))){
      resetCamera(s);s.spin=wasSpinning
    }
    refresh()
  }
  function impact(){
    if(!stage)return
    if(s.id==='demon-hunter'){
      if(!['attack','attack2'].includes(clipInfo().key))motion(0)
      scrub(Math.min(1,.3/stage.duration(s)))
      return
    }
    const time=s.id==='ghost'?stage.asset.impact(s):undefined
    const localPeak=s.id==='ghost'&&(time!=null||clipInfo()?.peak!=null)
    motion(treating()||localPeak?s.clip:units[s.id].impactClip??(s.id==='firebat'?3:2))
    s.phase=(time??clipInfo().peak??stage.duration(s)*.5)/stage.duration(s)
    s.playing=false
    refresh()
  }
  function hunterPeak(){
    if(!stage||s.id!=='demon-hunter')return
    if(!['attack','attack2'].includes(clipInfo()?.key))motion(0)
    const cues=clipInfo().cues?.[s.classic?'classic':'reforged']
    if(!cues?.length)return
    const now=s.phase*stage.duration(s)
    const next=s.playing?0:(cues.findIndex(t=>t>now+.005))
    scrub(cues[Math.max(0,next)]/stage.duration(s))
  }
  byId('hunterPeak').onclick=hunterPeak
  function compare(old){
    if(s.id!=='crown'&&s.id!=='demon-hunter')return
    // F pins the logical strike; during ordinary scrubbing compare phase.
    const pinned=s.id==='demon-hunter'&&stage&&!s.playing&&['attack','attack2'].includes(clipInfo().key)&&
      Math.abs(s.phase*stage.duration(s)-.3)<1e-6
    hunterAudio?.stop()
    s.classic=old
    if(pinned)s.phase=.3/stage.duration(s)
    if(s.id==='crown'&&s.clip!==2)motion(2)
    refresh()
  }
  function choosePart(part){
    const choices=units[s.id].parts
    if(!choices||!Object.hasOwn(choices,part))return
    // Keep the current angle for a quick mounted / unmounted comparison.
    const swap=part!==s.part&&!choices[part].show&&!choices[s.part].show
    s.part=part
    if(choices[part].show)s.reference=false
    if(!swap)resetCamera(s)
    refresh();fit()
  }
  function leftView(profile=false){
    const choices=units[s.id].parts
    if(!choices)return
    if(choices[s.part].show)s.part='all'
    s.angle=profile?Math.PI/2:1.07
    s.elevation=profile?.015:.17
    s.zoom=1;s.spin=false
    refresh()
  }
  function changeVersion(variant){
    if(s.id!=='marine12'||variant===s.variant)return
    s.variant=variant
    identity(s.id,s.variant)
    load()
    if(s.reference)loadArt(false)
  }
  async function loadArt(reset){
    const id=s.id,key=assetKey(id,s.variant)
    const current=()=>s.reference&&key===assetKey(s.id,s.variant)
    const img=byId('art').querySelector('img')
    try{
      if(!artUrls.has(key)){
        img.removeAttribute('src')
        const picture=await bytes(key,'art')
        if(!current())return
        if(!artUrls.has(key))artUrls.set(key,URL.createObjectURL(new Blob([picture],{type:'image/png'})))
      }
      img.src=artUrls.get(key)
      img.alt=units[id].sheet??(id==='marine12'?edition(id,s.variant).title+' 主原画':id==='marine11'?'机枪兵 S01 持枪正面':'机枪兵 09 方向图正面')
      if(reset){
        if(units[id].parts)s.part='all'
        resetCamera(s)
      }
    }catch(e){
      if(!current())return
      s.reference=false
      error(e)
    }
    refresh();fit()
  }
  function reference(){
    const id=s.id
    if(id!=='marine'&&!units[id].art)return
    s.reference=!s.reference
    if(s.reference&&units[id].art)return loadArt(true)
    refresh();fit()
  }
  function advanceDeck(step){
    if(stage.asset?.travel){
      // Include the fractional part of the *next* lap before tick wraps phase.
      s.stride+=stage.asset.travel(s.clip,s.phase+step)-stage.asset.travel(s.clip,s.phase)
    }else if(s.clip===1||clipInfo()?.travel)s.stride+=units[s.id].stride*step
  }
  function scrub(phase){
    if(!stage)return
    hunterAudio?.stop()
    advanceDeck(phase-s.phase)
    s.phase=phase;s.playing=s.tour=false;s.transition=null
    refresh()
  }
  function tick(elapsed){
    const step=elapsed/stage.duration(s)
    if(s.id==='demon-hunter')hunterAudio?.advance(clipInfo(),s.classic,s.phase,step,s.rate)
    if(s.transition&&(s.transition.age+=elapsed)>=.12)s.transition=null
    s.time+=elapsed
    advanceDeck(step)
    s.phase+=step
    if(s.phase<1)return
    s.phase%=1
    if(s.tour&&++cycles>=clipInfo().repeat)motion((s.clip+1)%clips().length,true)
  }
  const camera=cameraControls(host,s,refresh)
  function returnToModel(variant,firebatTeam){
    last=start=frames=0
    if(s.id==='firebat'&&firebatTeam!==undefined&&s.team!==firebatTeam){
      s.team=firebatTeam
      if(stage)return load()
    }
    if(s.id==='marine12'&&variant&&s.variant!==variant){
      if(stage)return changeVersion(variant)
      s.variant=variant
    }
    if(!stage)change(s.id)
    else fit()
  }
  const portrait=createComms(returnToModel)
  function chooseReviewTeam(team){
    if(!referenceOnly(s.id)||team===s.reviewTeam)return
    s.reviewTeam=team
    stage?.setTeam(team)
    refresh()
  }
  const comparison=createMotion(bytes,returnToModel,chooseReviewTeam)
  function comms(){
    if(s.id==='marine')portrait.show(s.team)
  }
  function motionCompare(){
    if(s.id==='firebat'){
      const pose=stage&&!s.playing&&s.clip<2?{clip:s.clip,seconds:s.phase*stage.duration(s)}:null
      return comparison.show(s.id,s.level,s.team,s.variant,pose)
    }
    if(s.id==='marine'||s.id==='marine09'||referenceOnly(s.id))comparison.show(s.id,s.level,s.reviewTeam,s.variant)
  }
  const pick=byId('localFiles')
  pick.onchange=()=>{
    const items=Array.from(pick.files)
    pick.value=''
    if(!items.length||s.id!=='marine09')return
    s.preview={items,index:0}
    s.level='high';s.field=s.playing=s.tour=false
    s.inspection=s.clip=s.phase=s.stride=0
    resetCamera(s)
    load()
  }
  function selectFile(step){
    const p=s.preview
    if(!p||p.items.length<2)return
    p.index=(p.index+step+p.items.length)%p.items.length
    load()
  }
  const controls={
    ...camera,impact,reference,closeArt:reference,comms,motionCompare,
    chooseModels:()=>pick.click(),previousFile:()=>selectFile(-1),nextFile:()=>selectFile(1),
    compareDrawing:reference,leavePreview:()=>change('marine09'),
    inspectSuit(){if(s.id==='marine09'){s.inspection=(s.inspection+1)%3;refresh()}},
    effects(){if(!byId('effects').disabled)s.effects=!s.effects;refresh()},
    tour(){s.tour=!s.tour;cycles=0;if(s.tour)s.playing=true;refresh()},
    play(){s.playing=!s.playing;if(!s.playing)hunterAudio?.stop();refresh()},
    speed(){hunterAudio?.stop();const rates=[1,.5,.25,1.5];s.rate=rates[(rates.indexOf(s.rate)+1)%rates.length];refresh()}
  }
  for(const [id,run] of Object.entries(controls))byId(id).onclick=run
  byId('shell').addEventListener('click',event=>{
    const b=event.target.closest('button')
    if(!b)return
    const {unit,mode:view,team,clip,cut,part,side}=b.dataset
    if(unit&&(unit!==s.id||!stage||s.preview))change(unit)
    if(unit==='reaper')checkReaper()
    if(b.dataset.variant)changeVersion(b.dataset.variant)
    if(part)choosePart(part)
    if(side)leftView(side==='profile')
    if(team!==undefined&&referenceOnly(s.id))chooseReviewTeam(+team)
    if(s.preview||units[s.id].still)return
    if(view)mode(view)
    if(team!==undefined&&s.team!==+team){
      s.team=+team
      if(stage?.setTeam){stage.setTeam(s.team);refresh()}
      else load()
    }
    if(clip!==undefined)motion(+clip)
    if(cut)compare(cut==='old')
  })
  byId('medicDeath').onchange=event=>{
    if(!units[s.id].deaths)return
    s.death=event.target.value
    motion(units[s.id].clips.findIndex(c=>c.key==='death'))
    if(!event.currentTarget.matches(':focus-visible'))event.currentTarget.blur()
  }
  for(const [id,menu] of [['reaper','reaperTrack'],['demon-hunter','hunterTrack']])byId(menu).onchange=event=>{
    if(s.id!==id)return
    const picker=event.currentTarget
    motion(+picker.value)
    if(!picker.matches(':focus-visible'))picker.blur()
  }
  slider.oninput=()=>scrub(+slider.value/1000)
  window.addEventListener('keydown',e=>{
    if(e.target?.tagName==='SELECT'||portrait.open||comparison.open||e.metaKey||e.ctrlKey||e.altKey||!stage)return
    const key=e.key.toLowerCase()
    if(units[s.id].parts&&key==='x'){
      if(!e.repeat)leftView(e.shiftKey)
      e.preventDefault()
      return
    }
    if(s.preview){
      if(key==='escape'&&!s.reference){change('marine09');return}
      if(key==='['||key===']'){selectFile(key==='['?-1:1);return}
    }
    if(s.preview||units[s.id].still){
      const opensMotion=referenceOnly(s.id)&&key==='c'
      if(!opensMotion&&!['a','r','v','0','escape','+','=','-','arrowleft','arrowright'].includes(key))return
    }
    if(e.target===slider&&key.startsWith('arrow')&&s.id!=='demon-hunter')return
    if(s.id==='demon-hunter'&&(key==='s'||key==='k')){
      if(!e.repeat){
        if(key==='s')void toggleHunterSound()
        else hunterPeak()
      }
      e.preventDefault()
      return
    }
    if(s.id==='demon-hunter'&&['arrowleft','arrowright','home'].includes(key)){
      const step=(key==='arrowleft'?-1:1)/(30*stage.duration(s))
      scrub(key==='home'?0:Math.min(1,Math.max(0,s.phase+step)))
      e.preventDefault()
      return
    }
    const binding={' ':controls.play,'0':camera.reset,r:camera.spin,v:camera.orbit,
      t:controls.tour,e:controls.effects,f:impact,c:()=>s.id==='crown'||s.id==='demon-hunter'?compare(!s.classic):motionCompare(),a:reference,h:comms,
      w:controls.inspectSuit,
      g:()=>mode(s.field?prior:'squad'),l:()=>mode(s.level==='high'?'low':'high'),
      '+':camera.zoomIn,'=':camera.zoomIn,'-':camera.zoomOut,
      arrowright:()=>{s.angle+=.1;s.spin=false;refresh()},
      arrowleft:()=>{s.angle-=.1;s.spin=false;refresh()},
      escape:()=>{if(s.reference)reference()}}
    const track=clipKeys.indexOf(key)
    if(track>=0&&clips()[track])motion(track)
    else if(Object.hasOwn(binding,key)){
      if(!e.repeat||key.startsWith('arrow'))binding[key]()
    }else return
    e.preventDefault()
  })
  window.addEventListener('resize',fit)
  window.addEventListener('focus',checkReaper)
  document.addEventListener('visibilitychange',()=>{hunterAudio?.stop();last=start=frames=0;dirty=true})
  function frame(now){
    requestAnimationFrame(frame)
    if(portrait.open){portrait.draw(now);return}
    if(comparison.open){comparison.draw(now);return}
    if(!stage||(!dirty&&!s.playing&&!s.spin)){last=0;return}
    try{
      if(treating()&&!stage.asset.patient){last=0;return}
      const dt=last?Math.min(.10,(now-last)/1000):0
      last=now
      if(s.spin)s.angle+=dt*.43
      if(s.playing)tick(dt*s.rate)
      // A tour can switch to the paired track during tick().
      if(treating()&&!stage.asset.patient)return
      stage.draw(s)
      hunterAudio?.updateLevel()
      if(s.id==='reaper'){
        const label=stage.instances[0].playback
        const readout=byId('latin')
        if(label&&readout.textContent!==label)readout.textContent=label
      }
      dirty=false
      slider.value=String(Math.round(s.phase*1000))
      slider.style.setProperty('--v',s.phase*100+'%')
      byId('elapsed').textContent=(s.phase*stage.duration(s)).toFixed(2)
      if(!s.playing&&!s.spin){byId('fps').textContent=s.id==='marine12'?'基础模型':units[s.id].still?'静态高模':'已暂停';start=frames=0}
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
  if(id==='marine-motion'){status.hidden=true;motionCompare();return}
  if(id==='marine09-motion'||id==='marine11-motion'||id==='marine12-motion'||id==='firebat-motion'){
    s.id=id.split('-')[0]
    if(s.id==='firebat'){
      s.level=params.get('level')==='high'?'high':'low'
      s.team=Number(params.get('team')==='red')
    }
    status.hidden=true
    motionCompare()
    return
  }
  const namedClips=id==='scv'||id==='medic'||id==='reaper'||id==='ghost'||id==='demon-hunter'
  if(namedClips){
    s.team=Number(params.get('team')==='red')
    s.field=params.get('view')==='squad'
    if(id==='scv'){
      s.level=s.field||params.get('level')==='low'?'low':'high'
    }
  }
  await change(Object.hasOwn(units,id)?id:'marine')
  const art=params.get('art')
  if(s.id!==id)return
  if(namedClips){
    if(id==='demon-hunter'&&params.get('motion')==='reforged')compare(false)
    const index=clips().findIndex(c=>c.key===params.get('clip'))
    if(units[id].deaths&&Object.hasOwn(units[id].deaths,params.get('death'))){
      s.death=params.get('death')
      motion(units[id].clips.findIndex(c=>c.key==='death'))
    }else if(index>=0)motion(index)
    if(art==='01')await reference()
    if(s.id!==id||!stage)return
    if(params.get('camera')==='field')camera.orbit()
    else if(id==='ghost'&&params.get('camera')==='side'){
      s.angle=Math.PI/2;s.elevation=.105;s.spin=false
    }else if(id==='ghost'&&params.get('camera')==='cape'){
      s.angle=2.28;s.elevation=.32;s.spin=false;s.zoom=1.09
    }else if(id==='ghost'&&params.get('camera')==='wrap'){
      s.angle=.35;s.elevation=.25;s.spin=true;s.zoom=1.09
      refresh()
    }
    if(id==='demon-hunter' && params.get('pose')==='swing')hunterPeak()
    const frame=params.get('poseFrame')
    if(/^\d{1,4}$/.test(frame??''))scrub(Math.min(1,Number(frame)/60/stage.duration(s)))
    return
  }
  if((id==='marine09'&&art==='09')||(id==='marine10'&&['09','10'].includes(art))||
    (id==='marine11'&&art==='11')||(id==='marine12'&&art==='12'))await reference()
  else if(referenceOnly(id)){
    choosePart(params.get('part')??'all')
    const view=params.get('view')
    if(view==='left'||view==='profile')leftView(view==='profile')
  }
}
