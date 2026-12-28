// Keep review results separate from eligibility. No runtime code imports
// this file and neither a clean scan nor a present consumer is a play test.
import {templates} from './templates.mjs'

const status=r=>r?.delegation?'共用矿口配置':r?.status==='configured'?'新增或复用绑定':r?.status==='reuse'?'沿用现有灯':r?.status==='off'?'关闭新增灯':'待核对'
const show=r=>r?.route?.note??r?.configuration?.note??'资料未齐'
const names=r=>r?.bindings.map(b=>templates[b.template].label).join('、')||'—'
export const sourceOf=r=>r.id.startsWith('wc3_')?'wc':r.id.startsWith('scx_')?'crossHeroes':'main'
const groupTitle={main:'星际主工程',crossHeroes:'整合树的星际英雄与设施',wc:'整合树的魔兽四族'}

export function buildReadiness(data,{table,csv,ok,ready}){
  const {rows,audit}=data,byId=new Map(rows.map(r=>[r.id,r]))
  const group=Object.groupBy(ready,sourceOf)
  const variants=rows.filter(r=>r.scope==='variant')
  const targets=audit.checked.map(v=>byId.get(v.id)).filter(Boolean)
  const checked=audit.checked.filter(v=>v.resolved).length
  const extra=variants.filter(r=>!audit.checked.some(v=>v.id===r.id))
  const bound=targets.filter(r=>r.scope!=='variant')
  const outfits=targets.filter(r=>r.scope==='variant')
  const canStart=ok&&checked===audit.checked.length&&audit.watch.length===0
  const decision=canStart?'可开始分批接入，暂不建议默认开启。':'需要先处理未解析的对象。'
  const message='本轮清单已处理 '+checked+' / '+audit.checked.length+' 项。'+decision
  const scope=Object.entries(groupTitle).map(([key,title])=>{
    const rs=group[key]??[]
    return [title,rs.length,rs.flatMap(r=>r.bindings).length]
  })
  const files={}
  const lines=['# 光源接入评估','[扫描总表](README.md) · [漏项记录](audit.md) · [本次明细](followup.csv) · [完整配置](lighting.json)',
    '**'+message+'**',
    '主名册按单位和建筑计数。外观与变形策略只替换对应形态的绑定，不增加单位数。接入时，主工程应只加载 main 范围。整合工程可使用 main、crossHeroes 和 wc 三组，覆盖同一份主名册。',
    table(['来源','有绑定的对象','绑定阶段'],scope),
    '## 逐款处理']
  const sheet=[['范围','名称','ID','结果','模型标签','新绑定','沿用','关闭','处理说明','涉及动作或切换','源文件','飞行子模型']]
  for(const [heading,list] of [['五项发光线索',bound],['原八项换装与过渡',outfits],['追加核对的三款外观',extra]]){
    lines.push('### '+heading,table(['对象','ID','处置','依据和限制'],list.map(r=>[r.name,r.id,status(r),show(r)])))
    for(const r of list)sheet.push([heading,r.name,r.id,status(r),r.route?.modelTag,names(r),r.reuse.join(' / '),
      r.route?.suppress.join(' / '),show(r),r.route?.directions?.map(d=>d.from+' → '+d.to+' · '+d.clip).join(' / ')??r.bindings.map(b=>b.trigger).join(' / '),r.assetPath,r.flightFile])
  }
  lines.push('## 三种过渡的双向切换',
    table(['源形态','目标形态','动画','照明'],variants.flatMap(r=>(r.route?.directions??[]).map(d=>
      [d.from,d.to,d.clip,d.gain?(d.gain.invert?'衰减':'增强')+' · '+d.gain.edges.join(' 到 '):'整段关闭新增灯']))),
    '只读当前可见快照的 morphTarget 和 morphProgress，进度区间为 [0, 1)。加载中仍显示旧模型时，先停用原形态灯。当前外观、目标和动作匹配后才允许过渡灯。完成、取消、死亡、失去可见性时立即释放。已发射的独立弹体按自身寿命结束。',
    '## 正式接入的先后顺序',
    '1. 先接入公共呈现层。保留默认关闭和按配置版本回退。明确把离线配置纳入目标工程的构建输入，按外观标签和网格摘要分流。整局当前尚无读取此配置的模块。',
    '2. 在主工程先接可见快照、工作灯与事件定位。区域光改用现有 pulseFrame。开火和采集事件从可见 shooterId 解析来源，原始挂点名称与加载器名称均校对。不能重复调用已有的枪口闪光。八槽灯池分配前应按交火、技能、场景优先级筛选。上限和画质分档需要实测。',
    '3. 在七族整合工程补充法术及采集绑定。侍僧按有实际采集工位的可见目标去重，小精灵从当前可见树木与摆放后的核心取点。祭坛复活和献祭要读取公开 factionJob，不能只看训练队列。夜哨射击由整合版的 shade-rifle 接管。疾病云只对存活可见的云团生效。',
    '4. 制作人发起专项后，从正式入口对照开关前后效果和帧间隔。优先检查形态切换、取消和换装、隐身与迷雾、暂停、成群采集、战斗灯争用、首建与首场战斗。当前没有接入后的画面、帧率或稳定性结果。',
    '## 名册外的剩余工作',
    '另有 '+audit.extra.length+' 项在[独立待办](audit.md)中。中立、酒馆和战役条目未计入七族覆盖率，完整对局可能遇到这些对象。未知模型应沿用原效果，不能借用其他模型节点。')
  files['readiness.md']=lines.join('\n\n')+'\n'
  files['followup.csv']=csv(sheet)
  return {files,message,canStart,variants}
}
