// node icons/render.mjs
// Renders the actual rig and volume material to two stills and one portrait animation sheet.
import {chromium} from 'playwright'
import {build} from 'esbuild'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const script=new URL('./studio.mjs',import.meta.url)
const dest=new URL('../../../../../assets/units/firebat/07/',import.meta.url)
const bundle=await build({entryPoints:[fileURLToPath(script)],bundle:true,write:false,format:'iife',target:'es2021'})
const channel=process.env.FIREBAT_ICON_BROWSER||undefined
const args=['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
// Use the installed browser's normal GPU process when selecting a channel.
if(!channel)args.unshift('--single-process')
const browser=await chromium.launch({args,channel})
try {
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('INVALID_'))errors.push(m.text())})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const icons=await page.evaluate(()=>window.renderIcons())
  const webp=Buffer.from(icons.animation.split(',')[1],'base64')
  assert.equal(webp.toString('ascii',8,12),'WEBP')
  assert.ok(icons.animation.length<=1000000)
  assert.deepEqual(errors,[])
  await mkdir(dest,{recursive:true})
  for(const [name,size] of [['portrait',256],['push',128]]){
    const png=Buffer.from(icons[name].split(',')[1],'base64')
    assert.equal(png.readUInt32BE(16),size)
    assert.equal(png.readUInt32BE(20),size)
    assert.ok(png.length>size*size,'Unexpectedly flat image')
    await writeFile(new URL(name+'.png',dest),png)
    console.log(name, size+'×'+size, png.length, 'bytes')
  }
  await writeFile(new URL('portrait.webp',dest),webp)
  console.log('portrait.webp',webp.length,'bytes',icons.animation.length,'embedded')
} finally {await browser.close()}
