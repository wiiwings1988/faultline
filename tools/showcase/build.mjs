import {build} from 'esbuild'
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises'
import {dirname,relative,resolve,sep} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {localWeaponSounds} from '../../scripts/wc3-weapon-audio.mjs'
import {showcaseAssets} from './catalog.mjs'
import {PLACEHOLDER_SC2} from './units/sc2-reference.mjs'

// Independent of the match graph. In particular none of the high models or
// archival renderers are reachable from StarCraft3.html.
const target=resolve('out/showcase')
const manifest={code:{},assets:{},local:{}}
const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,16)
const portable=file=>file.split(sep).join('/')
const moduleId=path=>path.replace(/^node_modules\//,'vendor/').replace(/\.(mjs|ts|js)$/,'.js')
async function publish(file,text){
  const path=resolve(target,file)
  await mkdir(dirname(path),{recursive:true})
  const old=await readFile(path,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e})
  if(old===text)return
  const temp=path+'.'+process.pid+'.tmp'
  await writeFile(temp,text)
  await rename(temp,path)
}
// This worktree can link node_modules to the main checkout. Resolve the
// graph and all entry points with the same local names. Otherwise esbuild
// escapes ../ in emitted filenames but leaves it in external require IDs.
const options={write:false,bundle:true,preserveSymlinks:true,minify:true,charset:'utf8',target:'es2022',format:'cjs'}
const {metafile:{inputs}}=await build({...options,metafile:true,entryPoints:['tools/showcase/main.mjs']})
const modules=Object.keys(inputs).filter(file=>/\.(mjs|ts|js)$/.test(file))
const separate={name:'showcase-modules',setup(api){
  api.onResolve({filter:/.*/},args=>{
    if(args.kind==='entry-point')return
    const importer=portable(relative('.',args.importer))
    const dep=inputs[importer]?.imports.find(edge=>edge.original===args.path)
    if(!dep)throw Error('Missing dependency in '+importer+' '+args.path)
    if(!/\.(mjs|ts|js)$/.test(dep.path))return
    return {path:moduleId(dep.path),external:true}
  })
}}
const {outputFiles,metafile}=await build({...options,metafile:true,plugins:[separate],outdir:target,
  entryPoints:modules.map(path=>({in:path,out:moduleId(path).slice(0,-3)}))})
// start.js looks up exact keys. Fail before publishing a partial module graph.
const emitted=new Set(outputFiles.map(file=>portable(relative(target,file.path))))
for(const [file,output] of Object.entries(metafile.outputs)){
  for(const dep of output.imports){
    if(dep.external&&!emitted.has(dep.path))throw Error('展示模块缺失 '+dep.path+' ← '+file)
  }
}
for(const file of outputFiles){
  const key=portable(relative(target,file.path))
  const code='document.currentScript.factory=function(module,exports,require){\n'+file.text+'\n}\n'
  manifest.code[key]=hash(code)
  await publish(key,code)
}
for(const [id,unit] of Object.entries(showcaseAssets)){
  const sources=unit.art?{...unit.models,art:unit.art}:unit.models
  for(const [level,path] of Object.entries(sources)){
    const data=await readFile(path)
    const key='assets/'+id+'-'+level+'.js'
    manifest.assets[key]=hash(data)
    await publish(key,'document.currentScript.payload="'+data.toString('base64')+'"\n')
  }
}
// The same bounded PLACEHOLDER_SC2 profile as the match. The comparison
// page loads it on demand, without a second import of the source GLB.
{
  const data=await readFile('assets/units/firebat/07/Firebat-07-Motion.json')
  const key='assets/PLACEHOLDER_SC2-firebat.js'
  manifest.assets[key]=hash(data)
  await publish(key,'document.currentScript.payload="'+data.toString('base64')+'"\n')
}
// file:// cannot fetch GLBs. Keep the optional script wrappers alongside the
// artist's source GLBs, outside both the repository output and the game.
for(const [level,source] of Object.entries(PLACEHOLDER_SC2)){
  const data=await readFile(source).catch(error=>{if(error.code!=='ENOENT')throw error})
  if(!data)continue
  const file=portable(relative(target,resolve(source+'.js')))
  await publish(file,'document.currentScript.payload="'+data.toString('base64')+'"\n')
  manifest.local['assets/PLACEHOLDER_SC2-'+level+'.js']={file,revision:hash(data)}
}
// PLACEHOLDER_WC3. These wrappers stay in the local integration
// worktree. Do not ship the private model or rewrite the shared reference.
const hunterModel='.work/wc3/models/Edem.glb.gz'
const hunterSource='参考/wc3-placeholder/raw/war3.w3mod:units/nightelf/herodemonhunter/herodemonhunter.mdx'
if(existsSync(hunterModel)&&existsSync(hunterSource)){
  const audio=localWeaponSounds()
  if(audio){
    const data=Buffer.from(JSON.stringify({blade1:audio.blade1,blade2:audio.blade2,edem1:audio.edem1,edem2:audio.edem2}))
    const file=portable(relative(target,resolve('.work/edem-motion/weapon-sfx.js')))
    await publish(file,'document.currentScript.payload="'+data.toString('base64')+'"\n')
    manifest.local['assets/wc3-edem-sfx.js']={file,revision:hash(data)}
  }
  execFileSync('python3',['-B','tools/art/wc3/edem-motion.py'],{stdio:'inherit'})
  for(const [level,source] of Object.entries({hd:hunterModel,classic:'.work/edem-motion/classic.json'})){
    const data=await readFile(source)
    const file=portable(relative(target,resolve('.work/edem-motion/'+level+'.js')))
    await publish(file,'document.currentScript.payload="'+data.toString('base64')+'"\n')
    manifest.local['assets/wc3-edem-'+level+'.js']={file,revision:hash(data)}
  }
}
await publish('manifest.js','document.currentScript.manifest='+JSON.stringify(manifest)+'\n')
console.log('UnitShowcase.html ·',modules.length,'modules ·',Object.keys(manifest.assets).length,'assets')
