// Historical evidence is consumed by reporting only. It must never grant a
// candidate, suppress a warning or silently change the coverage denominator.
import {readFileSync} from 'node:fs'
import {races} from './catalog.mjs'
import {labels,templates} from './templates.mjs'

function tsv(filename){
  const lines=readFileSync(new URL(filename,import.meta.url),'utf8').trimEnd().split(/\r?\n/)
  const keys=lines.shift().split('\t'),map=new Map()
  for(const line of lines){
    const parts=line.split('\t'), id=parts[0]
    if(!id||map.has(id))throw Error('Missing or repeated row in '+filename+' '+id)
    map.set(id,Object.fromEntries(keys.map((k,i)=>[k,parts[i]??''])))
  }
  return map
}
const pct=(n,total)=>(100*n/total).toFixed(1)+'%'
const count=(rs,k)=>rs.filter(r=>r.status===k).length
const coverage=rs=>rs.filter(r=>Number(r.bindings)>0).length
const stat=(rs,fn)=>fn(rs)+' / '+rs.length+'（'+pct(fn(rs),rs.length)+'）'
const strict=rs=>count(rs,'auto')
const present=r=>r.mesh?.slice(0,16)??'-'
const explain=r=>r.bindings.map(b=>templates[b.template].label+' · '+b.trigger).join('，')||'—'

export function compare(rows,{table,csv,detail}){
  const base=tsv('baseline-v1.tsv'),notes=tsv('review-notes.tsv')
  const before=[...base.values()], cohort=before.filter(r=>r.status==='review')
  if(notes.size!==cohort.length||cohort.some(r=>!notes.has(r.id)))throw Error('Review notes do not match the original cohort')
  const current=new Map(rows.map(r=>[r.id,r]))
  const same=r=>current.has(r.id)&&r.scope===current.get(r.id).scope&&r.meshSHA256Prefix===present(current.get(r.id))
  const drift=before.filter(r=>!same(r))
  const comparable=rows.length===base.size&&!drift.length
  const now=cohort.map(old=>current.get(old.id)).filter(Boolean)
  const groups=Object.entries(races).map(([k,n])=>[n,before.filter(r=>r.scope===k),rows.filter(r=>r.scope===k)])
  function line(name,old,cur){
    const sub=cur.filter(r=>base.get(r.id)?.status==='review')
    return [name,old.length,cur.length,strict(old),strict(cur),old.filter(r=>r.status==='review').length,
      ...['auto','reuse','off','configured','custom','review','missing'].map(key=>count(sub,key))]
  }
  const intro=comparable?
    '同一批 '+rows.length+' 个 ID，阵营和战场网格摘要均一致。严格候选由 '+stat(before,strict)+' 增至 '+stat(rows,strict)+'，提高 '+((strict(rows)-strict(before))*100/rows.length).toFixed(1)+' 个百分点。':
    '名册或模型发生变化，前后不能直接比较。原名册缺失、转组或换模 '+drift.length+' 项。'
  const summary='原 '+cohort.length+' 项中，'+strict(now)+' 项可自动生成候选，'+count(now,'reuse')+' 项沿用已有灯，'+count(now,'off')+' 项暂不加灯，'+count(now,'configured')+' 项已完成专配，'+count(now,'custom')+' 项待专配。'
  const text=['# 七族光源复核记录','[总表](README.md) · [筛选用 CSV](review.csv) · [全部专配项](manual.md)',
    intro,summary,
    '有至少一条候选的对象从 '+stat(before,coverage)+' 变为 '+stat(rows,rs=>rs.filter(r=>r.bindings.length).length)+'。此口径包含逐款专配。已有照明、关闭建议和单独找到发光贴图均不计入新增自动候选。',
    table(['范围','原总数','现总数','原严格','现严格','原待审','转自动','沿用','不加','已专配','待专配','仍待审','缺件'],
      [...groups.map(g=>line(...g)),line('全部',before,rows)]),
    '## 逐款记录',
    '以下只列第一轮待复核的 ID。说明记录此次资产和事件核查的判断。程序根据当前输入独立生成结论，换模后不沿用旧说明。']
  const audit=[['种族','类型','中文名','ID','原待审原因','原候选数','本轮结论','逐款依据','当前模板和触发条件','位置','当前扫描证据','模型 SHA256']]
  for(const [name,old] of groups){
    const items=[]
    for(const r of old.filter(r=>r.status==='review')){
      const item=current.get(r.id),explanation=same(r)?notes.get(r.id).note:'原模型或阵营已变，需重核'
      const status=item?labels[item.status]:'不在当前名册'
      const trigger=item?explain(item):'—'
      const position=item?.bindings.map(b=>detail(item,b)).join(' / ')??''
      const evidence=item?[...item.special,...item.checks,...item.reuse,...item.evidence].join('。'):''
      items.push([item?.name??'—',r.id,status,trigger,explanation])
      audit.push([name,item?.category,item?.name,r.id,r.reason,r.bindings,status,explanation,trigger,position,evidence,item?.mesh])
    }
    text.push('### '+name+' · '+items.length,table(['对象','ID','结论','模板与触发','逐款依据'],items))
  }
  return {intro,summary,base,files:{'review.md':text.join('\n\n')+'\n','review.csv':csv(audit)}}
}
