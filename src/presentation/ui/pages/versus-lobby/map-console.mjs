import {hasRelief,mapLayout,mapSize,stormRegion} from '../../../../domain/shared.ts'
import {getCatalogMapById,getCatalogMaps} from '../../../maps/map-library.ts'
import {drawRadar} from './tactical.mjs'

const plain = title=>title.replace(/^训练场\s*·\s*/,'').replace(/\.(scm|scx|json)$/i,'')
const clamp = (v,lo,hi)=>Math.min(hi,Math.max(lo,v))
const arrow = path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
const legend = '<span>我方</span><span>敌方</span><span>晶矿 <b data-vm-ores></b></span><span>瓦斯 <b data-vm-vents></b></span>'

// Local summaries and the currently staged layout belong to the lobby. A
// preview never selects a pack, installs geometry or starts a simulation.
function currentMap({selectedMap:id,localMap:local}){
  if(id!=='local'){
    const preset=getCatalogMapById(id)
    if(preset)return {entry:preset}
    const layout=mapLayout(id),size=mapSize(id)
    return {entry:{kind:'official',officialMapId:id,id,
      title:id==='lab'?'双区测试':'训练场',era:'内置',
      starts:layout.starts.length||layout.homes.length,
      sizeLabel:size.width/64+'×'+size.height/64,minerals:layout.ores.length,
      vents:hasRelief(id)?stormRegion(id).vents.length:0}}
  }
  if(!local?.region)return null
  const {region}=local
  const saved=local.catalogId ? getCatalogMapById(local.catalogId) : null
  return {region,entry:{
    id:'local',kind:'local',title:local.name,
    starts:local.starts ?? region.layout.starts.length,
    minerals:local.minerals ?? region.layout.ores.length,
    vents:local.vents ?? region.vents.length,
    era:local.era ?? saved?.era ?? '本地布局',
    sizeLabel:local.sizeLabel ?? saved?.sizeLabel ?? region.size.width/64+'×'+region.size.height/64
  }}
}

function magnifier(dialog,signal){
  const canvas=dialog.querySelector('canvas'),screen=canvas.parentElement
  const minus=dialog.querySelector('[data-vm="minus"]'),plus=dialog.querySelector('[data-vm="plus"]')
  const reset=dialog.querySelector('[data-vm="reset"]')
  let scale=1,x=0,y=0,drag=null,area
  function apply(){
    // Only the occupied part of a rectangular chart can pan out of view.
    const mx=Math.max(0,((area?.width ?? 1)*scale-1)*screen.clientWidth*.5)
    const my=Math.max(0,((area?.height ?? 1)*scale-1)*screen.clientHeight*.5)
    x=clamp(x,-mx,mx);y=clamp(y,-my,my)
    canvas.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')'
    canvas.style.cursor=scale===1?'zoom-in':drag?'grabbing':'grab'
    minus.disabled=scale<=1;plus.disabled=scale>=3
    reset.textContent=scale+'× 复位'
  }
  function zoom(next,pointer){
    next=clamp(next,1,3)
    const rect=screen.getBoundingClientRect()
    const dx=pointer?((pointer.clientX-rect.left)/rect.width-.5)*screen.clientWidth:0
    const dy=pointer?((pointer.clientY-rect.top)/rect.height-.5)*screen.clientHeight:0
    x=dx+(x-dx)*next/scale;y=dy+(y-dy)*next/scale
    scale=next;apply()
  }
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();e.stopPropagation()
    if(e.deltaY)zoom(scale-Math.sign(e.deltaY)*.5,e)
  },{passive:false,signal})
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary)return
    drag={id:e.pointerId,x,y,px:e.clientX,py:e.clientY}
    canvas.setPointerCapture(e.pointerId);apply()
  },{signal})
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id||scale===1)return
    x=drag.x+e.clientX-drag.px;y=drag.y+e.clientY-drag.py;apply()
  },{signal})
  canvas.addEventListener('pointerup',e=>{
    if(e.pointerId!==drag?.id)return
    const tap=Math.hypot(e.clientX-drag.px,e.clientY-drag.py)<5
    drag=null
    if(tap)zoom(scale===1?2:1,e)
    else apply()
  },{signal})
  canvas.addEventListener('lostpointercapture',()=>{drag=null;apply()},{signal})
  return {
    paint(model,seats,race){area=drawRadar(canvas,model,seats,race,true);apply()},
    step(delta){zoom(scale+delta)},
    reset(){drag=null;zoom(1)}
  }
}

export function createMapConsole(root, openVault){
  const catalog=getCatalogMaps(),official=catalog.filter(e=>e.kind==='official')
  const controller=new AbortController(),{signal}=controller
  root.setAttribute('aria-label','地图选择与战术雷达')
  root.innerHTML=`
    <div class="vm-station">
      <div class="vm-heading">
        <button type="button" data-vm="expand" aria-haspopup="dialog"><b data-vm-title></b></button>
        <button type="button" class="v19-btn" data-vm="prev" title="上一张地图" aria-label="上一张地图">${arrow('M15 5L8 12L15 19')}</button>
        <button type="button" class="v19-btn" data-vm="next" title="下一张地图" aria-label="下一张地图">${arrow('M9 5L16 12L9 19')}</button>
      </div>
      <div class="vm-meta"><span data-vm-info></span>
        <button type="button" data-vm="expand" aria-haspopup="dialog">放大预览 ${arrow('M5 19L19 5M6 5H19V18')}</button>
      </div>
      <button type="button" class="vm-display v19-hydraulic-box" aria-haspopup="dialog" data-vm="expand">
        <span class="vm-glass"><canvas class="shell-map-canvas"></canvas><span data-vm-empty hidden>请先导入本地地图</span></span>
      </button>
      <div class="vm-legend">${legend}</div>
      <div class="vm-quick" role="group" aria-label="快捷选图"></div>
      <div class="vm-actions">
        <button type="button" class="v19-btn" data-lobby-cmd="open-map-vault" aria-haspopup="dialog">浏览地图库 (${catalog.length})</button>
        <button type="button" class="v19-btn" data-lobby-cmd="load-map" title="导入 SCM、SCX 或地图 JSON">导入本地</button>
      </div>
    </div>
    <dialog class="vm-preview" aria-label="战术地图放大预览">
      <div class="vm-chart v19-plate-box">
        <div class="vm-bar">
          <strong data-vm-title></strong>
          <span data-vm-info></span>
          <button type="button" class="v19-btn" data-vm="vault">浏览地图库</button>
          <button type="button" class="v19-btn" data-vm="close" title="关闭 (Esc)" aria-label="关闭地图预览" autofocus>关闭</button>
        </div>
        <div class="vm-window"><canvas aria-label="点击或滚轮缩放，拖动查看地图"></canvas></div>
        <div class="vm-foot">
          <div class="vm-legend">${legend}<span>空位</span></div>
          <span class="vm-tip">滚轮缩放 · 拖动查看</span>
          <div class="vm-keys">
            <button type="button" class="v19-btn" data-vm="minus" aria-label="缩小">−</button>
            <button type="button" class="v19-btn" data-vm="reset" title="恢复原始倍率">1× 复位</button>
            <button type="button" class="v19-btn" data-vm="plus" aria-label="放大">+</button>
          </div>
        </div>
      </div>
    </dialog>`
  const find=selector=>root.querySelector(selector)
  const all=selector=>root.querySelectorAll(selector)
  const dialog=find('dialog'),quick=find('.vm-quick'),mini=find('.shell-map-canvas')
  const view=magnifier(dialog,signal)
  const shortcuts=new Map()
  for(const entry of [...official,{id:'local',title:'已导入'}]){
    const button=document.createElement('button')
    button.type='button';button.dataset.vm='pick';button.dataset.pick=entry.id
    button.textContent=plain(entry.title);button.title=entry.title
    shortcuts.set(entry.id,button);quick.append(button)
  }

  let ctx,model,plan,config,escapeHeld=false
  const sound=cue=>ctx?.services.playSound(cue)
  function resize(){
    if(!model||signal.aborted)return
    drawRadar(mini,model,config.seats,config.race)
    if(dialog.open)view.paint(model,config.seats,config.race)
    if(plan?.isConnected)drawRadar(plan,model,config.seats,config.race,true)
  }
  const observer=new ResizeObserver(resize)
  observer.observe(mini)
  observer.observe(find('.vm-window'))

  function expand(){
    if(!model||dialog.open||ctx.state.busy||ctx.state.settingsOpen||ctx.state.guideOpen)return
    sound('popup')
    dialog.showModal()
    view.reset()
    view.paint(model,config.seats,config.race)
  }
  function close(){
    if(!dialog.open)return
    dialog.close()
    view.reset()
  }
  function select(id){
    if(!shortcuts.has(id)||id===ctx.state.selectedMap||(id==='local'&&!ctx.state.localMap))return
    sound('click')
    ctx.patchState({selectedMap:id,lobbyError:false})
  }
  function cycle(delta){
    const options=Array.from(shortcuts.keys()).filter(id=>id!=='local'||ctx.state.localMap)
    const i=options.indexOf(ctx.state.selectedMap)
    select(options[(i+options.length+delta)%options.length])
  }
  root.addEventListener('click',e=>{
    if(e.target===dialog){close();return}
    const btn=e.target.closest('button[data-vm]:enabled')
    if(!btn||!ctx||ctx.state.busy)return
    e.stopPropagation()
    switch(btn.dataset.vm){
      case 'prev': cycle(-1); break
      case 'next': cycle(1); break
      case 'pick': select(btn.dataset.pick); break
      case 'expand': expand(); break
      case 'minus': view.step(-.5); break
      case 'plus': view.step(.5); break
      case 'reset': view.reset(); break
      case 'vault': close(); openVault(); break
      case 'close': sound('click');close();break
    }
  },{signal})
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()},{signal})
  dialog.addEventListener('keydown',e=>e.stopPropagation(),{signal})
  window.addEventListener('keydown',e=>{
    if(e.isComposing||e.key!=='Escape'||(!dialog.open&&!(escapeHeld&&e.repeat)))return
    e.preventDefault();e.stopImmediatePropagation()
    escapeHeld=true
    if(dialog.open){sound('click');close()}
  },{signal,capture:true})
  window.addEventListener('keyup',e=>{
    if(e.key!=='Escape'||!escapeHeld)return
    e.stopImmediatePropagation();escapeHeld=false
  },{signal,capture:true})

  function sync(context,options){
    ctx=context;config=options
    const {selectedMap,localMap,busy,settingsOpen,guideOpen}=ctx.state
    const next=currentMap(ctx.state)
    if(!next||busy||settingsOpen||guideOpen)close()
    if(dialog.open&&(next.entry.id!==model.entry.id||next.region!==model.region))view.reset()
    model=next
    const local=shortcuts.get('local')
    local.hidden=!localMap
    if(localMap){
      local.textContent=localMap.catalogId?'已选图':'本地图'
      local.title=localMap.name+' · '+localMap.summary
    }
    for(const key of all('.vm-station button'))key.disabled=busy||(!model&&key.dataset.vm==='expand')
    const entry=model?.entry
    const required=options.mode*2
    const short=entry && entry.starts<required
    for(const [id,key] of shortcuts){
      key.setAttribute('aria-pressed',String(id===selectedMap))
      const starts=id==='local'?localMap?.starts:getCatalogMapById(id)?.starts
      key.classList.toggle('vm-capable',!!short&&starts>=required)
    }
    const name=entry?plain(entry.title):'本地地图'
    const slots=short?entry.starts+'/'+required+' 出生点':entry?.starts+' 出生点'
    const info=entry?[entry.era,entry.sizeLabel,slots].join(' · '):'尚未载入'
    for(const text of all('[data-vm-title]')){text.textContent=name;text.title=entry?.title??name}
    for(const text of all('[data-vm-info]')){
      text.textContent=info
      text.title=short?info+' · 请在地图库中选择至少 '+required+' 个出生点的地图':info
      text.classList.toggle('vm-short',!!short)
    }
    for(const text of all('[data-vm-ores]'))text.textContent=entry?.minerals??'—'
    for(const text of all('[data-vm-vents]'))text.textContent=entry?.vents??'—'
    find('[data-vm-empty]').hidden=!!model
    mini.hidden=!model
    mini.setAttribute('aria-label',name+'地形与出生点')
    find('.vm-display').setAttribute('aria-label','放大预览 '+name)
    resize()
  }
  return {
    sync,resize,expand,close,
    get active(){return dialog.open},
    drawPlan(canvas){
      if(!canvas||!model)return
      if(plan!==canvas){
        if(plan)observer.unobserve(plan)
        plan=canvas;observer.observe(plan)
      }
      drawRadar(plan,model,config.seats,config.race,true)
    },
    dispose(){
      observer.disconnect()
      controller.abort()
      close()
      root.replaceChildren()
      ctx=model=plan=config=null
    }
  }
}
