import {HZ} from '../../domain/shared.ts'
import {FACTIONS} from '../../units/sc2-terran.ts'

const WAVE_LABELS={
  gather:'集结蓄力',
  attack:'全军进攻',
  retreat:'战术撤退',
}

const PROFILE_BADGES={
  none:'未指派 AI · 待命',
  full:'标准对战 AI',
  aggressive:'高压快攻 AI',
  tactical:'纯微操 AI',
  macro:'纯运营 AI',
}

function formatClock(tick){
  if(!Number.isFinite(tick)||tick<0)return '00:00'
  const sec=Math.floor(tick/HZ)
  const mm=String(Math.floor(sec/60)).padStart(2,'0')
  const ss=String(sec%60).padStart(2,'0')
  return `${mm}:${ss}`
}

export class AiDebugControl {
  constructor(panel,triggerAi,options){
    const root=document.createElement('details')
    root.id='gm-ai-panel'
    root.open=true
    root.innerHTML=`<style>
#gm-ai-panel{border-bottom:1px solid #556157;padding-bottom:10px;margin-bottom:10px}
#gm-ai-panel summary{cursor:pointer;color:#d8c395;min-height:22px}
#gm-ai-panel summary span{float:right;color:#aab7a8;font-size:11px}
#gm-ai-panel summary span[data-idle="true"]{color:#f0c483}
#gm-ai-panel[open] summary{margin-bottom:7px}
#gm-ai-panel .gm-ai-assign{display:grid;grid-template-columns:58px minmax(0,1fr);gap:6px 8px;align-items:center;margin-bottom:8px;padding:7px;border:1px solid #566b63;background:#18272b}
#gm-ai-panel .gm-ai-assign label{font-size:11.5px;color:#cbd7cc}
#gm-ai-panel .gm-ai-assign select{width:100%;min-height:28px;padding:3px 6px;border:1px solid #647870;background:#243438;font-size:11.5px}
#gm-ai-panel #gm-ai-assign-btn{grid-column:1/-1;min-height:29px;padding:4px 8px;border:1px solid #a6874e;background:linear-gradient(#534629,#362d1b);color:#f7e2ae;font-weight:700;font-size:11.5px;letter-spacing:.04em}
#gm-ai-panel #gm-ai-assign-btn[data-active="true"]{border-color:#647a74;background:linear-gradient(#2c3f42,#1d2b2e);color:#d7e7e2;font-weight:600}
#gm-ai-panel .gm-ai-telemetry{display:grid;gap:3px;padding:6px 7px;margin-bottom:7px;border:1px solid #485b56;background:#19282c}
#gm-ai-panel #gm-ai-status,#gm-ai-panel #gm-ai-cast{display:block;text-align:left;white-space:normal;font-size:11px;line-height:1.45}
#gm-ai-panel #gm-ai-status{color:#cde0d6}
#gm-ai-panel #gm-ai-cast{color:#e9cfa0}
#gm-ai-panel .gm-ai-toggles{display:grid;gap:4px;margin-bottom:7px}
#gm-ai-panel .gm-ai-toggles label{display:flex;align-items:center;gap:6px;min-height:22px;cursor:pointer;font-size:11.5px;color:#d9e2d8}
#gm-ai-panel .gm-ai-actions{display:grid;grid-template-columns:1fr 1fr;gap:5px}
#gm-ai-panel .gm-ai-actions button{min-height:28px;padding:3px 5px;border:1px solid #5c7672;background:linear-gradient(#294043,#1b2c2f);color:#dceee9;font-size:11.5px}
#gm-ai-panel #gm-ai-attack{border-color:#a56b58;background:linear-gradient(#5d3930,#3d241e);color:#ffdfd1}
#gm-ai-panel #gm-ai-energy,#gm-ai-panel #gm-ai-tech{border-color:#7d7851;background:linear-gradient(#423f29,#2a291c);color:#f3e5b3}
#gm-ai-panel button:hover:enabled{filter:brightness(1.18)}
#gm-ai-panel button:disabled,#gm-ai-panel input:disabled,#gm-ai-panel select:disabled{cursor:default;opacity:.5}
</style>
<summary>敌方电脑 AI<span id="gm-ai-badge">未指派 AI · 待命</span></summary>
<div class="gm-ai-assign">
  <label for="gm-ai-faction">敌方阵营</label>
  <select id="gm-ai-faction">
    <option value="terran">${FACTIONS.terran} Terran</option>
    <option value="zerg">异虫 Zerg</option>
    <option value="protoss">星灵 Protoss</option>
  </select>
  <label for="gm-ai-profile">指派 AI</label>
  <select id="gm-ai-profile">
    <option value="none">无电脑 AI（默认待命 · 不运转）</option>
    <option value="full">标准对战 AI（1Hz 运营 + 4Hz 微操）</option>
    <option value="aggressive">高压快攻 AI（快攻波次 + 4Hz 微操）</option>
    <option value="tactical">纯战术微操 AI（不爆兵 · 仅施法走位）</option>
    <option value="macro">纯宏观运营 AI（基地爆兵 · 关闭微操）</option>
  </select>
  <button type="button" id="gm-ai-assign-btn">▶ 指派并启动电脑 AI</button>
</div>
<div class="gm-ai-telemetry">
  <output id="gm-ai-status" aria-live="polite">等待战局状态…</output>
  <output id="gm-ai-cast">最近微操：尚无施法记录</output>
</div>
<div class="gm-ai-toggles">
  <label title="开启或暂停敌方 4Hz 单兵战术 AI（自动放技能、攻城架起、闪烁、躲避范围技能）"><input id="gm-ai-tactical" type="checkbox">4Hz 技能微操（自动施法 / 变形 / 走位）</label>
  <label title="关闭后敌方基地停止自动采矿爆兵与集结拉回，便于在空地单独测试敌兵放技能"><input id="gm-ai-macro" type="checkbox">1Hz 宏观运营（基地爆兵 / 波次集结）</label>
</div>
<div class="gm-ai-actions">
  <button type="button" id="gm-ai-energy" disabled title="为场上双方所有单位补满能量并清零技能冷却">补满能量+清冷却</button>
  <button type="button" id="gm-ai-tech" disabled title="为双方一键解锁全部需要研发的兵种技能与攻防升级（如闪烁、灵能风暴、兴奋剂、隐形、大和炮、冲锋等）">解锁全技能科技</button>
  <button type="button" id="gm-ai-attack" disabled title="立即命令敌方现有作战部队向我方发起进攻波次">强制全军进攻</button>
  <button type="button" id="gm-ai-retreat" disabled title="立即命令敌方作战部队收起架设并退回集结点">强制全军撤退</button>
</div>`

    this.root=root
    this.badge=root.querySelector('#gm-ai-badge')
    this.factionSelect=root.querySelector('#gm-ai-faction')
    this.profileSelect=root.querySelector('#gm-ai-profile')
    this.assignBtn=root.querySelector('#gm-ai-assign-btn')
    this.statusOut=root.querySelector('#gm-ai-status')
    this.castOut=root.querySelector('#gm-ai-cast')
    this.tacticalBox=root.querySelector('#gm-ai-tactical')
    this.macroBox=root.querySelector('#gm-ai-macro')
    this.energyBtn=root.querySelector('#gm-ai-energy')
    this.techBtn=root.querySelector('#gm-ai-tech')
    this.attackBtn=root.querySelector('#gm-ai-attack')
    this.retreatBtn=root.querySelector('#gm-ai-retreat')
    this.allButtons=[this.energyBtn,this.techBtn,this.attackBtn,this.retreatBtn]
    this.lastSyncedRace=''
    this.lastSyncedProfile=''
    this.liveActive=false
    this.liveRace='terran'
    this.liveProfile='none'

    const refreshAssignButton=()=>{
      const chosenRace=this.factionSelect.value||'terran'
      const raceLabel=FACTIONS[chosenRace]||FACTIONS.terran
      if(!this.liveActive){
        this.assignBtn.dataset.active='false'
        this.assignBtn.textContent=`▶ 指派并启动「${raceLabel}」电脑 AI`
      }else if(chosenRace!==this.liveRace){
        this.assignBtn.dataset.active='false'
        this.assignBtn.textContent=`▶ 切换敌方为「${raceLabel}」AI 并运转`
      }else{
        this.assignBtn.dataset.active='true'
        this.assignBtn.textContent='■ 停用电脑 AI（恢复无 AI 待命）'
      }
    }
    this.refreshAssignButton=refreshAssignButton

    this.factionSelect.addEventListener('change',()=>{
      if(this.liveActive){
        const prof=this.profileSelect.value==='none'?'full':this.profileSelect.value
        triggerAi(`assign_ai:${this.factionSelect.value}:${prof}`)
      }else{
        refreshAssignButton()
      }
    },options)

    this.profileSelect.addEventListener('change',()=>{
      const prof=this.profileSelect.value
      const race=this.factionSelect.value||'terran'
      triggerAi(`assign_ai:${race}:${prof}`)
    },options)

    this.assignBtn.addEventListener('click',()=>{
      const race=this.factionSelect.value||'terran'
      if(!this.liveActive){
        const prof=this.profileSelect.value==='none'?'full':this.profileSelect.value
        this.profileSelect.value=prof
        triggerAi(`assign_ai:${race}:${prof}`)
      }else if(race!==this.liveRace){
        const prof=this.profileSelect.value==='none'?'full':this.profileSelect.value
        triggerAi(`assign_ai:${race}:${prof}`)
      }else{
        this.profileSelect.value='none'
        triggerAi('set_profile:none')
      }
    },options)

    this.tacticalBox.addEventListener('change',()=>triggerAi('toggle_tactical'),options)
    this.macroBox.addEventListener('change',()=>triggerAi('toggle_macro'),options)
    this.energyBtn.addEventListener('click',()=>triggerAi('fill_energy'),options)
    this.techBtn.addEventListener('click',()=>triggerAi('unlock_all_tech'),options)
    this.attackBtn.addEventListener('click',()=>triggerAi('force_attack'),options)
    this.retreatBtn.addEventListener('click',()=>triggerAi('force_retreat'),options)

    const anchor=panel.querySelector('#gm-marine')??panel.querySelector('header')
    anchor.after(root)
  }

  render(view){
    const blocked=!!view.modal
    const isSc2=view.scenario==='sc2'
    const info=view.frame?.aiDebug

    for(const btn of this.allButtons)btn.disabled=blocked
    this.assignBtn.disabled=blocked
    this.profileSelect.disabled=blocked
    this.factionSelect.disabled=blocked||!isSc2
    this.techBtn.disabled=blocked||!isSc2
    this.tacticalBox.disabled=blocked||!isSc2
    this.macroBox.disabled=blocked

    if(!isSc2){
      const classicOff=info?.aiActive===false
      this.liveActive=!classicOff
      this.liveProfile=classicOff?'none':'macro'
      if(this.lastSyncedProfile!==this.liveProfile){
        this.profileSelect.value=this.liveProfile
        this.lastSyncedProfile=this.liveProfile
      }
      this.macroBox.checked=!classicOff
      this.tacticalBox.checked=false
      this.badge.dataset.idle=String(classicOff)
      this.badge.textContent=classicOff?'未指派 AI · 待命':'经典波次 AI'
      this.statusOut.textContent=classicOff
        ?'当前为经典规则且未启用电脑 AI，红队处于静态待命。'
        :'当前为断层前线经典波次 AI。切至星际 II 三族可调试 4Hz 技能微操。'
      this.castOut.textContent='支持随时指派/停用 AI，或强制红队进攻 / 撤退。'
      this.refreshAssignButton()
      return
    }

    if(!info)return

    const activeProfile=info.profile??(info.tacticalEnabled&&info.macroEnabled?'full':info.tacticalEnabled?'tactical':info.macroEnabled?'macro':'none')
    const activeRace=info.aiRace??view.aiRace??'terran'
    this.liveActive=!!info.aiActive
    this.liveRace=activeRace
    this.liveProfile=activeProfile

    if(this.lastSyncedRace!==activeRace){
      this.factionSelect.value=activeRace
      this.lastSyncedRace=activeRace
    }
    if(this.lastSyncedProfile!==activeProfile){
      this.profileSelect.value=activeProfile
      this.lastSyncedProfile=activeProfile
    }

    this.tacticalBox.checked=info.tacticalEnabled
    this.macroBox.checked=info.macroEnabled
    this.badge.dataset.idle=String(!info.aiActive)
    const raceTitle=FACTIONS[activeRace]||FACTIONS.terran
    this.badge.textContent=info.aiActive
      ?`${raceTitle} · ${PROFILE_BADGES[activeProfile]||'运转中'}`
      :PROFILE_BADGES.none
    this.refreshAssignButton()

    if(!info.aiActive){
      this.statusOut.textContent=`当前未指派电脑 AI：敌方（${raceTitle}）基地与部队处于静态待命，不采矿、不造兵、不进攻。`
      this.castOut.textContent='在上方「指派 AI」选择一种模式或点击启动按钮后，电脑立即开始运转。'
      return
    }

    const wave=WAVE_LABELS[info.waveState]??info.waveState
    const flags=[]
    if(info.enemyCloakSeen)flags.push('反隐警戒')
    if(info.enemyAirSeen)flags.push('防空警戒')
    const flagSuffix=flags.length?` · ${flags.join('/')}`:''
    this.statusOut.textContent=`态势：${wave} · 战力 ${info.armySize}（出击 ${info.squadSize}） · 科技 ${info.techUnlocked} 项${flagSuffix}`
    this.castOut.textContent=info.lastCast
      ?`最近微操：${info.lastCast}（${formatClock(info.lastCastTick??0)}）`
      :'最近微操：待触发（交战或遇险时自动施放）'
  }
}
