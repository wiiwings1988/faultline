import {hasRelief,mapLayout,mapSize,stormRegion} from '../../../../domain/shared.ts'
import {glyph} from '../../../hud/glyphs.ts'
import {getCatalogMapById} from '../../../maps/map-library.ts'
import {chartSeats,drawRadar} from './tactical.mjs'

const plain = title=>title.replace(/^训练场\s*·\s*/,'').replace(/\.(scm|scx|w3m|w3x|json)$/i,'')
const clamp = (v,lo,hi)=>Math.min(hi,Math.max(lo,v))
const arrow = path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
const legend = `<div class="vm-legend">
  <div class="vm-camps"></div>
  <div class="vm-resources">
    <span class="vm-unassigned" hidden></span>
    <span class="vm-ore"></span>
    <span class="vm-vent"></span>
  </div>
</div>`

// Local summaries and the currently staged layout belong to the lobby. A
// preview never selects a pack, installs geometry or starts a simulation.
function currentMap({selectedMap:id,localMap:local}){
  if(id!=='local'){
    const preset=getCatalogMapById(id)
    if(preset)return {entry:preset}
    const layout=mapLayout(id),size=mapSize(id)
    return {entry:{kind:'official',officialMapId:id,id,game:'official',category:'official',
      title:id==='lab'?'双区测试':'训练场',era:'内置',
      starts:layout.starts.length||layout.homes.length,
      sizeLabel:size.width/64+'×'+size.height/64,minerals:layout.ores.length,
      vents:hasRelief(id)?stormRegion(id).vents.length:0}}
  }
  if(!local?.region)return null
  const {region}=local
  const saved=local.catalogId ? getCatalogMapById(local.catalogId) : null
  const isWc3=region.crosscraft?.source==='warcraft'||saved?.game==='wc3'
  return {region,entry:{
    id:saved?.id ?? 'local',kind:saved?'classic':'local',
    game:isWc3?'wc3':'sc1',
    category:saved?.category ?? 'comm_macro',
    isScriptedUgc:Boolean(saved?.isScriptedUgc||region.crosscraft?.mode==='ugc_scripted'),
    title:local.name,
    starts:region.layout.starts.length ?? local.starts,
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
    paint(model,seats){area=drawRadar(canvas,model,seats,'chart',true);apply()},
    step(delta){zoom(scale+delta)},
    reset(){drag=null;zoom(1)}
  }
}

export function createMapConsole(root, openVault){
  const controller=new AbortController(),{signal}=controller
  root.setAttribute('aria-label','地图选择与战术雷达')
  root.innerHTML=`
    <div class="vm-station">
      <div class="vm-heading">
        <button type="button" data-vm="expand" aria-haspopup="dialog" title="放大预览">
          <b data-vm-title></b>
          <span class="vm-expand" aria-label="放大预览">${arrow('M5 19L19 5M6 5H19V18M5 12V19H12')}</span>
        </button>
      </div>
      <div class="vm-meta"><span data-vm-info></span></div>
      <button type="button" class="vm-display" aria-haspopup="dialog" data-vm="expand">
        <span class="vm-glass"><canvas class="shell-map-canvas"></canvas><span data-vm-empty hidden>请先导入本地地图</span></span>
      </button>
      ${legend}
      <div class="vm-actions">
        <button type="button" class="vs-key v19-btn" data-lobby-cmd="open-map-vault" aria-haspopup="dialog">切换地图</button>
      </div>
    </div>
    <dialog class="vm-preview" aria-label="战术地图放大预览">
      <div class="vm-chart vs-frame v19-plate-box">
        <div class="vm-bar">
          <strong data-vm-title></strong>
          <span data-vm-info></span>
          <button type="button" class="vm-change vs-key v19-btn" data-vm="vault">切换地图</button>
          <button type="button" class="vs-key v19-btn" data-vm="close" title="关闭 (Esc)" aria-label="关闭地图预览" autofocus>关闭</button>
        </div>
        <div class="vm-window"><canvas aria-label="点击或滚轮缩放，拖动查看地图"></canvas></div>
        <div class="vm-foot">
          ${legend}
          <span class="vm-tip">滚轮缩放 · 拖动查看</span>
          <div class="vm-keys">
            <button type="button" class="vs-key v19-btn" data-vm="minus" aria-label="缩小">−</button>
            <button type="button" class="vs-key v19-btn" data-vm="reset" title="恢复原始倍率">1× 复位</button>
            <button type="button" class="vs-key v19-btn" data-vm="plus" aria-label="放大">+</button>
          </div>
        </div>
      </div>
    </dialog>`
  const find=selector=>root.querySelector(selector)
  const all=selector=>root.querySelectorAll(selector)
  const dialog=find('dialog'),mini=find('.shell-map-canvas')
  const view=magnifier(dialog,signal)

  let lastLegend=''
  function syncLegend(seats,starts,native,scripted){
    const key=JSON.stringify([starts,native,scripted,seats.map(s=>[s.camp,s.color])])
    if(key===lastLegend)return
    lastLegend=key
    const ore=native ? glyph('lumber')+'林木' : glyph('mineralCluster')+'晶矿'
    const vent=scripted ? glyph('champion')+'武将' : native ? glyph('goldCoins')+'金矿' : glyph('gasCells')+'瓦斯'
    for(const item of all('.vm-ore'))item.innerHTML=ore+' <b data-vm-ores></b>'
    for(const item of all('.vm-vent'))item.innerHTML=vent+' <b data-vm-vents></b>'
    for(const list of all('.vm-camps')){
      list.replaceChildren(...seats.map(seat=>{
        const mark=document.createElement('span')
        mark.style.setProperty('--dot',seat.color)
        mark.textContent='阵营 '+seat.camp
        return mark
      }))
    }
    for(const open of all('.vm-unassigned')){
      open.hidden=starts<=seats.length
      open.textContent=scripted?'出生点':'空位'
    }
  }

  let ctx,model,seats=[],escapeHeld=false
  const sound=cue=>ctx?.services.playSound(cue)
  function resize(){
    if(!model||signal.aborted)return
    drawRadar(mini,model,seats,'chart')
    if(dialog.open)view.paint(model,seats)
  }
  const observer=new ResizeObserver(resize)
  observer.observe(mini)
  observer.observe(find('.vm-window'))

  function expand(){
    if(!model||dialog.open||ctx.state.busy||ctx.state.settingsOpen||ctx.state.guideOpen)return
    sound('popup')
    dialog.showModal()
    view.reset()
    view.paint(model,seats)
  }
  function close(){
    if(!dialog.open)return
    dialog.close()
    view.reset()
  }

  function dismiss(){
    sound('close')
    close()
  }
  root.addEventListener('click',e=>{
    if(e.target===dialog){dismiss();return}
    const btn=e.target.closest('button[data-vm]:enabled')
    if(!btn||!ctx||ctx.state.busy)return
    e.stopPropagation()
    switch(btn.dataset.vm){
      case 'expand': expand(); break
      case 'minus': sound('click'); view.step(-.5); break
      case 'plus': sound('click'); view.step(.5); break
      case 'reset': sound('click'); view.reset(); break
      case 'vault': close(); openVault(); break
      case 'close': dismiss();break
    }
  },{signal})
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()},{signal})
  dialog.addEventListener('keydown',e=>e.stopPropagation(),{signal})
  window.addEventListener('keydown',e=>{
    if(e.isComposing||e.key!=='Escape'||(!dialog.open&&!(escapeHeld&&e.repeat)))return
    e.preventDefault();e.stopImmediatePropagation()
    escapeHeld=true
    if(dialog.open)dismiss()
  },{signal,capture:true})
  window.addEventListener('keyup',e=>{
    if(e.key!=='Escape'||!escapeHeld)return
    e.stopImmediatePropagation();escapeHeld=false
  },{signal,capture:true})

  function sync(context,options){
    ctx=context
    const {busy,settingsOpen,guideOpen}=ctx.state
    const next=currentMap(ctx.state)
    if(!next||busy||settingsOpen||guideOpen)close()
    if(dialog.open&&model&&(next.entry.id!==model.entry.id||next.region!==model.region))view.reset()
    model=next
    for(const key of all('.vm-station button'))key.disabled=busy||(!model&&key.dataset.vm==='expand')
    const entry=model?.entry
    const size=model?.region?.size ?? (entry?.officialMapId && mapSize(entry.officialMapId))
    if(size)dialog.style.setProperty('--vm-ratio',String(size.width/size.height))
    const required=options.capacity??options.mode*2
    const short=entry && entry.starts<required
    const name=entry?plain(entry.title):'本地地图'
    const scripted=Boolean(entry?.isScriptedUgc||model?.region?.crosscraft?.mode==='ugc_scripted')
    const native=model?.region?.crosscraft?.source==='warcraft'||entry?.game==='wc3'
    const starts=entry?.starts??0
    seats=scripted?[]:chartSeats(options.seats,starts)
    syncLegend(seats,starts,native,scripted)
    const slots=(short?entry.starts+'/'+required:entry?.starts)+' 个出生点'
    const tierTag=entry
      ? `${entry.game==='wc3'?'魔兽':'星际'} · ${entry.kind==='local'||(entry.category!=='official'&&entry.category!=='competitive')?'UGC':'对战赛事'}`
      : ''
    const info=entry?[tierTag,entry.era,entry.sizeLabel,slots].filter(Boolean).join(' · '):'尚未载入'
    for(const text of all('[data-vm-title]')){text.textContent=name;text.title=entry?.title??name}
    for(const text of all('[data-vm-info]')){
      text.textContent=entry&&text.closest('.vm-meta')?[scripted?'UGC':entry.era,slots].filter(Boolean).join(' · '):info
      text.title=short?info+' · 请在地图库中选择至少 '+required+' 个出生点的地图':info
      text.classList.toggle('vm-short',!!short)
    }
    find('.vm-heading button').title=info+' · 放大预览'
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
    dispose(){
      observer.disconnect()
      controller.abort()
      close()
      root.replaceChildren()
      ctx=model=null
      seats=[]
    }
  }
}
