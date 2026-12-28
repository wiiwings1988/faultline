import {delivery} from './delivery.mjs'
import {compare} from './comparison.mjs'
import {races,extra} from './catalog.mjs'
import {templates,labels} from './templates.mjs'

const scopeNames={...races,...extra}
const percent=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—'
const count=(rs,status)=>rs.filter(r=>r.status===status).length
const candidates=rs=>rs.filter(r=>r.bindings.length)
const unique=rs=>new Set(rs.map(r=>r.mesh).filter(Boolean)).size
const nameOf=r=>scopeNames[r.scope]
const reason=r=>[...r.special,...r.checks,...r.reuse,...r.evidence].join('。')||
  (r.status==='off'?'未找到足够证据，保留现状':'按模板生成建议，待实机确认')
const templateOf=r=>[...new Set(r.bindings.map(b=>templates[b.template].label))].join('、')||'—'
const csv=rows=>'\uFEFF'+rows.map(row=>row.map(cell=>{
  const s=String(cell??'')
  return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
}).join(',')).join('\r\n')+'\r\n'
const md=row=>'| '+row.map(v=>String(v).replaceAll('|','｜').replaceAll('\n',' ')).join(' | ')+' |'
function table(header,rows){
  return [md(header),md(header.map(()=>'---')),...rows.map(md)].join('\n')
}
function anchorText(a,model){
  if(a.kind==='jet')return a.cases.map(c=>c.when+' '+c.driver.name+' #'+c.driver.node).join(' / ')
  if(a.kind==='phases')return a.phases.map(p=>p.clips.join(' / ')+' → '+p.lamps.map(l=>l.sites.map(s=>s.emitter!=null?s.particle+' #'+s.emitter+'@'+(s.node??'rig'):s.name+' #'+s.node).join('+')).join('、')).join('，')
  if(a.kind==='barrels')return a.groups.map(group=>group.map(n=>n.name+' #'+n.node).join(' + ')).join(' / ')
  if(a.kind==='procedural')return a.offset?a.point+' + ('+a.offset.join(',')+')':a.point

  if(a.kind==='sockets')return a.sites.map(s=>s.name+' #'+s.node+' + ('+s.offset.join(',')+')').join(' / ')
  if(a.kind==='nodes')return a.nodes.map(i=>(model.anchors.find(n=>n.node===i)??model.rig?.find(n=>n.node===i))?.name+' #'+i).join(' + ')
  if(a.kind==='event')return a.point+(a.shape?' · '+a.shape:'')
  return '节点 '+a.node+' / 图元 '+a.primitive+' / 三角形 '+a.triangle+' / 采样 '+a.corner
}
const byRace=(rs,groups)=>Object.entries(groups).map(([k,n])=>[n,rs.filter(r=>r.scope===k)])
function matrix(pairs){
  return table(['分组','总数','建筑','有候选¹',...Object.values(labels)],pairs.map(([n,rs])=>
    [n,rs.length,rs.filter(r=>r.category==='建筑').length,candidates(rs).length,...Object.keys(labels).map(s=>count(rs,s))]))
}

export function report(data){
  const {rows,models,errors,drift}=data
  const main=rows.filter(r=>Object.hasOwn(races,r.scope))
  const groups=byRace(main,races)
  const auto=count(main,'auto'),manual=main.filter(r=>r.status==='configured')
  const check=main.filter(r=>['review','custom','missing'].includes(r.status))
  const model=main.filter(r=>r.bindings.some(b=>b.anchor.kind!=='event'))
  const event=main.filter(r=>r.bindings.some(b=>b.anchor.kind==='event'))
  const both=model.filter(r=>event.includes(r))
  const procedural=main.filter(r=>r.category==='粒子特例')
  const types=['建筑','单位','英雄形态','粒子特例'].map(t=>[t,main.filter(r=>r.category===t)])
  const detail=(r,b)=>anchorText(b.anchor,models[r.mesh])
  const packageReport=delivery(data,{table,csv,detail})
  const ready=main.filter(r=>r.status==='auto')
  const presets=ready.map(r=>({id:r.id,name:r.name,modelKey:r.modelKey,mesh:r.mesh,
    bindings:r.bindings.map(b=>({...b,location:detail(r,b)}))}))
  const delta=compare(main,{table,csv,detail})
  const text=[
    '# 七族光源扫描',
    '[首轮待审 122 项](review.md) · [复核明细 CSV](review.csv) · [本次逐款专配](manual.md) · [严格候选 JSON](candidates.json) · [全量明细 CSV](inventory.csv) · [绑定建议 CSV](bindings.csv) · [模型证据 JSON](scan.json)',
    '仅离线扫描。自动候选表示能给出模板、位置、触发条件和颜色，仍需局内确认。未修改模型或点亮灯光。',
    errors.length||drift.length?'**结果不完整**。缺件 '+errors.length+' 项，跨工作树映射分歧 '+drift.length+' 项，详见 scan.json。':'',
    '## 本次补扫与接入判断',
    packageReport.followup,
    '[13 项和追加外观明细](readiness.md) · [本轮可筛选清单](followup.csv)',
    '## 专配与覆盖',
    '[完整离线配置](lighting.json) · [逐款专配 CSV](custom.csv) · [遗漏和接入风险](audit.md)',
    packageReport.intro,
    '原待专配 '+data.audit.expected.length+' 项，已解析 '+data.audit.resolved+' 项。仍有 '+check.length+' 项未解决。另有 '+count(main,'reuse')+' 项沿用已有灯，'+count(main,'off')+' 项暂不加灯。额外待核线索 '+data.audit.watch.length+' 项。',
    '## 七族覆盖',
    matrix([...groups,['七族合计',main]]),
    '¹ 有候选是交叉统计，包含部分需复核和专配的对象。右侧各类互斥。每个 ID 只计一次。',
    matrix(types),
    '## 模型与事件的覆盖',
    '自动候选中，'+count(model,'auto')+' 项有模型位置，'+count(event,'auto')+' 项有事件位置，'+count(both,'auto')+' 项兼有两种位置。仅靠事件定位的 '+(ready.length-count(model,'auto'))+' 项无法据此获得待机灯位。',
    '算上逐款专配后，模型挂点或表面定位覆盖 '+model.length+' 项，弹体、武器或技能事件覆盖 '+event.length+' 项，二者重叠 '+both.length+' 项。单有发光贴图、射程、武器骨或命中特效都不能证明适合加灯。',
    table(['模板','可生成 ID','自动候选','提议触发阶段'],Object.entries(templates).map(([id,t])=>{
      const rs=main.filter(r=>r.bindings.some(b=>b.template===id))
      return [t.label,rs.length,count(rs,'auto'),t.phase]
    })),
    '## 先看哪些对象',
    table(['阵营','可直接出建议','已专配'],groups.map(([n,rs])=>[n,...['auto','configured'].map(s=>rs.filter(r=>r.status===s).map(r=>r.name).join('、')||'—')])),
    '专配共涉及 '+unique(manual)+' 份不同战场网格和 '+manual.filter(r=>!r.mesh).length+' 个无网格对象。共享模型可以共用挂点，升级和变身还要区分动作。',
    '## 扫描范围',
    '七族按实际指令 ID 计数，包含自研火蝠和医疗兵、英雄、召唤物及独立形态。'+main.filter(r=>r.mesh).length+' 个 ID 绑定 '+unique(main)+' 份不同 GLB。'+procedural.map(r=>r.name).join('、')+'用程序表现。七族中有 '+main.filter(r=>models[r.mesh]?.maps).length+' 个 ID 引用自发光贴图。中立标记优先于种族字段。下列附表不计入七族覆盖率。',
    matrix(byRace(rows,extra)),
    '共 '+rows.length+' 条记录，按解压后文件摘要去重为 '+Object.keys(models).length+' 份战场 GLB。独立换装、变形过渡、战役和中立对象可在全量 CSV 按“范围”筛选。范围不含死亡碎片、肖像、纯预览模型、旧训练场专用对象和环境装饰。',
    '复扫使用项目根目录的 `npm run scan:lights`。完整方法与阈值见工具目录的 README。'
  ]
  const inventory=[['范围','类别','名称','ID','结论','候选模板','数量','依据与动作','模型包','来源','模型路径','独立模型 SHA256','引用自发光','实际灯节点','原始粒子名','主要发光颜色','主要发光面面积占比','来源挂点','待机轨','工作轨','亮面驱动骨']]
  const bindings=[['范围','名称','ID','对象结论','模板','阶段','触发条件','定位方式','位置','建议色','优先级','模型 SHA256','匹配条件','适用约束','目录键']]
  for(const r of rows){
    const m=models[r.mesh],src=data.sources[r.raw]
    const pose=m?.poses.find(p=>p.name===r.pose)
    const hot=m?.surfaces.find(s=>s.samples>0&&!pose?.hidden.includes(s.node)&&!pose?.mixed.includes(s.node))
    inventory.push([nameOf(r),r.category,r.name,r.id,labels[r.status],templateOf(r),r.bindings.length,reason(r),
      r.modelKey,r.source,r.assetPath,r.mesh,m?(m.maps?'有':'无'):'不适用',m?.lights.length,
      src?.emitters.map(e=>e.name).join(' / '),hot?.color,hot?.coverage,m?.anchors.map(n=>n.name).join(' / '),r.pose,r.work,
      hot?.drivers.map(d=>d.name+' #'+d.node+' '+(d.share*100).toFixed(1)+'%').join(' / ')])
    for(const b of r.bindings){
      const t=templates[b.template]
      bindings.push([nameOf(r),r.name,r.id,labels[r.status],t.label,t.phase,b.trigger,b.anchor.kind,detail(r,b),b.color,t.priority,r.mesh,JSON.stringify(b.anchor.match??{}),b.guards.join(' / '),b.sourceRefs?.join(' / ')])
    }
  }
  return {...delta.files,...packageReport.files,'candidates.json':JSON.stringify({format:2,enabled:false,templates,presets},null,2)+'\n',
    'README.md':text.filter(Boolean).join('\n\n')+'\n',
    'inventory.csv':csv(inventory),'bindings.csv':csv(bindings)}
}
