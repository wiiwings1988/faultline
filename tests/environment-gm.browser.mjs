// Root-entry GM integration. UI events choose visual settings; the manual
// probe only reads public snapshots/projects positions and advances the Worker.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,readlink,realpath,mkdir,readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {isAbsolute} from 'node:path'
import {chromium} from 'playwright'
import {W} from '../src/domain/shared.ts'
import {WeatherPlanner} from '../src/domain/weather-planner.ts'
import {buildHash} from '../scripts/build-hash.mjs'
import {revealGM} from './gm-entry.mjs'

const entry=new URL('../StarCraft3.html',import.meta.url)
const artifact=new URL('../out/Faultline-Training-01.html',import.meta.url)
const directory=fileURLToPath(new URL('.',artifact))
const output=new URL('../.work/gm-panel/',import.meta.url)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const checks=[],errors=[],frames=[]
const record=(name,pass,evidence)=>{checks.push({name,pass:!!pass,evidence});assert.ok(pass,name+' '+JSON.stringify(evidence??''));console.log(JSON.stringify({name,pass:!!pass}))}
const waitPaint=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
const args=['--single-process','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
await mkdir(output,{recursive:true})
const initialBuild=await buildHash(directory)
const browser=await chromium.launch({args})
const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1})
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error'||/WebGL: INVALID|GL_INVALID|shader error|program not valid|THREE.WebGLProgram/.test(m.text()))errors.push(m.text().slice(0,700))})
page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected remote request '+r.url())})
const report={started:new Date().toISOString(),browser:browser.version(),entry:'StarCraft3.html',htmlHash:sha(await readFile(entry)),buildHash:initialBuild,checks,frames}
const view=()=>page.evaluate(()=>window.trainingProbe.view())
const environment=()=>page.evaluate(()=>window.trainingProbe.environment())
const state=()=>page.evaluate(()=>{const v=window.trainingProbe.view();return {frame:v.frame,scenario:v.scenario,selection:v.selection.map(e=>e.id),groups:[...v.groups.entries()],mode:v.mode,modal:v.modal,playing:v.playing,speed:v.speed}})
const projection=()=>page.evaluate(()=>[[625,1070,0],[900,1140,18],[1280,832,0]].map(p=>window.trainingProbe.project(...p)))
async function open(manual=true){
 await page.goto(entry.href+(manual?'?test=1':''))
 await page.locator('#hud-time').waitFor()
 await page.waitForFunction(()=>document.getElementById('loading').hidden)
 if(manual)await page.waitForFunction(()=>window.trainingProbe?.view()?.frame?.tick===0)
 await waitPaint(page)
}
async function show(){
 await revealGM(page)
 const toggle=page.locator('#gm-toggle')
 if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click()
 await page.locator('#gm-panel').waitFor({state:'visible'});await toggle.blur();await page.locator('#environment-scene').blur();await waitPaint(page)
}
async function select(id,value){await show();const input=page.locator('#'+id);await input.selectOption(value);await input.blur();await waitPaint(page)}
async function range(id,key){await show();const input=page.locator('#'+id);await input.focus();await input.press(key);await input.blur();await waitPaint(page)}
async function toggle(id,checked){await show();await page.locator('#'+id).setChecked(checked);await page.locator('#'+id).blur();await waitPaint(page)}
async function shot(name){const bytes=await page.screenshot({path:fileURLToPath(new URL(name+'.jpg',output)),quality:92});frames.push({name,sha256:sha(bytes)})}
try{
 const status=await lstat(entry),target=await readlink(entry)
 record('根StarCraft3为指向正式产物的相对符号链接',status.isSymbolicLink()&&!isAbsolute(target)&&await realpath(entry)===await realpath(artifact)&&sha(await readFile(entry))===sha(await readFile(artifact)),{target})
 await open()
 const opening=await state(),openingProjection=await projection(),openingEnv=await environment()
 const expected=new WeatherPlanner('training').next()
 record('根入口默认训练编制与坐标白盒',opening.scenario==='training'&&opening.frame.tick===0&&opening.frame.pop===17&&openingEnv.scene==='whitebox'&&openingEnv.weather===expected.kind&&!opening.frame.entities.some(e=>e.team===1),{scenario:opening.scenario,pop:opening.frame.pop,environment:openingEnv})
 const w=opening.frame.weather
 record('开局天气、强度与风向同步到舞台',w.kind===expected.kind&&w.intensity===expected.intensity&&openingEnv.intensity===w.intensity&&openingEnv.windStrength===expected.strength&&openingEnv.windDirection===expected.direction,{expected,w})
 const notice=page.locator('.hud-weather .weather-notice')
 record('开局天气影响提示可见',await notice.isVisible()&&/^开局/.test(await notice.textContent()))
 const weatherBar=page.locator('.hud-weather .weather-line'),weatherInfo=page.locator('#weather-info')
 const weatherRect=await weatherBar.boundingBox()
 record('天气条位于右上，默认收起详情',weatherRect&&weatherRect.x>720&&weatherRect.y<120&&await weatherInfo.isHidden(),weatherRect)
 await weatherBar.hover()
 const weatherText=await weatherInfo.innerText()
 record('悬停显示地面和空军影响、风力及预报',await weatherInfo.isVisible()&&['地面移速','空军移速','风力','下次变化'].every(label=>weatherText.includes(label)),weatherText)
 await page.mouse.move(720,450)
 record('离开天气条收起详情且对局状态不变',await weatherInfo.isHidden()&&JSON.stringify(await state())===JSON.stringify(opening))
 record('GM默认隐藏按钮与面板',await page.locator('#gm-toggle').isHidden()&&await page.locator('#gm-toggle').getAttribute('aria-expanded')==='false'&&!(await page.locator('#gm-panel').isVisible()))
 await shot('root-default')
 await revealGM(page)
 record('显示GM面板指令唤出按钮和面板且不启动待命对局',await page.locator('#gm-toggle').isVisible()&&await page.locator('#gm-panel').isVisible()&&JSON.stringify(await state())===JSON.stringify(opening))
 await page.locator('#gm-close').click()
 await page.locator('#gm-toggle').focus();await page.keyboard.press('Enter');await waitPaint(page)
 record('GM原生按钮可由键盘打开',await page.locator('#gm-panel').isVisible()&&await page.locator('#gm-toggle').getAttribute('aria-expanded')==='true')
 await page.locator('#gm-toggle').blur()
 await page.locator('#environment-scene').blur()
 record('打开GM不开始对局且不改选择镜头',JSON.stringify(await state())===JSON.stringify(opening)&&JSON.stringify(await projection())===JSON.stringify(openingProjection))
 await select('environment-scene','terrain');await select('environment-weather','snow');await toggle('environment-creep',true)
 let e=await environment()
 record('GM选择正式雪地与菌毯并实际显示',e.scene==='terrain'&&e.weather==='snow'&&e.creep&&e.diagnostics.visibility.terrain&&e.diagnostics.visibility.weather&&e.diagnostics.visibility.vegetation&&e.diagnostics.visibility.creep,{environment:e})
 record('风貌切换保持整局与投影',JSON.stringify(await state())===JSON.stringify(opening)&&JSON.stringify(await projection())===JSON.stringify(openingProjection))
 await range('environment-wind','End');await range('environment-intensity','End');await range('environment-thunder','End')
 await range('environment-direction','Home')
 record('GM可选择世界负向风向',(await environment()).windDirection===-180,{direction:(await environment()).windDirection})
 await range('environment-direction','End');await range('environment-direction','ArrowLeft')
 e=await environment()
 record('风向风力键盘输入只改显示配置',e.windStrength===3&&e.intensity===1&&e.thunder===1&&e.windDirection<180&&e.windDirection===Number(await page.locator('#environment-direction').inputValue())&&JSON.stringify(await state())===JSON.stringify(opening)&&JSON.stringify(await projection())===JSON.stringify(openingProjection),{environment:e})
 await toggle('environment-weather-visible',false)
 e=await environment()
 record('天气显隐关闭实际天气组并保留地表状态',e.weather==='snow'&&e.weatherVisible===false&&!e.diagnostics.visibility.weather&&e.diagnostics.visibility.terrain&&e.diagnostics.visibility.creep,{environment:e})
 await toggle('environment-vegetation',false)
 e=await environment()
 record('植被破旗显隐独立于菌毯',e.vegetation===false&&!e.diagnostics.visibility.vegetation&&e.creep&&e.diagnostics.visibility.creep,{environment:e})
 await shot('gm-snow-creep-selective')
 await toggle('environment-creep',false)
 e=await environment()
 record('菌毯显隐只关闭菌毯组',!e.creep&&!e.diagnostics.visibility.creep&&e.diagnostics.visibility.terrain,{environment:e})
 await toggle('environment-weather-visible',true);await toggle('environment-vegetation',true);await toggle('environment-creep',true)
 await select('environment-scene','whitebox')
 e=await environment()
 record('白盒保留参照且风貌配置可恢复',e.scene==='whitebox'&&e.weather==='snow'&&e.creep&&e.weatherVisible&&e.vegetation&&Object.values(e.diagnostics.visibility).every(v=>v===false),{environment:e})
 await select('environment-scene','terrain')
 record('返回正式场景恢复所选显示项',Object.values((await environment()).diagnostics.visibility).every(v=>v===true))
 await page.locator('#environment-direction').focus();await page.keyboard.press('Escape');await waitPaint(page)
 record('输入中Escape先关GM且不触发战场暂停',!(await page.locator('#gm-panel').isVisible())&&await page.locator('#gm-toggle').getAttribute('aria-expanded')==='false'&&(await view()).modal===''&&(await view()).frame.tick===0&&await page.evaluate(()=>document.activeElement?.id)==='gm-toggle')
 await show();await page.locator('#gm-close').click();await waitPaint(page)
 record('GM关闭按钮收起面板并恢复按钮焦点',!(await page.locator('#gm-panel').isVisible())&&await page.locator('#gm-toggle').getAttribute('aria-expanded')==='false'&&await page.evaluate(()=>document.activeElement?.id)==='gm-toggle'&&JSON.stringify(await state())===JSON.stringify(opening))
 await page.locator('#gm-toggle').blur();await page.keyboard.press('Enter');await page.evaluate(()=>window.trainingProbe.step(40));await waitPaint(page)
 const running=await state()
 record('GM操作后原对局可正常开局步进',running.frame.tick===40&&running.playing&&running.modal==='',{tick:running.frame.tick})
 await page.keyboard.press('Enter')
 await page.locator('.hud-cheat-input').fill('隐藏gm面板')
 await page.keyboard.press('Enter')
 record('局内隐藏GM按钮不改变对局',await page.locator('#gm-toggle').isHidden()&&await page.locator('#gm-panel').isHidden()&&JSON.stringify(await state())===JSON.stringify(running))
 await page.keyboard.press('Enter')
 await page.locator('[data-cheat-pill="显示GM面板"]').click()
 record('局内Enter候选可直接显示GM面板',await page.locator('#gm-toggle').isVisible()&&await page.locator('#gm-panel').isVisible())
 await show();await page.keyboard.press('Escape');await waitPaint(page)
 record('运行中关闭GM不会暂停或发送指令',JSON.stringify(await state())===JSON.stringify(running)&&!(await page.locator('#gm-panel').isVisible()))
 await page.locator('#gm-toggle').blur();await page.keyboard.press('p');await waitPaint(page)
 const paused=await state();await show();await select('environment-weather','rain');await range('environment-direction','Home');await toggle('environment-weather-visible',false)
 record('暂停时死亡按钮禁用',await page.locator('#gm-death').isDisabled())
 record('暂停时GM仍可操作且保留暂停对局',paused.modal==='pause'&&JSON.stringify(await state())===JSON.stringify(paused))
 await page.keyboard.press('Escape');await waitPaint(page)
 record('暂停中Escape只关GM而不恢复对局',!(await page.locator('#gm-panel').isVisible())&&JSON.stringify(await state())===JSON.stringify(paused))
 await shot('gm-closed-paused')
 await page.locator('#gm-toggle').blur();await page.keyboard.press('Escape');await waitPaint(page)
 record('GM关闭后Escape仍交给原暂停菜单',(await view()).modal==='')
 await show();await select('environment-weather','sand');await toggle('environment-weather-visible',true);await range('environment-wind','End');await range('environment-direction','End')
 await page.locator('#gm-toggle').click();await page.locator('#gm-toggle').blur();await waitPaint(page)
 const gl=await page.locator('#arena').evaluate(canvas=>{const gl=canvas.getContext('webgl2');return {error:gl.getError(),lost:gl.isContextLost()}})
 record('GM强天气仍使用有效三维场景',!gl.lost&&gl.error===0,gl)
 await shot('gm-closed-sand')
 await open()
 const panStart=await projection()
 await revealGM(page)
 await page.locator('#gm-close').click()
 await page.locator('#gm-toggle').blur()
 const gmBounds=await page.locator('#gm-toggle').boundingBox()
 await page.mouse.move(gmBounds.x+gmBounds.width/2,gmBounds.y+gmBounds.height/2)
 await page.keyboard.down('ArrowRight');await page.waitForTimeout(120)
 await page.mouse.click(gmBounds.x+gmBounds.width/2,gmBounds.y+gmBounds.height/2)
 const panHeld=await projection()
 await page.keyboard.up('ArrowRight');await waitPaint(page)
 const released=await projection();await page.waitForTimeout(200)
 const stopped=await projection()
 const stoppedView=await view()
 record('战场平移中打开GM后松键会停止镜头',Math.abs(panHeld[0].x-panStart[0].x)>2&&stopped.every((p,i)=>Math.hypot(p.x-released[i].x,p.y-released[i].y)<1e-7)&&stoppedView.frame.tick===0&&stoppedView.view.x+stoppedView.view.w<W-.1,{panStart,panHeld,released,stopped,bounds:stoppedView.view})
 await open(false)
 record('正常根入口无测试探针且GM默认关闭',!(await page.evaluate(()=>Object.hasOwn(window,'trainingProbe')))&&await page.locator('#gm-toggle').getAttribute('aria-expanded')==='false'&&!(await page.locator('#gm-panel').isVisible()))
 await show();await select('environment-scene','terrain');await select('environment-weather','rain')
 await page.waitForTimeout(250)
 record('正常页GM配置不会开始训练',await page.locator('#hud-time').innerText()==='00:00')
 await page.locator('#gm-toggle').click();await page.locator('#gm-toggle').blur();await page.keyboard.press('Enter')
 await page.waitForFunction(()=>document.getElementById('hud-time').textContent!=='00:00')
 await show();const clock=await page.locator('#hud-time').innerText();await page.waitForFunction(before=>document.getElementById('hud-time').textContent!==before,clock)
 record('正常运行打开GM不暂停时钟',true,{before:clock,after:await page.locator('#hud-time').innerText()})
 await page.keyboard.press('Escape');await waitPaint(page)
 const afterClose=await page.locator('#hud-time').innerText();await page.waitForFunction(before=>document.getElementById('hud-time').textContent!==before,afterClose)
 record('正常运行Escape关闭GM不打开暂停菜单',!(await page.locator('#gm-panel').isVisible())&&await page.locator('.hud-modal:visible').count()===0)
 // Dedicated death actions use the current root, independently of the environment controls.
 await open()
 await show()
 const actions=page.locator('#gm-unit button')
 record('五个阵亡按钮可直接触发',await actions.count()===5 && (await state()).frame.tick===0)
 const step=async n=>{await page.evaluate(count=>window.trainingProbe.step(count),n);await waitPaint(page)}
 const victims=(await view()).selection
 for(const [index,button,cause] of [[0,'gm-death','impact'],[1,'gm-death-fire','fire'],[2,'gm-death-explode','explosive']]){
   const u=victims[index]
   const p=await page.evaluate(e=>window.trainingProbe.project(e.x,e.y,22),u)
   await page.mouse.click(p.x,p.y)
   await waitPaint(page)
   record('选中单个火蝠 '+button,(await state()).selection.join()===String(u.id))
   await page.locator('#'+button).click()
   await step(1)
   const v=await state(),loss=v.frame.fx.filter(f=>f.type==='blast')
   record('GM 单体阵亡 '+cause,v.playing && v.frame.tick>0 && !v.selection.length && loss.length===1 &&
     loss[0].subject.id===u.id && loss[0].cause===cause && await page.locator('#gm-death').isDisabled())
   await step(14)
 }
 await open()
 await show()
 await page.locator('#gm-death-rupture').click()
 await step(1)
 const batch=await state()
 record('待命时一次触发整队爆裂',batch.frame.tick===1 && !batch.frame.entities.some(e=>e.firebat) &&
   batch.frame.fx.filter(f=>f.type==='blast'&&f.cause==='explosive').length===3)
 await step(3)
 await open()
 await show()
 await page.locator('#gm-death-shatter').click()
 await step(1)
 record('虫壳崩解使用实际阵亡事件',(await state()).frame.fx.filter(f=>f.type==='blast'&&f.cause==='explosive').length===3)
 await step(3)
 record('根页无脚本图形或外部请求错误',errors.length===0,errors)
 try{
  const baseline=JSON.parse(await readFile(new URL('baseline/protected-hashes.json',output),'utf8')),differences=[]
  for(const [file,before] of Object.entries(baseline)){const after=sha(await readFile(new URL(file,entry)));if(after!==before)differences.push({file,before,after})}
  record('GM施工未修改规则模型和生产源码',differences.length===0,{count:Object.keys(baseline).length,differences})
 }catch(error){if(error.code!=='ENOENT')throw error;report.protectedBaseline='No local task baseline; original verify still required'}
 report.buildHashAfter=await buildHash(directory)
 assert.equal(report.buildHashAfter,report.buildHash,'Offline build changed during GM validation')
 report.pass=true
}catch(error){report.pass=false;report.failure={message:error.message,stack:error.stack};await shot('failure').catch(()=>{});throw error}
finally{
 report.htmlHashAfter=sha(await readFile(entry));report.errors=errors;report.finished=new Date().toISOString()
 if(report.htmlHash!==report.htmlHashAfter){report.pass=false;report.failure??={message:'Build changed during GM validation'};process.exitCode=1}
 await writeFile(new URL('browser-report.json',output),JSON.stringify(report,null,2)+'\n')
 await browser.close()
 console.log(JSON.stringify({pass:report.pass,checks:checks.length,report:fileURLToPath(new URL('browser-report.json',output))}))
}
