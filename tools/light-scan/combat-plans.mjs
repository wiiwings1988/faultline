import {sockets} from './particles.mjs'
// Offline proposals. Reposition existing weapon flashes instead of spawning
// a second one. Keep abilities bound to the visible effect, not its caster.
export const combatTemplates={
  barrel:{label:'已有枪口光定位',phase:'shot.start',operation:'reanchorExisting',maxLights:1,priority:'combat'},
  thruster:{label:'大型舰尾焰',phase:'flight.thrust',peak:1.9,radius:90,fadeInMs:110,fadeOutMs:150,maxLights:1,priority:'motion'},
  hazard:{label:'持续区域光',phase:'visible zone',radiusScale:2.2,maxLights:1,priority:'combat'},
  decay:{label:'凋零区域',phase:'field.active',peak:1.65,radiusScale:.9,maxLights:1,priority:'combat'},
  mist:{label:'疾病云核心',phase:'visible cloud',peak:.45,radius:46,maxLights:1,priority:'accent'},
}
const guards=['visibleSnapshot','sameModel','sameKind','alive','notHidden','notCloaked','notMorphing']
const requireData=(ok,msg)=>{if(!ok)throw Error(msg)}
function socket(m,name){
  const found=m.anchors.filter(a=>a.name===name)
  requireData(found.length===1,'缺少唯一挂点 '+name)
  return {node:found[0].node,name,loaderName:name.replaceAll(' ','_')}
}
function weaponGroups(m,groups){
  return groups.map(group=>group.map(id=>socket(m,'Ref_Weapon '+id)))
}

function armament(entry,m,plan,lib){
  const {e}=entry,thor=e.id==='sc2_thor'
  const effect=thor?'ThorsHammer':'TwinGatlingCannons'
  const weapons=lib.sc2DataUnitForKind(e.id)?.weapons.map(w=>lib.xmlWeapons[w.weapon]?.effect)??[]
  requireData(weapons.includes(effect)&&plan.reuse.length,'未确认已有发射光 '+effect)
  const groups=weaponGroups(m,thor?[['07','08'],['05','06']]:[['Right'],['Left']])
  const anchor={kind:'barrels',modelTag:'sc2:'+e.modelKey,match:{type:'shot',weaponEffect:effect,shooterKind:e.id},
    resolveKind:'visibleShooterById',groups,order:'right-left',select:'currentBarrelOrInterleaveGroups',
    cursor:'per visible shooter and weapon, once per actual launch',onMissing:'keepExistingFlash'}
  const binding={template:'barrel',color:thor?'#ff8e24':'#ff962c',trigger:effect,
    parameters:thor?{peak:5.6,radius:86,durationMs:110}:{peak:4.2,radius:74,durationMs:65},
    anchor,guards:[...guards,'visibleEvent','oncePerEventAndPhase','groundForm']}
  if(thor){
    const aa='JavelinMissileLaunchersPersistent'
    const tail=plan.bindings.find(b=>b.trigger===aa)
    requireData(weapons.includes(aa)&&tail?.anchor.point==='projectile.position','缺少对空导弹绑定')
    tail.anchor.launchGroups=weaponGroups(m,[['01','02'],['03','04']])
    tail.anchor.launchPolicy='originOnly'
    tail.anchor.match.projectile='missile_thor_aa'
  }
  return {bindings:[binding],note:thor?'地面炮只校正原闪光，左右交替。背炮只作导弹出发点，飞行尾光沿用原候选。':
    '只用突击形态左右机炮，保留现有发射光，排除折叠导弹舱、变形过程与其他单位同名武器。'}
}

function carrier({e},m,plan,lib){
  const driver=socket(m,'DummyEnginesVisibility'),tail=socket(m,'Star2Ribbon05engine')
  requireData(lib.sc2DataUnitForKind(e.id)?.weapons.some(w=>w.weapon==='InterceptorLaunch')&&e.flying,'航母派机方式已变')
  requireData(m.parents?.[tail.node]===driver.node,'航母引擎层级已变')
  return {note:'尾带取一个动画世界点。跟随引擎父节点缩放，静止和收束时关闭。子机独立开火。',
    bindings:[{template:'thruster',trigger:'flight.thrust',color:'#62bdff',guards:[...guards,'flying','moving','positiveParentScale'],
      anchor:{kind:'nodes',nodes:[tail.node],combine:'single',gate:driver,fade:'minAbsParentScale',exclude:'InterceptorLaunch'}}]}
}

function hazard(entry){
  const storm=entry.e.id==='sc2_high_templar'
  const kind=storm?'psi_storm':'purification_nova'
  requireData(entry.abilityIds.includes(kind),'原技能已变 '+kind)
  return {note:storm?'只取可见风暴区域，忽略同名反馈、周期命中和施法瞬闪。':
    '跟随净化新星实际区域，忽略施法者位置和到期爆光。',
    bindings:[{template:'hazard',trigger:'hazardZones.'+kind,color:storm?'#2ca8ff':'#ffaa28',
      guards:['visibleZone','onePerCurrentZone','stopOnRemoval'],
      parameters:{peak:storm ? .65 : .85,radiusFrom:'zone.r',output:'pulseFrame',timeFrom:'zone.progress'},
      anchor:{kind:'event',point:'zone.center',heightAboveTerrain:storm?26:20,
        match:{collection:'frame.hazardZones',kind},identity:'currentFrameOnly',worldAxes:['zone.x','terrainHeight','zone.y']}}]}
}

function decay(entry,m,plan,lib){
  const spell=entry.activeSpells.find(s=>s.id==='AUdd'&&s.shape==='decay'&&s.mode==='field')
  requireData(spell&&spell.seconds>0&&spell.radius>0&&lib.palette[spell.tone],'缺少凋零数值或表现定义')
  return {note:'按实际引导区中心只点一灯，避开施法和命中闪光。引导中断或失去可见性时立即熄灭。保留霜弹与冰甲。',
    bindings:[{template:'decay',trigger:spell.id,color:'#'+lib.palette[spell.tone][0].toString(16).padStart(6,'0'),
      parameters:{radiusFrom:'activeField.radius',lifeFrom:'activeField.life',fade:'activeField.alpha',
        nominalRadius:spell.radius,nominalSeconds:spell.seconds},
      guards:['visibleEvent','visibleField','oncePerActiveField','stopOnEndOrLostField'],
      anchor:{kind:'event',point:'activeField.center',heightAboveTerrain:16,startAfterMs:550,
        match:{type:'spell',spellId:spell.id,mode:spell.mode,shape:spell.shape,excludePhases:['hit','end']}}}]}
}

function cloud(entry,m,plan,lib){
  requireData(entry.procedural&&!m&&lib.cloudRenderer,'缺少疾病云程序表现')
  return {note:'仅存活、可见的云团使用一盏弱光，不跟随受害者，也不按八张粒子逐个加灯。',
    bindings:[{template:'mist',trigger:'cloud.visible',color:'#9cda52',
      guards:['visibleSnapshot','alive','glow.visible','onePerCloud','stopOnLoss'],
      anchor:{kind:'procedural',point:'body.glow',offset:[0,7,0],space:'local',match:{kind:entry.e.id}}}]}
}

// The animation named Stand Work is also used during construction.
// The resource assignment and snapshot visibility are part of the trigger.
function harvesting(entry,m,plan,lib,raw){
  const wisp=entry.e.rawcode==='ewsp'
  const work=wisp?'Stand Work 1':'Stand Work Gold 1'
  requireData(plan.work===work&&m.poses.some(p=>p.name===work),'采集动作已变')
  const sites=sockets(m,raw,null,{name:work})
  const gates=['visibleSnapshot','alive','sameModel','gathering','notMoving','boundSlot != null',
    'visibleTarget','notBuildingOrRepairing','clip='+work,'releaseOnTargetChange']
  if(wisp){
    const pair=sites.filter(s=>/^Wisp1?$/.test(s.particle))
    requireData(lib.wispCore&&pair.length===2&&pair.every(s=>s.name==='hd_anim_bind_jnt'),'小精灵核心未定位')
    return {note:'绕树时跟随已摆好的核心，只在真实采集时启用。缠绕金矿内沿用工位光，排除建造、搬运和失去目标。',bindings:[{
      template:'relic',trigger:'tree.gathering',color:'#cefffc',guards:[...gates,'visibleTree','notInsideMine','visibleCore'],
      parameters:{peak:.55,radius:38,maxLights:1,groupBy:'tree.id',selection:'lowestVisibleBoundSlotThenId'},
      anchor:{kind:'procedural',point:'body.wisp.core',space:'world',match:{kind:entry.e.id,targetAppearance:'tree',lookup:'visibleFrame + forest.at',after:'ActorLayer.place',slotPresence:'boundSlot != null'},sources:pair}}]}
  }
  const hands=sites.filter(s=>/^Acolyte_Cast1?$/.test(s.particle))
  requireData(new Set(hands.map(s=>s.name)).size===2&&hands.every(s=>/^bone_hand_(left|right)$/.test(s.name)),'采金双手不完整')
  return {bindings:[],note:'侍僧双手和地面符文不再各开一盏。按可见金矿聚合，复用原矿口增益，最后一名离开即恢复。',
    reuse:{owner:'wc3_ugol',groupBy:'visibleTarget.id',trigger:'gathering.gold',operation:'existingGatheringGain',
      aggregation:'any',onMissing:'off',guards:gates,sources:hands,
      covered:raw.emitters.filter(f=>/^(Acolyte_Cast(?:1|Rune)?|W3R_ClassicParticle_[01])$/.test(f.name))
        .map(f=>({id:f.id,name:f.name,policy:f.name.includes('Rune')||f.tag==='PRE2'?'noAdditionalLight':'delegate'}))}}
}
export const combatPlans={
  wc3_ewsp:harvesting,wc3_uaco:harvesting,
  sc2_thor:armament,sc2_viking_assault:armament,sc2_carrier:carrier,
  sc2_high_templar:hazard,sc2_disruptor:hazard,wc3_Ulic:decay,wc3_uplg:cloud,
}
