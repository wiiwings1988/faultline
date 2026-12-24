// PLACEHOLDER_SC2. Freeze the old plate before changing any portrait inputs.
// Raw columns use the same visible aperture as the glass columns.
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {chromium} from 'playwright'

const phase = process.argv[2]
if (!['before','after'].includes(phase)) throw new Error('Expected before or after')
const root = fileURLToPath(new URL('../../../../',import.meta.url))
const out = join(root,'.work/hud-portraits/quality')
await mkdir(out,{recursive:true})
const baseline = join(out,'before.png')
const old = phase === 'after' ? await readFile(baseline,'base64') : null
const entries = [
  {race:'zerg',key:'hydraliskportrait',name:'刺蛇',ink:'#ffbd94'},
  {race:'protoss',key:'zealotportrait',name:'狂热者',ink:'#95dbfb'},
]
for (const entry of entries) {
  entry.bytes = await readFile(join(root,'assets/placeholder-sc2/hud-portraits',entry.key+'.glb'),'base64')
}
const bundle = await build({
  stdin:{resolveDir:root,contents:`
    import {WebGLRenderer, ACESFilmicToneMapping} from 'three'
    import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
    import {createPortrait,radioStandby} from './src/presentation/sc2/radio.mjs'
    import {RadioGlass} from './src/presentation/hud/radio-glass.mjs'
    import {instruments} from './src/presentation/hud/relief/layout.mjs'
    window.art = {WebGLRenderer,ACESFilmicToneMapping,GLTFLoader,createPortrait,radioStandby,RadioGlass,instruments}
  `},
  loader:{'.png':'dataurl','.webp':'dataurl','.bin':'binary'},bundle:true,write:false,format:'iife',
})
const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try {
  const page = await browser.newPage()
  page.on('console',m=>{if (m.type()==='error') console.error(m.text())})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const pictures = await page.evaluate(async ({entries,old})=>{
    const {WebGLRenderer,ACESFilmicToneMapping,GLTFLoader,createPortrait,radioStandby,RadioGlass,instruments} = window.art
    const renderer = new WebGLRenderer({alpha:true,antialias:true})
    renderer.setSize(192,240,false)
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.14
    const loader = new GLTFLoader(), glass = new RadioGlass(renderer)
    const standby = new Image()
    standby.src = radioStandby
    await standby.decode()
    function canvas(width,height) {
      const sheet = document.createElement('canvas')
      sheet.width=width
      sheet.height=height
      const ctx = sheet.getContext('2d')
      ctx.fillStyle='#0a1119'
      ctx.fillRect(0,0,width,height)
      return ctx
    }
    const tile = canvas(416,496)
    const pitch=208, step=256, time=4.45
    for (const [row,{key,race,bytes}] of entries.entries()) {
      const model = await loader.parseAsync(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)).buffer,'')
      const actor = await createPortrait(model,race,key)
      const well = instruments(race).radio
      const aspect = well.width / (well.height-29)
      const width = Math.round(240*aspect)
      const paint = () => actor.paint(renderer,time,1,0,false,false,time)
      for (const column of [0,1]) {
        if (!column) paint()
        else glass.present(renderer,paint,race,aspect,time,2,false,0)
        for (const source of [standby,renderer.domElement]) {
          const scale = Math.max(width/source.width,240/source.height)
          const w=width/scale,h=240/scale
          tile.drawImage(source,(source.width-w)/2,(source.height-h)/2,w,h,column*pitch+Math.round((pitch-width)/2),row*step,width,240)
        }
      }
      actor.dispose()
    }
    glass.dispose()
    renderer.dispose()
    const result = {pair:tile.canvas.toDataURL()}
    if (old) {
      const before = new Image()
      before.src='data:image/png;base64,'+old
      await before.decode()
      const board=canvas(954,606)
      function label(text,x,y,ink,size=17) {
        board.font='500 '+size+'px "PingFang SC",sans-serif'
        board.fillStyle=ink
        board.textAlign='center'
        board.fillText(text,x,y)
      }
      const columns = ['原三维','升级三维','原通讯窗','升级通讯窗']
      columns.forEach((head,i)=>{
        const x=90+i*pitch+(i>=2 ? 20 : 0)
        label(head,x+pitch/2,35,i%2?'#a5e5da':'#bec9d2')
        board.drawImage(i%2?tile.canvas:before,i>=2?pitch:0,0,pitch,496,x,54,pitch,496)
      })
      entries.forEach((entry,i)=>label(entry.name,47,180+i*step,entry.ink))
      board.fillStyle='#314052'
      board.fillRect(516,19,1,531)
      label('离线渲染   ·   蓝队待机   ·   固定机位与姿势   ·   4.45 秒',477,583,'#91a2b5',14)
      result.sheet=board.canvas.toDataURL()
    }
    return result
  },{entries,old})
  const png = url=>Buffer.from(url.split(',')[1],'base64')
  await writeFile(join(out,phase+'.png'),png(pictures.pair),{flag:phase==='before'?'wx':'w'})
  if (pictures.sheet) await writeFile(join(out,'compare.png'),png(pictures.sheet))
} finally {
  await browser.close()
}
