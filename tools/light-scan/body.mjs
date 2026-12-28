// Resolve a light to the visible part of a model. A mesh index by itself is
// not a position. Use the skin's joint weights or a point on a live triangle.
import {rules} from './geometry.mjs'

export const bodyTemplates={
  restored:{label:'恢复供能短光',phase:'built & powered false → true',durationMs:300,radiusScale:1.35,priority:'base'},
  chamber:{label:'工作腔体',phase:'built & working',radiusScale:1.05,priority:'accent'},
  socket:{label:'局部灯具',phase:'built & visible',radiusScale:.85,priority:'accent'},
  relic:{label:'随动发光件',phase:'visible & active pose',radiusScale:.85,priority:'accent'},
  prism:{label:'棱镜相位光',phase:'deployed & Stand Work',radiusScale:1.25,priority:'base'},
  spirit:{label:'能量核心',phase:'visible & living',radiusScale:1,priority:'accent'},
}
export const nodes=list=>({kind:'nodes',nodes:list.map(a=>a.node),combine:'centroid'})
const triangle=({node,mesh,primitive,triangle,corner})=>({kind:'triangle',node,mesh,primitive,triangle,corner})
const shares=parts=>parts.reduce((s,p)=>s+p.share,0)
const namedDrivers=(s,re)=>s.drivers.filter(d=>re.test(d.name))

export function fieldPose(row,m,lib){
  if(!row.e.rawcode)return null
  const clips=new Map(m.poses.map(p=>[p.name.toLowerCase(),p]))
  return lib.selectWc3Clip(clips,row.e,'stand',{})??null
}

export function bodySignals(row,model,pose,ctx){
  const {e}=row,{bindings,evidence,special,checks}=ctx
  const wc=!!e.rawcode
  const named=re=>model.anchors.filter(a=>re.test(a.name))
  const hidden=new Set([...(pose?.hidden??[]),...(pose?.mixed??[])])
  const bright=model.surfaces.filter(s=>s.samples>=rules.minSamples&&s.coverage>=rules.minCoverage)
  const visible=bright.filter(s=>!hidden.has(s.node))
  const lit=visible[0]
  const clips=regex=>model.poses.some(p=>regex.test(p.name))
  function add(template,anchor,color,trigger,note){
    bindings.push({template,anchor,color,trigger})
    evidence.push(note)
  }
  const note=msg=>{evidence.push(msg);return true}
  const manual=msg=>{special.push(msg);return true}
  if(pose&&bright.length!==visible.length)
    evidence.push(pose.name+' 排除非当前形态节点 '+[...new Set(bright.filter(s=>hidden.has(s.node)).map(s=>s.node))].join('、'))
  if(wc&&!pose&&bright.length){
    checks.push('缺少可确认的待机轨，暂不使用静态材质定位')
    return false
  }
  const crystals=named(/^(?:Bldg|Unit)_Protoss_.*Crystal/i)
  const crystal=visible.find(s=>s.crystal)
  const nozzles=named(/^Star2Part.*(?:jet\d|jetglow|jetfire|eng_glowstand|engineglowstand)/i).filter(a=>!/smoke|damage|death/i.test(a.name))
  const warning=named(/^(?:hazard light|redlight|light_blink)/i)
  if(crystals.length===1&&crystal&&e.building){
    add('crystal',nodes(crystals),crystal.color,'structure.active','晶体节点与晶体材质一致，完工后随供能')
  }else if(e.building&&warning.length>=2&&lit){
    add('signal',nodes(warning),'#ff7933','structure.active','同组警示灯仅取一个位置')
  }
  if(nozzles.length&&(e.flying||e.canLift))
    add(e.building?'jet':'engine',nodes(nozzles),'#ff984c',e.building?'structure.lift':'flight.thrust','仅在喷口工作时合并同组喷焰')
  if(bindings.length)return true
  if(e.building&&warning.length&&!lit)return note('指示灯未达到发光面阈值，只保留灯面自亮')
  if(!lit)return false
  const dominant=lit.share>=rules.minShare
  const strong=(s,re)=>s.drivers[0]?.share>=.85&&re.test(s.drivers[0].name)
  if(!wc&&e.building&&e.race==='protoss'&&dominant&&lit.additive&&
    strong(lit,/^(Protoss_)?Powered_Effect\d*$/i)&&clips(/^Stand Unpowered/i)){
    // The large powered shell is scaled down to zero while idle. Do not use
    // its collapsed submesh or the centre of the texture as a persistent lamp.
    const wake=named(/^Star2Part\d+powerup\d*$/i),center=named(/^Ref[ _]Center$/i)
    const origin=wake.length===1?wake:center
    if(origin.length===1){
      add('restored',nodes(origin),lit.color,'snapshot.powered.rising',
        lit.drivers[0].name+' 与断电动作匹配。仅同一可见实体从断电转通电，排除初见、折跃与完工')
      return true
    }
  }
  if(e.building&&dominant&&strong(lit,/_Light\d*$/i)){
    add('socket',nodes([lit.drivers[0]]),lit.color,'structure.active','发光面随独立灯骨，驻军射孔不参与')
    return true
  }
  if(e.building&&/^liquid$/i.test(lit.name)&&clips(/^Stand Work/) && dominant){
    const pistons=namedDrivers(lit,/_Piston_\d+$/i)
    if(pistons.length>=2&&shares(pistons)>.95){
      add('chamber',nodes(pistons),lit.color,'structure.work','反应液随多根活塞运动，工作时合并成一道弱光')
      return true
    }
  }
  if(!wc&&e.race==='protoss'&&e.flying&&clips(/^Stand Work/)&&named(/Star2Part\d+energy\d*$/i).length===2){
    if(row.abilityIds?.includes('warp_prism_transport_mode'))
      add('prism',nodes(named(/Star2Part\d+energy\d*$/i)),lit.color,'pose.Stand Work','仅展开相位形态，收起和移动时关闭')
    else if(row.abilityIds?.includes('warp_prism_phasing_mode'))return note('运输形态屏蔽相位灯，展开后由另一形态接管')
    else return false
    return true
  }
  if(!wc&&e.race==='protoss'&&lit.additive&&dominant&&shares(namedDrivers(lit,/^Sphere\d+$/i))>.95){
    add('spirit',nodes(namedDrivers(lit,/^Sphere\d+$/i)),lit.color,'actor.energy','合并双能量球，不使用全身亮面作灯位')
    return true
  }
  const core=named(/^Star2Part.*energyMainx?$/i)
  if(!wc&&core.length&&e.race==='protoss'&&visible.some(s=>s.additive&&s.drivers.some(d=>/^Torus/i.test(d.name)))){
    add('spirit',nodes(core),visible.find(s=>s.additive).color,'actor.energy','能量环和主能量节点对应，冲击命中沿用原灯')
    return true
  }
  if(wc){
    if(e.building&&strong(lit,/^root_bind_jnt$/i)&&lit.coverage<.01&&ctx.workingSparks)
      return note('多窗亮点随根骨，工作烟火只有短闪，维持原材质')
    const book=namedDrivers(lit,/_book_bind_jnt$/i)
    if(dominant&&lit.spread<=rules.maxSpread&&
       (shares(book)>.95||strong(lit,/^weapon(_stretch)?_bind_jnt$/i))){
      add('relic',triangle(lit),lit.color,'pose.equipment.visible',book.length?'书页前后两面只跟随一个蒙皮采样点':'只跟随武器发光面，头饰不增灯')
      return true
    }
    const egg=visible.find(s=>/:egg_geo_/i.test(s.meshName)&&strong(s,/^egg_bind_jnt$/i))
    if(egg&&/alternate/i.test(pose.name)){
      add('relic',nodes([egg.drivers[0]]),egg.color,'pose.egg.visible','仅蛋形态，排除破壳、死亡与火鸟本体')
      return true
    }
    const water=visible.filter(s=>/water_geo_/i.test(s.meshName)&&strong(s,/^cog_bind_jnt$/i))
    if(e.building&&water.length===1&&model.surfaces.filter(s=>/water_geo_/i.test(s.meshName)).length>1){
      add('socket',nodes([water[0].drivers[0]]),water[0].color,'pose.basin.visible',
        pose.name+' 仅节点 '+water[0].node+' 的能量池可见，跳过其他升级层')
      return true
    }
    const gem=visible.find(s=>strong(s,/_crystal_bind_jnt$/i))
    if(e.building&&gem&&/upgrade/i.test(pose.name)){
      add('socket',nodes([gem.drivers[0]]),gem.color,'pose.crystal.visible',pose.name+' 仅选本层实际驱动亮面的晶体骨骼')
      return true
    }
    const exhaust=namedDrivers(lit,/_exhaust_\d+_bind_jnt$/i)
    if(e.flying&&exhaust.length>=2&&shares(exhaust)>.9){
      add('engine',nodes(exhaust),lit.color,'flight.thrust','合并有发光权重的排气管，空中炮火独立')
      return true
    }
    if(strong(lit,/^eye_bind_jnt$/i)&&/:eye_geo_/i.test(lit.meshName))
      return note('侦察眼只保留眼球自亮，不向环境泄露侦察位置')
    if(shares(namedDrivers(lit,/_chimney_bind_jnt$/i))>.95)
      return note('烟囱余火留在材质上，重型抛射物使用已有飞行灯')
    if(/:serpent_geo_/i.test(lit.meshName)&&lit.coverage>.3){
      const head=named(/^Head[ _]Ref$/i)
      if(head.length===1&&clips(/^Attack/i)){
        add('ward',nodes(head),lit.color,'pose.ward.attack','蛇形结界只在可见攻击动作短亮，排除分裂弹和死亡')
        return true
      }
    }
    if(/owlScout|spiritOfVengeance/i.test(lit.meshName)&&lit.coverage>.3)
      return note('光色铺满召唤体或侦察体，保留材质，禁止整队常亮')
    if(e.building&&/egg_\d+_bind_jnt/i.test(visible.flatMap(s=>s.drivers.map(d=>d.name)).join(' ')))
      return manual('巢穴与多枚蛋分属不同骨骼，孵化亮点需单独选位')
  }
  if(dominant&&lit.spread<=rules.maxSpread&&!lit.additive&&!e.hero&&!wc&&row.source!=='authored'){
    add('surface',triangle(lit),lit.color,'model.visible','单一集中亮区，仅绑定当前原模，切换外观和隐身时禁用')
    return true
  }
  return false
}
