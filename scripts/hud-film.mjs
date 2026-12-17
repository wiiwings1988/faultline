// Reproduce the dispatch review on the offline training page. No state or DOM patches.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'

const dir='.work/hud19/film'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({args:['--single-process','--use-angle=swiftshader-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({viewport:{width:1600,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(pathToFileURL('out/Faultline-Training-01.html').href+'?test=1')
  await page.waitForFunction(()=>window.trainingProbe?.view()&&document.getElementById('loading').hidden&&
    document.querySelector('.housing').width>400&&document.querySelector('.radio canvas').getContext('2d').getImageData(65,65,1,1).data[3]===255)
  const press=k=>page.keyboard.press(k)
  const click=async action=>{
    await page.locator('[data-action="'+action+'"]:visible').click()
    await page.mouse.move(130,210)
  }
  const paint=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
  let n=0
  async function shot(count,stride=1) {
    for(let i=0;i<count;i++) {
      await page.evaluate(s=>window.trainingProbe.step(s),stride)
      await paint()
      await writeFile(dir+'/'+String(n++).padStart(4,'0')+'.jpg',await page.screenshot({type:'jpeg',quality:94}))
    }
  }
  await press('Enter')
  await shot(24)
  await press('b')
  await shot(18)
  await click('plan:inc:firebat')
  await shot(12)
  await click('plan:priority:firebat')
  await shot(12)
  await click('plan:toggle')
  await shot(34,2)
  await press('Escape')
  await shot(20,2)
  await page.keyboard.down('b')
  await press('2')
  await press('q')
  await shot(30,2)
  await page.keyboard.up('b')
  await press('F1')
  await shot(25)
  assert.equal(await page.evaluate(()=>window.trainingProbe.view().selection.filter(e=>e.kind==='firebat').length),4)
  await press('b')
  await shot(35)
  await press('Escape')
  await shot(22)
  assert.deepEqual(errors,[])
  const path='out/Faultline-Training-HUD-19.mp4'
  execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','20','-i',dir+'/%04d.jpg','-frames:v',String(n),
    '-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',path])
  console.log(path,n,'frames at 20 fps, 2x during production')
}finally{await browser.close()}
