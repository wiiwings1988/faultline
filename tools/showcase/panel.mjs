import {units} from './catalog.mjs'

// Preserve the controls from the Anvil viewer. The roster and animation
// tracks come from the selected actor, not from the HTML shell.
export const byId=id=>document.getElementById(id)
export const pressed=(el,on)=>el.setAttribute('aria-pressed',String(Boolean(on)))
const button=(name,id,label)=>'<button data-'+name+'="'+id+'">'+label+'</button>'
const frame=`<div id="stage"></div>
<div class="wrap" id="shell">
<header><div class="brand"><svg viewBox="0 0 45 36"><path d="M1 32 18 3h8L9 32zM14 32l9-15 4 7-5 8zM26 12l4-7 15 27h-9z"/></svg><div><strong>断层前线</strong><small>FAULTLINE</small></div></div>

<nav id="roster" class="switch" aria-label="选择单位"></nav>
<nav class="switch modes" aria-label="模型精度和编队">
 <button data-mode="high" title="单体精雕模型">高模</button>
 <button data-mode="low" title="战场使用的低模">战场低模</button>
 <button data-mode="squad" title="编队视角 (G)">编队 ×12</button>
</nav></header>
<section class="identity">
 <div class="index" id="serial"></div>
 <h1 id="name"></h1>
 <div class="latin" id="latin"></div>
 <div class="role" id="role"></div>
 <div id="teams" role="group" aria-label="队色">
  <span>队色</span>
  <button data-team="0" title="蓝队" aria-label="蓝队"></button>
  <button data-team="1" title="红队" aria-label="红队"></button>
 </div>
 <div id="variants" class="switch" aria-label="挥镰动作版本">
  <button data-cut="old">原挥镰</button><button data-cut="new">强化挥镰</button>
 </div>
 <div class="inspection"><button id="reference" title="同屏查看 A3 定稿 (A)">
 <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M4 17l5-4 3 3 4-5 5 6"/></svg>原画对照</button>
 <button id="comms" title="查看通讯头像 (H)" aria-haspopup="dialog"><svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="3"/><circle cx="12" cy="10" r="3"/><path d="M6 18q6-9 12 0"/></svg>通讯头像</button></div>
</section>
<aside id="art" hidden>
 <div class="artcrop"><img src="docs/units/marine/Marine-08.png" alt="A3 持盾定稿"></div>
 <div>原画　/　A3 持盾版</div><button id="closeArt" aria-label="收起原画">×</button>
</aside>
<div class="tools">
<button id="spin" title="自动环绕 (R)" aria-label="自动环绕" aria-pressed="false"><svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="4.2" ry="4.2"/><path d="M4 8C1 10 1 14 4 16c4 3 12 3 16 0 3-2 3-6-1-8l-2-1m0 0 1 4m-1-4 4-1"/></svg></button>
<button id="orbit" title="战场俯视 (V)" aria-label="战场俯视"><svg viewBox="0 0 24 24"><path d="M2 11l10-6 10 6-10 6zM3 15l9 5 9-5"/></svg></button><hr>
<button id="zoomIn" title="放大" aria-label="放大"><svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg></button>
<button id="zoomOut" title="缩小" aria-label="缩小"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>
<hr>
<button id="reset" title="复位视角 (0)" aria-label="复位视角"><svg viewBox="0 0 24 24"><path d="M4 9a8.5 8.5 0 1 1 .4 7M4 4v5h5"/><circle cx="12" cy="12" r="2"/></svg></button>
</div>
<div class="metrics"><span id="fps">3D</span><span id="tris"></span></div>
<div class="hint"><svg viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/></svg>拖动旋转<i></i><span id="zoomTip">滚轮缩放</span></div>
<section class="transport" aria-label="动作控制">
<div class="clipinfo"><span id="elapsed">0.00</span><input type="range" min="0" max="1000" step="1" value="0" aria-label="动作进度"><span id="duration">0.75s</span>
<button id="impact" title="暂停在命中瞬间 (F)"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/></svg>命中帧</button></div>
<div class="actions">
<button id="play" title="暂停 / 继续 (空格)" aria-label="暂停"><svg viewBox="0 0 24 24" fill="currentColor"><path id="playIcon" d="M7 5v14M17 5v14" stroke-width="3.5"/></svg></button>

<span class="sep"></span><div id="tracks"></div><span class="sep"></span>
<button id="speed" title="播放速度">1×</button>
</div></section>
<nav class="demos" aria-label="演示设置">
<button id="tour" title="切换自动轮播 (T)" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M5 8a8 8 0 0 1 13-2l2 2m0-5v5h-5m4 8a8 8 0 0 1-13 2l-2-2m0 5v-5h5"/></svg>自动轮播</button>
<button id="effects" title="切换动作特效 (E)" aria-pressed="true"><svg viewBox="0 0 24 24"><path d="M9.5 4C9 11 8 12 2 13.5 8 15 9 16 9.5 23 11 16 12 15 17 13.5 12 12 11 11 9.5 4Z"/><path d="M18 1v8m-4-4h8"/></svg>特效</button>
</nav>
</div>`

export function mount(){
  byId('showcase').innerHTML=frame
  byId('roster').innerHTML=Object.entries(units).map(([key,u])=>button('unit',key,u.title)).join('')
}

export function identity(id){
  const u=units[id]
  byId('serial').textContent=u.type+'   /   '+u.serial
  byId('name').textContent=u.title
  byId('latin').textContent=u.call
  byId('role').innerHTML=u.role+'<span>/</span>'+u.gear
  byId('teams').hidden=Boolean(u.classic)
  byId('variants').hidden=id!=='crown'
  byId('reference').hidden=id!=='marine'
  byId('comms').hidden=id!=='marine'
  byId('tracks').innerHTML=u.clips.map((clip,i)=>button('clip',i,clip.name)).join('')
  for(const [i,b] of [...byId('tracks').children].entries())b.title=u.clips[i].name+' ('+(i+1)+')'
}

export function reflect(s,stage){
  for(const b of byId('roster').children)pressed(b,b.dataset.unit===s.id)
  for(const b of document.querySelectorAll('[data-mode]'))pressed(b,b.dataset.mode===(s.field?'squad':s.level))
  for(const b of document.querySelectorAll('[data-team]'))pressed(b,+b.dataset.team===s.team)
  for(const b of document.querySelectorAll('[data-cut]'))pressed(b,s.classic===(b.dataset.cut==='old'))
  for(const b of byId('tracks').children)pressed(b,+b.dataset.clip===s.clip)
  for(const id of ['tour','effects','spin','reference'])pressed(byId(id),s[id])
  byId('art').hidden=!s.reference
  byId('shell').classList.toggle('compare',s.reference)
  byId('stage').classList.toggle('compare',s.reference)
  byId('effects').disabled=s.id==='crown'&&s.classic
  byId('playIcon').setAttribute('d',s.playing?'M7 5v14M17 5v14':'M7 4l12 8-12 8z')
  byId('play').setAttribute('aria-label',s.playing?'暂停':'播放')
  byId('speed').textContent=s.rate+'×'
  if(stage){
    byId('tris').textContent=(stage.triangles*(s.field?12:1)).toLocaleString('en-US')+' 三角面'
    byId('duration').textContent=stage.duration(s).toFixed(2)+'s'
    byId('impact').lastChild.textContent=s.id==='marine'?'枪口帧':s.id==='firebat'?'红温帧':'命中帧'
  }
}
