import {mkdir,readdir,readFile,rename,rm,rmdir,writeFile} from 'node:fs/promises'
import {dirname,join,relative,sep} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {buildHash} from './build-hash.mjs'

async function replaceChanged(path,content) {
  if (Buffer.isBuffer(content)) {
    const previous=await readFile(path).catch(e=>{if(e.code!=='ENOENT')throw e})
    if(previous&&previous.equals(content))return 0
  } else {
    const previous=await readFile(path,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e})
    if(previous===content)return 0
  }
  await mkdir(dirname(path),{recursive:true})
  const temp=path+'.'+process.pid+'.tmp'
  try{
    await writeFile(temp,content)
    await rename(temp,path)
  }finally{
    await rm(temp,{force:true})
  }
  return 1
}

// Serialize builds of the same output directory only. In particular a slower
// build cannot publish an older snapshot on top of a newer one.
export async function publish(directory,compile){
  await mkdir(directory,{recursive:true})
  const lock=join(directory,'.training-build.lock')
  for(let attempt=0;;attempt++){
    try{await mkdir(lock);break}
    catch(e){
      if(e.code!=='EEXIST')throw e
      if(attempt>=300)throw Error('Build lock timed out: '+lock)
      await wait(100)
    }
  }
  try{
    const {html,output,voiceReport}=await compile()
    let changed=0,removed=0
    const runtime=join(directory,'runtime')
    for(const [file,content] of output){
      changed+=await replaceChanged(join(runtime,file),content)
    }
    // Retire only generated scripts/binaries no longer referenced by the new loader.
    for(const item of await readdir(runtime,{recursive:true,withFileTypes:true})){
      if(!item.isFile())continue
      const isJs=item.name.endsWith('.js'), isBin=item.name.endsWith('.glb.bin')||item.name.endsWith('.tex.bin')
      if(!isJs&&!isBin)continue
      const path=join(item.parentPath,item.name)
      if(output.has(relative(runtime,path).split(sep).join('/')))continue
      if(isJs&&!(await readFile(path,'utf8')).startsWith('document.currentScript.factory='))continue
      await rm(path)
      removed++
    }
    const entry=join(directory,'Faultline-Training-01.html')
    const shell=await replaceChanged(entry,html)
    const hash=await buildHash(directory)
    // Keep the report outside the game and publish it under the same lock.
    if(voiceReport)await replaceChanged(join(directory,'Voice-Coverage.md'),voiceReport+'\n构建摘要 `'+hash+'`\n')
    console.log(entry,shell?'updated':'unchanged',changed+'/'+output.size,'runtime files updated,',removed,'removed',hash)
  }finally{
    await rmdir(lock)
  }
}
