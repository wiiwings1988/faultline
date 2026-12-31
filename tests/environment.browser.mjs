// Run after the shipping build. All scene/weather changes use real controls;
// the test clock only advances the existing worker, never writes rule state.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {HZ} from '../src/domain/shared.ts'
import {buildHash} from '../scripts/build-hash.mjs'
import {revealGM} from './gm-entry.mjs'

const entry=new URL('../StarCraft3.html',import.meta.url)
const directory=fileURLToPath(new URL('../out/',import.meta.url))
const output=new URL('../.work/environment-integration/',import.meta.url)
const sha=value=>createHash('sha256').update(value).digest('hex')
const checks=[]
const record=(name,condition,evidence)=>{
  checks.push({name,pass:!!condition,evidence})
  assert.ok(condition,name+' '+JSON.stringify(evidence??''))
}
const frameSignature=view=>JSON.stringify(view.frame)
const actorIds=view=>view.frame.entities.map(e=>[e.id,e.kind,e.team]).sort((a,b)=>a[0]-b[0])
async function pixelDifference(first,second){
  const images=await Promise.all([loadImage(first),loadImage(second)])
  const data=images.map(image=>{const g=createCanvas(image.width,image.height).getContext('2d');g.drawImage(image,0,0);return g.getImageData(0,0,image.width,image.height).data})
  let maximum=0,aboveFour=0
  for(let i=0;i<data[0].length;i+=4){let delta=0;for(let k=0;k<3;k++)delta=Math.max(delta,Math.abs(data[0][i+k]-data[1][i+k]));maximum=Math.max(maximum,delta);if(delta>4)aboveFour++}
  return {maximum,aboveFour}
}
const waitPaint=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))

class EnvironmentPage {
  constructor(page){
    this.page=page
    this.errors=[]
    page.on('pageerror',e=>this.errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error'||/WebGL: INVALID|GL_INVALID|shader error|program not valid|THREE.WebGLProgram/.test(m.text()))this.errors.push(m.text().slice(0,500))})
    page.on('request',r=>{if(/^https?:/.test(r.url()))this.errors.push('Unexpected network request '+r.url())})
  }
  async open(manual=true,extra=''){
    await this.page.goto(entry.href+(manual?'?test=1'+(extra?'&'+extra:''):'?'+extra))
    await this.page.locator('#hud-time').waitFor()
    await this.page.waitForFunction(()=>document.getElementById('loading').hidden)
    if(manual)await this.page.waitForFunction(()=>window.trainingProbe?.view()?.frame?.tick===0)
    await waitPaint(this.page)
    await this.showGM()
  }
  async showGM(){
    await revealGM(this.page)
    const toggle=this.page.locator('#gm-toggle')
    await toggle.waitFor({state:'visible'})
    if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click()
    await this.page.locator('#gm-panel').waitFor({state:'visible'})
    await toggle.blur()
    await this.page.locator('#environment-scene').blur()
  }
  view(){return this.page.evaluate(()=>window.trainingProbe.view())}
  environment(){return this.page.evaluate(()=>window.trainingProbe.environment())}
  async step(n){await this.page.evaluate(n=>window.trainingProbe.step(n),n);await waitPaint(this.page);return this.view()}
  async shot(name){
    await waitPaint(this.page)
    const bytes=await this.page.screenshot({path:fileURLToPath(new URL(name+'.jpg',output)),quality:92})
    return {name,sha256:sha(bytes)}
  }
  async change(id,value){
    await this.showGM()
    await this.page.locator('#'+id).selectOption(value)
    await this.page.locator('#'+id).blur()
    await waitPaint(this.page)
    return this.environment()
  }
  async point(x,y,h=0){return this.page.evaluate(v=>window.trainingProbe.project(...v),[x,y,h])}
  async groundClick(x,y,button='left',h=0){
    // Return to the field before a battle action; an expanded GM panel owns
    // its covered pixels, especially in the 1280x800 asset-failure case.
    if(await this.page.locator('#gm-toggle').getAttribute('aria-expanded')==='true')await this.page.locator('#gm-close').click()
    await this.page.locator('#gm-toggle').blur()
    const p=await this.point(x,y,h)
    assert.equal(await this.page.evaluate(p=>document.elementFromPoint(p.x,p.y)?.id,p),'arena','Ground action must hit the battlefield, not an overlay')
    await this.page.mouse.click(p.x,p.y,{button});await waitPaint(this.page)
  }
}

await mkdir(output,{recursive:true})
const initialBuild=await buildHash(directory)
const browser=await chromium.launch({args:['--single-process','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
const run=new EnvironmentPage(await browser.newPage({viewport:{width:1440,height:900}}))
const report={started:new Date().toISOString(),browser:browser.version(),htmlHash:sha(await readFile(entry)),buildHash:initialBuild,checks,frames:[]}
try{
  await run.open()
  const opening=await run.view(),initialEnv=await run.environment()
  record('默认坐标白盒及不泄露未侦察敌军',initialEnv.scene==='whitebox'&&opening.frame.tick===0&&!opening.frame.entities.some(e=>e.team===1),{environment:initialEnv,entities:actorIds(opening)})
  const projectBefore=await run.point(900,1140,18)
  report.frames.push(await run.shot('whitebox'))
  const terrain=await run.change('environment-scene','terrain')
  const terrainView=await run.view(),projectAfter=await run.point(900,1140,18)
  record('正式地表切换保持规则快照和三维投影',terrain.scene==='terrain'&&frameSignature(opening)===frameSignature(terrainView)&&Math.hypot(projectBefore.x-projectAfter.x,projectBefore.y-projectAfter.y)<1e-7,{before:projectBefore,after:projectAfter,environment:terrain})
  report.frames.push(await run.shot('terrain-clear'))
  const bat=opening.frame.entities.find(e=>e.team===0&&e.kind==='firebat')
  await run.groundClick(bat.x,bat.y,'left',18)
  record('正式地表下原模型拾取可用',(await run.view()).selection.some(e=>e.id===bat.id),{id:bat.id})
  await run.groundClick(900,1300,'right')
  const moved=await run.step(HZ*2)
  record('正式地表下右键移动仍由固定步规则驱动',moved.frame.tick>0&&moved.frame.entities.find(e=>e.id===bat.id).y>bat.y+20,{before:bat,moved:moved.frame.entities.find(e=>e.id===bat.id)})
  await run.change('environment-weather','snow')
  for(let i=0;i<20;i++)await run.step(2)
  record('可见单位连续快照产生积雪轨迹',(await run.environment()).diagnostics.snowTracks>0,{environment:await run.environment()})
  report.frames.push(await run.shot('terrain-snow-moving'))
  await run.page.keyboard.press('p')
  record('暂停与固定步时钟一致',(await run.view()).modal==='pause',{tick:(await run.view()).frame.tick})
  await run.page.waitForTimeout(850)
  const tick=(await run.view()).frame.tick
  const first=await run.page.locator('#arena').screenshot()
  await run.step(HZ)
  await run.page.waitForTimeout(350)
  const second=await run.page.locator('#arena').screenshot()
  await writeFile(new URL('paused-first.png',output),first);await writeFile(new URL('paused-second.png',output),second)
  const pixels=await pixelDifference(first,second)
  record('暂停停止天气和场景动画（4级合成量化容差）',(await run.view()).frame.tick===tick&&pixels.aboveFour===0,{tick,pixels,first:sha(first),second:sha(second),environment:await run.environment()})
  const pausedSignature=frameSignature(await run.view())
  const envBefore=await run.environment()
  await run.page.locator('#environment-creep').check()
  await waitPaint(run.page)
  const envAfter=await run.environment()
  record('暂停中菌毯配置立即刷新且不改规则',envAfter.creep===true&&frameSignature(await run.view())===pausedSignature&&envAfter.revision>envBefore.revision,{before:envBefore,after:envAfter})
  report.frames.push(await run.shot('terrain-snow-creep'))
  await run.page.locator('#environment-creep').focus()
  await run.page.locator('#environment-creep').press('Space')
  await run.page.locator('#environment-creep').blur()
  await waitPaint(run.page)
  record('环境控件键盘操作不触发对局快捷键',(await run.view()).modal==='pause'&&(await run.environment()).creep===false,{modal:(await run.view()).modal,environment:await run.environment()})
  await run.page.locator('#environment-creep').check()
  for(const id of ['environment-wind','environment-intensity']){
    await run.page.locator('#'+id).focus()
    await run.page.locator('#'+id).press('End')
    await run.page.locator('#'+id).blur()
  }
  await waitPaint(run.page)
  await run.page.keyboard.press('p')
  await run.step(HZ*3)
  for(const weather of ['rain','snow','wind','sand','clear']){
    const environment=await run.change('environment-weather',weather)
    const context=await run.page.locator('#arena').evaluate(canvas=>{const gl=canvas.getContext('webgl2');return {error:gl.getError(),lost:gl.isContextLost(),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight}})
    record('强天气共享三维场景无图形错误 '+weather,environment.weather===weather&&!context.lost&&context.error===0&&context.width>100,{environment,context})
    report.frames.push(await run.shot('terrain-strong-'+weather))
  }
  await run.page.keyboard.press('p')
  const afterWeatherSignature=frameSignature(await run.view())
  const white=await run.change('environment-scene','whitebox')
  const whiteView=await run.view()
  record('返回白盒保持同一局',white.scene==='whitebox'&&frameSignature(whiteView)===afterWeatherSignature,{environment:white,tick:whiteView.frame.tick})
  const resourceBaseline=(await run.environment()).diagnostics.rendererMemory
  for(let i=0;i<4;i++){
    await run.change('environment-scene','terrain')
    await run.change('environment-weather',i%2?'snow':'rain')
    await run.change('environment-scene','whitebox')
  }
  report.switchDiagnostics=await run.environment()
  record('重复切换不增加已分配几何纹理或事件',JSON.stringify(resourceBaseline)===JSON.stringify(report.switchDiagnostics.diagnostics.rendererMemory)&&report.switchDiagnostics.diagnostics.windEvents===0,{before:resourceBaseline,after:report.switchDiagnostics.diagnostics})
  await run.page.keyboard.press('p')
  await run.page.locator('#hud [data-action="battle-menu"]').click()
  await run.page.locator('[data-action="restart"]:visible').first().click()
  await run.page.waitForFunction(()=>window.trainingProbe.view().frame.tick===0)
  await waitPaint(run.page)
  const reset=await run.environment(),resetView=await run.view()
  record('重开保持配置但重置演练',reset.scene==='whitebox'&&resetView.frame.tick===0&&actorIds(resetView).length===actorIds(opening).length,{environment:reset,entities:actorIds(resetView)})
  await run.change('environment-scene','terrain')
  await run.change('environment-weather','snow')
  report.frames.push(await run.shot('terrain-snow-reset'))
  await run.page.keyboard.press('h')
  await run.page.locator('[data-action="scenario"]:visible').first().click()
  await run.page.waitForFunction(()=>{const v=window.trainingProbe.view();return v.scenario==='classic'&&v.frame.tick===0&&v.frame.pop===11})
  const classic=await run.view()
  record('标准开局与地表场景独立',classic.frame.pop===11&&!classic.frame.entities.some(e=>e.kind==='firebat'),{scenario:classic.scenario,pop:classic.frame.pop})
  for(const scene of ['whitebox','terrain','whitebox'])await run.change('environment-scene',scene)
  record('标准开局切换白盒和正式地表不重开',frameSignature(await run.view())===frameSignature(classic))
  await run.page.keyboard.press('Enter')
  await run.step(HZ)
  const classicRunning=await run.view()
  for(const scene of ['terrain','whitebox'])await run.change('environment-scene',scene)
  record('标准开局运行中切场景不改变同一步快照',frameSignature(await run.view())===frameSignature(classicRunning))
  await run.page.keyboard.press('p')
  for(const scene of ['terrain','whitebox'])await run.change('environment-scene',scene)
  record('标准开局暂停中切场景保留暂停',(await run.view()).modal==='pause'&&frameSignature(await run.view())===frameSignature(classicRunning))
  // A normal page must not expose a writable or read-only testing surface.
  await run.open(false)
  record('正式页不暴露测试探针',!(await run.page.evaluate(()=>Object.hasOwn(window,'trainingProbe'))))
  await run.page.keyboard.press('Enter')
  await run.page.waitForFunction(()=>document.querySelector('#hud-time').textContent!=='00:00')
  await run.page.keyboard.press('p')
  await run.page.locator('[data-action="scenario"]:visible').waitFor()
  const liveClock=await run.page.locator('#hud-time').innerText()
  await run.page.waitForTimeout(900)
  record('正式时钟暂停稳定',await run.page.locator('#hud-time').innerText()===liveClock,{clock:liveClock})
  record('浏览器无脚本或外部请求错误',run.errors.length===0,run.errors)
  await browser.close()
  const failureBrowser=await chromium.launch({args:['--single-process','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
  const failurePage=await failureBrowser.newPage({viewport:{width:1280,height:800}})
  const creepNoisePrefix='data:image/png;base64,'+(await readFile(new URL('../assets/environment/creep/02/noise.png',import.meta.url))).toString('base64').slice(0,180)
  await failurePage.addInitScript(prefix=>{
    const descriptor=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
    window.__environmentAssetFailures=0
    Object.defineProperty(HTMLImageElement.prototype,'src',{...descriptor,set(value){
      if(String(value).startsWith(prefix)){window.__environmentAssetFailures++;queueMicrotask(()=>this.dispatchEvent(new Event('error')));return}
      descriptor.set.call(this,value)
    }})
  },creepNoisePrefix)
  const failureRun=new EnvironmentPage(failurePage)
  try{
    await failureRun.open(true,'scene=terrain')
    const fallback=await failureRun.environment()
    record('正式地表资源加载失败时保留可用白盒',await failurePage.evaluate(()=>window.__environmentAssetFailures)>0&&fallback.scene==='whitebox'&&!!fallback.error,{environment:fallback})
    await failureRun.change('environment-scene','terrain')
    record('失败场景请求不会卸掉白盒',(await failureRun.environment()).scene==='whitebox')
    await failureRun.groundClick(900,1300,'right')
    const fallbackMoved=await failureRun.step(HZ)
    record('资源失败后原对局仍可运行',fallbackMoved.frame.tick===HZ,{tick:fallbackMoved.frame.tick})
    await failureRun.shot('fallback-whitebox')
    record('资源失败已处理且无未捕获错误',failureRun.errors.length===0,failureRun.errors)
  }finally{await failureBrowser.close()}
  try{
    const baseline=JSON.parse(await readFile(new URL('baseline/protected-hashes.json',output),'utf8'))
    const differences=[]
    for(const [file,before] of Object.entries(baseline)){const after=sha(await readFile(file));if(after!==before)differences.push({file,before,after})}
    record('受保护模型规则生产源码未变',differences.length===0,differences)
  }catch(error){if(error.code!=='ENOENT')throw error;report.protectedHashes='No local baseline; original npm run verify must still pass'}
  report.buildHashAfter=await buildHash(directory)
  assert.equal(report.buildHashAfter,report.buildHash,'Offline build changed during environment validation')
  report.pass=true
}catch(error){report.pass=false;report.failure={message:error.message,stack:error.stack};await run.shot('failure').catch(()=>{});throw error}
finally{
  report.htmlHashAfter=sha(await readFile(entry))
  if(report.htmlHashAfter!==report.htmlHash){report.pass=false;report.failure??={message:'Shipping HTML changed during validation'};process.exitCode=1}
  report.errors=run.errors
  report.finished=new Date().toISOString()
  await writeFile(new URL('browser-report.json',output),JSON.stringify(report,null,2)+'\n')
  await browser.close()
  console.log(JSON.stringify({pass:report.pass,checks:checks.length,report:fileURLToPath(new URL('browser-report.json',output))}))
}
