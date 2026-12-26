// Producer-initiated live regression. Never step the simulation manually:
// the HUD clock has to keep advancing after the actual style change.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {revealGM} from './gm-entry.mjs'

const root=new URL('../StarCraft3.html',import.meta.url)
const output=new URL('../.work/freeze-industrial/verified/',import.meta.url)
await mkdir(output,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
const report={browser:browser.version(),samples:[],errors:[]}

async function run(name,query,direct){
  const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1})
  page.setDefaultTimeout(15000)
  const failures=[]
  const fail=error=>{
    failures.push(error)
    report.errors.push({name,error})
  }
  page.on('pageerror',error=>fail(error.stack??error.message))
  page.on('crash',()=>fail('Page crashed'))
  page.on('console',msg=>{
    if(msg.type()==='error'||/validation error|invalid shader|uncaptured error/i.test(msg.text()))fail(msg.text().slice(0,1800))
  })
  const clock=()=>page.locator('#hud-time').textContent()
  const picker=page.locator('#environment-scene')
  async function check(label){
    assert.deepEqual(failures,[])
    const before=await clock()
    assert.match(before,/^\d+:\d\d$/)
    await page.waitForFunction(t=>document.querySelector('#hud-time')?.textContent!==t,before,{timeout:8000})
    const after=await clock()
    const style=await picker.inputValue()
    const measured=await page.evaluate(()=>window.stormSwitchTiming?.())
    const sample={name,label,style,before,after,measured}
    report.samples.push(sample)
    console.log(JSON.stringify(sample))
    assert.equal(await page.locator('#environment-map').inputValue(),'storm')
    assert.equal(await page.locator('#environment-scene-status').getAttribute('data-error')==='true',false)
    assert.deepEqual(failures,[])
  }
  async function shot(label){
    const bytes=await page.screenshot()
    await writeFile(new URL(name+'-'+label+'.png',output),bytes)
    return bytes
  }
  async function choose(style,label){
    await page.evaluate(()=>window.stormSwitchBegin())
    await picker.selectOption(style)
    await page.waitForFunction(()=>!document.querySelector('#environment-scene').disabled)
    assert.equal(await picker.inputValue(),style)
    await check(label)
  }
  try{
    await page.addInitScript(()=>{
      let start=0,last=0,frames=0,maxGap=0
      window.stormSwitchBegin=()=>{start=performance.now();frames=maxGap=0;last=start}
      window.stormSwitchTiming=()=>({frames,maxGap:Math.round(maxGap),elapsed:Math.round(performance.now()-start)})
      function sample(now){
        if(now>=start){frames++;maxGap=Math.max(maxGap,now-last);last=now}
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await page.goto(root.href+query,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>{
      const overlay=document.querySelector('#battle-loader-overlay')
      return document.querySelector('#loading')?.hidden&&document.querySelector('#gm-panel')&&(!overlay||overlay.hidden)
    },null,{timeout:90000})
    if(await page.locator('#hud [data-action="start"]').isVisible())await page.keyboard.press('Enter')
    if(direct){
      await page.locator('#storm-foundry-actions').waitFor({state:'visible'})
      assert.equal(await picker.inputValue(),'road')
      await page.evaluate(()=>window.stormSwitchBegin())
      await check('direct')
      await shot('arrival')
      await page.click('#storm-foundry-compare')
      await page.waitForFunction(()=>document.querySelector('#storm-foundry-compare').textContent==='显示试点')
      await page.click('#storm-foundry-compare')
      await page.waitForFunction(()=>document.querySelector('#storm-foundry-compare').textContent==='对照原厂')
    }else{
      await revealGM(page)
      if(!await page.locator('#gm-panel').isVisible())await page.click('#gm-toggle')
      await choose('terrain','base')
      await choose('road','first switch')
      await shot('industrial')
      await page.selectOption('#environment-weather','rain')
      await check('rain transition')
      await page.click('#environment-scene-focus')
      await page.waitForFunction(()=>document.querySelector('#environment-scene-focus').textContent==='返回原视角')
      await check('foundry focus')
      await choose('terrain','return')
      await choose('road','second switch')
      await page.click('#gm-close')
    }
    const near=await shot('near')
    await page.mouse.move(800,500)
    for(let i=0;i<4;i++)await page.mouse.wheel(0,350)
    await check('zoom')
    assert.notDeepEqual(await shot('wide'),near)
  }catch(error){
    fail(String(error))
    await page.screenshot({timeout:3000}).then(b=>writeFile(new URL(name+'-failure.png',output),b)).catch(e=>fail(String(e)))
    throw error
  }finally{await page.close()}
}

try{
  await run('switch','?map=storm&scenario=sc2&ai=none&direct=1&weather=wind',false)
  await run('direct','?scene=storm-foundry',true)
  await run('rain','?scene=storm-foundry&weather=rain',true)
  assert.deepEqual(report.errors,[])
}finally{
  await browser.close()
  await writeFile(new URL('report.json',output),JSON.stringify(report,null,2)+'\n')
}
