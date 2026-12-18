import {inspectGlb,maxGlbBytes} from './glb.mjs'

const hosts={
  hy3d:'tokenhub.tencentmaas.com',
  meshy:'api.meshy.ai',
  tripo:'openapi.tripo3d.ai'
}
function checkUrl(value){
  let u
  try{u=new URL(value)}catch{throw Error('服务返回的地址无效')}
  if(u.protocol!=='https:'||u.port||u.username||u.password)throw Error('仅支持受信任的 HTTPS 地址')
  return u
}

export function downloadTarget(id,value){
  const url=checkUrl(value)
  const allowed=id==='hy3d'?/^(?:[a-z0-9-]+\.)?cos\.[a-z0-9-]+\.(?:tencentcos\.cn|myqcloud\.com)$/.test(url.hostname)
    :id==='meshy'?url.hostname==='assets.meshy.ai'
    :id==='tripo'&&url.hostname==='cdn.tripo3d.ai'
  if(!allowed)throw Error('未识别的模型下载域名，已停止。请在厂商控制台核对任务')
  return url
}

// A single POST at most per step. Never retransmit a billable creation on
// timeout. Neither HTTP bodies nor signed query strings enter error messages.
async function read(url,options,maxBytes,timeout){
  let res
  try{
    res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(timeout)})
  }catch{throw Error('网络中断、超时或意外跳转')}
  if(!res.ok){
    await res.body?.cancel().catch(()=>{})
    throw Error('HTTP '+res.status)
  }
  const parts=[]
  let size=0
  if(!res.body)throw Error('服务返回空内容')
  try{
    for await(const chunk of res.body){
      size+=chunk.length
      if(size>maxBytes)throw Error('limit')
      parts.push(chunk)
    }
  }catch{throw Error(size>maxBytes?'响应超出本地大小限制':'接收响应时中断')}
  return Buffer.concat(parts,size)
}

export const client=id=>async(value,options)=>{
  const url=checkUrl(value)
  if(url.hostname!==hosts[id])throw Error('拒绝将授权头发送到其他域名')
  const data=await read(url,options,2*1024*1024,120000)
  try{return JSON.parse(data)}catch{throw Error('服务未返回有效 JSON')}
}

export async function fetchModel(id,value){
  const url=downloadTarget(id,value)
  const bytes=await read(url,{method:'GET'},maxGlbBytes,180000)
  return {bytes,model:inspectGlb(bytes)}
}
