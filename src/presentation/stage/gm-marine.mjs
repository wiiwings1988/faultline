import {D} from '../../domain/shared.ts'
import {MISSILE_PODS} from '../../units/missile-pods.ts'

const RACE_UNITS = {
  terran: [
    {
      group: '自研定稿与样兵',
      items: [
        ['firebat', '推进喷射 / 过热停火'],
        ['medic', '纳米治疗光束'],
        ['sc2_reaper', '越崖 / 飞羽研究后对空'],
        ['marine', '持盾样兵'],
      ],
    },
    {
      group: '星际 II · 人类部队',
      items: [
        ['sc2_marine', '兴奋剂'],
        ['sc2_marauder', '双臂榴弹炮 / 震撼弹'],
        ['sc2_ghost', '狙击 / EMP / 隐形'],
        ['sc2_firebat', '兴奋剂'],
        ['sc2_hellion', '变形恶蝠'],
        ['sc2_hellbat', '变形恶火'],
        ['sc2_widow_mine', '潜地哨卫导弹'],
        ['sc2_siege_tank', '攻城架起 / 收起'],
        ['sc2_cyclone', '锁定目标'],
        ['sc2_thor', '高爆 / 标枪防空切换'],
        ['sc2_viking_fighter', '制空 / 突击落地'],
        ['sc2_medivac', '治疗 / 加速推进'],
        ['sc2_liberator', '防空 / 卫士圈架起'],
        ['sc2_raven', '炮台 / 反装甲飞弹 / 反隐'],
        ['sc2_banshee', '隐形力场'],
        ['sc2_battlecruiser', '大和炮 / 战术跳跃'],
        ['sc2_scv', '自动维修'],
      ],
    },
  ],
  zerg: [
    {
      group: '星际 II · 异虫部队',
      items: [
        ['sc2_zergling', '潜地 / 狂狗攻速'],
        ['sc2_baneling', '自爆 / 潜地伏击'],
        ['sc2_queen', '输血 / 铺菌毯 / 注卵'],
        ['sc2_roach', '残血潜地回血'],
        ['sc2_ravager', '腐蚀胆汁轰炸'],
        ['sc2_hydralisk', '远程主力'],
        ['sc2_lurker', '自动潜地穿刺'],
        ['sc2_infestor', '真菌增生 / 潜地'],
        ['sc2_viper', '绑架拉拽 / 致盲毒云'],
        ['sc2_swarm_host', '孵化蝗虫波次'],
        ['sc2_mutalisk', '弹射刃虫'],
        ['sc2_corruptor', '苛性喷吐 / 化领主'],
        ['sc2_brood_lord', '远程巢虫轰击'],
        ['sc2_ultralisk', '重甲顺劈'],
        ['sc2_overseer', '反隐侦测'],
        ['sc2_overlord', '视野 / 排泄菌毯'],
        ['sc2_drone', '工蜂'],
      ],
    },
  ],
  protoss: [
    {
      group: '星际 II · 星灵部队',
      items: [
        ['sc2_zealot', '冲锋突进'],
        ['sc2_stalker', '残血向后闪烁'],
        ['sc2_sentry', '守护者之盾'],
        ['sc2_adept', '灵能传送'],
        ['sc2_high_templar', '灵能风暴 / 反馈 / 合体'],
        ['sc2_dark_templar', '永久隐形 / 合体'],
        ['sc2_archon', '灵能溅射'],
        ['sc2_immortal', '重火力破甲'],
        ['sc2_colossus', '跨崖热能射线'],
        ['sc2_disruptor', '净化新星爆破'],
        ['sc2_warp_prism', '相位能量场'],
        ['sc2_observer', '隐形反隐'],
        ['sc2_phoenix', '移动对空齐射'],
        ['sc2_void_ray', '对重甲棱镜校准'],
        ['sc2_oracle', '高机动脉冲射线'],
        ['sc2_tempest', '超视距重炮'],
        ['sc2_carrier', '航母拦截机'],
        ['sc2_mothership', '群体隐形力场'],
        ['sc2_probe', '探机'],
      ],
    },
  ],
  classic: [
    {
      group: '断层前线 · 原创编制',
      items: [
        ['firebat', '推进喷射'],
        ['medic', '纳米治疗'],
        ['marine', '持盾样兵'],
        ['striker', '近战铁卫'],
        ['ranger', '远程战车'],
        ['worker', '采掘工程'],
      ],
    },
  ],
}

// GM drops are separate from death previews and training orders.
// Selecting race/unit/team/count only updates local menu state; clicking Deploy executes.
export class MarineControl {
  constructor(panel,deploy,options,debugCheat) {
    this.selectedByRace={terran:'firebat',zerg:'sc2_infestor',protoss:'sc2_high_templar',classic:'firebat'}
    this.userPickedRace=false
    this.lastSyncKey=''

    const row=document.createElement('section')
    row.id='gm-marine'
    row.setAttribute('aria-label','快速部署兵种')
    row.innerHTML=`<style>
#gm-marine{border-bottom:1px solid #556157;padding-bottom:10px;margin-bottom:10px}
#gm-marine .gm-deploy-head{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:7px;color:#d8c395}
#gm-marine .gm-deploy-head span:last-child{font-size:11px;color:#9fb0a4}
#gm-marine .gm-deploy-grid{display:grid;grid-template-columns:58px minmax(0,1fr);gap:6px 8px;align-items:center}
#gm-marine .gm-deploy-split{display:grid;grid-template-columns:minmax(0,1fr) 58px;gap:5px}
#gm-marine #gm-deploy-btn{grid-column:1/-1;min-height:30px;margin-top:2px;padding:5px 8px;border:1px solid #618197;background:linear-gradient(#2d4b5f,#1f3443);color:#e1f2fb;font-weight:600;letter-spacing:.03em}
#gm-marine #gm-deploy-btn[data-team="1"]{border-color:#ad6e5b;background:linear-gradient(#643c33,#432620);color:#ffe2d4}
#gm-marine #gm-deploy-btn:hover:enabled{filter:brightness(1.18)}
#gm-marine #gm-deploy-btn:disabled{cursor:default;opacity:.5}
#gm-mirror-upgrade{grid-column:1/-1;padding:6px;border:1px solid #689da8;background:#1c353d;color:#b8f3f6;cursor:pointer}
#gm-mirror-upgrade:disabled{color:#c0cdd2;cursor:default;border-color:#435661;background:#18242a}
#gm-mirror-upgrade[hidden]{display:none}
</style>
<div class="gm-deploy-head"><span>快速部署兵种</span><span>镜头中央空地</span></div>
<div class="gm-deploy-grid">
  <label for="gm-deploy-team">投放阵营</label>
  <div class="gm-deploy-split">
    <select id="gm-deploy-team">
      <option value="0">己方（蓝队·选中）</option>
      <option value="1">敌方 AI（红队陪练）</option>
    </select>
    <select id="gm-deploy-count" aria-label="部署数量" title="单次投放数量">
      <option value="1">×1</option>
      <option value="3">×3</option>
      <option value="5">×5</option>
    </select>
  </div>
  <label for="gm-deploy-race">兵种种族</label>
  <select id="gm-deploy-race">
    <option value="terran">人类 Terran</option>
    <option value="zerg">异虫 Zerg</option>
    <option value="protoss">星灵 Protoss</option>
    <option value="classic">断层前线原创</option>
  </select>
  <label for="gm-deploy-kind">选择兵种</label>
  <select id="gm-deploy-kind"></select>
  <button type="button" id="gm-deploy-btn" data-team="0" disabled title="在镜头中央的己方可见空地投放所选兵种">部署兵种</button>
  <button type="button" id="gm-mirror-upgrade" hidden disabled></button>
</div>`

    this.teamSelect=row.querySelector('#gm-deploy-team')
    this.countSelect=row.querySelector('#gm-deploy-count')
    this.raceSelect=row.querySelector('#gm-deploy-race')
    this.kindSelect=row.querySelector('#gm-deploy-kind')
    this.deployBtn=row.querySelector('#gm-deploy-btn')
    this.locationLabel=row.querySelector('.gm-deploy-head span:last-child')
    this.mirrorBtn=row.querySelector('#gm-mirror-upgrade')
    this.debugCheat=debugCheat
    this.mirrorBtn.addEventListener('click',()=>{
      if(!this.mirrorBtn.disabled) debugCheat?.('tech:upgrade:marauder_mirror_armor')
    },options)

    this.populateKinds('terran')
    this.syncButtonLabel()

    this.raceSelect.addEventListener('change',()=>{
      this.userPickedRace=true
      this.populateKinds(this.raceSelect.value)
      this.syncButtonLabel()
    },options)

    this.kindSelect.addEventListener('change',()=>{
      this.selectedByRace[this.raceSelect.value]=this.kindSelect.value
      this.syncButtonLabel()
    },options)

    this.teamSelect.addEventListener('change',()=>{
      if(!this.userPickedRace&&this.lastView){
        const targetRace=this.defaultRaceForView(this.lastView)
        if(targetRace!==this.raceSelect.value){
          this.raceSelect.value=targetRace
          this.populateKinds(targetRace)
        }
      }
      this.syncButtonLabel()
    },options)

    this.countSelect.addEventListener('change',()=>this.syncButtonLabel(),options)

    this.deployBtn.addEventListener('click',()=>{
      const team=Number(this.teamSelect.value)===1?1:0
      const kind=this.kindSelect.value
      const count=Math.max(1,Math.min(12,Number(this.countSelect.value)||1))
      deploy(team,kind,count)
    },options)

    panel.querySelector('header').after(row)
  }

  defaultRaceForView(view){
    if(!view||view.scenario!=='sc2')return 'terran'
    const team=Number(this.teamSelect.value)===1?1:0
    const r=team===1?(view.aiRace??view.frame?.aiRace):(view.playerRace??view.frame?.playerRace)
    return (r==='zerg'||r==='protoss'||r==='terran')?r:'terran'
  }

  get customRoster(){
    const v=this.lastView
    return (v?.frame?.rosterMode??v?.rosterMode)==='custom'
  }

  populateKinds(race){
    const groups=RACE_UNITS[race]??RACE_UNITS.terran
    this.kindSelect.textContent=''
    for(const {group,items} of groups){
      const container=groups.length>1?document.createElement('optgroup'):this.kindSelect
      if(groups.length>1){
        container.label=group
        this.kindSelect.append(container)
      }
      for(const [kind,tag] of items){
        const stat=D[kind]
        if(!stat)continue
        const opt=document.createElement('option')
        opt.value=kind
        opt.textContent=kind==='sc2_marauder'&&this.customRoster
          ?`${MISSILE_PODS.name} 04A · ${MISSILE_PODS.weapon} / 镜面装甲`
          :tag?`${stat.name} · ${tag}`:stat.name
        container.append(opt)
      }
    }
    const saved=this.selectedByRace[race]
    if(saved&&this.kindSelect.querySelector(`option[value="${saved}"]`)){
      this.kindSelect.value=saved
    }
    this.selectedByRace[race]=this.kindSelect.value
  }

  syncButtonLabel(){
    const team=Number(this.teamSelect.value)===1?1:0
    const kind=this.kindSelect.value
    const count=Number(this.countSelect.value)||1
    const unitName=kind==='sc2_marauder'&&this.customRoster?`${MISSILE_PODS.name} 04A`:D[kind]?.name??kind
    const side=team===1?'敌方 AI':'己方'
    const suffix=count>1?` ×${count}`:''
    this.deployBtn.dataset.team=String(team)
    this.deployBtn.textContent=`部署${side} · ${unitName}${suffix}`
    this.syncMirror()
  }

  syncMirror(){
    const b=this.mirrorBtn, v=this.lastView
    b.hidden=!v || this.kindSelect.value!=='sc2_marauder' || !this.debugCheat
    if(b.hidden)return
    const custom=v.scenario==='sc2'&&this.customRoster
    const own=this.teamSelect.value==='0'
    const equipped=v.frame?.upgrades?.includes('marauder_mirror_armor')
    b.disabled=!custom || !own || equipped || !!v.modal || v.frame?.winner!==null
    const label=!custom?'本局无镜甲研究 · 需用自研编制开新局'
      :!own?'敌方投放按敌方科技生效'
      :equipped?'已装备镜面装甲 · 04A 悬浮镜盖与空间邻接弹头'
      :'基础型 · 解锁己方镜面装甲和 04A 邻接弹头特效'
    if(b.textContent!==label)b.textContent=label
  }

  render(view) {
    if(this.lastView?.frame?.map!==view.frame?.map){
      const lab=view.frame?.map==='lab'
      this.locationLabel.textContent=lab?'定位点附近空地':'镜头中央空地'
      this.deployBtn.title=lab?'定位后投放到岩脚或车道，移开镜头后按视野中心投放，需有己方视野':'在镜头中央的己方可见空地投放所选兵种'
    }
    this.lastView=view
    const syncKey=`${view.scenario}:${view.playerRace??''}:${view.aiRace??''}:${this.customRoster}`
    if(syncKey!==this.lastSyncKey){
      this.lastSyncKey=syncKey
      if(!this.userPickedRace)this.raceSelect.value=this.defaultRaceForView(view)
      // A new roster may reuse the same race and the same barracks slot.
      this.populateKinds(this.raceSelect.value)
      this.syncButtonLabel()
    }
    this.deployBtn.disabled=!!view.modal
    this.syncMirror()
  }
}
