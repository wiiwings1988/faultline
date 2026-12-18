const api='https://openapi.tripo3d.ai/v3'
const options={
  model:'v3.1-20260211',
  face_limit:60000,
  geometry_quality:'standard',
  texture:true,
  texture_quality:'standard',
  pbr:true,
  quad:false,
  smart_low_poly:false,
  generate_parts:false
}
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id)

// Keep the file token and signed output URL out of diagnostics. In particular,
// a lost response to task creation does not mean it is safe to submit again.
async function call(request,env,path,stage,body){
  const key=env.TRIPO_API_KEY?.trim()
  if(!key)throw new Error('TRIPO_API_KEY 未配置')
  const headers={Authorization:'Bearer '+key}
  if(typeof body==='string')headers['Content-Type']='application/json'
  let response
  try{
    response=await request(api+path,{method:body===undefined?'GET':'POST',headers,body})
  }catch{
    throw new Error(stage==='submit'?'Tripo 提交结果未知，请先在控制台核对任务，避免重复扣费':'Tripo '+stage+' 请求失败')
  }
  if(response?.code!==0||!response.data){
    throw new Error('Tripo '+stage+' 未返回有效结果')
  }
  return response.data
}

export const tripo={
  id:'tripo',
  label:'Tripo',
  env:['TRIPO_API_KEY'],
  docs:'https://developers.tripo3d.ai/en/docs/generation-image-to-model/standard',
  pricing:'https://developers.tripo3d.ai/en/pricing',
  describe(){return {...options,format:'GLB'}},
  async submit({file,request,env}){
    // /files documents JPEG and PNG only. The generation endpoint's broader
    // URL input support does not apply to the multipart upload.
    if(!['image/png','image/jpeg'].includes(file.mime))throw new Error('Tripo 上传仅支持 PNG 或 JPEG 图片')
    if(!file.bytes.length||file.bytes.length>20*1024*1024)throw new Error('Tripo 图片为空或超过 20 MB')
    const form=new FormData()
    form.append('file',new Blob([file.bytes],{type:file.mime}),file.mime==='image/png'?'input.png':'input.jpg')
    const upload=await call(request,env,'/files','upload',form)
    const input=upload.file_token
    if(typeof input!=='string'||!input.trim())throw new Error('Tripo 上传未返回图片标识')
    const task=await call(request,env,'/generation/image-to-model','submit',JSON.stringify({...options,input}))
    if(!validId(task.task_id))throw new Error('Tripo 缺少有效任务编号，请先在控制台核对任务，避免重复扣费')
    return task.task_id
  },
  async status({id,request,env}){
    if(!validId(id))throw new Error('Tripo 任务编号无效')
    const task=await call(request,env,'/tasks/'+id,'status')
    if(task.task_id!==id||task.type!=='image_to_model')throw new Error('Tripo 任务编号或类型不符')
    if(task.files_expired===true)return {state:'failed',detail:'files_expired'}
    if(['failed','cancelled','banned','expired'].includes(task.status))return {state:'failed',detail:task.status}
    // Unknown states are non-terminal. The caller bounds the polling period.
    if(task.status!=='success')return {state:'pending'}
    const url=task.output?.model_url
    if(typeof url!=='string'||!url.startsWith('https://'))return {state:'failed',detail:'missing_model_url'}
    return {state:'ready',url}
  }
}
