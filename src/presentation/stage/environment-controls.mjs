import {wc3ModelPacks} from '../models/wc3/assets.ts'
import {FACTIONS} from '../../units/sc2-terran.ts'
import {dayPeriods} from '../day-periods.ts'
import {AiDebugControl} from './gm-ai.mjs'
import {CheatControl} from './gm-cheats.mjs'
import {DeathControl} from './gm-death.mjs'
import {MarineControl} from './gm-marine.mjs'
import {ReaperControl} from './gm-reaper.mjs'
import {TerrainLabControls} from './terrain-lab-controls.mjs'
import {BIOMES,isAtlasStyle} from './environment/index.mjs'
import {hasRelief,stormRegion} from '../../domain/shared.ts'
import {formatQualitySummary, GRAPHICS_PRESETS, QUALITY_PROFILES} from '../quality.ts'

/** Environment settings and separate, explicitly labelled match actions. */
export class EnvironmentControls {
  opened=false
  blocked=false
  disposed=false
  constructor(parent,configure,snapshot,selectMap,overview,debugDeath,focusStorm,inspectMap,gmUnits,debugMarine,reaperDesk,debugAi,debugCheat,focusLab,setTerrainStyle,locateStyle){
    this.snapshot=snapshot;this.configure=configure
    this.selectMap=selectMap
    this.gmUnits=gmUnits
    this.root=document.createElement('section')
    this.root.id='environment-controls'
    this.root.setAttribute('aria-label','GM 单位与场景控制')
    this.root.innerHTML=`<style>
#environment-controls{position:fixed;right:14px;top:calc(var(--top,44px) + 10px);z-index:31;color:#e3e4d8;font:12px/1.45 "PingFang SC","Microsoft YaHei",system-ui,sans-serif;user-select:none}
#environment-controls *{box-sizing:border-box}
#environment-controls[hidden],#environment-controls [hidden]{display:none!important}
#environment-controls button,#environment-controls select{font:inherit;color:inherit;cursor:pointer}
#environment-controls button:focus-visible,#environment-controls select:focus-visible,#environment-controls input:focus-visible{outline:2px solid #dfc88e;outline-offset:3px}
#gm-toggle{display:flex;align-items:center;gap:9px;margin-left:auto;min-height:32px;padding:5px 11px;border:1px solid #697974;background:linear-gradient(#35433f,#1c2929);box-shadow:0 2px 8px #0005;color:#f2dfaa;letter-spacing:.08em}
#gm-toggle[aria-expanded=true]{background:#202b29;border-color:#c5ab70}
#gm-toggle strong{font-size:12px;letter-spacing:.12em}
#gm-summary{font-size:11px;color:#c5cdc2;letter-spacing:0;font-weight:400}
#gm-panel{width:302px;max-width:calc(100vw - 28px);max-height:calc(100vh - var(--top,44px) - var(--bottom,148px) - 62px);overflow:auto;overscroll-behavior:contain;margin-top:7px;border:1px solid #6d7b73;background:#142124f5;box-shadow:0 5px 22px #0007;padding:12px}
#gm-panel header{display:flex;align-items:center;gap:10px;margin:0 0 11px;padding:0 0 9px;border-bottom:1px solid #556157}
#gm-panel h2{font-size:14px;letter-spacing:.10em;margin:0;color:#e7d39e}
#gm-panel header span{font-size:11px;color:#9faa9d}
#gm-close{margin-left:auto;width:25px;height:25px;padding:0;border:1px solid #53645c;background:#263630;color:#ccd4ca;font-size:18px;line-height:1}
#gm-panel .environment-options{display:grid;grid-template-columns:62px minmax(0,1fr);gap:9px 10px;align-items:center}
#gm-panel select{width:100%;min-height:29px;padding:4px 6px;border:1px solid #62736c;background:#253337}
#gm-panel .gm-range{display:grid;grid-template-columns:minmax(0,1fr) 36px;gap:6px;align-items:center;min-width:0}
#environment-map-enter{grid-column:1/-1;min-height:30px;border:1px solid #8c7b55;background:#3b3d2b;color:#f2dfa2}
#gm-panel #environment-scene-status{grid-column:1/-1;white-space:normal;overflow-wrap:anywhere;text-align:left;color:#c6d6c6}
#gm-panel #environment-scene-status[data-error=true]{color:#ffc3a4}
#environment-scene-focus,#environment-foundry-compare{grid-column:1/-1;min-height:29px;border:1px solid #657873;color:#cde5d4;background:#243b39}
#environment-weather-follow{grid-column:1/-1;min-height:29px;border:1px solid #8c7b55;background:#3b3d2b;color:#f2dfa2}
#gm-panel #environment-weather-note{grid-column:1/-1;white-space:normal;text-align:left}
#environment-map-load{grid-column:1/-1;min-height:29px;border:1px solid #62736c;background:#253337}
#environment-map-info{grid-column:1/-1;white-space:normal;overflow-wrap:anywhere;color:#c6d6c6;font-size:11px}
#environment-map-info[data-error=true]{color:#ffc3a4}
#environment-map-status{grid-column:1/-1;white-space:normal;text-align:left;color:#b8c8c0;font-size:11px;margin-bottom:3px}
#environment-map-overview{grid-column:1/-1;min-height:28px;border:1px solid #52645f;background:#253a3e}
#environment-storm-views{grid-column:1/-1;display:flex;gap:5px}
#environment-storm-views button{flex:1;padding:6px 0;border:1px solid #52645f;background:#253a3e}
#environment-map-panel,#gm-roster-panel{border-bottom:1px solid #556157;margin-bottom:11px;padding-bottom:8px}
#environment-map-panel summary,#gm-roster-panel summary{cursor:pointer;color:#d8c395;min-height:23px}
#environment-map-panel summary span,#gm-roster-panel summary span{float:right;color:#aab7a8;font-size:11px}
#environment-map-panel[open] summary,#gm-roster-panel[open] summary{margin-bottom:9px}
#gm-roster-enter{grid-column:1/-1;min-height:30px;border:1px solid #8c7b55;background:#3b3d2b;color:#f2dfa2}
#gm-roster-status{grid-column:1/-1;white-space:normal;text-align:left;color:#b8c8c0;font-size:11px}
#gm-panel input[type=range]{width:100%;min-width:0;margin:0;accent-color:#c7ad72;cursor:pointer}
#gm-panel output{font-size:11px;font-variant-numeric:tabular-nums;color:#e0cf9e;text-align:right;white-space:nowrap}
#gm-panel fieldset{border:0;border-top:1px solid #556157;margin:12px 0 0;padding:10px 0 0}
#gm-panel legend{float:left;padding:0;font-size:11px;color:#aab7a8;letter-spacing:.06em;width:100%;margin-bottom:7px}
#gm-panel .gm-switches{display:grid;grid-template-columns:1fr 1fr;gap:7px 10px;clear:both}
#gm-panel .gm-switches label{display:flex;align-items:center;gap:5px;min-height:23px;cursor:pointer;white-space:nowrap}
#gm-panel input[type=checkbox]{accent-color:#d2b676;margin:0;width:14px;height:14px;cursor:pointer}
#environment-message{display:block;margin:10px 0 0;padding-top:9px;border-top:1px solid #44564d;font-size:11px;line-height:1.6;color:#aebdaf;text-align:left!important;white-space:normal!important}
#environment-message[data-error=true]{color:#f2bb93}
@media(max-width:720px){#environment-controls{right:9px}#gm-panel{width:278px;padding:10px}#gm-summary{max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#gm-panel .environment-options{grid-template-columns:58px minmax(0,1fr);gap:8px}}
</style>
<button id="gm-toggle" type="button" aria-label="打开 GM 面板" aria-controls="gm-panel" aria-expanded="false" hidden><strong>GM</strong><span id="gm-summary"></span></button>
<div id="gm-panel" role="region" aria-labelledby="gm-title" hidden>
  <header><h2 id="gm-title">GM 面板</h2><span>单位与场景</span><button id="gm-close" type="button" aria-label="关闭 GM 面板">×</button></header>
  <details id="gm-roster-panel" open><summary>兵种与配音<span>外观与配音实时切换</span></summary><div class="environment-options">
    <label for="gm-skin-mode">兵种版本</label><select id="gm-skin-mode"><option value="custom">新做兵种优先（含死神 01M）</option><option value="sc2">星际 II 原版兵种模型</option></select>
    <label for="gm-voice-lang">全局配音</label><select id="gm-voice-lang"><option value="en">英文原声（默认）</option><option value="zh">中文配音</option></select>
    <label for="gm-player-race">我方种族</label><select id="gm-player-race"><option value="terran">${FACTIONS.terran} Terran</option><option value="zerg">异虫 Zerg</option><option value="protoss">星灵 Protoss</option></select>
    <label for="gm-ai-race">敌方电脑</label><select id="gm-ai-race"><option value="none">无电脑 AI（训练待命）</option><option value="terran">电脑 AI · ${FACTIONS.terran}</option><option value="zerg">电脑 AI · 异虫</option><option value="protoss">电脑 AI · 星灵</option></select>
    <label for="gm-roster-rule">对局规则</label><select id="gm-roster-rule"><option value="sc2:custom">星际 II 三族 · 融合新做火蝠 07</option><option value="sc2:sc2">星际 II 三族 · 纯原版兵种规则</option><option value="training:custom">断层前线 · 训练场 01</option><option value="classic:custom">断层前线 · 标准开局</option></select>
    <button id="gm-roster-enter" type="button">切换所选种族与规则（新局）</button>
    <output id="gm-roster-status" aria-live="polite"></output>
  </div></details>
  <details id="environment-map-panel"><summary>地图演练<span>进入将开启新局</span></summary><div class="environment-options">
    <label for="environment-map">地图演练</label><select id="environment-map"><option value="ashes">灰烬之地 · 双人雨林遗址训练场</option><option value="coastal">断潮矿湾 · 双基地演练</option><option value="storm">风暴矿脊 · 四高台</option><option value="training">原训练矿区 · 旧平地基线</option></select>
    <button type="button" id="environment-map-load">选择本地地图…</button>
    <input id="environment-map-file" type="file" accept=".scm,.scx,.w3m,.w3x,.json,application/json" hidden>
    <output id="environment-map-info" aria-live="polite">SCM、SCX、W3M、W3X 或 JSON · 2–8 个出生点 · 自动匹配原图风貌</output>
    <button id="environment-map-enter" type="button">进入所选地图（新局）</button><button id="environment-map-overview" type="button">地形总览</button><output id="environment-map-status"></output>
    <div id="environment-storm-views" hidden aria-label="地貌定位"><button type="button" data-focus="base">主矿</button><button type="button" data-focus="pass">坡口</button><button type="button" data-focus="river">河湾</button><button type="button" data-focus="ford">中路</button></div>
  </div></details><div class="environment-options">
    <label for="environment-scene">场景风貌</label><select id="environment-scene" aria-describedby="environment-scene-status">
      <option value="original">跟随原图</option>
      <option value="whitebox">坐标白盒</option><option value="terrain">矿区地表</option>
      <optgroup label="当前地图 · 同局切换">
        <option value="tree">丛林·盘根抱石</option><option value="road">工业·风纹地表</option>
      </optgroup>
    </select>
    <output id="environment-scene-status" aria-live="polite" hidden></output>
    <button type="button" id="environment-scene-focus" hidden></button>
    <button type="button" id="environment-foundry-compare" hidden></button>
    <label for="environment-daytime">昼夜时刻</label><select id="environment-daytime">
      <option value="follow">跟随对局时钟</option>
      ${dayPeriods.map(p=>`<option value="${p.id}">${p.name} · ${p.sample.clock24}</option>`).join('')}
    </select>
    <label for="environment-weather">天气预览</label><select id="environment-weather"><option value="clear">晴天</option><option value="rain">降雨</option><option value="snow">降雪</option><option value="sand">沙尘暴</option><option value="wind">阵风</option></select>
    <label for="environment-wind">全局风力</label><div class="gm-range"><input id="environment-wind" aria-label="全局风力" type="range" min="0" max="100" step="1" aria-describedby="environment-wind-value"><output id="environment-wind-value" for="environment-wind"></output></div>
    <label for="environment-direction">风向</label><div class="gm-range"><input id="environment-direction" aria-label="全局风向" type="range" min="-180" max="180" step="1" aria-describedby="environment-direction-value"><output id="environment-direction-value" for="environment-direction"></output></div>
    <label for="environment-intensity">雨雪沙量</label><div class="gm-range"><input id="environment-intensity" aria-label="天气强度" type="range" min="0" max="100" step="1" aria-describedby="environment-intensity-value"><output id="environment-intensity-value" for="environment-intensity"></output></div>
    <label id="environment-snow-depth-label" for="environment-snow-depth" hidden>积雪厚度</label><div id="environment-snow-depth-row" class="gm-range" hidden><input id="environment-snow-depth" type="range" min="0" max="150" step="5" value="100" aria-describedby="environment-snow-depth-value" title="调节积雪厚度上限。积雪随降雪量和时间增加，雨雪沙量调到 0% 后逐渐融化。"><output id="environment-snow-depth-value" for="environment-snow-depth">100%</output></div>
    <label for="environment-thunder">雷暴</label><div class="gm-range"><input id="environment-thunder" aria-label="独立雷暴" type="range" min="0" max="100" step="1" aria-describedby="environment-thunder-value"><output id="environment-thunder-value" for="environment-thunder"></output></div>
    <output id="environment-weather-note" hidden></output>
    <button type="button" id="environment-weather-follow" hidden>恢复跟随对局天气</button>
  </div>
  <fieldset><legend>显示内容</legend><div class="gm-switches">
    <label><input id="environment-weather-visible" type="checkbox">天气特效</label>
    <label><input id="environment-vegetation" type="checkbox">植被与破旗</label>
    <label><input id="environment-creep" type="checkbox">菌毯</label>
    <label><input id="environment-battle-lights" type="checkbox">动态光源</label>
    <label><input id="environment-fog" type="checkbox">地形迷雾</label>
  </div></fieldset>
  <fieldset><legend>渲染管线</legend><div class="environment-options">
    <label for="environment-quality">画质档位</label><select id="environment-quality" aria-label="画质与性能档位">${GRAPHICS_PRESETS.map(({id,tip})=>`<option value="${id}" title="${tip}">${id==='auto'?'自动适配（推荐）':QUALITY_PROFILES[id].label}</option>`).join('')}</select>
    <label for="environment-upscaler">超分辨率</label><select id="environment-upscaler" aria-label="WebGPU 超分辨率模式"><option value="off">关闭（原生分辨率）</option><option value="native-aa">FSR 原生锐化 (1.0×)</option><option value="quality">FSR 质量 (1.5×)</option><option value="balanced">FSR 均衡 (1.7×)</option><option value="performance">FSR 性能 (2.0×)</option></select>
    <output id="environment-backend-status" style="grid-column:1/-1;text-align:left;color:#b8c8c0;white-space:normal"></output>
  </div></fieldset>
  <output id="environment-message" aria-live="polite"></output>
</div>`
    parent.append(this.root)
    this.toggle=this.root.querySelector('#gm-toggle')
    this.panel=this.root.querySelector('#gm-panel')
    this.close=this.root.querySelector('#gm-close')
    this.abort=new AbortController();const options={signal:this.abort.signal}
    if(debugDeath) this.death=new DeathControl(this.panel,debugDeath,options)
    if(debugMarine) this.marine=new MarineControl(this.panel,debugMarine,options)
    this.controlOptions=options
    if(debugAi)this.aiDebug=new AiDebugControl(this.panel,debugAi,options)
    if(debugCheat)this.cheats=new CheatControl(this.panel,debugCheat,options)
    this.lab=new TerrainLabControls(this.panel,{configure,focusLab,refresh:()=>this.refresh()},options)
    this.toggle.addEventListener('click',()=>this.setOpen(!this.opened),options)
    this.close.addEventListener('click',()=>this.setOpen(false),options)
    const skinSelect=this.root.querySelector('#gm-skin-mode')
    const langSelect=this.root.querySelector('#gm-voice-lang')
    const pRaceSelect=this.root.querySelector('#gm-player-race')
    const aiRaceSelect=this.root.querySelector('#gm-ai-race')
    const ruleSelect=this.root.querySelector('#gm-roster-rule')
    if(wc3ModelPacks.wc3_hpea)for(const [id, label] of Object.entries(FACTIONS)){
      if(!id.startsWith('wc_'))continue
      pRaceSelect.add(new Option(label,id))
      aiRaceSelect.add(new Option('电脑 AI · '+label,id))
    }
    if(wc3ModelPacks.wc3_hpea)for(const [id, title] of [['starcraft','星际规则'],['warcraft','魔兽规则']]){
      ruleSelect.add(new Option(title+' · 新人类','sc2:custom:'+id))
      ruleSelect.add(new Option(title+' · 经典人族','sc2:sc2:'+id))
    }
    const ruleEnter=this.root.querySelector('#gm-roster-enter')
    const mapControl=id=>this.root.querySelector('#environment-map'+id)
    const menu=mapControl(''),file=mapControl('-file'),load=mapControl('-load'),enter=mapControl('-enter')
    const scene=this.root.querySelector('#environment-scene')
    this.atlasOptions=document.createElement('optgroup')
    this.atlasOptions.label='其他地貌 · 同局切换'
    for(const [id,biome] of Object.entries(BIOMES)){
      const option=document.createElement('option')
      option.value=id
      option.textContent=biome.name
      this.atlasOptions.append(option)
    }
    scene.append(this.atlasOptions)
    const sceneStatus=this.root.querySelector('#environment-scene-status')
    const locate=this.root.querySelector('#environment-scene-focus')
    this.root.querySelector('#environment-foundry-compare').addEventListener('click',()=>{
      const active=snapshot().foundryDetail
      if(active===undefined)return
      configure({foundryDetail:!active})
      this.refresh()
    },options)
    locate.addEventListener('click',()=>{
      if(!locateStyle?.())showSceneStatus(snapshot().vegetation===false?'没有可定位的地标。可在「显示内容」中开启植被。':'这张地图没有适合放置该地标的区域。')
      else showSceneStatus()
      this.refresh()
    },options)
    const showSceneStatus=(text='',error=false)=>{
      sceneStatus.textContent=text
      sceneStatus.dataset.error=String(error)
      sceneStatus.hidden=!text
    }
    const setBusy=busy=>{
      menu.disabled=load.disabled=scene.disabled=locate.disabled=busy
      enter.disabled=this.lab.enter.disabled=this.lab.nightEnter.disabled=busy||!selectMap
      ruleEnter.disabled=busy||!this.gmUnits?.onApplyRoster
    }
    setBusy(false)
    const unitState=this.gmUnits?.state?.()
    this.pendingRule=unitState?`${unitState.scenario}:${unitState.scenario==='sc2'?unitState.rosterMode:'custom'}`:'sc2:custom'
    this.pendingPlayerRace=unitState?.playerRace??'terran'
    this.pendingAiRace=unitState?.aiProfile==='none'?'none':(unitState?.aiRace??'terran')
    skinSelect.disabled=!this.gmUnits?.onSkinMode
    langSelect.disabled=!this.gmUnits?.onVoiceLang
    pRaceSelect.disabled=aiRaceSelect.disabled=ruleSelect.disabled=!this.gmUnits?.onApplyRoster
    skinSelect.addEventListener('change',()=>{
      this.gmUnits?.onSkinMode?.(skinSelect.value)
      this.refresh()
    },options)
    langSelect.addEventListener('change',()=>{
      this.gmUnits?.onVoiceLang?.(langSelect.value)
      this.refresh()
    },options)
    pRaceSelect.addEventListener('change',()=>{
      this.pendingPlayerRace=pRaceSelect.value
      this.refresh()
    },options)
    aiRaceSelect.addEventListener('change',()=>{
      this.pendingAiRace=aiRaceSelect.value
      this.refresh()
    },options)
    ruleSelect.addEventListener('change',()=>{
      this.pendingRule=ruleSelect.value
      this.refresh()
    },options)
    ruleEnter.addEventListener('click',async ()=>{
      if(!this.gmUnits?.onApplyRoster)return
      const [scenario,rosterMode,rules]=this.pendingRule.split(':')
      setBusy(true)
      pRaceSelect.disabled=aiRaceSelect.disabled=ruleSelect.disabled=true
      try{
        await this.gmUnits.onApplyRoster(scenario,rosterMode||'custom',this.pendingPlayerRace,this.pendingAiRace,rules)
      }finally{
        pRaceSelect.disabled=aiRaceSelect.disabled=ruleSelect.disabled=false
        setBusy(false)
        this.refresh()
      }
    },options)
    const initialMap=snapshot().map??'training'
    if(gmUnits?.belShirAvailable)menu.add(new Option('贝尔石 · SC2 丛林欢迎你','belshir'))
    this.pendingMap=initialMap==='lab'?menu.options[0].value:initialMap
    const info=mapControl('-info')
    if(!wc3ModelPacks.wc3_hpea){
      file.accept='.scm,.scx,.json,application/json'
      info.textContent='SCM、SCX 或 JSON · 2–8 个出生点 · 自动匹配原图风貌'
    }
    const hint=info.textContent
    const tell=(message,error=false)=>{info.textContent=message;info.dataset.error=String(error)}
    const belShirSummary='贝尔石 · 144 × 168 格 · 2 个出生点 · 原图地表、山崖和装饰物 · 本机研究用'
    menu.addEventListener('change',()=>{
      this.pendingMap=menu.value
      tell(menu.value==='local'?this.localSummary:menu.value==='belshir'?belShirSummary:hint)
      this.refresh()
    },options)
    load.addEventListener('click',()=>file.click(),options)
    file.addEventListener('change',async ()=>{
      const next=file.files?.[0]
      if(!next)return
      file.value=''
      setBusy(true)
      tell('正在读取 '+next.name+'…')
      try{
        const summary=await inspectMap(next)
        let entry=menu.querySelector('[value="local"]')
        if(!entry){entry=document.createElement('option');entry.value='local';menu.append(entry)}
        entry.textContent='本地 · '+next.name
        this.pendingMap='local'
        this.localSummary=summary
        tell(summary)
      }catch(error){
        tell('未切换地图。'+(error.message||'请检查文件格式'),true)
      }finally{
        setBusy(false)
        this.refresh()
      }
    },options)
    const enterLab=async night=>{
      setBusy(true)
      this.lab.message('正在加载丛林和工业区…')
      try{
        await selectMap('lab',night?'shift':'tree')
        if(this.disposed)return
        if(night)this.setOpen(false)
        this.lab.message('')
      }catch(error){
        this.lab.message(error?.message||'无法进入地貌测试，请重试。',true)
      }finally{
        setBusy(false)
        if(!this.disposed)this.refresh()
      }
    }
    this.lab.enter.addEventListener('click',()=>enterLab(false),options)
    this.lab.nightEnter.addEventListener('click',()=>enterLab(true),options)
    // After panning away, allow the same landmark to be chosen again.
    scene.addEventListener('pointerdown',()=>{if(this.lastMap==='lab')this.refresh()},options)
    scene.addEventListener('change',async ()=>{
      if(scene.disabled)return
      const choice=scene.value
      showSceneStatus()
      if((choice==='whitebox'||choice==='terrain')&&(this.lastMap==='lab'||!setTerrainStyle)){
        configure({scene:choice})
        this.refresh()
        return
      }
      if(choice!=='whitebox'&&choice!=='terrain'&&choice!=='original'&&choice!=='tree'&&choice!=='road'&&!isAtlasStyle(choice))return
      if(snapshot().map==='lab'){
        if(choice==='original'||isAtlasStyle(choice)){this.refresh();return}
        configure({scene:'terrain'})
        focusLab?.(choice)
        this.refresh()
        return
      }
      // A style applies to the current map. Only the separate lab button
      // starts a new match and only lab landmarks reposition the camera.
      const focused=document.activeElement===scene
      setBusy(true)
      scene.setAttribute('aria-busy','true')
      showSceneStatus(choice==='road'&&snapshot().map==='storm'
        ?'正在准备工业风貌，完成后自动切换。'
        :'正在加载'+scene.selectedOptions[0].textContent+'…')
      try{
        if(!setTerrainStyle)throw Error('当前场景暂不支持切换地貌。')
        await setTerrainStyle(choice)
        showSceneStatus()
      }catch(error){
        showSceneStatus(error?.message||'地貌加载失败，请重试。',true)
      }finally{
        scene.removeAttribute('aria-busy')
        setBusy(false)
        if(!this.disposed){
          this.refresh()
          if(focused&&this.opened&&document.activeElement===document.body)scene.focus({preventScroll:true})
        }
      }
    },options)
    enter.addEventListener('click',async ()=>{
      const map=this.pendingMap
      setBusy(true)
      if(map==='local')tell('正在读取地形并安排出生区…')
      if(map==='belshir')tell('正在装配贝尔石地貌与原图装饰物…')
      try{
        await selectMap(map)
        if(map==='local')tell(this.localSummary)
        if(map==='belshir')tell(belShirSummary)
      }catch(error){
        tell(error.message||'地图无法打开，请选择其他文件',true)
      }finally{
        setBusy(false)
        this.refresh()
      }
    },options)
    this.root.querySelector('#environment-map-overview').addEventListener('click',()=>{overview?.();this.refresh()},options)
    for(const button of this.root.querySelectorAll('[data-focus]')){
      button.addEventListener('click',()=>focusStorm?.(button.dataset.focus),options)
    }
    // The global game shortcuts listen on window. Handle Escape before them
    // even when the player has returned focus to the battlefield, but keep all
    // native select/range behaviour for other keys.
    window.addEventListener('keydown',event=>{
      if(!this.opened||this.blocked||event.isComposing||event.key!=='Escape')return
      event.preventDefault();event.stopImmediatePropagation()
      this.consumeEscapeUp=true
      this.setOpen(false)
    },{...options,capture:true})
    window.addEventListener('keyup',event=>{
      if(event.key==='Escape'&&this.consumeEscapeUp){event.stopImmediatePropagation();this.consumeEscapeUp=false}
    },{...options,capture:true})
    // Keydown can issue commands and is isolated. Keyup must still release a
    // pan/B chord that began on the battlefield before focus moved into GM.
    // The existing input adapter only releases held state on keyup; Escape's
    // own release is consumed above together with the close gesture.
    for(const event of ['keydown','pointerdown','pointerup'])this.root.addEventListener(event,e=>e.stopPropagation(),options)
    const bind=(id,event,key,read)=>this.root.querySelector('#'+id).addEventListener(event,e=>{configure({[key]:read(e.target)});this.refresh()},options)
    bind('environment-daytime','change','daytime',e=>e.value)
    bind('environment-weather','change','weather',e=>e.value)
    this.root.querySelector('#environment-weather-follow').addEventListener('click',()=>{
      configure({followWeather:true})
      this.refresh()
      this.root.querySelector('#environment-weather').focus({preventScroll:true})
    },options)
    bind('environment-wind','input','windStrength',e=>Number(e.value)*.03)
    bind('environment-direction','input','windDirection',e=>Number(e.value))
    bind('environment-intensity','input','intensity',e=>Number(e.value)/100)
    bind('environment-snow-depth','input','snowDepth',e=>Number(e.value)/100)
    bind('environment-thunder','input','thunder',e=>Number(e.value)/100)
    bind('environment-weather-visible','change','weatherVisible',e=>e.checked)
    bind('environment-vegetation','change','vegetation',e=>e.checked)
    this.root.querySelector('#environment-creep').addEventListener('change',e=>{
      const s=this.snapshot(),checked=e.target.checked
      if(s.diagnostics?.liveCreep){
        configure({liveCreep:checked})
      }else{
        configure({creep:checked,liveCreep:checked})
      }
      this.refresh()
    },options)
    bind('environment-fog','change','fogVisible',e=>e.checked)
    bind('environment-battle-lights','change','battleLights',e=>e.checked)
    bind('environment-quality','change','qualityMode',e=>e.value)
    bind('environment-upscaler','change','upscalerMode',e=>e.value)
    // Attaching the desk refreshes the panel, including all biome options.
    // Delayed and preloaded desks must see the same fully built controls.
    if(reaperDesk)this.attachReaperDesk(reaperDesk)
    else this.refresh()
  }
  attachReaperDesk(reaperDesk){
    if(this.disposed||this.reaper||!reaperDesk)return
    this.reaper=new ReaperControl(this.panel,reaperDesk,this.controlOptions)
    const before=this.aiDebug?.root??this.cheats?.root??this.panel.querySelector('#gm-roster-panel')
    if(before&&before.parentElement===this.panel)this.panel.insertBefore(this.reaper.root,before)
    this.refresh()
  }
  openMaps(){
    this.root.querySelector('#environment-map-panel').open=true
    this.setOpen(true,false)
  }
  openReaper(){
    this.setOpen(true,false)
    if(!this.opened||!this.reaper)return
    this.reaper.root.open=true
    this.panel.scrollTop=this.reaper.root.getBoundingClientRect().top-this.panel.getBoundingClientRect().top-8
  }
  setGmVisible(visible){
    if(this.disposed||this.blocked)return
    this.toggle.hidden=!visible
    this.setOpen(visible,false)
  }
  setOpen(open,focus=true){
    if(this.disposed)return
    this.opened=!!open&&!this.blocked
    if(!this.opened)this.reaper?.close()
    this.panel.hidden=!this.opened
    this.toggle.setAttribute('aria-expanded',String(this.opened))
    this.toggle.setAttribute('aria-label',this.opened?'收起 GM 面板':'打开 GM 面板')
    if(this.opened){
      this.toggle.hidden=false
      this.refresh()
      this.panel.scrollTop=0
      if(focus){
        const target=this.lastMap==='lab'?'#gm-terrain-lab summary':'#environment-scene'
        this.root.querySelector(target).focus({preventScroll:true})
      }
    }
    else if(focus&&!this.blocked&&!this.toggle.hidden)this.toggle.focus()
  }
  refreshWeather(s){
    const q=id=>this.root.querySelector('#environment-'+id)
    const wind=Math.round((s.windStrength??.75)/3*100),direction=Math.round(s.windDirection??-18),intensity=Math.round((s.intensity??.75)*100),thunder=Math.round((s.thunder??0)*100)
    for(const [id,value,text] of [['wind',wind,wind+'%'],['direction',direction,direction+'°'],['intensity',intensity,intensity+'%'],['thunder',thunder,thunder+'%']]){q(id).value=value;q(id+'-value').textContent=text}
  }
  refresh(){
    const s=this.snapshot(),q=id=>this.root.querySelector('#environment-'+id)
    const us=this.gmUnits?.state?.()
    if(us){
      const activeRule=`${us.scenario}:${us.scenario==='sc2'?us.rosterMode:'custom'}`+(us.rules?':'+us.rules:'')
      if(this.lastActiveRule!==activeRule){this.pendingRule=activeRule;this.lastActiveRule=activeRule}
      const activePR=us.playerRace??'terran'
      const activeAR=us.aiProfile==='none'?'none':(us.aiRace??'terran')
      if(this.lastActivePR!==activePR){this.pendingPlayerRace=activePR;this.lastActivePR=activePR}
      if(this.lastActiveAR!==activeAR){this.pendingAiRace=activeAR;this.lastActiveAR=activeAR}
      this.root.querySelector('#gm-skin-mode').value=us.skinMode??'custom'
      this.root.querySelector('#gm-voice-lang').value=us.voiceLang??'en'
      this.root.querySelector('#gm-player-race').value=this.pendingPlayerRace
      this.root.querySelector('#gm-ai-race').value=this.pendingAiRace
      const rules=this.root.querySelector('#gm-roster-rule')
      const needsRules=this.pendingPlayerRace.startsWith('wc_')||this.pendingAiRace.startsWith('wc_')||
        (s.map==='local'&&stormRegion('local').crosscraft?.source==='warcraft')
      for(const option of rules.options)option.disabled=needsRules&&option.value.split(':').length<3
      if(needsRules&&this.pendingRule.split(':').length<3)this.pendingRule='sc2:'+us.rosterMode+':starcraft'
      rules.value=this.pendingRule
      const raceTitle=FACTIONS
      const enemySummary=us.aiProfile==='none'
        ?`无电脑 AI（${raceTitle[us.aiRace]||FACTIONS.terran}待命）`
        :`AI ${raceTitle[us.aiRace]||FACTIONS.terran}`
      const ruleText=us.rules
        ?`${us.rules==='warcraft'?'魔兽规则':'星际规则'} · ${raceTitle[activePR]} vs ${enemySummary}`
        :us.scenario==='sc2'
        ?`当前：星际 II ${raceTitle[activePR]||FACTIONS.terran} vs ${enemySummary}（${us.rosterMode==='custom'?'保留自研火蝠 07':'纯原版规则'}）。`
        :(us.scenario==='classic'?'当前：断层前线标准开局。':'当前：断层前线训练场 01。')
      const skinText=us.skinMode==='sc2'?'外观：全星际 II 原版模型':'自有外观 · 火蝠 07 / 机枪兵 12 B2 / 死神 01M'
      const langText=us.voiceLang==='en'?'英文配音':'中文配音'
      this.root.querySelector('#gm-roster-status').textContent=`${ruleText} ${skinText} · ${langText}。`
    }
    const map=s.map??'training'
    const lab=map==='lab'
    this.lab?.refresh(s)
    // The lab has its own entry. Keep the map picker on the previous layout.
    const belShir=map==='local'&&!!stormRegion(map).belShir
    if(this.lastMap!==map||this.lastBelShir!==belShir){
      q('scene-status').hidden=true
      q('scene-status').textContent=''
      if(!lab)this.pendingMap=belShir?'belshir':map
      this.lastMap=map
      this.lastBelShir=belShir
      const names=belShir?{base:'主矿',pass:'坡道',river:'神殿水庭',ford:'林中瀑布'}:
        {base:'主矿',pass:'坡口',river:'河湾',ford:'中路'}
      for(const button of q('storm-views').querySelectorAll('button'))button.textContent=names[button.dataset.focus]
    }
    q('map').value=this.pendingMap
    q('map-status').textContent=map==='ashes'?'灰烬之地 · 双人训练场。默认装配丛林·雨林遗址风貌，可随时切换原图熔岩或其他地貌。':map==='storm'?'风暴矿脊 · 双方各两座基地。下方定位会关闭地形迷雾，敌军仍需侦察。':map==='coastal'?'当前：断潮矿湾。两队各合控两座基地；巨兽/营地/泵站仅作场景标记。':'当前：原训练矿区。风貌切换不重开；地图演练按钮会开启新局。'
    const relief=hasRelief(map)&&!lab
    if(lab)q('map-status').textContent='当前为双区地貌测试。用「场景风貌」切换观察位置。'
    if(map==='local')q('map-status').textContent='本地布局 · '+(s.originalName??'原图风貌')+'。定位会关闭地形迷雾，敌军仍需侦察。'
    q('storm-views').hidden=!relief
    if(relief)for(const button of q('storm-views').querySelectorAll('button')){
      button.disabled=!stormRegion(map).views[button.dataset.focus]
    }
    const hasLiveCreep=!!s.diagnostics?.liveCreep
    const sc2Capable=!!s.diagnostics?.sc2CreepCapable
    q('creep').disabled=map!=='training'&&!hasLiveCreep&&!sc2Capable
    const picker=q('scene'),site=lab?s.labSite:s.style
    const original=picker.querySelector('[value="original"]')
    original.hidden=original.disabled=lab
    original.textContent=s.originalName?'跟随原图 · '+s.originalName:'跟随原图'
    this.atlasOptions.disabled=this.atlasOptions.hidden=lab
    picker.querySelector('[value="road"]').textContent=lab?'工业·基地干道':'工业·风纹地表'
    const locate=q('scene-focus')
    locate.hidden=(!s.style||s.originalStats?.props===0)&&!s.returnView
    const compare=q('foundry-compare')
    compare.hidden=s.foundryDetail===undefined
    compare.textContent=s.foundryDetail?'对照原厂':'显示试点'
    const quick=this.root.querySelector('#storm-foundry-actions')
    if(quick){
      quick.hidden=compare.hidden
      quick.querySelector('#storm-foundry-compare').textContent=compare.textContent
    }
    const destination=!compare.hidden?'定位河岸铸造厂':isAtlasStyle(s.style)?'定位地标':s.style==='tree'?'定位盘根抱石':'定位工业设施'
    locate.textContent=s.returnView?'返回原视角':destination+(s.fogVisible?' · 暂隐地形迷雾':'')
    const style=s.scene==='terrain'&&(site==='tree'||site==='road'||isAtlasStyle(site))?site:null
    const terrainName={lab:'双区地貌',local:'基础地表 · 山脊',ashes:'基础地表 · 山脊',storm:'风暴矿脊',coastal:'断潮矿湾'}[map]??'矿区地表'
    const follow=!lab&&s.following&&s.scene==='terrain'
    const scene=follow?s.originalName:style?picker.querySelector('[value="'+style+'"]').textContent:s.scene==='terrain'?terrainName:'坐标白盒'
    const weather={clear:'晴天',rain:'降雨',snow:'降雪',sand:'沙尘暴',wind:'阵风'}[s.weather]??'晴天'
    picker.querySelector('[value="terrain"]').textContent=lab?'双区地貌':relief?'基础地表 · 山脊':map==='coastal'?'海岸地表':'矿区地表'
    picker.querySelector('optgroup').label=lab?'地貌定位 · 同局切换':'当前地图 · 同局切换'
    if(!picker.hasAttribute('aria-busy'))picker.value=follow?'original':style||s.scene
    const daytime=q('daytime')
    daytime.disabled=lab||s.scene==='whitebox'
    daytime.title=lab?'双区地貌使用独立光照':s.scene==='whitebox'?'请先切换到正式地表':'在当前天气下平滑预览昼夜，保留对局时钟'
    daytime.value=s.daytime??'follow'
    q('weather').value=s.weather
    q('weather-follow').hidden=!s.hasBattleWeather||!s.weatherPreview
    q('weather-note').hidden=!s.hasBattleWeather
    q('weather-note').textContent=s.weatherPreview?'仅预览画面。部队移速仍以顶部天气为准。':'正在跟随对局。手动调整天气参数只改变画面。'
    q('snow-depth-label').hidden=q('snow-depth-row').hidden=s.weather!=='snow'
    const depth=Math.round((s.snowDepth??1)*100)
    q('snow-depth').value=depth
    q('snow-depth-value').textContent=depth+'%'
    const perennial=!!s.permanentSnow
    q('snow-depth-label').textContent=perennial?'新增积雪':'积雪厚度'
    q('snow-depth').setAttribute('aria-valuetext',depth===0?(perennial?'0%，仅保留常年积雪':'0%，隐藏地面积雪'):'积雪厚度上限 '+depth+'%')
    this.refreshWeather(s)
    q('weather-visible').checked=s.weatherVisible!==false
    q('vegetation').checked=s.vegetation!==false
    q('creep').checked=hasLiveCreep?s.diagnostics.liveCreepVisible!==false:!!s.creep
    q('battle-lights').checked=s.battleLights!==false
    q('fog').checked=s.fogVisible!==false
    const qSel=q('quality'),upSel=q('upscaler'),upStatus=q('backend-status')
    if(qSel)qSel.value=s.quality?.mode??'auto'
    if(upSel&&upStatus){
      const up=s.upscaler
      const supported=Boolean(up?.supported)
      upSel.disabled=!supported
      upSel.value=supported?(up.mode??'off'):'off'
      const backendText=s.renderBackend??up?.backend??'WebGPU'
      const resText=up?.active&&up.renderWidth&&up.displayWidth
        ?` · ${up.renderWidth}×${up.renderHeight} → ${up.displayWidth}×${up.displayHeight}`
        :up?.preparing?' · 正在编译 FSR 管线…':''
      const qText=s.quality?formatQualitySummary(s.quality):''
      const backendPart=supported
        ?`后端：${backendText}${resText}`
        :`后端：${backendText}（FSR 超分仅 WebGPU 可用）`
      upStatus.textContent=qText?`画质：${qText} ｜ ${backendPart}`:backendPart
    }
    const daytimeLabel=lab?'':dayPeriods.find(p=>p.id===s.daytime)?.name??''
    this.root.querySelector('#gm-summary').textContent=s.scene==='whitebox'?scene:scene+' · '+(daytimeLabel?daytimeLabel+' · ':'')+(s.weatherVisible===false?'天气已隐藏':(s.hasBattleWeather&&s.weatherPreview?'预览 ':'')+weather)
    const stats=s.originalStats
    q('message').dataset.error=String(!!(s.error||s.appearanceError))
    q('message').textContent=s.error?'正式地表加载失败，已保留坐标白盒。':
      s.appearanceError?'已保留基础地表。'+s.appearanceError:
      s.scene==='whitebox'?'白盒里可调风力和风向观察排烟。切换地表可查看天气、植被与菌毯。':
      follow&&stats?'原图直接匹配 '+stats.mapped+' / '+stats.tiles+' 格，装饰 '+stats.props+' 处。'+
        (stats.unknown?'未识别 '+stats.unknown+' 处。':'')+(stats.restricted?'已略过铺装与通道件 '+stats.restricted+' 处。':''):
      follow&&belShir?'贝尔石原图 · 地表、山崖和装饰物随昼夜光照与天气变化。':
      follow&&map==='local'?'该布局未提供原始地貌数据，沿用布局基础地表。':
      '场景显示即时生效。雷暴仅在降雨时呈现。'
  }
  render(blocked,view){
    if(this.opened && view) {
      this.death?.render(view)
      this.marine?.render(view)
      this.aiDebug?.render(view)
      this.cheats?.render(view)
      this.reaper?.render()
    }
    const next=!!blocked
    if(next&&!this.blocked){this.blocked=true;this.setOpen(false,false)}
    else this.blocked=next
    if(next)this.toggle.hidden=true
    this.root.hidden=next
  }
  dispose(){if(this.disposed)return;this.reaper?.close();this.disposed=true;this.abort.abort();this.root.remove()}
}
