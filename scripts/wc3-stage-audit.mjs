// Local review only. Replay real, filtered snapshots from the skill audit
// through the normal WorkerMatch listener in StarCraft3.html?test=1.
// Each row has three independent scenarios. Translations, ids and the clock
// allow them to share a camera. No type of developer command is added to play.
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {audit} from './wc3-skill-audit.mjs'
import {WC3_UNIT_SPECS as units,WC3_ABILITIES as spells} from '../src/units/wc3-catalog.ts'

const root=fileURLToPath(new URL('../',import.meta.url))
const out=join(root,'.work','wc3-stage')
const only=process.argv.slice(2)
const closeup=only.length===1
const records=[]
const collect=c=>{
  if(c.rank!==1 || (only.length && !only.includes(c.id)))return
  const fx=c.frame.fx.filter(e=>c.phase==='weapon'?e.type==='shot':e.spellId===c.id)
  const actor=c.frame.entities.find(e=>e.id===c.casterId)
  const cast=fx.find(e=>e.phase==='cast')??fx[0]??(actor&&{x:actor.x,y:actor.y,tx:actor.x,ty:actor.y})
  assert.ok(cast,c.id)
  records.push({...c,fx,cast})
}
const results=audit(collect,collect)
const failed=results.filter(r=>r.results.some(s=>s.error))
assert.equal(failed.length,0,failed.map(r=>r.kind+'/'+r.id).join(', '))
assert.ok(records.length)
await mkdir(out,{recursive:true})
function scene(batch,n,center){
  const frame={...batch[0].frame,entities:[],fx:[],tick:1+n*2600,heroLoot:[],note:undefined}
  const details=[]
  for(const [i,{frame:f,fx,cast,casterId,kind,id}] of batch.entries()){
    const anchorX=center.x+(closeup?0:((i%3)-1)*320)
    const anchorY=center.y+(closeup?-30:i>=3?108:-143)
    const dx=anchorX-(cast.x+cast.tx)/2,dy=anchorY-(cast.y+cast.ty)/2
    const offset=(1+n*6+i)*10000
    const key=k=>k==null?undefined:offset+k
    const point=e=>({x:dx+e.x,y:dy+e.y})
    const interest=new Set([casterId,...fx.map(e=>e.targetId)])
    for(const e of f.entities){
      if(!interest.has(e.id) && (Math.abs(point(e).x-anchorX)>142 || Math.abs(point(e).y-anchorY)>125))continue
      frame.entities.push({...e,...point(e),id:key(e.id),target:key(e.target),entangledBy:key(e.entangledBy),
        resource:e.resource?{...e.resource,...point(e),id:key(e.id)}:undefined,rally:undefined})
    }
    for(const e of fx)frame.fx.push({...e,...point(e),id:key(e.id),tick:frame.tick+(id==='ANst' ? Math.max(0,e.tick-cast.tick):0),
      tx:e.tx+dx,ty:e.ty+dy,shooterId:key(e.shooterId),targetId:key(e.targetId)})
    details.push({kind,id,caster:units[kind].name,ability:spells[id]?.name??id,x:anchorX,y:anchorY})
  }
  return {frame,details}
}

const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files']})
const errors=[],index=[]
try {
 const page=await browser.newPage({viewport:{width:1350,height:860},reducedMotion:'reduce'})
 page.on('pageerror',e=>{errors.push(e.message); console.warn(e.message.slice(0,180))})
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.warn(m.text().slice(0,190))}})
 await page.addInitScript(()=>{
   const send=Worker.prototype.postMessage
   Worker.prototype.postMessage=function(msg,...rest){
     if(msg?.type==='reset' && msg.manual) window.reviewWorker=this
     return send.call(this,msg,...rest)
   }
 })
 await page.goto(pathToFileURL(join(root,'StarCraft3.html')).href+'?test=1&scenario=sc2&map=training&scene=terrain&backend=webgl')
 await page.waitForFunction(()=>window.trainingProbe?.view()?.frame && window.reviewWorker,null,{timeout:50000})
 await page.locator('#loading').waitFor({state:'hidden'})
 const guide=page.locator('[data-action="tutorial:skip"]:visible')
 if (await guide.count()) await guide.first().click()
 const push=async frame=>page.evaluate(async f=>{
   window.reviewWorker.dispatchEvent(new MessageEvent('message',{data:{frame:f}}))
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
   return window.trainingProbe.view().frame.tick
 },frame)
 const view=await page.evaluate(()=>window.trainingProbe.view().view)
 const center={x:view.x+view.w/2,y:view.y+view.h/2-22}
 console.log('camera',view,center)
 const perView=closeup?1:6
 const count=Math.ceil(records.length/perView)
 for(let n=0;n<count;n++){
   const batch=records.slice(perView*n,perView*(n+1))
   const {frame,details}=scene(batch,n,center)
   const file=(only.length?'focus-'+only.join('-')+'-':'case-')+String(n+1).padStart(2,'0')
   const emit=async (tick,fx)=>assert.equal(await push({...frame,tick,fx}),tick)
   await emit(frame.tick,[])
   await page.waitForTimeout(n===0?1450:480)
   await emit(frame.tick,frame.fx.filter(e=>e.tick===frame.tick))
   for (const offset of [2,12]){
     await emit(frame.tick+offset,[])
     await page.screenshot({path:join(out,file+'-'+offset+'.jpg'),quality:88})
   }
   if (closeup && only[0]==='ANst') {
     // Reuse the actual hit messages, including missile indices, of the audit.
     await emit(frame.tick+46,frame.fx.filter(e=>e.tick>frame.tick && e.tick<=frame.tick+46))
     await page.screenshot({path:join(out,file+'-46.jpg'),quality:91})
   }
   console.log(file,details.map(d=>d.id).join(' '),errors.length)
   index.push({file,details})
   if(errors.length>8)break
 }
 const manifest=only.length?'focus-'+only.join('-'):'index'
 await writeFile(join(out,manifest+'.json'),JSON.stringify({index,errors},null,2))
 const lines=['# 正式舞台技能检查帧','','由脚本将独立对战模拟的玩家快照移到同一镜头，经过正式整局渲染。包含施法、被动生效与武器攻击。每张图按左至右、先上后下排列。仅说明该时刻实际画面，不等同于完整对局或逐项人工认可。','',
   '| 0.1 秒 | 0.6 秒 | 上排 | 下排 |','| --- | --- | --- | --- |']
 for(const {file,details} of index){
   const names=details.map(d=>d.caster+' · '+d.ability+' ('+d.id+')')
   lines.push('| ['+file+']('+file+'-2.jpg) | [后续]('+file+'-12.jpg) | '+names.slice(0,3).join(' / ')+' | '+names.slice(3).join(' / ')+' |')
 }
 await writeFile(join(out,manifest+'.md'),lines.join('\n')+'\n')
 assert.equal(errors.length,0)
 console.log('frames',records.length,index.length*2)
}finally{await browser.close()}
