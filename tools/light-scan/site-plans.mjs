// Curated PLACEHOLDER_WC3 signals. Numbers here are original emitter IDs,
// never glTF indices. Each inner list contributes ONE light at its centroid.
// Different animation states of the same slot are mutually exclusive.
const work=(...groups)=>({state:'work',groups})
const idle=(...groups)=>({state:'idle',groups})
const workWindow=(id,color='#ffb35a')=>['workWindow',color,[work([id])]]
const shrine=(l,r,color='#ff812e')=>['braziers',color,[work([l],[r])]]
const hall=(id)=>workWindow(id,'#ffd489')
const pit=(fires,color)=>['hearth',color,[work(fires)]]
const tree=(faceMesh,left,right)=>['ancient','#ff9639',[],{faceMesh,hands:left?[left,right]:[]}]

export const sitePlans={
  hars:['workWindow','#80caff',[work([27])],'四束光连向不同晶体，只取实际工作时的中央焦点。'],
  hvlt:['center','#8ce5ff',[idle([15])],'跟随待机方块的原始发射器，不能挪到顶部晶体。只在对应部件实际显现时照明。'],
  ohwd:['center','#86f7a2',[idle([28])],'只取结界本体的存活待机光，施法瞬闪、治疗半径与死亡特效不扩灯。'],
  htow:[...hall(69),'只使用初级议政厅工作窗，排除两个升级层。'],
  hkee:[...hall(70),'要塞只使用一级升级窗。'],
  hcas:[...hall(71),'城堡只使用二级升级窗。'],
  hbar:[...workWindow(18),'兵营开工时点亮门内工作区，停工熄灭。'],
  halt:[...shrine(14,15),'双火盆分开，祭坛光面不另占灯。'],
  hbla:[...pit([12],'#ff732b'),'只取炉火，烟囱与火星保持原效果。'],
  hgra:['cluster','#ffac51',[idle([9,11,12,13]),work([9,11,12,13],[15])],
    '四个微型火盆合并为一个暖光簇，工作时另开门内光。'],

  ogre:[...workWindow(64,'#ff9d49'),'初级大厅只有工作光，没有升级层火盆。'],
  ostr:['hall','#ff802d',[work([59],[63])],'一级火盆分左右，已有门面光保留自亮。'],
  ofrt:['hall','#ff802d',[work([58],[62])],'二级火盆替换一级，门面相邻亮斑不叠灯。'],
  obar:[...workWindow(18,'#ff8a37'),'只取训练时门内工作光。'],
  oalt:[...shrine(23,26),'左右祭火，闪电与祭坛光面保持原效果。'],
  ofor:[...pit([26],'#ff6b20'),'低位火盆限制在地表以上，木料与烟雾不加灯。'],
  otto:['braziers','#ff8437',[idle([16],[18]),work([20],[21])],
    '待机火盆和工作粒子位置重合，按动作替换同一对灯。'],

  uaod:[...shrine(10,11,'#7bdcff'),'双祭火跟随根骨，不复制中心辉光。'],
  ubon:['cluster','#69ddff',[work([15,18],[16,17])],'四处环形火焰沿相邻边成对合并，中心不再布灯。'],
  utod:[...workWindow(12,'#7fd7ff'),'只取神殿工作光。'],
  ugol:['mine','#76ff50',[idle([29])],'只取矿口基座。水晶缺少有效显隐轨，采矿时增强同一灯位。'],
  usap:['pit','#7bfc65',[idle([11]),work([12])],'祭坛中心与工作光同轴，切换一个灯位。周围三盆保留自亮。'],
  usep:['crypt','#71dbff',[idle([9]),work([8,9])],'工作粒子和主辉光几乎重叠，合为一盏，三扇门不另开灯。'],

  eate:[...workWindow(50,'#90beff'),'选祭坛上方主辉光，不叠加下层工作粒子。'],
  edob:['cluster','#acf8da',[work([13,14],[15,16])],'高低两组火星分别取中心，排除普通工作烟尘。'],
  edos:['nest','#49b5ff',[work([25])],'工作光位于三枚蛋上方，按孵化状态合为一个焦点。'],
  etol:[...tree(1),'初始树形只取双眼中点，不用地面原点。'],
  etoa:[...tree(17,236,237),'一级树形以双眼为待机焦点，工作时切换到本级双手。'],
  etoe:[...tree(34,235,238),'二级树形以双眼为待机焦点，工作时只取二级手部粒子。'],
}

// Share the response curve and slot budget. Only the handful of physical
// dimensions that vary by role are overridden on individual placements.
export const siteTemplates={
  workWindow:{label:'单点工作光',phase:'work',peak:1.35,radius:68,maxLights:1},
  braziers:{label:'成对火盆',phase:'clip',peak:1.55,radius:66,maxLights:2},
  cluster:{label:'分组灯簇',phase:'clip',peak:1.45,radius:72,maxLights:2},
  center:{label:'单点环境光',phase:'idle / active',peak:1.5,radius:78,maxLights:1},
  ancient:{label:'古树眼与手',phase:'rooted idle / work',peak:1.1,radius:62,maxLights:2},
}
const variations={
  hearth:{template:'workWindow',peak:2.1,radius:58},
  nest:{template:'workWindow',peak:1.65,radius:86},
  hall:{template:'braziers',peak:1.65,radius:70},
  mine:{template:'center',peak:1.25,radius:72},
  crypt:{template:'center',peak:1.45,radius:85},
  pit:{template:'center'},
}
for(const profile of Object.values(siteTemplates))Object.assign(profile,{
  priority:'base',fadeInMs:180,fadeOutMs:220,minimumGroundClearance:3,castShadow:false,
})

const requireSignal=(ok,error)=>{if(!ok)throw Error(error)}
const quantize=value=>Number(value.toFixed(5))

// glTF model-local positions already include the MDX conversion scale. Use
// the live rig or live bone world matrix exactly once, even after an upgrade.
function emitter(rig,raw,id,clips){
  const fx=raw.emitters.find(f=>f.id===id&&f.tag==='CORN')
  requireSignal(fx?.pivot&&fx.positiveClips.some(c=>clips.includes(c)),'无匹配动作的发射器 #'+id)
  requireSignal(!/death|birth|corpse|hero.?glow|portrait/i.test(fx.name),'禁止使用非存活发射器 '+fx.name)
  const parent=fx.parent>=0?rig.rig[fx.parentJoint]:null
  if(fx.parent>=0)requireSignal(parent&&parent.name===fx.parentName&&fx.parentPivot,'原始骨骼映射已改变 #'+id)
  const offset=[1,2,0].map(i=>quantize((fx.pivot[i]-(parent?fx.parentPivot[i]:0))*rig.unitScale))
  requireSignal(offset.every(Number.isFinite),'无效的灯位 #'+id)
  return {space:parent?'bone':'rig',node:parent?.node,name:parent?.name??'root',offset,
    emitter:id,particle:fx.name,clips:fx.positiveClips.filter(c=>clips.includes(c))}
}

function eyeCenter(m,faceMesh,pose){
  const live=m.surfaces.find(s=>s.node===faceMesh&&s.samples>0)
  const clip=m.poses.find(p=>p.name===pose)
  requireSignal(live&&clip&&!clip.hidden.includes(faceMesh)&&!clip.mixed.includes(faceMesh),'本级树形眼部网格不可见')
  const sites=live.drivers.filter(d=>/^[LR]_eye_bind_jnt$/.test(d.name)&&d.share>.4)
  requireSignal(sites.length===2&&new Set(sites.map(s=>s.name)).size===2,'缺少双眼亮面证据')
  return {color:live.color,sites:sites.map(({node,name})=>({space:'bone',node,name,offset:[0,0,0]}))}
}

export function configureSite(entry,m,raw,plan){
  const spec=sitePlans[entry.e.rawcode]
  const [role,color,variants]=spec
  const {template=role,...parameters}=variations[role]??{}
  const profile=siteTemplates[template]
  const ward=entry.e.rawcode==='ohwd'
  requireSignal(m?.unitScale>0&&raw&&(entry.e.building||ward)&&plan.pose&&plan.work,'缺少灯具或动作证据')
  if(ward)Object.assign(parameters,{peak:.72,radius:43,delayAfterSpawnMs:550})
  if(entry.e.rawcode==='hvlt')Object.assign(parameters,{peak:.65,radius:52})
  if(entry.e.rawcode==='hars')Object.assign(parameters,{peak:1.3,radius:80})
  let active=variants,tint=color
  const note=spec.at(-1),rooted=template==='ancient'
  if(rooted){
    const {faceMesh,hands}=spec[3],eyes=eyeCenter(m,faceMesh,plan.pose)
    tint=eyes.color
    active=[idle(eyes.sites),work(...(hands.length?hands.map(id=>[id]):[eyes.sites]))]
  }
  const phases=active.map(({state,groups})=>{
    const onWork=state==='work'
    const primary=onWork?plan.work:plan.pose
    if(onWork)requireSignal(/stand work/i.test(primary),'缺少工作动作')
    const names=m.poses.map(c=>c.name).filter(name=>name===primary||
      (!rooted&&!onWork&&/^Stand \d+$/.test(primary)&&/^Stand \d+$/.test(name)))
    const lamps=groups.map((group,slot)=>{
      const sites=group.map(id=>typeof id==='number'?emitter(m,raw,id,names):id)
      requireSignal(sites.length>0,'空灯簇')
      return {slot,combine:'centroid',sites}
    })
    // Only admit an idle variation if every participating emitter is on.
    const clips=names.filter(c=>lamps.every(l=>l.sites.every(s=>!s.clips||s.clips.includes(c))))
    requireSignal(clips.includes(primary)&&lamps.length<=profile.maxLights,'灯簇与本级动作不匹配 '+primary)
    return {state,clips,lamps,intensityScale:onWork?1:0.68}
  })
  if(entry.e.rawcode==='hars'){
    const focal=m.rig.find(n=>n.name==='planet_01_bind_jnt')
    const site=phases[0].lamps[0].sites[0]
    requireSignal(focal&&site.particle==='AS_Work'&&Math.abs(site.offset[1]-104.31)<1,'奥秘圣殿缺少中央工作光')
    // The emitter is model-local. The planet is a co-located reference,
    // not the emitter parent. Do not apply its animated matrix twice.
    site.reference=focal
  }
  if(entry.e.rawcode==='hvlt')requireSignal(phases[0].lamps[0].sites[0].name==='cube_bind_jnt','待机方块父骨已变')
  // These jobs are exposed independently from normal production. Only
  // visible factionJob values may override the idle clip, never progress alone.
  const jobs={usap:{equals:'献祭侍僧'},halt:{prefix:'复活 '},oalt:{prefix:'复活 '},
    eate:{prefix:'复活 '},uaod:{prefix:'复活 '}}
  const match=jobs[entry.e.rawcode]
  if(match){
    const phase=phases.find(p=>p.state==='work')
    requireSignal(phase,'缺少任务专用工作相位')
    phase.alternateTrigger={field:'factionJob',match,requireProgress:true,scope:'visibleSnapshot',
      precedence:'replaceIdle',exit:'fieldLostOrCompleted'}
  }
  if(role==='mine')phases[0].gainWhen={condition:'eligibleVisibleWorkers > 0',factor:1.4,source:'wc3_uaco',key:'target.id',stack:false}
  const guards=['visibleSnapshot','alive','built','notConstructing','notMorphing','sameModel','sameKind','activeClip']
  if(ward)guards.push('notBirth','notCastFlash','notDeath')
  if(entry.e.rawcode==='hvlt')guards.push('visibleCube')
  if(rooted)guards.push('rooted','notMoving','notUpgrading','visibleTierMesh:'+spec[3].faceMesh)
  return {note,bindings:[{template,parameters,color:tint,trigger:ward?'ward.clip':'building.clip',guards,
    anchor:{kind:'phases',phases,mode:'exclusive',key:'entityId + slot',unmatched:'off'}}]}
}
