import {build} from 'esbuild'
import {execFileSync} from 'node:child_process'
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

// Explicit, local producer preview only. The default build keeps the low
// model and rejects every high GLB. Review also keeps the low source so
// the same entry can load either model without changing the match graph.
const marineReview=process.argv.includes('--marine-review')
const hero='assets/units/marine/11/Marine-11-High.glb'
const selectMarine={name:'marine-review',setup(api){
  api.onResolve({filter:/^\.\/source\.mjs$/},args=>{
    if(args.importer===resolve('src/presentation/models/marine/index.mjs')){
      return {path:resolve(args.resolveDir,'review.mjs')}
    }
  })
}}

async function compile(){
  const define={}
  if(marineReview){
    const profile=execFileSync(process.execPath,['tools/art/marine/11/field-rig.mjs','--inspection'],
      {encoding:'utf8',maxBuffer:4*1024*1024})
    define.__MARINE_REVIEW_RIG__=JSON.stringify(profile)
  }
  // Let esbuild discover the actual graph, including aliases, type erasure
  // and third-party dependencies. No shared list for feature owners to edit.
  const [worker,client]=await Promise.all([
    build({...common,entryPoints:['src/platform/worker.ts'],format:'iife'}),
    build({...common,entryPoints:['src/main.ts'],loader,define,plugins:marineReview?[selectMarine]:[],format:'iife'})
  ])
  const inputs=client.metafile.inputs, files=Object.keys(inputs)
  if(files.some(f=>/src\/domain\/sim\.ts|(?:^|\/)archive\//.test(f)))throw Error('Unexpected client dependency')
  const high=files.filter(f=>/-High\.glb$/.test(f))
  if(marineReview?(high.length!==1||high[0]!==hero):high.length!==0)throw Error('Unexpected high model set: '+high)
  if(marineReview)console.log('Marine 11 review · '+hero+' · ?marine=low for field LOD')
  for(const model of ['Firebat-07','Marine-11-Field']){
    if(!files.some(f=>f.endsWith(model+'-Low.glb')))throw Error('Missing shipping asset: '+model)
  }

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
  const compiled=await build({...common,loader,define,outdir,format:'cjs',plugins:[separate],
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
