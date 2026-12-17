// Loaded as classic scripts so the same build works from file:// without a server.
// Each script registers on its own element. Only the entry executes at startup.
;(() => {
  const base = document.currentScript.src
  const modules = new Map()
  const files = /* MODULES */[]
  function load([file,revision]) {
    return new Promise((resolve,reject) => {
      const style=file.endsWith('.css')
      const tag=document.createElement(style?'link':'script')
      const url=new URL(file+'?v='+revision,base).href
      if(style){tag.rel='stylesheet'; tag.href=url}
      else tag.src=url
      tag.onerror=()=>reject(Error('缺少运行文件 '+file))
      tag.onload=()=>{
        if(!style){
          if(typeof tag.factory!=='function')return reject(Error('模块加载失败 '+file))
          modules.set(file,{factory:tag.factory})
        }
        resolve()
      }
      document.head.append(tag)
    })
  }
  function require(file) {
    const mod=modules.get(file)
    if(!mod)throw Error('找不到模块 '+file)
    if(!Object.hasOwn(mod,'exports')) {
      mod.exports={}
      mod.factory(mod,mod.exports,require,workerCode)
    }
    return mod.exports
  }
  let workerCode
  Promise.all(files.map(load)).then(()=>{
    workerCode=require('platform/worker.js')
    require('main.js')
  }).catch(error=>{
    document.getElementById('loading').textContent='训练场启动失败。'+error.message
    console.error(error)
  })
})()
