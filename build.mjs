import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {relative,resolve,sep} from 'node:path'
import {publish} from './scripts/publish-build.mjs'

const common={bundle:true,write:false,minify:true,charset:'utf8',target:'es2022',metafile:true}
const loader={'.glb':'binary','.bin':'binary','.webp':'dataurl','.png':'dataurl','.jpg':'dataurl',
  '.wav':'dataurl','.mp3':'dataurl','.ogg':'dataurl'}
const read=path=>readFile(path,'utf8')
function modulePath(file){
  const local=file.replace(/^(?:\.\.\/)*node_modules\//,'vendor/')
  if(!/^(src|vendor)\//.test(local))throw Error('Module outside project: '+file)
  return local.replace(/^src\//,'').replace(/\.(ts|mjs|js)$/,'.js')
}

async function compile(){
  // Let esbuild discover the actual graph, including aliases, type erasure
  // and third-party dependencies. No shared list for feature owners to edit.
  const [worker,client]=await Promise.all([
    build({...common,entryPoints:['src/platform/worker.ts'],format:'iife'}),
    build({...common,entryPoints:['src/main.ts'],loader,format:'iife'})
  ])
  const inputs=client.metafile.inputs, files=Object.keys(inputs)
  if(files.some(f=>/Firebat-07-High|src\/domain\/sim\.ts|(?:^|\/)archive\//.test(f)))throw Error('Unexpected client dependency')
  if(!files.some(f=>f.endsWith('Firebat-07-Low.glb')))throw Error('Missing shipping asset')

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
  const outdir=resolve('runtime')
  const compiled=await build({...common,loader,outdir,format:'cjs',plugins:[separate],
    entryPoints:files.filter(f=>!f.startsWith('assets/')).map(input=>({in:input,out:modulePath(input).slice(0,-3)}))})
  const output=new Map()
  for(const file of compiled.outputFiles){
    const path=relative(outdir,file.path).split(sep).join('/')
    output.set(path,'document.currentScript.factory=function(module,exports,require,WORKER_CODE){\n'+file.text+'\n}\n')
  }
  // Keep the simulation in a dedicated Blob worker, including under file://.
  output.set('platform/worker.js','document.currentScript.factory=module=>{module.exports='+JSON.stringify(worker.outputFiles[0].text)+'}\n')
  output.set('presentation/hud/style.css',await read('src/presentation/hud/style.css'))
  // Stable module IDs for require(), content-specific URLs for the browser.
  // A cached model must not silently load an incompatible effect module.
  const modules=[...output.keys()].sort().map(file=>[
    file,createHash('sha256').update(output.get(file)).digest('hex').slice(0,16)
  ])
  output.set('start.js',(await read('scripts/offline-loader.js')).replace('/* MODULES */[]',()=>JSON.stringify(modules)))
  output.set('vendor/THREE-LICENSE.txt',await read('assets/THREE-LICENSE.txt'))
  return {html:await read('src/index.html'),output}
}

await publish(process.env.FAULTLINE_OUT_DIR||'out',compile)
