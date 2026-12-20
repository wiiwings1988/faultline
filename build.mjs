import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {readdir,readFile} from 'node:fs/promises'
import {join,relative,resolve,sep} from 'node:path'
import {publish} from './scripts/publish-build.mjs'
import {checkVoiceDelivery, printVoiceReport} from './scripts/check-voices.mjs'
import {voiceReport} from './scripts/voice-report.mjs'
import {checkVoiceOutput} from './scripts/voice-pack.mjs'

const common={bundle:true,write:false,minify:true,charset:'utf8',target:'es2022',metafile:true}
const loader={'.glb':'binary','.bin':'binary','.webp':'dataurl','.png':'dataurl','.jpg':'dataurl',
  '.wav':'dataurl','.mp3':'dataurl','.ogg':'dataurl'}
const read=path=>readFile(path,'utf8')

const isAlwaysLazy=file=>
  file.startsWith('presentation/effects/packs/') ||
  file.startsWith('presentation/sc2/packs/') ||
  file.startsWith('presentation/ui/pages/') ||
  (file.startsWith('presentation/ui/') && file.endsWith('.css'))

function modulePath(file){
  const local=file.replace(/^(?:\.\.\/)*node_modules\//,'vendor/')
  if(!/^(src|vendor)\//.test(local))throw Error('Module outside project: '+file)
  return local.replace(/^src\//,'').replace(/\.(ts|mjs|js)$/,'.js')
}

async function listDirFiles(dir, match){
  const entries=await readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e})
  const found=[]
  for(const entry of entries){
    const full=join(dir,entry.name).split(sep).join('/')
    if(entry.isDirectory())found.push(...await listDirFiles(full,match))
    else if(match(full,entry.name))found.push(full)
  }
  return found.sort()
}

async function discoverPacks(){
  const vfxPacks=await listDirFiles('src/presentation/effects/packs',(_full,name)=>/\.(ts|mjs|js)$/.test(name))
  const sc2Packs=await listDirFiles('src/presentation/sc2/packs',(full,name)=>/\.(ts|mjs|js)$/.test(name)&&!full.includes('/ui/'))
  const scenePacks=await listDirFiles('src/presentation/ui/pages/main-menu/scene/packs',(_full,name)=>/\.(ts|mjs|js)$/.test(name))
  return [...vfxPacks,...sc2Packs,...scenePacks]
}

async function discoverUiPages(){
  const entries=await readdir('src/presentation/ui/pages',{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e})
  const pages=[]
  for(const entry of entries){
    if(!entry.isDirectory())continue
    for(const ext of ['ts','mjs','js']){
      const candidate=`src/presentation/ui/pages/${entry.name}/index.${ext}`
      const ok=await readFile(candidate).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e})
      if(ok){pages.push(candidate);break}
    }
  }
  return pages.sort()
}

async function discoverUiStyles(){
  return listDirFiles('src/presentation/ui',(_full,name)=>name.endsWith('.css'))
}

async function readGlbSharedTexPacks(glbPath){
  const buf=await readFile(glbPath).catch(()=>null)
  if(!buf||buf.byteLength<28)return []
  if(buf.readUInt32LE(0)!==0x46546c67||buf.readUInt32LE(4)!==2)return []
  const jsonLen=buf.readUInt32LE(12)
  if(20+jsonLen>buf.byteLength||buf.readUInt32LE(16)!==0x4e4f534a)return []
  const text=buf.toString('utf8',20,20+jsonLen)
  if(!text.includes('"sc2SharedTexPacks"'))return []
  try{
    const parsed=JSON.parse(text)
    const list=parsed?.extras?.sc2SharedTexPacks
    return Array.isArray(list)?list.filter(x=>typeof x==='string'&&x.length>0):[]
  }catch{
    return []
  }
}

function collectBootModules(inputs, entry='src/main.ts'){
  const visited=new Set()
  const queue=[entry]
  while(queue.length){
    const cur=queue.shift()
    if(visited.has(cur)||cur.startsWith('assets/'))continue
    const info=inputs[cur]
    if(!info)continue
    visited.add(cur)
    for(const edge of info.imports??[]){
      if(edge.kind==='dynamic-import')continue
      if(edge.path&&!edge.path.startsWith('assets/')&&!visited.has(edge.path)){
        queue.push(edge.path)
      }
    }
  }
  const boot=new Set([...visited].map(modulePath))
  boot.add('presentation/hud/style.css')
  return boot
}

async function compile(){
  const voices=checkVoiceDelivery()
  // Let esbuild discover the actual graph, including aliases, type erasure
  // and third-party dependencies. No shared list for feature owners to edit.
  const [packs,uiPages,uiStyles]=await Promise.all([discoverPacks(),discoverUiPages(),discoverUiStyles()])
  const [worker,client]=await Promise.all([
    build({...common,entryPoints:['src/platform/worker.ts'],format:'iife'}),
    build({...common,entryPoints:['src/main.ts'],loader,format:'iife'})
  ])
  const inputs=client.metafile.inputs, files=Object.keys(inputs)
  if(files.some(f=>/src\/domain\/sim\.ts|(?:^|\/)archive\//.test(f)))throw Error('Unexpected client dependency')
  const high=files.filter(f=>/-High\.glb$/.test(f))
  if(high.length)throw Error('Unexpected high model set: '+high)
  const {runtime}=JSON.parse(await read('src/units/marine.spec.json'))
  const marineMeshes=files.filter(f=>f.startsWith('assets/units/marine/')&&f.endsWith('.glb'))
  if(marineMeshes.length!==1||marineMeshes[0]!==runtime.geometry)
    throw Error('Expected only '+runtime.geometry+' in the authored marine graph, got '+marineMeshes)
  if(!files.includes(runtime.motion))throw Error('Missing native marine tracks: '+runtime.motion)
  const motion=JSON.parse(await read(runtime.motion))
  const clips=[...motion.live.clips,...motion.fall.clips]
  if(motion.motionSource!==runtime.motionSource||clips.length!==runtime.clips.length||
     !runtime.clips.every(name=>clips.some(c=>c.name===name&&c.tracks.length)))
    throw Error('Incomplete marine animation set: '+runtime.motion)
  const medic=JSON.parse(await read('src/units/medic.spec.json'))
  const medicMeshes=files.filter(f=>f.startsWith('assets/units/medic/')&&f.endsWith('.glb'))
  if(medicMeshes.length!==1||medicMeshes[0]!==medic.model.lods.Low.path||
     medicMeshes[0]!==medic.runtime.geometry||!files.includes(medic.runtime.deathData))
    throw Error('Expected the registered medic field asset and casualty tracks')
  if(!files.some(f=>f.endsWith('Firebat-07-Low.glb')))throw Error('Missing shipping asset: Firebat-07')
  console.log('Marine '+runtime.variant+' · '+motion.motionSource+' · '+runtime.clips.join(' / '))

  const bootSet=collectBootModules(inputs,'src/main.ts')

  // Retain one output per reachable module. Each import uses its stable path,
  // so a change to a leaf does not invalidate its parent modules.
  const separate={name:'local-modules',setup(api){
    api.onResolve({filter:/.*/},args=>{
      if(args.kind==='entry-point')return
      const key=relative('.',args.importer).split(sep).join('/')
      const edge=inputs[key]?.imports.find(i=>i.original===args.path)
      if(!edge||!inputs[edge.path])throw Error('Unresolved dependency '+key+' -> '+args.path)
      // Keep binary and data-URL imports with their direct owner. Treating
      // Uint8Array as a JS namespace would enumerate every byte on startup.
      if(edge.path.startsWith('assets/'))return
      const target=modulePath(edge.path)
      if(args.kind==='dynamic-import')return {path:'__dyn__:'+target,external:true}
      return {path:target,external:true}
    })
  }}

  // Lazy UI pages bundle their private view/controller modules while reusing
  // shared modules already loaded in the main client graph (zero duplication).
  const coreModuleSet=new Set(files.filter(f=>!f.startsWith('assets/')))
  const externalShared={name:'external-shared-modules',setup(api){
    api.onResolve({filter:/^\./},args=>{
      if(args.kind==='entry-point')return
      const resolved=relative('.',resolve(args.resolveDir,args.path)).split(sep).join('/')
      for(const candidate of [resolved,resolved+'.ts',resolved+'.mjs',resolved+'.js']){
        if(coreModuleSet.has(candidate)){
          const target=modulePath(candidate)
          if(args.kind==='dynamic-import')return {path:'__dyn__:'+target,external:true}
          return {path:target,external:true}
        }
      }
    })
  }}

  const outdir=resolve('runtime')
  const [compiled,compiledPages]=await Promise.all([
    build({...common,loader,outdir,format:'cjs',plugins:[separate],
      entryPoints:files.filter(f=>!f.startsWith('assets/')).map(input=>({in:input,out:modulePath(input).slice(0,-3)}))}),
    uiPages.length ? build({...common,loader,outdir,format:'cjs',plugins:[externalShared],
      entryPoints:uiPages.map(input=>({in:input,out:modulePath(input).slice(0,-3)}))}) : Promise.resolve({outputFiles:[],metafile:{outputs:{}}}),
  ])

  const depGraph=new Map()
  const addDep=(from,to)=>{
    if(!from||!to||from===to)return
    let s=depGraph.get(from)
    if(!s){s=new Set();depGraph.set(from,s)}
    s.add(to)
  }
  const collectMetaDeps=meta=>{
    for(const [outKey,info] of Object.entries(meta?.outputs??{})){
      const rel=relative('runtime',resolve(outKey)).split(sep).join('/')
      for(const imp of info.imports??[]){
        if(imp.external&&imp.path&&!imp.path.startsWith('__dyn__:')){
          addDep(rel,imp.path)
        }
      }
    }
  }
  collectMetaDeps(compiled.metafile)
  collectMetaDeps(compiledPages.metafile)
  addDep('platform/match.js','platform/worker.js')

  const output=new Map()
  const collectOutputs=outFiles=>{
    for(const file of outFiles){
      const path=relative(outdir,file.path).split(sep).join('/')
      const rewritten=file.text.replace(/import\("__dyn__:([^"]+)"\)/g,'LOAD_CHUNK("$1")')
      output.set(path,'document.currentScript.factory=function(module,exports,require,WORKER_CODE,LOAD_CHUNK){\n'+rewritten+'\n}\n')
    }
  }
  collectOutputs(compiled.outputFiles)
  collectOutputs(compiledPages.outputFiles)

  // Compile lazy binary asset packs in bounded batches so esbuild's 32-bit IPC packet never overflows 2 GiB.
  for(let i=0;i<packs.length;i+=48){
    const batch=packs.slice(i,i+48)
    const res=await build({...common,loader,outdir,format:'cjs',
      entryPoints:batch.map(input=>({in:input,out:modulePath(input).slice(0,-3)}))})
    collectOutputs(res.outputFiles)
    for(const [inKey,inInfo] of Object.entries(res.metafile?.inputs??{})){
      if(!inKey.startsWith('src/presentation/sc2/packs/'))continue
      const packId=modulePath(inKey)
      for(const imp of inInfo.imports??[]){
        if(imp.path?.startsWith('assets/placeholder-sc2/terran/models/')&&imp.path.endsWith('.glb')){
          for(const sharedPack of await readGlbSharedTexPacks(imp.path)){
            addDep(packId,sharedPack)
          }
        }
      }
    }
  }

  // Keep the simulation in a dedicated Blob worker, including under file://.
  output.set('platform/worker.js','document.currentScript.factory=module=>{module.exports='+JSON.stringify(worker.outputFiles[0].text)+'}\n')
  output.set('presentation/hud/style.css',await read('src/presentation/hud/style.css'))
  for(const cssFile of uiStyles){
    output.set(relative('src',cssFile).split(sep).join('/'),await read(cssFile))
  }

  // Stable module IDs for require(), content-specific URLs for the browser.
  // A cached model must not silently load an incompatible effect module.
  const hashOf=file=>createHash('sha256').update(output.get(file)).digest('hex').slice(0,16)
  const sizeOf=file=>Buffer.byteLength(output.get(file),'utf8')
  const allKeys=[...output.keys()].sort()
  const isBoot=file=>bootSet.has(file)&&!isAlwaysLazy(file)
  const modules=allKeys.filter(isBoot).map(file=>[file,hashOf(file),sizeOf(file)])
  const lazy=Object.fromEntries(allKeys.filter(f=>!isBoot(f)).map(file=>{
    const deps=[...(depGraph.get(file)??[])].filter(d=>output.has(d)&&!isBoot(d)).sort()
    return [file,[hashOf(file),sizeOf(file),deps]]
  }))

  checkVoiceOutput(voices,output,lazy)
  printVoiceReport(voices)
  output.set('start.js',(await read('scripts/offline-loader.js'))
    .replace('/* MODULES */[]',()=>JSON.stringify(modules))
    .replace('/* LAZY */{}',()=>JSON.stringify(lazy)))
  output.set('vendor/THREE-LICENSE.txt',await read('assets/THREE-LICENSE.txt'))
  return {html:await read('src/index.html'),output,voiceReport:voiceReport(voices)}
}

await publish(process.env.FAULTLINE_OUT_DIR||'out',compile)
