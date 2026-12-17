// Run from the project root with node tools/art/hud/19/icons/render.mjs.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {chromium} from 'playwright'

const target=new URL('../../../../../assets/hud/19/icons/',import.meta.url)
const entry=fileURLToPath(new URL('studio.mjs',import.meta.url))
const bundle=await build({entryPoints:[entry],bundle:true,write:false,format:'iife',target:'es2022'})
const args=['--single-process','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
const browser=await chromium.launch({args})
try {
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.stack))
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('INVALID_'))errors.push(m.text())})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const tiles=await page.evaluate(()=>window.castIcons())
  assert.deepEqual(errors,[])
  await mkdir(target,{recursive:true})
  for(const [id,image] of Object.entries(tiles)){
    const size=['worker','striker','ranger'].includes(id)?128:104
    const png=Buffer.from(image.split(',')[1],'base64')
    assert.equal(png.readUInt32BE(16),size)
    assert.equal(png.readUInt32BE(20),size)
    assert.ok(png.length>3000,'Empty icon '+id)
    await writeFile(new URL(id+'.png',target),png)
    console.log(id,size+'×'+size,png.length,'bytes')
  }
} finally {await browser.close()}
