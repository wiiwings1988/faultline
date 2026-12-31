import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import fs from 'node:fs/promises'
import {D,siteAllowed} from '../src/domain/shared.ts'
// Official entry, manual simulation clock, isolated Chrome. The two exercise
// seats turn on Warcraft rules. All placement and training use actual buttons.
const root='.work/campaign-heroes/altars/',tag=process.argv[2]||String(Date.now())
assert.match(tag,/^[a-zA-Z0-9_-]+$/)
await fs.mkdir(root,{recursive:true})
const specs={terran:['sc2_scv','sc2_command_center','scx_officer_corps','sc2_supply_depot'],protoss:['sc2_probe','sc2_nexus','scx_memory_spire','sc2_pylon'],zerg:['sc2_drone','sc2_hatchery','scx_brood_cradle','sc2_overlord']}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--allow-file-access-from-files','--ignore-gpu-blocklist','--enable-unsafe-swiftshader','--mute-audio']})
const all=[]
try{
for(const slot of [0,1,2,3])for(const race of process.argv.length>3?process.argv.slice(3):Object.keys(specs)){
assert.ok(Object.hasOwn(specs,race))
const [worker,base,altar,supply]=specs[race]
const p=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'})
p.setDefaultTimeout(45000)
const record={race,errors:[],tag}
all.push(record)
const file=root+tag+slot+'-'+race
const snap=async id=>{await p.waitForTimeout(450);await p.screenshot({path:file+'-'+id+'.jpg',quality:87})}
p.on('pageerror',e=>{console.warn('error',e.message.slice(0,144));record.errors.push(e.stack)})
p.on('console',m=>{if(m.type()==='error'){record.errors.push(m.text().slice(0,350));console.warn('error',m.text().slice(0,144))}})
await p.addInitScript(race=>{
const proto=HTMLScriptElement.prototype
Object.defineProperty(proto,'factory',{configurable:true,set(fn){
Object.defineProperty(this,'factory',{configurable:true,writable:true,value:function(...args){
const result=fn.apply(this,args),mod=args[0]?.exports
if(mod?.Session?.prototype?.choose&&!window.seenSession){
 window.seenSession=true
 const reset=mod.Session.prototype.reset
 mod.Session.prototype.reset=function(...a){
  a[4]=race;a[7]=[race,'wc_orc'].map((race,team)=>({team,side:team,race,rules:'warcraft',slotIndex:1,kind:'human',aiProfile:'none',name:race}))
  window.ss=this;return reset.apply(this,a)
 }}
if(mod?.Stage?.prototype?.accept&&!window.seenStage){window.seenStage=true;const fn=mod.Stage.prototype.accept
 mod.Stage.prototype.accept=function(...a){window.st=this;return fn.apply(this,a)}
}
return result}})}})
},race)
const get=()=>p.evaluate(()=>{const v=trainingProbe.view();return {money:v.frame.money,gas:v.frame.gas,cap:v.frame.cap,pop:v.frame.pop,ai:v.frame.aiRace,winner:v.frame.winner,rules:v.frame.rules,tick:v.frame.tick,map:v.frame.map,note:v.frame.note,cheats:v.frame.cheats,entities:v.frame.entities,creep:v.frame.creep,blight:v.frame.blight,sel:v.selection.map(e=>e.id),mode:v.mode,actions:v.actions.map(({id,disabledReason,key,slot,label,tip,iconKey})=>({id,disabledReason,key,slot,label,tip,iconKey}))}})
const step=n=>p.evaluate(async n=>{await trainingProbe.step(n)},n)
const pick=a=>p.evaluate(a=>{trainingProbe.select([a.id]);trainingProbe.focus(a)},a)
const click=async id=>{const q=p.locator('#hud [data-action="'+id+'"]:visible').first();await q.click({timeout:5200})}
try {
 await p.goto(pathToFileURL('StarCraft3.html').href+'?test=1&direct=1&scenario=sc2&scene=terrain&quality=medium&ai=none&map=training&race='+race+'&backend=webgl',{waitUntil:'domcontentloaded'})
 await p.waitForFunction(()=>window.trainingProbe?.view()?.frame&&window.ss&&window.st,null,{timeout:80000})
 await p.locator('#loading').waitFor({state:'hidden'})
 const guide=p.locator('[data-action="tutorial:skip"]:visible')
 if(await guide.count())await guide.first().click()
 await p.evaluate(()=>{ss.debugCheat('show me the money');ss.debugCheat('operation cwal')})
 await step(4)
 let f=await get()
 console.log(race,f.rules,f.map,f.money,f.gas,f.pop,f.cap,f.entities.filter(x=>x.team===0).map(x=>x.kind).slice(0,15))
 assert.equal(f.rules,'warcraft')
 const own=k=>f.entities.filter(a=>a.team===0&&a.kind===k)
 const home=own(base)[0]
 await pick(own(worker)[0]);await p.waitForTimeout(350)
 record.root=(await get()).actions
 for(const menu of ['basic','advanced']){
   await pick(own(worker)[0]);await p.waitForTimeout(250)
   await click('menu:'+menu);await p.waitForTimeout(250)
   const v=await get()
   record[menu]=v.actions
   console.log(menu,v.actions.map(o=>[o.label,o.key,o.slot].join('/')).join(' '))
   {
     const button=p.locator('#hud [data-action="build:'+altar+'"]:visible').first()
     await button.hover({timeout:4500})
   }
   if(!slot)await snap(menu)
   await p.keyboard.press('Escape')
 }
 {
 const altarButton='build:'+altar
 for(const key of ['basic','advanced']){
   assert.ok(record[key].find(o=>o.id===altarButton && o.label.includes('祭坛') && o.iconKey===altar && !o.disabledReason))
   assert.equal(new Set(record[key].map(o=>o.key)).size,record[key].length)
 }
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
 const build=async kind=>{
   f=await get()
   const current=own(worker).find(a=>a.order!=='build')
   assert.ok(current)
   const sites=[]
   for(let y=home.y-282;y<=home.y+282;y+=16)for(let x=home.x-280;x<=home.x+280;x+=16){
     const q={x,y}
     if(!siteAllowed(kind,q,f.entities,0,'training',f.creep,false,[],[0]))continue
     if(f.entities.some(v=>dist(v,q)<D[v.kind].r+D[kind].r+6))continue
     sites.push(q)
   }
   const point=sites.sort((a,b)=>Math.abs(dist(home,a)-174)+.4*dist(a,current)-Math.abs(dist(home,b)-174)-.4*dist(b,current))[0]
   assert.ok(point,'no valid site for '+kind)
   await pick(current);await p.waitForTimeout(200)
   await click('menu:basic');await click('build:'+kind)
   await p.evaluate(point=>trainingProbe.focus(point),point)
   await p.waitForTimeout(750)
   const vs=await p.evaluate(q=>trainingProbe.project(q.x,q.y,0),point)
   await p.mouse.move(vs.x,vs.y)
   if(kind===altar&&!slot)await snap('holo')
   await p.mouse.click(vs.x,vs.y)
   console.log('place',kind,point,vs.x,vs.y)
   for(let j=0;j<50;j++){
     await step(10);f=await get()
     const site=own(kind)[0]
     if(site && (site.build??1)>=1){console.log('built',kind,f.tick,site.x,site.y);return site}
     if(!site && j===2)console.log('failed placement?',f.note,f.mode)
     if(site?.build>.25 && kind===altar && !slot&&!record.site){record.site={build:site.build,x:site.x,y:site.y};await snap('progress')}
   }
   throw Error('not built: '+kind+' '+f.note+' '+f.mode)
 }
 if(race==='protoss')await build('sc2_pylon')
 const site=await build(altar)
 record.finished=site.id
 await pick(site);await p.waitForTimeout(850);await step(3);if(!slot)await snap('complete')
 f=await get()
 const recruits=f.actions.filter(c=>c.id.startsWith('train:scx_hero_'))
 console.log('offers',recruits.map(c=>[c.label,c.key,c.disabledReason]))
 record.recruits=recruits
 assert.equal(recruits.length,4)
 assert.ok(recruits.every(c=>!c.disabledReason))
 await click(recruits[slot].id)
 for(let j=0;j<16;j++){await step(10);f=await get();if(own(recruits[slot].id.slice(6)).length)break}
 const hero=own(recruits[slot].id.slice(6))[0]
 assert.ok(hero,'training failed: '+f.note+' '+f.cap+' / '+f.pop)
 record.hero=hero.kind
 await pick(hero);await step(2);await p.waitForTimeout(900);await snap('recruit')
 record.abilities=(await get()).actions.filter(c=>c.id.startsWith('ability:hero:learn:'))
 assert.equal(record.abilities.length,4)
 const button=record.abilities[0].id
 await click(button);await step(3)
 const learned=(await get()).actions.find(o=>o.id===button.replace('learn:','cast:'))
 assert.ok(learned,'missing learned skill '+button)
 record.learned=learned.label
 console.log('hero',hero.kind,hero.heroView.level,hero.heroView.points)

 }
}catch(e){console.warn(race,e.message.slice(0,450));record.failure=e.stack;await snap('fail').catch(()=>{});process.exitCode=1}
finally{await fs.writeFile(file+'.json',JSON.stringify(record,null,2));await p.close()}
}
}finally{await browser.close()}
if(all.some(v=>v.errors.length||v.failure))process.exitCode=1
