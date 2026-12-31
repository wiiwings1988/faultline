// Run from the wc-sc working tree with the local offline game already built.
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {boot} from './boot.mjs'
import {compare} from './compare.mjs'
import {fixture} from './scenario.mjs'
import {makeDrawer} from './draw.mjs'
import {captureStage,install} from './arena.mjs'

const dir=fileURLToPath(new URL('../../../.work/bladestorm-pkfx/',import.meta.url))
const entry=new URL('../../../StarCraft3.html',import.meta.url)
const gpu=!process.argv.includes('--webgl')
const record=process.argv.includes('--record')
const target=join(dir,gpu?'gpu':'gl')
mkdirSync(target,{recursive:true})
const scenario=fixture()
const {born}=scenario
const packet=JSON.parse(readFileSync(join(dir,'local.json')))
const log=[],errors=[],network=[]
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--autoplay-policy=user-gesture-required','--mute-audio']})
try {
  const page=await browser.newPage({viewport:{width:1500,height:960},deviceScaleFactor:1.5})
  await page.route(/^https?:/,route=>{network.push(route.request().url().split('?')[0]);return route.abort()})
  page.on('pageerror',e=>{errors.push(String(e.stack||e).slice(0,800));console.error(errors.at(-1))})
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')log.push(m.text().slice(0,240))})
  await page.addInitScript(captureStage)
  entry.search='?test=1&map=training&scene=terrain&ai=none'+(gpu?'':'&backend=webgl2')
  await page.goto(entry.href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.bladeStage?.args && window.trainingProbe?.view()?.frame?.tick===0,null,{timeout:90000})
  await page.addScriptTag({content:'window.pkboot='+boot.toString()+';window.pkdrawer='+makeDrawer.toString()})
  const info=await page.evaluate(install,{scenario,packet})
  console.log(info)
  const {area}=info
  const clip={x:Math.round(area.x+area.width/2-400),y:Math.round(area.y+area.height/2-225),width:800,height:450}
  const frame=(tick,kind='pkb',fraction=1)=>page.evaluate(([i,k,f])=>window.bladeStage.render(i,k,f),[tick,kind,fraction])
  const recompose=kind=>page.evaluate(k=>window.bladeStage.recompose(k),kind)
  const snap=async file=>{
    if(!file.startsWith('spin-')){
      await page.evaluate(async()=>{
        await window.bladeStage.stage.renderer.backend?.device?.queue?.onSubmittedWorkDone?.()
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      })
    }
    await page.screenshot({path:join(target,file),clip,animations:'allow'})
  }
  const review=[]
  let oldOnly
  for(let i=0;i<=born+170;i++){
    for(let sub=1;sub<=3;sub++){
      const r=await frame(i,'pkb',sub/3)
      if(sub===3)review.push(r)
      if(i===born+34 && sub===3){
        // The GPU can still have the preceding pose queued. Capture the
        // PKB pass after the two controls have completed on this pose.
        await recompose('none')
        const control=await recompose('none')
        await snap('none.png')
        const old=await recompose('old')
        await snap('old.png')
        const back=await recompose('pkb')
        await snap('pkb.png')
        assert.deepEqual(back.counts,r.counts)
        assert.equal(control.oldCalls,r.oldCalls)
        assert.equal(old.oldCalls,r.oldCalls+1)
        oldOnly=old.oldCalls
        assert.equal(back.oldCalls,oldOnly)
      }
      if(record && i>=born-6){
        const num=(i-born+6)*3+sub-1
        await snap('spin-'+String(num).padStart(3,'0')+'.png')
      }
      if(sub===3 && [born-1,born+7,born+82,born+126,born+148,born+162].includes(i))await snap('tick-'+i+'.png')
      if(i===born+64 && sub===3){
        const a=await frame(i)
        const b=await frame(i)
        assert.deepEqual(a,b,'paused effect changed')
      }
    }
  }
  const costs=await page.evaluate(()=>window.bladeStage.costs)
  const parity=await page.evaluate(compare,readFileSync(join(dir,'native.bin')).toString('base64'))
  console.log(parity)
  const result={info,review,costs,parity,errors,network,engine:browser.version()}
  writeFileSync(join(target,'scene.json'),JSON.stringify(result,null,2))
  assert.ok(review[born+34].clip?.toLowerCase()==='attack walk stand spin 1')
  assert.ok(review[born+34].own && review[born+34].counts.every(n=>n>0))
  assert.ok(review.every(r=>r.oldCalls===(r.tick<=born+34?0:oldOnly)),'old blades overlapped')
  assert.ok(review[born+125].xyz[0]-review[born].xyz[0]>80 && review[born+125].mean[1]>3.5,'did not follow movement')
  assert.equal(info.backend,gpu?'webgpu':'webgl2')
  assert.equal(network.length,0)
  assert.equal(info.summary,readFileSync(join(dir,'native.txt'),'utf8'))
  assert.ok(review.slice(0,born).every(r=>r.counts.every(n=>n===0)))
  assert.ok(review.at(-1).counts.every(n=>n===0))
  assert.equal(errors.length,0)
  console.log('DONE',info.backend,review[born+82],review.at(-1),network.length)
} finally {
  writeFileSync(join(target,'console.json'),JSON.stringify({log,errors,network},null,2))
  await browser.close()
}
