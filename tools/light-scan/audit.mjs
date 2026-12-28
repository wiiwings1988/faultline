import {races} from './catalog.mjs'
import {baseline,recipes,followups} from './resolve.mjs'
import {templates} from './templates.mjs'

const pending=new Set(['missing','custom','review'])
const distinctive=/crystal|lantern|healingward|wisp|_cast|_stand$/i
const notes=[
  [/^Wisp/,'有待机和采集粒子，WispLight 的核心与光晕使用精灵贴片，可另评估采集时的地面受光。'],
  [/CrystalBeams/,'有多路水晶光束。需核实哪些束指向同一焦点，避免按束数开灯。'],
  [/^AV_Stand/,'待机粒子与晶体骨分属不同节点。应先核对旋转方块的实际亮面。'],
  [/HealingWard/,'治疗结界有存活粒子。先区分治疗范围提示和结界自身受光。'],
  [/Acolyte_Cast/,'采金动作有手部与符文粒子。需要与同一金矿的矿口光去重。'],
]

// A second pass on actors previously considered complete. These hints do
// not change the classification or turn a particle name into a light.
function remainingSignals(r,raw,covered=[]){
  if(!['off','reuse'].includes(r.status)||!raw)return
  const hits=raw.emitters.filter(f=>!covered.some(c=>c.id===f.id&&c.name===f.name)&&f.tag==='CORN'&&distinctive.test(f.name)&&
    f.positiveClips.some(c=>c===r.pose||c===r.work)&&!/death|portrait|birth/i.test(f.name))
  if(!hits.length)return
  return {id:r.id,name:r.name,signals:hits.map(h=>h.name),
    note:notes.find(([re])=>hits.some(f=>re.test(f.name)))?.[1]??'复核实际动作和亮面后再决定是否加灯。'}
}

function auditBinding(r,b,m,source){
  const a=b.anchor,profile=templates[b.template]
  const check=(ok,reason)=>{if(!ok)throw Error(b.trigger+' · '+reason)}
  check(profile&&a&&b.trigger&&b.guards?.length&&/^#[0-9a-f]{6}$/i.test(b.color),'定义不完整')
  const known=(index,name)=>[...(m?.anchors??[]),...(m?.rig??[])].some(n=>n.node===index&&(!name||n.name===name))
  const joints=parts=>{
    const used=new Set()
    for(const n of parts){
      check(known(n.node,n.name)&&!used.has(n.node),'挂点缺失或重复')
      used.add(n.node)
    }
    check(used.size>0,'挂点为空')
  }
  if(a.kind==='event'){
    check(a.point&&a.match,'缺少公开事件条件')
    if(a.match.type==='spell')check(r.activeSpells?.some(s=>s.id===a.match.spellId&&s.shape===(a.shape??a.match.shape)),'技能或形态不符')
    if(a.match.type==='mine')check(a.match.sourceKind===r.parent&&known(a.tip.node,a.tip.name)&&a.method==='body.workToolWorld','工具与工位不匹配')
    if(a.match.type==='shot')check(a.match.sourceKind===(r.scope==='variant'?r.parent:r.id)&&!!(a.match.weaponEffect||a.match.style),'武器触发条件不符')
    if(a.match.collection==='frame.hazardZones')check(r.abilityIds?.includes(a.match.kind)&&a.identity==='currentFrameOnly','区域名或生命周期不符')
    if(a.launchGroups)joints(a.launchGroups.flat())
  }else if(a.kind==='nodes'){
    joints(a.nodes.map(node=>({node})))
    if(a.gate)check(known(a.gate.node,a.gate.name)&&a.nodes.every(i=>m.parents[i]===a.gate.node),'显隐父级不符')
  }else if(a.kind==='jet'){
    check(a.cases.length===2&&a.instance===0&&a.cases[0].model===r.mesh&&a.cases[1].model===r.flight,'喷口与外观对应错误')
  }else if(a.kind==='barrels'){
    joints(a.groups.flat())
    check(a.match.shooterKind===r.id&&a.modelTag==='sc2:'+r.modelKey&&profile.operation==='reanchorExisting','武器或原灯复用不符')
  }else if(a.kind==='triangle'){
    const pose=m.poses.find(p=>p.name===b.pose)
    check(m.surfaces.some(s=>['node','mesh','primitive','triangle','corner'].every(k=>s[k]===a[k])),'没有对应的发光三角形')
    check(!pose?.hidden.includes(a.node)&&!pose?.mixed.includes(a.node),'当前形态下挂点不可见')
  }else if(a.kind==='sockets'){
    joints(a.sites)
    for(const s of a.sites)check(source?.emitters.some(f=>f.id===s.originalId&&f.name===s.particle&&f.parentName===s.name),'发射器父骨不符')
  }else if(a.kind==='phases'){
    const seen=new Set()
    for(const phase of a.phases){
      const slots=new Set(),emitters=new Set()
      check(phase.clips.length&&phase.lamps.length&&phase.lamps.length<=profile.maxLights,'阶段为空或超出灯数')
      for(const c of phase.clips){
        check(!seen.has(c)&&m.poses.some(p=>p.name===c),'阶段冲突或缺少动作')
        seen.add(c)
      }
      for(const lamp of phase.lamps){
        check(lamp.sites.length&&!slots.has(lamp.slot),'灯位重复或为空')
        slots.add(lamp.slot)
        for(const s of lamp.sites){
          if(s.space==='bone')check(known(s.node,s.name),'绑定骨缺失')
          check(s.offset.length===3&&s.offset.every(Number.isFinite),'无效局部偏移')
          if(s.emitter==null)continue
          const fx=source?.emitters.find(f=>f.id===s.emitter&&f.name===s.particle)
          check(fx&&phase.clips.every(c=>fx.positiveClips.includes(c))&&!emitters.has(s.emitter),'跨级、错轨或重复粒子')
          emitters.add(s.emitter)
        }
      }
    }
  }else if(a.kind==='procedural'){
    if(a.point==='body.wisp.core'){
      check(a.match.kind===r.id&&a.match.targetAppearance==='tree'&&a.sources.length===2&&b.guards.includes('visibleTarget'),'小精灵锚点或目标不匹配')
      for(const f of a.sources)check(known(f.node,f.name)&&source?.emitters.some(e=>e.id===f.originalId&&e.parentName===f.name),'小精灵原始锚点缺失')
    }else check(!m&&a.match.kind===r.id&&a.point==='body.glow'&&b.guards.includes('onePerCloud'),'无网格特例不符')
  }else check(false,'未知锚点类型')
}

export function audit(data){
  const main=data.rows.filter(r=>Object.hasOwn(races,r.scope))
  const old=new Map(baseline.map(r=>[r.id,r])),current=new Map(main.map(r=>[r.id,r]))
  const reviewed=baseline.filter(r=>r.status==='custom')
  const flags=[],watch=[],errors=[]
  const report=(id,reason)=>errors.push({id,reason})
  for(const r of baseline)if(!current.has(r.id))report(r.id,'原名册条目缺失')
  for(const id of recipes.keys())if(!current.has(id))report(id,'专配缺少对应对象')
  const variants=data.rows.filter(r=>r.scope==='variant')
  for(const r of [...main,...variants]){
    if(r.scope==='variant'){
      if(!r.route?.modelTag||!r.route.note||r.route.selection!=='replaceBase')report(r.id,'外观没有独立选择策略')
      if(r.parent&&!current.has(r.parent))report(r.id,'外观缺少原型')
      if(r.route?.directions?.some(d=>!current.has(d.from)||!current.has(d.to)))report(r.id,'缺少变形端点')
    }
    const last=old.get(r.id),m=data.models[r.mesh],src=data.sources[r.raw]
    if(!last&&r.scope!=='variant')flags.push({id:r.id,reason:'新名册条目'})
    else if(last&&(last.mesh!==(r.mesh??'-')||last.raw!==(r.raw??'-')||r.scope!==last.scope))flags.push({id:r.id,reason:'模型、粒子源或阵营已变化'})
    if(last?.status==='custom'&&r.status!=='configured')report(r.id,'原专配未解析')
    if(pending.has(r.status))flags.push({id:r.id,reason:'仍待处理 '+r.status})
    if(['auto','configured'].includes(r.status)!==!!r.bindings.length&&!pending.has(r.status))report(r.id,'状态与候选数量不符')
    let accounted=[]
    if(r.delegation){
      const owner=current.get(r.delegation.owner)
      const {sources,guards,covered}=r.delegation
      if(!owner?.bindings.some(b=>b.template==='center'&&b.anchor.phases?.some(p=>p.gainWhen?.source===r.id&&p.gainWhen.stack===false)))
        report(r.id,'未找到可共用的矿口灯')
      else if(new Set(sources.map(s=>s.node)).size!==2||!guards.includes('boundSlot != null')||
        sources.some(s=>!src.emitters.some(f=>f.id===s.originalId&&f.parentName===s.name&&f.positiveClips.includes(r.work))))
        report(r.id,'采集挂点或动作不完整')
      else accounted=covered
    }
    const active=new Set()
    for(const b of r.bindings){
      const k=b.trigger+'|'+b.template
      if(active.has(k))report(r.id,'同一阶段重复绑定 '+k)
      active.add(k)
      try{auditBinding(r,b,m,src)}catch(err){report(r.id,err.message)}
    }
    const signal=remainingSignals(r,src,accounted)
    if(signal)watch.push(signal)
  }
  const checked=followups.map(expected=>{
    const r=data.rows.find(item=>item.id===expected.id)
    const resolved=!!r&&r.scope===expected.scope&&r.mesh===expected.mesh&&(r.raw??'-')===expected.raw&&
      (r.flight??'-')===expected.flight&&!pending.has(r.status)&&!errors.some(err=>err.id===r.id)&&
      !watch.some(w=>w.id===r.id)&&!!r.configuration&&(!!r.route||r.status==='configured'||!!r.delegation)
    if(!resolved)report(expected.id,'上轮线索未被有效配置覆盖')
    return {id:expected.id,before:expected.status,now:r?.status,resolved}
  })
  const routes=new Set(),directions=new Set()
  for(const r of variants.filter(r=>r.route)){
    const key=r.route.modelTag+'|'+r.mesh
    if(routes.has(key))report(r.id,'外观选择条件重叠')
    routes.add(key)
    if(r.flight){
      const flight=data.models[r.flight]
      const matches=(model,n)=>model?.anchors.some(a=>a.node===n.node&&a.name===n.name)
      if(!r.route.air||r.route.air.mesh!==r.flight||
         [...r.route.air.hands,...r.route.air.barrels,...r.route.air.pods].some(n=>!matches(flight,n))||
         r.bindings.find(b=>b.anchor.kind==='jet')?.anchor.cases.some(c=>!matches(data.models[c.model],c.driver)))
         report(r.id,'喷口或飞行挂件未解析')
    }
    for(const d of r.route.directions??[]){
      const k=d.from+'>'+d.to
      if(directions.has(k)||!data.models[r.mesh].tracks.some(c=>c.name===d.clip&&c.duration>0))report(r.id,'变形方向冲突或缺少动作')
      directions.add(k)
      for(const id of [d.from,d.to]){
        if(current.get(id)?.bindings.some(b=>b.anchor.kind!=='event'&&!b.guards.includes('notMorphing')))report(id,'端点灯未排除变形')
      }
    }
  }
  data.errors.push(...errors)
  return {checked,variants:routes.size,directions:directions.size,baselineSize:old.size,expected:reviewed.map(r=>r.id),resolved:reviewed.filter(r=>current.get(r.id)?.status==='configured').length,
    watch,flags,errors,extra:data.rows.filter(r=>!current.has(r.id)&&pending.has(r.status)).map(r=>r.id)}
}
