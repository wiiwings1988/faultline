import {mkdir,readFile,writeFile,rename} from 'node:fs/promises'
import {join,relative} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {tripo} from './providers/tripo.mjs'
import {meshy} from './providers/meshy.mjs'
import {hy3d} from './providers/hy3d.mjs'
import {client,fetchModel} from './transfer.mjs'
import {inputFile,sha256,output,root} from './input.mjs'

export const providers=new Map([hy3d,meshy,tripo].map(p=>[p.id,p]))
const estimates={hy3d:'45 积分，约 5.40 元',meshy:'30 API credits',tripo:'0.30 美元'}
const json=value=>JSON.stringify(value,null,2)+'\n'
const save=(file,value)=>writeFile(file,json(value),{flag:'wx',mode:0o600})
const read=async path=>JSON.parse(await readFile(path,'utf8'))
const now=()=>new Date().toISOString()
const taskId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(id)
const providerFor=id=>{
  const p=providers.get(id)
  if(!p)throw Error('请选择 hy3d、meshy 或 tripo 中的一家')
  return p
}
function folder(ticket){
  if(!/^[a-f0-9]{16}$/.test(ticket??''))throw Error('请指定本地方案编号')
  return join(output,ticket)
}
function spec(p){
  return {provider:p.id,modelOptions:p.describe(),estimate:estimates[p.id],pricing:p.pricing,api:p.docs}
}
function context(p){
  const env={}
  for(const name of p.env){
    if(!process.env[name]?.trim())throw Error(name+' 未配置。请通过本机环境安全注入')
    env[name]=process.env[name].trim()
  }
  return {env,request:client(p.id)}
}

// Preparing is fully offline. Each repeat must name a new round explicitly.
// Store exactly what will leave the machine, separate from all source assets.
export async function prepare(image,round='1'){
  if(!/^[A-Za-z0-9_-]{1,32}$/.test(round))throw Error('轮次名称无效')
  const {bytes,...source}=await inputFile(image)
  const plan={round,source,options:[...providers.values()].map(spec)}
  const ticket=sha256(json(plan)).slice(0,16)
  const dir=folder(ticket)
  await mkdir(dir,{recursive:true,mode:0o700})
  for(const [name,data] of [['input.png',bytes],['plan.json',Buffer.from(json(plan))]]){
    const file=join(dir,name)
    try{await writeFile(file,data,{flag:'wx',mode:0o600})}
    catch(error){
      if(error.code!=='EEXIST'||!(await readFile(file)).equals(data))throw error
    }
  }
  return {ticket,folder:relative(root,dir),source,options:plan.options.map(o=>({
    provider:o.provider,model:o.modelOptions.model,estimate:o.estimate,
    configured:providerFor(o.provider).env.every(k=>Boolean(process.env[k]?.trim()))
  })),network:false}
}

export async function plannedInput(ticket,id){
  const dir=folder(ticket),p=providerFor(id)
  const plan=await read(join(dir,'plan.json'))
  if(sha256(json(plan)).slice(0,16)!==ticket||json(plan.options.find(o=>o.provider===id))!==json(spec(p)))
    throw Error('方案或厂商配置有变，请重新准备并核对费用')
  const bytes=await readFile(join(dir,'input.png'))
  if(sha256(bytes)!==plan.source.sha256)throw Error('送样图与方案不符')
  return {dir,p,file:{bytes,name:'input.png',mime:'image/png'}}
}

export async function submit(ticket,id,confirmed){
  if(!confirmed)throw Error('该操作会上传单张图并可能扣费，需要明确授权并指定 --allow-upload-and-charge')
  const {dir,p,file}=await plannedInput(ticket,id)
  const ctx=context(p)
  const job=join(dir,id)
  try{await mkdir(job,{mode:0o700})}catch(error){
    if(error.code==='EEXIST')throw Error('该厂商本轮已有提交记录，请查询原任务，切勿重复提交')
    throw error
  }
  await save(join(job,'attempt.json'),{ticket,id,started:now(),image:sha256(file.bytes)})
  let remote
  try{
    remote=await p.submit({...ctx,file})
    if(!taskId(remote))throw Error('任务号无效')
  }catch(error){
    // Do not persist a raw provider response even when the operation failed.
    throw Error('未确认创建结果。'+error.message+'。请先核对厂商后台，可用 recover 关联已有任务')
  }
  try{await save(join(job,'task.json'),{id,remote,created:now()})}
  catch{throw Error('远端已创建但本地保存失败，请用 recover 恢复任务 '+remote)}
  return {ticket,id,remote,state:'submitted'}
}

export async function recover(ticket,id,remote){
  if(!taskId(remote))throw Error('远端任务号无效')
  providerFor(id)
  const job=join(folder(ticket),id)
  const attempt=await read(join(job,'attempt.json'))
  if(attempt.ticket!==ticket||attempt.id!==id)throw Error('找不到对应的提交记录')
  await save(join(job,'task.json'),{id,remote,recovered:now()})
  return {ticket,id,remote,state:'linked'}
}

export async function collect(ticket,id,once=false){
  const p=providerFor(id),job=join(folder(ticket),id)
  const task=await read(join(job,'task.json'))
  if(task.id!==id||!taskId(task.remote))throw Error('本地任务记录无效')
  const receipt=join(job,'result.json')
  try{return await read(receipt)}catch(e){if(e.code!=='ENOENT')throw e}
  const ctx=context(p)
  const deadline=Date.now()+20*60*1000
  for(;;){
    const result=await p.status({...ctx,id:task.remote})
    const state={ticket,id,state:result.state}
    if(Number.isFinite(result.credits))state.credits=result.credits
    if(result.state==='failed')return {...state,detail:result.detail}
    if(once)return state
    if(result.state==='ready'){
      const {bytes,model}=await fetchModel(id,result.url)
      const file=join(job,id+'-'+ticket+'.glb')
      const temp=file+'.'+process.pid+'.part'
      await writeFile(temp,bytes,{flag:'wx',mode:0o600})
      await rename(temp,file)
      const record={...state,completed:now(),path:relative(root,file),sha256:sha256(bytes),...model}
      await save(receipt,record)
      return record
    }
    if(Date.now()>deadline)throw Error('等待超时，可用同一编号继续 collect，不需重新提交')
    await wait(10000)
  }
}
