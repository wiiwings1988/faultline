import {readFileSync} from 'node:fs'
import {sitePlans,configureSite} from './site-plans.mjs'
import {combatPlans} from './combat-plans.mjs'

const lines=readFileSync(new URL('baseline-v2.tsv',import.meta.url),'utf8').trim().split(/\r?\n/)
const header=lines.shift().split('\t')
export const baseline=lines.map(line=>Object.fromEntries(line.split('\t').map((v,i)=>[header[i],v])))
const followupLines=readFileSync(new URL('baseline-v3.tsv',import.meta.url),'utf8').trim().split(/\r?\n/)
const followupKeys=followupLines.shift().split('\t')
export const followups=followupLines.map(line=>Object.fromEntries(line.split('\t').map((v,i)=>[followupKeys[i],v])))
const watchIds=new Set(followups.filter(r=>r.scope!=='variant').map(r=>r.id))
const previous=new Map(baseline.map(base=>[base.id,base]))
if(previous.size!==baseline.length)throw Error('重复的第二轮名册 ID')
export const recipes=new Map(Object.entries(combatPlans))
for(const code of Object.keys(sitePlans)){
  const id='wc3_'+code
  if(recipes.has(id))throw Error('重复的专配 ID '+id)
  recipes.set(id,configureSite)
}

// Match explicit recipes against the version actually reviewed. A name match
// alone cannot authorize a joint index from another skin or a revised export.
export function configuredPlan(entry,model,raw,plan,lib){
  const id=entry.e.id,fn=recipes.get(id)
  if(!fn)return plan
  if(plan.status==='missing')return plan
  const expected=previous.get(id)
  if(!(expected?.status==='custom'||(expected?.status==='off'&&watchIds.has(id)))||expected.scope!==entry.scope||
     expected.mesh!==(model?.sha256??'-')||expected.raw!==(raw?.sha256??'-')){
    return {...plan,status:'review',checks:[...plan.checks,'模型、原始发射器或归属已变，禁止套用旧专配']}
  }
  if(plan.checks.length||model?.lights.length||raw?.emitters.some(f=>f.tag==='LITE')){
    return {...plan,status:'review',checks:[...plan.checks,'专配与待确认信号冲突，先核对原有灯光']}
  }
  // Do not discard any auto-matched stages (e.g. Thor's travelling
  // missile or the Lich's frost shot and armor) when adding the missing one.
  const draft=structuredClone(plan)
  const additions=fn===configureSite?fn(entry,model,raw,draft):fn(entry,model,draft,lib,raw)
  if((!additions.bindings.length&&!additions.reuse)||draft.bindings.length!==Number(expected.bindings))
    throw Error('自动识别的前置阶段发生变化，需复核')
  draft.resolvedIssues=draft.special
  draft.special=[]
  draft.status=additions.reuse?'reuse':'configured'
  if(additions.reuse){
    draft.reuse.push(additions.note)
    draft.delegation=additions.reuse
  }
  draft.configuration={note:additions.note,retained:draft.bindings.length,added:additions.bindings.length}
  draft.evidence.unshift(additions.note)
  draft.bindings.push(...additions.bindings.map(b=>({...b,origin:'curated'})))
  return draft
}
