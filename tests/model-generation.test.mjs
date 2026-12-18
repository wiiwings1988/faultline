import test from 'node:test'
import assert from 'node:assert/strict'
import {providers,submit} from '../tools/art/generation/jobs.mjs'
import {downloadTarget} from '../tools/art/generation/transfer.mjs'
import {inspectGlb} from '../tools/art/generation/glb.mjs'

const id='example-123'
const file={bytes:Buffer.from('mock-pixels'),mime:'image/png',name:'input.png'}
const vendorResults={
  hy3d:[{id,status:'queued'},{id,status:'completed',data:[{type:'glb',url:'https://sample.cos.ap-guangzhou.tencentcos.cn/a.glb'}]}],
  meshy:[{id},{id,status:'SUCCEEDED',type:'image-to-3d',output:{model_urls:{glb:'https://assets.meshy.ai/a.glb'}}}],
  tripo:[{code:0,data:{file_token:'example-file'}},{code:0,data:{task_id:id}},
    {code:0,data:{task_id:id,type:'image_to_model',status:'success',output:{model_url:'https://cdn.tripo3d.ai/a.glb'}}}]
}
for(const [name,p] of providers){
  test(name+' constructs one job and resolves its GLB through a fake transport',async()=>{
    const replies=[...vendorResults[name]],calls=[]
    const ctx={file,id,env:{[p.env[0]]:'example-only'},request:async(url,options)=>{
      calls.push({url,options})
      return replies.shift()
    }}
    assert.equal(await p.submit(ctx),id)
    const result=await p.status(ctx)
    assert.equal(result.state,'ready')
    assert.equal(downloadTarget(name,result.url).pathname,'/a.glb')
    assert.equal(calls.length,vendorResults[name].length)
    const job=JSON.parse(calls.at(-2).options.body)
    if(name==='hy3d')assert.equal(job.image_base64,file.bytes.toString('base64'))
    if(name==='meshy')assert.equal(job.image_url,'data:image/png;base64,'+file.bytes.toString('base64'))
    if(name==='tripo')assert.equal(job.input,'example-file')
    for(const {options} of calls)assert.equal(options.headers.Authorization,'Bearer example-only')
  })
  test(name+' refuses an unapproved submission before looking up a job or key',async()=>{
    await assert.rejects(submit('example',name,false),/明确授权/)
    for(const url of ['http://cdn.tripo3d.ai/a','https://assets.meshy.ai.example.org/a','https://localhost/a'])
      assert.throws(()=>downloadTarget(name,url))
  })
}

test('candidate files cannot point to an external mesh or texture',()=>{
  const doc={asset:{version:'2.0'},buffers:[{byteLength:36}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    accessors:[{count:3}],images:[]}
  function encode(){
    const text=Buffer.from(JSON.stringify(doc)),n=Math.ceil(text.length/4)*4
    const data=Buffer.alloc(n+64,32)
    for(const [i,value] of [0x46546c67,2,data.length,n,0x4e4f534a].entries())data.writeUInt32LE(value,i*4)
    text.copy(data,20)
    data.writeUInt32LE(36,20+n)
    data.writeUInt32LE(0x004e4942,24+n)
    return data
  }
  assert.equal(inspectGlb(encode()).triangles,1)
  doc.images.push({uri:'https://example.org/texture.png'})
  assert.throws(()=>inspectGlb(encode()))
  doc.images=[]
  doc.buffers[0].uri='external.bin'
  assert.throws(()=>inspectGlb(encode()))
  assert.throws(()=>inspectGlb(new Uint8Array(4)))
})
