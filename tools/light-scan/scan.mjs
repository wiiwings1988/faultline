import {existsSync,mkdirSync,writeFileSync,renameSync} from 'node:fs'
import {join,relative,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {catalog,races} from './catalog.mjs'
import {inspect,readMdx,rules} from './geometry.mjs'
import {classify,labels,missileSpecs,templates,weaponStyles} from './templates.mjs'
import {configuredPlan} from './resolve.mjs'
import {applyVariant} from './variants.mjs'
import {audit} from './audit.mjs'
import {report} from './report.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const {values:args}=parseArgs({options:{'wc-root':{type:'string'},out:{type:'string'},help:{type:'boolean'}}})
if(args.help){
  console.log('npm run scan:lights -- [--wc-root <七族工作树>] [--out <报告目录>]')
  process.exit(0)
}
const wc=resolve(args['wc-root']??(existsSync(join(root,'src/units/wc3-catalog.ts'))?root:join(root,'../StarCraft-wc-sc')))
const out=resolve(args.out??join(root,'output/light-scan'))
if(!existsSync(join(wc,'src/units/wc3-catalog.ts'))||!existsSync(join(wc,'.work/wc3/models.json'))){
  throw Error('找不到七族名册或 .work/wc3/models.json。请用 --wc-root 指定已准备本地模型缓存的七族工程。')
}
const lib=await catalog(root,wc)
lib.missiles=missileSpecs(root)
lib.styles=missileSpecs(root,'STYLE_MISSILE_SPECS')
lib.weaponStyles=weaponStyles(root)
lib.byId=new Map()
lib.modelById=new Map()
const meshes=new Map(),metadata=new Map(),models={},sources={},rows=[],errors=[]
for(const row of lib.rows){
  const {e,file,scope,source,mdx,code}=row
  const assetPath=file&&relative(code?wc:root,file)
  let mesh,raw,air
  try{
    if(!row.procedural){
      if(!file||!existsSync(file))throw Error('缺失模型或映射')
      if(!meshes.has(file))meshes.set(file,await inspect(file))
      mesh=meshes.get(file)
      models[mesh.sha256]=mesh
      lib.modelById.set(e.id,mesh)
      if(row.flight){
        air=await inspect(row.flight,'deflate')
        models[air.sha256]=air
      }
    }
    if(mdx){
      if(!metadata.has(mdx))metadata.set(mdx,readMdx(mdx))
      raw=metadata.get(mdx)
      sources[raw.sha256]=raw
    }
  }catch(e1){
    errors.push({id:e.id,path:assetPath,reason:e1.message})
  }
  let plan=scope==='variant'?{status:'missing',checks:[],special:[],reuse:[],evidence:[],bindings:[]}:classify(row,mesh,raw,lib)
  if(errors.at(-1)?.id!==e.id){
    try{
      plan=scope==='variant'?applyVariant(row,mesh,air,lib):configuredPlan(row,mesh,raw,plan,lib)
    }
    catch(err){errors.push({id:e.id,path:assetPath,reason:'专配解析失败 '+err.message})}
  }
  if(lib.drift.includes(e.id))errors.push({id:e.id,path:assetPath,reason:'两棵工作树的同名条目存在差异'})
  if(errors.at(-1)?.id===e.id){
    plan.status='missing'
    plan.checks.push(errors.at(-1).reason)
    plan.bindings=[]
  }
  rows.push({id:e.id,name:e.name,scope,race:e.race,category:row.procedural?'粒子特例':scope==='resource'?'资源':
    e.building?'建筑':e.hero?'英雄形态':'单位',parent:row.parent,source,modelKey:e.modelKey,
    assetPath,mesh:mesh?.sha256,flight:air?.sha256,flightFile:air&&relative(root,row.flight),raw:raw?.sha256,abilityIds:row.abilityIds,spells:row.spells,activeSpells:row.activeSpells,...plan})
  lib.byId.set(e.id,rows.at(-1))
}
const info={format:4,mode:'offline-candidates-only',integration:{absentPulse:lib.absentPulse},rules,templates,labels,rows,models,sources,errors,drift:lib.drift}
info.audit=audit(info)
const files=report(info)
mkdirSync(out,{recursive:true})
for(const [name,data] of Object.entries({...files,'scan.json':JSON.stringify(info,null,2)+'\n'})){
  const dest=join(out,name),temp=dest+'.'+process.pid+'.tmp'
  writeFileSync(temp,data,'utf8')
  renameSync(temp,dest)
}
const main=rows.filter(r=>Object.hasOwn(races,r.scope))
console.log('七族',main.length,'全部条目',rows.length,'独立 GLB',Object.keys(models).length,
  '有候选',main.filter(r=>r.bindings.length).length)
console.table(Object.entries(races).map(([k,v])=>{
  const list=main.filter(r=>r.scope===k)
  return {阵营:v,总计:list.length,...Object.fromEntries(Object.entries(labels).map(([s,l])=>[l,list.filter(r=>r.status===s).length]))}
}))
console.log('补扫已处理',info.audit.checked.filter(v=>v.resolved).length,'/',info.audit.checked.length,'换装与过渡',info.audit.variants,'双向分支',info.audit.directions,'额外待办',info.audit.extra.length)
console.log(join(out,'README.md'))
if(errors.length||lib.drift.length){
  console.error('有缺件或名册分歧，详见 scan.json',errors,lib.drift)
  process.exitCode=1
}
