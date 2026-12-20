// Classic script transport lets artists double-click the root file off-line.
// Every module registers on its own tag, including binary assets on demand.
;(async function start(){
  const base=new URL('../../out/showcase/',document.currentScript.src)
  async function script(file,revision){
    const tag=document.createElement('script')
    tag.src=new URL(file+'?v='+revision,base)
    try{
      await new Promise((resolve,reject)=>{
        tag.onload=resolve
        tag.onerror=()=>reject(Error('缺少展示文件 '+file+'，请运行 npm run build:showcase'))
        document.head.append(tag)
      })
      return tag
    }finally{tag.remove()}
  }
  const modules=new Map()
  function require(file){
    const mod=modules.get(file)
    if(!mod)throw Error('缺少模块 '+file)
    if(!Object.hasOwn(mod,'exports')){
      mod.exports={}
      mod.factory(mod,mod.exports,require)
    }
    return mod.exports
  }
  const {manifest}=await script('manifest.js',Date.now())
  await Promise.all(Object.entries(manifest.code).map(async ([id,revision])=>{
    const {factory}=await script(id,revision)
    if(typeof factory!=='function')throw Error('无法载入 '+id)
    modules.set(id,{factory})
  }))
  async function bytes(id,level){
    const file='assets/'+id+'-'+level+'.js'
    const local=manifest.local?.[file]
    if(!local&&!manifest.assets[file]){
      if(id==='PLACEHOLDER_SC2')throw Error('缺少本地机枪兵参考，请按 tools/showcase/README.md 准备模型并重新构建展示。')
      throw Error('未登记模型 '+id)
    }
    const {payload}=await script(local?.file??file,local?.revision??manifest.assets[file])
    if(Uint8Array.fromBase64)return Uint8Array.fromBase64(payload)
    const data=atob(payload),array=new Uint8Array(data.length)
    for(let i=0;i<data.length;i++)array[i]=data.charCodeAt(i)
    return array
  }
  async function newerAsset(id,level){
    const file='assets/'+id+'-'+level+'.js'
    const {manifest:current}=await script('manifest.js',Date.now())
    const latest=current.assets[file]
    return latest&&latest!==manifest.assets[file]?latest:null
  }
  await require('tools/showcase/main.js').showcase(bytes,newerAsset)
})().catch(error=>{
  const status=document.getElementById('status')
  status.hidden=false
  status.textContent=error.message
  console.error(error)
})
