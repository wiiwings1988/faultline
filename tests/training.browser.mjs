// Run after the offline build with Playwright Chromium installed.
// Inputs always go through the real HUD, keyboard or pointer. In the first
// match only the worker clock advances on request; the second runs live.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {HZ} from '../src/domain/shared.ts'
import {buildHash} from '../scripts/build-hash.mjs'

const entry = new URL('../out/Faultline-Training-01.html', import.meta.url)
const directory = fileURLToPath(new URL('.',entry))
const output = new URL('../.work/browser3/', import.meta.url)
const own = (state, kind) => state.frame.entities.filter(e => e.team === 0 && e.kind === kind)
const ids = state => state.selection.map(e => e.id).sort((a,b) => a-b)

class TrainingPage {
  constructor(page) {
    this.page = page
    this.errors = []
    this.arena = page.locator('#arena')
    page.on('pageerror', error => this.errors.push(error.message))
    page.on('console', m => { if (m.type() === 'error') this.errors.push(m.text().slice(0,500)) })
    page.on('request', r => {
      if (/^https?:/.test(r.url())) this.errors.push('Unexpected remote request ' + r.url())
    })
  }

  async open(manual) {
    await this.page.goto(entry.href + (manual ? '?test=1' : ''))
    await this.page.locator('#hud-time').waitFor()
    if (manual) await this.page.waitForFunction(() => window.trainingProbe?.view()?.frame?.tick === 0)
    else assert.equal(await this.page.evaluate(() => 'trainingProbe' in window), false)
    assert.ok(await this.arena.evaluate(c => {
      const gl = c.getContext('webgl2')
      return gl && !gl.isContextLost() && gl.drawingBufferWidth > 400 && gl.drawingBufferHeight > 300
    }), 'A working WebGL 2 battlefield is required')
  }

  view() { return this.page.evaluate(() => window.trainingProbe.view()) }
  key(key) { return this.page.keyboard.press(key) }
  button(id) { return this.page.locator('[data-action="' + id + '"]:visible').first().click() }
  async step(n) {
    await this.page.evaluate(ticks => window.trainingProbe.step(ticks), n)
    return this.view()
  }
  async point(x, y, height=0) {
    const p = await this.page.evaluate(a => window.trainingProbe.project(...a), [x, y, height])
    const b = await this.arena.boundingBox()
    assert.ok(p.x > b.x && p.y > b.y && p.x < b.x+b.width && p.y < b.y+b.height,
      'Test target lies outside the arena: ' + JSON.stringify({x,y,p,b}))
    return [p.x,p.y]
  }
  async click(x, y, button='left', h=0) {
    await this.page.mouse.click(...await this.point(x,y,h), {button})
  }
  async shot(name) {
    // Let the worker reply reach the next drawing pass, even when paused.
    await this.page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    return this.page.screenshot({path:fileURLToPath(new URL(name+'.jpg', output)),quality:92})
  }

  async light(name) {
    // Check the composited browser image. A valid GL context can still draw a blank field.
    const bytes = await this.shot(name)
    return this.arena.evaluate(async (canvas, jpeg) => {
      const rect = canvas.getBoundingClientRect()
      const image = new Image()
      image.src = 'data:image/jpeg;base64,' + jpeg
      await image.decode()
      const ctx = new OffscreenCanvas(64,32).getContext('2d')
      ctx.drawImage(image,rect.x,rect.y,rect.width,rect.height,0,0,64,32)
      const rgb = ctx.getImageData(0,0,64,32).data
      const samples = []
      for (let i=0; i<rgb.length; i+=4) samples.push((rgb[i]+rgb[i+1]+rgb[i+2])/3)
      return Math.round(samples.reduce((a,b)=>a+b) / samples.length)
    },bytes.toString('base64'))
  }

  async selection() {
    const start = await this.view()
    const bats = own(start,'firebat').sort((a,b) => a.y-b.y)
    assert.equal(start.scenario,'training')
    assert.equal(start.frame.pop,17)
    assert.equal(bats.length,3)
    assert.equal(start.frame.entities.some(e => e.team === 1),false,'Unscouted enemy leaked')
    assert.equal((await this.step(HZ)).frame.tick,0, 'The ready state advanced time')
    const light = await this.light('ready')
    assert.ok(light > 20,'Opening battlefield is too dark or blank')
    await this.click(bats[0].x,bats[0].y,'left',18)
    assert.deepEqual(ids(await this.view()),[bats[0].id],'3D click picking')
    await this.page.keyboard.down('Shift')
    await this.click(bats[2].x,bats[2].y,'left',18)
    await this.page.keyboard.up('Shift')
    const pair = [bats[0].id,bats[2].id]
    assert.deepEqual(ids(await this.view()),pair,'Shift add')
    await this.key('Control+2')
    const mouse = this.page.mouse
    await mouse.move(...await this.point(854,1008))
    await mouse.down()
    await mouse.move(...await this.point(956,1240))
    await mouse.up()
    assert.deepEqual(ids(await this.view()),bats.map(e => e.id),'Drag selection')
    await this.key('2')
    assert.deepEqual(ids(await this.view()),pair,'Saved group recall')
    await this.key('F1')
    assert.equal(ids(await this.view()).length,3)
    return light
  }

  async combat() {
    await this.key('q')
    assert.equal((await this.view()).mode,'push')
    await this.click(1040,1140,'right')
    assert.equal((await this.view()).mode,'','Right-click cancels targeting')
    await this.key('q')
    await this.click(1040,1140)
    const initial = own(await this.step(2),'firebat')
    assert.ok(initial.every(e => e.firebat.mode === 'push' && e.firebat.heat > 0), 'Empty-ground preheat')
    await this.click(900,1300,'right')
    const moved = own(await this.step(HZ),'firebat')
    const offsets = moved.map((e,i) => e.y-initial[i].y)
    assert.ok(offsets.every(d => d > 25), 'All firebats must strafe while firing: '+offsets)
    assert.ok(moved.every(e => Math.abs(e.angle-initial[0].firebat.yaw)<1e-6 &&
      Math.abs(e.firebat.yaw)<.02), 'Strafing changed the common aim')
    await this.key('s')
    await this.step(3)
    await this.key('p')
    const paused = await this.view()
    assert.equal(paused.modal,'pause')
    assert.equal((await this.step(HZ)).frame.tick, paused.frame.tick,'Paused worker time advanced')
    await this.key('p')
    const hot = own(await this.step(HZ*4),'firebat')
    assert.ok(hot.every(e => e.firebat.mode === 'push' && e.firebat.heat > .8),'Stop movement must preserve fire')
    await this.shot('push')
    const vent = own(await this.step(HZ),'firebat')
    assert.ok(vent.every(e => e.firebat.mode === 'vent'),'Max heat failed to force vent')
    await this.shot('vent')
    const cool = own(await this.step(HZ*2),'firebat')
    assert.ok(cool.every(e => e.firebat.mode === 'idle' && e.firebat.heat === 0))
    await this.key('q')
    await this.click(1040,1200)
    const warming = own(await this.step(HZ),'firebat')
    assert.ok(warming.every(e => e.firebat.mode === 'push'))
    await this.key('q')
    assert.ok(own(await this.step(2),'firebat').every((e,i) =>
      e.firebat.mode === 'idle' && e.firebat.heat < warming[i].firebat.heat),'Early Q release')
    return {offsets, yaw:moved.map(e => e.firebat.yaw), pause:paused.frame.tick, vent:vent[0].firebat.heat}
  }

  async economy() {
    await this.button('battle-menu')
    await this.button('restart')
    await this.page.waitForFunction(() => window.trainingProbe.view().frame.tick === 0)
    await this.key('F3')
    await this.key('q')
    assert.equal((await this.view()).mode,'build:relay')
    await this.click(540,1310)
    const setup = await this.step(1)
    assert.equal(own(setup,'relay').length,1,'Supply building placement')
    assert.equal(setup.frame.money,155)
    await this.key('F4')
    await this.key('e')
    const queued = await this.step(1)
    assert.deepEqual(own(queued,'bay')[0].queue,['firebat'])
    assert.equal(queued.frame.pop,19)
    await this.key('x')
    assert.equal((await this.step(1)).frame.pop,17,'Queue cancellation must refund supply')
    await this.button('train:firebat')
    const built = await this.step(HZ*18)
    assert.equal(built.frame.cap,38)
    assert.equal(own(built,'firebat').length,4,'Integrated production')
    assert.ok(built.frame.money>155,'Mining failed to replenish resources')
    await this.shot('built')
    return {population:built.frame.pop, cap:built.frame.cap, money:built.frame.money}
  }

  async camera() {
    const before = (await this.view()).view
    const map = await this.page.locator('#minimap').boundingBox()
    await this.page.mouse.click(map.x+map.width*.81,map.y+map.height*.32)
    const pan = (await this.view()).view
    assert.ok(pan.x-before.x>600,'Minimap did not pan to distant terrain')
    const fog = await this.light('fog')
    await this.key('Space')
    const home = (await this.view()).view
    assert.ok(home.x < pan.x-600,'HQ jump failed')
    await this.page.mouse.move(...await this.point(510,1130))
    await this.page.mouse.wheel(0,-120)
    await this.page.waitForFunction(w => window.trainingProbe.view().view.w < w,home.w)
    await this.shot('zoom')
    return {before:home.w, after:(await this.view()).view.w, fog}
  }

  async classic() {
    await this.key('h')
    await this.button('scenario')
    await this.page.waitForFunction(() => {
      const v = window.trainingProbe.view()
      return v.scenario === 'classic' && v.frame.tick === 0
    })
    const start = await this.view()
    assert.equal(start.frame.pop,11)
    assert.equal(own(start,'firebat').length,0)
    await this.key('Enter')
    await this.step(210*HZ)
    const end = await this.view()
    assert.equal(end.frame.winner,1,'Computer must beat an idle classic opening')
    assert.equal(end.modal,'end')
    await this.shot('loss')
    return end.frame.tick
  }

  async live() {
    await this.open(false)
    await this.key('Enter')
    await this.page.waitForFunction(() => /\d\d:\d\d/.test(document.querySelector('#hud-time').textContent) &&
      !document.querySelector('#hud-time').textContent.includes('00:00'))
    await this.key('p')
    await this.page.locator('[data-action="scenario"]:visible').waitFor()
    const clock = this.page.locator('#hud-time')
    const paused = await clock.innerText()
    await this.shot('live-paused')
    await this.page.waitForTimeout(1100)
    assert.equal(await clock.innerText(),paused,'Live match clock advanced while paused')
    await this.key('p')
    await this.page.waitForFunction(t => document.querySelector('#hud-time').innerText !== t,paused)
    return paused
  }
}

await mkdir(output,{recursive:true})
const browser = await chromium.launch({args:['--single-process','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
  const run = new TrainingPage(await browser.newPage({viewport:{width:1280,height:800}}))
  const report = {browser:browser.version(),sha256:createHash('sha256').update(await readFile(entry)).digest('hex'),
    buildHash:await buildHash(directory)}
  try {
    await run.open(true)
    report.openingLight = await run.selection()
    report.combat = await run.combat()
    report.economy = await run.economy()
    report.zoom = await run.camera()
    assert.ok(report.zoom.fog < report.openingLight,'Unseen terrain should be darker than base terrain')
    report.classicIdleDefeatTick = await run.classic()
    await run.page.setViewportSize({width:1440,height:900})
    report.livePausedAt = await run.live()
    assert.deepEqual(run.errors,[],'Browser reported errors')
    report.buildHashAfter = await buildHash(directory)
    assert.equal(report.buildHashAfter,report.buildHash,'Offline build changed during training validation')
  } catch (error) {
    console.error('Browser errors:',run.errors)
    await run.page.screenshot({path:fileURLToPath(new URL('failure.jpg',output)),quality:90,timeout:5000}).catch(()=>{})
    throw error
  }
  await writeFile(new URL('training.json',output),JSON.stringify(report,null,2)+'\n')
  console.log('Training field browser checks passed', report)
} finally {
  await browser.close()
}
