// Private component inspection only. Does not produce a playable HTML or touch
// the shipping build. The main entry still owns integrated acceptance.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../../../../',import.meta.url))
const output=new URL('../../../../.work/coastal-render/',import.meta.url)
await mkdir(output,{recursive:true})
const source=`
import * as T from 'three';
import {CoastalTerrain} from './src/presentation/stage/environment/coastal/index.mjs';
import {WindField} from './src/presentation/stage/environment/weather/wind-field.mjs';
import {Lighting} from './src/presentation/stage/environment/lighting.mjs';
import {FieldCamera} from './src/presentation/stage/camera.mjs';
const canvas=document.querySelector('canvas');
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});renderer.setSize(1440,900);renderer.setPixelRatio(1);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;
const scene=new T.Scene(),camera=new FieldCamera(canvas),lighting=new Lighting(scene),wind=new WindField({windStrength:1.7,windDirection:-18}),terrain=new CoastalTerrain(scene,{wind});
terrain.ready.then(()=>{
window.inspectCoastal=(weather='clear',overview=true,x=625,y=1070,time=8)=>{const settings={scene:'coastal',weather,intensity:.8,vegetation:true};camera.reset();if(overview)camera.overview();else camera.look({x,y});lighting.update(camera.center,settings,0);terrain.update(time,settings,[]);renderer.render(scene,camera.camera);return {...terrain.stats(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};};
window.releaseCoastal=()=>{terrain.dispose();renderer.render(scene,camera.camera);return renderer.info.memory;};
window.inspectCoastal();});
`
const built=await build({stdin:{contents:source,resolveDir:root,sourcefile:'coastal-private-inspection.mjs'},bundle:true,format:'iife',target:'es2022',loader:{'.png':'dataurl'},write:false})
const browser=await chromium.launch({args:['--single-process','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[]
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
try{
 await page.setContent('<style>html,body{margin:0;background:#111}canvas{display:block;width:1440px;height:900px}</style><canvas></canvas>')
 await page.addScriptTag({content:built.outputFiles[0].text});await page.waitForFunction(()=>typeof window.inspectCoastal==='function')
 const views=[]
 for(const [name,weather,overview,x,y]of [['overview-clear','clear',true,1280,832],['western-spawn','clear',false,625,1070],['bridge-rain','rain',false,1280,925],['quarry-snow','snow',false,1280,540]]){
  const stats=await page.evaluate(([weather,overview,x,y])=>window.inspectCoastal(weather,overview,x,y),[weather,overview,x,y]);await page.screenshot({path:fileURLToPath(new URL(name+'.png',output))});views.push({name,...stats})
 }
 const afterDispose=await page.evaluate(()=>window.releaseCoastal());const report={scope:'Component-only offscreen inspection; no actors, precipitation or full-match acceptance',views,errors,afterDispose}
 await writeFile(new URL('report.json',output),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report))
 if(errors.length)process.exitCode=1
}finally{await browser.close()}
