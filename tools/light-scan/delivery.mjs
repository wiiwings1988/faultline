import {buildReadiness,sourceOf} from './readiness.mjs'
import {templates,labels} from './templates.mjs'
import {races,extra} from './catalog.mjs'

const countBy=(rs,status)=>rs.filter(r=>r.status===status).length
const unique=rs=>new Set(rs.map(r=>r.mesh).filter(Boolean)).size
const pct=(n,total)=>total?(100*n/total).toFixed(1)+'%':'—'
const origin=b=>b.origin==='curated'?'专配':'保留'
const nameOf=r=>races[r.scope]??extra[r.scope]
const bindingNames=bindings=>bindings.map(b=>templates[b.template].label+'（'+origin(b)+'）').join('、')

export function delivery(data,{table,csv,detail}){
  const {audit,errors,rows}=data
  const main=rows.filter(r=>Object.hasOwn(races,r.scope))
  const configured=main.filter(r=>r.status==='configured')
  const ready=main.filter(r=>r.status==='configured'||r.status==='auto')
  const unresolved=main.filter(r=>['review','custom','missing'].includes(r.status))
  const shared=Object.values(Object.groupBy(configured.filter(r=>r.mesh),r=>r.mesh)).filter(g=>g.length>1)
  const counts=Object.groupBy(configured,r=>r.bindings.at(-1).template)
  const byRace=Object.entries(races).map(([key,name])=>[name,main.filter(r=>r.scope===key)])
  const ok=!audit.watch.length&&!errors.length&&!data.drift.length&&!audit.flags.length&&!unresolved.length&&audit.resolved===audit.expected.length
  const follow=buildReadiness(data,{table,csv,ok,ready})
  const txt=[ '# 七族光源专配清单',
    '[七族总表](README.md) · [漏项排查](audit.md) · [专配表格](custom.csv) · [离线配置](lighting.json)',
    '原专配清单已解析 **'+audit.resolved+' / '+audit.expected.length+'**。本表含追加配置，合计 '+configured.length+' 项，使用 '+Object.keys(counts).length+' 个模板，覆盖 '+unique(configured)+' 份不同网格和 '+configured.filter(r=>!r.mesh).length+' 个程序化表现。配置默认关闭。原绑定保留，同一灯位的待机、工作动作互斥。',
    '## 模板与共用关系',
    table(['模板','数量','单实例灯数上限','使用对象'],Object.entries(counts).map(([key,rs])=>[templates[key].label,rs.length,templates[key].maxLights,rs.map(r=>rs.some(x=>x!==r&&x.name===r.name)?nameOf(r)+'·'+r.name:r.name).join('、')])),
    '表中上限只针对新增的单个模板。枪口定位复用原闪光，不再申请一个闪光。全场光源仍须共享预算。',
    table(['共用模型','形态','对应工作轨'],shared.map(g=>[g[0].assetPath,g.map(r=>r.name).join('、'),g.map(r=>r.work).join(' / ')])),
    '## 逐款绑定',
    '发射器编号来自原始模型，@ 后是绑定的 GLB 骨骼节点或模型根。表格中同一列用加号组合的发射器只占一处灯位。色值和光强为提议值。']
  const sheet=[['阵营','对象','ID','模板','来源','颜色','阶段','触发条件','定位','约束','强度与范围','专配说明','原始挂点数据','GLB SHA256']]
  for(const [name,rs] of byRace){
    const items=rs.filter(r=>r.status==='configured')
    if(!items.length)continue
    txt.push('### '+name+' · '+items.length,
      table(['名称与 ID','绑定','本次定位','说明'],items.map(r=>[r.name+' '+r.id,bindingNames(r.bindings),
        r.bindings.filter(b=>b.origin==='curated').map(b=>detail(r,b)).join(' / '),r.configuration.note])))
    for(const r of items)for(const b of r.bindings){
      const t=templates[b.template]
      sheet.push([name,r.name,r.id,t.label,origin(b),b.color,t.phase,b.trigger,detail(r,b),b.guards.join(' / '),
        JSON.stringify({...t,...b.parameters}),r.configuration.note,JSON.stringify(b.anchor),r.mesh])
    }
  }
  if(unresolved.length)txt.push('## 未完成',table(['对象','ID','说明'],unresolved.map(r=>[r.name,r.id,[...r.checks,...r.special].join('。')])))
  const report=['# 七族漏项排查','[接入评估和本轮逐款明细](readiness.md)',follow.message,'[七族总表](README.md) · [专配逐款清单](manual.md) · [全量 CSV](inventory.csv)',
    '## 名册与绑定',
    '本次名册 '+main.length+' 项，上版 '+audit.baselineSize+' 项。自动候选 '+countBy(main,'auto')+'，已专配 '+configured.length+'，沿用 '+countBy(main,'reuse')+'，暂不加灯 '+countBy(main,'off')+'，未解决 '+unresolved.length+'。',
    '检查范围包括名册差异、模型摘要、节点与蒙皮、发射器父骨、动作关键帧、重复灯槽、武器与技能匹配字段。检查发生在生成配置时，不能证明游戏已触发、亮度正确或高负载下稳定。']
  if(errors.length||audit.flags.length)report.push(table(['对象','问题'],[...errors,...audit.flags].map(v=>[v.id,v.reason])))
  else report.push('未发现目标 ID 缺失、模型摘要变化、无效绑定或同阶段重复配置。')
  if(audit.watch.length)report.push('## 可再核实的发光线索 · '+audit.watch.length,
    '以下来自暂不加灯或沿用原灯的条目。二次检查筛选待机或工作动作中的水晶、灯笼、治疗结界、精灵和施法粒子。名称与正值关键帧只能证明存在信号，无法判断环境受光是否合适。维持原配置，未计入新增覆盖。',
    table(['对象','ID','当前信号','复核理由'],audit.watch.map(w=>[w.name,w.id,w.signals.join('、'),w.note])),
  )
  report.push('## 换装与过渡',
    '共 '+audit.variants+' 条外观路由，覆盖 '+audit.directions+' 个双向变形分支。路由中明确关闭的过渡灯不会计入缺件。',
    '## 正式接入时的缺口',
    '- 灵能风暴和净化新星使用公开区域快照。'+(data.integration.absentPulse?'当前战术层调用的 pulse 在灯池中未实现，配置指向已有 pulseFrame。接入时替换调用并按帧更新，不用数组序号跨帧追踪。':'区域光调用路径已变化，需重新核对。'),
    '- 雷神和维京只重定位已有枪口闪光。原始节点名可能被加载器把空格换成下划线。接入应优先按 GLB 节点与原名匹配。开火事件不一定带 sourceKind，需要从可见 shooterId 核实兵种和当前外观。',
    '- 疾病之云有独立的程序化表现。疾病伤害、感染状态与区域结算未必产生可见云团，未确认普通战斗必经此表现。无可见云团时不开灯，不根据受害者推断位置。',
    '- 共享灯池在战斗高峰需要优先保障交火。建筑和装饰照明不得挤掉战斗灯。此处没有运行时消费者或性能结论。',
    '## 名册外的关联记录 · '+audit.extra.length,
    '换装、过渡动画、战役和中立对象独立统计，不计入七族分母。替换外观不得自动沿用原模型节点。')
  const extraRows=rows.filter(r=>audit.extra.includes(r.id))
  report.push(table(['范围','对象','ID','结论','依据'],extraRows.map(r=>[nameOf(r),r.name,r.id,labels[r.status],[...r.special,...r.checks].join('。')])))
  const output={
    format:4,enabled:false,complete:ok,readyForPilot:follow.canStart,runtimeValidated:false,templates,mode:'offline-only',
    policy:{clock:'match',visibility:'public snapshot or visible FX only',onHidden:'release',onFormChange:'release before rebind',
      anchorUnits:'GLB local; apply world matrix once',sourceKind:'visible shooterId fallback for shot and mine events',
      precedence:['pending/hidden/dead: release','active morph: replace or suppress','active outfit: replace','exact base mesh only'],
      routeKey:['entity.kind','actor.modelTag','visible mesh SHA256'],onUnknownModel:'suppress',
      transition:{progress:'snapshot.morphProgress',range:'[0,1)',target:'snapshot.morphTarget',combine:'exclusive',
        gainCurve:'smoothstep',releaseOn:['cancel','hidden','completed','targetChange','death'],allowOldRigWhileLoading:false},
      cohorts:{main:['main'],integrated:['main','crossHeroes','wc']},
      sharing:'combat first; exclusive by actor, slot and active phase',onMissing:'skip without creating fallback lights'},
    presets:ready.filter(r=>!errors.some(e=>e.id===r.id)).map(r=>({id:r.id,name:r.name,scope:r.scope,cohort:sourceOf(r),status:r.status,modelKey:r.modelKey,mesh:r.mesh,raw:r.raw,
      note:r.configuration?.note,bindings:r.bindings.map(b=>({...b,location:detail(r,b)}))})),
    variants:follow.variants.filter(r=>r.route&&!errors.some(e=>e.id===r.id)).map(r=>({
      id:r.id,name:r.name,parent:r.parent,modelKey:r.modelKey,mesh:r.mesh,flight:r.flight,status:r.status,
      ...r.route,bindings:r.bindings.map(b=>({...b,location:detail(r,b)}))})),
    delegations:main.filter(r=>r.delegation).map(r=>({id:r.id,cohort:sourceOf(r),...r.delegation})),
    keep:main.filter(r=>r.status==='reuse').map(r=>r.id),off:main.filter(r=>r.status==='off').map(r=>r.id),
    unresolved:unresolved.map(r=>r.id)}
  const intro='同一七族名册共 '+main.length+' 项，自动候选 **'+countBy(main,'auto')+'**，逐款配置 **'+configured.length+'**。合计 **'+ready.length+' / '+main.length+'（'+pct(ready.length,main.length)+'）** 有离线方案。专配单独统计，自动覆盖率为 '+pct(countBy(main,'auto'),main.length)+'。'
  return {intro,followup:follow.message,files:{...follow.files,'lighting.json':JSON.stringify(output,null,2)+'\n','manual.md':txt.join('\n\n')+'\n',
    'custom.csv':csv(sheet),'audit.md':report.join('\n\n')+'\n'}}
}
