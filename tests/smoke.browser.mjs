// npm run smoke — use the offline build, real inputs and the existing worker clock.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {buildHash} from '../scripts/build-hash.mjs'
import {launchBattleBrowser} from './battle-browser.mjs'

const start = performance.now()
const root = '.work/smoke'
mkdirSync(root, {recursive:true})
const output = mkdtempSync(join(root, 'run-'))
const html = join(output, 'Faultline-Training-01.html')
const logFile = join(output, 'smoke.log')
const hz = 20
const elapsed = () => ((performance.now()-start)/1000).toFixed(2)+'s'
function log(message) {
  const line = '['+elapsed()+'] '+message
  appendFileSync(logFile, line+'\n')
  console.log(line)
}

let browser, page, current
const errors = []
function problem(message) {
  errors.push(message.slice(0,1000))
  log(current+' · '+errors.at(-1))
}
function monitor() {
  page.on('pageerror', error => problem('pageerror '+error.stack))
  page.on('crash', () => problem('Chromium page crashed'))
  page.on('console', message => {
    if (message.type()==='error' || /WebGL: INVALID|GL_INVALID|shader error|THREE.WebGLProgram/.test(message.text()))
      problem('console '+message.text())
  })
  page.on('requestfailed', r => problem('requestfailed '+r.failure()?.errorText+' '+r.url()))
  page.on('response', r => { if (r.status()>=400) problem('HTTP '+r.status()+' '+r.url()) })
  page.on('request', r => { if (/^https?:/.test(r.url())) problem('离线页请求外部资源 '+r.url()) })
  // Broken embedded data URLs may have no network request.
  return page.addInitScript(() => {
    window.addEventListener('error', event => {
      const target = event.target
      if (target instanceof Element)
        console.error('资源加载失败', target.tagName, (target.currentSrc || target.src || target.href || '').slice(0,120))
    }, true)
  })
}

async function check(name, action) {
  current = name
  log('开始 '+name)
  // A lost Worker reply can leave page.evaluate pending beyond Playwright's default timeout.
  let timer
  try {
    const timeout = new Promise((_,reject) => {
      timer = setTimeout(() => reject(new Error(name+' 超时')), 20000)
    })
    const evidence = await Promise.race([action(), timeout])
    assert.deepEqual(errors, [], '浏览器或资源错误')
    log('通过 '+name+' '+JSON.stringify(evidence))
  } finally {
    clearTimeout(timer)
  }
}

const view = () => page.evaluate(() => window.trainingProbe.view())
const advance = ticks => page.evaluate(async n => {
  await window.trainingProbe.step(n)
  return window.trainingProbe.view()
}, ticks)
const own = (state,kind) => state.frame.entities.filter(e => e.team===0 && e.kind===kind)
const ids = state => state.selection.map(e => e.id)
async function click(x,y,button='left',height=0) {
  const p = await page.evaluate(args => window.trainingProbe.project(...args), [x,y,height])
  await page.mouse.click(p.x,p.y,{button})
}
async function startMatch(search){
  await page.goto(pathToFileURL(html).href+search)
  await page.locator('[data-action="start"]').waitFor({state:'visible'})
  const gate = page.locator('[data-boot-gate="locked"] .home-boot-gate')
  if (await gate.isVisible()) {
    await page.keyboard.press('Enter')
    await page.locator('.home-boot-gate').waitFor({state:'detached'})
  }
  await page.locator('[data-action="start"]').click()
  assert.equal(await page.evaluate(() => 'trainingProbe' in window),false)
  await page.waitForFunction(() => {
    const time = document.querySelector('#hud-time')?.innerText ?? ''
    return /^\d\d:\d\d$/.test(time) && time!=='00:00'
  })
}
async function battlefield(name) {
  const arena = page.locator('#arena')
  assert.ok(await arena.evaluate(canvas => {
    const gl = canvas.getContext('webgl2')
    return gl && !gl.isContextLost() && gl.drawingBufferWidth>400 && gl.drawingBufferHeight>300
  }), 'WebGL 2 战场无效')
  const png = await arena.screenshot({path:join(output,name+'.png')})
  const {createCanvas,loadImage} = await import('@napi-rs/canvas')
  const ctx = createCanvas(128,64).getContext('2d')
  ctx.drawImage(await loadImage(png),0,0,128,64)
  const pixels = ctx.getImageData(0,0,128,64).data
  const samples = []
  let sum=0, squares=0
  for (let i=0;i<pixels.length;i+=4) {
    const light = (pixels[i]+pixels[i+1]+pixels[i+2])/3
    samples.push(light)
    sum += light
    squares += light*light
  }
  // A solid white canvas can still show high contrast from the overlaid HUD alone.
  samples.sort((a,b) => a-b)
  const mean = sum/samples.length
  const contrast = Math.sqrt(squares/samples.length-mean*mean)
  const spread = samples[Math.floor(.8*samples.length)]-samples[Math.floor(.2*samples.length)]
  const stats = {mean:Math.round(mean),contrast:Math.round(contrast),spread:Math.round(spread)}
  assert.ok(mean>80 && contrast>15 && spread>30,'白盒战场黑屏或单色 '+JSON.stringify(stats))
  return stats
}

async function verifyWhitebox() {
  // The existing absolute luminance gate was calibrated on the coordinate
  // whitebox. The default terrain match has its own live clock check.
  await check('从主菜单检查正式白盒战场',async()=>{
    await startMatch('?backend=webgl&menu=1&scene=whitebox')
    return {chromium:browser.version(),clock:await page.locator('#hud-time').innerText(),...await battlefield('live')}
  })
  let opening
  await check('打开默认白盒', async () => {
    await page.goto(pathToFileURL(html).href+'?test=1&backend=webgl')
    await page.waitForFunction(() => window.trainingProbe?.view()?.frame.tick===0 && document.getElementById('loading').hidden)
    const environment = await page.evaluate(() => window.trainingProbe.environment())
    assert.equal(environment.scene,'whitebox')
    assert.ok(!environment.error, environment.error)
    opening = await view()
    return {scene:environment.scene}
  })
  await check('首帧非黑屏', () => battlefield('opening'))

  const bats = own(opening,'firebat')
  const bat = bats[0]
  await check('点选一名火蝠', async () => {
    assert.equal(opening.scenario,'training')
    assert.equal(bats.length,3)
    assert.equal(opening.playing,false)
    await click(bat.x,bat.y,'left',18)
    assert.deepEqual(ids(await view()),[bat.id])
    return {selected:bat.id}
  })
  await check('开局并右键移动', async () => {
    await page.keyboard.press('Enter')
    await click(1040,bat.y,'right')
    const moved = await advance(hz)
    const unit = own(moved,'firebat').find(e => e.id===bat.id)
    assert.equal(moved.frame.tick,hz)
    assert.ok(unit.x>bat.x+25,'选中的火蝠未向右移动')
    return {from:bat.x,to:unit.x}
  })
  await check('Q 后左键施放平推', async () => {
    await page.keyboard.press('q')
    assert.equal((await view()).mode,'push')
    await click(1040,1140)
    const unit = own(await advance(2),'firebat').find(e => e.id===bat.id)
    assert.equal(unit.firebat.mode,'push')
    assert.ok(unit.firing && unit.firebat.heat>0,'未进入喷射升温状态')
    return {mode:unit.firebat.mode,heat:unit.firebat.heat}
  })
  await check('铸造厂生产火蝠', async () => {
    await page.keyboard.press('F4')
    await page.locator('[data-action="train:firebat"]').click()
    const queued = await advance(1)
    assert.deepEqual(own(queued,'bay')[0].queue,['firebat'])
    assert.equal(queued.frame.pop,opening.frame.pop+2)
    const done = await advance(8*hz)
    assert.deepEqual(own(done,'bay')[0].queue,[])
    assert.equal(own(done,'firebat').length,4)
    return {queue:own(queued,'bay')[0].queue,firebats:own(done,'firebat').length}
  })
  await check('暂停和继续', async () => {
    await page.keyboard.press('p')
    const paused = await view()
    assert.equal(paused.modal,'pause')
    assert.equal((await advance(hz)).frame.tick,paused.frame.tick)
    await page.keyboard.press('p')
    const resumed = await advance(1)
    assert.equal(resumed.frame.tick,paused.frame.tick+1)
    return {paused:paused.frame.tick,resumed:resumed.frame.tick}
  })
  await check('点击重开并复核首帧', async () => {
    await page.locator('#hud [data-action="battle-menu"]').click()
    await page.locator('[data-action="restart"]').click()
    await page.waitForFunction(() => window.trainingProbe.view().frame.tick===0)
    const fresh = await view()
    assert.equal(fresh.playing,false)
    assert.deepEqual(fresh.frame,opening.frame)
    assert.deepEqual(ids(fresh),ids(opening))
    return {tick:fresh.frame.tick,...await battlefield('restart')}
  })
}

try {
  log('日志 '+logFile+' · Node '+process.version)
  const build = process.env.npm_execpath ? [process.env.npm_execpath,'run','build'] : ['build.mjs']
  const run = promisify(execFile)
  const compile = async () => (await run(process.execPath,build, {
    env:{...process.env,FAULTLINE_OUT_DIR:output}, encoding:'utf8',timeout:20000,
  })).stdout.trim()
  await check('构建离线页',compile)
  const initialBuild = await buildHash(output)
  await check('启动正式页并检查实时时钟',async()=>{
    const {chromium} = await import('playwright')
    browser = await launchBattleBrowser(chromium,{timeout:12000})
    page = await browser.newPage({viewport:{width:1280,height:800}})
    page.setDefaultTimeout(10000)
    await monitor()
    await startMatch('')
    const clock=await page.locator('#hud-time').innerText()
    await page.waitForFunction(t => {
      const time=document.querySelector('#hud-time')?.innerText
      return /^\d\d:\d\d$/.test(time) && time>t
    },clock)
    assert.ok(await page.locator('#arena').evaluate(c => c.width>400 && c.height>300))
    await page.locator('#arena').screenshot({path:join(output,'default-match.png')})
    return {chromium:browser.version(),clock,advanced:await page.locator('#hud-time').innerText()}
  })
  // The default map needs the renderer for the initial shader compilation.
  // Only overlap the lighter whitebox scene with the no-op rebuild, then
  // join both paths before final hash verification or cleanup.
  const checkRebuild = async()=>{
    assert.deepEqual(readFileSync(html),readFileSync('src/index.html'))
    const files=[html,...['start.js','main.js','platform/worker.js','presentation/hud/index.js',
      'presentation/stage/environment/index.js','presentation/models/firebat/march.js']
      .map(f=>join(output,'runtime',f))]
    const revisions=()=>files.map(f=>statSync(f,{bigint:true}).mtimeNs)
    const before=revisions()
    await compile()
    assert.deepEqual(revisions(),before)
    assert.equal(await buildHash(output),initialBuild)
    return {files:files.length}
  }
  const repeatBuild=check('入口只启动模块，重复构建不重写',checkRebuild)
  const [repeat,openingPage]=await Promise.allSettled([repeatBuild,verifyWhitebox()])
  if(repeat.status==='rejected'){
    current='入口只启动模块，重复构建不重写'
    if(openingPage.status==='rejected')log('战场交互也未通过 '+openingPage.reason.stack)
    throw repeat.reason
  }
  if(openingPage.status==='rejected')throw openingPage.reason
  await check('入口与运行模块保持一致', async () => {
    const digest = await buildHash(output)
    assert.equal(digest,initialBuild,'Offline build changed during smoke checks')
    return {buildHash:digest}
  })
  unlinkSync(html)
  rmSync(join(output,'runtime'),{recursive:true})
} catch (error) {
  process.exitCode = 1
  log('失败 '+current+'\n'+error.stack)
  if (page && !page.isClosed()) {
    const path = join(output,'failure.png')
    try {
      await page.screenshot({path,timeout:4000})
      log('失败截图 '+path)
    } catch (capture) {
      log('无法截图 '+capture.message)
    }
  } else log('没有可截图的浏览器页面')
} finally {
  await browser?.close()
  if (errors.length) process.exitCode = 1
  log((process.exitCode ? 'FAIL '+current : 'PASS')+' · '+logFile)
}
