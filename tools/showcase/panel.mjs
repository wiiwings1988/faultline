import {units,referenceOnly,edition,clipKeys} from './catalog.mjs'

// Preserve the controls from the Anvil viewer. The roster and animation
// tracks come from the selected actor, not from the HTML shell.
export const byId=id=>document.getElementById(id)
export const pressed=(el,on)=>el.setAttribute('aria-pressed',String(Boolean(on)))
const button=(name,id,label)=>'<button data-'+name+'="'+id+'">'+label+'</button>'
const reaperTracks=units.reaper.clips.map(({name,source},i)=>
  '<option value="'+i+'">'+(source?'SC2 原轨':'原创')+' · '+name+'</option>'
).join('')
export const versionSwitch=`<div class="switch marine-version" role="group" aria-label="机枪兵 12 版本" hidden>
  <button data-variant="b" title="切换到 12 B">B</button>
  <button data-variant="b2" title="切换到 12 B2">B2</button>
</div>`
export const teamButtons=`
  <button data-team="0" title="蓝队" aria-label="蓝队"></button>
  <button data-team="1" title="红队" aria-label="红队"></button>`
const frame=`<div id="stage"></div>
<div class="wrap" id="shell">
<header><div class="brand"><svg viewBox="0 0 45 36"><path d="M1 32 18 3h8L9 32zM14 32l9-15 4 7-5 8zM26 12l4-7 15 27h-9z"/></svg><div><strong>断层前线</strong><small>FAULTLINE</small></div></div>

<nav id="roster" class="switch" aria-label="选择单位"></nav>
<nav class="switch modes" aria-label="模型精度和编队">
 <button data-mode="high" title="单体精雕模型">高模</button>
 <button data-mode="low" title="战场使用的低模">战场低模</button>
 <button data-mode="squad" title="编队视角 (G)">编队 ×12</button>
</nav>
<nav id="hunterMotion" class="switch" aria-label="高清模型动作版本" hidden>
 <button data-cut="old" title="在高清模型上播放经典版动作 (C)">经典版动作</button>
 <button data-cut="new" title="在同一高清模型上播放重制版动作 (C)">重制版动作</button>
 <kbd title="切换动作版本">C</kbd>
</nav></header>
<section class="identity">
 <div class="index" id="serial"></div>
 <h1 id="name"></h1>
 <div class="latin" id="latin"></div>
 <button id="reaperUpdate" hidden>载入新版死神</button>
 <div class="role" id="role"></div>
 <div id="hunterTimes" hidden>
   <div>经典版 <b id="hunterSd"></b></div>
   <div>重制版 <b id="hunterHd"></b></div>
 </div>
 <div id="teams" class="team-swatches" role="group" aria-label="队色">
  <span>队色</span>${teamButtons}
 </div>
 <label id="medicLoss" hidden>阵亡表现
  <select id="medicDeath" aria-label="选择阵亡表现"></select>
 </label>
 <div id="variants" class="switch" aria-label="挥镰动作版本">
  <button data-cut="old">原挥镰</button><button data-cut="new">强化挥镰</button>
 </div>
 <div class="inspection"><button id="reference" title="同屏查看 A3 定稿 (A)">
 <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M4 17l5-4 3 3 4-5 5 6"/></svg>原画对照</button>
 <button id="inspectSuit" title="循环切换材质、三角网格和蒙皮权重 (W)" hidden>显示线框</button>
 <button id="motionCompare" title="查看动作对照 (C)" aria-haspopup="dialog"><svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M12 4v16M6 10l3 2-3 2zM16 10l3 2-3 2z"/></svg>动作对照</button>
 <button id="comms" title="查看通讯头像 (H)" aria-haspopup="dialog"><svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="3"/><circle cx="12" cy="10" r="3"/><path d="M6 18q6-9 12 0"/></svg>通讯头像</button></div>
 <div id="influenceKey" hidden>蓝灰　单骨　 · 　金　双骨　 · 　橙　三骨</div>
 <button id="chooseModels" title="仅在本机读取，不会上传文件" hidden>对照本地 GLB</button>
 <input id="localFiles" type="file" accept=".glb" multiple hidden>
</section>
<nav id="assemblies" hidden aria-label="机枪兵左臂装配与观察方向">
 <span id="assemblyKey" hidden>L1　前臂甲　 ·　 L2　盾座　 ·　 L3　盾板</span>
 ${versionSwitch}
 <div id="partList" class="switch" role="group" aria-label="查看分件"></div>
 <div class="switch" role="group" aria-label="左侧机位">
  <button data-side="left" title="角色左前侧 (X)">左前侧</button>
  <button data-side="profile" title="角色正左侧 (Shift + X)">正左侧</button>
 </div>
</nav>
<nav id="localReview" hidden aria-label="本地三维候选件">
 <button id="previousFile" title="上一件">‹</button>
 <div><small id="localPosition"></small><strong id="localName"></strong></div>
 <button id="nextFile" title="下一件">›</button>
 <button id="compareDrawing">对照原画</button>
 <button id="leavePreview">返回 09</button>
</nav>
<aside id="art" hidden>
 <div class="artcrop"><img src="docs/units/marine/Marine-08.png" alt="A3 持盾定稿"></div>
 <div id="artCaption">原画　/　A3 持盾版</div><button id="closeArt" aria-label="收起原画">×</button>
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
<div class="clipinfo">
<select id="reaperTrack" aria-label="死神全部动作与来源" hidden>${reaperTracks}</select>
<label id="hunterList" hidden>全部动作<select id="hunterTrack" aria-label="恶魔猎手全部动作"></select></label>
<span id="elapsed">0.00</span><input type="range" min="0" max="1000" step="1" value="0" aria-label="动作进度"><span id="duration">0.75s</span>
<button id="hunterPeak" hidden title="暂停在挥刀峰值，再按一次看下一刀 (K)">挥刀帧</button>
<button id="impact" title="暂停在命中瞬间 (F)"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/></svg>命中帧</button></div>
<div class="actions">
<button id="play" title="暂停 / 继续 (空格)" aria-label="暂停"><svg viewBox="0 0 24 24" fill="currentColor"><path id="playIcon" d="M7 5v14M17 5v14" stroke-width="3.5"/></svg></button>

<span class="sep"></span><div id="tracks"></div><span class="sep"></span>
<button id="speed" title="播放速度">1×</button>
</div></section>
<nav class="demos" aria-label="演示设置">
<button id="tour" title="切换自动轮播 (T)" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M5 8a8 8 0 0 1 13-2l2 2m0-5v5h-5m4 8a8 8 0 0 1-13 2l-2-2m0 5v-5h5"/></svg>自动轮播</button>
<button id="effects" title="切换动作特效 (E)" aria-pressed="true"><svg viewBox="0 0 24 24"><path d="M9.5 4C9 11 8 12 2 13.5 8 15 9 16 9.5 23 11 16 12 15 17 13.5 12 12 11 11 9.5 4Z"/><path d="M18 1v8m-4-4h8"/></svg>特效</button>
<button id="hunterAudio" hidden title="挥刀音效 (S)" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/></svg><span>音效关</span><kbd>S</kbd></button>
</nav>
</div>`

export function mount(){
  byId('showcase').innerHTML=frame
  byId('roster').innerHTML=Object.entries(units).map(([key,u])=>button('unit',key,u.title)).join('')
}

export function identity(id,variant){
  const u=edition(id,variant),hunter=id==='demon-hunter'
  byId('roster').querySelector('[data-unit="marine12"]').textContent=edition('marine12',variant).title
  const versions=byId('assemblies').querySelector('.marine-version')
  versions.hidden=id!=='marine12'
  for(const b of versions.children)pressed(b,b.dataset.variant===variant)
  byId('serial').textContent=u.type+'   /   '+u.serial
  byId('name').textContent=u.title
  byId('latin').textContent=u.call
  byId('reaperUpdate').hidden=true
  byId('role').innerHTML=u.role+'<span>/</span>'+u.gear
  byId('shell').classList.toggle('still',!!u.still)
  byId('stage').classList.toggle('still',!!u.still)
  byId('shell').classList.toggle('scv',id==='scv')
  byId('shell').classList.toggle('reaper',id==='reaper')
  byId('shell').classList.toggle('ghost',id==='ghost')
  byId('shell').classList.toggle('hunter',hunter)
  byId('shell').classList.toggle('wide-sheet',!!u.sheet)
  byId('stage').classList.toggle('wide-sheet',!!u.sheet)
  byId('effects').hidden=id==='scv'||id==='reaper'
  byId('hunterAudio').hidden=!hunter
  byId('effects').lastChild.textContent=hunter?'双刃特效':'特效'
  byId('effects').title=hunter?'攻击 1 和攻击 2 的双刃轨迹 (E)':'切换动作特效 (E)'
  byId('medicLoss').hidden=!u.deaths
  if(u.deaths){
    const picker=byId('medicDeath')
    picker.setAttribute('aria-label','选择'+u.title+'阵亡表现')
    picker.replaceChildren(...Object.entries(u.deaths).map(([key,name])=>new Option(name,key)))
  }
  byId('reaperTrack').hidden=id!=='reaper'
  byId('hunterList').hidden=byId('hunterMotion').hidden=!hunter
  byId('hunterTimes').hidden=byId('hunterPeak').hidden=true
  byId('shell').querySelector('[data-mode="high"]').hidden=!u.models.high
  const single=byId('shell').querySelector('[data-mode="low"]')
  single.textContent=id==='reaper'?'基础模型':'战场低模'
  single.title=id==='reaper'?u.serial+' 带动作的整身基础模型':'战场使用的低模'
  byId('shell').querySelector('[data-mode="squad"]').textContent='编队 ×'+(u.formation?.length??12)
  byId('shell').classList.toggle('parts-view',!!u.parts)
  byId('assemblies').hidden=!u.parts
  byId('partList').innerHTML=Object.entries(u.parts??{}).map(([key,part])=>button('part',key,part.label)).join('')
  byId('shell').querySelector('.modes').hidden=!!u.still||hunter
  for(const panel of document.querySelectorAll('#shell .transport,#shell .demos'))panel.hidden=!!u.still
  const study=referenceOnly(id),teams=byId('teams')
  teams.hidden=Boolean(hunter||u.classic||u.still&&!study)
  byId('variants').hidden=id!=='crown'
  byId('reference').hidden=id!=='marine'&&!u.art
  byId('reference').title=u.sheet?'同屏对照 '+u.sheet+' (A)':id==='marine12'?'同屏对照 '+u.serial+' 主原画 (A)':study?'同屏对照 S01 持枪正面 (A)':u.art?'同屏对照 09 方向图 (A)':'同屏查看 A3 定稿 (A)'
  const hero09=id==='marine09'||id==='marine10'
  byId('art').classList.toggle('hero09',hero09)
  byId('stage').classList.toggle('hero09',hero09)
  byId('artCaption').textContent=u.sheet??(id==='marine12'?u.serial+'　/　主原画':study?'S01　/　持枪正面':u.art?'方向图 09　/　高肩低持枪':'原画　/　A3 持盾版')
  if(id==='marine'){
    const img=byId('art').querySelector('img')
    img.src='docs/units/marine/Marine-08.png'
    img.alt='A3 持盾定稿'
  }
  const motion=byId('motionCompare')
  // Drawing comparison hides the identity column. Keep the motion
  // entry in the free header slot even while the drawing is open.
  if(study)byId('shell').querySelector('header').append(teams,motion)
  else{
    byId('variants').before(teams)
    byId('comms').before(motion)
  }
  motion.hidden=id!=='marine'&&id!=='marine09'&&id!=='firebat'&&!study
  motion.classList.toggle('firebat-compare',id==='firebat')
  motion.lastChild.textContent=id==='firebat'?'SC2 换骨对照':study?'SC2 动画':'动作对照'
  motion.title=id==='firebat'?'对照火蝠 07 旧动作和局内 SC2 步态 (C)':
    study?'用本地 SC2 动作驱动'+u.title+' (C)':'查看动作对照 (C)'
  byId('inspectSuit').hidden=id!=='marine09'
  byId('chooseModels').hidden=id!=='marine09'
  byId('comms').hidden=id!=='marine'
  showTracks(id,u.clips)
  byId('roster').querySelector('[data-unit="'+id+'"]').scrollIntoView({block:'nearest',inline:'nearest'})
}

export function showTracks(id,clips){
  const hunter=id==='demon-hunter'
  if(hunter)byId('hunterTrack').replaceChildren(...clips.map(({name},i)=>new Option(name,String(i))))
  const quick=clips.slice(0,hunter?8:clipKeys.length)
  byId('tracks').replaceChildren(...quick.map(({name},i)=>{
    const b=document.createElement('button')
    b.dataset.clip=i
    b.textContent=name
    b.title=name+' ('+clipKeys[i].toUpperCase()+')'
    return b
  }))
}

export function reflect(s,stage){
  byId('shell').classList.toggle('local-preview',!!s.preview)
  byId('localReview').hidden=!s.preview
  if(s.preview){
    const {items,index}=s.preview
    byId('localName').textContent=items[index].name
    byId('localName').title=items[index].name
    byId('localPosition').textContent='本地静态模型　'+(index+1)+' / '+items.length
    byId('previousFile').disabled=byId('nextFile').disabled=items.length<2
    byId('compareDrawing').textContent=s.reference?'收起原画':'对照原画'
  }
  for(const b of byId('roster').children)pressed(b,b.dataset.unit===s.id)
  for(const b of byId('partList').children)pressed(b,b.dataset.part===s.part)
  byId('assemblyKey').hidden=s.part!=='split'
  for(const b of document.querySelectorAll('[data-mode]'))pressed(b,b.dataset.mode===(s.field?'squad':s.level))
  const team=referenceOnly(s.id)?s.reviewTeam:s.team
  for(const b of byId('teams').querySelectorAll('[data-team]'))pressed(b,+b.dataset.team===team)
  for(const b of document.querySelectorAll('[data-cut]'))pressed(b,s.classic===(b.dataset.cut==='old'))
  for(const b of byId('tracks').children){
    if(s.id==='medic')b.hidden=s.field&&units.medic.clips[+b.dataset.clip].key==='heal'
    pressed(b,+b.dataset.clip===s.clip)
  }
  if(s.id==='reaper'){
    const picker=byId('reaperTrack'),clip=units.reaper.clips[s.clip]
    picker.value=String(s.clip)
    picker.classList.toggle('authored',!clip.source)
    const detail=clip.source?.join(' → ')??'原创飞行动作'
    const note=clip.key==='death'?' · 仅展示前 0.4995 秒身体动画，后续特效未接入':
      clip.key==='silentkill'?' · 仅展示身体动画':''
    picker.title='全部动作 · '+detail+note
  }
  if(s.id==='demon-hunter'&&stage){
    const picker=byId('hunterTrack'),pair=stage.asset.pairs[s.clip]
    const times=byId('hunterTimes')
    const attack=pair.key==='attack'||pair.key==='attack2'
    byId('role').textContent=attack?'C 切版本   ·   E 切特效   ·   S 切音效':'双刃特效与音效适用于攻击 1、2'
    byId('effects').lastChild.textContent=s.effects?'特效开':'特效关'
    byId('hunterPeak').hidden=!attack||!pair.cues?.[s.classic?'classic':'reforged']?.length
    times.hidden=false
    times.classList.toggle('classic',s.classic)
    byId('hunterSd').textContent=pair.classic.duration.toFixed(3)+' s'
    byId('hunterHd').textContent=pair.reforged.duration.toFixed(3)+' s'
    picker.value=String(s.clip)
    picker.title='经典版 '+pair.classic.name+' · 重制版 '+pair.reforged.name
  }
  for(const id of ['tour','effects','spin','reference'])pressed(byId(id),s[id])
  byId('art').hidden=!s.reference
  byId('influenceKey').hidden=s.id!=='marine09'||s.inspection!==2
  byId('inspectSuit').textContent=['W　显示线框','W　显示权重','W　恢复材质'][s.inspection??0]
  byId('shell').classList.toggle('compare',s.reference)
  byId('stage').classList.toggle('compare',s.reference)
  if(units[s.id].deaths)byId('medicDeath').value=s.death
  if(s.id==='ghost'){
    const unit=units.ghost,{stride,duration}=unit.clips[s.clip]
    byId('latin').textContent=stride
      ? unit.call+'  /  '+(stride*s.rate/duration).toFixed(2)+' m/s  ·  '+Math.round(120*s.rate/duration)+' 步/分'
      : unit.call
  }
  byId('effects').disabled=byId('effects').hidden||s.id==='crown'&&s.classic
  byId('playIcon').setAttribute('d',s.playing?'M7 5v14M17 5v14':'M7 4l12 8-12 8z')
  byId('play').setAttribute('aria-label',s.playing?'暂停':'播放')
  byId('speed').textContent=s.rate+'×'
  if(stage){
    const pair=s.id==='medic'&&!s.field&&units.medic.clips[s.clip].key==='heal'
    const count=stage.triangles*(s.field?(units[s.id].formation?.length??12):1)+(pair?stage.asset.patientTriangles??0:0)
    byId('tris').textContent=(pair?'双人 ':units[s.id].parts?'整身 ':'')+count.toLocaleString('en-US')+' 三角面'
    byId('duration').textContent=stage.duration(s).toFixed(2)+'s'
    byId('impact').lastChild.textContent=s.id.startsWith('marine')?'枪口帧':s.id==='firebat'?'红温帧':s.id==='medic'?'施术帧':s.id==='reaper'?'展炮帧':s.id==='ghost'?'卧射帧':'命中帧'
    byId('impact').title=s.id==='medic'?'暂停在施术姿势 (F)':s.id==='reaper'?'暂停在双炮展开姿势 (F)':s.id==='ghost'?'暂停在卧射姿势 (F)':'暂停在命中瞬间 (F)'
    if(s.id==='demon-hunter'){
      byId('impact').lastChild.textContent='出手帧'
      byId('impact').title='暂停在普通攻击 0.30 秒 (F)'
    }
    if(s.id==='ghost'&&units.ghost.clips[s.clip].key==='attack'){
      byId('impact').lastChild.textContent='击发帧'
      byId('impact').title='暂停在站射击发瞬间 (F)'
    }else if(s.id==='ghost'&&units.ghost.clips[s.clip].key==='death'){
      const label=s.death==='blast'?'爆炸帧':'落地帧'
      byId('impact').lastChild.textContent=label
      byId('impact').title='暂停在'+label+' (F)'
    }
  }
}
