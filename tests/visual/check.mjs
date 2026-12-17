import {build} from 'esbuild'
import {chromium} from 'playwright'
const js=await build({entryPoints:['tests/visual/motion.mjs'],bundle:true,loader:{'.glb':'binary'},write:false,minify:true,format:'iife'})
const b=await chromium.launch({args:['--single-process','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try{
  const p=await b.newPage({viewport:{width:960,height:540}})
  p.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.error(m.text().slice(0,1100))})
  p.on('pageerror',err=>console.error(err.message))
  await p.setContent('<style>body{margin:0}</style>')
  await p.addScriptTag({content:js.outputFiles[0].text})
  console.log(await p.evaluate(()=>window.ready))
} finally {await b.close()}
