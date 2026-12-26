// PLACEHOLDER_SC2. Compare local reference art with our offline renders.
// This is a blank-document contact sheet. No game or match is started.
import {mkdir, readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {healthColor} from '../../../../src/presentation/health.ts'
import {units} from './wire-units.mjs'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const out = join(root, '.work/hud-portraits/wire')
const main = new Set(['ghost', 'marine', 'firebat', 'medic', 'reaper', 'woodpecker'])
const scv = {
  id:'scv', label:'SCV', tag:'01B · 履带式', original:'scv',
  output:'assets/units/sc2_scv/01/SCV-01B-Wire-96.png',
}
const notes = {
  woodpecker:'原版对照为劫掠者', anvil:'原版对照为劫掠者',
  reaperAir:'原版对照为死神', marineShield:'原版对照为持盾兵', scv:'已确认基准',
}
const tints = [[1, '68deg'], [.5, '9deg'], [.2, '-42deg']].map(([hp,hue])=>({life:healthColor(hp),hue}))
const css = await readFile(join(root,'src/presentation/hud/style.css'),'utf8')
const tint = css.match(/#hud\[data-scenario="sc2"\] :is\(\.squad button, \.console-screen\) img\.sc2-wireframe\s*\{[^}]+\}/)?.[0]
if (!tint) throw Error('未找到对战 HUD 生命线框着色规则')

async function png(path) {
  const bytes = await readFile(join(root,path))
  return 'data:image/png;base64,' + bytes.toString('base64')
}

async function load({id,label,tag,original,output}) {
  const stock = original==='medic' ? 'hud-portraits/medic-wire.png' : 'terran/wireframes/'+original+'.png'
  const images = await Promise.all([png('assets/placeholder-sc2/'+stock),png(output)])
  return {label,tag,note:notes[id],images}
}

const layout = `
  * {box-sizing:border-box}
  body {margin:0;background:#0b1119;color:#e1ecf7;font:500 14px/1.3 "PingFang SC",sans-serif}
  #hud {padding:12px;width:628px}
  header {display:flex;align-items:baseline;justify-content:space-between;padding:4px 8px 14px}
  h1 {font-size:21px;font-weight:600;margin:0}
  header span, .head small {font-size:12px;color:#a5b8ce}
  .grid {display:grid;grid-template-columns:128px 108px 108px 124px 124px;gap:3px}
  .head {margin-bottom:4px}
  .head div {display:grid;justify-items:center;gap:4px}
  .head div:first-child {justify-items:start;padding-left:10px}
  .head strong {font-weight:600;font-size:14px;letter-spacing:.4px}
  .new strong {color:#9ce6cd}
  .row {margin-top:3px;border-radius:5px;overflow:hidden}
  .row>div {height:108px;display:flex;align-items:center;justify-content:center;background:#090e10}
  .row .name {align-items:flex-start;flex-direction:column;background:#141f2c;padding:0 10px;gap:5px}
  .name b {font-size:17px;color:#eef5ff}
  .name span {font-size:13px;color:#b8ccde}
  .name small {font-size:11px;color:#f2c389}
  img {display:block;width:96px;height:96px;object-fit:contain}
  .squad {gap:3px}
  button {display:grid;place-items:center;padding:0;width:38px;height:42px;background:#10181e;border:0;border-radius:3px}
  button img {width:36px;height:36px;opacity:.92}
`

async function compose({title,rows,tints}) {
  function add(parent,tag,cls='',text='') {
    const element=document.createElement(tag)
    element.className=cls
    element.textContent=text
    parent.append(element)
    return element
  }
  function draw(parent,url,{hue,life}) {
    parent.style.setProperty('--wire-hue',hue)
    parent.style.setProperty('--life',life)
    add(parent,'img','sc2-wireframe').src=url
  }
  const board=add(document.body,'main')
  board.id='hud'
  board.dataset.scenario='sc2'
  const top=add(board,'header')
  add(top,'h1','',title)
  add(top,'span','','离线对照　·　单选图槽 96 × 96')
  const head=add(board,'div','head grid')
  const headers=[['兵种','版本'],['单选','二代原版'],['单选','新版'],['多选','二代原版'],['多选','新版']]
  headers.forEach(([role,version],i)=>{
    const cell=add(head,'div',i===2||i===4?'new':'')
    add(cell,'small','',role)
    add(cell,'strong','',version)
  })
  for (const {label,tag,note,images} of rows) {
    const row=add(board,'div','row grid')
    const name=add(row,'div','name')
    add(name,'b','',label)
    add(name,'span','',tag)
    if (note) add(name,'small','',note)
    for (const url of images) draw(add(row,'div','console-screen'),url,tints[0])
    for (const url of images) {
      const group=add(row,'div','squad')
      for (const tint of tints) draw(add(group,'button'),url,tint)
    }
  }
  await Promise.all([...document.images].map(image=>image.decode()))
  await document.fonts.ready
}

await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
try {
  async function save(entries,title,file) {
    const rows=await Promise.all(entries.map(load))
    const page=await browser.newPage({viewport:{width:628,height:1024},deviceScaleFactor:2})
    await page.addStyleTag({content:layout+'\n'+tint})
    await page.evaluate(compose,{title,rows,tints})
    await page.locator('#hud').screenshot({path:join(out,file)})
    await page.close()
  }
  await save(units.filter(u=>main.has(u.id)), '人族兵种 · 生命线框', 'wire-main.png')
  const extra=units.filter(u=>!main.has(u.id)&&u.id!=='scv')
  await save([...extra,scv], '装备与形态 · 生命线框', 'wire-variants.png')
} finally {
  await browser.close()
}
