// Run after npm run build. Only the existing worker clock is controlled by the test hook.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {revealGM} from './gm-entry.mjs'

const browser=await chromium.launch({args:['--single-process','--use-angle=swiftshader-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']})
const dir='.work/hud19'
await mkdir(dir,{recursive:true})
const page=await browser.newPage({viewport:{width:1600,height:900}})
page.setDefaultTimeout(10000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
const paint=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
const view=()=>page.evaluate(()=>window.trainingProbe.view())
const key=k=>page.keyboard.press(k)
const button=(id,scope='#hud')=>page.locator(scope+' [data-action="'+id+'"]:visible').click()
const step=async ticks=>{
  await page.evaluate(n=>window.trainingProbe.step(n),ticks)
  await paint()
  return view()
}
const own=(v,k)=>v.frame.entities.filter(e=>e.kind===k&&e.team===0)
const ids=v=>v.selection.map(e=>e.id)
const shot=async name=>{
  await page.mouse.move(34,161)
  await paint()
  await page.screenshot({path:dir+'/'+name+'.png'})
}
const point=async(x,y,h=0,button='left')=>{
  const p=await page.evaluate(a=>window.trainingProbe.project(...a),[x,y,h])
  await page.mouse.click(p.x,p.y,{button})
}
const radio=()=>page.locator('.radio canvas').evaluate(c=>c.toDataURL())
// Read rendered pixels, not layout state. In the opening column all three
// helmets face +X (0.312 model metres forward), with pack rims above them.
async function checkOpeningBars(){
  const bars=await page.locator('#labels').evaluate(canvas=>{
    const r=canvas.getBoundingClientRect(),sx=canvas.width/r.width,sy=canvas.height/r.height
    const g=canvas.getContext('2d'),probe=window.trainingProbe
    const scale=probe.project(901,1140).x-probe.project(900,1140).x
    return probe.view().selection.map(e=>{
      const head=probe.project(e.x+.312*13,e.y)
      const x=Math.round((head.x-r.left)*sx)
      const top=(head.y-r.top-36*scale)*sy
      // Locate the actual bottom border before sampling the coloured row.
      // A fixed offset can land on the black rim after pixel snapping.
      const bottom=Math.round(top-(3+Math.max(2,1.65*scale))*sy)
      let y=bottom+3
      while(y>=bottom-3 && !g.getImageData(x,y,1,1).data[3]) y--
      const row=g.getImageData(0,y-2,canvas.width,1).data
      let left=Infinity,right=-1,cells=0,on=false
      for(let i=0;i<canvas.width;i++){
        if(row[4*i+3]){left=Math.min(left,i);right=i}
        const green=row[4*i+1]>120 && row[4*i+1]>row[4*i]*1.5
        if(green&&!on) cells++
        on=green
      }
      return {id:e.id,cells,offset:Math.abs((left+right+1)/2-x)/sx,vertical:Math.abs(y+1-bottom)}
    })
  })
  assert.equal(bars.length,3)
  for(const bar of bars) assert.ok(bar.offset<=2 && bar.vertical<=2 && bar.cells>=4,JSON.stringify(bar))
}
async function layout(name) {
  await paint()
  const broken=await page.evaluate(()=>{
    const issues=[]
    for (const b of document.querySelectorAll('#hud button,#minimap')) {
      const r=b.getBoundingClientRect()
      if (!r.width||!r.height) continue
      if (r.x<-1||r.y<-1||r.right>innerWidth+1||r.bottom>innerHeight+1) issues.push(b.dataset.action+' outside viewport')
      if (!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) issues.push(b.dataset.action+' obscured')
    }
    const panel=document.querySelector('.factory-panel').getBoundingClientRect()
    const weather=document.querySelector('#environment-controls').getBoundingClientRect()
    if (panel.width&&panel.left<weather.right) issues.push('overlapping panels')
    return issues
  })
  assert.deepEqual(broken,[],name)
  await shot(name)
}
try{
  await page.goto(pathToFileURL('out/Faultline-Training-01.html').href+'?test=1')
  await page.waitForFunction(()=>window.trainingProbe?.view()&&document.getElementById('loading').hidden)
  await page.waitForFunction(()=>document.querySelector('.housing').width>400&&document.querySelector('.radio canvas').getContext('2d').getImageData(65,65,1,1).data[3]===255)
  const opening=await view()
  for (const [width,height] of [[1600,900],[1280,800],[1024,768],[800,600],[1920,1080]]) {
    await page.setViewportSize({width,height})
    await layout('combat-'+width)
    await checkOpeningBars()
    await button('production','.hud-actions')
    await layout('production-'+width)
    await button('group:2','.factory-panel')
    assert.equal((await view()).production.tab,'hq')
    await button('group:4','.factory-dock')
    assert.equal((await view()).production.tab,'turret')
    await button('production','.factory-panel')
    assert.deepEqual(ids(await view()),ids(opening))
    console.log('PASS',width,height,'combat, production, tab targets, close')
  }
  await page.setViewportSize({width:1600,height:900})
  await paint()
  const bat=own(opening,'firebat')[0]
  await point(bat.x,bat.y,18)
  assert.deepEqual(ids(await view()),[bat.id])
  await key('Control+2')
  await button('push')
  assert.equal((await view()).mode,'push')
  await key('b')
  assert.equal((await view()).mode,'')
  await key('2')
  assert.equal((await view()).production.tab,'hq')
  await key('q')
  const queued=await step(1)
  assert.deepEqual(own(queued,'hq')[0].queue,['worker'])
  assert.deepEqual(ids(queued),[bat.id])
  await key('x')
  assert.deepEqual(own(await step(1),'hq')[0].queue,[])
  await key('1')
  await key('w')
  const rejected=await step(1)
  assert.deepEqual(own(rejected,'bay')[0].queue,[])
  assert.match(rejected.message,/供能塔/)
  await button('production:train:firebat','.factory-panel')
  const train=await step(24)
  assert.deepEqual(own(train,'bay')[0].queue,['firebat'])
  assert.equal(train.frame.pop,opening.frame.pop+2)
  assert.match(await page.locator('.facility small').innerText(),/^1[0-9]%$/)
  await shot('live-queue')
  await button('production:cancel','.factory-panel')
  assert.deepEqual(own(await step(1),'bay')[0].queue,[])
  await button('production:train:firebat','.factory-dock')
  assert.equal(own(await step(161),'firebat').length,4)
  await key('p')
  const t=(await view()).frame.tick
  assert.equal((await step(10)).frame.tick,t)
  await key('p')
  assert.equal((await view()).production.tab,'bay')
  await key('Escape')
  assert.deepEqual(ids(await view()),[bat.id])
  await button('army')
  await key('2')
  assert.deepEqual(ids(await view()),[bat.id])
  const first=await radio()
  await key('q')
  await point(1040,1140)
  const hot=await step(25)
  assert.equal(hot.selection[0].firebat.mode,'push')
  assert.ok(hot.selection[0].firebat.heat>0)
  assert.notEqual(await radio(),first)
  await shot('push')
  await key('p')
  await paint()
  const frozen=await radio()
  await step(100)
  assert.equal(await radio(),frozen)
  await key('p')
  await key('q')
  await step(2)
  await key('b')
  await key('3')
  await button('production:build:relay','.factory-panel')
  assert.equal((await view()).mode,'build:relay')
  await point(540,1310)
  assert.equal(own(await step(1),'relay').length,1)
  await button('battle-menu')
  await button('restart')
  await page.waitForFunction(()=>window.trainingProbe.view().frame.tick===0)
  assert.deepEqual((await view()).frame,opening.frame)
  await key('b')
  await revealGM(page)
  if(await page.locator('#gm-toggle').getAttribute('aria-expanded')!=='true')await page.locator('#gm-toggle').click()
  await page.selectOption('#environment-scene','terrain')
  await page.locator('#environment-scene').blur()
  await page.locator('#gm-close').click()
  await page.locator('#gm-toggle').blur()
  assert.equal(await page.evaluate(()=>window.trainingProbe.environment().scene),'terrain')
  assert.deepEqual((await view()).frame,opening.frame)
  await shot('terrain-production')
  await key('Escape')
  await shot('terrain-combat')
  assert.deepEqual(errors,[])
  console.log('PASS field picking, groups, shortcuts, queue and refund, invalid product, panel pause, push, portraits, build, restart and terrain')
}catch(err){
  await page.screenshot({path:dir+'/failed.png'})
  console.error(errors)
  throw err
}finally{await browser.close()}
