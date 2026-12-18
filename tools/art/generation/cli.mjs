import {prepare,submit,collect,recover} from './jobs.mjs'
import {parseArgs} from 'node:util'

const help='prepare [--image 文件] [--round 轮次]  |  submit 方案 厂商 --allow-upload-and-charge  |  status 或 collect 方案 厂商  |  recover 方案 厂商 远端任务号'
async function run(){
  const {values,positionals}=parseArgs({allowPositionals:true,options:{
    image:{type:'string'},round:{type:'string'},'allow-upload-and-charge':{type:'boolean'}
  }})
  const [command='prepare',ticket,id,remote]=positionals
  if(command==='prepare'&&positionals.length<=1&&!values['allow-upload-and-charge'])return prepare(values.image,values.round)
  if(values.image!==undefined||values.round!==undefined)throw Error(help)
  if(command==='submit'&&positionals.length===3)return submit(ticket,id,values['allow-upload-and-charge'])
  if(values['allow-upload-and-charge'])throw Error(help)
  if(command==='recover'&&positionals.length===4)return recover(ticket,id,remote)
  if(['collect','status'].includes(command)&&positionals.length===3)return collect(ticket,id,command==='status')
  throw Error(help)
}
try{
  const result=await run()
  console.log(JSON.stringify(result,null,2))
  if(result.state==='failed')process.exitCode=1
}catch(error){
  const message=error.code?.startsWith('ERR_PARSE_ARGS')?help:error.message
  console.error(message)
  process.exitCode=1
}
