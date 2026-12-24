// PLACEHOLDER_SC2. Offscreen contact sheet of the local assets only.
import {build} from 'esbuild'
import {readFile, writeFile, mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root = fileURLToPath(new URL('../../../../',import.meta.url))
const assets = join(root,'assets/placeholder-sc2/hud-portraits')
const out = join(root,'.work/hud-portraits')
const roles = JSON.parse(await readFile(join(assets,'roles.json'),'utf8'))
const bundle = await build({
  stdin:{resolveDir:root, contents:`
    import {WebGLRenderer, ACESFilmicToneMapping} from 'three'
    import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
    import {createPortrait, radioModel} from './src/presentation/sc2/radio.mjs'
    import {SC2_TERRAN_STATS as stats, SC2_TERRAN_KINDS as kinds} from './src/units/sc2-terran.ts'
    window.catalogTools={WebGLRenderer,ACESFilmicToneMapping,GLTFLoader,createPortrait,radioModel,stats,kinds}
  `}, loader:{'.png':'dataurl'}, bundle:true,write:false,format:'iife',
})
await mkdir(out,{recursive:true})
const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try {
  const page = await browser.newPage()
  page.on('console', m => { if (m.type() === 'error') console.error(m.text()) })
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const refs = await page.evaluate(async () => {
    const {WebGLRenderer,ACESFilmicToneMapping,GLTFLoader,createPortrait,radioModel,stats,kinds} = window.catalogTools
    const gl = new WebGLRenderer({antialias:true})
    gl.setSize(192,240,false)
    gl.setClearColor(0x070f17)
    gl.toneMapping=ACESFilmicToneMapping
    gl.toneMappingExposure=1.14
    const entries = new Map()
    const rows = []
    for (const id of [...kinds,'medic']) {
      const {race='terran',building,name} = stats[id] ?? {name:'医疗兵'}
      const key = radioModel(id,building,race)
      rows.push({id,name,key:key??'static'})
      if (!key) continue
      if (!entries.has(key)) entries.set(key,{race,labels:[]})
      entries.get(key).labels.push(name)
    }
    const names = {terran:'人族',zerg:'异虫',protoss:'星灵'}
    const shared = {terran:'副官',zerg:'虫族建筑',protoss:'执行官'}
    const keys = {terran:'#8fc5ff',zerg:'#ffb77c',protoss:'#e8d291'}
    const paper = document.createElement('canvas')
    paper.width=1288
    paper.height=2100
    const ctx=paper.getContext('2d')
    const samples = ['scvportrait','ghostportrait','droneportrait','hydraliskportrait','zealotportrait','hightemplarportrait']
    const strip = document.createElement('canvas')
    strip.width=samples.length*144
    strip.height=172
    const preview=strip.getContext('2d')
    preview.fillStyle='#0a1018'
    preview.fillRect(0,0,strip.width,strip.height)
    ctx.fillStyle='#0a1018'
    ctx.fillRect(0,0,paper.width,paper.height)
    function text(str,x,y,size,color,align='left',width=1060) {
      ctx.font='500 '+size+'px "PingFang SC", sans-serif'
      ctx.textAlign=align
      ctx.fillStyle=color
      ctx.fillText(str,x,y,width)
    }
    text('断层前线   /   三族通讯头像',31,47,29,'#eaf1f9')
    text('本地 SC2 开发占位   ·   模型离线静帧',1256,45,17,'#a5b6cb','right')
    const counts={terran:0,zerg:0,protoss:0}
    function tile(race, image, name, talk) {
      const i=counts[race]++
      const n=[...entries.values()].filter(e=>e.race===race).length
      const columns=Math.ceil(n/3), row=Math.floor(i/columns)
      const width=Math.min(columns,n-row*columns)
      const x=Math.round((paper.width-155*width+11)/2)+i%columns*155
      const y=108+row*209+Object.keys(names).indexOf(race)*676
      ctx.fillStyle='#182230'
      ctx.fillRect(x,y,144,201)
      ctx.drawImage(image,x+4,y+3,136,170)
      text(name,x+72,y+193,15,'#e4ebf3','center',133)
      if(!talk)text('●',x+12,y+20,12,'#eab56a')
    }
    const loader = new GLTFLoader()
    window.renderKey=async (key, bytes, role) => {
      const {race,labels} = entries.get(key)
      const file = Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)).buffer
      const model = await loader.parseAsync(file,'')
      const actor = createPortrait(model,race,key)
      actor.paint(gl,4.45,1,0,false,role==='viking_fighter')
      const talk = model.animations.some(a=>a.name.startsWith('Talk'))
      const label = shared[role] ?? [...new Set(labels.map(s=>s.split('（')[0]))].join(' / ')
      tile(race,gl.domElement,label,talk)
      if(samples.includes(key)) preview.drawImage(gl.domElement,4+144*samples.indexOf(key),1,136,170)
      for (const row of rows) if (row.key === key) row.action = talk ? '待机、说话' : '待机'
      actor.dispose()
    }
    window.finish=async () => {
      for(const [i,race] of Object.keys(names).entries()) {
        text(names[race]+'   /   '+counts[race]+' 组',31,96+i*676,19,keys[race])
      }
      text('●  仅待机动作',1256,95,15,'#eab56a','right')
      gl.dispose()
      return {sheet:paper.toDataURL('image/jpeg',.94), samples:strip.toDataURL(), rows}
    }
    return rows
  })
  for(const key of new Set(refs.map(r=>r.key))) {
    if (key==='static') continue
    const role=Object.keys(roles).find(r=>roles[r]===key)
    const b=await readFile(join(assets,key+'.glb'),'base64')
    await page.evaluate(args=>window.renderKey(...args),[key,b,role])
  }
  const {sheet,samples,rows}=await page.evaluate(()=>window.finish())
  await writeFile(join(out,'三族通讯头像.jpg'),Buffer.from(sheet.split(',')[1],'base64'))
  await writeFile(join(out,'三族选图.png'),Buffer.from(samples.split(',')[1],'base64'))
  const matrix = rows.map(r=>[r.id,r.name,r.key,r.action??'通用静态画面'].join('\t')).join('\n')
  await writeFile(join(out,'对应表.tsv'),'\ufeff编号\t名称\t头像\t动作\n'+matrix+'\n')
  console.log(out,refs.length,'items',new Set(refs.map(r=>r.key)).size,'including StaticPortrait')
} finally { await browser.close() }
