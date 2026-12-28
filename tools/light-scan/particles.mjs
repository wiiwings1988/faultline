// PLACEHOLDER_WC3. The converter sorts the BONE / HELP / ATCH records by
// their original ID. Cross-check the resulting joint name and compute a
// parent-local offset in the converter's Y-up coordinate system.
export function sockets(m,raw,pose,work){
  if(!raw||!m.rig?.length||!m.unitScale)return []
  const out=[]
  for(const fx of raw.emitters){
    if(fx.tag!=='CORN'||!fx.pivot||!fx.parentPivot||!fx.parentName)continue
    if(/hero.?glow|death|portrait|decay|birth|damage/i.test(fx.name))continue
    const joint=m.rig[fx.parentJoint]
    if(!joint||joint.name!==fx.parentName)continue
    const clips=fx.positiveClips.filter(name=>name===pose?.name||name===work?.name)
    if(!clips.length)continue
    const offset=[1,2,0].map(i=>Number(((fx.pivot[i]-fx.parentPivot[i])*m.unitScale).toFixed(4)))
    out.push({...joint,offset,clips,particle:fx.name,originalId:fx.id})
  }
  return out
}

export function particleSignals(row,m,raw,pose,work,ctx){
  const {e}=row
  const points=sockets(m,raw,pose,work)
  ctx.sockets=points

  const {bindings,evidence}=ctx
  const emit=(template,sites,trigger,color,note)=>{
    bindings.push({template,anchor:{kind:'sockets',sites},trigger,color})
    evidence.push(note)
    return true
  }
  const match=(bone,fx)=>points.filter(p=>bone.test(p.name)&&fx.test(p.particle))
  const paired=sites=>sites.length===2&&new Set(sites.map(p=>p.node)).size===2
  const lanterns=match(/lantern/i,/_stand/i)
  if(e.ancient&&paired(lanterns)){
    for(const p of lanterns)for(const w of points)if(w.node===p.node&&/_working/i.test(w.particle))
      p.clips=[...new Set([...p.clips,...w.clips])]
    return emit('lanterns',lanterns,'pose.rooted.lanterns','#ffb660','双灯笼按左右父骨分开跟随，排除死亡网格和手杖')
  }
  const trunk=match(/trunk_.*bind_jnt/i,/_glow$/i).filter(p=>p.clips.includes(pose.name))
  if(e.ancient&&trunk.length===1){
    return emit('socket',trunk,'pose.rooted.active','#85caff','扎根时采用树干发光挂点，排除攻击动作的工作特效')
  }
  const hands=match(/bone_hand_(left|right)/i,/_working\d*$/i).filter(p=>p.clips.includes(work?.name))
  if(e.ancient&&paired(hands)){
    return emit('workHands',hands,'pose.rooted.work','#ffc477','仅扎根工作动作的左右手粒子，拔根、移动、停工归零')
  }
  if(e.ancient&&work&&raw.emitters.some(f=>f.parent<0&&/_Working$/i.test(f.name)&&
     f.positiveClips.includes(work.name)&&f.pivot?.every(v=>v===0))){
    ctx.special.push('工作发射器位于模型原点，升级形态另有双手效果。三阶共用模型，需定各阶段的树冠或手部焦点')
    return true
  }
  const gems=match(/_crystal_bind_jnt/i,/stand/i).filter(p=>p.clips.includes(pose?.name))
  if(e.building&&gems.length===1&&/upgrade/i.test(pose?.name)){
    const gem=gems[0],live=m.surfaces.find(s=>s.drivers?.some(d=>d.node===gem.node&&d.share>.85)
      &&!pose.hidden.includes(s.node)&&!pose.mixed.includes(s.node))
    return emit('socket',gems,'pose.crystal.visible',live?.color??'#659bff',
      pose.name+' 的 '+gem.particle+' 对应 '+gem.name+'，仅取本级晶体')
  }
  const blade=match(/weapon_bind/i,/^(glow\d*|frost)$/i)
  if(blade.length>1&&blade.some(p=>/^frost$/i.test(p.particle))&&new Set(blade.map(p=>p.node)).size===1){
    const tip=blade.find(p=>/^frost$/i.test(p.particle))
    return emit('relic',[tip],'pose.weapon.visible','#6acaff',blade.length+' 个同父骨剑光合并，仅绑定冰霜挂点')
  }
  const flame=match(/^bone_chest$/i,/phoenix/i)
  if(e.flying&&flame.length===1&&m.surfaces.some(s=>s.coverage>.2&&!pose.hidden.includes(s.node)&&!pose.mixed.includes(s.node))){
    return emit('spirit',flame,'pose.living.firebird','#ffa460','站立主火核跟随胸骨，翅膀、蛋与死亡粒子不叠加')
  }
  return false
}
