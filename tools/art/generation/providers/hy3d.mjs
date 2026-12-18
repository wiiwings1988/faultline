// Tencent TokenHub single-image 3D endpoint. TokenHub keys and CAM
// SecretId/SecretKey pairs are different authentication mechanisms.
const api='https://tokenhub.tencentmaas.com/v1/api/3d/'
const model='hy-3d-3.6'
const settings={
  model,generate_type:'Normal',face_count:60000,face_strict_mode:false,
  enable_pbr:true,tex_res:'2k',bake_lighting:false,result_format:'GLB'
}
function call({env,request},path,body){
  const key=env.TOKENHUB_API_KEY?.trim()
  if(!key)throw Error('TOKENHUB_API_KEY 未配置')
  return request(api+path,{method:'POST',headers:{
    Authorization:'Bearer '+key,'Content-Type':'application/json'
  },body:JSON.stringify(body)})
}

export const hy3d={
  id:'hy3d',label:'腾讯混元 3D',env:['TOKENHUB_API_KEY'],
  docs:'https://cloud.tencent.com/document/product/1823/141364',
  pricing:'https://cloud.tencent.com/document/product/1823/130055',
  describe:()=>({...settings,estimatedCredits:45}),
  async submit(ctx){
    const {file}=ctx
    if(!['image/jpeg','image/png','image/webp'].includes(file.mime)||!file.bytes.length||
      file.bytes.length>6*1024*1024)throw Error('HY3D_INVALID_IMAGE')
    const data=await call(ctx,'submit',{...settings,image_base64:file.bytes.toString('base64')})
    if(!data?.id||typeof data.id!=='string')throw Error('HY3D_INVALID_TASK_ID')
    return data.id
  },
  async status(ctx){
    const result=await call(ctx,'query',{model,id:ctx.id})
    if(result?.id!==ctx.id)throw Error('HY3D_TASK_MISMATCH')
    if(['queued','in_progress'].includes(result.status))return {state:'pending'}
    if(result.status==='failed')return {state:'failed',detail:'HY3D_TASK_FAILED'}
    if(result.status!=='completed')throw Error('HY3D_UNKNOWN_STATUS')
    const entry=result.data?.find(item=>item.type?.toLowerCase()==='glb')
    if(!entry?.url)throw Error('HY3D_MISSING_GLB')
    return {state:'ready',url:entry.url,credits:result.result_credit_consumed}
  }
}
