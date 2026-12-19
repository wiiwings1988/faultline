import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {readdir,readFile} from 'node:fs/promises'
import {join,relative,resolve,sep} from 'node:path'
import {publish} from './scripts/publish-build.mjs'

const common={bundle:true,write:false,minify:true,charset:'utf8',target:'es2022',metafile:true}
const loader={'.glb':'binary','.bin':'binary','.webp':'dataurl','.png':'dataurl','.jpg':'dataurl',
  '.wav':'dataurl','.mp3':'dataurl','.ogg':'dataurl'}
const read=path=>readFile(path,'utf8')

const isLazyOutput=file=>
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
  const sc2Packs=await listDirFiles('src/presentation/sc2/packs',(full,name)=>/\.(ts|mjs|js)$/.test(name)&&!full.includes('/ui/'))
  const scenePacks=await listDirFiles('src/presentation/ui/pages/main-menu/scene/packs',(_full,name)=>/\.(ts|mjs|js)$/.test(name))
  return [...sc2Packs,...scenePacks]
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

async function compile(){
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
  if(!files.some(f=>f.endsWith('Firebat-07-Low.glb')))throw Error('Missing shipping asset: Firebat-07')
  console.log('Marine '+runtime.variant+' · '+motion.motionSource+' · '+runtime.clips.join(' / '))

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
      return {path:modulePath(edge.path),external:true}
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
          return {path:modulePath(candidate),external:true}
        }
      }
    })
  }}

  const outdir=resolve('runtime')
  const [compiled,compiledPages]=await Promise.all([
    build({...common,loader,outdir,format:'cjs',plugins:[separate],
      entryPoints:files.filter(f=>!f.startsWith('assets/')).map(input=>({in:input,out:modulePath(input).slice(0,-3)}))}),
    uiPages.length ? build({...common,loader,outdir,format:'cjs',plugins:[externalShared],
      entryPoints:uiPages.map(input=>({in:input,out:modulePath(input).slice(0,-3)}))}) : Promise.resolve({outputFiles:[]}),
  ])
  const output=new Map()
  const collectOutputs=files=>{
    for(const file of files){
      const path=relative(outdir,file.path).split(sep).join('/')
      output.set(path,'document.currentScript.factory=function(module,exports,require,WORKER_CODE,LOAD_CHUNK){\n'+file.text+'\n}\n')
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
  const allKeys=[...output.keys()].sort()
  const modules=allKeys.filter(f=>!isLazyOutput(f)).map(file=>[file,hashOf(file)])
  const lazy=Object.fromEntries(allKeys.filter(f=>isLazyOutput(f)).map(file=>[file,hashOf(file)]))
  output.set('start.js',(await read('scripts/offline-loader.js'))
    .replace('/* MODULES */[]',()=>JSON.stringify(modules))
    .replace('/* LAZY */{}',()=>JSON.stringify(lazy)))
  output.set('vendor/THREE-LICENSE.txt',await read('assets/THREE-LICENSE.txt'))
  return {html:await read('src/index.html'),output}
}

await publish(process.env.FAULTLINE_OUT_DIR||'out',compile)
