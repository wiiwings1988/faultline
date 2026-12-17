// Optional review clip. Only the worker clock is controlled; use the normal keyboard and mouse.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const output='.work/film'
await mkdir(output,{recursive:true})
const b=await chromium.launch({args:['--single-process','--enable-unsafe-swiftshader','--use-angle=swiftshader-webgl','--ignore-gpu-blocklist']})
try {
  const p=await b.newPage({viewport:{width:1280,height:800}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(pathToFileURL('out/Faultline-Training-01.html').href+'?test=1')
  await p.waitForFunction(()=>window.trainingProbe?.view() && !document.querySelector('#hud-time')?.hidden && document.querySelector('#loading').hidden)
  const key=k=>p.keyboard.press(k)
  const point=(x,y)=>p.evaluate(([x,y])=>window.trainingProbe.project(x,y),[x,y])
  const click=async(x,y,button='left')=>{
    const screen=await point(x,y)
    await p.mouse.click(screen.x,screen.y,{button})
  }
  const advance=n=>p.evaluate(n=>window.trainingProbe.step(n),n)
  const tick=()=>p.evaluate(()=>window.trainingProbe.view().frame.tick)
  let n=0
  async function frames(count,step=1){
    for(let j=0;j<count;j++){
      if(step)await advance(step)
      await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
      const jpeg=await p.screenshot({type:'jpeg',quality:95})
      await writeFile(output+'/'+String(n++).padStart(4,'0')+'.jpg',jpeg)
    }
  }
  await key('Enter')
  await frames(15)
  await key('F3')
  await key('q')
  const site=await point(540,1310)
  await p.mouse.move(site.x,site.y)
  await frames(9)
  await click(540,1310)
  await frames(14,3)
  await key('F4')
  await key('e')
  await frames(32,6)
  const units=await p.evaluate(()=>window.trainingProbe.view().frame.entities.filter(e=>e.firebat))
  assert.equal(units.length,4)
  await key('F1')
  await frames(10)
  await advance(20*80-await tick())
  await key('F1')
  const focus=await point(930,1030)
  await p.mouse.move(focus.x,focus.y)
  for(let i=0;i<3;i++)await p.mouse.wheel(0,-130)
  await frames(12)
  await key('q')
  const aim=await point(1020,1080)
  await p.mouse.move(aim.x,aim.y)
  await frames(10)
  await click(1020,1080)
  await frames(23)
  assert.equal(await p.evaluate(()=>window.trainingProbe.view().selection.filter(e=>e.firebat?.mode==='push').length),4)
  await click(920,1010,'right')
  await frames(35)
  await key('s')
  await frames(63)
  await frames(36)
  assert.ok(await p.evaluate(()=>window.trainingProbe.view().selection.some(e=>e.firebat?.mode==='vent')))
  assert.deepEqual(errors,[])
  console.log('Frames',n,'Final tick',await tick())
  execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','20','-i',output+'/%04d.jpg','-frames:v',String(n),'-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-movflags','+faststart','out/Faultline-Training-01.mp4'])
} finally {await b.close()}
