// Local map art review. Normal lobby and player orders; only the player
// camera, local visibility and protection are used for inspection.
import {chromium} from 'playwright'
import {desertFerry} from './wc3-desert-ferry.mjs'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'

const plans={
 snow:['(2)glacialthaw',[
  ['strand',2224,5200],['south-mine',3216,4256],['west-ramp',2592,4176],['ice',2048,3120],
  ['west-mine',1328,1472],['steam',1472,848],['north',3040,1024],['crystal',3488,2080],
  ['ice-gate',4944,880],['enemy',4880,1904],['cliff',4848,2752],['east-ramp',4096,3344],
  ['east-mine',4448,4032],['shoal',5008,4576],['return',1456,4816]]],
 desert:['(4)desertstrife',[
  ['south-bank',1776,3504],['south-ramp',2096,3344],['tide',2256,3856],['east-mine',3104,3072],
  ['east-ramp',3280,2272],['oasis',3840,2256],['north-east',3184,1552],['dune',2400,944],
  ['terrace',2096,1520],['west',1088,1472],['west-bank',752,2224],['sandstone',1344,2384],
  ['center',2240,2272],['lowland',1536,2992],['return',1472,3536]]],
 island:['(4)paradiseislands',[
  ['palms',1440,1248],['west-pool',656,2416],['harbor',592,3232],['reef',1296,4720],
  ['south-cove',1520,5168],['south-mine',2816,4672],['ruins',3072,3376],['obelisk',3360,3136],
  ['east-stairs',3520,2976],['enemy',5168,5136],['lagoon',5472,3920],['east-port',5520,2896],
  ['north-east',5056,1408],['falls-east',3808,656],['falls-west',2224,704],['return',896,848]]],
 dungeon:['(8)indigokeeper_s2_v1.2',[
  ['fog',2544,4544],['south',3072,4768],['east',4608,4672],['ice-wall',4384,3904],
  ['obelisk',3680,3504],['lava',2992,3248],['torch',3072,2864],['upper-stairs',3248,2384],
  ['north-east',4512,1536],['fountain',3104,832],['north',3056,1552],['west',1712,1632],
  ['ravine',1536,2976],['mist',1312,3952],['return',1792,4768]]],
 echo:['(2)echoisles',[
  ['forest',1530,1090],['west-shore',1720,2110],['garden',1851,2170],['west-ford',2010,2310],['west-mine',1350,3380],
  ['south',2360,3630],['isthmus',3100,3480],['east-mine',4570,3400],['east-shore',5040,2520],['flowers',5478,2547],
  ['east-base',4550,1300],['north',3780,1100],['east-ford',3690,2340],['center',3020,2210],['northwest',2160,1580],['return',1270,1250]]],
 twisted:['(4)twistedmeadows',[
  ['southwest',2280,5710],['mine',2650,6310],['south',3600,5750],['southeast',5210,5560],
  ['river',5392,4528],['east',6120,4060],['northeast',5440,2670],['north-ford',4768,1792],
  ['north',4060,1840],['enemy',2870,2320],['west-shore',1970,2800],['west-mine',1470,3050],
  ['west',2040,3500],['ruins',1728,4080],['center',3900,3670],['lilies',3813,3285],['west-bank',1650,4550],['return',2130,5130]]],
 ridge:['(2)banditridge',[
  ['north-ramp',2392,2008],['upland',2712,2008],['north-mine',4380,2080],['east-ramp',4104,2776],
  ['east-pass',3784,2776],['south-ramp',3864,4024],['enemy',4590,4600],['south-pass',3544,4024],
  ['lowland',2595,4170],['west-mine',1730,4200],['west-ramp',2056,3256],['west-pass',2360,3368],['return',1680,1680]]],
}
const name=process.argv[2],run=process.argv[3]??String(Date.now())
assert.ok(Object.hasOwn(plans,name)&&/^[\w-]+$/.test(run))
const transportOnly=process.argv.includes('--sc-ferry')
if(transportOnly)assert.equal(name,'desert')
const [file,waypoints]=plans[name]
const input=resolve('map/wc3',name==='dungeon'?'03-官方社区天梯':'02-冰封王座官方',file+'.w3x')
const region=makeLocalRegion(await readWarcraftLayout(await readFile(input)))
const root=resolve('.work',transportOnly?'round7':['snow','desert','island','dungeon'].includes(name)?'round6':'round5',run,name)
await mkdir(resolve(root,'..'),{recursive:true})
await mkdir(root)
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files']})
const page=await browser.newPage({viewport:{width:1360,height:860},reducedMotion:'reduce'})
const errors=[],events=[],walk=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,400));console.error(m.text().slice(0,400))}})
page.setDefaultTimeout(45000)
const take=async id=>{
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  await page.screenshot({path:join(root,id+'.jpg'),quality:93})
}
async function enter(){
 await page.goto(pathToFileURL(resolve('StarCraft3.html')).href+'?menu=1&test=1&backend=webgl')
 await page.locator('#loading').waitFor({state:'hidden'})
 const button=page.locator('[data-ui-nav="versus"].home-hero-btn')
 const intro=page.locator('[data-craft-enter]:visible')
 const boot=page.locator('.home-boot-gate:visible')
 await button.or(boot).or(intro).first().waitFor()
 if(await boot.count())await boot.click()
 else if(await intro.count())await intro.click()
 const prologue=page.locator('[data-phase="intro"] [data-craft-enter]:visible')
 if(await prologue.count()){
   await page.locator('.main-menu-scene-stage[data-ready="true"]').waitFor({state:'attached'})
   await prologue.click()
 }
 const fallback=page.locator('[data-craft-fallback]:visible')
 await button.or(fallback).first().waitFor({timeout:60000})
 if(await fallback.isVisible())await fallback.click()
 const avatar=page.getByText('使用默认形象',{exact:false})
 if(await avatar.isVisible())await avatar.click()
 await button.click()
 await page.locator('.vs-race-switch').waitFor()
 await page.locator('.vs-stage-note').waitFor({state:'hidden'})
 await page.keyboard.press('7')
 await page.waitForFunction(()=>document.querySelector('.vs-identity h2')?.innerText==='暗夜精灵')
 await page.locator('[data-match-rules]').selectOption(name==='desert'&&!transportOnly?'warcraft':'starcraft')
 await page.locator('.vs-edit-slot[data-slot="1-1"]').click()
 const dialog=page.locator('dialog.vs-seat-editor')
 await dialog.getByRole('group',{name:'种族',exact:true}).getByRole('button',{name:'人类',exact:true}).click()
 await dialog.getByRole('group',{name:'电脑策略',exact:true}).getByRole('button',{name:'运营',exact:true}).click()
 await dialog.getByRole('button',{name:'确定',exact:true}).click()
 await page.locator('.vs-room > input[type=file]').setInputFiles(input)
 await page.waitForFunction(s=>document.body.innerText.toLowerCase().includes(s),file.slice(3))
 await page.locator('[data-lobby-cmd=launch-match]').click()
 await page.waitForFunction(()=>window.trainingProbe?.view()?.frame.map==='local',null,{timeout:85000})
 await page.locator('#hud-time:visible').waitFor()
 const start=page.locator('[data-action=start]:visible')
 if(await start.count())await start.first().click()
 if(!transportOnly)for(const cmd of ['power overwhelming','black sheep wall']){
   await page.keyboard.press('Enter')
   const chat=page.locator('.hud-cheat-input:visible')
   await chat.fill(cmd)
   await chat.press('Enter')
   await page.evaluate(()=>window.trainingProbe.step(2))
 }
 return page.evaluate(()=>{
   const p=window.trainingProbe,v=p.view(),f=v.frame
   const a=f.entities.find(e=>e.team===0 && e.kind==='wc3_ewsp'&&!e.unselectable)
   if(!a)throw Error('no scout')
   p.select([a.id])
   return {id:a.id,x:a.x,y:a.y,cheats:f.cheats,kind:a.kind,rules:f.rules}
 })
}
const near=(x,y,p)=>Math.hypot(x-p.x,y-p.y)
function landing(x,y){
 const trees=region.crosscraft.trees.filter(p=>near(x,y,p)<390)
 for(let r=0;r<=340;r+=12)for(let i=0;i<24;i++){
   const p={x:Math.round(x+Math.cos(i*Math.PI/12)*r),y:Math.round(y+Math.sin(i*Math.PI/12)*r)}
   if(region.walkable(p,13)&&!trees.some(q=>near(q.x,q.y,p)<30)&&
    !region.vents.some(q=>near(q.x,q.y,p)<83)&&!region.layout.starts.some(q=>near(q.x,q.y,p)<150))return p
 }
 throw Error('No landing at '+x+','+y)
}
const report={name,events,walk,errors,samples:[]}
async function motion(label){
  const start=await page.evaluate(()=>window.trainingProbe.view().frame.tick)
  for(const delay of [5,9]){
    const tick=await page.evaluate(async n=>{await window.trainingProbe.step(n);return window.trainingProbe.view().frame.tick},delay)
    const frame=label+'-'+(tick-start)
    await take(frame)
    report.samples.push({frame,start,tick})
  }
}
async function save(){await writeFile(join(root,'walk.json'),JSON.stringify(report,null,1))}
try{
 const scout=await enter()
 console.log('scout',scout)
 report.scout=scout
 if(transportOnly){
   assert.equal(scout.rules,'starcraft')
   assert.ok(!scout.cheats?.mapRevealed && !scout.cheats?.godMode)
 }
 const ferry=name==='desert'?await desertFerry(page,scout,report,take,save,transportOnly?'starcraft':'warcraft'):undefined
 let current=ferry?.landed??scout
 let metres=0
 if(!transportOnly)for(const [id,x,y] of waypoints){
   const goal=landing(x,y)
   await page.evaluate(({unit,goal})=>{
     const p=window.trainingProbe
     p.select([unit])
     if(!p.action('move'))throw Error('move unavailable')
     p.target(goal)
   },{unit:scout.id,goal})
   let stuck=0
   for(let j=0;j<32;j++){
     const n=Math.min(44,Math.max(6,Math.ceil(near(goal.x,goal.y,current)/5)))
     const next=await page.evaluate(async ({unit,n})=>{
       const p=window.trainingProbe
       await p.step(n)
       const f=p.view().frame,e=f.entities.find(e=>e.id===unit)
       if(!e)throw Error('scout lost')
       p.focus({x:e.x,y:e.y})
       return {x:Math.round(e.x),y:Math.round(e.y),tick:f.tick,order:e.order,hp:e.hp}
     },{unit:scout.id,n})
     const moved=near(next.x,next.y,current)
     metres+=moved; stuck=moved<3?stuck+1:0;current=next
     const field=region.fieldAt(next.x,next.y)
     walk.push({...next,id,height:Math.round(region.heightAt(next.x,next.y)*10)/10,ramp:field.ramp,walk:field.walk})
     if(near(goal.x,goal.y,next)<22||(next.order==='idle'&&near(goal.x,goal.y,next)<65)||stuck>=3)break
   }
   const error=Math.round(near(goal.x,goal.y,current))
   const event={id,goal,actual:current,error,x,y}
   events.push(event)
   console.log(id,current.tick,current.x,current.y,'remaining',error)
   await page.evaluate(p=>window.trainingProbe.focus(p),{x,y})
   await take(id)
   if((name==='dungeon'&&['torch','fog'].includes(id))||(name==='snow'&&id==='steam')||
     (name==='desert'&&id==='oasis')||(name==='island'&&id==='ruins'))await motion(id)
   // Adjacent shoreline views at the same game tick. Never count a camera
   // target as a waypoint or move the scout via the camera.
   const detail={snow:{crystal:['iceberg',3263,2056],strand:['fish',2127,5661]},
     desert:{'west-bank':['arch',468,2364],dune:['cactus',2232,600]},
     dungeon:{fountain:['north-pool',3072,360],lava:['cracks',2934,3248]},
     island:{'falls-east':['cascade',3750,510],'falls-west':['waterfall',2270,514],'south-cove':['coral',1800,5292]},
     echo:{'west-mine':['coast',1153,4106],center:['reeds',2760,2450]},
     twisted:{north:['whale',2414,1224],river:['river-matched',5390,4680],'west-shore':['cascade',1976,2673]},
     ridge:{'south-ramp':['brazier',3516,4092]}}[name]?.[id]
   if(detail){
     const [view,x,y]=detail
     await page.evaluate(p=>window.trainingProbe.focus(p),{x,y})
     await take(view)
     if(['waterfall','cascade','north-pool','fish'].includes(view))await motion(view)
   }
   await save()
 }
 if(ferry)report.highland=await ferry.returnHome()
 report.distance=Math.round(metres)
 report.rampSamples=walk.filter(p=>p.ramp).length
 console.log('travel',report.distance,'ramps',report.rampSamples,'errors',errors.length)
 await save()
 assert.deepEqual(errors,[])
 if(transportOnly){
   assert.equal(report.ferry.filter(e=>e.id.endsWith('-land')).length,2)
   assert.equal(report.highland.id,scout.id)
 }else assert.ok(events.length===waypoints.length && events.every(e=>e.error<65),'route incomplete')
} catch(e){
 await take('failure').catch(()=>{})
 await save()
 throw e
}finally{await browser.close()}

