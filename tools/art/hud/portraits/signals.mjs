// PLACEHOLDER_SC2. Render the two existing rigs with the live radio material.
// Motion cues are staged locally. No battle page, simulation, or audio is run.
import {execFileSync} from 'node:child_process'
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {chromium} from 'playwright'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const out = join(root, '.work/hud-portraits')
const samples = [
  {race:'zerg', key:'hydraliskportrait', name:'刺蛇', color:'#ffb88f', contact:.31},
  {race:'protoss', key:'zealotportrait', name:'狂热者', color:'#96dfff', contact:.40},
]
for (const item of samples) {
  item.bytes = await readFile(join(root, 'assets/placeholder-sc2/hud-portraits', item.key+'.glb'), 'base64')
}
const bundle = await build({
  stdin:{resolveDir:root, contents:`
    import {WebGLRenderer, ACESFilmicToneMapping} from 'three'
    import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
    import {createPortrait, radioStandby} from './src/presentation/sc2/radio.mjs'
    import {RadioGlass} from './src/presentation/hud/radio-glass.mjs'
    import {instruments} from './src/presentation/hud/relief/layout.mjs'
    window.radioTools = {WebGLRenderer, ACESFilmicToneMapping, GLTFLoader, createPortrait, radioStandby, RadioGlass, instruments}
  `},
  loader:{'.png':'dataurl'}, bundle:true, write:false, format:'iife',
})
const png = url => Buffer.from(url.split(',')[1], 'base64')
await mkdir(out, {recursive:true})
const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']})
try {
  const page = await browser.newPage()
  page.on('console', m => { if (m.type() === 'error') console.error(m.text()) })
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const still = await page.evaluate(async entries => {
    const {WebGLRenderer, ACESFilmicToneMapping, GLTFLoader, createPortrait, radioStandby, RadioGlass, instruments} = window.radioTools
    const renderer = new WebGLRenderer({alpha:true, antialias:true})
    renderer.setSize(192,240,false)
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.14
    const loader = new GLTFLoader(), glass = new RadioGlass(renderer)
    const standby = new Image()
    standby.src = radioStandby
    await standby.decode()
    for (const entry of entries) {
      const {race,key,bytes} = entry
      const model = await loader.parseAsync(Uint8Array.from(atob(bytes), c=>c.charCodeAt(0)).buffer,'')
      entry.actor = createPortrait(model,race,key)
      const well = instruments(race).radio
      entry.aspect = well.width / (well.height-29)
    }
    const paper = document.createElement('canvas'), ctx = paper.getContext('2d')
    function clear(width, height) {
      if (paper.width !== width || paper.height !== height) {
        paper.width = width
        paper.height = height
      }
      ctx.fillStyle = '#0b1119'
      ctx.fillRect(0,0,width,height)
    }
    function label(text, x, y, color = '#e9eff5') {
      ctx.textAlign = 'center'
      ctx.font = '500 17px "PingFang SC", sans-serif'
      ctx.fillStyle = color
      ctx.fillText(text,x,y)
    }
    function tile(entry, cx, y, time, age, speaking, speech, fixed = false) {
      const {actor,aspect,race} = entry
      const paint = () => actor.paint(renderer,time,1,0,!fixed && speaking)
      if (age === null) paint()
      else glass.present(renderer,paint,race,aspect,time,age,speaking,speech)
      const width = Math.round(240*aspect), x = Math.round(cx-width/2)
      for (const source of [standby, renderer.domElement]) {
        const scale = Math.max(width/source.width,240/source.height)
        const w = width/scale, h = 240/scale
        ctx.drawImage(source,(source.width-w)/2,(source.height-h)/2,w,h,x,y,width,240)
      }
    }
    clear(934,564)
    const center = i => 198+i*209
    const columns = ['原头像','接通中','待机','应答']
    columns.forEach((title,i) => label(title,center(i),31))
    entries.forEach((entry,row) => {
      const y = 48+row*258
      label(entry.name,46,y+126,entry.color)
      const ages = [null,entry.contact,2,1.5]
      // Hold every bone and the camera constant, varying only the glass.
      columns.forEach((_,i) => tile(entry,center(i),y,4.45,ages[i],i===3,i===3 ? .36 : 0,true))
    })
    window.motionFrame = time => {
      clear(394,300)
      const speaking = time >= 1.65 && time < 3.15
      entries.forEach((entry,i) => {
        const x = i ? 282 : 90
        const state = time < (i ? .86 : .765) ? '接通' : speaking ? '应答' : '待机'
        label(entry.name+' · '+state,x,31,entry.color)
        tile(entry,x,46,time,time,speaking,speaking ? time-1.65 : 0)
      })
      return paper.toDataURL()
    }
    window.releaseRadio = () => {
      for (const entry of entries) entry.actor.dispose()
      glass.dispose()
      renderer.dispose()
    }
    return paper.toDataURL()
  }, samples)
  await writeFile(join(out,'Radio-Medium.png'),png(still))
  if (process.argv.includes('--motion')) {
    const dir = await mkdtemp(join(out,'.signals-'))
    try {
      const args = ['-loop','0','-lossy','-q','88','-m','3']
      const fps = 60, ms = i => Math.round(i*1000/fps)
      for (let i=0; i<4*fps; i++) {
        const frame = join(dir,i+'.png')
        await writeFile(frame,png(await page.evaluate(t => window.motionFrame(t),i/fps)))
        args.push('-d',String(ms(i+1)-ms(i)),frame)
      }
      execFileSync('img2webp',[...args,'-o',join(out,'Radio-Medium.webp')])
    } finally {
      await rm(dir,{recursive:true,force:true})
    }
  }
  await page.evaluate(() => window.releaseRadio())
} finally {
  await browser.close()
}
