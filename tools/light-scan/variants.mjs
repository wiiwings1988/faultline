// Appearance overlays are mutually exclusive with their base body. A missile
// already in flight belongs to the effect, not to the next equipped model.
import {readFileSync} from 'node:fs'
import {digest} from './geometry.mjs'
import {followups} from './resolve.mjs'
const snapshot=new Map(followups.map(v=>[v.id,v]))
const need=(ok,msg)=>{if(!ok)throw Error(msg)}
const node=(m,name)=>{
  const list=m.anchors.filter(n=>n.name===name)
  need(list.length===1,'找不到唯一挂点 '+name)
  return list[0]
}
const slots=['visibleSnapshot','sameModel','sameModelTag','alive','notHidden','notCloaked','notMorphing','notPending']
const event=['visibleEvent','sameModelTagAtLaunch','oncePerEventAndPhase','stopOnEndOrLostTarget']
const base=(tag,note)=>({modelTag:tag,note,selection:'replaceBase',onExit:'releaseBodySlots',sources:[],reuse:[],suppress:[],bindings:[]})
function sourceBinding(parent,trigger){
  const list=parent?.bindings.filter(b=>b.trigger===trigger)
  need(list?.length===1,'原型绑定不唯一 '+trigger)
  return {...structuredClone(list[0]),guards:event,origin:'variant'}
}

function worker(m){
  const p=base('native:scv','只在实际接触时照亮工件，矿物和瓦斯货箱不作车灯。')
  p.reuse.push('FusionCutter')
  p.suppress.push('model.visible','cargo')
  for(const [style,name,color] of [['scv_weld','WeldTip','#ff9a1f'],['scv_mine','DrillTip','#ff8414']]){
    const tip=node(m,name)
    p.sources.push(tip)
    p.bindings.push({template:'tool',color,trigger:style,origin:'variant',
      anchor:{kind:'event',point:'workToolWorld.contact',tip,match:{type:'mine',style,sourceKind:'sc2_scv'},
        forward:5,minHeightAboveTargetFloor:12,method:'body.workToolWorld',
        source:'visibleShooterById',onHiddenOrder:'use verified style tip in current pose or skip'},
      guards:[...event,'actualToolContact','notMoving','gathering','styleMatchesTip']})
  }
  return p
}

function reaper(m,air,parent){
  const p=base('native:reaper','地面滑行、跃崖和飞行共用一处胸部喷口。使用当前可见喷焰的实例矩阵，机翼双弹道不重复计灯。')
  p.sources=['Muzzle_R','Muzzle_L'].map(k=>node(m,k))
  const root=node(m,'Live_Bone_Chest_Top')
  const chest=node(air,'R001_Thorax')
  const hands=['R012_Pistol_R','R074_Pistol_L'].map(k=>node(air,k))
  const pods=['R057_Cartridge_R','R119_Cartridge_L'].map(k=>node(air,k))
  const barrels=pods.map(n=>air.anchors.find(a=>air.parents[a.node]===n.node&&a.name.includes('R4_Barrel_')))
  need(barrels.every(Boolean)&&air.tracks.some(c=>c.name==='lift')&&air.tracks.some(c=>c.name==='hover'),'飞行与跃崖挂件不完整')
  p.air={mesh:air.sha256,hands,barrels,pods,source:'body.flight ?? body.vault',muzzle:'body.muzzleWorld'}
  p.reuse.push('P38ScytheGuassPistolBurst','TwinGatlingCannons')
  p.bindings.push(sourceBinding(parent,'shot.kd8'),{template:'thruster',color:'#6ecaff',
    trigger:'reaper.visibleThrust',origin:'variant',parameters:{peak:1.25,radius:52,maxLights:1},
    anchor:{kind:'jet',instance:0,select:'onlyVisibleRig',cases:[
      {model:m.sha256,when:'ground.glide',driver:root,pivot:[-.105441,-.005728,-.315400],minPower:.001},
      {model:air.sha256,when:'flightOrCliff',driver:chest,pivot:[0,130,215],minPower:.01}],
      point:'activeJets.instanceWorldOrigin',gain:'jetPower',exclude:['boots','oldRig','spentPack']},
    guards:[...slots,'jetsVisible','nonZeroPlumeLength','onePerActor']})
  return p
}

function suit(m,parent,donor){
  const a=m.assembly
  const version=a?.variant?.replace(/^Marauder-/,'')
  need(['02D','03','04A'].includes(version)&&donor?.rig,'缺少套件或原型骨架')
  const p=base('sc2:marauder:'+version.toLowerCase(),'')
  p.donor=donor.sha256
  p.version=version
  p.suppress.push('baseMuzzle','baseMissile')
  if(version==='04A'){
    need(a.cells?.length===4,'每侧弹舱应有四个发射位')
    p.select='podOpen != null'
    p.sources=['R','L'].flatMap(s=>a.cells.map((position,i)=>{
      need(a.joints.includes('Pod'+s)&&a.joints.includes('Nose'+s+i),'弹舱骨架不全')
      return {side:s==='R'?'right':'left',cell:i,name:'04A.Cell.'+s+i,position,space:'pod'}
    }))
    p.route={match:['podSide','podCell','podFlight > 0'],point:'body.launchCell',onAdjacency:'noAdditionalLights'}
    p.reuse.push('nonAdjacentPodLaunch')
    p.suppress.push('podAdjacency','designator','duplicateImpact')
    p.note='按发射侧和格号定位八个动态弹舱。邻接弹禁止枪口、尾光和二次命中，旧版普通弹沿用现有闪光。'
    return p
  }
  need(a.ports.length===2&&new Set(a.ports.map(v=>v.side)).size===2,'左右口不完整')
  p.sources=a.ports.map(port=>{
    const joint=donor.rig.find(j=>j.name===port.joint)
    need(joint&&port.tip.length===3&&port.tip.every(Number.isFinite),'缺少原型发射骨 '+port.joint)
    return {side:port.side,joint,tip:port.tip,space:'bind',method:'attachMuzzle'}
  })
  if(version==='03'){
    p.note='铁卫两侧为拳面，沿用实际接触火星与闪光，镜甲不再加灯。'
    p.select='podOpen == null && anvil'
    p.route={trigger:'AnvilStrike',point:'body.strike',side:'anvilSide'}
    p.reuse.push('AnvilStrike')
    p.suppress.push('mirrorPlate','secondContact')
  }else{
    p.note='02D 从原型骨架的实际发射口取点，只复用普通榴弹的在途尾光，排除导弹舱和铁卫。'
    p.select='podOpen == null && !anvil && customSkin'
    const b=sourceBinding(parent,'PunisherGrenadesLaunchSet')
    b.anchor.match.exclude=['podAdjacency','podFlight','podSide','anvil']
    b.anchor.match.modelTag=p.modelTag
    b.anchor.start='body.muzzleWorld'
    p.bindings.push(b)
  }
  return p
}

const morphs={
  siege_tank_morph:['sc2_siege_tank','sc2_siege_tank_sieged','坦克变形时关闭武器灯。参照口和尘土没有点火证据。'],
  viking_morph:['sc2_viking_fighter','sc2_viking_assault','维京仅保留双脚喷口中点一灯，增益按真实升降高度曲线变化。'],
  hellion_morph:['sc2_hellion','sc2_hellbat','恶火和恶蝠切换时不补火焰，火花骨的位移不代表点火。'],
}
function transition(m,key){
  const [from,to,note]=morphs[key]
  const p=base('sc2:'+key,note)
  p.suppress.push('bothEndpointBodies','weaponLaunch','animationSpark')
  p.directions=['Start','End'].map((step,i)=>{
    const clip=m.tracks.find(c=>c.name==='Stand Morph '+step)??m.tracks.find(c=>c.name==='Morph '+step)
    need(clip?.duration>0,'过渡动作缺失 '+key+'/'+step)
    return {from:i?to:from,to:i?from:to,clip:clip.name,clipSeconds:clip.duration}
  })
  if(key==='viking_morph'){
    const pair=['Star2Part04jetglow08','Star2Part04jetglow09'].map(n=>node(m,n))
    p.sources=pair
    p.directions[0].gain={fn:'smoothstep',edges:[.12,.92],invert:true}
    p.directions[1].gain={fn:'smoothstep',edges:[.08,.88],invert:false}
    p.bindings.push({template:'engine',color:'#ff984c',trigger:'morph.flight',origin:'variant',
      anchor:{kind:'nodes',nodes:pair.map(n=>n.node),combine:'centroid',scaleFrom:'activeDirection.gain'},
      parameters:{maxLights:1,peak:1.25,radius:60},
      guards:['visibleSnapshot','sameModel','sameModelTag','alive','notHidden','activeTransition','clipMatchesDirection']})
  }
  return p
}

// These three older outfits were marked off by a mesh-only scan. Retain
// their existing muzzle effects without inheriting a different skin's face.
function other(entry,m,parent){
  if(entry.parent==='sc2_marine'){
    const bytes=readFileSync(entry.socketMotion)
    const joints=JSON.parse(bytes).live.joints.filter(j=>j.name==='Ref_Weapon')
    need(joints.length===1,'机枪兵外部动作缺少发射参照点')
    const p=base('native:marine','两档共用动作包的 Muzzle，保留现有连射光。')
    p.sources=[{motion:digest(bytes),joint:joints[0].name,runtimeName:'Muzzle',parent:joints[0].parent}]
    p.reuse.push('GuassRifle')
    return p
  }
  need(entry.parent==='sc2_ghost','未知原生外观')
  const p=base('native:ghost','卧姿和站姿使用自身枪口。保留 EMP 弹体，禁用原型脸部灯和隐形补光。')
  p.sources=[node(m,'GhostMuzzle')]
  p.reuse.push('C10CanisterRifle')
  p.suppress.push('model.visible','cloaked')
  p.bindings.push(sourceBinding(parent,'shot.emp'))
  return p
}

export function applyVariant(entry,m,air,lib){
  const {id,modelKey}=entry.e,old=snapshot.get(id)
  if(old)need(old.mesh===m.sha256&&old.flight===(air?.sha256??'-'),'换装或子模型摘要已变')
  const parent=lib.byId.get(entry.parent)
  let p
  if(id.startsWith('transition@'))p=transition(m,modelKey)
  else if(entry.parent==='sc2_reaper')p=reaper(m,air,parent)
  else if(entry.parent==='sc2_scv')p=worker(m)
  else if(entry.parent==='sc2_marauder')p=suit(m,parent,lib.modelById.get(entry.parent))
  else p=other(entry,m,parent)
  if(entry.parent==='sc2_marauder'){
    const required={'sc2_marauder@custom':'04A','sc2_marauder@03':'03','sc2_marauder@02D':'02D'}
    need(p.version===required[id],'模型版本与套件不符')
  }
  // Bindings live at row level, so there is only one serialized copy.
  const {bindings,...route}=p
  const status=bindings.length?'configured':p.reuse.length?'reuse':'off'
  return {status,bindings,reuse:p.reuse,checks:[],special:[],evidence:[p.note],
    route:{...route,guards:p.directions?['visibleSnapshot','alive','sameModelTag','activeTransition']:slots},
    configuration:{note:p.note,added:p.bindings.length,retained:0}}
}
