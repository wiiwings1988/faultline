// Coastal map integration through the one root entry. Only the existing public
// test clock advances time; every map change/order uses real UI input.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile,lstat,readlink,realpath} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {isAbsolute} from 'node:path'
import {chromium} from 'playwright'
import {W,H,HZ,D,coastalToWorld,coastalWalkable,mapLayout,visibleTo} from '../src/domain/shared.ts'
import {buildHash} from '../scripts/build-hash.mjs'
import {revealGM} from './gm-entry.mjs'

const entry=new URL('../StarCraft3.html',import.meta.url),outdir=fileURLToPath(new URL('../out/',import.meta.url))
const output=new URL('../.work/coastal-01/browser/',import.meta.url)
const sha=b=>createHash('sha256').update(b).digest('hex')
const checks=[],errors=[],frames=[],routes=[]
const report={started:new Date().toISOString(),entry:'StarCraft3.html',checks,errors,frames,routes}
const record=(name,pass,evidence)=>{checks.push({name,pass:!!pass,evidence});assert.ok(pass,name+' '+JSON.stringify(evidence??''));console.log(JSON.stringify({name,pass:!!pass}))}
const paint=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
const own=(v,k)=>v.frame.entities.filter(e=>e.team===0&&(!k||e.kind===k))
const viewSignature=v=>JSON.stringify({frame:v.frame,selection:v.selection.map(e=>e.id),groups:[...v.groups],scenario:v.scenario,playing:v.playing,modal:v.modal,speed:v.speed})
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
await mkdir(output,{recursive:true})
report.buildHash=await buildHash(outdir)
const browser=await chromium.launch({args:['--single-process','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1})
page.setDefaultTimeout(20000)
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error'||/WebGL: INVALID|GL_INVALID|shader error|program not valid|THREE.WebGLProgram/.test(m.text()))errors.push(m.text().slice(0,800))})
page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected remote request '+r.url())})
const view=()=>page.evaluate(()=>{const v=window.trainingProbe.view();return {...v,groups:[...v.groups.entries()]}})
const environment=()=>page.evaluate(()=>window.trainingProbe.environment())
async function step(n){await page.evaluate(n=>window.trainingProbe.step(n),n);await paint(page);return view()}
async function showGM(){await revealGM(page);if(await page.locator('#gm-toggle').getAttribute('aria-expanded')!=='true')await page.locator('#gm-toggle').click();await page.locator('#gm-panel').waitFor({state:'visible'});await page.locator('#environment-scene').blur()}
async function mapPanel(){await showGM();const section=page.locator('#environment-map-panel');if(await section.getAttribute('open')===null)await section.locator('summary').click();await page.locator('#environment-map').waitFor({state:'visible'})}
async function closeGM(){if(await page.locator('#gm-toggle').getAttribute('aria-expanded')==='true')await page.locator('#gm-close').click();await page.locator('#gm-toggle').blur();await paint(page)}
async function select(id,value){if(id==='environment-map')await mapPanel();else await showGM();await page.locator('#'+id).selectOption(value);await page.locator('#'+id).blur();await paint(page)}
async function open(){await page.goto(entry.href+'?test=1');await page.waitForFunction(()=>window.trainingProbe?.view()?.frame?.tick===0&&document.getElementById('loading').hidden);await paint(page)}
async function newMap(map){await select('environment-map',map);await page.locator('#environment-map-enter').click();await page.evaluate(()=>window.trainingProbe.step(0));await page.waitForFunction(map=>{const f=window.trainingProbe.view().frame;return f.tick===0&&(f.map??'training')===map},map);await paint(page);return view()}
async function minimap(p,button='left',append=false){
 const box=await page.locator('#minimap').boundingBox();assert.ok(box)
 if(append)await page.keyboard.down('Shift')
 try{await page.mouse.click(box.x+p.x/W*box.width,box.y+p.y/H*box.height,{button})}finally{if(append)await page.keyboard.up('Shift')}
 await paint(page)
}
async function clickWorld(p,button='left',height=0){
 await minimap(p)
 const q=await page.evaluate(p=>window.trainingProbe.project(p.x,p.y,p.h),{...p,h:height}),box=await page.locator('#arena').boundingBox()
 assert.ok(q.x>box.x&&q.x<box.x+box.width&&q.y>box.y&&q.y<box.y+box.height,'World target is in view')
 await page.mouse.click(q.x,q.y,{button});await paint(page)
}
async function shot(name){await paint(page);const bytes=await page.screenshot({path:fileURLToPath(new URL(name+'.jpg',output)),quality:92});frames.push({name,sha256:sha(bytes)})}
async function selectUnit(unit){await clickWorld(unit,'left',18);record('可点选原三维单位 '+unit.id,(await view()).selection.some(e=>e.id===unit.id),{id:unit.id,kind:unit.kind})}
async function traceMove(name,west,east,crossingBand){
 const start=await newMap('coastal');await select('environment-weather','clear');await closeGM()
 const unit=own(start,'firebat').sort((a,b)=>distance(a,west)-distance(b,west))[0];assert.ok(unit)
 await selectUnit(unit)
 await minimap(west,'right');await minimap(east,'right',true)
 const samples=[],crossings=[];let reached=false,previous=unit
 for(let i=0;i<200;i++){
  const v=await step(4),current=own(v).find(e=>e.id===unit.id)
  assert.ok(current,'Route test unit survived')
  const point={x:current.x,y:current.y,tick:v.frame.tick,order:current.order}
  assert.ok(coastalWalkable(current,D.firebat.r),'Unit footprint entered blocked water '+JSON.stringify(point))
  // Independently check every sampled segment against the shared map shape,
  // not merely the order's target or a successful path-return value.
  for(let j=1;j<=4;j++){const p={x:previous.x+(current.x-previous.x)*j/4,y:previous.y+(current.y-previous.y)*j/4};assert.ok(coastalWalkable(p,D.firebat.r),'Route segment crossed blocked water')}
  if(previous.x<W/2&&current.x>=W/2){const t=(W/2-previous.x)/(current.x-previous.x);crossings.push(previous.y+(current.y-previous.y)*t)}
  samples.push(point);previous=current
  if(distance(current,east)<35){reached=true;break}
 }
 routes.push({name,unit:unit.id,west,east,reached,crossings,crossingBand,samples})
 record(name+' 实际通过且全程未穿水',reached&&samples.length>4,{ticks:samples.at(-1)?.tick,final:samples.at(-1),samples:samples.length})
 record(name+' 经过指定通路而非绕行别路',crossings.length>0&&crossings.every(y=>y>=crossingBand[0]&&y<=crossingBand[1]),{crossings,crossingBand})
 await minimap({x:W*.5,y:west.y});await shot(name)
}
try{
 record('根入口保持指向正式构建的相对链接',(await lstat(entry)).isSymbolicLink()&&!isAbsolute(await readlink(entry))&&await realpath(entry)===await realpath(new URL('../out/Faultline-Training-01.html',import.meta.url)))
 await open()
 const training=await view(),initialEnvironment=await environment()
 record('默认仍为原训练白盒',training.scenario==='training'&&(training.frame.map??'training')==='training'&&training.frame.pop===17&&initialEnvironment.scene==='whitebox')
 const before=viewSignature(training),projection=await page.evaluate(()=>window.trainingProbe.project(900,1140,18))
 await select('environment-map','coastal')
 record('选择地图草案不重开对局',viewSignature(await view())===before&&JSON.stringify(await page.evaluate(()=>window.trainingProbe.project(900,1140,18)))===JSON.stringify(projection))
 const mapButton=await page.locator('#environment-map-enter').innerText()
 record('进入地图按钮明确提示新局',/新局/.test(mapButton),{label:mapButton})
 await page.locator('#environment-map-enter').click();await page.waitForFunction(()=>window.trainingProbe.view().frame.map==='coastal'&&window.trainingProbe.view().frame.tick===0);await paint(page)
 let coastal=await view(),env=await environment()
 record('进入海岸演练获得独立地图且待命',coastal.frame.map==='coastal'&&coastal.frame.tick===0&&!coastal.playing&&own(coastal,'hq').length===2,{hq:own(coastal,'hq').map(e=>({id:e.id,x:e.x,y:e.y})),pop:coastal.frame.pop,environment:env})
 record('两队合控演练不冒充四独立经济',mapLayout('coastal').starts.length===4&&own(coastal,'hq').every(e=>e.team===0)&&!coastal.frame.entities.some(e=>e.team===1),{starts:mapLayout('coastal').starts})
 record('地图初始实体都在有效陆地或桥堤',coastal.frame.entities.every(e=>coastalWalkable(e,0)))
 await closeGM();await shot('coastal-opening')
 const stable=viewSignature(await view()),spot=await page.evaluate(()=>window.trainingProbe.project(900,1140,18))
 for(const scene of ['whitebox','terrain'])await select('environment-scene',scene)
 record('海岸白盒/正式风貌切换仍保留同一局',viewSignature(await view())===stable&&JSON.stringify(await page.evaluate(()=>window.trainingProbe.project(900,1140,18)))===JSON.stringify(spot)&&(await view()).frame.map==='coastal')
 await mapPanel();await page.locator('#environment-map-overview').click();await closeGM();await shot('coastal-overview')
 await page.keyboard.press('Enter')
 for(const weather of ['rain','snow','sand']){await select('environment-weather',weather);await closeGM();await step(6*HZ);await shot('coastal-'+weather)}
 const gl=await page.locator('#arena').evaluate(c=>{const g=c.getContext('webgl2');return {error:g.getError(),lost:g.isContextLost()}})
 record('海岸天气与原舞台同场无图形错误',gl.error===0&&!gl.lost,gl)
 // Three permanent routes are exercised with fresh matches; no object is
 // teleported and no hidden AI/world state is read or edited.
 await traceMove('north-route',coastalToWorld(350,330),coastalToWorld(650,330),[0,coastalToWorld(0,365).y])
 await traceMove('bridge-route',coastalToWorld(370,450),coastalToWorld(630,450),[coastalToWorld(0,400).y,coastalToWorld(0,500).y])
 await traceMove('dyke-route',coastalToWorld(300,680),coastalToWorld(700,680),[coastalToWorld(0,645).y,coastalToWorld(0,715).y])
 coastal=await newMap('coastal');await closeGM()
 const scout=own(coastal,'firebat').sort((a,b)=>distance(a,coastalToWorld(400,540))-distance(b,coastalToWorld(400,540)))[0]
 await selectUnit(scout);await minimap(coastalToWorld(400,540),'right')
 let scoutPosition
 for(let i=0;i<160;i++){const v=await step(4);scoutPosition=own(v).find(e=>e.id===scout.id);if(distance(scoutPosition,coastalToWorld(400,540))<35)break}
 assert.ok(distance(scoutPosition,coastalToWorld(400,540))<35,'Scout reveals shore-side water build probe')
 const beforeBuild=await view(),worker=own(beforeBuild,'worker').sort((a,b)=>distance(a,scoutPosition)-distance(b,scoutPosition))[0]
 await clickWorld(worker,'left',10)
 record('拒建测试确实选中采掘车',(await view()).selection.some(e=>e.id===worker.id&&e.kind==='worker'))
 await page.keyboard.press('q')
 record('拒建测试已进入原供能塔建造模式',(await view()).mode==='build:relay')
 const water=coastalToWorld(435,545)
 assert.ok(visibleTo(0,water,beforeBuild.frame.entities),'Build rejection target is genuinely visible to the player')
 await clickWorld(water)
 const rejected=await step(2)
 record('可见水域不能建造',!coastalWalkable(water)&&own(rejected,'relay').length===own(beforeBuild,'relay').length&&rejected.mode==='build:relay'&&/空地/.test(rejected.message),{water,relayCount:own(rejected,'relay').length,message:rejected.message})
 await newMap('coastal');await closeGM();await page.keyboard.press('Enter')
 const mined=await step(8*HZ)
 record('海岸采矿沿用原经济并产生收入',mined.frame.money>240&&own(mined,'worker').some(e=>(e.cargo??0)>0||e.order==='harvest'),{money:mined.frame.money})
 await page.keyboard.press('F4');await page.keyboard.press('e');const queued=await step(1)
 record('海岸工厂可用原生产命令',own(queued,'bay').some(e=>e.queue?.includes('firebat')))
 const bats=own(queued,'firebat').length,produced=await step(8*HZ+2)
 record('海岸原兵种完成生产并安全落位',own(produced,'firebat').length===bats+1&&own(produced,'firebat').every(e=>coastalWalkable(e,0)))
 await newMap('coastal');await closeGM();await page.keyboard.press('b')
 await page.locator('#hud [data-action="plan:inc:firebat"]:visible').click()
 await page.locator('#hud [data-action="plan:toggle"]:visible').click()
 await page.keyboard.press('Escape')
 const automatic=await step(10),autoCount=own(automatic,'firebat').length
 record('海岸自动方案沿用原调度并实际排队',automatic.plan.enabled&&automatic.plan.targets.firebat===autoCount+1&&own(automatic,'bay').some(e=>e.queue?.includes('firebat')),{plan:automatic.plan,queues:own(automatic,'bay').map(e=>e.queue)})
 const autoProduced=await step(8*HZ+2)
 record('海岸自动生产完成而不重复超目标',own(autoProduced,'firebat').length===autoCount+1&&own(autoProduced,'bay').every(e=>!e.queue?.includes('firebat')))
 await page.keyboard.press('p');const paused=await view();await select('environment-weather','snow');await step(10)
 record('暂停下可换环境而不推进模拟',(await view()).frame.tick===paused.frame.tick&&(await view()).modal==='pause')
 await newMap('coastal');await closeGM();await page.keyboard.press('Enter')
 const wave=[]
 for(let i=0;i<30;i++){
  const v=await step(5*HZ),foes=v.frame.entities.filter(e=>e.team===1&&!D[e.kind].building)
  for(const e of foes){assert.ok(coastalWalkable(e,D[e.kind].r),'Visible AI footprint entered blocked water');wave.push({tick:v.frame.tick,id:e.id,kind:e.kind,x:e.x,y:e.y,order:e.order})}
  if(foes.some(e=>['striker','ranger','firebat'].includes(e.kind)))break
 }
 report.visibleOpponentWave=wave
 record('原AI波次沿新地图抵达玩家视野',wave.some(e=>['striker','ranger','firebat'].includes(e.kind)),wave)
 await newMap('training');await closeGM()
 const back=await view()
 record('可明确新局回到原训练地图',(back.frame.map??'training')==='training'&&back.frame.tick===0&&back.frame.pop===17&&own(back,'hq').length===1)
 record('新局重置自动生产状态与训练目标',!back.plan.enabled&&back.plan.targets.firebat===3)
 await page.goto(entry.href);await page.waitForFunction(()=>document.getElementById('loading').hidden);await paint(page)
 record('正常根入口不暴露测试探针',!(await page.evaluate(()=>Object.hasOwn(window,'trainingProbe'))))
 await select('environment-map','coastal');await page.locator('#environment-map-enter').click()
 await page.waitForFunction(()=>document.getElementById('environment-map-status').textContent.includes('断潮矿湾'))
 record('正常页经GM进入地图仍等待开局',await page.locator('#hud-time').innerText()==='00:00')
 await closeGM();await page.keyboard.press('Enter');await page.waitForFunction(()=>document.getElementById('hud-time').textContent!=='00:00')
 record('正常页海岸地图时钟实际运行',true,{clock:await page.locator('#hud-time').innerText()})
 await select('environment-map','training');await page.locator('#environment-map-enter').click()
 await page.waitForFunction(()=>document.getElementById('environment-map-status').textContent.includes('原训练矿区')&&document.getElementById('hud-time').textContent==='00:00')
 record('正常页可用新局按钮退出海岸地图',true)
 // Match the original environment regression's real image-error path. Failure
 // must release the visual environment without replacing the logical map.
 const creepNoisePrefix='data:image/png;base64,'+(await readFile(new URL('../assets/environment/creep/02/noise.png',import.meta.url))).toString('base64').slice(0,180)
 await page.addInitScript(prefix=>{
  const descriptor=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
  window.__environmentAssetFailures=0
  Object.defineProperty(HTMLImageElement.prototype,'src',{...descriptor,set(value){
   if(String(value).startsWith(prefix)){window.__environmentAssetFailures++;queueMicrotask(()=>this.dispatchEvent(new Event('error')));return}
   descriptor.set.call(this,value)
  }})
 },creepNoisePrefix)
 await page.goto(entry.href+'?test=1&map=coastal')
 await page.waitForFunction(()=>window.trainingProbe?.view()?.frame?.map==='coastal'&&document.getElementById('loading').hidden);await paint(page)
 const fallback=await environment(),fallbackStart=await view()
 record('真实资源失败保留海岸地图白盒',await page.evaluate(()=>window.__environmentAssetFailures)>0&&fallback.scene==='whitebox'&&!!fallback.error&&fallback.map==='coastal'&&fallbackStart.frame.map==='coastal',{environment:fallback})
 await mapPanel()
 record('资源失败后GM仍正确识别海岸地图',await page.locator('#environment-map').inputValue()==='coastal'&&/断潮矿湾/.test(await page.locator('#environment-map-status').innerText()))
 await select('environment-scene','terrain')
 record('失败场景请求仍保留海岸白盒',(await environment()).scene==='whitebox'&&(await environment()).map==='coastal')
 await closeGM();await minimap(coastalToWorld(350,520),'right')
 const fallbackMoved=await step(HZ)
 record('资源失败后海岸原对局仍可移动和运行',fallbackMoved.frame.tick===HZ&&fallbackMoved.playing&&own(fallbackMoved,'firebat').some(e=>distance(e,own(fallbackStart,'firebat').find(b=>b.id===e.id))>10),{tick:fallbackMoved.frame.tick})
 await shot('fallback-coastal-whitebox')
 record('页面没有脚本图形或外部请求错误',errors.length===0,errors)
 report.pass=true
}catch(error){report.pass=false;report.failure={message:error.message,stack:error.stack};await shot('failure').catch(()=>{});throw error}
finally{
 report.buildHashAfter=await buildHash(outdir)
 if(report.buildHashAfter!==report.buildHash){report.pass=false;report.failure??={message:'Offline runtime changed during validation'};process.exitCode=1}
 report.finished=new Date().toISOString()
 await writeFile(new URL('report.json',output),JSON.stringify(report,null,2)+'\n')
 await browser.close()
 console.log(JSON.stringify({pass:report.pass,checks:checks.length,report:fileURLToPath(new URL('report.json',output))}))
}
